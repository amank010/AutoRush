import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { FACADE_TILE, mulberry32 } from './textures.js';
import { CROSS } from '../track/roadMesh.js';
import { addSignQuad, CP_SHOPS } from './signs.js';
import { clipped } from './gurugramMats.js';
import { TrackGrid } from './streets.js';

/**
 * Connaught Place at its real size (layout.delhi.cpReal: the track cpc),
 * built from the real map (OpenStreetMap) and checked against a 2022 drive
 * round it:
 *
 *  - the white colonnaded blocks in their two rings, cut by the seven radial
 *    roads (none in Palika Bazar's park), each a closed building traced from
 *    the real roads round it, set back from them as far as the map has the
 *    real ones: at the footpath on the Outer Circle (10-17 m from its centre
 *    line), 16 m from a radial road's, 37 m back from the Inner Circle's,
 *    behind the wide parking apron that runs round it;
 *  - that apron: asphalt with its bays painted, a planted island with a hedge
 *    and an iron railing along the road, trees, and Rajiv Chowk's metro
 *    gates where the map has them;
 *  - Central Park as a park, not a wood: trees round its edge, palms, open
 *    lawns, paths, the amphitheatre and the flag where they really are;
 *  - every other building from its real outline, as tall as the map (or
 *    the building's own record) says; where the map has none along the
 *    Outer Circle's outer side, big trees and a low wall, as in the drive.
 *
 * Everything put down is marked in the occupancy grid (and is solid where an
 * auto can reach): the city fill and the trees keep out.
 */
export function buildCPReal(world) {
  const { track } = world;
  const geo = track.geo;
  if (!geo) return null;
  // (big chunks: CP's rings are only ~700 m across, and every chunk is a
  // draw call per material, twice with its shadow)
  const cb = new ChunkedBuilder(400);
  const rnd = mulberry32(1933); // (the year CP was finished)
  world.trackGrid ||= new TrackGrid(track);
  // (nothing may stand on the race road or its footpath: a column there would be a post in the road)
  const keepOff = track.halfWidth + CROSS.CURB + CROSS.WALK - 0.6;
  const near = {};
  const onRoad = (x, z, r = 0) => {
    const n = world.trackGrid.nearest(x, z, near);
    return !!n && n.dist < keepOff + r;
  };
  // the petrol pumps' forecourts and the metro gates' enclosures: their spots
  // are kept before anything else is built (delhi.js builds the pumps)
  const holes = (world.cpPumps = pumpSites(track, geo));
  const rings = cpRings(track, geo);
  const ctx = { world, track, geo, cb, rnd, atlas: world.atlas, shopIdx: Math.floor(rnd() * CP_SHOPS.length), holes, onRoad, lite: world.lite, gates: [] };
  if (rings) {
    ctx.gates = gateSites(ctx, rings);
    for (const band of ['inner', 'outer']) for (const sector of rings.sectors) cpBlock(ctx, rings, band, sector);
    for (const sector of rings.sectors) innerApron(ctx, rings, sector);
    for (const g of ctx.gates) rcGate(ctx, g);
  }
  realBuildings(ctx, rings);
  outerVerge(ctx);
  centralPark(ctx);
  const group = new THREE.Group();
  group.name = 'cpReal';
  cb.build(
    group,
    {
      plain: world.mats.plain,
      hedge: clipped(world),
      stucco: world.mats.stucco,
      fine: world.mats.stucco,
      colonial: world.mats.colonial,
      concrete: world.mats.concrete,
      shop: world.mats.shop,
      glass: world.mats.glass,
      heroGlass: world.mats.heroGlass,
      sandstone: world.mats.sandstone,
      apron: world.mats.roadOld,
      paver: world.mats.paver,
      emissive: world.mats.emissiveVC,
      signBoard: world.signMats.board,
    },
    // (on a phone the facades' small parts cast no shadows of their own)
    new Set(['plain', 'stucco', 'colonial', 'concrete', 'shop', 'glass', 'heroGlass', 'sandstone', ...(world.lite ? [] : ['fine'])])
  );
  return group;
}

// ------------------------------------------------------------------ colours

const C = (h) => new THREE.Color(h);
const LIME = C('#f6f4ee'); // CP's whitewash
const IVORY = C('#f3eee2');
const CREAM = C('#efe5d0');
const PALE = C('#eceae6'); // a cooler white (some blocks are painted grey-white)
const LIME_SHADE = C('#e6e1d4'); // the same in the arcade's shade
const SOFFIT = C('#d9d3c6');
const STONE_FLOOR = C('#cfc4b0'); // the arcade's floor
const WINDOW = C('#46545b');
const SHUTTER_GREEN = C('#5f7a5a'); // the old green louvres
const SHUTTER_WHITE = C('#e8e6df');
const DARK = C('#2b2a2e');
const ROOF = C('#c2baa9'); // weathered lime concrete, years of monsoons
const TANK = C('#26282b'); // the black plastic water tanks on every roof
const IRON = C('#23282a'); // the black iron railings
const HEDGE = C('#ffffff');
const HEDGE_LIGHT = C('#e4ecd2');
const KERB = C('#bdb8ad');
const GRANITE = C('#a9a39a');
const PAINT = C('#f1f0ea'); // road paint

// ---------------------------------------------------------------- the rings

const BINS = 1440; // a quarter of a degree
const TAU = Math.PI * 2;
/** Compass bearing of (x, z) from CP's centre (the geo frame's origin): 0 north (-z), clockwise. */
const bearingOf = (x, z) => {
  const a = Math.atan2(x, -z);
  return a < 0 ? a + TAU : a;
};
const dirOf = (a) => [Math.sin(a), -Math.cos(a)];
const binOf = (a) => ((Math.round((a / TAU) * BINS) % BINS) + BINS) % BINS;
const DEG = Math.PI / 180;
const PALIKA = 212 * DEG; // the sector Palika Bazar's park fills (between Radial Roads 1 and 2)

/**
 * Every road of one name as radius against bearing round CP's centre (the
 * map's pieces of the Outer Circle, say): a ray out at each quarter degree,
 * where it meets the road. NaN where it doesn't (the Middle Circle stops at
 * Palika's park).
 */
function polarOf(geo, name) {
  const R = new Float32Array(BINS).fill(NaN);
  let any = false;
  for (const road of geo.roads) {
    if (road.name !== name) continue;
    any = true;
    const P = road.pts;
    for (let k = 0; k + 3 < P.length; k += 2) {
      const ax = P[k];
      const az = P[k + 1];
      const bx = P[k + 2];
      const bz = P[k + 3];
      const a0 = bearingOf(ax, az);
      let da = bearingOf(bx, bz) - a0;
      if (da > Math.PI) da -= TAU;
      if (da < -Math.PI) da += TAU;
      const n = Math.ceil((Math.abs(da) / TAU) * BINS) + 1;
      for (let t = 0; t <= n; t++) {
        const a = a0 + (da * t) / n;
        const [ux, uz] = dirOf(a);
        // the ray (ux, uz) * r against the segment a + (b - a) * s
        const ex = bx - ax;
        const ez = bz - az;
        const den = ux * ez - uz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const r = (ax * ez - az * ex) / den;
        const s = Math.abs(ex) > Math.abs(ez) ? (r * ux - ax) / ex : (r * uz - az) / ez;
        if (s < -1e-3 || s > 1 + 1e-3 || r <= 0) continue;
        const b = binOf(a < 0 ? a + TAU : a % TAU);
        // (where two pieces overlap, keep the nearer: a slip road beyond it isn't the circle)
        if (!(R[b] <= r)) R[b] = r;
      }
    }
  }
  return any ? R : null;
}

/** Bridge a polar table's NaN runs, linearly from the radius either side (all the way round). */
function fillGaps(R) {
  const n = R.length;
  let first = -1;
  for (let b = 0; b < n; b++) if (Number.isFinite(R[b])) {
    first = b;
    break;
  }
  if (first < 0) return;
  for (let k = 0; k < n; k++) {
    const b = (first + k) % n;
    if (Number.isFinite(R[b])) continue;
    let e = b;
    let len = 0;
    while (!Number.isFinite(R[e % n]) && len < n) {
      e++;
      len++;
    }
    const r0 = R[(b - 1 + n) % n];
    const r1 = R[e % n];
    for (let j = 0; j < len; j++) R[(b + j) % n] = r0 + ((r1 - r0) * (j + 1)) / (len + 1);
    k += len - 1;
  }
}

/** Radius of a polar table at bearing a (NaN where the road isn't). */
const radiusAt = (R, a) => R[binOf(a)];

/**
 * The rings round Central Park, the radial roads that cut them, and the
 * sectors between those (one block to a sector in each ring).
 */
export function cpRings(track, geo) {
  const outer = polarOf(geo, 'Outer Circle');
  const middle = polarOf(geo, 'Middle Circle');
  const inner = polarOf(geo, 'Inner Circle');
  if (!outer || !middle || !inner) return null;
  const radials = [];
  for (let n = 1; n <= 7; n++) {
    const pts = geo.roads.filter((r) => r.name === `Radial Road ${n}`).flatMap((r) => [...r.pts]);
    if (pts.length < 4) continue;
    // its bearing where it crosses the Middle Circle (they all point at the centre)
    let x = 0;
    let z = 0;
    for (let k = 0; k < pts.length; k += 2) {
      x += pts[k];
      z += pts[k + 1];
    }
    // its real line, as (radius, bearing) every metre or so (a radial road isn't quite a ray from the centre)
    const samples = [];
    for (const road of geo.roads.filter((rr) => rr.name === `Radial Road ${n}`)) {
      const P = road.pts;
      for (let k = 0; k + 3 < P.length; k += 2) {
        const L = Math.hypot(P[k + 2] - P[k], P[k + 3] - P[k + 1]);
        const m = Math.max(1, Math.ceil(L));
        for (let t = 0; t <= m; t++) {
          const px = P[k] + ((P[k + 2] - P[k]) * t) / m;
          const pz = P[k + 1] + ((P[k + 3] - P[k + 1]) * t) / m;
          samples.push([Math.hypot(px, pz), bearingOf(px, pz)]);
        }
      }
    }
    samples.sort((p, q) => p[0] - q[0]);
    radials.push({ n, a: bearingOf(x / (pts.length / 2), z / (pts.length / 2)), name: `Radial Road ${n}`, samples });
  }
  radials.sort((a, b) => a.a - b.a);
  const sectors = [];
  for (let k = 0; k < radials.length; k++) {
    const A = radials[k];
    const B = radials[(k + 1) % radials.length];
    let span = B.a - A.a;
    if (span <= 0) span += TAU;
    const mid = A.a + span / 2;
    let off = PALIKA - A.a;
    if (off < 0) off += TAU;
    if (off < span) continue; // Palika Bazar's park
    sectors.push({ a0: A.a, a1: A.a + span, mid, from: A, to: B });
  }
  // a ring where the map has a gap in it (the Middle Circle stops at
  // Palika's park; a ray can slip between two pieces): bridged from either side
  for (const R of [outer, middle, inner]) fillGaps(R);
  const hw = {
    // (half the street, and the footpath, to the column line)
    circle: track.halfWidth + CROSS.CURB + CROSS.WALK,
    radial: 19 / 2 + CROSS.CURB + CROSS.WALK,
    middle: (track.layout.streetWidths?.['Middle Circle'] ?? 8.5) / 2 + 1.8,
  };
  return { outer, middle, inner, radials, sectors, hw };
}

// ---------------------------------------------------------------- the blocks

const ARCADE = 3.2; // m deep: the colonnade walk under the upper floors
const GROUND = 5.6; // m: the colonnade's height to the upper floors
const FLOOR = 4.4; // m: an upper storey
const BAY = 3.6; // m between columns
const MID_HALF = 8.5 / 2 + 1.8; // m: the Middle Circle's half width and its footpath (to a block's back wall)
const INNER_COL = 37.5; // m from the Inner Circle's centre line to its blocks' column line (OSM: 36-40)
const RADIAL_COL = 16; // m from a radial road's centre line to the blocks along it (OSM: 13-19)
const ATTIC = 3.0; // m: the corner pavilions' extra storey

/** How a block is dressed: CP's blocks share one architecture, but no two are quite alike. */
function blockStyle(rnd) {
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const floors = rnd() < 0.45 ? 3 : 2;
  return {
    floors,
    height: GROUND + FLOOR * (floors - 1),
    tone: pick([LIME, LIME, IVORY, CREAM, PALE]),
    windows: pick(['rect', 'rect', 'arched', 'paired']),
    shutters: pick([null, SHUTTER_GREEN, SHUTTER_GREEN, SHUTTER_WHITE]),
    verandah: rnd() < 0.45, // a balustrade along the first floor
    parapet: rnd() < 0.7 ? 'balustrade' : 'solid',
    pier: rnd() < 0.72 ? 'round' : 'square',
    colonnade: true,
    uOff: rnd(),
  };
}

/**
 * One block of one ring between two radial roads, as a closed building:
 * traced from the real roads (the circle in front, the radial roads at its
 * ends, the Middle Circle behind), its ground floor set back behind the
 * arcade, the floors above out over it to the column line, a roof over all
 * of it. Shopfronts and the dressed facade on every side that looks onto a
 * circle or a radial road, plain walls on the Middle Circle, a pavilion
 * storey on each corner where the circle meets a radial road. A petrol pump
 * in front pushes the frontage back behind its forecourt.
 */
function cpBlock(ctx, rings, band, sector) {
  const { world, rnd } = ctx;
  const style = blockStyle(rnd);
  const frontOff = band === 'inner' ? INNER_COL : rings.hw.circle;
  const upper = blockOutline(ctx, rings, band, sector, frontOff, RADIAL_COL);
  const shop = blockOutline(ctx, rings, band, sector, frontOff + ARCADE, RADIAL_COL + ARCADE);
  if (!upper || !shop) return;
  buildBlock(ctx, upper, shop, style);
  markPoly(world, upper.pts);
}

/** Build a block from its two outlines (the column line and the shop line behind the arcade). */
function buildBlock(ctx, upper, shop, style) {
  const H = style.height;
  // the ground floor: shops behind the arcade (plain walls at the back)
  walls(ctx, shop, 0, GROUND, (kind) => (kind === 'back' ? ['colonial', LIME_SHADE, FACADE_TILE.colonial] : ['shop', C('#f2eee6'), FACADE_TILE.shop]), style.uOff);
  // the floors above, out to the column line; the arcade's ceiling under them, the roof over
  walls(ctx, upper, GROUND, H, (kind) => (kind === 'back' ? ['colonial', style.tone, FACADE_TILE.colonial] : ['stucco', style.tone, null]), style.uOff);
  if (style.colonnade) flat(ctx, upper.pts, GROUND, SOFFIT, false, 'stucco');
  flat(ctx, upper.pts, H, ROOF, true, 'stucco');
  ringBand(ctx.cb, flatPts(upper.pts), H + 0.5, 1.0, style.tone, 0.06, 'stucco');
  streetFront(ctx, upper, style);
  for (const k of upper.corners) cornerPavilion(ctx, upper, k, style);
  rooftop(ctx, upper, style);
}

/**
 * The outline of a block, `frontOff` back from the circle's centre line and
 * `sideOff` from the radial roads' (the column line, or the shop line behind
 * the arcade): [x, z] points walked anticlockwise on the map, each edge
 * marked 'front' (the circle), 'side' (a radial road) or 'back' (the Middle
 * Circle); the corners where a front and a side meet. Null if no room.
 */
function blockOutline(ctx, rings, band, sector, frontOff, sideOff) {
  const R = band === 'inner' ? rings.inner : rings.outer;
  const dir = band === 'inner' ? 1 : -1; // (from the circle into the block: out from an inner circle, in from the outer)
  // (bearings near the sector's own: the one between Radial Roads 4 and 5 straddles north)
  const near = (a, ref) => a + Math.round((ref - a) / TAU) * TAU;
  const at = (a, r) => {
    const [ux, uz] = dirOf(a);
    return [ux * r, uz * r];
  };
  // the circle's side (further back behind a pump's forecourt)
  const deep = frontOff - (band === 'inner' ? INNER_COL : rings.hw.circle); // (0: the column line; ARCADE: the shops')
  const front = (a) => {
    const r = radiusAt(R, a) + dir * frontOff;
    return r + dir * forecourt(ctx, ...at(a, r), deep);
  };
  const back = (a) => radiusAt(rings.middle, a) - dir * MID_HALF;
  // a radial road's side of the block, `sideOff` in from its real line, at radius r (s: +1 the
  // road at the block's lower bearing, -1 the other)
  const sideAt = (rad, r, s) => {
    const ref = s > 0 ? sector.a0 : sector.a1;
    let a = near(radialAt(rad, r) + s * Math.asin(Math.min(0.99, sideOff / r)), ref);
    const extra = forecourt(ctx, ...at(a, r), deep);
    if (extra > 0) a = near(radialAt(rad, r) + s * Math.asin(Math.min(0.99, (sideOff + extra) / r)), ref);
    return a;
  };
  const solve = (rad, s, rOf) => {
    let a = s < 0 ? sector.a1 : sector.a0;
    for (let k = 0; k < 4; k++) a = sideAt(rad, rOf(a), s);
    return a;
  };
  const A = sector.from; // the radial road at the block's lower bearing
  const B = sector.to;
  const fa0 = solve(A, 1, front);
  const fa1 = solve(B, -1, front);
  const ba0 = solve(A, 1, back);
  const ba1 = solve(B, -1, back);
  if (fa1 - fa0 < 0.02 || ba1 - ba0 < 0.02) return null;
  // (the block has to be deep enough to stand: the inner ring's blocks are set far back)
  if (dir * (back((ba0 + ba1) / 2) - front((fa0 + fa1) / 2)) < 14) return null;
  const P = [];
  const kinds = [];
  const push = (a, r, kind) => {
    P.push(at(a, r));
    kinds.push(kind);
  };
  // a street side, walked by t (0..1) in n bays; where it steps back behind a pump, or forward
  // again, the step stands square at its place, and is a wall of the street's like the rest
  const walk = (n, where, kind) => {
    const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    for (let k = 0; k < n; k++) {
      P.push(where(k / n));
      kinds.push(kind);
      let t0 = k / n;
      let t1 = (k + 1) / n;
      const bay = far(where(0.5 / n), where(0));
      if (far(where(t0), where(t1)) < Math.max(2.2, bay * 3.2)) continue;
      for (let i = 0; i < 30; i++) {
        const m = (t0 + t1) / 2;
        const [a, b] = [far(where(t0), where(m)), far(where(m), where(t1))];
        if (a > b) t1 = m;
        else t0 = m;
      }
      const [p, q] = [where(t0), where(t1)];
      const L = far(p, q);
      if (L < 1) continue;
      const m = Math.max(1, Math.round(L / BAY));
      for (let i = 0; i <= m; i++) {
        P.push([p[0] + ((q[0] - p[0]) * i) / m, p[1] + ((q[1] - p[1]) * i) / m]);
        kinds.push(kind);
      }
    }
  };
  const nf = Math.max(2, Math.round(((fa1 - fa0) * front((fa0 + fa1) / 2)) / BAY));
  walk(nf, (t) => {
    const a = fa0 + (fa1 - fa0) * t;
    return at(a, front(a));
  }, 'front');
  const rf1 = front(fa1);
  const rb1 = back(ba1);
  const ns = Math.max(2, Math.round(Math.abs(rb1 - rf1) / BAY));
  walk(ns, (t) => {
    const r = rf1 + (rb1 - rf1) * t;
    return at(t === 0 ? fa1 : sideAt(B, r, -1), r);
  }, 'side');
  const nb = Math.max(2, Math.round(((ba1 - ba0) * back((ba0 + ba1) / 2)) / 6));
  for (let k = 0; k < nb; k++) {
    const a = ba1 - ((ba1 - ba0) * k) / nb;
    push(a, back(a), 'back');
  }
  const rb0 = back(ba0);
  const rf0 = front(fa0);
  const na = Math.max(2, Math.round(Math.abs(rf0 - rb0) / BAY));
  walk(na, (t) => {
    const r = rb0 + (rf0 - rb0) * t;
    return at(t === 0 ? ba0 : sideAt(A, r, 1), r);
  }, 'side');
  return orient({ pts: P, kinds });
}

/** Walk an outline anticlockwise on the map (a negative area in x, z: every wall faces out); find its corners. */
function orient(o) {
  const P = o.pts;
  const n = P.length;
  if (signedArea(P) > 0) {
    // reverse the walk; edge k (P[k] -> P[k+1]) keeps its kind
    const RP = [];
    const RK = [];
    for (let k = 0; k < n; k++) {
      RP.push(P[(n - k) % n]);
      RK.push(o.kinds[(n - k - 1 + n) % n]);
    }
    o.pts = RP;
    o.kinds = RK;
  }
  // the corners: where the street turns from a radial road to the circle
  o.corners = [];
  for (let k = 0; k < n; k++) {
    const prev = o.kinds[(k - 1 + n) % n];
    if (prev !== 'back' && o.kinds[k] !== 'back' && prev !== o.kinds[k]) o.corners.push(k);
  }
  return o;
}

const signedArea = (P) => {
  let a = 0;
  for (let k = 0; k < P.length; k++) {
    const [x0, z0] = P[k];
    const [x1, z1] = P[(k + 1) % P.length];
    a += x0 * z1 - x1 * z0;
  }
  return a / 2;
};

/**
 * How much further back from (x, z) a petrol pump's forecourt reaches (0:
 * none in front of it): the block stands 2 m behind the forecourt (the
 * drive, 2:35), straight along it, columns, windows, boards and all, and
 * comes forward to its line again in a square step at each end (the map's
 * outlines of these blocks and the drive, 17:51 and 18:08; it bent back in a
 * curve until 29 Dec 2026, a blank wall behind the pump, and the user asked
 * whether there is a building there at all). deep: the arcade's depth, for
 * the shops' line behind the columns, all the way round the step.
 */
function forecourt(ctx, x, z, deep = 0) {
  let most = 0;
  for (const h of ctx.holes) {
    const dx = x - h.x;
    const dz = z - h.z;
    if (Math.abs(dx * h.tx + dz * h.tz) > h.halfLen + 1 + deep) continue;
    const away = dx * h.rx + dz * h.rz; // (from the forecourt's middle, away from the road)
    if (Math.abs(away) < h.halfDepth + 8) most = Math.max(most, h.halfDepth - away + 2 + deep);
  }
  return most;
}

/** Bearing of a radial road at radius r: its real line, where it crosses the circle of radius r. */
function radialAt(rad, r) {
  const S = rad.samples; // [[r, bearing]] sorted by r
  if (r <= S[0][0]) return S[0][1];
  if (r >= S[S.length - 1][0]) return S[S.length - 1][1];
  let lo = 0;
  let hi = S.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (S[m][0] < r) lo = m;
    else hi = m;
  }
  const t = (r - S[lo][0]) / (S[hi][0] - S[lo][0] || 1);
  let d = S[hi][1] - S[lo][1];
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return S[lo][1] + d * t;
}

/**
 * Walls round an outline from y0 to y1, each edge in the material its kind
 * asks for: skin(kind) -> [key, colour, tile (null: untextured)].
 */
function walls(ctx, outline, y0, y1, skin, uOff) {
  const { cb } = ctx;
  const P = outline.pts;
  const n = P.length;
  let u = uOff * 12;
  for (let k = 0; k < n; k++) {
    const [ax, az] = P[k];
    const [bx, bz] = P[(k + 1) % n];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.05) continue;
    const [key, col, tile] = skin(outline.kinds[k]);
    const B = cb.get((ax + bx) / 2, (az + bz) / 2, key);
    const uv = tile ? [u / tile[0], y0 / tile[1], (u + L) / tile[0], y0 / tile[1], (u + L) / tile[0], y1 / tile[1], u / tile[0], y1 / tile[1]] : undefined;
    B.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], uv, col);
    u += L;
  }
}

/** A flat face over an outline at height y: a roof (up) or a soffit (down). */
function flat(ctx, P, y, col, up, key = 'plain') {
  const contour = P.map(([x, z]) => new THREE.Vector2(x, z));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  let cx = 0;
  let cz = 0;
  for (const [x, z] of P) {
    cx += x;
    cz += z;
  }
  const B = ctx.cb.get(cx / P.length, cz / P.length, key);
  for (const [a, b, c] of tris) {
    const pa = contour[a];
    const pb = contour[b];
    const pc = contour[c];
    // (seen from above, a face is anticlockwise on screen: a negative cross product in x, z)
    const faceUp = (pb.x - pa.x) * (pc.y - pa.y) - (pc.x - pa.x) * (pb.y - pa.y) < 0;
    const [q0, q1] = faceUp === up ? [pb, pc] : [pc, pb];
    B.note();
    const base = B.count;
    const ny = up ? 1 : -1;
    B.vert(pa.x, y, pa.y, 0, ny, 0, pa.x / 4, pa.y / 4, col);
    B.vert(q0.x, y, q0.y, 0, ny, 0, q0.x / 4, q0.y / 4, col);
    B.vert(q1.x, y, q1.y, 0, ny, 0, q1.x / 4, q1.y / 4, col);
    B.idx.push(base, base + 1, base + 2);
  }
}

const flatPts = (P) => P.flatMap(([x, z]) => [x, z]);

/** Distance from (x, z) to the nearest edge of an outline. */
function edgeDist(P, x, z) {
  let best = Infinity;
  for (let k = 0; k < P.length; k++) {
    const [ax, az] = P[k];
    const [bx, bz] = P[(k + 1) % P.length];
    const dx = bx - ax;
    const dz = bz - az;
    const L = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

function inside(P, x, z) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i];
    const [xj, zj] = P[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/**
 * Along every street side of a block (its column line, walked with the
 * street on the right): the colonnade (Tuscan columns, or square piers), the
 * arcade's floor, the shops' boards along the frieze over the columns, then
 * up the facade a window to each bay on each floor (rectangular with louvred
 * shutters, round-headed on the first floor, or paired), a balustrade along
 * the first floor on some blocks, pilasters between the bays, string
 * courses, the cornice and the parapet. Each block draws its own mix.
 */
function streetFront(ctx, upper, style) {
  const { cb, rnd } = ctx;
  const P = upper.pts;
  const n = P.length;
  const H = style.height;
  const near = (k, c) => Math.min((k - c + n) % n, (c - k + n) % n);
  const cornerBay = (k) => upper.corners.some((c) => near(k, c) <= 1 || near((k + 1) % n, c) === 0);
  const street = (k) => upper.kinds[k] !== 'back';
  const F = cb.get(P[0][0], P[0][1], 'fine'); // (the small parts: one builder per block is plenty)
  // ---- the shops' boards along the frieze, over a run of 2-4 bays each
  let k0 = 0;
  while (k0 < n && street((k0 - 1 + n) % n) && street(k0)) k0++; // (start at the beginning of a street run)
  for (let i = 0; i < n; ) {
    const k = (k0 + i) % n;
    if (!street(k) || cornerBay(k)) {
      i++;
      continue;
    }
    let m = 1;
    const want = 2 + Math.floor(rnd() * 3);
    while (m < want && i + m < n && street((k + m) % n) && !cornerBay((k + m) % n)) m++;
    if (rnd() < 0.85) frieze(ctx, P[k], P[(k + m) % n], style);
    i += m;
  }
  for (let k = 0; k < n; k++) {
    if (!street(k)) continue;
    const [ax, az] = P[k];
    const [bx, bz] = P[(k + 1) % n];
    const w = Math.hypot(bx - ax, bz - az);
    if (w < 0.6) continue;
    const tx = (bx - ax) / w;
    const tz = (bz - az) / w;
    // out of the block: right of the walk (anticlockwise outline)
    const nx = -tz;
    const nz = tx;
    const ry = Math.atan2(nx, nz);
    const cx = (ax + bx) / 2;
    const cz = (az + bz) / 2;
    const at = (along, out) => [cx + tx * along + nx * out, cz + tz * along + nz * out];
    const corner = cornerBay(k);
    const tone = style.tone;
    // ---- the colonnade: a column at the bay's start, the arcade's floor
    if (style.colonnade) {
      if (!ctx.onRoad(ax, az)) column(cb, ...at(-w / 2, -0.4), GROUND, style.pier === 'square' || upper.corners.includes(k));
      const [fx, fz] = at(0, -ARCADE / 2 - 0.3);
      F.box(fx, 0.12, fz, w + 0.02, 0.24, ARCADE + 0.6, ry, STONE_FLOOR, { faces: '+y+z' });
    }
    // ---- the frieze over the arcade (the boards hang on it), string courses, a pilaster, the cornice
    const [bmx, bmz] = at(0, 0.08);
    F.box(bmx, GROUND + 0.38, bmz, w + 0.02, 0.84, 0.3, ry, tone, { faces: '+z-y+y' }); // (its underside just below the arcade's ceiling, not level with it)
    for (let f = 2; f < style.floors; f++) F.box(bmx, GROUND + 0.8 + (f - 1) * FLOOR, bmz, w + 0.02, 0.22, 0.3, ry, LIME, { faces: '+z+y-y' });
    const [px, pz] = at(-w / 2 + 0.25, 0.07);
    F.box(px, (GROUND + 0.8 + H) / 2, pz, corner ? 0.55 : 0.42, H - GROUND - 0.8, 0.18, ry, LIME, { faces: '+z+x-x' });
    const [ox, oz] = at(0, 0.26);
    F.box(ox, H + 0.02, oz, w + 0.05, 0.36, 0.56, ry, LIME, { faces: '+z+y-y' });
    // ---- a balustrade along the first floor (some blocks)
    if (style.verandah && !corner) {
      const [vx, vz] = at(0, 0.32);
      F.box(vx, GROUND + 1.85, vz, w + 0.02, 0.12, 0.36, ry, LIME, { faces: '+z+y-y' });
      F.box(vx, GROUND + 0.9, vz, w + 0.02, 0.12, 0.36, ry, LIME, { faces: '+z+y' });
      const [qx, qz] = at(0, 0.31);
      F.box(qx, GROUND + 1.36, qz, w - 0.3, 0.84, 0.02, ry, C('#cdc7b9'), { faces: '+z' });
    }
    // ---- a window to the bay on each floor
    for (let f = 1; f < style.floors; f++) {
      const y0 = GROUND + 0.8 + (f - 1) * FLOOR;
      const arched = corner || (style.windows === 'arched' && f === 1);
      const paired = style.windows === 'paired' && !corner;
      const winW = arched ? Math.min(1.75, w * 0.5) : paired ? Math.min(0.72, w * 0.22) : Math.min(1.45, w * 0.42);
      const winH = arched ? 2.2 : 2.0;
      const sill = y0 + 0.95;
      const slots = paired ? [-0.55, 0.55] : [0];
      for (const sx of slots) window_(F, at, sx, sill, winW, winH, arched, ry, style, rnd);
      if (paired) {
        const [mx, mz] = at(0, 0.09);
        F.box(mx, sill + winH / 2, mz, 0.2, winH + 0.3, 0.14, ry, LIME, { faces: '+z+x-x' });
      }
    }
    // ---- the parapet: a balustrade between posts, or solid with a moulding
    const [rx, rz] = at(0, 0.05);
    if (style.parapet === 'balustrade' && !corner) {
      for (let b = 0; b < 3; b++) {
        const [qx, qz] = at(-w / 2 + (w * (b + 0.5)) / 3, 0.075);
        F.box(qx, H + 0.75, qz, w / 3 - 0.45, 0.46, 0.02, ry, C('#cbc5b7'), { faces: '+z' });
      }
    } else F.box(rx, H + 0.9, rz, w + 0.02, 0.16, 0.18, ry, LIME, { faces: '+z+y' });
  }
}

/** A window on a facade bay: its frame, the glass set back, a sill, a hood or a round head, shutters. */
function window_(F, at, sx, sill, winW, winH, arched, ry, style, rnd) {
  const [wx, wz] = at(sx, 0.07);
  F.box(wx, sill + winH / 2, wz, winW + 0.3, winH + 0.28, 0.14, ry, LIME_SHADE, { faces: '+z+x-x+y-y' });
  // (the glass and its bars each a good two centimetres out from what is behind: a few millimetres flickered from across the park)
  const [gx, gz] = at(sx, 0.16);
  F.box(gx, sill + winH / 2, gz, winW, winH, 0.01, ry, WINDOW, { faces: '+z' });
  // glazing bars: a cross
  const [bx, bz] = at(sx, 0.185);
  F.box(bx, sill + winH / 2, bz, 0.06, winH, 0.01, ry, LIME, { faces: '+z' });
  F.box(bx, sill + winH * 0.62, bz, winW, 0.06, 0.01, ry, LIME, { faces: '+z' });
  const [sx2, sz2] = at(sx, 0.18);
  F.box(sx2, sill - 0.08, sz2, winW + 0.5, 0.14, 0.34, ry, LIME, { faces: '+y+z-y+x-x' });
  if (arched) {
    const q = new THREE.Quaternion().setFromAxisAngle(UP, ry);
    const [hx, hz] = at(sx, 0.165);
    F.addGeometry(ARCH_GLASS, new THREE.Matrix4().compose(new THREE.Vector3(hx, sill + winH, hz), q, new THREE.Vector3(winW / 2, winW / 2, 1)), WINDOW);
    const [fx, fz] = at(sx, 0.19);
    F.addGeometry(ARCH_FRAME, new THREE.Matrix4().compose(new THREE.Vector3(fx, sill + winH, fz), q, new THREE.Vector3(winW / 2, winW / 2, 1)), LIME);
    const [kx, kz] = at(sx, 0.2);
    F.box(kx, sill + winH + winW / 2 + 0.12, kz, 0.3, 0.42, 0.16, ry, LIME, { faces: '+z+x-x+y' }); // (the keystone)
  } else {
    const [hx, hz] = at(sx, 0.2);
    F.box(hx, sill + winH + 0.26, hz, winW + 0.45, 0.2, 0.32, ry, LIME, { faces: '+y+z-y+x-x' });
    if (style.shutters && rnd() < 0.8) {
      for (const side of [-1, 1]) {
        const [tx, tz] = at(sx + side * (winW / 2 + 0.36), 0.16);
        F.box(tx, sill + winH / 2, tz, 0.62, winH, 0.06, ry, style.shutters, { faces: '+z+x-x' });
      }
    }
  }
}

/**
 * The shops' board on the frieze from one column to another (a run of bays
 * of the facade, as one straight board across them): an invented name in
 * its own colours, the way CP's frontages carry theirs over the colonnade.
 */
function frieze(ctx, p0, p1, style) {
  const item = ctx.atlas.get('cpshop_' + (ctx.shopIdx++ % CP_SHOPS.length));
  if (!item) return;
  const [ax, az] = p0;
  const [bx, bz] = p1;
  const L = Math.hypot(bx - ax, bz - az);
  if (L < 3) return;
  const tx = (bx - ax) / L;
  const tz = (bz - az) / L;
  const nx = -tz;
  const nz = tx;
  const ry = Math.atan2(nx, nz);
  const w = Math.min(L - 0.5, 12);
  const h = Math.min(0.7, w / item.aspect);
  const x = (ax + bx) / 2 + nx * 0.26;
  const z = (az + bz) / 2 + nz * 0.26;
  addSignQuad(ctx.cb.get(x, z, 'signBoard'), item, x, GROUND + 0.4, z, w, h, ry);
  void style;
}

/**
 * The pavilion over a corner where the circle meets a radial road: the two
 * bays either way of the corner rise a storey higher, flush with the facade
 * below (an arched window to each bay, paired pilasters, its own cornice and
 * balustrade), its roof inside the block's.
 */
function cornerPavilion(ctx, upper, k, style) {
  const P = upper.pts;
  const n = P.length;
  const idx = [-2, -1, 0, 1, 2].map((d) => (k + d + n) % n);
  // (four street faces round the corner: two bays each way)
  for (const d of [-2, -1, 0, 1]) if (upper.kinds[(k + d + n) % n] === 'back') return;
  const pts = idx.map((i) => P[i]);
  const q = [P[idx[0]][0] + P[idx[4]][0] - P[k][0], P[idx[0]][1] + P[idx[4]][1] - P[k][1]];
  if (!inside(P, q[0], q[1])) return;
  pts.push(q);
  const H = style.height;
  const top = H + ATTIC;
  const outline = { pts, kinds: ['front', 'front', 'front', 'front', 'back', 'back'] };
  if (signedArea(pts) > 0) return; // (a corner that turns the other way: no pavilion)
  walls(ctx, outline, H - 0.05, top, () => ['stucco', style.tone, null], 0);
  flat(ctx, pts, top, ROOF, true, 'stucco');
  ringBand(ctx.cb, flatPts(pts), top + 0.55, 1.1, style.tone, 0.06, 'stucco');
  const F = ctx.cb.get(P[k][0], P[k][1], 'fine');
  for (let e = 0; e < 4; e++) {
    const [ax, az] = pts[e];
    const [bx, bz] = pts[e + 1];
    const w = Math.hypot(bx - ax, bz - az);
    if (w < 0.6) continue;
    const tx = (bx - ax) / w;
    const tz = (bz - az) / w;
    const nx = -tz;
    const nz = tx;
    const ry = Math.atan2(nx, nz);
    const cx = (ax + bx) / 2;
    const cz = (az + bz) / 2;
    const at = (along, out) => [cx + tx * along + nx * out, cz + tz * along + nz * out];
    // an arched window, pilasters either side, the cornice and a balustrade
    window_(F, at, 0, H + 0.45, Math.min(1.4, w * 0.4), 1.5, true, ry, style, () => 1);
    for (const s of [-1, 1]) {
      const [qx, qz] = at((s * w) / 2 - s * 0.3, 0.09);
      F.box(qx, (H + top) / 2, qz, 0.4, ATTIC, 0.2, ry, LIME, { faces: '+z+x-x' });
    }
    const [ox, oz] = at(0, 0.26);
    F.box(ox, top + 0.02, oz, w + 0.05, 0.34, 0.56, ry, LIME, { faces: '+z+y-y' });
    for (let b = 0; b < 2; b++) {
      const [qx, qz] = at(-w / 2 + (w * (b + 0.5)) / 2, 0.075);
      F.box(qx, top + 0.78, qz, w / 2 - 0.45, 0.5, 0.02, ry, C('#cbc5b7'), { faces: '+z' });
    }
  }
}

/**
 * What stands on a block's roof, back from its edges so the parapet hides
 * their feet and nothing overhangs: stair rooms (mumties), black water
 * tanks (on the roof or up on a mumty), an AC unit now and then.
 */
function rooftop(ctx, upper, style) {
  const { cb, rnd } = ctx;
  const P = upper.pts;
  const n = P.length;
  const H = style.height;
  const B = cb.get(P[0][0], P[0][1], 'fine');
  for (let k = 0; k < n; k += 4) {
    if (upper.kinds[k] === 'back') continue;
    if (upper.corners.some((c) => Math.min((k - c + n) % n, (c - k + n) % n) < 3)) continue; // (the corner pavilions)
    const [ax, az] = P[k];
    const [bx, bz] = P[(k + 1) % n];
    const [tx, tz] = norm(bx - ax, bz - az);
    // in from the street side (left of the walk)
    const inn = 6 + rnd() * 6;
    const x = (ax + bx) / 2 + tz * inn;
    const z = (az + bz) / 2 - tx * inn;
    if (!inside(P, x, z)) continue;
    const room = edgeDist(P, x, z);
    if (room < 2.4) continue;
    const ry = Math.atan2(tx, tz);
    let tankY = H;
    if (room > 3.4 && rnd() < 0.5) {
      B.box(x, H + 1.4, z, 3.0, 2.8, 2.8, ry, C('#e3ddd0'), { faces: '+x-x+z-z+y' });
      B.box(x, H + 2.86, z, 3.3, 0.14, 3.1, ry, C('#cfc8b9'), { faces: '+x-x+z-z+y' });
      tankY = H + 2.93;
    }
    const tanks = 1 + Math.floor(rnd() * 2);
    for (let t = 0; t < tanks; t++) {
      const o = (t - (tanks - 1) / 2) * 1.7;
      B.addGeometry(TANK_GEO, new THREE.Matrix4().makeTranslation(x + tx * o, tankY + 0.7, z + tz * o), TANK);
    }
  }
}
const TANK_GEO = new THREE.CylinderGeometry(0.72, 0.72, 1.4, 10);

const norm = (x, z) => {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
};

/** Mark an outline's whole area in the occupancy grid (3: built on; 2: kept open). */
function markPoly(world, P, v = 3) {
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, z] of P) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  for (let z = z0; z <= z1; z += 1.5) {
    for (let x = x0; x <= x1; x += 1.5) {
      if (inside(P, x, z) && world.occ.get(x, z) < v) world.occ.markPoint(x, z, v);
    }
  }
}

/**
 * Where the map's petrol pumps by the race road go: a forecourt from the
 * kerb back to the block it stands in front of, along the road at the map's
 * spot. CP's pumps (one in front of a block on the Outer Circle, two on
 * Radial Road 7) are small: the map's forecourts are 20-24 m along the road
 * and 10-12 m deep, a canopy over one island of dispensers, the block 2 m
 * behind (the drive, 2:33-2:35, 17:51, 18:08).
 * [{ x, z, ry (its front to the road), s, side, tx, tz, rx, rz (the road's
 * frame there, rx/rz pointing away from the road), halfLen, halfDepth }]
 */
export function pumpSites(track, geo) {
  const out = [];
  for (const f of geo.fuel || []) {
    const pr = track.project(f.x, f.z, -1, {});
    if (Math.abs(pr.d) > 46) continue; // (behind the blocks: nobody racing past would see it)
    const side = pr.d < 0 ? -1 : 1;
    const fr = track.frameAt(pr.s, {});
    const front = track.halfWidth + CROSS.CURB + 0.6; // (the forecourt starts at the kerb)
    const depth = 11;
    const d = side * (front + depth / 2);
    out.push({
      x: fr.x + fr.rx * d, z: fr.z + fr.rz * d, s: pr.s, side, brand: f.brand,
      ry: Math.atan2(-fr.rx * side, -fr.rz * side),
      tx: fr.tx, tz: fr.tz, rx: fr.rx * side, rz: fr.rz * side,
      halfLen: 12, halfDepth: depth / 2,
    });
  }
  return out;
}

/** A Tuscan column: plinth, shaft, capital (seen from every side); a pier is square. */
function column(cb, x, z, h, pier = false) {
  const B = cb.get(x, z, 'fine');
  B.box(x, 0.22, z, 0.95, 0.44, 0.95, 0, LIME_SHADE, { faces: '+x-x+z-z+y' });
  if (pier) B.box(x, 0.44 + (h - 0.8) / 2, z, 0.85, h - 0.8, 0.85, 0, LIME, { faces: '+x-x+z-z' });
  else B.addGeometry(COLUMN_SHAFT, new THREE.Matrix4().makeTranslation(x, 0.44 + (h - 0.8) / 2, z), LIME);
  B.box(x, h - 0.2, z, 0.95, 0.3, 0.95, 0, LIME, { faces: '+x-x+z-z-y' });
}
const COLUMN_SHAFT = new THREE.CylinderGeometry(0.3, 0.36, GROUND - 0.8, 10, 1, true);

const UP = new THREE.Vector3(0, 1, 0);
// a round-headed window's head (unit radius, scaled to the window): the glass and the white arch round it
const ARCH_GLASS = new THREE.CircleGeometry(1, 14, 0, Math.PI);
const ARCH_FRAME = new THREE.RingGeometry(1, 1.16, 14, 1, 0, Math.PI);

// --------------------------------------------------- the Inner Circle's apron

/**
 * The parking apron between the Inner Circle and its blocks, as the drive
 * shows it (14:40-16:46): behind the road's footpath a planted island (a
 * low hedge, a black iron railing on the road side, big trees, gaps where
 * cars turn in, on unbroken in front of the metro's gates), then asphalt with two rows of bays painted on it out to the
 * colonnade. No cars (the user asked for none).
 */
function innerApron(ctx, rings, sector) {
  const { world, cb, rnd } = ctx;
  const IN = rings.hw.circle + 0.15; // (the road's footpath ends here)
  const ISL = 2.6;
  const OUT = INNER_COL - 0.4;
  const near = (a, ref) => a + Math.round((ref - a) / TAU) * TAU;
  // its ends, 11.5 m in from the radial roads' centre lines (their kerbs and footpaths)
  const aL = (r) => near(radialAt(sector.from, r) + Math.asin(Math.min(0.99, 11.5 / r)), sector.a0);
  const aR = (r) => near(radialAt(sector.to, r) - Math.asin(Math.min(0.99, 11.5 / r)), sector.a1);
  const rIn = (a) => radiusAt(rings.inner, a) + IN;
  const rOut = (a) => radiusAt(rings.inner, a) + OUT;
  const rm = (rIn(sector.mid) + rOut(sector.mid)) / 2;
  if (aR(rm) - aL(rm) < 0.05) return;
  // a point of the apron: t along it (0..1), u from the road's footpath out (metres)
  const pt = (t, u) => {
    const a0 = aL(rm) + (aR(rm) - aL(rm)) * t;
    const r = rIn(a0) + u;
    const a = aL(r) + (aR(r) - aL(r)) * t;
    return dirOf(a).map((v) => v * r);
  };
  const depth = OUT - IN;
  const len = (aR(rm) - aL(rm)) * rm;
  const NT = Math.max(2, Math.ceil(len / 4));
  // ---- the asphalt (and its outline, kept open)
  const outline = [];
  for (let i = 0; i <= NT; i++) outline.push(pt(i / NT, ISL));
  for (let i = NT; i >= 0; i--) outline.push(pt(i / NT, depth));
  for (let i = 0; i < NT; i++) {
    for (const [u0, u1] of [[ISL, ISL + 8], [ISL + 8, depth - 7], [depth - 7, depth]]) {
      const a = pt(i / NT, u0);
      const b = pt((i + 1) / NT, u0);
      const c = pt((i + 1) / NT, u1);
      const d = pt(i / NT, u1);
      // (facing up whichever way round this sector runs: a negative cross product in x, z)
      const up = (d[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (d[1] - a[1]) < 0;
      const [q1, q3] = up ? [d, b] : [b, d];
      cb.get(a[0], a[1], 'apron').quad([a[0], 0.03, a[1]], [q1[0], 0.03, q1[1]], [c[0], 0.03, c[1]], [q3[0], 0.03, q3[1]], [a[0] / 12, a[1] / 12, q1[0] / 12, q1[1] / 12, c[0] / 12, c[1] / 12, q3[0] / 12, q3[1] / 12], C('#ffffff'), [0, 1, 0]);
    }
  }
  markPoly(world, outline, 2);
  // ---- the bays: two rows of white lines, 2.6 m apart (not under a gate)
  const P = cb.get(...pt(0.5, depth / 2), 'fine');
  const rows = [[ISL + 0.2, ISL + 5.2], [depth - 5.2, depth - 0.3]];
  for (let s = 1.3; s < len - 1.3; s += 2.6) {
    const t = s / len;
    for (const [u0, u1] of rows) {
      const a = pt(t, u0);
      const b = pt(t, u1);
      if (gateAt(ctx, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1)) continue;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      P.box((a[0] + b[0]) / 2, 0.045, (a[1] + b[1]) / 2, 0.12, 0.01, L, Math.atan2(b[0] - a[0], b[1] - a[1]), PAINT, { faces: '+y' });
    }
  }
  // ---- the island: a kerb, the hedge on it, the railing on the road side, trees; gaps to drive in
  const gaps = [len * (0.28 + rnd() * 0.08), len * (0.66 + rnd() * 0.08)];
  const H = cb.get(...pt(0.5, 1), 'fine');
  let nextTree = 6 + rnd() * 6;
  for (let s = 0; s < len; s += 2) {
    const mid = s + 1;
    if (gaps.some((g) => Math.abs(mid - g) < 4)) continue;
    const t0 = s / len;
    const t1 = Math.min(1, (s + 2) / len);
    const a = pt((t0 + t1) / 2, ISL / 2);
    // (the island runs on unbroken in front of a gate: only the gate's own footprint stops it)
    if (gateAt(ctx, a[0], a[1], -1.4)) continue;
    const b0 = pt(t0, ISL / 2);
    const b1 = pt(t1, ISL / 2);
    const L = Math.hypot(b1[0] - b0[0], b1[1] - b0[1]) + 0.04;
    const ry = Math.atan2(b1[0] - b0[0], b1[1] - b0[1]);
    H.box(a[0], 0.14, a[1], ISL, 0.28, L, ry, KERB, { faces: '+x-x+y' });
    cb.get(a[0], a[1], 'hedge').box(a[0], 0.28 + 0.38, a[1], ISL - 0.9, 0.76, L, ry, (s / 2) % 3 ? HEDGE : HEDGE_LIGHT, { faces: '+x-x+y', tile: [1.5, 1.5], uvOff: [s * 0.37, 0] });
    // the railing along the road side of the island
    const r = pt((t0 + t1) / 2, 0.25);
    H.box(r[0], 0.28 + 0.55, r[1], 0.05, 1.1, 0.05, ry, IRON);
    H.box(r[0], 0.28 + 1.06, r[1], 0.04, 0.05, L, ry, IRON, { faces: '+x-x+y' });
    H.box(r[0], 0.28 + 0.2, r[1], 0.04, 0.05, L, ry, IRON, { faces: '+x-x+y' });
    world.solids?.pole(r[0], r[1], 0.2);
    if (s > nextTree) {
      const tp = pt((t0 + t1) / 2, ISL / 2);
      world.treeRequests.push({ x: tp[0], z: tp[1], y: 0.28, type: rnd() < 0.35 ? 'peepal' : 'round', lawn: true });
      nextTree = s + 13 + rnd() * 6;
    }
  }
  // a tree now and then by the colonnade
  for (let s = 9 + rnd() * 8; s < len - 6; s += 22 + rnd() * 8) {
    const p = pt(s / len, depth - 7.2);
    if (!gateAt(ctx, p[0], p[1], 4)) world.treeRequests.push({ x: p[0], z: p[1], type: 'round', lawn: true });
  }
}

// ------------------------------------------------------- Rajiv Chowk's gates

/**
 * The metro's street entrances where the map has them (Rajiv Chowk's eight,
 * all round the Inner Circle): where each one goes, behind the road's
 * island (the map has them 13-15 m from the circle's centre line), turned
 * along the circle, and which end the race meets first (its stair head).
 * [{ x, z, ry, ref, len, wid, head (-1/+1: the stair head's end in local x), sector }]
 */
function gateSites(ctx, rings) {
  const out = [];
  // (the map has two gate 4s: the one by the race road is the one the drive passes, 15:11)
  const track = ctx.track;
  const off = (e) => Math.abs(track.project(e.x, e.z, -1, {}).d);
  const list = (ctx.geo.entrances || []).filter((e) => e.station === 'Rajiv Chowk' && e.ref >= 0).sort((a, b) => off(a) - off(b));
  const LEN = 21;
  const WID = 3.5;
  for (const e of list) {
    if (out.some((g) => g.ref === e.ref)) continue;
    const a = bearingOf(e.x, e.z);
    const r = Math.hypot(e.x, e.z);
    const rc = radiusAt(rings.inner, a);
    const IN = rings.hw.circle + 0.15 + 2.6; // (the island's back)
    let rr;
    if (r >= rc) rr = rc + Math.max(16, IN + WID / 2 + 0.8);
    else rr = Math.min(r, rc - rings.hw.circle - 6); // (in the park)
    const [ux, uz] = dirOf(a);
    const x = ux * rr;
    const z = uz * rr;
    if (ctx.onRoad(x, z, 2)) continue;
    // along the circle: local x on its tangent, +z away from the centre
    const ry = Math.atan2(ux, uz);
    // the race's way past it: the stair head is the end it meets first
    const pr = track.project(x, z, -1, {});
    const fr = track.frameAt(pr.s, {});
    const head = Math.cos(ry) * fr.tx - Math.sin(ry) * fr.tz > 0 ? -1 : 1;
    const sector = rings.sectors.find((sc) => {
      const d = ((a - sc.a0) % TAU + TAU) % TAU;
      return d <= ((sc.a1 - sc.a0) % TAU + TAU) % TAU;
    });
    out.push({ x, z, ry, ref: e.ref, len: LEN, wid: WID, head, sector, rc, IN, park: r < rc });
  }
  return out;
}

const gateAt = (ctx, x, z, pad = 0) => ctx.gates.some((g) => {
  const dx = x - g.x;
  const dz = z - g.z;
  const c = Math.cos(g.ry);
  const s = Math.sin(g.ry);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.abs(lx) < g.len / 2 + 2 + pad && Math.abs(lz) < g.wid / 2 + 1.5 + pad;
});

/**
 * A Rajiv Chowk gate as the drive and photos show them (gate 3, 9:08 and
 * 15:08-15:11): a stair cover of smooth pale-grey granite, about 21 m by
 * 3.5 m. From the stair head (the end the race meets first) its two side
 * walls rise straight from 0.7 m to 2.3 m over a third of its length, a
 * flat hood carries on at 2.3 m, and the far end sweeps down to the paving
 * in a quarter round. A galvanised bar railing on the low walls round the
 * stair head; the island's hedge and railing run on unbroken in front of it.
 * The blue gate board stands on its own post where the radial road comes
 * in; a lit advert panel by the far end. No lift (there is none at these gates).
 */
function rcGate(ctx, g) {
  const { world, cb, atlas } = ctx;
  const c = Math.cos(g.ry);
  const s = Math.sin(g.ry);
  const W = (lx, lz) => [g.x + lx * c + lz * s, g.z - lx * s + lz * c];
  const L = g.len;
  const hw = g.wid / 2;
  const T = 0.3; // (the walls' thickness)
  const STONE = C('#a8aaa7');
  const STONE_TOP = C('#b9bbb8');
  const JOINT = C('#7d807e');
  const STEEL = C('#9aa0a2');
  // along it: u 0 at the stair head, 1 at the far end
  const lxAt = (u) => g.head * (L / 2 - u * L);
  const hAt = (u) => (u < 0.35 ? 0.7 + (1.6 * u) / 0.35 : u < 0.7 ? 2.3 : 2.3 * Math.sqrt(Math.max(0, 1 - ((u - 0.7) / 0.3) ** 2)));
  const OPEN = 0.35; // (the stairs are open to the sky this far; the hood covers the rest)
  // the paving it stands on
  {
    const [x, z] = W(0, 0);
    cb.get(x, z, 'paver').box(x, 0.05, z, L + 2.4, 0.1, g.wid + 2.2, g.ry, C('#ffffff'), { faces: '+y' });
  }
  // ---- the walls and the hood, as one mesh: strips along it
  const N = 28;
  const pos = [];
  const col = [];
  const idx = [];
  const quad = (a, b, cc, d, k) => {
    const base = pos.length / 3;
    for (const p of [a, b, cc, d]) {
      const [x, z] = W(p[0], p[2]);
      pos.push(x, p[1], z);
      col.push(k.r, k.g, k.b);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  // (a quad faces the side its corners run anticlockwise round; the strips run from the
  // head toward -head in local x, so which way round each goes depends on the head's end)
  const face = (a, b, cc, d, k, flip) => (flip ? quad(b, a, d, cc, k) : quad(a, b, cc, d, k));
  const Hd = g.head;
  for (let i = 0; i < N; i++) {
    const u0 = i / N;
    const u1 = (i + 1) / N;
    const x0 = lxAt(u0);
    const x1 = lxAt(u1);
    const h0 = hAt(u0);
    const h1 = hAt(u1);
    const covered = u0 >= OPEN - 1e-6;
    for (const sz of [-1, 1]) {
      // outside face of the wall
      face([x0, 0, sz * hw], [x1, 0, sz * hw], [x1, h1, sz * hw], [x0, h0, sz * hw], STONE, sz === Hd);
      if (!covered) {
        // inside face, and the wall's top
        face([x0, 0, sz * (hw - T)], [x1, 0, sz * (hw - T)], [x1, h1, sz * (hw - T)], [x0, h0, sz * (hw - T)], STONE, sz !== Hd);
        face([x0, h0, sz * (hw - T)], [x1, h1, sz * (hw - T)], [x1, h1, sz * hw], [x0, h0, sz * hw], STONE_TOP, sz !== Hd);
      }
    }
    // the hood's top, right across
    if (covered) face([x0, h0, -hw], [x1, h1, -hw], [x1, h1, hw], [x0, h0, hw], STONE_TOP, Hd < 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  cb.get(g.x, g.z, 'plain').addGeometry(geo, new THREE.Matrix4(), C('#ffffff'));
  const F = cb.get(g.x, g.z, 'fine');
  // the hood's edge over the stairs: its fascia, and the shade under it (the stairs going down)
  {
    const lx = lxAt(OPEN);
    const [x, z] = W(lx, 0);
    F.box(x, 2.3 - 0.25, z, 0.3, 0.5, g.wid - 2 * T, g.ry, STONE, { faces: '+x-x-y' });
    // (the lit stairs under it, and in the open before it: delhiMetro.js stairHead)
    (world.metroGates ||= []).push({ rc: true, gate: g.ref, x, z, nx: c * g.head, nz: -s * g.head, w: g.wid - 2 * T, h: 2.3, run: OPEN * L });
  }
  // the walls' ends at the stair head
  for (const sz of [-1, 1]) {
    const [x, z] = W(lxAt(0), sz * (hw - T / 2));
    F.box(x, 0.35, z, 0.02, 0.7, T, g.ry, STONE_TOP);
  }
  // joints in the granite every 1.2 m, on both walls' outsides
  for (let u = 0.06; u < 0.97; u += 1.2 / L) {
    const h = hAt(u) - 0.06;
    if (h < 0.3) continue;
    for (const sz of [-1, 1]) {
      const [x, z] = W(lxAt(u), sz * (hw + 0.005));
      F.box(x, h / 2, z, 0.04, h, 0.01, g.ry, JOINT, { faces: sz > 0 ? '+z' : '-z' });
    }
  }
  // the bar railing on the low walls round the stair head (1.1 m over the wall where it starts)
  for (const sz of [-1, 1]) {
    const [ax, az] = W(lxAt(0), sz * (hw - T / 2));
    const [bx, bz] = W(lxAt(0.2), sz * (hw - T / 2));
    const len = Math.hypot(bx - ax, bz - az);
    const top = 1.8;
    F.box((ax + bx) / 2, top, (az + bz) / 2, 0.05, 0.05, len, Math.atan2(bx - ax, bz - az), STEEL, { faces: '+x-x+y' });
    for (let t = 0; t <= 1.0001; t += 0.125) {
      const u = 0.2 * t;
      const [px, pz] = W(lxAt(u), sz * (hw - T / 2));
      const y0 = hAt(u);
      if (top - y0 > 0.1) F.box(px, (y0 + top) / 2, pz, 0.03, top - y0, 0.03, g.ry, STEEL);
    }
  }
  // ---- the lit advert panel by the far end: a dark blue screen under a white cap
  {
    const [kx, kz] = W(lxAt(1) - g.head * 1.6, 0);
    F.box(kx, 1.4, kz, 0.6, 2.8, 1.3, g.ry, C('#1d2c6b'));
    cb.get(kx, kz, 'emissive').box(kx, 1.55, kz, 0.62, 2.0, 1.1, g.ry, C('#2b4fb0').multiplyScalar(0.7), { faces: '+x-x' });
    F.box(kx, 2.86, kz, 0.75, 0.14, 1.45, g.ry, C('#f4f4f2'), { faces: '+x-x+z-z+y' });
  }
  // ---- the gate's board on its own post, where the radial road on the stair head's side comes in
  const board = atlas.get('rc_gate_' + g.ref);
  if (g.sector && !g.park) {
    const r = g.rc + g.IN - 1.3; // (on the island, at its end by the zebra)
    const [hx2, hz2] = W(lxAt(0), 0);
    const aHead = bearingOf(hx2, hz2);
    const aGate = bearingOf(g.x, g.z);
    let dA = aHead - aGate;
    if (dA > Math.PI) dA -= TAU;
    if (dA < -Math.PI) dA += TAU;
    const low = dA < 0; // (the head is toward the sector's lower bearing: its 'from' road)
    const rad = low ? g.sector.from : g.sector.to;
    const a = radialAt(rad, r) + (low ? 1 : -1) * Math.asin(Math.min(0.99, 12.5 / r));
    const [ux, uz] = dirOf(a);
    const bx = ux * r;
    const bz = uz * r;
    F.box(bx, 1.45, bz, 0.09, 2.9, 0.09, g.ry, C('#8f969a'));
    if (board) {
      // (square to the circle: read by the traffic coming round)
      const ryB = a + (low ? -Math.PI / 2 : Math.PI / 2);
      const w = 1.2;
      addSignQuad(cb.get(bx, bz, 'signBoard'), board, bx, 2.75, bz, w, w / board.aspect, ryB);
      addSignQuad(cb.get(bx, bz, 'signBoard'), board, bx, 2.75, bz, w, w / board.aspect, ryB + Math.PI);
    }
    world.solids?.pole(bx, bz, 0.3);
  }
  world.occ.markRect(g.x, g.z, L + 2.4, g.wid + 2.2, g.ry, 3);
  world.clear.markRect(g.x, g.z, L + 2.4, g.wid + 2.2, g.ry, 0, 4);
  for (const u of [0.15, 0.5, 0.85]) world.solids?.pole(...W(lxAt(u), 0), 2);
  world.landmarks.push({ name: 'Rajiv Chowk gate ' + g.ref, x: g.x, z: g.z });
  world.stationNames.push({ key: 'dst_rajivchowk', x: g.x, z: g.z, gate: true });
}

// ----------------------------------------------------- Central Park, Palika

/**
 * Central Park (the map's park round CP's centre) as it is: lawns and paths,
 * big trees and palms round its edge behind the railing (not a wood), the
 * amphitheatre's seating and stage and the 207 ft flag where the map has
 * them. (The race only sees it from the Inner Circle.)
 */
function centralPark(ctx) {
  const { world, track, cb, rnd, geo } = ctx;
  const park = (geo.green || []).find((g) => g.kind === 'park' && inPolyFlat(g.pts, 0, 0));
  if (!park) return;
  const P = [];
  for (let k = 0; k < park.pts.length; k += 2) P.push([park.pts[k], park.pts[k + 1]]);
  const area = signedArea(P);
  // ---- the paths: paving along the map's footways
  for (const path of geo.paths || []) {
    for (let k = 0; k + 3 < path.length; k += 2) {
      const [ax, az, bx, bz] = [path[k], path[k + 1], path[k + 2], path[k + 3]];
      if (!inside(P, (ax + bx) / 2, (az + bz) / 2)) continue;
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.5) continue;
      cb.get(ax, az, 'paver').box((ax + bx) / 2, 0.02, (az + bz) / 2, 3.0, 0.04, L + 1.5, Math.atan2(bx - ax, bz - az), C('#ffffff'), { faces: '+y' });
    }
  }
  // ---- the amphitheatre: tiers of seating, the stage
  for (const ring of geo.seats || []) terraces(ctx, ring, 1.6, 4, GRANITE);
  for (const ring of geo.stages || []) terraces(ctx, ring, 0.7, 1, C('#8f8a82'));
  // what's taken: the amphitheatre, the flag's plaza, the paths (trees keep off)
  const taken = (x, z) => {
    for (const ring of [...(geo.seats || []), ...(geo.stages || [])]) if (inPolyFlat(ring, x, z)) return true;
    for (const f of geo.flagpoles || []) if (Math.hypot(x - f[0], z - f[1]) < 16) return true;
    for (const path of geo.paths || []) {
      for (let k = 0; k + 3 < path.length; k += 2) {
        if (segDist(x, z, path[k], path[k + 1], path[k + 2], path[k + 3]) < 3.2) return true;
      }
    }
    return false;
  };
  // ---- the trees: a ring round the edge, behind the railing, every ~10 m; palms among them
  const ringPts = resample(P, 10);
  const inward = area < 0 ? 1 : -1;
  for (const [x, z, tx, tz] of ringPts) {
    // (inward: left of an anticlockwise walk)
    const ix = tz * inward;
    const iz = -tx * inward;
    const d = 6 + rnd() * 4;
    const px = x + ix * d;
    const pz = z + iz * d;
    if (!inside(P, px, pz) || ctx.onRoad(px, pz, 3) || taken(px, pz)) continue;
    const t = rnd();
    world.treeRequests.push({ x: px, z: pz, type: t < 0.38 ? 'palm' : t < 0.7 ? 'round' : 'peepal', lawn: true });
  }
  // ---- a few in the lawns
  for (let z = -120; z < 120; z += 9) {
    for (let x = -120; x < 120; x += 9) {
      if (rnd() > 0.05) continue;
      const px = x + (rnd() - 0.5) * 6;
      const pz = z + (rnd() - 0.5) * 6;
      if (!inside(P, px, pz) || edgeDist(P, px, pz) < 14 || taken(px, pz)) continue;
      world.treeRequests.push({ x: px, z: pz, type: rnd() < 0.5 ? 'round' : 'palm', lawn: true });
    }
  }
  void track;
}

/** A ring (flat x, z) built up as `n` stepped tiers to height h (seating), or one block (a stage). */
function terraces(ctx, ring, h, n, col) {
  const P = [];
  for (let k = 0; k < ring.length; k += 2) P.push([ring[k], ring[k + 1]]);
  if (P.length < 3) return;
  let cx = 0;
  let cz = 0;
  for (const [x, z] of P) {
    cx += x;
    cz += z;
  }
  cx /= P.length;
  cz /= P.length;
  for (let i = 0; i < n; i++) {
    const k = 1 - i / (n + 1);
    const Q = P.map(([x, z]) => [cx + (x - cx) * k, cz + (z - cz) * k]);
    const y = (h * (i + 1)) / n;
    const o = orient({ pts: Q, kinds: Q.map(() => 'back') });
    walls(ctx, o, 0, y, () => ['stucco', col.clone().offsetHSL(0, 0, -0.04 * i), null], 0);
    flat(ctx, o.pts, y, col.clone().offsetHSL(0, 0, 0.03 * i), true, 'stucco');
  }
}

function inPolyFlat(pts, x, z) {
  let c = false;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    if (pts[i + 1] > z !== pts[j + 1] > z && x < ((pts[j] - pts[i]) * (z - pts[i + 1])) / (pts[j + 1] - pts[i + 1]) + pts[i]) c = !c;
  }
  return c;
}

function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const L = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

/** Points every `step` m round a closed outline: [x, z, tx, tz] (the way round there). */
function resample(P, step) {
  const out = [];
  let carry = 0;
  for (let k = 0; k < P.length; k++) {
    const [ax, az] = P[k];
    const [bx, bz] = P[(k + 1) % P.length];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    const tx = (bx - ax) / L;
    const tz = (bz - az) / L;
    let d = step - carry;
    while (d <= L) {
      out.push([ax + tx * d, az + tz * d, tx, tz]);
      d += step;
    }
    carry = L - (d - step);
  }
  return out;
}

// ---------------------------------------- the Outer Circle's outer side

/**
 * Along the Outer Circle's outer side where the map has no building: what
 * the drive shows there (0:38-0:53, 2:05-2:55, 5:20-5:46) is big old trees
 * in the compounds behind the footpath and low plastered walls along it, a
 * single-storey shed here and there (those are on the map), not more of
 * CP's blocks. The footpath's own row of trees comes with the street
 * (vegetation.js); this adds the row behind it and the low wall, only where
 * nothing on the map stands (a building, its own compound wall or fence).
 */
function outerVerge(ctx) {
  const { world, track, rnd, cb, geo } = ctx;
  const zone = track.zones.find((z) => z.kind === 'cpcOuter');
  if (!zone) return;
  let len = zone.s1 - zone.s0;
  if (len < 0) len += track.length;
  const fr = {};
  const wallD = CROSS.walkEnd + 0.5;
  const WALL = C('#ece6d6');
  const COPING = C('#d2c9b5');
  // (the map's own walls and fences are built by delhi.js: no second wall beside one)
  const mapped = (x, z) => (geo.barriers || []).some((b) => {
    for (let k = 0; k + 3 < b.pts.length; k += 2) if (segDist(x, z, b.pts[k], b.pts[k + 1], b.pts[k + 2], b.pts[k + 3]) < 5) return true;
    return false;
  });
  let nextTree = 3 + rnd() * 6;
  for (let s = 2; s < len - 2; s += 2.5) {
    const sAbs = zone.s0 + s;
    if (track.mouth?.[track.indexAt(sAbs)] & 1) continue; // (a street opening)
    track.frameAt(sAbs, fr);
    // (the outer side is the left: the lap runs clockwise)
    const P = (d) => [fr.x - fr.rx * d, fr.z - fr.rz * d];
    const ry = Math.atan2(fr.tx, fr.tz);
    // the low wall at the back of the footpath, 1.2 m, its coping
    const [wx, wz] = P(wallD);
    if (!ctx.onRoad(wx, wz, 0.4) && world.occ.get(wx, wz) < 2 && world.occ.get(...P(wallD + 2.5)) < 3 && !mapped(wx, wz)) {
      const B = cb.get(wx, wz, 'plain');
      B.box(wx, 0.6, wz, 0.3, 1.2, 2.55, ry, WALL);
      B.box(wx, 1.26, wz, 0.42, 0.12, 2.55, ry, COPING, { faces: '+x-x+y+z-z' });
      world.solids?.pole(wx, wz, 0.3);
    }
    // the big trees behind it (neem, peepal), 12-18 m
    if (s >= nextTree) {
      const [tx, tz] = P(wallD + 3.5 + rnd() * 4);
      // (clear of every stretch of the road: at a corner another one comes close)
      if (!ctx.onRoad(tx, tz, 3) && world.occ.get(tx, tz) < 2 && world.occ.get(tx + 2.5, tz) < 3 && world.occ.get(tx - 2.5, tz) < 3 && world.occ.get(tx, tz + 2.5) < 3 && world.occ.get(tx, tz - 2.5) < 3) {
        world.treeRequests.push({ x: tx, z: tz, type: rnd() < 0.45 ? 'peepal' : 'round', lawn: true });
        world.occ.markCircle(tx, tz, 2.5, 2);
      }
      nextTree = s + 8 + rnd() * 5;
    }
  }
}

// ------------------------------------------------ every other building round CP

// heights (floors) for the map's named buildings whose floors it doesn't
// have, as the drive shows them
const FLOORS = { 'Kailash Building': 26, 'Oriental Building': 4, 'VFS Global': 7, 'Janpath Bhawan': 6, 'Super Bazar': 2, 'Super Bazar Compound': 2, 'Barakhamba Road Fire Station': 3, 'Mayur Bhawan': 4 };
// heights (m) where the map's floors would build them wrong (floors x 3.5 m),
// from the buildings' own records and the drive: Gopaldas Bhawan is 80.7 m
// (20 floors of 4 m), Statesman House 72 m (17 floors), Jeevan Bharti 45 m,
// the Regal Building three tall storeys, the mosque on the Outer Circle's
// west side one (refs: 2026-11-13 CP research)
const HEIGHTS = { 'Gopaldas Bhawan': 80.7, 'Statesman House': 72, 'Jeevan Bharti': 45, 'Regal Building': 15, 'Masjid Abdus Salam': 5.5 };
// buildings the map has no name for, by where they stand (real metres, the
// outline's middle within 20 m): the long colonnaded block on the Outer
// Circle between Sansad Marg and Baba Kharak Singh Marg (OSM way 103176783)
const NAMED_AT = [[14380, -17745, 'Regal Building']];
// the towers that make CP's skyline, in their own colours
const LOOKS = {
  // buff sandstone, small windows, the tall recess toward CP, balconies round its top
  'Statesman House': { key: 'concrete', col: C('#c8ac8b'), statesman: true },
  'Jeevan Bharti': { key: 'glass', col: C('#8a3b2c'), frame: C('#9c4a36') }, // (LIC: dark red glass in a granite frame)
  // every floor a dark glass ribbon between white bands that stand out from it, no window grid
  'Gopaldas Bhawan': { key: 'plain', col: C('#3d4148'), ribbons: { floor: 4, band: 1.7, col: C('#e9e9e6') } },
  'New Delhi House': { key: 'concrete', col: C('#e7dcc8') },
  'Kailash Building': { key: 'concrete', col: C('#e9e6df') },
  'Regal Building': { key: 'colonial', col: C('#f2efe6') },
  // whitewashed, a teal band under its parapet
  'Masjid Abdus Salam': { key: 'plain', col: C('#f4f3ee'), bands: C('#2f8f8a'), bandAt: [4.4] },
};

/**
 * The map's outlines round CP (not the blocks in the rings, nor anything in
 * Central Park): walls to their real height, a flat roof with a parapet.
 */
function realBuildings(ctx, rings) {
  const { world, track, geo, cb, rnd } = ctx;
  const occ = world.occ;
  if (!geo.buildings) return;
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
    if (area < 25 || b.kind === 'roof' || b.kind === 'toilets' || b.kind === 'shed') continue;
    // (the rings are built from the roads, and the park is the park)
    if (rings) {
      const a = bearingOf(x, z);
      const r = Math.hypot(x, z);
      if (r < radiusAt(rings.outer, a) - 6) continue;
    }
    // nothing on the race road or its footpath: an outline that reaches into
    // it (the map is a few metres out here and there) is moved back off it;
    // one that sits on another structure (a block, a pump, a gate) is left out
    const nearest = world.trackGrid.nearest(x, z, {});
    if (nearest) {
      let into = 0;
      for (let k = 0; k < n; k++) {
        const m = world.trackGrid.nearest(P[k * 2], P[k * 2 + 1], {});
        if (m) into = Math.max(into, CROSS.walkEnd + 0.5 - m.dist);
      }
      if (into > 6) continue;
      if (into > 0) {
        // away from the road: along the road's right vector, to the outline's side
        const i = nearest.i;
        const sgn = nearest.d < 0 ? -1 : 1;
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
    let blocked = false;
    for (let k = 0; k < n && !blocked; k++) if (occ.get(P[k * 2], P[k * 2 + 1]) >= 3) blocked = true;
    if (blocked || occ.get(x, z) >= 3) continue;
    const name = b.name || namedAt(track, x, z);
    // (a small outline the map gives no floors is a shed, a kiosk, a guard room: one storey)
    const floors = b.levels > 0 ? b.levels : FLOORS[name] ?? (area > 2500 ? 5 : area > 900 ? 4 : area > 300 ? 3 : area > 150 ? 2 : 1) + (area > 150 ? Math.floor(rnd() * 2) : 0);
    const h = HEIGHTS[name] ?? (b.height > 0 ? b.height : floors * 3.5 + 1);
    const look = LOOKS[name];
    const tall = h > 22;
    const key = look?.key || (tall ? 'concrete' : 'colonial');
    const col = look?.col || (tall ? C(['#e8e2d6', '#dcd6cc', '#ece7dc', '#d9d2c3'][Math.floor(rnd() * 4)]) : C(['#f2efe6', '#ebe4d4', '#f4f1ea'][Math.floor(rnd() * 3)]));
    const tile = FACADE_TILE[key] || FACADE_TILE.concrete;
    prismOf(cb, P, h, key, col, tile, rnd());
    if (look?.bands) for (const y of look.bandAt || []) ringBand(cb, P, y, 0.55, look.bands);
    if (look?.frame) for (let y = 3.5; y < h; y += 7) ringBand(cb, P, y, 0.9, look.frame);
    // (the white bands: the floor slab and the sill wall under each ribbon of glass)
    if (look?.ribbons) for (let y = 0; y < h - 1; y += look.ribbons.floor) ringBand(cb, P, y + look.ribbons.band / 2, look.ribbons.band, look.ribbons.col, 0.3);
    if (look?.statesman) statesmanHouse(cb, P, h, look.col);
    // the parapet round the roof
    ringBand(cb, P, h + 0.45, 0.9, col.clone().multiplyScalar(0.92), 0.15);
    const ring = [];
    for (let k = 0; k < n; k++) ring.push([P[k * 2], P[k * 2 + 1]]);
    markPoly(world, ring);
    world.landmarks.push({ name: name || 'building', x, z });
  }
}

/** The name of an outline the map leaves unnamed (NAMED_AT), from where it stands. */
function namedAt(track, x, z) {
  const [ox, oz] = track.layout.geo.origin;
  const sc = track.layout.geo.scale;
  for (const [rx, rz, name] of NAMED_AT) if (Math.hypot((rx - ox) * sc - x, (rz - oz) * sc - z) < 20) return name;
  return null;
}

/** Walls round an outline (flat [x, z, ...]) to height h, and its roof. */
function prismOf(cb, P, h, key, col, tile, uOff) {
  const n = P.length / 2;
  // (wound so the walls face out)
  let area = 0;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    area += P[k * 2] * P[j * 2 + 1] - P[j * 2] * P[k * 2 + 1];
  }
  // (a quad's face points to the right of its bottom edge's direction, on a
  // north-up map: walked anticlockwise, which is a negative area in (x, z),
  // the walls face out)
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
  // the roof: the outline triangulated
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
  const roof = col.clone().multiplyScalar(0.82);
  for (const [a, b2, c] of tris) {
    const pa = contour[a];
    const pb = contour[b2];
    const pc = contour[c];
    // facing up
    const up = (pb.x - pa.x) * (pc.y - pa.y) - (pc.x - pa.x) * (pb.y - pa.y) < 0;
    const [q0, q1] = up ? [pb, pc] : [pc, pb];
    R.note();
    const base = R.count;
    R.vert(pa.x, h, pa.y, 0, 1, 0, 0, 0, roof);
    R.vert(q0.x, h, q0.y, 0, 1, 0, 0, 0, roof);
    R.vert(q1.x, h, q1.y, 0, 1, 0, 0, 0, roof);
    R.idx.push(base, base + 1, base + 2);
  }
}

/** A band round an outline at height y (a floor's slab edge, a parapet), standing `out` proud. */
function ringBand(cb, P, y, th, col, out = 0.08, key = 'plain') {
  const n = P.length / 2;
  let area = 0;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    area += P[k * 2] * P[j * 2 + 1] - P[j * 2] * P[k * 2 + 1];
  }
  const s = area > 0 ? 1 : -1;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    const ax = P[k * 2];
    const az = P[k * 2 + 1];
    const bx = P[j * 2];
    const bz = P[j * 2 + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.3) continue;
    // outward normal of this edge
    const nx = (s * (bz - az)) / L;
    const nz = (-s * (bx - ax)) / L;
    const mx = (ax + bx) / 2 + nx * out;
    const mz = (az + bz) / 2 + nz * out;
    cb.get(mx, mz, key).box(mx, y, mz, L + out * 2, th, out * 2 + 0.05, Math.atan2(nx, nz), col, { faces: '+z+y-y' });
  }
}

/**
 * Statesman House as the drive shows it (5:20, 18:20): a drum of buff
 * sandstone with small windows, cut by one tall recess that faces CP (dark,
 * set back between two piers) up to a deep curved hood two thirds of the way
 * up where the building's name runs; above it the windows go on, and the
 * top floors have curved balconies right round.
 */
function statesmanHouse(cb, P, h, col) {
  const n = P.length / 2;
  let x = 0;
  let z = 0;
  for (let k = 0; k < n; k++) {
    x += P[k * 2];
    z += P[k * 2 + 1];
  }
  x /= n;
  z /= n;
  // toward CP's centre (the game's origin on this track)
  const L = Math.hypot(x, z) || 1;
  const ux = -x / L;
  const uz = -z / L;
  // where the outline is, that way: the nearest crossing of a ray from the middle
  let face = 0;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    const ax = P[k * 2] - x;
    const az = P[k * 2 + 1] - z;
    const ex = P[j * 2] - x - ax;
    const ez = P[j * 2 + 1] - z - az;
    const den = ux * ez - uz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = (ax * ez - az * ex) / den;
    const v = (ax * uz - az * ux) / den;
    if (t > 0 && v >= 0 && v <= 1) face = Math.max(face, t);
  }
  if (!face) return;
  const ry = Math.atan2(ux, uz);
  const tx = uz;
  const tz = -ux;
  const at = (d, o) => [x + ux * d + tx * o, z + uz * d + tz * o];
  const top = h * 0.66;
  const B = cb.get(x, z, 'concrete');
  const S = cb.get(x, z, 'plain');
  const REVEAL = C('#9c8268');
  // the recess: its back wall, darker, between two piers that stand a metre
  // out of the drum (the drum itself is solid: the piers make it read as set back)
  const [rx, rz] = at(face + 0.1, 0);
  B.box(rx, (top - 4) / 2 + 4, rz, 11, top - 4, 0.2, ry, C('#4f453c'), { faces: '+z', tile: FACADE_TILE.concrete });
  for (const o of [-1, 1]) {
    const [px, pz] = at(face - 0.2, o * 6.6);
    B.box(px, top / 2 + 2, pz, 2.2, top + 4, 2.4, ry, col.clone().multiplyScalar(1.1), { faces: '+x-x+z' });
  }
  // the hood over it: a deep curved band with the name, a darker soffit
  const [hx, hz] = at(face + 0.4, 0);
  S.box(hx, top + 1.4, hz, 15.6, 2.8, 3.4, ry, col.clone().multiplyScalar(1.15), { faces: '+x-x+z+y' });
  S.box(hx, top - 0.02, hz, 15.4, 0.06, 3.3, ry, REVEAL.clone().multiplyScalar(0.6), { faces: '-y' });
  // the entrance at its foot, under a canopy
  const [ex, ez] = at(face + 1.6, 0);
  S.box(ex, 4.4, ez, 12, 0.5, 3.4, ry, col.clone().multiplyScalar(1.04));
  // the top floors: curved balconies all the way round
  for (let k = 1; k <= 4; k++) ringBand(cb, P, h - k * 3.6 + 0.6, 1.1, col.clone().multiplyScalar(1.05 - k * 0.02), 0.9);
}
