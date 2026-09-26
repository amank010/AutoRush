import * as THREE from 'three';
import { ChunkedBuilder, GeoBuilder } from '../core/GeoBuilder.js';
import { FACADE_TILE, mulberry32 } from './textures.js';
import { RAMP_SOFT } from './materials.js';
import { addSignQuad } from './signs.js';
import { CROSS } from '../track/roadMesh.js';

const C = (h) => new THREE.Color(h);
export const METRO_H = 12.5; // deck top height
const GIRDER = 2.2;
const HALF = 4.2; // viaduct half width
const COL = {
  concrete: C('#d9cfc4'),
  concreteDark: C('#b3a79c'),
  deck: C('#6e6a70'),
  rail: C('#3a3a40'),
  station: C('#ece6dc'),
  stationTrim: C('#1b62c9'),
  column: C('#cfc6ba'),
};

/**
 * True if (x, z) sits on any drivable surface of the track (either
 * carriageway, or under the flyover deck). Used to keep pillars off roads.
 */
export function onRoadSurface(track, x, z, margin = 0.8) {
  const N = track.N;
  for (let i = 0; i < N; i += 1) {
    const dx = x - track.x[i];
    const dz = z - track.z[i];
    if (dx * dx + dz * dz > 40 * 40) continue;
    const t = dx * track.tx[i] + dz * track.tz[i];
    if (Math.abs(t) > 0.6) continue;
    const d = dx * -track.tz[i] + dz * track.tx[i];
    if (Math.abs(d) < CROSS.HW + CROSS.CURB + margin) return true;
    if (track.divided[i] && d > CROSS.oppStart - margin && d < CROSS.oppEnd + margin) return true;
    if (track.elevated[i] && Math.abs(d) < CROSS.parapetOuter + margin) return true;
  }
  return false;
}

/** Arc-length parameterised polyline. */
class Path {
  constructor(points) {
    this.p = points;
    this.cum = [0];
    for (let i = 1; i < points.length; i++) this.cum.push(this.cum[i - 1] + points[i].distanceTo(points[i - 1]));
    this.length = this.cum[this.cum.length - 1];
  }
  at(u, out = new THREE.Vector3(), tan = null) {
    u = Math.max(0, Math.min(this.length, u));
    let lo = 0;
    let hi = this.cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid] <= u) lo = mid;
      else hi = mid;
    }
    const seg = this.cum[hi] - this.cum[lo] || 1;
    const t = (u - this.cum[lo]) / seg;
    out.lerpVectors(this.p[lo], this.p[hi], t);
    if (tan) tan.subVectors(this.p[hi], this.p[lo]).normalize();
    return out;
  }
  nearestU(x, z) {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < this.p.length; i++) {
      const d = (this.p[i].x - x) ** 2 + (this.p[i].z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return this.cum[best];
  }
}

export function buildMetro(world) {
  const { track, occ, mats, atlas } = world;
  const cfg = track.layout.metro;
  const cb = new ChunkedBuilder(200);
  const group = new THREE.Group();
  group.name = 'metro';
  const rnd = mulberry32(77);

  // ---------------------------------------------------------------- path
  const s0 = track.cpS[cfg.from[0]] + cfg.from[1];
  const s1 = track.cpS[cfg.to[0]] + cfg.to[1];
  const raw = [];
  const fr = {};
  for (let s = s0; s <= s1; s += 10) {
    track.frameAt(s, fr);
    raw.push(new THREE.Vector3(fr.x + fr.rx * cfg.offset, METRO_H, fr.z + fr.rz * cfg.offset));
  }
  track.frameAt(s1, fr);
  const endP = new THREE.Vector3(fr.x + fr.rx * cfg.offset, METRO_H, fr.z + fr.rz * cfg.offset);
  for (let e = 40; e <= cfg.extendEnd; e += 40) raw.push(endP.clone().add(new THREE.Vector3(fr.tx * e, 0, fr.tz * e)));
  // a short overrun beyond the Cyber City terminus
  const smooth = new THREE.CatmullRomCurve3(raw, false, 'centripetal');
  const pts = smooth.getSpacedPoints(Math.ceil(smooth.getLength() / 2));
  const path = new Path(pts);
  world.metroPath = path;

  // ------------------------------------------------------------- viaduct
  const tan = new THREE.Vector3();
  const P = new THREE.Vector3();
  const lat = (t) => new THREE.Vector3(-t.z, 0, t.x); // right-hand normal
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    tan.subVectors(b, a).normalize();
    const ra = lat(tan);
    const A = (l, y) => [a.x + ra.x * l, y, a.z + ra.z * l];
    const B = (l, y) => [b.x + ra.x * l, y, b.z + ra.z * l];
    const g = cb.get(a.x, a.z, 'plain');
    const top = METRO_H;
    const bot = METRO_H - GIRDER;
    // helpers: flat strip facing up, and walls/slopes facing +/- right
    const up = (lA, lB, y, c) => g.quad(A(lA, y), A(lB, y), B(lB, y), B(lA, y), undefined, c);
    const down = (lA, lB, y, c) => g.quad(A(lB, y), A(lA, y), B(lA, y), B(lB, y), undefined, c);
    const side = (lb, yb, lt, yt, facesRight, c) =>
      facesRight
        ? g.quad(A(lb, yb), B(lb, yb), B(lt, yt), A(lt, yt), undefined, c)
        : g.quad(B(lb, yb), A(lb, yb), A(lt, yt), B(lt, yt), undefined, c);
    up(-HALF, HALF, top, COL.deck);
    for (const tr of [-1.9, 1.9]) {
      for (const r of [-0.75, 0.75]) up(tr + r - 0.06, tr + r + 0.06, top + 0.12, COL.rail);
    }
    for (const sd of [-1, 1]) {
      const li = sd * (HALF - 0.3);
      const lo = sd * HALF;
      // inner face of the parapet looks toward the tracks
      side(li, top, li, top + 1.2, sd < 0, COL.concrete);
      up(Math.min(li, lo), Math.max(li, lo), top + 1.2, COL.concrete);
      // outer girder face: vertical-ish upper part, then sloping in underneath
      side(sd * (HALF - 0.2), top - 0.6, lo, top + 1.2, sd > 0, COL.concrete);
      side(sd * 2.3, bot, sd * (HALF - 0.2), top - 0.6, sd > 0, COL.concreteDark);
    }
    down(-2.3, 2.3, bot, COL.concreteDark);
    // keep buildings out from under the viaduct
    occ.markCircle(a.x, a.z, 6, 2);
  }
  // terminus buffer block
  {
    const a = pts[0];
    tan.subVectors(pts[1], pts[0]).normalize();
    const ry = Math.atan2(tan.x, tan.z);
    cb.get(a.x, a.z, 'plain').box(a.x, METRO_H - GIRDER / 2 + 0.6, a.z, HALF * 2, GIRDER + 1.2, 1.2, ry, COL.concrete);
  }

  // --------------------------------------------------- pillars + pier caps
  const pierCap = (() => {
    const shape = new THREE.Shape();
    shape.moveTo(-1.3, 0);
    shape.lineTo(1.3, 0);
    shape.lineTo(3.6, 1.5);
    shape.lineTo(-3.6, 1.5);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 2.2, bevelEnabled: false });
    g.translate(0, 0, -1.1);
    return g;
  })();
  const colGeo = new THREE.CylinderGeometry(1.0, 1.1, 1, 16);
  for (let u = 18; u < path.length - 4; u += 26) {
    path.at(u, P, tan);
    if (onRoadSurface(track, P.x, P.z, 0.9)) {
      // try shifting a little along the path
      let placed = false;
      for (const du of [-5, 5, -9, 9]) {
        path.at(u + du, P, tan);
        if (!onRoadSurface(track, P.x, P.z, 0.9)) {
          placed = true;
          break;
        }
      }
      if (!placed) continue;
    }
    const ry = Math.atan2(tan.x, tan.z);
    const colH = METRO_H - GIRDER - 1.5;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(P.x, colH / 2, P.z), new THREE.Quaternion(), new THREE.Vector3(1, colH, 1));
    cb.get(P.x, P.z, 'plain').addGeometry(colGeo, m, COL.column);
    const mc = new THREE.Matrix4().compose(new THREE.Vector3(P.x, colH, P.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1));
    cb.get(P.x, P.z, 'plain').addGeometry(pierCap, mc, COL.concrete);
    occ.markCircle(P.x, P.z, 3, 2);
  }

  // ------------------------------------------- catenary masts and wires
  const wireGeo = [];
  for (let u = 6; u < path.length; u += 40) {
    path.at(u, P, tan);
    const r = lat(tan);
    const ry = Math.atan2(tan.x, tan.z);
    for (const sd of [-1, 1]) {
      const bx = P.x + r.x * sd * (HALF - 0.15);
      const bz = P.z + r.z * sd * (HALF - 0.15);
      cb.get(bx, bz, 'plain').box(bx, METRO_H + 3.2, bz, 0.25, 6.4, 0.25, ry, C('#8a8f98'));
      const ax = P.x + r.x * sd * (HALF - 1.4);
      const az = P.z + r.z * sd * (HALF - 1.4);
      cb.get(ax, az, 'plain').box(ax, METRO_H + 5.8, az, 2.6, 0.12, 0.12, ry + Math.PI / 2, C('#8a8f98'));
    }
  }
  for (const tr of [-1.9, 1.9]) {
    const pts2 = [];
    for (let u = 0; u <= path.length; u += 8) {
      path.at(u, P, tan);
      const r = lat(tan);
      pts2.push(new THREE.Vector3(P.x + r.x * tr, METRO_H + 5.5, P.z + r.z * tr));
    }
    wireGeo.push(new THREE.BufferGeometry().setFromPoints(pts2));
  }
  const wireMat = new THREE.LineBasicMaterial({ color: 0x2a2630 });
  for (const g of wireGeo) group.add(new THREE.Line(g, wireMat));

  // ------------------------------------------------------------- stations
  const stationUs = [];
  for (const st of track.layout.stations) {
    const s = track.cpS[st.at[0]] + st.at[1];
    buildStation(world, cb, s, st);
    track.frameAt(s, fr);
    stationUs.push(path.nearestU(fr.x + fr.rx * cfg.offset, fr.z + fr.rz * cfg.offset));
  }

  cb.build(group, {
    plain: mats.plain,
    glass: mats.glass,
    emissive: mats.emissiveVC,
    signBoard: world.signMats.board,
  }, new Set(['plain', 'glass']));

  // --------------------------------------------------------------- trains
  const trains = new Trains(path, stationUs, rnd);
  group.add(trains.group);
  world.animated.push(trains);
  return group;
}

// ---------------------------------------------------------------------------
function buildStation(world, cb, s, st) {
  const { track, occ, atlas } = world;
  const fr = track.frameAt(s, {});
  const ry = fr.heading;
  const W = (d, along, y = 0) => [fr.x + fr.rx * d + fr.tx * along, y, fr.z + fr.rz * d + fr.tz * along];
  const off = CROSS.medianCentre;
  const H = METRO_H;
  const trim = st.line === 'yellow' ? C('#f6c62a') : C('#1b62c9');

  // platform level: glass box around the viaduct
  {
    const [x, , z] = W(off, 0);
    cb.get(x, z, 'glass').box(x, H + 1.6, z, 19, 7.6, 64, ry, C('#bcd6ea'), { faces: '+x-x+z-z', tile: FACADE_TILE.glass, uvOff: [0, 0.4] });
    cb.get(x, z, 'plain').box(x, H - 2.6, z, 19, 0.8, 64, ry, COL.station, { faceColors: { '-y': C('#f4efe6') } });
    // recessed light panels on the soffit
    for (let al = -28; al <= 28; al += 7) {
      for (const dl of [-5, 0, 5]) {
        const [lx, , lz] = W(off + dl, al);
        cb.get(lx, lz, 'emissive').box(lx, H - 3.02, lz, 1.6, 0.06, 1.6, ry, C('#fff4dc').multiplyScalar(1.4), { faces: '-y' });
      }
    }
    cb.get(x, z, 'plain').box(x, H + 5.6, z, 19.6, 0.5, 64.6, ry, trim);
    // curved roof: half cylinder squashed
    const roof = new THREE.CylinderGeometry(10.5, 10.5, 66, 20, 1, false, Math.PI / 2, Math.PI);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, H + 5.85, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, ry, 0, 'YXZ')),
      new THREE.Vector3(1, 1, 0.22)
    );
    cb.get(x, z, 'plain').addGeometry(roof, m, C('#f2efe9'));
    occ.markRect(x, z, 22, 68, ry, 2);
  }
  // concourse spanning the whole road
  const d0 = -CROSS.walkEnd - 1;
  const d1 = CROSS.farWalkEnd + 1;
  {
    const [x, , z] = W((d0 + d1) / 2, 0);
    const width = d1 - d0;
    cb.get(x, z, 'plain').box(x, 8.4, z, width, 4.2, 20, ry, COL.station, { faceColors: { '-y': C('#f4efe6') } });
    cb.get(x, z, 'plain').box(x, 10.6, z, width + 0.6, 0.4, 20.6, ry, trim);
    // strip lights on the concourse soffit
    for (const al of [-6, 0, 6]) {
      const [lx, , lz] = W((d0 + d1) / 2, al);
      cb.get(lx, lz, 'emissive').box(lx, 6.25, lz, width - 3, 0.1, 0.35, ry, C('#fff1d6').multiplyScalar(1.2), { faces: '-y' });
    }
    // lit window band on the faces the racers see
    cb.get(x, z, 'emissive').box(x, 10.0, z, width - 1, 0.8, 20.15, ry, C('#ffe2a8').multiplyScalar(1.2), { faces: '+z-z' });
    occ.markRect(x, z, width + 4, 24, ry, 2);
  }
  // columns
  for (const d of [d0 + 1.2, off, d1 - 1.2]) {
    for (const al of [-8.5, 8.5]) {
      const [x, , z] = W(d, al);
      cb.get(x, z, 'plain').box(x, 3.15, z, 1.1, 6.3, 1.1, ry, COL.column);
    }
  }
  // staircases down to both footpaths
  for (const d of [-CROSS.walkEnd + 1.6, CROSS.farWalkEnd - 1.6]) {
    const a = new THREE.Vector3(...W(d, -10, 6.4));
    const b = new THREE.Vector3(...W(d, -26, 0.3));
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
    const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
    cb.get(mid.x, mid.z, 'plain').addGeometry(new THREE.BoxGeometry(2.4, 0.45, len), m, C('#b8b0a6'));
    // thin side walls with a coloured handrail
    for (const sx of [-1.25, 1.25]) {
      const off = new THREE.Vector3(sx, 0.55, 0).applyQuaternion(q);
      const wm = new THREE.Matrix4().compose(mid.clone().add(off), q, new THREE.Vector3(1, 1, 1));
      cb.get(mid.x, mid.z, 'plain').addGeometry(new THREE.BoxGeometry(0.12, 1.0, len), wm, C('#d9d2c8'));
      const rm = new THREE.Matrix4().compose(mid.clone().add(off).add(new THREE.Vector3(0, 0.55, 0)), q, new THREE.Vector3(1, 1, 1));
      cb.get(mid.x, mid.z, 'plain').addGeometry(new THREE.BoxGeometry(0.16, 0.1, len), rm, trim);
    }
    // canopy over the stairs
    const cm = new THREE.Matrix4().compose(mid.clone().add(new THREE.Vector3(0, 2.6, 0)), q, new THREE.Vector3(1, 1, 1));
    cb.get(mid.x, mid.z, 'plain').addGeometry(new THREE.BoxGeometry(3.0, 0.12, len), cm, trim.clone().multiplyScalar(0.9));
    occ.markRect(mid.x, mid.z, 4, len + 2, Math.atan2(dir.x, dir.z), 2);
  }
  // name boards facing both directions
  const keyByName = { 'CYBER CITY': 'st_rapid_cyber', SIKANDERPUR: 'st_sikanderpur', 'IFFCO CHOWK': 'st_iffco', 'M.G. ROAD': 'st_mgroad' };
  const item = atlas.get(keyByName[st.name]);
  const bw = 16;
  const bh = bw / item.aspect;
  {
    const [x, , z] = W(0.5, -10.15);
    addSignQuad(cb.get(x, z, 'signBoard'), item, x, 7.95, z, bw, bh, ry + Math.PI);
  }
  {
    const [x, , z] = W(CROSS.oppStart + 7, 10.15);
    addSignQuad(cb.get(x, z, 'signBoard'), item, x, 7.95, z, bw, bh, ry);
  }
  // board on the platform level too (visible from far away)
  {
    const [x, , z] = W(off, -32.2);
    addSignQuad(cb.get(x, z, 'signBoard'), item, x, H + 3.2, z, 17, 17 / item.aspect, ry + Math.PI);
  }
}

// ---------------------------------------------------------------------------
class Trains {
  constructor(path, stationUs, rnd) {
    this.path = path;
    this.group = new THREE.Group();
    const cars = 4;
    const carLen = 20;
    this.cars = cars;
    this.carLen = carLen;
    // one car geometry, vertex coloured
    const body = new GeoBuilder();
    const steel = C('#d4d8de');
    body.box(0, 2.0, 0, 3.1, 3.3, carLen - 0.6, 0, steel);
    body.box(0, 3.75, 0, 2.7, 0.3, carLen - 1.2, 0, C('#9aa1ab'));
    body.box(0, 0.55, 0, 2.6, 0.5, carLen - 3, 0, C('#2a2a30'));
    const win = new GeoBuilder();
    const lit = C('#ffe6b0').multiplyScalar(1.6);
    for (const sx of [-1, 1]) {
      win.box(sx * 1.56, 2.45, 0, 0.04, 1.0, carLen - 3, 0, lit);
      for (const dz of [-6, 0, 6]) body.box(sx * 1.57, 1.9, dz, 0.05, 2.3, 1.3, 0, C('#3a4050'));
    }
    this.bodyGeo = body.toGeometry();
    this.winGeo = win.toGeometry();
    const stripeRed = new GeoBuilder();
    for (const sx of [-1, 1]) stripeRed.box(sx * 1.56, 1.25, 0, 0.05, 0.28, carLen - 0.8, 0, C('#ffffff'));
    this.stripeGeo = stripeRed.toGeometry();

    const bodyMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP_SOFT });
    const winMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.trains = [
      { track: 1.9, u: 0, dir: 1, v: 0, dwell: 4, color: C('#d9302e'), target: 0 },
      { track: -1.9, u: path.length - 60, dir: -1, v: 0, dwell: 0, color: C('#1b62c9'), target: 0 },
    ];
    const minU = carLen * cars * 0.5 + 6;
    const maxU = path.length - carLen * cars * 0.5 - 2;
    this.stops = [minU, ...stationUs.filter((u) => u > minU + 10 && u < maxU - 10), maxU].sort((a, b) => a - b);
    this.trains[0].u = minU;
    for (const t of this.trains) {
      t.meshBody = new THREE.InstancedMesh(this.bodyGeo, bodyMat, cars);
      t.meshWin = new THREE.InstancedMesh(this.winGeo, winMat, cars);
      const stripeMat = new THREE.MeshBasicMaterial({ color: t.color });
      t.meshStripe = new THREE.InstancedMesh(this.stripeGeo, stripeMat, cars);
      for (const m of [t.meshBody, t.meshWin, t.meshStripe]) {
        m.frustumCulled = false;
        m.castShadow = m === t.meshBody;
        this.group.add(m);
      }
      t.stopIdx = t.dir > 0 ? 1 : this.stops.length - 2;
    }
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._t = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
    this._y = new THREE.Vector3(0, 1, 0);
  }

  update(dt) {
    const vmax = 16;
    const acc = 1.2;
    for (const t of this.trains) {
      if (t.dwell > 0) {
        t.dwell -= dt;
      } else {
        const target = this.stops[t.stopIdx];
        const dist = (target - t.u) * t.dir;
        if (dist <= 0.05) {
          t.u = target;
          t.v = 0;
          t.dwell = 7;
          t.stopIdx += t.dir;
          if (t.stopIdx < 0 || t.stopIdx >= this.stops.length) {
            t.dir *= -1;
            t.stopIdx = Math.max(0, Math.min(this.stops.length - 1, t.stopIdx + 2 * t.dir));
          }
        } else {
          const vBrake = Math.sqrt(2 * acc * dist);
          t.v = Math.min(vmax, t.v + acc * dt, vBrake);
          t.u += t.v * dt * t.dir;
        }
      }
      for (let c = 0; c < this.cars; c++) {
        const u = t.u + (c - (this.cars - 1) / 2) * (this.carLen + 0.6);
        this.path.at(u, this._p, this._t);
        const rx = -this._t.z;
        const rz = this._t.x;
        this._p.x += rx * t.track;
        this._p.z += rz * t.track;
        this._p.y = METRO_H + 0.15;
        this._q.setFromAxisAngle(this._y, Math.atan2(this._t.x, this._t.z));
        this._m.compose(this._p, this._q, this._s);
        t.meshBody.setMatrixAt(c, this._m);
        t.meshWin.setMatrixAt(c, this._m);
        t.meshStripe.setMatrixAt(c, this._m);
      }
      t.meshBody.instanceMatrix.needsUpdate = true;
      t.meshWin.instanceMatrix.needsUpdate = true;
      t.meshStripe.instanceMatrix.needsUpdate = true;
    }
  }
}
