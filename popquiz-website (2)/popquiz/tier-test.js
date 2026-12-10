/* Verify tiered scoring 15 / 12 / 10 by answering at controlled elapsed times. */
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
  await call('/api/admin/wipe', 'POST', {}, admin);

  const toks = [];
  for (let i = 1; i <= 3; i++) {
    const x = await call('/api/register', 'POST', { name: 'Tier ' + i, contact: 'tier' + i + '@demo.test', pin: '1234' });
    toks.push(x.data.token);
  }

  // 30s question — all three tiers reachable.
  await call('/api/admin/question', 'POST', {
    text: 'Tiered scoring test question here?',
    options: ['A', 'B', 'C', 'D'], correctIndex: 2, durationSec: 30
  }, admin);

  const correct = 2;
  const st = await call('/api/state', 'GET', null, admin);
  const openedAt = st.data.question.openedAt;
  const sleepUntil = targetMs => {
    const delta = targetMs - (Date.now() - openedAt);
    return delta > 0 ? sleep(delta) : Promise.resolve();
  };

  // ≤5s → 15 marks
  await sleepUntil(2000);
  await call('/api/answer', 'POST', { optionIndex: correct }, toks[0]);

  // 5–15s → 12 marks
  await sleepUntil(8000);
  await call('/api/answer', 'POST', { optionIndex: correct }, toks[1]);

  // 15–30s → 10 marks
  await sleepUntil(22000);
  await call('/api/answer', 'POST', { optionIndex: correct }, toks[2]);

  await call('/api/admin/close', 'POST', {}, admin);
  const board = (await call('/api/state', 'GET', null, admin)).data.leaderboard;
  const byName = Object.fromEntries(board.map(p => [p.name, p]));

  assert.equal(byName['Tier 1'].points, 15, '≤5s should be 15');
  assert.equal(byName['Tier 2'].points, 12, '5–15s should be 12');
  assert.equal(byName['Tier 3'].points, 10, '15–30s should be 10');
  assert.deepEqual(board.map(p => p.points), [15, 12, 10]);
  console.log(`✓ tiered scoring verified: ${board.map(p => p.name + '=' + p.points).join(', ')}`);
  console.log('All tier checks passed 🎉');
})().catch(e => { console.error('✗ FAILED:', e.message); process.exit(1); });
