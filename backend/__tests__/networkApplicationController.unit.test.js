const fs = require('fs');
const os = require('os');
const path = require('path');

const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'network-applications-'));
process.env.NETWORK_APPLICATION_UPLOAD_DIR = uploadDir;
process.env.FRONTEND_URL = 'https://consulting.example';

// A query that can be chained (.select().populate()) and awaited.
const query = value => {
  const chain = {
    select: () => chain,
    populate: () => chain,
    sort: () => chain,
    skip: () => chain,
    limit: () => chain,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject)
  };
  return chain;
};

jest.mock('../models/NetworkApplication', () => ({
  create: jest.fn(),
  exists: jest.fn(),
  find: jest.fn(),
  findById: jest.fn(),
  findOneAndUpdate: jest.fn(),
  findByIdAndUpdate: jest.fn(),
  updateOne: jest.fn(),
  deleteOne: jest.fn(),
  countDocuments: jest.fn()
}));
jest.mock('../models/ConsultationService', () => ({ countDocuments: jest.fn(), find: jest.fn() }));
jest.mock('../models/User', () => {
  const User = jest.fn(function User(data) {
    Object.assign(this, data, { _id: 'user-new' });
    this.getResetPasswordToken = jest.fn(ttl => {
      this.resetTtl = ttl;
      return 'setup-token';
    });
    this.save = jest.fn(async () => this);
  });
  User.findOne = jest.fn();
  User.deleteOne = jest.fn();
  return User;
});
jest.mock('../models/Trainer', () => ({ findOne: jest.fn(), create: jest.fn(), deleteOne: jest.fn() }));
jest.mock('../models/Consultant', () => ({ findOne: jest.fn(), create: jest.fn(), deleteOne: jest.fn() }));
jest.mock('../utils/audit', () => ({ audit: jest.fn(async () => ({})) }));
jest.mock('../services/emailService', () => ({
  sendEmail: jest.fn(async () => ({ success: true })),
  createEmailTemplate: content => `<html>${content}</html>`
}));
jest.mock('../models/ComplianceRefusal', () => ({ create: jest.fn(async () => ({})) }));
jest.mock('../utils/compliance', () => {
  const actual = jest.requireActual('../utils/compliance');
  const { DEFAULT_RESTRICTED_COUNTRIES } = jest.requireActual('../utils/countries');
  return { ...actual, getRestrictedCountries: jest.fn(async () => [...DEFAULT_RESTRICTED_COUNTRIES]) };
});

const NetworkApplication = require('../models/NetworkApplication');
const ConsultationService = require('../models/ConsultationService');
const User = require('../models/User');
const Trainer = require('../models/Trainer');
const Consultant = require('../models/Consultant');
const { sendEmail } = require('../services/emailService');
const { DECLARATIONS } = require('../utils/networkApplication');
const logger = require('../utils/logger');
const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => {});
const controller = require('../controllers/networkApplicationController');

const formData = (overrides = {}) => ({
  fullName: 'Amina Diallo',
  email: 'amina@example.com',
  phone: '+221771234567',
  countryOfResidence: 'SN',
  city: 'Dakar',
  preferredLanguage: 'fr',
  applicationType: 'both',
  professionalTitle: 'Quality consultant',
  highestQualification: 'MSc Quality Management',
  specialization: 'ISO 9001',
  services: ['quality-iso'],
  yearsOfExperience: 12,
  bio: 'Quality consultant with twelve years of experience implementing ISO 9001 in food factories.',
  languages: [{ language: 'fr', level: 'native' }],
  coverageCountries: ['SN', 'GH'],
  deliveryMode: 'remote',
  references: [
    { name: 'Moussa Ba', organization: 'Dakar Foods', email: 'moussa@example.com' },
    { name: 'Claire Martin', organization: 'QualiTech', email: 'claire@example.com' }
  ],
  declarations: Object.fromEntries(DECLARATIONS.map(key => [key, true])),
  companyWebsite: '',
  formStartedAt: Date.now() - 120000,
  ...overrides
});

const pdf = () => ({
  mimetype: 'application/pdf',
  size: 20,
  originalname: 'My CV.pdf',
  buffer: Buffer.from('%PDF-1.7 test file')
});

const request = ({ data = formData(), files = { cv: [pdf()] }, params = {}, body } = {}) => ({
  body: body || { data: JSON.stringify(data) },
  files,
  params,
  query: {},
  ip: '203.0.113.5',
  user: { _id: 'admin-1' },
  get: () => 'jest'
});

const response = () => {
  const res = { statusCode: 200, body: null };
  res.status = code => { res.statusCode = code; return res; };
  res.json = value => { res.body = value; return res; };
  return res;
};

const run = async (handler, req) => {
  const res = response();
  let error;
  await handler(req, res, value => { error = value; });
  return { res, error };
};

const storedFiles = () => fs.readdirSync(uploadDir);

beforeEach(() => {
  jest.clearAllMocks();
  for (const file of storedFiles()) fs.unlinkSync(path.join(uploadDir, file));
  ConsultationService.countDocuments.mockResolvedValue(1);
  NetworkApplication.exists.mockResolvedValue(null);
  NetworkApplication.create.mockImplementation(async data => ({ ...data, applicationNumber: 'NA-2026-ABCDEF12' }));
});

afterAll(() => fs.rmSync(uploadDir, { recursive: true, force: true }));

describe('submitting an application', () => {
  it('stores a valid application with its CV and sends the confirmation', async () => {
    const { res, error } = await run(controller.submitApplication, request());

    expect(error).toBeUndefined();
    expect(res.statusCode).toBe(201);
    expect(res.body).toEqual({ success: true, data: { applicationNumber: 'NA-2026-ABCDEF12' } });

    const saved = NetworkApplication.create.mock.calls[0][0];
    expect(saved.status).toBe('new');
    expect(saved.email).toBe('amina@example.com');
    expect(saved.cv.originalName).toBe('My CV.pdf');
    expect(saved.cv.sha256).toHaveLength(64);
    expect(saved.ipHash).toHaveLength(64);
    expect(saved).not.toHaveProperty('companyWebsite');

    const files = storedFiles();
    expect(files).toHaveLength(1);
    expect(files[0]).toBe(saved.cv.storageKey);
    expect(fs.statSync(path.join(uploadDir, files[0])).mode & 0o777).toBe(0o600);

    const mail = sendEmail.mock.calls[0][0];
    expect(mail.to).toBe('amina@example.com');
    expect(mail.subject).toContain('NA-2026-ABCDEF12');
    expect(mail.subject).toMatch(/candidature/);
  });

  it('refuses residents of an excluded country and stores nothing about them', async () => {
    const { res } = await run(controller.submitApplication, request({ data: formData({ countryOfResidence: 'SY' }) }));

    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe('RESTRICTED_COUNTRY');
    expect(require('../models/ComplianceRefusal').create).toHaveBeenCalledWith({ form: 'network_application', reason: 'country', country: 'SY' });
    expect(NetworkApplication.create).not.toHaveBeenCalled();
    expect(storedFiles()).toHaveLength(0);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('refuses coverage of an excluded country', async () => {
    const { res } = await run(controller.submitApplication, request({ data: formData({ coverageCountries: ['SN', 'IR'] }) }));
    expect(res.statusCode).toBe(400);
    expect(res.body.field).toBe('coverageCountries');
    expect(NetworkApplication.create).not.toHaveBeenCalled();
  });

  it('answers bots that fill the hidden field as if it worked', async () => {
    const { res } = await run(controller.submitApplication, request({ data: formData({ companyWebsite: 'spam.example' }) }));
    expect(res.statusCode).toBe(201);
    expect(res.body.data).toEqual({});
    expect(NetworkApplication.create).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith('network_application.ignored', { reason: 'honeypot' });
  });

  it('reports the field of an invalid value', async () => {
    const { res } = await run(controller.submitApplication, request({ data: formData({ email: 'nope' }) }));
    expect(res.statusCode).toBe(400);
    expect(res.body.field).toBe('email');
  });

  it('requires the CV', async () => {
    const { res } = await run(controller.submitApplication, request({ files: {} }));
    expect(res.statusCode).toBe(400);
    expect(res.body.field).toBe('cv');
  });

  it('rejects services that are not offered', async () => {
    ConsultationService.countDocuments.mockResolvedValue(0);
    const { res } = await run(controller.submitApplication, request());
    expect(res.statusCode).toBe(400);
    expect(res.body.field).toBe('services');
  });

  it('refuses a second open application from the same email', async () => {
    NetworkApplication.exists.mockResolvedValue({ _id: 'existing' });
    const { res } = await run(controller.submitApplication, request());
    expect(res.statusCode).toBe(409);
    expect(res.body.code).toBe('DUPLICATE_APPLICATION');
    expect(storedFiles()).toHaveLength(0);
  });

  it('removes the stored files when saving fails', async () => {
    NetworkApplication.create.mockRejectedValue(new Error('database down'));
    const { error } = await run(controller.submitApplication, request());
    expect(error.message).toBe('database down');
    expect(storedFiles()).toHaveLength(0);
  });
});

describe('reviewing an application', () => {
  it('refuses a status jump the review does not allow', async () => {
    NetworkApplication.findById.mockReturnValue(query({ _id: 'a1', status: 'new', converted: {} }));
    const { res } = await run(controller.updateApplicationStatus, request({ params: { id: 'a1' }, body: { status: 'accepted' } }));
    expect(res.statusCode).toBe(400);
    expect(NetworkApplication.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('schedules deletion twelve months after a rejection', async () => {
    NetworkApplication.findById.mockReturnValue(query({ _id: 'a1', status: 'under_review', converted: {} }));
    NetworkApplication.findOneAndUpdate.mockReturnValue(query({ _id: 'a1', status: 'rejected' }));

    const { res } = await run(controller.updateApplicationStatus, request({ params: { id: 'a1' }, body: { status: 'rejected', note: 'Not enough experience' } }));

    expect(res.statusCode).toBe(200);
    const [filter, update] = NetworkApplication.findOneAndUpdate.mock.calls[0];
    expect(filter).toEqual({ _id: 'a1', status: 'under_review', 'converted.at': { $exists: false } });
    const days = (update.$set.purgeAfter - update.$set.decidedAt) / (24 * 60 * 60 * 1000);
    expect(days).toBe(365);
    expect(update.$push.statusHistory).toMatchObject({ from: 'under_review', to: 'rejected', note: 'Not enough experience', by: 'admin-1' });
  });

  it('answers 409 when someone else changed the status first', async () => {
    NetworkApplication.findById.mockReturnValue(query({ _id: 'a1', status: 'interview', converted: {} }));
    NetworkApplication.findOneAndUpdate.mockReturnValue(query(null));
    const { res } = await run(controller.updateApplicationStatus, request({ params: { id: 'a1' }, body: { status: 'accepted' } }));
    expect(res.statusCode).toBe(409);
  });
});

describe('creating the network profile', () => {
  const accepted = {
    _id: 'a1',
    applicationNumber: 'NA-2026-ABCDEF12',
    ...formData({ applicationType: 'both', expectedRate: { amount: 40, unit: 'hour' } }),
    preferredLanguage: 'ar',
    sectors: ['food'],
    status: 'accepted'
  };

  beforeEach(() => {
    ConsultationService.find.mockReturnValue({
      select: () => ({ lean: async () => [{ slug: 'quality-iso', name: { en: 'Quality and ISO standards' } }] })
    });
  });

  it('creates the account, both profiles and sends the 72-hour set-up link', async () => {
    NetworkApplication.findOneAndUpdate.mockReturnValue(query(accepted));
    NetworkApplication.findByIdAndUpdate.mockReturnValue(query({ ...accepted, converted: { user: 'user-new' } }));
    User.findOne.mockResolvedValue(null);
    Trainer.findOne.mockResolvedValue(null);
    Consultant.findOne.mockResolvedValue(null);
    Trainer.create.mockResolvedValue({ _id: 'trainer-1' });
    Consultant.create.mockResolvedValue({ _id: 'consultant-1' });

    const { res, error } = await run(controller.convertApplication, request({ params: { id: 'a1' }, body: {} }));

    expect(error).toBeUndefined();
    expect(res.statusCode).toBe(201);
    expect(res.body.newAccount).toBe(true);

    const user = User.mock.instances[0];
    expect(user.email).toBe('amina@example.com');
    expect(user.language).toBe('ar');
    expect(user.resetTtl).toBe(72 * 60 * 60 * 1000);
    expect(user.role).toBeUndefined();

    expect(Trainer.create.mock.calls[0][0]).toMatchObject({ user: 'user-new', applicationStatus: 'under_review', isVerified: false, hourlyRate: 40 });
    expect(Consultant.create.mock.calls[0][0]).toMatchObject({ user: 'user-new', verificationStatus: 'under_review', isPublic: false });
    // Profiles store readable names, not the form's codes.
    expect(Consultant.create.mock.calls[0][0].industries).toEqual(['Food industry']);
    expect(Consultant.create.mock.calls[0][0].expertise).toEqual([accepted.specialization, 'Quality and ISO standards']);
    expect(Trainer.create.mock.calls[0][0].specializations).toEqual(['Quality and ISO standards']);
    expect(ConsultationService.find).toHaveBeenCalledWith({ slug: { $in: ['quality-iso'] } });

    const mail = sendEmail.mock.calls[0][0];
    expect(mail.html).toContain('https://consulting.example/reset-password/setup-token');
    expect(mail.html).toContain('dir="rtl"');
  });

  it('links an existing account without changing its password', async () => {
    NetworkApplication.findOneAndUpdate.mockReturnValue(query({ ...accepted, applicationType: 'trainer' }));
    NetworkApplication.findByIdAndUpdate.mockReturnValue(query(accepted));
    User.findOne.mockResolvedValue({ _id: 'user-old' });
    Trainer.findOne.mockResolvedValue(null);
    Trainer.create.mockResolvedValue({ _id: 'trainer-1' });

    const { res } = await run(controller.convertApplication, request({ params: { id: 'a1' }, body: {} }));

    expect(res.statusCode).toBe(201);
    expect(res.body.newAccount).toBe(false);
    expect(User).not.toHaveBeenCalled();
    expect(Consultant.create).not.toHaveBeenCalled();
    expect(sendEmail.mock.calls[0][0].html).not.toContain('reset-password');
  });

  it('refuses an application that is not accepted or already converted', async () => {
    NetworkApplication.findOneAndUpdate.mockReturnValue(query(null));
    NetworkApplication.exists.mockResolvedValue({ _id: 'a1' });
    const { res } = await run(controller.convertApplication, request({ params: { id: 'a1' }, body: {} }));
    expect(res.statusCode).toBe(409);
    expect(User.findOne).not.toHaveBeenCalled();
  });

  it('undoes everything when a step fails', async () => {
    NetworkApplication.findOneAndUpdate.mockReturnValue(query(accepted));
    User.findOne.mockResolvedValue(null);
    Trainer.findOne.mockResolvedValue(null);
    Consultant.findOne.mockResolvedValue(null);
    Trainer.create.mockResolvedValue({ _id: 'trainer-1' });
    Consultant.create.mockRejectedValue(new Error('validation failed'));

    const { error } = await run(controller.convertApplication, request({ params: { id: 'a1' }, body: {} }));

    expect(error.message).toBe('validation failed');
    expect(Trainer.deleteOne).toHaveBeenCalledWith({ _id: 'trainer-1' });
    expect(User.deleteOne).toHaveBeenCalledWith({ _id: 'user-new' });
    expect(NetworkApplication.updateOne).toHaveBeenCalledWith({ _id: 'a1' }, { $unset: { converted: 1 } });
    expect(sendEmail).not.toHaveBeenCalled();
  });
});
