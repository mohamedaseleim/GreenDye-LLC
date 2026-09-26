const ALLOWED_FIELDS = Object.freeze([
  'fullName',
  'phone',
  'request',
  'smsConsent',
  'companyWebsite',
  'formStartedAt'
]);

const PROTECTED_FIELDS = Object.freeze([
  'country',
  'sourcePage',
  'consentTextVersion',
  'smsConsentAt',
  'smsConsentSource',
  'smsConsentTextHash',
  'status',
  'assignedTo',
  'adminNotes',
  'ipAddress',
  'ipHash',
  'userAgent',
  'userAgentHash'
]);

const CONSENT_TEXT_VERSION = '2026-09-26';

const SOURCE_PAGE = '/alerts';

const SMS_CONSENT_SOURCE =
  'https://consulting.greendye.org/alerts';

const SMS_CONSENT_TEXT = [
  'I agree to receive recurring SMS text messages ',
  'from GreenDye for Training & Consultancy LLC ',
  'regarding my service requests and service updates. ',
  'Message frequency varies. Message and data rates ',
  'may apply. Consent is not a condition of purchase ',
  'or receiving services. Reply STOP to opt out and ',
  'HELP for help. My mobile number and SMS consent ',
  'information will not be shared with third parties ',
  'or affiliates for their own marketing or ',
  'promotional purposes.'
].join('');

const payloadError = message => {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
};

const isPlainObject = value =>
  value !== null
  && typeof value === 'object'
  && !Array.isArray(value);

const normalizeText = (
  value,
  field,
  options = {}
) => {
  const {
    required = false,
    minLength = 0,
    maxLength = 5000
  } = options;

  if (
    value === undefined
    || value === null
  ) {
    if (required) {
      throw payloadError(
        `${field} is required`
      );
    }

    return '';
  }

  if (typeof value !== 'string') {
    throw payloadError(
      `${field} must be a string`
    );
  }

  const normalized = value
    .replace(/[<>]/g, '')
    .replace(/\u0000/g, '')
    .trim();

  if (
    required
    && !normalized
  ) {
    throw payloadError(
      `${field} is required`
    );
  }

  if (
    normalized
    && normalized.length < minLength
  ) {
    throw payloadError(
      `${field} is shorter than allowed`
    );
  }

  if (normalized.length > maxLength) {
    throw payloadError(
      `${field} exceeds the allowed limit`
    );
  }

  return normalized;
};

const normalizeInternationalPhone = value => {
  const raw = normalizeText(
    value,
    'phone',
    {
      required: true,
      minLength: 8,
      maxLength: 40
    }
  );

  if (!raw.startsWith('+')) {
    throw payloadError(
      'phone must include an international '
      + 'country code beginning with +'
    );
  }

  if (
    !/^\+[0-9\s().-]+$/.test(raw)
  ) {
    throw payloadError(
      'phone contains unsupported characters'
    );
  }

  const normalized =
    '+'
    + raw
      .slice(1)
      .replace(/\D/g, '');

  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    throw payloadError(
      'phone must be a valid international '
      + 'number in E.164 format'
    );
  }

  return normalized;
};

const normalizeSmsConsent = value => {
  if (value === undefined) {
    return false;
  }

  if (typeof value !== 'boolean') {
    throw payloadError(
      'smsConsent must be a boolean'
    );
  }

  return value;
};

const normalizeFormStartedAt = value => {
  if (value === undefined) {
    throw payloadError(
      'formStartedAt is required'
    );
  }

  if (
    typeof value !== 'number'
    || !Number.isSafeInteger(value)
    || value <= 0
  ) {
    throw payloadError(
      'formStartedAt must be a valid timestamp'
    );
  }

  return value;
};

const buildPublicInquiryPayload = (
  body,
  options = {}
) => {
  if (!isPlainObject(body)) {
    throw payloadError(
      'Request body must be an object'
    );
  }

  const suppliedProtected =
    Object.keys(body).filter(
      key => PROTECTED_FIELDS.includes(key)
    );

  if (suppliedProtected.length) {
    throw payloadError(
      'Protected fields cannot be supplied: '
      + suppliedProtected.join(', ')
    );
  }

  const unsupported =
    Object.keys(body).filter(
      key => !ALLOWED_FIELDS.includes(key)
    );

  if (unsupported.length) {
    throw payloadError(
      'Unsupported fields in payload: '
      + unsupported.join(', ')
    );
  }

  const companyWebsite = normalizeText(
    body.companyWebsite,
    'companyWebsite',
    {
      maxLength: 200
    }
  );

  const smsConsent =
    normalizeSmsConsent(
      body.smsConsent
    );

  const now =
    options.now instanceof Date
      ? options.now
      : new Date();

  if (
    Number.isNaN(
      now.getTime()
    )
  ) {
    throw payloadError(
      'Server timestamp is invalid'
    );
  }

  return {
    fullName: normalizeText(
      body.fullName,
      'fullName',
      {
        required: true,
        minLength: 2,
        maxLength: 120
      }
    ),

    phone:
      normalizeInternationalPhone(
        body.phone
      ),

    request: normalizeText(
      body.request,
      'request',
      {
        required: true,
        minLength: 10,
        maxLength: 5000
      }
    ),

    smsConsent,

    companyWebsite,

    formStartedAt:
      normalizeFormStartedAt(
        body.formStartedAt
      ),

    sourcePage: SOURCE_PAGE,

    consentTextVersion:
      CONSENT_TEXT_VERSION,

    smsConsentAt:
      smsConsent
        ? new Date(now)
        : null,

    smsConsentSource:
      smsConsent
        ? SMS_CONSENT_SOURCE
        : null
  };
};

module.exports = {
  ALLOWED_FIELDS,
  PROTECTED_FIELDS,
  CONSENT_TEXT_VERSION,
  SOURCE_PAGE,
  SMS_CONSENT_SOURCE,
  SMS_CONSENT_TEXT,
  buildPublicInquiryPayload,
  isPlainObject,
  normalizeFormStartedAt,
  normalizeInternationalPhone,
  normalizeSmsConsent,
  normalizeText,
  payloadError
};
