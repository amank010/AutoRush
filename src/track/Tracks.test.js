import test from 'node:test';
import assert from 'node:assert/strict';
import { Track } from './Track.js';
import { TRACKS, CITIES, cityTracks } from './layouts/index.js';
import { Vehicle, PHYS } from '../vehicles/Vehicle.js';
import { AIDriver, RacingData } from '../vehicles/AIDriver.js';
import { LIVERIES } from '../vehicles/liveries.js';
import { mulberry32 } from '../world/textures.js';
import { readFile } from 'node:fs/promises';

const auto = (track, livery = LIVERIES[0]) => {
  const v = new Vehicle({ track, model: {}, livery, isPlayer: true });
  v.syncModel = () => {};
  v.place(-25.5, 2.7);
  return v;
};

test('each city has unique tracks and every track has a baked map', async () => {
  assert.equal(new Set(TRACKS.map(t => t.id)).size, TRACKS.length);
  // (a new city may open with one track: Mumbai, its cup three races on Marine Drive; Bengaluru, Indiranagar)
  for (const c of CITIES) assert.ok(cityTracks(c.id).length >= (['mumbai', 'bengaluru'].includes(c.id) ? 1 : 3));
  for (const layout of TRACKS) {
    assert.ok(CITIES.some(c => c.id === layout.city));
    const geo = JSON.parse(await readFile(new URL(`./geo/${layout.id}.json`, import.meta.url), 'utf8'));
    assert.ok(geo && typeof geo === 'object');
  }
});

for (const layout of TRACKS) {
  test(`${layout.id}: continuous road, finite elevation and correct finish crossings`, () => {
    const t = new Track(layout);
    assert.ok(t.length > 500 && t.length < 10000);
    for (const key of ['x', 'y', 'z', 'tx', 'tz', 'heading', 'slope', 'curv', 'ycurv']) {
      assert.ok([...t[key]].every(Number.isFinite), key);
    }
    const v = auto(t);
    for (let s = -25; s <= t.length * 2 + 3; s += 2) {
      const f = t.frameAt(s);
      const p = t.project(f.x, f.z, -1, {}, f.y);
      assert.ok(Math.abs(t.deltaS(s, p.s)) < 3, `projection at ${s}: ${p.s}`);
      v.pos.set(f.x, f.y, f.z);
      v.vx = v.vz = 0;
      v.step(1 / 120);
      assert.ok(Math.abs(v.progress - s) < 3, `progress at ${s}: ${v.progress}`);
    }
  });

  for (const difficulty of ['easy', 'normal', 'hard']) {
    test(`${layout.id}: ${difficulty} AI completes a real physics lap`, () => {
      const t = new Track(layout);
      const v = auto(t);
      v.isPlayer = false;
      const ai = new AIDriver(v, t, new RacingData(t), mulberry32(123), difficulty);
      let rescues = 0;
      const rescue = v.rescue.bind(v);
      v.rescue = () => { rescues++; rescue(); };
      let seconds = 0;
      const dt = 1 / 60;
      for (; seconds < 360 && v.progress < t.length; seconds += dt) {
        ai.update(dt, [v], null);
        v.step(dt / 2);
        v.step(dt / 2);
        assert.ok(Number.isFinite(v.progress + v.speed + v.pos.y));
      }
      assert.ok(v.progress >= t.length, `stuck at ${v.progress.toFixed(0)}/${t.length.toFixed(0)} after ${seconds.toFixed(0)}s`);
      assert.ok(rescues <= 2, `${rescues} rescues needed`);
    });
  }
}

test('wet grip changes physics without invalidating the racing line', () => {
  const before = PHYS.surfaceGrip;
  PHYS.surfaceGrip = PHYS.wetGrip;
  try {
    const t = new Track(TRACKS[0]);
    const v = auto(t);
    const ai = new AIDriver(v, t, new RacingData(t), mulberry32(1), 'normal');
    for (let i = 0; i < 1800; i++) { ai.update(1 / 60, [v], null); v.step(1 / 60); }
    assert.ok(v.progress > 200);
    assert.ok(Number.isFinite(v.speed));
  } finally { PHYS.surfaceGrip = before; }
});
