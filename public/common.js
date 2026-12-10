/* Shared client helpers: auth token, API calls, live state stream */
window.PQ = (function () {
  // Separate storage per role so a host can run /admin in one tab and play in
  // another tab of the same browser without one login replacing the other.
  const PLAYER_KEY = 'pq_token';
  const ADMIN_KEY = 'pq_admin_token';
  let token = '';
  let role = 'guest';
  let screenFlag = false; // projector display → request role 'screen' from server
  let offset = 0; // server clock - client clock
  const keyFor = r => r === 'admin' ? ADMIN_KEY : PLAYER_KEY;

  function use(r) {
    role = r || 'guest';
    screenFlag = role === 'screen';
    // The projector is identified by the screen=1 marker, not a token —
    // so never inherit a player/host token when running as the screen.
    token = screenFlag ? '' : localStorage.getItem(keyFor(role)) || '';
    return token;
  }
  function setToken(t, r) {
    role = r || 'player';
    token = t || '';
    if (token) localStorage.setItem(keyFor(role), token);
    else localStorage.removeItem(keyFor(role));
  }
  function clearToken() {
    localStorage.removeItem(keyFor(role));
    token = '';
  }
  const getToken = () => token;
  const getRole = () => role;

  // Append the screen marker so the server identifies this client as the
  // host-controlled projector (full ranking) rather than a guest (no board).
  const screenURL = u => screenFlag ? u + (u.includes('?') ? '&' : '?') + 'screen=1' : u;

  async function call(path, method, payload) {
    const res = await fetch(screenURL(path), {
      method: method || 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Token': token },
      body: payload ? JSON.stringify(payload) : undefined
    });
    let data = {};
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
    return data;
  }

  function applyState(s) {
    if (s && s.serverNow) offset = s.serverNow - Date.now();
  }
  const now = () => Date.now() + offset;

  function connect(onState) {
    let es = null;
    function start() {
      try {
        es = new EventSource(screenURL('/api/events?token=' + encodeURIComponent(token)));
        es.addEventListener('state', e => {
          try { const s = JSON.parse(e.data); applyState(s); onState(s); } catch (_) {}
        });
        es.onerror = () => { /* EventSource reconnects on its own */ };
      } catch (_) {}
    }
    start();
    // Immediate first render — don't wait for the first SSE event, which may
    // be delayed or blocked by proxies.
    call('/api/state').then(s => { applyState(s); onState(s); }).catch(() => {});
    // Safety net: if streaming is blocked by a proxy, polling still keeps everyone in sync.
    const poll = setInterval(async () => {
      try { const s = await call('/api/state'); applyState(s); onState(s); } catch (_) {}
    }, 6000);
    return () => { if (es) es.close(); clearInterval(poll); };
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtMs(ms) {
    if (!ms && ms !== 0) return '—';
    return ms < 1000 ? (ms + 'ms') : ((ms / 1000).toFixed(1) + 's');
  }
  function phase(s) {
    if (!s || !s.question) return 'idle';
    if (s.question.status === 'closed') return 'reveal';
    if (now() >= s.question.openedAt + s.question.durationSec * 1000) return 'timeup';
    return 'live';
  }
  function remaining(s) {
    if (!s || !s.question) return 0;
    return Math.max(0, s.question.openedAt + s.question.durationSec * 1000 - now());
  }
  function ring(seconds, total) {
    const pct = Math.max(0, Math.min(1, seconds / total));
    const C = 2 * Math.PI * 34;
    const warn = seconds <= 5 ? ' warn' : '';
    return `<div class="ring${warn}" data-ring="1" data-total="${total}">
      <svg viewBox="0 0 82 82"><circle class="track" cx="41" cy="41" r="34"/>
      <circle class="bar" cx="41" cy="41" r="34" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - pct)).toFixed(1)}"/></svg>
      <div class="num">${Math.ceil(seconds)}</div></div>`;
  }
  function tickRings(s) {
    if (!s || !s.question) return;
    const el = document.querySelector('[data-ring]');
    if (!el) return;
    const total = Number(el.dataset.total);
    const secs = remaining(s) / 1000;
    const C = 2 * Math.PI * 34;
    const bar = el.querySelector('.bar');
    const num = el.querySelector('.num');
    if (bar) bar.setAttribute('stroke-dashoffset', (C * (1 - Math.max(0, Math.min(1, secs / total)))).toFixed(1));
    if (num) num.textContent = Math.ceil(secs);
    el.classList.toggle('warn', secs <= 5);
  }
  function leaderboardHTML(s, opts) {
    opts = opts || {};
    const rows = (s.leaderboard || []).slice(0, opts.limit || 100);
    if (!rows.length) return `<div class="empty">No players yet. Be the first to sign up!</div>`;
    return `<div class="board">` + rows.map(p => {
      const me = s.me && s.me.id === p.id ? ' me' : '';
      const top = p.rank <= 3 ? ' top' : '';
      const medal = p.rank <= 3 ? ['🥇', '🥈', '🥉'][p.rank - 1] : p.rank;
      return `<div class="lbrow${me}${top}">
        <div class="rank">${medal}</div>
        <div><div class="lbname">${esc(p.name)}${me ? ' <span class="tiny muted">(you)</span>' : ''}</div>
        <div class="lbmeta">${p.correct} correct · ${p.answered} answered${p.team ? ' · ' + esc(p.team) : ''}${opts.showTime && p.avgMs ? ' · avg ' + fmtMs(p.avgMs) : ''}</div></div>
        <div class="lbpts">${p.points}<span>marks</span></div>
      </div>`;
    }).join('') + `</div>`;
  }
  function confetti() {
    const colors = ['#ffc53d', '#ff4757', '#4a90e2', '#ffb300', '#e63946'];
    for (let i = 0; i < 32; i++) {
      const d = document.createElement('div');
      d.className = 'confetti';
      d.style.left = Math.random() * 100 + 'vw';
      d.style.background = colors[i % colors.length];
      d.style.animationDuration = (1.6 + Math.random() * 1.4) + 's';
      d.style.animationDelay = (Math.random() * .4) + 's';
      document.body.appendChild(d);
      setTimeout(() => d.remove(), 3400);
    }
  }
  function showError(el, msg) {
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 5000);
  }
  return {
    use, setToken, clearToken, getToken, getRole, call, connect, applyState, now,
    esc, fmtMs, phase, remaining, ring, tickRings, leaderboardHTML, confetti, showError
  };
})();
