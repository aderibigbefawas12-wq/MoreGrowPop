# ⚡ Pop Quiz Live

A real-time pop-up quiz for events. **The host is in charge.** The host drops questions from a control console, players answer on their phones, and the host's board ranks everyone by correct answers and speed. **Each player only ever sees their own board** — never other players' marks or the admin console.

Built as a single zero-dependency Node server. No database install, no build step, no npm packages.

---

## Run it

```bash
cd popquiz
node server.js
```

Then open **http://localhost:3000**. To use a different port or host code:

```bash
PORT=3000 ADMIN_CODE=MySecret123 node server.js
```

| URL | Who uses it | What it does |
|---|---|---|
| `/` | Players | Sign up / log back in. **No public leaderboard** — visitors see nothing but the sign-up form. |
| `/play` | Players | Their question, timer, answer buttons, result — and **only their own board**. |
| `/admin` | Host only | **Generate live link**, create questions, push them live, watch answers, reveal, full ranking board. |
| `/screen` | Projector / big TV | Host-controlled big-screen view of the question, countdown and full top ranking. |

**Host code:** `EVENT2026` (change it with `ADMIN_CODE`).

---

## How a quiz night runs (host is in charge)

1. **Start the server** and open `/admin` on the host's laptop. Log in with the host code.
2. **Generate live link:** click **🎯 Generate live link** in the console. It shows the join URL (`http://your-host/`) — copy it and send it to everyone (WhatsApp, slide, printed card).
3. **Players sign up** via that link with a display name, email/phone, 4-digit PIN and optional table/team. They land on `/play` and see **only their own board** — their rank, their marks, their results. They cannot see other players' boards or the admin console.
4. **Drop a question:** in `/admin`, the host decides the question type — **Choice** (4 options, tick the correct one) or **Typed answer** (players type their answer; the host enters the correct answer). Pick a time limit (up to 30s) and hit **Ask Question**. Every connected player sees it instantly.
5. **Players race:** they pick an option or type their answer. One submission locks it in. They see "answer sent" but **not** whether they were right — so nobody can shout the answer across the room. Typed-answer matching ignores capitals, spacing and punctuation.
6. **Reveal:** when the timer ends (automatic) or the host clicks **Reveal answer now**, every player sees the correct answer, their own marks, and their updated rank on their own board.
7. Repeat. The host's board accumulates the full ranking across all questions.

---

## Scoring (by how fast you answer a correct answer)

| You answered correctly in… | Marks |
|---|---|
| 0–5 seconds | **15** (10 + 5 speed bonus) |
| 5–15 seconds | **12** (10 + 2 speed bonus) |
| 15–30 seconds | **10** |
| Wrong answer, or no answer | **0** |

- **Max answer time is 30 seconds** — enforced server-side, so even a huge time value is capped.
- Ranking ties break on: total marks → total correct → faster average answer time → name.
- Only **closed** questions count, so live answers can't leak who is winning mid-question.

---

## Privacy & who sees what

- **Players** (`/play`) receive only their own row from the server — they never receive other players' marks, ranks or names. The admin console and the projector are the only places the full ranking exists.
- **Visitors** (`/`) see no board at all.
- **Projector** (`/screen`) is a host-controlled display and gets the full ranking.
- The **correct answer is never sent to players while a question is live** (server-side filtering), so curious users can't inspect the network response.

---

## Robustness (won't break no matter how many people)

- **No npm dependencies** — just Node's built-in `http`. Nothing to install or break.
- **O(1) player lookups** via in-memory token/contact indexes (not linear scans on every request).
- **Scoreboard is cached** and only recomputed when something actually changes — not on every broadcast to every client.
- **Debounced writes** to `data/db.json` so a whole room answering at the same second doesn't hammer the disk. Saves are also flushed on shutdown.
- **Verified** with an end-to-end test (signup, duplicate blocking, hidden answers, double-answer blocking, reveal, privacy) plus a **200-player concurrent load test** — all 200 signups and 200 simultaneous answers recorded cleanly with a stable board.
- Payload size is capped; every API route is wrapped so a bad request can't crash the server.

---

## How it works technically

- `server.js` — HTTP server, JSON API, Server-Sent Events (SSE) for instant updates, static file serving.
- `data/db.json` — players, questions, answers and the admin token. Created on first write; survives restarts.
- Browser clients open an SSE stream and re-render on every state change. A 6-second polling fallback keeps things in sync if a proxy blocks streaming.
- Client clocks are synced to `serverNow`, so every phone shows the same countdown even with wrong device clocks.
- Each role gets its own state payload: players get only their own board, the host gets distributions/history/full ranking, the projector gets public info + full ranking.

### API

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/register`, `/api/login` | Player accounts (contact + 4-digit PIN) |
| POST | `/api/admin/login` | Host code → admin token |
| GET | `/api/state`, `/api/events` | Current state snapshot / SSE stream (`?screen=1` for projector role) |
| POST | `/api/answer` | Submit one answer (once, before deadline) |
| POST | `/api/admin/question`, `/api/admin/close` | Drop / reveal a question |
| POST | `/api/admin/event`, `/api/admin/reset`, `/api/admin/wipe` | Settings and cleanup |

---

## Tests

```bash
node smoke-test.js    # end-to-end: signup, privacy, scoring, cap, reveal
node tier-test.js     # verifies the 15/12/10 speed tiers (~30s runtime)
node load-test.js     # 200 concurrent players — no breakage
```

---

## Assumptions (easy to change)

- **Two question types, host-chosen per question:** choice (4 options, one correct) or typed answer (player types; server matches ignoring case/spacing/punctuation).
- **Self-serve sign-up with a 4-digit PIN** instead of emailed passwords — fast on a phone, no email service needed.
- **One host account** controlled by a shared code.
- **Automatic reveal when the timer ends**, with an optional early reveal button.
- **No points** for wrong answers, to keep it fun.
- Answers are locked after one tap and can't be changed.

## Good next additions

- QR code on the projector view for one-scan joining
- Team/table scoring alongside individual rankings
- Question bank / CSV import, and a "schedule next question" queue
- Sound effects, countdown sting and a winner podium
- Export final results to CSV, printable certificates for the top 3
- Proper admin password + HTTPS before putting it on the public internet
