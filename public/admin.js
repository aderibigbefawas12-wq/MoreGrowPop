/* Host / admin console — uses shared PQ helpers (token auth, SSE) */
const $ = (id) => document.getElementById(id);
const esc = PQ.esc;
let questionType = 'choice';
let fsStreamStop = null; // stops the SSE listener used by the fullscreen overlay

function showError(msg) { const e = $('error'); if (!e) return; e.textContent = msg; e.classList.add('show'); clearTimeout(showError._t); showError._t = setTimeout(() => e.classList.remove('show'), 5000); }

/* ---------------- question form ---------------- */
function setQuestionType(t) {
  questionType = t;
  $('optsWrap').style.display = t === 'choice' ? '' : 'none';
  $('textWrap').style.display = t === 'text' ? '' : 'none';
  document.querySelectorAll('#typeToggle button').forEach(b =>
    b.classList.toggle('active', b.dataset.type === t));
}
function readForm() {
  const text = $('q1-text').value.trim();
  if (text.length < 5) return { error: 'Write a question first.' };
  if (questionType === 'choice') {
    const options = ['q1', 'q2', 'q3', 'q4'].map(id => $(id).value.trim());
    if (options.length !== 4 || options.some(o => !o)) return { error: 'Fill in all four answer options.' };
    const radios = document.querySelectorAll('input[name="correct"]');
    const correctIndex = [...radios].findIndex(r => r.checked);
    if (correctIndex < 0) return { error: 'Pick the correct option.' };
    return { text, type: 'choice', options, correctIndex };
  }
  const correctAnswer = $('correctAnswer').value.trim();
  if (!correctAnswer) return { error: 'Enter the correct answer for a typed-answer question.' };
  return { text, type: 'text', correctAnswer };
}
async function submitQuestion(e) {
  e.preventDefault();
  const f = readForm();
  if (f.error) { showError(f.error); return; }
  $('submitBtn').disabled = true;
  try {
    await PQ.call('/api/admin/question', 'POST', f);
    clearForm();
    render();
  } catch (err) { showError(err.message); }
  finally { $('submitBtn').disabled = false; }
}
function clearForm() {
  $('q1-text').value = '';
  ['q1', 'q2', 'q3', 'q4'].forEach(id => $(id).value = '');
  document.querySelectorAll('input[name="correct"]').forEach(r => { r.checked = false; });
  $('correctAnswer').value = '';
}

/* ---------------- shell ---------------- */
function renderQuestion(q) {
  const card = $('questionCard');
  if (!q) { card.innerHTML = '<h2 class="muted">Nothing live right now.</h2>'; return; }
  const live = q.status === 'live';
  let ans = '';
  if (q.type === 'choice') {
    const dist = q.distribution || [0, 0, 0, 0];
    ans = '<div class="dist">' + (q.options || []).map((o, i) => {
      const pct = dist[i] || 0;
      const p = q.totalPlayers ? Math.round((pct / q.totalPlayers) * 100) : 0;
      const isRight = i === q.correctIndex;
      return `<div class="distrow"><b>${String.fromCharCode(65 + i)}</b>
        <div class="distbar"><i class="${isRight ? 'right' : ''}" style="width:${p}%"></i></div>
        <span class="mono">${p}%</span></div>`;
    }).join('') + '</div>';
  } else {
    ans = `<div class="notice">Correct answer: <b>${esc(q.correctAnswer)}</b></div>
      <div class="hint">${q.correctCount || 0} of ${q.responseCount || 0} players answered correctly.</div>`;
  }
  card.innerHTML =
    `<div class="spread">
       <h2>${live ? 'Live question' : 'Question closed'} <span class="pill ${live ? 'live' : 'done'}">${q.status}</span></h2>
       <button class="btn sm ghost" id="clearQ">Clear</button>
     </div>
     <div class="divider"></div>
     <div class="qnum">Question ${q.number} · ${q.type === 'choice' ? 'Choice' : 'Typed answer'}</div>
     <p class="qtext">${esc(q.text)}</p>
     ${ans}
     <div class="hint">${live ? 'Ranking is updating live as players answer — the board moves the moment someone scores. Close to finalise.' : 'Closed — results and scoring are final.'}</div>`;
  $('clearQ').onclick = () => { $('questionCard').innerHTML = '<h2 class="muted">Nothing live right now.</h2>'; };
}

function renderBoard(s) {
  const board = $('board');
  const isLive = s.question && s.question.status === 'live';
  if (!s.leaderboard.length) { board.innerHTML = '<div class="empty">No players yet. Share the live link.</div>'; return; }
  // Title reflects whether ranking is moving live or finalised.
  const title = isLive
    ? '<h2 style="margin:0">🏆 Live Ranking</h2><span class="tag live"><span class="dot pulse"></span> updating</span>'
    : '<h2 style="margin:0">🏆 Ranking</h2><span class="tag">final</span>';
  board.innerHTML = `<div class="spread" style="margin-bottom:8px">${title}</div>` +
    s.leaderboard.map((p, i) => {
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '';
      return `<div class="lbrow ${i < 3 ? 'top' : ''}">
         <div class="rank">${medal ? medal + ' ' : ''}${i + 1}</div>
         <div><div class="lbname">${esc(p.name)}</div>
           <div class="lbmeta">${p.correct} correct · ${p.answered} answered</div></div>
         <div class="lbpts">${p.points}<span> pts</span></div>
       </div>`;
    }).join('');
}

/* ---------- fullscreen leaderboard ---------- */
function renderFullscreen(s) {
  const host = $('fsBoard');
  if (!host) return;
  const isLive = s.question && s.question.status === 'live';
  $('fsTag').innerHTML = isLive
    ? '<span class="fs-live-tag"><span class="dot"></span> LIVE</span>'
    : '<span class="tag">final</span>';
  $('fsCount').textContent = s.leaderboard.length + ' players';
  host.innerHTML = s.leaderboard.length
    ? s.leaderboard.map((p, i) => {
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '';
      return `<div class="lbrow ${i < 3 ? 'top' : ''}">
         <div class="rank">${medal ? medal + ' ' : ''}${i + 1}</div>
         <div><div class="lbname">${esc(p.name)}</div>
           <div class="lbmeta">${p.correct} correct · ${p.answered} answered</div></div>
         <div class="lbpts">${p.points}<span> pts</span></div>
       </div>`;
    }).join('')
    : '<div class="empty">No players yet. Share the live link.</div>';
}

function openFullscreen() {
  const overlay = document.createElement('div');
  overlay.className = 'fs-overlay';
  overlay.innerHTML =
    `<div class="fs-header">
       <div class="fs-title">
         <h2>🏆 Leaderboard</h2>
         <span class="fs-count" id="fsCount">0 players</span>
         <span id="fsTag"></span>
       </div>
       <button class="fs-close" id="fsCloseBtn">✕ Close</button>
     </div>
     <div class="fs-board" id="fsBoard"></div>`;
  document.body.appendChild(overlay);
  $('fsCloseBtn').onclick = closeFullscreen;
  // Render immediately, then live-update the overlay on every SSE push.
  PQ.call('/api/state').then(s => renderFullscreen(s)).catch(() => {});
  if (!fsStreamStop) {
    fsStreamStop = PQ.connect(() => {
      PQ.call('/api/state').then(s => { renderFullscreen(s); }).catch(() => {});
    });
  }
}
function closeFullscreen() {
  const overlay = document.querySelector('.fs-overlay');
  if (overlay) overlay.remove();
  if (fsStreamStop) { fsStreamStop(); fsStreamStop = null; }
}

function renderHist(s) {
  const hist = $('hist');
  const rows = s.admin.history;
  if (!rows.length) { hist.innerHTML = '<div class="empty">No questions yet.</div>'; return; }
  $('qCount').textContent = rows.length + ' total';
  hist.innerHTML = rows.map(q =>
    `<div class="histrow">
       <span class="t">Q${q.number} · ${esc(q.text)}</span>
       <span class="pill ${q.status === 'live' ? 'live' : 'done'}">${q.status === 'live' ? 'live' : 'closed'}</span>
     </div>`).join('');
}

function renderLive() {
  const url = `${location.origin}/`;
  $('liveLinkBox').innerHTML = `<label>Live player link</label>
    <div class="joinlink">${esc(url)}</div>
    <button class="btn sm block" id="copyBtn" style="margin-top:8px">Copy link</button>
    <div class="hint">Players join through this link and see only their own board.</div>`;
  $('copyBtn').onclick = () => {
    navigator.clipboard.writeText(url).then(() => {
      const b = $('copyBtn'); b.textContent = 'Copied!';
      setTimeout(() => b.textContent = 'Copy link', 1500);
    }).catch(() => showError('Copy failed — select and copy the link above.'));
  };
}

function renderStats(s) {
  $('statsChip').innerHTML = `<strong>${s.totalPlayers}</strong> players · <strong>${s.totalQuestions}</strong> questions`;
  const tag = $('liveTag');
  const live = s.question && s.question.status === 'live';
  tag.textContent = live ? 'LIVE' : (s.question ? 'CLOSED' : 'IDLE');
  tag.className = 'tag' + (live ? ' live' : '');
}

async function render() {
  const s = await PQ.call('/api/state');
  renderStats(s);
  renderBoard(s);
  renderHist(s);
  renderQuestion(s.question);
  // Keep the fullscreen overlay in sync if it's open.
  if (document.querySelector('.fs-overlay')) renderFullscreen(s);
}

async function login(e) {
  e.preventDefault();
  const code = $('adminCode').value.trim();
  if (!code) { showError('Enter your host code.'); return; }
  try {
    const res = await PQ.call('/api/admin/login', 'POST', { code });
    PQ.setToken(res.token, 'admin');
    sessionStorage.setItem('mgpq_admin', '1');
    const errEl = $('error');
    if (errEl) { errEl.classList.remove('show'); errEl.textContent = ''; }
    renderShell();
    await render();
    connectStream();
  } catch (err) { showError(err.message); }
}

function renderShell() {
  const root = $('app');
  root.innerHTML =
    `<div class="topbar">
       <div class="brand"><span class="logo"><span>M</span></span><b>MoreGrow Pop Quiz</b><span class="brand-sub">FASCO AUTOMATION</span><span class="tag host">Host Console</span></div>
       <div class="topright">
         <span class="tag" id="liveTag">IDLE</span>
         <span class="chip" id="statsChip">—</span>
         <button class="btn sm ghost" id="fsBtn">⛶ Fullscreen board</button>
         <button class="btn sm ghost" id="logoutBtn">Log out</button>
       </div>
     </div>
     <div class="main" style="display:flex;gap:10px;align-items:stretch">
       <!-- LEFT: controls -->
       <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:10px">
         <div class="card lime">
           <div class="section-title"><h2>New Question</h2></div>
           <div class="divider"></div>
           <div class="type-toggle" id="typeToggle">
             <button data-type="choice" class="active">Choice (4 options)</button>
             <button data-type="text">Typed answer</button>
           </div>
           <form id="qForm">
             <div class="field"><label>Question</label>
               <textarea id="q1-text" placeholder="Type the question players will answer…"></textarea></div>
             <div id="optsWrap">
               <label>Options (select the correct one)</label>
               ${['q1', 'q2', 'q3', 'q4'].map((id, i) => `<div class="opt-edit">
                 <input type="radio" name="correct" value="${i}">
                 <input type="text" id="${id}" placeholder="Option ${String.fromCharCode(65 + i)}" maxlength="160">
               </div>`).join('')}
             </div>
             <div id="textWrap" style="display:none">
               <label>Correct answer (player types this)</label>
               <input type="text" id="correctAnswer" placeholder="e.g. Nigeria">
               <div class="hint">Players type their answer. Matching ignores capitals, spacing & punctuation.</div>
             </div>
             <div id="error" class="error"></div>
             <button class="btn block" id="submitBtn" type="submit">Ask Question</button>
           </form>
         </div>
         <div class="card">
           <div class="section-title"><h2>Rankings</h2></div>
           <div class="divider"></div>
           <div class="board" id="board"></div>
         </div>
       </div>
       <!-- RIGHT: live question + history + session -->
       <div style="flex:0 0 350px;display:flex;flex-direction:column;gap:10px">
         <div class="card violet" id="questionCard"></div>
         <div class="card">
           <div class="section-title"><h2>Questions</h2><span class="chip" id="qCount"></span></div>
           <div class="divider"></div>
           <div class="hist" id="hist"></div>
         </div>
         <div class="card flat danger">
           <div class="section-title"><h2>Session</h2></div>
           <div class="divider"></div>
           <div id="liveLinkBox"></div>
           <div class="divider"></div>
           <div class="row">
             <button class="btn sm ghost" id="closeBtn">Close question</button>
             <button class="btn sm ghost" id="resetBtn">Reset scores</button>
             <button class="btn sm coral" id="wipeBtn">Wipe all data</button>
           </div>
         </div>
       </div>
     </div>`;
  document.querySelectorAll('#typeToggle button').forEach(b => b.onclick = () => setQuestionType(b.dataset.type));
  $('qForm').onsubmit = submitQuestion;
  $('logoutBtn').onclick = () => { PQ.clearToken(); sessionStorage.removeItem('mgpq_admin'); renderShell(); };
  $('closeBtn').onclick = closeQuestion;
  $('resetBtn').onclick = resetScores;
  $('wipeBtn').onclick = wipe;
  $('fsBtn').onclick = openFullscreen;
  renderLive();
}

async function closeQuestion() {
  try { await PQ.call('/api/admin/close', 'POST'); await render(); }
  catch (err) { showError(err.message); }
}
async function resetScores() {
  if (!confirm('Reset all player scores and question history?')) return;
  try { await PQ.call('/api/admin/reset', 'POST'); await render(); }
  catch (err) { showError(err.message); }
}
async function wipe() {
  if (!confirm('Wipe EVERYTHING — all players, questions and scores?')) return;
  try { await PQ.call('/api/admin/wipe', 'POST'); await render(); }
  catch (err) { showError(err.message); }
}

function connectStream() {
  PQ.connect(() => { render().catch(() => {}); });
}

async function init() {
  await PQ.intro().catch(() => {});
  PQ.use('admin');
  // Always require the host code — never auto-skip into the console,
  // even if a token is already stored in localStorage.
  PQ.clearToken();
  $('app').innerHTML =
    `<div class="card">
       <div class="row" style="justify-content:center;margin-bottom:10px"><span class="logo"><span>M</span></span></div>
       <h2 class="center">Host Login</h2>
       <p class="lead center small">Log in to manage the quiz.</p>
       <form id="loginForm">
         <div class="field"><label>Admin code</label>
           <input type="password" id="adminCode" placeholder="Enter host code" autocomplete="current-password"></div>
         <div id="error" class="error"></div>
         <button class="btn block" type="submit">Log in</button>
       </form>
     </div>`;
  $('loginForm').onsubmit = login;
}
document.addEventListener('DOMContentLoaded', init);
