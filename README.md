# 👁️ Eye-Health

> Eye care app with Pi Network login and PI rewards

[![Vercel](https://img.shields.io/badge/Deploy-Vercel-black)](https://vercel.com)
[![Pi Network](https://img.shields.io/badge/Pi-Network-purple)](https://minepi.com)
[![React](https://img.shields.io/badge/React-18-blue)](https://react.dev)

---

## 📱 Features

| Feature | Description |
|------|------|
| 👁️ **Eye exercises** | 20-20-20, palming, stretching, focus training |
| 🔬 **Vision self-test** | Snellen chart + astigmatism + color vision |
| 🔐 **Pi login** | Pi SDK authentication (KYC) |
| 💰 **PI rewards** | PI paid out for completed exercises (A2U) |
| 🌟 **Pro subscription** | Monthly subscription paid in Pi (U2A) |
| 📊 **History** | Vision trend and daily streak |

---

## 🗂️ Project structure

```
eye-health-pi/
├── api/                        ← Vercel Serverless Functions (backend)
│   ├── _lib/                   ← Shared code (storage, Pi auth, users, payments)
│   ├── auth/verify.js          ← Verify Pi token
│   ├── rewards/give.js         ← Rewards (A2U payout)
│   ├── payments/approve.js     ← Approve U2A payment
│   ├── payments/complete.js    ← Complete U2A payment
│   ├── payments/incomplete.js  ← Resolve incomplete payments
│   └── users/[uid].js          ← User stats
├── src/
│   ├── App.jsx                 ← Main app (home, exercise, complete, vision test)
│   └── components/
│       └── VisionTestModule.jsx ← Vision test module
├── public/
│   ├── index.html              ← Loads the Pi SDK
│   └── validation-key.txt      ← Pi domain validation key
├── backend/                    ← Legacy Express server for local development
├── vercel.json                 ← Vercel config
├── package.json
└── .env.example                ← Environment variable template
```

---

## 🚀 Run locally

```bash
git clone https://github.com/67kimswo-ai/eye-health-pi.git
cd eye-health-pi
npm install
cp .env.example .env.local     # then fill in PI_API_KEY
npm start                      # → http://localhost:3000
```

Pi login and payments only work inside Pi Browser.

---

## ☁️ Deploy to Vercel

```bash
npm i -g vercel
vercel deploy --prod
```

The Vercel project is not connected to GitHub, so pushing does not deploy. Run the command above, or connect it with `vercel git connect`.

---

## 🔌 Pi SDK flow

```
[Pi Browser] Pi.authenticate()
      ↓
[Backend] /api/auth/verify → verified with Pi Platform API
      ↓
[Exercise done] /api/rewards/give → A2U PI payout
      ↓
[Subscription] Pi.createPayment() → U2A payment flow
```

---

## 🛠️ Tech stack

- **Frontend**: React 18, Pi SDK
- **Backend**: Vercel Serverless Functions (Node.js), pi-backend
- **Storage**: Upstash Redis
- **Auth**: Pi Network
- **Payments**: Pi Platform API (A2U / U2A)

---

## ⚠️ Environment variables

| Name | Description |
|------|------|
| `PI_API_KEY` | Server API Key from the Pi Developer Portal |
| `PI_WALLET_PRIVATE_SEED` | App wallet seed for A2U payouts (starts with S) |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Set automatically when Upstash Redis is connected |
| `A2U_ENABLED` | Set to `false` to turn off real payouts |

> Never commit `.env` files. They are listed in `.gitignore`.

---

## 📄 License

MIT License © 2025 67kimswo-ai
