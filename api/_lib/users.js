// ── User data ────────────────────────────────
const { redis } = require('./db');

// Reward amounts are set on the server only (client values are ignored)
const REWARDS = {
  '1': 0.1,
  '2': 0.15,
  '3': 0.2,
  '4': 0.15,
  vision_test: 0.3,
};

// Premium subscription product
const PREMIUM = { amount: 5, days: 30, plan: 'pro' };

// Dates are YYYY-MM-DD in Korea Standard Time (KST)
function kstDate(offsetDays = 0) {
  const d = new Date(Date.now() + 9 * 3600 * 1000 + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

const userKey = (uid)       => `user:${uid}`;
const doneKey = (uid, date) => `done:${uid}:${date}`;

// Load user (create if missing) + update daily streak
async function loadUser(uid, username) {
  const today     = kstDate();
  const yesterday = kstDate(-1);
  const raw = (await redis.hgetall(userKey(uid))) || {};

  const user = {
    username:     raw.username || username || uid,
    totalPi:      Number(raw.totalPi || 0),
    streak:       Number(raw.streak || 0),
    lastDate:     raw.lastDate || null,
    premiumUntil: Number(raw.premiumUntil || 0),
  };

  const patch = {};
  if (username && raw.username !== username) { user.username = username; patch.username = username; }
  if (user.lastDate !== today) {
    user.streak   = user.lastDate === yesterday ? user.streak + 1 : 1;
    user.lastDate = today;
    patch.streak = user.streak;
    patch.lastDate = today;
  }
  if (!raw.username) patch.username = user.username;
  if (Object.keys(patch).length) await redis.hset(userKey(uid), patch);

  return user;
}

async function completedToday(uid) {
  const list = await redis.smembers(doneKey(uid, kstDate()));
  return (list || []).map((id) => (/^\d+$/.test(String(id)) ? Number(id) : String(id)));
}

// Atomically claim today's reward for an item. false if already claimed.
async function claimToday(uid, exerciseId) {
  const key = doneKey(uid, kstDate());
  const added = await redis.sadd(key, String(exerciseId));
  await redis.expire(key, 3 * 86400);
  return added === 1;
}

async function releaseClaim(uid, exerciseId) {
  await redis.srem(doneKey(uid, kstDate()), String(exerciseId));
}

async function addTotalPi(uid, amount) {
  return Number(await redis.hincrbyfloat(userKey(uid), 'totalPi', amount));
}

async function grantPremium(uid) {
  const until = Date.now() + PREMIUM.days * 86400000;
  await redis.hset(userKey(uid), { premiumUntil: until });
  return until;
}

async function publicStats(uid, username) {
  const user = await loadUser(uid, username);
  return {
    uid,
    username:       user.username,
    totalPi:        user.totalPi,
    streak:         user.streak,
    lastDate:       user.lastDate,
    isPremium:      user.premiumUntil > Date.now(),
    premiumUntil:   user.premiumUntil || null,
    completedToday: await completedToday(uid),
  };
}

module.exports = {
  REWARDS, PREMIUM, kstDate,
  loadUser, completedToday, claimToday, releaseClaim, addTotalPi, grantPremium, publicStats,
};
