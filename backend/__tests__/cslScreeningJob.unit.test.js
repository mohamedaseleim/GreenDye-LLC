jest.mock('../models/ScreeningRun', () => ({ findOne: jest.fn(), create: jest.fn(), updateOne: jest.fn(), updateMany: jest.fn() }));
jest.mock('../models/ScreeningAlert', () => ({ create: jest.fn(), find: jest.fn(), updateMany: jest.fn(), MAX_ATTEMPTS: 10 }));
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
const ScreeningAlert = require('../models/ScreeningAlert');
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
const listDownload = data => jest.fn(async () => ({ url: 'https://example.test/list.json', sha256: 'abc', data }));
const chain = value => ({ select: () => ({ populate: () => ({ lean: async () => value }) }) });
const projectChain = value => ({ select: () => ({ populate: () => ({ populate: () => ({ lean: async () => value }) }) }) });
const historyIs = records => jest.spyOn(SanctionsScreening, 'find').mockReturnValue({
  sort: () => ({ select: () => ({ lean: async () => records }) })
});
let alertsToSend;
const created = () => SanctionsScreening.create.mock.calls.map(([doc]) => doc);
const runUpdate = () => ScreeningRun.updateOne.mock.calls[0][1];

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
  let id = 0;
  jest.spyOn(SanctionsScreening, 'create').mockImplementation(async doc => ({ _id: `s${(id += 1)}`, ...doc }));
  alertsToSend = [];
  ScreeningAlert.create.mockImplementation(async doc => { alertsToSend.push({ _id: `a${alertsToSend.length + 1}`, ...doc }); return doc; });
  ScreeningAlert.find.mockImplementation(() => ({ sort: () => ({ limit: () => ({ lean: async () => alertsToSend }) }) }));
  historyIs([]);
});

describe('subjectsToCheck', () => {
  it('checks approved trainers, verified consultants and clients of every project that has not ended, once each', async () => {
    const subjects = await job.subjectsToCheck();
    expect(Trainer.find).toHaveBeenCalledWith({ applicationStatus: 'approved' });
    expect(Consultant.find).toHaveBeenCalledWith({ verificationStatus: 'verified' });
    expect(ConsultingProject.find.mock.calls[0][0].status.$in).toEqual(expect.arrayContaining(['active', 'on_hold', 'disputed']));
    expect(subjects).toEqual([
      { subjectType: 'trainer', subject: 't1', names: [{ name: 'Mohamed Ali', role: 'person' }] },
      { subjectType: 'client', subject: 'u1', names: [{ name: 'Sara Hassan', role: 'person' }, { name: 'Acme Agro LLC', role: 'entity' }] }
    ]);
  });
});

describe('runAutomaticScreening', () => {
  it('writes a possible match for each person with new findings, logs the run and sends one alert', async () => {
    const before = new Date();
    const result = await job.runAutomaticScreening({ now, download: listDownload(LIST) });

    const records = created();
    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({ subjectType: 'trainer', subject: 't1', method: 'automatic', result: 'possible_match' });
    expect(records[0].matches.map(item => item.entryId)).toEqual(['sdn-1', 'sdn-2']);
    // Dated when written, not when the run started, so it is never older than an answer given meanwhile.
    expect(records[0].screenedAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(records[1].matches.map(item => item.entryId)).toEqual(['el-1']);
    expect(records[1].names).toEqual([{ name: 'Sara Hassan', role: 'person' }, { name: 'Acme Agro LLC', role: 'entity' }]);

    expect(ScreeningRun.create.mock.calls[0][0]).toMatchObject({ status: 'running', lock: 'csl-screening', trigger: 'schedule' });
    expect(runUpdate().$set).toMatchObject({ status: 'ok', listEntries: 3, peopleChecked: 2, possibleMatches: 3, newRecords: 2, listSha256: 'abc' });
    expect(runUpdate().$unset).toEqual({ lock: '' });
    expect(result.run.status).toBe('ok');

    expect(ScreeningAlert.create).toHaveBeenCalledTimes(2);
    const mail = sendEmail.mock.calls[0][0];
    expect(mail.to).toBe('admin@greendye.org');
    expect(mail.html).toContain('Mohamed Ali (trainer): 2 possible matches');
    expect(ScreeningAlert.updateMany).toHaveBeenCalledWith({ _id: { $in: ['a1', 'a2'] } }, expect.objectContaining({ $set: { sentAt: expect.any(Date) } }));
  });

  it('keeps an alert for the next run when the email fails', async () => {
    sendEmail.mockResolvedValueOnce({ success: false, error: 'SMTP down' });
    await job.runAutomaticScreening({ now, download: listDownload(LIST) });
    expect(ScreeningAlert.updateMany).toHaveBeenCalledWith(
      { _id: { $in: ['a1', 'a2'] } },
      { $inc: { attempts: 1 }, $set: { lastError: 'SMTP down' } }
    );
  });

  it('does not report again what an administrator has already cleared', async () => {
    historyIs([
      { result: 'cleared' },
      { result: 'possible_match', matches: [{ entryId: 'sdn-1' }, { entryId: 'sdn-2' }, { entryId: 'el-1' }] }
    ]);
    await job.runAutomaticScreening({ now, download: listDownload(LIST) });
    expect(SanctionsScreening.create).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('does not repeat a finding that is still waiting for review, but reports a new one first', async () => {
    historyIs([{ result: 'possible_match', matches: [{ entryId: 'sdn-1' }, { entryId: 'sdn-2' }, { entryId: 'el-1' }] }]);
    await job.runAutomaticScreening({ now, download: listDownload(LIST) });
    expect(SanctionsScreening.create).not.toHaveBeenCalled();

    historyIs([{ result: 'possible_match', matches: [{ entryId: 'sdn-1' }] }, { result: 'no_match' }]);
    await job.runAutomaticScreening({ now, download: listDownload(LIST) });
    expect(created()[0].matches.map(item => item.entryId)).toEqual(['sdn-2', 'sdn-1']);
  });

  it('finds a new entry even when many earlier ones are still waiting', async () => {
    const many = Array.from({ length: 80 }, (_, i) => ({ id: `e${i}`, source: 'SDN', type: 'Individual', name: `Muhammad Ali ${i}` }));
    historyIs([{ result: 'possible_match', matches: many.slice(0, 79).map(item => ({ entryId: item.id })) }]);
    await job.runAutomaticScreening({ now, download: listDownload({ results: many }) });
    const record = created().find(doc => doc.subject === 't1');
    expect(record.matches[0].entryId).toBe('e79');
    expect(record.matches).toHaveLength(80);
  });

  it('leaves a confirmed match alone', async () => {
    historyIs([{ result: 'match' }, { result: 'possible_match', matches: [{ entryId: 'sdn-1' }] }]);
    await job.runAutomaticScreening({ now, download: listDownload(LIST) });
    expect(SanctionsScreening.create).not.toHaveBeenCalled();
  });

  it('goes on with the others when one person fails, and says so', async () => {
    SanctionsScreening.create.mockRejectedValueOnce(new Error('validation failed'));
    await job.runAutomaticScreening({ now, download: listDownload(LIST) });
    expect(runUpdate().$set).toMatchObject({ status: 'partial', failedPeople: 1, peopleChecked: 1, newRecords: 1 });
    expect(runUpdate().$set.error).toMatch(/trainer t1: validation failed/);
  });

  it('keeps only the names that matched beside the person, for a client with many organizations', async () => {
    const organizations = Array.from({ length: 150 }, (_, i) => ({ client: { _id: 'u1', name: 'Sara Hassan' }, consultationRequest: { organizationName: `Org ${i} Trading` } }));
    organizations.push({ client: { _id: 'u1', name: 'Sara Hassan' }, consultationRequest: { organizationName: 'Acme Agro LLC' } });
    Trainer.find.mockReturnValue(chain([]));
    ConsultingProject.find.mockReturnValue(projectChain(organizations));
    await job.runAutomaticScreening({ now, download: listDownload(LIST) });
    expect(created()[0].names).toEqual([{ name: 'Sara Hassan', role: 'person' }, { name: 'Acme Agro LLC', role: 'entity' }]);
  });

  it('logs a failed download, releases the lock and changes nothing', async () => {
    const result = await job.runAutomaticScreening({ now, download: jest.fn(async () => { throw new Error('The screening list could not be downloaded (HTTP 503)'); }) });
    expect(result.run.status).toBe('failed');
    expect(runUpdate().$set).toMatchObject({ status: 'failed', error: 'The screening list could not be downloaded (HTTP 503)' });
    expect(runUpdate().$unset).toEqual({ lock: '' });
    expect(SanctionsScreening.create).not.toHaveBeenCalled();
  });

  it('refuses a list in an unexpected format', async () => {
    await job.runAutomaticScreening({ now, download: listDownload({ message: 'maintenance' }) });
    expect(runUpdate().$set.error).toMatch(/unexpected format/);
  });
});

describe('reserveRun', () => {
  it('lets one run at a time hold the lock', async () => {
    ScreeningRun.create.mockRejectedValueOnce(Object.assign(new Error('E11000 duplicate key'), { code: 11000 }));
    await expect(job.reserveRun({ now })).rejects.toMatchObject({ statusCode: 409, message: 'A check is already running.' });
    // Once the lock is free again, the next run goes ahead.
    const result = await job.runAutomaticScreening({ now, download: listDownload(LIST) });
    expect(result.run.status).toBe('ok');
  });

  it('skips a scheduled run while another holds the lock', async () => {
    ScreeningRun.create.mockRejectedValueOnce(Object.assign(new Error('E11000 duplicate key'), { code: 11000 }));
    const download = listDownload(LIST);
    const result = await job.runAutomaticScreening({ now, download });
    expect(result.skipped).toBe(true);
    expect(download).not.toHaveBeenCalled();
  });

  it('marks a run stuck for two hours as stopped', async () => {
    await job.reserveRun({ now });
    const [filter, update] = ScreeningRun.updateMany.mock.calls[0];
    expect(filter).toEqual({ status: 'running', startedAt: { $lt: new Date(now.getTime() - 2 * 3600000) } });
    expect(update).toMatchObject({ $set: { status: 'failed' }, $unset: { lock: '' } });
  });

  it('refuses a manual run within the cooldown', async () => {
    ScreeningRun.findOne.mockReturnValue({ lean: async () => ({ _id: 'recent' }) });
    await expect(job.reserveRun({ now, trigger: 'manual', cooldownMs: 600000 })).rejects.toMatchObject({ statusCode: 409 });
    expect(ScreeningRun.create).not.toHaveBeenCalled();
  });
});

describe('msUntilHour', () => {
  it('waits until the next 03:00 UTC', () => {
    expect(job.msUntilHour(3, new Date('2027-01-02T01:00:00Z'))).toBe(2 * 3600000);
    expect(job.msUntilHour(3, new Date('2027-01-02T04:00:00Z'))).toBe(23 * 3600000);
  });
});
