const {
  DECLARATIONS,
  DECLARATIONS_VERSION,
  automatedReason,
  buildNetworkApplicationPayload,
  canChangeStatus,
  checkUploadedFiles,
  safeFileName
} = require('../utils/networkApplication');

const validData = (overrides = {}) => ({
  fullName: '  Amina Diallo ',
  email: 'Amina.Diallo@Example.com',
  phone: '+221 77 123 45 67',
  countryOfResidence: 'sn',
  city: 'Dakar',
  linkedinUrl: 'https://www.linkedin.com/in/amina-diallo#about',
  preferredLanguage: 'fr',
  applicationType: 'both',
  professionalTitle: 'Senior quality consultant',
  highestQualification: 'MSc Quality Management',
  specialization: 'ISO 9001 and ISO 22000',
  services: ['quality-iso', 'quality-iso', 'training-development'],
  sectors: ['food', 'industry'],
  yearsOfExperience: '12',
  bio: 'Quality consultant with twelve years of experience implementing ISO 9001 and ISO 22000 in food factories across West Africa.',
  languages: [{ language: 'fr', level: 'native' }, { language: 'en', level: 'advanced' }],
  coverageCountries: ['SN', 'ci', 'GH', 'SN'],
  deliveryMode: 'both',
  availableDaysPerMonth: 10,
  expectedRate: { amount: '450.555', unit: 'day' },
  references: [
    { name: 'Moussa Ba', organization: 'Dakar Foods', email: 'moussa@dakarfoods.example' },
    { name: 'Claire Martin', organization: 'QualiTech', email: 'claire@qualitech.example' }
  ],
  declarations: Object.fromEntries(DECLARATIONS.map(key => [key, true])),
  status: 'accepted',
  converted: { at: new Date() },
  ...overrides
});

describe('Join our network: form data', () => {
  it('keeps only allowed fields and normalizes them', () => {
    const payload = buildNetworkApplicationPayload(validData());

    expect(payload.fullName).toBe('Amina Diallo');
    expect(payload.email).toBe('amina.diallo@example.com');
    expect(payload.phone).toBe('+221771234567');
    expect(payload.countryOfResidence).toBe('SN');
    expect(payload.linkedinUrl).toBe('https://www.linkedin.com/in/amina-diallo');
    expect(payload.services).toEqual(['quality-iso', 'training-development']);
    expect(payload.coverageCountries).toEqual(['SN', 'CI', 'GH']);
    expect(payload.yearsOfExperience).toBe(12);
    expect(payload.expectedRate).toEqual({ amount: 450.56, unit: 'day', currency: 'USD' });
    expect(payload.declarationsVersion).toBe(DECLARATIONS_VERSION);
    expect(payload).not.toHaveProperty('status');
    expect(payload).not.toHaveProperty('converted');
  });

  it.each([
    ['fullName', { fullName: '' }],
    ['email', { email: 'not-an-email' }],
    ['phone', { phone: '0100 123 4567' }],
    ['countryOfResidence', { countryOfResidence: 'ZZ' }],
    ['linkedinUrl', { linkedinUrl: 'https://evil.example/linkedin.com' }],
    ['linkedinUrl', { linkedinUrl: 'http://www.linkedin.com/in/x' }],
    ['applicationType', { applicationType: 'admin' }],
    ['yearsOfExperience', { yearsOfExperience: 2.5 }],
    ['bio', { bio: 'Too short.' }],
    ['sectors', { sectors: ['space'] }],
    ['services', { services: [] }],
    ['services', { services: [{ $ne: null }] }],
    ['languages', { languages: [{ language: 'fr', level: 'fluent' }] }],
    ['languages', { languages: [{ language: 'fr', level: 'native' }, { language: 'fr', level: 'basic' }] }],
    ['coverageCountries', { coverageCountries: [] }],
    ['deliveryMode', { deliveryMode: 'hybrid' }],
    ['expectedRate', { expectedRate: { amount: 50, unit: 'week' } }],
    ['references', { references: [{ name: 'Only one', organization: 'Org', email: 'one@example.com' }] }],
    ['references', { references: [
      { name: 'Amina', organization: 'Self', email: 'amina.diallo@example.com' },
      { name: 'Claire Martin', organization: 'QualiTech', email: 'claire@qualitech.example' }
    ] }],
    ['references.1.email', { references: [
      { name: 'Moussa Ba', organization: 'Dakar Foods', email: 'moussa@dakarfoods.example' },
      { name: 'Claire Martin', organization: 'QualiTech', email: 'claire' }
    ] }],
    ['declarations', { declarations: { accurate: true } }]
  ])('rejects an invalid %s', (field, overrides) => {
    expect(() => buildNetworkApplicationPayload(validData(overrides)))
      .toThrow(expect.objectContaining({ statusCode: 400, field }));
  });

  it('treats optional fields as optional', () => {
    const payload = buildNetworkApplicationPayload(validData({
      linkedinUrl: '',
      sectors: undefined,
      availableDaysPerMonth: '',
      expectedRate: { amount: '', unit: '' },
      preferredLanguage: 'de'
    }));
    expect(payload.linkedinUrl).toBeUndefined();
    expect(payload.sectors).toEqual([]);
    expect(payload.availableDaysPerMonth).toBeUndefined();
    expect(payload.expectedRate).toBeUndefined();
    expect(payload.preferredLanguage).toBe('en');
  });

  it('removes control characters but keeps line breaks in the bio', () => {
    const payload = buildNetworkApplicationPayload(validData({
      fullName: 'Amina\u0000 Diallo',
      bio: `${'Line one of a long enough professional summary.'}\r\nLine two\u0007 continues here.`
    }));
    expect(payload.fullName).toBe('Amina Diallo');
    expect(payload.bio).toBe('Line one of a long enough professional summary.\nLine two continues here.');
  });
});

describe('Join our network: bot checks', () => {
  const now = 1_800_000_000_000;

  it('flags the hidden field and impossible timing', () => {
    expect(automatedReason({ companyWebsite: 'x', formStartedAt: now - 60000 }, now)).toBe('honeypot');
    expect(automatedReason({ formStartedAt: now - 1000 }, now)).toBe('timing');
    expect(automatedReason({ formStartedAt: now - 2 * 24 * 60 * 60 * 1000 }, now)).toBe('timing');
    expect(automatedReason({}, now)).toBe('timing');
    expect(automatedReason({ formStartedAt: now - 120000 }, now)).toBeNull();
  });
});

describe('Join our network: uploaded files', () => {
  const pdf = (size = 1000) => ({
    mimetype: 'application/pdf',
    size,
    originalname: 'cv.pdf',
    buffer: Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(10)])
  });
  const png = () => ({
    mimetype: 'image/png',
    size: 100,
    originalname: 'certificate.png',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])
  });

  it('accepts a PDF CV with certificates', () => {
    const files = checkUploadedFiles({ cv: [pdf()], certificates: [png(), pdf()] });
    expect(files.cv.originalname).toBe('cv.pdf');
    expect(files.certificates).toHaveLength(2);
  });

  it('requires the CV and checks type, size and content', () => {
    expect(() => checkUploadedFiles({})).toThrow(expect.objectContaining({ field: 'cv' }));
    expect(() => checkUploadedFiles({ cv: [png()] })).toThrow(expect.objectContaining({ field: 'cv' }));
    expect(() => checkUploadedFiles({ cv: [pdf(6 * 1024 * 1024)] })).toThrow(/5 MB/);
    const fake = { ...pdf(), buffer: Buffer.from('<html>not a pdf</html>') };
    expect(() => checkUploadedFiles({ cv: [fake] })).toThrow(/does not match/);
    const tooMany = Array.from({ length: 6 }, png);
    expect(() => checkUploadedFiles({ cv: [pdf()], certificates: tooMany }))
      .toThrow(expect.objectContaining({ field: 'certificates' }));
  });

  it('makes stored file names safe for download headers', () => {
    expect(safeFileName('../../etc/passwd\r\n.pdf')).toBe('.._.._etc_passwd_.pdf');
  });
});

describe('Join our network: review statuses', () => {
  it('allows only the review steps in order', () => {
    expect(canChangeStatus('new', 'under_review')).toBe(true);
    expect(canChangeStatus('under_review', 'interview')).toBe(true);
    expect(canChangeStatus('interview', 'accepted')).toBe(true);
    expect(canChangeStatus('accepted', 'rejected')).toBe(true);
    expect(canChangeStatus('rejected', 'under_review')).toBe(true);
    expect(canChangeStatus('new', 'accepted')).toBe(false);
    expect(canChangeStatus('accepted', 'new')).toBe(false);
    expect(canChangeStatus('rejected', 'accepted')).toBe(false);
  });
});
