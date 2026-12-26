import test from 'node:test';
import assert from 'node:assert/strict';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { calmStretches, calmAt } from './holdFire.js';
import { stations, repairSpots, spotsFor } from './nitroSpots.js';

test('Yaowarat holds fire on four short stretches; no other track does', () => {
  for (const layout of TRACKS) {
    const list = calmStretches(new Track(layout));
    if (layout.id !== 'yaowarat') {
      assert.equal(list.length, 0, layout.id);
      continue;
    }
    assert.deepEqual(list.map((z) => z.name), ['the Dragon Head gate', 'Wat Mangkon', 'the Dragon Tail gate', 'Wat Traimit']);
    for (const z of list) assert.ok(z.s1 - z.s0 >= 50 && z.s1 - z.s0 < 200, `${z.name}: ${Math.round(z.s1 - z.s0)} m`);
  }
});

test('nothing to pick up stands on one, and there is still plenty round the lap', () => {
  const track = new Track(TRACKS.find((l) => l.id === 'yaowarat'));
  const all = [...stations(track).map((s) => s.s), ...spotsFor(track).map(([s]) => s), ...repairSpots(track).map(([s]) => s)];
  for (const s of all) assert.equal(calmAt(track, s, 14, 14), null, `at ${Math.round(s)} m`);
  assert.ok(stations(track).length >= 6, `${stations(track).length} stations`);
  assert.ok(repairSpots(track).length >= 2, `${repairSpots(track).length} repair kits`);
});

test('before and after: a stretch reached for from outside', () => {
  const track = new Track(TRACKS.find((l) => l.id === 'yaowarat'));
  const [z] = calmStretches(track);
  assert.equal(calmAt(track, z.s0 - 10), null);
  assert.equal(calmAt(track, z.s0 - 10, 25), z);
  assert.equal(calmAt(track, z.s1 + 10), null);
  assert.equal(calmAt(track, z.s1 + 10, 0, 15), z);
  assert.equal(calmAt(track, undefined), null);
  assert.equal(calmAt(null, 5), null);
});
