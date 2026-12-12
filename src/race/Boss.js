import * as THREE from 'three';
import { PHYS, knock } from '../vehicles/Vehicle.js';
import { BossGate } from './BossGate.js';

/**
 * Dr. D, the Doomsday event's boss (race/doomsday.js): an AIDriver on his own
 * auto (the 'drd' livery), tough, kept on a leash ahead of the player, with
 * three powers, each shown coming at least 0.8 s before it lands (the rule in
 * the event's design: a hit is always the player's own fault).
 *
 *  - The leash: about 30 m ahead (BOSS.leash.hold), never lapping the player.
 *    Fallen behind, he eases off; passed, he comes back past (AIDriver drives, this sets
 *    how fast it may: v.skill, after AIDriver.update each frame).
 *  - Iron Ward: a hex dome for 4 s, closing round him over 1 s first.
 *    From its first flicker nothing hurts him, from any side: rounds, rockets
 *    and mines glance off (Combat._hit asks `blocks`), the dome flaring as they do.
 *  - Hex Bolts: two green lines burn along the road between him and where the
 *    player will be in 1.1 s (one on their lane, one beside it); then a bolt
 *    flies back from his tail down each. Inside a line when its bolt passes,
 *    a heavy hit and a shove sideways; off it, or through it on nitro,
 *    nothing. (The first lines lay behind the player, who drove off their end
 *    before the bolts came: the user saw two green lines and no attack.)
 *  - Rift Step: kept under fire for 3 s, a green ring spins open in front of
 *    him (0.9 s), he goes into it and comes out 100 m on. 15 s before again.
 *
 * Step 2 (the user, 11 Dec: "Dr. D should wreck me also, hit me and fire me
 * too, according to his power, turn around sometimes or teleport behind me"):
 *  - His guns: whenever the player is in front of him (passed him, or he has
 *    turned on them), a green line locks on for 0.8 s, then bursts.
 *  - Iron Turn: sparks off his back wheels 0.9 s, then he spins round and
 *    drives backwards in front of the player, guns on them, and spins back.
 *  - Rift Strike: a ring opens behind the player and to one side (1 s), he
 *    comes out of it at speed, draws level and swerves into them (brake, swerve
 *    away, or nitro off).
 *  - The portals (the user, 11 Dec: "attached from one city to another"): a
 *    third of his health gone in Doom City, two thirds in Sky City, a stone or
 *    chrome ring (race/BossGate.js) rises across the road ahead of him with
 *    the next world seen through it; he drives in, and the player after him
 *    crosses (Game._riftTo: the last picture held, pushed in, faded onto the
 *    new world), the fight going on.
 *  - Iron Twins (Sky City): two copies flash in beside him (0.8 s) and ride
 *    with him; they soak up rounds and rockets and break in a few hits. Only
 *    the real one has the cape.
 *
 * Step 3 (the Collision, world 3):
 *  - Rams hurt him (the user: "is hitting the Dr. D on high speed and wrecking
 *    him will decrease his power?"): a hit on him from 5 m/s of closing speed
 *    takes 3 to 20 (BOSS.ram), not while he's striking at the player.
 *  - Sky Fall: red circles on the road where pieces of the other worlds will
 *    land (1.4-2.1 s); inside one, a heavy hit. What lands stays a while as
 *    rubble: a bump for the player, a hard hit for him if he drives into it.
 *    It's his own attack, so he steers round the circles and the rubble
 *    (clearLine, asked by his AIDriver; the user, 12 Dec).
 *  - Wrecked there, his wreck comes down on his throne (race/ThroneCine.js).
 * The scripted moves (the turn, the strike) drive his auto here, its physics
 * off (Vehicle.scripted), as FinishCine drives the player's.
 *
 * Step 5 (the user, 12 Dec, a list of a comic villain's powers: "check if we can use
 * any of these powers in our Dr. D auto"; his force field, blasts, teleport, robot
 * doubles and armour were here already; mind swaps, hypnosis and time travel left
 * out: they'd take the auto out of the player's hands, or the race clock):
 *  - Siphon: a green line from him to the player (1 s forming), then it drinks
 *    their nitro for up to 3 s, healing him (never back past a portal's share).
 *    Burning the nitro snaps it: use it or lose it.
 *  - Shock Armour: sparks for 0.9 s, then lightning over his auto for 4.5 s:
 *    touching him then shocks the player, and a ram costs him nothing.
 *  - Doom Dart: one off his roof onto the player's auto (0.8 s), then 2.2 s of
 *    beeping; a drift or the nitro throws it off, else it goes off.
 *  - The strategist: each power weighed by what the player is doing (_choices):
 *    their nitro full, the siphon; close or ramming, the armour; shooting him, the
 *    ward; holding a lane, the bolts; far back, the dart and the strike.
 *
 * Single player only. Removed with the event (see race/doomsday.js).
 */

export const BOSS = {
  // (tested 11 Dec on Normal: aimed, guns only, held on him most of the way, 440 left him at
  // 56 at 0:00, about 2.1 a second; with a good player's rifles and rockets on top, 380
  // went down with about 40 s left, as the event's design wants. Step 2, his attacks and
  // the portal: a test player under them did a quarter less to him in the same time, so
  // 40 off each)
  hp: { easy: 260, normal: 340, hard: 420 },
  // the leash (m ahead of the player, by progress round the lap). hold: where he settles,
  // by difficulty, inside the guns' 45 m (the first test, on steps of speed by the gap,
  // had him 45 to 70 m out, past their reach: 30 hp off him in 3 minutes of fire). He
  // matches the player's speed there, quicker closer, slower further (pull: how much
  // per hold's worth off it); far: past it he all but waits.
  leash: { near: 20, far: 120, hold: { easy: 24, normal: 30, hard: 36 }, pull: 0.35, min: 0.3, max: 1.3 },
  // s between powers (none in the first `calm` s); each power's own cooldown
  gap: { easy: [10, 13], normal: [7, 10], hard: [5, 8] },
  calm: 8,
  ward: { warn: 1.0, last: 4, cool: 14 }, // (all round him, from its first flicker: blocks)
  // Hex Bolts: `warn` s of the lines charging, then the bolts fly back from him down them at
  // `speed` m/s; `width` m wide (hit within it and 0.7 m more: the auto's own half width)
  bolt: { warn: 1.1, cool: 9, damage: 16, width: 1.7, shove: 6.5, speed: 240 },
  rift: { fire: 3, warn: 0.9, jump: 100, cool: 15 },
  // his guns: on whoever is in front of him (cone: cos of the half-angle) and in range, the
  // lock-on line first; damage a round and the rest between bursts by difficulty
  gun: { lock: 0.8, range: 55, cone: 0.82, rate: 8, acc: 0.85, damage: { easy: 1, normal: 1.25, hard: 1.6 }, burst: [0.9, 1.3], rest: { easy: [1.6, 2.2], normal: [1.1, 1.6], hard: [0.7, 1.1] } },
  // Iron Turn: the warning, the spin (s), backwards for `last` s closing to `near` m
  turn: { warn: 0.9, spin: 0.55, last: { easy: 2.6, normal: 3.2, hard: 4.2 }, near: 18, cool: 16 },
  // Rift Strike: out `back` m behind the player and `side` m to one side of them (straight
  // behind, he came through the camera), `charge` m/s quicker; `swerve` m away along the road
  // he swings across into them at `lat` m/s; `last` s to land it; the ram's damage and shove (m/s)
  strike: { warn: 1, back: 12, side: 3.3, charge: { easy: 7, normal: 9, hard: 11 }, swerve: 5, lat: { easy: 3.5, normal: 4.5, hard: 5.5 }, last: 2.8, damage: { easy: 10, normal: 12, hard: 16 }, shove: 6, cool: 20 },
  // the portals: to Sky City at a third of his health gone, to the Collision at two thirds;
  // the ring stands `ahead` m in front of him (far enough to see the next world through it
  // as it opens, and for him to reach it open)
  portal: { at: [1 / 3, 2 / 3], ahead: 95 },
  // the player ramming him (Game's collisions): from `min` m/s closing, `base` and `k` a m/s
  // more, at most `max` a hit, one a `cool` s (a shunt at the 80 km/h he cruises at, 15 m/s
  // closing, takes 16 off him: about 5% on Normal)
  ram: { min: 5, base: 3, k: 1.3, max: 20, cool: 0.9 },
  // Sky Fall (the Collision): `count` pieces of the other Earth come down, each on a red circle
  // growing on the road for its `warn` s (staggered between the two); in `radius` m of one as
  // it lands, `damage` and a shove; what lands stays `life` s as rubble an auto runs into
  // (him too: `block` off him, his speed cut)
  fall: { warn: [1.4, 2.1], count: { easy: 3, normal: 4, hard: 5 }, radius: 3.6, damage: { easy: 12, normal: 15, hard: 19 }, shove: 5.5, life: 7, rubble: 1.8, bump: 5, block: 10, cool: 12 },
  // the Iron Twins (Sky City): s flickering in, s they last, their health, m beside him
  twins: { warn: 0.8, last: 14, hp: { easy: 30, normal: 40, hard: 55 }, side: 3.4, cool: 26 },
  // Siphon (his healing, drawn from the player): a green line from him to them forming for `warn`
  // s; then for up to `last` s it drinks `rate` of a tank a second of their nitro, `heal` hp to him
  // a full tank's worth (never back past what the last portal took). Their nitro burning snaps it,
  // and so does more than `range` m between them; with less than `min` of a tank, not tried
  siphon: { warn: 1, last: 3, rate: 0.24, heal: { easy: 12, normal: 15, hard: 19 }, range: 60, min: 0.15, cool: 22 },
  // Shock Armour: `warn` s of sparks, then `last` s of lightning over his auto: touching him then
  // is a shock (`damage`, a `shove` m/s away, at most one an `every` s) and costs him nothing
  shock: { warn: 0.9, last: 4.5, damage: { easy: 6, normal: 8, hard: 11 }, shove: 5, every: 0.8, cool: 18 },
  // Doom Dart: `fly` s from his roof onto the player's auto, then `fuse` s beeping on it; a drift
  // held `shake` s (in all), or their nitro, throws it off; else it goes off: `damage`
  dart: { fly: 0.8, fuse: 2.2, shake: 0.35, damage: { easy: 8, normal: 11, hard: 14 }, range: 90, cool: 18 },
};

// Dodging Sky Fall (clearLine): what's ahead within `time` s of him at his speed (within `reach` m)
// is kept out of by `room` m past its edge; `lines` tried across the road; steered at `look` m
// (by speed) while he does; held back for one, no slower than `crawl` m/s
// (early, late: s of margin on whether he's past a circle before it lands, or gets there after)
const DODGE = { time: 2.4, reach: [30, 70], room: 0.5, lines: 24, look: [9, 16], crawl: 6, early: 0.2, late: 0.15 };

// Through a portal into a world built ahead (_gateStep): swapped when the camera, by the time
// the frame is drawn, would be within GATE_NEAR m past its near plane of the window, its last
// step's travel counted GATE_LEAD times (a long frame moves it further)
const GATE_NEAR = 0.2;
const GATE_LEAD = 1.6;

/** A table's value for a difficulty (Normal's when it has none). */
const by = (o, diff) => o[diff] ?? o.normal;
const rand = (a, b) => a + Math.random() * (b - a);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (k) => k * k * (3 - 2 * k);
/** One of [name, weight] pairs, by weight (null for none). */
export function pickWeighted(list, r = Math.random()) {
  let sum = 0;
  for (const [, w] of list) sum += w;
  let x = r * sum;
  for (const [name, w] of list) if ((x -= w) < 0) return name;
  return list.length ? list[list.length - 1][0] : null;
}

const GREEN = new THREE.Color(0.3, 1.8, 0.6);
const CRIMSON = new THREE.Color(2.0, 0.25, 0.32);
const FIRE = new THREE.Color(2.2, 0.9, 0.3);

/** The portal out of each world: the track it opens on, where it goes, the ring's style, the toast's name. */
export const PORTALS = {
  1: { from: 'doom', to: 'sky', style: 'stone', name: 'SKY CITY' },
  2: { from: 'sky', to: 'rift', style: 'chrome', name: 'THE COLLISION' },
};
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _fr = {};
const _up = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();
const _back = new THREE.Vector3();
const _tail = new THREE.Vector3();
const STILL = new THREE.Vector3();
const DART_TRAIL = [2.4, 0.35, 0.25]; // (its rocket's flame, lit)
const NONE = [];

/** The Hex Bolts' hazard lane: added light, drawn from its uv (across 0..1, metres back from his end). */
function laneMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: { uT: { value: 0 }, uLen: { value: 70 }, uFill: { value: 0 }, uFire: { value: -1 }, uBurn: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uT, uLen, uFill, uFire, uBurn;
      varying vec2 vUv;
      void main() {
        float across = abs(vUv.x - 0.5) * 2.0;
        float y = vUv.y;
        // its two edges, bright
        float edge = smoothstep(0.72, 0.9, across) * (1.0 - smoothstep(0.96, 1.0, across));
        // arrows down it, the way the bolts will come (away from him), sliding along
        float ch = fract((y - across * 1.4) / 4.0 - uT * 2.2);
        float chev = smoothstep(0.0, 0.06, ch) * (1.0 - smoothstep(0.2, 0.28, ch)) * (1.0 - smoothstep(0.85, 1.0, across));
        // the fuse: what the charge has reached so far, its burning head
        float reach = uFill * uLen;
        float lit = 1.0 - smoothstep(reach - 0.5, reach + 0.5, y);
        float head = exp(-abs(y - reach) * 0.9) * step(0.001, uFill) * (1.0 - step(0.999, uFill));
        float pulse = 0.75 + 0.25 * sin(uT * (10.0 + 24.0 * uFill));
        vec3 green = vec3(0.3, 1.9, 0.62);
        vec3 col = green * (edge * (0.55 + 0.6 * lit) * pulse + chev * (0.18 + 0.5 * lit) + lit * 0.1) + vec3(1.6, 2.4, 1.8) * head * (1.0 - across * 0.6);
        // a bolt passing: white hot behind it, the road scorched after (dim ember, then gone)
        if (uFire >= 0.0) {
          float passed = step(y, uFire);
          float flash = exp(-max(0.0, uFire - y) * 0.12) * passed;
          col = mix(col, vec3(2.2, 3.0, 2.4) * (1.0 - across * 0.7), flash * 0.85) + vec3(1.2, 0.35, 0.15) * passed * (1.0 - flash) * 0.35 * (1.0 - across);
          col *= 1.0 - uBurn;
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

/** Sky Fall's warning: a red circle on the road, its ring brightening and pulsing faster as the piece comes. */
function fallCircleMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: { uK: { value: 0 }, uT: { value: 0 }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uK, uT, uFade;
      varying vec2 vP;
      void main() {
        float r = length(vP);
        if (r > 1.0) discard;
        float ring = smoothstep(0.84, 0.93, r) * (1.0 - smoothstep(0.97, 1.0, r));
        float pulse = 0.6 + 0.4 * sin(uT * (8.0 + 26.0 * uK));
        // the shadow filling in from the edge as it comes
        float fill = (1.0 - smoothstep(uK - 0.05, uK, r)) * 0.32;
        float cross = (step(abs(vP.x), 0.035) + step(abs(vP.y), 0.035)) * step(r, 0.3) * 0.5;
        vec3 red = vec3(2.0, 0.18, 0.26);
        gl_FragColor = vec4(red * (ring * pulse * (0.6 + 0.8 * uK) + fill + cross) * uFade, 1.0);
      }`,
  });
}

/** Siphon's line: beads of green light running down it from the player to him (uv.y: 1 at the player). */
function siphonMaterial(halo) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: { uT: { value: 0 }, uLen: { value: 30 }, uK: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uT, uLen, uK;
      varying vec2 vUv;
      void main() {
        float m = vUv.y * uLen;
        float bead = pow(0.5 + 0.5 * sin(m * 2.4 + uT * 22.0), 6.0);
        float thread = ${halo ? '0.16' : '0.55'} + 0.2 * sin(uT * 31.0 + m * 0.7);
        vec3 col = vec3(0.35, 2.0, 0.75) * (thread + bead * ${halo ? '0.5' : '1.6'});
        // (both ends fade in: no hard cut at either auto)
        float ends = smoothstep(0.0, 1.2, m) * smoothstep(0.0, 1.2, uLen - m);
        gl_FragColor = vec4(col * uK * ends, 1.0);
      }`,
  });
}

/** Shock Armour: lightning veins crawling over a shell round his auto, its edge glowing. */
function shockMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: { uT: { value: 0 }, uK: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vP;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vP = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uT, uK;
      varying vec3 vP;
      varying vec3 vN;
      varying vec3 vV;
      float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float n3(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      void main() {
        // (the veins jump, not slide: the pattern changes in steps, a dozen a second)
        float step_ = floor(uT * 12.0);
        vec3 q = vP * 1.7 + vec3(step_ * 1.31, step_ * 0.77, step_ * 2.03);
        float n = n3(q) * 0.65 + n3(q * 2.3) * 0.35;
        float vein = 1.0 - smoothstep(0.0, 0.035, abs(n - 0.5));
        float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.0);
        vec3 col = vec3(0.5, 2.4, 1.1) * (vein * 1.4 + rim * 0.3) + vec3(2.2, 2.6, 2.4) * vein * vein * 0.6;
        gl_FragColor = vec4(col * uK, 1.0);
      }`,
  });
}

export class Boss {
  /** game: the Game; v: his Vehicle; drv: its AIDriver; difficulty: the race's. */
  constructor(game, v, drv, difficulty = 'normal') {
    this.game = game;
    this.v = v;
    this.drv = drv;
    this.difficulty = difficulty;
    const hp = BOSS.hp[difficulty] ?? BOSS.hp.normal;
    // (Combat: his health, and every round counting in full)
    v.boss = this;
    this.tough = { hp, taken: 1 };
    this.scene = game.scene;
    this.group = new THREE.Group();
    this.group.name = 'boss-fx';
    this.scene.add(this.group);
    this._buildFx();
    this.reset();
  }

  reset() {
    this.t = 0;
    this.next = BOSS.calm;
    this.cool = { ward: 0, bolt: 0, rift: 0, turn: 4, strike: 8, twins: 0, fall: 0, siphon: 10, shock: 6, dart: 8 };
    this.ward = null; // { t, phase: 'warn' | 'up' }
    this.bolts = null; // { t, lines: [{ s0, s1, d }], fired }
    this.rift = null; // { t, phase }
    this.under = 0; // s he has been under steady fire
    this.lastHit = -9;
    this.lastRam = -9;
    this.lastStruck = -9;
    this.rammedOnce = false;
    this.skill = 1;
    this.down = false; // wrecked: the race is won
    this.gone = false; // into the portal at 0:00
    this.escape = null;
    this.world = 1; // (Doom City; 2: Sky City, through the portal)
    this.turn = null; // Iron Turn: { t, phase: 'warn' | 'spin' | 'back' | 'spinBack', s, d, sp, dir }
    this.strike = null; // Rift Strike: { t, phase: 'warn' | 'charge', s, d, sp }
    this.gate = null; // the portal to Sky City: { t, s, d, through }
    this.twins = null; // the Iron Twins: { t, phase: 'warn' | 'up', list: [{ v, side, alive, s, d }] }
    this.fall = null; // Sky Fall: { t, list: [{ s, d, warn, t, landed, life, fx }] }
    this.siphon = null; // Siphon: { t, phase: 'warn' | 'drain', healed }
    this.shock = null; // Shock Armour: { t, phase: 'warn' | 'up', zapT }
    this.dart = null; // Doom Dart: { t, phase: 'fly' | 'stuck' | 'off', shook, blink, on }
    this.steady = 0; // (s the player has held their lane: the strategist's bolts)
    this.laneAt = 0;
    this.zapped = false;
    this.immune = false; // (the portal open: nothing hurts him)
    this.aim = { lock: 0, locked: false, burst: 0, rest: 0, on: false };
    this._unscript();
    this.laser.visible = false;
    for (const gate of Object.values(this.gates)) gate.close();
    this.shield.visible = false;
    for (const l of this.lines) l.mesh.visible = false;
    this.ring.visible = false;
    this.ring2.visible = false;
    this.portal.visible = false;
    for (const o of this.boltFx) o.visible = false;
    for (const o of this.fallFx) o.circle.visible = o.rock.visible = false;
    this.beam.visible = this.shell.visible = this.dartFx.visible = false;
  }

  dispose() {
    this._twinsGone();
    this._unscript();
    this.scene.remove(this.group);
    for (const gate of Object.values(this.gates)) gate.dispose();
    this.v.model.root.remove(this.shield, this.shell);
    this.group.traverse((o) => {
      o.geometry?.dispose?.();
      o.material?.dispose?.();
    });
    if (this.v.boss === this) this.v.boss = null;
  }

  /** The share of his health gone (0..1). */
  get damage() {
    const v = this.v;
    return 1 - Math.max(0, v.hp ?? 0) / (v.hpMax || 1);
  }

  // ---------------------------------------------------------------- Combat's questions
  /**
   * Whether this round or blast glances off him: the portal open, or Iron Ward on him, from
   * its first flicker and from every side (the user, 12 Dec: shields up, his health must not
   * go down; it covered only his back before, and the dome is drawn all round him).
   */
  blocks() {
    return this.immune || !!this.ward;
  }

  /** Something glanced off Iron Ward (Combat._hit): the dome flares where it was hit, so it's seen not to count. */
  glance() {
    this.wardFlare = 1;
  }

  /** A round or a blast landed on him (dmg taken): kept at it long enough, he steps through a rift. */
  hit() {
    const now = this.t;
    if (now - this.lastHit > 0.8) this.under = 0;
    else this.under += now - this.lastHit;
    this.lastHit = now;
  }

  /**
   * The player drove into him (Game's collisions; the user, 11 Dec: "is hitting the Dr. D
   * on high speed and wrecking him will decrease his power?"): hard enough (`imp`, the
   * closing speed, m/s) it costs him health, the harder the more, and can finish him; not
   * through Iron Ward from behind, nor with a portal open (Combat asks blocks). What it cost him.
   */
  rammed(imp, at) {
    const R = BOSS.ram;
    const g = this.game;
    const v = this.v;
    const p = g.player;
    if (this.down || this.gone || this.escape || !p) return 0;
    // (his own Rift Strike landing is his hit on them, not theirs on him)
    if (this.strike || this.t - this.lastStruck < 0.6) return 0;
    // (Shock Armour up: touching him at all is a shock, and costs him nothing)
    if (this.shock?.phase === 'up' && imp >= 2) {
      this._zap(at);
      return 0;
    }
    if (imp < R.min || this.t - this.lastRam < R.cool) return 0;
    this.lastRam = this.t;
    const before = v.hp;
    const dmg = Math.min(R.max, R.base + (imp - R.min) * R.k);
    g.combat?._hit?.(v, dmg, p, 'ram', at.clone(), p.pos.clone(), true);
    const took = before - v.hp;
    if (took > 0) {
      g.particles?.burst(at, GREEN, 16);
      // (the first time, said once: the fight has a way in that isn't the guns)
      if (!this.rammedOnce) {
        this.rammedOnce = true;
        g.hud?.toast?.('RAMS HURT HIM!', 'gun');
      }
    }
    return took;
  }

  // ---------------------------------------------------------------- per frame
  /** After the AI drivers' update: the leash, the powers. dt: game time. */
  update(dt) {
    const g = this.game;
    const v = this.v;
    const p = g.player;
    this.t += dt;
    // wrecked (Combat): the race is won; his powers gone with him
    if (!this.down && (v.wrecked || v.hp <= 0)) {
      this.down = true;
      this._stopAll();
    }
    if (this.down || this.gone) {
      this._fx(dt);
      return;
    }
    if (this.escape) {
      this._escaping(dt);
      return;
    }
    const racing = g.state === 'race';
    // the leash
    const gap = v.progress - p.progress;
    const L = BOSS.leash;
    const hold = L.hold[this.difficulty] ?? L.hold.normal;
    const match = p.speed / (PHYS.topSpeed * (v.stats?.topSpeed ?? 1)); // (the share of his top speed that's the player's)
    const err = THREE.MathUtils.clamp((hold - gap) / hold, -1, 1); // (+: too close, -: too far)
    let want = match * (1 + L.pull * err) + 0.08 * err;
    if (gap < -4) want = Math.max(want, 1.25); // (passed: back past)
    if (gap > L.far) want = Math.min(want, 0.45);
    want = THREE.MathUtils.clamp(want, L.min, L.max);
    this.skill += (want - this.skill) * Math.min(1, dt * 2);
    v.skill = this.skill;
    // (passed: the nitro to get back past, a little at a time)
    if (gap < -4 && racing) v.nitro = Math.min(1, v.nitro + dt * 0.35);
    if (!racing || v.wrecked || v.crash) {
      this._fx(dt);
      return;
    }
    // the portals: to Sky City with a third of his health gone in Doom City, to the
    // Collision with two thirds gone in Sky City
    if (this.gate) {
      this._gateStep(dt);
      this._fx(dt);
      return;
    }
    const next = PORTALS[this.world];
    if (next && this.damage >= BOSS.portal.at[this.world - 1] && this.game.track?.layout?.id === next.from) {
      this._gateOpen(next);
      this._fx(dt);
      return;
    }
    for (const k in this.cool) this.cool[k] -= dt;
    // (the strategist watching: how long the player has held their lane)
    if (Math.abs(p.proj.d - this.laneAt) < 1.2) this.steady += dt;
    else {
      this.steady = 0;
      this.laneAt = p.proj.d;
    }
    const moving = this.turn || this.strike; // (driven by hand: nothing else starts meanwhile)
    // Rift Step, whenever he's been kept under fire
    if (!this.rift && !moving && this.under >= BOSS.rift.fire && this.cool.rift <= 0 && this.t - this.lastHit < 0.8) this._riftOpen();
    // the others, now and then
    this.next -= dt;
    if (this.next <= 0 && !this.ward && !this.bolts && !this.rift && !this.fall && !this.siphon && !this.shock && !this.dart && !moving) {
      const [a, b] = BOSS.gap[this.difficulty] || BOSS.gap.normal;
      this.next = a + Math.random() * (b - a);
      const pick = pickWeighted(this._choices(gap));
      if (pick === 'ward') this._wardUp();
      else if (pick === 'bolt') this._boltsAim();
      else if (pick === 'turn') this._turnStart();
      else if (pick === 'strike') this._strikeStart();
      else if (pick === 'twins') this._twinsUp();
      else if (pick === 'fall') this._fallStart();
      else if (pick === 'siphon') this._siphonStart();
      else if (pick === 'shock') this._shockStart();
      else if (pick === 'dart') this._dartStart();
      else this.next = 1.5; // (nothing fits: soon again)
    }
    this._wardStep(dt);
    this._boltStep(dt);
    this._riftStep(dt);
    this._turnStep(dt);
    this._strikeStep(dt);
    this._twinsStep(dt);
    this._fallStep(dt);
    this._siphonStep(dt);
    this._shockStep(dt);
    this._dartStep(dt);
    this._fx(dt);
  }

  /**
   * The powers he could start now, each with its weight (the strategist: the user's list, 12 Dec):
   * what fits where the player is (gap: m he's ahead of them), weighed up by what they're doing.
   */
  _choices(gap) {
    const p = this.game.player;
    const behind = gap > 8 && gap < 95;
    const c = this.cool;
    const out = [];
    const add = (name, w) => w > 0 && out.push([name, w]);
    // (being shot at: the ward first)
    if (c.ward <= 0 && behind) add('ward', this.t - this.lastHit < 1.5 ? 2 : 1);
    // (a player holding their lane: the bolts down it)
    if (c.bolt <= 0 && behind && gap > 14) add('bolt', this.steady > 3 ? 4 : 2);
    // (the moves that come at the player: not while the twins ride with him, nor at a crawl)
    if (c.turn <= 0 && gap > 14 && gap < 70 && !this.twins && p.speed > 6) add('turn', 2);
    if (c.strike <= 0 && gap > 6 && gap < 95 && !this.twins && p.speed > 8 && !p.air) add('strike', gap > 50 ? 4 : 2);
    if (this.world >= 2 && c.twins <= 0 && !this.twins && behind) add('twins', this.world === 2 ? 3 : 1);
    // (the Collision's own: the sky coming down, often)
    if (this.world === 3 && c.fall <= 0 && p.speed > 6) add('fall', 3);
    // (a full tank behind him: he drinks it)
    if (c.siphon <= 0 && behind && gap < 55 && p.nitro >= BOSS.siphon.min && !p.nitroActive) add('siphon', p.nitro >= 0.5 ? 4.5 : 1.5);
    // (the player close, or ramming him: the armour)
    if (c.shock <= 0 && gap > -30 && gap < 40) add('shock', Math.abs(gap) < 14 || this.t - this.lastRam < 8 ? 3 : 1);
    // (far back: the dart reaches them)
    if (c.dart <= 0 && gap > 10 && gap < 80 && !p.air) add('dart', gap > 40 ? 3 : 1.5);
    return out;
  }

  /** Every power and move called off, his auto his driver's again (wrecked, out of time, through the portal). */
  _stopAll() {
    this.ward = null;
    this.bolts = null;
    this.rift = null;
    this.turn = null;
    this.strike = null;
    this.aim.lock = 0;
    this.aim.locked = false;
    this._unscript();
    this._twinsGone();
    this.shield.visible = false;
    for (const l of this.lines) l.mesh.visible = false;
    for (const o of this.boltFx) o.visible = false;
    this.fall = null;
    for (const o of this.fallFx) o.circle.visible = o.rock.visible = false;
    this.ring.visible = this.ring2.visible = false;
    this.laser.visible = false;
    this.siphon = null;
    this.shock = null;
    this.dart = null;
    this.beam.visible = this.shell.visible = this.dartFx.visible = false;
  }

  /** The clock has run out: he laughs, opens a portal ahead and drives into it. */
  escapeNow() {
    if (this.escape || this.down) return;
    const v = this.v;
    this._stopAll();
    this.gate = null;
    this.immune = false;
    for (const gate of Object.values(this.gates)) gate.close();
    this.escape = { t: 0, s: v.proj.s + Math.max(12, v.speed * 0.9), d: v.proj.d };
    // (a power's warning still up says something no longer true: TIME UP is the news)
    this.game.hud?.untoast?.((t) => /^(IRON |HEX BOLTS|RIFT |DODGED|PORTAL|SIPHON|SHOCK|DOOM DART|SHOOK|LINE SNAPPED|HE HEALED|SKY FALL|TWIN|A ROCK|HE HIT|RAMS)/.test(t));
    this.game.audio?.bossPortal?.();
  }

  _escaping(dt) {
    const e = this.escape;
    const v = this.v;
    e.t += dt;
    // (the fight's last shot has his portal now: over his throne, race/ThroneCine.js)
    if (e.held) return;
    const tr = this.game.track;
    tr.frameAt(e.s, _fr);
    const k = Math.min(1, e.t / 0.6);
    this.portal.visible = true;
    this.portal.position.set(_fr.x + _fr.rx * e.d, _fr.y + 2.4, _fr.z + _fr.rz * e.d);
    this.portal.rotation.set(0, _fr.heading, 0);
    this.portal.scale.setScalar(0.2 + 1.2 * k);
    this.portal.children[0].rotation.z += dt * 4;
    // (into it: gone once past it)
    const past = tr.deltaS(e.s, v.proj.s);
    if (!this.gone && (past > -0.5 || e.t > 4)) {
      this.gone = true;
      v.model.root.visible = false;
      v.absent = true;
      v.frozen = true;
      e.close = 0;
    }
    if (this.gone) {
      e.close += dt;
      this.portal.scale.setScalar(Math.max(0.01, 1.4 * (1 - e.close / 0.5)));
      if (e.close > 0.5) this.portal.visible = false;
    }
  }

  // ---------------------------------------------------------------- Iron Ward
  _wardUp() {
    this.ward = { t: 0, phase: 'warn' };
    this.game.audio?.bossWard?.();
    this.game.hud?.toast?.('IRON WARD · WAIT IT OUT', 'gun');
  }

  _wardStep(dt) {
    const w = this.ward;
    if (!w) return;
    w.t += dt;
    const W = BOSS.ward;
    if (w.phase === 'warn' && w.t >= W.warn) {
      w.phase = 'up';
      w.t = 0;
    } else if (w.phase === 'up' && w.t >= W.last) {
      this.ward = null;
      this.cool.ward = W.cool;
    }
  }

  // ---------------------------------------------------------------- Hex Bolts
  _boltsAim() {
    const g = this.game;
    const p = g.player;
    const v = this.v;
    const tr = g.track;
    const B = BOSS.bolt;
    // the lines: on the road where both will be when the bolts fly (the first cut laid them
    // back from where he was, and in the 1.1 s the player drove off their end: two lines and
    // nothing, the user, 11 Dec), from his tail then back past where the player is now;
    // one where the player is, one a lane over
    const s1 = v.proj.s + v.speed * B.warn - 3;
    const s0 = Math.min(p.proj.s - 12, s1 - 40);
    const hw = tr.hwAt(p.proj.index) - 0.8;
    const d0 = THREE.MathUtils.clamp(p.proj.d, -hw, hw);
    const other = THREE.MathUtils.clamp(d0 + (d0 > 0 ? -1 : 1) * (2.8 + Math.random() * 1.2), -hw, hw);
    this.bolts = { t: 0, fired: false, lines: [{ s0, s1, d: d0 }, { s0, s1, d: other }] };
    this.bolts.lines.forEach((l, i) => this._layLine(this.lines[i], l));
    g.audio?.bossCharge?.(B.warn);
    g.hud?.toast?.('HEX BOLTS · OFF THE LINES', 'gun');
  }

  _boltStep(dt) {
    const b = this.bolts;
    if (!b) return;
    b.t += dt;
    const B = BOSS.bolt;
    if (!b.fired && b.t >= B.warn) {
      b.fired = true;
      this._fireBolts(b);
    }
    if (b.fired) this._boltsFly(b, dt);
    // (the scorch left on the road fades, then it's over)
    if (b.fired && b.flying.every((f) => f.done) && b.t >= b.doneAt + 1.4) {
      this.bolts = null;
      this.cool.bolt = B.cool;
      for (const l of this.lines) l.mesh.visible = false;
      for (const o of this.boltFx) o.visible = false;
    }
  }

  /** The bolts out of the back of his auto, one down each line (they hit as they pass, _boltsFly). */
  _fireBolts(b) {
    const g = this.game;
    const v = this.v;
    g.audio?.bossBolt?.();
    // (from his tail, swinging onto its line within the first stretch)
    const from = v.proj.s - 2.2;
    b.flying = b.lines.map((l, i) => ({ l, s: from, d0: v.proj.d, run: 0, prevAlong: null, done: false, fx: this.boltFx[i] }));
    b.hit = false;
    b.doneAt = Infinity;
    g.particles?.burst(_w.set(v.pos.x - Math.sin(v.heading) * 1.6, v.pos.y + 0.9, v.pos.z - Math.cos(v.heading) * 1.6), GREEN, 26);
    g.chase?.addShake?.(0.15);
  }

  /** The bolts flying: each down its line; the player inside one as it passes is hit and shoved off it. */
  _boltsFly(b, dt) {
    const g = this.game;
    const p = g.player;
    const tr = g.track;
    const B = BOSS.bolt;
    for (const f of b.flying) {
      if (f.done) continue;
      const step = B.speed * dt;
      f.s -= step;
      f.run += step;
      const end = tr.deltaS(f.s, f.l.s0) >= 0; // (past the line's far end)
      const d = f.d0 + (f.l.d - f.d0) * Math.min(1, f.run / 18);
      f.d = d;
      // passing the player? (their along-road place crossed since the last frame)
      const along = tr.deltaS(p.proj.s, f.s); // (+: the bolt still ahead of them)
      if (!b.hit && f.prevAlong != null && f.prevAlong > 0 && along <= 0 && !p.crash && !p.wrecked && Math.abs(p.proj.d - d) <= B.width / 2 + 0.7) {
        b.hit = true;
        if (p.nitroActive) g.hud?.toast?.('DODGED!', 'nitro');
        else this._boltHit(f, d);
      }
      f.prevAlong = along;
      if (end) {
        f.done = true;
        b.doneAt = Math.min(b.doneAt, b.t);
      }
    }
    // (everything still flying done: when it's all over, the miss)
    if (b.flying.every((f) => f.done) && !b.hit && !b.missed) {
      b.missed = true;
      const l = b.lines[0];
      if (tr.deltaS(l.s0, p.proj.s) > 0 && tr.deltaS(p.proj.s, l.s1) > 0 && !p.crash) g.hud?.toast?.('DODGED!', 'nitro');
    }
  }

  _boltHit(f, d) {
    const g = this.game;
    const p = g.player;
    const v = this.v;
    const tr = g.track;
    const B = BOSS.bolt;
    _v.set(p.pos.x, p.pos.y + 0.8, p.pos.z);
    g.combat?._hit?.(p, B.damage, v, 'rocket', _v.clone(), v.pos.clone(), true);
    tr.frameAt(p.proj.s, _fr);
    const side = p.proj.d >= d ? 1 : -1;
    p.vx += _fr.rx * side * B.shove;
    p.vz += _fr.rz * side * B.shove;
    g.particles?.burst(_v, GREEN, 46);
    g.particles?.sparks(_v, 18);
    // (the user, 11 Dec: the hit wanted "some impact too": the recorded hit, a moment's stop,
    // a green flash, a hard shake with the view thrown sideways, the controller's full rumble)
    g.audio?.bossBoltHit?.();
    if (!g.net && g.hitStopT !== undefined) g.hitStopT = Math.max(g.hitStopT, 0.12);
    const pp = g.post?.params;
    if (pp) {
      pp.flashColor.setRGB(0.35, 1, 0.5);
      pp.flash = Math.max(pp.flash || 0, 0.45);
    }
    g.chase?.addShake?.(0.85);
    g.chase?.wiggle?.(0.7, side);
    g.haptics?.pulse?.(1, 1, 340);
  }

  /** A glowing strip along the road, from s0 to s1 at d (its uv: across 0..1, metres back from his end). */
  _layLine(line, l) {
    const tr = this.game.track;
    const pos = line.mesh.geometry.attributes.position;
    const uv = line.mesh.geometry.attributes.uv;
    const n = pos.count / 2;
    const w = BOSS.bolt.width / 2;
    const len = l.s1 - l.s0;
    for (let i = 0; i < n; i++) {
      const s = l.s0 + (len * i) / (n - 1);
      tr.frameAt(s, _fr);
      const y = _fr.y + 0.07;
      pos.setXYZ(i * 2, _fr.x + _fr.rx * (l.d - w), y, _fr.z + _fr.rz * (l.d - w));
      pos.setXYZ(i * 2 + 1, _fr.x + _fr.rx * (l.d + w), y, _fr.z + _fr.rz * (l.d + w));
      uv.setXY(i * 2, 0, l.s1 - s);
      uv.setXY(i * 2 + 1, 1, l.s1 - s);
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    const u = line.mesh.material.uniforms;
    u.uLen.value = len;
    u.uFill.value = 0;
    u.uFire.value = -1;
    u.uBurn.value = 0;
    line.mesh.geometry.computeBoundingSphere();
    line.mesh.visible = true;
  }

  // ---------------------------------------------------------------- Rift Step
  _riftOpen() {
    this.rift = { t: 0, phase: 'open' };
    this.under = 0;
    this.game.audio?.bossCharge?.(BOSS.rift.warn);
    this.game.hud?.toast?.('RIFT STEP · NITRO TO CATCH HIM', 'nitro');
  }

  _riftStep(dt) {
    const r = this.rift;
    if (!r) return;
    const R = BOSS.rift;
    const v = this.v;
    const tr = this.game.track;
    r.t += dt;
    if (r.phase === 'open') {
      // (the ring opens in front of him, spinning)
      tr.frameAt(v.proj.s + Math.max(6, v.speed * R.warn), _fr);
      this.ring.position.set(_fr.x + _fr.rx * v.proj.d, _fr.y + 1.6, _fr.z + _fr.rz * v.proj.d);
      this.ring.rotation.set(0, _fr.heading, 0);
      this.ring.scale.setScalar(Math.min(1, r.t / R.warn) * 1.1 + 0.05);
      this.ring.visible = true;
      if (r.t >= R.warn) {
        // through it: out the other one, 100 m on, at his speed
        const speed = v.speed;
        const s = v.proj.s + R.jump;
        const d = v.proj.d;
        const nitro = v.nitro;
        const prog = v.progress;
        v.place(s, d);
        v.progress = prog + R.jump;
        v.nitro = nitro;
        tr.frameAt(s, _fr);
        v.vx = Math.sin(_fr.heading) * speed;
        v.vz = Math.cos(_fr.heading) * speed;
        this.ring2.position.set(v.pos.x, v.pos.y + 1.6, v.pos.z);
        this.ring2.rotation.set(0, _fr.heading, 0);
        this.ring2.scale.setScalar(1.1);
        this.ring2.visible = true;
        this.game.particles?.burst(_w.set(v.pos.x, v.pos.y + 1, v.pos.z), GREEN, 50);
        this.game.audio?.bossRift?.();
        r.phase = 'out';
        r.t = 0;
      }
    } else if (r.phase === 'out') {
      this.ring.scale.multiplyScalar(Math.max(0, 1 - dt * 5));
      this.ring2.scale.multiplyScalar(Math.max(0, 1 - dt * 2.2));
      if (r.t > 0.9) {
        this.ring.visible = this.ring2.visible = false;
        this.rift = null;
        this.cool.rift = R.cool;
      }
    }
  }

  // ---------------------------------------------------------------- his guns
  /**
   * Combat._rivalGuns asks each frame (a: his arms; prey: the player, or null):
   * on the player in front of him and in range, the green line locks on for
   * BOSS.gun.lock s, then bursts (Combat._fire, weapon 'boss').
   */
  guns(dt, a, prey) {
    const G = BOSS.gun;
    const v = this.v;
    const m = this.aim;
    a.weapon = 'boss';
    a.ammo = Infinity;
    const busy = this.down || this.escape || this.gone || this.gate || this.rift?.phase === 'open' || this.strike?.phase === 'warn';
    const ok = !!prey && !busy && this._facing(prey, G.cone, G.range) && (this.game.combat?._clear?.(v, prey) ?? true);
    m.on = ok;
    if (!ok) {
      m.lock = Math.max(0, m.lock - dt * 2);
      if (m.lock <= 0) m.locked = false;
      a.trigger = false;
      a.target = null;
      return;
    }
    if (m.lock <= 0) this.game.audio?.bossLock?.(G.lock);
    m.lock += dt;
    a.target = prey;
    if (m.lock < G.lock) {
      a.trigger = false;
      return;
    }
    if (!m.locked) {
      m.locked = true;
      m.burst = rand(G.burst[0], G.burst[1]);
    }
    if (m.burst > 0) {
      m.burst -= dt;
      if (m.burst <= 0) {
        const r = by(G.rest, this.difficulty);
        m.rest = rand(r[0], r[1]);
      }
    } else if ((m.rest -= dt) <= 0) m.burst = rand(G.burst[0], G.burst[1]);
    a.trigger = m.burst > 0;
  }

  /** What one of his rounds does, and how fast they come (Combat._fire). */
  get gunCfg() {
    const G = BOSS.gun;
    return { rate: G.rate, damage: by(G.damage, this.difficulty), acc: G.acc, range: G.range + 10 };
  }

  /** Whether `o` is in front of him, inside `cone` (cos) and `range` m. */
  _facing(o, cone, range) {
    const v = this.v;
    const dx = o.pos.x - v.pos.x;
    const dz = o.pos.z - v.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > range || d < 1 || Math.abs(o.pos.y - v.pos.y) > 4) return false;
    return (dx * Math.sin(v.heading) + dz * Math.cos(v.heading)) / d >= cone;
  }

  // ---------------------------------------------------------------- driven by hand
  /** His auto off its physics, driven from here (and solid: nothing moves it). */
  _script() {
    const v = this.v;
    v.scripted = true;
    v.fixed = true;
    v.controls.nitro = false;
    v.nitroActive = false;
  }

  /** His driver's again, going `speed` m/s the way he faces. */
  _unscript(speed = null) {
    const v = this.v;
    if (!v.scripted) return;
    v.scripted = false;
    v.fixed = false;
    if (speed !== null) {
      v.vx = Math.sin(v.heading) * speed;
      v.vz = Math.cos(v.heading) * speed;
      v.speed = speed;
    }
  }

  /** Him at road (s, d), facing `face`, going `speed` m/s along the road (backwards when he faces back). */
  _put(s, d, face, speed) {
    const v = this.v;
    const tr = this.game.track;
    const prevS = v.proj.s;
    tr.frameAt(tr.wrapS(s), _fr);
    v.pos.set(_fr.x + _fr.rx * d, _fr.y, _fr.z + _fr.rz * d);
    v.heading = wrap(face);
    v.vx = Math.sin(_fr.heading) * speed;
    v.vz = Math.cos(_fr.heading) * speed;
    v.speed = speed * Math.cos(wrap(face - _fr.heading));
    v.vy = 0;
    v.air = false;
    v.slip = 0;
    tr.project(v.pos.x, v.pos.z, v.proj.index, v.proj, _fr.y);
    v.progress += tr.deltaS(prevS, v.proj.s);
    v.prevPos.copy(v.pos);
    v.prevHeading = v.heading;
    v.renderPos.copy(v.pos);
    v.renderHeading = v.heading;
  }

  /** m either side of the middle he may be at, here. */
  _room(s) {
    const tr = this.game.track;
    return Math.max(0.5, tr.hwAt(tr.indexAt(tr.wrapS(s))) - 1.1);
  }

  // ---------------------------------------------------------------- Iron Turn
  _turnStart() {
    this.turn = { t: 0, phase: 'warn' };
    this.game.audio?.bossCharge?.(BOSS.turn.warn);
    this.game.hud?.toast?.('IRON TURN · HE FACES YOU', 'gun');
  }

  _turnStep(dt) {
    const tu = this.turn;
    if (!tu) return;
    const T = BOSS.turn;
    const g = this.game;
    const v = this.v;
    const p = g.player;
    const tr = g.track;
    tu.t += dt;
    if (tu.phase === 'warn') {
      // (sparks off his back wheels: the brakes on)
      if (Math.random() < dt * 24) g.particles?.sparks(_w.set(v.pos.x - Math.sin(v.heading) * 1.2, v.pos.y + 0.2, v.pos.z - Math.cos(v.heading) * 1.2), 3);
      if (tu.t < T.warn) return;
      this._script();
      Object.assign(tu, { phase: 'spin', t: 0, s: v.proj.s, d: v.proj.d, sp: Math.max(4, v.speed), dir: Math.random() < 0.5 ? 1 : -1 });
      g.audio?.driftChirp?.(true, 1);
    }
    const gap = v.progress - p.progress;
    tr.frameAt(tr.wrapS(tu.s), _fr);
    const road = _fr.heading;
    let face = road;
    let want = p.speed;
    if (tu.phase === 'spin') {
      face = road + tu.dir * Math.PI * ease(Math.min(1, tu.t / T.spin));
      want = p.speed * 0.9;
      if (tu.t >= T.spin) Object.assign(tu, { phase: 'back', t: 0 });
    } else if (tu.phase === 'back') {
      // backwards in front of the player, closing to `near` m, edging across into their way
      face = road + tu.dir * Math.PI;
      want = p.speed - THREE.MathUtils.clamp((gap - T.near) * 0.6, -4, 7);
      tu.d += THREE.MathUtils.clamp(p.proj.d - tu.d, -1, 1) * 1.6 * dt;
      if (tu.t >= by(T.last, this.difficulty) || gap < 4) Object.assign(tu, { phase: 'spinBack', t: 0 });
    } else if (tu.phase === 'spinBack') {
      face = road + tu.dir * Math.PI * (1 + ease(Math.min(1, tu.t / T.spin)));
      want = p.speed + 3;
      if (tu.t >= T.spin) {
        this._put(tu.s, tu.d, road, tu.sp);
        this._unscript(tu.sp);
        this.turn = null;
        this.cool.turn = T.cool;
        return;
      }
    }
    tu.sp += (Math.max(0, want) - tu.sp) * Math.min(1, dt * 3);
    tu.s += tu.sp * dt;
    const room = this._room(tu.s);
    tu.d = THREE.MathUtils.clamp(tu.d, -room, room);
    this._put(tu.s, tu.d, face, tu.sp);
    // (smoke off the tyres, round he goes)
    if (tu.phase !== 'back' && Math.random() < dt * 30) g.particles?.smokePuff(_w.set(v.pos.x, v.pos.y + 0.3, v.pos.z), _v.set(v.vx * 0.3, 0.6, v.vz * 0.3), false);
  }

  // ---------------------------------------------------------------- Rift Strike
  _strikeStart() {
    this.strike = { t: 0, phase: 'warn', side: 0 };
    this.game.audio?.bossCharge?.(BOSS.strike.warn);
    this.game.hud?.toast?.('RIFT STRIKE · BEHIND YOU', 'nitro');
  }

  _strikeStep(dt) {
    const st = this.strike;
    if (!st) return;
    const S = BOSS.strike;
    const g = this.game;
    const v = this.v;
    const p = g.player;
    const tr = g.track;
    const diff = this.difficulty;
    st.t += dt;
    if (st.phase === 'warn') {
      const k = Math.min(1, st.t / S.warn);
      // into a ring in front of him; out of one behind the player (it keeps with them)
      tr.frameAt(tr.wrapS(v.proj.s + Math.max(6, v.speed * (S.warn - st.t))), _fr);
      this.ring.position.set(_fr.x + _fr.rx * v.proj.d, _fr.y + 1.6, _fr.z + _fr.rz * v.proj.d);
      this.ring.rotation.set(0, _fr.heading, 0);
      this.ring.scale.setScalar(k * 1.1 + 0.05);
      this.ring.visible = true;
      // (the side with room for him; the same one all through the warning)
      const room = this._room(p.proj.s - S.back);
      if (!st.side) st.side = Math.abs(p.proj.d + S.side) <= room && (Math.abs(p.proj.d - S.side) > room || Math.random() < 0.5) ? 1 : -1;
      st.d = THREE.MathUtils.clamp(p.proj.d + st.side * S.side, -room, room);
      tr.frameAt(tr.wrapS(p.proj.s - S.back), _fr);
      this.ring2.position.set(_fr.x + _fr.rx * st.d, _fr.y + 1.6, _fr.z + _fr.rz * st.d);
      this.ring2.rotation.set(0, _fr.heading, 0);
      this.ring2.scale.setScalar(k * 1.2 + 0.05);
      this.ring2.visible = true;
      if (st.t < S.warn) return;
      // through: out behind the player, quicker than them
      g.particles?.burst(_w.set(v.pos.x, v.pos.y + 1, v.pos.z), GREEN, 40);
      this._script();
      st.s = p.proj.s - S.back;
      st.sp = Math.max(10, p.speed + by(S.charge, diff));
      st.top = st.sp; // (his speed set as he comes out: a player on nitro gets away)
      v.proj.s = tr.wrapS(st.s);
      v.progress = p.progress - S.back;
      tr.frameAt(tr.wrapS(st.s), _fr);
      this._put(st.s, st.d, _fr.heading, st.sp);
      v.snapRender?.();
      g.particles?.burst(_w.set(v.pos.x, v.pos.y + 1, v.pos.z), GREEN, 50);
      g.audio?.bossRift?.();
      this.ring.visible = false;
      Object.assign(st, { phase: 'charge', t: 0 });
      return;
    }
    // the charge: at the player, steering after them
    this.ring2.scale.multiplyScalar(Math.max(0, 1 - dt * 2.5));
    if (this.ring2.scale.x < 0.05) this.ring2.visible = false;
    st.sp = st.top;
    // keeping his side till he's almost level, then across into them
    const ahead = p.progress - v.progress;
    const lat = by(S.lat, diff);
    const aim = ahead > S.swerve ? p.proj.d + st.side * S.side : p.proj.d;
    const dd = THREE.MathUtils.clamp(aim - st.d, -lat * dt, lat * dt);
    st.d += dd;
    st.s += st.sp * dt;
    const room = this._room(st.s);
    st.d = THREE.MathUtils.clamp(st.d, -room, room);
    tr.frameAt(tr.wrapS(st.s), _fr);
    this._put(st.s, st.d, _fr.heading + Math.atan2(dd / Math.max(dt, 1e-3), Math.max(1, st.sp)) * 0.6, st.sp);
    const along = p.progress - v.progress;
    if (Math.abs(along) < 2.9 && Math.abs(p.proj.d - st.d) < 1.85 && !p.crash && !p.wrecked) return this._ram();
    if (st.t > S.last || along < -2.5) {
      // (missed: sidestepped, or outrun on nitro) his driver's again
      this._unscript(st.sp);
      this.strike = null;
      this.cool.strike = S.cool;
      this.ring2.visible = false;
    }
  }

  /** The strike lands: a heavy hit from behind, the player shoved on and slewed round. */
  _ram() {
    const g = this.game;
    const v = this.v;
    const p = g.player;
    const S = BOSS.strike;
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    const at = _w.set(p.pos.x - fx * 1.2, p.pos.y + 0.7, p.pos.z - fz * 1.2).clone();
    g.combat?._hit?.(p, by(S.damage, this.difficulty), v, 'ram', at, v.pos.clone(), true);
    // (on, and round by where it hit: a little off to one side)
    // (on, and off the way he swung in, slewed round by the hit at the back corner)
    const side = p.proj.d >= v.proj.d ? 1 : -1;
    const tr = g.track;
    tr.frameAt(p.proj.s, _fr);
    const nx = fx * 0.55 + _fr.rx * side * 0.83;
    const nz = fz * 0.55 + _fr.rz * side * 0.83;
    p.vx += nx * S.shove;
    p.vz += nz * S.shove;
    knock(p, -_fr.rx * side * 0.6 - fx * 0.9, -_fr.rz * side * 0.6 - fz * 0.9, nx, nz, S.shove, 1);
    g.particles?.sparks(at, 22);
    g.particles?.burst(at, GREEN, 30);
    g.audio?.hit?.(14);
    g.audio?.impact?.('metal', 11);
    g.chase?.addShake?.(0.8);
    g.chase?.wiggle?.(1, side);
    g.haptics?.pulse?.(1, 1, 320);
    // he drops back a touch, then his driver takes him past (the leash)
    this.lastStruck = this.t;
    this._unscript(Math.max(4, p.speed - 2));
    this.strike = null;
    this.cool.strike = S.cool;
    this.ring2.visible = false;
  }

  // ---------------------------------------------------------------- the portals
  /** A ring rises across the road ahead of him, the next world through it; nothing hurts him now. */
  _gateOpen(next) {
    const v = this.v;
    const tr = this.game.track;
    this._stopAll();
    this.immune = true;
    const gate = this.gates[next.style];
    gate.open(tr, v.proj.s + BOSS.portal.ahead);
    this.gate = { t: 0, s: gate.state.s, gate, to: next.to, in: false, through: false };
    this.game.audio?.bossPortal?.();
    this.game.chase?.addShake?.(0.35);
    this.game.hud?.toast?.('PORTAL · FOLLOW HIM', 'nitro');
  }

  _gateStep(dt) {
    const gt = this.gate;
    const g = this.game;
    const v = this.v;
    const p = g.player;
    const tr = g.track;
    gt.t += dt;
    // (him: flat out for it, but never into the stone before its window is open)
    const his = tr.deltaS(gt.s, v.proj.s);
    v.skill = !gt.gate.isOpen && his > -14 ? 0.35 : 1.3;
    if (!gt.in && gt.gate.isOpen && his > -0.3) {
      gt.in = true;
      v.model.root.visible = false;
      v.absent = true;
      g.particles?.burst(_w.set(v.pos.x, v.pos.y + 1, v.pos.z), gt.gate.style === 'stone' ? GREEN : CRIMSON, 60);
    }
    // the player after him. Into a world built ahead (World.buildParked): the swap as the camera
    // meets the window, the auto gone into it before (the window hides what's past it), no pause
    // at all (Game._riftSwap). Else across with their nose at the window: the frame then held
    // while the next world builds (Game._riftTo), the auto still this side of it, in full.
    const past = tr.deltaS(gt.s, p.proj.s);
    if (!gt.through && (past > 0 || (!p.crash && !p.wrecked))) {
      const ahead = g.world?.parkedFor?.(gt.to);
      // (the camera here is where the last frame was drawn from: before this frame is drawn it
      // moves on by about as much again. Swapped only once it was within 0.4 m, it was drawn a
      // frame later inside the lens's near reach of the window, or past it: the window cut away
      // and the old world seen full screen for a frame (the user, 12 Dec: "a milli second of
      // frame"). So, swapped when the next frame's camera would come within GATE_NEAR of it;
      // the window fills the screen from well before that)
      let soon = false;
      if (ahead && g.camera) {
        const short = gt.gate.cameraShort(g.camera);
        const step = Math.max(gt.lastShort !== undefined ? gt.lastShort - short : 0, Math.max(0, p.speed) * dt);
        gt.lastShort = short;
        soon = short - step * GATE_LEAD < (g.camera.near || 0.3) + GATE_NEAR;
      }
      const go = ahead ? past > 0 && (soon || past > 9) : past > -1.7;
      if (go) {
        gt.through = true;
        g._riftTo?.(gt.to);
      }
    }
  }

  /**
   * After a portal (Game._riftTo): in the next world ahead of the player at
   * their speed, his auto back and his powers his own again.
   */
  enterWorld(n) {
    const v = this.v;
    this.world = n;
    this.gate = null;
    this.immune = false;
    for (const gate of Object.values(this.gates)) gate.close();
    this._stopAll();
    v.model.root.visible = true;
    v.absent = false;
    v.frozen = false;
    this.next = 3; // (a moment to take it in)
    this.cool.twins = n === 3 ? 14 : 4; // (Sky City: the twins first, soon after; the Collision: the sky first)
    this.cool.fall = 0;
    this.cool.turn = Math.max(this.cool.turn, 8);
    this.cool.strike = Math.max(this.cool.strike, 10);
  }

  // ---------------------------------------------------------------- Sky Fall
  /** Red circles on the road where the other Earth's wreckage will come down: one on the player, one ahead of him. */
  _fallStart() {
    const g = this.game;
    const p = g.player;
    const v = this.v;
    const tr = g.track;
    const F = BOSS.fall;
    const n = Math.min(this.fallFx.length, by(F.count, this.difficulty));
    const list = [];
    const used = [];
    for (let i = 0; i < n; i++) {
      const warn = F.warn[0] + (n > 1 ? (i / (n - 1)) * (F.warn[1] - F.warn[0]) : 0);
      let s;
      let d;
      const hwAt = (ss) => tr.hwAt(tr.indexAt(tr.wrapS(ss))) - 1.6;
      if (i === 0) {
        // (where the player will be when it lands, at the speed they're going)
        s = p.proj.s + p.speed * warn;
        d = THREE.MathUtils.clamp(p.proj.d, -hwAt(s), hwAt(s));
      } else if (i === n - 1) {
        // (one ahead of him: what misses can block him)
        s = v.proj.s + v.speed * warn + 8;
        d = rand(-hwAt(s), hwAt(s));
      } else {
        s = p.proj.s + p.speed * warn + rand(-14, 18);
        d = rand(-hwAt(s), hwAt(s));
      }
      // (never two on each other, nor in a chasm: the road's slab gaps, the track's own marks)
      if (this._overGap(s) || used.some((u) => Math.abs(tr.deltaS(u.s, s)) < 7 && Math.abs(u.d - d) < 5)) {
        s += 9;
        if (this._overGap(s)) continue;
      }
      used.push({ s, d });
      const fx = this.fallFx[i];
      const kind = i % 3;
      fx.rock.children.forEach((c, k) => (c.visible = c.userData.kind === undefined || c.userData.kind === kind));
      list.push({ s: tr.wrapS(s), d, warn, t: 0, landed: false, life: 0, broken: false, fx, spin: new THREE.Vector3(rand(-3, 3), rand(-3, 3), rand(-3, 3)) });
    }
    if (!list.length) return;
    this.fall = { t: 0, list };
    g.audio?.bossCharge?.(F.warn[0]);
    g.hud?.toast?.('SKY FALL · AVOID THE CIRCLES', 'gun');
  }

  /**
   * His line past Sky Fall (AIDriver asks, each frame he drives himself): the user, 12 Dec,
   * "when the rocks fall, should not the Dr. D dodge it? he is not dodging it and his health
   * goes down". What's on the road within `reach` ahead of him (or still beside him) is kept out
   * of by `DODGE.room` past its edge and his own half width: a red circle he'd be inside as it
   * lands, its whole size; one he'll only get to once it's down, the rubble's; one he'll be past
   * before it lands, nothing. Of the lines across the road (lo..hi) clear of them all, the one
   * nearest the line he wanted (dWant), and his own; none clear, he lifts so as to get to a
   * circle only once it's down. s: his place round the lap; speed: m/s. null with nothing to
   * dodge; else { d, slow (m/s at the most), look (m: steered at nearer, so he swerves in time) }.
   */
  clearLine(s, speed, dWant, lo, hi) {
    const f = this.fall;
    if (!f || this.down || this.gone) return null;
    const tr = this.game.track;
    const F = BOSS.fall;
    const v = this.v;
    const sp = Math.max(1, speed);
    const reach = Math.max(DODGE.reach[0], Math.min(DODGE.reach[1], speed * DODGE.time));
    const pad = v.halfW + DODGE.room;
    const hz = this._hz || (this._hz = []);
    hz.length = 0;
    for (const it of f.list) {
      if (it.broken) continue;
      const rC = F.radius + pad;
      const rR = F.rubble + 1.1 + pad;
      const gap = tr.deltaS(s, it.s);
      if (gap < -rC || gap > reach) continue;
      let r = rR;
      let land = 0;
      if (!it.landed) {
        land = it.warn - it.t; // (s till it comes down)
        if ((gap + rC) / sp < land - DODGE.early) continue; // (past it before it lands)
        if ((gap - rC) / sp < land + DODGE.late) r = rC; // (there as it lands: the whole circle)
      }
      hz.push({ gap, d: it.d, r, rC, land });
    }
    if (!hz.length || !(hi > lo)) return null;
    // (how deep into them a line across the road runs, the nearest weighed most)
    const into = (d) => {
      let sum = 0;
      for (const h of hz) {
        const o = h.r - Math.abs(d - h.d);
        if (o > 0) sum += o * (1 + 25 / (8 + Math.max(0, h.gap)));
      }
      return sum;
    };
    let best = THREE.MathUtils.clamp(dWant, lo, hi);
    let bestCost = into(best) * 50;
    for (let i = 0; i <= DODGE.lines; i++) {
      const d = lo + ((hi - lo) * i) / DODGE.lines;
      const cost = into(d) * 50 + Math.abs(d - dWant) + 0.5 * Math.abs(d - v.proj.d);
      if (cost < bestCost) {
        best = d;
        bestCost = cost;
      }
    }
    // (no line clear of one still to come down: slow enough to get there once it's down; of
    // rubble, through it at a crawl)
    let slow = Infinity;
    for (const h of hz) {
      if (h.r - Math.abs(best - h.d) <= 0 || h.gap <= 0) continue;
      if (h.land > 0) slow = Math.min(slow, Math.max(DODGE.crawl, (h.gap - h.rC) / (h.land + DODGE.late + 0.1)));
      else slow = Math.min(slow, Math.max(DODGE.crawl, h.gap * 0.7));
    }
    const look = Math.max(DODGE.look[0], Math.min(DODGE.look[1], speed * 0.4));
    return { d: best, slow, look };
  }

  /** Whether s (m round the lap) is over one of the Collision's slab gaps. */
  _overGap(s) {
    const tr = this.game.track;
    const m = tr.layout?.marks;
    if (!m || m.gap0 === undefined) return false;
    return [['gap0', 'gap0L'], ['gap1', 'gap1L']].some(([a, b]) => tr.deltaS(tr.cpS[m[a]] - 3, s) > 0 && tr.deltaS(s, tr.cpS[m[b]] + 3) > 0);
  }

  _fallStep(dt) {
    const f = this.fall;
    if (!f) return;
    const g = this.game;
    const tr = g.track;
    const F = BOSS.fall;
    f.t += dt;
    for (const it of f.list) {
      it.t += dt;
      if (!it.landed && it.t >= it.warn) this._fallLand(it);
      if (it.landed && !it.broken) {
        it.life += dt;
        // (rubble on the road: whoever drives into it, a bump, it breaks up)
        for (const veh of it.life > 0.3 ? [g.player, this.v] : NONE) {
          if (!veh || veh.absent || veh.crash || veh.wrecked) continue;
          const dx = veh.pos.x - it.at.x;
          const dz = veh.pos.z - it.at.z;
          if (dx * dx + dz * dz > (F.rubble + 1.1) ** 2) continue;
          this._rubbleHit(it, veh);
          break;
        }
        if (it.life >= F.life) this._crumble(it);
      }
    }
    if (f.list.every((it) => it.broken)) {
      this.fall = null;
      this.cool.fall = F.cool;
    }
  }

  _fallLand(it) {
    const g = this.game;
    const p = g.player;
    const v = this.v;
    const tr = g.track;
    const F = BOSS.fall;
    it.landed = true;
    tr.frameAt(it.s, _fr);
    it.at = new THREE.Vector3(_fr.x + _fr.rx * it.d, _fr.y, _fr.z + _fr.rz * it.d);
    it.heading = _fr.heading;
    const at = _w.set(it.at.x, it.at.y + 0.8, it.at.z);
    g.particles?.burst(at, CRIMSON, 40);
    g.particles?.burst(at, FIRE, 30);
    g.particles?.sparks(at, 24);
    g.particles?.dustCloud?.(at, 14, 0.8);
    const dist = Math.hypot(p.pos.x - it.at.x, p.pos.z - it.at.z);
    const near = g.crashes?._near?.(at);
    g.audio?.explosion?.(1.2, near?.vol ?? Math.max(0.15, 1 - dist / 120), near?.pan ?? 0);
    g.chase?.addShake?.(Math.max(0, 0.9 - dist / 60));
    // who it lands on
    for (const veh of [p, v]) {
      if (!veh || veh.absent || veh.crash || veh.wrecked) continue;
      const dx = veh.pos.x - it.at.x;
      const dz = veh.pos.z - it.at.z;
      const r = Math.hypot(dx, dz);
      if (r > F.radius) continue;
      if (veh === v && this.immune) continue;
      const dmg = by(F.damage, this.difficulty) * (veh === v ? 0.8 : 1);
      g.combat?._hit?.(veh, dmg, veh === p ? v : p, 'rocket', _v.set(veh.pos.x, veh.pos.y + 0.8, veh.pos.z).clone(), it.at.clone().setY(it.at.y + 6), true);
      const nx = r > 0.1 ? dx / r : _fr.rx;
      const nz = r > 0.1 ? dz / r : _fr.rz;
      veh.vx += nx * F.shove;
      veh.vz += nz * F.shove;
      if (veh === p) {
        g.haptics?.pulse?.(1, 1, 300);
        g.chase?.wiggle?.(1, nx * _fr.rx + nz * _fr.rz > 0 ? 1 : -1);
      } else g.hud?.toast?.('A ROCK HIT HIM!', 'nitro');
    }
    // the rubble: settled in the road, tipped, glowing where it broke
    const fx = it.fx;
    fx.rock.position.copy(it.at);
    fx.rock.position.y += F.rubble * 0.35;
    fx.rock.rotation.set(rand(-0.4, 0.4), rand(0, Math.PI * 2), rand(-0.4, 0.4));
    fx.rock.scale.setScalar(1);
  }

  /** Someone drove into the rubble: a bump and their speed cut (him harder: it is his), it breaks up. */
  _rubbleHit(it, veh) {
    const g = this.game;
    const F = BOSS.fall;
    const at = _w.set(it.at.x, it.at.y + 0.7, it.at.z).clone();
    const him = veh === this.v;
    const keep = him ? 0.4 : 0.6;
    veh.vx *= keep;
    veh.vz *= keep;
    veh.speed *= keep;
    g.combat?._hit?.(veh, him ? F.block : F.bump, him ? g.player : this.v, 'ram', at, it.at.clone(), true);
    g.particles?.sparks(at, 18);
    g.audio?.impact?.('concrete', 10);
    if (him) g.hud?.toast?.('HE HIT RUBBLE!', 'nitro');
    else {
      g.chase?.addShake?.(0.5);
      g.haptics?.pulse?.(0.7, 0.8, 200);
    }
    this._crumble(it);
  }

  _crumble(it) {
    if (it.broken) return;
    it.broken = true;
    const g = this.game;
    if (it.at) g.particles?.dustCloud?.(_w.set(it.at.x, it.at.y + 0.6, it.at.z), 10, 0.6);
    it.fx.rock.visible = false;
    it.fx.circle.visible = false;
  }

  /** Sky Fall's look each frame: the circles growing and pulsing, the wreckage coming down through the storm. */
  _fallFx(dt) {
    const f = this.fall;
    if (!f) return;
    const g = this.game;
    const tr = g.track;
    for (const it of f.list) {
      const fx = it.fx;
      if (it.broken) continue;
      const k = Math.min(1, it.t / it.warn);
      tr.frameAt(it.s, _fr);
      const x = _fr.x + _fr.rx * it.d;
      const z = _fr.z + _fr.rz * it.d;
      // the circle: growing to the danger's size, faster and brighter as it comes; gone once it's down
      fx.circle.visible = !it.landed || it.life < 0.25;
      if (fx.circle.visible) {
        fx.circle.position.set(x, _fr.y + 0.09, z);
        fx.circle.scale.setScalar(BOSS.fall.radius * (0.35 + 0.65 * ease(k)));
        const u = fx.circle.material.uniforms;
        u.uK.value = it.landed ? 1 : k;
        u.uT.value = this.t;
        u.uFade.value = it.landed ? 1 - it.life / 0.25 : 1;
      }
      // the wreckage: out of the storm over the last 0.7 s, tumbling, a trail of fire
      const fallT = 0.7;
      if (!it.landed) {
        const left = it.warn - it.t;
        fx.rock.visible = left < fallT;
        if (fx.rock.visible) {
          const h = 70 * (left / fallT) ** 1.4;
          fx.rock.position.set(x - Math.sin(_fr.heading) * h * 0.25, _fr.y + 1 + h, z - Math.cos(_fr.heading) * h * 0.25);
          fx.rock.rotation.x += it.spin.x * dt;
          fx.rock.rotation.y += it.spin.y * dt;
          fx.rock.rotation.z += it.spin.z * dt;
          if (Math.random() < 0.7) g.particles?.burst(_v.copy(fx.rock.position), FIRE, 3);
        }
      } else fx.rock.visible = true;
    }
  }

  // ---------------------------------------------------------------- the Iron Twins
  _twinsUp() {
    const list = this.game.bossTwins?.();
    if (!list?.length) return;
    const v = this.v;
    const hp = by(BOSS.twins.hp, this.difficulty);
    this.twins = {
      t: 0,
      phase: 'warn',
      list: list.map((tv, k) => {
        tv.track = this.game.track;
        tv.decoy = this;
        tv.hpMax = tv.hp = hp;
        tv.hpShowT = 0;
        tv.wrecked = 0;
        tv.absent = false;
        tv.crash = null;
        tv.stats = v.stats;
        tv.name = 'Iron Twin';
        tv.isPlayer = false;
        tv.scripted = true;
        if (tv.model.cape) tv.model.cape.mesh.visible = false; // (only the real one has the cape)
        return { v: tv, side: k ? 1 : -1, alive: true, s: v.proj.s, d: v.proj.d, fresh: true };
      }),
    };
    this.game.audio?.bossCharge?.(BOSS.twins.warn);
    this.game.hud?.toast?.('IRON TWINS · HIT THE CAPED ONE', 'gun');
  }

  /** The twins that can be shot (Combat's targets). */
  get decoys() {
    const tw = this.twins;
    if (!tw || tw.phase !== 'up') return NONE;
    return tw.list.filter((o) => o.alive).map((o) => o.v);
  }

  _twinsStep(dt) {
    const tw = this.twins;
    if (!tw) return;
    const T = BOSS.twins;
    const g = this.game;
    const v = this.v;
    const p = g.player;
    const tr = g.track;
    tw.t += dt;
    if (tw.phase === 'warn' && tw.t >= T.warn) Object.assign(tw, { phase: 'up', t: 0 });
    for (const o of tw.list) {
      if (!o.alive) continue;
      const tv = o.v;
      // beside him; with no room that side, a length behind or ahead of him
      const room = this._room(v.proj.s);
      let d = THREE.MathUtils.clamp(v.proj.d + o.side * T.side, -room, room);
      let s = v.proj.s + 0.6;
      if (Math.abs(d - v.proj.d) < 2.6) {
        d = v.proj.d;
        s = v.proj.s + o.side * 7;
      }
      const ds = tr.deltaS(o.s, s);
      o.s = Math.abs(ds) > 30 ? s : o.s + ds * Math.min(1, dt * 6);
      o.d += (d - o.d) * Math.min(1, dt * 6);
      tr.frameAt(tr.wrapS(o.s), _fr);
      tv.pos.set(_fr.x + _fr.rx * o.d, _fr.y, _fr.z + _fr.rz * o.d);
      tv.heading = v.heading;
      tv.vx = v.vx;
      tv.vz = v.vz;
      tv.speed = v.speed;
      tv.steerSmooth = v.steerSmooth;
      tr.project(tv.pos.x, tv.pos.z, o.fresh ? -1 : tv.proj.index, tv.proj, _fr.y); // (first: anywhere on this track)
      o.fresh = false;
      tv.prevPos.copy(tv.pos);
      tv.prevHeading = tv.heading;
      tv.renderPos.copy(tv.pos);
      tv.renderHeading = tv.heading;
      // (flickering in, then solid)
      tv.model.root.visible = tw.phase === 'up' || Math.sin(tw.t * 46) > 0;
      tv.syncModel(dt);
      if (tv.hpShowT > 0) tv.hpShowT -= dt;
      // driven into: it shatters
      if (tw.phase === 'up' && tv.pos.distanceToSquared(p.pos) < 2.3 * 2.3 && Math.abs(tv.pos.y - p.pos.y) < 2) this.popTwin(tv, true);
    }
    if ((tw.phase === 'up' && tw.t >= T.last) || !tw.list.some((o) => o.alive)) {
      this._twinsGone(true);
      this.cool.twins = T.cool;
    }
  }

  /** One of the twins broken (Combat, its health gone; or driven into). */
  popTwin(tv, rammed = false) {
    const o = this.twins?.list.find((x) => x.v === tv);
    if (!o?.alive) return;
    o.alive = false;
    const g = this.game;
    _w.set(tv.pos.x, tv.pos.y + 1, tv.pos.z);
    g.particles?.burst(_w, GREEN, 70);
    g.particles?.sparks(_w, 18);
    g.audio?.bossTwinPop?.();
    if (rammed) g.chase?.addShake?.(0.35);
    tv.model.root.visible = false;
    tv.decoy = null;
    tv.absent = true;
    if (this.twins.list.some((x) => x.alive)) g.hud?.toast?.('TWIN DOWN!', 'gun');
  }

  /** The twins gone (their time up, or the fight over): what's left of them fades in a flash. */
  _twinsGone(flash = false) {
    const tw = this.twins;
    if (!tw) return;
    for (const o of tw.list) {
      const tv = o.v;
      if (o.alive && flash) this.game.particles?.burst(_w.set(tv.pos.x, tv.pos.y + 1, tv.pos.z), GREEN, 30);
      o.alive = false;
      tv.decoy = null;
      tv.absent = true;
      tv.scripted = false;
      tv.model.root.visible = false;
    }
    this.twins = null;
  }

  // ---------------------------------------------------------------- Siphon
  /** The most health he may have: never back past what the last portal took (the worlds go one way). */
  get hpCap() {
    return (this.v.hpMax || 0) * (1 - (BOSS.portal.at[this.world - 2] ?? 0));
  }

  _siphonStart() {
    this.siphon = { t: 0, phase: 'warn', healed: 0 };
    this.game.audio?.bossSiphon?.(BOSS.siphon.warn);
    this.game.hud?.toast?.('SIPHON · BURN YOUR NITRO', 'nitro');
  }

  _siphonStep(dt) {
    const sp = this.siphon;
    if (!sp) return;
    const S = BOSS.siphon;
    const g = this.game;
    const p = g.player;
    const v = this.v;
    sp.t += dt;
    // snapped: their nitro burning through it, or too far apart
    if (p.nitroActive || p.crash || p.wrecked || p.pos.distanceTo(v.pos) > S.range) {
      if (p.nitroActive) {
        g.hud?.toast?.('LINE SNAPPED!', 'nitro');
        g.particles?.burst(_w.set(p.pos.x, p.pos.y + 1.2, p.pos.z), GREEN, 22);
      }
      return this._siphonEnd();
    }
    if (sp.phase === 'warn') {
      if (sp.t >= S.warn) Object.assign(sp, { phase: 'drain', t: 0 });
      return;
    }
    // drinking: their tank down, his health up (to the cap)
    const take = Math.min(p.nitro, S.rate * dt);
    p.nitro -= take;
    const before = v.hp;
    v.hp = Math.max(v.hp, Math.min(this.hpCap, v.hp + take * by(S.heal, this.difficulty)));
    sp.healed += v.hp - before;
    v.hpShowT = Math.max(v.hpShowT || 0, 0.6);
    if (sp.t >= S.last || p.nitro <= 0.002) this._siphonEnd();
  }

  _siphonEnd() {
    const sp = this.siphon;
    this.siphon = null;
    this.cool.siphon = BOSS.siphon.cool;
    this.beam.visible = false;
    if (sp?.healed >= 0.5) this.game.hud?.toast?.(`HE HEALED +${Math.round(sp.healed)}`, 'gun');
  }

  // ---------------------------------------------------------------- Shock Armour
  _shockStart() {
    this.shock = { t: 0, phase: 'warn', zapT: -9, spark: 0 };
    this.game.audio?.bossCharge?.(BOSS.shock.warn);
    this.game.hud?.toast?.("SHOCK ARMOUR · DON'T TOUCH", 'gun');
  }

  _shockStep(dt) {
    const sh = this.shock;
    if (!sh) return;
    const S = BOSS.shock;
    sh.t += dt;
    if (sh.phase === 'warn' && sh.t >= S.warn) Object.assign(sh, { phase: 'up', t: 0 });
    else if (sh.phase === 'up' && sh.t >= S.last) {
      this.shock = null;
      this.cool.shock = S.cool;
      return;
    }
    // (sparks jumping off him, and their crackle, now and then)
    sh.spark -= dt;
    if (sh.spark <= 0) {
      sh.spark = sh.phase === 'up' ? rand(0.08, 0.2) : rand(0.2, 0.35);
      const v = this.v;
      const h = v.renderHeading ?? v.heading;
      const x = rand(-0.8, 0.8);
      const z = rand(-1.4, 1.2);
      _w.set(v.renderPos.x + Math.cos(h) * x + Math.sin(h) * z, v.renderPos.y + rand(0.4, 1.8), v.renderPos.z - Math.sin(h) * x + Math.cos(h) * z);
      this.game.particles?.sparks(_w, sh.phase === 'up' ? 5 : 2);
      if (sh.phase === 'up' && Math.random() < 0.5) this.game.audio?.bossCrackle?.();
    }
  }

  /** The player touching him with Shock Armour up (rammed): a shock and a shove away from him. */
  _zap(at) {
    const sh = this.shock;
    const S = BOSS.shock;
    if (!sh || this.t - sh.zapT < S.every) return;
    sh.zapT = this.t;
    const g = this.game;
    const p = g.player;
    const v = this.v;
    _v.set(p.pos.x, p.pos.y + 0.8, p.pos.z);
    g.combat?._hit?.(p, by(S.damage, this.difficulty), v, 'rocket', _v.clone(), v.pos.clone(), true);
    _d.set(p.pos.x - v.pos.x, 0, p.pos.z - v.pos.z);
    const len = _d.length() || 1;
    p.vx += (_d.x / len) * S.shove;
    p.vz += (_d.z / len) * S.shove;
    g.particles?.burst(at || _v, GREEN, 40);
    g.particles?.sparks(at || _v, 24);
    g.audio?.bossBoltHit?.();
    if (!g.net && g.hitStopT !== undefined) g.hitStopT = Math.max(g.hitStopT, 0.08);
    const pp = g.post?.params;
    if (pp) {
      pp.flashColor.setRGB(0.6, 1, 0.75);
      pp.flash = Math.max(pp.flash || 0, 0.35);
    }
    g.chase?.addShake?.(0.6);
    g.chase?.wiggle?.(0.6, (_d.x * Math.cos(p.heading) - _d.z * Math.sin(p.heading)) >= 0 ? 1 : -1);
    g.haptics?.pulse?.(0.9, 1, 260);
    if (!this.zapped) {
      this.zapped = true;
      g.hud?.toast?.('SHOCKED!', 'gun');
    }
  }

  // ---------------------------------------------------------------- Doom Dart
  _dartStart() {
    this.dart = { t: 0, phase: 'fly', shook: 0, blink: 0, on: false, from: this.v.renderPos.clone() };
    this.dart.from.y += 1.9;
    this.game.audio?.bossDart?.();
    this.game.hud?.toast?.('DOOM DART!', 'gun');
  }

  _dartStep(dt) {
    const dr = this.dart;
    if (!dr) return;
    const D = BOSS.dart;
    const g = this.game;
    const p = g.player;
    dr.t += dt;
    if (p.crash || p.wrecked || (dr.phase === 'fly' && p.pos.distanceTo(this.v.pos) > D.range)) return this._dartGone();
    if (dr.phase === 'fly') {
      if (dr.t >= D.fly) {
        Object.assign(dr, { phase: 'stuck', t: 0 });
        g.particles?.sparks(_w.copy(p.renderPos).setY(p.renderPos.y + 1.6), 8);
        g.audio?.hit?.(4);
      }
      return;
    }
    if (dr.phase === 'stuck') {
      // thrown off: a drift held long enough, or the nitro
      if (p.driftAmt > 0.55) dr.shook += dt;
      if (p.nitroActive) dr.shook = D.shake;
      if (dr.shook >= D.shake) {
        Object.assign(dr, { phase: 'off', t: 0, at: this.dartFx.position.clone(), vel: new THREE.Vector3(-Math.sin(p.heading) * 9, 5, -Math.cos(p.heading) * 9) });
        g.hud?.toast?.('SHOOK IT OFF!', 'nitro');
        return;
      }
      // the beeps, quicker as it goes
      const k = dr.t / D.fuse;
      dr.blink += dt * (5 + 17 * k * k);
      const on = dr.blink % 1 < 0.45;
      if (on && !dr.on) g.audio?.bossDartBeep?.(k);
      dr.on = on;
      if (dr.t >= D.fuse) this._dartBlow();
      return;
    }
    // thrown off: it tumbles away behind and pops, harmless
    dr.vel.y -= 14 * dt;
    dr.at.addScaledVector(dr.vel, dt);
    if (dr.t > 0.45) {
      g.particles?.burst(dr.at, CRIMSON, 18);
      g.audio?.bossTwinPop?.();
      this._dartGone();
    }
  }

  /** The dart goes off on the player's auto. */
  _dartBlow() {
    const g = this.game;
    const p = g.player;
    const v = this.v;
    _v.set(p.pos.x, p.pos.y + 1.2, p.pos.z);
    g.combat?._hit?.(p, by(BOSS.dart.damage, this.difficulty), v, 'rocket', _v.clone(), v.pos.clone(), true);
    g.particles?.burst(_v, FIRE, 46);
    g.particles?.sparks(_v, 20);
    g.audio?.bossBoltHit?.();
    const pp = g.post?.params;
    if (pp) {
      pp.flashColor.setRGB(1, 0.55, 0.3);
      pp.flash = Math.max(pp.flash || 0, 0.4);
    }
    g.chase?.addShake?.(0.75);
    g.chase?.wiggle?.(0.5, Math.random() < 0.5 ? -1 : 1);
    g.haptics?.pulse?.(1, 1, 300);
    this._dartGone();
  }

  /** The Doom Dart, for the HUD (ui/doomsday.js): null, or { stuck, left } (left: the fuse still to burn, 1..0). */
  get dartWarn() {
    const dr = this.dart;
    if (!dr || dr.phase === 'off') return null;
    return { stuck: dr.phase === 'stuck', left: dr.phase === 'stuck' ? Math.max(0, 1 - dr.t / BOSS.dart.fuse) : 1 };
  }

  _dartGone() {
    this.dart = null;
    this.cool.dart = BOSS.dart.cool;
    this.dartFx.visible = false;
  }

  // ---------------------------------------------------------------- the look of it
  _buildFx() {
    const add = (o) => (this.group.add(o), o);
    const glow = (opacity = 1) => new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    // the ward: a hex cage (an icosphere's edges) and a faint shell, on his auto
    const shield = new THREE.Group();
    shield.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(2.4, 1)), new THREE.LineBasicMaterial({ color: GREEN, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })));
    shield.add(new THREE.Mesh(new THREE.SphereGeometry(2.38, 24, 16), glow(0.12)));
    shield.position.set(0, 0.95, -0.2);
    shield.scale.set(0.85, 0.75, 1.25);
    shield.visible = false;
    this.v.model.root.add(shield);
    this.shield = shield;
    // the bolts' lines (strips along the road, laid when aimed): hazard lanes, their arrows the
    // way the bolts will fly, a fuse burning down them as the bolts charge, scorched after
    this.lines = [0, 1].map(() => {
      const N = 48;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(N * 2 * 2), 2));
      const idx = [];
      for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      geo.setIndex(idx);
      const mesh = add(new THREE.Mesh(geo, laneMaterial()));
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 3;
      return { mesh };
    });
    // the bolts: a bright head and its streak, one a line
    this.boltFx = [0, 1].map(() => {
      const o = new THREE.Group();
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), glow(1));
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 3, 2.6), toneMapped: false }));
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.36, 14, 10, 1, true), glow(0.75));
      tail.rotation.x = -Math.PI / 2;
      tail.position.z = 7; // (behind it: it flies the other way, towards -z)
      o.add(head, core, tail);
      o.visible = false;
      return add(o);
    });
    this.bolt = this.boltFx[0];
    // Sky Fall: a red circle on the road for each piece, and the piece (rock, a fort's stone, a
    // white tower's end, one shown a time: userData.kind), glowing where it broke off
    const rockMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#3a2e2e'), roughness: 0.92 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#4d5d53'), roughness: 0.9 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#e6eaf1'), roughness: 0.4, metalness: 0.2 });
    const ember = new THREE.MeshBasicMaterial({ color: CRIMSON, toneMapped: false });
    const cyan = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.65, 2.2), toneMapped: false });
    this.fallFx = [0, 1, 2, 3, 4].map((i) => {
      const circle = add(new THREE.Mesh(new THREE.CircleGeometry(1, 48), fallCircleMaterial()));
      circle.rotation.x = -Math.PI / 2;
      circle.renderOrder = 3;
      circle.visible = false;
      const rock = new THREE.Group();
      const part = (geo, mat, x, y, z, kind) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.rotation.set(i + x, i * 2 + y, z);
        m.castShadow = true;
        if (kind !== undefined) m.userData.kind = kind;
        rock.add(m);
        return m;
      };
      // (0: a lump of rock; 1: a block of the fort's wall; 2: a white tower's end, its band lit)
      part(new THREE.DodecahedronGeometry(1.5, 0), rockMat, 0, 0, 0, 0);
      part(new THREE.DodecahedronGeometry(0.9, 0), rockMat, 0.9, 0.5, -0.4, 0);
      part(new THREE.BoxGeometry(2.6, 1.6, 1.8), stoneMat, 0, 0, 0, 1);
      part(new THREE.BoxGeometry(1.2, 0.9, 1.1), stoneMat, 0.8, 1.1, 0.2, 1);
      part(new THREE.CylinderGeometry(1.2, 1.2, 2.8, 10), whiteMat, 0, 0, 0, 2);
      part(new THREE.CylinderGeometry(1.24, 1.24, 0.3, 10), cyan, 0, 0.6, 0, 2);
      part(new THREE.OctahedronGeometry(0.45, 0), ember, 0.4, -0.6, 0.9);
      rock.visible = false;
      add(rock);
      return { circle, rock };
    });
    // the rifts' rings (in, out) and the escape portal
    const ring = () => {
      const o = new THREE.Group();
      const inner = new THREE.Group();
      inner.add(new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.16, 8, 48), glow(1)));
      for (let k = 0; k < 6; k++) {
        const arc = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.06, 6, 24, Math.PI * 0.5), glow(0.8));
        arc.rotation.z = (k / 6) * Math.PI * 2;
        inner.add(arc);
      }
      const disc = new THREE.Mesh(new THREE.CircleGeometry(2.1, 40), glow(0.22));
      inner.add(disc);
      o.add(inner);
      o.visible = false;
      return add(o);
    };
    this.ring = ring();
    this.ring2 = ring();
    this.portal = ring();
    // the lock-on: a thin green line from his guns to the player
    const laser = add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6, 1, true), glow(0.8)));
    laser.visible = false;
    laser.frustumCulled = false;
    this.laser = laser;
    // Siphon's line (a core and a faint halo round it), from his roof to the player
    const beam = new THREE.Group();
    beam.add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 8, 1, true), siphonMaterial(false)));
    beam.add(new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 1, 10, 1, true), siphonMaterial(true)));
    for (const m of beam.children) m.frustumCulled = false;
    beam.visible = false;
    this.beam = add(beam);
    // Shock Armour: the lightning shell on his auto (the ward's shape, a touch bigger)
    const shell = new THREE.Mesh(new THREE.SphereGeometry(2.45, 28, 18), shockMaterial());
    shell.position.set(0, 0.95, -0.2);
    shell.scale.set(0.86, 0.76, 1.26);
    shell.visible = false;
    this.v.model.root.add(shell);
    this.shell = shell;
    // the Doom Dart: a dark body, fins, a red lamp that blinks
    const dart = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: new THREE.Color('#2a2f2c'), roughness: 0.35, metalness: 0.85 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.62, 10), metal);
    body.rotation.x = Math.PI / 2;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 10), metal);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 0.42;
    dart.add(body, nose);
    for (let k = 0; k < 4; k++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.16, 0.16), metal);
      fin.position.set(Math.cos((k * Math.PI) / 2) * 0.1, Math.sin((k * Math.PI) / 2) * 0.1, -0.26);
      fin.rotation.z = (k * Math.PI) / 2;
      dart.add(fin);
    }
    // (his green round its tail; the lamp at the tail's end, up where it's seen stuck in a roof)
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.07, 12), new THREE.MeshBasicMaterial({ color: GREEN, toneMapped: false }));
    band.rotation.x = Math.PI / 2;
    band.position.z = -0.12;
    dart.add(band);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ color: CRIMSON, toneMapped: false }));
    lamp.position.set(0, 0, -0.36);
    dart.add(lamp);
    const flare = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), new THREE.MeshBasicMaterial({ color: CRIMSON, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    flare.position.copy(lamp.position);
    dart.add(flare);
    this.dartLamp = [lamp, flare];
    dart.visible = false;
    this.dartFx = add(dart);
    // the portals between worlds (race/BossGate.js), each built once and raised when wanted
    this.gates = { stone: new BossGate('stone'), chrome: new BossGate('chrome') };
    for (const gate of Object.values(this.gates)) {
      this.group.add(gate.root);
      if (this.game.renderer && this.game.camera) gate.precompile(this.game.renderer, this.game.camera, this.scene);
    }
  }

  _fx(dt) {
    const t = this.t;
    // the ward: flickering on while it comes, steady while up
    const w = this.ward;
    this.shield.visible = !!w && !this.down;
    if (w) {
      const lines = this.shield.children[0].material;
      const shell = this.shield.children[1].material;
      // (a hit glancing off: the dome flares, glance)
      const flare = (this.wardFlare = Math.max(0, (this.wardFlare || 0) - dt * 5));
      if (w.phase === 'warn') {
        // (closing round him as it comes: already turning rounds away from behind, blocks)
        const k = ease(Math.min(1, w.t / BOSS.ward.warn));
        const flick = Math.sin(t * 40) > 0 ? 1 : 0.35;
        lines.opacity = Math.min(1, (0.45 + 0.3 * k) * flick + flare * 0.6);
        shell.opacity = 0.04 + 0.06 * k + flare * 0.12;
        this.shield.scale.set(0.8 + 0.05 * k, 0.7 + 0.05 * k, 1.2 + 0.05 * k);
      } else {
        lines.opacity = Math.min(1, 0.75 + 0.25 * Math.sin(t * 9) + flare * 0.5);
        shell.opacity = 0.1 + 0.05 * Math.sin(t * 5) + flare * 0.16;
        this.shield.scale.set(0.85, 0.75, 1.25);
      }
      this.shield.rotation.y += dt * (0.8 + flare * 3);
    }
    // the lines: the fuse burning down them as the bolts charge, the flash as one passes, the scorch
    const b = this.bolts;
    if (b) {
      const B = BOSS.bolt;
      const tr = this.game.track;
      b.flying?.forEach((f, i) => {
        const u = this.lines[i].mesh.material.uniforms;
        u.uFire.value = tr.deltaS(f.l.s1, f.s) * -1; // (metres back from his end the bolt has reached)
        if (f.done) u.uBurn.value = Math.min(1, (b.t - b.doneAt) / 1.4);
        const o = f.fx;
        o.visible = !f.done;
        if (o.visible) {
          tr.frameAt(tr.wrapS(f.s), _fr);
          o.position.set(_fr.x + _fr.rx * f.d, _fr.y + 0.75, _fr.z + _fr.rz * f.d);
          o.rotation.set(0, _fr.heading, 0);
          o.children[0].scale.setScalar(0.85 + 0.3 * Math.sin(t * 60 + i));
        }
      });
      for (const l of this.lines) {
        const u = l.mesh.material.uniforms;
        u.uT.value = t;
        u.uFill.value = Math.min(1, b.t / B.warn);
      }
    }
    for (const r of [this.ring, this.ring2, this.portal]) if (r.visible) r.children[0].rotation.z += dt * 3;
    // the lock-on line: flickering while it locks, faint and steady while he fires
    const m = this.aim;
    const p = this.game.player;
    this.laser.visible = !!m.on && !!p && !this.down;
    if (this.laser.visible) {
      const v = this.v;
      const h = v.renderHeading ?? v.heading;
      _w.set(v.renderPos.x + Math.sin(h) * 1.3, v.renderPos.y + 1.05, v.renderPos.z + Math.cos(h) * 1.3);
      _d.set(p.renderPos.x, p.renderPos.y + 0.8, p.renderPos.z).sub(_w);
      const len = _d.length();
      this.laser.position.copy(_w).addScaledVector(_d, 0.5);
      this.laser.quaternion.setFromUnitVectors(_up, _d.multiplyScalar(1 / Math.max(len, 1e-3)));
      this.laser.scale.set(1, len, 1);
      this.laser.material.opacity = m.lock < BOSS.gun.lock ? (Math.sin(t * 34) > 0 ? 0.9 : 0.2) : 0.3;
    }
    this._fallFx(dt);
    this._newFx(dt);
    // the portals: rising, opening, the swirl round their windows
    for (const gate of Object.values(this.gates)) if (gate.state) gate.update(dt, this.game.camera, this.game.post);
  }

  /** Siphon's line, Shock Armour's lightning, the dart (step 5). */
  _newFx(dt) {
    const t = this.t;
    const v = this.v;
    const p = this.game.player;
    // the siphon's line: flickering as it forms, then steady, the beads running to him
    const sp = this.siphon;
    this.beam.visible = !!sp && !!p && !this.down;
    if (this.beam.visible) {
      _w.set(v.renderPos.x, v.renderPos.y + 1.75, v.renderPos.z);
      _d.set(p.renderPos.x, p.renderPos.y + 1.2, p.renderPos.z).sub(_w);
      const len = _d.length();
      this.beam.position.copy(_w).addScaledVector(_d, 0.5);
      this.beam.quaternion.setFromUnitVectors(_up, _d.multiplyScalar(1 / Math.max(len, 1e-3)));
      this.beam.scale.set(1, len, 1);
      const k = sp.phase === 'warn' ? (Math.sin(t * 36) > 0 ? 0.25 + 0.5 * (sp.t / BOSS.siphon.warn) : 0.05) : 1;
      for (const m of this.beam.children) {
        const u = m.material.uniforms;
        u.uT.value = t;
        u.uLen.value = len;
        u.uK.value = k;
      }
      // (what it draws out of their auto)
      if (sp.phase === 'drain' && Math.random() < dt * 14) this.game.particles?.burst(_w.set(p.renderPos.x, p.renderPos.y + 1.2, p.renderPos.z), GREEN, 3);
    }
    // the armour: a stutter of veins while it comes, then crawling with them
    const sh = this.shock;
    this.shell.visible = !!sh && !this.down;
    if (this.shell.visible) {
      const u = this.shell.material.uniforms;
      u.uT.value = t;
      u.uK.value = sh.phase === 'warn' ? (Math.random() < 0.45 ? 0.6 : 0) : 0.75 + 0.25 * Math.sin(t * 23);
    }
    // the dart: flying from him in an arc onto the player's auto, then stuck to it, blinking
    const dr = this.dart;
    this.dartFx.visible = !!dr && !!p;
    if (this.dartFx.visible) {
      const h = p.renderHeading ?? p.heading;
      // (where it sits: in the canopy's roof towards its back, a touch off the middle)
      _v.set(p.renderPos.x + Math.cos(h) * 0.25 - Math.sin(h) * 0.55, p.renderPos.y + 1.95, p.renderPos.z - Math.sin(h) * 0.25 - Math.cos(h) * 0.55);
      const o = this.dartFx;
      if (dr.phase === 'fly') {
        // a missile, big enough to read, on a flame and a smoke trail (the user, 12 Dec: a red
        // ball came at them and they couldn't tell what it was: its glow and a spark trail
        // bloomed into one)
        const k = Math.min(1, dr.t / BOSS.dart.fly);
        const prev = _w.copy(o.position);
        o.position.lerpVectors(dr.from, _v, k);
        o.position.y += Math.sin(k * Math.PI) * 4;
        o.scale.setScalar(1.7);
        if (o.position.distanceToSquared(prev) > 1e-4) {
          _back.subVectors(prev, o.position).normalize();
          o.lookAt(prev.lerp(o.position, 2));
          _tail.copy(o.position).addScaledVector(_back, 0.62);
          const fx = this.game.particles;
          fx?.pipeFlame?.(_tail, _back, STILL, 1, DART_TRAIL);
          if (Math.random() < 0.7) fx?.smokePuff?.(_tail, STILL, false);
        }
      } else if (dr.phase === 'stuck') {
        // (stuck in the roof as it came down on it: nose in, tail and lamp up and a little forward)
        o.position.copy(_v);
        o.rotation.set(1.15, h + Math.PI + 0.25, 0, 'YXZ');
        o.scale.setScalar(1.15);
      } else {
        o.position.copy(dr.at);
        o.rotation.x += dt * 14;
      }
      const on = dr.phase === 'fly' || (dr.phase === 'stuck' && dr.on);
      this.dartLamp[0].visible = on;
      this.dartLamp[1].visible = dr.phase === 'stuck' && dr.on; // (the halo only blinking on the roof: in flight it hid the dart)
    }
  }
}
