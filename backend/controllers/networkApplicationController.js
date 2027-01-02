const crypto = require('crypto');
const fs = require('fs');
const mongoose = require('mongoose');
const multer = require('multer');

const NetworkApplication = require('../models/NetworkApplication');
const ConsultationService = require('../models/ConsultationService');
const User = require('../models/User');
const Trainer = require('../models/Trainer');
const Consultant = require('../models/Consultant');
const { audit } = require('../utils/audit');
const { scanBuffer } = require('../utils/malwareScanner');
const { getRestrictedCountries, refuseRestrictedCountry } = require('../utils/compliance');
const { sendEmail } = require('../services/emailService');
const logger = require('../utils/logger');
const rules = require('../utils/networkApplication');
const storage = require('../utils/networkApplicationStorage');
const emails = require('../utils/networkApplicationEmails');
const { loadSiteSettings } = require('../services/siteSettings');
const { alertAdmins } = require('../services/adminAlerts');

const ACCOUNT_LINK_TTL_MS = 72 * 60 * 60 * 1000;
const OPEN_STATUSES = ['new', 'under_review', 'interview'];

const hashValue = value =>
  crypto.createHash('sha256').update(String(value || '')).digest('hex');

const badRequest = (res, message, field) =>
  res.status(400).json({ success: false, message, ...(field ? { field } : {}) });

const UPLOAD_ERRORS = {
  LIMIT_FILE_SIZE: field => `${field} must be 5 MB or smaller`,
  LIMIT_FILE_COUNT: () => 'Too many files',
  LIMIT_UNEXPECTED_FILE: field => `${field} has too many files`,
  LIMIT_FIELD_VALUE: () => 'data is too long',
  LIMIT_FIELD_COUNT: () => 'Too many fields',
  LIMIT_PART_COUNT: () => 'Too many parts'
};

const upload = multer({
  storage: multer.memoryStorage(),
  // Browsers send file names as UTF-8; multer's default (latin1) turned
  // Arabic names into mojibake.
  defParamCharset: 'utf8',
  limits: {
    fileSize: rules.MAX_FILE_BYTES,
    files: 1 + rules.MAX_CERTIFICATES,
    fields: 2,
    fieldSize: 100 * 1024,
    parts: 10
  }
}).fields([
  { name: 'cv', maxCount: 1 },
  { name: 'certificates', maxCount: rules.MAX_CERTIFICATES }
]);

// Reads the multipart form; upload limits are answered as 400 with the
// field that broke them.
exports.receiveUpload = (req, res, next) =>
  upload(req, res, error => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      const field = error.field || 'files';
      const message = (UPLOAD_ERRORS[error.code] || (() => 'The upload could not be processed'))(field);
      return badRequest(res, message, field);
    }
    return next(error);
  });

// @route POST /api/network-applications (public)
exports.submitApplication = async (req, res, next) => {
  const written = [];
  try {
    let data;
    try {
      data = JSON.parse(String(req.body?.data || ''));
    } catch (error) {
      return badRequest(res, 'data must be valid JSON', 'data');
    }

    const automated = rules.automatedReason(data);
    if (automated) {
      // Logged without personal data, so a real person caught by a check
      // shows up in the logs.
      logger.warn('network_application.ignored', { reason: automated });
    }
    if (automated === 'honeypot') {
      // Answer as if it worked, so the bot learns nothing. Nothing is kept.
      return res.status(201).json({ success: true, data: {} });
    }
    if (automated === 'timing') {
      return badRequest(res, 'Unable to submit this application');
    }

    const payload = rules.buildNetworkApplicationPayload(data);

    // Option (a) of the compliance policy: applications from excluded
    // countries are refused; only the refusal is counted, without personal data.
    const restricted = new Set(await getRestrictedCountries());
    if (restricted.has(payload.countryOfResidence)) {
      return refuseRestrictedCountry(res, { form: 'network_application', reason: 'country', country: payload.countryOfResidence });
    }
    if (payload.coverageCountries.some(code => restricted.has(code))) {
      return badRequest(res, 'coverageCountries includes a country where we do not work', 'coverageCountries');
    }

    const files = rules.checkUploadedFiles(req.files);

    const knownServices = await ConsultationService.countDocuments({
      slug: { $in: payload.services },
      isPublished: true
    });
    if (knownServices !== payload.services.length) {
      return badRequest(res, 'services has a value that is not a valid choice', 'services');
    }

    const open = await NetworkApplication.exists({
      email: payload.email,
      status: { $in: OPEN_STATUSES }
    });
    if (open) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_APPLICATION',
        message: 'An application with this email address is already being reviewed'
      });
    }

    for (const file of [files.cv, ...files.certificates]) {
      await scanBuffer(file.buffer);
    }

    const id = new mongoose.Types.ObjectId();
    const now = new Date();
    const application = await NetworkApplication.create({
      _id: id,
      ...payload,
      cv: storage.storeFile(id, files.cv, written),
      certificates: files.certificates.map(file => storage.storeFile(id, file, written)),
      declaredAt: now,
      status: 'new',
      statusHistory: [{ from: null, to: 'new', at: now }],
      ipHash: hashValue(req.ip),
      userAgentHash: hashValue(req.get('user-agent') || '')
    });

    const result = await sendEmail(emails.applicationReceivedEmail(application, await loadSiteSettings()));
    if (!result.success) {
      logger.warn('network_application.confirmation_email_failed', {
        applicationNumber: application.applicationNumber
      });
    }
    alertAdmins('networkApplication', {
      name: application.fullName,
      email: application.email,
      applicationNumber: application.applicationNumber
    });

    return res.status(201).json({
      success: true,
      data: { applicationNumber: application.applicationNumber }
    });
  } catch (error) {
    try {
      storage.removePaths(written);
    } catch (cleanupError) {
      logger.error('network_application.cleanup_failed', { message: cleanupError.message });
    }
    if (error.field) {
      return badRequest(res, error.message, error.field);
    }
    return next(error);
  }
};

const HIDDEN = '-cv.storageKey -certificates.storageKey -ipHash -userAgentHash';
// Selecting only these keeps every other field: mixing them with named
// fields such as 'cv' would make MongoDB reject the projection.
const WITH_FILES = '+cv.storageKey +certificates.storageKey';

const escapeRegExp = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// @route GET /api/network-applications/admin
exports.listApplications = async (req, res, next) => {
  try {
    const query = {};
    if (req.query.status) {
      if (!rules.STATUSES.includes(req.query.status)) return badRequest(res, 'Invalid status');
      query.status = req.query.status;
    }
    if (req.query.type) {
      if (!rules.APPLICATION_TYPES.includes(req.query.type)) return badRequest(res, 'Invalid type');
      query.applicationType = req.query.type;
    }
    if (req.query.search) {
      const pattern = escapeRegExp(String(req.query.search).slice(0, 100));
      query.$or = ['fullName', 'email', 'applicationNumber', 'professionalTitle']
        .map(field => ({ [field]: { $regex: pattern, $options: 'i' } }));
    }
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);
    const [data, total] = await Promise.all([
      NetworkApplication.find(query)
        .select('applicationNumber fullName email countryOfResidence applicationType professionalTitle specialization yearsOfExperience status createdAt converted.at')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      NetworkApplication.countDocuments(query)
    ]);
    return res.json({ success: true, count: data.length, total, page, pages: Math.ceil(total / limit), data });
  } catch (error) {
    return next(error);
  }
};

// @route GET /api/network-applications/admin/:id
exports.getApplication = async (req, res, next) => {
  try {
    const data = await NetworkApplication.findById(req.params.id)
      .select(HIDDEN)
      .populate('notes.by', 'name email')
      .populate('statusHistory.by', 'name email');
    if (!data) return res.status(404).json({ success: false, message: 'Application not found' });
    return res.json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

const cleanNote = value => {
  if (value === undefined || value === null || value === '') return undefined;
  const note = String(value).replace(/\r\n?/g, '\n').trim();
  if (note.length > 2000) {
    const error = new Error('note must be at most 2000 characters');
    error.statusCode = 400;
    throw error;
  }
  return note || undefined;
};

// @route PUT /api/network-applications/admin/:id/status
exports.updateApplicationStatus = async (req, res, next) => {
  try {
    const status = req.body?.status;
    if (!rules.STATUSES.includes(status)) return badRequest(res, 'Invalid status');
    const note = cleanNote(req.body?.note);

    const current = await NetworkApplication.findById(req.params.id).select('status converted');
    if (!current) return res.status(404).json({ success: false, message: 'Application not found' });
    if (!rules.canChangeStatus(current.status, status)) {
      return badRequest(res, `An application cannot move from ${current.status} to ${status}`);
    }
    if (current.converted?.at) {
      return res.status(409).json({ success: false, message: 'This application already has a network profile' });
    }

    const now = new Date();
    const update = {
      $set: { status },
      $push: { statusHistory: { from: current.status, to: status, note, by: req.user._id, at: now } }
    };
    if (status === 'accepted' || status === 'rejected') update.$set.decidedAt = now;
    if (status === 'rejected') {
      update.$set.purgeAfter = new Date(now.getTime() + rules.REJECTED_RETENTION_MS);
    } else {
      // Reopening or accepting cancels any scheduled deletion.
      update.$unset = { purgeAfter: 1, ...(status === 'under_review' ? { decidedAt: 1 } : {}) };
    }

    const data = await NetworkApplication.findOneAndUpdate(
      { _id: current._id, status: current.status, 'converted.at': { $exists: false } },
      update,
      { returnDocument: 'after', runValidators: true }
    ).select(HIDDEN);
    if (!data) {
      return res.status(409).json({ success: false, message: 'The application was changed by someone else; reload it and try again' });
    }

    await audit(req, 'network_application.status', 'NetworkApplication', data._id, { status: current.status }, { status, reason: note });
    return res.json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

// @route POST /api/network-applications/admin/:id/notes
exports.addApplicationNote = async (req, res, next) => {
  try {
    const text = cleanNote(req.body?.text);
    if (!text) return badRequest(res, 'text is required');
    const data = await NetworkApplication.findByIdAndUpdate(
      req.params.id,
      { $push: { notes: { text, by: req.user._id, at: new Date() } } },
      { returnDocument: 'after', runValidators: true }
    ).select(HIDDEN).populate('notes.by', 'name email');
    if (!data) return res.status(404).json({ success: false, message: 'Application not found' });
    await audit(req, 'network_application.note', 'NetworkApplication', data._id, null, { count: data.notes.length });
    return res.json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

// @route GET /api/network-applications/admin/:id/files/:fileId
exports.downloadApplicationFile = async (req, res, next) => {
  try {
    const application = await NetworkApplication.findById(req.params.id).select(WITH_FILES);
    if (!application) return res.status(404).json({ success: false, message: 'Application not found' });
    const file = String(application.cv?._id) === String(req.params.fileId)
      ? application.cv
      : application.certificates.id(req.params.fileId);
    if (!file) return res.status(404).json({ success: false, message: 'File not found' });

    const target = storage.filePath(file.storageKey);
    if (!fs.existsSync(target)) return res.status(410).json({ success: false, message: 'The stored file is unavailable' });

    await audit(req, 'network_application.file_download', 'NetworkApplication', application._id, null, { reason: file === application.cv ? 'cv' : 'certificate' });
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type(file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(rules.safeFileName(file.originalName))}`);
    return res.sendFile(target);
  } catch (error) {
    return next(error);
  }
};

const proficiency = languages =>
  languages.map(item => ({ language: item.language, proficiency: item.level }));

// Readable names for a profile: the service names (English) and the sector
// names, instead of the codes the form stores.
const profileLabels = async application => {
  const slugs = application.services || [];
  const found = slugs.length
    ? await ConsultationService.find({ slug: { $in: slugs } }).select('slug name').lean()
    : [];
  const names = new Map(found.map(service => [service.slug, service.name?.en || service.slug]));
  return {
    services: slugs.map(slug => names.get(slug) || slug),
    sectors: (application.sectors || []).map(sector => rules.SECTOR_LABELS[sector] || sector)
  };
};

const trainerFrom = (application, user, labels) => ({
  user,
  fullName: application.fullName,
  title: { en: application.professionalTitle },
  expertise: [application.specialization],
  specializations: labels.services,
  bio: { en: application.bio },
  qualifications: [{ degree: application.highestQualification, field: application.specialization }],
  experience: application.yearsOfExperience,
  languages: proficiency(application.languages),
  hourlyRate: application.expectedRate?.unit === 'hour' ? application.expectedRate.amount : undefined,
  socialLinks: application.linkedinUrl ? { linkedin: application.linkedinUrl } : undefined,
  applicationStatus: 'under_review',
  isVerified: false
});

const consultantFrom = (application, user, labels) => ({
  user,
  fullName: application.fullName,
  professionalTitle: { en: application.professionalTitle },
  bio: { en: application.bio },
  expertise: [application.specialization, ...labels.services],
  industries: labels.sectors,
  countries: application.coverageCountries,
  languages: proficiency(application.languages),
  yearsOfExperience: application.yearsOfExperience,
  deliveryModes: application.deliveryMode === 'both' ? ['remote', 'onsite'] : [application.deliveryMode],
  verificationStatus: 'under_review',
  // Hidden from the public verification page until accredited.
  isPublic: false
});

// @route POST /api/network-applications/admin/:id/convert
// Creates the trainer and/or consultant profile of an accepted
// application, with an account for the applicant if they have none.
// The profile starts "under review": accreditation (number, QR code and
// public page) is issued later, after the pilot, from the Trainers page
// for trainers and the Consultants page for consultants.
exports.convertApplication = async (req, res, next) => {
  const created = { user: null, trainer: null, consultant: null };
  let claimed = null;
  try {
    // Claim the application first, so two clicks cannot convert it twice.
    claimed = await NetworkApplication.findOneAndUpdate(
      { _id: req.params.id, status: 'accepted', 'converted.at': { $exists: false } },
      { $set: { 'converted.at': new Date(), 'converted.by': req.user._id } },
      { returnDocument: 'after' }
    ).select(HIDDEN);
    if (!claimed) {
      const exists = await NetworkApplication.exists({ _id: req.params.id });
      if (!exists) return res.status(404).json({ success: false, message: 'Application not found' });
      return res.status(409).json({ success: false, message: 'Only accepted applications that have no profile yet can be converted' });
    }

    let user = await User.findOne({ email: claimed.email });
    let setupToken = null;
    if (!user) {
      user = new User({
        name: claimed.fullName.slice(0, 50),
        email: claimed.email,
        // Never used: the applicant sets their own password from the link.
        password: crypto.randomBytes(32).toString('hex'),
        phone: claimed.phone,
        country: claimed.countryOfResidence,
        language: claimed.preferredLanguage,
        isVerified: true
      });
      setupToken = user.getResetPasswordToken(ACCOUNT_LINK_TTL_MS);
      await user.save();
      created.user = user;
    }

    const wantsTrainer = claimed.applicationType !== 'consultant';
    const wantsConsultant = claimed.applicationType !== 'trainer';
    const labels = await profileLabels(claimed);
    let trainer = wantsTrainer ? await Trainer.findOne({ user: user._id }) : null;
    let consultant = wantsConsultant ? await Consultant.findOne({ user: user._id }) : null;
    if (wantsTrainer && !trainer) {
      trainer = await Trainer.create(trainerFrom(claimed, user._id, labels));
      created.trainer = trainer;
    }
    if (wantsConsultant && !consultant) {
      consultant = await Consultant.create(consultantFrom(claimed, user._id, labels));
      created.consultant = consultant;
    }

    const data = await NetworkApplication.findByIdAndUpdate(
      claimed._id,
      {
        $set: {
          'converted.user': user._id,
          ...(trainer ? { 'converted.trainer': trainer._id } : {}),
          ...(consultant ? { 'converted.consultant': consultant._id } : {})
        }
      },
      { returnDocument: 'after' }
    ).select(HIDDEN);

    const base = process.env.FRONTEND_URL || process.env.PUBLIC_BASE_URL || '';
    const link = setupToken ? `${base}/reset-password/${setupToken}` : null;
    const result = await sendEmail(emails.profileCreatedEmail(claimed, link, `${base}/login`, await loadSiteSettings()));
    if (!result.success) {
      logger.warn('network_application.profile_email_failed', { applicationNumber: claimed.applicationNumber });
    }

    await audit(req, 'network_application.convert', 'NetworkApplication', claimed._id, null, {
      status: 'converted',
      trainer: trainer?._id,
      changedFields: [
        created.user ? 'user' : null,
        created.trainer ? 'trainer' : null,
        created.consultant ? 'consultant' : null
      ].filter(Boolean)
    });

    return res.status(201).json({
      success: true,
      data,
      emailSent: Boolean(result.success),
      newAccount: Boolean(created.user)
    });
  } catch (error) {
    // Undo what this request created, and release the claim.
    try {
      if (created.consultant) await Consultant.deleteOne({ _id: created.consultant._id });
      if (created.trainer) await Trainer.deleteOne({ _id: created.trainer._id });
      if (created.user) await User.deleteOne({ _id: created.user._id });
      if (claimed) {
        await NetworkApplication.updateOne({ _id: claimed._id }, { $unset: { converted: 1 } });
      }
    } catch (rollbackError) {
      logger.error('network_application.convert_rollback_failed', { message: rollbackError.message });
    }
    return next(error);
  }
};

// @route DELETE /api/network-applications/admin/:id
// For a request from the applicant to delete their data.
exports.deleteApplication = async (req, res, next) => {
  try {
    const application = await NetworkApplication.findById(req.params.id).select(WITH_FILES);
    if (!application) return res.status(404).json({ success: false, message: 'Application not found' });
    storage.removeApplicationFiles(application);
    await NetworkApplication.deleteOne({ _id: application._id });
    await audit(req, 'network_application.delete', 'NetworkApplication', application._id, null, { reason: 'deleted by administrator' });
    return res.json({ success: true });
  } catch (error) {
    return next(error);
  }
};
