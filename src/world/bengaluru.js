import * as THREE from 'three';
import { noteFront } from './hqDressing.js';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { FACADE_TILE, mulberry32 } from './textures.js';
import { addSignQuad, blrShopKey, BLR_SHOPS } from './signs.js';
import { CROSS } from '../track/roadMesh.js';
import { TrackGrid } from './streets.js';
import { Occupancy } from './occupancy.js';
import { viaduct, Trains, Path } from './metro.js';
import { prismOf, ringBand, edgesOf, inside, edgeDist, markBuilding, markStructure } from './mumbai.js';
import { streetDetail, streetFinish, facadeAt, FACADES, reviewTrack } from './indiranagarStreet.js';

/**
 * Indiranagar, Bengaluru, at 1:1 (layout.bengaluru: the track indiranagar),
 * from the real map (OpenStreetMap) and drives along it (2024-26):
 *
 *  - the Purple Line (Namma Metro's Reach 1) on its real line: along CMH
 *    Road's median, swinging north over the 100 Feet Road junction and up
 *    100 Feet Road, west towards Halasuru; its fluted cream columns, the foot
 *    of each painted yellow ochre, flaring into a trumpet of a cap under a
 *    smooth box girder; six-car trains with the purple band;
 *  - Indiranagar station across the whole of CMH Road (its real outline,
 *    135 by 29.5 m): the concourse over the road on its portal frames, the
 *    side platforms under the aqua barrel roof, the stairs down at its real
 *    entrances, the name in Kannada, English and Hindi;
 *  - every building from its real outline, its floors where the map has
 *    them: 100 Feet Road's glass, brick and cladding over its shops and pubs,
 *    CMH Road's offices under the metro, the bungalows and flats of Double
 *    Road and the streets behind, black water tanks on the roofs;
 *  - what every shop and eatery is (the map's), its front lettered with an
 *    invented name of the same kind;
 *  - the trees: every one the map has, of its species, and the rain-tree
 *    canopy over 100 Feet Road and Double Road;
 *  - CMH Road's median: a striped concrete wall each side, a railing on it,
 *    shrubs between, the metro's columns standing in it;
 *  - BMTC bus shelters at the real stops with their names, road boards
 *    (Kannada over English) at the junctions.
 *
 * Everything put down is marked in the occupancy grid: the props and the
 * trees keep out.
 */
export function buildBengaluru(world) {
  const { track } = world;
  const geo = track.geo;
  if (!geo) return null;
  const cb = new ChunkedBuilder(400);
  const rnd = mulberry32(1537); // (the year Kempe Gowda founded Bengaluru)
  world.trackGrid ||= new TrackGrid(track);
  const group = new THREE.Group();
  group.name = 'bengaluru';
  // the buildings' own outlines (no margin), for the trees planted on purpose
  {
    const o = world.occ;
    world.buildMask = new Occupancy(o.minX, o.minZ, o.minX + o.w * o.cell, o.minZ + o.h * o.cell, 1);
  }
  const ctx = { world, track, geo, cb, rnd, group, lite: world.lite, atlas: world.atlas, crossAt };
  ctx.update = [];
  world.animated.push({ update: (dt, t, camera) => ctx.update.forEach((f) => f(dt, t, camera)) });
  world.piers = [];

  purpleLine(ctx);
  pierSkirts(ctx);
  station(ctx);
  ctx.stationRange = stationRange(ctx);
  // (before the buildings: they keep off it)
  domlurFlyover(ctx);
  skywalk(ctx);
  // the medians, walls, gates, temples, kiosks and boards the captures show (world/indiranagarStreet.js)
  streetDetail(ctx);
  realBuildings(ctx);
  infill(ctx);
  avenueTrees(ctx);
  busShelters(ctx);
  roadBoards(ctx);
  // (last: the bollards keep clear of everything on the footpaths, the paint goes on the asphalt)
  streetFinish(ctx);

  cb.build(
    group,
    {
      plain: world.mats.plain,
      stucco: world.mats.stucco,
      concrete: world.mats.concrete,
      glass: world.mats.glass,
      heroGlass: world.mats.heroGlass,
      shop: world.mats.shop,
      brick: world.mats.brick,
      deco: world.mats.deco,
      colonial: world.mats.colonial,
      gothic: world.mats.gothic,
      paver: world.mats.paver,
      grass: world.mats.grass,
      emissive: world.mats.emissiveVC,
      signBoard: world.signMats.board,
      signToon: world.signMats.toon,
      signCut: world.signMats.cut,
      neon: world.signMats.neon,
    },
    new Set(['plain', 'stucco', 'concrete', 'glass', 'heroGlass', 'shop', 'brick', 'deco', 'colonial', 'gothic'])
  );
  return group;
}

// (Baloo Tamma 2: Baloo 2's Kannada sibling, the face Bengaluru's signs are lettered in)
let kannada = null;
/** Bengaluru's signs are lettered in Kannada: wait for its font before they are drawn (at most 4 s). */
export function loadKannada() {
  if (typeof document === 'undefined' || !document.fonts?.load) return Promise.resolve();
  kannada ||= Promise.race([
    Promise.all(['700 40px "Baloo Tamma 2"', '800 40px "Baloo Tamma 2"'].map((s) => document.fonts.load(s, 'ಇಂದಿರಾನಗರ ಬೆಂಗಳೂರು').catch(() => null))),
    new Promise((r) => setTimeout(r, 4000)),
  ]);
  return kannada;
}

// ------------------------------------------------------------------ numbers

const C = (h) => new THREE.Color(h);
// (how many invented names of each kind of shop the atlas has: signs.js BLR_SHOPS)
const BLR_SHOP_COUNTS = Object.fromEntries(Object.entries(BLR_SHOPS).map(([k, list]) => [k, list.length]));
const FOOT = CROSS.CURB_H; // the footpaths' level
const KERB = CROSS.CURB;

/**
 * The real cross-section at sample i (Track.warpD: each street's own widths):
 * the left footpath's outer edge, the median's two edges and its middle, the
 * other carriageway's and its footpath's (offsets from the centre line,
 * positive to the driver's right).
 */
function crossAt(track, i) {
  const w = (d) => track.warpD(i, d);
  return {
    hw: track.hws[i],
    walkL: w(-CROSS.walkEnd),
    walkR: w(CROSS.walkEnd),
    med0: w(CROSS.HW + KERB),
    med1: w(CROSS.HW + KERB + CROSS.MEDIAN),
    medC: w(CROSS.medianCentre),
    opp0: w(CROSS.oppStart),
    opp1: w(CROSS.oppEnd),
    far: w(CROSS.farWalkEnd),
  };
}

// --------------------------------------------------------------- the metro

// Namma Metro's Reach 1 (the drives' close-ups, 2024 and 2026): a fluted
// cream column, about 1.9 m across, its foot painted yellow ochre, flaring
// into a trumpet of a cap under the box girder; the deck about 11.6 m up
const METRO = {
  h: 11.6,
  colR: 0.95,
  every: 27,
  first: 9,
  colors: { concrete: C('#d6cebf'), concreteDark: C('#b5ad9f'), deck: C('#6b696d'), column: C('#ddd1b9'), cap: C('#d9cebb') },
  footBand: { h: 2.6, color: C('#d4a237') },
};

/** A fluted column 1 m tall (y -0.5..0.5) of radius r: 24 ribs. */
function flutedColumn(r) {
  const n = 48;
  const shape = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const rr = k % 2 ? r * 0.93 : r;
    shape.push(new THREE.Vector2(Math.cos(a) * rr, Math.sin(a) * rr));
  }
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(shape), { depth: 1, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -0.5, 0);
  g.computeVertexNormals();
  return g;
}

/** The trumpet of a cap: from the column's radius up to the girder's width (across the line, x), 1.5 m tall. */
function flaredCap(r) {
  const pts = [];
  for (let k = 0; k <= 6; k++) {
    const t = k / 6;
    // (a smooth flare, steepening towards the top)
    pts.push(new THREE.Vector2(r * 1.02 + (2.25 - r) * t * t, t * 1.5));
  }
  const g = new THREE.LatheGeometry(pts, 22);
  g.scale(1.55, 1, 1); // (wider across the line than along it)
  return g;
}

/**
 * One line from the map's runs of it: pieces joined end to end, the longest
 * chain. (The map draws each of the two tracks as its own run: a piece lying
 * along rails the chain already has is the other track, and is left out, or
 * the line would run out and back along itself.)
 */
function chainRuns(runs) {
  const pieces = runs.filter((r) => r.length > 1).map((r) => r.slice());
  if (!pieces.length) return [];
  pieces.sort((a, b) => lengthOf(b) - lengthOf(a));
  let chain = pieces.shift();
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 26;
  // how far a point is from the chain so far
  const off = (p) => {
    let best = Infinity;
    for (let k = 1; k < chain.length; k++) {
      const [ax, az] = chain[k - 1];
      const dx = chain[k][0] - ax;
      const dz = chain[k][1] - az;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(p[0] - ax - dx * t, p[1] - az - dz * t));
    }
    return best;
  };
  for (let grew = true; grew; ) {
    grew = false;
    for (let k = 0; k < pieces.length; k++) {
      const p = pieces[k];
      // (alongside rails already in the chain: the other track)
      if (off(p[Math.floor(p.length / 2)]) < 9 || (p.length > 2 && off(p[1]) < 9 && off(p[p.length - 2]) < 9)) {
        pieces.splice(k, 1);
        grew = true;
        break;
      }
      const head = chain[0];
      const tail = chain[chain.length - 1];
      let add = null;
      if (near(tail, p[0])) add = () => (chain = chain.concat(p.slice(1)));
      else if (near(tail, p[p.length - 1])) add = () => (chain = chain.concat(p.slice(0, -1).reverse()));
      else if (near(head, p[p.length - 1])) add = () => (chain = p.slice(0, -1).concat(chain));
      else if (near(head, p[0])) add = () => (chain = p.slice(1).reverse().concat(chain));
      if (add) {
        add();
        pieces.splice(k, 1);
        grew = true;
        break;
      }
    }
  }
  return chain;
}

function lengthOf(run) {
  let L = 0;
  for (let k = 1; k < run.length; k++) L += Math.hypot(run[k][0] - run[k - 1][0], run[k][1] - run[k - 1][1]);
  return L;
}

/** Points every `step` m along a polyline, then lightly smoothed (the map's kinks out, its line kept). */
function resample(line, step) {
  const out = [];
  for (let k = 1; k < line.length; k++) {
    const [ax, az] = line[k - 1];
    const [bx, bz] = line[k];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / step));
    for (let j = 0; j < n; j++) out.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n]);
  }
  out.push(line[line.length - 1]);
  for (let pass = 0; pass < 3; pass++) {
    for (let k = 2; k < out.length - 2; k++) {
      out[k] = [(out[k - 2][0] + out[k - 1][0] + out[k][0] + out[k + 1][0] + out[k + 2][0]) / 5, (out[k - 2][1] + out[k - 1][1] + out[k][1] + out[k + 1][1] + out[k + 2][1]) / 5];
    }
  }
  return out;
}

/**
 * The Purple Line from the map: its viaduct on Namma Metro's columns, the
 * trains on it. world.metroPath: the line (the station stands on it).
 */
function purpleLine(ctx) {
  const { world, geo, group } = ctx;
  const runs = (geo.rail || []).filter((r) => r.line === 'purple' && !r.tunnel).map((r) => {
    const P = [];
    for (let k = 0; k < r.pts.length; k += 2) P.push([r.pts[k], r.pts[k + 1]]);
    return P;
  });
  const line = chainRuns(runs);
  if (line.length < 2) return;
  // only as far as can be seen from the lap: west towards Halasuru, north up 100 Feet Road
  const bb = ctx.track.layout.cityBounds;
  const keep = ([x, z]) => x > bb.minX - 520 && x < bb.maxX + 220 && z > bb.minZ - 560 && z < bb.maxZ;
  let best = [];
  let cur = [];
  for (const p of resample(line, 3)) {
    if (keep(p)) cur.push(p);
    else {
      if (cur.length > best.length) best = cur;
      cur = [];
    }
  }
  if (cur.length > best.length) best = cur;
  if (best.length < 10) return;
  const pts = best.map(([x, z]) => new THREE.Vector3(x, METRO.h, z));
  const vcb = new ChunkedBuilder(200);
  // (Namma Metro runs on a third rail: no masts, no overhead wires; through
  // Indiranagar station the station's own deck carries the track)
  const sb = stationBox(ctx);
  // the line climbs to the station: level at its platforms' track for
  // ST.flat past either face, then down to METRO.h over ST.ramp (at most
  // about 3.5%); the 2026 captures from CMH Road put the girders that run into
  // its east face a good 2 m over the railing there
  if (sb) {
    const flat = new Path(pts);
    let uLo = Infinity;
    let uHi = -Infinity;
    pts.forEach((p, k) => {
      if (Math.abs(sb.across(p.x, p.z)) < sb.W && Math.abs(sb.along(p.x, p.z)) <= sb.conLen / 2) {
        uLo = Math.min(uLo, flat.cum[k]);
        uHi = Math.max(uHi, flat.cum[k]);
      }
    });
    if (uLo < uHi) {
      pts.forEach((p, k) => {
        const past = Math.max(0, uLo - flat.cum[k], flat.cum[k] - uHi);
        const t = Math.min(1, Math.max(0, (past - ST.flat) / ST.ramp));
        p.y = METRO.h + (ST.track - METRO.h) * (1 - t * t * (3 - 2 * t));
      });
    }
  }
  const stP = sb ? stationPierSpot(ctx, sb, pts) : null;
  ctx.stPier = stP;
  // (no column where the start's gantry stands in the median: the viaduct moves it along)
  world.noPier = (x, z) => {
    const nr = world.trackGrid.nearest(x, z, {});
    return !!nr && nr.dist < 12 && Math.abs(ctx.track.deltaS(nr.i * ctx.track.ds, 1.5)) < 5;
  };
  const skip = (x, z, pier) => {
    if (!sb || Math.abs(sb.across(x, z)) > sb.W / 2 + 3) return false;
    const al = sb.along(x, z);
    if (Math.abs(al) < sb.conLen / 2 + (pier ? 4 : -1)) return true;
    // (the last span into the lap's face is the station pier's: stationApproach)
    return !pier && !!stP && al * stP.e > sb.conLen / 2 - 1 && al * stP.e < sb.conLen / 2 + ST.pierOut;
  };
  const path = viaduct(world, vcb, group, pts, { ...METRO, colGeo: flutedColumn(METRO.colR), capGeo: flaredCap(METRO.colR), wires: false, footBand: (P) => pierPaint(ctx, P.x, P.z).band, skip, pierAt: (P, r) => pierAt(ctx, P, r) });
  world.metroPath = path;
  ctx.metroPath = path;
  stationApproach(ctx, sb, vcb);
  vcb.build(group, { plain: world.mats.plain, glass: world.mats.glass, emissive: world.mats.emissiveVC, signBoard: world.signMats.board }, new Set(['plain', 'glass']));
  // the pier numbers BMRCL paints on every column (the brewpub on 100 Feet
  // Road gives its address by the one in front of it: Pillar 62)
  pierNumbers(ctx);
  // the trains: six cars, stainless steel, the purple band along the windows
  const stops = [];
  const st = stationSpot(ctx);
  if (st) stops.push(path.nearestU(st.x, st.z));
  const trains = new Trains(path, stops, mulberry32(2011), { h: METRO.h, cars: 6, carLen: 21, colors: ['#9b2a72', '#9b2a72'], body: '#cfd3d8', stripeY: 1.2, stripeH: 0.36 });
  group.add(trains.group);
  world.animated.push(trains);
}

/**
 * Whether one of the viaduct's columns may stand at P (radius r): never on a
 * carriageway or in a gap in the median, by each street's real widths
 * (Track.warpD; metro.js's own test knows only the default cross-section,
 * and so found no room on CMH Road, where the real columns stand in the
 * planted median every 25 to 30 m); over a median wide enough for it, moved
 * into its middle.
 */
function pierAt(ctx, P, r) {
  const { world, track } = ctx;
  // (none within 36 m of the station's pier: from the captures, the span
  // in to it from the east is a long one, nothing between it and the one
  // behind the camera 39 m out; none crowding one already standing)
  const sp = ctx.stPier;
  if (sp && Math.hypot(P.x - sp.x, P.z - sp.z) < 36) return false;
  if ((world.piers || []).some(([x, z]) => Math.hypot(P.x - x, P.z - z) < 20)) return false;
  const nr = world.trackGrid.nearest(P.x, P.z, {});
  if (!nr || nr.dist > 30) return true;
  const i = nr.i;
  const fr = track.frameAt(i * track.ds, {});
  const cr = crossAt(track, i);
  let d = (P.x - fr.x) * fr.rx + (P.z - fr.z) * fr.rz;
  const divided = !!track.divided?.[i];
  const cut = !!track.medianCut?.[i];
  if (divided && !cut && Math.abs(d - cr.medC) < 2.5 && cr.med1 - cr.med0 >= 2 * r - 0.2) {
    P.x += fr.rx * (cr.medC - d);
    P.z += fr.rz * (cr.medC - d);
    d = cr.medC;
  }
  // (nor in a gap in the median at a crossroads: layout.openings, the chevrons' rows)
  const L = track.length;
  const sP = i * track.ds;
  if ((track.openings || []).some((o) => {
    const t = (((sP - o.s) % L) + L) % L;
    return t < o.n * track.ds + r + 1 || t > L - r - 1;
  })) return false;
  // (nor in a junction, where the side streets come in: everything built here is solid)
  if ((track.junctions || []).some((j) => {
    const t = (((sP - j.s) % L) + L) % L;
    return Math.min(t, L - t) < (j.span ?? 10) + r + 1; // (span: its half-width along the lap)
  })) return false;
  const lo = d - r - 0.15;
  const hi = d + r + 0.15;
  const over = (a, b) => hi > Math.min(a, b) && lo < Math.max(a, b);
  if (over(track.warpD(i, -CROSS.HW), track.warpD(i, CROSS.HW))) return false;
  // (the other carriageway, divided or not)
  if (over(divided ? cr.opp0 : track.warpD(i, CROSS.HW), cr.opp1)) return false;
  if (cut && over(cr.med0, cr.med1)) return false;
  return true;
}

/**
 * Where the station's own pier stands (the captures: in the median, about
 * 19 m out in front of the face the lap comes at): { x, z, y: the deck's top
 * there, e: that face's side of the box (sb.along's sign), ac: the line's
 * offset across the box there }, or null.
 */
function stationPierSpot(ctx, sb, pts) {
  const { world, track } = ctx;
  const f0 = track.frameAt(0, {});
  const e = Math.sign(sb.along(f0.x, f0.z)) || -1;
  const target = e * (sb.conLen / 2 + ST.pierOut);
  let best = null;
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k];
    const b = pts[k + 1];
    if (Math.abs(sb.across(a.x, a.z)) > sb.W) continue;
    const la = sb.along(a.x, a.z) - target;
    const lb = sb.along(b.x, b.z) - target;
    if (la * lb > 0) continue;
    const t = la / (la - lb || 1);
    best = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t };
    break;
  }
  if (!best) return null;
  best.e = e;
  best.ac = sb.across(best.x, best.z);
  // (the column in the median's middle)
  const nr = world.trackGrid.nearest(best.x, best.z, {});
  if (nr) {
    const fr = track.frameAt(nr.i * track.ds, {});
    const cr = crossAt(track, nr.i);
    const d = (best.x - fr.x) * fr.rx + (best.z - fr.z) * fr.rz;
    if (Math.abs(d - cr.medC) < 2.5) {
      best.x += fr.rx * (cr.medC - d);
      best.z += fr.rz * (cr.medC - d);
    }
  }
  return best;
}

/**
 * The station's pier and the last span from it into the lap's face (the
 * 2026 captures from CMH Road): a heavier fluted column, painted as its
 * neighbours, its trumpet flaring out to a hammerhead cap with chamfered
 * corners; on it four I-girders under the deck slab, parapets either side,
 * running in over the station's railing into the wall behind it.
 */
function stationApproach(ctx, sb, vcb) {
  const { world } = ctx;
  const P = ctx.stPier;
  if (!sb || !P) return;
  const { tx, tz, ry } = sb;
  const e = P.e;
  const R = 1.1;
  const FLARE = 9.2; // the column's trumpet from here
  const CAP0 = 10.95; // the cap from here
  const GB = 12.9; // the girders' soffit
  const CAP1 = GB - 0.15; // (bearings between)
  const TOP = P.y; // the deck's top
  const SLAB = 0.3;
  const conc = METRO.colors.concrete;
  const dark = METRO.colors.concreteDark;
  const paint = pierPaint(ctx, P.x, P.z).band;
  const colColor = paint ? paint.color : METRO.colors.column;
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
  const b = vcb.get(P.x, P.z, 'plain');
  // the column and its trumpet (wider across the line than along it)
  const col = flutedColumn(R);
  b.addGeometry(col, new THREE.Matrix4().compose(new THREE.Vector3(P.x, FLARE / 2, P.z), q, new THREE.Vector3(1, FLARE, 1)), colColor);
  col.dispose();
  {
    const pts = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      pts.push(new THREE.Vector2(R * 1.0 + (2.05 - R) * t * t, t * (CAP0 - FLARE)));
    }
    const g = new THREE.LatheGeometry(pts, 28);
    g.scale(1.2, 1, 0.62);
    b.addGeometry(g, new THREE.Matrix4().compose(new THREE.Vector3(P.x, FLARE, P.z), q, new THREE.Vector3(1, 1, 1)), colColor);
    g.dispose();
  }
  // the hammerhead: across the line, its lower corners cut away
  {
    const sh = new THREE.Shape();
    sh.moveTo(-2.35, 0);
    sh.lineTo(2.35, 0);
    sh.lineTo(3.0, 0.55);
    sh.lineTo(3.0, CAP1 - CAP0);
    sh.lineTo(-3.0, CAP1 - CAP0);
    sh.lineTo(-3.0, 0.55);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 2.8, bevelEnabled: false });
    g.translate(0, 0, -1.4);
    // (shape x across the line: turned by ry, local z runs along it)
    b.addGeometry(g, new THREE.Matrix4().compose(new THREE.Vector3(P.x, CAP0, P.z), q, new THREE.Vector3(1, 1, 1)), C('#cdc6b9'));
    g.dispose();
  }
  world.piers?.push([P.x, P.z, R]);
  world.occ.markCircle(P.x, P.z, 3, 2);
  world.clear.markRect(P.x, P.z, 7, 3.2, ry, -1, TOP + 1.5);
  // the span: from the cap's middle in to the wall behind the face's railing
  const a0 = sb.along(P.x, P.z);
  // (in through the wall's foot to the station's own slab: no gap between)
  const a1 = e * (sb.conLen / 2 - ST.setBack - 0.6);
  const len = Math.abs(a1 - a0);
  const am = (a0 + a1) / 2;
  const ac = P.ac;
  const at = (al, acr) => [sb.cx + tx * al - tz * acr, sb.cz + tz * al + tx * acr];
  const box = (acr, y, w, h, col2, al = am, l = len) => {
    const [x, z] = at(al, acr);
    vcb.get(x, z, 'plain').box(x, y, z, w, h, l, ry, col2);
  };
  // (a hair inside the viaduct's own deck, ±4.2 m, where the two overlap over the cap)
  const HALF = 4.15;
  const DT = TOP - 0.03;
  {
    const [x, z] = at(am, ac);
    vcb.get(x, z, 'plain').box(x, DT - SLAB / 2, z, HALF * 2, SLAB, len, ry, conc, { faceColors: { '+y': METRO.colors.deck } });
  }
  for (const sd of [-1, 1]) {
    box(ac + sd * (HALF - 0.15), DT + 0.6, 0.3, 1.2, conc);
    for (const r of [-0.75, 0.75]) box(ac + sd * 1.9 + r, DT + 0.08, 0.12, 0.16, C('#8d9199'));
  }
  // the girders: top flange, web, bottom flange
  for (const g of [-2.75, -0.95, 0.95, 2.75]) {
    box(ac + g, DT - SLAB - 0.1, 0.8, 0.2, dark);
    box(ac + g, (GB + 0.25 + DT - SLAB - 0.2) / 2, 0.22, DT - SLAB - 0.2 - GB - 0.25, dark);
    box(ac + g, GB + 0.125, 0.65, 0.25, dark);
    // (its bearing on the cap)
    box(ac + g, (CAP1 + GB) / 2, 0.6, GB - CAP1, C('#3a3b3e'), a0 + e * 0.6, 0.6);
  }
  // the diaphragm over the cap, between the girders
  box(ac, (GB + DT - SLAB) / 2, 6.0, DT - SLAB - GB, conc, a0, 0.35);
  {
    const [x, z] = at(am, ac);
    world.clear.markRect(x, z, HALF * 2 + 0.6, len, ry, GB, TOP + 6.5);
  }
}

/**
 * How a column of the viaduct beside the lap is painted (the 2026 captures):
 * from the 100 Feet Road junction to the station, mustard all the way up,
 * blue dots and a zig-zag round its foot; past the station along CMH Road,
 * bare pale concrete; the one at the Double Road junction, an orange wrap
 * round its foot. Elsewhere the drives' yellow ochre foot. Returns
 * { band: the paint up it (metro.js footBand), skirt: the atlas band round
 * its foot or null }.
 */
function pierPaint(ctx, x, z) {
  const { world, track } = ctx;
  const m = track.layout.marks;
  const nr = world.trackGrid.nearest(x, z, {});
  const s = nr && nr.dist < 30 ? nr.i * track.ds : null;
  const st = stationRange(ctx);
  const sJ = track.cpS[m.cmhDouble];
  if (s == null || !st) return { band: METRO.footBand, skirt: null };
  // (s ranges that may run over the start line: the grid is on CMH Road)
  if (track.inRange(s, track.cpS[m.cmhIn], st[0])) return { band: { h: Infinity, color: C('#d99a2b') }, skirt: 'blr_pier_dots' };
  if (Math.abs(track.deltaS(sJ, s)) < 14) return { band: { h: 2.6, color: C('#e8862c') }, skirt: null };
  if (track.inRange(s, st[1], sJ)) return { band: null, skirt: null };
  return { band: METRO.footBand, skirt: null };
}

/** Where along the lap the station stands, [s0, s1] (its outline's ends). */
function stationRange(ctx) {
  if (ctx.stationS !== undefined) return ctx.stationS;
  const spot = stationSpot(ctx);
  if (!spot) return (ctx.stationS = null);
  let s0 = Infinity;
  let s1 = -Infinity;
  const near = {};
  const ref = spot.i * ctx.track.ds;
  for (let k = 0; k < spot.P.length; k += 2) {
    const nr = ctx.world.trackGrid.nearest(spot.P[k], spot.P[k + 1], near);
    if (!nr) continue;
    const s = ref + ctx.track.deltaS(ref, nr.i * ctx.track.ds);
    s0 = Math.min(s0, s);
    s1 = Math.max(s1, s);
  }
  return (ctx.stationS = s0 < s1 ? [s0, s1] : null);
}

/** The painted skirts round the columns' feet where the captures show them (pierPaint). */
function pierSkirts(ctx) {
  const { world, cb, atlas } = ctx;
  const band = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true);
  for (const [x, z, r] of world.piers || []) {
    const { skirt } = pierPaint(ctx, x, z);
    if (!skirt || !atlas.items.has(skirt)) continue;
    const [u0, v0, u1, v1] = atlas.get(skirt).uv;
    const R = r * 1.05; // (clear of the flutes' crests by 5 cm: closer flickers from afar)
    cb.get(x, z, 'signCut').addGeometry(band, new THREE.Matrix4().compose(new THREE.Vector3(x, 1.25, z), new THREE.Quaternion(), new THREE.Vector3(R, 2.5, R)), new THREE.Color(1, 1, 1), [u1 - u0, v1 - v0], [u0, v0]);
  }
  band.dispose();
}

/** Every column's number, stencilled in black on a white panel facing the road (the one nearest the brewpub: 62). */
function pierNumbers(ctx) {
  const { world, cb, atlas, geo } = ctx;
  const piers = world.piers || [];
  if (!piers.length || !atlas.items.has('pier_62')) return;
  // the brewpub's building (the map's: 'Toit', a real brand: never named in the game), else the column nearest the junction
  const pub = (geo.places || []).find((p) => p.kind === 'pub' && /^toit$/i.test(p.name || ''));
  let ref = 0;
  if (pub) {
    let bd = Infinity;
    piers.forEach(([x, z], k) => {
      const d = Math.hypot(x - pub.x, z - pub.z);
      if (d < bd) [bd, ref] = [d, k];
    });
  }
  // (numbered along the line: the map's order runs west to east, Halasuru towards Swami Vivekananda Road)
  const near = {};
  piers.forEach(([x, z, r], k) => {
    const n = 62 + (k - ref);
    if (n < 1 || !atlas.items.has('pier_' + n)) return;
    const nr = world.trackGrid.nearest(x, z, near);
    // (facing the road it stands beside)
    const face = nr ? Math.atan2(world.track.x[nr.i] - x, world.track.z[nr.i] - z) : 0;
    const ox = x + Math.sin(face) * (r + 0.03);
    const oz = z + Math.cos(face) * (r + 0.03);
    addSignQuad(cb.get(ox, oz, 'signBoard'), atlas.get('pier_' + n), ox, 3.6, oz, 0.62, 0.62 / atlas.get('pier_' + n).aspect, face);
  });
}

/** Where Indiranagar station stands: its outline on the map (a train station's, over CMH Road). */
function stationSpot(ctx) {
  if (ctx.stationAt !== undefined) return ctx.stationAt;
  const v = (ctx.geo.venues || []).filter((v) => v.kind === 'station');
  let best = null;
  for (const s of v) {
    const n = s.pts.length / 2;
    let x = 0;
    let z = 0;
    for (let k = 0; k < n; k++) {
      x += s.pts[k * 2];
      z += s.pts[k * 2 + 1];
    }
    x /= n;
    z /= n;
    const nr = ctx.world.trackGrid.nearest(x, z, {});
    if (nr && nr.dist < 40 && (!best || nr.dist < best.dist)) best = { x, z, P: s.pts, dist: nr.dist, i: nr.i };
  }
  ctx.stationAt = best;
  return best;
}

// Indiranagar station (Wikipedia; the map's outline; a Commons photo of
// the platforms; the 2026 captures from under it and of its east face from
// CMH Road, measured against the game's camera put at the same spots):
// three levels over the road. The concourse's floor 7.4 m up on two rows of
// fluted columns (one in the median, one at the back of the left footpath,
// mustard above a purple skirt with a wavy top and honeycomb dots), its
// soffit flat concrete on girders, a purple fascia and an orange sill along
// its long sides. On the faces the road looks at: a terracotta fascia under
// a cream ledge, the long blue name board on it over the carriageway coming
// in, a dark steel railing along the ledge with the white no-honking board
// on it; the cream wall stands back behind the railing and rises past the
// concourse and the track slab to the platform level, a band of glazing
// there, then the roof, an arch of dark grey-blue sheet with a row of
// skylights down either side, its gable dark with a hexagonal frame in it.
// Two side platforms at the top under it; the line comes in 15 m up (the
// viaduct climbs to it, the last span on four I-girders from the station's
// own pier: stationApproach)
const ST = {
  concourse: 7.4, // the concourse floor's soffit, over the road
  floor: 9.5, // its top: the ledge along the faces
  conTop: 13.0, // the concourse's ceiling, the track slab's underside
  track: 15.0, // the deck's top through the station (the trains' rails)
  platform: 16.0, // the platforms' top
  glazing: 17.3, // the end walls' glazing, from here up to the eaves
  roofEave: 20.4,
  roofRise: 4.5,
  setBack: 1.6, // the faces' wall, behind the ledge and its railing
  sideTop: 12.0, // the entrance blocks' roofs and the link's (stationSides)
  pierOut: 19, // its pier, out in front of the face the lap comes at
  flat: 26, // the line level at the track's height this far past either face,
  ramp: 140, // then down to METRO.h over this
  teal: C('#2f8f8c'),
  aqua: C('#6cc4c0'),
  white: C('#efebe3'),
  cream: C('#e9dfc4'), // (its concrete, the 2026 captures: pale cream, yellow in 2022)
  louvre: C('#c9c3b8'),
  glass: C('#5d7b86'),
  granite: C('#8d8781'),
  purple: C('#6e2b86'),
  terracotta: C('#a95a3f'),
  steel: C('#34383d'),
  cladding: C('#a9adb0'),
  slate: C('#56636c'), // the roof's sheet
  skylight: C('#dfe8ea'),
};

/**
 * Indiranagar station's box: along the road its outline's whole length;
 * across it the main body's width (the outline's arm out to the entrance
 * block on the left, a link at the concourse's level, is not the station).
 * { spot, tx, tz, ry, cx, cz, L, W, conLen, along(x, z), across(x, z) }
 */
function stationBox(ctx) {
  if (ctx.stBox !== undefined) return ctx.stBox;
  const spot = stationSpot(ctx);
  if (!spot) return (ctx.stBox = null);
  const { track } = ctx;
  const tx = track.tx[spot.i];
  const tz = track.tz[spot.i];
  const n = spot.P.length / 2;
  const A = [];
  const B = [];
  for (let k = 0; k < n; k++) {
    const dx = spot.P[k * 2] - spot.x;
    const dz = spot.P[k * 2 + 1] - spot.z;
    A.push(dx * tx + dz * tz);
    B.push(-dx * tz + dz * tx);
  }
  const a0 = Math.min(...A);
  const a1 = Math.max(...A);
  // (its width every 2 m along it: the main body's, the commonest)
  const lo = [];
  const hi = [];
  for (let t = a0 + 1; t < a1 - 1; t += 2) {
    const xs = [];
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n;
      if (A[k] <= t !== A[j] <= t) xs.push(B[k] + ((B[j] - B[k]) * (t - A[k])) / (A[j] - A[k]));
    }
    if (xs.length >= 2) {
      lo.push(Math.min(...xs));
      hi.push(Math.max(...xs));
    }
  }
  const med = (v) => v.slice().sort((p, q) => p - q)[v.length >> 1];
  const w0 = lo.length ? med(lo) : Math.min(...B);
  const w1 = hi.length ? med(hi) : Math.max(...B);
  const cx = spot.x + (tx * (a0 + a1)) / 2 - (tz * (w0 + w1)) / 2;
  const cz = spot.z + (tz * (a0 + a1)) / 2 + (tx * (w0 + w1)) / 2;
  const L = a1 - a0; // ~135 m
  const sb = { spot, tx, tz, ry: Math.atan2(tx, tz), cx, cz, L, W: w1 - w0, conLen: Math.max(52, L - 14) };
  sb.along = (x, z) => (x - cx) * tx + (z - cz) * tz;
  sb.across = (x, z) => -(x - cx) * tz + (z - cz) * tx;
  return (ctx.stBox = sb);
}

function station(ctx) {
  const { world, track, cb, atlas } = ctx;
  const sb = stationBox(ctx);
  if (!sb) return;
  const { spot, tx, tz, ry, cx, cz, W, conLen } = sb;
  ctx.conLen = conLen;
  const at = (along, across, y = 0) => [cx + tx * along + -tz * across, y, cz + tz * along + tx * across];
  const box = (along, across, y, w, h, d, col, key = 'plain', opts) => {
    const [x, , z] = at(along, across);
    cb.get(x, z, key).box(x, y, z, w, h, d, ry + Math.PI / 2, col, opts);
  };
  const LEN = conLen;
  const SET = ST.setBack;
  // (above the concourse floor every level stands back behind the faces'
  // ledges, one flush wall up to the roof)
  const IN = LEN - 2 * SET;
  // (what stands inside stops short of the walls' faces: nothing flush with them to flicker)
  const INB = IN - 0.3;
  const span = W + 0.4;
  // (the end walls open over the tracks, wide enough for a train on either
  // track and the viaduct's parapets: the line runs in through it)
  const GAP = 4.3;
  // ---- the platform level, across the whole body: two side platforms
  // outside the two tracks (the Commons photo of them: granite, a yellow line
  // at the edge, teal steel columns branching up into the roof, the side
  // walls glazed below and louvred above, silver slats)
  const PH = W / 2 - 0.3; // its half-width
  const TC = 1.9; // the tracks' centres (metro.js Trains)
  const P0 = TC + 1.6; // a platform's edge
  const PW = Math.max(3, PH - 0.6 - P0); // its width
  for (const sd of [-1, 1]) {
    box(0, sd * (P0 + PW / 2), (ST.track + ST.platform) / 2, INB, ST.platform - ST.track, PW, ST.granite);
    box(0, sd * (P0 + 0.25), ST.platform + 0.01, INB, 0.02, 0.4, C('#f2c12e'), 'emissive');
    // the side wall: a sill, glazing, then silver louvres up to the eaves
    box(0, sd * (PH - 0.5), ST.platform + 0.5, INB, 1.0, 0.22, ST.cream);
    box(0, sd * (PH - 0.48), ST.platform + 1.9, INB, 1.8, 0.1, ST.glass, 'glass');
    for (let y = ST.platform + 3.0; y < ST.roofEave - 0.1; y += 0.42) box(0, sd * (PH - 0.45 + 0.05 * (Math.round((y - ST.platform) / 0.42) % 2)), y, INB, 0.16, 0.42, ST.louvre, 'plain', { faces: sd < 0 ? '-z+y-y' : '+z+y-y' });
    // the teal steel columns, a branch either way under the roof
    for (let al = -IN / 2 + 4; al <= IN / 2 - 4; al += 9) {
      box(al, sd * (PH - 1.4), (ST.platform + ST.roofEave) / 2, 0.42, ST.roofEave - ST.platform, 0.42, ST.teal);
      box(al, sd * (PH - 2.6), ST.roofEave - 0.3, 0.25, 0.25, 2.6, ST.teal);
    }
  }
  // the track slab over the concourse, the two tracks on it at the deck's
  // height (metro.js leaves the station to us: the viaduct climbs to it)
  box(0, 0, (ST.conTop + ST.track) / 2, INB, ST.track - ST.conTop, W - 1, ST.cream, 'plain', { faceColors: { '-y': C('#e6e1d8') } });
  // (a cornice along the long sides where the concourse meets the slab)
  for (const sd of [-1, 1]) box(0, sd * (span / 2 + 0.05), ST.conTop + 0.2, INB, 0.4, 0.3, ST.cream.clone().multiplyScalar(0.93));
  for (const tr of [-TC, TC]) for (const r of [-0.75, 0.75]) box(0, tr + r, ST.track + 0.08, IN + 1.2, 0.16, 0.12, C('#8d9199'));
  // ---- the roof: an arch of dark grey-blue sheet over the platform level,
  // a row of skylights down either side; out over the ledges at the ends
  {
    const segs = 14;
    const RL = LEN / 2 + 0.6; // (its ends)
    const a = (t) => -PH - 0.8 + t * (2 * PH + 1.6);
    const y = (t) => ST.roofEave + Math.sin(t * Math.PI) * ST.roofRise;
    const b = cb.get(cx, cz, 'plain');
    for (let k = 0; k < segs; k++) {
      const t0 = k / segs;
      const t1 = (k + 1) / segs;
      const p0 = at(-RL, a(t0), y(t0));
      const p1 = at(-RL, a(t1), y(t1));
      const p2 = at(RL, a(t1), y(t1));
      const p3 = at(RL, a(t0), y(t0));
      const sky = k === 3 || k === segs - 4;
      b.quad(p0, p3, p2, p1, undefined, sky ? ST.skylight : ST.slate);
      b.quad(p0, p1, p2, p3, undefined, sky ? C('#aebcc1') : C('#64727a')); // (its underside, the platforms')
      // its edge at either end, a steel fascia round the arch
      for (const e of [-1, 1]) {
        const q0 = at(e * RL, a(t0), y(t0));
        const q1 = at(e * RL, a(t1), y(t1));
        const q2 = at(e * RL, a(t1), y(t1) - 0.4);
        const q3 = at(e * RL, a(t0), y(t0) - 0.4);
        if (e > 0) b.quad(q3, q2, q1, q0, undefined, C('#7f8c94'));
        else b.quad(q2, q3, q0, q1, undefined, C('#7f8c94'));
      }
    }
  }
  // ---- the concourse: its floor over the whole road and both footpaths
  // (the captures from under it: flat concrete on girders along it every
  // 1.2 m and diaphragms across, the purple fascia and orange sill along its
  // long sides); the hall on it behind the ledges; carried on the two rows of
  // columns
  {
    box(0, 0, (ST.concourse + ST.floor) / 2, LEN, ST.floor - ST.concourse, span, ST.cream, 'plain', { faceColors: { '-y': C('#d8d2c7') } });
    box(0, 0, (ST.floor + ST.conTop) / 2, INB, ST.conTop - ST.floor, span, ST.cream);
    // its long sides: a glazed band, the purple fascia over the bottom edge, the orange sill
    for (const e of [-1, 1]) {
      box(0, e * (span / 2 + 0.05), (ST.floor + ST.conTop) / 2 + 0.3, INB - 1.5, 1.6, 0.1, ST.glass, 'glass');
      box(0, e * (span / 2 + 0.1), ST.concourse + 0.55, LEN + 0.2, 0.9, 0.12, ST.purple);
      box(0, e * (span / 2 + 0.14), ST.concourse + 0.06, LEN + 0.3, 0.14, 0.16, C('#e8962c'));
    }
    // its ends, the faces the road looks at (the 2026 captures from CMH
    // Road): the terracotta fascia, a cream band, the ledge; the long blue
    // name board on the fascia over the carriageway coming at it; a dark
    // steel railing along the ledge's edge, the white no-honking board on it;
    // behind, the wall: plain cream, grey cladding up its corners, a window
    // and a box of an air conditioner to one side, then the glazing at the
    // platform level and the dark gable under the roof's arch
    const item = atlas.items.has('st_indiranagar') ? atlas.get('st_indiranagar') : null;
    const horn = atlas.items.has('blr_metro_nohorn') ? atlas.get('blr_metro_nohorn') : null;
    const RAIL = ST.steel;
    const RTOP = ST.floor + 1.15; // the railing's top
    const ARCH = (ac) => ST.roofEave + Math.sin(((ac + PH + 0.8) / (2 * PH + 1.6)) * Math.PI) * ST.roofRise;
    for (const e of [-1, 1]) {
      const face = ry + (e > 0 ? 0 : Math.PI);
      const WA = e * (LEN / 2 - SET); // the wall's plane
      // (the driver's right as they come at it)
      const right = e < 0 ? 1 : -1;
      box(e * (LEN / 2 + 0.06), 0, ST.concourse + 0.475, 0.12, 0.95, span + 0.1, ST.terracotta);
      box(e * (LEN / 2 + 0.175), 0, ST.floor - 0.325, 0.35, 0.65, span + 0.3, ST.cream);
      // the railing: posts, a top rail, three below it
      for (let ac = -span / 2 + 0.15; ac <= span / 2 - 0.1; ac += 1.5) box(e * (LEN / 2 + 0.22), ac, ST.floor + 0.575, 0.06, 1.15, 0.06, RAIL);
      box(e * (LEN / 2 + 0.22), 0, RTOP, 0.08, 0.07, span + 0.2, RAIL);
      for (const y of [ST.floor + 0.12, ST.floor + 0.45, ST.floor + 0.8]) box(e * (LEN / 2 + 0.22), 0, y, 0.035, 0.035, span + 0.2, RAIL);
      // the wall: solid up to the track, then either side of the opening the
      // line runs in through, up to the glazing; grey cladding up its corners
      box(WA - e * 0.3, 0, (ST.floor + ST.track - 0.06) / 2, 0.6, ST.track - 0.06 - ST.floor, span, ST.cream);
      for (const sd of [-1, 1]) box(WA - e * 0.3, sd * (GAP + span / 2) / 2, (ST.track + ST.glazing) / 2, 0.6, ST.glazing - ST.track, span / 2 - GAP, ST.cream);
      for (const sd of [-1, 1]) box(WA + e * 0.2, sd * (span / 2 - 0.45), (ST.floor + ST.roofEave) / 2, 0.4, ST.roofEave - ST.floor, 0.9, ST.cladding);
      // a window, the air conditioner's box under it, a small vent the other side
      box(WA + e * 0.03, right * span * 0.3, ST.floor + 2.4, 0.06, 1.4, 1.5, C('#2f3a40'));
      box(WA + e * 0.05, right * span * 0.3, ST.floor + 3.15, 0.1, 0.1, 1.7, C('#d9d0b8'));
      box(WA + e * 0.2, right * span * 0.12, ST.floor + 1.9, 0.4, 0.6, 0.85, C('#e4e4e0'));
      box(WA + e * 0.03, -right * span * 0.28, ST.floor + 3.6, 0.06, 0.25, 0.25, C('#2f3a40'));
      // the glazing at the platform level, over each platform's end: white
      // frames on dark glass
      {
        const gh = ST.roofEave - ST.glazing;
        const g0 = GAP;
        const g1 = span / 2 - 0.9;
        const gw = g1 - g0;
        for (const sd of [-1, 1]) {
          const gc = sd * (g0 + g1) / 2;
          box(WA - e * 0.1, gc, ST.glazing + gh / 2, 0.08, gh, gw, ST.glass, 'glass');
          for (const y of [ST.glazing + 0.06, ST.glazing + gh * 0.5, ST.roofEave - 0.06]) box(WA, gc, y, 0.1, 0.12, gw, C('#eef0ee'));
          const n = Math.max(1, Math.round(gw / 1.6));
          for (let k = 0; k <= n; k++) box(WA, sd * (g0 + (k * gw) / n), ST.glazing + gh / 2, 0.1, gh, 0.1, C('#eef0ee'));
        }
      }
      // the gable over it, dark, up to the arch
      {
        const b = cb.get(cx, cz, 'plain');
        const n = 12;
        for (let k = 0; k < n; k++) {
          const ac0 = -PH - 0.6 + (k / n) * (2 * PH + 1.2);
          const ac1 = -PH - 0.6 + ((k + 1) / n) * (2 * PH + 1.2);
          const q0 = at(WA, ac0, ST.roofEave);
          const q1 = at(WA, ac1, ST.roofEave);
          const q2 = at(WA, ac1, ARCH(ac1) - 0.05);
          const q3 = at(WA, ac0, ARCH(ac0) - 0.05);
          if (e > 0) b.quad(q0, q1, q2, q3, undefined, C('#3b454c'));
          else b.quad(q1, q0, q3, q2, undefined, C('#3b454c'));
        }
        // the hexagonal frame in it, white steel, left of the middle
        const hx = -right * PH * 0.35;
        const hy = ST.roofEave + ST.roofRise * 0.42;
        const hr = 1.05;
        const fq = new THREE.Quaternion();
        const across = new THREE.Vector3(-tz, 0, tx);
        const g = new THREE.BoxGeometry(1, 1, 1);
        for (let k = 0; k < 6; k++) {
          const t0 = (k / 6) * Math.PI * 2;
          const t1 = ((k + 1) / 6) * Math.PI * 2;
          const u0 = hx + Math.cos(t0) * hr;
          const v0 = hy + Math.sin(t0) * hr;
          const u1 = hx + Math.cos(t1) * hr;
          const v1 = hy + Math.sin(t1) * hr;
          const [mx, , mz] = at(WA + e * 0.06, (u0 + u1) / 2);
          // (a bar in the gable's plane, from corner to corner)
          const dir = across.clone().multiplyScalar(u1 - u0).add(new THREE.Vector3(0, v1 - v0, 0));
          const L = dir.length();
          fq.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.normalize());
          const m = new THREE.Matrix4().compose(new THREE.Vector3(mx, (v0 + v1) / 2, mz), fq, new THREE.Vector3(L + 0.12, 0.14, 0.12));
          b.addGeometry(g, m, C('#e9ecec'));
        }
        g.dispose();
      }
      if (!item) continue;
      // (over the carriageway coming at it: CMH Road's westbound at the east
      // end, the lap's, the eastbound at the west)
      const [fx, , fz] = at(e * (LEN / 2), 0);
      const nr = world.trackGrid.nearest(fx, fz, {});
      const lapAc = nr ? sb.across(track.x[nr.i], track.z[nr.i]) : 0;
      const bw = Math.min(14, span - 1);
      const bh = bw / item.aspect;
      const bc = Math.max(-span / 2 + bw / 2 + 0.3, Math.min(span / 2 - bw / 2 - 0.3, e < 0 ? lapAc + 1 : lapAc + 8.5));
      {
        const [x, , z] = at(e * (LEN / 2 + 0.2), bc);
        addSignQuad(cb.get(x, z, 'signBoard'), item, x, ST.concourse + 0.04 + bh / 2, z, bw, bh, face);
      }
      if (horn) {
        // (on the railing's face, over the name board, a little to its right)
        const hh = 1.0;
        const hw = hh * horn.aspect;
        const hc = bc + 0.6 * right;
        const [x, , z] = at(e * (LEN / 2 + 0.36), hc);
        addSignQuad(cb.get(x, z, 'signBoard'), horn, x, ST.floor + 0.62, z, hw, hh, face);
        // (its two clamps on the top rail)
        for (const sd of [-1, 1]) box(e * (LEN / 2 + 0.29), hc + sd * hw * 0.4, ST.floor + 1.0, 0.06, 0.3, 0.08, RAIL);
      }
    }
    // its soffit: girders along it, diaphragms across, lights between
    for (let ac = -span / 2 + 1; ac <= span / 2 - 1; ac += 1.2) box(0, ac, ST.concourse - 0.18, LEN - 0.6, 0.36, 0.3, C('#cfc8bc'), 'plain', { faces: '-y+z-z' });
    for (let al = -LEN / 2 + 3; al <= LEN / 2 - 3; al += 6) box(al, 0, ST.concourse - 0.28, 0.35, 0.56, span - 0.6, C('#c7c0b4'), 'plain', { faces: '-y+x-x' });
    for (let al = -LEN / 2 + 6; al < LEN / 2 - 3; al += 12) {
      for (const ac of [-span / 4, span / 4]) box(al, ac, ST.concourse - 0.38, 1.2, 0.06, 0.5, C('#fff3d9').multiplyScalar(1.3), 'emissive', { faces: '-y' });
    }
    // the two rows of columns: in the median, and at the back of the left
    // footpath (half a metre to a metre off the shops); a pair right under
    // each face, the rest evenly between, each pair under a cross-head
    const mid = world.trackGrid.nearest(cx, cz, {});
    const sMid = (mid || spot).i * track.ds;
    const col = flutedColumn(0.85);
    const skirt = atlas.items.has('blr_pier_skirt') ? atlas.get('blr_pier_skirt') : null;
    const band = new THREE.CylinderGeometry(0.9, 0.9, 1, 28, 1, true);
    const nCol = Math.round((LEN - 2) / 13.5) + 1;
    for (let q = 0; q < nCol; q++) {
      // (the end pairs' cross-heads wholly behind the faces, clear of the name boards)
      const al = -LEN / 2 + 1.8 + (q * (LEN - 3.6)) / (nCol - 1);
      // (by the box, not by the lap's s: the two drift apart along it)
      const [qx, , qz] = at(al, 0);
      const nq = world.trackGrid.nearest(qx, qz, {});
      const k = nq ? nq.i : track.indexAt(sMid + al);
      const cr = crossAt(track, k);
      const fr = track.frameAt(k * track.ds, {});
      const h = ST.concourse - 0.6;
      const at2 = [];
      for (const d of [cr.medC, cr.walkL + 1.0]) {
        const x = fr.x + fr.rx * d;
        const z = fr.z + fr.rz * d;
        at2.push([x, z]);
        const b = cb.get(x, z, 'plain');
        b.addGeometry(col, new THREE.Matrix4().compose(new THREE.Vector3(x, h / 2, z), new THREE.Quaternion(), new THREE.Vector3(1, h, 1)), C('#d9952a'));
        if (skirt) {
          const [u0, v0, u1, v1] = skirt.uv;
          cb.get(x, z, 'signCut').addGeometry(band, new THREE.Matrix4().compose(new THREE.Vector3(x, FOOT + 1.25, z), new THREE.Quaternion(), new THREE.Vector3(1, 2.5, 1)), new THREE.Color(1, 1, 1), [u1 - u0, v1 - v0], [u0, v0]);
        }
        world.occ.markCircle(x, z, 1.1, 3);
        world.clear.markRect(x, z, 2.0, 2.0, ry, -1, ST.concourse);
        world.piers?.push([x, z, 0.85]);
      }
      // (the cross-head between them, under the soffit)
      const [[x0, z0], [x1, z1]] = at2;
      const mx2 = (x0 + x1) / 2;
      const mz2 = (z0 + z1) / 2;
      cb.get(mx2, mz2, 'plain').box(mx2, ST.concourse - 0.55, mz2, Math.hypot(x1 - x0, z1 - z0) + 2.2, 0.9, 1.6, fr.heading, C('#d2cabd'));
    }
    band.dispose();
    // keep the city off it, tall things out from under it
    world.occ.markRect(cx, cz, LEN + 2, span + 1, ry + Math.PI / 2, 2);
    world.clear.markRect(cx, cz, span + 1, LEN + 2, ry, ST.concourse - 0.3, ST.roofEave + ST.roofRise + 0.5);
  }
  // ---- its entrances: no stairs down its faces; the way in is through the
  // two blocks beside it (stationSides)
  stationSides(ctx, sb);
  world.stationNames.push({ key: 'st_indiranagar', x: cx, z: cz, overRoad: true });
  world.landmarks.push({ name: 'Indiranagar station', x: cx, z: cz });
}

/**
 * The station's entrance blocks (the map's two other 'station' outlines
 * beside it, as the captures show the one on the left: a cream two-floor
 * building, flat parapet roof, ribbed below and metal-framed windows above);
 * the arm of the station's outline out to the left one, a link at the
 * concourse's level with a passage under it; and at each of the map's
 * entrances on a block, a wide flight of steps up from the forecourt to its
 * door between steel rails, a canopy over the door, a NO PARKING board.
 */
function stationSides(ctx, sb) {
  const { world, cb, geo, atlas } = ctx;
  const H = ST.sideTop;
  const near = (P) => {
    let x = 0;
    let z = 0;
    for (let k = 0; k < P.length; k += 2) {
      x += P[k];
      z += P[k + 1];
    }
    return Math.hypot((x * 2) / P.length - sb.cx, (z * 2) / P.length - sb.cz) < 80;
  };
  const blocks = (geo.venues || []).filter((v) => v.kind === 'station' && v.pts !== sb.spot.P && near(v.pts));
  for (const v of blocks) {
    prismOf(cb, v.pts, H, 'concrete', ST.cream, FACADE_TILE.concrete, 0.4);
    ringBand(cb, v.pts, H + 0.45, 0.9, ST.cream.clone().multiplyScalar(0.94), 0.12);
    ringBand(cb, v.pts, 4.0, 0.3, C('#d6c9ab'), 0.2);
    const ring = [];
    for (let k = 0; k < v.pts.length; k += 2) ring.push([v.pts[k], v.pts[k + 1]]);
    markBuilding(world, ring);
  }
  // the link: the station's outline where it reaches out past its main body
  {
    const P = sb.spot.P;
    let a0 = Infinity;
    let a1 = -Infinity;
    let far = 0;
    for (let k = 0; k < P.length; k += 2) {
      const ac = sb.across(P[k], P[k + 1]);
      if (Math.abs(ac) < sb.W / 2 + 2) continue;
      const al = sb.along(P[k], P[k + 1]);
      a0 = Math.min(a0, al);
      a1 = Math.max(a1, al);
      if (Math.abs(ac) > Math.abs(far)) far = ac;
    }
    if (a1 - a0 > 2 && a1 - a0 < 20) {
      const sgn = Math.sign(far);
      const inner = sgn * (sb.W / 2 + 0.2);
      const len = Math.abs(far - inner);
      const ma = (a0 + a1) / 2;
      const mc = (inner + far) / 2;
      const x = sb.cx + sb.tx * ma - sb.tz * mc;
      const z = sb.cz + sb.tz * ma + sb.tx * mc;
      const b = cb.get(x, z, 'plain');
      const LH = ST.sideTop - ST.concourse;
      b.box(x, ST.concourse + LH / 2, z, len, LH, a1 - a0, sb.ry + Math.PI / 2 + Math.PI / 2, ST.cream, { faceColors: { '-y': C('#d8d2c7') } });
      b.box(x, (ST.floor + ST.sideTop) / 2, z, len - 0.6, 1.4, a1 - a0 + 0.12, sb.ry + Math.PI, ST.glass);
      b.box(x, ST.concourse + 0.55, z, len, 0.9, a1 - a0 + 0.24, sb.ry + Math.PI, ST.purple);
      // (a passage under it: nothing built there)
      world.occ.markRect(x, z, a1 - a0, len, sb.ry + Math.PI / 2, 2);
    }
  }
  // the entrances' steps
  const RISE = 1.7;
  const n = Math.round(RISE / 0.17);
  const GO = 0.3;
  const WIDE = 4.4;
  const LAND = 1.6;
  const stone = C('#b9b2a6');
  const steel = C('#9aa0a6');
  for (const e of geo.entrances || []) {
    if (Math.hypot(e.x - sb.cx, e.z - sb.cz) > 110) continue;
    // (on a block's wall: the nearest edge, its outward normal)
    let best = null;
    for (const v of blocks) {
      for (const [ax, az, bx, bz, nx, nz, L] of edgesOf(v.pts)) {
        const t = Math.max(0, Math.min(1, ((e.x - ax) * (bx - ax) + (e.z - az) * (bz - az)) / (L * L)));
        const px = ax + (bx - ax) * t;
        const pz = az + (bz - az) * t;
        const dd = Math.hypot(e.x - px, e.z - pz);
        if (dd < 2.5 && (!best || dd < best.dd)) best = { dd, px, pz, nx, nz, ux: (bx - ax) / L, uz: (bz - az) / L, L, t };
      }
    }
    if (!best) continue;
    // (along the wall, kept clear of its corners)
    const off = Math.max(WIDE / 2 + 0.3, Math.min(best.L - WIDE / 2 - 0.3, best.t * best.L));
    const wx = best.px + best.ux * (off - best.t * best.L);
    const wz = best.pz + best.uz * (off - best.t * best.L);
    const { nx, nz } = best;
    const fry = Math.atan2(nx, nz); // (facing out of the wall)
    const b = cb.get(wx, wz, 'plain');
    const P2 = (out, side, y) => [wx + nx * out + best.ux * side, y, wz + nz * out + best.uz * side];
    // the door, the landing in front of it, the flight down to the forecourt
    b.box(wx + nx * 0.04, FOOT + RISE + 1.35, wz + nz * 0.04, 3.2, 2.7, 0.06, fry, C('#28333a'));
    {
      const [x, , z] = P2(LAND / 2, 0, 0);
      b.box(x, FOOT + RISE / 2, z, WIDE, RISE, LAND, fry, stone);
    }
    for (let k = 0; k < n; k++) {
      const top = FOOT + RISE - (k + 1) * (RISE / n);
      const [x, , z] = P2(LAND + (k + 0.5) * GO, 0, 0);
      b.box(x, (FOOT + top) / 2, z, WIDE, top - FOOT + 0.001, GO + 0.01, fry, stone);
    }
    // its steel rails, either side, sloping with it, posts every flight's third
    for (const sd of [-1, 1]) {
      for (let q = 0; q <= 3; q++) {
        const out = LAND + (q / 3) * n * GO;
        const y = FOOT + RISE * (1 - q / 3);
        const [x, , z] = P2(out, sd * (WIDE / 2 - 0.1), 0);
        b.box(x, y + 0.5, z, 0.05, 1.0, 0.05, fry, steel);
      }
      const run = n * GO;
      const g = new THREE.BoxGeometry(0.05, 0.05, Math.hypot(run, RISE));
      const [x, , z] = P2(LAND + run / 2, sd * (WIDE / 2 - 0.1), 0);
      const q4 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.atan2(RISE, run), fry, 0, 'YXZ'));
      b.addGeometry(g, new THREE.Matrix4().compose(new THREE.Vector3(x, FOOT + RISE / 2 + 1.0, z), q4, new THREE.Vector3(1, 1, 1)), steel);
      g.dispose();
    }
    // the canopy over the door
    {
      const [x, , z] = P2(0.9, 0, 0);
      b.box(x, FOOT + RISE + 3.0, z, WIDE + 0.6, 0.18, 1.8, fry, ST.cream);
    }
    // a NO PARKING board at the foot of the steps
    if (atlas.items.has('blr_noparking')) {
      const [x, , z] = P2(LAND + n * GO + 0.6, WIDE / 2 + 0.6, 0);
      b.box(x, 1.1, z, 0.06, 2.2, 0.06, fry, steel);
      const it = atlas.get('blr_noparking');
      addSignQuad(cb.get(x, z, 'signBoard'), it, x + nx * 0.05, 2.0, z + nz * 0.05, 0.6, 0.6 / it.aspect, fry);
    }
    // (the forecourt in front kept clear)
    const [mx, , mz] = P2((LAND + n * GO) / 2 + 0.6, 0, 0);
    world.occ.markRect(mx, mz, WIDE + 2.4, LAND + n * GO + 1.4, fry, 3);
    markStructure(world, mx, mz, WIDE, LAND + n * GO, fry);
  }
}

// ------------------------------------------------------------ the buildings

// what a street's buildings are like (the drives): 100 Feet Road and CMH
// Road commercial, glass, brick and cladding over shops; Double Road houses
// turned into cafés and offices; the streets behind, flats and bungalows
const PLASTER = ['#efe9dc', '#f2e6c8', '#e8dccb', '#f4efe4', '#ead8bf', '#dfe3d6', '#f1e2d2', '#e6e0d3', '#f3e9d0', '#dde4e6'].map(C);
const ACP = ['#e9e9e7', '#d7dadd', '#c9cdd2', '#3d4650', '#f3f1ec', '#b9bec4'].map(C);
const ACCENT = ['#c6372f', '#1f6fb5', '#2f8f5b', '#e0a325', '#6a3d8f', '#d9632b', '#27323c'].map(C);
const BRICK = C('#a9583c');
const TANK = C('#1e2124'); // the black plastic water tanks on every roof
// a shop's board: its middle this high, at most this tall (under the first
// floor's band at 4.2 m, which stands out from the wall), this far out from the wall
const SIGN_Y = 3.2;
const SIGN_H = 1.05;
const SIGN_OUT = 0.22;
const TANK_GEO = []; // (their cylinder, full and lite: shared, never disposed)
const TILE = C('#9c5640'); // Mangalore tiles, weathered

/**
 * Every building the map has near the lap, from its real outline: floors
 * where mapped, else as the street has them; the look by street and use.
 */
function realBuildings(ctx) {
  const { world, track, geo, cb, rnd } = ctx;
  const occ = world.occ;
  if (!geo.buildings) return;
  const st = stationSpot(ctx);
  const near = {};
  const places = geo.places || [];
  // places by building (the shop fronts go on the building each is in)
  ctx.placesIn = new Map();
  const used = new Set(); // (the captures' buildings the map has an outline for)
  const rv = reviewTrack(track); // (the captures' tables count from the old start: indiranagarStreet.js)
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
    if (area < 14 || b.kind === 'roof' || b.kind === 'toilets') continue;
    // (the station is built on its own)
    if (st && inside(st.P, x, z)) continue;
    // nothing on the road or its footpaths, the far carriageway's too: an outline reaching in is moved back off it
    const nr = world.trackGrid.nearest(x, z, near);
    // (how far it stands from the lap: its roof's tanks, roofStuff)
    ctx.lapDist = nr ? nr.dist : Infinity;
    if (nr && nr.dist < 120) {
      let into = 0;
      for (let k = 0; k < n; k++) {
        const m = world.trackGrid.nearest(P[k * 2], P[k * 2 + 1], {});
        if (!m) continue;
        const cr = crossAt(track, m.i);
        const edge = m.d > 0 && track.divided[m.i] ? cr.far : m.d > 0 ? cr.walkR : -cr.walkL;
        into = Math.max(into, edge + 0.6 - m.dist);
      }
      if (into > 6) continue;
      if (into > 0) {
        const sgn = nr.d < 0 ? -1 : 1;
        const ox = -track.tz[nr.i] * sgn * into;
        const oz = track.tx[nr.i] * sgn * into;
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
    let blocked = occ.get(x, z) >= 3;
    for (let k = 0; k < n && !blocked; k++) if (occ.get(P[k * 2], P[k * 2 + 1]) >= 3) blocked = true;
    if (blocked) continue;
    // (nothing stands under the metro: where it curves over a block, the block was cleared for it)
    if (underMetro(ctx, P, x, z)) continue;
    const zone = nr && nr.dist < 70 ? track.zones[track.zoneIndex[nr.i]].kind : null;
    const front = !!nr && nr.dist < 42; // on the lap's street itself
    const mine = places.filter((p) => Math.abs(p.x - x) < 60 && Math.abs(p.z - z) < 60 && (inside(P, p.x, p.z) || edgeDist(P, p.x, p.z) < 3));
    const commercial = mine.length > 0 || b.kind === 'commercial' || b.kind === 'retail' || b.kind === 'office' || b.kind === 'hotel' || (front && (zone === 'hft' || zone === 'cmh'));
    const floors = b.levels > 0 ? b.levels : guessFloors(area, zone, front, commercial, rnd);
    const gf = commercial ? 4.2 : 3.2; // (a shop's ground floor stands taller)
    const h = b.height > 0 && b.height < 120 ? b.height : gf + Math.max(0, floors - 1) * 3.2 + 0.9;
    const religious = b.kind === 'religious' || b.kind === 'temple' || mine.some((p) => p.kind === 'temple' || p.kind === 'church');
    const brewpub = mine.some((p) => p.kind === 'pub' && /^toit$/i.test(p.name || ''));
    // (one the 2026 captures single out, fronting the lap: built as they show it)
    const look = front && nr ? facadeAt(rv.toReview(nr.i * track.ds), nr.d < 0 ? 'L' : 'R') : null;
    if (look) used.add(look);
    if (brewpub) brickPub(ctx, P, Math.max(h, 9.5), x, z);
    else if (look) seenBuilding(ctx, P, look, nr, area);
    else if (religious) templeOrChurch(ctx, P, Math.max(h, 7), mine);
    else if (commercial && front) commercialFront(ctx, P, h, nr, floors);
    else if (commercial) plainBlock(ctx, P, h, true);
    else house(ctx, P, h, area);
    // (the high-quality build's AC units and shutters on a front facing the lap: world/hqDressing.js)
    if (front && nr && !look && !religious && !brewpub && world.fronts) {
      const e = frontEdge(ctx, P, nr, 4);
      if (e) noteFront(world, e[0], e[1], e[2], e[3], e[4], e[5], 0, floors, commercial ? 'shop' : 'flat');
    }
    if (mine.length && front && !look?.sign) shopFronts(ctx, P, mine, nr);
    const ring = [];
    for (let k = 0; k < n; k++) ring.push([P[k * 2], P[k * 2 + 1]]);
    markBuilding(world, ring);
    world.landmarks.push({ name: b.name || 'building', x, z });
  }
  // the buildings the captures show that the map has no outline for: one from
  // the back of the footpath over its stretch of road, 14 m deep (8 if that
  // runs into a neighbour), where nothing else stands
  for (const [a, b, side, f] of FACADES) {
    if (used.has(f)) continue;
    const corner = (s, off) => {
      const i = rv.indexAt(s);
      const fr = rv.frameAt(s, {});
      const cr = crossAt(track, i);
      const back = side === 'L' ? cr.walkL : track.divided[i] ? cr.far : cr.walkR;
      const d = back + (side === 'L' ? -off : off);
      return [fr.x + fr.rx * d, fr.z + fr.rz * d];
    };
    for (const depth of [14, 8]) {
      const pts = [corner(a + 0.6, 0.9), corner(b - 0.6, 0.9), corner(b - 0.6, 0.9 + depth), corner(a + 0.6, 0.9 + depth)];
      const cx = pts.reduce((t, p) => t + p[0], 0) / 4;
      const cz = pts.reduce((t, p) => t + p[1], 0) / 4;
      // (anything in its way, at its corners, its middle or along its walls)
      const probe = [[cx, cz]];
      for (let k = 0; k < 4; k++) {
        const [px, pz] = pts[k];
        const [qx, qz] = pts[(k + 1) % 4];
        const L = Math.hypot(qx - px, qz - pz);
        for (let t = 0; t <= L; t += 1.5) probe.push([px + ((qx - px) * t) / L, pz + ((qz - pz) * t) / L]);
      }
      if (probe.some(([x, z]) => occ.get(x, z) >= 3 || world.buildMask?.get(x, z))) continue;
      const P = new Float32Array(pts.flat());
      const nr = world.trackGrid.nearest(cx, cz, {});
      if (!nr) break;
      ctx.lapDist = nr.dist;
      seenBuilding(ctx, P, f, nr, (b - a) * depth);
      markBuilding(world, pts);
      world.landmarks.push({ name: 'building', x: cx, z: cz });
      break;
    }
  }
}

// The stretches where the map has no building but the captures show the
// street built up (the gaps measured along the lap, read against the review:
// not the park, the campus, the school's yard, the vacant plots, the side
// streets): [review s0, s1, side, what, rows back from the street (1)]
const INFILL = [
  [6, 39, 'R', 'shops'],
  [495, 515, 'R', 'shops'],
  [705, 735, 'R', 'shops'],
  [735, 762, 'L', 'shops'],
  // (the block at the CMH junction's corner, behind the bus stop: built
  // right back to the side street, not a bare lot)
  [760, 815, 'R', 'shops', 3],
  [997, 1075, 'L', 'shops'],
  [995, 1050, 'R', 'shops'],
  [1219, 1245, 'R', 'shops'],
  [2020, 2045, 'R', 'shops'],
  [2176, 2200, 'L', 'shops'],
  [2446, 2475, 'R', 'shops'],
  [2521, 2560, 'L', 'office'],
  [2566, 2585, 'R', 'shops'],
  [2725, 2745, 'L', 'tower'],
  [2767, 2790, 'L', 'office'],
  [3019, 3046, 'L', 'shops'],
  [3463, 3485, 'R', 'shops'],
];

/**
 * The street's missing buildings (INFILL): lots 10 to 14 m along the road
 * from the back of the footpath, 13 m deep (8 if that runs into something),
 * wherever nothing stands, clear of the station; plaster shops of two to four
 * floors with a board (an invented name), a market's low sheds, offices,
 * the tower block of flats.
 */
function infill(ctx) {
  const { world, track, rnd, atlas } = ctx;
  const occ = world.occ;
  const rv = reviewTrack(track);
  const st = stationSpot(ctx);
  // (the small shops a row like these has: no bank, school or hospital made up)
  const shopKinds = ['cafe', 'restaurant', 'fast_food', 'sweets', 'clothes', 'shoes', 'jewellery', 'electronics', 'phones', 'optician', 'beauty', 'salon', 'bakery', 'grocery', 'pharmacy', 'tailor', 'flowers', 'gifts', 'books', 'sports', 'other'];
  const marketKinds = ['grocery', 'flowers', 'fast_food', 'sweets', 'other'];
  let lotNo = 0;
  for (const [s0, s1, side, what, rows = 1] of INFILL) for (let row = 0; row < rows; row++) {
    let s = s0;
    while (s < s1 - 6) {
      const len = Math.min(s1 - s, 10 + rnd() * 4);
      const a = s + 0.4;
      const b = s + len - 0.4;
      s += len;
      const i = rv.indexAt((a + b) / 2);
      if (track.mouth?.[i] & (side === 'L' ? 1 : 2)) continue;
      const corner = (sa, off) => {
        const k = rv.indexAt(sa);
        const fr = rv.frameAt(sa, {});
        const cr = crossAt(track, k);
        const back = side === 'L' ? cr.walkL : track.divided[k] ? cr.far : cr.walkR;
        const d = back + (side === 'L' ? -off : off);
        return [fr.x + fr.rx * d, fr.z + fr.rz * d];
      };
      const off = 0.9 + row * 16; // (a lane between the rows)
      // (as deep as there is room for: a shallow row of shops in front of something)
      for (const depth of [13, 8, 5.5]) {
        const pts = [corner(a, off), corner(b, off), corner(b, off + depth), corner(a, off + depth)];
        const probe = [];
        for (let k = 0; k < 4; k++) {
          const [px, pz] = pts[k];
          const [qx, qz] = pts[(k + 1) % 4];
          const L = Math.hypot(qx - px, qz - pz);
          for (let t = 0; t <= L; t += 1.5) probe.push([px + ((qx - px) * t) / L, pz + ((qz - pz) * t) / L]);
        }
        const cx = pts.reduce((t, p) => t + p[0], 0) / 4;
        const cz = pts.reduce((t, p) => t + p[1], 0) / 4;
        probe.push([cx, cz]);
        if (probe.some(([x, z]) => occ.get(x, z) >= 2 || world.buildMask?.get(x, z) || (st && inside(st.P, x, z)))) continue;
        const P = new Float32Array(pts.flat());
        if (underMetro(ctx, P, cx, cz)) break;
        const nr = world.trackGrid.nearest(cx, cz, {});
        if (!nr) break;
        ctx.lapDist = nr.dist;
        lotNo++;
        // (the rows behind the street: flats, no shop boards)
        const f = row > 0
          ? { kind: 'plaster', floors: 3 + (lotNo % 3), color: PLASTER[(lotNo * 3) % PLASTER.length].getStyle() }
          : what === 'market'
            ? { kind: 'plaster', floors: 1 + (lotNo % 2), color: ['#e9d9b7', '#d9c7a1', '#efe3c8'][lotNo % 3], band: '#2f6db5' }
            : what === 'office'
              ? { kind: 'glass', floors: 4 + (lotNo % 2), color: ['#8fa9b8', '#6f8f9e'][lotNo % 2] }
              : what === 'tower'
                ? { kind: 'plaster', floors: 8, color: '#f4f2ec', band: '#8fb3c4' }
                : { kind: 'plaster', floors: 2 + (lotNo % 3), color: PLASTER[(lotNo * 7) % PLASTER.length].getStyle(), band: ['#c6372f', '#1f6fb5', '#2f8f5b', '#e0a325'][lotNo % 4] };
        // (a shop's board on its front: an invented name of a kind the street has)
        if (row === 0 && (what === 'shops' || what === 'market')) {
          const kinds = what === 'market' ? marketKinds : shopKinds;
          const kind = kinds[(lotNo * 5) % kinds.length];
          const key = `blrshop_${kind}_${lotNo % BLR_SHOP_COUNTS[kind]}`;
          if (atlas.items.has(key)) f.sign = key;
        }
        seenBuilding(ctx, P, f, nr, (b - a) * depth);
        markBuilding(world, pts);
        world.landmarks.push({ name: 'building', x: cx, z: cz });
        break;
      }
    }
  }
}

/** Does an outline reach in under the metro's viaduct (within its half-width and a margin of its line)? */
function underMetro(ctx, P, x, z) {
  const path = ctx.metroPath;
  if (!path) return false;
  if (!ctx.metroGrid) {
    // the line's points, every 2 m, by 20 m cell
    const grid = new Map();
    const v = new THREE.Vector3();
    for (let u = 0; u <= path.length; u += 2) {
      path.at(u, v);
      const k = Math.floor(v.x / 20) + ',' + Math.floor(v.z / 20);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(v.x, v.z);
    }
    ctx.metroGrid = grid;
  }
  const R = 5.6;
  const test = (px, pz) => {
    const ci = Math.floor(px / 20);
    const cj = Math.floor(pz / 20);
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        const list = ctx.metroGrid.get(ci + di + ',' + (cj + dj));
        if (!list) continue;
        for (let k = 0; k < list.length; k += 2) if (Math.hypot(list[k] - px, list[k + 1] - pz) < R) return true;
      }
    }
    return false;
  };
  if (test(x, z)) return true;
  const n = P.length / 2;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    // (the edges too, every 2 m: a long block's side can pass under it between corners)
    const L = Math.hypot(P[j * 2] - P[k * 2], P[j * 2 + 1] - P[k * 2 + 1]);
    for (let t = 0; t <= L; t += 2) {
      const f = L ? t / L : 0;
      if (test(P[k * 2] + (P[j * 2] - P[k * 2]) * f, P[k * 2 + 1] + (P[j * 2 + 1] - P[k * 2 + 1]) * f)) return true;
    }
  }
  return false;
}

/** Floors the map doesn't give: as the street has them (the drives: two to five on the main roads, two or three behind). */
function guessFloors(area, zone, front, commercial, rnd) {
  if (area < 60) return 1 + (rnd() < 0.5 ? 1 : 0);
  if (front && (zone === 'hft' || zone === 'cmh')) return area > 900 ? 4 + Math.floor(rnd() * 2) : 3 + Math.floor(rnd() * 2);
  if (front && zone === 'double') return 2 + Math.floor(rnd() * 2);
  if (commercial) return 3 + Math.floor(rnd() * 2);
  return area > 500 ? 4 : area > 180 ? 3 : 2;
}

/** The roof's things: the black water tanks (one to a flat), a stair room, a parapet. */
function roofStuff(ctx, P, h, tint, many = 1) {
  const { cb, rnd } = ctx;
  ringBand(cb, P, h + 0.45, 0.9, tint.clone().multiplyScalar(0.95), 0.12);
  const n = P.length / 2;
  let x = 0;
  let z = 0;
  for (let k = 0; k < n; k++) {
    x += P[k * 2];
    z += P[k * 2 + 1];
  }
  x /= n;
  z /= n;
  if (!inside(P, x, z) || edgeDist(P, x, z) < 2.2) return;
  const b = cb.get(x, z, 'plain');
  // the stair room ('mumty')
  b.box(x, h + 1.25, z, 2.8, 2.5, 3.0, 0, tint.clone().multiplyScalar(0.93));
  // (as many as the roof has flats on it, up to three, where they can be seen
  // from the road; one on a roof further back, none on those deep in the blocks)
  const far = ctx.lapDist ?? 0;
  const most = far < 60 ? (ctx.lite ? 2 : 3) : far < 120 ? 1 : 0;
  const tanks = Math.min(most, Math.max(1, Math.round(many)));
  for (let k = 0; k < tanks; k++) {
    const tx = x + 2.6 + (k % 2) * 1.5;
    const tz = z - 0.8 + Math.floor(k / 2) * 1.5;
    if (!inside(P, tx, tz) || edgeDist(P, tx, tz) < 0.9) continue;
    b.addGeometry((TANK_GEO[ctx.lite ? 1 : 0] ||= new THREE.CylinderGeometry(0.62, 0.66, 1.35, ctx.lite ? 7 : 10)), new THREE.Matrix4().makeTranslation(tx, h + 2.5 + 0.68, tz), TANK);
    b.box(tx, h + 1.25, tz, 1.4, 2.5, 1.4, 0, C('#8f8b84'), { faces: '+x-x+z-z+y' }); // (on a stand of brick)
  }
  if (rnd() < 0.3) {
    // a dish, a mobile tower's mast now and then
    b.box(x - 2.2, h + 0.9, z + 1.4, 0.08, 1.8, 0.08, 0, C('#5a5d62'));
  }
}

/** 100 Feet Road's and CMH Road's commercial fronts: glass, cladding or painted plaster over the shops. */
function commercialFront(ctx, P, h, nr, floors) {
  const { cb, rnd } = ctx;
  const t = rnd();
  if (t < 0.38) {
    // glass and cladding (the brand showrooms, offices)
    const col = rnd() < 0.5 ? C('#9fb4c2') : C('#a8b8b0');
    prismOf(cb, P, h, 'glass', col, FACADE_TILE.glass, rnd());
    for (let y = 4.2; y < h - 1; y += 3.2) ringBand(cb, P, y, 0.35, ACP[Math.floor(rnd() * ACP.length)], 0.16);
    roofStuff(ctx, P, h, ACP[0], 1);
  } else if (t < 0.72) {
    // aluminium cladding panels, an accent colour band
    const col = ACP[Math.floor(rnd() * ACP.length)];
    prismOf(cb, P, h, 'concrete', col, FACADE_TILE.concrete, rnd());
    ringBand(cb, P, Math.min(h - 1.2, 4.6 + 3.2 * Math.floor(rnd() * Math.max(1, floors - 1))), 0.6, ACCENT[Math.floor(rnd() * ACCENT.length)], 0.2);
    roofStuff(ctx, P, h, col, 1);
  } else {
    // painted plaster, shops below
    const col = PLASTER[Math.floor(rnd() * PLASTER.length)];
    prismOf(cb, P, h, 'shop', col, FACADE_TILE.shop, rnd());
    for (let y = 4.2; y < h - 1; y += 3.2) ringBand(cb, P, y, 0.14, col.clone().multiplyScalar(0.9), 0.4);
    roofStuff(ctx, P, h, col, 2);
  }
}

/** An outline's face nearest the lap and towards it: [ax, az, bx, bz, nx, nz, L], or null. */
function frontEdge(ctx, P, nr, minLen = 3) {
  const { track } = ctx;
  const tx = track.x[nr.i];
  const tz = track.z[nr.i];
  let best = null;
  for (const e of edgesOf(P)) {
    const [ax, az, bx, bz, nx, nz, L] = e;
    if (L < minLen) continue;
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    if ((tx - mx) * nx + (tz - mz) * nz <= 0) continue;
    const d = Math.hypot(tx - mx, tz - mz);
    if (!best || d < best.d) best = { e, d };
  }
  return best ? best.e : null;
}

/**
 * A building the captures single out (indiranagarStreet.js FACADES): its
 * real outline, the floors and colour they show, the look of its front
 * (dark glass, arches, a church's cross, a diamond lattice of metal strips,
 * a school's concrete jaali, a zig-zag frieze, green tiles, a bungalow's
 * Mangalore tiles), and its board, mural or steps.
 */
function seenBuilding(ctx, P, f, nr, area) {
  const { cb, rnd, atlas } = ctx;
  const floors = f.floors || 3;
  const h = f.kind === 'bungalow' ? 5.2 : f.kind === 'colonial' ? 8.2 : f.kind === 'church' || f.kind === 'gothic' ? 11 : 4.2 + Math.max(0, floors - 1) * 3.2 + 0.9;
  const col = f.color ? C(f.color) : null;
  const fe = frontEdge(ctx, P, nr);
  // things on the front face: along it from a to b at t (0..1), out from it by o
  const onFront = (t, o) => (fe ? [fe[0] + (fe[2] - fe[0]) * t + fe[4] * o, fe[1] + (fe[3] - fe[1]) * t + fe[5] * o] : null);
  const fry = fe ? Math.atan2(fe[4], fe[5]) : 0; // (facing out of the front)
  const fw = fe ? fe[6] : 0;
  const strip = (t, y, o, w, hh, d, c, key = 'plain') => {
    const at = onFront(t, o);
    if (at) cb.get(at[0], at[1], key).box(at[0], y, at[1], w, hh, d, fry, c);
  };
  switch (f.kind) {
    case 'darkGlass': {
      prismOf(cb, P, h, 'glass', C('#4a5560'), FACADE_TILE.glass, rnd());
      for (let y = 4.2; y < h - 1; y += 3.2) ringBand(cb, P, y, 0.4, C('#2b3036'), 0.18);
      // (planted terraces: a green band at each floor's edge)
      if (f.terraces) for (let y = 4.4; y < h - 1; y += 3.2) ringBand(cb, P, y + 0.35, 0.5, C('#4f7f3a'), 0.3);
      roofStuff(ctx, P, h, C('#5a626b'), 1);
      break;
    }
    case 'glass': {
      prismOf(cb, P, h, 'glass', col || C('#8fa9b8'), FACADE_TILE.glass, rnd());
      for (let y = 4.2; y < h - 1; y += 3.2) ringBand(cb, P, y, 0.3, C('#d7dadd'), 0.15);
      roofStuff(ctx, P, h, C('#d7dadd'), 1);
      break;
    }
    case 'arches':
    case 'colonial': {
      prismOf(cb, P, h, 'colonial', col || C('#f4f1ea'), FACADE_TILE.colonial, 0);
      ringBand(cb, P, h + 0.45, 0.9, (col || C('#f4f1ea')).clone().multiplyScalar(0.96), 0.15);
      if (f.kind === 'colonial') ringBand(cb, P, 4.0, 0.25, C('#ffffff'), 0.4);
      roofStuff(ctx, P, h, col || C('#f4f1ea'), 1);
      break;
    }
    case 'church': {
      prismOf(cb, P, h, 'stucco', C('#f6f4ee'), FACADE_TILE.concrete, 0);
      ringBand(cb, P, h + 0.5, 1.0, C('#ecebe6'), 0.15);
      if (fe) {
        // the red cross on its front, high up
        strip(0.5, h - 2.2, 0.08, 0.5, 3.0, 0.12, C('#c62828'));
        strip(0.5, h - 1.6, 0.08, 1.8, 0.5, 0.12, C('#c62828'));
      }
      break;
    }
    case 'gothic': {
      prismOf(cb, P, h, 'gothic', C('#f4f1ea'), FACADE_TILE.gothic, 0);
      ringBand(cb, P, h + 0.5, 1.0, C('#ebe7dd'), 0.15);
      if (fe) strip(0.5, h + 2.2, 0, 1.2, 4.4, 1.2, C('#efebe3'));
      break;
    }
    case 'lattice': {
      // a dark box behind a diamond lattice of metal strips across its front
      prismOf(cb, P, h, 'concrete', C('#2d3034'), FACADE_TILE.concrete, rnd());
      if (fe) {
        const n = Math.max(3, Math.round(fw / 2.4));
        const g = new THREE.BoxGeometry(0.12, Math.hypot(fw / n, h - 4.6) * 1.02, 0.08);
        const tilt = Math.atan2(fw / n, h - 4.6);
        for (let k = 0; k < n; k++) {
          for (const sgn of [-1, 1]) {
            const at = onFront((k + 0.5) / n, 0.2);
            const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, fry, sgn * tilt, 'YXZ'));
            cb.get(at[0], at[1], 'plain').addGeometry(g, new THREE.Matrix4().compose(new THREE.Vector3(at[0], (4.6 + h) / 2, at[1]), q, new THREE.Vector3(1, 1, 1)), C('#a7a9ab'));
          }
        }
        g.dispose();
      }
      roofStuff(ctx, P, h, C('#3a3d42'), 1);
      break;
    }
    case 'jaali': {
      // a school's concrete lattice: a grid of fins over its whole front
      prismOf(cb, P, h, 'concrete', C('#efede6'), FACADE_TILE.concrete, rnd());
      if (fe) {
        for (let t = 0.02; t < 1; t += 0.7 / Math.max(1, fw)) strip(t, h / 2, 0.25, 0.1, h - 0.8, 0.5, C('#f6f4ee'));
        for (let y = 1.2; y < h - 0.6; y += 0.7) strip(0.5, y, 0.25, fw - 0.2, 0.1, 0.5, C('#f6f4ee'));
      }
      roofStuff(ctx, P, h, C('#efede6'), 1);
      break;
    }
    case 'zigzag': {
      // grey cladding, a zig-zag frieze of strips across its upper floors; a white gable cottage in front
      prismOf(cb, P, h, 'concrete', C('#7d8186'), FACADE_TILE.concrete, rnd());
      if (fe) {
        const n = Math.max(4, Math.round(fw / 1.6));
        const g = new THREE.BoxGeometry(0.14, 1.9, 0.1);
        for (let k = 0; k < n; k++) {
          const at = onFront((k + 0.5) / n, 0.12);
          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, fry, (k % 2 ? 1 : -1) * 0.7, 'YXZ'));
          cb.get(at[0], at[1], 'plain').addGeometry(g, new THREE.Matrix4().compose(new THREE.Vector3(at[0], h - 1.8, at[1]), q, new THREE.Vector3(1, 1, 1)), C('#b9bcc0'));
        }
        g.dispose();
        // the cottage's white bell gable over the door
        strip(0.25, 5.2, 0.4, 3.0, 2.0, 0.6, C('#f6f4ee'));
        strip(0.25, 6.6, 0.4, 1.2, 1.0, 0.6, C('#f6f4ee'));
      }
      roofStuff(ctx, P, h, C('#7d8186'), 1);
      break;
    }
    case 'brick': {
      prismOf(cb, P, h, 'brick', BRICK, FACADE_TILE.brick, rnd());
      ringBand(cb, P, h + 0.37, 0.8, C('#7a3e2c'), 0.14); // (its underside a little below the parapet's own)
      roofStuff(ctx, P, h, BRICK, 1);
      break;
    }
    case 'tile': {
      prismOf(cb, P, h, 'shop', C('#efe9dc'), FACADE_TILE.shop, rnd());
      // the green glazed tiles over its ground floor's front
      if (fe) strip(0.5, FOOT + 2.2, 0.06, fw - 0.4, 4.0, 0.08, col || C('#2e7d4f'));
      roofStuff(ctx, P, h, C('#efe9dc'), 1);
      break;
    }
    case 'bungalow': {
      // an old bungalow under Mangalore tiles (cream, its compound wall: WALLS)
      prismOf(cb, P, h - 1.2, 'concrete', col || C('#f2e6c8'), FACADE_TILE.concrete, rnd());
      tileRoof(ctx, P, h - 1.2);
      break;
    }
    default: {
      // painted plaster: its colour, a band at each floor (balconies, or an accent)
      const c = col || PLASTER[Math.floor(rnd() * PLASTER.length)];
      prismOf(cb, P, h, 'shop', c, FACADE_TILE.shop, rnd());
      for (let y = 4.2; y < h - 1; y += 3.2) ringBand(cb, P, y, 0.16, f.band ? C(f.band) : c.clone().multiplyScalar(0.9), 0.42);
      roofStuff(ctx, P, h, c, Math.max(1, area / 160));
    }
  }
  if (!fe) return;
  // its board (an invented name), on the front over the ground floor, or along its roof
  if (f.sign && atlas.items.has(f.sign) && fw >= 3.5) {
    const it = atlas.get(f.sign);
    const w = Math.min(fw - 1.0, f.roofSign ? 12 : 7.5);
    const bh = Math.min(f.roofSign ? 2.2 : SIGN_H, w / it.aspect);
    const at = onFront(0.5, SIGN_OUT);
    const key = f.sign === 'blr_hopscotch' || f.sign === 'blr_knockout' ? 'neon' : 'signBoard';
    addSignQuad(cb.get(at[0], at[1], key), it, at[0], f.roofSign ? h + bh / 2 + 0.4 : SIGN_Y, at[1], bh * it.aspect, bh, fry);
  }
  // a mural over its lower floors
  if (f.mural && atlas.items.has(f.mural)) {
    const it = atlas.get(f.mural);
    const mh = Math.min(h - 1, 5.5);
    const mw = Math.min(fw - 1, mh * it.aspect);
    const at = onFront(0.5, 0.1);
    addSignQuad(cb.get(at[0], at[1], 'signBoard'), it, at[0], 1 + (mw / it.aspect) / 2, at[1], mw, mw / it.aspect, fry);
  }
  // wide stone steps up to the showroom along its whole front
  if (f.steps) for (let k = 0; k < 4; k++) strip(0.5, FOOT + 0.08 + k * 0.16, 0.25 + (3 - k) * 0.32, fw - 0.4, 0.16, 0.32, C('#b4aea5'));
}

/** An office or shop block off the main road. */
function plainBlock(ctx, P, h, commercial) {
  const { cb, rnd } = ctx;
  const col = commercial ? ACP[Math.floor(rnd() * ACP.length)] : PLASTER[Math.floor(rnd() * PLASTER.length)];
  prismOf(cb, P, h, 'concrete', col, FACADE_TILE.concrete, rnd());
  roofStuff(ctx, P, h, col, 1);
}

/**
 * A house or a block of flats: painted plaster, a slab and its parapet at
 * every floor (the balconies), black tanks on the roof; an old bungalow now
 * and then under a Mangalore-tile roof (the drive up 100 Feet Road, 6:00).
 */
function house(ctx, P, h, area) {
  const { cb, rnd } = ctx;
  const col = PLASTER[Math.floor(rnd() * PLASTER.length)];
  if (area < 260 && h < 8 && rnd() < 0.16) {
    // a bungalow under Mangalore tiles
    prismOf(cb, P, h - 1.2, 'concrete', col, FACADE_TILE.concrete, rnd());
    tileRoof(ctx, P, h - 1.2);
    return;
  }
  prismOf(cb, P, h, 'concrete', col, FACADE_TILE.concrete, rnd());
  for (let y = 3.1; y < h - 1; y += 3.2) ringBand(cb, P, y, 0.16, col.clone().multiplyScalar(0.92), 0.45);
  roofStuff(ctx, P, h, col, area / 90);
}

/**
 * A hipped roof of red Mangalore tiles over an outline: over its box turned
 * along its longest wall (not the map's north), its eaves 45 cm out, its
 * ridge along the longer side, every slope facing up and out.
 */
function tileRoof(ctx, P, h) {
  const { cb } = ctx;
  const n = P.length / 2;
  let best = 0;
  let ux = 1;
  let uz = 0;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    const dx = P[j * 2] - P[k * 2];
    const dz = P[j * 2 + 1] - P[k * 2 + 1];
    const L = Math.hypot(dx, dz);
    if (L > best) {
      best = L;
      ux = dx / L;
      uz = dz / L;
    }
  }
  let vx = -uz;
  let vz = ux;
  let a0 = Infinity;
  let a1 = -Infinity;
  let b0 = Infinity;
  let b1 = -Infinity;
  for (let k = 0; k < n; k++) {
    const a = P[k * 2] * ux + P[k * 2 + 1] * uz;
    const bb = P[k * 2] * vx + P[k * 2 + 1] * vz;
    a0 = Math.min(a0, a);
    a1 = Math.max(a1, a);
    b0 = Math.min(b0, bb);
    b1 = Math.max(b1, bb);
  }
  const o = 0.45;
  a0 -= o;
  a1 += o;
  b0 -= o;
  b1 += o;
  // (turned so the ridge runs along the longer side)
  if (b1 - b0 > a1 - a0) {
    [ux, uz, vx, vz] = [vx, vz, -ux, -uz];
    [a0, a1, b0, b1] = [b0, b1, -a1, -a0];
  }
  const W = (a, bb, y) => [a * ux + bb * vx, y, a * uz + bb * vz];
  const half = (b1 - b0) / 2;
  const rise = half * 0.5; // (about 27 degrees)
  const mid = (b0 + b1) / 2;
  const A = W(a0, b0, h);
  const B = W(a1, b0, h);
  const Cc = W(a1, b1, h);
  const D = W(a0, b1, h);
  const R0 = W(a0 + half, mid, h + rise);
  const R1 = W(Math.max(a0 + half, a1 - half), mid, h + rise);
  const b = cb.get((A[0] + Cc[0]) / 2, (A[2] + Cc[2]) / 2, 'plain');
  const dark = TILE.clone().multiplyScalar(0.82);
  // (each face wound to face up, its normal's y positive; or down, the eaves' underside)
  const face = (p0, p1, p2, p3, col, up = true) => {
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const ny = e1[2] * e2[0] - e1[0] * e2[2];
    if (ny >= 0 === up) b.quad(p0, p1, p2, p3, undefined, col);
    else b.quad(p1, p0, p3, p2, undefined, col);
  };
  face(A, B, R1, R0, TILE);
  face(Cc, D, R0, R1, dark);
  face(D, A, R0, R0, TILE);
  face(B, Cc, R1, R1, dark);
  // the eaves' underside, seen from the street
  face(A, D, Cc, B, TILE.clone().multiplyScalar(0.55), false);
}

/**
 * The brewpub at Pillar 62 (the map's outline of it, a few steps up 100
 * Feet Road from CMH Road): red brick, tall arched windows, a copper still
 * behind the glass, its sign: an invented name for a real place.
 */
function brickPub(ctx, P, h, x, z) {
  const { cb, atlas, world } = ctx;
  prismOf(cb, P, h, 'brick', BRICK, FACADE_TILE.brick, 0.3);
  ringBand(cb, P, 4.4, 0.3, C('#6d3a2a'), 0.2);
  ringBand(cb, P, h + 0.37, 0.8, C('#7a3e2c'), 0.14); // (its underside a little below the parapet's own)
  ctx.pubOutline = P;
  // its name in lights on the face towards 100 Feet Road (the street it fronts:
  // the nearest map road, east of it), seen down the road from the CMH junction
  if (!atlas.items.has('blr_pillar62')) return;
  let best = null;
  for (const e of edgesOf(P)) {
    const [ax, az, bx, bz, nx, nz, L] = e;
    if (L < 4) continue;
    // (the face looking east, across 100 Feet Road: +x in Bengaluru's frame)
    const score = nx;
    if (!best || score > best.score) best = { e, score };
  }
  if (!best) return;
  const [ax, az, bx, bz, nx, nz, L] = best.e;
  const item = atlas.get('blr_pillar62');
  const w = Math.min(L - 1, 9);
  const mx = (ax + bx) / 2 + nx * 0.2;
  const mz = (az + bz) / 2 + nz * 0.2;
  addSignQuad(cb.get(mx, mz, 'neon'), item, mx, h - 1.6, mz, w, w / item.aspect, Math.atan2(nx, nz));
  world.landmarks.push({ name: 'Pillar 62 Brewing Co.', x, z });
}

/** A temple's compound (red and white striped walls, the gopuram over its gate) or a church. */
function templeOrChurch(ctx, P, h, mine) {
  const { cb } = ctx;
  const church = mine.some((p) => p.kind === 'church');
  if (church) {
    prismOf(cb, P, h, 'stucco', C('#f1ede4'), FACADE_TILE.concrete, 0);
    ringBand(cb, P, h + 0.5, 1.0, C('#e9e4d9'), 0.15);
    return;
  }
  // a South Indian temple: the vimana over a whitewashed hall, its walls in kavi stripes
  prismOf(cb, P, h, 'stucco', C('#f4efe2'), FACADE_TILE.concrete, 0);
  for (const [ax, az, bx, bz, nx, nz, L] of edgesOf(P)) {
    const stripes = Math.floor(L / 0.9);
    for (let k = 0; k < stripes; k += 2) {
      const t = (k + 0.5) / stripes;
      const x = ax + (bx - ax) * t + nx * 0.06;
      const z = az + (bz - az) * t + nz * 0.06;
      cb.get(x, z, 'plain').box(x, 1.2, z, L / stripes, 2.4, 0.04, Math.atan2(nx, nz), C('#b8432f'), { faces: '+z' });
    }
  }
  const n = P.length / 2;
  let x = 0;
  let z = 0;
  for (let k = 0; k < n; k++) {
    x += P[k * 2];
    z += P[k * 2 + 1];
  }
  x /= n;
  z /= n;
  // a stepped tower over the sanctum, painted, a kalasha on top
  const b = cb.get(x, z, 'plain');
  const tiers = [C('#f2e3b3'), C('#e9c46a'), C('#f2e3b3'), C('#e07a5f')];
  for (let k = 0; k < 4; k++) b.box(x, h + 0.7 + k * 1.3, z, 4.2 - k * 0.8, 1.3, 4.2 - k * 0.8, 0, tiers[k]);
  b.box(x, h + 6.2, z, 0.3, 0.9, 0.3, 0, C('#d4a017'));
}

/**
 * A shop's front on the building it's in (the map's: what it is), on the
 * face towards the lap: the board over the ground floor, an invented name of
 * the same kind (a pub's, a café's, a bank's), a shutter or glass under it.
 */
function shopFronts(ctx, P, mine, nr) {
  const { cb, atlas, track, rnd } = ctx;
  // the face nearest the lap
  let best = null;
  const tx = track.x[nr.i];
  const tz = track.z[nr.i];
  for (const e of edgesOf(P)) {
    const [ax, az, bx, bz, nx, nz, L] = e;
    if (L < 3) continue;
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    const facing = (tx - mx) * nx + (tz - mz) * nz;
    if (facing <= 0) continue;
    const d = Math.hypot(tx - mx, tz - mz);
    if (!best || d < best.d) best = { e, d };
  }
  if (!best) return;
  const [ax, az, bx, bz, nx, nz, L] = best.e;
  const ry = Math.atan2(nx, nz);
  const count = Math.min(mine.length, Math.max(1, Math.floor(L / 5)));
  for (let k = 0; k < count; k++) {
    const p = mine[k];
    const key = blrShopKey(p.kind, p.name);
    if (!key || !atlas.items.has(key)) continue;
    const item = atlas.get(key);
    const t = (k + 0.5) / count;
    // (out in front of the wall, under the first floor's band: nothing stands in front of it)
    const x = ax + (bx - ax) * t + nx * SIGN_OUT;
    const z = az + (bz - az) * t + nz * SIGN_OUT;
    const w = Math.min(L / count - 1.0, 6.5);
    if (w < 1.6) continue;
    const bh = Math.min(SIGN_H, w / item.aspect);
    const night = p.kind === 'pub' || p.kind === 'bar' || p.kind === 'cafe' || p.kind === 'restaurant';
    addSignQuad(cb.get(x, z, night ? 'neon' : 'signBoard'), item, x, SIGN_Y, z, bh * item.aspect, bh, ry);
    // the glazed shop front under it (or a shutter, now and then)
    const glass = rnd() < 0.8;
    cb.get(x, z, glass ? 'glass' : 'plain').box(x - nx * 0.06, FOOT + 1.45, z - nz * 0.06, w, 2.8, 0.08, ry, glass ? C('#6d8794') : C('#8f9399'), { faces: '+z' });
  }
}

// ---------------------------------------------------------------- the trees

// the map's species -> the game's trees (the canopy over 100 Feet Road and
// Double Road: rain trees, gulmohar with their orange flowers, African tulips)
const SPECIES = { rain: 'rain', tulip: 'round', palm: 'palm', gulmohar: 'round', tabebuia: 'round', ficus: 'peepal', ashoka: 'ashoka', mahogany: 'round', neem: 'round', jacaranda: 'round', copperpod: 'round', mango: 'round', bauhinia: 'round', eucalyptus: 'ashoka', jamun: 'round', honge: 'round' };

// The trees the map doesn't have, stretch by stretch as the 2026 captures
// show them: [s0, s1, one every m at each kerb (0: none), the share of them
// rain trees leaning out over the road, what else]. 100 Feet Road's tunnel of
// rain trees (thinner past 7th Main, jacaranda after the 6th Main signals),
// none at the CMH junction, a few along CMH Road beside the viaduct, Double
// Road's in its median too, sparser by the offices past the park
const TREE_RUNS = [
  [0, 210, 15, 0.85],
  [210, 300, 26, 0.3],
  [300, 420, 17, 0.5],
  [420, 815, 15, 0.85],
  [815, 850, 0, 0],
  [850, 1290, 55, 0, { leftOnly: true }],
  [1290, 1664, 13, 0.7, { median: 11 }],
  [1664, 1830, 32, 0.4],
  [1830, 2250, 13, 0.75],
  [2250, 2430, 12, 0.85],
  [2430, 2600, 24, 0.4],
  [2600, 2960, 12, 0.8],
  [2960, 3070, 22, 0.5],
  [3070, 3190, 14, 0.75],
  [3190, 3300, 24, 0.5],
  [3300, 4010, 15, 0.85],
];
// and the particular ones: [s, side, metres out from the footpath's back, type, size]
const TREE_SPOTS = [
  [830, 'R', -1.2, 'rain', 1.4], // (the one big rain tree left at the CMH junction)
  [2060, 'L', 9, 'peepal', 1.9], // the giant banyan in the campus by 7th Main
  [1476, 'L', -1.5, 'round', 1.15], // gulmohar by the school
  [2238, 'L', -1.5, 'round', 1.2],
  [2252, 'L', -1.5, 'round', 1.2],
  [2630, 'L', -1.5, 'round', 1.0], // the pink tabebuia at the baking school's corner
  [2545, 'R', 1.5, 'ashoka', 1.2], // cook pines by the café on the corner across
  [2565, 'R', 1.5, 'ashoka', 1.2],
];

/**
 * Every tree the map has within reach of the lap, of its species; and where
 * the map has none, the ones the captures show (TREE_RUNS, TREE_SPOTS, the
 * palms behind the fences, the bamboo, the banyan in its brick ring).
 */
function avenueTrees(ctx) {
  const { world, track, geo, rnd } = ctx;
  const mapped = [];
  const near = {};
  // (none by the road from 30 m before the start's gantry to 18 m past it: its banner seen from the grid)
  const byStart = (x, z) => {
    const nr = world.trackGrid.nearest(x, z, {});
    if (!nr || nr.dist > 30) return false;
    const s = nr.i * track.ds;
    return s < 18 || s > track.length - 30;
  };
  (geo.trees || []).forEach(([x, z], k) => {
    const nr = world.trackGrid.nearest(x, z, near);
    if (!nr || nr.dist > 90) return;
    const cr = crossAt(track, nr.i);
    // (never on a carriageway: the map's points can sit a little out)
    if (Math.abs(nr.d) < cr.hw + 1.2 || (nr.d > 0 && track.divided[nr.i] && nr.d > cr.opp0 - 1 && nr.d < cr.opp1 + 1)) return;
    if (world.buildMask?.get(x, z) || byStart(x, z)) return;
    const sp = geo.treeKinds?.[k] || 'unknown';
    const zone = track.zones[track.zoneIndex[nr.i]].kind;
    let type = SPECIES[sp] || (zone === 'cmh' ? (rnd() < 0.5 ? 'round' : 'rain') : rnd() < 0.62 ? 'rain' : 'round');
    // (a rain tree on the lap's footpath grows out over the road, as the avenue's do)
    const kerbside = Math.abs(nr.d) < cr.hw + KERB + 3.5 || (nr.d > 0 && track.divided[nr.i] && Math.abs(nr.d - cr.opp1) < KERB + 3.5);
    let r;
    if (type === 'rain' && kerbside && zone !== 'cmh') {
      type = 'avenue';
      // (facing the road: local +x along the road's right, rx rz = -tz tx, or against it from the far side)
      const toward = nr.d < 0 ? 1 : -1;
      const rx = -track.tz[nr.i];
      const rz = track.tx[nr.i];
      r = Math.atan2(-rz * toward, rx * toward);
    }
    // (lawn: its crown is fitted to the real gap to the buildings, world.buildMask, as an avenue tree's is)
    world.treeRequests.push({ type, x, z, s: type === 'rain' || type === 'avenue' ? 1.1 + rnd() * 0.3 : 0.95 + rnd() * 0.3, tx: track.tx[nr.i], tz: track.tz[nr.i], lawn: true, r });
    mapped.push([x, z]);
  });
  const taken = (x, z, r) => mapped.some(([a, b]) => Math.abs(a - x) < r && Math.abs(b - z) < r && Math.hypot(a - x, b - z) < r);
  const fr = {};
  const rv = reviewTrack(track); // (TREE_RUNS, TREE_SPOTS: the review's s, from the old start)
  const plant = (type, x, z, size, r, f = fr) => {
    if (byStart(x, z)) return;
    world.treeRequests.push({ type, x, z, s: size, tx: f.tx, tz: f.tz, lawn: true, r });
    mapped.push([x, z]);
  };
  // (the trunks stand at the kerb, the crowns spread out over the road: the captures)
  for (const [s0, s1, every, share, opt = {}] of TREE_RUNS) {
    if (!every) continue;
    for (let s = s0 + every / 2; s < s1; s += every) {
      const i = rv.indexAt(s);
      if (track.mouth?.[i]) continue;
      rv.frameAt(s, fr);
      const cr = crossAt(track, i);
      const sides = [-(cr.hw + KERB + 0.9)];
      if (!opt.leftOnly) sides.push(track.divided[i] ? cr.opp1 + KERB + 0.9 : cr.hw + KERB + 0.9);
      for (const d of sides) {
        const jitter = (rnd() - 0.5) * 3;
        const x = fr.x + fr.rx * d + fr.tx * jitter;
        const z = fr.z + fr.rz * d + fr.tz * jitter;
        if (taken(x, z, 7) || world.occ.get(x, z) >= 2 || world.buildMask?.get(x, z)) continue;
        const avenue = rnd() < share;
        // (facing the road: its crown's middle out over the carriageway, local +x)
        const toward = d < 0 ? 1 : -1;
        plant(avenue ? 'avenue' : 'round', x, z, avenue ? 1.05 + rnd() * 0.3 : 1.0 + rnd() * 0.3, Math.atan2(-fr.rz * toward, fr.rx * toward));
      }
    }
    // Double Road's rain trees in its raised median
    for (let s = s0 + 4; opt.median && s < s1; s += opt.median) {
      const k = rv.indexAt(s);
      if (!track.divided[k] || track.medianCut?.[k] || track.medianClear?.[k]) continue;
      const f2 = rv.frameAt(s, {});
      const c2 = crossAt(track, k);
      if (c2.med1 - c2.med0 < 1.6) continue;
      const x = f2.x + f2.rx * c2.medC;
      const z = f2.z + f2.rz * c2.medC;
      if (!taken(x, z, 6)) plant('rain', x, z, 1.1 + rnd() * 0.25, undefined, f2);
    }
  }
  // the particular ones
  const out = (s, side, off) => {
    const i = rv.indexAt(s);
    const f = rv.frameAt(s, {});
    const cr = crossAt(track, i);
    const back = side === 'L' ? cr.walkL : track.divided[i] ? cr.far : cr.walkR;
    const d = back + (side === 'L' ? -off : off);
    return { x: f.x + f.rx * d, z: f.z + f.rz * d, f };
  };
  for (const [s, side, off, type, size] of TREE_SPOTS) {
    const { x, z, f } = out(s, side, off);
    if (!world.buildMask?.get(x, z)) plant(type, x, z, size, undefined, f);
  }
  // the banyan in its red brick ring on 100 Feet Road (indiranagarStreet.js built the ring)
  if (ctx.banyan) plant('peepal', ctx.banyan[0], ctx.banyan[1], 1.5, undefined, rv.frameAt(364, {}));
  // coconut palms behind the fences down Double Road, and at 3rd Cross
  for (let s = 2668; s < 2995; s += 23) {
    const { x, z, f } = out(s, 'L', 3 + rnd() * 2);
    if (!world.buildMask?.get(x, z) && world.occ.get(x, z) < 3) plant('palm', x, z, 1.0 + rnd() * 0.3, undefined, f);
  }
  // clumps of bamboo along the last stretch to Domlur, Ashoka trees standing like columns before the shops past the school
  for (let s = 3012; s < 3070; s += 12) {
    for (const a of [-0.8, 0, 0.8]) {
      const { x, z, f } = out(s + a, 'L', 1.2 + Math.abs(a));
      if (!world.buildMask?.get(x, z)) plant('ashoka', x, z, 0.7 + rnd() * 0.2, undefined, f);
    }
  }
  for (let s = 1542; s < 1640; s += 8) {
    const { x, z, f } = out(s, 'L', -0.8);
    if (!world.buildMask?.get(x, z) && !taken(x, z, 3)) plant('ashoka', x, z, 1.0, undefined, f);
  }
}

// ------------------------------------------------------------ street things

/** BMTC's shelters at the real stops (the map's, with their names) beside the lap. */
function busShelters(ctx) {
  const { world, track, geo, cb, atlas } = ctx;
  const near = {};
  const done = [];
  for (const st of geo.busStops || []) {
    const nr = world.trackGrid.nearest(st.x, st.z, near);
    if (!nr || nr.dist > 22) continue;
    // (on the lap's own footpath only: the other side's belong to the other carriageway)
    if (nr.d > 0) continue;
    if (done.some(([x, z]) => Math.hypot(x - st.x, z - st.z) < 30)) continue;
    const i = nr.i;
    const cr = crossAt(track, i);
    const fr = track.frameAt(i * track.ds, {});
    const d = cr.walkL + 1.3;
    const x = fr.x + fr.rx * d;
    const z = fr.z + fr.rz * d;
    if (world.occ.get(x, z) >= 3) continue;
    const ry = fr.heading;
    const b = cb.get(x, z, 'plain');
    const steel = C('#9aa0a6');
    // posts, a sloping roof, the advertising panel at one end, a bench
    for (const al of [-2.6, 2.6]) {
      for (const ac of [-0.7, 0.7]) {
        const px = x + fr.tx * al + fr.rx * ac;
        const pz = z + fr.tz * al + fr.rz * ac;
        b.box(px, FOOT + 1.35, pz, 0.08, 2.7, 0.08, ry, steel);
      }
    }
    b.box(x, FOOT + 2.78, z, 1.9, 0.08, 6.0, ry, C('#4a6d8c'));
    b.box(x + fr.rx * -0.55, FOOT + 0.48, z + fr.rz * -0.55, 0.45, 0.06, 4.6, ry, C('#7d8a96'));
    b.box(x + fr.tx * 3.0, FOOT + 1.3, z + fr.tz * 3.0, 1.2, 2.2, 0.12, ry + Math.PI / 2, C('#2f3440'));
    // the stop's name on its fascia, both ways along the road
    const key = st.name ? 'blr_stop_' + st.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') : null;
    if (key && atlas.items.has(key)) {
      const item = atlas.get(key);
      for (const f of [0, Math.PI]) {
        const ox = x + Math.sin(ry + Math.PI / 2 + f) * 0.98;
        const oz = z + Math.cos(ry + Math.PI / 2 + f) * 0.98;
        addSignQuad(cb.get(ox, oz, 'signBoard'), item, ox, FOOT + 3.05, oz, 4.6, 4.6 / item.aspect, ry + Math.PI / 2 + f);
      }
    }
    // a hoarding on its roof, to the road (the captures: every shelter has one; these are invented)
    const ad = 'blr_ad_' + ((done.length % 5) + 1);
    if (atlas.items.has(ad)) {
      const it = atlas.get(ad);
      const w = 5.2;
      const h = w / it.aspect;
      const ax = x + fr.rx * 0.6;
      const az = z + fr.rz * 0.6;
      b.box(ax, FOOT + 2.95 + h / 2, az, 0.12, h + 0.12, w + 0.12, ry, C('#2b2b2e'));
      addSignQuad(cb.get(ax, az, 'signBoard'), it, ax + fr.rx * 0.07, FOOT + 2.95 + h / 2, az + fr.rz * 0.07, w, h, Math.atan2(fr.rx, fr.rz));
    }
    world.occ.markRect(x, z, 2.2, 6.4, ry, 3);
    markStructure(world, x, z, 2.2, 6.4, ry);
    done.push([st.x, st.z]);
  }
}

/** The road boards at the junctions (blue, Kannada over English, the city's), and the lap's own streets'. */
function roadBoards(ctx) {
  const { world, track, cb, atlas } = ctx;
  const m = track.layout.marks;
  const boards = [
    ['blr_rd_cmh', m.cmhIn, 30],
    ['blr_rd_double', m.cmhDouble, 30],
    ['blr_rd_12th', m.d12th, -14],
    ['blr_rd_hft', m.domlur, 34],
    ['blr_rd_13th', m.h13th, -14],
    ['blr_rd_12th', m.h12th, -14],
  ];
  for (const [key, cp, off] of boards) {
    if (cp === undefined || !atlas.items.has(key)) continue;
    const s = track.cpS[cp] + off;
    const i = track.indexAt(s);
    const fr = track.frameAt(s, {});
    const cr = crossAt(track, i);
    const d = cr.walkL + 0.7;
    const x = fr.x + fr.rx * d;
    const z = fr.z + fr.rz * d;
    if (world.occ.get(x, z) >= 3) continue;
    const item = atlas.get(key);
    const b = cb.get(x, z, 'plain');
    // two posts, the board between them facing the oncoming traffic
    const w = 2.2;
    const h = w / item.aspect;
    for (const o of [-w / 2 + 0.1, w / 2 - 0.1]) b.box(x + fr.rx * o, FOOT + 1.4, z + fr.rz * o, 0.07, 2.8, 0.07, fr.heading, C('#3d4148'));
    addSignQuad(cb.get(x, z, 'signBoard'), item, x, FOOT + 2.45, z, w, h, fr.heading + Math.PI);
    world.occ.markRect(x, z, 2.4, 0.6, fr.heading, 3);
  }
}

// ----------------------------------------------------------- Domlur flyover

// The Domlur flyover (opened 2006, its loops the next year): 100 Feet Road
// carried over Old Airport Road onto the Inner Ring Road, four loop ramps
// round it, 100 to 450 m south of the lap's corner (seen down the road from
// it). Built from the map's own pieces of it: its bridge pieces up on the
// deck, the pieces between a bridge and the ground ramped and filled in
// below (earth between retaining walls). The Commons photo from its deck: a
// green parapet painted with a band of red and white flowers, a yellow pipe
// rail on short concrete posts over it.
const FLY = {
  h: 6.6, // the deck's top over Old Airport Road
  deck: 1.1,
  wMain: 8.2, // one carriageway's deck (two lanes and its kerbs)
  wRamp: 6.4,
  parapetH: 1.05,
  green: C('#3f9a74'),
  greenDark: C('#2f7a5c'),
  rail: C('#e8b923'),
  concrete: C('#c9c2b6'),
  soffit: C('#9d968c'),
  asphalt: C('#55565c'),
};

function domlurFlyover(ctx) {
  const { world, geo, cb, atlas } = ctx;
  const parts = (geo.roads || []).filter((r) => /Domlur Flyover/.test(r.name || ''));
  if (!parts.length) return;
  const pieces = parts.map((r) => {
    const P = [];
    for (let k = 0; k < r.pts.length; k += 2) P.push([r.pts[k], r.pts[k + 1]]);
    return { P, bridge: r.bridge, main: r.name === 'Domlur Flyover' };
  });
  // a piece's ends: up on the deck where they meet a bridge piece, on the ground where not
  const ends = pieces.filter((p) => p.bridge).flatMap((p) => [p.P[0], p.P[p.P.length - 1]]);
  const atBridge = (q) => ends.some((e) => Math.hypot(e[0] - q[0], e[1] - q[1]) < 4);
  const band = atlas.items.has('blr_fly_band') ? atlas.get('blr_fly_band') : null;
  for (const pc of pieces) {
    const P = resampleRaw(pc.P, 3);
    if (P.length < 2) continue;
    const L = [0];
    for (let k = 1; k < P.length; k++) L.push(L[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]));
    const total = L[L.length - 1];
    const y0 = pc.bridge || atBridge(P[0]) ? FLY.h : 0;
    const y1 = pc.bridge || atBridge(P[P.length - 1]) ? FLY.h : 0;
    // (a ramp's height eased, steepest in its middle)
    const yAt = (k) => {
      const t = total ? L[k] / total : 0;
      return y0 + (y1 - y0) * t * t * (3 - 2 * t);
    };
    const W = (pc.main ? FLY.wMain : FLY.wRamp) / 2;
    for (let k = 1; k < P.length; k++) {
      const [ax, az] = P[k - 1];
      const [bx, bz] = P[k];
      const ya = yAt(k - 1);
      const yb = yAt(k);
      if (ya < 0.4 && yb < 0.4) continue; // (on the ground: the map's street is there)
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const rx = -dz / len;
      const rz = dx / len;
      const ry = Math.atan2(dx, dz);
      const b = cb.get(ax, az, 'plain');
      const A = (o, y) => [ax + rx * o, y, az + rz * o];
      const B = (o, y) => [bx + rx * o, y, bz + rz * o];
      // (a quad facing out to side sd: wound the other way round on the left)
      const face = (sd, p0, p1, p2, p3, c) => (sd > 0 ? b.quad(p0, p1, p2, p3, undefined, c) : b.quad(p1, p0, p3, p2, undefined, c));
      // the deck, its underside (a ramp: filled in below, no underside)
      b.quad(A(-W, ya), A(W, ya), B(W, yb), B(-W, yb), undefined, FLY.asphalt);
      if (pc.bridge) b.quad(A(W, ya - FLY.deck), A(-W, ya - FLY.deck), B(-W, yb - FLY.deck), B(W, yb - FLY.deck), undefined, FLY.soffit);
      for (const sd of [-1, 1]) {
        const o = sd * W;
        const oi = o - sd * 0.28;
        // the parapet's outer face (a ramp's: its retaining wall, down to the ground), its inner face, its top
        const lowA = pc.bridge ? ya - FLY.deck : 0;
        const lowB = pc.bridge ? yb - FLY.deck : 0;
        face(sd, A(o, lowA), B(o, lowB), B(o, yb + FLY.parapetH), A(o, ya + FLY.parapetH), pc.bridge ? FLY.green : FLY.concrete);
        face(-sd, A(oi, ya), B(oi, yb), B(oi, yb + FLY.parapetH), A(oi, ya + FLY.parapetH), FLY.greenDark);
        face(1, sd > 0 ? A(oi, ya + FLY.parapetH) : A(o, ya + FLY.parapetH), sd > 0 ? A(o, ya + FLY.parapetH) : A(oi, ya + FLY.parapetH), sd > 0 ? B(o, yb + FLY.parapetH) : B(oi, yb + FLY.parapetH), sd > 0 ? B(oi, yb + FLY.parapetH) : B(o, yb + FLY.parapetH), FLY.concrete);
        const mx = (ax + bx) / 2 + rx * o;
        const mz = (az + bz) / 2 + rz * o;
        const my = (ya + yb) / 2;
        // the yellow pipe rail on its short posts
        const r = cb.get(mx, mz, 'plain');
        r.box(mx - rx * sd * 0.14, my + FLY.parapetH + 0.42, mz - rz * sd * 0.14, 0.08, 0.08, len + 0.05, ry, FLY.rail);
        r.box(mx - rx * sd * 0.14, my + FLY.parapetH + 0.2, mz - rz * sd * 0.14, 0.14, 0.42, 0.14, ry, FLY.concrete);
        // the painted band of flowers along the outside of a bridge's parapet
        if (band && pc.bridge) addSignQuad(cb.get(mx, mz, 'signBoard'), band, mx + rx * sd * 0.03, my + FLY.parapetH * 0.45, mz + rz * sd * 0.03, len + 0.02, 0.62, ry + (sd > 0 ? Math.PI / 2 : -Math.PI / 2));
      }
      // keep the city and anything tall off it
      world.occ.markRect((ax + bx) / 2, (az + bz) / 2, W * 2 + 1.5, len + 0.5, ry, 3);
      world.clear.markRect((ax + bx) / 2, (az + bz) / 2, W * 2 + 1, len + 0.5, ry, pc.bridge ? Math.min(ya, yb) - FLY.deck - 0.2 : 0, Math.max(ya, yb) + 2.5);
    }
    // a bridge piece's piers: under the deck every 24 m, a wall-like column and its cross-head
    if (!pc.bridge) continue;
    for (let u = 12; u < total; u += 24) {
      let k = 1;
      while (k < L.length - 1 && L[k] < u) k++;
      const t = (u - L[k - 1]) / (L[k] - L[k - 1] || 1);
      const x = P[k - 1][0] + (P[k][0] - P[k - 1][0]) * t;
      const z = P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t;
      const y = yAt(k - 1) + (yAt(k) - yAt(k - 1)) * t;
      const ry = Math.atan2(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]);
      const ph = y - FLY.deck;
      const w = (pc.main ? FLY.wMain : FLY.wRamp) - 1.2;
      const b = cb.get(x, z, 'plain');
      b.box(x, ph / 2, z, 2.4, ph, 1.1, ry, FLY.concrete);
      b.box(x, ph - 0.4, z, w, 0.8, 1.5, ry, FLY.concrete);
      world.occ.markCircle(x, z, 1.6, 3);
    }
  }
  world.landmarks.push({ name: 'Domlur flyover', x: pieces[0].P[0][0], z: pieces[0].P[0][1] });
}

/** Points every `step` m along a polyline (no smoothing: the map's line kept as it is). */
function resampleRaw(line, step) {
  const out = [];
  for (let k = 1; k < line.length; k++) {
    const [ax, az] = line[k - 1];
    const [bx, bz] = line[k];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / step));
    for (let j = 0; j < n; j++) out.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n]);
  }
  if (line.length) out.push(line[line.length - 1]);
  return out;
}

// --------------------------------------------------------------- the skywalk

// The foot over-bridge across 100 Feet Road just past the Domlur corner, on
// the map's own line (its footbridge; the 2026 captures): a rust-brown steel
// box truss about 25 m long under a tin roof, on blue steel columns, its
// stairs dog-legged on the footpaths, blue with red rails; a big orange
// hoarding along its south face, to the traffic coming up from Domlur. The
// walkway's floor 6 m up (a sign on it reads 5.5 m clear).
const SKY = { y: 6.0, w: 2.6, truss: 2.6, rust: C('#8a4b2f'), blue: C('#2f6db5'), red: C('#c4372c'), tin: C('#a7adb3'), floor: C('#6f6a66'), tread: C('#8c8680') };

function skywalk(ctx) {
  const { world, track, cb, atlas } = ctx;
  const L = track.layout;
  const line = L.bengaluru?.skywalk;
  if (!line) return;
  const [ox, oz] = L.geo.origin;
  const a = [line[0][0] - ox, line[0][1] - oz];
  const b2 = [line[1][0] - ox, line[1][1] - oz];
  const mx = (a[0] + b2[0]) / 2;
  const mz = (a[1] + b2[1]) / 2;
  const nr = world.trackGrid.nearest(mx, mz, {});
  if (!nr) return;
  const i = nr.i;
  const fr = track.frameAt(i * track.ds, {});
  const cr = crossAt(track, i);
  // along the bridge (u), turned to run from the lap's footpath across to the far one
  let ux = b2[0] - a[0];
  let uz = b2[1] - a[1];
  const ul = Math.hypot(ux, uz) || 1;
  ux /= ul;
  uz /= ul;
  let k = ux * fr.rx + uz * fr.rz;
  if (k < 0) {
    ux = -ux;
    uz = -uz;
    k = -k;
  }
  if (k < 0.5) return;
  // its stair towers on the two footpaths' middles
  const dM = (mx - fr.x) * fr.rx + (mz - fr.z) * fr.rz;
  const dL = (cr.walkL - cr.hw - KERB) / 2;
  const dR = (cr.opp1 + KERB + cr.far) / 2;
  const tL = (dL - dM) / k;
  const tR = (dR - dM) / k;
  const span = tR - tL;
  const cx = mx + ux * (tL + tR) / 2;
  const cz = mz + uz * (tL + tR) / 2;
  const ry = Math.atan2(-uz, ux); // (box local x along the bridge)
  // across the bridge, towards the traffic coming up from Domlur (its south face)
  let vx = -uz;
  let vz = ux;
  if (vx * fr.tx + vz * fr.tz > 0) {
    vx = -vx;
    vz = -vz;
  }
  const Y = SKY.y;
  const b = cb.get(cx, cz, 'plain');
  // the walkway: floor, tin roof
  b.box(cx, Y, cz, span, 0.25, SKY.w, ry, SKY.floor);
  b.box(cx, Y + SKY.truss + 0.08, cz, span + 0.4, 0.12, SKY.w + 0.5, ry, SKY.tin);
  // the truss each side: chords, posts and diagonals in rust-brown steel
  const n = Math.max(4, Math.round(span / 2.5));
  const pw = span / n;
  const diag = Math.hypot(pw, SKY.truss - 0.3);
  const tilt = Math.atan2(pw, SKY.truss - 0.3);
  const dgeo = new THREE.BoxGeometry(0.1, diag, 0.1);
  for (const sd of [-1, 1]) {
    const sx = vx * sd * (SKY.w / 2);
    const sz = vz * sd * (SKY.w / 2);
    b.box(cx + sx, Y + 0.18, cz + sz, span, 0.22, 0.2, ry, SKY.rust);
    b.box(cx + sx, Y + SKY.truss, cz + sz, span, 0.22, 0.2, ry, SKY.rust);
    for (let j = 0; j <= n; j++) {
      const t = -span / 2 + j * pw;
      b.box(cx + ux * t + sx, Y + SKY.truss / 2, cz + uz * t + sz, 0.14, SKY.truss, 0.14, ry, SKY.rust);
      if (j === n) continue;
      const qx = cx + ux * (t + pw / 2) + sx;
      const qz = cz + uz * (t + pw / 2) + sz;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, (j % 2 ? 1 : -1) * tilt, 'YXZ'));
      b.addGeometry(dgeo, new THREE.Matrix4().compose(new THREE.Vector3(qx, Y + SKY.truss / 2, qz), q, new THREE.Vector3(1, 1, 1)), SKY.rust);
    }
  }
  dgeo.dispose();
  // the stair towers: blue columns to the walkway, the flights dog-legged
  // along the footpath (down away from the bridge, a landing, back down to
  // its foot): each flight a sloped waist slab with its steps on it, blue
  // steel stringers either side, balusters and a red rail; the landings on
  // columns of their own
  const rise = Y - FOOT;
  const steps = 18;
  const tread = 0.3;
  const run = steps * tread;
  const fw = 1.3; // a flight's width
  const lane = 0.72; // (its middle, either side of the tower's middle line)
  const halfRise = rise / 2;
  const slope = Math.atan2(halfRise, run);
  const slopeLen = Math.hypot(run, halfRise);
  const beam = (b, cx, cy, cz, w, h, len, tilt, col) => {
    const g = new THREE.BoxGeometry(w, h, len);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, fr.heading, 0, 'YXZ'));
    b.addGeometry(g, new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), q, new THREE.Vector3(1, 1, 1)), col);
    g.dispose();
  };
  const pj = { index: 0, s: 0, d: 0, y: 0 };
  for (const t of [tL, tR]) {
    let px = mx + ux * t;
    let pz = mz + uz * t;
    // (where the carriageway beside its flights widens, its columns would stand
    // in the road: the tower moved out until every one clears the kerb)
    const out = Math.sign(t === tL ? dL : dR) || 1;
    let push = 0;
    for (const al of [-1.4, 1.4, 1.6 + run, 3 + run]) for (const ac of [-1.45, 1.45]) {
      track.project(px + fr.tx * al + fr.rx * ac, pz + fr.tz * al + fr.rz * ac, -1, pj);
      const edge = track.hwAt(pj.index) + KERB + 0.2;
      if (Math.sign(pj.d) === out && Math.abs(pj.d) < edge) push = Math.max(push, edge - Math.abs(pj.d));
    }
    px += fr.rx * out * push;
    pz += fr.rz * out * push;
    const ax = fr.tx;
    const az = fr.tz;
    const sideX = fr.rx;
    const sideZ = fr.rz;
    const tower = cb.get(px, pz, 'plain');
    const P2 = (al, ac) => [px + ax * al + sideX * ac, pz + az * al + sideZ * ac];
    // the top landing (the walkway's end) and its four columns
    tower.box(px, Y - 0.1, pz, 2 * (lane + fw / 2) + 0.2, 0.25, 3.0, fr.heading, SKY.floor);
    for (const al of [-1.4, 1.4]) for (const ac of [-1.45, 1.45]) {
      const [cx2, cz2] = P2(al, ac);
      tower.box(cx2, Y / 2, cz2, 0.26, Y, 0.26, fr.heading, SKY.blue);
    }
    // the half-way landing and its columns
    const land0 = 1.5 + run;
    const [lx, lz] = P2(land0 + 0.8, 0);
    tower.box(lx, FOOT + halfRise - 0.1, lz, 2 * (lane + fw / 2) + 0.2, 0.25, 1.6, fr.heading, SKY.floor);
    for (const al of [land0 + 0.1, land0 + 1.5]) for (const ac of [-1.45, 1.45]) {
      const [cx2, cz2] = P2(al, ac);
      tower.box(cx2, (FOOT + halfRise) / 2, cz2, 0.22, FOOT + halfRise, 0.22, fr.heading, SKY.blue);
    }
    // the two flights: the upper from the walkway down to the landing, the lower from it back down to the footpath
    for (const [ac, yTop, back] of [[lane, Y, false], [-lane, FOOT + halfRise, true]]) {
      const yBot = yTop - halfRise;
      const tilt = back ? -slope : slope;
      const [mcx, mcz] = P2(1.5 + run / 2, ac);
      // the waist slab under the steps
      beam(tower, mcx, (yTop + yBot) / 2 - 0.22, mcz, fw, 0.18, slopeLen + 0.1, tilt, C('#8c8680'));
      // the steps on it
      for (let j = 0; j < steps; j++) {
        const f = (j + 0.5) / steps;
        const al = back ? 1.5 + run * (1 - f) : 1.5 + run * f;
        const y = yTop - halfRise * ((j + 1) / steps);
        const [sx2, sz2] = P2(al, ac);
        tower.box(sx2, y - 0.09, sz2, fw, 0.2, tread + 0.02, fr.heading, SKY.tread);
      }
      for (const e of [-fw / 2 - 0.06, fw / 2 + 0.06]) {
        const [rx2, rz2] = P2(1.5 + run / 2, ac + e);
        // the stringer, blue steel
        beam(tower, rx2, (yTop + yBot) / 2 - 0.12, rz2, 0.1, 0.38, slopeLen + 0.1, tilt, SKY.blue);
        // the rail, red, 0.95 m over the steps' nosing, and its balusters
        beam(tower, rx2, (yTop + yBot) / 2 + 0.95, rz2, 0.06, 0.06, slopeLen, tilt, SKY.red);
        for (let q = 1; q < 5; q++) {
          const f = q / 5;
          const al = back ? 1.5 + run * (1 - f) : 1.5 + run * f;
          const [bx2, bz2] = P2(al, ac + e);
          const y = yTop - halfRise * f;
          tower.box(bx2, y + 0.48, bz2, 0.05, 0.95, 0.05, fr.heading, SKY.red);
        }
      }
    }
    const [fx2, fz2] = P2(1.5 + run / 2 + 0.4, 0);
    world.occ.markRect(fx2, fz2, 3.2, run + 5.5, fr.heading, 3);
    markStructure(world, fx2, fz2, 3.0, run + 5, fr.heading);
  }
  // the hoarding along its south face
  const item = atlas.items.has('blr_skywalk_ad') ? atlas.get('blr_skywalk_ad') : null;
  if (item) {
    const w = Math.min(span - 2, 12.5);
    const h = Math.min(3.2, w / item.aspect);
    const hx = cx + vx * (SKY.w / 2 + 0.25);
    const hz = cz + vz * (SKY.w / 2 + 0.25);
    b.box(hx, Y + 1.4, hz, w + 0.3, h + 0.3, 0.2, ry, C('#2b2b2e'));
    addSignQuad(cb.get(hx, hz, 'signBoard'), item, hx + vx * 0.12, Y + 1.4, hz + vz * 0.12, w, h, Math.atan2(vx, vz));
  }
  // (nothing tall stands up through it; it stands clear over the road)
  world.clear.markRect(cx, cz, span + 2, SKY.w + 1, ry, Y - 0.3, Y + 9);
  world.landmarks.push({ name: 'Domlur skywalk', x: cx, z: cz });
}
