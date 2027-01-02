// Emails the administrator about new activity on the site, as chosen in
// Settings > Notifications: to the alerts address (or the contact email of
// General), in the chosen language (or the site's default language).
// Sent after the visitor has their answer; a failure is only logged.
const { sendTemplateEmail } = require('./templateEmail');
const { loadSiteSettings } = require('./siteSettings');
const logger = require('../utils/logger');

const EVENTS = {
  consultationRequest: { template: 'adminConsultationRequest', page: '/admin/consultation-requests' },
  contactMessage: { template: 'adminContactMessage', page: '/admin/contact-messages' },
  publicInquiry: { template: 'adminPublicInquiry', page: '/admin/public-inquiries' },
  networkApplication: { template: 'adminNetworkApplication', page: '/admin/network-applications' }
};

const send = async (event, values) => {
  const site = await loadSiteSettings();
  // Without the database (scripts, tests) there are no settings to follow.
  if (!site.connected) return { sent: false, reason: 'no_settings' };
  const alerts = site.alerts || {};
  if (alerts.events?.[event] === false) return { sent: false, reason: 'off' };
  const to = alerts.adminEmail || site.contactEmail;
  if (!to) return { sent: false, reason: 'no_recipient' };
  const base = process.env.FRONTEND_URL || 'https://consulting.greendye.org';
  const result = await sendTemplateEmail(EVENTS[event].template, {
    to,
    language: alerts.language || site.defaultLanguage,
    values,
    link: `${base}${EVENTS[event].page}`
  });
  if (!result?.success) logger.warn('admin_alert.failed', { event, reason: result?.error });
  return { sent: Boolean(result?.success) };
};

// Fire and forget: the caller does not wait for the email. Not sent while
// the test suites run (the alerts have their own tests).
const alertAdmins = (event, values = {}) => {
  if (!EVENTS[event] || process.env.NODE_ENV === 'test') return;
  setImmediate(() => {
    send(event, values).catch(error => logger.warn('admin_alert.failed', { event, reason: error.message }));
  });
};

module.exports = { alertAdmins, sendAdminAlert: send, ALERT_EVENTS: Object.keys(EVENTS) };
