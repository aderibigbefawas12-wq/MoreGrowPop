/* Player board — uses shared PQ helpers (token auth, SSE) */
const ST = { q: null, timer: null, endAt: 0, answered: false, picked: null, last: null };
const $ = (id) => document.getElementById(id);
const esc = PQ.esc;

function showError(msg) { const e = $('error'); if (!e) return; e.textContent = msg; e.classList.add('show'); clearTimeout(showError._t); showError._t = setTimeout(() => e.classList.remove('show'), 5000); }
function overlay(html) {
  document.body.innerHTML = `<div class="app"><div class="card" style="width:min(460px,94vw);margin:auto">${html}</div></div>`;
}

/* ---------- join / enter (unified — email + password) ---------- */
function nameForm(msg) {
  overlay(`<div class="row" style="justify-content:center;margin-bottom:12px"><span class="logo"><span>M</span></span></div>
    <h2 class="center">MoreGrow Pop Quiz <span class="brand-sub" style="font-size:.6rem;vertical-align:middle">FASCO AUTOMATION</span></h2>
    <p class="lead center small">${esc(msg || 'Enter your email and password to join.')}</p>
    <form id="authForm">
      <div class="field"><label>Email or phone</label>
        <input type="text" id="fContact" placeholder="e.g. amina@email.com" autocomplete="off"></div>
      <div class="field"><label>Password</label>
        <input type="password" id="fPassword" placeholder="Your password" autocomplete="off"></div>
      <div class="field"><label>Display name (optional)</label>
        <input type="text" id="fName" placeholder="Leave blank — we'll assign one" maxlength="24"></div>
      <div id="error" class="error"></div>
      <button class="btn block" type="submit">Enter the quiz →</button>
    </form>
    <p class="hint center">Set a password when joining — you'll use it to log back in anytime.</p>`);
  $('authForm').onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      contact: $('fContact').value.trim(),
      password: $('fPassword').value.trim(),
      name: $('fName').value.trim()
    };
    if (payload.contact.length < 3) { showError('Enter your email or phone number.'); return; }
    if (payload.password.length < 4) { showError('Please enter a password (at least 4 characters).'); return; }
    try {
      const res = await PQ.call('/api/join', 'POST', payload);
      PQ.setToken(res.token, 'player');
      sessionStorage.setItem('mgpq_player', '1');
      // Full setup: fetch state, build the shell, connect the live stream.
      const s = await PQ.call('/api/state').catch(() => null);
      if (s && s.me) { ST.last = s; ST.q = s.question; renderShell(); PQ.connect(applyState); render(); }
      else { showError('Could not load your board. Please try again.'); }
    } catch (err) {
      showError(err.message);
    }
  };
  setTimeout(() => { $('fContact').focus(); }, 50);
}

/* ---------- shell ---------- */
function renderShell() {
  document.body.innerHTML = `<div class="app">
    <div class="topbar">
      <div class="brand"><span class="logo"><span>M</span></span><b>MoreGrow Pop Quiz</b><span class="brand-sub">FASCO AUTOMATION</span></div>
      <div class="topright">
        <span class="tag">Player</span>
        <span class="chip">${esc(ST.last.me.name)}</span>
        <span class="chip"><strong id="mePoints">0</strong> pts</span>
      </div>
    </div>
    <div class="main" id="mainBody"></div>
  </div>`;
  renderMain();
}

function speedLabel(sec) {
  if (sec <= 10) return '· +5 bonus';
  if (sec <= 30) return '· base 10';
  return '· 5 marks';
}
function rankOf() {
  if (!ST.last.me || !ST.last.me.rank) return '—';
  const totalPlayers = db_totalPlayers();
  return totalPlayers > 1 ? `${ST.last.me.rank} of ${totalPlayers}` : String(ST.last.me.rank);
}
function db_totalPlayers() {
  const s = ST.last;
  if (s && s.question && s.question.totalPlayers) return s.question.totalPlayers;
  return (s && s.leaderboard ? s.leaderboard.length : 0) || 0;
}

/* Standings card HTML — separated so it can be refreshed on its own
   without disturbing the question/answer input the player is typing in. */
function standingsCard(s) {
  const rank = rankOf();
  const totalPlayers = (s.leaderboard || []).length;
  const rankLabel = totalPlayers > 1 ? `${rank} of ${totalPlayers}` : rank;
  return `<div class="card" id="standingsCard">
      <div class="section-title"><h2>Your Standing</h2></div>
      <div class="divider"></div>
      <div class="stat-row">
        <div class="stat"><div class="n lime">${s.me.points}</div><div class="l">Marks</div></div>
        <div class="stat"><div class="n cyan">${s.me.answered}</div><div class="l">Answered</div></div>
        <div class="stat"><div class="n violet">${s.me.correct}</div><div class="l">Correct</div></div>
        <div class="stat"><div class="n coral">${rankLabel}</div><div class="l">Rank</div></div>
      </div>
    </div>`;
}

/* Refresh only the standings card — cheap, never touches the input.
   Debounced so a burst of SSE events (many players answering at once)
   coalesces into one DOM update instead of rapid swaps. */
function renderStandings() {
  if (renderStandings._t) clearTimeout(renderStandings._t);
  renderStandings._t = setTimeout(() => {
    const host = $('standingsCard');
    if (host) host.outerHTML = standingsCard(ST.last);
    renderStandings._t = null;
  }, 150);
}

function renderMain() {
  const body = $('mainBody');
  const s = ST.last;
  const q = s.question;
  const my = s.myAnswer;
  const answered = !!(my && (my.optionIndex != null || my.textAnswer != null));

  // Preserve whatever the player has already typed + focus, so a full rebuild
  // (rare) never wipes their in-progress answer.
  const ta = $('textAnswer');
  const typed = ta ? ta.value : '';
  const hadFocus = ta && document.activeElement === ta;

  if (!q) {
    body.innerHTML =
      `<div class="card lime" style="margin:auto;text-align:center">
         <div class="orbit"><span>⏳</span></div>
         <h2>Waiting for the host…</h2>
         <p class="lead">The next question drops here automatically.</p>
       </div>
       ${standingsCard(s)}
       <div class="card">
         <div class="divider"></div>
         <div class="hint">Score fast: correct = 10 marks · first 10s +5 (15) · 30–60s = 5. Max 60s per question.</div>
       </div>`;
    return;
  }

  let ansHtml = '';
  if (q.type === 'text') {
    if (answered) {
      ansHtml = `<div class="text-answer">
        <input type="text" value="${esc(my.textAnswer)}" disabled>
        <div class="answer-state" style="background:${my.correct ? 'rgba(74,222,155,.14)' : 'rgba(255,111,131,.12)'};border-color:${my.correct ? 'rgba(74,222,155,.4)' : 'rgba(255,111,131,.4)'};color:${my.correct ? 'var(--green)' : '#ffb3bf'}">
          ${my.correct ? '✓ Correct' : '✗ Not quite'}</div></div>`;
    } else {
      ansHtml = `<div class="text-answer">
        <label>Type your answer</label>
        <input type="text" id="textAnswer" placeholder="Type here…" autocomplete="off" autocapitalize="off">
        <button class="btn block" id="sendText" style="margin-top:8px">Send answer</button>
        <div class="hint">Press Enter to send. Matching ignores capitals & punctuation.</div>
      </div>`;
    }
  } else {
    if (answered) {
      ansHtml = q.options.map((o, i) => {
        let cls = 'option';
        if (i === q.correctIndex) cls += ' correct';
        else if (i === my.optionIndex) cls += ' wrong';
        else cls += ' dim';
        return `<button class="${cls}" disabled><span class="letter">${String.fromCharCode(65 + i)}</span><span>${esc(o)}</span></button>`;
      }).join('');
    } else {
      ansHtml = q.options.map((o, i) =>
        `<button class="option" data-i="${i}"><span class="letter">${String.fromCharCode(65 + i)}</span><span>${esc(o)}</span></button>`).join('');
    }
  }

  body.innerHTML =
    `<div class="card lime" id="questionCard">
       <div class="qhead">
         <span class="qnum">Question ${String(q.number).padStart(2, '0')} · ${q.type === 'choice' ? 'Choose one' : 'Type your answer'}</span>
         <div class="ring" id="ring">
           <svg viewBox="0 0 68 68"><circle class="track" cx="34" cy="34" r="29"/>
             <circle class="bar" id="ringBar" cx="34" cy="34" r="29" stroke-dasharray="182.2" stroke-dashoffset="0"/></svg>
           <span class="num" id="timer">—</span>
         </div>
       </div>
       <p class="qtext">${esc(q.text)}</p>
       ${ansHtml}
       ${answered ? `<div class="result ${my.correct ? 'good' : 'bad'} pop">
           <div class="big">${my.correct ? '✓ Correct' : '✗ Wrong'}</div>
           <div class="pts">+${my.points} pts</div>
           <div class="small muted">${(my.ms / 1000).toFixed(1)}s ${speedLabel(my.ms / 1000)}</div>
           ${!my.correct && q.type === 'text' && q.correctAnswer ? `<div class="small" style="margin-top:6px;color:var(--gold)">Correct answer: <b>${esc(q.correctAnswer)}</b></div>` : ''}
           ${!my.correct && q.type === 'choice' && q.correctIndex != null ? `<div class="small" style="margin-top:6px;color:var(--gold)">Correct: <b>${String.fromCharCode(65 + q.correctIndex)} — ${esc(q.options[q.correctIndex])}</b></div>` : ''}
         </div>` : ''}
     </div>
     ${standingsCard(s)}`;

  // Restore the player's typed text + focus if this was a same-question rebuild.
  if (typed && q.type === 'text' && !answered) {
    const newTa = $('textAnswer');
    if (newTa) { newTa.value = typed; if (hadFocus) setTimeout(() => newTa.focus(), 0); }
  }

  // timer ring
  const rem = Math.max(0, (ST.endAt - Date.now()) / 1000);
  const bar = $('ringBar');
  if (bar) bar.style.strokeDashoffset = String(182.2 * (1 - rem / 60));
  const ring = $('ring');
  if (ring) ring.classList.toggle('warn', !answered && rem < 10);
  const tmr = $('timer');
  if (tmr) tmr.textContent = answered ? '✓' : rem.toFixed(1);

  if (q.type === 'choice' && !answered) {
    document.querySelectorAll('.option').forEach(b => b.onclick = () => pick(parseInt(b.dataset.i, 10)));
  } else if (q.type === 'text' && !answered) {
    $('sendText').onclick = sendText;
    $('textAnswer').onkeydown = (e) => { if (e.key === 'Enter') sendText(); };
    setTimeout(() => $('textAnswer').focus(), 50);
  }
  ST._qid = q.id;
}

/* ---------- timer ---------- */
function startTimer() {
  stopTimer();
  if (!ST.q) return;
  ST.endAt = ST.q.openedAt + ST.q.durationSec * 1000;
  ST.timer = setInterval(() => {
    const rem = Math.max(0, (ST.endAt - Date.now()) / 1000);
    const t = $('timer');
    if (t && !ST.answered) t.textContent = rem.toFixed(1);
    const ring = $('ring');
    if (ring) ring.classList.toggle('warn', rem < 10);
    const bar = $('ringBar');
    if (bar) bar.style.strokeDashoffset = String(182.2 * (1 - rem / 60));
    if (rem <= 0) { stopTimer(); }
  }, 200);
}
function stopTimer() { if (ST.timer) { clearInterval(ST.timer); ST.timer = null; } }

/* ---------- answering ---------- */
async function pick(i) {
  if (ST.answered || !ST.q || ST.q.type !== 'choice') return;
  try {
    const res = await PQ.call('/api/answer', 'POST', { questionId: ST.q.id, optionIndex: i });
    applyImmediateResult(res);
  } catch (err) { showError(err.message); }
}
async function sendText() {
  if (ST.answered || !ST.q || ST.q.type !== 'text') return;
  const v = $('textAnswer').value.trim();
  if (!v) { showError('Type an answer first.'); return; }
  try {
    const res = await PQ.call('/api/answer', 'POST', { questionId: ST.q.id, textAnswer: v });
    applyImmediateResult(res);
  } catch (err) { showError(err.message); }
}

// Apply the server's immediate answer result so the player sees their verdict
// and (if wrong) the correct answer right away — no waiting for close.
function applyImmediateResult(res) {
  ST.answered = true;
  ST.meCorrect = res.correct;
  ST.meGained = res.points;
  ST.meSeconds = res.seconds;
  ST.meAnswer = res.textAnswer != null ? res.textAnswer
    : (ST.q.options[res.optionIndex] != null ? ST.q.options[res.optionIndex] : '');
  if (ST.q.type === 'choice') ST.picked = res.optionIndex;
  // Show the correct answer on the player's board immediately.
  if (res.correctIndex != null) ST.q.correctIndex = res.correctIndex;
  if (res.correctAnswer != null) ST.q.correctAnswer = res.correctAnswer;
  stopTimer();
  renderMain();
  if (res.correct) { if (typeof PQ.confetti === 'function') PQ.confetti(); }
  // Re-fetch fresh standings so the rank updates immediately.
  PQ.call('/api/state').then(s => { ST.last = s; renderMain(); }).catch(() => {});
}

/* ---------- state application ---------- */
function applyState(s) {
  const oldQ = ST.q;
  const oldStatus = oldQ ? oldQ.status : null;
  ST.last = s;
  ST.q = s.question;
  const answered = !!(s.myAnswer && (s.myAnswer.optionIndex != null || s.myAnswer.textAnswer != null));

  const questionChanged = !s.question || s.question.id !== (oldQ && oldQ.id);
  const statusChanged = !!(s.question && oldStatus != null && s.question.status !== oldStatus);
  const answerChanged = answered !== ST.answered;
  ST.answered = answered;

  if (questionChanged) {
    // new question → full rebuild + start the timer
    ST.answered = false; ST.picked = null;
    startTimer();
    renderMain();
  } else if (answerChanged || statusChanged) {
    // the player's answer status flipped, or the question closed → rebuild
    renderMain();
  } else {
    // Same question, same answer state, same status: only refresh the standings
    // card so the typing input is never disturbed. Timer/ring are driven by
    // the interval.
    renderStandings();
  }

  // celebration when correct result appears
  if (answered && s.myAnswer && s.myAnswer.correct) {
    if (!ST._celebrated || ST._celebrated !== s.question.id) { ST._celebrated = s.question.id; PQ.confetti(); }
  }
}

async function render() {
  if (!PQ.getToken()) { nameForm(); return; }
  try {
    const s = await PQ.call('/api/state');
    if (!s.me) { PQ.clearToken(); nameForm('Your session ended. Please join again.'); return; }
    applyState(s);
  } catch (err) { /* transient */ }
}

async function init() {
  await PQ.intro().catch(() => {});
  PQ.use('player');
  // If we already have a valid token (stored in localStorage), go straight to
  // the board — don't rely solely on the sessionStorage flag, which is lost on
  // browser restart or when the player opens the live link directly.
  if (PQ.getToken()) {
    const s = await PQ.call('/api/state').catch(() => null);
    if (s && s.me) { ST.last = s; ST.q = s.question; renderShell(); PQ.connect(applyState); render(); return; }
    // Token exists but is invalid/expired — clear it and show signup.
    PQ.clearToken();
  }
  sessionStorage.setItem('mgpq_player', '1');
  nameForm();
}
document.addEventListener('DOMContentLoaded', init);
