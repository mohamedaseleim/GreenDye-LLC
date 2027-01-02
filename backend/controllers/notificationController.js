const logger = require('../utils/logger');
const Notification = require('../models/Notification');
const NotificationPreferences = require('../models/NotificationPreferences');
const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');
const { createEmailTemplate, sendEmail } = require('../services/emailService');
const { escapeHtml } = require('../utils/html');
const { renderEmail } = require('../utils/emailTemplates');
const { loadSiteSettings, DEFAULT_SITE_NAME } = require('../services/siteSettings');

// Only http(s) links are placed in emails. A site path such as "/projects/1"
// becomes a full address on the site.
const emailLink = link => {
  const value = String(link || '').trim();
  if (!value) return '';
  try {
    const base = process.env.FRONTEND_URL || 'https://consulting.greendye.org';
    const url = value.startsWith('/') && !value.startsWith('//') ? new URL(value, base) : new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch (_error) {
    return '';
  }
};

// The notification email (template "notification" of Settings > Email
// templates). Title and message are plain text, so they are escaped rather
// than inserted as markup; only http(s) links get a button.
// Rendered once, so the subject, the HTML and the plain text all follow the
// administrator's template.
const buildNotificationEmail = ({ title, message, link, language, overrides, siteName = DEFAULT_SITE_NAME }) => {
  const href = emailLink(link);
  const email = renderEmail('notification', language, { title, message, siteName }, { overrides, link: href || undefined });
  return {
    subject: email.subject,
    html: createEmailTemplate(email.html, { title: escapeHtml(email.subject), language: email.language, siteName }),
    text: email.text
  };
};
const notificationEmailHtml = options => buildNotificationEmail(options).html;

// Initialize Firebase Admin for push notifications
// (modular API: firebase-admin 14 removed the old admin.* namespace).
// Push is skipped when FIREBASE_SERVICE_ACCOUNT is not set.
const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT) : null;
const firebaseApp = serviceAccount
  ? (getApps()[0] || initializeApp({ credential: cert(serviceAccount) }))
  : null;

// Tokens that Firebase reports as no longer valid; other failures may be
// temporary, so those tokens are kept.
const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token'
]);

// @desc    Get user notifications
// @route   GET /api/notifications
// @access  Private
exports.getNotifications = async (req, res, _next) => {
  try {
    const { page = 1, limit = 20, unreadOnly = false } = req.query;

    const query = { user: req.user.id };
    if (unreadOnly === 'true') {
      query.isRead = false;
    }

    const notifications = await Notification.find(query)
      .sort('-createdAt')
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const count = await Notification.countDocuments(query);
    const unreadCount = await Notification.countDocuments({
      user: req.user.id,
      isRead: false
    });

    res.status(200).json({
      success: true,
      count: notifications.length,
      total: count,
      unreadCount,
      totalPages: Math.ceil(count / limit),
      currentPage: page,
      data: notifications
    });
  } catch (error) {
    logger.error('Get notifications error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching notifications',
      error: error.message
    });
  }
};

// @desc    Mark notification as read
// @route   PUT /api/notifications/:id/read
// @access  Private
exports.markAsRead = async (req, res, _next) => {
  try {
    const notification = await Notification.findById(req.params.id);

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: 'Notification not found'
      });
    }

    // Verify notification belongs to user
    if (notification.user.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to update this notification'
      });
    }

    notification.isRead = true;
    notification.readAt = Date.now();
    await notification.save();

    res.status(200).json({
      success: true,
      data: notification
    });
  } catch (error) {
    logger.error('Mark as read error:', error);
    res.status(500).json({
      success: false,
      message: 'Error marking notification as read',
      error: error.message
    });
  }
};

// @desc    Mark all notifications as read
// @route   PUT /api/notifications/read-all
// @access  Private
exports.markAllAsRead = async (req, res, _next) => {
  try {
    await Notification.updateMany(
      { user: req.user.id, isRead: false },
      { isRead: true, readAt: Date.now() }
    );

    res.status(200).json({
      success: true,
      message: 'All notifications marked as read'
    });
  } catch (error) {
    logger.error('Mark all as read error:', error);
    res.status(500).json({
      success: false,
      message: 'Error marking all notifications as read',
      error: error.message
    });
  }
};

// @desc    Delete notification
// @route   DELETE /api/notifications/:id
// @access  Private
exports.deleteNotification = async (req, res, _next) => {
  try {
    const notification = await Notification.findById(req.params.id);

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: 'Notification not found'
      });
    }

    // Verify notification belongs to user
    if (notification.user.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to delete this notification'
      });
    }

    await notification.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Notification deleted successfully'
    });
  } catch (error) {
    logger.error('Delete notification error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting notification',
      error: error.message
    });
  }
};

// @desc    Delete all read notifications
// @route   DELETE /api/notifications/read
// @access  Private
exports.deleteAllRead = async (req, res, _next) => {
  try {
    await Notification.deleteMany({
      user: req.user.id,
      isRead: true
    });

    res.status(200).json({
      success: true,
      message: 'All read notifications deleted successfully'
    });
  } catch (error) {
    logger.error('Delete all read error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting notifications',
      error: error.message
    });
  }
};

// @desc    Create and send notification
// @route   POST /api/notifications
// @access  Private (Admin only)
exports.createNotification = async (req, res, _next) => {
  try {
    const {
      userId,
      type,
      title,
      message,
      data,
      link,
      priority,
      sendEmail,
      sendPush
    } = req.body;

    const notification = await Notification.create({
      user: userId,
      type,
      title,
      message,
      data,
      link,
      priority
    });

    // Send email notification if requested
    if (sendEmail) {
      await sendEmailNotification(notification);
    }

    // Send push notification if requested
    if (sendPush) {
      await sendPushNotification(notification);
    }

    res.status(201).json({
      success: true,
      data: notification
    });
  } catch (error) {
    logger.error('Create notification error:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating notification',
      error: error.message
    });
  }
};

// Helper function to send email notification
async function sendEmailNotification(notification) {
  try {
    const site = await loadSiteSettings();
    // Settings > Notifications can turn notification emails off for everyone.
    if (site.connected && site.alerts?.userNotificationEmails === false) return;
    const user = await require('../models/User').findById(notification.user);
    if (!user || !user.email) return;

    let preferences = await NotificationPreferences.findOne({ user: user._id });
    if (!preferences) {
      preferences = await NotificationPreferences.create({ user: user._id });
    }
    if (!preferences.emailEnabled) return;

    const language = preferences.preferredLanguage || user.preferredLanguage || user.language || site.defaultLanguage || 'en';
    const emailTitle = notification.title.get(language) || notification.title.get('en');
    const emailMessage = notification.message.get(language) || notification.message.get('en');

    const email = buildNotificationEmail({
      title: emailTitle,
      message: emailMessage,
      link: notification.link,
      language,
      overrides: site.emails,
      siteName: site.siteName
    });
    const result = await sendEmail({ to: user.email, ...email, fromName: site.siteName });
    if (!result.success) return;
    notification.emailSent = true;
    notification.emailSentAt = Date.now();
    await notification.save();
  } catch (error) {
    logger.error('Send email notification error:', error);
  }
}

// Helper function to send push notification
async function sendPushNotification(notification) {
  try {
    const user = await require('../models/User').findById(notification.user);
    if (!user) return;
    let preferences = await NotificationPreferences.findOne({ user: user._id });
    if (!preferences) {
      preferences = await NotificationPreferences.create({ user: user._id });
    }
    if (!preferences.pushEnabled || !firebaseApp) return;
    const language = preferences.preferredLanguage || user.preferredLanguage || 'en';
    const title = notification.title.get(language) || notification.title.get('en');
    const body = notification.message.get(language) || notification.message.get('en');
    const tokens = preferences.fcmTokens || [];
    if (tokens.length === 0) {
      return;
    }
    const message = {
      notification: { title, body },
      data: {
        notificationId: notification._id.toString(),
        type: notification.type || ''
      },
      tokens
    };
    // sendMulticast was removed from firebase-admin; sendEachForMulticast
    // replaces it with the same per-token responses.
    const response = await getMessaging(firebaseApp).sendEachForMulticast(message);
    const invalidTokens = [];
    response.responses.forEach((resp, idx) => {
      if (!resp.success && INVALID_TOKEN_CODES.has(resp.error?.code)) {
        invalidTokens.push(tokens[idx]);
      }
    });
    if (invalidTokens.length > 0) {
      preferences.fcmTokens = preferences.fcmTokens.filter(token => !invalidTokens.includes(token));
      await preferences.save();
    }
    if (response.successCount === 0) return;
    notification.pushSent = true;
    notification.pushSentAt = Date.now();
    await notification.save();
  } catch (error) {
    logger.error('Send push notification error:', error);
  }
}

// Utility function to create notification (used by other controllers)
exports.createNotificationUtil = async (userId, type, titleObj, messageObj, data = {}, link = null) => {
  try {
    await Notification.create({
      user: userId,
      type,
      title: titleObj,
      message: messageObj,
      data,
      link
    });
  } catch (error) {
    logger.error('Create notification util error:', error);
  }
};
exports.notificationEmailHtml = notificationEmailHtml;
exports.buildNotificationEmail = buildNotificationEmail;
exports.sendPushNotification = sendPushNotification;
