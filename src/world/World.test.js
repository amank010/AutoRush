import '../../tests/no-glob.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
const { World } = await import('./World.js');

const here = new URL('./', import.meta.url);
const read = (f) => readFileSync(new URL(f, here), 'utf8');

test('whatever a city notes on the world is cleared before the next one is built', () => {
  // (Gurugram's crowd once stayed on: whichever city was raced after it had nobody in its streets,
  // and bus stops nobody could see, 28 Dec 2026)
  const world = read('World.js');
  const cleared = new Set([...world.match(/const PARK_KEYS = \[([\s\S]*?)\];/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]));
  const build = world.slice(world.indexOf('async buildTrack('));
  assert.match(build.slice(0, build.indexOf('this.track = track;')), /for \(const k of PARK_KEYS\) this\[k\] = parkEmpty\(k\);/, 'all of them, before the track is set');
  const noted = new Map();
  for (const f of readdirSync(here)) {
    if (!f.endsWith('.js') || f.endsWith('.test.js') || f === 'World.js') continue;
    for (const m of read(f).matchAll(/\bworld\.(\w+) (?:\|\||\?\?)?= /g)) noted.set(m[1], f);
  }
  assert.ok(noted.size > 30, `${noted.size} things noted by the builders`);
  assert.deepEqual([...noted].filter(([k]) => !cleared.has(k)).map(([k, f]) => `world.${k} (${f})`), [], 'missing from PARK_KEYS');
});

test('moving to another city takes the pictures painted for the last one alone off the graphics card', () => {
  const pic = () => new THREE.CanvasTexture({ width: 4, height: 4 });
  const own = pic(), everyones = pic(), world = Object.create(World.prototype), gone = [];
  const shared = new THREE.MeshBasicMaterial({ map: everyones });
  world.shared = new Set([shared]);
  own.addEventListener('dispose', () => gone.push('own'));
  everyones.addEventListener('dispose', () => gone.push('shared'));
  const city = () => {
    const mine = new THREE.MeshBasicMaterial({ map: own, alphaMap: everyones });
    return new THREE.Group().add(new THREE.Mesh(new THREE.BufferGeometry(), mine), new THREE.Mesh(new THREE.BufferGeometry(), shared));
  };
  world._disposeContent(city());
  assert.deepEqual(gone, [], 'another track of the same city: all of them stay');
  world._disposeContent(city(), true);
  assert.deepEqual(gone, ['own'], 'another city: its own go, the shared ones stay');
  assert.match(read('World.js'), /this\.disposeTrack\(this\.track\?\.layout\.city !== track\.layout\.city\);/);
});
