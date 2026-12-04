import * as THREE from 'three';
import { ChunkedBuilder, GeoBuilder } from '../core/GeoBuilder.js';
import { ROAD_TEX_LENGTH } from './textures.js';
import { makeGlowPoints } from './props.js';
import { LightPools } from './lightPools.js';
import { propInstances } from './hqAssets.js';

const C = (h) => new THREE.Color(h);
const CURB = 0.35;
const CURB_H = 0.22;
const GREEN_H = 0.26;
const METAL = C('#4a4a58');
const WHITE = C('#ffffff');

/**
 * Decorative expressway that is not part of the race (the NH-48 main lanes
 * between the two service roads the race uses). Two carriageways, a planted
 * central median with a crash barrier and double-arm lamps, and tree-lined
 * verges; it runs on past both U-turn flyovers to the edge of the map.
 * Also tells later passes where it is: world.noPier(x, z) keeps flyover
 * piers off its lanes and world.highwayY(x, z) gives its surface height.
 */
export function buildHighway(world) {
  const cfg = world.track.layout.highway;
  if (!cfg) return null;
  const { mats, occ } = world;
  const cw = cfg.carriageway;
  const m2 = cfg.median / 2;
  const laneIn = m2 + CURB; // inner edge of each carriageway
  const laneOut = laneIn + cw; // outer edge
  const half = laneOut + CURB + cfg.verge; // outer edge of the verge

  // ---- centreline: the axis, extended straight on at both ends
  const base = new THREE.CatmullRomCurve3(cfg.axis.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const len = base.getLength();
  const pts = base.getSpacedPoints(Math.ceil(len / 3));
  const t0 = base.getTangentAt(0);
  const t1 = base.getTangentAt(1);
  const head = [];
  for (let e = cfg.extend; e > 0; e -= 3) head.push(pts[0].clone().addScaledVector(t0, -e));
  const tail = [];
  for (let e = 3; e <= cfg.extend; e += 3) tail.push(pts[pts.length - 1].clone().addScaledVector(t1, e));
  const P = [...head, ...pts, ...tail];
  const n = P.length;
  const T = P.map((p, i) => new THREE.Vector3().subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).setY(0).normalize());
  const Nr = T.map((t) => new THREE.Vector3(-t.z, 0, t.x)); // right-hand normal
  const along = [0];
  for (let i = 1; i < n; i++) along.push(along[i - 1] + P[i].distanceTo(P[i - 1]));

  const cb = new ChunkedBuilder(160);
  const at = (i, d, y) => [P[i].x + Nr[i].x * d, y, P[i].z + Nr[i].z * d];
  const strip = (key, i, dA, dB, y, uvMode) => {
    const j = i + 1;
    const a = at(i, dA, y), b = at(i, dB, y), c = at(j, dB, y), d = at(j, dA, y);
    let uv;
    if (uvMode === 'road') {
      const v0 = along[i] / ROAD_TEX_LENGTH, v1 = along[j] / ROAD_TEX_LENGTH;
      uv = [0, v0, 1, v0, 1, v1, 0, v1];
    } else if (uvMode === 'curb') {
      const v0 = along[i] / 2, v1 = along[j] / 2;
      uv = [0, v0, 1, v0, 1, v1, 0, v1];
    } else {
      uv = [a[0] / 4, a[2] / 4, b[0] / 4, b[2] / 4, c[0] / 4, c[2] / 4, d[0] / 4, d[2] / 4];
    }
    cb.get(a[0], a[2], key).quad(a, b, c, d, uv, WHITE);
  };
  // kerb face at lateral d, facing +d (right) or -d
  const face = (i, d, facesRight) => {
    const j = i + 1;
    const v0 = along[i] / 2, v1 = along[j] / 2;
    const q = facesRight ? [at(i, d, 0), at(j, d, 0), at(j, d, CURB_H), at(i, d, CURB_H)] : [at(j, d, 0), at(i, d, 0), at(i, d, CURB_H), at(j, d, CURB_H)];
    cb.get(q[0][0], q[0][2], 'curb').quad(q[0], q[1], q[2], q[3], facesRight ? [0, v0, 0, v1, 1, v1, 1, v0] : [0, v1, 0, v0, 1, v0, 1, v1], WHITE);
  };

  for (let i = 0; i < n - 1; i++) {
    // central median: kerbs, grass, and a concrete crash barrier
    strip('grass', i, -m2, m2, GREEN_H, 'grass');
    for (const s of [-1, 1]) {
      const dIn = s * m2, dOut = s * laneIn;
      strip('curb', i, Math.min(dIn, dOut), Math.max(dIn, dOut), CURB_H, 'curb');
      face(i, dOut, s > 0);
      // carriageway
      strip('road', i, s > 0 ? laneIn : -laneOut, s > 0 ? laneOut : -laneIn, 0, 'road');
      // outer kerb + verge
      const k0 = s * laneOut, k1 = s * (laneOut + CURB);
      face(i, k0, s < 0);
      strip('curb', i, Math.min(k0, k1), Math.max(k0, k1), CURB_H, 'curb');
      strip('grass', i, s > 0 ? laneOut + CURB : -half, s > 0 ? half : -(laneOut + CURB), GREEN_H, 'grass');
    }
  }
  // jersey barrier along the median (the high-quality build: the real precast barrier, world.hq,
  // a 1.6 m unit after unit, one draw for all of them)
  const barrier = new GeoBuilder();
  const units = [];
  if (world.hq) {
    for (let i = 0, next = 0; i < n - 1; i++) {
      const L = along[i + 1] - along[i];
      for (; next < along[i + 1]; next += 1.6) {
        const t = (next - along[i]) / L;
        const x = P[i].x + (P[i + 1].x - P[i].x) * t, z = P[i].z + (P[i + 1].z - P[i].z) * t;
        units.push([x, GREEN_H, z, Math.atan2(T[i].x, T[i].z) + Math.PI / 2]);
      }
    }
  }
  for (let i = 0; !units.length && i < n - 1; i++) {
    const j = i + 1;
    for (const s of [-1, 1]) {
      const q = [at(i, s * 0.3, GREEN_H), at(j, s * 0.3, GREEN_H), at(j, s * 0.12, GREEN_H + 0.75), at(i, s * 0.12, GREEN_H + 0.75)];
      if (s < 0) barrier.quad(q[1], q[0], q[3], q[2], undefined, C('#d8d2c8'));
      else barrier.quad(q[0], q[1], q[2], q[3], undefined, C('#d8d2c8'));
    }
    barrier.quad(at(i, -0.12, GREEN_H + 0.75), at(i, 0.12, GREEN_H + 0.75), at(j, 0.12, GREEN_H + 0.75), at(j, -0.12, GREEN_H + 0.75), undefined, C('#ece6dc'));
  }

  // ---- lamps down the median, trees along the verges
  const glowPos = [];
  const glowCol = [];
  const lampCol = C('#ffd28a');
  const pools = new GeoBuilder();
  const lampHeads = [];
  // anything tall must stay out from under the race's flyovers
  for (let i = 4; i < n - 1; i += 12) {
    const p = P[i];
    if (world.clear.blocked(p.x, p.z, 0, GREEN_H + 11, 4.8)) continue;
    const nr = Nr[i];
    const ry = Math.atan2(T[i].x, T[i].z);
    cb.get(p.x, p.z, 'plain').box(p.x, GREEN_H + 5.4, p.z, 0.32, 10.8, 0.32, ry, METAL);
    for (const s of [-1, 1]) {
      const ax = p.x + nr.x * s * 2.2, az = p.z + nr.z * s * 2.2;
      cb.get(ax, az, 'plain').box(ax, GREEN_H + 10.7, az, 4.4, 0.14, 0.14, ry, METAL);
      const hx = p.x + nr.x * s * 4.3, hz = p.z + nr.z * s * 4.3;
      cb.get(hx, hz, 'lamp').box(hx, GREEN_H + 10.5, hz, 0.9, 0.16, 0.45, ry, WHITE);
      glowPos.push(hx, GREEN_H + 10.35, hz);
      glowCol.push(lampCol.r, lampCol.g, lampCol.b);
      lampHeads.push([hx, hz]);
    }
  }
  world.treeRequests = world.treeRequests || [];
  // (spaced out on the verges: the race can cross them, to and from the expressway's lanes)
  for (let i = 2; i < n; i += 5) {
    for (const s of [-1, 1]) {
      if (i % 2) continue;
      const d = s * (laneOut + CURB + cfg.verge * 0.5 + ((i * 7) % 5 - 2) * 0.15);
      const x = P[i].x + Nr[i].x * d, z = P[i].z + Nr[i].z * d;
      world.treeRequests.push({ x, z, type: (i + (s > 0 ? 1 : 0)) % 3 === 0 ? 'ashoka' : 'round' });
    }
    // clipped hedge in the median, either side of the barrier
    if (i % 2 === 0) for (const s of [-1, 1]) {
      const x = P[i].x + Nr[i].x * s * 0.95, z = P[i].z + Nr[i].z * s * 0.95;
      world.treeRequests.push({ x, z, type: 'bush', y: GREEN_H - 0.2 });
    }
  }

  // ---- keep the city off it, and tell later passes where it is
  for (let i = 0; i < n - 1; i += 2) {
    const mx = (P[i].x + P[Math.min(n - 1, i + 2)].x) / 2;
    const mz = (P[i].z + P[Math.min(n - 1, i + 2)].z) / 2;
    occ.markRect(mx, mz, half * 2 + 1, 7, Math.atan2(T[i].x, T[i].z), 1);
  }
  const nearest = (x, z) => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < n; i += 2) {
      const d2 = (P[i].x - x) ** 2 + (P[i].z - z) ** 2;
      if (d2 < bd) {
        bd = d2;
        best = i;
      }
    }
    return bd > (half + 30) ** 2 ? -1 : best;
  };
  const lateral = (x, z) => {
    const best = nearest(x, z);
    if (best < 0) return null;
    return (x - P[best].x) * Nr[best].x + (z - P[best].z) * Nr[best].z;
  };
  // lateral offset and right-hand normal of the nearest centreline point
  world.highwayFrame = (x, z) => {
    const best = nearest(x, z);
    if (best < 0) return null;
    return { d: (x - P[best].x) * Nr[best].x + (z - P[best].z) * Nr[best].z, nx: Nr[best].x, nz: Nr[best].z };
  };
  world.noPier = (x, z) => {
    const d = lateral(x, z);
    if (d === null) return false;
    const a = Math.abs(d);
    // piers stand on the median's centre line or out on the verges
    return a > 0.35 && a < laneOut + CURB + 1.4;
  };
  world.highwayY = (x, z) => {
    const d = lateral(x, z);
    if (d === null) return null;
    const a = Math.abs(d);
    if (a > half) return null;
    return a < m2 || a > laneOut + CURB ? GREEN_H : a < laneIn || a > laneOut ? CURB_H : 0;
  };

  const group = new THREE.Group();
  group.name = 'highway';
  cb.build(group, { road: mats.road, grass: mats.grass, curb: mats.curb, plain: mats.plain, lamp: mats.lamp }, new Set(['plain']));
  // (in 70 m blocks: a few km of them, only the blocks in view drawn)
  const bm = units.length ? propInstances(world.hq.barrier, units, 'barrier', true, 260) : barrier.toMesh(mats.plain, { castShadow: true, name: 'barrier' });
  if (bm) {
    bm.name = 'barrier';
    group.add(bm);
  }
  const lp = new LightPools(pools);
  for (const [hx, hz] of lampHeads) lp.onSurface(hx, hz, world.highwayY);
  const pm = pools.toMesh(mats.lightPool, { receiveShadow: false });
  if (pm) {
    pm.renderOrder = -1; // first of the see-through things: it multiplies what is behind it
    group.add(pm);
  }
  const glow = makeGlowPoints(glowPos, glowCol, 2.6, mats.tex.glow);
  group.add(glow);
  world.glowMaterials.push(glow.material);
  group.traverse((o) => {
    if (o.isMesh && o.name !== 'barrier') o.receiveShadow = true;
  });
  return group;
}
