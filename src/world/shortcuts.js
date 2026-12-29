import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { FACADE_TILE, mulberry32 } from './textures.js';
import { addSignQuad, SHOPS } from './signs.js';
import { CROSS } from '../track/roadMesh.js';
import { TrackGrid } from './streets.js';
import { GALI, LAWN } from '../track/Shortcut.js';
import { obbOverlap } from './occupancy.js';

const C = (h) => new THREE.Color(h);
const WHITE = C('#ffffff');
const DRAIN = C('#4f4b47');
const KERB = C('#c9c2b6');
const SLAB = ['#a39e93', '#969187', '#aba698', '#8e897f'].map(C);
const PLANAR = { paver: 2, grass: 4, tar: 6, setts: 2.4, dust: 5 }; // (laid by the world's own metres: so many to a repeat)
const WIRE = C('#26262a');
const POLE = C('#8d8f93');
const IRON = C('#2c2f33');
const GILT = C('#c8a24a');
const BULB = C('#fff2c8').multiplyScalar(1.6);
const TINTS = ['#e8b04a', '#d9785a', '#8fb7a8', '#e6d3a8', '#c96f7a', '#9fb4d6', '#f0c27a', '#b9c98a'].map(C);
const TARPS = ['#1e6fd9', '#e8501f', '#2e9d4f', '#f2b705', '#8e3bb8', '#d62839'].map(C);
const BIKES = ['#c62828', '#1f1f1f', '#e8e8e8', '#1565c0', '#6d4c41'].map(C);
const WASH = ['#e53935', '#fdd835', '#1e88e5', '#43a047', '#fb8c00', '#ffffff', '#8e24aa'].map(C);

const FRONT = GALI.front; // m from the lane's edge to the house fronts in a gali (drain + paving)
const WALK = LAWN.walk; // a lawn lane's footpaths
const LAWN_W = 22; // and the open lawn kept either side of it
const STEEL = C('#5f6670');
const DARK = C('#23262b');
const WOOD = C('#9a6a3a');
const WOOD_DARK = C('#6e4a28');
const HEAPS = [['#ff9a1f', '#ffb347'], ['#d62828', '#b71c1c'], ['#ffd23f', '#f2c14e'], ['#7cb342', '#558b2f']];
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const SIDEWAYS = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

/**
 * The shortcuts' lanes (see track/Shortcut.js), in one of two styles:
 *  - a village gali (def.houses): worn asphalt with open drains, a paved
 *    strip, and an unbroken row of narrow shop-houses down both sides, with
 *    awnings, scooters parked out front, electric poles with lamps, and
 *    wires and washing strung across (Gurugram's has its own houses and
 *    all that stands before them, gurugramGali.js: only the ground here);
 *  - a lane across open lawns: kerbs, footpaths, iron railings, heritage
 *    lamps and trees, with the lawn kept clear of buildings.
 * The race road's footpath opens for the lane at both ends (junctions.js).
 * The verge (the drain and paving, the footpaths) is lower than the race
 * road's footpath: an auto rides up onto it as far as the house fronts or
 * the railings (Shortcut.fitVerge), and everything standing there, the
 * electric poles and lamps, scooters, bins and carts, is a breakable.
 */
export function buildShortcuts(world) {
  const { track, occ, atlas, solids } = world;
  if (!track.shortcuts?.length) return null;
  const cb = new ChunkedBuilder(160);
  const rnd = mulberry32(4242);
  world.trackGrid ||= new TrackGrid(track);
  world.treeRequests ||= [];
  let shopIdx = 7;
  const near = {};
  /** One prop an auto can knock down (see Solids.begin): its looks, then its footprint. */
  const breakable = (spec, build, footprint) => {
    if (!solids) return build();
    solids.begin(spec);
    try {
      solids.quiet(build);
      for (const f of footprint) solids.offer(...f);
    } finally {
      solids.end();
    }
  };
  /** A frame at (x, z) whose local +z faces ry (local +x along the lane), y0 its ground. */
  const local = (x, z, ry, y0) => {
    const c = Math.cos(ry);
    const sn = Math.sin(ry);
    const W = (lx, lz) => [x + lx * c + lz * sn, z - lx * sn + lz * c];
    const q = new THREE.Quaternion();
    return {
      box(key, lx, y, lz, sx, sy, sz, col) {
        const [wx, wz] = W(lx, lz);
        cb.get(wx, wz, key).box(wx, y0 + y, wz, sx, sy, sz, ry, col);
      },
      geo(key, geom, lx, y, lz, col, tilt = null) {
        const [wx, wz] = W(lx, lz);
        q.setFromAxisAngle(UP, ry);
        if (tilt) q.multiply(tilt);
        cb.get(wx, wz, key).addGeometry(geom, new THREE.Matrix4().compose(new THREE.Vector3(wx, y0 + y, wz), q, ONE), col);
      },
    };
  };
  const binGeo = new THREE.CylinderGeometry(0.24, 0.21, 0.62, 10);
  const lidGeo = new THREE.CylinderGeometry(0.255, 0.255, 0.06, 10);
  const fruitGeo = new THREE.IcosahedronGeometry(0.1, 0);
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.06, 14);
  const smallWheel = new THREE.CylinderGeometry(0.26, 0.26, 0.05, 12);
  const brollyGeo = new THREE.ConeGeometry(0.85, 0.34, 8);
  /** Twin bins on a steel frame (green wet, blue dry), as on the race road's footpaths. */
  const bins = (x, z, ry, y0) => {
    const L = local(x, z, ry, y0);
    breakable({ kind: 'bin', mat: 'plastic', strength: 2.2, mass: 0.07, x, y: y0, z, ry, colors: [C('#2e9e4f'), C('#2f6fd6'), C('#d9d4c8')] }, () => {
      for (const sx of [-0.62, 0.62]) L.box('plain', sx, 0.5, 0, 0.06, 1.0, 0.06, STEEL);
      L.box('plain', 0, 0.92, 0, 1.3, 0.06, 0.06, STEEL);
      for (const [lx, col] of [[-0.32, '#2e9e4f'], [0.32, '#2f6fd6']]) {
        L.geo('plain', binGeo, lx, 0.55, 0, C(col));
        L.geo('plain', lidGeo, lx, 0.89, 0, DARK);
      }
    }, [[x, z, 0.66, 0.28, ry, y0, y0 + 0.95, false, 'plastic']]);
  };
  /** A fruit thela: a wooden cart on two big wheels, heaped with fruit. */
  const thela = (x, z, ry, y0) => {
    const L = local(x, z, ry, y0);
    const heaps = [HEAPS[Math.floor(rnd() * 4)], HEAPS[Math.floor(rnd() * 4)]];
    breakable({ kind: 'cart', mat: 'wood', strength: 3.5, mass: 0.22, x, y: y0, z, ry, colors: [WOOD, WOOD_DARK], fruit: heaps.flat().map(C) }, () => {
      L.box('plain', 0, 0.86, 0, 1.9, 0.08, 1.0, WOOD);
      for (const lz of [-0.48, 0.48]) L.box('plain', 0, 0.95, lz, 1.9, 0.12, 0.04, WOOD_DARK);
      for (const lx of [-0.93, 0.93]) L.box('plain', lx, 0.95, 0, 0.04, 0.12, 1.0, WOOD_DARK);
      for (const lz of [-0.3, 0.3]) L.box('plain', 1.25, 0.82, lz, 0.6, 0.04, 0.04, WOOD_DARK);
      for (const lz of [-0.56, 0.56]) L.geo('plain', wheelGeo, 0, 0.38, lz, DARK, SIDEWAYS);
      for (const lx of [-0.85, 0.85]) L.box('plain', lx, 0.42, 0, 0.06, 0.84, 0.06, WOOD_DARK);
      heaps.forEach((cols, h) => {
        const cx = h ? 0.45 : -0.45;
        for (let layer = 0; layer < 3; layer++) {
          const r = 0.34 - layer * 0.11;
          const n = layer === 2 ? 1 : 7 - layer * 3;
          for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2 + layer;
            L.geo('plain', fruitGeo, cx + Math.cos(a) * r * (layer === 2 ? 0 : 1), 0.98 + layer * 0.13, Math.sin(a) * r * (layer === 2 ? 0 : 0.9), C(cols[k % 2]));
          }
        }
      });
    }, [[x, z, 1.0, 0.56, ry, y0, y0 + 1.3, false, 'wood']]);
  };
  /** An ice-cream cart, as on the lawns by the Red Fort: a white box on three wheels under a parasol. */
  const iceCream = (x, z, ry, y0) => {
    const L = local(x, z, ry, y0);
    const trim = rnd() < 0.5 ? C('#d62828') : C('#1e6fd9');
    breakable({ kind: 'cart', mat: 'metal', strength: 3, mass: 0.16, x, y: y0, z, ry, colors: [C('#f4f1ea'), trim, DARK] }, () => {
      L.box('plain', 0, 0.78, 0, 1.3, 0.72, 0.78, C('#f4f1ea'));
      L.box('plain', 0, 0.9, 0.4, 1.32, 0.16, 0.02, trim);
      L.box('plain', 0, 1.16, 0, 1.36, 0.05, 0.82, trim);
      for (const lz of [-0.42, 0.42]) L.geo('plain', smallWheel, -0.4, 0.26, lz, DARK, SIDEWAYS);
      L.geo('plain', smallWheel, 0.95, 0.26, 0, DARK, SIDEWAYS);
      L.box('plain', 0.8, 0.5, 0, 0.5, 0.04, 0.04, STEEL);
      L.box('plain', -0.55, 1.75, 0, 0.04, 1.2, 0.04, STEEL);
      L.geo('plain', brollyGeo, -0.55, 2.4, 0, trim);
    }, [[x, z, 0.75, 0.45, ry, y0, y0 + 1.2, false, 'metal']]);
  };
  // on the race road (its carriageway and footpaths, plus r)?
  const onRoad = (x, z, r = 0) => {
    const n = world.trackGrid.nearest(x, z, near);
    return !!n && Math.abs(n.d) < CROSS.walkEnd + r;
  };
  // on the race road's carriageway or its kerb (nothing of a lane's may stand there: where a
  // lane leaves at a shallow angle, the footpath on that side would run out across the lanes)
  const onCarriage = (x, z) => onRoad(x, z, -CROSS.WALK + 0.45);

  for (const sc of track.shortcuts) {
    const hw = sc.halfWidth;
    const N = sc.N;
    const gali = !!sc.def.houses;
    const own = gali && !!world.real;
    const R = (k) => [-sc.tz[k], sc.tx[k]];
    const P = (k, d) => [sc.x[k] - sc.tz[k] * d, sc.z[k] + sc.tx[k] * d];
    const off = (k) => onRoad(sc.x[k], sc.z[k], -CROSS.WALK); // (this bit of the lane is the race road's own)
    // how far out from the lane's centre, up to dMax, its side stays off the race road at sample k
    const reach = (k, side, dMax) => {
      for (let d = hw; d < dMax; d += 0.25) {
        if (onCarriage(...P(k, side * d))) return Math.max(hw, d - 0.25);
      }
      return dMax;
    };
    // the verge an auto can ride up onto, out to the house fronts or the railings,
    // never across the race road's kerb (and only the asphalt at the lane's ends)
    sc.fitVerge((k, side) => (off(k) ? hw : reach(k, side, hw + sc.verge)));
    // a strip of the lane's cross-section between d0 < d1, at height y (d0n, d1n: at sample k + 1, if different)
    const strip = (key, k, d0, d1, y, col, uv = null, d0n = d0, d1n = d1) => {
      const [ax, az] = P(k, d0);
      const [bx, bz] = P(k, d1);
      const [cx, cz] = P(k + 1, d1n);
      const [dx, dz] = P(k + 1, d0n);
      const sc2 = PLANAR[key] || 0;
      // (the tar's cracks laid askew: along the lane the same one came back every few metres)
      const [cu, su] = key === 'tar' ? [0.79 / sc2, 0.61 / sc2] : [1 / sc2, 0];
      const UV = uv || (sc2 ? [[ax, az], [bx, bz], [cx, cz], [dx, dz]].flatMap(([x, z]) => [x * cu + z * su, z * cu - x * su]) : [0, 0, 1, 0, 1, 1, 0, 1]);
      cb.get(ax, az, key).quad([ax, y, az], [bx, y, bz], [cx, y, cz], [dx, y, dz], UV, col);
    };
    // a vertical face along the lane at d, from y0 to y1 (facing +d if out)
    const face = (key, k, d, y0, y1, out, col, dn = d) => {
      const [ax, az] = P(k, d);
      const [bx, bz] = P(k + 1, dn);
      const q = out ? [[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]] : [[bx, y0, bz], [ax, y0, az], [ax, y1, az], [bx, y1, bz]];
      cb.get(ax, az, key).quad(q[0], q[1], q[2], q[3], [0, 0, 1, 0, 1, 1, 0, 1], col);
    };

    // a stone over the drain, from f to g of the metre after sample k
    const slab = (k, side, f, g, col) => {
      const at = (d, t) => {
        const a = P(k, side * d);
        const b = P(k + 1, side * d);
        return [a[0] + (b[0] - a[0]) * t, 0.05, a[1] + (b[1] - a[1]) * t];
      };
      const [n, m] = side < 0 ? [hw + 0.55, hw] : [hw, hw + 0.55];
      cb.get(sc.x[k], sc.z[k], 'plain').quad(at(n, f), at(m, f), at(m, g), at(n, g), [0, 0, 1, 0, 1, 1, 0, 1], col);
    };

    // ---- the lane's surface and edges
    for (let k = 0; k < N - 1; k++) {
      if (off(k) || off(k + 1)) continue;
      const v0 = (k * sc.ds) / 12;
      const v1 = ((k + 1) * sc.ds) / 12;
      if (own) strip('tar', k, -hw - 0.12, hw + 0.12, 0.03, WHITE); // (on in under the drain's stones: the grass showed in the step between them)
      else strip('street', k, -hw, hw, 0.03, WHITE, [0.2, v0, 0.8, v0, 0.8, v1, 0.2, v1]);
      for (const side of [-1, 1]) {
        // a band of this side from a to b out from the centre, cut back where it would reach the race road
        const dMax = gali ? hw + FRONT + 0.2 : hw + WALK;
        const r0 = reach(k, side, dMax);
        const r1 = reach(k + 1, side, dMax);
        const band = (key, a, b, y, col, uv = null) => {
          const a0 = Math.min(a, r0);
          const b0 = Math.min(b, r0);
          const a1 = Math.min(a, r1);
          const b1 = Math.min(b, r1);
          if (b0 - a0 <= 0 && b1 - a1 <= 0) return;
          if (side < 0) strip(key, k, -b0, -a0, y, col, uv, -b1, -a1);
          else strip(key, k, a0, b0, y, col, uv, a1, b1);
        };
        if (own) {
          // the drain under its slabs, a joint between every two, one gone here and there; interlocking
          // pavers up to the houses, and packed earth where one stands back from the line
          const q = ((k * 37 + (side > 0 ? 11 : 0)) % 23) / 23;
          if (r0 >= hw + 0.55 && r1 >= hw + 0.55) {
            slab(k, side, 0, 0.95, q > 0.93 ? DRAIN : SLAB[Math.floor(q * 40) % 4]);
            slab(k, side, 0.95, 1, DRAIN);
          } else band('plain', hw, hw + 0.55, 0.05, SLAB[0]);
          band('setts', hw + 0.55, hw + FRONT + 0.2, 0.14, WHITE);
          if (r0 >= hw + 0.55 && r1 >= hw + 0.55) face('plain', k, side * (hw + 0.55), 0.03, 0.14, side < 0, KERB);
          if (r0 >= dMax && r1 >= dMax) strip('dust', k, ...(side < 0 ? [-(hw + FRONT + 3.4), -(hw + FRONT + 0.2)] : [hw + FRONT + 0.2, hw + FRONT + 3.4]), 0.06, WHITE);
        } else if (gali) {
          band('plain', hw, hw + 0.55, 0.05, DRAIN); // open drain
          band('paver', hw + 0.55, hw + FRONT + 0.2, 0.14, WHITE); // paving up to the shops
          if (r0 >= hw + 0.55 && r1 >= hw + 0.55) face('plain', k, side * (hw + 0.55), 0.03, 0.14, side < 0, KERB);
        } else {
          const cv0 = (k * sc.ds) / 2;
          const cv1 = ((k + 1) * sc.ds) / 2;
          if (r0 > hw || r1 > hw) face('curb', k, side * hw, 0.03, 0.22, side < 0, WHITE);
          band('curb', hw, hw + 0.3, 0.22, WHITE, [0, cv0, 1, cv0, 1, cv1, 0, cv1]);
          band('paver', hw + 0.3, hw + WALK, 0.22, WHITE);
          // (its outer edge: where it's cut back, along the race road)
          if (r0 > hw || r1 > hw) face('plain', k, side * r0, -0.1, 0.22, side > 0, KERB, side * r1);
          // the lawn either side
          if (r0 >= dMax && r1 >= dMax) strip('grass', k, ...(side < 0 ? [-(hw + WALK + LAWN_W), -(hw + WALK)] : [hw + WALK, hw + WALK + LAWN_W]), -0.05, WHITE, null);
        }
      }
    }

    // ---- houses (a gali): unbroken frontage down both sides
    const verge = []; // [x, z, r]: what stands on the verge (poles, scooters, bins, carts)
    const placed = []; // [x, z, w, d, ry] of this lane's houses (checked exactly, not on the coarse grid)
    const overlaps = (x, z, w, d, ry) => placed.some((p) => obbOverlap(x, z, w, d, ry, ...p));
    const clearOfLane = (x, z, w, d, ry, kk) => {
      // every corner and the front edge's middle stay off the lane and its paving
      const c = Math.cos(ry);
      const s = Math.sin(ry);
      const pr = {};
      for (const [lx, lz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, d / 2]]) {
        sc.project(x + lx * c + lz * s, z - lx * s + lz * c, pr, kk);
        if (!pr.past && Math.abs(pr.d) < hw + FRONT - 0.05) return false;
      }
      return true;
    };
    for (const side of gali && !own ? [-1, 1] : []) {
      let k = 2;
      while (k < N - 2) {
        let w = 4 + rnd() * 2.5;
        let done = false;
        for (let attempt = 0; attempt < 3 && !done; attempt++, w *= 0.7) {
          const kk = Math.min(N - 1, Math.round(k + w / 2 / sc.ds));
          const [rx, rz] = R(kk);
          const d = 8 + rnd() * 3;
          const o = side * (hw + FRONT + d / 2);
          const x = sc.x[kk] + rx * o;
          const z = sc.z[kk] + rz * o;
          const ry = Math.atan2(-side * rx, -side * rz); // (its front, +z, faces the lane)
          if (onRoad(x, z, 1) || !occ.rectFree(x, z, w - 0.6, d - 0.6, ry, 0) || overlaps(x, z, w, d, ry) || !clearOfLane(x, z, w, d, ry, kk)) continue;
          shopHouse(x, z, w, d, ry, verge);
          placed.push([x, z, w, d, ry]);
          done = true;
          k += w / sc.ds;
        }
        if (!done) k += 1.5 / sc.ds;
      }
    }
    for (const [x, z, w, d, ry] of placed) occ.markRect(x, z, w, d, ry, 3);

    // ---- poles, lamps, wires, washing (a gali); lamps and trees (a lawn lane)
    // (each one an auto can knock down: the verge is open to it)
    for (let k = 8, n = 0; k < N - 8 && !own; k += gali ? 16 : 24, n++) {
      if (off(k)) continue;
      const side = n % 2 ? 1 : -1;
      const ry = Math.atan2(sc.tx[k], sc.tz[k]);
      if (onCarriage(...P(k, side * (hw + 1)))) continue;
      if (gali) {
        const [px, pz] = P(k, side * (hw + 0.85));
        const [lx, lz] = P(k, side * (hw - 0.2));
        verge.push([px, pz, 0.5]);
        breakable({ kind: 'lamp', mat: 'pole', strength: 6.5, mass: 0.3, x: px, y: GALI.paveY, z: pz, ry, lamp: true, colors: [POLE, C('#9a9a9a')] }, () => {
          cb.get(px, pz, 'plain').box(px, 4, pz, 0.24, 8, 0.24, ry, POLE);
          cb.get(px, pz, 'plain').box(px, 7.6, pz, 1.4, 0.1, 0.1, ry + Math.PI / 2, POLE);
          cb.get(lx, lz, 'plain').box(lx, 6.2, lz, 0.1, 0.1, 1.1, ry + Math.PI / 2, POLE);
          cb.get(lx, lz, 'emissive').box(lx, 6.05, lz, 0.32, 0.12, 0.2, ry, BULB);
        }, [[px, pz, 0.13, 0.13, 0, 0, 8, true, 'pole']]);
      } else {
        const [px, pz] = P(k, side * (hw + 1.0));
        verge.push([px, pz, 0.6]);
        breakable({ kind: 'lamp', mat: 'pole', strength: 7, mass: 0.3, x: px, y: LAWN.y, z: pz, ry, lamp: true, colors: [IRON, GILT] }, () => heritageLamp(px, pz, LAWN.y, ry), [[px, pz, 0.26, 0.26, 0, LAWN.y, LAWN.y + 6, true, 'pole']]);
      }
    }
    // bins and carts out on the verge, clear of the poles, the lamps and the scooters
    for (let k = 20 + Math.floor(rnd() * 10), n = 0; k < N - 20 && !own; k += Math.round((gali ? 34 : 40) + rnd() * 18), n++) {
      const side = n % 2 ? -1 : 1;
      const d = gali ? hw + 1.35 : hw + 1.45;
      // (only where the verge is whole, a little either side)
      let whole = true;
      for (let j = k - 3; j <= k + 3 && whole; j++) if (off(j) || sc.wallAt(j, side) < hw + sc.verge - 0.01) whole = false;
      if (!whole) continue;
      const [x, z] = P(k, side * d);
      if (onRoad(x, z, 1) || verge.some(([vx, vz, r]) => Math.hypot(vx - x, vz - z) < r + 1.4)) continue;
      const [rx, rz] = R(k);
      const ry = Math.atan2(-side * rx, -side * rz); // (its front, +z, faces the lane: its length along it)
      const y0 = gali ? GALI.paveY : LAWN.y;
      const cart = rnd() < (gali ? 0.45 : 0.4);
      if (cart) (gali ? thela : iceCream)(x, z, ry, y0);
      // (the ice-cream man, behind the railing where no auto comes: streetProps.js puts him there)
      if (cart && !gali) (world.sellers ||= []).push([...P(k, side * (hw + WALK + 0.75)), LAWN.y, ry]);
      else bins(x, z, ry, y0);
      verge.push([x, z, cart ? 1.1 : 0.7]);
    }
    if (gali) {
      for (let k = 10; k < N - 10 && !own; k += 9) {
        if (off(k)) continue;
        const [rx, rz] = R(k);
        const x = sc.x[k];
        const z = sc.z[k];
        const h = 6.6 + rnd() * 1.2;
        const span = (hw + FRONT) * 2;
        const ry = Math.atan2(rx, rz);
        cb.get(x, z, 'plain').box(x, h, z, 0.04, 0.04, span, ry, WIRE, { faces: '+y-y+x-x' });
        if (rnd() < 0.3) {
          for (let q = -2; q <= 2; q++) {
            const cx = x + rx * q * 1.1;
            const cz = z + rz * q * 1.1;
            cb.get(cx, cz, 'plain').box(cx, h - 0.45, cz, 0.6, 0.8, 0.03, ry + Math.PI / 2, WASH[Math.floor(rnd() * WASH.length)], { faces: '+z-z' });
          }
        }
      }
    } else {
      // railings along the footpaths' outer edges (the verge's edge: steel, standing), and trees on the lawn
      solids?.material('metal');
      for (let k = 0; k < N - 2; k += 2) {
        if (off(k) || off(k + 2)) continue;
        for (const side of [-1, 1]) {
          const [ax, az] = P(k, side * (hw + WALK - 0.15));
          const [bx, bz] = P(k + 2, side * (hw + WALK - 0.15));
          if (onCarriage(ax, az) || onCarriage(bx, bz)) continue;
          const mx = (ax + bx) / 2;
          const mz = (az + bz) / 2;
          const len = Math.hypot(bx - ax, bz - az);
          const ry = Math.atan2(bx - ax, bz - az);
          cb.get(mx, mz, 'plain').box(mx, 1.12, mz, 0.06, 0.06, len, ry, IRON);
          cb.get(mx, mz, 'plain').box(mx, 0.62, mz, 0.04, 0.04, len, ry, IRON);
          cb.get(ax, az, 'plain').box(ax, 0.7, az, 0.08, 0.96, 0.08, ry, IRON);
        }
      }
      solids?.material('concrete');
      for (let k = 6; k < N - 6; k += 13) {
        if (off(k)) continue;
        for (const side of [-1, 1]) {
          const [tx, tz] = P(k + (side > 0 ? 6 : 0), side * (hw + WALK + 3.5));
          const type = rnd() < 0.5 ? 'round' : world.real ? 'peepal' : 'ashoka';
          if (!onRoad(tx, tz, 0.5)) world.treeRequests.push({ x: tx, z: tz, type });
        }
      }
      // the lawns: nothing built on them, the lane's verges clear
      for (let k = 0; k < N - 1; k += 2) {
        if (off(k)) continue;
        for (const side of [-1, 1]) {
          const [x, z] = P(k, side * (hw + WALK + LAWN_W / 2));
          occ.markRect(x, z, LAWN_W, 2.6, Math.atan2(sc.tx[k], sc.tz[k]), 2);
        }
      }
    }
    // the lane itself and its edges: nothing else on it (and the map's own
    // street along here is not drawn over it, see streets.js)
    for (let k = 0; k < N - 1; k++) {
      const [ax, az] = [sc.x[k], sc.z[k]];
      occ.markRect(ax, az, (hw + (gali ? FRONT : WALK)) * 2, 1.6, Math.atan2(sc.tx[k], sc.tz[k]), 3);
    }
  }

  /** A narrow shop-house, its front on the lane: shutter, board, awning, maybe a scooter outside. */
  function shopHouse(x, z, w, d, ry, verge) {
    const floors = 2 + Math.floor(rnd() * 3);
    const h = floors * 3.2;
    const tint = TINTS[Math.floor(rnd() * TINTS.length)];
    cb.get(x, z, 'shop').box(x, h / 2, z, w, h, d, ry, tint, { faces: '+z', tile: FACADE_TILE.shop, uvOff: [Math.floor(rnd() * 2) * 0.5, 0] });
    cb.get(x, z, 'brick').box(x, h / 2, z, w, h, d, ry, tint.clone().lerp(WHITE, 0.6), { faces: '+x-x-z', tile: FACADE_TILE.brick });
    cb.get(x, z, 'plain').box(x, h + 0.45, z, w, 0.9, d, ry, tint.clone().multiplyScalar(0.8), { faces: '+y+x-x+z-z' });
    const fx = (o) => [x + Math.sin(ry) * (d / 2 + o), z + Math.cos(ry) * (d / 2 + o)];
    const item = atlas.get('shop_' + (shopIdx++ % SHOPS.length));
    if (item) {
      const bw = Math.min(w * 0.88, 5.5);
      const [bx, bz] = fx(0.2);
      addSignQuad(cb.get(bx, bz, 'signBoard'), item, bx, 3.6, bz, bw, bw / item.aspect, ry); // (over the awning)
    }
    // an awning out over the paving
    // (high and shallow, over an auto's roof up on the paving and out of the camera's way: nothing it runs into)
    if (rnd() < 0.6) {
      const [ax, az] = fx(0.48);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(ax, 2.78, az), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.32, ry, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
      const tarp = TARPS[Math.floor(rnd() * TARPS.length)];
      const build = () => cb.get(ax, az, 'plain').addGeometry(new THREE.BoxGeometry(w * 0.86, 0.06, 1.0), m, tarp);
      if (solids) solids.quiet(build);
      else build();
    }
    // a scooter parked out front
    // (on the paving: an auto can knock it over)
    if (rnd() < 0.4) {
      const [sx, sz] = fx(1.15);
      const along = ry + Math.PI / 2;
      const col = BIKES[Math.floor(rnd() * BIKES.length)];
      const y = GALI.paveY;
      verge.push([sx, sz, 0.9]);
      breakable({ kind: 'scooter', mat: 'metal', strength: 2.5, mass: 0.12, x: sx, y, z: sz, ry: along, colors: [col, C('#1b1b1b')] }, () => {
        cb.get(sx, sz, 'plain').box(sx, y + 0.55, sz, 0.42, 0.5, 1.5, along, col);
        cb.get(sx, sz, 'plain').box(sx, y + 0.86, sz, 0.34, 0.12, 0.7, along, C('#1b1b1b'));
        for (const e of [-0.6, 0.6]) {
          const wx = sx + Math.sin(along) * e;
          const wz = sz + Math.cos(along) * e;
          cb.get(wx, wz, 'plain').box(wx, y + 0.22, wz, 0.12, 0.44, 0.44, along, C('#1b1b1b'));
        }
      }, [[sx, sz, 0.24, 0.78, along, y, y + 1.0, false, 'metal']]);
    }
  }

  /** A Lutyens-style lamp post: iron base and shaft, gilt collars, a glowing lantern. */
  function heritageLamp(px, pz, y, ry) {
    const b = cb.get(px, pz, 'plain');
    b.box(px, y + 0.4, pz, 0.5, 0.8, 0.5, ry, IRON);
    b.box(px, y + 0.86, pz, 0.36, 0.12, 0.36, ry, GILT);
    b.box(px, y + 2.9, pz, 0.15, 4.2, 0.15, ry, IRON);
    b.box(px, y + 5.05, pz, 0.42, 0.1, 0.42, ry, IRON);
    cb.get(px, pz, 'emissive').box(px, y + 5.45, pz, 0.34, 0.6, 0.34, ry, BULB);
    b.box(px, y + 5.85, pz, 0.46, 0.16, 0.46, ry, IRON);
  }

  const group = new THREE.Group();
  group.name = 'shortcuts';
  cb.build(
    group,
    {
      street: world.mats.roadOld,
      plain: world.mats.plain,
      shop: world.mats.shop,
      brick: world.mats.brick,
      paver: world.mats.paver,
      curb: world.mats.curb,
      grass: world.mats.grass,
      emissive: world.mats.emissiveVC,
      signBoard: world.signMats.board,
      ...(world.real ? { tar: world.real.mats.tar, setts: world.real.mats.setts, dust: world.real.mats.dust } : {}),
    },
    new Set(['plain', 'shop', 'brick'])
  );
  group.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true;
  });
  return group;
}
