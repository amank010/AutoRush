import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SkidMarks } from './SkidMarks.js';

test('skid strips are finite, break at jumps/rescue, wrap and clear', () => {
  const marks = new SkidMarks(new THREE.Scene());
  marks.mark('rear', 0, 0, 0, 1, 0);
  marks.mark('rear', 1, 0, 0, 1, 1);
  assert.equal(marks.next, 1);
  assert.ok(marks.pos.array.every(Number.isFinite));
  marks.mark('rear', 100, 0, 0, 1, 2);
  assert.equal(marks.next, 1, 'rescue must not draw a line through the city');
  marks.mark('rear', 101, 3, 0, 1, 3);
  assert.equal(marks.next, 1, 'airborne tyres leave no bridge of rubber');
  for (let i = 0; i < 5000; i++) marks.mark('rear', 101 + i, 3, 0, 1, i);
  marks.update(5000);
  assert.ok(marks.next < 2400);
  assert.ok(marks.pos.array.every(Number.isFinite));
  marks.lift('rear');
  assert.equal(marks.tracks.size, 0);
  marks.clear();
  assert.ok(marks.aux.array.every(v => v === 0), 'old marks become transparent');
  marks.mesh.geometry.dispose(); marks.mat.dispose();
});
