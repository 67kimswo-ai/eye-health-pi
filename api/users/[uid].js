// ── /api/users/[uid] ─────────────────────────────
// 본인 통계 조회 (Authorization: Bearer <accessToken> 필요)
const { requireUser } = require('../_lib/pi');
const { publicStats } = require('../_lib/users');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const piUser = await requireUser(req, res);
  if (!piUser) return;
  if (req.query.uid !== piUser.uid)
    return res.status(403).json({ error: '본인 정보만 조회할 수 있습니다' });

  try {
    res.status(200).json({ success: true, stats: await publicStats(piUser.uid, piUser.username) });
  } catch (err) {
    console.error('통계 조회 실패:', err.message);
    res.status(500).json({ error: '통계를 불러오지 못했습니다' });
  }
};
