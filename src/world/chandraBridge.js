import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { RAMP_SOFT, paintWorld } from './materials.js';
import { addSignQuad } from './signs.js';

// The bridge over the Chandra below the Atal Tunnel's North Portal, as the
// photos taken from the portal show it (Wikimedia Commons, September 2022):
//
//  - one steel through-truss over the river's main channel, painted green:
//    a Warren truss with verticals, its end posts sloping, braced across the
//    top, a portal frame over each end
//  - the approach spans either side on steel girders, the same green, on
//    the two plain concrete piers with their broad caps
//  - concrete parapets along both sides painted in black and white bands,
//    prayer flags strung along them
//  - over the truss's way in, Border Roads' board: PROJECT DEEPAK WELCOMES
//    YOU TO CHANDRA BRIDGE
//  - at each end the abutment, concrete, buttressed on its river side, and
//    wing walls holding the road's embankment beside it
//
// The deck itself (the asphalt, the snow on it) is the race road's
// (track/mountainRoad.js); this is everything under and beside it.

const C = (h) => new THREE.Color(h);
const GREEN = C('#1f7a66');
const GREEN_DK = C('#165a4c');
const CONCRETE = C('#bdb9b1');
const CONCRETE_DK = C('#9c988f');
const BAND_W = C('#f1f1ec');
const BAND_K = C('#1b1b1b');
// the prayer flags' five colours, in their order
const FLAGS = ['#2f5fb3', '#f4f4f0', '#c8282d', '#2f8f4a', '#f2c418'].map((h) => C(h));
const SNOW = C('#f3f6fa');
const UP = new THREE.Vector3(0, 1, 0);

/**
 * A string of prayer flags from a to b ([x, y, z], its ends), sagging, a
 * flag every 0.36 m in their five colours, each a little turned in the wind.
 */
export function flagString(cb, key, a, b, phase = 0) {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (L < 0.5) return;
  const n = Math.max(2, Math.floor(L / 0.36));
  const ux = (b[0] - a[0]) / L;
  const uz = (b[2] - a[2]) / L;
  const hw = 0.13;
  for (let k = 0; k < n; k++) {
    const u = (k + 0.5) / n;
    const sag = Math.min(0.6, 0.06 * L) * 4 * u * (1 - u);
    const x = a[0] + (b[0] - a[0]) * u;
    const y = a[1] + (b[1] - a[1]) * u - sag;
    const z = a[2] + (b[2] - a[2]) * u;
    const tw = Math.sin(k * 1.7 + phase) * 0.25;
    const ox = -uz * tw;
    const oz = ux * tw;
    cb.get(x, z, key).quad([x - ux * hw, y, z - uz * hw], [x + ux * hw, y, z + uz * hw], [x + ux * hw + ox, y - 0.3, z + uz * hw + oz], [x - ux * hw + ox, y - 0.3, z - uz * hw + oz], [0, 0, 1, 0, 1, 1, 0, 1], FLAGS[k % FLAGS.length]);
  }
}

/** The flags' material (two-sided: they are seen from both sides). */
export function flagMaterial() {
  return paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, side: THREE.DoubleSide }), { paint: 0.15, grime: 0.1 });
}

/**
 * Builds the bridge along the race road from s0 to s1 (m along the track),
 * the truss centred on `mid` (where the river runs under it). Returns a Group.
 */
export function buildChandraBridge(world, s0, s1, { mid = (s0 + s1) / 2 } = {}) {
  const { track } = world;
  const groundAt = world.groundAt || (() => -1e3);
  const group = new THREE.Group();
  group.name = 'chandraBridge';
  const cb = new ChunkedBuilder(400);
  const fr = {};
  const frame = (s) => {
    track.frameAt(s, fr);
    const i = track.indexAt(s);
    return { x: fr.x, y: fr.y, z: fr.z, rx: fr.rx, rz: fr.rz, tx: fr.tx, tz: fr.tz, heading: fr.heading, hw: track.hwAt(i) };
  };
  // a point d across (right +), h above the road at s
  const at = (f, d, h) => [f.x + f.rx * d, f.y + h, f.z + f.rz * d];

  // a quad facing `out` (whichever way its corners were given)
  const face = (key, p0, p1, p2, p3, out, col) => {
    const ax = p1[0] - p0[0];
    const ay = p1[1] - p0[1];
    const az = p1[2] - p0[2];
    const bx = p3[0] - p0[0];
    const by = p3[1] - p0[1];
    const bz = p3[2] - p0[2];
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    const q = nx * out[0] + ny * out[1] + nz * out[2] >= 0 ? [p0, p1, p2, p3] : [p0, p3, p2, p1];
    cb.get(p0[0], p0[2], key).quad(q[0], q[1], q[2], q[3], [0, 0, 1, 0, 1, 1, 0, 1], col);
  };
  // a straight member of w x h section from a to b (its h side as near upright as it can be)
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const _d = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const _u = new THREE.Vector3();
  const beam = (key, a, b, w, h, col, side = null) => {
    _a.set(a[0], a[1], a[2]);
    _b.set(b[0], b[1], b[2]);
    _d.subVectors(_b, _a).normalize();
    _s.crossVectors(_d, UP);
    if (_s.lengthSq() < 1e-4) _s.set(side[0], 0, side[1]);
    _s.normalize();
    _u.crossVectors(_s, _d).normalize();
    const corner = (p, sx, sy) => [p.x + _s.x * sx * w * 0.5 + _u.x * sy * h * 0.5, p.y + _s.y * sx * w * 0.5 + _u.y * sy * h * 0.5, p.z + _s.z * sx * w * 0.5 + _u.z * sy * h * 0.5];
    const A = [corner(_a, -1, -1), corner(_a, 1, -1), corner(_a, 1, 1), corner(_a, -1, 1)];
    const B = [corner(_b, -1, -1), corner(_b, 1, -1), corner(_b, 1, 1), corner(_b, -1, 1)];
    const outs = [
      [-_u.x, -_u.y, -_u.z],
      [_s.x, _s.y, _s.z],
      [_u.x, _u.y, _u.z],
      [-_s.x, -_s.y, -_s.z],
    ];
    for (let k = 0; k < 4; k++) face(key, A[k], A[(k + 1) % 4], B[(k + 1) % 4], B[k], outs[k], col);
  };

  // ---- where everything goes along it
  const TRUSS_P = 7; // m a panel
  const PANELS = 8;
  const half = (TRUSS_P * PANELS) / 2;
  const tA = Math.max(s0 + 8, Math.min(mid - half, s1 - 8 - 2 * half));
  const tB = tA + 2 * half;
  // the piers: under the truss's two ends (three spans; an approach longer than 40 m gets one more)
  const piers = [tA, tB];
  for (const [a, b] of [[s0, tA], [tB, s1]]) {
    const n = Math.ceil((b - a) / 40);
    for (let k = 1; k < n; k++) piers.push(a + ((b - a) * k) / n);
  }

  // ---- the deck's edges: the gutter, the parapet (black and white bands), the deck's outer face and underside
  const PAR_H = 1.0;
  const PAR_T = 0.45;
  const OUT = 0.95; // m past the carriageway's edge, the deck's outer edge
  const SLAB = 0.9; // the deck's depth under the road
  for (let s = s0; s < s1 - 1e-6; s += 1) {
    const s2 = Math.min(s1, s + 1);
    const f0 = frame(s);
    const f1 = frame(s2);
    const band = Math.floor(s - s0) % 2 === 0 ? BAND_W : BAND_K;
    for (const sg of [-1, 1]) {
      const wIn0 = f0.hw + 0.18;
      const wIn1 = f1.hw + 0.18;
      const p0 = wIn0 + PAR_T;
      const p1 = wIn1 + PAR_T;
      const o0 = f0.hw + OUT;
      const o1 = f1.hw + OUT;
      const out = [f0.rx * sg, 0, f0.rz * sg];
      // the gutter from the asphalt's edge to the parapet
      face('concrete', at(f0, sg * f0.hw, 0.006), at(f0, sg * wIn0, 0.006), at(f1, sg * wIn1, 0.006), at(f1, sg * f1.hw, 0.006), [0, 1, 0], CONCRETE_DK);
      // the parapet: its face to the road, its top (both banded), its back
      face('concrete', at(f0, sg * wIn0, 0), at(f1, sg * wIn1, 0), at(f1, sg * (wIn1 + 0.08), PAR_H), at(f0, sg * (wIn0 + 0.08), PAR_H), [-out[0], 0, -out[2]], band);
      face('concrete', at(f0, sg * (wIn0 + 0.08), PAR_H), at(f1, sg * (wIn1 + 0.08), PAR_H), at(f1, sg * p1, PAR_H), at(f0, sg * p0, PAR_H), [0, 1, 0], band);
      face('concrete', at(f0, sg * p0, 0.1), at(f1, sg * p1, 0.1), at(f1, sg * p1, PAR_H), at(f0, sg * p0, PAR_H), out, CONCRETE);
      // the deck beyond it, its outer face
      face('concrete', at(f0, sg * p0, 0.1), at(f1, sg * p1, 0.1), at(f1, sg * o1, 0.1), at(f0, sg * o0, 0.1), [0, 1, 0], CONCRETE_DK);
      face('concrete', at(f0, sg * o0, -SLAB), at(f1, sg * o1, -SLAB), at(f1, sg * o1, 0.1), at(f0, sg * o0, 0.1), out, CONCRETE);
      // a lip of snow along the parapet's top
      face('snow', at(f0, sg * (wIn0 + 0.14), PAR_H + 0.012), at(f1, sg * (wIn1 + 0.14), PAR_H + 0.012), at(f1, sg * (p1 - 0.06), PAR_H + 0.06), at(f0, sg * (p0 - 0.06), PAR_H + 0.06), [0, 1, 0], SNOW);
    }
    face('concrete', at(f0, -(f0.hw + OUT), -SLAB), at(f0, f0.hw + OUT, -SLAB), at(f1, f1.hw + OUT, -SLAB), at(f1, -(f1.hw + OUT), -SLAB), [0, -1, 0], CONCRETE_DK);
  }
  // the prayer flags: strung from pole to pole along both parapets
  for (const sg of [-1, 1]) {
    const d = (f) => sg * (f.hw + 0.18 + PAR_T * 0.5);
    for (let s = s0 + 1; s < s1 - 1; s += 8) {
      const fa = frame(s);
      const fb = frame(Math.min(s1 - 1, s + 8));
      const [px, py, pz] = at(fa, d(fa), (PAR_H + 2.1) / 2);
      cb.get(px, pz, 'green').box(px, py, pz, 0.05, 2.1 - PAR_H, 0.05, fa.heading, C('#6b5a46'));
      flagString(cb, 'flag', at(fa, d(fa), 2.1), at(fb, d(fb), 2.1), s);
    }
  }

  // ---- the approach spans' girders (three under the deck, the plate's depth)
  for (const [a, b] of [[s0, tA], [tB, s1]]) {
    for (const d of [-2.9, 0, 2.9]) {
      for (let s = a; s < b - 1e-6; s += 4) {
        const f0 = frame(s);
        const f1 = frame(Math.min(b, s + 4));
        beam('green', at(f0, d, -SLAB - 0.65), at(f1, d, -SLAB - 0.65), 0.45, 1.3, GREEN_DK);
      }
    }
  }

  // ---- the truss: two of them, either side of the deck
  {
    const TD = 3.9 + OUT + 0.4; // its centre line out from the road's
    const H = 7.2;
    const node = (k, sg, top) => {
      const f = frame(tA + k * TRUSS_P);
      return at(f, sg * TD, top ? H - 0.35 : -0.45);
    };
    for (const sg of [-1, 1]) {
      const side = (() => {
        const f = frame(tA);
        return [f.rx * sg, f.rz * sg];
      })();
      // the chords
      for (let k = 0; k < PANELS; k++) beam('green', node(k, sg, false), node(k + 1, sg, false), 0.6, 0.75, GREEN, side);
      for (let k = 1; k < PANELS - 1; k++) beam('green', node(k, sg, true), node(k + 1, sg, true), 0.6, 0.6, GREEN, side);
      // the end posts, sloping
      beam('green', node(0, sg, false), node(1, sg, true), 0.6, 0.6, GREEN, side);
      beam('green', node(PANELS, sg, false), node(PANELS - 1, sg, true), 0.6, 0.6, GREEN, side);
      // the verticals, the diagonals (a Warren's zig-zag)
      for (let k = 1; k < PANELS; k++) beam('green', node(k, sg, false), node(k, sg, true), 0.36, 0.42, GREEN, side);
      for (let k = 1; k < PANELS - 1; k++) {
        const up = k % 2 === 0;
        beam('green', node(k, sg, !up), node(k + 1, sg, up), 0.4, 0.4, GREEN, side);
      }
      // gusset plates at the nodes (a little proud of the members)
      for (let k = 0; k <= PANELS; k++) {
        const f = frame(tA + k * TRUSS_P);
        const [x, y, z] = at(f, sg * TD, -0.45);
        cb.get(x, z, 'green').box(x, y + 0.1, z, 0.68, 1.3, 1.5, f.heading, GREEN_DK);
        if (k > 0 && k < PANELS) {
          const [x2, y2, z2] = at(f, sg * TD, H - 0.35);
          cb.get(x2, z2, 'green').box(x2, y2 - 0.1, z2, 0.66, 1.1, 1.3, f.heading, GREEN_DK);
          // snow on the top chord's joints
          cb.get(x2, z2, 'snow').box(x2, y2 + 0.36, z2, 0.5, 0.08, 1.1, f.heading, SNOW);
        }
      }
    }
    // across the top: a strut at every top node, crossed bracing between, a portal frame over each end
    for (let k = 1; k < PANELS; k++) beam('green', node(k, -1, true), node(k, 1, true), 0.35, 0.5, GREEN);
    for (let k = 1; k < PANELS - 1; k++) {
      beam('green', node(k, -1, true), node(k + 1, 1, true), 0.16, 0.16, GREEN_DK);
      beam('green', node(k, 1, true), node(k + 1, -1, true), 0.16, 0.16, GREEN_DK);
    }
    for (const k of [1, PANELS - 1]) {
      const a = node(k, -1, true);
      const b = node(k, 1, true);
      // (a deep plate over the road, its knee braces down the end posts)
      beam('green', [a[0], a[1] - 0.7, a[2]], [b[0], b[1] - 0.7, b[2]], 0.2, 0.9, GREEN_DK);
      for (const [p, sg] of [[a, -1], [b, 1]]) {
        const f = frame(tA + k * TRUSS_P);
        const q = [p[0] - f.rx * sg * 1.6, p[1] - 0.25, p[2] - f.rz * sg * 1.6];
        const r = [p[0], p[1] - 2.0, p[2]];
        beam('green', q, r, 0.18, 0.25, GREEN_DK);
      }
    }
    // Border Roads' board on the portal frame over the way in (facing the traffic coming onto it)
    {
      const f = frame(tA + TRUSS_P - 0.4);
      const item = world.atlas.get('bro_deepak');
      const w = 6.2;
      const [x, y, z] = at(f, 0, H - 1.05);
      addSignQuad(cb.get(x, z, 'board'), item, x - f.tx * 0.14, y, z - f.tz * 0.14, w, w / item.aspect, f.heading + Math.PI);
      cb.get(x, z, 'green').box(x, y, z, w + 0.2, w / item.aspect + 0.2, 0.2, f.heading, GREEN_DK);
    }
    // the floor beams under the deck at every node
    for (let k = 0; k <= PANELS; k++) {
      const f = frame(tA + k * TRUSS_P);
      beam('green', at(f, -TD, -SLAB - 0.4), at(f, TD, -SLAB - 0.4), 0.45, 0.8, GREEN_DK);
    }
  }

  // ---- the piers: concrete walls across under the deck, a broad cap on each
  for (const s of piers) {
    const f = frame(s);
    const w = 2 * (f.hw + OUT) + 0.6;
    const truss = Math.abs(s - tA) < 0.5 || Math.abs(s - tB) < 0.5;
    const top = f.y - SLAB - (truss ? 0.95 : 1.3);
    let low = Infinity;
    for (const d of [-w / 2, 0, w / 2]) for (const e of [-1.2, 1.2]) low = Math.min(low, groundAt(f.x + f.rx * d + f.tx * e, f.z + f.rz * d + f.tz * e));
    const foot = low - 1.5;
    if (top - 0.8 > foot) {
      const cx = f.x;
      const cz = f.z;
      const h = top - 0.8 - foot;
      cb.get(cx, cz, 'concrete').box(cx, foot + h / 2, cz, w - 2.2, h, 2.0, f.heading, CONCRETE);
      cb.get(cx, cz, 'concrete').box(cx, top - 0.4, cz, w + 0.4, 0.8, 2.6, f.heading, CONCRETE_DK);
    }
  }

  // ---- the abutments: under each end, buttressed on the river side, wing walls beside the road's embankment
  for (const [s, dir] of [[s0, 1], [s1, -1]]) {
    const f = frame(s);
    const w = 2 * (f.hw + OUT) + 0.4;
    let low = Infinity;
    for (const d of [-w / 2, 0, w / 2]) for (const e of [0, 3, 6]) low = Math.min(low, groundAt(f.x + f.rx * d + f.tx * e * dir, f.z + f.rz * d + f.tz * e * dir));
    const foot = low - 1.5;
    const top = f.y - SLAB;
    if (top > foot + 0.5) {
      // the wall itself, 2.4 m thick: its face 1.2 m out under the deck
      const cx = f.x + f.tx * dir * 0.4;
      const cz = f.z + f.tz * dir * 0.4;
      cb.get(cx, cz, 'concrete').box(cx, (top + foot) / 2, cz, w, top - foot, 2.4, f.heading, CONCRETE);
      // its buttresses on the river side: fins, tapering from the top down (stepped)
      for (let d = -w / 2 + 0.6; d <= w / 2 - 0.5; d += 2.6) {
        for (let k = 0; k < 4; k++) {
          const depth = 0.6 + k * 0.6;
          const y0 = top - (top - foot) * ((k + 1) / 4);
          const y1 = top - (top - foot) * (k / 4) - (k === 0 ? 0.5 : 0);
          const ex = f.x + f.rx * d + f.tx * dir * (1.6 + depth / 2);
          const ez = f.z + f.rz * d + f.tz * dir * (1.6 + depth / 2);
          cb.get(ex, ez, 'concrete').box(ex, (y0 + y1) / 2, ez, 0.5, y1 - y0, depth, f.heading, CONCRETE_DK);
        }
      }
    }
    // the wing walls, either side of the road behind the abutment (the embankment held between them)
    for (const sg of [-1, 1]) {
      for (let e = 0; e < 10; e += 2) {
        const fw = frame(s - dir * (e + 1));
        const [x, , z] = at(fw, sg * (fw.hw + OUT - 0.25), 0);
        const g = groundAt(x + fw.rx * sg * 1.5, z + fw.rz * sg * 1.5);
        const topW = fw.y + PAR_H;
        const footW = Math.min(g, topW - 0.5) - 1;
        if (topW - footW < 0.4) continue;
        cb.get(x, z, 'concrete').box(x, (topW + footW) / 2, z, 0.5, topW - footW, 2.02, fw.heading, CONCRETE);
        cb.get(x, z, 'snow').box(x, topW + 0.05, z, 0.56, 0.1, 2.02, fw.heading, SNOW);
      }
    }
  }

  const green = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true }), { paint: 0.35, grime: 0.25 });
  const snowMat = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true }), { paint: 0.2, grime: 0 });
  snowMat.userData.snow = true;
  cb.build(group, { green, concrete: world.mats.plain, snow: snowMat, flag: (world.mats.prayerFlags ||= flagMaterial()), board: world.signMats.board }, new Set(['green', 'concrete']));
  group.traverse((o) => {
    if (o.isMesh) {
      o.receiveShadow = true;
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    }
  });
  return group;
}
