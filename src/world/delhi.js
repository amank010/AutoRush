import * as THREE from 'three';
import { ChunkedBuilder, GeoBuilder } from '../core/GeoBuilder.js';
import { FACADE_TILE, mulberry32 } from './textures.js';
import { RAMP_SOFT } from './materials.js';
import { addSignQuad, DELHI_STATIONS, stationKey, PLACARDS } from './signs.js';
import { CROSS } from '../track/roadMesh.js';
import { geoFrame } from '../track/route.js';
import { TrackGrid } from './streets.js';
import { Crowd } from '../people/Crowd.js';
import { openWall } from './corridor.js';
import { buildCPReal } from './cpReal.js';

const C = (h) => new THREE.Color(h);
const TERRACOTTA = C('#c4583a');
const LIME = C('#f1e9da'); // the white lime plaster on the instruments' edges
const SANDSTONE = C('#e3c79a');
const PALE_STONE = C('#ecd9b6');
const RED_STONE = C('#b4553a');
const FORT_RED = C('#b44a30');
const MARBLE = C('#f6f3ec');
const GOLD = C('#e8b23a');
const KHAKI = C('#b49a62');
const DARK = C('#2a2430');
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Delhi's set pieces, placed where the real ones stand (layout.delhi, real
 * metres mapped through the track's geo frame): the Jantar Mantar
 * observatory and the dharna beside it, police lines and barricades on the
 * march route, both Parliament buildings, India Gate, Rashtrapati Bhavan
 * with North and South Block, the Red Fort walls and gates, Jama Masjid,
 * Gurdwara Bangla Sahib, New Delhi railway station and its platforms,
 * Palika Bazar, the flag over Central Park and the metro entrances.
 * Every footprint is checked against the occupancy grid (nothing may stand
 * on the race road); a monument that doesn't fit moves or shrinks a little.
 * Runs after the hand-placed landmarks and before the city rows, which
 * then flow round all this.
 */
export function buildDelhi(world) {
  const { track } = world;
  const cfg = track.layout.delhi;
  const cb = new ChunkedBuilder(200);
  const rnd = mulberry32(1947);
  const G = geoFrame(track.layout.geo);
  const ctx = { world, track, cb, rnd, G, crowd: new CrowdScene(world.lite), toGame: ([x, z]) => G.toGame(x, z) };
  FLAGS = world.flags;
  const group = new THREE.Group();
  group.name = 'delhi';

  // Connaught Place at 1:1, from the real map (first: the rest fits round it)
  if (cfg.cpReal) {
    const cp = buildCPReal(world);
    if (cp) group.add(cp);
    const street = buildCPStreet(world);
    if (street) group.add(street);
  }
  if (cfg.jantarMantar) jantarMantar(ctx, cfg.jantarMantar);
  // (the police posts first: the protest claims the whole pavement round them)
  for (const p of cfg.police || []) policePost(ctx, p);
  if (cfg.protest) protest(ctx, cfg.protest);
  for (const b of cfg.barricades || []) barricadeRun(ctx, b);
  if (cfg.parliament) parliament(ctx, cfg.parliament);
  if (cfg.gurdwara) gurdwara(ctx, cfg.gurdwara);
  if (cfg.indiaGate) indiaGate(ctx, cfg.indiaGate);
  if (cfg.rashtrapati) rashtrapati(ctx, cfg.rashtrapati);
  if (cfg.ministries) ministries(ctx, cfg.ministries);
  if (cfg.redFort) redFort(ctx, cfg.redFort);
  if (cfg.jamaMasjid) jamaMasjid(ctx, cfg.jamaMasjid);
  if (cfg.newDelhiStation) newDelhiStation(ctx, cfg.newDelhiStation);
  if (cfg.palika) palikaBazar(ctx, cfg.palika);
  if (cfg.flag) giantFlag(ctx, cfg.flag);
  for (const t of cfg.towers || []) landmarkTower(ctx, t);
  if (cfg.rails) railways(ctx, group);
  if (cfg.metro) metroEntrances(ctx);

  cb.build(
    group,
    {
      glass: world.mats.glass,
      concrete: world.mats.concrete,
      plain: world.mats.plain,
      emissive: world.mats.emissiveVC,
      grass: world.mats.grass,
      paver: world.mats.paver,
      signBoard: world.signMats.board,
      signToon: world.signMats.toon,
      signCut: world.signMats.cut,
      shop: world.mats.shop,
    },
    new Set(['glass', 'concrete', 'plain', 'shop'])
  );
  ctx.crowd.build(world, group);
  return group;
}

// ---------------------------------------------------------------- helpers

let FLAGS = null; // the city's FlagSet while buildDelhi runs

/** Local frame at (x, z) turned ry (local +z = front): world placement helpers. */
function local(cb, x, z, ry, k = 1) {
  const c = Math.cos(ry) * k;
  const s = Math.sin(ry) * k;
  const W = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  const q = new THREE.Quaternion();
  return {
    W,
    ry,
    /** Box centred at local (lx, y, lz). */
    box(key, lx, y, lz, sx, sy, sz, col, opts) {
      const [wx, wz] = W(lx, lz);
      cb.get(wx, wz, key).box(wx, y * k, wz, sx * k, sy * k, sz * k, ry, col, opts);
    },
    /** A three.js geometry at local (lx, y, lz), turned rot more about Y, scaled. */
    geo(key, geom, lx, y, lz, col, rot = 0, scale = null, tilt = null) {
      const [wx, wz] = W(lx, lz);
      q.setFromAxisAngle(UP, ry + rot);
      if (tilt) q.multiply(tilt);
      const sc = scale ? scale.clone().multiplyScalar(k) : new THREE.Vector3(k, k, k);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(wx, y * k, wz), q, sc);
      cb.get(wx, wz, key).addGeometry(geom, m, col);
    },
    /** A waving flag hung from the pole top at local (lx, y, lz). */
    flag(lx, y, lz, w, h, kind = 'india') {
      const [wx, wz] = W(lx, lz);
      FLAGS?.add([wx, y * k, wz], w * k, h * k, kind);
    },
    /** Atlas sign facing local +z (rot turns it), centred at local (lx, y, lz). */
    sign(key, item, lx, y, lz, w, rot = 0, back = false) {
      const [wx, wz] = W(lx, lz);
      addSignQuad(cb.get(wx, wz, key), item, wx, y * k, wz, w * k, (w * k) / item.aspect, ry + rot, null, back);
    },
  };
}

/** Angle that turns a local frame at (x, z) to face the nearest race road. */
function faceTrack(track, x, z) {
  const i = track._globalNearest(x, z);
  return Math.atan2(track.x[i] - x, track.z[i] - z);
}

function distToTrack(track, x, z) {
  const i = track._globalNearest(x, z);
  return Math.hypot(track.x[i] - x, track.z[i] - z);
}

/** First spot round (x, z) (spiralling out to `reach`) where a w x d footprint is free. */
function fitRect(world, x, z, w, d, ry, reach = 40, margin = 1) {
  if (world.occ.rectFree(x, z, w, d, ry, margin)) return [x, z];
  for (let r = 6; r <= reach; r += 6) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      if (world.occ.rectFree(px, pz, w, d, ry, margin)) return [px, pz];
    }
  }
  return null;
}

/** Every cell of a polygon (flat [x, z, ...]) free? */
function polyFree(world, pts, step = 3) {
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = 0; k < pts.length; k += 2) {
    x0 = Math.min(x0, pts[k]);
    x1 = Math.max(x1, pts[k]);
    z0 = Math.min(z0, pts[k + 1]);
    z1 = Math.max(z1, pts[k + 1]);
  }
  for (let z = z0; z <= z1; z += step) for (let x = x0; x <= x1; x += step) if (inPoly(pts, x, z) && world.occ.get(x, z) !== 0) return false;
  return true;
}

function inPoly(pts, x, z) {
  let c = false;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const [xi, zi, xj, zj] = [pts[i], pts[i + 1], pts[j], pts[j + 1]];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

function markPoly(world, pts, v = 3) {
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = 0; k < pts.length; k += 2) {
    x0 = Math.min(x0, pts[k]);
    x1 = Math.max(x1, pts[k]);
    z0 = Math.min(z0, pts[k + 1]);
    z1 = Math.max(z1, pts[k + 1]);
  }
  for (let z = z0; z <= z1; z += 1) for (let x = x0; x <= x1; x += 1) if (inPoly(pts, x, z)) world.occ.markPoint(x, z, v);
}

/** Any real street (class <= maxCls) of the map within r of (x, z)? */
function streetNear(track, x, z, r, maxCls = 3) {
  const geo = track.geo;
  if (!geo) return false;
  const r2 = r * r;
  for (const road of geo.roads) {
    if (road.cls > maxCls) continue;
    const P = road.pts;
    for (let k = 0; k + 3 < P.length; k += 2) {
      const ax = P[k];
      const az = P[k + 1];
      const bx = P[k + 2];
      const bz = P[k + 3];
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      if ((ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2 < r2) return true;
    }
  }
  return false;
}

/** Track arc length range [from, to] ([cp, metres]) -> { s0, len }. */
function span(track, from, to) {
  const s0 = track.cpS[from[0]] + from[1];
  const s1 = track.cpS[to[0]] + to[1];
  let len = s1 - s0;
  if (len < 0) len += track.length;
  return { s0, len };
}

/** Prism of a 2D shape (in local x/y), depth along local z, centred on z. */
function prism(shape, depth) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 16 });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** Flat annulus sector (inner r0, outer r1, angles a0..a1) standing in the x/y plane, depth along z. */
function arcWall(r0, r1, a0, a1, depth) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r1, a0, a1, false);
  s.absarc(0, 0, r0, a1, a0, true);
  s.closePath();
  return prism(s, depth);
}

function dome(r, color = null, onion = false) {
  if (!onion) return new THREE.SphereGeometry(r, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2);
  // onion profile: swells past the drum, tapers to a finial
  const pts = [];
  for (let k = 0; k <= 14; k++) {
    const t = k / 14;
    const rad = r * (t < 0.45 ? 1 + 0.18 * Math.sin((t / 0.45) * Math.PI * 0.5) : 1.18 * Math.cos(((t - 0.45) / 0.55) * Math.PI * 0.5) ** 1.2);
    pts.push(new THREE.Vector2(Math.max(0.02, rad), t * r * 1.5));
  }
  return new THREE.LatheGeometry(pts, 18);
}

/** Small domed kiosk on four posts (chhatri). */
function chhatri(L, lx, y, lz, size, stone, domeCol) {
  for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) L.box('plain', lx + ox * size * 0.38, y + size * 0.45, lz + oz * size * 0.38, size * 0.12, size * 0.9, size * 0.12, stone);
  L.box('plain', lx, y + size * 0.95, lz, size, size * 0.12, size, stone);
  L.geo('plain', dome(size * 0.42), lx, y + size * 1.0, lz, domeCol || stone);
  L.box('plain', lx, y + size * 1.48, lz, size * 0.06, size * 0.22, size * 0.06, GOLD);
}

// ---------------------------------------------------------------- people

/**
 * Who stands where, in the terms the scenes below think in: their pose here, and
 * a person from people/Crowd.js there (a real body, a clip to play, their own
 * clothes). 0 standing about, 1 shouting, 2 a woman among them, 3 sitting on the
 * ground, 4 holding up a placard or a flag.
 */
class CrowdScene {
  constructor(lite) {
    this.rnd = mulberry32(8123); // (its own dice: see Crowd)
    this.crowd = new Crowd({ lite, seed: 8124 });
  }

  add(pose, x, z, ry, color, y = 0, s = 1) {
    const r = this.rnd;
    const pick = (a) => a[Math.floor(r() * a.length)];
    const opts = { color };
    if (color === KHAKI) {
      opts.body = 'police';
      opts.color = null;
      opts.clip = r() < 0.75 ? 'atEase' : 'idle';
    } else if (pose === 0) {
      opts.female = r() < 0.2;
      opts.clip = pick(['idle', 'idle', 'folded', 'talk', 'phone', 'clap']);
    } else if (pose === 1) {
      opts.female = r() < 0.25;
      opts.clip = pick(['cheer', 'cheer', 'shout', 'clap', 'wave']);
    } else if (pose === 2) {
      opts.female = true;
      opts.color = null;
      opts.clip = pick(['idle', 'clap', 'talk', 'wave', 'folded']);
    } else if (pose === 3) {
      opts.female = r() < 0.4;
      opts.clip = 'sit';
    } else {
      opts.female = false;
      opts.clip = 'hold';
    }
    if (opts.female && opts.color && r() < 0.7) opts.color = null;
    return this.crowd.add(x, y, z, ry, s, opts);
  }

  build(world, group) {
    this.crowd.build(world, group);
  }
}

// protest colours: white kurtas, saffron, green, the odd blue and red
const CROWD_COLS = ['#f4f1ea', '#f4f1ea', '#f4f1ea', '#ff9a2e', '#2e8b3e', '#3b6fd1', '#d8452f', '#f2c14e', '#e86a9a', '#7e57c2'].map(C);

// ---------------------------------------------------------------- Jantar Mantar

/**
 * Jantar Mantar (1724): Sawai Jai Singh's observatory inside its compound
 * wall. The Samrat Yantra's great triangle and its quadrant wings, the
 * Misra Yantra with its white arcs and stair (the reference photo), the
 * twin Ram Yantra cylinders and the sunken Jai Prakash bowls, all in
 * terracotta-red plaster with white lime edges, on a lawn with palms.
 */
function jantarMantar(ctx, cfg) {
  const { world, track, cb, rnd, G } = ctx;
  const outline = track.geo?.sights?.jantarMantar;
  const [cx, cz] = ctx.toGame(cfg.at);
  // compound: the real outline, else a box round the centre
  let pts = outline ? Array.from(outline) : null;
  if (!pts) {
    const hw = 46;
    const hd = 100;
    pts = [cx - hw, cz - hd, cx + hw, cz - hd, cx + hw, cz + hd, cx - hw, cz + hd];
  }
  // lawn over the compound (only where nothing else is)
  const lawn = cb.get(cx, cz, 'grass');
  const contour = [];
  for (let k = 0; k < pts.length; k += 2) contour.push(new THREE.Vector2(pts[k], pts[k + 1]));
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, [])) {
    const [pa, pb, pc] = [contour[a], contour[b], contour[c]];
    const area = (pb.x - pa.x) * (pc.y - pa.y) - (pc.x - pa.x) * (pb.y - pa.y);
    const [p1, p2] = area < 0 ? [pb, pc] : [pc, pb];
    lawn.quad([pa.x, 0.03, pa.y], [p1.x, 0.03, p1.y], [p2.x, 0.03, p2.y], [p2.x, 0.03, p2.y], [pa.x / 4, pa.y / 4, p1.x / 4, p1.y / 4, p2.x / 4, p2.y / 4, p2.x / 4, p2.y / 4], new THREE.Color(1, 1, 1), [0, 1, 0]);
  }
  // compound wall: ochre with white coping and railings, broken where a road is
  for (let k = 0; k < pts.length; k += 2) {
    const ax = pts[k];
    const az = pts[k + 1];
    const bx = pts[(k + 2) % pts.length];
    const bz = pts[(k + 3) % pts.length];
    const L = Math.hypot(bx - ax, bz - az);
    const ry = Math.atan2(bx - ax, bz - az);
    for (let t = 1.5; t < L - 1.5; t += 3) {
      const x = ax + ((bx - ax) * t) / L;
      const z = az + ((bz - az) * t) / L;
      if (world.occ.get(x, z) !== 0) continue;
      cb.get(x, z, 'plain').box(x, 0.55, z, 0.5, 1.1, 3, ry, C('#c9864f'));
      cb.get(x, z, 'plain').box(x, 1.15, z, 0.62, 0.1, 3, ry, LIME);
      cb.get(x, z, 'plain').box(x, 1.65, z, 0.06, 1.0, 3, ry, C('#1f3d2a'), { faces: '+x-x' });
    }
  }
  // principal axis: the instruments line up north-south (game -z is north)
  const L0 = local(cb, cx, cz, Math.PI); // local +z points north
  const free = (lx, lz, w, d) => {
    const [x, z] = L0.W(lx, lz);
    return inPoly(pts, x, z) && world.occ.rectFree(x, z, w, d, Math.PI, 0.5);
  };
  const mark = (lx, lz, w, d) => {
    const [x, z] = L0.W(lx, lz);
    world.occ.markRect(x, z, w, d, Math.PI, 3);
  };
  // fit each instrument along the axis, nearest the given spot first
  const site = (lz0, w, d) => {
    for (const dz of [0, 8, -8, 16, -16, 24, -24, 32, -32]) for (const dx of [0, 6, -6, 12, -12]) if (free(dx, lz0 + dz, w, d)) return [dx, lz0 + dz];
    return null;
  };
  const len = 200 * (G.scale / 0.85);
  // Samrat Yantra in the middle
  const K = 1.25; // a touch over life size: they have to read at racing speed
  const sam = site(-len * 0.05, 22 * K, 40 * K);
  if (sam) {
    samratYantra(local(cb, ...L0.W(sam[0], sam[1]), Math.PI, K));
    mark(sam[0], sam[1], 30 * K, 42 * K);
    world.landmarks.push({ name: 'Samrat Yantra', x: L0.W(...sam)[0], z: L0.W(...sam)[1] });
  }
  // Misra Yantra towards the south (the corner the race comes round)
  const mis = site(-len * 0.36, 30 * K, 14 * K);
  if (mis) {
    const [mx, mz] = L0.W(mis[0], mis[1]);
    misraYantra(local(cb, mx, mz, faceTrack(track, mx, mz), K));
    mark(mis[0], mis[1], 30 * K, 14 * K);
    world.landmarks.push({ name: 'Misra Yantra', x: mx, z: mz });
  }
  // the Ram Yantras to the north, the Jai Prakash bowls between
  const ram = site(len * 0.3, 36 * K, 18 * K);
  if (ram) {
    for (const sx of [-1, 1]) ramYantra(local(cb, ...L0.W(ram[0] + sx * 9 * K, ram[1]), 0, K));
    mark(ram[0], ram[1], 38 * K, 18 * K);
  }
  const jai = site(len * 0.14, 30 * K, 14 * K);
  if (jai) {
    for (const sx of [-1, 1]) jaiPrakash(local(cb, ...L0.W(jai[0] + sx * 7.5 * K, jai[1]), 0, K));
    mark(jai[0], jai[1], 30 * K, 14 * K);
  }
  // a few palms on the lawn (the instruments stay in view from the road)
  for (let k = 0; k < 14; k++) {
    const lx = (rnd() - 0.5) * 80;
    const lz = (rnd() - 0.5) * len;
    const [x, z] = L0.W(lx, lz);
    if (!inPoly(pts, x, z) || world.occ.get(x, z) !== 0) continue;
    world.treeRequests.push({ x, z, type: 'palm', lawn: true });
  }
  // the heritage board by the road at the compound corner nearest the race
  let best = null;
  for (let k = 0; k < pts.length; k += 2) {
    const d = distToTrack(track, pts[k], pts[k + 1]);
    if (!best || d < best.d) best = { d, x: pts[k], z: pts[k + 1] };
  }
  if (best) {
    const ry = faceTrack(track, best.x, best.z);
    const B = local(cb, best.x, best.z, ry);
    const spot = fitRect(world, ...B.W(0, -4), 5, 1.2, ry, 14, 0.2);
    if (spot) {
      const S = local(cb, spot[0], spot[1], ry);
      for (const sx of [-1.8, 1.8]) S.box('plain', sx, 1.2, 0, 0.2, 2.4, 0.2, DARK);
      S.sign('signBoard', world.atlas.get('jantar_board'), 0, 2.2, 0.12, 4.2, 0, true);
    }
  }
  // (3: no park trees or side streets planted over the instruments)
  markPoly(world, pts, 3);
  world.landmarks.push({ name: 'Jantar Mantar', x: cx, z: cz });
}

/** The Samrat Yantra: a 22 m right-angled gnomon wall with a stair up its slope and quadrant wings. */
function samratYantra(L) {
  const H = 22;
  const B = 38; // base along the meridian
  const T = 4.2; // wall thickness
  const tri = new THREE.Shape();
  tri.moveTo(-B / 2, 0);
  tri.lineTo(B / 2, 0);
  tri.lineTo(B / 2, H);
  tri.closePath();
  // the triangle stands in the local z/y plane: rotate the x/y shape a quarter turn
  L.geo('plain', prism(tri, T), 0, 0, 0, TERRACOTTA, -Math.PI / 2);
  // white edges and the stair up the hypotenuse
  const steps = 36;
  for (let k = 0; k < steps; k++) {
    const t = (k + 0.5) / steps;
    const z = -B / 2 + B * t;
    L.box('plain', 0, H * t + 0.2, z, T * 0.5, 0.35, B / steps + 0.05, LIME);
    for (const sx of [-1, 1]) L.box('plain', sx * (T / 2 + 0.05), H * t - 0.05, z, 0.25, 0.8, B / steps + 0.05, LIME);
  }
  L.box('plain', 0, H + 0.6, B / 2 - 1.2, T + 0.6, 1.2, 2.6, LIME);
  L.box('plain', 0, H + 2.2, B / 2 - 1.2, 2.2, 2, 2.2, TERRACOTTA); // the chhatri-ish cap
  // the quadrants: arcs on the east and west, centred on the gnomon edge
  const R = 13;
  for (const sx of [-1, 1]) {
    const arc = arcWall(R - 1.4, R, Math.PI, Math.PI * 1.5, 5);
    // arc in the local x/y plane hanging from the gnomon at height hc, facing out
    const hc = H * 0.62;
    L.geo('plain', arc, sx * (T / 2 + R), hc, B * 0.12, TERRACOTTA, 0, new THREE.Vector3(sx, 1, 1));
    L.geo('plain', arcWall(R - 0.05, R + 0.35, Math.PI, Math.PI * 1.5, 5.1), sx * (T / 2 + R), hc, B * 0.12, LIME, 0, new THREE.Vector3(sx, 1, 1));
    // the wall under each quadrant
    L.box('plain', sx * (T / 2 + R / 2), hc / 2 - 0.4, B * 0.12, R, hc - 0.8, 4.6, TERRACOTTA);
  }
}

/** The Misra Yantra (the reference photo): arcade block, central stair-gnomon, white double arcs, end quadrants. */
function misraYantra(L) {
  const H0 = 5.2;
  L.box('plain', 0, H0 / 2, 0, 20, H0, 6, TERRACOTTA);
  L.box('plain', 0, H0 + 0.15, 0, 20.4, 0.3, 6.4, LIME);
  // two arched doorways in the front face
  for (const sx of [-1, 1]) {
    const door = new THREE.Shape();
    door.moveTo(-1.4, 0);
    door.lineTo(1.4, 0);
    door.lineTo(1.4, 2.6);
    door.absarc(0, 2.6, 1.4, 0, Math.PI, false);
    door.closePath();
    L.geo('plain', prism(door, 0.3), sx * 4.6, 0, 3.0, DARK);
  }
  // the stair-gnomon up the middle
  const g = new THREE.Shape();
  g.moveTo(-5, 0);
  g.lineTo(3, 0);
  g.lineTo(3, 13);
  g.closePath();
  L.geo('plain', prism(g, 2.6), 0, 0, 0, TERRACOTTA, -Math.PI / 2);
  for (let k = 0; k < 22; k++) {
    const t = (k + 0.5) / 22;
    L.box('plain', 0, 13 * t + 0.15, 5 - 8 * t, 1.6, 0.3, 0.42, LIME);
  }
  // the white arcs either side of the gnomon (two each), standing on the block
  for (const sx of [-1, 1]) {
    for (const [r0, r1] of [[5.2, 6.0], [7.6, 8.4]]) {
      L.geo('plain', arcWall(r0 - 0.9, r1, 0, Math.PI / 2, 1.1), sx * 0.9, H0, -0.6, TERRACOTTA, 0, new THREE.Vector3(sx, 1, 1));
      L.geo('plain', arcWall(r1 - 0.05, r1 + 0.32, 0, Math.PI / 2, 1.2), sx * 0.9, H0, -0.6, LIME, 0, new THREE.Vector3(sx, 1, 1));
    }
  }
  // quadrant walls at both ends, with a stair
  for (const sx of [-1, 1]) {
    const q = new THREE.Shape();
    q.moveTo(0, 0);
    q.lineTo(5, 0);
    q.absarc(0, 0, 5, 0, Math.PI / 2, false);
    q.closePath();
    L.geo('plain', prism(q, 1.6), sx * 11, H0 - 0.2, 0, TERRACOTTA, 0, new THREE.Vector3(sx, 1, 1));
    L.geo('plain', arcWall(4.95, 5.3, 0, Math.PI / 2, 1.7), sx * 11, H0 - 0.2, 0, LIME, 0, new THREE.Vector3(sx, 1, 1));
    L.box('plain', sx * 13.5, (H0 + 1) / 2, 0, 3, H0 + 1, 3, TERRACOTTA);
  }
}

/** A Ram Yantra: a roofless cylinder of piers round a central pillar. */
function ramYantra(L) {
  const R = 7.5;
  const n = 12;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const x = Math.cos(a) * R;
    const z = Math.sin(a) * R;
    L.geo('plain', new THREE.BoxGeometry(1.4, 5.2, 3.6), x, 2.6, z, TERRACOTTA, -a);
    L.geo('plain', new THREE.BoxGeometry(1.6, 0.3, 3.8), x, 5.35, z, LIME, -a);
  }
  L.geo('plain', new THREE.CylinderGeometry(0.9, 1.1, 6.5, 10), 0, 3.25, 0, TERRACOTTA);
  L.geo('plain', new THREE.CylinderGeometry(1.2, 1.2, 0.3, 10), 0, 6.6, 0, LIME);
}

/** A Jai Prakash: a sunken hemispherical bowl, shown by its rim and the cross-wire posts. */
function jaiPrakash(L) {
  const R = 6;
  L.geo('plain', new THREE.CylinderGeometry(R, R, 1.2, 28, 1, true), 0, 0.6, 0, TERRACOTTA);
  L.geo('plain', new THREE.TorusGeometry(R, 0.25, 4, 28), 0, 1.2, 0, LIME, 0, null, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
  L.geo('plain', new THREE.CircleGeometry(R - 0.1, 28), 0, 0.25, 0, C('#d9cbb2'), 0, null, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    L.box('plain', Math.cos(a) * R, 1.9, Math.sin(a) * R, 0.3, 1.4, 0.3, TERRACOTTA);
  }
}

// ---------------------------------------------------------------- the dharna

/**
 * The sit-in on Jantar Mantar Road, the way it looks on any protest day:
 * shamianas pitched along both pavements, a stage with loudspeakers and
 * the dharna banner, a crowd behind the police barricades with placards
 * and tricolours, a cloth banner across the road. No party, person or
 * cause is named: the scene is about the place.
 */
function protest(ctx, cfg) {
  const { world, track, cb, rnd, crowd } = ctx;
  const { s0, len } = span(track, cfg.from, cfg.to);
  const fr = {};
  const atlas = world.atlas;
  const kerb = CROSS.HW + CROSS.CURB + 0.45; // barricade line on the pavement edge
  const walk = CROSS.walkEnd;
  // ---- shamianas behind the pavement, both sides
  for (let s = 6; s < len - 6; s += 9.5) {
    track.frameAt(s0 + s, fr);
    for (const side of [-1, 1]) {
      if (rnd() < 0.18) continue;
      const d = side * (walk + 4.6);
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      const ry = Math.atan2(-side * fr.rx, -side * fr.rz);
      if (!world.occ.rectFree(x, z, 8.4, 7.4, ry, 0.2)) continue;
      shamiana(local(cb, x, z, ry), rnd);
      world.occ.markRect(x, z, 8.6, 7.6, ry, 3);
      world.clear.markRect(x, z, 8.6, 7.6, ry, 2.2, 4.4);
      // people sitting under it, facing the road
      for (let k = 0; k < 10; k++) {
        const L = local(cb, x, z, ry);
        const [px, pz] = L.W((rnd() - 0.5) * 7, (rnd() - 0.5) * 6);
        crowd.add(3, px, pz, ry + (rnd() - 0.5) * 0.8, CROWD_COLS[Math.floor(rnd() * CROWD_COLS.length)]);
      }
    }
  }
  // ---- barricades along both kerbs, with gaps
  for (let s = 2; s < len - 2; s += 2.6) {
    if (Math.floor(s / 26) % 4 === 3 && (s % 26) < 6) continue; // a gap every so often
    track.frameAt(s0 + s, fr);
    for (const side of [-1, 1]) barricade(ctx, fr.x + fr.rx * side * kerb, fr.z + fr.rz * side * kerb, Math.atan2(-side * fr.rx, -side * fr.rz));
  }
  // the pavements and the strip behind them are the protest's: no side
  // street or building row cuts through the crowd
  for (const side of [-1, 1]) world.occ.markTrackBand(track, s0, s0 + len, side < 0 ? -(walk + 10) : walk + 0.3, side < 0 ? -(walk + 0.3) : walk + 10, 3);
  // ---- constables along the barricades, keeping an eye on the crowd
  for (let s = 8; s < len - 8; s += 22) {
    track.frameAt(s0 + s, fr);
    const i = track.indexAt(s0 + s);
    for (const side of [-1, 1]) {
      if (openWall(track, i, side) > track.halfWidth + 1) continue; // (nobody on ground an auto can reach)
      const d = side * (kerb + 0.75);
      const x = fr.x + fr.rx * d + fr.tx * (rnd() - 0.5) * 3;
      const z = fr.z + fr.rz * d + fr.tz * (rnd() - 0.5) * 3;
      crowd.add(0, x, z, Math.atan2(side * fr.rx, side * fr.rz) + (rnd() - 0.5) * 0.6, KHAKI, 0.22);
    }
  }
  // ---- the crowd on the pavements and among the tents
  for (let s = 1; s < len - 1; s += 1.25) {
    track.frameAt(s0 + s, fr);
    // thickest near the stage
    const stageS = cfg.stage ? track.cpS[cfg.stage[0]] + cfg.stage[1] : s0 + len / 2;
    const near = Math.max(0, 1 - Math.abs(track.deltaS(s0 + s, stageS)) / 90);
    for (const side of [-1, 1]) {
      const n = Math.round((1 + near * 2) * (0.6 + rnd() * 0.8));
      for (let k = 0; k < n; k++) {
        const deep = rnd() < 0.35;
        const d = side * (deep ? walk + 0.6 + rnd() * 9 : kerb + 0.6 + rnd() * (walk - kerb - 0.9));
        const x = fr.x + fr.rx * d + fr.tx * (rnd() - 0.5) * 1.2;
        const z = fr.z + fr.rz * d + fr.tz * (rnd() - 0.5) * 1.2;
        if ((ctx.policeAt || []).some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < p.r * p.r)) continue; // (not in a van)
        if (world.occ.get(x, z) > 1 && !deep) continue;
        if (deep && world.occ.get(x, z) === 2) continue;
        const face = Math.atan2(-side * fr.rx, -side * fr.rz) + (rnd() - 0.5) * 0.9;
        const t = rnd();
        let pose = t < 0.3 ? 1 : t < 0.55 ? 2 : 0;
        // placards and flags held up (those people stand still, see Crowd)
        const holds = pose === 1 && rnd() < 0.55;
        if (holds) pose = 4;
        const who = crowd.add(pose, x, z, face, CROWD_COLS[Math.floor(rnd() * CROWD_COLS.length)], 0.22, 0.92 + rnd() * 0.16);
        if (holds) {
          // (rolled whoever it is: what a phone leaves out mustn't move what's built after it)
          const flag = rnd() < 0.25;
          const placard = Math.floor(rnd() * PLACARDS.length);
          if (!who) continue;
          const L = local(cb, x, z, face);
          if (flag) {
            L.box('plain', 0.27, 2.5, 0, 0.04, 1.6, 0.04, C('#8a6a3a'));
            L.flag(0.27, 3.28, 0, 0.9, 0.6);
          } else {
            L.box('plain', 0.27, 2.2, 0, 0.03, 0.7, 0.03, C('#8a6a3a'));
            L.sign('signBoard', atlas.get('placard_' + placard), 0.27, 2.55, 0.03, 0.85, 0, true);
          }
          // the pole on down to the pavement, its foot resting there: with nobody holding it (in the
          // rain nobody's out, at night fewer: people/Crowd.js setMood) it stands planted, not in the
          // air. (Built quiet: nothing more for an auto to hit, nor a tree to keep clear of.)
          const foot = flag ? 1.7 : 1.85;
          const w = flag ? 0.04 : 0.03;
          const low = () => L.box('plain', 0.27, (0.22 + foot) / 2, 0, w, foot - 0.22, w, C('#8a6a3a'));
          if (world.solids) world.solids.quiet(low);
          else low();
        }
      }
    }
  }
  // ---- the stage
  if (cfg.stage) {
    const s = track.cpS[cfg.stage[0]] + cfg.stage[1];
    track.frameAt(s, fr);
    for (const side of [-1, 1]) {
      const d = side * (walk + 6.5);
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      const ry = Math.atan2(-side * fr.rx, -side * fr.rz);
      if (!world.occ.rectFree(x, z, 12, 8, ry, 0) && side < 0) continue;
      stage(local(cb, x, z, ry), atlas);
      world.occ.markRect(x, z, 12.4, 8.4, ry, 3);
      world.landmarks.push({ name: 'Dharna stage', x, z });
      break;
    }
  }
  // ---- cloth banner across the road near the start
  {
    const s = s0 + Math.min(len - 10, 60);
    track.frameAt(s, fr);
    const posts = [-(walk - 0.8), walk - 0.8];
    for (const d of posts) cb.get(fr.x + fr.rx * d, fr.z + fr.rz * d, 'plain').box(fr.x + fr.rx * d, 3.6, fr.z + fr.rz * d, 0.18, 7.2, 0.18, fr.heading, C('#7a5a34'));
    const item = atlas.get('dharna_banner');
    const w = (walk - 0.8) * 2 - 1;
    addSignQuad(cb.get(fr.x, fr.z, 'signBoard'), item, fr.x, 6.0, fr.z, w, w / item.aspect, fr.heading + Math.PI, null, true);
    world.clear.markRect(fr.x, fr.z, w + 2, 1, fr.heading, 5.0, 7.3);
  }
}

/** A shamiana: striped cloth roof on bamboo poles, open sides, a dhurrie underneath. */
function shamiana(L, rnd) {
  const stripes = [['#d32f2f', '#fff5e0'], ['#f9a825', '#fff5e0'], ['#1565c0', '#ffffff'], ['#2e7d32', '#fff5e0']][Math.floor(rnd() * 4)].map(C);
  const W = 8;
  const D = 7;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) L.box('plain', (sx * W) / 2, 1.5, (sz * D) / 2, 0.12, 3, 0.12, C('#8a6a3a'));
  L.box('plain', 0, 3.6, 0, 0.12, 1.2, 0.12, C('#8a6a3a'));
  // pitched roof in stripes
  const n = 8;
  for (let k = 0; k < n; k++) {
    const x0 = -W / 2 + (W * k) / n;
    const x1 = x0 + W / n;
    const col = stripes[k % 2];
    // two slopes meeting at the ridge (local x runs along it)
    for (const sz of [-1, 1]) {
      const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), sz * 0.32);
      L.geo('plain', new THREE.BoxGeometry(W / n, 0.06, D / 2 + 0.3), (x0 + x1) / 2, 3.25, (sz * D) / 4, col, 0, null, tilt);
    }
  }
  L.box('plain', 0, 3.3, 0, W + 0.2, 0.5, 0.2, stripes[0]);
  // the valance round the edge
  L.box('plain', 0, 2.75, D / 2, W, 0.5, 0.05, stripes[0]);
  L.box('plain', 0, 2.75, -D / 2, W, 0.5, 0.05, stripes[0]);
  // dhurrie (floor rug)
  L.box('plain', 0, 0.03, 0, W - 0.6, 0.06, D - 0.6, C('#b23a3a'), { faces: '+y' });
}

/** Stage: platform, backdrop with the dharna banner, speaker stacks, flags. */
function stage(L, atlas) {
  L.box('plain', 0, 0.6, 0, 11, 1.2, 6.5, C('#5d4037'));
  L.box('plain', 0, 1.22, 0, 11, 0.05, 6.5, C('#c62828'), { faces: '+y' });
  L.box('plain', 0, 3.6, -3.1, 11, 4.8, 0.25, C('#fffaf0'));
  L.sign('signBoard', atlas.get('dharna_banner'), 0, 4.4, -2.95, 10.4);
  for (const sx of [-1, 1]) {
    L.box('plain', sx * 5, 2.0, 2.6, 1.0, 1.6, 0.9, DARK);
    L.box('plain', sx * 5.6, 3.5, -2.5, 0.08, 7, 0.08, C('#8a8a8a'));
    // loudspeaker horns on the pole
    L.geo('plain', new THREE.CylinderGeometry(0.42, 0.08, 0.8, 8), sx * 5.6, 6.6, -2.1, C('#d9d9d9'), 0, null, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
    // a tricolour on a bamboo pole at each corner
    L.box('plain', sx * 5.4, 4.5, 3.0, 0.08, 6.6, 0.08, C('#8a6a3a'));
    L.flag(sx * 5.4, 7.75, 3.0, 1.5, 1.0);
  }
  // mic stand and a dais
  L.box('plain', 0, 1.8, 1.2, 1.4, 1.2, 0.7, C('#795548'));
  L.box('plain', 0.3, 2.4, 1.2, 0.04, 1.2, 0.04, DARK);
}

/** Barricade panel on A-frame legs at (x, z), facing ry. */
function barricade(ctx, x, z, ry) {
  const { cb, world } = ctx;
  if (world.clear.blocked(x, z, 0, 1.5, 0.5)) return;
  const L = local(cb, x, z, ry);
  world.solids?.material('barricade');
  for (const sx of [-1.15, 1.15]) {
    L.box('plain', sx, 0.6, 0, 0.07, 1.2, 0.07, C('#8a6a1a'));
    L.box('plain', sx, 0.05, 0, 0.1, 0.1, 0.9, C('#5a4a1a'));
  }
  L.sign('signBoard', world.atlas.get('barricade'), 0, 0.82, 0, 2.4, 0, true);
  // the panel itself (a sign is flat: not solid by itself); they hold back a crowd
  world.solids?.offer(x, z, 1.25, 0.08, ry, 0.1, 1.35, false, 'barricade');
  world.solids?.material('stone');
}

/** Police vans (and a water cannon) parked off the road, with constables and barricades. */
function policePost(ctx, cfg) {
  const { world, track, cb, rnd, crowd } = ctx;
  const s = track.cpS[cfg.cp] + cfg.off;
  const fr = track.frameAt(s, {});
  const i = track.indexAt(s);
  const base = cfg.side > 0 && track.divided[i] ? CROSS.farWalkEnd : CROSS.walkEnd;
  const d = cfg.side * (base + 2);
  const x = fr.x + fr.rx * d;
  const z = fr.z + fr.rz * d;
  const ry = fr.heading;
  const len = cfg.cannon ? 9 : 6;
  if (!world.occ.rectFree(x, z, 3.2, len + 1, ry, 0.2)) return;
  const L = local(cb, x, z, ry);
  if (cfg.cannon) waterCannon(L);
  else policeVan(L, world.atlas);
  world.occ.markRect(x, z, 3.4, len + 1.4, ry, 3);
  (ctx.policeAt ||= []).push({ x, z, r: len / 2 + 2 });
  // constables in a line on the pavement, and a run of barricades
  for (let k = 0; k < 6; k++) {
    const dd = cfg.side * (base - 1.5 - rnd() * 2);
    const ss = s + (k - 3) * 1.6 + rnd() * 0.4;
    const f = track.frameAt(ss, {});
    crowd.add(0, f.x + f.rx * dd, f.z + f.rz * dd, Math.atan2(-cfg.side * f.rx, -cfg.side * f.rz), KHAKI, 0.22);
  }
  for (let k = -3; k <= 3; k++) {
    const f = track.frameAt(s + k * 2.6, {});
    const dd = cfg.side * (CROSS.HW + CROSS.CURB + 0.45);
    barricade(ctx, f.x + f.rx * dd, f.z + f.rz * dd, Math.atan2(-cfg.side * f.rx, -cfg.side * f.rz));
  }
}

function policeVan(L, atlas) {
  L.box('plain', 0, 1.55, 0, 2.3, 2.1, 5.6, C('#f2f2ee'));
  L.box('plain', 0, 1.05, 0, 2.34, 0.35, 5.64, C('#1d3f9c'));
  L.box('glass', 0, 2.0, 2.81, 2.0, 0.8, 0.04, C('#5a7a96'), { tile: [2, 1] });
  L.box('plain', 0, 0.38, 0, 2.2, 0.35, 5.2, DARK);
  for (const sx of [-1, 1]) {
    for (const sz of [-1.8, 1.8]) L.geo('plain', new THREE.CylinderGeometry(0.42, 0.42, 0.3, 12), sx * 1.05, 0.42, sz, C('#1b1b1b'), 0, null, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
    L.sign('signBoard', atlas.get('police_side'), sx * 1.17, 1.75, -0.3, 3.2, sx * Math.PI / 2);
  }
  L.box('emissive', -0.4, 2.7, 1.6, 0.7, 0.18, 0.3, C('#ff2a2a').multiplyScalar(2.2));
  L.box('emissive', 0.4, 2.7, 1.6, 0.7, 0.18, 0.3, C('#2a5aff').multiplyScalar(2.2));
}

function waterCannon(L) {
  L.box('plain', 0, 1.8, 0, 2.5, 2.6, 8.4, C('#23396b'));
  L.box('plain', 0, 1.2, 0, 2.54, 0.4, 8.44, C('#f2f2ee'));
  L.box('plain', 0, 3.4, -1.2, 1.6, 0.6, 1.6, C('#3a4a6a'));
  L.geo('plain', new THREE.CylinderGeometry(0.16, 0.2, 2.2, 8), 0, 3.7, -0.2, C('#9aa0aa'), 0, null, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2.4));
  L.box('glass', 0, 2.5, 4.21, 2.2, 0.9, 0.04, C('#5a7a96'), { tile: [2, 1] });
  for (const sx of [-1, 1]) for (const sz of [-2.8, 0, 2.8]) L.geo('plain', new THREE.CylinderGeometry(0.5, 0.5, 0.36, 12), sx * 1.15, 0.5, sz, C('#1b1b1b'), 0, null, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
  L.box('emissive', 0, 3.25, 3.6, 1.6, 0.18, 0.3, C('#2a5aff').multiplyScalar(2.2));
}

/** Barricades along both kerbs between two track points, open where a street joins. */
function barricadeRun(ctx, cfg) {
  const { track } = ctx;
  const { s0, len } = span(track, cfg.from, cfg.to);
  const fr = {};
  const kerb = CROSS.HW + CROSS.CURB + 0.45;
  for (let s = 0; s < len; s += 2.6) {
    track.frameAt(s0 + s, fr);
    const i = track.indexAt(s0 + s);
    for (const side of [-1, 1]) {
      if (side > 0 && track.divided[i]) continue;
      const x = fr.x + fr.rx * side * kerb;
      const z = fr.z + fr.rz * side * kerb;
      if (streetNear(track, x + fr.rx * side * 4, z + fr.rz * side * 4, 5)) continue;
      barricade(ctx, x, z, Math.atan2(-side * fr.rx, -side * fr.rz));
    }
  }
}

// ---------------------------------------------------------------- Parliament

/**
 * Sansad: the new Parliament House, a triangle in red and cream sandstone
 * with the national emblem on its roof, and beside it the old circular
 * Parliament with its colonnade of sandstone pillars round a domed hall.
 * Both shrink a little if the real spot is tight against the race road.
 */
function parliament(ctx, cfg) {
  const { world, track, cb } = ctx;
  const sc = Math.min(1, Math.max(0.6, ctx.G.scale / 0.85));
  // ---- the new building
  {
    const [x, z] = ctx.toGame(cfg.newAt);
    const ry = faceTrack(track, x, z);
    for (const side of [118, 104, 92, 80, 68].map((v) => v * sc)) {
      const inr = side / (2 * Math.sqrt(3));
      const R = side / Math.sqrt(3);
      const L = local(cb, x, z, ry);
      const tri = [L.W(-side / 2, inr), L.W(side / 2, inr), L.W(0, -R)].flat();
      if (!polyFree(world, tri)) continue;
      newParliament(L, side, world.atlas);
      markPoly(world, tri, 3);
      world.landmarks.push({ name: 'New Parliament', x, z });
      break;
    }
  }
  // ---- the old one
  {
    const [x, z] = ctx.toGame(cfg.oldAt);
    for (const R of [72, 62, 54, 46].map((v) => v * sc)) {
      const ring = [];
      for (let k = 0; k < 16; k++) ring.push(x + Math.cos((k / 16) * Math.PI * 2) * (R + 3), z + Math.sin((k / 16) * Math.PI * 2) * (R + 3));
      if (!polyFree(world, ring)) continue;
      oldParliament(local(cb, x, z, faceTrack(track, x, z)), R);
      markPoly(world, ring, 3);
      world.landmarks.push({ name: 'Old Parliament', x, z });
      break;
    }
  }
}

/** Triangular prism (side s, one edge facing local +z) from y0 to y1. */
function triPrism(s, y0, y1) {
  const inr = s / (2 * Math.sqrt(3));
  const R = s / Math.sqrt(3);
  const sh = new THREE.Shape();
  // shape x/y -> local x/-z once laid flat
  sh.moveTo(-s / 2, -inr);
  sh.lineTo(s / 2, -inr);
  sh.lineTo(0, R);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}

function newParliament(L, side, atlas) {
  L.geo('plain', triPrism(side + 6, 0, 1.4), 0, 0, 0, RED_STONE);
  L.geo('plain', triPrism(side, 1.4, 8.5), 0, 0, 0, RED_STONE);
  L.geo('plain', triPrism(side - 1, 8.5, 19), 0, 0, 0, PALE_STONE);
  L.geo('plain', triPrism(side + 0.8, 19, 20.2), 0, 0, 0, C('#cdb48c'));
  L.geo('plain', triPrism(side * 0.82, 20.2, 21), 0, 0, 0, C('#e8d6b4'));
  // pilasters round all three faces: the colonnade
  const inr = side / (2 * Math.sqrt(3));
  const R = side / Math.sqrt(3);
  const V = [[-side / 2, inr], [side / 2, inr], [0, -R]];
  for (let e = 0; e < 3; e++) {
    const [ax, az] = V[e];
    const [bx, bz] = V[(e + 1) % 3];
    const len = Math.hypot(bx - ax, bz - az);
    const rot = Math.atan2(bx - ax, bz - az) - Math.PI / 2; // face outwards
    const nx = (bz - az) / len;
    const nz = -(bx - ax) / len;
    for (let t = 4; t < len - 4; t += 4.2) {
      const px = ax + ((bx - ax) * t) / len + nx * 0.35;
      const pz = az + ((bz - az) * t) / len + nz * 0.35;
      L.geo('plain', new THREE.BoxGeometry(0.9, 9.6, 0.6), px, 13.8, pz, C('#fbf3e2'), rot);
      L.geo('plain', new THREE.BoxGeometry(1.1, 6.2, 0.5), px, 4.6, pz, C('#8e3e2a'), rot);
      // dark window bays between the pilasters
      const wx = px + ((bx - ax) / len) * 2.1 - nx * 0.2;
      const wz = pz + ((bz - az) / len) * 2.1 - nz * 0.2;
      L.geo('plain', new THREE.BoxGeometry(2.4, 2.2, 0.3), wx, 11.4, wz, C('#4a4250'), rot);
      L.geo('plain', new THREE.BoxGeometry(2.4, 2.2, 0.3), wx, 15.6, wz, C('#4a4250'), rot);
    }
    // a portico at the middle of each face
    const mx = (ax + bx) / 2 + nx * 6;
    const mz = (az + bz) / 2 + nz * 6;
    L.geo('plain', new THREE.BoxGeometry(22, 1.6, 10), mx, 15.4, mz, PALE_STONE, rot);
    for (let k = 0; k < 6; k++) {
      const off = -10 + k * 4;
      const cx = mx + (Math.cos(rot) * off);
      const cz = mz - (Math.sin(rot) * off);
      L.geo('plain', new THREE.CylinderGeometry(0.6, 0.7, 14, 10), cx + nx * 3.6, 7.6, cz + nz * 3.6, C('#f2e4c8'));
    }
  }
  // the chambers' roofs, and the emblem on top
  L.geo('plain', dome(side * 0.16), side * 0.14, 21, -side * 0.05, C('#d8c4a0'), 0, new THREE.Vector3(1, 0.35, 1));
  L.geo('plain', dome(side * 0.16), -side * 0.14, 21, -side * 0.05, C('#d8c4a0'), 0, new THREE.Vector3(1, 0.35, 1));
  L.geo('plain', new THREE.CylinderGeometry(2.4, 2.8, 2.2, 12), 0, 22.1, 0, C('#cdb48c'));
  emblem(L, 0, 23.2, 0, 1.6);
}

/** The national emblem: four lions back to back on an abacus with a wheel. */
function emblem(L, x, y, z, s) {
  const bronze = C('#6b4a2a');
  L.geo('plain', new THREE.CylinderGeometry(1.1 * s, 1.2 * s, 0.9 * s, 16), x, y + 0.45 * s, z, bronze);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    const lx = x + Math.cos(a) * 0.55 * s;
    const lz = z + Math.sin(a) * 0.55 * s;
    L.geo('plain', new THREE.SphereGeometry(0.62 * s, 10, 8), lx, y + 1.6 * s, lz, bronze, 0, new THREE.Vector3(0.9, 1.3, 0.9));
    L.geo('plain', new THREE.SphereGeometry(0.42 * s, 10, 8), x + Math.cos(a) * 0.82 * s, y + 2.45 * s, z + Math.sin(a) * 0.82 * s, bronze);
  }
}

function oldParliament(L, R) {
  // plinth and the ground storey
  L.geo('plain', new THREE.CylinderGeometry(R + 2, R + 2.5, 2.2, 48), 0, 1.1, 0, RED_STONE);
  L.geo('plain', new THREE.CylinderGeometry(R - 4, R - 4, 9, 48, 1, true), 0, 6.6, 0, RED_STONE);
  // the colonnade: a ring of pale pillars all round, a cornice over them
  const n = Math.round((Math.PI * 2 * R) / 3.4);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    L.geo('plain', new THREE.CylinderGeometry(0.55, 0.6, 12, 8), Math.cos(a) * R, 8.2, Math.sin(a) * R, C('#f1e3c6'));
  }
  L.geo('plain', new THREE.CylinderGeometry(R + 1.2, R + 1.2, 1.6, 48), 0, 15, 0, C('#e2cda5'));
  L.geo('plain', new THREE.CylinderGeometry(R - 6, R - 6, 6, 48, 1, true), 0, 12, 0, PALE_STONE);
  L.geo('plain', new THREE.CylinderGeometry(R + 0.4, R + 0.4, 1.2, 48), 0, 16.4, 0, C('#cfb68e'));
  // the Central Hall: drum and dome
  L.geo('plain', new THREE.CylinderGeometry(R * 0.3, R * 0.32, 8, 32), 0, 19, 0, PALE_STONE);
  L.geo('plain', dome(R * 0.31), 0, 23, 0, C('#d9c39b'), 0, new THREE.Vector3(1, 0.62, 1));
  L.box('plain', 0, 24 + R * 0.2, 0, 0.6, 3, 0.6, GOLD);
}

/** Gurdwara Bangla Sahib: white marble, the golden onion dome, the saffron Nishan Sahib. */
function gurdwara(ctx, cfg) {
  const { world, cb } = ctx;
  const [x0, z0] = ctx.toGame(cfg.at);
  const ry = faceTrack(ctx.track, x0, z0);
  const spot = fitRect(world, x0, z0, 40, 32, ry, 40, 2);
  if (!spot) return;
  const L = local(cb, spot[0], spot[1], ry);
  L.box('plain', 0, 1, 0, 38, 2, 30, MARBLE);
  L.box('plain', 0, 6, 0, 32, 8, 24, MARBLE);
  L.box('plain', 0, 10.3, 0, 33, 0.6, 25, C('#e6dfd0'));
  for (let k = -3; k <= 3; k++) L.box('plain', k * 4.4, 4.5, 12.1, 2.2, 5, 0.3, C('#d9cbb2')); // arches
  L.geo('plain', new THREE.CylinderGeometry(6, 6.4, 4, 20), 0, 12.6, 0, MARBLE);
  L.geo('plain', dome(5.8, null, true), 0, 14.6, 0, GOLD);
  L.box('plain', 0, 24.4, 0, 0.4, 2.4, 0.4, GOLD);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    L.geo('plain', new THREE.CylinderGeometry(1.6, 1.6, 2, 10), sx * 14, 11.6, sz * 10, MARBLE);
    L.geo('plain', dome(1.6, null, true), sx * 14, 12.6, sz * 10, GOLD);
  }
  // Nishan Sahib: a tall pole with a saffron pennant
  L.geo('plain', new THREE.CylinderGeometry(0.25, 0.4, 32, 8), 22, 16, 14, C('#d0d0d0'));
  L.flag(22, 31.8, 14, 7, 4, 'pennant');
  world.occ.markRect(spot[0], spot[1], 42, 34, ry, 3);
  world.landmarks.push({ name: 'Gurdwara Bangla Sahib', x: spot[0], z: spot[1] });
}

// ---------------------------------------------------------------- Kartavya Path

/** India Gate, the canopy behind it and the National War Memorial. */
function indiaGate(ctx, cfg) {
  const { world, track, cb, crowd, rnd } = ctx;
  const [x, z] = ctx.toGame(cfg.at);
  // the arch faces down Kartavya Path: towards the lap's start
  const ry = Math.atan2(track.x[0] - x, track.z[0] - z);
  const L = local(cb, x, z, ry);
  const stone = C('#dcb68b');
  const trim = C('#c09868');
  L.box('plain', 0, 0.7, 0, 34, 1.4, 18, C('#cdb08a'));
  for (const sx of [-1, 1]) {
    L.box('plain', sx * 9.6, 1.4 + 13.6, 0, 10.8, 27.2, 10, stone);
    // recessed panels and the small side arches on the piers
    L.box('plain', sx * 9.6, 9, 5.05, 6, 9, 0.2, trim);
    L.box('plain', sx * 15.05, 9, 0, 0.2, 9, 5, DARK);
  }
  // the arch: a slab with a semicircular head, the attic above
  const arch = new THREE.Shape();
  arch.moveTo(-4.3, 0);
  arch.lineTo(4.3, 0);
  arch.lineTo(4.3, 10);
  arch.lineTo(-4.3, 10);
  arch.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, 4.2, 0, Math.PI, false);
  hole.closePath();
  arch.holes.push(hole);
  L.geo('plain', prism(arch, 10), 0, 18.6, 0, stone);
  L.box('plain', 0, 29.6, 0, 31.4, 4.4, 11, stone);
  for (const f of [-1, 1]) L.sign('signBoard', world.atlas.get('india_text'), 0, 30.2, f * 5.55, 11, f < 0 ? Math.PI : 0);
  L.box('plain', 0, 32.2, 0, 32.4, 0.8, 12, trim);
  L.box('plain', 0, 34.6, 0, 22, 4, 9, stone);
  L.box('plain', 0, 37, 0, 14, 1, 7, trim);
  L.geo('plain', dome(4.2), 0, 37.5, 0, stone, 0, new THREE.Vector3(1, 0.55, 1));
  world.occ.markRect(x, z, 36, 20, ry, 3);
  world.landmarks.push({ name: 'India Gate', x, z });
  // the canopy (chhatri) behind it
  if (cfg.canopy) {
    const [cx, cz] = ctx.toGame(cfg.canopy);
    const C2 = local(cb, cx, cz, ry);
    C2.box('plain', 0, 0.8, 0, 13, 1.6, 13, C('#cdb08a'));
    chhatri(C2, 0, 1.6, 0, 11, stone, stone);
    world.occ.markRect(cx, cz, 14, 14, ry, 3);
  }
  // the War Memorial: concentric circles and the obelisk
  if (cfg.memorial) {
    const [mx, mz] = ctx.toGame(cfg.memorial);
    const M = local(cb, mx, mz, ry);
    for (const [r, h] of [[18, 0.9], [13, 1.6], [8, 2.4]]) M.geo('plain', new THREE.CylinderGeometry(r, r, h, 40, 1, true), 0, h / 2, 0, C('#d9d2c4'));
    M.geo('plain', new THREE.CylinderGeometry(0.5, 1.6, 15.5, 4), 0, 7.75, 0, C('#cfc6b6'));
    M.geo('emissive', new THREE.SphereGeometry(0.9, 10, 8), 0, 0.9, 0, C('#ff9a3c').multiplyScalar(2.4));
    world.occ.markCircle(mx, mz, 19, 3);
  }
  // visitors on the lawns
  for (let k = 0; k < 70; k++) {
    const a = rnd() * Math.PI * 2;
    const r = 24 + rnd() * 40;
    const px = x + Math.cos(a) * r;
    const pz = z + Math.sin(a) * r;
    if (world.occ.get(px, pz) !== 0) continue;
    crowd.add(rnd() < 0.4 ? 2 : 0, px, pz, rnd() * 6.28, CROWD_COLS[Math.floor(rnd() * CROWD_COLS.length)]);
  }
  // open lawns round the gate (no park trees in front of it), clear of the hexagon road
  const keep = Math.min(80, distToTrack(track, x, z) - 22);
  if (keep > 20) world.occ.markCircle(x, z, keep, 3);
}

/**
 * Rashtrapati Bhavan on Raisina Hill at the end of Kartavya Path, with
 * North and South Block either side of the approach. Far enough off the
 * lap that only the backdrop matters: they are built where the map puts
 * them (Rashtrapati Bhavan is past the edge of the occupancy grid).
 */
function rashtrapati(ctx, cfg) {
  const { world, cb } = ctx;
  const [x, z] = ctx.toGame(cfg.at);
  // it faces east, down the avenue
  const ry = Math.atan2(1, 0);
  const L = local(cb, x, z, ry);
  const W = 170;
  const D = 64;
  L.box('plain', 0, 3.5, 0, W, 7, D, RED_STONE);
  L.box('plain', 0, 7 + 7.5, 0, W - 2, 15, D - 2, PALE_STONE);
  L.box('plain', 0, 22.4, 0, W + 1, 0.9, D + 1, C('#cdb48c'));
  // forward wings
  for (const sx of [-1, 1]) {
    L.box('plain', sx * (W / 2 - 14), 3.5, D / 2 + 14, 28, 7, 28, RED_STONE);
    L.box('plain', sx * (W / 2 - 14), 14, D / 2 + 14, 27, 14, 27, PALE_STONE);
    chhatri(L, sx * (W / 2 - 14), 22, D / 2 + 14, 7, PALE_STONE);
    chhatri(L, sx * (W / 2 - 40), 22.8, D / 2 - 6, 5, PALE_STONE);
  }
  // the portico: a long run of tall columns across the front
  for (let k = -9; k <= 9; k++) L.geo('plain', new THREE.CylinderGeometry(0.9, 1, 15, 10), k * 3.6, 14.5, D / 2 + 3, C('#f2e2c2'));
  L.box('plain', 0, 22.4, D / 2 + 3, 72, 1.2, 5, C('#cdb48c'));
  // drum and the great dome
  L.geo('plain', new THREE.CylinderGeometry(17, 18, 10, 36), 0, 27.8, 0, PALE_STONE);
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    L.geo('plain', new THREE.CylinderGeometry(0.6, 0.6, 9, 8), Math.cos(a) * 18.4, 27.6, Math.sin(a) * 18.4, C('#f2e2c2'));
  }
  L.geo('plain', dome(17.5), 0, 32.8, 0, C('#b98a5e'), 0, new THREE.Vector3(1, 0.92, 1));
  L.box('plain', 0, 50.4, 0, 1.4, 3.6, 1.4, C('#b98a5e'));
  // the Jaipur Column in the forecourt
  L.box('plain', 0, 1.5, D / 2 + 90, 6, 3, 6, C('#d9cbb2'));
  L.geo('plain', new THREE.CylinderGeometry(0.8, 1.2, 34, 12), 0, 20, D / 2 + 90, C('#e6d6b8'));
  L.geo('plain', new THREE.SphereGeometry(1.6, 10, 8), 0, 38, D / 2 + 90, GOLD);
  world.landmarks.push({ name: 'Rashtrapati Bhavan', x, z });
  // North and South Block face each other across the approach
  for (const [key, facing] of [['north', 0], ['south', Math.PI]]) {
    if (!cfg[key]) continue;
    const [bx, bz] = ctx.toGame(cfg[key]);
    const B = local(cb, bx, bz, facing);
    const len = 150;
    B.box('plain', 0, 3, 0, len, 6, 34, RED_STONE);
    B.box('plain', 0, 6 + 8, 0, len - 2, 16, 32, PALE_STONE);
    B.box('plain', 0, 22.3, 0, len + 1, 0.8, 35, C('#cdb48c'));
    for (let k = -8; k <= 8; k++) B.geo('plain', new THREE.CylinderGeometry(0.6, 0.7, 13, 8), k * 4, 12.5, 17.5, C('#f2e2c2'));
    B.geo('plain', new THREE.CylinderGeometry(7.5, 8, 6, 24), 0, 25.6, 0, PALE_STONE);
    B.geo('plain', dome(7.6), 0, 28.6, 0, C('#b98a5e'));
    for (const sx of [-1, 1]) {
      B.box('plain', sx * (len / 2 - 6), 16, 0, 12, 32, 12, PALE_STONE);
      chhatri(B, sx * (len / 2 - 6), 32, 0, 7, PALE_STONE);
      chhatri(B, sx * 32, 22.7, 10, 4.5, PALE_STONE);
    }
    world.occ.markRect(bx, bz, len + 4, 38, facing, 3);
  }
  world.occ.markRect(x, z, W + 6, D + 60, ry, 3);
}

// ---------------------------------------------------------------- Old Delhi

/**
 * The Red Fort: its crenellated red sandstone walls along the real outline,
 * round bastions with chhatris, the Lahori Gate (twin octagonal towers, the
 * row of little white domes, the tricolour) facing Chandni Chowk, and the
 * Delhi Gate on the south side.
 */
function redFort(ctx, cfg) {
  const { world, track, cb } = ctx;
  const P = cfg.walls ? cfg.walls.flatMap(ctx.toGame) : track.geo?.sights?.redFort;
  if (!P) return;
  const n = P.length / 2;
  // signed area: which side of each edge is outside
  let area = 0;
  for (let k = 0; k < n; k++) area += P[k * 2] * P[((k + 1) % n) * 2 + 1] - P[((k + 1) % n) * 2] * P[k * 2 + 1];
  const outward = area > 0 ? -1 : 1;
  const H = 17;
  const T = 5;
  let sinceBastion = 0;
  for (let k = 0; k < n; k++) {
    const ax = P[k * 2];
    const az = P[k * 2 + 1];
    const bx = P[((k + 1) % n) * 2];
    const bz = P[((k + 1) % n) * 2 + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.5) continue;
    const tx = (bx - ax) / len;
    const tz = (bz - az) / len;
    const nx = -tz * outward;
    const nz = tx * outward; // out of the fort
    const ry = Math.atan2(nx, nz);
    for (let t = 0; t < len; t += 6) {
      const seg = Math.min(6, len - t);
      const x = ax + tx * (t + seg / 2);
      const z = az + tz * (t + seg / 2);
      if (world.occ.get(x, z) === 1 || world.occ.get(x + nx * 3, z + nz * 3) === 1) continue;
      const L = local(cb, x, z, ry);
      L.box('plain', 0, H / 2, 0, seg + 0.05, H, T, FORT_RED);
      L.box('plain', 0, H * 0.35, T / 2 + 0.3, seg + 0.05, 0.5, 0.6, C('#9a3a26')); // string course
      // merlons on the outer parapet
      for (let m = -seg / 2 + 0.9; m < seg / 2; m += 2.4) L.box('plain', m, H + 0.9, T / 2 - 0.35, 1.3, 1.8, 0.7, FORT_RED);
      world.occ.markRect(x, z, seg + 1, T + 2, ry, 3);
      sinceBastion += seg;
      if (sinceBastion > 70) {
        sinceBastion = 0;
        bastion(L, 0, T / 2 + 2, H);
      }
    }
    // a bastion where the wall turns
    const cx = bx - ax;
    const cz = bz - az;
    const nxt = ((k + 1) % n) * 2;
    const dx2 = P[(nxt + 2) % (n * 2)] - bx;
    const dz2 = P[(nxt + 3) % (n * 2)] - bz;
    const turn = Math.abs(Math.atan2(cx * dz2 - cz * dx2, cx * dx2 + cz * dz2));
    if (turn > 0.45 && world.occ.get(bx, bz) !== 1) {
      bastion(local(cb, bx, bz, ry), 0, 0, H);
      sinceBastion = 0;
    }
  }
  // the gates, on the wall nearest their real spots
  const onWall = (pt) => {
    let best = null;
    for (let k = 0; k < n; k++) {
      const ax = P[k * 2];
      const az = P[k * 2 + 1];
      const bx = P[((k + 1) % n) * 2];
      const bz = P[((k + 1) % n) * 2 + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((pt[0] - ax) * dx + (pt[1] - az) * dz) / l2));
      const x = ax + dx * t;
      const z = az + dz * t;
      const d = Math.hypot(pt[0] - x, pt[1] - z);
      if (!best || d < best.d) best = { d, x, z, ry: Math.atan2(-dz * outward, dx * outward) };
    }
    return best;
  };
  if (cfg.lahori) {
    const g = onWall(ctx.toGame(cfg.lahori));
    if (g) fortGate(local(cb, g.x, g.z, g.ry), world.atlas, 1, H);
    world.landmarks.push({ name: 'Lahori Gate', x: g.x, z: g.z });
  }
  if (cfg.delhiGate) {
    const g = onWall(ctx.toGame(cfg.delhiGate));
    if (g) fortGate(local(cb, g.x, g.z, g.ry), world.atlas, 0.75, H);
  }
  // inside the walls: lawns and palace roofs over the trees, nothing else
  markPoly(world, Array.from(P), 2);
}

function bastion(L, lx, lz, H) {
  L.geo('plain', new THREE.CylinderGeometry(6.2, 7, H + 2, 16), lx, (H + 2) / 2, lz, FORT_RED);
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    L.box('plain', lx + Math.cos(a) * 5.8, H + 2.8, lz + Math.sin(a) * 5.8, 1.3, 1.6, 1.3, FORT_RED);
  }
  chhatri(L, lx, H + 2, lz, 4.6, C('#c25a3c'), C('#efe6d8'));
}

/** A fort gate: central block with a great arch, octagonal towers, a gallery of white domes, the flag. */
function fortGate(L, atlas, s, H) {
  const red = FORT_RED;
  // the block straddles the wall, standing a little proud of it
  L.box('plain', 0, (H + 8) * s * 0.5, -4 * s, 30 * s, (H + 8) * s, 20 * s, red);
  const arch = new THREE.Shape();
  arch.moveTo(-4.5 * s, 0);
  arch.lineTo(4.5 * s, 0);
  arch.lineTo(4.5 * s, 9 * s);
  arch.absarc(0, 9 * s, 4.5 * s, 0, Math.PI, false);
  arch.closePath();
  L.geo('plain', prism(arch, 0.4), 0, 0, 6 * s + 0.1, DARK);
  L.box('plain', 0, 15 * s, 6 * s + 0.15, 14 * s, 0.6, 0.4, C('#efe6d8'));
  for (const sx of [-1, 1]) {
    L.geo('plain', new THREE.CylinderGeometry(5 * s, 5.6 * s, (H + 14) * s, 8), sx * 17 * s, (H + 14) * s * 0.5, 2 * s, red);
    chhatri(L, sx * 17 * s, (H + 14) * s, 2 * s, 8 * s, C('#c25a3c'), C('#efe6d8'));
  }
  // the gallery and its seven little white domes
  L.box('plain', 0, (H + 8) * s + 2.2 * s, 1 * s, 18 * s, 4.4 * s, 8 * s, C('#c25a3c'));
  for (let k = -3; k <= 3; k++) L.geo('plain', dome(1.3 * s), k * 2.5 * s, (H + 8) * s + 4.4 * s, 1 * s, C('#f2ece0'));
  // the tricolour over the gate
  const top = (H + 8) * s + 4.4 * s;
  L.box('plain', 0, top + 6, 1, 0.25, 12, 0.25, C('#d8d8d8'));
  L.flag(0, top + 11.85, 1, 5.4, 3.6);
}

/** Jama Masjid: a red sandstone courtyard on its plinth, three marble domes, two tall minarets. */
function jamaMasjid(ctx, cfg) {
  const { world, cb } = ctx;
  const [x0, z0] = ctx.toGame(cfg.at);
  const ry = Math.atan2(1, 0); // the courtyard opens east, the prayer hall is on the west
  const sz = 78;
  const spot = fitRect(world, x0, z0, sz, sz, ry, 30, 2);
  if (!spot) return;
  const L = local(cb, spot[0], spot[1], ry);
  L.box('plain', 0, 2.5, 0, sz, 5, sz, RED_STONE);
  for (const sx of [-1, 1]) L.box('plain', sx * (sz / 2 - 1), 8, 0, 2, 6, sz, FORT_RED);
  L.box('plain', 0, 8, sz / 2 - 1, sz, 6, 2, FORT_RED);
  // the east gateway
  L.box('plain', 0, 12, sz / 2 - 1, 16, 14, 8, FORT_RED);
  for (const sx of [-1, 0, 1]) L.geo('plain', dome(1.6), sx * 4, 19, sz / 2 - 1, MARBLE);
  // the prayer hall on the west, marble domes with the dark stripes of the real ones
  const hz = -sz / 2 + 10;
  L.box('plain', 0, 12, hz, 62, 14, 18, FORT_RED);
  L.box('plain', 0, 12, hz + 9.1, 50, 10, 0.3, C('#f0e8dc'));
  for (const [dx, r] of [[0, 8], [-17, 5.6], [17, 5.6]]) {
    L.geo('plain', new THREE.CylinderGeometry(r * 0.9, r * 0.9, 4, 20), dx, 21, hz, MARBLE);
    L.geo('plain', dome(r, null, true), dx, 23, hz, MARBLE);
    L.geo('plain', new THREE.TorusGeometry(r * 1.02, 0.18, 4, 24), dx, 23 + r * 0.25, hz, C('#2a2a30'), 0, null, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
    L.box('plain', dx, 23 + r * 1.55, hz, 0.4, r * 0.5, 0.4, GOLD);
  }
  for (const sx of [-1, 1]) {
    const mx = sx * 33;
    L.geo('plain', new THREE.CylinderGeometry(2.0, 2.6, 40, 12), mx, 25, hz + 4, FORT_RED);
    for (const y of [18, 30, 41]) L.geo('plain', new THREE.CylinderGeometry(3.2, 3.0, 0.8, 12), mx, y, hz + 4, MARBLE);
    chhatri(L, mx, 45, hz + 4, 4.4, MARBLE, MARBLE);
  }
  world.occ.markRect(spot[0], spot[1], sz + 4, sz + 4, ry, 3);
  world.landmarks.push({ name: 'Jama Masjid', x: spot[0], z: spot[1] });
}

// ---------------------------------------------------------------- CP and the station

/**
 * The real buildings along a track's avenues where the map has their
 * outlines (Dr Rajendra Prasad Road: Shastri Bhawan, Krishi Bhawan, the
 * National Archives, the three new Kartavya Bhavans; Hyderabad House):
 * each from its real outline (an axis-aligned box in real metres), at the
 * track's scale like its monuments, as tall as it really is, its front to
 * the road; where the scaled map brings it onto the footpath it is moved
 * back. cfg: [{ name, box: [x0, z0, x1, z1], h, style, front (m of lawn kept
 * open in front of it) }]
 */
function ministries(ctx, list) {
  const { world, track, cb } = ctx;
  const fr = {};
  for (const b of list) {
    const [ax, az] = ctx.toGame([b.box[0], b.box[1]]);
    const [bx, bz] = ctx.toGame([b.box[2], b.box[3]]);
    let x = (ax + bx) / 2;
    let z = (az + bz) / 2;
    const pr = track.project(x, z, -1, {});
    const side = pr.d < 0 ? -1 : 1;
    track.frameAt(pr.s, fr);
    // its size along the road and across it
    const W = Math.abs(bx - ax);
    const D = Math.abs(bz - az);
    const w = Math.abs(fr.tx) * W + Math.abs(fr.tz) * D;
    const d = Math.abs(fr.rx) * W + Math.abs(fr.rz) * D;
    // (off the footpath, and its wall or railing clear of it)
    const near = Math.abs(pr.d) - d / 2;
    const min = CROSS.walkEnd + 5;
    if (near < min) {
      x += fr.rx * side * (min - near);
      z += fr.rz * side * (min - near);
    }
    const ry = Math.atan2(-fr.rx * side, -fr.rz * side);
    if (!world.occ.rectFree(x, z, w, d, ry, 0)) continue;
    const L = local(cb, x, z, ry);
    MINISTRY_STYLES[b.style](L, w, d, b.h);
    world.occ.markRect(x, z, w + 2, d + 2, ry, 3);
    // (its lawn in front, kept open: no made-up block on it)
    if (b.front) world.occ.markRect(...L.W(0, d / 2 + b.front / 2), w, b.front, ry, 3);
    world.landmarks.push({ name: b.name, x, z });
  }
}

// how each of them looks (local frame: +z to the road, centred on the footprint)
const MINISTRY_STYLES = {
  // Kartavya Bhavan (2024-25): buff sandstone in a grid of slots over a red
  // sandstone base, a red band round the top, glass up the corners, behind
  // a red sandstone boundary wall
  ccs(L, w, d, h) {
    const RED = C('#5c3a3d');
    L.box('plain', 0, 2.5, 0, w, 5, d, RED, { faces: '+x-x+z-z' });
    L.box('concrete', 0, 5 + (h - 8) / 2, 0, w - 0.4, h - 8, d - 0.4, C('#c9bdb1'), { faces: '+x-x+z-z', tile: FACADE_TILE.sandstone });
    L.box('plain', 0, h - 1.5, 0, w + 0.3, 3, d + 0.3, RED, { faces: '+x-x+z-z+y' });
    for (const sx of [-1, 1]) L.box('glass', sx * (w / 2 - 5), 5 + (h - 8) / 2, d / 2 - 4, 10.4, h - 8, 8.4, C('#86bae3'), { faces: sx > 0 ? '+x+z' : '-x+z', tile: FACADE_TILE.glass });
    L.box('plain', 0, 1.35, d / 2 + 4, w + 8, 2.7, 0.5, C('#8c4a3c'), { faces: '+x-x+z-z' });
    L.box('plain', 0, 2.78, d / 2 + 4, w + 8.2, 0.16, 0.7, C('#a5604f'), { faces: '+x-x+z-z+y' });
  },
  // Shastri Bhawan, Krishi Bhawan (1950s): off-white, an oxide-red band at
  // every floor, a red ground storey, behind an iron railing on a red plinth
  shastri(L, w, d, h) {
    const RED = C('#6e3134');
    L.box('plain', 0, 1.6, 0, w, 3.2, d, C('#9a4a40'), { faces: '+x-x+z-z' });
    L.box('concrete', 0, 3.2 + (h - 3.2) / 2, 0, w - 0.3, h - 3.2, d - 0.3, C('#e4e2dc'), { faces: '+x-x+z-z', tile: FACADE_TILE.concrete });
    for (let y = 6.4; y < h - 0.5; y += 3.2) L.box('plain', 0, y, 0, w + 0.1, 0.45, d + 0.1, RED, { faces: '+x-x+z-z' });
    L.box('plain', 0, h + 0.4, 0, w + 0.4, 0.8, d + 0.4, C('#d8d5ce'), { faces: '+x-x+z-z+y' });
    L.box('plain', 0, 0.3, d / 2 + 4, w + 6, 0.6, 0.7, C('#8c4a3c'), { faces: '+x-x+z-z+y' });
    L.box('plain', 0, 2.5, d / 2 + 4, w + 6, 0.06, 0.06, IRON);
    L.box('plain', 0, 0.75, d / 2 + 4, w + 6, 0.06, 0.06, IRON);
    for (let o = -(w + 6) / 2; o <= (w + 6) / 2; o += 0.5) L.box('plain', o, 1.6, d / 2 + 4, 0.04, 2.0, 0.04, IRON, { faces: '+x-x+z-z' });
  },
  // the National Archives (1926), a Lutyens building: red sandstone below, buff above, a cornice
  archives(L, w, d, h) {
    L.box('plain', 0, 2, 0, w, 4, d, C('#9a4a40'), { faces: '+x-x+z-z' });
    L.box('concrete', 0, 4 + (h - 4) / 2, 0, w - 0.4, h - 4, d - 0.4, C('#e2cfae'), { faces: '+x-x+z-z', tile: FACADE_TILE.sandstone });
    L.box('plain', 0, h + 0.4, 0, w + 0.8, 0.8, d + 0.8, C('#cdb48c'), { faces: '+x-x+z-z+y' });
  },
  // Hyderabad House (1928): cream over a red base, its dome in the middle
  hyderabad(L, w, d, h) {
    L.box('plain', 0, 1.5, 0, w, 3, d, C('#9a4a40'), { faces: '+x-x+z-z' });
    L.box('concrete', 0, 3 + (h - 3) / 2, 0, w - 0.4, h - 3, d - 0.4, C('#efe6d2'), { faces: '+x-x+z-z', tile: FACADE_TILE.sandstone });
    L.box('plain', 0, h + 0.4, 0, w + 0.6, 0.8, d + 0.6, C('#d9c7a6'), { faces: '+x-x+z-z+y' });
    L.geo('plain', new THREE.CylinderGeometry(6, 6, 4, 20), 0, h + 2, 0, C('#efe6d2'));
    L.geo('plain', new THREE.SphereGeometry(6, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, h + 4, 0, C('#e6dcc6'));
  },
};
const IRON = C('#23282a');

/**
 * New Delhi station's Paharganj front as it stands since its rebuilding
 * began (photos 2022-2026, the July 2026 drive): a cream block of five
 * storeys, 58 m along the road, 30 m deep, 21 m up, shops along its foot
 * under a band of murals, three rows of windows, an orange tiled band at the
 * top with a blue glazed band set back on the roof, four yellow Y struts
 * across its face and the clock at its south end; to its north the entrance
 * porch, 44 m by up to 18.5 m, 7.5 m up on grey columns, a 2 m khaki fascia
 * and the station's name in white on a blue box above it, a two-storey block
 * behind; north of that the old building is gone: site hoardings and a
 * crane. Its local +z faces the road; +x is turned to point north.
 */
function paharganjFront(ctx, at) {
  const { world, track, cb } = ctx;
  const [x0, z0] = ctx.toGame(at);
  const ry0 = faceTrack(track, x0, z0);
  // (room for the porch out in front, short of the road: the track is at 0.56 here, the forecourt shrinks with it)
  const porchD = Math.max(10, Math.min(18.5, distToTrack(track, x0, z0) - 15 - CROSS.walkEnd - 6));
  const spot = fitRect(world, x0, z0, 104, 32, ry0, 30, 1);
  if (!spot) return;
  const ry = faceTrack(track, spot[0], spot[1]);
  const L = local(cb, spot[0], spot[1], ry);
  const N = Math.sin(ry) > 0 ? 1 : -1; // (local x pointing north)
  const CREAM = C('#d9c9a0');
  const ORANGE = C('#e8834a');
  const YELLOW = C('#f2c81c');
  const KHAKI = C('#ae8c5c');
  const bx = -N * 22; // the block, 58 m long
  const F = 15; // its front face (local z)
  // ---- the block: shops, the mural band, the floors above, the top bands
  L.box('shop', bx, 2.25, 0, 58, 4.5, 30, C('#efe6d4'), { faces: '+z', tile: FACADE_TILE.shop });
  L.box('plain', bx, 2.25, 0, 58, 4.5, 30, CREAM, { faces: '+x-x-z' });
  L.box('concrete', bx, 13.25, 0, 58, 10.5, 30, CREAM, { faces: '+x-x+z-z', tile: FACADE_TILE.concrete });
  L.box('plain', bx, 6.25, 0, 58, 3.5, 30, CREAM, { faces: '+x-x-z' });
  const murals = ['#d63c8c', '#4caf50', '#f2c81c', '#3fa7d6', '#e8834a', '#8e44ad', '#4caf50', '#d63c8c'].map(C);
  for (let k = 0; k < 8; k++) L.box('plain', bx - 29 + 3.6 + k * 7.1, 6.25, F + 0.06, 6.8, 3.3, 0.12, murals[k], { faces: '+z+y-y' });
  L.box('plain', bx, 19.75, 0, 58.6, 2.5, 30.6, ORANGE, { faces: '+x-x+z-z+y' });
  for (let k = 0; k <= 22; k++) L.box('plain', bx - 28 + k * (56 / 22), 21.3, F + 0.4, 0.5, 0.6, 0.5, C('#d9465e'));
  L.box('glass', bx, 22.3, -2, 56, 2.6, 24, C('#1f8fd0'), { faces: '+x-x+z-z', tile: [3, 2.6] });
  L.box('plain', bx, 23.7, -2, 56.4, 0.2, 24.4, C('#dfe3e6'), { faces: '+y' });
  // the four yellow Y struts across the floors, standing out of the face
  for (const o of [-16.5, -5.5, 5.5, 16.5]) {
    L.box('plain', bx + o, 10.5, F + 0.5, 0.8, 5, 0.5, YELLOW);
    for (const t of [-1, 1]) L.geo('plain', new THREE.BoxGeometry(0.8, 6.6, 0.5).rotateZ(-t * 0.5), bx + o + t * 1.55, 15.8, F + 0.5, YELLOW);
  }
  // the clock at the south end, 4 m across, 16 m up
  {
    const cx = bx - N * 23;
    L.geo('plain', new THREE.CylinderGeometry(2.15, 2.15, 0.3, 28).rotateX(Math.PI / 2), cx, 16, F + 0.2, C('#c9a227'));
    L.geo('plain', new THREE.CylinderGeometry(1.95, 1.95, 0.3, 28).rotateX(Math.PI / 2), cx, 16, F + 0.3, C('#fbfaf5'));
    L.geo('plain', new THREE.BoxGeometry(0.16, 1.6, 0.06).translate(0, 0.7, 0).rotateZ(-0.6), cx, 16, F + 0.48, C('#1d1d22'));
    L.geo('plain', new THREE.BoxGeometry(0.12, 1.1, 0.06).translate(0, 0.5, 0).rotateZ(2.2), cx, 16, F + 0.5, C('#1d1d22'));
  }
  // ---- the porch to the north, and the two-storey block behind it
  const px = N * 29.25;
  L.box('concrete', px, 4.5, 2, 44.5, 9, 26, C('#d9894a'), { faces: '+x-x+z-z', tile: FACADE_TILE.concrete });
  const pz = F - 2 + porchD / 2;
  L.box('plain', px, 8.5, pz, 44.5, 2, porchD, KHAKI, { faces: '+x-x+z-z+y' });
  L.box('plain', px, 7.48, pz, 44.3, 0.04, porchD - 0.2, C('#e4ddd0'), { faces: '-y' });
  for (const lz of [pz - porchD / 2 + 2.5, pz + porchD / 2 - 2]) {
    for (const lx of [-14, 0, 14]) L.geo('plain', new THREE.CylinderGeometry(0.45, 0.45, 7.5, 12), px + lx, 3.75, lz, C('#9aa0a6'));
  }
  // the station's name: white on a blue box, up on the porch
  L.box('plain', px, 11.25, pz + porchD / 2 - 2, 17.4, 3.5, 1.2, C('#1e5fae'));
  L.sign('signBoard', world.atlas.get('ndls_name_blue'), px, 11.25, pz + porchD / 2 - 1.38, 17);
  world.occ.markRect(...L.W(px, pz), 44.5, porchD, ry, 3);
  world.clear.markRect(...L.W(px, pz), 44.5, porchD, ry, 7.4, 9.6);
  // ---- north of it, where the old building came down: site hoardings and a crane
  const hx0 = N * 52;
  const [sx, sz] = L.W(N * 68, 0);
  if (world.occ.rectFree(sx, sz, 30, 28, ry, 0.5)) {
    const panels = ['#1e5fae', '#2e9a48', '#f4f4f2'].map(C);
    for (let k = 0; k < 10; k++) L.box('plain', hx0 + N * (1.5 + k * 3), 1.5, F - 1, 3, 3, 0.15, panels[k % 3]);
    const mx = N * 70;
    L.box('plain', mx, 22, -4, 1.8, 44, 1.8, C('#f2c21b'));
    L.box('plain', mx + N * 12, 44.6, -4, 40, 1.2, 1.4, C('#f2c21b'));
    L.box('plain', mx - N * 14, 44.4, -4, 2.6, 2.2, 2.4, C('#8f8f8f'));
    L.box('plain', mx, 42.8, -2.6, 1.8, 2.0, 1.4, C('#3b4048'));
    world.occ.markRect(sx, sz, 30, 28, ry, 3);
  }
  world.occ.markRect(...L.W(bx + N * 7, 0), 104, 32, ry, 3);
  world.landmarks.push({ name: 'New Delhi station', x: spot[0], z: spot[1] });
}

/**
 * New Delhi station's Ajmeri Gate front as it has been since its 2021
 * makeover (photos 2017-2024): a long terracotta-red building, 139 m by
 * 24 m and about 15 m high on a flight of steps, two tiers of white paired
 * Tuscan columns along its front (the ground tier about 4 m, a yellow
 * string course, the upper about 6 m, a yellow cornice and a red band over
 * them), painted panels of Delhi's monuments on yellow and green between the
 * upper columns, red end pavilions with arches, and the station's name in
 * dark letters along the roof. Where the map's spot has no room for all of
 * it, it is shortened (never scaled).
 */
function ajmeriFront(ctx, at) {
  const { world, track, cb } = ctx;
  const [x0, z0] = ctx.toGame(at);
  const ry0 = faceTrack(track, x0, z0);
  let len = 0;
  let spot = null;
  for (const l of [139, 110, 85, 62]) {
    spot = fitRect(world, x0, z0, l + 2, 27, ry0, 30, 1);
    if (spot) {
      len = l;
      break;
    }
  }
  if (!spot) return;
  const ry = faceTrack(track, spot[0], spot[1]);
  const L = local(cb, spot[0], spot[1], ry);
  const RED = C('#c8553f');
  const WHITE = C('#f6f1e6');
  const GOLD = C('#d2a854');
  const STEP = 0.9;
  const FR = 9.5; // the wall behind the columns (local z); the columns stand out at 11.2
  const half = len / 2;
  L.box('plain', 0, STEP / 2, 1, len + 2, STEP, 27, C('#b9b2a6'), { faces: '+x-x+z-z+y' });
  for (let k = 1; k <= 3; k++) L.box('plain', 0, STEP - k * 0.3 + 0.15, 13.5 + k * 0.4, len, 0.3, 0.4, C('#c9c2b6'), { faces: '+z+y' });
  L.box('concrete', 0, STEP + 7, -1.5, len - 16, 14, 22, RED, { faces: '+x-x+z-z', tile: FACADE_TILE.concrete });
  // the string course and the cornice run right along, over the colonnade
  L.box('plain', 0, STEP + 4.6, 0, len - 16, 1.2, 24.4, GOLD, { faces: '+x-x+z-z+y-y' });
  L.box('plain', 0, STEP + 11.4, 0, len - 16, 1.0, 24.6, C('#dfbd75'), { faces: '+x-x+z-z-y' });
  L.box('plain', 0, STEP + 12.6, 0, len - 16, 1.4, 24.2, RED, { faces: '+x-x+z-z+y' });
  // the paired columns, both tiers, every 4.7 m; the monuments' panels between the upper pairs
  const n = Math.floor((len - 18) / 4.7);
  const x1 = -((n - 1) * 4.7) / 2;
  const shaft = (h) => new THREE.CylinderGeometry(0.3, 0.36, h, 10);
  for (let k = 0; k < n; k++) {
    const cx = x1 + k * 4.7;
    for (const o of [-0.55, 0.55]) {
      L.geo('plain', shaft(3.6), cx + o, STEP + 2.0, 11.2, WHITE);
      L.box('plain', cx + o, STEP + 0.15, 11.2, 0.8, 0.3, 0.8, WHITE);
      L.geo('plain', shaft(5.4), cx + o, STEP + 5.2 + 2.7, 11.2, WHITE);
      L.box('plain', cx + o, STEP + 10.75, 11.2, 0.8, 0.3, 0.8, WHITE);
    }
    if (k < n - 1) {
      const mx = cx + 2.35;
      L.box('plain', mx, STEP + 6.9, FR + 0.06, 3.2, 1.8, 0.1, C('#86a53e'), { faces: '+z' });
      L.box('plain', mx, STEP + 9.1, FR + 0.06, 3.2, 2.6, 0.1, C('#dbc25e'), { faces: '+z' });
      // (a monument in silhouette: a dome on its drum, or a tower)
      if (k % 2) {
        L.box('plain', mx, STEP + 8.6, FR + 0.13, 1.4, 1.0, 0.05, C('#b5523b'), { faces: '+z' });
        L.box('plain', mx, STEP + 9.5, FR + 0.13, 0.8, 0.8, 0.05, C('#b5523b'), { faces: '+z' });
      } else L.box('plain', mx, STEP + 9.0, FR + 0.13, 0.5, 2.0, 0.05, C('#4f6f8f'), { faces: '+z' });
    }
  }
  // the end pavilions, red, an arch in each
  for (const e of [-1, 1]) {
    const ex = e * (half - 4);
    L.box('plain', ex, STEP + 8, 0.5, 8, 16, 25, RED, { faces: '+x-x+z-z+y' });
    L.box('plain', ex, STEP + 2.6, 13.02, 3.4, 5.2, 0.04, C('#3a2a24'), { faces: '+z' });
    L.geo('plain', new THREE.CylinderGeometry(1.7, 1.7, 0.04, 16, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), ex, STEP + 5.2, 13.02, C('#3a2a24'));
    L.box('plain', ex, STEP + 16.2, 0.5, 8.6, 0.5, 25.6, C('#dfbd75'), { faces: '+x-x+z-z+y' });
  }
  // the name along the roof, in letters with nothing behind them
  const name = world.atlas.get('ndls_letters');
  L.sign('signCut', name, 0, STEP + 14.6, FR + 1.2, Math.min(30, len * 0.3));
  L.sign('signCut', name, 0, STEP + 14.6, FR + 1.18, Math.min(30, len * 0.3), Math.PI);
  world.occ.markRect(spot[0], spot[1], len + 4, 29, ry, 3);
  world.landmarks.push({ name: 'New Delhi station, Ajmeri Gate', x: spot[0], z: spot[1] });
}

/** New Delhi railway station: its two fronts (above), the platforms' sheds and a few trains. */
function newDelhiStation(ctx, cfg) {
  const { world, track, cb, rnd } = ctx;
  if (cfg.paharganj) paharganjFront(ctx, cfg.paharganj);
  if (cfg.ajmeri) ajmeriFront(ctx, cfg.ajmeri);
  // platform sheds over the tracks (clear of the flyover) and a few trains
  const geo = track.geo;
  if (!geo) return;
  const lines = geo.rail.filter((r) => r.line === 'rail' && !r.tunnel);
  const [sx0, sz0] = ctx.toGame(cfg.paharganj || cfg.ajmeri);
  const near = lines.filter((r) => {
    for (let k = 0; k < r.pts.length; k += 2) if (Math.hypot(r.pts[k] - sx0, r.pts[k + 1] - sz0) < 160) return true;
    return false;
  });
  let trains = 0;
  for (const r of near) {
    const P = r.pts;
    for (let k = 0; k + 3 < P.length; k += 2) {
      const ax = P[k];
      const az = P[k + 1];
      const bx = P[k + 2];
      const bz = P[k + 3];
      const len = Math.hypot(bx - ax, bz - az);
      const ry = Math.atan2(bx - ax, bz - az);
      for (let t = 6; t < len - 6; t += 12) {
        const x = ax + ((bx - ax) * t) / len;
        const z = az + ((bz - az) * t) / len;
        if (Math.hypot(x - sx0, z - sz0) > 150) continue;
        // a shed every other track, offset to stand between the lines
        if (rnd() < 0.5) continue;
        const ox = x + Math.cos(ry) * 4.6;
        const oz = z - Math.sin(ry) * 4.6;
        if (world.clear.blocked(ox, oz, 0, 7, 3)) continue;
        cb.get(ox, oz, 'plain').box(ox, 6.1, oz, 7, 0.3, 12.2, ry, C('#2f6fc0')); // (blue sheeting, as the platforms' are)
        cb.get(ox, oz, 'plain').box(ox, 3, oz, 0.3, 6, 0.3, ry, C('#9aa0aa'));
        cb.get(ox, oz, 'plain').box(ox, 0.45, oz, 5, 0.9, 12.2, ry, C('#c9c2b4'));
        world.clear.markRect(ox, oz, 7, 12.2, ry, 5.8, 6.4);
      }
      // a train standing at the platform on some lines
      if (trains < 6 && len > 60 && rnd() < 0.35) {
        trains++;
        const livery = rnd() < 0.5 ? [C('#2b4f9e'), C('#e8e2d0')] : [C('#a8322a'), C('#f0e0c0')];
        for (let t = 4; t + 22 < len; t += 23) {
          const x = ax + ((bx - ax) * (t + 11)) / len;
          const z = az + ((bz - az) * (t + 11)) / len;
          if (world.clear.blocked(x, z, 0, 4.2, 1.6)) continue;
          cb.get(x, z, 'plain').box(x, 2.3, z, 3.1, 3.6, 22, ry, livery[0]);
          cb.get(x, z, 'plain').box(x, 2.6, z, 3.14, 0.5, 22, ry, livery[1], { faces: '+x-x' });
          cb.get(x, z, 'plain').box(x, 4.2, z, 2.8, 0.3, 21.6, ry, C('#9a9aa2'));
        }
      }
    }
  }
}

/** Palika Bazar: the underground market's gate on the park, the blue board above the stairs. */
function palikaBazar(ctx, cfg) {
  const { world, track, cb } = ctx;
  const [x0, z0] = ctx.toGame(cfg.at);
  const ry = faceTrack(track, x0, z0);
  const spot = fitRect(world, x0, z0, 14, 10, ry, 30, 0.5);
  if (!spot) return;
  const L = local(cb, spot[0], spot[1], ry);
  // the grassy roof of the market behind
  L.geo('grass', new THREE.SphereGeometry(16, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, -0.2, -14, new THREE.Color(1, 1, 1), 0, new THREE.Vector3(1.3, 0.16, 0.9));
  // the gate: a paved ramp down between walls, the signboard above
  L.box('plain', 0, 0.06, 1, 10, 0.12, 8, C('#cfc6b6'));
  L.box('plain', 0, 0.2, -1.5, 6, 0.4, 4, DARK);
  for (const sx of [-1, 1]) {
    L.box('plain', sx * 4.2, 0.9, 0, 0.6, 1.8, 8, C('#e2dccf'));
    L.box('plain', sx * 3.9, 3.2, -2.5, 0.4, 6.4, 0.4, C('#e2dccf'));
    L.box('plain', sx * 6.5, 1.1, 2, 0.06, 2.2, 6, C('#1f2a2a'), { faces: '+x-x' }); // railings
  }
  L.box('plain', 0, 6.8, -2.5, 9.6, 2.6, 0.5, C('#1d3f9c'));
  L.sign('signBoard', world.atlas.get('palika_board'), 0, 6.8, -2.22, 9.2);
  L.sign('signBoard', world.atlas.get('palika_board'), 0, 6.8, -2.78, 9.2, Math.PI);
  world.occ.markRect(spot[0], spot[1], 16, 12, ry, 3);
  world.landmarks.push({ name: 'Palika Bazar', x: spot[0], z: spot[1] });
}

/** The giant tricolour over Central Park. */
function giantFlag(ctx, cfg) {
  const { world, cb } = ctx;
  const [x, z] = ctx.toGame(cfg.at);
  const L = local(cb, x, z, 0);
  // (cfg.pole: the mast's height; Central Park's is 207 ft, its flag 90 x 60 ft)
  const H = cfg.pole ?? 46;
  const fw = cfg.w ?? 15;
  const fh = cfg.h ?? 10;
  const base = cfg.pole ? 1.6 : 1.2;
  if (cfg.pole) {
    // a round plinth with steps up to it
    for (let i = 0; i < 3; i++) L.geo('plain', new THREE.CylinderGeometry(7 - i * 1.6, 7 - i * 1.6, 0.4, 28), 0, 0.2 + i * 0.4, 0, C('#d9cbb2').offsetHSL(0, 0, -0.03 * i));
  } else L.box('plain', 0, 0.6, 0, 6, 1.2, 6, C('#d9cbb2'));
  L.geo('plain', new THREE.CylinderGeometry(H * 0.006, H * 0.012, H, 12), 0, base + H / 2, 0, C('#cfd2d6'));
  L.geo('plain', new THREE.SphereGeometry(H * 0.013, 10, 8), 0, base + H + 0.2, 0, GOLD);
  // the flag flies out from the top of the pole, readable both ways
  L.flag(0, base + H - 0.3, 0, fw, fh);
  world.occ.markRect(x, z, 14, 14, 0, 3);
  world.clear.markRect(x, z, 2, 2, 0, 0, base + H + 1);
  world.landmarks.push({ name: 'Central Park flag', x, z });
}

/** Towers that stand out on the CP skyline: Jeevan Bharati's red glass, a round banded tower. */
function landmarkTower(ctx, cfg) {
  const { world, track, cb } = ctx;
  const [x0, z0] = ctx.toGame(cfg.at);
  const ry = faceTrack(track, x0, z0);
  if (cfg.kind === 'jeevan') {
    const spot = fitRect(world, x0, z0, 44, 26, ry, 40, 1);
    if (!spot) return;
    const L = local(cb, spot[0], spot[1], ry);
    L.box('glass', 0, 26, 0, 42, 52, 22, C('#a8473c'), { faces: '+x-x+z-z', tile: FACADE_TILE.glass });
    for (let y = 4; y < 52; y += 7.2) L.box('plain', 0, y, 0, 42.4, 0.5, 22.4, C('#f2ede4'), { faces: '+x-x+z-z' });
    L.box('plain', 0, 52.5, 0, 43, 1, 23, C('#ece6dc'));
    world.occ.markRect(spot[0], spot[1], 46, 28, ry, 3);
  } else {
    const spot = fitRect(world, x0, z0, 36, 36, ry, 50, 1);
    if (!spot) return;
    const L = local(cb, spot[0], spot[1], ry);
    const r = 16;
    const h = 54;
    L.geo('glass', new THREE.CylinderGeometry(r, r, h, 36, 1, true), 0, h / 2, 0, C('#8fb8d8'));
    for (let y = 3; y < h; y += 3.6) L.geo('plain', new THREE.CylinderGeometry(r + 0.25, r + 0.25, 1.3, 36, 1, true), 0, y, 0, C('#f4f2ee'));
    L.geo('plain', new THREE.CylinderGeometry(r + 0.4, r + 0.4, 1.6, 36), 0, h + 0.8, 0, C('#f4f2ee'));
    world.occ.markRect(spot[0], spot[1], 36, 36, ry, 3);
  }
}

// ---------------------------------------------------------------- railways and metro

/**
 * Indian Railways lines from the map: ballast and rails on the ground (the
 * station flyover passes over them), or on a viaduct where the layout says
 * the line is raised (Old Delhi). Never across the race road at ground level.
 */
function railways(ctx, group) {
  const { world, track, cb } = ctx;
  const geo = track.geo;
  if (!geo) return;
  world.trackGrid ||= new TrackGrid(track);
  const grid = world.trackGrid;
  const bb = track.layout.cityBounds;
  const raised = track.layout.delhi.railBridge ? 7.2 : 0;
  const reach = 120;
  const inCity = (x, z) => x > bb.minX - reach && x < bb.maxX + reach && z > bb.minZ - reach && z < bb.maxZ + reach;
  const ballast = C('#8d8073');
  const steel = C('#4a4a52');
  for (const r of geo.rail) {
    if (r.line !== 'rail' || r.tunnel) continue;
    const P = r.pts;
    let lastPier = -1e9;
    let along = 0;
    for (let k = 0; k + 3 < P.length; k += 2) {
      const ax = P[k];
      const az = P[k + 1];
      const bx = P[k + 2];
      const bz = P[k + 3];
      const len = Math.hypot(bx - ax, bz - az);
      const ry = Math.atan2(bx - ax, bz - az);
      for (let t = 0; t < len; t += 6) {
        const seg = Math.min(6, len - t);
        const x = ax + ((bx - ax) * (t + seg / 2)) / len;
        const z = az + ((bz - az) * (t + seg / 2)) / len;
        along += seg;
        if (!inCity(x, z)) continue;
        if (!raised) {
          if (grid.onRoad(x, z, 2) || world.occ.get(x, z) >= 3) continue;
          cb.get(x, z, 'plain').box(x, 0.12, z, 3.4, 0.24, seg + 0.05, ry, ballast, { faces: '+y+x-x' });
          for (const o of [-0.75, 0.75]) {
            const rx = x + Math.cos(ry) * o;
            const rz = z - Math.sin(ry) * o;
            cb.get(rx, rz, 'plain').box(rx, 0.32, rz, 0.12, 0.16, seg + 0.05, ry, steel, { faces: '+y+x-x' });
          }
          world.occ.markRect(x, z, 4, seg, ry, 2);
        } else {
          // a viaduct: deck, girders, rails, a pier every 24 m clear of the road
          cb.get(x, z, 'plain').box(x, raised, z, 5, 1.2, seg + 0.05, ry, C('#a49a8e'));
          for (const o of [-2.3, 2.3]) {
            const gx = x + Math.cos(ry) * o;
            const gz = z - Math.sin(ry) * o;
            cb.get(gx, gz, 'plain').box(gx, raised + 1.3, gz, 0.3, 1.4, seg + 0.05, ry, C('#5a6470'));
          }
          for (const o of [-0.75, 0.75]) {
            const rx = x + Math.cos(ry) * o;
            const rz = z - Math.sin(ry) * o;
            cb.get(rx, rz, 'plain').box(rx, raised + 0.7, rz, 0.12, 0.16, seg + 0.05, ry, steel, { faces: '+y+x-x' });
          }
          world.clear.markRect(x, z, 6, seg + 0.5, ry, raised - 0.8, raised + 2.2);
          if (along - lastPier > 24 && !grid.onRoad(x, z, 3) && world.occ.get(x, z) < 3) {
            lastPier = along;
            cb.get(x, z, 'plain').box(x, (raised - 0.6) / 2, z, 4.4, raised - 0.6, 1.6, ry, C('#b9afa2'));
            world.occ.markRect(x, z, 5, 2.4, ry, 3);
          }
        }
      }
    }
  }
}

/**
 * Delhi Metro entrances (the lines run underground here): a glass kiosk
 * under a curved roof and the station's board on a pylon, put by the race
 * road when the station is near it, else by the station itself.
 */
function metroEntrances(ctx) {
  const { world, track, cb } = ctx;
  const geo = track.geo;
  if (!geo) return;
  const bb = track.layout.cityBounds;
  const seen = new Set();
  // no gate on a shortcut's lane (or its lawns and railings): those are laid after the city's set pieces
  const onLane = (x, z) => (track.shortcuts || []).some((sc) => {
    const r = sc.halfWidth + 4.5 + Math.hypot(KIOSK.W, KIOSK.D) / 2;
    for (let k = 0; k < sc.N; k += 2) if ((sc.x[k] - x) ** 2 + (sc.z[k] - z) ** 2 < r * r) return true;
    return false;
  });
  for (const st of geo.stations) {
    if (seen.has(st.name) || !DELHI_STATIONS[st.name] || st.line === 'rail') continue;
    seen.add(st.name);
    if (st.x < bb.minX || st.x > bb.maxX || st.z < bb.minZ || st.z > bb.maxZ) continue;
    const item = world.atlas.get(stationKey(st.name));
    const i = track._globalNearest(st.x, st.z);
    const dist = Math.hypot(track.x[i] - st.x, track.z[i] - st.z);
    // a station near the race road gets one gate on its pavement (one name to a
    // track), on the side it's really on where that side's pavement is by the road
    const gates = dist > 260 ? 0 : 1;
    let placed = 0;
    const offsets = [0, 70, -70, 140, -140, 35, -35, 105, -105];
    const nf = track.frameAt(i * track.ds, {});
    const realSide = (st.x - nf.x) * nf.rx + (st.z - nf.z) * nf.rz > 0 && !track.divided[i] ? 1 : -1;
    for (let g = 0; placed < gates && g < offsets.length; g++) {
      const side = g % 2 ? -realSide : realSide;
      for (const nudge of [0, 14, -14, 28, -28]) {
        const s = i * track.ds + offsets[g] + nudge;
        const k = track.indexAt(s);
        if (track.y[k] > 0.3 || track.y[k] < -0.3) continue;
        const f = track.frameAt(s, {});
        const base = side > 0 && track.divided[k] ? CROSS.farWalkEnd : CROSS.walkEnd;
        // (just clear of the band the race road reserves past its footpath)
        const d = side * (base + (KIOSK.D / 2) * GATE_SIZE + 4.8);
        const x = f.x + f.rx * d;
        const z = f.z + f.rz * d;
        // (turned towards a driver coming up to it, so its name reads from the road)
        const nx = -side * f.rx * GATE_TURN[0] - f.tx * GATE_TURN[1];
        const nz = -side * f.rz * GATE_TURN[0] - f.tz * GATE_TURN[1];
        const r = Math.atan2(nx, nz);
        const gw = KIOSK.W * GATE_SIZE;
        const gd = KIOSK.D * GATE_SIZE;
        if (!world.occ.rectFree(x, z, gw + 2, gd + 0.4, r, 0.3) || onLane(x, z)) continue;
        metroKiosk(local(cb, x, z, r, GATE_SIZE), item, world.atlas.get('metro_m'), KIOSK.D / 2 + 2.8);
        world.occ.markRect(x, z, gw + 3, gd + 3, r, 3);
        world.clear.markRect(x, z, gw + 3, gd + 3, r, 0, KIOSK.H * GATE_SIZE + 7);
        // (no tree or building on this side of the road for the stretch a driver reads it from)
        for (let back = 6; back <= 66; back += 6) {
          const fb = track.frameAt(s - back, {});
          for (const dd of [base - 2, base + 4, base + 10]) world.solids?.pole(fb.x + fb.rx * side * dd, fb.z + fb.rz * side * dd, 5);
          world.occ.markRect(fb.x + fb.rx * side * (base + 6), fb.z + fb.rz * side * (base + 6), 13, 7, fb.heading, 2);
        }
        world.landmarks.push({ name: st.name + ' gate', x, z });
        world.stationNames.push({ key: stationKey(st.name), x, z, gate: true });
        placed++;
        break;
      }
    }
    if (!placed) {
      // off the race road: one gate by the station itself
      const ry = faceTrack(track, st.x, st.z);
      const spot = fitRect(world, st.x, st.z, KIOSK.W + 2, KIOSK.D + 2.5, ry, 30, 0.3);
      if (!spot || onLane(spot[0], spot[1])) continue;
      metroKiosk(local(cb, spot[0], spot[1], ry), item, world.atlas.get('metro_m'));
      world.occ.markRect(spot[0], spot[1], KIOSK.W + 3, KIOSK.D + 3, ry, 3);
      world.clear.markRect(spot[0], spot[1], KIOSK.W + 3, KIOSK.D + 3, ry, 0, KIOSK.H + 7);
    }
    world.landmarks.push({ name: st.name + ' metro', x: st.x, z: st.z });
  }
}

/**
 * A Delhi Metro entrance (the lines run underground here): a covered
 * stairwell. Glazed sides and a solid back under a flat roof with a low
 * vault on top, the red fascia with the station's name over the way in,
 * granite balustrades and steel handrails either side of the stairs going
 * down into the dark, a paved forecourt out to the footpath, and the tall
 * pylon with the lit roundel. Its front (+z) faces the road.
 */
/** A low barrel vault: a half-ellipse w wide and `rise` high, run len along z, ends closed. */
function vaultGeometry(w, rise, len, n = 14) {
  const pos = [];
  const idx = [];
  const ring = (z) => {
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const a = (Math.PI * i) / n;
      pos.push((w / 2) * Math.cos(a), rise * Math.sin(a), z);
    }
    return base;
  };
  const a0 = ring(len / 2);
  const a1 = ring(-len / 2);
  for (let i = 0; i < n; i++) idx.push(a0 + i, a1 + i, a0 + i + 1, a1 + i, a1 + i + 1, a0 + i + 1); // (facing out)
  // the two gable ends: fans from each end's mid-floor point
  for (const [r, z, flip] of [[a0, len / 2, false], [a1, -len / 2, true]]) {
    const c = pos.length / 3;
    pos.push(0, 0, z);
    for (let i = 0; i < n; i++) idx.push(...(flip ? [c, r + i + 1, r + i] : [c, r + i, r + i + 1]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

const KIOSK = { W: 10.5, D: 12, H: 5 }; // m: a real station entrance, an auto (2.8 x 1.8) dwarfed in front of it
const GATE_TURN = [Math.cos(0.75), Math.sin(0.75)]; // how far round from the road it faces, towards the traffic coming up
const GATE_SIZE = 1.4; // the one by the race road: big enough to read as a station from a racing auto

function metroKiosk(L, item, roundel, toPath = KIOSK.D / 2 + 1.4) {
  const { W, D, H } = KIOSK;
  const STAIR = 5.2; // the stairwell's width
  const apron = toPath - D / 2 + 0.4; // (the forecourt runs out over the footpath's edge)
  const GRANITE = C('#b9b4ab');
  const STEEL = C('#9aa3ad');
  const CREAM = C('#e9e4da');
  // the forecourt, out to the footpath, and the plinth
  L.box('paver', 0, 0.11, D / 2 + apron / 2, W + 3.4, 0.22, apron, C('#ffffff'), { faces: '+y+z+x-x' });
  L.box('plain', 0, 0.1, 0, W + 0.4, 0.2, D + 0.4, GRANITE);
  // the stairs: treads and risers getting darker as they go down
  const steps = 18;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const z = D / 2 - 0.7 - i * 0.48;
    const g = 0.62 * Math.pow(1 - t, 1.6) + 0.02;
    L.box('plain', 0, 0.215, z, STAIR, 0.02, 0.26, new THREE.Color(g, g, g * 1.02), { faces: '+y' });
    L.box('plain', 0, 0.215, z - 0.24, STAIR, 0.02, 0.22, new THREE.Color(g * 0.55, g * 0.55, g * 0.58), { faces: '+y' });
  }
  L.box('plain', 0, 1.9, D / 2 - 0.7 - steps * 0.48, STAIR, 3.4, 0.1, DARK, { faces: '+z' }); // the bottom, in shadow
  // balustrades either side of the stairwell: granite, glass, a steel rail
  const bx = STAIR / 2 + 0.15;
  for (const sx of [-1, 1]) {
    L.box('plain', sx * bx, 0.75, -0.1, 0.34, 1.1, D - 0.6, GRANITE);
    L.box('glass', sx * bx, 1.85, -0.1, 0.06, 1.1, D - 0.6, C('#bfe0ee'), { faces: '+x-x', tile: [3, 1] });
    L.box('plain', sx * (bx - 0.13), 1.2, -0.1, 0.06, 0.06, D - 0.6, STEEL);
    for (let z = -D / 2 + 0.5; z <= D / 2 - 0.6; z += 1.6) L.box('plain', sx * bx, 1.85, z, 0.08, 1.1, 0.08, STEEL);
  }
  // glazed sides and a solid back wall
  for (const sx of [-1, 1]) {
    L.box('glass', sx * (W / 2 - 0.08), H / 2 + 0.2, -0.4, 0.1, H - 0.2, D - 1.2, C('#a8d0e6'), { faces: '+x-x', tile: [4, 2] });
    for (let z = -D / 2 + 0.2; z <= D / 2 - 0.9; z += 1.8) L.box('plain', sx * (W / 2 - 0.08), H / 2 + 0.2, z, 0.18, H - 0.2, 0.18, STEEL);
  }
  L.box('plain', 0, H / 2 + 0.2, -D / 2 + 0.1, W, H - 0.2, 0.2, CREAM);
  // the roof: a slab with a low vault on top, lights underneath
  L.box('plain', 0, H + 0.2, 0, W + 0.9, 0.34, D + 0.7, C('#f1f3f4'));
  L.geo('plain', vaultGeometry(W + 0.4, 1.35, D + 0.5), 0, H + 0.36, 0, C('#e8eef2'));
  for (const sx of [-1, 1]) L.box('emissive', sx * 1.9, H + 0.02, 0, 0.42, 0.05, D - 1.2, C('#ffffff').multiplyScalar(0.95));
  // the red fascia and the station's name over the way in (and at the back)
  L.box('plain', 0, H - 0.3, D / 2 + 0.3, W + 0.9, 0.85, 0.14, C('#d7262f'), { faces: '+z-z+y-y' });
  L.sign('signBoard', item, 0, H + 1.15, D / 2 + 0.42, W - 0.6);
  L.sign('signBoard', item, 0, H + 1.15, -D / 2 - 0.42, W - 0.6, Math.PI);
  L.sign('signBoard', roundel, -W / 2 + 0.75, H - 0.3, D / 2 + 0.4, 0.74, 0, false);
  // bollards along the forecourt's edge
  for (const b of [-5, -2.8, 2.8, 5]) L.box('plain', b, 0.45, D / 2 + apron - 0.8, 0.18, 0.7, 0.18, C('#3b4048'));
  // the tall pylon with the lit roundel, seen from far down the road
  L.box('plain', W / 2 + 1.1, 4.8, D / 2 - 0.6, 0.7, 9.6, 0.7, C('#3b4048'));
  L.box('emissive', W / 2 + 1.1, 10.4, D / 2 - 0.6, 2.6, 2.6, 0.34, C('#ffffff').multiplyScalar(0.9));
  L.sign('signBoard', roundel, W / 2 + 1.1, 10.4, D / 2 - 0.41, 2.45, 0, false);
  L.sign('signBoard', roundel, W / 2 + 1.1, 10.4, D / 2 - 0.79, 2.45, Math.PI, false);
}


// ------------------------------------------------- Connaught Place at 1:1 (cpc)

/**
 * What lines the real CP lap (layout.delhi.cpStreet) beyond its blocks, at
 * the map's own spots: the edge of Central Park along the Inner Circle (a
 * hedge, then the green iron railing round the park), Palika Bazar's park
 * along the Outer Circle (its sloping white plinth over the market's
 * vents, the steel Charkha), the petrol pumps the map has by the lap, and
 * the metro's street entrances where the map has them.
 */
export function buildCPStreet(world) {
  const { track } = world;
  const cfg = track.layout.delhi?.cpStreet;
  if (!cfg) return null;
  const cb = new ChunkedBuilder(400); // (few, big chunks: see cpReal.js)
  const ctx = { world, track, cb, rnd: mulberry32(1931), G: geoFrame(track.layout.geo) };
  for (const e of cfg.plinths || []) palikaPlinth(ctx, e);
  if (cfg.charkha) charkha(ctx, cfg.charkha);
  for (const site of world.cpPumps || []) petrolPump(ctx, site);
  // (Rajiv Chowk's gates are built with the Inner Circle's apron: cpReal.js)
  // wherever a park on the map meets the road: its hedge and railing (not along Palika's plinth)
  parkFrontage(ctx, (cfg.plinths || []).map((e) => span(track, e.from, e.to)));
  // (and nothing gets built in a park: the city rows that follow keep out)
  keepParksOpen(ctx);
  if (track.geo?.barriers) realBarriers(ctx);
  const group = new THREE.Group();
  group.name = 'cpStreet';
  cb.build(group, { plain: world.mats.plain, glass: world.mats.glass, paver: world.mats.paver, grass: world.mats.grass, emissive: world.mats.emissiveVC, signBoard: world.signMats.board }, new Set(['plain']));
  return group;
}

const RAIL_GREEN = C('#2f6b3a');
const HEDGE = C('#4f8a3c');

/**
 * The park side of the road from..to ([cp, m]) on `side`, as the drive
 * shows CP's (9:00-15:20, 0:38-0:53): behind the footpath a red sandstone
 * plinth 0.35 m high, and on it the railing, with an opening every so
 * often. Round Central Park (the Inner Circle) the railing is bright green,
 * 1.7 m, with a row of hoops along its top; along Palika's park before
 * Sansad Marg it is a plain dark bar railing, 1.9 m, big trees behind it.
 */
function parkEdge(ctx, { s0, len, side, gateEvery = 90 }) {
  const { world, track, cb, rnd } = ctx;
  const fr = {};
  const plinthD = CROSS.walkEnd + 0.35;
  let nextGate = gateEvery * 0.5;
  let nextTree = 3 + rnd() * 5;
  for (let k = 0; k < len; k += 2) {
    const s = s0 + k;
    track.frameAt(s, fr);
    const i = track.indexAt(s);
    if (track.mouth?.[i] & (side < 0 ? 1 : 2)) continue; // (a street opening)
    // (Palika's park is on the Outer Circle; every other park edge on the lap is Central Park's)
    const inner = track.zones[track.zoneIndex[i]]?.kind !== 'cpcOuter';
    const ry = Math.atan2(fr.tx, fr.tz);
    const at = (d) => [fr.x + fr.rx * side * d, fr.z + fr.rz * side * d];
    const gate = k >= nextGate && k < nextGate + 4;
    if (k >= nextGate + 4) nextGate += gateEvery;
    const [px, pz] = at(plinthD);
    if (world.occ.get(px, pz) >= 3) continue;
    const B = cb.get(px, pz, 'plain');
    // the plinth, red sandstone, its top a shade lighter
    B.box(px, 0.17, pz, 0.7, 0.34, 2.04, ry, PLINTH_RED, { faces: '+x-x+y' });
    B.box(px, 0.35, pz, 0.74, 0.03, 2.04, ry, PLINTH_TOP, { faces: '+x-x+y' });
    // (Palika's park: a row of big peepal and neem just behind the railing;
    // Central Park's trees are planted with the park, cpReal.js)
    if (!inner && k >= nextTree) {
      const [tx, tz] = at(CROSS.walkEnd + 4 + rnd() * 3);
      // (clear of every stretch of the road, not just this one: a corner brings another close)
      const n = world.trackGrid?.nearest(tx, tz, {});
      if (world.occ.get(tx, tz) < 3 && (!n || n.dist > CROSS.walkEnd + 3)) world.treeRequests.push({ x: tx, z: tz, type: rnd() < 0.5 ? 'peepal' : 'round', lawn: true });
      nextTree = k + 8 + rnd() * 5;
    }
    if (gate) continue;
    const y0 = 0.36;
    const H = inner ? 1.7 : 1.9;
    const col = inner ? RAIL_BRIGHT : IRON_DARK;
    // a post, the top and bottom rails, the bars between
    B.box(px, y0 + H / 2, pz, 0.08, H, 0.08, ry, col);
    B.box(px, y0 + H - 0.06, pz, 0.05, 0.05, 2.0, ry, col, { faces: '+x-x+y-y' });
    B.box(px, y0 + 0.12, pz, 0.05, 0.05, 2.0, ry, col, { faces: '+x-x+y' });
    const nb = inner ? 7 : 12;
    for (let b = 1; b < nb; b++) {
      const o = -1 + (2 * b) / nb;
      B.box(px + fr.tx * o, y0 + H / 2, pz + fr.tz * o, 0.025, H - 0.14, 0.025, ry, col, { faces: '+x-x+z-z' });
    }
    // Central Park's hoops along the top rail (not on a phone: hundreds of them)
    if (inner && !world.lite) {
      const q = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, ry + Math.PI / 2);
      for (const o of [-0.67, 0, 0.67]) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(px + fr.tx * o, y0 + H - 0.04, pz + fr.tz * o), q, UNIT);
        B.addGeometry(HOOP, m, col);
      }
    }
    world.solids?.pole(px, pz, 1.5);
  }
}
const RAIL_BRIGHT = C('#2e9a45');
const IRON_DARK = C('#23282a');
const PLINTH_RED = C('#9a5d4b');
const PLINTH_TOP = C('#b07a66');
// (a hoop: half a ring standing on the rail, in the railing's plane)
const HOOP = new THREE.TorusGeometry(0.2, 0.014, 3, 8, Math.PI);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const UNIT = new THREE.Vector3(1, 1, 1);

/**
 * Where a park on the map (geo.green) comes up to the race road: the hedge
 * and green railing along it, from the map's park edge, not a guess. Leaves
 * out the stretches given (Palika's plinth) and anything shorter than a
 * plot's frontage.
 */
function parkFrontage(ctx, skip) {
  const { track } = ctx;
  const parks = (track.geo?.green || []).filter((g) => g.kind === 'park');
  if (!parks.length) return;
  const fr = {};
  const inPark = (x, z) => parks.some((g) => inPoly(g.pts, x, z));
  const skipped = (s) => skip.some(({ s0, len }) => track.inRange(s, s0 - 6, s0 + len + 6));
  for (const side of [-1, 1]) {
    let run = null;
    const flush = () => {
      if (run && run.len >= 16) parkEdge(ctx, { s0: run.s0, len: run.len, side });
      run = null;
    };
    for (let s = 0; s < track.length; s += 2) {
      track.frameAt(s, fr);
      const d = side * (CROSS.walkEnd + 3);
      const park = !skipped(s) && inPark(fr.x + fr.rx * d, fr.z + fr.rz * d);
      if (park) {
        if (!run) run = { s0: s, len: 0 };
        run.len = s - run.s0;
      } else flush();
    }
    flush();
  }
}

/** Mark the map's parks as taken (occupancy 2: no building rows; trees still grow), clear of the road. */
function keepParksOpen(ctx) {
  const { world, track } = ctx;
  const grid = (world.trackGrid ||= new TrackGrid(track));
  const near = {};
  const bb = track.layout.cityBounds;
  for (const g of track.geo?.green || []) {
    if (g.kind !== 'park') continue;
    const P = g.pts;
    let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = 0; k < P.length; k += 2) {
      x0 = Math.min(x0, P[k]);
      x1 = Math.max(x1, P[k]);
      z0 = Math.min(z0, P[k + 1]);
      z1 = Math.max(z1, P[k + 1]);
    }
    x0 = Math.max(x0, bb.minX - 160);
    x1 = Math.min(x1, bb.maxX + 160);
    z0 = Math.max(z0, bb.minZ - 160);
    z1 = Math.min(z1, bb.maxZ + 160);
    for (let z = z0; z <= z1; z += 3) {
      for (let x = x0; x <= x1; x += 3) {
        if (!inPoly(P, x, z)) continue;
        const n = grid.nearest(x, z, near);
        if (n && n.dist < CROSS.walkEnd + 2) continue; // (the footpath's trees and lamps)
        if (world.occ.get(x, z) < 2) world.occ.markPoint(x, z, 2);
      }
    }
  }
}

/**
 * The map's compound walls, fences and hedges (geo.barriers) near the race
 * road: a plastered wall with its coping, a green iron fence, a clipped
 * hedge. Never on the road or its footpath, nor through a building.
 */
function realBarriers(ctx) {
  const { world, track, cb } = ctx;
  const grid = (world.trackGrid ||= new TrackGrid(track));
  const near = {};
  const keepOff = CROSS.walkEnd + 0.4;
  const WALL = C('#e9e2d0');
  const COPING = C('#cfc6b2');
  for (const b of track.geo.barriers) {
    const P = b.pts;
    for (let k = 0; k + 3 < P.length; k += 2) {
      const ax = P[k];
      const az = P[k + 1];
      const bx = P[k + 2];
      const bz = P[k + 3];
      const L = Math.hypot(bx - ax, bz - az);
      const m = Math.max(1, Math.ceil(L / 2.5));
      for (let t = 0; t < m; t++) {
        const x0 = ax + ((bx - ax) * t) / m;
        const z0 = az + ((bz - az) * t) / m;
        const x1 = ax + ((bx - ax) * (t + 1)) / m;
        const z1 = az + ((bz - az) * (t + 1)) / m;
        const cx = (x0 + x1) / 2;
        const cz = (z0 + z1) / 2;
        const n = grid.nearest(cx, cz, near);
        if (n && n.dist < keepOff) continue; // (on the road or its footpath)
        if (n && n.dist > 70) continue; // (out of sight)
        if (world.occ.get(cx, cz) >= 3) continue; // (in a building, a pump, a gate)
        const len = Math.hypot(x1 - x0, z1 - z0) + 0.05;
        const ry = Math.atan2(x1 - x0, z1 - z0);
        if (b.kind === 'wall' || b.kind === 'retaining_wall') {
          cb.get(cx, cz, 'plain').box(cx, 1.05, cz, 0.3, 2.1, len, ry, WALL);
          cb.get(cx, cz, 'plain').box(cx, 2.16, cz, 0.42, 0.12, len, ry, COPING, { faces: '+x-x+y+z-z' });
        } else if (b.kind === 'fence') {
          cb.get(cx, cz, 'plain').box(cx, 0.8, cz, 0.08, 1.6, 0.08, ry, RAIL_GREEN);
          cb.get(cx, cz, 'plain').box(cx, 1.5, cz, 0.05, 0.05, len, ry, RAIL_GREEN);
          cb.get(cx, cz, 'plain').box(cx, 0.2, cz, 0.05, 0.05, len, ry, RAIL_GREEN);
          for (const o of [-0.6, 0, 0.6]) {
            const qx = cx + Math.sin(ry) * o * (len / 2.5);
            const qz = cz + Math.cos(ry) * o * (len / 2.5);
            cb.get(qx, qz, 'plain').box(qx, 0.85, qz, 0.03, 1.3, 0.03, ry, RAIL_GREEN);
          }
        } else {
          cb.get(cx, cz, 'plain').box(cx, 0.55, cz, 0.95, 1.1, len, ry, HEDGE);
        }
        world.solids?.pole(cx, cz, 0.3);
      }
    }
  }
}

/**
 * Palika Bazar's park along the road from..to, as the drive shows it
 * (0:57-1:29; only from Sansad Marg to Baba Kharak Singh Marg: before
 * Sansad Marg the park meets the road with a railing): the market is
 * underground and its park stands up behind the footpath. From the road: a
 * platform 0.4 m up on a red sandstone riser, 2.7 m deep; then the white
 * wall, its lower band upright (1.1 m) with a row of dark barred vents and
 * plain panels set in it, its upper band leaning back to the lawn 2.8 m up;
 * round clipped bushes and big trees on the lawn, which runs back DEPTH
 * metres to a plastered retaining wall with a railing. Its trees stand on
 * the lawn, not down on the ground under it.
 */
function palikaPlinth(ctx, { from, to, side, depth = 42 }) {
  const { world, track, cb, rnd } = ctx;
  const { s0, len } = span(track, from, to);
  const fr = {};
  const fn = {};
  const PH = 0.4; // the platform's height
  const PD = 2.7; // its depth
  const LOW = 1.1; // the wall's upright band
  const UP = 1.3; // its leaning band (rise)
  const RUN = 0.55; // (and how far back it leans: about 67 degrees)
  const d0 = CROSS.walkEnd;
  const dW = d0 + PD;
  const top = PH + LOW + UP; // (the lawn)
  const far = dW + RUN + depth;
  const WHITE = C('#e6e4dc');
  const WHITE_SHADE = C('#d9d6cc');
  const RISER = C('#8c5446');
  const PLATFORM = C('#b8917f');
  const VENT = C('#2a2c2e');
  const PANEL = C('#d2cfc6');
  const P = (f, d, y) => [f.x + f.rx * side * d, y, f.z + f.rz * side * d];
  const quad = (B, a, b, c, d, col, uv) => (side > 0 ? B.quad(b, a, d, c, uv, col) : B.quad(a, b, c, d, uv, col));
  // (a face toward the road or the sky, from its near/low edge (dA, yA) to its far/high one (dB, yB))
  const strip = (B, dA, yA, dB, yB, col, t0 = 0, t1 = 1) => {
    const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    const a0 = P(fr, dA, yA);
    const a1 = P(fn, dA, yA);
    const b0 = P(fr, dB, yB);
    const b1 = P(fn, dB, yB);
    quad(B, lerp(a0, a1, t0), lerp(a0, a1, t1), lerp(b0, b1, t1), lerp(b0, b1, t0), col);
  };
  let first = null;
  let last = null;
  let nextTree = 4;
  let nextBush = 6;
  for (let k = 0; k < len; k += 3) {
    const s = s0 + k;
    track.frameAt(s, fr);
    track.frameAt(s + 3, fn);
    const i = track.indexAt(s);
    if (track.mouth?.[i] & (side < 0 ? 1 : 2)) continue;
    first ??= s;
    last = s + 3;
    const B = cb.get(fr.x + fr.rx * side * d0, fr.z + fr.rz * side * d0, 'plain');
    const ry = Math.atan2(fr.tx, fr.tz);
    // the platform: its red riser, its top
    strip(B, d0, 0, d0, PH, RISER);
    strip(B, d0, PH, dW, PH, PLATFORM);
    // the wall: the upright band, the leaning band, the ledge between them, the coping
    strip(B, dW, PH, dW, PH + LOW, WHITE);
    strip(B, dW, PH + LOW, dW + RUN, top, k % 12 < 9 ? WHITE : WHITE_SHADE);
    const [lx, , lz] = P(fr, dW - 0.05, 0);
    const [lx1, , lz1] = P(fn, dW - 0.05, 0);
    B.box((lx + lx1) / 2, PH + LOW, (lz + lz1) / 2, 0.14, 0.07, 3.02, ry, WHITE_SHADE, { faces: '+x-x+y' });
    const [cx, , cz] = P(fr, dW + RUN + 0.15, 0);
    const [cx1, , cz1] = P(fn, dW + RUN + 0.15, 0);
    B.box((cx + cx1) / 2, top + 0.05, (cz + cz1) / 2, 0.4, 0.1, 3.02, ry, WHITE, { faces: '+y+x-x' });
    // in the upright band: a run of dark barred vents, a plain panel set in, now and then a big grille
    const m = k % 15;
    if (k % 60 === 30) strip(B, dW - 0.02, PH + 0.2, dW - 0.02, PH + 1.0, VENT, 0.05, 0.95);
    else if (m < 9) strip(B, dW - 0.02, PH + 0.42, dW - 0.02, PH + 0.92, VENT, 0.12, 0.62);
    else if (m === 9) strip(B, dW - 0.02, PH + 0.25, dW - 0.02, PH + 0.95, PANEL, 0.08, 0.92);
    // the raised lawn, back to its retaining wall
    const G = cb.get(cx, cz, 'grass');
    quad(G, P(fr, dW + RUN + 0.3, top), P(fn, dW + RUN + 0.3, top), P(fn, far, top), P(fr, far, top), C('#ffffff'), [0, 0, 1, 0, 1, depth / 3, 0, depth / 3]);
    // the retaining wall at the back (facing away from the road) and its railing
    const w0 = P(fr, far, 0);
    const w1 = P(fn, far, 0);
    const Wb = cb.get(w0[0], w0[2], 'plain');
    quad(Wb, P(fn, far + 0.02, -0.05), P(fr, far + 0.02, -0.05), P(fr, far + 0.02, top + 0.3), P(fn, far + 0.02, top + 0.3), WHITE);
    Wb.box((w0[0] + w1[0]) / 2, top + 0.3 + 0.55, (w0[2] + w1[2]) / 2, 0.05, 1.1, 3.02, ry, C('#23282a'), { faces: '+x-x+y' });
    // round clipped bushes near the edge; trees along the top, more across the lawn
    if (k >= nextBush) {
      const [bx, , bz] = P(fr, dW + RUN + 2.2, 0);
      world.treeRequests.push({ x: bx, z: bz, y: top, type: 'bush', lawn: true });
      nextBush = k + 12 + rnd() * 8;
    }
    if (k >= nextTree) {
      const [tx, , tz] = P(fr, dW + RUN + 5 + rnd() * 3, 0);
      world.treeRequests.push({ x: tx, z: tz, y: top, type: rnd() < 0.45 ? 'peepal' : 'round', lawn: true });
      nextTree = k + 8 + rnd() * 5;
    }
    if (rnd() < 0.3) {
      const [tx, , tz] = P(fr, dW + RUN + 12 + rnd() * (depth - 16), 0);
      world.treeRequests.push({ x: tx, z: tz, y: top, type: rnd() < 0.5 ? 'peepal' : 'round', lawn: true });
    }
    // (taken: nothing else is built or planted on it, and nothing down on the ground under it)
    for (let d = d0; d <= far; d += 2) world.occ.markPoint(fr.x + fr.rx * side * d, fr.z + fr.rz * side * d, 3);
    world.solids?.pole(P(fr, d0, 0)[0], P(fr, d0, 0)[2], 0.6);
  }
  // the ends: the raised lawn's side walls, the platform's and the wall's profile
  for (const [s, dirn] of [[first, -1], [last, 1]]) {
    if (s == null) continue;
    track.frameAt(s, fr);
    const B = cb.get(...[P(fr, d0, 0)[0], P(fr, d0, 0)[2]], 'plain');
    // (facing along the road, out of the plinth)
    const out = (dirn > 0) === (side > 0);
    const rect = (dA, dB, y0, y1, col) => {
      const q = [P(fr, dA, y0), P(fr, dB, y0), P(fr, dB, y1), P(fr, dA, y1)];
      if (out) B.quad(q[0], q[1], q[2], q[3], undefined, col);
      else B.quad(q[1], q[0], q[3], q[2], undefined, col);
    };
    rect(d0, dW, -0.05, PH, RISER);
    rect(dW, far, -0.05, PH + LOW, WHITE);
    rect(dW + RUN, far, PH + LOW, top + 0.3, WHITE);
    const tri = [P(fr, dW, PH + LOW), P(fr, dW + RUN, PH + LOW), P(fr, dW + RUN, top)];
    if (out) B.quad(tri[0], tri[1], tri[2], tri[2], undefined, WHITE);
    else B.quad(tri[1], tri[0], tri[2], tri[2], undefined, WHITE);
  }
}

/**
 * The great steel Charkha (Gandhi's spinning wheel, put up in Palika's park
 * in 2017): a wheel on an A-frame stand, the drive cord to the spindle, a
 * long base on a granite plinth. at: real metres.
 */
function charkha(ctx, { at, size = 1, base = 0 }) {
  const { world, track } = ctx;
  const [x, z] = ctx.G.toGame(...at);
  const ry = faceTrack(track, x, z) + Math.PI / 2;
  const L = 9.2 * size;
  if (!world.occ.rectFree(x, z, L + 2, 4, ry, 0.5)) return;
  // (everything raised by `base`: Palika's park is up on the market's roof)
  const cb = { get: (gx, gz, key) => raised(ctx.cb.get(gx, gz, key), base) };
  const Lc = local(cb, x, z, ry, size);
  const STEEL = C('#b9bdc2');
  const DARK_STEEL = C('#6b7077');
  Lc.box('plain', 0, 0.35, 0, L + 1.2, 0.7, 3.4, C('#8c8578'));
  Lc.box('plain', 0, 0.82, 0, L, 0.24, 1.2, DARK_STEEL);
  // the wheel: rim, hub, spokes, on its stand at one end
  const R = 2.6;
  const wx = -L / 2 + R + 0.6;
  const wy = 0.94 + R + 0.5;
  const q = new THREE.Quaternion().setFromAxisAngle(UP, ry);
  const [cx, cz] = Lc.W(wx, 0);
  for (const o of [-0.45, 0.45]) {
    const [ox, oz] = Lc.W(wx, o);
    cb.get(ox, oz, 'plain').addGeometry(new THREE.TorusGeometry(R, 0.09, 6, 36), new THREE.Matrix4().compose(new THREE.Vector3(ox, wy * size, oz), q, new THREE.Vector3(size, size, size)), STEEL);
  }
  cb.get(cx, cz, 'plain').addGeometry(new THREE.CylinderGeometry(0.22, 0.22, 1.1, 10).rotateX(Math.PI / 2), new THREE.Matrix4().compose(new THREE.Vector3(cx, wy * size, cz), q, new THREE.Vector3(size, size, size)), DARK_STEEL);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a);
    const [sx, sz] = Lc.W(wx + Math.cos(a + Math.PI / 2) * R * 0.5 * 0, 0);
    cb.get(sx, sz, 'plain').addGeometry(new THREE.BoxGeometry(0.06, R * 2, 0.06), new THREE.Matrix4().compose(new THREE.Vector3(sx, wy * size, sz), q.clone().multiply(tilt), new THREE.Vector3(size, size, size)), STEEL);
  }
  // the A-frame either side of the wheel
  for (const o of [-0.7, 0.7]) {
    for (const lean of [-0.38, 0.38]) {
      const [lx, lz] = Lc.W(wx + Math.sin(lean) * (wy / 2), o);
      const t = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -lean);
      cb.get(lx, lz, 'plain').addGeometry(new THREE.BoxGeometry(0.16, wy - 0.7, 0.16), new THREE.Matrix4().compose(new THREE.Vector3(lx, (0.94 + (wy - 0.7) / 2) * size, lz), q.clone().multiply(t), new THREE.Vector3(size, size, size)), DARK_STEEL);
    }
  }
  // the spindle at the other end, and the cord running to it
  Lc.box('plain', L / 2 - 0.8, 1.6, 0, 0.3, 1.3, 0.3, DARK_STEEL);
  Lc.box('plain', L / 2 - 0.8, 2.25, 0, 1.2, 0.08, 0.08, STEEL);
  Lc.box('plain', (wx + L / 2 - 0.8) / 2, (wy + 2.25) / 2 - 0.25, 0, L - R - 1.6, 0.04, 0.04, C('#e8e2d0'));
  world.occ.markRect(x, z, (L + 2) * size, 4 * size, ry, 3);
  world.solids?.pole(x, z, 2.5);
  world.landmarks.push({ name: 'Charkha', x, z });
}

/** A builder that adds everything to `b` lifted by dy (boxes and geometries). */
function raised(b, dy) {
  if (!dy) return b;
  return {
    box: (x, y, z, ...rest) => b.box(x, y + dy, z, ...rest),
    addGeometry: (g, m, ...rest) => b.addGeometry(g, new THREE.Matrix4().makeTranslation(0, dy, 0).multiply(m), ...rest),
  };
}

/**
 * A petrol pump on its forecourt (cpReal.pumpSites: the map's spot, the
 * block 2 m behind it), laid out as CP's are (the drive, 2:33-2:35, 17:51,
 * 18:08): a flat canopy about 14 m along the road and 7 m deep, 5 m clear
 * under it, a fascia about a metre deep; under it one island along the road
 * with the canopy's columns and two dispensers (cars pull in either side);
 * the pollution-check kiosk at the kerb and the price board on its 8 m
 * totem at the far end. No sales office of its own: it is in the block
 * behind. An invented company's colours (no real brand). Local frame: +z
 * toward the road.
 */
function petrolPump(ctx, site) {
  const { world, cb } = ctx;
  const ry = site.ry;
  const L = local(cb, site.x, site.z, ry);
  const atlas = world.atlas;
  const FOREST = C('#0f5f3a');
  const AMBER = C('#f2b21b');
  const WHITE_PAINT = C('#f4f2ea');
  const len = site.halfLen * 2;
  const dep = site.halfDepth * 2;
  // the forecourt's concrete, from the kerb back to the block, its drain grating along the front
  L.box('plain', 0, 0.07, 0, len, 0.14, dep, C('#c2bdb2'), { faces: '+y' });
  L.box('plain', 0, 0.075, site.halfDepth - 0.4, len, 0.15, 0.3, C('#5d5f63'), { faces: '+y' });
  const W = 14;
  const D = 7;
  const H = 4.6; // (+ the island's 0.4: 5 m clear over the forecourt)
  const F = 1.0; // the fascia
  const cz = -0.5; // (a lane for cars either side of the island)
  // ---- the island along the road: two dispensers, the canopy's columns at its ends
  {
    const iz = cz;
    L.box('plain', 0, 0.26, iz, 12, 0.24, 1.5, AMBER);
    L.box('plain', 0, 0.39, iz, 11.8, 0.04, 1.3, C('#3b4048'), { faces: '+y' });
    for (const ix of [-2.4, 2.4]) {
      // the dispenser: body, the green head with its lit display both sides, the nozzles' holsters
      L.box('plain', ix, 0.4 + 0.95, iz, 1.35, 1.9, 0.7, WHITE_PAINT);
      L.box('plain', ix, 0.4 + 2.15, iz, 1.4, 0.5, 0.74, FOREST, { faces: '+x-x+y+z-z' });
      for (const sz of [-1, 1]) {
        L.box('emissive', ix, 0.4 + 1.55, iz + sz * 0.36, 0.7, 0.34, 0.02, C('#7bd3ff'), { faces: sz > 0 ? '+z' : '-z' });
        L.box('plain', ix + 0.45, 0.4 + 1.0, iz + sz * 0.37, 0.16, 0.3, 0.06, C('#1f2226'), { faces: sz > 0 ? '+z' : '-z' });
        L.box('plain', ix + 0.68, 0.4 + 0.75, iz + sz * 0.3, 0.05, 1.1, 0.05, C('#202226')); // (a hose)
      }
    }
    for (const ix of [-5.2, 5.2]) {
      L.box('plain', ix, 0.4 + H / 2, iz, 0.6, H, 0.6, WHITE_PAINT);
      L.box('plain', ix, 0.4 + 0.5, iz, 0.72, 1.0, 0.72, AMBER); // (a crash guard)
    }
  }
  // ---- the canopy: a flat white box with the company's band round it, lights in its soffit
  L.box('plain', 0, 0.4 + H + F / 2, cz, W, F, D, WHITE_PAINT);
  for (const [x, z, sx, sz, faces] of [[0, cz + D / 2 + 0.02, W, 0.04, '+z'], [0, cz - D / 2 - 0.02, W, 0.04, '-z'], [W / 2 + 0.02, cz, 0.04, D, '+x'], [-W / 2 - 0.02, cz, 0.04, D, '-x']]) {
    L.box('plain', x, 0.4 + H + 0.38, z, sx, 0.56, sz, FOREST, { faces });
    L.box('plain', x, 0.4 + H + F - 0.11, z, sx, 0.2, sz, AMBER, { faces });
  }
  L.sign('signBoard', atlas.get('fuel_fascia'), 0, 0.4 + H + 0.42, cz + D / 2 + 0.05, 4.6);
  L.sign('signBoard', atlas.get('fuel_fascia'), 0, 0.4 + H + 0.42, cz - D / 2 - 0.05, 4.6, Math.PI);
  for (const lx of [-4.5, -1.5, 1.5, 4.5]) for (const lz of [cz - 1.9, cz + 1.9]) L.box('emissive', lx, 0.4 + H - 0.01, lz, 2.0, 0.04, 1.0, C('#ffffff').multiplyScalar(0.92), { faces: '-y' });
  // ---- the air post; the pollution-check kiosk at the kerb (yellow, a blue roof)
  L.box('plain', W / 2 + 0.8, 1.2, cz + D / 2 - 0.6, 0.6, 2.4, 0.6, C('#d7262f'));
  const kx = -site.halfLen + 4.4;
  const kz = site.halfDepth - 1.4;
  L.box('plain', kx, 1.25, kz, 2.4, 2.5, 1.7, AMBER);
  L.box('plain', kx, 2.62, kz, 2.8, 0.24, 2.1, C('#2c6cb0'));
  // ---- the price board on its 8 m totem at the far end by the kerb, read by traffic coming up
  const pyl = local(cb, ...L.W(-site.halfLen + 1.4, site.halfDepth - 1.0), ry + 0.45);
  pyl.box('plain', 0, 4.0, 0, 2.2, 8.0, 0.6, FOREST);
  pyl.box('plain', 0, 8.1, 0, 2.4, 0.3, 0.7, AMBER);
  pyl.sign('signBoard', atlas.get('fuel_price'), 0, 5.0, 0.31, 1.95);
  pyl.sign('signBoard', atlas.get('fuel_price'), 0, 5.0, -0.31, 1.95, Math.PI);
  world.occ.markRect(site.x, site.z, len, dep, ry, 3);
  world.clear.markRect(site.x, site.z, len, dep, ry, 0, H + F + 3);
  for (const ix of [-5.2, 5.2]) world.solids?.pole(...L.W(ix, cz), 0.45);
  world.solids?.pole(...L.W(kx, kz), 1.0);
  world.landmarks.push({ name: 'petrol pump', x: site.x, z: site.z });
}

