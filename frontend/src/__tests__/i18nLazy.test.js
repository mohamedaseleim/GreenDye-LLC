import i18n, { i18nReady, lazyTranslations } from '../i18n';

describe('translations', () => {
  it('bundles English and loads Arabic and French only when chosen', async () => {
    await i18nReady;
    expect(i18n.hasResourceBundle('en', 'translation')).toBe(true);
    const loaded = lng => new Promise(resolve => lazyTranslations.read(lng, 'translation', (error, data) => resolve({ error, data })));
    const ar = await loaded('ar');
    expect(ar.error).toBeNull();
    expect(ar.data.consultationRequests).toBe('طلبات الاستشارة');
    expect((await loaded('fr')).data.consultationRequests).toBeTruthy();
    expect((await loaded('de')).data).toEqual({});
  });

  it('switches to Arabic once its file has loaded, and back', async () => {
    await i18n.changeLanguage('ar');
    expect(i18n.t('consultationRequests')).toBe('طلبات الاستشارة');
    await i18n.changeLanguage('en');
    expect(i18n.t('consultationRequests')).toBe('Consultation requests');
  });
});
