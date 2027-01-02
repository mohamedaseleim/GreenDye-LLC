const request = require('supertest');
const mongoose = require('mongoose');
const { app } = require('../server');
const User = require('../models/User');
const Trainer = require('../models/Trainer');
const TrainerPayout = require('../models/TrainerPayout');
const SanctionsScreening = require('../models/SanctionsScreening');

describe('Admin Trainer Management API Tests', () => {
  let adminToken;
  let testTrainer;
  let testUser;

  // Approval needs a recent sanctions screening of the trainer.
  const screen = () => SanctionsScreening.create({
    subjectType: 'trainer',
    subjectModel: 'Trainer',
    subject: testTrainer._id,
    names: [{ name: testTrainer.fullName }],
    result: 'no_match'
  });

  // Fixtures are recreated for each test: __tests__/setup.js clears all
  // collections after every test.
  beforeEach(async () => {
    // Connect to test database
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(process.env.MONGODB_TEST_URI || process.env.MONGODB_URI || process.env.MONGODB_TEST_URI || process.env.MONGODB_URI);
    }

    // Create admin user and sign its token directly (login is rate limited)
    const adminUser = await User.create({
      name: 'Admin User',
      email: 'admin@test.com',
      password: 'password123',
      role: 'admin',
      isVerified: true
    });

    adminToken = adminUser.generateAuthToken();

    // Create a test user for trainer
    testUser = await User.create({
      name: 'Test Trainer',
      email: 'trainer@test.com',
      password: 'password123',
      role: 'individual_client'
    });

    // Create a test trainer
    testTrainer = await Trainer.create({
      user: testUser._id,
      fullName: testUser.name,
      expertise: ['JavaScript', 'React'],
      applicationStatus: 'pending',
      commissionRate: 20
    });
  });

  afterAll(async () => {
    // Clean up test data
    await User.deleteMany({ email: { $in: ['admin@test.com', 'trainer@test.com'] } });
    await Trainer.deleteMany({ user: testUser._id });
    await TrainerPayout.deleteMany({});
    await mongoose.connection.close();
  });

  describe('GET /api/admin/trainers', () => {
    it('should get all trainers with admin token', async () => {
      const response = await request(app)
        .get('/api/admin/trainers')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
    });

    it('should deny access without admin role', async () => {
      const response = await request(app)
        .get('/api/admin/trainers')
        .expect(401);

      expect(response.body.success).toBe(false);
    });

    it('should filter trainers by application status', async () => {
      const response = await request(app)
        .get('/api/admin/trainers?applicationStatus=pending')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      if (response.body.data.length > 0) {
        expect(response.body.data[0].applicationStatus).toBe('pending');
      }
    });
  });

  describe('GET /api/admin/trainers/:id', () => {
    it('should get a single trainer by ID', async () => {
      const response = await request(app)
        .get(`/api/admin/trainers/${testTrainer._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data._id).toBe(testTrainer._id.toString());
      expect(response.body.data.fullName).toBe(testUser.name);
    });

    it('should return 404 for non-existent trainer', async () => {
      const fakeId = new mongoose.Types.ObjectId();
      const response = await request(app)
        .get(`/api/admin/trainers/${fakeId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);

      expect(response.body.success).toBe(false);
    });
  });

  describe('PUT /api/admin/trainers/:id/approve', () => {
    it('refuses approval without a sanctions screening', async () => {
      const response = await request(app)
        .put(`/api/admin/trainers/${testTrainer._id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ notes: 'Approved for good qualifications' })
        .expect(409);

      expect(response.body.code).toBe('SCREENING_REQUIRED');
      const unchanged = await Trainer.findById(testTrainer._id);
      expect(unchanged.applicationStatus).toBe('pending');
    });

    it('should approve a pending trainer application', async () => {
      await screen();
      const response = await request(app)
        .put(`/api/admin/trainers/${testTrainer._id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ notes: 'Approved for good qualifications' })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.applicationStatus).toBe('approved');
      expect(response.body.data.isVerified).toBe(true);

      // Verify user role was updated
      const updatedUser = await User.findById(testUser._id);
      expect(updatedUser.role).toBe('trainer');
    });
  });

  describe('PUT /api/admin/trainers/:id/reject', () => {
    it('should reject a trainer application', async () => {
      // First reset the trainer to pending
      await Trainer.findByIdAndUpdate(testTrainer._id, {
        applicationStatus: 'pending',
        isVerified: false
      });

      const response = await request(app)
        .put(`/api/admin/trainers/${testTrainer._id}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ notes: 'Insufficient qualifications' })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.applicationStatus).toBe('rejected');
      expect(response.body.data.isVerified).toBe(false);
    });
  });

  describe('GET /api/admin/trainers/applications/pending', () => {
    it('should get all pending applications', async () => {
      // Reset trainer to pending
      await Trainer.findByIdAndUpdate(testTrainer._id, {
        applicationStatus: 'pending'
      });

      const response = await request(app)
        .get('/api/admin/trainers/applications/pending')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
    });
  });

  describe('PUT /api/admin/trainers/:id/verification', () => {
    it('refuses verification without a sanctions screening', async () => {
      const response = await request(app)
        .put(`/api/admin/trainers/${testTrainer._id}/verification`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isVerified: true })
        .expect(409);

      expect(response.body.code).toBe('SCREENING_REQUIRED');
    });

    it('should update verification status', async () => {
      await screen();
      const response = await request(app)
        .put(`/api/admin/trainers/${testTrainer._id}/verification`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isVerified: true, notes: 'Manual verification completed' })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.isVerified).toBe(true);
    });
  });

  describe('GET /api/admin/trainers/:id/metrics', () => {
    it('should get trainer performance metrics', async () => {
      const response = await request(app)
        .get(`/api/admin/trainers/${testTrainer._id}/metrics`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      // Courses now live in Moodle; metrics cover the professional profile and finances
      expect(response.body.data).toHaveProperty('trainer');
      expect(response.body.data).toHaveProperty('professional');
      expect(response.body.data).toHaveProperty('financial');
    });
  });

  describe('POST /api/admin/trainers/:id/payouts', () => {
    it('should create a payout for trainer', async () => {
      // First set some pending payout balance
      await Trainer.findByIdAndUpdate(testTrainer._id, {
        pendingPayout: 100
      });

      const response = await request(app)
        .post(`/api/admin/trainers/${testTrainer._id}/payouts`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          amount: 50,
          payoutMethod: 'bank_transfer',
          notes: 'Test payout'
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.amount).toBe(50);
      expect(response.body.data.payoutMethod).toBe('bank_transfer');
      expect(response.body.data.status).toBe('pending');
      // The amount leaves the pending balance as soon as the payout exists
      const trainer = await Trainer.findById(testTrainer._id);
      expect(trainer.pendingPayout).toBe(50);
    });

    it('should reject a payout above the pending balance', async () => {
      await Trainer.findByIdAndUpdate(testTrainer._id, { pendingPayout: 40 });

      const response = await request(app)
        .post(`/api/admin/trainers/${testTrainer._id}/payouts`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 50, payoutMethod: 'bank_transfer' })
        .expect(400);

      expect(response.body.success).toBe(false);
      const trainer = await Trainer.findById(testTrainer._id);
      expect(trainer.pendingPayout).toBe(40);
      expect(await TrainerPayout.countDocuments({ trainer: testTrainer._id })).toBe(0);
    });

    it('should return a failed payout to the balance and keep completed payouts final', async () => {
      await Trainer.findByIdAndUpdate(testTrainer._id, { pendingPayout: 100 });
      const created = await request(app)
        .post(`/api/admin/trainers/${testTrainer._id}/payouts`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 60, payoutMethod: 'paypal' })
        .expect(201);

      await request(app)
        .put(`/api/admin/trainers/payouts/${created.body.data._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'failed' })
        .expect(200);
      let trainer = await Trainer.findById(testTrainer._id);
      expect(trainer.pendingPayout).toBe(100);

      const second = await request(app)
        .post(`/api/admin/trainers/${testTrainer._id}/payouts`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 30, payoutMethod: 'paypal' })
        .expect(201);
      await request(app)
        .put(`/api/admin/trainers/payouts/${second.body.data._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'completed' })
        .expect(200);
      trainer = await Trainer.findById(testTrainer._id);
      expect(trainer.pendingPayout).toBe(70);
      expect(trainer.totalPaidOut).toBe(30);

      await request(app)
        .put(`/api/admin/trainers/payouts/${second.body.data._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'cancelled' })
        .expect(400);
    });

    it('should reject a payout without a payout method', async () => {
      const response = await request(app)
        .post(`/api/admin/trainers/${testTrainer._id}/payouts`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          amount: 50
        })
        .expect(400);

      expect(response.body.success).toBe(false);
    });
  });

  describe('POST /api/admin/trainers/:id/earnings', () => {
    it('should credit the trainer share after the company commission', async () => {
      const response = await request(app)
        .post(`/api/admin/trainers/${testTrainer._id}/earnings`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ grossAmount: 1000, description: 'ISO 9001 course, March cohort' })
        .expect(201);

      expect(response.body.data.commissionAmount).toBe(200);
      expect(response.body.data.trainerAmount).toBe(800);
      const trainer = await Trainer.findById(testTrainer._id);
      expect(trainer.pendingPayout).toBe(800);
      expect(trainer.totalEarnings).toBe(800);
    });

    it('should require a positive amount and a description', async () => {
      await request(app)
        .post(`/api/admin/trainers/${testTrainer._id}/earnings`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ grossAmount: -5, description: 'x' })
        .expect(400);
      await request(app)
        .post(`/api/admin/trainers/${testTrainer._id}/earnings`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ grossAmount: 100 })
        .expect(400);
    });
  });

  describe('GET /api/admin/trainers/:id/payouts', () => {
    it('should get trainer payout history', async () => {
      const response = await request(app)
        .get(`/api/admin/trainers/${testTrainer._id}/payouts`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
    });
  });

  describe('PUT /api/admin/trainers/:id', () => {
    it('should update trainer profile', async () => {
      const response = await request(app)
        .put(`/api/admin/trainers/${testTrainer._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          experience: 7,
          specializations: ['JavaScript', 'React', 'Node.js'],
          commissionRate: 25
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.experience).toBe(7);
      expect(response.body.data.specializations).toContain('Node.js');
      expect(response.body.data.commissionRate).toBe(25);
    });

    it('should reject a commission rate outside 0-100', async () => {
      const response = await request(app)
        .put(`/api/admin/trainers/${testTrainer._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ commissionRate: 150 })
        .expect(400);

      expect(response.body.success).toBe(false);
    });
  });

  describe('DELETE /api/admin/trainers/:id', () => {
    it('should delete a trainer profile', async () => {
      const response = await request(app)
        .delete(`/api/admin/trainers/${testTrainer._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);

      // Verify trainer was deleted
      const deletedTrainer = await Trainer.findById(testTrainer._id);
      expect(deletedTrainer).toBeNull();
    });
  });
});
