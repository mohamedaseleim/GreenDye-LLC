// Fixes found in the admin dashboard review of 2 January 2027.
jest.mock('../utils/logger', () => ({ error: jest.fn(), warn: jest.fn(), info: jest.fn() }));
jest.mock('../models/Certificate', () => ({ find: jest.fn(), countDocuments: jest.fn() }));
jest.mock('../utils/audit', () => ({ audit: jest.fn() }));

const Certificate = require('../models/Certificate');
const errorHandler = require('../middleware/errorHandler');
const certificates = require('../controllers/adminCertificateController');

const response = () => ({ statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });

describe('duplicate values', () => {
  const duplicate = keyValue => Object.assign(new Error('E11000 duplicate key'), { code: 11000, keyValue });

  it('says which value is already used', () => {
    const res = response();
    errorHandler(duplicate({ credentialReference: 'GD-1' }), { language: 'en' }, res, () => {});
    expect(res.statusCode).toBe(409);
    expect(res.body.message).toBe('A certificate with this credential reference already exists');
  });

  it('says it in Arabic and French too', () => {
    const ar = response();
    errorHandler(duplicate({ email: 'a@b.c' }), { language: 'ar' }, ar, () => {});
    expect(ar.body.message).toBe('يوجد حساب آخر بالبريد الإلكتروني نفسه');
    const fr = response();
    errorHandler(duplicate({ slug: 'x' }), { language: 'fr' }, fr, () => {});
    expect(fr.body.message).toBe('Cette adresse (slug) est déjà utilisée');
  });

  it('names any other field, or falls back when none is known', () => {
    const named = response();
    errorHandler(duplicate({ trainerId: 'TR-1' }), { language: 'en' }, named, () => {});
    expect(named.body.message).toBe('This trainerId is already used');
    const bare = response();
    errorHandler(duplicate(undefined), { language: 'en' }, bare, () => {});
    expect(bare.body.message).toBe('Duplicate field value');
  });
});

describe('certificate list filters', () => {
  let chain;
  beforeEach(() => {
    chain = { select: () => chain, sort: () => chain, skip: () => chain, limit: async () => [] };
    Certificate.find.mockReset().mockReturnValue(chain);
    Certificate.countDocuments.mockReset().mockResolvedValue(0);
  });
  const list = async query => {
    const res = response();
    await certificates.getAllCertificates({ query }, res, error => { throw error; });
    return Certificate.find.mock.calls.at(-1)[0];
  };

  it('filters by validity', async () => {
    expect(await list({ isValid: 'false' })).toMatchObject({ isValid: false });
    expect(await list({ isValid: 'true', isRevoked: 'false' })).toMatchObject({ isValid: true, isRevoked: false });
    expect(await list({ isValid: 'maybe' })).not.toHaveProperty('isValid');
  });
});

describe('media download', () => {
  const fs = require('fs');
  const path = require('path');
  const Media = require('../models/Media');
  const media = require('../controllers/adminMediaController');
  const folder = path.join(__dirname, '..', 'uploads', 'general');
  const name = `audit-test-${process.pid}.pdf`;
  const id = '64b000000000000000000001';

  beforeAll(() => { fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, name), 'pdf'); });
  afterAll(() => fs.rmSync(path.join(folder, name), { force: true }));
  afterEach(() => jest.restoreAllMocks());

  const download = async record => {
    jest.spyOn(Media, 'findById').mockReturnValue({ lean: async () => record });
    const res = { ...response(), headers: {}, setHeader(key, value) { this.headers[key] = value; }, download: jest.fn(function sent() { return this; }) };
    await media.downloadMedia({ params: { id } }, res, error => { throw error; });
    return res;
  };

  it('sends the file under its original name, not cached', async () => {
    const res = await download({ _id: id, category: 'general', filename: name, originalName: 'Invoice.pdf' });
    expect(res.download).toHaveBeenCalledWith(path.join(folder, name), 'Invoice.pdf');
    expect(res.headers['Cache-Control']).toBe('private, no-store');
  });

  it('finds the file where it was written, even after its category was changed', async () => {
    const res = await download({ _id: id, category: 'course', path: `/uploads/general/${name}`, filename: name, originalName: 'x' });
    expect(res.download).toHaveBeenCalledWith(path.join(folder, name), 'x');
  });

  it('never leaves the uploads folder, whatever the record says', async () => {
    const res = await download({ _id: id, category: 'general', filename: `../../${name}`, originalName: 'x' });
    expect(res.download).toHaveBeenCalledWith(path.join(folder, name), 'x');
    const bad = await download({ _id: id, path: '/uploads/../../package.json', filename: name });
    expect(bad.download).not.toHaveBeenCalled();
    expect(bad.statusCode).toBe(404);
  });

  it('says so when the record or its file is missing', async () => {
    expect((await download(null)).statusCode).toBe(404);
    const gone = await download({ _id: id, category: 'general', filename: 'gone.pdf' });
    expect(gone.statusCode).toBe(404);
    expect(gone.body.message).toBe('The file of this media item is missing on the server');
  });
});
