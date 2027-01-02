// The administrator's replacements for the site's texts (Site texts in the
// dashboard), loaded for the visitor's language on top of the built-in
// translations. The last copy is kept in the browser, so a replaced text
// shows from the first screen on the next visit.
import i18n from 'i18next';
import { API_URL } from '../config';

const STORAGE_PREFIX = 'siteTexts:';
const base = {};
const applied = {};
const inflight = {};

const read = language => {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${language}`);
    const data = raw ? JSON.parse(raw) : null;
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
};
const write = (language, data) => {
  try { window.localStorage.setItem(`${STORAGE_PREFIX}${language}`, JSON.stringify(data)); } catch { /* Storage can be unavailable. */ }
};

// The built-in texts of a language, to put back a text whose replacement
// was removed.
export const rememberBaseTexts = (language, texts) => {
  // A copy: i18next changes the loaded object when texts are replaced.
  base[language] = { ...(texts || {}) };
};

export const applyTextOverrides = (language, overrides) => {
  if (!language || !overrides || typeof overrides !== 'object') return;
  const restore = {};
  for (const key of applied[language] || []) {
    if (!(key in overrides) && base[language] && key in base[language]) restore[key] = base[language][key];
  }
  const clean = Object.fromEntries(Object.entries(overrides).filter(([, text]) => typeof text === 'string'));
  if (!Object.keys(restore).length && !Object.keys(clean).length) return;
  i18n.addResourceBundle(language, 'translation', { ...restore, ...clean }, true, true);
  applied[language] = new Set(Object.keys(clean));
};

// After the administrator saves a text: used at once and kept.
export const setTextOverrides = (language, data) => {
  write(language, data);
  applyTextOverrides(language, data);
};

// Applies the copy kept in the browser at once, then the current one.
// Not fetched while the test suites run.
export const loadTextOverrides = language => {
  // One request per language at a time (the start and the first language
  // change both ask).
  if (!inflight[language]) {
    inflight[language] = fetchTextOverrides(language).finally(() => { delete inflight[language]; });
  }
  return inflight[language];
};

const fetchTextOverrides = async language => {
  const cached = read(language);
  if (cached) applyTextOverrides(language, cached);
  if (process.env.NODE_ENV === 'test' || typeof fetch !== 'function') return cached || {};
  try {
    const response = await fetch(`${API_URL}/api/settings/texts/public?lang=${encodeURIComponent(language)}`, { headers: { Accept: 'application/json' } });
    if (!response.ok) return cached || {};
    const body = await response.json();
    const data = body?.data && typeof body.data === 'object' ? body.data : {};
    write(language, data);
    applyTextOverrides(language, data);
    return data;
  } catch {
    return cached || {};
  }
};
