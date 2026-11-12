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
    },
    new Set(['glass', 'concrete', 'plain'])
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

/** New Delhi railway station: the Paharganj front, the Ajmeri Gate side, platform sheds and trains. */
function newDelhiStation(ctx, cfg) {
  const { world, track, cb, rnd } = ctx;
  if (cfg.paharganj) {
    const [x0, z0] = ctx.toGame(cfg.paharganj);
    const ry = faceTrack(track, x0, z0);
    const spot = fitRect(world, x0, z0, 84, 24, ry, 30, 1);
    if (spot) {
      const L = local(cb, spot[0], spot[1], ry);
      const salmon = C('#ec8a6c');
      const cream = C('#f3e3b0');
      L.box('concrete', 0, 7, -1, 82, 14, 20, salmon, { faces: '+x-x+z-z', tile: FACADE_TILE.concrete });
      L.box('plain', 0, 14.5, -1, 83, 1, 21, cream);
      L.box('plain', 0, 7.2, 9.05, 82, 0.6, 0.2, cream);
      // the colonnade and the painted panels between its columns
      const panels = ['#f6c62a', '#7cc46a', '#5aa8e0', '#f6c62a', '#e86a9a', '#7cc46a', '#5aa8e0'].map(C);
      for (let k = -7; k <= 7; k++) {
        L.geo('plain', new THREE.CylinderGeometry(0.55, 0.6, 12, 10), k * 3.2, 7.2, 10.4, C('#f8f4ea'));
        if (k < 7) L.box('plain', k * 3.2 + 1.6, 9.2, 9.2, 2.4, 5.6, 0.2, panels[(k + 7) % panels.length]);
      }
      L.box('plain', 0, 13.4, 10.6, 50, 1.4, 1.6, cream);
      L.sign('signBoard', world.atlas.get('ndls_name'), 0, 16.2, 9.6, 26);
      L.box('plain', 0, 16.2, 9.4, 27, 2.6, 0.3, cream);
      // the green shelters on the forecourt
      for (const sx of [-1, 1]) {
        L.box('plain', sx * 30, 3.4, 14, 14, 0.25, 6, C('#2f7d4a'));
        for (const px of [-6, 6]) L.box('plain', sx * 30 + px, 1.7, 16.5, 0.18, 3.4, 0.18, C('#9aa0aa'));
      }
      L.box('plain', 30, 20, -6, 0.3, 12, 0.3, C('#d8d8d8'));
      L.flag(30, 25.85, -6, 3.6, 2.4);
      world.occ.markRect(spot[0], spot[1], 86, 32, ry, 3);
      world.clear.markRect(...L.W(0, 14), 86, 8, ry, 3.0, 3.8);
      world.landmarks.push({ name: 'New Delhi station', x: spot[0], z: spot[1] });
    }
  }
  if (cfg.ajmeri) {
    const [x0, z0] = ctx.toGame(cfg.ajmeri);
    const ry = faceTrack(track, x0, z0);
    const spot = fitRect(world, x0, z0, 60, 20, ry, 30, 1);
    if (spot) {
      const L = local(cb, spot[0], spot[1], ry);
      L.box('concrete', 0, 7, 0, 58, 14, 18, C('#b5523b'), { faces: '+x-x+z-z', tile: FACADE_TILE.concrete });
      L.box('plain', 18, 10, 0, 18, 20, 16, C('#e98aa0'));
      L.box('glass', -6, 3, 9.05, 20, 5, 0.2, C('#9ecfe8'), { tile: [4, 3.6] });
      L.box('plain', 0, 14.4, 0, 59, 0.8, 19, C('#f0e6d8'));
      L.sign('signBoard', world.atlas.get('ndls_name'), -6, 12, 9.2, 18);
      world.occ.markRect(spot[0], spot[1], 62, 22, ry, 3);
    }
  }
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
        cb.get(ox, oz, 'plain').box(ox, 6.1, oz, 7, 0.3, 12.2, ry, C('#6f8a78'));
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
const HEDGE_DARK = C('#3f7531');

/**
 * The park side of the road from..to ([cp, m]) on `side`: behind the
 * footpath a clipped hedge, and behind that the green iron railing (posts,
 * two rails, bars), with a gate in it every so often.
 */
function parkEdge(ctx, { s0, len, side, gateEvery = 90 }) {
  const { world, track, cb, rnd } = ctx;
  const fr = {};
  const hedgeD = CROSS.walkEnd + 0.9;
  const railD = CROSS.walkEnd + 2.1;
  let nextGate = gateEvery * 0.5;
  for (let k = 0; k < len; k += 2) {
    const s = s0 + k;
    track.frameAt(s, fr);
    const i = track.indexAt(s);
    if (track.mouth?.[i] & (side < 0 ? 1 : 2)) continue; // (a street opening)
    const ry = Math.atan2(fr.tx, fr.tz);
    const at = (d) => [fr.x + fr.rx * side * d, fr.z + fr.rz * side * d];
    const gate = k >= nextGate && k < nextGate + 4;
    if (k >= nextGate + 4) nextGate += gateEvery;
    // the hedge: two boxes, a darker base, the clipped top a touch lighter
    const [hx, hz] = at(hedgeD);
    if (!gate && world.occ.get(hx, hz) < 3) {
      const h = 0.95 + rnd() * 0.12;
      cb.get(hx, hz, 'plain').box(hx, h / 2, hz, 2.08, h, 1.25, ry, rnd() < 0.5 ? HEDGE : HEDGE_DARK);
      cb.get(hx, hz, 'plain').box(hx, h + 0.06, hz, 1.9, 0.12, 1.05, ry, C('#5f9a46'), { faces: '+y+x-x+z-z' });
    }
    // the railing: a post every 2 m, top and bottom rails, three bars between
    const [rx, rz] = at(railD);
    if (gate || world.occ.get(rx, rz) >= 3) continue;
    const B = cb.get(rx, rz, 'plain');
    B.box(rx, 0.75, rz, 0.09, 1.5, 0.09, ry, RAIL_GREEN);
    B.box(rx, 0.75, rz, 0.13, 0.08, 0.13, ry, C('#c9a227'), { faces: '+x-x+z-z+y' }); // (a gilt knob halfway)
    B.box(rx, 1.42, rz, 0.05, 0.05, 2.0, ry, RAIL_GREEN);
    B.box(rx, 0.18, rz, 0.05, 0.05, 2.0, ry, RAIL_GREEN);
    for (const b of [-0.5, 0, 0.5]) {
      const [bx, bz] = [rx + fr.tx * b, rz + fr.tz * b];
      B.box(bx, 0.8, bz, 0.03, 1.25, 0.03, ry, RAIL_GREEN);
    }
    world.solids?.pole(rx, rz, 1.5);
  }
}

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
 * (0:58-1:20): the market is underground, and its park stands up behind the
 * footpath on a long white wall whose face slopes back, dark louvres in it,
 * a clipped hedge along its top and big trees behind; the raised lawn runs
 * back DEPTH metres, a plastered retaining wall with a railing where it ends.
 * Its trees stand on the lawn, not down on the ground under it.
 */
function palikaPlinth(ctx, { from, to, side, h = 1.9, depth = 42 }) {
  const { world, track, cb, rnd } = ctx;
  const { s0, len } = span(track, from, to);
  const fr = {};
  const fn = {};
  const d0 = CROSS.walkEnd + 0.4;
  const lean = 2.6;
  const top = h + 0.24; // (the lawn)
  const far = d0 + lean + depth;
  const STONE = C('#efece4');
  const SHADE = C('#d9d4c8');
  const P = (f, d, y) => [f.x + f.rx * side * d, y, f.z + f.rz * side * d];
  const quad = (B, a, b, c, d, col, uv) => (side > 0 ? B.quad(b, a, d, c, uv, col) : B.quad(a, b, c, d, uv, col));
  let first = null;
  let last = null;
  let nextTree = 4;
  for (let k = 0; k < len; k += 3) {
    const s = s0 + k;
    track.frameAt(s, fr);
    track.frameAt(s + 3, fn);
    const i = track.indexAt(s);
    if (track.mouth?.[i] & (side < 0 ? 1 : 2)) continue;
    first ??= s;
    last = s + 3;
    const B = cb.get(fr.x + fr.rx * side * d0, fr.z + fr.rz * side * d0, 'plain');
    // the sloping face (from the footpath up and back), its coping
    quad(B, P(fr, d0, 0.2), P(fn, d0, 0.2), P(fn, d0 + lean, h), P(fr, d0 + lean, h), k % 12 < 9 ? STONE : SHADE);
    const b0 = P(fr, d0 + lean, h);
    const b1 = P(fn, d0 + lean, h);
    const [cx, cz] = [(b0[0] + b1[0]) / 2, (b0[2] + b1[2]) / 2];
    const ry = Math.atan2(fr.tx, fr.tz);
    B.box(cx, h + 0.12, cz, 3.04, 0.24, 0.55, ry, STONE, { faces: '+y+x-x+z-z' });
    // a louvred vent in every other panel
    if (k % 6 === 0) {
      const m0 = P(fr, d0 + lean * 0.35 - 0.02, 0.2 + (h - 0.2) * 0.35);
      const m1 = P(fn, d0 + lean * 0.35 - 0.02, 0.2 + (h - 0.2) * 0.35);
      const n0 = P(fr, d0 + lean * 0.7 - 0.02, 0.2 + (h - 0.2) * 0.7);
      const n1 = P(fn, d0 + lean * 0.7 - 0.02, 0.2 + (h - 0.2) * 0.7);
      const shrink = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
      quad(B, shrink(m0, m1, 0.15), shrink(m0, m1, 0.85), shrink(n0, n1, 0.85), shrink(n0, n1, 0.15), C('#55585c'));
    }
    // the clipped hedge along the top, behind the coping
    const [hx, , hz] = P(fr, d0 + lean + 0.9, 0);
    const [hx1, , hz1] = P(fn, d0 + lean + 0.9, 0);
    B.box((hx + hx1) / 2, top + 0.42, (hz + hz1) / 2, 1.1, 0.84, 3.05, ry, k % 9 < 6 ? HEDGE : HEDGE_DARK, { faces: '+x-x+y+z-z' });
    // the raised lawn, back to its retaining wall
    const G = cb.get(cx, cz, 'grass');
    quad(G, P(fr, d0 + lean, top), P(fn, d0 + lean, top), P(fn, far, top), P(fr, far, top), C('#ffffff'), [0, 0, 1, 0, 1, depth / 3, 0, depth / 3]);
    // the retaining wall at the back (facing away from the road) and its railing
    const w0 = P(fr, far, 0);
    const w1 = P(fn, far, 0);
    const W = cb.get(w0[0], w0[2], 'plain');
    quad(W, P(fn, far + 0.02, -0.05), P(fr, far + 0.02, -0.05), P(fr, far + 0.02, top + 0.3), P(fn, far + 0.02, top + 0.3), STONE);
    W.box((w0[0] + w1[0]) / 2, top + 0.3 + 0.55, (w0[2] + w1[2]) / 2, 0.05, 1.1, 3.02, ry, C('#23282a'), { faces: '+x-x+y' });
    // its trees: a row along the top, more across the lawn
    if (k >= nextTree) {
      const [tx, , tz] = P(fr, d0 + lean + 4 + rnd() * 3, 0);
      world.treeRequests.push({ x: tx, z: tz, y: top, type: rnd() < 0.45 ? 'peepal' : 'round', lawn: true });
      nextTree = k + 8 + rnd() * 5;
    }
    if (rnd() < 0.3) {
      const [tx, , tz] = P(fr, d0 + lean + 12 + rnd() * (depth - 16), 0);
      world.treeRequests.push({ x: tx, z: tz, y: top, type: rnd() < 0.5 ? 'peepal' : 'round', lawn: true });
    }
    // (taken: nothing else is built or planted on it, and nothing down on the ground under it)
    for (let d = d0; d <= far; d += 2) world.occ.markPoint(fr.x + fr.rx * side * d, fr.z + fr.rz * side * d, 3);
    world.solids?.pole(P(fr, d0, 0)[0], P(fr, d0, 0)[2], 0.6);
  }
  // the ends: the raised lawn's side walls
  for (const [s, dirn] of [[first, -1], [last, 1]]) {
    if (s == null) continue;
    track.frameAt(s, fr);
    const a0 = P(fr, d0, 0);
    const a1 = P(fr, far, 0);
    const B = cb.get(a0[0], a0[2], 'plain');
    // (facing along the road, out of the plinth)
    const pts = [P(fr, d0 + lean, -0.05), P(fr, far, -0.05), P(fr, far, top + 0.3), P(fr, d0 + lean, top + 0.3)];
    if ((dirn > 0) === (side > 0)) B.quad(pts[0], pts[1], pts[2], pts[3], undefined, STONE);
    else B.quad(pts[1], pts[0], pts[3], pts[2], undefined, STONE);
    const tri = [P(fr, d0, 0.2), P(fr, d0 + lean, -0.05), P(fr, d0 + lean, h)];
    if ((dirn > 0) === (side > 0)) B.quad(tri[0], tri[1], tri[2], tri[2], undefined, STONE);
    else B.quad(tri[1], tri[0], tri[2], tri[2], undefined, STONE);
    void a1;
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
 * A petrol pump on its forecourt (cpReal.pumpSites: the map's spot, cut out
 * of the block it stands in front of), laid out as CP's are (the drive,
 * 2:34 and 18:08): a canopy along the road, 22 m by 12 m with 5.5 m clear
 * under it and a deep fascia, over two islands that run along the road with
 * two 2.4 m dispensers each (a car pulls in beside them), the sales office
 * at the back with its glass front, an air post, a pollution-check booth,
 * and the price board up on a 7.5 m totem at the kerb. An invented
 * company's colours (no real brand). Local frame: +z toward the road.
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
  const W = 22;
  const D = 12;
  const H = 5.5; // clear under it
  const F = 1.4; // the fascia
  const cz = 1.5; // (the canopy sits toward the road)
  // ---- two islands along the road, two dispensers on each, the canopy's columns at their ends
  for (const iz of [cz + 2.6, cz - 2.6]) {
    L.box('plain', 0, 0.26, iz, 11, 0.24, 1.5, AMBER);
    L.box('plain', 0, 0.39, iz, 10.8, 0.04, 1.3, C('#3b4048'), { faces: '+y' });
    for (const ix of [-2.6, 2.6]) {
      // the dispenser: body, the green head with its lit display both sides, the nozzles' holsters
      L.box('plain', ix, 0.4 + 0.95, iz, 1.35, 1.9, 0.7, WHITE_PAINT);
      L.box('plain', ix, 0.4 + 2.15, iz, 1.4, 0.5, 0.74, FOREST, { faces: '+x-x+y+z-z' });
      for (const sz of [-1, 1]) {
        L.box('emissive', ix, 0.4 + 1.55, iz + sz * 0.36, 0.7, 0.34, 0.02, C('#7bd3ff'), { faces: sz > 0 ? '+z' : '-z' });
        L.box('plain', ix + 0.45, 0.4 + 1.0, iz + sz * 0.37, 0.16, 0.3, 0.06, C('#1f2226'), { faces: sz > 0 ? '+z' : '-z' });
        L.box('plain', ix + 0.68, 0.4 + 0.75, iz + sz * 0.3, 0.05, 1.1, 0.05, C('#202226')); // (a hose)
      }
    }
    for (const ix of [-4.8, 4.8]) {
      L.box('plain', ix, 0.4 + H / 2, iz, 0.5, H, 0.5, WHITE_PAINT);
      L.box('plain', ix, 0.4 + 0.5, iz, 0.62, 1.0, 0.62, AMBER); // (a crash guard)
    }
  }
  // ---- the canopy: a deep white box with the company's band round it, lights in its soffit
  L.box('plain', 0, 0.4 + H + F / 2, cz, W, F, D, WHITE_PAINT);
  for (const [x, z, sx, sz, faces] of [[0, cz + D / 2 + 0.02, W, 0.04, '+z'], [0, cz - D / 2 - 0.02, W, 0.04, '-z'], [W / 2 + 0.02, cz, 0.04, D, '+x'], [-W / 2 - 0.02, cz, 0.04, D, '-x']]) {
    L.box('plain', x, 0.4 + H + 0.45, z, sx, 0.62, sz, FOREST, { faces });
    L.box('plain', x, 0.4 + H + F - 0.15, z, sx, 0.24, sz, AMBER, { faces });
  }
  L.sign('signBoard', atlas.get('fuel_fascia'), 0, 0.4 + H + 0.95, cz + D / 2 + 0.05, W * 0.5);
  L.sign('signBoard', atlas.get('fuel_fascia'), 0, 0.4 + H + 0.95, cz - D / 2 - 0.05, W * 0.5, Math.PI);
  for (const lx of [-7.5, -2.5, 2.5, 7.5]) for (const lz of [cz - 3, cz + 3]) L.box('emissive', lx, 0.4 + H - 0.01, lz, 2.4, 0.04, 1.2, C('#ffffff').multiplyScalar(0.92), { faces: '-y' });
  // ---- the sales office at the back: glass front under a fascia; the air post; the PUC booth
  const bz = -site.halfDepth + 3.2;
  L.box('plain', 4, 1.9, bz, 11, 3.8, 5, WHITE_PAINT);
  L.box('glass', 4, 1.6, bz + 2.53, 9, 2.6, 0.06, C('#bfe0ee'), { faces: '+z', tile: [3, 2] });
  L.box('plain', 4, 3.55, bz + 2.56, 11.2, 0.55, 0.12, FOREST, { faces: '+z+y-y' });
  L.box('plain', 4, 3.95, bz, 11.4, 0.3, 5.4, C('#e7e3d8'), { faces: '+y+z' });
  L.box('plain', W / 2 + 0.8, 1.2, cz + D / 2 - 0.6, 0.6, 2.4, 0.6, C('#d7262f'));
  L.box('plain', -site.halfLen + 2.2, 1.3, -site.halfDepth + 2.4, 2.6, 2.6, 2.4, C('#2c6cb0'));
  L.box('plain', -site.halfLen + 2.2, 2.7, -site.halfDepth + 2.4, 2.9, 0.22, 2.7, AMBER);
  // ---- the price board on its 7.5 m totem at the kerb, read by traffic coming up
  const pyl = local(cb, ...L.W(-site.halfLen + 1.6, site.halfDepth - 1.4), ry + 0.45);
  pyl.box('plain', 0, 3.75, 0, 2.2, 7.5, 0.6, FOREST);
  pyl.box('plain', 0, 7.6, 0, 2.4, 0.3, 0.7, AMBER);
  pyl.sign('signBoard', atlas.get('fuel_price'), 0, 4.6, 0.31, 1.95);
  pyl.sign('signBoard', atlas.get('fuel_price'), 0, 4.6, -0.31, 1.95, Math.PI);
  world.occ.markRect(site.x, site.z, len, dep, ry, 3);
  world.clear.markRect(site.x, site.z, len, dep, ry, 0, H + F + 3);
  for (const iz of [cz + 2.6, cz - 2.6]) for (const ix of [-4.8, 4.8]) world.solids?.pole(...L.W(ix, iz), 0.4);
  world.landmarks.push({ name: 'petrol pump', x: site.x, z: site.z });
}

