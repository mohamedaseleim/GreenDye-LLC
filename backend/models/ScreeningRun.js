// One run of the daily automatic check of approved people against the
// Consolidated Screening List: when, which list, how many people were
// checked and how many possible matches were found. Kept for ten years as
// evidence that screening is repeated when the list changes.

const mongoose = require('mongoose');

const TEN_YEARS_SECONDS = Math.round(10 * 365.25 * 24 * 60 * 60);

const runSchema = new mongoose.Schema({
  startedAt: { type: Date, required: true },
  finishedAt: Date,
  trigger: { type: String, enum: ['schedule', 'manual'], default: 'schedule' },
  startedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  status: { type: String, enum: ['running', 'ok', 'partial', 'failed'], default: 'running' },
  // Set only while the run is going on: the unique index below lets one
  // run at a time hold it.
  lock: String,
  listUrl: String,
  listSha256: String,
  listEntries: Number,
  peopleChecked: Number,
  possibleMatches: Number,
  newRecords: Number,
  failedPeople: Number,
  error: { type: String, maxlength: 500 }
}, { collection: 'screeningruns', versionKey: false });

runSchema.index({ startedAt: -1 });
runSchema.index({ lock: 1 }, { unique: true, partialFilterExpression: { lock: { $exists: true } } });
runSchema.index({ finishedAt: 1 }, { expireAfterSeconds: TEN_YEARS_SECONDS });

const ScreeningRun = mongoose.model('ScreeningRun', runSchema);

module.exports = ScreeningRun;
module.exports.TEN_YEARS_SECONDS = TEN_YEARS_SECONDS;
