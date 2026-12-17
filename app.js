"use strict";
/* Campus Strangers — IUB, NSU & AIUB (unofficial student project)
   Anonymous text chat. Real matching uses Supabase Realtime presence +
   broadcast only: no database tables, no stored chat history. */

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const CFG = window.APP_CONFIG || {};
const CONFIGURED = Boolean(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
const MAX_LEN = 500;

const ICEBREAKERS = {
  casual: [
    "Library or cafeteria — where do you actually spend your breaks?",
    "IUB, NSU or AIUB — be honest, whose campus food wins?",
    "Bashundhara or Kuril side — how long is your commute to campus?",
    "Which club would you join if you had one free afternoon a week?",
    "Best tea/coffee spot near your campus gate?",
    "Morning classes or afternoon classes — which team are you?",
    "What is one course everyone warned you about, but you secretly liked?",
    "If your campus had a rooftop hangout, what should be up there?",
    "Bus, rickshaw, or walking from the gate — how do you reach campus?",
    "Which semester felt the longest so far?"
  ],
  study: [
    "Which course are you revising this week — BUS201, ECN201, or something scarier?",
    "Group study in the library, or solo with headphones?",
    "Share one study trick that actually raised your CGPA.",
    "Advising week survival tip: what do you wish you knew earlier?",
    "Semester finals: all-nighter team or early-sleeper team?",
    "Which foundation course surprised you the most?",
    "Notes on paper or slides on a tablet — what works for you?"
  ],
  help: [
    "What campus question can I help with — advising, library, clubs, transport?",
    "New to Bashundhara/Kuril? Ask me about getting around.",
    "Which office or service do you need to find on campus?",
    "Course registration confusion? Describe it and let's untangle it."
  ]
};

const BOT_LINES = [
  "Assalamu alaikum! Demo bot here — in live mode I'd be a real IUB, NSU or AIUB student. Which university and department are you from?",
  "Nice! Library discussion rooms are my favourite study spot, whichever campus I'm on. What about you?",
  "Haha, advising week is chaos for everyone. How many credits are you taking this semester?",
  "Try the reaction button on my message, or save this chat as an image from the top bar.",
  "In live mode your phone number or Facebook handle would be masked automatically. Try typing one!",
  "Casual, study buddy or campus help — which mode do you use most?",
  "The cafeteria rush between classes is unreal. Morning or afternoon classes for you?",
  "After we exchange 10+ messages, the Save stranger button appears. Keep chatting!",
  "This is only a demo, but the real matching pairs two waiting students instantly.",
  "Good chat! Tap Next twice to see how skipping works, or End chat to finish."
];

/* ---------- safety word lists (small, client-side) ---------- */
const SEVERE = ["fuck","bitch","whore","slut","rape","kill you","bomb marbo","khanki","magi","chudi","chod","baler","haramjada","nude pic","send nudes","sex chat"];
const MILD = ["stupid","idiot","dumb","loser","pagol","bokachoda","shala","faltu","hate you"];
const MONEY = ["bkash","nagad","recharge","taka pathao","money send","send money","loan dao","otp dao","pin dao"];
const CRISIS = ["suicide","kill myself","end my life","mor te chai","morte chai","self harm","nijeke sesh"];

/* ---------- persistent local state ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem("cs_" + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("cs_" + k, JSON.stringify(v)); } catch {} }
};
let deviceId = store.get("deviceId", "");
if (!deviceId) { deviceId = "dev-" + Math.random().toString(36).slice(2, 12); store.set("deviceId", deviceId); }
const sessionId = "s-" + Math.random().toString(36).slice(2, 12);

const state = {
  screen: "landing", demo: false, supabase: null, lobby: null, room: null,
  waiting: false, waitStarted: 0, queueTimer: null, inviteTimer: null,
  partner: null, roomId: null, icebreaker: "", messages: [], msgSeq: 0,
  sentCount: 0, recvCount: 0, warnings: 0, lastSentAt: 0, recentSent: [],
  typingTimer: null, partnerTypingTimer: null, graceTimer: null,
  saveRequested: false, partnerSaveRequested: false, nextArmed: false,
  filters: { mode: "casual", dept: "any", year: "any", uni: "any" },
  me: { dept: "", year: "", uni: "IUB" }
};

/* ---------- helpers ---------- */
function toast(msg, ms = 3600) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(t._h); t._h = setTimeout(() => { t.hidden = true; }, ms);
}
function beep(freq = 880) {
  if (!store.get("sound", true)) return;
  try {
    const ctx = beep._ctx || (beep._ctx = new (window.AudioContext || window.webkitAudioContext)());
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = freq; g.gain.setValueAtTime(.06, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + .18);
    o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + .2);
  } catch {}
}
function esc(s) { const d = document.createElement("div"); d.textContent = s; return d.innerHTML; }
function timeNow() { return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function show(screen) {
  state.screen = screen;
  $("#landing").hidden = screen !== "landing";
  $("#queue").hidden = screen !== "queue";
  $("#chat").hidden = screen !== "chat";
  window.scrollTo({ top: 0 });
}

/* ---------- safety filters ---------- */
function maskContacts(text) {
  let masked = false;
  const sub = (re) => { text = text.replace(re, (m) => { masked = true; return "*".repeat(Math.min(m.length, 12)); }); };
  sub(/[\w.+-]+@[\w-]+\.[\w.]+/g);                                   // emails
  sub(/(https?:\/\/|www\.)\S+/gi);                                   // urls
  sub(/\b(facebook|instagram|tiktok|snapchat|discord|telegram|whatsapp)\.com\/\S+/gi);
  sub(/(?:\+?880|0)1[3-9][\s-]?\d{4}[\s-]?\d{4}\b/g);                 // BD mobile
  sub(/\b\d{7,}\b/g);                                                // long digit runs
  sub(/(^|\s)@[A-Za-z0-9_.]{3,}/g);                                  // @handles
  return { text, masked };
}
function classify(text) {
  const low = " " + text.toLowerCase() + " ";
  const has = (list) => list.some((w) => low.includes(w));
  return {
    severe: has(SEVERE), mild: has(MILD), money: has(MONEY), crisis: has(CRISIS),
    under18: /\b(i am|i'm|amar boyos|age)\s*(1[0-7])\b/.test(low)
  };
}

/* ---------- modals ---------- */
const MODALS = {
  privacyModal: ["Privacy note", `
    <p><strong>No account, no profile, no database.</strong> This app never asks your name, student ID, phone or email.</p>
    <ul>
      <li>Messages travel through a realtime channel between two browsers and are <strong>not written to any database</strong>. When the chat ends, they exist only on the two screens — unless someone saved an image, which we cannot prevent. Assume anything you type could be screenshotted.</li>
      <li>A random device code is kept in <strong>your browser only</strong> so blocks and saved-stranger codes work. Clear site data to erase it.</li>
      <li>Reports are stored <strong>on your device</strong> in this version; reporting also blocks that device from matching you again. For anything serious, contact the helplines in Safety.</li>
      <li>Your university and optional department/year choices are shown to your matched stranger and used only for matching.</li>
      <li>Settings (theme, sound) stay in your browser.</li>
    </ul>
    <p>Unofficial student project — not affiliated with, endorsed by, or operated by IUB, NSU, or AIUB.</p>`],
  termsModal: ["Rules & terms", `
    <p>By chatting you confirm you are <strong>18 or older</strong> and agree to:</p>
    <ul>
      <li>Be respectful. No harassment, hate, threats, or sexual content.</li>
      <li>Never share personal details — name, student ID, phone, address, passwords, OTPs.</li>
      <li>Never ask for or send money (bKash/Nagad/recharge requests are flagged).</li>
      <li>No spam, advertising, or impersonation.</li>
      <li>Report and block anyone who breaks these rules; leave any chat that makes you uncomfortable.</li>
    </ul>
    <p>Chats are anonymous and unmoderated in real time. You chat at your own discretion; the operators are not responsible for what strangers say. Repeated abuse may be blocked locally and, in a hosted deployment, banned by device.</p>`],
  safetyModal: ["Safety & helplines", `
    <p>If you feel unsafe, end the chat, block the stranger, and reach out:</p>
    <div class="helpline"><span>🚨 National emergency (Bangladesh)</span><a href="tel:999">Call 999</a></div>
    <div class="helpline"><span>💚 Kaan Pete Roi — free, private emotional support</span><a href="tel:+8809612119911">+880 9612-119911</a></div>
    <div class="helpline"><span>👮 Police Cyber Support for Women</span><a href="tel:01320000888">01320000888</a></div>
    <ul>
      <li>Never move to a private channel because a stranger pressures you — urgency and secrecy are red flags.</li>
      <li>Never send money, OTPs, or intimate images. If blackmailed: do not pay, save screenshots, block, and report.</li>
      <li>Details identify you in combination — department + year + routine + club can be a name. Share less.</li>
    </ul>`]
};
function openModal(key, custom) {
  const [title, body] = custom || MODALS[key] || ["", ""];
  $("#modalTitle").textContent = title;
  $("#modalBody").innerHTML = body;
  $("#modalBackdrop").hidden = false;
  $("#modalClose").focus();
}
function closeModal() { $("#modalBackdrop").hidden = true; }

/* ---------- chat rendering ---------- */
function systemMsg(text) {
  const el = document.createElement("div");
  el.className = "system"; el.textContent = text;
  $("#messages").appendChild(el); scrollDown();
}
function scrollDown() { const m = $("#messages"); m.scrollTop = m.scrollHeight; }

function renderMsg(msg) {
  const wrap = document.createElement("div");
  wrap.className = "msg " + (msg.from === "me" ? "me" : "them") + (msg.blurred ? " blurred" : "");
  wrap.dataset.id = msg.id;
  wrap.innerHTML = `<span class="body">${esc(msg.text)}</span>
    <span class="meta">${msg.time}${msg.from === "me" ? ` · <span class="ticks">${msg.seen ? "✓✓ Seen" : "✓ Sent"}</span>` : ""}</span>`;
  if (msg.blurred) {
    wrap.title = "Tap to reveal — flagged as rude";
    wrap.addEventListener("click", () => wrap.classList.remove("blurred"), { once: true });
  }
  const reactBtn = document.createElement("button");
  reactBtn.className = "react-btn"; reactBtn.textContent = "😊";
  reactBtn.setAttribute("aria-label", "React to this message");
  reactBtn.addEventListener("click", () => {
    wrap.querySelector(".react-picker")?.remove();
    const picker = document.createElement("div");
    picker.className = "react-picker";
    ["❤️", "😂", "👍", "😮", "🙏"].forEach((e) => {
      const b = document.createElement("button"); b.textContent = e;
      b.setAttribute("aria-label", "React with " + e);
      b.addEventListener("click", () => { setReaction(msg.id, e); sendEvent("reaction", { id: msg.id, emoji: e }); picker.remove(); });
      picker.appendChild(b);
    });
    wrap.appendChild(picker);
  });
  wrap.appendChild(reactBtn);
  $("#messages").appendChild(wrap); scrollDown();
  return wrap;
}
function setReaction(id, emoji) {
  const wrap = $(`.msg[data-id="${id}"]`); if (!wrap) return;
  wrap.querySelector(".reaction")?.remove();
  const r = document.createElement("span"); r.className = "reaction"; r.textContent = emoji;
  wrap.appendChild(r);
  const m = state.messages.find((x) => x.id === id); if (m) m.reaction = emoji;
}
function markSeen() {
  state.messages.forEach((m) => { if (m.from === "me") m.seen = true; });
  $$("#messages .msg.me .ticks").forEach((t) => { t.textContent = "✓✓ Seen"; });
}
function updateSaveButton() {
  const total = state.sentCount + state.recvCount;
  $("#saveStrangerBtn").hidden = total < 10;
}

/* ---------- sending ---------- */
function sendEvent(type, payload) {
  if (state.demo) { demoHandle(type, payload); return; }
  if (state.room) state.room.send({ type: "broadcast", event: type, payload: { ...payload, from: sessionId } });
}

function trySend() {
  const input = $("#input");
  const raw = input.value.trim();
  if (!raw) return;
  const now = Date.now();
  if (now - state.lastSentAt < 700) { toast("Slow down a little — rate limit."); return; }
  if (state.recentSent.filter((t) => now - t < 10000).length >= 8) { toast("Too many messages too fast. Wait a few seconds."); return; }

  const flags = classify(raw);
  if (flags.severe) {
    state.warnings++;
    toast(state.warnings >= 3
      ? "Repeated abusive messages are blocked. Please keep it respectful."
      : "That message was blocked by the safety filter. Please keep it respectful.");
    input.value = ""; updateCounter(); return;
  }
  if (flags.money) toast("⚠️ Money requests (bKash/Nagad/recharge) are against the rules. Never send money to a stranger.");
  if (flags.under18) toast("This space is only for students aged 18 or older.");
  if (flags.crisis) showCrisis();

  const { text, masked } = maskContacts(raw.slice(0, MAX_LEN));
  if (masked) toast("Contact details were masked for your safety.");

  const msg = { id: "m" + (++state.msgSeq) + "-" + sessionId, from: "me", text, time: timeNow(), seen: false };
  state.messages.push(msg); state.sentCount++;
  state.lastSentAt = now; state.recentSent.push(now);
  renderMsg(msg); updateSaveButton();
  sendEvent("msg", { id: msg.id, text, time: msg.time });
  input.value = ""; updateCounter(); autoGrow();
}
function receiveMsg({ id, text, time }) {
  const flags = classify(text);
  const { text: clean } = maskContacts(text);
  const msg = { id, from: "them", text: clean, time: time || timeNow(), blurred: flags.mild || flags.severe };
  state.messages.push(msg); state.recvCount++;
  renderMsg(msg); updateSaveButton(); beep(660);
  if (flags.crisis) showCrisis();
  if (flags.money) toast("⚠️ This stranger mentioned money. Never send money or OTPs.");
  sendEvent("seen", {});
}
function showCrisis() {
  const b = $("#partnerBanner");
  b.innerHTML = `💚 You don't have to go through this alone. <strong>Kaan Pete Roi</strong> offers free, private emotional support: <a href="tel:+8809612119911">+880 9612-119911</a> · Emergency: <a href="tel:999">999</a>
    <button type="button" class="linklike" id="crisisOk">I'm OK, keep chatting</button>`;
  b.hidden = false;
  $("#crisisOk").addEventListener("click", () => { b.hidden = true; });
}

/* ---------- demo bot ---------- */
let botIdx = 0, botSaveTimer = null;
function demoHandle(type) {
  if (type === "seen") return;
  if (type === "typing") return;
  if (type === "save-request") {
    setTimeout(() => { onPartnerSaveRequest(); }, 1200); return;
  }
  if (type !== "msg") return;
  setTimeout(() => { markSeen(); }, 500);
  setTimeout(() => { $("#typing").hidden = false; scrollDown(); }, 900);
  setTimeout(() => {
    $("#typing").hidden = true;
    receiveMsg({ id: "bot-" + (++state.msgSeq), text: BOT_LINES[botIdx++ % BOT_LINES.length], time: timeNow() });
    if (Math.random() < .3) {
      const mine = [...state.messages].reverse().find((m) => m.from === "me");
      if (mine) setTimeout(() => setReaction(mine.id, pick(["❤️", "😂", "👍"])), 700);
    }
  }, 2100 + Math.random() * 900);
}

/* ---------- save chat as image ---------- */
function saveChatImage() {
  if (!state.messages.length) { toast("Nothing to save yet — send a message first."); return; }
  const W = 820, pad = 36, lineH = 30;
  const rows = [];
  const meas = document.createElement("canvas").getContext("2d");
  meas.font = "20px 'Segoe UI', sans-serif";
  for (const m of state.messages.slice(-40)) {
    const words = m.text.split(/\s+/); const lines = []; let cur = "";
    for (const w of words) {
      if (meas.measureText(cur + " " + w).width > W - pad * 2 - 90 && cur) { lines.push(cur); cur = w; }
      else cur = cur ? cur + " " + w : w;
    }
    lines.push(cur); rows.push({ m, lines });
  }
  const H = 150 + rows.reduce((a, r) => a + r.lines.length * lineH + 34, 0) + 60;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d");
  const grad = x.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, "#2a1a5e"); grad.addColorStop(1, "#0b1026");
  x.fillStyle = grad; x.fillRect(0, 0, W, H);
  x.fillStyle = "#f59e0b"; x.font = "800 30px 'Segoe UI', sans-serif";
  x.fillText("Campus Strangers", pad, 56);
  x.fillStyle = "#b8c0e8"; x.font = "17px 'Segoe UI', sans-serif";
  x.fillText("Anonymous chat · " + new Date().toLocaleDateString() + (state.demo ? " · Demo" : ""), pad, 86);
  let y = 130;
  for (const { m, lines } of rows) {
    const bw = Math.min(W - pad * 2 - 60, Math.max(...lines.map((l) => meas.measureText(l).width)) + 34);
    const bh = lines.length * lineH + 16;
    const bx = m.from === "me" ? W - pad - bw : pad;
    x.fillStyle = m.from === "me" ? "#7c3aed" : "#2563eb";
    x.beginPath(); x.roundRect(bx, y, bw, bh, 16); x.fill();
    x.fillStyle = "#fff"; x.font = "20px 'Segoe UI', sans-serif";
    lines.forEach((l, i) => x.fillText(l, bx + 17, y + 32 + i * lineH));
    y += bh + 18;
  }
  x.fillStyle = "#b8c0e8"; x.font = "15px 'Segoe UI', sans-serif";
  x.fillText("Unofficial student project · not affiliated with IUB, NSU, or AIUB", pad, H - 26);
  // simple chat-bubble mark, top-right (no university logo)
  x.fillStyle = "#7c3aed"; x.beginPath(); x.arc(W - pad - 52, 48, 26, 0, Math.PI * 2); x.fill();
  x.fillStyle = "#38bdf8"; x.beginPath(); x.arc(W - pad - 24, 72, 20, 0, Math.PI * 2); x.fill();
  const a = document.createElement("a");
  a.download = "campus-strangers-chat.png"; a.href = c.toDataURL("image/png"); a.click();
  toast("Chat image downloaded.");
}

/* ---------- report / block / save stranger ---------- */
function blockPartner() {
  if (!state.partner) return;
  const blocks = store.get("blocks", []);
  if (!blocks.includes(state.partner.deviceId)) blocks.push(state.partner.deviceId);
  store.set("blocks", blocks);
}
function reportPartner(reason) {
  const reports = store.get("reports", []);
  reports.push({ at: new Date().toISOString(), reason, partnerDevice: state.partner?.deviceId || "demo",
    last50: state.messages.slice(-50).map((m) => ({ from: m.from, text: m.text, time: m.time })) });
  store.set("reports", reports.slice(-20));
  blockPartner();
  toast("Report saved on this device and the stranger is blocked. Chat ended — stay safe. 💚");
  endChat("reported");
}
function reconnectCode() {
  const seed = (state.roomId || "demo") + deviceId + (state.partner?.deviceId || "");
  let h = 0; for (const ch of seed) h = ((h << 5) - h + ch.charCodeAt(0)) | 0;
  return "CS-" + Math.abs(h).toString(36).toUpperCase().padStart(6, "0").slice(0, 6);
}
function onPartnerSaveRequest() {
  state.partnerSaveRequested = true;
  if (state.saveRequested) completeSaveStranger();
  else toast("⭐ Your stranger wants to save this connection. Tap “Save stranger” if you agree.");
}
function completeSaveStranger() {
  const code = reconnectCode();
  const saved = store.get("savedStrangers", []);
  if (!saved.some((s) => s.code === code)) {
    saved.push({ code, at: new Date().toISOString(), label: $("#partnerTitle").textContent + " · " + $("#partnerSub").textContent });
    store.set("savedStrangers", saved);
  }
  systemMsg(`⭐ Saved stranger! Your reconnect code is ${code} — it is stored only in this browser.`);
  toast("Saved stranger ⭐ Code: " + code);
  renderSaved();
}
function renderSaved() {
  const saved = store.get("savedStrangers", []);
  $("#savedBox").hidden = !saved.length;
  $("#savedList").innerHTML = saved.map((s) =>
    `<li><span>${esc(s.label || "Campus Stranger")}</span><code>${esc(s.code)}</code></li>`).join("");
}

/* ---------- matching (Supabase Realtime) ---------- */
function initSupabase() {
  if (!CONFIGURED || state.supabase) return;
  state.supabase = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
  state.lobby = state.supabase.channel("campus-lobby", { config: { presence: { key: sessionId } } });
  state.lobby
    .on("presence", { event: "sync" }, onLobbySync)
    .on("broadcast", { event: "match-invite" }, ({ payload }) => onInvite(payload))
    .on("broadcast", { event: "match-accept" }, ({ payload }) => onAccept(payload))
    .subscribe(async (status) => {
      if (status === "SUBSCRIBED") await trackLobby("idle");
    });
}
async function trackLobby(status) {
  if (!state.lobby) return;
  await state.lobby.track({ id: sessionId, deviceId, status, filters: state.filters,
    me: state.me, since: state.waitStarted || Date.now() });
}
function lobbyPeers() {
  if (!state.lobby) return [];
  return Object.values(state.lobby.presenceState()).flat().filter((p) => p.id !== sessionId);
}
function onLobbySync() {
  const peers = lobbyPeers();
  const online = peers.length + 1;
  $("#onlineCount").textContent = CONFIGURED ? online : "—";
  $("#queueOnline").textContent = online;
  const counts = { IUB: 0, NSU: 0, AIUB: 0 };
  const mine = $("#myUniSel")?.value || state.me.uni;
  if (counts[mine] !== undefined) counts[mine]++;
  peers.forEach((p) => { const u = p.me?.uni; if (counts[u] !== undefined) counts[u]++; });
  const label = `IUB ${counts.IUB} · NSU ${counts.NSU} · AIUB ${counts.AIUB}`;
  $("#queueUniCounts").textContent = label + " online";
  $("#onlinePill").title = "Students online now — " + label;
  if (state.waiting) tryMatch();
}
function wideningLevel() {
  const waited = (Date.now() - state.waitStarted) / 1000;
  return waited > 60 ? 3 : waited > 40 ? 2 : waited > 20 ? 1 : 0;
}
function uniMatches(pref, myUni, peerUni) {
  if (!pref || pref === "any") return true;
  if (pref === "same") return Boolean(myUni && peerUni && myUni === peerUni);
  return peerUni === pref;
}
function compatible(peer) {
  if (!peer || peer.status !== "waiting") return false;
  if (store.get("blocks", []).includes(peer.deviceId)) return false;
  const lvl = wideningLevel();
  const f = state.filters, pf = peer.filters || {};
  if (lvl < 3 && pf.mode !== f.mode) return false;
  // university preference both ways; widens at level 2 (40s) like department
  if (lvl < 2) {
    if (!uniMatches(f.uni, state.me.uni, peer.me?.uni)) return false;
    if (!uniMatches(pf.uni, peer.me?.uni, state.me.uni)) return false;
  }
  // department: I want theirs (peer.me.dept), they want mine — "any" always passes
  if (lvl < 2) {
    if (f.dept !== "any" && peer.me?.dept && peer.me.dept !== f.dept) return false;
    if (pf.dept && pf.dept !== "any" && state.me.dept && pf.dept !== state.me.dept) return false;
  }
  if (lvl < 1) {
    if (f.year !== "any" && peer.me?.year && peer.me.year !== f.year) return false;
    if (pf.year && pf.year !== "any" && state.me.year && pf.year !== state.me.year) return false;
  }
  return true;
}
function tryMatch() {
  // Deterministic initiator (smaller session id) avoids double invites.
  const candidates = lobbyPeers().filter(compatible).sort((a, b) => a.since - b.since);
  const peer = candidates.find((p) => sessionId < p.id);
  if (!peer || state._inviting) return;
  state._inviting = peer.id;
  const roomId = "r-" + Math.random().toString(36).slice(2, 12);
  const ice = pick(ICEBREAKERS[state.filters.mode] || ICEBREAKERS.casual);
  state.lobby.send({ type: "broadcast", event: "match-invite",
    payload: { to: peer.id, from: sessionId, roomId, icebreaker: ice,
      fromInfo: { deviceId, me: state.me, mode: state.filters.mode } } });
  state._pendingRoom = { roomId, icebreaker: ice, peer };
  clearTimeout(state.inviteTimer);
  state.inviteTimer = setTimeout(() => { state._inviting = null; state._pendingRoom = null; if (state.waiting) tryMatch(); }, 6000);
}
function onInvite(p) {
  if (p.to !== sessionId || !state.waiting) return;
  if (store.get("blocks", []).includes(p.fromInfo?.deviceId)) return;
  state.lobby.send({ type: "broadcast", event: "match-accept",
    payload: { to: p.from, from: sessionId, roomId: p.roomId,
      fromInfo: { deviceId, me: state.me } } });
  joinRoom(p.roomId, p.icebreaker, { id: p.from, deviceId: p.fromInfo.deviceId, me: p.fromInfo.me });
}
function onAccept(p) {
  if (p.to !== sessionId || !state._pendingRoom || p.roomId !== state._pendingRoom.roomId) return;
  const { roomId, icebreaker } = state._pendingRoom;
  joinRoom(roomId, icebreaker, { id: p.from, deviceId: p.fromInfo.deviceId, me: p.fromInfo.me });
}

/* ---------- room lifecycle ---------- */
function resetChatState() {
  state.messages = []; state.sentCount = 0; state.recvCount = 0; state.warnings = 0;
  state.saveRequested = false; state.partnerSaveRequested = false; state.nextArmed = false;
  $("#messages").innerHTML = ""; $("#typing").hidden = true;
  $("#partnerBanner").hidden = true; $("#saveStrangerBtn").hidden = true;
  const nb = $("#nextBtn"); nb.classList.remove("armed"); nb.textContent = "Next ⏭";
}
function partnerTitle(me) {
  return me?.uni && me.uni !== "other" ? me.uni + " student" : "Campus Stranger";
}
function partnerLabel(me) {
  const bits = [];
  if (me?.uni && me.uni !== "other") bits.push(me.uni + " student");
  if (me?.dept) bits.push(me.dept);
  if (me?.year) bits.push(me.year === "grad" ? "Graduate" : me.year + ["st","nd","rd","th"][me.year - 1] + " year");
  return bits.length ? bits.join(" · ") + " · Anonymous" : "Anonymous · text only";
}
function openChat(icebreaker) {
  show("chat");
  const ice = $("#icebreaker");
  ice.innerHTML = `<strong>Icebreaker:</strong> ${esc(icebreaker)}`;
  ice.hidden = false;
  $("#demoBanner").hidden = !state.demo;
  $("#input").focus();
}
function joinRoom(roomId, icebreaker, partner) {
  state.waiting = false; state._inviting = null; state._pendingRoom = null;
  clearInterval(state.queueTimer); clearTimeout(state.inviteTimer);
  state.roomId = roomId; state.partner = partner; state.demo = false;
  resetChatState();
  $("#partnerTitle").textContent = partnerTitle(partner.me);
  $("#partnerSub").textContent = partnerLabel(partner.me);
  trackLobby("chatting");
  state.room = state.supabase.channel("room-" + roomId, { config: { presence: { key: sessionId } } });
  state.room
    .on("broadcast", { event: "msg" }, ({ payload }) => receiveMsg(payload))
    .on("broadcast", { event: "typing" }, () => {
      $("#typing").hidden = false; scrollDown();
      clearTimeout(state.partnerTypingTimer);
      state.partnerTypingTimer = setTimeout(() => { $("#typing").hidden = true; }, 2500);
    })
    .on("broadcast", { event: "seen" }, () => markSeen())
    .on("broadcast", { event: "reaction" }, ({ payload }) => setReaction(payload.id, payload.emoji))
    .on("broadcast", { event: "save-request" }, () => onPartnerSaveRequest())
    .on("broadcast", { event: "leave" }, () => partnerLeft("Your stranger left the chat."))
    .on("presence", { event: "leave" }, ({ leftPresences }) => {
      if (leftPresences.some((p) => p.id === state.partner?.id)) startGrace();
    })
    .on("presence", { event: "join" }, ({ newPresences }) => {
      if (newPresences.some((p) => p.id === state.partner?.id)) cancelGrace();
    })
    .subscribe(async (status) => {
      if (status === "SUBSCRIBED") await state.room.track({ id: sessionId, deviceId });
    });
  openChat(icebreaker);
  systemMsg(`You're connected with an anonymous ${partner.me?.uni && partner.me.uni !== "other" ? partner.me.uni + " " : ""}student. Say salaam! 👋`);
  beep(990);
}
function startGrace() {
  if (state.screen !== "chat" || state.graceTimer) return;
  const b = $("#partnerBanner");
  let left = 15;
  b.textContent = `Stranger disconnected — waiting ${left}s for them to reconnect…`;
  b.hidden = false;
  state.graceTimer = setInterval(() => {
    left--;
    if (left <= 0) { cancelGrace(); partnerLeft("Your stranger disconnected."); }
    else b.textContent = `Stranger disconnected — waiting ${left}s for them to reconnect…`;
  }, 1000);
}
function cancelGrace() {
  clearInterval(state.graceTimer); state.graceTimer = null;
  if (state.screen === "chat") $("#partnerBanner").hidden = true;
}
function partnerLeft(text) {
  if (state.screen !== "chat") return;
  systemMsg(text + " Tap Next for a new stranger, or End chat.");
  $("#partnerSub").textContent = "Disconnected";
  cleanupRoom();
}
function cleanupRoom() {
  cancelGrace();
  if (state.room) { state.supabase?.removeChannel(state.room); state.room = null; }
}
function endChat(reason) {
  if (!state.demo) sendEvent("leave", {});
  cleanupRoom();
  state.partner = null; state.roomId = null; state.demo = false;
  trackLobby("idle");
  show("landing");
  if (reason === "ended") toast("Chat ended. Nothing was stored. 🧹");
}
function nextChat() {
  if (!state.demo) sendEvent("leave", {});
  cleanupRoom();
  state.partner = null; state.roomId = null;
  if (state.demo) { startDemo(); return; }
  startQueue();
}

/* ---------- queue ---------- */
function readSetup() {
  state.filters = { mode: $("#modeSel").value, dept: $("#deptSel").value, year: $("#yearSel").value, uni: $("#matchUniSel").value };
  state.me = { dept: $("#myDeptSel").value, year: $("#myYearSel").value, uni: $("#myUniSel").value };
}
function startQueue() {
  readSetup();
  if (!CONFIGURED) { toast("Backend not configured yet — add Supabase keys in config.js, or use Demo mode."); return; }
  initSupabase();
  state.demo = false; state.waiting = true; state.waitStarted = Date.now();
  show("queue");
  trackLobby("waiting");
  const notes = ["Matching by your filters…", "Still looking — filters widen after 20s…",
    "Widening university + department filters…", "Widening to any mode — hang tight…"];
  clearInterval(state.queueTimer);
  state.queueTimer = setInterval(() => {
    const s = Math.floor((Date.now() - state.waitStarted) / 1000);
    $("#queueTime").textContent = s + "s";
    $("#queueStatus").textContent = notes[wideningLevel()];
    if (state.waiting) tryMatch();
  }, 1000);
  $("#queueStatus").textContent = notes[0];
  setTimeout(() => { if (state.waiting) tryMatch(); }, 600);
}
function cancelQueue() {
  state.waiting = false; clearInterval(state.queueTimer);
  trackLobby("idle"); show("landing");
}
function startDemo() {
  readSetup();
  state.demo = true; state.waiting = false;
  state.roomId = "demo"; state.partner = { id: "bot", deviceId: "demo-bot", me: { uni: "NSU", dept: "BBA", year: "2" } };
  botIdx = 0; resetChatState();
  $("#partnerTitle").textContent = "Demo Stranger (bot)";
  $("#partnerSub").textContent = "Demo mode · not a real student";
  openChat(pick(ICEBREAKERS[state.filters.mode] || ICEBREAKERS.casual));
  systemMsg("Demo mode: replies come from a bot so you can test every feature.");
  setTimeout(() => receiveMsg({ id: "bot-" + (++state.msgSeq), text: BOT_LINES[botIdx++], time: timeNow() }), 900);
}

/* ---------- composer helpers ---------- */
function updateCounter() { $("#counter").textContent = MAX_LEN - $("#input").value.length; }
function autoGrow() {
  const i = $("#input"); i.style.height = "auto";
  i.style.height = Math.min(i.scrollHeight, 120) + "px";
}

/* ---------- init ---------- */
function init() {
  // theme + sound
  const theme = store.get("theme", "dark");
  document.documentElement.dataset.theme = theme;
  $("#themeBtn").textContent = theme === "dark" ? "🌙" : "☀️";
  $("#themeBtn").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next; store.set("theme", next);
    $("#themeBtn").textContent = next === "dark" ? "🌙" : "☀️";
  });
  const soundBtn = $("#soundBtn");
  const paintSound = () => { const on = store.get("sound", true);
    soundBtn.textContent = on ? "🔊" : "🔇"; soundBtn.setAttribute("aria-pressed", on); };
  paintSound();
  soundBtn.addEventListener("click", () => { store.set("sound", !store.get("sound", true)); paintSound(); });
  $("#safetyBtn").addEventListener("click", () => openModal("safetyModal"));

  // my-department options mirror the filter list
  const myDept = $("#myDeptSel");
  myDept.innerHTML = `<option value="">Prefer not to say</option>` +
    [...$("#deptSel").options].filter((o) => o.value !== "any")
      .map((o) => `<option>${esc(o.text)}</option>`).join("");

  // backend state
  $("#backendNotice").hidden = CONFIGURED;
  if (CONFIGURED) initSupabase(); else $("#onlineCount").textContent = "—";

  // gate
  const gate = () => {
    const ok = $("#ageCheck").checked;
    $("#startBtn").disabled = !ok;
    $("#demoBtn").disabled = !ok;
    $("#startBtn").textContent = CONFIGURED ? "Start chatting" : "Start chatting (backend needed)";
  };
  $("#ageCheck").addEventListener("change", gate); gate();

  $("#startBtn").addEventListener("click", startQueue);
  $("#demoBtn").addEventListener("click", startDemo);
  $("#cancelQueueBtn").addEventListener("click", cancelQueue);
  $("#endBtn").addEventListener("click", () => endChat("ended"));

  $("#nextBtn").addEventListener("click", () => {
    if (!state.nextArmed) {
      state.nextArmed = true;
      const b = $("#nextBtn"); b.classList.add("armed"); b.textContent = "Sure? Tap again";
      setTimeout(() => { state.nextArmed = false; b.classList.remove("armed"); b.textContent = "Next ⏭"; }, 3000);
      return;
    }
    nextChat();
  });

  $("#composer").addEventListener("submit", (e) => { e.preventDefault(); trySend(); });
  const input = $("#input");
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); trySend(); }
  });
  input.addEventListener("input", () => {
    updateCounter(); autoGrow();
    if (!state._typingSent || Date.now() - state._typingSent > 1800) {
      state._typingSent = Date.now(); sendEvent("typing", {});
    }
  });
  updateCounter();

  $("#saveImageBtn").addEventListener("click", saveChatImage);
  $("#saveStrangerBtn").addEventListener("click", () => {
    state.saveRequested = true;
    sendEvent("save-request", {});
    if (state.partnerSaveRequested) completeSaveStranger();
    else toast("⭐ Save request sent — if your stranger agrees, you'll both get a reconnect code.");
  });
  $("#blockBtn").addEventListener("click", () => {
    blockPartner(); toast("Blocked. You will not be matched with this device again."); endChat("blocked");
  });
  $("#reportBtn").addEventListener("click", () => {
    openModal(null, ["Report this stranger", `
      <p>Reporting ends the chat, blocks this device, and saves the last 50 messages <strong>on your device</strong> as evidence. For serious harm, also use the helplines in Safety.</p>
      <div class="report-reasons">
        ${["Harassment or abuse", "Sexual content", "Asked for money / scam", "Shared personal details", "Spam or advertising", "Threats or danger", "Other"].map((r) =>
          `<button type="button" data-reason="${r}">${r}</button>`).join("")}
      </div>`]);
    $$(".report-reasons button").forEach((b) => b.addEventListener("click", () => {
      closeModal(); reportPartner(b.dataset.reason);
    }));
  });

  $$("[data-open]").forEach((b) => b.addEventListener("click", () => openModal(b.dataset.open)));
  $("#modalClose").addEventListener("click", closeModal);
  $("#modalBackdrop").addEventListener("click", (e) => { if (e.target === e.currentTarget) closeModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });
  window.addEventListener("beforeunload", () => { if (state.room) sendEvent("leave", {}); });

  renderSaved();
}
document.addEventListener("DOMContentLoaded", init);
