import { C, WHITE, COL } from './gurugramKit.js';

/**
 * Walls and railings along a footpath, a kind at a time (the plan's STREETS says where, `bound`):
 * posts every so many metres and what stands between them. gurugramStreet.js (bounds) lays them out.
 *
 * Gurugram's: rail (stone foot, white railing), wall (brick below, cream above), plaster, net (green
 * mesh). Delhi's: terra (the avenues' low red wall and black railing), white (a bungalow's garden
 * wall), jali (Parliament's red stone, pierced), iron (the old city's grey-green pickets).
 */
/** An upright face either side of a line along the road, y0 to y1, `t` metres to each side of it. */
export function strip(ctx, key, a, b, place, t, y0, y1, col, tile) {
  const P = [place(a, -t, y0), place(b, -t, y0), place(b, t, y0), place(a, t, y0)], up = (p) => [p[0], p[1] + y1 - y0, p[2]], L = b - a, B = ctx.cb.get(P[0][0], P[0][2], key), T = tile || 4;
  const side = (p, q, r) => {
    // (seen from the side r is not on)
    const n = [-(q[2] - p[2]), 0, q[0] - p[0]], l = Math.hypot(n[0], n[2]) || 1, f = (r[0] - p[0]) * n[0] + (r[2] - p[2]) * n[2] > 0 ? -1 : 1, uv = [a / T, y0 / T, (a + L) / T, y0 / T, (a + L) / T, y1 / T, a / T, y1 / T];
    const N = [(n[0] / l) * f, 0, (n[2] / l) * f], Q = [p, q, up(q), up(p)], w = (q[2] - p[2]) * -(y1 - y0) * N[0] + (q[0] - p[0]) * (y1 - y0) * N[2];
    if (w >= 0) B.quad(Q[0], Q[1], Q[2], Q[3], uv, col, N);
    else B.quad(Q[1], Q[0], Q[3], Q[2], [uv[2], uv[3], uv[0], uv[1], uv[6], uv[7], uv[4], uv[5]], col, N);
  };
  side(P[0], P[1], P[2]);
  side(P[3], P[2], P[1]);
  // (its top, whichever way round faces up)
  const Q = [P[0], P[1], P[2], P[3]].map(up), z = (Q[1][2] - Q[0][2]) * (Q[3][0] - Q[0][0]) - (Q[1][0] - Q[0][0]) * (Q[3][2] - Q[0][2]), o = z > 0 ? [0, 1, 2, 3] : [1, 0, 3, 2];
  B.quad(...o.map((k) => Q[k]), [0, 0, L / T, 0, L / T, (2 * t) / T, 0, (2 * t) / T], col, [0, 1, 0]);
}
/** A cut-out panel from p to q, h high (both its sides show). */
export function panel(ctx, p, q, h, it, key = 'ggCut', col = WHITE) {
  const L = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, [a, b, c, d] = it.uv;
  ctx.cb.get(p[0], p[2], key).quad(p, q, [q[0], q[1] + h, q[2]], [p[0], p[1] + h, p[2]], [a, b, c, b, c, d, a, d], col, [-(q[2] - p[2]) / L, 0, (q[0] - p[0]) / L]);
}
/** A picture on a wall's two faces, t out from its middle, y0 to y1. */
function faced(ctx, u, v, place, t, y0, y1, it, key = 'gg') {
  const [a, b, c, d] = it.uv;
  for (const e of [-1, 1]) {
    const p = place(u, e * t, y0), q = place(v, e * t, y0), r = place(u, e * (t + 1), y0), up = (P) => [P[0], P[1] + y1 - y0, P[2]], N = [r[0] - p[0], 0, r[2] - p[2]];
    const w = (q[2] - p[2]) * -1 * N[0] + (q[0] - p[0]) * N[2], B = ctx.cb.get(p[0], p[2], key);
    if (w >= 0) B.quad(p, q, up(q), up(p), [a, b, c, b, c, d, a, d], WHITE, N);
    else B.quad(q, p, up(p), up(q), [a, b, c, b, c, d, a, d], WHITE, N);
  }
}

const TERRA = C('#a9583f'), TERRA2 = C('#bd6f55'), IRON = C('#22262a'), LIME = C('#ece8dd'), MOSS = C('#7f9a8a'), GREEN = C('#1f7a4c');
const post = (key, w, h, col, cap = WHITE) => (S) => {
  S.box(key, -w, w, 0, h, -w, w, col, 'fklr');
  S.box('flood', -w - 0.05, w + 0.05, h, h + 0.09, -w - 0.05, w + 0.05, cap, 'fklrtb');
};
/** Pointed iron uprights between two rails: a phone's fewer. */
function pickets(ctx, u, v, place, y0, h, col, every = 0.16) {
  const n = Math.max(1, Math.round((v - u) / (ctx.lite ? every * 2.2 : every))), t = ctx.lite ? 0.02 : 0.013;
  for (const y of [y0 + 0.1, y0 + h - 0.2]) strip(ctx, 'plain', u, v, place, 0.022, y, y + 0.045, col, 0);
  for (let k = 0; k < n; k++) {
    const p = place(u + ((v - u) * (k + 0.5)) / n, 0, y0), q = place(v, 0, y0), l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, a = ((q[0] - p[0]) / l) * t, b = ((q[2] - p[2]) / l) * t, B = ctx.cb.get(p[0], p[2], 'plain');
    // (a flat bar, both its faces, coming to a point)
    const A = [p[0] - a, p[1], p[2] - b], D = [p[0] + a, p[1], p[2] + b], up = (P, y, f = 1) => [p[0] + (P[0] - p[0]) * f, p[1] + y, p[2] + (P[2] - p[2]) * f], N = [-b / t, 0, a / t];
    B.quad(A, D, up(D, h), up(A, h), undefined, col, N);
    B.quad(D, A, up(A, h), up(D, h), undefined, col, [-N[0], 0, -N[2]]);
    if (!ctx.lite) {
      B.quad(up(A, h, 1.7), up(D, h, 1.7), up(D, h + 0.11, 0.1), up(A, h + 0.11, 0.1), undefined, col, N);
      B.quad(up(D, h, 1.7), up(A, h, 1.7), up(A, h + 0.11, 0.1), up(D, h + 0.11, 0.1), undefined, col, [-N[0], 0, -N[2]]);
    }
  }
}

export const FENCES = {
  rail: {
    every: 4.8, post: post('stone', 0.2, 1.62, COL.off),
    fill(ctx, u, v, place, A) {
      strip(ctx, 'stone', u, v, place, 0.13, 0, 0.55, COL.off, 4.8);
      panel(ctx, place(u, 0, 0.55), place(v, 0, 0.55), 0.95, A.rail);
    },
  },
  plaster: {
    every: 4.8, bills: true, post: post('wall', 0.2, 1.9, COL.cream),
    fill(ctx, u, v, place) {
      strip(ctx, 'wall', u, v, place, 0.1, 0, 1.7, COL.cream, 0);
      strip(ctx, 'flood', u, v, place, 0.15, 1.7, 1.78, COL.off, 0);
    },
  },
  net: {
    every: 2.4, post: (S) => S.box('plain', -0.035, 0.035, 0, 1.72, -0.035, 0.035, GREEN, 'fklrt'),
    fill: (ctx, u, v, place, A) => panel(ctx, place(u, 0, 0.12), place(v, 0, 0.12), 1.5, A.fence),
  },
  wall: {
    every: 4.8, bills: true, post: (S) => S.box('wall', -0.17, 0.17, 0, 2.0, -0.17, 0.17, C('#e3cfa6'), 'fklrt'),
    fill(ctx, u, v, place) {
      strip(ctx, 'brick', u, v, place, 0.11, 0, 0.8, WHITE, 1.84);
      strip(ctx, 'wall', u, v, place, 0.1, 0.8, 1.84, C('#e8d8b4'), 0);
      strip(ctx, 'flood', u, v, place, 0.16, 1.84, 1.92, COL.off, 0);
    },
  },
  // ---- Delhi's
  terra: {
    every: 4.8, post: post('stone', 0.21, 1.66, TERRA, TERRA2),
    fill(ctx, u, v, place) {
      strip(ctx, 'stone', u, v, place, 0.14, 0, 0.62, TERRA, 4.8);
      strip(ctx, 'flood', u, v, place, 0.19, 0.62, 0.7, TERRA2, 0);
      pickets(ctx, u, v, place, 0.7, 0.86, IRON);
    },
  },
  white: {
    every: 4.8, post: post('wall', 0.21, 1.72, LIME, LIME),
    fill(ctx, u, v, place) {
      strip(ctx, 'stone', u, v, place, 0.15, 0, 0.34, C('#b98f78'), 4.8);
      strip(ctx, 'wall', u, v, place, 0.11, 0.34, 1.42, LIME, 0);
      strip(ctx, 'flood', u, v, place, 0.17, 1.42, 1.5, LIME, 0);
    },
  },
  jali: {
    every: 4.8, post: post('stone', 0.3, 2.62, TERRA, TERRA2),
    fill(ctx, u, v, place, A) {
      strip(ctx, 'stone', u, v, place, 0.2, 0, 0.8, TERRA, 4.8);
      strip(ctx, 'stone', u, v, place, 0.13, 0.8, 2.2, TERRA, 4.8);
      faced(ctx, u + 0.24, v - 0.24, place, 0.155, 0.86, 2.14, A.jali);
      strip(ctx, 'stone', u, v, place, 0.24, 2.2, 2.4, TERRA2, 4.8);
    },
  },
  iron: {
    every: 2.4, post: (S) => (S.box('stone', -0.16, 0.16, 0, 0.3, -0.16, 0.16, COL.conc, 'fklrt'), S.box('plain', -0.04, 0.04, 0.3, 1.74, -0.04, 0.04, MOSS, 'fklrt')),
    fill(ctx, u, v, place) {
      strip(ctx, 'flood', u, v, place, 0.12, 0, 0.24, COL.conc, 0);
      pickets(ctx, u, v, place, 0.24, 1.36, MOSS, 0.19);
    },
  },
};

