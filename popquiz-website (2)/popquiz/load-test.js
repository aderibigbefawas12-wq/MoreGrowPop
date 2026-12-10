/* Concurrency/robustness test: 200 concurrent signups + a question where
   everyone answers at once. Asserts no errors, correct totals, stable board. */
const BASE = process.env.BASE || 'http://127.0.0.1:3000';
const assert = require('assert');
const call = async (path, method = 'GET', payload, token) => {
  const r = await fetch(BASE + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Token': token } : {}) },
    body: payload ? JSON.stringify(payload) : undefined
  });
  return { status: r.status, data: await r.json() };
};

(async () => {
  const admin = (await call('/api/admin/login', 'POST', { code: 'EVENT2026' })).data.token;
  await call('/api/admin/wipe', 'POST', {}, admin);

  const N = 200;
  // Sign everyone up in parallel.
  const reg = await Promise.all(
    Array.from({ length: N }, (_, i) =>
      call('/api/register', 'POST', { name: 'P' + (i + 1), contact: 'load' + i + '@demo.test', pin: '1234' })
    )
  );
  assert.ok(reg.every(r => r.status === 200), 'all signups should succeed');
  const toks = reg.map(r => r.data.token);
  console.log(`✓ ${N} concurrent signups succeeded`);

  await call('/api/admin/question', 'POST', {
    text: 'Load test question — everyone answer at once?',
    options: ['A', 'B', 'C', 'D'], correctIndex: 1, type: 'choice', durationSec: 30
  }, admin);

  // Grab the question id so each answer references it.
  const qid = (await call('/api/state', 'GET', null, admin)).data.question.id;

  // All 200 answer in parallel; ~half pick the correct option.
  const answers = await Promise.all(
    toks.map((t, i) => call('/api/answer', 'POST', { questionId: qid, optionIndex: i % 2 === 0 ? 1 : 0 }, t))
  );
  assert.ok(answers.every(a => a.status === 200), 'all answers should succeed');
  console.log(`✓ ${N} concurrent answers recorded`);

  await call('/api/admin/close', 'POST', {}, admin);
  const st = (await call('/api/state', 'GET', null, admin)).data;
  assert.equal(st.totalPlayers, N);
  assert.equal(st.leaderboard.length, N, 'board must contain every player');
  const totalPoints = st.leaderboard.reduce((s, p) => s + p.points, 0);
  // 100 players answered correctly fast (≤5s) → 15 each = 1500.
  assert.ok(totalPoints === 1500, 'total points should be 1500, got ' + totalPoints);
  assert.equal(st.leaderboard[0].points, 15);
  assert.equal(st.leaderboard[0].correct, 1);
  // Top 100 all have 15 (fast correct), bottom 100 have 0 (wrong).
  assert.equal(st.leaderboard[99].points, 15);
  assert.equal(st.leaderboard[100].points, 0);
  console.log(`✓ board stable under load: ${N} players, ${totalPoints} total marks, top=${st.leaderboard[0].points}`);

  // Verify a player still sees ONLY their own row even at scale.
  const mine = (await call('/api/state', 'GET', null, toks[5])).data;
  assert.equal(mine.leaderboard.length, 1, 'player board stays private at scale');
  console.log('✓ player board stays private at scale');

  console.log('\nLoad test passed 🎉 — no breakage under 200 concurrent players');
})().catch(e => { console.error('✗ FAILED:', e.message); process.exit(1); });
