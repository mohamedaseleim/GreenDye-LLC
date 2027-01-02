// Admin review of consultant profiles: list, view, approve (accredit),
// reject and suspend. Approval issues an accreditation number valid for one
// year, a public verification page with a QR code, and the consultant role.

const crypto = require('crypto');
const mongoose = require('mongoose');
const QRCode = require('qrcode');
const Consultant = require('../models/Consultant');
const User = require('../models/User');
const { audit } = require('../utils/audit');
const { screeningGate, sendGate } = require('../utils/sanctionsScreening');

const STATUSES = ['pending', 'under_review', 'verified', 'rejected', 'suspended', 'expired', 'revoked'];
const CLIENT_ROLES = ['individual_client', 'organization_client'];
const NOTE_MAX = 2000;

// Which statuses each action may start from.
const ACTIONS = {
  approve: ['pending', 'under_review', 'rejected', 'suspended', 'expired'],
  reject: ['pending', 'under_review'],
  suspend: ['verified']
};

const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const badRequest = (res, message) => res.status(400).json({ success: false, message });
const validId = id => mongoose.Types.ObjectId.isValid(id);
const noteOf = body => String(body?.note ?? '').trim();

const siteUrl = () => String(process.env.FRONTEND_URL || process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, '');
const newAccreditationNumber = year => `GDC-${year}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

// Gives the user the consultant role. A client keeps nothing else, so
// "consultant" becomes their main role; staff and trainers keep theirs.
const grantRole = async userId => {
  await User.updateOne({ _id: userId }, { $addToSet: { roles: 'consultant' } });
  await User.updateOne({ _id: userId, role: { $in: CLIENT_ROLES } }, { $set: { role: 'consultant' } });
};

// Takes the consultant role away. If it was the main role, the main role
// becomes trainer when they are one, otherwise individual client.
const removeRole = async userId => {
  await User.updateOne({ _id: userId }, { $pull: { roles: 'consultant' } });
  const user = await User.findById(userId).select('role roles');
  if (user && user.role === 'consultant') {
    user.role = (user.roles || []).includes('trainer') ? 'trainer' : 'individual_client';
    await user.save({ validateModifiedOnly: true });
  }
};

// @route GET /api/admin/consultants?status=&search=&page=&limit=
exports.listConsultants = async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.status) {
      if (!STATUSES.includes(req.query.status)) return badRequest(res, 'Unknown status');
      filter.verificationStatus = req.query.status;
    }
    const search = String(req.query.search || '').trim().slice(0, 100);
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ fullName: pattern }, { consultantId: pattern }, { accreditationNumber: pattern }];
    }
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const [data, total] = await Promise.all([
      Consultant.find(filter)
        .select('-qrCode -statusHistory')
        .populate('user', 'name email')
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Consultant.countDocuments(filter)
    ]);
    res.json({ success: true, data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) {
    next(error);
  }
};

// @route GET /api/admin/consultants/:id
exports.getConsultant = async (req, res, next) => {
  try {
    if (!validId(req.params.id)) return res.status(404).json({ success: false, message: 'Consultant not found' });
    const data = await Consultant.findById(req.params.id)
      .populate('user', 'name email role roles')
      .populate('reviewedBy', 'name')
      .populate('statusHistory.by', 'name');
    if (!data) return res.status(404).json({ success: false, message: 'Consultant not found' });
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

// Moves a consultant to a new status only if it is still in one of the
// statuses the action allows, so two admins cannot act on the same profile
// at once.
const changeStatus = async (req, res, action, buildUpdate) => {
  if (!validId(req.params.id)) return res.status(404).json({ success: false, message: 'Consultant not found' });
  const note = noteOf(req.body);
  if (note.length > NOTE_MAX) return badRequest(res, `The note must be ${NOTE_MAX} characters or fewer`);
  if (action !== 'approve' && !note) return badRequest(res, 'Give a reason');

  const current = await Consultant.findById(req.params.id).select('verificationStatus consultantId accreditationNumber user');
  if (!current) return res.status(404).json({ success: false, message: 'Consultant not found' });
  if (!ACTIONS[action].includes(current.verificationStatus)) {
    return res.status(409).json({ success: false, message: `A ${current.verificationStatus} consultant cannot be ${action === 'approve' ? 'approved' : `${action}ed`}` });
  }
  if (action === 'approve') {
    const gate = await screeningGate('consultant', current._id);
    if (!gate.ok) return sendGate(res, gate);
  }

  const now = new Date();
  const { set, status } = await buildUpdate(current, now);
  const updated = await Consultant.findOneAndUpdate(
    { _id: current._id, verificationStatus: current.verificationStatus },
    {
      $set: { ...set, verificationStatus: status, reviewedBy: req.user._id, reviewedAt: now, reviewNotes: note || undefined },
      $push: { statusHistory: { status, at: now, by: req.user._id, note: note || undefined } }
    },
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) return res.status(409).json({ success: false, message: 'This consultant was changed by someone else. Reload and try again.' });

  await audit(req, `consultant.${action}`, 'Consultant', updated._id,
    { verificationStatus: current.verificationStatus },
    { verificationStatus: status, accreditationNumber: updated.accreditationNumber, note: note || undefined });
  return updated;
};

// @route PUT /api/admin/consultants/:id/approve  { note? }
exports.approveConsultant = async (req, res, next) => {
  try {
    const updated = await changeStatus(req, res, 'approve', async (current, now) => {
      const expiry = new Date(now);
      expiry.setFullYear(expiry.getFullYear() + 1);
      const verificationUrl = `${siteUrl()}/verify/consultant/${current.consultantId}`;
      return {
        status: 'verified',
        set: {
          isPublic: true,
          accreditationNumber: current.accreditationNumber || newAccreditationNumber(now.getFullYear()),
          accreditationIssueDate: now,
          accreditationExpiryDate: expiry,
          verificationUrl,
          qrCode: await QRCode.toDataURL(verificationUrl, { errorCorrectionLevel: 'H', margin: 2 })
        }
      };
    });
    if (!updated || res.headersSent) return undefined;
    await grantRole(updated.user);
    return res.json({ success: true, data: updated });
  } catch (error) {
    return next(error);
  }
};

// @route PUT /api/admin/consultants/:id/reject  { note }
exports.rejectConsultant = async (req, res, next) => {
  try {
    const updated = await changeStatus(req, res, 'reject', async () => ({ status: 'rejected', set: { isPublic: false } }));
    if (!updated || res.headersSent) return undefined;
    return res.json({ success: true, data: updated });
  } catch (error) {
    return next(error);
  }
};

// @route PUT /api/admin/consultants/:id/suspend  { note }
// The verification page stays public and shows "suspended".
exports.suspendConsultant = async (req, res, next) => {
  try {
    const updated = await changeStatus(req, res, 'suspend', async () => ({ status: 'suspended', set: {} }));
    if (!updated || res.headersSent) return undefined;
    await removeRole(updated.user);
    return res.json({ success: true, data: updated });
  } catch (error) {
    return next(error);
  }
};

exports.ACTIONS = ACTIONS;
