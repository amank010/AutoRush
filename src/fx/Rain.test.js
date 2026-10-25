import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Rain } from './Rain.js';

test('rain fades in and out, follows the camera, and clears every particle', () => {
  const rain = new Rain(new THREE.Scene(), { drops: 20, splashes: 10 });
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(4, 8, 12);
  const focus = new THREE.Vector3(3, 6, 9);
  rain.setRaining(true);
  for (let i = 0; i < 720; i++) rain.update(1 / 60, camera, focus);
  assert.equal(rain.amount, 1);
  assert.equal(rain.streaks.visible, true);
  assert.deepEqual(rain.streakU.uCenter.value, camera.position);
  assert.equal(rain.splashU.uGround.value, 6);
  rain.setNight(true);
  assert.ok(rain.streakU.uColor.value.r < 0.6);
  rain.setRaining(false);
  for (let i = 0; i < 720; i++) rain.update(1 / 60, camera, focus);
  assert.equal(rain.amount, 0);
  assert.equal(rain.streaks.visible, false);
  assert.equal(rain.splashes.visible, false);
  for (const mesh of [rain.streaks, rain.splashes]) { mesh.geometry.dispose(); mesh.material.dispose(); }
});
