// ── /api/rewards/give ────────────────────────────
// Reward for finishing an exercise or the vision test
//  - User:   verified on the server via accessToken (client uid ignored)
//  - Amount: taken from the server REWARDS table (client amount ignored)
//  - Dupes:  atomic once-per-day claim via Redis SADD
//  - Payout: real A2U via pi-backend when PI_WALLET_PRIVATE_SEED + Redis are set
//            (otherwise only recorded in the app)
// ─────────────────────────────────────────────────
const { redis, isPersistent } = require('../_lib/db');
const { requireUser, getPiSdk } = require('../_lib/pi');
const {
  REWARDS, loadUser, completedToday, claimToday, releaseClaim, addTotalPi,
} = require('../_lib/users');

const a2uEnabled = () =>
  process.env.A2U_ENABLED !== 'false' && isPersistent && !!getPiSdk();

// Resolve this user's incomplete A2U payments (they block new payments)
async function resolveIncomplete(sdk, uid) {
  const list = await sdk.getIncompleteServerPayments();
  for (const p of list || []) {
    if (p.user_uid !== uid) continue;
    const txid = p.transaction?.txid;
    try {
      if (txid) {
        await sdk.completePayment(p.identifier, txid);
        console.log(`♻️ Completed incomplete A2U: ${p.identifier}`);
      } else {
        await sdk.cancelPayment(p.identifier);
        console.log(`♻️ Cancelled incomplete A2U: ${p.identifier}`);
      }
    } catch (e) {
      console.warn('Failed to resolve incomplete A2U:', p.identifier, e.response?.data || e.message);
    }
  }
}

async function payoutA2U(uid, amount, memo, exerciseId) {
  const sdk  = getPiSdk();
  const lock = `lock:a2u:${uid}`;
  if (!(await redis.set(lock, '1', { nx: true, ex: 60 }))) {
    const err = new Error('A previous reward is still being processed. Please try again shortly.');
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
      // The blockchain transfer is done, so the reward stands. resolveIncomplete completes it next time.
      console.warn('A2U complete failed (transfer already sent):', paymentId, e.response?.data || e.message);
    }
    return { paymentId, txid };
  } catch (e) {
    if (!txid) {
      // Failed before sending → cancel payment and rethrow (caller releases the claim)
      if (paymentId) {
        try { await sdk.cancelPayment(paymentId); } catch (_) { /* cleaned up by the next resolveIncomplete */ }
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
  if (!amount) return res.status(400).json({ error: 'Unknown reward item' });

  await loadUser(uid, username);

  if (!(await claimToday(uid, exerciseId)))
    return res.status(400).json({ error: 'You already completed this item today' });

  const memo = String(req.body?.memo || 'Eye health activity reward').slice(0, 100);
  let payout = { mode: 'recorded' };

  if (a2uEnabled()) {
    try {
      const { paymentId, txid } = await payoutA2U(uid, amount, memo, exerciseId);
      payout = { mode: 'a2u', paymentId, txid };
      console.log(`✅ A2U payout: ${username} +π${amount} (${paymentId})`);
    } catch (e) {
      console.error('A2U payout failed:', e.response?.data || e.message);
      if (e.notSent || e.retryable) {
        await releaseClaim(uid, exerciseId);
        return res.status(502).json({ error: e.retryable ? e.message : 'Pi payout failed. Please try again shortly.' });
      }
      // Error after sending → reward stands
      payout = { mode: 'a2u', pending: true };
    }
  }

  const totalPi = await addTotalPi(uid, amount);
  console.log(`🎁 Reward recorded: ${username} +π${amount} (total π${totalPi}, ${payout.mode})`);

  res.status(200).json({
    success:   true,
    reward:    amount,
    totalPi,
    completed: await completedToday(uid),
    payout,
  });
};
