import test from 'node:test';
import assert from 'node:assert/strict';
import { Track } from './Track.js';
import { TRACKS } from './layouts/index.js';

// The start line's places (Game._gridSpot): two abreast, 7.5 m a row. A friends' room is up to
// twelve since 22 Dec 2026, so the sixth row, 48 m back, has to be on every track's road.
const spot = (tr, k) => ({ s: tr.length - 8 - Math.floor(k / 2) * 7.5 - (k % 2) * 2.5, d: (k % 2 ? 1 : -1) * 2.7 });

test('twelve autos fit on every track’s start line: on the road, apart, facing the line', () => {
  for (const layout of TRACKS) {
    if (layout.event === 'doomsday') continue; // (Dr. D's worlds: single player)
    const tr = new Track(layout);
    const at = [];
    const line = tr.frameAt(tr.length - 1, {});
    for (let k = 0; k < 12; k++) {
      const { s, d } = spot(tr, k);
      const fr = tr.frameAt(s, {});
      const i = tr.indexAt(s);
      const hw = tr.hws ? tr.hws[i] : tr.halfWidth;
      const where = `${layout.id} place ${k + 1}`;
      // (Indiranagar's 80 Feet Road is a narrow one: an auto's own half width, 0.7, to its kerb)
      assert.ok(Math.abs(d) + 0.7 <= hw + 0.05, `${where}: on the road (${hw.toFixed(2)} m)`);
      if (tr.sprint) assert.ok(!tr.isClosed(-(tr.length - s)), `${where}: inside a sprint's own road`);
      // (the Atal Tunnel's line is 40 m past a hairpin: its last two rows start on the way round it)
      assert.ok(fr.tx * line.tx + fr.tz * line.tz > (layout.id === 'atal' ? -0.25 : 0.8), `${where}: turned no more than a gentle bend from the line`);
      const p = { x: fr.x + fr.rx * d, z: fr.z + fr.rz * d };
      for (const o of at) assert.ok(Math.hypot(o.x - p.x, o.z - p.z) > 4.2, `${where}: clear of the others`);
      at.push(p);
    }
  }
});
