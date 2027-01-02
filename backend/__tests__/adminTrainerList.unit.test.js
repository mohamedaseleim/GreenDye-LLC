jest.mock('../models/Trainer', () => ({ find: jest.fn(), countDocuments: jest.fn() }));
jest.mock('../models/User', () => ({ find: jest.fn() }));
jest.mock('../models/TrainerPayout', () => ({}));
jest.mock('../models/TrainerEarning', () => ({}));
jest.mock('../utils/audit', () => ({ audit: jest.fn() }));

const Trainer = require('../models/Trainer');
const User = require('../models/User');
const controller = require('../controllers/adminTrainerController');

let chain;
const call = async query => {
  const res = { body: null, json(body) { this.body = body; return this; } };
  const next = jest.fn();
  await controller.getAllTrainers({ query }, res, next);
  if (next.mock.calls.length) throw next.mock.calls[0][0];
  return res.body;
};

beforeEach(() => {
  jest.clearAllMocks();
  chain = { populate: jest.fn(() => chain), sort: jest.fn(() => chain), skip: jest.fn(() => chain), limit: jest.fn(async () => [{ _id: 't1' }]) };
  Trainer.find.mockReturnValue(chain);
  Trainer.countDocuments.mockResolvedValue(45);
  User.find.mockReturnValue({ select: () => ({ limit: () => ({ lean: async () => [{ _id: 'u1' }] }) }) });
});

describe('admin trainers list', () => {
  it('returns one page with the total, so the page counter and pages work', async () => {
    const body = await call({ page: '2', limit: '20' });
    expect(chain.skip).toHaveBeenCalledWith(20);
    expect(chain.limit).toHaveBeenCalledWith(20);
    expect(body).toMatchObject({ success: true, total: 45, page: 2, pages: 3, count: 1 });
  });

  it('applies the active, verified and application filters', async () => {
    await call({ status: 'inactive', verified: 'true', applicationStatus: 'approved' });
    expect(Trainer.find).toHaveBeenCalledWith({ isActive: false, isVerified: true, applicationStatus: 'approved' });
    await call({ status: 'active', verified: 'false', applicationStatus: 'nonsense' });
    expect(Trainer.find).toHaveBeenLastCalledWith({ isActive: true, isVerified: false });
  });

  it('searches the name, trainer ID and the account name or email, as text', async () => {
    await call({ search: 'a.b (Ali)' });
    const [filter] = Trainer.find.mock.calls[0];
    expect(filter.$or[0].fullName.source).toBe('a\\.b \\(Ali\\)');
    expect(filter.$or[1].trainerId.flags).toBe('i');
    expect(filter.$or[2]).toEqual({ user: { $in: ['u1'] } });
    expect(User.find.mock.calls[0][0].$or).toHaveLength(2);
  });

  it('bounds the page size', async () => {
    await call({ limit: '5000' });
    expect(chain.limit).toHaveBeenCalledWith(100);
  });
});
