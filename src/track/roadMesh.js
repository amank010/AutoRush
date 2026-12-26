import * as THREE from 'three';
import { markOpenings } from '../world/corridor.js';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { ROAD_TEX_LENGTH, laneCount } from '../world/textures.js';
import { buildMountainRoad } from './mountainRoad.js';

const CURB = 0.35;
const CURB_H = 0.22;
const WALK = 4.15; // sidewalk width
const MEDIAN = 3.0;
const PARAPET_IN = 0.25;
const PARAPET_TOP = 0.3;
const PARAPET_H = 1.05;
const DECK = 1.4;
export const RAMP_SOLID_BELOW = 4.5; // below this height the flyover is an earth-filled ramp
// a walled median (layout.dividedRoads median: 'wall'): Veer Nariman Road's,
// a planter as high as a car's bonnet, its face painted in black and white
// blocks, a hedge along its top
export const MEDIAN_WALL_H = 0.95;

/**
 * The road's cross-section, in metres from the centreline (the numbers in
 * comments are for the standard 7 m half-width). Each track sets its own
 * width (layout.halfWidth: as wide as the real road) with setCross() before
 * its city is built; everything placed beside the road reads it from here.
 */
export const CROSS = {};
export function setCross(hw = 7) {
  const OPP = hw * 2; // the opposite carriageway matches ours
  Object.assign(CROSS, {
    HW: hw,
    CURB,
    CURB_H,
    WALK,
    MEDIAN,
    OPP,
    medianCentre: hw + CURB + MEDIAN / 2, // 8.85
    oppStart: hw + CURB + MEDIAN + CURB, // 10.7
    oppEnd: hw + CURB + MEDIAN + CURB + OPP, // 24.7
    farWalkEnd: hw + CURB + MEDIAN + CURB + OPP + CURB + WALK, // 29.2
    walkEnd: hw + CURB + WALK, // 11.5
    parapetOuter: hw + PARAPET_IN + PARAPET_TOP, // 7.55
  });
}
setCross(7);

const C = (hex) => new THREE.Color(hex);
const COL = {
  parapet: C('#e8e2d9'),
  parapetBand: C('#d2cac0'),
  deck: C('#aaa39e'),
  wall: C('#dad2c8'),
  walkEdge: C('#a7968a'),
  medianEdge: C('#8c7a66'),
  portal: C('#cfc5b8'),
  girder: C('#4d5a66'),
  tunnelLight: C('#fff1cf').multiplyScalar(1.6),
};

/**
 * Builds every road surface: carriageway, kerbs, footpaths, medians, the
 * opposite carriageway on divided straights, and the flyover deck with its
 * parapets and ramp walls. Also tags the track with per-sample flags that
 * the decoration passes use.
 */
export function buildRoad(track, mats, occ) {
  setCross(track.halfWidth);
  // (a mountain road, the Manali track's: its own surface, shoulders and no city kerbs: track/mountainRoad.js)
  if (track.layout.road === 'mountain') return buildMountainRoad(track, mats, occ);
  const HW = CROSS.HW;
  const group = new THREE.Group();
  group.name = 'road';
  const cb = new ChunkedBuilder(160);
  const { N, ds, layout } = track;
  const L = track.length;
  const texLen = L / Math.round(L / ROAD_TEX_LENGTH);
  const curbLen = L / Math.round(L / 2);
  // (a flyover's parapet: the city's pale concrete, or a layout's own, layout.env.parapet [top, face])
  const para = layout.env?.parapet;
  const PARA_TOP = para ? C(para[0]) : COL.parapet;
  const PARA_BAND = para ? C(para[1]) : COL.parapetBand;

  // ---- per-sample flags ---------------------------------------------------
  const divided = (track.divided = new Uint8Array(N));
  const elev = (track.elevated = new Uint8Array(N));
  // (closed: the other carriageway is there to see, behind a median nobody
  // crosses, Marine Drive's fence or a city road's divider; medianFence: the
  // fence's stretch, nothing planted on it)
  const closed = (track.closedMedian = new Uint8Array(N));
  const fenced = (track.medianFence = new Uint8Array(N));
  const walledM = (track.medianWall = new Uint8Array(N));
  // (a median planted with clipped cones among its shrubs: Madame Cama Road's)
  const coned = (track.medianCones = new Uint8Array(N));
  // (a bare one: a concrete divider, or the metro's piers in a barrier; nothing planted on it)
  const bare = (track.medianBare = new Uint8Array(N));
  // the median's kerbs: as high as the layout says (Marine Drive's stand
  // higher than an ordinary kerb), a walled median's its wall's height
  // (only beside a median nobody crosses: an auto is walled in at its kerb,
  // corridor.js, so it never climbs one)
  const kerbH = new Float32Array(N).fill(CURB_H);
  for (const r of layout.dividedRoads) {
    const s0 = track.cpS[r.from[0]] + r.from[1];
    const s1 = track.cpS[r.to[0]] + r.to[1];
    for (let i = 0; i < N; i++) {
      if (!track.inRange(i * ds, s0, s1)) continue;
      divided[i] = 1;
      if (r.closed) closed[i] = 1;
      if (r.median === 'fence') fenced[i] = 1;
      if (r.median === 'cones') coned[i] = 1;
      if (r.median === 'bare') bare[i] = 1;
      if (r.closed && r.median === 'wall') {
        walledM[i] = 1;
        kerbH[i] = MEDIAN_WALL_H;
      } else if (r.closed && r.kerbH) kerbH[i] = r.kerbH;
    }
  }
  // A U-turn through the shared median (layout.twin.turn: its zone's kind;
  // Marine Drive's at G Road): round it, past its outside, the road carries
  // on (the carriageways beyond the gap: no footpath across them, asphalt);
  // up to it and away from it, where the two legs are too close together
  // for Track.twin, the median between them (1: the turn; 2: the approach,
  // which lays the median; 3: the way out, its kerb only)
  const turnNear = (track.turnNear = new Uint8Array(N));
  if (layout.twin?.turn) {
    let s0 = Infinity;
    let s1 = -Infinity;
    for (let i = 0; i < N; i++) {
      if (track.zones[track.zoneIndex[i]].kind !== layout.twin.turn) continue;
      turnNear[i] = 1;
      s0 = Math.min(s0, i * ds);
      s1 = Math.max(s1, i * ds);
    }
    // (out from the turn either way until the legs are twinned again)
    if (s0 < s1) {
      const twinAt = (i) => !!track.twin?.[(i + N) % N];
      const a = Math.round(s0 / ds);
      const b = Math.round(s1 / ds);
      for (let k = 1; k < 160 / ds && !twinAt(a - k); k++) turnNear[(a - k + N) % N] ||= 2;
      for (let k = 1; k < 160 / ds && !twinAt(b + k); k++) turnNear[(b + k) % N] ||= 3;
    }
  }
  // (half the way across to the other leg, where its median's grass meets the other half)
  const halfGap = new Float32Array(N).fill(layout.twin?.sep / 2 || 0);
  if (layout.twin?.turn) {
    const way = [[], []];
    for (let i = 0; i < N; i++) if (turnNear[i] > 1) way[turnNear[i] - 2].push(i);
    for (let w = 0; w < 2; w++) {
      for (const i of way[w]) {
        let best = Infinity;
        for (const j of way[1 - w]) best = Math.min(best, Math.hypot(track.x[i] - track.x[j], track.z[i] - track.z[j]));
        if (best < Infinity) halfGap[i] = Math.min(halfGap[i], best / 2);
      }
    }
  }
  if (layout.twin?.kerbH) for (let i = 0; i < N; i++) if ((track.twin?.[i] || turnNear[i] > 1) && !divided[i]) kerbH[i] = layout.twin.kerbH;
  track.medianKerbH = kerbH;
  for (let i = 0; i < N; i++) elev[i] = track.y[i] > 0.25 ? 1 : 0;
  const sunk = track.sunk || new Uint8Array(N);
  const roofed = track.roofed || new Uint8Array(N);
  const twin = track.twin || new Uint8Array(N);
  // A divided road never continues onto a ramp (or down into an underpass).
  for (let i = 0; i < N; i++) if (elev[i] || sunk[i]) divided[i] = 0;
  markOpenings(track);
  const cut = track.medianCut;

  const rx = (i) => -track.tz[i % N];
  const rz = (i) => track.tx[i % N];
  // (d: across the one standard cross-section; a track with streets of
  // their own widths, layout.sections, maps it onto each sample's: Track.warpD)
  const P = (i, d, h) => {
    const k = i % N;
    const w = track.warpD(k, d);
    return [track.x[k] + rx(k) * w, track.y[k] + h, track.z[k] + rz(k) * w];
  };
  const style = (i) => track.zones[track.zoneIndex[i % N]].style;

  // Horizontal strip between samples i and i+1 from dA to dB (dA < dB), facing up.
  const flat = (key, i, dA, dB, h, uvMode, color, hB = h) => {
    const j = i + 1;
    const a = P(i, dA, h);
    const b = P(i, dB, hB);
    const c = P(j, dB, hB);
    const d = P(j, dA, h);
    let uv;
    if (uvMode === 'road') {
      const v0 = (i * ds) / texLen;
      const v1 = (j * ds) / texLen;
      uv = [0, v0, 1, v0, 1, v1, 0, v1];
    } else if (uvMode === 'curb') {
      const v0 = (i * ds) / curbLen;
      const v1 = (j * ds) / curbLen;
      uv = [0, v0, 1, v0, 1, v1, 0, v1];
    } else if (uvMode === 'street') {
      // the worn street surface, clear of its painted edge lines
      const v0 = (i * ds) / 12;
      const v1 = (j * ds) / 12;
      uv = [0.2, v0, 0.8, v0, 0.8, v1, 0.2, v1];
    } else {
      // world-space planar mapping (pavers 2 m, grass 4 m)
      const sc = uvMode === 'paver' ? 2 : 4;
      uv = [a[0] / sc, a[2] / sc, b[0] / sc, b[2] / sc, c[0] / sc, c[2] / sc, d[0] / sc, d[2] / sc];
    }
    cb.get(a[0], a[2], key).quad(a, b, c, d, uv, color);
  };

  // Vertical wall at lateral d between heights h0..h1; facesRight = normal points to +d.
  const wall = (key, i, d, h0, h1, facesRight, color, uvMode = 'curb') => {
    const j = i + 1;
    let a, b, c, e;
    if (facesRight) {
      a = P(i, d, h0);
      b = P(j, d, h0);
      c = P(j, d, h1);
      e = P(i, d, h1);
    } else {
      a = P(j, d, h0);
      b = P(i, d, h0);
      c = P(i, d, h1);
      e = P(j, d, h1);
    }
    let uv;
    if (uvMode === 'curb') {
      const v0 = (i * ds) / curbLen;
      const v1 = (j * ds) / curbLen;
      uv = facesRight ? [0, v0, 0, v1, 1, v1, 1, v0] : [0, v1, 0, v0, 1, v0, 1, v1];
    } else {
      uv = [0, 0, 1, 0, 1, 1, 0, 1];
    }
    cb.get(a[0], a[2], key).quad(a, b, c, e, uv, color);
  };

  // Sloped quad between (dA,hA) and (dB,hB) — used for parapet inner faces.
  const slope = (key, i, dA, hA, dB, hB, color) => {
    const j = i + 1;
    const a = P(i, dA, hA);
    const b = P(i, dB, hB);
    const c = P(j, dB, hB);
    const d = P(j, dA, hA);
    cb.get(a[0], a[2], key).quad(a, b, c, d, [0, 0, 1, 0, 1, 1, 0, 1], color);
  };

  // Painted kerb band (curb texture) on the parapet's inner face, from
  // (dA, hA) to (dB, hB); u runs up the band, v along the road.
  const band = (i, dA, hA, dB, hB) => {
    const j = i + 1;
    const v0 = (i * ds) / curbLen;
    const v1 = (j * ds) / curbLen;
    const a = P(i, dA, hA);
    const b = P(i, dB, hB);
    const c = P(j, dB, hB);
    const d = P(j, dA, hA);
    const uA = hA < hB ? 0 : 1;
    const uB = 1 - uA;
    cb.get(a[0], a[2], 'curb').quad(a, b, c, d, [uA, v0, uB, v0, uB, v1, uA, v1], white);
  };

  // ---- absolute heights (an underpass: the road sinks, the ground stays put)
  const PA = (i, d, y) => {
    const k = i % N;
    const w = track.warpD(k, d);
    return [track.x[k] + rx(k) * w, y, track.z[k] + rz(k) * w];
  };
  // Wall at lateral d from h0 above the road up to absolute height yTop.
  const wallTo = (key, i, d, h0, yTop, facesRight, color) => {
    const j = i + 1;
    const q = facesRight ? [P(i, d, h0), P(j, d, h0), PA(j, d, yTop), PA(i, d, yTop)] : [P(j, d, h0), P(i, d, h0), PA(i, d, yTop), PA(j, d, yTop)];
    cb.get(q[0][0], q[0][2], key).quad(q[0], q[1], q[2], q[3], [0, 0, 1, 0, 1, 1, 0, 1], color);
  };
  // Wall at lateral d between two absolute heights.
  const wallAbs = (key, i, d, y0, y1, facesRight, color) => {
    const j = i + 1;
    const q = facesRight ? [PA(i, d, y0), PA(j, d, y0), PA(j, d, y1), PA(i, d, y1)] : [PA(j, d, y0), PA(i, d, y0), PA(i, d, y1), PA(j, d, y1)];
    cb.get(q[0][0], q[0][2], key).quad(q[0], q[1], q[2], q[3], [0, 0, 1, 0, 1, 1, 0, 1], color);
  };
  // Strip at an absolute height between dA < dB, facing up (down: the underside).
  const flatAbs = (key, i, dA, dB, y, uvMode, color, down = false) => {
    const j = i + 1;
    const a = PA(i, dA, y);
    const b = PA(i, dB, y);
    const c = PA(j, dB, y);
    const d = PA(j, dA, y);
    let uv = [0, 0, 1, 0, 1, 1, 0, 1];
    if (uvMode === 'paver') uv = [a[0] / 2, a[2] / 2, b[0] / 2, b[2] / 2, c[0] / 2, c[2] / 2, d[0] / 2, d[2] / 2];
    else if (uvMode === 'street') {
      const v0 = (i * ds) / 12;
      const v1 = (j * ds) / 12;
      uv = [0.2, v0, 0.8, v0, 0.8, v1, 0.2, v1];
    }
    if (down) cb.get(a[0], a[2], key).quad(b, a, d, c, [uv[2], uv[3], uv[0], uv[1], uv[6], uv[7], uv[4], uv[5]], color);
    else cb.get(a[0], a[2], key).quad(a, b, c, d, uv, color);
  };
  // End face across the road at sample i, d0..d1, between absolute heights.
  const capAbs = (key, i, d0, d1, y0, y1, facingForward, color) => {
    const a = PA(i, d0, y0);
    const b = PA(i, d1, y0);
    const c = PA(i, d1, y1);
    const d = PA(i, d0, y1);
    const q = facingForward ? [b, a, d, c] : [a, b, c, d];
    cb.get(a[0], a[2], key).quad(q[0], q[1], q[2], q[3], [0, 0, 1, 0, 1, 1, 0, 1], color);
  };

  // Cross-section cap (end face) at sample i between d0..d1, heights h0..h1.
  const cap = (key, i, d0, d1, h0, h1, facingForward, color) => {
    const a = P(i, d0, h0);
    const b = P(i, d1, h0);
    const c = P(i, d1, h1);
    const d = P(i, d0, h1);
    const q = facingForward ? [b, a, d, c] : [a, b, c, d];
    cb.get(a[0], a[2], key).quad(q[0], q[1], q[2], q[3], [0, 0, 1, 0, 1, 1, 0, 1], color);
  };

  const white = new THREE.Color(1, 1, 1);
  // side streets opening onto the road (see world/junctions.js)
  const mouth = track.mouth || new Uint8Array(N);
  const reach = track.mouthReach || new Float32Array(N);
  const T0 = HW + 0.25; // an underpass's retaining walls: inner face
  const T1 = HW + 0.65; // and outer face
  const PARA = 1.0; // their parapet, above the ground
  const SOFFIT = -0.95; // the underside of an underpass's roof
  for (let i = 0; i < N; i++) {
    const next = (i + 1) % N;
    const st = style(i);
    const isElev = elev[i] || elev[next];
    const isSunk = sunk[i] || sunk[next];

    // ---- carriageway
    // (a zone's own surface: an old bazaar's worn asphalt, a street's worn
    // and patched with no lane lines left on it, Indiranagar's, or smooth
    // black asphalt with no lines worn into it, Bandung's)
    const surf = st === 'bazaar' || st === 'worn' || st === 'clean' ? 'roadOld' : 'road';
    flat(surf, i, -HW, HW, 0, 'road', white);

    if (isSunk) {
      // ---- an underpass: retaining walls up to the ground (and a parapet),
      // footpaths up at ground level beside the cutting; under the roof,
      // the walls meet its underside and lights run along the ceiling
      const under = track.underpasses.find((u) => track.inRange(i * ds, u.s0 - 2, u.s1 + 2));
      const roof = roofed[i] && roofed[next];
      for (const side of [-1, 1]) {
        const L = side < 0;
        wall('curb', i, side * HW, 0, CURB_H, L, white);
        flat('curb', i, L ? -T0 : HW, L ? -HW : T0, CURB_H, 'curb', white);
        wallTo('plain', i, side * T0, CURB_H, roof ? SOFFIT : PARA, L, COL.wall);
        if (roof) continue;
        flatAbs('plain', i, L ? -T1 : T0, L ? -T0 : T1, PARA, 'unit', COL.parapet);
        wallAbs('plain', i, side * T1, CURB_H, PARA, !L, COL.parapetBand);
        flatAbs('paver', i, L ? -CROSS.walkEnd : T1, L ? -T1 : CROSS.walkEnd, CURB_H, 'paver', white);
        wallAbs('plain', i, side * CROSS.walkEnd, -0.12, CURB_H, !L, COL.walkEdge);
      }
      if (roof) {
        // the deck over the top: the crossing road (or the railway) runs on it
        const rail = under?.rail;
        flatAbs(rail ? 'plain' : 'roadOld', i, -T1, T1, 0, rail ? 'unit' : 'street', rail ? COL.deck : white);
        flatAbs('plain', i, -T0, T0, SOFFIT, 'unit', COL.deck, true);
        if (i % 6 === 0) {
          // tunnel lights in two rows along the ceiling
          for (const side of [-1, 1]) {
            const [lx, , lz] = PA(i, side * (HW - 1.4), 0);
            cb.get(lx, lz, 'emissive').box(lx, SOFFIT - 0.05, lz, 0.3, 0.08, 2.4, track.heading[i], COL.tunnelLight);
          }
        }
      }
      // the portals: the roof's end faces, from its underside up to the parapets
      if (roofed[i] !== roofed[next]) {
        const k = roofed[next] ? next : i;
        const col = under?.rail ? COL.girder : COL.portal;
        for (const f of [true, false]) capAbs('plain', k, -T1, T1, SOFFIT, PARA, f, col);
      }
      // where the cutting begins and ends: the ends of its walls
      if (sunk[i] !== sunk[next]) {
        const k = sunk[next] ? i : next; // (the walls run this whole stretch)
        for (const f of [true, false]) {
          capAbs('plain', k, -T1, -T0, track.y[k] + CURB_H, PARA, f, COL.parapet);
          capAbs('plain', k, T0, T1, track.y[k] + CURB_H, PARA, f, COL.parapet);
        }
      }
    } else if (!isElev) {
      // a street opening on a side: the asphalt runs on into it (no kerb, no footpath)
      const out = Math.max(reach[i], reach[next]) + 0.5;
      const mL = mouth[i] & mouth[next] & 1;
      const mR = mouth[i] & mouth[next] & 2 && !(divided[i] && divided[next]) && !(twin[i] && twin[next]);
      for (const [bit, side] of [[1, -1], [2, 1]]) {
        if (!(mouth[i] & bit) === !(mouth[next] & bit) || (side > 0 && (divided[i] || twin[i]))) continue;
        const k = mouth[next] & bit ? next : i; // the footpath stops / starts again here
        for (const f of [true, false]) {
          if (side < 0) cap('plain', k, -CROSS.walkEnd, -HW, -0.1, CURB_H, f, COL.walkEdge);
          else cap('plain', k, HW, CROSS.walkEnd, -0.1, CURB_H, f, COL.walkEdge);
        }
      }
      // (a lap that doubles back on itself, Marine Drive: round its hairpins the
      // inside footpath stops short of the bend's centre, or it would lie across
      // the road coming out of the turn)
      const inner = (side) => {
        if (!layout.twin) return CROSS.walkEnd;
        const k = Math.max(Math.abs(track.curv[i]), Math.abs(track.curv[next]));
        const turnsThatWay = side < 0 ? track.curv[i] > 0 : track.curv[i] < 0;
        return turnsThatWay && k > 0 ? Math.min(CROSS.walkEnd, 1 / k - 0.3) : CROSS.walkEnd;
      };
      const walkL = inner(-1);
      const walkR = inner(1);
      // round a U-turn through a median's gap (layout.twin.turn), its outside
      // is the junction: no kerb nor footpath of the lap's own there (the
      // city lays the junction's asphalt and its straight outer kerbs:
      // world/mumbai.js driveBeyond)
      const openTurn = turnNear[i] === 1 && turnNear[next] === 1;
      // (a side street's asphalt runs 6 cm on over the road's edge: just meeting it, 4 mm higher, it
      // left a slit that showed as a row of bright dots across every mouth)
      if (mL) flat('roadOld', i, -out, -HW + 0.06, 0.004, 'street', white);
      else if (openTurn) {
        // (nothing)
      } else {
        // ---- left kerb + footpath
        wall('curb', i, -HW, 0, CURB_H, true, white);
        flat('curb', i, -HW - CURB, -HW, CURB_H, 'curb', white);
        if (walkL > HW + CURB + 0.2) {
          flat('paver', i, -walkL, -HW - CURB, CURB_H, 'paver', white);
          wall('plain', i, -walkL, -0.12, CURB_H, false, COL.walkEdge, 'unit');
        }
      }

      // ---- right side
      // (an opening in the median: asphalt right across, its nose at either end)
      const open = !mR && divided[i] && divided[next] && cut[i] && cut[next];
      // the lap's own other leg beside us (Track.twin): the one median between
      // them, built by one of the two (the other only has its kerb)
      const twinHere = !mR && twin[i] && twin[next];
      if (mR) flat('roadOld', i, HW - 0.06, out, 0.004, 'street', white);
      else if (open) {
        flat('roadOld', i, HW, CROSS.oppStart, 0.004, 'street', white);
        flat(surf, i, CROSS.oppStart, CROSS.oppEnd, 0, 'road', white);
        wall('curb', i, CROSS.oppEnd, 0, CURB_H, false, white);
        flat('curb', i, CROSS.oppEnd, CROSS.oppEnd + CURB, CURB_H, 'curb', white);
        flat('paver', i, CROSS.oppEnd + CURB, CROSS.farWalkEnd, CURB_H, 'paver', white);
        wall('plain', i, CROSS.farWalkEnd, -0.12, CURB_H, true, COL.walkEdge, 'unit');
      } else {
        // (beside a median: the median's own kerb height)
        const kh = (twin[i] && twin[next]) || (divided[i] && divided[next]) || turnNear[i] || turnNear[next] ? Math.max(kerbH[i], kerbH[next]) : CURB_H;
        wall('curb', i, HW, 0, kh, false, white);
        flat('curb', i, HW, HW + CURB, kh, 'curb', white);
      }
      const mh = Math.max(kerbH[i], kerbH[next]); // (the median's top, its kerbs' height)
      if (mR || open) {
        // (opened above)
      } else if ((turnNear[i] || turnNear[next]) && !twinHere) {
        // the median up to a U-turn, its rounded nose in the turn (each leg
        // lays its half, out to the line between them)
        if (turnNear[i] > 1 || turnNear[next] > 1 || !turnNear[i] || !turnNear[next]) {
          const far = Math.min(turnNear[i] ? halfGap[i] : Infinity, turnNear[next] ? halfGap[next] : Infinity, layout.twin.sep / 2);
          // (the way out's half a hair higher: where the two halves meet they never flicker)
          if (far > HW + CURB) flat('grass', i, HW + CURB, far, mh + (turnNear[i] === 3 ? 0.026 : 0.02), 'grass', white);
        }
        else if (turnNear[i] === 1 && walkR > HW + CURB) flat('grass', i, HW + CURB, Math.min(walkR + 0.3, layout.twin.sep / 2), mh + 0.023, 'grass', white);
      } else if (twinHere) {
        if (twin[i] === 1 && twin[next] === 1) {
          // (never past where the other leg's kerb should be: near the legs'
          // ends the nearest of it can be round the turn, further off)
          const far = Math.min(track.twinD[i], track.twinD[next], layout.twin.sep + 0.1) - HW - CURB;
          flat('grass', i, HW + CURB, far, mh + 0.02, 'grass', white);
        }
      } else if (divided[i] && divided[next]) {
        const m0 = HW + CURB;
        const m1 = m0 + MEDIAN;
        // (a walled median: the planter's earth a little under its rim)
        flat('grass', i, m0, m1, walledM[i] ? mh - 0.06 : mh === CURB_H ? CURB_H + 0.04 : mh + 0.02, 'grass', white);
        flat('curb', i, m1, m1 + CURB, mh, 'curb', white);
        wall('curb', i, m1 + CURB, 0, mh, true, white);
        flat(surf, i, CROSS.oppStart, CROSS.oppEnd, 0, 'road', white);
        wall('curb', i, CROSS.oppEnd, 0, CURB_H, false, white);
        flat('curb', i, CROSS.oppEnd, CROSS.oppEnd + CURB, CURB_H, 'curb', white);
        flat('paver', i, CROSS.oppEnd + CURB, CROSS.farWalkEnd, CURB_H, 'paver', white);
        wall('plain', i, CROSS.farWalkEnd, -0.12, CURB_H, true, COL.walkEdge, 'unit');
      } else if (walkR > HW + CURB + 0.2) {
        flat('paver', i, HW + CURB, walkR, CURB_H, 'paver', white);
        wall('plain', i, walkR, -0.12, CURB_H, true, COL.walkEdge, 'unit');
      }
      // the median's noses, where an opening starts and ends
      {
        const after = (next + 1) % N;
        const openNext = divided[next] && divided[after] && cut[next] && cut[after];
        if (!!open !== !!openNext && divided[i] && divided[after]) {
          for (const f of [true, false]) cap('plain', next, HW, CROSS.oppStart, 0, CURB_H + 0.04, f, COL.medianEdge);
        }
      }
      // the shared median's noses, where the two legs part (a U-turn's ends;
      // not where its median runs on up to the turn)
      if (!twin[i] !== !twin[next] && !turnNear[i] && !turnNear[next]) {
        const k = twin[next] ? next : i;
        if (twin[k] === 1) {
          const far = track.twinD[k] - HW - CURB;
          for (const f of [true, false]) cap('plain', k, HW, far, 0, Math.max(CURB_H + 0.04, kerbH[k] + 0.02), f, COL.medianEdge);
        }
      }
      // caps where the divided section starts / ends (both facings; cheap)
      if (divided[i] !== divided[next]) {
        const k = divided[next] ? next : i;
        for (const f of [true, false]) {
          // (the median's own end, kerb to kerb: no wider than it, or a tall
          // one, Veer Nariman Road's wall, juts out into the far carriageway;
          // a walled median's end painted white like its stripes)
          cap('plain', k, HW, CROSS.oppStart, -0.1, Math.max(CURB_H + 0.04, kerbH[k] + 0.02), f, walledM[k] ? C('#e4e2dc') : COL.medianEdge);
          cap('plain', k, CROSS.oppEnd, CROSS.farWalkEnd, -0.1, CURB_H, f, COL.walkEdge);
        }
      }
    } else {
      // ---- flyover deck / ramp
      const y = Math.max(track.y[i], track.y[next]);
      const solid = y < RAMP_SOLID_BELOW;
      const bottom = solid ? -track.y[i] - 0.3 : -DECK;
      for (const side of [-1, 1]) {
        const dIn = side * HW;
        const dTop0 = side * (HW + PARAPET_IN);
        const dTop1 = side * CROSS.parapetOuter;
        // the inner face: a painted kerb band at the foot, concrete above
        const dMid = side * (HW + (PARAPET_IN * CURB_H) / PARAPET_H);
        if (side < 0) {
          band(i, dMid, CURB_H, dIn, 0);
          slope('plain', i, dTop0, PARAPET_H, dMid, CURB_H, PARA_BAND);
          flat('plain', i, dTop1, dTop0, PARAPET_H, 'unit', PARA_TOP);
          wall('plain', i, dTop1, bottom, PARAPET_H, false, para ? PARA_BAND : COL.wall, 'unit');
        } else {
          band(i, dIn, 0, dMid, CURB_H);
          slope('plain', i, dMid, CURB_H, dTop0, PARAPET_H, PARA_BAND);
          flat('plain', i, dTop0, dTop1, PARAPET_H, 'unit', PARA_TOP);
          wall('plain', i, dTop1, bottom, PARAPET_H, true, para ? PARA_BAND : COL.wall, 'unit');
        }
      }
      if (!solid) {
        // soffit (underside of the deck), facing down: reverse winding of a flat strip
        const j = i + 1;
        const a = P(i, CROSS.parapetOuter, -DECK);
        const b = P(i, -CROSS.parapetOuter, -DECK);
        const c = P(j, -CROSS.parapetOuter, -DECK);
        const d = P(j, CROSS.parapetOuter, -DECK);
        cb.get(a[0], a[2], 'plain').quad(a, b, c, d, [0, 0, 1, 0, 1, 1, 0, 1], COL.deck);
      }
      // abutment face where the solid ramp turns into a bridge
      const yN = track.y[next];
      const yI = track.y[i];
      if ((yI < RAMP_SOLID_BELOW) !== (yN < RAMP_SOLID_BELOW) && elev[i] && elev[next]) {
        const k = yI < RAMP_SOLID_BELOW ? next : i;
        const hk = track.y[k % N];
        cap('plain', k, -CROSS.parapetOuter, CROSS.parapetOuter, -hk - 0.1, -DECK, yI < RAMP_SOLID_BELOW, COL.wall);
      }
      // footpath + parapet end caps at the foot of the ramp
      if (elev[i] !== elev[next]) {
        const k = elev[next] ? i : next; // footpaths stop at i / restart at next
        for (const f of [true, false]) {
          cap('plain', k, -CROSS.walkEnd, -HW, -0.1, CURB_H, f, COL.walkEdge);
          cap('plain', k, HW, CROSS.walkEnd, -0.1, CURB_H, f, COL.walkEdge);
          // (the parapets run the whole of this stretch: they end where the footpath starts)
          cap('plain', k, -CROSS.parapetOuter, -HW, -0.1, PARAPET_H, f, COL.parapet);
          cap('plain', k, HW, CROSS.parapetOuter, -0.1, PARAPET_H, f, COL.parapet);
        }
      }
    }
  }

  // ---- road studs (cat's eyes) between the lane dashes, amber along the
  // median edge: dull by day, they shine back at the headlights by night
  // (none where the layout's road has none: env.studs false)
  if (layout.env?.studs !== false) {
    const lanes = laneCount(HW * 2, layout.lanes);
    const laneW = (HW * 2) / lanes;
    const half = texLen / 2; // (the dashes repeat every half texture)
    const studW = C('#f4f1e6');
    const studA = C('#ffb02e');
    for (let s = half * 0.72; s < L - 2; s += half) {
      const i = Math.floor(s / ds);
      if (sunk[i] && roofed[i]) continue; // (the tunnel lights do it there)
      if (turnNear[i] === 1) continue; // (none across a junction)
      const f = track.frameAt(s, {});
      const y = f.y + 0.02;
      const put = (d0, col) => {
        const d = track.warpD(i, d0);
        const x = f.x + f.rx * d;
        const z = f.z + f.rz * d;
        cb.get(x, z, 'stud').box(x, y, z, 0.16, 0.04, 0.1, f.heading, col, { faces: '+y+z-z' });
      };
      for (let l = 1; l < lanes; l++) put(-HW + l * laneW, studW);
      put(HW - 0.45, studA);
    }
  }

  // ---- start / finish checker strip
  {
    const b = cb.get(track.x[0], track.z[0], 'checker');
    const h = 0.015;
    for (let i = 0; i < 3; i++) {
      const a = P(i, -HW, h);
      const bb = P(i, HW, h);
      const c = P(i + 1, HW, h);
      const d = P(i + 1, -HW, h);
      const v0 = i / 3;
      const v1 = (i + 1) / 3;
      b.quad(a, bb, c, d, [0, v0, 1, v0, 1, v1, 0, v1], white);
    }
  }

  cb.build(group, {
    road: mats.road,
    roadOld: mats.roadOld,
    curb: mats.curb,
    paver: mats.paver,
    grass: mats.grass,
    plain: mats.plain,
    checker: mats.checker,
    emissive: mats.emissiveVC,
    stud: mats.stud,
  });
  group.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true;
  });
  // the flyover structure throws big shadows onto the street below
  group.children.forEach((m) => {
    if (m.name === 'plain' || m.name === 'metal') m.castShadow = true;
  });

  // ---- occupancy: everything road-ish is off limits for buildings
  if (occ) {
    for (let i = 0; i < N; i++) {
      const s = i * ds;
      const band = CROSS.walkEnd + 1;
      if (elev[i]) occ.markTrackBand(track, s, s + ds, -(HW + 3), HW + 3, 2);
      else if (divided[i]) occ.markTrackBand(track, s, s + ds, -band, CROSS.farWalkEnd + 1.5, 1);
      else if (twin[i]) occ.markTrackBand(track, s, s + ds, -band, track.twinD[i], 1);
      else occ.markTrackBand(track, s, s + ds, -band, band, 1);
      // a street's mouth: kept clear of lamps, trees and everything else
      if (mouth[i] & 1) occ.markTrackBand(track, s, s + ds, -(reach[i] - 1.5), -(HW + 0.3), 3);
      if (mouth[i] & 2) occ.markTrackBand(track, s, s + ds, HW + 0.3, reach[i] - 1.5, 3);
    }
  }
  return group;
}
