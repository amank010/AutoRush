import * as THREE from 'three';
import { CROSS } from '../track/roadMesh.js';
import { Stand } from './bangkokShapes.js';
import { addSignQuad } from './signs.js';
import { at } from './bangkok.js';
import { C, WHITE, COL, freeRing, take } from './gurugramKit.js';
import { BIG } from './cityPlan.js';

/**
 * The big things that cross Gurugram's roads or stride beside them, set down before the buildings
 * (which give way to them): the footbridges over Cyber City's road, their sides hung with
 * advertisements under a pergola of bougainvillea; the expressway's steel ones, a ribbed roof on
 * trusses; the toll plaza's canopies; the power line's lattice towers. As Street View and the drive
 * of the lap have them (December 2026).
 *
 * A bridge's frame: its middle over the lap's, facing whoever drives up: u metres to the right
 * across the road, o back towards them, y up.
 */
const STEEL = C('#aeb4b7'), BLUE = C('#5f8fae'), RED = C('#b3282a'), YEL = C('#f2bd16'), BLACK = C('#1d1e20');
const wrap = (s, L) => ((s % L) + L) % L;

/** late: what gives way to the buildings (the power line), after they stand. */
export function bigPieces(ctx, late = false) {
  const list = BIG[ctx.track.layout.id] || [];
  ctx.decks ||= []; // (where people cross: [x0, z0, x1, z1, y])
  ctx.wires ||= []; // (pairs of points)
  for (const [kind, ...a] of list) {
    if (late !== (kind === 'pylons')) continue;
    if (kind === 'planted' || kind === 'truss') footbridge(ctx, kind, ...a);
    else if (kind === 'toll') toll(ctx, ...a);
    else if (kind === 'pylons') pylons(ctx, ...a);
    else if (kind === 'canopy') tollCanopy(ctx, ...a);
  }
}
/**
 * What of it passes over the expressway beside the lap, marked before the expressway's own lamps go
 * up (World.buildTrack): they keep out from under it.
 */
export function markBig(world) {
  const { track } = world, H = track.layout.highway;
  if (!H) return;
  for (const [kind, s, how = {}] of BIG[track.layout.id] || []) {
    if (kind !== 'truss' || !how.across) continue;
    const p = at(track, wrap(s, track.length), how.across / 2, {});
    world.clear.markRect(p.x, p.z, how.across, 5, Math.atan2(p.tx, p.tz), 5.85, 12);
  }
}
/** All the lines strung so far, one mesh (called last). */
export function strungWires(ctx) {
  if (!ctx.wires?.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(ctx.wires.flat(), 3));
  const mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x24252a, fog: true, transparent: true, opacity: 0.82 }));
  mesh.name = 'gurugram:wires';
  mesh.matrixAutoUpdate = false;
  return mesh;
}
/** A line from a to b, hanging `sag` in the middle, in n pieces. */
export function string(ctx, a, b, sag, n = 6) {
  let last = a;
  for (let k = 1; k <= n; k++) {
    const t = k / n, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    ctx.wires.push([...last, ...p]);
    last = p;
  }
}

/** A box with its picture laid by the metre on every face (leaves, brick, slabs). */
export function tiled(S, key, x0, x1, y0, y1, z0, z1, T, col = WHITE, faces = 'fklrt', k = 1) {
  const uv = (w, h) => [0, 0, w / T, 0, w / T, h / T, 0, h / T], w = x1 - x0, h = y1 - y0, d = z1 - z0;
  for (const f of faces) S.box(key, x0, x1, y0, y1, z0, z1, col, f, k, f === 'f' || f === 'k' ? uv(w, h) : f === 'l' || f === 'r' ? uv(d, h) : uv(w, d));
}

// ------------------------------------------------------------------ footbridges

/** Bougainvillea, from none in flower to all of it (gurugramMats.js). */
export const FLOWER = ['hedge', 'sprig', 'bloom'];
const LEG = C('#cbc5b8'); // (its legs: bare concrete; lit like a landmark's front they glowed white at night)
const HB = 1.35; // m: half the deck's width
const DECK_Y = 6.55, STEP = 0.166, TREAD = 0.29, REST = 1.4, WIDE = 2.3;
const RUN = (Math.round((DECK_Y - 0.2) / STEP) - 1) * TREAD + REST;
/** A stair down along the road from the deck's end: u its middle, from o0 on (way: towards the driver or away). */
function stair(ctx, S, u, o0, way, roofed) {
  const { lite } = ctx, n = Math.round((DECK_Y - 0.2) / STEP), h = WIDE / 2, half = n >> 1;
  const Z = (o) => o0 + way * o, z = (a, b) => (way > 0 ? [Z(a), Z(b)] : [Z(b), Z(a)]);
  let o = 0, y = DECK_Y;
  const rise = (DECK_Y - 0.2) / n, front = way > 0 ? 'f' : 'k', line = [[0, DECK_Y]];
  for (let k = 0; k < n; k++) {
    const d = k === half ? REST : TREAD;
    y -= rise;
    const [a, b] = z(o, o + d);
    if (!lite || k % 2 === 0 || k === half) S.box('wall', u - h, u + h, y - (lite ? 0.33 : 0.2), y, a, lite && k !== half ? b + 0.29 * way * (way > 0 ? 1 : 0) : b, COL.conc, front + 't');
    if (k === half) line.push([o, y], [o + d, y]);
    o += d;
  }
  line.push([o, 0.2]);
  // its two sides: a string of concrete under the steps, a railing over it
  const slope = line;
  for (const e of [-1, 1]) for (let k = 0; k + 1 < slope.length; k++) {
    const [a, ya] = slope[k], [b, yb] = slope[k + 1], x = u + e * (h + 0.07);
    for (const f of [e, -e]) S.quad('wall', [x + f * 0.07, ya - 0.42, Z(a)], [x + f * 0.07, Math.max(0, yb - 0.42), Z(b)], [x + f * 0.07, yb + 0.12, Z(b)], [x + f * 0.07, ya + 0.12, Z(a)], [f, 0, 0], COL.off, f === e ? 0.92 : 0.8);
    S.quad('wall', [x - 0.07, ya + 0.12, Z(a)], [x + 0.07, ya + 0.12, Z(a)], [x + 0.07, yb + 0.12, Z(b)], [x - 0.07, yb + 0.12, Z(b)], [0, 1, 0], COL.off);
    S.tube('plain', [[x, ya + 1.08, Z(a)], [x, yb + 1.08, Z(b)]], 0.035, STEEL, lite ? 4 : 6);
    if (!lite) S.tube('plain', [[x, ya + 0.62, Z(a)], [x, yb + 0.62, Z(b)]], 0.022, STEEL, 4);
    const m = Math.max(1, Math.round((b - a) / 1.45));
    for (let j = 0; j <= m; j++) {
      const f = j / m, q = Z(a + (b - a) * f), yy = ya + (yb - ya) * f;
      S.box('plain', x - 0.03, x + 0.03, yy, yy + 1.08, q - 0.03, q + 0.03, STEEL, 'fklr');
      if (roofed && j % 2 === 0) S.box('plain', x - 0.045, x + 0.045, yy + 1.08, yy + 2.45, q - 0.045, q + 0.045, STEEL, 'fklr');
    }
    // (under the steps)
    if (e > 0) S.quad('wall', [u - h, ya - 0.42, Z(a)], [u + h, ya - 0.42, Z(a)], [u + h, Math.max(0, yb - 0.42), Z(b)], [u - h, Math.max(0, yb - 0.42), Z(b)], [0, -1, 0], COL.conc, 0.6);
    if (roofed && e > 0) {
      S.quad('plain', [u - h - 0.35, ya + 2.47, Z(a)], [u + h + 0.35, ya + 2.47, Z(a)], [u + h + 0.35, yb + 2.47, Z(b)], [u - h - 0.35, yb + 2.47, Z(b)], [0, 1, 0], roofed);
      S.quad('plain', [u - h - 0.35, ya + 2.43, Z(a)], [u + h + 0.35, ya + 2.43, Z(a)], [u + h + 0.35, yb + 2.43, Z(b)], [u - h - 0.35, yb + 2.43, Z(b)], [0, -1, 0], roofed, 0.6);
    }
  }
  // the landing's post
  const [a, ya] = slope[1], [b] = slope[2], q = Z((a + b) / 2);
  S.box('wall', u - 0.3, u + 0.3, 0, ya - 0.4, q - 0.3, q + 0.3, COL.conc, 'fklr');
}
/**
 * The roads' own direction boards on a bridge (how.sign to whoever drives up; how.back on its other
 * face, over the other carriageway or the lap's other leg `X` m across), their lower edge at y0.
 * Returns where each is: [{ e: the face, u0, u1 }].
 */
function guides(ctx, S, how, X, y0) {
  const A = ctx.sheet.items, HW = CROSS.HW, out = [];
  for (const [key, e, u] of [[how.sign, 1, -HW * 0.3], [how.back, -1, X ? X + HW * 0.3 : (CROSS.oppStart + CROSS.oppEnd) / 2]]) {
    if (!key) continue;
    const it = A[key], w = it.w / 2, o = e * (HB + 0.34);
    S.cell(it, u - w, u + w, y0, y0 + it.h, o, { key: 'gg', back: e < 0 });
    S.box('plain', u - w - 0.03, u + w + 0.03, y0 - 0.03, y0 + it.h + 0.03, e > 0 ? o - 0.13 : o + 0.012, e > 0 ? o - 0.012 : o + 0.13, STEEL, 'fklrtb');
    out.push({ e, u0: u - w, u1: u + w });
  }
  return out;
}
/**
 * Over the road at s (or the nearest place to it with room for both stairs). how.across: over the
 * expressway beside the lap too, and over the lap's other leg that many metres away. how.left: over
 * the highway's other carriageway on that side, its stair that much further out.
 */
function footbridge(ctx, kind, s0, how = {}) {
  const X = how.across || 0;
  const { track, world, lite } = ctx, L = track.length, A = ctx.sheet.items, p = {};
  const quad = (S, u0, u1, o0, o1) => [[u0, o1], [u1, o1], [u1, o0], [u0, o0]].map(([u, o]) => {
    const v = S.p(u, 0, o);
    return [v[0], v[2]];
  });
  let S = null, dl, dr, ways;
  for (const ds of X ? [0] : [0, 3, -3, 6, -6, 10, -10, 14, -14, 18, -18, 23, -23]) {
    const s = wrap(s0 + ds, L), i = track.indexAt(s), divided = !!track.divided[i];
    if (track.elevated[i] || track.sunk?.[i] || (divided && track.medianCut?.[i])) continue;
    at(track, s, 0, p);
    const T = new Stand(p.x, p.z, -p.tx, -p.tz, 0, (key) => ctx.cb.get(p.x, p.z, key));
    dl = -(CROSS.walkEnd + (how.left || 0) + 0.35 + WIDE);
    dr = X + (divided ? CROSS.farWalkEnd : CROSS.walkEnd) + 0.35 + WIDE;
    // (the stairs, whichever way there is room for them)
    ways = [dl, dr].map((d) => [1, -1].find((w) => {
      const [a, b] = d < 0 ? [d - 0.2, d + WIDE + 0.2] : [d - WIDE - 0.2, d + 0.2], R = quad(T, a, b, w > 0 ? HB : -HB - RUN - 1, w > 0 ? HB + RUN + 1 : -HB);
      // (the road's own band reaches past the footpath: beyond it, and nobody else's road, is free ground)
      return freeRing(ctx, R, 0.1, 1) && R.every(([x, z], q) => ctx.far((x + R[(q + 1) % 4][0]) / 2, (z + R[(q + 1) % 4][1]) / 2) > CROSS.walkEnd + 0.1 && ctx.far(x, z) > CROSS.walkEnd + 0.1);
    }));
    if (ways.some((w) => w === undefined)) continue;
    // (nothing overhead there already)
    let ok = true;
    for (let u = dl; u <= dr && ok && !X; u += 2) {
      const v = T.p(u, 0, 0);
      if (world.clear.blocked(v[0], v[2], 5.6, 9.8, 2.4)) ok = false;
    }
    if (!ok) continue;
    S = Object.assign(T, { s, divided });
    break;
  }
  if (!S) return void (ctx.missed ||= []).push([kind, Math.round(s0), 0]);
  const mids = [dl + WIDE / 2, dr - WIDE / 2];
  // ---- its legs: a pair of posts and a head beam at each kerb's far side, and in the median
  // (and across the expressway on its verges and its median)
  const near = new Set(X ? [CROSS.walkEnd + 0.9, X - CROSS.walkEnd - 0.9] : [CROSS.medianCentre]);
  const legs = [-(CROSS.walkEnd - 0.55), X + (S.divided ? CROSS.farWalkEnd : CROSS.walkEnd) - 0.55, ...(S.divided ? [CROSS.medianCentre] : []), ...(X ? [...near, X / 2] : [])];
  for (const u of legs) {
    for (const o of [-0.95, 0.95]) {
      S.box('wall', u - 0.28, u + 0.28, 0, 5.45, o - 0.28, o + 0.28, LEG, 'fklr');
      S.box('wall', u - 0.36, u + 0.36, 0.2, 0.9, o - 0.36, o + 0.36, near.has(u) ? YEL : COL.conc, 'fklrt');
    }
    S.box('wall', u - 0.34, u + 0.34, 5.35, 5.95, -1.45, 1.45, LEG, 'fklrtb');
    const v = S.p(u, 0, 0);
    if (near.has(u)) world.solids?.offer(v[0], v[2], 0.4, 1.3, S.ry, 0, 5.9, false, 'concrete');
    world.clear.markRect(v[0], v[2], 1, 3, S.ry, -1, 5.9);
    world.occ.markCircle(v[0], v[2], 1.6, 3);
  }
  for (const u of mids) for (const o of [-0.9, 0.9]) S.box('wall', u - 0.25, u + 0.25, 0, 5.95, o - 0.25, o + 0.25, LEG, 'fklr');
  // ---- its deck
  S.box('flood', dl, dr, 5.95, 6.4, -HB, HB, COL.conc, 'fklrb');
  S.box('flood', dl, dr, 6.4, DECK_Y, -HB, HB, C('#c9c2b4'), 't');
  for (const e of [-1, 1]) S.box('plain', dl - 0.02, dr + 0.02, 5.86, DECK_Y + 0.06, e > 0 ? HB : -HB - 0.12, e > 0 ? HB + 0.12 : -HB, kind === 'truss' ? BLUE : COL.white, 'fklrtb');
  const a0 = dl + WIDE + 0.1, a1 = dr - WIDE - 0.1; // (between the stairs' heads)
  if (kind === 'planted') {
    // a row of advertisements down either side, frame against frame; the pergola and its creepers over them
    // (bare white sheets where a direction board hangs before them, how.sign: DECK_Y's height, guides())
    const n = Math.max(2, Math.round((a1 - a0) / 4.1)), w = (a1 - a0) / n, hh = 1.95, ads = how.ads || ['ad_villa', 'ad_chai', 'ad_phone', 'ad_wed', 'ad_film', 'ad_rush'];
    const G = guides(ctx, S, how, X, 6.76);
    for (let k = 0; k < n; k++) for (const e of [1, -1]) {
      const it = A[ads[(k * (e > 0 ? 1 : 3) + (e > 0 ? 0 : 2)) % ads.length]], x0 = a0 + k * w, x1 = x0 + w, y0 = 6.68, o = e * (HB + 0.2), bare = G.some((q) => q.e === e && q.u0 < x1 && q.u1 > x0);
      if (!bare) S.cell(it, x0 + 0.07, x1 - 0.07, y0 + 0.06, y0 + hh - 0.06, o, { key: 'gg', back: e < 0 });
      S.box('plain', x0, x1, y0, y0 + hh, e > 0 ? o - 0.12 : o + 0.012, e > 0 ? o - 0.012 : o + 0.12, bare ? COL.off : COL.dark, 'fklrtb');
    }
    const Y = 9.15, m = Math.round((dr - dl) / 3.4);
    for (let k = 0; k <= m; k++) {
      const u = dl + ((dr - dl) * k) / m;
      for (const o of [-1.18, 1.18]) S.box('plain', u - 0.05, u + 0.05, DECK_Y, Y, o - 0.05, o + 0.05, COL.white, 'fklr');
      S.box('plain', u - 0.05, u + 0.05, Y - 0.1, Y, -1.75, 1.75, COL.white, 'fklrtb');
    }
    for (const o of [-1.6, -0.55, 0.55, 1.6]) S.box('plain', dl, dr, Y, Y + 0.07, o - 0.04, o + 0.04, COL.white, 'fkltrb');
    let r = 7;
    const dice = () => ((r = (r * 16807) % 2147483647), r / 2147483647);
    // (leaves, then a few sprays, then all in flower, and back: never green against pink)
    for (let u = dl, lv = [0, 2, 1]; u < dr - 0.6; ) {
      const l = Math.min(dr - u, 1.1 + dice() * 1.5);
      lv = lv.map((v) => (v === 1 ? (dice() < 0.5 ? 0 : 2) : dice() < 0.62 ? 1 : v));
      const pink = lv[0] > 0;
      [-1.62, 1.62].forEach((o, k) => tiled(S, FLOWER[lv[k]], u, u + l, Y - 0.05 - dice() * 0.16, Y + 0.24 + dice() * 0.2, o - 0.34, o + 0.34, 1.6, WHITE, 'fklrtb'));
      if (dice() < 0.8) tiled(S, FLOWER[lv[2]], u, u + l, Y + 0.05, Y + 0.3, -1.3, 1.3, 1.6, WHITE, 'fklrtb');
      if (!lite) for (const o of [-1.98, 1.98]) for (const d of [0, 0.02]) S.quad(pink ? 'leafBloom' : 'leaf', [u, Y - 0.42 - d, o], [u + l, Y - 0.42 - d, o], [u + l, Y + 0.12, o * (1 - d)], [u, Y + 0.12, o * (1 - d)], [0, 0, Math.sign(o)], WHITE, 1, [0, 1, l / 1.6, 1, l / 1.6, 0, 0, 0]);
      u += l;
    }
  } else {
    // a truss each side, corner to corner, under a ribbed roof bent over it
    const H = 2.7, n = Math.max(6, Math.round((dr - dl) / 2.6)) & ~1, w = (dr - dl) / n;
    for (const o of [-HB + 0.06, HB - 0.06]) {
      for (const y of [DECK_Y + 0.1, DECK_Y + 1.05, DECK_Y + H]) S.box('plain', dl, dr, y - 0.07, y + 0.07, o - 0.07, o + 0.07, BLUE, 'fklrtb');
      for (let k = 0; k <= n; k++) {
        const u = dl + k * w;
        S.box('plain', u - 0.05, u + 0.05, DECK_Y, DECK_Y + H, o - 0.05, o + 0.05, BLUE, 'fklr');
        if (k < n) S.tube('plain', [[u, k % 2 ? DECK_Y + H : DECK_Y + 0.1, o], [u + w, k % 2 ? DECK_Y + 0.1 : DECK_Y + H, o]], 0.05, BLUE, 4);
      }
      if (!lite) for (let y = DECK_Y + 0.35; y < DECK_Y + 1; y += 0.22) S.tube('plain', [[dl, y, o], [dr, y, o]], 0.018, STEEL, 3);
    }
    const seg = lite ? 5 : 8, arc = (t, dy = 0) => [Math.sin((t - 0.5) * 1.9) * 2.0, DECK_Y + H - 0.12 + dy + Math.cos((t - 0.5) * 1.9) * 0.75 - 0.3], m = Math.round((dr - dl) / (lite ? 2.2 : 0.72));
    for (let k = 0; k < m; k++) for (let j = 0; j < seg; j++) {
      const u0 = dl - 0.4 + ((dr - dl + 0.8) * k) / m, u1 = dl - 0.4 + ((dr - dl + 0.8) * (k + 1)) / m, um = (u0 + u1) / 2, [oa, ya] = arc(j / seg), [ob, yb] = arc((j + 1) / seg), N = [0, ob - oa, -(yb - ya)], rib = lite ? 0 : 0.06, col = how.roof === 'red' ? RED : C('#4f86a6');
      // (each sheet a ridge and a hollow)
      S.quad('plain', [u0, ya, oa], [um, ya + rib, oa], [um, yb + rib, ob], [u0, yb, ob], [-rib * 4, N[1], N[2]], col);
      S.quad('plain', [um, ya + rib, oa], [u1, ya, oa], [u1, yb, ob], [um, yb + rib, ob], [rib * 4, N[1], N[2]], col, 0.9);
      S.quad('plain', [u0, ya - 0.03, oa], [u1, ya - 0.03, oa], [u1, yb - 0.03, ob], [u0, yb - 0.03, ob], [0, -N[1], -N[2]], col, 0.55);
    }
    guides(ctx, S, how, X, DECK_Y - 0.3);
  }
  // the parapet across each stair's head, on the side it doesn't leave by
  mids.forEach((u, k) => {
    const w = ways[k], e = -w;
    S.box('plain', u - WIDE / 2 - 0.1, u + WIDE / 2 + 0.1, DECK_Y, DECK_Y + 1.1, e > 0 ? HB - 0.06 : -HB, e > 0 ? HB : -HB + 0.06, kind === 'truss' ? BLUE : COL.white, 'fklrt');
    const x = k ? dr : dl;
    S.box('plain', x - 0.05, x + 0.05, DECK_Y, DECK_Y + 1.1, -HB, HB, kind === 'truss' ? BLUE : COL.white, 'fklrt');
    stair(ctx, S, u, w * HB, w, kind === 'truss' ? C('#4f86a6') : null);
    const [a, b] = k ? [dr - WIDE - 0.2, dr + 0.2] : [dl - 0.2, dl + WIDE + 0.2];
    take(ctx, quad(S, a, b, w > 0 ? -HB - 0.3 : -HB - RUN - 0.8, w > 0 ? HB + RUN + 0.8 : HB + 0.3));
    const v = S.p(u, 0, w * (HB + RUN / 2));
    world.clear.markRect(v[0], v[2], WIDE + 0.6, RUN + 1, S.ry, -1, kind === 'truss' ? 9.2 : 7.8);
  });
  const v = S.p((dl + dr) / 2, 0, 0);
  world.clear.markRect(v[0], v[2], dr - dl + 0.6, HB * 2 + 1.4, S.ry, 5.85, 9.8);
  for (const o of [-0.5, 0.5]) {
    const a = S.p(dl + 2.6, 0, o), b = S.p(dr - 2.6, 0, o);
    ctx.decks.push(o > 0 ? [a[0], a[2], b[0], b[2], DECK_Y] : [b[0], b[2], a[0], a[2], DECK_Y]);
  }
}

// ------------------------------------------------------------------ the power line

/** Lattice towers `out` m from the footpath, about `every` apart from a to b, six lines between them. */
function pylons(ctx, a, b, side, out, { every = 78, h = 27 } = {}) {
  const { track, world, lite } = ctx, L = track.length, len = wrap(b - a, L), n = Math.max(1, Math.round(len / every)), p = {}, stands = [];
  for (let k = 0; k <= n; k++) {
    let S = null;
    for (const [ds, dd] of [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6], [12, 0], [-12, 0], [8, 8], [-8, 8], [0, 12], [16, 6], [-16, 6]]) {
      const s = wrap(a + (len * k) / n + ds, L);
      at(track, s, side * (CROSS.walkEnd + out + dd), p);
      const T = new Stand(p.x, p.z, p.tx, p.tz, -0.12, (key) => ctx.cb.get(p.x, p.z, key)), R = [[-2.4, -2.4], [2.4, -2.4], [2.4, 2.4], [-2.4, 2.4]].map(([u, o]) => [T.p(u, 0, o)[0], T.p(u, 0, o)[2]]);
      if (ctx.far(p.x, p.z) < CROSS.walkEnd + 6 || !freeRing(ctx, R, 0.6)) continue;
      take(ctx, R);
      S = T;
      break;
    }
    if (!S) continue;
    stands.push(S);
    const g = C('#9aa1a4'), r = (y) => (y < h * 0.62 ? 2.1 - (1.55 * y) / (h * 0.62) : 0.55 - (0.3 * (y - h * 0.62)) / (h * 0.38)), Q = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const ys = [0];
    while (ys[ys.length - 1] < h - 0.2) ys.push(Math.min(h, ys[ys.length - 1] + Math.max(1.5, r(ys[ys.length - 1]) * 1.75)));
    const t = lite ? 3 : 4;
    for (const [i, j] of Q) S.tube('plain', [[i * r(0), 0, j * r(0)], [i * r(h * 0.62), h * 0.62, j * r(h * 0.62)], [i * r(h), h, j * r(h)]], 0.075, g, t);
    for (let q = 0; q + 1 < ys.length; q++) for (let c = 0; c < 4; c++) {
      const [i, j] = Q[c], [u, v] = Q[(c + 1) % 4], y0 = ys[q], y1 = ys[q + 1];
      S.tube('plain', [[i * r(y0), y0, j * r(y0)], [u * r(y1), y1, v * r(y1)]], 0.035, g, 3);
      if (!lite) S.tube('plain', [[u * r(y0), y0, v * r(y0)], [i * r(y1), y1, j * r(y1)]], 0.035, g, 3);
      S.tube('plain', [[i * r(y1), y1, j * r(y1)], [u * r(y1), y1, v * r(y1)]], 0.03, g, 3);
    }
    S.arms = [];
    for (const [y, w] of [[h * 0.66, 3.9], [h * 0.79, 3.4], [h * 0.92, 2.9]]) for (const e of [-1, 1]) {
      for (const o of [-0.4, 0.4]) S.tube('plain', [[e * r(y), y, o], [e * w, y, 0]], 0.04, g, 3);
      S.tube('plain', [[e * r(y), y + 1.1, 0], [e * w, y, 0]], 0.04, g, 3);
      S.turned('plain', e * w, 0, [[0.02, y - 1.05], [0.11, y - 0.95], [0.05, y - 0.8], [0.11, y - 0.65], [0.05, y - 0.5], [0.11, y - 0.35], [0.04, y - 0.1]], lite ? 4 : 6, C('#6b4a3a'));
      S.arms.push([e * w, y - 1.05, 0]);
    }
    for (const [i, j] of Q) S.box('flood', i * r(0) - 0.4, i * r(0) + 0.4, 0, 0.45, j * r(0) - 0.4, j * r(0) + 0.4, COL.conc, 'fklrt');
  }
  for (let k = 0; k + 1 < stands.length; k++) for (let j = 0; j < 6; j++) string(ctx, stands[k].p(...stands[k].arms[j]), stands[k + 1].p(...stands[k + 1].arms[j]), 2.2, 9);
}

// ------------------------------------------------------------------ the toll plaza

/**
 * The old plaza at the Sirhaul border: its long teal sheet roofs down either carriageway, high over
 * the service road's parapet and falling to the middle, on steel posts and trusses; and over the
 * service road the plaza's own canopy, its green name board, a booth on each kerb with its boom up,
 * a lane light over every lane. how.across: metres to the lap's other leg; how.back, how.on: how
 * far the roofs run towards the driver and on beyond.
 */
function toll(ctx, s0, { across = 64, back = 62, on = 26, col = '#2f8196' } = {}) {
  const { track, world, lite } = ctx, p = at(track, wrap(s0, track.length), 0, {}), TEAL = C(col), RUST = C('#c9512c'), GREY = C('#8d9699'), W = world, HW = CROSS.HW;
  const S = new Stand(p.x, p.z, -p.tx, -p.tz, 0, (key) => ctx.cb.get(p.x, p.z, key));
  const mark = (u0, u1, o0, o1, y0, y1) => {
    const v = S.p((u0 + u1) / 2, 0, (o0 + o1) / 2);
    W.clear.markRect(v[0], v[2], u1 - u0, o1 - o0, S.ry, y0, y1);
  };
  // ---- the long roofs. (each piece laid square to the road where it stands: the road bends a little)
  const every = 9.5, n = Math.round((back + on) / every), rows = [];
  for (let k = 0; k <= n; k++) {
    const s = wrap(s0 - back + ((back + on) * k) / n, track.length), q = at(track, s, 0, {});
    rows.push(new Stand(q.x, q.z, -q.tx, -q.tz, 0, (key) => ctx.cb.get(q.x, q.z, key)));
  }
  const e0 = CROSS.walkEnd + 0.55, mid = across / 2 - 0.55, hi = 8.5, lo = 6.35, Y = (u) => hi + ((lo - hi) * (u - e0)) / (mid - e0);
  for (const [m, dir] of [[0, 1], [across, -1]]) {
    const U = (u) => m + dir * u, sheets = lite ? 3 : 8;
    rows.forEach((R, k) => {
      const v0 = R.p(U(e0 + 0.45), 0, 0), v1 = R.p(U(mid), 0, 0);
      // the near post on its concrete block, the far one, the truss between them
      R.box('flood', U(e0 + 0.45) - 0.42, U(e0 + 0.45) + 0.42, 0, 1.15, -0.8, 0.8, C('#c9c3b6'), 'fklrt');
      for (const y of [0.35, 0.75]) R.box('flood', U(e0 + 0.45) - 0.43, U(e0 + 0.45) + 0.43, y, y + 0.2, -0.81, 0.81, y > 0.5 ? BLACK : YEL, 'fklr');
      R.tube('plain', [[U(e0 + 0.45), 1.1, 0], [U(e0 + 0.45), Y(e0 + 0.45) - 0.12, 0]], 0.15, GREY, lite ? 6 : 10);
      R.tube('plain', [[U(mid - 0.1), 0.3, 0], [U(mid - 0.1), Y(mid) - 0.1, 0]], 0.12, GREY, lite ? 5 : 8);
      R.tube('plain', [[U(e0), Y(e0) - 0.12, 0], [U(mid), Y(mid) - 0.12, 0]], 0.08, GREY, lite ? 3 : 5);
      R.tube('plain', [[U(e0 + 0.45), Y(e0) - 1.25, 0], [U(mid), Y(mid) - 0.95, 0]], 0.07, GREY, lite ? 3 : 5);
      const w = lite ? 4 : 7;
      for (let j = 0; j < w; j++) {
        const a = e0 + 0.45 + ((mid - e0 - 0.45) * j) / w, b = e0 + 0.45 + ((mid - e0 - 0.45) * (j + 1)) / w, yb = (u) => Y(e0) - 1.25 + ((Y(mid) - 0.95 - Y(e0) + 1.25) * (u - e0 - 0.45)) / (mid - e0 - 0.45);
        R.tube('plain', [[U(a), j % 2 ? Y(a) - 0.12 : yb(a), 0], [U(b), j % 2 ? yb(b) : Y(b) - 0.12, 0]], 0.04, GREY, 3);
      }
      W.solids?.offer(v0[0], v0[2], 0.42, 0.8, R.ry, 0, 7, false, 'concrete');
      W.occ.markCircle(v0[0], v0[2], 2.2, 3);
      W.occ.markCircle(v1[0], v1[2], 1.2, 3);
      if (!k) return;
      const L = rows[k - 1], at2 = (T, u, y) => T.p(U(u), y, 0);
      // the sheet: strips running down the slope, a ridge along each, its underside in shade
      const Q = ctx.cb.get(R.x, R.z, 'plain'), put = (a, b, c, d, nrm, cc, f) => Q.quad(a, b, c, d, undefined, cc.clone().multiplyScalar(f), nrm);
      for (let j = 0; j < sheets; j++) {
        const f0 = j / sheets, f1 = (j + 1) / sheets, mix = (u, y, f) => {
          const a = at2(L, u, y), b = at2(R, u, y);
          return [a[0] + (b[0] - a[0]) * f, y, a[2] + (b[2] - a[2]) * f];
        };
        const A = mix(e0 - 0.7, Y(e0 - 0.7), f0), B = mix(mid + 0.2, Y(mid + 0.2), f0), Cc = mix(mid + 0.2, Y(mid + 0.2), f1), D = mix(e0 - 0.7, Y(e0 - 0.7), f1), up = [0, 1, 0], dn = [0, -1, 0], tone = j % 2 ? 1 : 0.9;
        const face = (P, nrm, f) => {
          const cx = (P[1][2] - P[0][2]) * (P[2][0] - P[0][0]) - (P[1][0] - P[0][0]) * (P[2][2] - P[0][2]);
          if (cx > 0 === nrm[1] > 0) put(P[0], P[1], P[2], P[3], nrm, TEAL, f);
          else put(P[1], P[0], P[3], P[2], nrm, TEAL, f);
        };
        face([A, B, Cc, D], up, tone);
        face([A, B, Cc, D].map((v) => [v[0], v[1] - 0.05, v[2]]), dn, tone * 0.62);
      }
      // purlins under it, and its edge: a rust-red gutter
      for (const u of lite ? [e0, mid] : [e0, e0 + (mid - e0) * 0.25, e0 + (mid - e0) * 0.5, e0 + (mid - e0) * 0.75, mid]) {
        const a = at2(L, u, Y(u) - 0.1), b = at2(R, u, Y(u) - 0.1), P = [a, b].map((v) => [(v[0] - R.x) * R.rx + (v[2] - R.z) * R.rz, v[1], (v[0] - R.x) * R.nx + (v[2] - R.z) * R.nz]);
        R.tube('plain', P, u === e0 ? 0.09 : 0.05, u === e0 ? RUST : GREY, lite ? 3 : 4);
      }
      const c = at2(R, (e0 + mid) / 2, 0), d = at2(L, (e0 + mid) / 2, 0);
      W.clear.markRect((c[0] + d[0]) / 2, (c[2] + d[2]) / 2, mid - e0 + 1.6, every + 1, R.ry, lo - 1.2, hi + 0.4);
    });
  }
  // ---- over the service road: the plaza's canopy, on four posts
  const half = CROSS.walkEnd + 0.3, D = 8.5, y0 = 7.1, y1 = 8.1, WHT = C('#eceff0');
  S.box('flood', -half, half, y0, y0 + 0.12, -D, D, C('#dfe5e6'), 'b');
  S.box('flood', -half, half, y1 - 0.02, y1, -D, D, TEAL, 't');
  for (const [a, b, c, d] of [[-half - 0.1, half + 0.1, D, D + 0.12], [-half - 0.1, half + 0.1, -D - 0.12, -D], [-half - 0.12, -half, -D, D], [half, half + 0.12, -D, D]]) S.box('flood', a, b, y0 - 0.12, y1 + 0.14, c, d, WHT, 'fklrtb');
  for (const e of [-1, 1]) S.box('flood', -half - 0.12, half + 0.12, y0 - 0.12, y0 + 0.12, e > 0 ? D + 0.12 : -D - 0.17, e > 0 ? D + 0.17 : -D - 0.12, TEAL, 'fktb');
  for (const u of [-(CROSS.walkEnd - 1.1), CROSS.walkEnd - 1.1]) for (const o of [-D + 1.2, D - 1.2]) {
    S.box('flood', u - 0.55, u + 0.55, 0, 1.0, o - 0.55, o + 0.55, C('#c9c3b6'), 'fklrt');
    for (const y of [0.3, 0.65]) S.box('flood', u - 0.56, u + 0.56, y, y + 0.17, o - 0.56, o + 0.56, y > 0.5 ? BLACK : YEL, 'fklr');
    S.tube('plain', [[u, 1, o], [u, y0, o]], 0.24, WHT, lite ? 8 : 14);
    for (const e of [-1, 1]) S.tube('plain', [[u, y0 - 1.6, o], [u + e * 1.4, y0 - 0.02, o]], 0.07, WHT, 5);
    const v = S.p(u, 0, o);
    W.solids?.offer(v[0], v[2], 0.55, 0.55, S.ry, 0, 7, false, 'concrete');
    W.occ.markCircle(v[0], v[2], 1.6, 3);
  }
  // its soffit's lights, and a lane light to each lane, green arrows to whoever drives up
  for (const o of [-5, 0, 5]) for (let u = -HW + 1.2; u <= HW - 1.1; u += (2 * HW - 2.4) / 4) S.box('lamp', u - 0.6, u + 0.6, y0 - 0.05, y0, o - 0.09, o + 0.09, C('#fff2d8'), 'fklrb');
  for (let k = 0; k < 4; k++) {
    const u = -HW + ((k + 0.5) * HW) / 2, o = D - 1.4;
    S.box('plain', u - 0.42, u + 0.42, y0 - 0.95, y0 - 0.1, o - 0.12, o + 0.12, BLACK, 'fklrb');
    S.quad('lamp', [u - 0.09, y0 - 0.56, o + 0.13], [u + 0.09, y0 - 0.56, o + 0.13], [u + 0.09, y0 - 0.2, o + 0.13], [u - 0.09, y0 - 0.2, o + 0.13], [0, 0, 1], C('#46ff86'), 1.3);
    S.quad('lamp', [u, y0 - 0.86, o + 0.13], [u + 0.28, y0 - 0.54, o + 0.13], [u - 0.28, y0 - 0.54, o + 0.13], [u - 0.28, y0 - 0.54, o + 0.13], [0, 0, 1], C('#46ff86'), 1.3);
  }
  // ---- a booth on each kerb, on its island between striped noses, the boom up beside it
  for (const e of [-1, 1]) {
    const u = e * (HW + 1.35), v = S.p(u, 0, 0);
    S.box('flood', u - 0.95, u + 0.95, 0.2, 0.42, -2.6, 2.6, COL.conc, 'fklrt');
    for (const g of [-1, 1]) {
      S.turned('flood', u, g * 3.1, [[0.5, 0.2], [0.5, 1.0], [0.42, 1.12], [0, 1.14]], lite ? 8 : 14, YEL);
      S.turned('flood', u, g * 3.1, [[0.505, 0.45], [0.505, 0.75]], lite ? 8 : 14, BLACK);
    }
    S.box('flood', u - 0.8, u + 0.8, 0.42, 1.35, -1.75, 1.75, C('#2f6ea8'), 'fklr');
    S.box('flood', u - 0.8, u + 0.8, 1.35, 1.45, -1.75, 1.75, WHT, 'fklr');
    S.box('curtain', u - 0.76, u + 0.76, 1.45, 2.45, -1.7, 1.7, C('#93b4bc'), 'fklr', 0.95, [0, 0, 0.3, 0, 0.3, 0.1, 0, 0.1]);
    for (const a of [-1, 1]) for (const o of [-1.7, -0.55, 0.6, 1.7]) S.box('flood', u + a * 0.78 - 0.04, u + a * 0.78 + 0.04, 1.45, 2.45, o - 0.05, o + 0.05, WHT, 'fklr');
    S.box('flood', u - 0.82, u + 0.82, 2.45, 2.8, -1.78, 1.78, WHT, 'fklr');
    S.box('flood', u - 1.05, u + 1.05, 2.8, 2.92, -2.05, 2.05, TEAL, 'fklrtb');
    const g = u - e * 0.6;
    S.box('plain', g - 0.16, g + 0.16, 0.42, 1.35, 2.0, 2.32, YEL, 'fklrt');
    for (let k = 0; k < 7; k++) S.tube('plain', [[g, 1.2 + k * 0.6, 2.16], [g, 1.8 + k * 0.6, 2.16]], 0.05, k % 2 ? WHT : RED, lite ? 4 : 6);
    W.solids?.offer(v[0], v[2], 0.95, 3.5, S.ry, 0, 2.9, false, 'concrete');
    W.occ.markRect(v[0], v[2], 3, 8, S.ry, 3);
    W.clear.markRect(v[0], v[2], 2, 7, S.ry, 0, 5.4);
  }
  // its name, to both sides, on the canopy's edge
  const it = W.atlas?.get('toll_name');
  if (it) for (const e of [1, -1]) {
    const w = 15.5, h = w / it.aspect, v = S.p(0, 0, e * (D + 0.32));
    S.box('plain', -w / 2 - 0.08, w / 2 + 0.08, y0 + 0.02, y0 + 0.18 + h, e > 0 ? D + 0.12 : -D - 0.29, e > 0 ? D + 0.29 : -D - 0.12, C('#174d30'), 'fklrtb');
    addSignQuad(ctx.cb.get(p.x, p.z, 'signBoard'), it, v[0], y0 + 0.1 + h / 2, v[2], w, h, Math.atan2(S.nx * e, S.nz * e));
  }
  mark(-half - 0.4, half + 0.4, -D - 0.4, D + 0.4, y0 - 1, y1 + 1.4);
  W.landmarks?.push({ name: 'Toll plaza', x: p.x, z: p.z });
}
