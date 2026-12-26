import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { CROSS } from '../track/roadMesh.js';
import { TrackGrid } from './streets.js';
import { Occupancy } from './occupancy.js';
import { mulberry32, makeCanvas, canvasTexture, grateTexture } from './textures.js';
import { paintWorld, RAMP_SOFT, setWallDetail } from './materials.js';
import { layFronts, ROWS } from './bangkokPlan.js';
import { buildFronts, buildAwnings, frontMaterials, standsRound } from './bangkokFronts.js';
import { markMaterials } from './bangkokMats.js';
import { buildMarks } from './bangkokMarks.js';
import { buildGates } from './bangkokTemples.js';
import { streetTrees, streetFurniture, walkers } from './bangkokStreet.js';
import { buildCables } from './bangkokCables.js';
import { buildSigns } from './bangkokNeon.js';
import { buildStalls, stallMaterials } from './bangkokStalls.js';
import { buildCourt } from './bangkokCourt.js';
import { Crowd } from '../people/Crowd.js';
import { lapReach } from './bangkokKit.js';
import { gantryLegs } from './props.js';

/**
 * Yaowarat, Bangkok's Chinatown, at 1:1 (layout.bangkok: the track yaowarat): the real map
 * (OpenStreetMap), the satellite view and photographs of the street (Wikimedia Commons, looked
 * at, never used as textures), December 2026.
 *
 *  - here: the ground, the Ong Ang canal sunk in its walls between its two walks, the footpaths
 *    paved out to the real fronts, the planted island at the Odeon Circle, the road's lines,
 *    arrows and red crossings, the covers and grates;
 *  - bangkokPlan.js: what stands along each side, stretch by stretch;
 *  - bangkokFronts.js: the shophouses, bay by bay, and the houses behind them;
 *  - bangkokMarks.js: the buildings there is one of, on their own outlines;
 *  - bangkokTemples.js: the gates, the shrines, the temples;
 *  - bangkokNeon.js: the signs, and the light they throw (their lettering: bangkokSignSheet.js);
 *  - bangkokCables.js: the black cables, Charoen Krung's poles;
 *  - bangkokStreet.js: the trees, what stands on the footpaths, whoever walks by;
 *  - bangkokStalls.js: the food street.
 */
export function buildYaowarat(world) {
  const { track } = world;
  const geo = track.geo;
  if (!geo) return null;
  const group = new THREE.Group();
  group.name = 'yaowarat';
  const cb = new ChunkedBuilder(240);
  world.trackGrid ||= new TrackGrid(track);
  {
    const o = world.occ;
    world.buildMask = new Occupancy(o.minX, o.minZ, o.minX + o.w * o.cell, o.minZ + o.h * o.cell, 1);
  }
  world.treeRequests ||= [];
  const ctx = { world, track, geo, cb, group, lite: world.lite, hq: world.hq, atlas: world.atlas, rnd: mulberry32(2440), glow: [], mats: {}, far: lapReach(track) };
  layFronts(ctx);
  // (what stands or lies open there, sample by sample: null in a row of shophouses)
  ctx.openLots = { L: new Array(track.N).fill(null), R: new Array(track.N).fill(null) };
  for (const lot of ctx.lots) {
    if (ROWS.has(lot.kind)) continue;
    const a = Math.floor(lot.s0 / track.ds), b = a + Math.ceil(lot.len / track.ds);
    for (let i = a; i < b; i++) ctx.openLots[lot.side][i % track.N] = lot.kind;
  }
  frontMaterials(ctx);
  markMaterials(ctx);
  buildMarks(ctx);
  buildGates(ctx);
  buildFronts(ctx);
  for (const m of ground(ctx)) group.add(m);
  paving(ctx);
  island(ctx);
  streetTrees(ctx);
  buildSigns(ctx);
  stallMaterials(ctx);
  buildCables(ctx);
  ctx.crowd = new Crowd({ lite: world.lite, seed: 2551 });
  streetFurniture(ctx);
  // (the awnings now, clear of the trees, the plates and the poles; of the start's legs and the junctions' signs, which come later)
  for (const p of ctx.poles || []) standsRound(ctx, p.x, p.z, 0.3, 0, 9.7);
  for (const p of gantryLegs(track)) standsRound(ctx, p.x, p.z, 1.15, 0, 14);
  for (const j of track.junctions || []) for (const e of [-1, 1]) {
    const p = at(track, j.s + e * (Math.max(1.2, j.span - 0.8) + 0.8), 0);
    const d = track.warpD(track.indexAt(((j.s + e * (Math.max(1.2, j.span - 0.8) + 0.8)) % track.length + track.length) % track.length), j.side * (CROSS.HW + 1.3));
    standsRound(ctx, p.x + p.rx * d, p.z + p.rz * d, 0.45, 2, 3.15);
  }
  buildAwnings(ctx);
  buildStalls(ctx);
  buildCourt(ctx);
  walkers(ctx);
  ctx.crowd.build(world, group);
  // (the road's paint and the covers in it wait for the traffic lights, streetProps.js: each has its crossing just past its stop line)
  world.paintRoad = (lights) => {
    const list = crossings(track, lights.map((l) => l.s));
    group.add(roadPaint(ctx, list));
    covers(ctx, list);
  };
  cb.build(
    group,
    {
      plain: world.mats.plain,
      stucco: world.mats.stucco,
      concrete: world.mats.concrete,
      paver: world.mats.paver,
      yard: ctx.mats.yard,
      brickwalk: ctx.mats.brickwalk,
      curb: world.mats.curb,
      grass: world.mats.grass,
      grate: ctx.mats.grate,
      ...ctx.mats,
    },
    new Set(['plain', 'metal', 'stucco', 'concrete', ...(ctx.shadowKeys || [])])
  );
  return group;
}

const C = (h) => new THREE.Color(h);
const WHITE = new THREE.Color(1, 1, 1);

/** A point off the lap: s metres along it, d metres out (right positive). */
export function at(track, s, d, out = {}) {
  track.frameAt(((s % track.length) + track.length) % track.length, _f);
  out.x = _f.x + _f.rx * d;
  out.z = _f.z + _f.rz * d;
  out.h = _f.heading;
  out.tx = _f.tx;
  out.tz = _f.tz;
  out.rx = _f.rx;
  out.rz = _f.rz;
  return out;
}
const _f = {};

/** Is (x, z) in the ring P (flat x, z)? */
export function inRing(P, x, z) {
  let c = false;
  for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
    if (P[i + 1] > z !== P[j + 1] > z && x < ((P[j] - P[i]) * (z - P[i + 1])) / (P[j + 1] - P[i + 1]) + P[i]) c = !c;
  }
  return c;
}

// ---------------------------------------------------------------- textures

/** A concrete yard: poured slabs, their joints, patches and stains. 4 m to a tile of 8. */
function yardTexture() {
  const S = 512;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const r = mulberry32(77);
  g.fillStyle = '#a5a198';
  g.fillRect(0, 0, S, S);
  for (let k = 0; k < 4; k++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '120,116,108' : '188,184,174'},${0.1 + r() * 0.12})`;
    g.fillRect((k % 2) * 256, (k >> 1) * 256, 256, 256);
  }
  for (let k = 0; k < 1400; k++) {
    const a = 0.03 + r() * 0.08;
    g.fillStyle = r() < 0.6 ? `rgba(70,66,60,${a})` : `rgba(225,222,212,${a})`;
    const s = 1 + r() * 5;
    g.fillRect(r() * S, r() * S, s, s * (0.5 + r()));
  }
  for (let k = 0; k < 14; k++) {
    const x = r() * S, y = r() * S, q = 14 + r() * 46;
    const gr = g.createRadialGradient(x, y, 0, x, y, q);
    gr.addColorStop(0, `rgba(58,54,48,${0.1 + r() * 0.16})`);
    gr.addColorStop(1, 'rgba(58,54,48,0)');
    g.fillStyle = gr;
    g.fillRect(x - q, y - q, q * 2, q * 2);
  }
  g.strokeStyle = 'rgba(66,62,56,0.75)';
  g.lineWidth = 2;
  for (const p of [0, 256]) {
    g.beginPath();
    g.moveTo(p + 1, 0);
    g.lineTo(p + 1, S);
    g.moveTo(0, p + 1);
    g.lineTo(S, p + 1);
    g.stroke();
  }
  return canvasTexture(c, { repeat: true, aniso: 8 });
}

/** The canal walks' small brick-coloured setts in a basket weave, 2 m to a tile. */
function brickWalkTexture() {
  const S = 256;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const r = mulberry32(31);
  g.fillStyle = '#6f5a4a';
  g.fillRect(0, 0, S, S);
  const q = 32;
  for (let y = 0; y < S / q; y++) for (let x = 0; x < S / q; x++) {
    const across = (x + y) % 2 === 0;
    for (let k = 0; k < 2; k++) {
      const v = 0.86 + r() * 0.24;
      g.fillStyle = `rgb(${Math.round(164 * v)},${Math.round(122 * v)},${Math.round(94 * v)})`;
      if (across) g.fillRect(x * q + 1, y * q + k * 16 + 1, 30, 14);
      else g.fillRect(x * q + k * 16 + 1, y * q + 1, 14, 30);
    }
  }
  return canvasTexture(c, { repeat: true, aniso: 8 });
}

let WATER_TEX = null;
/** Still canal water: dark green, a slow drift of ripples and floating leaves. */
function waterTexture() {
  if (WATER_TEX) return WATER_TEX;
  const S = 256;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const r = mulberry32(5);
  g.fillStyle = '#2f4238';
  g.fillRect(0, 0, S, S);
  for (let k = 0; k < 260; k++) {
    g.strokeStyle = r() < 0.5 ? `rgba(112,140,118,${0.05 + r() * 0.12})` : `rgba(14,26,20,${0.08 + r() * 0.16})`;
    g.lineWidth = 1 + r() * 2.4;
    const x = r() * S, y = r() * S, w = 14 + r() * 50;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + w / 2, y + (r() - 0.5) * 9, x + w, y + (r() - 0.5) * 4);
    g.stroke();
  }
  WATER_TEX = canvasTexture(c, { repeat: true, aniso: 4 });
  return WATER_TEX;
}

// ---------------------------------------------------------------- the ground and the canal

const WATER_Y = -1.75;
const DECK_Y = 0.22; // (the footpaths' top)

/**
 * The town's ground: concrete yards out past the map, the canal cut out of it; its water between
 * concrete walls with a capping beam; the walks along both banks a step down from the street.
 */
function ground(ctx) {
  const { world, track, geo } = ctx;
  const out = [];
  const bb = track.layout.cityBounds;
  const M = 420;
  const canal = (ctx.canal = (geo.green || []).filter((g) => g.kind === 'water').map((g) => g.pts).filter((P) => {
    // (the Ong Ang canal: the long one that crosses the lap)
    let z0 = Infinity, z1 = -Infinity;
    for (let k = 1; k < P.length; k += 2) [z0, z1] = [Math.min(z0, P[k]), Math.max(z1, P[k])];
    return z1 - z0 > 900 && P[0] < 0;
  }));
  let x0 = bb.minX - M, x1 = bb.maxX + M, z0 = bb.minZ - M, z1 = bb.maxZ + M;
  for (const P of canal) for (let k = 0; k < P.length; k += 2) {
    x0 = Math.min(x0, P[k] - 20);
    x1 = Math.max(x1, P[k] + 20);
    z0 = Math.min(z0, P[k + 1] - 20);
    z1 = Math.max(z1, P[k + 1] + 20);
  }
  const shape = new THREE.Shape([new THREE.Vector2(x0, -z1), new THREE.Vector2(x1, -z1), new THREE.Vector2(x1, -z0), new THREE.Vector2(x0, -z0)]);
  const ring = (P) => {
    const pts = [];
    for (let k = 0; k < P.length; k += 2) pts.push(new THREE.Vector2(P[k], -P[k + 1]));
    return pts;
  };
  shape.holes = canal.map((P) => new THREE.Path(ring(P)));
  const g = new THREE.ShapeGeometry(shape);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, pos.getX(k) / 8, pos.getY(k) / 8);
  const flat = (map, o = {}) => paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, map, ...o }), { paint: 0.4, grime: 0.3, road: true });
  const mat = flat(yardTexture(), { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  // (poured concrete, its joints 2 m apart: the damaged floor's blotches read as camouflage)
  if (ctx.hq) setWallDetail(mat, ctx.hq.walls.concrete_wall_001, 0.8, { tile: 6, flat: true });
  ctx.mats.yard = flat(mat.map);
  if (ctx.hq) setWallDetail(ctx.mats.yard, ctx.hq.walls.concrete_wall_001, 0.8, { tile: 6, flat: true });
  ctx.mats.brickwalk = flat(brickWalkTexture());
  const m = new THREE.Mesh(g, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = -0.03;
  m.receiveShadow = true;
  m.name = 'yaowarat:ground';
  out.push(m);
  // (the shared plane down below the canal's bed; World._groundFor puts it back for any other track)
  if (world.ground) world.ground.position.y = -3.2;
  // ---- the water
  const tex = waterTexture();
  const wmat = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, map: tex }), { paint: 0.25, grime: 0, road: true });
  for (const P of canal) {
    const wg = new THREE.ShapeGeometry(new THREE.Shape(ring(P)));
    const wp = wg.attributes.position, wu = wg.attributes.uv;
    for (let k = 0; k < wu.count; k++) wu.setXY(k, wp.getX(k) / 7, wp.getY(k) / 7);
    const w = new THREE.Mesh(wg, wmat);
    w.rotation.x = -Math.PI / 2;
    w.position.y = WATER_Y;
    w.name = 'yaowarat:canal';
    let last = performance.now();
    w.onBeforeRender = () => {
      const now = performance.now();
      tex.offset.y += ((now - last) / 1000) * 0.012; // (hardly moving)
      last = now;
    };
    out.push(w);
  }
  canalBanks(ctx, canal);
  return out;
}

const CONC = C('#a9a59b'), CONC_D = C('#7d7a72'), CONC_L = C('#d9d5ca'), IRON = C('#20262a');

/** The canal's walls, the walks and planters along its banks, the balustrades; the two bridges' parapets over it. */
function canalBanks(ctx, canal) {
  const { world, track, cb, rnd } = ctx;
  const near = {};
  const offRoad = (x, z, r) => {
    const q = world.trackGrid.nearest(x, z, near);
    return !q || Math.abs(q.d) > Math.abs(track.warpD(q.i, CROSS.walkEnd)) + r || q.dist > 40;
  };
  const inView = (x, z) => ctx.far(x, z) < (ctx.lite ? 130 : 210);
  for (const P of canal) {
    const n = P.length / 2;
    let A = 0;
    for (let k = 0; k < n; k++) A += P[k * 2] * P[((k + 1) % n) * 2 + 1] - P[((k + 1) % n) * 2] * P[k * 2 + 1];
    const w = Math.sign(A) || 1; // (which way round the ring runs)
    let along = 0;
    for (let k = 0; k < n; k++) {
      const ax = P[k * 2], az = P[k * 2 + 1], bx = P[((k + 1) % n) * 2], bz = P[((k + 1) % n) * 2 + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.2) continue;
      const tx = (bx - ax) / L, tz = (bz - az) / L;
      // out of the water, up onto the bank
      const nx = tz * w, nz = -tx * w;
      // (in short pieces by the road: under it the wall stops below the deck, beside it the walk stands on it)
      const mid = [ax + bx, az + bz].map((v) => v / 2), by = ctx.far(mid[0], mid[1]) < L / 2 + 26;
      const steps = Math.max(1, Math.round(L / (by ? 1.5 : 6))), every = by ? 4 : 1;
      for (let q = 0; q < steps; q++) {
        const u0 = (q / steps) * L, u1 = ((q + 1) / steps) * L, um = (u0 + u1) / 2, ln = u1 - u0;
        const x = ax + tx * um, z = az + tz * um;
        along += ln;
        if (!inView(x, z)) continue;
        const ry = Math.atan2(nx, nz);
        const B = cb.get(x, z, 'plain'), under = [-0.5, 0, 0.5].some((v) => !offRoad(x + tx * ln * v, z + tz * ln * v, 1.25));
        // the wall down to the water, its beam along the top
        const head = under ? -0.4 : -0.08;
        B.box(x + nx * 0.12, (WATER_Y - 0.5 + head) / 2, z + nz * 0.12, ln + 0.05, head - WATER_Y + 0.5, 0.24, ry, CONC_D);
        if (under) {
          B.box(x + nx * 0.1, -0.5, z + nz * 0.1, ln + 0.03, 0.3, 0.42, ry, CONC); // (under a bridge)
          continue;
        }
        B.box(x + nx * 0.1, 0, z + nz * 0.1, ln + 0.03, 0.32, 0.42, ry, CONC);
        // the walk: brick setts, up on the beam's level
        const c0 = [x - tx * ln / 2, z - tz * ln / 2], c1 = [x + tx * ln / 2, z + tz * ln / 2];
        const W = 6.6;
        const q4 = [[c0[0] + nx * 0.3, c0[1] + nz * 0.3], [c1[0] + nx * 0.3, c1[1] + nz * 0.3], [c1[0] + nx * W, c1[1] + nz * W], [c0[0] + nx * W, c0[1] + nz * W]];
        up(cb.get(x, z, 'brickwalk'), q4, 0.13, 2);
        world.occ.markRect(x + nx * 3.2, z + nz * 3.2, W + 0.6, ln + 0.2, ry + Math.PI / 2, 3);
        // the planter at the edge, its hedge, and a tree every other one
        if (q % (2 * every) === 0 || steps === 1) {
          const lp = Math.min(ln * every * 0.72, 4.4, ln * (steps - q) * 2);
          B.box(x + nx * 1.0, 0.34, z + nz * 1.0, lp, 0.46, 1.0, ry, CONC_L);
          cb.get(x, z, 'grass').box(x + nx * 1.0, 0.72, z + nz * 1.0, lp - 0.2, 0.36, 0.8, ry, WHITE);
          if (rnd() < 0.72 && offRoad(x, z, 4)) world.treeRequests.push({ x: x + nx * 1.0, z: z + nz * 1.0, type: 'slim', s: 0.66 + rnd() * 0.24, y: 0.5 });
        }
        // the balustrade along the water: white posts, two rails
        for (let v = 0; v < (by ? 1 : 2); v++) {
          const px = x + tx * (by ? 0 : v - 0.5) * ln * 0.5 + nx * 0.22, pz = z + tz * (by ? 0 : v - 0.5) * ln * 0.5 + nz * 0.22;
          cb.get(px, pz, 'stucco').box(px, 0.62, pz, 0.2, 1.0, 0.2, ry, CONC_L);
        }
        for (const y of [0.55, 0.98]) B.box(x + nx * 0.22, y, z + nz * 0.22, ln, 0.06, 0.06, ry, IRON);
      }
    }
  }
}

/** A quad facing up through four points [x, z] (in order round it), at height y, mapped by the world (m to a tile). */
export function up(B, q, y, tile = 2, col = WHITE) {
  const a = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]);
  const p = (a < 0 ? q : [q[0], q[3], q[2], q[1]]).map((v) => [v[0], y, v[1]]);
  B.quad(p[0], p[1], p[2], p[3], p.flatMap((v) => [v[0] / tile, v[2] / tile]), col, [0, 1, 0]);
}

// ---------------------------------------------------------------- the footpaths, out to the fronts

/** Kinds whose paving runs on past the footpath into the open, and how far (m). */
/** Kinds with ground of their own (or none): grass, stone, water, a hoarding along the walk. */
const GROUND = new Set(['median', 'circle', 'canal', 'temple', 'shrine', 'forecourt', 'plaza', 'watGate', 'site', 'works', 'guild']);
const AWAY = { forecourt: 26, plaza: 17, canal: 1.3, temple: 0.4, site: 0.4, works: 0.4, guild: 1, shrine: 1 };

/**
 * The paving from the race road's footpath (roadMesh lays it to the walk's width) on to the real
 * fronts, at its level and in its stone; the parapets of the two canal bridges; a kerb-high edge
 * where it ends in the open.
 */
function paving(ctx) {
  const { track, cb, front } = ctx;
  const N = track.N;
  const openAt = ctx.openLots;
  const e0 = {}, e1 = {};
  const mouth = track.mouth || [];
  const to = (ctx.pavedTo = { L: new Float32Array(N), R: new Float32Array(N) }); // (how far out it goes, for the light that falls on it)
  for (const [side, sg] of [['L', -1], ['R', 1]]) {
    const bit = sg < 0 ? 1 : 2;
    // (a corner nothing is built on, the last step before a side street: paved as far as it is open, a hair lower)
    const isOpen = (k) => !GROUND.has(openAt[side][k]) && (!front[side][k] || !!openAt[side][k] || !openAt[side][(k + 1) % N] !== !openAt[side][(k + N - 1) % N]);
    const built = (x, z) => (ctx.world.buildMask ? ctx.world.buildMask.get(x, z) === 1 : ctx.world.occ.get(x, z) >= 3); // (a footbridge's leg stands on it)
    const open = (k, w) => {
      for (let d = w; d < 30; d += 0.5) {
        const x = track.x[k] - track.tz[k] * sg * d, z = track.z[k] + track.tx[k] * sg * d, o = ctx.world.occ.get(x, z);
        if (built(x, z) || (o === 1 && d > w + 2.5) || ctx.far(x, z) < d - 0.5) return d;
      }
      return 30;
    };
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      if (mouth[i] & mouth[j] & bit || (!isOpen(i) && !isOpen(j))) continue;
      const w0 = Math.abs(track.warpD(i, CROSS.walkEnd)), w1 = Math.abs(track.warpD(j, CROSS.walkEnd)), a = open(i, w0), b = open(j, w1);
      if (a - w0 < 0.3 && b - w1 < 0.3) continue;
      const P = (k, d) => [track.x[k] - track.tz[k] * sg * d, track.z[k] + track.tx[k] * sg * d];
      const p = P(i, w0);
      up(cb.get(p[0], p[1], 'paver'), [p, P(i, Math.max(a, w0 + 0.1)), P(j, Math.max(b, w1 + 0.1)), P(j, w1)], DECK_Y - 0.03, 2);
    }
    const reach = (i) => {
      const w = Math.abs(track.warpD(i, CROSS.walkEnd));
      const k = openAt[side][i];
      if (k === 'median' || k === 'circle') return w;
      if (k && AWAY[k]) return w + AWAY[k];
      return Math.max(w, (front[side][i] || w + 1.2) + 0.35);
    };
    // (and right inside a tight corner, where the strips of its two legs meet: a wedge from its middle out)
    for (let i = 0; i < N; i++) {
      const k = track.curv[i] * -sg;
      if (k < 0.05 || k < track.curv[(i + 1) % N] * -sg || k <= track.curv[(i + N - 1) % N] * -sg || mouth[i] & bit || GROUND.has(openAt[side][i])) continue;
      const P = (d, a) => [track.x[i] - track.tz[i] * sg * d + track.tx[i] * a, track.z[i] + track.tx[i] * sg * d + track.tz[i] * a];
      const d0 = 0.9 / k;
      let d1 = d0 + 1;
      while (d1 < 20 && !built(...P(d1, 0))) d1 += 0.5;
      const w = (d1 - d0) * 0.7;
      up(cb.get(...P(d0, 0), 'paver'), [P(d0, -0.2), P(d0, 0.2), P(d1, w), P(d1, -w)], DECK_Y - 0.034, 2);
    }
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      if (mouth[i] & bit || mouth[j] & bit) continue;
      const w0 = Math.abs(track.warpD(i, sg * CROSS.walkEnd)), w1 = Math.abs(track.warpD(j, sg * CROSS.walkEnd));
      const r0 = Math.max(reach(i), openAt[side][i] === openAt[side][j] ? 0 : reach(j)), r1 = Math.max(reach(j), 0);
      if (r0 - w0 < 0.04 && r1 - w1 < 0.04) continue;
      for (const [e, k] of [[e0, i], [e1, j]]) (e.x = track.x[k]), (e.z = track.z[k]), (e.rx = -track.tz[k]), (e.rz = track.tx[k]);
      // (inside a tight bend the far edge would fold back past the bend's middle)
      const lim = (k) => (track.curv[k] * -sg > 0.02 ? Math.min(1e3, 0.92 / Math.abs(track.curv[k])) : 1e3);
      // (and never past where another stretch of the lap is nearer: the two halves of a corner's paving meet)
      const own = (e, w, r) => {
        // (ctx.far is good to a hand or two; where the halves lap a little they are one stone, mapped by the world)
        const near = (d) => ctx.far(e.x + e.rx * sg * d, e.z + e.rz * sg * d) >= d - 0.4;
        for (let d = w; d < r; d += 0.4) if (!near(d)) return d;
        return r;
      };
      const a = own(e0, w0, Math.max(w0, Math.min(r0, lim(i)))), b = own(e1, w1, Math.max(w1, Math.min(r1, lim(j))));
      if (a - w0 < 0.02 && b - w1 < 0.02) continue;
      // (corner to corner with the strip roadMesh lays: no lap to flicker, no crack to see through. A
      // wide court rises a finger to its far side: over a side street's footpath, not through it.)
      const rise = (k, r, w) => (AWAY[openAt[side][k]] > 8 ? Math.min(0.03, (r - w) * 0.004) : 0);
      // (a finger lower inside a tight bend, where it may still meet the footpath of the stretch round the corner)
      const y0 = DECK_Y - (lim(i) < 1e3 ? 0.012 : 0), y1 = DECK_Y - (lim(j) < 1e3 ? 0.012 : 0);
      const ya = y0 + rise(i, a, w0), yb = y1 + rise(j, b, w1);
      to[side][i] = a;
      const q = [[e0.x + e0.rx * (sg * w0), y0, e0.z + e0.rz * (sg * w0)], [e0.x + e0.rx * (sg * a), ya, e0.z + e0.rz * (sg * a)], [e1.x + e1.rx * (sg * b), yb, e1.z + e1.rz * (sg * b)], [e1.x + e1.rx * (sg * w1), y1, e1.z + e1.rz * (sg * w1)]];
      const o = sg > 0 ? q : [q[1], q[0], q[3], q[2]];
      cb.get(q[0][0], q[0][2], 'paver').quad(o[0], o[1], o[2], o[3], o.flatMap((v) => [v[0] / 2, v[2] / 2]), WHITE, [0, 1, 0]);
    }
  }
  ctx.world.pavedY = (x, z) => {
    const d = ctx.far(x, z), i = ctx.far.i, side = (x - track.x[i]) * -track.tz[i] + (z - track.z[i]) * track.tx[i] < 0 ? 'L' : 'R';
    return d <= to[side][i] ? DECK_Y + (AWAY[openAt[side][i]] > 8 ? 0.03 : 0) : null;
  };
  bridges(ctx);
}

/** Over the canal: a white balustrade each side of the race road, its posts on a plinth, lamp standards at the ends. */
function bridges(ctx) {
  const { world, track, cb } = ctx;
  const p = {};
  for (const lot of ctx.lots) {
    if (lot.kind !== 'canal') continue;
    const n = Math.max(1, Math.round(lot.len / 1.6));
    const step = lot.len / n;
    for (let k = 0; k < n; k++) {
      const s = lot.s0 + (k + 0.5) * step;
      const d = lot.sg * (Math.abs(track.warpD(track.indexAt(s % track.length), CROSS.walkEnd)) + 0.95);
      at(track, s, d, p);
      const over = ctx.canal.some((P) => inRing(P, p.x + p.rx * lot.sg * 1.6, p.z + p.rz * lot.sg * 1.6));
      const S = cb.get(p.x, p.z, 'stucco');
      // the bridge's edge and the balustrade on it (all along the walk's end: the drop to the canal walks behind it)
      S.box(p.x, DECK_Y + 0.12, p.z, 0.42, 0.24, step + 0.02, p.h, CONC_L);
      S.box(p.x, DECK_Y + 1.02, p.z, 0.34, 0.12, step + 0.02, p.h, CONC_L);
      const m = 5;
      for (let v = 0; v < m; v++) {
        const o = ((v + 0.5) / m - 0.5) * step;
        S.box(p.x + p.tx * o, DECK_Y + 0.6, p.z + p.tz * o, 0.13, 0.74, 0.13, p.h, CONC_L);
      }
      if (k % 3 === 0 || k === n - 1) {
        const o = (k === n - 1 ? 0.5 : -0.5) * step;
        S.box(p.x + p.tx * o, DECK_Y + 0.68, p.z + p.tz * o, 0.46, 1.36, 0.46, p.h, CONC_L);
        S.box(p.x + p.tx * o, DECK_Y + 1.4, p.z + p.tz * o, 0.58, 0.1, 0.58, p.h, CONC_L);
      }
      if (over) {
        // the deck's edge beam and its underside, seen from the walks
        cb.get(p.x, p.z, 'plain').box(p.x, -0.42, p.z, 0.5, 1.1, step + 0.02, p.h, CONC);
      }
      world.solids?.offer(p.x, p.z, 0.21, step / 2, p.h, DECK_Y, DECK_Y + 1.1, false, 'concrete');
    }
  }
}

// ---------------------------------------------------------------- the Odeon island

/**
 * Between the two roads that meet at the Odeon Circle, and round its gate: one kerbed island,
 * paved, narrowing to 2 m where the roads run side by side. (The gate is bangkokMarks.js's.)
 */
function island(ctx) {
  const { track, cb } = ctx;
  const m = track.layout.marks;
  const a = track.cpS[m.traimit] - 22, b = track.cpS[m.yaowaratE] + 88;
  const pts = [];
  const p = {};
  for (let s = a; s <= b; s += 2) {
    at(track, s, track.hwAt(track.indexAt(s)) + 0.37, p);
    pts.push(new THREE.Vector2(p.x, p.z));
  }
  ctx.islandRing = pts.flatMap((v) => [v.x, v.y]);
  const tris = THREE.ShapeUtils.triangulateShape(pts, []);
  for (const [i, j, k] of tris) {
    const A = pts[i], B = pts[j], D = pts[k];
    const area = (B.x - A.x) * (D.y - A.y) - (D.x - A.x) * (B.y - A.y);
    const [P, Q] = area < 0 ? [B, D] : [D, B];
    const y = DECK_Y + 0.016; // (over the footpath the road's own mesh lays along it)
    const v = [A, P, Q, Q].map((c) => [c.x, y, c.y]);
    cb.get(A.x, A.y, 'paver').quad(v[0], v[1], v[2], v[3], v.flatMap((c) => [c[0] / 2, c[2] / 2]), WHITE, [0, 1, 0]);
  }
}

// ---------------------------------------------------------------- what is painted on the road

let PAINT_TEX = null;
/**
 * Road paint, worn, in one texture: v along the road (8 m), u: a line, a zebra's bar, the red of
 * the crossings, an arrow ahead and one ahead-and-right, white. Each patch is as wide as its paint
 * and takes the middle of its column: a pixel at a patch's edge reads the texture a little past it,
 * and found the next column's white there (rows of bright dots along the lanes, the user's
 * screenshot, 2026-12-26). So the gaps between dashes aren't painted clear, they aren't there.
 */
const PU = { line: [0.5 / 16, 1.5 / 16], bar: [2.4 / 16, 3.6 / 16], red: [4.5 / 16, 7.5 / 16], ahead: [8 / 16, 11 / 16], turn: [11 / 16, 14 / 16], white: [14.8 / 16, 15.6 / 16] };
const DASH = [5, 8]; // (of each 8 m)
function paintTexture() {
  if (PAINT_TEX) return PAINT_TEX;
  const W = 1024, H = 1024;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const r = mulberry32(2025);
  g.clearRect(0, 0, W, H);
  const X = (k) => PU[k][0] * W, D = (k) => (PU[k][1] - PU[k][0]) * W;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W / 4, H);
  g.fillRect((W * 14.4) / 16, 0, (W * 1.6) / 16, H);
  g.fillStyle = '#b0382c';
  g.fillRect(W / 4, 0, (W * 3.8) / 16, H);
  // (the arrows, 5 m long: drawn over the texture's height, tip up)
  const arrow = (k, turn) => {
    const x = X(k), w = D(k);
    g.fillStyle = '#ffffff';
    g.fillRect(x + w * 0.44, H * 0.3, w * 0.12, H * 0.66);
    g.beginPath();
    g.moveTo(x + w * 0.5, H * 0.04);
    g.lineTo(x + w * 0.74, H * 0.34);
    g.lineTo(x + w * 0.26, H * 0.34);
    g.fill();
    if (turn) {
      g.fillRect(x + w * 0.5, H * 0.62, w * 0.24, H * 0.05);
      g.beginPath();
      g.moveTo(x + w * 0.98, H * 0.645);
      g.lineTo(x + w * 0.72, H * 0.56);
      g.lineTo(x + w * 0.72, H * 0.73);
      g.fill();
    }
  };
  arrow('ahead', false);
  arrow('turn', true);
  // wear: worn through in flecks, scuffed along the tyres' way
  g.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < 9000; k++) {
    const x = r() * W, y = r() * H, q = 0.8 + r() * 2.8;
    g.globalAlpha = 0.5 + r() * 0.5;
    g.fillRect(x, y, q, q * (1 + r() * 4));
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  PAINT_TEX = canvasTexture(c, { repeat: true, aniso: 8 });
  return PAINT_TEX;
}

/** The streets' lanes, by zone kind. */
export const LANES = { neon: 5, old: 5, bridge: 4, mahachai: 6, head: 4, trees: 3, hardware: 3, mangkon: 3, tail: 3, traimit: 3, odeon: 3, finish: 5 };
/** What street the lap is on at sample i (its zone's kind). */
export const streetAt = (track, i) => track.zones[track.zoneIndex[i]]?.kind || 'neon';

/**
 * The crossings the map has at the lap's lights and junctions: metres along the lap, metres long,
 * each a red box with white bars across it (the paint Bangkok gives the old town's crossings).
 */
export const CROSSINGS = [
  [54, 5], [308, 9], [517, 6], [702, 5], [864, 6], [1078, 6], [1293, 5], [1329, 5], [1434, 4.5],
  [1608, 6], [1640, 5], [1760, 5], [1934, 6], [1964, 5], [2056, 4.5], [2270, 5], [2300, 5],
  [2400, 4.5], [2521, 5], [2654, 5], [2790, 5], [3062, 5], [3222, 5], [3264, 5], [3294, 5],
];

/** The crossings as they are painted: the map's, those by a light moved up to its stop line (lines: metres along). */
function crossings(track, lines) {
  const L = track.length, near = (a, b) => Math.abs(track.deltaS(a, b));
  const out = CROSSINGS.filter(([a]) => !lines.some((l) => near(a, l) < 34));
  for (const l of lines) out.push([(l + 1.15) % L, 5.4, 1]);
  return out.sort((a, b) => a[0] - b[0]);
}

/**
 * Everything painted on the asphalt, laid just on it as one mesh: a solid line along each kerb
 * (broken at a street's mouth), dashes between the lanes, arrows up to the lights, stop lines and
 * the red crossings with their bars.
 */
function roadPaint(ctx, list) {
  const { track } = ctx;
  const L = track.length;
  const pos = [], uv = [], idx = [], col = [];
  const p = {};
  const WHT = [0.86, 0.84, 0.78];
  // a patch along the road: s0..s1, d0..d1, texture columns, v at each end; follows the bend
  const strip = (s0, s1, d0, d1, u0, u1, v0, v1, y, c = WHT, dw = null) => {
    const n = Math.max(1, Math.ceil((s1 - s0) / 2.5));
    for (let k = 0; k <= n; k++) {
      const t = k / n, s = s0 + (s1 - s0) * t;
      const o = dw ? dw(s) : 0;
      at(track, s, 0, p);
      const Y = track.y[track.indexAt(((s % L) + L) % L)] + y;
      pos.push(p.x + p.rx * (d0 + o), Y, p.z + p.rz * (d0 + o), p.x + p.rx * (d1 + o), Y, p.z + p.rz * (d1 + o));
      uv.push(u0, v0 + (v1 - v0) * t, u1, v0 + (v1 - v0) * t);
      col.push(...c, ...c);
      if (k) {
        const b = pos.length / 3 - 4;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
  };
  // (what of s..e no crossing nor its stop line is on, nor the chequered line: nothing is painted over another)
  const boxes = [[-1, 3.06], ...list.map(([a, l]) => [a - 1.5, a + l + 0.12])].flatMap(([a, b]) => [[a, b], [a + L, b + L], [a - L, b - L]]);
  const free = (s, e) => boxes.reduce((P, [a, b]) => P.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [[p, a], [b, q]].filter(([u, v]) => v - u > 0.1))), [[s, e]]);
  const W = 0.11;
  // ---- the lines, 4 m at a time (a street changes width: the line follows it)
  const STEP = 4;
  for (let s = 0; s < L - 0.5; s += STEP) {
    const e = Math.min(L, s + STEP);
    const i = track.indexAt(s % L), j = track.indexAt(e % L);
    const zi = streetAt(track, i), n = LANES[zi];
    for (const [p, q] of free(s, e)) {
      for (const side of [-1, 1]) {
        if ((track.mouth?.[i] | track.mouth?.[j]) & (side < 0 ? 1 : 2)) continue;
        // (clear of the gutter's grates)
        const a = side * (track.hwAt(i) - 0.44), b = side * (track.hwAt(j) - 0.44);
        strip(p, q, a - W / 2, a + W / 2, ...PU.line, p / 8, q / 8, 0.014, WHT, (v) => ((b - a) * (v - s)) / STEP);
      }
      for (let k = 1; k < n; k++) {
        const a = -track.hwAt(i) + (k * 2 * track.hwAt(i)) / n, b = -track.hwAt(j) + (k * 2 * track.hwAt(j)) / n;
        for (let t = Math.floor(p / 8) * 8; t < q; t += 8) {
          const u = Math.max(p, t + DASH[0]), v = Math.min(q, t + DASH[1]);
          if (v - u > 0.05) strip(u, v, a - W / 2, a + W / 2, ...PU.line, u / 8, v / 8, 0.014, WHT, (x) => ((b - a) * (x - s)) / STEP);
        }
      }
    }
  }
  // ---- the crossings: the red box, the bars along the road, the stop line before it, arrows before that
  for (const [s0, len, lit] of list) {
    const hw = track.hwAt(track.indexAt(s0 % L)) - 0.05;
    strip(s0, s0 + len, -hw, hw, PU.red[0], PU.red[1], 0, len / 8, 0.01, [0.8, 0.8, 0.8]);
    const n = Math.floor((hw * 2) / 1.05);
    for (let k = 0; k < n; k++) {
      const d = -hw + ((k + 0.5) * 2 * hw) / n;
      strip(s0 + 0.5, s0 + len - 0.5, d - 0.245, d + 0.245, ...PU.bar, 0.02 + k * 0.13, 0.02 + k * 0.13 + (len - 1) / 8, 0.022);
    }
    strip(s0 - 1.35, s0 - 0.95, -hw, hw, PU.white[0], PU.white[1], 0, 0.1, 0.014);
    const lanes = LANES[streetAt(track, track.indexAt(s0 % L))];
    if (lit) for (let k = 0; k < lanes; k++) {
      const d = -hw + ((k + 0.5) * 2 * hw) / lanes;
      const kind = k === lanes - 1 ? 'turn' : 'ahead';
      strip(s0 - 13, s0 - 8.4, d - 0.62, d + 0.62, ...PU[kind], 0, 1, 0.014);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) {
    const ix = g.index.array;
    for (let k = 0; k < ix.length; k += 3) [ix[k + 1], ix[k + 2]] = [ix[k + 2], ix[k + 1]];
    g.computeVertexNormals();
  }
  const mat = paintWorld(new THREE.MeshToonMaterial({ map: paintTexture(), alphaTest: 0.42, vertexColors: true, gradientMap: RAMP_SOFT, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), { paint: 0.2, grime: 0, road: true });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'yaowarat:paint';
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/** The gutters' grates every 12 m, and the covers in the lanes: none of them under paint. */
function covers(ctx, list) {
  const { track, group } = ctx, rnd = mulberry32(777), cb = new ChunkedBuilder(240), L = track.length;
  ctx.mats.grate = paintWorld(new THREE.MeshToonMaterial({ map: grateTexture(), gradientMap: RAMP_SOFT, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { paint: 0.2, grime: 0, road: true });
  const p = {};
  const lay = (s, d, along, across) => {
    at(track, s, d, p);
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [p.x + p.rx * u * across + p.tx * v * along, p.z + p.rz * u * across + p.tz * v * along]);
    const y = track.y[track.indexAt(s % track.length)] + 0.01;
    const a = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]);
    const o = (a < 0 ? [0, 1, 2, 3] : [0, 3, 2, 1]).map((k) => [q[k][0], y, q[k][1]]);
    cb.get(p.x, p.z, 'grate').quad(o[0], o[1], o[2], o[3], [0, 0, 1, 0, 1, 1, 0, 1], WHITE, [0, 1, 0]);
  };
  // (a crossing, its stop line, the arrows before it)
  const painted = (s, r) => list.some(([a, l, lit]) => track.deltaS(a, s) > -(lit ? 13 : 1.4) - r && track.deltaS(a, s) < l + r);
  for (let s = 8; s < L - 6; s += 12) {
    const i = track.indexAt(s);
    if (!painted(s, 0.6)) for (const side of [-1, 1]) if (!(track.mouth?.[i] & (side < 0 ? 1 : 2))) lay(s, side * (track.hwAt(i) - 0.17), 0.34, 0.15);
    const q = s + 3 + rnd() * 4, j = track.indexAt(q), n = LANES[streetAt(track, j)], w = (track.hwAt(j) * 2) / n;
    // (in the middle of a lane, or a foot to a side of it)
    const d = -track.hwAt(j) + (Math.floor(rnd() * n) + 0.5) * w + (rnd() - 0.5) * Math.max(0, w - 1.3);
    if (rnd() < 0.4 && !painted(q, 0.8)) lay(q, d, 0.42, 0.42);
  }
  cb.build(group, { grate: ctx.mats.grate }, new Set());
}
