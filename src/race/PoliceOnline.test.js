import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { Vehicle, collideVehicles } from '../vehicles/Vehicle.js';
import { RacingData } from '../vehicles/AIDriver.js';
import { LIVERIES } from '../vehicles/liveries.js';
import { Police, POLICE, SQUAD, BUST_TIME, ONLINE_UNITS, onlinePolice, UFLAG, RED_LEVEL_EVERY } from './Police.js';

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

/**
 * One racer's browser in an online race (racer p1): their own auto, friends'
 * autos (moved by poses, as RemoteDriver would), and the room (what the police
 * send goes into `sent`).
 */
function onlineGame({ difficulty = 'easy', features = ['crash', 'wreck', 'police'], track = new Track(TRACKS[1]), friends = { p2: 60 } } = {}) {
  const auto = (i, s, d) => {
    const v = new Vehicle({ track, livery: LIVERIES[i], model: {}, isPlayer: true });
    v.syncModel = () => {};
    v.place(s, d);
    return v;
  };
  const p = auto(0, 300, 0);
  const byPid = new Map([['p1', p]]);
  Object.entries(friends).forEach(([pid, ahead], i) => {
    const v = auto(i + 1, 300 + ahead, 2);
    v.remote = true;
    v.name = `Friend ${pid}`;
    byPid.set(pid, v);
  });
  const sink = new Proxy({}, { get: () => () => {} });
  const sent = [];
  const notes = [];
  const busted = [];
  const heard = [];
  const clock = { now: 100000 };
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 2000);
  const game = {
    scene: new THREE.Scene(),
    track,
    racing: new RacingData(track),
    player: p,
    vehicles: [...byPid.values()],
    settings: { difficulty },
    state: 'race',
    lite: false,
    camera,
    world: { signals: null, preset: { beam: 0 } },
    hud: sink,
    policeHud: sink,
    audio: sink,
    haptics: sink,
    particles: sink,
    crashes: { _near: () => ({ vol: 0, pan: 0 }), flipBy: () => false },
    rewards: { escape: () => 0 },
    onBusted: (fine, level) => busted.push({ fine, level }),
    notify: (n) => notes.push(n),
    acc: 0,
    net: { id: 7, byPid, grid: [...byPid.keys()] },
    mp: { me: 'p1', supports: (f) => features.includes(f), serverNow: () => clock.now, cops: (d, to) => sent.push({ d: [...d], to }) },
  };
  const police = new Police(game, { build: fakeModel, report: (e, params) => heard.push([e, params]) });
  police.reset(); // (as Game._startGrid does, the race set up)
  police.cam = () => {
    const f = new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading));
    camera.position.copy(p.pos).addScaledVector(f, -6).add(new THREE.Vector3(0, 2.8, 0));
    camera.lookAt(p.pos.x + f.x * 10, p.pos.y + 1, p.pos.z + f.z * 10);
    camera.updateMatrixWorld();
  };
  police.cam();
  return { game, p, byPid, police, sent, notes, busted, heard, clock, track };
}

/** Game time on, `secs` of it: the race's fixed physics, the police, the collisions (as Game.updateRace). */
function race(sim, secs, drive = () => {}, each = () => {}) {
  const { game, police, p, clock } = sim;
  for (let i = 0; i < secs * 120; i++) {
    clock.now += 1000 / 120;
    if (i % 2 === 0) {
      drive(p.controls);
      police.driveGhosts(1 / 60, clock.now);
      police.update(1 / 60);
      police.cam();
    }
    p.step(1 / 120);
    police.physics(1 / 120);
    const hits = [];
    collideVehicles(police.traffic, (a, b, imp) => hits.push({ a, b, imp }));
    police.checkHits(hits);
    if (each(i / 120) === false || game.state !== 'race' || police.caught) break;
  }
}

/** Steers the player's auto down the road, foot down. */
const pilot = (p, track) => (c) => {
  const at = track.pointAt(p.proj.s + 10 + Math.abs(p.speed) * 0.4, 0);
  const dx = at.x - p.pos.x;
  const dz = at.z - p.pos.z;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  c.steer = Math.max(-1, Math.min(1, Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz) * 2.2));
  c.throttle = 1;
  c.brake = 0;
};

/** A unit as somebody else's browser sends it (_record): at s, d round the lap, going `speed`. */
function unitRec(track, id, kind, s, d, speed, flags = UFLAG.siren, navy = false) {
  const at = track.pointAt(s, d);
  const fr = track.frameAt(s);
  return [id, (kind === 'bike' ? 1 : 0) + (navy ? 2 : 0), at.x, at.y, at.z, fr.heading, fr.tx * speed, fr.tz * speed, 0, 0, flags];
}
const copsMsg = (t, units, state = 1) => [t, state, ...units.flat()];

/**
 * Puts auto v on the road ahead where it's `want` metres (straight line, flat)
 * from the player and every unit of theirs, the nearest of them (a lap can
 * double back on itself: NH-48's does).
 */
function placeAway({ track, p, police }, v, want) {
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  for (let ds = 0; ds < track.length; ds += 1) {
    const s = track.wrapS(p.proj.s + ds);
    const at = track.pointAt(s, 0);
    if (Math.abs(Math.min(flat(at, p.pos), ...police.units.map((u) => flat(at, u.pos))) - want) < 2) {
      v.place(s, 0);
      return;
    }
  }
  throw new Error(`nowhere ${want} m off`);
}

const kinds = (list) => list.map((u) => u.kind).sort();
const roll = (p, speed) => {
  p.vx = Math.sin(p.heading) * speed;
  p.vz = Math.cos(p.heading) * speed;
  p.speed = speed;
};

test('online the case climbs through all five levels whatever the difficulty, each level tougher than the last', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const { police } = onlineGame({ difficulty });
    assert.equal(police.online, true);
    for (let i = 0; i < 12; i++) {
      police.redLight();
      police.t += RED_LEVEL_EVERY.normal; // (online: Normal's, whatever the difficulty)
    }
    assert.equal(police.level, 5, difficulty);
    assert.equal(police.cfg.heat, 5);
  }
  const lv = [1, 2, 3, 4, 5].map((l) => onlinePolice(l));
  // level 1 is single player's Easy, 5 its Hard; 3 is about Normal
  for (const key of ['speed', 'ram', 'sight', 'escape', 'corner', 'catchUp']) {
    assert.equal(lv[0].cfg[key], POLICE.easy[key], key);
    assert.ok(Math.abs(lv[4].cfg[key] - POLICE.hard[key]) < 1e-9, key);
    for (let k = 1; k < 5; k++) assert.ok(lv[k].cfg[key] > lv[k - 1].cfg[key], `${key} rises with the level`);
    assert.ok(Math.abs(lv[2].cfg[key] - POLICE.normal[key]) <= Math.abs(POLICE.hard[key] - POLICE.easy[key]) * 0.15, `${key} at 3 is about Normal`);
  }
  for (let k = 1; k < 5; k++) {
    assert.ok(lv[k].cfg.blockFloor < lv[k - 1].cfg.blockFloor, 'braking in front, down to a slower crawl');
    assert.ok(lv[k].squad.spinAt < lv[k - 1].squad.spinAt && lv[k].squad.upset > lv[k - 1].squad.upset, 'harder hits');
  }
  assert.equal(lv[4].squad.charge, SQUAD.hard.charge);
  assert.deepEqual(lv.map((l) => l.cfg.units), [1, 2, 3, 3, 4], 'fewer units on a low case');
  assert.deepEqual(lv.map((l) => l.squad.cutFrom <= l.cfg.units), [false, false, true, true, true], 'one goes round in front from level 3');
  assert.ok(lv.every((l) => l.cfg.roadblock === 0 && l.cfg.fine === 0), 'no roadblocks across everybody\'s road, no fines');
  for (const plan of ONLINE_UNITS) {
    assert.ok(plan.filter((k) => k === 'jeep').length <= 2 && plan.filter((k) => k === 'bike').length <= 2, 'two jeeps and two bikes at most');
  }
  assert.deepEqual(kinds(ONLINE_UNITS[5].map((kind) => ({ kind }))), ['bike', 'bike', 'jeep', 'jeep'], 'and all four at the top');
});

test('online a chase sends fewer units on a low case, at most two jeeps and two bikes at the top, and no roadblocks', () => {
  const sim = onlineGame();
  const { police, p, track } = sim;
  roll(p, 24);
  police.redLight();
  police.update(1 / 60);
  assert.equal(police.active, true);
  assert.deepEqual(kinds(police.units), ['jeep'], 'level 1: one jeep');
  // (the case gets hot: every unit the top level has comes, and no more)
  police.heat = 5.2;
  police._heatLevel();
  assert.equal(police.level, 5);
  assert.equal(police.cfg.ram, POLICE.hard.ram, 'as hard as the level');
  let most = 0;
  race(sim, 40, pilot(p, track), () => {
    const mine = police.units;
    most = Math.max(most, mine.length);
    assert.ok(mine.filter((u) => u.kind === 'jeep').length <= 2 && mine.filter((u) => u.kind === 'bike').length <= 2, 'never more than two of a kind');
    assert.equal(police.roadblock, null);
  });
  assert.equal(most, 4);
  assert.deepEqual(kinds(police.units.filter((u) => u.mode !== 'leave')), ['bike', 'bike', 'jeep', 'jeep']);
  assert.ok(police.units.every((u) => !u.ghost && !u.remote));
});

test('the units go to the racers near enough to see them, ten a second, and a last word to everybody once they have gone', () => {
  const sim = onlineGame({ friends: { p2: 60, p3: 0 }, track: new Track(TRACKS.find((t) => t.id === 'cp')) }); // (938 m across)
  const { police, p, track, sent, byPid } = sim;
  roll(p, 20);
  placeAway(sim, byPid.get('p3'), 700);
  police.redLight();
  race(sim, 3, pilot(p, track), () => placeAway(sim, byPid.get('p3'), 700));
  const withUnits = sent.filter((m) => m.d.length > 2);
  assert.ok(withUnits.length >= 27 && withUnits.length <= 31, `~10 a second (${withUnits.length} in 3 s)`);
  for (const m of withUnits) {
    assert.deepEqual(m.to, ['p2'], 'only the racer near enough to see them');
    assert.equal((m.d.length - 2) % 11, 0);
    assert.equal(m.d[1], 1, 'the heat level');
  }
  const last = withUnits.at(-1).d;
  const u = police.units.find((x) => x.seed === last[2]);
  assert.equal(u.kind, 'jeep');
  assert.equal(last[3] & 1, 0, 'a jeep');
  assert.ok(Math.hypot(last[4] - u.pos.x, last[6] - u.pos.z) < 0.12 * u.speedAbs + 0.5, 'where it is (a tenth of a second ago at most)');
  assert.ok(last[12] & UFLAG.siren, 'lights and siren');
  // the friend drives off far away: nothing goes to them, until they come back near (with some room to spare)
  const keep = (m) => () => {
    placeAway(sim, byPid.get('p2'), m);
    placeAway(sim, byPid.get('p3'), 700);
  };
  keep(370)(); // (between the two: still near, having been near)
  sent.length = 0;
  race(sim, 1, pilot(p, track), keep(370));
  assert.ok(sent.every((m) => m.to.length === 1 && m.to[0] === 'p2'), 'still sent: having been near, it takes more to be far');
  assert.ok(sent.length >= 4 && sent.length <= 6, `that far off, every other one (${sent.length} in 1 s)`);
  keep(600)();
  sent.length = 0;
  race(sim, 1, pilot(p, track), keep(600));
  assert.equal(sent.length, 0, 'nobody near: nothing sent');
  keep(370)();
  race(sim, 0.5, pilot(p, track), keep(370));
  assert.equal(sent.length, 0, 'nor at that distance, coming back: near again is nearer');
  // the chase over and the units gone: everybody is told, once
  for (const unit of [...police.units]) police._release(unit);
  police.update(1 / 60);
  sim.clock.now += 200;
  police.update(1 / 60);
  sim.clock.now += 200;
  police.update(1 / 60);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].d.length, 2, 'no units');
  assert.equal(sent[0].to, null, 'to everybody, near or not');
});

test('a friend\'s police are drawn where their browser has them, moving on between messages, and go when they do', () => {
  const sim = onlineGame();
  const { police, track, clock, notes } = sim;
  police.onNet('p2', copsMsg(clock.now, [unitRec(track, 0, 'jeep', 350, 0, 20), unitRec(track, 9, 'bike', 345, 2, 20)], 2));
  assert.equal(police.ghosts.size, 2);
  const shown = police.drawn.filter((u) => u.ghost);
  assert.deepEqual(kinds(shown), ['bike', 'jeep']);
  const where = track.pointAt(350, 0);
  assert.ok(shown.find((u) => u.kind === 'jeep').pos.distanceTo(where) < 0.5, 'where their browser has it from the start, not waiting for a frame');
  assert.ok(shown.every((u) => u.remote && u.inUse && police.traffic.includes(u)), 'solid: in the collisions, and steered round');
  assert.equal(police.units.length, 0, 'none of them the player\'s');
  assert.equal(police.active, false, 'and no chase for the player');
  // between two messages they move on (as a friend's auto: RemoteDriver)
  const jeep = shown.find((u) => u.kind === 'jeep');
  police.driveGhosts(1 / 60, clock.now);
  const s0 = jeep.proj.s;
  for (let i = 0; i < 6; i++) police.driveGhosts(1 / 60, (clock.now += 1000 / 60));
  assert.ok(Math.abs(track.deltaS(s0, jeep.proj.s) - 2) < 0.4, `on down the road at their speed (${track.deltaS(s0, jeep.proj.s).toFixed(2)} m)`);
  assert.ok(jeep.siren);
  // on the minimap, every one of them
  assert.equal(police.onMap.length, 2);
  // a unit no longer listed has gone
  police.onNet('p2', copsMsg(clock.now, [unitRec(track, 0, 'jeep', 352, 0, 20)], 2));
  assert.equal(police.ghosts.size, 1);
  assert.equal(police.pool.filter((u) => u.inUse).length, 1, 'its model back in the pool');
  // the friend caught: all theirs go at once, and the player hears why they're off to the start
  police.onNet('p2', [clock.now + 50, 2 + 8]);
  assert.equal(police.ghosts.size, 0);
  assert.ok(police.drawn.every((u) => !u.ghost) && police.traffic.every((v) => !v.ghost));
  assert.match(notes.at(-1).title, /FRIEND P2 BUSTED!/);
  // a racer who went quiet, or left: theirs go too
  police.onNet('p2', copsMsg(clock.now, [unitRec(track, 0, 'jeep', 352, 0, 20)]));
  police.driveGhosts(1 / 60, clock.now + 3500);
  assert.equal(police.ghosts.size, 0, 'quiet for a while: gone');
  police.onNet('p2', copsMsg(clock.now + 3500, [unitRec(track, 0, 'jeep', 352, 0, 20)]));
  police.dropGhosts('p2');
  assert.equal(police.ghosts.size, 0, 'left the race: gone');
});

test('nonsense from the room, or the player\'s own units back, is never drawn', () => {
  const { police, track, clock } = onlineGame();
  const ok = unitRec(track, 0, 'jeep', 350, 0, 20);
  for (const bad of [
    [clock.now], // no state
    [clock.now, 1, ...ok.slice(0, 10)], // a number short
    copsMsg(clock.now, Array(7).fill(ok)), // more than anyone has
    copsMsg(clock.now, [[0, 0, NaN, ...ok.slice(3)]]),
    copsMsg(clock.now, [[0, 0, '12', ...ok.slice(3)]]),
    'nope',
  ]) police.onNet('p2', bad);
  police.onNet('p1', copsMsg(clock.now, [ok])); // (our own, somehow)
  police.onNet('p9', copsMsg(clock.now, [ok])); // (nobody in this race)
  assert.equal(police.ghosts.size, 0);
});

test('the pool keeps two jeeps and two bikes for the player\'s own chase; friends\' police nearest them get the rest', () => {
  const sim = onlineGame({ friends: { p2: 40, p3: 200 } });
  const { police, p, track, clock } = sim;
  assert.deepEqual(police.ghostRoom, { jeep: 5, bike: 3 });
  // eight jeeps after two friends: the five nearest the player are drawn
  const four = (from) => [0, 1, 2, 3].map((k) => unitRec(track, k, 'jeep', from + k * 12, 0, 18));
  police.onNet('p3', copsMsg(clock.now, four(p.proj.s + 210)));
  police.onNet('p2', copsMsg(clock.now, four(p.proj.s + 30)));
  const shown = police.drawn.filter((u) => u.ghost);
  assert.equal(shown.length, 5);
  assert.equal(shown.filter((u) => u.ghost.pid === 'p2').length, 4, 'the nearer friend\'s, all four');
  // the player's own chase at its hottest still gets two of each
  roll(p, 24);
  police.redLight();
  police.heat = 5.2;
  police._heatLevel();
  race(sim, 30, pilot(p, track), () => {
    police.alert = 9; // (no getting away: this is about the units there are to send)
    // (keep the friends' police coming)
    if (Math.round(clock.now) % 100 < 9) {
      police.onNet('p3', copsMsg(clock.now, four(p.proj.s + 210)));
      police.onNet('p2', copsMsg(clock.now, four(p.proj.s + 30)));
    }
  });
  assert.deepEqual(kinds(police.units.filter((u) => u.mode !== 'leave')), ['bike', 'bike', 'jeep', 'jeep']);
  assert.ok(police.pool.filter((u) => u.inUse && u.ghost).length <= 5);
});

test("firing on a friend's police is a case of the player's own: said once, not a round at a time, and opening up again in it is a level", () => {
  const sim = onlineGame();
  const { police, p, track, clock, game } = sim;
  const toasts = [];
  game.hud = new Proxy({ toast: (t) => toasts.push(t) }, { get: (o, k) => o[k] || (() => {}) });
  police.onNet('p2', copsMsg(clock.now, [unitRec(track, 0, 'jeep', p.proj.s + 25, 0, 0)]));
  const ghost = police.drawn.find((u) => u.ghost);
  assert.ok(ghost, "the friend's jeep is here");
  // a two-second burst at it, its rounds landing ten a second
  for (let k = 0; k < 20; k++) {
    police.t += 0.1;
    police.firedOn(ghost);
  }
  assert.equal(police.active, true, "a chase of the player's own");
  assert.equal(police.level, 1);
  assert.deepEqual(toasts, ['SHOTS FIRED AT POLICE!']);
  // a breather, then opening up on them again, in the chase: a level up
  police.t += 6;
  police.firedOn(ghost);
  assert.equal(police.level, 2);
});

test('driving into a friend\'s police in their chase is a case of the player\'s own; one driving into the player is not', () => {
  // the player runs into the back of a friend's jeep, lights on
  const sim = onlineGame();
  const { police, p, track, clock, heard } = sim;
  police.onNet('p2', copsMsg(clock.now, [unitRec(track, 0, 'jeep', p.proj.s + 9, 0, 0)]));
  roll(p, 16);
  race(sim, 1.5, (c) => {
    c.throttle = 1;
    c.steer = 0;
  });
  assert.equal(police.active, true, 'a chase of their own');
  assert.equal(police.level, 1);
  assert.equal(heard.find(([e]) => e === 'police_chase')?.[1].cause, 'obstruct');
  assert.equal(heard[0][1].difficulty, 'online');

  // a friend's jeep (lights on) runs into the back of the player, stopped
  const b = onlineGame();
  b.police.onNet('p2', copsMsg(b.clock.now, [unitRec(b.track, 0, 'jeep', b.p.proj.s - 6, 0, 14)]));
  race(b, 1.5);
  assert.equal(b.police.heat, 0, 'not their doing');
  assert.equal(b.police.active, false);
  assert.equal(b.p.upset, 0, 'and no police shove: they weren\'t after this player');

  // one pulling over after its chase (no lights): a bump, a little heat, no chase
  const c = onlineGame();
  c.police.onNet('p2', copsMsg(c.clock.now, [unitRec(c.track, 0, 'jeep', c.p.proj.s + 9, 0, 0, 0)]));
  roll(c.p, 16);
  race(c, 1.5, (ctl) => {
    ctl.throttle = 1;
    ctl.steer = 0;
  });
  assert.equal(c.police.active, false);
  assert.ok(c.police.heat > 0.2 && c.police.heat < 0.5);
});

test('a friend\'s police all round the player do not arrest them: only their own can', () => {
  const sim = onlineGame();
  const { police, p, track, clock, busted } = sim;
  police.redLight(); // (a chase of their own…)
  police.spawnT = 1e9; // (… with none of their own units turning up)
  const s = p.proj.s;
  const box = () => police.onNet('p2', copsMsg(clock.now, [unitRec(track, 0, 'jeep', s + 4.1, 0, 0), unitRec(track, 1, 'jeep', s - 4.1, 0, 0), unitRec(track, 2, 'jeep', s + 0.4, 2.3, 0)]));
  box();
  race(sim, 6, () => {}, (t) => {
    if (Math.round(t * 120) % 12 === 0) box();
  });
  assert.equal(police.hemmed, false);
  assert.equal(police.bust, 0);
  assert.deepEqual(busted, []);
});

test('caught online: no fine, everybody else\'s road cleared of the units at once, then a clean sheet (friends\' police stay)', () => {
  const sim = onlineGame();
  const { police, p, track, clock, sent, busted } = sim;
  const theirs = () => police.onNet('p2', copsMsg(clock.now, [unitRec(track, 0, 'jeep', p.proj.s + 60, 0, 10)]));
  theirs();
  police.redLight();
  police.spawnT = 1e9;
  const u = police._place('jeep', p.proj.s - 4.5, 0.5, 0);
  race(sim, BUST_TIME + 1.5, () => {}, (t) => {
    if (Math.round(t * 120) % 12 === 0) theirs();
  });
  assert.deepEqual(busted, [{ fine: 0, level: 1 }]);
  const word = sent.at(-1);
  assert.deepEqual(word.d.slice(1), [1 + 8], 'caught, at heat 1, no units');
  assert.equal(word.to, null, 'to everybody');
  // the arrest plays out on this screen only: nothing more goes out
  sent.length = 0;
  for (let i = 0; i < 60; i++) {
    clock.now += 1000 / 60;
    police.update(1 / 60);
    if (i % 6 === 0) theirs();
  }
  assert.equal(sent.length, 0);
  assert.ok(u.inUse, 'the unit still there, for the arrest');
  // back to the start (Game._backToStart): no chase, no heat, a level-1 police
  police.afterBust();
  assert.equal(police.units.length, 0);
  assert.equal(police.caught, false);
  assert.equal(police.active, false);
  assert.equal(police.heat, 0);
  assert.equal(police.cfg.ram, POLICE.easy.ram);
  assert.equal(police.ghosts.size, 1, 'the friend\'s chase goes on');
  assert.ok(police.traffic.some((v) => v.ghost));
  police.redLight();
  assert.equal(police.active, true, 'and a new case starts like any other');
});

test('online with a server that can\'t pass police round, there are none', () => {
  const { police } = onlineGame({ features: ['crash', 'wreck'] });
  police.redLight();
  assert.equal(police.online, false);
  assert.equal(police.enabled, false);
  assert.equal(police.active, false);
});

test('online at heat 1, the one jeep that stopped up the road from a stopped racer comes back and makes the arrest', () => {
  // (the stand-off seen online: one unit, 13 m beyond the auto, the two of them standing there)
  const sim = onlineGame();
  const { police, p, busted } = sim;
  police.redLight();
  police.spawnT = 1e9;
  police._place('jeep', p.proj.s + 13.5, 1, 0);
  race(sim, 20);
  assert.deepEqual(busted, [{ fine: 0, level: 1 }]);
});
