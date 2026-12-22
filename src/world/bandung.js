import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { mulberry32, makeCanvas, canvasTexture, acUnitTexture, grateTexture, shutterTexture, shutterNormal } from './textures.js';
import { pottedPalmGeometry } from './vegetation.js';
import { jerseyGeometry } from './junctions.js';
import { modelMaterial, barrierInstances, propInstances } from './hqAssets.js';
import { CROSS } from '../track/roadMesh.js';
import { TrackGrid } from './streets.js';
import { Occupancy } from './occupancy.js';
import { edgesOf, markBuilding, inside } from './mumbai.js';
import { addSignQuad, BDG_SHOPS, BDG_YEARS } from './signs.js';
import { hipRoof, obb } from './outlines.js';
import { paintWorld, RAMP_SOFT, setWallDetail } from './materials.js';
import { lonLatToReal, geoFrame, GEO_FRAMES } from '../track/route.js';
import { streetWidth } from '../track/geoData.js';
import { Crowd } from '../people/Crowd.js';

/**
 * Central Bandung at 1:1 (layout.bandung: the track asiaafrika), on the real
 * map (OpenStreetMap's outlines, every one), each street in its own dress:
 *
 *  - Braga: the old shopping street's two- and three-storey fronts from the
 *    1920s and 30s, pastel, with pilasters, cornices, Art Deco parapets
 *    stepped up over the middle bays, fins, year plaques, the shops' boards
 *    and awnings, the painters' canvases along the footpath, the road paved
 *    with andesite setts;
 *  - Asia-Afrika: the landmarks on their outlines (Gedung Merdeka with its
 *    flags, the Grand Hotel Preanger's Deco tower, the Savoy Homann, the
 *    Masjid Raya's twin minarets, the Alun-alun's green), white colonial
 *    offices between them, the stone spheres and the globe lamps (props.js);
 *  - Lembong, Veteran, the back lanes: shophouses (ruko), boards across
 *    their fronts, concrete canopies, rolled shutters below;
 *  - Bank Indonesia closing the view up Braga.
 *
 * Every building has real relief on the faces it shows the road: the walls
 * (their windows the facade materials' own, deep-set) between pilasters
 * that stand proud, a band at every floor, the cornice, the parapet. Behind,
 * the outline goes up plain to the roof.
 */
export function buildBandung(world) {
  const { track } = world;
  const geo = track.geo;
  if (!geo) return null;
  const cb = new ChunkedBuilder(320);
  const rnd = mulberry32(1955); // (the year of the Asian-African Conference)
  world.trackGrid ||= new TrackGrid(track);
  const group = new THREE.Group();
  group.name = 'bandung';
  {
    const o = world.occ;
    world.buildMask = new Occupancy(o.minX, o.minZ, o.minX + o.w * o.cell, o.minZ + o.h * o.cell, 1);
  }
  world.treeRequests ||= [];
  const ctx = { world, track, geo, cb, rnd, group, lite: world.lite, atlas: world.atlas, near: {}, acs: [], cables: [], pots: [], shutters: [], barriers: [], barriers2: [], things: null, style: BANDUNG_STYLE };

  const taken = landmarks(ctx);
  streetBuildings(ctx, taken);
  // (after the map's buildings: the gaps along the lap they leave)
  infill(ctx);
  alunAlun(ctx);
  const setts = bragaSetts(ctx);
  if (setts) group.add(setts);
  // the ground: paved, the river sunk in its walled channel through it
  for (const m of urbanGround(ctx)) group.add(m);
  furniture(ctx);
  forecourts(ctx);
  // (the barrier rows first: the trees and the people keep off them, the lamps built after too)
  barrierRows(ctx);
  plantTrees(ctx);
  // (the high-quality build's benches, bins, cabinets, drums and poles: before the people, who keep off them)
  streetThings(ctx);
  people(ctx);
  // the street's clutter, drawn for realism (the user's references): AC units on the walls,
  // cables along the fronts, palms in pots by the doors, drain grates in the gutters
  for (const m of dressing(ctx)) group.add(m);
  drains(ctx);
  const lines = laneLines(ctx);
  if (lines) group.add(lines);

  cb.build(
    group,
    {
      // (the high-quality build's trims in layered concrete: World._wallSurfaces)
      plain: world.mats.hqPlain || world.mats.plain,
      stucco: world.mats.stucco,
      concrete: world.mats.concrete,
      glass: world.mats.glass,
      deco: world.mats.deco,
      colonial: world.mats.colonial,
      shop: world.mats.shop,
      paver: world.mats.paver,
      court: world.mats.hqCourt || world.mats.paver,
      grass: world.mats.grass,
      lamp: world.mats.lamp || world.mats.emissiveVC,
      signBoard: world.signMats.board,
      signToon: world.signMats.toon,
      signCut: world.signMats.cut,
      grate: grateMaterial(),
      shutter: shutterMaterial(),
    },
    new Set(['plain', 'stucco', 'concrete', 'glass', 'deco', 'colonial', 'shop', 'shutter'])
  );
  // (after the ground is built: each pot stands on whatever is under it)
  const pots = pottedPalms(ctx);
  if (pots) group.add(pots);
  // the high-quality build's real models: the concrete barriers, the roller shutters
  for (const m of modelInstances(ctx)) group.add(m);
  return group;
}

// ---------------------------------------------------------------- palette

const C = (h) => new THREE.Color(h);
const pick = (arr, rnd) => arr[Math.floor(rnd() * arr.length)];
// Braga's restored fronts: cream, butter, mint, salmon, sky, white
const BRAGA = ['#f1eadb', '#efe3bf', '#d6e6d4', '#f0d6bd', '#dbe6ea', '#f6f2e8', '#e9dcc6', '#e6efe0'].map(C);
// Asia-Afrika's offices: white and off-white
const WHITES = ['#f4f1e9', '#efebe0', '#f7f5ef', '#ebe6d8'].map(C);
// the shophouses: greys, sand, pale blue, the odd colour
const RUKO = ['#e2ddd2', '#d8d0c0', '#cfd5d8', '#e9e2d0', '#d7c6a8', '#c9d6cf', '#e6d9cf'].map(C);
const TILE = ['#9c4a30', '#a8583a', '#8d4630', '#b0603d'].map(C);
const IRON = C('#1e1f21');
const GILT = C('#c9a23a');
const STONE = C('#8f8d86');
const DARK = C('#2a2b2e');
// rooftop water tanks: rusted steel, galvanised grey, faded blue and tan plastic
const TANKS = ['#7a5844', '#8c867a', '#5e6c76', '#9c7a58', '#6d5a4c'].map(C);
// shutters' paint: galvanised grey, faded cream, sea green, a dusty blue, an old red
const SHUTTERS = ['#c3cbcf', '#d4ccb6', '#a9c1ba', '#aebbd0', '#c9a596'].map(C);

/** What the street at track sample i is (its zone's kind). */
const streetAt = (track, i) => track.zones[track.zoneIndex[i]]?.kind || 'braga';

/**
 * How a city built this way dresses (Bandung's own here; Park Street's, world/parkStreet.js,
 * through buildFronts): which of the three dresses a street's buildings wear ('braga': the
 * shopping street's fronts, awnings and boards; 'office': colonial offices; 'ruko':
 * shophouses), each dress's wall colours, the shops' boards in the sign atlas, the years
 * on the Deco parapets.
 */
const BANDUNG_STYLE = {
  name: 'bandung',
  dress(kind) {
    if (kind === 'braga') return 'braga';
    if (kind === 'asiaafrika') return 'office';
    return 'ruko';
  },
  walls: { braga: BRAGA, office: WHITES, ruko: RUKO },
  shopKey: 'bdg_shop_',
  shops: BDG_SHOPS.length,
  yearKey: 'bdg_year_',
  years: BDG_YEARS,
};

// ---------------------------------------------------------------- outlines

function shapeOf(P) {
  const m = P.length / 2;
  let x = 0, z = 0, area = 0;
  for (let k = 0; k < m; k++) {
    const j = (k + 1) % m;
    x += P[k * 2];
    z += P[k * 2 + 1];
    area += P[k * 2] * P[j * 2 + 1] - P[j * 2] * P[k * 2 + 1];
  }
  return { x: x / m, z: z / m, area: Math.abs(area) / 2, m };
}
const ring = (P) => {
  const out = [];
  for (let k = 0; k < P.length; k += 2) out.push([P[k], P[k + 1]]);
  return out;
};

/** Move an outline that reaches onto the road or its footpath back off it (null: too far in). */
function offRoad(ctx, P, x, z) {
  const { world, track } = ctx;
  const m = P.length / 2;
  const nr = world.trackGrid.nearest(x, z, {});
  if (!nr || nr.dist > 160) return { P, x, z, nr };
  let into = 0;
  for (let k = 0; k < m; k++) {
    const q = world.trackGrid.nearest(P[k * 2], P[k * 2 + 1], {});
    if (!q) continue;
    const edge = Math.abs(track.warpD(q.i, q.d < 0 ? -CROSS.walkEnd : CROSS.walkEnd));
    into = Math.max(into, edge + 0.4 - q.dist);
  }
  if (into > 7) return null;
  if (into <= 0) return { P, x, z, nr };
  let sgn = nr.d < 0 ? -1 : 1;
  let ox = -track.tz[nr.i] * sgn * into;
  let oz = track.tx[nr.i] * sgn * into;
  // pushed back square to the road at its middle; on a tight bend that can leave a corner still
  // in the road itself (Asia-Afrika's s 1076: a pilaster 0.7 m into the lane, people.spec): then
  // again, square to the road at that corner, until no corner is in the road (or it can't be:
  // not built). Only the road, not the footpath: what stands over a footpath stays as it was
  for (let pass = 0; pass < 4; pass++) {
    let worst = 0.01, at = null; // (a centimetre: what a push leaves of it is rounding)
    for (let k = 0; k < m; k++) {
      const q = world.trackGrid.nearest(P[k * 2] + ox, P[k * 2 + 1] + oz, {});
      if (q && track.hwAt(q.i) + 0.4 - q.dist > worst) (worst = track.hwAt(q.i) + 0.4 - q.dist), (at = q);
    }
    if (!at) break;
    if (pass === 3 || Math.hypot(ox, oz) + worst > 7) return null;
    sgn = at.d < 0 ? -1 : 1;
    ox += -track.tz[at.i] * sgn * (worst + 0.02);
    oz += track.tx[at.i] * sgn * (worst + 0.02);
  }
  const Q = new Float32Array(P.length);
  for (let k = 0; k < m; k++) {
    Q[k * 2] = P[k * 2] + ox;
    Q[k * 2 + 1] = P[k * 2 + 1] + oz;
  }
  return { P: Q, x: x + ox, z: z + oz, nr };
}

/** Is this outline edge (a, b, outward normal n) a face the road sees? -> { i, dist } of the road, or null. */
function facesRoad(ctx, ax, az, bx, bz, nx, nz, L) {
  const { world, track } = ctx;
  if (L < 2.2) return null;
  const mx = (ax + bx) / 2, mz = (az + bz) / 2;
  const q = world.trackGrid.nearest(mx + nx * 2, mz + nz * 2, ctx.near);
  if (!q || q.dist > 34) return null;
  const rx = track.x[q.i] - mx, rz = track.z[q.i] - mz;
  const rl = Math.hypot(rx, rz) || 1;
  if ((rx * nx + rz * nz) / rl < 0.5) return null;
  return { i: q.i, dist: q.dist };
}

/**
 * Is this outline edge a face a side street sees (a street on the map 1-9 m out in front of it)?
 * Near the lap such a face is a front too: seen down the street past the barriers, a blank wall
 * there read as a building left unfinished (the user, 2026-12-04).
 */
function facesStreet(ctx, ax, az, bx, bz, nx, nz, L) {
  if (L < 4) return false;
  const S = streetIndex(ctx);
  const mx = (ax + bx) / 2, mz = (az + bz) / 2;
  for (const d of [1.5, 4, 7, 9.5]) {
    const px = mx + nx * d, pz = mz + nz * d;
    const cx = Math.floor(px / S.cell), cz = Math.floor(pz / S.cell);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const list = S.cells.get((cx + i) * 100003 + (cz + j));
        if (!list) continue;
        for (let k = 0; k < list.length; k += 3) if ((list[k] - px) ** 2 + (list[k + 1] - pz) ** 2 < (list[k + 2] + 0.6) ** 2) return true;
      }
    }
  }
  return false;
}

/** Is (x, z) on a map street's carriageway (or within 0.4 m of it)? */
function onStreet(ctx, x, z) {
  const S = streetIndex(ctx);
  const cx = Math.floor(x / S.cell), cz = Math.floor(z / S.cell);
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const list = S.cells.get((cx + i) * 100003 + (cz + j));
      if (!list) continue;
      for (let k = 0; k < list.length; k += 3) if ((list[k] - x) ** 2 + (list[k + 1] - z) ** 2 < (list[k + 2] + 0.4) ** 2) return true;
    }
  }
  return false;
}

/** The map's streets as points every 2 m with their half widths, in 10 m cells (for facesStreet). */
function streetIndex(ctx) {
  if (ctx.streetCells) return ctx.streetCells;
  const { track, geo } = ctx;
  const scale = track.layout.geo?.scale ?? 1;
  const maxCls = scale >= 0.7 ? 4 : scale >= 0.3 ? 3 : 2; // (as streets.js draws them)
  const cell = 10, cells = new Map();
  for (const road of geo.roads || []) {
    if (road.cls > maxCls || road.tunnel) continue;
    const half = streetWidth(track.layout, road) / 2;
    const P = road.pts;
    for (let k = 0; k + 3 < P.length; k += 2) {
      const ax = P[k], az = P[k + 1], bx = P[k + 2], bz = P[k + 3];
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 2));
      for (let t = 0; t <= n; t++) {
        const x = ax + ((bx - ax) * t) / n, z = az + ((bz - az) * t) / n;
        const key = Math.floor(x / cell) * 100003 + Math.floor(z / cell);
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(x, z, half);
      }
    }
  }
  return (ctx.streetCells = { cell, cells });
}

// ---------------------------------------------------------------- buildings

/**
 * Every ordinary building on the map near the lap. taken: the outlines the
 * landmarks built. Faces towards the road get the full front; the rest the
 * plain walls up to the roof.
 */
function streetBuildings(ctx, taken) {
  const { world, track, geo, rnd } = ctx;
  if (!geo.buildings) return;
  const bb = track.layout.cityBounds;
  for (const b of geo.buildings) {
    if (taken.has(b)) continue;
    const s0 = shapeOf(b.pts);
    if (s0.m < 3 || s0.area < 14) continue;
    if (b.kind === 'roof' || b.kind === 'shed' || b.kind === 'toilets') continue;
    if (s0.x < bb.minX - 150 || s0.x > bb.maxX + 150 || s0.z < bb.minZ - 150 || s0.z > bb.maxZ + 150) continue;
    const moved = offRoad(ctx, b.pts, s0.x, s0.z);
    if (!moved) continue;
    const { P, nr } = moved;
    const occ = world.occ;
    let blocked = occ.get(moved.x, moved.z) >= 3;
    for (let k = 0; k < s0.m && !blocked; k++) if (occ.get(P[k * 2], P[k * 2 + 1]) >= 3) blocked = true;
    if (blocked) continue;
    const kind = nr ? streetAt(track, nr.i) : 'lanes';
    const dress = ctx.style.dress(kind);
    const floors = b.levels > 0 ? Math.min(b.levels, 24) : (ctx.style.floors || guessFloors)(dress, s0.area, nr?.dist ?? 999, rnd);
    const near = nr && nr.dist < 60;
    building(ctx, P, s0, floors, dress, near, b);
    markBuilding(world, ring(P));
    world.landmarks.push({ name: b.name || 'building', x: moved.x, z: moved.z });
  }
}

function guessFloors(dress, area, dist, rnd) {
  if (dress === 'braga') return area > 900 ? 3 : 2 + (rnd() < 0.45 ? 1 : 0);
  if (dress === 'office') return area > 1500 ? 3 + Math.floor(rnd() * 2) : 2 + (rnd() < 0.5 ? 1 : 0);
  if (area > 2500) return 3 + Math.floor(rnd() * 3);
  if (dist > 120) return 1 + Math.floor(rnd() * 3);
  return 2 + Math.floor(rnd() * 2);
}

const GROUND = 4.4; // a shop's storey (Braga's are tall)
const STOREY = 3.6;

/** One building: its fronts (relief) on the faces the road sees, plain walls elsewhere, the roof. */
function building(ctx, P, sh, floors, dress, near, b) {
  // (a city with its own architecture builds its own here: Kolkata's, world/kolkataFronts.js)
  if (ctx.style.build?.(ctx, P, sh, floors, dress, near, b, KIT)) return;
  const { cb, rnd } = ctx;
  const H = GROUND + (floors - 1) * STOREY;
  const S = ctx.style;
  const wall = pick(S.walls[dress] || S.walls.ruko, rnd);
  const style = {
    dress,
    wall,
    trim: dress === 'ruko' ? wall.clone().multiplyScalar(0.82) : wall.clone().lerp(C('#ffffff'), 0.45),
    deep: wall.clone().multiplyScalar(0.7),
    // (Braga: Deco or the older colonial; the offices colonial; the shophouses plain concrete)
    key: dress === 'braga' ? (rnd() < 0.6 ? 'deco' : 'colonial') : dress === 'office' ? 'colonial' : 'concrete',
    parapet: dress === 'ruko' ? 'flat' : rnd() < 0.55 ? 'deco' : 'colonial',
    shop: Math.floor(rnd() * S.shops),
    year: S.years[Math.floor(rnd() * S.years.length)],
    awning: dress === 'braga' ? rnd() < 0.55 : false,
    awningCol: pick(['#b8322c', '#2e6b4a', '#1f4f8a', '#c79a3a', '#6b3a2a'].map(C), rnd),
    // (a few centimetres up or down for its canopy and bands: neighbours' never share a face)
    jit: (rnd() - 0.5) * 0.06,
  };
  let fronts = 0;
  for (const e of edgesOf(P)) {
    const [ax, az, bx, bz, nx, nz, L] = e;
    const road = near ? facesRoad(ctx, ax, az, bx, bz, nx, nz, L) : null;
    if ((road && L > 3) || (near && !road && facesStreet(ctx, ax, az, bx, bz, nx, nz, L))) {
      front(ctx, e, H, floors, style, fronts++);
    } else {
      // a plain wall: stucco, its windows the colonial material's where it is long enough to show
      plainWall(ctx, e, H, style, near);
    }
  }
  roof(ctx, P, sh, H, style, fronts > 0);
}

/** A wall the road doesn't face: plain, up to the roof (a quad facing out). */
function plainWall(ctx, [ax, az, bx, bz, nx, nz, L], H, style, near = false) {
  const { cb } = ctx;
  // (its windows wherever a window fits: a blank stucco slab, even a narrow one, looked unbuilt)
  const key = L > 2.6 ? style.key : 'stucco';
  const B = cb.get((ax + bx) / 2, (az + bz) / 2, key);
  const tile = key === 'deco' ? [12, 10.8] : key === 'colonial' ? [16, 10.8] : key === 'concrete' ? [12, 10.8] : [8, 8];
  wallQuad(B, ax, az, bx, bz, nx, nz, 0, H, [0, 0, L / tile[0], H / tile[1]], style.wall);
  // near the lap, finished as the fronts are (a bare wall ending flat at the roof read as a building
  // left unbuilt, the user said, 2026-12-04): a parapet with its coping and a cornice under it, a
  // plinth at the foot; the parapet inside the outline, so a neighbour's behind the same wall
  // never shares a face with it
  if (!near || L < 1.2) return;
  const P = cb.get((ax + bx) / 2, (az + bz) / 2, 'plain');
  const ry = Math.atan2(nx, nz);
  const mx = (ax + bx) / 2, mz = (az + bz) / 2;
  const at = (out) => [mx + nx * out, mz + nz * out];
  const ph = 0.75 + (style.jit ?? 0);
  let [x, z] = at(-0.11);
  P.box(x, H + ph / 2, z, L - 0.04, ph, 0.22, ry, style.wall);
  [x, z] = at(-0.1);
  P.box(x, H + ph + 0.05, z, L - 0.02, 0.1, 0.28, ry, style.trim);
  [x, z] = at(0.06);
  P.box(x, H - 0.2 + (style.jit ?? 0), z, L - 0.06, 0.22, 0.12, ry, style.trim);
  [x, z] = at(0.03);
  P.box(x, 0.3, z, L - 0.06, 0.6, 0.06, ry, style.deep);
}

/** A quad up a wall from y0 to y1 along (a, b), wound to face the normal n. */
function wallQuad(B, ax, az, bx, bz, nx, nz, y0, y1, [u0, v0, u1, v1], col) {
  // (b - a) x up points along (-tz, tx): if that is against n, walk the edge the other way
  const tx = bx - ax, tz = bz - az;
  if (-tz * nx + tx * nz >= 0) B.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], [u0, v0, u1, v0, u1, v1, u0, v1], col, [nx, 0, nz]);
  else B.quad([bx, y0, bz], [ax, y0, az], [ax, y1, az], [bx, y1, bz], [u1, v0, u0, v0, u0, v1, u1, v1], col, [nx, 0, nz]);
}

/**
 * A front: the walls between pilasters (the facade material's windows set in
 * them), a shop storey with its board and canopy or awnings, a band at every
 * floor, the cornice, and the parapet (stepped Deco over the middle, or the
 * colonial balustrade, or a shophouse's plain one with its big board).
 */
function front(ctx, [ax, az, bx, bz, nx, nz, L], H, floors, st, nth) {
  const { cb, atlas, lite } = ctx;
  const ry = Math.atan2(nx, nz);
  const tx = (bx - ax) / L, tz = (bz - az) / L;
  const at = (u, out) => [ax + tx * u + nx * out, az + tz * u + nz * out];
  const mx = (ax + bx) / 2, mz = (az + bz) / 2;
  const P = cb.get(mx, mz, 'plain');
  const bayW = st.dress === 'ruko' ? 4.2 : st.dress === 'office' ? 4 : 3.4;
  const n = Math.max(1, Math.round(L / bayW));
  const bw = L / n;
  const upper = floors - 1;

  // ---- the walls: the shop storey (Braga's and the offices' big glass fronts, the
  // shophouses' rolled shutters), the floors above (deep-set windows)
  // (the shutters steel, not wood: tinted cool grey)
  // (a shophouse's: its rolled steel shutters, corrugated, painted and weathered, four
  // units to the texture's width, each front starting somewhere new along it)
  if (st.dress === 'ruko') {
    const u0 = Math.floor(ctx.rnd() * 4) / 4;
    wallQuad(cb.get(mx, mz, 'shutter'), ax, az, bx, bz, nx, nz, 0, GROUND, [u0, 0, u0 + L / 14.4, 1], pick(SHUTTERS, ctx.rnd));
  }
  else wallQuad(cb.get(mx, mz, 'glass'), ax, az, bx, bz, nx, nz, 0, GROUND, [0, 0, n / 4, 1 / 4], C('#d6dde0'));
  if (upper > 0) {
    const key = st.key;
    wallQuad(cb.get(mx, mz, key), ax, az, bx, bz, nx, nz, GROUND, H, [0, 0, n / 4, upper / 3], st.wall);
  }

  // ---- pilasters at every bay line, the corners broader
  const PD = st.dress === 'ruko' ? 0.12 : 0.24;
  for (let k = 0; k <= n; k++) {
    const corner = k === 0 || k === n;
    const w = corner ? 0.7 : st.dress === 'ruko' ? 0.3 : 0.46;
    const u = Math.min(L - w / 2, Math.max(w / 2, k * bw));
    const [px, pz] = at(u, PD / 2);
    P.box(px, (H + 0.2) / 2, pz, w, H + 0.2, PD, ry, corner ? st.trim : st.trim.clone().lerp(st.wall, 0.4));
    // (a plinth at the foot of each)
    P.box(px, 0.35, pz + 0, w + 0.08, 0.7, PD + 0.08, ry, st.deep);
  }
  // ---- a band at the shop storey's head and at every floor, the cornice
  // (each band this front's own length, a hair short: a neighbour's in line with it must not
  // overlap it, the two would flicker where they did; the user saw it, 2026-12-04)
  const band = (y, h, out, col) => {
    const [cx, cz] = at(L / 2, out / 2);
    P.box(cx, y + (st.jit ?? 0), cz, L - 0.03, h, out + (st.jit ?? 0), ry, col);
  };
  // (a shophouse's board is its fascia here: no band behind it)
  if (st.dress !== 'ruko') band(GROUND, 0.32, 0.3, st.trim);
  for (let f = 1; f < upper; f++) band(GROUND + f * STOREY, 0.2, 0.18, st.trim);
  band(H, 0.5, 0.5, st.trim);
  band(H - 0.34, 0.16, 0.36, st.deep);

  // ---- sills under the upper windows (the facade's own sit at 0.16 of a floor)
  if (!lite && st.dress !== 'ruko') {
    for (let f = 0; f < upper; f++) {
      const y = GROUND + f * STOREY + STOREY * 0.15;
      for (let k = 0; k < n; k++) {
        for (let w = 0; w < (st.key === 'deco' ? 1 : 1); w++) {
          const [sx, sz] = at((k + 0.5) * bw, 0.1);
          P.box(sx, y, sz, bw * 0.62, 0.1, 0.2, ry, st.trim);
        }
      }
    }
  }

  // ---- the shop storey: a canopy (offices, shophouses) or awnings (Braga's cafes), boards
  const shopKey = ctx.style.shopKey;
  const shopItem = (k) => atlas?.items.has(shopKey + k) ? atlas.get(shopKey + k) : null;
  if (st.dress === 'braga') {
    for (let k = 0; k < n; k++) {
      const [cx, cz] = at((k + 0.5) * bw, 0);
      if (st.awning && k % 2 === 0) {
        // a fabric awning, sloping out over the door
        awning(cb, cx, cz, nx, nz, ry, bw * 0.86, st.awningCol);
      }
      // a blade sign standing off the pilaster every other bay, up on the first floor
      // (clear of the awnings, the fascia and the band: nothing crosses it)
      if (k % 2 === 1 && atlas && upper > 0) {
        const item = shopItem((st.shop + k) % ctx.style.shops);
        if (item) {
          const [sx, sz] = at(k * bw, 0.95);
          const { w, h } = fitBoard(item, 1.6, 0.34);
          P.box(sx - nx * 0.5, GROUND + 1.25 + h / 2 + 0.05, sz - nz * 0.5, 0.05, 0.05, 1.0, ry, IRON);
          addSignQuad(cb.get(sx, sz, 'signBoard'), item, sx, GROUND + 1.25, sz, w, h, ry + Math.PI / 2, null, true);
        }
      }
    }
    // the shop's name on its own fascia board over the door, standing proud of the band and pilasters
    const item = shopItem(st.shop);
    if (item && n >= 2) fascia(cb, P, at, L / 2, Math.min(L * 0.62, 5.4), GROUND - 0.78, GROUND - 0.06, 0.34, ry, item, st.deep);
  } else {
    // a concrete canopy along the whole front, its fascia, the board over it
    const depth = (st.dress === 'office' ? 1.4 : 1.6) + (st.jit ?? 0) * 2;
    const [cx, cz] = at(L / 2, depth / 2);
    P.box(cx, 3.45 + (st.jit ?? 0), cz, L - 0.03, 0.2, depth, ry, st.trim);
    P.box(cx + nx * (depth / 2 - 0.05), 3.3 + (st.jit ?? 0), cz + nz * (depth / 2 - 0.05), L - 0.03, 0.42, 0.1, ry, st.deep);
    if (st.dress === 'ruko' && atlas) {
      // one board per shophouse unit (two bays), standing on the canopy's front edge, as
      // the shophouses' are: nothing in front of it, so no canopy edge hides its foot
      for (let k = 0; k < n; k += 2) {
        const item = shopItem((st.shop + k * 3 + nth) % ctx.style.shops);
        if (!item) continue;
        const span = bw * Math.min(2, n - k);
        fascia(cb, P, at, k * bw + span / 2, Math.min(span - 0.5, 7.5), 3.55, 4.4, depth + 0.16, ry, item, st.deep, depth - 0.06);
      }
    } else {
      band(GROUND, 0.32, 0.3, st.trim);
    }
  }

  // ---- what the realistic city hangs on its fronts (built in dressing()): an AC unit under
  // a window here and there (the shophouses' and the offices' most), cables slung along the
  // front at the first floor, a palm in a pot by a door
  const acShare = st.dress === 'ruko' ? 0.34 : st.dress === 'office' ? 0.26 : 0.1;
  for (let f = 0; f < upper; f++) {
    for (let k = 0; k < n; k++) {
      if (ctx.rnd() > acShare) continue;
      const [ux, uz] = at((k + 0.5) * bw + (ctx.rnd() < 0.5 ? -1 : 1) * bw * 0.24, 0.17);
      ctx.acs.push([ux, GROUND + f * STOREY + 0.5, uz, ry]);
    }
  }
  // (the high-quality build: a real roller shutter in each shophouse bay, between the pilasters,
  // up to the canopy: one in four or so sprayed)
  if (st.dress === 'ruko' && ctx.world.hq) {
    const sh = ctx.world.hq.shutters;
    for (let k = 0; k < n; k++) {
      const graffiti = ctx.rnd() < 0.28;
      const pool = sh.map((s, i) => [s, i]).filter(([s]) => s.graffiti === graffiti);
      const [, variant] = pool[Math.floor(ctx.rnd() * pool.length)];
      const [sx, sz] = at((k + 0.5) * bw, 0.0);
      ctx.shutters.push([variant, sx, 0.02, sz, ry, bw - 0.34, 3.3]);
    }
  }
  if ((st.dress === 'ruko' || st.dress === 'office') && L > 6) {
    const strands = 2 + Math.floor(ctx.rnd() * 3);
    for (let c = 0; c < strands; c++) {
      const y = 5.0 + ctx.rnd() * 1.6, out = 0.22 + c * 0.05, sag = 0.35 + ctx.rnd() * 0.5;
      const span = Math.max(4, bw * 2);
      for (let u = 0.3; u < L - 0.5; u += span) {
        const u1 = Math.min(L - 0.3, u + span);
        const [x0, z0] = at(u, out), [x1, z1] = at(u1, out);
        ctx.cables.push([x0, y, z0, x1, y + (ctx.rnd() - 0.5) * 0.2, z1, sag]);
      }
    }
  }
  if (st.dress === 'braga' || st.dress === 'ruko') {
    for (let k = 0; k < n; k++) {
      if (ctx.rnd() > 0.22) continue;
      const [px, pz] = at((k + 0.5) * bw + (ctx.rnd() < 0.5 ? -1 : 1) * bw * 0.36, 0.62);
      ctx.pots.push([px, pz, ctx.rnd() * Math.PI * 2, 0.85 + ctx.rnd() * 0.3]);
    }
  }

  // ---- the parapet
  if (st.parapet === 'deco') decoParapet(ctx, P, at, L, H, ry, st, n, bw);
  else if (st.parapet === 'colonial') colonialParapet(ctx, P, at, L, H, ry, st, n, bw);
  else {
    const [cx, cz] = at(L / 2, 0.1);
    P.box(cx, H + 0.45, cz, L, 0.9, 0.22, ry, st.trim);
  }
}

/** Art Deco: a solid parapet, the middle stepped up in tiers with fins, the year in relief. */
function decoParapet(ctx, P, at, L, H, ry, st, n, bw) {
  const { atlas, cb, lite } = ctx;
  const [cx, cz] = at(L / 2, 0.12);
  P.box(cx, H + 0.6, cz, L, 1.2, 0.26, ry, st.trim);
  // the stepped middle: two or three tiers, each narrower
  const mid = Math.min(L * 0.42, Math.max(2.6, bw * (n >= 5 ? 2 : 1)));
  let w = mid, y = H + 1.2;
  const tiers = n >= 4 ? 3 : 2;
  for (let t = 0; t < tiers; t++) {
    const h = 1.0 - t * 0.15;
    P.box(cx, y + h / 2, cz, w, h, 0.32 + t * 0.04, ry, t % 2 ? st.wall : st.trim);
    y += h;
    w *= 0.72;
  }
  // fins up the middle (three), proud of the tiers
  if (!lite) {
    for (const f of [-1, 0, 1]) {
      const [fx, fz] = at(L / 2 + f * mid * 0.22, 0.32);
      P.box(fx, (H + 0.4 + y) / 2, fz, 0.16, y - H - 0.4, 0.3, ry, st.deep.clone().lerp(st.trim, 0.5));
    }
  }
  // the year, cut in the parapet's middle
  const key = ctx.style.yearKey + st.year;
  if (atlas?.items.has(key)) {
    const item = atlas.get(key);
    const [lx, lz] = at(L / 2, 0.42);
    addSignQuad(cb.get(lx, lz, 'signCut'), item, lx, H + 0.62, lz, 1.6, 1.6 / item.aspect, ry);
  }
  // corner piers rising a little over the parapet
  for (const u of [0.35, L - 0.35]) {
    const [px, pz] = at(u, 0.15);
    P.box(px, H + 0.9, pz, 0.7, 1.8, 0.4, ry, st.trim);
  }
}

/** Colonial: a balustrade between solid piers, a low pediment over the middle bay. */
function colonialParapet(ctx, P, at, L, H, ry, st, n, bw) {
  const { lite } = ctx;
  const [cx, cz] = at(L / 2, 0.1);
  // the rail and the base
  P.box(cx, H + 0.3, cz, L, 0.2, 0.36, ry, st.trim);
  P.box(cx, H + 1.0, cz, L, 0.14, 0.34, ry, st.trim);
  for (let k = 0; k <= n; k++) {
    const [px, pz] = at(Math.min(L - 0.3, Math.max(0.3, k * bw)), 0.1);
    P.box(px, H + 0.6, pz, 0.46, 1.1, 0.42, ry, st.trim);
  }
  if (!lite) {
    // balusters: a row of slim posts in each bay
    for (let k = 0; k < n; k++) {
      for (let j = 1; j < 6; j++) {
        const [bx2, bz2] = at(k * bw + (j / 6) * bw, 0.1);
        P.box(bx2, H + 0.65, bz2, 0.1, 0.56, 0.12, ry, st.trim);
      }
    }
  }
  // the pediment: stepped like a low gable over the middle
  const w = Math.min(L * 0.36, bw * 1.6);
  for (let t = 0; t < 4; t++) {
    const [px, pz] = at(L / 2, 0.12);
    P.box(px, H + 1.15 + t * 0.28, pz, w * (1 - t * 0.24), 0.28, 0.3, ry, t === 3 ? st.deep : st.trim);
  }
}

/** A striped fabric awning over a door: a sloping panel out from the wall, valance at its edge. */
function awning(cb, cx, cz, nx, nz, ry, w, col) {
  const B = cb.get(cx, cz, 'plain');
  const out = 1.3, y0 = 3.5, y1 = 2.9; // (its top under the fascia's foot: the board stays whole)
  const g = new THREE.BoxGeometry(w, 0.05, Math.hypot(out, y0 - y1));
  const m = new THREE.Matrix4()
    .makeTranslation(cx + nx * out * 0.5, (y0 + y1) / 2, cz + nz * out * 0.5)
    .multiply(new THREE.Matrix4().makeRotationY(ry))
    .multiply(new THREE.Matrix4().makeRotationX(Math.atan2(y0 - y1, out)));
  B.addGeometry(g, m, col);
  g.dispose();
  // white stripes across it (three), and the valance
  for (const f of [-0.3, 0, 0.3]) {
    const s = new THREE.BoxGeometry(w * 0.08, 0.055, Math.hypot(out, y0 - y1) * 0.98);
    const ms = new THREE.Matrix4()
      .makeTranslation(cx + nx * out * 0.5 + Math.cos(ry) * f * w, (y0 + y1) / 2 + 0.005, cz + nz * out * 0.5 - Math.sin(ry) * f * w)
      .multiply(new THREE.Matrix4().makeRotationY(ry))
      .multiply(new THREE.Matrix4().makeRotationX(Math.atan2(y0 - y1, out)));
    B.addGeometry(s, ms, C('#f4f1e8'));
    s.dispose();
  }
  B.box(cx + nx * out, y1 - 0.12, cz + nz * out, w, 0.26, 0.04, ry, col);
}

/**
 * A board's size for its picture: never stretched, the whole of it shown.
 * The largest w x h of the item's own aspect inside maxW x maxH.
 */
function fitBoard(item, maxW, maxH) {
  let w = maxW, h = maxW / item.aspect;
  if (h > maxH) {
    h = maxH;
    w = h * item.aspect;
  }
  return { w, h };
}

/**
 * A fascia: the board a shop's name is painted on, a box from y0 to y1 at
 * u along the front, standing `out` proud of the wall (in front of every
 * pilaster, band and canopy edge there), the name on its face at its own
 * aspect, inset a hand's width from the box's edges. Nothing else is built
 * across it.
 */
function fascia(cb, P, at, u, w, y0, y1, out, ry, item, col, inner = 0) {
  const h = y1 - y0;
  const [fx, fz] = at(u, (out + inner) / 2);
  P.box(fx, (y0 + y1) / 2, fz, w, h, out - inner, ry, col);
  const fit = fitBoard(item, w - 0.2, h - 0.12);
  const [sx, sz] = at(u, out + 0.012);
  addSignQuad(cb.get(sx, sz, 'signBoard'), item, sx, (y0 + y1) / 2, sz, fit.w, fit.h, ry);
}

/** The roof: a hipped one of tiles over a rectangle near enough (behind the parapet if it has a front), else flat with a parapet ring and a tank. */
function roof(ctx, P, sh, H, st, fronted) {
  const { cb, rnd } = ctx;
  const ob = obb(P);
  const rect = ob && sh.area / ob.area > 0.85 && ob.b > 2.5 && ob.b < 14;
  // the flat top (always: the hip sits on it)
  const contour = [];
  for (let k = 0; k < sh.m; k++) contour.push(new THREE.Vector2(P[k * 2], P[k * 2 + 1]));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  const R = cb.get(sh.x, sh.z, 'plain');
  const top = st.wall.clone().multiplyScalar(0.72);
  for (const [a, b2, c] of tris) {
    const pa = contour[a], pb = contour[b2], pc = contour[c];
    const upward = (pb.x - pa.x) * (pc.y - pa.y) - (pc.x - pa.x) * (pb.y - pa.y) < 0;
    const [q0, q1] = upward ? [pb, pc] : [pc, pb];
    R.note();
    const base = R.count;
    R.vert(pa.x, H, pa.y, 0, 1, 0, 0, 0, top);
    R.vert(q0.x, H, q0.y, 0, 1, 0, 0, 0, top);
    R.vert(q1.x, H, q1.y, 0, 1, 0, 0, 0, top);
    R.idx.push(base, base + 1, base + 2);
  }
  if (rect && st.dress !== 'ruko' && rnd() < 0.75) {
    // tiles: the old houses and shops have them, back from the parapet
    const inset = fronted ? 0.9 : 0;
    hipRoof(cb, { ...ob, a: ob.a - inset, b: ob.b - inset }, H, pick(TILE, rnd), 0.5);
  } else if (sh.area > 60) {
    // water tanks on their steel stand (the shophouses' and the offices' roofs): weathered,
    // rust-streaked steel or faded plastic, one or two
    if (ob && rnd() < 0.7) {
      const twin = rnd() < 0.35;
      for (let t = 0; t < (twin ? 2 : 1); t++) {
        const off = twin ? (t ? 0.75 : -0.75) : 0;
        const tx = ob.cx + Math.cos(ob.ang) * off, tz = ob.cz - Math.sin(ob.ang) * off;
        const r = 0.55 + rnd() * 0.2;
        const g = new THREE.CylinderGeometry(r, r, 1.3, 14);
        R.addGeometry(g, new THREE.Matrix4().makeTranslation(tx, H + 1.55, tz), pick(TANKS, rnd));
        g.dispose();
        R.box(tx, H + 2.24, tz, r * 0.5, 0.1, r * 0.5, ob.ang, DARK);
        for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) R.box(tx + lx * r * 0.6, H + 0.45, tz + lz * r * 0.6, 0.08, 0.9, 0.08, 0, DARK);
        R.box(tx, H + 0.88, tz, r * 1.5, 0.08, r * 1.5, ob.ang, DARK);
      }
    }
  }
}

// ---------------------------------------------------------------- landmarks

/** The map's outline for a name (the biggest that matches). */
function outlineNamed(geo, re) {
  let best = null, ba = 0;
  for (const b of geo.buildings || []) {
    if (!b.name || !re.test(b.name)) continue;
    const a = shapeOf(b.pts).area;
    if (a > ba) {
      best = b;
      ba = a;
    }
  }
  return best;
}

/** The landmarks on their outlines; returns the outlines they took. */
function landmarks(ctx) {
  const { geo } = ctx;
  const taken = new Set();
  const take = (re, fn) => {
    const b = outlineNamed(geo, re);
    if (!b) {
      if (import.meta.env?.DEV) console.warn('bandung: no outline for', re);
      return;
    }
    taken.add(b);
    const moved = offRoad(ctx, b.pts, ...Object.values(shapeOf(b.pts)).slice(0, 2)) || { P: b.pts };
    fn(ctx, moved.P, b);
    markBuilding(ctx.world, ring(moved.P));
    const s = shapeOf(moved.P);
    ctx.world.landmarks.push({ name: b.name, x: s.x, z: s.z });
  };
  take(/^Gedung Merdeka$/i, gedungMerdeka);
  take(/Preanger/i, preanger);
  take(/Savoy Homann/i, savoy);
  take(/^Masjid Raya Bandung$/i, masjidRaya);
  take(/^Bank Indonesia$/i, bankIndonesia);
  take(/Braga ?City ?Walk/i, cityWalk);
  return taken;
}

/** The face of an outline that looks at the road (the longest such), else its longest edge. */
function mainFace(ctx, P) {
  let best = null, bl = 0, any = null, al = 0;
  for (const e of edgesOf(P)) {
    const L = e[6];
    if (L > al) {
      any = e;
      al = L;
    }
    const r = facesRoad(ctx, ...e);
    if (r && L > bl) {
      best = e;
      bl = L;
    }
  }
  return best || any;
}

/** Walls of an outline up to H in a facade material (every face), with a band and cornice. */
function shell(ctx, P, H, key, col, trim) {
  const { cb } = ctx;
  for (const [ax, az, bx, bz, nx, nz, L] of edgesOf(P)) {
    const B = cb.get((ax + bx) / 2, (az + bz) / 2, key);
    wallQuad(B, ax, az, bx, bz, nx, nz, 0, H, [0, 0, L / 12, H / 10.8], col);
    const ry = Math.atan2(nx, nz);
    const T = cb.get((ax + bx) / 2, (az + bz) / 2, 'plain');
    const cx = (ax + bx) / 2 + nx * 0.2, cz = (az + bz) / 2 + nz * 0.2;
    T.box(cx, H, cz, L + 0.4, 0.5, 0.4, ry, trim);
    T.box(cx, 0.4, cz, L + 0.4, 0.8, 0.4, ry, trim.clone().multiplyScalar(0.85));
  }
  roof(ctx, P, shapeOf(P), H, { wall: col, dress: 'ruko' }, false);
}

/**
 * Gedung Merdeka, where the Asian-African Conference met in April 1955:
 * white, two tall storeys, the long front on Asia-Afrika a colonnade of
 * square piers before deep-set windows, the entrance in the middle under its
 * name in gold, a rounded bay on the Braga corner; flags along the kerb.
 */
function gedungMerdeka(ctx, P) {
  const { cb, world, atlas } = ctx;
  const H = 12.5;
  const white = C('#f6f3ea'), trim = C('#ffffff'), shade = C('#d9d4c8');
  shell(ctx, P, H, 'colonial', white, trim);
  const e = mainFace(ctx, P);
  if (!e) return;
  const [ax, az, bx, bz, nx, nz, L] = e;
  const ry = Math.atan2(nx, nz);
  const tx = (bx - ax) / L, tz = (bz - az) / L;
  const at = (u, out) => [ax + tx * u + nx * out, az + tz * u + nz * out];
  const B = cb.get((ax + bx) / 2, (az + bz) / 2, 'plain');
  // the colonnade: square piers 1.5 m out from the wall, the beam over them
  const n = Math.max(4, Math.round(L / 3.4));
  for (let k = 0; k <= n; k++) {
    const [px, pz] = at((k / n) * L, 1.5);
    B.box(px, H / 2 - 0.3, pz, 0.7, H - 0.6, 0.7, ry, trim);
    B.box(px, 0.3, pz, 0.95, 0.6, 0.95, ry, shade);
  }
  const [cx, cz] = at(L / 2, 1.5);
  B.box(cx, H - 0.35, cz, L + 0.6, 0.7, 1.2, ry, trim);
  const [fx, fz] = at(L / 2, 0.75);
  B.box(fx, H + 0.05, fz, L + 0.6, 0.2, 2.6, ry, shade);
  // the entrance pavilion: higher, wider piers, the name across its head
  const pw = Math.min(14, L * 0.3);
  const [ex, ez] = at(L / 2, 1.9);
  B.box(ex, H + 1.6, ez, pw, 3.4, 1.0, ry, trim);
  B.box(ex, H + 3.4, ez, pw + 0.4, 0.3, 1.2, ry, shade);
  for (const f of [-0.5, 0.5]) {
    const [qx, qz] = at(L / 2 + f * pw, 2.0);
    B.box(qx, (H + 3.2) / 2, qz, 1.1, H + 3.2, 1.1, ry, trim);
  }
  if (atlas?.items.has('bdg_lt_merdeka')) {
    const item = atlas.get('bdg_lt_merdeka');
    const [lx, lz] = at(L / 2, 2.45);
    addSignQuad(cb.get(lx, lz, 'signCut'), item, lx, H + 1.7, lz, pw * 0.86, (pw * 0.86) / item.aspect, ry);
  }
  // steps up to the doors
  for (let s = 0; s < 3; s++) {
    const [sx, sz] = at(L / 2, 2.1 + s * 0.4);
    B.box(sx, 0.15 + (2 - s) * 0.15, sz, pw * 0.7, 0.3, 0.4, ry, shade);
  }
  // the rounded bay at the corner nearer Braga (the face's end towards the east)
  const east = tx > 0 ? 1 : 0;
  const [rx, rz] = at(east ? L - 0.5 : 0.5, -2.5);
  const g = new THREE.CylinderGeometry(4.2, 4.2, H + 2.4, 20, 1, false);
  cb.get(rx, rz, 'colonial').addGeometry(g, new THREE.Matrix4().makeTranslation(rx, (H + 2.4) / 2, rz), white);
  g.dispose();
  const cap = new THREE.CylinderGeometry(4.6, 4.6, 0.6, 20);
  B.addGeometry(cap, new THREE.Matrix4().makeTranslation(rx, H + 2.6, rz), trim);
  cap.dispose();
  // the flags of the conference along the kerb: Indonesia's on every pole, on the footpath
  // (placed by the road's own width: never out in the carriageway)
  const tr = ctx.track, frf = {};
  for (let k = 0; k < 10; k++) {
    const [ux, uz] = at(((k + 0.5) / 10) * L, 0);
    const q = world.trackGrid.nearest(ux, uz, {});
    if (!q || q.dist > 30) continue;
    tr.frameAt(tr.cpS ? q.i * tr.ds : 0, frf);
    const side = q.d < 0 ? -1 : 1;
    const d = tr.warpD(q.i, side * (CROSS.HW + CROSS.CURB + 0.9));
    const px = frf.x + frf.rx * d, pz = frf.z + frf.rz * d;
    if (world.occ.get(px, pz) >= 3) continue;
    B.box(px, 0.22 + 4.1, pz, 0.1, 8.2, 0.1, 0, C('#e9e6df'));
    B.box(px, 0.22 + 0.15, pz, 0.36, 0.3, 0.36, 0, C('#8f8d86'));
    world.flags.add([px + 0.08, 8.2, pz], 1.8, 1.2, 'indonesia');
  }
}

/**
 * The Grand Hotel Preanger (Wolff Schoemaker, 1929): cream Art Deco, three
 * floors, the front ribbed with vertical fins, the stepped tower over the
 * entrance with its name, the newer tower block behind.
 */
function preanger(ctx, P) {
  const { cb, atlas } = ctx;
  const H = 13.5;
  const cream = C('#efe6cf'), trim = C('#fbf7ec'), deep = C('#b9a57a');
  shell(ctx, P, H, 'deco', cream, trim);
  const e = mainFace(ctx, P);
  if (!e) return;
  const [ax, az, bx, bz, nx, nz, L] = e;
  const ry = Math.atan2(nx, nz);
  const tx = (bx - ax) / L, tz = (bz - az) / L;
  const at = (u, out) => [ax + tx * u + nx * out, az + tz * u + nz * out];
  const B = cb.get((ax + bx) / 2, (az + bz) / 2, 'plain');
  // the fins up the front, every 2.4 m
  for (let u = 1.2; u < L - 0.6; u += 2.4) {
    const [fx, fz] = at(u, 0.2);
    B.box(fx, H / 2 + 0.5, fz, 0.22, H - 3, 0.4, ry, trim);
  }
  // the canopy over the entrance
  const [cx, cz] = at(L / 2, 1.6);
  B.box(cx, 3.6, cz, 9, 0.25, 3.2, ry, trim);
  B.box(cx, 3.35, cz + 0, 9.2, 0.35, 3.3, ry, deep);
  // the stepped tower: four tiers, ribbed, a mast
  let w = 10, y = H, d = 3;
  for (let t = 0; t < 4; t++) {
    const h = t === 0 ? 4.5 : 2.4;
    const [tx2, tz2] = at(L / 2, 0.2 - d / 2 + 1.5);
    B.box(tx2, y + h / 2, tz2, w, h, d, ry, t % 2 ? cream : trim);
    for (const f of [-1, 1]) {
      const [rx, rz] = at(L / 2 + f * (w / 2 - 0.4), 1.6);
      B.box(rx, y + h / 2, rz, 0.3, h + 0.3, 0.4, ry, deep);
    }
    y += h;
    w *= 0.72;
    d *= 0.85;
  }
  const [mx, mz] = at(L / 2, 1.0);
  B.box(mx, y + 2.5, mz, 0.18, 5, 0.18, 0, IRON);
  if (atlas?.items.has('bdg_lt_preanger')) {
    const item = atlas.get('bdg_lt_preanger');
    const [lx, lz] = at(L / 2, 1.75);
    addSignQuad(cb.get(lx, lz, 'signCut'), item, lx, H + 2.4, lz, 9, 9 / item.aspect, ry);
  }
}

/**
 * The Savoy Homann (A.F. Aalbers, 1939): Streamline Moderne, white, long
 * horizontal bands round a curved front, a slim tower with a fin over the
 * middle, its name along the top.
 */
function savoy(ctx, P) {
  const { cb, atlas } = ctx;
  const H = 14;
  const white = C('#f8f6f0'), band = C('#e7e2d6');
  shell(ctx, P, H, 'deco', white, white);
  const e = mainFace(ctx, P);
  if (!e) return;
  const [ax, az, bx, bz, nx, nz, L] = e;
  const ry = Math.atan2(nx, nz);
  const tx = (bx - ax) / L, tz = (bz - az) / L;
  const at = (u, out) => [ax + tx * u + nx * out, az + tz * u + nz * out];
  const B = cb.get((ax + bx) / 2, (az + bz) / 2, 'plain');
  // the bands: a ledge at every floor, running the whole front
  for (let y = 4.2; y < H; y += 3.3) {
    const [cx, cz] = at(L / 2, 0.35);
    B.box(cx, y, cz, L + 0.6, 0.28, 0.7, ry, band);
  }
  // the tower and its fin
  const [tcx, tcz] = at(L / 2, 1.2);
  const g = new THREE.CylinderGeometry(3.4, 3.4, H + 5, 24);
  cb.get(tcx, tcz, 'deco').addGeometry(g, new THREE.Matrix4().makeTranslation(tcx, (H + 5) / 2, tcz), white);
  g.dispose();
  const [fx, fz] = at(L / 2, 4.7);
  B.box(fx, H + 1.5, fz, 0.5, 9, 0.7, ry, white);
  if (atlas?.items.has('bdg_lt_savoy')) {
    const item = atlas.get('bdg_lt_savoy');
    const [lx, lz] = at(L / 2 + 8, 0.5);
    addSignQuad(cb.get(lx, lz, 'signCut'), item, lx, H - 0.8, lz, 8, 8 / item.aspect, ry);
  }
}

/**
 * The Masjid Raya Bandung: its prayer hall, the big dome and four small
 * ones, and the twin minarets on the Alun-alun side, 81 m (the map has one;
 * the other stands as far the other side of the mosque's axis).
 */
function masjidRaya(ctx, P) {
  const { cb, geo, atlas } = ctx;
  const H = 13;
  const white = C('#f3f0e6'), trim = C('#ffffff'), dome = C('#c9a25a'), green = C('#2f7a55');
  shell(ctx, P, H, 'colonial', white, trim);
  const ob = obb(P);
  if (!ob) return;
  const B = cb.get(ob.cx, ob.cz, 'plain');
  const r = Math.min(ob.b * 0.7, 16);
  B.box(ob.cx, H + 1.2, ob.cz, r * 1.6, 2.4, r * 1.6, ob.ang, white);
  const g = new THREE.SphereGeometry(r, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  g.scale(1, 0.8, 1);
  B.addGeometry(g, new THREE.Matrix4().makeTranslation(ob.cx, H + 2.4, ob.cz), dome);
  g.dispose();
  B.box(ob.cx, H + 2.4 + r * 0.8 + 1.2, ob.cz, 0.3, 2.4, 0.3, 0, GILT);
  for (const [fa, fb] of [[0.55, 0.55], [-0.55, 0.55], [0.55, -0.55], [-0.55, -0.55]]) {
    const x = ob.cx + Math.sin(ob.ang) * ob.a * fa + Math.cos(ob.ang) * ob.b * fb;
    const z = ob.cz + Math.cos(ob.ang) * ob.a * fa - Math.sin(ob.ang) * ob.b * fb;
    const s = new THREE.SphereGeometry(r * 0.28, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    B.box(x, H + 0.6, z, r * 0.6, 1.2, r * 0.6, ob.ang, white);
    B.addGeometry(s, new THREE.Matrix4().makeTranslation(x, H + 1.2, z), dome);
    s.dispose();
  }
  // the minarets: the north one where the map has it (Menara Masjid Raya Bandung,
  // 6.92142 S 107.60673 E), its twin as far south of the mosque's middle
  const { toGame } = geoFrame(ctx.track.layout.geo);
  const m1 = toGame(...lonLatToReal(107.60673, -6.92142, GEO_FRAMES.bandung));
  const m2 = [m1[0], ob.cz * 2 - m1[1]];
  for (const [x, z] of [m1, m2]) minaret(ctx, x, z, white, green);
  if (atlas?.items.has('bdg_lt_masjid')) {
    const e = mainFace(ctx, P);
    if (e) {
      const [ax, az, bx, bz, nx, nz] = e;
      const item = atlas.get('bdg_lt_masjid');
      const lx = (ax + bx) / 2 + nx * 0.4, lz = (az + bz) / 2 + nz * 0.4;
      addSignQuad(cb.get(lx, lz, 'signCut'), item, lx, H - 1.2, lz, 12, 12 / item.aspect, Math.atan2(nx, nz));
    }
  }
}

/** One of the Masjid Raya's minarets: 81 m, a square shaft in tiers, two balconies, a lantern, a dome and its finial. */
function minaret(ctx, x, z, white, green) {
  const { cb } = ctx;
  const B = cb.get(x, z, 'plain');
  const tiers = [[0, 6, 5.2], [6, 30, 4.2], [30, 58, 3.6], [58, 66, 3.2]];
  for (const [y0, y1, w] of tiers) {
    B.box(x, (y0 + y1) / 2, z, w, y1 - y0, w, Math.PI / 4 * 0, white);
    // grooves: four vertical strips a shade darker on each face
    for (const s of [-1, 1]) {
      B.box(x + s * (w / 2 + 0.01), (y0 + y1) / 2, z, 0.05, y1 - y0 - 1, w * 0.3, 0, white.clone().multiplyScalar(0.86));
      B.box(x, (y0 + y1) / 2, z + s * (w / 2 + 0.01), w * 0.3, y1 - y0 - 1, 0.05, 0, white.clone().multiplyScalar(0.86));
    }
    B.box(x, y1, z, w + 0.6, 0.4, w + 0.6, 0, white.clone().multiplyScalar(0.92));
  }
  // the balconies (galleries) at 30 and 58 m
  for (const y of [30.4, 58.4]) {
    B.box(x, y, z, 5.6, 0.35, 5.6, 0, white);
    B.box(x, y + 0.7, z, 5.6, 1.1, 5.6, 0, white.clone().multiplyScalar(0.9), { faces: '+x-x+z-z' });
  }
  // the lantern: eight slim posts and its roof
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    B.box(x + Math.cos(a) * 1.3, 69, z + Math.sin(a) * 1.3, 0.25, 6, 0.25, a, white);
  }
  B.box(x, 72.2, z, 3.4, 0.4, 3.4, 0, white);
  const d = new THREE.SphereGeometry(1.7, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  d.scale(1, 1.4, 1);
  B.addGeometry(d, new THREE.Matrix4().makeTranslation(x, 72.4, z), green);
  d.dispose();
  B.box(x, 77.5, z, 0.2, 4, 0.2, 0, GILT);
  const ball = new THREE.SphereGeometry(0.35, 10, 6);
  B.addGeometry(ball, new THREE.Matrix4().makeTranslation(x, 79.5, z), GILT);
  ball.dispose();
  ctx.world.occ && markBuilding(ctx.world, [[x - 2.6, z - 2.6], [x + 2.6, z - 2.6], [x + 2.6, z + 2.6], [x - 2.6, z + 2.6]]);
}

/** Bank Indonesia's Bandung office (1918): white, a portico of six columns under a pediment, a hipped roof. */
function bankIndonesia(ctx, P) {
  const { cb, atlas } = ctx;
  const H = 11;
  const white = C('#f5f2ea'), trim = C('#ffffff');
  shell(ctx, P, H, 'colonial', white, trim);
  const e = mainFace(ctx, P);
  if (!e) return;
  const [ax, az, bx, bz, nx, nz, L] = e;
  const ry = Math.atan2(nx, nz);
  const tx = (bx - ax) / L, tz = (bz - az) / L;
  const at = (u, out) => [ax + tx * u + nx * out, az + tz * u + nz * out];
  const B = cb.get((ax + bx) / 2, (az + bz) / 2, 'plain');
  const pw = Math.min(16, L * 0.5);
  for (let k = 0; k < 6; k++) {
    const [px, pz] = at(L / 2 - pw / 2 + (k + 0.5) * (pw / 6), 2.4);
    const col = new THREE.CylinderGeometry(0.42, 0.48, H - 1.2, 12);
    B.addGeometry(col, new THREE.Matrix4().makeTranslation(px, (H - 1.2) / 2 + 0.6, pz), trim);
    col.dispose();
    B.box(px, 0.3, pz, 1.1, 0.6, 1.1, ry, white);
    B.box(px, H - 0.45, pz, 1.1, 0.3, 1.1, ry, white);
  }
  const [ex, ez] = at(L / 2, 2.4);
  B.box(ex, H, ez, pw + 1, 0.8, 3.4, ry, trim);
  // the pediment: a low gable in steps
  for (let t = 0; t < 5; t++) B.box(ex, H + 0.6 + t * 0.4, ez, (pw + 1) * (1 - t * 0.2), 0.4, 3.2, ry, t === 4 ? white : trim);
  if (atlas?.items.has('bdg_lt_bi')) {
    const item = atlas.get('bdg_lt_bi');
    const [lx, lz] = at(L / 2, 4.15);
    addSignQuad(cb.get(lx, lz, 'signCut'), item, lx, H, lz, pw * 0.8, (pw * 0.8) / item.aspect, ry);
  }
}

/** Braga City Walk: the mall's glass and panel front, four floors, its name; the hotel tower over the back. */
function cityWalk(ctx, P) {
  const { cb, atlas } = ctx;
  const H = 18;
  shell(ctx, P, H, 'glass', C('#9fb7c6'), C('#e9ecef'));
  const ob = obb(P);
  if (ob) {
    // the tower: set back over the middle, fourteen floors
    const w = Math.min(ob.a, 14), d = Math.min(ob.b, 12);
    const B = cb.get(ob.cx, ob.cz, 'concrete');
    B.box(ob.cx, H + 25, ob.cz, w * 2 * 0.6, 50, d * 2 * 0.6, ob.ang, C('#e6e2da'), { tile: [12, 12.8] });
  }
  const e = mainFace(ctx, P);
  if (e && atlas?.items.has('bdg_lt_citywalk')) {
    const [ax, az, bx, bz, nx, nz] = e;
    const item = atlas.get('bdg_lt_citywalk');
    const lx = (ax + bx) / 2 + nx * 0.3, lz = (az + bz) / 2 + nz * 0.3;
    addSignQuad(cb.get(lx, lz, 'signCut'), item, lx, H - 2, lz, 10, 10 / item.aspect, Math.atan2(nx, nz));
  }
}

// ---------------------------------------------------------------- the Alun-alun

/** The Alun-alun: the city's square, its lawn the bright artificial grass it has, a low stone edge round it. */
function alunAlun(ctx) {
  const { cb, geo, world } = ctx;
  const park = (geo.green || []).filter((g) => g.kind === 'park').map((g) => ({ g, s: shapeOf(g.pts) }))
    .filter(({ s }) => Math.hypot(s.x + 264, s.z - 286) < 90)
    .sort((a, b) => b.s.area - a.s.area)[0];
  if (!park) return;
  const P = park.g.pts;
  const contour = [];
  for (let k = 0; k < P.length; k += 2) contour.push(new THREE.Vector2(P[k], P[k + 1]));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  const G = cb.get(park.s.x, park.s.z, 'plain');
  const turf = C('#4fae3a');
  for (const [a, b, c] of tris) {
    const pa = contour[a], pb = contour[b], pc = contour[c];
    const upward = (pb.x - pa.x) * (pc.y - pa.y) - (pc.x - pa.x) * (pb.y - pa.y) < 0;
    const [q0, q1] = upward ? [pb, pc] : [pc, pb];
    G.note();
    const base = G.count;
    G.vert(pa.x, 0.32, pa.y, 0, 1, 0, 0, 0, turf);
    G.vert(q0.x, 0.32, q0.y, 0, 1, 0, 0, 0, turf);
    G.vert(q1.x, 0.32, q1.y, 0, 1, 0, 0, 0, turf);
    G.idx.push(base, base + 1, base + 2);
  }
  // its edge: a low wall of grey stone, and white lines mowed into the turf (the grass is laid in strips)
  for (const [ax, az, bx, bz, nx, nz, L] of edgesOf(P)) {
    const ry = Math.atan2(nx, nz);
    const cx = (ax + bx) / 2 - nx * 0.25, cz = (az + bz) / 2 - nz * 0.25;
    cb.get(cx, cz, 'plain').box(cx, 0.28, cz, L + 0.5, 0.56, 0.5, ry, STONE);
  }
  const ob = obb(P);
  if (ob) {
    for (let k = -3; k <= 3; k++) {
      const x = ob.cx + Math.cos(ob.ang) * k * ob.b * 0.26, z = ob.cz - Math.sin(ob.ang) * k * ob.b * 0.26;
      G.box(x, 0.33, z, 0.6, 0.01, ob.a * 1.7, ob.ang, C('#5dbb46'));
    }
  }
}

// ---------------------------------------------------------------- Braga's setts

let SETTS = null;
/** Andesite setts, laid in courses across the street, joints dark (a 2 m tile). */
function settsTexture() {
  if (SETTS) return SETTS;
  const S = 512;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(1810); // (the year Braga's road was laid out)
  // (andesite: a warm grey-brown, some stones browner, some darker; dark joints of grit)
  ctx.fillStyle = '#2f2c29';
  ctx.fillRect(0, 0, S, S);
  const rows = 20, cols = 10;
  const rh = S / rows, cw = S / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * cw * 0.5;
    for (let k = -1; k <= cols; k++) {
      const x = k * cw + off;
      const g = 84 + Math.floor(rnd() * 50);
      const brown = rnd() < 0.3 ? 12 : 4;
      ctx.fillStyle = `rgb(${g + brown},${g + Math.round(brown * 0.4)},${g - brown})`;
      ctx.beginPath();
      ctx.roundRect(x + 2, r * rh + 2, cw - 4, rh - 4, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(x + 4, r * rh + 3, cw - 10, 3);
    }
  }
  SETTS = canvasTexture(c, { repeat: true, aniso: 8 });
  return SETTS;
}

let SETTS_NORMAL = null;
/**
 * The setts' relief, for their material's normal map: each stone a low dome
 * with rounded shoulders, the joints between them sunk, the same layout as
 * settsTexture (rows of 10, every other row half a stone along). Tangent
 * space, kept linear.
 */
function settsNormal() {
  if (SETTS_NORMAL) return SETTS_NORMAL;
  const S = 512;
  const rows = 20, cols = 10;
  const rh = S / rows, cw = S / cols;
  const rnd = mulberry32(1811);
  const lift = Array.from({ length: rows * (cols + 2) }, () => 0.75 + rnd() * 0.25);
  const H = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const r = Math.floor(y / rh);
    const ly = y - r * rh;
    const off = (r % 2) * cw * 0.5;
    for (let x = 0; x < S; x++) {
      const xx = (((x - off) % S) + S) % S;
      const k = Math.floor(xx / cw);
      const lx = xx - k * cw;
      const d = Math.min(lx - 2, cw - 2 - lx, ly - 2, rh - 2 - ly);
      const sh = d <= 0 ? 0 : Math.min(1, d / 6);
      const dome = 1 - (((lx / cw) - 0.5) ** 2 * 0.8 + ((ly / rh) - 0.5) ** 2 * 0.8);
      H[y * S + x] = (sh * sh * (3 - 2 * sh)) * (0.7 + 0.3 * dome) * lift[r * (cols + 2) + k];
    }
  }
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const h = (x, y) => H[(((y + S) % S) * S + ((x + S) % S))];
  const K = 2.2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const nx = -(h(x + 1, y) - h(x - 1, y)) * K;
      const ny = (h(x, y + 1) - h(x, y - 1)) * K; // (the image's rows run down, the uv's v up)
      const l = Math.hypot(nx, ny, 1);
      const i = (y * S + x) * 4;
      img.data[i] = Math.round((nx / l * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round((ny / l * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  SETTS_NORMAL = canvasTexture(c, { repeat: true, srgb: false, aniso: 8 });
  return SETTS_NORMAL;
}

/** Braga's carriageway paved with setts: a strip laid over the road, kerb to kerb, the length of the street. */
function bragaSetts(ctx) {
  const { track } = ctx;
  const fr = {};
  const pos = [], uv = [], idx = [];
  let row = 0, along = 0, prevBraga = false;
  for (let s = 0; s <= track.length; s += 1) {
    const i = track.indexAt(s % track.length);
    const braga = streetAt(track, i) === 'braga';
    if (!braga) {
      prevBraga = false;
      continue;
    }
    track.frameAt(s % track.length, fr);
    const hw = track.hwAt(i);
    const y = track.y[i] + 0.018;
    for (const side of [-1, 1]) {
      pos.push(fr.x + fr.rx * side * hw, y, fr.z + fr.rz * side * hw);
      uv.push(((side + 1) / 2) * (hw * 2) / 2, along / 2);
    }
    if (prevBraga) idx.push(row - 2, row - 1, row, row - 1, row + 1, row);
    row += 2;
    along += 1;
    prevBraga = true;
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // (wound for the left-hand side first: make sure it faces up)
  if (g.attributes.normal.getY(0) < 0) {
    const ix = g.index.array;
    for (let k = 0; k < ix.length; k += 3) [ix[k + 1], ix[k + 2]] = [ix[k + 2], ix[k + 1]];
    g.computeVertexNormals();
  }
  // (each stone in relief: the low sun along the street picks out every one, the sky in their tops)
  const mat = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, map: settsTexture(), normalMap: settsNormal(), normalScale: new THREE.Vector2(1.2, 1.2), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { paint: 0.45, grime: 0, road: true });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'bragaSetts';
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------- the street's furniture

/**
 * Along Asia-Afrika the stone spheres (bola batu) on the footpaths, between
 * Gedung Merdeka and the Preanger; Braga's painters with their canvases
 * leaning on the walls and on easels; the green street-name boards at the
 * corners; benches.
 */
function furniture(ctx) {
  const { track, cb, world, atlas, rnd } = ctx;
  const m = track.layout.marks;
  const sAt = (mark) => track.cpS[m[mark]];
  const fr = {};
  const occ = world.occ;
  const free = (x, z) => occ.get(x, z) < 2;
  const inRange = (s, a, b) => (a <= b ? s >= a && s <= b : s >= a || s <= b);
  // stone spheres both sides of Asia-Afrika, every 7 m, from the Preanger to the Alun-alun
  const sA = sAt('preanger') - 40, sB = sAt('alunAlun');
  for (let s = sA; s < sB; s += 7) {
    const i = track.indexAt(s);
    track.frameAt(s, fr);
    for (const side of [-1, 1]) {
      const d = track.warpD(i, side * (CROSS.HW + CROSS.CURB + 1.0));
      const x = fr.x + fr.rx * d, z = fr.z + fr.rz * d;
      if (!free(x, z)) continue;
      const B = cb.get(x, z, 'plain');
      B.box(x, 0.2 + 0.12, z, 0.62, 0.24, 0.62, fr.heading, C('#6f6d68'));
      const g = new THREE.SphereGeometry(0.42, 14, 10);
      B.addGeometry(g, new THREE.Matrix4().makeTranslation(x, 0.2 + 0.24 + 0.42, z), C('#8a8780'));
      g.dispose();
    }
  }
  // the painters on Braga (its sidewalk art market): framed oil paintings set out at the back of
  // the right footpath, each leaning back on its stand, now and then one up on an easel; a few
  // together, then a gap (each seller's own pitch)
  const s0 = sAt('start'), s1 = sAt('bragaN');
  if (atlas?.items.has('bdg_paint_0')) {
    const FRAMES = [C('#5a3a1e'), C('#3a2614'), C('#b08a3a'), C('#2a2a2a')];
    const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
    const box = new THREE.BoxGeometry(1, 1, 1);
    for (let s = s0 + 6; inRange(s % track.length, s0, s1) && s < s0 + 400; s += 1.6) {
      if ((Math.floor((s - s0) / 9) % 3) === 2 || rnd() < 0.25) continue; // (between the pitches)
      const i = track.indexAt(s);
      track.frameAt(s, fr);
      const easel = rnd() < 0.3;
      const d = track.warpD(i, CROSS.walkEnd - (easel ? 0.75 : 0.42));
      const x = fr.x + fr.rx * d, z = fr.z + fr.rz * d;
      if (!free(x, z)) continue;
      const item = atlas.get('bdg_paint_' + Math.floor(rnd() * 8));
      // facing the street (back towards the left)
      const ry = Math.atan2(-fr.rx, -fr.rz);
      const w = easel ? 0.62 + rnd() * 0.25 : 0.75 + rnd() * 0.45;
      const ph = w / item.aspect;
      const tilt = easel ? 0.14 : 0.2; // (leaning back)
      const foot = 0.22 + (easel ? 0.62 : 0.03);
      const q = new THREE.Quaternion().setFromAxisAngle(Y, ry).multiply(new THREE.Quaternion().setFromAxisAngle(X, -tilt));
      const base = new THREE.Vector3(x, foot, z);
      const P = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyQuaternion(q).add(base);
      const B = cb.get(x, z, 'plain');
      // the frame (a moulding round the canvas, its back board), then the canvas just proud of it
      const frameCol = FRAMES[Math.floor(rnd() * FRAMES.length)];
      const centre = P(0, ph / 2, -0.02);
      B.addGeometry(box, new THREE.Matrix4().compose(centre, q, new THREE.Vector3(w + 0.09, ph + 0.09, 0.05)), frameCol);
      const n = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      const [u0, v0, u1, v1] = item.uv;
      const c = [P(-w / 2, 0, 0.007), P(w / 2, 0, 0.007), P(w / 2, ph, 0.007), P(-w / 2, ph, 0.007)].map((v) => [v.x, v.y, v.z]);
      cb.get(x, z, 'signBoard').quad(c[0], c[1], c[2], c[3], [u0, v0, u1, v0, u1, v1, u0, v1], new THREE.Color(1, 1, 1), [n.x, n.y, n.z]);
      // its stand: a strut from the frame's back down to the footpath behind it, or the easel's three legs
      const wood = C('#6e4a2a');
      const strut = (top, bottom, t = 0.035) => {
        const mid = top.clone().add(bottom).multiplyScalar(0.5);
        const dir = bottom.clone().sub(top);
        const len = dir.length();
        const sq = new THREE.Quaternion().setFromUnitVectors(Y, dir.normalize());
        B.addGeometry(box, new THREE.Matrix4().compose(mid, sq, new THREE.Vector3(t, len, t)), wood);
      };
      const back = new THREE.Vector3(-n.x, 0, -n.z).normalize();
      if (easel) {
        for (const f of [-0.32, 0.32]) {
          const top = P(f * w, ph * 0.95, -0.05);
          strut(top, new THREE.Vector3(top.x + n.x * 0.12, 0.22, top.z + n.z * 0.12).add(new THREE.Vector3(fr.tx, 0, fr.tz).multiplyScalar(f * 0.4)));
        }
        const top = P(0, ph * 0.9, -0.05);
        strut(top, new THREE.Vector3(top.x + back.x * 0.55, 0.22, top.z + back.z * 0.55));
        // (the ledge it stands on)
        const ledge = P(0, -0.02, 0.03);
        B.addGeometry(box, new THREE.Matrix4().compose(ledge, q, new THREE.Vector3(w * 0.9, 0.04, 0.09)), wood);
      } else {
        const top = P(0, ph * 0.8, -0.05);
        strut(top, new THREE.Vector3(top.x + back.x * 0.32, 0.22, top.z + back.z * 0.32));
      }
    }
    box.dispose();
  }
  // street-name boards at the corners (two posts, the green board), turning in
  const SIGNS = [['bragaS', 'braga', 8], ['bragaN', 'lembong', -10], ['veteran', 'veteran', 6], ['embong', 'embong', 6], ['aaEast', 'asiaafrika', 8], ['banceuy', 'banceuy', 6], ['factory', 'majapahit', 30], ['abc', 'abc', 6]];
  for (const [mark, key, off] of SIGNS) {
    const item = atlas?.items.has('bdg_st_' + key) ? atlas.get('bdg_st_' + key) : null;
    if (!item) continue;
    const s = (sAt(mark) + off + track.length) % track.length;
    const i = track.indexAt(s);
    track.frameAt(s, fr);
    const d = track.warpD(i, -(CROSS.HW + CROSS.CURB + 0.8));
    const x = fr.x + fr.rx * d, z = fr.z + fr.rz * d;
    if (!free(x, z)) continue;
    const B = cb.get(x, z, 'plain');
    const ry = Math.atan2(-fr.tx, -fr.tz); // facing the oncoming racers
    for (const f of [-0.75, 0.75]) B.box(x + fr.tx * 0 + Math.cos(ry) * f, 1.3, z - Math.sin(ry) * f, 0.08, 2.6, 0.08, ry, C('#c9ccd0'));
    addSignQuad(cb.get(x, z, 'signBoard'), item, x, 2.35, z, 1.9, 1.9 / item.aspect, ry, null, true);
  }
}

// ---------------------------------------------------------------- infill

/**
 * Where the map leaves a gap along the lap (a plot it has no outline for),
 * the street goes on as it does in town: shophouses (ruko) of two or three
 * floors along the footpath, their fronts the road's, a lot at a time. Not
 * in a park, on the river, in a junction's mouth or where something stands.
 */
function infill(ctx) {
  const { world, track, geo, rnd } = ctx;
  const occ = world.occ;
  const fr = {};
  const water = (geo.green || []).filter((g) => g.kind !== 'forest').map((g) => g.pts);
  const inGreen = (x, z) => water.some((P) => inside(P, x, z));
  const DEPTH = 13;
  for (const side of [-1, 1]) {
    let run = [];
    const flush = () => {
      // lots of 6-11 m along the run, each a box from the footpath's back
      let k = 0;
      while (k < run.length) {
        const lot = Math.min(run.length - k, 3 + Math.floor(rnd() * 3)); // (samples of 2 m)
        if (lot >= 3) lotAt(run.slice(k, k + lot));
        k += lot;
      }
      run = [];
    };
    const lotAt = (samples) => {
      const a = samples[0], b = samples[samples.length - 1];
      // the outline: front corners at the footpath's back, back corners DEPTH behind
      const P = new Float32Array([a.fx, a.fz, b.fx, b.fz, b.bx, b.bz, a.bx, a.bz]);
      const sh = shapeOf(P);
      if (occ.get(sh.x, sh.z) >= 2) return;
      // (every corner and every edge's middle off the lap's footpaths and the map's streets: at a
      // tight corner the samples' normals fan out, and a lot laid square to one leg reached into
      // the other's road, Park Street's start, 2026-12-21: a wall across the grid)
      for (let k = 0; k < 4; k++) {
        const x0 = P[k * 2], z0 = P[k * 2 + 1], x1 = P[((k + 1) % 4) * 2], z1 = P[((k + 1) % 4) * 2 + 1];
        for (const t of [0, 0.5]) {
          const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
          const q = world.trackGrid.nearest(x, z, {});
          if (q && q.dist < Math.abs(track.warpD(q.i, CROSS.walkEnd)) + 0.15) return;
          if (onStreet(ctx, x, z)) return;
        }
      }
      const dress = ctx.style.dress(a.kind);
      const floors = ctx.style.floors ? ctx.style.floors(dress, sh.area, 0, rnd) : dress === 'braga' ? 2 + (rnd() < 0.4 ? 1 : 0) : 2 + Math.floor(rnd() * 2);
      building(ctx, P, sh, floors, dress, true, null);
      markBuilding(world, ring(P));
    };
    for (let s = 0; s < track.length; s += 2) {
      const i = track.indexAt(s);
      const kind = streetAt(track, i);
      track.frameAt(s, fr);
      const d0 = track.warpD(i, side * (CROSS.walkEnd + 0.2));
      const fx = fr.x + fr.rx * d0, fz = fr.z + fr.rz * d0;
      const bx = fx + fr.rx * side * DEPTH, bz = fz + fr.rz * side * DEPTH;
      let free = !(track.mouth?.[i] & (side < 0 ? 1 : 2)) && !track.elevated[i] && !ctx.style.noInfill?.(kind, side, s);
      for (let t = 1; free && t <= 4; t++) {
        const x = fx + fr.rx * side * (DEPTH * t) / 4, z = fz + fr.rz * side * (DEPTH * t) / 4;
        if (occ.get(x, z) >= 2 || world.buildMask.get(x, z) === 1 || inGreen(x, z)) free = false;
      }
      if (free) run.push({ fx, fz, bx, bz, kind });
      else if (run.length) flush();
    }
    if (run.length) flush();
  }
}

// ---------------------------------------------------------------- the ground and the river

let YARD = null;
/** The town's ground where nothing stands: concrete slabs and patched asphalt, a drain's line, stains (a 16 m tile). */
function yardTexture() {
  if (YARD) return YARD;
  const S = 512;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const rnd = mulberry32(4071);
  g.fillStyle = '#8d8a82';
  g.fillRect(0, 0, S, S);
  // slabs of concrete, each a shade of its own, the joints dark
  const n = 8, w = S / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = 120 + Math.floor(rnd() * 36);
    g.fillStyle = `rgb(${v},${v - 3},${v - 9})`;
    g.fillRect(i * w + 1.5, j * w + 1.5, w - 3, w - 3);
  }
  // patches of asphalt and dirt, oil stains
  for (let k = 0; k < 26; k++) {
    const x = rnd() * S, y = rnd() * S, r = 10 + rnd() * 46;
    g.fillStyle = rnd() < 0.5 ? 'rgba(55,56,58,0.55)' : 'rgba(118,98,72,0.35)';
    g.beginPath();
    g.ellipse(x, y, r, r * (0.4 + rnd() * 0.6), rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // a covered drain across it
  g.fillStyle = 'rgba(70,70,72,0.8)';
  g.fillRect(0, S * 0.62, S, 10);
  YARD = canvasTexture(c, { repeat: true, aniso: 8 });
  return YARD;
}

let FLOW = null;
/** The Cikapundung's water: brown-green, the current's streaks and the light on its ripples (a 6 m tile). */
function flowTexture() {
  if (FLOW) return FLOW;
  const S = 256;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const rnd = mulberry32(1641);
  const grd = g.createLinearGradient(0, 0, S, 0);
  grd.addColorStop(0, '#4c5a3c');
  grd.addColorStop(0.5, '#5e6c48');
  grd.addColorStop(1, '#4a5739');
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  for (let k = 0; k < 140; k++) {
    const x = rnd() * S, y = rnd() * S, l = 12 + rnd() * 40;
    g.strokeStyle = rnd() < 0.5 ? 'rgba(190,200,170,0.28)' : 'rgba(40,48,30,0.35)';
    g.lineWidth = 1 + rnd() * 2;
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x + 3, y + l * 0.3, x - 3, y + l * 0.6, x + 1, y + l);
    g.stroke();
  }
  FLOW = canvasTexture(c, { repeat: true, aniso: 4 });
  return FLOW;
}

/**
 * The ground: a paved town all round the lap (no grass lots), its edge far
 * out in the haze, holes where the river runs. The world's shared plane goes
 * down below the riverbed (it would cover the water). The Cikapundung in its
 * channel: walls of grey stone down to the water 1.7 m below the street,
 * the water flowing south, a parapet and railing along its banks, the
 * bridges' railings where the lap crosses it.
 */
function urbanGround(ctx) {
  const { world, track, geo } = ctx;
  const out = [];
  const bb = track.layout.cityBounds;
  const rivers = (geo.green || []).filter((g) => g.kind === 'water').map((g) => g.pts);
  let x0 = bb.minX - 320, x1 = bb.maxX + 320, z0 = bb.minZ - 320, z1 = bb.maxZ + 320;
  for (const P of rivers) for (let k = 0; k < P.length; k += 2) {
    x0 = Math.min(x0, P[k] - 20);
    x1 = Math.max(x1, P[k] + 20);
    z0 = Math.min(z0, P[k + 1] - 20);
    z1 = Math.max(z1, P[k + 1] + 20);
  }
  // (shape space: x, -z; the mesh is turned to lie flat)
  const shape = new THREE.Shape([new THREE.Vector2(x0, -z1), new THREE.Vector2(x1, -z1), new THREE.Vector2(x1, -z0), new THREE.Vector2(x0, -z0)]);
  shape.holes = rivers.map((P) => {
    const pts = [];
    for (let k = 0; k < P.length; k += 2) pts.push(new THREE.Vector2(P[k], -P[k + 1]));
    return new THREE.Path(pts);
  });
  const g = new THREE.ShapeGeometry(shape);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, pos.getX(k) / 16, pos.getY(k) / 16);
  const mat = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, map: yardTexture(), polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), { paint: 0.5, grime: 0.4, road: true });
  // (the high-quality build: worn concrete, the yard's painted pattern evened out under it)
  if (world.hq) setWallDetail(mat, world.hq.walls.concrete_floor_damaged_01, 0.85, { tile: 3.2, flat: true });
  const m = new THREE.Mesh(g, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = -0.03;
  m.receiveShadow = true;
  m.name = 'bandung:ground';
  out.push(m);
  // the shared plane: down below the riverbed (World._groundFor puts it back for any other track)
  if (world.ground) world.ground.position.y = -3.2;

  if (!rivers.length) return out;
  // ---- the water, sunk in its channel, flowing south
  const WATER_Y = -1.7;
  const tex = flowTexture();
  const wmat = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, map: tex }), { paint: 0.35, grime: 0, road: true });
  for (const P of rivers) {
    const contour = [];
    for (let k = 0; k < P.length; k += 2) contour.push(new THREE.Vector2(P[k], -P[k + 1]));
    const wg = new THREE.ShapeGeometry(new THREE.Shape(contour));
    const wp = wg.attributes.position, wu = wg.attributes.uv;
    for (let k = 0; k < wu.count; k++) wu.setXY(k, wp.getX(k) / 6, wp.getY(k) / 6);
    const wm = new THREE.Mesh(wg, wmat);
    wm.rotation.x = -Math.PI / 2;
    wm.position.y = WATER_Y;
    wm.name = 'bandung:river';
    let last = performance.now();
    wm.onBeforeRender = () => {
      const now = performance.now();
      tex.offset.y += ((now - last) / 1000) * 0.09; // (the current, south)
      last = now;
    };
    out.push(wm);
  }
  // ---- the walls down to it and the parapet along its banks (not across a road: a bridge carries it there)
  const { cb } = ctx;
  const STONE_WALL = C('#77746a'), COPING = C('#b9b4a6');
  const roads = (geo.roads || []).map((r) => r.pts);
  const nearRoad = (x, z) => {
    const q = world.trackGrid.nearest(x, z, {});
    if (q && q.dist < Math.abs(track.warpD(q.i, CROSS.walkEnd)) + 1.0) return true;
    for (const R of roads) for (let k = 2; k < R.length; k += 2) {
      const ax = R[k - 2], az = R[k - 1], bx = R[k], bz = R[k + 1];
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < 5) return true;
    }
    return false;
  };
  for (const P of rivers) {
    for (const [ax, az, bx, bz, nx, nz, L] of edgesOf(P)) {
      // (edgesOf's normal points out of the water: the wall faces in, -n)
      const W = cb.get((ax + bx) / 2, (az + bz) / 2, 'plain');
      wallQuad(W, ax, az, bx, bz, -nx, -nz, WATER_Y - 0.3, -0.02, [0, 0, 1, 1], STONE_WALL);
      // the parapet: a low wall on the bank with a coping, cut where a road crosses
      const steps = Math.max(1, Math.round(L / 2));
      for (let k = 0; k < steps; k++) {
        const t0 = k / steps, t1 = (k + 1) / steps;
        const mx = ax + (bx - ax) * (t0 + t1) / 2, mz = az + (bz - az) * (t0 + t1) / 2;
        if (nearRoad(mx, mz)) continue;
        const len = L / steps + 0.02;
        const px = mx + nx * 0.18, pz = mz + nz * 0.18;
        W.box(px, 0.38, pz, len, 0.76, 0.32, Math.atan2(nx, nz), STONE_WALL.clone().lerp(COPING, 0.3));
        W.box(px, 0.8, pz, len, 0.08, 0.4, Math.atan2(nx, nz), COPING);
      }
    }
  }
  // ---- the bridges: where the lap crosses, an iron railing on top of a stone kerb each side
  const fr = {};
  for (let s = 0; s < track.length; s += 1.5) {
    const i = track.indexAt(s);
    track.frameAt(s, fr);
    for (const side of [-1, 1]) {
      const d = track.warpD(i, side * (CROSS.walkEnd - 0.15));
      const x = fr.x + fr.rx * d, z = fr.z + fr.rz * d;
      const over = rivers.some((P) => inside(P, x + fr.rx * side * 1.5, z + fr.rz * side * 1.5));
      if (!over) continue;
      const B = cb.get(x, z, 'plain');
      B.box(x, 0.22 + 0.25, z, 0.3, 0.5, 1.55, fr.heading, COPING);
      B.box(x, 0.22 + 0.5 + 0.45, z, 0.06, 0.9, 0.06, fr.heading, IRON);
      B.box(x, 0.22 + 1.38, z, 0.08, 0.06, 1.55, fr.heading, IRON);
      B.box(x, 0.22 + 0.95, z, 0.04, 0.04, 1.55, fr.heading, IRON);
      world.solids?.offer(x, z, 0.15, 0.78, fr.heading, 0.22, 1.6, false, 'metal');
    }
  }
  return out;
}

// ---------------------------------------------------------------- people

/**
 * Bandung's people: the townsfolk and the visitors from abroad, where they
 * would be. Strolling Braga and looking at the paintings, by the stone
 * spheres and the flags of Gedung Merdeka taking pictures, sitting and
 * standing on the Alun-alun's green, waiting at the corners: men in shirts
 * and trousers, women in a hijab and a long dress (People.js woman_hijab).
 */
function people(ctx) {
  const { world, track, group, rnd, lite } = ctx;
  const crowd = new Crowd({ lite, seed: 1955 });
  const fr = {};
  const occ = world.occ;
  // (clothes' colours that never read as bare skin)
  const LOCAL_TOPS = ['#3b6fb6', '#b2464f', '#f4f1e8', '#2e6b4a', '#1f4f8a', '#5e3a6b', '#1f2430', '#c8202b', '#6b7280', '#0f6b5a'].map(C);
  const TOUR_TOPS = ['#e86a9a', '#2fa39a', '#ffffff', '#5b8fd9', '#9ad04f', '#7a57c2', '#1f2430'].map(C);
  const FAIR = ['#f1d2b6', '#e8c3a3', '#d9a982', '#f5dcc6', '#e0b493'].map(C);
  const FAIR_HAIR = ['#d9b860', '#8a5a32', '#5a3a22', '#c9a26a', '#2a1c14'].map(C);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const placed = [];
  const free = (x, z) => occ.get(x, z) < 2 && world.buildMask?.get(x, z) !== 1 && !placed.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 0.8);
  const person = (x, y, z, ry, foreign, clip) => {
    if (!free(x, z)) return;
    placed.push([x, z]);
    // (the townsfolk: about half of them women, in a hijab and a long dress; the visitors men, for now)
    crowd.add(x, y, z, ry, 0.94 + rnd() * 0.12, foreign
      ? { clip, color: pick(TOUR_TOPS), skin: pick(FAIR), hair: pick(FAIR_HAIR), female: false }
      : rnd() < 0.48 ? { clip, female: true } : { clip, color: pick(LOCAL_TOPS), female: false });
  };
  const CLIPS = ['idle', 'talk', 'phone', 'folded', 'idle'];
  // along the footpaths: Braga busiest (half the strollers there are visitors), Asia-Afrika next
  const share = { braga: [0.55, 0.45], asiaafrika: [0.4, 0.35], lembong: [0.18, 0.1], veteran: [0.15, 0.08], embong: [0.08, 0.02], lanes: [0.2, 0.08] };
  for (let s = 3; s < track.length; s += 4) {
    const i = track.indexAt(s);
    const kind = streetAt(track, i);
    const [p, tour] = share[kind] || [0.1, 0.05];
    if (rnd() > p * (lite ? 0.5 : 1)) continue;
    track.frameAt(s, fr);
    const side = rnd() < 0.5 ? -1 : 1;
    if (track.mouth?.[i] & (side < 0 ? 1 : 2)) continue;
    const kerb = Math.abs(track.warpD(i, CROSS.HW + CROSS.CURB));
    const back = Math.abs(track.warpD(i, CROSS.walkEnd));
    const d = side * (kerb + 0.8 + rnd() * Math.max(0.2, back - kerb - 1.4));
    const x = fr.x + fr.rx * d, z = fr.z + fr.rz * d;
    const foreign = rnd() < tour;
    const n = rnd() < 0.35 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const ox = fr.tx * k * 0.7, oz = fr.tz * k * 0.7;
      // (facing along the footpath, or the shop windows, or each other)
      const ry = Math.atan2(fr.tx, fr.tz) + (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.8 + (k ? Math.PI : 0);
      person(x + ox, 0.22, z + oz, ry, foreign || (k && rnd() < 0.3), foreign ? (rnd() < 0.5 ? 'phone' : 'idle') : pick(CLIPS));
    }
  }
  // the Alun-alun's green: families and friends, sitting and standing, a few photographers
  const park = (ctx.geo.green || []).filter((g) => g.kind === 'park').map((g) => ({ P: g.pts, s: shapeOf(g.pts) })).filter(({ s }) => Math.hypot(s.x + 264, s.z - 286) < 90).sort((a, b) => b.s.area - a.s.area)[0];
  if (park) {
    const ob = obb(park.P);
    for (let k = 0; k < (lite ? 24 : 60); k++) {
      const u = (rnd() * 2 - 1) * ob.a * 0.85, v = (rnd() * 2 - 1) * ob.b * 0.85;
      const x = ob.cx + Math.sin(ob.ang) * u + Math.cos(ob.ang) * v;
      const z = ob.cz + Math.cos(ob.ang) * u - Math.sin(ob.ang) * v;
      if (!inside(park.P, x, z)) continue;
      const foreign = rnd() < 0.15;
      const clip = foreign ? 'phone' : rnd() < 0.45 ? 'sit' : pick(['talk', 'idle', 'folded', 'wave']);
      placed.push([x, z]);
      const local = rnd() < 0.5 && clip !== 'sit' ? { clip, female: true } : { clip, color: pick(LOCAL_TOPS), female: false };
      crowd.add(x, 0.33, z, rnd() * Math.PI * 2, 0.92 + rnd() * 0.14, foreign ? { clip, color: pick(TOUR_TOPS), skin: pick(FAIR), hair: pick(FAIR_HAIR), female: false } : local);
    }
  }
  crowd.build(world, group);
  world.crowds.push(crowd);
}

// ---------------------------------------------------------------- forecourts

/**
 * Behind the footpaths, where the map has no building, the city is paved
 * (forecourts, parking, a yard): concrete slabs out to 8 m, not grass.
 * Junction mouths stay open for the side streets.
 */
function forecourts(ctx) {
  const { track, cb } = ctx;
  const fr = {}, fr2 = {};
  const col = C('#bdb9b0');
  const step = 2;
  for (let s = 0; s < track.length; s += step) {
    const i = track.indexAt(s);
    const j = track.indexAt((s + step) % track.length);
    track.frameAt(s, fr);
    track.frameAt((s + step) % track.length, fr2);
    for (const side of [-1, 1]) {
      if (track.mouth?.[i] & (side < 0 ? 1 : 2) || track.mouth?.[j] & (side < 0 ? 1 : 2)) continue;
      const d0 = track.warpD(i, side * CROSS.walkEnd), d1 = d0 + side * 8;
      const e0 = track.warpD(j, side * CROSS.walkEnd), e1 = e0 + side * 8;
      const Y = 0.04; // (over the paved ground below it)
      const p0 = [fr.x + fr.rx * d0, Y, fr.z + fr.rz * d0];
      const p1 = [fr.x + fr.rx * d1, Y, fr.z + fr.rz * d1];
      const p2 = [fr2.x + fr2.rx * e1, Y, fr2.z + fr2.rz * e1];
      const p3 = [fr2.x + fr2.rx * e0, Y, fr2.z + fr2.rz * e0];
      const uv = (p) => [p[0] / 2, p[2] / 2];
      // (wound to face up: counter-clockwise seen from above)
      const q = side > 0 ? [p0, p1, p2, p3] : [p0, p3, p2, p1];
      // (not over a side street: some lie at the forecourt's height, and the two flickered)
      if ([p0, p1, p2, p3].some((p) => onStreet(ctx, p[0], p[2])) || onStreet(ctx, (p0[0] + p2[0]) / 2, (p0[2] + p2[2]) / 2)) continue;
      // (the high-quality build's own concrete slabs: World._groundSurfaces)
      const B = cb.get(p0[0], p0[2], 'court');
      B.quad(q[0], q[1], q[2], q[3], [...uv(q[0]), ...uv(q[1]), ...uv(q[2]), ...uv(q[3])], col, [0, 1, 0]);
    }
  }
}

// ---------------------------------------------------------------- trees

/** The map's trees (Lembong's big ones above all), and a tree now and then where the footpath is wide. */
function plantTrees(ctx) {
  const { world, track, geo, rnd } = ctx;
  const req = world.treeRequests;
  const occ = world.occ;
  const near = {};
  const bb = track.layout.cityBounds;
  const planted = [];
  (geo.trees || []).forEach(([x0, z0]) => {
    let x = x0, z = z0;
    if (x < bb.minX || x > bb.maxX || z < bb.minZ || z > bb.maxZ) return;
    if (occ.get(x, z) >= 2 || world.buildMask.get(x, z) === 1) return;
    const nr = world.trackGrid.nearest(x, z, near);
    let tx = 1, tz = 0;
    if (nr && nr.dist < 40) {
      const i = nr.i;
      [tx, tz] = [track.tx[i], track.tz[i]];
      if (nr.dist < track.hwAt(i) + 1.2) return;
      const kerb = track.warpD(i, CROSS.HW + CROSS.CURB);
      if (Math.abs(nr.d) < kerb + 0.9) {
        const sgn = nr.d < 0 ? -1 : 1;
        const push = kerb + 0.9 - Math.abs(nr.d);
        x += -tz * sgn * push;
        z += tx * sgn * push;
      }
      // (none on Braga's footpaths: it has no trees, its fronts stand clear)
      if (streetAt(track, i) === 'braga') return;
    }
    let type = species(nr ? streetAt(track, nr.i) : 'lanes', rnd);
    let r;
    // (a rain tree at the kerb grows out over the road: its crown there, out of the buildings behind)
    if (type === 'trembesi' && nr && nr.dist < 40 && Math.abs(nr.d) < track.warpD(nr.i, CROSS.HW + CROSS.CURB) + 3.5) {
      type = 'trembesiLean';
      r = facingRoad(track, nr.i, nr.d < 0 ? -1 : 1);
    }
    req.push({ type, x, z, s: 0.95 + rnd() * 0.35, lawn: false, tx, tz, r });
    planted.push([x, z]);
  });
  // the avenues: where the map has none for 13 m, a rain tree at the kerb each side, leaning out
  // over the road (the dappled shade on the asphalt the references have); fewer along Asia-Afrika,
  // none on Braga, none in a side street's mouth or by the start's gantry
  const fr = {};
  const nearTree = (x, z, r) => planted.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < r * r);
  const mouthNear = (s, side) => [-7, 0, 7].some((o) => track.mouth?.[track.indexAt((s + o + track.length) % track.length)] & (side < 0 ? 1 : 2));
  for (let s = 0; s < track.length; s += 15) {
    if (s < 30 || s > track.length - 35) continue;
    const i = track.indexAt(s);
    const kind = streetAt(track, i);
    if (kind === 'braga' || (kind === 'asiaafrika' && rnd() < 0.5)) continue;
    for (const side of [-1, 1]) {
      // (the two sides staggered: half a spacing apart)
      const ss = side > 0 ? (s + 6.5) % track.length : s;
      const ii = track.indexAt(ss);
      if (mouthNear(ss, side) || rnd() < 0.18) continue;
      track.frameAt(ss, fr);
      // (at the kerb; where a barrier row stands there, back of it)
      let d = track.warpD(ii, side * (CROSS.HW + CROSS.CURB + 0.9));
      if (occ.get(fr.x + fr.rx * d, fr.z + fr.rz * d) >= 2) d = track.warpD(ii, side * (CROSS.HW + CROSS.CURB + 1.7));
      const x = fr.x + fr.rx * d, z = fr.z + fr.rz * d;
      if (nearTree(x, z, 8) || occ.get(x, z) >= 2 || world.buildMask.get(x, z) === 1) continue;
      req.push({ type: 'trembesiLean', x, z, s: 0.95 + rnd() * 0.3, lawn: false, tx: fr.tx, tz: fr.tz, r: facingRoad(track, ii, side) });
      planted.push([x, z]);
    }
  }
}

/** The way a kerbside tree on `side` of sample i faces for its local +x to point out over the road. */
function facingRoad(track, i, side) {
  const toward = side < 0 ? 1 : -1;
  const rx = -track.tz[i], rz = track.tx[i];
  return Math.atan2(-rz * toward, rx * toward);
}

/**
 * Bandung's street trees, by street (the city's own: trembesi, the rain
 * tree, and mahoni along Lembong and Veteran; ketapang, the tropical almond,
 * in the lanes; glodokan tiang, the column-shaped Polyalthia, and royal
 * palms by the offices of Asia-Afrika). Kinds as vegetation.js draws them.
 */
function species(kind, rnd) {
  const r = rnd();
  // (the rain trees drawn for realism, with leaf cards: vegetation.js trembesi)
  // (no blob-canopied kinds beside them: the city is drawn one way)
  if (kind === 'asiaafrika') return r < 0.45 ? 'palm' : 'trembesi';
  return 'trembesi';
}



// ---------------------------------------------------------------- the street's clutter (realism)

/**
 * AC units, cables and potted palms, as front() noted them: each kind one
 * draw (instanced, or one line set), whatever the city's size.
 */
function dressing(ctx) {
  const { world, acs, cables } = ctx;
  const out = [];
  const M4 = new THREE.Matrix4(), Qn = new THREE.Quaternion(), Vp = new THREE.Vector3(), Vs = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);
  const air = world.hq?.props?.aircon;
  if (acs.length && air) {
    // (the high-quality build: the real unit, plain or rusted, its back on the wall where the box's was)
    const lists = [[], []];
    acs.forEach(([x, y, z, ry], k) => lists[(k * 7919) % 10 < 3 ? 1 : 0].push([x - Math.sin(ry) * 0.15, y - 0.28, z - Math.cos(ry) * 0.15, ry]));
    lists.forEach((l, v) => {
      // (no shadows: a unit's on a wall is a smudge, and there are hundreds)
      const im = propInstances(air[v], l, 'acUnits', false, 120);
      if (im) out.push(im);
    });
  } else if (acs.length) {
    // (the case's front, +z, shows the fan; every other face the plain case in the texture's corner)
    const g = new THREE.BoxGeometry(0.82, 0.56, 0.3);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) {
      const face = Math.floor(k / 4);
      if (face !== 4) uv.setXY(k, 0.95, 0.96);
    }
    const mat = paintWorld(new THREE.MeshToonMaterial({ map: acUnitTexture(), gradientMap: RAMP_SOFT }), { paint: 0.3, grime: 0.6 });
    const im = new THREE.InstancedMesh(g, mat, acs.length);
    acs.forEach(([x, y, z, ry], k) => im.setMatrixAt(k, M4.compose(Vp.set(x, y, z), Qn.setFromAxisAngle(Y, ry), Vs)));
    im.castShadow = !world.lite;
    im.receiveShadow = true;
    im.name = 'acUnits';
    out.push(im);
  }
  if (cables.length) {
    // each a catenary-ish sag between its two ends, in eight pieces
    const pos = [];
    for (const [x0, y0, z0, x1, y1, z1, sag] of cables) {
      let px = x0, py = y0, pz = z0;
      for (let k = 1; k <= 8; k++) {
        const t = k / 8;
        const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
        const y = y0 + (y1 - y0) * t - sag * 4 * t * (1 - t);
        pos.push(px, py, pz, x, y, z);
        px = x; py = y; pz = z;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x18181a }));
    lines.name = 'cables';
    out.push(lines);
  }
  return out;
}

/**
 * The high-quality build's street things (the second pack, 2026-12-04), each where such a thing
 * stands in Bandung: benches along Asia-Afrika's promenade (between its stone spheres) and on
 * Braga's left footpath, each with a bin; bins, utility cabinets and oil drums at the back of the
 * footpaths of the other streets; and the electricity poles of the streets that still have them
 * (not Braga or Asia-Afrika: theirs went underground), their wires slung pole to pole. Each one
 * solid and its footprint kept (the people and the lamps, built after, keep off it); none in a
 * side street's mouth or under a tree.
 */
const POLE_SCALE = 1.45; // (the model's 6 m pole to a Bandung street's 8.7 m)
function streetThings(ctx) {
  const { world, track, rnd } = ctx;
  const P = world.hq?.props;
  if (!P) return;
  const T = (ctx.things = { bench: [], trash: [[], []], utility: [], barrel: [], poles: [[], []] });
  const occ = world.occ, fr = {};
  const m = track.layout.marks;
  const sAt = (mark) => track.cpS[m[mark]];
  const L = track.length;
  const WALK = CROSS.walkEnd - CROSS.HW - CROSS.CURB;
  const trees = world.treeRequests || [];
  const nearTree = (x, z, r) => trees.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < r * r);
  // (a pole: clear of a kerb tree's trunk (its crown leans out over the road, away from the pole at
  // the back of the footpath), well clear of a big tree's round crown, which would refuse it)
  const poleClear = (x, z) => trees.every((t) => (t.x - x) ** 2 + (t.z - z) ** 2 >= (t.type === 'trembesiLean' ? 3.2 : 9) ** 2);
  const mouthNear = (s, side, span) => [-span, 0, span].some((o) => track.mouth?.[track.indexAt((((s + o) % L) + L) % L)] & (side < 0 ? 1 : 2));
  const free = (x, z, r) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => occ.get(x + a, z + b) < 2 && world.buildMask?.get(x + a, z + b) !== 1);
  // (a place on a footpath: s along the lap, its side, off metres out from the kerb; face: the way
  // a thing's +z looks when it faces the road; along: the road's heading there)
  const spot = (s, side, off) => {
    s = ((s % L) + L) % L;
    const i = track.indexAt(s);
    track.frameAt(s, fr);
    const d = track.warpD(i, side * (CROSS.HW + CROSS.CURB + off));
    return { s, i, x: fr.x + fr.rx * d, z: fr.z + fr.rz * d, y: track.y[i] + 0.22, face: Math.atan2(-side * fr.rx, -side * fr.rz), along: fr.heading, rx: fr.rx, rz: fr.rz, kind: streetAt(track, i) };
  };
  // (its footprint, across and along the road, kept: solid, and the people keep off it; 2 in the
  // grid, not 3: the trees read a 3 as a building's wall and would not spread a crown over it)
  const keep = (p, across, along, h, mat, round = false) => {
    occ.markRect(p.x, p.z, across + 0.4, along + 0.4, p.along, 2);
    world.solids?.offer(p.x, p.z, across / 2, along / 2, p.along, p.y, p.y + h, round, mat);
  };
  const ok = (p, r, side, mouth = 5, tree = 2.2) => free(p.x, p.z, r) && !mouthNear(p.s, side, mouth) && !nearTree(p.x, p.z, tree);
  const bin = (p) => {
    T.trash[rnd() < 0.35 ? 1 : 0].push([p.x, p.y, p.z, p.face + (rnd() - 0.5) * 0.8]);
    keep(p, 0.62, 0.62, 0.92, 'metal');
  };
  // benches: Asia-Afrika's promenade, between the stone spheres (every fourth gap), both sides,
  // facing the road; Braga's left footpath, by the fronts
  const benchAt = (p, side) => {
    T.bench.push([p.x, p.y, p.z, p.face]);
    keep(p, 0.75, 2.1, 0.9, 'wood');
    const q = spot(p.s + 1.75, side, p.off);
    if (ok(q, 0.35, side)) bin(q);
  };
  const sA = sAt('preanger') - 40, sB = sAt('alunAlun');
  for (let s = sA + 3.5, k = 0; s < sB; s += 7, k++) {
    if (k % 4 !== 1) continue;
    for (const side of [-1, 1]) {
      const p = spot(s, side, 2.4);
      p.off = 2.4;
      if (ok(p, 1.1, side)) benchAt(p, side);
    }
  }
  const s0 = sAt('start'), s1 = sAt('bragaN');
  for (let s = s0 + 20; s < s0 + ((s1 - s0 + L) % L) - 10; s += 42) {
    const p = spot(s, -1, WALK - 0.75);
    p.off = WALK - 0.75;
    if (ok(p, 1.1, -1)) benchAt(p, -1);
  }
  // the other streets' footpaths: a bin, a cabinet or a few drums at the back of it now and then
  const SIDE_ST = new Set(['lembong', 'veteran', 'embong', 'lanes']);
  for (let s = 12; s < L; s += 15) {
    for (const side of [-1, 1]) {
      const r = rnd();
      if (r > 0.5) continue;
      const p = spot(s + side * 4, side, WALK - 0.45);
      if (!SIDE_ST.has(p.kind) && !(p.kind === 'asiaafrika' && r < 0.12)) continue;
      if (r < 0.16) {
        // a utility cabinet, its back to the fronts
        const q = spot(p.s, side, WALK - 0.3);
        if (!ok(q, 0.6, side)) continue;
        T.utility.push([q.x, q.y, q.z, q.face]);
        keep(q, 0.45, 0.95, 1.12, 'metal');
      } else if (r < 0.3 && p.kind !== 'asiaafrika') {
        // oil drums by a shophouse, one to three
        const n = 1 + Math.floor(rnd() * 3);
        for (let k = 0; k < n; k++) {
          const q = spot(p.s + k * 0.62, side, WALK - 0.4 - (k === 2 ? 0.55 : 0));
          if (!ok(q, 0.32, side)) break;
          T.barrel.push([q.x, q.y, q.z, rnd() * Math.PI * 2]);
          keep(q, 0.58, 0.58, 0.88, 'metal', true);
        }
      } else if (ok(p, 0.35, side)) bin(p);
      else {
        // (the back of the footpath taken: a metre in from it, clear of the lamps along the kerb)
        const q = spot(p.s, side, WALK - 1.3);
        if (ok(q, 0.35, side)) bin(q);
      }
    }
  }
  // the electricity poles, every 34 m along one side, at the back of the footpath, their arms
  // across the street; wires along from each to the next
  const RUNS = { veteran: 1, embong: 1, lanes: -1, lembong: -1 };
  let last = null;
  for (let s = 8; s < L; s += 34) {
    const kind = streetAt(track, track.indexAt(s));
    const side = RUNS[kind];
    if (!side) {
      last = null;
      continue;
    }
    // (a metre in from the back of the footpath: the fronts' own things stand along its edge)
    let p = spot(s, side, WALK - 1.1);
    if (!ok(p, 0.3, side, 8, 0) || !poleClear(p.x, p.z)) p = spot(s + 6, side, WALK - 1.1);
    if (!ok(p, 0.3, side, 8, 0) || !poleClear(p.x, p.z)) continue;
    const v = rnd() < 0.5 ? 0 : 1;
    const ry = Math.atan2(-p.rz, p.rx);
    T.poles[v].push([p.x, p.y, p.z, ry, POLE_SCALE]);
    occ.markRect(p.x, p.z, 0.8, 0.8, p.along, 2);
    world.solids?.offer(p.x, p.z, 0.13, 0.13, 0, p.y, p.y + 8.8, true, 'metal');
    world.solids?.pole(p.x, p.z, 0.3);
    const arm = P.poles[v].arm;
    const top = p.y + arm.y * POLE_SCALE;
    const ends = [-arm.x * 0.9, 0, arm.x * 0.9].map((u, k) => [p.x + p.rx * u * POLE_SCALE, top + (k === 1 ? 0.25 : 0.02), p.z + p.rz * u * POLE_SCALE]);
    if (last && last.kind === kind && Math.hypot(p.x - last.x, p.z - last.z) < 50) {
      ends.forEach(([x, y, z], k) => {
        const [x0, y0, z0] = last.ends[k];
        ctx.cables.push([x0, y0, z0, x, y, z, 0.5 + rnd() * 0.35]);
      });
    }
    last = { x: p.x, z: p.z, kind, ends };
  }
}

/**
 * The palms in pots, each stood on what is really under it (a footpath, a forecourt,
 * the paved ground: their heights differ), found by a ray straight down through the
 * city built so far.
 */
function pottedPalms(ctx) {
  const { world, pots, group } = ctx;
  if (!pots.length) return null;
  const grounds = [];
  // (the city's meshes not yet in the scene: their placement, the ground's turn to lie flat, made current)
  world.content?.updateMatrixWorld(true);
  group.updateMatrixWorld(true);
  for (const root of [world.content, group]) {
    root?.traverse((o) => {
      if (o.isMesh && !o.isInstancedMesh && o.geometry?.attributes?.position) grounds.push(o);
    });
  }
  const ray = new THREE.Raycaster();
  ray.far = 4;
  const down = new THREE.Vector3(0, -1, 0), up = new THREE.Vector3();
  // (the high-quality build: the real potted plant, a little bigger than the drawn palm is)
  const real = world.hq?.props?.plant;
  const g = real ? null : pottedPalmGeometry();
  const im = real ? null : new THREE.InstancedMesh(g, world.mats.plain, pots.length);
  const plants = [];
  // (and the dark ring where a pot's weight meets the paving: the sun's shadow map starts a few
  // centimetres off any object's foot, which on its own leaves a pot looking stood on air)
  const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const blobs = new THREE.InstancedMesh(blobGeo, world.mats.shadowBlob, pots.length);
  const M4 = new THREE.Matrix4(), Qn = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  pots.forEach(([x, z, r, s], k) => {
    // (from under the awnings, 2 m up: the first thing below is the ground)
    ray.set(new THREE.Vector3(x, 2, z), down);
    // (a face that looks up in the world: the paved ground is built upright and turned to lie flat)
    const hit = ray.intersectObjects(grounds, false).find((h) => h.face && up.copy(h.face.normal).transformDirection(h.object.matrixWorld).y > 0.7);
    const y = hit ? hit.point.y : 0.22;
    if (real) plants.push([x, y, z, r, s * 1.3]);
    else im.setMatrixAt(k, M4.compose(new THREE.Vector3(x, y, z), Qn.setFromAxisAngle(Y, r), new THREE.Vector3(s, s, s)));
    blobs.setMatrixAt(k, M4.compose(new THREE.Vector3(x, y + 0.008, z), Qn.identity(), new THREE.Vector3(0.95 * s, 1, 0.95 * s)));
  });
  // (their shadow the blob under each: hundreds of leafy shadows cost more than they show)
  const pm = real ? propInstances(real, plants, 'pottedPlants', false, 120) : im;
  if (!real) {
    im.castShadow = !world.lite;
    im.receiveShadow = true;
    im.name = 'pottedPalms';
  }
  blobs.name = 'potShadows';
  blobs.renderOrder = 1;
  const both = new THREE.Group();
  both.add(pm, blobs);
  return both;
}

/** The high-quality build's barrier and shutter models, as noted where they stand: one draw each kind. */
function modelInstances(ctx) {
  const { world, barriers, shutters } = ctx;
  const lib = world.hq;
  if (!lib) return [];
  const out = [];
  const M4 = new THREE.Matrix4(), Qn = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), S = new THREE.Vector3();
  const bars = barrierInstances(lib, barriers);
  if (bars) out.push(bars);
  const P = lib.props, T = ctx.things;
  const add = (m) => m && out.push(m);
  add(propInstances(P.barrier2, ctx.barriers2, 'tallBarriers', true, 220));
  if (T) {
    add(propInstances(P.bench, T.bench, 'benches'));
    T.trash.forEach((l, v) => add(propInstances(P.trash[v], l, 'bins')));
    add(propInstances(P.utility, T.utility, 'cabinets'));
    add(propInstances(P.barrel, T.barrel, 'drums'));
    T.poles.forEach((l, v) => add(propInstances(P.poles[v], l, 'poles', true, 300)));
  }
  lib.shutters.forEach((sh, variant) => {
    const list = shutters.filter((t) => t[0] === variant);
    if (!list.length) return;
    const im = new THREE.InstancedMesh(sh.geo, modelMaterial(sh), list.length);
    list.forEach(([, x, y, z, ry, w, h], k) => im.setMatrixAt(k, M4.compose(V.set(x, y, z), Qn.setFromAxisAngle(Y, ry), S.set(w / sh.size.x, h / sh.size.y, 1))));
    im.castShadow = false;
    im.receiveShadow = true;
    im.name = 'rollerShutters';
    out.push(im);
  });
  return out;
}

let GRATE_MAT = null;
function grateMaterial() {
  GRATE_MAT ||= paintWorld(new THREE.MeshToonMaterial({ map: grateTexture(), gradientMap: RAMP_SOFT, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), { paint: 0.2, grime: 0, road: true });
  return GRATE_MAT;
}

/** Drain grates in the gutters of the asphalt streets, every 14 m, each side (not on Braga's setts). */
function drains(ctx) {
  const { track, cb } = ctx;
  const fr = {};
  for (let s = 7; s < track.length; s += 14) {
    const i = track.indexAt(s);
    if (streetAt(track, i) === 'braga') continue;
    track.frameAt(s, fr);
    for (const side of [-1, 1]) {
      if (track.mouth?.[i] & (side < 0 ? 1 : 2)) continue;
      const d = side * (track.hwAt(i) - 0.32);
      const cx = fr.x + fr.rx * d, cz = fr.z + fr.rz * d, y = track.y[i] + 0.012;
      // (0.45 m across, 0.9 m along the kerb)
      const ax = fr.rx * 0.225, az = fr.rz * 0.225, bx = fr.tx * 0.45, bz = fr.tz * 0.45;
      const p = (u, v) => [cx + ax * u + bx * v, y, cz + az * u + bz * v];
      const q = side > 0 ? [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)] : [p(-1, -1), p(-1, 1), p(1, 1), p(1, -1)];
      const uvs = side > 0 ? [0, 0, 1, 0, 1, 1, 0, 1] : [0, 0, 0, 1, 1, 1, 1, 0];
      cb.get(cx, cz, 'grate').quad(q[0], q[1], q[2], q[3], uvs, new THREE.Color(1, 1, 1), [0, 1, 0]);
    }
  }
}


// ---------------------------------------------------------------- barrier rows, lane lines, shutters

/**
 * Rows of Jersey barriers along stretches of the kerb (the race's street circuit, as the
 * references have them): on the footpath right at the kerb, orange and white turn about,
 * a little out of true, a gap now and then; solid, and kept clear of by the trees, the
 * people and the lamps built after them.
 */
function barrierRows(ctx) {
  const { world, track, cb, rnd } = ctx;
  const ROWS = [[310, 540, -1], [880, 1090, 1], [1430, 1640, -1], [2190, 2310, 1]];
  const ORANGE = C('#e8641e'), WHITE = C('#ece8de'), SCUFF = C('#3a3631');
  const geo = jerseyGeometry();
  const fr = {};
  const Y = new THREE.Vector3(0, 1, 0);
  const mouthNear = (s, side) => [-3, 0, 3].some((o) => track.mouth?.[track.indexAt((s + o + track.length) % track.length)] & (side < 0 ? 1 : 2));
  const model = !!world.hq; // (the high-quality build: the real concrete barrier, 1.54 m long)
  world.solids?.material(model ? 'concrete' : 'plastic');
  ROWS.forEach(([s0, s1, side], row) => {
    // (the high-quality build: every other row the taller barrier, 1.11 m against 0.83)
    const tall = model && row % 2 === 1;
    let k = 0;
    for (let s = s0; s < s1; s += model ? 1.6 : 1.98) {
      if (mouthNear(s, side)) continue;
      k++;
      if (k % 9 === 0) continue; // (a gap to step through)
      const i = track.indexAt(s);
      track.frameAt(s, fr);
      const d = track.warpD(i, side * (CROSS.HW + CROSS.CURB + 0.38));
      const x = fr.x + fr.rx * d, z = fr.z + fr.rz * d, y = track.y[i] + 0.22;
      const ry = fr.heading + (rnd() - 0.5) * 0.06;
      if (model) {
        // (the model's length is along its x: turned a quarter to lie along the kerb; its collider by hand)
        (tall ? ctx.barriers2 : ctx.barriers).push([x, y, z, ry + Math.PI / 2]);
        world.solids?.offer(x, z, 0.32, 0.77, ry, y, y + (tall ? 1.11 : 0.83), false, 'concrete');
      } else {
        const col = k % 2 ? WHITE : ORANGE;
        cb.get(x, z, 'plain').addGeometry(geo, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(Y, ry), new THREE.Vector3(1, 1, 1)), col.clone().multiplyScalar(0.9 + rnd() * 0.12));
        cb.get(x, z, 'plain').box(x, y + 0.05, z, 0.62, 0.1, 1.86, ry, SCUFF);
      }
      // (its footprint kept clear: a tree's trunk goes back of the row, see plantTrees)
      world.occ.markRect(x, z, 1.2, 2.1, ry, 2);
      world.clear?.markRect(x, z, 0.9, 2.1, ry, y, y + 1);
    }
  });
  world.solids?.material('concrete');
}

let LINE_TEX = null;
/** Road paint, worn: a solid line (u 0..0.5) and a dash, 3 m on, 5 off (u 0.5..1), along 8 m of v. */
function lineTexture() {
  if (LINE_TEX) return LINE_TEX;
  const W = 64, H = 512;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const rnd = mulberry32(1955);
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#ffffff';
  g.fillRect(2, 0, 28, H);
  g.fillRect(34, 0, 28, H * 3 / 8);
  // wear: the paint worn through in flecks and scuffs where the tyres cross it
  for (let k = 0; k < 900; k++) {
    const x = rnd() * W, y = rnd() * H, r = 0.8 + rnd() * 2.6;
    g.clearRect(x, y, r, r * (1 + rnd() * 2));
  }
  LINE_TEX = canvasTexture(c, { repeat: true, aniso: 8 });
  return LINE_TEX;
}

/**
 * The lane and edge lines on the asphalt streets (none on Braga's setts): a solid line
 * 35 cm in from each kerb (broken across a side street's mouth), dashed lines between
 * the lanes, as many lanes as each street has. One mesh, laid just on the road.
 */
function laneLines(ctx) {
  const { track } = ctx;
  const LANES = { lembong: 3, veteran: 3, embong: 1, asiaafrika: 4, lanes: 1 };
  const W = 0.12;
  const fr = {};
  const pos = [], uv = [], idx = [];
  const last = new Map(); // a line's last cross-section: [left, right, v]
  for (let s = 0; s <= track.length; s += 1) {
    const ss = s % track.length;
    const i = track.indexAt(ss);
    const n = LANES[streetAt(track, i)];
    const lines = [];
    if (n) {
      const hw = track.hwAt(i);
      for (const side of [-1, 1]) if (!(track.mouth?.[i] & (side < 0 ? 1 : 2))) lines.push(['e' + side, side * (hw - 0.35), 0]);
      for (let k = 1; k < n; k++) lines.push(['l' + k + ':' + n, -hw + (k * 2 * hw) / n, 0.5]);
    }
    track.frameAt(ss, fr);
    const y = track.y[i] + 0.014;
    const now = new Map();
    for (const [key, d, u0] of lines) {
      const L = [fr.x + fr.rx * (d - W / 2), y, fr.z + fr.rz * (d - W / 2)];
      const R = [fr.x + fr.rx * (d + W / 2), y, fr.z + fr.rz * (d + W / 2)];
      const v = s / 8;
      const prev = last.get(key);
      if (prev) {
        const b = pos.length / 3;
        pos.push(...prev[0], ...prev[1], ...L, ...R);
        uv.push(u0, prev[2], u0 + 0.5, prev[2], u0, v, u0 + 0.5, v);
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
      now.set(key, [L, R, v]);
    }
    last.clear();
    for (const [k, v] of now) last.set(k, v);
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) {
    const ix = g.index.array;
    for (let k = 0; k < ix.length; k += 3) [ix[k + 1], ix[k + 2]] = [ix[k + 2], ix[k + 1]];
    g.computeVertexNormals();
  }
  const mat = paintWorld(new THREE.MeshToonMaterial({ color: '#e6e2d6', map: lineTexture(), alphaTest: 0.5, gradientMap: RAMP_SOFT, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), { paint: 0.2, grime: 0, road: true });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'laneLines';
  mesh.receiveShadow = true;
  return mesh;
}

let SHUTTER_MAT = null;
/** The shophouses' rolled steel shutters: textures.js shutterTexture / shutterNormal. */
function shutterMaterial() {
  SHUTTER_MAT ||= paintWorld(new THREE.MeshToonMaterial({ map: shutterTexture(), normalMap: shutterNormal(), normalScale: new THREE.Vector2(1, 1), vertexColors: true, gradientMap: RAMP_SOFT }), { paint: 0.25, grime: 0.7 });
  return SHUTTER_MAT;
}

// ---------------------------------------------------------------- another city, built this way

/**
 * Another city's streets built the way Bandung's are (world/parkStreet.js: Park Street,
 * Kolkata): every building on the map near the lap on its real outline, the fronts the road
 * sees in full relief in the dress its street wears (style: as BANDUNG_STYLE), the lots
 * between filled, the AC units, cables and pots on the fronts. own(ctx): the city's own,
 * built into the same chunks first (returns the outlines it took, a Set, or nothing).
 * Returns the group.
 */
export function buildFronts(world, style, seed, own = null) {
  const { track } = world;
  const geo = track.geo;
  if (!geo) return null;
  const cb = new ChunkedBuilder(320);
  const rnd = mulberry32(seed);
  world.trackGrid ||= new TrackGrid(track);
  const group = new THREE.Group();
  group.name = style.name;
  {
    const o = world.occ;
    world.buildMask = new Occupancy(o.minX, o.minZ, o.minX + o.w * o.cell, o.minZ + o.h * o.cell, 1);
  }
  world.treeRequests ||= [];
  const ctx = { world, track, geo, cb, rnd, group, lite: world.lite, atlas: world.atlas, near: {}, acs: [], cables: [], pots: [], shutters: [], barriers: [], barriers2: [], things: null, style };
  const taken = own?.(ctx) || new Set();
  streetBuildings(ctx, taken);
  infill(ctx);
  for (const m of dressing(ctx)) group.add(m);
  cb.build(
    group,
    {
      plain: world.mats.hqPlain || world.mats.plain,
      stucco: world.mats.stucco,
      concrete: world.mats.concrete,
      glass: world.mats.glass,
      deco: world.mats.deco,
      colonial: world.mats.colonial,
      brick: world.mats.brick,
      shop: world.mats.shop,
      paver: world.mats.paver,
      grass: world.mats.grass,
      lamp: world.mats.lamp || world.mats.emissiveVC,
      signBoard: world.signMats.board,
      signToon: world.signMats.toon,
      signCut: world.signMats.cut,
      shutter: shutterMaterial(),
    },
    new Set(['plain', 'stucco', 'concrete', 'glass', 'deco', 'colonial', 'brick', 'shop', 'shutter'])
  );
  const pots = pottedPalms(ctx);
  if (pots) group.add(pots);
  for (const m of modelInstances(ctx)) group.add(m);
  return group;
}

/** What a city's own style.build gets to build with (Kolkata's, world/kolkataFronts.js). */
const KIT = { edgesOf, facesRoad, facesStreet, plainWall, wallQuad, roof, fascia, fitBoard, awning };
