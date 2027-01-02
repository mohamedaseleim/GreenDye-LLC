// Keys of the partner verification API (/api/partner/v1). Only a SHA-256
// hash of each key is stored: the key itself is shown once, when it is
// created or regenerated, and cannot be read back.
const crypto = require('crypto');
const mongoose = require('mongoose');

const PERMISSIONS = ['certificates:verify', 'experts:verify'];
const PREFIX = 'gdk_';

const ApiKeySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  description: { type: String, trim: true, maxlength: 500, default: '' },
  // The first characters, to tell keys apart in the dashboard.
  keyPrefix: { type: String, required: true },
  keyHash: { type: String, required: true, select: false },
  permissions: {
    type: [{ type: String, enum: PERMISSIONS }],
    validate: { validator: value => Array.isArray(value) && value.length > 0, message: 'Choose at least one permission' }
  },
  isActive: { type: Boolean, default: true },
  expiresAt: { type: Date, default: null },
  lastUsedAt: { type: Date, default: null },
  useCount: { type: Number, default: 0 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  regeneratedAt: { type: Date, default: null }
}, { timestamps: true });

ApiKeySchema.index({ keyHash: 1 }, { unique: true, name: 'keyHash_unique' });

ApiKeySchema.statics.PERMISSIONS = PERMISSIONS;
ApiKeySchema.statics.hash = key => crypto.createHash('sha256').update(String(key)).digest('hex');
// A new random key: 32 bytes, about 256 bits.
ApiKeySchema.statics.generate = () => `${PREFIX}${crypto.randomBytes(32).toString('base64url')}`;
ApiKeySchema.statics.looksLikeKey = value => typeof value === 'string' && value.startsWith(PREFIX) && value.length >= 40 && value.length <= 80;

ApiKeySchema.methods.isUsable = function(now = new Date()) {
  return this.isActive && (!this.expiresAt || this.expiresAt > now);
};

// What the dashboard shows (never the hash).
ApiKeySchema.methods.toPublic = function() {
  return {
    _id: this._id,
    name: this.name,
    description: this.description,
    keyPrefix: this.keyPrefix,
    permissions: this.permissions,
    isActive: this.isActive,
    expiresAt: this.expiresAt,
    expired: Boolean(this.expiresAt && this.expiresAt <= new Date()),
    lastUsedAt: this.lastUsedAt,
    useCount: this.useCount,
    createdAt: this.createdAt,
    regeneratedAt: this.regeneratedAt
  };
};

module.exports = mongoose.model('ApiKey', ApiKeySchema);
