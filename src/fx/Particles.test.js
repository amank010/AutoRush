import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Particles } from './Particles.js';

test('fire is laid over what is behind it, never added on: piled-up flames are no brighter than one (no white-out)', () => {
  const fx = new Particles(new THREE.Scene());
  fx.flame(new THREE.Vector3(0, 1, 0), 1);
  fx.fireball(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 1.2);
  assert.equal(fx.fire.count, 3 + 17, 'the flames and the fireball, all in the fire');
  assert.equal(fx.glow.count, 24, 'only its sparks glow');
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
  fx.setLight(0.3); // (night: the soot dark)
  assert.equal(fx.fire.mat.uniforms.light.value, 0.3);
});
