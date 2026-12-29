import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { geoFrame } from '../track/route.js';
import { Occupancy, obbOverlap } from './occupancy.js';
import { freeRing, setOut } from './gurugramGround.js';

// Mahipalpur's shortcut (the user, 27 Dec: "the shortcut path got some buildings in between"): the
// city is built before the lane is laid, so whatever sets a building down has to be told of it.

/** The map's streets round a track (track/geoData.js decodes them in the browser). */
function streets(layout) {
  const raw = JSON.parse(readFileSync(new URL(`../track/geo/${layout.id}.json`, import.meta.url), 'utf8')), f = geoFrame(layout.geo);
  return raw.roads.map((r) => {
    const pts = [];
    let x = 0, z = 0;
    for (let k = 3; k + 1 < r.length; k += 2) pts.push(...f.toGame((x += r[k]), (z += r[k + 1])));
    return { cls: r[0], bridge: !!(r[1] & 1), tunnel: !!(r[1] & 2), pts };
  });
}

function lane() {
  const track = new Track(TRACKS.find((l) => l.id === 'mahipalpur'));
  for (const k of ['elevated', 'sunk', 'divided', 'mouth']) track[k] ||= new Uint8Array(track.N);
  const occ = new Occupancy();
  occ.markTrackBand(track, 0, track.length, -track.halfWidth - 4.5, track.halfWidth + 4.5);
  return { track, sc: track.shortcuts[0], ctx: { track, geo: { roads: streets(track.layout) }, world: { track, occ } } };
}

test('no building of the city may be set down across a shortcut, or on its paving', () => {
  const { ctx, sc } = lane();
  const square = (x, z, r) => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
  let asked = 0;
  for (let k = Math.ceil((sc.uIn + 8) / sc.ds); k < (sc.uOut - 8) / sc.ds; k += 9) for (const d of [0, sc.halfWidth, -sc.halfWidth - sc.verge + 0.3]) {
    const x = sc.x[k] - sc.tz[k] * d, z = sc.z[k] + sc.tx[k] * d;
    if (ctx.world.occ.get(x, z)) continue; // (the race road's own ground)
    assert.equal(freeRing(ctx, square(x, z, 5), 0), false, `a house ${d} m out from the lane's middle, ${Math.round(k * sc.ds)} m along it`);
    asked++;
  }
  assert.ok(asked > 60, `${asked} places asked about`);
  const [x, z] = [sc.x[200] - sc.tz[200] * 26, sc.z[200] + sc.tx[200] * 26];
  assert.equal(freeRing(ctx, square(x, z, 4), 0), true, 'well back from it there is room');
});

test('the lane’s own houses, gates and yard walls stand behind the line an auto can come up to', () => {
  const { ctx, sc, track } = lane();
  const { lots, gates, walls, line, out } = setOut(ctx, sc, (road) => [11, 9, 8, 6.5, 4.6][road.cls]);
  assert.equal(out, sc.halfWidth + sc.verge, 'their fronts are the edge of what can be driven on');
  assert.ok(lots.length > 40, `${lots.length} houses`);
  for (const q of lots) {
    for (let u = -q.w / 2; u <= q.w / 2; u += 0.4) for (let o = 0.05; o <= q.d; o += 0.4) {
      const x = q.x + q.nz * u - q.nx * o, z = q.z - q.nx * u - q.nz * o;
      assert.equal(sc.covers(x, z, -0.04), false, `a house at ${q.x.toFixed()},${q.z.toFixed()} stands in the lane`);
      assert.ok(Math.abs(track.project(x, z, -1, {}).d) > track.halfWidth + 1.5, 'or on the race road');
    }
  }
  for (let a = 0; a < lots.length; a++) for (let b = a + 1; b < lots.length; b++) {
    const p = lots[a], q = lots[b];
    if (Math.hypot(p.cx - q.cx, p.cz - q.cz) > 16) continue;
    assert.equal(obbOverlap(p.cx, p.cz, p.w - 0.1, p.d - 0.1, p.ry, q.cx, q.cz, q.w - 0.1, q.d - 0.1, q.ry), false, 'two houses in one place');
  }
  assert.ok(gates.length >= 2 && walls.length > 0);
  for (const side of [-1, 1]) for (const p of line[side]) assert.ok(Math.abs(sc.project(p.x, p.z, {}, p.k).d) > out - 0.05);
});
