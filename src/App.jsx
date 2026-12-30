// ─────────────────────────────────────────────────
//  Eye-Health - Frontend
//  Pi SDK + backend + vision test module
// ─────────────────────────────────────────────────
import { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";
import VisionTestModule from "./components/VisionTestModule";

// Relative path on Vercel (frontend + backend share one domain)
const API = axios.create({ baseURL: "/api" });
const auth = (token) => (token ? { headers: { Authorization: `Bearer ${token}` } } : {});

const EYE_EXERCISES = [
  { id: 1, title: "20-20-20 Rule",     desc: "Every 20 min, look 6m away for 20 seconds", duration: 20, icon: "👁️", reward: 0.1,  color: "#00C9A7" },
  { id: 2, title: "Eye Muscle Stretch", desc: "Slowly move your eyes up, down, left and right",   duration: 30, icon: "🔄", reward: 0.15, color: "#4E9AF1" },
  { id: 3, title: "Palming Rest",      desc: "Gently cover your eyes with warm palms", duration: 60, icon: "🤲", reward: 0.2,  color: "#A78BFA" },
  { id: 4, title: "Near-Far Focus",   desc: "Alternate focus between near and far",     duration: 45, icon: "🎯", reward: 0.15, color: "#F59E0B" },
];

function playDing() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.18, 0.36].forEach((delay, i) => {
      const osc  = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime([880, 1100, 1320][i], ctx.currentTime + delay);
      gain.gain.setValueAtTime(0.35, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.6);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + 0.6);
    });
  } catch (e) { /* ignore if audio is unsupported */ }
}

// ── Circular timer component ─────────────────────────
function CircleTimer({ duration, isRunning, onComplete }) {
  const [timeLeft, setTimeLeft] = useState(duration);
  const ref = useRef();
  const R = 54, C = 2 * Math.PI * R;

  useEffect(() => { setTimeLeft(duration); }, [duration]);

  useEffect(() => {
    if (!isRunning) return;
    ref.current = setInterval(() => {
      setTimeLeft(t => {
        if (t <= 1) { clearInterval(ref.current); playDing(); onComplete(); return 0; }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(ref.current);
  }, [isRunning]);

  const progress = ((duration - timeLeft) / duration) * C;

  return (
    <div style={{ position: "relative", width: 130, height: 130 }}>
      <svg width="130" height="130" style={{ transform: "rotate(-90deg)" }}>
        <circle cx="65" cy="65" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
        <circle cx="65" cy="65" r={R} fill="none" stroke="#00C9A7" strokeWidth="8"
          strokeDasharray={C} strokeDashoffset={C - progress} strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 1s linear" }} />
      </svg>
      <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", textAlign: "center" }}>
        <div style={{ fontSize: 28, fontWeight: 700, color: "#fff", fontFamily: "'Orbitron',monospace" }}>{timeLeft}</div>
        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", letterSpacing: 1 }}>sec</div>
      </div>
    </div>
  );
}

// ── Toast component ────────────────────────────────
function Toast({ msg, type }) {
  return (
    <div style={{
      position: "fixed", top: 20, left: "50%", transform: "translateX(-50%)",
      background: type === "error" ? "rgba(239,68,68,0.95)" : "rgba(0,201,167,0.95)",
      color: "#fff", padding: "12px 24px", borderRadius: 12,
      fontSize: 14, fontWeight: 500, zIndex: 9999,
      boxShadow: "0 8px 32px rgba(0,0,0,0.4)", whiteSpace: "nowrap",
      animation: "slideDown 0.3s ease"
    }}>{msg}</div>
  );
}

// ── Main app ──────────────────────────────────────
export default function App() {
  const [screen,      setScreen]      = useState("home");  // home|exercise|complete|vision
  const [piUser,      setPiUser]      = useState(null);
  const [userStats,   setUserStats]   = useState(null);
  const [selExercise, setSelExercise] = useState(null);
  const [isRunning,   setIsRunning]   = useState(false);
  const [loading,     setLoading]     = useState(false);
  const [toast,       setToast]       = useState(null);
  const [rewardInfo,  setRewardInfo]  = useState(null);
  const [isPiBrowser, setIsPiBrowser] = useState(false);
  const [currentUrl,  setCurrentUrl]  = useState("");
  const [accessToken, setAccessToken] = useState(null);

  const notify = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const copyAppUrl = async () => {
    if (!currentUrl) return;
    try {
      await navigator.clipboard.writeText(currentUrl);
      notify('URL copied. Paste it into Pi Browser to open the app.');
    } catch (err) {
      console.error('Failed to copy URL', err);
      notify('Failed to copy the URL.', 'error');
    }
  };

  useEffect(() => {
    const stored = localStorage.getItem('piAccount');
    if (!stored) return;
    try {
      const { piUser: savedUser, userStats: savedStats, accessToken: savedToken } = JSON.parse(stored);
      if (savedUser?.uid) {
        setPiUser(savedUser);
        setUserStats(savedStats);
        if (savedToken) setAccessToken(savedToken);
      }
    } catch (err) {
      console.warn('Could not load saved Pi account data.', err);
      localStorage.removeItem('piAccount');
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setCurrentUrl(window.location.href);
    setIsPiBrowser(!!window.Pi && typeof window.Pi.authenticate === 'function');
  }, []);

  useEffect(() => {
    if (!piUser) {
      localStorage.removeItem('piAccount');
      return;
    }
    localStorage.setItem('piAccount', JSON.stringify({ piUser, userStats, accessToken }));
  }, [piUser, userStats, accessToken]);

  const handleLogout = () => {
    setPiUser(null);
    setUserStats(null);
    setRewardInfo(null);
    setAccessToken(null);
    localStorage.removeItem('piAccount');
    notify('Pi account disconnected.', 'success');
  };

  const refreshUserStats = async () => {
    if (!piUser?.uid) return;
    try {
      const res = await API.get(`/users/${piUser.uid}`, auth(accessToken));
      if (res.data?.stats) {
        setUserStats(res.data.stats);
      }
    } catch (err) {
      console.warn('Failed to refresh user stats', err);
    }
  };

  const handleDevLogin = () => {
    const devUser = { uid: "dev-user", username: "DevTester" };
    const devStats = {
      totalPi: 0,
      completedToday: [],
      streak: 0,
      lastDate: new Date().toDateString(),
      isPremium: false,
    };
    setPiUser(devUser);
    setUserStats(devStats);
    notify('Running with developer login. Pi features are only available in Pi Browser.');
  };

  // ── Pi SDK login ───────────────────
  const handlePiLogin = useCallback(async () => {
    const Pi = window.Pi;
    if (Pi && isPiBrowser) {
      setLoading(true);
      try {
        console.log("[Pi] authenticate start, Pi object:", !!window.Pi);
        let incompletePayment = null;
        const authResult = await Pi.authenticate(
          ["username", "payments", "wallet_address"],
          (payment) => { incompletePayment = payment; }
        );
        console.log("[Pi] authenticate done:", authResult);

        const res = await API.post("/auth/verify", {}, auth(authResult.accessToken));

        // An incomplete payment blocks new ones, so resolve it on the server
        if (incompletePayment) {
          try {
            const r = await API.post("/payments/incomplete", { payment: incompletePayment }, auth(authResult.accessToken));
            if (r.data?.premiumUntil) res.data.user.isPremium = true;
          } catch (e) {
            console.warn("[Pi] Failed to resolve incomplete payment", e);
          }
        }

        setAccessToken(authResult.accessToken);
        setPiUser(res.data.user);
        setUserStats(res.data.user);
        notify(`Welcome, ${res.data.user.username}! 👋`);

      } catch (err) {
        const errMsg = err?.message || JSON.stringify(err) || String(err);
        console.error("[Pi] Login error:", err);
        notify(`Login failed: ${errMsg}`, "error");
      } finally {
        setLoading(false);
      }
    } else {
      // Not in Pi Browser: notify, then reload the app to reset state.
      notify('Please log in from Pi Browser. Open the app in Pi Browser and try again.', 'error');
      setPiUser(null);
      setUserStats(null);
      setRewardInfo(null);
      setScreen('home');
      setLoading(false);
      if (typeof window !== 'undefined') {
        setTimeout(() => { window.location.reload(); }, 1200);
      }
    }
  }, [handleDevLogin, isPiBrowser]);

  // ── Start exercise ────────────────────────────────
  const startExercise = (ex) => {
    if (!piUser) { notify("Please log in first!", "error"); return; }
    if (userStats?.completedToday?.includes(ex.id)) {
      notify("You already completed this exercise today ✅"); return;
    }
    setSelExercise(ex);
    setIsRunning(false);
    setScreen("exercise");
  };

  // ── Exercise done → request reward from backend ───────
  const handleExerciseDone = async () => {
    setIsRunning(false);
    setLoading(true);
    try {
      const res = await API.post("/rewards/give", {
        exerciseId:  selExercise.id,
        memo:        `${selExercise.title} reward`,
      }, auth(accessToken));

      setRewardInfo({
        reward:    res.data.reward,
        totalPi:   res.data.totalPi,
        completed: res.data.completed,
      });
      setUserStats(prev => ({
        ...prev,
        totalPi:        res.data.totalPi,
        completedToday: res.data.completed,
      }));
      setScreen("complete");

    } catch (err) {
      const data = err.response?.data;
      const msg = err.response?.status === 401
        ? "Your session has expired. Please log in again."
        : data?.detail
          ? `${data.error} — ${JSON.stringify(data.detail)}`
          : data?.error || err.message || "Failed to give reward.";
      notify(msg, "error");
      setScreen("home");
    } finally {
      setLoading(false);
    }
  };

  // ── Premium subscription payment (U2A) ─────────────────
  const handleSubscribe = async () => {
    const Pi = window.Pi;
    if (!Pi || !piUser) return;

    try {
      const payment = await Pi.createPayment({
        amount:   5,
        memo:     "Eye-Health Pro monthly subscription",
        metadata: { plan: "pro", uid: piUser.uid },
      }, {
        // Ready for approval → backend approves
        onReadyForServerApproval: async (paymentId) => {
          await API.post("/payments/approve", { paymentId }, auth(accessToken));
        },
        // Blockchain done → backend completes
        onReadyForServerCompletion: async (paymentId, txid) => {
          await API.post("/payments/complete", { paymentId, txid }, auth(accessToken));
          notify("Pro subscription activated! 🎉");
          setUserStats(prev => ({ ...prev, isPremium: true }));
        },
        onCancel: () => notify("Payment cancelled.", "error"),
        onError:  (err) => notify("Payment error: " + err.message, "error"),
      });

    } catch (err) {
      notify("Failed to start payment", "error");
    }
  };

  // ── Shared styles ──────────────────────────────
  const bg = {
    minHeight: "100vh",
    background: "linear-gradient(135deg,#0a0e1a 0%,#0d1b2a 50%,#0a1628 100%)",
    fontFamily: "'Noto Sans KR',sans-serif",
    color: "#fff",
    position: "relative",
    overflow: "hidden",
  };
  const orb = (top, left, color, size = 300) => ({
    position: "fixed", top, left, width: size, height: size,
    borderRadius: "50%",
    background: `radial-gradient(circle,${color}18 0%,transparent 70%)`,
    pointerEvents: "none", zIndex: 0,
  });
  const card = (extra = {}) => ({
    background: "rgba(255,255,255,0.04)",
    border: "1px solid rgba(255,255,255,0.09)",
    borderRadius: 18, ...extra,
  });
  const btn = (bg_, extra = {}) => ({
    width: "100%", padding: "15px 0", border: "none",
    borderRadius: 14, color: "#fff", fontSize: 15,
    fontWeight: 700, cursor: "pointer", background: bg_,
    transition: "opacity 0.2s", ...extra,
  });

  // ════════════════════════════════════════════════
  //  HOME
  // ════════════════════════════════════════════════
  if (screen === "home") return (
    <div style={bg}>
      <link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700&family=Noto+Sans+KR:wght@300;400;600;700&display=swap" rel="stylesheet" />
      <div style={orb("-80px","-80px","#00C9A7")} />
      <div style={orb("55%","65%","#4E9AF1",220)} />
      <div style={orb("35%","-60px","#A78BFA",180)} />
      {toast && <Toast {...toast} />}

      <div style={{ position:"relative", zIndex:1, maxWidth:420, margin:"0 auto", padding:"0 20px 60px" }}>

        {/* Header */}
        <div style={{ paddingTop:48, textAlign:"center", marginBottom:28 }}>
          <div style={{
            display:"inline-flex", alignItems:"center", gap:7,
            background:"rgba(0,201,167,0.1)", border:"1px solid rgba(0,201,167,0.25)",
            borderRadius:20, padding:"5px 14px", marginBottom:18
          }}>
            <div style={{ width:7,height:7,borderRadius:"50%",background:"#00C9A7",animation:"pulse 2s infinite" }} />
            <span style={{ fontSize:11,color:"#00C9A7",letterSpacing:1 }}>POWERED BY PI NETWORK</span>
          </div>
          <div style={{ fontSize:46,marginBottom:6 }}>👁️</div>
          <h1 style={{
            fontSize:26,fontWeight:700,margin:"0 0 6px",
            background:"linear-gradient(135deg,#fff 0%,#00C9A7 100%)",
            WebkitBackgroundClip:"text",WebkitTextFillColor:"transparent"
          }}>Eye-Health</h1>
          <p style={{ color:"rgba(255,255,255,0.45)",fontSize:13,margin:0 }}>
            Protect your eyes and earn PI
          </p>
        </div>

        {/* Login / user card */}
        {!piUser && !isPiBrowser && (
          <div style={{ ...card({ padding:20, marginBottom:18, textAlign:"center", background:"rgba(239,68,68,0.08)", border:"1px solid rgba(239,68,68,0.18)" }) }}>
            <div style={{ fontSize:13, fontWeight:700, marginBottom:8, color:"#ffb3b3" }}>
              Not in Pi Browser
            </div>
            <div style={{ fontSize:12, color:"rgba(255,255,255,0.65)", lineHeight:1.6, marginBottom:14 }}>
              Pi features only work in Pi Browser.
              Copy the URL with the button below and open it in Pi Browser.
            </div>
            <button onClick={copyAppUrl}
              style={btn("linear-gradient(135deg,#00C9A7,#0094d4)", { fontSize:12, padding:"12px 0", marginBottom: 10 })}>
              Open in Pi Browser
            </button>
            <button onClick={handleDevLogin}
              style={btn("rgba(255,255,255,0.08)", { fontSize:12, padding:"12px 0", color: "#fff", border: "1px solid rgba(255,255,255,0.12)" })}>
              Developer login
            </button>
          </div>
        )}
        {!piUser ? (
          <div style={{ ...card({ padding:24,marginBottom:22,textAlign:"center" }) }}>
            <p style={{ color:"rgba(255,255,255,0.55)",fontSize:13,marginBottom:18,lineHeight:1.6 }}>
              Log in with Pi to<br />earn PI for every eye exercise
            </p>
            <button onClick={handlePiLogin} disabled={loading}
              style={btn("linear-gradient(135deg,#00C9A7,#0094d4)", { opacity: loading ? 0.6 : 1 })}>
              {loading ? "⏳ Logging in..." : "🔐 Log in with Pi"}
            </button>
            <p style={{ fontSize:11,color:"rgba(255,255,255,0.25)",marginTop:10 }}>
              Requires Pi Browser · KYC-verified account
            </p>
          </div>
        ) : (
          <div style={{
            background:"linear-gradient(135deg,rgba(0,201,167,0.12),rgba(78,154,241,0.08))",
            border:"1px solid rgba(0,201,167,0.25)",
            borderRadius:18,padding:18,marginBottom:22,
            display:"flex",alignItems:"center",justifyContent:"space-between"
          }}>
            <div style={{ display:"flex",alignItems:"center",gap:10 }}>
              <div style={{
                width:40,height:40,borderRadius:"50%",
                background:"linear-gradient(135deg,#00C9A7,#4E9AF1)",
                display:"flex",alignItems:"center",justifyContent:"center",fontSize:18
              }}>👤</div>
              <div>
                <div style={{ fontSize:13,fontWeight:600 }}>{piUser.username}</div>
                <div style={{ fontSize:10,color:"rgba(255,255,255,0.4)" }}>
                  Pi account connected · KYC ✓ {userStats?.isPremium ? "· Pro 🌟" : ""}
                </div>
              </div>
            </div>
            <div style={{ textAlign:"right", display:"flex",flexDirection:"column",alignItems:"flex-end",gap:8 }}>
              <div style={{ fontSize:18,fontWeight:700,color:"#00C9A7",fontFamily:"'Orbitron',monospace" }}>
                π {userStats?.totalPi?.toFixed(2) ?? "0.00"}
              </div>
              <div style={{ fontSize:10,color:"rgba(255,255,255,0.4)" }}>Total rewards</div>
              <div style={{ display:"flex",gap:8,marginTop:8 }}>
                <button onClick={refreshUserStats} style={{ border:"1px solid rgba(255,255,255,0.12)",background:"transparent",color:"#fff",borderRadius:12,padding:"8px 12px",fontSize:10,cursor:"pointer" }}>
                  Refresh
                </button>
                <button onClick={handleLogout} style={{ border:"1px solid rgba(239,68,68,0.25)",background:"rgba(239,68,68,0.12)",color:"#fff",borderRadius:12,padding:"8px 12px",fontSize:10,cursor:"pointer" }}>
                  Log out
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Stats */}
        <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10,marginBottom:22 }}>
          {[
            { label:"Streak", value:`${userStats?.streak ?? 0}d`, icon:"🔥" },
            { label:"Today", value:`${userStats?.completedToday?.length ?? 0}/4`, icon:"✅" },
            { label:"Eye health", value:"Good",                                       icon:"💚" },
          ].map((s,i) => (
            <div key={i} style={{ ...card({ padding:"14px 8px",textAlign:"center" }) }}>
              <div style={{ fontSize:20,marginBottom:4 }}>{s.icon}</div>
              <div style={{ fontSize:15,fontWeight:700 }}>{s.value}</div>
              <div style={{ fontSize:10,color:"rgba(255,255,255,0.35)",marginTop:2 }}>{s.label}</div>
            </div>
          ))}
        </div>

        {/* Vision test banner */}
        <div onClick={() => setScreen("vision")} style={{
          background:"linear-gradient(135deg,rgba(167,139,250,0.14),rgba(78,154,241,0.08))",
          border:"1px solid rgba(167,139,250,0.25)",
          borderRadius:18,padding:"16px 20px",marginBottom:22,
          display:"flex",alignItems:"center",gap:14,cursor:"pointer",
          transition:"all 0.2s"
        }}>
          <div style={{
            width:46,height:46,borderRadius:14,flexShrink:0,
            background:"rgba(167,139,250,0.2)",border:"1px solid rgba(167,139,250,0.3)",
            display:"flex",alignItems:"center",justifyContent:"center",fontSize:22
          }}>🔬</div>
          <div style={{flex:1}}>
            <div style={{fontSize:14,fontWeight:600,marginBottom:2}}>Vision Self-Test</div>
            <div style={{fontSize:11,color:"rgba(255,255,255,0.4)"}}>Snellen · Astigmatism · Color vision · ~3 min</div>
          </div>
          <div style={{fontSize:18,color:"rgba(255,255,255,0.3)"}}>→</div>
        </div>

        {/* Exercise list */}
        <h2 style={{ fontSize:15,fontWeight:600,marginBottom:14,color:"rgba(255,255,255,0.7)" }}>
          Today's Eye Exercises
        </h2>
        <div style={{ display:"flex",flexDirection:"column",gap:10,marginBottom:20 }}>
          {EYE_EXERCISES.map(ex => {
            const done = userStats?.completedToday?.includes(ex.id);
            return (
              <div key={ex.id} onClick={() => startExercise(ex)} style={{
                ...card({
                  padding:"15px 18px",
                  display:"flex",alignItems:"center",gap:12,
                  cursor: done ? "default" : "pointer",
                  opacity: done ? 0.6 : 1,
                  border: done ? "1px solid rgba(0,201,167,0.25)" : "1px solid rgba(255,255,255,0.08)",
                  background: done ? "rgba(0,201,167,0.06)" : "rgba(255,255,255,0.04)",
                  transition:"all 0.2s",
                })
              }}>
                <div style={{
                  width:44,height:44,borderRadius:13,flexShrink:0,
                  background:`${ex.color}22`,border:`1px solid ${ex.color}44`,
                  display:"flex",alignItems:"center",justifyContent:"center",fontSize:20
                }}>{done ? "✅" : ex.icon}</div>
                <div style={{ flex:1 }}>
                  <div style={{ fontSize:14,fontWeight:600,marginBottom:2 }}>{ex.title}</div>
                  <div style={{ fontSize:11,color:"rgba(255,255,255,0.4)",lineHeight:1.4 }}>{ex.desc}</div>
                </div>
                <div style={{ textAlign:"right",flexShrink:0 }}>
                  <div style={{ fontSize:13,fontWeight:700,color:"#00C9A7",fontFamily:"'Orbitron',monospace" }}>+π{ex.reward}</div>
                  <div style={{ fontSize:10,color:"rgba(255,255,255,0.35)" }}>{ex.duration}s</div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Premium subscription */}
        {piUser && !userStats?.isPremium && (
          <div style={{
            background:"linear-gradient(135deg,rgba(167,139,250,0.12),rgba(78,154,241,0.08))",
            border:"1px solid rgba(167,139,250,0.25)",
            borderRadius:18,padding:18,textAlign:"center"
          }}>
            <div style={{ fontSize:22,marginBottom:6 }}>🌟</div>
            <div style={{ fontSize:14,fontWeight:600,marginBottom:4 }}>Upgrade to Pro</div>
            <div style={{ fontSize:12,color:"rgba(255,255,255,0.45)",marginBottom:14 }}>
              No ads · AI custom routines · Detailed reports
            </div>
            <button onClick={handleSubscribe}
              style={btn("linear-gradient(135deg,#A78BFA,#4E9AF1)", { padding:"12px 0",fontSize:13 })}>
              Subscribe for π 5 / month
            </button>
          </div>
        )}

        {/* Legal links */}
        <div style={{ display:"flex",gap:10,marginTop:28 }}>
          {[
            { href:"/terms.html",   label:"📄 Terms of Service" },
            { href:"/privacy.html", label:"🔒 Privacy Policy" },
          ].map(l => (
            <a key={l.href} href={l.href} style={{
              flex:1,padding:"11px 0",borderRadius:12,textAlign:"center",textDecoration:"none",
              border:"1px solid rgba(255,255,255,0.1)",background:"rgba(255,255,255,0.04)",
              color:"rgba(255,255,255,0.6)",fontSize:12,
            }}>{l.label}</a>
          ))}
        </div>
        <div style={{ textAlign:"center",fontSize:10,color:"rgba(255,255,255,0.25)",marginTop:12 }}>
          © 2026 Eye-Health · Not a medical diagnosis
        </div>
      </div>

      <style>{`
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }
        @keyframes slideDown { from{opacity:0;transform:translateX(-50%) translateY(-12px)} to{opacity:1;transform:translateX(-50%) translateY(0)} }
      `}</style>
    </div>
  );

  // ════════════════════════════════════════════════
  //  EXERCISE
  // ════════════════════════════════════════════════
  if (screen === "exercise") return (
    <div style={{ ...bg, display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center" }}>
      <link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700&family=Noto+Sans+KR:wght@300;400;600;700&display=swap" rel="stylesheet" />
      <div style={orb("15%","15%",selExercise.color,400)} />
      {toast && <Toast {...toast} />}

      <div style={{ position:"relative",zIndex:1,maxWidth:420,width:"100%",padding:"0 20px",textAlign:"center" }}>
        <button onClick={() => setScreen("home")} style={{
          background:"none",border:"none",color:"rgba(255,255,255,0.45)",
          fontSize:14,cursor:"pointer",marginBottom:36,
          display:"flex",alignItems:"center",gap:6
        }}>← Back</button>

        <div style={{ fontSize:60,marginBottom:14 }}>{selExercise.icon}</div>
        <h2 style={{ fontSize:22,fontWeight:700,marginBottom:8 }}>{selExercise.title}</h2>
        <p style={{ color:"rgba(255,255,255,0.45)",fontSize:13,marginBottom:44,lineHeight:1.7 }}>
          {selExercise.desc}
        </p>

        <div style={{ display:"flex",justifyContent:"center",marginBottom:44 }}>
          <CircleTimer
            duration={selExercise.duration}
            isRunning={isRunning}
            onComplete={handleExerciseDone}
          />
        </div>

        <button
          onClick={() => setIsRunning(r => !r)}
          disabled={loading}
          style={btn(
            isRunning ? "rgba(239,68,68,0.2)" : `linear-gradient(135deg,${selExercise.color},#4E9AF1)`,
            isRunning ? { border:"1px solid rgba(239,68,68,0.35)" } : {}
          )}>
          {loading ? "⏳ Processing reward..." : isRunning ? "⏸ Pause" : "▶ Start"}
        </button>

        <div style={{
          marginTop:20,padding:"10px 18px",display:"inline-flex",
          alignItems:"center",gap:8,
          background:"rgba(0,201,167,0.08)",
          border:"1px solid rgba(0,201,167,0.18)",borderRadius:10
        }}>
          <span style={{ fontSize:12,color:"rgba(255,255,255,0.5)" }}>Reward</span>
          <span style={{ fontSize:15,fontWeight:700,color:"#00C9A7",fontFamily:"'Orbitron',monospace" }}>
            +π {selExercise.reward}
          </span>
        </div>
      </div>
    </div>
  );

  // ════════════════════════════════════════════════
  //  COMPLETE
  // ════════════════════════════════════════════════
  if (screen === "complete") return (
    <div style={{ ...bg, display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center" }}>
      <link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700&family=Noto+Sans+KR:wght@300;400;600;700&display=swap" rel="stylesheet" />
      <div style={orb("25%","25%","#00C9A7",500)} />

      <div style={{ position:"relative",zIndex:1,maxWidth:420,width:"100%",padding:"0 20px",textAlign:"center" }}>
        <div style={{ fontSize:76,marginBottom:20,animation:"pop 0.5s ease" }}>🎉</div>
        <h2 style={{
          fontSize:24,fontWeight:700,marginBottom:6,
          background:"linear-gradient(135deg,#fff,#00C9A7)",
          WebkitBackgroundClip:"text",WebkitTextFillColor:"transparent"
        }}>Exercise Complete!</h2>
        <p style={{ color:"rgba(255,255,255,0.45)",fontSize:13,marginBottom:36 }}>
          {selExercise?.title} complete · PI reward given
        </p>

        <div style={{
          background:"linear-gradient(135deg,rgba(0,201,167,0.14),rgba(78,154,241,0.08))",
          border:"1px solid rgba(0,201,167,0.28)",
          borderRadius:20,padding:28,marginBottom:28
        }}>
          <div style={{ fontSize:12,color:"rgba(255,255,255,0.4)",marginBottom:6 }}>PI earned</div>
          <div style={{ fontSize:46,fontWeight:700,color:"#00C9A7",fontFamily:"'Orbitron',monospace" }}>
            +π {rewardInfo?.reward ?? selExercise?.reward}
          </div>
          <div style={{ fontSize:12,color:"rgba(255,255,255,0.35)",marginTop:8 }}>
            Total: π {rewardInfo?.totalPi?.toFixed(2) ?? "0.00"}
          </div>
        </div>

        <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:28 }}>
          <div style={{ background:"rgba(255,255,255,0.04)",border:"1px solid rgba(255,255,255,0.08)",borderRadius:14,padding:14 }}>
            <div style={{ fontSize:22,marginBottom:4 }}>🔥</div>
            <div style={{ fontSize:17,fontWeight:700 }}>{userStats?.streak ?? 0}d</div>
            <div style={{ fontSize:10,color:"rgba(255,255,255,0.35)" }}>Streak</div>
          </div>
          <div style={{ background:"rgba(255,255,255,0.04)",border:"1px solid rgba(255,255,255,0.08)",borderRadius:14,padding:14 }}>
            <div style={{ fontSize:22,marginBottom:4 }}>✅</div>
            <div style={{ fontSize:17,fontWeight:700 }}>{rewardInfo?.completed?.length ?? 0}/4</div>
            <div style={{ fontSize:10,color:"rgba(255,255,255,0.35)" }}>Today</div>
          </div>
        </div>

        <button onClick={() => setScreen("home")}
          style={btn("linear-gradient(135deg,#00C9A7,#4E9AF1)")}>
          Back to Home
        </button>
      </div>

      <style>{`@keyframes pop{0%{transform:scale(0)}60%{transform:scale(1.25)}100%{transform:scale(1)}}`}</style>
    </div>
  );

  // ════════════════════════════════════════════════
  //  VISION TEST
  // ════════════════════════════════════════════════
  if (screen === "vision") return (
    <VisionTestModule
      piUser={piUser}
      onComplete={(record) => {
        // Small PI reward for finishing the vision test
        if (piUser && record) {
          API.post("/rewards/give", {
            exerciseId: "vision_test",
            memo:       "Vision test reward",
          }, auth(accessToken))
            .then(res => setUserStats(prev => prev ? ({
              ...prev,
              totalPi:        res.data.totalPi,
              completedToday: res.data.completed,
            }) : prev))
            .catch(() => {});
        }
        setScreen("home");
      }}
    />
  );
}
