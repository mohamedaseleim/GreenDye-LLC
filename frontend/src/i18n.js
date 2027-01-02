import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

// Translations live in one flat JSON file per language, which keeps them easy
// to maintain and lets the quality gate check that every key exists in all
// three. English is bundled (it is also the fallback); Arabic and French are
// loaded only when chosen, so visitors do not download the languages they do
// not read.
import enTranslation from './locales/en/translation.json';
import { applyTextOverrides, loadTextOverrides, rememberBaseTexts } from './services/textOverrides';

rememberBaseTexts('en', enTranslation);

const LOADERS = {
  ar: () => import('./locales/ar/translation.json'),
  fr: () => import('./locales/fr/translation.json')
};

// A minimal i18next backend that loads a language file on demand.
export const lazyTranslations = {
  type: 'backend',
  init() {},
  read(language, namespace, callback) {
    const load = LOADERS[language];
    if (!load || namespace !== 'translation') return callback(null, {});
    return load().then(module => {
      const texts = module.default || module;
      rememberBaseTexts(language, texts);
      callback(null, texts);
    }, error => callback(error, null));
  }
};

const stored = (() => {
  try { return window.localStorage.getItem('language'); } catch { return null; }
})();

// Resolves once the starting language is loaded; index.js waits for it, so
// the first screen never shows in the wrong language.
export const i18nReady = i18n
  .use(lazyTranslations)
  .use(initReactI18next)
  .init({
    resources: { en: { translation: enTranslation } },
    partialBundledLanguages: true,
    lng: ['en', 'ar', 'fr'].includes(stored) ? stored : (process.env.REACT_APP_DEFAULT_LANGUAGE || 'en'),
    supportedLngs: ['en', 'ar', 'fr'],
    nonExplicitSupportedLngs: true,
    load: 'languageOnly',
    returnNull: false,
    // Some keys are empty on purpose in one language (for example the
    // English-only SMS note). i18next 24+ treats '' as missing by default and
    // would print the key name instead.
    returnEmptyString: true,
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false
    },
    // A language switched to later is a few kilobytes away: show the
    // current text until it arrives instead of suspending the page.
    // Components show again when texts are added (a language that arrives
    // later, or the administrator's replacements).
    react: { useSuspense: false, bindI18nStore: 'added' }
  });

// The administrator's replacements (Site texts) for the language shown.
i18nReady.then(() => loadTextOverrides(i18n.language));
i18n.on('languageChanged', language => { loadTextOverrides(language); });

export { applyTextOverrides };

export default i18n;
