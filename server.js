/* Pop Quiz Live — zero-dependency real-time quiz server
 * Run: node server.js   (then open http://localhost:3000)
 * Env: PORT, ADMIN_CODE (default EVENT2026)
 *
 * Question types (host chooses):
 *   - choice: 4 options, one correct
 *   - text:   free-text answer, player types it in
 *
 * Scoring (correct answer only, max 60 seconds):
 *   0–10s   → 15 marks (10 base + 5 speed bonus)
 *   10–30s  → 10 marks (10 base, no bonus)
 *   30–60s  → 5 marks
 *   After 60s the question auto-closes; late answers are rejected.
 *   Wrong / no answer → 0
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const ADMIN_CODE = process.env.ADMIN_CODE || 'EVENT2026';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const MAX_DURATION = 60; // hard cap on answer time (1 minute)

/* ---------------------------------------------------------------- storage */
function load() {
  try {
    const d = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    d.players = d.players || [];
    d.questions = d.questions || [];
    return d;
  } catch (_) {
    return {
      eventName: 'MoreGrow Pop Quiz',
      players: [],
      questions: [],
      currentQuestionId: null,
      adminToken: null,
      createdAt: Date.now()
    };
  }
}
let db = load();
let saveTimer = null;
function save() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, DB_FILE);
  } catch (e) { console.error('save error:', e.message); }
}
function saveDebounced() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; save(); }, 250);
}
const uid = () => crypto.randomBytes(9).toString('hex');
const tok = () => crypto.randomBytes(20).toString('hex');
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/* O(1) lookups so the app stays snappy with thousands of players. */
const playerByToken = new Map();
const playerByContact = new Map();
function rebuildIndexes() {
  playerByToken.clear();
  playerByContact.clear();
  for (const p of db.players) {
    playerByToken.set(p.token, p);
    playerByContact.set(p.contact, p);
  }
}
rebuildIndexes();

/* ------------------------------------------------------------------ model */
const currentQ = () => db.questions.find(q => q.id === db.currentQuestionId) || null;
const deadline = q => q.openedAt + q.durationSec * 1000;

// Normalise a typed answer for comparison.
function normAnswer(s) {
  return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.,!?;:'"]/g, '').trim();
}
// Levenshtein edit distance between two strings.
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}
// Fuzzy word match: two words are "close" if their edit distance is small.
// Short words (≤4 chars): allow 1 typo. Longer words: allow 2 typos.
function wordClose(a, b) {
  if (a === b) return true;
  const d = levenshtein(a, b);
  const maxLen = Math.max(a.length, b.length);
  if (maxLen <= 4) return d <= 1;
  return d <= 2;
}
// Does the player's typed answer match the correct answer?
// Order-independent AND typo-tolerant: as long as the player writes the
// answer's words in any arrangement, with minor spelling mistakes, it counts
// as correct (e.g. correct "dr arthur furst" matches "furst arthur" or
// "fust arthur"). Only completely different spellings are rejected.
function textMatches(player, correct) {
  const p = normAnswer(player);
  const c = normAnswer(correct);
  if (!p || !c) return false;
  if (p === c) return true;
  // Split into words for order-independent matching.
  const pw = p.split(' ').filter(Boolean);
  const cw = c.split(' ').filter(Boolean);
  const sortW = a => [...a].sort().join(' ');
  // Same set of words, different order.
  if (sortW(pw) === sortW(cw)) return true;
  // Exact subset: every word the player typed appears in the correct answer.
  if (pw.length > 0 && pw.every(w => cw.includes(w))) return true;
  // FUZZY subset: every player word fuzzy-matches some correct word.
  // Allows minor typos (e.g. "fust" matches "furst", "arthur" matches "arthur").
  if (pw.length > 0 && pw.every(w => cw.some(cw2 => wordClose(w, cw2)))) return true;
  // Allow partial: player wrote more detail but includes the answer.
  return p.includes(c) || c.includes(p);
}

// Marks for a CORRECT answer, tiered by how quickly it was submitted.
function pointsForCorrect(ms) {
  const t = ms / 1000;
  if (t <= 10) return 15;   // 10 base + 5 speed bonus
  if (t <= 30) return 10;   // 10 base, no bonus
  return 5;                  // 30–60s window
}

/* Scoreboard is cached and invalidated on any change.
 * Counts closed questions AND the live question, so the admin leaderboard
 * moves the moment a player answers — live ranking, not just at close. */
let scoreboardCache = null;
function invalidateScoreboard() { scoreboardCache = null; }
function scoreboard() {
  if (scoreboardCache) return scoreboardCache;
  const liveId = db.currentQuestionId;
  const counted = db.questions.filter(q => q.status === 'closed' || q.id === liveId);
  const board = db.players.map(p => {
    let points = 0, correct = 0, answered = 0, totalMs = 0;
    for (const q of counted) {
      const r = q.responses[p.id];
      if (!r) continue;
      answered++; totalMs += r.ms; points += r.points;
      if (r.correct) correct++;
    }
    return {
      id: p.id, name: p.name,
      points, correct, answered,
      avgMs: answered ? Math.round(totalMs / answered) : 0
    };
  })
    .sort((a, b) => b.points - a.points || b.correct - a.correct
      || a.avgMs - b.avgMs || a.name.localeCompare(b.name))
    .map((p, i) => ({ ...p, rank: i + 1 }));
  scoreboardCache = board;
  return board;
}

function distribution(q) {
  const counts = [0, 0, 0, 0];
  Object.values(q.responses || {}).forEach(r => {
    if (Number.isInteger(r.optionIndex)) counts[r.optionIndex]++;
  });
  return counts;
}

function publicQuestion(role, playerId) {
  const q = currentQ();
  if (!q) return null;
  const isAdmin = role === 'admin';
  const revealed = q.status === 'closed';
  // A player who has already answered sees the correct answer immediately —
  // so wrong-answerers get the right answer on their board without waiting.
  const playerAnswered = !!(playerId && q.responses[playerId]);
  const revealToPlayer = revealed || playerAnswered;
  const base = {
    id: q.id, text: q.text, type: q.type,
    durationSec: q.durationSec, openedAt: q.openedAt,
    closedAt: q.closedAt || null, status: q.status, autoClosed: !!q.autoClosed,
    number: q.number,
    responseCount: Object.keys(q.responses || {}).length,
    totalPlayers: db.players.length
  };
  if (q.type === 'text') {
    return {
      ...base,
      options: null,
      correctAnswer: (revealToPlayer || isAdmin) ? q.correctAnswer : null,
      correctCount: (revealToPlayer || isAdmin)
        ? Object.values(q.responses || {}).filter(r => r.correct).length : null
    };
  }
  // choice question
  return {
    ...base,
    options: q.options,
    correctIndex: (revealToPlayer || isAdmin) ? q.correctIndex : null,
    distribution: (revealToPlayer || isAdmin) ? distribution(q) : null,
    correctCount: (revealToPlayer || isAdmin)
      ? Object.values(q.responses || {}).filter(r => r.correct).length : null
  };
}

function myHistory(playerId, role) {
  return db.questions.map(q => {
    const r = q.responses[playerId];
    const revealed = q.status === 'closed';
    // A player sees their own result (and the correct answer) the moment they
    // answer — even while the question is still live. Others must wait for close.
    const selfRevealed = revealed || !!r;
    const base = {
      number: q.number, text: q.text, type: q.type, status: q.status,
      correct: r ? (selfRevealed ? r.correct : null) : null,
      points: r ? (selfRevealed ? r.points : null) : null,
      ms: r ? r.ms : null
    };
    if (q.type === 'text') {
      base.correctAnswer = (selfRevealed || role === 'admin') ? q.correctAnswer : null;
      base.playerAnswer = r ? r.textAnswer : null;
    } else {
      base.correctIndex = (selfRevealed || role === 'admin') ? q.correctIndex : null;
      base.optionIndex = r ? r.optionIndex : null;
    }
    return base;
  }).reverse();
}

function stateFor(role, playerId) {
  const q = currentQ();
  const board = scoreboard();
  const me = playerId ? board.find(p => p.id === playerId) : null;

  let leaderboard;
  if (role === 'admin' || role === 'screen') leaderboard = board;
  else if (role === 'player') leaderboard = me ? [me] : [];
  else leaderboard = [];

  const s = {
    serverNow: Date.now(),
    eventName: db.eventName,
    role,
    totalPlayers: db.players.length,
    totalQuestions: db.questions.length,
    leaderboard,
    me: me || null,
    question: publicQuestion(role, playerId),
    myAnswer: null,
    myHistory: role === 'player' ? myHistory(playerId, role) : null
  };
  if (q && playerId && q.responses[playerId]) {
    const r = q.responses[playerId];
    // Reveal the player's own result immediately after they answer —
    // no need to wait for the question to close.
    s.myAnswer = {
      ms: r.ms,
      correct: r.correct,
      points: r.points
    };
    if (q.type === 'text') {
      s.myAnswer.textAnswer = r.textAnswer;
    } else {
      s.myAnswer.optionIndex = r.optionIndex;
    }
  }
  if (role === 'admin') {
    s.admin = {
      history: db.questions.map(x => ({
        id: x.id, number: x.number, text: x.text, type: x.type, status: x.status,
        correctIndex: x.correctIndex, options: x.options,
        correctAnswer: x.correctAnswer,
        responses: Object.keys(x.responses || {}).length,
        correctCount: Object.values(x.responses || {}).filter(r => r.correct).length,
        durationSec: x.durationSec
      })).reverse(),
      players: db.players.map(p => ({ id: p.id, name: p.name, contact: p.contact }))
    };
  }
  return s;
}

function autoClose() {
  const q = currentQ();
  if (!q || q.status !== 'live') return false;
  if (Date.now() < deadline(q)) return false;
  q.status = 'closed';
  q.closedAt = deadline(q);
  q.autoClosed = true;
  commit();
  return true;
}

function commit() {
  invalidateScoreboard();
  saveDebounced();
  broadcast();
}

/* ------------------------------------------------------------ realtime SSE */
const clients = new Set();
function push(c) {
  try {
    c.res.write('event: state\ndata: ' + JSON.stringify(stateFor(c.role, c.playerId)) + '\n\n');
  } catch (_) { clients.delete(c); }
}
function broadcast() { for (const c of clients) push(c); }
function openStream(res, role, playerId) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  const c = { res, role, playerId };
  clients.add(c);
  push(c);
  const ka = setInterval(() => { try { res.write(': ping\n\n'); } catch (_) {} }, 20000);
  res.on('close', () => { clearInterval(ka); clients.delete(c); });
}

/* -------------------------------------------------------------- http utils */
function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}
function fail(msg, status) { const e = new Error(msg); e.status = status || 400; throw e; }
function body(req) {
  return new Promise((resolve, reject) => {
    let s = '';
    req.on('data', c => {
      s += c;
      if (s.length > 1e6) { reject(new Error('Payload too large')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(s ? JSON.parse(s) : {}); } catch (_) { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}
function identify(req, url) {
  const t = String(req.headers['x-token'] || url.searchParams.get('token') || '');
  if (t && db.adminToken && t === db.adminToken) return { role: 'admin', playerId: null };
  const p = playerByToken.get(t);
  if (p) return { role: 'player', playerId: p.id };
  if (url.searchParams.get('screen') === '1') return { role: 'screen', playerId: null };
  return { role: 'guest', playerId: null };
}
const needAdmin = id => { if (id.role !== 'admin') fail('Host login required', 403); };
const needPlayer = id => { if (id.role !== 'player') fail('Please sign in again', 403); };

/* ------------------------------------------------------------------- routes */
async function api(req, res, url) {
  const p = url.pathname;
  const id = identify(req, url);
  const b = req.method === 'POST' ? await body(req) : {};

  // Keep-alive ping — wakes the server on idle hosts. No side effects.
  if (p === '/api/ping' && req.method === 'GET') {
    return send(res, 200, { ok: true, ts: Date.now() });
  }

  if (p === '/api/state' && req.method === 'GET') {
    return send(res, 200, stateFor(id.role, id.playerId));
  }
  if (p === '/api/events' && req.method === 'GET') {
    return openStream(res, id.role, id.playerId);
  }

  if (p === '/api/register' && req.method === 'POST') {
    const name = String(b.name || '').trim().slice(0, 40);
    const contact = String(b.contact || '').trim().toLowerCase().slice(0, 80);
    const pin = String(b.pin || '').trim();
    if (name.length < 2) fail('Please enter your name (at least 2 characters).');
    if (contact.length < 3) fail('Please enter an email or phone number.');
    if (!/^\d{4}$/.test(pin)) fail('Your PIN must be exactly 4 digits.');
    if (playerByContact.has(contact)) fail('That email / phone is already registered. Try logging in instead.');
    const player = { id: uid(), token: tok(), name, contact, pin, createdAt: Date.now() };
    db.players.push(player);
    playerByToken.set(player.token, player);
    playerByContact.set(player.contact, player);
    commit();
    return send(res, 200, { token: player.token, role: 'player', name: player.name });
  }

  if (p === '/api/login' && req.method === 'POST') {
    const contact = String(b.contact || '').trim().toLowerCase();
    const pin = String(b.pin || '').trim();
    const player = playerByContact.get(contact);
    if (!player || player.pin !== pin) fail('No account found with that email / phone and PIN.');
    return send(res, 200, { token: player.token, role: 'player', name: player.name });
  }

  // Unified join: enter your email/phone and you're in.
  // Existing account → log in instantly. No account → create one on the spot
  // with a random PIN (player never needs to remember it).
  if (p === '/api/join' && req.method === 'POST') {
    const contact = String(b.contact || '').trim().toLowerCase().slice(0, 80);
    const name = String(b.name || '').trim().slice(0, 40);
    const password = String(b.password || '').trim();
    if (contact.length < 3) fail('Please enter your email or phone number.');
    if (password.length < 4) fail('Please set a password (at least 4 characters).');
    const existing = playerByContact.get(contact);
    if (existing) {
      // Account exists — validate the password before logging in.
      if (existing.pin !== password) fail('Incorrect password. Please try again.', 401);
      return send(res, 200, { token: existing.token, role: 'player', name: existing.name, isNew: false });
    }
    // New player — create the account with the chosen password.
    const finalName = name.length >= 2 ? name : ('Player ' + Math.floor(1000 + Math.random() * 9000));
    const player = {
      id: uid(), token: tok(), name: finalName, contact,
      pin: password,
      createdAt: Date.now()
    };
    db.players.push(player);
    playerByToken.set(player.token, player);
    playerByContact.set(player.contact, player);
    commit();
    return send(res, 200, { token: player.token, role: 'player', name: player.name, isNew: true });
  }

  if (p === '/api/admin/login' && req.method === 'POST') {
    if (String(b.code || '').trim() !== ADMIN_CODE) fail('Incorrect host code.', 401);
    if (!db.adminToken) { db.adminToken = tok(); saveDebounced(); }
    return send(res, 200, { token: db.adminToken, role: 'admin' });
  }

  if (p === '/api/answer' && req.method === 'POST') {
    needPlayer(id);
    const q = currentQ();
    if (!q || q.status !== 'live') fail('No question is live right now.');
    // 60s answer window applies; the question auto-closes after its max answer
    // time. Late answers are rejected. The host can also close it manually.
    if (Date.now() >= deadline(q)) fail('Time is up for this question.');
    if (q.responses[id.playerId]) fail('You already answered this one.');
    const now = Date.now();
    const ms = Math.max(0, now - q.openedAt);
    let correct;
    let resp;
    if (q.type === 'text') {
      const textAnswer = String(b.textAnswer || '').trim().slice(0, 200);
      if (!textAnswer) fail('Please type your answer.');
      correct = textMatches(textAnswer, q.correctAnswer);
      resp = { textAnswer, ms, correct, points: correct ? pointsForCorrect(ms) : 0, at: now };
    } else {
      const optionIndex = Number(b.optionIndex);
      if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 3) fail('Invalid answer.');
      correct = optionIndex === q.correctIndex;
      resp = { optionIndex, ms, correct, points: correct ? pointsForCorrect(ms) : 0, at: now };
    }
    q.responses[id.playerId] = resp;
    commit();
    // Return the player's result immediately so they see whether they were
    // right and (if wrong) the correct answer — no waiting for close.
    const result = {
      ok: true,
      correct,
      points: resp.points,
      seconds: Math.round((ms / 1000) * 10) / 10,
      questionId: q.id
    };
    if (q.type === 'text') {
      result.textAnswer = resp.textAnswer;
      result.correctAnswer = q.correctAnswer;
    } else {
      result.optionIndex = resp.optionIndex;
      result.correctIndex = q.correctIndex;
      result.correctOption = q.options[q.correctIndex];
    }
    return send(res, 200, result);
  }

  if (p === '/api/admin/question' && req.method === 'POST') {
    needAdmin(id);
    const text = String(b.text || '').trim().slice(0, 400);
    const type = String(b.type || 'choice').trim();
    const durationSec = clamp(Number(b.durationSec) || 60, 10, MAX_DURATION);
    if (text.length < 5) fail('Write a question first.');
    if (type !== 'choice' && type !== 'text') fail('Invalid question type.');

    let correctIndex = null, options = null, correctAnswer = null;
    if (type === 'choice') {
      options = (Array.isArray(b.options) ? b.options : []).map(o => String(o || '').trim().slice(0, 120));
      correctIndex = Number(b.correctIndex);
      if (options.length !== 4 || options.some(o => !o)) fail('Fill in all four answer options.');
      if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) fail('Pick the correct answer.');
    } else {
      correctAnswer = String(b.correctAnswer || '').trim().slice(0, 200);
      if (!correctAnswer) fail('Enter the correct answer for a text question.');
    }

    const prev = currentQ();
    if (prev && prev.status === 'live') { prev.status = 'closed'; prev.closedAt = Date.now(); }
    const q = {
      id: uid(), number: db.questions.length + 1, text, type,
      options, correctIndex, correctAnswer,
      durationSec, status: 'live', openedAt: Date.now(), closedAt: null, responses: {}
    };
    db.questions.push(q);
    db.currentQuestionId = q.id;
    commit();
    return send(res, 200, { ok: true, questionId: q.id });
  }

  if (p === '/api/admin/close' && req.method === 'POST') {
    needAdmin(id);
    const q = currentQ();
    if (!q || q.status !== 'live') fail('No live question to close.');
    q.status = 'closed';
    q.closedAt = Math.min(Date.now(), deadline(q));
    commit();
    return send(res, 200, { ok: true });
  }

  if (p === '/api/admin/event' && req.method === 'POST') {
    needAdmin(id);
    const name = String(b.name || '').trim().slice(0, 60);
    if (name.length < 2) fail('Event name is too short.');
    db.eventName = name; commit();
    return send(res, 200, { ok: true });
  }

  if (p === '/api/admin/reset' && req.method === 'POST') {
    needAdmin(id);
    db.questions = [];
    db.currentQuestionId = null;
    commit();
    return send(res, 200, { ok: true });
  }

  if (p === '/api/admin/wipe' && req.method === 'POST') {
    needAdmin(id);
    db.players = []; db.questions = []; db.currentQuestionId = null;
    rebuildIndexes();
    commit();
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { error: 'Unknown endpoint' });
}

/* ------------------------------------------------------------ static files */
const PAGES = {
  '/': 'index.html', '/index.html': 'index.html',
  '/play': 'play.html', '/play.html': 'play.html',
  '/admin': 'admin.html', '/admin.html': 'admin.html',
  '/screen': 'screen.html', '/screen.html': 'screen.html'
};
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.ogg': 'video/ogg', '.mp3': 'audio/mpeg'
};
function staticFile(req, res, pathname) {
  const rel = PAGES[pathname] || pathname.replace(/^\/+/, '');
  const file = path.join(PUBLIC_DIR, rel);
  if (!file.startsWith(PUBLIC_DIR)) return send(res, 403, { error: 'Forbidden' });
  fs.stat(file, (err, stat) => {
    if (err) return send(res, 404, { error: 'Not found' });
    const ext = path.extname(file).toLowerCase();
    const ctype = MIME[ext] || 'application/octet-stream';
    // Support HTTP Range requests for video/audio so browsers can stream & seek.
    const range = handleRange(res, req, file, stat, ctype);
    if (range) return; // range response already sent
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, { error: 'Not found' });
      res.writeHead(200, {
        'Content-Type': ctype,
        'Content-Length': stat.size,
        'Cache-Control': 'no-store'
      });
      res.end(data);
    });
  });
}
function handleRange(res, req, file, stat, ctype) {
  const range = req.headers['range'];
  if (!range) return null;
  const m = /bytes=(\d*)-(\d*)/.exec(range);
  if (!m) return null;
  let start = m[1] ? parseInt(m[1], 10) : 0;
  let end = m[2] ? parseInt(m[2], 10) : stat.size - 1;
  if (start >= stat.size || start > end) {
    res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
    res.end();
    return true;
  }
  end = Math.min(end, stat.size - 1);
  res.writeHead(206, {
    'Content-Type': ctype,
    'Content-Range': `bytes ${start}-${end}/${stat.size}`,
    'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store'
  });
  fs.createReadStream(file, { start, end }).pipe(res);
  return true;
}

/* ------------------------------------------------------------------ server */
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  if (url.pathname.startsWith('/api/')) {
    api(req, res, url).catch(e => send(res, e.status || 400, { error: e.message || 'Server error' }));
    return;
  }
  staticFile(req, res, url.pathname);
});

function shutdown() { try { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; } save(); } catch (_) {} process.exit(0); }
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Keep-alive: Render (and other free hosts) suspend idle servers after ~15 min.
// Periodically ping ourselves so the process stays awake during an event —
// mid-quiz, we can't afford a cold start that drops every player's connection.
const KEEPALIVE_INTERVAL = 5 * 60 * 1000; // 5 minutes
setInterval(() => {
  const req = http.request({
    hostname: '127.0.0.1', port: PORT, path: '/api/ping', method: 'GET',
    timeout: 10000, headers: { 'Connection': 'close' }
  }, () => {});
  req.on('error', () => {});
  req.on('timeout', () => { req.destroy(); });
  req.end();
}, KEEPALIVE_INTERVAL);

// Auto-close: the question closes automatically after its max answer time
// (60s). Late answers are rejected. The host can also close it manually.
setInterval(() => { if (autoClose()) broadcast(); }, 1000);

server.listen(PORT, HOST, () => {
  console.log(`MoreGrow Pop Quiz running on http://${HOST}:${PORT}`);
  console.log(`Host code: ${ADMIN_CODE}  ·  Max answer time: ${MAX_DURATION}s`);
  console.log(`Keep-alive: on (every ${KEEPALIVE_INTERVAL / 1000}s)`);
});
