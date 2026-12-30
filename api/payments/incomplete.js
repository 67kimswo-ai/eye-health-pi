// ── /api/payments/incomplete ──────────────────────
// Pi.authenticate 의 onIncompletePaymentFound 에서 호출
// 전송이 끝난 결제는 완료(+프리미엄 부여), 전송 전 결제는 취소
// ─────────────────────────────────────────────────
const { requireUser, piServer } = require('../_lib/pi');
const { fetchPayment, assertPremiumPayment, completeAndGrant, sendError } = require('../_lib/payments');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const piUser = await requireUser(req, res);
  if (!piUser) return;

  try {
    // 클라이언트가 보낸 객체 대신 Pi 서버의 결제 정보를 사용
    const payment = await fetchPayment(req.body?.payment?.identifier);
    if (payment.user_uid !== piUser.uid) return res.status(403).json({ error: '본인 결제가 아닙니다' });

    const txid = payment.transaction?.txid;
    if (txid) {
      assertPremiumPayment(payment, piUser.uid);
      const result = await completeAndGrant(payment, txid);
      return res.status(200).json({ success: true, action: 'completed', ...result });
    }
    await piServer.post(`/v2/payments/${encodeURIComponent(payment.identifier)}/cancel`);
    res.status(200).json({ success: true, action: 'cancelled' });
  } catch (err) {
    sendError(res, err, '미완료 결제 처리 실패');
  }
};
