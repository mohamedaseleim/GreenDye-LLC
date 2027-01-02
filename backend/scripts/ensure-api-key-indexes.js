// Creates the indexes of the partner API keys and their usage log.
// Production starts with autoIndex off, so new indexes are created here,
// once per deployment that adds them. Safe to run again.
// The one-key-one-hash rule and the one-year expiry of the log are checked
// at the end.

require('dotenv').config();
const mongoose = require('mongoose');
const ApiKey = require('../models/ApiKey');
const ApiKeyUsage = require('../models/ApiKeyUsage');

const describe = index =>
  `${JSON.stringify(index.key)}${index.unique ? ' unique' : ''}${index.expireAfterSeconds ? ` expires after ${index.expireAfterSeconds}s` : ''}`;

(async () => {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000, autoIndex: false });
  for (const Model of [ApiKey, ApiKeyUsage]) {
    await Model.createIndexes();
    const indexes = await Model.collection.indexes();
    console.log(`${Model.modelName}: ${indexes.map(describe).join(', ')}`);
  }
  const hash = (await ApiKey.collection.indexes()).find(index => index.key.keyHash === 1);
  if (!hash || !hash.unique) throw new Error('The unique key hash index of ApiKey is missing');
  const ttl = (await ApiKeyUsage.collection.indexes()).find(index => index.key.at === 1);
  if (!ttl || ttl.expireAfterSeconds !== ApiKeyUsage.ONE_YEAR_SECONDS) throw new Error('The one-year expiry index of ApiKeyUsage is missing or different');
  console.log('OK: API keys are unique by hash; their usage log is kept for one year');
  await mongoose.disconnect();
})().catch(async error => {
  console.error('FAILED:', error.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
