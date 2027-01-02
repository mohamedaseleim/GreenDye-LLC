import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import i18n from '../i18n';
import { SUPPORTED_LANGUAGES, normalizeLanguage, localeFor } from '../utils/localizedContent';
import { directionForLanguage, isRtlLanguage } from '../utils/direction';
import { getPublicSettings, loadPublicSettings, subscribePublicSettings } from '../services/publicSettings';

const LanguageContext = createContext();

export const useLanguage = () => {
  const value = useContext(LanguageContext);
  if (!value) throw new Error('useLanguage must be used within a LanguageProvider');
  return value;
};

// '1': the visitor picked the language; '0': it was set automatically.
const CHOSEN_KEY = 'languageChosen';

const read = key => {
  try { return window.localStorage.getItem(key); } catch { return null; }
};
const write = (key, value) => {
  try { window.localStorage.setItem(key, value); } catch { /* Storage can be unavailable. */ }
};

// Settings > Localization: the language a new visitor starts with, and the
// languages offered. A visitor who picked a language keeps it while it is
// offered; a language set automatically follows the default.
const languageOptions = settings => {
  const localization = settings?.localization || {};
  const available = (localization.availableLanguages || SUPPORTED_LANGUAGES).filter(code => SUPPORTED_LANGUAGES.includes(code));
  const fallback = normalizeLanguage(localization.defaultLanguage);
  return { available: available.length ? available : SUPPORTED_LANGUAGES, fallback };
};

// Older versions kept only 'language', where anything but English was the
// visitor's choice. Read once, then recorded in CHOSEN_KEY.
const visitorChose = () => {
  const marker = read(CHOSEN_KEY);
  if (marker === '1' || marker === '0') return marker === '1';
  const stored = read('language');
  const chosen = Boolean(stored && stored !== 'en');
  write(CHOSEN_KEY, chosen ? '1' : '0');
  return chosen;
};

const startingLanguage = (settings, current) => {
  const { available, fallback } = languageOptions(settings);
  const wanted = visitorChose() ? normalizeLanguage(current || read('language')) : fallback;
  return available.includes(wanted) ? wanted : (available.includes(fallback) ? fallback : available[0]);
};

export const LanguageProvider = ({ children }) => {
  const [settings, setSettings] = useState(getPublicSettings);
  const [language, setLanguage] = useState(() => startingLanguage(getPublicSettings(), read('language')));
  const direction = directionForLanguage(language);
  const available = useMemo(() => languageOptions(settings).available, [settings]);

  useEffect(() => {
    const stop = subscribePublicSettings(data => {
      setSettings(data);
      setLanguage(current => startingLanguage(data, current));
    });
    loadPublicSettings();
    return stop;
  }, []);

  useEffect(() => {
    i18n.changeLanguage(language);
    write('language', language);
    document.documentElement.dir = direction;
    document.documentElement.lang = language;
    document.body.dir = direction;
    document.body.dataset.direction = direction;
  }, [language, direction]);

  const changeLanguage = useCallback(lang => {
    write(CHOSEN_KEY, '1');
    setLanguage(normalizeLanguage(lang));
  }, []);

  const value = useMemo(() => ({
    language,
    changeLanguage,
    direction,
    isRTL: isRtlLanguage(language),
    locale: localeFor(language),
    availableLanguages: available
  }), [language, changeLanguage, direction, available]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};
