const mongoose = require('mongoose');
const SanctionsScreening = require('../models/SanctionsScreening');
const rules = require('../utils/sanctionsScreening');

const subject = new mongoose.Types.ObjectId().toString();
const valid = overrides => ({
  subjectType: 'trainer',
  subject,
  names: JSON.stringify([{ name: 'Mohamed Ali' }]),
  result: 'no_match',
  ...overrides
});
const fieldOf = fn => {
  try {
    fn();
  } catch (error) {
    return error.field;
  }
  return null;
};

describe('parseScreeningPayload', () => {
  it('accepts names sent as JSON text by a multipart form', () => {
    const payload = rules.parseScreeningPayload(valid({
      names: JSON.stringify([
        { name: '  Acme Agro LLC ', role: 'entity' },
        { name: 'Sara Hassan', role: 'owner', ownershipPercent: '40' },
        { name: '' }
      ])
    }));
    expect(payload.names).toEqual([
      { name: 'Acme Agro LLC', role: 'entity' },
      { name: 'Sara Hassan', role: 'owner', ownershipPercent: 40 }
    ]);
    expect(payload).not.toHaveProperty('clearedReason');
  });

  it('requires a reason when a possible match was cleared', () => {
    expect(fieldOf(() => rules.parseScreeningPayload(valid({ result: 'cleared' })))).toBe('clearedReason');
    const payload = rules.parseScreeningPayload(valid({ result: 'cleared', clearedReason: 'Different date of birth' }));
    expect(payload.clearedReason).toBe('Different date of birth');
  });

  it.each([
    [{ subjectType: 'supplier' }, 'subjectType'],
    [{ subject: 'not-an-id' }, 'subject'],
    [{ result: 'maybe' }, 'result'],
    [{ result: 'possible_match' }, 'result'],
    [{ names: '[]' }, 'names'],
    [{ names: 'not json' }, 'names'],
    [{ names: JSON.stringify([{ name: 'A', role: 'friend' }]) }, 'names'],
    [{ names: JSON.stringify([{ name: 'A', role: 'owner', ownershipPercent: 120 }]) }, 'names'],
    [{ names: JSON.stringify(Array.from({ length: 21 }, (_, i) => `Name ${i}`)) }, 'names']
  ])('rejects %j', (override, field) => {
    expect(fieldOf(() => rules.parseScreeningPayload(valid(override)))).toBe(field);
  });
});

describe('evaluate', () => {
  const now = new Date('2027-01-31T12:00:00Z');
  const daysAgo = days => new Date(now.getTime() - days * rules.DAY_MS);

  it('asks for a screening when there is none', () => {
    expect(rules.evaluate(null, now)).toMatchObject({ ok: false, code: 'SCREENING_REQUIRED' });
  });

  it('allows a recent screening with no match or a cleared match', () => {
    expect(rules.evaluate({ result: 'no_match', screenedAt: daysAgo(29) }, now)).toMatchObject({ ok: true, code: 'SCREENING_CLEAR' });
    const cleared = rules.evaluate({ result: 'cleared', screenedAt: daysAgo(0) }, now);
    expect(cleared.ok).toBe(true);
    expect(cleared.validUntil).toEqual(new Date(now.getTime() + 30 * rules.DAY_MS));
  });

  it('refuses a screening older than 30 days', () => {
    expect(rules.evaluate({ result: 'no_match', screenedAt: daysAgo(31) }, now)).toMatchObject({ ok: false, code: 'SCREENING_EXPIRED' });
  });

  it('waits for a review after the automatic check found a possible match', () => {
    const gate = rules.evaluate({ result: 'possible_match', screenedAt: daysAgo(0) }, now);
    expect(gate).toMatchObject({ ok: false, code: 'SCREENING_REVIEW' });
    expect(gate.message).toMatch(/Review it and record the result/);
  });

  it('refuses a confirmed match however recent, and says what to do', () => {
    const gate = rules.evaluate({ result: 'match', screenedAt: daysAgo(0) }, now);
    expect(gate).toMatchObject({ ok: false, code: 'SCREENING_MATCH' });
    expect(gate.message).toMatch(/10 business days/);
  });
});

describe('screeningGate for a client acting for an organization', () => {
  const now = new Date('2027-01-31T12:00:00Z');
  const chain = value => ({ sort: () => ({ lean: async () => value }) });
  afterEach(() => jest.restoreAllMocks());

  it('needs a screening that searched the organization too', async () => {
    const findOne = jest.spyOn(SanctionsScreening, 'findOne')
      .mockReturnValueOnce(chain({ result: 'no_match', screenedAt: now }))
      .mockReturnValueOnce(chain(null));
    const gate = await rules.screeningGate('client', subject, { entityName: ' Acme (Agro) ', now });
    expect(gate).toMatchObject({ ok: false, code: 'SCREENING_REQUIRED' });
    expect(gate.message).toBe('Record a sanctions screening of the organization "Acme (Agro)" first.');
    const entityFilter = findOne.mock.calls[1][0].names.$elemMatch;
    expect(entityFilter.role).toBe('entity');
    expect(entityFilter.name.test('acme (agro)')).toBe(true);
    expect(entityFilter.name.test('Acme Agro')).toBe(false);
  });

  it('passes when the organization was screened recently', async () => {
    jest.spyOn(SanctionsScreening, 'findOne')
      .mockReturnValueOnce(chain({ result: 'no_match', screenedAt: now }))
      .mockReturnValueOnce(chain({ result: 'cleared', screenedAt: now }));
    expect(await rules.screeningGate('client', subject, { entityName: 'Acme', now })).toMatchObject({ ok: true });
  });

  it('skips the organization check for a person with no organization', async () => {
    const findOne = jest.spyOn(SanctionsScreening, 'findOne').mockReturnValue(chain({ result: 'no_match', screenedAt: now }));
    expect(await rules.screeningGate('client', subject, { now })).toMatchObject({ ok: true });
    expect(findOne).toHaveBeenCalledTimes(1);
  });
});

describe('SanctionsScreening records cannot be changed', () => {
  const record = () => new SanctionsScreening({
    subjectType: 'trainer',
    subjectModel: 'Trainer',
    subject,
    names: [{ name: 'Mohamed Ali' }],
    result: 'no_match'
  });

  it.each([
    ['updateOne', () => SanctionsScreening.updateOne({ subject }, { $set: { result: 'match' } })],
    ['findOneAndUpdate', () => SanctionsScreening.findOneAndUpdate({ subject }, { $set: { result: 'match' } })],
    ['deleteOne', () => SanctionsScreening.deleteOne({ subject })],
    ['deleteMany', () => SanctionsScreening.deleteMany({})],
    ['findOneAndDelete', () => SanctionsScreening.findOneAndDelete({ subject })]
  ])('refuses %s', async (_, run) => {
    await expect(run()).rejects.toThrow('cannot be changed or deleted');
  });

  it('refuses saving a record that already exists', async () => {
    const doc = record();
    doc.isNew = false;
    doc.result = 'match';
    await expect(doc.save()).rejects.toThrow('cannot be changed or deleted');
  });

  it('requires a cleared reason at the model level too', async () => {
    const doc = record();
    doc.result = 'cleared';
    await expect(doc.validate()).rejects.toThrow('Explain why the possible match was cleared');
  });

  it('is marked append-only for the backup restore, with a fixed collection name', () => {
    expect(SanctionsScreening.appendOnly).toBe(true);
    expect(SanctionsScreening.exportSelect).toBe('+evidence.storageKey');
    expect(SanctionsScreening.collection.collectionName).toBe(SanctionsScreening.COLLECTION);
  });

  it('keeps the evidence folder absolute even when configured as relative', () => {
    const storage = require('../utils/screeningEvidenceStorage');
    const before = process.env.SCREENING_EVIDENCE_DIR;
    process.env.SCREENING_EVIDENCE_DIR = 'private_uploads/screenings';
    try {
      expect(require('path').isAbsolute(storage.storageDir())).toBe(true);
    } finally {
      if (before === undefined) delete process.env.SCREENING_EVIDENCE_DIR;
      else process.env.SCREENING_EVIDENCE_DIR = before;
    }
  });
});
