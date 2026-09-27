const express = require('express');
const rateLimit = require('express-rate-limit');

const {
  createPublicInquiry,
  listPublicInquiries,
  getPublicInquiry,
  updatePublicInquiryStatus
} = require(
  '../controllers/publicInquiryController'
);

const {
  protect,
  authorize
} = require('../middleware/auth');

const router = express.Router();

const publicInquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message:
      'Too many requests. Please try again later.'
  }
});

router.post(
  '/',
  publicInquiryLimiter,
  createPublicInquiry
);

router.get(
  '/admin',
  protect,
  authorize('admin', 'super_admin'),
  listPublicInquiries
);

router.get(
  '/admin/:id',
  protect,
  authorize('admin', 'super_admin'),
  getPublicInquiry
);

router.put(
  '/admin/:id/status',
  protect,
  authorize('admin', 'super_admin'),
  updatePublicInquiryStatus
);

module.exports = router;
