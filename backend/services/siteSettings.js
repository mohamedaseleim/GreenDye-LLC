// The settings that emails and alerts need, read from Settings in the
// dashboard. Kept for a short time so a burst of emails reads them once.
// When the database is not connected (scripts, unit tests) the defaults
// are used, so an email never waits for it.
const mongoose = require('mongoose');
const SystemSettings = require('../models/SystemSettings');
const { normalizeLanguage } = require('../utils/emailTemplates');

const DEFAULT_SITE_NAME = 'GreenDye for Training and Consultancy';
const CACHE_MS = 30 * 1000;
let cached = null;
let cachedAt = 0;

const defaults = () => ({
  siteName: DEFAULT_SITE_NAME,
  contactEmail: '',
  defaultLanguage: 'en',
  emails: {},
  alerts: SystemSettings.DEFAULT_ALERTS ? JSON.parse(JSON.stringify(SystemSettings.DEFAULT_ALERTS)) : {},
  connected: false
});

const fromDocument = settings => ({
  siteName: String(settings?.general?.siteName || '').trim() || DEFAULT_SITE_NAME,
  contactEmail: String(settings?.general?.contactEmail || '').trim(),
  defaultLanguage: normalizeLanguage(settings?.localization?.defaultLanguage),
  emails: settings?.emails && typeof settings.emails === 'object' ? settings.emails : {},
  alerts: SystemSettings.alertSettings ? SystemSettings.alertSettings(settings) : {},
  connected: true
});

const loadSiteSettings = async ({ fresh = false } = {}) => {
  if (mongoose.connection.readyState !== 1) return defaults();
  if (!fresh && cached && Date.now() - cachedAt < CACHE_MS) return cached;
  try {
    // Read only: an email never creates the settings record.
    cached = fromDocument((await SystemSettings.findOne().lean()) || {});
    cachedAt = Date.now();
    return cached;
  } catch (_error) {
    return cached || defaults();
  }
};

// After a change in the dashboard the next email uses it at once.
const clearSiteSettingsCache = () => {
  cached = null;
  cachedAt = 0;
};

module.exports = { loadSiteSettings, clearSiteSettingsCache, fromDocument, DEFAULT_SITE_NAME };
