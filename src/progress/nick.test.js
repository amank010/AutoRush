import test from 'node:test';
import assert from 'node:assert/strict';
import { makeNick, isNick } from './nick.js';
import { LAP_METRES, lapFloorMs } from './ranksData.js';
import { CITY_TRACKS as TRACKS } from '../track/layouts/index.js'; // (an event's fight posts no laps)

test('made-up names: steady per device, varied across devices, and the API knows them', () => {
  assert.equal(makeNick('abc'), makeNick('abc'));
  const names = new Set();
  for (let i = 0; i < 500; i++) {
    const n = makeNick(`device-${i}`);
    assert.ok(isNick(n), n);
    names.add(n);
  }
  assert.ok(names.size > 450);
  for (const bad of ['', 'Aman', 'TurboRickshaw', 'TurboRickshaw100', 'TurboRickshaw05', 'turborickshaw42', 'TurboRickshaw42 ', '<b>TurboRickshaw42']) assert.equal(isNick(bad), false, bad);
});

test('every track has a lap length for the leaderboards, and a floor under any real lap', () => {
  for (const t of TRACKS) assert.ok(LAP_METRES[t.id] > 1000, t.id);
  assert.equal(lapFloorMs('nowhere'), null);
  assert.ok(lapFloorMs('cyber') > 30000 && lapFloorMs('cyber') < 40000);
});
