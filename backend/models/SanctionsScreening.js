// One sanctions screening of a trainer, consultant or client against the
// U.S. Consolidated Screening List. Records are append-only: a mistake is
// corrected by recording a new screening, and the old one stays, because
// OFAC expects screening records to be kept for ten years.

const mongoose = require('mongoose');

const SUBJECT_MODELS = { trainer: 'Trainer', consultant: 'Consultant', client: 'User' };
const SUBJECT_TYPES = Object.keys(SUBJECT_MODELS);
// possible_match is written only by the daily automatic check; an
// administrator then records cleared or match.
const RESULTS = ['no_match', 'cleared', 'match', 'possible_match'];
const MANUAL_RESULTS = ['no_match', 'cleared', 'match'];
const NAME_ROLES = ['person', 'alias', 'entity', 'owner'];
const METHODS = ['manual', 'automatic'];
const DEFAULT_SOURCE = 'Consolidated Screening List (trade.gov)';

const nameSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 200 },
  role: { type: String, enum: NAME_ROLES, default: 'person' },
  ownershipPercent: { type: Number, min: 0, max: 100 }
}, { _id: false });

// A list entry the automatic check found close to one of the names.
const matchSchema = new mongoose.Schema({
  entryId: { type: String, maxlength: 200 },
  source: { type: String, maxlength: 300 },
  type: { type: String, maxlength: 50 },
  listedName: { type: String, maxlength: 300 },
  searchedName: { type: String, maxlength: 200 },
  programs: [{ type: String, maxlength: 100 }]
}, { _id: false });

const evidenceSchema = new mongoose.Schema({
  storageKey: { type: String, select: false },
  originalName: String,
  mimeType: String,
  size: Number,
  sha256: String
}, { _id: false });

const screeningSchema = new mongoose.Schema({
  subjectType: { type: String, enum: SUBJECT_TYPES, required: true },
  subjectModel: { type: String, enum: Object.values(SUBJECT_MODELS), required: true },
  subject: { type: mongoose.Schema.Types.ObjectId, refPath: 'subjectModel', required: true },
  // The form accepts up to 20 names; the daily check may keep more, for a
  // client acting for many organizations.
  names: {
    type: [nameSchema],
    validate: [list => list.length >= 1 && list.length <= 100, 'Give between 1 and 100 names']
  },
  source: { type: String, default: DEFAULT_SOURCE, trim: true, maxlength: 200 },
  method: { type: String, enum: METHODS, default: 'manual' },
  result: { type: String, enum: RESULTS, required: true },
  clearedReason: {
    type: String,
    trim: true,
    maxlength: 1000,
    required: [function requiredWhenCleared() { return this.result === 'cleared'; }, 'Explain why the possible match was cleared']
  },
  notes: { type: String, trim: true, maxlength: 2000 },
  evidence: evidenceSchema,
  matches: {
    type: [matchSchema],
    default: undefined,
    validate: [list => !list || list.length <= 500, 'At most 500 matches are kept']
  },
  screenedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  screenedAt: { type: Date, default: Date.now, required: true }
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'sanctionsscreenings' });

screeningSchema.index({ subjectType: 1, subject: 1, screenedAt: -1 });

const unchangeable = () => {
  throw Object.assign(new Error('Sanctions screening records cannot be changed or deleted'), { statusCode: 409 });
};

screeningSchema.pre('save', function appendOnly() {
  if (!this.isNew) unchangeable();
});
screeningSchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany', 'findOneAndDelete'],
  { document: false, query: true },
  unchangeable
);
screeningSchema.pre('deleteOne', { document: true, query: false }, unchangeable);

// Tells the backup restore to add missing records only, never to replace
// them, and the JSON export to keep the evidence link.
screeningSchema.statics.appendOnly = true;
screeningSchema.statics.exportSelect = '+evidence.storageKey';

const SanctionsScreening = mongoose.model('SanctionsScreening', screeningSchema);

module.exports = SanctionsScreening;
module.exports.SUBJECT_MODELS = SUBJECT_MODELS;
module.exports.SUBJECT_TYPES = SUBJECT_TYPES;
module.exports.RESULTS = RESULTS;
module.exports.MANUAL_RESULTS = MANUAL_RESULTS;
module.exports.NAME_ROLES = NAME_ROLES;
module.exports.DEFAULT_SOURCE = DEFAULT_SOURCE;
module.exports.COLLECTION = 'sanctionsscreenings';
