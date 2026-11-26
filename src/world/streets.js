import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { streetWidth } from '../track/geoData.js';
import { CROSS, RAMP_SOLID_BELOW } from '../track/roadMesh.js';
import { mulberry32 } from './textures.js';

const C = (h) => new THREE.Color(h);
const WHITE = C('#ffffff');
const WATER = C('#6fa8c8');
// side streets sit just above the ground plane; bigger roads on top where they cross
const STREET_Y = [0.1, 0.08, 0.06, 0.04, 0.02];
const PARK_Y = -0.05; // under the race road and the footpaths, over the ground plane

/**
 * Nearest-track-sample lookups on a coarse grid, for "is this point on the
 * race road?" tests over thousands of map points.
 */
export class TrackGrid {
  constructor(track, cell = 24) {
    this.track = track;
    this.cell = cell;
    this.cells = new Map();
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
    let best = -1;
    let bd = Infinity;
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        const list = this.cells.get(this._key(ci + di, cj + dj));
        if (!list) continue;
        for (const i of list) {
          const d2 = (tr.x[i] - x) ** 2 + (tr.z[i] - z) ** 2;
          if (d2 < bd) [bd, best] = [d2, i];
        }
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
  // (occupancy 3 and up: landmarks, temples, hoardings, already standing there)
  const blocked = (x, z, half) => grid.onRoad(x, z, half) || (world.highwayY && world.highwayY(x, z) !== null) || occ.get(x, z) >= 3;
  for (const road of geo.roads) {
    // (a city that builds its flyovers up off the map, layout.mapBridges: Bengaluru's Domlur flyover, world/bengaluru.js)
    if (road.cls > maxCls || road.tunnel || (road.bridge && track.layout.mapBridges)) continue;
    const w = streetWidth(track.layout, road);
    const half = w / 2;
    const y = STREET_Y[road.cls];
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
      cb.get(ax, az, 'street').quad(
        [ax - rax * half, y, az - raz * half],
        [ax + rax * half, y, az + raz * half],
        [bx + rbx * half, y, bz + rbz * half],
        [bx - rbx * half, y, bz - rbz * half],
        [0.2, v0, 0.8, v0, 0.8, v1, 0.2, v1],
        WHITE,
      );
      occ.markRect((ax + bx) / 2, (az + bz) / 2, w + 3, L + 0.5, Math.atan2(bx - ax, bz - az), 2);
    }
  }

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
  for (const g of geo.green) {
    const P = g.pts;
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
    const water = g.kind === 'water';
    const key = water ? 'water' : 'grass';
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const b = cb.get(cx, cz, key);
    const y = water ? PARK_Y + 0.01 : PARK_Y;
    for (const [a, c, d] of tris) {
      const pa = contour[a];
      const pc = contour[c];
      const pd = contour[d];
      // face up: seen from above (+z pointing down the screen) that is a
      // negative signed area in (x, z)
      const area = (pc.x - pa.x) * (pd.y - pa.y) - (pd.x - pa.x) * (pc.y - pa.y);
      const [p1, p2] = area < 0 ? [pc, pd] : [pd, pc];
      b.quad([pa.x, y, pa.y], [p1.x, y, p1.y], [p2.x, y, p2.y], [p2.x, y, p2.y], [pa.x / 4, pa.y / 4, p1.x / 4, p1.y / 4, p2.x / 4, p2.y / 4, p2.x / 4, p2.y / 4], water ? WATER : WHITE, [0, 1, 0]);
    }
    // keep buildings out, and plant the park (env.parkTrees 'none': the layout plants its own)
    const plant = track.layout.env?.parkTrees !== 'none';
    const step = 6;
    for (let z = z0 + step / 2; z < z1; z += step) {
      for (let x = x0 + step / 2; x < x1; x += step) {
        if (!inside(P, x, z)) continue;
        if (occ.get(x, z) >= 3) continue;
        occ.markCircle(x, z, 3.5, 1);
        if (water || !plant || rnd() > 0.32) continue;
        const tx = x + (rnd() - 0.5) * 4;
        const tz = z + (rnd() - 0.5) * 4;
        if (!inCity(tx, tz) || grid.onRoad(tx, tz, 3)) continue;
        world.treeRequests.push({ x: tx, z: tz, type: rnd() < 0.2 ? 'peepal' : rnd() < 0.5 ? 'ashoka' : 'round' });
      }
    }
  }

  const group = new THREE.Group();
  group.name = 'streets';
  cb.build(group, { street: mats.roadOld, grass: mats.grass, water: mats.plain });
  group.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true;
  });
  return group;
}
