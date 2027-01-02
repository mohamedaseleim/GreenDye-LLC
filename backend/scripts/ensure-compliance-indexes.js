// Creates the indexes of the compliance records. Production starts with
// autoIndex off, so new indexes are created here, once per deployment that
// adds them. Safe to run again: existing indexes are left as they are.
// The ten-year expiry of refusal counts is checked at the end.

require('dotenv').config();
const mongoose = require('mongoose');
const SanctionsScreening = require('../models/SanctionsScreening');
const ComplianceRefusal = require('../models/ComplianceRefusal');
const ComplianceReview = require('../models/ComplianceReview');
const ScreeningRun = require('../models/ScreeningRun');
const ScreeningAlert = require('../models/ScreeningAlert');

const describe = index =>
  `${JSON.stringify(index.key)}${index.expireAfterSeconds ? ` expires after ${index.expireAfterSeconds}s` : ''}`;

(async () => {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  for (const Model of [SanctionsScreening, ComplianceRefusal, ComplianceReview, ScreeningRun, ScreeningAlert]) {
    await Model.createIndexes();
    const indexes = await Model.collection.indexes();
    console.log(`${Model.modelName}: ${indexes.map(describe).join(', ')}`);
  }
  const ttl = (await ComplianceRefusal.collection.indexes()).find(index => index.key.at === 1);
  if (!ttl || ttl.expireAfterSeconds !== ComplianceRefusal.TEN_YEARS_SECONDS) {
    throw new Error('The ten-year expiry index of ComplianceRefusal is missing or different');
  }
  const runTtl = (await ScreeningRun.collection.indexes()).find(index => index.key.finishedAt === 1);
  if (!runTtl || runTtl.expireAfterSeconds !== ScreeningRun.TEN_YEARS_SECONDS) {
    throw new Error('The ten-year expiry index of ScreeningRun is missing or different');
  }
  const lock = (await ScreeningRun.collection.indexes()).find(index => index.key.lock === 1);
  if (!lock || !lock.unique) throw new Error('The one-run-at-a-time index of ScreeningRun is missing');
  console.log('OK: refusal counts and screening runs expire after ten years; one screening run at a time');
  await mongoose.disconnect();
})().catch(async error => {
  console.error('FAILED:', error.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
