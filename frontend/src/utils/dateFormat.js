// Dates as chosen in Settings > Localization: each language's usual format
// or one fixed format, in each visitor's time zone or one zone for everyone.
// Calendar dates (issue and expiry dates, dates chosen in a date field) are
// stored at midnight UTC and are shown as that day everywhere (dateOnly).
// The i18next instance itself, not ../i18n: formatting a date must not
// start the translations (components are tested without them).
import i18n from 'i18next';
import { getPublicSettings } from '../services/publicSettings';

const LOCALES = { en: 'en-US', ar: 'ar-EG-u-nu-latn', fr: 'fr-FR' };

const settings = () => {
  const localization = getPublicSettings()?.localization || {};
  return {
    dateStyle: localization.dateStyle || 'auto',
    timeZone: localization.timeZone || undefined
  };
};

const validZone = zone => {
  if (!zone) return undefined;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return undefined;
  }
};

const fixed = (date, style, timeZone) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone })
    .formatToParts(date)
    .map(part => [part.type, part.value]));
  if (style === 'DD/MM/YYYY') return `${parts.day}/${parts.month}/${parts.year}`;
  if (style === 'YYYY-MM-DD') return `${parts.year}-${parts.month}-${parts.day}`;
  return `${parts.month}/${parts.day}/${parts.year}`;
};

export const formatDate = (value, { withTime = false, dateOnly = false, language } = {}) => {
  if (value === null || value === undefined || value === '') return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const { dateStyle, timeZone: chosenZone } = settings();
  const timeZone = dateOnly ? 'UTC' : validZone(chosenZone);
  const locale = LOCALES[language || i18n.language] || LOCALES.en;
  const day = dateStyle === 'auto'
    ? date.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric', timeZone })
    : fixed(date, dateStyle, timeZone);
  if (!withTime || dateOnly) return day;
  const time = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone });
  return `${day} ${time}`;
};

export const formatDateTime = (value, options = {}) => formatDate(value, { ...options, withTime: true });
