// One row per call of the partner API: which key, what was asked, the
// answer and the caller's address. Kept for one year.
const mongoose = require('mongoose');

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

const ApiKeyUsageSchema = new mongoose.Schema({
  apiKey: { type: mongoose.Schema.Types.ObjectId, ref: 'ApiKey', required: true },
  at: { type: Date, default: Date.now },
  method: { type: String, maxlength: 10 },
  endpoint: { type: String, maxlength: 200 },
  items: { type: Number, default: 1 },
  status: { type: Number },
  ip: { type: String, maxlength: 64 }
}, { versionKey: false });

ApiKeyUsageSchema.index({ apiKey: 1, at: -1 }, { name: 'apiKey_at' });
ApiKeyUsageSchema.index({ at: 1 }, { expireAfterSeconds: ONE_YEAR_SECONDS, name: 'at_ttl_1y' });

ApiKeyUsageSchema.statics.ONE_YEAR_SECONDS = ONE_YEAR_SECONDS;

module.exports = mongoose.model('ApiKeyUsage', ApiKeyUsageSchema);
