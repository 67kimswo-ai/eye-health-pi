// ── Pi Platform API 헬퍼 ─────────────────────────
const axios = require('axios');

const PI_API = 'https://api.minepi.com';

// 서버 → Pi Platform (Server API Key)
const piServer = axios.create({
  baseURL: PI_API,
  headers: { Authorization: `Key ${process.env.PI_API_KEY}`, 'Content-Type': 'application/json' },
  timeout: 10000,
});

// accessToken 검증 → Pi 사용자 { uid, username } 반환. 실패 시 null.
async function verifyAccessToken(accessToken) {
  if (!accessToken || typeof accessToken !== 'string') return null;
  try {
    const { data } = await axios.get(`${PI_API}/v2/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 5000,
    });
    return data?.uid ? data : null;
  } catch (e) {
    console.warn('Pi 토큰 검증 실패:', e.response?.status, e.response?.data || e.message);
    return null;
  }
}

// 요청에서 토큰 추출 (Authorization: Bearer xxx 또는 body.accessToken)
function tokenFromReq(req) {
  const h = req.headers?.authorization || '';
  if (h.startsWith('Bearer ')) return h.slice(7);
  return req.body?.accessToken;
}

// 인증 필수 핸들러용: 실패 시 401 응답 후 null 반환
async function requireUser(req, res) {
  const piUser = await verifyAccessToken(tokenFromReq(req));
  if (!piUser) {
    res.status(401).json({ error: '유효하지 않은 Pi 토큰입니다. 다시 로그인해 주세요.' });
    return null;
  }
  return piUser;
}

// A2U(앱 → 사용자) 지급용 공식 SDK. 지갑 시드가 없으면 null.
let _sdk;
function getPiSdk() {
  if (_sdk !== undefined) return _sdk;
  const apiKey = process.env.PI_API_KEY;
  const seed   = process.env.PI_WALLET_PRIVATE_SEED;
  if (!apiKey || !seed) { _sdk = null; return _sdk; }
  const PiNetwork = require('pi-backend').default;
  _sdk = new PiNetwork(apiKey, seed);
  return _sdk;
}

module.exports = { piServer, verifyAccessToken, requireUser, getPiSdk };
