import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AirDust, DUST } from './AirDust.js';
import { WORLD_FX } from '../world/materials.js';
import { PRESETS } from '../world/palette.js';

const camera = () => {
  const c = new THREE.PerspectiveCamera(60, 1.6, 0.1, 500);
  c.position.set(3, 2.5, -4);
  c.updateMatrixWorld();
  return c;
};

test('specks only where it is dark: at night, and by day under a roof; rain takes them out of the air', () => {
  const d = new AirDust(new THREE.Scene());
  const c = camera();
  for (const [name, p] of Object.entries(PRESETS)) {
    d.setLook(p, { night: name === 'night' });
    d.setRain(false, true);
    d.setDark(0);
    d.update(0.016, c);
    assert.equal(d.motes.visible, name === 'night', name);
    d.setDark(1); // (a tunnel, an underpass)
    d.update(0.016, c);
    assert.equal(d.motes.visible, true, name);
    assert.ok(d.u.uAir.value.toArray().every((x) => Number.isFinite(x) && x >= 0 && x < 0.1), name);
  }
  d.setRain(true);
  d.update(0.016, c);
  assert.equal(d.motes.visible, true, 'not all at once');
  for (let i = 0; i < 600; i++) d.update(1 / 30, c);
  assert.equal(d.motes.visible, false);
});

test('a speck is never a blob: a pixel or two on any screen, however near', () => {
  const d = new AirDust(new THREE.Scene());
  const c = camera();
  d.setLook(PRESETS.night, { night: true });
  for (const height of [390, 720, 1440, 2160]) {
    d.update(0.016, c, height);
    const high = 2 * Math.tan((c.fov * Math.PI) / 360); // the picture's height, a metre away
    const across = (2 * Math.max(d.u.uPx.value, d.u.uMost.value) * height) / high;
    assert.ok(across >= 2 && across <= Math.max(3, height * 0.0066), `${height}: ${across.toFixed(1)} px`);
  }
});

test('it is lit by the lamps the road is lit by, and drawn only while one is on', () => {
  const d = new AirDust(new THREE.Scene());
  assert.equal(d.u.uEnvLamps, WORLD_FX.uEnvLamps);
  assert.equal(d.b.uVeh, WORLD_FX.uVeh);
  const c = camera();
  const was = WORLD_FX.uEnvLampCol.value.clone();
  d.setLook(PRESETS.night, { night: true });
  WORLD_FX.uEnvLampCol.value.setRGB(0, 0, 0);
  d.update(0.016, c);
  assert.equal(d.beams.visible, false, 'no lamps, no headlamp');
  d.setBeam(0, 0.7, 0, 0.3, 1);
  d.update(0.016, c);
  assert.equal(d.beams.visible, true);
  WORLD_FX.uEnvLampCol.value.copy(was);
});

test('a phone has fewer specks in less air, as thick or thicker', () => {
  const thick = (k) => DUST.motes[k] / DUST.box[k].reduce((a, b) => a * b);
  assert.ok(DUST.motes.lite < DUST.motes.full / 2);
  assert.ok(thick('lite') >= thick('full'));
});

test('a cut or a rescue is no wind: the specks do not streak across the picture', () => {
  const d = new AirDust(new THREE.Scene());
  const c = camera();
  d.setLook(PRESETS.sunset);
  for (let i = 0; i < 30; i++) {
    c.position.z += 0.5;
    d.update(1 / 60, c);
  }
  assert.ok(d.u.uCamVel.value.z > 20);
  c.position.x += 400;
  d.update(1 / 60, c);
  assert.ok(Math.abs(d.u.uCamVel.value.x) < 1);
});
