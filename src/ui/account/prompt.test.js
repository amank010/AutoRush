import test from 'node:test';
import assert from 'node:assert/strict';
import { PROMPT_LIMIT, promptDue, readPrompt } from './prompt.js';

const TODAY = 20_417;
const due = (over = {}) => promptDue({ saved: null, today: TODAY, signedIn: false, available: true, busy: false, ...over });

test('the reminder is for a player who isn’t signed in, while sign-in is on, with the screen free', () => {
  assert.equal(due(), true);
  assert.equal(due({ signedIn: true }), false);
  assert.equal(due({ available: false }), false); // (sign-in switched off, or not heard about yet)
  assert.equal(due({ busy: true }), false); // (not the results, online, another pop-up or dialog…)
});

test('at most once a day, and only a few times in all', () => {
  assert.equal(due({ saved: { shown: 1, day: TODAY } }), false);
  assert.equal(due({ saved: { shown: 1, day: TODAY - 1 } }), true);
  assert.equal(due({ saved: { shown: PROMPT_LIMIT - 1, day: TODAY - 3 } }), true);
  assert.equal(due({ saved: { shown: PROMPT_LIMIT, day: TODAY - 30 } }), false);
  assert.equal(PROMPT_LIMIT, 5);
});

test('anything odd saved reads as never shown', () => {
  for (const saved of [null, undefined, 'x', [], { shown: -2 }, { shown: 'lots', day: 'today' }, { shown: 2.5 }]) {
    assert.deepEqual(readPrompt(saved).shown, 0, JSON.stringify(saved));
    assert.equal(due({ saved }), true, JSON.stringify(saved));
  }
  assert.deepEqual(readPrompt({ shown: 3, day: TODAY }), { shown: 3, day: TODAY });
});
