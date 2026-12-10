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
    // shows the join form, so we never get stuck.
    window.location.href = '/play';
    return;
  }

  // Play the branded intro, then connect to the live state.
  PQ.intro().then(() => { PQ.connect(render); });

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
      btn.textContent = 'Enter the quiz →';
    }
  }

  $('joinForm').addEventListener('submit', e => submit(e, '/api/join', {
    contact: $('jcontact').value.trim(),
    name: $('jname').value.trim(),
    team: $('jteam').value.trim()
  }, 'player'));
})();
