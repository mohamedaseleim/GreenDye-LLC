// Admin records of sanctions screenings: list a person's screenings, record
// a new one (with an optional screenshot or PDF of the search result), and
// download that evidence. Records are never edited or deleted.

const fs = require('fs');
const mongoose = require('mongoose');
const multer = require('multer');

const SanctionsScreening = require('../models/SanctionsScreening');
const ScreeningRun = require('../models/ScreeningRun');
const { processRun, reserveRun } = require('../jobs/cslScreening');
const Trainer = require('../models/Trainer');
const Consultant = require('../models/Consultant');
const User = require('../models/User');
const { audit } = require('../utils/audit');
const { scanBuffer } = require('../utils/malwareScanner');
const logger = require('../utils/logger');
const { CERTIFICATE_TYPES, FILE_SIGNATURES, MAX_FILE_BYTES, safeFileName } = require('../utils/networkApplication');
const rules = require('../utils/sanctionsScreening');
const evidenceStorage = require('../utils/screeningEvidenceStorage');

const MODELS = { trainer: Trainer, consultant: Consultant, client: User };

const badRequest = (res, message, field) =>
  res.status(400).json({ success: false, message, ...(field ? { field } : {}) });

const upload = multer({
  storage: multer.memoryStorage(),
  defParamCharset: 'utf8',
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 10, fieldSize: 20 * 1024, parts: 12 }
}).single('evidence');

// Reads the multipart form; upload limits are answered as 400.
exports.receiveEvidence = (req, res, next) =>
  upload(req, res, error => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      return badRequest(res, error.code === 'LIMIT_FILE_SIZE' ? 'evidence must be 5 MB or smaller' : 'The upload is not valid', 'evidence');
    }
    return next(error);
  });

// What the API shows of a record: everything except where the file is kept.
const publicRecord = record => {
  const { evidence, ...rest } = record;
  return {
    ...rest,
    evidence: evidence && evidence.originalName
      ? { originalName: evidence.originalName, mimeType: evidence.mimeType, size: evidence.size }
      : null
  };
};

const statusOf = latest => {
  const gate = rules.evaluate(latest);
  return { ok: gate.ok, code: gate.code, validUntil: gate.validUntil || null, validDays: rules.VALID_DAYS };
};

const PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

// @route GET /api/admin/screenings?subjectType=trainer&subject=<id>&page=1&limit=20
// Newest first, a page at a time: every record stays reachable for the ten
// years they are kept.
exports.listScreenings = async (req, res, next) => {
  try {
    const { subjectType, subject } = req.query;
    if (!SanctionsScreening.SUBJECT_TYPES.includes(subjectType)) return badRequest(res, 'subjectType must be trainer, consultant or client', 'subjectType');
    if (!mongoose.Types.ObjectId.isValid(String(subject || ''))) return badRequest(res, 'subject is not a valid id', 'subject');
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || PAGE_SIZE, 1), MAX_PAGE_SIZE);
    const filter = { subjectType, subject };
    const [records, total, latest] = await Promise.all([
      SanctionsScreening.find(filter)
        .sort({ screenedAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('screenedBy', 'name')
        .lean(),
      SanctionsScreening.countDocuments(filter),
      rules.latestScreening(subjectType, subject)
    ]);
    return res.json({
      success: true,
      data: records.map(publicRecord),
      status: statusOf(latest),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    return next(error);
  }
};

const checkEvidence = file => {
  if (!CERTIFICATE_TYPES.includes(file.mimetype)) throw Object.assign(new Error('evidence must be a PDF, JPEG or PNG file'), { statusCode: 400 });
  if (!file.size || file.size > MAX_FILE_BYTES) throw Object.assign(new Error('evidence must be 5 MB or smaller'), { statusCode: 400 });
  if (!FILE_SIGNATURES[file.mimetype](file.buffer)) throw Object.assign(new Error('evidence content does not match its file type'), { statusCode: 400 });
};

// @route POST /api/admin/screenings  (multipart: fields + optional "evidence" file)
exports.createScreening = async (req, res, next) => {
  let stored;
  try {
    let payload;
    try {
      payload = rules.parseScreeningPayload(req.body);
      if (req.file) checkEvidence(req.file);
    } catch (error) {
      if (error.statusCode === 400) return badRequest(res, error.message, error.field || (req.file ? 'evidence' : undefined));
      throw error;
    }

    const exists = await MODELS[payload.subjectType].exists({ _id: payload.subject });
    if (!exists) return res.status(404).json({ success: false, message: 'The person to screen was not found' });

    // A possible match from the daily check needs a reasoned answer.
    if (payload.result === 'no_match') {
      const latest = await rules.latestScreening(payload.subjectType, payload.subject);
      if (latest && latest.result === 'possible_match') {
        return badRequest(res, 'The daily check found a possible match: record "Possible match cleared" with the reason, or "Confirmed match"', 'result');
      }
    }

    if (req.file) await scanBuffer(req.file.buffer);

    const id = new mongoose.Types.ObjectId();
    if (req.file) stored = evidenceStorage.storeFile(id, req.file);
    let record;
    try {
      record = await SanctionsScreening.create({
        _id: id,
        ...payload,
        subjectModel: SanctionsScreening.SUBJECT_MODELS[payload.subjectType],
        evidence: stored ? stored.evidence : undefined,
        screenedBy: req.user._id,
        screenedAt: new Date()
      });
    } catch (error) {
      if (stored) evidenceStorage.removeFile(stored.target);
      if (error.name === 'ValidationError') return badRequest(res, Object.values(error.errors)[0].message);
      throw error;
    }

    await audit(req, 'sanctions_screening.create', 'SanctionsScreening', record._id, null, {
      subjectType: payload.subjectType,
      subject: payload.subject,
      result: payload.result,
      names: payload.names.length,
      evidence: Boolean(stored)
    });
    if (payload.result === 'match') {
      logger.warn('sanctions_screening.match', { subjectType: payload.subjectType, subject: payload.subject, screening: String(record._id) });
    }

    const plain = record.toObject();
    return res.status(201).json({ success: true, data: publicRecord(plain), status: statusOf(plain) });
  } catch (error) {
    return next(error);
  }
};

// @route GET /api/admin/screenings/:id/evidence
exports.downloadEvidence = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(String(req.params.id || ''))) return res.status(404).json({ success: false, message: 'Screening not found' });
    const record = await SanctionsScreening.findById(req.params.id).select('+evidence.storageKey');
    if (!record || !record.evidence || !record.evidence.storageKey) {
      return res.status(404).json({ success: false, message: 'This screening has no evidence file' });
    }
    const target = evidenceStorage.filePath(record.evidence.storageKey);
    if (!fs.existsSync(target)) return res.status(410).json({ success: false, message: 'The stored file is unavailable' });

    await audit(req, 'sanctions_screening.evidence_download', 'SanctionsScreening', record._id, null, null);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type(record.evidence.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(safeFileName(record.evidence.originalName))}`);
    return res.sendFile(target);
  } catch (error) {
    return next(error);
  }
};

// @route GET /api/admin/screenings/runs?limit=10
// The latest runs of the daily automatic check.
exports.listRuns = async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
    const data = await ScreeningRun.find({})
      .sort({ startedAt: -1, _id: -1 })
      .limit(limit)
      .select('-lock')
      .populate('startedBy', 'name')
      .lean();
    return res.json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

const RECENT_RUN_MS = 10 * 60 * 1000;

// @route POST /api/admin/screenings/runs
// Starts the automatic check now. The run is reserved before answering
// (one at a time, none within 10 minutes of the last), then it goes on in
// the background; the list of runs shows when it has finished.
exports.startRun = async (req, res, next) => {
  try {
    let run;
    try {
      run = await reserveRun({ trigger: 'manual', startedBy: req.user._id, cooldownMs: RECENT_RUN_MS });
    } catch (error) {
      if (error.statusCode === 409) return res.status(409).json({ success: false, message: error.message });
      throw error;
    }
    processRun(run).catch(error => logger.error('csl_screening.failed', { message: error.message }));
    await audit(req, 'sanctions_screening.run_started', 'ScreeningRun', run._id, null, null);
    return res.status(202).json({ success: true, data: { _id: run._id }, message: 'The check has started. It usually takes a minute or two.' });
  } catch (error) {
    return next(error);
  }
};

// @route GET /api/admin/screenings/pending-review
// People whose latest screening is a possible match from the automatic
// check: they need an administrator's answer.
exports.pendingReview = async (req, res, next) => {
  try {
    const rows = await SanctionsScreening.aggregate([
      { $sort: { screenedAt: -1, _id: -1 } },
      {
        $group: {
          _id: { subjectType: '$subjectType', subject: '$subject' },
          result: { $first: '$result' },
          screenedAt: { $first: '$screenedAt' },
          names: { $first: '$names' },
          matches: { $first: '$matches' }
        }
      },
      { $match: { result: 'possible_match' } },
      { $sort: { screenedAt: -1 } },
      { $limit: 100 }
    ]);
    const data = rows.map(row => ({
      subjectType: row._id.subjectType,
      subject: row._id.subject,
      name: row.names?.[0]?.name || '',
      screenedAt: row.screenedAt,
      matches: (row.matches || []).length
    }));
    return res.json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};
