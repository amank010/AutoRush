import test from 'node:test';
import assert from 'node:assert/strict';
import { Track } from './Track.js';
import { TRACKS } from './layouts/index.js';
import { Vehicle, PHYS, collideVehicles } from '../vehicles/Vehicle.js';
import { AIDriver, RacingData } from '../vehicles/AIDriver.js';
import { LIVERIES, COUNTRY_RIVALS, autoCountry } from '../vehicles/liveries.js';
import { countryOf } from './cities.js';
import { mulberry32 } from '../world/textures.js';

for (const layout of TRACKS) for (const wet of [false, true]) {
  test(`${layout.id}: eight different autos complete a ${wet ? 'wet' : 'dry'} pack race`, () => {
    const oldGrip = PHYS.surfaceGrip;
    PHYS.surfaceGrip = wet ? PHYS.wetGrip : 1;
    try {
      const track = new Track(layout), racing = new RacingData(track);
      // (the grid the game races: in Indonesia the Indonesian autos, in Thailand the tuk-tuks, elsewhere the eight Indian ones)
      // (as Game._gridAutos: an event's own prize autos first on its track, no prize auto anywhere else)
      const prize = LIVERIES.filter((lv) => !lv.kit && layout.event && lv.reward === layout.event);
      const country = countryOf(layout.city);
      const own = COUNTRY_RIVALS[country];
      const grid = own ? [LIVERIES.find((lv) => autoCountry(lv) === country), ...own] : [...prize, ...LIVERIES.filter((lv) => !lv.kit && !lv.reward)].slice(0, 8);
      const vehicles = grid.map((livery, i) => {
        const v = new Vehicle({ track, model: {}, livery, isPlayer: false });
        v.syncModel = () => {};
        v.place(-8 - Math.floor(i / 2) * 7.5 - i % 2 * 2.5, (i % 2 ? 1 : -1) * 2.7);
        return v;
      });
      const drivers = vehicles.map((v, i) => new AIDriver(v, track, racing, mulberry32(100 + i), 'normal'));
      const finished = new Set();
      for (let frame = 0; frame < 360 * 60 && finished.size < vehicles.length; frame++) {
        for (let i = 0; i < vehicles.length; i++) drivers[i].update(1 / 60, vehicles, null);
        for (let step = 0; step < 2; step++) {
          for (const v of vehicles) v.step(1 / 120);
          collideVehicles(vehicles);
        }
        for (const v of vehicles) {
          assert.ok(Number.isFinite(v.pos.x + v.pos.y + v.pos.z + v.speed + v.progress));
          if (v.progress >= track.raceLength) finished.add(v.livery.id);
        }
      }
      assert.equal(finished.size, 8, 'unfinished: ' + vehicles.filter(v => !finished.has(v.livery.id)).map(v => `${v.livery.id} at ${Math.round(v.progress)}m`).join(', '));
    } finally { PHYS.surfaceGrip = oldGrip; }
  });
}

test('Red Fort shortcut rejoins and completes each lap only at the finish', () => {
  const track = new Track(TRACKS.find(t => t.id === 'redfort'));
  const shortcut = track.shortcuts[0];
  const v = new Vehicle({ track, model: {}, livery: LIVERIES[0], isPlayer: true });
  v.syncModel = () => {};
  v.place(-25.5, 2.7);
  const visit = (x, y, z) => { v.pos.set(x, y, z); v.vx = v.vz = 0; v.step(1 / 120); };
  const road = (from, to) => {
    for (let s = from; s <= to; s += 0.5) { const f = track.frameAt(s); visit(f.x, f.y, f.z); }
  };
  road(-25, 0.5);
  for (let lap = 1; lap <= 3; lap++) {
    road(0.5, shortcut.sIn);
    let entered = false;
    for (let i = 0; i < shortcut.N; i++) {
      visit(shortcut.x[i], 0, shortcut.z[i]);
      entered ||= v.sc === shortcut;
      assert.ok(v.progress < lap * track.length, 'shortcut must not award an early lap');
    }
    assert.ok(entered);
    road(shortcut.sOut, track.length - 1);
    assert.ok(v.progress < lap * track.length);
    road(track.length - 1, track.length + 1);
    assert.ok(v.progress >= lap * track.length);
  }
});
