// Site texts: the rules for the administrator's replacements, and the
// endpoints that save them and give them to the site.
jest.mock('../models/SystemSettings', () => ({ findOne: jest.fn(), getSettings: jest.fn(), updateOne: jest.fn(async () => ({})) }));
jest.mock('../models/ContentSettings', () => ({ findOne: jest.fn() }));
jest.mock('../models/ComplianceReview', () => ({ create: jest.fn() }));
jest.mock('../models/ApiKey', () => ({}));
jest.mock('../models/ApiKeyUsage', () => ({}));
jest.mock('../utils/audit', () => ({ audit: jest.fn(async () => ({})) }));
jest.mock('../services/emailService', () => ({ sendEmail: jest.fn(), createEmailTemplate: content => content }));
jest.mock('../services/siteSettings', () => ({ loadSiteSettings: jest.fn(), clearSiteSettingsCache: jest.fn() }));

const SystemSettings = require('../models/SystemSettings');
const { audit } = require('../utils/audit');
const siteTexts = require('../utils/siteTexts');
const controller = require('../controllers/systemSettingsController');

const call = async (handler, { body = {}, params = {}, query = {} } = {}) => {
  const req = { body, params, query, user: { _id: 'admin-1' }, ip: '127.0.0.1', get: () => 'jest' };
  const res = {
    statusCode: 200,
    headers: {},
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; }
  };
  let error;
  await handler(req, res, err => { error = err; });
  return { res, error };
};

describe('the real translation files', () => {
  it('are found, with every key in the three languages', () => {
    const files = siteTexts.loadDefaults();
    const keys = Object.keys(files.en);
    expect(keys.length).toBeGreaterThan(500);
    for (const language of ['ar', 'fr']) expect(Object.keys(files[language]).sort()).toEqual([...keys].sort());
    expect(keys.every(key => siteTexts.KEY_PATTERN.test(key))).toBe(true);
  });

  it('lock the SMS consent and the network declarations', () => {
    const locked = siteTexts.lockedKeys();
    expect(locked).toEqual(expect.arrayContaining(['inq_smsLegend', 'inq_agreeStart', 'inq_terms', 'inq_privacy', 'join_decl_privacy']));
    expect(locked).not.toContain('heroTitle');
  });
});

describe('site text rules', () => {
  beforeAll(() => siteTexts.setDefaults({
    en: { heroTitle: 'Welcome', copyright: '© {{year}} GreenDye', inq_smsLegend: 'SMS consent' },
    ar: { heroTitle: 'مرحبًا', copyright: '© {{year}} GreenDye', inq_smsLegend: 'موافقة' },
    fr: { heroTitle: 'Bienvenue', copyright: '© {{year}} GreenDye', inq_smsLegend: 'Consentement' }
  }));
  afterAll(() => siteTexts.setDefaults(null));

  it('keep only non-empty texts, trimmed', () => {
    expect(siteTexts.validateTexts('heroTitle', { en: '  Hello  ', ar: '', fr: null })).toEqual({ value: { en: 'Hello' } });
  });

  it('refuse unknown or locked keys, other languages and new placeholders', () => {
    expect(siteTexts.validateTexts('nope', { en: 'x' }).error).toContain('Unknown text');
    expect(siteTexts.validateTexts('a.b', { en: 'x' }).error).toContain('Unknown text');
    expect(siteTexts.validateTexts('inq_smsLegend', { en: 'x' }).error).toContain('consent');
    expect(siteTexts.validateTexts('heroTitle', { de: 'x' }).error).toContain('Unknown language');
    expect(siteTexts.validateTexts('heroTitle', { en: 'x'.repeat(5001) }).error).toContain('longer than');
    expect(siteTexts.validateTexts('copyright', { en: '{{year}} {{owner}}' }).error).toContain('{{owner}}');
    expect(siteTexts.validateTexts('copyright', { en: 'All rights reserved' })).toEqual({ value: { en: 'All rights reserved' } });
  });

  it('give the site only the texts of its language, never a locked one', () => {
    const overrides = { heroTitle: { en: 'Hi', ar: 'أهلًا' }, copyright: { fr: '©' }, inq_smsLegend: { en: 'changed' } };
    expect(siteTexts.textsFor(overrides, 'ar')).toEqual({ heroTitle: 'أهلًا' });
    expect(siteTexts.textsFor(overrides, 'en')).toEqual({ heroTitle: 'Hi' });
  });

  describe('endpoints', () => {
    beforeEach(() => {
      jest.clearAllMocks();
      SystemSettings.getSettings.mockResolvedValue({ _id: 's1', texts: { heroTitle: { en: 'Old' } } });
    });

    it('save one text with $set, so other texts are not overwritten', async () => {
      const { res } = await call(controller.updateText, { params: { key: 'heroTitle' }, body: { en: 'New', ar: 'جديد' } });
      expect(res.statusCode).toBe(200);
      expect(SystemSettings.updateOne).toHaveBeenCalledWith({ _id: 's1' }, expect.objectContaining({ $set: expect.objectContaining({ 'texts.heroTitle': { en: 'New', ar: 'جديد' } }) }));
      expect(audit).toHaveBeenCalledWith(expect.anything(), 'settings.update_text', 'SystemSettings', 's1', { key: 'heroTitle', texts: { en: 'Old' } }, { key: 'heroTitle', texts: { en: 'New', ar: 'جديد' } });
    });

    it('restore the original when every language is empty', async () => {
      const { res } = await call(controller.updateText, { params: { key: 'heroTitle' }, body: { en: '', ar: '', fr: '' } });
      expect(res.body.data).toBeNull();
      expect(SystemSettings.updateOne.mock.calls[0][1]).toMatchObject({ $unset: { 'texts.heroTitle': '' } });
    });

    it('refuse a locked text and an unknown one', async () => {
      let result = await call(controller.updateText, { params: { key: 'inq_smsLegend' }, body: { en: 'x' } });
      expect(result.res.statusCode).toBe(400);
      result = await call(controller.updateText, { params: { key: 'missing' }, body: { en: 'x' } });
      expect(result.res.statusCode).toBe(404);
      expect(SystemSettings.updateOne).not.toHaveBeenCalled();
    });

    it('give the public one language, cached for a minute', async () => {
      SystemSettings.findOne.mockReturnValue({ select: () => ({ lean: async () => ({ texts: { heroTitle: { en: 'Hi', ar: 'أهلًا' } } }) }) });
      const { res } = await call(controller.getPublicTexts, { query: { lang: 'ar' } });
      expect(res.body).toEqual({ success: true, language: 'ar', data: { heroTitle: 'أهلًا' } });
      expect(res.headers['Cache-Control']).toBe('public, max-age=60');
      const other = await call(controller.getPublicTexts, { query: { lang: 'de' } });
      expect(other.res.body.language).toBe('en');
    });
  });
});
