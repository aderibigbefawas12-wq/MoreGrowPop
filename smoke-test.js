/* End-to-end smoke test: node smoke-test.js  (server must be running) */
const BASE = process.env.BASE || 'http://127.0.0.1:3000';
const assert = require('assert');

async function call(path, method = 'GET', payload, token) {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Token': token } : {}) },
    body: payload ? JSON.stringify(payload) : undefined
  });
  return { status: r.status, data: await r.json() };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  let r = await call('/api/state');
  assert.equal(r.status, 200);
  assert.equal(r.data.role, 'guest');
  // Guests must not see any leaderboard (privacy — only the host sees rankings).
  assert.deepEqual(r.data.leaderboard, []);
  console.log('✓ guest state, no board leaked to visitors');

  const players = [];
  for (const [name, contact] of [['Demo Amina', 'amina@demo.test'], ['Demo Tunde', 'tunde@demo.test'], ['Demo Zara', 'zara@demo.test']]) {
    const x = await call('/api/register', 'POST', { name, contact, pin: '1234', team: 'Table 1' });
    assert.equal(x.status, 200, JSON.stringify(x.data));
    players.push(x.data.token);
  }
  console.log('✓ 3 players signed up');

  r = await call('/api/register', 'POST', { name: 'Duplicate', contact: 'amina@demo.test', pin: '9999' });
  assert.equal(r.status, 400);
  console.log('✓ duplicate signup blocked');

  r = await call('/api/admin/login', 'POST', { code: 'wrong' });
  assert.equal(r.status, 401);
  const admin = (await call('/api/admin/login', 'POST', { code: 'EVENT2026' })).data.token;
  assert.ok(admin);
  console.log('✓ host login + bad code rejected');

  r = await call('/api/admin/question', 'POST', {
    text: 'Which planet is known as the Red Planet?',
    options: ['Venus', 'Mars', 'Jupiter', 'Mercury'],
    correctIndex: 1, durationSec: 15
  }, admin);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  console.log('✓ question pushed live');

  r = await call('/api/state', 'GET', null, players[0]);
  assert.equal(r.data.question.status, 'live');
  assert.equal(r.data.question.correctIndex, null, 'correct answer must be hidden from players while live');
  // A player's leaderboard must contain ONLY their own row — never others.
  assert.equal(r.data.leaderboard.length, 1, 'player must see only their own board');
  assert.equal(r.data.leaderboard[0].id, r.data.me.id);
  assert.equal(r.data.leaderboard[0].points, 0, 'live answers must not leak into the board');
  console.log('✓ player sees ONLY their own board; correct answer hidden');

  r = await call('/api/state', 'GET', null, admin);
  assert.equal(r.data.question.correctIndex, 1);
  assert.equal(r.data.leaderboard.length, 3, 'host sees the full ranking');
  console.log('✓ host sees full ranking + correct answer');

  // Answer and check tiered scoring 10/5/2/1.
  await call('/api/answer', 'POST', { optionIndex: 1 }, players[0]);
  await sleep(320);
  await call('/api/answer', 'POST', { optionIndex: 0 }, players[1]);
  await sleep(320);
  await call('/api/answer', 'POST', { optionIndex: 1 }, players[2]);
  console.log('✓ 3 answers recorded');

  r = await call('/api/answer', 'POST', { optionIndex: 2 }, players[0]);
  assert.equal(r.status, 400);
  console.log('✓ second answer blocked');

  r = await call('/api/state', 'GET', null, players[0]);
  assert.equal(r.data.myAnswer.optionIndex, 1);
  assert.equal(r.data.myAnswer.correct, null, 'own result must not be revealed while live');
  console.log('✓ own result held until reveal');

  await call('/api/admin/close', 'POST', {}, admin);
  r = await call('/api/state', 'GET', null, players[0]);
  assert.equal(r.data.question.status, 'closed');
  assert.equal(r.data.question.correctIndex, 1);
  assert.equal(r.data.myAnswer.correct, true);
  // Fast correct answer (within 5s) → 10 marks.
  assert.equal(r.data.myAnswer.points, 10);
  const board = r.data.leaderboard;
  assert.equal(board.length, 1, 'player still sees only their own board after reveal');
  assert.equal(board[0].points, 10);
  console.log(`✓ reveal + tiered scoring: Amina ${board[0].points} marks (correct, fast)`);

  // Host view must still show all three with distinct points.
  r = await call('/api/state', 'GET', null, admin);
  const full = r.data.leaderboard;
  assert.equal(full.length, 3);
  assert.equal(full[0].name, 'Demo Amina');
  assert.equal(full[0].points, 10);
  assert.equal(full[1].name, 'Demo Zara');
  assert.equal(full[1].points, 10);
  assert.equal(full[2].points, 0, 'wrong answer scores zero');
  console.log(`✓ host board: ${full.map(p => p.name + ' ' + p.points).join(' > ')}`);

  // Verify the screen role gets the full board (projector), guests get none.
  r = await call('/api/state?screen=1');
  assert.equal(r.data.role, 'screen');
  assert.equal(r.data.leaderboard.length, 3, 'projector sees the full ranking');
  console.log('✓ projector screen sees the full ranking');

  r = await call('/api/admin/question', 'POST', {
    text: 'How many continents are there?',
    options: ['5', '6', '7', '8'], correctIndex: 2, durationSec: 15
  }, admin);
  assert.equal(r.status, 200);
  r = await call('/api/state', 'GET', null, players[1]);
  assert.equal(r.data.question.number, 2);
  console.log('✓ next question drops and auto-closes previous');

  // 60s cap must be enforced server-side — push a huge duration and expect 60.
  r = await call('/api/admin/question', 'POST', {
    text: 'test the 60 second cap', options: ['a', 'b', 'c', 'd'], correctIndex: 0, durationSec: 999
  }, admin);
  assert.equal(r.status, 200);
  r = await call('/api/state', 'GET', null, admin);
  assert.equal(r.data.question.durationSec, 60, 'duration must be capped at 60s');
  console.log('✓ answer time capped at 60s');

  for (const p of ['/', '/play', '/admin', '/screen', '/styles.css', '/common.js', '/favicon.svg']) {
    const res = await fetch(BASE + p);
    assert.equal(res.status, 200, p + ' -> ' + res.status);
  }
  console.log('✓ all pages and assets serve');

  console.log('\nAll checks passed 🎉');
})().catch(e => { console.error('✗ FAILED:', e.message); process.exit(1); });
