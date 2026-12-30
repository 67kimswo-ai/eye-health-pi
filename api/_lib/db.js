// ── 저장소 (Upstash Redis / 메모리 폴백) ──────────────
// Vercel Marketplace → Upstash Redis 연결 시 아래 환경변수가 자동 주입됩니다.
//   UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN
//   (구 Vercel KV: KV_REST_API_URL / KV_REST_API_TOKEN)
// 설정이 없으면 메모리 저장소로 동작하며, 이 경우 실제 Pi 지급(A2U)은 차단됩니다.
// ──────────────────────────────────────────────────

const url   = process.env.UPSTASH_REDIS_REST_URL   || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

let redis;
const isPersistent = !!(url && token);

if (isPersistent) {
  const { Redis } = require('@upstash/redis');
  redis = new Redis({ url, token });
} else {
  console.warn('⚠️ Redis 미설정 — 메모리 저장소 사용 (서버리스 환경에서 데이터가 유실됩니다, A2U 지급 비활성)');
  redis = createMemoryStore();
}

// Upstash 와 동일한 시그니처의 최소 메모리 구현 (개발용)
function createMemoryStore() {
  const mem = global.__memStore || (global.__memStore = new Map());
  const exp = global.__memExp   || (global.__memExp   = new Map());
  const alive = (k) => {
    const e = exp.get(k);
    if (e && e < Date.now()) { mem.delete(k); exp.delete(k); }
    return mem.has(k);
  };
  return {
    async get(k)            { return alive(k) ? mem.get(k) : null; },
    async set(k, v, opts = {}) {
      if (opts.nx && alive(k)) return null;
      mem.set(k, v);
      if (opts.ex) exp.set(k, Date.now() + opts.ex * 1000);
      return 'OK';
    },
    async del(k)            { const had = alive(k); mem.delete(k); exp.delete(k); return had ? 1 : 0; },
    async expire(k, sec)    { if (!alive(k)) return 0; exp.set(k, Date.now() + sec * 1000); return 1; },
    async hgetall(k)        { return alive(k) ? { ...mem.get(k) } : null; },
    async hset(k, obj)      { const h = alive(k) ? mem.get(k) : {}; Object.assign(h, obj); mem.set(k, h); return 1; },
    async hincrbyfloat(k, f, n) {
      const h = alive(k) ? mem.get(k) : {}; h[f] = +(Number(h[f] || 0) + n).toFixed(7); mem.set(k, h); return h[f];
    },
    async sadd(k, m)        { const s = alive(k) ? mem.get(k) : new Set(); const had = s.has(m); s.add(m); mem.set(k, s); return had ? 0 : 1; },
    async srem(k, m)        { const s = alive(k) ? mem.get(k) : null; if (!s) return 0; return s.delete(m) ? 1 : 0; },
    async smembers(k)       { return alive(k) ? [...mem.get(k)] : []; },
    async lpush(k, v)       { const l = alive(k) ? mem.get(k) : []; l.unshift(v); mem.set(k, l); return l.length; },
  };
}

module.exports = { redis, isPersistent };
