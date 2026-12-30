// ── /api/payments/approve ─────────────────────────
const { requireUser, piServer } = require('../_lib/pi');
const { fetchPayment, assertPremiumPayment, sendError } = require('../_lib/payments');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const piUser = await requireUser(req, res);
  if (!piUser) return;

  try {
    const payment = await fetchPayment(req.body?.paymentId);
    assertPremiumPayment(payment, piUser.uid);
    const { data } = await piServer.post(`/v2/payments/${encodeURIComponent(payment.identifier)}/approve`);
    res.status(200).json({ success: true, payment: data });
  } catch (err) {
    sendError(res, err, 'Failed to approve payment');
  }
};
