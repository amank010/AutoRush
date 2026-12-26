import test from 'node:test';
import assert from 'node:assert/strict';
import { Track } from './Track.js';
import { TRACKS, CITY_TRACKS, CITIES, cityTracks } from './layouts/index.js';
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
  // (a new city may open with one track: Mumbai, its cup three races on Marine Drive; Bengaluru, Indiranagar; Manali, the Atal Tunnel; Bandung, Asia-Afrika; Bangkok, Yaowarat)
  for (const c of CITIES) assert.ok(cityTracks(c.id).length >= (['mumbai', 'bengaluru', 'manali', 'bandung', 'bangkok'].includes(c.id) ? 1 : 3));
  // (an event's track, the Doomsday fight's, is in no city and drawn without a map: layouts/doom.js)
  for (const layout of CITY_TRACKS) {
    assert.ok(CITIES.some(c => c.id === layout.city));
    const geo = JSON.parse(await readFile(new URL(`./geo/${layout.id}.json`, import.meta.url), 'utf8'));
    assert.ok(geo && typeof geo === 'object');
  }
});

for (const layout of TRACKS) {
  test(`${layout.id}: continuous road, finite elevation and correct finish crossings`, () => {
    const t = new Track(layout);
    // (a sprint's race is part of its lap, the rest hidden underground: the lap may be longer)
    assert.ok(t.raceLength > 500 && t.raceLength < 10000 && t.length < 20000);
    if (t.sprint) assert.ok(t.raceLength < t.length && t.hidden.some(Boolean) && t.isClosed(t.closedS[0] + 10) && !t.isClosed(t.raceLength + 60) && !t.isClosed(-40));
    for (const key of ['x', 'y', 'z', 'tx', 'tz', 'heading', 'slope', 'curv', 'ycurv']) {
      assert.ok([...t[key]].every(Number.isFinite), key);
    }
    const v = auto(t);
    for (let s = -25; s <= t.length * 2 + 3; s += 2) {
      const f = t.frameAt(s);
      // (a shuttle's way back runs over its way up: the way the auto is heading tells them apart)
      const p = t.shuttle ? t.project(f.x, f.z, -1, {}, f.y, f.tx, f.tz) : t.project(f.x, f.z, -1, {}, f.y);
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
      // (a lap; a sprint's race, start to finish)
      const goal = t.raceLength;
      for (; seconds < 360 && v.progress < goal; seconds += dt) {
        ai.update(dt, [v], null);
        v.step(dt / 2);
        v.step(dt / 2);
        assert.ok(Number.isFinite(v.progress + v.speed + v.pos.y));
      }
      assert.ok(v.progress >= goal, `stuck at ${v.progress.toFixed(0)}/${goal.toFixed(0)} after ${seconds.toFixed(0)}s`);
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

test('atal: the climb rises steadily (no level shelves then 9% walls), held to a real highway grade', () => {
  const t = new Track(TRACKS.find((l) => l.id === 'atal'));
  const fr = {};
  const sP = t.cpS[t.layout.marks.sPortal];
  const nP = t.cpS[t.layout.marks.nPortal];
  let worstUp = 0;
  let worstDown = 0;
  let flatRun = 0;
  let longestFlat = 0;
  for (let s = 0; s + 50 <= t.raceLength; s += 10) {
    if (s > sP - 160 && s < nP) continue; // (the level top round the gate, the tunnel)
    const g = (t.frameAt(s + 50, fr).y - t.frameAt(s, fr).y) / 50;
    worstUp = Math.max(worstUp, g);
    worstDown = Math.min(worstDown, g);
    // (on the climb: never level for long between the hairpins)
    if (s < sP - 160) {
      flatRun = Math.abs(g) < 0.012 ? flatRun + 10 : 0;
      longestFlat = Math.max(longestFlat, flatRun);
    }
  }
  assert.ok(worstUp < 0.09, `steepest climb ${(worstUp * 100).toFixed(1)}%`);
  assert.ok(worstDown > -0.05, `steepest descent ${(worstDown * 100).toFixed(1)}%`);
  assert.ok(longestFlat <= 130, `a level shelf ${longestFlat} m long on the climb`);
  // (and it climbs: the start ~130 m below the South Portal)
  assert.ok(t.frameAt(sP, fr).y - t.frameAt(0, fr).y > 110);
});

test('atal: over the line each auto parks in its place on the finish grid, lined up as it started', () => {
  const t = new Track(TRACKS.find((l) => l.id === 'atal'));
  const data = new RacingData(t);
  // (the grid: two abreast, front to back, all past the line, none on the closed road)
  for (let k = 0; k < 8; k++) {
    const p = t.parkSpot(k);
    assert.ok(p.s > t.raceLength + 40 && !t.isClosed(p.s + 6), `slot ${k} at ${p.s - t.raceLength} m past the line`);
    assert.equal(Math.sign(p.d), k % 2 ? 1 : -1);
    if (k) assert.ok(t.parkSpot(k).s < t.parkSpot(k - 1).s);
  }
  // two autos over the line at speed, the second one 2nd: each pulls up square in its own place
  const vs = [0, 1].map((k) => {
    const v = auto(t, LIVERIES[k]);
    v.isPlayer = false;
    v.place(t.raceLength - 30 - k * 12, k ? 2.5 : -2.5);
    v.speed = 22;
    v.finished = true;
    v.parkSlot = k;
    return v;
  });
  const ais = vs.map((v, k) => new AIDriver(v, t, data, mulberry32(7 + k), 'normal'));
  for (const a of ais) a.laps = 1; // (a one-lap race: over the line in Lahaul)
  for (let i = 0; i < 60 * 30; i++) {
    for (const a of ais) a.update(1 / 60, vs, null);
    for (const v of vs) v.step(1 / 60);
  }
  vs.forEach((v, k) => {
    const p = t.parkSpot(k);
    assert.ok(Math.abs(v.progress - p.s) < 1.5, `auto ${k} stopped ${(v.progress - p.s).toFixed(1)} m from its place`);
    assert.ok(Math.abs(v.proj.d - p.d) < 0.8, `auto ${k} at d ${v.proj.d.toFixed(1)} (its place ${p.d})`);
    assert.ok(Math.abs(v.speed) < 0.5 && v.hazard);
    const i = v.proj.index;
    const yaw = Math.atan2(Math.sin(v.heading - Math.atan2(t.tx[i], t.tz[i])), Math.cos(v.heading - Math.atan2(t.tx[i], t.tz[i])));
    assert.ok(Math.abs(yaw) < 0.12, `auto ${k} parked ${yaw.toFixed(2)} rad off square`);
  });
  // (a track without one: no finish grid)
  assert.equal(new Track(TRACKS[0]).parkSpot(0), null);
});

test('atal: a lap each way, up to Lahaul, back down to the start, round both turning bays, on the one road', () => {
  const t = new Track(TRACKS.find((l) => l.id === 'atal'));
  const at = (name) => t.cpS[t.layout.marks[name]];
  // (lap 1 ends at the end in Lahaul, lap 2 back at the start line, lap 3 in Lahaul again: the race's finish)
  assert.ok(t.shuttle);
  assert.equal(t.progressAtLap(1), at('finish'));
  assert.equal(t.progressAtLap(2), at('startD'));
  assert.equal(t.progressAtLap(3), t.length + at('finish'));
  assert.equal(t.lapsAt(at('finish') - 1), 0);
  assert.equal(t.lapsAt(at('finish') + 1), 1);
  assert.equal(t.lapsAt(at('startD') + 1), 2);
  assert.equal(t.lapsAt(t.length + 5), 2);
  // (the way back over the same road: its whole length paired with the way up, the same height)
  let back = 0;
  let paired = 0;
  for (let s = at('bayTopOut') + 5; s < at('bayBotIn') - 5; s += 1) {
    const i = t.indexAt(s);
    back++;
    if (t.mirror[i] && t.mate[i] >= 0 && Math.abs(t.y[i] - t.y[t.mate[i]]) < 0.1) paired++;
  }
  assert.ok(paired / back > 0.97, `${paired}/${back} of the way back paired with the way up`);
  assert.equal(t.wayAt(at('h5')), 1);
  assert.equal(t.wayAt(at('h5D')), -1);
  // an auto drives three laps, round both bays, without being put back on the road
  const v = auto(t);
  v.isPlayer = false;
  const ai = new AIDriver(v, t, new RacingData(t), mulberry32(11), 'normal');
  ai.laps = 3;
  let rescues = 0;
  const rescue = v.rescue.bind(v);
  v.rescue = () => { rescues++; rescue(); };
  const goal = t.progressAtLap(3);
  let seconds = 0;
  for (; seconds < 1200 && v.progress < goal; seconds += 1 / 60) {
    ai.update(1 / 60, [v], null);
    v.step(1 / 120);
    v.step(1 / 120);
  }
  assert.ok(v.progress >= goal, `stuck at ${v.progress.toFixed(0)}/${goal.toFixed(0)} after ${seconds.toFixed(0)}s`);
  assert.ok(rescues <= 2, `${rescues} rescues needed`);
});
