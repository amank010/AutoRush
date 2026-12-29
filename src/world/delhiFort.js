import * as THREE from 'three';
import { canvasTexture, makeCanvas, mulberry32 } from './textures.js';
import { RAMP_SOFT, paintWorld, setWallDetail } from './materials.js';
import { uplit } from './gurugramNight.js';
import { local, markPoly } from './delhi.js';

/**
 * The Red Fort, and the walled city's Ajmeri Gate.
 *
 * The walls stand on their real line (OpenStreetMap's: layout.delhi.redFort.walls), with their courses,
 * their row of kanguras and the octagonal bastions under domed kiosks. Before each of its two gates the
 * barbican Aurangzeb had built, 10.5 m high, grass on its top, a big domed turret at either corner and
 * its own way in at the side: until 29 Dec 2026 the map's outline of it stood there as an office block.
 * Over the wall by the river the palaces' white marble, as it is seen from the Ring Road. After photographs
 * (Wikimedia Commons) of both gates; nothing of them is in here but their proportions.
 */
const C = (h) => new THREE.Color(h);
const RED = C('#ab7463'), PALE = C('#bf8d7b'), DEEP = C('#7a4d42'), SHADE = C('#4d302b'), VOID = C('#241a1c');
const LIME = C('#e2d8c8'), MARBLE = C('#e3dacb'), MARBLE_SHADE = C('#b3aaa0'), GOLD = C('#d9a93a'), TURF = C('#a8bd76');
const RUBBLE = C('#7d6358');
const TILE = [5, 3.6];
const COURSE = { tile: TILE }, UV = [1 / TILE[0], 1 / TILE[1]];

let ASHLAR = null;
/** Red sandstone in courses of 45 cm: blocks of uneven length, each its own shade, fine joints. In greys: the colour is the builder's. */
function ashlar() {
  if (ASHLAR) return ASHLAR;
  const S = 512, c = makeCanvas(S, S), g = c.getContext('2d'), r = mulberry32(1648), h = S / 8;
  for (let j = 0; j < 8; j++) {
    let x = -r() * 60;
    while (x < S) {
      const w = 62 + r() * 72, v = 206 + r() * 46;
      for (const o of [0, S]) {
        // (what runs off one edge comes in at the other)
        if (o && x + w <= S && x >= 0) continue;
        g.fillStyle = `rgb(${v},${v * (0.97 + 0.03 * r())},${v * 0.965})`;
        g.fillRect(x < 0 ? x + o : x - o, j * h, w, h);
        g.fillStyle = 'rgba(60,34,30,0.34)';
        g.fillRect((x < 0 ? x + o : x - o) + w - 2, j * h, 2, h);
      }
      x += w;
    }
    g.fillStyle = 'rgba(60,34,30,0.36)';
    g.fillRect(0, j * h, S, 2.2);
    g.fillStyle = 'rgba(255,244,230,0.2)';
    g.fillRect(0, j * h + 2.2, S, 1.6);
  }
  return (ASHLAR = canvasTexture(c, { repeat: true, aniso: 8 }));
}

/** The fort's stone: lit from its foot at night, as it really is. */
export function fortStone(world) {
  const m = uplit(paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, map: ashlar(), emissive: 0xffffff }), { paint: 0.3, grime: 0.6 }));
  if (world.hq) setWallDetail(m, world.hq.walls.concrete_wall_007, 0.45, { tile: 2.4 });
  m.userData.glowK = 0.42;
  (world.windowMats ||= []).push(m);
  return m;
}

// ---------------------------------------------------------------- shapes

const flat = (g) => {
  const f = g.toNonIndexed();
  f.computeVertexNormals();
  return f;
};
/** An eight-sided prism with a flat side to the front, r0 at its foot, r1 at its top (to the flats). */
const octa = (r0, r1, h) => {
  const k = 1 / Math.cos(Math.PI / 8), g = new THREE.CylinderGeometry(r1 * k, r0 * k, h, 8, 1, false);
  g.rotateY(Math.PI / 8);
  // (its courses run round at the wall's own size)
  const uv = g.attributes.uv, side = 2 * r0 * Math.tan(Math.PI / 8) * 8;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * side) / TILE[0], (uv.getY(i) * h) / TILE[1]);
  return flat(g);
};
/** A Mughal arch's outline, w wide, h high: straight sides, four-centred to its point. */
function arch(p, w, h) {
  const a = w / 2, sp = h - w * 0.62;
  p.moveTo(-a, 0);
  p.lineTo(-a, sp);
  p.quadraticCurveTo(-a, sp + w * 0.36, -a * 0.46, sp + w * 0.47);
  p.quadraticCurveTo(-a * 0.12, sp + w * 0.54, 0, h);
  p.quadraticCurveTo(a * 0.12, sp + w * 0.54, a * 0.46, sp + w * 0.47);
  p.quadraticCurveTo(a, sp + w * 0.36, a, sp);
  p.lineTo(a, 0);
  p.closePath();
  return p;
}
const archFace = (w, h) => new THREE.ShapeGeometry(arch(new THREE.Shape(), w, h), 5);
/** A wall W by H, D thick, with an arch through it (its front at z = 0, going back). */
function archWall(W, H, D, w, h) {
  const s = new THREE.Shape();
  s.moveTo(-W / 2, 0);
  s.lineTo(W / 2, 0);
  s.lineTo(W / 2, H);
  s.lineTo(-W / 2, H);
  s.closePath();
  // (the arch's foot a hair above the wall's: a hole may not touch the outline)
  const hole = arch(new THREE.Path(), w, h);
  for (const c of hole.curves) for (const k of ['v0', 'v1', 'v2']) if (c[k] && c[k].y < 0.02) c[k].y = 0.02;
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: D, bevelEnabled: false, curveSegments: 5 });
  g.translate(0, 0, -D);
  return g;
}
let KANGURA = null;
/** One merlon of the parapet: a slab coming to a rounded point (no back, no foot: nobody sees them). */
function kangura() {
  if (KANGURA) return KANGURA;
  const s = new THREE.Shape();
  s.moveTo(-0.74, 0);
  s.lineTo(0.74, 0);
  s.lineTo(0.74, 0.95);
  s.lineTo(0.4, 1.5);
  s.lineTo(0, 1.78);
  s.lineTo(-0.4, 1.5);
  s.lineTo(-0.74, 0.95);
  s.closePath();
  KANGURA = new THREE.ExtrudeGeometry(s, { depth: 0.55, bevelEnabled: false });
  KANGURA.translate(0, 0, -0.55);
  return KANGURA;
}
const STEP = 1.95; // m from one merlon to the next

/** A parapet from (x0, z0) to (x1, z1) at height y in L's frame, looking to the right of the way it runs. */
function parapet(L, x0, z0, x1, z1, y, col = RED) {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / STEP)), rot = Math.atan2(z0 - z1, x1 - x0);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    L.geo('fort', kangura(), x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t, col, rot, null, null, UV);
  }
}

const dome = (r, tall = 1) => {
  // (a low bulge over the drum, drawn up to its point)
  const P = [];
  for (let k = 0; k <= 8; k++) {
    const t = k / 8;
    P.push(new THREE.Vector2(Math.max(0.01, r * (t < 0.3 ? 1 + 0.07 * Math.sin((t / 0.3) * Math.PI) : Math.cos(((t - 0.3) / 0.7) * Math.PI * 0.5) ** 0.8)), t * r * 1.02 * tall));
  }
  return new THREE.LatheGeometry(P, 14);
};

/** An open eight-sided kiosk: its pillars, its wide eave, its dome with the lotus on top and the finial. r: to the pillars. */
function kiosk(L, x, y, z, r, { col = RED, top = PALE, shut = false, tall = 1 } = {}) {
  const h = r * (shut ? 0.42 : 1.05), k = 1 / Math.cos(Math.PI / 8);
  L.geo('fort', octa(r * 1.12, r * 1.12, 0.35), x, y + 0.175, z, PALE);
  if (shut) L.geo('fort', octa(r * 0.92, r * 0.92, h), x, y + 0.3 + h / 2, z, col);
  else for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2, w = Math.max(0.24, r * 0.13);
    L.box('fort', x + Math.sin(a) * r * k * 0.93, y + 0.35 + h / 2, z + Math.cos(a) * r * k * 0.93, w, h, w, col, { faces: '+x-x+z-z' });
  }
  const e = y + 0.35 + h;
  if (!shut) L.geo('fort', octa(r, r, r * 0.22), x, e - r * 0.1, z, col);
  L.geo('fort', octa(r * 1.5, r * 1.08, r * 0.16), x, e + r * 0.08, z, PALE); // the eave
  L.geo('fort', octa(r * 0.98, r * 0.94, r * 0.3), x, e + r * 0.3, z, col);
  L.geo('plain', dome(r * 0.94, tall), x, e + r * 0.45, z, top);
  const t = e + r * (0.45 + 0.94 * tall);
  L.geo('plain', new THREE.ConeGeometry(r * 0.3, r * 0.2, 8), x, t + r * 0.02, z, LIME);
  L.geo('plain', new THREE.CylinderGeometry(0.03, 0.09, r * 0.42, 5), x, t + r * 0.3, z, GOLD);
}

/** An eight-sided tower to height h with its merlons: arched panels in tiers on the sides that show, a kiosk or a heavy dome on it. */
function tower(L, x, z, r, h, { tiers = 2, from = 1.6, open = 0, shut = 0, batter = 1.06, col = RED, faces = [0, 1, 2, 6, 7], y0 = 0, k = 1 } = {}) {
  L.geo('fort', octa(r * batter, r, h - y0), x, y0 + (h - y0) / 2, z, col);
  const face = (i, d) => [x + Math.sin((i / 8) * Math.PI * 2) * d, z + Math.cos((i / 8) * Math.PI * 2) * d], side = 2 * r * Math.tan(Math.PI / 8);
  const T = (h - from - 1.2) / Math.max(1, tiers);
  for (const i of tiers ? faces : []) {
    for (let t = 0; t < tiers; t++) {
      const y = from + t * T, w = side * 0.74, H = T - 0.9, d = r * (batter + (1 - batter) * ((y + H / 2 - y0) / (h - y0))), rot = (i / 8) * Math.PI * 2;
      const [ax, az] = face(i, d + 0.12), [bx, bz] = face(i, d + 0.24);
      L.geo('fort', new THREE.PlaneGeometry(w, H), ax, y + H / 2, az, PALE, rot, null, null, [w / TILE[0], H / TILE[1]]);
      L.geo('fort', archFace(w * 0.74, H * 0.86), bx, y + H * 0.05, bz, DEEP, rot, null, null, UV);
    }
  }
  for (const y of [h - 0.75, from - 0.4]) if (y > y0 + 1) L.geo('fort', octa(r * 1.09, r * 1.09, 0.38), x, y, z, PALE); // string courses
  for (let i = 0; i < 8; i++) {
    const n = Math.max(1, Math.round(side / 1.75)), a = (i / 8) * Math.PI * 2;
    for (let q = 0; q < n; q++) {
      const u = ((q + 0.5) / n - 0.5) * side;
      L.geo('fort', kangura(), x + Math.sin(a) * r + Math.cos(a) * u, h, z + Math.cos(a) * r - Math.sin(a) * u, col, a, new THREE.Vector3(((side / n) * 0.8) / 1.48, 0.86 * k, 1), null, UV);
    }
  }
  if (open) kiosk(L, x, h, z, open, { tall: 1.05 });
  if (shut) kiosk(L, x, h, z, shut, { shut: true, tall: 1.12 });
}

// ---------------------------------------------------------------- the fort

const H = 17; // m: the wall

export function redFort(ctx, cfg) {
  const { world, cb } = ctx, P = cfg.walls.flatMap(ctx.toGame), n = P.length / 2;
  let area = 0;
  for (let k = 0; k < n; k++) area += P[k * 2] * P[((k + 1) % n) * 2 + 1] - P[((k + 1) % n) * 2] * P[k * 2 + 1];
  const out = area > 0 ? -1 : 1;
  const edge = (k) => {
    const ax = P[k * 2], az = P[k * 2 + 1], bx = P[((k + 1) % n) * 2], bz = P[((k + 1) % n) * 2 + 1], len = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / len, tz = (bz - az) / len;
    return { ax, az, bx, bz, len, tx, tz, nx: -tz * out, nz: tx * out, ry: Math.atan2(-tz * out, tx * out) };
  };
  const gates = [cfg.lahori && { at: cfg.lahori, name: 'Lahori Gate', way: -1 }, cfg.delhiGate && { at: cfg.delhiGate, name: 'Delhi Gate', way: 1 }].filter(Boolean);
  for (const g of gates) {
    const [x, z] = ctx.toGame(g.at);
    let best = 1e9;
    for (let k = 0; k < n; k++) {
      const e = edge(k), t = Math.max(0, Math.min(e.len, (x - e.ax) * e.tx + (z - e.az) * e.tz)), px = e.ax + e.tx * t, pz = e.az + e.tz * t, d = Math.hypot(x - px, z - pz);
      if (d < best) (best = d), Object.assign(g, { x: px, z: pz, ry: e.ry, nx: e.nx, nz: e.nz });
    }
  }
  const byGate = (x, z, r) => gates.some((g) => Math.hypot(x - g.x, z - g.z) < r);
  // ---- the walls: in stretches of up to 30 m, none where the race road is
  for (let k = 0; k < n; k++) {
    const e = edge(k), river = (cfg.river || []).includes(k), m = Math.max(1, Math.round(e.len / 6)), st = e.len / m;
    const on = Array.from({ length: m }, (_, i) => {
      const x = e.ax + e.tx * st * (i + 0.5), z = e.az + e.tz * st * (i + 0.5);
      return world.occ.get(x, z) !== 1 && world.occ.get(x + e.nx * 3, z + e.nz * 3) !== 1;
    });
    let since = 32;
    for (let i = 0; i < m; ) {
      if (!on[i]) {
        i++;
        continue;
      }
      let j = i;
      while (j < m && on[j] && j - i < 5) j++;
      const len = st * (j - i), c = st * (i + j) * 0.5, x = e.ax + e.tx * c, z = e.az + e.tz * c, L = local(cb, x, z, e.ry);
      L.box('fort', 0, H / 2, 0, len + 0.05, H, 4, RED, { ...COURSE, uvOff: [c / TILE[0], 0], faces: '+x-x+y+z-z' });
      L.box('fort', 0, 1.6, 2.3, len + 0.05, 3.2, 0.7, DEEP, { ...COURSE, faces: '+x-x+y+z' }); // its battered foot
      for (const [y, h, d] of [[6.2, 0.45, 0.34], [H - 3, 0.35, 0.3], [H - 2.1, 0.5, 0.46]]) L.box('fort', 0, y, 2 + d / 2, len + 0.05, h, d, PALE, { ...COURSE, faces: '+x-x+y-y+z' });
      if (river) L.box('fort', 0, H + 0.45, 1.6, len + 0.05, 0.9, 0.5, PALE, { ...COURSE, faces: '+x-x+y+z-z' });
      else parapet(L, -len / 2, 2, len / 2, 2, H);
      world.occ.markRect(x, z, len + 1, 7, e.ry, 3);
      since += len;
      if (since > 62 && !river && !byGate(x, z, 44)) {
        since = 0;
        tower(L, 0, 2.2, 5, H + 0.6, { tiers: 0, from: 6.6, open: 2.7, batter: 1.1 });
      }
      i = j;
    }
    // where the wall turns, a bigger one
    const f = edge((k + 1) % n), turn = Math.abs(Math.atan2(e.tx * f.tz - e.tz * f.tx, e.tx * f.tx + e.tz * f.tz));
    if (turn > 0.3 && world.occ.get(e.bx, e.bz) !== 1 && !byGate(e.bx, e.bz, 30)) tower(local(cb, e.bx, e.bz, e.ry), 0, 0, 6, H + 1.4, { tiers: 0, from: 6.6, shut: 4.2, batter: 1.1 });
  }
  // ---- the gates, their barbicans before them
  for (const g of gates) {
    const L = local(cb, g.x, g.z, g.ry);
    gate(L);
    barbican(L, g.way);
    const q = (u, v) => L.W(u, v);
    markPoly(world, [...q(-27, -8), ...q(27, -8), ...q(27, 40), ...q(-27, 40)], 3);
    world.landmarks.push({ name: g.name, x: g.x, z: g.z });
  }
  // inside the walls: lawns; over the one by the river, the palaces
  markPoly(world, Array.from(P), 2);
  for (const p of cfg.palaces || []) {
    const [x, z] = ctx.toGame(p.at), e = (cfg.river || []).map(edge).map((q) => ({ ...q, t: (x - q.ax) * q.tx + (z - q.az) * q.tz })).reduce((a, q) => (Math.abs(q.t - q.len / 2) - q.len / 2 < Math.abs(a.t - a.len / 2) - a.len / 2 ? q : a));
    const back = (p.d || 14) / 2 - 1.5 + (p.back || 0);
    palace(local(cb, e.ax + e.tx * e.t - e.nx * back, e.az + e.tz * e.t - e.nz * back, e.ry), p);
  }
  if (cfg.court) forecourt(ctx, gates[0], cfg.court);
}

/** One of the fort's two great gates: the tall arch, the half-octagon towers, the gallery under its seven white domes between two minarets. */
function gate(L) {
  const F = 4.6, TOP = 24.6; // (its front, before the wall's middle; the foot of its gallery)
  // the middle: a wall with the arch through it, the door back in the dark
  L.geo('fort', archWall(15, TOP, 2.4, 6.4, 12.2), 0, 0, F, RED, 0, null, null, UV);
  L.box('fort', 0, TOP / 2, F - 6.4, 15, TOP, 8, RED, COURSE);
  L.box('plain', 0, 6.2, F - 2.2, 7.4, 12.4, 0.2, SHADE);
  L.geo('plain', archFace(4.4, 8), 0, 0, F - 1.95, VOID);
  // the frame round it, cream lines of stone, a row of panels above
  for (const sx of [-1, 1]) {
    L.box('fort', sx * 4.25, 7.2, F + 0.12, 0.42, 14.4, 0.24, PALE, COURSE);
    for (let k = 0; k < 3; k++) L.geo('fort', archFace(1.9, 3.2), sx * 5.9, 1.4 + k * 4.3, F + 0.14, DEEP, 0, null, null, UV);
  }
  L.box('fort', 0, 14.45, F + 0.16, 15, 0.5, 0.32, PALE, COURSE);
  for (let k = -2; k <= 2; k++) for (const y of [15.6, 19.7]) L.geo('fort', archFace(1.8, 3), k * 2.7, y, F + 0.14, DEEP, 0, null, null, UV);
  L.box('fort', 0, 19.15, F + 0.16, 15, 0.4, 0.32, PALE, COURSE);
  L.box('fort', 0, TOP - 0.9, F + 0.2, 15, 0.55, 0.4, PALE, COURSE);
  // the towers
  for (const sx of [-1, 1]) tower(L, sx * 11.6, F - 3.4, 5, 24, { tiers: 3, from: 1.8, open: 3.1, batter: 1.05, faces: sx < 0 ? [0, 1, 7, 6] : [0, 1, 7, 2] });
  // the gallery and its seven domes
  const y = TOP;
  L.box('fort', 0, y + 0.25, F - 1.8, 13.4, 0.5, 3.6, PALE, COURSE);
  for (let k = 0; k < 8; k++) L.box('fort', -6.1 + (k * 12.2) / 7, y + 1.75, F - 0.6, 0.34, 2.6, 0.34, RED, { faces: '+x-x+z-z' });
  L.box('plain', 0, y + 1.75, F - 3, 12.6, 2.6, 0.3, SHADE);
  L.box('fort', 0, y + 3.2, F - 1.8, 13.2, 0.6, 3.2, RED, COURSE);
  L.box('fort', 0, y + 3.6, F - 1.6, 14, 0.2, 4.2, PALE, COURSE);
  for (let k = -3; k <= 3; k++) {
    L.geo('plain', dome(0.82, 1.15), k * 1.75, y + 3.7, F - 1.2, MARBLE);
    L.geo('plain', new THREE.CylinderGeometry(0.02, 0.05, 0.5, 4), k * 1.75, y + 4.85, F - 1.2, GOLD);
  }
  for (const sx of [-1, 1]) {
    L.geo('fort', octa(0.66, 0.54, 9.4), sx * 7.2, y + 4.2, F - 0.5, RED);
    for (const h of [1.6, 5.2]) L.geo('fort', octa(0.82, 0.82, 0.28), sx * 7.2, y + h, F - 0.5, PALE);
    kiosk(L, sx * 7.2, y + 8.9, F - 0.5, 0.78);
  }
  // the tricolour over it
  L.box('plain', 0, y + 7.6, F - 2.4, 0.2, 11, 0.2, C('#d8d8d8'), { faces: '+x-x+z-z' });
  L.flag(0, y + 13, F - 2.4, 5.4, 3.6);
}

/** The outwork before a gate: a wall round three sides, grass on its top, domed turrets at its corners, its way in at one side (way: which). */
function barbican(L, way) {
  const S = 23.5, D = 35, T = 11, Hb = 10.5;
  const block = (x, z, w, d) => {
    L.box('fort', x, Hb / 2, z, w, Hb, d, RED, { ...COURSE, faces: '+x-x+z-z' });
    L.box('grass', x, Hb / 2 + 0.1, z, w - 0.6, Hb, d - 0.6, TURF, { faces: '+y' });
  };
  block(0, D - T / 2, S * 2, T);
  for (const sx of [-1, 1]) block(sx * (S - T / 2), (D - T + 4) / 2, T, D - T - 4 + 0.02);
  // a low green mound behind the parapet
  L.geo('grass', new THREE.SphereGeometry(1, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0, Hb, D - T / 2 - 0.6, TURF, 0, new THREE.Vector3(9.5, 1.9, 4));
  const band = (y, h, d, col) => {
    L.box('fort', 0, y, D + d / 2, S * 2 + d * 2, h, d, col, { ...COURSE, faces: '+x-x+y-y+z' });
    for (const sx of [-1, 1]) L.box('fort', sx * (S + d / 2), y, (D + 4) / 2, d, h, D - 4, col, { ...COURSE, faces: sx < 0 ? '-x+y-y' : '+x+y-y' });
  };
  band(1.1, 2.2, 0.45, DEEP);
  band(4.7, 0.4, 0.3, PALE);
  band(Hb - 1.5, 0.35, 0.28, PALE);
  band(Hb - 0.55, 0.5, 0.42, PALE);
  parapet(L, -S, D, S, D, Hb);
  parapet(L, -S, 4, -S, D, Hb);
  parapet(L, S, D, S, 4, Hb);
  for (const sx of [-1, 1]) tower(L, sx * (S - 0.8), D - 0.8, 4.3, 11.6, { tiers: 1, from: 5.2, shut: 3.4, batter: 1.08, faces: [0, 1, 7, sx < 0 ? 6 : 2] });
  // the way in, through the side: its gatehouse a little higher, two small kiosks on it
  const G = (u, v) => [way * (S + v), 14 - way * u]; // (u along its front, v out of it)
  const rot = (way * Math.PI) / 2, W = 11, h = 14.4;
  const at = (geom, u, y, v, col, uv = UV) => {
    const [x, z] = G(u, v);
    L.geo(uv ? 'fort' : 'plain', geom, x, y, z, col, rot, null, null, uv);
  };
  at(archWall(W, h, 1.6, 4.8, 9), 0, 0, 1.5, RED);
  L.box('fort', G(0, -4.6)[0], h / 2, G(0, -4.6)[1], 9, h, W, RED, COURSE);
  at(new THREE.PlaneGeometry(5.4, 9.4), 0, 4.7, 0.1, SHADE, null);
  at(archFace(3.2, 6), 0, 0, 0.24, VOID, null);
  for (const u of [-1, 1]) {
    at(archFace(1.7, 3.4), u * 4, 1.6, 1.64, DEEP);
    at(archFace(1.7, 3.4), u * 4, 6.4, 1.64, DEEP);
    kiosk(L, G(u * 4.3, 0)[0], h, G(u * 4.3, 0)[1], 1);
  }
  const [a, b] = [G(-W / 2, 1.5), G(W / 2, 1.5)];
  parapet(L, a[0], a[1], b[0], b[1], h);
}

/** A palace over the river wall (its frame looks at the river): marble, a row of cusped arches, its eave; what stands on its roof. */
function palace(L, { w, d = 14, h = 7, bays = 5, roof = null, burj = false }) {
  const y = H - 0.6, F = d / 2;
  L.box('stucco', 0, y + h / 2, 0, w, h, d, MARBLE, { tile: [4, 4], faces: '+x-x+y+z-z' });
  const p = w / bays;
  for (let k = 0; k < bays; k++) {
    const u = (k + 0.5) * p - w / 2;
    L.geo('stucco', archFace(p * 0.72, h * 0.74), u, y + 0.5, F + 0.12, MARBLE_SHADE);
    L.geo('plain', archFace(p * 0.5, h * 0.6), u, y + 0.5, F + 0.24, k % 2 && !burj ? C('#8a8078') : C('#4b4245'));
  }
  L.box('stucco', 0, y + h - 0.9, 0, w + 1.8, 0.22, d + 1.8, MARBLE, { faces: '+x-x+y-y+z-z' }); // the eave
  L.box('stucco', 0, y + h + 0.3, 0, w, 0.6, d, MARBLE, { faces: '+x-x+z-z+y' });
  const t = y + h + 0.6, white = { col: MARBLE, top: MARBLE };
  if (roof === 'kiosks') for (const sx of [-1, 1]) for (const sz of [-1, 1]) kiosk(L, sx * (w / 2 - 1.4), t, sz * (d / 2 - 1.4), 1.25, white);
  if (roof === 'domes') for (const [u, r] of [[0, 2.5], [-w * 0.32, 1.9], [w * 0.32, 1.9]]) {
    L.geo('stucco', new THREE.CylinderGeometry(r * 0.92, r * 0.92, 1, 14), u, t + 0.5, 0, MARBLE);
    L.geo('stucco', dome(r, 1.5), u, t + 1, 0, MARBLE);
    L.geo('plain', new THREE.CylinderGeometry(0.03, 0.12, 1.5, 5), u, t + 1 + r * 1.5 + 0.6, 0, GOLD);
  }
  if (roof === 'low') for (const u of [-0.25, 0.25]) L.geo('stucco', dome(2.4, 0.55), u * w, t, 0, MARBLE);
  if (burj) {
    // the Muthamman Burj: the emperor's eight-sided tower, standing out of the wall over the river's old bed
    L.geo('fort', octa(5, 4.6, H), 0, H / 2, F + 1.6, RED);
    L.geo('fort', octa(5, 5, 0.5), 0, H - 0.4, F + 1.6, PALE);
    L.geo('stucco', octa(4.2, 4.2, h), 0, y + h / 2, F + 1.6, MARBLE);
    for (const i of [6, 7, 0, 1, 2]) {
      const a = (i / 8) * Math.PI * 2;
      L.geo('plain', archFace(2, h * 0.62), Math.sin(a) * 4.34, y + 0.8, F + 1.6 + Math.cos(a) * 4.34, C('#6a6062'), a);
    }
    L.geo('stucco', octa(5.4, 4.6, 0.4), 0, y + h - 0.5, F + 1.6, MARBLE);
    L.geo('stucco', dome(4, 0.95), 0, y + h - 0.3, F + 1.6, MARBLE);
    L.geo('plain', new THREE.CylinderGeometry(0.04, 0.16, 1.8, 5), 0, y + h + 4.2, F + 1.6, GOLD);
  }
}

/** From the road at Chandni Chowk's end straight up to the Lahori Gate: open ground, paved, its visitors. */
function forecourt(ctx, g, { half = 14 }) {
  const { world, track, crowd, rnd } = ctx, i = track._globalNearest(g.x + g.nx * 40, g.z + g.nz * 40);
  const side = (g.x - track.x[i]) * -track.tz[i] + (g.z - track.z[i]) * track.tx[i] > 0 ? 1 : -1;
  const far = Math.hypot(g.x + g.nx * 35 - track.x[i], g.z + g.nz * 35 - track.z[i]);
  world.courts = [{ i, side, half, far: far - 0.6 }];
  const at = (u, d) => [track.x[i] + track.tx[i] * u - track.tz[i] * side * d, track.z[i] + track.tz[i] * u + track.tx[i] * side * d];
  const mid = at(0, far / 2 + 8), wide = half * 2 + 8;
  world.occ.markRect(mid[0], mid[1], wide, far - 20, Math.atan2(g.nx, g.nz), 3);
  // (nothing on the footpath before it either: no tree, no pole with its wires in the middle of the view)
  const near = at(0, 13), ry = Math.atan2(track.tz[i] * side, -track.tx[i] * side) + Math.PI / 2;
  world.occ.markRect(near[0], near[1], half * 2, 9, ry, 2);
  world.clear.markRect(near[0], near[1], half * 2, 9, ry, 0, 9);
  // its visitors: on their way to the gate or back, or a few together for a picture (none on the footpath:
  // the street's own people walk there)
  const deep = far - 25, put = (u, d, ry, opts) => crowd.crowd.add(at(u, d)[0], 0.2, at(u, d)[1], ry, 0.94 + rnd() * 0.1, opts);
  const to = Math.atan2(-g.nx, -g.nz); // (the way that looks at the gate)
  for (let k = 0; k < 18; k++) {
    const l = Math.min(deep, 16 + rnd() * 14), d = 21 + rnd() * (deep - l), back = k % 2;
    put((((k + 0.5) / 18) * 2 - 1) * (half - 1.5), back ? d + l : d, back ? to + Math.PI : to, { clip: rnd() < 0.4 ? 'stroll' : 'walk', walk: l, speed: 0.88 + rnd() * 0.2 });
  }
  for (let k = 0; k < 9; k++) {
    // (one holds the phone up, the others stand before the gate, looking back at it)
    const u = ((k % 3) - 1) * half * 0.6 + (rnd() - 0.5) * 4, d = 24 + (Math.floor(k / 3) + rnd() * 0.7) * (deep / 3.2);
    put(u, d, to, { clip: 'phone' });
    for (let q = 0; q < 1 + (k % 3); q++) put(u + (q - (k % 3) / 2) * 0.85, d + 2.4, to + Math.PI + (rnd() - 0.5) * 0.3, { clip: ['idle', 'folded', 'talk'][(k + q) % 3], female: (k + q) % 2 === 0 });
  }
}

// ---------------------------------------------------------------- the Ajmeri Gate

/** One of Shahjahanabad's own gates (1644), alone in its railed garden: dark rubble with bands of red stone, one arch, two tapering towers. */
export function ajmeriGate(ctx, cfg) {
  const { world, cb, track } = ctx, [x, z] = ctx.toGame(cfg.at), i = track._globalNearest(x, z);
  let ry = (cfg.deg * Math.PI) / 180;
  if (Math.sin(ry) * (track.x[i] - x) + Math.cos(ry) * (track.z[i] - z) < 0) ry += Math.PI;
  const L = local(cb, x, z, ry), h = 10.6, R = C('#a3695a');
  for (const f of [1, -1]) L.geo('fort', archWall(11, h, 2, 4.6, 7.4), 0, 0, f * 4, RUBBLE, f < 0 ? Math.PI : 0, null, null, UV);
  for (const sx of [-1, 1]) L.box('fort', sx * 4.2, h / 2, 0, 2.6, h, 4.02, RUBBLE, COURSE);
  L.box('fort', 0, h - 1, 0, 11, 2, 4.02, RUBBLE, COURSE);
  for (const f of [1, -1]) {
    L.box('fort', 0, h - 0.7, f * 4.12, 11, 0.4, 0.24, R, COURSE);
    for (const sx of [-1, 1]) L.box('fort', sx * 2.75, 4.3, f * 4.12, 0.36, 8.6, 0.24, R, COURSE);
    L.box('fort', 0, 8.7, f * 4.12, 5.86, 0.36, 0.24, R, COURSE);
    parapet(L, f * -5.5, f * 4, f * 5.5, f * 4, h, R);
  }
  for (const sx of [-1, 1]) {
    tower(L, sx * 6.6, 3, 2.7, 12.4, { tiers: 0, from: 5, batter: 1.24, col: RUBBLE, k: 0.95 });
    for (const y of [3.4, 8.6]) L.box('plain', sx * 6.6, y, 3 + 2.7 * 1.2, 0.5, 0.9, 0.3, VOID);
  }
  // its paved garden, a kerb round it, the two old peepals before it
  L.box('paver', 0, 0.08, 3, 26, 0.16, 24, C('#d8cbb8'), { faces: '+y+x-x+z-z' });
  for (const [u, v, w, d] of [[0, 15, 26, 0.4], [0, -9, 26, 0.4], [-13, 3, 0.4, 24], [13, 3, 0.4, 24]]) L.box('fort', u, 0.35, v, w, 0.7, d, R, COURSE);
  for (const [u, v] of [[-6.5, 9.5], [7.5, 9]]) {
    L.geo('fort', new THREE.CylinderGeometry(2.4, 2.5, 0.8, 14), u, 0.4, v, C('#c9a58c'));
    const [px, pz] = L.W(u, v);
    (world.treeRequests ||= []).push({ x: px, z: pz, type: 'peepal', s: 1.1, lawn: true, sure: true });
  }
  world.occ.markRect(...L.W(0, 3), 27, 25, ry, 3);
  world.landmarks.push({ name: 'Ajmeri Gate', x, z });
}
