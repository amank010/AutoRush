import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Particles } from './Particles.js';

test('fire is laid over what is behind it, never added on: piled-up flames are no brighter than one (no white-out)', () => {
  const fx = new Particles(new THREE.Scene());
  fx.flame(new THREE.Vector3(0, 1, 0), 1);
  fx.fireball(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 1.2);
  assert.equal(fx.fire.count, 3 + 17, 'the flames and the fireball, all in the fire');
  assert.equal(fx.streaks.count, 24, 'its sparks fly as streaks');
  assert.equal(fx.glow.count, 0);
  const m = fx.fire.mat;
  assert.equal(m.blending, THREE.CustomBlending);
  assert.equal(m.blendSrc, THREE.OneFactor);
  assert.equal(m.blendDst, THREE.OneMinusSrcAlphaFactor, 'over, not added');
  assert.equal(m.depthWrite, false);
});

test('each flame is told how far through its life it is (it cools as it ages), and the fire flickers on game time', () => {
  const fx = new Particles(new THREE.Scene());
  fx.flame(new THREE.Vector3(0, 1, 0), 1);
  fx.update(0.1);
  const age = fx.fire.colAttr.array[2];
  const life = fx.fire.maxLife[0];
  assert.ok(Math.abs(age - 0.1 / life) < 1e-6, `${age} of its life`);
  assert.ok(fx.fire.colAttr.array[0] >= 0.85, 'how hot it started, kept');
  const t0 = fx.fire.mat.uniforms.time.value;
  fx.update(0.004); // (slow motion: a little game time)
  assert.ok(Math.abs(fx.fire.mat.uniforms.time.value - t0 - 0.004) < 1e-9);
});

test('a slow-motion shot exposes for the fire: flames and glows dimmed together', () => {
  const fx = new Particles(new THREE.Scene());
  fx.setGlow(0.8);
  assert.equal(fx.fire.mat.uniforms.glow.value, 0.8);
  assert.equal(fx.glow.mat.uniforms.light.value, 0.8);
  assert.equal(fx.streaks.mat.uniforms.light.value, 0.8);
  fx.setLight(0.3); // (night: the soot dark)
  assert.equal(fx.fire.mat.uniforms.light.value, 0.3);
});

test('sparks off a hit are streaks of fire along their flight, not dots: each a ribbon from its tail to its head', () => {
  const fx = new Particles(new THREE.Scene());
  fx.hitSparks(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), 10, 1);
  assert.equal(fx.streaks.count, 10);
  fx.update(1 / 60);
  const T = fx.streaks.trailAttr.array;
  for (let i = 0; i < 10; i++) {
    const vx = fx.streaks.v[i * 3], vy = fx.streaks.v[i * 3 + 1], vz = fx.streaks.v[i * 3 + 2];
    const tx = T[i * 12], ty = T[i * 12 + 1], tz = T[i * 12 + 2];
    const len = Math.hypot(tx, ty, tz);
    assert.ok(len >= 0.05 - 1e-6 && len <= 0.6 + 1e-6, `${len} m long`);
    const cos = (tx * vx + ty * vy + tz * vz) / (len * Math.hypot(vx, vy, vz));
    assert.ok(cos > 0.999, 'laid along the way it flies');
  }
  assert.equal(fx.streaks.geo.drawRange.count, 60, 'two triangles a streak');
  assert.equal(fx.streaks.mat.blending, THREE.AdditiveBlending);
});
