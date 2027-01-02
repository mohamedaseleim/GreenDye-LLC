const assert = require('assert');

const PublicInquiry =
  require('../models/PublicInquiry');

const SystemSettings =
  require('../models/SystemSettings');

const {
  DEFAULT_RESTRICTED_COUNTRIES
} = require('../utils/countries');

// No database here: refusals are not counted, and the settings come
// from the default country list.
require('../models/ComplianceRefusal').create = async () => ({});

SystemSettings.getSettings =
  async () => ({
    compliance: {
      restrictedCountries: [
        ...DEFAULT_RESTRICTED_COUNTRIES
      ]
    }
  });

const controller =
  require(
    '../controllers/publicInquiryController'
  );

const NOW = Date.now();

const validBody = {
  fullName: 'Global Customer',
  phone: '+20 100 123 4567',
  request:
    'Please contact me about an international '
    + 'consulting service request.',
  smsConsent: false,
  companyWebsite: '',
  formStartedAt: NOW - 5000
};

const invoke = async body => {
  const response = {
    statusCode: 200,
    body: null,

    status(code) {
      this.statusCode = code;
      return this;
    },

    json(value) {
      this.body = value;
      return this;
    }
  };

  let error;

  await controller.createPublicInquiry(
    {
      body,
      ip: '203.0.113.10',
      get(name) {
        if (
          String(name).toLowerCase()
          === 'user-agent'
        ) {
          return 'functional-test-agent';
        }

        return undefined;
      }
    },
    response,
    value => {
      error = value;
    }
  );

  return {
    response,
    error
  };
};

(async () => {
  let created;

  PublicInquiry.create =
    async value => {
      created = value;

      return {
        _id:
          '000000000000000000000101'
      };
    };

  let result =
    await invoke(validBody);

  if (result.error) {
    throw result.error;
  }

  assert.strictEqual(
    result.response.statusCode,
    201
  );

  assert.deepStrictEqual(
    result.response.body,
    {
      success: true,
      message:
        'Your service request has been submitted.'
    }
  );

  assert.strictEqual(
    created.phone,
    '+201001234567'
  );

  assert.strictEqual(
    created.smsConsent,
    false
  );

  assert.strictEqual(
    created.smsConsentAt,
    null
  );

  assert.strictEqual(
    created.smsConsentSource,
    null
  );

  assert.strictEqual(
    created.sourcePage,
    '/alerts'
  );

  assert.strictEqual(
    created.status,
    'new'
  );

  assert.strictEqual(
    created.ipHash.length,
    64
  );

  assert.strictEqual(
    created.userAgentHash.length,
    64
  );

  assert.strictEqual(
    created.smsConsentTextHash.length,
    64
  );

  assert.strictEqual(
    'id' in result.response.body,
    false
  );

  assert.strictEqual(
    'data' in result.response.body,
    false
  );

  created = null;

  result = await invoke({
    ...validBody,
    phone: '+44 7911 123456',
    smsConsent: true
  });

  if (result.error) {
    throw result.error;
  }

  assert.strictEqual(
    created.phone,
    '+447911123456'
  );

  assert.strictEqual(
    created.smsConsent,
    true
  );

  assert.ok(
    created.smsConsentAt
    instanceof Date
  );

  assert.strictEqual(
    created.smsConsentSource,
    'https://consulting.greendye.org/alerts'
  );

  created = null;
  result = await invoke({
    ...validBody,
    companyWebsite:
      'https://spam.example'
  });

  if (result.error) {
    throw result.error;
  }

  assert.strictEqual(
    result.response.statusCode,
    201
  );

  assert.strictEqual(
    created,
    null
  );

  // A number from an excluded country (Iran, +98) is refused and not stored.
  created = null;
  result = await invoke({
    ...validBody,
    phone: '+98 912 123 4567'
  });

  if (result.error) {
    throw result.error;
  }

  assert.strictEqual(
    result.response.statusCode,
    403
  );

  assert.strictEqual(
    result.response.body.code,
    'RESTRICTED_COUNTRY'
  );

  assert.strictEqual(
    created,
    null
  );

  result = await invoke({
    ...validBody,
    formStartedAt: Date.now()
  });

  assert.ok(result.error);

  assert.strictEqual(
    result.error.statusCode,
    400
  );

  result = await invoke({
    ...validBody,
    sourcePage: '/fake'
  });

  assert.ok(result.error);

  assert.match(
    result.error.message,
    /Protected fields/
  );

  assert.strictEqual(
    controller.hashValue('test').length,
    64
  );

  assert.throws(
    () =>
      controller.validateSubmissionTiming(
        Date.now()
      ),
    /Unable to submit/
  );

  console.log(
    'SUCCESS: Public inquiry controller '
    + 'functional test passed.'
  );

  console.log(
    'PUBLIC RESPONSE: '
    + 'No identifier or personal data returned.'
  );

  console.log(
    'SMS CONSENT: Optional and '
    + 'server-recorded.'
  );
})().catch(error => {
  console.error(
    'FAILED:',
    error.stack || error.message
  );

  process.exit(1);
});
