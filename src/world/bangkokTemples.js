import * as THREE from 'three';
import { KIT, Face } from './bangkokFronts.js';
import { bar } from './bangkokKit.js';
import { outline, Wrap, Stand, sweptRoof } from './bangkokShapes.js';
import { SLAB, HEDGE_M } from './bangkokMats.js';
import { at, up } from './bangkok.js';
import { inRing } from './occupancy.js';
import { addMarks, job, find, clear, ringOf, spot, along, flatRoof, cornice, punched, arcade } from './bangkokMarks.js';

/**
 * Yaowarat's gates, shrines and temples: the two dragon gates over Charoen Krung Road (January
 * 2025; 16 and 14 m between their posts, 23 m high), the Odeon gate on its island, the street
 * gate of Wat Mangkon, a guild's hall, the shrine by the hospital, and Wat Traimit with its
 * spire. Shapes, sizes and colours from photographs (Wikimedia Commons) and the street itself,
 * December 2026. Their name panels are left blank, and no royal emblem, name or portrait stands
 * on any of them.
 */
const C = (h) => new THREE.Color(h);
const WHITE = new THREE.Color(1, 1, 1);
const DECK = 0.22;
const RED = C('#b81e1a'), REDD = C('#8e1512'), GOLD = C('#e8b23c'), GREEN = C('#1f8a55'), GREEND = C('#0f5a3c'), BLUE = C('#1c3f96');
const STONE = C('#d9d6cc'), GRANITE = C('#7a4a40'), MARBLE = C('#eceae3');

/** A frame facing the way (nx, nz) at (x, z), everything in it in one chunk. */
const frame = (ctx, x, z, nx, nz, y = 0) => new Stand(x, z, nx, nz, y, (k) => ctx.cb.get(x, z, k));

// ------------------------------------------------------------------ carved things

/** Bracket sets, tier on tier, stepping out under a roof: green blocks between painted beams. */
function brackets(S, x0, x1, y0, y1, z0, out, tiers, { lite, sides = [1, -1], ends = [] } = {}) {
  const h = (y1 - y0) / tiers;
  // (the painted board they stand out of, up into the roof)
  for (const s of sides) S.box('flood', x0 + 0.03, x1 - 0.03, y0 - 0.03, y1 + 0.12, s > 0 ? z0 - 0.13 : -z0 + 0.03, s > 0 ? z0 - 0.03 : -z0 + 0.13, GREEND, 'fklr', 0.8);
  if (sides.length > 1) for (const e of ends) S.box('flood', e > 0 ? x1 - 0.13 : x0 + 0.03, e > 0 ? x1 - 0.03 : x0 + 0.13, y0 - 0.03, y1 + 0.12, -z0 + 0.13, z0 - 0.13, GREEND, 'lr', 0.8);
  for (let t = 0; t < tiers; t++) {
    const y = y0 + t * h, z = z0 + (out * (t + 1)) / tiers;
    for (const s of sides) {
      const a = Math.min(0, s * z), b = Math.max(0, s * z);
      S.box('flood', x0, x1, y + h * 0.62, y + h, s > 0 ? z0 - 0.1 : -z, s > 0 ? z : -z0 + 0.1, t % 2 ? GREEN : GREEND, s > 0 ? 'fb' : 'kb');
      // (a gold line on the beam's edge)
      S.box('flood', x0, x1, y + h * 0.9, y + h, s > 0 ? z - 0.01 : -z - 0.015, s > 0 ? z + 0.015 : -z + 0.01, GOLD, s > 0 ? 'f' : 'k');
      const step = lite ? 1.1 : 0.62, n = Math.max(1, Math.round((x1 - x0) / step)), w = (x1 - x0) / n;
      for (let k = 0; k < n; k++) {
        const x = x0 + (k + 0.5 + (t % 2 ? 0 : 0)) * w;
        const zi = t ? z - 0.42 : Math.min(z - 0.42, z0 - 0.05);
        S.box('flood', x - w * 0.3, x + w * 0.3, y, y + h * 0.62, s > 0 ? zi : -z + 0.02, s > 0 ? z - 0.02 : -zi, t % 2 ? GREEND : GREEN, (s > 0 ? 'f' : 'k') + (lite ? 'b' : 'lrb'));
        if (!lite) S.box('flood', x - w * 0.13, x + w * 0.13, y + h * 0.12, y + h * 0.5, s > 0 ? z - 0.02 : -z - 0.004, s > 0 ? z + 0.004 : -z + 0.02, t % 2 ? GOLD : C('#2f6fb8'), s > 0 ? 'f' : 'k');
      }
      void [a, b];
    }
    for (const e of ends) {
      const x = e > 0 ? x1 : x0, o = (out * (t + 1)) / tiers;
      S.box('flood', e > 0 ? x : x - o, e > 0 ? x + o : x, y + h * 0.3, y + h, -z, z, t % 2 ? GREEN : GREEND, (e > 0 ? 'r' : 'l') + 'fkb');
    }
  }
}

/** A dragon along a ridge: from x0 (its tail) to x1 (its head), rearing, its feet at y. */
function ridgeDragon(S, x0, x1, y, r, { lite, body = GOLD, mane = RED, z = 0 } = {}) {
  const L = x1 - x0, dir = Math.sign(L), n = lite ? 8 : 15, key = 'flood';
  const P = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    P.push([x0 + L * t, y + r * 2.2 + Math.sin(t * Math.PI * 2.6 - 0.5) * r * 1.7 * (0.5 + t * 0.7) + t * t * r * 3.4, z + Math.sin(t * 7) * r * 0.6]);
  }
  S.tube(key, P, (t) => r * (0.35 + 0.75 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.85)) ** 0.8), body, lite ? 5 : 8);
  if (!lite) for (let k = 1; k < n; k++) {
    // the crest down its back
    const [a, b, c] = P[k];
    S.quad(key, [a - r * 0.5, b + r * 0.7, c], [a + r * 0.5, b + r * 0.7, c], [a - dir * r * 0.2, b + r * 1.9, c], [a - dir * r * 0.2, b + r * 1.9, c], [0, 0, 1], mane, 1);
    S.quad(key, [a - r * 0.5, b + r * 0.7, c], [a + r * 0.5, b + r * 0.7, c], [a - dir * r * 0.2, b + r * 1.9, c], [a - dir * r * 0.2, b + r * 1.9, c], [0, 0, -1], mane, 1);
  }
  const [hx, hy, hz] = P[n];
  S.blob(key, [hx + dir * r * 0.6, hy + r * 0.3, hz], [r * 1.35, r * 0.95, r * 0.9], body, { n: lite ? 6 : 9, m: lite ? 4 : 6 });
  S.blob(key, [hx + dir * r * 1.9, hy + r * 0.25, hz], [r * 0.95, r * 0.4, r * 0.6], body, { n: 7, m: 4 });
  S.blob(key, [hx + dir * r * 1.6, hy - r * 0.55, hz], [r * 0.85, r * 0.26, r * 0.5], mane, { n: 7, m: 4 });
  for (const s of [-1, 1]) {
    S.tube(key, [[hx, hy + r, hz + s * r * 0.4], [hx - dir * r * 0.9, hy + r * 1.8, hz + s * r * 0.7], [hx - dir * r * 1.7, hy + r * 2.0, hz + s * r * 0.8]], (t) => r * (0.24 - 0.16 * t), mane, 4);
    // legs
    for (const t of [0.3, 0.68]) {
      const [a, b, c] = P[Math.round(n * t)];
      S.tube(key, [[a, b, c + s * r * 0.5], [a + dir * r * 0.9, b - r * 0.6, c + s * r * 1.4], [a + dir * r * 0.7, y, c + s * r * 1.3]], r * 0.3, body, 4);
    }
  }
}
/** A pearl in flames, on its stand. */
function flamePearl(S, x, y, r, { lite, z = 0 } = {}) {
  S.box('flood', x - r * 0.9, x + r * 0.9, y - 0.1, y + r * 0.5, z - r * 0.4, z + r * 0.4, BLUE, 'fklrt');
  S.blob('gold', [x, y + r * 1.45, z], [r, r, r], C('#f4c64c'), { n: lite ? 8 : 14, m: lite ? 5 : 9 });
  for (let k = 0; k < 9; k++) {
    const a = (k / 8) * Math.PI, c = Math.cos(a), s = Math.sin(a), q = k === 4 ? 1.35 : 0.8 + 0.2 * (k % 2);
    const b = [x + c * r * 1.05, y + r * 1.45 + s * r * 1.05];
    const w = r * 0.34, tip = [x + c * r * (1.1 + q), y + r * 1.45 + s * r * (1.1 + q)];
    for (const f of [1, -1]) {
      const v = z + (k % 2 ? 0.014 * f : 0); // (the red ones a hair before the gold)
      S.quad('flood', [b[0] - s * w, b[1] + c * w, v], [b[0] + s * w, b[1] - c * w, v], [tip[0], tip[1], v], [tip[0], tip[1], v], [0, 0, f], k % 2 ? C('#e2571f') : GOLD, 1);
    }
  }
}

/** A guardian lion sitting on its block, facing out: s metres to its ears. cub: which forepaw rests on the ball (0: neither). */
export function lion(S, x, z, y, s, col, { lite, cub = 1 } = {}) {
  const k = s / 1.35, key = 'flood';
  const at = (c) => [x + c[0] * k, y + c[1] * k, z + c[2] * k];
  const B = (c, r, o) => S.blob(key, at(c), r.map((v) => v * k), col, { n: lite ? 6 : 10, m: lite ? 4 : 7, ...o });
  const T = (Q, r, n = 7, sh = 0.94) => S.tube(key, Q.map(at), (t) => k * r(t), col, lite ? 4 : n, sh);
  // the back, from the haunches up to the neck, and the chest under it
  T([[0, 0.12, -0.24], [0, 0.42, -0.22], [0, 0.7, -0.08], [0, 0.95, 0.06]], (t) => 0.27 - 0.07 * t, 9, 0.9);
  B([0, 0.66, 0.13], [0.23, 0.3, 0.19]);
  // the wide head: brow, snout, jaw open under it, nose
  B([0, 1.09, 0.17], [0.25, 0.22, 0.24]);
  B([0, 1.0, 0.4], [0.17, 0.095, 0.14], { m: 5 });
  B([0, 0.865, 0.34], [0.135, 0.045, 0.14], { m: 4, k: 0.86 });
  if (!lite) {
    B([0, 1.075, 0.51], [0.075, 0.045, 0.05], { n: 7, m: 4 });
    S.quad(key, at([-0.1, 0.9, 0.44]), at([0.1, 0.9, 0.44]), at([0.1, 0.95, 0.46]), at([-0.1, 0.95, 0.46]), [0, 0, 1], C('#5a2a22'), 0.7);
  }
  // the bell on its collar
  T([[-0.2, 0.86, 0.12], [-0.12, 0.8, 0.31], [0.12, 0.8, 0.31], [0.2, 0.86, 0.12]], () => 0.032, 5, 0.8);
  B([0, 0.75, 0.35], [0.055, 0.06, 0.05], { n: 6, m: 4 });
  for (const d of [-1, 1]) {
    const up = cub === d ? 0.2 : 0;
    // haunch, hind paw, foreleg, forepaw
    B([d * 0.21, 0.25, -0.08], [0.145, 0.25, 0.3], { k: 0.95 });
    B([d * 0.25, 0.065, 0.2], [0.1, 0.065, 0.17], { m: 4 });
    T([[d * 0.17, 0.72, 0.14], [d * 0.2, 0.42 + up * 0.5, 0.29], [d * 0.19, 0.1 + up, 0.33]], (t) => 0.1 - 0.024 * t, 7, 0.96);
    B([d * 0.19, 0.06 + up, 0.41], [0.095, 0.06, 0.13], { m: 4 });
    B([d * 0.095, 1.19, 0.36], [0.085, 0.042, 0.06], { n: 7, m: 4 });
    B([d * 0.24, 1.27, 0.08], [0.05, 0.1, 0.06], { n: 6, m: 4, tip: -0.3 });
    // the mane: rows of tight curls behind the face, down the neck
    if (!lite) for (let r = 0; r < 3; r++) for (let q = 0; q < 4; q++) {
      const a = 0.35 + q * 0.62, R = 0.275 - r * 0.012;
      B([d * Math.sin(a) * R, 1.06 + Math.cos(a) * R * 0.94, 0.08 - r * 0.115], [0.074, 0.074, 0.07], { n: 6, m: 4, k: 0.93 - r * 0.05 });
    }
  }
  if (cub) B([cub * 0.19, 0.12, 0.43], [0.125, 0.12, 0.125], { k: 0.88 });
  // the tail up its back, like a flame
  B([0, 0.5, lite ? -0.4 : -0.46], [0.09, 0.32, lite ? 0.11 : 0.075], { n: 7, m: 6, tip: 0.18, k: 0.9 });
  if (!lite) for (const d of [-1, 1]) B([d * 0.11, 0.34, -0.48], [0.07, 0.17, 0.06], { n: 6, m: 5, k: 0.86 });
}
/** A white elephant in its trappings, standing, facing out: s metres at the shoulder. */
function elephant(S, x, z, y, s, { lite } = {}) {
  const k = s / 1.6, W = C('#f0eee6'), key = 'flood';
  const B = (c, r, o = {}) => S.blob(o.key || key, [x + c[0] * k, y + c[1] * k, z + c[2] * k], r.map((v) => v * k), o.col || W, { n: lite ? 7 : 12, m: lite ? 4 : 8, ...o });
  B([0, 1.12, -0.1], [0.52, 0.52, 0.86]);
  B([0, 1.4, 0.88], [0.34, 0.42, 0.36]);
  for (const d of [-1, 1]) {
    B([d * 0.42, 1.38, 0.74], [0.1, 0.4, 0.3]);
    for (const q of [-0.62, 0.42]) S.tube(key, [[x + d * 0.3 * k, y + 0.95 * k, z + q * k], [x + d * 0.31 * k, y + 0.45 * k, z + q * k], [x + d * 0.31 * k, y, z + (q + 0.02) * k]], (t) => k * (0.2 - 0.03 * t), W, lite ? 5 : 8);
    S.tube(key, [[x + d * 0.17 * k, y + 1.2 * k, z + 1.1 * k], [x + d * 0.2 * k, y + 1.08 * k, z + 1.42 * k], [x + d * 0.17 * k, y + 1.2 * k, z + 1.66 * k]], (t) => k * (0.055 - 0.035 * t), C('#fbf6e2'), 5);
  }
  S.tube(key, [[x, y + 1.3 * k, z + 1.16 * k], [x, y + 0.86 * k, z + 1.36 * k], [x, y + 0.42 * k, z + 1.36 * k], [x, y + 0.24 * k, z + 1.52 * k]], (t) => k * (0.17 - 0.1 * t), W, lite ? 5 : 8);
  // the cloth, its gold edge, a cap
  B([0, 1.18, -0.16], [0.55, 0.5, 0.52], { col: RED });
  B([0, 1.17, -0.16], [0.535, 0.49, 0.6], { col: GOLD });
  B([0, 1.72, 0.84], [0.22, 0.14, 0.26], { key: 'gold', col: GOLD });
}
/** A lantern hung at (x, y, z) on a cord from `up`: round, gold caps, a tassel. */
export function lantern(S, x, y, z, r, col, lite = false, up = 0) {
  if (up > y + r) S.box('flood', x - 0.012, x + 0.012, y + r * 0.8, up, z - 0.012, z + 0.012, REDD, 'fklr');
  S.blob('lamp', [x, y, z], [r, r * 0.84, r], col, { n: lite ? 6 : 10, m: lite ? 4 : 6 });
  for (const e of [-1, 1]) S.turned('flood', x, z, [[r * 0.4, y + e * r * 0.84 - 0.03], [r * 0.4, y + e * r * 0.84 + 0.05]], lite ? 5 : 8, GOLD);
  S.box('flood', x - 0.015, x + 0.015, y - r * 1.7, y - r * 0.86, z - 0.015, z + 0.015, RED, 'fklr');
}

// ------------------------------------------------------------------ the dragon gates over Charoen Krung Road

/**
 * One of the pair: `span` m between its square red posts on the footpaths, the beam of painted
 * panels 10.7 m over the asphalt, two side roofs, and on its raised middle the great one, 23 m to
 * its pearl. Lions on the plinths, white elephants before it on the side the traffic comes from.
 */
function dragonGate(ctx, s, span) {
  const { track, lite } = ctx, O = ctx.orn.items;
  const p = at(track, s, 0, {});
  // (it faces the traffic: x runs to the driver's right)
  const S = frame(ctx, p.x, p.z, -p.tx, -p.tz, 0);
  const px = span / 2 + 0.65, T = C('#a8452c'), RIM = C('#d9a13a'), W = px + 1.35, k = 23 / 23;
  const Y = { post: 1.9, beam: 10.7, mid: 14.35, side: 16.2, name: 18.5, main: 19.7 };
  for (const e of [-1, 1]) {
    const x = e * px;
    // the plinth: red-brown granite in three steps, a lion each side of the post
    S.box('stone', x - 1.35, x + 1.35, 0.1, 0.75, -1.9, 1.9, GRANITE, 'fklrt', 1);
    S.box('stone', x - 1.12, x + 1.12, 0.75, 1.55, -1.6, 1.6, GRANITE, 'fklrt', 1.12);
    S.box('stone', x - 1.24, x + 1.24, 1.55, 1.9, -1.72, 1.72, GRANITE, 'fklrtb', 1.25);
    S.box('flood', x - 0.65, x + 0.65, Y.post, Y.beam + 0.1, -0.65, 0.65, RED, 'fklr');
    S.box('flood', x - 0.78, x + 0.78, Y.post, Y.post + 0.55, -0.78, 0.78, C('#e9e4d6'), 'fklrt');
    for (const y of [2.55, 10.05]) S.box('flood', x - 0.69, x + 0.69, y, y + 0.16, -0.69, 0.69, GOLD, 'fklrtb');
    // carved braces under the beam, both ways
    const q = -e;
    for (const z of [0.3, -0.3]) {
      const x0 = x + q * 0.65, x1 = x0 + q * 2.4, it = O.brace;
      const [a, b, c, d] = it.uv;
      for (const f of [1, -1]) S.quad('ornCut', [x0, Y.beam - 1.7, z + f * 0.015], [x1, Y.beam - 1.7, z + f * 0.015], [x1, Y.beam, z + f * 0.015], [x0, Y.beam, z + f * 0.015], [0, 0, f], WHITE, 1, [a, b, c, b, c, d, a, d]);
    }
    const o0 = x + e * 0.65, [a, b, c, d] = O.brace.uv;
    S.quad('ornCut', [o0, Y.beam - 0.9, 0], [o0 + e * 0.72, Y.beam - 0.9, 0], [o0 + e * 0.72, Y.beam, 0], [o0, Y.beam, 0], [0, 0, 1], WHITE, 1, [a, b, c, b, c, d, a, d]);
    lion(S, x, 1.18, 1.9, 1.0, STONE, { lite, cub: e });
    // the elephant, on its own plinth nearer the traffic (in a side street's mouth: on a paved corner of its own)
    if ((track.mouth?.[track.indexAt(s - 5)] || 0) & (e < 0 ? 1 : 2)) {
      const a = px - 0.95, b = px + 2.9, P = [[a, 1.2], [a, 6.6], [a + 0.5, 7.1], [b - 1.2, 7.1], [b, 5.9], [b, 1.2]];
      const flat = P.map(([o, z]) => S.p(e * o, 0, z)).map((v) => [v[0], v[2]]);
      for (const q of [[0, 1, 4, 5], [1, 2, 3, 4]]) up(ctx.cb.get(...flat[0], 'paver'), q.map((k) => flat[k]), DECK, 2);
      [[-e, 0, 0], [-e, 0, 1], [0, 0, 1], [e, 0, 1], [e, 0, 0]].forEach((n, k) => {
        const [u0, z0] = P[k], [u1, z1] = P[k + 1];
        S.quad('plain', [e * u0, 0, z0], [e * u1, 0, z1], [e * u1, DECK, z1], [e * u0, DECK, z0], n, C('#b9b4a8'), 0.9);
      });
    }
    S.box('stone', x - 0.75, x + 0.75, 0.1, 1.05, 3.4, 6.2, C('#cfccc2'), 'fklrt', 1);
    S.box('stone', x - 0.88, x + 0.88, 1.05, 1.25, 3.25, 6.35, C('#e6e3da'), 'fklrtb', 1);
    elephant(S, x, 4.6, 1.25, 1.55, { lite });
    const w = S.p(x, 0, 0), v = S.p(x, 0, 4.8);
    ctx.world.occ.markRect(w[0], w[2], 3.4, 4.6, S.ry, 3);
    ctx.world.occ.markRect(v[0], v[2], 2.4, 3.6, S.ry, 3);
    ctx.world.solids?.offer(w[0], w[2], 1.35, 1.9, S.ry, 0, 11, false, 'concrete');
    ctx.world.solids?.offer(v[0], v[2], 0.88, 1.5, S.ry, 0, 3, false, 'concrete');
  }
  // ---- the beam: two rows of panels between red rails, the same behind
  const z = 0.72;
  S.box('flood', -W, W, Y.beam, Y.mid, -z, z, REDD, 'fklr'); // (its top and underside: the rails')
  const row = [['coffer', 1], ['coffer', 1], ['beam_lotus', 2], ['beam_dragon', 5], ['beam_lotus', 2], ['coffer', 1], ['coffer', 1]];
  const tot = row.reduce((a, [, n]) => a + n, 0);
  for (const [r, y0] of [[0, Y.beam + 0.28], [1, Y.beam + 2.05]]) for (const back of [false, true]) {
    let x = -W + 0.16;
    const u = (2 * W - 0.32) / tot;
    for (const [name, n] of row) {
      const it = O[r === 1 && name === 'beam_lotus' ? 'beam_lotus' : name];
      S.cell(it, x + 0.03, x + n * u - 0.03, y0, y0 + 1.5, back ? -z - 0.02 : z + 0.02, { back });
      x += n * u;
    }
  }
  for (const y of [Y.beam, Y.beam + 1.82, Y.mid - 0.2]) S.box('flood', -W - 0.04, W + 0.04, y, y + 0.2, -z - 0.09, z + 0.09, y > Y.beam + 1 && y < Y.mid - 1 ? GOLD : RED, 'fklrtb');
  // ---- the raised middle, its name's panel blank
  const m = 2.75;
  S.box('flood', -m, m, Y.mid, Y.name + 0.2, -0.8, 0.8, RED, 'fklrt');
  for (const back of [false, true]) S.cell(O.panel_name, -m + 0.35, m - 0.35, Y.mid + 0.3, Y.name - 0.05, back ? -0.82 : 0.82, { back });
  // ---- the side roofs on their brackets, square against the middle
  for (const e of [-1, 1]) {
    const x0 = e > 0 ? m : -W - 0.2, x1 = e > 0 ? W + 0.2 : -m;
    brackets(S, x0, x1, Y.mid, Y.side + 0.1, 0.72, 1.35, 3, { lite, ends: [e] });
    const H = frame(ctx, ...((q) => [q[0], q[2]])(S.p(e * (m - 0.2), 0, 0)), S.nx, S.nz, 0);
    sweptRoof(H, Y.side, (W + 1.7 - m + 0.2) * 2, 5.0, 1.75, { lift: 1.0, hip: 1.5, tile: T, rim: RIM, under: GREEND, ridge: C('#8c3524'), tip: GOLD, rafter: GOLD, lite, half: e, thick: 0.2 });
    // a beast on the end of each ridge
    if (!lite) lion(S, e * (W - 0.4), 0, Y.side + 1.95, 0.85, GOLD, { lite: true, cub: 0 });
  }
  // ---- the great roof
  brackets(S, -4.6, 4.6, Y.name, Y.main + 0.1, 0.78, 1.5, 3, { lite, ends: [-1, 1] });
  sweptRoof(S, Y.main, 13.2, 6.4, 2.1, { lift: 1.35, hip: 2.1, tile: T, rim: RIM, under: GREEND, ridge: C('#8c3524'), tip: GOLD, rafter: GOLD, lite, thick: 0.22 });
  flamePearl(S, 0, Y.main + 2.35, 0.42, { lite });
  for (const e of [-1, 1]) ridgeDragon(S, e * 3.9, e * 1.15, Y.main + 2.24, 0.17, { lite, body: C('#e6c04e') });
  // (lamps on the plinths' tops, either side of the lion, up at it)
  for (const e of [-1, 1]) for (const q of [-0.95, 0.95]) {
    S.box('plain', e * px + q - 0.12, e * px + q + 0.12, 1.9, 2.04, 1.3, 1.5, C('#24282a'), 'fklr');
    S.box('lamp', e * px + q - 0.1, e * px + q + 0.1, 2.03, 2.045, 1.32, 1.48, C('#ffe9b8'), 't');
  }
  void k;
}

// ------------------------------------------------------------------ the Odeon gate and its island

/**
 * The gate of the Odeon Circle on its planted island: four round red posts, a blank panel of
 * grey-blue and gold, a great roof of orange tile and a lower one on each wing, dragons after a
 * pearl on the ridge. Round it a granite wall and a hedge, steps up on the east; to the north the
 * long bed that parts the two roads, a rail of key fret round it.
 */
function odeon(ctx) {
  const { track, lite } = ctx, O = ctx.orn.items;
  const F = 1.15; // (the platform's top)
  // (its footprint on the map: 5 by 13 m, its broad sides east and west)
  const cx = 484.45, cz = 367.55;
  const own = ctx.geo.buildings.findIndex((b) => inRing(b.pts, cx, cz));
  if (own >= 0) ctx.own.add(own); // (the map has the gate itself as a building)
  const S = frame(ctx, cx, cz, 1, 0.02, F);
  const ORANGE = C('#dd8a2c'), RIM = C('#c96a1c'), SLATE = C('#4b6a7c'), SLATED = C('#2f4753');
  const px = 3.05, pz = 1.75;
  for (const x of [-px, px]) for (const z of [-pz, pz]) {
    S.turned('flood', x, z, [[0.4, 0.5], [0.385, 8.2]], lite ? 8 : 16, RED);
    S.turned('stone', x, z, [[0.7, 0], [0.7, 0.22], [0.58, 0.28], [0.62, 0.42], [0.46, 0.6]], lite ? 8 : 16, C('#eceae2'));
    const q = S.p(x, 0, z);
    ctx.world.solids?.offer(q[0], q[2], 0.5, 0.5, S.ry, 0, 9, false, 'concrete');
    // a white carved stay at the foot of each, outside
    const d = Math.sign(x);
    for (const f of [1, -1]) S.quad('flood', [x + d * 0.4, 0, z], [x + d * 1.25, 0, z], [x + d * 1.05, 0.7, z], [x + d * 0.4, 2.1, z], [0, 0, f], C('#eceae2'), 1);
    S.quad('flood', [x + d * 1.25, 0, z - 0.14], [x + d * 1.25, 0, z + 0.14], [x + d * 0.4, 2.1, z + 0.14], [x + d * 0.4, 2.1, z - 0.14], [d, 0.4, 0], C('#eceae2'), 1);
  }
  // the beams front and back, the name's panel between, ties across
  for (const [f, z] of [[1, pz], [-1, -pz]]) {
    const back = f < 0, o = z + f * 0.262;
    S.box('flood', -px - 0.2, px + 0.2, 4.15, 5.15, Math.min(z - 0.24, z + 0.24), Math.max(z - 0.24, z + 0.24), SLATED, 'fkbt');
    S.cell(O.beam_dragon, -2.6, 2.6, 4.2, 5.1, o, { back });
    S.box('flood', -px - 0.2, px + 0.2, 7.35, 8.3, Math.min(z - 0.24, z + 0.24), Math.max(z - 0.24, z + 0.24), SLATED, 'fkbt');
    S.cell(O.beam_dragon, -2.6, 2.6, 7.4, 8.25, o, { back });
    S.box('flood', -px + 0.4, px - 0.4, 5.15, 7.35, z - 0.12, z + 0.12, SLATE, 'fk');
    S.cell(O.panel_odeon, -2.05, 2.05, 5.28, 7.22, z + f * 0.142, { back });
    for (const d of [-1, 1]) S.box('flood', d * 2.34 - 0.22, d * 2.34 + 0.22, 5.3, 7.2, z - 0.15, z + 0.15, C('#d9d2ae'), 'fk');
    // braces in the corners under it
    for (const d of [-1, 1]) {
      const [a, b, c, e] = O.brace.uv, x0 = d * (px - 0.36), x1 = d * (px - 1.75);
      for (const g of [1, -1]) S.quad('ornCut', [x0, 3.15, z], [x1, 3.15, z], [x1, 4.16, z], [x0, 4.16, z], [0, 0, g], WHITE, 1, [a, b, c, b, c, e, a, e]);
    }
  }
  for (const x of [-px, px]) for (const y of [4.4, 7.5]) S.box('flood', x - 0.2, x + 0.2, y, y + 0.6, -pz, pz, SLATED, 'lrb');
  // the wings: beams out from the posts, their own brackets and roofs
  for (const d of [-1, 1]) {
    const x0 = d * px, x1 = d * 5.7, a = Math.min(x0, x1), b = Math.max(x0, x1);
    for (const [f, z] of [[1, pz - 0.25], [-1, -pz + 0.25]]) {
      S.box('flood', a, b, 4.35, 5.05, z - 0.2, z + 0.2, SLATED, 'fkbt');
      S.cell(O.beam_lotus, a + 0.45, b - 0.05, 4.4, 5.0, z + f * 0.222, { back: f < 0 });
    }
    S.box('flood', Math.min(x1, x1 - d * 0.2), Math.max(x1, x1 - d * 0.2), 4.35, 5.05, -pz + 0.1, pz - 0.1, SLATED, 'lrb');
    brackets(S, a + (d > 0 ? 0.4 : 0), b - (d > 0 ? 0 : 0.4), 5.05, 6.2, 1.55, 0.85, 3, { lite, ends: [d] });
    const H = frame(ctx, ...((q) => [q[0], q[2]])(S.p(d * (px + 0.1), 0, 0)), S.nx, S.nz, F);
    sweptRoof(H, 6.15, (3.9 + 0.1) * 2, 5.5, 1.35, { lift: 0.8, hip: 1.2, tile: ORANGE, rim: RIM, under: SLATED, ridge: ORANGE, tip: RIM, rafter: C('#8fb0b8'), lite, half: d, thick: 0.18 });
  }
  brackets(S, -px - 0.3, px + 0.3, 8.3, 9.5, 1.95, 1.0, 3, { lite, ends: [-1, 1] });
  const top = sweptRoof(S, 9.45, 10.6, 6.9, 1.75, { lift: 1.05, hip: 1.7, tile: ORANGE, rim: RIM, under: SLATED, ridge: ORANGE, tip: RIM, rafter: C('#8fb0b8'), lite, thick: 0.2 });
  flamePearl(S, 0, 11.35, 0.4, { lite });
  for (const d of [-1, 1]) ridgeDragon(S, d * 3.2, d * 1.05, 11.3, 0.16, { lite, body: C('#d9b86a'), mane: C('#a8542a') });
  if (!lite) for (const d of [-1, 1]) for (const f of [-1, 1]) for (let q = 0; q < 3; q++) {
    // (a file of small beasts down each hip, their feet on its ridge)
    const p = top(d, 0.5 + q * 0.15, f);
    lion(S, p[0], p[2], p[1] + 0.13, 0.42, RIM, { lite: true, cub: 0 });
  }

  // ---- the platform (8 m from its middle: the photographs): a low round granite wall with a hedge on it,
  // open on the east, where the steps come up between two lions
  const mx = 485.2, mz = 367.2, R = 8, N = lite ? 26 : 46;
  const B = (k) => ctx.cb.get(mx, mz, k);
  const D = new Stand(mx, mz, 1, 0.02, 0, B); // (it looks east: x runs north)
  const gap = 0.46; // (half the opening, in radians)
  const ring = (r, a) => [Math.sin(a) * r, Math.cos(a) * r];
  const GRAN = C('#a7a49c'), PAVE = C('#c9c5ba'), DARK = C('#6a6c6d'), STEEL = C('#b9bdbf');
  for (let k = 0; k < N; k++) {
    const a0 = gap + ((Math.PI * 2 - gap * 2) * k) / N, a1 = gap + ((Math.PI * 2 - gap * 2) * (k + 1)) / N, am = (a0 + a1) / 2;
    const n = [Math.sin(am), 0, Math.cos(am)], ni = [-n[0], 0, -n[2]];
    const q = (r, y) => [[ring(r, a0)[0], y, ring(r, a0)[1]], [ring(r, a1)[0], y, ring(r, a1)[1]]];
    // (mapped by the metre round the ring: the stone's slabs, the hedge's leaves)
    const U = (key, v0, v1) => {
      const M = key === 'hedge' ? HEDGE_M : SLAB[0], u0 = (a0 * R) / M, u1 = (a1 * R) / M;
      return [u0, v0 / M, u1, v0 / M, u1, v1 / M, u0, v1 / M];
    };
    const wall = (key, r, y0, y1, nn, col, k0 = 1) => {
      const [a, b] = q(r, y0), [c, d] = q(r, y1);
      D.quad(key, a, b, d, c, nn, col, k0, U(key, y0, y1));
    };
    const flat = (key, r0, r1, y, col, kk = 1) => {
      const [a, b] = q(r0, y), [c, d] = q(r1, y);
      D.quad(key, a, b, d, c, [0, 1, 0], col, kk, U(key, r0, r1));
    };
    wall('stone', R + 0.12, DECK, 0.42, n, GRAN, 0.72);
    flat('stone', R, R + 0.12, 0.42, GRAN, 0.95);
    wall('stone', R, 0.42, 1.12, n, GRAN, 0.86);
    wall('stone', R + 0.05, 1.12, 1.26, n, GRAN, 1);
    flat('stone', R - 0.42, R + 0.05, 1.26, GRAN, 1.12);
    // the hedge behind it, clipped square, and its earth's edge
    wall('hedge', R - 0.42, 1.2, 1.98, n, WHITE, 0.92);
    flat('hedge', R - 1.35, R - 0.42, 1.98, WHITE, 1.12);
    wall('hedge', R - 1.35, F, 1.98, ni, WHITE, 0.74);
    // the floor
    const [a, b] = q(R - 1.3, F);
    D.quad('stone', [0, F, 0], a, b, b, [0, 1, 0], PAVE, 0.95);
  }
  const w = Math.sin(gap) * R, z0 = Math.cos(gap) * R - 0.2;
  D.quad('stone', [-w, F, 0], [w, F, 0], [w, F, z0], [-w, F, z0], [0, 1, 0], PAVE, 0.95);
  for (const d of [-1, 1]) D.quad('hedge', [d * w, F, z0 - 1.9], [d * w, F, z0 - 0.2], [d * w, 1.98, z0 - 0.2], [d * w, 1.98, z0 - 1.3], [-d, 0, 0], WHITE, 0.8);
  for (let k = 0; k < 6; k++) {
    const y = F - k * 0.155, z = z0 + k * 0.34;
    D.box('stone', -w, w, DECK, y - (k ? 0 : 0.002), z - (k ? 0.02 : 0), z + 0.34, DARK, 'flrt', 1.02);
    D.box('stone', -w + 0.012, w - 0.012, y - 0.035, y + 0.008, z + 0.28, z + 0.36, C('#8f9192'), 'ftb', 1);
  }
  for (const d of [-1, 1]) {
    const x = d * (w + 0.72);
    D.box('stone', x - 0.62, x + 0.62, DECK, 0.5, z0 - 0.62, z0 + 1.0, C('#bdb9ae'), 'fklrt', 0.95);
    D.box('stone', x - 0.54, x + 0.54, 0.5, 1.72, z0 - 0.54, z0 + 0.92, C('#d6d2c7'), 'fklr');
    D.box('stone', x - 0.64, x + 0.64, 1.72, 1.88, z0 - 0.64, z0 + 1.02, C('#e6e3da'), 'fklrtb');
    lion(D, x, z0 + 0.12, 1.88, 1.4, C('#efede6'), { lite, cub: -d });
    // the steel rails beside the steps, on the platform's edge
    const rail = (x0, x1, z, y) => {
      for (const v of [0.3, 0.52, 0.74, 0.96]) D.box('plain', x0, x1, y + v, y + v + 0.035, z - 0.018, z + 0.018, STEEL, 'fktb');
      for (const v of [x0, x1]) D.box('plain', v - 0.05, v + 0.05, y, y + 1.1, z - 0.05, z + 0.05, STEEL, 'fklrt');
    };
    if (!lite) rail(d > 0 ? w - 1.7 : -w, d > 0 ? w : -w + 1.7, z0 - 0.12, F);
  }
  // two masts of floodlights at its back, turned to the gate
  for (const d of [-1, 1]) {
    const x = d * 5.0, z = -3.5;
    D.turned('plain', x, z, [[0.16, F], [0.16, F + 0.2], [0.09, F + 0.24], [0.07, F + 5.4]], 7, C('#2f3336'));
    for (const e of [-1, 1]) {
      const u = x + e * 0.36;
      D.box('plain', u - 0.27, u + 0.27, F + 5.3, F + 5.76, z - 0.2, z + 0.12, C('#24282a'), 'fklrtb');
      D.quad('lamp', [u - 0.23, F + 5.34, z + 0.13], [u + 0.23, F + 5.34, z + 0.13], [u + 0.23, F + 5.72, z + 0.13], [u - 0.23, F + 5.72, z + 0.13], [0, 0, 1], C('#fff2cf'));
    }
  }
  // clipped balls of bush in square white tubs, out on the paving before the steps
  for (const [x, z] of [[-6.4, 10.6], [-3.6, 12.6], [3.6, 12.6], [6.4, 10.6]]) {
    const q = D.p(x, 0, z);
    if (track.hwAt && nearKerb(ctx, q[0], q[2]) < 1.6) continue;
    D.box('stone', x - 0.42, x + 0.42, DECK, 0.92, z - 0.42, z + 0.42, C('#e4e1d8'), 'fklr', 0.96);
    D.box('stone', x - 0.47, x + 0.47, 0.84, 0.94, z - 0.47, z + 0.47, C('#efece4'), 'fklrtb');
    D.blob('hedge', [x, 1.5, z], [0.6, 0.6, 0.6], WHITE, { n: lite ? 8 : 14, m: lite ? 5 : 9, tile: HEDGE_M });
    ctx.world.occ.markRect(q[0], q[2], 1.2, 1.2, 0, 3);
    ctx.world.solids?.offer(q[0], q[2], 0.47, 0.47, D.ry, 0, 1.9, false, 'concrete');
  }
  ctx.world.occ.markRect(mx, mz, R * 2, R * 2, 0, 3);
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, [x, z] = ring(R - 0.35, a);
    ctx.world.solids?.offer(mx + x, mz + z, 1.6, 0.45, a, 0, 1.9, false, 'concrete');
  }
  {
    const q = D.p(0, 0, z0 + 0.8);
    ctx.world.solids?.offer(q[0], q[2], w + 1.3, 1.1, D.ry, 0, 1.0, false, 'concrete');
    ctx.world.occ.markRect(q[0], q[2], 2 * w + 2.8, 2.6, D.ry, 3);
  }
  tail(ctx, mx, mz, R);
}
/** The bed between the two roads north of the gate: a granite plinth, key-fret rails between posts, round bushes. */
/** m from (x, z) to the nearest point of the lap's kerb. */
function nearKerb(ctx, x, z) {
  const d = ctx.far(x, z);
  return d - ctx.track.hwAt(ctx.far.i);
}

function tail(ctx, mx, mz, R) {
  const { track, lite } = ctx, O = ctx.orn.items, m = track.layout.marks;
  const GRAN = C('#a7a49c'), IRON = C('#23292b');
  const side = (s0, s1) => {
    const n = Math.round((s1 - s0) / 2.1), P = [];
    for (let k = 0; k <= n; k++) {
      const s = s0 + ((s1 - s0) * k) / n;
      const p = at(track, s, track.hwAt(track.indexAt(s % track.length)) + 0.35 + 1.25, {});
      if (Math.hypot(p.x - mx, p.z - mz) < R + 1.4) continue;
      P.push([p.x, p.z]);
    }
    return P;
  };
  const a = track.cpS[m.traimit], b = track.cpS[m.yaowaratE];
  const E = side(a - 6, a + 74), W = side(b + 8, b + 70); // (going north on the east road's bank is going back along the lap)
  if (E.length < 2 || W.length < 2) return;
  // (one ring: up the west bank, back down the east one)
  const ring = [...W, ...E];
  let A = 0;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    A += p[0] * q[1] - q[0] * p[1];
  });
  if (A > 0) ring.reverse();
  let cx = 0, cz = 0;
  for (const p of ring) (cx += p[0] / ring.length), (cz += p[1] / ring.length);
  const B = (k) => ctx.cb.get(cx, cz, k), w = new Wrap(ring, B), flat = ring.flatMap((p) => p);
  w.band('stone', 0, w.W, DECK, 0.62, -0.32, 0, GRAN, 'ft');
  w.cap('grass', 0.6, WHITE, -0.3, 0.9);
  // (a low clipped hedge inside the rail, all the way round)
  if (!lite) w.band('hedge', 0, w.W, 0.5, 1.12, -0.85, -0.4, WHITE, 'ft', 0.95, HEDGE_M);
  w.bays(2.05, (u, c) => w.wall('ornCut', u - c / 2, u + c / 2, 0.62, 1.42, -0.15, WHITE, 1, 1, { uv: O.fret_rail.uv }));
  w.band('plain', 0, w.W, 1.4, 1.47, -0.19, -0.1, IRON, 'ftb');
  for (let u = 0; u < w.W; u += 8.2) {
    // (square posts, whole from every side: the bed is seen across from the other road too)
    const q = w.at(u, 0), T = frame(ctx, q.x, q.z, q.nx, q.nz, 0);
    T.box('stone', -0.21, 0.21, DECK, 1.62, -0.36, 0.06, C('#c4c0b5'), 'fklr');
    T.box('stone', -0.26, 0.26, 1.62, 1.74, -0.41, 0.11, C('#d9d6cc'), 'fklrtb');
  }
  // round bushes down the middle, wherever there is room
  for (const e of w.E) ctx.world.solids?.offer((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2, e.L / 2, 0.2, Math.atan2(e.nx, e.nz), 0, 1.45, false, 'concrete');
  for (let k = 0; k < Math.min(W.length, 22); k += 2) {
    const p = W[k];
    let q = E[0], d = Infinity;
    for (const e of E) {
      const l = Math.hypot(e[0] - p[0], e[1] - p[1]);
      if (l < d) [d, q] = [l, e];
    }
    const x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2;
    if (d < 3 || !inRing(flat, x, z)) continue;
    const r = Math.min(1.15, d * 0.3);
    frame(ctx, x, z, 0, 1, 0).blob('hedge', [0, 0.6 + r * 0.62, 0], [r, r * 0.86, r], WHITE, { n: lite ? 8 : 16, m: lite ? 5 : 9, tile: HEDGE_M });
  }
  for (let i = 0; i < ring.length; i++) ctx.world.occ.markPoint(ring[i][0], ring[i][1], 3);
  KIT.markPoly(ctx.world, flat, ring.length);
}

// ------------------------------------------------------------------ Chinese halls

/** A shrine's hall: granite or painted walls, red posts, a deep swept roof with dragons on its ridge. */
function hall(ctx, S, w, d, h, { tile = C('#3f8f5a'), rim = C('#d9a13a'), wall = C('#b98d7e'), ridge = C('#2f7a4f'), rise = 2.4, dragons = true, door = true, posts = 4, board = 'board_hall', green = null } = {}) {
  const { lite } = ctx, O = ctx.orn.items;
  const x = w / 2, z0 = -d / 2, z1 = d / 2, porch = 1.8;
  S.box('stone', -x - 0.4, x + 0.4, 0, 0.55, z0 - 0.3, z1 + 0.5, STONE, 'fklrt', 0.95);
  S.box('stone', -x, x, 0.55, h, z0, z1 - porch, wall, 'fklr', 0.95);
  // the front wall: a doorway between painted panels
  const f = z1 - porch + 0.02;
  if (door) {
    S.box('flood', -1.35, 1.35, 0.55, 3.5, f - 0.02, f + 0.14, REDD, 'flrt');
    S.quad('bk', [-1.1, 0.55, f + 0.16], [1.1, 0.55, f + 0.16], [1.1, 3.25, f + 0.16], [-1.1, 3.25, f + 0.16], [0, 0, 1], WHITE, 1, KIT.cellUv(ctx.bk.items.in_temple));
    for (const e of [-1, 1]) {
      S.cell(O.red_panel, e * 2.6 - 0.95, e * 2.6 + 0.95, 0.75, 1.75, f + 0.004);
      S.cell(O.beam_lotus, e * 2.6 - 0.95, e * 2.6 + 0.95, 1.9, 2.85, f + 0.004);
      S.box('flood', e * (x - 1.05) - 0.3, e * (x - 1.05) + 0.3, 0.9, h - 0.5, f, f + 0.08, RED, 'flr');
    }
    const bw = Math.min(2.4, x * 0.6);
    S.box('flood', -bw - 0.06, bw + 0.06, 3.5, 3.6 + bw * 0.39, f - 0.02, f + 0.24, REDD, 'flrtb');
    S.cell(O[board], -bw, bw, 3.55, 3.55 + bw * 0.39, f + 0.26);
  }
  for (let k = 0; k < posts; k++) {
    const u = -x + 0.35 + ((w - 0.7) * k) / (posts - 1);
    S.turned('flood', u, z1 - 0.3, [[0.21, 0.8], [0.2, h]], lite ? 7 : 12, RED);
    S.turned('stone', u, z1 - 0.3, [[0.34, 0.55], [0.34, 0.7], [0.24, 0.84]], lite ? 7 : 12, STONE);
  }
  S.box('flood', -x, x, h - 0.5, h, z1 - 0.45, z1 - 0.15, BLUE, 'fkb');
  for (let k = 0; k < 3; k++) S.cell(O.strip, -x + (w * k) / 3, -x + (w * (k + 1)) / 3, h - 0.46, h - 0.04, z1 - 0.12);
  brackets(S, -x, x, h, h + 0.7, z1 - 0.3, 0.6, 2, { lite: true, sides: [1] });
  sweptRoof(S, h + 0.65, w + 2.4, d + 2.4, rise, { lift: 0.75, hip: 0.9, tile, rim, under: green || GREEND, ridge, tip: GOLD, rafter: GOLD, lite });
  if (dragons) {
    flamePearl(S, 0, h + 0.75 + rise, 0.3, { lite });
    for (const e of [-1, 1]) ridgeDragon(S, e * Math.min(3.4, x * 0.75), e * 0.95, h + 0.72 + rise, 0.15, { lite, body: C('#d6cf7a'), mane: C('#c8421f') });
  }
}
/** Its own frame on the map's outline k: the middle, facing the lap; [frame, width, depth]. */
function standOn(ctx, k, face) {
  const P = outline(ctx.geo, k);
  let cx = 0, cz = 0;
  for (const p of P) (cx += p[0] / P.length), (cz += p[1] / P.length);
  // (the side it faces: the longest edge whose way out is nearest `face`)
  let best = -2, e0 = null;
  P.forEach((a, i) => {
    const b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
    const v = nx * face[0] + nz * face[1];
    if (L > 3 && v > best) [best, e0] = [v, { nx, nz }];
  });
  const S = frame(ctx, cx, cz, e0.nx, e0.nz, DECK);
  let w = 0, d = 0;
  for (const p of P) {
    w = Math.max(w, Math.abs((p[0] - cx) * S.rx + (p[1] - cz) * S.rz) * 2);
    d = Math.max(d, Math.abs((p[0] - cx) * S.nx + (p[1] - cz) * S.nz) * 2);
  }
  ctx.own.add(k);
  KIT.markPoly(ctx.world, P.flatMap((p) => p), P.length);
  return [S, w, d];
}
/** The frame at (s, d), facing the road. */
const facing = (ctx, s, d, sg, y = DECK) => {
  const p = at(ctx.track, s, d * sg, {});
  return frame(ctx, p.x, p.z, -p.rx * sg, -p.rz * sg, y);
};
/** Paving over a court: [s, d] corners, the first two along the street: a slab's thickness up from the footpath, its edge there. */
function court(ctx, pts, sg, col = C('#c4beb2'), y = DECK + 0.03) {
  const P = pts.map(([s, d]) => spot(ctx, s, d, sg));
  const S = frame(ctx, P[0][0], P[0][1], 0, 1, 0);
  const q = P.map((p) => [(p[0] - P[0][0]) * 1, y, p[1] - P[0][1]]);
  const nx = -(q[1][2] - q[0][2]), nz = q[1][0] - q[0][0], out = (q[2][0] - q[1][0]) * nx + (q[2][2] - q[1][2]) * nz > 0 ? -1 : 1;
  S.quad('stone', [q[0][0], DECK - 0.05, q[0][2]], [q[1][0], DECK - 0.05, q[1][2]], q[1], q[0], [nx * out, 0, nz * out], col, 0.8);
  S.quad('stone', q[0], q[1], q[2], q[3], [0, 1, 0], col, 0.95, P.flatMap((p) => [p[0] / SLAB[0], p[1] / SLAB[1]]));
}

/** The guild's hall: its gate in a wall hung with banners, a court, the hall under a green roof behind. */
function guild(ctx) {
  const O = ctx.orn.items, { lite } = ctx, sg = -1, d = 8.6;
  clear(ctx, [[2305, 7], [2331, 7], [2331, 34], [2305, 34]], sg);
  court(ctx, [[2305.3, d], [2330.7, d], [2330.7, 30], [2305.3, 30]], sg);
  // the wall, the banners on it
  const wall = (s0, s1, h, cell) => {
    const n = Math.max(1, Math.round((s1 - s0) / 5.6));
    for (let k = 0; k < n; k++) {
      const a = spot(ctx, s0 + ((s1 - s0) * k) / n, d, sg), b = spot(ctx, s0 + ((s1 - s0) * (k + 1)) / n, d, sg);
      const f = new Face(a, b, (q) => ctx.cb.get(a[0], a[1], q));
      f.box('stone', 0, f.W, 0, h, -0.25, 0, C('#cfc5b2'), 'ft', 0.95);
      f.q('stone', f.p(f.W, 0, -0.25), f.p(0, 0, -0.25), f.p(0, h, -0.25), f.p(f.W, h, -0.25), KIT.NOUV, [-f.nx, 0, -f.nz], C('#cfc5b2'), 0.8);
      f.box('flood', 0, f.W, h, h + 0.16, -0.36, 0.1, C('#8c3524'), 'ftb');
      if (cell) f.cell(cell, 0.15, f.W - 0.15, DECK + 0.7, DECK + 0.7 + (f.W - 0.3) * 0.34, 0.02, WHITE, 1, 1, 'orn');
      ctx.world.solids?.offer((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, f.W / 2, 0.2, f.ry, 0, h, false, 'concrete');
    }
  };
  wall(2305.3, 2317.9, 3.3, O.festival);
  // to the right of the gate a printed hoarding: work going on
  for (let k = 0; k < 2; k++) {
    const a = spot(ctx, 2324.1 + k * 3.3, d, sg), b = spot(ctx, 2324.1 + (k + 1) * 3.3, d, sg), f = new Face(a, b, (q) => ctx.cb.get(a[0], a[1], q));
    f.cell(O.foliage, 0, f.W, 0, 3.0, 0, WHITE, 0.9, 1, 'orn', k / 2, (k + 1) / 2);
    f.q('wall', f.p(f.W, 0, -0.05), f.p(0, 0, -0.05), f.p(0, 3, -0.05), f.p(f.W, 3, -0.05), KIT.NOUV, [-f.nx, 0, -f.nz], C('#9a9c98'), 0.8);
    ctx.world.solids?.offer((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, f.W / 2, 0.12, f.ry, 0, 3, false, 'metal');
  }
  // the gate: two red posts, a board over them, a dark roof with its dragons, yellow lanterns
  const S = facing(ctx, 2321, d + 0.2, sg);
  for (const e of [-1, 1]) {
    S.box('flood', e * 2.5 - 0.32, e * 2.5 + 0.32, 0, 4.4, -0.32, 0.32, RED, 'fklr');
    S.box('stone', e * 2.5 - 0.46, e * 2.5 + 0.46, 0, 0.75, -0.46, 0.46, STONE, 'fklrt');
    S.box('stone', e * 2.5 - 0.42, e * 2.5 + 0.42, 0, 0.6, 0.6, 1.5, STONE, 'fklrt');
    lion(S, e * 2.5, 1.0, 0.6, 0.95, STONE, { lite, cub: -e });
    lantern(S, e * 1.6, 3.05, 0.1, 0.3, C('#ffc933'), lite, 3.62);
    // its leaves, folded back
    S.box('plain', e * 2.12 - 0.05, e * 2.12 + 0.05, 0.05, 3.1, -1.9, -0.3, C('#8c1a16'), 'lrkt');
  }
  S.box('flood', -2.8, 2.8, 3.6, 4.6, -0.3, 0.3, REDD, 'fkbt');
  S.cell(O.board_hall, -2.25, 2.25, 3.66, 4.54, 0.33);
  S.cell(O.beam_dragon, -2.25, 2.25, 3.66, 4.54, -0.33, { back: true });
  brackets(S, -2.9, 2.9, 4.6, 5.2, 0.3, 0.7, 2, { lite: true, ends: [-1, 1] });
  sweptRoof(S, 5.15, 8.2, 3.6, 1.25, { lift: 0.7, hip: 0.8, tile: C('#5a4038'), rim: C('#c9862c'), under: GREEND, ridge: C('#7a2f24'), tip: GOLD, rafter: GOLD, lite });
  flamePearl(S, 0, 6.55, 0.24, { lite });
  for (const e of [-1, 1]) ridgeDragon(S, e * 2.5, e * 0.75, 6.5, 0.12, { lite, body: C('#dcd08a') });
  // the hall
  const H = facing(ctx, 2319, 25, sg);
  hall(ctx, H, 15, 9, 5.4, { tile: C('#3a8a57'), ridge: C('#2f7a4f'), rise: 2.7 });
  for (const x of [-4.5, -1.6, 1.6, 4.5]) lantern(H, x, 4.6, 4.9, 0.36, C('#e8301c'), lite, 6.1);
  // an urn in the court
  const U = facing(ctx, 2320, 16, sg);
  U.turned('gold', 0, 0, [[0.5, 0], [0.55, 0.12], [0.3, 0.3], [0.62, 0.7], [0.7, 0.95], [0.6, 1.0], [0.6, 0.94]], lite ? 8 : 14, C('#c99a3c'));
}

/** The shrine by the hospital: a white-dragoned gate of three bays, a paved court, its hall set back; a kiosk, a low red wall. */
function shrine(ctx) {
  const O = ctx.orn.items, { lite } = ctx, sg = -1, d = 13.2;
  const T = C('#b8642c'), RIM = C('#e0a540');
  court(ctx, [[3077, 9.4], [3120, 9.4], [3121, 40], [3079, 52]], sg);
  // ---- the gate
  const S = facing(ctx, 3093, d, sg);
  const X = [-4.15, -1.95, 1.95, 4.15];
  X.forEach((x, k) => {
    const mid = k === 1 || k === 2, h = mid ? 6.0 : 4.6;
    S.box('flood', x - 0.26, x + 0.26, 0, h, -0.26, 0.26, RED, 'fklr');
    S.box('stone', x - 0.4, x + 0.4, 0, 0.85, -0.7, 0.7, STONE, 'fklrt');
    const q = S.p(x, 0, 0);
    ctx.world.solids?.offer(q[0], q[2], 0.42, 0.7, S.ry, 0, 6, false, 'concrete');
  });
  const beam = (x0, x1, y, cell, h = 0.85) => {
    S.box('flood', x0, x1, y, y + h, -0.24, 0.24, C('#1f6f7a'), 'fkbt');
    for (const back of [false, true]) S.cell(cell, x0 + 0.08, x1 - 0.08, y + 0.05, y + h - 0.05, back ? -0.27 : 0.27, { back });
  };
  beam(-1.95, 1.95, 4.1, O.beam_dragon, 0.8);
  beam(-1.95, 1.95, 4.95, O.board_fu, 0.98);
  for (const e of [-1, 1]) beam(Math.min(e * 1.95, e * 4.15), Math.max(e * 1.95, e * 4.15), 3.55, O.beam_lotus, 0.85);
  brackets(S, -2.3, 2.3, 5.98, 6.6, 0.24, 0.85, 2, { lite: true, ends: [-1, 1] });
  sweptRoof(S, 6.55, 6.9, 3.6, 1.2, { lift: 0.7, hip: 0.9, tile: T, rim: RIM, under: GREEND, ridge: T, tip: C('#efece0'), rafter: GOLD, lite });
  flamePearl(S, 0, 7.9, 0.24, { lite });
  for (const e of [-1, 1]) {
    ridgeDragon(S, e * 2.4, e * 0.75, 7.85, 0.13, { lite, body: C('#f1efe6'), mane: C('#3f8f9a') });
    brackets(S, Math.min(e * 2.2, e * 4.3), Math.max(e * 2.2, e * 4.3), 4.4, 4.95, 0.24, 0.7, 2, { lite: true, ends: [e] });
    const H = frame(ctx, ...((q) => [q[0], q[2]])(S.p(e * 2.2, 0, 0)), S.nx, S.nz, DECK);
    sweptRoof(H, 4.9, 3.1 * 2, 3.0, 0.95, { lift: 0.6, hip: 0.7, tile: T, rim: RIM, under: GREEND, ridge: T, tip: C('#efece0'), rafter: GOLD, lite, half: e });
  }
  // ---- the low wall to its right, red and white panels under a green coping; the same short of the kiosk
  const low = (s0, s1) => {
    const n = Math.max(1, Math.round((s1 - s0) / 2.1));
    for (let k = 0; k < n; k++) {
      const a = spot(ctx, s0 + ((s1 - s0) * k) / n, d, sg), b = spot(ctx, s0 + ((s1 - s0) * (k + 1)) / n, d, sg), f = new Face(a, b, (q) => ctx.cb.get(a[0], a[1], q));
      f.box('stone', 0, f.W, 0, 1.5, -0.24, 0, C('#dcd8cc'), 'ft', 0.95);
      f.q('stone', f.p(f.W, 0, -0.24), f.p(0, 0, -0.24), f.p(0, 1.5, -0.24), f.p(f.W, 1.5, -0.24), KIT.NOUV, [-f.nx, 0, -f.nz], C('#dcd8cc'), 0.8);
      f.cell(O.red_panel, 0.16, f.W - 0.16, DECK + 0.25, 1.36, 0.02, WHITE, 1, 1, 'orn');
      f.box('glaze', 0, f.W, 1.5, 1.72, -0.4, 0.16, C('#2f8a5a'), 'ftb');
      ctx.world.solids?.offer((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, f.W / 2, 0.2, f.ry, 0, 1.6, false, 'concrete');
    }
  };
  low(3098, 3116);
  low(3085.6, 3088.4);
  // the kiosk on the left, its roof of teal tile
  const K = facing(ctx, 3081.4, d + 0.8, sg);
  K.box('stone', -2.4, 2.4, 0, 0.9, -1.4, 1.4, C('#d9cfb8'), 'fklr');
  K.quad('bk', [-2.2, 0.9, -1.2], [2.2, 0.9, -1.2], [2.2, 2.5, -1.2], [-2.2, 2.5, -1.2], [0, 0, 1], WHITE, 1, KIT.cellUv(ctx.bk.items.in_temple));
  for (const x of [-2.3, 2.3]) for (const z of [-1.3, 1.3]) K.box('flood', x - 0.12, x + 0.12, 0.9, 2.7, z - 0.12, z + 0.12, RED, 'fklr');
  K.box('stone', -2.4, 2.4, 0.9, 2.7, -1.39, -1.3, C('#d9cfb8'), 'k');
  sweptRoof(K, 2.65, 6.2, 4.2, 1.3, { lift: 0.55, hip: 0.8, tile: C('#2c8a88'), rim: C('#d9a13a'), under: C('#7a1f16'), ridge: C('#1f6f70'), tip: GOLD, rafter: RED, lite });
  // ---- the halls behind
  const face = [S.nx, S.nz];
  for (const [s, dd, o] of [[3103, 46, { tile: T, rim: RIM, ridge: C('#8c3a22'), rise: 3.4, wall: C('#c98b6a'), board: 'lintel_hall' }], [3101, 34, { tile: C('#2f8a5a'), rise: 1.8, posts: 3, wall: C('#d6c8ae'), door: false, dragons: false }], [3116, 25, { tile: C('#2c8a88'), rise: 1.9, posts: 3, wall: C('#d6c8ae'), dragons: false, door: false }]]) {
    const k = find(ctx, s, dd, sg);
    if (k < 0) continue;
    const [H, w, dp] = standOn(ctx, k, face);
    hall(ctx, H, w - 0.8, dp - 0.8, o.rise > 3 ? 6.2 : 4.4, o);
  }
  const L = facing(ctx, 3093, d + 12, sg);
  L.turned('gold', 0, 0, [[0.6, 0], [0.62, 0.15], [0.34, 0.36], [0.72, 0.85], [0.82, 1.15], [0.7, 1.2], [0.7, 1.12]], lite ? 8 : 14, C('#c99a3c'));
}

/** The street gate of Wat Mangkon: a cream block of the temple's over a passage, green-roofed pavilions and lions before it. */
function watGate(ctx) {
  const O = ctx.orn.items, { lite } = ctx, sg = -1, d = 8.9;
  clear(ctx, [[2096, 7], [2118, 7], [2118, 26], [2096, 26]], sg);
  const cm = 2107, half = 3.1, H = 29, G = 7.2;
  const blockOf = (s0, s1) => job(ctx, ringOf(ctx, [[s0, d], [s1, d], [s1, d + 14], [s0, d + 14]], sg), { H, seed: Math.round(s0), wall: '#e3d6b6', trim: '#efe6cd', night: 0.3, kind: 'old' });
  const CREAM = C('#e3d6b6');
  // the two feet of it and the storeys that run over the way in
  for (const [s0, s1] of [[2096.2, cm - half], [cm + half, 2117.8]]) {
    const st = blockOf(s0, s1), { w } = st;
    w.wall('wall', 0, w.W, 0, G, 0, st.wall, 0.78, 0.96);
    const [a, b] = along(st, s0, s1, d, sg);
    w.wall('stone', a, b, 0, 1.2, 0.05, C('#8a5a4a'), 0.8, 1);
    w.wall('orn', (a + b) / 2 - 1.1, (a + b) / 2 + 1.1, 1.7, 5.4, 0.06, WHITE, 1, 1, { uv: O.panel_name.uv });
    w.band('flood', a, b, G - 0.5, G, 0, 0.3, REDD, 'ftbe');
  }
  const st = job(ctx, ringOf(ctx, [[2096.2, d], [2117.8, d], [2117.8, d + 14], [2096.2, d + 14]], sg), { H, seed: 57, wall: '#e3d6b6', trim: '#efe6cd', solid: false, take: false, night: 0.32, kind: 'old' });
  const { w } = st, [u0, u1] = along(st, 2096.2, 2117.8, d, sg);
  for (const [a, b] of w.runs) if (a < u0 - 0.1 || a > u1 - 0.1) w.wall('wall', a, b, G, H, 0, st.wall, 0.8, 0.98);
  punched(st, u0, u1, G, 6, (H - G) / 6, { every: 1.55, ww: 0.62, h: 1.5, sill: 1.0, deep: 0.3, item: () => KIT.windowCell(st, 'louv', KIT.stateOf(st)), uvPart: [0, 0.3] });
  w.each(1.55, (u) => w.post('wall', Math.min(u1 - 0.12, Math.max(u0 + 0.12, u)), 0.24, G, H + 0.5, 0, 0.5, C('#efe6cd'), 'flrt'), u0, u1);
  cornice(w, u0, u1, H + 0.5, 0.8, 0.8, C('#efe6cd'));
  w.cap('wall', G, CREAM, 0, 0.6, false);
  flatRoof(st, H, 0.9);
  // the passage: its floor and walls, light at the end of it: the temple's own front
  const S = facing(ctx, cm, d, sg);
  S.box('stone', -half, half, 0, 0.04, -14, 0.4, C('#c9b8a4'), 't');
  for (const e of [-1, 1]) for (let k = 0; k < 4; k++) lantern(S, e * 1.7, 5.6, -1.6 - k * 3, 0.34, C('#ffb52e'), lite, G - DECK);
  // the hanging roof over the way in, dark red, on a beam each side out of the wall
  for (const e of [-1, 1]) S.box('flood', e * (half + 0.17) - 0.12, e * (half + 0.17) + 0.12, 4.72, 5.0, -0.1, 1.25, C('#6a1f1a'), 'flrbt');
  brackets(S, -half - 0.3, half + 0.3, 5.0, 5.7, 0.3, 0.9, 2, { lite: true, sides: [1] });
  const R = frame(ctx, ...((q) => [q[0], q[2]])(S.p(0, 0, 0.5)), S.nx, S.nz, DECK);
  sweptRoof(R, 5.6, half * 2 + 2.2, 3.4, 1.3, { lift: 0.7, hip: 0.8, tile: C('#8c2f28'), rim: GOLD, under: REDD, ridge: C('#6a1f1a'), tip: GOLD, rafter: GOLD, lite });
  flamePearl(R, 0, 7.0, 0.26, { lite });
  for (const e of [-1, 1]) ridgeDragon(R, e * 2.6, e * 0.8, 6.95, 0.13, { lite, body: C('#d6cf7a') });
  S.cell(O.lintel_hall, -1.7, 1.7, 4.15, 4.95, 0.262, { col: WHITE });
  S.box('flood', -1.75, 1.75, 4.1, 5.02, 0.12, 0.24, REDD, 'fklrtb');
  // the pavilions each side, over the footpath's back edge
  for (const e of [-1, 1]) {
    const P = facing(ctx, cm - e * (half + 2.4), d - 0.35, sg);
    for (const x of [-1.35, 1.35]) P.turned('flood', x, 0.35, [[0.15, 0], [0.14, 3.3]], 8, RED);
    P.box('flood', -1.6, 1.6, 2.75, 3.3, 0.2, 0.5, BLUE, 'fkb');
    P.cell(O.beam_lotus, -1.4, 1.4, 2.78, 3.27, 0.52);
    sweptRoof(P, 3.3, 4.1, 2.3, 1.0, { lift: 0.55, hip: 0.6, tile: C('#3a8f58'), rim: C('#e8c23a'), under: GREEND, ridge: C('#d9b53a'), tip: GOLD, rafter: GOLD, lite });
    lantern(P, 0, 2.3, 0.36, 0.27, C('#ffc933'), lite, 2.77);
    // the gold lions and the red rails with gold tops
    P.box('stone', -0.5, 0.5, 0, 0.7, 0.75, 1.65, C('#d9cfc0'), 'fklrt');
    lion(P, 0, 1.15, 0.7, 1.05, C('#e2b13e'), { lite, cub: e });
    const it = O.red_rail;
    for (const f of [false, true]) P.cell(it, e > 0 ? -2.3 : 0.6, e > 0 ? -0.6 : 2.3, 0, 1.05, 1.5 + (f ? -0.01 : 0), { key: 'ornCut', back: f });
  }
  // ---- the temple's front at the end of the lane
  const T = facing(ctx, cm, 44, sg);
  clear(ctx, [[2096, 34], [2118, 34], [2118, 50], [2096, 50]], sg);
  hall(ctx, T, 16, 9, 5.2, { tile: C('#2f7a5a'), ridge: C('#2f8a5a'), rise: 2.6, wall: C('#c9947e') });
  for (const x of [-5, -2.4, 2.4, 5]) lantern(T, x, 4.5, 4.9, 0.36, C('#e8301c'), lite, 5.9);
}

// ------------------------------------------------------------------ Wat Traimit

/** The straight-lined curl at a Thai gable's peak or foot. */
const curlAt = (S, x, y, z, h, dir, key = 'gold') => S.tube(key, [[x, y, z], [x + dir[0] * h * 0.16, y + h * 0.4, z + dir[1] * h * 0.16], [x + dir[0] * h * 0.05, y + h * 0.75, z + dir[1] * h * 0.05], [x + dir[0] * h * 0.3, y + h, z + dir[1] * h * 0.3]], (t) => h * (0.085 - 0.07 * t), GOLD, 5);
/**
 * A temple's roof on a frame: gables at the front and back (w wide), l long, steep and hollow,
 * `steps` shorter roofs stacked on it, an orange field in a green border, gilt boards, their
 * flames, the finials.
 */
function thaiRoof(S, y, w, l, h, { steps = 2, field = C('#d8742a'), edge = C('#2a6a44'), gable = 'gable_glass', over = 0.9, lite } = {}) {
  const O = S.O;
  for (let t = 0; t < steps; t++) {
    const up = (t * h) / 9, L = l / 2 + over - t * Math.min(1.9, l * 0.13);
    // the slope's line, from the eaves up to the ridge: a low skirt, a break, the steep upper roof
    const P = [[w / 2 + over, y + up], [w * 0.3, y + up + h * 0.36], [w * 0.29, y + up + h * 0.44], [w * 0.13, y + up + h * 0.76], [0, y + up + h]];
    for (const d of [-1, 1]) for (let k = 0; k < P.length - 1; k++) {
      const [a, ya] = P[k], [b, yb] = P[k + 1], sl = Math.hypot(b - a, yb - ya), n = [d * (yb - ya), a - b, 0];
      const quad = (z0, z1, col, f0 = 0, f1 = 1) => {
        const q = (f, z) => [d * (a + (b - a) * f), ya + (yb - ya) * f, z];
        S.quad('shingle', q(f0, z0), q(f0, z1), q(f1, z1), q(f1, z0), n, col, 0.95, [z0 / 2, (f0 * sl) / 2, z1 / 2, (f0 * sl) / 2, z1 / 2, (f1 * sl) / 2, z0 / 2, (f1 * sl) / 2], 1);
      };
      const e = Math.min(0.75, L * 0.16);
      quad(-L, -L + e, edge);
      quad(L - e, L, edge);
      const low = k === 0 || k === 2 ? Math.min(0.6, 0.55 / sl) : 0;
      if (low) quad(-L + e, L - e, edge, 0, low);
      quad(-L + e, L - e, field, low, 1);
      if (k === 0 || k === 2) {
        // the eave's board and what is under it
        S.quad('flood', [d * a, ya - 0.18, -L], [d * a, ya - 0.18, L], [d * a, ya, L], [d * a, ya, -L], [d, 0, 0], GOLD, 0.9);
        S.quad('flood', [d * a, ya - 0.18, -L], [d * a, ya - 0.18, L], [d * (a - 1.1), ya + 0.1, L], [d * (a - 1.1), ya + 0.1, -L], [0, -1, 0], C('#8a2a20'), 0.7);
      }
    }
    // the gables: the field on glass, gilt boards down the slopes, their flames, the curls
    for (const f of [1, -1]) {
      const z = f * L, it = O[gable], [ua, va, ub, vb] = it.uv;
      const g0 = [-w * 0.3, y + up + h * 0.36], g1 = [0, y + up + h - 0.1], in0 = z - f * 0.32;
      if (t === steps - 1 || t === 0) {
        S.quad('orn', [g0[0], g0[1], in0], [-g0[0], g0[1], in0], [0, g1[1], in0], [0, g1[1], in0], [0, 0, f], WHITE, 1, [ua, va, ub, va, (ua + ub) / 2, vb, (ua + ub) / 2, vb]);
        S.quad('flood', [-w * 0.42, y + up + 0.1, in0], [w * 0.42, y + up + 0.1, in0], [w * 0.3, g0[1], in0], [-w * 0.3, g0[1], in0], [0, 0, f], C('#7a1f16'), 0.95);
        S.cell(O.gold_band, -w * 0.31, w * 0.31, g0[1] - 0.16, g0[1] + 0.12, in0 + f * 0.05, { back: f < 0 });
      }
      for (const d of [-1, 1]) for (let k = 0; k < P.length - 1; k++) {
        const [a, ya] = P[k], [b, yb] = P[k + 1];
        if (Math.abs(a - b) < 0.12) continue;
        const wd = 0.3;
        S.quad('gold', [d * a, ya - wd, z + f * 0.02], [d * b, yb - wd, z + f * 0.02], [d * b, yb + 0.06, z + f * 0.02], [d * a, ya + 0.06, z + f * 0.02], [0, 0, f], GOLD, 1);
        S.quad('gold', [d * a, ya + 0.06, z + f * 0.02], [d * b, yb + 0.06, z + f * 0.02], [d * b, yb + 0.06, z - f * 0.3], [d * a, ya + 0.06, z - f * 0.3], [d * 0.5, 0.8, 0], GOLD, 0.9);
        if (!lite && k !== 1) {
          // flames along it
          const [ca, cb, cc, cd] = O.gold_crest.uv, sl = Math.hypot(b - a, yb - ya), nx = (yb - ya) / sl, ny = (a - b) / sl;
          const m = Math.max(1, Math.round(sl / 1.5));
          for (let q = 0; q < m; q++) {
            const A = [d * (a + ((b - a) * q) / m), ya + ((yb - ya) * q) / m + 0.05], E = [d * (a + ((b - a) * (q + 1)) / m), ya + ((yb - ya) * (q + 1)) / m + 0.05];
            for (const s of [1, -1]) S.quad('ornCut', [A[0], A[1], z + s * 0.015], [E[0], E[1], z + s * 0.015], [E[0] + d * nx * 0.36, E[1] + ny * 0.36, z + s * 0.015], [A[0] + d * nx * 0.36, A[1] + ny * 0.36, z + s * 0.015], [0, 0, s], WHITE, 1, [ca, cb, cc, cb, cc, cd, ca, cd]);
          }
        }
        if (k === 0 || k === 2) curlAt(S, d * a, ya, z, 0.75, [d, 0]);
      }
      curlAt(S, 0, y + up + h, z, 1.5, [0, f]);
    }
    S.box('flood', -0.14, 0.14, y + up + h - 0.1, y + up + h + 0.14, -L, L, C('#d9cfae'), 'lrt');
  }
}
/** A Thai hall on a frame: white walls, gilt windows, square posts, its roof. w across the gable, l along the ridge. */
function vihara(ctx, S, w, l, h, rh, o = {}) {
  const { lite } = ctx, O = (S.O = ctx.orn.items);
  const x = w / 2 - 0.9, z = l / 2 - 0.9;
  S.box('stone', -w / 2, w / 2, 0, 0.7, -l / 2, l / 2, MARBLE, 'fklrt', 0.95);
  S.box('stone', -x, x, 0.7, h, -z, z, C('#f2efe6'), 'fklr', 0.98);
  const win = (night) => O[night ? 'thai_win_lit' : 'thai_win'];
  for (const d of [-1, 1]) {
    // windows down the long sides, piers between
    const n = Math.max(2, Math.round((z * 2) / 2.7));
    for (let k = 0; k < n; k++) {
      const c = -z + ((k + 0.5) * 2 * z) / n, [a, b, e, f] = win(k % 3 === 1).uv, X = d * (x + 0.02);
      S.quad('orn', [X, 1.25, c - 0.62], [X, 1.25, c + 0.62], [X, 3.65, c + 0.62], [X, 3.65, c - 0.62], [d, 0, 0], WHITE, 1, [a, b, e, b, e, f, a, f]);
    }
    for (let k = 0; k <= n; k++) {
      const c = Math.min(z - 0.2, Math.max(-z + 0.2, -z + (k * 2 * z) / n));
      S.box('stone', Math.min(d * x, d * (x + 0.75)), Math.max(d * x, d * (x + 0.75)), 0.7, h, c - 0.2, c + 0.2, C('#f6f3ea'), 'fklr');
    }
    // the ends: a gilt door between two windows
    for (const [c, s] of [[0, 1.25], [-x * 0.6, 0.85], [x * 0.6, 0.85]]) S.cell(win(c === 0), c - 0.62 * s, c + 0.62 * s, 0.72, 0.72 + 2.5 * s, d * (z + 0.02), { back: d < 0 });
    for (const c of [-x + 0.22, -x * 0.32, x * 0.32, x - 0.22]) S.box('stone', c - 0.22, c + 0.22, 0.7, h, Math.min(d * z, d * (z + 0.8)), Math.max(d * z, d * (z + 0.8)), C('#f6f3ea'), 'fklr');
  }
  S.box('gold', -x - 0.8, x + 0.8, h - 0.34, h, -z - 0.85, z + 0.85, GOLD, 'fklrb');
  thaiRoof(S, h, w - 0.4, l - 0.4, rh, { ...o, lite });
}

/** A square of half-size r with its corners stepped in: [x, z] round it, in face order. */
function redented(r, n = 2, s = r * 0.12) {
  const P = [];
  const q = [];
  for (let k = 0; k <= n; k++) {
    q.push([r - (n - k) * s, r - k * s]);
    if (k < n) q.push([r - (n - k) * s, r - (k + 1) * s]);
  }
  // (the first corner's points run from the front face round to the right one)
  for (let c = 0; c < 4; c++) for (const [x, z] of q) {
    const a = (c * Math.PI) / 2, C0 = Math.round(Math.cos(a)), S0 = Math.round(Math.sin(a));
    P.push([x * C0 + z * S0, -x * S0 + z * C0]);
  }
  return P;
}
/** One storey of such a square on a frame, y0 to y1, from half-size r0 to r1. */
function redentBox(S, key, r0, r1, y0, y1, col, k = 1, top = true) {
  const A = redented(r0), B = redented(r1), n = A.length;
  for (let i = 0; i < n; i++) {
    const a = A[i], b = A[(i + 1) % n], c = B[(i + 1) % n], d = B[i];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    S.quad(key, [a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], y1, c[1]], [d[0], y1, d[1]], [-dz, (r0 - r1) * 0.5 + 0.001, dx], col, k, KIT.NOUV, k);
  }
  if (top) for (let i = 0; i < n; i++) S.quad(key, [B[i][0], y1, B[i][1]], [B[(i + 1) % n][0], y1, B[(i + 1) % n][1]], [0, y1, 0], [0, y1, 0], [0, 1, 0], col, k * 0.95);
}

/** The temple's precinct: its white wall and trees along the road, two halls, the gilded one, and the great mondop behind. */
function temple(ctx) {
  const { lite } = ctx, O = ctx.orn.items, sg = -1;
  const road = (s, d) => {
    const p = at(ctx.track, s, d * sg, {});
    return [-p.rx * sg, -p.rz * sg];
  };
  court(ctx, [[2778, 8.3], [2852, 8.3], [2853, 34], [2777, 34]], sg, C('#c9c4b8'));
  // ---- the halls on their outlines
  for (const [s, d, o] of [[2802, 27, {}], [2821, 24, {}]]) {
    const k = find(ctx, s, d, sg);
    if (k < 0) continue;
    // (their ridges run along the road)
    const [S, w, l] = standOn(ctx, k, road(s, d));
    const H = frame(ctx, S.x, S.z, S.rx, S.rz, DECK);
    vihara(ctx, H, l - 0.6, w - 0.6, 5.2, 5.4, { steps: 2, ...o });
  }
  const g = find(ctx, 2844, 15, sg);
  if (g >= 0) {
    const [S, w, l] = standOn(ctx, g, road(2844, 9));
    vihara(ctx, S, w - 0.4, l - 0.2, 6.0, 6.2, { steps: 3, gable: 'gable_glass' });
  }
  // ---- the wall along the footpath: white, posts with gilt tops, a dark rail between
  const wall = (s0, s1) => {
    const n = Math.max(1, Math.round((s1 - s0) / 2.6));
    for (let k = 0; k < n; k++) {
      const a = spot(ctx, s0 + ((s1 - s0) * k) / n, 8.35, sg), b = spot(ctx, s0 + ((s1 - s0) * (k + 1)) / n, 8.35, sg), f = new Face(a, b, (q) => ctx.cb.get(a[0], a[1], q));
      f.box('stone', 0, f.W, 0, 1.05, -0.24, 0, C('#efece2'), 'ft', 0.95);
      f.q('stone', f.p(f.W, 0, -0.24), f.p(0, 0, -0.24), f.p(0, 1.05, -0.24), f.p(f.W, 1.05, -0.24), KIT.NOUV, [-f.nx, 0, -f.nz], C('#efece2'), 0.8);
      f.box('stone', -0.2, 0.2, 0, 2.05, -0.34, 0.1, C('#f4f1e8'), 'flrkt');
      f.box('gold', -0.14, 0.14, 2.05, 2.4, -0.26, 0.02, GOLD, 'flrkt');
      for (const y of [1.2, 1.85]) f.box('plain', 0.2, f.W - 0.2, y, y + 0.05, -0.15, -0.1, C('#2c3032'), 'fkt');
      if (!lite) for (let u = 0.32; u < f.W - 0.2; u += 0.16) f.box('plain', u, u + 0.025, 1.05, 1.95, -0.14, -0.11, C('#2c3032'), 'fk');
      ctx.world.solids?.offer((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, f.W / 2, 0.2, f.ry, 0, 2, false, 'concrete');
    }
  };
  wall(2778.4, 2808);
  wall(2813.5, 2836);
  for (const s of [2783, 2790.5, 2798, 2817, 2824, 2831]) {
    const p = at(ctx.track, s, sg * 11.2, {});
    ctx.world.treeRequests.push({ x: p.x, z: p.z, type: 'round', s: 0.9 + (s % 3) * 0.08 });
  }
  mondop(ctx);
}

/** The Golden Buddha's hall: three terraces of white marble, a square storey with four gilt porches, seven gold tiers, the spire: 64 m. */
function mondop(ctx) {
  const { lite } = ctx, O = ctx.orn.items;
  const k = ctx.geo.buildings.findIndex((b) => inRing(b.pts, 552, 305));
  if (k < 0) return;
  ctx.own.add(k);
  // (it looks west, over the road)
  const S = frame(ctx, 553.5, 304.6, -0.986, 0.166, 0);
  S.O = O;
  const st = job(ctx, outline(ctx.geo, k), { H: 9, seed: 91, wall: '#e9e6dc', trim: '#f5f3ec', solid: false, night: 0.2 });
  const terrace = (w, y0, y1, col, floors) => {
    w.wall('stone', 0, w.W, y0, y1, 0, col, 0.86, 1, { tile: SLAB, from: y0 });
    const n = floors, fh = (y1 - y0) / n;
    if (!lite || floors < 2) for (let f = 0; f < n; f++) w.bays(3.4, (u) => w.wall('orn', u - 0.7, u + 0.7, y0 + f * fh + fh * 0.22, y0 + f * fh + fh * 0.22 + Math.min(2.5, fh * 0.62), 0.04, WHITE, 1, 1, { uv: O.marble_win.uv }));
    w.band('stone', 0, w.W, y1 - 0.5, y1, 0, 0.45, C('#f5f3ec'), 'ftb');
    w.bays(2, (u, c) => w.wall('bkCut', u - c / 2, u + c / 2, y1, y1 + 0.95, 0.2, WHITE, 1, 1, { uv: ctx.bk.items.cut_balu.uv }));
    w.band('stone', 0, w.W, y1 + 0.92, y1 + 1.06, 0.06, 0.34, C('#f8f6f0'), 'ftb');
    w.each(6.8, (u) => {
      w.post('stone', u, 0.5, y1, y1 + 1.3, 0, 0.4, C('#f8f6f0'), 'flrt');
    });
    w.cap('stone', y1, C('#d6d2c6'), 0, 0.95);
  };
  const box = (a, b) => [[-a, b], [a, b], [a, -b], [-a, -b]].map(([x, z]) => {
    const p = S.p(x, 0, z);
    return [p[0], p[2]];
  });
  terrace(st.w, 0, 8.6, st.wall, 2);
  terrace(new Wrap(box(16.5, 17.5), st.B), 8.6, 14.2, st.wall, 1);
  terrace(new Wrap(box(11.8, 11.8), st.B), 14.2, 19.4, st.wall, 1);
  // small gilt porches on the corners of the middle terrace
  for (const x of [-12.6, 12.6]) for (const z of [-13.4, 13.4]) {
    const q = S.p(x, 0, z), T = frame(ctx, q[0], q[2], S.nx, S.nz, 14.2);
    T.O = O;
    T.box('stone', -1.6, 1.6, 0, 3, -1.6, 1.6, C('#f2efe6'), 'fklr');
    if (!lite) for (const d of [1, -1]) T.cell(O.thai_win, -0.55, 0.55, 0.2, 2.6, d * 1.64, { back: d < 0 });
    thaiRoof(T, 3, 3.6, 3.6, 2.7, { steps: 1, gable: 'gable_gold', field: C('#d8902a'), edge: C('#c8741f'), over: 0.4, lite: true });
  }
  // the square storey, its corners stepped, gold mouldings top and foot
  redentBox(S, 'stone', 6.4, 6.4, 19.4, 21, C('#f2efe6'), 0.95, false);
  redentBox(S, 'stone', 5.7, 5.7, 21, 33.4, C('#efece2'), 1, false);
  for (const [y, r] of [[20.8, 6.6], [27.4, 6.0], [32.6, 6.1]]) redentBox(S, 'gold', r, r, y, y + 0.55, GOLD, 1);
  // four porches: gable before gable
  for (let c = 0; c < 4; c++) {
    const T = S.sub(0, 0, 0, (c * Math.PI) / 2);
    for (const [z, w, y] of [[8.6, 6.4, 25.2], [10.6, 5.0, 23.8]]) {
      const q = T.p(0, 0, z - 1.5), P = frame(ctx, q[0], q[2], T.nx, T.nz, 0);
      P.O = O;
      for (const d of [-1, 1]) P.box('stone', d * (w / 2 - 0.35) - 0.35, d * (w / 2 - 0.35) + 0.35, 19.4, y, 0.5, 1.4, C('#f6f3ea'), 'fklr');
      P.cell(O.thai_win_lit, -1.15, 1.15, 19.5, 23.4, 0.4);
      thaiRoof(P, y, w, 4.4, w * 0.92, { steps: 1, gable: 'gable_gold', field: C('#d8902a'), edge: C('#c8741f'), over: 0.35, lite });
    }
  }
  // the tiers: each a gold storey smaller than the one under it, flames round its edge, a little gable on each side
  let r = 7.0, y = 33.4;
  const [ca, cb0, cc, cd] = O.gold_crest.uv;
  for (let t = 0; t < 7; t++) {
    const h = 1.95 - t * 0.09, r1 = r * 0.84;
    redentBox(S, 'gold', r, r * 0.985, y, y + 0.5, GOLD, 1);
    redentBox(S, 'gold', r1 * 1.03, r1, y + 0.5, y + h, C('#dca234'), 0.92, false);
    for (let c = 0; c < 4; c++) {
      const T = S.sub(0, 0, 0, (c * Math.PI) / 2), m = Math.max(2, Math.round((r * 1.5) / 1.1));
      for (let q = 0; q < m; q++) {
        const x0 = -r * 0.76 + (q * r * 1.52) / m, x1 = x0 + (r * 1.52) / m;
        for (const s of lite ? [1] : [1, -1]) T.quad('ornCut', [x0, y + 0.5, r], [x1, y + 0.5, r], [x1, y + 1.15, r], [x0, y + 1.15, r], [0, 0, s], WHITE, 1, [ca, cb0, cc, cb0, cc, cd, ca, cd]);
      }
      const w = r * 0.42;
      T.quad('orn', [-w, y + 0.5, r - 0.1], [w, y + 0.5, r - 0.1], [0, y + 0.5 + w * 1.5, r - 0.24], [0, y + 0.5 + w * 1.5, r - 0.24], [0, 0.1, 1], WHITE, 1, ((u) => [u[0], u[1], u[2], u[1], (u[0] + u[2]) / 2, u[3], (u[0] + u[2]) / 2, u[3]])(O.gable_gold.uv));
      if (!lite) curlAt(T, 0, y + 0.45 + w * 1.5, r - 0.2, 0.7, [0, 1]);
    }
    y += h;
    r = r1;
  }
  // the bell, the rings, the needle
  const n = lite ? 8 : 16;
  S.turned('gold', 0, 0, [[r * 0.98, y], [r * 0.9, y + 0.5], [r * 1.02, y + 0.6], [r * 0.7, y + 1.8], [r * 0.62, y + 3.2], [r * 0.7, y + 3.3], [r * 0.5, y + 3.7]], n, GOLD);
  let q = y + 3.7, w = r * 0.56;
  for (let k = 0; k < 13; k++) {
    const h = 0.66 - k * 0.014;
    S.turned('gold', 0, 0, [[w * 0.74, q], [w, q + h * 0.45], [w * 0.72, q + h]], lite ? 7 : 12, k % 2 ? C('#d79c2c') : GOLD);
    q += h;
    w *= 0.885;
  }
  S.turned('gold', 0, 0, [[w * 0.8, q], [w * 0.55, q + 3.4], [w * 1.6, q + 3.6], [w * 1.7, q + 4.1], [w * 0.5, q + 4.5], [0.05, q + 7.2], [0, q + 7.4]], lite ? 6 : 10, GOLD);
}

addMarks({ guild, shrine, watGate, temple });
/** What stands on no stretch of its own: the two gates over the road, the Odeon's. */
export function buildGates(ctx) {
  const m = ctx.track.layout.marks, s = ctx.track.cpS;
  const run = () => {
    dragonGate(ctx, s[m.dragonHead], 16);
    dragonGate(ctx, s[m.dragonTail], 14);
    odeon(ctx);
  };
  if (ctx.world.solids) ctx.world.solids.quiet(run);
  else run();
}
void [bar, arcade];
