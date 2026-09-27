const express = require('express');
const rateLimit = require('express-rate-limit');

const {
  createPublicInquiry
} = require(
  '../controllers/publicInquiryController'
);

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

module.exports = router;
