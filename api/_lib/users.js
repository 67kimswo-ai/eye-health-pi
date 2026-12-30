// ── 사용자 데이터 ────────────────────────────────
const { redis } = require('./db');

// 보상 금액은 서버에서만 결정 (클라이언트 값 무시)
const REWARDS = {
  '1': 0.1,
  '2': 0.15,
  '3': 0.2,
  '4': 0.15,
  vision_test: 0.3,
};

// 프리미엄 구독 상품
const PREMIUM = { amount: 5, days: 30, plan: 'pro' };

// 날짜는 한국시간(KST) 기준 YYYY-MM-DD
function kstDate(offsetDays = 0) {
  const d = new Date(Date.now() + 9 * 3600 * 1000 + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

const userKey = (uid)       => `user:${uid}`;
const doneKey = (uid, date) => `done:${uid}:${date}`;

// 사용자 로드 (없으면 생성) + 연속 출석(streak) 갱신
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

// 오늘 해당 항목 보상 선점 (원자적). 이미 받았으면 false.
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
