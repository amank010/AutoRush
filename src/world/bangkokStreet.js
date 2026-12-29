import * as THREE from 'three';
import { CROSS } from '../track/roadMesh.js';
import { mulberry32 } from './textures.js';
import { Stand } from './bangkokShapes.js';
import { LAMP_EVERY } from './bangkokNeon.js';
import { MOUTHS, STOPS } from './bangkokStreetSheet.js';
import { streetAt } from './bangkok.js';
import { standsRound, stands } from './bangkokFronts.js';

/**
 * What stands on Yaowarat's footpaths: the trees (the map's own, each one of them, moved onto the
 * footpath where it was drawn in the road), the blue street-name plates at every side street, the
 * bus stops where the map has them and who waits there, finger posts, power cabinets, letter
 * boxes, railings; and whoever is walking by. (The cables and their poles: bangkokCables.js; the
 * food stalls: bangkokStalls.js.) December 2026.
 */
const C = (h) => new THREE.Color(h);
const WHITE = new THREE.Color(1, 1, 1);
const STEEL = C('#b4babd'), GREEN = C('#1f6a48'), PLINTH = C('#a19c91'), RED = C('#c02018'), BLUE = C('#1b4ba6'), PALE = C('#eef0ee'), CAB = C('#84928a');
const wrap = (s, L) => ((s % L) + L) % L;

/** The way a kerbside tree on side sg of sample i faces for its crown (local +x) to reach out over the road. */
const overRoad = (track, i, sg) => Math.atan2(-track.tx[i] * -sg, -track.tz[i] * -sg);

/**
 * The trees: where the map has them. Along the lap they stand at the kerb: old rain trees leaning
 * out over Charoen Krung between the old houses, smaller ones by the temple and on the circle.
 */
export function streetTrees(ctx) {
  const { world, track, geo } = ctx;
  const rnd = mulberry32(808);
  const req = world.treeRequests, planted = [];
  const pj = {}, fr = {};
  const near = (x, z, r) => planted.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < r * r);
  const taken = (x, z) => world.occ.get(x, z) >= 3 || world.buildMask?.get(x, z) === 1;
  for (const [tx, tz] of geo.trees || []) {
    let x = tx, z = tz;
    const far = ctx.far(x, z);
    if (far > 150) continue;
    if (far < 30) {
      track.project(x, z, ctx.far.i, pj);
      const i = track.indexAt(pj.s), sg = pj.d < 0 ? -1 : 1;
      const kerb = Math.abs(track.warpD(i, CROSS.HW + CROSS.CURB)), end = Math.abs(track.warpD(i, CROSS.walkEnd));
      const kind = streetAt(track, i);
      if (Math.abs(pj.d) < end + 0.6) {
        // (at the kerb: half a metre in from its edge)
        if ((track.mouth?.[i] || 0) & (sg < 0 ? 1 : 2)) continue;
        track.frameAt(pj.s, fr);
        const d = sg * (kerb + 0.5);
        x = fr.x + fr.rx * d;
        z = fr.z + fr.rz * d;
        const old = kind === 'trees' || kind === 'hardware' || kind === 'mangkon';
        const gap = old ? 9.5 : 6.5;
        if (near(x, z, gap) || taken(x, z)) continue;
        const s = old ? 1.02 + rnd() * 0.26 : 0.95 + rnd() * 0.2;
        req.push({ type: old ? 'trembesiLean' : 'slim', x, z, s, y: 0.2, tx: fr.tx, tz: fr.tz, r: overRoad(track, i, sg) });
        planted.push([x, z]);
        continue;
      }
    }
    if (near(x, z, 5.5) || taken(x, z)) continue;
    req.push({ type: 'trembesi', x, z, s: 0.62 + rnd() * 0.3, y: 0.05 });
    planted.push([x, z]);
  }
  // (Yaowarat itself has none on the map, yet photographs show one here and there at its kerb)
  for (const [s, sg] of KERB_TREES) {
    const i = track.indexAt(s), kerb = Math.abs(track.warpD(i, CROSS.HW + CROSS.CURB)), d = sg * (kerb + 0.5);
    track.frameAt(s, fr);
    const x = fr.x + fr.rx * d, z = fr.z + fr.rz * d;
    if ((track.mouth?.[i] || 0) & (sg < 0 ? 1 : 2) || taken(x, z) || near(x, z, 6.5)) continue;
    req.push({ type: 'slim', x, z, s: 0.95 + rnd() * 0.15, y: 0.2, tx: fr.tx, tz: fr.tz, r: overRoad(track, i, sg) });
    planted.push([x, z]);
  }
  ctx.trees = planted;
  // (no awning through a trunk or its lowest branches)
  for (const [x, z] of planted) if (ctx.far(x, z) < 30) standsRound(ctx, x, z, 1.25, 0, 3.4);
}
const KERB_TREES = [[269, -1], [345, 1], [471, -1], [597, 1], [676, -1], [768, 1], [834, -1], [946, 1], [962, -1]];

// ------------------------------------------------------------------ on the footpath

/** Tools for setting things on the footpath: a frame at s on side sg, `out` m in from the kerb, facing the road; is there room? */
function footpath(ctx) {
  const { world, track, cb } = ctx, L = track.length, fr = {}, E = LAMP_EVERY(track);
  ctx.things ||= (ctx.poles || []).map((p) => [p.x, p.z, 0.2]); // [x, z, r] of all that stands there (the grid's cells are too coarse to walk by)
  const kerbAt = (i, sg) => Math.abs(track.warpD(i, sg * (CROSS.HW + CROSS.CURB)));
  const bit = (sg) => (sg < 0 ? 1 : 2);
  const mouthAt = (s, sg) => !!((track.mouth?.[track.indexAt(wrap(s, L))] || 0) & bit(sg));
  const stand = (s, sg, out) => {
    s = wrap(s, L);
    const i = track.indexAt(s), d = sg * (kerbAt(i, sg) + out);
    track.frameAt(s, fr);
    const x = fr.x + fr.rx * d, z = fr.z + fr.rz * d;
    const S = new Stand(x, z, -sg * fr.rx, -sg * fr.rz, track.y[i] + 0.2, (key) => cb.get(x, z, key));
    return Object.assign(S, { s, i, sg, tx: fr.tx, tz: fr.tz });
  };
  const lampGap = (s, sg) => {
    const q = wrap(s - (sg < 0 ? 4 : 19), E);
    return Math.min(q, E - q);
  };
  const free = (S, r, lamp = 0.9) => !mouthAt(S.s, S.sg) && lampGap(S.s, S.sg) > lamp && world.occ.get(S.x, S.z) < 2 && !world.clear?.blocked(S.x, S.z, 0.1, 2.8, r) && !(ctx.trees || []).some(([a, b]) => (a - S.x) ** 2 + (b - S.z) ** 2 < (r + 0.75) ** 2);
  /** How far the walls of the houses are from the kerb there. */
  const depth = (i, sg) => (ctx.front[sg < 0 ? 'L' : 'R'][i] || Math.abs(track.warpD(i, sg * CROSS.walkEnd))) - kerbAt(i, sg);
  /** One thing an auto can knock over: its looks (build), its footprint [half along the road, half across it, height]. */
  const loose = (S, spec, build, [hx, hz, h]) => {
    ctx.things.push([S.x, S.z, Math.hypot(hx, hz)]);
    const go = () => {
      ctx.solidsQuiet(build);
      world.solids?.offer(S.x, S.z, hx, hz, S.ry, S.y, S.y + h, false, spec.mat);
    };
    if (!world.solids) return build();
    world.solids.begin({ mass: 0.05, strength: 1.6, x: S.x, y: S.y, z: S.z, ry: S.ry, ...spec });
    try {
      go();
    } finally {
      world.solids.end();
    }
  };
  return { stand, free, mouthAt, kerbAt, depth, loose, L };
}

/** The things themselves. After the cables' poles (they keep their places), before the stalls (which go where there is room left). */
export function streetFurniture(ctx) {
  const F = footpath(ctx);
  nameSigns(ctx, F);
  busStops(ctx, F);
  fingerPosts(ctx, F);
  cabinets(ctx, F);
  letterBoxes(ctx, F);
  rails(ctx, F);
}

/** What the lap's own street is called there. */
const lapStreet = (track, i) => ({ mahachai: 'mahachai', neon: 'yaowarat', finish: 'yaowarat', old: 'yaowarat', bridge: 'yaowarat' })[streetAt(track, i)] || 'krung';
// (the big crossings': both streets' names on one post)
const BIG = new Set(['ratcha', 'chakkra', 'wora', 'suea', 'plaeng', 'phlap', 'song', 'mangkon', 'mittra']);

/**
 * A blue plate at the mouth of every side street that has a name on the map, on its near corner as
 * you come, square to the road, so its name is read from the road: 1.3 by 0.42 m, 2.4 m up
 * (its size judged from photographs).
 */
function nameSigns(ctx, F) {
  const { track, lite } = ctx, I = ctx.stall.items, { L } = F;
  for (const [mid, sg, id] of MOUTHS) {
    // (the mouth it stands at: its two ends)
    let c = null;
    for (let q = 0; q <= 14 && c === null; q += 0.5) for (const e of [q, -q]) if (c === null && F.mouthAt(mid + e, sg)) c = mid + e;
    if (c === null) continue;
    let a = c, b = c;
    while (F.mouthAt(a - 0.5, sg) && c - a < 30) a -= 0.5;
    while (F.mouthAt(b + 0.5, sg) && b - c < 30) b += 0.5;
    const S = [a - 1.1, a - 1.9, b + 1.1, b + 1.9, a - 2.8, b + 2.8].map((s) => F.stand(s, sg, 0.46)).find((q) => F.free(q, 0.2, 0.6));
    if (!S) continue;
    const big = BIG.has(id), top = big ? 3.42 : 2.94;
    F.loose(S, { kind: 'sign', mat: 'metal', colors: [BLUE, PALE] }, () => {
      const T = S.sub(0, 0, 0, Math.PI / 2); // (x: in over the footpath; z: along the road)
      T.turned('plain', 0, 0, lite ? [[0.035, 0], [0.035, top]] : [[0.09, 0], [0.09, 0.05], [0.036, 0.09], [0.036, top], [0.05, top + 0.02], [0, top + 0.07]], lite ? 5 : 8, STEEL);
      const put = (Q, it, x0, y0) => {
        for (const back of [false, true]) Q.cell(it, x0, x0 + it.w, y0, y0 + it.h, back ? -0.05 : 0.05, { key: 'stall', back });
        Q.box('plain', x0 - 0.012, x0 + it.w + 0.012, y0 - 0.012, y0 + it.h + 0.012, -0.046, 0.046, PALE, 'lrtb');
      };
      put(T, I['n_' + id], -0.09, 2.44);
      const w = I['n_' + id].w, a = S.p(0.08, 0, 0.2), b = S.p(-0.08, 0, 0.2), c = S.p(-0.08, 0, -w), d = S.p(0.08, 0, -w);
      stands(ctx, [a, b, c, d].map((q) => [q[0], q[2]]), 2.3, top + 0.1);
      if (big) stands(ctx, [S.p(-0.72, 0, 0.1), S.p(0.72, 0, 0.1), S.p(0.72, 0, -0.1), S.p(-0.72, 0, -0.1)].map((q) => [q[0], q[2]]), 2.8, top + 0.1);
      if (big) put(S, I['n_' + lapStreet(track, S.i)], -0.65, 2.92);
      // (the green scroll under the plate)
      if (!lite) {
        T.tube('plain', [[0.02, 2.06, 0], [0.2, 2.1, 0], [0.42, 2.2, 0], [0.62, 2.42, 0]], 0.016, GREEN, 5);
        T.tube('plain', [[0.3, 2.14, 0], [0.4, 2.3, 0], [0.32, 2.4, 0], [0.22, 2.34, 0], [0.26, 2.26, 0]], 0.013, GREEN, 5);
      }
    }, [0.08, 0.08, 2.4]);
    ctx.world.occ.markCircle(S.x, S.z, 0.5, 2);
  }
  void L;
}

/** The bus stops: the panel on its post at the kerb, two to four people waiting, looking up the road for the bus. */
function busStops(ctx, F) {
  const { lite } = ctx, I = ctx.stall.items, rnd = mulberry32(1862);
  for (const [at, id] of STOPS) {
    const S = [0, 1.5, -1.5, 3, -3, 5, -5, 7, -7].map((o) => F.stand(at + o, -1, 0.44)).find((q) => F.free(q, 0.3, 1.2) && F.depth(q.i, -1) > 1.9);
    if (!S) continue;
    F.loose(S, { kind: 'sign', mat: 'metal', strength: 2.2, colors: [BLUE, PALE] }, () => {
      const T = S.sub(0, 0, 0, Math.PI / 2), it = I['bus_' + (id || 'none')];
      T.turned('plain', 0, 0, lite ? [[0.04, 0], [0.04, 2.72]] : [[0.13, 0], [0.13, 0.06], [0.042, 0.1], [0.042, 2.74], [0, 2.78]], lite ? 5 : 9, STEEL);
      for (const back of [false, true]) T.cell(it, -it.w / 2, it.w / 2, 1.76, 1.76 + it.h, back ? -0.062 : 0.062, { key: 'stall', back });
      T.box('plain', -it.w / 2 - 0.015, it.w / 2 + 0.015, 1.745, 1.775 + it.h, -0.058, 0.058, STEEL, 'lrtb');
    }, [0.1, 0.1, 2.5]);
    ctx.world.occ.markCircle(S.x, S.z, 0.7, 2);
    const n = 2 + Math.floor(rnd() * 2.6), room = F.depth(S.i, -1);
    for (let k = 0; k < n; k++) {
      const Q = F.stand(S.s - 1.0 - k * 0.95 - rnd() * 0.3, -1, Math.min(room - 0.7, 0.85 + rnd() * 0.8));
      if (F.mouthAt(Q.s, -1) || ctx.world.occ.get(Q.x, Q.z) >= 3) continue;
      // (up the road, towards what is coming, and half out to it)
      const u = 0.35 + rnd() * 0.7, x = -Q.tx + Q.nx * u, z = -Q.tz + Q.nz * u;
      ctx.crowd.add(Q.x, Q.y, Q.z, Math.atan2(x, z), 0.95 + rnd() * 0.08, { clip: ['idle', 'phone', 'folded', 'idle'][Math.floor(rnd() * 4)] });
      ctx.world.occ.markCircle(Q.x, Q.z, 0.4, 2); // (no stall is set up among them)
    }
  }
}

/** Green posts with white fingers to the sights: [where, side, [finger, the way it points: 1 on along the lap, -1 back, 0 into the side street]...]. */
const FINGERS = [
  [517, 1, ['f_canal', 1], ['f_market', -1], ['f_mangkon', 0]],
  [2063, 1, ['f_mrt', 1], ['f_mangkon', 1]],
  [2790, -1, ['f_traimit', 1]],
  [3264, -1, ['f_market', 1], ['f_traimit', -1]],
];
function fingerPosts(ctx, F) {
  const { lite } = ctx, I = ctx.stall.items;
  for (const [at, sg, ...list] of FINGERS) {
    const S = [0, -1, 1, -2, 2, -3, 3, -4, -5].map((o) => F.stand(at + o, sg, 0.5)).find((q) => F.free(q, 0.25, 0.9));
    if (!S) continue;
    F.loose(S, { kind: 'sign', mat: 'metal', strength: 2, colors: [GREEN, PALE] }, () => {
      const top = 2.72 + list.length * 0.02;
      S.turned('plain', 0, 0, lite ? [[0.04, 0], [0.04, top]] : [[0.11, 0], [0.11, 0.08], [0.05, 0.14], [0.05, 0.5], [0.04, 0.54], [0.04, top], [0.065, top + 0.02], [0.05, top + 0.1], [0, top + 0.14]], lite ? 5 : 10, GREEN);
      list.forEach(([id, way], k) => {
        // (a finger's cell points left: turned so its tip goes the way it should)
        const along = S.n(1, 0, 0), dir = way ? [S.tx * way, S.tz * way] : [-S.nx, -S.nz], a = Math.atan2(dir[0] * S.nx + dir[1] * S.nz, dir[0] * along[0] + dir[1] * along[2]);
        const T = S.sub(0, 0, 0, -a), it = I[id], y = top - 0.24 - k * 0.25;
        // (from this side it points right: the back of the cell)
        T.cell(it, 0.03, 0.03 + it.w, y, y + it.h, -0.02, { key: 'stall', back: true });
        T.quad('stall', [0.03 + it.w, y, 0.02], [0.03, y, 0.02], [0.03, y + it.h, 0.02], [0.03 + it.w, y + it.h, 0.02], [0, 0, 1], WHITE, 1, [it.uv[0], it.uv[1], it.uv[2], it.uv[1], it.uv[2], it.uv[3], it.uv[0], it.uv[3]]);
      });
    }, [0.08, 0.08, 2.6]);
    standsRound(ctx, S.x, S.z, 1.05, 2, 3.1);
    ctx.things.push([S.x, S.z, 1.05]);
    ctx.world.occ.markCircle(S.x, S.z, 0.5, 2);
  }
}

/** The electricity company's grey-green cabinets, backs to the houses' party walls, on a concrete foot. */
const CABINETS = [[340, -1], [506, 1], [646, -1], [806, 1], [934, -1], [1490, 1], [1600, -1], [1704, 1], [1822, -1], [2010, 1], [2230, -1], [2440, 1], [2520, -1], [2740, 1], [3130, 1]];
function cabinets(ctx, F) {
  const { world, lite } = ctx, I = ctx.stall.items;
  for (const [at, sg] of CABINETS) {
    // (at a party wall, where there is one near)
    const b = ctx.built.filter((h) => h.sg === sg).map((h) => h.lot.s0).sort((p, q) => Math.abs(p - at) - Math.abs(q - at))[0];
    const s = b !== undefined && Math.abs(b - at) < 16 ? b : at;
    const S = [0, 1.2, -1.2, 2.4, -2.4, 5, -5, 8, -8].map((o) => {
      const i = ctx.track.indexAt(wrap(s + o, F.L));
      return F.stand(s + o, sg, F.depth(i, sg) - 0.5);
    }).find((q) => F.free(q, 0.4, 0) && F.depth(q.i, sg) > 2.1 && F.depth(q.i, sg) < 7 && !F.mouthAt(q.s - 1.5, sg) && !F.mouthAt(q.s + 1.5, sg));
    if (!S) continue;
    ctx.solidsQuiet(() => {
      S.box('plain', -0.52, 0.52, 0, 0.14, -0.27, 0.25, PLINTH, 'flrt');
      S.cell(I.cab, -0.475, 0.475, 0.14, 1.34, 0.2, { key: 'stall' });
      S.box('plain', -0.475, 0.475, 0.14, 1.34, -0.24, 0.198, CAB, 'klr');
      S.box('plain', -0.51, 0.51, 1.34, 1.39, -0.27, 0.24, CAB, 'fklrtb', 1.08);
      if (!lite) S.box('plain', -0.475, 0.475, 1.39, 1.42, -0.2, 0.16, CAB, 'fklrt', 1.12);
    });
    world.solids?.offer(S.x, S.z, 0.52, 0.27, S.ry, 0, 1.6, false, 'metal');
    world.occ.markCircle(S.x, S.z, 0.65, 2);
    ctx.things.push([S.x, S.z, 0.6]);
  }
}

const LETTERS = [[322, -1], [892, 1], [1712, -1], [2388, 1], [3052, -1]];
function letterBoxes(ctx, F) {
  const { lite } = ctx, it = ctx.stall.items.letters;
  for (const [at, sg] of LETTERS) {
    const S = [0, 1.5, -1.5, 3, -3, 5, -5, 7, -7].map((o) => F.stand(at + o, sg, 0.55)).find((q) => F.free(q, 0.35, 1));
    if (!S) continue;
    F.loose(S, { kind: 'box', mat: 'metal', strength: 4, mass: 0.2, colors: [RED, C('#f2c021')] }, () => {
      const w = 0.23, d = 0.2, y0 = 0.42, y1 = y0 + it.h;
      S.box('plain', -0.12, 0.12, 0, y0, -0.1, 0.1, C('#55585a'), 'fklr');
      for (const back of [false, true]) S.cell(it, -w, w, y0, y1, back ? -d : d, { key: 'stall', back });
      S.box('plain', -w, w, y0, y1, -d, d, RED, 'lrb');
      // (its rounded top)
      const n = lite ? 3 : 7;
      for (let k = 0; k < n; k++) {
        const p = [k, k + 1].map((v) => (v / n) * Math.PI), P = p.map((a) => [-Math.cos(a) * d, Math.sin(a) * 0.13]);
        S.quad('plain', [-w, y1 + P[0][1], P[0][0]], [w, y1 + P[0][1], P[0][0]], [w, y1 + P[1][1], P[1][0]], [-w, y1 + P[1][1], P[1][0]], [0, Math.sin((p[0] + p[1]) / 2), -Math.cos((p[0] + p[1]) / 2)], RED);
        for (const e of [-1, 1]) S.quad('plain', [e * w, y1, 0], [e * w, y1 + P[0][1], P[0][0]], [e * w, y1 + P[1][1], P[1][0]], [e * w, y1, 0], [e, 0, 0], RED, 0.94);
      }
    }, [0.24, 0.21, 1.3]);
    ctx.world.occ.markCircle(S.x, S.z, 0.6, 2);
  }
}

/** Pipe railings along the kerb where the street has them: [from, to, side, colour]. */
const RAILS = [[2088, 2140, 1, GREEN], [2262, 2280, 1, STEEL]];
function rails(ctx, F) {
  const { world, lite } = ctx;
  for (const [a, b, sg, col] of RAILS) {
    const n = Math.round((b - a) / 1.6);
    let last = null;
    for (let k = 0; k <= n; k++) {
      const S = F.stand(a + ((b - a) * k) / n, sg, 0.2);
      if (F.mouthAt(S.s, sg) || F.mouthAt(S.s - 1, sg) || F.mouthAt(S.s + 1, sg)) {
        last = null;
        continue;
      }
      ctx.solidsQuiet(() => {
        S.turned('plain', 0, 0, [[0.028, 0], [0.028, 0.96]], lite ? 4 : 7, col);
        if (last) for (const y of [0.42, 0.94]) {
          const p = last.p(0, y, 0), q = S.p(0, y, 0), o = S.p(0, 0, 0), v = (P) => [(P[0] - o[0]) * S.rx + (P[2] - o[2]) * S.rz, P[1] - o[1], (P[0] - o[0]) * S.nx + (P[2] - o[2]) * S.nz];
          S.tube('plain', [v(p), v(q)], 0.026, col, lite ? 4 : 7);
        }
      });
      if (last) {
        world.solids?.offer((last.x + S.x) / 2, (last.z + S.z) / 2, Math.hypot(S.x - last.x, S.z - last.z) / 2, 0.05, S.ry, 0.2, 1.2, false, 'metal');
        world.occ.markCircle((last.x + S.x) / 2, (last.z + S.z) / 2, 0.5, 2);
      }
      last = S;
    }
  }
}

// ------------------------------------------------------------------ whoever is walking by

/** How many metres of footpath to a walker, by street. */
const BUSY = { neon: 8, finish: 13, old: 26, mangkon: 24, hardware: 34, trees: 34, tail: 34, traimit: 34 };
/**
 * People walking up and down the footpath, behind the stalls and clear of the shops, each on a
 * straight stretch of their own with nothing and nobody standing in it. After the stalls.
 */
export function walkers(ctx) {
  const { track } = ctx, F = footpath(ctx), { L } = F, rnd = mulberry32(6262);
  const near = (list, x, z, r) => list.some((p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < (r + (p[2] || 0)) ** 2);
  const standing = ctx.crowd.spots.map(([x, z]) => [x, z, 0.24]), taken = [];
  // (a stall's own ground: its length and its cook's, the kerb's half of the footpath)
  const stalls = (ctx.stallSpots || []).map((p) => [p.s, p.sg]);
  for (const sg of [-1, 1]) {
    let s = 3;
    while (s < L - 4) {
      const every = BUSY[streetAt(track, track.indexAt(s))];
      if (!every) {
        s += 6;
        continue;
      }
      const l = 6 + rnd() * 9, m = Math.ceil(l / 0.5), room = F.depth(track.indexAt(wrap(s + l / 2, L)), sg);
      const by = stalls.some(([q, g]) => g === sg && Math.abs(q - s - l / 2) < l / 2 + 2.2);
      const lo = by ? 1.9 : 1.25, hi = Math.min(room - 0.66, 4.2);
      let ok = null;
      for (let t = 0; t < 7 && !ok && hi > lo; t++) {
        const out = lo + (hi - lo) * ((rnd() + t) / 7), A = F.stand(s, sg, out), B = F.stand(s + l, sg, out);
        let good = Math.abs(F.kerbAt(A.i, sg) - F.kerbAt(B.i, sg)) < 0.25;
        for (let k = 0; k <= m && good; k++) {
          const u = k / m, x = A.x + (B.x - A.x) * u, z = A.z + (B.z - A.z) * u, q = s + l * u;
          // (they go up one side of the line and back down the other, WALK_TURN off it)
          if (F.mouthAt(q, sg) || F.depth(track.indexAt(wrap(q, L)), sg) < out + 0.62) good = false;
          else if (near(standing, x, z, 0.44) || near(ctx.things, x, z, 0.46) || near(ctx.trees, x, z, 0.85)) good = false;
          else if (taken.some((p) => p.sg === sg && Math.abs(p.out - out) < 0.84 && q > p.a - 0.6 && q < p.b + 0.6)) good = false;
          // (the chord of a bend must not leave the footpath)
          else if (k === m >> 1) {
            const M = F.stand(q, sg, out);
            if ((M.x - x) ** 2 + (M.z - z) ** 2 > 0.09) good = false;
          }
        }
        if (good) ok = { A, B, out };
      }
      if (ok) {
        const [P, Q] = rnd() < 0.5 ? [ok.B, ok.A] : [ok.A, ok.B], w = Math.hypot(Q.x - P.x, Q.z - P.z);
        ctx.crowd.add(P.x, P.y, P.z, Math.atan2(Q.x - P.x, Q.z - P.z), 0.94 + rnd() * 0.1, { clip: rnd() < 0.3 ? 'stroll' : 'walk', walk: w, speed: 0.9 + rnd() * 0.22 });
        taken.push({ sg, out: ok.out, a: s, b: s + l });
        s += every * (0.5 + rnd());
      } else s += 1.8;
    }
  }
  ctx.walkerCount = taken.length;
}
