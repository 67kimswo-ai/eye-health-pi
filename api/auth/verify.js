// ── /api/auth/verify ─────────────────────────────
// Verify Pi accessToken + create/load user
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
    console.log(`✅ Authenticated: ${piUser.username}`);
    res.status(200).json({ success: true, user: { ...piUser, ...stats } });
  } catch (err) {
    console.error('Failed to load user:', err.message);
    res.status(500).json({ error: 'Could not load user data' });
  }
};
