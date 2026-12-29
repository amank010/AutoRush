import { CROSS } from '../track/roadMesh.js';
import { Stand } from './bangkokShapes.js';
import { C, COL } from './gurugramKit.js';
import { loose } from './gurugramStreet.js';
import { SIGNS } from './cityPlan.js';

/**
 * Gurugram's direction signs, as they stand along these very roads (Street View and two drives of
 * them, one by day and one by night, looked at in December 2026):
 *  - the mast: three steel tubes standing together, tied by plates, their tops bent in to a collar,
 *    one pipe on up behind the board; the board's near end over it, the rest out over the lanes, a
 *    strut under it; on the footpath, or in the median's hedge before a turn to the right;
 *  - the portal: such a mast either side of the road and a frame of two pipes between them, round at
 *    its corners, the boards hung on it (on a flyover's parapets, one pipe up from each);
 *  - the post board: a small tall one at a fork, KEEP LEFT FOR over its arrow.
 * (The boards on the foot bridges are gurugramBig.js's.) One before each real junction, and every
 * arrow the way a road there really goes: gurugramPlan.js SIGNS and the layouts' gantries say which.
 */
const STEEL = C('#b3b9bb'), BACK = C('#c5cacc'), DULL = C('#858c8f'), POST = C('#2b2e31');
const TOP = 5.05; // m: a mast's collar
const FOOT = 5.42; // m over the road: the boards' lower edge
/** A frame turned to whoever drives up: right of it is right of the road. */
const toDriver = (S) => S.sub(0, 0, 0, (S.sg * Math.PI) / 2);

/** The three tubes, their plates and the collar, at (u, 0); the pipe over them up to y1. */
function mast(S, u, y1, lite) {
  const R = 0.3, n = lite ? 5 : 9, bend = lite ? 3 : 5, A = [0, 1, 2].map((k) => (k * 2 * Math.PI) / 3 + 0.5);
  for (const a of A) {
    const P = [[u + Math.sin(a) * R, 0.1, Math.cos(a) * R]];
    for (let k = 0; k <= bend; k++) {
      const t = (k / bend) * Math.PI * 0.5, r = R * Math.cos(t);
      P.push([u + Math.sin(a) * r, TOP - 0.42 + 0.42 * Math.sin(t), Math.cos(a) * r]);
    }
    S.tube('plain', P, 0.085, STEEL, n);
  }
  // the plates between each two of them
  const w = R * Math.sin(Math.PI / 3) - 0.05;
  for (let k = 0; k < 3; k++) {
    const m = (A[k] + A[(k + 1) % 3]) / 2 + (k === 2 ? Math.PI : 0), Q = S.sub(u + Math.sin(m) * R * 0.5, 0, Math.cos(m) * R * 0.5, m);
    for (const y of lite ? [1.6, 3.5] : [0.85, 1.85, 2.85, 3.85]) Q.box('plain', -w, w, y, y + 0.17, -0.012, 0.012, DULL, 'fktb');
  }
  S.box('flood', u - 0.55, u + 0.55, -0.05, 0.1, -0.55, 0.55, COL.conc, 'fklrt');
  S.turned('plain', u, 0, [[0.21, TOP - 0.06], [0.21, TOP + 0.03], [0.125, TOP + 0.1], [0.125, y1]], lite ? 6 : 10, STEEL);
}
/** A board, its near corner at (u0, y0), its face at o: the folded edge, two rails across its back. */
function board(ctx, S, key, u0, y0, o) {
  const it = ctx.sheet.items[key], u1 = u0 + it.w, y1 = y0 + it.h;
  S.cell(it, u0, u1, y0, y1, o, { key: 'gg' });
  S.box('plain', u0 - 0.025, u1 + 0.025, y0 - 0.025, y1 + 0.025, o - 0.07, o - 0.012, BACK, 'klrtb');
  for (const y of [y0 + it.h * 0.27, y0 + it.h * 0.78]) S.box('plain', u0 + 0.12, u1 - 0.12, y - 0.05, y + 0.05, o - 0.12, o - 0.07, DULL, ctx.lite ? 'k' : 'ktb');
  return it;
}
/** No tree through it, nothing else hung there: along u0..u1 of the frame, y0 to y1 high. */
function keep(ctx, S, u0, u1, y0, y1) {
  const { solids, clear } = ctx.world, m = S.p((u0 + u1) / 2, 0, 0);
  clear?.markRect(m[0], m[2], u1 - u0, 0.9, S.ry, y0, y1);
  for (let u = u0; u <= u1; u += 1.6) {
    const p = S.p(u, 0, 0);
    solids?.pole(p[0], p[2], 0.6);
  }
}
const solid = (ctx, S, u, r) => {
  const p = S.p(u, 0, 0);
  ctx.world.solids?.offer(p[0], p[2], r, r, S.ry, S.y, S.y + 5, false, 'pole');
  ctx.things.push([p[0], p[2], r + 0.15]);
};

// ------------------------------------------------------------------ the mast, the post board

/** In the median's hedge at s: a frame as on a footpath on the right, its board out over the lanes left of it. */
function median(ctx, F, s) {
  const { track } = ctx, i = F.idx(s), p = F.p(s, CROSS.medianCentre), S = new Stand(p.x, p.z, p.tz, -p.tx, track.y[i] + 0.24, (key) => ctx.cb.get(p.x, p.z, key));
  return Object.assign(S, { s, i, sg: 1, mid: true });
}
/** Can the mast stand at S, its board free of the lamps, the stations and all else that hangs over the road? */
function clearFor(ctx, S, F, w) {
  const { world, track } = ctx, e = -S.sg, D = toDriver(S);
  if (S.mid ? !track.divided[S.i] || track.medianCut?.[S.i] || track.medianClear?.[S.i] || F.crossing(S.s, 1.4) : F.far(S.i, S.sg)) return false;
  if (F.hit(S.x, S.z, 0.7, 5, !S.mid)) return false;
  for (let u = 0.6; u < w; u += 0.8) {
    const p = D.p(e * u, 0, 0);
    if (world.clear?.blocked(p[0], p[2], 4.9, 7.6, 1.2) || world.solids?.poleNear(p[0], p[2], 0.9)) return false;
  }
  return true;
}
function mastSign(ctx, S, key) {
  const D = toDriver(S), { lite } = ctx, it = ctx.sheet.items[key], e = -S.sg, y0 = FOOT - S.y + ctx.track.y[S.i], far = it.w - 0.34;
  mast(D, 0, y0 + it.h - 0.3, lite);
  // two pipes out from it along the board's back, and the strut
  for (const y of [y0 + it.h * 0.27, y0 + it.h * 0.78]) D.tube('plain', [[0, y, 0], [e * (far - 0.5), y, 0]], 0.07, STEEL, lite ? 5 : 8);
  D.tube('plain', [[e * 0.2, TOP - 0.75, 0], [e * 1.45, y0 + 0.12, 0]], 0.055, STEEL, lite ? 4 : 7);
  board(ctx, D, key, e > 0 ? -0.34 : -far, y0, 0.2);
  solid(ctx, D, 0, 0.38);
  keep(ctx, D, e > 0 ? 0 : -far, e > 0 ? far : 0, 5, 7.6);
  (ctx.masts ||= []).push([S.s, S.sg]); // (gurugramStreet.js: no footpath tree just before it)
}
/** The small one at a fork: knocked flat by whatever reaches it. */
function postSign(ctx, S, key) {
  const D = toDriver(S), it = ctx.sheet.items[key], w = it.w / 2, y = 1.95;
  loose(ctx, D, { kind: 'sign', mat: 'sheet', strength: 2.4, mass: 0.05, colors: [C('#1a56b4'), C('#f5b81a'), POST] }, () => {
    for (let k = 0; k < 6; k++) D.box('plain', -0.045, 0.045, (y * k) / 6, (y * (k + 1)) / 6, -0.045, 0.045, k % 2 ? COL.white : POST, 'fklr');
    D.box('plain', -0.04, 0.04, y, y + it.h - 0.1, -0.045, 0.02, POST, 'klr');
    board(ctx, D, key, -w, y, 0.1);
  }, [w, 0.12, y + it.h]);
}

// ------------------------------------------------------------------ the portal

/** Over the whole carriageway at s, footpath to footpath (or to the median): its boards side by side. */
function portal(ctx, F, s, keys) {
  const { track } = ctx, i = F.idx(s), up = !!track.elevated[i], p = F.p(s, 0);
  const S = new Stand(p.x, p.z, -p.tx, -p.tz, track.y[i], (key) => ctx.cb.get(p.x, p.z, key));
  const side = up ? CROSS.HW + 0.42 : CROSS.walkEnd - 1.2;
  frame(ctx, S, -side, !up && track.divided[i] ? CROSS.medianCentre : side, [-CROSS.HW, CROSS.HW], keys, up);
}
/**
 * One over a road that leaves the lap (gurugramRoads.js), v m along it: over the carriageway that
 * goes out from here, seen past the race's barriers by whoever comes up to the turn.
 */
export function gate(ctx, R, [v, k, keys]) {
  const q = R.at(v, 0), S = new Stand(q[0], q[2], -q[3], -q[4], 0, (key) => ctx.cb.get(q[0], q[2], key)), b = R.bands[k], side = (n) => R.bands[n] && (R.bands[n].kind === 'cw' ? null : R.bands[n]);
  const L = side(k - 1), M = side(k + 1), mid = (w, e) => (!w ? (e < 0 ? b.a - 1 : b.b + 1) : w.kind === 'median' ? (w.a + w.b) / 2 : e < 0 ? b.a - 1.1 : b.b + 1.1);
  frame(ctx, S, mid(L, -1), mid(M, 1), [b.a, b.b], keys, false);
}
/** The frame itself: legs at uL and uR, the boards shared out over the lanes between a and b. */
function frame(ctx, S, uL, uR, [a, b], keys, up) {
  const { lite } = ctx, n = lite ? 6 : 10;
  const low = FOOT + 0.36, high = FOOT + 1.42, r = 0.42, bend = lite ? 2 : 4;
  for (const u of [uL, uR]) {
    if (up) {
      S.box('plain', u - 0.24, u + 0.24, 0.9, 1.04, -0.24, 0.24, DULL, 'fklrt');
      S.tube('plain', [[u, 1, 0], [u, high - r, 0]], 0.125, STEEL, n);
    } else {
      const M = S.sub(0, 0.22, 0);
      mast(M, u, high - r - 0.22, lite);
      solid(ctx, M, u, 0.38);
    }
  }
  // the frame: up, round the corner, across and down again; a second pipe under it, ties between
  const P = [[uL, high - r, 0]];
  for (const [u, a0, a1] of [[uL + r, Math.PI, Math.PI / 2], [uR - r, Math.PI / 2, 0]]) for (let k = 0; k <= bend; k++) {
    const q = a0 + ((a1 - a0) * k) / bend;
    P.push([u + Math.cos(q) * r, high - r + Math.sin(q) * r, 0]);
  }
  P.push([uR, high - r, 0]);
  S.tube('plain', P, 0.105, STEEL, n);
  S.tube('plain', [[uL, low, 0], [uR, low, 0]], 0.09, STEEL, n);
  const m = Math.round((uR - uL) / 2);
  for (let k = 1; k < m; k++) {
    const u = uL + ((uR - uL) * k) / m;
    S.tube('plain', [[u, low, 0], [u, high, 0]], 0.045, STEEL, lite ? 4 : 6);
  }
  // the boards: over the middle of the lanes, or shared out across them
  const W = keys.map((k) => ctx.sheet.items[k].w), all = W.reduce((x, y) => x + y, 0), gap = keys.length > 1 ? Math.min(1.6, (b - a - all) / (keys.length - 1)) : 0;
  let u = (a + b - all - gap * (keys.length - 1)) / 2;
  keys.forEach((key, k) => {
    board(ctx, S, key, u, FOOT, 0.24);
    u += W[k] + gap;
  });
  keep(ctx, S, uL, uR, 5, 7.6);
}

/** All of them. */
export function signs(ctx, F) {
  const { track } = ctx;
  // (a portal's legs stand on the footpath: clear of a bus shelter there, a little further on or back)
  const inStop = (s) => (ctx.world.shelters || []).some((q) => track.inRange(s, q.s - q.L / 2 - 1.5, q.s + q.L / 2 + 1.5));
  for (const g of track.layout.decor?.gantries || []) {
    const s = track.wrapS(track.cpS[g.cp] + g.off), o = [0, 2, -2, 4, -4, 6, -6, 8].find((k) => !inStop(track.wrapS(s + k))) || 0;
    if (g.boards?.length) portal(ctx, F, track.wrapS(s + o), g.boards);
  }
  for (const [s, sg, kind, key] of SIGNS[track.layout.id] || []) {
    const small = kind === 'post', r = small ? 0.75 : 0.7, w = ctx.sheet.items[key].w;
    const out = (q) => F.flat(q.i) && !F.mouth(q.i, sg) && !F.mouth(F.idx(q.s + r), sg) && !F.mouth(F.idx(q.s - r), sg) && !ctx.onStreet(q.x, q.z, r) && !F.crowded(q.x, q.z, r + 0.3);
    const S = [0, 1.5, -1.5, 3, -3, 5, -5, 8, -8, 11, -11].map((o) => (sg ? F.stand(s + o, sg, small ? 1.15 : 1.75) : median(ctx, F, track.wrapS(s + o)))).find((q) => (q.mid || out(q)) && (small ? !F.hit(q.x, q.z, r, 4) : clearFor(ctx, q, F, w)));
    if (!S) (ctx.missed ||= []).push([`sign ${key}`, Math.round(s), sg]);
    else if (small) postSign(ctx, S, key);
    else mastSign(ctx, S, key);
  }
}
