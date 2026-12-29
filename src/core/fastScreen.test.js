import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FastScreen } from './fastScreen.js';

/** A computer: each step let go takes `save` ms off its frame. */
function laptop(ms, saves) {
  const L = { ms, on: [] };
  L.fast = new FastScreen(saves.map((save, i) => ({
    name: `s${i}`,
    on: () => { L.ms -= save; L.on.push(i); return true; },
    off: () => { L.ms += save; L.on.splice(L.on.indexOf(i), 1); },
  })));
  // (a frame of 9 ms on a 120 Hz screen: some take one refresh, some two; the mean is what it takes)
  L.look = (n = 1, hz = 120) => { let d; for (let i = 0; i < n; i++) d = L.fast.judge(Math.max(1 / hz, L.ms / 1000), hz); return d; };
  return L;
}

test('a 120 Hz screen it keeps up with: nothing is touched', () => {
  const L = laptop(7, [1, 1]);
  assert.equal(L.look(20), null);
  assert.deepEqual(L.on, []);
  assert.equal(L.fast.paced, false);
});

test('just short of it (100 of 120): the lightest thing that brings it back, and no more', () => {
  const L = laptop(10, [1.4, 1, 1]);
  assert.equal(L.look(), 's0');
  L.look(10);
  assert.deepEqual(L.on, [0]);
  assert.equal(L.fast.paced, false);
});

test('what does not help is put back, and the next one tried', () => {
  const L = laptop(10, [0.05, 1.8]);
  L.look(10);
  assert.deepEqual(L.on, [1]);
});

test('nothing helps and it is far off: even frames, every other refresh; the next race tries again, twice', () => {
  const L = laptop(12.5, [0, 0]);
  L.look(10);
  assert.deepEqual(L.on, [], 'all put back: the picture is as sharp as it was');
  assert.equal(L.fast.paced, true);
  let drawn = 0;
  for (let i = 0; i < 120; i++) if (!L.fast.skip(i * (1000 / 120), 120)) drawn++;
  assert.equal(drawn, 60);
  L.fast.race();
  assert.equal(L.fast.paced, false);
  L.look(3);
  assert.equal(L.fast.paced, true);
  L.fast.race();
  assert.equal(L.fast.paced, true, 'and then stays so');
});

test('a 60 Hz screen is none of its business; and 110 of 120 is left at its rate, never paced', () => {
  assert.equal(laptop(16.6, [1]).look(5, 60), null);
  const L = laptop(9.1, [0]);
  L.look(10);
  assert.equal(L.fast.paced, false);
});
