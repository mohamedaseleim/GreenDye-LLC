const fs = require('fs');
const path = require('path');

jest.mock('../models/SystemSettings');
jest.mock('../models/ConsultationRequest');
jest.mock('../models/ConsultationService');
jest.mock('../models/PublicInquiry');
jest.mock('../models/ComplianceRefusal', () => ({ create: jest.fn(async () => ({})) }));
jest.mock('../models/ComplianceReview', () => ({ create: jest.fn(async docs => docs.map(doc => ({ _id: 'review-1', ...doc }))) }));
jest.mock('../utils/transaction', () => ({ withTransaction: jest.fn(work => work(undefined)) }));
jest.mock('../utils/audit', () => ({ audit: jest.fn().mockResolvedValue({}) }));

const SystemSettings = require('../models/SystemSettings');
const ConsultationRequest = require('../models/ConsultationRequest');
const PublicInquiry = require('../models/PublicInquiry');
const ComplianceRefusal = require('../models/ComplianceRefusal');
const ComplianceReview = require('../models/ComplianceReview');
const { audit } = require('../utils/audit');
const {
  COUNTRY_CODES,
  DEFAULT_RESTRICTED_COUNTRIES,
  isCountryCode
} = require('../utils/countries');
const {
  countryFromPhone,
  getRestrictedCountries,
  isRestrictedCountry
} = require('../utils/compliance');
const consultationController = require('../controllers/consultationController');
const publicInquiryController = require('../controllers/publicInquiryController');
const settingsController = require('../controllers/systemSettingsController');

const mockResponse = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

const withRestricted = codes => {
  SystemSettings.getSettings.mockResolvedValue({
    _id: 'settings-id',
    compliance: { restrictedCountries: codes }
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  withRestricted([...DEFAULT_RESTRICTED_COUNTRIES]);
});

describe('country list', () => {
  test('frontend and backend use the same country codes', () => {
    const frontend = fs.readFileSync(
      path.join(__dirname, '../../frontend/src/utils/countries.js'),
      'utf8'
    );
    const codes = [...frontend.match(/COUNTRY_CODES = Object\.freeze\(\[([\s\S]*?)\]\)/)[1]
      .matchAll(/'([A-Z]{2})'/g)].map(m => m[1]);
    expect(codes).toEqual([...COUNTRY_CODES]);
  });

  test('codes are unique and every default exclusion is a known code', () => {
    expect(new Set(COUNTRY_CODES).size).toBe(COUNTRY_CODES.length);
    expect(DEFAULT_RESTRICTED_COUNTRIES.every(isCountryCode)).toBe(true);
  });

  test('accepts lower case codes and rejects unknown ones', () => {
    expect(isCountryCode('eg')).toBe(true);
    expect(isCountryCode('ZZ')).toBe(false);
    expect(isCountryCode('')).toBe(false);
    expect(isCountryCode(undefined)).toBe(false);
  });
});

describe('compliance helpers', () => {
  test('finds the country of an international phone number', () => {
    expect(countryFromPhone('+201001234567')).toBe('EG');
    expect(countryFromPhone('+989121234567')).toBe('IR');
    expect(countryFromPhone('+77012345678')).toBe('KZ');
    expect(countryFromPhone('+74951234567')).toBe('RU');
    expect(countryFromPhone('not a number')).toBe('');
  });

  test('uses the saved list, and the default list when none is saved', async () => {
    withRestricted(['IR']);
    expect(await isRestrictedCountry('ir')).toBe(true);
    expect(await isRestrictedCountry('SY')).toBe(false);

    SystemSettings.getSettings.mockResolvedValue({});
    expect(await getRestrictedCountries()).toEqual([...DEFAULT_RESTRICTED_COUNTRIES]);
    expect(await isRestrictedCountry('')).toBe(false);
  });
});

describe('consultation request', () => {
  const body = { clientType: 'company', title: 'Quality system', challenge: 'We need ISO 9001.' };
  const req = extra => ({ body: { ...body, ...extra }, user: { _id: 'user-1' } });

  test('requires a valid country code', async () => {
    const res = mockResponse();
    await consultationController.submitRequest(req({ country: 'Egypt' }), res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(400);
    expect(ConsultationRequest.create).not.toHaveBeenCalled();
  });

  test('refuses an excluded country, storing only the count of the refusal', async () => {
    const res = mockResponse();
    await consultationController.submitRequest(req({ country: 'sy' }), res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json.mock.calls[0][0].code).toBe('RESTRICTED_COUNTRY');
    expect(ConsultationRequest.create).not.toHaveBeenCalled();
    expect(ComplianceRefusal.create).toHaveBeenCalledWith({ form: 'consultation_request', reason: 'country', country: 'SY' });
  });

  test('answers at once, without waiting for the refusal to be counted', async () => {
    ComplianceRefusal.create.mockReturnValueOnce(new Promise(() => {}));
    const res = mockResponse();
    await consultationController.submitRequest(req({ country: 'CU' }), res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(403);
  });

  test('still refuses when the refusal cannot be counted', async () => {
    ComplianceRefusal.create.mockRejectedValueOnce(new Error('database down'));
    const res = mockResponse();
    await consultationController.submitRequest(req({ country: 'IR' }), res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(403);
  });

  test('stores the request with the country code in upper case', async () => {
    ConsultationRequest.create.mockResolvedValue({ requestNumber: 'CR-1' });
    const res = mockResponse();
    await consultationController.submitRequest(req({ country: 'eg' }), res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(201);
    expect(ConsultationRequest.create.mock.calls[0][0].country).toBe('EG');
  });
});

describe('public inquiry', () => {
  const inquiry = phone => ({
    body: {
      fullName: 'Global Customer',
      phone,
      request: 'Please contact me about a consulting service request.',
      smsConsent: false,
      companyWebsite: '',
      formStartedAt: Date.now() - 5000
    },
    ip: '203.0.113.10',
    get: () => 'unit-test-agent'
  });

  test('refuses a phone number from an excluded country', async () => {
    const res = mockResponse();
    const next = jest.fn();
    await publicInquiryController.createPublicInquiry(inquiry('+963 944 123 456'), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(PublicInquiry.create).not.toHaveBeenCalled();
    // Only the count: no name, phone number or message.
    expect(ComplianceRefusal.create).toHaveBeenCalledWith({ form: 'public_inquiry', reason: 'phone_country', country: 'SY' });
  });

  test('accepts a phone number from another country', async () => {
    PublicInquiry.create.mockResolvedValue({});
    const res = mockResponse();
    const next = jest.fn();
    await publicInquiryController.createPublicInquiry(inquiry('+20 100 123 4567'), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(201);
    expect(PublicInquiry.create).toHaveBeenCalledTimes(1);
  });
});

describe('compliance settings', () => {
  const run = async body => {
    const res = mockResponse();
    const next = jest.fn();
    await settingsController.updateComplianceSettings(
      { body, user: { _id: 'admin-1' }, get: () => '', ip: '127.0.0.1' },
      res,
      next
    );
    return { res, next };
  };

  test('rejects a missing list and unknown codes', async () => {
    let result = await run({});
    expect(result.next.mock.calls[0][0].message).toMatch(/must be an array/);

    result = await run({ restrictedCountries: ['IR', 'ZZ'] });
    expect(result.next.mock.calls[0][0].message).toMatch(/ZZ/);
    expect(SystemSettings.updateSettings).not.toHaveBeenCalled();
  });

  test('saves sorted unique codes and records the change', async () => {
    SystemSettings.updateSettings.mockResolvedValue({
      _id: 'settings-id',
      compliance: { restrictedCountries: ['IR', 'SY'] }
    });
    const { res } = await run({ restrictedCountries: ['sy', 'IR', 'SY'] });
    const update = SystemSettings.updateSettings.mock.calls[0][0];
    expect(update.compliance.restrictedCountries).toEqual(['IR', 'SY']);
    expect(update.compliance.reviewedAt).toBeInstanceOf(Date);
    expect(audit).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(200);
  });

  test('keeps each save as a review with what was added and removed', async () => {
    withRestricted(['IR', 'SY', 'IL']);
    SystemSettings.updateSettings.mockResolvedValue({ _id: 'settings-id', compliance: { restrictedCountries: ['CU', 'IR', 'SY'] } });
    const { res } = await run({ restrictedCountries: ['IR', 'SY', 'CU'], note: ' Checked against OFAC and State ' });
    const [review] = ComplianceReview.create.mock.calls[0][0];
    expect(review).toMatchObject({
      reviewedBy: 'admin-1',
      countries: ['CU', 'IR', 'SY'],
      added: ['CU'],
      removed: ['IL'],
      note: 'Checked against OFAC and State'
    });
    expect(review.reviewedAt).toEqual(SystemSettings.updateSettings.mock.calls[0][0].compliance.reviewedAt);
    expect(res.json.mock.calls[0][0].review).toMatchObject({ _id: 'review-1' });
  });
});
