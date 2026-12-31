const mongoose = require('mongoose');
const SystemSettings = require('../models/SystemSettings');

// updateSettings merges each section into the stored document and saves it.
// The document is built in memory and save() only validates, so no database
// is needed.
describe('SystemSettings.updateSettings', () => {
  const load = () => {
    const doc = SystemSettings.hydrate(new SystemSettings({}).toObject());
    doc.save = jest.fn(async function save() {
      await this.validate();
      return this;
    });
    jest.spyOn(SystemSettings, 'getSettings').mockResolvedValue(doc);
    return doc;
  };
  const userId = new mongoose.Types.ObjectId();

  afterEach(() => jest.restoreAllMocks());

  it('adds a country to the excluded list and keeps reviewedAt a date', async () => {
    const doc = load();
    const codes = [...doc.compliance.restrictedCountries, 'IL'].sort();
    const reviewedAt = new Date('2026-12-31T10:00:00Z');

    const saved = await SystemSettings.updateSettings({ compliance: { restrictedCountries: codes, reviewedAt } }, userId);

    expect(saved.save).toHaveBeenCalled();
    expect(saved.compliance.restrictedCountries).toContain('IL');
    expect(saved.compliance.restrictedCountries).toHaveLength(codes.length);
    expect(saved.compliance.reviewedAt).toBeInstanceOf(Date);
    expect(saved.compliance.reviewedAt.toISOString()).toBe(reviewedAt.toISOString());
  });

  it('removes a country from the excluded list', async () => {
    const doc = load();
    const codes = doc.compliance.restrictedCountries.filter(code => code !== 'CU');

    const saved = await SystemSettings.updateSettings({ compliance: { restrictedCountries: codes, reviewedAt: new Date() } }, userId);

    expect(saved.compliance.restrictedCountries).not.toContain('CU');
    expect(saved.compliance.restrictedCountries).toHaveLength(codes.length);
  });

  it('can empty the excluded list', async () => {
    load();
    const saved = await SystemSettings.updateSettings({ compliance: { restrictedCountries: [], reviewedAt: new Date() } }, userId);
    expect(saved.compliance.restrictedCountries).toEqual([]);
  });

  it('still merges nested plain objects in other sections', async () => {
    const doc = load();
    doc.general.siteName = 'GreenDye';
    doc.general.socialMedia = { facebook: 'https://facebook.com/old', twitter: 'https://x.com/greendye' };

    const saved = await SystemSettings.updateSettings({ general: { socialMedia: { facebook: 'https://facebook.com/new' } } }, userId);

    expect(saved.general.siteName).toBe('GreenDye');
    expect(saved.general.socialMedia.facebook).toBe('https://facebook.com/new');
    expect(saved.general.socialMedia.twitter).toBe('https://x.com/greendye');
  });
});
