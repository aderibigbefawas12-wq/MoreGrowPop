(function () {
  const view = document.getElementById('view');
  const board = document.getElementById('board');
  const S = { latest: null, submitting: false, revealedFor: null };
  const LETTERS = ['A', 'B', 'C', 'D'];

  if (!PQ.use('player')) { window.location.href = '/'; return; }

  // Play the branded intro, then reveal the player's board.
  PQ.intro().then(() => { PQ.connect(render); });

  document.getElementById('logout').addEventListener('click', () => {
    PQ.clearToken(); window.location.href = '/';
  });

  function optionsHTML(s, mode) {
    const q = s.question;
    const mine = s.myAnswer ? s.myAnswer.optionIndex : null;
    const revealed = mode === 'reveal';
    const locked = revealed || mode === 'timeup';
    return `<div class="options">` + q.options.map((o, i) => {
      let cls = '';
      if (revealed) {
        if (i === q.correctIndex) cls = ' correct';
        else if (i === mine) cls = ' wrong';
        else cls = ' dim';
      } else if (i === mine) cls = ' picked';
      const disabled = locked || !!mine || S.submitting ? 'disabled' : '';
      const mark = revealed && i === q.correctIndex ? '<span class="small" style="margin-left:auto;font-weight:800">✓ correct</span>' : '';
      return `<button class="option${cls}" data-opt="${i}" ${disabled}>
        <span class="letter">${LETTERS[i]}</span><span>${PQ.esc(o)}</span>${mark}</button>`;
    }).join('') + `</div>`;
  }

  function renderQuestion(s, ph) {
    const q = s.question;
    const secs = PQ.remaining(s) / 1000;
    const pct = Math.max(0, Math.min(100, (PQ.remaining(s) / (q.durationSec * 1000)) * 100));
    const answered = !!s.myAnswer;
    let head = `<div class="qhead">
        <div><div class="qnum">Question ${q.number} · <span style="color:var(--coral)">LIVE NOW</span></div>
        <div class="qtext">${PQ.esc(q.text)}</div></div>
        ${PQ.ring(secs, q.durationSec)}
      </div>
      <div class="bar-track"><div class="bar-fill" id="timebar" style="width:${pct}%"></div></div>`;

    let status = '';
    if (answered) {
      status = `<div class="answer-state">🔒 <span>Locked in at <strong>${PQ.fmtMs(s.myAnswer.ms)}</strong> — result lands when the host reveals (or time runs out).</span></div>`;
    } else if (ph === 'timeup') {
      status = `<div class="answer-state">⏱ <span>Time's up! Getting the results…</span></div>`;
    } else {
      status = `<div class="hint">Tap once — you can't change it. Answer faster for more marks.</div>`;
    }
    return `<div class="card pop">${head}${optionsHTML(s, ph === 'timeup' ? 'timeup' : 'live')}${status}</div>`;
  }

  function renderReveal(s) {
    const q = s.question;
    const mine = s.myAnswer;
    const correct = mine && mine.correct;
    let banner;
    if (correct) {
      banner = `<div class="result good pop"><div class="tiny" style="letter-spacing:.14em;text-transform:uppercase">Nice one</div>
        <div class="big">Correct! 🎯</div>
        <div class="muted">You answered in ${PQ.fmtMs(mine.ms)}</div>
        <div class="pts">+${mine.points} mark${mine.points === 1 ? '' : 's'}</div></div>`;
    } else if (mine) {
      banner = `<div class="result bad pop"><div class="tiny" style="letter-spacing:.14em;text-transform:uppercase">So close</div>
        <div class="big">Not this time</div>
        <div class="muted">The answer was <strong style="color:var(--green)">${LETTERS[q.correctIndex]} — ${PQ.esc(q.options[q.correctIndex])}</strong></div>
        <div class="pts" style="color:var(--coral)">+0 marks</div></div>`;
    } else {
      banner = `<div class="result bad pop"><div class="big">Question ${q.number} closed</div>
        <div class="muted">You didn't get an answer in. The answer was <strong style="color:var(--green)">${LETTERS[q.correctIndex]} — ${PQ.esc(q.options[q.correctIndex])}</strong></div></div>`;
    }
    const stats = `<div class="row small muted" style="justify-content:center;margin-bottom:16px">
      <span>${q.responseCount} of ${q.totalPlayers} players answered</span>
      ${q.autoClosed ? '<span>·</span><span>time ran out</span>' : ''}</div>`;
    return banner + stats + `<div class="card flat">
      <div class="qnum" style="margin-bottom:8px">Question ${q.number}</div>
      <div class="qtext" style="font-size:1.25rem">${PQ.esc(q.text)}</div>
      ${optionsHTML(s, 'reveal')}
      <div class="notice" style="margin-top:18px">👀 Eyes on the screen — the next question can drop any second.</div>
    </div>`;
  }

  function renderIdle(s) {
    const m = s.me || {};
    return `<div class="card waiting pop">
      <div class="orbit"><span>⚡</span></div>
      <h2>You're in${m.name ? ', ' + PQ.esc(m.name.split(' ')[0]) : ''}! 🎉</h2>
      <p class="lead" style="margin:0 auto 22px">Keep this tab open. The moment the host drops a question, it appears here — no refresh needed.</p>
      <div class="row" style="justify-content:center;gap:12px;flex-wrap:wrap">
        <span class="chip">Your rank <strong>#${m.rank || '—'}</strong></span>
        <span class="chip">Your marks <strong>${m.points || 0}</strong></span>
        <span class="chip">Correct <strong>${m.correct || 0}</strong></span>
      </div>
      <div class="notice" style="max-width:480px;margin:22px auto 0;text-align:left">
        <strong>How marks work</strong> (correct answer only, max 60s):<br>
        ⚡ 0–5s → <strong>10 marks</strong><br>
        ⚡ 5–15s → <strong>5 marks</strong><br>
        ⚡ 15–30s → <strong>2 marks</strong><br>
        ⚡ 30–60s → <strong>1 mark</strong><br>
        ❌ Wrong or no answer → 0
      </div>
    </div>`;
  }

  function render(s) {
    S.latest = s;
    if (s.role === 'guest') { PQ.clearToken(); window.location.href = '/'; return; }
    document.title = (s.eventName || 'Pop Quiz') + ' — Your board';
    document.getElementById('meChip').innerHTML = s.me
      ? `<strong>${PQ.esc(s.me.name)}</strong> · ${s.me.points} marks · rank #${s.me.rank}`
      : 'Player';
    const ph = PQ.phase(s);
    view.innerHTML = ph === 'idle' ? renderIdle(s)
      : ph === 'reveal' ? renderReveal(s)
      : renderQuestion(s, ph);

    // ONLY the player's own board. leaderboard here is just [me] from the server.
    const m = s.me;
    if (m) {
      board.innerHTML = `
        <div class="stat-row">
          <div class="stat"><div class="n lime">#${m.rank}</div><div class="l">Your rank</div></div>
          <div class="stat"><div class="n cyan">${m.points}</div><div class="l">Your marks</div></div>
          <div class="stat"><div class="n violet">${m.correct}</div><div class="l">Correct</div></div>
          <div class="stat"><div class="n coral">${m.answered}</div><div class="l">Answered</div></div>
        </div>
        ${(s.myHistory && s.myHistory.length) ? `
          <div class="divider" style="margin:18px 0"></div>
          <div class="tiny muted" style="margin-bottom:10px">YOUR RESULTS (most recent first)</div>
          <div class="hist">${s.myHistory.map(h => {
            let cls = 'done';
            if (h.status === 'live') cls = 'live';
            const pts = h.points != null ? `<span class="pill ${h.correct ? 'done' : 'live'}">${h.correct ? '+' + h.points : (h.optionIndex != null ? 'wrong' : 'missed')}</span>` : '';
            return `<div class="histrow"><div class="t"><strong>Q${h.number}.</strong> ${PQ.esc(h.text)} ${pts}</div></div>`;
          }).join('')}</div>` : '<div class="empty">No questions yet — your results will show here.</div>'}`;
    } else {
      board.innerHTML = '<div class="empty">Signing you in…</div>';
    }

    if (ph === 'reveal' && s.myAnswer && s.myAnswer.correct && S.revealedFor !== s.question.id) {
      S.revealedFor = s.question.id;
      PQ.confetti();
    }
    if (ph !== 'reveal') S.revealedFor = null;
  }

  view.addEventListener('click', async e => {
    const btn = e.target.closest('.option');
    if (!btn || !S.latest || S.submitting) return;
    if (PQ.phase(S.latest) !== 'live' || S.latest.myAnswer) return;
    S.submitting = true;
    btn.classList.add('picked');
    document.querySelectorAll('.option').forEach(b => b.disabled = true);
    try {
      await PQ.call('/api/answer', 'POST', {
        questionId: S.latest.question.id,
        optionIndex: Number(btn.dataset.opt)
      });
    } catch (err) {
      S.submitting = false;
      render(S.latest);
      alert(err.message);
      return;
    }
    S.submitting = false;
    try {
      const fresh = await PQ.call('/api/state');
      PQ.applyState(fresh);
      render(fresh);
    } catch (_) { /* the live stream will refresh the view */ }
  });

  setInterval(() => {
    if (!S.latest) return;
    PQ.tickRings(S.latest);
    const bar = document.getElementById('timebar');
    if (bar && S.latest.question) {
      bar.style.width = Math.max(0, Math.min(100, PQ.remaining(S.latest) / (S.latest.question.durationSec * 1000) * 100)) + '%';
    }
  }, 150);
})();
