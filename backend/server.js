// ─────────────────────────────────────────────────
//  Eye-Health - Backend server (Node.js + Express)
//  Pi Platform API integration
// ─────────────────────────────────────────────────
const express = require('express');
const cors    = require('cors');
const axios   = require('axios');
require('dotenv').config();

const app = express();
app.use(cors({ origin: 'http://localhost:3000' }));
app.use(express.json());

// ── Environment variables (set in .env) ──────────────────
const PI_API_KEY  = process.env.PI_API_KEY  || 'YOUR_PI_API_KEY';
const PORT        = process.env.PORT        || 4000;

// ── Pi Platform API client ───────────────────
const piClient = axios.create({
  baseURL: 'https://api.minepi.com',
  timeout: 20000,
  headers: {
    'Authorization': `Key ${PI_API_KEY}`,
    'Content-Type':  'application/json',
  },
});

// ── Simple in-memory DB (use a real database in production) ──
const userDB = {};  // uid → { username, totalPi, completedToday, streak, lastDate }

// ─────────────────────────────────────────────────
//  1) Verify user authentication
//  POST /auth/verify
//  Frontend sends accessToken after Pi.authenticate()
// ─────────────────────────────────────────────────
app.post('/auth/verify', async (req, res) => {
  const { accessToken } = req.body;

  if (!accessToken) {
    return res.status(400).json({ error: 'accessToken is missing' });
  }

  try {
    // Verify token with Pi Platform API
    const response = await axios.get('https://api.minepi.com/v2/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    const piUser = response.data;  // { uid, username, ... }

    // Create user if not in DB
    if (!userDB[piUser.uid]) {
      userDB[piUser.uid] = {
        username:       piUser.username,
        totalPi:        0,
        completedToday: [],
        streak:         0,
        lastDate:       null,
      };
    }

    // Reset completedToday when the date changes
    const today = new Date().toDateString();
    const user  = userDB[piUser.uid];

    if (user.lastDate !== today) {
      if (user.lastDate === new Date(Date.now() - 86400000).toDateString()) {
        user.streak += 1;  // streak continues
      } else if (user.lastDate !== null) {
        user.streak = 1;   // streak broken
      }
      user.completedToday = [];
      user.lastDate       = today;
    }

    console.log(`✅ Authenticated: ${piUser.username}`);
    res.json({ success: true, user: { ...piUser, ...user } });

  } catch (err) {
    console.error('Authentication failed:', err.response?.data || err.message);
    res.status(401).json({ error: 'Invalid Pi token' });
  }
});

// ─────────────────────────────────────────────────
//  2) Approve U2A payment (user → app)
//  POST /payments/approve
//  Server approval step for premium subscription
// ─────────────────────────────────────────────────
app.post('/payments/approve', async (req, res) => {
  const { paymentId } = req.body;

  try {
    const response = await piClient.post(`/v2/payments/${paymentId}/approve`);
    console.log(`💰 Payment approved: ${paymentId}`);
    res.json({ success: true, payment: response.data });
  } catch (err) {
    console.error('Payment approval failed:', err.response?.data || err.message);
    res.status(500).json({ error: 'Payment approval failed' });
  }
});

// ─────────────────────────────────────────────────
//  3) Complete U2A payment (after transaction ID is known)
//  POST /payments/complete
// ─────────────────────────────────────────────────
app.post('/payments/complete', async (req, res) => {
  const { paymentId, txid, uid } = req.body;

  try {
    const response = await piClient.post(`/v2/payments/${paymentId}/complete`, { txid });

    // Activate subscription
    if (userDB[uid]) {
      userDB[uid].isPremium   = true;
      userDB[uid].premiumUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    }

    console.log(`✅ Payment completed: ${paymentId} / txid: ${txid}`);
    res.json({ success: true, payment: response.data });
  } catch (err) {
    console.error('Payment completion failed:', err.response?.data || err.message);
    res.status(500).json({ error: 'Payment completion failed' });
  }
});

// ─────────────────────────────────────────────────
//  4) A2U reward payout (app → user)
//  POST /rewards/give
//  Pay PI reward after an eye exercise
// ─────────────────────────────────────────────────
app.post('/rewards/give', async (req, res) => {
  const { uid, exerciseId, amount, memo } = req.body;

  if (!userDB[uid]) {
    return res.status(404).json({ error: 'User not found' });
  }

  const user = userDB[uid];

  // Prevent duplicate completion
  if (user.completedToday.includes(exerciseId)) {
    return res.status(400).json({ error: 'You already completed this exercise today' });
  }

  try {
    // Step 1: create A2U payment on Pi server
    const createRes = await piClient.post('/v2/payments', {
      payment: {
        amount,
        memo:     memo || 'Eye exercise reward',
        metadata: { exerciseId, uid },
        uid,
      },
    });

    const paymentId = createRes.data.identifier;

    // Step 2: approve payment
    await piClient.post(`/v2/payments/${paymentId}/approve`);

    // Step 3: update DB
    user.completedToday.push(exerciseId);
    user.totalPi = +(user.totalPi + amount).toFixed(4);

    console.log(`🎁 Reward paid: ${user.username} → π${amount}`);
    res.json({
      success:   true,
      paymentId,
      totalPi:   user.totalPi,
      completed: user.completedToday,
    });

  } catch (err) {
    console.error('Reward payout failed:', err.response?.data || err.message);
    res.status(500).json({ error: 'Reward payout failed' });
  }
});

// ─────────────────────────────────────────────────
//  5) Resolve incomplete payments (recovery on app restart)
//  POST /payments/incomplete
// ─────────────────────────────────────────────────
app.post('/payments/incomplete', async (req, res) => {
  const { payment } = req.body;
  const paymentId   = payment.identifier;
  const txid        = payment.transaction?.txid;

  try {
    if (txid) {
      // Has a transaction but not completed → complete it
      await piClient.post(`/v2/payments/${paymentId}/complete`, { txid });
      console.log(`🔄 Recovered incomplete payment: ${paymentId}`);
    } else {
      // No transaction → cancel
      await piClient.post(`/v2/payments/${paymentId}/cancel`);
      console.log(`❌ Cancelled incomplete payment: ${paymentId}`);
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Failed to resolve incomplete payment:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to resolve incomplete payment' });
  }
});

// ─────────────────────────────────────────────────
//  6) Get user stats
//  GET /users/:uid/stats
// ─────────────────────────────────────────────────
app.get('/users/:uid/stats', (req, res) => {
  const user = userDB[req.params.uid];
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ success: true, stats: user });
});

// ─────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`
🚀 Eye-Health backend server running
📡 Port: ${PORT}
🔑 PI_API_KEY: ${PI_API_KEY.slice(0, 8)}...
  `);
});
