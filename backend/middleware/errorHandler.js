const logger = require('../utils/logger');
const { message: localizedMessage, localize } = require('../utils/messages');
// What a duplicate value means, by field, instead of a bare "duplicate".
const DUPLICATE_MESSAGES = {
  credentialReference: 'A certificate with this credential reference already exists',
  certificateId: 'A certificate with this ID already exists',
  email: 'An account with this email already exists',
  slug: 'This address (slug) is already used'
};
module.exports = (err, req, res, _next) => {
  let status = err.statusCode || 500;
  let message = err.message || 'Server Error';
  if (err.name === 'CastError') { status = 404; message = 'Resource not found'; }
  if (err.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyValue || err.keyPattern || {})[0];
    message = DUPLICATE_MESSAGES[field] || (field ? `This ${field} is already used` : 'Duplicate field value');
  }
  if (err.name === 'ValidationError') { status = 400; message = Object.values(err.errors).map(value => value.message).join(', '); }
  if (err.name === 'JsonWebTokenError') { status = 401; message = 'Invalid token'; }
  if (err.name === 'TokenExpiredError') { status = 401; message = 'Token expired'; }
  logger.error('request.failed', { requestId: req.id, method: req.method, path: req.originalUrl, status, message, stack: process.env.NODE_ENV === 'production' ? undefined : err.stack });
  res.status(status).json({ success: false, message: status >= 500 && process.env.NODE_ENV === 'production' ? localizedMessage(req.language,'internal') : localize(req.language,message), requestId: req.id });
};
