const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { partnerAuth, requirePermission } = require('../middleware/partnerAuth');
const partner = require('../controllers/partnerApiController');

// Per key (after the key is checked): 600 calls every 15 minutes.
const perKey = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: req => String(req.apiKey?._id || 'unknown'),
  message: { success: false, code: 'RATE_LIMITED', message: 'Too many requests for this API key; try again later' }
});
// Per address, before the key is checked, so guessing keys is slow.
const perAddress = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, code: 'RATE_LIMITED', message: 'Too many requests; try again later' }
});

router.use(perAddress, partnerAuth, perKey);
router.get('/me', partner.me);
router.get('/certificates/:certificateId', requirePermission('certificates:verify'), partner.certificate);
router.post('/certificates/verify', requirePermission('certificates:verify'), partner.certificates);
router.get('/consultants/:consultantId', requirePermission('experts:verify'), partner.consultant);
router.get('/trainers/:trainerId', requirePermission('experts:verify'), partner.trainer);

module.exports = router;
