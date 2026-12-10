/* Intro / splash sequence for Pop Quiz Live.
 * Plays once per session when an admin or player opens the app:
 *   Stage 1: "FASCO AUTOMATION PRESENT"  (~5 seconds, with progress bar)
 *   Stage 2: "MOREGROW POP QUIZ" with logo + animated title, confetti
 *   Then fades out and reveals the quiz page.
 *
 * Usage:  PQ.intro().then(() => { /* page is ready *\/ });
 *         PQ.intro(true) to force-replay (debug).
 */
(function () {
  const STAGES = {
    present: {
      overline: 'FASCO',
      title: 'AUTOMATION',
      tag: 'PRESENTS',
      hold: 5000
    },
    quiz: {
      brand: 'MOREGROW',
      titleA: 'POP',
      titleB: 'QUIZ',
      sub: 'GET READY · STAY CONNECTED'
    }
  };
  const SESSION_KEY = 'pq_intro_done';

  function splitLetters(text) {
    return String(text).split('').map(c =>
      `<span class="intro-letter">${c === ' ' ? '&nbsp;' : c}</span>`).join('');
  }

  function buildStage1(root) {
    const s = STAGES.present;
    root.innerHTML =
      `<div class="intro-presenter">
         <span class="intro-overline">${s.overline}</span>
         <h1>${splitLetters(s.title)}</h1>
         <span class="intro-tag">${s.tag}</span>
         <div class="intro-progress"><i></i></div>
       </div>`;
    // Stagger the big letter reveal with a punchier cadence.
    const letters = root.querySelectorAll('.intro-presenter h1 .intro-letter');
    letters.forEach((l, i) => { l.style.animationDelay = (0.1 * i) + 's'; });

    // Floating ambient orbs for a cinematic atmosphere.
    const orbs = [
      { left: '8%', top: '22%', size: 220, color: 'rgba(201,242,77,.35)', delay: '0s' },
      { left: '84%', top: '28%', size: 280, color: 'rgba(75,214,232,.30)', delay: '1.2s' },
      { left: '14%', top: '72%', size: 240, color: 'rgba(155,123,255,.32)', delay: '0.6s' },
      { left: '78%', top: '68%', size: 200, color: 'rgba(255,201,85,.22)', delay: '1.8s' },
      { left: '46%', top: '8%', size: 180, color: 'rgba(201,242,77,.25)', delay: '2.4s' }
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
  }

  function buildStage2(root) {
    const s = STAGES.quiz;
    root.innerHTML =
      `<div class="intro-quiz">
         <div class="intro-logo"><span>?</span></div>
         <span class="intro-brand">${s.brand}</span>
         <h1 class="intro-title">${splitLetters(s.titleA)} <span class="alt-wrap">${splitLetters(s.titleB)}</span></h1>
         <span class="intro-sub">${s.sub}</span>
       </div>`;
    // Split letters for "QUIZ" get the alt gradient.
    root.querySelectorAll('.alt-wrap .intro-letter').forEach(l => l.classList.add('alt'));
    const allLetters = root.querySelectorAll('.intro-title .intro-letter');
    allLetters.forEach((l, i) => { l.style.animationDelay = (0.12 * i) + 's'; });
    root.querySelector('.intro-brand').classList.add('fadeup');
    root.querySelector('.intro-brand').style.animationDelay = '0.5s';
    root.querySelector('.intro-sub').classList.add('fadeup');
    root.querySelector('.intro-sub').style.animationDelay = '1.5s';
    burstConfetti(root.parentElement);
  }

  function burstConfetti(overlay) {
    const colors = ['#c9f24d', '#4bd6e8', '#9b7bff', '#ffc955', '#ff6f83'];
    for (let i = 0; i < 46; i++) {
      const d = document.createElement('div');
      d.className = 'intro-confetti';
      const ang = Math.random() * Math.PI * 2;
      const dist = 180 + Math.random() * 340;
      d.style.background = colors[i % colors.length];
      d.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(0) + 'px');
      d.style.setProperty('--dy', (Math.sin(ang) * dist + 220).toFixed(0) + 'px');
      d.style.animationDuration = (1.6 + Math.random() * 1.4) + 's';
      d.style.animationDelay = (Math.random() * 0.3) + 's';
      overlay.appendChild(d);
      setTimeout(() => d.remove(), 3400);
    }
  }

  function run(force) {
    return new Promise(resolve => {
      try {
        if (!force && sessionStorage.getItem(SESSION_KEY)) { resolve(); return; }
      } catch (_) { /* private mode — just play */ }

      const overlay = document.createElement('div');
      overlay.className = 'intro-overlay';
      const stage1 = document.createElement('div');
      stage1.className = 'intro-stage active';
      const stage2 = document.createElement('div');
      stage2.className = 'intro-stage';
      overlay.appendChild(stage1);
      overlay.appendChild(stage2);
      document.body.appendChild(overlay);

      buildStage1(stage1);

      const timers = [];
      timers.push(setTimeout(() => {
        stage1.classList.remove('active');
        buildStage2(stage2);
        // Stagger: add active a touch later so the transition reads well.
        requestAnimationFrame(() => stage2.classList.add('active'));
      }, STAGES.present.hold));

      // Hold the quiz title, then fade out and reveal the page.
      timers.push(setTimeout(() => {
        overlay.classList.add('fade-out');
      }, STAGES.present.hold + 2800));
      timers.push(setTimeout(() => {
        overlay.remove();
        try { sessionStorage.setItem(SESSION_KEY, '1'); } catch (_) {}
        resolve();
      }, STAGES.present.hold + 3600));

      // Safety net: never trap the user on the splash.
      timers.push(setTimeout(() => {
        if (overlay.parentNode) {
          overlay.classList.add('fade-out');
          setTimeout(() => { if (overlay.parentNode) { overlay.remove(); resolve(); } }, 700);
        }
      }, 14000));
    });
  }

  window.PQ = window.PQ || {};
  window.PQ.intro = run;
})();
