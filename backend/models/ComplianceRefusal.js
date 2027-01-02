// One request refused because of its country. Only the date, the form, the
// reason and the country are kept: nothing that identifies the person.
// Records are removed automatically after ten years.

const mongoose = require('mongoose');

const FORMS = ['consultation_request', 'public_inquiry', 'network_application'];
const REASONS = ['country', 'phone_country'];
const TEN_YEARS_SECONDS = Math.round(10 * 365.25 * 24 * 60 * 60);

const refusalSchema = new mongoose.Schema({
  form: { type: String, enum: FORMS, required: true },
  reason: { type: String, enum: REASONS, required: true },
  country: { type: String, uppercase: true, trim: true, match: /^[A-Z]{2}$/ },
  at: { type: Date, default: Date.now, required: true }
}, { collection: 'compliancerefusals', versionKey: false });

refusalSchema.index({ at: 1 }, { expireAfterSeconds: TEN_YEARS_SECONDS });

const ComplianceRefusal = mongoose.model('ComplianceRefusal', refusalSchema);

module.exports = ComplianceRefusal;
module.exports.FORMS = FORMS;
module.exports.REASONS = REASONS;
module.exports.TEN_YEARS_SECONDS = TEN_YEARS_SECONDS;
