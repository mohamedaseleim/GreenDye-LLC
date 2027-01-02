jest.mock('../models/SystemSettings', () => ({ getSettings: jest.fn(), updateSettings: jest.fn() }));
jest.mock('../models/ComplianceReview', () => ({ create: jest.fn(), find: jest.fn(), countDocuments: jest.fn() }));
jest.mock('../models/ComplianceRefusal', () => ({ aggregate: jest.fn() }));
jest.mock('../utils/audit', () => ({ audit: jest.fn() }));
jest.mock('../utils/compliance', () => ({ getRestrictedCountries: jest.fn(async () => ['CU', 'IR', 'SY']) }));
jest.mock('../utils/transaction', () => ({ withTransaction: jest.fn(work => work('session-1')) }));

const SystemSettings = require('../models/SystemSettings');
const ComplianceReview = require('../models/ComplianceReview');
const ComplianceRefusal = require('../models/ComplianceRefusal');
const { audit } = require('../utils/audit');
const controller = require('../controllers/complianceController');

const DAY = 24 * 60 * 60 * 1000;
const response = () => {
  const res = { headers: {} };
  res.status = jest.fn(code => { res.statusCode = code; return res; });
  res.json = jest.fn(body => { res.body = body; return res; });
  res.setHeader = jest.fn((name, value) => { res.headers[name] = value; });
  res.send = jest.fn(body => { res.sent = body; return res; });
  return res;
};
const call = async (handler, { body = {}, query = {} } = {}) => {
  const res = response();
  const next = jest.fn();
  await handler({ body, query, user: { _id: 'admin-1' }, get: () => 'jest', ip: '127.0.0.1' }, res, next);
  if (next.mock.calls.length) throw next.mock.calls[0][0];
  return res;
};

beforeEach(() => jest.clearAllMocks());

describe('reviewStatus', () => {
  const now = new Date('2027-04-15T12:00:00Z');
  it('is due when the list was never reviewed or the review is older than 90 days', () => {
    expect(controller.reviewStatus(null, 24, now)).toMatchObject({ stale: true, daysSinceReview: null, reviewEveryDays: 90 });
    expect(controller.reviewStatus(new Date(now - 91 * DAY), 24, now)).toMatchObject({ stale: true, daysSinceReview: 91 });
    expect(controller.reviewStatus(new Date(now - 90 * DAY), 24, now)).toMatchObject({ stale: false, daysSinceReview: 90, countryCount: 24 });
  });
});

describe('monthsBack', () => {
  it('starts at the first day of the earliest month shown', () => {
    expect(controller.monthsBack(12, new Date('2027-01-02T10:00:00Z'))).toEqual(new Date('2026-02-01T00:00:00Z'));
    expect(controller.monthsBack(1, new Date('2027-01-31T10:00:00Z'))).toEqual(new Date('2027-01-01T00:00:00Z'));
  });
});

describe('recordComplianceReview', () => {
  it('keeps a review that changed nothing, with the current list and the note', async () => {
    ComplianceReview.create.mockImplementation(async docs => docs.map(doc => ({ _id: 'r1', ...doc })));
    SystemSettings.updateSettings.mockResolvedValue({ compliance: { restrictedCountries: ['CU', 'IR', 'SY'] } });
    const res = await call(controller.recordComplianceReview, { body: { note: ' Matched with OFAC ' } });

    expect(res.statusCode).toBe(201);
    const [[review], options] = ComplianceReview.create.mock.calls[0];
    expect(review).toMatchObject({ reviewedBy: 'admin-1', countries: ['CU', 'IR', 'SY'], added: [], removed: [], note: 'Matched with OFAC' });
    // Both writes run in the same transaction.
    expect(options).toEqual({ session: 'session-1' });
    expect(SystemSettings.updateSettings).toHaveBeenCalledWith({ compliance: { reviewedAt: review.reviewedAt } }, 'admin-1', { session: 'session-1' });
    expect(audit).toHaveBeenCalledWith(expect.anything(), 'compliance.review', 'ComplianceReview', 'r1', null, { countries: 3, note: 'Matched with OFAC' });
    expect(res.body.status).toMatchObject({ stale: false, daysSinceReview: 0, countryCount: 3 });
  });

  it('refuses a note that is too long', async () => {
    const res = await call(controller.recordComplianceReview, { body: { note: 'x'.repeat(1001) } });
    expect(res.statusCode).toBe(400);
    expect(ComplianceReview.create).not.toHaveBeenCalled();
  });
});

describe('getComplianceStatus', () => {
  it('reads the last review date from the settings', async () => {
    SystemSettings.getSettings.mockResolvedValue({ compliance: { reviewedAt: new Date(Date.now() - 100 * DAY) } });
    const res = await call(controller.getComplianceStatus);
    expect(res.body.data).toMatchObject({ stale: true, daysSinceReview: 100, countryCount: 3 });
  });
});

describe('listComplianceReviews', () => {
  it('lists newest first, a page at a time', async () => {
    const lean = jest.fn().mockResolvedValue([{ _id: 'r2' }]);
    const populate = jest.fn(() => ({ lean }));
    const limit = jest.fn(() => ({ populate }));
    const skip = jest.fn(() => ({ limit }));
    const sort = jest.fn(() => ({ skip }));
    ComplianceReview.find.mockReturnValue({ sort });
    ComplianceReview.countDocuments.mockResolvedValue(11);

    const res = await call(controller.listComplianceReviews, { query: { page: '2' } });

    expect(sort).toHaveBeenCalledWith({ reviewedAt: -1, _id: -1 });
    expect(skip).toHaveBeenCalledWith(10);
    expect(res.body.pagination).toEqual({ page: 2, limit: 10, total: 11, pages: 2 });
  });
});

describe('refusals', () => {
  const rows = [
    { _id: { month: '2027-01', country: 'SY', form: 'public_inquiry' }, count: 3 },
    { _id: { month: '2026-12', country: 'IR', form: 'network_application' }, count: 1 }
  ];

  it('counts refusals by month, country and form', async () => {
    ComplianceRefusal.aggregate.mockResolvedValue(rows);
    const res = await call(controller.getRefusalSummary, { query: { months: '500' } });

    expect(res.body.months).toBe(120);
    const [match] = ComplianceRefusal.aggregate.mock.calls[0][0];
    expect(match.$match.at.$gte).toEqual(res.body.since);
    expect(res.body.data).toEqual([
      { month: '2027-01', country: 'SY', form: 'public_inquiry', count: 3 },
      { month: '2026-12', country: 'IR', form: 'network_application', count: 1 }
    ]);
    expect(res.body.total).toBe(4);
  });

  it('downloads every month as CSV', async () => {
    ComplianceRefusal.aggregate.mockResolvedValue(rows);
    const res = await call(controller.downloadRefusalsCsv);

    expect(ComplianceRefusal.aggregate.mock.calls[0][0][0]).toEqual({ $match: {} });
    expect(res.sent).toBe('month,country,form,count\n2027-01,SY,public_inquiry,3\n2026-12,IR,network_application,1\n');
    expect(res.headers['Content-Type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['Content-Disposition']).toMatch(/^attachment; filename="compliance-refusals-\d{4}-\d{2}-\d{2}\.csv"$/);
  });
});

describe('ComplianceRefusal model', () => {
  const Model = jest.requireActual('../models/ComplianceRefusal');

  it('keeps nothing that identifies the person, and expires after ten years', () => {
    expect(Object.keys(Model.schema.paths).sort()).toEqual(['_id', 'at', 'country', 'form', 'reason']);
    const ttl = Model.schema.indexes().find(([fields]) => fields.at === 1);
    expect(ttl[1].expireAfterSeconds).toBe(315576000);
  });
});
