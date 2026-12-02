const test = require('node:test');
const assert = require('node:assert/strict');
const {createSession, validateSession, pullBatch} = require('../docs/pull-engine.js');
const {simulate} = require('../docs/engine.js');

test('ten pulls match ten singles and do not mutate the previous session', () => {
  const original = createSession({seed: 123, pity: 72});
  const snapshot = JSON.stringify(original);
  const batch = pullBatch(original, 10);
  let singles = original;
  for (let i = 0; i < 10; i++) singles = pullBatch(singles, 1).state;
  assert.deepEqual(singles, batch.state);
  assert.equal(JSON.stringify(original), snapshot);
  assert.equal(batch.results.length, 10);
});

test('hard pity guarantees a five-star and honors a featured guarantee', () => {
  const {state, results} = pullBatch(createSession({pity: 79, guaranteed: true}), 1);
  assert.equal(results[0].kind, 'featured');
  assert.equal(results[0].wasGuaranteed, true);
  assert.equal(results[0].atPity, 80);
  assert.equal(state.pity, 0);
  assert.equal(state.guaranteed, false);
  assert.equal(state.featured, 1);
});

test('losing a 50/50 guarantees the next five-star, including across batches', () => {
  let loss;
  for (let seed = 0; seed < 100 && !loss; seed++) {
    const result = pullBatch(createSession({pity: 79, seed}), 1);
    if (result.results[0].kind === 'off-banner') loss = result.state;
  }
  assert(loss);
  assert.equal(loss.guaranteed, true);
  let state = loss, next;
  for (let i = 0; i < 80; i++) {
    const batch = pullBatch(state, 1); state = batch.state;
    if (batch.results[0].kind !== 'signal') { next = batch.results[0]; break; }
  }
  assert.equal(next.kind, 'featured');
  assert.equal(next.wasGuaranteed, true);
  assert.equal(state.guaranteed, false);
});

test('saved sessions resume the identical random sequence and keep bounded history', () => {
  let state = createSession({seed: 831, soft: true});
  for (let i = 0; i < 25; i++) state = pullBatch(state, 10).state;
  assert.equal(state.total, 250);
  assert.equal(state.history.length, 200);
  assert.equal(state.history[0].pull, 51);
  const restored = JSON.parse(JSON.stringify(state)); validateSession(restored);
  assert.deepEqual(pullBatch(restored, 10), pullBatch(state, 10));
  const reset = createSession(state.settings);
  assert.equal(reset.total, 0);
  assert.equal(reset.history.length, 0);
});

test('session acquisition times match the existing simulation for the same settings', () => {
  for (const soft of [false, true]) for (const guaranteed of [false, true]) {
    const settings = {seed: 42, pity: 35, guaranteed, soft, softStart: 66, step: 6};
    const expected = Array.from(simulate({...settings, copies: 3, runs: 1}));
    let state = createSession(settings), acquisitions = [];
    while (acquisitions.length < 3 && state.total < 480) {
      const batch = pullBatch(state, 1); state = batch.state;
      if (batch.results[0].kind === 'featured') acquisitions.push(state.total);
    }
    assert.deepEqual(acquisitions, expected);
  }
});

test('invalid settings, batch sizes, and damaged saved sessions are rejected', () => {
  assert.throws(() => createSession({pity: 80}));
  assert.throws(() => createSession({seed: -1}));
  assert.throws(() => createSession({step: NaN}));
  assert.throws(() => createSession({guaranteed: 'yes'}));
  assert.throws(() => pullBatch(createSession(), 0));
  assert.throws(() => pullBatch(createSession(), 11));
  assert.throws(() => validateSession({...createSession(), pity: 80}));
  assert.throws(() => validateSession({...createSession(), history: [{kind: '<script>'}]}));
});
