const mongoose = require('mongoose');
const SystemSettings = require('../../models/SystemSettings');

describe('SystemSettings Model', () => {
  describe('getSettings', () => {
    it('should create default settings if none exist', async () => {
      const settings = await SystemSettings.getSettings();

      expect(settings).toBeDefined();
      expect(settings.general.siteName).toBe('GreenDye for Training and Consultancy');
      expect(settings.localization.defaultLanguage).toBe('en');
      expect(settings.localization.defaultCurrency).toBe('USD');
      expect(settings.localization.dateStyle).toBe('auto');
      expect(settings.localization.timeZone).toBe('');
      expect(SystemSettings.alertSettings(settings).events.contactMessage).toBe(true);
    });

    it('should return existing settings if they exist', async () => {
      const firstSettings = await SystemSettings.getSettings();
      firstSettings.general.siteName = 'Updated Name';
      await firstSettings.save();

      const secondSettings = await SystemSettings.getSettings();

      expect(secondSettings.general.siteName).toBe('Updated Name');
      expect(secondSettings._id.toString()).toBe(firstSettings._id.toString());
    });
  });

  describe('updateSettings', () => {
    it('should update general settings', async () => {
      const userId = new mongoose.Types.ObjectId();
      const settings = await SystemSettings.updateSettings({
        general: { siteName: 'New Site Name', contactEmail: 'test@example.com', contactDetailsSaved: true }
      }, userId);

      expect(settings.general.siteName).toBe('New Site Name');
      expect(settings.general.contactEmail).toBe('test@example.com');
      expect(settings.general.contactDetailsSaved).toBe(true);
      expect(settings.updatedBy.toString()).toBe(userId.toString());
    });

    it('should replace the email texts as a whole', async () => {
      const userId = new mongoose.Types.ObjectId();
      await SystemSettings.updateSettings({ emails: { passwordReset: { en: { subject: 'Reset' } } } }, userId);
      await SystemSettings.updateSettings({ emails: { emailVerification: { ar: { subject: 'تأكيد' } } } }, userId);

      const saved = await SystemSettings.findOne().lean();
      expect(saved.emails).toEqual({ emailVerification: { ar: { subject: 'تأكيد' } } });
    });

    it('should update alert settings', async () => {
      const userId = new mongoose.Types.ObjectId();
      const settings = await SystemSettings.updateSettings({
        alerts: { adminEmail: 'Alerts@Example.com', language: 'fr', events: { publicInquiry: false } }
      }, userId);

      const alerts = SystemSettings.alertSettings(settings);
      expect(alerts.adminEmail).toBe('alerts@example.com');
      expect(alerts.language).toBe('fr');
      expect(alerts.events).toEqual({ consultationRequest: true, contactMessage: true, publicInquiry: false, networkApplication: true });
    });

    it('should update localization settings', async () => {
      const userId = new mongoose.Types.ObjectId();
      const settings = await SystemSettings.updateSettings({
        localization: { defaultLanguage: 'ar', defaultCurrency: 'EGP', dateStyle: 'DD/MM/YYYY', timeZone: 'Africa/Cairo' }
      }, userId);

      expect(SystemSettings.localizationFor(settings)).toMatchObject({ defaultLanguage: 'ar', defaultCurrency: 'EGP', dateStyle: 'DD/MM/YYYY', timeZone: 'Africa/Cairo' });
    });
  });

  describe('Values saved by older versions', () => {
    it('do not block saving other settings and are read as supported values', async () => {
      // An older version saved NGN, free-text dates, plaintext API keys and
      // logo paths to files that never existed.
      await SystemSettings.collection.insertOne({
        general: { siteName: 'GreenDye', siteLogo: '/uploads/logo.png', favicon: '/uploads/favicon.ico' },
        localization: { defaultLanguage: 'en', defaultCurrency: 'NGN', availableCurrencies: ['USD', 'NGN'], timezone: 'UTC', dateFormat: 'MM/DD/YYYY' },
        apiKeys: [{ name: 'old', key: 'gd_plaintext' }],
        notifications: { smsEnabled: true }
      });

      const settings = await SystemSettings.updateSettings({ compliance: { restrictedCountries: ['IR'] } }, new mongoose.Types.ObjectId());
      expect(settings.compliance.restrictedCountries).toEqual(['IR']);
      expect(SystemSettings.localizationFor(settings)).toMatchObject({ defaultCurrency: 'USD', availableCurrencies: ['USD'], dateStyle: 'auto', timeZone: '' });
      expect(SystemSettings.generalFor(settings)).toMatchObject({ siteLogo: '', favicon: '' });
    });
  });

  describe('Contact details', () => {
    const legacy = { email: 'old@example.com', phone: '+15059908818', address: 'Albuquerque', socialMedia: { linkedin: 'https://linkedin.com/company/x' } };

    it('use the copies left in Content settings until General is saved', async () => {
      const settings = await SystemSettings.getSettings();
      expect(SystemSettings.generalFor(settings, legacy)).toMatchObject({ contactPhone: '+15059908818', contactAddress: 'Albuquerque' });
      expect(SystemSettings.generalFor(settings, legacy).socialMedia.linkedin).toBe('https://linkedin.com/company/x');

      const saved = await SystemSettings.updateSettings({ general: { contactPhone: '', contactAddress: '', contactDetailsSaved: true } }, new mongoose.Types.ObjectId());
      expect(SystemSettings.generalFor(saved, legacy)).toMatchObject({ contactPhone: '', contactAddress: '' });
    });
  });

  describe('Validation', () => {
    it('should enforce valid language enum', async () => {
      const settings = await SystemSettings.getSettings();
      settings.localization.defaultLanguage = 'invalid';
      await expect(settings.save()).rejects.toThrow();
    });

    it('should enforce valid date style enum', async () => {
      const settings = await SystemSettings.getSettings();
      settings.localization.dateStyle = 'DD.MM.YYYY';
      await expect(settings.save()).rejects.toThrow();
    });

    it('should enforce valid alert language', async () => {
      const settings = await SystemSettings.getSettings();
      settings.alerts.language = 'de';
      await expect(settings.save()).rejects.toThrow();
    });
  });

  describe('Deep Merge Edge Cases', () => {
    it('should handle null values in updates', async () => {
      const settings = await SystemSettings.updateSettings({ general: { contactPhone: null } }, new mongoose.Types.ObjectId());
      expect(settings.general.contactPhone).toBeNull();
    });

    it('should preserve nested objects when partially updating', async () => {
      const userId = new mongoose.Types.ObjectId();
      await SystemSettings.updateSettings({
        general: { socialMedia: { facebook: 'https://facebook.com/test', twitter: 'https://twitter.com/test' } }
      }, userId);

      const settings = await SystemSettings.updateSettings({
        general: { socialMedia: { facebook: 'https://facebook.com/updated' } }
      }, userId);

      expect(settings.general.socialMedia.facebook).toBe('https://facebook.com/updated');
      expect(settings.general.socialMedia.twitter).toBe('https://twitter.com/test');
    });
  });
});
