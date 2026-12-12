import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track, wrapAngle } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { Vehicle } from '../vehicles/Vehicle.js';
import { LIVERIES } from '../vehicles/liveries.js';
import { BOSS, Boss, pickWeighted } from './Boss.js';

const sink = new Proxy({}, { get: () => () => {} });
const DT = 1 / 60;

/** Enough of a Game for the fight: a real track, the player `ahead` m behind him (both going `speed`). */
function fight({ id = 'sky', diff = 'normal', gap = 30, speed = 30, s = 300 } = {}) {
  const track = new Track(TRACKS.find((t) => t.id === id));
  const mk = (isPlayer) => {
    const v = new Vehicle({ track, livery: LIVERIES[0], model: { root: new THREE.Group() }, isPlayer });
    v.syncModel = () => {};
    return v;
  };
  const p = mk(true);
  const bv = mk(false);
  const toasts = [];
  const hits = [];
  const game = {
    track,
    player: p,
    scene: new THREE.Scene(),
    state: 'race',
    hud: { toast: (t) => toasts.push(t), untoast() {} },
    audio: sink,
    particles: sink,
    chase: sink,
    haptics: sink,
    combat: {
      _hit: (o, amount) => {
        hits.push(amount);
        o.hp -= amount;
      },
      _clear: () => true,
    },
    _riftTo: (to) => (game.rifted = to),
  };
  for (const [v, at] of [[p, s], [bv, s + gap]]) {
    v.place(at, 0);
    v.speed = speed;
    v.hp = v.hpMax = v === p ? 100 : BOSS.hp[diff];
  }
  bv.progress = p.progress + gap;
  const boss = new Boss(game, bv, {}, diff);
  boss.next = 999; // (no power by itself: each test starts its own)
  boss.t = 20;
  return { game, track, p, bv, boss, toasts, hits };
}

/** One frame: the player (and him, when his driver has him) on along the road at their speed; then Dr. D. */
function frame(f, { pd = null } = {}) {
  const { track, p, bv, boss } = f;
  const roll = (v) => {
    const prevS = v.proj.s;
    const d = v === p && pd !== null ? pd : v.proj.d;
    const fr = track.frameAt(track.wrapS(v.proj.s + v.speed * DT));
    v.pos.set(fr.x + fr.rx * d, fr.y, fr.z + fr.rz * d);
    v.heading = fr.heading;
    v.vx = Math.sin(fr.heading) * v.speed;
    v.vz = Math.cos(fr.heading) * v.speed;
    track.project(v.pos.x, v.pos.z, v.proj.index, v.proj, fr.y);
    v.progress += track.deltaS(prevS, v.proj.s);
    v.renderPos.copy(v.pos);
    v.renderHeading = v.heading;
  };
  roll(p);
  if (!bv.scripted) roll(bv);
  boss.update(DT);
}
const run = (f, secs, opts) => {
  for (let k = 0; k < Math.round(secs / DT); k++) frame(f, opts);
};
const road = (f, v) => f.track.frameAt(v.proj.s).heading;

test('his guns: on the player in front of him, only after the lock-on line has been up 0.8 s', () => {
  // the player 20 m ahead of him (passed him): in his sights
  const f = fight({ gap: -20 });
  const a = {};
  let firstShot = -1;
  for (let k = 0; k < 120; k++) {
    f.boss.guns(DT, a, f.p);
    if (a.trigger && firstShot < 0) firstShot = (k + 1) * DT;
  }
  assert.ok(f.boss.aim.on, 'locked on');
  assert.equal(a.weapon, 'boss');
  assert.ok(firstShot >= BOSS.gun.lock - 1e-6, `no round before the lock (${firstShot.toFixed(2)} s)`);
  assert.ok(firstShot < BOSS.gun.lock + 0.1, 'and straight after it');
  // behind him: nothing
  const g = fight({ gap: 25 });
  const b = {};
  for (let k = 0; k < 120; k++) g.boss.guns(DT, b, g.p);
  assert.ok(!b.trigger && !g.boss.aim.on, 'never at what is behind him');
  // too far
  const h = fight({ gap: -(BOSS.gun.range + 10) });
  const c = {};
  for (let k = 0; k < 120; k++) h.boss.guns(DT, c, h.p);
  assert.ok(!c.trigger);
  // (Hard's rounds hit harder)
  assert.ok(fight({ diff: 'hard' }).boss.gunCfg.damage > f.boss.gunCfg.damage);
});

test('Iron Turn: a warning, round he spins, backwards in front of the player closing in, round again, his driver\'s again', () => {
  const f = fight({ gap: 34 });
  const T = BOSS.turn;
  f.boss._turnStart();
  assert.ok(f.toasts.some((t) => /^IRON TURN/.test(t)), 'the warning');
  run(f, T.warn - 0.1);
  assert.ok(!f.bv.scripted, 'nothing moves till the warning is done');
  run(f, 0.1 + T.spin + 0.3);
  assert.ok(f.bv.scripted && f.bv.fixed, 'driven from Boss.js, solid');
  assert.equal(f.boss.turn.phase, 'back');
  assert.ok(Math.abs(wrapAngle(f.bv.heading - road(f, f.bv) - Math.PI)) < 0.15, 'facing back down the road');
  const gap0 = f.bv.progress - f.p.progress;
  run(f, by(T.last) - 0.5);
  const gap1 = f.bv.progress - f.p.progress;
  assert.ok(gap1 < gap0 - 4 && gap1 > 6, `closing on the player, not into them (${gap0.toFixed(1)} → ${gap1.toFixed(1)})`);
  assert.ok(f.boss._facing(f.p, BOSS.gun.cone, BOSS.gun.range), 'the player in his sights');
  run(f, 0.5 + T.spin + 0.1);
  assert.equal(f.boss.turn, null, 'done');
  assert.ok(!f.bv.scripted && !f.bv.fixed);
  assert.ok(Math.abs(wrapAngle(f.bv.heading - road(f, f.bv))) < 0.15, 'facing the way he goes again');
  assert.ok(f.boss.cool.turn > 0);
});
const by = (o) => o.normal;

test('Rift Strike: out of a ring behind the player and to one side, level, then into them', () => {
  const f = fight({ gap: 30 });
  const S = BOSS.strike;
  f.boss._strikeStart();
  assert.ok(f.toasts.some((t) => /^RIFT STRIKE/.test(t)));
  run(f, S.warn + 0.02);
  assert.equal(f.boss.strike.phase, 'charge');
  const behind = f.p.progress - f.bv.progress;
  assert.ok(Math.abs(behind - S.back) < 1.5, `${S.back} m behind (${behind.toFixed(1)})`);
  assert.ok(Math.abs(Math.abs(f.bv.proj.d - f.p.proj.d) - S.side) < 0.6, 'to one side: never through the camera');
  run(f, S.last);
  assert.equal(f.hits.length, 1, 'one hit');
  assert.equal(f.hits[0], S.damage.normal);
  assert.equal(f.boss.strike, null);
  assert.ok(!f.bv.scripted);
  // on nitro: outrun
  const g = fight({ gap: 30 });
  g.boss._strikeStart();
  run(g, S.warn + 0.02);
  g.p.speed += 16;
  run(g, S.last + 0.2);
  assert.equal(g.hits.length, 0, 'away on nitro');
  assert.equal(g.boss.strike, null);
  assert.ok(!g.bv.scripted, 'missed: his driver has him again');
  // swerving off across the road from him as he swings in: missed
  const h = fight({ gap: 30 });
  h.boss._strikeStart();
  run(h, S.warn + 0.02);
  const away = -Math.sign(h.bv.proj.d - h.p.proj.d);
  let d = h.p.proj.d;
  const hw = h.track.hwAt(h.p.proj.index) - 1;
  for (let k = 0; k < Math.round(S.last / DT) + 10; k++) {
    d = THREE.MathUtils.clamp(d + away * 7 * DT, -hw, hw); // (a hard swerve, 7 m/s across)
    frame(h, { pd: d });
  }
  assert.ok(h.hits.length === 0 || Math.abs(d) >= hw - 0.01, 'swerved clear (or pinned to the wall: that one lands)');
});

test('the portal: a third of his health gone in Doom City, nothing hurts him, the player through it is in Sky City', () => {
  const f = fight({ id: 'doom', gap: 30, s: 200 });
  f.bv.hp = f.bv.hpMax * (1 - BOSS.portal.at[0]) - 1;
  frame(f);
  assert.ok(f.boss.gate, 'open');
  assert.ok(f.boss.immune && f.boss.blocks(f.p.pos) && f.boss.blocks(f.bv.pos.clone().add(new THREE.Vector3(5, 0, 0))), 'everything glances off');
  assert.ok(f.toasts.some((t) => /^PORTAL/.test(t)));
  // him into it (his driver flat out), then the player
  for (let k = 0; k < 600 && !f.game.rifted; k++) {
    f.bv.speed = 40;
    frame(f);
  }
  assert.ok(f.bv.absent, 'he went in first');
  assert.equal(f.game.rifted, 'sky', 'the player after him');
  f.boss.enterWorld(2);
  assert.ok(!f.boss.immune && !f.boss.gate && f.boss.world === 2 && !f.bv.absent);
  // not again in Sky City
  const g = fight({ id: 'sky' });
  g.bv.hp = g.bv.hpMax * 0.4;
  g.boss.world = 2;
  frame(g);
  assert.ok(!g.boss.gate);
});

test('the Iron Twins: flicker in beside him, soak up the shooting, break, gone when their time is up', () => {
  const f = fight({ gap: 30 });
  const mk = () => {
    const v = new Vehicle({ track: f.track, livery: LIVERIES[0], model: { root: new THREE.Group() } });
    v.syncModel = () => {};
    return v;
  };
  const twins = [mk(), mk()];
  f.game.bossTwins = () => twins;
  f.boss.world = 2;
  f.boss._twinsUp();
  assert.ok(f.toasts.some((t) => /^IRON TWINS/.test(t)));
  assert.equal(f.boss.decoys.length, 0, 'not to be shot while they flicker in');
  run(f, BOSS.twins.warn + 0.3);
  assert.equal(f.boss.decoys.length, 2);
  for (const tv of twins) {
    assert.equal(tv.hp, BOSS.twins.hp.normal);
    assert.ok(tv.decoy === f.boss);
    const beside = Math.abs(tv.proj.d - f.bv.proj.d) > 2.5 || Math.abs(tv.progress - f.bv.progress) > 5;
    assert.ok(beside, 'beside him, or a length off him: never in him');
    assert.ok(tv.pos.distanceTo(f.bv.pos) < 9, 'with him');
  }
  f.boss.popTwin(twins[0]);
  assert.deepEqual(f.boss.decoys, [twins[1]]);
  assert.ok(f.toasts.includes('TWIN DOWN!'));
  run(f, BOSS.twins.last);
  assert.equal(f.boss.twins, null, 'gone');
  assert.equal(f.boss.decoys.length, 0);
  assert.ok(twins.every((tv) => !tv.decoy && tv.absent && !tv.model.root.visible));
});

test('wrecked, or out of time, mid-move: his auto is his driver\'s again and nothing is left up', () => {
  const f = fight({ gap: 30 });
  f.boss._turnStart();
  run(f, BOSS.turn.warn + 0.4);
  assert.ok(f.bv.scripted);
  f.bv.hp = 0;
  frame(f);
  assert.ok(f.boss.down && !f.bv.scripted && !f.boss.turn);
  const g = fight({ gap: 30 });
  g.boss._strikeStart();
  run(g, BOSS.strike.warn + 0.1);
  g.boss.escapeNow();
  assert.ok(!g.bv.scripted && !g.boss.strike && !g.boss.ring2.visible);
});

test('Hex Bolts: the lines on the road where the player will be; a bolt down each after 1.1 s; on one as it passes, hit; off them or on nitro, nothing', () => {
  // (the first cut laid them back from where he was, and the player drove off their end in the
  // 1.1 s: two lines and nothing, the user's "what are those 2 straight green lines")
  const f = fight({ gap: 30 });
  f.boss._boltsAim();
  const [a, b] = f.boss.bolts.lines;
  assert.ok(f.toasts.some((t) => /^HEX BOLTS/.test(t)));
  assert.ok(Math.abs(a.d - f.p.proj.d) < 0.01 && Math.abs(b.d - a.d) > 2.5, 'one where the player is, one a lane over');
  run(f, BOSS.bolt.warn - 0.1);
  assert.equal(f.hits.length, 0, 'nothing while they charge');
  const at = f.p.proj.s;
  assert.ok(f.track.deltaS(a.s0, at) > 0 && f.track.deltaS(at, a.s1) > 0, 'the player inside the lines when they fire');
  run(f, 0.6);
  assert.equal(f.hits.length, 1, 'hit as the bolt went past');
  assert.equal(f.hits[0], BOSS.bolt.damage);
  run(f, 2.5);
  assert.equal(f.boss.bolts, null, 'over, the scorch faded');
  assert.ok(f.boss.lines.every((l) => !l.mesh.visible) && f.boss.boltFx.every((o) => !o.visible));

  // off both lines: nothing, and told so
  const g = fight({ gap: 30 });
  g.boss._boltsAim();
  const ds = g.boss.bolts.lines.map((l) => l.d);
  const hw = g.track.hwAt(g.p.proj.index) - 0.8;
  let clear = -hw;
  for (let d = -hw; d <= hw; d += 0.1) if (Math.min(...ds.map((x) => Math.abs(x - d))) > Math.min(...ds.map((x) => Math.abs(x - clear)))) clear = d;
  assert.ok(Math.min(...ds.map((x) => Math.abs(x - clear))) > BOSS.bolt.width / 2 + 0.7, 'room off the lines');
  run(g, BOSS.bolt.warn + 1, { pd: clear });
  assert.equal(g.hits.length, 0);
  assert.ok(g.toasts.includes('DODGED!'));

  // through on nitro
  const h = fight({ gap: 30 });
  h.boss._boltsAim();
  h.p.nitroActive = true;
  run(h, BOSS.bolt.warn + 1);
  assert.equal(h.hits.length, 0);
  assert.ok(h.toasts.includes('DODGED!'));
});

test('ramming him: a hard enough hit costs him health, the harder the more; not his own strike, not too often', () => {
  const f = fight({ gap: 30 });
  const at = f.bv.pos.clone();
  assert.equal(f.boss.rammed(3, at), 0, 'a nudge: nothing');
  const R = BOSS.ram;
  assert.equal(f.boss.rammed(15, at), Math.min(R.max, R.base + (15 - R.min) * R.k));
  assert.ok(f.toasts.includes('RAMS HURT HIM!'));
  assert.equal(f.boss.rammed(15, at), 0, 'not again at once');
  f.boss.t += R.cool + 0.01;
  assert.equal(f.boss.rammed(40, at), R.max, 'capped');
  // his own Rift Strike landing is not the player's ram
  const g = fight({ gap: 30 });
  g.boss._strikeStart();
  assert.equal(g.boss.rammed(15, at), 0);
});

test('Sky Fall (the Collision): red circles grow, the pieces land on them; on one, hit and shoved; the rubble left blocks him', () => {
  const f = fight({ id: 'rift', gap: 30, s: 300 });
  f.boss.world = 3;
  f.boss._fallStart();
  assert.ok(f.boss.fall && f.toasts.some((t) => /^SKY FALL/.test(t)));
  const list = f.boss.fall.list;
  assert.equal(list.length, BOSS.fall.count.normal);
  assert.ok(list.every((it) => it.warn >= BOSS.fall.warn[0] - 1e-9 && it.warn <= BOSS.fall.warn[1] + 1e-9), 'each warned 1.4 to 2.1 s');
  // the player keeps on, at their speed, straight down their line: the first comes down on them
  run(f, BOSS.fall.warn[0] - 0.05);
  assert.equal(f.hits.length, 0, 'nothing before it lands');
  run(f, 0.1);
  assert.ok(f.hits.includes(BOSS.fall.damage.normal), 'the first on the player');
  // the last landed ahead of him: run him into its rubble
  run(f, 0.8);
  const last = list[list.length - 1];
  assert.ok(last.landed && !last.broken);
  const before = f.bv.hp;
  f.bv.place(last.s, last.d);
  f.bv.speed = 30;
  f.bv.boss.t += 1;
  last.life = 0.5;
  f.boss._fallStep(DT);
  assert.ok(last.broken && f.bv.hp === before - BOSS.fall.block && f.bv.speed < 30 * 0.5, 'into the rubble: hurt and slowed');
  // all over in its time
  run(f, BOSS.fall.life + 0.5);
  assert.equal(f.boss.fall, null);
  assert.ok(f.boss.fallFx.every((o) => !o.circle.visible && !o.rock.visible));
});

test('the second portal: two thirds of his health gone in Sky City, the ring to the Collision', () => {
  const f = fight({ id: 'sky', gap: 30, s: 200 });
  f.boss.world = 2;
  f.bv.hp = f.bv.hpMax * (1 - BOSS.portal.at[1]) - 1;
  frame(f);
  assert.ok(f.boss.gate && f.boss.gate.gate.style === 'chrome' && f.boss.gate.to === 'rift');
  for (let k = 0; k < 600 && !f.game.rifted; k++) {
    f.bv.speed = 40;
    frame(f);
  }
  assert.equal(f.game.rifted, 'rift');
  f.boss.enterWorld(3);
  assert.ok(f.boss.world === 3 && !f.boss.gate && !f.boss.immune);
  // and none out of the Collision
  const g = fight({ id: 'rift' });
  g.boss.world = 3;
  g.bv.hp = g.bv.hpMax * 0.1;
  frame(g);
  assert.ok(!g.boss.gate);
});

test('Siphon: a line forms (1 s), then drinks the player\'s nitro and heals him; their nitro burning snaps it; never back past a portal', () => {
  const S = BOSS.siphon;
  const f = fight({ gap: 30 });
  f.p.nitro = 1;
  f.bv.hp = f.bv.hpMax - 60;
  f.boss._siphonStart();
  assert.ok(f.toasts.some((t) => t.startsWith('SIPHON')));
  run(f, S.warn * 0.9);
  assert.equal(f.p.nitro, 1, 'nothing drunk while it forms');
  run(f, S.warn * 0.1 + S.last + 0.1);
  assert.equal(f.boss.siphon, null);
  const drunk = 1 - f.p.nitro;
  assert.ok(Math.abs(drunk - S.rate * S.last) < 0.03, `${drunk}`);
  const healed = f.bv.hp - (f.bv.hpMax - 60);
  assert.ok(Math.abs(healed - drunk * BOSS.siphon.heal.normal) < 0.5, `${healed}`);
  assert.ok(f.toasts.some((t) => t.startsWith('HE HEALED')));
  // burning it: snapped, nothing more taken
  const g = fight({ gap: 30 });
  g.p.nitro = 1;
  g.boss._siphonStart();
  run(g, S.warn + 0.5);
  const left = g.p.nitro;
  g.p.nitroActive = true;
  run(g, 0.5);
  assert.equal(g.boss.siphon, null);
  assert.equal(g.p.nitro, left);
  assert.ok(g.toasts.includes('LINE SNAPPED!'));
  // in Sky City he can't heal back past the third the first portal took
  const h = fight({ gap: 30 });
  h.boss.world = 2;
  h.p.nitro = 1;
  h.bv.hp = h.bv.hpMax * (2 / 3) - 2;
  h.boss._siphonStart();
  run(h, S.warn + S.last + 0.1);
  assert.ok(h.bv.hp <= h.bv.hpMax * (2 / 3) + 1e-9, `${h.bv.hp}`);
});

test('Shock Armour: sparks first (a ram still hurts him), then touching him shocks the player and costs him nothing; gone after its time', () => {
  const S = BOSS.shock;
  const f = fight({ gap: 30 });
  const at = f.bv.pos.clone();
  f.boss._shockStart();
  run(f, S.warn * 0.5);
  assert.ok(f.boss.rammed(15, at) > 0, 'still coming: a ram hurts him');
  run(f, S.warn);
  assert.equal(f.boss.shock.phase, 'up');
  const hp = f.p.hp;
  const his = f.bv.hp;
  f.boss.t += BOSS.ram.cool + 0.01;
  assert.equal(f.boss.rammed(15, at), 0);
  assert.equal(f.bv.hp, his, 'nothing off him');
  assert.equal(hp - f.p.hp, S.damage.normal, 'the player shocked');
  assert.ok(f.toasts.some((t) => t.startsWith('SHOCKED!')));
  f.boss.rammed(3, at);
  assert.equal(hp - f.p.hp, S.damage.normal, 'one shock at a time');
  run(f, S.last);
  assert.equal(f.boss.shock, null);
  f.boss.t += BOSS.ram.cool + 0.01;
  assert.ok(f.boss.rammed(15, at) > 0, 'gone: rams hurt him again');
});

test('Doom Dart: onto the player\'s auto, beeping; left on, it goes off; a drift or the nitro throws it off', () => {
  const D = BOSS.dart;
  const f = fight({ gap: 30 });
  f.boss._dartStart();
  assert.ok(f.toasts.some((t) => t.startsWith('DOOM DART')));
  run(f, D.fly + 0.05);
  assert.equal(f.boss.dart.phase, 'stuck');
  const hp = f.p.hp;
  run(f, D.fuse);
  assert.equal(f.boss.dart, null);
  assert.equal(hp - f.p.hp, D.damage.normal);
  // drifted off
  const g = fight({ gap: 30 });
  g.boss._dartStart();
  run(g, D.fly + 0.3);
  g.p.driftAmt = 1;
  run(g, D.shake + 0.05);
  assert.equal(g.boss.dart.phase, 'off');
  assert.ok(g.toasts.includes('SHOOK IT OFF!'));
  g.p.driftAmt = 0;
  run(g, 1);
  assert.equal(g.boss.dart, null);
  assert.equal(g.p.hp, 100, 'no harm');
  // the nitro: off at once
  const h = fight({ gap: 30 });
  h.boss._dartStart();
  run(h, D.fly + 0.3);
  h.p.nitroActive = true;
  run(h, DT);
  assert.equal(h.boss.dart.phase, 'off');
});

test('the strategist: each power weighed by what the player is doing', () => {
  assert.equal(pickWeighted([['a', 1], ['b', 3]], 0.3), 'b');
  assert.equal(pickWeighted([['a', 1], ['b', 3]], 0.2), 'a');
  assert.equal(pickWeighted([], 0.5), null);
  const f = fight({ gap: 30 });
  for (const k in f.boss.cool) f.boss.cool[k] = 0;
  const w = (gap) => Object.fromEntries(f.boss._choices(gap));
  f.p.nitro = 1;
  const full = w(30);
  assert.ok(full.siphon > Math.max(...Object.entries(full).filter(([k]) => k !== 'siphon').map(([, x]) => x)), 'a full tank: the siphon first');
  f.p.nitro = 0;
  assert.equal(w(30).siphon, undefined, 'nothing to drink: no siphon');
  assert.ok(w(10).shock > w(30).shock, 'close: the armour');
  assert.ok(w(60).dart > w(30).dart, 'far back: the dart');
  f.boss.steady = 4;
  assert.ok(w(30).bolt > 2, 'holding a lane: the bolts');
});

test('Iron Ward: from its first flicker nothing gets through, from any side; gone, through again', () => {
  const f = fight({ gap: 30 });
  const { bv, boss } = f;
  const fwd = (m) => new THREE.Vector3(Math.sin(bv.heading) * m, 0, Math.cos(bv.heading) * m);
  const side = (m) => new THREE.Vector3(Math.cos(bv.heading) * m, 0, -Math.sin(bv.heading) * m);
  const around = [fwd(-20), fwd(20), side(15), side(-15), fwd(-0.3)].map((d) => bv.pos.clone().add(d));
  assert.ok(!boss.blocks(), 'no ward: nothing turned away');
  boss._wardUp();
  assert.equal(boss.ward.phase, 'warn');
  // (the user, 12 Dec: shields up, his health still went down: hit from beside him, or as it came)
  for (const from of around) assert.ok(boss.blocks(from), 'closing on him: turned away from every side');
  run(f, BOSS.ward.warn + 0.1);
  assert.equal(boss.ward.phase, 'up');
  // (Combat._hit asks nothing else before it takes a point off him)
  for (const from of around) assert.ok(boss.blocks(from), 'up: from behind, in front, either side and point blank');
  // a glance flares the dome
  boss.glance();
  assert.equal(boss.wardFlare, 1);
  run(f, BOSS.ward.last);
  assert.equal(boss.ward, null);
  assert.ok(!boss.blocks(), 'gone: through again');
});

test('Sky Fall: he steers round the red circles and the rubble on his line (the user, 12 Dec: he drove into them)', () => {
  const f = fight({ id: 'rift', gap: 30, s: 300 });
  const { boss, bv, track } = f;
  boss.world = 3;
  const lo = -track.hwAt(bv.proj.index) + 2;
  const hi = -lo;
  // nothing coming down: his own line
  assert.equal(boss.clearLine(bv.proj.s, 25, 0, lo, hi), null);
  // a circle right on his line 30 m ahead, and rubble ahead of that a lane over
  const fx = boss.fallFx;
  boss.fall = {
    t: 0,
    list: [
      { s: track.wrapS(bv.proj.s + 30), d: 0, warn: 1.6, t: 0.2, landed: false, life: 0, broken: false, fx: fx[0] },
      { s: track.wrapS(bv.proj.s + 45), d: 3.5, warn: 1, t: 2, landed: true, life: 1, broken: false, fx: fx[1] },
    ],
  };
  const c = boss.clearLine(bv.proj.s, 25, 0, lo, hi);
  assert.ok(c, 'something to dodge');
  const room = (it, r) => Math.abs(c.d - it.d) >= r + bv.halfW - 1e-6;
  assert.ok(room(boss.fall.list[0], BOSS.fall.radius), `clear of the circle (${c.d.toFixed(2)})`);
  assert.ok(room(boss.fall.list[1], BOSS.fall.rubble + 1.1), 'and of the rubble');
  assert.ok(c.d >= lo && c.d <= hi, 'on the road');
  assert.ok(c.slow === Infinity, 'a way round: no need to lift');
  // all of it well behind him: nothing to dodge
  for (const it of boss.fall.list) it.s = track.wrapS(bv.proj.s - 30);
  assert.equal(boss.clearLine(bv.proj.s, 25, 0, lo, hi), null);
});

test('a portal into a world built ahead swaps before the camera would be drawn inside its near reach of the window', () => {
  for (const speed of [20, 32, 45]) {
    const f = fight({ id: 'doom', gap: 30, s: 200 });
    const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 2000);
    Object.assign(f.game, { camera, world: { parkedFor: () => true } });
    f.bv.hp = f.bv.hpMax * (1 - BOSS.portal.at[0]) - 1;
    frame(f);
    const gt = f.boss.gate;
    assert.ok(gt);
    // the player past the window, the camera 6 m behind them, coming at it at their speed; as in
    // the game, each frame's step first (with the camera where it was drawn), then the camera moved
    // and the frame drawn
    f.p.speed = speed;
    f.bv.speed = speed + 5;
    let drawnAt = Infinity;
    for (let k = 0; k < 2000 && !f.game.rifted; k++) {
      frame(f);
      if (f.game.rifted) break;
      const fr = f.track.frameAt(f.track.wrapS(f.p.proj.s - 6));
      camera.position.set(fr.x, fr.y + 2.4, fr.z);
      camera.lookAt(f.p.pos);
      camera.updateMatrixWorld();
      const short = gt.gate.cameraShort(camera);
      if (f.track.deltaS(gt.s, f.p.proj.s) > 0) drawnAt = Math.min(drawnAt, short);
    }
    assert.equal(f.game.rifted, 'sky');
    assert.ok(drawnAt > camera.near, `${speed} m/s: never drawn within ${camera.near} m of the window (${drawnAt.toFixed(2)})`);
  }
});
