import test from 'node:test';
import assert from 'node:assert/strict';
import { goalEta, tomorrowText } from './goals.js';

test('the results say how many more races like this one the next unlock is', () => {
  const goal = { kind: 'track', name: 'NH-48', cost: 1500 };
  assert.equal(goalEta(goal, 700, 700), 'About 2 more races like this one');
  assert.equal(goalEta(goal, 1000, 600), 'One more race like this one');
  assert.equal(goalEta(goal, 1500, 600), ''); // (there already: READY TO UNLOCK says so)
  assert.equal(goalEta(goal, 200, 0), ''); // (the race paid nothing: no guess)
  assert.equal(goalEta(goal, 200, -250), ''); // (a fine)
  assert.equal(goalEta(goal, 0, 40), ''); // (too far off to be worth saying)
  assert.equal(goalEta(null, 0, 500), ''); // (everything bought)
});

test("tomorrow's line: the bonus's amount once today's is claimed", () => {
  assert.equal(tomorrowText({ day: 2, kind: 'coins', points: 500 }), 'Tomorrow: day 2 gift, +500');
  assert.equal(tomorrowText({ day: 5, kind: 'n2o', points: 0 }), 'Tomorrow: day 5 gift, an N₂O start');
  assert.equal(tomorrowText({ day: 7, kind: 'auto', points: 0, auto: 'tiger' }), 'Tomorrow: day 7 gift, a free auto');
  assert.equal(tomorrowText(null), 'Tomorrow: a new gift · 3 new missions');
});
