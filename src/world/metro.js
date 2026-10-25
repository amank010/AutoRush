import * as THREE from 'three';
import { ChunkedBuilder, GeoBuilder } from '../core/GeoBuilder.js';
import { FACADE_TILE, mulberry32 } from './textures.js';
import { RAMP_SOFT, INSTANCED_DEPTH_PLAIN } from './materials.js';
import { addSignQuad } from './signs.js';
import { CROSS } from '../track/roadMesh.js';
import { geoFrame } from '../track/route.js';
import { TrackGrid } from './streets.js';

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
  const { track } = world;
  const group = new THREE.Group();
  group.name = 'metro';
  if (track.layout.metro) trackLine(world, group, track.layout.metro);
  for (const line of track.layout.metroLines || []) {
    const pts = track.geo?.metro?.[line.key];
    if (pts && pts.length > 1) freeLine(world, group, line, pts);
  }
  return group;
}

/**
 * A line on the median of the race road (the Yellow Line on MG Road),
 * running on along its real route beyond both ends (cfg.before / cfg.after,
 * real metres), with stations straddling the road.
 */
function trackLine(world, group, cfg) {
  const { track, mats } = world;
  const cb = new ChunkedBuilder(200);
  const rnd = mulberry32(77);
  const frame = track.layout.geo ? geoFrame(track.layout.geo) : null;
  const real = (list) => (frame && list ? list.map(([x, z]) => {
    const [gx, gz] = frame.toGame(x, z);
    return new THREE.Vector3(gx, METRO_H, gz);
  }) : []);

  // ---------------------------------------------------------------- path
  const s0 = track.cpS[cfg.from[0]] + cfg.from[1];
  const s1 = track.cpS[cfg.to[0]] + cfg.to[1];
  const raw = real(cfg.before);
  const fr = {};
  for (let s = s0; s <= s1; s += 10) {
    track.frameAt(s, fr);
    raw.push(new THREE.Vector3(fr.x + fr.rx * cfg.offset, METRO_H, fr.z + fr.rz * cfg.offset));
  }
  track.frameAt(s1, fr);
  const endP = new THREE.Vector3(fr.x + fr.rx * cfg.offset, METRO_H, fr.z + fr.rz * cfg.offset);
  for (let e = 40; e <= (cfg.extendEnd || 0); e += 40) raw.push(endP.clone().add(new THREE.Vector3(fr.tx * e, 0, fr.tz * e)));
  raw.push(...real(cfg.after));
  const smooth = new THREE.CatmullRomCurve3(raw, false, 'centripetal');
  const pts = smooth.getSpacedPoints(Math.ceil(smooth.getLength() / 2));
  const path = viaduct(world, cb, group, pts);
  world.metroPath = path;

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
}

// real station names -> their name boards (signs.js)
const STATION_KEYS = {
  'Cyber City': 'st_rapid_cyber',
  'Moulsari Avenue': 'st_moulsari',
  'Phase 3': 'st_phase3',
  'DLF Phase 2': 'st_phase2',
  'DLF Phase 1': 'st_phase1',
  'Belvedere Towers': 'st_belvedere',
  Sikanderpur: 'st_sikanderpur',
};

/**
 * A line along its own real route (the Rapid Metro round Cyber City, from
 * the map data). Where it runs alongside the race road or the expressway it
 * is moved out to the verge, so its piers never stand in a carriageway;
 * crossing over a road is fine. Its stations sit on the viaduct.
 */
function freeLine(world, group, line, raw) {
  const { track, mats } = world;
  const cb = new ChunkedBuilder(200);
  const grid = world.trackGrid || (world.trackGrid = new TrackGrid(track));
  // dense polyline
  let P = [];
  for (let k = 1; k < raw.length; k++) {
    const [ax, az] = raw[k - 1];
    const [bx, bz] = raw[k];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 4));
    for (let j = 0; j < n; j++) P.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n]);
  }
  P.push(raw[raw.length - 1]);
  const near = {};
  const CLEAR = CROSS.walkEnd + 3; // viaduct centre this far from the race road's centreline at least
  const pushOut = (pts) =>
    pts.map(([x, z], k) => {
      const a = pts[Math.max(0, k - 2)];
      const b = pts[Math.min(pts.length - 1, k + 2)];
      const tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const ptx = (b[0] - a[0]) / tl;
      const ptz = (b[1] - a[1]) / tl;
      const n = grid.nearest(x, z, near);
      if (n && n.dist < CROSS.farWalkEnd + 8) {
        const i = n.i;
        const along = Math.abs(ptx * track.tx[i] + ptz * track.tz[i]) > 0.8;
        const elev = track.y[i] > 0.25;
        if (along || elev) {
          const rx = -track.tz[i];
          const rz = track.tx[i];
          let lo = -CLEAR;
          let hi = elev ? CLEAR : track.divided?.[i] ? CROSS.farWalkEnd + 3 : CLEAR;
          if (n.d > lo && n.d < hi) {
            const to = n.d - lo < hi - n.d ? lo : hi;
            return [x + rx * (to - n.d), z + rz * (to - n.d)];
          }
        }
      }
      const h = world.highwayFrame?.(x, z);
      if (h && Math.abs(h.d) < 18) {
        // alongside the expressway: out onto its verge
        const to = (h.d < 0 ? -18 : 18) - h.d;
        return [x + h.nx * to, z + h.nz * to];
      }
      return [x, z];
    });
  const smoothPass = (pts) => pts.map((p, k) => {
    if (k < 3 || k > pts.length - 4) return p;
    let sx = 0;
    let sz = 0;
    for (let j = -3; j <= 3; j++) {
      sx += pts[k + j][0];
      sz += pts[k + j][1];
    }
    return [sx / 7, sz / 7];
  });
  for (let pass = 0; pass < 3; pass++) P = smoothPass(pushOut(P));
  P = pushOut(P);
  // only the part near the city
  const bb = track.layout.cityBounds;
  const inCity = ([x, z]) => x > bb.minX - 120 && x < bb.maxX + 120 && z > bb.minZ - 120 && z < bb.maxZ + 120;
  let best = [];
  let cur = [];
  for (const p of P) {
    if (inCity(p)) cur.push(p);
    else {
      if (cur.length > best.length) best = cur;
      cur = [];
    }
  }
  if (cur.length > best.length) best = cur;
  if (best.length < 10) return;
  const curve = new THREE.CatmullRomCurve3(best.map(([x, z]) => new THREE.Vector3(x, METRO_H, z)), false, 'centripetal');
  const pts = curve.getSpacedPoints(Math.ceil(curve.getLength() / 2));
  const path = viaduct(world, cb, group, pts);

  // stations on the viaduct
  const stationUs = [];
  for (const st of track.geo.stations) {
    if (st.line !== line.key) continue;
    const u = path.nearestU(st.x, st.z);
    const p = path.at(u, new THREE.Vector3());
    if (Math.hypot(p.x - st.x, p.z - st.z) > 40 || u < 30 || u > path.length - 30) continue;
    const key = STATION_KEYS[st.name];
    viaductStation(world, cb, path, u, key);
    stationUs.push(u);
  }
  cb.build(group, {
    plain: mats.plain,
    glass: mats.glass,
    emissive: mats.emissiveVC,
    signBoard: world.signMats.board,
  }, new Set(['plain', 'glass']));
  const trains = new Trains(path, stationUs, mulberry32(78));
  group.add(trains.group);
  world.animated.push(trains);
}

/** A station box on the viaduct at path position u, with name boards at both ends. */
function viaductStation(world, cb, path, u, key) {
  const { occ, atlas } = world;
  const p = path.at(u, new THREE.Vector3());
  const tan = new THREE.Vector3();
  path.at(u + 1, new THREE.Vector3(), tan);
  const ry = Math.atan2(tan.x, tan.z);
  const H = METRO_H;
  cb.get(p.x, p.z, 'glass').box(p.x, H + 1.6, p.z, 13, 7.6, 46, ry, C('#bcd6ea'), { faces: '+x-x+z-z', tile: FACADE_TILE.glass, uvOff: [0, 0.4] });
  cb.get(p.x, p.z, 'plain').box(p.x, H - 2.6, p.z, 13, 0.8, 46, ry, COL.station, { faceColors: { '-y': C('#f4efe6') } });
  cb.get(p.x, p.z, 'plain').box(p.x, H + 5.6, p.z, 13.6, 0.5, 46.6, ry, COL.stationTrim);
  const roof = new THREE.CylinderGeometry(7.4, 7.4, 48, 16, 1, false, Math.PI / 2, Math.PI);
  const m = new THREE.Matrix4().compose(new THREE.Vector3(p.x, H + 5.85, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, ry, 0, 'YXZ')), new THREE.Vector3(1, 1, 0.22));
  cb.get(p.x, p.z, 'plain').addGeometry(roof, m, C('#f2efe9'));
  occ.markRect(p.x, p.z, 16, 50, ry, 2);
  world.clear.markRect(p.x, p.z, 15, 48, ry, H - 3.1, H + 8.2);
  if (!key) return;
  const item = atlas.get(key);
  if (!item) return;
  for (const f of [-1, 1]) {
    const bx = p.x + tan.x * f * 23.4;
    const bz = p.z + tan.z * f * 23.4;
    addSignQuad(cb.get(bx, bz, 'signBoard'), item, bx, H + 3.2, bz, 12, 12 / item.aspect, ry + (f > 0 ? 0 : Math.PI));
  }
}

/**
 * Viaduct deck, girders, terminus blocks, pillars (kept off the roads),
 * catenary masts and wires along pts. Returns the arc-length path.
 */
function viaduct(world, cb, group, pts) {
  const { track, occ } = world;
  const path = new Path(pts);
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
    // keep buildings out from under the viaduct, and tall props clear of it
    occ.markCircle(a.x, a.z, 6, 2);
    world.clear.markRect((a.x + b.x) / 2, (a.z + b.z) / 2, HALF * 2 + 0.6, a.distanceTo(b) + 0.5, Math.atan2(tan.x, tan.z), bot, top + 6.5);
  }
  // terminus buffer blocks
  for (const [a, b] of [[pts[0], pts[1]], [pts[pts.length - 1], pts[pts.length - 2]]]) {
    tan.subVectors(b, a).normalize();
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
    const bad = () => onRoadSurface(track, P.x, P.z, 0.9) || world.noPier?.(P.x, P.z);
    if (bad()) {
      // try shifting a little along the path
      let placed = false;
      for (const du of [-5, 5, -9, 9]) {
        path.at(u + du, P, tan);
        if (!bad()) {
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
    world.clear.markRect(P.x, P.z, 2.6, 2.6, ry, -1, colH);
    world.clear.markRect(P.x, P.z, 7.6, 2.6, ry, colH, METRO_H);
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

  return path;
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
    world.clear.markRect(x, z, 21, 66, ry, H - 3.1, H + 8.2);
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
    world.clear.markRect(x, z, width + 1, 21, ry, 6.2, 10.9);
  }
  // columns
  for (const d of [d0 + 1.2, off, d1 - 1.2]) {
    for (const al of [-8.5, 8.5]) {
      const [x, , z] = W(d, al);
      cb.get(x, z, 'plain').box(x, 3.15, z, 1.1, 6.3, 1.1, ry, COL.column);
      world.clear.markRect(x, z, 1.5, 1.5, ry, -1, 6.3);
    }
  }
  // staircases up from both footpaths to the concourse
  for (const d of [-CROSS.walkEnd + 1.7, CROSS.farWalkEnd - 1.7]) buildStairs(cb, occ, fr, d, -10, trim, world.clear);
  // name boards facing both directions
  const keyByName = { 'CYBER CITY': 'st_rapid_cyber', SIKANDERPUR: 'st_sikanderpur', 'M.G. ROAD': 'st_mgroad' };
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
// Station staircase: two flights of real steps with a half landing, solid
// concrete balustrades from the soffit up to the handrail, a column under the
// landing, a canopy on posts, and a lit doorway into the concourse.
const STAIR = {
  floor: 6.75, // concourse floor level
  pave: 0.22, // footpath top (kerb height, roadMesh CURB_H)
  width: 2.3, // clear width between the balustrades
  wall: 0.2, // balustrade thickness
  rail: 1.05, // handrail height above the step nosings
  waist: 0.38, // slab thickness under the steps
  tread: 0.29,
  risers: 19, // per flight
  topLanding: 1.7,
  midLanding: 1.9,
  foot: 1.2, // paved apron at the bottom
  canopy: 2.75, // canopy height above the nosings
};

/**
 * Walking-line profile of the staircase in (run, height): run 0 is the
 * concourse face, increasing away from the station down to the footpath.
 * Returns the stepped top outline, the smooth pitch line through the nosings
 * (used for walls, rails and canopy), and the underside.
 */
function stairProfile() {
  const S = STAIR;
  // the bottom step and apron stand a few cm proud of the footpath: at exactly
  // footpath height the two surfaces z-fight and flicker as the camera moves
  const base = S.pave + 0.05; // (also clear of lamp pools, drawn 3 cm up)
  const rise = (S.floor - base) / (2 * S.risers);
  const run = S.tread * S.risers;
  const yMid = base + rise * S.risers;
  const z1 = S.topLanding; // top of flight 1
  const z2 = z1 + run; // mid landing start
  const z3 = z2 + S.midLanding; // flight 2 start
  const z4 = z3 + run; // foot of the stairs
  const zEnd = z4 + S.foot;
  const top = [[0, S.floor], [z1, S.floor]];
  const flight = (z0, y0) => {
    for (let i = 0; i < S.risers; i++) {
      top.push([z0 + i * S.tread, y0 - (i + 1) * rise]);
      top.push([z0 + (i + 1) * S.tread, y0 - (i + 1) * rise]);
    }
  };
  flight(z1, S.floor);
  top.push([z3, yMid]);
  flight(z3, yMid);
  top.push([zEnd, base]);
  // pitch line through the nosings (flat along the landings)
  const pitch = [[0, S.floor], [z1, S.floor], [z2, yMid], [z3, yMid], [z4, base], [zEnd, base]];
  // underside: parallel to the pitch, meeting the ground under flight 2
  const w = S.waist;
  const slope = (S.floor - yMid) / run;
  const zGround = z4 - (w - base) / slope;
  const under = [[zGround, 0], [z3, yMid - w], [z2, yMid - w], [z1, S.floor - w], [0, S.floor - w]];
  return { top, pitch, under, z1, z2, z3, z4, zEnd, zGround, yMid, rise };
}

/** Extrude a (run, height) polygon across the stair width, x from x0 to x1. */
function profileSlab(pts, x0, x1) {
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: false, curveSegments: 1 });
  // shape x -> run (local +z), shape y -> height, extrusion -> across (local
  // -x, so the matrix is a rotation and keeps the triangle winding)
  g.applyMatrix4(new THREE.Matrix4().set(0, 0, -1, x1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
  return g;
}

/** Vertex colours by facing: bright treads, mid risers/walls, dark soffits. */
function shadeByNormal(g, up, side, down) {
  const n = g.attributes.normal;
  const col = new Float32Array(n.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n.count; i++) {
    const ny = n.getY(i);
    c.copy(ny > 0.5 ? up : ny < -0.5 ? down : side);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function buildStairs(cb, occ, fr, d, along, trim, clear) {
  const S = STAIR;
  const P = stairProfile();
  const hw = S.width / 2;
  // local frame: +z runs away from the concourse face (opposite to the
  // track tangent), x across the flight, y is world height
  const ox = fr.x + fr.rx * d + fr.tx * along;
  const oz = fr.z + fr.rz * d + fr.tz * along;
  const ry = Math.atan2(-fr.tx, -fr.tz);
  const M = new THREE.Matrix4().makeRotationY(ry).setPosition(ox, 0, oz);
  const at = (lz) => [ox - fr.tx * lz, oz - fr.tz * lz];
  const [mx, mz] = at(P.zEnd / 2);
  const g = (key) => cb.get(mx, mz, key);
  const WHITE = C('#ffffff');
  const pitchAt = (z) => {
    const p = P.pitch;
    for (let i = 1; i < p.length; i++) {
      if (z <= p[i][0]) return p[i - 1][1] + ((z - p[i - 1][0]) / (p[i][0] - p[i - 1][0] || 1)) * (p[i][1] - p[i - 1][1]);
    }
    return p[p.length - 1][1];
  };

  // steps + landings, solid down to the soffit
  const body = [...P.top, [P.zEnd, 0], ...P.under];
  g('plain').addGeometry(shadeByNormal(profileSlab(body, -hw, hw), C('#ddd5ca'), C('#bfb6aa'), C('#9d9489')), M, WHITE);

  // balustrades: solid from the soffit to the handrail, both sides
  const railTop = P.pitch.map(([z, y]) => [z, y + S.rail]);
  const wallPts = [...railTop, [P.zEnd, 0], ...P.under];
  const coping = [...railTop.map(([z, y]) => [z, y + 0.1]), ...railTop.slice().reverse().map(([z, y]) => [z, y - 0.02])];
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? -hw - S.wall : hw;
    g('plain').addGeometry(shadeByNormal(profileSlab(wallPts, x0, x0 + S.wall), C('#e6dfd4'), C('#d6cec3'), C('#a39a8f')), M, WHITE);
    g('plain').addGeometry(profileSlab(coping, x0 - 0.03, x0 + S.wall + 0.03), M, trim);
    // chunky end post at the foot
    const ep = new THREE.Matrix4().makeTranslation(sx * (hw + S.wall / 2), (S.pave + S.rail + 0.25) / 2, P.zEnd - 0.2);
    g('plain').addGeometry(new THREE.BoxGeometry(S.wall + 0.16, S.pave + S.rail + 0.25, 0.4), M.clone().multiply(ep), C('#d6cec3'));
  }

  // column under the half landing, and a footing under the top landing
  {
    const h = P.yMid - S.waist;
    const cm = new THREE.Matrix4().makeTranslation(0, h / 2, (P.z2 + P.z3) / 2);
    g('plain').addGeometry(new THREE.BoxGeometry(0.75, h, 0.75), M.clone().multiply(cm), C('#c9c0b4'));
    const h2 = S.floor - S.waist;
    const cm2 = new THREE.Matrix4().makeTranslation(0, h2 / 2, S.topLanding * 0.55);
    g('plain').addGeometry(new THREE.BoxGeometry(0.75, h2, 0.75), M.clone().multiply(cm2), C('#c9c0b4'));
  }

  // canopy: follows the flights, carried on slim posts off the balustrades
  {
    const roofY = P.pitch.map(([z, y]) => [z, y + S.canopy]);
    roofY[0][0] = -0.3;
    roofY[roofY.length - 1][0] = P.zEnd + 0.5;
    const t = 0.16;
    const roof = [...roofY.map(([z, y]) => [z, y + t]), ...roofY.slice().reverse()];
    const ow = hw + S.wall + 0.45;
    g('plain').addGeometry(shadeByNormal(profileSlab(roof, -ow, ow), trim, trim.clone().multiplyScalar(0.8), C('#e9e4dc')), M, WHITE);
    // light strip under the canopy edge
    const strip = [...roofY.map(([z, y]) => [z, y + 0.005]), ...roofY.slice().reverse().map(([z, y]) => [z, y - 0.06])];
    g('emissive').addGeometry(profileSlab(strip, -0.25, 0.25), M, C('#fff1d6').multiplyScalar(1.1));
    for (let z = 0.6; z < P.zEnd; z += 3.2) {
      const y0 = pitchAt(z) + S.rail + 0.08;
      const h = S.canopy - S.rail - 0.08;
      for (const sx of [-1, 1]) {
        const pm = new THREE.Matrix4().makeTranslation(sx * (hw + S.wall / 2), y0 + h / 2, z);
        g('plain').addGeometry(new THREE.BoxGeometry(0.1, h, 0.1), M.clone().multiply(pm), C('#5b6270'));
      }
    }
  }

  // doorway into the concourse at the top landing
  {
    const fm = new THREE.Matrix4().makeTranslation(0, S.floor + 1.3, -0.08);
    g('plain').addGeometry(new THREE.BoxGeometry(S.width + 0.9, 2.6, 0.36), M.clone().multiply(fm), trim);
    const dm = new THREE.Matrix4().makeTranslation(0, S.floor + 1.18, 0.12);
    g('emissive').addGeometry(new THREE.BoxGeometry(S.width - 0.1, 2.3, 0.04), M.clone().multiply(dm), C('#ffe4b8').multiplyScalar(0.9));
    // door mullion
    const mm = new THREE.Matrix4().makeTranslation(0, S.floor + 1.18, 0.15);
    g('plain').addGeometry(new THREE.BoxGeometry(0.08, 2.3, 0.04), M.clone().multiply(mm), C('#3a3f4a'));
  }

  occ.markRect(mx, mz, S.width + 2 * S.wall + 1.5, P.zEnd + 1.5, ry, 2);
  clear.markRect(mx, mz, S.width + 2 * S.wall + 1.4, P.zEnd + 0.6, ry, -1, S.floor + S.canopy + 0.5);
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
        m.customDepthMaterial = INSTANCED_DEPTH_PLAIN;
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
