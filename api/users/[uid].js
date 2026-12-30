// ── /api/users/[uid] ─────────────────────────────
// Get your own stats (requires Authorization: Bearer <accessToken>)
const { requireUser } = require('../_lib/pi');
const { publicStats } = require('../_lib/users');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const piUser = await requireUser(req, res);
  if (!piUser) return;
  if (req.query.uid !== piUser.uid)
    return res.status(403).json({ error: 'You can only view your own data' });

  try {
    res.status(200).json({ success: true, stats: await publicStats(piUser.uid, piUser.username) });
  } catch (err) {
    console.error('Failed to load stats:', err.message);
    res.status(500).json({ error: 'Could not load stats' });
  }
};
