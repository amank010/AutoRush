import test from 'node:test';
import assert from 'node:assert/strict';
import { newsDue, indiaDay, readAll, NEWS } from './news.js';

test('each announcement keeps its own count; the old single saved state is read as its own', () => {
  // (saved before there could be more than one announcement)
  assert.deepEqual(readAll({ id: 'online-2026-11', seen: 3, closed: false }), { 'online-2026-11': { seen: 3, closed: false } });
  const all = { 'online-2026-11': { seen: 3 }, 'signin-2026-11': { seen: 1, closed: false } };
  assert.equal(readAll(all), all);
  for (const junk of [null, undefined, 'x', [1, 2]]) assert.deepEqual(readAll(junk), {});
  // seen three times, the old one is done; a new one still shows
  const day = '2026-11-25';
  const state = (id) => (readAll(all)[id] ? { id, ...readAll(all)[id] } : null);
  assert.equal(newsDue(state('online-2026-11'), day, { id: 'online-2026-11', until: '2026-12-31', shows: 3 }), false);
  assert.equal(newsDue(state('signin-2026-11'), day, { id: 'signin-2026-11', until: '2027-01-31', shows: 3 }), true);
});

test('the update card comes a few times, never after the player closed it, and stops on its date', () => {
  const day = '2026-11-14';
  const N = { id: 'counted', until: '2026-12-31', shows: 3 };
  assert.equal(newsDue(null, day, N), true); // (never seen)
  assert.equal(newsDue({ id: N.id, seen: 1 }, day, N), true);
  assert.equal(newsDue({ id: N.id, seen: N.shows }, day, N), false); // (seen enough)
  assert.equal(newsDue({ id: N.id, seen: 1, closed: true }, day, N), false); // (closed with ×)
  const after = new Date(Date.parse(N.until) + 86400e3).toISOString().slice(0, 10);
  assert.equal(newsDue(null, after, N), false); // (past its date: nothing to take down)
  assert.equal(newsDue(null, N.until, N), true);
  // a later announcement shows again, whatever happened to this one
  assert.equal(newsDue({ id: NEWS.id, seen: 9, closed: true }, day, { id: 'next', until: '2027-01-01', shows: 3 }), true);
  assert.equal(newsDue({ id: 'next', seen: 'x' }, day, { id: 'next', until: '2027-01-01', shows: 3 }), true); // (junk saved: shown, then counted)
});

test('the HDRI card (5 Dec 2026) comes on every visit, closed or not, until its date', () => {
  assert.equal(NEWS.always, true);
  for (const state of [null, { id: NEWS.id, seen: 40 }, { id: NEWS.id, seen: 3, closed: true }]) assert.equal(newsDue(state, '2026-12-05'), true);
  const after = new Date(Date.parse(NEWS.until) + 86400e3).toISOString().slice(0, 10);
  assert.equal(newsDue(null, after), false);
});

test('an “always” announcement comes every time, however often it was seen or closed, until its date', () => {
  const news = { id: 'x', until: '2027-01-31', always: true };
  for (const state of [null, { id: 'x', seen: 1 }, { id: 'x', seen: 99, closed: true }]) assert.equal(newsDue(state, '2026-12-03', news), true);
  assert.equal(newsDue(null, '2027-01-31', news), true);
  assert.equal(newsDue(null, '2027-02-01', news), false);
});

test('the date is India’s, where the players are', () => {
  // 20:00 UTC on the 14th is already the 15th in India
  assert.equal(indiaDay(Date.UTC(2026, 10, 14, 20, 0)), '2026-11-15');
  assert.equal(indiaDay(Date.UTC(2026, 10, 14, 10, 0)), '2026-11-14');
});
