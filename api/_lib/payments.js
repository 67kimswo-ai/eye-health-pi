// ── Shared U2A (user → app) payment logic ───────────────
const { redis } = require('./db');
const { piServer } = require('./pi');
const { PREMIUM, grantPremium } = require('./users');

async function fetchPayment(paymentId) {
  if (!paymentId || typeof paymentId !== 'string') throw httpError(400, 'paymentId is missing');
  const { data } = await piServer.get(`/v2/payments/${encodeURIComponent(paymentId)}`);
  return data;
}

// Verify against Pi server data that this is a premium subscription payment
function assertPremiumPayment(payment, uid) {
  if (uid && payment.user_uid !== uid)         throw httpError(403, 'This payment does not belong to you');
  if (payment.direction !== 'user_to_app')      throw httpError(400, 'Invalid payment direction');
  if (Number(payment.amount) !== PREMIUM.amount) throw httpError(400, 'Invalid payment amount');
  if (payment.metadata?.plan !== PREMIUM.plan)   throw httpError(400, 'Unknown product');
}

// Complete the payment + grant premium (once per payment)
async function completeAndGrant(payment, txid) {
  const { data: completed } = await piServer.post(
    `/v2/payments/${encodeURIComponent(payment.identifier)}/complete`, { txid },
  );
  const first = await redis.set(`premium:payment:${payment.identifier}`, txid, { nx: true });
  let premiumUntil = null;
  if (first) premiumUntil = await grantPremium(payment.user_uid);
  return { payment: completed, premiumUntil };
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function sendError(res, err, fallback) {
  const status = err.status || err.response?.status || 500;
  console.error(fallback, err.response?.data || err.message);
  res.status(status >= 400 && status < 600 ? status : 500).json({ error: err.status ? err.message : fallback });
}

module.exports = { fetchPayment, assertPremiumPayment, completeAndGrant, sendError };
