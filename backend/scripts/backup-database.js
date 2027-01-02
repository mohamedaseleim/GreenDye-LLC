#!/usr/bin/env node
// Daily database backup, run by cron on the server:
//   30 2 * * * cd /home/green/greendye-app/backend && node scripts/backup-database.js
// Writes backups/backup-auto-<time>.zip (checked against the live database,
// with its SHA-256 beside it) and keeps the newest BACKUP_KEEP (default 14).
// It prints nothing when it succeeds, so cron mails only a failure; add
// --verbose to see the result.

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const { AUTO_PREFIX, DEFAULT_KEEP, createBackup, pruneBackups } = require('../utils/databaseBackup');

const verbose = process.argv.includes('--verbose');
const keep = Math.min(Math.max(Number.parseInt(process.env.BACKUP_KEEP, 10) || DEFAULT_KEEP, 1), 365);

(async () => {
  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, serverSelectionTimeoutMS: 15000 });
  const backup = await createBackup({ prefix: AUTO_PREFIX });
  const removed = await pruneBackups({ keep });
  await mongoose.disconnect();
  if (verbose) console.log(JSON.stringify({ ok: true, ...backup, kept: keep, removed }, null, 1));
})().catch(async error => {
  console.error(`GreenDye database backup FAILED at ${new Date().toISOString()}: ${error.message}`);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
