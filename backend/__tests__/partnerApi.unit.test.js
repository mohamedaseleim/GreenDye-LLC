// The partner verification API: key checks, permissions, the usage log and
// the batch endpoint, with the database mocked.
const { EventEmitter } = require('events');

jest.mock('../models/ApiKey', () => {
  const actual = jest.requireActual('../models/ApiKey');
  return { findOne: jest.fn(), updateOne: jest.fn(async () => ({})), hash: actual.hash, looksLikeKey: actual.looksLikeKey, generate: actual.generate };
});
jest.mock('../models/ApiKeyUsage', () => ({ create: jest.fn(async () => ({})) }));
jest.mock('../controllers/verifyController', () => ({
  lookupCertificate: jest.fn(async id => (id === 'CERT-OK'
    ? { statusCode: 200, body: { success: true, verified: true, status: 'active', message: 'Credential is valid', data: { certificateId: id } } }
    : { statusCode: 404, body: { success: false, verified: false, status: 'not_found', message: 'Credential not found' } })),
  lookupConsultant: jest.fn(async () => ({ statusCode: 200, body: { success: true, verified: true } })),
  lookupTrainer: jest.fn(async () => ({ statusCode: 200, body: { success: true, verified: false } }))
}));
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const ApiKey = require('../models/ApiKey');
const ApiKeyUsage = require('../models/ApiKeyUsage');
const { partnerAuth, requirePermission } = require('../middleware/partnerAuth');
const partner = require('../controllers/partnerApiController');

const KEY = ApiKey.generate();
const stored = (over = {}) => ({ _id: 'key-1', name: 'Ministry', permissions: ['certificates:verify'], isActive: true, expiresAt: null, ...over });

const request = (headers = {}, over = {}) => ({
  method: 'GET',
  baseUrl: '/api/partner/v1',
  path: '/certificates/CERT-OK',
  ip: '203.0.113.9',
  params: {},
  body: {},
  get: name => headers[name.toLowerCase()],
  ...over
});
const response = () => {
  const res = new EventEmitter();
  res.statusCode = 200;
  res.status = code => { res.statusCode = code; return res; };
  res.json = payload => { res.body = payload; res.emit('finish'); return res; };
  return res;
};
const run = async (req, ...handlers) => {
  const res = response();
  for (const handler of handlers) {
    let passed = false;
    await handler(req, res, error => { if (error) throw error; passed = true; });
    if (!passed) break;
  }
  await new Promise(resolve => setImmediate(resolve));
  return res;
};

beforeEach(() => jest.clearAllMocks());

describe('partner API keys', () => {
  it('asks for a key, and refuses a wrong one without looking it up', async () => {
    let res = await run(request(), partnerAuth);
    expect(res.statusCode).toBe(401);
    expect(res.body.code).toBe('API_KEY_REQUIRED');
    res = await run(request({ authorization: 'Bearer short' }), partnerAuth);
    expect(res.body.code).toBe('API_KEY_INVALID');
    expect(ApiKey.findOne).not.toHaveBeenCalled();
  });

  it('looks the key up by its hash only', async () => {
    ApiKey.findOne.mockResolvedValue(null);
    const res = await run(request({ authorization: `Bearer ${KEY}` }), partnerAuth);
    expect(ApiKey.findOne).toHaveBeenCalledWith({ keyHash: ApiKey.hash(KEY) });
    expect(res.statusCode).toBe(401);
  });

  it('refuses a key that is off or expired', async () => {
    ApiKey.findOne.mockResolvedValue(stored({ isActive: false }));
    expect((await run(request({ 'x-api-key': KEY }), partnerAuth)).body.code).toBe('API_KEY_DISABLED');
    ApiKey.findOne.mockResolvedValue(stored({ expiresAt: new Date(Date.now() - 1000) }));
    expect((await run(request({ 'x-api-key': KEY }), partnerAuth)).body.code).toBe('API_KEY_EXPIRED');
  });

  it('answers with the permission, and logs and counts the call', async () => {
    ApiKey.findOne.mockResolvedValue(stored());
    const req = request({ authorization: `Bearer ${KEY}` }, { params: { certificateId: 'CERT-OK' } });
    const res = await run(req, partnerAuth, requirePermission('certificates:verify'), partner.certificate);
    expect(res.statusCode).toBe(200);
    expect(res.body.verified).toBe(true);
    expect(ApiKey.updateOne).toHaveBeenCalledWith({ _id: 'key-1' }, expect.objectContaining({ $inc: { useCount: 1 } }));
    expect(ApiKeyUsage.create).toHaveBeenCalledWith(expect.objectContaining({ apiKey: 'key-1', endpoint: '/api/partner/v1/certificates/CERT-OK', status: 200, ip: '203.0.113.9' }));
  });

  it('refuses an endpoint the key has no permission for', async () => {
    ApiKey.findOne.mockResolvedValue(stored());
    const res = await run(request({ authorization: `Bearer ${KEY}` }), partnerAuth, requirePermission('experts:verify'), partner.consultant);
    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe('PERMISSION_DENIED');
  });
});

describe('batch verification', () => {
  const batch = ids => run(request({}, { method: 'POST', body: { certificateIds: ids } }), partner.certificates);

  it('answers each identifier in order', async () => {
    const res = await batch(['CERT-OK', 'CERT-NONE']);
    expect(res.body.count).toBe(2);
    expect(res.body.results.map(item => [item.certificateId, item.status])).toEqual([['CERT-OK', 'active'], ['CERT-NONE', 'not_found']]);
  });

  it('refuses an empty, wrong or too long list', async () => {
    expect((await batch([])).statusCode).toBe(400);
    expect((await batch([5])).statusCode).toBe(400);
    expect((await batch(Array.from({ length: partner.MAX_BATCH + 1 }, (_, i) => `CERT-${i}`))).body.code).toBe('TOO_MANY');
  });
});

describe('rate limits', () => {
  it('leave the partner API out of the site-wide limit (it has its own per address and per key)', () => {
    const server = require('fs').readFileSync(require('path').join(__dirname, '..', 'server.js'), 'utf8');
    expect(server).toContain("skip:req=>req.originalUrl.startsWith('/api/partner/')");
    const routes = require('fs').readFileSync(require('path').join(__dirname, '..', 'routes', 'partnerRoutes.js'), 'utf8');
    expect(routes).toContain('router.use(perAddress, partnerAuth, perKey)');
  });
});
