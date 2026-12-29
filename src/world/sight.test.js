import '../../tests/no-glob.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
const { Sight, STEP, arithmetic, count } = await import('./sight.js');
const { pack } = await import('./sightBake.js');

const box = (name, x, z, size = 4) => {
  const o = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshBasicMaterial());
  o.name = name;
  return { o, c: new THREE.Vector3(x, 2, z), r: size, see: null };
};
/** What a bake finds of these pieces, written to a file and read back. */
const kept = (cells, pieces, road) => new Sight(pack(cells, pieces.map(([s, hides, see]) => ({ o: s.o, s, hides, see: Uint8Array.from(see) })), road.map((r) => Uint8Array.from(r))).buffer);

test('a sight file reads back as it was written: every piece, every cell, every stretch of the road', () => {
  const a = box('wall', 12.4, -300.6), b = box('shop', -4000, 77), dull = box('field', 0, 0);
  const road = [[1, 1, 0, 1], [1, 1, 1, 0], [0, 1, 1, 1], [0, 0, 0, 0]];
  const s = kept(4, [[a, true, [0, 1, 1, 0]], [b, false, [1, 0, 0, 1]], [dull, false, [1, 1, 1, 1]]], road);
  assert.equal(s.cells, 4);
  assert.deepEqual(s.pieces.map((p) => [p.name, p.hides, [...p.see]]), [['wall', true, [0, 1, 1, 0]], ['shop', false, [1, 0, 0, 1]]], 'one that shows from everywhere and hides nothing is left out');
  assert.deepEqual(s.pieces.map((p) => [p.v, p.i]), [count(a.o), count(b.o)]);
  assert.deepEqual([s.pieces[0].x, s.pieces[0].z, s.pieces[1].x], [12, -301, -4000]);
  assert.deepEqual(s.road.map((r) => [...r]), road);
});

test('a city that has changed since is drawn whole; a piece the file has not got is always drawn', () => {
  const a = box('wall', 10, 20), b = box('shop', 60, 20), all = [[1, 1], [1, 1]];
  const file = () => kept(2, [[a, true, [0, 1]], [b, false, [1, 0]]], all);
  const wall = box('wall', 10.6, 20), shop = box('shop', 60, 20), extra = box('stall', 5, 5);
  assert.equal(file().attach([wall, shop, extra]), true);
  assert.deepEqual([[...wall.see], [...shop.see], extra.see], [[0, 1], [1, 0], null]);
  // what hid others is gone, moved or built otherwise: the file says nothing of anything
  for (const now of [[box('shop', 60, 20)], [box('wall', 14, 20), box('shop', 60, 20)]]) {
    assert.equal(file().attach(now), false);
    assert.ok(now.every((s) => s.see === null));
  }
  const finer = box('wall', 10, 20);
  finer.o.geometry = new THREE.BoxGeometry(4, 4, 4, 2);
  assert.equal(file().attach([finer, box('shop', 60, 20)]), false);
  // (but Safari's sines draw other curtains: of a file made with another arithmetic, by name and place)
  const tower = (n) => { const s = box('tower', 10, 20); s.o.geometry = new THREE.BoxGeometry(4, 4, 4, n); return s; };
  const other = () => Object.assign(kept(2, [[tower(300), true, [0, 1]]], all), { sums: arithmetic() + 1 });
  const same = kept(2, [[tower(300), true, [0, 1]]], all), near = other();
  assert.equal(same.sums, arithmetic());
  assert.deepEqual([same.attach([tower(300)]), same.unlike], [true, 0]);
  assert.equal(same.attach([tower(302)]), false);
  assert.deepEqual([near.attach([tower(340)]), near.unlike], [true, 1]);
  assert.equal(other().attach([tower(900)]), false, 'another thing altogether');
  assert.equal(other().attach([Object.assign(tower(300), { c: new THREE.Vector3(10, 7, 20) })]), false, 'or elsewhere');
  // (a shop that hides nothing may go)
  assert.equal(file().attach([box('wall', 10, 20)]), true);
});

test('the camera\'s place on the lap is found wherever it jumps to, and nowhere but over the road', () => {
  const t = new Track(TRACKS.find((l) => l.id === 'sansad')), cells = Math.round((t.N * t.ds) / STEP);
  t.wallL = new Float32Array(t.N).fill(9);
  t.wallR = new Float32Array(t.N).fill(9);
  const s = kept(cells, [], Array.from({ length: cells }, () => new Uint8Array(cells).fill(1)));
  const at = (m, d = 0, h = 2.5) => {
    const f = t.frameAt(m, {});
    return { x: f.x + f.rx * d, y: f.y + h, z: f.z + f.rz * d };
  };
  const wide = t.length / cells, want = (m) => Math.floor((((m % t.length) + t.length) % t.length) / wide);
  // (round the lap as raced, then from end to end and back: a cut scene, a photo, a player put back on the road)
  const stops = Array.from({ length: 240 }, (_, k) => (k * t.length) / 240 + 3);
  for (const m of [...stops, ...stops.map((_, k) => stops[(k * 97) % 240])]) {
    const c = s.cell(t, at(m, 4)), off = Math.min((c - want(m) + cells) % cells, (want(m) - c + cells) % cells);
    assert.ok(c >= 0 && off <= 1, `at ${m.toFixed(0)} m: cell ${c} for ${want(m)}`);
  }
  assert.equal(s.cell(t, at(500, 0, 9)), -1, 'high over the road');
  assert.equal(s.cell(t, at(500, 0, 0.1)), -1, 'in the ground');
  assert.equal(s.cell(t, at(500, 40)), -1, 'a street away');
  assert.ok(s.cell(t, at(500)) >= 0, 'and back on it');
  assert.equal(s.sees(-1, 100, t.length), true, 'nothing known of it: the road is drawn');
});

test('every track that is always there has its three files, and they are of its length', () => {
  const dir = new URL('./sight/', import.meta.url), have = new Set(readdirSync(dir));
  for (const layout of TRACKS.filter((l) => !l.event)) {
    const t = new Track(layout);
    for (const q of ['lite', 'high', 'full']) {
      const name = `${layout.id}-${q}.bin`;
      assert.ok(have.has(name), `${name}: npm run sight ${layout.id}`);
      const b = readFileSync(new URL(name, dir)), s = new Sight(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
      assert.equal(s.cells, Math.round((t.N * t.ds) / STEP), `${name}: the lap is another length since (npm run sight ${layout.id})`);
      assert.ok(s.pieces.some((p) => p.hides) && s.pieces.every((p) => p.name !== undefined && p.see.length === s.cells), name);
      assert.ok(b.length < 100_000, `${name}: ${b.length} bytes`);
    }
  }
});
