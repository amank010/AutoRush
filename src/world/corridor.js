/**
 * Where an auto can drive. The road's edge is a wall (no driving off onto
 * the footpath). A road with another carriageway beside it is the exception:
 * a divided road, across its planted median to the far carriageway and back,
 * as far as that carriageway's kerb; or NH-48's service road, across the green
 * verge onto the expressway, as far as its central crash barrier. Per track
 * sample:
 *
 *   track.wallL[i], track.wallR[i]  how far out from the centreline an
 *                                   auto's side can go, left and right
 *
 * and surfaceAt() gives the height of the ground across the road. Both
 * are plain arithmetic on the track's own numbers, so a tumbling wreck
 * that every browser in an online race simulates (CrashBody) lands the
 * same everywhere.
 */

// the road's cross-section (roadMesh.js): kerb, footpath, median
const CURB = 0.35;
const CURB_H = 0.22;
const WALK = 4.15;
const MEDIAN = 3.0;
const MEDIAN_H = CURB_H + 0.04;
const GROUND = -0.1; // the open ground beyond the footpath
export const ROADSIDE = 0.2; // how far past the road's edge an auto's side can go (up against the kerb)
const FUNNEL_OUT = 80; // m: the barriers easing an auto back over as the far carriageway ends
const FUNNEL_IN = 40; // (and where it begins)
const MEDIAN_CLEAR = 42; // m: the end of a median kept clear for that
const OPENING = 30; // m: a gap in a median, asphalt right across it, as real roads have for a U-turn
const OPENING_EVERY = 150; // m: one this often along it
const OPENING_IN = FUNNEL_IN + 20; // m from where the far side opens up (past its barriers)
const OPENING_OUT = FUNNEL_OUT + 30; // m short of where it ends (and time to use it)
const OPENING_CLEAR = 8; // m kept clear of trees and lamps either side of one
/** The median and its two kerbs, across (m). */
export const MEDIAN_SPAN = CURB + MEDIAN + CURB;
const TWO_WAY_MIN = 60; // m: shorter than this, a median is only a traffic island: no crossing it
const OVERHEAD = 3; // m: people this far above the road are on a bridge over it (an auto's roof is at 1.8 m)
const EX_BARRIER = 0.32; // the expressway's crash barrier: half its width at the foot
const EX_GREEN = 0.26; // (the verge and median grass stand this high, as highway.js lays them)

// (a track whose streets have their own widths, layout.sections: the
// carriageway's half-width, the median's and the footpath's at sample i;
// any other track has its one cross-section at every sample)
const hwOf = (track, i) => (track.hws ? track.hws[i] : track.halfWidth);
const medOf = (track, i) => (track.meds ? track.meds[i] : MEDIAN);
const walkOf = (track, i) => (track.walks ? track.walks[i] : WALK);

/** What the ground is (surfaceAt sets SURF.kind). */
export const SURF = { kind: 'road' };

/**
 * A mountain road's edges (track.edgeL / edgeR by sample, world/manali.js):
 * what's beside the asphalt on that side. A snow bank an auto can run up
 * onto, slowing and slewing in the soft snow, but not over (it's the ploughed
 * snow against the hill); a crash barrier along a drop; a tunnel's walkway; a
 * bridge's truss.
 */
export const EDGE = { BANK: 0, RAIL: 1, WALKWAY: 2, BRIDGE: 3, OPEN: 4 };
// (how far out from the asphalt's edge an auto's side can get on each)
// (EDGE.OPEN: level paving beyond the asphalt, as far as track.openL / openR say, by sample)
const EDGE_REACH = [1.35, 0.22, 0.2, 0.18, 0];
const BANK_SHOULDER = 0.35; // m of packed snow at the asphalt's edge before the bank rises
const BANK_RISE = 1.9; // m the bank takes to rise to its crest
const BANK_H = 0.95;
const WALKWAY_H = 0.25;

/** The ground beside a mountain road (relative to the road's height), sets SURF.kind. */
function mountainSurface(track, i, d, a, HW) {
  const kind = (d < 0 ? track.edgeL : track.edgeR)[i];
  const e = a - HW;
  // (an open side: the road's own level, a plaza's or a yard's paving, out to the wall)
  if (kind === EDGE.OPEN) return 0;
  if (kind === EDGE.WALKWAY) {
    SURF.kind = 'kerb';
    return e < 0.08 ? (WALKWAY_H * e) / 0.08 : WALKWAY_H;
  }
  if (kind !== EDGE.BANK) {
    SURF.kind = 'kerb';
    return 0;
  }
  SURF.kind = 'snow';
  if (e < BANK_SHOULDER) return (0.06 * e) / BANK_SHOULDER;
  const t = Math.min(1, (e - BANK_SHOULDER) / BANK_RISE);
  return 0.06 + (BANK_H - 0.06) * t * t * (3 - 2 * t);
}

/**
 * The stretch of road from sample i to the next is a flyover's deck or
 * ramp, or down in an underpass: walled in (as roadMesh draws it, from
 * either end being up or down).
 */
function walled(track, i) {
  const e = track.elevated;
  if (!e) return false;
  const j = i + 1 === track.N ? 0 : i + 1;
  const u = track.sunk;
  return !!(e[i] || e[j] || u?.[i] || u?.[j]);
}

/** A median runs from sample i to the next (as roadMesh draws it). */
function dividedHere(track, i) {
  const v = track.divided;
  return !!v && !!v[i] && !!v[i + 1 === track.N ? 0 : i + 1];
}

/** …and an auto can get over it to the other carriageway (not a closed one: Marine Drive's fence, a divider). */
function median(track, i) {
  return dividedHere(track, i) && !track.closedMedian?.[i];
}

/** An opening in the median runs from sample i to the next (as roadMesh draws it). */
function opening(track, i) {
  const v = track.medianCut;
  return !!v && !!v[i] && !!v[i + 1 === track.N ? 0 : i + 1];
}

/** The expressway beside sample i's road, on the driver's right (not while walled in). */
export function besideExpressway(track, i) {
  return !!track.exD && track.exD[i] > 0 && !walled(track, i);
}

/**
 * Height of the ground at lateral offset d from sample i's centreline,
 * above the road's own height there (track.y[i]). Sets SURF.kind to
 * 'road' | 'kerb' | 'walk' | 'grass' | 'off'.
 */
export function surfaceAt(track, i, d) {
  const HW = hwOf(track, i);
  const MED = medOf(track, i);
  const a = d < 0 ? -d : d;
  SURF.kind = 'road';
  // (a mountain road's outer metre: packed snow and slush the plough left; not in a tunnel)
  if (a <= HW) {
    if (track.edgeL && a > HW - 0.9 && !track.roofed?.[i] && (d < 0 ? track.edgeL : track.edgeR)[i] !== EDGE.OPEN) SURF.kind = 'slush';
    return 0;
  }
  // (a mountain road: snow banks, barriers, a tunnel's walkways: its own edges)
  if (track.edgeL) return mountainSurface(track, i, d, a, HW);
  // walled in (a flyover's deck, an underpass): nothing out there to stand on
  if (walled(track, i)) return 0;
  // a side street's mouth: the asphalt runs on into it
  if (track.mouth && track.mouth[i] & (d < 0 ? 1 : 2)) return 0;
  // an opening in the median: and across it, to the other carriageway
  if (d > 0 && a < HW + CURB + MED + CURB && opening(track, i)) return 0;
  if (a < HW + CURB) {
    SURF.kind = 'kerb';
    return (CURB_H * (a - HW)) / CURB; // (the kerb's rounded edge, as a ramp)
  }
  if (d > 0 && besideExpressway(track, i)) {
    // measured from the expressway's centre line, as highway.js builds it
    const H = track.layout.highway;
    const e = track.exD[i] - a;
    const m2 = H.median / 2;
    const laneIn = m2 + CURB;
    const laneOut = laneIn + H.carriageway;
    if (e < m2) {
      SURF.kind = 'grass';
      return EX_GREEN;
    }
    if (e < laneIn) {
      SURF.kind = 'kerb';
      return (CURB_H * (laneIn - e)) / CURB;
    }
    if (e <= laneOut) return 0; // the expressway's own lanes
    if (e < laneOut + CURB) {
      SURF.kind = 'kerb';
      return (CURB_H * (e - laneOut)) / CURB;
    }
    if (e < laneOut + CURB + H.verge) {
      SURF.kind = 'grass';
      return EX_GREEN;
    }
    SURF.kind = 'walk';
    return CURB_H;
  }
  if (d > 0 && track.twin?.[i]) {
    // the lap's other leg beside it (Track.twin): over the shared median onto
    // the other carriageway, and its footpath past that
    const D = track.twinD[i];
    if (a < D - HW - CURB) {
      SURF.kind = 'grass';
      return MEDIAN_H;
    }
    if (a < D - HW) {
      SURF.kind = 'kerb';
      return (CURB_H * (D - HW - a)) / CURB;
    }
    if (a <= D + HW) return 0;
    if (a < D + HW + CURB) {
      SURF.kind = 'kerb';
      return (CURB_H * (a - D - HW)) / CURB;
    }
    SURF.kind = 'walk';
    return CURB_H;
  }
  if (d > 0 && dividedHere(track, i)) {
    const far = HW + CURB + MED;
    if (a < far) {
      SURF.kind = 'grass';
      return MEDIAN_H;
    }
    if (a < far + CURB) {
      SURF.kind = 'kerb';
      return (CURB_H * (far + CURB - a)) / CURB; // (down off it)
    }
    const end = far + CURB + 2 * HW;
    if (a <= end) return 0; // the other carriageway
    if (a < end + CURB) {
      SURF.kind = 'kerb';
      return (CURB_H * (a - end)) / CURB;
    }
    SURF.kind = 'walk';
    return CURB_H;
  }
  if (a <= HW + CURB + walkOf(track, i)) {
    SURF.kind = 'walk';
    return CURB_H;
  }
  SURF.kind = 'off';
  return GROUND;
}

/**
 * How driving differs off the asphalt: top speed and grip are scaled, and
 * `drag` (m/s²) holds the auto back like a soft surface does.
 */
export const GROUNDS = {
  road: { speed: 1, grip: 1, drag: 0 },
  kerb: { speed: 1, grip: 1, drag: 0 },
  walk: { speed: 0.93, grip: 0.95, drag: 0.6 }, // paving stones
  grass: { speed: 0.8, grip: 0.82, drag: 2.6 }, // the planted median
  off: { speed: 0.8, grip: 0.82, drag: 2.6 },
  // a mountain road's snow bank: soft, it drags and it slides (EDGE.BANK)
  snow: { speed: 0.7, grip: 0.62, drag: 3.4 },
  // its outer metre of asphalt under packed snow and slush
  slush: { speed: 0.95, grip: 0.84, drag: 0.7 },
};

/** The widest the corridor can be at sample i on side (-1 left, +1 right), before anything narrows it. */
export function openWall(track, i, side) {
  const HW = hwOf(track, i);
  // (a mountain road: a little way up onto a snow bank, not over it; up to a barrier, a walkway's kerb)
  if (track.edgeL) {
    const kind = (side < 0 ? track.edgeL : track.edgeR)[i];
    return HW + (kind === EDGE.OPEN ? (side < 0 ? track.openL : track.openR)?.[i] || 0 : EDGE_REACH[kind]);
  }
  if (walled(track, i)) return HW;
  if (side > 0 && median(track, i)) return HW + CURB + medOf(track, i) + CURB + 2 * HW + ROADSIDE;
  if (side > 0 && besideExpressway(track, i)) return track.exD[i] - EX_BARRIER;
  return HW + ROADSIDE;
}

/** Where farCarriageway() puts its answer: the centre's offset from the race road's, and half its width. */
export const FAR = { c: 0, hw: 0 };

/** The other carriageway beside sample i, if an auto can get to it (sets FAR). */
export function farCarriageway(track, i) {
  if (walled(track, i)) return false;
  const HW = hwOf(track, i);
  if (median(track, i)) {
    FAR.hw = HW;
    FAR.c = HW + CURB + medOf(track, i) + CURB + HW;
    return true;
  }
  if (besideExpressway(track, i)) {
    const H = track.layout.highway;
    FAR.hw = H.carriageway / 2;
    FAR.c = track.exD[i] - (H.median / 2 + CURB + H.carriageway / 2);
    return true;
  }
  return false;
}

/** Can an auto get to another carriageway from here (on the driver's right)? */
function farSide(track, i) {
  return median(track, i) || besideExpressway(track, i);
}

/**
 * Where the far carriageway begins and ends the wall can't just jump: it
 * eases across, so an auto over there is steered gently back onto the race
 * road (roadworks-style barriers along it: streetProps.buildFunnels). Each
 * run of two-way road narrows walls[] at both ends (track.eased marks those
 * samples: pressed along it an auto glides, it doesn't scrape to a stop);
 * returns the runs long enough to cross: [{ i0: its first sample, n: how many }].
 */
function funnels(track, walls) {
  const N = track.N;
  const on = (i) => farSide(track, (i + N) % N);
  const runs = [];
  for (let i = 0; i < N; i++) {
    if (!on(i) || on(i - 1)) continue;
    let n = 1;
    while (n < N && on(i + n)) n++;
    runs.push({ i0: i, n });
  }
  const ds = track.ds;
  const smooth = (t) => t * t * (3 - 2 * t);
  const eased = (track.eased = new Uint8Array(N));
  for (const { i0, n } of runs) {
    const len = n * ds;
    const out = Math.min(FUNNEL_OUT, len * 0.5);
    const inn = Math.min(FUNNEL_IN, len * 0.45);
    for (let k = 0; k < n; k++) {
      const i = (i0 + k) % N;
      const HW = hwOf(track, i);
      const f = len < TWO_WAY_MIN ? 0 : Math.min(smooth(Math.min(1, ((n - k) * ds) / out)), smooth(Math.min(1, (k * ds) / inn)));
      // (a short run can't ease all the way across and back: only as far as it has room for)
      const full = Math.min(walls[i] - HW - ROADSIDE, (0.75 * Math.min(inn, out)) / 1.5 + 4);
      walls[i] = HW + ROADSIDE + full * f;
      if (f > 0 && f < 1) eased[i] = 1;
    }
  }
  return runs.filter((r) => r.n * ds >= TWO_WAY_MIN);
}

/**
 * Where a median has an opening in it (track.medianCut, by sample; track.openings
 * [{ s, n }]): a way over to the other carriageway that anyone can see, and
 * where rivals and the police go over. Not at the road's two ends, behind the
 * barriers there, nor under anything that stands on the median: the start gantry,
 * a direction gantry, a metro station. Plain arithmetic on the layout: every browser
 * gets the same. Call once track.divided is set, before the road is built.
 */
export function markOpenings(track) {
  const N = track.N;
  const ds = track.ds;
  const cut = (track.medianCut = new Uint8Array(N));
  track.openings = [];
  const L = track.layout;
  // (a layout that knows its real openings, [[cp, off], length], has those
  // and no others; in a closed median too, where the asphalt runs across a
  // crossroads but nobody turns through: its wall stays, corridor's openWall)
  if (L.openings) {
    for (const [[cp, off], len] of L.openings) {
      const m = Math.round(len / ds);
      const k0 = Math.round((track.wrapS(track.cpS[cp] + off - len / 2) / ds) % N);
      if (!dividedHere(track, k0) || !dividedHere(track, (k0 + m) % N)) continue;
      for (let k = 0; k <= m; k++) cut[(k0 + k) % N] = 1;
      track.openings.push({ s: k0 * ds, n: m });
    }
    return;
  }
  const taken = [[1.5, 12]];
  for (const g of L.decor?.gantries || []) taken.push([track.cpS[g.cp] + g.off, 8]);
  if (L.metro) for (const st of L.stations || []) taken.push([track.cpS[st.at[0]] + st.at[1], 44]);
  for (let i = 0; i < N; i++) {
    if (!median(track, i) || median(track, (i - 1 + N) % N)) continue;
    let n = 1;
    while (n < N && median(track, (i + n) % N)) n++;
    const len = n * ds;
    for (let a = OPENING_IN; a + OPENING <= len - OPENING_OUT; ) {
      const s0 = i * ds + a;
      if (taken.some(([s, r]) => Math.abs(track.deltaS(s0 + OPENING / 2, s)) < OPENING / 2 + r)) {
        a += 10;
        continue;
      }
      const k0 = i + Math.round(a / ds);
      const m = Math.round(OPENING / ds);
      for (let k = 0; k <= m; k++) cut[(k0 + k) % N] = 1;
      track.openings.push({ s: (k0 % N) * ds, n: m });
      a += OPENING_EVERY;
    }
  }
}

/**
 * Mark what's kept clear on a median (track.medianClear), before anything is
 * planted on it: its last stretch, where an auto on the far side is eased back
 * across, so no tree or lamp may stand in its way; and its openings. Call once
 * the road's flags are set.
 */
export function clearMedianEnds(track) {
  const N = track.N;
  const clear = (track.medianClear = new Uint8Array(N));
  for (let i = 0; i < N; i++) {
    if (!farSide(track, i) || farSide(track, (i + 1) % N)) continue;
    for (let k = 0; k <= MEDIAN_CLEAR / track.ds; k++) clear[(i - k + N) % N] = 1;
  }
  const margin = Math.round(OPENING_CLEAR / track.ds);
  for (const { s, n } of track.openings || []) {
    const i0 = Math.round(s / track.ds);
    for (let k = -margin; k <= n + margin; k++) clear[(i0 + k + N) % N] = 1;
  }
}

/**
 * Work out track.wallL / wallR once the city round the track is built.
 * people: [[x, z, y]] everyone standing about (protesters, constables): the
 * wall stops well short of them, wherever they are, so no auto can ever
 * reach a person (barricades stand between them and the road). Whoever is
 * up on a foot bridge over the road narrows nothing (y may be left out: down
 * at the road's level).
 * Returns the steps where the wall jumps inward along the road (the foot
 * of a flyover's ramp, the mouth of an underpass, the end of a crowd):
 * [{ s, side, d0, d1 }] a face across the footpath at s from d0 out to
 * d1, for the caller to make solid (an auto on the footpath stops there).
 */
/** Round a shuttle's turning bay (Track.bay): where its two ways part round the island. */
function bayHere(track, i) {
  return !!track.bay?.[i];
}

export function buildCorridor(track, people = []) {
  const N = track.N;
  const wallL = new Float32Array(N);
  const wallR = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    wallL[i] = openWall(track, i, -1);
    wallR[i] = openWall(track, i, 1);
  }
  track.twoWay = funnels(track, wallR);
  const proj = { index: 0, s: 0, d: 0, y: 0 };
  for (const [x, z, y] of people) {
    track.project(x, z, -1, proj);
    if (y > proj.y + OVERHEAD) continue;
    const a = Math.abs(proj.d);
    const walls = proj.d < 0 ? wallL : wallR;
    if (a > walls[proj.index] + 1.5) continue;
    const stop = Math.max(hwOf(track, proj.index) + 0.3, a - 1.3);
    for (let ds = -3; ds <= 3; ds += track.ds * 0.5) {
      const k = track.indexAt(proj.s + ds);
      if (Math.abs(track.y[k] - proj.y) < 1) walls[k] = Math.min(walls[k], stop);
    }
  }
  track.wallL = wallL;
  track.wallR = wallR;
  // where the corridor narrows sharply: a face across the footpath
  const steps = [];
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    // (not round a shuttle's turning bay, where its two ways part: a face out
    // from one way's island would stand across the other's asphalt)
    if (bayHere(track, i)) continue;
    for (const [walls, side] of [[wallL, -1], [wallR, 1]]) {
      const a = walls[i];
      const b = walls[j];
      if (Math.abs(a - b) < 1.2) continue;
      // (the face starts just out from the narrow side's wall: an auto
      // scraping along that wall reaches 4 cm past it, and mustn't catch it)
      const narrow = Math.min(a, b);
      const s = (a > b ? j - 0.3 : j + 0.3) * track.ds;
      steps.push({ s, side, d0: narrow + 0.1, d1: Math.max(a, b) + 0.6 });
    }
  }
  return steps;
}
