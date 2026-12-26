import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Track } from '../track/Track.js';
import { TRACKS, CITY_TRACKS } from '../track/layouts/index.js';
import { geoFrame } from '../track/route.js';
import { signalSpots } from './realSignals.js';

const nodesOf = (L) => {
  const f = geoFrame(L.geo);
  const { signals, unit = 1 } = JSON.parse(readFileSync(new URL(`../track/geo/${L.id}.json`, import.meta.url)));
  return signals.map(([x, z]) => f.toGame(x / unit, z / unit)); // (Yaowarat's file counts in tenths of a metre)
};

test('every signal stands where the real map has one, and nowhere else', () => {
  // (a mountain road has no traffic lights: the Atal Tunnel's signals are the portals' own)
  for (const L of CITY_TRACKS.filter((t) => t.road !== 'mountain')) {
    const tr = new Track(L);
    const nodes = nodesOf(L);
    const pj = { index: 0, s: 0, d: 0, y: 0 };
    const real = [];
    for (const [x, z] of nodes) {
      tr.project(x, z, -1, pj);
      if (Math.abs(pj.d) / L.geo.scale <= 50) real.push(pj.s);
    }
    const spots = signalSpots(tr, nodes, L.geo.scale);
    assert.ok(spots.length >= 1, `${L.id}: has a signal`);
    for (const sp of spots) {
      const off = Math.min(...real.map((s) => Math.abs(tr.deltaS(s, sp.s))));
      assert.ok(off < 50, `${L.id}: signal at ${Math.round(sp.s)} is ${Math.round(off)} m from any on the map`);
    }
    // … and no real one on the road is left out (the grid aside)
    for (const s of real) {
      const off = Math.min(...spots.map((sp) => Math.abs(tr.deltaS(s, sp.s))));
      const onGrid = s > tr.length - 40 || s < 30;
      assert.ok(off < 70 || onGrid, `${L.id}: the map's signal at ${Math.round(s)} is missing`);
    }
  }
});

test('one signal to a junction, in lap order, none on the grid', () => {
  for (const L of CITY_TRACKS) {
    const tr = new Track(L);
    const spots = signalSpots(tr, nodesOf(L), L.geo.scale);
    spots.forEach((sp, k) => {
      if (k) assert.ok(sp.s - spots[k - 1].s >= 45, `${L.id}: two signals within a junction`);
      const line = tr.wrapS(sp.s - 4.6);
      assert.ok(line <= tr.length - 46 && line >= 45, `${L.id}: stop line at ${Math.round(line)} on the grid`);
    });
  }
});

/** Somewhere on the lap with level road for the next 60 m. */
const levelAt = (tr) => {
  for (let s = 100; s < tr.length - 200; s += 10) {
    let ok = true;
    for (let a = 0; a <= 60; a += 2) if (tr.sunk[tr.indexAt(s + a)] || Math.abs(tr.y[tr.indexAt(s + a)]) > 0.2) ok = false;
    if (ok) return s;
  }
  throw new Error('no level road');
};

test('nodes on one junction merge, a signal off this road does not count', () => {
  const L = TRACKS[0];
  const tr = new Track(L);
  const s0 = levelAt(tr);
  const at = (s, d) => {
    const f = tr.frameAt(s, {});
    return [f.x + f.rx * d, f.z + f.rz * d];
  };
  const far = 60 * L.geo.scale; // (60 real metres out: another street's)
  const spots = signalSpots(tr, [at(s0, 0), at(s0 + 20, 3), at(s0 + 35, -2), at(s0 + 300, far + 1)], L.geo.scale);
  assert.equal(spots.length, 1);
  assert.equal(spots[0].nodes, 3);
  assert.ok(spots[0].s > s0 && spots[0].s < s0 + 20, 'at the first of them, as the race comes up to it');
});

test('a signal over a flyover or in an underpass is not the race road\'s', () => {
  const L = TRACKS[0];
  const tr = new Track(L);
  tr.elevated = new Uint8Array(tr.N);
  const s0 = levelAt(tr);
  const f = tr.frameAt(s0, {});
  assert.equal(signalSpots(tr, [[f.x, f.z]], L.geo.scale).length, 1, 'at street level it counts');
  tr.elevated[tr.indexAt(s0)] = 1;
  assert.equal(signalSpots(tr, [[f.x, f.z]], L.geo.scale).length, 0);
  tr.elevated[tr.indexAt(s0)] = 0;
  tr.sunk[tr.indexAt(s0)] = 1;
  assert.equal(signalSpots(tr, [[f.x, f.z]], L.geo.scale).length, 0);
});
