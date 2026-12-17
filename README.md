# Campus Strangers — IUB, NSU & AIUB

Anonymous, text-only student chat for students of IUB (Independent
University, Bangladesh), NSU (North South University) and AIUB (American
International University-Bangladesh), all together in one pool.
**Unofficial student project — not affiliated with, endorsed by, or
operated by IUB, NSU, or AIUB.** No university logos are used.
Original design and copy; feature ideas researched in `RESEARCH.md`.

No signup, no profile, no database, no stored chat history. Real matching
between different visitors runs on **Supabase Realtime** (presence +
broadcast channels only).

## Files

| File | Purpose |
|---|---|
| `index.html` | Page structure: landing, queue, chat, modals |
| `styles.css` | Neutral indigo/violet + cyan/orange theme (no university logo), dark + light, mobile-first |
| `app.js` | Matching, chat, safety filters, demo bot, all interactions |
| `config.js` | **You fill this in**: Supabase URL + anon key |
| `RESEARCH.md` | Research findings and design decisions |

## Go live (5 minutes)

1. Create a free project at https://supabase.com (any region; Singapore is
   closest to Dhaka).
2. In the project: **Project Settings → API**. Copy the **Project URL** and
   the **anon / public** key. (Never use the `service_role` key in a website.)
3. Paste both into `config.js`:
   ```js
   window.APP_CONFIG = {
     SUPABASE_URL: "https://YOUR-PROJECT.supabase.co",
     SUPABASE_ANON_KEY: "eyJhbGciOi..."
   };
   ```
   No tables, SQL, or auth setup needed — Realtime presence/broadcast works
   with the anon key out of the box.
4. Deploy the folder as a static site:
   - **GitHub Pages**: push to a repo → Settings → Pages → deploy from branch.
   - **Vercel / Netlify / Cloudflare Pages**: import the folder, no build step.
5. Open the site in two browsers/phones, accept the 18+ gate, tap
   **Start chatting** on both — you will be matched.

Until `config.js` is filled, the site shows a clear "backend not configured"
notice and only **Demo mode** (bot) works — it never fakes a real match.

## How matching works

- Every visitor joins a `campus-lobby` presence channel with a random session
  id, a random device code (browser-local, for blocks), status
  (`idle`/`waiting`/`chatting`), and their chosen filters.
- Online count = lobby presence size.
- When you tap Start, you become `waiting`. The waiting user with the
  lexicographically smaller session id deterministically invites the
  longest-waiting compatible peer (mode must match; university preference —
  same university / any / a specific one of IUB, NSU, AIUB — plus
  department/year filters respected both ways; blocked devices excluded).
  Your university travels in the presence payload, and the queue shows
  per-university online counts.
- Filters **widen automatically**: after 20s year is ignored, 40s university
  + department, 60s mode — queue screen explains this live.
- On accept, both join a private `room-<random>` broadcast channel. Messages,
  typing, seen, reactions, save-stranger requests and leave events are
  broadcast there and **never written to a database**.
- Partner presence-leave starts a 15-second reconnect grace countdown.

## Features

18+ & rules gate · university selector (your university + match with same /
any / IUB / NSU / AIUB) · mode (Casual / Study buddy / Campus help) +
combined department list (BBA, CSE, EEE, English, Economics, HRM, Marketing,
Finance, MIS, Media & Communication, Law, Pharmacy, Architecture, Public
Health) + year filters · partner label shows their university/department/year
· per-university online counts · shared multi-campus icebreaker · typing indicator · seen ticks · emoji reactions · timestamps ·
contact masking (phone/email/URL/@handle) · severe-abuse blocking, mild-rude
blur-to-reveal · bKash/Nagad money warnings · under-18 reminder · crisis
banner with 999 + Kaan Pete Roi · report (last-50 evidence saved on device,
auto-block + end) · block (never rematch that device) · save stranger after
10+ mutual messages → reconnect code in localStorage · save chat as PNG image
(canvas) · dark/light + sound toggles persisted · double-tap Next · rate
limiting + 500-char counter · fully responsive, keyboard send, ARIA labels ·
privacy / rules / safety modals · labelled Demo-bot mode for testing.

## Safety notes & limits (read before public launch)

- Client-side filters can be bypassed by a determined user; they are a first
  line, not moderation. There is **no server-side ban/report review** in this
  build — reports live on the reporter's device. For a public launch, add a
  Supabase `reports` table + RLS insert-only policy and an admin review habit,
  plus a bot check (e.g. Cloudflare Turnstile) on the start button.
- Anyone with the anon key can join the realtime channels; room names are
  random and unlisted, but this is not end-to-end encryption. Do not market
  it as such.
- The 18+ gate is self-declared. Keep helplines visible; respond to abuse
  reports promptly if you operate it publicly.
- Do not use any university's official logo or imply endorsement by IUB, NSU, or AIUB.

## Local test

```bash
cd iub-strangers
python3 -m http.server 8000
# open http://localhost:8000 — accept the gate, use Demo mode
node --check app.js   # syntax check
```
