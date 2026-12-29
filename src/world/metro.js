import * as THREE from 'three';
import { ChunkedBuilder, GeoBuilder } from '../core/GeoBuilder.js';
import { FACADE_TILE, mulberry32 } from './textures.js';
import { RAMP_SOFT, INSTANCED_DEPTH_PLAIN } from './materials.js';
import { addSignQuad } from './signs.js';
import { CROSS } from '../track/roadMesh.js';
import { geoFrame } from '../track/route.js';
import { TrackGrid } from './streets.js';
import { oneRoute, stopAtCrossing, untangle, straightStretch, STATION_LEN } from './metroLine.js';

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
    if (track.medianCut?.[i] && d > 0 && d < CROSS.oppStart) return true; // (an opening in the median)
    if (track.elevated[i] && Math.abs(d) < CROSS.parapetOuter + margin) return true;
  }
  return false;
}

/** Arc-length parameterised polyline. */
export class Path {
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
  /** Path position nearest (x, z), of those from lo to hi along it. */
  nearestU(x, z, lo = 0, hi = this.length) {
    let best = lo;
    let bd = Infinity;
    for (let i = 0; i < this.p.length; i++) {
      if (this.cum[i] < lo || this.cum[i] > hi) continue;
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
function freeLine(world, group, line, route) {
  const { track, mats } = world;
  const cb = new ChunkedBuilder(200);
  const grid = world.trackGrid || (world.trackGrid = new TrackGrid(track));
  const raw = oneRoute(route);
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
  // (pushed out to a verge the line can double back on itself: no viaduct does that)
  P = untangle(P);
  for (let pass = 0; pass < 4; pass++) P = smoothPass(P);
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
  const pts = stopAtCrossing(curve.getSpacedPoints(Math.ceil(curve.getLength() / 2)));
  const path = viaduct(world, cb, group, pts);

  // stations on the viaduct (those nearest the race road first: they have first call on it)
  const stationUs = [];
  const away = (st) => {
    const i = track._globalNearest(st.x, st.z);
    return Math.hypot(track.x[i] - st.x, track.z[i] - st.z);
  };
  for (const st of track.geo.stations.filter((st) => st.line === line.key).sort((a, b) => away(a) - away(b))) {
    // (where the loop closes the line passes a station twice: not at the very end)
    const u = path.nearestU(st.x, st.z, 30, path.length - 60);
    const p = path.at(u, new THREE.Vector3());
    if (Math.hypot(p.x - st.x, p.z - st.z) > 40) continue;
    stationUs.push(viaductStation(world, cb, path, u, STATION_KEYS[st.name], st.name, st));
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

/**
 * A station box on the viaduct near path position u0, with name boards at
 * both ends. Returns the path position it ended up at (the trains stop there).
 */
/**
 * A station's body, the way Delhi's are built, in layers from the ground up: a
 * curved metal belly under the concourse; a band of coloured panels with a joint
 * between each; the platform's wall behind deep horizontal louvres (dark behind
 * them, so each slat throws its own line of shade); a coloured fascia; a roof that
 * overhangs it all; glass at the ends. (x, z): its centre; W, L: its size.
 */
function stationBody(cb, x, z, ry, W, L, H, band, roofR, drop = 3.2, rapid = false) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
  const plain = cb.get(x, z, 'plain');
  // the belly: a flat soffit curving up to the sides
  const belly = new THREE.Shape();
  const hw = W / 2 + 0.5;
  const y0 = -drop; // (how far it hangs: over a road, not so far that it hides what's behind it)
  const y1 = 0;
  belly.moveTo(-hw, y1);
  belly.quadraticCurveTo(-hw + 0.2, y0, -hw + 2.8, y0);
  belly.lineTo(hw - 2.8, y0);
  belly.quadraticCurveTo(hw - 0.2, y0, hw, y1);
  belly.closePath();
  const bellyGeo = new THREE.ExtrudeGeometry(belly, { depth: L, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -L / 2);
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, H - 2.2, z), q, new THREE.Vector3(1, 1, 1));
  plain.addGeometry(bellyGeo, m, C('#d9dcde'));
  // ribs across the belly: the joints between its sheets
  for (let lz = -L / 2; lz <= L / 2 + 0.01; lz += L / Math.round(L / 3.2)) {
    const [rx, rz] = at(0, lz);
    plain.box(rx, H - 2.16 - drop, rz, W - 3.6, 0.05, 0.1, ry, C('#a9acaf'));
  }
  // the panel band
  const panels = Math.round(L / 3.2);
  const pw = L / panels;
  for (const sd of [-1, 1]) {
    for (let k = 0; k < panels; k++) {
      const [px, pz] = at(sd * (W / 2 + 0.34), -L / 2 + pw * (k + 0.5));
      plain.box(px, H - 1.5, pz, 0.14, 1.4, pw - 0.07, ry, band);
    }
    // dark behind the joints
    const [bx, bz] = at(sd * (W / 2 + 0.22), 0);
    plain.box(bx, H - 1.5, bz, 0.12, 1.4, L, ry, C('#20242c'));
  }
  // ...and the box closed at both ends, beside the deck that runs in
  plain.box(x, H - 1.5, z, W + 0.84, 1.44, L + 0.08, ry, band, { faces: '+z-z' });
  // the platform's wall, dark, behind its louvres (the Rapid Metro's are solid, in
  // crimson, with a ribbon of windows along them)
  plain.box(x, H + 1.9, z, W, 5.4, L, ry, rapid ? CRIMSON : C('#3a3e45'), { faces: '+x-x' });
  for (const sd of [-1, 1]) {
    if (rapid) {
      const [gx, gz] = at(sd * 0.02, 0);
      cb.get(gx, gz, 'glass').box(gx, H + 2.3, gz, W + 0.1, 2, L - 3, ry, C('#bcd6ea'), { faces: '+x-x', tile: [Math.round(L / 3.2), 1] });
      continue;
    }
    for (let y = H - 0.55; y < H + 4.3; y += 0.32) {
      const [lx, lz] = at(sd * (W / 2 + 0.16), 0);
      plain.box(lx, y, lz, 0.34, 0.07, L, ry, C('#c8c3b9'));
    }
    // posts every few metres through them
    for (let k = 0; k <= panels / 2; k++) {
      const [px, pz] = at(sd * (W / 2 + 0.36), -L / 2 + pw * 2 * k);
      plain.box(px, H + 1.9, pz, 0.14, 5, 0.24, ry, C('#7b7d80'));
    }
  }
  // the fascia and the roof over it
  plain.box(x, H + 4.75, z, W + 1.5, 0.6, L + 1.5, ry, rapid ? SILVER : C('#a8483a'), { faces: '+x-x+z-z-y' });
  plain.box(x, H + 5.1, z, W + 1.7, 0.14, L + 1.7, ry, C('#d9d4ca'));
  const squash = rapid ? 0.42 : 0.2;
  barrelRoof(plain, x, H + 5.15, z, ry, roofR, L + 1.2, squash, C('#d7d3cb'), rapid ? [at(0, -L / 2), at(0, -L / 6), at(0, L / 6), at(0, L / 2)] : []);
  // seams along the roof
  if (!rapid) for (let k = -3; k <= 3; k++) {
    const a = (k / 3.6) * (Math.PI / 2);
    const [rx, rz] = at(Math.sin(a) * roofR * 1.003, 0);
    plain.box(rx, H + 5.15 + Math.cos(a) * roofR * 0.2 + 0.02, rz, 0.1, 0.05, L + 1.2, ry, C('#b5b1a9'));
  }
  // glass at the ends, the concourse's slab under it
  cb.get(x, z, 'glass').box(x, H + 1.9, z, W - 0.2, 5.4, L + 0.05, ry, C('#bcd6ea'), { faces: '+z-z', tile: FACADE_TILE.glass, uvOff: [0, 0.4] });
  plain.box(x, H - 2.6, z, W, 0.8, L, ry, COL.station);
}

function viaductStation(world, cb, path, u0, key, name = '', real = null) {
  const { occ, atlas, track } = world;
  const spot = straightStretch(path, u0);
  if (!spot) return u0;
  const p = new THREE.Vector3(spot.x, METRO_H, spot.z);
  const tan = new THREE.Vector3(spot.tx, 0, spot.tz);
  const ry = Math.atan2(tan.x, tan.z);
  const H = METRO_H;
  (world.stationBoxes ||= []).push({ name, x: p.x, z: p.z, ry, u: spot.u, wander: spot.wander, path });
  const item = key && atlas.get(key);
  // a real station by the race road stands over it; one name to a track (Sikanderpur's
  // two lines meet at one station, and the Yellow Line's already has it over the road)
  const named = !item || world.stationNames.some((n) => n.key === key);
  const hall = !named && real ? hallPlace(world, real) : null;
  // (the platform right over the road's station: it mustn't hang down in front of the name)
  const overhead = !!hall && Math.hypot(hall.x - p.x, hall.z - p.z) < HALL_OVERHEAD;
  const drop = overhead ? 1 : 3.2;
  stationBody(cb, p.x, p.z, ry, 13, 46, H, CRIMSON, 7.6, drop, true);
  // round columns in pairs under it, wherever the ground is free
  const colGeo = new THREE.CylinderGeometry(0.72, 0.8, 1, 18);
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  for (let lz = -19; lz <= 19; lz += 12.6) {
    for (const lx of [-4.6, 4.6]) {
      const x = p.x + lx * c + lz * s;
      const z = p.z - lx * s + lz * c;
      if (onRoadSurface(track, x, z, 0.9) || world.noPier?.(x, z)) continue;
      const colH = H - 2.1 - drop;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, colH / 2, z), new THREE.Quaternion(), new THREE.Vector3(1, colH, 1));
      cb.get(x, z, 'plain').addGeometry(colGeo, m, lx < 0 ? CRIMSON : OCHRE);
      // (a collar at its foot and head)
      cb.get(x, z, 'plain').addGeometry(colGeo, new THREE.Matrix4().compose(new THREE.Vector3(x, 0.35, z), new THREE.Quaternion(), new THREE.Vector3(1.22, 0.7, 1.22)), C('#8f8a82'));
      world.clear.markRect(x, z, 2.2, 2.2, ry, -1, colH);
      occ.markCircle(x, z, 2.2, 2);
    }
  }
  occ.markRect(p.x, p.z, 16, 50, ry, 2);
  world.clear.markRect(p.x, p.z, 16, 48, ry, H - 2.6 - drop, H + 8.2);
  if (hall) {
    stationHall(world, cb, hall, item, overhead ? null : p);
    world.stationNames.push({ key, x: hall.x, z: hall.z, overRoad: true });
  } else if (item && !named) {
    // off the race road: its name along both its long sides, for anyone who can see it from there
    world.stationNames.push({ key, x: p.x, z: p.z });
    const off = 13 / 2 + 0.2;
    for (const sd of [-1, 1]) {
      const bx = p.x + sd * off * c;
      const bz = p.z - sd * off * s;
      addSignQuad(cb.get(bx, bz, 'signBoard'), item, bx, H + 0.6, bz, 16, 16 / item.aspect, ry + (sd * Math.PI) / 2);
    }
  }
  return spot.u;
}

const HALL_REACH = 80; // m from the race road (the map's own position): a station this near stands over it
const HALL_OVERHEAD = 36; // m: with its platform this near, that is what stands over the road
const HALL_LEN = 30; // m along the road: long enough to go in under, with rows of columns either side
const HALL_GAP = 45; // m from any other gantry or station over the road
const HALL_SLIDE = 66; // m along the road from its real place, at most: further, and it's no longer that station
// (the Rapid Metro's stations as they stand over Cyber City, from Street View and the drive of
// December 2026: a crimson box in white portal frames, silver roofs, dark ribbed steel underneath)
const CRIMSON = C('#a4262d');
const SILVER = C('#dfe2e3');
const DARK_STEEL = C('#43474d');
const OCHRE = C('#c98d33');
const MAROON = C('#7e2226');

/** A barrel roof, its axis along z (turned ry), with arches round it at those (x, z) points along it. */
function barrelRoof(g, x, y, z, ry, R, len, squash, col, arches) {
  const roof = new THREE.CylinderGeometry(R, R, len, 20, 1, false, Math.PI / 2, Math.PI);
  g.addGeometry(roof, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, ry, 0, 'YXZ')), new THREE.Vector3(1, 1, squash)), col);
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
  for (const [ax, az] of arches) {
    const arch = new THREE.TorusGeometry(R + 0.12, 0.3, 6, 22, Math.PI);
    g.addGeometry(arch, new THREE.Matrix4().compose(new THREE.Vector3(ax, y, az), turn, new THREE.Vector3(1, squash, 1)), SILVER);
  }
}

/**
 * Where on the race road a real station stands over it: as near its point on
 * the map as the road allows: on the ground, as straight as can be had coming up
 * to it, no side street or gap in the median under its columns, and clear of
 * gantries and of the start. Null if the station is off this road. From the
 * layout alone: every browser in a race builds the same.
 */
function hallPlace(world, real) {
  const { track, clear } = world;
  const i0 = track._globalNearest(real.x, real.z);
  if (Math.hypot(track.x[i0] - real.x, track.z[i0] - real.z) > HALL_REACH) return null;
  const s0 = i0 * track.ds;
  const taken = [1.5, ...(track.layout.decor?.gantries || []).map((g) => track.cpS[g.cp] + g.off), ...(track.layout.stations || []).map((st) => track.cpS[st.at[0]] + st.at[1]), ...world.stationNames.filter((n) => n.overRoad).map((n) => track._globalNearest(n.x, n.z) * track.ds)];
  const fr = {};
  const fits = (s, run, maxCurve) => {
    if (taken.some((t) => Math.abs(track.deltaS(s, t)) < HALL_GAP)) return false;
    for (let a = -HALL_LEN / 2 - 3; a <= HALL_LEN / 2 + 3; a += 3) {
      const k = track.indexAt(s + a);
      if (track.elevated[k] || track.sunk?.[k] || Math.abs(track.y[k]) > 0.3) return false;
      if (track.mouth?.[k] || track.medianClear?.[k] || track.medianCut?.[k]) return false;
      if (Math.abs(track.curv[k]) > 1 / 90) return false;
    }
    for (let a = 0; a <= run; a += 6) if (Math.abs(track.curv[track.indexAt(s - a)]) > maxCurve) return false;
    track.frameAt(s, fr);
    // no shortcut's lane under a leg, nothing else built up there
    for (const sc of track.shortcuts || []) {
      const r = sc.halfWidth + 6;
      for (let k = 0; k < sc.N; k += 2) if ((sc.x[k] - fr.x) ** 2 + (sc.z[k] - fr.z) ** 2 < (CROSS.walkEnd + r) ** 2) return false;
    }
    for (const d of [-CROSS.walkEnd, 0, CROSS.walkEnd]) if (clear.blocked(fr.x + fr.rx * d, fr.z + fr.rz * d, 0, 6.2, 0.5)) return false;
    return true;
  };
  for (const [run, maxCurve] of [[90, 1 / 220], [90, 1 / 110], [55, 1 / 110], [30, 1 / 80]]) {
    for (let a = 0; a <= HALL_SLIDE; a += 6) {
      // (coming up to the station rather than past it)
      for (const t of a ? [s0 - a, s0 + a] : [s0]) {
        if (fits(t, run, maxCurve)) {
          track.frameAt(t, fr);
          return { s: t, x: fr.x, z: fr.z };
        }
      }
    }
  }
  return null;
}

/**
 * The race road goes in under the station: a long deck on rows of columns over
 * it, the name on a blue band across each end, the beams and lights overhead,
 * stairs up from the footpaths. With the platform off to one side, the station's
 * own hall stands on the deck (crimson, a ribbon of windows, a silver barrel roof on
 * arches) and a covered bridge runs across to the platform.
 */
/** A round column of its own height 1, stretched to what it carries. */
const ROUND = new THREE.CylinderGeometry(0.62, 0.66, 1, 18);
function stationHall(world, cb, hall, item, platform) {
  const { track, occ, clear } = world;
  const fr = track.frameAt(hall.s, {});
  const ry = fr.heading;
  const W = (d, along = 0) => [fr.x + fr.rx * d + fr.tx * along, fr.z + fr.rz * d + fr.tz * along];
  const divided = track.divided[track.indexAt(hall.s)];
  const d0 = -CROSS.walkEnd - 1;
  const d1 = divided ? CROSS.farWalkEnd + 1 : CROSS.walkEnd + 1;
  const width = d1 - d0;
  const mid = (d0 + d1) / 2;
  const L = HALL_LEN;
  const [x, z] = W(mid);
  const deck = cb.get(x, z, 'plain');
  deck.box(x, 8.4, z, width, 4.2, L, ry, CRIMSON, { faceColors: { '-y': DARK_STEEL } });
  deck.box(x, 10.6, z, width + 0.6, 0.4, L + 0.6, ry, SILVER);
  // its sides in sheets, a joint between each; white portal frames round it at both ends and the middle
  for (const d of [d0, d1]) for (let al = -L / 2 + 2; al < L / 2; al += 2) {
    const [jx, jz] = W(d, al);
    cb.get(jx, jz, 'plain').box(jx, 8.4, jz, 0.08, 4.1, 0.07, ry, MAROON);
  }
  for (const al of [-L / 2 + 0.45, 0, L / 2 - 0.45]) {
    for (const d of [d0 - 0.3, d1 + 0.3]) {
      const [jx, jz] = W(d, al);
      cb.get(jx, jz, 'plain').box(jx, 8.62, jz, 0.62, 5.3, 1.0, ry, SILVER);
    }
    const [tx, tz] = W(mid, al);
    cb.get(tx, tz, 'plain').box(tx, 11.05, tz, width + 1.22, 0.5, 1.0, ry, SILVER);
  }
  // overhead: beams across the road, strip lights between them
  for (let al = -L / 2 + 1.5; al <= L / 2 - 1.5; al += 3) {
    const [bx, bz] = W(mid, al);
    cb.get(bx, bz, 'plain').box(bx, 6.12, bz, width - 0.6, 0.36, 0.5, ry, C('#575c63'));
  }
  for (let al = -L / 2 + 3; al <= L / 2 - 3; al += 6) {
    const [lx, lz] = W(mid, al);
    cb.get(lx, lz, 'emissive').box(lx, 6.27, lz, width - 3, 0.06, 0.35, ry, C('#fff1d6').multiplyScalar(1.2), { faces: '-y' });
  }
  // the band across each end, and the name on it, over the lanes
  for (const f of [-1, 1]) {
    const [bx, bz] = W(mid, f * (L / 2 + 0.06));
    cb.get(bx, bz, 'plain').box(bx, 8.1, bz, width, 3.5, 0.14, ry, C('#1c3f92'));
    const [qx, qz] = W(0, f * (L / 2 + 0.3));
    addSignQuad(cb.get(qx, qz, 'signBoard'), item, qx, 8.1, qz, 17, 17 / item.aspect, ry + (f < 0 ? Math.PI : 0));
  }
  // rows of columns down both sides of the road and its median
  for (const d of divided ? [d0 + 1.2, CROSS.medianCentre, d1 - 1.2] : [d0 + 1.2, d1 - 1.2]) {
    for (let al = -L / 2 + 3; al <= L / 2 - 3; al += 8) {
      const [cx, cz] = W(d, al);
      cb.get(cx, cz, 'plain').addGeometry(ROUND, new THREE.Matrix4().compose(new THREE.Vector3(cx, 3.15, cz), new THREE.Quaternion(), new THREE.Vector3(1, 6.3, 1)), d < 0 ? CRIMSON : OCHRE);
      cb.get(cx, cz, 'plain').addGeometry(ROUND, new THREE.Matrix4().compose(new THREE.Vector3(cx, 0.35, cz), new THREE.Quaternion(), new THREE.Vector3(1.24, 0.7, 1.24)), C('#8f8a82'));
      clear.markRect(cx, cz, 1.9, 1.9, ry, -1, 6.3);
    }
  }
  occ.markRect(x, z, width + 4, L + 4, ry, 2);
  clear.markRect(x, z, width + 1, L + 1, ry, 6.0, platform ? 20.5 : 10.9);
  for (const d of [d0 + 2.7, d1 - 2.7]) {
    const way = stairWay(track, hall.s, d, L / 2);
    buildStairs(cb, occ, fr, d, (way * L) / 2, MAROON, clear, SILVER, way);
  }
  if (!platform) return;
  // ---- the hall on the deck, over the lanes
  const UW = 26;
  const UL = L - 8;
  const [ux, uz] = W(0);
  const up = cb.get(ux, uz, 'plain');
  up.box(ux, 12.7, uz, UW, 4.2, UL, ry, CRIMSON);
  cb.get(ux, uz, 'glass').box(ux, 12.6, uz, UW - 3, 2, UL + 0.1, ry, C('#bcd6ea'), { faces: '+z-z', tile: [Math.round(UW / 3.2), 1] });
  cb.get(ux, uz, 'glass').box(ux, 12.6, uz, UW + 0.1, 2, UL - 3, ry, C('#bcd6ea'), { faces: '+x-x', tile: [Math.round(UL / 3.2), 1] });
  up.box(ux, 15, uz, UW + 0.8, 0.45, UL + 0.8, ry, SILVER);
  barrelRoof(up, ux, 15.2, uz, ry, UW / 2, UL + 0.6, 0.36, C('#cfd3d5'), [W(0, -UL / 2 - 0.3), W(0, 0), W(0, UL / 2 + 0.3)]);
  // ---- the covered bridge across to the platform
  const off = (platform.x - fr.x) * fr.rx + (platform.z - fr.z) * fr.rz;
  const [ax, az] = W(off > 0 ? d1 : d0);
  const len = Math.hypot(platform.x - ax, platform.z - az);
  const rb = Math.atan2(platform.x - ax, platform.z - az);
  const cx = (platform.x + ax) / 2;
  const cz = (platform.z + az) / 2;
  cb.get(cx, cz, 'plain').box(cx, 8.67, cz, 4, 2.86, len, rb, CRIMSON); // (its floor clear of the platform's own underside, where it runs in over it)
  cb.get(cx, cz, 'plain').box(cx, 10.2, cz, 4.6, 0.25, len, rb, SILVER);
  cb.get(cx, cz, 'glass').box(cx, 8.8, cz, 4.1, 1.4, len - 1, rb, C('#bcd6ea'), { faces: '+x-x', tile: [Math.max(1, Math.round(len / 3.2)), 1] });
  for (let t = 9; t < len - 6; t += 12) {
    const kx = ax + Math.sin(rb) * t;
    const kz = az + Math.cos(rb) * t;
    cb.get(kx, kz, 'plain').box(kx, 3.55, kz, 1, 7.1, 1, rb, C('#c9c5bc'));
    clear.markRect(kx, kz, 1.6, 1.6, rb, -1, 7.1);
  }
  occ.markRect(cx, cz, 6.5, len, rb, 2);
  clear.markRect(cx, cz, 5, len, rb, 7, 10.5);
}

/**
 * Viaduct deck, girders, terminus blocks, pillars (kept off the roads),
 * catenary masts and wires along pts. Returns the arc-length path.
 */
/**
 * A viaduct along pts (game metres, y = its deck's top, which may rise and
 * fall along it): deck, parapets, girders, piers with their caps, the
 * overhead line's masts and wires. style (another city's metro: Bengaluru's
 * Namma Metro): { h: deck top where the points don't say, column, cap,
 * concrete, concreteDark: colours, colR: a pier's radius, every: m between
 * piers, wires: false for none, pierAt(P, r): whether a pier may stand at P
 * (it may move P across a little, into a median), in place of keeping off
 * the race road's default cross-section }. Returns the path.
 */
export function viaduct(world, cb, group, pts, style = {}) {
  const { track, occ } = world;
  const path = new Path(pts);
  const VH = style.h ?? METRO_H;
  const VC = { ...COL, ...(style.colors || {}) };
  // ------------------------------------------------------------- viaduct
  const tan = new THREE.Vector3();
  const P = new THREE.Vector3();
  const lat = (t) => new THREE.Vector3(-t.z, 0, t.x); // right-hand normal
  const n = pts.length;
  // (across the deck at each point, between the pieces either side of it: each piece's own at both its
  // ends left a wedge of sky between two on the outside of a bend)
  const across = pts.map((_, i) => lat(tan.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).setY(0).normalize()));
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    // (style.skip(x, z, pier): where something else carries the line, a station's own deck)
    if (style.skip?.((a.x + b.x) / 2, (a.z + b.z) / 2)) continue;
    tan.subVectors(b, a).setY(0).normalize();
    const ra = across[i], rb = across[i + 1];
    // (each end at its own point's height: the heights below are the deck's at VH)
    const dA = a.y - VH;
    const dB = b.y - VH;
    const A = (l, y) => [a.x + ra.x * l, y + dA, a.z + ra.z * l];
    const B = (l, y) => [b.x + rb.x * l, y + dB, b.z + rb.z * l];
    const g = cb.get(a.x, a.z, 'plain');
    const top = VH;
    const bot = VH - GIRDER;
    // helpers: flat strip facing up, and walls/slopes facing +/- right
    const up = (lA, lB, y, c) => g.quad(A(lA, y), A(lB, y), B(lB, y), B(lA, y), undefined, c);
    const down = (lA, lB, y, c) => g.quad(A(lB, y), A(lA, y), B(lA, y), B(lB, y), undefined, c);
    const side = (lb, yb, lt, yt, facesRight, c) =>
      facesRight
        ? g.quad(A(lb, yb), B(lb, yb), B(lt, yt), A(lt, yt), undefined, c)
        : g.quad(B(lb, yb), A(lb, yb), A(lt, yt), B(lt, yt), undefined, c);
    up(-HALF, HALF, top, VC.deck);
    for (const tr of [-1.9, 1.9]) {
      for (const r of [-0.75, 0.75]) up(tr + r - 0.06, tr + r + 0.06, top + 0.12, VC.rail);
    }
    for (const sd of [-1, 1]) {
      const li = sd * (HALF - 0.3);
      const lo = sd * HALF;
      // inner face of the parapet looks toward the tracks
      side(li, top, li, top + 1.2, sd < 0, VC.concrete);
      up(Math.min(li, lo), Math.max(li, lo), top + 1.2, VC.concrete);
      // outer girder face: vertical-ish upper part, then sloping in underneath
      side(sd * (HALF - 0.2), top - 0.6, lo, top + 1.2, sd > 0, VC.concrete);
      side(sd * 2.3, bot, sd * (HALF - 0.2), top - 0.6, sd > 0, VC.concreteDark);
    }
    down(-2.3, 2.3, bot, VC.concreteDark);
    // keep buildings out from under the viaduct, and tall props clear of it
    occ.markCircle(a.x, a.z, 6, 2);
    world.clear.markRect((a.x + b.x) / 2, (a.z + b.z) / 2, HALF * 2 + 0.6, a.distanceTo(b) + 0.5, Math.atan2(tan.x, tan.z), bot + Math.min(dA, dB), top + Math.max(dA, dB) + 6.5);
  }
  // terminus buffer blocks
  for (const [a, b] of [[pts[0], pts[1]], [pts[pts.length - 1], pts[pts.length - 2]]]) {
    tan.subVectors(b, a).normalize();
    const ry = Math.atan2(tan.x, tan.z);
    cb.get(a.x, a.z, 'plain').box(a.x, a.y - GIRDER / 2 + 0.63, a.z, HALF * 2 + 0.06, GIRDER + 1.14, 1.2, ry, VC.concrete);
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
  const colR = style.colR ?? 1.0;
  // (style.colGeo: a column of 1 m height centred on y = 0, stretched to the pier's; style.capGeo: its cap, from y = 0 up to the girder)
  const colGeo = style.colGeo ?? new THREE.CylinderGeometry(colR, colR * 1.1, 1, 18);
  for (let u = style.first ?? 18; u < path.length - 4; u += style.every ?? 26) {
    path.at(u, P, tan);
    if (style.skip?.(P.x, P.z, true)) continue;
    const bad = () => (style.pierAt ? !style.pierAt(P, colR) : onRoadSurface(track, P.x, P.z, 0.9)) || world.noPier?.(P.x, P.z);
    if (bad()) {
      // try shifting a little along the path
      let placed = false;
      for (const du of [-5, 5, -9, 9, -13, 13, -17, 17]) {
        path.at(u + du, P, tan);
        if (!bad()) {
          placed = true;
          break;
        }
      }
      if (!placed) continue;
    }
    const ry = Math.atan2(tan.x, tan.z);
    const colH = P.y - GIRDER - 1.5;
    // (a band of paint round the column's foot: Namma Metro's yellow ochre; or
    // style.footBand(P), each column's own: { h, color }, h up to the whole
    // column, or none. The column is built in two pieces, the painted one and
    // the bare one: paint laid over it a centimetre out flickers from afar)
    const fb = typeof style.footBand === 'function' ? style.footBand(P) : style.footBand;
    const fh = fb ? Math.min(fb.h, colH) : 0;
    if (fh < colH) cb.get(P.x, P.z, 'plain').addGeometry(colGeo, new THREE.Matrix4().compose(new THREE.Vector3(P.x, (fh + colH) / 2, P.z), new THREE.Quaternion(), new THREE.Vector3(1, colH - fh, 1)), VC.column);
    if (fh > 0) cb.get(P.x, P.z, 'plain').addGeometry(colGeo, new THREE.Matrix4().compose(new THREE.Vector3(P.x, fh / 2, P.z), new THREE.Quaternion(), new THREE.Vector3(1, fh, 1)), fb.color);
    const mc = new THREE.Matrix4().compose(new THREE.Vector3(P.x, colH, P.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1));
    cb.get(P.x, P.z, 'plain').addGeometry(style.capGeo ?? pierCap, mc, VC.cap ?? VC.concrete);
    world.piers?.push([P.x, P.z, colR]);
    occ.markCircle(P.x, P.z, 3, 2);
    world.clear.markRect(P.x, P.z, 2.6, 2.6, ry, -1, colH);
    world.clear.markRect(P.x, P.z, 7.6, 2.6, ry, colH, P.y);
  }

  // ------------------------------------------- catenary masts and wires
  const wireGeo = [];
  for (let u = 6; style.wires !== false && u < path.length; u += 40) {
    path.at(u, P, tan);
    const r = lat(tan);
    const ry = Math.atan2(tan.x, tan.z);
    for (const sd of [-1, 1]) {
      const bx = P.x + r.x * sd * (HALF - 0.15);
      const bz = P.z + r.z * sd * (HALF - 0.15);
      cb.get(bx, bz, 'plain').box(bx, VH + 3.2, bz, 0.25, 6.4, 0.25, ry, C('#8a8f98'));
      const ax = P.x + r.x * sd * (HALF - 1.4);
      const az = P.z + r.z * sd * (HALF - 1.4);
      // (its arm, in over the track to the wire)
      cb.get(ax, az, 'plain').box(ax, VH + 5.8, az, 2.6, 0.12, 0.12, ry, C('#8a8f98'));
    }
  }
  for (const tr of style.wires === false ? [] : [-1.9, 1.9]) {
    const pts2 = [];
    for (let u = 0; u <= path.length; u += 8) {
      path.at(u, P, tan);
      const r = lat(tan);
      pts2.push(new THREE.Vector3(P.x + r.x * tr, VH + 5.5, P.z + r.z * tr));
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
  // (Gurugram's as they are: grey sheet, the line's colour in its edges only)
  const sheet = track.layout.gurugram ? C('#c3c8ca') : trim;

  // platform level: glass box around the viaduct
  {
    const [x, , z] = W(off, 0);
    // (its belly stays above the concourse's name board, in line behind it from the road)
    const drop = 1;
    stationBody(cb, x, z, ry, 19, 64, H, sheet, 10.8, drop);
    // recessed light panels on the soffit
    for (let al = -28; al <= 28; al += 7) {
      for (const dl of [-5, 0, 5]) {
        const [lx, , lz] = W(off + dl, al);
        cb.get(lx, lz, 'emissive').box(lx, H - 2.23 - drop, lz, 1.6, 0.06, 1.6, ry, C('#fff4dc').multiplyScalar(1.4), { faces: '-y' });
      }
    }
    occ.markRect(x, z, 22, 68, ry, 2);
    world.clear.markRect(x, z, 22, 66, ry, H - 2.6 - drop, H + 8.2);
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
    // lit window band on the faces the racers see, panels under it, with their joints
    cb.get(x, z, 'emissive').box(x, 10.0, z, width - 1, 0.8, 20.15, ry, C('#ffe2a8').multiplyScalar(1.2), { faces: '+z-z' });
    const panels = Math.round(width / 3.2);
    for (const f of [-1, 1]) {
      for (let k = 0; k < panels; k++) {
        const [px, , pz] = W(d0 + ((k + 0.5) * width) / panels, f * 10.14);
        cb.get(px, pz, 'plain').box(px, 8.1, pz, width / panels - 0.07, 2.4, 0.14, ry, sheet);
      }
      const [bx, , bz] = W((d0 + d1) / 2, f * 10.05);
      cb.get(bx, bz, 'plain').box(bx, 8.1, bz, width, 2.34, 0.1, ry, C('#20242c'));
    }
    occ.markRect(x, z, width + 4, 24, ry, 2);
    world.clear.markRect(x, z, width + 1, 21, ry, 6.2, 10.9);
  }
  // columns
  for (const d of [d0 + 1.2, off, d1 - 1.2]) {
    for (const al of [-8.5, 8.5]) {
      const [x, , z] = W(d, al);
      const colGeo = new THREE.CylinderGeometry(0.62, 0.68, 6.3, 18);
      cb.get(x, z, 'plain').addGeometry(colGeo, new THREE.Matrix4().makeTranslation(x, 3.15, z), COL.column);
      cb.get(x, z, 'plain').addGeometry(new THREE.CylinderGeometry(0.82, 0.82, 0.6, 18), new THREE.Matrix4().makeTranslation(x, 0.3, z), C('#8f8a82'));
      world.clear.markRect(x, z, 1.8, 1.8, ry, -1, 6.3);
    }
  }
  // staircases up from both footpaths to the concourse
  for (const d of [-CROSS.walkEnd + 1.7, CROSS.farWalkEnd - 1.7]) {
    const way = stairWay(track, s, d, 10);
    buildStairs(cb, occ, fr, d, way * 10, trim, world.clear, sheet, way);
  }
  // name boards facing both directions
  const keyByName = { 'CYBER CITY': 'st_rapid_cyber', SIKANDERPUR: 'st_sikanderpur', 'M.G. ROAD': 'st_mgroad' };
  const item = atlas.get(keyByName[st.name]);
  world.stationNames.push({ key: keyByName[st.name], x: fr.x, z: fr.z, overRoad: true });
  // (the name is the point of a station: these stand proud of the panels, over the
  // lanes, wide enough to read from afar but short of the stairs' canopies)
  const bw = 17;
  const bh = bw / item.aspect;
  {
    const [x, , z] = W(0, -10.3);
    addSignQuad(cb.get(x, z, 'signBoard'), item, x, 8.1, z, bw, bh, ry + Math.PI);
  }
  {
    const [x, , z] = W(CROSS.oppStart + 7, 10.3);
    addSignQuad(cb.get(x, z, 'signBoard'), item, x, 8.1, z, bw, bh, ry);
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

/**
 * Which way the stairs at d leave a station at s, `half` m from its middle to its face: back towards
 * whoever drives up (-1), or on past it (1) where a side street opens by their foot (junctions.js).
 */
function stairWay(track, s, d, half) {
  const open = (way) => {
    for (let u = half + 1; u < half + 17; u += track.ds) if ((track.mouth?.[track.indexAt(s + way * u)] || 0) & (d < 0 ? 1 : 2)) return true;
    return false;
  };
  return open(-1) && !open(1) ? 1 : -1;
}

function buildStairs(cb, occ, fr, d, along, trim, clear, cover = trim, way = -1) {
  const S = STAIR;
  const P = stairProfile();
  const hw = S.width / 2;
  // local frame: +z runs away from the concourse face (way: against the
  // track tangent, or along it), x across the flight, y is world height
  const ox = fr.x + fr.rx * d + fr.tx * along;
  const oz = fr.z + fr.rz * d + fr.tz * along;
  const ry = Math.atan2(way * fr.tx, way * fr.tz);
  const M = new THREE.Matrix4().makeRotationY(ry).setPosition(ox, 0, oz);
  const at = (lz) => [ox + way * fr.tx * lz, oz + way * fr.tz * lz];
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
    const ep = new THREE.Matrix4().makeTranslation(sx * (hw + S.wall / 2), (S.pave + S.rail + 0.25) / 2, P.zEnd - 0.16);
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
    g('plain').addGeometry(shadeByNormal(profileSlab(roof, -ow, ow), cover, cover.clone().multiplyScalar(0.8), C('#e9e4dc')), M, WHITE);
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
export class Trains {
  /** style (another city's trains: Namma Metro's): { cars, carLen, h: the deck's top, colors: [one train's band, the other's], body, stripe } */
  constructor(path, stationUs, rnd, style = {}) {
    this.path = path;
    this.group = new THREE.Group();
    this.h = style.h ?? METRO_H;
    const cars = style.cars ?? 4;
    const carLen = style.carLen ?? 20;
    this.cars = cars;
    this.carLen = carLen;
    // one car geometry, vertex coloured
    const body = new GeoBuilder();
    const steel = C(style.body ?? '#d4d8de');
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
    for (const sx of [-1, 1]) stripeRed.box(sx * 1.56, style.stripeY ?? 1.25, 0, 0.05, style.stripeH ?? 0.28, carLen - 0.8, 0, C('#ffffff'));
    this.stripeGeo = stripeRed.toGeometry();

    const bodyMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP_SOFT });
    const winMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.trains = [
      { track: 1.9, u: 0, dir: 1, v: 0, dwell: 4, color: C(style.colors?.[0] ?? '#d9302e'), target: 0 },
      { track: -1.9, u: path.length - 60, dir: -1, v: 0, dwell: 0, color: C(style.colors?.[1] ?? '#1b62c9'), target: 0 },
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
    this._e = new THREE.Euler();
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
        // (on the path's own height, pitched with it where it climbs)
        this._p.y += 0.15;
        this._e.set(-Math.asin(Math.max(-1, Math.min(1, this._t.y))), Math.atan2(this._t.x, this._t.z), 0, 'YXZ');
        this._q.setFromEuler(this._e);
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
