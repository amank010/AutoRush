import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { Vehicle, collideVehicles } from '../vehicles/Vehicle.js';
import { AIDriver, RacingData } from '../vehicles/AIDriver.js';
import { LIVERIES } from '../vehicles/liveries.js';
import { PoliceUnit, UNITS } from '../vehicles/PoliceUnit.js';
import { Signals, LAMP } from '../world/signals.js';
import { RaceRewards } from '../progress/RaceRewards.js';
import { Profile } from '../progress/Profile.js';
import { Police, POLICE, BUST_TIME, TACTICS } from './Police.js';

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
    crashes: { _near: () => ({ vol: 0, pan: 0 }) },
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
  // in a chase, the next offences push the heat up: two red lights, a level
  b.t += 3;
  b.redLight();
  assert.equal(b.level, 1);
  b.t += 3;
  b.redLight();
  assert.equal(b.level, 2);
  b.takedown();
  assert.equal(b.heat, 2.75);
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
      police.t += 3;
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

test('stopped with the police on you for BUST_TIME: caught, and fined by the heat level', () => {
  const { police, p, busted } = fakeGame();
  police.redLight();
  police.t += 3;
  police.redLight();
  police.t += 3;
  police.redLight(); // heat 2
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
  run(police, BUST_TIME + 0.2);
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

test('online races have no police', () => {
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
