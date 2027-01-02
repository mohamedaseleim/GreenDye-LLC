const ContactMessage = require('../models/ContactMessage');
const { alertAdmins } = require('../services/adminAlerts');

const clean = (value) => String(value || '').replace(/[<>]/g, '').trim();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

exports.createContactMessage = async (req, res, next) => {
  try {
    const name = clean(req.body.name);
    const email = clean(req.body.email).toLowerCase();
    const subject = clean(req.body.subject);
    const message = clean(req.body.message);

    if (!name || !email || !subject || !message) {
      return res.status(400).json({ success: false, message: 'Name, email, subject and message are required' });
    }
    if (!emailPattern.test(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address' });
    }
    if (name.length > 120 || email.length > 254 || subject.length > 200 || message.length > 5000) {
      return res.status(400).json({ success: false, message: 'One or more fields exceed the allowed length' });
    }

    const data = await ContactMessage.create({
      name, email, subject, message,
      ipAddress: req.ip,
      userAgent: req.get('user-agent') || ''
    });
    alertAdmins('contactMessage', { name, email, subject });

    return res.status(201).json({ success: true, message: 'Message received successfully', data: { id: data._id } });
  } catch (error) { next(error); }
};

exports.getContactMessages = async (req, res, next) => {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);
    const query = {};
    if (req.query.status) query.status = req.query.status;
    const [data, total] = await Promise.all([
      ContactMessage.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      ContactMessage.countDocuments(query)
    ]);
    res.json({ success: true, data, count: data.length, total, page, pages: Math.ceil(total / limit) });
  } catch (error) { next(error); }
};

exports.updateContactMessage = async (req, res, next) => {
  try {
    const allowed = {};
    const validStatuses = ['new', 'in_progress', 'resolved', 'spam'];

    if (req.body.status !== undefined) {
      if (!validStatuses.includes(req.body.status)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid contact message status'
        });
      }

      allowed.status = req.body.status;
      allowed.resolvedAt =
        req.body.status === 'resolved'
          ? new Date()
          : null;
    }

    if (req.body.adminNotes !== undefined) {
      if (
        req.body.adminNotes !== null
        && typeof req.body.adminNotes !== 'string'
      ) {
        return res.status(400).json({
          success: false,
          message: 'Administrative notes must be a string'
        });
      }

      allowed.adminNotes = clean(req.body.adminNotes);

      if (allowed.adminNotes.length > 3000) {
        return res.status(400).json({
          success: false,
          message: 'Administrative notes exceed 3000 characters'
        });
      }
    }

    if (
      !Object.prototype.hasOwnProperty.call(allowed, 'status')
      && !Object.prototype.hasOwnProperty.call(allowed, 'adminNotes')
    ) {
      return res.status(400).json({
        success: false,
        message: 'No supported contact message fields were provided'
      });
    }

    allowed.assignedTo = req.user._id;

    const data = await ContactMessage.findByIdAndUpdate(
      req.params.id,
      { $set: allowed },
      {
        returnDocument: 'after',
        runValidators: true
      }
    );

    if (!data) {
      return res.status(404).json({
        success: false,
        message: 'Contact message not found'
      });
    }

    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

exports.deleteContactMessage = async (req, res, next) => {
  try {
    const data = await ContactMessage.findById(req.params.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: 'Contact message not found'
      });
    }

    await data.deleteOne();

    res.json({
      success: true,
      message: 'Contact message deleted successfully'
    });
  } catch (error) {
    next(error);
  }
};
