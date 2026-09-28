import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { ROAD_TEX_LENGTH } from '../world/textures.js';

const HW = 7; // carriageway half-width
const CURB = 0.35;
const CURB_H = 0.22;
const WALK = 4.15; // sidewalk width
const MEDIAN = 3.0;
const OPP = 14; // opposite carriageway width
const PARAPET_IN = 0.25;
const PARAPET_TOP = 0.3;
const PARAPET_H = 1.05;
const DECK = 1.4;
export const RAMP_SOLID_BELOW = 4.5; // below this height the flyover is an earth-filled ramp

export const CROSS = {
  HW,
  CURB,
  CURB_H,
  WALK,
  MEDIAN,
  OPP,
  medianCentre: HW + CURB + MEDIAN / 2, // 8.85
  oppStart: HW + CURB + MEDIAN + CURB, // 10.7
  oppEnd: HW + CURB + MEDIAN + CURB + OPP, // 24.7
  farWalkEnd: HW + CURB + MEDIAN + CURB + OPP + CURB + WALK, // 29.2
  walkEnd: HW + CURB + WALK, // 11.5
  parapetOuter: HW + PARAPET_IN + PARAPET_TOP, // 7.55
};

const C = (hex) => new THREE.Color(hex);
const COL = {
  parapet: C('#e8e2d9'),
  parapetBand: C('#d2cac0'),
  deck: C('#aaa39e'),
  wall: C('#dad2c8'),
  walkEdge: C('#a7968a'),
  medianEdge: C('#8c7a66'),
};

/**
 * Builds every road surface: carriageway, kerbs, footpaths, medians, the
 * opposite carriageway on divided straights, and the flyover deck with its
 * parapets and ramp walls. Also tags the track with per-sample flags that
 * the decoration passes use.
 */
export function buildRoad(track, mats, occ) {
  const group = new THREE.Group();
  group.name = 'road';
  const cb = new ChunkedBuilder(160);
  const { N, ds, layout } = track;
  const L = track.length;
  const texLen = L / Math.round(L / ROAD_TEX_LENGTH);
  const curbLen = L / Math.round(L / 2);

  // ---- per-sample flags ---------------------------------------------------
  const divided = (track.divided = new Uint8Array(N));
  const elev = (track.elevated = new Uint8Array(N));
  for (const r of layout.dividedRoads) {
    const s0 = track.cpS[r.from[0]] + r.from[1];
    const s1 = track.cpS[r.to[0]] + r.to[1];
    for (let i = 0; i < N; i++) if (track.inRange(i * ds, s0, s1)) divided[i] = 1;
  }
  for (let i = 0; i < N; i++) elev[i] = track.y[i] > 0.25 ? 1 : 0;
  // A divided road never continues onto a ramp.
  for (let i = 0; i < N; i++) if (elev[i]) divided[i] = 0;

  const rx = (i) => -track.tz[i % N];
  const rz = (i) => track.tx[i % N];
  const P = (i, d, h) => {
    const k = i % N;
    return [track.x[k] + rx(k) * d, track.y[k] + h, track.z[k] + rz(k) * d];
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
  for (let i = 0; i < N; i++) {
    const next = (i + 1) % N;
    const st = style(i);
    const isElev = elev[i] || elev[next];

    // ---- carriageway
    flat(st === 'bazaar' ? 'roadOld' : 'road', i, -HW, HW, 0, 'road', white);

    if (!isElev) {
      // ---- left kerb + footpath
      wall('curb', i, -HW, 0, CURB_H, true, white);
      flat('curb', i, -HW - CURB, -HW, CURB_H, 'curb', white);
      flat('paver', i, -HW - CURB - WALK, -HW - CURB, CURB_H, 'paver', white);
      wall('plain', i, -HW - CURB - WALK, -0.12, CURB_H, false, COL.walkEdge, 'unit');

      // ---- right side
      wall('curb', i, HW, 0, CURB_H, false, white);
      flat('curb', i, HW, HW + CURB, CURB_H, 'curb', white);
      if (divided[i] && divided[next]) {
        const m0 = HW + CURB;
        const m1 = m0 + MEDIAN;
        flat('grass', i, m0, m1, CURB_H + 0.04, 'grass', white);
        flat('curb', i, m1, m1 + CURB, CURB_H, 'curb', white);
        wall('curb', i, m1 + CURB, 0, CURB_H, true, white);
        flat('road', i, CROSS.oppStart, CROSS.oppEnd, 0, 'road', white);
        wall('curb', i, CROSS.oppEnd, 0, CURB_H, false, white);
        flat('curb', i, CROSS.oppEnd, CROSS.oppEnd + CURB, CURB_H, 'curb', white);
        flat('paver', i, CROSS.oppEnd + CURB, CROSS.farWalkEnd, CURB_H, 'paver', white);
        wall('plain', i, CROSS.farWalkEnd, -0.12, CURB_H, true, COL.walkEdge, 'unit');
      } else {
        flat('paver', i, HW + CURB, CROSS.walkEnd, CURB_H, 'paver', white);
        wall('plain', i, CROSS.walkEnd, -0.12, CURB_H, true, COL.walkEdge, 'unit');
      }
      // caps where the divided section starts / ends (both facings; cheap)
      if (divided[i] !== divided[next]) {
        const k = divided[next] ? next : i;
        for (const f of [true, false]) {
          cap('plain', k, HW + CURB, CROSS.walkEnd, -0.1, CURB_H + 0.04, f, COL.medianEdge);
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
          slope('plain', i, dTop0, PARAPET_H, dMid, CURB_H, COL.parapetBand);
          flat('plain', i, dTop1, dTop0, PARAPET_H, 'unit', COL.parapet);
          wall('plain', i, dTop1, bottom, PARAPET_H, false, COL.wall, 'unit');
        } else {
          band(i, dIn, 0, dMid, CURB_H);
          slope('plain', i, dMid, CURB_H, dTop0, PARAPET_H, COL.parapetBand);
          flat('plain', i, dTop0, dTop1, PARAPET_H, 'unit', COL.parapet);
          wall('plain', i, dTop1, bottom, PARAPET_H, true, COL.wall, 'unit');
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
          cap('plain', i, -CROSS.parapetOuter, -HW, -0.1, PARAPET_H, f, COL.parapet);
          cap('plain', i, HW, CROSS.parapetOuter, -0.1, PARAPET_H, f, COL.parapet);
        }
      }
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
  });
  group.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true;
  });
  // the flyover structure throws big shadows onto the street below
  group.children.forEach((m) => {
    if (m.name === 'plain') m.castShadow = true;
  });

  // ---- occupancy: everything road-ish is off limits for buildings
  if (occ) {
    for (let i = 0; i < N; i++) {
      const s = i * ds;
      if (elev[i]) occ.markTrackBand(track, s, s + ds, -10, 10, 2);
      else if (divided[i]) occ.markTrackBand(track, s, s + ds, -12.5, CROSS.farWalkEnd + 1.5, 1);
      else occ.markTrackBand(track, s, s + ds, -12.5, 12.5, 1);
    }
  }
  return group;
}
