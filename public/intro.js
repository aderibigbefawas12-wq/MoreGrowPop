/* Intro / splash sequence for MoreGrow Pop Quiz.
 * Stage 1: "FASCO AUTOMATION PRESENT" — full text, 10 seconds
 * Stage 2: "MOREGROW POP QUIZ" with logo, 10 seconds
 * Then fades out and reveals the quiz page. Plays once per session.
 * Christmas edition: falling snow, festive tree, Merry Christmas message.
 */
(function () {
  const STAGES = {
    present: { title: 'FASCO AUTOMATION', tag: 'TOP NOTCH', hold: 10000 },
    quiz: { brand: 'MOREGROW', titleA: 'POP', titleB: 'QUIZ', sub: 'MERRY CHRISTMAS · GET READY · STAY CONNECTED' }
  };
  const SESSION_KEY = 'mgpq_intro_done';

  function splitLetters(text) {
    return String(text).split('').map(c =>
      `<span class="intro-letter">${c === ' ' ? '&nbsp;' : c}</span>`).join('');
  }

  // Generate falling snowflakes across the overlay.
  function buildSnow(overlay) {
    const flakes = ['❄', '❅', '❆', '✻', '✼'];
    for (let i = 0; i < 30; i++) {
      const f = document.createElement('div');
      f.className = 'intro-snow';
      f.textContent = flakes[Math.floor(Math.random() * flakes.length)];
      f.style.left = (Math.random() * 100) + '%';
      f.style.fontSize = (0.7 + Math.random() * 1.3) + 'rem';
      f.style.animationDuration = (5 + Math.random() * 8) + 's';
      f.style.animationDelay = (Math.random() * 6) + 's';
      f.style.opacity = (0.3 + Math.random() * 0.5);
      overlay.appendChild(f);
    }
  }

  // Decorative Christmas tree (SVG) for the corners.
  function buildTree(parent, side) {
    const tree = document.createElement('div');
    tree.className = 'intro-tree ' + side;
    tree.innerHTML =
      `<svg viewBox="0 0 100 120" width="80" height="96">
        <polygon points="50,5 75,35 25,35" fill="#2e8b57" stroke="#1a5c3a" stroke-width="2"/>
        <polygon points="50,25 80,55 20,55" fill="#2e8b57" stroke="#1a5c3a" stroke-width="2"/>
        <polygon points="50,50 85,80 15,80" fill="#2e8b57" stroke="#1a5c3a" stroke-width="2"/>
        <rect x="45" y="85" width="10" height="25" fill="#8b4513"/>
        <circle cx="50" cy="5" r="5" fill="#ffd700" stroke="#ffb700" stroke-width="1"/>
        <circle cx="35" cy="40" r="3" fill="#ff4757"/>
        <circle cx="62" cy="38" r="3" fill="#ffd700"/>
        <circle cx="40" cy="65" r="3" fill="#4a90e2"/>
        <circle cx="60" cy="68" r="3" fill="#ff4757"/>
        <circle cx="30" cy="78" r="3" fill="#ffd700"/>
        <circle cx="70" cy="76" r="3" fill="#4a90e2"/>
      </svg>`;
    parent.appendChild(tree);
  }

  function buildStage1(root, overlay) {
    const s = STAGES.present;
    root.innerHTML =
      `<div class="intro-presenter">
         <div class="intro-glow-ring"></div>
         <div class="intro-beam"></div>
         <div class="intro-beam beam2"></div>
         <h1>${splitLetters(s.title)}</h1>
         <span class="intro-tag">${s.tag}</span>
         <div class="intro-progress"><i></i></div>
       </div>`;
    const letters = root.querySelectorAll('.intro-presenter h1 .intro-letter');
    letters.forEach((l, i) => { l.style.animationDelay = (0.09 * i) + 's'; });
    root.querySelector('.intro-tag').classList.add('fadeup');

    // Christmas decorations
    buildSnow(overlay);
    buildTree(overlay, 'top-left');
    buildTree(overlay, 'top-right');

    const orbs = [
      { left: '8%', top: '20%', size: 220, color: 'rgba(201,242,77,.35)', delay: '0s' },
      { left: '84%', top: '26%', size: 280, color: 'rgba(75,214,232,.30)', delay: '1.2s' },
      { left: '14%', top: '72%', size: 240, color: 'rgba(155,123,255,.32)', delay: '0.6s' },
      { left: '78%', top: '68%', size: 200, color: 'rgba(255,201,85,.22)', delay: '1.8s' },
      { left: '46%', top: '6%', size: 180, color: 'rgba(201,242,77,.25)', delay: '2.4s' },
      { left: '30%', top: '50%', size: 200, color: 'rgba(46,139,87,.30)', delay: '0.8s' },
      { left: '70%', top: '45%', size: 180, color: 'rgba(255,71,87,.25)', delay: '1.5s' },
      { left: '2%', top: '40%', size: 160, color: 'rgba(74,144,226,.28)', delay: '0.4s' },
      { left: '94%', top: '55%', size: 200, color: 'rgba(255,197,61,.26)', delay: '2s' },
      { left: '50%', top: '92%', size: 260, color: 'rgba(255,71,87,.22)', delay: '1.1s' }
    ];
    orbs.forEach(o => {
      const orb = document.createElement('div');
      orb.className = 'intro-orb';
      orb.style.left = o.left; orb.style.top = o.top;
      orb.style.width = o.size + 'px'; orb.style.height = o.size + 'px';
      orb.style.background = o.color;
      orb.style.animationDelay = o.delay;
      root.appendChild(orb);
    });

    // Gold sparkle particles around the title
    for (let i = 0; i < 24; i++) {
      const sp = document.createElement('div');
      sp.className = 'intro-spark';
      const ang = (Math.random() * Math.PI * 2);
      const radius = 120 + Math.random() * 220;
      sp.style.left = (50 + Math.cos(ang) * radius / 8) + '%';
      sp.style.top = (40 + Math.sin(ang) * radius / 8) + '%';
      sp.style.width = (3 + Math.random() * 5) + 'px';
      sp.style.height = sp.style.width;
      sp.style.background = ['#ffc53d', '#ff4757', '#4a90e2', '#ffd700'][Math.floor(Math.random() * 4)];
      sp.style.animationDelay = (Math.random() * 4) + 's';
      sp.style.animationDuration = (2.5 + Math.random() * 3) + 's';
      root.appendChild(sp);
    }
  }

  function buildStage2(root, overlay) {
    const s = STAGES.quiz;
    root.innerHTML =
      `<div class="intro-quiz">
         <img class="intro-logo-img" src="/logo.jpg" alt="MoreGrow Pop Quiz">
         <span class="intro-brand">${s.brand}</span>
         <h1 class="intro-title">${splitLetters(s.titleA)} <span class="alt-wrap">${splitLetters(s.titleB)}</span></h1>
         <span class="intro-sub">${s.sub}</span>
         <div class="intro-xmas">🎄 Merry Christmas 🎄</div>
       </div>`;
    root.querySelectorAll('.alt-wrap .intro-letter').forEach(l => l.classList.add('alt'));
    const allLetters = root.querySelectorAll('.intro-title .intro-letter');
    allLetters.forEach((l, i) => { l.style.animationDelay = (0.1 * i) + 's'; });
    root.querySelector('.intro-brand').classList.add('fadeup');
    root.querySelector('.intro-brand').style.animationDelay = '0.4s';
    root.querySelector('.intro-sub').classList.add('fadeup');
    root.querySelector('.intro-sub').style.animationDelay = '1.2s';
    const xmas = root.querySelector('.intro-xmas');
    if (xmas) { xmas.classList.add('fadeup'); xmas.style.animationDelay = '2s'; }
    burstConfetti(root.parentElement);
  }

  function burstConfetti(overlay) {
    const colors = ['#ffc53d', '#ff4757', '#4a90e2', '#ffb300', '#e63946', '#2e8b57', '#ffd700', '#ffffff'];
    for (let i = 0; i < 50; i++) {
      const d = document.createElement('div');
      d.className = 'intro-confetti';
      const ang = Math.random() * Math.PI * 2;
      const dist = 180 + Math.random() * 360;
      d.style.background = colors[i % colors.length];
      d.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(0) + 'px');
      d.style.setProperty('--dy', (Math.sin(ang) * dist + 240).toFixed(0) + 'px');
      d.style.animationDuration = (1.6 + Math.random() * 1.4) + 's';
      d.style.animationDelay = (Math.random() * 0.3) + 's';
      overlay.appendChild(d);
      setTimeout(() => d.remove(), 3600);
    }
  }

  function run(force) {
    return new Promise(resolve => {
      // Force a replay when called with force=true OR when the URL has ?intro=1.
      // This lets you preview the intro anytime without clearing session data.
      const forcePlay = force || new URLSearchParams(location.search).get('intro') === '1';
      try {
        if (!forcePlay && sessionStorage.getItem(SESSION_KEY)) { resolve(); return; }
      } catch (_) {}

      const overlay = document.createElement('div');
      overlay.className = 'intro-overlay';
      const stage1 = document.createElement('div');
      stage1.className = 'intro-stage active';
      const stage2 = document.createElement('div');
      stage2.className = 'intro-stage';
      overlay.appendChild(stage1);
      overlay.appendChild(stage2);
      document.body.appendChild(overlay);

      buildStage1(stage1, overlay);

      const t1 = STAGES.present.hold;
      setTimeout(() => {
        stage1.classList.remove('active');
        buildStage2(stage2, overlay);
        requestAnimationFrame(() => stage2.classList.add('active'));
      }, t1);

      // Hold quiz title 10s (10s → 20s), then fade out.
      setTimeout(() => { overlay.classList.add('fade-out'); }, t1 + 9500);
      setTimeout(() => {
        overlay.remove();
        try { sessionStorage.setItem(SESSION_KEY, '1'); } catch (_) {}
        resolve();
      }, t1 + 10200);

      // Safety net.
      setTimeout(() => {
        if (overlay.parentNode) {
          overlay.classList.add('fade-out');
          setTimeout(() => { if (overlay.parentNode) { overlay.remove(); resolve(); } }, 600);
        }
      }, 24000);
    });
  }

  window.PQ = window.PQ || {};
  window.PQ.intro = run;
})();
