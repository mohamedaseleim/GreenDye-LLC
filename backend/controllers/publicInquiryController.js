const crypto = require('crypto');
const { alertAdmins } = require('../services/adminAlerts');
const logger = require('../utils/logger');

const PublicInquiry =
  require('../models/PublicInquiry');

const {
  SMS_CONSENT_TEXT,
  buildPublicInquiryPayload
} = require('../utils/publicInquiryPayload');

const {
  countryFromPhone,
  isRestrictedCountry,
  refuseRestrictedCountry
} = require('../utils/compliance');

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
        // Logged without personal data, so a real person caught by the
        // bot check shows up in the logs.
        logger.warn('public_inquiry.ignored', { reason: 'honeypot' });
        return res.status(201).json({
          success: true,
          message:
            'Your service request has been submitted.'
        });
      }

      validateSubmissionTiming(
        payload.formStartedAt
      );

      // The form has no country field: the country comes from the
      // international phone number. Requests from excluded countries are
      // refused, and only the refusal is counted.
      const phoneCountry = countryFromPhone(payload.phone);
      if (await isRestrictedCountry(phoneCountry)) {
        return refuseRestrictedCountry(res, { form: 'public_inquiry', reason: 'phone_country', country: phoneCountry });
      }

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

      alertAdmins('publicInquiry', { name: payload.fullName, phone: payload.phone });

      return res.status(201).json({
        success: true,
        message:
          'Your service request has been submitted.'
      });
    } catch (error) {
      return next(error);
    }
  };

const ADMIN_STATUSES = Object.freeze([
  'new',
  'in_progress',
  'resolved',
  'spam'
]);

const escapeRegExp = value =>
  String(value || '')
    .replace(
      /[.*+?^${}()|[\]\\]/g,
      '\\$&'
    );

const adminError = message => {
  const error =
    new Error(message);

  error.statusCode = 400;

  return error;
};

const positiveInteger = (
  value,
  fallback,
  maximum
) => {
  if (
    value === undefined
    || value === ''
  ) {
    return fallback;
  }

  const parsed =
    Number.parseInt(
      value,
      10
    );

  if (
    !Number.isSafeInteger(parsed)
    || parsed < 1
  ) {
    throw adminError(
      'Pagination values must be '
      + 'positive integers'
    );
  }

  return Math.min(
    parsed,
    maximum
  );
};

const buildAdminQuery = query => {
  const filters = {};

  if (query.status) {
    if (
      !ADMIN_STATUSES.includes(
        query.status
      )
    ) {
      throw adminError(
        'Invalid inquiry status'
      );
    }

    filters.status =
      query.status;
  }

  if (
    query.smsConsent !== undefined
    && query.smsConsent !== ''
  ) {
    if (
      query.smsConsent !== 'true'
      && query.smsConsent !== 'false'
    ) {
      throw adminError(
        'smsConsent filter must be '
        + 'true or false'
      );
    }

    filters.smsConsent =
      query.smsConsent === 'true';
  }

  if (query.search) {
    const search =
      String(query.search).trim();

    if (search.length > 120) {
      throw adminError(
        'Search value exceeds '
        + 'the allowed limit'
      );
    }

    if (search) {
      const escaped =
        escapeRegExp(search);

      filters.$or = [
        {
          fullName: {
            $regex: escaped,
            $options: 'i'
          }
        },
        {
          phone: {
            $regex: escaped,
            $options: 'i'
          }
        }
      ];
    }
  }

  return filters;
};

const normalizeAdminUpdate = body => {
  if (
    !body
    || typeof body !== 'object'
    || Array.isArray(body)
  ) {
    throw adminError(
      'Request body must be an object'
    );
  }

  const allowedFields = [
    'status',
    'adminNotes'
  ];

  const unsupported =
    Object.keys(body).filter(
      key =>
        !allowedFields.includes(key)
    );

  if (unsupported.length) {
    throw adminError(
      'Unsupported administrative fields: '
      + unsupported.join(', ')
    );
  }

  if (
    !ADMIN_STATUSES.includes(
      body.status
    )
  ) {
    throw adminError(
      'Invalid inquiry status'
    );
  }

  let adminNotes = '';

  if (
    body.adminNotes !== undefined
    && body.adminNotes !== null
  ) {
    if (
      typeof body.adminNotes
      !== 'string'
    ) {
      throw adminError(
        'adminNotes must be a string'
      );
    }

    adminNotes =
      body.adminNotes
        .replace(/[<>]/g, '')
        .replace(/\u0000/g, '')
        .trim();
  }

  if (adminNotes.length > 3000) {
    throw adminError(
      'Administrative notes exceed '
      + 'the allowed limit'
    );
  }

  return {
    status: body.status,
    adminNotes
  };
};

const ADMIN_PROJECTION = [
  'fullName',
  'phone',
  'request',
  'smsConsent',
  'smsConsentAt',
  'smsConsentVersion',
  'smsConsentSource',
  'sourcePage',
  'status',
  'assignedTo',
  'adminNotes',
  'resolvedAt',
  'createdAt',
  'updatedAt'
].join(' ');

exports.listPublicInquiries =
  async (req, res, next) => {
    try {
      const page =
        positiveInteger(
          req.query.page,
          1,
          1000000
        );

      const limit =
        positiveInteger(
          req.query.limit,
          20,
          100
        );

      const filters =
        buildAdminQuery(
          req.query
        );

      const [
        data,
        total
      ] = await Promise.all([
        PublicInquiry
          .find(filters)
          .select(
            ADMIN_PROJECTION
          )
          .sort({
            createdAt: -1
          })
          .skip(
            (page - 1) * limit
          )
          .limit(limit)
          .lean(),

        PublicInquiry
          .countDocuments(
            filters
          )
      ]);

      return res.json({
        success: true,
        data,
        count: data.length,
        total,
        page,
        pages:
          total === 0
            ? 0
            : Math.ceil(
                total / limit
              )
      });
    } catch (error) {
      return next(error);
    }
  };

exports.getPublicInquiry =
  async (req, res, next) => {
    try {
      const inquiry =
        await PublicInquiry
          .findById(
            req.params.id
          )
          .select(
            ADMIN_PROJECTION
          )
          .lean();

      if (!inquiry) {
        return res.status(404).json({
          success: false,
          message:
            'Public inquiry not found'
        });
      }

      return res.json({
        success: true,
        data: inquiry
      });
    } catch (error) {
      return next(error);
    }
  };

exports.updatePublicInquiryStatus =
  async (req, res, next) => {
    try {
      const update =
        normalizeAdminUpdate(
          req.body
        );

      const inquiry =
        await PublicInquiry.findById(
          req.params.id
        );

      if (!inquiry) {
        return res.status(404).json({
          success: false,
          message:
            'Public inquiry not found'
        });
      }

      inquiry.status =
        update.status;

      inquiry.adminNotes =
        update.adminNotes;

      inquiry.assignedTo =
        req.user._id;

      inquiry.resolvedAt =
        update.status === 'resolved'
          ? (
              inquiry.resolvedAt
              || new Date()
            )
          : null;

      await inquiry.save();

      return res.json({
        success: true,
        message:
          'Public inquiry updated successfully',
        data: {
          _id: inquiry._id,
          status: inquiry.status,
          adminNotes:
            inquiry.adminNotes,
          assignedTo:
            inquiry.assignedTo,
          resolvedAt:
            inquiry.resolvedAt,
          updatedAt:
            inquiry.updatedAt
        }
      });
    } catch (error) {
      return next(error);
    }
  };

exports.ADMIN_STATUSES =
  ADMIN_STATUSES;

exports.ADMIN_PROJECTION =
  ADMIN_PROJECTION;

exports.escapeRegExp =
  escapeRegExp;

exports.positiveInteger =
  positiveInteger;

exports.buildAdminQuery =
  buildAdminQuery;

exports.normalizeAdminUpdate =
  normalizeAdminUpdate;

exports.hashValue = hashValue;
exports.validateSubmissionTiming =
  validateSubmissionTiming;
exports.MINIMUM_FORM_TIME_MS =
  MINIMUM_FORM_TIME_MS;
exports.MAXIMUM_FORM_AGE_MS =
  MAXIMUM_FORM_AGE_MS;
