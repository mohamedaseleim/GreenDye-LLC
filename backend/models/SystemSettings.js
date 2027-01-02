const mongoose = require('mongoose');
const { DEFAULT_RESTRICTED_COUNTRIES } = require('../utils/countries');
const { CURRENCIES } = require('../utils/currencies');

const SystemSettingsSchema = new mongoose.Schema({
  // General Site Settings
  general: {
    siteName: {
      type: String,
      default: 'GreenDye for Training and Consultancy',
      trim: true
    },
    siteDescription: {
      type: String,
      default: 'Training and consultancy services, professional accreditation, and project delivery',
      trim: true
    },
    // Optional images shown in the site's header and browser tab. Empty: the
    // built-in mark and favicon. The old defaults pointed to files that
    // never existed, and are read as empty (see generalFor).
    siteLogo: {
      type: String,
      default: '',
      trim: true
    },
    favicon: {
      type: String,
      default: '',
      trim: true
    },
    contactEmail: {
      type: String,
      default: 'support@greendye.org',
      trim: true
    },
    contactPhone: {
      type: String,
      default: '',
      trim: true
    },
    contactAddress: {
      type: String,
      default: '',
      trim: true
    },
    // True once General has been saved with the contact details: from then
    // on the copies left in Content settings are no longer read.
    contactDetailsSaved: {
      type: Boolean,
      default: false
    },
    socialMedia: {
      facebook: { type: String, default: '' },
      twitter: { type: String, default: '' },
      linkedin: { type: String, default: '' },
      instagram: { type: String, default: '' },
      youtube: { type: String, default: '' }
    }
  },

  // The administrator's texts for the site's emails, by template and
  // language ({ passwordReset: { ar: { subject, body, button } } }). What is
  // missing uses the defaults of utils/emailTemplates.js, which also checks
  // what is saved here.
  emails: {
    type: mongoose.Schema.Types.Mixed,
    default: () => ({})
  },

  // The administrator's replacements for the site's texts, by key and
  // language ({ heroTitle: { ar: '...' } }); utils/siteTexts.js checks them.
  // Each key is saved on its own ($set texts.<key>), so two edits at once
  // do not overwrite each other.
  texts: {
    type: mongoose.Schema.Types.Mixed,
    default: () => ({})
  },

  // Emails about the site's activity: which events email the administrator,
  // to which address (empty: the contact email of General), in which
  // language, and whether users get their notifications by email.
  alerts: {
    adminEmail: { type: String, default: '', trim: true, lowercase: true },
    language: { type: String, enum: ['', 'en', 'ar', 'fr'], default: '' },
    userNotificationEmails: { type: Boolean, default: true },
    events: {
      consultationRequest: { type: Boolean, default: true },
      contactMessage: { type: Boolean, default: true },
      publicInquiry: { type: Boolean, default: true },
      networkApplication: { type: Boolean, default: true }
    }
  },

  // Languages, currencies and dates of the site. Currencies are checked in
  // code (localizationFor) rather than by the schema, so a value saved by an
  // older version (for example NGN) cannot block saving other settings.
  localization: {
    defaultLanguage: {
      type: String,
      enum: ['en', 'ar', 'fr'],
      default: 'en'
    },
    availableLanguages: {
      type: [String],
      default: ['en', 'ar', 'fr']
    },
    defaultCurrency: {
      type: String,
      default: 'USD'
    },
    availableCurrencies: {
      type: [String],
      default: () => [...CURRENCIES]
    },
    // 'auto': each language's usual format; or one fixed format for all.
    dateStyle: {
      type: String,
      enum: ['auto', 'MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'],
      default: 'auto'
    },
    // Empty: each visitor's own time zone; or an IANA zone for everyone.
    timeZone: {
      type: String,
      default: '',
      trim: true
    }
  },

  // Compliance policy: countries the company does not serve (ISO 3166-1
  // alpha-2 codes), checked on the server by the public forms.
  compliance: {
    restrictedCountries: {
      type: [String],
      default: () => [...DEFAULT_RESTRICTED_COUNTRIES]
    },
    reviewedAt: {
      type: Date
    }
  },

  // Metadata
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Ensure only one settings document exists (singleton pattern)
// session (optional) runs the read and the save inside a transaction.
SystemSettingsSchema.statics.getSettings = async function(session) {
  let settings = await this.findOne().session(session || null);
  if (!settings) {
    [settings] = await this.create([{}], session ? { session } : undefined);
  }
  return settings;
};

SystemSettingsSchema.statics.updateSettings = async function(updates, userId, { session } = {}) {
  const settings = await this.getSettings(session);
  
  const isPlainObject = value => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  };

  // Deep merge helper function with improved edge case handling
  const deepMerge = (target, source) => {
    // Handle null or undefined target
    if (!target) {
      target = {};
    }
    
    const result = { ...target };
    
    for (const key in source) {
      if (Object.prototype.hasOwnProperty.call(source, key)) {
        const sourceValue = source[key];
        
        // Handle null and undefined explicitly
        if (sourceValue === null || sourceValue === undefined) {
          result[key] = sourceValue;
        } else if (isPlainObject(sourceValue)) {
          // Only plain objects are merged key by key. A Date, ObjectId or
          // other class instance is a value: merged, it became {} (for
          // example compliance.reviewedAt), and saving failed.
          // Recursively merge nested objects
          result[key] = deepMerge(result[key] || {}, sourceValue);
        } else {
          // Directly assign primitive values and arrays
          result[key] = sourceValue;
        }
      }
    }
    return result;
  };
  
  // Deep merge updates
  if (updates.general) {
    settings.general = deepMerge(settings.general.toObject(), updates.general);
  }
  if (updates.emails) {
    // Replaced as a whole: the dashboard sends every saved text.
    settings.emails = updates.emails;
    settings.markModified('emails');
  }
  if (updates.alerts) {
    settings.alerts = deepMerge(settings.alerts?.toObject ? settings.alerts.toObject() : (settings.alerts || {}), updates.alerts);
  }
  if (updates.localization) {
    settings.localization = deepMerge(settings.localization.toObject(), updates.localization);
  }
  if (updates.compliance) {
    const current = settings.compliance && typeof settings.compliance.toObject === 'function'
      ? settings.compliance.toObject()
      : (settings.compliance || {});
    settings.compliance = deepMerge(current, updates.compliance);
  }
  
  settings.updatedBy = userId;
  settings.updatedAt = Date.now();
  
  await settings.save(session ? { session } : undefined);
  return settings;
};

const LEGACY_IMAGES = new Set(['/uploads/logo.png', '/uploads/favicon.ico']);
const ALERT_EVENTS = ['consultationRequest', 'contactMessage', 'publicInquiry', 'networkApplication'];
const DEFAULT_ALERTS = {
  adminEmail: '',
  language: '',
  userNotificationEmails: true,
  events: Object.fromEntries(ALERT_EVENTS.map(event => [event, true]))
};

const plain = value => (value && typeof value.toObject === 'function' ? value.toObject() : (value || {}));

// General settings as the site uses them. contactPage holds the contact
// details and links saved before they moved here from Content settings;
// they are used until the same field is saved in General.
SystemSettingsSchema.statics.generalFor = (settings, contactPage = {}) => {
  const general = plain(settings?.general);
  // Until General is saved with them, the contact details are the ones
  // visitors saw (Content settings), then General's own ones only, empty
  // values included.
  const saved = Boolean(general.contactDetailsSaved);
  const legacy = saved ? {} : plain(contactPage);
  const text = value => String(value || '').trim();
  const pick = (own, old) => (saved ? text(own) : (text(old) || text(own)));
  const social = plain(general.socialMedia);
  const oldSocial = plain(legacy.socialMedia);
  return {
    siteName: text(general.siteName) || 'GreenDye for Training and Consultancy',
    siteDescription: text(general.siteDescription),
    siteLogo: LEGACY_IMAGES.has(text(general.siteLogo)) ? '' : text(general.siteLogo),
    favicon: LEGACY_IMAGES.has(text(general.favicon)) ? '' : text(general.favicon),
    contactEmail: pick(general.contactEmail, legacy.email),
    contactPhone: pick(general.contactPhone, legacy.phone),
    contactAddress: pick(general.contactAddress, legacy.address),
    socialMedia: Object.fromEntries(['facebook', 'twitter', 'linkedin', 'instagram', 'youtube']
      .map(network => [network, pick(social[network], oldSocial[network])]))
  };
};

SystemSettingsSchema.statics.localizationFor = settings => {
  const saved = plain(settings?.localization);
  const languages = ['en', 'ar', 'fr'];
  const defaultLanguage = languages.includes(saved.defaultLanguage) ? saved.defaultLanguage : 'en';
  let availableLanguages = (Array.isArray(saved.availableLanguages) ? saved.availableLanguages : languages).filter(code => languages.includes(code));
  if (!availableLanguages.includes(defaultLanguage)) availableLanguages = [defaultLanguage, ...availableLanguages];
  const defaultCurrency = CURRENCIES.includes(saved.defaultCurrency) ? saved.defaultCurrency : 'USD';
  let availableCurrencies = (Array.isArray(saved.availableCurrencies) ? saved.availableCurrencies : CURRENCIES).filter(code => CURRENCIES.includes(code));
  if (!availableCurrencies.includes(defaultCurrency)) availableCurrencies = [defaultCurrency, ...availableCurrencies];
  return {
    defaultLanguage,
    availableLanguages: languages.filter(code => availableLanguages.includes(code)),
    defaultCurrency,
    availableCurrencies: CURRENCIES.filter(code => availableCurrencies.includes(code)),
    dateStyle: ['auto', 'MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'].includes(saved.dateStyle) ? saved.dateStyle : 'auto',
    timeZone: String(saved.timeZone || '').trim()
  };
};

SystemSettingsSchema.statics.alertSettings = settings => {
  const saved = plain(settings?.alerts);
  const events = plain(saved.events);
  return {
    adminEmail: String(saved.adminEmail || '').trim(),
    language: ['en', 'ar', 'fr'].includes(saved.language) ? saved.language : '',
    userNotificationEmails: saved.userNotificationEmails !== false,
    events: Object.fromEntries(ALERT_EVENTS.map(event => [event, events[event] !== false]))
  };
};

const SystemSettings = mongoose.model('SystemSettings', SystemSettingsSchema);
SystemSettings.ALERT_EVENTS = ALERT_EVENTS;
SystemSettings.DEFAULT_ALERTS = DEFAULT_ALERTS;

module.exports = SystemSettings;
