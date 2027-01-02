jest.mock('child_process', () => ({ spawn: jest.fn() }));

const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { spawn } = require('child_process');
const backup = require('../utils/databaseBackup');

const URI = 'mongodb://user:secret@localhost:27017/greendye?authSource=admin';
let dir;
let seenConfig;

// A fake mongodump: reads the config file it is given, then writes one
// .bson file per collection listed in `dumped`.
const fakeTool = ({ dumped = { users: 'abc', certificates: 'def', empty: '' }, code = 0 } = {}) => (command, args) => {
  const child = new EventEmitter();
  child.stderr = new EventEmitter();
  const config = args.find(arg => arg.startsWith('--config=')).slice(9);
  seenConfig = { command, args, text: fs.readFileSync(config, 'utf8'), mode: fs.statSync(config).mode & 0o777, file: config };
  const out = args.find(arg => arg.startsWith('--out='));
  if (out && code === 0) {
    const folder = path.join(out.slice(6), 'greendye');
    fs.mkdirSync(folder, { recursive: true });
    for (const [name, body] of Object.entries(dumped)) fs.writeFileSync(path.join(folder, `${name}.bson`), body);
  }
  setImmediate(() => {
    if (code) child.stderr.emit('data', 'Failed: connection refused');
    child.emit('close', code);
  });
  return child;
};

const db = (counts = { users: 2, certificates: 10, empty: 0 }) => ({
  databaseName: 'greendye',
  listCollections: () => ({ toArray: async () => [...Object.keys(counts).map(name => ({ name, type: 'collection' })), { name: 'system.views', type: 'collection' }, { name: 'a_view', type: 'view' }] }),
  collection: name => ({ estimatedDocumentCount: async () => counts[name] })
});

beforeEach(() => {
  process.env.MONGODB_URI = URI;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-test-'));
  spawn.mockReset();
  seenConfig = null;
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('createBackup', () => {
  it('dumps, checks and zips the database, with its checksum, and leaves nothing else', async () => {
    spawn.mockImplementation(fakeTool());
    const result = await backup.createBackup({ dir, db: db(), prefix: 'backup-auto-', now: new Date('2027-01-03T02:30:00Z') });

    expect(result).toMatchObject({ filename: 'backup-auto-2027-01-03T02-30-00-000Z.zip', collections: 3, documents: 12 });
    expect(result.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(fs.readdirSync(dir).sort()).toEqual(['backup-auto-2027-01-03T02-30-00-000Z.zip', 'backup-auto-2027-01-03T02-30-00-000Z.zip.sha256']);
    expect(fs.readFileSync(path.join(dir, `${result.filename}.sha256`), 'utf8')).toBe(`${result.sha256}  ${result.filename}\n`);
    expect(fs.statSync(path.join(dir, result.filename)).size).toBe(result.size);
  });

  it('gives the connection string in a private config file, never on the command line, and removes the file', async () => {
    spawn.mockImplementation(fakeTool());
    await backup.createBackup({ dir, db: db() });
    expect(seenConfig.command).toBe('mongodump');
    expect(seenConfig.args.join(' ')).not.toContain('secret');
    expect(seenConfig.args.some(arg => arg.startsWith('--uri'))).toBe(false);
    expect(seenConfig.text).toBe(`uri: ${JSON.stringify(URI)}\n`);
    expect(seenConfig.mode).toBe(0o600);
    expect(fs.existsSync(seenConfig.file)).toBe(false);
  });

  it('refuses a dump that misses a collection or dumped one with documents empty', async () => {
    spawn.mockImplementation(fakeTool({ dumped: { users: 'abc', empty: '' } }));
    await expect(backup.createBackup({ dir, db: db() })).rejects.toThrow('Missing: certificates. Empty: none.');
    spawn.mockImplementation(fakeTool({ dumped: { users: '', certificates: 'def', empty: '' } }));
    await expect(backup.createBackup({ dir, db: db() })).rejects.toThrow('Missing: none. Empty: users.');
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('reports a failed mongodump and keeps nothing', async () => {
    spawn.mockImplementation(fakeTool({ code: 1 }));
    await expect(backup.createBackup({ dir, db: db() })).rejects.toThrow('mongodump exited with code 1: Failed: connection refused');
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('removes the backup when its checksum cannot be written', async () => {
    spawn.mockImplementation(fakeTool());
    const realWrite = fs.promises.writeFile;
    const spy = jest.spyOn(fs.promises, 'writeFile').mockImplementation((file, ...rest) => (
      String(file).endsWith('.sha256') ? Promise.reject(new Error('ENOSPC: no space left on device')) : realWrite(file, ...rest)
    ));
    await expect(backup.createBackup({ dir, db: db() })).rejects.toThrow('ENOSPC');
    spy.mockRestore();
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('needs a connection string', async () => {
    delete process.env.MONGODB_URI;
    await expect(backup.createBackup({ dir, db: db() })).rejects.toThrow('MONGODB_URI is not set');
  });
});

describe('pruneBackups', () => {
  it('keeps the newest automatic backups and never removes the ones made from the admin page', async () => {
    const names = [];
    for (let day = 1; day <= 16; day += 1) {
      const name = `backup-auto-2027-01-${String(day).padStart(2, '0')}T02-30-00-000Z.zip`;
      names.push(name);
      fs.writeFileSync(path.join(dir, name), 'x');
      fs.writeFileSync(path.join(dir, `${name}.sha256`), 'x');
    }
    fs.writeFileSync(path.join(dir, 'backup-2026-12-01T10-00-00-000Z.zip'), 'manual');

    const removed = await backup.pruneBackups({ dir, keep: 14 });
    expect(removed).toEqual([names[1], names[0]]);
    const left = fs.readdirSync(dir);
    expect(left.filter(name => name.endsWith('.zip'))).toHaveLength(15);
    expect(left).toContain('backup-2026-12-01T10-00-00-000Z.zip');
    expect(left).not.toContain(`${names[0]}.sha256`);
  });
});

describe('offsite status', () => {
  const write = (folder, value) => fs.writeFileSync(path.join(folder, backup.OFFSITE_STATUS), typeof value === 'string' ? value : JSON.stringify(value));

  it('reads the last run of the Google Drive copy, and says when it is older than two days', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'offsite-status-'));
    expect(await backup.readOffsiteStatus(folder)).toBeNull();
    write(folder, { ok: true, finishedAt: '2027-01-02T03:00:10Z', message: 'copied to Google Drive', databaseCopies: 12, latestDatabaseCopy: 'backup-auto-x.zip', keepDays: 90 });
    const now = Date.parse('2027-01-03T10:00:00Z');
    expect(await backup.readOffsiteStatus(folder, now)).toMatchObject({ ok: true, databaseCopies: 12, keepDays: 90, stale: false, finishedAt: '2027-01-02T03:00:10.000Z' });
    expect((await backup.readOffsiteStatus(folder, now + 3 * 24 * 3600 * 1000)).stale).toBe(true);
    write(folder, '{not json');
    expect(await backup.readOffsiteStatus(folder)).toBeNull();
    fs.rmSync(folder, { recursive: true, force: true });
  });
});
