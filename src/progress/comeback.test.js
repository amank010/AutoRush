import test from 'node:test';
import assert from 'node:assert/strict';
import { boxTime, weekNumber, msToNextWeek, weekTrack } from './comeback.js';

test('the free box timer reads h:mm:ss, or m:ss under an hour', () => {
  assert.equal(boxTime(4 * 3600000), '4:00:00');
  assert.equal(boxTime(3 * 3600000 + 42 * 60000 + 9500), '3:42:10');
  assert.equal(boxTime(59 * 60000 + 1000), '59:01');
  assert.equal(boxTime(0), '0:00');
});

test('weeks turn on Monday midnight in India', () => {
  // Monday 7 Dec 2026, 00:00 IST = Sunday 6 Dec 18:30 UTC
  const monday = Date.UTC(2026, 11, 6, 18, 30);
  assert.equal(weekNumber(monday), weekNumber(monday - 1) + 1);
  assert.equal(weekNumber(monday + 7 * 86400000 - 1), weekNumber(monday));
  assert.equal(msToNextWeek(monday), 7 * 86400000);
  assert.equal(msToNextWeek(monday + 1000), 7 * 86400000 - 1000);
});

test('track of the week: one of the own tracks, steady all week, moving week to week', () => {
  const ids = ['cyber', 'nh48', 'mahipalpur', 'cp', 'marine'];
  assert.equal(weekTrack(['cyber']), null);
  const seen = new Set();
  for (let w = 3000; w < 3040; w++) {
    const t = weekTrack(ids, w);
    assert.ok(ids.includes(t));
    assert.equal(weekTrack([...ids].reverse(), w), t); // (order doesn't matter)
    seen.add(t);
    // a track bought mid-week: the pick stays unless the new one wins
    const more = weekTrack([...ids, 'cpc'], w);
    assert.ok(more === t || more === 'cpc');
  }
  assert.equal(seen.size, ids.length);
});
