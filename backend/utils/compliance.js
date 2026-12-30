const { parsePhoneNumberFromString } = require('libphonenumber-js');
const SystemSettings = require('../models/SystemSettings');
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
// nothing from it is stored.
const sendRestrictedCountry = res =>
  res.status(403).json({
    success: false,
    code: RESTRICTED_COUNTRY,
    message: 'We are unable to accept requests from this country under our compliance policy'
  });

module.exports = {
  RESTRICTED_COUNTRY,
  getRestrictedCountries,
  isRestrictedCountry,
  countryFromPhone,
  sendRestrictedCountry
};
