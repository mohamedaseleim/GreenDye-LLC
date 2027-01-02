const asyncHandler = require('express-async-handler');
const SystemSettings = require('../models/SystemSettings');
const ContentSettings = require('../models/ContentSettings');
const ComplianceReview = require('../models/ComplianceReview');
const ApiKey = require('../models/ApiKey');
const ApiKeyUsage = require('../models/ApiKeyUsage');
const { withTransaction } = require('../utils/transaction');
const { isCountryCode, normalizeCountryCode } = require('../utils/countries');
const { audit } = require('../utils/audit');
const { CURRENCIES } = require('../utils/currencies');
const { catalog, validateOverrides, SAMPLE_VALUES, LANGUAGES, TEMPLATES } = require('../utils/emailTemplates');
const { sendEmail } = require('../services/emailService');
const { buildTemplateEmail } = require('../services/templateEmail');
const { loadSiteSettings, clearSiteSettingsCache } = require('../services/siteSettings');
const siteTexts = require('../utils/siteTexts');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_PATTERN = /^https?:\/\/[\w.-]+\.[\w.-]+(:\d+)?(\/[\w\-._~:/?#[\]@!$&'()*+,;=%]*)?$/i;
const SOCIAL = ['facebook', 'twitter', 'linkedin', 'instagram', 'youtube'];
const DATE_STYLES = ['auto', 'MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'];

const fail = (res, message, status = 400) => {
  res.status(status);
  throw new Error(message);
};
// Settings changes are recorded in the audit log; a failed record does not
// undo the change.
const record = (req, action, id, before, after) => audit(req, action, 'SystemSettings', id, before, after).catch(() => {});

const contactPage = async () => {
  try {
    return (await ContentSettings.findOne().select('contactPage socialMedia').lean()) || {};
  } catch (_error) {
    return {};
  }
};
const legacyContact = content => ({ ...(content.contactPage || {}), socialMedia: content.socialMedia || {} });

const isValidTimeZone = zone => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch (_error) {
    return false;
  }
};
// A logo or favicon: an image of the media library's Page category (the
// public one, /uploads/page/...) or an https address.
const isImageLink = value => value === '' || /^\/uploads\/page\/[\w.-]+$/.test(value) || (URL_PATTERN.test(value) && value.startsWith('https://'));

// Everything the Settings page shows. API keys are listed separately and
// never include the key.
const adminView = async settings => ({
  _id: settings._id,
  general: SystemSettings.generalFor(settings, legacyContact(await contactPage())),
  emails: settings.emails || {},
  emailCatalog: catalog(),
  alerts: SystemSettings.alertSettings(settings),
  localization: SystemSettings.localizationFor(settings),
  compliance: settings.compliance,
  currencies: CURRENCIES,
  updatedAt: settings.updatedAt
});

// @desc    Get system settings
// @route   GET /api/settings
// @access  Private/Admin
exports.getSettings = asyncHandler(async (req, res) => {
  const settings = await SystemSettings.getSettings();
  res.status(200).json({ success: true, data: await adminView(settings) });
});

// @desc    Update general settings (site name, contact details, links)
// @route   PUT /api/settings/general
// @access  Private/Admin
exports.updateGeneralSettings = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const text = (name, max, { required = false } = {}) => {
    const value = body[name] === undefined || body[name] === null ? '' : body[name];
    if (typeof value !== 'string') fail(res, `${name} must be text`);
    const trimmed = value.trim();
    if (required && !trimmed) fail(res, `${name} is required`);
    if (trimmed.length > max) fail(res, `${name} must be ${max} characters or fewer`);
    return trimmed;
  };
  const general = {
    siteName: text('siteName', 120, { required: true }),
    siteDescription: text('siteDescription', 300),
    siteLogo: text('siteLogo', 500),
    favicon: text('favicon', 500),
    contactEmail: text('contactEmail', 254).toLowerCase(),
    contactPhone: text('contactPhone', 40),
    contactAddress: text('contactAddress', 300),
    contactDetailsSaved: true,
    socialMedia: {}
  };
  if (general.contactEmail && !EMAIL.test(general.contactEmail)) fail(res, 'Invalid email format for contact email');
  if (general.contactPhone && !/^[+\d][\d\s().-]{5,39}$/.test(general.contactPhone)) fail(res, 'Invalid contact phone number');
  for (const field of ['siteLogo', 'favicon']) {
    if (!isImageLink(general[field])) fail(res, `${field} must be an image of the media library's Page category (/uploads/page/...) or an https address`);
  }
  const social = body.socialMedia && typeof body.socialMedia === 'object' ? body.socialMedia : {};
  for (const network of SOCIAL) {
    const value = typeof social[network] === 'string' ? social[network].trim() : '';
    if (value.length > 2048) fail(res, `URL for ${network} is too long (max 2048 characters)`);
    if (value && !URL_PATTERN.test(value)) fail(res, `Invalid URL format for ${network}`);
    general.socialMedia[network] = value;
  }

  const before = await SystemSettings.getSettings();
  const previous = SystemSettings.generalFor(before, legacyContact(await contactPage()));
  const settings = await SystemSettings.updateSettings({ general }, req.user._id);
  clearSiteSettingsCache();
  const data = SystemSettings.generalFor(settings);
  await record(req, 'settings.update_general', settings._id, previous, data);
  res.status(200).json({ success: true, data, message: 'General settings updated successfully' });
});

// @desc    Save the texts of the site's emails
// @route   PUT /api/settings/email-templates
// @access  Private/Admin
exports.updateEmailTemplates = asyncHandler(async (req, res) => {
  const { value, error } = validateOverrides(req.body?.templates ?? req.body ?? {});
  if (error) fail(res, error);
  const settings = await SystemSettings.updateSettings({ emails: value }, req.user._id);
  clearSiteSettingsCache();
  await record(req, 'settings.update_email_templates', settings._id, null, { templates: Object.keys(value) });
  res.status(200).json({ success: true, data: settings.emails || {}, message: 'Email templates updated successfully' });
});

// @desc    Send one email template, with sample values, to check it
// @route   POST /api/settings/email-templates/test
// @access  Private/Admin
// Body: { template, language, to?, draft?: { subject, body, button } }. The
// draft (unsaved texts) is used instead of the saved ones when given.
exports.testEmailTemplate = asyncHandler(async (req, res) => {
  const { template, language = 'en', draft } = req.body || {};
  if (!TEMPLATES[template]) fail(res, 'Choose an email template to test');
  if (!LANGUAGES.includes(language)) fail(res, 'Unknown language');
  const to = String(req.body?.to || req.user?.email || '').trim().toLowerCase();
  if (!EMAIL.test(to)) fail(res, 'Enter the address that should receive the test email');

  const site = await loadSiteSettings({ fresh: true });
  const overrides = JSON.parse(JSON.stringify(site.emails || {}));
  if (draft !== undefined) {
    const { value, error } = validateOverrides({ [template]: { [language]: draft || {} } });
    if (error) fail(res, error);
    overrides[template] = { ...(overrides[template] || {}), [language]: value[template]?.[language] || {} };
  }
  const link = TEMPLATES[template].button ? `${process.env.FRONTEND_URL || 'https://consulting.greendye.org'}/` : undefined;
  const email = buildTemplateEmail(template, { to, language, values: SAMPLE_VALUES, link, overrides }, site);
  const result = await sendEmail({ ...email, subject: `[Test] ${email.subject}` });
  if (!result.success) fail(res, 'The test email could not be sent. Check the email (SMTP) settings of the server.', 502);
  res.status(200).json({ success: true, message: `Test email sent to ${to}` });
});

// @desc    Update the activity alerts
// @route   PUT /api/settings/alerts
// @access  Private/Admin
exports.updateAlertSettings = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const adminEmail = typeof body.adminEmail === 'string' ? body.adminEmail.trim().toLowerCase() : '';
  if (adminEmail && (!EMAIL.test(adminEmail) || adminEmail.length > 254)) fail(res, 'Invalid email address for the alerts');
  const language = body.language === undefined || body.language === null ? '' : body.language;
  if (!['', ...LANGUAGES].includes(language)) fail(res, 'Unknown language for the alerts');
  if (body.userNotificationEmails !== undefined && typeof body.userNotificationEmails !== 'boolean') fail(res, 'userNotificationEmails must be true or false');
  const events = {};
  for (const [event, enabled] of Object.entries(body.events || {})) {
    if (!SystemSettings.ALERT_EVENTS.includes(event)) fail(res, `Unknown alert: ${event}`);
    if (typeof enabled !== 'boolean') fail(res, `The alert ${event} must be on or off`);
    events[event] = enabled;
  }
  const before = await SystemSettings.getSettings();
  const previous = SystemSettings.alertSettings(before);
  const settings = await SystemSettings.updateSettings({
    alerts: {
      adminEmail,
      language,
      ...(body.userNotificationEmails !== undefined ? { userNotificationEmails: body.userNotificationEmails } : {}),
      events
    }
  }, req.user._id);
  clearSiteSettingsCache();
  const data = SystemSettings.alertSettings(settings);
  await record(req, 'settings.update_alerts', settings._id, previous, data);
  res.status(200).json({ success: true, data, message: 'Alert settings updated successfully' });
});

// @desc    Update localization settings
// @route   PUT /api/settings/localization
// @access  Private/Admin
exports.updateLocalizationSettings = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const current = SystemSettings.localizationFor(await SystemSettings.getSettings());
  const next = { ...current };

  if (body.defaultLanguage !== undefined) {
    if (!LANGUAGES.includes(body.defaultLanguage)) fail(res, `Invalid language. Must be one of: ${LANGUAGES.join(', ')}`);
    next.defaultLanguage = body.defaultLanguage;
  }
  if (body.availableLanguages !== undefined) {
    if (!Array.isArray(body.availableLanguages)) fail(res, 'Available languages must be an array');
    const invalid = body.availableLanguages.filter(code => !LANGUAGES.includes(code));
    if (invalid.length) fail(res, `Invalid languages: ${invalid.map(String).join(', ')}`);
    if (!body.availableLanguages.length) fail(res, 'Keep at least one language');
    next.availableLanguages = LANGUAGES.filter(code => body.availableLanguages.includes(code));
  }
  if (!next.availableLanguages.includes(next.defaultLanguage)) fail(res, 'The default language must be one of the available languages');

  if (body.defaultCurrency !== undefined) {
    if (!CURRENCIES.includes(body.defaultCurrency)) fail(res, `Invalid currency. Must be one of: ${CURRENCIES.join(', ')}`);
    next.defaultCurrency = body.defaultCurrency;
  }
  if (body.availableCurrencies !== undefined) {
    if (!Array.isArray(body.availableCurrencies)) fail(res, 'Available currencies must be an array');
    const invalid = body.availableCurrencies.filter(code => !CURRENCIES.includes(code));
    if (invalid.length) fail(res, `Invalid currencies: ${invalid.map(String).join(', ')}`);
    if (!body.availableCurrencies.length) fail(res, 'Keep at least one currency');
    next.availableCurrencies = CURRENCIES.filter(code => body.availableCurrencies.includes(code));
  }
  if (!next.availableCurrencies.includes(next.defaultCurrency)) fail(res, 'The default currency must be one of the available currencies');

  if (body.dateStyle !== undefined) {
    if (!DATE_STYLES.includes(body.dateStyle)) fail(res, `Invalid date format. Must be one of: ${DATE_STYLES.join(', ')}`);
    next.dateStyle = body.dateStyle;
  }
  if (body.timeZone !== undefined) {
    const zone = typeof body.timeZone === 'string' ? body.timeZone.trim() : null;
    if (zone === null || (zone && (zone.length > 64 || !isValidTimeZone(zone)))) fail(res, 'Invalid time zone');
    next.timeZone = zone;
  }

  const settings = await SystemSettings.updateSettings({ localization: next }, req.user._id);
  clearSiteSettingsCache();
  const data = SystemSettings.localizationFor(settings);
  await record(req, 'settings.update_localization', settings._id, current, data);
  res.status(200).json({ success: true, data, message: 'Localization settings updated successfully' });
});

// @desc    Update compliance settings (countries the company does not serve)
// @route   PUT /api/settings/compliance
// @access  Private/Admin
exports.updateComplianceSettings = asyncHandler(async (req, res) => {
  const { restrictedCountries } = req.body || {};

  if (!Array.isArray(restrictedCountries)) {
    res.status(400);
    throw new Error('restrictedCountries must be an array of country codes');
  }

  const invalid = restrictedCountries.filter(code => !isCountryCode(code));
  if (invalid.length > 0) {
    res.status(400);
    throw new Error(`Invalid country codes: ${invalid.map(String).join(', ')}`);
  }

  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
  if (note.length > 1000) {
    res.status(400);
    throw new Error('The note must be 1000 characters or fewer');
  }

  const codes = [...new Set(restrictedCountries.map(normalizeCountryCode))].sort();
  const reviewedAt = new Date();

  // The list, its review date and the review record (what was added and
  // removed) are saved together, or not at all.
  const { settings, review, before } = await withTransaction(async session => {
    const current = await SystemSettings.getSettings(session);
    const previous = [...(current?.compliance?.restrictedCountries || [])];
    const saved = await SystemSettings.updateSettings(
      { compliance: { restrictedCountries: codes, reviewedAt } },
      req.user._id,
      { session }
    );
    const [record] = await ComplianceReview.create([{
      reviewedAt,
      reviewedBy: req.user._id,
      countries: codes,
      added: codes.filter(code => !previous.includes(code)),
      removed: previous.filter(code => !codes.includes(code)),
      ...(note ? { note } : {})
    }], session ? { session } : undefined);
    return { settings: saved, review: record, before: previous };
  });

  await audit(
    req,
    'update_compliance_countries',
    'SystemSettings',
    settings._id,
    { restrictedCountries: before },
    { restrictedCountries: codes }
  );

  res.status(200).json({
    success: true,
    data: settings.compliance,
    review,
    message: 'Compliance settings updated successfully'
  });
});

// ---- Site texts ----
// The administrator's replacements for the site's texts (Site texts in the
// dashboard). The site reads those of the visitor's language.

// @desc    The replaced texts of one language
// @route   GET /api/settings/texts/public?lang=ar
// @access  Public
exports.getPublicTexts = asyncHandler(async (req, res) => {
  const language = siteTexts.LANGUAGES.includes(req.query.lang) ? req.query.lang : 'en';
  const settings = await SystemSettings.findOne().select('texts').lean();
  res.set('Cache-Control', 'public, max-age=60');
  res.status(200).json({ success: true, language, data: siteTexts.textsFor(settings?.texts, language) });
});

// @desc    All replaced texts, and the keys that cannot be replaced
// @route   GET /api/settings/texts
// @access  Private/Admin
exports.getTexts = asyncHandler(async (req, res) => {
  const settings = await SystemSettings.getSettings();
  res.status(200).json({ success: true, data: settings.texts || {}, locked: siteTexts.lockedKeys() });
});

// @desc    Replace (or restore) one text in English, Arabic and French
// @route   PUT /api/settings/texts/:key
// @access  Private/Admin
// Body: { en, ar, fr }; an empty or missing language keeps the original.
exports.updateText = asyncHandler(async (req, res) => {
  const { key } = req.params;
  const { value, error } = siteTexts.validateTexts(key, req.body || {});
  if (error) fail(res, error, error.startsWith('Unknown text') ? 404 : 400);
  const settings = await SystemSettings.getSettings();
  const before = settings.texts?.[key] || null;
  const empty = Object.keys(value).length === 0;
  await SystemSettings.updateOne(
    { _id: settings._id },
    empty
      ? { $unset: { [`texts.${key}`]: '' }, $set: { updatedBy: req.user._id, updatedAt: new Date() } }
      : { $set: { [`texts.${key}`]: value, updatedBy: req.user._id, updatedAt: new Date() } }
  );
  await record(req, 'settings.update_text', settings._id, { key, texts: before }, { key, texts: empty ? null : value });
  res.status(200).json({ success: true, key, data: empty ? null : value, message: empty ? 'The original text is used again' : 'Text saved' });
});

// ---- Partner API keys ----
// Only a hash of each key is stored; the key is in the answer of create and
// regenerate, once.

const readKeyInput = (res, body, { partial = false } = {}) => {
  const input = {};
  if (!partial || body.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) fail(res, 'API key name is required');
    if (name.length > 100) fail(res, 'The name must be 100 characters or fewer');
    input.name = name;
  }
  if (!partial || body.description !== undefined) {
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (description.length > 500) fail(res, 'The description must be 500 characters or fewer');
    input.description = description;
  }
  if (!partial || body.permissions !== undefined) {
    if (!Array.isArray(body.permissions) || !body.permissions.length) fail(res, 'Choose at least one permission');
    const invalid = body.permissions.filter(permission => !ApiKey.PERMISSIONS.includes(permission));
    if (invalid.length) fail(res, `Invalid permissions: ${invalid.map(String).join(', ')}. Valid: ${ApiKey.PERMISSIONS.join(', ')}`);
    input.permissions = [...new Set(body.permissions)];
  }
  if (!partial || body.expiresAt !== undefined) {
    if (body.expiresAt === null || body.expiresAt === '' || body.expiresAt === undefined) {
      input.expiresAt = null;
    } else {
      const date = new Date(body.expiresAt);
      if (Number.isNaN(date.getTime())) fail(res, 'Invalid expiry date');
      if (date <= new Date()) fail(res, 'The expiry date must be in the future');
      input.expiresAt = date;
    }
  }
  if (partial && body.isActive !== undefined) {
    if (typeof body.isActive !== 'boolean') fail(res, 'isActive must be true or false');
    input.isActive = body.isActive;
  }
  return input;
};

const newKey = () => {
  const key = ApiKey.generate();
  return { key, keyHash: ApiKey.hash(key), keyPrefix: key.slice(0, 12) };
};

// @desc    List the partner API keys
// @route   GET /api/settings/api-keys
// @access  Private/Admin
exports.getApiKeys = asyncHandler(async (req, res) => {
  const keys = await ApiKey.find().sort({ createdAt: -1 });
  res.status(200).json({ success: true, data: keys.map(key => key.toPublic()), permissions: ApiKey.PERMISSIONS });
});

// @desc    Create a partner API key
// @route   POST /api/settings/api-keys
// @access  Private/Admin
exports.createApiKey = asyncHandler(async (req, res) => {
  const input = readKeyInput(res, req.body || {});
  const { key, keyHash, keyPrefix } = newKey();
  const apiKey = await ApiKey.create({ ...input, keyHash, keyPrefix, createdBy: req.user._id });
  await audit(req, 'api_key.create', 'ApiKey', apiKey._id, null, { name: apiKey.name, permissions: apiKey.permissions, expiresAt: apiKey.expiresAt }).catch(() => {});
  res.status(201).json({ success: true, data: { ...apiKey.toPublic(), key }, message: 'API key created. Copy it now: it is not shown again.' });
});

// @desc    Change a partner API key (name, description, permissions,
//          expiry, on or off)
// @route   PUT /api/settings/api-keys/:keyId
// @access  Private/Admin
exports.updateApiKey = asyncHandler(async (req, res) => {
  const apiKey = await ApiKey.findById(req.params.keyId).catch(() => null);
  if (!apiKey) fail(res, 'API key not found', 404);
  const before = apiKey.toPublic();
  Object.assign(apiKey, readKeyInput(res, req.body || {}, { partial: true }));
  await apiKey.save();
  await audit(req, 'api_key.update', 'ApiKey', apiKey._id, before, apiKey.toPublic()).catch(() => {});
  res.status(200).json({ success: true, data: apiKey.toPublic(), message: 'API key updated successfully' });
});

// @desc    Delete a partner API key (calls with it stop at once)
// @route   DELETE /api/settings/api-keys/:keyId
// @access  Private/Admin
exports.deleteApiKey = asyncHandler(async (req, res) => {
  const apiKey = await ApiKey.findById(req.params.keyId).catch(() => null);
  if (!apiKey) fail(res, 'API key not found', 404);
  await ApiKey.deleteOne({ _id: apiKey._id });
  await audit(req, 'api_key.delete', 'ApiKey', apiKey._id, apiKey.toPublic(), null).catch(() => {});
  res.status(200).json({ success: true, message: 'API key deleted successfully' });
});

// @desc    Replace a partner API key with a new one (the old one stops)
// @route   POST /api/settings/api-keys/:keyId/regenerate
// @access  Private/Admin
exports.regenerateApiKey = asyncHandler(async (req, res) => {
  const apiKey = await ApiKey.findById(req.params.keyId).catch(() => null);
  if (!apiKey) fail(res, 'API key not found', 404);
  const { key, keyHash, keyPrefix } = newKey();
  apiKey.keyHash = keyHash;
  apiKey.keyPrefix = keyPrefix;
  apiKey.regeneratedAt = new Date();
  await apiKey.save();
  await audit(req, 'api_key.regenerate', 'ApiKey', apiKey._id, null, { name: apiKey.name }).catch(() => {});
  res.status(200).json({ success: true, data: { ...apiKey.toPublic(), key }, message: 'API key regenerated. Copy it now: it is not shown again.' });
});

// @desc    The latest calls made with a partner API key
// @route   GET /api/settings/api-keys/:keyId/usage
// @access  Private/Admin
exports.getApiKeyUsage = asyncHandler(async (req, res) => {
  const apiKey = await ApiKey.findById(req.params.keyId).catch(() => null);
  if (!apiKey) fail(res, 'API key not found', 404);
  const usage = await ApiKeyUsage.find({ apiKey: apiKey._id }).sort({ at: -1 }).limit(100).lean();
  res.status(200).json({ success: true, data: usage.map(({ at, method, endpoint, items, status, ip }) => ({ at, method, endpoint, items, status, ip })) });
});

// @desc    Get public settings (for frontend)
// @route   GET /api/settings/public
// @access  Public
exports.getPublicSettings = asyncHandler(async (req, res) => {
  const settings = await SystemSettings.getSettings();
  const general = SystemSettings.generalFor(settings, legacyContact(await contactPage()));
  res.status(200).json({
    success: true,
    data: {
      general,
      localization: SystemSettings.localizationFor(settings),
      compliance: {
        restrictedCountries: settings.compliance?.restrictedCountries || []
      }
    }
  });
});
