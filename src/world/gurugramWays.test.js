import '../../tests/no-glob.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { geoFrame } from '../track/route.js';
import { setCross } from '../track/roadMesh.js';
import { ROADS, SIGNS, BIG } from './gurugramPlan.js';
import { GUIDES, STACKS } from './gurugramSheet.js';
import { setOutRoad, meets } from './gurugramWays.js';
import { signalSpots } from './realSignals.js';

const { findJunctions } = await import('./junctions.js');
const { TrackGrid } = await import('./streets.js');

// Gurugram's direction boards (the user, 28 Dec: "are they really in real life? and are there actual
// paths too as the board is showing"): a board's arrow off the lap means a road there, and that road
// leaves through an opening in the lap's kerb, not over its footpath.

/** A lap with its flyovers, its divided stretches and the openings in its kerbs. */
function lap(id) {
  const track = new Track(TRACKS.find((l) => l.id === id)), L = track.layout;
  setCross(track.halfWidth);
  for (const k of ['elevated', 'sunk', 'divided', 'mouth']) track[k] = new Uint8Array(track.N);
  for (let i = 0; i < track.N; i++) track.elevated[i] = track.y[i] > 0.25 ? 1 : 0;
  for (const { from, to } of L.dividedRoads) for (let i = 0; i < track.N; i++) if (!track.elevated[i] && track.inRange(i * track.ds, track.cpS[from[0]] + from[1], track.cpS[to[0]] + to[1])) track.divided[i] = 1;
  const raw = JSON.parse(readFileSync(new URL(`../track/geo/${id}.json`, import.meta.url), 'utf8')), f = geoFrame(L.geo);
  const roads = raw.roads.map((r) => {
    const pts = [];
    let x = 0, z = 0;
    for (let k = 3; k + 1 < r.length; k += 2) pts.push(...f.toGame((x += r[k]), (z += r[k + 1])));
    return { cls: r[0], bridge: !!(r[1] & 1), tunnel: !!(r[1] & 2), name: null, pts };
  });
  track.geo = { roads };
  findJunctions(track);
  const grid = new TrackGrid(track);
  const signals = raw.signals.map(([x, z]) => f.toGame(x / (raw.unit || 1), z / (raw.unit || 1)));
  return { track, grid, roads: ROADS[id].map((spec) => setOutRoad(spec, track, grid)), signals };
}
const LAPS = ['cyber', 'nh48', 'mahipalpur'];

test('every road that leaves a Gurugram lap leaves it through an opening in its kerb', () => {
  for (const id of LAPS) {
    const { track, grid, roads } = lap(id);
    for (const R of roads) {
      const m = meets(R, track, grid);
      // (the highway's other carriageway only runs beside the lap, up on its own deck)
      if (R.spec.lift) {
        assert.equal(m, null, `${id}: ${R.spec.name} stays clear of the lap`);
        continue;
      }
      assert.ok(m, `${id}: ${R.spec.name} reaches the lap`);
      // (nearly all of its width in one: a corner of it may run in under the lap's footpath)
      const s = (m.s0 + m.s1) / 2, half = (m.s1 - m.s0) / 2;
      const open = Math.max(...track.junctions.filter((q) => q.side === m.side).map((q) => {
        const d = track.deltaS(q.s, s);
        return (Math.min(d + half, q.span) - Math.max(d - half, -q.span)) / (2 * half);
      }));
      assert.ok(open > 0.88, `${id}: ${R.spec.name} at ${Math.round(s)} m: ${Math.round(open * 100)}% of it opens onto the lap`);
    }
  }
});

test('every direction board exists, and an arrow off the lap has a road there', () => {
  for (const id of LAPS) {
    const { track, grid, roads } = lap(id), L = track.layout, all = { ...GUIDES, ...STACKS }, f = {};
    const ways = roads.map((R) => meets(R, track, grid)).filter(Boolean).map((m) => ({ s: (m.s0 + m.s1) / 2, side: m.side }));
    const up = [
      ...L.decor.gantries.flatMap((g) => g.boards.map((key) => [track.cpS[g.cp] + g.off, key])),
      ...SIGNS[id].map(([s, , , key]) => [s, key]),
      ...BIG[id].filter(([, , how]) => how?.sign).map(([, s, how]) => [s, how.sign]),
    ];
    for (const key of BIG[id].map(([, , how]) => how?.back).filter(Boolean)) assert.ok(all[key], `${id}: ${key}`);
    for (const g of roads.flatMap((R) => R.spec.gates || [])) for (const key of g[2]) assert.ok(all[key], `${id}: ${key}`);
    assert.ok(up.length >= 4, `${id}: ${up.length} boards`);
    // how far the lap itself has turned to the right, at the most, over the next so many metres
    const turned = (s, far) => {
      let sum = 0, most = 0, last = null;
      for (let d = 0; d <= far; d += 4) {
        track.frameAt(track.wrapS(s + d), f);
        const a = Math.atan2(f.tz, f.tx);
        if (last !== null) sum += Math.atan2(Math.sin(a - last), Math.cos(a - last));
        last = a;
        most = Math.max(most, sum);
      }
      return (most * 180) / Math.PI;
    };
    for (const [s, key] of up) {
      assert.ok(all[key], `${id}: no board ${key}`);
      const spec = all[key][all[key].length - 1];
      for (const [, name, dir] of spec.to) {
        if (dir === 'left' || dir === 'upleft') {
          const w = ways.find((q) => q.side < 0 && track.deltaS(s, q.s) > -30 && track.deltaS(s, q.s) < 190);
          assert.ok(w, `${id}: ${key} points left to ${name}, where no road leaves`);
        } else if (dir === 'turnr') assert.ok(turned(s, 330) > 45, `${id}: ${key} points right to ${name}, the lap goes straight on`);
        else if (dir === 'uturn') assert.ok(turned(s, 460) > 140, `${id}: ${key} turns back for ${name}, the lap does not`);
        else assert.equal(dir, 'up', `${id}: ${key}`);
      }
    }
  }
});

test('the lights where the lap turns off for Cyber City stand before the turn', () => {
  const { track, signals } = lap('cyber');
  const j = track.junctions.find((q) => q.named), spots = signalSpots(track, signals, track.layout.geo.scale);
  const sp = spots.find((q) => Math.abs(track.deltaS(q.s, j.s)) < 40);
  assert.ok(sp, 'they are there');
  const before = track.deltaS(sp.s, j.s) - j.span;
  assert.ok(before > 0.5 && before < 6, `${before.toFixed(1)} m before the opening`);
  assert.equal(sp.side, 1);
});
