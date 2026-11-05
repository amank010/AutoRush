import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { buildCorridor } from '../world/corridor.js';
import { Solids } from '../world/solids.js';
import { Wreckage } from './Wreckage.js';

test('a knocked-down lamp post falls, lies on the ground, then sinks away and is cleaned up', () => {
  const tr = new Track(TRACKS.find((l) => l.id === 'nh48'));
  for (const k of ['elevated', 'sunk', 'divided', 'mouth']) tr[k] = new Uint8Array(tr.N);
  tr.divided.fill(1); // (a lamp on the median of a two-way road, in reach)
  tr.exD.fill(0);
  buildCorridor(tr);
  const solids = new Solids(tr);
  const cb = new ChunkedBuilder(200);
  const fr = tr.frameAt(300);
  const d = tr.halfWidth + 2;
  const x = fr.x + fr.rx * d;
  const z = fr.z + fr.rz * d;
  solids.beginCapture();
  solids.begin({ kind: 'lamp', mat: 'metal', strength: 6.5, mass: 0.3, x, y: 0.22, z, ry: fr.heading, colors: [] });
  cb.get(x, z, 'plain').box(x, 4.72, z, 0.26, 9, 0.26, fr.heading);
  const br = solids.end();
  solids.endCapture();
  cb.build(new THREE.Group(), { plain: new THREE.MeshBasicMaterial() });
  solids._break(br, { vx: fr.tx * 20, vz: fr.tz * 20 }, 20);

  const scene = new THREE.Scene();
  const wreck = new Wreckage(scene, { lite: true });
  const it = wreck.spawn(br, fr.tx * 20, fr.tz * 20, 20, tr);
  assert.ok(it && scene.children.includes(it.group));
  assert.ok(Math.abs(it.pos.y - (0.22 + 4.5)) < 0.1, 'it starts standing where the post stood');
  // (it tumbles differently every time: down within 5 s in 400 falls out of 400)
  for (let t = 0; t < 6 && !it.rest; t += 1 / 60) wreck.update(1 / 60, tr, []);
  assert.equal(it.rest, true, 'down and still');
  const up = 1 - 2 * (it.q.x * it.q.x + it.q.z * it.q.z); // its long axis against the vertical
  assert.ok(Math.abs(up) < 0.25, 'lying flat: ' + up);
  assert.ok(it.pos.y > 0 && it.pos.y < 0.6, 'on the ground, not in it: ' + it.pos.y);
  assert.ok(wreck.drain().some((e) => e.mat === 'metal' && e.imp > 2), 'it clanged down');
  // a while later it sinks away
  for (let t = 0; t < wreck.life + 1; t += 1 / 30) wreck.update(1 / 30, tr, []);
  assert.equal(wreck.items.length, 0);
  assert.ok(!scene.children.includes(it.group));
});

test('phones keep at most 10 pieces about, desktops 24', () => {
  const scene = new THREE.Scene();
  const wreck = new Wreckage(scene, { lite: true });
  assert.equal(wreck.max, 10);
  assert.equal(new Wreckage(scene).max, 24);
});
