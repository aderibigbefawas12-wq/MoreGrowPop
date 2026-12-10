(function () {
  const $ = id => document.getElementById(id);
  const S = { latest: null, busy: false };
  const LETTERS = ['A', 'B', 'C', 'D'];

  function joinURL() {
    return location.origin + '/';
  }
  function flash(msg) { $('linkHint').innerHTML = msg; }

  $('joinLink').textContent = joinURL();
  $('genLink').addEventListener('click', () => {
    $('joinLink').textContent = joinURL();
    flash(`✅ Live link ready — send it out. <strong>${joinURL()}</strong>`);
  });
  $('copyLink').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(joinURL());
      $('copyLink').textContent = 'Copied! ✓';
      setTimeout(() => $('copyLink').textContent = 'Copy', 1800);
      flash('✅ Link copied to clipboard — paste it anywhere.');
    } catch (_) {
      flash('👆 Select the link above and copy it manually.');
    }
  });

  $('logout').addEventListener('click', () => { PQ.clearToken(); location.reload(); });

  function enterConsole(s) {
    $('loginView').style.display = 'none';
    $('console').style.display = 'block';
    render(s);
  }

  /* ---------------------------------------------------------- login */
  $('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.disabled = true; btn.textContent = 'Checking…';
    try {
      const r = await PQ.call('/api/admin/login', 'POST', { code: $('code').value.trim() });
      PQ.setToken(r.token, 'admin');
      const s = await PQ.call('/api/state');
      PQ.applyState(s);
      enterConsole(s);
      PQ.connect(render);
    } catch (err) {
      PQ.showError($('loginErr'), err.message);
      btn.disabled = false; btn.textContent = 'Open console →';
    }
  });

  (async function boot() {
    // Play the branded intro, then show the console (or the login screen).
    await PQ.intro();
    if (PQ.use('admin')) {
      try {
        const s = await PQ.call('/api/state');
        if (s.role === 'admin') { PQ.applyState(s); enterConsole(s); PQ.connect(render); return; }
      } catch (_) {}
      PQ.clearToken();
    }
  })();

  /* ------------------------------------------------------- live panel */
  function livePanel(s) {
    const q = s.question;
    if (!q) return `<h2 style="margin-bottom:8px">💤 Nothing live yet</h2>
      <p class="muted small">Write a question on the left and hit <strong>Push question live</strong>. Every signed-up player gets it at the same moment.</p>
      <div class="divider"></div>
      <div class="row small muted"><span>✅ ${s.totalPlayers} players ready</span><span>·</span><span>🏁 ${s.totalQuestions} questions so far</span></div>`;

    const ph = PQ.phase(s);
    const live = ph === 'live' || ph === 'timeup';
    const pct = s.totalPlayers ? Math.round(q.responseCount / s.totalPlayers * 100) : 0;
    const secs = PQ.remaining(s) / 1000;

    let body = `<div class="spread" style="align-items:flex-start">
        <div><div class="qnum">Question ${q.number} · ${live ? 'LIVE' : 'REVEALED'}</div>
        <div style="font-size:1.2rem;font-weight:800;letter-spacing:-.03em;margin-top:6px">${PQ.esc(q.text)}</div></div>
        ${live ? PQ.ring(secs, q.durationSec) : '<span class="tag" style="background:var(--green);color:#062015;border-color:transparent">✓ Revealed</span>'}
      </div>`;

    if (live) {
      body += `<div class="spread small" style="margin-top:18px"><strong>${q.responseCount} / ${s.totalPlayers} answered</strong><span class="muted">${pct}% in</span></div>
        <div class="bar-track"><div class="bar-fill" id="adminBar" style="width:${pct}%"></div></div>`;
      const dist = q.distribution || [0, 0, 0, 0];
      const max = Math.max(1, ...dist);
      body += `<div class="dist">` + q.options.map((o, i) => `
        <div class="distrow"><span class="muted mono">${LETTERS[i]}</span>
          <div class="distbar"><i class="${i === q.correctIndex ? 'right' : ''}" style="width:${dist[i] / max * 100}%"></i></div>
          <span class="mono">${dist[i]}</span></div>`).join('') + `</div>`;
      body += `<button class="btn coral block" id="closeBtn" style="margin-top:20px">Reveal answer now</button>
        <div class="hint">Or let the timer run out — it closes automatically. Points are added the moment a question closes.</div>`;
    } else {
      body += `<div class="divider"></div>
        <div class="result good" style="padding:16px;margin-bottom:12px">
          <div class="tiny muted" style="text-transform:uppercase;letter-spacing:.1em">Correct answer</div>
          <div style="font-size:1.2rem;font-weight:850;color:var(--green)">${LETTERS[q.correctIndex]} — ${PQ.esc(q.options[q.correctIndex])}</div>
        </div>
        <div class="row small muted" style="justify-content:center">
          <span>${q.responseCount} answered</span><span>·</span><span>${q.correctCount} correct</span>${q.autoClosed ? '<span>·</span><span>timer ended it</span>' : ''}
        </div>
        <div class="notice" style="margin-top:16px;text-align:center">The leaderboard has updated. Ready for the next one? 👈</div>`;
    }
    return body;
  }

  function render(s) {
    S.latest = s;
    if (s.role !== 'admin') { PQ.clearToken(); location.reload(); return; }
    $('eventTitle').textContent = s.eventName;
    // Don't overwrite the field while the host is typing in it.
    if (document.activeElement !== $('eventNameInput')) $('eventNameInput').value = s.eventName;
    $('statPlayers').textContent = s.totalPlayers;
    $('statQuestions').textContent = s.totalQuestions;
    $('statResponses').textContent = s.question ? s.question.responseCount : 0;
    const ph = PQ.phase(s);
    $('phaseTag').innerHTML = ph === 'live' ? '<span class="dot pulse"></span> Question live'
      : ph === 'reveal' ? '✓ Answer revealed' : '● Waiting';
    $('phaseTag').className = 'tag' + (ph === 'live' ? ' live' : '');
    $('livePanel').innerHTML = livePanel(s);
    $('board').innerHTML = PQ.leaderboardHTML(s, { showTime: true });
    if (!s.leaderboard.length) $('board').innerHTML = '<div class="empty">No players have signed up yet. Share the join link!</div>';
    const hist = (s.admin && s.admin.history) || [];
    $('history').innerHTML = hist.length ? hist.map(h => `
      <div class="histrow"><div class="t"><strong>Q${h.number}.</strong> ${PQ.esc(h.text)}</div>
      <div class="row" style="gap:8px;flex-wrap:nowrap"><span class="muted tiny">${LETTERS[h.correctIndex]}</span>
      <span class="pill ${h.status === 'live' ? 'live' : 'done'}">${h.status === 'live' ? 'live' : h.responses + ' ans'}</span></div></div>`).join('')
      : '<div class="empty">No questions yet — your first one will show up here.</div>';
    document.title = (s.eventName || 'Pop Quiz') + ' — Host console';
  }

  $('livePanel').addEventListener('click', async e => {
    if (!e.target.closest('#closeBtn')) return;
    const btn = e.target.closest('#closeBtn');
    btn.disabled = true;
    try { await PQ.call('/api/admin/close', 'POST', {}); }
    catch (err) { PQ.showError($('qErr'), err.message); btn.disabled = false; }
  });

  /* ------------------------------------------------------ composer */
  $('questionForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (S.busy) return;
    const text = $('qtext').value.trim();
    const options = Array.from(document.querySelectorAll('.opt')).map(i => i.value.trim());
    const correctIndex = Number(document.querySelector('input[name=correct]:checked').value);
    const durationSec = Number($('duration').value);
    if (S.latest && PQ.phase(S.latest) === 'live') {
      if (!confirm('A question is still live. Pushing this one will close it early. Continue?')) return;
    }
    S.busy = true;
    const btn = $('pushBtn'); btn.disabled = true; btn.textContent = 'Dropping…';
    try {
      await PQ.call('/api/admin/question', 'POST', { text, options, correctIndex, durationSec });
      $('qtext').value = '';
      document.querySelectorAll('.opt').forEach(i => i.value = '');
      const fresh = await PQ.call('/api/state');
      PQ.applyState(fresh); render(fresh);
    } catch (err) { PQ.showError($('qErr'), err.message); }
    S.busy = false; btn.disabled = false; btn.textContent = '🚀 Push question live';
  });

  /* ------------------------------------------------------ settings */
  $('saveEvent').addEventListener('click', async () => {
    try {
      await PQ.call('/api/admin/event', 'POST', { name: $('eventNameInput').value.trim() });
      $('settingsHint').textContent = 'Event name saved ✓';
    } catch (err) { $('settingsHint').textContent = err.message; }
  });
  $('resetBtn').addEventListener('click', async () => {
    if (!confirm('Clear all questions and points? Player accounts stay signed in.')) return;
    await PQ.call('/api/admin/reset', 'POST', {});
    $('settingsHint').textContent = 'Scores reset ✓';
  });
  $('wipeBtn').addEventListener('click', async () => {
    if (!confirm('Delete ALL players, questions and scores? This cannot be undone.')) return;
    await PQ.call('/api/admin/wipe', 'POST', {});
    $('settingsHint').textContent = 'Everything wiped ✓';
  });

  setInterval(() => { if (S.latest) PQ.tickRings(S.latest); }, 150);
})();
