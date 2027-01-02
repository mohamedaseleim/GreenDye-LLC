jest.mock('../models/Consultant', () => ({
  find: jest.fn(),
  findById: jest.fn(),
  findOneAndUpdate: jest.fn(),
  countDocuments: jest.fn()
}));
jest.mock('../models/User', () => ({ updateOne: jest.fn(), findById: jest.fn() }));
jest.mock('../utils/audit', () => ({ audit: jest.fn() }));
jest.mock('qrcode', () => ({ toDataURL: jest.fn(async () => 'data:image/png;base64,QR') }));
jest.mock('../utils/sanctionsScreening', () => ({
  screeningGate: jest.fn(async () => ({ ok: true, code: 'SCREENING_CLEAR' })),
  sendGate: jest.fn((res, gate) => res.status(409).json({ success: false, code: gate.code, message: gate.message }))
}));

const mongoose = require('mongoose');
const Consultant = require('../models/Consultant');
const User = require('../models/User');
const { audit } = require('../utils/audit');
const controller = require('../controllers/adminConsultantController');
const { screeningGate } = require('../utils/sanctionsScreening');

const id = new mongoose.Types.ObjectId().toString();
const userId = new mongoose.Types.ObjectId();
const adminId = new mongoose.Types.ObjectId();

const response = () => {
  const res = { headersSent: false };
  res.status = jest.fn(code => { res.statusCode = code; return res; });
  res.json = jest.fn(body => { res.body = body; res.headersSent = true; return res; });
  return res;
};
const call = async (handler, { params = { id }, body = {}, query = {} } = {}) => {
  const req = { params, body, query, user: { _id: adminId }, get: () => 'jest', ip: '127.0.0.1' };
  const res = response();
  const next = jest.fn();
  await handler(req, res, next);
  if (next.mock.calls.length) throw next.mock.calls[0][0];
  return res;
};
const stored = status => ({ _id: id, verificationStatus: status, consultantId: 'CO-AB12CD34', user: userId });
const findReturns = doc => Consultant.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(doc) });
// findOneAndUpdate echoes the $set it was given, as the stored document after the update.
const updateEchoes = () => Consultant.findOneAndUpdate.mockImplementation(async (filter, update) => ({
  _id: id, user: userId, consultantId: 'CO-AB12CD34', ...update.$set
}));

beforeEach(() => {
  jest.clearAllMocks();
  process.env.FRONTEND_URL = 'https://consulting.greendye.org';
});

describe('approve', () => {
  it('refuses without a recent sanctions screening and changes nothing', async () => {
    findReturns(stored('under_review'));
    screeningGate.mockResolvedValueOnce({ ok: false, code: 'SCREENING_REQUIRED', message: 'Record a sanctions screening first.' });

    const res = await call(controller.approveConsultant);

    expect(screeningGate).toHaveBeenCalledWith('consultant', id);
    expect(res.statusCode).toBe(409);
    expect(res.body).toMatchObject({ success: false, code: 'SCREENING_REQUIRED' });
    expect(Consultant.findOneAndUpdate).not.toHaveBeenCalled();
    expect(User.updateOne).not.toHaveBeenCalled();
  });

  it('does not check screening for reject or suspend', async () => {
    findReturns(stored('under_review'));
    updateEchoes();
    await call(controller.rejectConsultant, { body: { note: 'Not enough experience' } });
    expect(screeningGate).not.toHaveBeenCalled();
  });

  it('accredits for one year, publishes the page and gives the consultant role', async () => {
    findReturns(stored('under_review'));
    updateEchoes();

    const res = await call(controller.approveConsultant, { body: { note: 'Pilot went well' } });

    expect(res.body.success).toBe(true);
    const [filter, update] = Consultant.findOneAndUpdate.mock.calls[0];
    expect(filter).toEqual({ _id: id, verificationStatus: 'under_review' });
    const set = update.$set;
    expect(set.verificationStatus).toBe('verified');
    expect(set.isPublic).toBe(true);
    expect(set.accreditationNumber).toMatch(/^GDC-\d{4}-[0-9A-F]{6}$/);
    const days = (set.accreditationExpiryDate - set.accreditationIssueDate) / 86400000;
    expect(days).toBeGreaterThanOrEqual(365);
    expect(days).toBeLessThanOrEqual(366);
    expect(set.verificationUrl).toBe('https://consulting.greendye.org/verify/consultant/CO-AB12CD34');
    expect(set.qrCode).toBe('data:image/png;base64,QR');
    expect(update.$push.statusHistory).toMatchObject({ status: 'verified', by: adminId, note: 'Pilot went well' });

    expect(User.updateOne).toHaveBeenCalledWith({ _id: userId }, { $addToSet: { roles: 'consultant' } });
    expect(User.updateOne).toHaveBeenCalledWith(
      { _id: userId, role: { $in: ['individual_client', 'organization_client'] } },
      { $set: { role: 'consultant' } }
    );
    expect(audit).toHaveBeenCalledWith(expect.anything(), 'consultant.approve', 'Consultant', id,
      { verificationStatus: 'under_review' }, expect.objectContaining({ verificationStatus: 'verified' }));
  });

  it('keeps an existing accreditation number', async () => {
    findReturns({ ...stored('suspended'), accreditationNumber: 'GDC-2026-ABCDEF' });
    updateEchoes();
    await call(controller.approveConsultant);
    expect(Consultant.findOneAndUpdate.mock.calls[0][1].$set.accreditationNumber).toBe('GDC-2026-ABCDEF');
  });

  it('refuses an already accredited consultant', async () => {
    findReturns(stored('verified'));
    const res = await call(controller.approveConsultant);
    expect(res.statusCode).toBe(409);
    expect(Consultant.findOneAndUpdate).not.toHaveBeenCalled();
    expect(User.updateOne).not.toHaveBeenCalled();
  });

  it('answers 409 when someone else changed it first', async () => {
    findReturns(stored('under_review'));
    Consultant.findOneAndUpdate.mockResolvedValue(null);
    const res = await call(controller.approveConsultant);
    expect(res.statusCode).toBe(409);
    expect(User.updateOne).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown or malformed id', async () => {
    findReturns(null);
    expect((await call(controller.approveConsultant)).statusCode).toBe(404);
    expect((await call(controller.approveConsultant, { params: { id: 'nope' } })).statusCode).toBe(404);
  });
});

describe('reject', () => {
  it('needs a reason', async () => {
    findReturns(stored('under_review'));
    const res = await call(controller.rejectConsultant, { body: { note: '  ' } });
    expect(res.statusCode).toBe(400);
    expect(Consultant.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('hides the profile and leaves the roles alone', async () => {
    findReturns(stored('under_review'));
    updateEchoes();
    const res = await call(controller.rejectConsultant, { body: { note: 'References did not confirm' } });
    expect(res.body.success).toBe(true);
    const set = Consultant.findOneAndUpdate.mock.calls[0][1].$set;
    expect(set).toMatchObject({ verificationStatus: 'rejected', isPublic: false, reviewNotes: 'References did not confirm' });
    expect(User.updateOne).not.toHaveBeenCalled();
  });

  it('cannot reject an accredited consultant (suspend instead)', async () => {
    findReturns(stored('verified'));
    const res = await call(controller.rejectConsultant, { body: { note: 'x' } });
    expect(res.statusCode).toBe(409);
  });
});

describe('suspend', () => {
  it('suspends and removes the role, falling back to trainer', async () => {
    findReturns(stored('verified'));
    updateEchoes();
    const user = { role: 'consultant', roles: ['trainer'], save: jest.fn() };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(user) });

    const res = await call(controller.suspendConsultant, { body: { note: 'Complaint under review' } });

    expect(res.body.success).toBe(true);
    expect(Consultant.findOneAndUpdate.mock.calls[0][1].$set.verificationStatus).toBe('suspended');
    expect(User.updateOne).toHaveBeenCalledWith({ _id: userId }, { $pull: { roles: 'consultant' } });
    expect(user.role).toBe('trainer');
    expect(user.save).toHaveBeenCalled();
  });

  it('keeps a main role that is not consultant', async () => {
    findReturns(stored('verified'));
    updateEchoes();
    const user = { role: 'admin', roles: [], save: jest.fn() };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(user) });
    await call(controller.suspendConsultant, { body: { note: 'x' } });
    expect(user.role).toBe('admin');
    expect(user.save).not.toHaveBeenCalled();
  });

  it('only suspends accredited consultants', async () => {
    findReturns(stored('under_review'));
    expect((await call(controller.suspendConsultant, { body: { note: 'x' } })).statusCode).toBe(409);
  });
});

describe('list', () => {
  const chain = rows => {
    const q = { select: jest.fn(() => q), populate: jest.fn(() => q), sort: jest.fn(() => q), skip: jest.fn(() => q), limit: jest.fn(async () => rows) };
    return q;
  };

  it('filters by status and searches with the text escaped', async () => {
    Consultant.find.mockReturnValue(chain([{ consultantId: 'CO-1' }]));
    Consultant.countDocuments.mockResolvedValue(1);
    const res = await call(controller.listConsultants, { query: { status: 'under_review', search: 'a.b(' } });
    const filter = Consultant.find.mock.calls[0][0];
    expect(filter.verificationStatus).toBe('under_review');
    expect(filter.$or[0].fullName.source).toBe('a\\.b\\(');
    expect(res.body.pagination).toEqual({ page: 1, limit: 20, total: 1, pages: 1 });
  });

  it('refuses an unknown status', async () => {
    const res = await call(controller.listConsultants, { query: { status: 'anything' } });
    expect(res.statusCode).toBe(400);
  });
});
