const { parsePhoneNumberFromString } = require('libphonenumber-js');
const SystemSettings = require('../models/SystemSettings');
const ComplianceRefusal = require('../models/ComplianceRefusal');
const logger = require('./logger');
const {
  DEFAULT_RESTRICTED_COUNTRIES,
  normalizeCountryCode
} = require('./countries');

const RESTRICTED_COUNTRY = 'RESTRICTED_COUNTRY';

// The current list of excluded countries, as saved in the admin settings.
// The default list applies when nothing has been saved yet.
const getRestrictedCountries = async () => {
  const settings = await SystemSettings.getSettings();
  const saved = settings?.compliance?.restrictedCountries;
  return Array.isArray(saved) ? saved.map(normalizeCountryCode) : [...DEFAULT_RESTRICTED_COUNTRIES];
};

const isRestrictedCountry = async code => {
  const normalized = normalizeCountryCode(code);
  if (!normalized) return false;
  const restricted = await getRestrictedCountries();
  return restricted.includes(normalized);
};

// The country of an international phone number (for example "+20 100 123 4567"
// gives "EG"), or '' when the number does not identify one.
const countryFromPhone = phone => {
  const parsed = parsePhoneNumberFromString(String(phone || ''));
  return parsed?.country || '';
};

// Option (a) of the compliance policy: the request is refused at once and
// nothing that identifies the person is stored.
const sendRestrictedCountry = res =>
  res.status(403).json({
    success: false,
    code: RESTRICTED_COUNTRY,
    message: 'We are unable to accept requests from this country under our compliance policy'
  });

// Counts the refusal (date, form, reason and country only), so the company
// can show the control works. A failure to count never blocks the answer.
const recordRefusal = async ({ form, reason, country }) => {
  try {
    await ComplianceRefusal.create({ form, reason, country: normalizeCountryCode(country) || undefined });
  } catch (error) {
    logger.warn('compliance.refusal_not_recorded', { form, reason, message: error.message });
  }
};

// The refusal is answered at once: counting it is started but not awaited,
// so a slow database never delays the answer.
const refuseRestrictedCountry = (res, details) => {
  recordRefusal(details);
  return sendRestrictedCountry(res);
};

module.exports = {
  RESTRICTED_COUNTRY,
  getRestrictedCountries,
  isRestrictedCountry,
  countryFromPhone,
  recordRefusal,
  refuseRestrictedCountry,
  sendRestrictedCountry
};
