import * as THREE from 'three';
import { ChunkedBuilder, GeoBuilder } from '../core/GeoBuilder.js';
import { FACADE_TILE, ROAD_TEX_LENGTH, mulberry32, waveNormals, cityGroundTexture } from './textures.js';
import { WORLD_FX, paintWorld, RAMP_SOFT } from './materials.js';
import { addSignQuad, PICKUP_LETTERS, MUMBAI_SHOPS, MUMBAI_STOPS } from './signs.js';
import { CROSS } from '../track/roadMesh.js';
import { TrackGrid } from './streets.js';
import { streetWidth } from '../track/geoData.js';
import { Occupancy } from './occupancy.js';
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
  // the buildings' own outlines (no margin), for the trees planted on
  // purpose: a crown may overhang a compound wall, never grow into a building
  {
    const o = world.occ;
    world.buildMask = new Occupancy(o.minX, o.minZ, o.minX + o.w * o.cell, o.minZ + o.h * o.cell, 1);
  }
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
  marineTrees(ctx);
  pickUpZone(ctx);
  boxJunctions(ctx);
  coastalGate(ctx);
  churchgateStatue(ctx);
  rajguruMemorial(ctx);
  realBuildings(ctx);
  venues(ctx);
  sideStreetDress(ctx);
  ovalCricket(ctx);
  ovalRailing(ctx);
  madameCamaFront(ctx);
  promenadeFurniture(ctx);
  lapBoxes(ctx);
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
// (Street View's walk along it: a weathered mid grey, darker down its face)
const WALL = C('#aaa59b'); // weathered concrete
const WALL_TOP = C('#b8b3a8');
const WALL_FACE = C('#6e695f'); // the sea side, wet and stained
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

/**
 * Is (x, z) inside the ring P of [x, z]s? Asked about every metre of the town, of a coastline of
 * hundreds of points: its edges are filed by the strips of z they cross, and one strip's looked at.
 */
function ringTest(P, z0, z1) {
  const n = Math.min(512, Math.ceil(P.length / 4)), h = (z1 - z0) / n || 1;
  const strips = Array.from({ length: n }, () => []);
  const at = (z) => Math.min(n - 1, Math.max(0, Math.floor((z - z0) / h)));
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if (zi === zj) continue;
    for (let k = at(Math.min(zi, zj)); k <= at(Math.max(zi, zj)); k++) strips[k].push(xi, zi, xj, zj);
  }
  return (x, z) => {
    const E = strips[at(z)];
    let c = false;
    for (let k = 0; k < E.length; k += 4) {
      const zi = E[k + 1], zj = E[k + 3];
      if (zi > z !== zj > z && x < ((E[k + 2] - E[k]) * (z - zi)) / (zj - zi) + E[k]) c = !c;
    }
    return c;
  };
}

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
    return { P, ccw: a > 0, box: [x0, z0, x1, z1], has: ringTest(P, z0, z1) };
  });
  const inside = (x, z) => {
    for (const r of rings) {
      const [x0, z0, x1, z1] = r.box;
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      if (r.has(x, z)) return true;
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
  const { world, cb, track } = ctx;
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
  // G Road's junction, where the lap turns through the gap in the median: from
  // the spine's end to past the turn's outside, one sheet of plain asphalt
  // kerb to kerb (no lane lines across a junction), its outer kerbs running
  // straight on as the carriageways' own; the median beyond starting again
  // with a rounded nose
  const S = MARINE_SPINE;
  const J0 = S.length - 0.5;
  const J1 = S.length + CROSS.HW + S.sep / 2 + 1.6;
  let nosed = false;
  let v = 0;
  for (let k = 0; k + 1 < F.length; k++) {
    const fi = F[k];
    const fj = F[k + 1];
    // (on the lap's own legs just short of the junction: only where the lap
    // has already begun its turn there and left its outside open)
    const pre = !fi.ext && !fj.ext;
    if (pre && fj.u < S.length - 8) continue;
    const L = Math.hypot(fj.x - fi.x, fj.z - fi.z);
    const v0 = v;
    v += L;
    const junction = pre || (fj.u > J0 && fi.u < J1);
    // (the lap's footpath test is far too wide by the turn: its outside ends 13 m past the spine)
    const free = junction || (fi.u > S.length && fi.u < J1 + 10);
    const mid = (d) => [(fi.x + fj.x) / 2 - ((fi.rx + fj.rx) / 2) * d, (fi.z + fj.z) / 2 - ((fi.rz + fj.rz) / 2) * d];
    // a strip from d0 out to d1, facing up (along, then out); uv: its own, or a world mapping every `uv` m
    const strip = (key, d0, d1, y, uv) => {
      const [x, z] = mid((d0 + d1) / 2);
      if (!free && onLap(x, z)) return;
      const q = [P(fi, d0, y), P(fj, d0, y), P(fj, d1, y), P(fi, d1, y)];
      const t = typeof uv === 'number' ? q.flatMap((c) => [c[0] / uv, c[2] / uv]) : uv;
      cb.get(x, z, key).quad(q[0], q[1], q[2], q[3], t, W, [0, 1, 0]);
    };
    // a kerb's face at d, looking out towards the sea (+1) or the land (-1)
    const face = (d, look) => {
      const [x, z] = mid(d);
      if (!free && onLap(x, z)) return;
      const q = [P(fi, d, 0), P(fj, d, 0), P(fj, d, CH), P(fi, d, CH)];
      const uv = [0, v0 / 2, 0, v / 2, 0.15, v / 2, 0.15, v0 / 2];
      if (look < 0) cb.get(x, z, 'curb').quad(q[0], q[1], q[2], q[3], uv, W);
      else cb.get(x, z, 'curb').quad(q[1], q[0], q[3], q[2], uv, W);
    };
    const tv0 = v0 / ROAD_TEX_LENGTH;
    const tv1 = v / ROAD_TEX_LENGTH;
    // (a carriageway in six strips along it, each left out only where it lies
    // on the lap's own carriageway: round a U-turn the road beyond it runs
    // right up to the lap's edge, lane lines and all)
    const road = (d0, d1) => {
      const n = 6;
      for (let j = 0; j < n; j++) {
        const a = d0 + ((d1 - d0) * j) / n;
        const b = d0 + ((d1 - d0) * (j + 1)) / n;
        const [x, z] = mid((a + b) / 2);
        const m = grid.nearest(x, z, near);
        if (m && m.dist < HW + 3 && Math.abs(m.d) < HW + 0.2) continue;
        const q = [P(fi, a, -0.012), P(fj, a, -0.012), P(fj, b, -0.012), P(fi, b, -0.012)]; // (just under the lap's own where the two meet)
        cb.get(x, z, 'road').quad(q[0], q[1], q[2], q[3], [j / n, tv0, j / n, tv1, (j + 1) / n, tv1, (j + 1) / n, tv0], W, [0, 1, 0]);
      }
    };
    const kerb = (d0, d1) => strip('curb', d0, d1, CH, [0, v0 / 2, 0, v / 2, 1, v / 2, 1, v0 / 2]);
    if (pre) {
      const turning = (d) => {
        const [x, z] = mid(d);
        const n = grid.nearest(x, z, near);
        return !!n && track.turnNear?.[n.i] === 1;
      };
      if (turning(HW - 0.5)) {
        face(HW, -1);
        kerb(HW, m0);
        strip('paver', m0, CROSS.walkEnd, CH, 2);
      }
      if (turning(-CROSS.oppEnd + 0.5)) {
        face(-CROSS.oppEnd, 1);
        kerb(-CROSS.oppEnd - CB, -CROSS.oppEnd);
        strip('paver', -CROSS.farWalkEnd, -CROSS.oppEnd - CB, CH, 2);
      }
      continue;
    }
    if (junction) {
      // the junction's asphalt, in strips across it (a worn street's surface, clear of lines)
      const n = 6;
      const a0 = -CROSS.oppEnd;
      for (let j = 0; j < n; j++) {
        const a = a0 + ((HW - a0) * j) / n;
        const b = a0 + ((HW - a0) * (j + 1)) / n;
        const q = [P(fi, a, 0.008), P(fj, a, 0.008), P(fj, b, 0.008), P(fi, b, 0.008)];
        const [x, z] = mid((a + b) / 2);
        // (every other strip mirrored: where two meet, the texture runs on unbroken)
        const [ua, ub] = j % 2 ? [0.8, 0.2] : [0.2, 0.8];
        cb.get(x, z, 'roadOld').quad(q[0], q[1], q[2], q[3], [ua, v0 / 12, ua, v / 12, ub, v / 12, ub, v0 / 12], W, [0, 1, 0]);
      }
    } else road(-HW, HW);
    face(HW, -1);
    kerb(HW, m0);
    strip('paver', m0, CROSS.walkEnd, CH, 2);
    // the median (not across the junction; its nose where it starts again)
    if (!junction) {
      face(-HW, 1);
      kerb(-m0, -HW);
      strip('grass', -m1, -m0, CH + 0.04, 4);
      kerb(-CROSS.oppStart, -m1);
      face(-CROSS.oppStart, -1);
      if (!nosed && fi.u >= J1) {
        nosed = true;
        medianNose(cb, fi, -(HW + CROSS.oppStart) / 2, (CROSS.oppStart - HW) / 2, CH);
      }
    }
    // the other carriageway, its kerb and footpath on the land side
    if (!junction) road(-CROSS.oppEnd, -CROSS.oppStart);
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

/**
 * A median's rounded nose (f: the frame where the median starts, d its
 * middle out from the frame's, r half its width, h its kerbs' height):
 * a half-disc of grass bulging back the way the frame came, ringed with
 * kerb blocks painted black and white.
 */
function medianNose(cb, f, d, r, h) {
  const cx = f.x - f.rx * d;
  const cz = f.z - f.rz * d;
  const N = 10;
  const at = (a, rr) => [cx - f.rx * Math.cos(a) * rr - f.tx * Math.sin(a) * rr, cz - f.rz * Math.cos(a) * rr - f.tz * Math.sin(a) * rr];
  const g = cb.get(cx, cz, 'grass');
  const b = cb.get(cx, cz, 'plain');
  for (let k = 0; k < N; k++) {
    const a0 = (k / N) * Math.PI;
    const a1 = ((k + 1) / N) * Math.PI;
    const [x0, z0] = at(a0, r - 0.3);
    const [x1, z1] = at(a1, r - 0.3);
    g.quad([cx, h + 0.04, cz], [x0, h + 0.04, z0], [x1, h + 0.04, z1], [x1, h + 0.04, z1], [cx / 4, cz / 4, x0 / 4, z0 / 4, x1 / 4, z1 / 4, x1 / 4, z1 / 4], undefined, [0, 1, 0]);
    // the kerb block on the arc between them
    const am = (a0 + a1) / 2;
    const [kx, kz] = at(am, r - 0.15);
    const len = r * (Math.PI / N) + 0.04;
    // (its long side along the arc: the box's local x is (cos ry, -sin ry))
    const tx = f.rx * Math.sin(am) - f.tx * Math.cos(am);
    const tz = f.rz * Math.sin(am) - f.tz * Math.cos(am);
    b.box(kx, h / 2, kz, len, h, 0.3, Math.atan2(-tz, tx), k % 2 ? C('#1c1c1c') : C('#ecebe6'));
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
      // (Street View: weathered dark grey, near black where the sea wets them)
      col.setRGB(0.17, 0.17, 0.165).lerp(_dry.setRGB(0.36, 0.35, 0.33), dry).multiplyScalar(0.88 + rnd() * 0.18);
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
/** The median's top (m above the road) at u m along the spine: up on Marine Drive's tall kerbs where the lap runs beside it (marine.js KERB). */
function medianTop(u) {
  const S = MARINE_SPINE;
  if (u < S.at_.airIndia + 20 || u > S.length - 2) return PROM_Y + 0.04;
  return (u < S.at_.dinshaw ? S.kerb.low : S.kerb.high) + 0.02;
}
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
    // B D Somani Chowk's, at G Road's end of the median (the drive south, 0:36)
    if (fi.u < S.length - 38 && fj.u >= S.length - 38) chowkBoard(ctx, mx, mz, fi.heading, 'mb_bdsomani');
    // Abasaheb Garware Chowk's, on the nose south of D Road's gap (Street View going south)
    if (fi.u < S.at_.dRoad - 8 && fj.u >= S.at_.dRoad - 8) chowkBoard(ctx, mx, mz, fi.heading, 'mb_garware');
    const nx = fj.x + fj.rx * mid;
    const nz = fj.z + fj.rz * mid;
    // (the fence stops short of G Road's junction, as it does: the drive, 6:32)
    // (on to the U-turn's gap at G Road: Street View, April 2026)
    const fenced = fi.u >= S.at_.dinshaw && fi.u < S.length - 16 && !medianGap(fi.u) && !crossing(mx, mz) && !crossing(nx, nz);
    // the median's top: up on its kerbs (Marine Drive's stand higher than a footpath's: layout dividedRoads, twin)
    const top = medianTop(fi.u);
    if (!fenced) {
      carry = 0;
      // shrubs past the fence's ends (not in a gap or an opening, nor on the lap's road)
      if (!medianGap(fi.u) && k % 2 === 0 && (fi.u < S.at_.dinshaw - 6 || fi.u > S.length) && !crossing(mx, mz)) world.treeRequests.push({ type: 'bush', x: mx, z: mz, y: top - 0.05 });
      continue;
    }
    const L = Math.hypot(nx - mx, nz - mz);
    cb.get(mx, mz, 'plain').box((mx + nx) / 2, top - 0.02, (mz + nz) / 2, 0.34, 0.2, L + 0.05, fi.heading, FENCE_BASE, { faces: '+x-x+y' });
    for (; carry < L; carry += step) {
      const t = carry / L;
      const ox = mx + (nx - mx) * t;
      const oz = mz + (nz - mz) * t;
      // (none through a lamp's pole, nor B D Somani Chowk's board)
      if (byPole(ox, oz) || Math.abs(fi.u + carry - (S.length - 38)) < 1.2) continue;
      blades.push([ox, oz, fi.heading, top + 0.06, fi.u + carry]);
    }
    carry -= L;
    // the painted stretch's plants, along both sides of the fence
    if (fi.u >= FENCE_PAINT_FROM && k % 2 === 0) {
      for (const o of [-1.05, 1.05]) world.treeRequests.push({ type: 'bush', x: mx + fi.rx * o, z: mz + fi.rz * o, s: 0.8, y: top - 0.05 });
    }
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
    // (not where the lap's own road crosses the median's line, turning in off
    // Madame Cama Road: the median beside the lap, 7.25 m from its middle, has them)
    if (crossing(f.x + f.rx * mid, f.z + f.rz * mid, 0.9)) continue;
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
  // (from its foot at 0: each blade is set on the median's top and stretched from there)
  b.box(0, 0.62, 0, 0.05, 1.24, 0.12, 0, FENCE, { faces: '+x-x+z-z' });
  // the bent top: tilted over, a short leaf
  const top = new THREE.BoxGeometry(0.05, 0.42, 0.12);
  top.translate(0, 0.21, 0);
  top.deleteAttribute('uv');
  const m = new THREE.Matrix4().compose(new THREE.Vector3(0, 1.22, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.62), new THREE.Vector3(1, 1, 1));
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
    const painted = items.some((it) => (it[4] || 0) >= FENCE_PAINT_FROM);
    items.forEach(([x, z, h, y = PROM_Y + 0.28, u = 0], k) => {
      // the stretch by G Road painted in bands of blue, teal, yellow and white
      // (Street View); the rest the fence's own cream
      if (painted) mesh.setColorAt(k, u >= FENCE_PAINT_FROM ? fencePaint(u) : _white);
      // the blade's face across the road (its thin side along it), the tops bent
      // to the sea, their heights rising and falling in long slow waves (the drives)
      q.setFromAxisAngle(_up, h + Math.PI / 2);
      const wave = 0.86 + 0.13 * Math.sin((u / 6.5) * Math.PI * 2) + 0.05 * Math.sin((u / 2.3) * Math.PI * 2);
      mm.compose(_p.set(x, y, z), q, _s.set(1, wave + ((k * 7919) % 11) * 0.006, 1));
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
const _white = new THREE.Color(1, 1, 1);
// the median fence's painted stretch, from here (m along the spine) to its end by G Road
const FENCE_PAINT_FROM = 1972;
const FENCE_BANDS = ['#2f6db5', '#4fa3d9', '#f3f0e6', '#edc531', '#2a9d8f', '#f3f0e6'].map((h) => C(h));
const _paint = new THREE.Color();
/** A blade's paint at u: bands of three or four blades, each colour over the cream it multiplies. */
function fencePaint(u) {
  const k = Math.floor((u - FENCE_PAINT_FROM) / 1.1);
  const c = FENCE_BANDS[((k % FENCE_BANDS.length) + FENCE_BANDS.length) % FENCE_BANDS.length];
  return _paint.setRGB(c.r / FENCE.r, c.g / FENCE.g, c.b / FENCE.b);
}

/** A chowk's board in the median (Kilachand's, B D Somani's at G Road): black, gold lettering, on a short pillar. */
function chowkBoard(ctx, x, z, heading, key = 'mb_kilachand') {
  const { cb, atlas } = ctx;
  const item = atlas.items.has(key) ? atlas.get(key) : null;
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

// --------------------------------------------------------------------- trees

// The promenade's Indian almond trees, one by one: m along the spine where
// the drive north (Nariman Point to the Coastal Road, 4:02-6:40; its time
// pinned to the spine at the signals of Air India, Dinshaw Wachha Road,
// Kilachand Chowk, D Road and G Road) passes each, 2.6 m in from the kerb.
// A coconut palm among them near G Road; none from there on.
const PROMENADE_ALMONDS = [566, 585, 601, 628, 661, 683, 697, 741, 759, 791, 845, 873, 896, 1024, 1090, 1148, 1193, 1210, 1248, 1268, 1306, 1331, 1383, 1403, 1443, 1473, 1526, 1546, 1573, 1588, 1620, 1637, 1668, 1683, 1701, 1720, 1734, 1759, 1798, 1815, 1831, 1870, 1891];
const PROMENADE_PALMS = [1901];
// The Art Deco row's footpath on the land side: how much of the view to the
// left is under trees on the drives south (12:16-12:57 by day; 0:36-2:06 by
// the trip meter), every 10 m of the spine from INLAND_FROM, 0 to 9. Rain
// trees, gulmohar and coconut palms, close together.
const INLAND_FROM = 550;
const INLAND_COVER = '559988898767328867200112256875997317634666656642287731287889942333239745844233322422254562212123232674111224479974327428977457844777842589974793455489';

/**
 * Marine Drive's trees, where the drives see them: the promenade's almonds
 * (and the row down Nariman Point, off the lap), and the trees along the
 * land side's footpath in front of the Art Deco row, not across a street's
 * mouth nor on the lap's own road where it turns in and out.
 */
function marineTrees(ctx) {
  const { world } = ctx;
  // (its own seed: a phone and a desktop plant the same trees, whatever the steps before drew)
  const rnd = mulberry32(1937);
  const { F } = ctx.wall;
  const S = MARINE_SPINE;
  const at = (u) => F[Math.max(0, Math.min(F.length - 1, Math.round(u / FRONT_STEP)))];
  // (d out from the sea-side carriageway's middle towards the sea; the land side negative)
  const P = (f, d) => [f.x - f.rx * d, f.z - f.rz * d];
  const onLap = onLapRoad(world);
  const plant = (type, u, d, s = 1) => {
    const [x, z] = P(at(u), d);
    // (not on the lap's own road, where it turns in and out; the land side's
    // footpath beside the lap's southbound leg, 6.9 m from its middle, has them)
    if (onLap(x, z, 1.0)) return;
    const f = at(u);
    world.treeRequests.push({ type, x, z, s, lawn: true, tx: f.tx, tz: f.tz });
  };
  const prom = CROSS.HW + CROSS.CURB + 2.6;
  for (const u of PROMENADE_ALMONDS) plant('almond', u, prom, 0.95 + rnd() * 0.15);
  for (const u of PROMENADE_PALMS) plant('palm', u, prom - 0.4);
  // down Nariman Point (off the lap; the map has a row of them there)
  for (let u = 196; u < S.at_.airIndia - 12; u += 25 + rnd() * 7) plant('almond', u, prom, 0.9 + rnd() * 0.15);
  // the land side: rain trees, gulmohar and palms, as close as the drives show them
  const mouths = sideStreets(ctx);
  const land = -(S.sep + CROSS.HW + CROSS.CURB + 1.15);
  for (let u = 190; u < S.length + 380; u += 12 + rnd() * 3) {
    const c = u < INLAND_FROM ? 7 : u <= S.length ? +INLAND_COVER[Math.min(INLAND_COVER.length - 1, Math.floor((u - INLAND_FROM) / 10))] : 4;
    if (rnd() * 9 > c * 1.15) continue;
    if (mouths.some((m) => Math.abs(m - u) < 8)) continue;
    const t = rnd();
    plant(t < 0.35 ? 'rain' : t < 0.68 ? 'round' : 'palm', u, land, 0.9 + rnd() * 0.2);
  }
}

/** m along the spine where a street meets Marine Drive's land-side footpath (the map's roads crossing it). */
function sideStreets(ctx) {
  const { F } = ctx.wall;
  const CELL = 16;
  const grid = new Map();
  F.forEach((f, k) => {
    const key = Math.floor(f.x / CELL) + ',' + Math.floor(f.z / CELL);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(k);
  });
  const out = [];
  const band0 = MARINE_SPINE.sep + CROSS.HW - 1;
  const band1 = MARINE_SPINE.sep + CROSS.walkEnd + 3;
  for (const r of ctx.track.geo?.roads || []) {
    const P = r.pts;
    for (let k = 0; k + 3 < P.length; k += 2) {
      const [ax, az, bx, bz] = [P[k], P[k + 1], P[k + 2], P[k + 3]];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.5) continue;
      const n = Math.max(1, Math.ceil(L / 2));
      for (let q = 0; q <= n; q++) {
        const x = ax + ((bx - ax) * q) / n;
        const z = az + ((bz - az) * q) / n;
        let best = null;
        let bd = 30 * 30;
        for (let i = -1; i <= 1; i++) {
          for (let j = -1; j <= 1; j++) {
            for (const fk of grid.get(Math.floor(x / CELL) + i + ',' + (Math.floor(z / CELL) + j)) || []) {
              const f = F[fk];
              const d = (x - f.x) ** 2 + (z - f.z) ** 2;
              if (d < bd + 900) {
                const along = Math.abs((x - f.x) * f.tx + (z - f.z) * f.tz);
                if (along < 1.5 && (!best || along < best[1])) best = [f, along];
              }
            }
          }
        }
        if (!best) continue;
        const f = best[0];
        const d = (x - f.x) * f.rx + (z - f.z) * f.rz; // (the land side: +)
        // across the footpath, and across Marine Drive's line, not along it
        if (d < band0 || d > band1) continue;
        if (Math.abs(((bx - ax) * f.tx + (bz - az) * f.tz) / L) > 0.8) continue;
        out.push(f.u);
      }
    }
  }
  return out;
}

/**
 * Marine Drive's pick-up zones (the drive, 5:44-6:07: north of D Road): a
 * yellow board with its letter on a post at the promenade's kerb every 15 m,
 * A to M going north, and on the median's lamp posts beside them the next
 * two letters under PICK UP ZONE, an arrow pointing across, facing the
 * northbound traffic.
 */
const PICKUP_FROM = 1490;
const PICKUP_EVERY = 15;
function pickUpZone(ctx) {
  const { cb, atlas, world } = ctx;
  const { F } = ctx.wall;
  const at = (u) => F[Math.max(0, Math.min(F.length - 1, Math.round(u / FRONT_STEP)))];
  const POST = C('#8f969c');
  PICKUP_LETTERS.forEach((L, k) => {
    const key = 'mb_pick_' + L;
    if (!atlas.items.has(key)) return;
    const f = at(PICKUP_FROM + k * PICKUP_EVERY);
    const d = CROSS.HW + CROSS.CURB + 0.95;
    const x = f.x - f.rx * d;
    const z = f.z - f.rz * d;
    cb.get(x, z, 'plain').box(x, PROM_Y + 1.15, z, 0.07, 2.3, 0.07, f.heading, POST);
    const item = atlas.get(key);
    for (const turn of [0, Math.PI]) {
      const ry = f.heading + Math.PI + turn;
      const ox = x + Math.sin(ry) * 0.05;
      const oz = z + Math.cos(ry) * 0.05;
      addSignQuad(cb.get(ox, oz, 'signBoard'), item, ox, PROM_Y + 2.05, oz, 0.7, 0.7 / item.aspect, ry);
    }
  });
  // the pairs, on the median's lamp posts alongside (props.js puts the posts up)
  const mid = CROSS.medianCentre;
  let k = 0;
  for (const f of world.seaFront.poles || []) {
    if (f.u < PICKUP_FROM - 10 || k >= PICKUP_LETTERS.length) continue;
    const txt = PICKUP_LETTERS.slice(k, k + 2).join('');
    k += 2;
    const key = 'mb_pickpair_' + txt;
    if (!atlas.items.has(key)) continue;
    const item = atlas.get(key);
    const ry = f.heading + Math.PI;
    const x = f.x + f.rx * mid + Math.sin(ry) * 0.17;
    const z = f.z + f.rz * mid + Math.cos(ry) * 0.17;
    addSignQuad(cb.get(x, z, 'signBoard'), item, x, 3.6, z, 0.72, 0.72 / item.aspect, ry);
    cb.get(x, z, 'plain').box(x - Math.sin(ry) * 0.04, 3.6, z - Math.cos(ry) * 0.04, 0.76, 0.76 / item.aspect + 0.04, 0.04, ry, C('#2b2e31')); // (behind its letters)
  }
}

/**
 * The yellow-box junctions' white grids (the drives: the Air India Building's
 * junction, 4:01-4:05, and Kilachand Chowk's, 5:09-5:13 northbound, 12:16
 * southbound): a square lattice painted across the carriageway where traffic
 * mustn't stop. [from, to] m along the spine, which carriageway.
 */
const BOXES = [
  { u0: 548, u1: 584, side: 'sea' },
  { u0: 1024, u1: 1064, side: 'sea' },
  { u0: 1026, u1: 1060, side: 'land' },
];
function boxJunctions(ctx) {
  const { cb } = ctx;
  const { F } = ctx.wall;
  const HW = CROSS.HW;
  const PAINT = C('#e7e4da');
  const GRID = 1.9;
  const LINE = 0.14;
  // the sea front's frame at u, between its 2 m frames
  const at = (u) => {
    const k = Math.max(0, Math.min(F.length - 2, Math.floor(u / FRONT_STEP)));
    const t = Math.max(0, Math.min(1, (u - F[k].u) / (F[k + 1].u - F[k].u || 1)));
    const a = F[k];
    const b = F[k + 1];
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, rx: a.rx + (b.rx - a.rx) * t, rz: a.rz + (b.rz - a.rz) * t };
  };
  for (const { u0, u1, side } of BOXES) {
    const c = side === 'sea' ? 0 : -MARINE_SPINE.sep; // (d out to sea from the sea-side carriageway's middle)
    const P = (f, d) => [f.x - f.rx * (c + d), 0.025, f.z - f.rz * (c + d)];
    const quad = (ua, ub, d0, d1) => {
      const f0 = at(ua);
      const f1 = at(ub);
      const a = P(f0, d0);
      cb.get(a[0], a[2], 'plain').quad(a, P(f1, d0), P(f1, d1), P(f0, d1), undefined, PAINT, [0, 1, 0]);
    };
    // the lines along it, its sides among them
    const n = Math.round((2 * HW - 0.6) / GRID);
    for (let q = 0; q <= n; q++) {
      const d = -HW + 0.3 + (q * (2 * HW - 0.6)) / n;
      for (let u = u0; u < u1; u += FRONT_STEP) quad(u, Math.min(u1, u + FRONT_STEP), d - LINE / 2, d + LINE / 2);
    }
    // the lines across it, its ends among them
    for (let u = u0; u <= u1 + 1e-6; u += GRID) quad(u - LINE / 2, u + LINE / 2, -HW + 0.3, HW - 0.3);
  }
}

/**
 * The Coastal Road's gate on the northbound carriageway just past G Road,
 * straight ahead as the lap comes up to its U-turn (the drives, 6:44 and
 * 14:24): a grey steel truss on two posts, kerb to kerb, its LED panel over
 * the left lanes and the road's name in white on blue along its foot.
 */
function coastalGate(ctx) {
  const { cb, atlas } = ctx;
  const { F } = ctx.wall;
  const S = MARINE_SPINE;
  const f = F[Math.min(F.length - 1, Math.round((S.length + 72) / FRONT_STEP))];
  if (!f || f.u < S.length + 40) return;
  const HW = CROSS.HW;
  const STEEL_G = C('#8d9399');
  // (d out to sea from the carriageway's middle)
  const P = (d) => [f.x - f.rx * d, f.z - f.rz * d];
  const ry = f.heading;
  const span = 2 * (HW + 0.7);
  const [cx, cz] = P(0);
  const B = cb.get(cx, cz, 'plain');
  for (const d of [HW + 0.7, -(HW + 0.7)]) {
    const [x, z] = P(d);
    B.box(x, 3.7, z, 0.4, 7.4, 0.4, ry, STEEL_G);
    B.box(x, 0.35, z, 0.8, 0.7, 0.8, ry, C('#b9b5ab'));
  }
  // the truss: two chords and the struts between
  for (const y of [5.75, 7.15]) B.box(cx, y, cz, span + 0.3, 0.22, 0.3, ry + Math.PI / 2, STEEL_G);
  for (let k = 0; k <= 8; k++) {
    const [x, z] = P(-(HW + 0.7) + (k * span) / 8);
    B.box(x, 6.45, z, 0.12, 1.4, 0.12, ry, STEEL_G);
  }
  // facing the traffic coming up to it (and the lap, before its U-turn)
  const face = ry + Math.PI;
  const toward = (d, out) => {
    const [x, z] = P(d);
    return [x + Math.sin(face) * out, z + Math.cos(face) * out];
  };
  const led = atlas.items.has('mb_coastal_led') ? atlas.get('mb_coastal_led') : null;
  if (led) {
    const [x, z] = toward(HW * 0.25, 0.22);
    B.box(x - Math.sin(face) * 0.12, 6.45, z - Math.cos(face) * 0.12, 2.9, 1.95, 0.22, face, C('#1b1c1f'));
    addSignQuad(cb.get(x, z, 'signBoard'), led, x, 6.45, z, 2.6, 2.6 / led.aspect, face);
  }
  const sign = atlas.items.has('mb_coastal_sign') ? atlas.get('mb_coastal_sign') : null;
  if (sign) {
    const [x, z] = toward(0, 0.2);
    addSignQuad(cb.get(x, z, 'signBoard'), sign, x, 5.2, z, span - 1.0, (span - 1.0) / sign.aspect, face);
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
  // pale limestone, a window band to every floor (Street View by day; the
  // sunset drive made it look peach)
  'InterContinental Marine Drive, Mumbai': { key: 'concrete', col: C('#ddd3c1'), ribbons: { floor: 3.5, band: 1.1, col: C('#ece6da') } },
  // Mantralaya: the long white block of the state's offices, rows of windows
  Mantralaya: { key: 'concrete', col: C('#efeee9'), ribbons: { floor: 3.6, band: 1.4, col: C('#f7f6f2') } },
  'NCPA apartments': { key: 'concrete', col: C('#c9a888') },
  'Jamshed Bhabha Theatre': { key: 'concrete', col: C('#d6c9b4') },
  'Tata Theatre': { key: 'concrete', col: C('#d9cdb9') },
};
// The Art Deco row, house by house as the drives south show it by day
// (12:16-12:57 and 0:36-2:06): its paint (cream and off-white mostly; Soona
// Mahal and its neighbour yellow, Podar House pale green, peach and the odd
// weathered grey), and Soona Mahal's drum on the corner over Kilachand Chowk
// and the orange fin up its front.
// (the corner blocks on Kilachand Chowk with shops at their feet: Street View)
const SHOP_ROW = new Set(['Soona Mahal', 'Sunder Mahal']);
const DECO_ROW = {
  // Eros at Churchgate: sandstone cream, its white clock tower on the corner
  Eros: { tint: '#dcc79f', accent: '#eadcbc' },
  Riviera: { tint: '#e4e1d6' },
  Shalimar: { tint: '#d4d3ca' },
  'Shanti Kuteer': { tint: '#ece4d6', accent: '#a5463b' },
  Oceana: { tint: '#e9e1cf' },
  'St. James Court': { tint: '#e9c7a4' },
  'Framroz Court': { tint: '#eeebe2' },
  'Soona Mahal': { tint: '#efd88a', accent: '#f4e4a8', fin: '#cf5e2d', drum: true },
  'Sunder Mahal': { tint: '#e6dcc6' },
  'Podar House': { tint: '#cbd6bf' },
  'Jyoti Sadan': { tint: '#b3aa9e', accent: '#c7bfb3' },
  'Chateau Marine': { tint: '#e6e8e4' },
  'Shiv Sadan': { tint: '#f0efea' },
  'Ganga Vihar': { tint: '#e8d9bd' },
  'Norman Firdaus': { tint: '#eadcbe' },
  'Krishna Mahal': { tint: '#e8c49e' },
  'Keval Mahal': { tint: '#efebe2' },
  'Kapur Mahal': { tint: '#ecebe6' },
  'Zaver Mahal': { tint: '#e9e4d6' },
  'Sonawala Building': { tint: '#958f83', accent: '#a39d91' },
  'Hem Prabha': { tint: '#eadfc4' },
  'Al-Jabreya Court, colaba': { tint: '#ece6d6' },
  Matruchhaya: { tint: '#e4dccb' },
  'Giri Kunj': { tint: '#e6dbc0' },
  'Bharatiya Bhavan': { tint: '#e8dcbc' },
  'Al-Sabah Court': { tint: '#dcc7b0' },
  Seksaria: { tint: '#d8c6a8' },
  'Bharat Mahal': { tint: '#d9c2a8' },
  'Shri Niketan': { tint: '#e6d49d' },
  'Gobind Mahal': { tint: '#e5d6a6' },
};
// (the map gives some of them two or three floors; every one of them stands five to seven)
const DECO_MIN_H = 5 * 3.35 + 1.2;
// the Art Deco row's paint
const DECO_TINTS = ['#efe3c4', '#f2e0a8', '#e8d2b0', '#f3ede2', '#ead2c3', '#dbe4d4', '#e2e1d9', '#f0d8a6', '#eadcc8', '#e6dccf'].map(C);
const BAND_WHITE = C('#f5f1e8');
const OFFICE_TINTS = ['#d9d3c6', '#cfc9bc', '#e2dccf', '#c7c1b4', '#dcd5c5'].map(C);

// where a street's first row is Art Deco (decoBuilding), and on which side of the lap
// (and Veer Nariman Road's north side, its row of the same age: the drive, 2:12-2:36)
const FRONT_ROWS = { mdSB: -1, oval: 1, mdNB: 1, vnRoad: -1 };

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
    // the petrol pump at Brabourne Stadium's corner (the map's outline of its canopy, a 'roof')
    if (b.name === 'Bharat Petroleum') {
      fuelStation(ctx, P, { i: track.project(x, z, -1, {}).index });
      continue;
    }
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
    // Eros, on Churchgate's junction (no name on the map: its outline)
    const eros = inside(P, 236, 262);
    if (TOWERS[name]) {
      rajabaiTower(ctx, x, z);
      if (tracked) markBuilding(world, ring2(P));
      world.landmarks.push({ name, x, z });
      continue;
    }
    if (her && !look) {
      gothicBuilding(ctx, P, Math.max(h, 15), her, nr);
      if (tracked) markBuilding(world, ring2(P));
      world.landmarks.push({ name: name || 'building', x, z });
      continue;
    }
    // the front row: right behind the land side's footpath, along Marine Drive proper
    const zone = nr ? track.zones[track.zoneIndex[nr.i]].kind : null;
    const side = nr && FRONT_ROWS[zone];
    const deep = nr && nr.d > 0 && track.divided[nr.i] ? CROSS.farWalkEnd - CROSS.walkEnd : 0;
    const front = eros || (!look && side && nr.dist < 40 + deep && Math.sign(nr.d) === side && h < 40);
    // (Eros stands back from the lap: the junction's middle is what it faces)
    if (front) decoBuilding(ctx, P, Math.max(h, DECO_MIN_H), eros ? 'Eros' : name, nr || { i: track.project(250, 190, -1, {}).index });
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
    if (eros) erosClock(ctx, P, Math.max(h, DECO_MIN_H));
    // shops along the ground floor where the street has them (Veer Nariman
    // Road both sides; the corner blocks at Kilachand Chowk)
    if (nr && nr.dist < 50 && (zone === 'vnRoad' || SHOP_ROW.has(name))) shopFronts(ctx, P, name);
    if (tracked) {
      const ring = [];
      for (let k = 0; k < n; k++) ring.push([P[k * 2], P[k * 2 + 1]]);
      markBuilding(world, ring);
    }
    world.landmarks.push({ name: name || 'building', x, z });
  }
}

/** The outline's edges with their outward normals: [ax, az, bx, bz, nx, nz, len]. */
export function edgesOf(P) {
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
  const own = DECO_ROW[name];
  const pick = DECO_TINTS[Math.floor(rnd() * DECO_TINTS.length)];
  const tint = own ? C(own.tint) : pick;
  const white = rnd() < 0.5;
  const accent = own?.accent ? C(own.accent) : white ? BAND_WHITE : tint.clone().multiplyScalar(0.9);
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
    F.box(gx, finH / 2, gz, fw, finH, 0.9 + out, ry, own?.fin ? C(own.fin) : accent.clone().multiplyScalar(1.02));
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
  if (own?.drum) cornerDrum(ctx, P, h, tint, accent);
}

/**
 * Soona Mahal's drum: a round tower of two stepped rings on its roof, over
 * the curved corner that looks across Kilachand Chowk (the drives, 2:06,
 * 12:16), a band of windows round it and a flat cap.
 */
function cornerDrum(ctx, P, h, tint, accent) {
  const { cb } = ctx;
  const S = MARINE_SPINE;
  const a = S.at(S.at_.kilachand);
  const kx = a.x + a.rx * (S.sep / 2 + 14);
  const kz = a.z + a.rz * (S.sep / 2 + 14);
  // the corner nearest the junction, in from it a little
  let best = 0;
  let bd = Infinity;
  let cx = 0;
  let cz = 0;
  const n = P.length / 2;
  for (let k = 0; k < n; k++) {
    cx += P[k * 2] / n;
    cz += P[k * 2 + 1] / n;
    const d = (P[k * 2] - kx) ** 2 + (P[k * 2 + 1] - kz) ** 2;
    if (d < bd) [bd, best] = [d, k];
  }
  const vx = P[best * 2];
  const vz = P[best * 2 + 1];
  const L = Math.hypot(cx - vx, cz - vz) || 1;
  const x = vx + ((cx - vx) / L) * 3.6;
  const z = vz + ((cz - vz) / L) * 3.6;
  const ring = (y, r, hh, col, key = 'plain') => {
    const g = new THREE.CylinderGeometry(r, r, hh, 20, 1);
    g.deleteAttribute('uv');
    cb.get(x, z, key).addGeometry(g, new THREE.Matrix4().makeTranslation(x, y + hh / 2, z), col);
    g.dispose();
  };
  ring(h, 3.3, 1.1, tint);
  ring(h + 1.1, 2.9, 1.4, GLASS_DARK);
  ring(h + 2.5, 3.0, 0.6, accent);
  ring(h + 3.1, 2.4, 1.0, tint);
  ring(h + 4.1, 2.7, 0.25, accent);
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
export function prismOf(cb, P, h, key, col, tile, uOff) {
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
export function ringBand(cb, P, y, th, col, out = 0.08, key = 'plain') {
  for (const [ax, az, bx, bz, nx, nz, L] of edgesOf(P)) {
    const mx = (ax + bx) / 2 + nx * out;
    const mz = (az + bz) / 2 + nz * out;
    // (no end faces: the bands overlap round every corner)
    cb.get(mx, mz, key).box(mx, y, mz, L + out * 2, th, out * 2 + 0.05, Math.atan2(nx, nz), col, { faces: '+z+y-y' });
  }
}

export function inside(P, x, z) {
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

export function edgeDist(P, x, z) {
  let best = Infinity;
  let near = Infinity;
  const n = P.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = P[i * 2];
    const az = P[i * 2 + 1];
    const dx = P[j * 2] - ax;
    const dz = P[j * 2 + 1] - az;
    const L2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    const ex = x - ax - dx * t;
    const ez = z - az - dz * t;
    // (Math.hypot is slow, and only the nearest edges' counts: the rest are told by their squares)
    const d = ex * ex + ez * ez;
    if (d > near) continue;
    near = Math.min(near, d * (1 + 1e-12));
    best = Math.min(best, Math.hypot(ex, ez));
  }
  return best;
}

/** Something built (a shelter, a canopy, a memorial): an oriented rectangle in world.buildMask, no tree's crown in it. */
export function markStructure(world, x, z, w, d, ry) {
  const m = world.buildMask;
  if (!m) return;
  const c = Math.cos(ry);
  const sn = Math.sin(ry);
  for (let v = -d / 2; v <= d / 2 + 1e-6; v += 0.5) {
    for (let u = -w / 2; u <= w / 2 + 1e-6; u += 0.5) m.markPoint(x + u * c + v * sn, z - u * sn + v * c, 1);
  }
}

/** A building's outline: in the occupancy grid (with its margin) and in world.buildMask (just its own cells). */
export function markBuilding(world, ring) {
  markPoly(world.occ, ring, 3);
  const m = world.buildMask;
  if (!m) return;
  const flat = ring.flat();
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of ring) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  for (let z = z0 + 0.25; z <= z1; z += 0.5) for (let x = x0 + 0.25; x <= x1; x += 0.5) if (inside(flat, x, z) || edgeDist(flat, x, z) < 0.3) m.markPoint(x, z, 1);
}

/** Mark a polygon's whole area in the occupancy grid. */
export function markPoly(occ, ring, v) {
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
    markBuilding(world, ring);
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
  // the stops Street View passes (layout.mumbai.busStops: a name on each),
  // then the map's own
  const stops = [];
  for (const b of track.layout.mumbai?.busStops || []) stops.push({ s: track.wrapS(track.cpS[b.at[0]] + b.at[1]), side: b.side ?? -1, key: b.key, style: b.style });
  // (the map's own stops, by their real names; one the map doesn't name isn't built)
  for (const st of geo.busStops || []) {
    const key = stopKey(st.name);
    if (!key || !atlas.items.has(key)) continue;
    track.project(st.x, st.z, -1, pj);
    stops.push({ s: pj.s, side: pj.d < 0 ? -1 : 1, d: pj.d, key });
  }
  world.shelters = [];
  for (const st of stops) {
    const i = track.indexAt(st.s);
    if (track.elevated[i] || track.sunk?.[i]) continue;
    const side = st.side;
    const zone = track.zones[track.zoneIndex[i]].kind;
    if (side > 0 && track.twin?.[i]) continue; // (the median: the lap's other leg has the stop)
    const divided = side > 0 && track.divided[i];
    // on Marine Drive's sea side: out on the promenade; beside a median: the far footpath; else the near one
    const seaSide = side < 0 && zone === 'mdNB';
    const reach = divided ? CROSS.farWalkEnd + 2 : seaSide ? CROSS.walkEnd + 8 : CROSS.walkEnd + 6;
    if (st.d !== undefined && Math.abs(st.d) > reach) continue;
    if (placed.some((s) => Math.abs(track.deltaS(s, st.s)) < 60)) continue;
    // (the frame turned to put the stop on its left, the way the shelter is built)
    const t = track.frameAt(st.s, {});
    const f = side < 0 ? t : { x: t.x, z: t.z, tx: -t.tx, tz: -t.tz, rx: -t.rx, rz: -t.rz, heading: t.heading + Math.PI };
    const d = seaSide ? CROSS.walkEnd + 2.4 : (divided ? CROSS.farWalkEnd : CROSS.walkEnd) - 1.3;
    const x = f.x - f.rx * d;
    const z = f.z - f.rz * d;
    if (world.occ.get(x, z) >= 3 && !seaSide) continue;
    if (ctx.wall.inside(x, z)) continue;
    placed.push(st.s);
    world.shelters.push({ s: Math.round(st.s), key: st.key, style: st.style || 'best' });
    if (st.style === 'canopy') {
      seaShelter(ctx, f, x, z);
      continue;
    }
    bestShelter(ctx, f, x, z, st.key, st.style === 'old');
    // people waiting
    ctx.crowd ||= new Crowd({ lite: world.lite, seed: 9301 });
    const pd = mulberry32(Math.round(st.s));
    for (let k = 0; k < 3; k++) {
      const o = (pd() - 0.5) * 7.5 * 0.7;
      const px = x + f.tx * o + f.rx * 0.9;
      const pz = z + f.tz * o + f.rz * 0.9;
      ctx.crowd.add(px, FOOT, pz, f.heading + Math.PI + (pd() - 0.5) * 0.8, 1, { clip: pd() < 0.5 ? 'idle' : 'phone' });
    }
  }
}

/** The atlas key of a BEST stop's name board, by the stop's name on the map (signs.js MUMBAI_STOPS). */
const stopKey = (name) => (name && MUMBAI_STOPS.some(([n]) => n === name) ? 'mb_stop_' + name.toLowerCase().replace(/[^a-z0-9]+/g, '_') : null);

/**
 * The promenade's shelters from the sun (Street View, before Dinshaw Wachha
 * Road): a long flat oval canopy, white, on slim steel posts, benches
 * under it facing the sea. Not a bus stop. f: the frame with it on its left.
 */
function seaShelter(ctx, f, x, z) {
  const { world, cb } = ctx;
  const ry = f.heading;
  const L = 12;
  const D = 4.2;
  const roof = new THREE.CylinderGeometry(1, 1, 0.16, 28);
  const mtx = new THREE.Matrix4().compose(new THREE.Vector3(x, FOOT + 3.05, z), new THREE.Quaternion().setFromAxisAngle(_up, ry), new THREE.Vector3(D / 2, 1, L / 2));
  cb.get(x, z, 'plain').addGeometry(roof, mtx, C('#ecebe6'));
  const rim = new THREE.CylinderGeometry(1, 1, 0.08, 28);
  cb.get(x, z, 'plain').addGeometry(rim, new THREE.Matrix4().compose(new THREE.Vector3(x, FOOT + 3.17, z), new THREE.Quaternion().setFromAxisAngle(_up, ry), new THREE.Vector3(D / 2 - 0.15, 1, L / 2 - 0.15)), C('#c9ccd0'));
  const b = cb.get(x, z, 'plain');
  for (const o of [-4.4, -1.5, 1.5, 4.4]) {
    b.box(x + f.tx * o, FOOT + 1.5, z + f.tz * o, 0.12, 3.0, 0.12, ry, STEEL);
    // a bench either side of the post, facing out to sea
    for (const side of [-1, 1]) {
      const bx = x + f.tx * (o + side * 0.75) - f.rx * 0.6;
      const bz = z + f.tz * (o + side * 0.75) - f.rz * 0.6;
      b.box(bx, FOOT + 0.45, bz, 0.45, 0.06, 1.2, ry, C('#8a8f94'));
      b.box(bx, FOOT + 0.22, bz, 0.06, 0.44, 0.06, ry, STEEL);
    }
  }
  world.occ.markRect(x, z, D, L, ry, 2);
  markStructure(world, x, z, D, L, ry);
  for (const o of [-4.4, -1.5, 1.5, 4.4]) world.solids?.pole(x + f.tx * o, z + f.tz * o, 0.3);
}

/**
 * A BEST bus shelter as Mumbai's are now (Street View: Marine Drive, the
 * Oval, Mantralaya): a steel frame in dark teal, a flat roof, the stop's
 * name in white on a teal band along its front, a lit advert standing on
 * the roof, glass behind, a steel bench. f: the frame with the shelter on
 * its left, its open front to the road.
 */
function bestShelter(ctx, f, x, z, key, old = false) {
  const { world, cb, atlas } = ctx;
  const L = 7.2;
  // (the older ones, the Oval's: a blue frame, BEST's logo, no name band)
  const TEAL = old ? C('#2d5fa8') : C('#2b5c6b');
  const b = cb.get(x, z, 'plain');
  const at = (o, back) => [x + f.tx * o - f.rx * back, z + f.tz * o - f.rz * back];
  // the posts at the back, the glass between, the bench
  for (const o of [-L / 2 + 0.2, -L / 6, L / 6, L / 2 - 0.2]) {
    const [px, pz] = at(o, 0.85);
    b.box(px, FOOT + 1.35, pz, 0.12, 2.7, 0.12, f.heading, TEAL);
  }
  {
    const [px, pz] = at(0, 0.9);
    b.box(px, FOOT + 1.25, pz, 0.04, 1.9, L - 0.5, f.heading, C('#9db4bf'));
    const [bx, bz] = at(0, 0.45);
    b.box(bx, FOOT + 0.46, bz, 0.42, 0.06, L - 1.4, f.heading, STEEL);
    for (const o of [-L / 3, 0, L / 3]) {
      const [lx, lz] = at(o, 0.45);
      b.box(lx, FOOT + 0.22, lz, 0.06, 0.44, 0.06, f.heading, STEEL);
    }
  }
  // the roof, its teal band along the front, the name on it
  {
    const [rx, rz] = at(0, 0.15);
    b.box(rx, FOOT + 2.74, rz, 2.0, 0.12, L + 0.3, f.heading, C('#d9dde0'));
    const [fx, fz] = at(0, -0.88);
    b.box(fx, FOOT + 2.62, fz, 0.1, 0.42, L + 0.3, f.heading, TEAL);
    const item = old ? (atlas.items.has('mb_best_logo') ? atlas.get('mb_best_logo') : null) : key && atlas.items.has(key) ? atlas.get(key) : null;
    if (item) {
      const ry = Math.atan2(f.rx, f.rz); // (to the road)
      const [sx, sz] = at(0, -0.94);
      const w = Math.min(L - 0.6, 0.4 * item.aspect);
      addSignQuad(cb.get(sx, sz, 'signBoard'), item, sx, FOOT + 2.62, sz, w, w / item.aspect, ry);
    }
  }
  // the advert on the roof, lit, back to back
  {
    const ads = ['bb_chai', 'bb_samosa', 'bb_namaste', 'bb_bollywood', 'bb_realestate'].filter((k) => atlas.items.has(k));
    const [ax, az] = at(0, 0.55);
    b.box(ax, FOOT + 3.75, az, 0.22, 1.85, 5.6, f.heading, TEAL);
    if (ads.length) {
      const item = atlas.get(ads[Math.abs(Math.round(x * 7 + z * 3)) % ads.length]);
      for (const side of [1, -1]) {
        const ry = Math.atan2(f.rx, f.rz) + (side < 0 ? Math.PI : 0);
        const [qx, qz] = at(0, 0.55 - side * 0.125);
        addSignQuad(cb.get(qx, qz, 'signBoard'), item, qx, FOOT + 3.75, qz, 5.3, 1.6, ry);
      }
    }
  }
  world.occ.markRect(x, z, 3, L + 1, f.heading, 3);
  markStructure(world, x - f.rx * 0.3, z - f.rz * 0.3, 2.6, L + 0.6, f.heading);
  world.gatherings.push([x, z]);
}

// ----------------------------------------- Street View pass (21 Nov 2026)

/** The lap's frame s m round it and a point d m to its right there. */
const lapAt = (track, s, d = 0) => {
  const f = track.frameAt(track.wrapS(s), {});
  return { f, x: f.x + f.rx * d, z: f.z + f.rz * d };
};

/**
 * Churchgate's junction (Street View, April 2026): on its island, a
 * railing round it, a statue in bronze on a tall stone pedestal.
 */
function churchgateStatue(ctx) {
  const { world, cb } = ctx;
  // (where Street View's views of it cross: on the island the lap passes on
  // its right as it comes round out of Veer Nariman Road, 9 m off its middle)
  const x = 266;
  const z = 187.5;
  const ry = -Math.PI / 2 + 0.2; // (facing west, down Veer Nariman Road)
  const b = cb.get(x, z, 'plain');
  const STONE = C('#a79e90');
  const STONE_D = C('#8f877a');
  const BRONZE = C('#4a4239');
  const IRON = C('#1f2123');
  b.box(x, 0.12, z, 4.8, 0.24, 4.8, ry, C('#c9c3b7'));
  // its kerb, black and white
  for (let k = 0; k < 4; k++) {
    const a = ry + (k * Math.PI) / 2;
    for (let q = -2; q <= 2; q++) {
      const ox = Math.sin(a) * 2.45 + Math.cos(a) * q * 0.96;
      const oz = Math.cos(a) * 2.45 - Math.sin(a) * q * 0.96;
      b.box(x + ox, 0.14, z + oz, 0.96, 0.28, 0.2, a, (q + k) % 2 ? C('#1c1c1c') : C('#ecebe6'));
    }
  }
  // the railing round it
  for (let k = 0; k < 4; k++) {
    const a = ry + (k * Math.PI) / 2;
    const ox = Math.sin(a) * 2.15;
    const oz = Math.cos(a) * 2.15;
    b.box(x + ox, 1.05, z + oz, 4.3, 0.05, 0.05, a, IRON);
    b.box(x + ox, 0.45, z + oz, 4.3, 0.05, 0.05, a, IRON);
    for (let q = -2; q <= 2; q++) b.box(x + ox + Math.cos(a) * q * 1.05, 0.65, z + oz - Math.sin(a) * q * 1.05, 0.06, 0.85, 0.06, a, IRON);
  }
  // the pedestal: a stepped base, the shaft, its cornice
  b.box(x, 0.55, z, 2.0, 0.62, 2.0, ry, STONE_D);
  b.box(x, 2.25, z, 1.25, 2.8, 1.25, ry, STONE);
  b.box(x, 3.75, z, 1.55, 0.26, 1.55, ry, STONE_D);
  b.box(x, 4.0, z, 1.15, 0.24, 1.15, ry, STONE);
  // the figure, standing, in a long coat
  const F = (lx, ly, lz, w, h, d) => {
    const c = Math.cos(ry);
    const sn = Math.sin(ry);
    b.box(x + lx * c + lz * sn, 4.12 + ly, z - lx * sn + lz * c, w, h, d, ry, BRONZE);
  };
  F(-0.13, 0.45, 0, 0.2, 0.9, 0.24);
  F(0.13, 0.45, 0.04, 0.2, 0.9, 0.24);
  F(0, 1.32, 0, 0.6, 1.05, 0.36);
  F(0, 1.9, 0, 0.66, 0.16, 0.38);
  F(-0.38, 1.45, 0.02, 0.13, 0.8, 0.14);
  F(0.38, 1.5, 0.1, 0.13, 0.75, 0.14);
  F(0, 2.02, 0, 0.14, 0.1, 0.14);
  const head = new THREE.SphereGeometry(0.135, 10, 8);
  b.addGeometry(head, new THREE.Matrix4().makeTranslation(x, 4.12 + 2.2, z), BRONZE);
  world.occ.markRect(x, z, 5.4, 5.4, ry, 3);
  markStructure(world, x, z, 3, 3, ry);
  world.solids?.offer(x, z, 2.5, 2.5, ry, 0, 4, false, 'stone');
}

/**
 * Hutatma Rajguru Chowk at Mantralaya (Street View, April 2026): the
 * martyr's memorial on the chowk's corner. A squat pyramid of dark grey
 * stone blocks on a plinth; high on its front a white roundel with his
 * portrait, under it his name and dates; along the plinth's front, in gold,
 * "हुतात्मा राजगुरु चौक". Either side, a stone pillar with a flame of
 * beaten copper on it; round it all a small garden behind a low railing.
 */
function rajguruMemorial(ctx) {
  const { world, track, cb, atlas } = ctx;
  const m = track.layout.marks;
  if (m?.madameCama === undefined) return;
  const { f, x, z } = lapAt(track, track.cpS[m.madameCama] + 143, -15.5);
  if (world.occ.get(x, z) >= 3) return;
  // (its front to the road: local +z)
  const ry = f.heading - Math.PI / 2;
  const c = Math.cos(ry);
  const sn = Math.sin(ry);
  const W = (u, v) => [x + u * c + v * sn, z - u * sn + v * c];
  const box = (key, u, y, v, w, h, d, col, opt) => {
    const [px, pz] = W(u, v);
    cb.get(px, pz, key).box(px, y, pz, w, h, d, ry, col, opt);
  };
  const STONE = C('#55524d');
  const STONE_L = C('#6c6862');
  const IRON = C('#1f2123');
  const PAVE = C('#bdb6a8');
  // the garden's paving and low wall, the railing on it
  box('plain', 0, 0.12, 0, 8.4, 0.24, 7.4, PAVE, { faces: '+y+x-x+z-z' });
  for (const [u, v, w, d] of [[0, 3.6, 8.4, 0.3], [0, -3.6, 8.4, 0.3], [4.1, 0, 0.3, 7.4], [-4.1, 0, 0.3, 7.4]]) {
    box('stucco', u, 0.42, v, w, 0.36, d, C('#d8d3c8'));
    box('plain', u, 1.3, v, w, 0.05, Math.max(0.05, d - 0.25), IRON);
  }
  for (let u = -4.1; u <= 4.11; u += 0.7) for (const v of [-3.6, 3.6]) box('plain', u, 0.95, v, 0.05, 0.7, 0.05, IRON);
  for (let v = -3.6; v <= 3.61; v += 0.7) for (const u of [-4.1, 4.1]) box('plain', u, 0.95, v, 0.05, 0.7, 0.05, IRON);
  // the plinth, its gold-lettered front
  box('plain', 0, 0.55, 0, 3.6, 0.62, 3.6, STONE);
  box('plain', 0, 0.92, 0, 3.3, 0.12, 3.3, STONE_L);
  const plaque = atlas.items.has('mb_rajguru_plinth') ? atlas.get('mb_rajguru_plinth') : null;
  if (plaque) {
    const [px, pz] = W(0, 1.815);
    addSignQuad(cb.get(px, pz, 'signBoard'), plaque, px, 0.55, pz, 3.3, 0.5, ry);
  }
  // the pyramid: four faces of stone blocks to a point, its front the inscription's
  const A = 1.5; // half its base
  const H = 3.8;
  const y0 = 0.98;
  const apex = [0, y0 + H, 0];
  const corner = [[-A, A], [A, A], [A, -A], [-A, -A]];
  const P3 = (u, y, v) => {
    const [px, pz] = W(u, v);
    return [px, y, pz];
  };
  const pb = cb.get(x, z, 'plain');
  for (let k = 0; k < 4; k++) {
    const [u0, v0] = corner[k];
    const [u1, v1] = corner[(k + 1) % 4];
    // (wound so the face looks out: base left, base right, the point)
    pb.quad(P3(u0, y0, v0), P3(u1, y0, v1), P3(...apex), P3(...apex), undefined, k % 2 ? STONE_L : STONE);
    // its courses of blocks: a band every 45 cm, a shade lighter
    for (let y = 0.45; y < H - 0.5; y += 0.45) {
      const t = y / H;
      const a0 = [u0 * (1 - t), y0 + y, v0 * (1 - t)];
      const a1 = [u1 * (1 - t), y0 + y, v1 * (1 - t)];
      const t2 = (y + 0.035) / H;
      const b1 = [u1 * (1 - t2), y0 + y + 0.035, v1 * (1 - t2)];
      const b0 = [u0 * (1 - t2), y0 + y + 0.035, v0 * (1 - t2)];
      const out = (p, e) => [p[0] * (1 + e / A), p[1], p[2] * (1 + e / A)];
      pb.quad(P3(...out(a0, 0.012)), P3(...out(a1, 0.012)), P3(...out(b1, 0.012)), P3(...out(b0, 0.012)), undefined, C('#7a766f'));
    }
  }
  // on the front face (it leans back): the roundel with his portrait, and under it his name and dates
  const onFace = (u, y) => {
    const t = (y - y0) / H;
    return P3(u * 1, y, A * (1 - t) + 0.03);
  };
  const faceQuad = (key, yb, yt, w) => {
    if (!atlas.items.has(key)) return;
    const [u0, v0, u1, v1] = atlas.get(key).uv;
    cb.get(x, z, 'signCut').quad(onFace(-w / 2, yb), onFace(w / 2, yb), onFace(w / 2, yt), onFace(-w / 2, yt), [u0, v0, u1, v0, u1, v1, u0, v1]);
  };
  faceQuad('mb_rajguru_medal', y0 + 1.75, y0 + 2.6, 0.86);
  faceQuad('mb_rajguru_name', y0 + 0.35, y0 + 1.5, 1.95);
  // the torches: a stone pillar either side of its front, a copper flame on each
  for (const u of [-2.6, 2.6]) {
    box('plain', u, 0.95, 2.2, 0.62, 1.7, 0.62, STONE_L);
    box('plain', u, 1.85, 2.2, 0.72, 0.1, 0.72, STONE);
    const [px, pz] = W(u, 2.2);
    const flame = new THREE.SphereGeometry(0.26, 10, 8);
    cb.get(px, pz, 'plain').addGeometry(flame, new THREE.Matrix4().compose(new THREE.Vector3(px, 2.25, pz), new THREE.Quaternion(), new THREE.Vector3(1, 1.3, 1)), C('#d8642a'));
    const tip = new THREE.ConeGeometry(0.2, 0.62, 10);
    cb.get(px, pz, 'plain').addGeometry(tip, new THREE.Matrix4().makeTranslation(px, 2.72, pz), C('#e98a2e'));
  }
  // the information board on its two posts, in the garden's corner
  box('plain', -3.5, 0.9, -0.2, 0.08, 1.8, 0.08, IRON);
  box('plain', -3.5, 0.9, -1.2, 0.08, 1.8, 0.08, IRON);
  box('plain', -3.5, 1.45, -0.7, 0.05, 0.8, 1.1, C('#e9e4d6'));
  world.treeRequests.push(
    { type: 'bush', x: W(3.2, -2.6)[0], z: W(3.2, -2.6)[1] },
    { type: 'bush', x: W(-3.2, -2.6)[0], z: W(-3.2, -2.6)[1] },
    { type: 'bush', x: W(3.2, 0.6)[0], z: W(3.2, 0.6)[1] },
    { type: 'bush', x: W(-3.2, 0.6)[0], z: W(-3.2, 0.6)[1] }
  );
  world.occ.markRect(x, z, 8.8, 7.8, ry, 3);
  markStructure(world, x, z, 8.4, 7.4, ry);
  world.solids?.offer(x, z, 4.2, 3.7, ry, 0, 1.4, false, 'stone');
  world.landmarks.push({ name: 'Hutatma Rajguru memorial', x, z });
}

/**
 * The Oval Maidan's railing along Maharshi Karve Road (Street View, 2021
 * and 2026): black iron bars with spear tips, 1.8 m, on a low plinth at
 * the back of the footpath, wherever the Oval is behind it; and inside it,
 * a row of tall coconut palms with the odd great rain tree.
 */
function ovalRailing(ctx) {
  const { world, track, geo, cb, lite, group } = ctx;
  const m = track.layout.marks;
  if (m?.churchgate === undefined || m.madameCama === undefined) return;
  const parks = (geo.green || []).filter((g) => g.kind === 'park');
  const inPark = (x, z) => parks.some((g) => inside(g.pts, x, z));
  const s0 = track.cpS[m.churchgate] + 60;
  const s1 = track.cpS[m.madameCama] - 14;
  const d = -(CROSS.walkEnd - 0.2);
  const IRON = C('#1c1e20');
  const PLINTH = C('#b3ab9c');
  const bars = [];
  const BAR = lite ? 0.3 : 0.2;
  const rnd = mulberry32(4711);
  let nextTree = s0 + 4;
  let run = 0;
  for (let s = s0; s < s1; s += 2.4) {
    const a = lapAt(track, s, d);
    const e = lapAt(track, s + 2.4, d);
    const i = track.indexAt(s);
    // (not across a street's mouth, nor where the Oval isn't behind it)
    if (track.mouth?.[i] & 1 || track.mouth?.[track.indexAt(s + 2.4)] & 1 || !inPark(a.x - a.f.rx * 3, a.z - a.f.rz * 3)) {
      run = 0;
      continue;
    }
    run++;
    const L = Math.hypot(e.x - a.x, e.z - a.z);
    const mx = (a.x + e.x) / 2;
    const mz = (a.z + e.z) / 2;
    const b = cb.get(mx, mz, 'plain');
    b.box(mx, FOOT + 0.15, mz, 0.3, 0.3, L, a.f.heading, PLINTH);
    b.box(a.x, FOOT + 1.05, a.z, 0.09, 1.9, 0.09, a.f.heading, IRON);
    // a gate every hundred metres or so: no bars there
    if (run % 40 === 20) continue;
    for (const y of [0.42, 1.62]) b.box(mx, FOOT + y, mz, 0.04, 0.05, L, a.f.heading, IRON);
    for (let t = BAR / 2; t < L; t += BAR) bars.push([a.x + (e.x - a.x) * (t / L), a.z + (e.z - a.z) * (t / L)]);
    world.occ.markRect(mx, mz, 0.6, L, a.f.heading, 3);
    // the palms (and a rain tree now and then) a couple of metres inside
    if (s >= nextTree) {
      nextTree = s + 8 + rnd() * 5;
      const p = lapAt(track, s + 1.2, d - 2.4);
      world.treeRequests.push({ type: rnd() < 0.72 ? 'palm' : 'rain', x: p.x, z: p.z, s: 0.95 + rnd() * 0.2, lawn: true, tx: p.f.tx, tz: p.f.tz });
    }
  }
  if (!bars.length) return;
  // the bars, instanced: a square rod and its spear tip
  const g = new THREE.BoxGeometry(0.024, 1.5, 0.024);
  g.translate(0, FOOT + 0.3 + 0.75, 0);
  const tipG = new THREE.ConeGeometry(0.03, 0.12, 4);
  tipG.translate(0, FOOT + 1.86, 0);
  const geom = mergeTwo(g, tipG);
  const mat = new THREE.MeshToonMaterial({ color: IRON, gradientMap: world.mats.plain.gradientMap });
  const CH = 160;
  const chunks = new Map();
  for (const it of bars) {
    const k = Math.floor(it[0] / CH) + ',' + Math.floor(it[1] / CH);
    if (!chunks.has(k)) chunks.set(k, []);
    chunks.get(k).push(it);
  }
  const mm = new THREE.Matrix4();
  for (const items of chunks.values()) {
    const mesh = new THREE.InstancedMesh(geom, mat, items.length);
    items.forEach(([x, z], k) => mesh.setMatrixAt(k, mm.makeTranslation(x, 0, z)));
    mesh.computeBoundingSphere();
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = false;
    mesh.name = 'ovalRailing';
    group.add(mesh);
  }
}

/**
 * Madame Cama Road's south side (Street View, April 2026): along the back of
 * the footpath, low white compound walls of wheel panels between square
 * piers, a gate now and then; behind them, among big trees, the parties'
 * and the clubs' old bungalows, one storey, cream, under hipped roofs of red
 * tile. Not where a building of the map's stands, nor across a street.
 */
function madameCamaFront(ctx) {
  const { world, track, cb, atlas } = ctx;
  const m = track.layout.marks;
  if (m?.madameCama === undefined || m.airIndia === undefined) return;
  const item = atlas.items.has('mb_chakra') ? atlas.get('mb_chakra') : null;
  const WALL_W = C('#efede6');
  const ROOF = C('#9a4a33');
  const BUNG = C('#e7dcc3');
  const s0 = track.cpS[m.madameCama] + 150;
  const s1 = track.cpS[m.airIndia] - 70;
  const d = -(CROSS.walkEnd - 0.15);
  const P = 2.6; // a panel between piers
  let lastHouse = -Infinity;
  const rnd = mulberry32(1906);
  for (let s = s0; s < s1; s += P) {
    const a = lapAt(track, s, d);
    const e = lapAt(track, s + P, d);
    const i = track.indexAt(s);
    if (track.mouth?.[i] & 1 || track.mouth?.[track.indexAt(s + P)] & 1) continue;
    if (world.occ.get(a.x, a.z) >= 3 || world.occ.get(e.x, e.z) >= 3) continue;
    const mx = (a.x + e.x) / 2;
    const mz = (a.z + e.z) / 2;
    const h = a.f.heading;
    const b = cb.get(mx, mz, 'stucco');
    // the pier, the plinth, the coping
    b.box(a.x, FOOT + 0.62, a.z, 0.42, 1.24, 0.42, h, WALL_W);
    b.box(mx, FOOT + 0.14, mz, 0.26, 0.28, P, h, WALL_W, { faces: '+x-x+y' });
    b.box(mx, FOOT + 1.06, mz, 0.3, 0.07, P, h, WALL_W, { faces: '+x-x+y-y' });
    if (item) addSignQuad(cb.get(mx, mz, 'signCut'), item, mx, FOOT + 0.65, mz, P - 0.42, 0.74, h + Math.PI / 2, null, true);
    world.occ.markRect(mx, mz, 0.5, P, h, 3);
    // a bungalow behind, every 40-60 m where there's room
    if (s - lastHouse > 40 + rnd() * 20) {
      const bw = 14 + rnd() * 6;
      const bd = 9 + rnd() * 3;
      const back = 7 + bd / 2;
      const c = lapAt(track, s + bw / 2, d - back);
      let free = true;
      for (const [u, v] of [[0, 0], [-bw / 2, -bd / 2], [bw / 2, -bd / 2], [-bw / 2, bd / 2], [bw / 2, bd / 2]]) {
        const x = c.x + c.f.tx * u - c.f.rx * v;
        const z = c.z + c.f.tz * u - c.f.rz * v;
        if (world.occ.get(x, z) >= 2) free = false;
      }
      if (!free) continue;
      lastHouse = s;
      const hb = cb.get(c.x, c.z, 'stucco');
      hb.box(c.x, FOOT + 1.9, c.z, bd, 3.8, bw, h, BUNG);
      hb.box(c.x, FOOT + 0.3, c.z, bd + 0.12, 0.6, bw + 0.12, h, C('#bcae94'));
      // its front: tall shuttered windows either side of the door, all round its walls
      const fw = cb.get(c.x, c.z, 'plain');
      for (const [ox, oz, along, n] of [[1, 0, bw, Math.floor(bw / 2.6)], [-1, 0, bw, Math.floor(bw / 2.6)], [0, 1, bd, Math.floor(bd / 2.6)], [0, -1, bd, Math.floor(bd / 2.6)]]) {
        const out = ox ? bd / 2 + 0.04 : bw / 2 + 0.04;
        for (let q = 0; q < n; q++) {
          const o = -along / 2 + ((q + 0.5) * along) / n;
          const door = ox === 1 && q === Math.floor(n / 2);
          const px = c.x + c.f.rx * ox * out + c.f.tx * (ox ? o : oz * out) + (ox ? 0 : c.f.rx * o);
          const pz = c.z + c.f.rz * ox * out + c.f.tz * (ox ? o : oz * out) + (ox ? 0 : c.f.rz * o);
          fw.box(px, FOOT + (door ? 1.25 : 1.75), pz, ox ? 0.08 : 1.0, door ? 2.3 : 1.5, ox ? 1.0 : 0.08, h, door ? C('#5a3b26') : C('#3f5a4e'));
          fw.box(px, FOOT + (door ? 2.48 : 2.58), pz, ox ? 0.12 : 1.2, 0.12, ox ? 1.2 : 0.12, h, C('#f3efe4'));
        }
      }
      // the veranda's posts along its front
      for (let o = -bw / 2 + 1; o <= bw / 2 - 1; o += 2.4) {
        const px = c.x + c.f.tx * o + c.f.rx * (bd / 2 + 1.2);
        const pz = c.z + c.f.tz * o + c.f.rz * (bd / 2 + 1.2);
        hb.box(px, FOOT + 1.45, pz, 0.18, 2.9, 0.18, h, WALL_W);
      }
      // the hipped roof of red tile, out over the veranda
      const roof = new THREE.ConeGeometry(1, 1, 4, 1);
      roof.rotateY(Math.PI / 4);
      const mtx = new THREE.Matrix4().compose(
        new THREE.Vector3(c.x + c.f.rx * 0.6, FOOT + 3.8 + 1.3, c.z + c.f.rz * 0.6),
        new THREE.Quaternion().setFromAxisAngle(_up, h),
        new THREE.Vector3((bd + 3.4) * 0.72, 2.6, (bw + 1.6) * 0.72)
      );
      cb.get(c.x, c.z, 'plain').addGeometry(roof, mtx, ROOF);
      markBuilding(world, [
        [c.x - c.f.tx * bw / 2 - c.f.rx * bd / 2, c.z - c.f.tz * bw / 2 - c.f.rz * bd / 2],
        [c.x + c.f.tx * bw / 2 - c.f.rx * bd / 2, c.z + c.f.tz * bw / 2 - c.f.rz * bd / 2],
        [c.x + c.f.tx * bw / 2 + c.f.rx * bd / 2, c.z + c.f.tz * bw / 2 + c.f.rz * bd / 2],
        [c.x - c.f.tx * bw / 2 + c.f.rx * bd / 2, c.z - c.f.tz * bw / 2 + c.f.rz * bd / 2],
      ]);
      // and a big tree or a palm in its garden
      const g = lapAt(track, s + bw + 3, d - 5);
      world.treeRequests.push({ type: rnd() < 0.5 ? 'rain' : 'palm', x: g.x, z: g.z, lawn: true, tx: g.f.tx, tz: g.f.tz });
    }
  }
}

/**
 * Eros's clock tower (Street View from Churchgate's junction): over the
 * corner of the block nearest the junction, a white tower in two steps, a
 * clock in each face.
 */
function erosClock(ctx, P, h) {
  const { cb, atlas } = ctx;
  const n = P.length / 2;
  let best = 0;
  let bd = Infinity;
  for (let k = 0; k < n; k++) {
    const d = Math.hypot(P[k * 2] - 250, P[k * 2 + 1] - 190);
    if (d < bd) [bd, best] = [d, k];
  }
  // in from the corner a little, square to the street it looks up (Maharshi Karve Road's line)
  let cx = 0;
  let cz = 0;
  for (let k = 0; k < n; k++) {
    cx += P[k * 2] / n;
    cz += P[k * 2 + 1] / n;
  }
  const kx = P[best * 2];
  const kz = P[best * 2 + 1];
  const L = Math.hypot(cx - kx, cz - kz) || 1;
  const x = kx + ((cx - kx) / L) * 4.5;
  const z = kz + ((cz - kz) / L) * 4.5;
  const ry = Math.atan2(kx - cx, kz - cz); // (its face to the junction)
  const WHITE = C('#f3f1ea');
  const b = cb.get(x, z, 'stucco');
  b.box(x, h + 3.6, z, 6.2, 7.2, 6.2, ry, WHITE);
  b.box(x, h + 7.7, z, 5.0, 1.0, 5.0, ry, WHITE);
  b.box(x, h + 8.5, z, 3.6, 0.6, 3.6, ry, C('#e6e2d6'));
  // its piers' lines up the corners
  for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const px = x + Math.cos(ry) * ox * 3.05 + Math.sin(ry) * oz * 3.05;
    const pz = z - Math.sin(ry) * ox * 3.05 + Math.cos(ry) * oz * 3.05;
    b.box(px, h + 3.6, pz, 0.35, 7.4, 0.35, ry, C('#ffffff'));
  }
  const item = atlas.items.has('mb_clock') ? atlas.get('mb_clock') : null;
  if (!item) return;
  for (let f = 0; f < 4; f++) {
    const a = ry + (f * Math.PI) / 2;
    const fx = x + Math.sin(a) * 3.13;
    const fz = z + Math.cos(a) * 3.13;
    addSignQuad(cb.get(fx, fz, 'signBoard'), item, fx, h + 4.4, fz, 3.4, 3.4, a);
  }
}

/**
 * The petrol pump on Veer Nariman Road, under Brabourne Stadium's stand
 * (Street View): a forecourt off the road, a flat canopy with a deep
 * yellow fascia banded in blue on white columns, two islands of
 * dispensers, the sales office behind. Its company invented (no real
 * brand). Built over the map's outline of it.
 */
function fuelStation(ctx, P, nr) {
  const { world, cb, atlas, track } = ctx;
  const n = P.length / 2;
  let x = 0;
  let z = 0;
  for (let k = 0; k < n; k++) {
    x += P[k * 2] / n;
    z += P[k * 2 + 1] / n;
  }
  const i = nr.i;
  const ry = track.heading[i]; // (local z along the road)
  const c = Math.cos(ry);
  const sn = Math.sin(ry);
  // local (u across, v along) -> world
  const W = (u, v) => [x + u * c + v * sn, z - u * sn + v * c];
  const box = (key, u, y, v, w, hh, d, col, opt) => {
    const [px, pz] = W(u, v);
    cb.get(px, pz, key).box(px, y, pz, w, hh, d, ry, col, opt);
  };
  const YEL = C('#f2c21b');
  const BLUE = C('#1d4f9c');
  const WHITE_PAINT = C('#f4f2ea');
  // (which way the road is, across: the canopy's front to it)
  const toRoad = Math.sign((track.x[i] - x) * c - (track.z[i] - z) * sn) || 1;
  box('plain', 0, 0.07, 0, 20, 0.14, 22, C('#c2bdb2'), { faces: '+y' });
  const H = 5.0;
  const CW = 13;
  const CD = 16;
  for (const u0 of [-3.2, 3.2]) {
    // an island along the road: its kerb, two dispensers, two of the canopy's columns
    box('plain', u0, 0.2, 0, 1.4, 0.4, 7.5, YEL);
    for (const o of [-2.0, 2.0]) {
      box('plain', u0, 1.35, o, 0.7, 1.9, 1.2, WHITE_PAINT);
      box('plain', u0, 2.5, o, 0.74, 0.45, 1.25, BLUE);
      box('emissive', u0 + 0.36 * toRoad, 1.6, o, 0.02, 0.32, 0.6, C('#7bd3ff'));
    }
    for (const v of [-3.4, 3.4]) box('plain', u0, H / 2, v, 0.55, H, 0.55, WHITE_PAINT);
  }
  // the canopy: white soffit, the yellow fascia with its blue band
  box('plain', 0, H + 0.55, 0, CW, 1.1, CD, YEL);
  for (const [u, w, d] of [[CW / 2 + 0.02, 0.04, CD], [-CW / 2 - 0.02, 0.04, CD]]) box('plain', u, H + 0.36, 0, w, 0.26, d, BLUE);
  for (const [v, w, d] of [[CD / 2 + 0.02, CW, 0.04], [-CD / 2 - 0.02, CW, 0.04]]) box('plain', 0, H + 0.36, v, w, 0.26, d, BLUE);
  box('emissive', 0, H - 0.01, 0, CW - 1.5, 0.03, CD - 1.5, C('#ffffff').multiplyScalar(0.9), { faces: '-y' });
  const item = atlas.items.has('mb_fuel') ? atlas.get('mb_fuel') : null;
  if (item) {
    for (const side of [1, -1]) {
      const [px, pz] = W(side * (CW / 2 + 0.05), 0);
      addSignQuad(cb.get(px, pz, 'signBoard'), item, px, H + 0.78, pz, 6.5, 6.5 / item.aspect, ry + (side > 0 ? Math.PI / 2 : -Math.PI / 2));
    }
  }
  // the sales office at the back, away from the road
  box('stucco', -toRoad * 8.2, 1.7, 0, 3.6, 3.4, 9, WHITE_PAINT);
  box('plain', -toRoad * 8.2, 3.55, 0, 3.8, 0.4, 9.2, YEL);
  box('glass', -toRoad * 6.38, 1.5, 0, 0.05, 2.0, 6, GLASS_DARK);
  world.occ.markRect(x, z, 20, 22, ry, 3);
  markStructure(world, x, z, CW + 1, CD + 1, ry);
  world.clear.markRect(x, z, CW, CD, ry, 0, H + 3);
  for (const u0 of [-3.2, 3.2]) for (const v of [-3.4, 3.4]) world.solids?.pole(...W(u0, v), 0.4);
  world.landmarks.push({ name: 'petrol pump', x, z });
}

/**
 * Shops along a building's ground floor, on its faces to the street (Veer
 * Nariman Road's, Street View: jewellers, cafés, a restaurant under a blue
 * awning, a pizzeria's red ones at Soona Mahal): dark glass, an awning
 * over it, the name board above. Invented names (no real brand); the odd
 * jeweller hangs marigold strings.
 */
function shopFronts(ctx, P, name) {
  const { world, cb, atlas } = ctx;
  const grid = world.trackGrid;
  const near = {};
  const rnd = mulberry32(Math.round(Math.abs(P[0] * 31 + P[1] * 17)) + 3);
  const SHOP_KEYS = MUMBAI_SHOPS.map((_, k) => 'mbshop_' + k).filter((k) => atlas.items.has(k));
  if (!SHOP_KEYS.length) return;
  const AWNINGS = [C('#1f5fae'), C('#b3261e'), C('#2e7d4f'), C('#7a2f3a'), C('#e0a31a')];
  for (const [ax, az, bx, bz, nx, nz, len] of edgesOf(P)) {
    if (len < 4.5) continue;
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    const m = grid.nearest(mx, mz, near);
    if (!m || m.dist > 45) continue;
    // a face to the road: the road straight out from it
    const tx = world.track.x[m.i] - mx;
    const tz = world.track.z[m.i] - mz;
    if ((nx * tx + nz * tz) / (Math.hypot(tx, tz) || 1) < 0.6) continue;
    const ux = (bx - ax) / len;
    const uz = (bz - az) / len;
    const ry = Math.atan2(nx, nz); // (facing out)
    const count = Math.max(1, Math.round(len / 7));
    const w = len / count;
    for (let q = 0; q < count; q++) {
      const t = (q + 0.5) * w;
      const px = ax + ux * t + nx * 0.06;
      const pz = az + uz * t + nz * 0.06;
      const shop = Math.floor(rnd() * SHOP_KEYS.length);
      const red = name === 'Soona Mahal';
      const col = red ? AWNINGS[1] : AWNINGS[Math.floor(rnd() * AWNINGS.length)];
      const b = cb.get(px, pz, 'plain');
      // (from the ground up: the shop's glass and door to 2.45 m, a small
      // awning sloping out over the footpath under its board, the board on a
      // dark fascia above, and the first floor's balconies only from 3.9 m:
      // from a driver's eye, a couple of metres up, nothing covers the name)
      b.box(px, FOOT + 1.275, pz, w - 0.7, 2.35, 0.08, ry, GLASS_DARK);
      b.box(px, FOOT + 2.5, pz, w - 0.5, 0.12, 0.14, ry, C('#2a2c2f'));
      const ox = px + nx * 0.65;
      const oz = pz + nz * 0.65;
      const aw = new THREE.Matrix4().compose(new THREE.Vector3(ox, FOOT + 2.59, oz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, ry, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
      b.addGeometry(new THREE.BoxGeometry(w - 0.6, 0.06, 1.3), aw, col);
      // the fascia, and the name board on it
      b.box(px + nx * 0.03, FOOT + 3.2, pz + nz * 0.03, w - 0.4, 0.8, 0.1, ry, C('#1d1e20'));
      const item = atlas.get(SHOP_KEYS[shop % SHOP_KEYS.length]);
      const bh = 0.7;
      const bw = Math.min(w - 0.8, bh * item.aspect);
      const sx = px + nx * 0.1;
      const sz = pz + nz * 0.1;
      addSignQuad(cb.get(sx, sz, 'signBoard'), item, sx, FOOT + 3.2, sz, bw, bh, ry);
      // marigold strings across a jeweller's front, hung from its frame
      if (MUMBAI_SHOPS[shop % MUMBAI_SHOPS.length][4] === 'gold') {
        for (let g = -(w - 1.2) / 2; g <= (w - 1.2) / 2 + 1e-6; g += 0.5) {
          const gx = px + ux * g + nx * 0.2;
          const gz = pz + uz * g + nz * 0.2;
          b.box(gx, FOOT + 2.05, gz, 0.09, 0.8, 0.09, ry, C('#f08a1c'));
        }
      }
    }
  }
}

/**
 * Along the promenade by the kerb (Street View): the electricity company's
 * feeder pillars, red with a black foot, in twos; and at the junctions, the
 * chowk's name on a brown board on two posts, facing the road.
 */
function promenadeFurniture(ctx) {
  const { world, cb, atlas } = ctx;
  const { F } = ctx.wall;
  const at = (u) => F[Math.max(0, Math.min(F.length - 1, Math.round(u / FRONT_STEP)))];
  const P = (f, d, o = 0) => [f.x - f.rx * d + f.tx * o, f.z - f.rz * d + f.tz * o];
  const onLap = onLapRoad(world);
  const RED = C('#c62a1f');
  const RED_OLD = C('#8c3a2c');
  const BLACK = C('#1b1b1b');
  // (the pair Street View passes before Dinshaw Wachha Road, 752; and on along the promenade)
  for (const u of [752, 1112, 1486, 1852]) {
    const f = at(u);
    for (const [o, col] of [[0, RED], [1.6, RED_OLD]]) {
      const [x, z] = P(f, CROSS.HW + CROSS.CURB + 1.45, o);
      if (onLap(x, z, 0.6)) continue;
      const b = cb.get(x, z, 'plain');
      b.box(x, FOOT + 0.8, z, 0.62, 1.0, 1.15, f.heading, col);
      b.box(x, FOOT + 0.15, z, 0.64, 0.3, 1.17, f.heading, BLACK);
      b.box(x, FOOT + 1.33, z, 0.68, 0.06, 1.22, f.heading, col.clone().multiplyScalar(0.8));
      world.solids?.offer(x, z, 0.32, 0.6, f.heading, FOOT, FOOT + 1.3, false, 'metal');
    }
  }
  // the chowks' boards, just past each junction going north (Street View: Dinshaw Wachha Road's, 812)
  const S = MARINE_SPINE;
  const item = atlas.items.has('mb_notice') ? atlas.get('mb_notice') : null;
  for (const u of [S.at_.dinshaw + 10, S.at_.kilachand + 14, S.at_.dRoad + 12]) {
    const f = at(u);
    const [x, z] = P(f, CROSS.HW + CROSS.CURB + 3.6);
    if (onLap(x, z, 0.6)) continue;
    const ry = f.heading - Math.PI / 2; // (its face to the road)
    const b = cb.get(x, z, 'plain');
    const WOOD = C('#5b3a24');
    for (const o of [-0.78, 0.78]) b.box(x + f.tx * o, FOOT + 1.15, z + f.tz * o, 0.12, 2.3, 0.12, f.heading, WOOD);
    b.box(x, FOOT + 1.85, z, 0.08, 1.0, 1.7, f.heading, WOOD);
    if (item) for (const side of [0, Math.PI]) {
      const sx = x - Math.sin(ry + side) * -0.045;
      const sz = z - Math.cos(ry + side) * -0.045;
      addSignQuad(cb.get(sx, sz, 'signBoard'), item, sx, FOOT + 1.85, sz, 1.55, 0.9, ry + side);
    }
  }
}

/**
 * The streets off the lap, as South Mumbai's are (Street View: the lanes
 * off Marine Drive, Veer Nariman Road, round the Oval, off Madame Cama
 * Road): a footpath either side, paved, on a kerb painted black and white
 * at the corners, and a row of big old trees along it (rain trees,
 * gulmohar, the odd coconut palm), close enough that their crowns meet
 * over the street. Within sight of the lap only.
 */
function sideStreetDress(ctx) {
  const { world, track, geo, cb, lite } = ctx;
  const grid = world.trackGrid;
  const mask = world.buildMask;
  const near = {};
  const rnd = mulberry32(2207);
  const REACH = 150; // m from the lap
  const WALK = 2.6;
  const KERB_H = 0.16;
  const STEP = 2;
  const TREE_EVERY = lite ? 22 : 15;
  const PAVE = C('#c9c4b8');
  const KERB_W = C('#e4e2dc');
  const KERB_B = C('#262626');
  const scale = track.layout.geo.scale;
  const maxCls = scale >= 0.7 ? 4 : 3;
  const built = (x, z) => mask && mask.get(x, z) === 1;
  // every street's centre line in a hash grid: a footpath stops where it would cross another street
  const CELL = 24;
  const segs = new Map();
  geo.roads.forEach((r, ri) => {
    if (r.cls > maxCls || r.tunnel) return;
    const hw = streetWidth(track.layout, r) / 2;
    for (let k = 0; k + 3 < r.pts.length; k += 2) {
      const sg = [r.pts[k], r.pts[k + 1], r.pts[k + 2], r.pts[k + 3], hw, ri];
      const x0 = Math.floor(Math.min(sg[0], sg[2]) / CELL) - 1;
      const x1 = Math.floor(Math.max(sg[0], sg[2]) / CELL) + 1;
      const z0 = Math.floor(Math.min(sg[1], sg[3]) / CELL) - 1;
      const z1 = Math.floor(Math.max(sg[1], sg[3]) / CELL) + 1;
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
        const key = i + ',' + j;
        if (!segs.has(key)) segs.set(key, []);
        segs.get(key).push(sg);
      }
    }
  });
  const onStreet = (x, z, self) => {
    for (const [ax, az, bx, bz, hw, ri] of segs.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || []) {
      if (ri === self) continue;
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz || 1e-6;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < hw + 0.3) return true;
    }
    return false;
  };
  for (const [ri, road] of geo.roads.entries()) {
    if (road.cls > maxCls || road.tunnel || road.bridge || road.cls < 1) continue;
    const half = streetWidth(track.layout, road) / 2;
    const P = road.pts;
    // resampled every STEP m
    const S = [];
    for (let k = 0; k + 3 < P.length; k += 2) {
      const [ax, az, bx, bz] = [P[k], P[k + 1], P[k + 2], P[k + 3]];
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / STEP));
      for (let t = 0; t < n; t++) S.push([ax + ((bx - ax) * t) / n, az + ((bz - az) * t) / n]);
    }
    if (P.length >= 2) S.push([P[P.length - 2], P[P.length - 1]]);
    if (S.length < 3) continue;
    let along = 0;
    const nextTree = [rnd() * TREE_EVERY, rnd() * TREE_EVERY];
    for (let k = 0; k + 1 < S.length; k++) {
      const [ax, az] = S[k];
      const [bx, bz] = S[k + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.2) continue;
      along += L;
      const m = grid.nearest((ax + bx) / 2, (az + bz) / 2, near);
      if (!m || m.dist > REACH) continue;
      const tx = (bx - ax) / L;
      const tz = (bz - az) / L;
      const nx = -tz;
      const nz = tx;
      for (const [si, side] of [[0, -1], [1, 1]]) {
        const d0 = half + 0.1;
        const d1 = half + WALK;
        const mx = (ax + bx) / 2 + nx * side * (d0 + d1) / 2;
        const mz = (az + bz) / 2 + nz * side * (d0 + d1) / 2;
        // (not on the lap's road or its footpaths, the map's other streets, nor inside a building)
        if (grid.onRoad(mx, mz, 0.5) || built(mx, mz) || onStreet(mx, mz, ri)) continue;
        if (ctx.wall.inside(mx, mz)) continue;
        const p = (x, z, d, y) => [x + nx * side * d, y, z + nz * side * d];
        const a0 = p(ax, az, d0, KERB_H);
        const a1 = p(ax, az, d1, KERB_H);
        const b0 = p(bx, bz, d0, KERB_H);
        const b1 = p(bx, bz, d1, KERB_H);
        const w = cb.get(mx, mz, 'paver');
        if (side > 0) w.quad(a0, b0, b1, a1, [a0[0] / 2, a0[2] / 2, b0[0] / 2, b0[2] / 2, b1[0] / 2, b1[2] / 2, a1[0] / 2, a1[2] / 2], PAVE, [0, 1, 0]);
        else w.quad(a1, b1, b0, a0, [a1[0] / 2, a1[2] / 2, b1[0] / 2, b1[2] / 2, b0[0] / 2, b0[2] / 2, a0[0] / 2, a0[2] / 2], PAVE, [0, 1, 0]);
        // its kerb's face to the street, in black and white blocks
        const f0 = p(ax, az, d0, 0);
        const f1 = p(bx, bz, d0, 0);
        const col = Math.floor(along / 1.2) % 2 ? KERB_B : KERB_W;
        if (side > 0) cb.get(mx, mz, 'plain').quad(f0, f1, b0, a0, undefined, col, [-nx, 0, -nz]);
        else cb.get(mx, mz, 'plain').quad(f1, f0, a0, b0, undefined, col, [nx, 0, nz]);
        world.occ.markRect(mx, mz, WALK, L + 0.4, Math.atan2(tx, tz), 2);
        // its trees, along the footpath's outer edge
        if (along >= nextTree[si]) {
          nextTree[si] = along + TREE_EVERY * (0.8 + rnd() * 0.45);
          const [qx, , qz] = p((ax + bx) / 2, (az + bz) / 2, d1 - 0.7, 0);
          if (grid.onRoad(qx, qz, 2.5) || built(qx, qz) || onStreet(qx, qz, ri)) continue;
          const t = rnd();
          world.treeRequests.push({ type: t < 0.5 ? 'rain' : t < 0.82 ? 'round' : 'palm', x: qx, z: qz, s: 0.85 + rnd() * 0.25, lawn: true, tx, tz });
        }
      }
    }
  }
}

/** Two geometries as one (position and normal only). */
function mergeTwo(a, b) {
  for (const g of [a, b]) {
    g.deleteAttribute('uv');
    if (g.index) g.copy(g.toNonIndexed());
  }
  const pos = new Float32Array(a.attributes.position.count * 3 + b.attributes.position.count * 3);
  pos.set(a.attributes.position.array, 0);
  pos.set(b.attributes.position.array, a.attributes.position.count * 3);
  const nor = new Float32Array(pos.length);
  nor.set(a.attributes.normal.array, 0);
  nor.set(b.attributes.normal.array, a.attributes.normal.count * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

/**
 * The box junctions off Marine Drive (Street View): the grid painted over
 * Churchgate's junction and Hutatma Rajguru Chowk's (the Air India
 * Building's is Marine Drive's own: boxJunctions). Painted where the lap's
 * own road is.
 */
function lapBoxes(ctx) {
  const { track, cb } = ctx;
  const m = track.layout.marks;
  if (m?.churchgate === undefined) return;
  const PAINT = C('#e7e4da');
  const GRID = 1.9;
  const LINE = 0.14;
  const STEP = 0.5;
  const pj = { index: 0, s: 0, d: 0, y: 0 };
  const box = (s, dOff, A, B) => {
    const { f, x: cx, z: cz } = lapAt(track, s, dOff);
    const ux = Math.sin(f.heading);
    const uz = Math.cos(f.heading);
    const vx = uz;
    const vz = -ux;
    const sMid = track.wrapS(s);
    // the road's height under (x, z), or null off the lap's own road here
    const road = (x, z) => {
      track.project(x, z, -1, pj);
      if (Math.abs(pj.d) > CROSS.HW - 0.3 || Math.abs(track.deltaS(sMid, pj.s)) > Math.max(A, B) + 8) return null;
      return pj.y;
    };
    const strip = (x0, z0, x1, z1, nx, nz) => {
      const ya = road(x0, z0);
      const yb = road(x1, z1);
      if (ya === null || yb === null) return;
      // (wound to face up whichever way the line runs: the lines across the
      // box run the other way round from the ones along it)
      const up = (z1 - z0) * nx - (x1 - x0) * nz > 0;
      const h = (up ? 1 : -1) * LINE / 2;
      const a = [x0 - nx * h, ya + 0.026, z0 - nz * h];
      const b = [x1 - nx * h, yb + 0.026, z1 - nz * h];
      const c = [x1 + nx * h, yb + 0.026, z1 + nz * h];
      const d = [x0 + nx * h, ya + 0.026, z0 + nz * h];
      cb.get(x0, z0, 'plain').quad(a, b, c, d, undefined, PAINT, [0, 1, 0]);
    };
    for (let v = -B; v <= B + 1e-6; v += GRID) {
      for (let u = -A; u < A; u += STEP) {
        const x0 = cx + ux * u + vx * v;
        const z0 = cz + uz * u + vz * v;
        strip(x0, z0, x0 + ux * STEP, z0 + uz * STEP, vx, vz);
      }
    }
    for (let u = -A; u <= A + 1e-6; u += GRID) {
      for (let v = -B; v < B; v += STEP) {
        const x0 = cx + ux * u + vx * v;
        const z0 = cz + uz * u + vz * v;
        strip(x0, z0, x0 + vx * STEP, z0 + vz * STEP, ux, uz);
      }
    }
  };
  box(track.cpS[m.churchgate] - 6, 3, 18, 16);
  if (m.madameCama !== undefined) box(track.cpS[m.madameCama] + 118, 0, 15, 12);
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
