// Sanctions screening records through the admin API, against a real database.

const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const { app } = require('../server');
const User = require('../models/User');
const Trainer = require('../models/Trainer');
const SanctionsScreening = require('../models/SanctionsScreening');

const PDF = Buffer.from('%PDF-1.7\n%screening result\n');
const DAY = 24 * 60 * 60 * 1000;

describe('Admin sanctions screening API', () => {
  let adminToken;
  let trainer;
  let evidenceDir;

  beforeAll(() => {
    evidenceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'screening-api-'));
    process.env.SCREENING_EVIDENCE_DIR = evidenceDir;
  });
  afterAll(() => fs.rmSync(evidenceDir, { recursive: true, force: true }));

  // Fixtures are recreated for each test: __tests__/setup.js clears all
  // collections after every test.
  beforeEach(async () => {
    const admin = await User.create({ name: 'Admin', email: 'screening-admin@test.com', password: 'password123', role: 'admin', isVerified: true });
    adminToken = admin.generateAuthToken();
    const user = await User.create({ name: 'Applicant', email: 'screening-trainer@test.com', password: 'password123', role: 'individual_client' });
    trainer = await Trainer.create({ user: user._id, fullName: 'Mohamed Ali', expertise: ['Plant pathology'], applicationStatus: 'under_review', commissionRate: 20 });
  });

  const record = overrides => SanctionsScreening.create({
    subjectType: 'trainer',
    subjectModel: 'Trainer',
    subject: trainer._id,
    names: [{ name: 'Mohamed Ali' }],
    result: 'no_match',
    ...overrides
  });
  const approve = () => request(app)
    .put(`/api/admin/trainers/${trainer._id}/approve`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({});

  it('records a screening with its evidence, lists it and serves the file', async () => {
    const created = await request(app)
      .post('/api/admin/screenings')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('subjectType', 'trainer')
      .field('subject', String(trainer._id))
      .field('names', JSON.stringify([{ name: 'Mohamed Ali' }, { name: 'M. Ali', role: 'alias' }]))
      .field('result', 'cleared')
      .field('clearedReason', 'The listed person has a different date of birth and country')
      .attach('evidence', PDF, { filename: 'نتيجة البحث.pdf', contentType: 'application/pdf' })
      .expect(201);

    expect(created.body.data).toMatchObject({ subjectType: 'trainer', result: 'cleared', evidence: { originalName: 'نتيجة البحث.pdf' } });
    expect(created.body.status).toMatchObject({ ok: true, code: 'SCREENING_CLEAR' });
    expect(JSON.stringify(created.body)).not.toMatch(/storageKey/);

    const listed = await request(app)
      .get('/api/admin/screenings')
      .query({ subjectType: 'trainer', subject: String(trainer._id) })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(listed.body.data).toHaveLength(1);
    expect(listed.body.data[0].screenedBy.name).toBe('Admin');

    const file = await request(app)
      .get(`/api/admin/screenings/${created.body.data._id}/evidence`)
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse((res, done) => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(file.body.equals(PDF)).toBe(true);
    expect(file.headers['cache-control']).toMatch(/no-store/);
  });

  it('refuses non-admin users', async () => {
    const user = await User.findOne({ email: 'screening-trainer@test.com' });
    await request(app)
      .get('/api/admin/screenings')
      .query({ subjectType: 'trainer', subject: String(trainer._id) })
      .set('Authorization', `Bearer ${user.generateAuthToken()}`)
      .expect(403);
  });

  it('pages through the records, newest first', async () => {
    await record({ screenedAt: new Date(Date.now() - 3 * DAY) });
    await record({ screenedAt: new Date(Date.now() - 2 * DAY) });
    await record({ screenedAt: new Date(Date.now() - DAY), result: 'cleared', clearedReason: 'Different country' });
    const page = await request(app)
      .get('/api/admin/screenings')
      .query({ subjectType: 'trainer', subject: String(trainer._id), limit: 2, page: 2 })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(page.body.pagination).toEqual({ page: 2, limit: 2, total: 3, pages: 2 });
    expect(page.body.data).toHaveLength(1);
    expect(page.body.data[0].result).toBe('no_match');
    expect(page.body.status.code).toBe('SCREENING_CLEAR');
  });

  it('keeps records unchangeable in the database', async () => {
    const saved = await record();
    await expect(SanctionsScreening.updateOne({ _id: saved._id }, { $set: { result: 'match' } })).rejects.toThrow('cannot be changed');
    await expect(SanctionsScreening.deleteOne({ _id: saved._id })).rejects.toThrow('cannot be changed');
    expect((await SanctionsScreening.findById(saved._id)).result).toBe('no_match');
  });

  it('approves only after a recent screening without a confirmed match', async () => {
    await record({ screenedAt: new Date(Date.now() - 31 * DAY) });
    expect((await approve().expect(409)).body.code).toBe('SCREENING_EXPIRED');

    await record({ result: 'match' });
    expect((await approve().expect(409)).body.code).toBe('SCREENING_MATCH');

    await record({ result: 'no_match' });
    const approved = await approve().expect(200);
    expect(approved.body.data.applicationStatus).toBe('approved');
  });
});
