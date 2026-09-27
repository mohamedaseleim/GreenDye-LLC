const crypto = require('crypto');

const PublicInquiry =
  require('../models/PublicInquiry');

const {
  SMS_CONSENT_TEXT,
  buildPublicInquiryPayload
} = require('../utils/publicInquiryPayload');

const MINIMUM_FORM_TIME_MS = 1500;
const MAXIMUM_FORM_AGE_MS =
  24 * 60 * 60 * 1000;

const hashValue = value =>
  crypto
    .createHash('sha256')
    .update(String(value || ''))
    .digest('hex');

const validateSubmissionTiming = (
  formStartedAt,
  now = Date.now()
) => {
  if (formStartedAt === null) {
    return;
  }

  const elapsed =
    now - formStartedAt;

  if (
    elapsed < MINIMUM_FORM_TIME_MS
    || elapsed > MAXIMUM_FORM_AGE_MS
  ) {
    const error = new Error(
      'Unable to submit this request'
    );

    error.statusCode = 400;
    throw error;
  }
};

exports.createPublicInquiry =
  async (req, res, next) => {
    try {
      const payload =
        buildPublicInquiryPayload(
          req.body
        );

      if (payload.companyWebsite) {
        return res.status(201).json({
          success: true,
          message:
            'Your service request has been submitted.'
        });
      }

      validateSubmissionTiming(
        payload.formStartedAt
      );

      await PublicInquiry.create({
        fullName: payload.fullName,
        phone: payload.phone,
        request: payload.request,
        smsConsent: payload.smsConsent,
        smsConsentAt:
          payload.smsConsentAt,
        smsConsentVersion:
          payload.consentTextVersion,
        smsConsentSource:
          payload.smsConsentSource,
        smsConsentTextHash:
          hashValue(SMS_CONSENT_TEXT),
        sourcePage:
          payload.sourcePage,
        status: 'new',
        ipHash: hashValue(req.ip),
        userAgentHash:
          hashValue(
            req.get('user-agent') || ''
          )
      });

      return res.status(201).json({
        success: true,
        message:
          'Your service request has been submitted.'
      });
    } catch (error) {
      return next(error);
    }
  };

exports.hashValue = hashValue;
exports.validateSubmissionTiming =
  validateSubmissionTiming;
exports.MINIMUM_FORM_TIME_MS =
  MINIMUM_FORM_TIME_MS;
exports.MAXIMUM_FORM_AGE_MS =
  MAXIMUM_FORM_AGE_MS;
