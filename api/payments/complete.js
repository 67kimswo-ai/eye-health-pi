// ── /api/payments/complete ────────────────────────
const { requireUser } = require('../_lib/pi');
const { fetchPayment, assertPremiumPayment, completeAndGrant, sendError } = require('../_lib/payments');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const piUser = await requireUser(req, res);
  if (!piUser) return;

  const { paymentId, txid } = req.body || {};
  if (!txid) return res.status(400).json({ error: 'txid 가 없습니다' });

  try {
    const payment = await fetchPayment(paymentId);
    assertPremiumPayment(payment, piUser.uid);
    const result = await completeAndGrant(payment, txid);
    res.status(200).json({ success: true, ...result });
  } catch (err) {
    sendError(res, err, '결제 완료 처리 실패');
  }
};
