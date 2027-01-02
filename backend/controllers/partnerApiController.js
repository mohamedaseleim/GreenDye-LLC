// The partner verification API: read-only answers about certificates and
// the network's experts (consultants and trainers), the same as the public
// verification pages give, for partners who check them from their systems.
const { lookupCertificate, lookupConsultant, lookupTrainer } = require('./verifyController');

const MAX_BATCH = 50;

const reply = lookup => param => async (req, res, next) => {
  try {
    const { statusCode, body } = await lookup(req.params[param]);
    res.status(statusCode).json(body);
  } catch (error) {
    next(error);
  }
};

exports.me = (req, res) => res.json({
  success: true,
  data: {
    name: req.apiKey.name,
    permissions: req.apiKey.permissions,
    expiresAt: req.apiKey.expiresAt
  }
});

exports.certificate = reply(lookupCertificate)('certificateId');
exports.consultant = reply(lookupConsultant)('consultantId');
exports.trainer = reply(lookupTrainer)('trainerId');

// POST { "certificateIds": ["CERT-...", ...] } (up to 50): one answer per
// identifier, in the same order.
exports.certificates = async (req, res, next) => {
  try {
    const ids = req.body?.certificateIds;
    if (!Array.isArray(ids) || ids.length === 0 || ids.some(id => typeof id !== 'string' || !id.trim() || id.length > 100)) {
      return res.status(400).json({ success: false, code: 'INVALID_REQUEST', message: 'certificateIds must be a list of certificate identifiers' });
    }
    if (ids.length > MAX_BATCH) {
      return res.status(400).json({ success: false, code: 'TOO_MANY', message: `Send at most ${MAX_BATCH} identifiers per request` });
    }
    req.partnerItems = ids.length;
    const results = [];
    for (const id of ids) {
      const { body } = await lookupCertificate(id.trim());
      results.push({ certificateId: id.trim(), ...body });
    }
    res.json({ success: true, count: results.length, results });
  } catch (error) {
    next(error);
  }
};

exports.MAX_BATCH = MAX_BATCH;
