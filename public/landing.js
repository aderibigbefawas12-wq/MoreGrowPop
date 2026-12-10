(function () {
  const $ = id => document.getElementById(id);
  const state = { latest: null };

  function render(s) {
    state.latest = s;
    $('eventName').textContent = s.eventName || 'the event';
    $('statPlayers').textContent = s.totalPlayers;
    $('statQuestions').textContent = s.totalQuestions;
    const ph = PQ.phase(s);
    $('statStatus').textContent = ph === 'live' ? 'LIVE!' : ph === 'reveal' ? 'Reveal' : 'Waiting';
    $('statStatus').style.fontSize = '1.25rem';
  }

  if (PQ.use('player')) {
    // Returning player with a stored token → go straight to their board.
    // /play's init() verifies the token; if it's expired it clears it and
    // shows the signup form, so we never get stuck.
    window.location.href = '/play';
    return;
  }
  // Play the branded intro, then connect to the live state.
  PQ.intro().then(() => { PQ.connect(render); });

  // Tabs
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === t));
    $('joinForm').style.display = t.dataset.tab === 'join' ? 'block' : 'none';
    $('loginForm').style.display = t.dataset.tab === 'login' ? 'block' : 'none';
    $('err').classList.remove('show');
  }));

  async function submit(e, path, payload, role) {
    e.preventDefault();
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'One sec…';
    try {
      const r = await PQ.call(path, 'POST', payload);
      PQ.setToken(r.token, role);
      window.location.href = '/play';
    } catch (err) {
      PQ.showError($('err'), err.message);
      btn.disabled = false;
      btn.textContent = role === 'admin' ? 'Enter console →' : (path.includes('login') ? 'Let me in →' : 'Join the quiz →');
      // If sign-up says the email is already registered, jump straight to the
      // login tab and pre-fill the email so the player isn't stuck.
      if (path.includes('register') && /already registered/i.test(err.message)) {
        const contact = payload.contact;
        $('err').classList.remove('show');
        document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === 'login'));
        $('joinForm').style.display = 'none';
        $('loginForm').style.display = 'block';
        const lc = $('lcontact'); if (lc) { lc.value = contact; lc.focus(); }
        const lp = $('lpin'); if (lp) lp.focus();
      }
    }
  }

  $('joinForm').addEventListener('submit', e => submit(e, '/api/register', {
    name: $('jname').value.trim(),
    contact: $('jcontact').value.trim(),
    pin: $('jpin').value.trim(),
    team: $('jteam').value.trim()
  }, 'player'));

  $('loginForm').addEventListener('submit', e => submit(e, '/api/login', {
    contact: $('lcontact').value.trim(),
    pin: $('lpin').value.trim()
  }, 'player'));
})();
