// ── /api/rewards/give ────────────────────────────
// 운동/시력측정 완료 보상
//  - 사용자: accessToken 으로 서버에서 확인 (클라이언트 uid 무시)
//  - 금액:   서버 REWARDS 표에서 결정 (클라이언트 amount 무시)
//  - 중복:   Redis SADD 로 하루 1회 원자적 선점
//  - 지급:   PI_WALLET_PRIVATE_SEED + Redis 설정 시 pi-backend 로 A2U 실지급
//            (미설정 시 앱 내 누적 기록만)
// ─────────────────────────────────────────────────
const { redis, isPersistent } = require('../_lib/db');
const { requireUser, getPiSdk } = require('../_lib/pi');
const {
  REWARDS, loadUser, completedToday, claimToday, releaseClaim, addTotalPi,
} = require('../_lib/users');

const a2uEnabled = () =>
  process.env.A2U_ENABLED !== 'false' && isPersistent && !!getPiSdk();

// 이 사용자의 미완료 A2U 결제 정리 (남아 있으면 새 결제 생성이 막힘)
async function resolveIncomplete(sdk, uid) {
  const list = await sdk.getIncompleteServerPayments();
  for (const p of list || []) {
    if (p.user_uid !== uid) continue;
    const txid = p.transaction?.txid;
    try {
      if (txid) {
        await sdk.completePayment(p.identifier, txid);
        console.log(`♻️ 미완료 A2U 완료 처리: ${p.identifier}`);
      } else {
        await sdk.cancelPayment(p.identifier);
        console.log(`♻️ 미완료 A2U 취소: ${p.identifier}`);
      }
    } catch (e) {
      console.warn('미완료 A2U 정리 실패:', p.identifier, e.response?.data || e.message);
    }
  }
}

async function payoutA2U(uid, amount, memo, exerciseId) {
  const sdk  = getPiSdk();
  const lock = `lock:a2u:${uid}`;
  if (!(await redis.set(lock, '1', { nx: true, ex: 60 }))) {
    const err = new Error('이전 보상 지급이 처리 중입니다. 잠시 후 다시 시도해 주세요.');
    err.retryable = true;
    throw err;
  }

  let paymentId, txid;
  try {
    await resolveIncomplete(sdk, uid);

    paymentId = await sdk.createPayment({
      amount, memo, uid, metadata: { type: 'reward', exerciseId: String(exerciseId) },
    });
    await redis.hset(`payout:${paymentId}`, { uid, amount, exerciseId: String(exerciseId), status: 'created', at: Date.now() });

    txid = await sdk.submitPayment(paymentId);
    await redis.hset(`payout:${paymentId}`, { status: 'submitted', txid });

    try {
      await sdk.completePayment(paymentId, txid);
      await redis.hset(`payout:${paymentId}`, { status: 'completed' });
    } catch (e) {
      // 블록체인 전송은 끝났으므로 보상은 유효. 다음 지급 때 resolveIncomplete 가 완료 처리.
      console.warn('A2U complete 실패 (전송은 완료됨):', paymentId, e.response?.data || e.message);
    }
    return { paymentId, txid };
  } catch (e) {
    if (!txid) {
      // 전송 전 실패 → 결제 취소 후 오류 전달 (보상 선점은 호출자가 해제)
      if (paymentId) {
        try { await sdk.cancelPayment(paymentId); } catch (_) { /* 다음 resolveIncomplete 에서 정리 */ }
        await redis.hset(`payout:${paymentId}`, { status: 'cancelled' });
      }
      e.notSent = true;
    }
    throw e;
  } finally {
    await redis.del(lock);
  }
}

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const piUser = await requireUser(req, res);
  if (!piUser) return;
  const { uid, username } = piUser;

  const exerciseId = req.body?.exerciseId;
  const amount = REWARDS[String(exerciseId)];
  if (!amount) return res.status(400).json({ error: '알 수 없는 보상 항목입니다' });

  await loadUser(uid, username);

  if (!(await claimToday(uid, exerciseId)))
    return res.status(400).json({ error: '오늘 이미 완료한 항목입니다' });

  const memo = String(req.body?.memo || '눈 건강 활동 보상').slice(0, 100);
  let payout = { mode: 'recorded' };

  if (a2uEnabled()) {
    try {
      const { paymentId, txid } = await payoutA2U(uid, amount, memo, exerciseId);
      payout = { mode: 'a2u', paymentId, txid };
      console.log(`✅ A2U 지급: ${username} +π${amount} (${paymentId})`);
    } catch (e) {
      console.error('A2U 지급 실패:', e.response?.data || e.message);
      if (e.notSent || e.retryable) {
        await releaseClaim(uid, exerciseId);
        return res.status(502).json({ error: e.retryable ? e.message : 'Pi 지급에 실패했습니다. 잠시 후 다시 시도해 주세요.' });
      }
      // 전송 후 오류 → 보상은 유효
      payout = { mode: 'a2u', pending: true };
    }
  }

  const totalPi = await addTotalPi(uid, amount);
  console.log(`🎁 보상 기록: ${username} +π${amount} (누적 π${totalPi}, ${payout.mode})`);

  res.status(200).json({
    success:   true,
    reward:    amount,
    totalPi,
    completed: await completedToday(uid),
    payout,
  });
};
