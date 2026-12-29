import { C, COL } from './gurugramKit.js';
import { loose } from './gurugramStreet.js';

/**
 * What stands on Delhi's footpaths besides the street kit's own kinds (gurugramThings.js, where each
 * of these is written the same way): a road's name on its plate, ice-cream carts and balloon men by
 * the lawns, the old city's cycle rickshaws with their pullers.
 */
const STEEL = C('#a9afb2'), BLK = C('#1d1e20'), DULL = C('#7d8386');
const person = (ctx, S, u, o, a, opts, y = 0) => {
  const p = S.p(u, y, o);
  ctx.crowd.add(p[0], p[1], p[2], S.ry + a, 0.95 + ((Math.abs(p[0] * 7.3 + p[2] * 3.1) % 1) * 0.09), opts);
};
function wheel(S, u, y, o, r, lite) {
  const n = lite ? 9 : 16, P = [];
  for (let k = 0; k <= n; k++) P.push([u, y + Math.cos((k / n) * Math.PI * 2) * r, o + Math.sin((k / n) * Math.PI * 2) * r]);
  S.tube('plain', P, 0.024, BLK, lite ? 3 : 5);
  for (let k = 0; k < (lite ? 2 : 5); k++) {
    const a = (k * Math.PI) / (lite ? 2 : 5), c = Math.cos(a) * r, s = Math.sin(a) * r;
    S.tube('plain', [[u, y - c, o - s], [u, y + c, o + s]], 0.007, STEEL, 3);
  }
  S.tube('plain', [[u - 0.06, y, o], [u + 0.06, y, o]], 0.04, DULL, 5);
}

/** A road's name in two scripts on a plate, read from both sides, on two posts; turned to whoever drives up. */
const plate = {
  r: 0.5, out: 3.4, top: 1.9,
  build(ctx, S, how) {
    const it = ctx.sheet.items[how.key], D = S.sub(0, 0, 0, (S.sg * Math.PI) / 2);
    if (!it) return;
    ctx.quiet(() => {
      for (const u of [-1.05, 1.05]) D.box('plain', u - 0.04, u + 0.04, 0, 1.62, -0.04, 0.04, STEEL, 'fklrt');
      D.box('plain', -1.24, 1.24, 0.7, 1.63, -0.03, 0.03, COL.white, 'fklrtb');
      for (const back of [false, true]) D.cell(it, -1.21, 1.21, 0.715, 1.615, back ? -0.045 : 0.045, { key: 'gg', back });
    });
  },
  fits: (ctx, S) => {
    // (it stands across the footpath: room for its whole width)
    const p = S.p(0, 0, 1.2), q = S.p(0, 0, -1.2);
    return !ctx.F.hit(p[0], p[2], 0.3, 1.9) && !ctx.F.crowded(p[0], p[2], 0.6) && !ctx.world.buildMask?.get(q[0], q[2]);
  },
};

const LOLLY = [C('#d62839'), C('#1e6fd9'), C('#f4b41a')];
/** An ice-cream cart: a white insulated box on three bicycle wheels, its pictures, a parasol, its man behind it and who is buying. */
const icecream = {
  r: 1.35, out: 1.7, top: 2.4, about: true,
  build(ctx, S, how, F, rnd) {
    const { lite } = ctx, trim = LOLLY[Math.floor(rnd() * 3)];
    loose(ctx, S, { kind: 'cart', mat: 'metal', strength: 3, mass: 0.16, colors: [COL.white, trim, BLK] }, () => {
      S.box('plain', -0.66, 0.66, 0.46, 1.12, -0.4, 0.4, C('#f4f1ea'), 'fklrb');
      S.box('plain', -0.7, 0.7, 1.12, 1.19, -0.44, 0.44, trim, 'fklrtb');
      for (const u of [-0.3, 0.3]) S.box('plain', u - 0.2, u + 0.2, 1.19, 1.25, -0.24, 0.24, C('#d9dcdc'), 'fklrt');
      S.box('plain', -0.67, 0.67, 0.5, 0.62, 0.4, 0.412, trim, 'f');
      // (three painted cones on its side)
      for (let k = 0; k < 3; k++) {
        const u = -0.4 + k * 0.4;
        S.quad('plain', [u - 0.055, 0.86, 0.408], [u, 0.68, 0.408], [u, 0.68, 0.408], [u + 0.055, 0.86, 0.408], [0, 0, 1], C('#c98a3f'), 1);
        S.blob('plain', [u, 0.91, 0.41], [0.075, 0.075, 0.012], [C('#f2a0b8'), C('#7a4a2c'), C('#a8d8a0')][k], { n: lite ? 6 : 10, m: 4 });
      }
      for (const u of [-0.52, 0.52]) wheel(S, u + Math.sign(u) * 0.2, 0.33, 0.05, 0.32, lite);
      S.tube('plain', [[-0.72, 0.33, 0.05], [0.72, 0.33, 0.05]], 0.02, DULL, 4);
      S.tube('plain', [[-0.45, 1.0, -0.42], [-0.45, 1.08, -0.72], [0.45, 1.08, -0.72], [0.45, 1.0, -0.42]], 0.018, STEEL, 4);
      // the parasol
      S.tube('plain', [[0.5, 1.12, -0.3], [0.5, 2.36, -0.3]], 0.02, STEEL, 5);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * 6.2832, b = ((k + 1) / 8) * 6.2832, m = (a + b) / 2, P = (t, r, y) => [0.5 + Math.sin(t) * r, y, -0.3 + Math.cos(t) * r], c = k % 2 ? trim : COL.white;
        S.quad('plain', P(a, 1.05, 2.05), P(b, 1.05, 2.05), [0.5, 2.42, -0.3], [0.5, 2.42, -0.3], [Math.sin(m) * 0.4, 0.9, Math.cos(m) * 0.4], c, 1);
        S.quad('plain', P(b, 1.05, 2.045), P(a, 1.05, 2.045), [0.5, 2.41, -0.3], [0.5, 2.41, -0.3], [0, -1, 0], c, 0.62);
        if (!lite) S.quad('plain', P(a, 1.05, 1.95), P(b, 1.05, 1.95), P(b, 1.05, 2.05), P(a, 1.05, 2.05), [Math.sin(m), 0, Math.cos(m)], c, 0.94);
      }
    }, [0.75, 0.45, 1.2]);
    person(ctx, S, -0.1, -1.0, 0, { clip: rnd() < 0.5 ? 'idle' : 'talk', work: true, body: 'man_shirt' });
    const N = 1 + Math.floor(rnd() * 2.6);
    for (let k = 0; k < N; k++) person(ctx, S, -0.55 + k * 0.72, 1.0 + rnd() * 0.12, Math.PI + (rnd() - 0.5) * 0.7, { clip: ['eat', 'talk', 'idle'][Math.floor(rnd() * 3)] });
    void F, how;
  },
};

const POP = ['#d62839', '#f4b41a', '#1e88e5', '#e86a9a', '#43a047', '#ff7a1a', '#f4f1ea', '#8e3bb8'].map(C);
/** A balloon man: his bunch on its strings, tied to the pole he holds, children's windmills under it; a family choosing. */
const balloons = {
  r: 1.0, out: 1.5, top: 3.1, about: true,
  build(ctx, S, how, F, rnd) {
    const { lite } = ctx, n = lite ? 9 : 17;
    ctx.quiet(() => {
      S.tube('plain', [[0.36, 0, 0.18], [0.36, 2.0, 0.18]], 0.018, C('#8a6238'), 5);
      for (let k = 0; k < n; k++) {
        const a = k * 2.4, h = k / n, r = 0.16 + 0.42 * Math.sin(Math.PI * (0.18 + h * 0.72)), p = [0.36 + Math.sin(a) * r, 2.05 + h * 0.95, 0.18 + Math.cos(a) * r], c = POP[(k * 3) % 8];
        S.blob('plain', p, [0.14, 0.17, 0.14], c, { n: lite ? 6 : 10, m: lite ? 4 : 7 });
        if (!lite) S.tube('plain', [[p[0], p[1] - 0.17, p[2]], [0.36, 1.62, 0.18]], 0.003, C('#e8e4da'), 3);
      }
      // the windmills, stuck in a ring of straw
      S.turned('plain', 0.36, 0.18, [[0.02, 1.14], [0.1, 1.16], [0.1, 1.36], [0.02, 1.38]], lite ? 6 : 10, C('#c9a35c'));
      for (let k = 0; k < (lite ? 3 : 6); k++) {
        const a = (k / (lite ? 3 : 6)) * 6.2832, T = S.sub(0.36 + Math.sin(a) * 0.2, 1.42, 0.18 + Math.cos(a) * 0.2, a);
        for (let q = 0; q < 4; q++) {
          const b = (q * Math.PI) / 2, x = Math.cos(b) * 0.1, y = Math.sin(b) * 0.1;
          for (const d of [1, -1]) T.quad('plain', [0, 0, d * 0.004], [x, y, d * 0.004], [x - y, y + x, d * 0.004], [x - y, y + x, d * 0.004], [0, 0, d], POP[(k + q) % 8], 1);
        }
      }
    });
    person(ctx, S, 0, 0, (rnd() - 0.5) * 0.6, { clip: 'hold', work: true, body: rnd() < 0.5 ? 'man_kurta' : 'man_shirt' });
    if (rnd() < 0.75) for (const u of [-0.45, 0.4]) person(ctx, S, u, 1.15, Math.PI + u * 0.7, { clip: u < 0 ? 'talk' : 'idle' });
    void F, how;
  },
};

const HOOD = ['#1f6f8a', '#a8322a', '#2f7a4c', '#c98a1a', '#5a3a7a'].map(C);
/** Cycle rickshaws waiting in a row at the kerb, noses to the road's way on: the hood up or folded, its puller by it or up on the saddle. n: how many. */
const rickshaw = {
  r: 1.5, out: 1.35, top: 2,
  about: true,
  build(ctx, S0, how, F, rnd) {
    const { lite } = ctx, N = how.n || 1;
    for (let k = 0; k < N; k++) {
      const Q = k ? F.stand(S0.s + k * 2.7, S0.sg, 1.35) : S0, dice = [rnd(), rnd(), rnd(), rnd()];
      if (k && (!F.flat(Q.i) || F.mouth(Q.i, Q.sg) || F.hit(Q.x, Q.z, 1.2, 2) || F.crowded(Q.x, Q.z, 1.2) || ctx.onStreet(Q.x, Q.z, 1.2))) break;
      const col = HOOD[Math.floor(dice[0] * 5)], up = dice[1] < 0.55, seat = C(['#8a1c24', '#1d3a7a', '#2a2c30'][Math.floor(dice[2] * 3)]);
      // (S: its own frame, o the way it points)
      const S = Q.sub(0, 0, 0, Q.sg < 0 ? Math.PI / 2 : -Math.PI / 2);
      Object.assign(S, { x: Q.x, z: Q.z, y: Q.y });
      loose(ctx, S, { kind: 'cart', mat: 'metal', strength: 3, mass: 0.14, colors: [col, seat, STEEL] }, () => {
        for (const u of [-0.42, 0.42]) wheel(S, u, 0.34, -0.55, 0.34, lite);
        wheel(S, 0, 0.34, 1.0, 0.34, lite);
        S.tube('plain', [[-0.46, 0.34, -0.55], [0.46, 0.34, -0.55]], 0.025, DULL, 5);
        // the bicycle's frame, bars and saddle
        for (const P of [[[0, 0.34, 1.0], [0, 0.92, 0.78]], [[0, 0.72, 0.8], [0, 0.42, 0.28], [0, 0.4, -0.5]], [[0, 0.42, 0.28], [0, 0.86, 0.16]], [[0, 0.84, 0.18], [0, 0.82, 0.78]]]) S.tube('plain', P, 0.02, C('#2a3a5a'), lite ? 3 : 5);
        S.tube('plain', [[-0.28, 0.96, 0.62], [-0.16, 1.0, 0.8], [0.16, 1.0, 0.8], [0.28, 0.96, 0.62]], 0.014, STEEL, lite ? 3 : 5);
        S.box('plain', -0.09, 0.09, 0.86, 0.93, 0.02, 0.28, BLK, 'fklrtb');
        // the passengers' bench on its springs, the footboard, mudguards
        S.box('plain', -0.42, 0.42, 0.5, 0.56, -0.86, 0.02, C('#8a6238'), 'fklrtb');
        S.box('plain', -0.44, 0.44, 0.56, 0.78, -0.9, -0.42, col, 'fklrtb');
        S.box('plain', -0.4, 0.4, 0.78, 0.88, -0.86, -0.42, seat, 'fklrt');
        S.box('plain', -0.4, 0.4, 0.88, 1.24, -0.94, -0.86, seat, 'fklrt');
        for (const u of [-0.44, 0.44]) S.box('plain', u - 0.02, u + 0.02, 0.78, 1.04, -0.9, -0.46, STEEL, 'fklrt');
        // the hood on three hoops: over the seat, or folded back behind it
        const H = (t, r) => [0, 1.06 + Math.sin(t) * r, -0.72 + Math.cos(t) * r];
        const m = up ? [0.35, 1.0, 1.65, 2.3, 2.95] : [2.35, 2.6, 2.85, 3.1];
        for (let q = 0; q + 1 < m.length; q++) {
          const a = H(m[q], 0.86), b = H(m[q + 1], 0.86), f = up ? 1 : 0.62, A = [a[0], 1.06 + (a[1] - 1.06) * f, a[2]], B = [b[0], 1.06 + (b[1] - 1.06) * f, b[2]], nr = [0, (A[1] + B[1]) / 2 - 1.06, (A[2] + B[2]) / 2 + 0.72], c = q % 2 && !lite ? col.clone().multiplyScalar(0.86) : col;
          S.quad('plain', [-0.46, A[1], A[2]], [0.46, A[1], A[2]], [0.46, B[1], B[2]], [-0.46, B[1], B[2]], nr, c, 1);
          S.quad('plain', [0.46, A[1] - 0.012, A[2]], [-0.46, A[1] - 0.012, A[2]], [-0.46, B[1] - 0.012, B[2]], [0.46, B[1] - 0.012, B[2]], nr.map((v) => -v), c, 0.6);
          for (const u of up ? [-0.46, 0.46] : []) for (const d of [1, -1]) S.quad('plain', [u, 1.06, -0.72], [u, A[1], A[2]], [u, B[1], B[2]], [u, 1.06, -0.72], [Math.sign(u) * d, 0, 0], c, 0.85);
        }
      }, [0.5, 1.1, 1.1]);
      const p = S.p(0.95, 0, 0.35);
      ctx.crowd.add(p[0], Q.y, p[2], S.ry - 1.4 + dice[3], 0.97, { clip: ['idle', 'phone', 'folded', 'talk'][Math.floor(dice[3] * 4)], work: true, body: dice[2] < 0.5 ? 'man_kurta' : 'man_shirt' });
      ctx.world.gatherings.push([Q.x, Q.z]);
    }
  },
};
export const DELHI_THINGS = { plate, icecream, balloons, rickshaw };
