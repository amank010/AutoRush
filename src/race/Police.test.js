import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from '../track/Track.js';
import { TRACKS, CITY_TRACKS } from '../track/layouts/index.js';
import { Vehicle, PHYS, collideVehicles } from '../vehicles/Vehicle.js';
import { AIDriver, RacingData } from '../vehicles/AIDriver.js';
import { LIVERIES } from '../vehicles/liveries.js';
import { PoliceUnit, UNITS } from '../vehicles/PoliceUnit.js';
import { Signals, LAMP } from '../world/signals.js';
import { RaceRewards } from '../progress/RaceRewards.js';
import { Profile } from '../progress/Profile.js';
import { Police, POLICE, BUST_TIME, TACTICS, planRoadblock, jeepAcross, HEAT, RED_LEVEL_EVERY, LURE_PER_KM, signalOdds } from './Police.js';
import { buildCorridor } from '../world/corridor.js';

/** A unit's model without the drawing (the lettering needs a DOM canvas). */
const fakeModel = (kind) => ({
  kind,
  root: new THREE.Group(),
  body: new THREE.Group(),
  wheels: [],
  steer: [],
  wheelR: 0.35,
  bar: { redMat: new THREE.MeshBasicMaterial(), blueMat: new THREE.MeshBasicMaterial(), glows: [] },
  pool: null,
  blob: null,
  detail: { inks: [], casters: [], halos: [], level: 0 },
});

/** Just enough of a Game for a chase (its effects go nowhere). */
function fakeGame({ difficulty = 'normal', net = null, track = new Track(TRACKS[1]) } = {}) {
  const p = new Vehicle({ track, livery: LIVERIES[0], model: {}, isPlayer: true });
  p.syncModel = () => {};
  p.place(300, 0);
  const sink = new Proxy({}, { get: () => () => {} });
  const busted = [];
  const escaped = [];
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 2000);
  const game = {
    scene: new THREE.Scene(),
    track,
    racing: new RacingData(track),
    player: p,
    vehicles: [p],
    settings: { difficulty },
    net,
    state: 'race',
    lite: false,
    camera,
    world: { signals: null, preset: { beam: 0 } },
    hud: sink,
    policeHud: sink,
    audio: sink,
    haptics: sink,
    particles: sink,
    // (a unit's run at the player's back flips nobody here: the tests about flips say so themselves)
    crashes: { _near: () => ({ vol: 0, pan: 0 }), flipBy: () => false },
    rewards: { escape: (level) => (escaped.push(level), 150 * (1 + level)) },
    onBusted: (fine, level) => busted.push({ fine, level }),
    notify() {},
  };
  const police = new Police(game, { build: fakeModel });
  // the chase camera, behind the player's auto
  const behind = (police.cam = () => {
    const f = new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading));
    camera.position.copy(p.pos).addScaledVector(f, -6).add(new THREE.Vector3(0, 2.8, 0));
    camera.lookAt(p.pos.x + f.x * 10, p.pos.y + 1, p.pos.z + f.z * 10);
    camera.updateMatrixWorld();
  });
  behind();
  return { game, p, police, busted, escaped, track };
}

const run = (police, secs, dt = 1 / 60) => {
  for (let t = 0; t < secs; t += dt) police.update(dt);
};

test('a street of lights has no more red lights a km than any other: fewer lured, the rest a green wave', () => {
  // Cyber City: 2 lights on a 2.4 km lap, under LURE_PER_KM: as it always was, no wave
  const cyber = signalOdds(0.65, 2, 2423);
  assert.equal(cyber.lure, 0.65);
  assert.equal(cyber.wave, 0);
  // Marine Drive: 13 on 4.5 km (the user's "the police were on me the whole race", 2026-12-06)
  const marine = signalOdds(0.65, 13, 4465);
  const perKm = 13 / 4.465;
  assert.ok(Math.abs(marine.lure - (0.65 * LURE_PER_KM) / perKm) < 1e-9, 'each light lured less, by how many a km');
  assert.ok(Math.abs(marine.wave - (1 - LURE_PER_KM / perKm)) < 1e-9, 'and the rest mostly green as the player comes');
  // lured lights a km: the same as a road with LURE_PER_KM a km
  assert.ok(Math.abs(marine.lure * perKm - 0.65 * LURE_PER_KM) < 1e-9);
  // (a red at a light that's neither lured nor in the wave: its own cycle; on Marine Drive far fewer reds a km than before)
  const reds = (o, n, km, own = 0.3) => (n / km) * (o.lure + (1 - o.lure) * (1 - o.wave) * own);
  assert.ok(reds(marine, 13, 4.465) < 0.45 * reds({ lure: 0.65, wave: 0 }, 13, 4.465));
  assert.ok(reds(marine, 13, 4.465) < 1.5 * reds(cyber, 2, 2.423), 'about Cyber City’s a km');
});

test('a red light or a takedown starts a chase at once; smashing up the street only adds up to one', () => {
  const { police } = fakeGame();
  police.smash({ kind: 'bin' });
  assert.equal(police.active, false);
  assert.ok(police.heat > 0.1 && police.heat < 0.2, 'a bin is a little heat');
  for (let i = 0; i < 6; i++) police.smash({ kind: 'bin' });
  assert.equal(police.active, true, 'seven bins later, the police come');
  assert.equal(police.level, 1);

  const b = fakeGame().police;
  b.redLight();
  assert.equal(b.active, true);
  assert.equal(b.level, 1);
  // in a chase, the law broken again takes the case up a level each time (the user's rule): a red light…
  b.t += 1;
  b.redLight();
  assert.equal(b.level, 1, 'both heads of one junction are the one red light');
  // (but on a street of lights, no more than a level every RED_LEVEL_EVERY s: one sooner adds a little heat)
  b.t += 3;
  const h = b.heat;
  b.redLight();
  assert.equal(b.level, 1, 'a second red light soon after the first: no new level');
  assert.ok(Math.abs(b.heat - h - HEAT.redAgain) < 1e-9, 'just a little more heat');
  b.t += RED_LEVEL_EVERY.normal;
  b.redLight();
  assert.equal(b.level, 2, 'a red light RED_LEVEL_EVERY s on: up a level');
  // … or a takedown, however it was done (any time)
  b.takedown();
  assert.equal(b.level, 3);
  b.heat = 3.9; // (nearly at the next level anyway: still just the one level)
  b.takedown();
  assert.equal(b.level, 4);
  b.takedown();
  assert.equal(b.level, 4, 'no further than the top level');
});

test('ramming a rival counts once a moment, and only a real shunt', () => {
  const { police, game, p } = fakeGame();
  const f = new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading));
  // a rival just ahead, the player's auto running into the back of it
  const rival = { pos: p.pos.clone().addScaledVector(f, 2.5), vx: f.x * 10, vz: f.z * 10 };
  p.vx = f.x * 22;
  p.vz = f.z * 22;
  police.ram({ ...rival, pos: p.pos.clone().addScaledVector(f, -2.5), vx: f.x * 30, vz: f.z * 30 }, 12);
  assert.equal(police.heat, 0, 'a rival running into the back of the player is not their fault');
  police.ram(rival, 5);
  assert.equal(police.heat, 0, 'a nudge is nothing');
  police.ram(rival, 12);
  police.ram(rival, 12);
  assert.equal(police.heat, 0.25, 'one shunt, however many contacts it took');
  police.t += 2;
  police.ram(rival, 12);
  assert.equal(police.heat, 0.5);
  // with nobody chasing, the heat fades away
  run(police, 5);
  assert.ok(police.heat < 0.5 && police.heat > 0.2);
  game.state = 'finished';
  police.ram(rival, 20);
  assert.ok(police.heat < 0.5, 'nothing counts once the race is over');
});

test('the heat level each difficulty allows, and the units it sends', () => {
  for (const [difficulty, top] of [['easy', 2], ['normal', 4], ['hard', 5]]) {
    const { police } = fakeGame({ difficulty });
    for (let i = 0; i < 12; i++) {
      police.redLight();
      police.t += RED_LEVEL_EVERY[difficulty];
    }
    assert.equal(police.level, top, difficulty);
    assert.equal(police.cfg, POLICE[difficulty]);
  }
  assert.equal(POLICE.easy.roadblock, 0, 'no roadblocks on easy');
  assert.ok(POLICE.easy.escape < POLICE.normal.escape && POLICE.normal.escape < POLICE.hard.escape);
  assert.ok(POLICE.easy.speed < POLICE.normal.speed && POLICE.normal.speed < POLICE.hard.speed);
});

test('on a tuned auto the police keep up: engine and tyres, sight, and backup from the start', () => {
  const MAX = { topSpeed: 1.21, accel: 1.19, handling: 1.17 };
  const stock = fakeGame({ difficulty: 'hard' });
  stock.police.redLight();
  run(stock.police, 0.1);
  assert.equal(stock.police.level, 1, 'a stock auto: one unit to start with, as ever');
  const u0 = stock.police.units[0];
  assert.equal(u0.stats.accel, u0.type.stats.accel);
  assert.equal(u0.stats.handling, u0.type.stats.handling);

  const tuned = fakeGame({ difficulty: 'hard' });
  tuned.p.stats = MAX;
  tuned.police.redLight();
  run(tuned.police, 0.1);
  assert.equal(tuned.police.level, 2, 'a maxed auto on hard: backup straight away');
  const u = tuned.police.units[0];
  assert.ok(Math.abs(u.stats.accel - u.type.stats.accel * MAX.accel) < 1e-9);
  assert.ok(Math.abs(u.stats.handling - u.type.stats.handling * MAX.handling) < 1e-9);

  const easy = fakeGame({ difficulty: 'easy' });
  easy.p.stats = MAX;
  easy.police.redLight();
  run(easy.police, 0.1);
  assert.equal(easy.police.level, 1, 'easy stays easy, whatever the auto');

  // what a tuned auto covers in the same time, they can see over
  const seen = (stats) => {
    const g = fakeGame({ difficulty: 'hard' });
    g.p.stats = stats;
    g.police.redLight();
    run(g.police, 0.1);
    const unit = g.police.units[0];
    unit.place(300 - POLICE.hard.sight * 1.1, 0);
    return g.police._sees(unit, g.p);
  };
  assert.equal(seen({ topSpeed: 1, accel: 1, handling: 1 }), false);
  assert.equal(seen(MAX), true);
});

test('a rolling block that only holds the player at a crawl lets go: nobody crawls for minutes', () => {
  const { p, police } = fakeGame({ difficulty: 'hard' });
  police.redLight();
  run(police, 0.1);
  police.waveOn = true;
  police.waveT = 99;
  Object.defineProperty(p, 'speedAbs', { get: () => POLICE.hard.blockFloor, configurable: true });
  police.boxing = false;
  for (let t = 0; t < 8; t += 1 / 60) police.update(1 / 60);
  assert.equal(police.waveOn, true, 'still on them');
  for (let t = 0; t < 2; t += 1 / 60) police.update(1 / 60);
  assert.equal(police.waveOn, false, 'past that they drop back: a chance to run');
  assert.ok(police.waveT >= 3, 'for long enough to use it');
});

test('a chase sends units from out of sight behind the player, up to their speed', () => {
  const { police, p, track } = fakeGame();
  p.vx = Math.sin(p.heading) * 25;
  p.vz = Math.cos(p.heading) * 25;
  p.speed = 25;
  police.redLight();
  police.update(1 / 60);
  assert.equal(police.units.length, 1);
  const u = police.units[0];
  const back = track.deltaS(u.proj.s, p.proj.s);
  assert.ok(back >= 40 && back < 110, `behind the player (${back.toFixed(0)} m)`);
  assert.ok(u.speedAbs > 20, 'already going');
  assert.equal(u.siren, true);
  assert.ok(police.traffic.includes(u), 'in the collisions and steered round');
});

test('in a chase, opening fire on the police takes the case up a level; firing on builds heat as it goes', () => {
  const { police, p } = fakeGame({ difficulty: 'hard' });
  police.redLight();
  assert.equal(police.level, 1);
  police._place('jeep', p.proj.s - 20, 0, 0);
  const u = police.units[0];
  police.t += 1;
  police.firedOn(u);
  assert.equal(police.level, 2, 'opening fire: up a level');
  // keeping the trigger down on them: a little more heat now and then, not a level a shot
  const heat = police.heat;
  for (let k = 0; k < 60; k++) {
    police.t += 1 / 30;
    police.firedOn(u);
  }
  assert.equal(police.level, 2);
  assert.ok(police.heat > heat && police.heat < heat + 0.7, `${heat} -> ${police.heat}`);
  // a breather, then opening up on them again: another level
  police.t += 6;
  police.firedOn(u);
  assert.equal(police.level, 3);
  // as far as the top level and no further
  for (let k = 0; k < 4; k++) {
    police.t += 6;
    police.firedOn(u);
  }
  assert.equal(police.level, POLICE.hard.heat);
  // and a unit that isn't theirs, or none, is nobody's business
  const before = police.heat;
  police.t += 6;
  police.firedOn({ police: true });
  assert.equal(police.heat, before);
});

test('stopped with the police on you for BUST_TIME: caught, and fined by the heat level', () => {
  const { police, p, busted } = fakeGame();
  police.redLight();
  police.t += RED_LEVEL_EVERY.normal;
  police.redLight(); // a red light in the chase: level 2
  police.cfg = { ...police.cfg, units: 0 }; // (just the one placed below)
  police._place('jeep', p.proj.s - 4.5, 0.5, 0);
  run(police, BUST_TIME * 0.6);
  assert.ok(police.bust > 1 && !busted.length, 'the bar fills');
  // driving off empties it again
  p.vx = Math.sin(p.heading) * 15;
  p.vz = Math.cos(p.heading) * 15;
  run(police, 1.5);
  assert.ok(police.bust < 0.5);
  p.vx = p.vz = 0;
  run(police, BUST_TIME + 0.5);
  assert.equal(busted.length, 1);
  assert.deepEqual(busted[0], { fine: POLICE.normal.fine * 2, level: 2 });
  assert.equal(police.active, false);
});

test('out of sight long enough: away, points for it, and the police pull over', () => {
  const { police, escaped } = fakeGame();
  police.redLight();
  police.cfg = { ...police.cfg, units: 0 };
  const u = police._place('jeep', police.game.player.proj.s - 400, 0, 0); // far out of sight
  run(police, POLICE.normal.alert - 0.5);
  assert.equal(police.active, true, 'they know where you are for a while after an offence');
  assert.equal(police.evade, 0);
  run(police, POLICE.normal.escape + 1);
  assert.deepEqual(escaped, [1]);
  assert.equal(police.active, false);
  assert.equal(police.heat, 0);
  assert.ok(u.mode === 'leave' || !u.inUse, 'the unit gives up');
});

test('an auto tumbling over is not stopped yet: the bar waits until it is back on its wheels', () => {
  const { police, p, busted } = fakeGame();
  police.redLight();
  police.cfg = { ...police.cfg, units: 0 };
  police._place('jeep', p.proj.s - 4.5, 0.5, 0);
  p.crash = { step() {} };
  run(police, 6);
  assert.equal(police.bust, 0);
  assert.equal(busted.length, 0);
  assert.equal(police.boxing, true, 'but the units close in round it');
  p.crash = null;
  // (back on its wheels it gets a moment to get going before the bar starts filling)
  run(police, police.squad.grace + BUST_TIME - 0.3);
  assert.equal(busted.length, 0, 'the grace after landing');
  run(police, 0.5);
  assert.equal(busted.length, 1);
});

test('nose first into a parked roadblock jeep, flat out, the auto goes over; a glancing or slow hit does not', () => {
  const hit = (imp, turn = 0) => {
    const { police, p } = fakeGame();
    const u = police._place('jeep', p.proj.s + 3.2, 0, 0);
    u.parked = u.fixed = true;
    p.heading += turn;
    p.vx = Math.sin(p.heading) * 4;
    p.vz = Math.cos(p.heading) * 4;
    police.checkHits([{ a: p, b: u, imp }]);
    return p.slam;
  };
  assert.equal(hit(28), 28);
  assert.equal(hit(12), 0, 'too slow');
  assert.equal(hit(28, 1.2), 0, 'not nose first');
  // (a jeep on the move gets spun out instead)
  const { police, p } = fakeGame();
  const u = police._place('jeep', p.proj.s + 3.2, 0, 0);
  p.vx = Math.sin(p.heading) * 20;
  p.vz = Math.cos(p.heading) * 20;
  police.checkHits([{ a: p, b: u, imp: 28 }]);
  assert.equal(p.slam, 0);
  assert.ok(u.spinT > 0);
});

test('a roadblock leaves a gap across the road, rivals and units make for it, and it clears away', () => {
  const { police, p, track, game } = fakeGame();
  police.redLight();
  police.level = 3;
  let up = false;
  for (let s = 0; s < track.length && !up; s += 40) {
    p.place(s, 0);
    police.cam();
    up = police._roadblock(p);
  }
  assert.ok(up, 'it finds a spot');
  const rb = police.roadblock;
  assert.ok(rb.units.length >= 2);
  assert.equal(track.blockade.s, rb.s);
  for (const u of rb.units) {
    assert.equal(u.mode, 'block');
    assert.equal(u.fixed, true);
    // broadside: its circles reach this far to either side across the road
    const half = u.circleOffset + u.radius;
    assert.ok(Math.abs(u.proj.d - track.blockade.d) >= half + POLICE.normal.gap / 2 - 0.3, 'nobody in the gap');
  }
  // a rival coming up on it aims at the gap and slows down for it
  const r = new Vehicle({ track, livery: LIVERIES[1], model: {} });
  r.syncModel = () => {};
  r.place(rb.s - 40, 0);
  const ai = new AIDriver(r, track, game.racing, () => 0.5, 'normal');
  r.vx = r.vz = 0;
  const pts = [];
  const pp = track.pointAt;
  track.pointAt = function (s, d, out) {
    pts.push(d);
    return pp.call(this, s, d, out);
  };
  ai.update(1 / 60, [r, ...rb.units], null);
  track.pointAt = pp;
  assert.ok(Math.abs(pts[0] - track.blockade.d) < 1e-6, 'steers for the gap');
  // through it and on: the block comes down
  p.place(rb.s + 80, 0);
  police.update(1 / 60);
  assert.equal(police.roadblock, null);
  assert.equal(track.blockade, null);
});

test('a roadblock plan: every jeep between the walls, one gap at least as wide as asked, no way round at a wall', () => {
  const AUTO = 1.55; // m: an auto's width
  let planned = 0;
  let none = 0;
  for (let L = 4.8; L <= 10.2; L += 0.07) {
    for (const R of [L, L - 0.6, L + 0.9]) {
      for (const n of [2, 3]) {
        for (const gap of [2.8, 3.2, 3.4, 3.8]) {
          let seed = Math.round(L * 1000 + R * 37 + n * 5 + gap * 11);
          const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
          const plan = planRoadblock(L, R, n, gap, rnd);
          if (!plan) {
            none++;
            // (it only gives up where two jeeps and the gap can't fit at any angle)
            assert.ok(L + R < 4 * jeepAcross(0.3) + gap + 1e-6, `room for two at ${L.toFixed(2)}/${R.toFixed(2)}`);
            continue;
          }
          planned++;
          const half = jeepAcross(plan.angle);
          const g0 = plan.gc - plan.gw / 2;
          const g1 = plan.gc + plan.gw / 2;
          assert.ok(plan.jeeps.length >= 2 && plan.jeeps.length <= n);
          assert.ok(plan.gw >= gap - 1e-9, 'the gap is as wide as asked');
          assert.ok(plan.jeeps.some((j) => j.side < 0) && plan.jeeps.some((j) => j.side > 0), 'a jeep either side of it');
          for (const j of plan.jeeps) {
            assert.ok(j.c - half >= -L - 1e-9 && j.c + half <= R + 1e-9, `inside the walls: ${j.c.toFixed(2)} ±${half.toFixed(2)} in -${L.toFixed(2)}..${R.toFixed(2)}`);
            if (j.side < 0) assert.ok(j.c + half <= g0 + 1e-9, 'not in the gap');
            else assert.ok(j.c - half >= g1 - 1e-9, 'not in the gap');
          }
          // what's left at either wall is too narrow for an auto
          const left = Math.min(...plan.jeeps.map((j) => j.c - half)) + L;
          const right = R - Math.max(...plan.jeeps.map((j) => j.c + half));
          assert.ok(left < AUTO && right < AUTO, `no way round: ${left.toFixed(2)}, ${right.toFixed(2)}`);
        }
      }
    }
  }
  assert.ok(planned > 1000 && none > 0);
  // the widest roads (19 m between the walls) take three, the narrowest (Marine Drive's 11 m) two, angled in
  const wide = planRoadblock(9.55, 9.55, 3, 3.4, () => 0.5);
  assert.equal(wide.jeeps.length, 3);
  const narrow = planRoadblock(5.45, 5.45, 3, 3.4, () => 0.5);
  assert.equal(narrow.jeeps.length, 2);
  assert.ok(narrow.angle < 0.5);
});

test('a roadblock on every track: each jeep, corner to corner, stands on the road between its kerbs', () => {
  // (but a two-lane mountain road: 8.8 m between its edges leaves no room for
  // two jeeps and a gap, so the Atal Tunnel's chase has none)
  for (const layout of CITY_TRACKS.filter((t) => t.road !== 'mountain')) {
    const track = new Track(layout);
    // (the walls as buildCorridor lays them, with no flyovers or medians: the browser suite has the real ones)
    track.exD.fill(0);
    track.elevated = new Uint8Array(track.N);
    track.sunk = new Uint8Array(track.N);
    track.divided = new Uint8Array(track.N);
    track.mouth = new Uint8Array(track.N);
    buildCorridor(track);
    const { police, game } = fakeGame({ track });
    police.redLight();
    police.level = 3;
    const pj = { index: 0, s: 0, d: 0, y: 0 };
    let blocks = 0;
    for (const lite of [false, true]) {
      game.lite = lite;
      for (let s = 50; s < track.length; s += track.length / 12) {
        if (!police._roadblockSpot(s)) continue;
        const plan = police._planRoadblock(s);
        if (!plan) continue;
        assert.ok(police._putRoadblock(s, plan), layout.id);
        blocks++;
        for (const u of police.roadblock.units) {
          const f = [Math.sin(u.heading), Math.cos(u.heading)];
          const r = [Math.cos(u.heading), -Math.sin(u.heading)];
          for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            const x = u.pos.x + f[0] * a * 2.23 + r[0] * b * 1.0;
            const z = u.pos.z + f[1] * a * 2.23 + r[1] * b * 1.0;
            track.project(x, z, -1, pj);
            const wall = (pj.d < 0 ? track.wallL : track.wallR)[pj.index];
            assert.ok(Math.abs(pj.d) <= wall + 0.02, `${layout.id} at ${s.toFixed(0)}: a corner ${Math.abs(pj.d).toFixed(2)} m out, the wall at ${wall.toFixed(2)}`);
          }
        }
        for (const u of [...police.roadblock.units]) police._release(u);
        police._clearRoadblock();
      }
    }
    assert.ok(blocks > 0, `${layout.id}: somewhere for a roadblock`);
  }
});

test('a rival jammed at a roadblock comes out the far side of the gap, its lap count intact', () => {
  const { track, game } = fakeGame();
  track.blockade = { s: 900, d: 1.5 };
  const r = new Vehicle({ track, livery: LIVERIES[1], model: {} });
  r.syncModel = () => {};
  r.place(895, -2);
  r.progress = 5000;
  const ai = new AIDriver(r, track, game.racing, () => 0.5, 'normal');
  ai.stuckTime = 2.6; // (it has been stuck a while, and still is)
  r.vx = r.vz = 0;
  r.speed = 0;
  ai.update(1 / 60, [r], null);
  assert.ok(track.deltaS(900, r.proj.s) > 5, 'through');
  assert.ok(Math.abs(r.proj.d - 1.5) < 0.05, 'in line with the gap');
  assert.ok(Math.abs(r.progress - (5000 + 12)) < 0.5, 'the distance it was moved counts');
  // with no roadblock up, a rescue stays where it is
  track.blockade = null;
  const was = r.proj.s;
  const prog = r.progress;
  ai.stuckTime = 2.6;
  ai.update(1 / 60, [r], null);
  assert.ok(Math.abs(track.deltaS(was, r.proj.s)) < 0.1);
  assert.equal(r.progress, prog);
});

test('units still pulling over turn back when a new chase starts', () => {
  const { police, p } = fakeGame();
  police.redLight();
  const u = police._place('jeep', p.proj.s + 6, 2, 0);
  police._end();
  assert.equal(u.mode, 'leave');
  assert.equal(u.siren, false);
  police.heat = 0;
  police.t += 5;
  police.redLight();
  assert.equal(u.mode, 'pursue');
  assert.equal(u.siren, true);
});

test('a unit driving into the player costs them speed and knocks their nose off line; by the difficulty', () => {
  const shove = (difficulty) => {
    const { police, p } = fakeGame({ difficulty });
    const h = p.heading;
    p.vx = Math.sin(h) * 30;
    p.vz = Math.cos(h) * 30;
    // on the player's rear left quarter, coming up faster
    const u = police._place('jeep', p.proj.s - 3, -1.2, 0);
    u.vx = Math.sin(h) * 34;
    u.vz = Math.cos(h) * 34;
    police.checkHits([{ a: u, b: p, imp: 5 }]);
    const lost = 30 - p.speedAbs;
    const turn = p.heading - h;
    police.checkHits([{ a: u, b: p, imp: 5 }]);
    assert.equal(p.speedAbs, 30 - lost, 'one shove, not one per contact');
    return { lost, turn };
  };
  const easy = shove('easy');
  const hard = shove('hard');
  assert.ok(easy.lost > 0 && hard.lost > easy.lost);
  // a push on the rear left swings the tail right, the nose left (heading up)
  assert.ok(hard.turn > easy.turn && easy.turn > 0);
});

test('the analytics hear of a chase, a getaway and an arrest, with the heat and the difficulty', () => {
  const heard = [];
  const track = new Track(TRACKS[1]);
  const { game, p } = fakeGame({ track });
  const police = new Police(game, { build: fakeModel, report: (e, params) => heard.push([e, params]) });
  police.cfg = { ...police.cfg, units: 0 };
  police.smash({ kind: 'signal' });
  police.smash({ kind: 'signal' });
  assert.deepEqual(heard[0], ['police_chase', { level: 1, difficulty: 'normal', cause: 'heat' }]);
  police._place('jeep', p.proj.s - 400, 0, 0);
  police.alert = 0;
  run(police, POLICE.normal.escape + 1);
  assert.deepEqual(heard[1], ['police_escape', { level: 1, difficulty: 'normal' }]);
  police.t += 5;
  police.redLight();
  assert.equal(heard[2][1].cause, 'red_light');
  police._caught();
  assert.equal(heard[3][0], 'police_busted');
});

test('an online race whose server says nothing of passing police round has none', () => {
  const { police } = fakeGame({ net: { id: 'p1' } });
  police.redLight();
  police.takedown();
  assert.equal(police.enabled, false);
  assert.equal(police.active, false);
  assert.equal(police.heat, 0);
});

test('a unit sees the player down the street, not through the buildings round a corner', () => {
  const track = new Track(TRACKS[1]);
  const { police, p } = fakeGame({ track });
  // a bend the straight line between two points 80 m apart round it leaves the street
  // (a hairpin folds back on itself: across one, the far side is in plain view)
  let bend = -1;
  const at = (s) => track.pointAt(s, 0);
  for (let i = 0; i < track.N && bend < 0; i++) {
    const s = i * track.ds;
    const a = at(s - 40);
    const b = at(s + 40);
    const off = a.clone().lerp(b, 0.5).distanceTo(at(s));
    if (off > 18 && a.distanceTo(b) > 40) bend = i;
  }
  assert.ok(bend >= 0, 'this track has such a bend');
  let straight = 0;
  for (let i = 0; i < track.N; i++) {
    let ok = true;
    for (let k = -80; k <= 10 && ok; k += 5) if (Math.abs(track.curv[track.indexAt((i + k) * track.ds)]) > 1 / 1500) ok = false;
    if (ok) {
      straight = i;
      break;
    }
  }
  const look = (sp, su) => {
    p.place(sp, 0);
    const u = police._place('jeep', su, 0, 0);
    const seen = police._sees(u, p);
    police._release(u);
    return seen;
  };
  const s0 = straight * track.ds;
  assert.equal(look(s0, s0 - 40), true, 'straight road');
  assert.equal(look(s0, s0 - 120), false, 'too far');
  const sb = bend * track.ds;
  assert.equal(look(sb + 40, sb - 40), false, 'round the bend');
});

test('the first signals the pack reaches are green when it gets there; a red counts after a moment', () => {
  const light = (lead) => ({ x: 0, y: 3, z: 0, ry: 0, phase: 17, s: lead, lead, side: -1, arm: { x: 0, y: 5, z: 0 } });
  const sig = new Signals([light(41), light(43), light(420), light(1200)], new THREE.Group(), null);
  sig.restart();
  const at = (t) => {
    sig.clock = 0;
    sig.update(t);
  };
  at(2 + 41 / 26);
  assert.equal(sig.state(0), LAMP.green);
  assert.equal(sig.state(1), sig.state(0), 'both heads at one junction match');
  assert.equal(sig.lights[1].phase, sig.lights[0].phase);
  at(2 + 420 / 26);
  assert.equal(sig.state(2), LAMP.green);
  assert.equal(sig.lights[3].phase, 17, 'far round the lap: its own phase');
  // how long a lamp has been lit
  at(0.1);
  const before = sig.state(3);
  let t = 0;
  while (sig.state(3) === before && t < 30) {
    sig.update(0.05);
    t += 0.05;
  }
  assert.ok(sig.since[3] < 0.06, 'it just changed');
  sig.dark(3, true);
  sig.update(0.05);
  assert.equal(sig.state(3), LAMP.dark);
});

test('the stop line crossed on red is an offence; on amber, a moment after it turned, or in a lane it is not', () => {
  const cross = ({ lamp, since = 2, lane = false }) => {
    const { police, p, game } = fakeGame();
    const sig = new Signals([{ x: 0, y: 3, z: 0, ry: 0, phase: 0, s: 400, lead: 400, side: -1, arm: { x: 0, y: 5, z: 0 } }], new THREE.Group(), null);
    sig.lit[0] = lamp;
    sig.since[0] = since;
    sig.update = () => {};
    game.world.signals = sig;
    p.place(397, 0);
    police.update(1 / 60);
    p.place(401, 0);
    p.vx = Math.sin(p.heading) * 20;
    p.vz = Math.cos(p.heading) * 20;
    p.speed = 20;
    if (lane) p.sc = {};
    police.update(1 / 60);
    return police.active;
  };
  assert.equal(cross({ lamp: LAMP.red }), true);
  assert.equal(cross({ lamp: LAMP.amber }), false);
  assert.equal(cross({ lamp: LAMP.green }), false);
  assert.equal(cross({ lamp: LAMP.red, since: 0.2 }), false, 'it only just went red');
  assert.equal(cross({ lamp: LAMP.red, lane: true }), false);
});

test('a jeep shoves an auto about more than an auto shoves it; a roadblock does not budge', () => {
  const track = new Track(TRACKS[1]);
  const auto = () => {
    const v = new Vehicle({ track, livery: LIVERIES[0], model: {} });
    v.syncModel = () => {};
    v.place(500, 0);
    return v;
  };
  const jeep = () => {
    const u = new PoliceUnit({ track, model: fakeModel('jeep') });
    u.place(500, 0);
    return u;
  };
  // the auto drives into the back of the jeep at 10 m/s
  const a = auto();
  const j = jeep();
  const f = new THREE.Vector3(Math.sin(j.heading), 0, Math.cos(j.heading));
  a.pos.addScaledVector(f, -3.2);
  a.vx = f.x * 10;
  a.vz = f.z * 10;
  collideVehicles([a, j]);
  const da = 10 - (a.vx * f.x + a.vz * f.z);
  const dj = j.vx * f.x + j.vz * f.z;
  assert.ok(da > 0 && dj > 0, 'both feel it');
  assert.ok(da > dj * 1.8, `the light auto takes most of it (${da.toFixed(2)} vs ${dj.toFixed(2)})`);
  // two autos still share it evenly
  const b = auto();
  const c = auto();
  b.pos.addScaledVector(f, -1.4);
  b.vx = f.x * 10;
  b.vz = f.z * 10;
  collideVehicles([b, c]);
  assert.ok(Math.abs(10 - (b.vx * f.x + b.vz * f.z) - (c.vx * f.x + c.vz * f.z)) < 1e-9);
  // a parked roadblock jeep stays put
  const rb = jeep();
  rb.fixed = true;
  const was = rb.pos.clone();
  const d = auto();
  d.pos.addScaledVector(f, -3.2);
  d.vx = f.x * 15;
  d.vz = f.z * 15;
  collideVehicles([d, rb]);
  assert.equal(rb.pos.distanceTo(was), 0);
  assert.equal(rb.vx, 0);
  assert.ok(d.vx * f.x + d.vz * f.z < 15, 'the auto bounces off it');
});

test('caught: the race points are lost and the fine comes off the wallet (never below zero)', () => {
  const saved = new Map();
  const store = (k, v) => (v === undefined ? saved.get(k) ?? null : (saved.set(k, v), v));
  const pr = new Profile(store);
  pr.add(400);
  assert.equal(pr.fine(250), 250);
  assert.equal(pr.points, 150);
  assert.equal(pr.fine(1000), 150, 'only what there is');
  assert.equal(pr.points, 0);
  assert.equal(pr.fine(NaN), 0);

  const r = new RaceRewards({ laps: 3, difficulty: 'normal' });
  r._award('overtake', 120, 'OVERTAKE');
  const sum = r.busted(250, { position: 2, points: 1000 });
  assert.equal(sum.total, 1000, 'a cup bonus still pays');
  assert.equal(sum.fine, 250);
  assert.deepEqual(sum.lines.map((l) => [l.kind, l.points]), [['cup', 1000], ['lost', -120], ['fine', -250]]);
  const esc = new RaceRewards({ laps: 3, difficulty: 'hard' });
  assert.equal(esc.escape(2), Math.round(150 * 3 * 1.5), 'an escape pays by the heat level and the difficulty');
});

test('police are faster than autos, at every difficulty', () => {
  for (const cfg of Object.values(POLICE)) assert.ok(cfg.speed >= 1.1, 'flat out they outrun an auto flat out');
  for (const type of Object.values(UNITS)) {
    assert.ok(type.stats.topSpeed > 1.2 && type.stats.accel > 1.2, 'more engine than any auto');
  }
  // a jeep let off the leash reaches its pursuit speed on the track, well past an auto's top
  const { police, p, track } = fakeGame();
  const u = police._place('jeep', 100, 0, 0);
  p.place(100 + 300, 0);
  police.redLight();
  police.level = 1;
  let best = 0;
  for (let i = 0; i < 25 * 60; i++) {
    police.update(1 / 60);
    for (let k = 0; k < 2; k++) u.step(1 / 120);
    if (track.deltaS(u.proj.s, p.proj.s) < 60) p.place(track.wrapS(u.proj.s + 300), 0);
    best = Math.max(best, u.speedAbs);
  }
  assert.ok(best > 34, `jeep reached ${best.toFixed(1)} m/s (an auto: 32)`);
});

test('the hotter the chase the more they dare, and it is all on their wheels', () => {
  assert.equal(TACTICS.length, Math.max(...Object.values(POLICE).map((c) => c.heat)) + 1);
  for (const key of ['lead', 'drift', 'nitro', 'wheelie', 'slide']) {
    for (let lv = 1; lv < TACTICS.length; lv++) assert.ok(TACTICS[lv][key] >= TACTICS[lv - 1][key], `${key} never falls as heat rises`);
  }
  assert.equal(TACTICS[1].slide, 0, 'heat 1: a patrol doing its job');
  assert.ok(TACTICS[5].drift > 0 && TACTICS[5].slide > 0);
});

test('a police unit never leaves the road: no jumps over a crest, however fast', () => {
  const { police, track } = fakeGame();
  const crest = track.ycurv.findIndex((k) => k < -0.01);
  const u = police._place('jeep', Math.max(0, crest - 30) * track.ds, 0, 0);
  const tx = track.tx[u.proj.index];
  const tz = track.tz[u.proj.index];
  u.vx = tx * 45;
  u.vz = tz * 45;
  for (let i = 0; i < 240; i++) {
    u.controls.throttle = 1;
    u.step(1 / 120);
    assert.equal(u.air, false);
  }
});

test('the squad: ahead of the player it blocks, bikes flank (one each side), the rest shunt', () => {
  const { police, p } = fakeGame();
  police.redLight();
  police.level = 3;
  const s = p.proj.s;
  const ahead = police._place('jeep', s + 12, 0, 20);
  const a = police._place('bike', s - 8, 2, 20);
  const b = police._place('bike', s - 11, 2.5, 20);
  const far = police._place('jeep', s - 40, 0, 20);
  police._formation(p);
  const role = (u) => police.drivers.get(u).role;
  assert.equal(role(ahead), 'cut');
  assert.equal(role(a), 'flank');
  assert.equal(role(b), 'flank');
  assert.equal(police.drivers.get(a).side, -police.drivers.get(b).side, 'one each side');
  assert.equal(role(far), 'ram');
});

test('nobody ahead, hot chase: the nearest jeep goes round to block', () => {
  const { police, p } = fakeGame();
  police.redLight();
  police.level = 3;
  const s = p.proj.s;
  const near = police._place('jeep', s - 10, 0, 20);
  police._place('jeep', s - 30, 1, 20);
  police._place('jeep', s - 50, 2, 20);
  police._formation(p);
  assert.equal(police.drivers.get(near).role, 'cut');
});

// ------------------------------------------------ the squad by difficulty, and its hits
/** A unit of the chase at s, d (m) on the road, doing speed, in pursuit. */
function unitAt(police, kind, s, d, speed) {
  const u = police._place(kind, s, d, speed);
  u.mode = 'pursue';
  return u;
}
const roles = (police) => police.units.map((u) => police.drivers.get(u).role);

test('the squad: always one on the player\'s tail; one round in front only on Normal and Hard, sooner on Hard', () => {
  for (const [difficulty, n, level, front] of [['easy', 2, 2, false], ['normal', 2, 2, false], ['normal', 3, 2, true], ['hard', 2, 1, true]]) {
    const { police, p } = fakeGame({ difficulty });
    police.redLight();
    police.level = level;
    // (all of them behind the player, at different distances)
    for (let k = 0; k < n; k++) unitAt(police, k === 1 ? 'bike' : 'jeep', p.proj.s - 6 - k * 7, k % 2 ? 2 : -2, 20);
    police._formation(p);
    const r = roles(police);
    assert.equal(r.at(-1), 'ram', `${difficulty} ${n}: the rearmost shunts from behind (${r})`);
    assert.equal(r.includes('cut'), front, `${difficulty} ${n} units: one goes round in front? (${r})`);
    if (n >= 2) assert.ok(r.includes('flank') || r.includes('cut'), `someone works the sides or the front (${r})`);
  }
});

test('a hard hit from behind on a fast auto flips it (Hard: easier than Easy); a lighter one spins it or unsettles it', () => {
  const ram = (difficulty, imp, { speed = 28, level = 2, behind = true } = {}) => {
    const { police, p, game } = fakeGame({ difficulty });
    const flips = [];
    game.crashes.flipBy = (v, u, k) => (flips.push(k), true);
    police.redLight();
    police.level = level;
    p.vx = Math.sin(p.heading) * speed;
    p.vz = Math.cos(p.heading) * speed;
    p.speed = speed;
    const u = unitAt(police, 'jeep', p.proj.s + (behind ? -3.6 : 0.2), behind ? 0 : 1.9, speed + imp);
    if (!behind) {
      // (alongside, swinging in towards the auto)
      const n = new THREE.Vector3(p.pos.x - u.pos.x, 0, p.pos.z - u.pos.z).normalize();
      u.vx = p.vx + n.x * imp;
      u.vz = p.vz + n.z * imp;
    }
    police.checkHits([{ a: u, b: p, imp }]);
    return { flipped: flips.length > 0, upset: p.upset, kick: p.yawKick };
  };
  assert.equal(ram('hard', 11).flipped, true, 'Hard: flat out into the back');
  assert.equal(ram('easy', 11).flipped, false, 'Easy: the same hit only shoves');
  assert.equal(ram('easy', 15).flipped, true, 'Easy: only a really hard one');
  assert.equal(ram('normal', 11, { speed: 12 }).flipped, false, 'not on a slow auto');
  assert.equal(ram('normal', 6).flipped, false);
  assert.ok(ram('normal', 6).upset > 0.3, 'a shove unsettles it');
  assert.ok(ram('hard', 5).upset > ram('easy', 5).upset, 'more on Hard');
  const side = ram('hard', 9, { behind: false });
  assert.equal(side.flipped, false, 'from the side: no flip');
  assert.ok(Math.abs(side.kick) > 1, 'but a hard one spins it round');
});

test('one flip, then a while before the next', () => {
  const { police, p, game } = fakeGame({ difficulty: 'hard' });
  const flips = [];
  game.crashes.flipBy = () => (flips.push(1), true);
  police.redLight();
  const hit = () => {
    p.vx = Math.sin(p.heading) * 28;
    p.vz = Math.cos(p.heading) * 28;
    p.speed = 28;
    const u = unitAt(police, 'jeep', p.proj.s - 3.6, 0, 40);
    police.checkHits([{ a: u, b: p, imp: 12 }]);
    police._release(u);
  };
  hit();
  police.t += 3;
  police.cooldown.clear();
  hit();
  assert.equal(flips.length, 1);
  police.t += police.squad.flipCool;
  police.cooldown.clear();
  hit();
  assert.equal(flips.length, 2);
});

test('a unit behind a fast player now and then makes a flat-out run at their back', () => {
  const { police, p } = fakeGame({ difficulty: 'hard' });
  police.redLight();
  police.level = 3;
  p.vx = Math.sin(p.heading) * 26;
  p.vz = Math.cos(p.heading) * 26;
  p.speed = 26;
  const u = unitAt(police, 'jeep', p.proj.s - 16, 0, 26);
  const drv = police.drivers.get(u);
  drv.role = 'ram';
  drv.chargeCool = 0;
  police.formT = 99; // (keep the role)
  let charged = false;
  const ctx = { player: p, top: 40, cruise: 32, pace: 1, others: [p, u], lastSeen: { s: 0, d: 0 }, squeeze: false, regroup: false, tactic: null, charge: 50, flipAt: 9.5 };
  for (let i = 0; i < 30 && !charged; i++) {
    drv.update(1 / 60, ctx);
    charged = drv.chargeT > 0;
  }
  assert.ok(charged, 'it goes for it');
  assert.equal(u.controls.nitro, true, 'on nitro');
  assert.ok(u.skill * PHYS.nitroTop * u.stats.topSpeed > 26 + 9.5, 'fast enough to flip them');
  drv.update(1 / 60, { ...ctx, charge: 0 });
  assert.equal(drv.chargeT, 0, 'and not when the chase says no (a cool-down, a slow auto)');
});

// ------------------------------------------------ boxed in, and turning round
/** The chase with its physics: the player's auto (drive sets its controls), the units, their hits. */
function chase({ game, police, p }, secs, drive = () => {}, each = () => {}) {
  for (let i = 0; i < secs * 120; i++) {
    if (i % 2 === 0) {
      drive(p.controls);
      police.update(1 / 60);
      police.cam();
    }
    p.step(1 / 120);
    police.physics(1 / 120);
    const hits = [];
    collideVehicles(police.traffic, (a, b, imp) => hits.push({ a, b, imp }));
    police.checkHits(hits);
    if (each(i / 120) === false || game.state !== 'race' || busted(police)) break;
  }
}
const busted = (police) => police.caught;
/** Steers the player's auto down the road: way 1 the usual way round the lap, -1 back the other way. */
const pilot = (p, track, way) => (c) => {
  const at = track.pointAt(p.proj.s + way * (10 + Math.abs(p.speed) * 0.4), 0);
  const dx = at.x - p.pos.x;
  const dz = at.z - p.pos.z;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  c.steer = Math.max(-1, Math.min(1, Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz) * 2.2));
  c.throttle = 1;
  c.brake = 0;
};
/** Units round the player's auto, as the box puts them (front, back, a side), already there. */
function boxIn(police, p, which) {
  police.cfg = { ...police.cfg, units: 0 }; // (just these)
  const s = p.proj.s;
  const at = { front: [s + 4.1, 0], back: [s - 4.1, 0], right: [s + 0.4, 2.22], left: [s + 0.4, -2.22] };
  const units = which.map((k) => police._place('jeep', ...at[k], 0));
  police.update(1 / 60); // (they see the player stopped: into the box, a place each)
  return units;
}

test('boxed in, the throttle is no way out: three sides shut, the way it pushes among them, counts as stopped', () => {
  const { police, p } = fakeGame();
  police.redLight();
  boxIn(police, p, ['front', 'back', 'right']);
  assert.ok(police.units.every((u) => u.mode === 'box'));
  assert.equal(police._hemmed(p), true, 'front, back and one side');
  // rolling at a walking pace inside the box (pushing it along): the bar still fills
  for (let t = 0; t < BUST_TIME + 0.2 && !police.caught; t += 1 / 60) {
    p.vx = Math.sin(p.heading) * 5;
    p.vz = Math.cos(p.heading) * 5;
    p.speed = 5;
    police.update(1 / 60);
  }
  assert.equal(police.caught, true, 'caught at 5 m/s, foot down');

  // the way ahead open: it's no box (driving out is getting away, not pushing against them)
  const b = fakeGame();
  b.police.redLight();
  boxIn(b.police, b.p, ['back', 'right', 'left']);
  assert.equal(b.police._hemmed(b.p), false, 'nothing in front');
  for (let t = 0; t < BUST_TIME + 1; t += 1 / 60) {
    b.p.vx = Math.sin(b.p.heading) * 5;
    b.p.vz = Math.cos(b.p.heading) * 5;
    b.p.speed = 5;
    b.police.update(1 / 60);
  }
  assert.equal(b.police.bust, 0);
  // … but reversing into the one behind with the sides shut, it is
  b.p.speed = -2;
  assert.equal(b.police._hemmed(b.p), true);
});

test('the box holds: foot down into the jeep in front gets the auto nowhere, and it is caught', () => {
  const sim = fakeGame();
  const { police, p } = sim;
  police.redLight();
  const [front] = boxIn(police, p, ['front', 'back', 'right']);
  chase(sim, 0.5); // (they settle in their places)
  assert.equal(front.fixed, true, 'the jeep in front stands on its brakes');
  const s0 = p.proj.s;
  let maxV = 0;
  chase(sim, BUST_TIME + 1, (c) => {
    c.throttle = 1;
    c.brake = 0;
    c.steer = 0;
  }, () => (maxV = Math.max(maxV, p.speedAbs)));
  assert.equal(police.caught, true, 'caught, foot down all the way');
  assert.ok(sim.track.deltaS(s0, p.proj.s) < 1.5, `it got nowhere (${sim.track.deltaS(s0, p.proj.s).toFixed(2)} m, ${maxV.toFixed(1)} m/s at most)`);

  // all four sides shut, the jeep in front a little off its line: no squeezing round
  // its corner flat out, whichever way it steers
  const askew = fakeGame();
  askew.police.redLight();
  const [front2] = boxIn(askew.police, askew.p, ['front', 'back', 'right', 'left']);
  chase(askew, 0.5);
  front2.pos.addScaledVector(new THREE.Vector3(Math.cos(front2.heading), 0, -Math.sin(front2.heading)), 0.5);
  let fast = 0;
  chase(askew, BUST_TIME + 1, (c) => {
    c.throttle = 1;
    c.brake = 0;
    c.steer = 0.3;
  }, () => (fast = Math.max(fast, askew.p.speedAbs)));
  assert.equal(askew.police.caught, true, `wedged in, it creeps (${fast.toFixed(1)} m/s at most) and is caught`);

  // a gap in front: foot down and away
  const open = fakeGame();
  open.police.redLight();
  boxIn(open.police, open.p, ['back', 'right', 'left']);
  chase(open, 0.5);
  const o0 = open.p.proj.s;
  chase(open, 4, (c) => {
    c.throttle = 1;
    c.brake = 0;
    c.steer = 0;
  });
  assert.equal(open.police.caught, false);
  assert.ok(open.track.deltaS(o0, open.p.proj.s) > 15, `off it goes (${open.track.deltaS(o0, open.p.proj.s).toFixed(1)} m, ${open.p.speedAbs.toFixed(1)} m/s)`);
  assert.ok(open.police.units.every((u) => !u.fixed), 'and the units let go of the road');
});

test('turning round and driving back the wrong way is no way out: the chase turns round with the player', () => {
  const sim = fakeGame({ difficulty: 'normal' });
  const { police, p, track, escaped } = sim;
  const v = 22;
  p.vx = Math.sin(p.heading) * v;
  p.vz = Math.cos(p.heading) * v;
  p.speed = v;
  police.redLight();
  police.cfg = { ...police.cfg, units: 0 };
  // (two units ahead, blocking: the player turns round to get away from them)
  const units = [police._place('jeep', p.proj.s + 22, -1.5, 18), police._place('jeep', p.proj.s + 32, 1.5, 18)];
  chase(sim, 2, pilot(p, track, 1));
  assert.equal(police.dir, 1);
  // round it goes: a handbrake turn, as near as matters
  p.heading += Math.PI;
  p.vx = -p.vx * 0.4;
  p.vz = -p.vz * 0.4;
  p.speed = v * 0.4;
  const heads = (u) => Math.sin(u.heading) * track.tx[u.proj.index] + Math.cos(u.heading) * track.tz[u.proj.index];
  let wrongSince = null;
  let turnedAfter = null;
  let roundAt = null;
  let closest = Infinity;
  chase(sim, 30, pilot(p, track, -1), (t) => {
    if (police.dir === 1) wrongSince = police._along(p) < -4 ? (wrongSince ?? t) : null;
    else if (turnedAfter === null) turnedAfter = t - wrongSince;
    if (roundAt === null && police.dir === -1 && units.every((u) => heads(u) < -0.5)) roundAt = t;
    if (t > 15) closest = Math.min(closest, ...units.map((u) => u.pos.distanceTo(p.pos)));
  });
  assert.ok(turnedAfter !== null && turnedAfter < 1, `the chase turns round with them (${turnedAfter?.toFixed(2)} s after)`);
  assert.ok(roundAt !== null && roundAt < 6, `the units turn round on the road (${roundAt?.toFixed(1)} s)`);
  assert.ok(police._along(p) < -20, 'the player is flat out the wrong way');
  assert.deepEqual(escaped, [], 'no getaway');
  assert.equal(police.active, true);
  assert.ok(closest < POLICE.normal.sight, `and they're on their tail (${closest.toFixed(0)} m)`);
});

test('a unit that pulled up well beyond a stopped player backs down the road into the box: never a stand-off', () => {
  for (const ahead of [13.5, 30, 50]) {
    const sim = fakeGame({ difficulty: 'easy' });
    const { police, p, track, busted } = sim;
    police.redLight();
    police.spawnT = 1e9; // (just this one)
    const u = police._place('jeep', p.proj.s + ahead, 0.5, 0);
    let reversed = 0;
    chase(sim, 20, () => {}, () => {
      reversed = Math.min(reversed, u.speed);
    });
    assert.equal(busted.length, 1, `caught, with the only unit ${ahead} m up the road`);
    assert.ok(reversed < -3, `it backed down the road (${reversed.toFixed(1)} m/s)`);
    assert.ok(track.deltaS(p.proj.s, u.proj.s) > 0, 'into the place in front');
  }
});

test('a unit spun round, facing the stopped player (or away from them), still comes into the box', () => {
  for (const ahead of [9, 16, -12, -30]) {
    const sim = fakeGame({ difficulty: 'easy' });
    const { police, p, busted } = sim;
    police.redLight();
    police.spawnT = 1e9;
    police._turnRound(police._place('jeep', p.proj.s + ahead, 1.5, 0));
    chase(sim, 20);
    assert.equal(busted.length, 1, `spun round ${ahead} m from them`);
  }
});

test('in its place in front on a tight bend, a unit is on the player, a little further off in a straight line or not', () => {
  // (New Delhi Station's 23 m bend, the auto stopped against the inside; the place is
  // 4.1 m on along the road, more than Easy's 5.5 m away in a line once it's stopped in it)
  const sim = fakeGame({ difficulty: 'easy', track: new Track(TRACKS.find((t) => t.id === 'cp')) });
  const { police, p, busted } = sim;
  p.place(600, -4.5);
  police.cam();
  police.redLight();
  police.spawnT = 1e9;
  // (before the fix it went round, lined up, stood in its place 5.9 m off and stayed there)
  police._place('jeep', 570, -3, 0);
  chase(sim, 20);
  assert.equal(busted.length, 1);
});

// ------------------------------------------- an auto stopped in the unit's way
test('a unit gets past an auto stopped in its way that nothing can shove (a friend\'s, online): nose to tail, two side by side on the grid, by a wall, alongside; every track', () => {
  // [m behind it, m beside it, m/s, yaw, a second auto beside the first, the auto by the wall]
  const ways = { stopped: [5.5, 0, 0, 0], nose: [3.4, 0, 0, 0], beside: [0.3, 2.05, 0, 0], grid: [6, 0, 0, 0, true], wall: [4, 0, 0, -0.35, false, true] };
  const stuck = [];
  for (const layout of CITY_TRACKS) { // (no police in an event's fight)
    const track = new Track(layout);
    for (const [way, [back, beside, v0, yaw, pair, atWall]] of Object.entries(ways)) {
      for (const k of [0, 1]) {
        for (const off of [-1.5, 1.5]) {
          // (on the race's own road: a sprint's hidden end is closed, nothing goes there;
          // and off a narrow bridge's deck, where two autos abreast leave no room to get by)
          let s0 = track.raceLength * (k + 0.37) / 2;
          while (track.hwAt(track.indexAt(s0 - 10)) < 4 || track.hwAt(track.indexAt(s0 + 10)) < 4) s0 += 10;
          const { game, p, police } = fakeGame({ track });
          p.place(s0 + 40, 0);
          const wall = track.wallL ? Math.min(track.wallL[track.indexAt(s0)], track.wallR[track.indexAt(s0)]) : track.hwAt(track.indexAt(s0));
          const d = atWall ? Math.sign(off) * (wall - 1.1) : off;
          const parkAt = (sd) => {
            const v = new Vehicle({ track, livery: LIVERIES[1], model: {} });
            v.syncModel = () => {};
            v.place(s0, sd);
            v.remote = true; // (a friend's auto: only their browser moves it)
            game.vehicles.push(v);
            return v;
          };
          const f = parkAt(d);
          if (pair) parkAt(d > 0 ? d - 2.5 : d + 2.5);
          police.redLight();
          police.cfg = { ...police.cfg, units: 0 };
          police.formT = 1e9;
          const u = unitAt(police, 'jeep', s0 - back, Math.max(-wall + 1.1, Math.min(wall - 1.1, d + (d > 0 ? -beside : beside))), v0);
          if (yaw) u.heading += Math.sign(d) * yaw;
          police.drivers.get(u).role = 'ram';
          police.traffic = [...game.vehicles, ...police.units];
          let past = false;
          chase({ game, police, p }, 10, pilot(p, track, 1), () => {
            past = track.deltaS(f.proj.s, u.proj.s) > 8;
            return !past && police.units.includes(u);
          });
          if (!past) stuck.push(`${layout.id} ${way} at ${s0.toFixed(0)} m, ${d.toFixed(1)} across: ${track.deltaS(f.proj.s, u.proj.s).toFixed(1)} m past it`);
        }
      }
    }
  }
  assert.deepEqual(stuck, []);
});
