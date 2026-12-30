// ── Pi Platform API helpers ─────────────────────────
const axios = require('axios');

const PI_API = 'https://api.minepi.com';

// Server → Pi Platform (Server API Key)
const piServer = axios.create({
  baseURL: PI_API,
  headers: { Authorization: `Key ${process.env.PI_API_KEY}`, 'Content-Type': 'application/json' },
  timeout: 10000,
});

// Verify accessToken → returns Pi user { uid, username }, or null on failure.
async function verifyAccessToken(accessToken) {
  if (!accessToken || typeof accessToken !== 'string') return null;
  try {
    const { data } = await axios.get(`${PI_API}/v2/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 5000,
    });
    return data?.uid ? data : null;
  } catch (e) {
    console.warn('Pi token verification failed:', e.response?.status, e.response?.data || e.message);
    return null;
  }
}

// Read token from request (Authorization: Bearer xxx or body.accessToken)
function tokenFromReq(req) {
  const h = req.headers?.authorization || '';
  if (h.startsWith('Bearer ')) return h.slice(7);
  return req.body?.accessToken;
}

// For handlers that require auth: sends 401 and returns null on failure
async function requireUser(req, res) {
  const piUser = await verifyAccessToken(tokenFromReq(req));
  if (!piUser) {
    res.status(401).json({ error: 'Invalid Pi token. Please log in again.' });
    return null;
  }
  return piUser;
}

// Official SDK for A2U (app → user) payouts. null if no wallet seed.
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
