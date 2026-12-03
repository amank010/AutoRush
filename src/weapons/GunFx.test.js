import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// (the flash and streak atlas is painted on a canvas: just enough of one)
const ctx = new Proxy({}, { get: (t, k) => (k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : String(k).startsWith('create') ? () => ({ addColorStop() {} }) : () => {}) });
globalThis.document ??= {};
globalThis.document.createElement ??= () => ({ width: 0, height: 0, getContext: () => ctx });
const { GunFx } = await import('./GunFx.js');

const camera = () => {
  const c = new THREE.PerspectiveCamera();
  c.position.set(6, 2, 10);
  c.lookAt(0, 1, 16);
  c.updateMatrixWorld();
  return c;
};

/** Steps of dt until the tracer is gone: how many, and when it arrived. */
function fly(fx, dt, opts = {}) {
  const cam = camera();
  let arrived = -1;
  fx.tracer(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 33), {
    ...opts,
    onArrive: () => {
      arrived = n;
      return opts.on ?? 0;
    },
  });
  let n = 0;
  while (fx.tracers.length && n < 10000) {
    fx.update(dt, cam);
    n++;
  }
  return { steps: n, arrived };
}

test('a round arrives once, and one that goes clean through flies on past what it hit', () => {
  const plain = fly(new GunFx(new THREE.Scene()), 1 / 600);
  const through = fly(new GunFx(new THREE.Scene()), 1 / 600, { on: 4 });
  assert.equal(plain.arrived, through.arrived, 'the hit lands as it gets there, either way');
  // (330 m/s: 4 m more is about 12 ms, 7 steps)
  assert.ok(through.steps - plain.steps >= 6 && through.steps - plain.steps <= 8, `${through.steps - plain.steps} steps longer`);
});

test('a round that has landed never lands again (a full list, a clear)', () => {
  const fx = new GunFx(new THREE.Scene());
  const cam = camera();
  let hits = 0;
  fx.tracer(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 5), { onArrive: () => (hits++, 6) });
  for (let i = 0; i < 3; i++) fx.update(1 / 120, cam);
  assert.equal(hits, 1);
  assert.equal(fx.tracers.length, 1, 'still flying on through');
  fx.clear();
  assert.equal(hits, 1);
});

test('in slow motion a round is a bullet: nose first along its line, a long thin trail behind it, no glowing ball', () => {
  const fx = new GunFx(new THREE.Scene());
  const cam = camera();
  fx.tracer(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 33));
  fx.update(1 / 60, cam);
  const quads = fx.n;
  const long = fx.len;
  assert.equal(fx.slugs.count, 0, 'at full speed, a streak');
  fx.setTimeScale(0.05);
  fx.update(0.05 / 60, cam);
  assert.equal(fx.slugs.count, 1, 'the bullet');
  const m = new THREE.Matrix4();
  fx.slugs.getMatrixAt(0, m);
  const base = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const size = new THREE.Vector3();
  m.decompose(base, turn, size);
  const way = new THREE.Vector3(0, 1, 0).applyQuaternion(turn);
  assert.ok(way.z > 0.999, 'pointing the way it flies');
  const nose = base.clone().addScaledVector(way, 0.16 * size.y);
  const round = 330 * (1.05 / 60);
  assert.ok(Math.abs(nose.z - round) < 1e-3 && Math.abs(nose.y - 1) < 1e-6, `its nose where the round is (${nose.z.toFixed(3)} m, ${round.toFixed(3)} m)`);
  assert.ok(fx.len >= 2, `its trail ${fx.len} m long`);
  assert.equal(fx.n, quads + 1, 'the trail and the tracer at its base');
  const P = fx.pos;
  const o = (fx.n - 1) * 12;
  const across = Math.hypot(P[o + 6] - P[o], P[o + 7] - P[o + 1], P[o + 8] - P[o + 2]);
  assert.ok(across < 0.2, `the tracer's glow is small (${across.toFixed(2)} m across), not a ball`);
  fx.setTimeScale(1);
  fx.update(1 / 60, cam);
  assert.equal(fx.len, long);
  assert.equal(fx.n, quads);
  assert.equal(fx.slugs.count, 0, 'a streak again');
});

test('a bullet that has gone into what it hit is no longer drawn; one going clean through flies on', () => {
  const fx = new GunFx(new THREE.Scene());
  const cam = camera();
  fx.setTimeScale(0.05);
  fx.tracer(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 3));
  fx.tracer(new THREE.Vector3(1, 1, 0), new THREE.Vector3(1, 1, 3), { onArrive: () => 4 });
  for (let i = 0; i < 12; i++) fx.update(1 / 600, cam); // (20 ms: 6.6 m, past both marks)
  assert.equal(fx.slugs.count, 1, 'only the one going through');
});

test("a hit's flash pops out on the metal and is gone in a tenth of a second, in the same one batch", () => {
  const fx = new GunFx(new THREE.Scene());
  const cam = camera();
  fx.impact(new THREE.Vector3(0, 1, 20), 1.4);
  fx.impact(new THREE.Vector3(1, 1, 22), 1.4, true); // (off a police unit's armour)
  fx.update(0.01, cam);
  assert.equal(fx.n, 4, 'two quads a hit: the starburst over its glow');
  assert.equal(fx.geo.drawRange.count, 4 * 6);
  for (let i = 0; i < 12; i++) fx.update(0.01, cam);
  assert.equal(fx.impacts.length, 0, 'gone');
  assert.equal(fx.n, 0);
  // never more than a couple of dozen at once, however hard the shooting
  for (let i = 0; i < 100; i++) fx.impact(new THREE.Vector3(0, 1, 20));
  assert.ok(fx.impacts.length <= 24);
  fx.clear();
  assert.equal(fx.impacts.length, 0);
});

test("the player's own muzzle flash is drawn over everything (the cab hid it from the chase camera), everyone else's in the scene", () => {
  const fx = new GunFx(new THREE.Scene());
  const cam = camera();
  fx.flash(new THREE.Vector3(0, 1.2, 15), new THREE.Vector3(0, 0, 1), 0.8, true);
  fx.update(0.01, cam);
  assert.equal(fx.overN, 3, 'its glow, the starburst and the tongue of flame, over the top');
  assert.equal(fx.n, 0);
  assert.equal(fx.over.mesh.material.depthTest, false);
  assert.equal(fx.main.mesh.material.depthTest, true);
  fx.flash(new THREE.Vector3(0, 1.2, 25), new THREE.Vector3(0, 0, 1), 0.8);
  fx.update(0.01, cam);
  assert.equal(fx.n, 2, "a rival's: in the scene, behind whatever is in front of it");
  fx.clear();
  assert.deepEqual([fx.n, fx.overN], [0, 0]);
});
