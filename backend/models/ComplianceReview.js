// One review of the list of excluded countries: either a save of the list
// (with what was added and removed) or a review that changed nothing.
// The policy promises a review at least every three months.

const mongoose = require('mongoose');

const code = { type: String, uppercase: true, match: /^[A-Z]{2}$/ };

const reviewSchema = new mongoose.Schema({
  reviewedAt: { type: Date, default: Date.now, required: true },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  countries: [code],
  added: [code],
  removed: [code],
  note: { type: String, trim: true, maxlength: 1000 }
}, { collection: 'compliancereviews', versionKey: false });

reviewSchema.index({ reviewedAt: -1 });

module.exports = mongoose.model('ComplianceReview', reviewSchema);
