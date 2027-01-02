jest.mock('../utils/audit', () => ({ audit: jest.fn() }));
jest.mock('../utils/malwareScanner', () => ({ scanBuffer: jest.fn(async () => ({ clean: true })) }));
jest.mock('../utils/logger', () => ({ warn: jest.fn(), info: jest.fn(), error: jest.fn() }));
jest.mock('../jobs/cslScreening', () => ({
  reserveRun: jest.fn(async () => ({ _id: 'run-9' })),
  processRun: jest.fn(async () => ({ status: 'ok' }))
}));

const fs = require('fs');
const os = require('os');
const path = require('path');
const mongoose = require('mongoose');
const SanctionsScreening = require('../models/SanctionsScreening');
const Trainer = require('../models/Trainer');
const { audit } = require('../utils/audit');
const { scanBuffer } = require('../utils/malwareScanner');
const logger = require('../utils/logger');
const controller = require('../controllers/adminScreeningController');
const ScreeningRun = require('../models/ScreeningRun');
const { reserveRun, processRun } = require('../jobs/cslScreening');

const subject = new mongoose.Types.ObjectId().toString();
const adminId = new mongoose.Types.ObjectId();
const PDF = Buffer.from('%PDF-1.7\n%test\n');

const response = () => {
  const res = { headersSent: false, headers: {} };
  res.status = jest.fn(code => { res.statusCode = code; return res; });
  res.json = jest.fn(body => { res.body = body; res.headersSent = true; return res; });
  res.setHeader = jest.fn((name, value) => { res.headers[name] = value; });
  res.type = jest.fn();
  res.sendFile = jest.fn(file => { res.sentFile = file; return res; });
  return res;
};
const call = async (handler, { params = {}, body = {}, query = {}, file } = {}) => {
  const req = { params, body, query, file, user: { _id: adminId }, get: () => 'jest', ip: '127.0.0.1' };
  const res = response();
  const next = jest.fn();
  await handler(req, res, next);
  if (next.mock.calls.length) throw next.mock.calls[0][0];
  return res;
};
const form = overrides => ({
  subjectType: 'trainer',
  subject,
  names: JSON.stringify([{ name: 'Mohamed Ali' }]),
  result: 'no_match',
  ...overrides
});

let dir;
beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'screening-'));
  process.env.SCREENING_EVIDENCE_DIR = dir;
  jest.spyOn(Trainer, 'exists').mockResolvedValue({ _id: subject });
  jest.spyOn(SanctionsScreening, 'create').mockImplementation(async doc => ({ _id: doc._id, toObject: () => ({ ...doc }) }));
  // No earlier screening unless a test says otherwise.
  jest.spyOn(SanctionsScreening, 'findOne').mockReturnValue({ sort: () => ({ lean: async () => null }) });
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('createScreening', () => {
  it('records the screening with who screened it, and hides where the file is kept', async () => {
    const res = await call(controller.createScreening, {
      body: form(),
      file: { buffer: PDF, mimetype: 'application/pdf', size: PDF.length, originalname: 'نتيجة البحث.pdf' }
    });

    expect(res.statusCode).toBe(201);
    const saved = SanctionsScreening.create.mock.calls[0][0];
    expect(saved).toMatchObject({
      subjectType: 'trainer',
      subjectModel: 'Trainer',
      subject,
      names: [{ name: 'Mohamed Ali', role: 'person' }],
      result: 'no_match',
      screenedBy: adminId
    });
    expect(saved.screenedAt).toBeInstanceOf(Date);
    expect(saved.evidence).toMatchObject({ originalName: 'نتيجة البحث.pdf', mimeType: 'application/pdf', size: PDF.length });
    const storedFile = path.join(dir, saved.evidence.storageKey);
    expect(fs.readFileSync(storedFile)).toEqual(PDF);
    expect(fs.statSync(storedFile).mode & 0o777).toBe(0o600);
    expect(scanBuffer).toHaveBeenCalledWith(PDF);

    expect(res.body.data.evidence).toEqual({ originalName: 'نتيجة البحث.pdf', mimeType: 'application/pdf', size: PDF.length });
    expect(JSON.stringify(res.body)).not.toContain(saved.evidence.storageKey);
    expect(res.body.status).toMatchObject({ ok: true, code: 'SCREENING_CLEAR', validDays: 30 });
    expect(audit).toHaveBeenCalledWith(expect.anything(), 'sanctions_screening.create', 'SanctionsScreening', saved._id, null,
      { subjectType: 'trainer', subject, result: 'no_match', names: 1, evidence: true });
  });

  it('works without an evidence file', async () => {
    const res = await call(controller.createScreening, { body: form() });
    expect(res.statusCode).toBe(201);
    expect(SanctionsScreening.create.mock.calls[0][0].evidence).toBeUndefined();
    expect(res.body.data.evidence).toBeNull();
  });

  it('warns in the log on a confirmed match and reports the block', async () => {
    const res = await call(controller.createScreening, { body: form({ result: 'match' }) });
    expect(res.body.status).toMatchObject({ ok: false, code: 'SCREENING_MATCH' });
    expect(logger.warn).toHaveBeenCalledWith('sanctions_screening.match', expect.objectContaining({ subjectType: 'trainer', subject }));
  });

  it('answers 400 with the field for a bad form', async () => {
    const res = await call(controller.createScreening, { body: form({ result: 'cleared' }) });
    expect(res.statusCode).toBe(400);
    expect(res.body.field).toBe('clearedReason');
    expect(SanctionsScreening.create).not.toHaveBeenCalled();
  });

  it('refuses evidence whose content does not match its type', async () => {
    const res = await call(controller.createScreening, {
      body: form(),
      file: { buffer: Buffer.from('not a pdf'), mimetype: 'application/pdf', size: 9, originalname: 'x.pdf' }
    });
    expect(res.statusCode).toBe(400);
    expect(res.body.field).toBe('evidence');
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('answers 404 when the person does not exist', async () => {
    Trainer.exists.mockResolvedValue(null);
    const res = await call(controller.createScreening, { body: form() });
    expect(res.statusCode).toBe(404);
    expect(SanctionsScreening.create).not.toHaveBeenCalled();
  });

  it('removes the stored file if the record cannot be saved', async () => {
    SanctionsScreening.create.mockRejectedValue(new Error('database down'));
    await expect(call(controller.createScreening, {
      body: form(),
      file: { buffer: PDF, mimetype: 'application/pdf', size: PDF.length, originalname: 'x.pdf' }
    })).rejects.toThrow('database down');
    expect(fs.readdirSync(dir)).toEqual([]);
  });
});

describe('answering a possible match', () => {
  const latestIs = record => jest.spyOn(SanctionsScreening, 'findOne').mockReturnValue({ sort: () => ({ lean: async () => record }) });

  it('refuses "no match" while a possible match waits for review', async () => {
    latestIs({ result: 'possible_match' });
    const res = await call(controller.createScreening, { body: form({ result: 'no_match' }) });
    expect(res.statusCode).toBe(400);
    expect(res.body.field).toBe('result');
    expect(SanctionsScreening.create).not.toHaveBeenCalled();
  });

  it('accepts a cleared match with its reason', async () => {
    latestIs({ result: 'possible_match' });
    const res = await call(controller.createScreening, { body: form({ result: 'cleared', clearedReason: 'Different date of birth' }) });
    expect(res.statusCode).toBe(201);
  });
});

describe('listScreenings', () => {
  it('lists newest first and says whether approval is allowed', async () => {
    const lean = jest.fn().mockResolvedValue([
      { _id: 'b', result: 'no_match', screenedAt: new Date(), evidence: { originalName: 'a.png', mimeType: 'image/png', size: 5 } },
      { _id: 'a', result: 'match', screenedAt: new Date(Date.now() - 86400000) }
    ]);
    const populate = jest.fn(() => ({ lean }));
    const limit = jest.fn(() => ({ populate }));
    const skip = jest.fn(() => ({ limit }));
    const sort = jest.fn(() => ({ skip }));
    jest.spyOn(SanctionsScreening, 'find').mockReturnValue({ sort });
    jest.spyOn(SanctionsScreening, 'countDocuments').mockResolvedValue(45);
    jest.spyOn(SanctionsScreening, 'findOne').mockReturnValue({
      sort: () => ({ lean: async () => ({ _id: 'b', result: 'no_match', screenedAt: new Date() }) })
    });

    const res = await call(controller.listScreenings, { query: { subjectType: 'trainer', subject, page: '2' } });

    expect(SanctionsScreening.find).toHaveBeenCalledWith({ subjectType: 'trainer', subject });
    expect(sort).toHaveBeenCalledWith({ screenedAt: -1, _id: -1 });
    expect(skip).toHaveBeenCalledWith(20);
    expect(limit).toHaveBeenCalledWith(20);
    expect(res.body.data.map(item => item._id)).toEqual(['b', 'a']);
    expect(res.body.data[0].evidence).toEqual({ originalName: 'a.png', mimeType: 'image/png', size: 5 });
    // The status always comes from the newest record, whatever the page.
    expect(res.body.status).toMatchObject({ ok: true, code: 'SCREENING_CLEAR' });
    expect(res.body.pagination).toEqual({ page: 2, limit: 20, total: 45, pages: 3 });
  });

  it.each([
    [{ subjectType: 'x', subject }, 'subjectType'],
    [{ subjectType: 'client', subject: 'nope' }, 'subject']
  ])('answers 400 for %j', async (query, field) => {
    const res = await call(controller.listScreenings, { query });
    expect(res.statusCode).toBe(400);
    expect(res.body.field).toBe(field);
  });
});

describe('downloadEvidence', () => {
  const recordWith = evidence => jest.spyOn(SanctionsScreening, 'findById').mockReturnValue({
    select: jest.fn().mockResolvedValue({ _id: 'r1', evidence })
  });

  it('sends the file privately and records the download', async () => {
    const key = `${new mongoose.Types.ObjectId().toString()}-${require('crypto').randomUUID()}`;
    fs.writeFileSync(path.join(dir, key), PDF);
    recordWith({ storageKey: key, originalName: 'نتيجة.pdf', mimeType: 'application/pdf' });

    const res = await call(controller.downloadEvidence, { params: { id: new mongoose.Types.ObjectId().toString() } });

    expect(res.sentFile).toBe(path.join(dir, key));
    expect(res.headers['Cache-Control']).toMatch(/no-store/);
    expect(res.headers['Content-Disposition']).toBe(`attachment; filename*=UTF-8''${encodeURIComponent('نتيجة.pdf')}`);
    expect(audit).toHaveBeenCalledWith(expect.anything(), 'sanctions_screening.evidence_download', 'SanctionsScreening', 'r1', null, null);
  });

  it('answers 404 when there is no file', async () => {
    recordWith(undefined);
    const res = await call(controller.downloadEvidence, { params: { id: new mongoose.Types.ObjectId().toString() } });
    expect(res.statusCode).toBe(404);
  });
});

describe('automatic check', () => {
  it('reserves the run before answering, then runs it in the background', async () => {
    const res = await call(controller.startRun);
    expect(reserveRun).toHaveBeenCalledWith({ trigger: 'manual', startedBy: adminId, cooldownMs: 600000 });
    expect(processRun).toHaveBeenCalledWith({ _id: 'run-9' });
    expect(res.statusCode).toBe(202);
    expect(res.body.data).toEqual({ _id: 'run-9' });
    expect(audit).toHaveBeenCalledWith(expect.anything(), 'sanctions_screening.run_started', 'ScreeningRun', 'run-9', null, null);
  });

  it('answers 409 when a run is going on or was started less than ten minutes ago', async () => {
    reserveRun.mockRejectedValueOnce(Object.assign(new Error('A check is already running.'), { statusCode: 409 }));
    const res = await call(controller.startRun);
    expect(res.statusCode).toBe(409);
    expect(res.body.message).toBe('A check is already running.');
    expect(processRun).not.toHaveBeenCalled();
  });

  it('lists the latest runs', async () => {
    const lean = jest.fn().mockResolvedValue([{ _id: 'r1', status: 'ok' }]);
    const select = jest.fn(() => ({ populate: () => ({ lean }) }));
    const limit = jest.fn(() => ({ select }));
    jest.spyOn(ScreeningRun, 'find').mockReturnValue({ sort: () => ({ limit }) });
    const res = await call(controller.listRuns, { query: { limit: '5' } });
    expect(limit).toHaveBeenCalledWith(5);
    expect(select).toHaveBeenCalledWith('-lock');
    expect(res.body.data).toEqual([{ _id: 'r1', status: 'ok' }]);
  });

  it('lists the people whose latest screening is a possible match', async () => {
    const aggregate = jest.spyOn(SanctionsScreening, 'aggregate').mockResolvedValue([
      { _id: { subjectType: 'trainer', subject: 't1' }, result: 'possible_match', screenedAt: new Date('2027-01-03T03:00:00Z'), names: [{ name: 'Mohamed Ali' }], matches: [{}, {}] }
    ]);
    const res = await call(controller.pendingReview);
    expect(aggregate.mock.calls[0][0]).toContainEqual({ $match: { result: 'possible_match' } });
    expect(res.body.data).toEqual([{ subjectType: 'trainer', subject: 't1', name: 'Mohamed Ali', screenedAt: new Date('2027-01-03T03:00:00Z'), matches: 2 }]);
  });
});
