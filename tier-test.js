/* Verify tiered scoring 10/5/2/1 by answering at controlled elapsed times. */
const BASE = process.env.BASE || 'http://127.0.0.1:3000';
const assert = require('assert');
const call = async (path, method = 'GET', payload, token) => {
  const r = await fetch(BASE + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Token': token } : {}) },
    body: payload ? JSON.stringify(payload) : undefined
  });
  return { status: r.status, data: await r.json() };
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const admin = (await call('/api/admin/login', 'POST', { code: 'EVENT2026' })).data.token;
  // Fresh event so the board is empty.
  await call('/api/admin/wipe', 'POST', {}, admin);

  const toks = [];
  for (let i = 1; i <= 4; i++) {
    const x = await call('/api/register', 'POST', { name: 'Tier ' + i, contact: 'tier' + i + '@demo.test', pin: '1234' });
    toks.push(x.data.token);
  }

  // 60s question so all four tiers are reachable.
  await call('/api/admin/question', 'POST', {
    text: 'Tiered scoring test question here?',
    options: ['A', 'B', 'C', 'D'], correctIndex: 2, durationSec: 60
  }, admin);

  const correct = 2;
  // Answer at different elapsed times. We measure elapsed via the server clock
  // by reading openedAt, then sleeping to hit each tier window.
  const st = await call('/api/state', 'GET', null, admin);
  const openedAt = st.data.question.openedAt;
  const sleepUntil = targetMs => {
    const delta = targetMs - (Date.now() - openedAt);
    return delta > 0 ? sleep(delta) : Promise.resolve();
  };

  // Tier 1: ~2s → 10 marks
  await sleepUntil(2000);
  await call('/api/answer', 'POST', { optionIndex: correct }, toks[0]);

  // Tier 2: ~8s → 5 marks
  await sleepUntil(8000);
  await call('/api/answer', 'POST', { optionIndex: correct }, toks[1]);

  // Tier 3: ~20s → 2 marks
  await sleepUntil(20000);
  await call('/api/answer', 'POST', { optionIndex: correct }, toks[2]);

  // Tier 4: ~40s → 1 mark
  await sleepUntil(40000);
  await call('/api/answer', 'POST', { optionIndex: correct }, toks[3]);

  await call('/api/admin/close', 'POST', {}, admin);
  const board = (await call('/api/state', 'GET', null, admin)).data.leaderboard;
  const byName = Object.fromEntries(board.map(p => [p.name, p]));

  assert.equal(byName['Tier 1'].points, 10, '0–5s should be 10');
  assert.equal(byName['Tier 2'].points, 5, '5–15s should be 5');
  assert.equal(byName['Tier 3'].points, 2, '15–30s should be 2');
  assert.equal(byName['Tier 4'].points, 1, '30–60s should be 1');
  // Ranking order must follow marks.
  assert.deepEqual(board.map(p => p.points), [10, 5, 2, 1]);
  console.log(`✓ tiered scoring verified: ${board.map(p => p.name + '=' + p.points).join(', ')}`);
  console.log('All tier checks passed 🎉');
})().catch(e => { console.error('✗ FAILED:', e.message); process.exit(1); });
