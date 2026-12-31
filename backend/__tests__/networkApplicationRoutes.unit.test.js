// The upload handling of the public route, through Express and multer.

const express = require('express');
const request = require('supertest');

jest.mock('../controllers/networkApplicationController', () => {
  const actual = jest.requireActual('../controllers/networkApplicationController');
  return {
    ...actual,
    submitApplication: (req, res) => res.status(201).json({
      fields: Object.keys(req.body || {}),
      files: Object.fromEntries(Object.entries(req.files || {}).map(([key, list]) => [key, list.length])),
      names: Object.values(req.files || {}).flat().map(file => file.originalname)
    })
  };
});
jest.mock('../middleware/auth', () => ({
  protect: (req, res) => res.status(401).json({ success: false }),
  authorize: () => (req, res, next) => next()
}));

const routes = require('../routes/networkApplicationRoutes');

const app = express();
app.use('/api/network-applications', routes);

const PDF = Buffer.from('%PDF-1.7 test');

describe('POST /api/network-applications', () => {
  it('reads the JSON part and the files', async () => {
    const res = await request(app)
      .post('/api/network-applications')
      .field('data', '{}')
      .attach('cv', PDF, { filename: 'cv.pdf', contentType: 'application/pdf' })
      .attach('certificates', PDF, { filename: 'one.pdf', contentType: 'application/pdf' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ fields: ['data'], files: { cv: 1, certificates: 1 }, names: ['cv.pdf', 'one.pdf'] });
  });

  it('keeps Arabic file names as sent (UTF-8)', async () => {
    const name = 'شهادة لجنة أخلاقيات البحث العلمي.pdf';
    const res = await request(app)
      .post('/api/network-applications')
      .field('data', '{}')
      .attach('cv', PDF, { filename: name, contentType: 'application/pdf' });

    expect(res.status).toBe(201);
    expect(res.body.names).toEqual([name]);
  });

  it('answers 400 naming the field for a file over 5 MB', async () => {
    const res = await request(app)
      .post('/api/network-applications')
      .field('data', '{}')
      .attach('cv', Buffer.alloc(5 * 1024 * 1024 + 1), { filename: 'cv.pdf', contentType: 'application/pdf' });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, field: 'cv', message: 'cv must be 5 MB or smaller' });
  });

  it('answers 400 for a second CV or an unknown file field', async () => {
    const twoCvs = await request(app)
      .post('/api/network-applications')
      .attach('cv', PDF, 'a.pdf')
      .attach('cv', PDF, 'b.pdf');
    expect(twoCvs.status).toBe(400);
    expect(twoCvs.body.field).toBe('cv');

    const other = await request(app)
      .post('/api/network-applications')
      .attach('photo', PDF, 'a.pdf');
    expect(other.status).toBe(400);
    expect(other.body.field).toBe('photo');
  });

  it('keeps the review pages for signed-in administrators', async () => {
    const res = await request(app).get('/api/network-applications/admin');
    expect(res.status).toBe(401);
  });
});
