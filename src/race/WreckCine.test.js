import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { Vehicle } from '../vehicles/Vehicle.js';
import { LIVERIES } from '../vehicles/liveries.js';
import { Crashes } from './Crashes.js';
import { Combat } from '../weapons/Combat.js';
import { RacingData } from '../vehicles/AIDriver.js';
import { monotone, pathKeys, PATH, RIVAL_PATH } from './WreckCine.js';
import { mulberry32 } from '../world/textures.js';

// (just enough of the page: the letterbox, its word)
const el = () => ({ classList: { add() {}, remove() {}, toggle() {} }, textContent: '', offsetWidth: 0, className: '' });
globalThis.document ??= { body: el(), getElementById: () => el() };

const sink = new Proxy({}, { get: () => () => {} });

/**
 * A single-player race, the player's auto going `speed` m/s at (s, d) on
 * track `ti`, rivals that many metres up the road in the same lane (`rivals`),
 * the chase camera behind it; nothing drawn.
 */
function race({ ti = 1, s = 300, d = 1.5, speed = 25, rivals = [], net = null, frameTime = 1 / 60, width = 1280, height = 720 } = {}) {
  const track = new Track(TRACKS[ti]);
  const auto = (i, isPlayer, at, name) => {
    const v = new Vehicle({ track, livery: LIVERIES[i], model: { root: { visible: true } }, isPlayer });
    v.syncModel = () => {};
    v.name = name;
    v.place(at, d);
    v.vx = Math.sin(v.heading) * speed;
    v.vz = Math.cos(v.heading) * speed;
    v.speed = speed;
    v.snapRender();
    return v;
  };
  const p = auto(0, true, s, 'You');
  const others = rivals.map((gap, k) => auto(k + 1, false, s + gap, ['Pinky', 'Bunty', 'Raju'][k]));
  const camera = new THREE.PerspectiveCamera(66, width / height, 0.3, 2000);
  const events = { results: 0, word: [], countdown: [], toasts: [] };
  // the race's own camera, as it has it each frame before a shot takes over (right behind the player)
  const chase = {
    addShake() {},
    shake: 0,
    pos: new THREE.Vector3(),
    look: new THREE.Vector3(),
    roll: 0,
    fov: 66,
    widen: 1,
    screenFov: (f) => f,
    place() {
      const h = p.renderHeading;
      this.pos.set(p.renderPos.x - Math.sin(h) * 5.5, p.renderPos.y + 2.75, p.renderPos.z - Math.cos(h) * 5.5);
      this.look.set(p.renderPos.x + Math.sin(h) * 9, p.renderPos.y + 1.2, p.renderPos.z + Math.cos(h) * 9);
      camera.position.copy(this.pos);
      camera.lookAt(this.look);
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    },
  };
  const game = {
    scene: new THREE.Scene(),
    post: { params: { vignette: 0.24, saturation: 1, contrast: 1.08, warm: 0, flash: 0, flashColor: new THREE.Color(), aberration: 0, speedLines: 0, speedBlur: 0 } },
    particles: sink,
    audio: sink,
    haptics: sink,
    hud: { toast: (t) => events.toasts.push(t), comic() {}, countdown: (t) => events.countdown.push(t) },
    chase,
    camera,
    rewards: { scratch() {}, takedown() {}, wrecked() {} },
    settings: { difficulty: 'normal' },
    state: 'race',
    width,
    height,
    track,
    racing: new RacingData(track),
    player: p,
    vehicles: [p, ...others],
    laps: 3,
    race: { time: 30 },
    police: { drawn: [], units: [], pool: [], firedOn() {}, takedown() {} },
    ai: new Map(),
    input: {},
    frameTime,
    rawDt: 1 / 60,
    net: net && { byPid: new Map([['me', p]]) },
    mp: net && { me: 'me', supports: () => true, crash() {}, serverNow: () => 5000, gun() {} },
  };
  chase.place();
  // (Game.onWrecked, as far as the shot goes)
  game.onWrecked = () => {
    if (game.state !== 'race') return;
    game.state = 'wrecked';
    if (!game.crashes.wreck(p)) events.countdown.push('WRECKED!');
  };
  game.crashes = new Crashes(game);
  game.combat = new Combat(game);
  return { game, p, rivals: others, events, cine: game.crashes.wreckCine };
}

/** The player shoots rival `v` to pieces (the round that does it, landing). */
function shootDown(game, v) {
  v.hp = 1;
  game.combat._hit(v, 50, game.player, 'mg', v.pos.clone().add(new THREE.Vector3(0, 1, 0)), game.player.pos.clone());
}

/** Shot to pieces, from behind. */
function shoot(game, p) {
  const back = new THREE.Vector3(-Math.sin(p.heading), 0, -Math.cos(p.heading));
  p.hp = 1;
  game.combat._hit(p, 50, null, 'police', p.pos.clone().add(new THREE.Vector3(0, 1, 0)), p.pos.clone().addScaledVector(back, 20));
}

/**
 * The game loop, as Game.updateRace has it for this: the clock on the wall at
 * `fps` (the game's own stops at 1/15 s a frame), slowed by the shot. Calls
 * each(frame) after the camera. Stops when the shot (and `after` s more) is over.
 */
function play({ game, p, cine }, { fps = 60, after = 0, each = null, of = p } = {}) {
  const STEP = 1 / 120;
  const raw = 1 / fps;
  const dt = Math.min(raw, 1 / 15);
  let acc = 0;
  let wall = 0;
  let over = null;
  while (wall < 20) {
    if (!cine.active && over === null) over = wall;
    if (over !== null && wall >= over + after) break;
    game.rawDt = raw;
    const gd = dt * game.crashes.timeScale;
    game.crashes.drive(gd); // (a rival's shot: the player's auto driving itself)
    acc += gd;
    for (let n = 0; acc >= STEP && n < 8; n++) {
      for (const v of game.vehicles) if (v.crash) v.crash.step(STEP);
      else v.step(STEP);
      acc -= STEP;
    }
    for (const v of game.vehicles) v.interpolate(acc / STEP);
    game.crashes.update(gd, dt);
    game.combat.update(gd, dt);
    game.chase.place();
    game.crashes.camera(dt);
    game.camera.updateMatrixWorld();
    wall += raw;
    each?.({ wall, k: game.crashes.timeScale, c: of.crash });
  }
  return over;
}

test('the path between its keys: through every one, never past one, setting off and coming to rest gently', () => {
  const xs = [0, 1, 2.5, 3, 5];
  const ys = [0, 4, 4.5, 2, 2];
  for (let i = 0; i < xs.length; i++) assert.ok(Math.abs(monotone(xs, ys, xs[i]) - ys[i]) < 1e-9);
  let prev = monotone(xs, ys, 0);
  for (let x = 0.01; x <= 5; x += 0.01) {
    const y = monotone(xs, ys, x);
    // (between two keys it stays between them: no swinging past a mark and back)
    const i = xs.findIndex((k, j) => x >= k && x <= xs[j + 1]);
    assert.ok(y >= Math.min(ys[i], ys[i + 1]) - 1e-9 && y <= Math.max(ys[i], ys[i + 1]) + 1e-9, `x ${x.toFixed(2)}`);
    assert.ok(Math.abs(y - prev) < 0.1, 'no jump');
    prev = y;
  }
  assert.ok(Math.abs(monotone(xs, ys, 0.01) - ys[0]) < 0.01, 'sets off slowly');
});

test('round the wreck the camera only ever goes on, even from a chase camera caught off to one side', () => {
  for (const az0 of [-0.3, 0, 0.12, 0.6]) {
    const k = pathKeys(az0, 5.5, 2.7, 62, 0);
    assert.equal(k.t.length, PATH.length + 1);
    assert.equal(k.az[0], az0, 'from where the chase camera was');
    for (let i = 1; i < k.az.length; i++) assert.ok(k.az[i] >= k.az[i - 1], `${az0}: key ${i}`);
    assert.ok(k.az.at(-1) > 1, 'and on round past the front');
  }
});

test('single player: the player wrecked plays the slow-motion shot; online, or a game already crawling, the plain view', () => {
  const sp = race();
  shoot(sp.game, sp.p);
  assert.equal(sp.game.state, 'wrecked');
  assert.equal(sp.cine.active, true, 'the shot');
  assert.ok(sp.game.crashes.timeScale <= 0.03, 'time all but stopped on the blast');
  assert.equal(sp.game.crashes.crashCam, null, 'the shot has the camera');
  assert.deepEqual(sp.events.countdown, [], 'its own WRECKED!, at the end of it');

  const online = race({ net: true });
  shoot(online.game, online.p);
  assert.equal(online.game.state, 'wrecked');
  assert.equal(online.cine.active, false);
  assert.equal(online.game.crashes.timeScale, 1, 'nobody else’s race stops');
  assert.ok(online.game.crashes.crashCam, 'watched from behind and above');
  assert.deepEqual(online.events.countdown, ['WRECKED!']);

  const slow = race({ frameTime: 1 / 8 });
  shoot(slow.game, slow.p);
  assert.equal(slow.cine.active, false);
  assert.ok(slow.p.crash, 'it still goes over');
});

test('the shot: thrown up turning over, seconds in the air in slow motion, on its beats, then back to normal time and the results', () => {
  for (const speed of [0, 25, 58]) {
    const r = race({ speed });
    shoot(r.game, r.p);
    let top = { lift: 0, wall: 0 };
    let air = 0;
    let lowest = 1;
    let turned = 0;
    const q = r.p.crash.q.clone();
    const over = play(r, {
      each: ({ wall, k, c }) => {
        const lift = c.pos.y - c.groundY(c.pos.x, c.pos.z);
        if (lift > top.lift) top = { lift, wall };
        if (!c.grounded) air += 1 / 60;
        lowest = Math.min(lowest, k);
        turned += 2 * Math.acos(Math.min(1, Math.abs(q.dot(c.q))));
        q.copy(c.q);
      },
    });
    const landed = r.cine.s.landedAt;
    assert.ok(top.lift > 2.6, `${speed} m/s: up ${top.lift.toFixed(2)} m`);
    assert.ok(Math.abs(top.wall - 4.3) < 0.5, `${speed} m/s: at the top at ${top.wall.toFixed(2)} s`);
    assert.ok(Math.abs(landed - 6) < 0.6, `${speed} m/s: down at ${landed.toFixed(2)} s`);
    assert.ok(air > 4.5, `${speed} m/s: ${air.toFixed(1)} s in the air`);
    assert.ok(turned > Math.PI * 1.4, `${speed} m/s: turned over ${(turned / Math.PI / 2).toFixed(2)} times`);
    assert.ok(lowest <= 0.03);
    assert.ok(over > 7.5 && over < 10, `${speed} m/s: ${over.toFixed(1)} s`);
    assert.equal(r.game.crashes.timeScale, 1, 'time back to normal');
    assert.equal(r.p.model.root.visible, true);
  }
});

test('the camera never cuts: one move from behind, round its side to the front and down to the road, never into the wreck or off the road', () => {
  for (const [ti, d] of [[1, 1.5], [8, 4], [8, -4], [2, 0]]) {
    const r = race({ ti, d });
    shoot(r.game, r.p);
    const tr = r.game.track;
    const cam = r.game.camera.position;
    const last = cam.clone();
    const pj = { index: 0, s: 0, d: 0, y: 0 };
    let fastest = 0;
    let nearest = 99;
    let low = 99;
    let widest = 0;
    const seen = new Set();
    play(r, {
      each: ({ c }) => {
        fastest = Math.max(fastest, cam.distanceTo(last) * 60);
        last.copy(cam);
        nearest = Math.min(nearest, cam.distanceTo(c.renderPos));
        tr.project(cam.x, cam.z, c.proj.index, pj);
        widest = Math.max(widest, Math.abs(pj.d));
        low = Math.min(low, cam.y - pj.y);
        // where round the wreck it is: behind, beside, in front (along the road the way it was going)
        const s = r.cine.s;
        const o = cam.clone().sub(c.renderPos);
        const along = o.x * s.F.x + o.z * s.F.z;
        const across = Math.abs(o.x * s.F.z - o.z * s.F.x);
        if (along < -2 && across < 2) seen.add('behind');
        if (Math.abs(along) < 1.5 && across > 2.5) seen.add('side');
        if (along > 2.5) seen.add('front');
      },
    });
    const where = `${tr.layout.id} d ${d}`;
    assert.ok(fastest < 20, `${where}: fastest ${fastest.toFixed(1)} m/s (no cut)`);
    assert.ok(nearest > 3, `${where}: ${nearest.toFixed(2)} m from the wreck at the nearest`);
    assert.ok(widest <= tr.halfWidth - 0.3, `${where}: ${widest.toFixed(2)} m out, the road ${tr.halfWidth}`);
    assert.ok(low > 0.1 && low < 0.4, `${where}: down to ${low.toFixed(2)} m over the road`);
    assert.deepEqual([...seen].sort(), ['behind', 'front', 'side'], where);
  }
});

test('the shot keeps to the clock on the wall: a frame rate that drops mid-shot does not drag it out', () => {
  const random = Math.random;
  const length = (fps, seed) => {
    Math.random = mulberry32(seed); // (the same throw at every frame rate: only the frame rate differs)
    try {
      const r = race();
      shoot(r.game, r.p);
      return play(r, { fps });
    } finally {
      Math.random = random;
    }
  };
  for (const seed of [1, 7, 42]) {
    const smooth = length(60, seed);
    const slow = length(20, seed);
    assert.ok(Math.abs(slow - smooth) < 0.6, `seed ${seed}: ${slow.toFixed(1)} s at 20 fps, ${smooth.toFixed(1)} at 60`);
    const crawl = length(4, seed);
    assert.ok(crawl <= 11.3, `seed ${seed}: ${crawl.toFixed(1)} s at 4 fps: over by the longest it may last`);
  }
});

test('a narrow screen keeps the auto in the picture from further off', () => {
  const nearest = (width, height) => {
    const r = race({ width, height });
    shoot(r.game, r.p);
    let n = 99;
    play(r, { each: ({ wall, c }) => wall > 1 && (n = Math.min(n, r.game.camera.position.distanceTo(c.renderPos))) });
    return n;
  };
  const wide = nearest(1280, 720);
  const phone = nearest(360, 800);
  assert.ok(phone > wide + 1.5, `upright phone ${phone.toFixed(1)} m, laptop ${wide.toFixed(1)} m`);
});

test('skipped (the results): time back to normal at once, the letterbox gone, the camera drifting on round the wreck', () => {
  const r = race();
  shoot(r.game, r.p);
  play(r, { each: ({ wall }) => wall > 2.5 && r.cine.active && (r.game.state = 'results', r.cine.end()) });
  assert.equal(r.cine.active, false);
  assert.equal(r.game.crashes.timeScale, 1);
  assert.ok(r.cine.s?.over, 'the camera still on the wreck behind the results');
  const before = r.game.camera.position.clone();
  for (let i = 0; i < 60; i++) {
    r.game.crashes.update(1 / 60, 1 / 60);
    r.game.crashes.camera(1 / 60);
  }
  const moved = r.game.camera.position.distanceTo(before);
  assert.ok(moved > 0.05 && moved < 6, `drifting: ${moved.toFixed(2)} m in a second`);
  r.game.crashes.reset();
  assert.equal(r.cine.s, null, 'a new race: gone');
});

test('behind the results the camera is calm: no shake, no hops, even with a skipped shot’s wreck crashing down behind them', () => {
  const r = race();
  const g = r.game;
  shoot(g, r.p);
  // skipped as it goes up: time back to normal, the wreck still in the air
  play(r, { each: ({ wall }) => wall > 1.0 && r.cine.active && (g.state = 'results', r.cine.end()) });
  assert.ok(r.cine.s?.over);
  g.chase.shake = 0.6; // (what there was as the shot ended)
  const STEP = 1 / 120;
  let acc = 0;
  const path = [];
  for (let i = 0; i < 180; i++) {
    const dt = 1 / 60;
    acc += dt;
    for (let n = 0; acc >= STEP && n < 8; n++) {
      for (const v of g.vehicles) if (v.crash) v.crash.step(STEP);
      else v.step(STEP);
      acc -= STEP;
    }
    for (const v of g.vehicles) v.interpolate(acc / STEP);
    g.crashes.update(dt, dt);
    if (i === 30) g.chase.shake = 1.2; // (it lands hard behind them)
    g.chase.place();
    g.crashes.camera(dt);
    path.push(g.camera.position.clone());
  }
  let jolt = 0;
  for (let i = 12; i < path.length; i++) jolt = Math.max(jolt, path[i].clone().sub(path[i - 1]).sub(path[i - 1].clone().sub(path[i - 2])).length());
  assert.ok(jolt < 0.03, `one calm drift (${jolt.toFixed(3)} m a frame)`);
  assert.equal(g.chase.shake, 0, 'the race’s shake run down meanwhile');
});

test('the grade it leaves is the time of day’s, not the one the game started with', () => {
  const r = race();
  const pp = r.game.post.params;
  pp.vignette = 0.16; // (a time of day's, set after the game started)
  pp.saturation = 1.04;
  shoot(r.game, r.p);
  play(r);
  assert.equal(pp.vignette, 0.16);
  assert.equal(pp.saturation, 1.04);
});

test('under an underpass’s roof the blast throws the auto lower, and the camera stays under it', () => {
  const t = new Track(TRACKS[0]);
  let s = 0;
  while (!t.roofed[t.indexAt(s)]) s += 2;
  const r = race({ ti: 0, s: s + 10, d: 0, speed: 20 });
  shoot(r.game, r.p);
  assert.ok(r.p.crash.vel.y < 5, `thrown up at ${r.p.crash.vel.y.toFixed(1)} m/s`);
  const tr = r.game.track;
  const cam = r.game.camera.position;
  const pj = { index: 0, s: 0, d: 0, y: 0 };
  let top = 0;
  let camTop = 0;
  play(r, {
    each: ({ wall, c }) => {
      top = Math.max(top, c.pos.y - c.groundY(c.pos.x, c.pos.z));
      tr.project(cam.x, cam.z, c.proj.index, pj);
      if (wall > 0.7 && tr.roofed[pj.index]) camTop = Math.max(camTop, cam.y - pj.y);
    },
  });
  assert.ok(top < 2.2, `its middle ${top.toFixed(2)} m up`);
  assert.ok(camTop > 0 && camTop <= 3.7, `the camera under the roof: up to ${camTop.toFixed(2)} m`);
});

test('the camera goes up over traffic where it would be, never into a jeep alongside the wreck', () => {
  const r = race({ d: 0 });
  const g = r.game;
  // a jeep stopped just where the side of the shot goes (both sides: whichever it picks)
  const jeeps = [-4.3, 4.3].map((d) => {
    const u = new Vehicle({ track: g.track, livery: LIVERIES[3], model: { root: { visible: true } } });
    Object.assign(u, { police: true, kind: 'jeep', halfW: 0.92, radius: 0.88, circleOffset: 1.22, bodyTop: 2.3, syncModel() {} });
    u.place(318, d);
    u.snapRender();
    return u;
  });
  g.police.drawn = jeeps;
  shoot(g, r.p);
  let inside = 99;
  let over = 0;
  play(r, {
    each: ({ wall }) => {
      if (wall < 0.6) return;
      for (const u of jeeps) {
        inside = Math.min(inside, u.gapTo(g.camera.position));
        if (u.gapTo(g.camera.position) < 0.5) over = Math.max(over, g.camera.position.y - u.pos.y);
      }
    },
  });
  assert.ok(inside > 0.3, `${inside.toFixed(2)} m from a jeep at the nearest`);
  assert.ok(over === 0 || over > 2.3, 'over its roof when it comes close');
});

test('a shortcut’s lane is not the race road the shot is laid out on: the plain view there', () => {
  const r = race();
  r.p.sc = { halfWidth: 3.4 };
  shoot(r.game, r.p);
  assert.equal(r.cine.active, false);
  assert.equal(r.game.state, 'wrecked');
});

// ---- a rival the player shoots to pieces: the first of the race
test('the first rival the player shoots to pieces in a race gets the shot, the player’s auto driving itself; the next one does not', () => {
  const r = race({ rivals: [20, 35] });
  const [a, b] = r.rivals;
  const p = r.p;
  shootDown(r.game, a);
  assert.ok(a.crash, 'over it goes');
  assert.equal(r.cine.active, true);
  assert.equal(r.cine.s.kind, 'rival');
  assert.equal(r.cine.s.v, a);
  assert.equal(r.game.state, 'race', 'the race goes on round it');
  assert.ok(r.game.crashes.pilot, 'the player’s auto drives itself meanwhile');
  assert.ok(r.game.crashes.timeScale <= 0.03, 'time all but stopped on the blast');
  assert.deepEqual(r.events.toasts, [], 'its name is in the shot, not a toast under it');
  const skill = r.cine.s.saved.skill;
  let lowest = 1;
  const over = play(r, { of: a, each: ({ k }) => (lowest = Math.min(lowest, k)) });
  assert.ok(lowest <= 0.03);
  assert.ok(over > 4.5 && over < 8.5, `${over.toFixed(1)} s`);
  assert.equal(r.cine.s, null, 'over');
  assert.equal(r.game.crashes.timeScale, 1);
  assert.equal(r.game.crashes.pilot, null, 'the wheel back');
  assert.equal(p.skill, skill);
  // the next one: just the wreck
  shootDown(r.game, b);
  assert.ok(b.crash);
  assert.equal(r.cine.active, false);
  assert.deepEqual(r.events.toasts, ['BUNTY WRECKED!']);
  // and a new race: the first one gets it again
  r.game.crashes.reset();
  assert.equal(r.cine.rivalDone, false);
});

test('a rival’s shot is only for one up the road ahead and in reach, smoothly, away from the finish, single player, with no other scene on', () => {
  const tries = {
    behind: (r) => r.rivals[0].place(280, 1.5),
    'too far': (r) => r.rivals[0].place(370, 1.5),
    crawling: (r) => (r.game.frameTime = 1 / 8),
    'the finish': (r) => (r.p.progress = r.game.laps * r.game.track.length - 100),
    'a takedown': (r) => (r.game.crashes.cine = { victim: null }),
    'the player wrecked': (r) => (r.p.wrecked = 3),
  };
  for (const [why, setup] of Object.entries(tries)) {
    const r = race({ rivals: [20] });
    setup(r);
    shootDown(r.game, r.rivals[0]);
    r.game.crashes.cine = null;
    assert.ok(r.rivals[0].crash, `${why}: it still goes over`);
    assert.equal(r.cine.active, false, why);
    assert.equal(r.cine.rivalDone, false, `${why}: kept for a later one`);
  }
  // online there are no CPU rivals (a friend's own browser wrecks them): never a shot
  const r = race({ rivals: [20] });
  r.game.net = { byPid: new Map() };
  r.rivals[0].startCrash({ proj: { ...r.rivals[0].proj } });
  assert.equal(r.game.crashes.shotDown(r.rivals[0]), false);
});

test('a rival’s shot: from the player’s view in to the wreck, down to the road under it, and back into the player’s view exactly, never a jump', () => {
  for (const [ti, gap, speed] of [[1, 20, 25], [1, 45, 25], [1, 8, 25], [8, 15, 20], [0, 30, 40]]) {
    const r = race({ ti, rivals: [gap], speed });
    const a = r.rivals[0];
    const g = r.game;
    shootDown(g, a);
    assert.equal(r.cine.active, true, `${ti}/${gap}`);
    const path = [];
    let low = 99;
    let nearest = 99;
    let glide = 99;
    let near = 99;
    play(r, {
      of: a,
      each: ({ c }) => {
        const cam = g.camera.position;
        path.push(cam.clone());
        low = Math.min(low, cam.y - c.groundY(cam.x, cam.z));
        const s = r.cine.s;
        // (the shot's own moves; gliding back, it ends where the race's camera is, wherever that is)
        if (s && !s.out) nearest = Math.min(nearest, cam.distanceTo(c.renderPos));
        else if (s) glide = Math.min(glide, cam.distanceTo(c.renderPos));
        near = Math.min(near, r.p.gapTo(cam));
      },
    });
    // the frame after: the race's own camera, right where the shot left it
    const left = g.camera.position.clone();
    g.chase.place();
    const where = `${g.track.layout.id} ${gap} m at ${speed} m/s`;
    assert.ok(left.distanceTo(g.camera.position) < 1e-6, `${where}: handed back exactly`);
    // no jump: frame to frame the move changes smoothly (a cut is metres in one frame)
    let jolt = 0;
    for (let i = 14; i < path.length; i++) {
      const v1 = path[i].clone().sub(path[i - 1]);
      const v0 = path[i - 1].clone().sub(path[i - 2]);
      jolt = Math.max(jolt, v1.sub(v0).length());
    }
    assert.ok(jolt < 0.15, `${where}: ${jolt.toFixed(3)} m`);
    assert.ok(low < 0.4, `${where}: down to ${low.toFixed(2)} m over the road`);
    assert.ok(nearest > 2.3 && nearest < 6, `${where}: in to ${nearest.toFixed(1)} m of the wreck, never into it`);
    assert.ok(glide > 1.2, `${where}: gliding back, past it (${glide.toFixed(2)} m)`);
    assert.ok(near > 0.3, `${where}: never into the player’s own auto (${near.toFixed(2)} m)`);
  }
});

test('in a rival’s shot nobody fires but the player, whose rounds go on a moment into the wreck and through it', () => {
  const r = race({ rivals: [20, 0.01] });
  const [a, b] = r.rivals;
  const g = r.game;
  b.place(285, -2); // (a rival behind the player, the player in its sights, mid-burst)
  Object.assign(b.arms, { trigger: true, target: r.p });
  const shots = [];
  // (whose round: the auto nearest its muzzle, there and then)
  const by = (from) => [r.p, b].reduce((x, y) => (x.renderPos.distanceTo(from) < y.renderPos.distanceTo(from) ? x : y));
  g.combat.fx = { tracer: (from, to, o) => shots.push({ by: by(from), o, t: g.combat.t }), flash() {}, update() {}, clear() {}, setTimeScale() {} };
  shootDown(g, a);
  const at = g.combat.t;
  play(r, { of: a });
  const after = shots.filter((s) => s.t > at);
  const mine = after.filter((s) => s.by === r.p);
  assert.ok(mine.length >= 2, `the player’s guns on into it (${mine.length})`);
  assert.ok(mine.some((s) => s.o.target === a), 'and into it they go');
  assert.equal(after.filter((s) => s.by === b).length, 0, 'nobody else');
  assert.ok(Math.max(...mine.map((s) => s.t)) - at < 0.6, 'a moment, then they let up');
  // a round arriving in the wreck while its shot is on goes clean through
  const r2 = race({ rivals: [20] });
  const g2 = r2.game;
  const got = [];
  g2.combat.fx = { tracer: (from, to, o) => got.push(o), flash() {}, update() {}, clear() {}, setTimeScale() {} };
  r2.rivals[0].hp = 1;
  while (!got.some((o) => o.target === r2.rivals[0])) g2.combat._round(r2.p, r2.p.pos.clone().setY(1.2), r2.rivals[0], { weapon: 'mg', damage: 50, acc: 1, range: 70 });
  const killer = got.find((o) => o.target === r2.rivals[0]);
  assert.ok(killer.onArrive(r2.rivals[0].pos.clone().setY(1)) > 2, 'the round that did it, through the tin');
  assert.equal(r2.cine.active, true);
});

test('wrecked during a rival’s shot: the player’s own shot takes over, the wheel no longer driving itself', () => {
  const r = race({ rivals: [20] });
  const g = r.game;
  shootDown(g, r.rivals[0]);
  assert.equal(r.cine.s.kind, 'rival');
  // (a grenade already on its way, say)
  r.p.hp = 1;
  g.combat._hit(r.p, 50, null, 'grenade', r.p.pos.clone(), r.p.pos.clone(), true);
  assert.equal(g.state, 'wrecked');
  assert.equal(r.cine.s.kind, 'own');
  assert.equal(r.cine.s.v, r.p);
  assert.equal(g.crashes.pilot, null);
});

test('a rival’s path: in to the wreck, round its side, down to the road, still round it as it lands', () => {
  const k = pathKeys(0, 25, 2.8, 66, 0, RIVAL_PATH, 1.5);
  assert.equal(k.t[1], 1.5, 'gets there after the fly in');
  assert.ok(k.r[1] < 6 && k.h.at(-1) < 0.5);
  for (let i = 1; i < k.az.length; i++) assert.ok(k.az[i] >= k.az[i - 1]);
});

// ---- the last round, followed in (the user's rule: slow motion from the round that will finish it)
/** Rounds that fly and land as the game's tracers do: at the round's speed, on their mark. */
function flyRounds(game) {
  const list = [];
  game.combat.fx = {
    tracers: list,
    tracer(from, to, o) {
      const tr = { from: from.clone(), to: to.clone(), o, t: 0, done: false };
      list.push(tr);
      return tr;
    },
    flash() {},
    clear() {},
    setTimeScale() {},
    update(dt) {
      for (const tr of list) {
        tr.t += dt;
        const end = tr.o.target ? game.combat._worldOf(tr.o.target, tr.o.local, new THREE.Vector3()) : tr.to;
        if (!tr.done && tr.t * 330 >= tr.from.distanceTo(end)) {
          tr.done = true;
          tr.o.onArrive?.(end);
        }
      }
    },
  };
  return list;
}

/** The player fires at rival `v` (a round from its guns, `damage` of it) until one is on its way to hit it. */
function fireAt(game, v, damage = 50) {
  const p = game.player;
  const before = game.combat.fx.tracers.length;
  for (let k = 0; k < 80; k++) {
    game.combat._round(p, p.pos.clone().setY(p.pos.y + 1.2), v, { weapon: 'mg', damage, acc: 1, range: 70 });
    if (game.combat.fx.tracers.slice(before).some((t) => t.o.target === v)) return;
  }
}

test('the round that will finish a rival: slow motion from the trigger, the camera riding in behind it, then the wreck, then back to the player', () => {
  for (const gap of [12, 25, 45]) {
    const r = race({ rivals: [gap] });
    const g = r.game;
    const a = r.rivals[0];
    flyRounds(g);
    a.hp = 1;
    fireAt(g, a);
    assert.equal(r.cine.s?.stage, 'follow', `${gap} m: from the trigger`);
    assert.ok(g.crashes.timeScale <= 0.01, `${gap} m: time all but stopped as it leaves the barrel`);
    assert.equal(a.crash, null, 'not hit yet');
    const round = r.cine.s.round;
    let rode = 99; // (how close behind the round the camera rode, once on its tail)
    let hitAt = null;
    const path = [];
    play(r, {
      of: a,
      each: ({ wall }) => {
        const s = r.cine.s;
        path.push(g.camera.position.clone());
        if (s?.stage === 'follow' && wall > 0.6 && round.left() > 0.002) rode = Math.min(rode, g.camera.position.distanceTo(round.pos(new THREE.Vector3())));
        if (hitAt === null && a.crash) hitAt = wall;
      },
    });
    assert.ok(hitAt > 1 && hitAt < 2.4, `${gap} m: it gets there ${hitAt?.toFixed(2)} s on`);
    assert.ok(rode < 3, `${gap} m: the camera right behind it (${rode.toFixed(2)} m)`);
    let jolt = 0;
    for (let i = 14; i < path.length; i++) jolt = Math.max(jolt, path[i].clone().sub(path[i - 1]).sub(path[i - 1].clone().sub(path[i - 2])).length());
    assert.ok(jolt < 0.12, `${gap} m: one smooth move (${jolt.toFixed(3)} m a frame)`);
    assert.equal(r.cine.s, null, 'over');
    assert.equal(g.crashes.timeScale, 1);
    assert.equal(g.crashes.pilot, null);
    const left = g.camera.position.clone();
    g.chase.place();
    assert.ok(left.distanceTo(g.camera.position) < 1e-6, 'back in the player’s view exactly');
  }
});

test('riding in, the round never brakes: one steady crawl into the hit; the camera lets it go on in, at rest as it hits', () => {
  for (const gap of [10, 30, 60]) {
    const r = race({ rivals: [gap] });
    const g = r.game;
    const a = r.rivals[0];
    flyRounds(g);
    a.hp = 1;
    fireAt(g, a);
    assert.equal(r.cine.s?.stage, 'follow');
    const round = r.cine.s.round;
    let lastK = 0;
    let slowed = 0; // (the most time's pace came down once on the round's tail)
    let fastest = 0; // (the round, on the wall's clock)
    let prev = null;
    let atHit = null; // (the camera's speed as the round hits)
    let was = null;
    play(r, {
      of: a,
      each: ({ k }) => {
        const s = r.cine.s;
        const cam = g.camera.position.clone();
        if (s?.stage === 'follow' && s.t > 0.6) {
          slowed = Math.max(slowed, lastK - k);
          lastK = k;
          const at = round.pos(new THREE.Vector3());
          if (was) fastest = Math.max(fastest, at.distanceTo(was) * 60);
          was = at;
        }
        if (atHit === null && a.crash) atHit = prev ? cam.distanceTo(prev) * 60 : 0;
        prev = cam;
      },
    });
    assert.ok(slowed < 1e-4, `${gap} m: time never slows on the way in (down ${slowed.toFixed(4)})`);
    assert.ok(fastest < 60, `${gap} m: the round crosses the picture at ${fastest.toFixed(1)} m/s, no faster`);
    assert.ok(atHit !== null && atHit < 4, `${gap} m: the camera all but still as it hits (${atHit?.toFixed(1)} m/s)`);
  }
});

test('riding in past traffic: never into it, the round kept in the picture all the way in', () => {
  for (const lat of [-1.4, 0, 1.4]) {
    const r = race({ rivals: [14, 32] });
    const g = r.game;
    const [by, a] = r.rivals;
    // an auto on the way: alongside the line of fire, or right in it
    by.place(314, 1.5 + lat);
    by.vx = Math.sin(by.heading) * 25;
    by.vz = Math.cos(by.heading) * 25;
    by.snapRender();
    flyRounds(g);
    a.hp = 1;
    fireAt(g, a);
    assert.equal(r.cine.s?.stage, 'follow');
    const round = r.cine.s.round;
    let inside = 0;
    let lost = 0;
    let frames = 0;
    play(r, {
      of: a,
      each: () => {
        const s = r.cine.s;
        if (s?.stage !== 'follow') return;
        const cam = g.camera.position;
        const dx = cam.x - by.renderPos.x;
        const dz = cam.z - by.renderPos.z;
        const sn = Math.sin(by.renderHeading);
        const cs = Math.cos(by.renderHeading);
        const across = Math.abs(dx * cs - dz * sn) - by.halfW;
        const along = Math.abs(dx * sn + dz * cs) - by.circleOffset - by.radius;
        if (across < 0.3 && along < 0.3 && cam.y < by.renderPos.y + by.bodyTop + 0.3) inside++;
        if (s.t > 0.5 && round.left() > 0) {
          frames++;
          const at = round.pos(new THREE.Vector3()).project(g.camera);
          if (Math.abs(at.x) > 0.95 || Math.abs(at.y) > 0.95 || at.z > 1) lost++;
        }
      },
    });
    assert.equal(inside, 0, `${lat} m: the lens never in the auto on the way`);
    assert.ok(frames > 20, 'rode in');
    assert.equal(lost, 0, `${lat} m: the round out of the picture ${lost} frames of ${frames}`);
  }
});

test('only the round that does it: one that leaves it standing gets no slow motion; of several on their way, the one that takes it to nothing', () => {
  const r = race({ rivals: [20] });
  const g = r.game;
  const a = r.rivals[0];
  const list = flyRounds(g);
  a.hp = 10;
  fireAt(g, a, 4); // (4 of 10)
  assert.equal(r.cine.active, false);
  fireAt(g, a, 4); // (8 of 10, with the first still on its way)
  assert.equal(r.cine.active, false);
  fireAt(g, a, 4); // (12 of 10: this one)
  assert.equal(r.cine.s?.stage, 'follow');
  const third = list.filter((t) => t.o.target === a).at(-1);
  assert.ok(r.cine.s.round.pos(new THREE.Vector3()).distanceTo(third.from) < 0.5, 'riding behind the third round, not the first');
  assert.equal(a.pending > 0, true, 'what’s on its way, counted');
});

test('a rocket locked on a rival it will finish rides in from the launch; one that blows up short of it sends the camera home, the shot kept for later', () => {
  const r = race({ rivals: [30] });
  const g = r.game;
  const a = r.rivals[0];
  a.hp = 20;
  g.combat._launch(r.p, 'rocket', a);
  assert.equal(r.cine.s?.stage, 'follow');
  assert.equal(r.cine.s.round.kind, 'rocket');
  // it hits a lamp post, say: gone, and the rival standing
  g.combat.projectiles.length = 0;
  let stage = null;
  play(r, { of: r.p, each: () => (stage ||= r.cine.s?.stage === 'back' ? 'back' : null) });
  assert.equal(stage, 'back', 'home to the player');
  assert.equal(r.cine.active, false);
  assert.equal(g.crashes.timeScale, 1);
  assert.equal(g.crashes.pilot, null);
  assert.equal(r.cine.rivalDone, false, 'kept for a later one');
  const left = g.camera.position.clone();
  g.chase.place();
  assert.ok(left.distanceTo(g.camera.position) < 1e-6, 'in the player’s view exactly');
});

test('a grenade a rival is about to drive onto, which will finish it: the camera on it as the rival comes', () => {
  const r = race({ rivals: [-14] });
  const g = r.game;
  const a = r.rivals[0]; // (behind the player, coming up at it)
  a.hp = 10;
  a.vx = Math.sin(a.heading) * 30;
  a.vz = Math.cos(a.heading) * 30;
  g.combat._launch(r.p, 'grenade', null);
  const gr = g.combat.projectiles.at(-1);
  // lying in the road just ahead of the rival, in its way
  gr.pos.set(a.pos.x + Math.sin(a.heading) * 7, a.pos.y + 0.12, a.pos.z + Math.cos(a.heading) * 7);
  gr.vel.set(0, 0, 0);
  gr.t = 0.5;
  g.combat._stepProjectiles(1 / 120);
  assert.equal(r.cine.s?.stage, 'follow');
  assert.equal(r.cine.s.round.kind, 'grenade');
  assert.equal(r.cine.s.v, a);
});
