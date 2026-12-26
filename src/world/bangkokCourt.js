import * as THREE from 'three';
import { mulberry32 } from './textures.js';
import { Stand } from './bangkokShapes.js';
import { Kit } from './bangkokStalls.js';
import { BOARDS } from './bangkokSignSheet.js';
import { at } from './bangkok.js';

/**
 * The court before the old station, between its wing and its hall (the tubs and the bins there:
 * bangkokMarks.js): a coffee kiosk on the map's own footprint, 6 m along the road and 5.5 deep,
 * open over its counter on three sides, its back half shut; four market tents, their tables laid.
 */
const C = (h) => new THREE.Color(h);
const WHITE = new THREE.Color(1, 1, 1);
const DECK = 0.22; // (the footpaths' top)
const STEEL = C('#bcc3c6'), DARK = C('#2b2f31'), WOOD = C('#5b3d28'), WOOD_L = C('#7a5539'), STONE = C('#cfc8b8'), WARM = C('#ffd9a0'), CREAM = C('#efe8d8'), FASCIA = C('#1f4a3a');

export function buildCourt(ctx) {
  if (!ctx.lots.some((l) => l.kind === 'forecourt')) return;
  const run = () => {
    kiosk(ctx);
    [[2229.5, 14.4, 'c_cream', 'e_white', 'sweets'], [2229.5, 18.2, 'c_blue', 'e_blue', 'fruit'], [2243.4, 14.6, 'c_green', 'e_green', 'fruit'], [2243.4, 18.4, 'c_cream', 'e_white', 'trays']].forEach((t, k) => tent(ctx, k, ...t));
  };
  if (ctx.world.solids) ctx.world.solids.quiet(run);
  else run();
}

/** A frame there, facing the road; whoever stands in it. */
function frame(ctx, s, d) {
  const p = at(ctx.track, s, d, {});
  return new Stand(p.x, p.z, -p.rx, -p.rz, DECK, (key) => ctx.cb.get(p.x, p.z, key));
}
const who = (ctx, S, x, z, a, o = {}) => {
  const p = S.p(x, 0, z);
  ctx.crowd.add(p[0], p[1], p[2], S.ry + a, 0.96 + (o.k || 0) * 0.02, o);
};

function kiosk(ctx) {
  const { lite } = ctx, S = frame(ctx, 2237.4, 15.95), K = new Kit(ctx, S, mulberry32(861)), r = mulberry32(862);
  const W = 3, F = 2.65, B = -2.75, M = -0.7, T = 1.02, H = 2.72; // (half its width; its front, its back, the back room's wall; the counter's top; the ceiling)
  const P = (...a) => S.box('plain', ...a);
  P(-W - 0.06, W + 0.06, 0, 0.1, B - 0.06, F + 0.06, C('#8d877b'), 'fklrt');
  // the counter round three sides, in upright boards, its stone top
  P(-W, W, 0.1, T, F - 0.55, F, WOOD, 'fk');
  for (const m of [-1, 1]) {
    P(m < 0 ? -W : W - 0.55, m < 0 ? -W + 0.55 : W, 0.1, T, M, F, WOOD, 'lr', 0.94);
    P(m < 0 ? -W - 0.08 : W - 0.6, m < 0 ? -W + 0.6 : W + 0.08, T, T + 0.05, M, F - 0.6, STONE, 'lrtb');
  }
  P(-W - 0.08, W + 0.08, T, T + 0.05, F - 0.6, F + 0.08, STONE, 'fklrtb');
  if (!lite) {
    for (let x = -W + 0.09; x < W; x += 0.182) P(x - 0.07, x + 0.07, 0.16, T - 0.04, F, F + 0.018, WOOD_L, 'flrt', 0.9 + r() * 0.2);
    for (const m of [-1, 1]) for (let z = M + 0.09; z < F; z += 0.182) P(m < 0 ? -W - 0.018 : W, m < 0 ? -W : W + 0.018, 0.16, T - 0.04, z - 0.07, z + 0.07, WOOD_L, 'fklrt', 0.86 + r() * 0.2);
  }
  // its floor, its posts, the shut back half with a door
  P(-W + 0.55, W - 0.55, 0.1, 0.12, M, F - 0.55, C('#77716a'), 't');
  for (const x of [-W + 0.05, W - 0.05]) for (const z of [F - 0.05, M + 0.05]) P(x - 0.045, x + 0.045, T + 0.05, H, z - 0.045, z + 0.045, DARK, 'fklr');
  P(-W, W, 0.1, H, B, M, C('#3d5a4c'), 'fklr');
  P(0.6, 1.5, 0.1, 2.12, B - 0.03, B, C('#6a655c'), 'klrt');
  P(1.36, 1.42, 1.05, 1.12, B - 0.08, B - 0.03, STEEL, 'klrtb');
  if (!lite) for (const m of [-1, 1]) for (let y = 1.3; y < 2.3; y += 0.12) P(m < 0 ? -W - 0.02 : W, m < 0 ? -W : W + 0.02, y, y + 0.07, B + 0.5, M - 0.5, C('#31493d'), 'fklrtb');
  // the back bar: the machine, a grinder, kettles; shelves of jars over it; the menu over them
  P(-2.3, 2.3, 0.1, 0.9, M, M + 0.55, C('#46423c'), 'flr');
  S.box('metal', -2.32, 2.32, 0.9, 0.94, M, M + 0.58, STEEL, 'flrt');
  S.box('metal', -0.55, 0.35, 0.98, 1.4, M + 0.08, M + 0.44, C('#c9cfd1'), 'flrt');
  S.box('metal', -0.6, 0.4, 1.4, 1.46, M + 0.05, M + 0.5, C('#8f979a'), 'flrtb');
  if (!lite) {
    for (const x of [-0.35, -0.02]) {
      S.box('metal', x - 0.05, x + 0.05, 1.16, 1.24, M + 0.44, M + 0.54, DARK, 'flrtb');
      S.tube('goods', [[x, 1.17, M + 0.52], [x, 1.16, M + 0.72]], 0.016, C('#171515'), 5);
    }
    S.box('metal', -0.5, 0.3, 0.98, 1.02, M + 0.44, M + 0.6, C('#8f979a'), 'flrt');
    S.turned('goods', 0.68, M + 0.26, [[0.1, 0.94], [0.1, 1.18], [0.06, 1.2], [0.11, 1.42], [0.11, 1.45], [0, 1.45]], 10, C('#26221f'));
  }
  K.pot(-1.2, 0.94, M + 0.28, 0.13, 0.24, null, STEEL, false);
  K.pot(1.3, 0.94, M + 0.28, 0.13, 0.24, null, C('#d8c06a'), false);
  for (const y of [1.62, 1.92]) {
    P(-2.3, 2.3, y, y + 0.03, M, M + 0.24, WOOD_L, 'flrtb');
    for (const x of [-2.1, 1.35]) K.jars(x, y + 0.03, M + 0.12, lite ? 3 : 7, lite ? 0.28 : 0.115, [C('#6b3a1c'), C('#e8d9b0'), C('#8a1c10'), C('#3f6a3a'), C('#d9a21e')]);
    if (!lite) for (const x of [-0.9, -0.66, -0.42, 0.3, 0.54, 0.78]) K.bowls(x, y + 0.03, M + 0.12, 5, CREAM, 0.05);
  }
  for (let k = 0; k < 5; k++) K.face(['m_a', 'm_b', 'm_c'][k % 3], -1.62 + k * 0.68, -1.1 + k * 0.68, 2.04, 2.7, M + 0.05 + 0.12);
  // on the counter: a case of buns and cakes, cups, bottles, the till
  const z = F - 0.3;
  K.glass(-2.35, -1.05, T + 0.05, T + 0.56, F - 0.52, F - 0.06);
  K.flat('f_buns', -2.3, -1.1, F - 0.08, T + 0.07, F - 0.5, T + 0.07);
  K.flat('f_sweet', -2.3, -1.1, F - 0.12, T + 0.3, F - 0.42, T + 0.3);
  if (!lite) S.box('pane', -2.33, -1.07, T + 0.288, T + 0.296, F - 0.44, F - 0.1, WHITE, 'fb');
  K.both('b_mix', 0.95, 2.1, T + 0.05, T + 0.25, z - 0.05, z + 0.05);
  if (!lite) for (let k = 0; k < 4; k++) K.bowls(-0.72 + k * 0.16, T + 0.05, z - 0.1, 6, WHITE, 0.05);
  S.box('goods', 0.22, 0.56, T + 0.05, T + 0.17, z - 0.14, z + 0.14, DARK, 'fklrt');
  S.quad('goods', [0.24, T + 0.17, z - 0.02], [0.54, T + 0.17, z - 0.02], [0.54, T + 0.4, z + 0.08], [0.24, T + 0.4, z + 0.08], [0, 0.3, 1], DARK);
  S.quad('goods', [0.24, T + 0.17, z - 0.03], [0.54, T + 0.17, z - 0.03], [0.54, T + 0.4, z + 0.07], [0.24, T + 0.4, z + 0.07], [0, 0.3, -1], C('#8fb7c4'));
  // the ceiling, its lights, the deep flat roof out over whoever is waiting, its board
  P(-W, W, H - 0.01, H, M, F, C('#d8d2c4'), 'b', 1.5);
  for (const q of [0.35, 1.75]) K.led(-2.2, 2.2, H - 0.09, q, WARM);
  P(-W - 0.62, W + 0.62, H, H + 0.3, B - 0.25, F + 0.95, FASCIA, 'fklrb');
  P(-W - 0.68, W + 0.68, H + 0.3, H + 0.36, B - 0.31, F + 1.01, CREAM, 'fklrtb');
  for (const x of [-2.4, -0.8, 0.8, 2.4]) S.box('lamp', x - 0.08, x + 0.08, H - 0.02, H - 0.004, F + 0.4, F + 0.56, WARM, 'fklrb');
  const it = ctx.signs?.items[BOARDS.eat[6]]; // (old-style coffee)
  if (it) {
    const w = 3.6, h = (w * it.h) / it.w, y = H + 0.4, q = F + 0.7;
    S.cell(it, -w / 2, w / 2, y, y + h, q + 0.05, { key: 'sign' , col: { r: 1, g: 0.1, b: 0 } });
    P(-w / 2 - 0.05, w / 2 + 0.05, y - 0.05, y + h + 0.05, q - 0.05, q + 0.045, DARK, 'fklrtb');
    for (const x of [-1.3, 1.3]) P(x - 0.03, x + 0.03, H + 0.36, y + h, q - 0.11, q - 0.05, STEEL, 'klrt');
  }
  who(ctx, S, -0.1, 0.55, 0.1, { clip: 'cook', work: true, female: true });
  who(ctx, S, 1.6, 1.2, 0.2, { clip: 'talk', work: true, k: 2 });
  who(ctx, S, -1.7, F + 0.55, Math.PI + 0.1, { clip: 'idle' });
  who(ctx, S, -0.7, F + 0.62, Math.PI - 0.2, { clip: 'phone', k: 1 });
  who(ctx, S, 0.45, F + 0.5, Math.PI, { clip: 'talk', k: 2 });
  ctx.world.solids?.offer(S.x, S.z, W, (F - B) / 2, S.ry, DECK, DECK + 3, false, 'wood');
}

/** A market tent, 3 m square: steel legs and rails, a cloth roof in two tiers, its lettered edge; a table laid with what it sells. */
function tent(ctx, k, s, d, cloth, edge, sells) {
  const { lite } = ctx, S = frame(ctx, s, d), K = new Kit(ctx, S, mulberry32(870 + k)), r = mulberry32(880 + k);
  const R = 1.5, H = 2.3, [a, b, c, e] = K.I[cloth].uv, G = (...q) => S.box('goods', ...q);
  for (const x of [-R + 0.05, R - 0.05]) for (const z of [-R + 0.05, R - 0.05]) {
    K.bar(x - 0.022, x + 0.022, 0, H, z - 0.022, z + 0.022, STEEL);
    K.bar(x - 0.07, x + 0.07, 0, 0.02, z - 0.07, z + 0.07, STEEL, 'fklrt');
  }
  if (!lite) for (const q of [-R + 0.05, R - 0.05]) {
    K.bar(-R + 0.05, R - 0.05, H - 0.3, H - 0.27, q - 0.012, q + 0.012, STEEL, 'fktb');
    S.box('metal', q - 0.012, q + 0.012, H - 0.3, H - 0.27, -R + 0.05, R - 0.05, STEEL, 'lrtb');
  }
  const side = (x, z, n) => {
    // one side of it: the slope, the cap over the vent, the edge hanging down (x, z: its left end; the right one a quarter turn on)
    const q = [z, -x], m = 0.3, y1 = H + 0.72, c0 = 0.36, y2 = H + 0.68;
    S.quad('stall', [x, H, z], [q[0], H, q[1]], [q[0] * m, y1, q[1] * m], [x * m, y1, z * m], n, WHITE, 0.97, [a, b, c, b, a + (c - a) * 0.65, e, a + (c - a) * 0.35, e]);
    S.quad('stall', [x * c0, y2, z * c0], [q[0] * c0, y2, q[1] * c0], [0, H + 1.14, 0], [0, H + 1.14, 0], n, WHITE, 1, [a, b, c, b, (a + c) / 2, e, (a + c) / 2, e]);
    const [p0, p1, p2, p3] = K.I[edge].uv, f = 1.003;
    S.quad('stall', [x * f, H - 0.24, z * f], [q[0] * f, H - 0.24, q[1] * f], [q[0] * f, H, q[1] * f], [x * f, H, z * f], [n[0], 0, n[2]], WHITE, 1, [p0, p1, p2, p1, p2, p3, p0, p3]);
  };
  side(-R, R, [0, 0.8, 1]);
  side(R, R, [1, 0.8, 0]);
  side(R, -R, [0, 0.8, -1]);
  side(-R, -R, [-1, 0.8, 0]);
  // the table, a cloth over it to the ground
  const y = 0.76, col = C(['#b8323a', '#2a62a8', '#1f7a4a', '#d9a21e'][k % 4]);
  G(-1.25, 1.25, 0, y, 0.4, 1.2, col, 'fklr', 0.96);
  G(-1.27, 1.27, y, y + 0.02, 0.38, 1.22, CREAM, 'fklrt');
  const t = y + 0.02;
  if (sells === 'sweets') {
    // boxes of sweets on three steps
    const cols = ['#c8171c', '#e0a51f', '#2f6b3c', '#f0e2c0', '#d8487a', '#1c4f9c'].map(C);
    for (let j = 0; j < 3; j++) {
      G(-1.2, 1.2, t, t + j * 0.13 + 0.004, 0.94 - j * 0.25, 1.16 - j * 0.25, CREAM, 'ft');
      const n = lite ? 5 : 9, w = 2.36 / n;
      for (let i = 0; i < n; i++) G(-1.18 + i * w + 0.02, -1.18 + (i + 1) * w - 0.02, t + j * 0.13 + 0.004, t + j * 0.13 + 0.11 + (r() * 0.05), 0.97 - j * 0.25, 1.12 - j * 0.25, cols[Math.floor(r() * cols.length)], 'flrt');
    }
  } else if (sells === 'fruit') {
    // three heaps in shallow crates
    ['h_orange', 'h_mango', 'h_pom'].forEach((id, i) => {
      const x = -0.8 + i * 0.8;
      G(x - 0.38, x + 0.38, t, t + 0.09, 0.44, 1.18, C('#8a6238'), 'fklr');
      K.flat(id, x - 0.36, x + 0.36, 1.16, t + 0.09, 0.8, t + 0.32);
      K.flat(id, x - 0.36, x + 0.36, 0.46, t + 0.09, 0.8, t + 0.32);
      for (const m of [-1, 1]) S.quad('goods', [x + m * 0.36, t + 0.09, 1.16], [x + m * 0.36, t + 0.09, 0.46], [x + m * 0.36, t + 0.32, 0.8], [x + m * 0.36, t + 0.32, 0.8], [m, 0, 0], C(['#d9701c', '#d9a21e', '#a01c2c'][i]), 0.8);
    });
    for (const x of [-1.05, 0.95]) K.crate(x - 0.24, x + 0.24, 0, 0.3, -1.1, -0.75, C('#2a62a8'));
  } else {
    // steel trays of what is fried and steamed, bottles behind
    ['f_nuts', 'f_dim', 'f_dough', 'f_buns'].forEach((id, i) => {
      const x = -0.92 + i * 0.615;
      S.box('metal', x - 0.28, x + 0.28, t, t + 0.05, 0.62, 1.16, STEEL, 'fklr');
      K.flat(id, x - 0.265, x + 0.265, 1.15, t + 0.045, 0.63, t + 0.045);
    });
    K.both('b_red', -1.1, 0.2, t, t + 0.225, 0.43, 0.5);
  }
  // (the cords come down from the slope itself: H at the edge, H + 0.72 at the vent)
  K.under = (x, z) => H + 0.72 * Math.min(1, (R - Math.max(Math.abs(x), Math.abs(z))) / (R * 0.7));
  K.bulb(-0.5, H - 0.42, 0.55);
  K.bulb(0.6, H - 0.42, 0.55);
  who(ctx, S, (r() - 0.5) * 0.8, -0.25, 0, { clip: r() < 0.5 ? 'cook' : 'folded', work: true, k });
  if (d < 16) who(ctx, S, (r() - 0.5) * 1.4, 1.72, Math.PI + (r() - 0.5) * 0.5, { clip: r() < 0.5 ? 'talk' : 'idle', k: k + 1 });
  ctx.world.solids?.offer(S.p(0, 0, 0.8)[0], S.p(0, 0, 0.8)[2], 1.25, 0.42, S.ry, DECK, DECK + 0.8, false, 'wood');
}
