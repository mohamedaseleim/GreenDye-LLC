// The site's texts (the translation files of the frontend) and the
// administrator's replacements for them (Site texts in the dashboard).
//
// Defaults are read from frontend/src/locales, which is in the same
// repository on the server. A replacement is accepted only for a key that
// exists there, may use only the {{placeholders}} of that key's default
// texts, and is refused for the consent and declaration texts, which are
// kept as evidence of what people agreed to.
const fs = require('fs');
const path = require('path');

const LANGUAGES = ['en', 'ar', 'fr'];
const MAX_LENGTH = 5000;
const KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,99}$/;
const LOCALES_DIR = process.env.SITE_LOCALES_DIR || path.resolve(__dirname, '..', '..', 'frontend', 'src', 'locales');

// The SMS consent flow and the network declarations: what people agreed to
// must stay the reviewed wording.
const LOCKED = [/^inq_sms/, /^inq_agree/, /^inq_terms$/, /^inq_privacy$/, /^inq_phoneHelp$/, /^join_decl_/];

let defaults = null;
const loadDefaults = () => {
  if (!defaults) {
    defaults = {};
    for (const language of LANGUAGES) {
      try {
        defaults[language] = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, language, 'translation.json'), 'utf8'));
      } catch (_error) {
        defaults[language] = {};
      }
    }
  }
  return defaults;
};
// For tests.
const setDefaults = value => { defaults = value; };

const isLocked = key => LOCKED.some(rule => rule.test(key));
const placeholders = text => [...String(text || '').matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map(match => match[1]);

const lockedKeys = () => Object.keys(loadDefaults().en || {}).filter(isLocked);

// Checks one key's texts: { en, ar, fr } (missing or empty: the default).
// Returns { value } (only the non-empty texts) or { error }.
const validateTexts = (key, texts) => {
  if (typeof key !== 'string' || !KEY_PATTERN.test(key)) return { error: 'Unknown text' };
  const base = loadDefaults();
  const known = Object.keys(base.en || {}).length > 0;
  if (known && !Object.prototype.hasOwnProperty.call(base.en, key)) return { error: `Unknown text: ${key}` };
  if (isLocked(key)) return { error: 'This text is part of a consent or declaration and cannot be changed here' };
  if (texts === null || typeof texts !== 'object' || Array.isArray(texts)) return { error: 'Texts must be an object of en, ar and fr' };
  const allowed = new Set(LANGUAGES.flatMap(language => placeholders(base[language]?.[key])));
  const value = {};
  for (const [language, text] of Object.entries(texts)) {
    if (!LANGUAGES.includes(language)) return { error: `Unknown language: ${language}` };
    if (text === null || text === undefined) continue;
    if (typeof text !== 'string') return { error: `The ${language} text must be text` };
    const trimmed = text.trim();
    if (!trimmed) continue;
    if (trimmed.length > MAX_LENGTH) return { error: `The ${language} text is longer than ${MAX_LENGTH} characters` };
    const unknown = placeholders(trimmed).filter(name => !allowed.has(name));
    if (unknown.length) {
      return { error: `The ${language} text uses ${[...new Set(unknown)].map(name => `{{${name}}}`).join(', ')}, which this text does not have${allowed.size ? `. Allowed: ${[...allowed].map(name => `{{${name}}}`).join(', ')}` : ''}` };
    }
    value[language] = trimmed;
  }
  return { value };
};

// The replacements of one language, as { key: text }, for the site.
const textsFor = (overrides, language) => {
  const result = {};
  for (const [key, texts] of Object.entries(overrides || {})) {
    if (KEY_PATTERN.test(key) && !isLocked(key) && typeof texts?.[language] === 'string' && texts[language].trim()) {
      result[key] = texts[language];
    }
  }
  return result;
};

module.exports = { LANGUAGES, KEY_PATTERN, MAX_LENGTH, isLocked, lockedKeys, validateTexts, textsFor, loadDefaults, setDefaults };
