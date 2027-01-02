// deployment/scripts/offsite-backup.sh, run against a fake rclone that
// records what it is asked to do.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.resolve(__dirname, '../../deployment/scripts/offsite-backup.sh');

const FAKE_RCLONE = `#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
case "$1" in
  lsf)
    if [[ "$*" == *"--dirs-only"* ]]; then printf '2026-01-01/\\n%s/\\nnot-a-date/\\n' "$(date -u +%F)"; else printf '%s' "$FAKE_LISTING"; fi ;;
esac
if [ -n "$FAKE_FAIL" ] && [[ "$*" == *"$FAKE_FAIL"* ]]; then echo "fake failure" >&2; exit 1; fi
exit 0
`;

let root;
const setup = ({ recentBackup = true } = {}) => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'offsite-'));
  const backups = path.join(root, 'backend', 'backups');
  fs.mkdirSync(backups, { recursive: true });
  fs.mkdirSync(path.join(root, 'backend', 'private_uploads', 'network-applications'), { recursive: true });
  const backup = path.join(backups, 'backup-auto-2027-01-02T02-30-00-000Z.zip');
  fs.writeFileSync(backup, 'zip');
  if (!recentBackup) {
    const old = new Date(Date.now() - 5 * 24 * 3600 * 1000);
    fs.utimesSync(backup, old, old);
  }
  fs.writeFileSync(path.join(root, 'rclone'), FAKE_RCLONE, { mode: 0o755 });
};
const run = (env = {}) => {
  const log = path.join(root, 'calls.log');
  const result = spawnSync('bash', [SCRIPT], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      APP_DIR: root,
      RCLONE: path.join(root, 'rclone'),
      FAKE_LOG: log,
      FAKE_LISTING: 'backup-auto-2027-01-01T02-30-00-000Z.zip\nbackup-auto-2027-01-02T02-30-00-000Z.zip\n',
      FAKE_FAIL: '',
      ...env
    }
  });
  const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : [];
  const statusFile = path.join(root, 'backend', 'backups', 'offsite-status.json');
  const status = fs.existsSync(statusFile) ? JSON.parse(fs.readFileSync(statusFile, 'utf8')) : null;
  return { code: result.status, stdout: result.stdout, stderr: result.stderr, calls, status };
};

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('offsite backup script', () => {
  it('copies the database backups and syncs the files, keeping what is replaced', () => {
    setup();
    const { code, stdout, stderr, calls, status } = run();
    expect(code).toBe(0);
    expect(stdout + stderr).toBe('');
    expect(calls[0]).toMatch(/^copy .*backend\/backups gdrive-crypt:database --include backup-\*\.zip --include backup-\*\.zip\.sha256/);
    const sync = calls.find(call => call.startsWith('sync'));
    expect(sync).toMatch(/private_uploads gdrive-crypt:files\/current\/private_uploads --backup-dir gdrive-crypt:files\/archive\/\d{4}-\d{2}-\d{2}\/private_uploads/);
    // uploads/ does not exist here: it is skipped, not an error.
    expect(calls.some(call => call.includes('files/current/uploads'))).toBe(false);
    expect(status).toMatchObject({ ok: true, databaseCopies: 2, latestDatabaseCopy: 'backup-auto-2027-01-02T02-30-00-000Z.zip', keepDays: 90 });
    expect(fs.statSync(path.join(root, 'backend', 'backups', 'offsite-status.json')).mode & 0o777).toBe(0o600);
  });

  it('removes only what is older than the kept days: old database copies and old archive days', () => {
    setup();
    const { calls } = run({ OFFSITE_KEEP_DAYS: '90' });
    expect(calls).toContain('delete gdrive-crypt:database --min-age 90d --retries 3 --low-level-retries 10 -q');
    const purges = calls.filter(call => call.startsWith('purge'));
    expect(purges).toEqual(['purge gdrive-crypt:files/archive/2026-01-01 --retries 3 --low-level-retries 10 -q']);
  });

  it('prunes nothing, and reports it, when the daily database backup stopped', () => {
    setup({ recentBackup: false });
    const { code, stderr, calls, status } = run();
    expect(code).toBe(1);
    expect(calls.some(call => call.startsWith('delete') || call.startsWith('purge'))).toBe(false);
    expect(stderr).toContain('is the daily backup running');
    expect(status).toMatchObject({ ok: false, databaseCopies: 2 });
  });

  it('fails loudly, with the reason in the status, when a copy fails', () => {
    setup();
    const { code, stderr, status } = run({ FAKE_FAIL: 'copy' });
    expect(code).toBe(1);
    expect(stderr).toContain('GreenDye offsite backup FAILED');
    expect(stderr).toContain('fake failure');
    expect(status).toMatchObject({ ok: false, message: 'the database backups could not be copied' });
  });

  it('fails when nothing is on Google Drive, and when rclone is missing', () => {
    setup();
    expect(run({ FAKE_LISTING: '' }).status).toMatchObject({ ok: false, message: 'no database backup is on Google Drive' });
    const missing = run({ RCLONE: path.join(root, 'no-such-rclone') });
    expect(missing.status).toMatchObject({ ok: false, message: expect.stringContaining('rclone is not installed') });
  });

  it('refuses a wrong number of days', () => {
    setup();
    expect(run({ OFFSITE_KEEP_DAYS: 'ninety' }).status).toMatchObject({ ok: false, message: expect.stringContaining('whole number') });
  });
});
