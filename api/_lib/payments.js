// ── U2A(사용자 → 앱) 결제 공통 로직 ───────────────
const { redis } = require('./db');
const { piServer } = require('./pi');
const { PREMIUM, grantPremium } = require('./users');

async function fetchPayment(paymentId) {
  if (!paymentId || typeof paymentId !== 'string') throw httpError(400, 'paymentId 가 없습니다');
  const { data } = await piServer.get(`/v2/payments/${encodeURIComponent(paymentId)}`);
  return data;
}

// 프리미엄 구독 결제인지 서버 측 결제 정보로 검증
function assertPremiumPayment(payment, uid) {
  if (uid && payment.user_uid !== uid)         throw httpError(403, '본인 결제가 아닙니다');
  if (payment.direction !== 'user_to_app')      throw httpError(400, '잘못된 결제 방향입니다');
  if (Number(payment.amount) !== PREMIUM.amount) throw httpError(400, '결제 금액이 올바르지 않습니다');
  if (payment.metadata?.plan !== PREMIUM.plan)   throw httpError(400, '알 수 없는 상품입니다');
}

// 완료 처리 + 프리미엄 부여 (같은 결제로 중복 부여 방지)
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
