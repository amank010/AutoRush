import test from 'node:test';
import assert from 'node:assert/strict';
import { Reminders, remindAt, REMIND_ID } from './reminders.js';

const at = (y, mo, d, h, mi = 0) => new Date(y, mo, d, h, mi).getTime();

test('a reminder waits out the night and comes at most once a day', () => {
  const now = at(2026, 11, 9, 12);
  assert.equal(remindAt(at(2026, 11, 9, 16), 0, now), at(2026, 11, 9, 16));
  assert.equal(remindAt(at(2026, 11, 9, 23), 0, now), at(2026, 11, 10, 10));
  assert.equal(remindAt(at(2026, 11, 10, 3), 0, now), at(2026, 11, 10, 10));
  // (one went at 9 this morning: the next no sooner than 20 h after)
  assert.equal(remindAt(at(2026, 11, 9, 16), at(2026, 11, 9, 9), now), at(2026, 11, 10, 10));
  assert.equal(remindAt(at(2026, 11, 9, 16), at(2026, 11, 8, 18), now), at(2026, 11, 9, 16));
  // (a box already waiting: a minute from now, not in the past)
  assert.equal(remindAt(now - 5000, 0, now), now + 60_000);
});

test('without the app’s plugin there are no reminders to offer', async () => {
  const data = {};
  const store = (k, v) => (v === undefined ? data[k] : (data[k] = v));
  const r = new Reminders({ store, boxReadyAt: () => Date.now(), plugin: null });
  assert.equal(r.available, false);
  assert.equal(await r.set(true), false);
});

test('turned on, one reminder is set for the box and replaced, not stacked', async () => {
  const data = {};
  const store = (k, v) => (v === undefined ? data[k] : (data[k] = v));
  const set = new Map();
  const plugin = {
    checkPermissions: async () => ({ display: 'prompt' }),
    requestPermissions: async () => ({ display: 'granted' }),
    schedule: async ({ notifications }) => notifications.forEach((n) => set.set(n.id, n)),
    cancel: async ({ notifications }) => notifications.forEach((n) => set.delete(n.id)),
  };
  const r = new Reminders({ store, boxReadyAt: () => Date.now() + 3600_000, plugin });
  assert.equal(await r.set(true), true);
  assert.equal(set.size, 1);
  assert.ok(set.get(REMIND_ID).schedule.at instanceof Date);
  await r.plan();
  assert.equal(set.size, 1);
  assert.equal(await r.set(false), false);
  assert.equal(set.size, 0);
  // (permission refused: stays off)
  plugin.requestPermissions = async () => ({ display: 'denied' });
  assert.equal(await r.set(true), false);
  assert.equal(r.on, false);
});
