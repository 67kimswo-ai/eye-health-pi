// ── /api/auth/verify ─────────────────────────────
// Pi accessToken 검증 + 사용자 초기화/조회
// ─────────────────────────────────────────────────
const { requireUser } = require('../_lib/pi');
const { publicStats } = require('../_lib/users');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const piUser = await requireUser(req, res);
  if (!piUser) return;

  try {
    const stats = await publicStats(piUser.uid, piUser.username);
    console.log(`✅ 인증: ${piUser.username}`);
    res.status(200).json({ success: true, user: { ...piUser, ...stats } });
  } catch (err) {
    console.error('사용자 로드 실패:', err.message);
    res.status(500).json({ error: '사용자 정보를 불러오지 못했습니다' });
  }
};
