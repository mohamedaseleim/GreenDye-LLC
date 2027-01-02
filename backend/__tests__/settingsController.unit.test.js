// Settings > General, Email templates, Notifications, Localization and the
// partner API keys, with the database mocked.
jest.mock('../models/SystemSettings', () => {
  const actual = jest.requireActual('../models/SystemSettings');
  return {
    getSettings: jest.fn(),
    updateSettings: jest.fn(),
    generalFor: actual.generalFor,
    localizationFor: actual.localizationFor,
    alertSettings: actual.alertSettings,
    ALERT_EVENTS: actual.ALERT_EVENTS,
    DEFAULT_ALERTS: actual.DEFAULT_ALERTS
  };
});
jest.mock('../models/ContentSettings', () => ({ findOne: jest.fn() }));
jest.mock('../models/ComplianceReview', () => ({ create: jest.fn() }));
jest.mock('../models/ApiKey', () => {
  const actual = jest.requireActual('../models/ApiKey');
  const Model = {
    find: jest.fn(),
    findById: jest.fn(),
    create: jest.fn(),
    deleteOne: jest.fn(),
    PERMISSIONS: actual.PERMISSIONS,
    hash: actual.hash,
    generate: actual.generate,
    looksLikeKey: actual.looksLikeKey
  };
  return Model;
});
jest.mock('../models/ApiKeyUsage', () => ({ find: jest.fn() }));
jest.mock('../utils/audit', () => ({ audit: jest.fn(async () => ({})) }));
jest.mock('../services/emailService', () => ({
  sendEmail: jest.fn(async () => ({ success: true })),
  createEmailTemplate: content => `<html>${content}</html>`
}));
jest.mock('../services/siteSettings', () => ({
  loadSiteSettings: jest.fn(async () => ({ connected: true, siteName: 'GreenDye', defaultLanguage: 'en', emails: {}, alerts: {} })),
  clearSiteSettingsCache: jest.fn()
}));

const SystemSettings = require('../models/SystemSettings');
const ContentSettings = require('../models/ContentSettings');
const ApiKey = require('../models/ApiKey');
const { sendEmail } = require('../services/emailService');
const { loadSiteSettings, clearSiteSettingsCache } = require('../services/siteSettings');
const controller = require('../controllers/systemSettingsController');

const LEGACY_CONTACT = {
  contactPage: { email: 'admin@greendye.org', phone: '+15059908818', address: '1209 Mountain Road PL NE, Albuquerque, NM 87110, USA' },
  socialMedia: { linkedin: 'https://www.linkedin.com/company/greendye' }
};

const stored = (over = {}) => ({
  _id: 'settings-1',
  general: { siteName: 'GreenDye for Training and Consultancy', contactEmail: 'admin@greendye.org', siteLogo: '/uploads/logo.png', favicon: '/uploads/favicon.ico', socialMedia: {} },
  emails: {},
  localization: { defaultLanguage: 'en', availableLanguages: ['en', 'ar', 'fr'], defaultCurrency: 'USD', availableCurrencies: ['USD', 'EUR', 'EGP', 'SAR', 'NGN'] },
  compliance: { restrictedCountries: ['IR'] },
  // What an older version saved: never sent to the browser.
  apiKeys: [{ name: 'old', key: 'gd_plaintext' }],
  ...over
});

const call = async (handler, { body = {}, params = {}, user = { _id: 'admin-1', email: 'admin@greendye.org' } } = {}) => {
  const req = { body, params, user, ip: '127.0.0.1', get: () => 'jest' };
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; }
  };
  let error;
  await handler(req, res, err => { error = err; });
  return { res, error };
};

beforeEach(() => {
  jest.clearAllMocks();
  ContentSettings.findOne.mockReturnValue({ select: () => ({ lean: async () => LEGACY_CONTACT }) });
  SystemSettings.getSettings.mockResolvedValue(stored());
  SystemSettings.updateSettings.mockImplementation(async updates => stored(Object.fromEntries(Object.entries(updates).map(([key, value]) => [key, value]))));
});

describe('settings page', () => {
  it('shows the contact details the site uses, and never an API key', async () => {
    const { res } = await call(controller.getSettings);
    const data = res.body.data;
    expect(data.general).toMatchObject({ contactPhone: '+15059908818', contactAddress: expect.stringContaining('Albuquerque'), siteLogo: '', favicon: '' });
    expect(data.general.socialMedia.linkedin).toBe('https://www.linkedin.com/company/greendye');
    expect(data.localization.availableCurrencies).toEqual(['USD', 'EUR', 'EGP', 'SAR']);
    expect(data.emailCatalog.length).toBeGreaterThan(5);
    expect(JSON.stringify(res.body)).not.toContain('gd_plaintext');
    expect(data).not.toHaveProperty('apiKeys');
  });

  it('gives the public the same contact details, languages and countries', async () => {
    const { res } = await call(controller.getPublicSettings);
    expect(res.body.data.general.contactPhone).toBe('+15059908818');
    expect(res.body.data.localization.defaultLanguage).toBe('en');
    expect(res.body.data.compliance).toEqual({ restrictedCountries: ['IR'] });
    expect(JSON.stringify(res.body)).not.toContain('gd_plaintext');
  });
});

describe('contact details before General is saved', () => {
  it('are the ones visitors saw, even where General holds another value', async () => {
    SystemSettings.getSettings.mockResolvedValue(stored({ general: { siteName: 'GreenDye', contactEmail: 'support@greendye.org', contactPhone: '+15550000000', socialMedia: {} } }));
    const { res } = await call(controller.getPublicSettings);
    expect(res.body.data.general).toMatchObject({ contactEmail: 'admin@greendye.org', contactPhone: '+15059908818' });
  });
});

describe('general settings', () => {
  const valid = { siteName: 'GreenDye', contactEmail: 'Info@GreenDye.org', contactPhone: '+1 505 990 8818', socialMedia: { facebook: 'https://facebook.com/greendye' } };

  it('saves the fields as one record and stops reading the old copies', async () => {
    const { res } = await call(controller.updateGeneralSettings, { body: valid });
    expect(res.statusCode).toBe(200);
    const saved = SystemSettings.updateSettings.mock.calls[0][0].general;
    expect(saved).toMatchObject({ siteName: 'GreenDye', contactEmail: 'info@greendye.org', contactDetailsSaved: true, contactAddress: '' });
    expect(saved.socialMedia).toEqual({ facebook: 'https://facebook.com/greendye', twitter: '', linkedin: '', instagram: '', youtube: '' });
    expect(clearSiteSettingsCache).toHaveBeenCalled();
    // Cleared in General, the address is not brought back from Content settings.
    expect(res.body.data.contactAddress).toBe('');
  });

  it.each([
    [{ siteName: '' }, 'siteName is required'],
    [{ contactEmail: 'not-an-email' }, 'Invalid email format'],
    [{ contactPhone: 'call me' }, 'Invalid contact phone'],
    [{ siteLogo: 'javascript:alert(1)' }, 'siteLogo must be'],
    [{ favicon: 'http://example.com/f.ico' }, 'favicon must be'],
    [{ siteLogo: '/uploads/../secret.png' }, 'siteLogo must be'],
    [{ siteLogo: '/uploads/general/private.png' }, 'siteLogo must be'],
    [{ socialMedia: { twitter: 'not a url' } }, 'Invalid URL format for twitter']
  ])('refuses %o', async (change, message) => {
    const { error } = await call(controller.updateGeneralSettings, { body: { ...valid, ...change } });
    expect(error.message).toContain(message);
    expect(SystemSettings.updateSettings).not.toHaveBeenCalled();
  });

  it('accepts a logo from the media library or an https address', async () => {
    const { res } = await call(controller.updateGeneralSettings, { body: { ...valid, siteLogo: '/uploads/page/logo-1.png', favicon: 'https://cdn.example.com/icon.png' } });
    expect(res.statusCode).toBe(200);
  });
});

describe('email templates', () => {
  it('saves valid texts and refuses unknown placeholders', async () => {
    const templates = { passwordReset: { ar: { subject: 'كلمة المرور في {{siteName}}' } } };
    const { res } = await call(controller.updateEmailTemplates, { body: { templates } });
    expect(res.statusCode).toBe(200);
    expect(SystemSettings.updateSettings.mock.calls[0][0]).toEqual({ emails: templates });
    const { error } = await call(controller.updateEmailTemplates, { body: { templates: { passwordReset: { en: { body: '{{password}}' } } } } });
    expect(error.message).toContain('{{password}}');
  });

  it('sends a test email with the unsaved draft, to the administrator by default', async () => {
    const { res } = await call(controller.testEmailTemplate, { body: { template: 'passwordReset', language: 'fr', draft: { subject: 'Essai {{siteName}}' } } });
    expect(res.statusCode).toBe(200);
    expect(loadSiteSettings).toHaveBeenCalledWith({ fresh: true });
    const mail = sendEmail.mock.calls[0][0];
    expect(mail.to).toBe('admin@greendye.org');
    expect(mail.subject).toBe('[Test] Essai GreenDye');
    expect(SystemSettings.updateSettings).not.toHaveBeenCalled();
  });

  it('says so when the test email cannot be sent', async () => {
    sendEmail.mockResolvedValueOnce({ success: false, error: 'SMTP down' });
    const { res, error } = await call(controller.testEmailTemplate, { body: { template: 'notification', language: 'en', to: 'me@example.com' } });
    expect(res.statusCode).toBe(502);
    expect(error.message).toContain('could not be sent');
  });
});

describe('alerts', () => {
  it('saves the address, language and events', async () => {
    const body = { adminEmail: 'Alerts@GreenDye.org', language: 'ar', userNotificationEmails: false, events: { publicInquiry: false } };
    const { res } = await call(controller.updateAlertSettings, { body });
    expect(res.statusCode).toBe(200);
    expect(SystemSettings.updateSettings.mock.calls[0][0].alerts).toEqual({ adminEmail: 'alerts@greendye.org', language: 'ar', userNotificationEmails: false, events: { publicInquiry: false } });
  });

  it.each([
    [{ adminEmail: 'nope' }, 'Invalid email address'],
    [{ language: 'de' }, 'Unknown language'],
    [{ events: { sms: true } }, 'Unknown alert'],
    [{ events: { contactMessage: 'yes' } }, 'must be on or off']
  ])('refuses %o', async (body, message) => {
    const { error } = await call(controller.updateAlertSettings, { body });
    expect(error.message).toContain(message);
  });
});

describe('localization', () => {
  it('saves a consistent choice', async () => {
    const body = { defaultLanguage: 'ar', availableLanguages: ['ar', 'en'], defaultCurrency: 'EGP', availableCurrencies: ['EGP', 'USD'], dateStyle: 'DD/MM/YYYY', timeZone: 'Africa/Cairo' };
    const { res } = await call(controller.updateLocalizationSettings, { body });
    expect(res.statusCode).toBe(200);
    expect(SystemSettings.updateSettings.mock.calls[0][0].localization).toEqual({
      defaultLanguage: 'ar', availableLanguages: ['en', 'ar'], defaultCurrency: 'EGP', availableCurrencies: ['USD', 'EGP'], dateStyle: 'DD/MM/YYYY', timeZone: 'Africa/Cairo'
    });
  });

  it.each([
    [{ defaultLanguage: 'de' }, 'Invalid language'],
    [{ availableLanguages: 'en' }, 'must be an array'],
    [{ availableLanguages: [] }, 'at least one language'],
    [{ availableLanguages: ['ar'] }, 'default language must be one of the available'],
    [{ defaultCurrency: 'NGN' }, 'Invalid currency'],
    [{ availableCurrencies: ['EUR'] }, 'default currency must be one of the available'],
    [{ dateStyle: 'DD.MM.YYYY' }, 'Invalid date format'],
    [{ timeZone: 'Mars/Olympus' }, 'Invalid time zone']
  ])('refuses %o', async (body, message) => {
    const { error } = await call(controller.updateLocalizationSettings, { body });
    expect(error.message).toContain(message);
    expect(SystemSettings.updateSettings).not.toHaveBeenCalled();
  });
});

describe('partner API keys', () => {
  const keyDoc = (over = {}) => ({
    _id: 'key-1',
    name: 'Partner',
    permissions: ['certificates:verify'],
    isActive: true,
    save: jest.fn(async function save() { return this; }),
    toPublic() { return { _id: this._id, name: this.name, permissions: this.permissions, isActive: this.isActive, keyPrefix: this.keyPrefix }; },
    ...over
  });

  it('creates a key, shows it once and stores only its hash', async () => {
    ApiKey.create.mockImplementation(async data => keyDoc(data));
    const { res } = await call(controller.createApiKey, { body: { name: 'Ministry portal', permissions: ['certificates:verify', 'experts:verify'] } });
    expect(res.statusCode).toBe(201);
    const { key } = res.body.data;
    expect(key).toMatch(/^gdk_/);
    const saved = ApiKey.create.mock.calls[0][0];
    expect(saved.keyHash).toBe(ApiKey.hash(key));
    expect(JSON.stringify(saved)).not.toContain(key);
    expect(saved.keyPrefix).toBe(key.slice(0, 12));
  });

  it.each([
    [{ permissions: ['certificates:verify'] }, 'name is required'],
    [{ name: 'A', permissions: [] }, 'at least one permission'],
    [{ name: 'A', permissions: ['admin'] }, 'Invalid permissions'],
    [{ name: 'A', permissions: ['experts:verify'], expiresAt: '2000-01-01' }, 'must be in the future']
  ])('refuses %o', async (body, message) => {
    const { error } = await call(controller.createApiKey, { body });
    expect(error.message).toContain(message);
    expect(ApiKey.create).not.toHaveBeenCalled();
  });

  it('lists keys without their hashes', async () => {
    ApiKey.find.mockReturnValue({ sort: async () => [keyDoc({ keyHash: 'secret-hash' })] });
    const { res } = await call(controller.getApiKeys);
    expect(JSON.stringify(res.body)).not.toContain('secret-hash');
    expect(res.body.permissions).toEqual(['certificates:verify', 'experts:verify']);
  });

  it('turns a key off, regenerates it and deletes it', async () => {
    const doc = keyDoc({ keyHash: 'old', keyPrefix: 'gdk_old' });
    ApiKey.findById.mockReturnValue(Promise.resolve(doc));
    let result = await call(controller.updateApiKey, { params: { keyId: 'key-1' }, body: { isActive: false } });
    expect(result.res.body.data.isActive).toBe(false);
    result = await call(controller.regenerateApiKey, { params: { keyId: 'key-1' } });
    expect(doc.keyHash).toBe(ApiKey.hash(result.res.body.data.key));
    expect(doc.regeneratedAt).toBeInstanceOf(Date);
    result = await call(controller.deleteApiKey, { params: { keyId: 'key-1' } });
    expect(ApiKey.deleteOne).toHaveBeenCalledWith({ _id: 'key-1' });
    ApiKey.findById.mockReturnValue(Promise.resolve(null));
    result = await call(controller.deleteApiKey, { params: { keyId: 'missing' } });
    expect(result.res.statusCode).toBe(404);
  });
});
