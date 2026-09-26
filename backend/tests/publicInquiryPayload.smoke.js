const assert = require('assert');

const {
  ALLOWED_FIELDS,
  CONSENT_TEXT_VERSION,
  SOURCE_PAGE,
  SMS_CONSENT_SOURCE,
  buildPublicInquiryPayload,
  normalizeInternationalPhone
} = require('../utils/publicInquiryPayload');

const NOW =
  new Date('2026-09-26T18:00:00.000Z');

const valid = {
  fullName: 'Global Inquiry User',
  phone: '+20 100 123 4567',
  request:
    'Please provide information about '
    + 'your international consulting services.',
  smsConsent: false,
  companyWebsite: '',
  formStartedAt: 1790445595000
};

const withoutSms =
  buildPublicInquiryPayload(
    valid,
    {
      now: NOW
    }
  );

assert.strictEqual(
  withoutSms.fullName,
  'Global Inquiry User'
);

assert.strictEqual(
  withoutSms.phone,
  '+201001234567'
);

assert.strictEqual(
  withoutSms.smsConsent,
  false
);

assert.strictEqual(
  withoutSms.smsConsentAt,
  null
);

assert.strictEqual(
  withoutSms.smsConsentSource,
  null
);

assert.strictEqual(
  withoutSms.sourcePage,
  '/alerts'
);

assert.strictEqual(
  withoutSms.consentTextVersion,
  '2026-09-26'
);

const withSms =
  buildPublicInquiryPayload(
    {
      ...valid,
      phone: '+44 7911 123456',
      smsConsent: true
    },
    {
      now: NOW
    }
  );

assert.strictEqual(
  withSms.phone,
  '+447911123456'
);

assert.strictEqual(
  withSms.smsConsent,
  true
);

assert.deepStrictEqual(
  withSms.smsConsentAt,
  NOW
);

assert.strictEqual(
  withSms.smsConsentSource,
  'https://consulting.greendye.org/alerts'
);

const internationalNumbers = {
  '+1 (202) 555-0123': '+12025550123',
  '+20 100 123 4567': '+201001234567',
  '+44 7911 123456': '+447911123456',
  '+33 6 12 34 56 78': '+33612345678',
  '+971 50 123 4567': '+971501234567',
  '+91 98765 43210': '+919876543210'
};

for (
  const [input, expected]
  of Object.entries(
    internationalNumbers
  )
) {
  assert.strictEqual(
    normalizeInternationalPhone(input),
    expected
  );
}

const invalidPhones = [
  '2025550123',
  '0020123456789',
  '+0123456789',
  '+1234567',
  '+1234567890123456',
  '+20 phone number',
  12025550123,
  null
];

for (const phone of invalidPhones) {
  assert.throws(
    () =>
      buildPublicInquiryPayload({
        ...valid,
        phone
      }),
    /phone/
  );
}

assert.throws(
  () =>
    buildPublicInquiryPayload({
      ...valid,
      smsConsent: 'true'
    }),
  /smsConsent must be a boolean/
);

assert.throws(
  () => {
    const payload = {
      ...valid
    };

    delete payload.formStartedAt;

    buildPublicInquiryPayload(payload);
  },
  /formStartedAt is required/
);

assert.throws(
  () =>
    buildPublicInquiryPayload({
      ...valid,
      sourcePage: '/fake-page'
    }),
  /Protected fields cannot be supplied/
);

assert.throws(
  () =>
    buildPublicInquiryPayload({
      ...valid,
      consentTextVersion: 'old'
    }),
  /Protected fields cannot be supplied/
);

assert.throws(
  () =>
    buildPublicInquiryPayload({
      ...valid,
      smsConsentAt: new Date()
    }),
  /Protected fields cannot be supplied/
);

assert.throws(
  () =>
    buildPublicInquiryPayload({
      ...valid,
      country: 'US'
    }),
  /Protected fields cannot be supplied/
);

assert.throws(
  () =>
    buildPublicInquiryPayload({
      ...valid,
      unexpected: true
    }),
  /Unsupported fields in payload/
);

assert.throws(
  () =>
    buildPublicInquiryPayload({
      ...valid,
      fullName: 'A'
    }),
  /fullName is shorter than allowed/
);

assert.throws(
  () =>
    buildPublicInquiryPayload({
      ...valid,
      request: 'Too short'
    }),
  /request is shorter than allowed/
);

assert.strictEqual(
  ALLOWED_FIELDS.includes('country'),
  false
);

assert.strictEqual(
  SOURCE_PAGE,
  '/alerts'
);

assert.strictEqual(
  CONSENT_TEXT_VERSION,
  '2026-09-26'
);

assert.strictEqual(
  SMS_CONSENT_SOURCE,
  'https://consulting.greendye.org/alerts'
);

console.log(
  'SUCCESS: Global public inquiry payload '
  + 'smoke test passed.'
);

console.log(
  'Accepted international examples:',
  Object.values(
    internationalNumbers
  ).join(', ')
);

console.log(
  'Optional SMS consent:',
  withoutSms.smsConsent
);

console.log(
  'Source page:',
  withoutSms.sourcePage
);
