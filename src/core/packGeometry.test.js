import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { packGeometry, plainRange } from './packGeometry.js';
import { GeoBuilder } from './GeoBuilder.js';

const block = () => {
  const b = new GeoBuilder();
  b.box(3, 2, 5, 4, 4, 6, 0.7, new THREE.Color(0.2, 0.5, 0.9));
  return b;
};

test('a block packed: the same corners, normals and colours, in half the memory, and every corner on 4 bytes', () => {
  const g = block().toGeometry();
  assert.equal(g.userData.built, true);
  const n = g.attributes.normal.array.slice(), c = g.attributes.color.array.slice(), count = g.attributes.position.count;
  const saved = packGeometry(g);
  assert.equal(saved, count * 12);
  for (const k of ['normal', 'color']) {
    const a = g.attributes[k];
    assert.ok(a.isInterleavedBufferAttribute && a.normalized && a.itemSize === 3, k);
    assert.equal((a.data.stride * a.data.array.BYTES_PER_ELEMENT) % 4, 0, `${k}: stride`);
  }
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < 3; j++) {
      assert.ok(Math.abs(g.attributes.normal.getComponent(i, j) - n[i * 3 + j]) < 0.005);
      assert.ok(Math.abs(g.attributes.color.getComponent(i, j) - c[i * 3 + j]) < 1e-4);
    }
  }
  assert.equal(packGeometry(g), 0, 'once');
});

test('a colour brighter than white (it glows) stays in floats; and so does what has been written to', () => {
  const g = block().toGeometry();
  g.attributes.color.array[4] = 2.5;
  g.attributes.normal.needsUpdate = true;
  packGeometry(g);
  assert.ok(g.attributes.color.array instanceof Float32Array);
  assert.ok(g.attributes.normal.array instanceof Float32Array);
});

test('what breaks off a packed block has the same normals and colours as off a plain one', () => {
  const a = block().toGeometry(), b = block().toGeometry();
  packGeometry(b);
  for (const k of ['normal', 'color']) {
    const p = plainRange(a.attributes[k], 3, 9), q = plainRange(b.attributes[k], 3, 9);
    assert.equal(p.length, 18);
    assert.ok(p.every((x, i) => Math.abs(x - q[i]) < 0.005), k);
  }
});
