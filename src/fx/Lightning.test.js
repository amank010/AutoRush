import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { growBolt, envelope, pickGap, Lightning, MIN_RATE } from './Lightning.js';
import { mulberry32 } from '../world/textures.js';

const camera = () => {
  const c = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 2000);
  c.position.set(0, 2, 0);
  c.lookAt(0, 2, 10);
  c.updateMatrixWorld();
  return c;
};

test('a bolt comes down out of the cloud to the ground, the leader reaching it on time, forks off it', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const H = 850;
    const lead = 0.25;
    const { nodes, paths, main } = growBolt(mulberry32(seed), { kind: 'cg', H, lead, u0: 120 });
    assert.ok(nodes.length < 1800, `seed ${seed}: ${nodes.length} points`);
    const top = nodes[main[0]], bottom = nodes[main[1] - 1];
    assert.equal(top.v, H);
    assert.ok(bottom.v <= 1, `seed ${seed}: ends ${bottom.v.toFixed(1)} m up`);
    assert.ok(Math.abs(bottom.arr - lead) < 1e-9, `seed ${seed}: touches down at ${bottom.arr}`);
    assert.ok(paths.length > 1, `seed ${seed}: no forks`);
    for (const [a, b] of paths) {
      for (let i = a + 1; i < b; i++) assert.ok(nodes[i].arr >= nodes[i - 1].arr, `seed ${seed}: the leader went back in time`);
      for (let i = a; i < b; i++) assert.ok(Number.isFinite(nodes[i].u + nodes[i].v + nodes[i].z + nodes[i].arr + nodes[i].rise));
    }
    // (only the main channel counts as one: the restrikes light it alone)
    assert.equal(nodes.filter((n) => n.main).length, main[1] - main[0]);
    // the stroke's light runs up from the ground: lower points light first
    assert.ok(bottom.rise < top.rise);
  }
});

test('a crawler runs along under the cloud and never comes down', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const H = 400;
    const { nodes, main } = growBolt(mulberry32(seed), { kind: 'crawler', H, lead: 0.2 });
    for (let i = main[0]; i < main[1]; i++) assert.ok(nodes[i].v > H * 0.5, `seed ${seed}: ${nodes[i].v.toFixed(0)} m up`);
    const span = Math.abs(nodes[main[1] - 1].u - nodes[main[0]].u);
    assert.ok(span > H * 0.6, `seed ${seed}: ran only ${span.toFixed(0)} m`);
  }
});

test('its light: a faint leader, the stroke and every restrike a flash, dark again at its end', () => {
  const s = { kind: 'cg', lead: 0.25, strokes: [0, 0.07, 0.15], peaks: [1, 0.8, 0.7], strength: 1, end: 0.25 + 0.15 + 0.55 };
  const o = {};
  envelope(s, 0.1, o);
  assert.ok(o.leader > 0.3 && o.main === 0 && o.flash < 0.1, 'the leader');
  envelope(s, 0.25, o);
  const peak = o.flash;
  assert.ok(o.main > 1 && peak > 1, 'the stroke');
  envelope(s, 0.31, o);
  const dip = o.flash;
  envelope(s, 0.32, o);
  assert.ok(dip < peak * 0.5 && o.flash > dip * 1.3, 'a restrike flickers it back up');
  envelope(s, s.end, o);
  assert.equal(o.flash, 0);
  assert.equal(o.fade, 0);
});

test('a strike: thunder at the stroke, once; gone at its end', () => {
  const lt = new Lightning(null);
  lt.rnd = mulberry32(7);
  const cam = camera();
  let strokes = 0;
  let pan = null;
  lt.onStroke = (s, p) => {
    strokes++;
    pan = p;
  };
  lt.strike({ kind: 'cg', from: cam.position, dir: new THREE.Vector3(1, 0, 1), strength: 1 });
  let maxFlash = 0;
  for (let i = 0; i < 120; i++) {
    lt.update(1 / 60, 1 / 60, cam);
    maxFlash = Math.max(maxFlash, lt.flash);
  }
  assert.equal(strokes, 1);
  assert.ok(pan < 0, `off to the camera's left (+x looking down +z): pan ${pan}`);
  assert.ok(maxFlash > 0.8);
  assert.equal(lt.cur, null);
  assert.equal(lt.flash, 0);
  assert.equal(lt.mesh.visible, false);
});

test('a slow-motion shot\'s bolt waits on the wall clock, holds off the random ones, and runs no slower than MIN_RATE', () => {
  const lt = new Lightning(null);
  lt.rnd = mulberry32(3);
  const cam = camera();
  lt.cine({ at: new THREE.Vector3(0, 0, 5), look: new THREE.Vector3(0, 0, 1), wait: 1 });
  assert.ok(lt.held);
  assert.equal(lt.random(cam), false);
  // (the game all but stopped: 0.01 of the wall's time)
  for (let i = 0; i < 59; i++) lt.update(0.0001, 1 / 60, cam);
  assert.equal(lt.cur, null, 'not yet');
  lt.update(0.0001, 1 / 60, cam);
  lt.update(0.0001, 1 / 60, cam);
  assert.ok(lt.cur?.cine, 'its moment');
  const t0 = lt.cur.t;
  lt.update(0.0001, 0.1, cam);
  assert.ok(Math.abs(lt.cur.t - t0 - 0.1 * MIN_RATE) < 1e-9);
  // the leader takes its time growing: about a second of the wall's at the shot's pace
  const lead = lt.cur.lead / Math.max(MIN_RATE, 0.28);
  assert.ok(lead > 0.9 && lead < 1.4, `${lead.toFixed(2)} s`);
  // straight ahead of the camera: drawn, out where the sky is
  lt.update(0.0001, 0.05, cam);
  assert.ok(lt.mesh.visible);
  assert.ok(lt.cur.base.z > 1000 && Math.abs(lt.cur.base.x) < 200);
  assert.ok(lt.held);
  lt.stop();
  assert.ok(!lt.held && lt.flash === 0);
});

test('random lightning: now a bolt, now a crawler, now only the clouds, mostly where the camera can see', () => {
  const lt = new Lightning(null);
  lt.rnd = mulberry32(11);
  const cam = camera();
  const kinds = {};
  let ahead = 0;
  for (let i = 0; i < 200; i++) {
    lt.stop();
    lt.random(cam);
    const s = lt.cur;
    kinds[s.kind] = (kinds[s.kind] || 0) + 1;
    if (s.dir.z > 0.5) ahead++;
  }
  assert.ok(kinds.cg > 80 && kinds.crawler > 10 && kinds.sheet > 30, JSON.stringify(kinds));
  assert.ok(ahead > 120, `${ahead} of 200 ahead`);
});

/** A sky mask as PostFX.skyMask gives it (row 0 the bottom): open in the cells `open(i, j)` says. */
const skyMask = (w, h, open) => {
  const mask = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) mask[(j * w + i) * 4] = open(i, j) ? 255 : 0;
  return { mask, w, h };
};

test('a gap of sky between the towers: tall enough, wide enough, not out at the edge', () => {
  const r = mulberry32(5);
  const W = 64, Hc = 36;
  const pick = (open) => {
    const m = skyMask(W, Hc, open);
    return pickGap(m.mask, W, Hc, r);
  };
  assert.equal(pick(() => false), null, 'all towers');
  // (the race view in a street of towers: sky only in the top eighth, columns 40..47)
  const g = pick((i, j) => i >= 40 && i <= 47 && j >= Hc - 7);
  assert.ok(g, 'found');
  assert.ok(g.x > (40 / W) * 2 - 1 && g.x < (48 / W) * 2 - 1, `x ${g.x}`);
  assert.ok(Math.abs(g.top - 1) < 1e-9 && Math.abs(g.bot - (((Hc - 7) / Hc) * 2 - 1)) < 1e-9, `${g.top} ${g.bot}`);
  assert.equal(pick((i, j) => i >= 40 && i <= 41 && j >= Hc - 10), null, 'a slit two cells wide');
  assert.equal(pick((i, j) => i >= 30 && i <= 40 && j >= Hc - 3), null, 'a strip three cells tall');
  assert.equal(pick((i, j) => i <= 4 && j >= Hc - 12), null, 'out at the edge of the picture');
  // (two gaps: mostly the taller)
  let tall = 0;
  for (let k = 0; k < 200; k++) {
    const q = pick((i, j) => (i >= 20 && i <= 26 && j >= Hc - 7) || (i >= 36 && i <= 42 && j >= Hc - 14));
    if (q.x > 0) tall++;
  }
  assert.ok(tall > 130, `${tall} of 200 the taller`);
});

test('a random bolt aimed into the gap the last frame showed: it comes down there, out past the skyline', () => {
  const W = 64, Hc = 36;
  const cam = camera();
  cam.lookAt(0, 0, 10); // (a race camera: looking a little down the road)
  cam.updateMatrixWorld();
  const sky = { ...skyMask(W, Hc, (i, j) => i >= 44 && i <= 50 && j >= Hc - 7), cam: { position: cam.position.clone(), matrixWorld: cam.matrixWorld.clone(), projectionMatrixInverse: cam.projectionMatrixInverse.clone() } };
  const lt = new Lightning(null);
  lt.rnd = mulberry32(2);
  let bolts = 0, misses = 0;
  for (let k = 0; k < 60; k++) {
    lt.stop();
    if (!lt.random(cam, sky, false)) {
      misses++;
      continue;
    }
    const s = lt.cur;
    if (s.kind !== 'cg' || !s.aimed) continue; // (a few aren't: anywhere, as before)
    bolts++;
    // its channel just under the top of the frame, in the gap's column (the gap: x 0.38..0.59)
    const top = lt._world({ u: s.right.dot(new THREE.Vector3().subVectors(s.top, s.base)), v: s.top.y - s.base.y, z: 0 }, s, new THREE.Vector3());
    const a = new THREE.Vector3().copy(s.base).setY(s.base.y + 0.9 * (s.top.y - s.base.y)).project(cam);
    assert.ok(a.x > 0.3 && a.x < 0.68, `x ${a.x.toFixed(2)}`);
    assert.ok(a.y > 0.62 && a.y < 1.05, `y ${a.y.toFixed(2)} (the gap from 0.61 up)`);
    assert.ok(top.y > s.base.y && s.dist > 1000);
  }
  assert.ok(bolts > 20, `${bolts} bolts`);
  // (no gap anywhere: nothing struck, the caller tries again; told to strike anyway, it does)
  const shut = { ...skyMask(W, Hc, () => false), cam: sky.cam };
  lt.stop();
  let struck = 0;
  for (let k = 0; k < 40; k++) {
    lt.stop();
    if (lt.random(cam, shut, false) && lt.cur.kind !== 'sheet') struck++;
  }
  assert.ok(struck < 8, `${struck} struck with the sky shut`);
  lt.stop();
  for (let k = 0; k < 10 && !lt.cur; k++) lt.random(cam, shut, true);
  assert.ok(lt.cur);
});
