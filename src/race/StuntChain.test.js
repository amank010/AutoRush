import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAIN, StuntChain, chainPay } from './StuntChain.js';
import { RaceRewards } from '../progress/RaceRewards.js';
import { raceLimits, boundTally, RACE_KINDS } from '../economy/limits.js';

const racer = () => ({ progress: 0, lapsDone: 0, driftAmt: 0, driftAngle: 0, speedAbs: 25, finished: false });
const run = (diff = 'normal') => {
  const player = racer();
  const events = [];
  const rw = new RaceRewards({ laps: 3, difficulty: diff });
  rw.onChain = (e) => events.push(`${e.type}:${e.n}`);
  rw.start([player], player);
  const go = (secs, set = {}) => {
    Object.assign(player, set);
    for (let t = 0; t < secs - 1e-9; t += 0.05) rw.update(0.05, false, false);
  };
  return { rw, player, events, go };
};

test('a chain pays more the longer it is, from three links, and never past its cap', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 8, 10, 11, 40].map(chainPay), [0, 0, 0, 30, 50, 75, 180, 275, 300, 300]);
});

test('links kept up inside the window pay once it runs out; two are not worth anything', () => {
  const { rw, events, go } = run();
  for (let i = 0; i < 4; i++) {
    rw.chain.link('miss');
    go(3);
  }
  assert.equal(rw.total, 0, 'nothing while it is on');
  go(3);
  assert.equal(rw.total, 50);
  assert.deepEqual(rw.tally.get('chain'), { count: 1, points: 50 });
  assert.equal(rw.chain.best, 4);
  rw.chain.link('miss');
  rw.chain.link('miss');
  go(6);
  assert.equal(rw.total, 50);
  assert.equal(events.at(-1), 'bank:2');
});

test('its time waits while a slide or a jump is still going on', () => {
  const { rw, go } = run();
  for (let i = 0; i < 3; i++) rw.chain.link('miss');
  go(8, { air: true });
  assert.equal(rw.chain.n, 3);
  go(3, { air: false, draft: 0.8 });
  assert.equal(rw.chain.n, 3);
  go(CHAIN.window + 0.2, { draft: 0 });
  assert.equal(rw.chain.n, 0);
  assert.equal(rw.total, 30);
});

test('a wall loses it, a crash loses it, the finish line pays it', () => {
  const a = run();
  for (let i = 0; i < 6; i++) a.rw.chain.link('miss');
  a.rw.chain.lose();
  a.go(6);
  assert.equal(a.rw.total, 0);
  assert.equal(a.events.at(-1), 'lost:6');
  const b = run();
  for (let i = 0; i < 6; i++) b.rw.chain.link('miss');
  b.go(0.1, { crash: { t: 0 } });
  assert.equal(b.rw.chain.n, 0);
  assert.equal(b.rw.total, 0);
  const c = run('hard');
  for (let i = 0; i < 6; i++) c.rw.chain.link('miss');
  c.go(0.1, { finished: true });
  assert.equal(c.rw.total, Math.round(105 * 1.5), 'over the line with it');
  c.go(1);
  assert.equal(c.rw.tally.get('chain').count, 1, 'once');
});

test('what a race does links by itself: overtakes, takedowns (two), police units, getting away', () => {
  const { rw } = run();
  rw.takedown();
  assert.equal(rw.chain.n, 2);
  rw.wrecked({}, true);
  assert.equal(rw.chain.n, 4);
  rw.escape(1);
  assert.equal(rw.chain.n, 6);
  rw.air(0.3); // (a short hop: neither coins nor a link)
  assert.equal(rw.chain.n, 6);
  rw.air(0.8);
  assert.equal(rw.chain.n, 7);
});

test('the API pays a chain, held to what a race that long could make', () => {
  assert.ok(RACE_KINDS.includes('chain'));
  const lim = raceLimits({ laps: 3, mult: 1, seconds: 180 });
  const honest = boundTally({ chain: { count: 6, points: 700 } }, lim);
  assert.deepEqual(honest, { tally: { chain: { count: 6, points: 700 } }, flags: [] });
  const cheat = boundTally({ chain: { count: 1, points: 99999 } }, lim);
  assert.ok(cheat.tally.chain.points <= CHAIN.cap + 1);
  assert.equal(cheat.flags.length, 1);
});
