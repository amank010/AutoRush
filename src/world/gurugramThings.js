import { C, WHITE, COL } from './gurugramKit.js';
import { Stand } from './bangkokShapes.js';
import { SHELTERS } from './cityPlan.js';
import { mulberry32 } from './textures.js';
import { loose, cabin } from './gurugramStreet.js';

/**
 * What stands on Gurugram's footpaths and verges, a kind at a time (gurugramPlan.js THINGS says
 * where): police booths, chai kiosks, sellers on the ground under umbrellas, handcarts, electricity
 * boxes and transformers, yellow barricades round the works. Seen in Street View and in the drive
 * of the lap, December 2026. (The direction signs: gurugramSigns.js.)
 *
 * Each: r (m, how much room it needs), out (m from the kerb), top (m), and build(ctx, S, how, F,
 * rnd): S is its frame (Stand), its middle on the footpath, facing the road; S.sg the side.
 * about: people stand round it (world.gatherings).
 */
const STEEL = C('#a9afb2'), DULL = C('#7d8386'), YEL = C('#f0b913'), BLK = C('#1d1e20'), WOOD = C('#8a6238'), WOOD2 = C('#a67c4c'), CART = [C('#2f6ea8'), C('#2f7a4c'), C('#b3382a'), C('#6b4a2c')];
const ADS = ['p_school', 'p_coach', 'p_paint', 'p_juice', 'p_home'];
/** A frame at the same place turned to whoever drives up: right of it is right of the road. */
const toDriver = (S, u = 0, o = 0) => S.sub(u, 0, o, (S.sg * Math.PI) / 2);
const person = (ctx, S, u, o, a, opts, y = 0) => {
  const p = S.p(u, y, o);
  ctx.crowd.add(p[0], p[1], p[2], S.ry + a, 0.95 + ((Math.abs(p[0] * 7.3 + p[2] * 3.1) % 1) * 0.09), opts);
};
/** A bicycle wheel's rim and spokes, standing across u, its hub at (u, y, o). */
function wheel(S, u, y, o, r, lite, col = BLK) {
  const n = lite ? 8 : 14, P = [];
  for (let k = 0; k <= n; k++) P.push([u, y + Math.cos((k / n) * Math.PI * 2) * r, o + Math.sin((k / n) * Math.PI * 2) * r]);
  S.tube('plain', P, 0.022, col, lite ? 3 : 5);
  for (let k = 0; k < (lite ? 2 : 4); k++) {
    const a = (k * Math.PI) / (lite ? 2 : 4), c = Math.cos(a) * r, s = Math.sin(a) * r;
    S.tube('plain', [[u, y - c, o - s], [u, y + c, o + s]], 0.007, STEEL, 3);
  }
  S.tube('plain', [[u - 0.05, y, o], [u + 0.05, y, o]], 0.035, DULL, 5);
}
/** A big umbrella over a seller: a pole, eight ribs, its cloth in two colours, sagging between them. */
function umbrella(S, u, o, r, y, a, b, lite) {
  S.tube('plain', [[u, 0, o], [u, y + 0.42, o]], 0.022, DULL, 5);
  const n = 8, P = (k, f, d = 0) => {
    const t = ((k + 0.5) / n) * Math.PI * 2;
    return [u + Math.sin(t) * r * f, y + 0.4 * (1 - f * f) - d, o + Math.cos(t) * r * f];
  };
  for (let k = 0; k < n; k++) {
    const col = k % 2 ? a : b, m = ((k + 1) / n) * Math.PI * 2, N = [Math.sin(m) * 0.5, 0.86, Math.cos(m) * 0.5];
    S.quad('plain', P(k, 1), P(k + 1, 1), P(k + 1, 0.5), P(k, 0.5), N, col, 1);
    S.quad('plain', P(k, 0.5), P(k + 1, 0.5), P(k, 0), P(k, 0), N, col, 1);
    S.quad('plain', P(k, 1), P(k + 1, 1), P(k + 1, 0.5), P(k, 0.5), [-N[0], -0.86, -N[2]], col, 0.6);
    S.quad('plain', P(k, 0.5), P(k + 1, 0.5), P(k, 0), P(k, 0), [-N[0], -0.86, -N[2]], col, 0.6);
    if (!lite) S.quad('plain', P(k, 1, 0.14), P(k + 1, 1, 0.14), P(k + 1, 1), P(k, 1), [Math.sin(m), 0, Math.cos(m)], col, 0.9);
  }
}
/** A ribbed sheet or a tarpaulin on four poles, from (u0, o0) to (u1, o1), its front lower than its back. */
function awning(S, u0, u1, o0, o1, y0, y1, a, b, n, key = 'plain') {
  for (let k = 0; k < n; k++) {
    const p = u0 + ((u1 - u0) * k) / n, q = u0 + ((u1 - u0) * (k + 1)) / n, col = k % 2 ? a : b;
    S.quad(key, [p, y1, o1], [q, y1, o1], [q, y0, o0], [p, y0, o0], [0, o1 - o0, y0 - y1], col, 1);
    S.quad(key, [p, y1 - 0.02, o1], [q, y1 - 0.02, o1], [q, y0 - 0.02, o0], [p, y0 - 0.02, o0], [0, -1, 0], col, 0.6);
    S.quad(key, [p, y1 - 0.17, o1], [q, y1 - 0.17, o1], [q, y1, o1], [p, y1, o1], [0, 0, 1], col, 0.95);
  }
}

// ------------------------------------------------------------------ the kinds

/** The police's booth: glass on three sides, its name over the door, a beacon, a constable by it. */
const booth = {
  r: 1.35, out: 2.55, top: 3, about: true,
  build(ctx, S, how, F) {
    const it = ctx.sheet.items.police;
    S.box('flood', -1.05, 1.05, 0, 0.14, -0.9, 0.9, COL.conc, 'fklrt');
    S.box('flood', -0.95, 0.95, 0.14, 1.0, -0.8, 0.8, C('#e9ecec'), 'fklr');
    S.box('flood', -0.965, 0.965, 0.52, 0.7, -0.815, 0.815, C('#1a3f8f'), 'fklr');
    S.box('flood', -0.965, 0.965, 0.7, 0.78, -0.815, 0.815, C('#c4161c'), 'fklr');
    S.box('curtain', -0.9, 0.9, 1.0, 1.95, -0.75, 0.75, C('#8fb0b8'), 'fklr', 0.9, [0, 0, 0.16, 0, 0.16, 0.08, 0, 0.08]);
    for (const [u, o] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1]]) S.box('flood', u * 0.92 - 0.045, u * 0.92 + 0.045, 1.0, 1.95, o * 0.77 - 0.045, o * 0.77 + 0.045, COL.white, 'fklr');
    S.box('flood', -0.95, 0.95, 1.95, 2.45, -0.8, 0.8, COL.white, 'fklr');
    S.box('flood', -1.2, 1.2, 2.45, 2.56, -1.0, 1.1, C('#1a3f8f'), 'fklrtb');
    S.cell(it, -0.79, 0.79, 1.96, 2.44, 0.83, { key: 'gg' });
    S.box('plain', -0.81, 0.81, 1.95, 2.45, 0.8, 0.825, COL.dark, 'lrtb');
    const D = toDriver(S);
    D.cell(it, -0.7, 0.7, 1.99, 2.42, 0.98, { key: 'gg' });
    D.box('plain', -0.72, 0.72, 1.97, 2.44, 0.94, 0.975, COL.dark, 'lrtb');
    S.box('lamp', -0.42, -0.04, 2.56, 2.72, -0.1, 0.1, C('#c8201a'), 'fklrt');
    S.box('lamp', 0.04, 0.42, 2.56, 2.72, -0.1, 0.1, C('#2050d8'), 'fklrt');
    person(ctx, S, S.sg * 1.75, 0.35, -S.sg * 0.35, { clip: 'atEase', body: 'police' });
    void F, how;
  },
};
/** A chai kiosk: a painted counter on wheels under a tarpaulin, its kettle, jars, packets hung in strips; whoever is drinking. */
const kiosk = {
  r: 1.5, out: 2.7, top: 2.6, about: true,
  build(ctx, S, how, F, rnd) {
    const { lite } = ctx, A = ctx.sheet.items, col = CART[Math.floor(rnd() * CART.length)], n = lite ? 6 : 10;
    loose(ctx, S, { kind: 'cart', mat: 'wood', strength: 3.4, mass: 0.18, colors: [col, WOOD, YEL] }, () => {
      // the counter: panelled, painted, on a frame over four small wheels
      S.box('plain', -0.95, 0.95, 0.3, 0.92, -0.42, 0.42, col, 'fklrb');
      for (const u of [-0.48, 0, 0.48]) S.box('plain', u - 0.015, u + 0.015, 0.34, 0.9, 0.42, 0.432, C('#ffffff'), 'flr', 0.75);
      S.box('plain', -0.99, 0.99, 0.92, 0.97, -0.46, 0.5, WOOD2, 'fklrtb');
      if (!lite) for (const u of [-0.72, 0.72]) for (const o of [-0.3, 0.3]) wheel(S, u, 0.17, o, 0.15, true);
      else for (const u of [-0.8, 0.8]) S.box('plain', u - 0.05, u + 0.05, 0, 0.3, -0.3, 0.3, BLK, 'fklr');
      // on it: the stove and its kettle, a pan of milk, glasses, jars of biscuits
      S.box('plain', 0.3, 0.86, 0.97, 1.05, -0.2, 0.24, DULL, 'fklrt');
      S.turned('plain', 0.46, 0.02, [[0.13, 1.06], [0.15, 1.12], [0.12, 1.26], [0.05, 1.3], [0, 1.32]], n, C('#8f8a80'));
      S.tube('plain', [[0.58, 1.14, 0.02], [0.68, 1.24, 0.02]], 0.02, C('#8f8a80'), 4);
      S.turned('plain', 0.74, 0.02, [[0.1, 1.06], [0.12, 1.18], [0.11, 1.18], [0, 1.15]], n, STEEL);
      for (let k = 0; k < 5; k++) {
        S.turned('plain', -0.82 + k * 0.19, -0.16, [[0.07, 0.97], [0.07, 1.17], [0.05, 1.19]], lite ? 5 : 8, [C('#c98a3a'), C('#d9b04a'), C('#a8592a'), C('#d8c08a'), C('#b3402a')][k]);
        S.turned('plain', -0.82 + k * 0.19, -0.16, [[0.055, 1.19], [0.055, 1.23], [0, 1.23]], lite ? 5 : 8, k % 2 ? C('#c22a2a') : C('#2a6ac2'));
      }
      if (!lite) for (let k = 0; k < 6; k++) S.turned('plain', -0.72 + (k % 3) * 0.09, 0.16 + Math.floor(k / 3) * 0.1, [[0.026, 0.97], [0.034, 1.06], [0, 1.03]], 6, C('#b8743c'));
      // its tarpaulin on four bamboos, the packets hung down from the front one
      for (const u of [-0.98, 0.98]) for (const o of [-0.6, 0.62]) S.tube('plain', [[u, 0, o], [u, o > 0 ? 2.1 : 2.35, o]], 0.026, WOOD, 5);
      awning(S, -1.2, 1.2, -0.75, 0.95, 2.38, 2.08, C('#1f5fae'), C('#2a72c4'), 4);
      for (let k = 0; k < (lite ? 5 : 9); k++) {
        const u = -0.86 + k * (lite ? 0.42 : 0.215);
        for (let j = 0; j < (lite ? 2 : 4); j++) S.box('plain', u - 0.055, u + 0.055, 1.86 - j * 0.15, 1.985 - j * 0.15, 0.6, 0.615, [C('#d8301f'), C('#f0c020'), C('#2a8a3a'), C('#2a56c0'), C('#e87a1a')][(k * 2 + j) % 5], 'fk');
      }
      S.box('lamp', -0.05, 0.05, 1.82, 1.94, 0.04, 0.14, C('#ffe2a0'), 'fklrb');
      S.tube('plain', [[0, 1.93, 0.09], [0, 2.25, 0.09]], 0.012, BLK, 3);
    }, [1.0, 0.5, 1.0]);
    // its name along the tarpaulin's edge, the prices on the counter's front
    S.cell(A[how.board || 'b_chai'], -1.0, 1.0, 2.1, 2.1 + (2.0 * 1.05) / 4.6, 0.99, { key: 'gg' });
    S.box('plain', -1.02, 1.02, 2.08, 2.57, 0.95, 0.985, COL.dark, 'klrtb');
    S.cell(A.menu, -0.4, 0.4, 0.33, 0.9, 0.44, { key: 'gg' });
    person(ctx, S, 0.35, -0.82, 0, { clip: 'cook', work: true, female: false });
    const N = 2 + Math.floor(rnd() * 2.4);
    for (let k = 0; k < N; k++) person(ctx, S, -1.0 + k * 0.72 + rnd() * 0.2, 1.05 + rnd() * 0.12, Math.PI + (rnd() - 0.5) * 0.9, { clip: ['eat', 'talk', 'phone', 'idle'][Math.floor(rnd() * 4)] });
    // a stool or two beside it, somebody on one
    const Q = S.sub(-S.sg * 1.5, 0, 0.1), pc = [C('#2a6ac2'), C('#c22a2a'), C('#e8e4da')][Math.floor(rnd() * 3)];
    loose(ctx, Q, { kind: 'stool', mat: 'plastic', strength: 0.8, mass: 0.01, colors: [pc] }, () => Q.turned('plain', 0, 0, [[0.2, 0], [0.165, 0.39], [0.18, 0.39], [0.175, 0.44], [0, 0.44]], 4, pc, { sq: 0.5 }), [0.15, 0.15, 0.42]);
    if (rnd() < 0.75) person(ctx, Q, 0, 0, S.sg * 0.9, { clip: 'chai' });
    void F;
  },
};
/** Somebody selling off a sheet on the ground: covers, caps, toys in rows, an umbrella over them. */
const seller = {
  r: 1.25, out: 2.85, top: 2.5, about: true,
  build(ctx, S, how, F, rnd) {
    const { lite } = ctx, P = [C('#d8301f'), C('#f0c020'), C('#2a8a3a'), C('#2a56c0'), C('#e87a1a'), C('#e8e6e0'), C('#1d1e22'), C('#c23a8a')];
    S.box('plain', -0.95, 0.95, 0, 0.018, -0.4, 0.75, rnd() < 0.5 ? C('#2a62b0') : C('#e8b020'), 'fklrt');
    // (the goods have dice of their own: a phone lays out fewer, and whoever stands before them must be the same)
    const nx = lite ? 5 : 9, nz = lite ? 3 : 4, goods = mulberry32(Math.floor(rnd() * 1e6));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const u = -0.8 + (1.6 * i) / (nx - 1), o = -0.25 + (0.86 * j) / (nz - 1), h = 0.04 + goods() * 0.07, w = (lite ? 0.13 : 0.075), c = P[Math.floor(goods() * P.length)];
      if (goods() < 0.86) S.box('plain', u - w, u + w, 0.018, 0.018 + h, o - 0.09, o + 0.09, c, 'fklrt');
    }
    umbrella(S, -0.3, -0.55, 1.15, 1.95, P[Math.floor(rnd() * 3)], rnd() < 0.5 ? C('#e8e6e0') : C('#2a56c0'), lite);
    person(ctx, S, 0.15, -0.72, 0, { clip: 'sit', work: true, female: false });
    for (let k = 0; k < 1 + Math.floor(rnd() * 2); k++) person(ctx, S, -0.4 + k * 0.75, 1.15, Math.PI + (rnd() - 0.5) * 0.6, { clip: rnd() < 0.5 ? 'idle' : 'talk' });
    void F, how;
  },
};
/** A flat handcart: planks on two big wheels, its shafts resting on the ground, a load roped on. */
const handcart = {
  r: 1.45, out: 2.7, top: 1.8, about: true,
  build(ctx, S, how, F, rnd) {
    const { lite } = ctx, load = how.load || ['cartons', 'sacks', 'pipes', 'none'][Math.floor(rnd() * 4)];
    loose(ctx, S, { kind: 'cart', mat: 'wood', strength: 3, mass: 0.15, colors: [WOOD, WOOD2, C('#c8a878')] }, () => {
      const tip = (u) => 0.72 - u * 0.09;
      for (let k = 0; k < (lite ? 3 : 6); k++) {
        const n = lite ? 3 : 6, o0 = -0.5 + k / n, o1 = -0.5 + (k + 0.93) / n;
        S.quad('plain', [-1.05, tip(-1.05), o1], [1.05, tip(1.05), o1], [1.05, tip(1.05), o0], [-1.05, tip(-1.05), o0], [0, 1, 0], k % 2 ? WOOD : WOOD2);
        S.quad('plain', [-1.05, tip(-1.05) - 0.05, o1], [1.05, tip(1.05) - 0.05, o1], [1.05, tip(1.05) - 0.05, o0], [-1.05, tip(-1.05) - 0.05, o0], [0, -1, 0], WOOD, 0.6);
      }
      for (const o of [-0.52, 0.52]) {
        S.tube('plain', [[-1.1, tip(-1.1) - 0.03, o], [1.1, tip(1.1) - 0.03, o], [2.0, 0.42, o * 0.82]], 0.035, WOOD, 4);
        wheel(S.sub(0, 0, 0, Math.PI / 2), o, 0.36, -0.15, 0.35, lite);
      }
      S.tube('plain', [[2.0, 0.42, -0.43], [2.0, 0.42, 0.43]], 0.028, WOOD, 4);
      for (const o of [-0.4, 0.4]) S.tube('plain', [[0.86, tip(0.86) - 0.06, o], [0.92, 0, o]], 0.03, WOOD, 4);
      const y = (u) => tip(u) + 0.005;
      if (load === 'cartons') for (const [u, o, w, h, d, z] of [[-0.62, -0.2, 0.3, 0.36, 0.24, 0], [-0.02, -0.18, 0.26, 0.3, 0.26, 0], [-0.55, 0.28, 0.28, 0.32, 0.18, 0], [0.55, 0, 0.26, 0.42, 0.34, 0], [-0.35, 0, 0.3, 0.3, 0.26, 0.36]]) {
        S.box('plain', u - w, u + w, y(u) + z - 0.04, y(u) + z + h, o - d, o + d, C('#b98d5a'), 'fklrt');
        S.box('plain', u - 0.03, u + 0.03, y(u) + z - 0.03, y(u) + z + h + 0.002, o - d - 0.003, o + d + 0.003, C('#d8c094'), 'fkt');
      } else if (load === 'sacks') for (const [u, o, z] of [[-0.6, -0.2, 0], [-0.6, 0.24, 0], [0.05, -0.22, 0], [0.05, 0.22, 0], [0.62, 0, 0], [-0.28, 0, 0.27]]) S.blob('plain', [u, y(u) + z + 0.14, o], [0.34, 0.17, 0.23], C('#d8ccae'), { n: lite ? 6 : 9, m: lite ? 4 : 5 });
      else if (load === 'pipes') for (let k = 0; k < 7; k++) S.tube('plain', [[-1.5, y(-1.05) + 0.08 + (k > 3 ? 0.12 : 0), -0.3 + (k % 4) * 0.17 + (k > 3 ? 0.08 : 0)], [1.45, y(1.05) + 0.1 + (k > 3 ? 0.12 : 0), -0.3 + (k % 4) * 0.17 + (k > 3 ? 0.08 : 0)]], 0.055, k % 3 ? C('#d8dcdc') : C('#3a6aa8'), lite ? 5 : 8);
    }, [1.1, 0.55, 1.0]);
    if (rnd() < 0.7) person(ctx, S, -0.2 + rnd() * 0.6, -0.95, Math.PI * rnd(), { clip: rnd() < 0.5 ? 'phone' : 'folded', female: false, work: true });
    void F;
  },
};
/** The electricity board's box: grey-green doors with louvres, a danger plate, on a plinth. */
const cabinet = {
  r: 0.85, out: 3.55, top: 1.7,
  build(ctx, S) {
    const c = C('#7f8f86');
    S.box('flood', -0.72, 0.72, 0, 0.18, -0.32, 0.32, COL.conc, 'fklrt');
    S.box('plain', -0.65, 0.65, 0.18, 1.42, -0.25, 0.25, c, 'fklr');
    S.box('plain', -0.7, 0.7, 1.42, 1.48, -0.31, 0.31, c, 'fklrtb');
    for (const u of [-0.33, 0.33]) {
      S.box('plain', u - 0.29, u + 0.29, 0.24, 1.36, 0.25, 0.265, c, 'flrt', 1.08);
      if (!ctx.lite) for (let k = 0; k < 5; k++) S.box('plain', u - 0.18, u + 0.18, 0.4 + k * 0.05, 0.42 + k * 0.05, 0.265, 0.28, COL.dark, 'ftb');
      S.box('plain', u + (u > 0 ? -0.24 : 0.22), u + (u > 0 ? -0.22 : 0.24), 0.74, 0.88, 0.265, 0.3, STEEL, 'fklrtb');
    }
    S.box('plain', 0.2, 0.44, 1.02, 1.24, 0.265, 0.272, YEL, 'f');
    S.quad('plain', [0.33, 1.05, 0.274], [0.36, 1.13, 0.274], [0.34, 1.21, 0.274], [0.28, 1.12, 0.274], [0, 0, 1], C('#c4161c'));
  },
};
/** Yellow barricades side by side along the kerb: a painted sheet in a tube frame on two splayed feet. */
const barricade = {
  r: 1.3, out: 0.75, top: 1.4,
  build(ctx, S, how, F, rnd) {
    const it = ctx.sheet.items.bar_work, n = how.n || 3, D = how.across ? toDriver(S) : S;
    for (let k = 0; k < n; k++) {
      const B = D.sub((k - (n - 1) / 2) * 2.16, 0, (rnd() - 0.5) * 0.16, (rnd() - 0.5) * 0.2);
      loose(ctx, B, { kind: 'sign', mat: 'barricade', strength: 2.4, mass: 0.05, colors: [YEL, BLK] }, () => {
        B.cell(it, -0.92, 0.92, 0.32, 1.16, 0.022, { key: 'gg' });
        B.cell(it, -0.92, 0.92, 0.32, 1.16, -0.022, { key: 'gg', back: true });
        for (const u of [-0.96, 0.96]) {
          B.tube('plain', [[u, 0.05, 0], [u, 1.22, 0]], 0.026, YEL, 5);
          B.tube('plain', [[u, 0.03, -0.32], [u, 0.12, 0], [u, 0.03, 0.32]], 0.024, YEL, 4);
        }
        for (const y of [0.29, 1.2]) B.tube('plain', [[-0.96, y, 0], [0.96, y, 0]], 0.024, YEL, 5);
      }, [0.98, 0.1, 1.2]);
    }
  },
};
/** The works beside the road: earth, sand and a stack of bricks, a green net along them. */
const works = {
  r: 2.6, out: 6.6, top: 2, about: true,
  build(ctx, S, how, F, rnd) {
    const { lite } = ctx, y = -0.32;
    S.blob('dust', [-1.1, y, -0.2], [2.0, 1.15, 1.35], C('#d8c8b0'), { n: lite ? 8 : 14, m: lite ? 4 : 8, tile: 5 });
    S.blob('dust', [0.4, y, 0.5], [1.3, 0.72, 1.0], C('#fff1d8'), { n: lite ? 8 : 12, m: lite ? 4 : 6, tile: 5 });
    const uv = (w, h) => [0, 0, w / 1.84, 0, w / 1.84, h / 1.84, 0, h / 1.84];
    for (const [u, o, h] of [[2.0, -0.4, 0.95], [2.0, 0.5, 0.6]]) S.box('brick', u - 0.6, u + 0.6, y, y + h, o - 0.4, o + 0.4, WHITE, 'fklrt', 1, uv(1.2, h));
    for (let k = 0; k < (lite ? 2 : 5); k++) S.tube('plain', [[-2.4 + k * 0.1, y + 0.08 + k * 0.02, 1.35 + k * 0.05], [2.0 + k * 0.06, y + 0.09 + k * 0.02, 1.62 - k * 0.05]], 0.03, C('#8a4a2c'), 4);
    person(ctx, S, 0.9, 1.6, rnd() * 6, { clip: 'talk', female: false, work: true, color: C('#e8a01a') }, -0.1);
    void F, how;
  },
};
/** A concrete trough of plants: leaves and a few flowers. */
const planter = {
  r: 0.95, out: 3.5, top: 1.4,
  build(ctx, S, how, F, rnd) {
    const { lite } = ctx;
    S.box('stone', -0.8, 0.8, 0, 0.5, -0.3, 0.3, COL.off, 'fklr');
    S.box('flood', -0.85, 0.85, 0.5, 0.57, -0.35, 0.35, WHITE, 'fklrtb');
    for (const u of [-0.5, 0, 0.5]) S.blob(rnd() < 0.35 ? 'bloom' : 'hedge', [u, 0.72 + rnd() * 0.06, 0], [0.34, 0.3 + rnd() * 0.08, 0.3], WHITE, { n: lite ? 6 : 9, m: lite ? 4 : 6, tile: 1.6 });
    void F, how;
  },
};
/** Two poles with the transformer between them on its platform: its fins, bushings, the danger board, the wires up. */
const transformer = {
  r: 1.9, out: 5.6, top: 9,
  build(ctx, S, how) {
    const { lite } = ctx, y = -0.3, G = C('#b9b4a8'), T = C('#7c8a90');
    for (const u of [-1.25, 1.25]) {
      S.box('flood', u - 0.13, u + 0.13, y, 8.6, -0.1, 0.1, G, 'fklrt');
      ctx.world.solids?.pole(S.p(u, 0, 0)[0], S.p(u, 0, 0)[2], 0.4);
    }
    for (const [a, h] of [[2.3, 0.14], [4.7, 0.1], [6.6, 0.1], [8.2, 0.12]]) for (const o of [-0.16, 0.1]) S.box('plain', -1.6, 1.6, a, a + h, o, o + 0.06, STEEL, 'fkltrb');
    // the tank, its cooling fins, three bushings, the conservator on top
    S.box('plain', -0.55, 0.55, 2.44, 3.45, -0.36, 0.36, T, 'fklrt');
    for (let k = 0; k < (lite ? 5 : 9); k++) {
      const u = -0.48 + (0.96 * k) / (lite ? 4 : 8);
      S.box('plain', u - 0.02, u + 0.02, 2.52, 3.3, 0.36, 0.56, T, 'flrtb', 0.9);
      S.box('plain', u - 0.02, u + 0.02, 2.52, 3.3, -0.56, -0.36, T, 'klrtb', 0.9);
    }
    S.tube('plain', [[-0.5, 3.72, 0.05], [0.35, 3.72, 0.05]], 0.15, T, lite ? 6 : 10);
    for (const u of [-0.32, 0, 0.32]) {
      S.turned('plain', u, -0.2, [[0.05, 3.45], [0.07, 3.5], [0.04, 3.55], [0.07, 3.6], [0.04, 3.65], [0.06, 3.7], [0.02, 3.78]], lite ? 5 : 8, C('#6b3a22'));
      S.tube('plain', [[u, 3.78, -0.2], [u * 1.6, 5.2, 0], [u * 2.6, 6.75, 0]], 0.012, BLK, 3);
      S.turned('plain', u * 2.6, 0, [[0.06, 6.7], [0.08, 6.78], [0.05, 6.84], [0.07, 6.9], [0.02, 6.96]], lite ? 5 : 8, C('#6b3a22'));
      S.tube('plain', [[u * 2.6, 6.96, 0], [u * 3.4, 8.36, 0]], 0.012, BLK, 3);
      S.turned('plain', u * 3.4, 0, [[0.06, 8.32], [0.08, 8.4], [0.05, 8.46], [0.07, 8.52], [0.02, 8.58]], lite ? 5 : 8, C('#6b3a22'));
    }
    S.box('plain', 0.75, 1.1, 1.5, 1.95, 0.1, 0.12, YEL, 'fk');
    S.quad('plain', [0.92, 1.56, 0.122], [0.98, 1.72, 0.122], [0.94, 1.88, 0.122], [0.86, 1.7, 0.122], [0, 0, 1], C('#c4161c'));
    // (a mesh fence round its foot)
    const it = ctx.sheet.items.fence, [a, b, c, d] = it.uv, uv = [a, b, c, b, c, d, a, d];
    for (const [p, q] of [[[-1.8, 0.9], [1.8, 0.9]], [[1.8, 0.9], [1.8, -0.9]], [[-1.8, -0.9], [-1.8, 0.9]]]) S.quad('ggCut', [p[0], y, p[1]], [q[0], y, q[1]], [q[0], y + 1.6, q[1]], [p[0], y + 1.6, p[1]], [q[1] - p[1] ? Math.sign(p[0]) : 0, 0, q[1] - p[1] ? 0 : 1], WHITE, 0.9, uv);
    void how;
  },
};
/** A lit poster in a frame on a plinth at the back of the footpath, one to each way along it. */
const poster = {
  r: 0.85, out: 3.6, top: 3,
  build(ctx, S, how, F, rnd) {
    const D = toDriver(S), A = ctx.sheet.items, k = Math.floor(rnd() * ADS.length), w = 0.62, h = (w * 2 * 2.6) / 1.7;
    D.box('stone', -0.72, 0.72, 0, 0.42, -0.2, 0.2, COL.off, 'fklrt');
    D.box('plain', -0.7, 0.7, 0.42, 0.52 + h + 0.12, -0.11, 0.11, COL.dark, 'fklrt');
    D.cell(A[ADS[k]], -w, w, 0.5, 0.5 + h, 0.145, { key: 'gg' });
    D.cell(A[ADS[(k + 2) % ADS.length]], -w, w, 0.5, 0.5 + h, -0.145, { key: 'gg', back: true });
    void F, how;
  },
};
/** A company's name on a slab of stone in its lawn, a low hedge round its foot. */
const slab = {
  r: 1.9, out: 6.4, top: 2,
  build(ctx, S, how) {
    const it = ctx.sheet.items[how.name || 'l_vayu'], y = -0.32, w = 1.55, h = Math.min(0.5, (w * 1.7 * it.h) / it.w), W = (h * it.w) / it.h / 2;
    S.box('stone', -w, w, y, 1.32, -0.18, 0.18, how.pale ? COL.off : C('#5b5f63'), 'fklr', 1, [0, 0, 0.65, 0, 0.65, 0.34, 0, 0.34]);
    S.box('flood', -w - 0.05, w + 0.05, 1.32, 1.4, -0.23, 0.23, COL.white, 'fklrt');
    S.cell(it, -W, W, 0.72 - h / 2, 0.72 + h / 2, 0.215, { key: 'ggCut' });
    S.box('hedge', -w - 0.3, w + 0.3, y, 0.22, 0.24, 0.72, WHITE, 'fklrt', 1, [0, 0, 2.3, 0, 2.3, 0.34, 0, 0.34]);
  },
};
/** Concrete benches, back to back with the road, under the trees. */
const bench = {
  r: 1.0, out: 3.35, top: 1.2, about: true,
  build(ctx, S, how, F, rnd) {
    for (const u of [-0.55, 0.55]) S.box('flood', u - 0.08, u + 0.08, 0, 0.38, -0.2, 0.2, COL.conc, 'fklr');
    S.box('flood', -0.85, 0.85, 0.38, 0.45, -0.24, 0.24, COL.off, 'fklrtb');
    for (const u of [-0.6, 0.6]) S.box('flood', u - 0.05, u + 0.05, 0.45, 0.72, -0.25, -0.19, COL.conc, 'fklr');
    S.box('flood', -0.85, 0.85, 0.64, 0.9, -0.27, -0.2, COL.off, 'fklrtb');
    if (rnd() < 0.6) person(ctx, S, -0.35, -0.02, 0, { clip: 'seat' });
    void F, how;
  },
};
/** The guard's cabin by itself: at a car park's or a site's way in. */
const guard = {
  r: 1.1, out: 5.6, top: 2.5, about: true,
  build(ctx, S) {
    cabin(ctx, S.sub(0, -0.2, 0));
    person(ctx, S, 1.15, 0.5, 0.2, { clip: 'atEase', body: 'man_shirt', color: C('#39465e'), bottom: C('#22262f'), work: true }, -0.1);
  },
};
/** The name of the stop standing at `at`, the k-th of the lap: the plan lists them in their order, or each with where it is. */
function stopName({ track }, at, k) {
  const all = SHELTERS[track.layout.id] || [], off = (r) => Math.abs(track.deltaS(r[0], at.s));
  return Array.isArray(all[0]) ? all.reduce((p, q) => (off(q) < off(p) ? q : p))[1] : all[k];
}
const ON_BACK = [['ad_chai', 'ad_phone'], ['ad_wed', 'ad_villa']], ON_END = [['p_juice', 'p_home'], ['p_school', 'p_paint']], BUS_BLUE = C('#14509e');
/**
 * A bus shelter, the k-th of the lap. Where it stands, what an auto runs into and who waits in front of
 * it are streetProps.js's; this is what it looks like: the city's steel kind. Posts along its back run
 * up and forward under a roof that rises to the road; lit advertisements between them, a slatted bench
 * under each, the routes in the bay left open; its end towards the race open too, the flag on its front
 * post there, a lit poster right across the far end; the stop's name along the front.
 */
export function shelter(ctx, at, k) {
  const { lite } = ctx, A = ctx.sheet.items, key = stopName(ctx, at, k);
  const S = new Stand(at.x, at.z, Math.sin(at.ry), Math.cos(at.ry), at.y, (m) => ctx.cb.get(at.x, at.z, m));
  const on = -at.side, hx = at.L / 2, hd = at.D / 2, y0 = 0.1, back = -hd + 0.16, n = lite ? 5 : 9;
  const turned = (u, o) => S.sub(u, 0, o, (at.side * Math.PI) / 2); // (a frame turned to whoever drives up)
  // the floor: a slab, warning studs along its edge
  S.box('flood', -hx - 0.1, hx + 0.1, -0.05, y0, -hd, hd - 0.36, COL.conc, 'klrt');
  S.box('flood', -hx - 0.1, hx + 0.1, -0.05, y0, hd - 0.36, hd, YEL, 'flrt', 0.95);
  // the posts, each one bent forward into its arm
  const posts = [-hx + 0.35, -hx / 3, hx / 3, hx - 0.35];
  for (const u of posts) {
    S.tube('plain', [[u, y0, back], [u, 2.42, back], [u, 2.66, back + 0.1], [u, 2.82, back + 0.42], [u, 2.96, back + 1.15], [u, 3.05, hd + 0.2]], (t) => 0.07 - 0.03 * Math.max(0, t - 0.3), STEEL, n);
    S.turned('plain', u, back, [[0.15, y0], [0.15, y0 + 0.03], [0.08, y0 + 0.05]], lite ? 6 : 10, DULL);
  }
  for (const u of [-hx + 0.1, hx - 0.1]) S.tube('plain', [[u, y0, hd - 0.14], [u, 3.08, hd - 0.14]], 0.045, STEEL, n);
  // the roof: a thin sheet, rising to the road, its edge folded down all round
  const R = [[-hd - 0.08, 2.8], [-0.55, 2.97], [0.25, 3.08], [0.95, 3.15], [hd + 0.36, 3.19]], w = hx + 0.22;
  for (let j = 0; j + 1 < R.length; j++) {
    const [o0, a0] = R[j], [o1, a1] = R[j + 1];
    S.quad('flood', [-w, a0 + 0.06, o0], [w, a0 + 0.06, o0], [w, a1 + 0.06, o1], [-w, a1 + 0.06, o1], [0, o1 - o0, a0 - a1], COL.white);
    S.quad('flood', [-w, a0, o0], [w, a0, o0], [w, a1, o1], [-w, a1, o1], [0, -1, 0], COL.white, 0.72);
    for (const e of [-1, 1]) S.quad('flood', [e * w, a0, o0], [e * w, a1, o1], [e * w, a1 + 0.06, o1], [e * w, a0 + 0.06, o0], [e, 0, 0], STEEL);
  }
  S.box('flood', -w, w, 2.76, 2.88, -hd - 0.14, -hd - 0.08, STEEL, 'fklrtb');
  if (!lite) for (const [o, y] of [[-0.3, 2.95], [0.72, 3.08]]) S.tube('plain', [[-w + 0.06, y, o], [w - 0.06, y, o]], 0.028, STEEL, 5);
  for (const u of [-hx * 0.52, hx * 0.52]) S.box('lamp', u - 1.5, u + 1.5, 2.93, 2.97, 0.1, 0.19, WHITE, 'fklrb');
  // the front: a band along it with the stop's name
  const f = hd + 0.36;
  S.box('flood', -w, w, 2.8, 3.27, f, f + 0.07, BUS_BLUE, 'fklrtb');
  S.box('plain', -w - 0.01, w + 0.01, 2.76, 2.8, f - 0.01, f + 0.09, STEEL, 'fklrb');
  if (A[key]) S.cell(A[key], -2.1, 2.1, 2.815, 3.255, f + 0.1, { key: 'gg' });
  // the back: a lit advertisement in each end bay, a slatted bench below it
  const mid = (posts[2] + posts[3]) / 2, W = (posts[3] - posts[2]) / 2 - 0.11, H = W / 2;
  [-1, 1].forEach((e, j) => {
    const u = e * mid;
    S.box('plain', u - W - 0.05, u + W + 0.05, 1.62 - H - 0.07, 1.62 + H + 0.07, back - 0.08, back + 0.08, COL.dark, 'fklrtb');
    S.cell(A[ON_BACK[k % 2][j]], u - W, u + W, 1.62 - H, 1.62 + H, back + 0.115, { key: 'gg' });
    for (const o of lite ? [back + 0.44] : [back + 0.28, back + 0.44, back + 0.6]) S.box('plain', u - W, u + W, y0 + 0.4, y0 + 0.45, o - (lite ? 0.23 : 0.065), o + (lite ? 0.23 : 0.065), STEEL, lite ? 'flrt' : 'fklrt');
    for (const v of [-0.72, 0.72]) S.box('plain', u + v * W - 0.035, u + v * W + 0.035, y0, y0 + 0.4, back + 0.2, back + 0.66, DULL, 'fklr');
  });
  // the open bay: two rails, the routes on them
  for (const y of [0.98, 2.06]) S.tube('plain', [[posts[1], y, back], [posts[2], y, back]], 0.028, STEEL, lite ? 4 : 6);
  S.box('plain', -0.66, 0.66, 1.0, 2.04, back + 0.02, back + 0.07, COL.grey, 'fklrtb');
  S.cell(A.bus_map, -0.62, 0.62, 1.045, 1.995, back + 0.1, { key: 'gg' });
  // the far end: a lit poster across it, for the race and for whoever comes back the other way
  const D = turned(on * (hx - 0.1), -0.14), P = ON_END[k % 2];
  D.box('plain', -0.68, 0.68, 0.34, 2.3, -0.09, 0.09, COL.dark, 'fklrtb');
  for (const u of [-0.6, 0.6]) D.box('plain', u - 0.05, u + 0.05, y0, 0.34, -0.06, 0.06, STEEL, 'fklr');
  D.cell(A[P[0]], -0.6, 0.6, 0.4, 2.24, 0.125, { key: 'gg' });
  D.cell(A[P[1]], -0.6, 0.6, 0.4, 2.24, -0.125, { key: 'gg', back: true });
  // the near end: the flag on the front post
  const G = turned(-on * (hx - 0.1), hd - 0.14);
  G.box('plain', -0.33, 0.33, 1.74, 2.68, 0.045, 0.075, STEEL, 'fklrtb');
  G.cell(A.bus_flag, -0.31, 0.31, 1.76, 2.66, 0.105, { key: 'gg' });
  // two of them have found a seat
  person(ctx, S, -on * (mid + 0.3), back + 0.42, 0.12, { clip: 'seat' }, y0);
  person(ctx, S, on * (mid - 0.5), back + 0.42, -0.1, { clip: 'seat' }, y0);
}
export const FURNITURE = { booth, kiosk, seller, handcart, cabinet, barricade, works, planter, transformer, poster, slab, bench, guard };
