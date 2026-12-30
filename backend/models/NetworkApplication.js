const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');
const {
  APPLICATION_TYPES,
  DECLARATIONS,
  DELIVERY_MODES,
  LANGUAGE_LEVELS,
  PREFERRED_LANGUAGES,
  RATE_UNITS,
  STATUSES
} = require('../utils/networkApplication');

const FileSchema = new mongoose.Schema({
  storageKey: { type: String, required: true, select: false },
  originalName: { type: String, required: true, maxlength: 180 },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true, min: 1 },
  sha256: { type: String, required: true }
});

const NetworkApplicationSchema = new mongoose.Schema({
  applicationNumber: {
    type: String,
    unique: true,
    default: () => `NA-${new Date().getUTCFullYear()}-${uuidv4().slice(0, 8).toUpperCase()}`
  },

  fullName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254, index: true },
  phone: { type: String, required: true, trim: true, maxlength: 20 },
  countryOfResidence: { type: String, required: true, uppercase: true, minlength: 2, maxlength: 2 },
  city: { type: String, required: true, trim: true, maxlength: 100 },
  linkedinUrl: { type: String, trim: true, maxlength: 300 },
  preferredLanguage: { type: String, enum: PREFERRED_LANGUAGES, default: 'en' },

  applicationType: { type: String, enum: APPLICATION_TYPES, required: true, index: true },
  professionalTitle: { type: String, required: true, trim: true, maxlength: 150 },
  highestQualification: { type: String, required: true, trim: true, maxlength: 150 },
  specialization: { type: String, required: true, trim: true, maxlength: 150 },
  services: [{ type: String, maxlength: 100 }],
  sectors: [{ type: String, maxlength: 40 }],
  yearsOfExperience: { type: Number, required: true, min: 0, max: 60 },
  bio: { type: String, required: true, maxlength: 1000 },
  languages: [{
    _id: false,
    language: { type: String, required: true, maxlength: 5 },
    level: { type: String, enum: LANGUAGE_LEVELS, required: true }
  }],

  coverageCountries: [{ type: String, uppercase: true, minlength: 2, maxlength: 2 }],
  deliveryMode: { type: String, enum: DELIVERY_MODES, required: true },
  availableDaysPerMonth: { type: Number, min: 1, max: 31 },
  expectedRate: {
    amount: { type: Number, min: 1, max: 100000 },
    unit: { type: String, enum: RATE_UNITS },
    currency: { type: String, enum: ['USD'] }
  },

  cv: { type: FileSchema, required: true },
  certificates: { type: [FileSchema], default: [] },
  references: [{
    _id: false,
    name: { type: String, required: true, maxlength: 120 },
    organization: { type: String, required: true, maxlength: 150 },
    email: { type: String, required: true, lowercase: true, maxlength: 254 }
  }],

  declarations: Object.fromEntries(DECLARATIONS.map(key => [key, { type: Boolean, required: true }])),
  declarationsVersion: { type: String, required: true },
  declaredAt: { type: Date, required: true },

  status: { type: String, enum: STATUSES, default: 'new', index: true },
  statusHistory: [{
    _id: false,
    from: String,
    to: String,
    note: { type: String, maxlength: 2000 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now }
  }],
  notes: [{
    text: { type: String, required: true, maxlength: 2000 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now }
  }],
  decidedAt: Date,
  // Set when the application is rejected; the retention job deletes the
  // application and its files after this date.
  purgeAfter: { type: Date, index: true },

  converted: {
    at: Date,
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    trainer: { type: mongoose.Schema.Types.ObjectId, ref: 'Trainer' },
    consultant: { type: mongoose.Schema.Types.ObjectId, ref: 'Consultant' }
  },

  ipHash: { type: String, select: false },
  userAgentHash: { type: String, select: false }
}, { timestamps: true });

NetworkApplicationSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('NetworkApplication', NetworkApplicationSchema);
