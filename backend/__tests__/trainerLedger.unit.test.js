jest.mock('../models/Trainer');
jest.mock('../models/TrainerPayout');
jest.mock('../models/TrainerEarning');
jest.mock('../utils/audit', () => ({ audit: jest.fn().mockResolvedValue({}) }));
jest.mock('../utils/trainerLedger', () => ({
  ...jest.requireActual('../utils/trainerLedger'),
  // No database in unit tests: run the work without a session.
  withTransaction: work => work(undefined)
}));

const Trainer = require('../models/Trainer');
const TrainerPayout = require('../models/TrainerPayout');
const TrainerEarning = require('../models/TrainerEarning');
const { audit } = require('../utils/audit');
const {
  splitEarning,
  isPositiveAmount,
  roundMoney,
  canChangePayoutStatus
} = require('../utils/trainerLedger');
const controller = require('../controllers/adminTrainerController');

const mockResponse = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

const request = (body, params = { id: 'trainer-1' }) => ({
  body,
  params,
  user: { _id: 'admin-1' },
  get: () => '',
  ip: '127.0.0.1'
});

const query = value => ({ select: () => ({ session: () => Promise.resolve(value) }) });

beforeEach(() => jest.clearAllMocks());

describe('ledger helpers', () => {
  test('the company keeps the commission and the trainer gets the rest', () => {
    expect(splitEarning(1000, 20)).toEqual({ grossAmount: 1000, commissionAmount: 200, trainerAmount: 800 });
    expect(splitEarning(99.99, 15)).toEqual({ grossAmount: 99.99, commissionAmount: 15, trainerAmount: 84.99 });
    expect(splitEarning(50, 0).trainerAmount).toBe(50);
    expect(splitEarning(50, 100).trainerAmount).toBe(0);
  });

  test('amounts must be positive and are rounded to cents', () => {
    expect(isPositiveAmount(10)).toBe(true);
    expect(isPositiveAmount('10.5')).toBe(true);
    expect(isPositiveAmount(0)).toBe(false);
    expect(isPositiveAmount(0.001)).toBe(false);
    expect(isPositiveAmount(-1)).toBe(false);
    expect(isPositiveAmount('abc')).toBe(false);
    expect(roundMoney(10.005)).toBe(10.01);
  });

  test('completed, failed and cancelled payouts are final', () => {
    expect(canChangePayoutStatus('pending', 'processing')).toBe(true);
    expect(canChangePayoutStatus('processing', 'completed')).toBe(true);
    expect(canChangePayoutStatus('completed', 'cancelled')).toBe(false);
    expect(canChangePayoutStatus('failed', 'pending')).toBe(false);
    expect(canChangePayoutStatus('pending', 'unknown')).toBe(false);
  });
});

describe('recordEarning', () => {
  test('credits the trainer share and keeps a ledger line', async () => {
    Trainer.findById.mockReturnValue(query({ _id: 'trainer-1', commissionRate: 25 }));
    TrainerEarning.create.mockImplementation(async ([line]) => [line]);
    Trainer.updateOne.mockResolvedValue({});
    const res = mockResponse();

    await controller.recordEarning(request({ grossAmount: 400, description: 'Course' }), res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(201);
    expect(TrainerEarning.create.mock.calls[0][0][0]).toMatchObject({ grossAmount: 400, commissionAmount: 100, trainerAmount: 300, commissionRate: 25 });
    expect(Trainer.updateOne).toHaveBeenCalledWith(
      { _id: 'trainer-1' },
      { $inc: { totalEarnings: 300, pendingPayout: 300 } },
      undefined
    );
    expect(audit).toHaveBeenCalledTimes(1);
  });

  test('rejects a missing description', async () => {
    const res = mockResponse();
    await controller.recordEarning(request({ grossAmount: 400 }), res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(400);
    expect(TrainerEarning.create).not.toHaveBeenCalled();
  });
});

describe('createPayout', () => {
  test('takes the amount from the balance only when it is enough', async () => {
    Trainer.findOneAndUpdate.mockResolvedValue({ _id: 'trainer-1' });
    TrainerPayout.create.mockImplementation(async ([payout]) => [{ _id: 'payout-1', ...payout }]);
    const res = mockResponse();

    await controller.createPayout(request({ amount: 50, payoutMethod: 'paypal' }), res, jest.fn());

    expect(Trainer.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'trainer-1', pendingPayout: { $gte: 50 } },
      { $inc: { pendingPayout: -50 } },
      { returnDocument: 'after' }
    );
    expect(res.status).toHaveBeenCalledWith(201);
    expect(TrainerPayout.create.mock.calls[0][0][0]).toMatchObject({ amount: 50, currency: 'USD', status: 'pending' });
  });

  test('refuses an amount above the balance', async () => {
    Trainer.findOneAndUpdate.mockResolvedValue(null);
    Trainer.exists.mockResolvedValue(true);
    const res = mockResponse();

    await controller.createPayout(request({ amount: 500, payoutMethod: 'paypal' }), res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(TrainerPayout.create).not.toHaveBeenCalled();
  });

  test('gives the amount back if the payout cannot be saved', async () => {
    Trainer.findOneAndUpdate.mockResolvedValue({ _id: 'trainer-1' });
    TrainerPayout.create.mockRejectedValue(new Error('write failed'));
    Trainer.updateOne.mockResolvedValue({});
    const next = jest.fn();

    await controller.createPayout(request({ amount: 20, payoutMethod: 'other' }), mockResponse(), next);

    expect(Trainer.updateOne).toHaveBeenCalledWith({ _id: 'trainer-1' }, { $inc: { pendingPayout: 20 } });
    expect(next).toHaveBeenCalled();
  });

  test('requires a payout method before touching the balance', async () => {
    const res = mockResponse();
    await controller.createPayout(request({ amount: 20 }), res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(400);
    expect(Trainer.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('accepts only USD', async () => {
    const res = mockResponse();
    await controller.createPayout(request({ amount: 20, currency: 'EGP', payoutMethod: 'other' }), res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(400);
    expect(Trainer.findOneAndUpdate).not.toHaveBeenCalled();
  });
});

describe('updatePayoutStatus', () => {
  const payoutRequest = status => request({ status }, { payoutId: 'payout-1' });

  test('completing a payout adds it to the total paid out', async () => {
    TrainerPayout.findById.mockResolvedValue({ _id: 'payout-1', status: 'processing', amount: 30 });
    TrainerPayout.findOneAndUpdate.mockResolvedValue({ _id: 'payout-1', trainer: 'trainer-1', status: 'completed', amount: 30 });
    Trainer.updateOne.mockResolvedValue({});
    const res = mockResponse();

    await controller.updatePayoutStatus(payoutRequest('completed'), res, jest.fn());

    expect(TrainerPayout.findOneAndUpdate.mock.calls[0][0]).toEqual({ _id: 'payout-1', status: 'processing' });
    expect(Trainer.updateOne.mock.calls[0][1].$inc).toEqual({ totalPaidOut: 30 });
    expect(res.json).toHaveBeenCalled();
  });

  test('a failed payout goes back to the pending balance', async () => {
    TrainerPayout.findById.mockResolvedValue({ _id: 'payout-1', status: 'pending', amount: 30 });
    TrainerPayout.findOneAndUpdate.mockResolvedValue({ _id: 'payout-1', trainer: 'trainer-1', status: 'failed', amount: 30 });
    Trainer.updateOne.mockResolvedValue({});

    await controller.updatePayoutStatus(payoutRequest('failed'), mockResponse(), jest.fn());

    expect(Trainer.updateOne).toHaveBeenCalledWith({ _id: 'trainer-1' }, { $inc: { pendingPayout: 30 } }, undefined);
  });

  test('a completed payout cannot change again', async () => {
    TrainerPayout.findById.mockResolvedValue({ _id: 'payout-1', status: 'completed', amount: 30 });
    const res = mockResponse();

    await controller.updatePayoutStatus(payoutRequest('cancelled'), res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(TrainerPayout.findOneAndUpdate).not.toHaveBeenCalled();
    expect(Trainer.updateOne).not.toHaveBeenCalled();
  });

  test('a payout changed at the same moment is not counted twice', async () => {
    TrainerPayout.findById.mockResolvedValue({ _id: 'payout-1', status: 'pending', amount: 30 });
    TrainerPayout.findOneAndUpdate.mockResolvedValue(null);
    const res = mockResponse();

    await controller.updatePayoutStatus(payoutRequest('completed'), res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(409);
    expect(Trainer.updateOne).not.toHaveBeenCalled();
  });
});

describe('commission rate', () => {
  test('rejects a rate outside 0-100', async () => {
    const res = mockResponse();
    await controller.updateTrainer(request({ commissionRate: 150 }), res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(400);
    expect(Trainer.findByIdAndUpdate).not.toHaveBeenCalled();
  });

  test('saves a new rate and records the change', async () => {
    Trainer.findById.mockReturnValue({ select: () => Promise.resolve({ commissionRate: 20 }) });
    Trainer.findByIdAndUpdate.mockResolvedValue({ _id: 'trainer-1', commissionRate: 30 });
    const res = mockResponse();

    await controller.updateTrainer(request({ commissionRate: 30 }), res, jest.fn());

    expect(Trainer.findByIdAndUpdate.mock.calls[0][1].commissionRate).toBe(30);
    expect(audit).toHaveBeenCalledWith(
      expect.anything(), 'update_commission_rate', 'Trainer', 'trainer-1',
      { commissionRate: 20 }, { commissionRate: 30 }
    );
    expect(res.json).toHaveBeenCalled();
  });
});
