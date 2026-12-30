const fs = require('fs');
const os = require('os');
const path = require('path');

const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'network-retention-'));
process.env.NETWORK_APPLICATION_UPLOAD_DIR = uploadDir;

jest.mock('../models/NetworkApplication', () => ({ find: jest.fn(), deleteOne: jest.fn() }));

const NetworkApplication = require('../models/NetworkApplication');
const { purgeExpiredApplications } = require('../jobs/networkApplicationRetention');
const { filePath } = require('../utils/networkApplicationStorage');

const ID = '507f1f77bcf86cd799439011';
const KEYS = [`${ID}-11111111-1111-4111-8111-111111111111`, `${ID}-22222222-2222-4222-8222-222222222222`];

afterAll(() => fs.rmSync(uploadDir, { recursive: true, force: true }));

describe('deleting rejected applications after twelve months', () => {
  it('removes the application and its files', async () => {
    KEYS.forEach(key => fs.writeFileSync(path.join(uploadDir, key), 'x'));
    const chain = { select: () => chain, limit: async () => [{ _id: ID, cv: { storageKey: KEYS[0] }, certificates: [{ storageKey: KEYS[1] }] }] };
    NetworkApplication.find.mockReturnValue(chain);
    NetworkApplication.deleteOne.mockResolvedValue({ deletedCount: 1 });
    const now = new Date('2027-12-31T00:00:00Z');

    await expect(purgeExpiredApplications(now)).resolves.toBe(1);

    expect(NetworkApplication.find).toHaveBeenCalledWith({ status: 'rejected', purgeAfter: { $lte: now } });
    expect(NetworkApplication.deleteOne).toHaveBeenCalledWith({ _id: ID, status: 'rejected', purgeAfter: { $lte: now } });
    expect(fs.readdirSync(uploadDir)).toEqual([]);
  });

  it('only accepts storage keys it created', () => {
    expect(() => filePath('../../etc/passwd')).toThrow('Invalid storage key');
    expect(filePath(KEYS[0])).toBe(path.join(uploadDir, KEYS[0]));
  });
});
