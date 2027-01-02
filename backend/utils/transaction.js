const mongoose = require('mongoose');

// Runs work(session) in a transaction. A standalone MongoDB server (no
// replica set) cannot run transactions; the work then runs without a session,
// still protected by the conditional updates it makes.
const withTransaction = async work => {
  let session;
  try {
    session = await mongoose.startSession();
  } catch (error) {
    return work(undefined);
  }
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (error) {
    const message = String(error?.message || '');
    if (error?.code === 20 || /replica set|Transaction numbers/i.test(message)) {
      return work(undefined);
    }
    throw error;
  } finally {
    await session.endSession();
  }
};

module.exports = { withTransaction };
