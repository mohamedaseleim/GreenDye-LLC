jest.mock('../utils/sanctionsScreening', () => ({
  screeningGate: jest.fn(),
  sendGate: jest.fn((res, gate) => res.status(409).json({ success: false, code: gate.code, message: gate.message }))
}));

const mongoose = require('mongoose');
const { screeningGate } = require('../utils/sanctionsScreening');
const ConsultationRequest = require('../models/ConsultationRequest');
const controller = require('../controllers/consultingOperationsController');

const clientId = new mongoose.Types.ObjectId();
const managerId = new mongoose.Types.ObjectId();
const STOP = new Error('reached the signing transaction');

const response = () => {
  const res = {};
  res.status = jest.fn(code => { res.statusCode = code; return res; });
  res.json = jest.fn(body => { res.body = body; return res; });
  return res;
};
const requestId = new mongoose.Types.ObjectId();
const sign = async (user, project = {}) => {
  const req = {
    params: { contractId: new mongoose.Types.ObjectId().toString() },
    project: { _id: new mongoose.Types.ObjectId(), client: clientId, projectManager: managerId, ...project },
    user,
    ip: '127.0.0.1',
    get: () => 'jest'
  };
  const res = response();
  const next = jest.fn();
  let thrown = null;
  try {
    await controller.signContract(req, res, next);
  } catch (error) {
    thrown = error;
  }
  return { res, next, reached: thrown === STOP || next.mock.calls.some(([error]) => error === STOP) };
};

beforeEach(() => {
  jest.clearAllMocks();
  // The signature itself needs a database; stopping there shows the check let it through.
  jest.spyOn(mongoose, 'startSession').mockRejectedValue(STOP);
});
afterEach(() => jest.restoreAllMocks());

describe('company signature on a contract', () => {
  it('is refused without a recent screening of the client', async () => {
    screeningGate.mockResolvedValue({ ok: false, code: 'SCREENING_EXPIRED', message: 'Screen again first.' });
    const { res } = await sign({ _id: new mongoose.Types.ObjectId(), role: 'admin', roles: ['admin'] });
    expect(screeningGate).toHaveBeenCalledWith('client', clientId, { entityName: undefined });
    expect(res.statusCode).toBe(409);
    expect(res.body.code).toBe('SCREENING_EXPIRED');
    expect(mongoose.startSession).not.toHaveBeenCalled();
  });

  it('goes ahead for the project manager when the client was screened', async () => {
    screeningGate.mockResolvedValue({ ok: true, code: 'SCREENING_CLEAR' });
    const { reached } = await sign({ _id: managerId, role: 'project_manager', roles: ['project_manager'] });
    expect(screeningGate).toHaveBeenCalledWith('client', clientId, { entityName: undefined });
    expect(reached).toBe(true);
  });

  it('asks for the organization named on the consultation request to be screened', async () => {
    const lean = jest.fn().mockResolvedValue({ organizationName: 'Acme Agro' });
    jest.spyOn(ConsultationRequest, 'findById').mockReturnValue({ select: () => ({ lean }) });
    screeningGate.mockResolvedValue({ ok: false, code: 'SCREENING_REQUIRED', message: 'Record a sanctions screening of the organization "Acme Agro" first.' });

    const { res } = await sign({ _id: new mongoose.Types.ObjectId(), role: 'admin', roles: ['admin'] }, { consultationRequest: requestId });

    expect(ConsultationRequest.findById).toHaveBeenCalledWith(requestId);
    expect(screeningGate).toHaveBeenCalledWith('client', clientId, { entityName: 'Acme Agro' });
    expect(res.statusCode).toBe(409);
    expect(res.body.message).toMatch(/Acme Agro/);
  });

  it('does not check screening when the client signs', async () => {
    const { reached } = await sign({ _id: clientId, role: 'organization_client', roles: ['organization_client'] });
    expect(screeningGate).not.toHaveBeenCalled();
    expect(reached).toBe(true);
  });

  it('leaves the refusal of other users to the signing rules', async () => {
    const { reached } = await sign({ _id: new mongoose.Types.ObjectId(), role: 'trainer', roles: ['trainer'] });
    expect(screeningGate).not.toHaveBeenCalled();
    expect(reached).toBe(true);
  });
});
