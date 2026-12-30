const mongoose = require('mongoose');

// Trainer balances are kept in U.S. dollars, rounded to cents.
const toCents = value => Math.round(Number(value) * 100);
const fromCents = cents => cents / 100;
const roundMoney = value => fromCents(toCents(value));

const isPositiveAmount = value => {
  const number = Number(value);
  return Number.isFinite(number) && toCents(number) > 0 && number <= 1e9;
};

// The company keeps commissionRate percent of the gross amount; the trainer
// gets the rest.
const splitEarning = (grossAmount, commissionRate) => {
  const grossCents = toCents(grossAmount);
  const commissionCents = Math.round((grossCents * Number(commissionRate)) / 100);
  return {
    grossAmount: fromCents(grossCents),
    commissionAmount: fromCents(commissionCents),
    trainerAmount: fromCents(grossCents - commissionCents)
  };
};

// Payout statuses and the changes allowed between them. Completed, failed
// and cancelled are final.
const PAYOUT_TRANSITIONS = Object.freeze({
  pending: ['processing', 'completed', 'failed', 'cancelled'],
  processing: ['completed', 'failed', 'cancelled'],
  completed: [],
  failed: [],
  cancelled: []
});

const canChangePayoutStatus = (from, to) =>
  Boolean(PAYOUT_TRANSITIONS[from]) && PAYOUT_TRANSITIONS[from].includes(to);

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

module.exports = {
  roundMoney,
  isPositiveAmount,
  splitEarning,
  PAYOUT_TRANSITIONS,
  canChangePayoutStatus,
  withTransaction
};
