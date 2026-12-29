import * as THREE from 'three';
import { CROSS } from '../track/roadMesh.js';
import { mulberry32, makeCanvas, canvasTexture } from './textures.js';
import { paintWorld, RAMP_SOFT, WORLD_FX } from './materials.js';
import { LightPools } from './lightPools.js';
import { signSheet, TOWERS, BOARDS, BLADES } from './bangkokSignSheet.js';
import { Stand } from './bangkokShapes.js';
import { bar } from './bangkokKit.js';
import { clearOf } from './bangkokFronts.js';

/**
 * Yaowarat's signs (world/bangkok.js), as the street hangs them (photographs, Wikimedia Commons,
 * looked at, December 2026; every name on them is made up):
 *
 *  - the towers: a square mast of steel lattice standing off a goldsmith's or a restaurant's
 *    front, braced arms out over the footpath, and at the kerb a column of boxes, one character
 *    to a box, the shop's name across the top and its emblem over that, 6 to 20 m up, square to
 *    the road so both ways can read it;
 *  - the boards over the shops, by what each one sells; the small upright and level ones on
 *    brackets; the names of the buildings that stand alone (bangkokMarks.js: ctx.boards);
 *  - at night tubes that light a character at a time, boxes lit from within, bulbs; and what they
 *    throw on the street: pools of their own colours on the road, a tint on everything near.
 */

const C = (h) => new THREE.Color(h);
const WHITE = new THREE.Color(1, 1, 1);
const pick = (a, r) => a[Math.floor(r() * a.length)];
const STEEL = ['#8b8f8c', '#978f80', '#7f7466', '#8f9692'].map(C);
const CASE = C('#5d6265'), CASE_DARK = C('#34373a');

/**
 * What a sign's vertices carry in place of a colour: how light its paint is, which sign it is
 * (seed, 0..15) and which of its letters (0..15), and how it burns: STEADY, one letter after
 * another from the top (RUN), a slow swell, a tired flicker, or OFF.
 */
const STEADY = 0, RUN = 1, SWELL = 2, FLICKER = 3, OFF = 4;
const burn = (mode, seed = 0, k = 0, shade = 1) => ({ r: shade, g: ((seed & 15) * 16 + (k & 15)) / 255, b: mode / 4 });

/** The street lamps on side sg (props.js, env.lamps 'bangkok'): how far s is from the nearest. */
export const LAMP_EVERY = (track) => track.length / Math.round(track.length / 30);
function lampGap(track, sg, s) {
  const E = LAMP_EVERY(track), m = (((s - (sg < 0 ? 4 : 19)) % E) + E) % E;
  return Math.min(m, E - m);
}

export function buildSigns(ctx) {
  const { world, mats } = ctx;
  const sheet = (ctx.signs = signSheet(ctx.lite));
  const toon = new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, map: sheet.map, emissiveMap: sheet.emissive, emissive: 0xffffff, alphaTest: 0.5 });
  mats.sign = burning(paintWorld(toon, { paint: 0.12, grime: 0.12 }));
  mats.sign.userData.glowK = 0.92; // (over this the tubes' colours burn out to white)
  (world.windowMats ||= []).push(mats.sign);
  ctx.shadowKeys = [...(ctx.shadowKeys || []), 'sign'];
  for (const [key, map] of [['neonPool', world.mats.lightPool.map], ['spill', spillTexture()]]) {
    const m = (mats[key] = world.mats.lightPool.clone());
    m.map = map;
    m.color.setScalar(0);
    m.visible = false;
  }
  ctx.neon = [];
  // (dealt from the start each time: the same names over the shops on every visit, and for everyone)
  for (const k of Object.keys(turn)) delete turn[k];
  const T = towers(ctx);
  for (const b of ctx.built) {
    overShops(ctx, b);
    if (b.kind === 'neon' || b.kind === 'old' || b.lot.s0 > 2080 && b.lot.s0 < 2210) tubes(ctx, b);
  }
  brackets(ctx, T);
  named(ctx);
  shopLight(ctx);
  shine(ctx);
  ctx.towers = T;
}

/** The signs' own clock in the shader: what each one's vertices say of how it burns (burn). */
function burning(mat) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    base(shader, r);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform float uClock;
        float signBurn(vec2 code) {
          float q = floor(code.x * 255.0 + 0.5), k = mod(q, 16.0), sd = floor(q / 16.0), m = floor(code.y * 4.0 + 0.5);
          float on = 1.0;
          if (m > 3.5) on = 0.0;
          else if (m > 2.5) {
            // (a tube on its last legs: steady, then a second or so of stutter)
            float t = mod(uClock + sd * 1.7, 9.0);
            if (t > 7.6) on = step(0.42, fract(sin(floor(uClock * 5.0) + sd * 17.0) * 43758.5453));
          } else if (m > 1.5) on = 0.72 + 0.28 * sin(uClock * 1.5 + sd);
          else if (m > 0.5) {
            // (letter by letter from the top, all of them held, off and on once more, dark)
            float P = 8.0 + sd * 0.4, t = mod(uClock + sd * 3.1, P);
            on = step(0.35 + k * 0.4, t) * (1.0 - step(P - 1.7, t) * step(t, P - 1.25)) * (1.0 - step(P - 0.5, t));
          }
          return mix(0.05, 1.0, on);
        }
        void main() {`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.r;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n        totalEmissiveRadiance *= signBurn(vColor.gb);');
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => key() + 'Signs';
  return mat;
}

// ------------------------------------------------------------------ where the towers stand

/** [from, to, least and most between two on one side (m), how many are the big ones, and may one be dark]. */
const ZONES = [
  [3283, 3334, 14, 20, 0.7, 0],
  [9, 528, 14, 21, 0.66, 0],
  [537, 708, 34, 54, 0.2, 0.1],
  [1662, 1862, 62, 92, 0, 0.5],
  [1950, 2062, 48, 70, 0.1, 0.4],
  [2086, 2200, 15, 22, 0.5, 0],
  [2292, 2534, 56, 88, 0, 0.4],
  [2694, 2762, 30, 44, 0.3, 0.2],
  [2900, 3020, 52, 74, 0, 0.4],
];
/** What a tower may be, by what the shops under it sell. */
const SELLS = { gold: ['ele', 'drg', 'tuk', 'fish', 'nine', 'rain'], eat: ['moon', 'sea', 'noodle', 'hotel'], dry: ['tea'], med: ['herb'], gift: ['tea', 'hotel'], store: ['noodle'] };
/** The board over the shop that has that tower. */
const BOARD_OF = { ele: ['gold2', 0], tuk: ['gold2', 1], fish: ['gold2', 2], drg: ['gold2', 3], nine: ['gold2', 4], rain: ['gold2', 5], moon: ['eat2', 0], sea: ['eat2', 1], tea: ['dry2', 0], herb: ['med2', 0] };

/** How far a front stands out over the footpath, its balconies, hoods and machines (m). */
export function outOf(b) {
  const st = b.st, q = st.seed;
  switch (b.design) {
    case 'balcony': return (st.out || 1.1) + 0.16; // (a drainpipe runs down before the balconies)
    case 'band': return 0.42;
    case 'crate': return 0.48 + (q % 4) * 0.06;
    case 'arch': return 0.42;
    case 'fins': return 0.48;
    case 'clad': return 0.27;
    case 'ribbon': return 0.6 + (q % 3) * 0.1;
    case 'stucco': return 0.44;
    case 'tidy': return 0.24;
    default: return q % 3 === 0 ? 0.82 : 0.46;
  }
}
/** How far from the road's middle this house's front is, square across the road at the frame fr (the front is straight, the road bends). */
function frontDist(b, sg, fr) {
  const f = b.front, dx = fr.rx * sg, dz = fr.rz * sg, dn = dx * f.nx + dz * f.nz;
  if (Math.abs(dn) < 0.5) return b.lot.f;
  const d = ((f.x - fr.x) * f.nx + (f.z - fr.z) * f.nz) / dn;
  return Math.abs(d - b.lot.f) < 2.5 ? d : b.lot.f;
}
const wrap = (s, L) => ((s % L) + L) % L;
const between = (a, b, L) => Math.abs(((((a - b) % L) + L * 1.5) % L) - L / 2);

function frontAt(ctx, side, s, clear) {
  const L = ctx.track.length;
  for (const b of ctx.built) {
    if (b.side !== side) continue;
    const u = wrap(s - b.lot.s0, L);
    if (u > clear && u < b.lot.len - clear) return b;
  }
  return null;
}

function towers(ctx) {
  const { track } = ctx, L = track.length, out = [], uses = {}, last = {};
  const pj = {};
  const trees = (ctx.trees || []).map(([x, z]) => {
    ctx.far(x, z);
    track.project(x, z, ctx.far.i, pj);
    return [pj.s, pj.d];
  });
  let seed = 0;
  for (const side of ['L', 'R']) {
    const sg = side === 'L' ? -1 : 1, rnd = mulberry32(sg < 0 ? 71 : 172);
    for (const [a, b, lo, hi, big, dark] of ZONES) {
      let s = a + (sg < 0 ? 2 : 8) * (lo / 18) + rnd() * 3;
      while (s < b) {
        const house = frontAt(ctx, side, s, 1.0);
        const bad = !house || lampGap(track, sg, s) < 3.1 || trees.some(([p, d]) => Math.sign(d) === sg && Math.abs(d) < 14 && between(p, s, L) < 3.6);
        if (bad) {
          s += 0.8;
          continue;
        }
        const wantBig = rnd() < big;
        // (one of the trades under it, the least often seen, never the same again within sight)
        const sells = [...new Set(house.shops.flatMap((k) => SELLS[k] || []))];
        let list = sells.filter((k) => !!TOWERS[k].small !== wantBig);
        if (!list.length) list = sells.length ? sells : wantBig ? ['ele', 'fish', 'nine', 'rain', 'moon'] : ['tea', 'herb', 'noodle'];
        const cost = (k) => (uses[k] || 0) + (last[k] !== undefined && between(last[k], s, L) < 120 ? 3 : 0) + rnd() * 0.5;
        let id = list[0], best = Infinity;
        for (const k of list) {
          const c = cost(k);
          if (c < best) [id, best] = [k, c];
        }
        if (best > 4.5) {
          // (all of its own too near: another trade's upstairs)
          for (const k of Object.keys(TOWERS)) if (!!TOWERS[k].small !== wantBig) {
            const c = cost(k) + 0.6;
            if (c < best) [id, best] = [k, c];
          }
        }
        uses[id] = (uses[id] || 0) + 1;
        last[id] = s;
        const t = { s, sg, side, id, b: house, seed: seed++ & 15, off: rnd() < dark, rnd };
        tower(ctx, t);
        (house.towers ||= []).push(t);
        out.push(t);
        s += lo + rnd() * (hi - lo);
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------ one tower

/** The outline of each cut-out shape, w by h about its middle, anticlockwise from the front. */
const SHAPE = {
  disc: (w, h, r = 0.482) => Array.from({ length: 18 }, (_, k) => [Math.cos((k / 18) * Math.PI * 2) * w * r, Math.sin((k / 18) * Math.PI * 2) * h * r]),
  scallop: (w, h) => SHAPE.disc(w, h, 0.462),
  flame: (w, h) => [[0, 0.48], [-0.2, 0.3], [-0.37, 0.13], [-0.44, -0.08], [-0.42, -0.24], [-0.3, -0.38], [-0.12, -0.44], [0.12, -0.44], [0.3, -0.38], [0.42, -0.24], [0.44, -0.08], [0.37, 0.13], [0.2, 0.3]].map(([x, y]) => [x * w, y * h]),
  octagon: (w, h) => cutCorners(w, h, h * 0.3, h * 0.3),
  pointed: (w, h) => cutCorners(w, h, h * 0.24, h * 0.24),
  plaque: (w, h) => cutCorners(w * 0.965, h * 0.84, h * 0.12, h * 0.12),
};
function cutCorners(w, h, a, b) {
  const x = w / 2, y = h / 2;
  return [[x, -y + b], [x, y - b], [x - a, y], [-x + a, y], [-x, y - b], [-x, -y + b], [-x + a, -y], [x - a, -y]];
}
/** The edge of a flat shape, its points about (x, y), from z0 to z1. */
function rim(S, P, x, y, z0, z1, col) {
  P.forEach((a, i) => {
    const b = P[(i + 1) % P.length];
    S.quad('plain', [x + a[0], y + a[1], z0], [x + b[0], y + b[1], z0], [x + b[0], y + b[1], z1], [x + a[0], y + a[1], z1], [b[1] - a[1], a[0] - b[0], 0], col, 0.95);
  });
}
/** One painted face forward and one back, h deep between, its edge whatever shape it is. */
function plate(S, it, x0, x1, y0, y1, h, col, shape = null, edge = CASE) {
  S.cell(it, x0, x1, y0, y1, h / 2, { col, key: 'sign' });
  S.cell(it, x0, x1, y0, y1, -h / 2, { col, key: 'sign', back: true });
  if (shape) rim(S, SHAPE[shape](x1 - x0, y1 - y0), (x0 + x1) / 2, (y0 + y1) / 2, -h / 2, h / 2, edge);
  else S.box('plain', x0, x1, y0, y1, -h / 2, h / 2, edge, 'lrtb');
}

/** A square mast of angle iron: four legs, rings, a brace on each side between. */
function lattice(ctx, S, x, y0, y1, h, step, col, lite) {
  const P = (a, y, c) => S.p(x + a * h, y, c * h);
  const line = (p, q, w) => bar(ctx.cb, p[0], p[1], p[2], q[0], q[1], q[2], w, w, col, 'plain', false);
  const K = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [a, c] of K) line(P(a, y0, c), P(a, y1, c), 0.085);
  const n = Math.max(1, Math.round((y1 - y0) / step)), q = (y1 - y0) / n;
  for (let k = 0; k <= n; k++) {
    const y = y0 + q * k;
    K.forEach(([a, c], i) => {
      const [b, d] = K[(i + 1) % 4];
      if (!lite || k % 2 === 0) line(P(a, y, c), P(b, y, d), 0.05);
      if (k === n || (lite && i % 2)) return;
      if ((k + i) % 2) line(P(a, y, c), P(b, y + q, d), 0.042);
      else line(P(b, y, d), P(a, y + q, c), 0.042);
    });
  }
}

/** A tower: t { s, sg, id, b: the house it belongs to, seed, off }. */
function tower(ctx, t) {
  const { track, cb, world, lite } = ctx, A = ctx.signs.items;
  const { sg, id, b, seed, off } = t, rnd = mulberry32(seed * 91 + Math.round(t.s));
  const T = TOWERS[id];
  track.frameAt(t.s, fr);
  const i = track.indexAt(t.s);
  const B = (key) => cb.get(fr.x, fr.z, key);
  // (x across the road, the driver's right positive; z back towards who's coming)
  const S = new Stand(fr.x, fr.z, -fr.tx, -fr.tz, 0, B);
  const small = !!T.small, q = small ? 1.2 : 1.62, gap = small ? 0.12 : 0.16, h = small ? 0.3 : 0.42;
  const chars = [...T.han].length;
  const out = outOf(b), f = frontDist(b, sg, fr), kerb = Math.abs(track.warpD(i, CROSS.HW + CROSS.CURB));
  const dm = f - out - (b.design === 'balcony' ? 0.34 : 0.22) - h; // the mast, just clear of the balconies (and of the machines hung outside them)
  const two = !!T.double && f > 10.6;
  const wide = T.banner ? 1.8 : two ? q * 2 + 0.12 : q;
  const dc = Math.min(kerb - 0.45, dm - h - 0.3 - wide / 2); // the column's middle: over the kerb, or as near as there is room
  const H = T.banner ? A[`${id}_ban`].h : chars * q + (chars - 1) * gap;
  const y0 = (small ? 5.5 : 5.9) + rnd() * 1.1, y1 = y0 + H;
  const mode = off ? OFF : null, steady = off ? OFF : STEADY;
  const X = (d) => sg * d, span = (a, c) => (sg > 0 ? [a, c] : [-c, -a]);
  const col = pick(STEEL, rnd);
  const line = (p, r, w) => bar(cb, p[0], p[1], p[2], r[0], r[1], r[2], w, w, col, 'plain', false);
  const D = small ? 0.24 : 0.34;
  // ---- the column
  if (T.banner) {
    const [a, c] = span(dc - 0.9, dc + 0.9);
    plate(S, A[`${id}_ban`], a, c, y0, y1, D, burn(steady, seed));
  } else for (const o of two ? [-(q + 0.12) / 2, (q + 0.12) / 2] : [0]) for (let k = 0; k < chars; k++) {
    const c1 = y1 - k * (q + gap), x = X(dc) + o;
    const run = { steel: RUN, scallop: RUN, lozenge: RUN, rainbow: RUN, green: RUN, red: RUN }[T.box] ?? STEADY;
    plate(S, A[`${id}_c${k}`], x - q / 2, x + q / 2, c1 - q, c1, T.box === 'scallop' ? 0.22 : D, burn(mode ?? run, seed, k, T.box === 'rainbow' ? 0.7 : 1), // (white rings: no brighter than the coloured ones)
      T.box === 'scallop' ? 'scallop' : null, T.box === 'gilt' ? CASE_DARK : CASE);
  }
  // ---- its name across the top, the emblem over that
  const N = A[`${id}_n`], ny0 = y1 + (small ? 0.12 : 0.2), ny1 = ny0 + N.h;
  // (over the mast's head where there's no room beside it)
  const past = dc + N.w / 2 > dm - h - 0.08;
  const nr = past ? Math.min(dc + N.w / 2, f - out - 0.12) : dc + N.w / 2;
  const [n0, n1] = span(nr - N.w, nr);
  plate(S, N, n0, n1, ny0, ny1, D + 0.04, burn(steady, seed), { octagon: 'octagon', pointed: 'pointed', plaque: 'plaque' }[T.name] || null);
  let top = ny1;
  if (T.emblem) {
    const e = A[`${id}_e`], x = (n0 + n1) / 2, y = ny1 + 0.12;
    plate(S, e, x - e.w / 2, x + e.w / 2, y, y + e.h, 0.22, burn(mode ?? SWELL, seed), T.emblem[1] === 'square' ? null : T.emblem[1]);
    for (const z of [-0.06, 0.06]) line(S.p(x + z * 6, ny1 - 0.02, 0), S.p(x + z * 6, y + e.h * 0.3, 0), 0.07);
    top = y + e.h;
  }
  // ---- the pair of dragons, climbing either side
  if (T.wings) {
    const it = A.dragon;
    const room = dm - h - 0.12 - (dc + q / 2);
    for (const [e, w] of [[-1, 2.1], [1, Math.min(2.1, room)]]) {
      if (w < 1.2) continue;
      const hh = (w * it.h) / it.w, c0 = dc + e * (q / 2 + 0.04), [a, c] = span(Math.min(c0, c0 + e * w), Math.max(c0, c0 + e * w));
      const y = y1 - 0.5 - hh, look = sg * e; // (each looks out, away from the letters)
      for (const back of [false, true]) {
        const m = it.uv, uv = look > 0 !== back ? m : [m[2], m[1], m[0], m[3]];
        S.cell({ uv }, a, c, y, y + hh, back ? -0.05 : 0.05, { col: burn(mode ?? SWELL, seed + 5), key: 'sign', back });
      }
      if (!lite) for (const v of [0.24, 0.72]) line(S.p(X(dc), y + hh * v, 0), S.p(X(c0 + e * w * 0.72), y + hh * v, 0), 0.05);
    }
  }
  // ---- the mast, its arms, what ties it to the house
  const foot = Math.max(b.G + 0.4, 4.75), head = past ? ny0 + 0.02 : top + (small ? 0.3 : 0.9);
  lattice(ctx, S, X(dm), foot, head, h, lite ? 2.4 : 1.25, col, lite);
  const xe = lite ? X(dc - (two ? (q + 0.12) / 2 : 0)) : X(dc + wide / 2 + 0.044), xm = X(dm - h), Z = h * 0.55, Y = [];
  const n = T.banner ? Math.round(H / 1.9) : chars;
  for (let k = 0; k <= n; k++) Y.push(y0 - 0.06 + ((H + 0.12) * k) / n);
  for (const z of lite ? [0] : [-Z, Z]) {
    line(S.p(xe, Y[0], z), S.p(xe, lite ? ny0 + 0.3 : Y[n] + 0.1, z), 0.08);
    Y.forEach((y, k) => {
      line(S.p(xe, y, z), S.p(xm, y, z), 0.062);
      if (k < n && (!lite || k % 2 === 0)) (k % 2 ? line(S.p(xe, y, z), S.p(xm, Y[k + 1], z), 0.04) : line(S.p(xm, y, z), S.p(xe, Y[k + 1], z), 0.04));
    });
  }
  // (the boxes hang on two rails up their backs, the rails on a rung out from the frame between each two)
  if (!lite) {
    for (const o of [-0.3, 0.3]) line(S.p(X(dc) + o * q, T.banner ? y1 - 0.1 : y0 - 0.08, 0), S.p(X(dc) + o * q, ny0 + 0.3, 0), 0.07);
    for (const y of Y) line(S.p(X(T.banner ? dc + wide / 2 - 0.1 : dc - 0.33 * q), y, 0), S.p(xe, y, 0), 0.055), line(S.p(xe, y, -Z), S.p(xe, y, Z), 0.055);
  }
  // (each pair of ties goes over or under a machine on the wall behind, never through it)
  const near = (b.st.units || []).flatMap(([g, u, v]) => {
    const c = g.p(u + 0.42, 0, 0), dz = Math.abs((c[0] - fr.x) * fr.tx + (c[2] - fr.z) * fr.tz);
    return g === b.front && dz < h + 0.75 ? [v] : [];
  });
  for (let y = foot + 0.12; y < Math.min(head, b.H - 0.2); y += 3.3) {
    const v = near.find((q) => y > q - 0.12 && y < q + 0.66), yt = v === undefined ? y : v + 0.66 < Math.min(head, b.H - 0.2) ? v + 0.68 : v - 0.14;
    for (const z of [-h, h]) line(S.p(X(dm + h), yt, z), S.p(X(f + 0.24), yt, z), 0.06);
  }
  if (head > b.H + 1) for (const z of [-1, 1]) line(S.p(X(dm), head - 0.1, 0), S.p(X(f + 4), b.H + 0.2, z * 4.5), 0.025);
  // ---- nothing else may stand in it
  const c0 = Math.min(dc - wide / 2, nr - N.w), c1 = dm + h;
  const m = S.p(X((c0 + c1) / 2), 0, 0);
  world.clear?.markRect(m[0], m[2], c1 - c0, 1.4, fr.heading, y0 - 0.2, top);
  if (!off) ctx.neon.push({ x: S.p(X(dc), 0, 0)[0], y: (y0 + top) / 2, z: S.p(X(dc), 0, 0)[2], i, d: X(dc), s: t.s, c: C(T.light), k: small ? 0.55 : 1 });
}
const fr = {};

// ------------------------------------------------------------------ the boards over the shops

const SHUT = { neon: ['gold', 'gift', 'eat', 'dry'], old: ['dry', 'med', 'temple', 'hard'], tidy: ['gift', 'eat'], low: ['temple', 'hard', 'eat'], trade: ['hard', 'hard', 'hard', 'temple'], block: ['hard', 'store'] };
const turn = {};
/** The next board of a trade, in no plain order. */
const next = (list) => {
  const A = BOARDS[list], n = A.length;
  turn[list] = ((turn[list] ?? list.length) + (n > 4 ? 3 : 1)) % n;
  return A[turn[list]];
};

/** A board on a face (f: bangkokFronts.js, Face), its middle at u, at least its foot at y0, o out: no wider than W, no taller than H. */
function hang(ctx, f, it, u, y0, o, W, H, col, { deep = 0.14, wall = 0, tie = null } = {}) {
  const k = Math.min(W / it.w, H / it.h), w = it.w * k, h = it.h * k, a = u - w / 2, b = u + w / 2, y1 = y0 + h, e = 0.045;
  // (its face set in a frame that stands 2 cm proud of it: nothing behind the paint to flicker through)
  f.cell(it, a, b, y0, y1, o + deep - 0.02, col, 1, 1, 'sign');
  if (ctx.lite) f.box('plain', a, b, y0, y1, o, o + deep - 0.02, CASE_DARK, 'lrtb', 1.2);
  else {
    f.box('plain', a - e, b + e, y1, y1 + e, o, o + deep, CASE_DARK, 'flrtb', 1.2);
    f.box('plain', a - e, b + e, y0 - e, y0, o, o + deep, CASE_DARK, 'flrtb', 1.2);
    f.box('plain', a - e, a, y0, y1, o, o + deep, CASE_DARK, 'flr', 1.2);
    f.box('plain', b, b + e, y0, y1, o, o + deep, CASE_DARK, 'flr', 1.2);
  }
  // (its back)
  if (o > 0.05) f.q('plain', f.p(b + e, y0 - e, o), f.p(a - e, y0 - e, o), f.p(a - e, y1 + e, o), f.p(b + e, y1 + e, o), [0, 0, 1, 0, 1, 1, 0, 1], [-f.nx, 0, -f.nz], CASE_DARK);
  if (o > 0.05) for (const v of [a + w * 0.12, b - w * 0.12]) {
    // (its irons run in under the floor over it, where there is one)
    const y = tie !== null && tie > y0 + 0.1 && tie < y1 - 0.06 ? tie : y1 - 0.06;
    const p = f.p(v, y, wall), q = f.p(v, y, o);
    bar(ctx.cb, p[0], p[1], p[2], q[0], q[1], q[2], 0.05, 0.05, CASE, 'plain', false);
  }
  return [a, b, y1];
}

function overShops(ctx, b) {
  const { signs } = ctx, { st, G } = b, rnd = mulberry32(st.seed * 3 + 11);
  const top = Math.min(G - 0.75, 3.35), kind = b.kind;
  if (st.lot.known?.shop === 'shut' && kind === 'trade') return;
  let mine = (b.towers || []).map((t) => t.id);
  for (const F of b.faces) {
    if (!F.shops) continue;
    const { f, bays, shops, type } = F, bw = f.W / bays;
    // (a board on brackets clear of what stands out over it, a side street's wall being another design's: upperOf, bangkokFronts.js)
    const o = type !== 'side' || !['balcony', 'clad', 'arch', 'timber'].includes(b.design) ? outOf(b) - 0.02 : b.design === 'timber' ? 0.022 : 0.4;
    let k = 0;
    while (k < (type === 'side' ? Math.min(bays, 1) : bays)) {
      const shop = shops[k], shut = shop === 'shut';
      const n = k + 1 < bays && shops[k + 1] === shop && !shut && BOARDS[shop + '2'] && rnd() < 0.85 ? 2 : 1;
      let u = (k + n / 2) * bw, W = Math.min(n * bw, f.W) - 0.32;
      k += n;
      if (shut && rnd() < (kind === 'low' || kind === 'tidy' ? 0.62 : 0.24)) continue; // (no board at all)
      // (the shop under a tower has the tower's own name)
      let id = null, two = n > 1;
      const own = mine.find((t) => BOARD_OF[t] && SELLS[shop]?.includes(t));
      if (own) {
        const [l, q] = BOARD_OF[own];
        id = BOARDS[l][q];
        two = true;
        mine = mine.filter((t) => t !== own);
      } else {
        const t = shut ? pick(SHUT[kind], rnd) : shop;
        const long = BOARDS[t + '2'] && (two || (W > 3.4 && rnd() < 0.3));
        id = next(long ? t + '2' : t);
        two = !!long;
      }
      const code = burn(shut ? (rnd() < 0.8 ? OFF : STEADY) : rnd() < 0.05 ? FLICKER : STEADY, st.seed, 0, shut ? 0.86 : 1);
      // (as wide as there is room for it before the next house's walls)
      const room = clearOf(ctx, st, f, u - W / 2 - 0.05, u + W / 2 + 0.05, o, o + 0.16, top, top + 1.4, 1.3).sort((p, q) => q[1] - q[0] - p[1] + p[0])[0];
      if (!room) continue;
      u = (room[0] + room[1]) / 2;
      W = room[1] - room[0] - 0.1;
      hang(ctx, f, signs.items[id], u, top + 0.07, o, W, two ? 1.25 : 0.95, code, { tie: G - 0.2 });
    }
  }
  const f = b.front;
  // a panelled front has its name up on the panels as well
  if (b.design === 'clad' && f.W > 6 && b.H > 12) {
    const list = b.shops.includes('gold') ? 'gold2' : b.shops.includes('eat') ? 'eat2' : 'dry2';
    const it = signs.items[next(list)];
    hang(ctx, f, it, f.W / 2, b.H - 0.75, 0.24, Math.min(f.W - 1.2, 11), 1.7, burn(STEADY, st.seed));
  } else if (kind === 'neon' && b.bays > 2 && rnd() < 0.3) {
    // (some go up a second time, over the first floor's balcony)
    const shop = b.shops.find((q) => BOARDS[q + '2']), at = 0.35 + rnd() * 0.3;
    if (shop) {
      const it = signs.items[next(shop + '2')], y = G + st.S + 0.02, W = Math.min(f.W * 0.62, 8), w = it.w * Math.min(W / it.w, 1.2 / it.h);
      // (where no machine hangs on that parapet)
      const u = [at, 0.5, 0.42, 0.58, 0.35, 0.65].map((q) => Math.min(f.W - w / 2 - 0.3, Math.max(w / 2 + 0.3, f.W * q))).find((q) => !(st.units || []).some(([g, a, v]) => g === f && a < q + w / 2 + 0.1 && a + 0.84 > q - w / 2 - 0.1 && v < y + 1.3 && v + 0.58 > y - 0.1));
      if (u !== undefined) hang(ctx, f, it, u, y, outOf(b) - 0.02, W, 1.2, burn(STEADY, st.seed + 3));
    }
  }
}

// ------------------------------------------------------------------ the small ones on brackets

function brackets(ctx, T) {
  const { track, cb, signs, lite } = ctx, L = track.length, A = signs.items;
  const n = { up: 0, flat: 0, old: 0 };
  const take = (l) => A[BLADES[l][n[l]++ % BLADES[l].length]];
  for (const b of ctx.built) {
    const rnd = mulberry32(b.st.seed + 919);
    const lively = b.kind === 'neon' || (b.lot.s0 > 2080 && b.lot.s0 < 2205);
    const share = lively ? 0.62 : { old: 0.42, trade: 0.36, block: 0.2, low: 0.2, tidy: 0.14 }[b.kind] ?? 0.2;
    // (a corner house's end is cut back: its first sign hangs where its front begins)
    const cut = b.lot.end0 && b.lot.len > 6 ? 2.9 : 0.7;
    for (const at of b.lot.len > 13 ? [cut, b.lot.len * 0.55] : [cut]) {
      if (rnd() > share) continue;
      let q = at + rnd();
      // (between arches, on the pier)
      if (b.design === 'arch') q = Math.min(b.lot.len - 0.3, Math.max(0.3, (Math.round((q / b.lot.len) * b.bays) / b.bays) * b.lot.len));
      const s = wrap(b.lot.s0 + q, L);
      if (T.some((t) => t.side === b.side && between(t.s, s, L) < 2.4) || lampGap(track, b.sg, s) < 1.1) continue;
      const lvl = lively && rnd() < 0.34 && b.H > 11;
      const it = take(lvl ? 'flat' : lively ? 'up' : rnd() < 0.55 ? 'old' : 'up');
      const y0 = lvl ? 7.4 + rnd() * 1.6 : 4.75 + rnd() * 0.9;
      if (y0 + it.h > b.H + 0.4) continue;
      track.frameAt(s, fr);
      const S = new Stand(fr.x, fr.z, -fr.tx, -fr.tz, 0, (key) => cb.get(fr.x, fr.z, key));
      const out = outOf(b), f = frontDist(b, b.sg, fr);
      const d1 = f - out - 0.2, d0 = d1 - it.w, [a, c] = b.sg > 0 ? [d0, d1] : [-d1, -d0];
      const lit = lively || rnd() < 0.4;
      plate(S, it, a, c, y0, y0 + it.h, 0.16, burn(lit ? (rnd() < 0.08 ? FLICKER : STEADY) : OFF, b.st.seed), null, CASE);
      for (const y of [y0 + 0.12, y0 + it.h - 0.12]) {
        const p = S.p(b.sg * (d1 - 0.02), y, 0), q = S.p(b.sg * (f + 0.24), y, 0);
        bar(cb, p[0], p[1], p[2], q[0], q[1], q[2], 0.05, 0.05, CASE, 'plain', false);
      }
      if (!lite) {
        const p = S.p(b.sg * (d0 + 0.2), y0 + it.h, 0), q = S.p(b.sg * (f + 0.24), y0 + it.h + 0.9 + 0.2 * (0.9 / (d1 - d0)), 0);
        bar(cb, p[0], p[1], p[2], q[0], q[1], q[2], 0.025, 0.025, CASE, 'plain', false);
      }
    }
  }
}

const TUBE = ['#8a2cff', '#ff2f9a', '#1fa8ff', '#ff4a1c', '#23f0b0'].map(C);
/** Lines of tube up a front: on the blades and the panels of some, as one by the hotel has them. */
function tubes(ctx, b) {
  const { st, G, H } = b, f = b.front, rnd = mulberry32(st.seed + 4);
  const odds = b.design === 'fins' ? 0.75 : b.design === 'clad' ? 0.45 : b.design === 'crate' ? 0.22 : 0;
  if (rnd() > odds || (b.kind === 'old' && rnd() < 0.7)) return;
  const c = pick(TUBE, rnd), W = f.W, lite = ctx.lite;
  const top = b.design === 'clad' ? H + 0.8 : H - 0.2;
  // (where they run: up the end posts and every fourth blade; up the panels' joints; up the grid's fins)
  const line = [];
  if (b.design === 'fins') {
    const step = lite ? 0.62 : 0.42, m = Math.round((W - 0.5) / step);
    for (let k = 4; k < m - 2; k += 4) line.push([0.25 + (k * (W - 0.5)) / m, 0.38]);
    line.push([0.11, 0.44], [W - 0.11, 0.44]);
  } else if (b.design === 'clad') {
    const m = Math.max(2, Math.round(W / 1.7));
    for (let k = 0; k <= m; k++) line.push([0.12 + (k * (W - 0.24)) / m, 0.24]);
  } else {
    const m = Math.max(1, Math.round(W / 2)), out = 0.42 + (st.seed % 4) * 0.06;
    for (let k = 0; k <= m; k += 2) line.push([Math.min(W - 0.05, Math.max(0.05, (k * W) / m)), out + 0.03]);
  }
  for (const [u, o] of line) f.box('lamp', u - 0.025, u + 0.025, G + 1.35, top, o, o + 0.05, c, 'flrb');
  const o = b.design === 'fins' ? 0.44 : line[0][1];
  f.box('lamp', 0.1, W - 0.1, top, top + 0.05, b.design === 'fins' ? 0.38 : o, o + 0.055, c, 'ftblr');
  const p = f.p(W / 2, 0, 2.2);
  ctx.far(p[0], p[2]);
  ctx.neon.push({ x: p[0], y: (G + H) / 2, z: p[2], i: ctx.far.i, c, k: 0.45 });
}

/** The names the buildings that stand alone asked for (bangkokMarks.js: wants), each whole, in its middle. */
function named(ctx) {
  const A = ctx.signs.items;
  for (const q of ctx.boards || []) {
    const it = A['w_' + q.id];
    if (!it) continue;
    const W = q.u1 - q.u0, H = q.y1 - q.y0, k = Math.min(W / it.w, H / it.h), w = it.w * k, h = it.h * k;
    const u = (q.u0 + q.u1) / 2, y = (q.y0 + q.y1) / 2, w0 = q.st.w, o = q.o || 0.1, e = 0.05, i = o < 0.15 ? -0.01 : o; // (its frame's back: on the wall)
    w0.wall('sign', u - w / 2, u + w / 2, y - h / 2, y + h / 2, o + 0.12, burn(STEADY, 3), 1, 1, { uv: it.uv });
    // (its frame, 2 cm proud of its face)
    w0.band('plain', u - w / 2 - e, u + w / 2 + e, y + h / 2, y + h / 2 + e, i, o + 0.14, CASE_DARK, 'ftbe', 1.2);
    w0.band('plain', u - w / 2 - e, u + w / 2 + e, y - h / 2 - e, y - h / 2, i, o + 0.14, CASE_DARK, 'ftbe', 1.2);
    for (const c of [u - w / 2 - e, u + w / 2]) w0.band('plain', c, c + e, y - h / 2, y + h / 2, i, o + 0.14, CASE_DARK, 'fe', 1.2);
    const p = w0.at(u, o + 1.5);
    ctx.far(p.x, p.z);
    ctx.neon.push({ x: p.x, y, z: p.z, i: ctx.far.i, c: C(q.id === 'royal' ? '#c070ff' : q.id === 'mall' ? '#ff6a70' : q.id === 'china' ? '#ff7a4a' : '#cfe0ff'), k: 0.4 });
  }
}

// ------------------------------------------------------------------ the light they throw

let SPILL = null;
/** Light out of a shop's opening, on the ground: strongest at the sill, gone six metres out, soft at its sides. */
function spillTexture() {
  if (SPILL) return SPILL;
  const S = 128, c = makeCanvas(S, S), g = c.getContext('2d'), im = g.createImageData(S, S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const v = (j + 0.5) / S, u = Math.abs(((i + 0.5) / S) * 2 - 1); // (v: 1 at the sill, the canvas' foot)
    const soft = 0.1 + 0.5 * (1 - v), side = Math.min(1, Math.max(0, (1 - u) / soft));
    const q = Math.pow(v, 1.7) * side * side * (3 - 2 * side), k = (j * S + i) * 4;
    im.data[k] = im.data[k + 1] = im.data[k + 2] = Math.round(255 * q);
    im.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  SPILL = canvasTexture(c, { repeat: false, srgb: false });
  return SPILL;
}

const SHOP_LIGHT = { gold: '#ffbe55', eat: '#e9f2ff', dry: '#ffcf8a', gift: '#ffb7a0', med: '#e6ffd8', store: '#dff0ff', temple: '#ff7a45', hard: '#e8f2ff' };
/** The lit shops' light on the footpath before them, over the kerb and out on the road. */
function shopLight(ctx) {
  const { track, cb } = ctx, pj = {};
  for (const { f, u0, u1, shop } of ctx.lit || []) {
    const m = f.p((u0 + u1) / 2, 0, 0);
    ctx.far(m[0], m[2]);
    const i = ctx.far.i;
    track.project(m[0], m[2], i, pj);
    const j = track.indexAt(pj.s), d = Math.abs(pj.d);
    const kerb = Math.abs(track.warpD(j, CROSS.HW + CROSS.CURB)), walk = d - kerb;
    if (walk < 1 || walk > 9) continue; // (a side street's: its own ground, not here)
    // (is it the lap it faces?)
    if (Math.abs(f.nx * track.tz[j] - f.nz * track.tx[j]) < 0.8) continue;
    const c = C(SHOP_LIGHT[shop] || '#ffffff'), B = cb.get(m[0], m[2], 'spill'), far = walk + 3.2;
    const at = (o, e, y) => f.p((e < 0 ? u0 : u1) + e * o * 0.16, y, o);
    for (const [a, b, y] of [[0.04, walk - 0.36, 0.245], [walk, far, 0.03]]) {
      if (b - a < 0.2) continue;
      const v = (o) => 0.004 + 0.99 * (o / far);
      B.quad(at(b, -1, y), at(b, 1, y), at(a, 1, y), at(a, -1, y), [0, 1 - v(b), 1, 1 - v(b), 1, 1 - v(a), 0, 1 - v(a)].map((q, n) => (n % 2 ? 1 - q : q)), c, [0, 1, 0]);
    }
  }
}

/** The towers' colours in pools on the road, and a tint of whichever is nearest on all that is near the camera. */
function shine(ctx) {
  const { world, track, cb, mats, neon } = ctx;
  const chunks = { get: (x, z) => cb.get(x, z, 'neonPool') };
  for (const n of neon) {
    if (n.d === undefined) continue;
    const p = new LightPools(chunks, n.c.clone().multiplyScalar(n.k));
    const sg = Math.sign(n.d);
    track.frameAt(n.s, fr);
    p.onTrack(track, fr.x + fr.rx * (n.d - sg * 1.2), fr.z + fr.rz * (n.d - sg * 1.2), n.i, 7.5, world.pavedY, 1.9);
  }
  const glow = new THREE.Color(0, 0, 0), want = new THREE.Color();
  let k = -1;
  world.animated.push({
    update(dt, time, camera) {
      const p = world.preset;
      if (!p) return;
      const lit = WORLD_FX.uDaylight.value < 0.3 ? 1 : (p.lampGlow ?? 0) > 0.4 ? 0.35 : 0;
      if (lit !== k) {
        k = lit;
        mats.neonPool.visible = mats.spill.visible = lit > 0;
        mats.neonPool.color.setScalar(1.5 * lit);
        mats.spill.color.setScalar(2.1 * lit);
        // (the shops' glass: the bright street in it by day, hardly there once the lights are on behind it)
        mats.pane.opacity = lit === 1 ? 0.025 : lit ? 0.06 : 0.12;
        glow.setRGB(...(p.cityGlow || [0, 0, 0]));
      }
      want.setRGB(...(p.cityGlow || [0, 0, 0]));
      if (lit) for (const n of neon) {
        const x = n.x - camera.position.x, z = n.z - camera.position.z, d2 = x * x + z * z;
        if (d2 > 2500) continue;
        const w = (n.k * lit * 0.05 * (1 - d2 / 2500)) / (1 + d2 / 90);
        want.r += n.c.r * w;
        want.g += n.c.g * w;
        want.b += n.c.b * w;
      }
      glow.lerp(want, Math.min(1, dt * 5));
      WORLD_FX.uCityGlow.value.copy(glow);
    },
  });
}
