import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { mulberry32 } from './textures.js';
import { paintWorld, RAMP_SOFT } from './materials.js';

/**
 * Sky City (layout.env.skyCity: the track sky, World 2 of the Doomsday event;
 * the user's reference art in Racing Game/DoomsDay/3Cities*.png): a city of the
 * future at dusk, reached through Dr. D's portal.
 *
 *  - white towers banded with glass, their seams lit cyan; saucer towers, a
 *    disc on a slim stem with a glowing rim; a great ring hanging in the sky;
 *  - the elevated highway's edges lit cyan along the top and orange under the
 *    deck, a monorail beside it with its train running up and down;
 *  - the Tower Jump: two white towers either side of the kicker, a ring of
 *    light over it;
 *  - the round car park the loop ramp winds round, its floors' edges lit;
 *  - the Glass Tube over the straight on the ground, ribs and glass and rings
 *    of light;
 *  - craft crossing the sky; the landing gate where the portal put you down,
 *    an NH 828 board beside it.
 *
 * Everything is ours (no film's logo or lettering). Removed with the event:
 * see race/doomsday.js.
 */
export function buildSkyCity(world) {
  const { track } = world;
  const cb = new ChunkedBuilder(200);
  const group = new THREE.Group();
  group.name = 'skyCity';
  // (what is only light, glass or over the road is built out of the solids' sight: their
  // boxes, offered to the capture, were walls across the road; World.buildTrack's capture)
  const quiet = (fn) => (world.solids?.quiet ? world.solids.quiet(fn) : fn());
  const ctx = { world, track, cb, group, quiet, lite: !!world.lite, update: [], rnd: mulberry32(2026), marks: track.layout.marks };
  world.animated.push({ update: (dt, t, camera) => ctx.update.forEach((f) => f(dt, t, camera)) });

  quiet(() => edgeLights(ctx));
  carPark(ctx);
  quiet(() => glassTube(ctx));
  towerJump(ctx);
  landing(ctx);
  monorail(ctx);
  towers(ctx);
  quiet(() => skyRing(ctx));
  craft(ctx);

  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const glass = new THREE.MeshBasicMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
  // (the towers' skin and its lit windows, facadeTexture; the edges' neon a touch brighter for the
  // bloom: the user's reference, 12 Dec, "stronger cyan neon lighting")
  const skin = facadeTexture(ctx.lite);
  const facade = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, map: skin.map, emissiveMap: skin.glow, emissive: new THREE.Color(1.5, 1.5, 1.5), vertexColors: true }), { paint: 0.35, grime: 0.15 });
  glow.color.setScalar(1.3);
  cb.build(group, { plain: world.mats.plain, facade, glow, glass }, new Set(['plain', 'facade']));
  group.traverse((o) => {
    if (o.isMesh && (o.material === glow || o.material === glass)) {
      o.castShadow = false;
      o.receiveShadow = false;
    }
    if (o.isMesh && o.material === glass) o.renderOrder = 2;
  });
  return group;
}

// ------------------------------------------------------------------ palette

const C = (h) => new THREE.Color(h);
const WHITE = C('#e9edf3');
const IVORY = C('#f2eee4');
const PEARL = C('#cfd7e3');
const STEEL = C('#8a95a6');
const DARK = C('#232a3a');
const TOWER = [WHITE, IVORY, PEARL, C('#dde3ec'), C('#e6e1d6')];
const CYAN = new THREE.Color(0.35, 1.65, 2.2); // lit: > 1 feeds the bloom
const CYAN_D = new THREE.Color(0.12, 0.62, 0.9);
const ORANGE = new THREE.Color(2.2, 1.0, 0.35);
const VIOLET = new THREE.Color(1.2, 0.55, 2.1);

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _proj = {};
const _fr = {};

/** m from the road's centre line (the nearest point on the lap). */
const near = (track, x, z) => {
  track.project(x, z, -1, _proj);
  return Math.abs(_proj.d);
};

const UNIT = {
  box: new THREE.BoxGeometry(1, 1, 1),
  band: new THREE.CylinderGeometry(1, 1, 1, 64, 1, true), // (a ring of light round something round: its height its own)
  cyl: new THREE.CylinderGeometry(1, 1, 1, 20, 1),
  disc: new THREE.CylinderGeometry(1, 1, 1, 48, 1),
  cone: new THREE.ConeGeometry(1, 1, 20),
  dome: new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2),
  ring: new THREE.TorusGeometry(1, 0.03, 6, 72),
  tube: new THREE.CylinderGeometry(1, 1, 1, 24, 1, true, -Math.PI / 2, Math.PI), // (a half pipe, open below)
};

/** A unit shape at (x, y, z) (its centre), scaled (sx, sy, sz), turned by (rx, ry, rz). */
function put(b, geo, x, y, z, sx, sy, sz, color, ry = 0, rx = 0, rz = 0, uvScale = null) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
  b.addGeometry(geo, _m, color, uvScale);
}

const _X = new THREE.Vector3();
const _Y = new THREE.Vector3();
const _Z = new THREE.Vector3();

/** A unit shape at p, its local y along Y and z along Z (unit vectors, square to each other), scaled (sx, sy, sz). */
function putAlong(b, geo, x, y, z, Y, Z, sx, sy, sz, color) {
  _X.crossVectors(Y, Z);
  _m.makeBasis(_X, Y, Z);
  _m.scale(_s.set(sx, sy, sz));
  _m.setPosition(x, y, z);
  b.addGeometry(geo, _m, color);
}

// ------------------------------------------------------------------ the road's lights

/**
 * Cyan along the top of the highway's edges and of the ramps (and along the
 * tube's kerbs on the ground), orange in a line under the deck's lips.
 */
function edgeLights(ctx) {
  const { track, cb } = ctx;
  const step = 3;
  for (let s = 0; s < track.length; s += step) {
    const f = track.frameAt(s + step / 2, _fr);
    const hw = track.hwAt(track.indexAt(s)) + 0.45;
    const up = f.y > 1.5;
    for (const side of [-1, 1]) {
      const x = f.x + f.rx * hw * side;
      const z = f.z + f.rz * hw * side;
      const b = cb.get(x, z, 'glow');
      b.box(x, f.y + (up ? 1.12 : 0.34), z, 0.1, 0.08, step + 0.05, f.heading, CYAN);
      if (up) b.box(x + f.rx * side * 0.2, f.y - 0.78, z + f.rz * side * 0.2, 0.08, 0.1, step + 0.05, f.heading, ORANGE);
    }
  }
}

// ------------------------------------------------------------------ the loop ramp's car park

/** A round car park in the middle of the loop ramp: floors on a core, their edges lit. */
function carPark(ctx) {
  const { track, cb, marks } = ctx;
  // (the loop's centre: halfway across from its east side to its west)
  const a = track.frameAt(track.cpS[marks.loopS], {});
  const c = { x: 200, z: 70 };
  const R = Math.max(18, Math.hypot(a.x - c.x, a.z - c.z) - track.layout.halfWidth - 7);
  const b = cb.get(c.x, c.z, 'plain');
  const g = cb.get(c.x, c.z, 'glow');
  const floors = 5;
  for (let k = 0; k < floors; k++) {
    const y = k * 4.2;
    put(b, UNIT.disc, c.x, y + 0.35, c.z, R, 0.7, R, k === floors - 1 ? WHITE : PEARL);
    put(g, UNIT.band, c.x, y + 0.6, c.z, R + 0.04, 0.22, R + 0.04, CYAN);
    if (k < floors - 1) put(b, UNIT.cyl, c.x, y + 2.45, c.z, R * 0.94, 3.5, R * 0.94, DARK); // (the dark between the floors)
  }
  // the core, and the columns round its edge
  put(b, UNIT.cyl, c.x, (floors * 4.2) / 2 + 4, c.z, 6, floors * 4.2 + 8, 6, WHITE);
  put(g, UNIT.band, c.x, floors * 4.2 + 7.6, c.z, 6.05, 0.5, 6.05, CYAN);
  for (let i = 0; i < 16; i++) {
    const t = (i / 16) * Math.PI * 2;
    b.box(c.x + Math.cos(t) * (R - 0.8), (floors * 4.2) / 2, c.z + Math.sin(t) * (R - 0.8), 0.8, floors * 4.2, 0.8, -t, WHITE);
  }
}

// ------------------------------------------------------------------ the Glass Tube

/** Ribs over the straight on the ground every 7 m, glass between them, a ring of light on every other rib. */
function glassTube(ctx) {
  const { track, cb, marks } = ctx;
  const s0 = track.cpS[marks.tube0] - 30;
  const s1 = track.cpS[marks.tube1] + 10;
  const bay = 7;
  for (let s = s0; s < s1; s += bay) {
    const f = track.frameAt(s, _fr);
    const R = track.hwAt(track.indexAt(s)) + 3.2;
    const b = cb.get(f.x, f.z, 'plain');
    const g = cb.get(f.x, f.z, 'glow');
    const k = Math.round((s - s0) / bay);
    // the rib: a white half ring in ten pieces
    const n = 10;
    _Z.set(f.tx, 0, f.tz).normalize();
    for (let i = 0; i < n; i++) {
      const t0 = (i / n) * Math.PI;
      const t1 = ((i + 1) / n) * Math.PI;
      const tm = (t0 + t1) / 2;
      const lx = Math.cos(tm) * R;
      const ly = Math.sin(tm) * R;
      const len = 2 * R * Math.sin((t1 - t0) / 2) + 0.1;
      // (along the arc: across the road and up, by where on the half ring it is)
      _Y.set(-f.rx * Math.sin(tm), Math.cos(tm), -f.rz * Math.sin(tm)).normalize();
      putAlong(b, UNIT.box, f.x + f.rx * lx, f.y + ly, f.z + f.rz * lx, _Y, _Z, 0.55, len, 0.55, WHITE);
    }
    if (k % 2 === 0) put(g, UNIT.ring, f.x, f.y, f.z, R - 0.45, R - 0.45, 4, CYAN, f.heading);
    // the glass to the next rib
    if (!ctx.lite && s + bay < s1) {
      const gl = cb.get(f.x, f.z, 'glass');
      const f2 = track.frameAt(s + bay / 2, {});
      put(gl, UNIT.tube, f2.x, f2.y, f2.z, R, bay, R, WHITE, f2.heading, -Math.PI / 2);
    }
  }
}

// ------------------------------------------------------------------ the Tower Jump

/** Two white towers either side of the kicker, a ring of light over its top. */
function towerJump(ctx) {
  const { track, cb, marks } = ctx;
  const s = track.cpS[marks.jump];
  const f = track.frameAt(s, {});
  const hw = track.hwAt(track.indexAt(s));
  for (const side of [-1, 1]) {
    const d = side * (hw + 9);
    const x = f.x + f.rx * d;
    const z = f.z + f.rz * d;
    const b = cb.get(x, z, 'facade');
    const g = cb.get(x, z, 'glow');
    const H = 96;
    b.box(x, H / 2 - 8, z, 12, H, 12, f.heading, WHITE, { tile: [24, 32] });
    b.box(x, H - 6, z, 8, 12, 8, f.heading, IVORY, { tile: [16, 32] });
    put(cb.get(x, z, 'plain'), UNIT.cone, x, H + 10, z, 2.5, 20, 2.5, WHITE);
    for (const cx of [-1, 1]) for (const cz of [-1, 1]) g.box(x + (f.rx * cx + f.tx * cz) * 6.05, H / 2 - 8, z + (f.rz * cx + f.tz * cz) * 6.05, 0.18, H, 0.18, f.heading, CYAN);
  }
  // the ring of light over the kicker's top, and chevrons painted up it (light: nothing to hit)
  ctx.quiet(() => {
    const g = cb.get(f.x, f.z, 'glow');
    put(g, UNIT.ring, f.x, f.y + 3, f.z, hw + 3, hw + 3, 6, CYAN, f.heading);
    for (let k = 0; k < 6; k++) {
      const fs = track.frameAt(s - 34 + k * 6, {});
      for (const side of [-1, 1]) {
        const x = fs.x + fs.rx * side * 2.6;
        const z = fs.z + fs.rz * side * 2.6;
        g.box(x, fs.y + 0.05, z, 3.2, 0.03, 0.6, fs.heading - side * 0.6, k % 2 ? CYAN : CYAN_D);
      }
    }
  });
}

// ------------------------------------------------------------------ the landing

/** Where the portal put you down: a gate of light over the highway, an NH 828 board beside it. */
function landing(ctx) {
  const { track, cb, group } = ctx;
  const f = track.frameAt(6, {});
  const hw = track.hwAt(track.indexAt(6));
  const b = cb.get(f.x, f.z, 'plain');
  const g = cb.get(f.x, f.z, 'glow');
  for (const side of [-1, 1]) {
    const x = f.x + f.rx * side * (hw + 1.2);
    const z = f.z + f.rz * side * (hw + 1.2);
    b.box(x, f.y + 5, z, 1.2, 10, 1.2, f.heading, WHITE);
    g.box(x - f.rx * side * 0.62, f.y + 5, z - f.rz * side * 0.62, 0.08, 9.6, 0.5, f.heading, CYAN);
  }
  ctx.quiet(() => {
    b.box(f.x, f.y + 10.4, f.z, (hw + 1.8) * 2, 1, 1.4, f.heading, WHITE);
    g.box(f.x - f.tx * 0.72, f.y + 10.4, f.z - f.tz * 0.72, (hw + 1.2) * 2, 0.25, 0.06, f.heading, CYAN);
  });
  // NH 828
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 256;
  const c2 = cv.getContext('2d');
  c2.fillStyle = '#103a7a';
  c2.fillRect(0, 0, 512, 256);
  c2.strokeStyle = '#ffffff';
  c2.lineWidth = 8;
  c2.strokeRect(10, 10, 492, 236);
  c2.fillStyle = '#f2d43a';
  c2.fillRect(30, 34, 150, 92);
  c2.fillStyle = '#121212';
  c2.textAlign = 'center';
  c2.font = 'bold 30px "Barlow Condensed", Impact, sans-serif';
  c2.fillText('NH', 105, 70);
  c2.font = 'bold 44px "Barlow Condensed", Impact, sans-serif';
  c2.fillText('828', 105, 114);
  c2.fillStyle = '#ffffff';
  c2.textAlign = 'left';
  c2.font = 'bold 50px "Barlow Condensed", Impact, sans-serif';
  c2.fillText('SKY CITY', 205, 98);
  c2.font = '36px "Barlow Condensed", Impact, sans-serif';
  c2.fillText('LOOP RAMP  1 km', 40, 200);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  // (on a gantry over the road: its legs outside the parapets, the board over the right-hand lanes)
  const fb = track.frameAt(60, {});
  const hb = track.hwAt(track.indexAt(60));
  const off = hb * 0.5;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.2), new THREE.MeshLambertMaterial({ map: tex }));
  sign.position.set(fb.x + fb.rx * off, fb.y + 6.4, fb.z + fb.rz * off);
  sign.rotation.y = fb.heading + Math.PI;
  group.add(sign);
  const bb = cb.get(fb.x, fb.z, 'plain');
  for (const side of [-1, 1]) bb.box(fb.x + fb.rx * side * (hb + 1.2), fb.y + 3.9, fb.z + fb.rz * side * (hb + 1.2), 0.35, 7.8, 0.35, fb.heading, STEEL);
  ctx.quiet(() => {
    bb.box(fb.x + fb.rx * off + fb.tx * 0.06, fb.y + 6.4, fb.z + fb.rz * off + fb.tz * 0.06, 4.5, 2.3, 0.08, fb.heading, STEEL);
    bb.box(fb.x + fb.tx * 0.2, fb.y + 7.75, fb.z + fb.tz * 0.2, (hb + 1.4) * 2, 0.4, 0.4, fb.heading, STEEL);
  });
}

// ------------------------------------------------------------------ the monorail

/** A beam on pylons along the highway's far side, its train running up and down it. */
function monorail(ctx) {
  const { track, cb, group, marks } = ctx;
  const s0 = -40;
  const s1 = track.cpS[marks.loop0] - 50;
  const off = -(track.layout.halfWidth + 14); // (the left of the highway, heading east)
  const pts = [];
  for (let s = s0; s <= s1; s += 6) {
    const f = track.frameAt(track.wrapS ? track.wrapS(s) : (s + track.length) % track.length, {});
    pts.push({ x: f.x + f.rx * off, z: f.z + f.rz * off, y: 20, h: f.heading });
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const c = pts[i + 1];
    const len = Math.hypot(c.x - a.x, c.z - a.z);
    const bb = cb.get(a.x, a.z, 'plain');
    bb.box((a.x + c.x) / 2, a.y, (a.z + c.z) / 2, 1.6, 1.4, len + 0.05, Math.atan2(c.x - a.x, c.z - a.z), WHITE);
    cb.get(a.x, a.z, 'glow').box((a.x + c.x) / 2, a.y - 0.72, (a.z + c.z) / 2, 0.3, 0.06, len + 0.05, Math.atan2(c.x - a.x, c.z - a.z), CYAN);
    if (i % 5 === 0) {
      bb.box(a.x, a.y / 2 - 0.7, a.z, 1.4, a.y - 1.4, 1.4, a.h, PEARL);
      bb.box(a.x, a.y - 1.2, a.z, 3.4, 0.8, 1.6, a.h, WHITE);
    }
  }
  // the train: four cars, white with a cyan band of windows
  const train = new THREE.Group();
  const body = new THREE.MeshLambertMaterial({ color: 0xf2f4f8 });
  const win = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.4, 1.9), toneMapped: false });
  for (let k = 0; k < 4; k++) {
    const car = new THREE.Mesh(new THREE.CapsuleGeometry(1.5, 9, 4, 12), body);
    car.rotation.x = Math.PI / 2;
    car.position.z = -k * 12.6;
    car.castShadow = true;
    train.add(car);
    const band = new THREE.Mesh(new THREE.BoxGeometry(3.08, 0.6, 9), win);
    band.position.set(0, 0.35, -k * 12.6);
    train.add(band);
  }
  group.add(train);
  // (along the beam and back, 22 m/s)
  const total = pts.length * 6;
  let u = 0;
  let dir = 1;
  ctx.update.push((dt) => {
    u += dir * dt * 22;
    if (u > total - 60) dir = -1;
    if (u < 0) dir = 1;
    const i = Math.max(0, Math.min(pts.length - 2, Math.floor(u / 6)));
    const a = pts[i];
    const c = pts[i + 1];
    const t = u / 6 - i;
    train.position.set(a.x + (c.x - a.x) * t, a.y + 2.1, a.z + (c.z - a.z) * t);
    train.rotation.y = Math.atan2(c.x - a.x, c.z - a.z) + (dir < 0 ? Math.PI : 0);
  });
}

// ------------------------------------------------------------------ the towers

/** The city round the loop: white towers banded with glass and saucer towers, tallest furthest out. */
function towers(ctx) {
  const { track, cb, rnd, lite } = ctx;
  const step = lite ? 95 : 70;
  const hw = track.layout.halfWidth;
  for (let gx = -840; gx <= 840; gx += step) {
    for (let gz = -640; gz <= 860; gz += step) {
      const x = gx + (rnd() - 0.5) * step * 0.6;
      const z = gz + (rnd() - 0.5) * step * 0.6;
      const d = near(track, x, z);
      if (d < hw + 26) continue;
      // (clear of the car park, and of the loop's middle)
      if (Math.hypot(x - 200, z - 70) < 60) continue;
      const out = Math.hypot(x, z - 100);
      const r = rnd();
      if (out > 1000 && r < 0.5) continue;
      const tall = 50 + rnd() * 90 + Math.min(140, out * 0.16);
      if (r < 0.24) saucer(ctx, x, z, tall * 0.75);
      else if (r < 0.6) roundTower(ctx, x, z, tall);
      else slabTower(ctx, x, z, tall);
    }
  }
}

function slabTower(ctx, x, z, H) {
  const { cb, rnd } = ctx;
  const w = 14 + rnd() * 14;
  const d = 14 + rnd() * 14;
  const ry = rnd() * Math.PI;
  const col = TOWER[Math.floor(rnd() * TOWER.length)];
  const b = cb.get(x, z, 'facade');
  const g = cb.get(x, z, 'glow');
  const off = [Math.floor(rnd() * 4) / 4, 0];
  b.box(x, H / 2, z, w, H, d, ry, col, { tile: [24, 32], uvOff: off });
  // a setback crown and a mast
  const h2 = 8 + rnd() * 14;
  b.box(x, H + h2 / 2, z, w * 0.7, h2, d * 0.7, ry, col, { tile: [24, 32], uvOff: off });
  put(cb.get(x, z, 'plain'), UNIT.cyl, x, H + h2 + 8, z, 0.4, 16, 0.4, STEEL);
  // the seams at its corners, lit
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const px = (lx * w) / 2 + 0.05 * lx;
    const pz = (lz * d) / 2 + 0.05 * lz;
    g.box(x + px * c + pz * s, H / 2, z - px * s + pz * c, 0.22, H, 0.22, ry, CYAN);
  }
  // a band of light near the top
  g.box(x, H - 2, z, w + 0.3, 0.5, d + 0.3, ry, rnd() < 0.3 ? VIOLET : CYAN);
}

function roundTower(ctx, x, z, H) {
  const { cb, rnd } = ctx;
  const R = 7 + rnd() * 7;
  const col = TOWER[Math.floor(rnd() * TOWER.length)];
  const b = cb.get(x, z, 'facade');
  const g = cb.get(x, z, 'glow');
  // (the facade wrapped round it: as many 12 m columns as its round takes)
  put(b, UNIT.cyl, x, H / 2, z, R, H, R, col, rnd() * 6, 0, 0, [(2 * Math.PI * R) / 24, H / 32]);
  // rings of light up it, every 24 m or so
  for (let y = 18 + rnd() * 10; y < H - 6; y += 22 + rnd() * 6) put(g, UNIT.band, x, y, z, R + 0.1, 0.45, R + 0.1, CYAN);
  // its top: a spire, or a dome
  const p = cb.get(x, z, 'plain');
  if (rnd() < 0.6) put(p, UNIT.cone, x, H + R * 1.6, z, R * 0.7, R * 3.2, R * 0.7, WHITE);
  else put(p, UNIT.dome, x, H, z, R, R * 0.8, R, WHITE);
}

function saucer(ctx, x, z, H) {
  const { cb, rnd } = ctx;
  const R = 16 + rnd() * 14;
  const p = cb.get(x, z, 'plain');
  const g = cb.get(x, z, 'glow');
  put(p, UNIT.cyl, x, H / 2, z, 3.2, H, 3.2, WHITE);
  put(p, UNIT.disc, x, H, z, R, 3.6, R, WHITE);
  put(p, UNIT.disc, x, H - 2.4, z, R * 0.82, 1.4, R * 0.82, PEARL);
  put(p, UNIT.dome, x, H + 1.8, z, R * 0.45, R * 0.22, R * 0.45, PEARL);
  put(g, UNIT.band, x, H + 0.4, z, R + 0.06, 0.6, R + 0.06, CYAN);
  put(g, UNIT.band, x, H - 2.6, z, R * 0.82 + 0.04, 0.4, R * 0.82 + 0.04, ORANGE);
  // (a second, smaller disc lower down, on some)
  if (rnd() < 0.45) {
    const h2 = H * (0.5 + rnd() * 0.2);
    const r2 = R * 0.55;
    put(p, UNIT.disc, x, h2, z, r2, 2.4, r2, WHITE);
    put(g, UNIT.band, x, h2 + 0.3, z, r2 + 0.05, 0.45, r2 + 0.05, CYAN);
  }
}

// ------------------------------------------------------------------ the sky

/** A great ring hanging over the city, tilted, lit along its rim. */
function skyRing(ctx) {
  const { cb } = ctx;
  const x = -80;
  const z = 620;
  const g = cb.get(x, z, 'glow');
  const p = cb.get(x, z, 'plain');
  put(p, new THREE.TorusGeometry(1, 0.035, 8, 120), x, 230, z, 210, 210, 210, PEARL, 0.4, 1.25);
  put(g, new THREE.TorusGeometry(1, 0.006, 4, 160), x, 230, z, 214, 214, 214, CYAN, 0.4, 1.25);
}

/** Craft crossing the sky on long loops, a light at the tail. */
function craft(ctx) {
  const { group } = ctx;
  const hull = new THREE.MeshLambertMaterial({ color: 0xdfe5ee });
  const tail = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.5, 2.2), toneMapped: false });
  const list = [];
  for (let k = 0; k < (ctx.lite ? 3 : 6); k++) {
    const o = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.2, 5, 4, 10), hull);
    body.rotation.x = Math.PI / 2;
    o.add(body);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(9, 0.25, 2.2), hull);
    o.add(wing);
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), tail);
    light.position.z = -3.8;
    o.add(light);
    group.add(o);
    list.push({ o, cx: -300 + k * 130, cz: 80 + (k % 3) * 140, rx: 380 + k * 40, rz: 260 + k * 30, y: 70 + k * 18, w: (k % 2 ? 1 : -1) * (0.05 + k * 0.008), t: k * 1.7 });
  }
  ctx.update.push((dt) => {
    for (const c of list) {
      c.t += dt * c.w;
      const x = c.cx + Math.cos(c.t) * c.rx;
      const z = c.cz + Math.sin(c.t) * c.rz;
      const nx = -Math.sin(c.t) * c.rx * Math.sign(c.w);
      const nz = Math.cos(c.t) * c.rz * Math.sign(c.w);
      c.o.position.set(x, c.y, z);
      c.o.rotation.set(0, Math.atan2(nx, nz), -0.25 * Math.sign(c.w));
    }
  });
}

// ------------------------------------------------------------------ surfaces

/** The towers' skin: white floor bands, ribbon windows of blue glass between them (the dusk in it), a few lit. */
/**
 * The towers' skin (the user's reference, 12 Dec: "more detailed futuristic skyscrapers ...
 * better building textures"): eight floors of eight bays a tile (24 m by 32 m on a tower),
 * white panels with their joints, a band of dark glass each floor with the sky in its top, the
 * offices behind lit here and there, cool or warm, a light strip at each one's ceiling; and the
 * same lit windows alone in a second map, the material's glow (so they shine at dusk, and the
 * bloom takes them). Half the size on a phone.
 */
function facadeTexture(lite = false) {
  const N = lite ? 512 : 1024;
  const k = N / 1024;
  const mk = () => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = N;
    return [cv, cv.getContext('2d')];
  };
  const [cv, g] = mk();
  const [ce, e] = mk();
  const r = mulberry32(828);
  const rows = 8;
  const cols = 8;
  const rh = N / rows;
  const cw = N / cols;
  e.fillStyle = '#000';
  e.fillRect(0, 0, N, N);
  // the panels: white, each a shade off the next, their joints
  g.fillStyle = '#e9ecf2';
  g.fillRect(0, 0, N, N);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const v = 226 + Math.floor(r() * 16);
      g.fillStyle = `rgb(${v}, ${v + 2}, ${v + 7})`;
      g.fillRect(i * cw, j * rh, cw, rh);
    }
  }
  g.fillStyle = 'rgba(120, 130, 150, 0.55)';
  for (let i = 0; i <= cols; i++) g.fillRect(i * cw - k, 0, 2 * k, N);
  for (let j = 0; j <= rows; j++) g.fillRect(0, j * rh - k, N, 2 * k);
  for (let j = 0; j < rows; j++) {
    const y0 = j * rh + rh * 0.3;
    const hgt = rh * 0.56;
    // the glass: the sky in its top, dark below
    const grad = g.createLinearGradient(0, y0, 0, y0 + hgt);
    grad.addColorStop(0, '#7f92c4');
    grad.addColorStop(0.35, '#33426e');
    grad.addColorStop(1, '#141b33');
    g.fillStyle = grad;
    g.fillRect(0, y0, N, hgt);
    for (let i = 0; i < cols; i++) {
      const x0 = i * cw;
      const q = r();
      if (q < 0.52) {
        // dark: blinds half down on some
        if (q < 0.18) {
          g.fillStyle = 'rgba(90, 104, 140, 0.55)';
          g.fillRect(x0 + 4 * k, y0 + 3 * k, cw - 8 * k, hgt * (0.25 + r() * 0.4));
        }
        continue;
      }
      // lit: a cool office, a warm one now and then; the strip at its ceiling brighter
      const warm = q > 0.86;
      const col = warm ? [255, 196, 132] : q > 0.7 ? [205, 236, 255] : [150, 205, 255];
      const a = 0.55 + r() * 0.35;
      for (const [ctx, mul] of [[g, 1], [e, 1]]) {
        const gr = ctx.createLinearGradient(0, y0, 0, y0 + hgt);
        gr.addColorStop(0, `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${a * mul})`);
        gr.addColorStop(1, `rgba(${col[0] * 0.55}, ${col[1] * 0.55}, ${col[2] * 0.6}, ${a * 0.7 * mul})`);
        ctx.fillStyle = gr;
        ctx.fillRect(x0 + 4 * k, y0 + 3 * k, cw - 8 * k, hgt - 6 * k);
        ctx.fillStyle = `rgba(255, 255, 255, ${0.75 * a})`;
        ctx.fillRect(x0 + 6 * k, y0 + 5 * k, cw - 12 * k, 3 * k);
      }
      // someone's desk, a plant, a screen: dark shapes against the light
      g.fillStyle = 'rgba(20, 26, 44, 0.5)';
      e.fillStyle = 'rgba(0, 0, 0, 0.6)';
      for (let n = 0; n < 2; n++) {
        const w = (8 + r() * 22) * k;
        const h = (6 + r() * 16) * k;
        const x = x0 + 6 * k + r() * (cw - 12 * k - w);
        g.fillRect(x, y0 + hgt - 4 * k - h, w, h);
        e.fillRect(x, y0 + hgt - 4 * k - h, w, h);
      }
    }
    // mullions through the glass, the sill under it, a shadow line over it
    g.fillStyle = '#dfe4ec';
    e.fillStyle = '#000';
    for (let i = 0; i < cols * 2; i++) {
      g.fillRect(i * (cw / 2) - 1.5 * k, y0, 3 * k, hgt);
      e.fillRect(i * (cw / 2) - 1.5 * k, y0, 3 * k, hgt);
    }
    g.fillStyle = '#c3cbd8';
    g.fillRect(0, y0 + hgt, N, 4 * k);
    g.fillStyle = 'rgba(40, 50, 75, 0.35)';
    g.fillRect(0, y0 - 3 * k, N, 3 * k);
    // (streaks under the sills: the rain's)
    g.fillStyle = 'rgba(110, 118, 135, 0.12)';
    for (let i = 0; i < cols; i++) if (r() < 0.5) g.fillRect(i * cw + r() * cw, y0 + hgt + 4 * k, (2 + r() * 3) * k, rh * (0.1 + r() * 0.25));
  }
  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  return { map: tex(cv), glow: tex(ce) };
}

/** The city floor far below the highway: pale paving in big squares, seams of light between. */
export function skyGround(mats) {
  const N = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  const r = mulberry32(616);
  g.fillStyle = '#4b5266';
  g.fillRect(0, 0, N, N);
  // the slabs: each its own shade
  const n = 8;
  const w = N / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const v = 70 + Math.floor(r() * 18);
      g.fillStyle = `rgb(${v}, ${v + 6}, ${v + 22})`;
      g.fillRect(i * w + 2, j * w + 2, w - 4, w - 4);
    }
  }
  // the seams, a cyan line down some
  g.fillStyle = 'rgba(120, 220, 255, 0.55)';
  for (let i = 0; i < n; i += 4) {
    g.fillRect(i * w - 1, 0, 3, N);
    g.fillRect(0, i * w - 1, N, 3);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const like = mats.tex.ground;
  if (like?.repeat) tex.repeat.copy(like.repeat);
  tex.anisotropy = 8;
  const m = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, map: tex }), { paint: 0.4, grime: 0.15, road: true });
  m.polygonOffset = true;
  m.polygonOffsetFactor = 2;
  m.polygonOffsetUnits = 2;
  return m;
}
