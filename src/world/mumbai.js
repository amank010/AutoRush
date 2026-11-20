import * as THREE from 'three';
import { ChunkedBuilder, GeoBuilder } from '../core/GeoBuilder.js';
import { FACADE_TILE, ROAD_TEX_LENGTH, mulberry32, waveNormals, cityGroundTexture } from './textures.js';
import { WORLD_FX, paintWorld, RAMP_SOFT } from './materials.js';
import { addSignQuad } from './signs.js';
import { CROSS } from '../track/roadMesh.js';
import { TrackGrid } from './streets.js';
import { Crowd } from '../people/Crowd.js';
import { MARINE_SPINE } from '../track/layouts/marine.js';

/**
 * South Mumbai at 1:1 (layout.mumbai: the track marine), from the real map
 * (OpenStreetMap) and four drives through it:
 *
 *  - the sea: Back Bay and the Arabian Sea to the horizon, cut out of the
 *    land along the map's coastline (landFor builds the land; World uses it
 *    instead of its flat ground), with waves, the sky and the sunset in it;
 *  - Marine Drive (seaFront: the lap's stretch of it, and on past both its
 *    ends, laid here, driveBeyond): across the northbound carriageway from
 *    the lap, the wide promenade out to the low sea wall people sit on, the
 *    wall's face down to the water and the concrete tetrapods heaped at its
 *    foot, surf round them, steel hoops along the kerb, people out on it;
 *  - the median between the two carriageways: kerbs painted black and white,
 *    grass, the cream fence of bent blades from Dinshaw Wachha Road to G
 *    Road, shrubs past it (the lamps: props.js);
 *  - inland: the compound walls and gates along the footpath, and every
 *    building from its real outline: the Art Deco row (balconies wrapping
 *    the corners, a fin rising over the roof, the names on the fronts), the
 *    hotels and the office towers of Nariman Point, the Air India Building,
 *    all at their real heights where known.
 *
 * Everything put down is marked in the occupancy grid (the sea and the
 * promenade too): the city fill, the trees and the props keep out.
 */
export function buildMumbai(world) {
  const { track } = world;
  const geo = track.geo;
  if (!geo) return null;
  const cb = new ChunkedBuilder(400);
  const rnd = mulberry32(1920); // (the year the Back Bay reclamation began)
  world.trackGrid ||= new TrackGrid(track);
  const group = new THREE.Group();
  group.name = 'mumbai';
  const wall = seaWall(track);
  // (Marine Drive along the lap and off it: props.js puts up its median's lamps)
  world.seaFront = seaFront(track);
  world.seaFront.poles = medianPoles(world.seaFront.F, world);
  const ctx = { world, track, geo, cb, rnd, group, lite: world.lite, atlas: world.atlas, sea: wall.sea, wall };
  world.animated.push({ update: (dt, t, camera) => ctx.update?.forEach((f) => f(dt, t, camera)) });
  ctx.update = [];

  ctx.extNear = extLookup(wall.F);
  {
    const o = track.layout.geo.origin;
    const boxes = (track.layout.mumbai?.gothic || []).map(([x0, z0, x1, z1]) => [x0 - o[0], z0 - o[1], x1 - o[0], z1 - o[1]]);
    ctx.gothicAt = (x, z) => boxes.some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
  }
  markSea(ctx);
  buildWater(ctx);
  driveBeyond(ctx);
  seaFace(ctx);
  coastFaces(ctx);
  median(ctx);
  frontage(ctx);
  realBuildings(ctx);
  venues(ctx);
  ovalCricket(ctx);
  busShelters(ctx);
  promenadePeople(ctx);
  streetSigns(ctx);

  cb.build(
    group,
    {
      plain: world.mats.plain,
      road: world.mats.road,
      roadOld: world.mats.roadOld,
      curb: world.mats.curb,
      stucco: world.mats.stucco,
      deco: world.mats.deco,
      gothic: world.mats.gothic,
      concrete: world.mats.concrete,
      glass: world.mats.glass,
      heroGlass: world.mats.heroGlass,
      paver: world.mats.paver,
      grass: world.mats.grass,
      emissive: world.mats.emissiveVC,
      signBoard: world.signMats.board,
      signToon: world.signMats.toon,
      signCut: world.signMats.cut,
    },
    new Set(['plain', 'stucco', 'deco', 'gothic', 'concrete', 'glass', 'heroGlass'])
  );
  ctx.crowd?.build(world, group);
  return group;
}

// ------------------------------------------------------------------ numbers

const WATER_Y = -2.6; // m: the sea, below the road (high tide is about 2 m under the promenade)
const PROM_Y = CROSS.CURB_H; // the promenade: the footpath's level
const WALL_T = 0.8; // the sea wall: thick on top (people sit on it)
const WALL_H = 0.78; // above the promenade
const FOOT = PROM_Y;

const C = (h) => new THREE.Color(h);
const WALL = C('#d7d2c6'); // weathered concrete
const WALL_TOP = C('#e2ddd1');
const WALL_FACE = C('#8d877c'); // the sea side, wet and stained
const ROCK = C('#5e5a52');
const STEEL = C('#c9ccd0');
const FENCE = C('#e4d8b8'); // the median fence's cream
const FENCE_BASE = C('#cfc6b2');
const GATE = C('#2e3236');
const COMPOUND = C('#e9e2d2');
const COMPOUND_TOP = C('#d3cab6');
const GLASS_DARK = C('#3a4651');

// ------------------------------------------------------------ the sea front

const FRONT_STEP = 2; // m between the sea front's frames
const FRONT_NORTH = 560; // m of Marine Drive laid on past G Road (towards Chowpatty)

/**
 * Marine Drive's sea-side carriageway, a frame every 2 m, north from the tip
 * of Nariman Point (MARINE_SPINE offset half a median's width and a
 * carriageway's to the sea) to G Road, and on from there by the map's line
 * towards Chowpatty. The lap's own northbound leg is this line; the rest is
 * laid here (driveBeyond; its lamps in props.js). The frames run north, the
 * sea on their left, the median and the other carriageway on their right:
 *   F: [{ x, z, tx, tz, rx, rz, heading, u (m along the spine; past G Road, more), s (the lap's, -1 off it), ext }]
 *   ext: the frames off the lap (the same objects)
 * Cached on the track.
 */
export function seaFront(track) {
  if (track._seaFront) return track._seaFront;
  const out = (track._seaFront = { F: [], ext: [] });
  if (!track.layout.mumbai?.marine) return out;
  const S = MARINE_SPINE;
  const half = S.sep / 2;
  const pts = [];
  for (let u = 0; u <= S.length + 1e-6; u += FRONT_STEP) {
    const a = S.at(Math.min(u, S.length));
    pts.push({ x: a.x - a.rx * half, z: a.z - a.rz * half, u });
  }
  // past G Road: the map's northbound carriageway (its ways named Marine Drive, chained), eased off the spine's line
  const last = pts[pts.length - 1];
  const end = S.at(S.length);
  const ways = [];
  for (const r of track.geo?.roads || []) {
    if (r.name !== 'Marine Drive' || r.pts.length < 4) continue;
    const P = r.pts;
    const m = P.length / 2;
    const dx = P[(m - 1) * 2] - P[0];
    const dz = P[(m - 1) * 2 + 1] - P[1];
    if ((dx * end.tx + dz * end.tz) / (Math.hypot(dx, dz) + 1e-9) < 0.3) continue; // (northbound)
    const w = [];
    for (let k = 0; k < m; k++) w.push([P[k * 2], P[k * 2 + 1]]);
    ways.push(w);
  }
  const key = ([x, z]) => Math.round(x * 2) + ',' + Math.round(z * 2);
  const byStart = new Map(ways.map((w) => [key(w[0]), w]));
  // the way the line runs on along (its nearest point to the spine's end, ahead of it)
  let seed = null;
  let bd = 40 * 40;
  for (const w of ways) {
    for (const [x, z] of w) {
      const d = (x - last.x) ** 2 + (z - last.z) ** 2;
      if (d < bd && (x - last.x) * end.tx + (z - last.z) * end.tz > -30) [bd, seed] = [d, w];
    }
  }
  if (seed) {
    let chain = [...seed];
    const used = new Set([seed]);
    for (let w = byStart.get(key(chain[chain.length - 1])); w && !used.has(w); w = byStart.get(key(chain[chain.length - 1]))) {
      used.add(w);
      chain = [...chain, ...w.slice(1)];
    }
    const R = [];
    for (let k = 0; k + 1 < chain.length; k++) {
      const [ax, az] = chain[k];
      const [bx, bz] = chain[k + 1];
      const m = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / FRONT_STEP));
      for (let q = 0; q < m; q++) R.push([ax + ((bx - ax) * q) / m, az + ((bz - az) * q) / m]);
    }
    R.push(chain[chain.length - 1]);
    // smoothed, and from the point level with the spine's end on
    const Sm = R.map((_, k) => {
      const w = Math.min(10, k, R.length - 1 - k);
      let x = 0;
      let z = 0;
      for (let q = -w; q <= w; q++) {
        x += R[k + q][0];
        z += R[k + q][1];
      }
      return [x / (2 * w + 1), z / (2 * w + 1)];
    });
    let k0 = 0;
    while (k0 < Sm.length && (Sm[k0][0] - last.x) * end.tx + (Sm[k0][1] - last.z) * end.tz < FRONT_STEP) k0++;
    const JOIN = 80;
    for (let k = k0, u = FRONT_STEP; k < Sm.length && u <= FRONT_NORTH; k++, u += FRONT_STEP) {
      // (eased from the spine's line, carried straight on, onto the map's)
      const t = Math.min(1, u / JOIN);
      const w = t * t * (3 - 2 * t);
      const lx = last.x + end.tx * u;
      const lz = last.z + end.tz * u;
      pts.push({ x: lx + (Sm[k][0] - lx) * w, z: lz + (Sm[k][1] - lz) * w, u: S.length + u });
    }
  }
  // directions, and which of them the lap runs along (its northbound leg)
  const pj = { index: 0, s: 0, d: 0, y: 0 };
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k];
    const a = pts[Math.max(0, k - 1)];
    const b = pts[Math.min(pts.length - 1, k + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const tx = (b.x - a.x) / l;
    const tz = (b.z - a.z) / l;
    track.project(p.x, p.z, -1, pj);
    const i = pj.index;
    const on = Math.abs(pj.d) < 1.5 && track.tx[i] * tx + track.tz[i] * tz > 0.95;
    const f = { x: p.x, z: p.z, tx, tz, rx: -tz, rz: tx, heading: Math.atan2(tx, tz), u: p.u, s: on ? pj.s : -1, ext: !on };
    out.F.push(f);
    if (!on) out.ext.push(f);
  }
  return out;
}

// ------------------------------------------------------------------ the sea

/** The sea rings as [x, z] lists, with a point-in-sea test and a grid of their edges. */
function seaShape(geo) {
  const rings = (geo.sea || []).map((f) => {
    const P = [];
    for (let k = 0; k < f.length; k += 2) P.push([f[k], f[k + 1]]);
    let a = 0;
    for (let i = 0; i < P.length; i++) {
      const j = (i + 1) % P.length;
      a += P[i][0] * P[j][1] - P[j][0] * P[i][1];
    }
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of P) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    return { P, ccw: a > 0, box: [x0, z0, x1, z1] };
  });
  const inside = (x, z) => {
    for (const r of rings) {
      const [x0, z0, x1, z1] = r.box;
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      let c = false;
      const P = r.P;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
        if (P[i][1] > z !== P[j][1] > z && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c;
      }
      if (c) return true;
    }
    return false;
  };
  // every coastline edge: [ax, az, bx, bz, seaNx, seaNz] (the unit normal pointing into the water)
  const edges = [];
  for (const r of rings) {
    const P = r.P;
    for (let i = 0; i < P.length; i++) {
      const [ax, az] = P[i];
      const [bx, bz] = P[(i + 1) % P.length];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 1e-6) continue;
      // (the ring is the water: its inside is on the edge's left when it winds anticlockwise on the (x, z) plot)
      const s = r.ccw ? 1 : -1;
      edges.push([ax, az, bx, bz, (-(bz - az) / L) * s, ((bx - ax) / L) * s]);
    }
  }
  return { rings, inside, edges };
}

/**
 * Where the sea wall runs along the sea front (seaFront): for every frame,
 * how far out from its carriageway's middle (towards the sea, past its
 * footpath) the wall's outer face is (NaN: no sea there). Marine Drive's
 * promenade is about ten metres wide all the way (the drives), whatever the
 * map's coastline says (in the north it is drawn out at the old low-water
 * line, 40 m off): the wall stands there and the sea comes up to it. Down
 * Nariman Point it follows the map's coast. Cached on the track: the land,
 * the occupancy grid and the sea face share it.
 *   { sea, F, D, runs: [[k0, n]], wallEdges, beyond(x, z), inside(x, z) }
 */
export function seaWall(track) {
  if (track._seaWall) return track._seaWall;
  const sea = seaShape(track.geo);
  const { F } = seaFront(track);
  const n = F.length;
  const CELL = 40;
  const egrid = new Map();
  sea.edges.forEach((e, k) => {
    const x0 = Math.floor(Math.min(e[0], e[2]) / CELL);
    const x1 = Math.floor(Math.max(e[0], e[2]) / CELL);
    const z0 = Math.floor(Math.min(e[1], e[3]) / CELL);
    const z1 = Math.floor(Math.max(e[1], e[3]) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const key = i + ',' + j;
      if (!egrid.has(key)) egrid.set(key, []);
      egrid.get(key).push(k);
    }
  });
  const ray = (px, pz, dx, dz, maxT) => {
    let best = Infinity;
    const seen = new Set();
    for (let t = 0; t < maxT + CELL; t += CELL / 2) {
      const key = Math.floor((px + dx * t) / CELL) + ',' + Math.floor((pz + dz * t) / CELL);
      for (const k of egrid.get(key) || []) {
        if (seen.has(k)) continue;
        seen.add(k);
        const [ax, az, bx, bz] = sea.edges[k];
        const ex = bx - ax;
        const ez = bz - az;
        const den = dx * ez - dz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const tt = ((ax - px) * ez - (az - pz) * ex) / den;
        const v = ((ax - px) * dz - (az - pz) * dx) / den;
        if (tt > 0 && v >= 0 && v <= 1) best = Math.min(best, tt);
      }
      if (best < t) break;
    }
    return best;
  };
  const MIN = CROSS.walkEnd + 5.7; // (the promenade at its narrowest)
  const DRIVE = CROSS.walkEnd + 7.1; // Marine Drive: ten metres of promenade from the kerb, then the wall
  const REACH = 160;
  // (down Nariman Point, past the Air India Building, the wall follows the map's coast)
  const nariman = MARINE_SPINE.at_.airIndia;
  const raw = new Float32Array(n).fill(NaN);
  for (let k = 0; k < n; k++) {
    const f = F[k];
    const t = ray(f.x, f.z, -f.rx, -f.rz, REACH);
    if (t >= REACH) continue;
    raw[k] = f.u < nariman ? Math.min(Math.max(t, MIN), 60) : Math.min(Math.max(t, MIN), DRIVE);
  }
  // smoothed (the map's coast is drawn in short straight pieces)
  const D = new Float32Array(n).fill(NaN);
  for (let k = 0; k < n; k++) {
    if (Number.isNaN(raw[k])) continue;
    let acc = 0;
    let c = 0;
    for (let q = Math.max(0, k - 12); q <= Math.min(n - 1, k + 12); q++) {
      if (!Number.isNaN(raw[q])) {
        acc += raw[q];
        c++;
      }
    }
    D[k] = acc / c;
  }
  const runs = [];
  for (let k = 0; k < n; k++) {
    if (Number.isNaN(D[k]) || (k > 0 && !Number.isNaN(D[k - 1]))) continue;
    let m = 1;
    while (k + m < n && !Number.isNaN(D[k + m])) m++;
    if (m > 10) runs.push([k, m]);
  }
  // the wall's line, as coastline edges (water on their left: the sea side)
  const wallEdges = [];
  for (const [k0, m] of runs) {
    let prev = null;
    for (let k = k0; k < k0 + m; k++) {
      const f = F[k];
      const q = [f.x - f.rx * D[k], f.z - f.rz * D[k]];
      if (prev && Math.hypot(q[0] - prev[0], q[1] - prev[1]) > 1e-3) wallEdges.push([prev[0], prev[1], q[0], q[1], -f.rx, -f.rz]);
      prev = q;
    }
  }
  // out past the wall, as far as the map's coast and more: the sea (a mask, 2.5 m cells)
  const BAND = 110;
  const MC = 2.5;
  let bx0 = Infinity;
  let bz0 = Infinity;
  let bx1 = -Infinity;
  let bz1 = -Infinity;
  const quads = [];
  for (const [k0, m] of runs) {
    for (let k = k0; k + 1 < k0 + m; k++) {
      const a = F[k];
      const b = F[k + 1];
      const Q = [
        [a.x - a.rx * D[k], a.z - a.rz * D[k]],
        [b.x - b.rx * D[k + 1], b.z - b.rz * D[k + 1]],
        [b.x - b.rx * (D[k + 1] + BAND), b.z - b.rz * (D[k + 1] + BAND)],
        [a.x - a.rx * (D[k] + BAND), a.z - a.rz * (D[k] + BAND)],
      ];
      for (const [x, z] of Q) {
        bx0 = Math.min(bx0, x);
        bz0 = Math.min(bz0, z);
        bx1 = Math.max(bx1, x);
        bz1 = Math.max(bz1, z);
      }
      quads.push(Q);
    }
  }
  const mw = quads.length ? Math.ceil((bx1 - bx0) / MC) + 1 : 0;
  const mh = quads.length ? Math.ceil((bz1 - bz0) / MC) + 1 : 0;
  const mask = new Uint8Array(mw * mh);
  for (const Q of quads) {
    let qx0 = Infinity;
    let qz0 = Infinity;
    let qx1 = -Infinity;
    let qz1 = -Infinity;
    for (const [x, z] of Q) {
      qx0 = Math.min(qx0, x);
      qz0 = Math.min(qz0, z);
      qx1 = Math.max(qx1, x);
      qz1 = Math.max(qz1, z);
    }
    // (its winding, for the inside test)
    let ar = 0;
    for (let i = 0; i < 4; i++) {
      const [ax, az] = Q[i];
      const [cx, cz] = Q[(i + 1) % 4];
      ar += ax * cz - cx * az;
    }
    const sg = ar > 0 ? 1 : -1;
    for (let j = Math.floor((qz0 - bz0) / MC); j <= Math.ceil((qz1 - bz0) / MC); j++) {
      if (j < 0 || j >= mh) continue;
      const z = bz0 + (j + 0.5) * MC;
      for (let i = Math.floor((qx0 - bx0) / MC); i <= Math.ceil((qx1 - bx0) / MC); i++) {
        if (i < 0 || i >= mw) continue;
        const x = bx0 + (i + 0.5) * MC;
        let inq = true;
        for (let e = 0; e < 4 && inq; e++) {
          const [ax, az] = Q[e];
          const [cx, cz] = Q[(e + 1) % 4];
          if (sg * ((cx - ax) * (z - az) - (cz - az) * (x - ax)) < 0) inq = false;
        }
        if (inq) mask[j * mw + i] = 1;
      }
    }
  }
  const beyond = (x, z) => {
    const i = Math.floor((x - bx0) / MC);
    const j = Math.floor((z - bz0) / MC);
    return i >= 0 && j >= 0 && i < mw && j < mh && mask[j * mw + i] === 1;
  };
  return (track._seaWall = { sea, F, D, runs, wallEdges, beyond, inside: (x, z) => sea.inside(x, z) || beyond(x, z) });
}

/**
 * The nearest of the sea front's frames past the lap to (x, z), within 40 m:
 * { f, dd (out from its middle towards the sea; the land side negative) } or null.
 */
function extLookup(F) {
  const CELL = 30;
  const cells = new Map();
  for (const f of F) {
    if (!f.ext) continue;
    const k = Math.floor(f.x / CELL) + ',' + Math.floor(f.z / CELL);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(f);
  }
  const out = { f: null, dd: 0 };
  return (x, z) => {
    const gx = Math.floor(x / CELL);
    const gz = Math.floor(z / CELL);
    let best = null;
    let bd = 40 * 40;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const f of cells.get(gx + i + ',' + (gz + j)) || []) {
          const d = (f.x - x) ** 2 + (f.z - z) ** 2;
          if (d < bd) [bd, best] = [d, f];
        }
      }
    }
    if (!best) return null;
    out.f = best;
    out.dd = (x - best.x) * -best.rx + (z - best.z) * -best.rz;
    return out;
  };
}

/** Mark the sea in the occupancy grid (3: nothing may stand there). */
function markSea(ctx) {
  const occ = ctx.world.occ;
  const { inside } = seaWall(ctx.track);
  const cell = occ.cell;
  for (let j = 0; j < occ.h; j++) {
    const z = occ.minZ + (j + 0.5) * cell;
    for (let i = 0; i < occ.w; i++) {
      const x = occ.minX + (i + 0.5) * cell;
      if (inside(x, z)) occ.grid[j * occ.w + i] = 3;
    }
  }
}

/**
 * The land for a coast track: the area of the map that isn't sea, as a
 * quadtree of squares (128 m out in the open, down to 4 m along the shore;
 * a square the coastline crosses is left out), and a strip along every
 * stretch of coastline back to the shore exactly. At the ground's height,
 * in the shared ground's material and texture mapping.
 */
export function landFor(track, mats) {
  const geo = track.geo;
  const wall = seaWall(track);
  // (the coast: the map's, and the sea wall's line where it stands in front of it)
  const sea = { inside: wall.inside, edges: [...wall.sea.edges, ...wall.wallEdges] };
  const [bx0, bz0, bx1, bz1] = geo.seaBox;
  const b = new GeoBuilder();
  const Y = -0.1;
  const W = new THREE.Color(1, 1, 1);
  const uv = (x, z) => [(x + 3000) / 6000, (3000 - z) / 6000];
  const up = [0, 1, 0];
  const quadUp = (a, bb, c, d) => {
    // (wound to face up, whichever way round it came)
    const cross = (bb[0] - a[0]) * (d[1] - a[1]) - (bb[1] - a[1]) * (d[0] - a[0]);
    const Q = cross < 0 ? [a, bb, c, d] : [a, d, c, bb];
    b.quad(...Q.map(([x, z]) => [x, Y, z]), Q.flatMap(([x, z]) => uv(x, z)), W, up);
  };
  // the coastline's edges by 128 m cell, for the squares they cross
  const TOP = 128;
  const ecell = new Map();
  for (let k = 0; k < sea.edges.length; k++) {
    const [ax, az, bx, bz] = sea.edges[k];
    const gx0 = Math.floor(Math.min(ax, bx) / TOP);
    const gx1 = Math.floor(Math.max(ax, bx) / TOP);
    const gz0 = Math.floor(Math.min(az, bz) / TOP);
    const gz1 = Math.floor(Math.max(az, bz) / TOP);
    for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
      const key = gx + ',' + gz;
      if (!ecell.has(key)) ecell.set(key, []);
      ecell.get(key).push(k);
    }
  }
  // does the segment cross the square (x0, z0, size)?
  const crosses = (k, x0, z0, s) => {
    const [ax, az, bx, bz] = sea.edges[k];
    if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x0 + s || Math.max(az, bz) < z0 || Math.min(az, bz) > z0 + s) return false;
    // (Liang-Barsky: is any part of it inside?)
    let t0 = 0;
    let t1 = 1;
    const dx = bx - ax;
    const dz = bz - az;
    for (const [p, q] of [[-dx, ax - x0], [dx, x0 + s - ax], [-dz, az - z0], [dz, z0 + s - az]]) {
      if (p === 0) {
        if (q < 0) return false;
      } else {
        const t = q / p;
        if (p < 0) t0 = Math.max(t0, t);
        else t1 = Math.min(t1, t);
      }
    }
    return t0 <= t1;
  };
  const square = (x0, z0, s, list) => {
    const hits = list.filter((k) => crosses(k, x0, z0, s));
    if (!hits.length) {
      if (!sea.inside(x0 + s / 2, z0 + s / 2)) quadUp([x0, z0], [x0 + s, z0], [x0 + s, z0 + s], [x0, z0 + s]);
      return;
    }
    if (s <= 4) return; // (the shore runs through it: the strip below fills it)
    const h = s / 2;
    for (const [ox, oz] of [[0, 0], [h, 0], [0, h], [h, h]]) square(x0 + ox, z0 + oz, h, hits);
  };
  const g0x = Math.floor(bx0 / TOP);
  const g1x = Math.ceil(bx1 / TOP);
  const g0z = Math.floor(bz0 / TOP);
  const g1z = Math.ceil(bz1 / TOP);
  for (let gx = g0x; gx < g1x; gx++) {
    for (let gz = g0z; gz < g1z; gz++) square(gx * TOP, gz * TOP, TOP, ecell.get(gx + ',' + gz) || []);
  }
  // the strip along the shore, 6 m in from the water's edge
  for (const [ax, az, bx, bz, nx, nz] of sea.edges) {
    // (along the area's own edges the "coast" is the map's cut, not a shore)
    const onBox = (x, z) => Math.abs(x - bx0) < 1 || Math.abs(x - bx1) < 1 || Math.abs(z - bz0) < 1 || Math.abs(z - bz1) < 1;
    if (onBox(ax, az) && onBox(bx, bz)) continue;
    // (a stretch of the map's coast out past Marine Drive's wall is under the sea now)
    if (wall.beyond((ax + bx) / 2 - nx * 3, (az + bz) / 2 - nz * 3)) continue;
    quadUp([ax, az], [bx, bz], [bx - nx * 6, bz - nz * 6], [ax - nx * 6, az - nz * 6]);
  }
  // (the city's ground: concrete, compounds and dust, not fields)
  if (!mats.cityGround) {
    const tex = cityGroundTexture();
    tex.repeat.set(150, 150);
    mats.cityGround = paintWorld(new THREE.MeshToonMaterial({ map: tex, gradientMap: RAMP_SOFT }), { paint: 0.5, grime: 0, road: true });
    mats.cityGround.polygonOffset = true;
    mats.cityGround.polygonOffsetFactor = 2;
    mats.cityGround.polygonOffsetUnits = 2;
  }
  const mesh = b.toMesh(mats.cityGround, { receiveShadow: true, name: 'ground:land' });
  b.release();
  return mesh;
}

/** The water: one big plane at sea level, its own shader (waves, sky, sun, fog). */
function buildWater(ctx) {
  const { world, group } = ctx;
  const g = new THREE.PlaneGeometry(16000, 16000, 40, 40);
  g.rotateX(-Math.PI / 2);
  g.translate(0, WATER_Y, 0);
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uTime: { value: 0 },
    uNormals: { value: (WATER_NORMALS ||= waveNormals()) },
    uSkyTex: WORLD_FX.uSkyTex,
    uSunDirW: WORLD_FX.uSunDirW,
    uDaylight: WORLD_FX.uDaylight,
    uSunColor: { value: new THREE.Color() },
    uBody: { value: new THREE.Color('#1f4752') },
    uGlint: { value: 1 },
    uLite: { value: world.lite ? 1 : 0 },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, fog: true });
  mat.name = 'sea';
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'sea';
  mesh.renderOrder = 1; // (after the land and the city: what they hide of it is never shaded)
  mesh.frustumCulled = false;
  group.add(mesh);
  // the sea mirrors what stands round it, through PostFX's screen-space mirror (alpha 0 = the sea)
  WORLD_FX.uSea.value = 1;
  ctx.update.push((dt, t) => {
    uniforms.uTime.value = t;
    // the sun on the water as the sky has it; by night the moon's path is faint
    const p = world.preset || {};
    uniforms.uSunColor.value.copy(world.sun.color).multiplyScalar(world.sun.intensity / 3);
    uniforms.uGlint.value = p.stars > 0.1 ? 0.25 : p.overcast ? 0.15 : 1;
    // the water's own colour in this light: green-grey and murky by day, dark at night
    uniforms.uBody.value.set('#21454d').multiply(_hemi.copy(world.hemi.color).multiplyScalar(Math.min(1.3, world.hemi.intensity)));
  });
}
const _hemi = new THREE.Color();
let WATER_NORMALS = null;

const WATER_VERT = /* glsl */ `
  varying vec3 vWPos;
  #include <fog_pars_vertex>
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWPos = wp.xyz;
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const WATER_FRAG = /* glsl */ `
  uniform float uTime, uDaylight, uGlint, uLite;
  uniform sampler2D uNormals, uSkyTex;
  uniform vec3 uSunDirW, uSunColor, uBody;
  varying vec3 vWPos;
  #include <common>
  #include <fog_pars_fragment>
  vec3 dome(vec3 r) {
    float alt = asin(clamp(r.y, -1.0, 1.0));
    vec2 uv = vec2(atan(r.x, r.z) / 6.2831853 + 0.5, pow(clamp((alt + 0.12) / 1.6908, 0.0, 1.0), 0.625));
    return textureLod(uSkyTex, uv, 0.0).rgb;
  }
  void main() {
    vec3 toCam = cameraPosition - vWPos;
    float dist = length(toCam);
    vec3 V = toCam / dist;
    // swell, chop and ripples drifting with the wind off the sea (from the west-south-west)
    vec2 p = vWPos.xz;
    vec3 n1 = texture2D(uNormals, p * 0.019 + uTime * vec2(0.011, 0.004)).xyz * 2.0 - 1.0;
    vec3 n2 = texture2D(uNormals, p * 0.061 + uTime * vec2(0.019, -0.013)).xyz * 2.0 - 1.0;
    vec3 n3 = texture2D(uNormals, p * 0.0047 + uTime * vec2(0.0035, 0.001)).xyz * 2.0 - 1.0;
    vec2 slope = n1.xy * 0.24 + n2.xy * 0.2 + n3.xy * 0.14;
    if (uLite < 0.5) {
      vec3 n4 = texture2D(uNormals, p * 0.19 - uTime * vec2(0.03, 0.021)).xyz * 2.0 - 1.0;
      slope += n4.xy * 0.18 * (1.0 - smoothstep(20.0, 90.0, dist));
    }
    // further off the waves blur into a smooth sheen (no glitter of aliasing)
    slope *= mix(1.0, 0.22, smoothstep(30.0, 420.0, dist));
    vec3 N = normalize(vec3(slope.x, 1.0, slope.y));
    float cosV = max(dot(N, V), 0.0);
    float F = 0.02 + 0.98 * pow(1.0 - cosV, 5.0);
    vec3 R = reflect(-V, N);
    R.y = max(R.y, 0.01);
    // (the sky in the water a touch darker and greener than the sky itself: the
    // bay is murky, and the waves facing the viewer show the water, not the sky)
    vec3 sky = dome(R) * mix(vec3(1.0), vec3(0.78, 0.86, 0.88), uDaylight);
    // the water itself: lit from above, a little brighter where a wave faces the sky
    vec3 body = uBody * (0.55 + 0.45 * N.y) * (0.75 + 0.25 * uDaylight);
    // the sun's road across the water: a hot core and a wide glitter round it
    float sd = max(dot(R, uSunDirW), 0.0);
    vec3 glint = uSunColor * (pow(sd, 900.0) * 30.0 + pow(sd, 120.0) * 2.2 + pow(sd, 18.0) * 0.18) * uGlint;
    vec3 col = mix(body, sky, clamp(F * mix(0.95, 0.72, uDaylight), 0.0, 1.0)) + glint;
    gl_FragColor = vec4(col, 0.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

// --------------------------------------------------------------- sea face

/**
 * Along the sea front (seaFront: the frames run north, the sea on their
 * left), past the sea-side carriageway's footpath: the promenade out to the
 * sea wall, the wall, its face down into the sea, the tetrapods
 * heaped at its foot in rows going down into the water, surf round them,
 * and steel hoops along the kerb. The wall follows the real coastline (the
 * distance to it is measured off the map every 2 m, then smoothed).
 */
function seaFace(ctx) {
  const { world, cb, rnd, lite } = ctx;
  const occ = world.occ;
  const { F, D, runs } = ctx.wall;
  const tetras = [];
  const foam = new GeoBuilder();
  const P = (f, d, y) => [f.x - f.rx * d, y, f.z - f.rz * d];
  // (the promenade carries on out from the carriageway's footpath, at its height)
  const base = CROSS.walkEnd;
  for (const [k0, n] of runs) {
    for (let k = k0; k + 1 < k0 + n; k++) {
      const fi = F[k];
      const fj = F[k + 1];
      const di = D[k];
      const dj = D[k + 1];
      // the promenade: from the footpath's edge out to the wall (wound to face up: along, then out)
      const a = P(fi, base, PROM_Y);
      const b = P(fj, base, PROM_Y);
      const c = P(fj, dj - WALL_T, PROM_Y);
      const d = P(fi, di - WALL_T, PROM_Y);
      cb.get(fi.x, fi.z, 'paver').quad(a, b, c, d, [a[0] / 2, a[2] / 2, b[0] / 2, b[2] / 2, c[0] / 2, c[2] / 2, d[0] / 2, d[2] / 2], undefined, [0, 1, 0]);
      // the wall: its face to the promenade, the top, the face to the sea down into the water
      const W = cb.get(fi.x, fi.z, 'stucco');
      const iA = P(fi, di - WALL_T, PROM_Y);
      const iB = P(fj, dj - WALL_T, PROM_Y);
      const tA = P(fi, di - WALL_T, PROM_Y + WALL_H);
      const tB = P(fj, dj - WALL_T, PROM_Y + WALL_H);
      const oA = P(fi, di, PROM_Y + WALL_H);
      const oB = P(fj, dj, PROM_Y + WALL_H);
      const bA = P(fi, di, WATER_Y - 2.5);
      const bB = P(fj, dj, WATER_Y - 2.5);
      W.quad(iA, iB, tB, tA, undefined, WALL);
      W.quad(tA, tB, oB, oA, undefined, WALL_TOP);
      W.quad(bB, bA, oA, oB, undefined, WALL_FACE);
      // steel hoops along the kerb (every 4 m; every 6 on a phone)
      if ((k - k0) % (lite ? 3 : 2) === 0) hoop(cb, fi, CROSS.HW + CROSS.CURB + 0.45);
      // keep the promenade and the wall open (2)
      const dm = (base + (di + dj) / 2) / 2;
      const mx = (fi.x + fj.x) / 2 - ((fi.rx + fj.rx) / 2) * dm;
      const mz = (fi.z + fj.z) / 2 - ((fi.rz + fj.rz) / 2) * dm;
      occ.markRect(mx, mz, (di + dj) / 2 - base + 1, FRONT_STEP + 0.6, fi.heading, 2);
      // the tetrapods: three rows going down into the water (two on a phone),
      // as many as the wall's own length here holds
      const wallLen = Math.hypot(oB[0] - oA[0], oB[2] - oA[2]);
      const rows = lite ? 2 : 3;
      const count = Math.max(1, Math.round(wallLen / 2.1));
      for (let m = 0; m < count; m++) {
        for (let r = 0; r < rows; r++) {
          if (rnd() < 0.1) continue;
          const t = (m + 0.5 + (rnd() - 0.5) * 0.5) / count;
          const dd = di + (dj - di) * t + 1.5 + r * 1.9 + (rnd() - 0.5) * 0.6;
          const y = -0.75 - r * 0.95 + (rnd() - 0.5) * 0.35;
          const fx = fi.x + (fj.x - fi.x) * t;
          const fz = fi.z + (fj.z - fi.z) * t;
          const rx = fi.rx + (fj.rx - fi.rx) * t;
          const rz = fi.rz + (fj.rz - fi.rz) * t;
          const rl = Math.hypot(rx, rz) || 1;
          tetras.push([fx - (rx / rl) * dd, y, fz - (rz / rl) * dd, 1.08 + rnd() * 0.3]);
        }
      }
      // the surf: a band of foam out past the tetrapods
      const f0 = P(fi, di + 1.0, WATER_Y + 0.04);
      const f1 = P(fj, dj + 1.0, WATER_Y + 0.04);
      const f2 = P(fj, dj + 10, WATER_Y + 0.04);
      const f3 = P(fi, di + 10, WATER_Y + 0.04);
      foam.quad(f0, f1, f2, f3, [0, k, 0, k + 1, 1, k + 1, 1, k], undefined, [0, 1, 0]);
    }
  }
  tetrapods(ctx, tetras);
  if (!foam.isEmpty) {
    const m = foam.toMesh(foamMaterial(ctx), { receiveShadow: false, name: 'surf' });
    m.renderOrder = 2;
    ctx.group.add(m);
  }
  foam.release();
}

/**
 * Marine Drive off the lap (seaFront's frames there: down Nariman Point
 * past the Air India Building, and on past G Road): both carriageways at
 * the lap's own widths, their kerbs, the median between them, the footpath
 * on the land side and the one on the sea side out to where the promenade
 * begins. Not where the lap's own road is (the corners it turns at).
 * Marked in the occupancy grid: the map's own drawing of these roads
 * (streets.js) gives way to it.
 */
function driveBeyond(ctx) {
  const { world, cb } = ctx;
  const occ = world.occ;
  const grid = world.trackGrid;
  const { F } = ctx.wall;
  const HW = CROSS.HW;
  const CB = CROSS.CURB;
  const CH = CROSS.CURB_H;
  const m0 = HW + CB;
  const m1 = m0 + CROSS.MEDIAN;
  // (d: out from the sea-side carriageway's middle towards the sea; the land side negative)
  const P = (f, d, y) => [f.x - f.rx * d, y, f.z - f.rz * d];
  const W = new THREE.Color(1, 1, 1);
  // (the lap's own road and footpaths: where it turns through)
  const near = {};
  const onLap = (x, z) => {
    const n = grid.nearest(x, z, near);
    return !!n && n.dist < CROSS.walkEnd + 3 && Math.abs(n.d) < CROSS.walkEnd - 0.3;
  };
  let v = 0;
  for (let k = 0; k + 1 < F.length; k++) {
    const fi = F[k];
    const fj = F[k + 1];
    if (!fi.ext && !fj.ext) continue;
    const L = Math.hypot(fj.x - fi.x, fj.z - fi.z);
    const v0 = v;
    v += L;
    const mid = (d) => [(fi.x + fj.x) / 2 - ((fi.rx + fj.rx) / 2) * d, (fi.z + fj.z) / 2 - ((fi.rz + fj.rz) / 2) * d];
    // a strip from d0 out to d1, facing up (along, then out); uv: its own, or a world mapping every `uv` m
    const strip = (key, d0, d1, y, uv) => {
      const [x, z] = mid((d0 + d1) / 2);
      if (onLap(x, z)) return;
      const q = [P(fi, d0, y), P(fj, d0, y), P(fj, d1, y), P(fi, d1, y)];
      const t = typeof uv === 'number' ? q.flatMap((c) => [c[0] / uv, c[2] / uv]) : uv;
      cb.get(x, z, key).quad(q[0], q[1], q[2], q[3], t, W, [0, 1, 0]);
    };
    // a kerb's face at d, looking out towards the sea (+1) or the land (-1)
    const face = (d, look) => {
      const [x, z] = mid(d);
      if (onLap(x, z)) return;
      const q = [P(fi, d, 0), P(fj, d, 0), P(fj, d, CH), P(fi, d, CH)];
      const uv = [0, v0 / 2, 0, v / 2, 0.15, v / 2, 0.15, v0 / 2];
      if (look < 0) cb.get(x, z, 'curb').quad(q[0], q[1], q[2], q[3], uv, W);
      else cb.get(x, z, 'curb').quad(q[1], q[0], q[3], q[2], uv, W);
    };
    const tv0 = v0 / ROAD_TEX_LENGTH;
    const tv1 = v / ROAD_TEX_LENGTH;
    const road = (d0, d1) => strip('road', d0, d1, 0, [0, tv0, 0, tv1, 1, tv1, 1, tv0]);
    const kerb = (d0, d1) => strip('curb', d0, d1, CH, [0, v0 / 2, 0, v / 2, 1, v / 2, 1, v0 / 2]);
    // the sea-side carriageway, its kerb and footpath on the sea side
    road(-HW, HW);
    face(HW, -1);
    kerb(HW, m0);
    strip('paver', m0, CROSS.walkEnd, CH, 2);
    // the median
    face(-HW, 1);
    kerb(-m0, -HW);
    strip('grass', -m1, -m0, CH + 0.04, 4);
    kerb(-CROSS.oppStart, -m1);
    face(-CROSS.oppStart, -1);
    // the other carriageway, its kerb and footpath on the land side
    road(-CROSS.oppEnd, -CROSS.oppStart);
    face(-CROSS.oppEnd, 1);
    kerb(-CROSS.oppEnd - CB, -CROSS.oppEnd);
    strip('paver', -CROSS.farWalkEnd, -CROSS.oppEnd - CB, CH, 2);
    // the occupancy: the footpaths kept open (2), the carriageways and the median taken (3)
    const [cx, cz] = mid((CROSS.walkEnd - CROSS.farWalkEnd) / 2);
    occ.markRect(cx, cz, CROSS.farWalkEnd + CROSS.walkEnd + 1, L + 0.6, fi.heading, 2);
    const [rx, rz] = mid((HW - CROSS.oppEnd) / 2);
    occ.markRect(rx, rz, CROSS.oppEnd + HW, L + 0.4, fi.heading, 3);
  }
}

/** A steel hoop at the kerb (inverted U, 0.85 m), d out from the frame's middle on its left. */
function hoop(cb, f, d) {
  const x = f.x - f.rx * d;
  const z = f.z - f.rz * d;
  const ry = f.heading;
  const b = cb.get(x, z, 'plain');
  for (const o of [-0.38, 0.38]) b.box(x + f.tx * o, FOOT + 0.42, z + f.tz * o, 0.07, 0.84, 0.07, ry, STEEL);
  b.box(x, FOOT + 0.86, z, 0.07, 0.07, 0.83, ry, STEEL);
}

/** The surf: white water churning round the tetrapods and running back, by a noise threshold. */
function foamMaterial(ctx) {
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uTime: { value: 0 },
    uNoise: { value: WORLD_FX.uBrush.value },
    uLight: { value: new THREE.Color(1, 1, 1) },
  };
  ctx.update.push((dt, t) => {
    uniforms.uTime.value = t;
    uniforms.uLight.value.copy(ctx.world.hemi.color).multiplyScalar(Math.min(1.1, ctx.world.hemi.intensity * 0.8)).add(_sunTint.copy(ctx.world.sun.color).multiplyScalar(ctx.world.sun.intensity * 0.08));
  });
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    fog: true,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWPos;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform sampler2D uNoise;
      uniform vec3 uLight;
      varying vec2 vUv;
      varying vec3 vWPos;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        // x: out from the wall (0 at the tetrapods, 1 out at sea)
        float out_ = vUv.x;
        // the swell surging in and out
        float surge = 0.5 + 0.5 * sin(uTime * 0.9 + vUv.y * 0.11);
        float n = texture2D(uNoise, vWPos.xz * 0.11 + vec2(uTime * 0.05, -uTime * 0.03)).r * 0.6
                + texture2D(uNoise, vWPos.xz * 0.37 - vec2(uTime * 0.09, uTime * 0.02)).r * 0.4;
        float reach = 0.25 + 0.45 * surge;
        float a = smoothstep(reach, reach * 0.35, out_) * smoothstep(0.42, 0.62, n + (1.0 - out_) * 0.25);
        a *= 0.85;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uLight * 0.92, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}
const _sunTint = new THREE.Color();

/**
 * The tetrapods: concrete armour units (four tapered legs from a hub, each
 * about 2.4 m across), instanced, in chunks along the wall so the fog and
 * the frustum leave the far ones out; near ones have rounder legs.
 */
function tetrapods(ctx, list) {
  if (!list.length) return;
  const { world, group, rnd } = ctx;
  const hi = tetrapodGeometry(6);
  const lo = tetrapodGeometry(4, true);
  const mat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: world.mats.plain.gradientMap });
  mat.name = 'tetrapod';
  const CH = 140;
  const chunks = new Map();
  for (const t of list) {
    const key = Math.floor(t[0] / CH) + ',' + Math.floor(t[2] / CH);
    if (!chunks.has(key)) chunks.set(key, []);
    chunks.get(key).push(t);
  }
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  const parts = [];
  for (const items of chunks.values()) {
    const meshH = new THREE.InstancedMesh(hi, mat, items.length);
    const meshL = new THREE.InstancedMesh(lo, mat, items.length);
    let cx = 0;
    let cz = 0;
    items.forEach(([x, y, z, s], k) => {
      e.set(rnd() * Math.PI * 2, rnd() * Math.PI * 2, rnd() * Math.PI * 2);
      q.setFromEuler(e);
      m.compose(_p.set(x, y, z), q, _s.set(s, s, s));
      meshH.setMatrixAt(k, m);
      // dry and pale up top, dark and wet down by the water, the odd one weed-green
      const dry = THREE.MathUtils.clamp((y + 2.4) / 1.9, 0, 1);
      col.setRGB(0.3, 0.31, 0.3).lerp(_dry.setRGB(0.58, 0.56, 0.52), dry).multiplyScalar(0.88 + rnd() * 0.18);
      if (dry < 0.35 && rnd() < 0.3) col.lerp(_dry.setRGB(0.26, 0.33, 0.24), 0.5);
      meshH.setColorAt(k, col);
      cx += x;
      cz += z;
    });
    meshL.instanceMatrix = meshH.instanceMatrix;
    meshL.instanceColor = meshH.instanceColor;
    for (const mm of [meshH, meshL]) {
      mm.computeBoundingSphere();
      mm.receiveShadow = true;
      mm.castShadow = false;
      mm.name = 'tetrapods';
      group.add(mm);
    }
    parts.push({ hi: meshH, lo: meshL, x: cx / items.length, z: cz / items.length, r: meshH.boundingSphere.radius });
  }
  // (geometries freed with the city: World.disposeTrack frees every mesh's own)
  const NEAR = world.lite ? 38 : 80;
  ctx.update.push((dt, t, camera) => {
    const cut = world.fogCut();
    const cp = camera.position;
    for (const p of parts) {
      const d = Math.hypot(p.x - cp.x, p.z - cp.z) - p.r;
      p.hi.visible = d < NEAR;
      p.lo.visible = d >= NEAR && d < cut;
    }
  });
}
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _dry = new THREE.Color();

/** One tetrapod: four legs tapering from a hub to blunt ends, pointing to a tetrahedron's corners. */
function tetrapodGeometry(sides, open = false) {
  const b = new GeoBuilder();
  // (far off, the legs' blunt ends aren't seen: open tubes)
  const leg = new THREE.CylinderGeometry(0.27, 0.5, 1.05, sides, 1, open);
  leg.translate(0, 0.52, 0);
  const dirs = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(([x, y, z]) => new THREE.Vector3(x, y, z).normalize());
  const yUp = new THREE.Vector3(0, 1, 0);
  for (const d of dirs) {
    const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(yUp, d));
    b.addGeometry(leg, m);
  }
  if (sides > 5) b.addGeometry(new THREE.IcosahedronGeometry(0.5, 0), new THREE.Matrix4());
  const g = b.toGeometry();
  b.release();
  g.deleteAttribute('color');
  g.deleteAttribute('uv');
  return g;
}

/**
 * The rest of the shore, wherever it isn't Marine Drive's wall: a dark face
 * from the land down into the water, the way the map's coastline runs (the
 * far side of the bay, Malabar Hill, the harbour, the tip of Nariman Point).
 */
function coastFaces(ctx) {
  const { track, cb, sea, geo } = ctx;
  const [bx0, bz0, bx1, bz1] = geo.seaBox;
  const near = {};
  for (const [ax, az, bx, bz] of sea.edges) {
    const onBox = (x, z) => Math.abs(x - bx0) < 1 || Math.abs(x - bx1) < 1 || Math.abs(z - bz0) < 1 || Math.abs(z - bz1) < 1;
    if (onBox(ax, az) && onBox(bx, bz)) continue;
    // (Marine Drive's own wall is there already)
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    const n = ctx.world.trackGrid.nearest(mx, mz, near);
    if ((n && n.dist < 70) || ctx.wall.beyond(mx, mz)) continue;
    // a face that looks out to sea: wound so its front is on the water's side
    const A = [ax, -0.1, az];
    const B = [bx, -0.1, bz];
    const Ab = [ax, WATER_Y - 3, az];
    const Bb = [bx, WATER_Y - 3, bz];
    cb.get(mx, mz, 'plain').quad(Ab, Bb, B, A, undefined, ROCK);
    cb.get(mx, mz, 'plain').quad(Bb, Ab, A, B, undefined, ROCK);
  }
  void track;
}

// -------------------------------------------------------------------- median

/**
 * Marine Drive's median (on the sea front's right: seaFront): the cream
 * fence of bent blades on a low base from Dinshaw Wachha Road to G Road,
 * stopping either side of the Kilachand Chowk island (its board) and of D
 * Road's crossing; shrubs down Nariman Point and on past G Road. Where the
 * lap runs both sides of it the median itself is the road's (roadMesh: the
 * twins' median, or a closed one beside the lap); off the lap, driveBeyond
 * lays it.
 */
export const MEDIAN_POLES = 34; // m between the median's lamp poles (props.js puts them up)
export function medianGap(u) {
  const S = MARINE_SPINE;
  return Math.abs(u - S.at_.kilachand) < 9 || Math.abs(u - S.at_.dRoad) < 6 || (u > S.length - 12 && u < S.length + 30);
}
function median(ctx) {
  const { world, cb } = ctx;
  const { F } = ctx.wall;
  const S = MARINE_SPINE;
  const mid = CROSS.medianCentre;
  const step = ctx.lite ? 0.52 : 0.31;
  // (where the lap's own carriageway crosses the median's line, turning in
  // off Madame Cama Road: nothing of the median's stands in its way)
  const crossing = onLapRoad(world);
  // the lamps' poles stand in it (props.js puts them up later: the same places)
  const poles = medianPoles(F, world).map((f) => [f.x + f.rx * mid, f.z + f.rz * mid]);
  const byPole = (x, z) => poles.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 0.36 * 0.36);
  const blades = [];
  let carry = 0;
  let board = false;
  for (let k = 0; k + 1 < F.length; k++) {
    const fi = F[k];
    const fj = F[k + 1];
    const mx = fi.x + fi.rx * mid;
    const mz = fi.z + fi.rz * mid;
    if (!board && fi.u >= S.at_.kilachand) {
      board = true;
      chowkBoard(ctx, mx, mz, fi.heading);
    }
    const nx = fj.x + fj.rx * mid;
    const nz = fj.z + fj.rz * mid;
    const fenced = fi.u >= S.at_.dinshaw && fi.u < S.length - 12 && !medianGap(fi.u) && !crossing(mx, mz) && !crossing(nx, nz);
    if (!fenced) {
      carry = 0;
      // shrubs past the fence's ends (not in a gap or an opening, nor on the lap's road)
      if (!medianGap(fi.u) && k % 2 === 0 && (fi.u < S.at_.dinshaw - 6 || fi.u > S.length) && !crossing(mx, mz)) world.treeRequests.push({ type: 'bush', x: mx, z: mz });
      continue;
    }
    const L = Math.hypot(nx - mx, nz - mz);
    cb.get(mx, mz, 'plain').box((mx + nx) / 2, PROM_Y + 0.14, (mz + nz) / 2, 0.34, 0.28, L + 0.05, fi.heading, FENCE_BASE, { faces: '+x-x+y' });
    for (; carry < L; carry += step) {
      const t = carry / L;
      const ox = mx + (nx - mx) * t;
      const oz = mz + (nz - mz) * t;
      // (none through a lamp's pole)
      if (byPole(ox, oz)) continue;
      blades.push([ox, oz, fi.heading]);
    }
    carry -= L;
  }
  fenceBlades(ctx, blades);
}

/** The sea front's frames where the median's lamp poles stand: every MEDIAN_POLES m, not in its gaps nor on the lap's road. */
export function medianPoles(F, world) {
  const out = [];
  const crossing = onLapRoad(world);
  const mid = CROSS.medianCentre;
  let next = 30;
  for (const f of F) {
    if (f.u < next) continue;
    next = f.u + MEDIAN_POLES;
    if (medianGap(f.u) || medianGap(f.u - 4) || medianGap(f.u + 4)) continue;
    if (crossing(f.x + f.rx * mid, f.z + f.rz * mid, 2.5)) continue;
    out.push(f);
  }
  return out;
}

/**
 * Is (x, z) on the lap's own carriageway (or within `margin` m of its
 * kerbs)? Not its footpaths, nor the far carriageway beside a median:
 * Marine Drive's median itself stands just past the kerb.
 */
function onLapRoad(world) {
  const grid = world.trackGrid;
  const near = {};
  return (x, z, margin = 1.2) => {
    const n = grid.nearest(x, z, near);
    return !!n && n.dist < CROSS.HW + margin + 2 && Math.abs(n.d) < CROSS.HW + margin;
  };
}

/**
 * The fence's blades: flat cream slats 1.45 m high whose tops bend over
 * towards the sea side, close together, instanced in chunks.
 */
function fenceBlades(ctx, list) {
  if (!list.length) return;
  const { world, group } = ctx;
  const b = new GeoBuilder();
  b.box(0, PROM_Y + 0.28 + 0.62, 0, 0.05, 1.24, 0.12, 0, FENCE, { faces: '+x-x+z-z' });
  // the bent top: tilted over, a short leaf
  const top = new THREE.BoxGeometry(0.05, 0.42, 0.12);
  top.translate(0, 0.21, 0);
  top.deleteAttribute('uv');
  const m = new THREE.Matrix4().compose(new THREE.Vector3(0, PROM_Y + 0.28 + 1.22, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.62), new THREE.Vector3(1, 1, 1));
  b.addGeometry(top, m, FENCE);
  const geom = b.toGeometry();
  b.release();
  geom.deleteAttribute('uv');
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: world.mats.plain.gradientMap });
  mat.name = 'fence';
  const CH = 160;
  const chunks = new Map();
  for (const it of list) {
    const key = Math.floor(it[0] / CH) + ',' + Math.floor(it[1] / CH);
    if (!chunks.has(key)) chunks.set(key, []);
    chunks.get(key).push(it);
  }
  const q = new THREE.Quaternion();
  const mm = new THREE.Matrix4();
  for (const items of chunks.values()) {
    const mesh = new THREE.InstancedMesh(geom.clone(), mat, items.length);
    items.forEach(([x, z, h], k) => {
      // the blade's face across the road (its thin side along it), the tops bent to the sea
      q.setFromAxisAngle(_up, h + Math.PI / 2);
      mm.compose(_p.set(x, 0, z), q, _s.set(1, 0.97 + ((k * 7919) % 11) * 0.006, 1));
      mesh.setMatrixAt(k, mm);
    });
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    mesh.castShadow = !world.lite;
    mesh.customDepthMaterial = undefined;
    mesh.matrixAutoUpdate = false;
    mesh.name = 'medianFence';
    group.add(mesh);
  }
  geom.dispose();
}
const _up = new THREE.Vector3(0, 1, 0);

/** Kilachand Chowk's board in the median: black, gold lettering, on a short pillar. */
function chowkBoard(ctx, x, z, heading) {
  const { cb, atlas } = ctx;
  const item = atlas.items.has('mb_kilachand') ? atlas.get('mb_kilachand') : null;
  const b = cb.get(x, z, 'plain');
  b.box(x, PROM_Y + 0.5, z, 0.5, 1.0, 0.5, heading, C('#3b3a37'));
  b.box(x, PROM_Y + 1.6, z, 0.16, 1.2, 1.9, heading, C('#141414'));
  if (!item) return;
  for (const f of [0, Math.PI]) {
    const ry = heading + Math.PI / 2 + f;
    const ox = x + Math.sin(ry) * 0.09;
    const oz = z + Math.cos(ry) * 0.09;
    addSignQuad(cb.get(ox, oz, 'signBoard'), item, ox, PROM_Y + 1.6, oz, 1.8, 1.8 / item.aspect, ry);
  }
}

// ------------------------------------------------------------------ frontage

/**
 * Inland, along the footpath of the land-side carriageway: the compound
 * walls of the buildings (plastered, a railing on top), a gate with its
 * piers every so often, a gap at every street; palms and trees in the
 * front gardens behind.
 */
function frontage(ctx) {
  const { world, track, cb, rnd } = ctx;
  const N = track.N;
  const fr = {};
  const d = CROSS.walkEnd + 0.3;
  let run = 0;
  for (let i = 0; i < N; i += 3) {
    // (down Marine Drive, the Art Deco row's side: the southbound leg beside the other, clear of the corners)
    const zk = track.zones[track.zoneIndex[i]].kind;
    if (zk !== 'mdSB' || !track.twin?.[i] || !track.twin[(i + 3) % N]) {
      run = 0;
      continue;
    }
    if (track.mouth?.[i] & 1 || track.mouth?.[(i + 3) % N] & 1) {
      run = 0;
      continue;
    }
    const s = i * track.ds;
    track.frameAt(s + 1.5, fr);
    const x = fr.x - fr.rx * d;
    const z = fr.z - fr.rz * d;
    if (world.occ.get(x, z) >= 3) {
      run = 0;
      continue;
    }
    run++;
    // a gate: two piers and a dark steel gate between them, every 30-45 m
    if (run % 13 === 7) {
      const b = cb.get(x, z, 'plain');
      for (const o of [-2.0, 2.0]) b.box(x + fr.tx * o, FOOT + 1.05, z + fr.tz * o, 0.55, 2.1, 0.55, fr.heading, COMPOUND);
      b.box(x, FOOT + 0.8, z, 0.06, 1.5, 3.4, fr.heading, GATE);
      for (const o of [-2.0, 2.0]) b.box(x + fr.tx * o, FOOT + 2.18, z + fr.tz * o, 0.7, 0.16, 0.7, fr.heading, COMPOUND_TOP);
      continue;
    }
    const b = cb.get(x, z, 'stucco');
    b.box(x, FOOT + 0.55, z, 0.24, 1.1, 3.05, fr.heading, COMPOUND, { faces: '+x-x+y' });
    b.box(x, FOOT + 1.14, z, 0.3, 0.08, 3.05, fr.heading, COMPOUND_TOP, { faces: '+x-x+y' });
    // the railing on it
    const r = cb.get(x, z, 'plain');
    r.box(x, FOOT + 1.58, z, 0.04, 0.04, 3.05, fr.heading, GATE);
    for (const o of [-1.0, 0, 1.0]) r.box(x + fr.tx * o, FOOT + 1.38, z + fr.tz * o, 0.05, 0.48, 0.05, fr.heading, GATE);
    // a palm or a tree in the garden behind, now and then
    if (rnd() < 0.18) {
      const gx = x - fr.rx * 2.4;
      const gz = z - fr.rz * 2.4;
      if (world.occ.get(gx, gz) < 3) world.treeRequests.push({ type: rnd() < 0.55 ? 'palm' : 'round', x: gx, z: gz, lawn: true });
    }
    world.occ.markRect(x, z, 0.6, 3.2, fr.heading, 3);
  }
}

// --------------------------------------------------------------- buildings

// real heights (m) where the map has none or the wrong one (the buildings' own records)
const HEIGHTS = {
  'Air-India Building': 92, // 23 floors
  'Express Towers': 105, // 25 floors
  'Trident, Nariman-Point': 117, // 35 floors
  'The Oberoi': 72,
  'Hotel Marine Plaza': 25,
  'InterContinental Marine Drive, Mumbai': 30,
  'NCPA apartments': 74,
  'Jamshed Bhabha Theatre': 22,
  'Tata Theatre': 16,
  'Experimental Theatre': 12,
};
// their own looks: key (material), colour, and what they wear
const LOOKS = {
  // white vertical fins up a dark curtain of glass
  'Air-India Building': { key: 'glass', col: C('#56636e'), fins: { every: 2.6, col: C('#eceae4'), out: 0.55 } },
  'Express Towers': { key: 'concrete', col: C('#d7d1c4') },
  // a tall slab: every floor a ribbon of glass between pale bands
  'Trident, Nariman-Point': { key: 'concrete', col: C('#e8dccb'), ribbons: { floor: 3.3, band: 1.2, col: C('#f1ebdf') } },
  'The Oberoi': { key: 'concrete', col: C('#ebe5d8'), ribbons: { floor: 3.4, band: 1.4, col: C('#f5f1e8') } },
  // blue glass front banded in white (the drive, 12:40)
  'Hotel Marine Plaza': { key: 'glass', col: C('#3f74ad'), ribbons: { floor: 3.4, band: 0.7, col: C('#f2f2ee') } },
  'InterContinental Marine Drive, Mumbai': { key: 'glass', col: C('#7d8a93'), ribbons: { floor: 3.5, band: 0.9, col: C('#d9d4c8') } },
  'NCPA apartments': { key: 'concrete', col: C('#c9a888') },
  'Jamshed Bhabha Theatre': { key: 'concrete', col: C('#d6c9b4') },
  'Tata Theatre': { key: 'concrete', col: C('#d9cdb9') },
};
// the Art Deco row's paint
const DECO_TINTS = ['#efe3c4', '#f2e0a8', '#e8d2b0', '#f3ede2', '#ead2c3', '#dbe4d4', '#e2e1d9', '#f0d8a6', '#eadcc8', '#e6dccf'].map(C);
const BAND_WHITE = C('#f5f1e8');
const OFFICE_TINTS = ['#d9d3c6', '#cfc9bc', '#e2dccf', '#c7c1b4', '#dcd5c5'].map(C);

// where a street's first row is Art Deco (decoBuilding), and on which side of the lap
const FRONT_ROWS = { mdSB: -1, oval: 1, mdNB: 1 };

/**
 * Every building the map has near the lap (and the tall ones further off,
 * for the skyline over the water), from its real outline.
 */
function realBuildings(ctx) {
  const { world, track, geo, cb, rnd } = ctx;
  const occ = world.occ;
  if (!geo.buildings) return;
  const near = {};
  const inGrid = (x, z) => x > occ.minX + 2 && z > occ.minZ + 2 && x < occ.minX + occ.w * occ.cell - 2 && z < occ.minZ + occ.h * occ.cell - 2;
  for (const b of geo.buildings) {
    let P = b.pts;
    const n = P.length / 2;
    if (n < 3) continue;
    let x = 0;
    let z = 0;
    let area = 0;
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n;
      x += P[k * 2];
      z += P[k * 2 + 1];
      area += P[k * 2] * P[j * 2 + 1] - P[j * 2] * P[k * 2 + 1];
    }
    x /= n;
    z /= n;
    area = Math.abs(area) / 2;
    if (area < 20 || b.kind === 'roof' || b.kind === 'toilets' || b.kind === 'shed') continue;
    if (ctx.wall.inside(x, z)) continue;
    // nothing on the road or its footpaths (the far carriageway's too, beside a
    // median): an outline reaching in is moved back off it
    const nr = world.trackGrid.nearest(x, z, near);
    if (nr && nr.dist < 120) {
      let into = 0;
      for (let k = 0; k < n; k++) {
        const m = world.trackGrid.nearest(P[k * 2], P[k * 2 + 1], {});
        if (m) into = Math.max(into, (m.d > 0 && track.divided[m.i] ? CROSS.farWalkEnd : CROSS.walkEnd) + 1.2 - m.dist);
      }
      if (into > 7) continue;
      if (into > 0) {
        const i = nr.i;
        const sgn = nr.d < 0 ? -1 : 1;
        const ox = -track.tz[i] * sgn * into;
        const oz = track.tx[i] * sgn * into;
        const Q = new Float32Array(P.length);
        for (let k = 0; k < n; k++) {
          Q[k * 2] = P[k * 2] + ox;
          Q[k * 2 + 1] = P[k * 2 + 1] + oz;
        }
        P = Q;
        x += ox;
        z += oz;
      }
    }
    // (and off Marine Drive where it runs on past the lap: back from its land-side footpath)
    {
      let into = 0;
      let push = null;
      for (let k = 0; k < n; k++) {
        const m = ctx.extNear(P[k * 2], P[k * 2 + 1]);
        // (the land side reaches back to the other carriageway's footpath)
        if (!m || m.dd > CROSS.walkEnd) continue;
        const over = m.dd + CROSS.farWalkEnd + 1.2;
        if (over > into) [into, push] = [over, m.f];
      }
      if (into > 7) continue;
      if (into > 0) {
        const Q = new Float32Array(P.length);
        for (let k = 0; k < n; k++) {
          Q[k * 2] = P[k * 2] + push.rx * into;
          Q[k * 2 + 1] = P[k * 2 + 1] + push.rz * into;
        }
        P = Q;
        x += push.rx * into;
        z += push.rz * into;
      }
    }
    const tracked = inGrid(x, z);
    if (tracked) {
      let blocked = occ.get(x, z) >= 3;
      for (let k = 0; k < n && !blocked; k++) if (occ.get(P[k * 2], P[k * 2 + 1]) >= 3) blocked = true;
      if (blocked) continue;
    }
    const name = b.name;
    const floors = b.levels > 0 ? b.levels : area > 2500 ? 7 : area > 900 ? 6 : area > 300 ? 5 : area > 120 ? 3 : 2;
    const h = HEIGHTS[name] ?? (b.height > 0 && b.height < 400 ? b.height : floors * 3.35 + 1.2);
    const look = LOOKS[name];
    // the Victorian Gothic (by name, or where the layout says a street of it stands), the Rajabai Tower
    const her = HERITAGE[name] || (ctx.gothicAt(x, z) ? {} : null);
    if (TOWERS[name]) {
      rajabaiTower(ctx, x, z);
      if (tracked) markPoly(occ, ring2(P), 3);
      world.landmarks.push({ name, x, z });
      continue;
    }
    if (her && !look) {
      gothicBuilding(ctx, P, Math.max(h, 15), her, nr);
      if (tracked) markPoly(occ, ring2(P), 3);
      world.landmarks.push({ name: name || 'building', x, z });
      continue;
    }
    // the front row: right behind the land side's footpath, along Marine Drive proper
    const zone = nr ? track.zones[track.zoneIndex[nr.i]].kind : null;
    const side = nr && FRONT_ROWS[zone];
    const deep = nr && nr.d > 0 && track.divided[nr.i] ? CROSS.farWalkEnd - CROSS.walkEnd : 0;
    const front = !look && side && nr.dist < 40 + deep && Math.sign(nr.d) === side && h < 40;
    if (front) decoBuilding(ctx, P, h, name, nr);
    else if (look) namedBuilding(ctx, P, h, look);
    else if (h > 26) {
      const tint = OFFICE_TINTS[Math.floor(rnd() * OFFICE_TINTS.length)];
      prismOf(cb, P, h, 'concrete', tint, FACADE_TILE.concrete, rnd());
      for (let y = 3.3; y < h - 2; y += 6.6) ringBand(cb, P, y, 0.22, tint.clone().multiplyScalar(0.86), 0.32);
      roofTop(ctx, P, h, tint);
    } else {
      // the streets behind: older blocks, Deco and after, plainer than the sea front
      const tint = DECO_TINTS[Math.floor(rnd() * DECO_TINTS.length)].clone().multiplyScalar(0.97);
      prismOf(cb, P, h, 'deco', tint, FACADE_TILE.deco, rnd());
      for (let y = 4.0; y < h - 1.5; y += 3.4) ringBand(cb, P, y, 0.16, BAND_WHITE, 0.5);
      roofTop(ctx, P, h, tint);
    }
    if (tracked) {
      const ring = [];
      for (let k = 0; k < n; k++) ring.push([P[k * 2], P[k * 2 + 1]]);
      markPoly(occ, ring, 3);
    }
    world.landmarks.push({ name: name || 'building', x, z });
  }
}

/** The outline's edges with their outward normals: [ax, az, bx, bz, nx, nz, len]. */
function edgesOf(P) {
  const n = P.length / 2;
  let area = 0;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    area += P[k * 2] * P[j * 2 + 1] - P[j * 2] * P[k * 2 + 1];
  }
  const s = area > 0 ? 1 : -1;
  const out = [];
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    const ax = P[k * 2];
    const az = P[k * 2 + 1];
    const bx = P[j * 2];
    const bz = P[j * 2 + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.3) continue;
    out.push([ax, az, bx, bz, (s * (bz - az)) / L, (-s * (bx - ax)) / L, L]);
  }
  return out;
}

/**
 * One of Marine Drive's Art Deco houses: plastered walls with deep steel
 * windows, a balcony slab and its solid parapet at every floor along the
 * faces towards the sea (wrapping round the corners, as theirs do), a
 * stair fin rising over the roof on the main front with a strip of glass up
 * it and a mast on top, the name up there in Deco letters, an entrance
 * canopy, the roof's parapet, tanks and stair room.
 */
function decoBuilding(ctx, P, h, name, nr) {
  const { cb, rnd, track, atlas } = ctx;
  const tint = DECO_TINTS[Math.floor(rnd() * DECO_TINTS.length)];
  const accent = rnd() < 0.5 ? BAND_WHITE : tint.clone().multiplyScalar(0.9);
  prismOf(cb, P, h, 'deco', tint, FACADE_TILE.deco, rnd());
  // which faces look at the road (and the sea beyond it)
  const i = nr.i;
  const E = edgesOf(P);
  const facing = E.filter(([ax, az, bx, bz, nx, nz]) => {
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    const tx = track.x[i] - mx;
    const tz = track.z[i] - mz;
    const L = Math.hypot(tx, tz) || 1;
    return (nx * tx + nz * tz) / L > 0.25;
  });
  const ground = 4.0;
  const floorH = 3.4;
  const out = 1.05 + rnd() * 0.3;
  const solid = rnd() < 0.7;
  for (let y = ground; y < h - 2.2; y += floorH) {
    for (const [ax, az, bx, bz, nx, nz, L] of facing) {
      const mx = (ax + bx) / 2 + (nx * out) / 2;
      const mz = (az + bz) / 2 + (nz * out) / 2;
      const ry = Math.atan2(nx, nz);
      const B = cb.get(mx, mz, 'plain');
      // the slab, run past the edge's ends so neighbouring faces meet round a corner
      B.box(mx, y, mz, L + out * 1.4, 0.17, out, ry, accent, { faces: '+z+y-y+x-x' });
      // its parapet: solid, or a rail on posts
      const px = (ax + bx) / 2 + nx * (out - 0.05);
      const pz = (az + bz) / 2 + nz * (out - 0.05);
      if (solid) B.box(px, y + 0.55, pz, L + out * 1.4, 0.95, 0.1, ry, accent, { faces: '+z-z+y+x-x' });
      else {
        B.box(px, y + 0.98, pz, L + out * 1.4, 0.06, 0.06, ry, GATE);
        B.box(px, y + 0.24, pz, L + out * 1.4, 0.3, 0.08, ry, accent);
      }
    }
  }
  // the main front: its longest face to the road
  const main = facing.slice().sort((a, b) => b[6] - a[6])[0];
  if (main) {
    const [ax, az, bx, bz, nx, nz, L] = main;
    const ry = Math.atan2(nx, nz);
    const fx = (ax + bx) / 2;
    const fz = (az + bz) / 2;
    // the stair fin, standing out of the front and over the roof
    const finH = h + 2.6 + rnd() * 2;
    const fw = Math.min(3.2, L * 0.25);
    const gx = fx + nx * 0.45;
    const gz = fz + nz * 0.45;
    const F = cb.get(gx, gz, 'plain');
    F.box(gx, finH / 2, gz, fw, finH, 0.9 + out, ry, accent.clone().multiplyScalar(1.02));
    // the glass strip up it
    const sx = gx + nx * (0.46 + out / 2);
    const sz = gz + nz * (0.46 + out / 2);
    F.box(sx, (ground + finH - 1.4) / 2, sz, fw * 0.36, finH - 1.4 - ground, 0.06, ry, GLASS_DARK);
    // stepped crown and a mast
    F.box(gx, finH + 0.35, gz, fw * 0.7, 0.7, 0.7 + out * 0.6, ry, accent);
    if (rnd() < 0.6) F.box(gx, finH + 0.7 + 2.0, gz, 0.1, 4.0, 0.1, ry, C('#55595e'));
    // the entrance canopy at its foot
    F.box(fx + nx * 1.1, 3.4, fz + nz * 1.1, Math.min(5, L * 0.4), 0.16, 2.2, ry, accent);
    // the name, near the top of the front, in Deco letters
    const key = name && marineNameKey(name);
    if (key && atlas.items.has(key)) {
      const item = atlas.get(key);
      const w = Math.min(L * 0.5, 7.5);
      const off = Math.max(0, L * 0.25);
      // (beside the fin, on the wall)
      const tx = (bx - ax) / L;
      const tz = (bz - az) / L;
      const ox = fx + tx * (off + fw / 2 + 0.5) + nx * 0.08;
      const oz = fz + tz * (off + fw / 2 + 0.5) + nz * 0.08;
      addSignQuad(cb.get(ox, oz, 'signCut'), item, ox, h - 1.3, oz, w, w / item.aspect, ry);
    }
  }
  ringBand(cb, P, h + 0.45, 0.9, accent, 0.12);
  roofTop(ctx, P, h, tint);
}

/** A sign key for a building's name (signs.js MARINE_NAMES). */
export const marineNameKey = (name) => 'mdn_' + name.toLowerCase().replace(/[^a-z0-9]+/g, '_');

/** A named tower or hotel in its own looks. */
function namedBuilding(ctx, P, h, look) {
  const { cb, rnd } = ctx;
  const tile = FACADE_TILE[look.key] || FACADE_TILE.concrete;
  prismOf(cb, P, h, look.key, look.col, tile, rnd());
  if (look.ribbons) for (let y = 0; y < h - 1; y += look.ribbons.floor) ringBand(cb, P, y + look.ribbons.band / 2, look.ribbons.band, look.ribbons.col, 0.28);
  if (look.fins) {
    for (const [ax, az, bx, bz, nx, nz, L] of edgesOf(P)) {
      if (L < 6) continue;
      const k = Math.floor(L / look.fins.every);
      for (let j = 1; j < k; j++) {
        const t = j / k;
        const x = ax + (bx - ax) * t + nx * look.fins.out * 0.5;
        const z = az + (bz - az) * t + nz * look.fins.out * 0.5;
        cb.get(x, z, 'plain').box(x, h / 2 + 1, z, 0.3, h - 2, look.fins.out, Math.atan2(nx, nz), look.fins.col, { faces: '+x-x+z+y' });
      }
    }
  }
  ringBand(cb, P, h + 0.5, 1.0, look.col.clone().lerp(BAND_WHITE, 0.5), 0.14);
  roofTop(ctx, P, h, look.col);
}

/** The roof's life: a stair room, black water tanks. */
function roofTop(ctx, P, h, tint) {
  const { cb, rnd } = ctx;
  const n = P.length / 2;
  let x = 0;
  let z = 0;
  for (let k = 0; k < n; k++) {
    x += P[k * 2];
    z += P[k * 2 + 1];
  }
  x /= n;
  z /= n;
  if (!inside(P, x, z) || edgeDist(P, x, z) < 3) return;
  const b = cb.get(x, z, 'plain');
  b.box(x, h + 1.3, z, 3.2, 2.6, 3.4, 0, tint.clone().multiplyScalar(0.94));
  if (rnd() < 0.8) {
    const tx = x + 3.2;
    const tz = z + 0.5;
    if (inside(P, tx, tz) && edgeDist(P, tx, tz) > 1.4) b.box(tx, h + 0.8, tz, 1.4, 1.6, 1.4, 0, C('#202226'));
  }
}

/** Walls round an outline (flat [x, z, ...]) to height h, and its roof. */
function prismOf(cb, P, h, key, col, tile, uOff) {
  const n = P.length / 2;
  let area = 0;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    area += P[k * 2] * P[j * 2 + 1] - P[j * 2] * P[k * 2 + 1];
  }
  // (walked so that every wall faces out: see cpReal.js)
  const keep = area < 0;
  let u = uOff * tile[0];
  for (let k = 0; k < n; k++) {
    const i0 = keep ? k : n - 1 - k;
    const i1 = keep ? (k + 1) % n : (n - 2 - k + n) % n;
    const ax = P[i0 * 2];
    const az = P[i0 * 2 + 1];
    const bx = P[i1 * 2];
    const bz = P[i1 * 2 + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.05) continue;
    const B = cb.get((ax + bx) / 2, (az + bz) / 2, key);
    const u0 = u / tile[0];
    const u1 = (u + L) / tile[0];
    B.quad([ax, 0, az], [bx, 0, bz], [bx, h, bz], [ax, h, az], [u0, 0, u1, 0, u1, h / tile[1], u0, h / tile[1]], col);
    u += L;
  }
  const contour = [];
  for (let k = 0; k < n; k++) contour.push(new THREE.Vector2(P[k * 2], P[k * 2 + 1]));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  let cx = 0;
  let cz = 0;
  for (let k = 0; k < n; k++) {
    cx += P[k * 2];
    cz += P[k * 2 + 1];
  }
  const R = cb.get(cx / n, cz / n, 'plain');
  const roof = col.clone().multiplyScalar(0.8);
  for (const [a, b2, c] of tris) {
    const pa = contour[a];
    const pb = contour[b2];
    const pc = contour[c];
    const upward = (pb.x - pa.x) * (pc.y - pa.y) - (pc.x - pa.x) * (pb.y - pa.y) < 0;
    const [q0, q1] = upward ? [pb, pc] : [pc, pb];
    R.note();
    const base = R.count;
    R.vert(pa.x, h, pa.y, 0, 1, 0, 0, 0, roof);
    R.vert(q0.x, h, q0.y, 0, 1, 0, 0, 0, roof);
    R.vert(q1.x, h, q1.y, 0, 1, 0, 0, 0, roof);
    R.idx.push(base, base + 1, base + 2);
  }
}

/** A band round an outline at height y (a slab's edge, a parapet), standing `out` proud. */
function ringBand(cb, P, y, th, col, out = 0.08, key = 'plain') {
  for (const [ax, az, bx, bz, nx, nz, L] of edgesOf(P)) {
    const mx = (ax + bx) / 2 + nx * out;
    const mz = (az + bz) / 2 + nz * out;
    // (no end faces: the bands overlap round every corner)
    cb.get(mx, mz, key).box(mx, y, mz, L + out * 2, th, out * 2 + 0.05, Math.atan2(nx, nz), col, { faces: '+z+y-y' });
  }
}

function inside(P, x, z) {
  let c = false;
  const n = P.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = P[i * 2];
    const zi = P[i * 2 + 1];
    const xj = P[j * 2];
    const zj = P[j * 2 + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

function edgeDist(P, x, z) {
  let best = Infinity;
  const n = P.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = P[i * 2];
    const az = P[i * 2 + 1];
    const dx = P[j * 2] - ax;
    const dz = P[j * 2 + 1] - az;
    const L2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/** Mark a polygon's whole area in the occupancy grid. */
function markPoly(occ, ring, v) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of ring) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  const flat = ring.flat();
  for (let z = z0; z <= z1; z += occ.cell * 0.5) {
    for (let x = x0; x <= x1; x += occ.cell * 0.5) if (inside(flat, x, z) || edgeDist(flat, x, z) < 1) occ.markPoint(x, z, v);
  }
}

// -------------------------------------------------------------- the heritage

// Bombay's Victorian Gothic, by name on the map (the rest of it: layout.mumbai.gothic)
const HERITAGE = {
  'Western Railways Headquarters': { dome: 44 },
  'Public Works Department': {},
  'मुंबई शहर दिवाणी व सत्र न्यायालय': { tower: 14 }, // the Old Secretariat, now the City Civil and Sessions Court
  'एल्फिन्स्टन कॉलेज': { tower: 9 }, // Elphinstone College
};
// (the University's clock tower: built whole, its own way)
const TOWERS = { 'राजाबाई घड्याळ टॉवर': 'rajabai' };
const STONE = ['#e2cfa2', '#dccaa0', '#d8c59c', '#e4d3a6', '#d3c09a'].map(C);
const BASALT = C('#7b8582');
const STONE_TRIM = C('#efe3c4');
const SLATE = C('#5e6064');
const ring2 = (P) => {
  const out = [];
  for (let k = 0; k < P.length; k += 2) out.push([P[k], P[k + 1]]);
  return out;
};
const _gm = new THREE.Matrix4();
const _gq = new THREE.Quaternion();
const _ge = new THREE.Euler();
const _gv = new THREE.Vector3();
const _gs = new THREE.Vector3(1, 1, 1);
let GOTHIC_GEO = null;
function gothicGeometry() {
  if (GOTHIC_GEO) return GOTHIC_GEO;
  const strip = (g) => {
    g.deleteAttribute('uv');
    return g;
  };
  // a gable: an equilateral prism, a corner up (60 degrees: Gothic pitch), 1 m deep
  const gable = strip(new THREE.CylinderGeometry(1, 1, 1, 3, 1));
  gable.rotateX(-Math.PI / 2);
  GOTHIC_GEO = {
    gable,
    turret: strip(new THREE.CylinderGeometry(1, 1, 1, 8, 1)),
    cone: strip(new THREE.CylinderGeometry(0, 1, 1, 8, 1)),
    drum: strip(new THREE.CylinderGeometry(1, 1, 1, 12, 1)),
    dome: strip(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
    disc: strip(new THREE.CylinderGeometry(1, 1, 1, 16, 1)),
  };
  return GOTHIC_GEO;
}
/** A shape from gothicGeometry at (x, y, z), turned ry, scaled. */
function put(b, geo, x, y, z, ry, sx, sy, sz, col, rx = 0) {
  _ge.set(rx, ry, 0, 'YXZ');
  _gq.setFromEuler(_ge);
  _gm.compose(_gv.set(x, y, z), _gq, _gs.set(sx, sy, sz));
  b.addGeometry(geo, _gm, col);
}

/**
 * One of the Gothic piles (the Oval's east side, Churchgate's): stone walls
 * with the lancets in their arches, a basalt string course, the cornice and
 * its parapet; along the faces towards the lap, steep gables with finials, a
 * turret with a slate cone at each end; and (spec) a tower over the middle of
 * the main front, or a dome on a drum.
 */
function gothicBuilding(ctx, P, h, spec, nr) {
  const { cb, rnd, track } = ctx;
  const G = gothicGeometry();
  const tint = STONE[Math.floor(rnd() * STONE.length)];
  prismOf(cb, P, h, 'gothic', tint, FACADE_TILE.gothic, rnd());
  ringBand(cb, P, 4.45, 0.4, BASALT, 0.1);
  ringBand(cb, P, h - 0.25, 0.5, STONE_TRIM, 0.3);
  ringBand(cb, P, h + 0.55, 1.1, tint.clone().multiplyScalar(1.03), 0.12);
  // the faces that look at the lap
  const E = edgesOf(P);
  // (towards the lap's nearest point: across the Oval, for its far side)
  let i = nr?.i;
  if (i == null) {
    const pj = { index: 0, s: 0, d: 0, y: 0 };
    track.project(P[0], P[1], -1, pj);
    i = pj.index;
  }
  const tx = track.x[i];
  const tz = track.z[i];
  const facing = E.filter(([ax, az, bx, bz, nx, nz]) => {
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    const L = Math.hypot(tx - mx, tz - mz) || 1;
    return (nx * (tx - mx) + nz * (tz - mz)) / L > 0.2;
  });
  const roofY = h + 1.1;
  const b = cb.get(P[0], P[1], 'plain');
  for (const [ax, az, bx, bz, nx, nz, L] of facing) {
    if (L < 8) continue;
    const ry = Math.atan2(nx, nz);
    const ex = (bx - ax) / L;
    const ez = (bz - az) / L;
    const n = Math.max(1, Math.floor(L / 13));
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n;
      const r = Math.min(3.4, (L / n) * 0.3);
      const gx = ax + ex * L * t - nx * 0.4;
      const gz = az + ez * L * t - nz * 0.4;
      put(b, G.gable, gx, roofY + r / 2, gz, ry, r, r, 1.6, tint);
      b.box(gx + nx * 0.4, roofY + r * 1.5 + 0.6, gz + nz * 0.4, 0.22, 1.3, 0.22, ry, STONE_TRIM);
    }
    // turrets at its two ends
    for (const [cx, cz] of [[ax, az], [bx, bz]]) {
      const ox = cx - nx * 0.6 - ex * 0;
      const oz = cz - nz * 0.6;
      put(b, G.turret, ox, h - 1.5, oz, 0, 1.25, 8, 1.25, tint.clone().multiplyScalar(0.97));
      put(b, G.cone, ox, h + 4.3, oz, 0, 1.55, 3.6, 1.55, SLATE);
    }
  }
  // the main front: its longest face to the lap
  const main = facing.slice().sort((p, q) => q[6] - p[6])[0];
  if (main && (spec.tower || spec.dome)) {
    const [ax, az, bx, bz, nx, nz] = main;
    const ry = Math.atan2(nx, nz);
    const fx = (ax + bx) / 2;
    const fz = (az + bz) / 2;
    if (spec.tower) {
      const w = 7.5;
      const top = h + spec.tower;
      const cx = fx - nx * (w / 2 - 0.4);
      const cz = fz - nz * (w / 2 - 0.4);
      cb.get(cx, cz, 'gothic').box(cx, (top + 0) / 2, cz, w, top, w, ry, tint, { tile: FACADE_TILE.gothic, faces: '+x-x+z-z' });
      ringBand(cb, square(cx, cz, w, ry), top - 0.3, 0.6, STONE_TRIM, 0.3);
      // the belfry's pyramid cap, pinnacles at its corners
      put(b, G.cone, cx, top + 3.4, cz, ry + Math.PI / 4, w * 0.74, 6.8, w * 0.74, SLATE);
      for (const [px, pz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const qx = cx + (px * Math.cos(ry) + pz * Math.sin(ry)) * (w / 2);
        const qz = cz + (-px * Math.sin(ry) + pz * Math.cos(ry)) * (w / 2);
        put(b, G.cone, qx, top + 1.6, qz, 0, 0.45, 3.2, 0.45, tint);
      }
    }
    if (spec.dome) {
      const R = 6.2;
      const cx = fx - nx * (R + 1.5);
      const cz = fz - nz * (R + 1.5);
      const drumTop = spec.dome - R * 1.25 - 4;
      put(b, G.drum, cx, (h + drumTop) / 2, cz, 0, R, drumTop - h, R, tint);
      ringBand(cb, (() => {
        const Q = [];
        for (let k = 0; k < 12; k++) Q.push(cx + Math.cos((k / 12) * Math.PI * 2) * R, cz + Math.sin((k / 12) * Math.PI * 2) * R);
        return Q;
      })(), drumTop - 0.3, 0.7, STONE_TRIM, 0.25);
      put(b, G.dome, cx, drumTop, cz, 0, R * 1.02, R * 1.25, R * 1.02, C('#7e8c86'));
      put(b, G.drum, cx, drumTop + R * 1.25 + 1.1, cz, 0, 0.9, 2.2, 0.9, tint);
      put(b, G.cone, cx, drumTop + R * 1.25 + 3.4, cz, 0, 0.5, 2.4, 0.5, C('#b89a52'));
    }
  }
}

/**
 * The Rajabai Tower (the University's clock tower, 85 m): a square shaft of
 * buff stone in three stages, each narrower, buttressed at the corners; the
 * clock stage with a dial on every face; an octagonal lantern ringed with
 * pinnacles; the spire and its finial.
 */
function rajabaiTower(ctx, x, z) {
  const { cb } = ctx;
  const G = gothicGeometry();
  const tint = C('#d9c597');
  const ry = 0.08; // (square to the Oval)
  const stages = [[0, 30, 10], [30, 49, 8.6], [49, 60, 7.4]];
  for (const [y0, y1, w] of stages) {
    cb.get(x, z, 'gothic').box(x, (y0 + y1) / 2, z, w, y1 - y0, w, ry, tint, { tile: [12, 13.5], faces: '+x-x+z-z' });
    ringBand(cb, square(x, z, w, ry), y1 - 0.3, 0.6, STONE_TRIM, 0.35);
    // buttresses up its corners
    for (const [px, pz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const [qx, qz] = turn(x, z, px * w / 2, pz * w / 2, ry);
      cb.get(qx, qz, 'plain').box(qx, (y0 + y1) / 2, qz, 1.0, y1 - y0, 1.0, ry, tint.clone().multiplyScalar(0.95));
      cb.get(qx, qz, 'plain').box(qx, y1 + 1.3, qz, 0.5, 2.6, 0.5, ry, tint);
    }
  }
  // the clock: a dial on each face of the top stage
  const b = cb.get(x, z, 'plain');
  for (let k = 0; k < 4; k++) {
    const a = ry + (k * Math.PI) / 2;
    const dx = Math.sin(a) * (7.4 / 2 + 0.06);
    const dz = Math.cos(a) * (7.4 / 2 + 0.06);
    put(b, G.disc, x + dx * 0.995, 54.5, z + dz * 0.995, a, 2.4, 0.1, 2.4, C('#2f2a24'), Math.PI / 2);
    put(b, G.disc, x + dx * 1.01, 54.5, z + dz * 1.01, a, 2.1, 0.12, 2.1, C('#f4efe2'), Math.PI / 2);
  }
  // the octagonal lantern, its pinnacles, the spire
  put(b, G.turret, x, 66, z, ry, 3.3, 12, 3.3, tint);
  for (let k = 0; k < 8; k++) {
    const a = ry + (k / 8) * Math.PI * 2;
    put(b, G.cone, x + Math.sin(a) * 3.5, 73.2, z + Math.cos(a) * 3.5, 0, 0.35, 3.4, 0.35, tint);
  }
  put(b, G.cone, x, 78, z, ry, 3.2, 12, 3.2, C('#8a8f8e'));
  b.box(x, 85, z, 0.16, 2.4, 0.16, 0, C('#b89a52'));
}
const turn = (x, z, lx, lz, ry) => [x + lx * Math.cos(ry) + lz * Math.sin(ry), z - lx * Math.sin(ry) + lz * Math.cos(ry)];
const square = (x, z, w, ry) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, c]) => turn(x, z, (a * w) / 2, (c * w) / 2, ry));

/**
 * The stadiums' stands (Brabourne's beside Veer Nariman Road, Wankhede's
 * past the Art Deco row) and the stations' halls (Churchgate): from their
 * real outlines, which the map keeps apart from the blocks. A stand: its
 * concrete back wall, the roof's slab overhanging all round, floodlight
 * masts at its corners. Churchgate: the Western Railway's offices over the
 * concourse, and the long roof over the platforms.
 */
function venues(ctx) {
  const { world, geo, cb, rnd } = ctx;
  const occ = world.occ;
  for (const v of geo.venues || []) {
    const P = v.pts;
    const n = P.length / 2;
    if (n < 3) continue;
    let x = 0;
    let z = 0;
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (let k = 0; k < n; k++) {
      x += P[k * 2];
      z += P[k * 2 + 1];
      x0 = Math.min(x0, P[k * 2]);
      x1 = Math.max(x1, P[k * 2]);
      z0 = Math.min(z0, P[k * 2 + 1]);
      z1 = Math.max(z1, P[k * 2 + 1]);
    }
    x /= n;
    z /= n;
    if (ctx.wall.inside(x, z)) continue;
    let blocked = false;
    for (let k = 0; k < n && !blocked; k++) if (occ.get(P[k * 2], P[k * 2 + 1]) >= 3 || world.trackGrid.onRoad(P[k * 2], P[k * 2 + 1], 0.5)) blocked = true;
    if (blocked) continue;
    if (v.kind === 'stadium') {
      const h = v.levels > 0 ? v.levels * 4.2 : 15;
      prismOf(cb, P, h, 'concrete', C('#e4ded2'), FACADE_TILE.concrete, rnd());
      ringBand(cb, P, h + 0.35, 0.5, C('#d0ccc4'), 2.4);
      ringBand(cb, P, 3.6, 0.3, C('#2f6f9f'), 0.08);
      // floodlight masts (a big stand's): at the ends of its long axis
      if ((x1 - x0) * (z1 - z0) > 6000) {
        const long = x1 - x0 > z1 - z0;
        for (const s of [-1, 1]) {
          const mx = long ? (s < 0 ? x0 - 3 : x1 + 3) : x;
          const mz = long ? z : s < 0 ? z0 - 3 : z1 + 3;
          floodlight(ctx, mx, mz, 46);
        }
      }
    } else {
      // the concourse building, or the platforms' long roof
      const tall = v.levels >= 6;
      const h = tall ? v.levels * 3.4 : 9;
      prismOf(cb, P, h, tall ? 'concrete' : 'plain', tall ? C('#ddd6c8') : C('#9aa0a6'), FACADE_TILE.concrete, rnd());
      ringBand(cb, P, h + 0.3, 0.6, tall ? C('#2a5fa0') : C('#7d838a'), tall ? 0.2 : 1.6);
      if (tall) roofTop(ctx, P, h, C('#ddd6c8'));
    }
    const ring = ring2(P);
    markPoly(occ, ring, 3);
    world.landmarks.push({ name: v.name || v.kind, x, z });
  }
}

/** A floodlight mast: a tapering steel shaft, a bank of lamps tilted down at the top. */
function floodlight(ctx, x, z, H) {
  const b = ctx.cb.get(x, z, 'plain');
  const steel = C('#b9bec4');
  b.box(x, H * 0.25, z, 1.3, H * 0.5, 1.3, 0, steel);
  b.box(x, H * 0.72, z, 0.8, H * 0.46, 0.8, 0, steel);
  b.box(x, H + 1.6, z, 6.5, 4.4, 0.7, 0.3, C('#2b2e33'));
  b.box(x + 0.25, H + 1.6, z + 0.25, 6.0, 3.9, 0.2, 0.3, C('#f2f0e6'));
}

/**
 * The Oval Maidan on a match day: pitches rolled hard and brown in the
 * grass, and the games on them (a batsman, a bowler, the fielders about).
 */
function ovalCricket(ctx) {
  const { world, track, geo } = ctx;
  const o = track.layout.geo.origin;
  const at = track.layout.mumbai?.cricket;
  if (!at) return;
  const [cx, cz] = [at[0] - o[0], at[1] - o[1]];
  // the maidan: the park ring round that point
  let ring = null;
  for (const g of geo.green || []) {
    if (g.kind !== 'park') continue;
    if (inside(g.pts, cx, cz)) {
      ring = g.pts;
      break;
    }
  }
  if (!ring) return;
  const rnd = mulberry32(1897);
  ctx.crowd ||= new Crowd({ lite: world.lite, seed: 9301 });
  const cb = ctx.cb;
  const pitches = [];
  for (let tries = 0; tries < 400 && pitches.length < (world.lite ? 5 : 9); tries++) {
    const x = cx + (rnd() - 0.5) * 140;
    const z = cz + (rnd() - 0.5) * 600;
    if (!inside(ring, x, z) || edgeDist(ring, x, z) < 22) continue;
    if (pitches.some(([px, pz]) => Math.hypot(px - x, pz - z) < 45)) continue;
    pitches.push([x, z]);
  }
  for (const [x, z] of pitches) {
    const ry = (rnd() - 0.5) * 0.3;
    cb.get(x, z, 'plain').box(x, PARK_TOP + 0.01, z, 3.1, 0.04, 20.1, ry, C('#b59a6a'), { faces: '+y' });
    // the stumps at either end
    for (const e of [-1, 1]) {
      const [sx, sz] = turn(x, z, 0, e * 10.06, ry);
      for (const o2 of [-0.11, 0, 0.11]) {
        const [qx, qz] = turn(sx, sz, o2, 0, ry);
        cb.get(qx, qz, 'plain').box(qx, PARK_TOP + 0.36, qz, 0.04, 0.71, 0.04, ry, C('#efe7d2'));
      }
    }
    // the game: batsman and runner at the far end, the bowler at this one, fielders round
    const pd = mulberry32(Math.round(x * 13 + z));
    const people = [[0, 9.0, 1], [0.9, -11.5, 0], [0, -14, 0]];
    for (let k = 0; k < 6 + Math.floor(pd() * 4); k++) {
      const a = pd() * Math.PI * 2;
      const r = 18 + pd() * 30;
      people.push([Math.cos(a) * r, Math.sin(a) * r, 0]);
    }
    for (const [lx, lz] of people) {
      const [px, pz] = turn(x, z, lx, lz, ry);
      if (!inside(ring, px, pz)) continue;
      ctx.crowd.add(px, PARK_TOP, pz, ry + Math.atan2(-lx, -lz) + (pd() - 0.5) * 0.6, 1, { clip: pd() < 0.8 ? 'idle' : 'talk' });
    }
  }
}
const PARK_TOP = -0.04; // (a park's grass: streets.js PARK_Y, a touch over it)

// ------------------------------------------------------------- bus shelters

/**
 * Where the map has a bus stop by the road: a shelter on the footpath (on
 * Marine Drive's sea side, out on the promenade past the far carriageway),
 * steel and a curved roof, a bench, the board, people waiting.
 */
function busShelters(ctx) {
  const { world, track, geo, cb, atlas } = ctx;
  const pj = { index: 0, s: 0, d: 0, y: 0 };
  const placed = [];
  for (const st of geo.busStops || []) {
    track.project(st.x, st.z, -1, pj);
    const i = pj.index;
    if (track.elevated[i] || track.sunk?.[i]) continue;
    const side = pj.d < 0 ? -1 : 1;
    const zone = track.zones[track.zoneIndex[i]].kind;
    if (side > 0 && track.twin?.[i]) continue; // (the median: the lap's other leg has the stop)
    const divided = side > 0 && track.divided[i];
    // on Marine Drive's sea side: out on the promenade; beside a median: the far footpath; else the near one
    const seaSide = side < 0 && zone === 'mdNB';
    const reach = divided ? CROSS.farWalkEnd + 2 : seaSide ? CROSS.walkEnd + 8 : CROSS.walkEnd + 6;
    if (Math.abs(pj.d) > reach) continue;
    if (placed.some((s) => Math.abs(track.deltaS(s, pj.s)) < 60)) continue;
    // (the frame turned to put the stop on its left, the way the shelter is built)
    const t = track.frameAt(pj.s, {});
    const f = side < 0 ? t : { x: t.x, z: t.z, tx: -t.tx, tz: -t.tz, rx: -t.rx, rz: -t.rz, heading: t.heading + Math.PI };
    const d = seaSide ? CROSS.walkEnd + 2.4 : (divided ? CROSS.farWalkEnd : CROSS.walkEnd) - 1.3;
    const x = f.x - f.rx * d;
    const z = f.z - f.rz * d;
    if (world.occ.get(x, z) >= 3 && !seaSide) continue;
    if (ctx.wall.inside(x, z)) continue;
    placed.push(pj.s);
    const ry = Math.atan2(f.rx, f.rz); // (its open front to the road)
    const L = 7.5;
    const b = cb.get(x, z, 'plain');
    // the posts behind, the back panel, the bench
    for (const o of [-L / 2 + 0.3, 0, L / 2 - 0.3]) b.box(x + f.tx * o - f.rx * 0.9, FOOT + 1.4, z + f.tz * o - f.rz * 0.9, 0.12, 2.8, 0.12, f.heading, STEEL);
    b.box(x - f.rx * 0.95, FOOT + 1.2, z - f.rz * 0.95, 0.05, 1.7, L - 0.4, f.heading, C('#9fb3bf'));
    b.box(x - f.rx * 0.45, FOOT + 0.45, z - f.rz * 0.45, 0.5, 0.08, L - 1.2, f.heading, STEEL);
    // the curved roof, in three planes
    for (const [o, y] of [[-0.9, 2.78], [0, 2.9], [0.8, 2.82]]) b.box(x + f.rx * o, FOOT + y, z + f.rz * o, 1.0, 0.08, L, f.heading, C('#dfe3e6'));
    const item = atlas.items.has('bus_stop_mumbai') ? atlas.get('bus_stop_mumbai') : null;
    if (item) {
      const sx = x + f.tx * (L / 2 + 0.4);
      const sz = z + f.tz * (L / 2 + 0.4);
      b.box(sx, FOOT + 1.4, sz, 0.08, 2.8, 0.08, f.heading, STEEL);
      addSignQuad(cb.get(sx, sz, 'signBoard'), item, sx, FOOT + 2.6, sz, 1.4, 1.4 / item.aspect, ry, null, true);
    }
    world.occ.markRect(x, z, 3, L + 1, f.heading, 3);
    world.gatherings.push([x, z]);
    // people waiting
    ctx.crowd ||= new Crowd({ lite: world.lite, seed: 9301 });
    const pd = mulberry32(Math.round(pj.s));
    for (let k = 0; k < 3; k++) {
      const o = (pd() - 0.5) * L * 0.7;
      const px = x + f.tx * o + f.rx * 0.9;
      const pz = z + f.tz * o + f.rz * 0.9;
      ctx.crowd.add(px, FOOT, pz, f.heading + Math.PI + (pd() - 0.5) * 0.8, 1, { clip: pd() < 0.5 ? 'idle' : 'phone' });
    }
  }
}

// ------------------------------------------------------------- promenade life

/**
 * People out on the promenade: at the wall looking out to sea, in twos and
 * threes, on their phones, talking; a few on the promenade itself. Their own
 * dice (online, every browser builds the same street; see Crowd). Thinner
 * out past the lap (seen from further off).
 */
function promenadePeople(ctx) {
  const { world } = ctx;
  const { F, D, runs } = ctx.wall;
  ctx.crowd ||= new Crowd({ lite: world.lite, seed: 9301 });
  const pd = mulberry32(2207);
  const base = CROSS.walkEnd;
  for (const [k0, n] of runs) {
    for (let k = k0 + 3; k < k0 + n - 3; ) {
      const f = F[k];
      const far = f.ext && (f.u > MARINE_SPINE.length + 150 || f.u < MARINE_SPINE.at_.airIndia - 150);
      k += (far ? 14 : 6) + Math.floor(pd() * (far ? 8 : 5));
      const d = D[k];
      if (!(d - WALL_T - base >= 3)) continue; // (no room on a narrow stretch)
      const group = 1 + Math.floor(pd() * 3);
      const atWall = pd() < 0.72;
      for (let g = 0; g < group; g++) {
        const along = (g - (group - 1) / 2) * (0.7 + pd() * 0.3);
        const out = atWall ? d - WALL_T - 0.45 - pd() * 0.25 : base + 1.2 + pd() * (d - WALL_T - base - 2.4);
        const x = f.x - f.rx * out + f.tx * along;
        const z = f.z - f.rz * out + f.tz * along;
        // at the wall they face the sea; out on the promenade, each other or along it
        const sea = Math.atan2(-f.rx, -f.rz);
        const ry = atWall ? sea + (pd() - 0.5) * 0.6 : f.heading + (pd() < 0.5 ? 0 : Math.PI) + (pd() - 0.5) * 0.9;
        const r = pd();
        const clip = r < 0.45 ? 'idle' : r < 0.65 ? 'phone' : r < 0.85 ? 'talk' : 'folded';
        ctx.crowd.add(x, FOOT, z, ry, 1, { clip });
      }
    }
  }
}

// ------------------------------------------------------------------- signs

/**
 * Street signs as Mumbai has them: blue name boards on posts at the road's
 * ends and junctions, in English and Marathi.
 */
function streetSigns(ctx) {
  const { track, cb, atlas, world } = ctx;
  const signs = track.layout.mumbai?.signs || [];
  for (const sg of signs) {
    if (!atlas.items.has(sg.key)) continue;
    const item = atlas.get(sg.key);
    const s = track.cpS[sg.at[0]] + sg.at[1];
    const f = track.frameAt(s, {});
    const d = -(CROSS.HW + CROSS.CURB + 0.9);
    const x = f.x + f.rx * d;
    const z = f.z + f.rz * d;
    if (world.occ.get(x, z) >= 3) continue;
    const ry = f.heading + Math.PI - 0.4;
    const b = cb.get(x, z, 'plain');
    for (const o of [-0.7, 0.7]) b.box(x + Math.cos(ry) * o, FOOT + 1.2, z - Math.sin(ry) * o, 0.07, 2.4, 0.07, ry, C('#3a3f45'));
    addSignQuad(cb.get(x, z, 'signBoard'), item, x, FOOT + 2.55, z, 1.9, 1.9 / item.aspect, ry, null, true);
  }
}
