import { CROSS, RAMP_SOLID_BELOW } from '../track/roadMesh.js';
import { ROAD_TEX_LENGTH, laneCount, mulberry32 } from './textures.js';
import { Stand } from './bangkokShapes.js';
import { C, WHITE } from './gurugramKit.js';
import { ribbon, shoots, wbeam, HEDGE } from './gurugramStreet.js';
import { FLOWER } from './gurugramBig.js';
import { ROADS } from './cityPlan.js';
import { gate } from './gurugramSigns.js';
import { K, KH, LOW, onLap, onOthers, setOutRoad } from './gurugramWays.js';

/**
 * The roads that leave the laps: wherever a board or an arrow on the asphalt sends you off the lap
 * (gurugramPlan.js SIGNS, PAINT), the road it names runs on there as it does on the map, as far as
 * one can see: its lanes, kerbs, footpaths, median, lamps and trees. The race's barriers stand across
 * its mouth (junctions.js): to be looked down, not driven. At Mahipalpur the highway's other
 * carriageway too, up on its own deck beside the lap's flyover.
 *
 * A road (gurugramPlan.js ROADS): way, its line out from the lap; across it, from its left, `bands`:
 *   ['cw', width, lanes]        a carriageway
 *   ['median', width, how]      kerbed, planted (plant: hedge, mixed; w, h the hedge's), lamps on it every so many metres
 *   ['walk', width, how]        a kerb and a footpath (tree: metres from one to the next; lamps; people)
 *   ['rail', width, how]        the highway's edge: a steel guard rail on a strip of dust
 * off: where the bands start, metres right of the way (they lie about it evenly if not said).
 * lift: as high as the lap's own flyover is beside it, on walls, then on piers.
 * gates: direction boards over it, [metres along it, which band they hang over, the boards].
 *
 * Laid down before the buildings, so that they stand clear (reserveRoads); built with the street's
 * furniture (buildRoads), in the same meshes.
 */
const PIN = 0.25, PTOP = 0.3, PH = 1.05, SLAB = 1.4, UP = 0.25; // (a flyover's parapet and slab, and where its walls begin: roadMesh.js)
const EARTH = C('#a7968a'), WALL = C('#dad2c8'), BAND = C('#d2cac0'), TOP = C('#e8e2d9'), UNDER = C('#aaa39e'), GALV = C('#a3a9ab');
const FAR = 110, LOST = 240; // m from the lap: beyond, less of everything; beyond that, only its outline

/** All of them set out, and their ground taken: no building, tree or street of the map's on it (before the buildings). */
export function reserveRoads(ctx) {
  const { world, track } = ctx, lap = (ctx.lap = onLap(track, world.trackGrid));
  ctx.roads = (ROADS[track.layout.id] || []).map((spec) => setOutRoad(spec, track, world.trackGrid));
  ctx.laid = []; // (for whoever paves up to them, with the map's own streets: streets.js)
  for (const R of ctx.roads) for (let i = 0; i + 1 < R.P.length; i++) {
    const p = R.P[i], q = R.P[i + 1], m = (R.d0 + R.d1) / 2, w = R.d1 - R.d0, len = q.v - p.v, over = p.y > RAMP_SOLID_BELOW;
    if (!over) ctx.laid.push([p.x + p.rx * m, p.z + p.rz * m, q.x + q.rx * m, q.z + q.rz * m, w / 2]);
    // (under a bridge a street may pass, but nothing else stand)
    for (let d = R.d0 - 0.6; d <= R.d1 + 0.6; d += 1) for (let t = 0; t < len; t += 1) {
      const x = p.x + p.tx * t + p.rx * d, z = p.z + p.tz * t + p.rz * d;
      // (in a mouth, up to the asphalt's own edge: a street of the map's would be paved across it)
      if (!lap(x, z, 1, -2)) world.occ.markPoint(x, z, over ? 2 : 3);
    }
    if (p.y > UP) world.clear.markRect((p.x + q.x) / 2 + p.rx * m, (p.z + q.z) / 2 + p.rz * m, w, len + 0.4, Math.atan2(p.tx, p.tz), over ? p.y - SLAB : -1, p.y + 5.5);
  }
  // the lamps' places, for the lap's own to be made with (props.js: the same posts, glows and pools of light)
  ctx.lamps = ctx.roads.flatMap((R) => lampsOf(ctx, R));
}
function lampsOf(ctx, R) {
  const out = [], { lap } = ctx, off = onOthers(ctx.roads, R);
  for (const b of R.bands) {
    const every = b.how.lamps;
    if (!every) continue;
    const mid = b.kind === 'median', left = b.a + b.b < 0, e = left ? 1 : -1, d = mid ? (b.a + b.b) / 2 : left ? b.b - 0.7 : b.a + 0.7;
    for (let v = (b.how.from || 0) + every * 0.5; v < R.L - 6; v += every) {
      const [x, y, z, tx, tz, rx, rz] = R.at(v, d);
      if (lap(x, z, 2.2) || off(x, z)) continue;
      const up = y > UP, at = up ? R.at(v, left ? R.cw0 - 0.4 : R.cw1 + 0.4) : [x, y, z];
      out.push({ x: at[0], z: at[2], y: up ? y + PH : KH, dirs: mid ? [[rx, rz], [-rx, -rz]] : [[rx * e, rz * e]], arm: mid ? 2.3 : 2.6, h: mid ? 10.4 : up ? 8 : 9, ry: Math.atan2(tx, tz), ground: R.ground, v });
    }
  }
  return out;
}

export function buildRoads(ctx, F) {
  for (const R of ctx.roads || []) {
    // (how far from the lap each piece of it is: how much of it is worth making)
    R.off = R.P.map((p) => ctx.far(p.x, p.z));
    surface(ctx, R);
    for (const g of R.spec.gates || []) gate(ctx, R, g);
    dress(ctx, R, F);
  }
}

// ------------------------------------------------------------------ what it is made of

function surface(ctx, R) {
  const { lap, track } = ctx, { P, bands } = R, n = P.length, off = onOthers(ctx.roads, R), N = laneCount(track.halfWidth * 2, track.layout.lanes), sink = LOW + (R.spec.under || 0);
  const at = (i, d, h) => [P[i].x + P[i].rx * d, P[i].y + h, P[i].z + P[i].rz * d];
  const to = (i, d, key) => ctx.cb.get(P[i].x + P[i].rx * d, P[i].z + P[i].rz * d, key);
  const flat = (key, i, a, b, h, uv, col = WHITE) => to(i, a, key).quad(at(i, a, h), at(i, b, h), at(i + 1, b, h), at(i + 1, a, h), uv, col, [0, 1, 0]);
  /** Upright along it at d, h0 to h1 (from the ground up, if floor is given), seen from the right or the left. */
  const face = (key, i, d, h0, h1, right, uv, col = WHITE, floor = null) => {
    const j = i + 1, lo = (k) => {
      const p = at(k, d, h0);
      return floor === null ? p : [p[0], floor, p[2]];
    };
    const q = right ? [lo(i), lo(j), at(j, d, h1), at(i, d, h1)] : [lo(j), lo(i), at(i, d, h1), at(j, d, h1)], e = right ? 1 : -1;
    to(i, d, key).quad(q[0], q[1], q[2], q[3], uv, col, [P[i].rx * e, 0, P[i].rz * e]);
  };
  const along = (i, k) => [P[i].v / k, P[i + 1].v / k];
  const world = (i, a, b, k) => [at(i, a, 0), at(i, b, 0), at(i + 1, b, 0), at(i + 1, a, 0)].flatMap((p) => [p[0] / k, p[2] / k]);
  const kerb = (i, a, b, right) => {
    const [v0, v1] = along(i, 2);
    flat('curb', i, a, b, KH, [0, v0, 1, v0, 1, v1, 0, v1]);
    face('curb', i, right ? b : a, sink - 0.02, KH, right, right ? [0, v0, 0, v1, 1, v1, 1, v0] : [0, v1, 0, v0, 1, v0, 1, v1]);
  };
  /** Across it at sample i, both ways seen: where a footpath or a median starts and stops. */
  const end = (i, a, b, h, col) => {
    const q = [at(i, a, -0.1), at(i, b, -0.1), at(i, b, h), at(i, a, h)], B = to(i, a, 'plain'), t = P[i];
    B.quad(q[0], q[1], q[2], q[3], undefined, col, [-t.tx, 0, -t.tz]);
    B.quad(q[1], q[0], q[3], q[2], undefined, col, [t.tx, 0, t.tz]);
  };
  const up = (i) => P[i].y > UP || P[i + 1].y > UP;
  const mid = (i, d) => [(P[i].x + P[i + 1].x) / 2 + P[i].rx * d, (P[i].z + P[i + 1].z) / 2 + P[i].rz * d];
  bands.forEach((b, k) => {
    if (b.kind === 'cw') {
      const w = Math.min(1, b.n / N) / 2, m = (b.a + b.b) / 2, D = [b.a, m, b.b];
      for (let i = 0; i + 1 < n; i++) {
        // (nothing of it under the middle of the lap's own road)
        if (D.every((d) => [P[i], P[i + 1]].every((p) => lap(p.x + p.rx * d, p.z + p.rz * d, -2, -50)))) continue;
        // (as many of the lap's lanes as it has: from its left edge, and from its right)
        const [v0, v1] = along(i, ROAD_TEX_LENGTH);
        flat('road', i, b.a, m, sink, [0, v0, w, v0, w, v1, 0, v1]);
        flat('road', i, m, b.b, sink, [1 - w, v0, 1, v0, 1, v1, 1 - w, v1]);
      }
      return;
    }
    const med = b.kind === 'median', rail = b.kind === 'rail', kl = med || bands[k - 1]?.kind === 'cw', kr = med || bands[k + 1]?.kind === 'cw';
    const a = b.a - (kl && !rail ? K : 0), z = b.b + (kr && !rail ? K : 0), m = (a + z) / 2, top = med ? KH + 0.03 : KH;
    // (it runs in under the lap's own footpath, and stops at the edge of a mouth's asphalt)
    const free = (i) => [a, m, z].every((d) => {
      const [x, y] = mid(i, d);
      return !off(x, y) && !(rail ? lap(x, y, 0.2) : d === m ? lap(x, y, -1.2, -0.3) : lap(x, y, -3.4, -2));
    });
    let was = false;
    for (let i = 0; i + 1 < n; i++) {
      const here = !up(i) && free(i);
      if (here !== was && !rail) end(i, a, z, top - 0.004, med ? C('#8c7a66') : EARTH);
      was = here;
      if (!here) continue;
      if (rail) {
        // (dust, falling away from the asphalt's edge to the ground)
        const inner = bands[k + 1]?.kind === 'cw' ? b.b : b.a, q = [at(i, b.a, 0), at(i, b.b, 0), at(i + 1, b.b, 0), at(i + 1, b.a, 0)];
        q.forEach((p, j) => (p[1] += (j === 1 || j === 2 ? b.b : b.a) === inner ? sink : -0.09));
        to(i, b.a, 'dust').quad(...q, world(i, b.a, b.b, 5), WHITE, [0, 1, 0]);
        continue;
      }
      if (kl) kerb(i, a, b.a, false);
      if (kr) kerb(i, b.b, z, true);
      if (med) flat('lawn', i, b.a, b.b, top, world(i, b.a, b.b, 4));
      else {
        flat('paver', i, b.a, b.b, KH, world(i, b.a, b.b, 2));
        if (!kl) face('plain', i, b.a, 0, KH, false, undefined, EARTH, -0.12);
        if (!kr) face('plain', i, b.b, 0, KH, true, undefined, EARTH, -0.12);
      }
    }
    if (was && !rail) end(n - 1, a, z, top - 0.004, EARTH);
  });
  if (R.spec.lift) deck(ctx, R, { at, to, flat, face, along, up });
}

/** A carriageway up beside the lap's flyover: its parapets, the walls of its ramps, its slab on piers, as the lap's own (roadMesh.js, props.js). */
function deck(ctx, R, { at, to, flat, face, along, up }) {
  const { P } = R, n = P.length, a = R.cw0, b = R.cw1, o = PIN + PTOP;
  let last = -1e9, was = null;
  for (let i = 0; i + 1 < n; i++) {
    const solid = Math.max(P[i].y, P[i + 1].y) < RAMP_SOLID_BELOW, state = !up(i) ? null : solid ? 'wall' : 'slab';
    // the ends of its parapets, and the face of the ramp where the slab leaves it
    if (state !== was) {
      const t = P[i], cap = (d0, d1, y1, col) => {
        const [p, q] = [at(i, d0, 0), at(i, d1, 0)], B = to(i, d0, 'plain'), Q = [[p[0], -0.1, p[2]], [q[0], -0.1, q[2]], [q[0], y1, q[2]], [p[0], y1, p[2]]];
        B.quad(Q[0], Q[1], Q[2], Q[3], undefined, col, [-t.tx, 0, -t.tz]);
        B.quad(Q[1], Q[0], Q[3], Q[2], undefined, col, [t.tx, 0, t.tz]);
      };
      if (state && was) cap(a - o, b + o, t.y - SLAB, WALL);
      else for (const [d0, d1] of [[a - o, a], [b, b + o]]) cap(d0, d1, t.y + PH, TOP);
      was = state;
    }
    if (!state) continue;
    const [v0, v1] = along(i, 2);
    for (const e of [-1, 1]) {
      const d0 = e < 0 ? a : b, step = d0 + e * ((PIN * 0.22) / PH), inn = d0 + e * PIN, out = inn + e * PTOP;
      /** Its inner side, leaning out: from (da, ha), the outer edge, down to (db, hb). */
      const lean = (key, da, ha, db, hb, uv, col) => {
        const q = [at(i, da, ha), at(i, db, hb), at(i + 1, db, hb), at(i + 1, da, ha)], z = e < 0 ? q : [q[1], q[0], q[3], q[2]];
        to(i, d0, key).quad(...z, uv, col, [-e * P[i].rx * 0.97, 0.24, -e * P[i].rz * 0.97]);
      };
      lean('curb', step, 0.22, d0, LOW, e < 0 ? [1, v0, 0, v0, 0, v1, 1, v1] : [0, v0, 1, v0, 1, v1, 0, v1], WHITE);
      lean('plain', inn, PH, step, 0.22, undefined, BAND);
      flat('plain', i, Math.min(inn, out), Math.max(inn, out), PH, undefined, TOP);
      if (solid) face('plain', i, out, 0, PH, e > 0, undefined, WALL, -0.12);
      else face('plain', i, out, -SLAB, PH, e > 0, undefined, WALL);
    }
    if (solid) continue;
    to(i, a, 'plain').quad(at(i, b + o, -SLAB), at(i, a - o, -SLAB), at(i + 1, a - o, -SLAB), at(i + 1, b + o, -SLAB), undefined, UNDER, [0, -1, 0]);
    // a pier every 24 m or so, off the streets below: a round column, its head spreading under the slab
    if (P[i].v - last < 24) continue;
    const m = (a + b) / 2, c = at(i, m, 0);
    if (ctx.onStreet(c[0], c[2], 1.6)) continue;
    last = P[i].v;
    const S = new Stand(c[0], c[2], P[i].tx, P[i].tz, 0, (key) => ctx.cb.get(c[0], c[2], key)), h = P[i].y - SLAB, w = (b - a) / 2 - 0.2;
    S.turned('plain', 0, 0, [[1.2, 0], [1.1, h - 1.5]], ctx.lite ? 9 : 16, UNDER);
    for (const f of [-1, 1]) {
      S.quad('plain', [-1.6 * f, h - 1.5, 1.2 * f], [1.6 * f, h - 1.5, 1.2 * f], [w * f, h, 1.2 * f], [-w * f, h, 1.2 * f], [0, 0, f], UNDER);
      S.quad('plain', [1.6 * f, h - 1.5, 1.2 * f], [1.6 * f, h - 1.5, -1.2 * f], [w * f, h, -1.2 * f], [w * f, h, 1.2 * f], [f, -0.6, 0], UNDER, 0.8);
    }
    S.quad('plain', [-1.6, h - 1.5, -1.2], [1.6, h - 1.5, -1.2], [1.6, h - 1.5, 1.2], [-1.6, h - 1.5, 1.2], [0, -1, 0], UNDER, 0.6);
  }
}

// ------------------------------------------------------------------ what grows and stands along it

function dress(ctx, R, F) {
  const { world, lap, lite } = ctx, off = onOthers(ctx.roads, R), rnd = mulberry32(3301 + Math.abs(Math.round(R.P[0].x * 7 + R.P[0].z)));
  const clear = (v, d, m, mm = m) => {
    const [x, y, z] = R.at(v, d);
    return y < UP && !lap(x, z, m, mm) && !off(x, z);
  };
  const farAt = (v) => R.off[Math.min(R.off.length - 1, Math.max(0, R.P.findIndex((p) => p.v >= v)))];
  /** The runs of its length where test(v) holds. */
  const runs = (test, step = 1) => {
    const out = [];
    let a = null, z = 0;
    for (let v = 0; v <= R.L; v += step) {
      const on = test(v);
      if (on && a === null) a = v;
      if (on) z = v;
      else if (a !== null) (z - a > 2.5 && out.push([a, z])), (a = null);
    }
    if (a !== null && z - a > 2.5) out.push([a, z]);
    return out;
  };
  const lamps = ctx.lamps.filter((l) => l.ground === R.ground);
  const row = (b, d, every) => {
    const kinds = b.how.kinds || ['round', 'peepal', 'round'];
    for (let v = every * (0.4 + rnd() * 0.5); v < R.L - 4; v += every * (0.8 + rnd() * 0.4)) {
      const a = rnd(), c = rnd(), [x, , z, tx, tz] = R.at(v, d);
      if (!clear(v, d, 2.4) || lamps.some((l) => (l.x - x) ** 2 + (l.z - z) ** 2 < 7) || F.hit(x, z, 1.2, 7, false)) continue;
      if (b.kind === 'rail' && ctx.roads.some((q) => q !== R && q.find(x, z))) continue;
      if ([[1.7, 0], [-1.7, 0], [0, 1.7], [0, -1.7], [0, 0]].some(([p, q]) => world.buildMask?.get(x + p, z + q) === 1)) continue;
      world.treeRequests.push({ x, z, type: kinds[Math.floor(a * kinds.length)], s: (b.how.size || 0.95) * (0.84 + c * 0.34), y: b.kind === 'rail' ? -0.06 : KH, tx, tz, lawn: true });
      ctx.things.push([x, z, 0.45]);
    }
  };
  R.bands.forEach((b, k) => {
    const { how } = b, m = (b.a + b.b) / 2, side = m < (R.cw0 + R.cw1) / 2 ? -1 : 1;
    if (b.kind === 'median') {
      const w = Math.min(how.w || 1.4, b.b - b.a - 0.3), h = how.h || 0.85, wide = b.b - b.a > 5, rows = wide ? [b.a + w / 2 + 0.6, b.b - w / 2 - 0.6] : [m];
      let lv = 0;
      if (how.plant) for (const c of rows) for (const [a, z] of runs((v) => clear(v, c, 1.4, 1))) for (let v = a; v < z - 1; ) {
        const e = Math.min(z, v + 9 + rnd() * 6), dice = rnd(), key = FLOWER[(lv = how.plant === 'hedge' ? 0 : lv === 1 ? (dice < 0.45 ? 2 : 0) : dice < 0.62 ? 1 : lv)];
        const place = (s, o, y) => R.at(s, c + o, KH + 0.03 + y), far = farAt(v), g = h * (0.94 + rnd() * 0.12);
        // (a gap round a lamp's foot)
        const cut = wide ? null : lamps.find((l) => l.v > v - 0.5 && l.v < e + 0.5);
        for (const [p, q] of cut ? [[v, cut.v - 0.4], [cut.v + 0.4, e]] : [[v, e]]) if (q - p > 0.8) {
          ribbon(ctx, key, p, q, place, HEDGE(-w / 2, w, g, lite || far > FAR), { step: far > LOST ? 12 : far > FAR ? 6 : lite ? 4 : 1.6, wob: far > FAR ? 0 : 0.08, seed: 13, tone: 0.18, caps: far < FAR });
          if (far < FAR * 0.7) shoots(ctx, p, q, place, -w / 2, w, g, lv === 2 ? 'leafBloom' : 'leaf');
        }
        v = e;
      }
      // (a wide one: a row of trees down its middle)
      if (how.tree) row(b, m, how.tree);
    } else if (b.kind === 'rail') {
      const inner = R.bands[k + 1]?.kind === 'cw' ? b.b : b.a, place = (s, o, y) => R.at(s, inner + side * (o + 0.15), y);
      for (const [a, z] of runs((v) => clear(v, inner + side * 0.4, 0.5))) for (let v = a; v < z - 1; ) {
        const far = farAt(v), e = Math.min(z, v + 24);
        // (far off, the beam alone)
        if (far < FAR) wbeam(ctx, v, e, place);
        else ribbon(ctx, 'plain', v, e, place, [[0.08, 0.5], [0.08, 0.81], [0.17, 0.81]], { step: far > LOST ? 24 : 12, col: GALV, dark: 0.86, caps: false });
        v = e;
      }
      if (how.tree) row(b, side < 0 ? b.a - 1.6 : b.b + 1.6, how.tree);
    } else if (b.kind === 'walk') {
      if (how.tree) row(b, side < 0 ? b.a + 0.75 : b.b - 0.75, how.tree);
      // whoever is about on it
      for (let q = 0, v = 7 + rnd() * 12; q < (how.people || 0) && v < 90; q++, v += 12 + rnd() * 16) {
        const l = 5 + rnd() * 6, d = m + side * -0.35 + (rnd() - 0.5) * 0.5, p = R.at(v, d, KH), e = R.at(v + l, d, KH), dice = rnd(), clip = rnd() < 0.34 ? 'stroll' : 'walk', [A, B] = dice < 0.5 ? [p, e] : [e, p];
        if ([0, 0.5, 1].some((f) => {
          const x = p[0] + (e[0] - p[0]) * f, z = p[2] + (e[2] - p[2]) * f;
          return !clear(v + l * f, d, 1) || lamps.some((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < 1.4) || F.hit(x, z, 0.4, 2.2, false) || F.crowded(x, z, 0.7);
        })) continue;
        ctx.crowd.add(A[0], KH, A[2], Math.atan2(B[0] - A[0], B[2] - A[2]), 0.95 + rnd() * 0.09, { clip, walk: Math.hypot(B[0] - A[0], B[2] - A[2]), speed: 0.9 + rnd() * 0.2 });
      }
    }
  });
  void CROSS;
}
