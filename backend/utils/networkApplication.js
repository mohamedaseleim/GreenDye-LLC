// Rules for the "Join our network" form: which fields are accepted, how
// each one is checked, and how an application moves between statuses.
// Kept free of database calls so it can be unit tested on its own.

const { parsePhoneNumberFromString } = require('libphonenumber-js');
const { isCountryCode, normalizeCountryCode } = require('./countries');

const APPLICATION_TYPES = Object.freeze(['trainer', 'consultant', 'both']);
const DELIVERY_MODES = Object.freeze(['remote', 'onsite', 'both']);
const LANGUAGE_LEVELS = Object.freeze(['basic', 'intermediate', 'advanced', 'native']);
const RATE_UNITS = Object.freeze(['hour', 'day']);
const PREFERRED_LANGUAGES = Object.freeze(['en', 'ar', 'fr']);

const SECTORS = Object.freeze([
  'agriculture', 'food', 'industry', 'energy', 'water', 'environment',
  'health', 'education', 'government', 'ngo', 'finance', 'trade',
  'technology', 'construction', 'tourism', 'other'
]);

// English names of the sectors, used when a profile is created from an
// application (profiles store readable names, not the form's codes).
const SECTOR_LABELS = Object.freeze({
  agriculture: 'Agriculture',
  food: 'Food industry',
  industry: 'Manufacturing',
  energy: 'Energy',
  water: 'Water',
  environment: 'Environment',
  health: 'Health',
  education: 'Education',
  government: 'Government',
  ngo: 'NGOs and development',
  finance: 'Finance and banking',
  trade: 'Trade and retail',
  technology: 'Technology',
  construction: 'Construction',
  tourism: 'Tourism and hospitality',
  other: 'Other'
});

// ISO 639-1 codes offered in the form. Names are shown in the visitor's
// language by the browser (Intl.DisplayNames).
const LANGUAGE_CODES = Object.freeze([
  'ar', 'en', 'fr', 'es', 'pt', 'de', 'it', 'ru', 'tr', 'fa', 'ur', 'hi',
  'bn', 'zh', 'ja', 'ko', 'ms', 'id', 'sw', 'ha', 'yo', 'am', 'so', 'wo'
]);

const DECLARATIONS = Object.freeze([
  'accurate',
  'verificationConsent',
  'sanctionsDeclaration',
  'codeOfConduct',
  'privacy'
]);

// Change this date whenever the wording of the declarations changes, so
// each application records which version the applicant agreed to.
const DECLARATIONS_VERSION = '2026-12-30';

const STATUSES = Object.freeze(['new', 'under_review', 'interview', 'accepted', 'rejected']);

const STATUS_TRANSITIONS = Object.freeze({
  new: ['under_review', 'rejected'],
  under_review: ['interview', 'accepted', 'rejected'],
  interview: ['accepted', 'rejected'],
  accepted: ['rejected'],
  rejected: ['under_review']
});

// Rejected applications are deleted, with their files, after this time.
const REJECTED_RETENTION_MS = 365 * 24 * 60 * 60 * 1000;

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_CERTIFICATES = 5;
const CV_TYPES = Object.freeze(['application/pdf']);
const CERTIFICATE_TYPES = Object.freeze(['application/pdf', 'image/jpeg', 'image/png']);

const MINIMUM_FORM_TIME_MS = 5000;
const MAXIMUM_FORM_AGE_MS = 24 * 60 * 60 * 1000;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const fieldError = (field, message) => {
  const error = new Error(`${field} ${message}`);
  error.statusCode = 400;
  error.field = field;
  return error;
};

const isPlainObject = value =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

// Removes control characters and surrounding spaces; keeps new lines only
// where a field allows several lines.
const cleanText = (value, multiline) => {
  const text = String(value)
    .normalize('NFC')
    .replace(multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, '')
    .replace(/\r\n?/g, '\n');
  return text.trim();
};

const textValue = (value, field, { required = false, min = 0, max = 200, multiline = false } = {}) => {
  if (value === undefined || value === null || value === '') {
    if (required) throw fieldError(field, 'is required');
    return undefined;
  }
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw fieldError(field, 'must be text');
  }
  const cleaned = cleanText(value, multiline);
  if (required && !cleaned) throw fieldError(field, 'is required');
  if (cleaned.length < min) throw fieldError(field, `must be at least ${min} characters`);
  if (cleaned.length > max) throw fieldError(field, `must be at most ${max} characters`);
  return cleaned || undefined;
};

const text = (data, field, options) => textValue(data[field], field, options);

const oneOf = (data, field, allowed, { required = true } = {}) => {
  const value = data[field];
  if (value === undefined || value === null || value === '') {
    if (required) throw fieldError(field, 'is required');
    return undefined;
  }
  if (!allowed.includes(value)) throw fieldError(field, 'is not a valid choice');
  return value;
};

const integer = (value, field, { required = false, min, max } = {}) => {
  if (value === undefined || value === null || value === '') {
    if (required) throw fieldError(field, 'is required');
    return undefined;
  }
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw fieldError(field, `must be a whole number from ${min} to ${max}`);
  }
  return number;
};

const email = (value, field, { required = true } = {}) => {
  if (value === undefined || value === null || value === '') {
    if (required) throw fieldError(field, 'is required');
    return undefined;
  }
  const cleaned = cleanText(String(value), false).toLowerCase();
  if (cleaned.length > 254 || !EMAIL_PATTERN.test(cleaned)) {
    throw fieldError(field, 'must be a valid email address');
  }
  return cleaned;
};

const list = (data, field, { required = false, max }) => {
  const value = data[field];
  if (value === undefined || value === null) {
    if (required) throw fieldError(field, 'is required');
    return [];
  }
  if (!Array.isArray(value)) throw fieldError(field, 'must be a list');
  if (required && value.length === 0) throw fieldError(field, 'is required');
  if (value.length > max) throw fieldError(field, `must have at most ${max} items`);
  return value;
};

const uniqueChoices = (data, field, allowed, options) => {
  const values = list(data, field, options);
  if (values.some(item => !allowed.includes(item))) {
    throw fieldError(field, 'has a value that is not a valid choice');
  }
  return [...new Set(values)];
};

const phoneNumber = value => {
  if (!value) throw fieldError('phone', 'is required');
  if (typeof value !== 'string') throw fieldError('phone', 'must be text');
  const parsed = parsePhoneNumberFromString(cleanText(value, false));
  if (!parsed || !parsed.isValid()) {
    throw fieldError('phone', 'must be a valid international number starting with +');
  }
  return parsed.number;
};

const linkedinUrl = value => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || value.length > 300) {
    throw fieldError('linkedinUrl', 'must be a LinkedIn address');
  }
  let url;
  try {
    url = new URL(cleanText(value, false));
  } catch (error) {
    throw fieldError('linkedinUrl', 'must be a LinkedIn address');
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || !(host === 'linkedin.com' || host.endsWith('.linkedin.com'))) {
    throw fieldError('linkedinUrl', 'must be a LinkedIn address');
  }
  url.hash = '';
  return url.toString();
};

const countryCode = (value, field) => {
  const code = normalizeCountryCode(value);
  if (!code) throw fieldError(field, 'is required');
  if (!isCountryCode(code)) throw fieldError(field, 'must be a valid country code');
  return code;
};

const SERVICE_SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;

// Checks and normalizes the JSON part of a submission. Returns only the
// fields the form is allowed to set; anything else in the input is ignored.
const buildNetworkApplicationPayload = data => {
  if (!isPlainObject(data)) throw fieldError('data', 'must be an object');

  const applicant = {
    fullName: text(data, 'fullName', { required: true, min: 2, max: 120 }),
    email: email(data.email, 'email'),
    phone: phoneNumber(data.phone),
    countryOfResidence: countryCode(data.countryOfResidence, 'countryOfResidence'),
    city: text(data, 'city', { required: true, min: 2, max: 100 }),
    linkedinUrl: linkedinUrl(data.linkedinUrl),
    preferredLanguage: PREFERRED_LANGUAGES.includes(data.preferredLanguage)
      ? data.preferredLanguage
      : 'en',

    applicationType: oneOf(data, 'applicationType', APPLICATION_TYPES),
    professionalTitle: text(data, 'professionalTitle', { required: true, min: 2, max: 150 }),
    highestQualification: text(data, 'highestQualification', { required: true, min: 2, max: 150 }),
    specialization: text(data, 'specialization', { required: true, min: 2, max: 150 }),
    yearsOfExperience: integer(data.yearsOfExperience, 'yearsOfExperience', { required: true, min: 0, max: 60 }),
    bio: text(data, 'bio', { required: true, min: 50, max: 1000, multiline: true }),
    sectors: uniqueChoices(data, 'sectors', SECTORS, { max: SECTORS.length }),

    deliveryMode: oneOf(data, 'deliveryMode', DELIVERY_MODES),
    availableDaysPerMonth: integer(data.availableDaysPerMonth, 'availableDaysPerMonth', { min: 1, max: 31 })
  };

  const services = list(data, 'services', { required: true, max: 20 });
  if (services.some(slug => typeof slug !== 'string' || !SERVICE_SLUG.test(slug))) {
    throw fieldError('services', 'has a value that is not a valid choice');
  }
  applicant.services = [...new Set(services)];

  const languages = list(data, 'languages', { required: true, max: 8 });
  const seenLanguages = new Set();
  applicant.languages = languages.map(item => {
    if (!isPlainObject(item)) throw fieldError('languages', 'has an invalid entry');
    if (!LANGUAGE_CODES.includes(item.language)) throw fieldError('languages', 'has a language that is not a valid choice');
    if (!LANGUAGE_LEVELS.includes(item.level)) throw fieldError('languages', 'has a level that is not a valid choice');
    if (seenLanguages.has(item.language)) throw fieldError('languages', 'lists the same language twice');
    seenLanguages.add(item.language);
    return { language: item.language, level: item.level };
  });

  const coverage = list(data, 'coverageCountries', { required: true, max: 80 });
  applicant.coverageCountries = [...new Set(coverage.map(value => countryCode(value, 'coverageCountries')))];

  if (data.expectedRate !== undefined && data.expectedRate !== null && data.expectedRate !== '') {
    if (!isPlainObject(data.expectedRate)) throw fieldError('expectedRate', 'is invalid');
    const amount = data.expectedRate.amount;
    if (amount !== undefined && amount !== null && amount !== '') {
      const value = Number(amount);
      if (!Number.isFinite(value) || value < 1 || value > 100000) {
        throw fieldError('expectedRate', 'must be an amount from 1 to 100000 USD');
      }
      if (!RATE_UNITS.includes(data.expectedRate.unit)) {
        throw fieldError('expectedRate', 'must be per hour or per day');
      }
      applicant.expectedRate = {
        amount: Math.round(value * 100) / 100,
        unit: data.expectedRate.unit,
        currency: 'USD'
      };
    }
  }

  const references = list(data, 'references', { required: true, max: 2 });
  if (references.length !== 2) throw fieldError('references', 'must include two professional references');
  applicant.references = references.map((item, index) => {
    if (!isPlainObject(item)) throw fieldError('references', 'has an invalid entry');
    const field = `references.${index}`;
    return {
      name: textValue(item.name, `${field}.name`, { required: true, min: 2, max: 120 }),
      organization: textValue(item.organization, `${field}.organization`, { required: true, min: 2, max: 150 }),
      email: email(item.email, `${field}.email`)
    };
  });
  if (applicant.references.some(item => item.email === applicant.email)) {
    throw fieldError('references', 'must not use your own email address');
  }
  if (applicant.references[0].email === applicant.references[1].email) {
    throw fieldError('references', 'must be two different people');
  }

  const declarations = isPlainObject(data.declarations) ? data.declarations : {};
  const missing = DECLARATIONS.filter(key => declarations[key] !== true);
  if (missing.length) throw fieldError('declarations', 'must all be accepted');
  applicant.declarations = Object.fromEntries(DECLARATIONS.map(key => [key, true]));
  applicant.declarationsVersion = DECLARATIONS_VERSION;

  return applicant;
};

// The hidden field and the time taken to fill the form. Bots fill the
// hidden field, or send the form faster than a person can. Returns
// 'honeypot', 'timing' or null.
const automatedReason = (data, now = Date.now()) => {
  if (!isPlainObject(data)) return null;
  if (data.companyWebsite) return 'honeypot';
  const started = Number(data.formStartedAt);
  if (!Number.isFinite(started)) return 'timing';
  const elapsed = now - started;
  return elapsed < MINIMUM_FORM_TIME_MS || elapsed > MAXIMUM_FORM_AGE_MS ? 'timing' : null;
};

const FILE_SIGNATURES = {
  'application/pdf': buffer => buffer.subarray(0, 5).toString('latin1') === '%PDF-',
  'image/png': buffer => buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': buffer => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
};

// Checks the uploaded files: one CV (PDF) and up to five certificates
// (PDF, JPEG or PNG), each up to 5 MB, with content matching the type.
const checkUploadedFiles = (files = {}) => {
  const cv = files.cv || [];
  const certificates = files.certificates || [];
  if (cv.length !== 1) throw fieldError('cv', 'is required');
  if (certificates.length > MAX_CERTIFICATES) {
    throw fieldError('certificates', `must be at most ${MAX_CERTIFICATES} files`);
  }
  const check = (file, field, types) => {
    if (!types.includes(file.mimetype)) throw fieldError(field, 'has a file type that is not allowed');
    if (!file.size || file.size > MAX_FILE_BYTES) throw fieldError(field, 'must be 5 MB or smaller');
    if (!FILE_SIGNATURES[file.mimetype](file.buffer)) {
      throw fieldError(field, 'content does not match its file type');
    }
  };
  check(cv[0], 'cv', CV_TYPES);
  certificates.forEach(file => check(file, 'certificates', CERTIFICATE_TYPES));
  return { cv: cv[0], certificates };
};

const canChangeStatus = (from, to) =>
  Boolean(STATUS_TRANSITIONS[from] && STATUS_TRANSITIONS[from].includes(to));

const safeFileName = name =>
  String(name || 'document').replace(/[\u0000-\u001F\u007F"\\/<>:*?|]+/g, '_').slice(0, 180);

module.exports = {
  APPLICATION_TYPES,
  CERTIFICATE_TYPES,
  CV_TYPES,
  DECLARATIONS,
  DECLARATIONS_VERSION,
  DELIVERY_MODES,
  FILE_SIGNATURES,
  LANGUAGE_CODES,
  LANGUAGE_LEVELS,
  MAX_CERTIFICATES,
  MAX_FILE_BYTES,
  PREFERRED_LANGUAGES,
  RATE_UNITS,
  REJECTED_RETENTION_MS,
  SECTORS,
  SECTOR_LABELS,
  STATUSES,
  STATUS_TRANSITIONS,
  automatedReason,
  buildNetworkApplicationPayload,
  canChangeStatus,
  checkUploadedFiles,
  safeFileName
};
