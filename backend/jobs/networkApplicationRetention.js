// Deletes rejected "Join our network" applications, with their files,
// twelve months after the rejection (the purgeAfter date set then).

const NetworkApplication = require('../models/NetworkApplication');
const { removeApplicationFiles } = require('../utils/networkApplicationStorage');
const logger = require('../utils/logger');

const DAY_MS = 24 * 60 * 60 * 1000;

const purgeExpiredApplications = async (now = new Date()) => {
  const expired = await NetworkApplication.find({ status: 'rejected', purgeAfter: { $lte: now } })
    .select('+cv.storageKey +certificates.storageKey')
    .limit(500);
  let deleted = 0;
  for (const application of expired) {
    try {
      removeApplicationFiles(application);
      const result = await NetworkApplication.deleteOne({
        _id: application._id,
        status: 'rejected',
        purgeAfter: { $lte: now }
      });
      deleted += result.deletedCount || 0;
    } catch (error) {
      logger.error('network_application.purge_failed', { id: String(application._id), message: error.message });
    }
  }
  if (deleted) logger.info('network_application.purged', { count: deleted });
  return deleted;
};

// Runs once shortly after start, then every day. The timer does not keep
// the process alive during shutdown.
const startRetentionJob = () => {
  const run = () => purgeExpiredApplications().catch(error =>
    logger.error('network_application.purge_failed', { message: error.message }));
  const first = setTimeout(run, 60 * 1000);
  const daily = setInterval(run, DAY_MS);
  first.unref();
  daily.unref();
  return { first, daily };
};

module.exports = { purgeExpiredApplications, startRetentionJob };
