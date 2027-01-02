// Database backups: mongodump into a zip kept in backend/backups (where the
// admin Backup page lists them), checked against the live database before it
// is kept, with its SHA-256 beside it. The MongoDB tools get the connection
// string from a private config file, not the command line, so other users of
// the server cannot read it from the process list.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const archiver = require('archiver');
const mongoose = require('mongoose');

const fsp = fs.promises;
const BACKUP_DIR = path.join(__dirname, '..', 'backups');
const AUTO_PREFIX = 'backup-auto-';
const DEFAULT_KEEP = 14;

const run = (command, args) => new Promise((resolve, reject) => {
  const child = spawn(command, args);
  let stderr = '';
  child.stderr.on('data', data => { stderr += data.toString(); });
  child.on('error', reject);
  child.on('close', code => (code === 0
    ? resolve()
    : reject(new Error(`${command} exited with code ${code}: ${stderr.trim().slice(-500)}`))));
});

// Runs mongodump or mongorestore with the connection string in a config
// file readable by this user only, removed as soon as the tool ends.
const runMongoTool = async (command, args, uri = process.env.MONGODB_URI) => {
  if (!uri) throw new Error('MONGODB_URI is not set');
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'greendye-mongo-'));
  const config = path.join(dir, 'tool.yaml');
  try {
    await fsp.writeFile(config, `uri: ${JSON.stringify(uri)}\n`, { mode: 0o600 });
    await run(command, [`--config=${config}`, ...args]);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
};

// Every collection of the database must be in the dump, and a collection
// with documents must not be dumped empty.
const checkDump = async (dumpDir, db) => {
  const folder = path.join(dumpDir, db.databaseName);
  const files = new Set(await fsp.readdir(folder));
  const collections = (await db.listCollections({}, { nameOnly: true }).toArray())
    .filter(item => item.type !== 'view' && !item.name.startsWith('system.'))
    .map(item => item.name)
    .sort();
  const missing = [];
  const empty = [];
  let documents = 0;
  for (const name of collections) {
    if (!files.has(`${name}.bson`)) {
      missing.push(name);
      continue;
    }
    const count = await db.collection(name).estimatedDocumentCount();
    documents += count;
    const { size } = await fsp.stat(path.join(folder, `${name}.bson`));
    if (count > 0 && size === 0) empty.push(name);
  }
  if (missing.length || empty.length) {
    throw new Error(`The backup is incomplete. Missing: ${missing.join(', ') || 'none'}. Empty: ${empty.join(', ') || 'none'}.`);
  }
  return { collections: collections.length, documents };
};

const zipFolder = (from, to) => new Promise((resolve, reject) => {
  const output = fs.createWriteStream(to, { mode: 0o600 });
  const archive = archiver('zip', { zlib: { level: 9 } });
  output.on('close', resolve);
  output.on('error', reject);
  archive.on('error', reject);
  archive.pipe(output);
  archive.directory(from, false);
  archive.finalize();
});

const hashFile = file => new Promise((resolve, reject) => {
  const hash = crypto.createHash('sha256');
  fs.createReadStream(file).on('error', reject).on('data', chunk => hash.update(chunk)).on('end', () => resolve(hash.digest('hex')));
});

// Creates <prefix><time>.zip and <prefix><time>.zip.sha256 in dir. Nothing
// is left behind when a step fails.
const createBackup = async ({ prefix = 'backup-', dir = BACKUP_DIR, now = new Date(), db = mongoose.connection.db } = {}) => {
  if (!db) throw new Error('The database is not connected');
  await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
  const name = `${prefix}${now.toISOString().replace(/[:.]/g, '-')}`;
  const work = path.join(dir, `${name}.part`);
  const zipPath = path.join(dir, `${name}.zip`);
  let done = false;
  try {
    await runMongoTool('mongodump', [`--out=${work}`]);
    const check = await checkDump(work, db);
    await zipFolder(work, `${zipPath}.part`);
    await fsp.rename(`${zipPath}.part`, zipPath);
    const sha256 = await hashFile(zipPath);
    await fsp.writeFile(`${zipPath}.sha256`, `${sha256}  ${name}.zip\n`, { mode: 0o600 });
    const { size } = await fsp.stat(zipPath);
    done = true;
    return { filename: `${name}.zip`, size, sha256, ...check };
  } finally {
    await fsp.rm(work, { recursive: true, force: true });
    await fsp.rm(`${zipPath}.part`, { force: true });
    // A backup that did not finish must not be listed as one.
    if (!done) {
      await fsp.rm(zipPath, { force: true });
      await fsp.rm(`${zipPath}.sha256`, { force: true });
    }
  }
};

// Keeps the newest `keep` automatic backups; backups made from the admin
// page are never removed here.
const pruneBackups = async ({ dir = BACKUP_DIR, prefix = AUTO_PREFIX, keep = DEFAULT_KEEP } = {}) => {
  const names = (await fsp.readdir(dir)).filter(name => name.startsWith(prefix) && name.endsWith('.zip')).sort().reverse();
  const removed = names.slice(keep);
  for (const name of removed) {
    await fsp.rm(path.join(dir, name), { force: true });
    await fsp.rm(path.join(dir, `${name}.sha256`), { force: true });
  }
  return removed;
};

// The last run of deployment/scripts/offsite-backup.sh (the encrypted copy
// on Google Drive), or null when it never ran. stale: older than two days.
const OFFSITE_STATUS = 'offsite-status.json';
const readOffsiteStatus = async (dir = BACKUP_DIR, now = Date.now()) => {
  let status;
  try {
    status = JSON.parse(await fsp.readFile(path.join(dir, OFFSITE_STATUS), 'utf8'));
  } catch (_error) {
    return null;
  }
  if (!status || typeof status !== 'object') return null;
  const finished = Date.parse(status.finishedAt);
  return {
    ok: status.ok === true,
    finishedAt: Number.isNaN(finished) ? null : new Date(finished).toISOString(),
    message: String(status.message || '').slice(0, 400),
    databaseCopies: Number.isFinite(status.databaseCopies) ? status.databaseCopies : 0,
    latestDatabaseCopy: String(status.latestDatabaseCopy || '').slice(0, 200),
    keepDays: Number.isFinite(status.keepDays) ? status.keepDays : null,
    stale: Number.isNaN(finished) || now - finished > 2 * 24 * 60 * 60 * 1000
  };
};

module.exports = { AUTO_PREFIX, BACKUP_DIR, DEFAULT_KEEP, OFFSITE_STATUS, checkDump, createBackup, pruneBackups, readOffsiteStatus, runMongoTool };
