import { stationKey, DELHI_STATIONS } from './signs.js';
import { Stand } from './bangkokShapes.js';
import { C, WHITE, COL, TINT, RAIL } from './gurugramKit.js';
import { wellFace, wellMaterial } from './metroWell.js';

/**
 * The Delhi Metro's ways in from the street (all underground on these laps), after photographs of the
 * real ones (looked at, never used): up a few granite steps, so that the rains stay out, under a
 * canopy, and down again between lit walls: stairs either side of two escalators, the shaft going on
 * down to the hall with its ticket gates (metroWell.js: as deep as it looks). Each line has its own
 * build:
 *  - stone: Central Secretariat, Patel Chowk, Seva Teerth: red sandstone piers, terracotta louvres
 *    between them, a thin wide slab with an arched vault over its middle;
 *  - steel: the Heritage line (Lal Quila, Jama Masjid): a thick steel canopy standing out over the
 *    steps, glass sides coming down with the stairs behind;
 *  - glass: Rajiv Chowk, Barakhambha Road, New Delhi: granite walls, a glazed vault on steel hoops.
 * Which is which, and each gate's number: signs.js DELHI_STATIONS. The roundel is the game's own.
 * Where they stand: delhi.js metroEntrances.
 */
const GRANITE = C('#77756f'), RISER = C('#3b3a39'), NOSE = C('#c9c5ba'), DARK = C('#2f3032'), PALE = C('#aeb0ad'), RED = C('#a65a42'), TERRA = C('#b5674a');
const STEEL = C('#b6bcbf'), DULL = C('#8b9194'), BLK = C('#17181a'), YEL = C('#e9b91c'), LIT = C('#fdfcf4'), CREAM = C('#e6e0d2'), BLUE = C('#123f86');
const P = 1.05, STEPS = 7; // (the plinth's height, and how many steps go up it)

/** A box clad in stone (or what key says), the slabs at their own size on every face. */
function clad(S, key, x0, x1, y0, y1, z0, z1, col, faces, t = 4.8, k = 1) {
  const uv = (w, h) => [0, 0, w / t, 0, w / t, h / t, 0, h / t];
  for (const f of faces) S.box(key, x0, x1, y0, y1, z0, z1, col, f, k, f === 't' || f === 'b' ? uv(x1 - x0, z1 - z0) : uv(f === 'f' || f === 'k' ? x1 - x0 : z1 - z0, y1 - y0));
}
/** Glass with nobody's room behind it, corner by corner. */
const pane = (S, a, b, c, d, n, w, h, tint = TINT.sea, k = 1) => S.quad('curtain', a, b, c, d, n, tint, k, [RAIL, 0, RAIL + w / 10.8, 0, RAIL + w / 10.8, h / 9, RAIL, h / 9]);

export function raiseMetro(ctx) {
  if (ctx.world.metroGates?.length) {
    ctx.mats.pool ||= ctx.world.mats.lightPool;
    ctx.mats.well ||= wellMaterial(ctx.sheet.map, ctx.sheet.items.metro_wall, ctx.lite);
  }
  for (const g of ctx.world.metroGates || []) (g.rc ? stairHead : entrance)(ctx, g);
}

/**
 * A Rajiv Chowk gate at Connaught Place's real size (its granite walls and hood: cpReal.js rcGate):
 * the lit stairs under the hood, the gate's number on its edge. (g.x, g.z): under that edge.
 */
function stairHead(ctx, g) {
  const A = ctx.sheet.items, S = new Stand(g.x, g.z, g.nx, g.nz, 0, (k) => ctx.cb.get(g.x, g.z, k)), w = g.w / 2, num = A['gn_' + g.gate], y = 0.13;
  // the way down: seen into under the hood, and through the ground in the open before it, the steps
  // running down from the stair's head; a yellow edge and a pale kerb round the opening
  const run = g.run - 0.5, well = { foot: 0, hw: w, run };
  wellFace(S, [[-w, y, 0], [w, y, 0], [w, g.h - 0.02, 0], [-w, g.h - 0.02, 0]], well);
  wellFace(S, [[-w, y, run], [w, y, run], [w, y, 0], [-w, y, 0]], well);
  S.quad('plain', [-w, y + 0.01, run + 0.34], [w, y + 0.01, run + 0.34], [w, y + 0.01, run], [-w, y + 0.01, run], [0, 1, 0], YEL);
  if (num) S.cell(num, -0.98, 0.98, g.h - 0.47, g.h - 0.01, 0.2, { key: 'gg' });
}
/** Its own light on the ground at night, over whatever faces it: one soft pool from the shaft out over the steps and the forecourt. */
function spill(S, x0, x1, y0, y1, z0, z1, n, half, from, to) {
  const v = (z) => 0.5 - (0.5 * (z - from - (to - from) * 0.36)) / ((to - from) * 0.66), u = (x) => 0.5 + (0.5 * x) / half;
  S.quad('pool', [x0, y0, z1], [x1, y0, z1], [x1, y1, z0], [x0, y1, z0], n, WHITE, 1, [u(x0), v(z1), u(x1), v(z1), u(x1), v(z0), u(x0), v(z0)]);
}

function entrance(ctx, g) {
  const { world, lite, sheet } = ctx, A = sheet.items, key = stationKey(g.name), [, , gate = 0, style = 'glass'] = DELHI_STATIONS[g.name] || [];
  const S = new Stand(g.x, g.z, g.nx, g.nz, 0, (k) => ctx.cb.get(g.x, g.z, k));
  const { W, D } = g, F = D / 2, B = -D / 2, w = W / 2, hw = w - 2.1; // (hw: half the shaft)
  const head = F - 0.2 - STEPS * 0.31, well = head - 1.9, run = 1.9, foot = well - run, end = foot - 3.1; // the steps' top, the shaft's edge, its landing, its end wall
  const H = 4.75; // the canopy's soffit
  // ---- the forecourt, out to the footpath
  clad(S, 'setts', -w - 1.6, w + 1.6, 0, 0.13, F, g.toPath, C('#b9b2a4'), 'tlrf', 2.4);
  // (g.fore: by the lap, the paving laid over it right up from the footpath, gurugramStreet.js verges)
  const fore = g.fore || 0.13;
  spill(S, -w - 1.6, w + 1.6, fore + 0.03, fore + 0.03, F, g.toPath, [0, 1, 0], w + 1.6, well - 1, g.toPath);
  // ---- the plinth and the steps up it
  clad(S, 'stone', -w, w, 0, P, B, F - 0.2 - 0.02, PALE, 'lr', 4.8);
  clad(S, 'stone', -w, w, 0, P, B, B + 0.1, PALE, 'k', 4.8);
  const su = w - 1.5;
  for (let i = 0; i < STEPS; i++) {
    const y = ((i + 1) * P) / STEPS, z1 = F - 0.2 - i * 0.31, z0 = i === STEPS - 1 ? well : z1 - 0.31;
    S.quad('plain', [-su, y - P / STEPS, z1], [su, y - P / STEPS, z1], [su, y, z1], [-su, y, z1], [0, 0, 1], RISER);
    clad(S, 'stone', -su, su, y - 0.01, y, z0, z1, i === STEPS - 1 ? PALE : GRANITE, 't', 3.2);
    S.quad('plain', [-su, y + 0.006, z1], [su, y + 0.006, z1], [su, y + 0.006, z1 - 0.06], [-su, y + 0.006, z1 - 0.06], [0, 1, 0], NOSE);
    spill(S, -su, su, y + 0.03, y + 0.03, z0, z1, [0, 1, 0], w + 1.6, well - 1, g.toPath);
    spill(S, -su, su, y - P / STEPS, y, z1 + 0.012, z1 + 0.012, [0, 0, 1], w + 1.6, well - 1, g.toPath);
  }
  // (the strip of yellow studs a blind person's cane finds, at the head of the steps and of the stairs)
  for (const z of [head - 0.62, well + 0.5]) S.quad('plain', [-su, P + 0.012, z], [su, P + 0.012, z], [su, P + 0.012, z - 0.34], [-su, P + 0.012, z - 0.34], [0, 1, 0], YEL);
  for (const s of [-1, 1]) {
    // the walls either side of the steps, with plants in them; the floor beside the shaft
    const a = s < 0 ? -w : su, b = s < 0 ? -su : w;
    clad(S, 'stone', a, b, 0, P + 0.24, head - 0.1, F, PALE, 'flrtk', 4.8);
    S.box('hedge', a + 0.24, b - 0.24, P + 0.2, P + 0.78, head + 0.2, F - 0.25, WHITE, 'flrtk', 1, [0, 0, 1, 0, 1, 0.5, 0, 0.5]);
    clad(S, 'stone', s < 0 ? -w : hw, s < 0 ? -hw : w, P - 0.02, P, B, head - 0.1, PALE, 't', 3.2);
  }
  for (const u of [-su + 0.12, -su / 3, su / 3, su - 0.12]) {
    S.tube('plain', [[u, 0.02, F + 0.12], [u, 0.92, F + 0.12], [u, P + 0.92, head], [u, P + 0.92, head - 0.7], [u, P + 0.02, head - 0.7]], 0.028, STEEL, lite ? 4 : 6);
    if (!lite) S.tube('plain', [[u, 0.5, F + 0.12], [u, P + 0.5, head], [u, P + 0.5, head - 0.7]], 0.017, STEEL, 5);
  }
  shaft(ctx, S, { hw, well, foot, H });
  // ---- over it all
  const top = { stone, steel, glass }[style](ctx, S, { w, F, B, H, hw, head, well, end });
  // the name over the way in (at the front and, smaller, behind); the gate's number under it, both sides
  const it = world.atlas.get(key);
  const bw = Math.min(9.6, W - 2.6), bh = bw / 6.4, [bz, by] = top.board;
  S.box('plain', -bw / 2 - 0.09, bw / 2 + 0.09, by - 0.09, by + bh + 0.09, bz - 0.3, bz, DARK, 'flrtbk');
  if (it) S.cell(it, -bw / 2, bw / 2, by, by + bh, bz + 0.02, { key: 'signBoard' });
  const num = gate && A['gn_' + gate];
  if (num) for (const s of [-1, 1]) {
    const c = s * (hw - 1.45), y = H - 0.98;
    S.box('plain', c - 1.36, c + 1.36, y - 0.04, y + 0.66, head - 0.42, head - 0.28, BLUE, 'flrtbk');
    S.cell(num, c - 1.32, c + 1.32, y, y + 0.62, head - 0.265, { key: 'gg' });
    if (!lite) for (const u of [-1, 1]) S.box('plain', c + u - 0.02, c + u + 0.02, y + 0.66, H, head - 0.37, head - 0.33, DULL, 'flr');
  }
  if (it) {
    S.box('plain', -bw * 0.32, bw * 0.32, 2.1, 2.1 + bw * 0.1, B - 0.12, B + 0.02, DARK, 'klrtb');
    S.cell(it, -bw * 0.31, bw * 0.31, 2.15, 2.05 + bw * 0.1, B - 0.14, { key: 'signBoard', back: true });
  }
  post(ctx, S, A.metro_disc, A['mp_' + key], w + 0.75, F + 0.9);
  about(ctx, S, { su, F, head, well, foot, hw, toPath: g.toPath, fore });
}

/** The way down: its stairs, the escalators between them, lit walls and ceiling, and what is below. */
function shaft(ctx, S, { hw, well, foot, H }) {
  const { lite } = ctx, n = 7, run = well - foot, eu = 1.66;
  // the first of the stairs, down to the ground; the escalators' own steps, each with its yellow edges
  for (let i = 0; i < n; i++) {
    const z0 = well - ((i + 1) * run) / n, z1 = well - (i * run) / n, y = P - ((i + 1) * P) / n + 0.03;
    for (const s of [-1, 1]) {
      const a = s < 0 ? -hw : eu, b = s < 0 ? -eu : hw;
      S.quad('plain', [a, y, z1], [b, y, z1], [b, y, z0], [a, y, z0], [0, 1, 0], PALE, 1);
      S.quad('plain', [a, y + 0.004, z0 + 0.07], [b, y + 0.004, z0 + 0.07], [b, y + 0.004, z0], [a, y + 0.004, z0], [0, 1, 0], YEL);
    }
    for (const c of [-0.83, 0.83]) {
      S.quad('plain', [c - 0.52, y, z1], [c + 0.52, y, z1], [c + 0.52, y, z0], [c - 0.52, y, z0], [0, 1, 0], DULL, 0.8);
      S.quad('plain', [c - 0.52, y + 0.004, z0 + 0.05], [c + 0.52, y + 0.004, z0 + 0.05], [c + 0.52, y + 0.004, z0], [c - 0.52, y + 0.004, z0], [0, 1, 0], YEL);
    }
  }
  // the escalators' sides: glass on a steel skirt, the black handrail coming round at both ends
  for (const u of [-1.52, -0.14, 0.14, 1.52]) {
    const t = 0.05;
    for (const s of [-1, 1]) {
      S.quad('plain', [u + s * t, P + 0.02, well + 0.55], [u + s * t, P + 0.02, well], [u + s * t, P + 0.86, well], [u + s * t, P + 0.86, well + 0.55], [s, 0, 0], STEEL);
      S.quad('plain', [u + s * t, P + 0.02, well], [u + s * t, 0.03, foot], [u + s * t, 0.89, foot], [u + s * t, P + 0.86, well], [s, 0, 0], STEEL, 0.94);
    }
    S.tube('plain', [[u, P + 0.1, well + 0.62], [u, P + 0.5, well + 0.86], [u, P + 0.9, well + 0.6], [u, P + 0.92, well], [u, 0.94, foot]], 0.05, BLK, lite ? 4 : 7);
  }
  // the walls and the ceiling, as far as the foot of these steps, and all that is seen beyond (metroWell.js)
  const w = { foot, hw, run }, near = well + 1.7;
  for (const s of [-1, 1]) {
    const u = s * hw;
    wellFace(S, [[u, 0, near], [u, 0, foot], [u, H, foot], [u, H, near]], w);
    S.tube('plain', [[u - s * 0.09, P + 0.9, well + 0.5], [u - s * 0.09, P + 0.9, well], [u - s * 0.09, 0.93, foot]], 0.025, STEEL, 4);
  }
  wellFace(S, [[-hw, H - 0.03, near], [hw, H - 0.03, near], [hw, H - 0.03, foot], [-hw, H - 0.03, foot]], w);
  wellFace(S, [[-hw, 0.03, foot], [hw, 0.03, foot], [hw, H, foot], [-hw, H, foot]], w);
}

/** Sandstone piers, terracotta louvres, the slab, the vault. */
function stone(ctx, S, { w, F, B, H, hw, head }) {
  const { lite } = ctx, bays = 4, z0 = head - 0.15, step = (z0 - 0.45 - B) / bays;
  for (const s of [-1, 1]) {
    const u = s * w, a = Math.min(u, u - s * 0.75), b = Math.max(u, u - s * 0.75);
    for (let k = 0; k <= bays; k++) {
      const z = B + k * step;
      clad(S, 'stone', a, b, P, H, z, z + 0.8, RED, 'flrk', 2.4);
      S.box('plain', a - 0.05, b + 0.05, H - 0.22, H, z - 0.05, z + 0.85, CREAM, 'flrkb');
    }
    // (a solid wall behind the louvres: the shaft's other side)
    const q = s * (hw + 0.25);
    clad(S, 'stone', Math.min(q, q - s * 0.2), Math.max(q, q - s * 0.2), P, H, B + 0.1, z0 - 0.5, CREAM, s < 0 ? 'lf' : 'rf', 4.8, 0.8);
    const c = u - s * 0.42, dy = lite ? 0.44 : 0.22;
    for (let k = 0; k < bays; k++) {
      const p = B + k * step + 0.8, r = B + (k + 1) * step;
      for (let y = P + 0.2; y < H - 0.3; y += dy) S.quad('plain', [c - s * 0.1, y, p], [c - s * 0.1, y, r], [c + s * 0.1, y - dy * 0.62, r], [c + s * 0.1, y - dy * 0.62, p], [s, 0.6, 0], TERRA);
    }
    // the inner pair of piers, that the board hangs between
    clad(S, 'stone', Math.min(s * (hw + 0.1), s * (hw + 0.8)), Math.max(s * (hw + 0.1), s * (hw + 0.8)), P, H, z0 - 0.45, z0 + 0.35, RED, 'flrk', 2.4);
  }
  clad(S, 'stone', -w + 0.75, w - 0.75, P, H, B + 0.05, B + 0.25, RED, 'k', 2.4);
  // the slab, thin and wide, and its soffit
  S.box('plain', -w - 1, w + 1, H, H + 0.26, B - 0.7, F + 0.1, CREAM, 'flrtbk');
  S.box('plain', -w - 1.04, w + 1.04, H + 0.2, H + 0.32, B - 0.74, F + 0.14, DULL, 'flrk');
  // the vault over its middle: ribbed sheet, louvres in the arch at each end
  const n = lite ? 8 : 14, R = 3.3, rise = 1.9, V = [];
  for (let i = 0; i <= n; i++) V.push([-Math.cos((i / n) * Math.PI) * R, H + 0.32 + Math.sin((i / n) * Math.PI) * rise]);
  for (let i = 0; i < n; i++) {
    const [a, b] = [V[i], V[i + 1]], m = ((i + 0.5) / n) * Math.PI;
    S.quad('plain', [a[0], a[1], F - 0.5], [b[0], b[1], F - 0.5], [b[0], b[1], B - 0.2], [a[0], a[1], B - 0.2], [-Math.cos(m), Math.sin(m), 0], STEEL, 0.96);
    S.quad('plain', [a[0], a[1], F - 0.44], [b[0], b[1], F - 0.44], [b[0] * 0.92, H + 0.32 + (b[1] - H - 0.32) * 0.9, F - 0.44], [a[0] * 0.92, H + 0.32 + (a[1] - H - 0.32) * 0.9, F - 0.44], [0, 0, 1], RED);
  }
  for (const [z, s] of [[F - 0.75, 1], [B - 0.1, -1]]) {
    S.quad('plain', [-R * 0.98, H + 0.33, z - s * 0.12], [R * 0.98, H + 0.33, z - s * 0.12], [R * 0.62, H + 0.32 + rise * 0.78, z - s * 0.12], [-R * 0.62, H + 0.32 + rise * 0.78, z - s * 0.12], [0, 0, s], DARK);
    for (let y = 0.14; y < rise * 0.93; y += lite ? 0.36 : 0.18) {
      const u = R * 0.95 * Math.sqrt(Math.max(0, 1 - (y / rise) ** 2));
      S.quad('plain', [-u, H + 0.32 + y - 0.05, z + s * 0.07], [u, H + 0.32 + y - 0.05, z + s * 0.07], [u, H + 0.32 + y + (lite ? 0.12 : 0.06), z - s * 0.05], [-u, H + 0.32 + y + (lite ? 0.12 : 0.06), z - s * 0.05], [0, 0.5, s], DULL);
    }
  }
  return { board: [F + 0.42, H - 0.52] };
}

/** A thick steel canopy out over the steps; glass sides coming down with the stairs behind it. */
function steel(ctx, S, { w, F, B, H, hw, head, end }) {
  const { lite } = ctx, back = B + 0.15, low = 2.5, z0 = head - 0.35, cz = end - 0.4;
  for (const s of [-1, 1]) {
    const u = s * (w - 0.15), a = Math.min(u, u - s * 0.5), b = Math.max(u, u - s * 0.5);
    // the portal's leg; glass from it to the back, its top coming down; steel mullions
    clad(S, 'panel', a, b, P, H, z0 - 0.7, z0, STEEL, 'flrk', 3.8, 1.1);
    const g = u - s * 0.2, yAt = (z) => (z > cz ? H : H - ((cz - z) / (cz - back)) * (H - low));
    pane(S, [g, P, z0 - 0.7], [g, P, cz], [g, H, cz], [g, H, z0 - 0.7], [s, 0, 0], z0 - 0.7 - cz, H - P);
    pane(S, [g, P, cz], [g, P, back], [g, low, back], [g, H, cz], [s, 0, 0], cz - back, (H + low) / 2 - P);
    const n = lite ? 5 : 8;
    for (let k = 0; k <= n; k++) {
      const z = z0 - 0.8 + ((back + 0.1 - z0 + 0.8) * k) / n;
      S.box('plain', Math.min(g, g + s * 0.08), Math.max(g, g + s * 0.08), P, yAt(z), z - 0.05, z + 0.05, STEEL, 'flrk');
    }
    S.box('plain', Math.min(g, g + s * 0.07), Math.max(g, g + s * 0.07), P + 1.05, P + 1.13, back, z0 - 0.7, STEEL, s < 0 ? 'ltb' : 'rtb');
    // (the wall inside it, for the glass is not seen through)
    S.quad('plain', [s * (hw + 0.02), P, head], [s * (hw + 0.02), P, end], [s * (hw + 0.02), H, end], [s * (hw + 0.02), H, head], [s, 0, 0], CREAM, 0.9);
    S.quad('plain', [s * hw, P, z0 - 0.35], [s * w, P, z0 - 0.35], [s * w, H, z0 - 0.35], [s * hw, H, z0 - 0.35], [0, 0, 1], PALE);
  }
  // the roof behind, coming down with the stairs; the end wall under it
  pane(S, [-w + 0.3, H, cz], [w - 0.3, H, cz], [w - 0.3, low, back], [-w + 0.3, low, back], [0, 1, -0.5], 2 * w, cz - back);
  for (let u = -w + 0.3; u <= w - 0.25; u += lite ? 3.45 : 1.725) S.quad('plain', [u - 0.05, H + 0.03, cz], [u + 0.05, H + 0.03, cz], [u + 0.05, low + 0.03, back], [u - 0.05, low + 0.03, back], [0, 1, -0.5], STEEL);
  clad(S, 'stone', -w + 0.3, w - 0.3, P, low, back, back + 0.15, PALE, 'k', 4.8);
  // the canopy: brushed steel, thick at the front, its soffit lit
  clad(S, 'panel', -w - 0.5, w + 0.5, H, H + 0.95, cz, F + 1.1, STEEL, 'flrtk', 3.8, 1.1);
  S.box('plain', -w - 0.5, w + 0.5, H - 0.01, H, cz, F + 1.1, COL.white, 'b');
  S.box('plain', -w - 0.56, w + 0.56, H + 0.88, H + 1, cz - 0.06, F + 1.16, DULL, 'flrtk');
  S.box('plain', -w - 0.54, w + 0.54, H - 0.02, H + 0.08, cz - 0.04, F + 1.14, DARK, 'flrk');
  for (const u of [-w * 0.6, 0, w * 0.6]) S.quad('lamp', [u - 0.9, H - 0.03, F + 0.3], [u + 0.9, H - 0.03, F + 0.3], [u + 0.9, H - 0.03, F], [u - 0.9, H - 0.03, F], [0, -1, 0], LIT);
  return { board: [F + 1.42, H - 0.2] };
}

/** Granite walls and a glazed vault on steel hoops. */
function glass(ctx, S, { w, F, B, H, hw, head, end }) {
  const { lite } = ctx, R = w - 0.35, y0 = 3.1, rise = 2.9, n = lite ? 10 : 18, z0 = F - 0.3, z1 = B + 0.3, V = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI;
    V.push([-Math.cos(a) * R, y0 + Math.sin(a) ** 0.8 * rise, a]);
  }
  for (const s of [-1, 1]) {
    clad(S, 'stone', s < 0 ? -w : w - 0.45, s < 0 ? -w + 0.45 : w, P, y0 - 0.9, B, head - 0.2, PALE, 'flrt', 4.8);
    pane(S, [s * R, y0 - 0.9, head - 0.2], [s * R, y0 - 0.9, z1], [s * R, y0, z1], [s * R, y0, head - 0.2], [s, 0, 0], D2(head, z1), 0.9);
    S.quad('plain', [s * (hw + 0.02), P, head], [s * (hw + 0.02), P, end], [s * (hw + 0.02), H, end], [s * (hw + 0.02), H, head], [s, 0, 0], CREAM, 0.9);
    // (the front, either side of the way in, shut)
    S.quad('plain', [s * hw, P, head - 0.5], [s * R, P, head - 0.5], [s * R, y0, head - 0.5], [s * hw, H, head - 0.5], [0, 0, 1], PALE);
    // the two columns that carry the vault out over the steps
    S.tube('plain', [[s * R, P, z0 - 0.15], [s * R, y0, z0 - 0.15]], 0.13, STEEL, lite ? 6 : 10);
  }
  for (let i = 0; i < n; i++) {
    const [a, b] = [V[i], V[i + 1]], m = (a[2] + b[2]) / 2, N = [-Math.cos(m), Math.sin(m), 0], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    pane(S, [a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1], N, l, z0 - z1);
    // its underside: white louvres
    S.quad('plain', [a[0], a[1] - 0.12, z0], [b[0], b[1] - 0.12, z0], [b[0], b[1] - 0.12, z1], [a[0], a[1] - 0.12, z1], [-N[0], -N[1], 0], COL.white, 0.86);
    // the ends: glass at the back; a steel lip round the front
    pane(S, [a[0], y0, z1], [b[0], y0, z1], [b[0], b[1], z1], [a[0], a[1], z1], [0, 0, -1], Math.abs(b[0] - a[0]), rise);
  }
  const hoops = lite ? 4 : 7;
  for (let k = 0; k <= hoops; k++) {
    const z = z0 + ((z1 - z0) * k) / hoops;
    S.tube('plain', V.map(([u, y]) => [u * 1.01, y + 0.05, z]), k ? 0.07 : 0.15, STEEL, lite ? 4 : 6);
  }
  if (!lite) for (const i of [3, 6, 9, 12, 15]) S.tube('plain', [[V[i][0], V[i][1] + 0.05, z0], [V[i][0], V[i][1] + 0.05, z1]], 0.045, DULL, 4);
  clad(S, 'stone', -w + 0.4, w - 0.4, P, y0, B, B + 0.3, PALE, 'k', 4.8);
  // the beam across the front that the board stands on
  S.box('plain', -R, R, H - 0.3, H, z0 - 0.35, z0 + 0.05, STEEL, 'flrtbk');
  return { board: [z0 + 0.36, H - 0.35] };
}
const D2 = (a, b) => Math.abs(a - b);

/** The post by the kerb: the roundel on top, lit, the station and the gate under it, both ways. */
function post(ctx, S, M, it, u, o) {
  const { lite } = ctx;
  S.box('plain', u - 0.55, u + 0.55, 0, 0.35, o - 0.4, o + 0.4, PALE, 'flrtk');
  S.box('plain', u - 0.13, u + 0.13, 0.35, 6.2, o - 0.13, o + 0.13, STEEL, 'flrk');
  if (it) {
    S.box('plain', u - 0.98, u + 0.98, 2.92, 5.02, o - 0.19, o + 0.19, BLUE, 'flrtbk');
    for (const back of [false, true]) S.cell(it, u - 0.93, u + 0.93, 2.97, 4.97, o + (back ? -0.21 : 0.21), { key: 'gg', back });
  }
  const n = lite ? 14 : 24, r = 1.05, y = 6.3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, m = (a + b) / 2, q = (t, z) => [u + Math.sin(t) * r, y + Math.cos(t) * r, o + z];
    S.quad('plain', q(a, 0.17), q(b, 0.17), q(b, -0.17), q(a, -0.17), [Math.sin(m), Math.cos(m), 0], COL.white);
    // (each face cut round, a wedge at a time)
    const [x0, y0, x1, y1] = M.uv, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, U = (t, s) => [cx + (s * Math.sin(t) * (x1 - x0)) / 2, cy + (Math.cos(t) * (y1 - y0)) / 2];
    for (const s of [1, -1]) S.quad('gg', [u, y, o + s * 0.17], q(a, s * 0.17), q(b, s * 0.17), [u, y, o + s * 0.17], [0, 0, s], WHITE, 1, [cx, cy, ...U(a, s), ...U(b, s), cx, cy]);
  }
}

/** Who is going in and out, and who waits. */
function about(ctx, S, { su, F, head, well, foot, hw, toPath, fore }) {
  const { crowd } = ctx, put = (u, y, o, a, opts) => {
    const p = S.p(u, y, o);
    crowd.add(p[0], p[1], p[2], S.ry + a, 0.94 + ((Math.abs(p[0] * 5.1 + p[2] * 3.7) % 1) * 0.1), opts);
  };
  const tread = (z) => (Math.min(STEPS, Math.max(0, Math.floor((F - 0.2 - z) / 0.31) + 1)) * P) / STEPS;
  // (a guard at the head of the steps, two talking, one on the phone against the wall, somebody at the stair's head)
  put(su - 0.7, P, head - 0.5, 0.25, { clip: 'atEase', body: 'police' });
  put(-su * 0.62, P, head - 0.75, 0.9, { clip: 'talk' });
  put(-su * 0.62 + 0.85, P, head - 0.55, -1.2, { clip: 'folded' });
  put(-su + 1.1, tread(F - 0.67), F - 0.67, 0.35, { clip: 'phone' });
  put(su * 0.45, tread(F - 1.29), F - 1.29, Math.PI + 0.1, { clip: 'idle' });
  // (on the escalators, standing as one does: one coming up, one going down)
  put(0.83, 0.03 + P - (P * 3) / 7, well - 0.68, 0, { clip: 'idle' });
  put(-0.83, 0.03 + P - (P * 4) / 7, well - 0.95, Math.PI, { clip: 'phone' });
  const down = (k) => [0.03 + P - (P * (k + 1)) / 7, well - ((k + 0.5) * (well - foot)) / 7];
  for (const [u, k, a, clip] of [[-hw + 1.3, 1, 0.4, 'hold'], [hw - 1.2, 4, Math.PI, 'idle']]) {
    const [y, o] = down(k);
    put(u, y, o, a, { clip });
  }
  // (and across the forecourt)
  const l = toPath - F - 1.4;
  if (l > 1.6) put(su * 0.2, fore, F + 0.7, 0, { clip: 'walk', walk: l, speed: 0.95 });
}
