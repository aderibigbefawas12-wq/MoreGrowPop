(function () {
  const main = document.getElementById('main');
  const S = { latest: null };
  const LETTERS = ['A', 'B', 'C', 'D'];
  document.getElementById('joinLink').textContent = location.origin + '/';
  PQ.use('screen'); // host-controlled projector: gets the full ranking board

  function optionsHTML(q, revealed) {
    return `<div class="options">` + q.options.map((o, i) => {
      let cls = '';
      if (revealed) cls = i === q.correctIndex ? ' correct' : ' dim';
      return `<div class="option${cls}"><span class="letter">${LETTERS[i]}</span><span>${PQ.esc(o)}</span></div>`;
    }).join('') + `</div>`;
  }

  function render(s) {
    S.latest = s;
    const q = s.question;
    const ph = PQ.phase(s);
    document.getElementById('brandName').textContent = s.eventName || 'Pop Quiz Live';
    document.getElementById('playerCount').textContent = s.totalPlayers;
    document.getElementById('statusTag').innerHTML = ph === 'live'
      ? '<span class="dot pulse"></span> Question LIVE'
      : ph === 'reveal' ? '✓ Answer revealed' : '<span class="dot pulse"></span> Waiting';
    document.getElementById('board').innerHTML = PQ.leaderboardHTML(s, { limit: 9999 });
    if (!s.leaderboard.length) document.getElementById('board').innerHTML = '<div class="empty">Be the first to sign up 👋</div>';

    if (!q) {
      main.innerHTML = `<div class="card pop" style="padding:56px 34px;text-align:center">
        <div class="tag" style="margin-bottom:22px">⚡ Pop-up quiz</div>
        <h1>Get ready.<br><span class="grad">Questions drop here.</span></h1>
        <p class="lead" style="margin:0 auto 30px">Grab your phone, open <strong style="color:var(--cyan)">${PQ.esc(location.host)}</strong> and sign up. The faster you answer correctly, the higher you climb.</p>
        <div class="row" style="justify-content:center"><span class="chip"><strong>${s.totalPlayers}</strong> signed up</span><span class="chip">${s.totalQuestions} questions so far</span></div>
      </div>`;
      return;
    }

    if (ph === 'live' || ph === 'timeup') {
      const secs = PQ.remaining(s) / 1000;
      main.innerHTML = `<div class="card pop">
        <div class="qhead"><div><div class="qnum">Question ${q.number} · LIVE</div>
          <div class="qtext">${PQ.esc(q.text)}</div></div>
          ${PQ.ring(secs, q.durationSec)}</div>
        ${optionsHTML(q, false)}
        <div class="spread small muted" style="margin-top:20px"><strong style="color:var(--lime)">${q.responseCount} / ${s.totalPlayers} answered</strong>
          <span>Tap an answer on your phone 👆</span></div>
        <div class="bar-track"><div class="bar-fill" id="screenBar" style="width:${s.totalPlayers ? q.responseCount / s.totalPlayers * 100 : 0}%"></div></div>
      </div>`;
      return;
    }

    main.innerHTML = `<div class="card pop">
      <div class="qnum">Question ${q.number} · closed</div>
      <div class="qtext" style="margin-bottom:18px">${PQ.esc(q.text)}</div>
      ${optionsHTML(q, true)}
      <div class="result good" style="margin:20px 0 0">
        <div class="tiny muted" style="text-transform:uppercase;letter-spacing:.12em">Correct answer</div>
        <div class="big" style="color:var(--green)">${LETTERS[q.correctIndex]} — ${PQ.esc(q.options[q.correctIndex])}</div>
        <div class="muted">${q.correctCount} of ${q.responseCount} players got it right</div>
      </div>
      <div class="notice" style="margin-top:18px;text-align:center">Next question coming up — stay on the board! ⚡</div>
    </div>`;
  }

  setInterval(() => {
    if (!S.latest) return;
    PQ.tickRings(S.latest);
    const bar = document.getElementById('screenBar');
    if (bar && S.latest.question) {
      const q = S.latest.question;
      bar.style.width = (S.latest.totalPlayers ? q.responseCount / S.latest.totalPlayers * 100 : 0) + '%';
    }
  }, 150);

  PQ.connect(render);
})();
