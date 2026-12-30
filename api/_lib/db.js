// ── Storage (Upstash Redis / in-memory fallback) ──────────────
// Connecting Upstash Redis via Vercel Marketplace injects these env vars automatically:
//   UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN
//   (legacy Vercel KV: KV_REST_API_URL / KV_REST_API_TOKEN)
// Without them an in-memory store is used, and real Pi payouts (A2U) are blocked.
// ──────────────────────────────────────────────────

const url   = process.env.UPSTASH_REDIS_REST_URL   || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

let redis;
const isPersistent = !!(url && token);

if (isPersistent) {
  const { Redis } = require('@upstash/redis');
  redis = new Redis({ url, token });
} else {
  console.warn('⚠️ Redis not configured — using in-memory store (data is lost on serverless, A2U payouts disabled)');
  redis = createMemoryStore();
}

// Minimal in-memory store with the same signatures as Upstash (for development)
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
