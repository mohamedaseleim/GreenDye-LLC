// Checks the key of a partner API call: "Authorization: Bearer <key>" or
// "X-API-Key: <key>". The key must exist, be active, not expired, and carry
// the permission of the endpoint. Every answered call is logged
// (models/ApiKeyUsage.js) and counted on the key.
const ApiKey = require('../models/ApiKey');
const ApiKeyUsage = require('../models/ApiKeyUsage');
const logger = require('../utils/logger');

const readKey = req => {
  const header = String(req.get('authorization') || '');
  if (/^Bearer\s+/i.test(header)) return header.replace(/^Bearer\s+/i, '').trim();
  return String(req.get('x-api-key') || '').trim();
};

const refuse = (res, status, code, message) => res.status(status).json({ success: false, code, message });

exports.partnerAuth = async (req, res, next) => {
  try {
    const key = readKey(req);
    if (!key) return refuse(res, 401, 'API_KEY_REQUIRED', 'Send your API key in the Authorization header: Bearer <key>');
    if (!ApiKey.looksLikeKey(key)) return refuse(res, 401, 'API_KEY_INVALID', 'The API key is not valid');
    const apiKey = await ApiKey.findOne({ keyHash: ApiKey.hash(key) });
    if (!apiKey) return refuse(res, 401, 'API_KEY_INVALID', 'The API key is not valid');
    if (!apiKey.isActive) return refuse(res, 403, 'API_KEY_DISABLED', 'The API key is disabled');
    if (apiKey.expiresAt && apiKey.expiresAt <= new Date()) return refuse(res, 403, 'API_KEY_EXPIRED', 'The API key has expired');
    req.apiKey = apiKey;
    res.on('finish', () => {
      const at = new Date();
      Promise.all([
        ApiKey.updateOne({ _id: apiKey._id }, { $set: { lastUsedAt: at }, $inc: { useCount: 1 } }),
        ApiKeyUsage.create({
          apiKey: apiKey._id,
          at,
          method: req.method,
          endpoint: String(req.baseUrl + req.path).slice(0, 200),
          items: req.partnerItems || 1,
          status: res.statusCode,
          ip: String(req.ip || '').slice(0, 64)
        })
      ]).catch(error => logger.warn('partner_api.usage_log_failed', { message: error.message }));
    });
    return next();
  } catch (error) {
    return next(error);
  }
};

exports.requirePermission = permission => (req, res, next) => (
  req.apiKey?.permissions?.includes(permission)
    ? next()
    : refuse(res, 403, 'PERMISSION_DENIED', `This API key does not have the ${permission} permission`)
);
