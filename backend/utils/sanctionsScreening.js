// Rules for sanctions screening records: checking what an administrator
// submits, and the check that approvals and contract signatures rely on.

const mongoose = require('mongoose');
const SanctionsScreening = require('../models/SanctionsScreening');

const { SUBJECT_TYPES, MANUAL_RESULTS, NAME_ROLES } = SanctionsScreening;

// A screening counts for approvals and signatures for this many days.
const VALID_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_NAMES = 20;

const fieldError = (field, message) =>
  Object.assign(new Error(`${field} ${message}`), { statusCode: 400, field });

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

const parseNames = raw => {
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch (error) {
      throw fieldError('names', 'must be a list');
    }
  }
  if (!Array.isArray(list)) throw fieldError('names', 'must be a list');
  const names = list.map(item => {
    const entry = typeof item === 'string' ? { name: item } : (item || {});
    const name = text(entry.name, 200);
    const role = entry.role || 'person';
    if (!NAME_ROLES.includes(role)) throw fieldError('names', `has an unknown role "${role}"`);
    const result = { name, role };
    if (entry.ownershipPercent !== undefined && entry.ownershipPercent !== null && entry.ownershipPercent !== '') {
      const percent = Number(entry.ownershipPercent);
      if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
        throw fieldError('names', 'has an ownership share that is not between 0 and 100');
      }
      result.ownershipPercent = percent;
    }
    return result;
  }).filter(entry => entry.name);
  if (!names.length) throw fieldError('names', 'needs at least one name');
  if (names.length > MAX_NAMES) throw fieldError('names', `must have at most ${MAX_NAMES} names`);
  return names;
};

// Checks and normalises what an administrator submits for a new screening.
const parseScreeningPayload = (body = {}) => {
  const subjectType = body.subjectType;
  if (!SUBJECT_TYPES.includes(subjectType)) throw fieldError('subjectType', 'must be trainer, consultant or client');
  if (!mongoose.Types.ObjectId.isValid(String(body.subject || ''))) throw fieldError('subject', 'is not a valid id');
  const result = body.result;
  if (!MANUAL_RESULTS.includes(result)) throw fieldError('result', 'must be no_match, cleared or match');
  const clearedReason = text(body.clearedReason, 1000);
  if (result === 'cleared' && !clearedReason) {
    throw fieldError('clearedReason', 'is required when a possible match was cleared');
  }
  const notes = text(body.notes, 2000);
  return {
    subjectType,
    subject: String(body.subject),
    names: parseNames(body.names),
    result,
    ...(result === 'cleared' ? { clearedReason } : {}),
    ...(notes ? { notes } : {})
  };
};

const latestScreening = (subjectType, subject) =>
  SanctionsScreening.findOne({ subjectType, subject })
    .sort({ screenedAt: -1, _id: -1 })
    .lean();

// Whether the latest screening allows approving the person or signing a
// contract with them: it must be recent and must not be a confirmed match.
const evaluate = (latest, now = new Date()) => {
  if (!latest) {
    return { ok: false, code: 'SCREENING_REQUIRED', message: 'Record a sanctions screening first.' };
  }
  if (latest.result === 'match') {
    return {
      ok: false,
      code: 'SCREENING_MATCH',
      latest,
      message: 'The latest sanctions screening found a confirmed match. Do not go ahead: consult a lawyer, and if money was received from this person, hold it and report it to OFAC within 10 business days.'
    };
  }
  if (latest.result === 'possible_match') {
    return {
      ok: false,
      code: 'SCREENING_REVIEW',
      latest,
      message: 'The daily automatic check found a possible match on the Consolidated Screening List. Review it and record the result before going ahead.'
    };
  }
  const validUntil = new Date(new Date(latest.screenedAt).getTime() + VALID_DAYS * DAY_MS);
  if (validUntil < now) {
    return {
      ok: false,
      code: 'SCREENING_EXPIRED',
      latest,
      validUntil,
      message: `The latest sanctions screening is more than ${VALID_DAYS} days old. Screen again first.`
    };
  }
  return { ok: true, code: 'SCREENING_CLEAR', latest, validUntil };
};

const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The latest screening of a person that searched this organization name.
const latestEntityScreening = (subjectType, subject, entityName) =>
  SanctionsScreening.findOne({
    subjectType,
    subject,
    names: { $elemMatch: { role: 'entity', name: new RegExp(`^\\s*${escapeRegex(entityName.trim())}\\s*$`, 'i') } }
  })
    .sort({ screenedAt: -1, _id: -1 })
    .lean();

// The check approvals and signatures rely on. For a client acting for an
// organization, the organization must have been screened too: a clear
// screening for one organization does not cover another.
const screeningGate = async (subjectType, subject, { entityName, now = new Date() } = {}) => {
  const gate = evaluate(await latestScreening(subjectType, subject), now);
  const organization = typeof entityName === 'string' ? entityName.trim() : '';
  if (!gate.ok || !organization) return gate;
  const entityGate = evaluate(await latestEntityScreening(subjectType, subject, organization), now);
  if (entityGate.ok) return gate;
  if (entityGate.code === 'SCREENING_REQUIRED') {
    return { ...entityGate, message: `Record a sanctions screening of the organization "${organization}" first.` };
  }
  return entityGate;
};

const sendGate = (res, gate) =>
  res.status(409).json({ success: false, code: gate.code, message: gate.message });

module.exports = {
  DAY_MS,
  MAX_NAMES,
  VALID_DAYS,
  evaluate,
  latestEntityScreening,
  latestScreening,
  parseNames,
  parseScreeningPayload,
  screeningGate,
  sendGate
};
