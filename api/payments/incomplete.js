// ── /api/payments/incomplete ──────────────────────
// Called from Pi.authenticate's onIncompletePaymentFound
// Payments already sent are completed (+ premium); unsent ones are cancelled
// ─────────────────────────────────────────────────
const { requireUser, piServer } = require('../_lib/pi');
const { fetchPayment, assertPremiumPayment, completeAndGrant, sendError } = require('../_lib/payments');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const piUser = await requireUser(req, res);
  if (!piUser) return;

  try {
    // Use the Pi server's payment data, not the object sent by the client
    const payment = await fetchPayment(req.body?.payment?.identifier);
    if (payment.user_uid !== piUser.uid) return res.status(403).json({ error: 'This payment does not belong to you' });

    const txid = payment.transaction?.txid;
    if (txid) {
      assertPremiumPayment(payment, piUser.uid);
      const result = await completeAndGrant(payment, txid);
      return res.status(200).json({ success: true, action: 'completed', ...result });
    }
    await piServer.post(`/v2/payments/${encodeURIComponent(payment.identifier)}/cancel`);
    res.status(200).json({ success: true, action: 'cancelled' });
  } catch (err) {
    sendError(res, err, 'Failed to resolve incomplete payment');
  }
};
