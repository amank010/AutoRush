import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { streetWidth } from '../track/geoData.js';
import { CROSS, RAMP_SOLID_BELOW } from '../track/roadMesh.js';
import { mulberry32 } from './textures.js';
import { Occupancy } from './occupancy.js';
import { coping, mapWaters, stillWater } from './water.js';

const C = (h) => new THREE.Color(h);
const WHITE = C('#ffffff');
// side streets sit just above the ground plane; bigger roads on top where they cross
const STREET_Y = [0.1, 0.08, 0.06, 0.04, 0.02];
const PARK_Y = -0.05; // under the race road and the footpaths, over the ground plane
export const SIDE_WALK = 2.4; // m: a side street's footpath (env.sideWalks)
const KERB_FACE = C('#a8a499');
// a pond's or a canal's stone edge, and its faces (Delhi's: red sandstone)
const EDGE = { delhi: [C('#c08a6d'), C('#95614c')], other: [C('#b3ada0'), C('#86817a')] };

/**
 * Nearest-track-sample lookups on a coarse grid, for "is this point on the
 * race road?" tests over thousands of map points.
 */
export class TrackGrid {
  constructor(track, cell = 24) {
    this.track = track;
    this.cell = cell;
    this.cells = new Map();
    this.about = new Map(); // (filled as it is asked, see nearest)
    for (let i = 0; i < track.N; i += 2) {
      const k = this._key(Math.floor(track.x[i] / cell), Math.floor(track.z[i] / cell));
      let list = this.cells.get(k);
      if (!list) this.cells.set(k, (list = []));
      list.push(i);
    }
  }

  _key(i, j) {
    return i * 100003 + j;
  }

  /** Nearest sample within ~1.5 cells: { i, dist, d (signed lateral), t (along) } or null. */
  nearest(x, z, out = {}) {
    const tr = this.track;
    const ci = Math.floor(x / this.cell);
    const cj = Math.floor(z / this.cell);
    // (the samples of the nine cells round it, gathered once: this is asked hundreds of thousands
    // of times as a city goes up, mostly far from the race road, where there are none)
    const key = this._key(ci, cj);
    let list = this.about.get(key);
    if (!list) {
      list = [];
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const i of this.cells.get(this._key(ci + di, cj + dj)) || []) list.push(i);
      this.about.set(key, list.length ? list : (list = NONE));
    }
    let best = -1;
    let bd = Infinity;
    for (let k = 0; k < list.length; k++) {
      const i = list[k], ex = tr.x[i] - x, ez = tr.z[i] - z, d2 = ex * ex + ez * ez;
      if (d2 < bd) {
        bd = d2;
        best = i;
      }
    }
    if (best < 0) return null;
    const dx = x - tr.x[best];
    const dz = z - tr.z[best];
    out.i = best;
    out.dist = Math.sqrt(bd);
    out.t = dx * tr.tx[best] + dz * tr.tz[best];
    out.d = dx * -tr.tz[best] + dz * tr.tx[best];
    return out;
  }

  /**
   * True if a disc of radius r at (x, z) touches anything of the race road
   * at ground level: carriageway, footpaths, the opposite carriageway of a
   * divided road, or an earth-filled ramp. Under a flyover deck is free.
   */
  onRoad(x, z, r = 0) {
    const n = this.nearest(x, z, _near);
    if (!n || n.dist > CROSS.farWalkEnd + r + 2) return false;
    const tr = this.track;
    const i = n.i;
    if (tr.y[i] >= RAMP_SOLID_BELOW) return false;
    if (tr.roofed?.[i]) return false; // over an underpass's roof: a crossing road runs on it
    const d = n.d;
    if (Math.abs(d) < CROSS.walkEnd + r) return true;
    if (tr.divided?.[i] && d > 0 && d < CROSS.farWalkEnd + r) return true;
    return false;
  }
}
const _near = {};
const NONE = [];

/**
 * Real side streets and parks from the track's map data: every street
 * (lanes only where the map is near real scale) as an asphalt strip that
 * stops at the race road's footpath, and parks / water as ground patches
 * with trees. Marks the occupancy grid so the city builds between them.
 */
export function buildStreets(world) {
  const { track, occ, mats } = world;
  const geo = track.geo;
  if (!geo) return null;
  world.trackGrid ||= new TrackGrid(track);
  const grid = world.trackGrid;
  const scale = track.layout.geo.scale;
  const bb = track.layout.cityBounds;
  const reach = 160; // metres past the city bounds (inside the fog anyway)
  const inCity = (x, z) => x > bb.minX - reach && x < bb.maxX + reach && z > bb.minZ - reach && z < bb.maxZ + reach;
  // at a strong reduction the lanes would be a few metres apart: leave them out
  const maxCls = scale >= 0.7 ? 4 : scale >= 0.3 ? 3 : 2;
  // (a big map of streets, Mumbai's: bigger chunks, fewer draws; other cities as they were)
  const cb = new ChunkedBuilder(track.layout.streetChunk || 160);
  const rnd = mulberry32(911);
  world.treeRequests = world.treeRequests || [];

  // ---------------------------------------------------------------- streets
  const STEP = 2;
  // (a city whose side streets are drawn whole, env.sideWalks: a footpath and a kerb along each
  // side, joined to the race road's at the corners; the carriageways noted to keep them off)
  const walks = !!track.layout.env?.sideWalks;
  const carriage = walks ? new Occupancy(bb.minX - reach, bb.minZ - reach, bb.maxX + reach, bb.maxZ + reach, 1) : null;
  const segs = [];
  const lay = walks ? new Strip((B, a, b, c, d, y, v0, v1) => B.quad([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]], [0.2, v0, 0.8, v0, 0.8, v1, 0.2, v1], WHITE)) : null;
  // (every piece laid, its footpaths with it, for whoever paves up to them: world/gurugramStreet.js)
  // (the roads that leave the lap first: world/gurugramRoads.js)
  const laid = world.real ? (world.laidStreets = [...(world.real.laid || [])]) : null;
  // (occupancy 3 and up: landmarks, temples, hoardings, already standing there)
  const blocked = (x, z, half) => grid.onRoad(x, z, half) || (world.highwayY && world.highwayY(x, z) !== null) || occ.get(x, z) >= 3;
  let nth = 0;
  for (const road of geo.roads) {
    // (a city that builds its flyovers up off the map, layout.mapBridges: Bengaluru's Domlur flyover, world/bengaluru.js)
    if (road.cls > maxCls || road.tunnel || (road.bridge && track.layout.mapBridges)) continue;
    const w = streetWidth(track.layout, road);
    const half = w / 2;
    // (each a few millimetres over or under the next: two of one class crossing at one height flickered)
    const y = STREET_Y[road.cls] + (walks ? 0 : (nth++ % 5) * 0.003);
    // resample the polyline every STEP metres
    const P = road.pts;
    const S = [];
    for (let k = 0; k + 3 < P.length; k += 2) {
      const ax = P[k];
      const az = P[k + 1];
      const bx = P[k + 2];
      const bz = P[k + 3];
      const L = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.round(L / STEP));
      for (let s = 0; s < n; s++) S.push([ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n]);
    }
    if (P.length >= 2) S.push([P[P.length - 2], P[P.length - 1]]);
    if (S.length < 2) continue;
    const ok = S.map(([x, z]) => inCity(x, z) && !blocked(x, z, half));
    let along = 0;
    for (let k = 0; k < S.length - 1; k++) {
      const [ax, az] = S[k];
      const [bx, bz] = S[k + 1];
      const L = Math.hypot(bx - ax, bz - az);
      along += L;
      if (!ok[k] || !ok[k + 1] || L < 1e-3) continue;
      // right-hand normals at both ends (mitred with the neighbours)
      const nrm = (j) => {
        const p0 = S[Math.max(0, j - 1)];
        const p1 = S[Math.min(S.length - 1, j + 1)];
        const tx = p1[0] - p0[0];
        const tz = p1[1] - p0[1];
        const l = Math.hypot(tx, tz) || 1;
        return [-tz / l, tx / l];
      };
      const [rax, raz] = nrm(k);
      const [rbx, rbz] = nrm(k + 1);
      const v0 = (along - L) / 12;
      const v1 = along / 12;
      if (lay) lay.add(cb.get(ax, az, 'street'), [ax - rax * half, az - raz * half], [ax + rax * half, az + raz * half], [bx + rbx * half, bz + rbz * half], [bx - rbx * half, bz - rbz * half], y, v0, v1);
      else cb.get(ax, az, 'street').quad(
        [ax - rax * half, y, az - raz * half],
        [ax + rax * half, y, az + raz * half],
        [bx + rbx * half, y, bz + rbz * half],
        [bx - rbx * half, y, bz - rbz * half],
        [0.2, v0, 0.8, v0, 0.8, v1, 0.2, v1],
        WHITE,
      );
      occ.markRect((ax + bx) / 2, (az + bz) / 2, walks ? w + 2 * SIDE_WALK + 1 : w + 3, L + 0.5, Math.atan2(bx - ax, bz - az), 2);
      laid?.push([ax, az, bx, bz, half + (walks ? SIDE_WALK : 0)]);
      if (walks) {
        // (a metre narrower than it is: the grid's 1 m cells would otherwise reach out over its own footpaths)
        carriage.markRect((ax + bx) / 2, (az + bz) / 2, Math.max(1, w - 1.2), L + 0.6, Math.atan2(bx - ax, bz - az), 1);
        segs.push([ax, az, bx, bz, rax, raz, rbx, rbz, half, y]);
      }
    }
  }
  lay?.flush();
  if (walks) sideWalks(world, cb, segs, carriage, inCity);

  // ------------------------------------------------------- parks and water
  const inside = (pts, x, z) => {
    let c = false;
    for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
      const xi = pts[i];
      const zi = pts[i + 1];
      const xj = pts[j];
      const zj = pts[j + 1];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  let water = null; // (its material, once there is some)
  const ponds = new Map(mapWaters(world).map(({ g, P }) => [g, P]));
  for (const g of geo.green) {
    const wet = g.kind === 'water', P = wet ? ponds.get(g) : g.pts;
    if (!P) continue; // (Bandung's river, Bangkok's canal: in channels of their own)
    const n = P.length / 2;
    if (n < 3) continue;
    let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = 0; k < n; k++) {
      x0 = Math.min(x0, P[k * 2]);
      x1 = Math.max(x1, P[k * 2]);
      z0 = Math.min(z0, P[k * 2 + 1]);
      z1 = Math.max(z1, P[k * 2 + 1]);
    }
    if (x1 < bb.minX - reach || x0 > bb.maxX + reach || z1 < bb.minZ - reach || z0 > bb.maxZ + reach) continue;
    if ((x1 - x0) * (z1 - z0) < 60) continue; // too small to see
    const contour = [];
    for (let k = 0; k < n; k++) contour.push(new THREE.Vector2(P[k * 2], P[k * 2 + 1]));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    const key = wet ? 'water' : 'grass';
    if (wet) {
      water ||= stillWater(world, 'pond', { body: '#4d5a40', bank: 0.3 });
      const [col, side] = EDGE[track.layout.city] || EDGE.other;
      coping(P, (x, z) => cb.get(x, z, 'kerb'), { top: 0.3, y0: -0.12, w: 0.6, col, side, skip: (x, z) => occ.get(x, z) === 2 || grid.onRoad(x, z, 1) });
    }
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const b = cb.get(cx, cz, key);
    const y = wet ? 0 : PARK_Y; // (a pond a hand over the grass round it, under any street that crosses it)
    for (const [a, c, d] of tris) {
      const pa = contour[a];
      const pc = contour[c];
      const pd = contour[d];
      // face up: seen from above (+z pointing down the screen) that is a
      // negative signed area in (x, z)
      const area = (pc.x - pa.x) * (pd.y - pa.y) - (pd.x - pa.x) * (pc.y - pa.y);
      const [p1, p2] = area < 0 ? [pc, pd] : [pd, pc];
      b.quad([pa.x, y, pa.y], [p1.x, y, p1.y], [p2.x, y, p2.y], [p2.x, y, p2.y], [pa.x / 4, pa.y / 4, p1.x / 4, p1.y / 4, p2.x / 4, p2.y / 4, p2.x / 4, p2.y / 4], WHITE, [0, 1, 0]);
    }
    // keep buildings out, and plant the park (env.parkTrees 'none': the layout plants its own)
    const plant = track.layout.env?.parkTrees !== 'none';
    // (all of a canal, narrow as it is: the lawns beside it stop at its edge, gurugramStreet.js verges)
    if (wet) for (let z = z0 + 1; z < z1; z += 2) for (let x = x0 + 1; x < x1; x += 2) if (inside(P, x, z) && occ.get(x, z) < 3) occ.markCircle(x, z, 1.4, 1);
    const step = 6;
    for (let z = z0 + step / 2; z < z1; z += step) {
      for (let x = x0 + step / 2; x < x1; x += step) {
        if (!inside(P, x, z)) continue;
        if (occ.get(x, z) >= 3) continue;
        occ.markCircle(x, z, 3.5, 1);
        if (wet || !plant || rnd() > 0.32) continue;
        const tx = x + (rnd() - 0.5) * 4;
        const tz = z + (rnd() - 0.5) * 4;
        if (!inCity(tx, tz) || grid.onRoad(tx, tz, 3)) continue;
        world.treeRequests.push({ x: tx, z: tz, type: rnd() < 0.2 ? 'peepal' : rnd() < 0.5 ? 'ashoka' : 'round' });
      }
    }
  }

  const group = new THREE.Group();
  group.name = 'streets';
  cb.build(group, { street: mats.roadOld, grass: mats.grass, water: water || mats.plain, walk: mats.paver, kerb: mats.plain });
  group.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true;
  });
  return group;
}

/**
 * A flat strip laid piece by piece (a, b: its two edges where the piece starts; c, d: b's and a's
 * where it ends): the pieces that run on from each other in one straight line, to the centimetre,
 * come out as one, emit(B, a, b, c, d, ...rest), rest the first piece's but its last number, which
 * is the last piece's. A town of side streets cut every 2 m was 130,000 triangles of flat road.
 */
class Strip {
  constructor(emit) {
    this.emit = emit;
    this.q = null;
  }
  add(B, a, b, c, d, ...rest) {
    const q = this.q, same = (p, r) => Math.abs(p[0] - r[0]) < 1e-3 && Math.abs(p[1] - r[1]) < 1e-3;
    if (q && q.B === B && q.y === rest[0] && same(q.d, a) && same(q.c, b) && q.mid.length < 60) {
      // (every join there has been must still lie on the longer line)
      const off = (p, from, to) => {
        const x = to[0] - from[0], z = to[1] - from[1];
        return Math.abs((p[0] - from[0]) * z - (p[1] - from[1]) * x) / (Math.hypot(x, z) || 1);
      };
      q.mid.push([a, b]);
      if (q.mid.every(([l, r]) => off(l, q.a, d) < 0.01 && off(r, q.b, c) < 0.01)) {
        q.c = c;
        q.d = d;
        q.rest[q.rest.length - 1] = rest[rest.length - 1];
        return;
      }
    }
    this.flush();
    this.q = { B, a, b, c, d, y: rest[0], rest, mid: [] };
  }
  flush() {
    const q = this.q;
    if (q) this.emit(q.B, q.a, q.b, q.c, q.d, ...q.rest);
    this.q = null;
  }
}

/**
 * A side street's footpaths (env.sideWalks): along both sides of each piece of its carriageway, a
 * paved strip SIDE_WALK wide up on a kerb, where it is free: not on another street's carriageway
 * (a crossing's corners stay open), not in a building, not on the race road. In a side street's
 * mouth the race road's footpath is opened up, and there the street's footpaths run on to the race
 * road's kerb, so the corners join; the barriers across the mouth stand in front of them.
 */
const _wn = {};
function sideWalks(world, cb, segs, carriage, inCity) {
  const { track, occ } = world;
  const grid = world.trackGrid;
  const free = (x, z) => {
    if (!inCity(x, z) || carriage.get(x, z) === 1 || occ.get(x, z) >= 3) return false;
    const n = grid.nearest(x, z, _wn);
    if (!n || n.dist > CROSS.farWalkEnd + 6) return true;
    if (track.y[n.i] >= RAMP_SOLID_BELOW) return true;
    if (track.divided?.[n.i] && n.d > 0 && n.d < CROSS.farWalkEnd + 0.3) return false;
    const d = Math.abs(n.d);
    const kerb = Math.abs(track.warpD ? track.warpD(n.i, CROSS.HW + CROSS.CURB) : CROSS.HW + CROSS.CURB);
    const walkEnd = Math.abs(track.warpD ? track.warpD(n.i, CROSS.walkEnd) : CROSS.walkEnd);
    if (d < kerb + 0.08) return false;
    if (d < walkEnd + 0.05) return !!(track.mouth?.[n.i] & (n.d < 0 ? 1 : 2));
    return true;
  };
  // (each side's strip: the paving, the kerb's face towards the street, the edge's towards the yard beyond)
  const P3 = (p, h) => [p[0], h, p[1]];
  const uv = (...ps) => ps.flatMap((p) => [p[0] / 2, p[1] / 2]);
  const lay = (sg) => new Strip(({ walk, kerb }, I0, O0, O1, I1, top, y) => {
    // (wound to face up: the way the carriageway's quad is)
    if (sg > 0) walk.quad(P3(I0, top), P3(O0, top), P3(O1, top), P3(I1, top), uv(I0, O0, O1, I1), WHITE, [0, 1, 0]);
    else walk.quad(P3(O0, top), P3(I0, top), P3(I1, top), P3(O1, top), uv(O0, I0, I1, O1), WHITE, [0, 1, 0]);
    const ox = O0[0] - I0[0], oz = O0[1] - I0[1], l = Math.hypot(ox, oz) || 1;
    vquad(kerb, I0, I1, y - 0.02, top, -ox / l, -oz / l);
    vquad(kerb, O0, O1, y - 0.04, top, ox / l, oz / l);
  });
  const strips = { 1: lay(1), [-1]: lay(-1) }, pairs = new Map();
  const into = (x, z) => {
    const walk = cb.get(x, z, 'walk');
    if (!pairs.has(walk)) pairs.set(walk, { walk, kerb: cb.get(x, z, 'kerb') });
    return pairs.get(walk);
  };
  for (const [ax, az, bx, bz, rax, raz, rbx, rbz, half, y] of segs) {
    const top = Math.max(y + 0.14, 0.2);
    for (const sg of [-1, 1]) {
      const at = (t, off) => {
        const rx = rax + (rbx - rax) * t, rz = raz + (rbz - raz) * t;
        return [ax + (bx - ax) * t + rx * sg * off, az + (bz - az) * t + rz * sg * off];
      };
      // (its middle and both its edges must be free)
      const ok = (t) => [half + 0.7, half + SIDE_WALK * 0.5, half + SIDE_WALK - 0.3].every((o) => free(...at(t, o)));
      const T = [0, 0.25, 0.5, 0.75, 1];
      const F = T.map(ok);
      // the longest free run of the samples, its ends found closer by halving
      let best = null;
      for (let k = 0; k < T.length; k++) {
        if (!F[k]) continue;
        let e = k;
        while (e + 1 < T.length && F[e + 1]) e++;
        if (!best || e - k > best[1] - best[0]) best = [k, e];
        k = e;
      }
      if (!best) continue;
      const edge = (inT, outT) => {
        let a = inT, b = outT;
        for (let it = 0; it < 4; it++) {
          const m = (a + b) / 2;
          if (ok(m)) a = m;
          else b = m;
        }
        return a;
      };
      const t0 = best[0] > 0 ? edge(T[best[0]], T[best[0] - 1]) : 0;
      const t1 = best[1] < T.length - 1 ? edge(T[best[1]], T[best[1] + 1]) : 1;
      if (t1 - t0 < 0.08) continue;
      const I0 = at(t0, half), I1 = at(t1, half), O0 = at(t0, half + SIDE_WALK), O1 = at(t1, half + SIDE_WALK);
      const B = into(ax, az), K = B.kerb;
      strips[sg].add(B, I0, O0, O1, I1, top, y);
      // (where it stops short: a face across its end)
      const tx = bx - ax, tz = bz - az, tl = Math.hypot(tx, tz) || 1;
      if (t0 > 0.001) vquad(K, I0, O0, y - 0.02, top, -tx / tl, -tz / tl);
      if (t1 < 0.999) vquad(K, I1, O1, y - 0.02, top, tx / tl, tz / tl);
    }
  }
  strips[1].flush();
  strips[-1].flush();
}

/** A vertical face from p to q (x, z), y0 up to y1, wound to face (nx, nz). */
function vquad(B, p, q, y0, y1, nx, nz) {
  const tx = q[0] - p[0], tz = q[1] - p[1];
  const L = Math.hypot(tx, tz);
  if (L < 1e-3) return;
  const [a, b] = -tz * nx + tx * nz >= 0 ? [p, q] : [q, p];
  B.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [0, 0, L / 2, 0, L / 2, 0.1, 0, 0.1], KERB_FACE, [nx, 0, nz]);
}
