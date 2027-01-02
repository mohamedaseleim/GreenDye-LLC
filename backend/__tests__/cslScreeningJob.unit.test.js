jest.mock('../models/ScreeningRun', () => ({ findOne: jest.fn(), create: jest.fn(), updateOne: jest.fn() }));
jest.mock('../models/Trainer', () => ({ find: jest.fn() }));
jest.mock('../models/Consultant', () => ({ find: jest.fn() }));
jest.mock('../models/ConsultingProject', () => ({ find: jest.fn() }));
jest.mock('../models/SystemSettings', () => ({ getSettings: jest.fn(async () => ({ general: { contactEmail: 'admin@greendye.org' } })) }));
jest.mock('../services/emailService', () => ({
  sendEmail: jest.fn(async () => ({ success: true })),
  createEmailTemplate: content => `<html>${content}</html>`
}));
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const SanctionsScreening = require('../models/SanctionsScreening');
const ScreeningRun = require('../models/ScreeningRun');
const Trainer = require('../models/Trainer');
const Consultant = require('../models/Consultant');
const ConsultingProject = require('../models/ConsultingProject');
const { sendEmail } = require('../services/emailService');
const job = require('../jobs/cslScreening');

const now = new Date('2027-01-03T03:00:00Z');
const LIST = {
  results: [
    { id: 'sdn-1', source: 'SDN', type: 'Individual', name: 'ALI, Muhammad', alt_names: [], programs: ['SDGT'] },
    { id: 'sdn-2', source: 'SDN', type: 'Individual', name: 'Muhammad Ali Hassan', alt_names: [], programs: ['IRAN'] },
    { id: 'el-1', source: 'Entity List', type: 'Entity', name: 'Acme Agro Company', alt_names: [], programs: [] }
  ]
};
const download = jest.fn(async () => ({ url: 'https://example.test/list.json', sha256: 'abc', data: LIST }));
const chain = value => ({ select: () => ({ populate: () => ({ lean: async () => value }) }) });
const projectChain = value => ({ select: () => ({ populate: () => ({ populate: () => ({ lean: async () => value }) }) }) });
const historyIs = records => jest.spyOn(SanctionsScreening, 'find').mockReturnValue({
  sort: () => ({ select: () => ({ lean: async () => records }) })
});

beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  ScreeningRun.findOne.mockReturnValue({ lean: async () => null });
  ScreeningRun.create.mockImplementation(async doc => ({ _id: 'run-1', toObject: () => doc, ...doc }));
  Trainer.find.mockReturnValue(chain([{ _id: 't1', fullName: 'Mohamed Ali', user: { name: 'Mohamed Ali' } }]));
  Consultant.find.mockReturnValue(chain([]));
  ConsultingProject.find.mockReturnValue(projectChain([
    { client: { _id: 'u1', name: 'Sara Hassan' }, consultationRequest: { organizationName: 'Acme Agro LLC' } },
    { client: { _id: 'u1', name: 'Sara Hassan' }, consultationRequest: { organizationName: 'Acme Agro LLC' } }
  ]));
  jest.spyOn(SanctionsScreening, 'create').mockImplementation(async doc => ({ ...doc }));
  historyIs([]);
});

describe('subjectsToCheck', () => {
  it('checks approved trainers, verified consultants and clients of ongoing projects, once each', async () => {
    const subjects = await job.subjectsToCheck();
    expect(Trainer.find).toHaveBeenCalledWith({ applicationStatus: 'approved' });
    expect(Consultant.find).toHaveBeenCalledWith({ verificationStatus: 'verified' });
    expect(ConsultingProject.find.mock.calls[0][0].status.$in).toContain('active');
    expect(subjects).toEqual([
      { subjectType: 'trainer', subject: 't1', names: [{ name: 'Mohamed Ali', role: 'person' }] },
      { subjectType: 'client', subject: 'u1', names: [{ name: 'Sara Hassan', role: 'person' }, { name: 'Acme Agro LLC', role: 'entity' }] }
    ]);
  });
});

describe('runAutomaticScreening', () => {
  it('writes a possible match for each person with new findings, logs the run and alerts the admin', async () => {
    const result = await job.runAutomaticScreening({ now, download });

    const records = SanctionsScreening.create.mock.calls.map(([doc]) => doc);
    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({ subjectType: 'trainer', subject: 't1', method: 'automatic', result: 'possible_match', screenedAt: now });
    expect(records[0].matches.map(item => item.entryId)).toEqual(['sdn-1', 'sdn-2']);
    expect(records[1].matches.map(item => item.entryId)).toEqual(['el-1']);

    const [, update] = ScreeningRun.updateOne.mock.calls[0];
    expect(update.$set).toMatchObject({ status: 'ok', listEntries: 3, peopleChecked: 2, possibleMatches: 3, newRecords: 2, listSha256: 'abc' });
    expect(result.run.status).toBe('ok');

    const mail = sendEmail.mock.calls[0][0];
    expect(mail.to).toBe('admin@greendye.org');
    expect(mail.subject).toBe('Possible sanctions match to review');
    expect(mail.html).toContain('Mohamed Ali (trainer): 2 possible matches');
  });

  it('does not report again what an administrator has already cleared', async () => {
    historyIs([
      { result: 'cleared' },
      { result: 'possible_match', matches: [{ entryId: 'sdn-1' }, { entryId: 'sdn-2' }, { entryId: 'el-1' }] }
    ]);
    await job.runAutomaticScreening({ now, download });
    expect(SanctionsScreening.create).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('does not repeat a finding that is still waiting for review, but reports a new one with it', async () => {
    historyIs([{ result: 'possible_match', matches: [{ entryId: 'sdn-1' }, { entryId: 'sdn-2' }, { entryId: 'el-1' }] }]);
    await job.runAutomaticScreening({ now, download });
    expect(SanctionsScreening.create).not.toHaveBeenCalled();

    historyIs([{ result: 'possible_match', matches: [{ entryId: 'sdn-1' }] }, { result: 'no_match' }]);
    await job.runAutomaticScreening({ now, download });
    const trainerRecord = SanctionsScreening.create.mock.calls[0][0];
    expect(trainerRecord.matches.map(item => item.entryId)).toEqual(['sdn-1', 'sdn-2']);
  });

  it('leaves a confirmed match alone', async () => {
    historyIs([{ result: 'match' }, { result: 'possible_match', matches: [{ entryId: 'sdn-1' }] }]);
    await job.runAutomaticScreening({ now, download });
    expect(SanctionsScreening.create).not.toHaveBeenCalled();
  });

  it('logs a failed download and changes nothing', async () => {
    const result = await job.runAutomaticScreening({ now, download: jest.fn(async () => { throw new Error('The screening list could not be downloaded (HTTP 503)'); }) });
    expect(result.failed).toBe(true);
    const [, update] = ScreeningRun.updateOne.mock.calls[0];
    expect(update.$set).toMatchObject({ status: 'failed', error: 'The screening list could not be downloaded (HTTP 503)' });
    expect(SanctionsScreening.create).not.toHaveBeenCalled();
  });

  it('refuses a list in an unexpected format', async () => {
    const result = await job.runAutomaticScreening({ now, download: jest.fn(async () => ({ url: 'x', sha256: 'y', data: { message: 'maintenance' } })) });
    expect(result.failed).toBe(true);
    expect(ScreeningRun.updateOne.mock.calls[0][1].$set.error).toMatch(/unexpected format/);
  });

  it('runs one check at a time', async () => {
    ScreeningRun.findOne.mockReturnValue({ lean: async () => ({ _id: 'running', status: 'running' }) });
    const result = await job.runAutomaticScreening({ now, download });
    expect(result.skipped).toBe(true);
    expect(download).not.toHaveBeenCalled();
  });
});

describe('msUntilHour', () => {
  it('waits until the next 03:00 UTC', () => {
    expect(job.msUntilHour(3, new Date('2027-01-02T01:00:00Z'))).toBe(2 * 3600000);
    expect(job.msUntilHour(3, new Date('2027-01-02T04:00:00Z'))).toBe(23 * 3600000);
  });
});
