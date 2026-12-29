import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { RAMP_SOFT, paintWorld } from './materials.js';
import { mulberry32 } from './textures.js';
import { buildTerrain, relief, snowMaterial, RoadIndex } from './terrain.js';
import { buildPortal, buildBore } from './atalPortal.js';
import { buildChandraBridge, flagString, flagMaterial } from './chandraBridge.js';
import { buildGate } from './atalGate.js';
import { ATAL_ROAD, DATUM, TUNNEL_LEN } from '../track/layouts/atal.js';
import { EDGE } from './corridor.js';
import { addSignQuad } from './signs.js';
import { Crowd } from '../people/Crowd.js';

// Manali: the Atal Tunnel (layout atal, a sprint). The mountains are the
// real ground either side of the tunnel (world/terrain.js); on it, from the
// drives (February 2021 in snow both ways, a 2024 trip, a summer ride) and
// the map:
//
//  - the road below the start (the rest of the Dhundi switchbacks) and past
//    the finish (NH-3 on down the Chandra valley), NH-505 up the valley
//  - the snow ploughed into banks along the edges (an auto can run up onto
//    them a little: corridor.js EDGE), steel crash barriers along the drops
//  - the deodar forest below the tree line, firs among it, bare walnut and
//    horse chestnut; in Lahaul, bare willows and poplars by the river
//  - the South Portal and the North Portal, the bore between (atalPortal.js)
//  - the green truss bridge over the Chandra (chandraBridge.js)
//  - the rivers: the Solang Nala far below the hairpins, the Chandra
//  - Border Roads' boards, hairpin warnings, milestones, the finish gantry
//  - a few people at both portals: tourists with their phones, the police
//
// Everything stands on world.groundAt(x, z), the carved ground.

const C = (h) => new THREE.Color(h);
const STEEL = C('#a9b0b6');
const POST = C('#7d858c');
const SNOW = C('#f3f6fa');
const SNOW_DIRTY = C('#a8a49c');
const BAND_Y = C('#f0c419');
const BAND_K = C('#1c1c1c');
const UNDER_LAP = 0.25; // m a paving strip runs on under the asphalt's edge beside it

/** Split a polyline of [x, y, z] into pieces of at most `len` m (sharing their ends). */
function pieces(pts, len = 140) {
  const out = [];
  let cur = [pts[0]];
  let acc = 0;
  for (let k = 1; k < pts.length; k++) {
    acc += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][2] - pts[k - 1][2]);
    cur.push(pts[k]);
    if (acc >= len && k < pts.length - 1) {
      out.push(cur);
      cur = [pts[k]];
      acc = 0;
    }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

/** The right (of the way along it) at point k of a polyline of [x, y, z]. */
function dirRight(pts, k) {
  const a = pts[Math.max(0, k - 1)];
  const b = pts[Math.min(pts.length - 1, k + 1)];
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
  return [-(b[2] - a[2]) / l, (b[0] - a[0]) / l];
}

/** Stretches of the race's road where keep(i) holds, every `step` m: [[x, y, z, i]...] each. */
function raceRuns(track, keep, step = 3) {
  const runs = [];
  let cur = null;
  for (let s = 0; s < track.length; s += step) {
    const i = track.indexAt(s);
    if (!keep(i)) {
      if (cur && cur.length > 1) runs.push(cur);
      cur = null;
      continue;
    }
    (cur ||= []).push([track.x[i], track.y[i], track.z[i], i]);
  }
  if (cur && cur.length > 1) runs.push(cur);
  return runs;
}

/** The real road beyond the race: a stretch of road (at(u) -> {x, y, z}) from u0 to u1. */
function line(at, u0, u1, step = 4) {
  const pts = [];
  for (let u = u0; u <= u1 + 1e-6; u += step) {
    const a = at(Math.min(u, u1));
    pts.push([a.x, a.y, a.z]);
  }
  return pts;
}

export function buildManali(world) {
  const { track, mats, atlas } = world;
  const group = new THREE.Group();
  group.name = 'manali';
  if (!track.dem) {
    console.warn('manali: no elevation data');
    return group;
  }
  const rnd = mulberry32(3060);
  mats.snowSurface ||= snowMaterial();
  const R = ATAL_ROAD;
  const N = track.N;
  const geo = track.geo;
  const fr = {};
  const southAt = (u) => R.at(u);
  const northAt = (c) => R.northAt(c);

  // ---- the race's own stretches: the open road (not the tunnel, not the bridge), the bridge
  const s0 = track.cpS[track.layout.marks.bridge0];
  const s1 = track.cpS[track.layout.marks.bridge1];
  const onBridge = new Uint8Array(N);
  for (let s = s0; track.inRange(s, s0, s1 + 1); s += track.ds) onBridge[track.indexAt(s)] = 1;
  // (what the world is built along: not a sprint's hidden end, nor a shuttle's way back where it runs over the way up, Track.mirror)
  const skip = (i) => track.hidden[i] || !!track.mirror?.[i];
  const nearBay = (i) => !!track.bay && !track.bay[i] && (track.bay[(i + 5) % N] || track.bay[(i - 5 + N) % N]);
  const open = (i) => !skip(i) && !track.roofed[i] && !onBridge[i];

  // ---- the roads past the race's two ends (the map's NH-3, at its own heights):
  // on down to Dhundi below the turning bay under hairpin 4, on down the
  // valley past the one in Lahaul; each starts clear of its bay's asphalt,
  // past the snow the plough left round it
  const BELOW_HW = 4.4;
  const bayLine = (a, b) => {
    const s0b = track.cpS[track.layout.marks[a]];
    const s1b = track.cpS[track.layout.marks[b]];
    const out = [];
    for (let s = s0b; track.inRange(s, s0b, s1b); s += 2) out.push(track.frameAt(s, {}));
    return out;
  };
  const bayBot = track.shuttle ? bayLine('bayBotIn', 'bayBotOut') : [];
  const bayTop = track.shuttle ? bayLine('bayTopIn', 'bayTopOut') : [];
  const clearOf = (pts, x, z, room) => pts.every((f) => Math.hypot(f.x - x, f.z - z) > room);
  const BAY_ROOM = track.halfWidth + BELOW_HW + 1.5;
  let southEnd = R.bayBot - R.bayIn - R.bayR;
  while (southEnd > 0 && !clearOf(bayBot, R.at(southEnd).x, R.at(southEnd).z, BAY_ROOM)) southEnd -= 1;
  let northStart = R.bayTop + R.bayIn + R.bayR;
  while (northStart < R.north && !clearOf(bayTop, R.northAt(northStart).x, R.northAt(northStart).z, BAY_ROOM)) northStart += 1;
  const southRoad = line(southAt, 0, southEnd);
  const northRoad = line(northAt, northStart, R.north);
  // NH-505 up the valley from the junction: the map's line, its height the ground's along it, smoothed
  const sideRoads = [];
  for (const r of geo?.roads || []) {
    if (r.name !== 'Kaza-Grampoo Road') continue;
    const pts = [];
    for (let k = 0; k < r.pts.length / 2; k++) pts.push([r.pts[k * 2], 0, r.pts[k * 2 + 1]]);
    if (pts.length > 1) sideRoads.push(pts);
  }

  // ---- the rivers: the Solang Nala far below the hairpins, the Chandra under the bridge
  const rivers = (geo?.rivers || []).filter((r) => r.kind === 'river');
  const riverLines = rivers.map((r) => {
    const pts = [];
    for (let k = 0; k < r.pts.length / 2; k++) pts.push([r.pts[k * 2], 0, r.pts[k * 2 + 1]]);
    return pts;
  });

  // ---- the ground: carved by every road (the race's open road, the roads
  // beyond it) and the rivers' channels; nothing carved for the tunnel (it
  // runs inside the mountain: the bore's volume is cut out of the ground's
  // drawing instead, terrain.js) nor under the bridge
  const naturalOf = (x, z) => {
    // (before the terrain exists: the elevation model straight)
    const g = track.dem.near;
    const fx = (x - g.x0) / g.step;
    const fz = (z - g.z0) / g.step;
    if (fx < 0 || fz < 0 || fx > g.nx - 1 || fz > g.nz - 1) return 0;
    const i = Math.min(g.nx - 2, Math.floor(fx));
    const j = Math.min(g.nz - 2, Math.floor(fz));
    const tx = fx - i;
    const tz = fz - j;
    const k = j * g.nx + i;
    return (g.h[k] * (1 - tx) + g.h[k + 1] * tx) * (1 - tz) + (g.h[k + g.nx] * (1 - tx) + g.h[k + g.nx + 1] * tx) * tz;
  };
  // a line's heights from the ground along it, smoothed (a side road; a river's water keeps to the lowest, never climbing)
  const settle = (pts, low) => {
    const h = pts.map(([x, , z]) => naturalOf(x, z));
    for (let it = 0; it < 6; it++) for (let k = 1; k < h.length - 1; k++) h[k] = low ? Math.min(h[k], (h[k - 1] + h[k] + h[k + 1]) / 3) : (h[k - 1] + h[k] * 2 + h[k + 1]) / 4;
    // (a river runs in its own trench, a few metres down in its bed: the 30 m model smooths it away)
    pts.forEach((p, k) => (p[1] = h[k] - (low ? 3.0 : 0)));
    return pts;
  };
  // (a side road begins past the race road's bank: the ploughs' windrow runs on across its mouth, as it does
  // where a road off the highway isn't kept open in winter; NH-505 is closed beyond Koksar)
  {
    const J = track.cpS[track.layout.marks.junction];
    const raceNear = (x, z) => {
      let best = Infinity;
      for (let s = J - 260; s <= J + 260; s += 2) {
        track.frameAt(s, fr);
        best = Math.min(best, Math.hypot(fr.x - x, fr.z - z));
      }
      return best;
    };
    const clear = track.halfWidth + 3.8;
    // (each end that starts at the race road: cut back to where it clears it, exactly, along its first stretch)
    const trim = (r) => {
      while (r.length > 2 && raceNear(r[1][0], r[1][2]) < clear) r.shift();
      if (raceNear(r[0][0], r[0][2]) >= clear) return;
      const [a, b] = r;
      let lo = 0;
      let hi = 1;
      for (let it = 0; it < 18; it++) {
        const m = (lo + hi) / 2;
        if (raceNear(a[0] + (b[0] - a[0]) * m, a[2] + (b[2] - a[2]) * m) < clear) lo = m;
        else hi = m;
      }
      r[0] = [a[0] + (b[0] - a[0]) * hi, 0, a[2] + (b[2] - a[2]) * hi];
    };
    for (const r of sideRoads) {
      trim(r);
      r.reverse();
      trim(r);
      r.reverse();
    }
  }
  for (const r of sideRoads) settle(r, false);
  // (a side road meets the race road level at the junction: eased into its own heights over its first 90 m)
  {
    const pj = { index: 0, s: 0, d: 0, y: 0 };
    for (const r of sideRoads) {
      const ends = [0, r.length - 1].map((k) => {
        track.project(r[k][0], r[k][2], -1, pj);
        return { k, d: Math.abs(pj.d), y: track.y[pj.index] };
      });
      const end = ends[0].d <= ends[1].d ? ends[0] : ends[1];
      if (end.d > track.halfWidth + 12) continue;
      const order = end.k === 0 ? r : [...r].reverse();
      let acc = 0;
      for (let k = 0; k < order.length; k++) {
        if (k) acc += Math.hypot(order[k][0] - order[k - 1][0], order[k][2] - order[k - 1][2]);
        const w = THREE.MathUtils.smoothstep(acc, 0, 90);
        order[k][1] = end.y * (1 - w) + order[k][1] * w;
      }
    }
  }
  // a river: the valley's floor along it (the lowest ground within 25 m: the map's
  // line and the 30 m model don't quite agree where it runs), a metre down into
  // its bed, and only ever downhill, smoothed
  for (const P of riverLines) {
    const h = P.map(([x, , z]) => {
      let lo = naturalOf(x, z);
      for (let a = 0; a < 8; a++) for (const r of [12, 25]) lo = Math.min(lo, naturalOf(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r));
      return lo - 1.0;
    });
    const n = h.length;
    const head = h.slice(0, Math.min(5, n)).reduce((a, b) => a + b, 0) / Math.min(5, n);
    const tail = h.slice(Math.max(0, n - 5)).reduce((a, b) => a + b, 0) / Math.min(5, n);
    // (from its upper end down: never climbing)
    if (head >= tail) for (let k = 1; k < n; k++) h[k] = Math.min(h[k], h[k - 1]);
    else for (let k = n - 2; k >= 0; k--) h[k] = Math.min(h[k], h[k + 1]);
    for (let it = 0; it < 4; it++) {
      const c = h.slice();
      for (let k = 2; k < n - 2; k++) h[k] = (c[k - 2] + c[k - 1] + c[k] + c[k + 1] + c[k + 2]) / 5;
    }
    P.forEach((p, k) => (p[1] = h[k]));
  }
  const roads = [];
  const raceOpen = raceRuns(track, open);
  for (const run of raceOpen) {
    for (const p of pieces(run.map(([x, y, z]) => [x, y, z]))) roads.push({ pts: p, hw: track.halfWidth, verge: 1.6 });
  }
  for (const p of pieces(southRoad)) roads.push({ pts: p, hw: BELOW_HW, verge: 1.4 });
  for (const p of pieces(northRoad)) roads.push({ pts: p, hw: BELOW_HW, verge: 1.4 });
  for (const r of sideRoads) for (const p of pieces(r)) roads.push({ pts: p, hw: 4, verge: 1.4 });
  // (its channel: the bed 1.2 m under the water's line, out to 7.6 m; the banks rise from there, over the water's edges)
  for (const r of riverLines) for (const p of pieces(r, 200)) roads.push({ pts: p, hw: 7, verge: 0.6, below: 1.2 });
  // under the bridge: the ground well down below the deck (the abutments stand at its ends), the river's trench below that
  {
    const pts = [];
    for (let s = s0; s <= s1 + 1e-6; s += 3) {
      track.frameAt(Math.min(s, s1), fr);
      const e = Math.min(s - s0, s1 - s);
      pts.push([fr.x, fr.y - (1.2 + 4.8 * THREE.MathUtils.smoothstep(e, 0, 9)), fr.z]);
    }
    roads.push({ pts, hw: track.halfWidth + 1.6, verge: 2 });
  }

  const S_AT = R.tunnelAt(0);
  const N_AT = R.tunnelAt(TUNNEL_LEN);
  const forests = (geo?.green || []).filter((g) => g.kind === 'forest');
  const inForest = (x, z) => {
    for (const g of forests) {
      const P = g.pts;
      let inside = false;
      for (let i = 0, j = P.length / 2 - 1; i < P.length / 2; j = i++) {
        const xi = P[i * 2];
        const zi = P[i * 2 + 1];
        const xj = P[j * 2];
        const zj = P[j * 2 + 1];
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  };
  // which side of the tunnel a point is on: the Kullu side (Dhundi) or Lahaul
  const lahaul = (x, z) => (x - S_AT.x) * S_AT.tx + (z - S_AT.z) * S_AT.tz > TUNNEL_LEN / 2;
  const riverDist = (x, z) => {
    let best = Infinity;
    for (const P of riverLines) {
      for (let k = 0; k < P.length - 1; k++) {
        const ax = P[k][0];
        const az = P[k][2];
        const vx = P[k + 1][0] - ax;
        const vz = P[k + 1][2] - az;
        const l2 = vx * vx + vz * vz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2));
        best = Math.min(best, Math.hypot(ax + vx * t - x, az + vz * t - z));
      }
    }
    return best;
  };
  // the forest: on the Kullu side, where the map has it and where deodars
  // grow anyway below the tree line (about 3,350 m here), not on cliffs;
  // Lahaul's side is above it (a few willows and poplars by the river)
  const forestAt = (x, z, h, steep) => {
    if (lahaul(x, z)) return 0;
    const elev = h + DATUM;
    const lineK = 1 - THREE.MathUtils.smoothstep(elev, 3250, 3450);
    const cliff = 1 - THREE.MathUtils.smoothstep(steep, 0.32, 0.46);
    const mapped = forests.length ? (inForest(x, z) ? 1 : 0.3) : 0.7;
    return lineK * cliff * mapped;
  };
  // ---- past the North Portal the road runs along the Chandra's bank: on the
  // river side a paved walk behind a kerb, the barrier along its edge, where
  // people stand to look at the river and the mountains (the photos)
  const nPortalS = track.cpS[track.layout.marks.nPortal];
  const WALK0 = nPortalS + 34;
  const WALK1 = s0 - 14;
  const WALK_W = 2.9;
  let walkSide = 0;
  const walkLine = [];
  if (WALK1 - WALK0 > 20) {
    let lean = 0;
    for (let s = WALK0; s < WALK1; s += 4) {
      track.frameAt(s, fr);
      const d = track.halfWidth + 9;
      lean += naturalOf(fr.x - fr.rx * d, fr.z - fr.rz * d) < naturalOf(fr.x + fr.rx * d, fr.z + fr.rz * d) ? -1 : 1;
    }
    walkSide = lean < 0 ? -1 : 1;
    for (let s = WALK0; s <= WALK1 + 1e-6; s += 3) {
      track.frameAt(Math.min(s, WALK1), fr);
      const d = walkSide * (track.hwAt(track.indexAt(s)) + 0.15 + WALK_W / 2);
      walkLine.push([fr.x + fr.rx * d, fr.y, fr.z + fr.rz * d]);
    }
    roads.push({ pts: walkLine, hw: WALK_W / 2 + 0.3, verge: 1.2, below: 0.1 });
  }
  // ---- the top of the climb round the Atal Tunnel's entry gate (layouts/atal.js
  // U_GATE; satellite, the drives, Street View Oct 2025): level and paved wide.
  // On the left (as you drive in) the plaza: a parking band to its kerb, the
  // raised plaza beyond it with the flag, the ibex, the tea hut, out to the
  // edge over the valley; then the gate's left pillar; then the yard to the
  // portal. On the right, the way out and a parking strip along the foot of
  // the cut rock face; then the block wall from just past the gate.
  // Offsets are the real road's (m, + right of its centre line: the racing
  // line runs left of it through the gate, R.shiftAt).
  const UG = R.gate;
  const sGate = track.cpS[track.layout.marks.gate];
  const lin01 = (a, e0, e1) => Math.max(0, Math.min(1, (a - e0) / (e1 - e0)));
  const GZ = { pillarL: -9.0, pillarLo: -11.2, kerb: -13, plazaOut: -32, yard: -16, face: 12.5, wall: 6.5, post: 9.7, gate0: UG - 64, gate1: R.length };
  // (the drivable paving's outer edge on each side, by u; null: the road's own banks there)
  // (where the paving starts: out at the snow bank's reach, corridor.js, so the wall an auto meets runs on without a step)
  const BANK_EDGE = track.halfWidth + 1.35;
  const driveL = (u) => {
    if (u < UG - 66 || u > R.length) return null;
    if (u < UG - 58) return -BANK_EDGE + (GZ.kerb + BANK_EDGE) * lin01(u, UG - 66, UG - 58);
    if (u < UG - 1.1) return GZ.kerb;
    if (u <= UG + 1.1) return GZ.pillarL;
    if (u < R.length - 20) return GZ.pillarL + (GZ.yard - GZ.pillarL) * lin01(u, UG + 1.1, UG + 9);
    return GZ.yard + (-4.2 - GZ.yard) * lin01(u, R.length - 20, R.length - 6);
  };
  // (the block wall: in from the cut face past the gate, then out again at the
  // portal to meet the canopy's timber post, right of the right pillar)
  const ease01 = (a, e0, e1) => {
    const t = lin01(a, e0, e1);
    return t * t * (3 - 2 * t);
  };
  const wallLine = (u) => GZ.wall + (GZ.face - GZ.wall) * (1 - lin01(u, UG + 3, UG + 30)) + (GZ.post - GZ.wall) * ease01(u, R.length - 30, R.length - 8);
  // (on the right: open and level to the wall all the way to the portal, the snow heaped at the wall's foot)
  const driveR = (u) => {
    if (u < UG - 62 || u > R.length) return null;
    if (u < UG - 48) return BANK_EDGE + (GZ.face - BANK_EDGE) * lin01(u, UG - 62, UG - 48);
    if (u <= UG + 3) return GZ.face;
    return wallLine(u) - 0.3;
  };
  // (what is paved, drawn: the same, but under the gate's left pillar and the booth by it too)
  const paveL = (u) => {
    const d = driveL(u);
    if (d === null) return null;
    if (u > UG - 3 && u < UG + 9) return Math.min(d, -13.5 + 2.5 * lin01(u, UG + 3, UG + 9));
    // (by the portal: the forecourt of its timber building, where people stand)
    if (u > R.length - 34) return Math.min(d, GZ.yard - 13 * lin01(u, R.length - 34, R.length - 26));
    return d;
  };
  // (on the right, paved up to the block wall all the way to the portal: past the gate's open part the
  // snow bank lies on it, but the ground between the road and the wall is level, not the road's cutting)
  const paveR = (u) => {
    const d = driveR(u);
    if (d !== null) return d + 0.3;
    return u > UG + 30 && u < R.length - 1 ? wallLine(u) : null;
  };
  const uOfS = (s) => UG + (s - sGate);
  const sOfU = (u) => sGate + (u - UG);
  // a point d m right of the real road's centre line, h above the race road there (at the race's sample for u)
  const gateP = (u, dReal, h = 0) => {
    track.frameAt(sOfU(u), fr);
    const dd = dReal - R.shiftAt(u);
    return [fr.x + fr.rx * dd, fr.y + h, fr.z + fr.rz * dd];
  };
  // the paving's areas, each as its middle line and half width along it (carving, the ground's cut-out, the meshes)
  const pavingStrips = [];
  // (the race road's half width at s as its asphalt is drawn: each sample's own, straight between
  // them (mountainRoad.js). One sample's for the whole 3 m left a sliver where the road narrows
  // into the gate, between the asphalt's edge and the paving's, with no ground under it)
  const hwS = (s) => {
    const f = track.wrapS(s) / track.ds;
    const i0 = Math.floor(f);
    return track.hwAt(i0) + (track.hwAt(i0 + 1) - track.hwAt(i0)) * (f - i0);
  };
  {
    const left = [];
    const right = [];
    const plaza = [];
    for (let u = GZ.gate0; u <= GZ.gate1 + 1e-6; u += 2) {
      const hw = hwS(sOfU(u));
      const sh = R.shiftAt(u);
      const L = paveL(u);
      if (L !== null && L < sh - hw - 0.05) left.push({ u, a: sh - hw, b: L });
      const Rr = paveR(u);
      if (Rr !== null && Rr > sh + hw + 0.05) right.push({ u, a: sh + hw, b: Rr });
      if (u >= UG - 58 && u <= UG - 3) plaza.push({ u, a: GZ.kerb, b: GZ.plazaOut });
    }
    pavingStrips.push({ key: 'left', rows: left, h: 0, cut: null }, { key: 'right', rows: right, h: 0, cut: 4 }, { key: 'plaza', rows: plaza, h: 0.15, cut: null });
  }
  // (as carving: pieces of 6 m each with their own half width; as the ground's cut-out: laneLines)
  const pavingLines = [];
  // The ground's cut-out under a paving strip, as its drawn rows lie: lines
  // along it side by side, each overlapping the next, the outer two a half
  // width in from its edges. (A middle line with the strip's half width point
  // by point is a chain of discs, each as wide as its row: where a strip fans
  // out (the left paving to the plaza's kerb, the right to the rock face, the
  // portal's forecourt, the apron's taper) they reached up to a metre past the
  // drawn edge, the ground cut away there with no paving over it: a hole
  // showing the slope below.) rows [{ a, b }] across; P(row, d): its point d across.
  const laneLines = (rows, P) => {
    const H = 1.5;
    const maxW = Math.max(...rows.map((r) => Math.abs(r.b - r.a)));
    const K = maxW <= 2 * H ? 1 : Math.ceil((maxW - 2 * H) / H) + 1;
    const out = [];
    for (let j = 0; j < K; j++) {
      out.push(
        rows.map((r) => {
          const w = r.b - r.a;
          const aw = Math.abs(w);
          const h = Math.min(H, aw / 2);
          const c = K === 1 ? r.a + w / 2 : r.a + (Math.sign(w) || 1) * (h + ((aw - 2 * h) * j) / (K - 1));
          const q = P(r, c);
          return [q[0], q[1], q[2], h];
        }),
      );
    }
    return out;
  };
  for (const st of pavingStrips) {
    if (st.rows.length < 2) continue;
    const mid = st.rows.map((r) => {
      const c = (r.a + r.b) / 2;
      const p = gateP(r.u, c, st.h);
      return [p[0], p[1], p[2], Math.abs(r.b - r.a) / 2];
    });
    pavingLines.push(...laneLines(st.rows, (r, c) => gateP(r.u, c, st.h)));
    for (let k = 0; k < mid.length - 1; k += 3) {
      const pts = mid.slice(k, Math.min(mid.length, k + 4));
      if (pts.length < 2) continue;
      const hw = Math.max(...pts.map((p) => p[3]));
      // (square: its levelling stops where the paving does, at its ends as along its sides)
      // (the left's fill falls away gently: the plaza and the yard stand on a built-up shelf, not a cliff)
      roads.push({ pts: pts.map(([x, y, z]) => [x, y, z]), hw, verge: st.key === 'right' ? 0.6 : 1.2, below: 0.12, square: true, ...(st.cut ? { cut: st.cut } : { fill: 0.42 }) });
    }
  }
  // ---- the North Portal's apron (the 2024 drive): out of the box the road runs
  // on between level paving either side for some 30 m, the police check post's
  // booths, its boom raised, cones, people about; then the bend down to the river
  const APRON0 = nPortalS;
  const APRON1 = nPortalS + 30;
  const APRON_W = 4.6;
  const apronW = (s) => APRON_W * (1 - lin01(s, APRON1 - 9, APRON1));
  const apronRows = { [-1]: [], [1]: [] };
  for (const sg of [-1, 1]) {
    const mid = [];
    for (let s = APRON0; s <= APRON1 + 1e-6; s += 2) {
      track.frameAt(s, fr);
      const hw = hwS(s);
      const w = Math.max(0.2, apronW(s));
      apronRows[sg].push({ s, a: sg * hw, b: sg * (hw + w) });
      const d = sg * (hw + w / 2);
      mid.push([fr.x + fr.rx * d, fr.y, fr.z + fr.rz * d, w / 2]);
    }
    pavingLines.push(
      ...laneLines(apronRows[sg], (r, c) => {
        track.frameAt(r.s, fr);
        return [fr.x + fr.rx * c, fr.y, fr.z + fr.rz * c];
      }),
    );
    for (let k = 0; k < mid.length - 1; k += 3) {
      const pts = mid.slice(k, Math.min(mid.length, k + 4));
      if (pts.length < 2) continue;
      roads.push({ pts: pts.map(([x, y, z]) => [x, y, z]), hw: Math.max(...pts.map((p) => p[3])), verge: 1.2, below: 0.12, square: true });
    }
  }
  // (the rivers' channels near the race, in the fine ground along the roads: a channel 15 m across needs
  // finer than the 12 m grid to keep its banks over the water's edges; the water covers its bed)
  const riverNear = [];
  {
    const lapPts = [];
    for (let s = 0; s < track.length; s += 12) {
      const i = track.indexAt(s);
      if (!skip(i)) lapPts.push([track.x[i], track.z[i]]);
    }
    const nearLap = (x, z) => lapPts.some(([lx, lz]) => (lx - x) ** 2 + (lz - z) ** 2 < 350 * 350);
    for (const P of riverLines) {
      let run = [];
      for (const p of P) {
        if (nearLap(p[0], p[2])) run.push([p[0], p[1], p[2]]);
        else {
          if (run.length > 1) riverNear.push(run);
          run = [];
        }
      }
      if (run.length > 1) riverNear.push(run);
    }
  }
  // (the asphalt that is drawn: the ground isn't, under it)
  const surfaces = [
    ...raceOpen.map((run) => ({ pts: run.map(([x, y, z, i]) => [x, y, z, track.hwAt(i)]), hw: track.halfWidth })),
    { pts: southRoad, hw: BELOW_HW },
    { pts: northRoad, hw: BELOW_HW },
    ...sideRoads.map((r) => ({ pts: r, hw: 4 })),
    ...(walkLine.length > 1 ? [{ pts: walkLine, hw: WALK_W / 2 }] : []),
    ...pavingLines.map((pts) => ({ pts, hw: 1, square: true, inset: 0.2 })),
    ...riverNear.map((pts) => ({ pts, hw: 7.6 })),
  ];
  // the bore's volume (its floor and roof the whole way up, the North Portal 11 m above the South)
  const boreCut = { x: S_AT.x, z: S_AT.z, dx: S_AT.tx, dz: S_AT.tz, len: TUNNEL_LEN, half: 6.2, y0: Math.min(S_AT.y, N_AT.y) - 1.5, y1: Math.max(S_AT.y, N_AT.y) + 8.4 };
  // ---- the valley side of the race road. The elevation model (30 m, a
  // sample every 15 m) lays the hillside smoothly over the road's real bench:
  // between its samples the slope above the road runs on over it, so beside
  // the road on its downhill side the ground stood metres above the asphalt.
  // Drawn so, the road ran in a trench between two walls of snow, a ridge on
  // its valley side (the drives show none: the ground falls away from the
  // edge, the valley open). So on whichever side is the valley (the ground 60
  // m out no higher than the road and well below the other side's, no other
  // road down there), the ground is held under a slope falling from the
  // road's edge to the model's own height 55 m out: point by point
  // (naturalCap), not by the model's samples, which are too far apart to
  // carry it. The uphill side's cutting is the real one, left as it is.
  const VALLEY = 55;
  const valley = { cell: 16, cells: new Set(), rec: new Map(), list: [] };
  {
    const others = new RoadIndex([...pieces(southRoad), ...pieces(northRoad), ...sideRoads].map((pts) => ({ pts, hw: BELOW_HW })));
    const key = (cx, cz) => (cx + 4096) * 8192 + (cz + 4096);
    // (the race's own samples by 16 m cell: which stretch of it a point is nearest)
    const raceCells = new Map();
    for (let s = 0; s < track.length; s += 2) {
      const i = track.indexAt(s);
      if (skip(i)) continue;
      const kk = key(Math.floor(track.x[i] / 16), Math.floor(track.z[i] / 16));
      let arr = raceCells.get(kk);
      if (!arr) raceCells.set(kk, (arr = []));
      arr.push(i);
    }
    // (rings of cells out from the point's own, until no nearer sample can be left)
    const nearestRace = (px, pz) => {
      const cx = Math.floor(px / 16);
      const cz = Math.floor(pz / 16);
      let best = Infinity;
      let bi = -1;
      for (let r = 0; r <= 4; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
            for (const i of raceCells.get(key(cx + dx, cz + dz)) || []) {
              const d2 = (track.x[i] - px) ** 2 + (track.z[i] - pz) ** 2;
              if (d2 < best) {
                best = d2;
                bi = i;
              }
            }
          }
        }
        if (bi >= 0 && best <= (r * 16) ** 2) break;
      }
      return bi < 0 ? null : { i: bi, s: bi * track.ds, d: Math.sqrt(best) };
    };
    for (let s = 0; s < track.length; s += 2) {
      const i = track.indexAt(s);
      if (!open(i)) continue;
      track.frameAt(s, fr);
      const hw = track.hwAt(i);
      const out = (sg, e) => naturalOf(fr.x + fr.rx * sg * (hw + e), fr.z + fr.rz * sg * (hw + e)) - fr.y;
      const L = out(-1, 60);
      const Rr = out(1, 60);
      for (const [sg, far, other] of [[-1, L, Rr], [1, Rr, L]]) {
        if (!(far < other - 6 && far < 3)) continue;
        // another road down there (another leg of the race round a hairpin, the
        // map's road below the start)? Then the ground slopes from this road's
        // edge down to that one's level, and that one's own carving goes on from there
        let len = VALLEY;
        let hD = Math.min(out(sg, VALLEY) + fr.y, fr.y - 0.4);
        let skip = false;
        for (let e = 4; e <= VALLEY + 0.01; e += 2) {
          const px = fr.x + fr.rx * sg * (hw + e);
          const pz = fr.z + fr.rz * sg * (hw + e);
          let yB = null;
          const r = nearestRace(px, pz);
          if (r) {
            const ds = Math.abs(r.s - s);
            if (Math.min(ds, track.length - ds) > 30 && r.d < track.hwAt(r.i) + 1.5) yB = track.y[r.i];
          }
          if (yB === null) others.each(px, pz, (d, yR, hwO) => {
            if (d < hwO + 1.5) yB = yR;
          });
          if (yB === null) continue;
          // (one at this road's level or above it: not a valley side after all)
          if (yB > fr.y - 1.0) skip = true;
          else {
            len = Math.max(4, e - 2);
            hD = Math.min(yB + 0.3, fr.y - 0.4);
          }
          break;
        }
        if (skip) continue;
        const v = { y: fr.y, hw, hD, len };
        valley.list.push(v);
        valley.rec.set(i * 2 + (sg > 0 ? 1 : 0), v);
        // (the cells its strip crosses: where the cap may apply at all)
        for (let e = -hw; e <= len + 8; e += 4) {
          for (const a of [-2, 0, 2]) {
            const px = fr.x + fr.rx * sg * (hw + Math.min(e, len + 4)) + fr.tx * a * (1 + e / 25);
            const pz = fr.z + fr.rz * sg * (hw + Math.min(e, len + 4)) + fr.tz * a * (1 + e / 25);
            valley.cells.add(key(Math.floor(px / valley.cell), Math.floor(pz / valley.cell)));
          }
        }
      }
    }
    valley.at = (x, z, h) => {
      if (!valley.cells.has(key(Math.floor(x / valley.cell), Math.floor(z / valley.cell)))) return h;
      // (the race's nearest sample, and the side of it the point is on)
      const r = nearestRace(x, z);
      if (!r) return h;
      const i = r.i;
      const side = (x - track.x[i]) * -track.tz[i] + (z - track.z[i]) * track.tx[i];
      const v = valley.rec.get(i * 2 + (side > 0 ? 1 : 0));
      if (!v) return h;
      const e = r.d - v.hw;
      // (under the asphalt and out to the strip's end; the road's own carving covers the asphalt)
      if (e < -0.5 || e > v.len) return h;
      const f = Math.max(0, Math.min(1, e / v.len));
      const top = v.y - 0.5;
      return Math.min(h, top + (v.hD - top) * (f * f * (3 - 2 * f)));
    };
  }
  const terrain = buildTerrain(world, roads, {
    lite: world.lite,
    naturalCap: valley.list.length ? valley.at : null,
    surfaces,
    cuts: [boreCut],
    maskFn: (x, z, h, steep, index) => {
      const dRoad = index.dist(x, z);
      const slush = dRoad < 6 ? 1 - THREE.MathUtils.smoothstep(dRoad, 1.5, 6) : 0;
      const rd = riverLines.length ? riverDist(x, z) : Infinity;
      const bed = 1 - THREE.MathUtils.smoothstep(rd, 10, 45);
      return [forestAt(x, z, h, steep) * (1 - bed), 0, slush, bed];
    },
  });
  group.add(terrain.group);
  // (the ground as drawn, for whatever stands on it; as carved, for the road's own height under it)
  world.groundAt = terrain.groundAt;
  world.carvedAt = terrain.carvedAt;
  world.terrain = terrain;
  // (how far into the bore a point is, from its nearer end; -1 outside it: World hides the outside deep in it)
  world.boreDepth = (p) => {
    const rx = p.x - S_AT.x;
    const rz = p.z - S_AT.z;
    const along = rx * S_AT.tx + rz * S_AT.tz;
    if (along < 0 || along > TUNNEL_LEN || Math.abs(-rx * S_AT.tz + rz * S_AT.tx) > 6.5) return -1;
    const yRoad = S_AT.y + ((N_AT.y - S_AT.y) * along) / TUNNEL_LEN;
    return p.y < yRoad - 2 || p.y > yRoad + 9 ? -1 : Math.min(along, TUNNEL_LEN - along);
  };
  world.boreHides = [terrain.group];
  world.snowFx?.setCut(boreCut);
  const groundAt = terrain.groundAt;

  // ---- the race's edges: what is beside the asphalt (corridor.js EDGE)
  {
    const edgeL = new Uint8Array(N);
    const edgeR = new Uint8Array(N);
    const HW = track.halfWidth;
    for (let i = 0; i < N; i++) {
      if (track.roofed[i]) {
        edgeL[i] = edgeR[i] = EDGE.WALKWAY;
        continue;
      }
      if (onBridge[i]) {
        edgeL[i] = edgeR[i] = EDGE.BRIDGE;
        continue;
      }
      const rx = -track.tz[i];
      const rz = track.tx[i];
      const y = track.y[i];
      // a drop off the edge: the ground 9 m out well below the road
      for (const [arr, sg] of [[edgeL, -1], [edgeR, 1]]) {
        const g = terrain.natural(track.x[i] + rx * sg * (HW + 9), track.z[i] + rz * sg * (HW + 9));
        arr[i] = g < y - 2.6 ? EDGE.RAIL : EDGE.BANK;
      }
    }
    // (no barrier shorter than 12 m: a gap that short between two banks is a bank too)
    for (const arr of [edgeL, edgeR]) {
      for (let i = 0; i < N; i++) {
        if (arr[i] !== EDGE.RAIL || arr[(i - 1 + N) % N] === EDGE.RAIL) continue;
        let n = 0;
        while (n < N && arr[(i + n) % N] === EDGE.RAIL) n++;
        if (n * track.ds < 12) for (let k = 0; k < n; k++) arr[(i + k) % N] = EDGE.BANK;
      }
    }
    // (the walk past the North Portal: its kerb is the edge)
    if (walkSide) for (let s = WALK0; s <= WALK1; s += track.ds) (walkSide < 0 ? edgeL : edgeR)[track.indexAt(s)] = EDGE.WALKWAY;
    // (round the gate: level paving out to the plaza's kerb, a pillar, the yard; the way out to the rock face)
    const openL = new Float32Array(N);
    const openR = new Float32Array(N);
    for (let s = sOfU(GZ.gate0 - 4); s <= sOfU(GZ.gate1); s += track.ds) {
      const i = track.indexAt(s);
      if (track.roofed[i]) continue;
      const u = uOfS(i * track.ds);
      const hw = track.hwAt(i);
      const sh = R.shiftAt(u);
      const L = driveL(u);
      if (L !== null) {
        edgeL[i] = EDGE.OPEN;
        openL[i] = Math.max(0, sh - L - hw);
      }
      const Rr = driveR(u);
      if (Rr !== null) {
        edgeR[i] = EDGE.OPEN;
        openR[i] = Math.max(0, Rr - sh - hw);
      }
    }
    // (the North Portal's apron: level paving either side, out to its booths)
    for (let s = APRON0; s <= APRON1; s += track.ds) {
      const i = track.indexAt(s);
      if (track.roofed[i] || apronW(s) < 0.3) continue;
      edgeL[i] = edgeR[i] = EDGE.OPEN;
      openL[i] = openR[i] = apronW(s);
    }
    // a shuttle's way back (Track.mirror): where it runs over the way up, the
    // way up's edges, the sides swapped; through the gate's right bay, the
    // paving out to the rock face on its left, to the plaza on its right; round
    // the turning bays, open across to the other way's asphalt until the snow
    // island between them
    if (track.mirror) {
      const M = track.layout.marks;
      const sGD = track.cpS[M.gateD];
      for (let i = 0; i < N; i++) {
        if (!track.mirror[i]) continue;
        const along = track.deltaS(sGD, i * track.ds);
        if (Math.abs(along) <= 70) {
          const u = UG - along;
          const hw = track.hwAt(i);
          const sh = R.shiftDownAt(u);
          const L = driveR(u); // (its left: the right as you go up)
          const Rr = driveL(u);
          if (L !== null) {
            edgeL[i] = EDGE.OPEN;
            openL[i] = Math.max(0, L - sh - hw);
          }
          if (Rr !== null) {
            edgeR[i] = EDGE.OPEN;
            openR[i] = Math.max(0, sh - Rr - hw);
          }
          continue;
        }
        const j = track.mate[i];
        if (j < 0) continue;
        edgeL[i] = edgeR[j];
        edgeR[i] = edgeL[j];
        openL[i] = openR[j];
        openR[i] = openL[j];
      }
      for (const [a, b] of [['bayTopIn', 'bayTopOut'], ['bayBotIn', 'bayBotOut']]) {
        const sa = track.cpS[M[a]];
        const sb = track.cpS[M[b]];
        for (let s = sa; track.inRange(s, sa, sb); s += track.ds) {
          const i = track.indexAt(s);
          const m = track.mate[i];
          if (m >= 0 && track.mirror[m]) continue; // (still the road both ways share)
          // (open across to the other way's asphalt where the two overlap, then
          // in again as smoothly as the island widens between them: no step in
          // the wall an auto would be thrown across)
          const hw = track.hwAt(i);
          const island = 2 * hw + 1;
          const md = track.mateD[i];
          if (m >= 0 && md < island) {
            edgeR[i] = EDGE.OPEN;
            openR[i] = md * (1 - THREE.MathUtils.smoothstep(md, hw, island));
          } else edgeR[i] = EDGE.BANK; // (the snow island)
        }
      }
    }
    track.openL = openL;
    track.openR = openR;
    track.edgeL = edgeL;
    track.edgeR = edgeR;
  }

  const cb = new ChunkedBuilder(240);

  // ---- the paving round the gate: the road's level, the plaza raised a kerb's height (gate zone above).
  // In winter: ploughed, packed snow and slush over the asphalt in patches, the
  // asphalt showing through where wheels run (by the road, in the bays), the
  // snow whiter towards the edges where nobody drives
  const paving = { pos: [], col: [], idx: [] };
  let pavingShade = null;
  let pavingSkirt = null;
  {
    const ASPH = C('#525458');
    const PACK = C('#a4a7ac');
    const CLEAN = C('#d9dce1');
    const STONE = C('#8f8d88');
    const tmp = new THREE.Color();
    const shade = (pavingShade = (x, z, edge, plaza) => {
      // edge: 0 by the road .. 1 at the paving's outer edge
      const n = (relief(x * 0.9 + 31, z * 0.9 - 17) + 1.25) / 2.5;
      const m = (relief(x * 3.1, z * 3.1) + 1.25) / 2.5;
      if (plaza) return tmp.copy(STONE).lerp(CLEAN, Math.max(0, Math.min(1, 0.25 + 0.6 * n + 0.25 * edge - 0.2 * m)));
      const snowy = Math.max(0, Math.min(1, -0.15 + 0.85 * n + 0.65 * edge * edge + 0.15 * m));
      return snowy < 0.5 ? tmp.copy(ASPH).lerp(PACK, snowy * 2) : tmp.copy(PACK).lerp(CLEAN, (snowy - 0.5) * 2);
    });
    // (a paving strip's free edges, beside no road: a face from it down to below the ground. The
    // ground isn't drawn under paving, and the paving lies a little above it: looking in under
    // an edge from low down, from an auto, you saw through to the slope below: the user's
    // "empty ground holes" by the flag. The plaza has its kerbs and its far edge for that.)
    const SKIRT = C('#c9ccd1');
    pavingSkirt = (p, q) => {
      const down = (v) => [v[0], Math.min(groundAt(v[0], v[2]), v[1]) - 0.45, v[2]];
      cb.get(p[0], p[2], 'paving').quad(down(p), down(q), q, p, [0, 0, 1, 0, 1, 1, 0, 1], SKIRT);
    };
    for (const st of pavingStrips) {
      const R0 = st.rows;
      if (R0.length < 2) continue;
      const plaza = st.key === 'plaza';
      const M = Math.max(2, Math.ceil(Math.max(...R0.map((r) => Math.abs(r.b - r.a))) / 2.2));
      // (by the road: a lip UNDER_LAP in under the asphalt's edge, just below it, so no crack opens on the seam)
      const lap = plaza ? 0 : 1;
      const W = M + 1 + lap; // vertices a row
      const base = paving.pos.length / 3;
      for (const r of R0) {
        for (let c = -lap; c <= M; c++) {
          const t = Math.max(0, c / M);
          const d = c < 0 ? r.a - Math.sign(r.b - r.a) * UNDER_LAP : r.a + (r.b - r.a) * t;
          const p = gateP(r.u, d, st.h + (c < 0 ? -0.024 : 0.004));
          paving.pos.push(p[0], p[1], p[2]);
          const col = shade(p[0], p[2], t, plaza);
          paving.col.push(col.r, col.g, col.b);
        }
      }
      for (let k = 0; k < R0.length - 1; k++) {
        for (let c = 0; c < W - 1; c++) {
          const a0 = base + k * W + c;
          paving.idx.push(a0, a0 + 1, a0 + W, a0 + 1, a0 + W + 1, a0 + W);
        }
      }
      if (!plaza) {
        // its free edges, the outer side and the two ends: pavingSkirt
        const top = st.h + 0.004;
        for (let k = 0; k < R0.length - 1; k++) pavingSkirt(gateP(R0[k].u, R0[k].b, top), gateP(R0[k + 1].u, R0[k + 1].b, top));
        for (const r of [R0[0], R0[R0.length - 1]]) pavingSkirt(gateP(r.u, r.a, top), gateP(r.u, r.b, top));
        continue;
      }
      // the plaza's kerb to the road, and its far edge down to the ground over the valley
      for (let k = 0; k < R0.length - 1; k++) {
        const r0 = R0[k];
        const r1 = R0[k + 1];
        const ka0 = gateP(r0.u, r0.a, 0);
        const ka1 = gateP(r1.u, r1.a, 0);
        const a0 = gateP(r0.u, r0.a, st.h + 0.004);
        const a1 = gateP(r1.u, r1.a, st.h + 0.004);
        cb.get(ka0[0], ka0[2], 'paving').quad(ka0, ka1, a1, a0, [0, 0, 1, 0, 1, 1, 0, 1], C('#a3a19a'));
        const b0 = gateP(r0.u, r0.b, st.h + 0.004);
        const b1 = gateP(r1.u, r1.b, st.h + 0.004);
        const g0 = Math.min(groundAt(b0[0], b0[2]), b0[1]) - 0.4;
        const g1 = Math.min(groundAt(b1[0], b1[2]), b1[1]) - 0.4;
        cb.get(b0[0], b0[2], 'paving').quad([b0[0], g0, b0[2]], [b1[0], g1, b1[2]], b1, b0, [0, 0, 1, 0, 1, 1, 0, 1], C('#7d7b75'));
      }
      // its two ends, a kerb's height
      for (const r of [R0[0], R0[R0.length - 1]]) {
        const a = gateP(r.u, r.a, st.h + 0.004);
        const b = gateP(r.u, r.b, st.h + 0.004);
        cb.get(a[0], a[2], 'paving').quad(gateP(r.u, r.a, -0.3), gateP(r.u, r.b, -0.3), b, a, [0, 0, 1, 0, 1, 1, 0, 1], C('#a3a19a'));
      }
    }
  }

  // (the North Portal's apron: the same paving, on the race road's own frame)
  for (const sg of [-1, 1]) {
    const R0 = apronRows[sg];
    if (R0.length < 2) continue;
    const M = 3;
    const W = M + 2; // (and the lip under the asphalt)
    const base = paving.pos.length / 3;
    for (const r of R0) {
      track.frameAt(r.s, fr);
      for (let c = -1; c <= M; c++) {
        const t = Math.max(0, c / M);
        const d = c < 0 ? r.a - sg * UNDER_LAP : r.a + (r.b - r.a) * t;
        const p = [fr.x + fr.rx * d, fr.y + (c < 0 ? -0.024 : 0.004), fr.z + fr.rz * d];
        paving.pos.push(p[0], p[1], p[2]);
        const col = pavingShade(p[0], p[2], t, false);
        paving.col.push(col.r, col.g, col.b);
      }
    }
    for (let k = 0; k < R0.length - 1; k++) {
      for (let c = 0; c < W - 1; c++) {
        const a0 = base + k * W + c;
        if (sg < 0) paving.idx.push(a0, a0 + W, a0 + 1, a0 + 1, a0 + W, a0 + W + 1);
        else paving.idx.push(a0, a0 + 1, a0 + W, a0 + 1, a0 + W + 1, a0 + W);
      }
    }
    // (its free edges, as the gate's strips': pavingSkirt)
    const at = (r, d) => {
      track.frameAt(r.s, fr);
      return [fr.x + fr.rx * d, fr.y + 0.004, fr.z + fr.rz * d];
    };
    for (let k = 0; k < R0.length - 1; k++) pavingSkirt(at(R0[k], R0[k].b), at(R0[k + 1], R0[k + 1].b));
    for (const r of [R0[0], R0[R0.length - 1]]) pavingSkirt(at(r, r.a), at(r, r.b));
  }

  // ---- the road surfaces beyond the race (the race's own: track/mountainRoad.js)
  const roadSurface = (pts, hw, key) => {
    // (two ways, the texture's one way each: its shoulder at each edge, the centre line between)
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k];
      const b = pts[k + 1];
      const ra = dirRight(pts, k);
      const rb = dirRight(pts, k + 1);
      const v0 = (k * 4) / 18;
      const v1 = ((k + 1) * 4) / 18;
      const at = (p, r, d) => [p[0] + r[0] * d, p[1] + 0.02, p[2] + r[1] * d];
      cb.get(a[0], a[2], key).quad(at(a, ra, -hw), at(a, ra, 0), at(b, rb, 0), at(b, rb, -hw), [0, v0, 1, v0, 1, v1, 0, v1]);
      cb.get(a[0], a[2], key).quad(at(a, ra, 0), at(a, ra, hw), at(b, rb, hw), at(b, rb, 0), [1, v0, 0, v0, 0, v1, 1, v1]);
    }
  };
  roadSurface(southRoad, BELOW_HW, 'belowRoad');
  roadSurface(northRoad, BELOW_HW, 'belowRoad');
  for (const r of sideRoads) roadSurface(r, 4, 'belowRoad');

  // ---- snow banks: what the ploughs and blowers leave along the edge. Rows
  // across the bank (one soft form, no facets), but never the same twice: it
  // rises and falls along the road (a knee-high ridge here, a wall of snow
  // taller than an auto there), its face to the road steep where the blade
  // cut it, its crest lumpy, grey-brown with grit and spray low down
  const bankPos = [];
  const bankCol = [];
  const bankIdx = [];
  // the profile across, in metres out from the asphalt's edge: on a bank an
  // auto may run up onto, its first 1.35 m are the ramp the game drives on
  // (corridor.js: the packed shoulder, then the rise to about half a metre
  // where it stops a wheel), then the wall of snow the blade left, steep, up to
  // the crest, then on into the snow lying beyond (up a cutting or down a fill)
  const ROWS = 9;
  const profile = (out, h, sf, wTop, low, narrow) => {
    if (narrow && !low) {
      // (another road close by, the other arm of a hairpin: only the ramp, then down to the ground, no wall)
      out.push([0, 0], [0.35, 0.06], [0.85, 0.21], [1.35, 0.54], [1.6, 0.52], [1.9, 0.42], [2.3, 0.27], [2.7, 0.14], [3.1, 0.05]);
      return;
    }
    if (low) {
      // (under a barrier: a low ridge the barrier stands in)
      const w = 0.6 + wTop * 0.25;
      out.push([0, 0], [0.04, 0.03], [0.12, h * 0.45], [0.24, h * 0.85], [0.38, h], [0.55, h * 0.92], [0.75, h * 0.7], [w, h * 0.45], [w + 0.4, h * 0.25]);
      return;
    }
    const lift = 0.54;
    out.push([0, 0], [0.35, 0.06], [0.85, 0.21], [1.35, lift], [1.35 + 0.22 * sf, lift + (h - lift) * 0.6], [1.35 + 0.5 * sf, h * 0.96], [1.35 + 0.85 * sf, h], [1.35 + 0.85 * sf + wTop * 0.5, h * 0.98], [1.35 + 0.85 * sf + wTop, h * 0.92]);
  };
  // its colours, foot to crest: grit, spray, the cut face (in its own shade of blue-grey), the snow on top
  const DIRT = [C('#857f75'), C('#9d988f'), C('#b9bec4'), C('#ccd2d9'), C('#e3e7ec')];
  const n01 = (x, z, k) => Math.max(0, Math.min(1, (relief(x * k, z * k) + 1.25) / 2.5));
  // (rec(k, crest): told each row's crest height above its line, as drawn: the showroom camera looks over them)
  const bankStrip = (P, rxs, rzs, d0, sideSign, low, rec = null) => {
    const n = P.length;
    if (n < 2) return;
    const hB = [];
    const grit = [];
    const sfB = [];
    const topB = [];
    const narrowB = [];
    const fallsB = [];
    for (let k = 0; k < n; k++) {
      const [x, , z] = P[k];
      // (is another road's edge nearer than this one's, a few metres out? then this bank has no room for its wall)
      let narrow = false;
      for (const e of [3, 6, 9]) {
        const px = x + rxs[k] * sideSign * (d0 + e);
        const pz = z + rzs[k] * sideSign * (d0 + e);
        if (terrain.index.dist(px, pz) < e - 1.2) {
          narrow = true;
          break;
        }
      }
      narrowB.push(narrow);
      const big = n01(x + 311, z - 97, 0.55);
      const lumps = relief(x * 3.1, z * 3.1) * 0.08;
      // (on the valley side, the ground falling away behind it, the blowers throw
      // the snow on over the edge: a low windrow there, not a wall)
      const falls = !low[k] && groundAt(x + rxs[k] * sideSign * (d0 + 9), z + rzs[k] * sideSign * (d0 + 9)) < P[k][1] - 0.8;
      fallsB.push(falls);
      hB.push(low[k] ? 0.16 + 0.3 * big + lumps * 0.4 : falls ? 0.62 + 0.22 * big : 0.78 + 1.05 * Math.pow(big, 1.2) + lumps);
      sfB.push(0.55 + 0.9 * n01(z + 57, x - 13, 0.7));
      topB.push(0.3 + 0.9 * n01(z - 21, x + 88, 0.9));
      grit.push(n01(x - 71, z + 45, 1.6));
    }
    for (let it = 0; it < 2; it++) for (let k = 1; k < n - 1; k++) hB[k] = (hB[k - 1] + hB[k] * 2 + hB[k + 1]) / 4;
    // (a windrow is heaped, not drawn with a rule: lumps along it, after the smoothing)
    for (let k = 0; k < n; k++) if (fallsB[k]) hB[k] = Math.max(0.58, hB[k] + 0.22 * relief(P[k][0] * 0.9 + 13, P[k][2] * 0.9 - 7) + 0.3 * relief(P[k][0] * 3.3 - 41, P[k][2] * 3.3 + 23));
    // (where a bank begins or ends, at a paved apron, a plaza, a bridge: it tapers
    // down to its ramp over 8 m, the snow trailing off, never a sheer cut end)
    {
      let acc = 0;
      const along = [0];
      for (let k = 1; k < n; k++) along.push((acc += Math.hypot(P[k][0] - P[k - 1][0], P[k][2] - P[k - 1][2])));
      for (let k = 0; k < n; k++) {
        const e = Math.min(along[k], acc - along[k]);
        const f = Math.min(1, e / 8);
        const t = f * f * (3 - 2 * f);
        const floor = low[k] ? 0.08 : 0.56;
        hB[k] = floor + (hB[k] - floor) * t;
      }
    }
    if (rec) for (let k = 0; k < n; k++) rec(k, narrowB[k] && !low[k] ? 0.56 : low[k] ? hB[k] + 0.85 : hB[k] + 0.12);
    const base = bankPos.length / 3;
    const cols = ROWS + 1;
    const c = new THREE.Color();
    const prof = [];
    for (let k = 0; k < n; k++) {
      const [x, y, z] = P[k];
      const rx = rxs[k] * sideSign;
      const rz = rzs[k] * sideSign;
      prof.length = 0;
      profile(prof, hB[k], sfB[k], topB[k], low[k], narrowB[k]);
      prof.forEach(([e, g], q) => {
        const d = d0 + e;
        // (the wall and the crest lumpy; the ramp the wheels run on left smooth, as the game has it)
        const rough = q >= 4 ? 1 : 0;
        const lumpy = rough * relief(x * 2.3 + q * 7, z * 2.3) * 0.07 * hB[k];
        const jx = rough * relief(z * 1.7 + q, x * 1.7) * 0.1;
        const bx = x + rx * (d + jx);
        const bz = z + rz * (d + jx);
        // (past the ramp, where the ground as drawn already stands higher, the snow lies against it: piled at a
        // cutting's foot; but never climbing a face: a bank is a bank's height, whatever rises behind it)
        const by = q >= 4 && !narrowB[k] ? Math.min(Math.max(y + g + lumpy, groundAt(bx, bz) + 0.07), y + hB[k] + 0.5) : y + g + (narrowB[k] ? 0 : lumpy);
        bankPos.push(bx, by, bz);
        // grit and spray along the foot and the ramp, the cut face blue-grey, clean snow on top
        if (q <= 2) c.copy(DIRT[q === 0 ? 0 : 1]).lerp(DIRT[2], 1 - (0.45 + 0.55 * grit[k]) + (q === 2 ? 0.4 : 0));
        else if (q <= 5) c.copy(SNOW).lerp(DIRT[q - 1], q === 3 ? 0.7 : q === 4 ? 0.55 + 0.3 * grit[k] : 0.3);
        else c.copy(SNOW).lerp(DIRT[4], 0.25 * (1 - grit[k]));
        // (a windrow on the valley side: the plough's spoil, grey with grit all over, in patches)
        if (fallsB[k] && q >= 3) c.lerp(DIRT[q <= 4 ? 1 : 3], 0.2 + 0.35 * n01(bx * 1.7 + 5, bz * 1.7 - 9, 1));
        bankCol.push(c.r, c.g, c.b);
      });
      // (on into the ground's own snow: up to it in a cutting, down to it on a fill)
      const outer = d0 + prof[ROWS - 1][0] + 1.0;
      const gx = x + rx * outer;
      const gz = z + rz * outer;
      // (on into the ground's own snow; where the ground rises steeply behind, a cutting's face or another
      // road's, the bank ends tucked in under its crest instead: the face covers the rest)
      const gy = groundAt(gx, gz);
      const crest = y + hB[k];
      bankPos.push(gx, (narrowB[k] ? Math.min(gy, y) : gy > crest + 0.8 ? crest - 0.35 : gy) - 0.12, gz);
      bankCol.push(SNOW.r, SNOW.g, SNOW.b);
    }
    for (let k = 0; k < n - 1; k++) {
      for (let q = 0; q < cols - 1; q++) {
        const a = base + k * cols + q;
        const b = a + 1;
        const c2 = a + cols;
        const d = c2 + 1;
        // (facing up: across then along on the right, along then across on the left)
        if (sideSign > 0) bankIdx.push(a, b, c2, b, d, c2);
        else bankIdx.push(a, c2, b, b, c2, d);
      }
    }
  };
  // a W-beam crash barrier along a line, its road face at d0
  const barrier = (P, rxs, rzs, d0, sideSign) => {
    for (let k = 0; k < P.length - 1; k++) {
      const [x, y, z] = P[k];
      const [x1, y1, z1] = P[k + 1];
      const rx = rxs[k] * sideSign;
      const rz = rzs[k] * sideSign;
      const ax = x + rx * (d0 + 0.08);
      const az = z + rz * (d0 + 0.08);
      const bx = x1 + rxs[k + 1] * sideSign * (d0 + 0.08);
      const bz = z1 + rzs[k + 1] * sideSign * (d0 + 0.08);
      const q = [
        [ax, y + 0.45, az],
        [bx, y1 + 0.45, bz],
        [bx, y1 + 0.76, bz],
        [ax, y + 0.76, az],
      ];
      // (painted in Border Roads' black and yellow bands, a metre each, both faces)
      const mid = (i, j) => [(q[i][0] + q[j][0]) / 2, (q[i][1] + q[j][1]) / 2, (q[i][2] + q[j][2]) / 2];
      const m01 = mid(0, 1);
      const m32 = mid(3, 2);
      for (const [h, A, B, Bt, At] of [[0, q[0], m01, m32, q[3]], [1, m01, q[1], q[2], m32]]) {
        const col = (k * 2 + h) % 2 ? BAND_K : BAND_Y;
        if (sideSign > 0) {
          cb.get(ax, az, 'steel').quad(B, A, At, Bt, [0, 0, 1, 0, 1, 1, 0, 1], col);
          cb.get(ax, az, 'steel').quad(A, B, Bt, At, [0, 0, 1, 0, 1, 1, 0, 1], col);
        } else {
          cb.get(ax, az, 'steel').quad(A, B, Bt, At, [0, 0, 1, 0, 1, 1, 0, 1], col);
          cb.get(ax, az, 'steel').quad(B, A, At, Bt, [0, 0, 1, 0, 1, 1, 0, 1], col);
        }
      }
      // posts every 2 m; a lip of snow along the rail's top
      if (k % 2 === 0) {
        const px = x + rx * (d0 + 0.3);
        const pz = z + rz * (d0 + 0.3);
        cb.get(px, pz, 'steel').box(px, y + 0.25, pz, 0.15, 1.3, 0.15, Math.atan2(rx, rz), POST);
      }
      {
        const ex = rxs[k + 1] * sideSign;
        const ez = rzs[k + 1] * sideSign;
        const lip = [
          [x + rx * (d0 + 0.02), y + 0.77, z + rz * (d0 + 0.02)],
          [x1 + ex * (d0 + 0.02), y1 + 0.77, z1 + ez * (d0 + 0.02)],
          [x1 + ex * (d0 + 0.2), y1 + 0.83, z1 + ez * (d0 + 0.2)],
          [x + rx * (d0 + 0.2), y + 0.83, z + rz * (d0 + 0.2)],
        ];
        // (facing up)
        if (sideSign > 0) cb.get(x, z, 'snowCap').quad(lip[0], lip[3], lip[2], lip[1], [0, 0, 1, 0, 1, 1, 0, 1], SNOW);
        else cb.get(x, z, 'snowCap').quad(lip[0], lip[1], lip[2], lip[3], [0, 0, 1, 0, 1, 1, 0, 1], SNOW);
      }
    }
  };
  // (the crest of whatever lines each side of the race road, m above it by sample: the home screen's camera keeps a clear view over them)
  const bankTop = { L: new Float32Array(N), R: new Float32Array(N) };
  track.bankTop = bankTop;
  // the race's edges: banks where EDGE.BANK, barriers where EDGE.RAIL (a low bank at their foot)
  for (const [arr, sg] of [[track.edgeL, -1], [track.edgeR, 1]]) {
    let run = null;
    let kind = -1;
    const flush = () => {
      if (!run || run.P.length < 2) return;
      const top = sg < 0 ? bankTop.L : bankTop.R;
      bankStrip(run.P, run.rx, run.rz, run.hw + 0.02, sg, run.P.map(() => kind === EDGE.RAIL), (k, crest) => {
        const i = track.indexAt(run.S[k]);
        for (let j = 0; j < 3; j++) top[(i + j) % N] = Math.max(top[(i + j) % N], crest);
      });
      if (kind === EDGE.RAIL) barrier(run.P, run.rx, run.rz, run.hw + 0.12, sg);
    };
    for (let s = 0; s < track.length; s += world.lite ? 3 : 2) {
      const i = track.indexAt(s);
      // (the road both ways share stops 5 m short of a turning bay's mouth: the bay's own edges go on from there, its way into the bay curving off out to where this side's would stand)
      const k = skip(i) || nearBay(i) ? -1 : arr[i];
      if (k !== kind) {
        flush();
        run = k === EDGE.BANK || k === EDGE.RAIL ? { P: [], rx: [], rz: [], S: [], hw: track.hwAt(i) } : null;
        kind = k;
      }
      if (!run) continue;
      track.frameAt(s, fr);
      run.P.push([fr.x, fr.y, fr.z]);
      run.S.push(s);
      run.rx.push(fr.rx);
      run.rz.push(fr.rz);
    }
    flush();
  }
  // the ploughs' windrow round the gate's paved left side: from where the race
  // road's own bank stops, out round the plaza's south end, along its far edge
  // over the valley, back in at its north end and on along the yard to the
  // South Portal's forecourt (so the paving ends at snow heaped along its edge,
  // as a cleared area does, never at a bare step down)
  {
    const raw = [];
    const along = (u0, u1, dOf) => {
      for (let u = u0; u < u1 - 0.01; u += 2) raw.push([u, dOf(u)]);
    };
    const across = (u, d0, d1) => {
      const n = Math.max(1, Math.round(Math.abs(d1 - d0) / 2));
      for (let k = 0; k < n; k++) raw.push([u, d0 + ((d1 - d0) * k) / n]);
    };
    along(UG - 64, UG - 58, paveL);
    across(UG - 58, GZ.kerb, GZ.plazaOut - 0.3);
    along(UG - 58, UG - 3, () => GZ.plazaOut - 0.3);
    across(UG - 3, GZ.plazaOut - 0.3, paveL(UG - 3));
    along(UG - 3, R.length - 4.8, paveL);
    raw.push([R.length - 4.8, paveL(R.length - 4.8)]);
    // (the corners rounded: Chaikin's corner cutting, three times)
    let pts = raw;
    for (let it = 0; it < 3; it++) {
      const next = [pts[0]];
      for (let k = 0; k < pts.length - 1; k++) {
        const [a, b] = [pts[k], pts[k + 1]];
        next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      next.push(pts[pts.length - 1]);
      pts = next;
    }
    // (in the world, on the paving's own level: the plaza's raised kerb, the rest the road's)
    const onPlaza = (u, d) => u > UG - 58.5 && u < UG - 2.5 && d < GZ.kerb + 0.5;
    const P = pts.map(([u, d]) => gateP(u, d, onPlaza(u, d) ? 0.15 : 0));
    // (the paved side is on the right of the way the line runs: the snow goes out to its left)
    const rxs = [];
    const rzs = [];
    for (let k = 0; k < P.length; k++) {
      const a = P[Math.max(0, k - 1)];
      const b = P[Math.min(P.length - 1, k + 1)];
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      rxs.push(-(b[2] - a[2]) / l);
      rzs.push((b[0] - a[0]) / l);
    }
    bankStrip(P, rxs, rzs, -0.3, -1, P.map(() => false));
  }
  // the roads beyond the race: banks both sides (low ones over the drops)
  for (const [ln, hw] of [[southRoad, BELOW_HW], [northRoad, BELOW_HW], ...sideRoads.map((r) => [r, 4])]) {
    const rxs = [];
    const rzs = [];
    for (let k = 0; k < ln.length; k++) {
      const r = dirRight(ln, k);
      rxs.push(r[0]);
      rzs.push(r[1]);
    }
    for (const sign of [-1, 1]) {
      const low = ln.map(([x, y, z], k) => terrain.natural(x + rxs[k] * sign * (hw + 9), z + rzs[k] * sign * (hw + 9)) < y - 2.6);
      bankStrip(ln, rxs, rzs, hw + 0.05, sign, low);
    }
  }

  // ---- the walk past the North Portal: the kerb, the paving, its wall down to the river's side, the barrier, the flags over it
  if (walkSide) {
    const sg = walkSide;
    const face = (key, p0, p1, p2, p3, out, col) => {
      const ax = p1[0] - p0[0];
      const ay = p1[1] - p0[1];
      const az = p1[2] - p0[2];
      const bx = p3[0] - p0[0];
      const by = p3[1] - p0[1];
      const bz = p3[2] - p0[2];
      const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
      const q = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0 ? [p0, p1, p2, p3] : [p0, p3, p2, p1];
      cb.get(p0[0], p0[2], key).quad(q[0], q[1], q[2], q[3], [0, 0, 1, 0, 1, 1, 0, 1], col);
    };
    const KERB = 0.25;
    const PAVE = C('#c4beb2');
    const PAVE_DK = C('#a9a398');
    const WALLC = C('#b9b6ae');
    const P = [];
    const rxs = [];
    const rzs = [];
    for (let s = WALK0; s <= WALK1 + 1e-6; s += 1.5) {
      const f = track.frameAt(Math.min(s, WALK1), {});
      f.hw = track.hwAt(track.indexAt(s));
      P.push(f);
    }
    for (let k = 0; k < P.length - 1; k++) {
      const a = P[k];
      const b = P[k + 1];
      const at = (f, d, h) => [f.x + f.rx * sg * d, f.y + h, f.z + f.rz * sg * d];
      const out = [a.rx * sg, 0, a.rz * sg];
      face('plain', at(a, a.hw, 0), at(b, b.hw, 0), at(b, b.hw, KERB), at(a, a.hw, KERB), [-out[0], 0, -out[2]], C('#9d9a93'));
      face('plain', at(a, a.hw, KERB), at(b, b.hw, KERB), at(b, b.hw + 0.3, KERB), at(a, a.hw + 0.3, KERB), [0, 1, 0], C('#8e8b84'));
      face('plain', at(a, a.hw + 0.3, KERB), at(b, b.hw + 0.3, KERB), at(b, b.hw + 0.15 + WALK_W, KERB), at(a, a.hw + 0.15 + WALK_W, KERB), [0, 1, 0], k % 2 ? PAVE : PAVE_DK);
      // (snow swept to the walk's back edge, against the barrier's foot)
      face('snowCap', at(a, a.hw + WALK_W - 0.45, KERB + 0.01), at(b, b.hw + WALK_W - 0.45, KERB + 0.01), at(b, b.hw + 0.12 + WALK_W, KERB + 0.16), at(a, a.hw + 0.12 + WALK_W, KERB + 0.16), [0, 1, 0], SNOW);
      // its outer wall, down past the ground towards the river
      const ga = Math.min(groundAt(...[at(a, a.hw + WALK_W + 1.2, 0)].map((p) => [p[0], p[2]])[0]), a.y - 1) - 0.8;
      const gb = Math.min(groundAt(...[at(b, b.hw + WALK_W + 1.2, 0)].map((p) => [p[0], p[2]])[0]), b.y - 1) - 0.8;
      const oa = at(a, a.hw + 0.15 + WALK_W, KERB);
      const ob = at(b, b.hw + 0.15 + WALK_W, KERB);
      face('plain', [oa[0], ga, oa[2]], [ob[0], gb, ob[2]], ob, oa, out, WALLC);
      if (k % 3 === 0) {
        const bx = oa[0] + out[0] * 0.35;
        const bz = oa[2] + out[2] * 0.35;
        const top = oa[1] - 0.6;
        if (top > ga + 0.5) cb.get(bx, bz, 'plain').box(bx, (top + ga) / 2, bz, 0.7, top - ga, 0.45, Math.atan2(out[0], out[2]), C('#aaa79f'));
      }
    }
    // the barrier along the walk's edge (its road face towards the walk), on the walk's level
    const BP = P.map((f) => [f.x, f.y + KERB, f.z]);
    for (const f of P) {
      rxs.push(f.rx);
      rzs.push(f.rz);
    }
    const hw0 = P[0].hw;
    barrier(BP, rxs, rzs, hw0 + WALK_W - 0.25, sg);
    // the flags: strung over it from pole to pole
    for (let k = 0; k < P.length - 1; k += 5) {
      const a = P[k];
      const b = P[Math.min(P.length - 1, k + 5)];
      const pa = [a.x + a.rx * sg * (a.hw + WALK_W + 0.05), a.y + KERB + 2.3, a.z + a.rz * sg * (a.hw + WALK_W + 0.05)];
      const pb = [b.x + b.rx * sg * (b.hw + WALK_W + 0.05), b.y + KERB + 2.3, b.z + b.rz * sg * (b.hw + WALK_W + 0.05)];
      cb.get(pa[0], pa[2], 'steel').box(pa[0], a.y + KERB + 1.15, pa[2], 0.05, 2.3, 0.05, 0, C('#6b5a46'));
      flagString(cb, 'flag', pa, pb, k);
    }
  }

  // ---- the portals and the bore between them
  {
    // (the South Portal's great retaining wall of blocks: along the approach's
    // right side from just past the gate to the mouth, in from the foot of the
    // cut rock face to the road's edge)
    const wall = [];
    // (to the canopy's post, 5.4 m out in front of the box's mouth)
    for (let u = UG + 3; u <= R.length - 5.4 + 1e-6; u = Math.min(u + 3, u < R.length - 5.4 - 1e-6 ? R.length - 5.4 : u + 3)) {
      const a = R.realAt(u);
      const d = wallLine(u);
      track.frameAt(sOfU(u), fr);
      wall.push([a.x + a.rx * d, fr.y, a.z + a.rz * d]);
    }
    // (the race road's own height t m in from the South Portal: the bore and the boxes are built on it)
    const sP = track.cpS[track.layout.marks.sPortal];
    const sN = track.cpS[track.layout.marks.nPortal];
    const tunnelY = (t) => track.frameAt(sP + ((sN - sP) * t) / TUNNEL_LEN, fr).y;
    group.add(buildPortal(world, S_AT, { wall, south: true, yAt: (z) => tunnelY(z) }));
    const back = { ...N_AT, tx: -N_AT.tx, tz: -N_AT.tz, rx: -N_AT.rx, rz: -N_AT.rz };
    group.add(buildPortal(world, back, { south: false, yAt: (z) => tunnelY(TUNNEL_LEN - z) }));
    group.add(buildBore(world, S_AT, N_AT, { lite: world.lite, yAt: tunnelY }));
  }

  // ---- the entry gate and its plaza (atalGate.js), the tricolour on the plaza's flagpole
  {
    const frameAt = (z) => {
      const a = R.realAt(UG + z);
      track.frameAt(sOfU(UG + z), fr);
      return { ...a, y: fr.y };
    };
    const gate = buildGate(world, frameAt, { lite: world.lite });
    group.add(gate.group);
    if (gate.flagTop) world.flags.add(gate.flagTop, 6, 4, 'india');
  }

  // ---- the bridge over the Chandra (its truss over the river's channel)
  {
    let mid = (s0 + s1) / 2;
    let best = Infinity;
    for (let s = s0; s <= s1; s += 2) {
      track.frameAt(s, fr);
      const d = riverLines.length ? riverDist(fr.x, fr.z) : Infinity;
      if (d < best) {
        best = d;
        mid = s;
      }
    }
    group.add(buildChandraBridge(world, s0, s1, { mid }));
  }

  // ---- the rivers' water (frozen at the edges in winter, open down the middle)
  {
    // (glacier water in winter: grey-green, slow, ice along its edges)
    // (water's own colour is dark: what brightens it is the sky it mirrors, little of which shows from the road)
    const ice = C('#dde4e6').multiplyScalar(4.2);
    const open = C('#ffffff');
    const waterMat = paintWorld(new THREE.MeshToonMaterial({ color: C('#253536'), gradientMap: RAMP_SOFT, vertexColors: true }), { paint: 0.3, grime: 0 });
    for (const P of riverLines) {
      const pos = [];
      const col = [];
      const idx = [];
      for (let k = 0; k < P.length; k++) {
        const r = dirRight(P, k);
        const w = 8.3;
        // (the open water down the middle wanders a little between its shelves of ice)
        const mid = 0.35 + 0.15 * Math.sin(k * 0.7);
        for (const sg of [-1, -mid, mid, 1]) {
          pos.push(P[k][0] + r[0] * w * sg, P[k][1] - 0.25, P[k][2] + r[1] * w * sg);
          const c = Math.abs(sg) > 0.9 ? ice : open;
          col.push(c.r, c.g, c.b);
        }
      }
      for (let k = 0; k < P.length - 1; k++) {
        for (let q = 0; q < 3; q++) {
          const a = k * 4 + q;
          idx.push(a, a + 1, a + 4, a + 1, a + 5, a + 4);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, waterMat);
      m.name = 'river';
      group.add(m);
    }
  }

  // ---- the forest (Kullu side) and Lahaul's few trees
  {
    const reach = 420; // m from the race's road: real trees; beyond, the ground paints them (terrain.js)
    const lap = [];
    for (let s = 0; s < track.length; s += 10) {
      const i = track.indexAt(s);
      if (!skip(i)) lap.push([track.x[i], track.z[i]]);
    }
    const near = (x, z) => {
      let best = Infinity;
      for (const p of lap) best = Math.min(best, (p[0] - x) ** 2 + (p[1] - z) ** 2);
      return Math.sqrt(best);
    };
    const box = terrain.fineBox;
    const step = world.lite ? 15 : 11;
    let planted = 0;
    for (let z = box.z0; z < box.z1; z += step) {
      for (let x = box.x0; x < box.x1; x += step) {
        const px = x + (rnd() - 0.5) * step * 0.9;
        const pz = z + (rnd() - 0.5) * step * 0.9;
        if (near(px, pz) > reach) continue;
        if (terrain.index.dist(px, pz) < 7.5) continue;
        // (none over the tunnel's line near either mouth)
        const rel = (px - S_AT.x) * S_AT.tx + (pz - S_AT.z) * S_AT.tz;
        const across = Math.abs(-(px - S_AT.x) * S_AT.tz + (pz - S_AT.z) * S_AT.tx);
        if (rel > -40 && rel < TUNNEL_LEN + 40 && across < 26) continue;
        const h = terrain.natural(px, pz);
        const gx = (terrain.natural(px + 4, pz) - terrain.natural(px - 4, pz)) / 8;
        const gz = (terrain.natural(px, pz + 4) - terrain.natural(px, pz - 4)) / 8;
        const steep = 1 - 1 / Math.sqrt(1 + gx * gx + gz * gz);
        const rd = riverLines.length ? riverDist(px, pz) : Infinity;
        if (rd < 22) continue;
        if (lahaul(px, pz)) {
          // Lahaul: bare willows and poplars along the valley floor by the river, few
          if (rd > 160 || steep > 0.12 || rnd() > 0.18) continue;
          world.treeRequests.push({ type: 'bare', x: px, z: pz, y: groundAt(px, pz), s: 0.9 + rnd() * 0.5 });
          planted++;
          continue;
        }
        if (rnd() > forestAt(px, pz, h, steep)) continue;
        const t = rnd();
        const type = t < 0.58 ? 'deodar' : t < 0.86 ? 'fir' : 'bare';
        world.treeRequests.push({ type, x: px, z: pz, y: groundAt(px, pz), s: 0.75 + rnd() * 0.55 });
        planted++;
      }
    }
    world.manaliTrees = planted;
  }

  // ---- Border Roads' boards, hairpin warnings, milestones along the climb (on the left, facing the way up)
  {
    const board = (s, key, w, h, side = -1, yUp = 1.7) => {
      track.frameAt(s, fr);
      const i = track.indexAt(s);
      const d = side * (track.hwAt(i) + 2.6);
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      const y = Math.max(fr.y, groundAt(x, z));
      // (turned a little towards the road, its face to the driver coming up: a board on the left turns right)
      const ry = fr.heading + Math.PI - side * 0.25;
      for (const o of [-w * 0.38, w * 0.38]) cb.get(x, z, 'plain').box(x + Math.cos(ry) * o, y + (yUp + h / 2) / 2, z - Math.sin(ry) * o, 0.08, yUp + h / 2, 0.08, ry, POST);
      cb.get(x, z, 'plain').box(x, y + yUp + h / 2, z, w + 0.08, h + 0.08, 0.05, ry, C('#2b2b2b'));
      addSignQuad(cb.get(x, z, 'signToon'), atlas.get(key), x + Math.sin(ry) * 0.07, y + yUp + h / 2, z + Math.cos(ry) * 0.07, w, h, ry); // (clear of its posts, which stand 4 cm out)
    };
    const portal = track.cpS[track.layout.marks.sPortal];
    const slogans = ['bro_slow', 'bro_curves', 'bro_ice', 'bro_hurry'];
    let k = 0;
    for (let s = 120; s < portal - 120; s += 380) board(s, slogans[k++ % slogans.length], 2.6, 0.98);
    // the hairpins' warnings, 60 m before each
    for (const mk of ['h5', 'h6']) board(track.cpS[track.layout.marks[mk]] - 60, 'warn_hairpin', 1.0, 0.875, -1, 1.5);
    board(track.cpS[track.layout.marks.h6] - 110, 'bro_horn', 2.6, 0.98);
    // the milestones: Manali 23, 24 up the climb (the portal is 25 km out)
    for (const [km, s] of [[23, 300], [24, 1300]]) {
      track.frameAt(s, fr);
      const d = -(track.hwAt(track.indexAt(s)) + 1.9);
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      const y = Math.max(fr.y, groundAt(x, z));
      const ry = fr.heading + Math.PI + 0.4; // (on the left, turned towards the road)
      cb.get(x, z, 'plain').box(x, y + 0.45, z, 0.5, 0.9, 0.22, ry, C('#f2f2ee'));
      addSignQuad(cb.get(x, z, 'signToon'), atlas.get(`km_${km}`), x + Math.sin(ry) * 0.115, y + 0.5, z + Math.cos(ry) * 0.115, 0.48, 0.72, ry);
    }
    // the green board on its gantry before the portal: ATAL TUNNEL ahead
    {
      const s = portal - 260;
      track.frameAt(s, fr);
      const hw = track.hwAt(track.indexAt(s));
      for (const d of [-(hw + 1.8), hw + 1.8]) {
        const x = fr.x + fr.rx * d;
        const z = fr.z + fr.rz * d;
        cb.get(x, z, 'plain').box(x, fr.y + 3.6, z, 0.35, 7.6, 0.35, fr.heading, C('#9aa0aa'));
      }
      cb.get(fr.x, fr.z, 'plain').box(fr.x, fr.y + 7.2, fr.z, hw * 2 + 3.6, 0.45, 0.45, fr.heading, C('#9aa0aa'));
      const item = atlas.get('dir_atal');
      const w = 6.4;
      addSignQuad(cb.get(fr.x, fr.z, 'signToon'), item, fr.x - fr.tx * 0.3, fr.y + 5.6, fr.z - fr.tz * 0.3, w, w / item.aspect, fr.heading + Math.PI);
    }
  }

  // ---- the junction past the bridge: the green board, on the left (NH-3 on to Sissu, NH-505 to Gramphu)
  {
    const s = track.cpS[track.layout.marks.junction] - 55;
    track.frameAt(s, fr);
    const d = -(track.hwAt(track.indexAt(s)) + 2.6);
    const x = fr.x + fr.rx * d;
    const z = fr.z + fr.rz * d;
    const y = Math.max(fr.y, groundAt(x, z));
    const item = atlas.get('dir_sissu');
    const w = 3.9;
    const h = w / item.aspect;
    const ry = fr.heading + Math.PI + 0.2; // (on the left, turned towards the road)
    for (const o of [-w * 0.4, w * 0.4]) cb.get(x, z, 'plain').box(x + Math.cos(ry) * o, y + (2.1 + h) / 2, z - Math.sin(ry) * o, 0.1, 2.1 + h, 0.1, ry, C('#9aa0aa'));
    addSignQuad(cb.get(x, z, 'signBoard'), item, x + Math.sin(ry) * 0.06, y + 2.1 + h / 2, z + Math.cos(ry) * 0.06, w, h, ry);
    cb.get(x, z, 'plain').box(x, y + 2.1 + h / 2, z, w + 0.06, h + 0.06, 0.06, ry, C('#c9ccd1'));
  }

  // ---- the North Portal's check post (the 2024 drive): white booths either
  // side of the apron, a dark window each, snow on their roofs; the boom
  // raised on the left; cones along the apron's edges; the police board on its
  // stand. (Everything past the apron's edge: never in the way.)
  {
    const at = (s, d) => {
      track.frameAt(s, fr);
      return [fr.x + fr.rx * d, fr.y, fr.z + fr.rz * d, fr.heading];
    };
    const hw = track.halfWidth;
    for (const [sg, s] of [[-1, APRON0 + 9], [1, APRON0 + 12]]) {
      const [x, y, z, h] = at(s, sg * (hw + APRON_W + 1.6));
      cb.get(x, z, 'plain').box(x, y + 1.25, z, 2.2, 2.5, 2.6, h, C('#eef0ee'));
      cb.get(x, z, 'plain').box(x, y + 0.08, z, 2.5, 0.16, 2.9, h, C('#9a978f'));
      cb.get(x, z, 'plain').box(x, y + 2.56, z, 2.5, 0.12, 2.9, h, C('#c9c7c0'));
      cb.get(x, z, 'snowCap').box(x, y + 2.68, z, 2.3, 0.12, 2.7, h, SNOW);
      // (its window and door to the road)
      const wx = x - fr.rx * sg * 1.11;
      const wz = z - fr.rz * sg * 1.11;
      cb.get(wx, wz, 'plain').box(wx - fr.tx * 0.5, y + 1.55, wz - fr.tz * 0.5, 0.04, 0.9, 1.1, h + Math.PI / 2, C('#33424e'));
      cb.get(wx, wz, 'plain').box(wx + fr.tx * 0.75, y + 1.05, wz + fr.tz * 0.75, 0.04, 1.9, 0.8, h + Math.PI / 2, C('#8a8f94'));
    }
    // the boom: its post and counterweight on the left, the arm raised
    {
      const [x, y, z, h] = at(APRON0 + 5, -(hw + APRON_W + 0.5));
      cb.get(x, z, 'plain').box(x, y + 0.55, z, 0.45, 1.1, 0.45, h, C('#e9e9e6'));
      for (let k = 0; k < 8; k++) cb.get(x, z, 'plain').box(x, y + 1.45 + k * 0.62, z, 0.12, 0.62, 0.12, h, k % 2 ? C('#d6202a') : C('#f4f4f0'));
    }
    // the police board on its stand, by the left booth
    {
      const [x, y, z, h] = at(APRON0 + 15, -(hw + APRON_W + 0.6));
      const item = atlas.get('police_check');
      const w = 1.3;
      const bh = w / item.aspect;
      const ry = h + Math.PI;
      for (const o of [-0.55, 0.55]) cb.get(x, z, 'plain').box(x + fr.rx * o, y + (1.2 + bh) / 2, z + fr.rz * o, 0.06, 1.2 + bh, 0.06, h, C('#d9d9d6'));
      cb.get(x, z, 'plain').box(x, y + 1.2 + bh / 2, z, w + 0.06, bh + 0.06, 0.04, h, C('#d9d9d6'));
      addSignQuad(cb.get(x, z, 'signBoard'), item, x + Math.sin(ry) * 0.06, y + 1.2 + bh / 2, z + Math.cos(ry) * 0.06, w, bh, ry);
    }
    // cones along both edges of the apron, white-banded
    for (let s = APRON0 + 3; s < APRON1 - 6; s += 3.2) {
      for (const sg of [-1, 1]) {
        const [x, y, z] = at(s, sg * (track.hwAt(track.indexAt(s)) + apronW(s) + 0.35));
        const cone = new THREE.ConeGeometry(0.2, 0.72, 10);
        cone.translate(x, y + 0.38, z);
        cb.get(x, z, 'plain').addGeometry(cone, new THREE.Matrix4(), C('#ef5a1f'));
        cb.get(x, z, 'plain').box(x, y + 0.46, z, 0.31, 0.08, 0.31, 0, C('#f4f4f0'));
        cb.get(x, z, 'plain').box(x, y + 0.03, z, 0.42, 0.06, 0.42, 0, C('#ef5a1f'));
      }
    }
  }

  // ---- along the walk by the Chandra: the stalls' boards on their stands (tea, the snow-gear sellers' numbers)
  if (walkSide) {
    const board = (s, key, w) => {
      track.frameAt(s, fr);
      const d = walkSide * (track.hwAt(track.indexAt(s)) + 2.0);
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      const item = atlas.get(key);
      const h = w / item.aspect;
      // (an A-frame: it faces the traffic coming up, a little turned to the road)
      const ry = fr.heading + Math.PI - walkSide * 0.35;
      const y = fr.y + 0.25;
      for (const o of [-w * 0.42, w * 0.42]) cb.get(x, z, 'plain').box(x + Math.cos(ry) * o, y + 0.35, z - Math.sin(ry) * o, 0.05, 0.7, 0.05, ry, C('#4a3a2c'));
      cb.get(x, z, 'plain').box(x, y + 0.7 + h / 2, z, w + 0.05, h + 0.05, 0.04, ry, C('#4a3a2c'));
      addSignQuad(cb.get(x, z, 'signBoard'), item, x + Math.sin(ry) * 0.03, y + 0.7 + h / 2, z + Math.cos(ry) * 0.03, w, h, ry);
    };
    board(WALK0 + 14, 'tea_board', 0.75);
    board(WALK0 + 31, 'stall_17', 0.55);
    board(WALK0 + 38, 'stall_18', 0.55);
    board(WALK0 + 70, 'tea_board', 0.75);
  }

  // ---- the turn boards: wherever another road goes on from the race's and
  // the race doesn't take it, a row of Border Roads' chevron boards across
  // its mouth, facing whoever comes along the race, pointing the race's way
  // (past the bridge: NH-505, straight on up the valley to Gramphu; the race
  // turns left onto NH-3 for Sissu)
  {
    const item = atlas.get('chevron_bro');
    const flip = { uv: [item.uv[2], item.uv[1], item.uv[0], item.uv[3]] };
    const pj = { index: 0, s: 0, d: 0, y: 0 };
    world.turnBoards = []; // (where each row stands: for the tests)
    for (const r of sideRoads) {
      // (the end of it at the race road: the nearer one)
      const ends = [0, r.length - 1].map((k) => {
        track.project(r[k][0], r[k][2], -1, pj);
        return { k, d: Math.abs(pj.d) - track.hwAt(pj.index), s: pj.s };
      });
      const end = ends[0].d <= ends[1].d ? ends[0] : ends[1];
      if (end.d > 12) continue;
      const p0 = r[end.k];
      const p1 = r[end.k === 0 ? 1 : r.length - 2];
      let dx = p1[0] - p0[0];
      let dz = p1[2] - p0[2];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      // (which way the race goes on from here, as someone facing up the side road sees it)
      track.frameAt(end.s + 40, fr);
      const rightX = -dz;
      const rightZ = dx;
      const raceRight = fr.tx * rightX + fr.tz * rightZ > 0;
      const ry = Math.atan2(-dx, -dz);
      world.turnBoards.push({ x: p0[0] + dx * 1.6, z: p0[2] + dz * 1.6, s: end.s, d: end.d, raceRight });
      // (just past the windrow the ploughs leave across the mouth, up on tall posts to read over it)
      for (const o of [-4.2, -1.4, 1.4, 4.2]) {
        const x = p0[0] + dx * 1.6 + rightX * o;
        const z = p0[2] + dz * 1.6 + rightZ * o;
        const y = groundAt(x, z);
        const top = Math.max(y + 2.5, p0[1] + 2.7);
        for (const q of [-1.0, 1.0]) cb.get(x, z, 'plain').box(x + rightX * q, (y + top) / 2 - 0.3, z + rightZ * q, 0.1, top - y + 0.6, 0.1, ry, POST);
        cb.get(x, z, 'plain').box(x, top, z, 2.75, 0.84, 0.13, ry, C('#1b1b1b')); // (deeper than its posts, or they come through its face)
        addSignQuad(cb.get(x, z, 'signToon'), raceRight ? item : flip, x + Math.sin(ry) * 0.095, top, z + Math.cos(ry) * 0.095, 2.65, 0.74, ry);
      }
      // and under the middle two, the road's closed: ROAD CLOSED / सड़क बंद (NH-505 shuts past Koksar in winter)
      {
        const x = p0[0] + dx * 1.7;
        const z = p0[2] + dz * 1.7;
        const y = groundAt(x, z);
        const item2 = atlas.get('road_closed');
        const top = Math.max(y + 1.45, p0[1] + 1.6);
        cb.get(x, z, 'plain').box(x, top, z, 1.66, 0.86, 0.05, ry, C('#1b1b1b'));
        addSignQuad(cb.get(x, z, 'signBoard'), item2, x + Math.sin(ry) * 0.035, top, z + Math.cos(ry) * 0.035, 1.6, 0.8, ry);
        for (const q of [-0.6, 0.6]) cb.get(x, z, 'plain').box(x + rightX * q, (y + top) / 2 - 0.3, z + rightZ * q, 0.08, top - y + 0.2, 0.08, ry, POST);
      }
    }
  }

  // ---- the finish line: a gantry over the road in Lahaul, the valley beyond
  {
    const s = track.raceLength;
    track.frameAt(s, fr);
    const hw = track.hwAt(track.indexAt(s));
    const H = 7.6;
    for (const d of [-(hw + 1.6), hw + 1.6]) {
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      const foot = Math.min(groundAt(x, z), fr.y) - 1;
      const top = fr.y + H + 0.6;
      cb.get(x, z, 'plain').box(x, (top + foot) / 2, z, 0.9, top - foot, 0.9, fr.heading, C('#f4f1ea'));
    }
    const item = atlas.get('banner_finish_manali');
    const w = hw * 2 + 2.2;
    const h = w / item.aspect;
    cb.get(fr.x, fr.z, 'plain').box(fr.x, fr.y + H, fr.z, w + 0.3, h + 0.3, 0.7, fr.heading, C('#1b1233'));
    for (const f of [-1, 1]) addSignQuad(cb.get(fr.x, fr.z, 'signBoard'), item, fr.x + fr.tx * f * 0.4, fr.y + H, fr.z + fr.tz * f * 0.4, w, h, fr.heading + (f < 0 ? Math.PI : 0));
  }

  // ---- the race's two ends (a shuttle, Track.shuttle): round each turning
  // bay's far side, Border Roads' chevrons pointing the way round (a U-turn
  // to the right, as the traffic keeps left), the END board in the middle of
  // them, up on their posts over the snow; past them the road closed,
  // barricades right across it, ROAD CLOSED to the bay, a ploughed heap behind
  world.bayBoards = []; // (where they stand: for the tests)
  if (track.shuttle) {
    const chevron = atlas.get('chevron_bro');
    const chevronFlip = { uv: [chevron.uv[2], chevron.uv[1], chevron.uv[0], chevron.uv[3]] };
    const endBoard = atlas.get('turn_back');
    const sign = atlas.get('road_closed');
    const pj = { index: 0, s: 0, d: 0, y: 0 };
    // (each bay: where its two ways part on the road's middle, the way into it; the closed road past it, its way away)
    const bays = [];
    {
      const a = R.at(R.bayBot);
      const r = R.at(southEnd - 1.5);
      bays.push({ x: a.x, z: a.z, tx: -a.tx, tz: -a.tz, road: { x: r.x, y: r.y, z: r.z, tx: -r.tx, tz: -r.tz } });
    }
    {
      const a = R.northAt(R.bayTop);
      const r = R.northAt(northStart + 1.5);
      bays.push({ x: a.x, z: a.z, tx: a.tx, tz: a.tz, road: { x: r.x, y: r.y, z: r.z, tx: r.tx, tz: r.tz } });
    }
    const board = (x, z, ry, W, H, top, y, item, posts) => {
      const vx = Math.cos(ry);
      const vz = -Math.sin(ry);
      for (const q of posts) cb.get(x, z, 'plain').box(x + vx * q, (y + top) / 2 - 0.3, z + vz * q, 0.09, top - y + 0.6, 0.09, ry, POST);
      cb.get(x, z, 'plain').box(x, top, z, W + 0.1, H + 0.1, 0.05, ry, C('#1b1b1b'));
      addSignQuad(cb.get(x, z, 'signToon'), item, x + Math.sin(ry) * 0.035, top, z + Math.cos(ry) * 0.035, W, H, ry);
    };
    for (const B of bays) {
      const rx = -B.tz;
      const rz = B.tx;
      const cx = B.x + B.tx * R.bayIn;
      const cz = B.z + B.tz * R.bayIn;
      const rad = R.bayR + track.halfWidth + 2.3;
      for (const deg of [28, 58, 90, 122, 152]) {
        const ph = (deg * Math.PI) / 180;
        const ox = -rx * Math.cos(ph) + B.tx * Math.sin(ph);
        const oz = -rz * Math.cos(ph) + B.tz * Math.sin(ph);
        const x = cx + ox * rad;
        const z = cz + oz * rad;
        track.project(x, z, -1, pj);
        const roadY = track.y[pj.index];
        const crest = Math.max(track.bankTop?.L[pj.index] || 0, track.bankTop?.R[pj.index] || 0);
        const y = groundAt(x, z);
        // (facing the bay's middle)
        const ry = Math.atan2(-ox, -oz);
        if (deg === 90) {
          const W = 2.6;
          const H = W / endBoard.aspect;
          const top = Math.max(roadY + 1.9 + H / 2, roadY + crest + 0.5 + H / 2, y + 1.5 + H / 2);
          board(x, z, ry, W, H, top, y, endBoard, [-0.95, 0.95]);
          world.bayBoards.push({ x, z, top, roadY, kind: 'end' });
          continue;
        }
        // (the way round, as someone looking out at the board sees it)
        const travelX = rx * Math.sin(ph) + B.tx * Math.cos(ph);
        const travelZ = rz * Math.sin(ph) + B.tz * Math.cos(ph);
        const right = travelX * -oz + travelZ * ox > 0;
        const top = Math.max(roadY + 2.0, roadY + crest + 0.85, y + 1.5);
        board(x, z, ry, 1.9, 0.53, top, y, right ? chevron : chevronFlip, [-0.7, 0.7]);
        world.bayBoards.push({ x, z, top, roadY, kind: 'chevron', right });
      }
      // the barricades across the closed road beyond (a: its point, its way away from the bay)
      const a = B.road;
      const ry = Math.atan2(a.tx, a.tz);
      const arx = -a.tz;
      const arz = a.tx;
      const reach = BELOW_HW + 0.8;
      const n = Math.max(2, Math.round((reach * 2) / 1.9));
      for (let k = 0; k < n; k++) {
        const d = -reach + 0.95 + k * 1.9;
        const x = a.x + arx * d;
        const z = a.z + arz * d;
        const gy = Math.max(a.y, Math.min(groundAt(x, z), a.y + 0.4));
        // (a steel barricade: two legs, two boards striped black and yellow)
        for (const o of [-0.75, 0.75]) cb.get(x, z, 'steel').box(x + arx * o, gy + 0.55, z + arz * o, 0.08, 1.1, 0.5, ry, POST);
        for (const [h, hh] of [[0.5, 0.22], [0.92, 0.26]]) {
          for (let b = 0; b < 4; b++) {
            const o = -0.71 + b * 0.475;
            cb.get(x, z, 'steel').box(x + arx * o, gy + h, z + arz * o, 0.475, hh, 0.06, ry, (b + k) % 2 ? BAND_K : BAND_Y);
          }
        }
        if (k === n >> 1) {
          cb.get(x, z, 'steel').box(x + a.tx * 0.08, gy + 1.45, z + a.tz * 0.08, 0.07, 1.5, 0.07, ry, POST);
          addSignQuad(cb.get(x, z, 'signToon'), sign, x - a.tx * 0.05, gy + 2.05, z - a.tz * 0.05, 1.2, 0.6, ry + Math.PI);
        }
      }
      // the snow the plough left in a heap behind them
      const bx = a.x + a.tx * 3.4;
      const bz = a.z + a.tz * 3.4;
      cb.get(bx, bz, 'snowCap').box(bx, a.y + 0.55, bz, reach * 2 + 1, 1.1, 3.2, ry, SNOW);
      world.bayBoards.push({ x: a.x, z: a.z, kind: 'closed' });
    }
  }

  // ---- people at the portals: tourists with their phones, the police by the booth
  {
    const crowd = new Crowd({ lite: world.lite, seed: 3060 });
    const JACKETS = ['#2b2f3a', '#7a1f2b', '#2f4f6f', '#c98b2b', '#3d3d3d', '#1f5e4a', '#a23a2a', '#e6e2d8'].map((h) => C(h));
    const free = (x, z) => terrain.index.dist(x, z) > 5.2;
    const crowdAt = (at, back, side, n, phones = 0.6) => {
      for (let k = 0; k < n; k++) {
        const t = back + (rnd() - 0.5) * 14;
        const d = side * (track.halfWidth + 6 + rnd() * 6);
        const x = at.x - at.tx * t + at.rx * d;
        const z = at.z - at.tz * t + at.rz * d;
        if (!free(x, z)) continue;
        // (most of them face the portal, phones up)
        const ry = Math.atan2(at.x - x, at.z - z) + (rnd() - 0.5) * 0.8;
        const woman = rnd() < 0.35;
        crowd.add(x, groundAt(x, z), z, ry, 0.95 + rnd() * 0.1, { body: woman ? 'woman_kurta' : rnd() < 0.5 ? 'man_shirt' : 'teen', clip: rnd() < phones ? 'phone' : 'idle', color: JACKETS[Math.floor(rnd() * JACKETS.length)] });
      }
    };
    // (the gate's plaza, as Street View has it: on its raised paving, out of an auto's way)
    {
      const at = (x, z) => {
        const a = R.realAt(UG + z);
        track.frameAt(sOfU(UG + z), fr);
        return [a.x + a.rx * x, fr.y, a.z + a.rz * x, Math.atan2(a.rx, a.rz), Math.atan2(a.tx, a.tz)];
      };
      const person = (x, z, face, body, clip, y = 0.15) => {
        const [px, py, pz, right] = at(x, z);
        crowd.add(px, py + y, pz, right + face, 0.95 + rnd() * 0.1, { body, clip, color: JACKETS[Math.floor(rnd() * JACKETS.length)] });
      };
      // at the tea hut: the man with his kettle, two with their tea
      person(-14.8, -45.6, 0, 'man_kurta', 'hold');
      person(-15.3, -47.8, -0.6, 'man_shirt', 'eat');
      person(-15.1, -43.6, 2.6, 'woman_kurta', 'talk');
      // at the edge over the valley, phones up
      for (const [z, body] of [[-50, 'man_shirt'], [-45, 'woman_kurta'], [-38.5, 'teen'], [-33, 'saree'], [-21, 'man_shirt'], [-17, 'woman_lehenga']]) person(-30.4 + rnd() * 0.6, z + (rnd() - 0.5) * 1.5, Math.PI + (rnd() - 0.5) * 0.7, body, rnd() < 0.75 ? 'phone' : 'idle');
      // by the flag: one waving for the photo, one taking it, one looking up at it
      person(-21.4, -29.2, Math.PI / 2 + 0.3, 'woman_kurta', 'wave');
      person(-25.6, -24.6, -0.6, 'man_shirt', 'phone');
      person(-19.6, -24.0, 0.4, 'teen', 'idle');
      // by the ibex
      person(-18.0, -8.4, 2.2, 'man_kurta', 'phone');
      person(-18.6, -13.6, 1.0, 'woman_kurta', 'idle');
      // the police at the gate: by the booth and the control cabin, watching the road
      person(-13.9, -2.4, 0, 'police', 'atEase', 0);
      person(-15.2, -7.6, 0.25, 'police', 'atEase', 0.15);
    }
    // (the South Portal: on the timber building's forecourt, past the yard's drivable part, looking at the mouth)
    for (let k = 0; k < 6; k++) {
      const lx = -18 - rnd() * 9;
      const lz = -9 - rnd() * 6;
      const x = S_AT.x + S_AT.rx * lx + S_AT.tx * lz;
      const z = S_AT.z + S_AT.rz * lx + S_AT.tz * lz;
      const tx = S_AT.x + S_AT.rx * -2 + S_AT.tx * 2;
      const tz = S_AT.z + S_AT.rz * -2 + S_AT.tz * 2;
      const woman = rnd() < 0.4;
      crowd.add(x, groundAt(x, z), z, Math.atan2(tx - x, tz - z) + (rnd() - 0.5) * 0.6, 0.95 + rnd() * 0.1, { body: woman ? 'woman_kurta' : rnd() < 0.5 ? 'man_shirt' : 'teen', clip: rnd() < 0.65 ? 'phone' : 'idle', color: JACKETS[Math.floor(rnd() * JACKETS.length)] });
    }
    // the police at the South Portal's booth
    for (const [t, d] of [[9, -8.2], [12, -9.4]]) {
      const x = S_AT.x - S_AT.tx * t + S_AT.rx * d;
      const z = S_AT.z - S_AT.tz * t + S_AT.rz * d;
      crowd.add(x, groundAt(x, z), z, Math.atan2(S_AT.rx, S_AT.rz), 1, { body: 'police', clip: 'atEase' });
    }
    // Lahaul: along the walk past the portal, at the barrier, looking out over the river (phones up)
    if (walkSide) {
      for (let k = 0; k < 11; k++) {
        const s = WALK0 + 5 + ((WALK1 - WALK0 - 10) * (k + rnd() * 0.6)) / 11;
        const f = track.frameAt(s, {});
        const d = walkSide * (track.hwAt(track.indexAt(s)) + 1.1 + rnd() * 1.3);
        const x = f.x + f.rx * d;
        const z = f.z + f.rz * d;
        const look = Math.atan2(f.rx * walkSide, f.rz * walkSide) + (rnd() - 0.5) * 1.1;
        const woman = rnd() < 0.4;
        crowd.add(x, f.y + 0.25, z, look, 0.95 + rnd() * 0.1, { body: woman ? (rnd() < 0.5 ? 'woman_kurta' : 'saree') : rnd() < 0.6 ? 'man_shirt' : 'teen', clip: rnd() < 0.55 ? 'phone' : 'idle', color: JACKETS[Math.floor(rnd() * JACKETS.length)] });
      }
    }
    // the police at the North Portal's check post: by each booth, one with the board, watching the road
    {
      const hw = track.halfWidth;
      for (const [s, d, face, clip] of [[APRON0 + 7.5, -(hw + APRON_W + 0.4), 0.3, 'atEase'], [APRON0 + 13.5, -(hw + APRON_W + 0.2), -0.2, 'hold'], [APRON0 + 10.5, hw + APRON_W + 0.4, Math.PI - 0.3, 'atEase']]) {
        track.frameAt(s, fr);
        const x = fr.x + fr.rx * d;
        const z = fr.z + fr.rz * d;
        // (facing the road, across it)
        crowd.add(x, fr.y + 0.02, z, fr.heading + Math.sign(d) * -Math.PI / 2 + face, 1, { body: 'police', clip });
      }
    }
    // more on the walk, in twos and threes by the barrier, some on the far side of the apron
    if (walkSide) {
      for (let k = 0; k < 12; k++) {
        const s = WALK0 + 8 + ((WALK1 - WALK0 - 14) * (k + 0.5)) / 12;
        const f = track.frameAt(s, {});
        for (let m = 0; m < (k % 3 === 0 ? 3 : 2); m++) {
          const d = walkSide * (track.hwAt(track.indexAt(s)) + 1.0 + rnd() * 1.5);
          const t = s + (rnd() - 0.5) * 2.4;
          const g = track.frameAt(t, {});
          const x = g.x + g.rx * d;
          const z = g.z + g.rz * d;
          const look = Math.atan2(f.rx * walkSide, f.rz * walkSide) + (rnd() - 0.5) * 1.6;
          const woman = rnd() < 0.45;
          crowd.add(x, g.y + 0.25, z, look, 0.95 + rnd() * 0.1, { body: woman ? (rnd() < 0.5 ? 'woman_kurta' : 'saree') : rnd() < 0.6 ? 'man_shirt' : 'teen', clip: rnd() < 0.5 ? 'phone' : rnd() < 0.5 ? 'talk' : 'idle', color: JACKETS[Math.floor(rnd() * JACKETS.length)] });
        }
      }
    }
    // a guard in khaki at the North Portal's mouth, beside the boom
    {
      const bx = -N_AT.rx;
      const bz = -N_AT.rz;
      const x = N_AT.x + bx * 7.5 + N_AT.tx * 3.6;
      const z = N_AT.z + bz * 7.5 + N_AT.tz * 3.6;
      crowd.add(x, N_AT.y + 0.02, z, Math.atan2(N_AT.tx, N_AT.tz) + 0.4, 1, { body: 'police', clip: 'atEase' });
    }
    crowd.build(world, group);
    world.crowds.push(crowd);
  }

  // (the rest of the dressing's materials)
  const snowMat = (mats.snowSurface ||= snowMaterial());
  cb.build(group, {
    belowRoad: mats.mountainRoad || mats.roadOld,
    steel: paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true }), { paint: 0.3, grime: 0.2 }),
    snowCap: snowMat,
    // (the paving round the gate: two-sided, flat; fresh snow settles on it in a snowfall, as on the ground)
    paving: (mats.gatePaving ||= paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, side: THREE.DoubleSide }), { paint: 0.55, grime: 0.5 })),
    flag: (mats.prayerFlags ||= flagMaterial()),
    plain: mats.plain,
    signToon: world.signMats.toon,
    signBoard: world.signMats.board,
  });
  if (paving.idx.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(paving.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(paving.col, 3));
    g.setIndex(paving.idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mats.gatePaving);
    m.name = 'gatePaving';
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    group.add(m);
  }
  if (bankIdx.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(bankPos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(bankCol, 3));
    g.setIndex(bankPos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(bankIdx, 1) : new THREE.Uint16BufferAttribute(bankIdx, 1));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, snowMat);
    m.name = 'snowBanks';
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    // (in a group of their own: the group is what's hidden deep in the bore, the fog's culling sets the mesh's own flag)
    const banks = new THREE.Group();
    banks.name = 'snowBanksGroup';
    banks.add(m);
    group.add(banks);
    world.boreHides?.push(banks);
  }
  group.traverse((o) => {
    if (o.isMesh && o.name !== 'river') o.receiveShadow = true;
  });
  return group;
}
