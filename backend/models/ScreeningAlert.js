// An email alert owed for a possible match found by the daily check. It is
// kept apart from the screening record (which cannot change), so delivery
// can be retried until it succeeds.

const mongoose = require('mongoose');

const TEN_YEARS_SECONDS = Math.round(10 * 365.25 * 24 * 60 * 60);

const alertSchema = new mongoose.Schema({
  screening: { type: mongoose.Schema.Types.ObjectId, ref: 'SanctionsScreening', required: true },
  subjectType: { type: String, required: true },
  subject: { type: mongoose.Schema.Types.ObjectId, required: true },
  name: { type: String, maxlength: 200 },
  matches: Number,
  createdAt: { type: Date, default: Date.now },
  sentAt: Date,
  attempts: { type: Number, default: 0 },
  lastError: { type: String, maxlength: 300 }
}, { collection: 'screeningalerts', versionKey: false });

alertSchema.index({ sentAt: 1, attempts: 1 });
alertSchema.index({ createdAt: 1 }, { expireAfterSeconds: TEN_YEARS_SECONDS });

const ScreeningAlert = mongoose.model('ScreeningAlert', alertSchema);

module.exports = ScreeningAlert;
module.exports.MAX_ATTEMPTS = 10;
