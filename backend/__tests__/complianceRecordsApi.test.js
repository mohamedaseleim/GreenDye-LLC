// Compliance reviews and refusal counts through the admin API, against a
// real database.

const request = require('supertest');
const { app } = require('../server');
const User = require('../models/User');
const ComplianceRefusal = require('../models/ComplianceRefusal');
const ComplianceReview = require('../models/ComplianceReview');

describe('Compliance records API', () => {
  let token;

  beforeEach(async () => {
    const admin = await User.create({ name: 'Admin', email: 'compliance-admin@test.com', password: 'password123', role: 'admin', isVerified: true });
    token = admin.generateAuthToken();
  });

  const api = (method, url) => request(app)[method](url).set('Authorization', `Bearer ${token}`);

  it('keeps each save of the list and each review without changes', async () => {
    await api('put', '/api/settings/compliance').send({ restrictedCountries: ['IR', 'SY', 'IL'] }).expect(200);
    const saved = await api('put', '/api/settings/compliance')
      .send({ restrictedCountries: ['IR', 'SY', 'CU'], note: 'Legal review' })
      .expect(200);
    expect(saved.body.review).toMatchObject({ added: ['CU'], removed: ['IL'], note: 'Legal review' });

    const reviewed = await api('post', '/api/settings/compliance/review').send({ note: 'Checked, no change' }).expect(201);
    expect(reviewed.body.data).toMatchObject({ countries: ['CU', 'IR', 'SY'], added: [], removed: [] });
    expect(reviewed.body.status).toMatchObject({ stale: false, daysSinceReview: 0, countryCount: 3 });

    const list = await api('get', '/api/settings/compliance/reviews').expect(200);
    expect(list.body.data.map(item => item.note || '')).toEqual(['Checked, no change', 'Legal review', '']);
    expect(list.body.data[0].reviewedBy.name).toBe('Admin');

    const status = await api('get', '/api/settings/compliance/status').expect(200);
    expect(status.body.data.stale).toBe(false);
  });

  it('counts refusals by month and downloads them as CSV', async () => {
    await ComplianceRefusal.create([
      { form: 'public_inquiry', reason: 'phone_country', country: 'SY', at: new Date() },
      { form: 'public_inquiry', reason: 'phone_country', country: 'SY', at: new Date() },
      { form: 'network_application', reason: 'country', country: 'IR', at: new Date() }
    ]);
    const month = new Date().toISOString().slice(0, 7);

    const summary = await api('get', '/api/settings/compliance/refusals').expect(200);
    expect(summary.body.total).toBe(3);
    expect(summary.body.data[0]).toEqual({ month, country: 'SY', form: 'public_inquiry', count: 2 });

    const csv = await api('get', '/api/settings/compliance/refusals.csv').expect(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text).toBe(`month,country,form,count\n${month},SY,public_inquiry,2\n${month},IR,network_application,1\n`);
  });

  it('expires refusal counts after ten years', async () => {
    await ComplianceRefusal.syncIndexes();
    const indexes = await ComplianceRefusal.collection.indexes();
    const ttl = indexes.find(index => index.key.at === 1);
    expect(ttl.expireAfterSeconds).toBe(315576000);
    expect(await ComplianceReview.countDocuments()).toBe(0);
  });

  it('refuses non-admin users', async () => {
    const user = await User.create({ name: 'Client', email: 'compliance-client@test.com', password: 'password123', role: 'individual_client' });
    await request(app).get('/api/settings/compliance/refusals').set('Authorization', `Bearer ${user.generateAuthToken()}`).expect(403);
  });
});
