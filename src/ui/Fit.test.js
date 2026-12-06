import test from 'node:test';
import assert from 'node:assert/strict';
import { biggestFit, pickLevel, FLOOR } from './fit.js';
import { foldPlan } from './resultsFit.js';

test('the biggest scale that fits: 1 when it fits as it is, never under the floor, null when not even that does', () => {
  assert.equal(biggestFit(() => true), 1);
  assert.equal(biggestFit(() => false), null);
  const s = biggestFit((x) => x <= 0.9);
  assert.ok(s <= 0.9 && s > 0.895, String(s));
  const low = biggestFit((x) => x <= FLOOR + 0.001);
  assert.ok(low >= FLOOR && low <= FLOOR + 0.001);
});

test('the first level that fits comfortably, else the one drawn biggest, else the shortest', () => {
  const of = (...scales) => (l) => scales[l];
  assert.deepEqual(pickLevel(3, of(0.96, 1, 1, 1), 0.8), { level: 0, scale: 0.96 });
  assert.deepEqual(pickLevel(3, of(0.7, 0.75, 0.93, 1), 0.92), { level: 2, scale: 0.93 });
  assert.deepEqual(pickLevel(3, of(0.7, 0.75, 0.83, 0.83), 0.92), { level: 2, scale: 0.83 });
  assert.deepEqual(pickLevel(2, of(null, null, null), 0.92), { level: 2, scale: null });
  assert.deepEqual(pickLevel(0, of(null), 0.8), { level: 0, scale: null });
});

test('the Online screen (roomy 1): its banner big, else small, only at full size; else the panel without it, as it was before', () => {
  const of = (...scales) => (l) => scales[l];
  assert.deepEqual(pickLevel(2, of(1, 1, 1), 1), { level: 0, scale: 1 }); // room for the big one
  assert.deepEqual(pickLevel(2, of(0.97, 1, 1), 1), { level: 1, scale: 1 }); // room for the small one
  assert.deepEqual(pickLevel(2, of(0.9, 0.97, 1), 1), { level: 2, scale: 1 }); // a little short: no banner, nothing shrinks
  assert.deepEqual(pickLevel(2, of(0.8, 0.84, 0.88), 1), { level: 2, scale: 0.88 }); // short anyway: no banner, the old scale
  assert.deepEqual(pickLevel(2, of(0.9, 0.9, 0.9), 1), { level: 0, scale: 0.9 }); // no banner on this site: unchanged
});

test('folded rewards: the smallest go, the finish and the like stay, and nothing is lost from the sum', () => {
  const lines = [
    { points: 500, keep: true }, // the finish
    { points: 20, keep: true }, // (small, but a streak, a cup…)
    { points: 400 },
    { points: 38 },
    { points: 100 },
    { points: 66 },
    { points: 240 },
  ];
  assert.deepEqual(foldPlan(lines, 0), { hidden: [], points: 0 });
  assert.deepEqual(foldPlan(lines, 7), { hidden: [], points: 0 });
  const { hidden, points } = foldPlan(lines, 5);
  assert.deepEqual(hidden, [3, 4, 5]); // 4 left and "Other bonuses": 5 rows
  assert.equal(points, 38 + 100 + 66);
  // everything else kept: folding one line into one line saves nothing
  assert.deepEqual(foldPlan([{ points: 1, keep: true }, { points: 1, keep: true }, { points: 5 }], 2), { hidden: [], points: 0 });
});
