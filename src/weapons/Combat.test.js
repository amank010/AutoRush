import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { Vehicle } from '../vehicles/Vehicle.js';
import { LIVERIES } from '../vehicles/liveries.js';
import { Crashes } from '../race/Crashes.js';
import { CrashBody } from '../vehicles/CrashBody.js';
import { Combat, NET } from './Combat.js';
import { WEAPONS, TOUGH, AUTO_HP, PICKUPS, FLIP_DAMAGE, RIVAL_GUNS, ROADBLOCK_GRENADES, LOB, lobAt, hitChance, damageOf, blastAt, cool, heatUp, onlinePoliceGuns, POLICE_GUNS } from './arsenal.js';
import { Profile, UPGRADES, MAX_LEVEL } from '../progress/Profile.js';
import { RaceRewards } from '../progress/RaceRewards.js';
import { mulberry32 } from '../world/textures.js';
import { calmStretches } from '../race/holdFire.js';

const sink = new Proxy({}, { get: () => () => {} });

/** Just enough of a Game for a fight: a track, a player and two rivals, no police. */
function fakeGame({ net = null, layout = TRACKS[1] } = {}) {
  const track = new Track(layout);
  const auto = (i, isPlayer = false) => {
    const v = new Vehicle({ track, livery: LIVERIES[i], model: {}, isPlayer });
    v.syncModel = () => {};
    v.name = isPlayer ? 'You' : `Rival${i}`;
    return v;
  };
  const p = auto(0, true);
  const a = auto(1);
  const b = auto(2);
  p.place(300, 0);
  a.place(330, 0); // 30 m ahead
  b.place(300, 6); // alongside, well off to the side
  for (const v of [p, a, b]) v.snapRender();
  const events = { wrecked: [], toasts: [], sent: [] };
  const game = {
    scene: new THREE.Scene(),
    post: { params: { vignette: 0, saturation: 1, contrast: 1, warm: 0, flash: 0, flashColor: new THREE.Color(), aberration: 0 } },
    particles: sink,
    audio: sink,
    haptics: sink,
    hud: { toast: (t) => events.toasts.push(t), comic() {} },
    chase: { addShake() {}, look: new THREE.Vector3() },
    camera: new THREE.PerspectiveCamera(),
    rewards: new RaceRewards({ laps: 3, difficulty: 'normal' }),
    settings: { difficulty: 'normal' },
    race: { time: 30 },
    state: 'race',
    width: 800,
    height: 450,
    track,
    player: p,
    vehicles: [p, a, b],
    ai: new Map([[a, { aggression: 0.5, foe: null, calm: false }], [b, { aggression: 0.5, foe: null, calm: false }]]),
    police: { drawn: [], units: [], pool: [], active: false, firedOn() {}, takedown() {}, obstruct() {} },
    input: { fire: false },
    onWrecked: (by) => events.wrecked.push(by),
    net: net && { byPid: new Map([['me', p], ['f1', a]]) },
    mp: net && { me: 'me', supports: (f) => net.includes(f), gun: (d, to) => events.sent.push([d, to]), crash() {}, serverNow: () => 5000 },
    laps: 3,
  };
  game.crashes = new Crashes(game);
  game.rewards.start(game.vehicles, p);
  const combat = new Combat(game);
  game.combat = combat;
  return { game, p, a, b, combat, events };
}

test('the numbers: hits fall off with range and crossing speed, armour and the police shrug damage off', () => {
  assert.equal(hitChance(0.9, 10, 70), 0.9 * (1 - 0.5 * (10 / 70)));
  assert.equal(hitChance(0.9, 80, 70), 0, 'out of range');
  assert.ok(hitChance(0.9, 30, 70, 30) < hitChance(0.9, 30, 70, 0), 'a target crossing fast is harder to hit');
  assert.equal(damageOf(10, { gun: 1.5 }), 15);
  assert.equal(damageOf(10, { armour: 2 }), 5);
  // the user's rule: the police have the most health, and take the least of every hit
  for (const kind of ['jeep', 'bike']) {
    assert.ok(TOUGH[kind].hp > TOUGH.auto.hp, kind);
    assert.ok(TOUGH[kind].taken < 0.5, kind);
  }
  assert.equal(blastAt(40, 6, 0), 40);
  assert.equal(blastAt(40, 6, 6), 0);
  assert.ok(blastAt(40, 6, 3) > 0 && blastAt(40, 6, 3) < 40);
  // online, the police shoot harder level by level, as they chase harder
  assert.deepEqual(onlinePoliceGuns(1), POLICE_GUNS.easy);
  assert.ok(onlinePoliceGuns(5).acc > onlinePoliceGuns(3).acc && onlinePoliceGuns(3).acc > onlinePoliceGuns(1).acc);
});

test('the guns heat up, overheat, and only fire again once they have cooled', () => {
  const arms = { heat: 0, hot: false };
  let rounds = 0;
  while (!arms.hot && rounds < 100) {
    heatUp(arms);
    rounds++;
  }
  assert.ok(rounds > 20 && rounds < 40, `overheats after ${rounds} rounds`);
  assert.equal(cool(arms, 0.1, true), false, 'still too hot to fire');
  let t = 0;
  while (!cool(arms, 0.05, true) && t < 10) t += 0.05;
  assert.ok(t > 0.8 && t < 3, `back in ${t.toFixed(2)} s`);
});

test('every vehicle starts at full health with plain guns; the police are the toughest', () => {
  const { p, a, combat } = fakeGame();
  assert.equal(p.hp, AUTO_HP);
  assert.equal(a.hpMax, AUTO_HP);
  assert.equal(p.arms.weapon, 'mg');
  const jeep = { kind: 'jeep', model: {} };
  combat.arm(jeep);
  assert.equal(jeep.hp, TOUGH.jeep.hp);
});

test('the guns lock on to what is ahead in their cone, not what is off to the side, behind, or out of range', () => {
  const { p, a, b, combat } = fakeGame();
  assert.equal(combat._aim(p, WEAPONS.mg.cone, WEAPONS.mg.range), a, 'the auto straight ahead');
  // b is alongside, 6 m out: far outside a narrow cone
  assert.equal(combat._aim(p, 0.2, 80, (o) => o !== a), null);
  // too far for the guns, close enough for the rifle (the user's call: an auto's guns reach no further than this)
  assert.ok(WEAPONS.mg.range <= 50 && WEAPONS.rifle.range <= 75, 'short ranges');
  a.place(300 + 60, 0);
  a.snapRender();
  assert.equal(combat._aim(p, WEAPONS.mg.cone, WEAPONS.mg.range), null);
  assert.equal(combat._aim(p, WEAPONS.rifle.cone, WEAPONS.rifle.range), a);
  // not across a flyover
  a.place(330, 0);
  a.pos.y += 8;
  assert.equal(combat._aim(p, WEAPONS.mg.cone, WEAPONS.mg.range), null);
});

test('a hit comes off the health: harder with the gun upgrade, softer with the armour', () => {
  const { p, a, combat } = fakeGame();
  combat._hit(a, 10, p, 'mg', a.pos.clone(), p.pos);
  assert.equal(a.hp, AUTO_HP - 10);
  p.stats = { ...p.stats, gun: 1.5 };
  combat._hit(a, 10, p, 'mg', a.pos.clone(), p.pos);
  assert.equal(a.hp, AUTO_HP - 10 - 15, 'the player’s upgraded guns hit harder');
  p.stats = { ...p.stats, armour: 2 };
  combat._hit(p, 10, a, 'mg', p.pos.clone(), a.pos);
  assert.equal(p.hp, AUTO_HP - 5, 'and the armour halves what a rival’s round does');
  assert.ok(combat.hitFlash > 0, 'the screen flashes');
});

test('at no health a rival flips and burns, the player is paid for it, and later it is patched up and races on', () => {
  const { game, p, a, combat } = fakeGame();
  a.hp = 3;
  combat._hit(a, 10, p, 'mg', a.pos.clone(), p.pos);
  assert.equal(a.hp, 0);
  assert.ok(a.crash, 'over it goes');
  assert.equal(a.crash.hold, true, 'and it stays down while it burns');
  assert.ok(a.wrecked > 0);
  assert.equal(game.rewards.tally.get('wreck')?.count, 1, 'WRECKED! pays');
  assert.equal(combat._aim(p, 0.6, 80, (o) => o === a), null, 'a wreck is no target');
  // burn it out and let it get up
  for (let i = 0; i < 120 * 14 && (a.crash || a.wrecked); i++) {
    if (a.crash) a.crash.step(1 / 120);
    if (a.crash?.done) a.endCrash();
    combat._burn(1 / 120);
  }
  assert.equal(a.crash, null, 'back on its wheels');
  assert.equal(a.wrecked, 0);
  assert.equal(a.hp, AUTO_HP, 'mended');
});

test('the player out of health: wrecked (the race is over), flipped and held down', () => {
  const { p, a, combat, events } = fakeGame();
  combat._hit(p, 200, a, 'rocket', p.pos.clone(), a.pos);
  assert.equal(p.hp, 0);
  assert.ok(p.crash);
  assert.equal(p.crash.hold, true);
  assert.deepEqual(events.wrecked, [a]);
  // it never gets up by itself (the game ends the race, or online sends it back to the start)
  for (let i = 0; i < 120 * 12; i++) {
    p.crash.step(1 / 120);
    combat._burn(1 / 120);
  }
  assert.ok(p.crash && !p.crash.done);
  combat.mend(p);
  assert.equal(p.hp, AUTO_HP);
  assert.equal(p.crash.hold, false);
});

test('the player’s auto going over costs it health, harder the harder the crash, and at none it’s wrecked where it lies', () => {
  const { game, p, a, events } = fakeGame();
  const flip = (closing) => {
    if (p.crash) p.endCrash();
    game.crashes._start(p, CrashBody.launch(p, a, closing, Math.random), { striker: a, closing });
  };
  flip(10);
  const slow = AUTO_HP - p.hp;
  assert.equal(slow, FLIP_DAMAGE.base + 10 * FLIP_DAMAGE.perMs);
  const before = p.hp;
  flip(30);
  assert.equal(before - p.hp, FLIP_DAMAGE.max, 'flat out: the most a flip takes');
  // armour takes the edge off it
  p.stats = { ...p.stats, armour: 2 };
  const was = p.hp;
  flip(10);
  assert.equal(was - p.hp, slow / 2);
  // a rival going over isn't hurt by it (the user asked for the player's)
  const hp = a.hp;
  game.crashes._start(a, CrashBody.launch(a, p, 20, Math.random), { striker: p, closing: 20 });
  assert.equal(a.hp, hp);
  // the last of it: wrecked, held down, the race over
  p.hp = 5;
  flip(15);
  assert.equal(p.hp, 0);
  assert.ok(p.wrecked > 0);
  assert.equal(p.crash.hold, true);
  assert.deepEqual(events.wrecked, [a]);
});

test('the police take a fraction of each hit; shot to nothing a unit drops out (it never flips)', () => {
  const { game, p, combat } = fakeGame();
  const knocked = [];
  game.police.knockedOut = (u) => knocked.push(u);
  const u = new Vehicle({ track: game.track, livery: LIVERIES[3], model: {} });
  Object.assign(u, { police: true, kind: 'jeep', syncModel() {} });
  combat.arm(u);
  combat._hit(u, 100, p, 'rocket', u.pos.clone(), p.pos);
  assert.equal(u.hp, TOUGH.jeep.hp - 100 * TOUGH.jeep.taken);
  u.hp = 1;
  combat._hit(u, 100, p, 'rocket', u.pos.clone(), p.pos);
  assert.deepEqual(knocked, [u]);
  assert.equal(u.crash, null, 'no flip');
  assert.equal(game.rewards.tally.get('copDown')?.count, 1);
});

test('the police open fire as soon as a chase is on, whether or not the player fired first', () => {
  const { game, combat } = fakeGame();
  const u = new Vehicle({ track: game.track, livery: LIVERIES[3], model: {} });
  Object.assign(u, { police: true, kind: 'jeep', mode: 'pursue', spinT: 0, parked: false, syncModel() {}, guns: { muzzles: [new THREE.Vector3(0.9, 1.2, 1.8), new THREE.Vector3(-0.9, 1.2, 1.8)], kick() {}, update() {} } });
  u.place(280, 0); // 20 m behind, pointing at the player
  u.snapRender();
  combat.arm(u);
  Object.assign(game.police, { units: [u], drawn: [u], active: false, online: false, level: 2, _sees: () => true });
  const shots = () => {
    let n = 0;
    for (let i = 0; i < 600; i++) {
      combat._policeGuns(1 / 60);
      if (u.arms.trigger) n++;
    }
    return n;
  };
  assert.equal(shots(), 0, 'no chase, no shooting');
  game.police.active = true; // a red light jumped, say: nobody has fired a shot
  const fired = shots();
  assert.ok(fired > 60, `a chase: they open fire (${fired} frames)`);
});

test('a police motorbike has no guns of its own: its rider raises a pistol, where his arm can reach', () => {
  const { game, combat } = fakeGame();
  const u = new Vehicle({ track: game.track, livery: LIVERIES[3], model: {} });
  let reach = true;
  const rig = {
    weapon: 'pistol',
    side: 0,
    inArc: false,
    aimAt() {
      this.inArc = reach;
    },
    muzzle: (out) => out.copy(u.pos).add(new THREE.Vector3(-0.3, 1.3, 0.6)),
    update() {},
  };
  Object.assign(u, { police: true, kind: 'bike', mode: 'pursue', spinT: 0, parked: false, syncModel() {}, guns: null, model: { gunner: rig } });
  u.place(285, 0); // 15 m behind the player
  u.snapRender();
  combat.arm(u);
  Object.assign(game.police, { units: [u], drawn: [u], active: true, online: false, level: 2, _sees: () => true });
  let shots = 0;
  const fire = combat._gunner.bind(combat);
  combat._gunner = (...args) => {
    shots++;
    fire(...args);
  };
  const run = () => {
    for (let i = 0; i < 60 * 10; i++) {
      combat._policeGuns(1 / 60);
      rig.out = rig.want; // (his arm up at once)
      assert.equal(u.arms.trigger, false, 'nothing mounted on the bike fires');
    }
  };
  run();
  assert.ok(shots > 20, `his hand up, the pistol going (${shots} frames)`);
  // the player where he can't point (right behind him, say): his hand stays on the bars
  reach = false;
  shots = 0;
  run();
  assert.equal(rig.want, 0);
  assert.equal(shots, 0);
});

test('only the nearest few police units fire at once; the rest of the squad drives', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    const { game, combat } = fakeGame();
    game.settings.difficulty = diff;
    const units = [270, 280, 290].map((s) => {
      const u = new Vehicle({ track: game.track, livery: LIVERIES[3], model: {} });
      Object.assign(u, { police: true, kind: 'jeep', mode: 'pursue', spinT: 0, parked: false, syncModel() {}, guns: { muzzles: [new THREE.Vector3(0.9, 1.2, 1.8), new THREE.Vector3(-0.9, 1.2, 1.8)], kick() {}, update() {} } });
      u.place(s, 0); // all in a line behind the player, all with it dead ahead
      u.snapRender();
      combat.arm(u);
      return u;
    });
    Object.assign(game.police, { units, drawn: units, active: true, online: false, level: 3, _sees: () => true });
    let most = 0;
    let farthest = 0;
    for (let i = 0; i < 60 * 20; i++) {
      combat._policeGuns(1 / 60);
      most = Math.max(most, units.filter((u) => u.arms.trigger).length);
      if (units[0].arms.trigger) farthest++;
    }
    assert.equal(most, POLICE_GUNS[diff].shooters, `${diff}: ${most} at once`);
    if (POLICE_GUNS[diff].shooters < units.length) assert.equal(farthest, 0, `${diff}: the one furthest back holds its fire`);
  }
});

test('a lobbed grenade comes down where the player will be by then; a fast auto getting away outruns it', () => {
  const at = new THREE.Vector3();
  const from = new THREE.Vector3(0, 1.7, 0);
  // (a target going straight at a steady speed: where it is in t s)
  const going = (z, vz) => (t, out) => out.set(0, 0, z + vz * t);
  // coming up the road at 20 m/s, 60 m out
  const t = lobAt(from, going(60, -20), 40, at);
  assert.ok(t >= LOB.min && t <= LOB.max, `${t} s`);
  assert.ok(Math.abs(at.z - (60 - 20 * t)) < 1e-9, 'where it will be');
  assert.ok(Math.abs(t - (LOB.s0 + at.z / LOB.perS)) < 1e-4, 'longer throws hang longer: a lob');
  assert.equal(lobAt(from, going(130, -20), 40, at), 0, 'out of reach');
  // getting away: slowly, within reach; flat out, gone
  assert.ok(lobAt(from, going(6, 12), 44, at) > 0);
  assert.equal(lobAt(from, going(12, 45), 44, at), 0);
  // round a bend: wherever the road takes them is where it comes down
  const bend = (t, out) => out.set(30 * Math.cos(1 - t * 0.6), 0, 30 * Math.sin(1 - t * 0.6));
  const tb = lobAt(from, bend, 44, at);
  assert.ok(tb > 0 && at.distanceTo(bend(tb, new THREE.Vector3())) < 1e-9);
});

test('an officer leads the player along the road, round its bends, not off it in a straight line', () => {
  const { game, p, combat } = fakeGame();
  const tr = game.track;
  // somewhere the road bends
  let s = 0;
  for (let k = 0; k < tr.N && Math.abs(tr.curv[k]) < 1 / 60; k++) s = (k + 1) * tr.ds;
  p.place(s - 10, 1.5);
  const v = 20;
  p.vx = Math.sin(p.heading) * v;
  p.vz = Math.cos(p.heading) * v;
  p.snapRender();
  const there = combat._ahead(1.5, new THREE.Vector3());
  const road = tr.pointAt(p.proj.s + v * 1.5, p.proj.d, new THREE.Vector3());
  assert.ok(there.distanceTo(road) < 0.6, `on the road where they'll be (${there.distanceTo(road).toFixed(2)} m off)`);
  const straight = p.pos.clone().add(new THREE.Vector3(p.vx * 1.5, 0, p.vz * 1.5));
  assert.ok(straight.distanceTo(road) > 2, 'which a straight line would miss');
});

test('a roadblock lobs grenades at the player coming up to it and getting away past it; they hurt the player alone', () => {
  const random = Math.random;
  try {
    for (const diff of ['normal', 'hard']) for (const seed of [11, 23, 37]) drive(diff, seed);
  } finally {
    Math.random = random;
  }
  function drive(diff, seed) {
    Math.random = mulberry32(seed); // (where each one lands, a little off the mark: the same every run)
    const { game, p, a, b, combat } = fakeGame();
    game.settings.difficulty = diff;
    for (const v of [a, b]) game.ai.get(v).calm = true; // (the rivals' own guns quiet: this is about the grenades)
    const tr = game.track;
    const S = 520; // the roadblock
    // a jeep broadside across the road, an officer at its window (a stand-in for the model's
    // rig: out of the window as soon as he's wanted, the grenade leaving his hand half a second in)
    const jeep = new Vehicle({ track: tr, livery: LIVERIES[3], model: {} });
    const rig = {
      throwT: -1,
      released: false,
      out: 0,
      want: 0,
      side: 0,
      shown: 0,
      throwNow() {
        if (this.throwT >= 0) return false;
        this.throwT = 0;
        return true;
      },
      aimAt() {},
      hand: (out) => out.copy(jeep.pos).add(new THREE.Vector3(0, 1.7, 0)),
      update(dt) {
        this.shown = this.side;
        this.out = this.want;
        if (this.throwT < 0) return;
        const t0 = this.throwT;
        this.throwT += dt;
        if (t0 < 0.5 && this.throwT >= 0.5) this.released = true;
        if (this.throwT >= 1) this.throwT = -1;
      },
    };
    Object.assign(jeep, { police: true, kind: 'jeep', mode: 'block', inUse: true, spinT: 0, parked: true, fixed: true, syncModel() {}, guns: null, model: { gunner: rig } });
    jeep.place(S, 3);
    jeep.heading += Math.PI / 2;
    jeep.snapRender();
    combat.arm(jeep);
    Object.assign(game.police, { units: [], drawn: [jeep], active: true, caught: false, online: false, level: 3, roadblock: { s: S, units: [jeep] } });
    // what each throw was, and who took what from them
    const thrown = { before: 0, after: 0, forOthers: 0 };
    const lob = combat._lob.bind(combat);
    combat._lob = (...args) => {
      const n = combat.projectiles.length;
      lob(...args);
      if (combat.projectiles.length === n) return;
      thrown[tr.deltaS(S, p.proj.s) > 0 ? 'after' : 'before']++;
      if (combat.projectiles.at(-1).only !== p) thrown.forOthers++;
    };
    const hits = [];
    const hit = combat._hit.bind(combat);
    combat._hit = (o, amount, shooter, ...rest) => {
      if (shooter === jeep) hits.push([o, amount]);
      hit(o, amount, shooter, ...rest);
    };
    // the player through the gap at 18 m/s, a rival right alongside it all the way, another waiting by the block
    const v = 18;
    b.place(S - 12, -4);
    b.snapRender();
    for (let s = S - 130; s < S + 70; s += v / 60) {
      p.place(s, -1);
      a.place(s, 1.6);
      for (const o of [p, a]) {
        o.vx = Math.sin(o.heading) * v;
        o.vz = Math.cos(o.heading) * v;
        o.speed = v;
        o.snapRender();
      }
      combat.update(1 / 60);
    }
    for (let k = 0; k < 180; k++) combat.update(1 / 60); // (the last ones come down)
    const most = WEAPONS.grenade.damage * ROADBLOCK_GRENADES[diff].blast;
    assert.ok(thrown.before >= 2, `${diff}/${seed}: thrown as the player came up (${thrown.before})`);
    assert.ok(thrown.after >= 1, `${diff}/${seed}: and after it as it got away (${thrown.after})`);
    assert.equal(thrown.forOthers, 0);
    assert.ok(hits.length >= 1 && hits.every(([o]) => o === p), `${diff}/${seed}: the player, and nobody else, caught in them`);
    assert.ok(hits.every(([, d]) => d <= most + 1e-9), `${diff}: no harder than the difficulty's blast`);
    assert.ok(p.hp < AUTO_HP && p.hp > AUTO_HP - most * (thrown.before + thrown.after) - 1e-9);
    for (const o of [a, b, jeep]) assert.equal(o.hp, o.hpMax, `${diff}: ${o === jeep ? 'the jeep' : 'a rival'} untouched`);
  }
});

test('a rival opens fire whenever the player is in front of it: sooner, and more of it, the harder the race', () => {
  const fired = {};
  for (const diff of ['easy', 'normal', 'hard']) {
    const { game, p, a, b, combat } = fakeGame();
    game.settings.difficulty = diff;
    b.place(280, 0); // 20 m behind the player, the player dead ahead of it
    b.snapRender();
    let first = null;
    let n = 0;
    let ahead = 0;
    // (long enough for several of the pack's breathers: a minute or two)
    for (let i = 0; i < 60 * 150; i++) {
      combat._rivalGuns(1 / 60);
      if (b.arms.trigger) {
        n++;
        first ??= i / 60;
        assert.equal(b.arms.target, p);
      }
      if (a.arms.trigger) ahead++;
    }
    assert.ok(first !== null, `${diff}: it opened fire`);
    assert.equal(ahead, 0, `${diff}: the rival in front of the player has nothing in its sights`);
    fired[diff] = { first, n };
  }
  assert.ok(fired.hard.first < fired.easy.first, `quicker to it: ${fired.hard.first.toFixed(2)} s against ${fired.easy.first.toFixed(2)} s`);
  assert.ok(fired.hard.n > fired.normal.n && fired.normal.n > fired.easy.n, `and more of it: ${fired.easy.n}, ${fired.normal.n}, ${fired.hard.n} frames`);
  // from the green light (the user's call: they sat silent at the start)
  for (const diff of ['easy', 'normal', 'hard']) {
    const { game, b, combat } = fakeGame();
    game.settings.difficulty = diff;
    game.race.time = 0;
    b.place(280, 0);
    b.snapRender();
    let at = null;
    for (let i = 0; i < 60 * 6 && at === null; i++) {
      combat._rivalGuns(1 / 60);
      game.race.time += 1 / 60;
      if (b.arms.trigger) at = game.race.time;
    }
    assert.ok(at !== null && at < 5, `${diff}: firing ${at?.toFixed(2)} s after the start`);
  }
});

test('the nearest rivals with the player locked on fire, and their rounds land as hard as the player’s; the rest hold their fire', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    const { game, p, a, b, combat } = fakeGame();
    game.settings.difficulty = diff;
    // two rivals behind the player, both with it dead ahead: b nearer, a further back, off b's line
    a.place(262, 2.2);
    b.place(282, -2.2);
    for (const v of [a, b]) v.snapRender();
    const fired = new Map([[a, 0], [b, 0]]);
    for (let i = 0; i < 60 * 60; i++) {
      combat._rivalGuns(1 / 60);
      // (from when both have had time to react: till the nearer one has, the other is the nearest ready)
      if (i > 60 * 3) for (const v of [a, b]) if (v.arms.trigger) fired.set(v, fired.get(v) + 1);
    }
    assert.ok(fired.get(b) > 0, `${diff}: the nearer fires (${fired.get(b)} frames)`);
    if (RIVAL_GUNS[diff].shooters < 2) assert.equal(fired.get(a), 0, `${diff}: the one further back holds its fire`);
    else assert.ok(fired.get(a) > 0, `${diff}: both fire (${fired.get(a)} frames)`);
    assert.equal(b.arms.share, 1, 'no sharing out: every round is a whole one');
  }
  // (the user's call) locked on and close, a round lands: no tracers flying past from right behind
  for (const d of ['easy', 'normal', 'hard']) {
    for (const cfg of [RIVAL_GUNS[d], POLICE_GUNS[d]]) {
      const w = cfg === RIVAL_GUNS[d] ? WEAPONS.mg : { acc: 1, range: cfg.range };
      assert.ok(hitChance(cfg.acc * w.acc, 8, w.range) > 0.7, `${d}: ${hitChance(cfg.acc * w.acc, 8, w.range).toFixed(2)} at 8 m`);
    }
  }
});

test('a pack behind the player keeps one rhythm: four on its tail fire no more of the time than one would', () => {
  const share = (n, diff) => {
    const { game, p, a, b, combat } = fakeGame();
    game.settings.difficulty = diff;
    const extra = [];
    for (let k = 2; k < n; k++) {
      const v = new Vehicle({ track: game.track, livery: LIVERIES[3 + k], model: {} });
      v.syncModel = () => {};
      combat.arm(v);
      extra.push(v);
      game.vehicles.push(v);
      game.ai.set(v, { aggression: 0.5, calm: false });
    }
    const pack = [b, a, ...extra].slice(0, n);
    if (n < 2) game.ai.delete(a);
    // side by side across the road behind the player, each with a clear shot
    pack.forEach((v, k) => {
      v.place(285 - 4 * k, (k % 2 ? 1 : -1) * 1.4 * Math.ceil(k / 2));
      v.snapRender();
    });
    combat._refresh();
    let firing = 0;
    const T = 60 * 120;
    for (let i = 0; i < T; i++) {
      combat._rivalGuns(1 / 60);
      if (pack.some((v) => v.arms.trigger)) firing++;
    }
    return firing / T;
  };
  for (const diff of ['easy', 'normal', 'hard']) {
    const one = share(1, diff);
    const four = share(4, diff);
    const cfg = RIVAL_GUNS[diff];
    const most = cfg.burst[1] / (cfg.burst[1] + cfg.rest[0]) * 1.6; // (a hot head's bursts run a little longer)
    assert.ok(one > 0, `${diff}: it fires`);
    assert.ok(four <= most, `${diff}: four under fire ${(four * 100).toFixed(1)}% of the time (one: ${(one * 100).toFixed(1)}%)`);
  }
});

test('a round hits as hard whoever fires it (the user’s rule, 6 Dec): a rival’s on a stock auto takes what the player’s takes off a rival', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    const { game, p, a, combat } = fakeGame();
    game.settings.difficulty = diff;
    p.stats = { gun: 1, armour: 1 }; // (a stock auto)
    const landed = [];
    const hit = combat._hit.bind(combat);
    combat._hit = (o, amount, shooter, ...rest) => {
      landed.push([o, amount, shooter]);
      hit(o, amount, shooter, ...rest);
    };
    combat.fx = { flash() {}, tracer: (from, to, o) => o.onArrive(to), update() {}, clear() {} };
    // the player's round on rival a, and a's on the player, both locked on, 10 m off
    a.place(310, 0);
    a.snapRender();
    p.arms.target = a;
    a.arms.target = p;
    a.heading = p.heading + Math.PI;
    for (let k = 0; k < 400; k++) {
      combat._mg(p);
      combat._mg(a);
    }
    const mine = landed.filter(([o, , s]) => o === a && s === p).map(([, n]) => n);
    const theirs = landed.filter(([o, , s]) => o === p && s === a).map(([, n]) => n);
    assert.ok(mine.length > 50 && theirs.length > 50, `${diff}: rounds landed both ways (${mine.length}, ${theirs.length})`);
    assert.ok(mine.every((n) => n === WEAPONS.mg.damage) && theirs.every((n) => n === WEAPONS.mg.damage), `${diff}: one round, the same damage either way`);
    // health the same at the end: the same gun, the same body
    assert.ok(Math.abs(combat._dmgOf(p, WEAPONS.mg.damage, a) - combat._dmgOf(a, WEAPONS.mg.damage, p)) < 1e-9);
  }
  // the player's upgrades are its only edge
  const { p, a, combat } = fakeGame();
  p.stats = { gun: 1.6, armour: 1.75 };
  assert.ok(combat._dmgOf(a, 10, p) > 10 && combat._dmgOf(p, 10, a) < 10);
});

test('a rival can’t fire through another auto: the one behind it holds its fire till the line is clear', () => {
  const { game, p, a, b, combat } = fakeGame();
  game.settings.difficulty = 'hard';
  a.place(270, 0); // 30 m behind the player
  b.place(285, 0); // right between them, on the same line
  for (const v of [a, b]) v.snapRender();
  game.ai.delete(b); // (b just sits there in the way)
  let fired = 0;
  for (let i = 0; i < 60 * 6; i++) {
    combat._rivalGuns(1 / 60);
    if (a.arms.trigger) fired++;
  }
  assert.equal(fired, 0, 'blocked');
  b.place(285, 5); // (out of the way)
  b.snapRender();
  for (let i = 0; i < 60 * 6; i++) {
    combat._rivalGuns(1 / 60);
    if (a.arms.trigger) fired++;
  }
  assert.ok(fired > 0, `clear: it opens up (${fired} frames)`);
});

test('a weapon a rival picked up it fires as soon as it has the player in its sights, and keeps firing till it is empty (the user’s rule, 6 Dec)', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    const { game, p, b, combat } = fakeGame();
    game.settings.difficulty = diff;
    b.place(270, 0); // 30 m behind, the player dead ahead
    b.snapRender();
    combat.pickup(b, 'rifle');
    let first = null;
    let gaps = 0;
    let rounds = 0;
    for (let i = 0; i < 60 * 12 && b.arms.weapon === 'rifle'; i++) {
      combat._rivalGuns(1 / 60);
      if (b.arms.trigger) first ??= i / 60;
      else if (first !== null) gaps++;
      const was = b.arms.ammo;
      combat._fire(b, 1 / 60);
      if (b.arms.ammo < was || b.arms.weapon !== 'rifle') rounds++;
    }
    assert.ok(first !== null && first <= RIVAL_GUNS[diff].special[1] * 1.3 + 0.02, `${diff}: first round ${first?.toFixed(2)} s in`);
    assert.equal(gaps, 0, `${diff}: no let-up once it has started`);
    assert.equal(b.arms.weapon, 'mg', `${diff}: all ${WEAPONS.rifle.ammo} rounds gone (${rounds} frames firing), back to its guns`);
  }
});

test('rivals take turns with the weapons they picked up: one at a time on the player, the next only a while after', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    const { game, a, b, combat } = fakeGame();
    game.settings.difficulty = diff;
    a.place(262, 2.5);
    b.place(276, -2.5);
    for (const v of [a, b]) {
      v.snapRender();
      combat.pickup(v, 'rifle');
    }
    combat._refresh();
    let both = 0;
    let firstDone = null;
    let secondStart = null;
    let first = null;
    for (let i = 0; i < 60 * 40; i++) {
      combat._rivalGuns(1 / 60);
      // (a picked-up weapon going: once one's empty its own guns may join the pack's bursts)
      const on = [a, b].filter((v) => v.arms.trigger && v.arms.weapon !== 'mg');
      if (on.length > 1) both++;
      if (on.length === 1 && !first) first = on[0];
      for (const v of [a, b]) combat._fire(v, 1 / 60);
      const t = i / 60;
      if (first && firstDone === null && first.arms.weapon === 'mg') firstDone = t;
      const other = first === a ? b : a;
      if (first && secondStart === null && other.arms.trigger && other.arms.weapon !== 'mg') secondStart = t;
    }
    assert.equal(both, 0, `${diff}: never both at once`);
    assert.ok(firstDone !== null && secondStart !== null, `${diff}: each had its turn (${firstDone?.toFixed(1)} s, ${secondStart?.toFixed(1)} s)`);
    assert.ok(secondStart - firstDone >= RIVAL_GUNS[diff].gap[0] - 0.05, `${diff}: the second waited ${(secondStart - firstDone).toFixed(1)} s`);
  }
});

test('the police keep firing for as long as they have a shot: no breathers (the user’s rule, 6 Dec)', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    const { game, combat } = fakeGame();
    game.settings.difficulty = diff;
    const u = new Vehicle({ track: game.track, livery: LIVERIES[3], model: {} });
    Object.assign(u, { police: true, kind: 'jeep', mode: 'pursue', spinT: 0, parked: false, syncModel() {}, guns: { muzzles: [new THREE.Vector3(0.9, 1.2, 1.8), new THREE.Vector3(-0.9, 1.2, 1.8)], kick() {}, update() {} } });
    u.place(280, 0);
    u.snapRender();
    combat.arm(u);
    Object.assign(game.police, { units: [u], drawn: [u], active: true, online: false, level: 3, _sees: () => true });
    let on = 0;
    for (let i = 0; i < 60 * 15; i++) {
      combat._policeGuns(1 / 60);
      if (u.arms.trigger) on++;
    }
    assert.equal(on, 60 * 15, `${diff}: the trigger held every frame`);
  }
});

test('a rival with a rocket looses it at the player well off its nose, led at where the player will be', () => {
  const { game, p, b, combat } = fakeGame();
  game.settings.difficulty = 'normal';
  b.place(262, 0);
  b.heading += 0.55; // (the player 0.55 rad off its nose: out of a rocket's lock, inside the arc a rival looses one in)
  b.snapRender();
  assert.equal(combat._aim(b, WEAPONS.rocket.cone, WEAPONS.rocket.range, (o) => o === p), null, 'not locked on');
  combat.pickup(b, 'rocket');
  // the player crossing to its left at 15 m/s
  const h = p.heading;
  p.vx = -Math.cos(h) * 15;
  p.vz = Math.sin(h) * 15;
  let rocket = null;
  for (let i = 0; i < 60 * 6 && !rocket; i++) {
    combat._rivalGuns(1 / 60);
    combat._fire(b, 1 / 60);
    rocket = combat.projectiles.find((r) => r.kind === 'rocket');
  }
  assert.ok(rocket, 'it fired');
  assert.equal(rocket.target, p, 'and it homes on the player');
  // aimed ahead of the player, the way it's going
  const fly = new THREE.Vector3(rocket.vel.x - b.vx, 0, rocket.vel.z - b.vz).normalize();
  const now = new THREE.Vector3(p.pos.x - rocket.pos.x, 0, p.pos.z - rocket.pos.z).normalize();
  const way = new THREE.Vector3(p.vx, 0, p.vz).normalize();
  assert.ok(fly.dot(way) > now.dot(way) + 0.05, `led: ${fly.dot(way).toFixed(2)} against ${now.dot(way).toFixed(2)}`);
});

test('the rivals shoot at the player and nobody else: never at each other, nor their rockets', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    const { game, p, a, b, combat } = fakeGame();
    game.settings.difficulty = diff;
    // the player well back; rival b right behind rival a, a in its sights all the while
    p.place(150, 0);
    b.place(310, 0);
    for (const v of [p, b]) v.snapRender();
    let fired = 0;
    for (let i = 0; i < 60 * 30; i++) {
      combat._rivalGuns(1 / 60);
      if (b.arms.trigger) fired++;
    }
    assert.equal(fired, 0, `${diff}: b holds its fire on a`);
    a.place(295, 0); // (now right behind b)
    a.snapRender();
    b.arms.weapon = 'grenade';
    b.arms.ammo = 3;
    let thrown = 0;
    for (let i = 0; i < 60 * 10; i++) {
      combat._rivalGuns(1 / 60);
      if (b.arms.trigger) thrown++;
    }
    assert.equal(thrown, 0, `${diff}: no grenade back at another rival`);
    // a rival's rocket going off beside another rival: only the player could be hurt by it
    const hp = a.hp;
    combat._explode(a.pos.clone(), 'rocket', b, a);
    assert.equal(a.hp, hp);
  }
});

test('a pickup gives its shots and then the guns come back; a weapon station never mends', () => {
  const { p, combat } = fakeGame();
  combat.pickup(p, 'rocket');
  assert.equal(p.arms.weapon, 'rocket');
  assert.equal(p.arms.ammo, WEAPONS.rocket.ammo);
  combat.pickup(p, 'rocket');
  assert.equal(p.arms.ammo, WEAPONS.rocket.ammo * 2, 'the same again adds to it');
  combat.pickup(p, 'shotgun');
  assert.equal(p.arms.weapon, 'shotgun');
  p.arms.ammo = 1;
  p.arms.trigger = true;
  p.arms.cool = 0;
  combat._fire(p, 1 / 60);
  assert.equal(p.arms.weapon, 'mg', 'empty: back to the guns');
  // (mending is the repair kits' alone, between the stations: RepairPickups.test.js)
  assert.ok(PICKUPS.length && PICKUPS.every((k) => WEAPONS[k]?.ammo > 0), 'every pickup is a weapon');
  p.hp = 20;
  combat.pickup(p, 'repair');
  assert.equal(p.hp, 20);
  assert.equal(p.arms.weapon, 'mg');
});

test('online: a hit on a friend goes to them alone, and a hit sent to us comes off our health', () => {
  const { p, a, combat, events } = fakeGame({ net: ['guns', 'wreck'] });
  a.remote = true;
  combat._hit(a, 8, p, 'mg', a.pos.clone(), p.pos);
  assert.equal(a.hp, AUTO_HP, 'their browser keeps their health, not ours');
  const hit = events.sent.find(([d]) => d[1] === NET.hit);
  assert.ok(hit, 'the hit is sent');
  assert.equal(hit[1], 'f1', 'to them');
  // a friend hits us
  combat.onNet('f1', 'me', [5000, NET.hit, 12, 0, p.pos.x, p.pos.y + 1, p.pos.z]);
  assert.equal(p.hp, AUTO_HP - 12);
  // … but not one meant for somebody else, or with nonsense in it
  combat.onNet('f1', 'someone', [5000, NET.hit, 12, 0, p.pos.x, p.pos.y, p.pos.z]);
  combat.onNet('f1', 'me', [5000, NET.hit, 'x', 0, 0, 0, 0]);
  assert.equal(p.hp, AUTO_HP - 12);
  // their own health, as they tell it
  combat.onNet('f1', null, [5000, NET.hp, 40]);
  assert.equal(a.hp, 40);
  // with an old server (no 'guns'), nothing goes out
  const old = fakeGame({ net: ['wreck'] });
  old.a.remote = true;
  old.combat._hit(old.a, 8, old.p, 'mg', old.a.pos.clone(), old.p.pos);
  assert.equal(old.events.sent.length, 0);
});

test('online: a friend shot to pieces by the player is the player’s takedown: paid, and the police come', () => {
  const { game, p, a, combat, events } = fakeGame({ net: ['guns', 'wreck'] });
  a.remote = true;
  let cases = 0;
  game.police.takedown = () => cases++;
  combat._hit(a, 8, p, 'mg', a.pos.clone(), p.pos); // (our round: sent to them, their game takes it off)
  combat.onNet('f1', null, [5000, NET.hp, 30]);
  assert.equal(cases, 0, 'still going');
  combat.onNet('f1', null, [5000, NET.hp, 0]); // their game: down to nothing
  assert.equal(cases, 1, 'a takedown of ours: the police come');
  assert.equal(game.rewards.tally.get('wreck')?.count, 1, 'and it pays');
  assert.ok(events.toasts.some((t) => /WRECKED/.test(t)));
  // wrecked with nothing of ours lately (somebody else's doing): not ours
  const other = fakeGame({ net: ['guns', 'wreck'] });
  other.a.remote = true;
  let theirs = 0;
  other.game.police.takedown = () => theirs++;
  other.combat.onNet('f1', null, [5000, NET.hp, 0]);
  assert.equal(theirs, 0);
});

test('the garage sells guns and armour like the rest: five levels, saved, and in the player’s stats', () => {
  const data = {};
  const store = (k, v) => (v === undefined ? data[k] : (data[k] = structuredClone(v)));
  const profile = new Profile(store);
  profile.add(100000);
  assert.ok(UPGRADES.some((u) => u.key === 'gun') && UPGRADES.some((u) => u.key === 'armour'));
  const before = profile.statsFor('classic');
  assert.equal(before.gun, 1);
  assert.equal(before.armour, 1);
  for (let i = 0; i < MAX_LEVEL; i++) {
    assert.ok(profile.upgradeCost('classic', 'gun') > 0);
    assert.equal(profile.upgrade('classic', 'gun'), true);
    assert.equal(profile.upgrade('classic', 'armour'), true);
  }
  assert.equal(profile.upgradeCost('classic', 'gun'), null, 'maxed');
  const after = new Profile(store).statsFor('classic');
  assert.ok(after.gun > 1.5 && after.armour > 1.5, 'kept across visits');
});

test('wrecked out of a race: what it earned is kept, without the finishing bonus', () => {
  const r = new RaceRewards({ laps: 3, difficulty: 'normal' });
  r.wrecked({});
  const sum = r.wreckedOut();
  assert.equal(sum.total, 120);
  assert.ok(sum.lines.some((l) => l.kind === 'wreck'));
  assert.ok(sum.lines.some((l) => l.lost && l.points === 0), 'and says there is no finishing bonus');
});

// ---- the player's own wreck (its slow-motion shot: race/WreckCine.js)
/** A police jeep `back` m behind the player, its guns on the player (as _policeGuns leaves them). */
function jeepBehind(game, combat, back = 20) {
  const u = new Vehicle({ track: game.track, livery: LIVERIES[3], model: {} });
  Object.assign(u, { police: true, kind: 'jeep', mode: 'pursue', spinT: 0, parked: false, syncModel() {}, guns: { muzzles: [new THREE.Vector3(0.9, 1.2, 1.8), new THREE.Vector3(-0.9, 1.2, 1.8)], kick() {}, update() {} } });
  u.place(300 - back, 0);
  u.snapRender();
  combat.arm(u);
  Object.assign(game.police, { units: [u], drawn: [u], active: true, online: false, level: 2, _sees: () => true });
  Object.assign(u.arms, { weapon: 'police', target: game.player });
  return u;
}

/** Shots fired, as the tracers they leave: { t, from, o }. */
function tracers(combat) {
  const out = [];
  combat.fx = { tracer: (from, to, o) => out.push({ t: combat.t, from: from.clone(), o }), flash() {}, update() {}, clear() {} };
  return out;
}

test('wrecked: the guns on the player fire on into the wreck a moment, the one that did it too, then everyone stops, the police too', () => {
  for (let run = 0; run < 6; run++) {
    const { game, p, b, combat } = fakeGame();
    const u = jeepBehind(game, combat);
    game.onWrecked = () => (game.state = 'wrecked');
    // (the jeep between two bursts when its round lands; a rival alongside mid-burst)
    u.arms.trigger = false;
    Object.assign(b.arms, { trigger: true, target: p });
    const shots = tracers(combat);
    p.hp = 1;
    combat._hit(p, 50, u, 'police', p.pos.clone().add(new THREE.Vector3(0, 1, 0)), u.pos.clone());
    assert.equal(game.state, 'wrecked');
    const at = combat.t;
    for (let i = 0; i < 150; i++) combat.update(1 / 60);
    const after = shots.filter((s) => s.t > at);
    const last = Math.max(...after.map((s) => s.t)) - at;
    assert.ok(after.some((s) => s.from.distanceTo(u.pos) < 3), 'the jeep that did it, still at it');
    assert.ok(after.some((s) => s.from.distanceTo(b.pos) < 3), 'the rival, as it was');
    assert.ok(last <= 0.86, `then they let up: the last round ${last.toFixed(2)} s after`);
    assert.equal(u.arms.trigger, false, 'the police too');
    assert.equal(b.arms.trigger, false);
  }
});

test('at an arrest, or behind a takedown’s cut scene, nobody fires, the police included', () => {
  for (const setup of [(g) => (g.state = 'busted'), (g) => (g.crashes.cine = { victim: null })]) {
    const { game, p, combat } = fakeGame();
    const u = jeepBehind(game, combat);
    u.arms.trigger = true;
    const shots = tracers(combat);
    setup(game);
    for (let i = 0; i < 60; i++) combat.update(1 / 60);
    game.crashes.cine = null;
    assert.equal(shots.length, 0);
    assert.equal(p.hp, p.hpMax, 'not a scratch on the auto');
  }
});

test('a round into a wreck sparks off the tin and takes nothing more', () => {
  const { game, a, combat } = fakeGame();
  const sparks = [];
  game.particles = new Proxy({}, { get: (t, k) => (k === 'sparks' ? (at, n) => sparks.push(n) : () => {}) });
  a.hp = 0;
  a.wrecked = 3;
  combat._hit(a, 10, game.player, 'mg', a.pos.clone().add(new THREE.Vector3(0, 1, 0)), game.player.pos.clone());
  assert.equal(a.hp, 0);
  assert.equal(sparks.length, 1);
  combat._hit(a, 10, game.player, 'grenade', a.pos.clone(), a.pos.clone(), true);
  assert.equal(sparks.length, 1, 'a blast: no ricochet');
});

test('in the wreck’s slow-motion shot a round goes clean through it, the round that wrecked it too; otherwise a round stops where it hits', () => {
  const el = () => ({ classList: { add() {}, remove() {} }, textContent: '', offsetWidth: 0, className: '' });
  globalThis.document ??= { body: el(), getElementById: () => el() };
  const { game, p, a, combat } = fakeGame();
  const u = jeepBehind(game, combat);
  game.onWrecked = () => {
    game.state = 'wrecked';
    game.crashes.wreck(p);
  };
  const shots = tracers(combat);
  const fire = (at) => {
    shots.length = 0;
    while (!shots.some((s) => s.o.target === at)) combat._round(u, u.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), at, { weapon: 'police', damage: 50, acc: 1, range: 70 });
    return shots.find((s) => s.o.target === at).o;
  };
  const near = (v) => v.pos.clone().add(new THREE.Vector3(0, 1, 0));
  // a hit on a rival: it stops there
  assert.equal(fire(a).onArrive(near(a)), 0);
  // the round that wrecks the player
  p.hp = 1;
  const kill = fire(p);
  assert.equal(game.crashes.wreckCine.active, false);
  const on = kill.onArrive(near(p));
  assert.equal(game.crashes.wreckCine.active, true, 'the shot has started');
  assert.ok(on >= 2.5, `on through the tin: ${on.toFixed(1)} m`);
  assert.ok(fire(p).onArrive(near(p)) >= 2.5, 'and every round into it after');
});

test("in a new player's starter races the rivals hold their fire (progress/starter.js); the race after, they open up", () => {
  const { game, b, combat } = fakeGame();
  game.settings.difficulty = 'easy';
  game.race.starter = true;
  b.place(280, 0); // the player dead ahead of it
  b.snapRender();
  let fired = 0;
  for (let i = 0; i < 60 * 15; i++) {
    combat._rivalGuns(1 / 60);
    if (b.arms.trigger) fired++;
  }
  assert.equal(fired, 0, 'not a round in 15 s with the player in its sights');
  game.race.starter = false;
  for (let i = 0; i < 60 * 15 && !b.arms.trigger; i++) combat._rivalGuns(1 / 60);
  assert.ok(b.arms.trigger, 'and outside one, it fires');
});

test('the player’s round landing is felt: a flash, sparks, a tick, the cross on the screen; the one that wrecks it, the kill cross and a stopped moment', () => {
  const { game, p, a, combat } = fakeGame();
  const got = { impacts: [], sparks: 0, ticks: [], kills: [], punches: [], stops: 0 };
  combat.fx = { impact: (at, size, heavy) => got.impacts.push({ at: at.clone(), size, heavy }), flash() {}, tracer() {}, update() {}, clear() {} };
  const some = (fns) => new Proxy(fns, { get: (o, k) => o[k] ?? (() => {}) }); // (these, and the rest do nothing)
  game.particles = some({ hitSparks: () => got.sparks++ });
  game.audio = some({ hitConfirm: (heavy, k) => got.ticks.push(k), killConfirm: (heavy) => got.kills.push(heavy) });
  game.chase = { addShake() {}, punch: (d) => got.punches.push(d), look: new THREE.Vector3() };
  game.hitStop = () => got.stops++;
  game.camera.position.set(p.pos.x, p.pos.y + 3, p.pos.z - 6);
  const at = a.pos.clone().add(new THREE.Vector3(0, 1, 0));
  combat._hit(a, 10, p, 'mg', at, p.pos.clone());
  assert.equal(got.impacts.length, 1, 'a flash where it struck');
  assert.ok(got.impacts[0].size > 0.6, `big enough to see down the road (${got.impacts[0].size.toFixed(2)} m)`);
  assert.equal(got.sparks, 1);
  assert.equal(got.ticks.length, 1, 'a tick in the ears');
  assert.deepEqual([combat.mark.v, combat.mark.kill], [a, false], 'the cross on what it hit');
  assert.notEqual(a.yawKick, 0, 'the rival shudders under it');
  // a stream of rounds: a tick each, but never two at once
  combat._hit(a, 1, p, 'mg', at, p.pos.clone());
  assert.equal(got.ticks.length, 1, 'not a second tick in the same instant');
  combat.t += 0.06;
  combat._hit(a, 1, p, 'mg', at, p.pos.clone());
  assert.equal(got.ticks.length, 2);
  assert.ok(got.ticks[1] > got.ticks[0], 'and the tick climbs as it weakens');
  const seq = combat.mark.seq;
  // the round that wrecks it (its slow-motion shot comes first in the race: skip that, a later one)
  game.crashes.shotDown = () => false;
  a.hp = 2;
  combat._hit(a, 10, p, 'mg', at, p.pos.clone());
  assert.equal(a.hp, 0);
  assert.equal(combat.mark.kill, true, 'the kill cross');
  assert.ok(combat.mark.seq > seq);
  assert.equal(got.kills.length, 1, 'the kill sound');
  assert.equal(got.stops, 1, 'the action all but stops a moment');
  // a rival's round on the player is none of this: the player's own screen edges say so
  const before = got.impacts.length;
  combat._hit(p, 5, a, 'mg', p.pos.clone(), a.pos.clone());
  assert.equal(got.impacts.length, before);
  assert.ok(combat.hitFlash > 0);
  // and the player's guns going off punch the view
  combat._kick('shotgun');
  assert.ok(got.punches.at(-1) > 1);
});

test('a hit’s flash is bigger the further off it is, so a hit down the road still reads', () => {
  const { game, p, a, combat } = fakeGame();
  const sizes = [];
  combat.fx = { impact: (at, size) => sizes.push(size), flash() {}, tracer() {}, update() {}, clear() {} };
  const at = a.pos.clone().add(new THREE.Vector3(0, 1, 0));
  for (const back of [4, 40]) {
    game.camera.position.copy(at).add(new THREE.Vector3(0, 1, -back));
    combat._hit(a, 0, p, 'mg', at, p.pos.clone());
  }
  assert.ok(sizes[1] > sizes[0] * 2, `${sizes[0].toFixed(2)} m from 4 m, ${sizes[1].toFixed(2)} m from 40 m`);
});

test('mines (the user’s pick, 6 Dec): laid behind, armed after a moment, they go off under whoever drives over them; a rival’s only under the player', () => {
  const { game, p, a, combat } = fakeGame();
  combat.pickup(p, 'mine');
  assert.equal(p.arms.weapon, 'mine');
  assert.equal(p.arms.ammo, WEAPONS.mine.ammo);
  p.arms.trigger = true;
  combat._fire(p, 1 / 60);
  p.arms.trigger = false;
  const mine = combat.projectiles.find((x) => x.kind === 'mine');
  assert.ok(mine, 'laid');
  const behind = (p.pos.x - mine.pos.x) * Math.sin(p.heading) + (p.pos.z - mine.pos.z) * Math.cos(p.heading);
  assert.ok(Math.abs(behind - WEAPONS.mine.back) < 0.2, `behind the auto (${behind.toFixed(2)} m)`);
  assert.equal(p.arms.ammo, WEAPONS.mine.ammo - 1);
  // the one who laid it drives on over it: nothing
  const step = (s) => {
    for (let i = 0; i < s * 60; i++) combat._stepProjectiles(1 / 60);
  };
  step(1);
  assert.ok(combat.projectiles.includes(mine), 'the player’s own never goes off under it');
  // a rival onto it, armed by now: up it goes, hurt
  a.place(0, 0);
  a.pos.copy(mine.pos);
  a.snapRender();
  combat._refresh();
  const hp = a.hp;
  step(0.1);
  assert.ok(!combat.projectiles.includes(mine), 'gone off');
  assert.ok(a.hp < hp - WEAPONS.mine.damage * 0.9, `the rival hurt (${(hp - a.hp).toFixed(1)})`);
  assert.ok(a.air && a.vy > 3, 'thrown up off the road');
  assert.ok(Math.abs(a.yawKick) > 0.2, 'and round');
  // a rival's mine: another rival drives over it untouched, the player sets it off
  const { combat: c2, p: p2, a: a2, b: b2 } = fakeGame();
  c2.pickup(a2, 'mine');
  a2.arms.trigger = true;
  c2._fire(a2, 1 / 60);
  const m2 = c2.projectiles.find((x) => x.kind === 'mine');
  for (let i = 0; i < 60; i++) c2._stepProjectiles(1 / 60);
  b2.pos.copy(m2.pos);
  b2.snapRender();
  c2._refresh();
  for (let i = 0; i < 6; i++) c2._stepProjectiles(1 / 60);
  assert.ok(c2.projectiles.includes(m2), 'another rival over it: nothing');
  const php = p2.hp;
  p2.pos.copy(m2.pos);
  p2.snapRender();
  for (let i = 0; i < 6; i++) c2._stepProjectiles(1 / 60);
  assert.ok(!c2.projectiles.includes(m2) && p2.hp < php, 'the player over it: it goes off');
  // fresh, not yet armed: nothing goes off
  c2.pickup(a2, 'mine');
  a2.arms.trigger = true;
  // (its launcher a moment from ready after the last one)
  let m3 = null;
  for (let i = 0; i < 60 && !m3; i++) {
    c2._fire(a2, 1 / 60);
    m3 = c2.projectiles.find((x) => x.kind === 'mine');
  }
  p2.pos.copy(m3.pos);
  for (let i = 0; i < 6; i++) c2._stepProjectiles(1 / 60);
  assert.ok(c2.projectiles.includes(m3), 'not yet armed');
  // online there are none: the station's pickup is the shotgun
  const { combat: c3, p: p3, game: g3 } = fakeGame();
  g3.net = { byPid: new Map() };
  c3.pickup(p3, 'mine');
  assert.equal(p3.arms.weapon, 'shotgun');
});

test('the rear window under fire (the user’s call, 6 Dec): it cracks, breaks out piece by piece with glass spilling, then goes; mended with the auto', async () => {
  const { crackFalls } = await import('../vehicles/rearPane.js');
  const { game, p, a, combat } = fakeGame();
  // (a's model: its chassis where it stands, its rear pane as the real model has it)
  const chassis = new THREE.Object3D();
  chassis.position.copy(a.pos);
  chassis.rotation.y = a.heading;
  chassis.updateMatrixWorld(true);
  const seed = 12.3;
  a.model = { chassis, rearPane: { level: { value: 0 }, seed, falls: crackFalls(seed), down: 0, centre: new THREE.Vector3(0, 1.23, -1.37) } };
  const shed = [];
  game.crashes.debris = { scatter: (tr, kind, at, vel, n) => shed.push([kind, n]) };
  const pane = a.model.rearPane;
  const back = (y, z = -1.42) => chassis.localToWorld(new THREE.Vector3(0.05, y, z));
  // a round on its front, or low on its tail: the window doesn't feel it
  combat._hit(a, 1.2, p, 'mg', back(1.2, 0.9), p.pos.clone());
  combat._hit(a, 1.2, p, 'mg', back(0.4), p.pos.clone());
  assert.equal(pane.level.value, 0);
  // rounds up by the window: cracks first, no glass yet
  combat._hit(a, 1.2, p, 'mg', back(1.25), p.pos.clone());
  assert.ok(pane.level.value > 0 && pane.level.value < 0.2, `cracked (${pane.level.value.toFixed(2)})`);
  assert.equal(shed.length, 0, 'nothing broken out yet');
  // more: pieces break out one by one, each spilling glass, and at last it all goes
  let levels = 0;
  for (let i = 0; i < 40 && pane.level.value < 1; i++) {
    a.hp = 100; // (kept going: it's the window under test)
    combat._hit(a, 1.2, p, 'mg', back(1.2), p.pos.clone());
    levels++;
  }
  assert.equal(pane.level.value, 1, `gone after ${levels} more rounds`);
  assert.ok(shed.length >= 3 && shed.every(([k]) => k === 'glass'), `glass spilt as pieces broke out (${shed.length} times)`);
  assert.ok(shed.at(-1)[1] > shed[0][1], 'the most as the whole of it went');
  // patched up after a wreck, or a new race: whole again
  combat.mend(a);
  assert.equal(pane.level.value, 0);
  assert.deepEqual(pane.falls, crackFalls(seed), 'its pieces fall as the shader draws them');
  assert.ok(pane.falls.every((f) => f > 0.4 && f < 1));
});

test('what a pickup gives goes by place (the user’s pick, 6 Dec): the back of the field the most, the leader less, defence the same for all', async () => {
  const { itemScale } = await import('./arsenal.js');
  assert.ok(itemScale('nitro', 0) < 1 && itemScale('nitro', 1) > 1.4);
  assert.ok(itemScale('rifle', 0) < itemScale('rifle', 0.5) && itemScale('rifle', 0.5) < itemScale('rifle', 1));
  assert.ok(itemScale('mine', 0) === 1 && itemScale('grenade', 1) > 1, 'the leader keeps its defence');
  const { p, combat } = fakeGame();
  combat.pickup(p, 'rifle', itemScale('rifle', 1));
  assert.equal(p.arms.ammo, Math.round(WEAPONS.rifle.ammo * itemScale('rifle', 1)), 'last: more rounds');
  combat._empty(p);
  combat.pickup(p, 'rocket', itemScale('rocket', 0));
  assert.equal(p.arms.ammo, 1, 'at least one, however far in front');
});

test('an auto’s rear window is heard only when the whole of it goes (the user, 6 Dec), and its bullet holes go with it', async () => {
  const { crackFalls } = await import('../vehicles/rearPane.js');
  const { game, p, a, combat } = fakeGame();
  const heard = [];
  game.audio = new Proxy({}, { get: (_, k) => (k === 'glass' ? (kind) => heard.push(kind) : () => {}) });
  game.crashes.debris = { scatter() {} };
  // the player's own auto, its rear pane where the model has it
  const chassis = new THREE.Object3D();
  chassis.position.copy(p.pos);
  chassis.rotation.y = p.heading;
  chassis.updateMatrixWorld(true);
  const seed = 4.2;
  const rect = [-0.257, 1.098, 0.266, 1.359];
  p.model = { chassis, rearPane: { level: { value: 0 }, seed, falls: crackFalls(seed), down: 0, centre: new THREE.Vector3(0, 1.23, -1.37), rect } };
  const pane = p.model.rearPane;
  const back = (x, y) => chassis.localToWorld(new THREE.Vector3(x, y, -1.42));
  // rounds through the glass, and one low on the tail (its hole stays whatever happens)
  combat._hole(p, back(0.05, 1.2));
  combat._hole(p, back(-0.1, 1.3));
  combat._hole(p, back(0.1, 0.6));
  assert.equal(combat.holes.length, 3);
  // cracked, then pieces breaking out one by one: seen, never heard
  for (let i = 0; i < 60 && pane.level.value < 1; i++) {
    combat._crack(p, back(0, 1.2), 1.2, false, a.pos);
    if (pane.level.value < 1) assert.deepEqual(heard, [], `not a sound yet (${pane.level.value.toFixed(2)})`);
  }
  assert.equal(pane.level.value, 1);
  assert.deepEqual(heard, ['window'], 'once, the whole of it going');
  // nothing left to hold them: the holes in it are gone, the one in the tin stays
  assert.equal(combat.holes.length, 1);
  assert.ok(combat.holes[0].position.y < 0.9);
  // and rounds through the opening leave none
  combat._hole(p, back(0, 1.25));
  assert.equal(combat.holes.length, 1);
  combat._hole(p, back(0.4, 0.9));
  assert.equal(combat.holes.length, 2, 'beside it, in the tin: a hole');
  // whole again for a new race
  combat.mend(p);
  assert.equal(pane.level.value, 0);
  combat._hole(p, back(0, 1.25));
  assert.equal(combat.holes.length, 3, 'glass again to hole');
});

test('by Bangkok’s temples and under its gates nobody fights (the user’s pick, 26 Dec): no gun fires, nothing lands, no wreck gets its shot', () => {
  const layout = TRACKS.find((l) => l.id === 'yaowarat');
  const { game, p, a, b, combat, events } = fakeGame({ layout });
  const zone = calmStretches(game.track).find((z) => z.name === 'Wat Mangkon');
  // (rounds that land the moment they're fired)
  combat.fx = { flash() {}, tracer: (from, to, o) => o.onArrive?.(to.clone()), update() {}, clear() {} };
  const put = (v, s, d = 0) => {
    v.place(s, d);
    v.snapRender();
  };
  const run = (secs) => {
    for (let t = 0; t < secs; t += 1 / 60) combat.update(1 / 60);
  };
  // in it: the player's trigger does nothing, and says why once; the rival in front stays whole
  put(p, zone.s0 + 10);
  put(a, zone.s0 + 35);
  put(b, zone.s0 - 200);
  game.input.fire = true;
  run(2);
  assert.equal(a.hp, AUTO_HP);
  assert.equal(combat.status.quiet, true);
  assert.equal(combat.lock, null);
  assert.deepEqual(events.toasts, ['HOLD FIRE: WAT MANGKON']);
  // a rival behind the player there holds its fire too
  put(a, zone.s0 + 2);
  put(p, zone.s0 + 30);
  run(6);
  assert.equal(p.hp, AUTO_HP);
  // from well short of it, at one already in it: no lock, and a round that gets there takes nothing
  put(p, zone.s0 - 45);
  put(a, zone.s0 + 6);
  run(1.5);
  assert.equal(combat.lock, null);
  assert.equal(a.hp, AUTO_HP);
  combat._hit(a, 50, p, 'rocket', a.pos.clone(), p.pos.clone(), true);
  assert.equal(a.hp, AUTO_HP);
  // a grenade that rolls in burns out without going off
  game.input.fire = false;
  combat.projectiles.push({ kind: 'grenade', pos: game.track.pointAt(zone.s0 + 20, 0, new THREE.Vector3()).clone().setY(1), vel: new THREE.Vector3(), shooter: p, target: null, t: 0, mesh: null, spin: 0 });
  run(0.1);
  assert.equal(combat.projectiles.length, 0);
  assert.equal(game.crashes.wreckCine._canRival(a), false);
  // past it, the guns are back (cooled down first: they fired into the air on the way in)
  put(p, zone.s1 + 30);
  put(a, zone.s1 + 55);
  run(4);
  game.input.fire = true;
  run(2);
  assert.ok(a.hp < AUTO_HP);
  assert.equal(combat.status.quiet, false);
});

test('a round leaves its hole on the tuk-tuk’s own bodywork, and none where it is open', async () => {
  const { skin } = await import('../vehicles/tuktukKit.js');
  const { p, combat } = fakeGame();
  const chassis = new THREE.Group();
  p.model = { chassis, skin };
  const hole = (x, y, z) => {
    const n = combat.holes?.length || 0;
    combat._hole(p, new THREE.Vector3(x, y, z));
    return combat.holes?.length > n ? combat.holes.at(-1).position : null;
  };
  assert.ok(Math.abs(hole(0.2, 0.6, -1.5).z + 1.504) < 0.002, 'the back of its tub');
  assert.ok(Math.abs(hole(0.7, 0.6, -0.7).x - 0.604) < 0.002, 'its side');
  assert.ok(hole(0.1, 0.7, 0.95).z < 0.9, 'its face, which leans back');
  assert.equal(hole(0.7, 1.2, -0.5), null, 'open between the canopy and the tub');
  assert.equal(hole(0.2, 1.45, -1.5), null, 'open over the bench');
});
