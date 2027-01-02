// Every index is declared once, so Mongoose prints no duplicate-index
// warning and no option (expiry, uniqueness) is silently dropped.
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const dir = path.join(__dirname, '..', 'models');
fs.readdirSync(dir).filter(file => file.endsWith('.js')).forEach(file => require(path.join(dir, file)));

const indexesOf = name => mongoose.model(name).schema.indexes();
const find = (name, key) => indexesOf(name).filter(([fields]) => JSON.stringify(fields) === JSON.stringify(key));

describe('model indexes', () => {
  it.each(mongoose.modelNames())('%s declares each index once', name => {
    const keys = indexesOf(name).map(([fields]) => JSON.stringify(fields));
    expect(keys.filter((key, i) => keys.indexOf(key) !== i)).toEqual([]);
  });

  it('keeps the options of the indexes that were declared twice', () => {
    expect(find('ActivityLog', { createdAt: 1 })).toEqual([[{ createdAt: 1 }, expect.objectContaining({ expireAfterSeconds: 7776000 })]]);
    expect(find('FailedLoginAttempt', { createdAt: 1 })).toEqual([[{ createdAt: 1 }, expect.objectContaining({ expireAfterSeconds: 2592000 })]]);
    expect(find('Certificate', { certificateId: 1 })[0][1]).toMatchObject({ unique: true });
    expect(find('Certificate', { credentialReference: 1 })).toEqual([[{ credentialReference: 1 }, expect.objectContaining({
      name: 'credentialReference_unique_v1', unique: true, partialFilterExpression: { credentialReference: { $type: 'string' } }
    })]]);
    expect(find('Certificate', { user: 1 })).toHaveLength(1);
    expect(find('Media', { uploadedBy: 1 })).toHaveLength(1);
    expect(find('Payment', { transactionId: 1 })[0][1]).toMatchObject({ unique: true, sparse: true });
    expect(find('RefundRequest', { payment: 1 })[0][1]).toMatchObject({ unique: true });
    expect(find('Trainer', { trainerId: 1 })[0][1]).toMatchObject({ unique: true });
    expect(find('Trainer', { user: 1 })[0][1]).toMatchObject({ unique: true });
  });
});

describe('certificate reference query', () => {
  it('states the string type, so MongoDB can use the partial unique index', () => {
    const Certificate = mongoose.model('Certificate');
    const [[, options]] = find('Certificate', { credentialReference: 1 });
    expect(Certificate.referenceFilter(['GD-1', 'GD-2'])).toEqual({
      credentialReference: { $in: ['GD-1', 'GD-2'], ...options.partialFilterExpression.credentialReference }
    });
  });
});
