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
import { WEAPONS, TOUGH, AUTO_HP, PICKUPS, FLIP_DAMAGE, RIVAL_GUNS, hitChance, damageOf, blastAt, cool, heatUp, onlinePoliceGuns, POLICE_GUNS } from './arsenal.js';
import { Profile, UPGRADES, MAX_LEVEL } from '../progress/Profile.js';
import { RaceRewards } from '../progress/RaceRewards.js';

const sink = new Proxy({}, { get: () => () => {} });

/** Just enough of a Game for a fight: a track, a player and two rivals, no police. */
function fakeGame({ net = null } = {}) {
  const track = new Track(TRACKS[1]);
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
    for (let i = 0; i < 60 * 20; i++) {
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

test('every rival with the player locked on fires, and its rounds land; the pack shares out the damage', () => {
  const { game, a, b, combat } = fakeGame();
  game.settings.difficulty = 'normal';
  // two rivals behind the player, both with it dead ahead
  a.place(260, 0);
  b.place(282, 0);
  for (const v of [a, b]) v.snapRender();
  const fired = new Map([[a, 0], [b, 0]]);
  for (let i = 0; i < 60 * 20; i++) {
    combat._rivalGuns(1 / 60);
    for (const v of [a, b]) if (v.arms.trigger) fired.set(v, fired.get(v) + 1);
  }
  assert.ok(fired.get(a) > 0 && fired.get(b) > 0, `both fire: ${fired.get(a)}, ${fired.get(b)} frames`);
  assert.equal(a.arms.share, RIVAL_GUNS.normal.shooters / 2, 'one rival’s worth of damage between the two');
  // (the user's call) locked on and close, a round lands: no tracers flying past from right behind
  for (const d of ['easy', 'normal', 'hard']) {
    for (const cfg of [RIVAL_GUNS[d], POLICE_GUNS[d]]) {
      const w = cfg === RIVAL_GUNS[d] ? WEAPONS.mg : { acc: 1, range: cfg.range };
      assert.ok(hitChance(cfg.acc * w.acc, 8, w.range) > 0.7, `${d}: ${hitChance(cfg.acc * w.acc, 8, w.range).toFixed(2)} at 8 m`);
    }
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

test('a pickup gives its shots and then the guns come back; nothing in the road mends', () => {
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
  // the user's rule: no repairs on the track, the ARMOUR upgrade is what keeps an auto going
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
