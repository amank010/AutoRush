import { C, WHITE, COL, TINT, PANE, RAIL, rect, vol, glass, floors, fins, grid, ribbons, punched, prism, portal, pier, lobby, canopy, name, nameOn, sign, roof, tank, acBox, flank } from './gurugramKit.js';
import { pickOf, deal } from './gurugramGround.js';

/**
 * The rest of Gurugram's roadside (gurugramPlan.js says where): MG Road's malls, its rows of
 * shop-offices, Sikanderpur's market of marble, glass and tyres, the plotted houses of DLF's
 * phases, a petrol pump, drive-ins, showrooms, Mahipalpur's hotels and Aerocity's. Looked at in
 * Street View and photographs, December 2026; every name invented.
 */
export const SHOPS = {};
/** What is sold behind each board. */
export const ROOM = { sweets: 'in_sweet', chem: 'in_chem', mobile: 'in_phone', chai: 'in_dhaba', burger: 'in_cafe', pizza: 'in_cafe', bout: 'in_wear', tyre: 'in_tyre', marble: 'in_tiles', glass: 'in_tiles', hard: 'in_grocer', prop: 'in_bank', dairy: 'in_grocer', salon: 'in_salon', bank1: 'in_bank', bank2: 'in_bank', dental: 'in_optic', gym: 'in_shoes', coach: 'in_bank', fish: 'in_dhaba', rest: 'in_dhaba', momo: 'in_dhaba', print: 'in_phone', cloth: 'in_wear', shoes: 'in_shoes', optic: 'in_optic', jewel: 'in_optic', elec: 'in_phone', book: 'in_grocer', cafe: 'in_cafe', dosa: 'in_dhaba', bike: 'in_tyre', bakery: 'in_sweet', travel: 'in_bank', taxi: 'in_bank', clean: 'in_wear', paint: 'in_grocer', clinic: 'in_chem', car: 'in_tyre', veg: 'in_grocer', furn: 'in_tiles', mart: 'in_grocer', pustak: 'in_grocer', surg: 'in_chem', kebab: 'in_dhaba', ittar: 'in_optic', camera: 'in_phone', saree: 'in_wear', parantha: 'in_dhaba' };
const CITY = ['cafe', 'chem', 'optic', 'cloth', 'bank1', 'mobile', 'salon', 'dosa', 'jewel', 'bakery', 'elec', 'bank2', 'pizza', 'shoes', 'mart', 'dental', 'momo', 'print', 'travel', 'sweets'];
const UPPER = ['coach', 'gym', 'dental', 'salon', 'prop', 'clinic', 'travel', 'print', 'cloth', 'optic', 'bout', 'furn'];
const MARKET = ['marble', 'glass', 'hard', 'tyre', 'paint', 'car', 'fish', 'veg', 'dairy', 'chai', 'elec', 'furn', 'prop', 'momo'];
const VILLAGE = ['sweets', 'chem', 'mobile', 'taxi', 'rest', 'travel', 'cloth', 'hard', 'bike', 'optic', 'momo', 'dairy', 'print', 'clean', 'veg', 'elec', 'clinic', 'mart', 'book', 'chai'];
const LISTS = {
  CITY, MARKET, VILLAGE,
  FOOD: ['dosa', 'momo', 'sweets', 'chai', 'pizza', 'fish', 'dairy', 'cafe', 'bakery', 'veg'],
  TYRES: ['tyre', 'car', 'bike', 'taxi', 'hard', 'tyre', 'paint', 'elec'],
  STONE: ['marble', 'glass', 'marble', 'hard', 'furn', 'paint', 'glass', 'prop', 'elec'],
  // (Delhi's: Chandni Chowk's end, the electronics market across from the fort, Daryaganj's books and
  // surgical goods, Paharganj, Kamla Market by Ajmeri Gate)
  CHANDNI: ['saree', 'jewel', 'ittar', 'sweets', 'camera', 'cloth', 'shoes', 'parantha', 'optic', 'bout', 'kebab', 'book', 'chem', 'dairy'],
  ELECTRO: ['camera', 'elec', 'mobile', 'print', 'optic', 'clean', 'hard', 'travel'],
  DARYA: ['pustak', 'surg', 'book', 'print', 'bank1', 'chem', 'kebab', 'optic', 'coach', 'dental', 'clinic', 'travel', 'sweets'],
  PAHAR: ['travel', 'cloth', 'cafe', 'mobile', 'chai', 'shoes', 'bakery', 'optic', 'kebab', 'jewel', 'taxi', 'bout', 'sweets', 'chem'],
  KAMLA: ['hard', 'elec', 'furn', 'paint', 'tyre', 'glass', 'chai', 'bike', 'print'],
};
/** A list of shops by its name in the plan, or as it is. */
export const listOf = (l) => (typeof l === 'string' ? LISTS[l] : l);
export const SHUT = ['sh_green', 'sh_blue', 'sh_grey', 'sh_red', 'sh_cream'];

/**
 * Shops for a row's floors, dealt from a list but never one whose board is already up beside it, over
 * it, or on the end of the row built before (the last eight put up; fewer from a short list).
 */
export const fresh = (st, list) => {
  const draw = deal(st.rnd, list), far = Math.min(8, Math.floor(new Set(list).size * 0.6));
  return () => {
    let k = draw();
    for (let i = 0; i < list.length && (st.ctx.boardsUp || []).slice(-far).includes(k); i++) k = draw();
    (st.ctx.boardsUp ||= []).push(k);
    return k;
  };
};
/** The one the dice chose, unless it is up next door: then the next in the list that isn't. */
const anew = (st, k, list, near = 3) => {
  const up = (st.ctx.boardsUp ||= []), last = up.filter((q) => list.includes(q)).slice(-near);
  const i = list.indexOf(k), got = last.includes(k) ? list.map((_, j) => list[(i + j) % list.length]).find((q) => !last.includes(q)) || k : k;
  up.push(got);
  return got;
};

/** A shop's board standing off the wall on its frame, leaning out a little at the top. */
export function shopBoard(st, key, u0, u1, y, h, o, lean = 0.12) {
  const it = st.A['b_' + key], { S } = st;
  S.quad('gg', [u0, y, o + 0.16], [u1, y, o + 0.16], [u1, y + h, o + 0.16 + lean], [u0, y + h, o + 0.16 + lean], [0, -0.1, 1], WHITE, 1, [it.uv[0], it.uv[1], it.uv[2], it.uv[1], it.uv[2], it.uv[3], it.uv[0], it.uv[3]]);
  S.quad('plain', [u0, y + h, o + 0.16 + lean], [u1, y + h, o + 0.16 + lean], [u1, y + h, o], [u0, y + h, o], [0, 1, 0], COL.steel, 0.9);
  if (!st.lite) {
    S.quad('plain', [u0, y, o], [u1, y, o], [u1, y, o + 0.16], [u0, y, o + 0.16], [0, -1, 0], COL.dark, 0.7);
    for (const [u, n] of [[u0, -1], [u1, 1]]) S.quad('plain', [u, y, o], [u, y, o + 0.16], [u, y + h, o + 0.16 + lean], [u, y + h, o], [n, 0, 0], COL.dark, 0.8);
  }
}
/** An upright sign o out from the front on two arms, read by whoever drives up to it. wall: where the arms are fixed. */
export function blade(st, key, u, y, h, o, wall = o) {
  const it = st.A[key], w = (h * it.w) / it.h, T = st.S.sub(u, 0, o + 0.25 + w / 2, -Math.PI / 2);
  T.B = st.B;
  for (const back of [false, true]) T.cell(it, -w / 2, w / 2, y, y + h, back ? -0.13 : 0.13, { key: 'gg', back });
  T.box('plain', -w / 2 - 0.03, w / 2 + 0.03, y - 0.03, y + h + 0.03, -0.12, 0.12, COL.dark, 'lrtb');
  for (const q of [0.14, 0.82]) st.S.box('plain', u - 0.035, u + 0.035, y + h * q, y + h * q + 0.07, wall, o + 0.3, COL.steel, 'lrtb');
}
/** A hoarding on legs on a roof, its lattice behind, its lamps. */
function roofAd(st, key, u, y, o, w, legs = 1.8) {
  const it = st.A[key], { S } = st, h = (w * it.h) / it.w;
  sign(st, key, u - w / 2, u + w / 2, y + legs, y + legs + h, o, { t: 0.2 });
  const n = Math.max(2, Math.round(w / 3));
  for (let k = 0; k <= n; k++) {
    const a = u - w / 2 + 0.2 + ((w - 0.4) * k) / n;
    S.box('plain', a - 0.06, a + 0.06, y, y + legs + h, o - 0.42, o - 0.3, COL.steel, 'fklr');
    if (!st.lite) S.tube('plain', [[a, y, o - 2.2], [a, y + legs + h * 0.8, o - 0.4]], 0.05, COL.steel, 4);
  }
  if (!st.lite) for (let k = 0; k < n; k++) {
    const a = u - w / 2 + (w * (k + 0.5)) / n;
    S.tube('plain', [[a, y + legs - 0.1, o], [a, y + legs - 0.25, o + 1.1]], 0.03, COL.steel, 4);
    S.box('lamp', a - 0.16, a + 0.16, y + legs - 0.32, y + legs - 0.2, o + 1, o + 1.2, C('#fff0d0'), 'fklrtb');
  }
}

// ------------------------------------------------------------------ the malls

/**
 * A mall: a street floor of shops under their boards, big blank storeys hung with advertisements,
 * a glass hall in the middle with its name over it.
 */
function mall(st, { n = 3, S0 = 5.2, col = COL.white, key = 'panel', tint = TINT.blue, hall = 14, at = 0, ads = [], talls = [], label, labelH = 2.4, wing = true, led = null, pylon = null, letters = 'hall', bandCol = null, convex = false, w = st.w0, L = st.w }) {
  const { S, rnd } = st, G = 6, H = G + n * S0, deal1 = fresh(st, CITY), W2 = L / 2, X = (u) => u - W2;
  const h0 = W2 + at - hall / 2, h1 = W2 + at + hall / 2, m = { tile: [4.8, 4.8] };
  w.wall(key, 0, h0, G, H, 0, col, 0.92, 1, m);
  w.wall(key, h1, w.W, G, H, 0, col, 0.88, 1, m);
  w.wall('stone', L, w.W, 0, G, 0, col, 0.78, 0.95, m);
  // the shops
  for (const [a, b] of [[0.5, h0], [h1, L - 0.5]]) {
    if (b - a < 4) continue;
    w.bays(5.2, (u, c) => {
      const s = deal1(), it = st.A['b_' + s];
      w.wall('gg', u - c / 2 + 0.2, u + c / 2 - 0.2, 0.3, 4.4, -0.9, WHITE, 1, 1, { uv: st.A[ROOM[s]].uv });
      const bw = Math.min(c - 0.6, 4.7), bh = (bw * it.h) / it.w;
      w.wall('gg', u - bw / 2, u + bw / 2, 4.62, 4.62 + bh, 0.14, WHITE, 1, 1, { uv: it.uv });
    }, a, b);
    w.ledge('flood', a, b, 4.4, -0.9, 0, COL.white, 0.9, false);
    w.ledge('stone', a, b, 0.3, -0.9, 0.3, COL.off, 0.95, true, 4.8);
    w.wall('stone', a, b, 0, 0.3, 0.3, COL.off, 0.7, 0.9, m);
    w.wall('flood', a, b, 4.4, G, 0, bandCol || COL.dark, 0.9, 1);
    w.posts(key, 5.2, 0.42, 0, G, -0.9, 0.04, col, { u0: a, u1: b });
  }
  for (const [a, b] of [[0, 0.5], [L - 0.5, L]]) w.wall(key, a, b, 0, G, 0, col, 0.8, 1, m);
  w.band('flood', 0, L, G - 0.1, G + 0.35, 0, 0.4, col, 'ftb');
  // the hall: glass from the ground to over the roof, its frame, the doors under a canopy
  w.wall('curtain', h0, h1, 4.6, H + 1.6, 0.5, tint, 0.9, 1, { tile: PANE(1.75, 5.2) });
  w.wall('gg', h0 + 0.4, (h0 + h1) / 2, 0.3, 4.6, 0.3, WHITE, 1, 1, { uv: st.A.in_lobby.uv });
  w.wall('gg', (h0 + h1) / 2, h1 - 0.4, 0.3, 4.6, 0.3, WHITE, 1, 1, { uv: st.A.in_lobby2.uv });
  if (!convex) {
    portal(st, X(h0) - 0.6, X(h1) + 0.6, 0, H + 3, -1.2, 1.5, 1.3, bandCol || COL.white);
    canopy(st, X(h0) + 1.6, X(h1) - 1.6, 4.7, 0.5, 5.4, { leafCol: bandCol || COL.white });
  } else for (const u of [h0, h1]) w.post(key, u, 1.1, 0, H + 3, -0.4, 1.5, bandCol || COL.white, 'flrt');
  if (label) {
    const y = letters === 'roof' ? H + 1.9 : H - 3.4;
    if (convex) nameOn(w, label, L / 2 + at, letters === 'roof' ? H + 2 : y, 0.9, labelH);
    else name(st, label, at, y, letters === 'roof' ? 0.4 : 0.92, labelH);
    if (letters === 'roof' && !st.lite) for (let k = -4; k <= 4; k++) S.box('plain', at + k * 1.9 - 0.05, at + k * 1.9 + 0.05, H, H + 4.2, 0.1, 0.2, COL.steel, 'fklr');
  }
  // the advertisements: big ones between slim windows
  const place = (list, a, b, tall) => list.forEach((q, k) => {
    const it = st.A[q], u = a + ((b - a) * (k + 0.5)) / list.length, room = (b - a) / list.length - 1.2;
    let bw = room, bh = (bw * it.h) / it.w;
    const max = n * S0 - 2;
    if (bh > max) (bh = max), (bw = (bh * it.w) / it.h);
    const y = G + 1 + (n * S0 - 1.4 - bh) * (tall ? 0.5 : 0.62);
    w.band('plain', u - bw / 2 - 0.12, u + bw / 2 + 0.12, y - 0.12, y + bh + 0.12, 0, 0.3, COL.dark, 'ftbe');
    w.wall('gg', u - bw / 2, u + bw / 2, y, y + bh, 0.32, WHITE, 1, 1, { uv: it.uv });
    if (!st.lite) for (let j = 0; j < Math.round(bw / 2.4); j++) {
      const v = u - bw / 2 + 1.2 + j * 2.4;
      w.post('plain', v, 0.05, y + bh + 0.1, y + bh + 0.15, 0, 1.3, COL.steel, 'lr');
      w.post('lamp', v, 0.3, y + bh + 0.02, y + bh + 0.14, 1.15, 1.36, C('#fff0d0'), 'flrb');
    }
  });
  if (h0 > 6) place(ads.slice(0, Math.ceil(ads.length / 2)), 0.8, h0 - 1, 0);
  if (L - h1 > 6) place(talls.length ? talls : ads.slice(Math.ceil(ads.length / 2)), h1 + 1, L - 0.8, talls.length);
  if (led) {
    // (a screen on its own frame, the picture made of light)
    const it = st.A[led], a = X(L) - 13.4;
    S.box('plain', a - 0.3, a + 12.3, H + 1.4, H + 8.1, -0.7, 0.1, COL.black, 'fklrtb');
    S.cell(it, a, a + 12, H + 1.7, H + 7.7, 0.12, { key: 'gg' });
    for (const u of [a + 1.5, a + 10.5]) S.box('plain', u - 0.14, u + 0.14, H, H + 1.4, -0.5, -0.2, COL.steel, 'fklr');
  }
  if (pylon) {
    const u = X(pylon.u ?? 3);
    S.box('stone', u - 2.2, u + 2.2, 0, H + 9, -0.6, 1.9, pylon.col, 'fklrt', 1, [0, 0, 0.9, 0, 0.9, H / 4.8, 0, H / 4.8]);
    const it = st.A[pylon.sign], bh = 8.4, bw = (bh * it.w) / it.h;
    S.cell(it, u - bw / 2, u + bw / 2, H - 1, H - 1 + bh, 1.95, { key: 'gg' });
  }
  roof(w, H, { h: 1.3, col, key, plant: 1 });
  if (wing) prism(st, 'flood', [[X(h0) - 3.4, H + 3.2], [X(h1) + 3.4, H + 4.4], [X(h1) + 3.4, H + 4.8], [X(h0) - 3.4, H + 3.7]], -9, 3.2, COL.white);
  return H;
}
SHOPS.sitara = {
  w: 58, d: 34, h: 24, set: 9,
  shape: () => [...Array.from({ length: 13 }, (_, k) => [-29 + (58 * k) / 12, -4.5 + 4.5 * (1 - ((k - 6) / 6) ** 2)]), [29, -34], [-29, -34]],
  build(st) {
    const L = st.w0.runs[0][1];
    mall(st, { L, col: C('#b9bec2'), tint: TINT.smoke, hall: 12, at: -6, ads: ['ad_wed', 'ad_phone'], talls: ['t_sale', 't_wear'], label: 'l_sitara', letters: 'roof', labelH: 2.9, led: 'ad_film', wing: false, convex: true, bandCol: C('#8a1f24') });
    // (small square windows in a row, high up)
    if (!st.lod) for (let k = 0; k < 9; k++) st.w0.wall('gg', L - 9 + k * 0.92, L - 9 + k * 0.92 + 0.6, 18.6, 19.2, 0.04, WHITE, 1, 1, { uv: st.A.w_sq2.uv });
  },
};
SHOPS.grandArcade = {
  w: 52, d: 32, h: 24, set: 9,
  build(st) {
    const col = C('#e2c9ac'), H = mall(st, { col, key: 'stone', tint: TINT.teal, hall: 15, ads: ['ad_phone', 'ad_villa'], label: 'l_grand', bandCol: C('#8c5a44'), wing: false });
    const { S, lite } = st;
    // the round hall over the doors, its rings, a shallow dome
    S.turned('curtain', 0, 0.2, [[6.2, 6], [6.2, H + 2.4]], lite ? 12 : 22, TINT.teal, { tile: [4, 10.4] });
    for (const y of [6, 11.2, 16.4, H + 2]) S.turned('flood', 0, 0.2, [[6.2, y], [6.75, y + 0.05], [6.75, y + 0.6], [6.2, y + 0.65]], lite ? 12 : 22, col);
    S.turned('flood', 0, 0.2, [[6.7, H + 2.6], [5.6, H + 4.2], [3.4, H + 5.4], [0, H + 5.9]], lite ? 12 : 22, C('#9fb6b2'));
  },
};
SHOPS.megaSquare = {
  w: 48, d: 30, h: 26, set: 9,
  build(st) {
    const H = mall(st, { n: 4, S0: 4.6, col: C('#dfe3e4'), tint: TINT.blue, hall: 18, at: 7, ads: ['ad_chai', 'ad_villa'], talls: ['t_watch'], label: 'l_square', letters: 'roof', labelH: 2.6 });
    prism(st, 'curtain', [[-24, 6.4], [-13, 6.4], [-9, H + 0.6], [-24, H + 0.6]], -0.2, 1.1, TINT.deep, { tile: PANE(1.35, 4.6), side: COL.white, sideKey: 'flood' });
  },
};
SHOPS.regent = {
  w: 34, d: 26, h: 28, set: 9,
  build(st, { label = 'l_regent', col = '#cfc9bd' } = {}) {
    const w = st.w0, G = 5.4, n = 6, S0 = 3.7, H = G + n * S0, K = C(col), X = st.w / 2, d = fresh(st, UPPER);
    w.square = 2;
    ribbons(w, 0, w.W, G, n, S0, { col: K, sill: 1.5, tint: TINT.dark });
    scoFloor(st, w, 0, st.w, G, fresh(st, CITY), 5.4);
    w.wall('stone', st.w, w.W, 0, G, 0, K, 0.78, 1, { tile: [4.8, 4.8] });
    for (let k = 0; k < 4; k++) shopBoard(st, d(), -X + 1.2 + (k % 2) * 8, -X + 7.2 + (k % 2) * 8, G + 3.75 + Math.floor(k / 2) * S0 * 2 - 0.15, 1.35, 0.02, 0);
    st.S.box('panel', X - 7.6, X - 2, 0, H + 6, -0.5, 1.7, C('#8c2f2b'), 'fklrt', 1, [0, 0, 1.2, 0, 1.2, 7, 0, 7]);
    st.S.cell(st.A.t_watch, X - 7, X - 2.6, H - 6, H + 2.8, 1.74, { key: 'gg' });
    name(st, label, -X * 0.3, H - 0.4, 0.1, 1.7);
    roof(w, H, { col: K, tanks: 2 });
    canopy(st, X - 7.9, X - 1.7, 4, 0, 4);
  },
};
SHOPS.metropolis = {
  w: 66, d: 36, h: 28, set: 7,
  build(st) {
    const H = mall(st, { n: 4, S0: 4.9, col: C('#e8e7e1'), tint: TINT.smoke, hall: 16, at: 4, ads: ['ad_film', 'ad_wed'], talls: ['t_sale', 't_wear', 't_watch'], label: 'l_metro', letters: 'hall', labelH: 2.1, bandCol: C('#c9c6bd'), wing: false });
    const { S, lite } = st;
    // the corner tower, stacked with advertisements on two sides
    S.box('panel', -33, -23, 0, H + 13, -8, 2.2, COL.white, 'fklrt', 1, [0, 0, 2, 0, 2, 9, 0, 9]);
    [['ad_phone', H + 7], ['ad_chai', H + 1.6], ['ad_villa', H - 3.8]].forEach(([k, y]) => {
      S.cell(st.A[k], -32.4, -23.6, y, y + 4.4, 2.25, { key: 'gg' });
      const T = S.sub(-33, 0, -2.9, -Math.PI / 2);
      T.B = st.B;
      T.cell(st.A[k], -4.4, 4.4, y, y + 4.4, 0.05, { key: 'gg' });
    });
    // the great M over the doors, folded from steel
    const M = [[0, 0], [1.2, 0], [1.2, 4.6], [3, 1.6], [4.8, 4.6], [4.8, 0], [6, 0], [6, 7], [4.9, 7], [3, 3.6], [1.1, 7], [0, 7]].map(([u, y]) => [1 + u, H + 3.2 + y * 0.85]);
    prism(st, 'flood', M, 0.4, 1.1, COL.red);
    void lite;
  },
};
SHOPS.cityCentre = {
  w: 60, d: 30, h: 20, set: 13,
  build(st) {
    const H = mall(st, { n: 2, S0: 5.4, col: C('#d9cfc0'), key: 'stone', tint: TINT.green, hall: 13, at: -10, ads: ['ad_rush', 'ad_wed'], talls: [], label: 'l_centre', labelH: 2.2, bandCol: C('#2a5a8c') });
    roofAd(st, 'ad_film', 10, H, -2, 13);
    roofAd(st, 'ad_villa', -20, H, -2, 11);
    // the wide steps down to the street
    for (let k = 0; k < 4; k++) st.S.box('stone', -26 + k * 0.4, 14 - k * 0.4, 0, 0.62 - k * 0.15 + 0.02, 0.3, 1.8 + k * 1.1, COL.off, 'flrt', 1, [0, 0, 8, 0, 8, 0.4, 0, 0.4]);
  },
};
/** A department store: a white box, a glass corner, a wall of posters, its name in lights. */
SHOPS.store = {
  w: 52, d: 30, h: 24, set: 9,
  build(st) {
    const X = st.w / 2, H = mall(st, { n: 3, S0: 5, col: C('#eceae6'), tint: TINT.blue, hall: 13, at: X - 6.6, ads: ['ad_wed', 'ad_phone', 'ad_film'], talls: [], label: '', bandCol: C('#d5601f'), wing: false, convex: true });
    const it = st.A.b_mart, { S } = st, bw = 17, bh = (bw * it.h) / it.w;
    S.box('plain', -X + 1.6, -X + 2 + bw + 0.4, H + 1.5, H + 1.9 + bh + 0.4, -0.5, 0.1, COL.dark, 'fklrtb');
    S.cell(it, -X + 1.9, -X + 1.9 + bw, H + 1.8, H + 1.8 + bh, 0.13, { key: 'gg' });
    for (let k = 0; k < 4; k++) S.box('plain', -X + 3 + k * 5 - 0.1, -X + 3 + k * 5 + 0.1, H, H + 1.8, -0.4, -0.2, COL.steel, 'fklr');
  },
};
/**
 * The hub: two long floors of restaurants, brick, black steel and glass by turns, each with its
 * terrace over the street, awnings, strings of lamps, a glazed arcade over the middle.
 */
SHOPS.hub = {
  w: 74, d: 22, h: 13, set: 12,
  build(st) {
    const { S, A, rnd, lite } = st, m = Math.round(st.w / 10.4), c = st.w / m, next = fresh(st, ['cafe', 'rest', 'burger', 'pizza', 'bakery', 'momo', 'dosa', 'cafe', 'gym', 'sweets']), pick = pickOf(rnd), G = 4.6, H = 9.4;
    const SK = [['brick', '#e6cfc2', 1.84], ['panel', '#33393d', 4.8], ['stone', '#d8c9ae', 4.8], ['panel', '#7a3a26', 4.8], ['brick', '#c9a898', 1.84], ['flood', '#e9e6df', 0], ['panel', '#2f4a44', 4.8]];
    for (let k = 0; k < m; k++) {
      const a = -st.w / 2 + k * c, b = a + c, [key, hex, t] = SK[k % SK.length], K = C(hex), s = next(), it = A['b_' + s], up = G + 4 + (k % 3) * 0.7, w = vol(st, rect(a, b, -st.d, 0), 0, true), tile = t ? { tile: [t, t] } : undefined;
      w.wall(key, c, w.W, 0, up, 0, K, 0.8, 1, tile);
      w.wall('gg', 0.35, c / 2, 0.25, 3.4, -0.5, WHITE, 1, 1, { uv: A[ROOM[s]].uv });
      w.wall('gg', c / 2, c - 0.35, 0.25, 3.4, -0.5, WHITE, 1, 1, { uv: A[pick(['in_cafe', 'in_dhaba', 'in_lobby2'])].uv });
      w.ledge('flood', 0.35, c - 0.35, 3.4, -0.5, 0, COL.dark, 0.8, false);
      w.wall('stone', 0, c, 0, 0.25, 0, COL.off, 0.8, 0.95, { tile: [4.8, 4.8] });
      w.ledge('stone', 0, c, 0.25, -0.5, 0, COL.off, 0.9);
      for (const [p, q] of [[0, 0.35], [c - 0.35, c]]) w.wall(key, p, q, 0.25, G, 0, K, 0.8, 1, tile);
      w.wall(key, 0.35, c - 0.35, 3.4, G, 0, K, 0.94, 1, tile);
      // upstairs: glass doors back behind the terrace, the terrace's rail and its shade
      w.wall('gg', 0.35, c / 2, G + 0.1, G + 3.1, -3, WHITE, 1, 1, { uv: A[pick(['in_cafe', 'in_dhaba'])].uv });
      w.wall('gg', c / 2, c - 0.35, G + 0.1, G + 3.1, -3, WHITE, 1, 1, { uv: A.in_lobby2.uv });
      w.wall(key, 0, c, G + 3.1, up, -3, K, 0.9, 1, tile);
      w.ledge('stone', 0, c, G + 0.1, -3, 0.9, COL.off, 0.9, true, 4.8);
      for (const [u, d] of [[0.35, 1], [c - 0.35, -1]]) w.end(key, u, d, G, up, -3, 0, K, 0.7, 0.95);
      for (const [p, q] of [[0, 0.35], [c - 0.35, c]]) w.wall(key, p, q, G, up, 0, K, 0.8, 1, tile);
      w.band('flood', 0, c, G - 0.14, G + 0.1, 0, 0.9, COL.dark, 'ftbe');
      S.box('curtain', a + 0.1, b - 0.1, G + 0.12, G + 1.1, 0.8, 0.84, TINT.silver, 'fk', 1, [RAIL, 0, RAIL + 0.9, 0, RAIL + 0.9, 0.12, RAIL, 0.12]);
      S.box('plain', a, b, G + 1.1, G + 1.16, 0.78, 0.87, COL.black, 'fktb');
      w.cap('flood', up, COL.roof);
      w.wall(key, 0, w.W, up, up + 0.5, 0, K, 1, 1, tile);
      w.ledge('flood', 0, w.W, up + 0.5, -0.25, 0, K, 1);
      // its name over the door; an awning or a slatted shade over the tables upstairs
      const bw = Math.min(c - 2, 5.4), bh = (bw * it.h) / it.w;
      S.cell(it, (a + b) / 2 - bw / 2, (a + b) / 2 + bw / 2, 3.44, 3.44 + bh, 0.12, { key: 'gg' });
      S.box('plain', (a + b) / 2 - bw / 2 - 0.04, (a + b) / 2 + bw / 2 + 0.04, 3.4, 3.48 + bh, 0, 0.11, COL.black, 'lrtb');
      if (k % 2) {
        const col = C(pick(['#a83224', '#25503f', '#d8d2c2', '#2f3f5a']));
        S.quad('flood', [a + 0.3, G + 2.5, 0.8], [b - 0.3, G + 2.5, 0.8], [b - 0.3, G + 3.2, -2.9], [a + 0.3, G + 3.2, -2.9], [0, 1, 0.2], col, 1);
        S.quad('flood', [a + 0.3, G + 2.48, 0.8], [b - 0.3, G + 2.48, 0.8], [b - 0.3, G + 3.18, -2.9], [a + 0.3, G + 3.18, -2.9], [0, -1, 0], col, 0.7);
      } else if (!lite) for (let j = 0; j < 9; j++) S.box('plain', a + 0.5 + (j * (c - 1)) / 8 - 0.05, a + 0.5 + (j * (c - 1)) / 8 + 0.05, G + 2.95, G + 3.1, -2.9, 0.8, C('#5b4636'), 'flrtb');
      for (const u of [a + 0.35, b - 0.35]) S.box('plain', u - 0.05, u + 0.05, G + 1.1, G + 3, 0.74, 0.84, COL.black, 'fklr');
      // (its lamps, on a string across)
      for (let j = 0; j < (lite ? 4 : 9); j++) {
        const f = (j + 0.5) / (lite ? 4 : 9), y = G + 2.4 - Math.sin(f * Math.PI) * 0.35;
        S.box('lamp', a + c * f - 0.06, a + c * f + 0.06, y, y + 0.14, 0.86, 0.98, C('#ffd48a'), 'fklrb');
      }
    }
    // the arcade between them: a vault of glass on white hoops, its name before it
    const n = lite ? 8 : 14, R = 5.4, P = (k) => [Math.cos((k / n) * Math.PI) * R, H - 1.2 + Math.sin((k / n) * Math.PI) * R * 0.8];
    for (let k = 0; k < n; k++) {
      const [u0, y0] = P(k), [u1, y1] = P(k + 1);
      S.quad('curtain', [u1, y1, 2.4], [u0, y0, 2.4], [u0, y0, -20], [u1, y1, -20], [(u0 + u1) / 2, (y0 + y1) / 2 - H + 1.2, 0], TINT.silver, 1, [RAIL, k / 6, RAIL, (k + 1) / 6, RAIL + 2, (k + 1) / 6, RAIL + 2, k / 6]);
      for (const o of lite ? [2.4] : [2.4, -3, -8.4]) S.tube('flood', [[u0, y0 + 0.05, o], [u1, y1 + 0.05, o]], 0.13, COL.white, 5);
    }
    name(st, 'l_square', 0, H + 0.5, 2.6, 1.5);
  },
};
SHOPS.ambar = {
  w: 84, d: 40, h: 28, set: 16,
  build(st) {
    const col = C('#d9c4a0'), H = mall(st, { n: 4, S0: 4.8, col, key: 'stone', tint: TINT.teal, hall: 22, at: 0, ads: ['ad_wed', 'ad_phone'], talls: ['t_wear', 't_sale', 't_watch'], label: 'l_ambar', letters: 'roof', labelH: 3.4, bandCol: C('#a4552f'), wing: false, pylon: { u: 26, col: C('#a4552f'), sign: 't_sale' } });
    // a curved glass porch the width of the hall
    const { S, lite } = st, n = lite ? 6 : 12, p = (k) => {
      const a = (k / n) * Math.PI * 0.5;
      return [7.4 * Math.sin(a), 5.2 + 5 * Math.cos(a)];
    };
    for (let k = 0; k < n; k++) {
      const [o0, y0] = p(k), [o1, y1] = p(k + 1);
      S.quad('curtain', [-10, y1, 1.2 + o1], [10, y1, 1.2 + o1], [10, y0, 1.2 + o0], [-10, y0, 1.2 + o0], [0, o0 + 1, y0], TINT.silver, 1, [RAIL, k / 9, RAIL + 1.8, k / 9, RAIL + 1.8, (k + 1) / 9, RAIL, (k + 1) / 9]);
    }
    for (const u of [-10, -5, 0, 5, 10]) S.tube('flood', Array.from({ length: n + 1 }, (_, k) => [u, p(k)[1] + 0.05, 1.2 + p(k)[0]]), 0.14, COL.white, 5);
    void H;
  },
};

// ------------------------------------------------------------------ rows of shop-offices

/** The street floor of a row: each shop's room behind a verandah, its board over it. */
function scoFloor(st, w, u0, u1, G, next, every = 4.2, { deep = 2.4, shut = 0.12, boards = true } = {}) {
  const { rnd, A } = st, S = st.S, W2 = st.w / 2;
  w.bays(every, (u, c) => {
    const s = next(), closed = rnd() < shut, a = u - c / 2, b = u + c / 2;
    w.wall('gg', a + 0.14, b - 0.14, 0.3, 3.05, -deep, WHITE, 1, 1, { uv: A[closed ? SHUT[Math.floor(rnd() * 5)] : ROOM[s]].uv });
    w.wall('flood', a, a + 0.14, 0.3, 3.05, -deep, COL.off, 0.8, 1);
    w.wall('flood', b - 0.14, b, 0.3, 3.05, -deep, COL.off, 0.8, 1);
    if (boards) shopBoard(st, s, a - W2 + 0.06, b - W2 - 0.06, 3.12, Math.min(1.15, G - 3.2), 0);
  }, u0, u1);
  w.ledge('flood', u0, u1, 3.05, -deep, 0, COL.off, 0.8, false);
  w.wall('flood', u0, u1, 3.05, G, 0, COL.off, 0.9, 1);
  w.ledge('setts', u0, u1, 0.3, -deep, 0, WHITE, 0.95, true, 2.4);
  w.wall('stone', u0, u1, 0, 0.3, 0, COL.off, 0.7, 0.9, { tile: [4.8, 4.8] });
  // (its two ends, each a hand's breadth in from the party wall: the next house's side wall stands in that very plane)
  for (const [u, dir] of [[u0, 1], [u1, -1]]) {
    w.end('flood', u + dir * 0.06, dir, 0.3, 3.05, -deep, 0, COL.off, 0.6, 0.9);
    w.wall('flood', Math.min(u, u + dir * 0.06), Math.max(u, u + dir * 0.06), 0.3, 3.05, 0, COL.off, 0.8, 0.9);
  }
  void S;
}
/**
 * A row of shop-offices, each a bay of its own: a verandah of shops, three floors of ribbon
 * windows half behind their boards, some re-dressed in glass or sheet; split ACs, tanks, a
 * hoarding on the roof.
 */
SHOPS.sco = {
  w: 50, d: 17, h: 15, set: 7,
  build(st, { unit = 8.3, n = 3, list = CITY, corner = 0 } = {}) {
    const { S, A, rnd, lite } = st, m = Math.max(1, Math.round(st.w / unit)), c = st.w / m, G = 4.35, S0 = 3.35, next = fresh(st, listOf(list)), up = fresh(st, UPPER), bl = deal(rnd, ['u_gym', 'u_bank', 'u_cafe', 'u_chem', 'u_bar', 'u_forex']), pick = pickOf(rnd);
    const skin = deal(rnd, ['old', 'old', 'glass', 'sheet', 'old', 'grey', 'glass']), tops = [];
    for (let k = 0; k < m; k++) {
      const a = -st.w / 2 + k * c, b = a + c, nk = n - (rnd() < 0.18 ? 1 : 0), H = G + nk * S0, kind = corner && k === m - 1 ? 'curve' : skin();
      const K = kind === 'sheet' ? C(pick(['#a83a2c', '#2f5f8a', '#d8a63a', '#5a6a70', '#e6e4de'])) : C(pick(['#e9e4d6', '#dcd5c6', '#e4ddd0', '#d2cec4', '#efe9dc']));
      const w = vol(st, kind === 'curve' ? [[a, 0], [b - 5, 0], [b - 2.4, -0.7], [b - 0.7, -2.4], [b, -5], [b, -st.d], [a, -st.d]] : rect(a, b, -st.d, 0), 0, true), fr = kind === 'curve' ? w.W - st.d * 2 - c + 5 - 5 : c;
      // the back and sides, plain, stained
      w.wall('wall', kind === 'curve' ? w.runs[0][1] : c, w.W, 0, H, 0, C('#cfc7b6'), 0.8, 0.98);
      scoFloor(st, w, 0, Math.min(c, fr > 0 ? c : c), G, next, 4.2);
      if (kind === 'curve') {
        const e = w.runs[0][1];
        w.wall('curtain', 0, e, G, H + 0.8, 0.02, TINT.blue, 0.9, 1, { tile: PANE(1.35, S0) });
        w.wall('gg', c, e, 0.3, G, 0, WHITE, 1, 1, { uv: A.in_cafe.uv });
        floors(w, 0, e, G, nk, S0, { h: 0.3, out: 0.16, col: COL.white });
      } else if (kind === 'glass') {
        w.wall('curtain', 0.5, c - 0.5, G + 0.2, H, 0.02, TINT[pick(['blue', 'smoke', 'green', 'sea'])], 0.88, 1, { tile: PANE(1.25, S0) });
        for (const [p, q, e] of [[0, 0.5, -1], [c - 0.5, c, 1]]) pier(w, 'panel', p, q, G, H - 0.1, 0, 0.2, K, e, { tile: [4.8, 4.8] });
        w.band('panel', 0, c, H - 0.1, H + 0.9, 0, 0.2, K, 'ftbe', 1, 4.8);
        if (!st.lod) for (let j = 1; j < nk; j++) w.band('flood', 0.5, c - 0.5, G + j * S0 - 0.1, G + j * S0 + 0.1, 0, 0.1, C('#c9d0d2'), 'ftb');
      } else if (kind === 'sheet') {
        w.band('panel', 0, c, G, H + 1.2, 0, 0.12, K, 'ftbe', 1, 4.8);
        for (let j = 0; j < nk; j++) w.wall('gg', c * 0.14, c * 0.86, G + j * S0 + 1.15, G + j * S0 + 2.75, 0.15, WHITE, 1, 0.9, { uv: A[pick(['w_band', 'w_band2'])].uv });
      } else {
        const lay = kind === 'grey' ? 'stone' : 'wall';
        for (let j = 0; j <= nk; j++) {
          const y = G + j * S0;
          w.band(lay, 0, c, j ? y - 0.45 : y, j === nk ? y : y + 1.0, -0.22, 0, K, 'ftb', 1, lay === 'stone' ? 4.8 : 0);
          if (j < nk) {
            const g = 2;
            for (let q = 0; q < g; q++) w.wall('gg', (c * q) / g, (c * (q + 1)) / g, y + 1.0, y + S0 - 0.45, -0.22, WHITE, 1, 0.86, { uv: A[pick(['w_band', 'w_band', 'w_band2'])].uv });
          }
        }
        for (const [p, q, e] of [[0, 0.32, -1], [c - 0.32, c, 1]]) pier(w, lay, p, q, G, H, -0.22, 0.1, K, e);
        w.wall(lay, 0, c, H, H + 0.01, 0, K);
      }
      // the boards up the front, the machines, the uprights between two shops
      // (as far as it is flat: past there the corner bends away behind them)
      const flat = kind === 'curve' ? c - 5 : c;
      for (let j = 0; j < nk; j++) if (rnd() < (kind === 'glass' ? 0.4 : 0.72)) {
        const bw = Math.min(flat - (flat < c ? 0.3 : 1.2), 4 + rnd() * 2.6), u = a + flat / 2 + (rnd() - 0.5) * Math.max(0, flat - bw - 0.8);
        shopBoard(st, up(), u - bw / 2, u + bw / 2, G + j * S0 + (kind === 'glass' ? 0.1 : -0.12), (bw * 1.05) / 4.6, 0.16, 0.04);
      }
      const acs = [];
      if (!st.lod) for (let j = 0; j < 3; j++) if (rnd() < 0.75 && kind !== 'glass') {
        const u = a + 0.9 + rnd() * (flat - 1.8), f = Math.floor(rnd() * nk);
        if (acs.some(([p, q]) => q === f && Math.abs(p - u) < 1)) continue;
        acs.push([u, f]);
        acBox(st, u, G + f * S0 + 2.85, kind === 'sheet' ? 0.14 : -0.02);
      }
      if (k && rnd() < 0.55) blade(st, bl(), a, G + 0.8 + rnd() * 1.4, 4.6, 0.2);
      if (kind !== 'curve') roof(w, H + (kind === 'sheet' ? 0.6 : 0), { h: kind === 'old' || kind === 'grey' ? 1 : 0.9, col: kind === 'old' || kind === 'grey' ? K : COL.off, key: 'flood', plant: 0, tanks: [1, 2] });
      else w.cap('flood', H + 0.8, COL.roof);
      if (!st.lod && rnd() < 0.7) S.box('wall', a + 1, a + 3.8, H, H + 2.6, -st.d + 3, -st.d + 6.4, C('#d8d0c0'), 'fklrt');
      if (k % 3 === 1 && rnd() < 0.7) roofAd(st, pick(['ad_villa', 'ad_chai', 'ad_phone', 'ad_film', 'ad_wed']), a + c / 2, H, -2, c - 0.6, 1.4);
      tops.push([a, b, H, kind === 'curve' ? 5 : 0]);
    }
    // (their sides, where nothing stands against them)
    tops.forEach(([a, b, H, t0], k) => {
      for (const [e, u, by] of [[-1, a, tops[k - 1]], [1, b, tops[k + 1]]]) flank(st, e, u, by ? by[2] + 1.3 : 0, H, st.d - (e > 0 ? t0 : 0), { G, S0, t0: e > 0 ? t0 : 0, col: C('#cfc7b6') });
    });
  },
};

/**
 * A market row: narrow shops one to three floors high, no two alike, plaster in old colours,
 * bare brick up the sides, tin and tarpaulin over the pavement, boards, tanks, washing.
 */
SHOPS.market = {
  w: 44, d: 13, h: 10, set: 3,
  build(st, { list = MARKET, unit = 4.4, tall = 2.2, inn = 0 } = {}) {
    const { S, A, rnd, lite } = st, m = Math.max(2, Math.round(st.w / unit)), next = fresh(st, listOf(list)), pick = pickOf(rnd), up = fresh(st, UPPER);
    const cut = [0];
    for (let k = 0; k < m; k++) cut.push(cut[k] + 0.78 + rnd() * 0.44);
    const f = st.w / cut[m], ACC = ['#e6dcc6', '#d9c9a8', '#c9d6d2', '#e8cfa6', '#d6b8a0', '#cdd8c0', '#e9e6de', '#b9cbd8'];
    let prev = 0;
    const tops = [];
    for (let k = 0; k < m; k++) {
      const a = -st.w / 2 + cut[k] * f, b = -st.w / 2 + cut[k + 1] * f, c = b - a, n = Math.max(0, Math.min(3, Math.round(rnd() * tall))), G = 3.9 + rnd() * 0.4, S0 = 3.1, H = G + n * S0, K = C(pick(ACC)), s = next(), it = A['b_' + s], shut = rnd() < 0.16;
      const back = -st.d + rnd() * 2, w = vol(st, rect(a, b, back, 0), 0, true), bare = rnd() < 0.55;
      w.wall(bare ? 'brick' : 'wall', c, w.W, 0, H, 0, rnd() < 0.5 ? C('#e2d6c8') : K, 0.8, 1, { tile: [1.84, 1.84] });
      tops.push([a, b, H, -back, G, K, bare]);
      // the shop: open to the street behind its shutter, or shut
      w.wall('gg', 0.22, c - 0.22, 0.24, 2.95, shut ? -0.12 : -1.5, WHITE, 1, 1, { uv: A[shut ? pick(SHUT) : ROOM[s]].uv });
      if (!shut) {
        w.ledge('wall', 0.22, c - 0.22, 2.95, -1.5, 0, C('#cfc6b4'), 0.7, false);
        w.ledge('setts', 0, c, 0.24, -1.5, 0.3, WHITE, 0.9, true, 2.4);
        for (const [u, d] of [[0.22, 1], [c - 0.22, -1]]) w.end('wall', u, d, 0.24, 2.95, -1.5, 0, K, 0.55, 0.85);
        w.band('plain', 0.22, c - 0.22, 2.68, 2.95, -0.2, -0.02, C('#8f9a9a'), 'fb'); // (its shutter rolled up)
      }
      w.wall('wall', 0, c, 0, 0.24, 0.3, COL.conc, 0.6, 0.8);
      w.wall('wall', 0, 0.22, 0.24, G, 0, K, 0.78, 1);
      w.wall('wall', c - 0.22, c, 0.24, G, 0, K, 0.78, 1);
      w.wall('wall', 0.22, c - 0.22, 2.95, G, 0, K, 0.9, 1);
      const bh = Math.min(1.1, ((c - 0.2) * it.h) / it.w);
      shopBoard(st, s, a + 0.1, b - 0.1, 3.0, bh, 0.02, 0.16);
      // the floors over it
      if (n) {
        punched(w, 0, c, G, n, S0, { every: 2.3, ww: 1.4, h: 1.35, sill: 1, col: K, item: () => pick(['w_grill', 'w_alu', 'w_grill2', 'w_grill3', 'w_alu2']), hood: st.lod ? 0 : 0.5, hoodCol: K });
        if (rnd() < 0.45 && c > 3.4 && !st.lod) {
          // (a balcony, its rail, what is out on it)
          w.band('flood', 0.2, c - 0.2, G - 0.12, G + 0.06, 0, 1.0, K, 'ftbe');
          for (let q = 0; q < Math.round((c - 0.4) / 2.4); q++) w.wall('ggCut', 0.2 + q * ((c - 0.4) / Math.round((c - 0.4) / 2.4)), 0.2 + (q + 1) * ((c - 0.4) / Math.round((c - 0.4) / 2.4)), G + 0.06, G + 1.02, 0.96, WHITE, 1, 1, { uv: A.rail.uv });
          if (rnd() < 0.5) w.wall('ggCut', 0.5, 2.7, G + 0.5, G + 1.7, 0.8, WHITE, 1, 1, { uv: A.wash.uv });
        }
        if (rnd() < 0.5) shopBoard(st, inn && rnd() < 0.5 ? pick(['h_safar', 'h_aram', 'h_neel']) : up(), a + 0.3, b - 0.3, G + S0 - 0.25, Math.min(0.9, (c - 0.6) * 0.21), 0.06, 0.04);
        if (!st.lod && rnd() < 0.7) acBox(st, a + 0.8 + rnd() * (c - 1.6), G + S0 * Math.floor(rnd() * n) + 0.2, 0);
      }
      // the roof: a low wall, reinforcing rods left up for the next floor, a tank
      w.wall('wall', 0, w.W, H, H + 0.85, 0, K, 0.9, 1);
      w.ledge('wall', 0, w.W, H + 0.85, -0.18, 0, K, 1);
      w.cap('flood', H + 0.05, COL.roof);
      if (rnd() < 0.75) tank(st, a + c * 0.5, H, -4 - rnd() * 3, rnd() < 0.75);
      if (!st.lod && rnd() < 0.4) for (const [u, o, t] of [[a + 0.3, -0.3, rnd()], [b - 0.3, -0.3, rnd()]]) for (let q = 0; q < 4 && !lite; q++) S.box('plain', u + (q % 2) * 0.14 - 0.012, u + (q % 2) * 0.14 + 0.012, H + 0.8, H + 1.9 + ((t * (q + 3)) % 1) * 0.3, o - (q >> 1) * 0.14, o - (q >> 1) * 0.14 + 0.024, C('#7a4a34'), 'fklr');
      // the shade over the pavement: a tin sheet or a tarpaulin, on poles
      if (rnd() < 0.42 && !shut) {
        const col = C(pick(['#2a5fa8', '#2f7f8a', '#b9babb', '#2a5fa8', '#c8642a'])), o1 = 2.1;
        // (none where a foot bridge's stairs come down before the shop)
        const open = [a + 0.16, (a + b) / 2, b - 0.16].every((u) => {
          const p = S.p(u, 0, 1.7);
          return !st.ctx.world.clear?.blocked(p[0], p[2], 0.3, 3, 1.4);
        });
        if (open) {
          S.quad('flood', [a + 0.1, 2.62, o1], [b - 0.1, 2.62, o1], [b - 0.1, 3.02, 0.16], [a + 0.1, 3.02, 0.16], [0, 1, 0.2], col, 1);
          S.quad('flood', [a + 0.1, 2.6, o1], [b - 0.1, 2.6, o1], [b - 0.1, 3.0, 0.16], [a + 0.1, 3.0, 0.16], [0, -1, 0], col, 0.7);
          for (const u of [a + 0.16, b - 0.16]) S.box('plain', u - 0.03, u + 0.03, 0, 2.62, o1 - 0.08, o1 - 0.02, COL.steel, 'fklr');
        }
      }
      goods(st, s, a, c, shut);
      if (k && Math.min(prev, H) > 6.5 && rnd() < 0.5) blade(st, pick(['u_rooms', 'u_bar', 'u_chem', 'u_cafe']), a, 4.6, 3, 0.1);
      prev = H;
    }
    tops.forEach(([a, b, H, D, G, K, bare], k) => {
      for (const [e, u, by] of [[-1, a, tops[k - 1]], [1, b, tops[k + 1]]]) flank(st, e, u, by ? by[2] + 1 : 0, H, D, { G, col: K, ads: !bare });
    });
  },
};
/** What a shop has out on its step: slabs of marble leaning, tyres in piles, panes in a rack, crates. */
export function goods(st, s, a, c, shut) {
  const { S, rnd, lite } = st, pick = pickOf(rnd);
  if (shut || st.lod) return;
  const draw = !lite; // (a phone throws the same dice and draws none of it: the next shop along must come out the same)
  if (s === 'marble' || s === 'glass') for (let k = 0; k < 5; k++) {
    const u = a + 0.4 + k * 0.16, col = C(s === 'glass' ? '#a9d0c8' : pick(['#e9e4da', '#c8b8a0', '#5a5a5c', '#a98f78', '#7a3f32']));
    if (!draw) continue;
    S.quad('flood', [u, 0, 0.5], [u, 0, 2.2], [u + 0.34, 1.75, 2.2], [u + 0.34, 1.75, 0.5], [-1, 0.2, 0], col, 0.95);
    S.quad('flood', [u, 0, 2.2], [u + 0.07, 0, 2.2], [u + 0.41, 1.75, 2.2], [u + 0.34, 1.75, 2.2], [0, 0, 1], col, 0.86);
    S.quad('flood', [u + 0.07, 0, 0.5], [u + 0.07, 0, 2.2], [u + 0.41, 1.75, 2.2], [u + 0.41, 1.75, 0.5], [1, -0.2, 0], col, 0.8);
  } else if (s === 'tyre' || s === 'car' || s === 'bike') for (const [u, n] of !draw ? [] : [[a + 0.7, 5], [a + c - 0.7, 4]]) for (let k = 0; k < n; k++) S.turned('plain', u, 0.95, [[0.2, 0.02 + k * 0.2], [0.33, 0.04 + k * 0.2], [0.35, 0.11 + k * 0.2], [0.33, 0.18 + k * 0.2], [0.2, 0.2 + k * 0.2]], 12, C('#1c1c1e'));
  else if (['veg', 'fish', 'mart', 'dairy', 'hard', 'momo', 'chai'].includes(s)) {
    const n = Math.min(4, Math.floor((c - 0.6) / 0.68));
    for (let k = 0; k < 4; k++) {
      const u = a + c / 2 + (k - n / 2) * Math.max(0.68, Math.min(0.95, (c - 0.6) / n)), col = C(pick(['#b9873f', '#2a62b0', '#3a8a4a', '#c23a2a'])), top = C(pick(['#d8842a', '#c0392b', '#6aa03a', '#e8c23a', '#7a3a8a']));
      if (!draw || k >= n) continue;
      S.box('plain', u, u + 0.62, 0, 0.34, 0.5, 0.96, col, 'fklr', 0.95);
      S.box('plain', u + 0.03, u + 0.59, 0.3, 0.31, 0.53, 0.93, top, 't');
    }
  }
}

// ------------------------------------------------------------------ one by one

/** A house on a plot: a floor to a family, a balcony the width of each with a glass or steel rail, stone up one side, a gate. */
SHOPS.house = {
  w: 14, d: 16, h: 13, set: 5,
  build(st, { n = 0 } = {}) {
    const { S, A, rnd, lite } = st, pick = pickOf(rnd), w = st.w0, W = st.w, F = 2.7, S0 = 3.15, k = n || 3 + (rnd() < 0.4 ? 1 : 0), H = F + k * S0;
    const K = C(pick(['#efe9dc', '#e2d8c4', '#d8cdb9', '#f0ede6', '#cfc4b4', '#e6d2b4'])), T = C(pick(['#9a6a48', '#7d7468', '#b58a5a', '#5e6468', '#a8543a'])), W1 = ['w_alu', 'w_alu2', 'w_warm', 'w_alu3'];
    punched(w, W, w.W, F, k, S0, { every: 4, ww: 1.3, h: 1.3, sill: 1, col: K, item: (i) => (i % 2 ? pick(W1) : pick(W1)) });
    punched(w, 0, W, F, k, S0, { every: W / 3, ww: 2.3, h: 2.35, sill: 0.02, deep: 0.16, col: K, item: () => pick(['d_bal', 'd_bal2', 'd_bal3']) });
    // stilts: the ground floor open, dark behind
    w.wall('wall', 0, w.W, 0, F, -2.4, COL.dark, 0.5, 0.66);
    w.ledge('wall', 0, w.W, F, -2.4, 0, K, 0.66, false);
    w.posts('wall', 4.4, 0.45, 0, F, -0.45, 0, K);
    if (st.lod < 2) {
      const side = rnd() < 0.5 ? -1 : 1, e = side * (W / 2 - 1.5), rail = rnd() < 0.55;
      S.box('stone', e - 1.4, e + 1.4, 0, H + 1.6, 0, 1.75, T, 'flrt', 1, [0, 0, 0.58, 0, 0.58, 3, 0, 3]);
      for (let j = 0; j < k; j++) {
        const y = F + j * S0, a = side > 0 ? -W / 2 : e + 1.4, b = side > 0 ? e - 1.4 : W / 2;
        S.box('flood', a, b, y - 0.18, y, 0, 1.7, K, 'flrtb');
        if (rail) S.box('curtain', a + 0.05, b - 0.05, y + 0.02, y + 1, 1.58, 1.62, TINT.silver, 'fk', 1, [RAIL, 0, RAIL + 0.6, 0, RAIL + 0.6, 0.12, RAIL, 0.12]);
        else {
          const m = Math.max(1, Math.round((b - a) / 2.4));
          for (let q = 0; q < m; q++) S.cell(A.rail, a + ((b - a) * q) / m, a + ((b - a) * (q + 1)) / m, y, y + 1, 1.62, { key: 'ggCut' });
        }
        S.box('plain', a, b, y + 1, y + 1.06, 1.56, 1.65, COL.steel, 'fktb');
        if (!st.lod && rnd() < 0.4) {
          const pots = rnd() < 0.5;
          if (!lite) S.cell(pots ? A.pots : A.wash, a + 0.6, a + 3, y + 0.25, y + (pots ? 1.05 : 1.3), 1.4, { key: 'ggCut' });
          // (what they stand and hang on: a low shelf, two posts)
          if (!lite && pots) S.box('plain', a + 0.6, a + 3, y + 0.2, y + 0.25, 1.28, 1.52, COL.dark, 'fklrtb');
          if (!lite) for (const e of [a + 0.62, a + 2.98]) S.box('plain', e - 0.018, e + 0.018, y, y + (pots ? 0.2 : 1.32), 1.36, 1.4, COL.steel, 'fklr');
        }
        S.box('curtain', e - 0.7, e + 0.7, y + 0.5, y + 2.6, 1.75, 1.79, TINT.dark, 'f', 1, [0, 0, 0.13, 0, 0.13, 0.2, 0, 0.2]);
      }
      // (a slab over the top balcony)
      S.box('flood', -W / 2, W / 2, H - 0.05, H + 0.25, 0, 1.9, K, 'flrtb');
    }
    roof(w, H, { h: 1, col: K, plant: 0, tanks: st.lod > 1 ? 0 : 2 });
    if (!st.lod) S.box('wall', -1.4, 1.6, H, H + 2.6, -10, -6.6, K, 'fklrt');
  },
};

/** A petrol pump: a lit canopy on four legs, two islands of pumps, the price on a pole, its kiosk. */
SHOPS.pump = {
  w: 34, d: 20, h: 6, set: 5, solid: false,
  build(st, { col = '#c8371f' } = {}) {
    const { S, lite } = st, K = C(col), Y = 5.2;
    S.quad('tar', [-17, 0.225, 4.4], [17, 0.225, 4.4], [17, 0.225, -20], [-17, 0.225, -20], [0, 1, 0], WHITE, 1, [0, 0, 5.6, 0, 5.6, 4, 0, 4]);
    S.box('flood', -13, 11, Y, Y + 1.1, -11, 1.4, K, 'fklrt');
    S.box('flood', -13.1, 11.1, Y + 0.34, Y + 0.7, -11.1, 1.5, COL.white, 'fklr');
    S.box('flood', -13, 11, Y - 0.06, Y, -11, 1.4, COL.white, 'b', 1.5);
    for (const u of [-9, 7]) for (const o of [-8, -2]) S.box('panel', u - 0.35, u + 0.35, 0, Y, o - 0.35, o + 0.35, COL.white, 'fklr', 1, [0, 0, 0.2, 0, 0.2, 1, 0, 1]);
    for (let k = 0; k < 8; k++) S.box('lamp', -10.6 + (k % 4) * 6, -9.8 + (k % 4) * 6, Y - 0.1, Y - 0.06, -8.4 + (k >> 2) * 6, -7.6 + (k >> 2) * 6, C('#fff6e0'), 'b');
    for (const u of [-9, 7]) {
      S.box('stone', u - 0.8, u + 0.8, 0.2, 0.42, -10, 0.2, COL.off, 'fklrt');
      for (const o of [-6.4, -3.6]) {
        S.box('flood', u - 0.32, u + 0.32, 0.42, 2.05, o - 0.5, o + 0.5, COL.white, 'fklrt');
        for (const s of [-1, 1]) {
          S.box('plain', u + s * 0.33 - 0.01, u + s * 0.33 + 0.01, 1.35, 1.8, o - 0.36, o + 0.36, COL.black, 'lr');
          S.box('flood', u + s * 0.335 - 0.01, u + s * 0.335 + 0.01, 1.85, 2.03, o - 0.5, o + 0.5, K, 'lr');
          if (!lite) S.tube('plain', [[u + s * 0.33, 1.3, o + 0.3], [u + s * 0.62, 0.8, o + 0.34], [u + s * 0.5, 0.6, o + 0.42], [u + s * 0.36, 1.05, o + 0.46]], 0.03, COL.black, 5);
        }
      }
    }
    // the kiosk behind, glass and a board; the pole at the kerb
    S.box('flood', -6, 6, 0, 3.6, -19.6, -15, COL.off, 'klrt');
    S.cell(st.A.in_grocer, -5.6, -0.6, 0.2, 2.8, -14.98, { key: 'gg' });
    S.cell(st.A.in_bank, 0, 5.6, 0.2, 2.8, -14.98, { key: 'gg' });
    S.box('flood', -6, 6, 2.8, 3.6, -15.2, -14.96, K, 'fb');
    S.box('flood', 13.4, 15.4, 0, 7.4, 0.2, 0.7, K, 'fklrt');
    S.box('flood', 13.55, 15.25, 1.6, 5.6, 0.7, 0.72, COL.white, 'f');
    for (const [y, f] of [[4.4, '#1c7a3c'], [3.2, '#c8371f'], [2.0, '#1f4f9a']]) S.box('lamp', 13.8, 15, y, y + 0.7, 0.72, 0.75, C(f), 'f');
  },
};
/** A drive-in: a low glass hall under a red mansard, a tall pole with its board on. */
SHOPS.drivein = {
  w: 24, d: 16, h: 8, set: 9,
  build(st, { board = 'burger', col = '#a81f1a' } = {}) {
    const { S, A } = st, w = st.w0, K = C(col), it = A['b_' + board];
    lobby(w, 0.4, st.w - 0.4, 0.3, 4.2, { rooms: ['in_cafe'], every: 4.4, deep: 1.2, post: 0.4, postCol: C('#e8ddc4') });
    w.wall('wall', st.w, w.W, 0, 4.2, 0, C('#e8ddc4'), 0.8, 1);
    w.slope('flood', 0, w.W, 0.9, 4.2, -1.4, 6.9, K, 0.92, 1);
    w.ledge('flood', 0, w.W, 4.2, 0, 0.9, COL.white, 0.8, false);
    w.cap('flood', 6.9, COL.roof, -1.4);
    S.cell(it, -4.4, 4.4, 4.7, 4.7 + 2.0, 0.6, { key: 'gg' });
    S.box('plain', -4.45, 4.45, 4.65, 6.75, -0.6, 0.58, COL.dark, 'lrtb');
    S.box('plain', 9.3, 9.7, 0, 9.4, 3.4, 3.8, COL.steel, 'fklr');
    sign(st, 'b_' + board, 6.6, 12.4, 9.4, 9.4 + 1.32, 3.85, { t: 0.5, two: true });
  },
};
/** A showroom: one tall room of plate glass under a band in the maker's colour. */
SHOPS.showroom = {
  w: 32, d: 20, h: 10, set: 7,
  build(st, { board = 'bike', col = '#d7dadb' } = {}) {
    const { S, A } = st, w = st.w0, K = C(col), it = A['b_' + board];
    w.square = 2;
    w.wall('curtain', 0, st.w, 0.3, 6.6, -0.3, TINT.silver, 0.9, 1, { tile: PANE(2.1, 6.4) });
    fins(w, 0, st.w, 0, 6.6, { every: 4, wide: 0.24, out: 0.5, col: K, o: -0.3 });
    w.band('panel', 0, st.w, 6.6, 9.6, -0.3, 0.7, K, 'ftbe', 1, 4.8);
    // its sides: glass on round the corner, then plaster with the workshop's windows high up in it, its door, pipes, the maker's name; plain behind
    const D = st.d, g = Math.min(5.4, D * 0.36);
    for (const e of [1, -1]) {
      const T = S.sub((e * st.w) / 2, 0, 0, (e * Math.PI) / 2), X = (t, l) => (e > 0 ? [t, t + l] : [-t - l, -t]), U = (t) => (e > 0 ? st.w + t : w.W - t), run = (t, l) => (e > 0 ? [U(t), U(t + l)] : [U(t + l), U(t)]);
      w.wall('curtain', ...run(0, g), 0.3, 6.6, -0.12, TINT.silver, 0.9, 1, { tile: PANE(2.1, 6.4) });
      w.wall('stone', ...run(0, g), 0, 0.3, 0, COL.off);
      w.ledge('stone', ...run(0, g), 0.3, -0.12, 0, COL.off);
      w.end('panel', U(g), -e, 0.3, 6.6, -0.12, 0, K, 0.7);
      w.wall('panel', ...run(0, D), 6.6, 9.6, 0, K, 0.94, 1, { tile: [4.8, 4.8] });
      w.wall('wall', ...run(g, D - g), 0, 6.6, 0, C('#dcd8cc'), 0.8, 0.98);
      const n = Math.max(1, Math.floor((D - g - 1.2) / 3.5));
      for (let k = 0; k < n; k++) {
        const [a, b] = X(g + 0.7 + k * ((D - g - 1) / n), 2.7);
        T.cell(A[k % 2 ? 'w_band' : 'w_band2'], a, b, 4.5, 5.75, 0.03, { key: 'gg' });
        T.box('flood', a - 0.12, b + 0.12, 5.82, 5.92, 0, 0.42, COL.off, 'flrtb');
        T.box('flood', a - 0.05, b + 0.05, 4.42, 4.5, 0, 0.1, COL.off, 'flrtb');
        if (!st.lod) acBox(st, (a + b) / 2, 3.35, 0, T);
      }
      const [p, q] = X(D - 2.2, 1.1);
      T.cell(A.door_grey, p, q, 0.05, 2.25, 0.03, { key: 'gg' });
      T.box('flood', p - 0.2, q + 0.2, 2.4, 2.5, 0, 0.8, COL.off, 'flrtb');
      const x = X(g + 0.2, 0)[0];
      T.box('plain', x - 0.06, x + 0.06, 0, 6.6, 0, 0.14, COL.grey, 'flr');
      const [l, r] = X(0.9, Math.min(7, D - 2));
      T.cell(it, l, r, 7.1, 7.1 + ((r - l) * it.h) / it.w, 0.04, { key: 'gg' });
    }
    w.wall('wall', st.w + D, st.w * 2 + D, 0, 9.6, 0, C('#dcd8cc'), 0.8, 0.98);
    w.wall('stone', 0, st.w, 0, 0.3, 0, COL.off);
    w.ledge('stone', 0, st.w, 0.3, -0.3, 0, COL.off);
    S.cell(it, -5.4, 5.4, 6.85, 6.85 + 2.46, 0.74, { key: 'gg' });
    roof(w, 9.6, { h: 0.5, col: K, plant: 0, tanks: 1 });
  },
};
/** A school: long ochre floors behind open corridors, a yard, its wall. */
SHOPS.school = {
  w: 40, d: 13, h: 11, set: 14,
  build(st) {
    const { S, rnd } = st, w = st.w0, K = C('#dfa85a'), T = C('#a4442a'), pick = pickOf(rnd);
    w.square = 2;
    for (const [u, d] of [[0, 1], [st.w, -1]]) w.end('wall', u, d, 0.3, 10.5, -2.2, 0, K, 0.6, 0.9); // (the corridors' ends)
    w.wall('wall', st.w, w.W, 0, 10.6, 0, K, 0.8, 1);
    for (let k = 0; k < 3; k++) {
      const y = 0.3 + k * 3.4;
      w.cells(() => st.A[pick(['in_bank', 'w_band', 'w_band2'])], 3.4, y + 0.7, y + 2.6, -2.2, { key: 'gg', u0: 0, u1: st.w });
      w.wall('wall', 0, st.w, y, y + 0.7, -2.2, K, 0.8, 0.9);
      w.wall('wall', 0, st.w, y + 2.6, y + 3.4, -2.2, K, 0.8, 0.9);
      w.ledge('flood', 0, st.w, y, -2.2, 0, COL.off, 0.9);
      w.ledge('flood', 0, st.w, y + 3.1, -2.2, 0, COL.off, 0.7, false);
      w.wall('wall', 0, st.w, y + 3.1, y + 3.4, 0, K, 1, 1);
      if (k) w.band('flood', 0, st.w, y, y + 1.05, -0.14, 0, k % 2 ? T : K, 'ft');
    }
    w.posts('wall', 3.6, 0.4, 0, 10.5, -0.4, 0.02, K);
    roof(w, 10.5, { h: 0.9, col: T, plant: 0, tanks: 2 });
    S.cell(st.A.p_school, -2.2, 2.2, 4.1, 10.6, 0.12, { key: 'gg' });
  },
};

// ------------------------------------------------------------------ hotels

/**
 * One of Mahipalpur's hotels: narrow, five floors, its front dressed in mirror glass and sheet,
 * the name across the top and down the side, a reception and a shop at the street, ACs up the flank.
 */
SHOPS.inn = {
  w: 13, d: 17, h: 19, set: 3,
  build(st, { n = 5, sign: key = '', up = '' } = {}) {
    const { S, A, rnd, lite } = st, pick = pickOf(rnd), w = st.w0, W = st.w, G = 4.2, S0 = 3.1, H = G + n * S0;
    w.square = 2;
    const HOTELS = ['h_udaan', 'h_runway', 'h_chandra', 'h_safar', 'h_neel', 'h_shiv', 'h_mor'], board = key || anew(st, pick(HOTELS), HOTELS), K = C(pick(['#e6dcc8', '#d2c6b2', '#eee9de', '#c9b29a', '#dfe2e2', '#b98a62'])), T = C(pick(['#8a2f26', '#2f4f6a', '#5a5f63', '#a97a3a', '#6b3a28'])), WIN = ['w_hotel', 'w_hotel2', 'w_hotel3', 'w_hotel2'], style = Math.floor(rnd() * 3);
    punched(w, W, w.W, G, n, S0, { every: 3.6, ww: 1.1, h: 1.25, sill: 1, col: C('#d6cdbc'), item: () => pick(['w_alu', 'w_alu2', 'w_warm']) });
    w.wall('wall', W, w.W, 0, G, 0, C('#cfc6b4'), 0.75, 0.95);
    if (style === 0) {
      // a strip of mirror up the middle, rooms' windows each side
      const a = W * 0.33, b = W * 0.67;
      punched(w, 0, a, G, n, S0, { every: 3, ww: 1.5, h: 1.7, sill: 0.8, col: K, item: () => pick(WIN) });
      punched(w, b, W, G, n, S0, { every: 3, ww: 1.5, h: 1.7, sill: 0.8, col: K, item: () => pick(WIN) });
      w.wall('curtain', a, b, G, H + 0.9, 0.3, TINT[pick(['blue', 'green', 'deep'])], 0.9, 1, { tile: PANE(1.2, S0) });
      for (const u of [a, b]) w.post('panel', u, 0.5, G, H + 1.6, 0, 0.55, T, 'flrt');
    } else if (style === 1) {
      // a sheet of coloured panel, a band of windows to a floor
      w.wall('panel', 0, W, G, H, 0, K, 0.94, 1, { tile: [4.8, 4.8] });
      for (let k = 0; k < n; k++) {
        w.cells(() => A[pick(WIN)], 1.7, G + k * S0 + 0.8, G + k * S0 + 2.5, 0.03, { key: 'gg', u0: 0.8, u1: W - 0.8 });
        w.band('flood', 0.5, W - 0.5, G + k * S0 + 2.55, G + k * S0 + 2.8, 0, 0.45, T, 'ftbe');
      }
    } else {
      // balconies, a door to each
      punched(w, 0, W, G, n, S0, { every: W / 4, ww: 2.0, h: 2.3, sill: 0.02, deep: 0.14, col: K, item: () => pick(['d_bal', 'd_bal2', 'd_bal3']) });
      for (let k = 0; k < n; k++) {
        const y = G + k * S0;
        w.band('flood', 0.3, W - 0.3, y - 0.14, y + 0.02, 0, 1.2, K, 'ftbe');
        const m = Math.max(1, Math.round((W - 0.6) / 2.4));
        for (let q = 0; q < m; q++) w.wall('ggCut', 0.3 + ((W - 0.6) * q) / m, 0.3 + ((W - 0.6) * (q + 1)) / m, y, y + 1, 1.14, WHITE, 1, 1, { uv: A.rail.uv });
      }
      w.post('panel', W * 0.5, 0.9, G, H + 1.4, 0, 1.3, T, 'flrt');
    }
    // the street: reception, a shop, the name over both
    w.wall('gg', 0.3, W * 0.56, 0.3, 3.1, -0.9, WHITE, 1, 1, { uv: A[pick(['in_lobby2', 'in_lobby'])].uv });
    w.wall('gg', W * 0.58, W - 0.3, 0.3, 3.1, -0.9, WHITE, 1, 1, { uv: A[pick(['in_bank', 'in_cafe', 'in_dhaba', 'in_grocer'])].uv });
    w.ledge('flood', 0, W, 3.1, -0.9, 0, COL.white, 0.9, false);
    w.ledge('stone', 0, W, 0.3, -0.9, 0.4, COL.off, 0.94, true, 4.8);
    w.band('stone', -0.08, W + 0.08, 0, 0.3, 0, 0.4, COL.off, 'fe', 0.9);
    w.post('stone', W * 0.57, 0.3, 0, G, -0.9, 0.05, T, 'flr');
    for (const [p, q, e] of [[0, 0.3, -1], [W - 0.3, W, 1]]) pier(w, 'stone', p, q, 0, G, -0.9, 0.05, T, e);
    w.wall('panel', 0, W, 3.1, G, 0.02, T, 0.95, 1, { tile: [4.8, 4.8] });
    const bw = Math.min(W * 0.62, 7);
    shopBoard(st, board, -W / 2 + 0.42, -W / 2 + 0.42 + bw, 3.0, bw * 0.19, 0.05, 0.06);
    shopBoard(st, anew(st, pick(['travel', 'taxi', 'rest', 'chem']), ['travel', 'taxi', 'rest', 'chem', 'mobile', 'chai'], 2), -W / 2 + bw + 0.66, W / 2 - 0.14, 3.02, Math.min(1.05, (W - bw - 0.8) * 0.228), 0.05, 0.06);
    // the name on the roof, down the side
    const it = A['b_' + board], rw = Math.min(W - 0.6, 11), rh = (rw * it.h) / it.w;
    sign(st, 'b_' + board, -rw / 2, rw / 2, H + 1.5, H + 1.5 + rh, 0.3);
    for (const u of [-rw / 2 + 0.6, 0, rw / 2 - 0.6]) S.box('plain', u - 0.05, u + 0.05, H, H + 1.5 + rh, -0.1, 0.02, COL.steel, 'fklr');
    blade(st, up || pick(['u_hotel1', 'u_hotel2', 'u_hotel3', 'u_hotel4', 'u_hotel5', 'u_rooms']), (rnd() < 0.5 ? -1 : 1) * (W / 2 - 0.3), G + 1.4, Math.min(8.6, n * S0 - 2.4), style === 2 ? 1.2 : 0.55, 0);
    if (!st.lod) for (const side of [-1, 1]) for (let k = 0; k < n; k++) if (rnd() < 0.6) {
      const T2 = S.sub(side * (W / 2), 0, -2.4 - rnd() * 9, (side * Math.PI) / 2);
      if (lite) continue;
      T2.B = st.B;
      acBox(st, 0, G + k * S0 + 0.25, 0, T2);
    }
    roof(w, H, { h: 1.1, col: K, plant: 0, tanks: [1, 3] });
    if (!st.lod) S.box('wall', -1.6, 1.8, H, H + 2.7, -st.d + 2, -st.d + 5.8, K, 'fklrt');
  },
};
/** Aerocity's: long sandstone fronts, tall strips of green glass, a deep porch, palms before it. */
SHOPS.aero = {
  w: 62, d: 26, h: 34, set: 12,
  build(st, { label = 'l_mayura', col = '#d2b48c', tint = 'sea', n = 8, curve = 1 } = {}) {
    const { S } = st, K = C(col), S0 = 3.6, G = 6.2, H = G + n * S0;
    const ring = curve ? [...Array.from({ length: 13 }, (_, k) => [-st.w / 2 + (st.w * k) / 12, -5 + 5 * (1 - ((k - 6) / 6) ** 2)]), [st.w / 2, -st.d], [-st.w / 2, -st.d]] : st.local, w = vol(st, ring), L = curve ? w.runs[0][1] : st.w, m = Math.round(L / 5.2);
    w.wall('stone', L, w.W, 0, H, 0, K, 0.8, 1, { tile: [4.8, 4.8] });
    for (let k = 0; k < m; k++) {
      const a = (L * k) / m, b = (L * (k + 1)) / m, g = 1.05;
      w.wall('stone', a, a + g, G, H, 0, K, 0.92, 1, { tile: [4.8, 4.8] });
      w.wall('stone', b - g, b, G, H, 0, K, 0.92, 1, { tile: [4.8, 4.8] });
      w.wall('curtain', a + g, b - g, G, H - 1.4, -0.5, TINT[tint], 0.9, 1, { tile: PANE(1.05, S0) });
      w.wall('stone', a + g, b - g, H - 1.4, H, 0, K, 0.96, 1, { tile: [4.8, 4.8] });
      w.ledge('stone', a + g, b - g, H - 1.4, -0.5, 0, K, 0.66, false);
      if (st.lod < 2) {
        w.end('stone', a + g, 1, G, H - 1.4, -0.5, 0, K, 0.6, 0.9);
        w.end('stone', b - g, -1, G, H - 1.4, -0.5, 0, K, 0.6, 0.9);
        for (let j = 1; j < n; j++) w.band('flood', a + g, b - g, G + j * S0 - 0.3, G + j * S0 + 0.3, -0.5, -0.36, K, st.lod ? 'f' : 'ftb');
      }
    }
    w.band('stone', 0, L, H - 0.2, H + 1.3, -0.3, 0.7, K, 'ftb', 1, 4.8);
    w.band('stone', 0, L, G - 0.7, G + 0.3, 0, 0.6, K, 'ftb', 1, 4.8);
    lobby(w, 0.6, L - 0.6, 0.4, G - 0.7, { rooms: ['in_lobby2', 'in_lobby'], every: 6.6, deep: 2.6, postCol: K, post: 1 });
    roof(w, H + 0.4, { h: 0.7, col: K });
    nameOn(w, label, L / 2, H - 1.3 + 0.1, 0.08, 1.1);
    S.box('stone', -9, 9, 5, 6.1, 0, 9.5, K, 'flrtb', 1, [0, 0, 3.6, 0, 3.6, 0.25, 0, 0.25]);
    for (const u of [-8, 8]) S.box('stone', u - 0.7, u + 0.7, 0, 5, 7.6, 9, K, 'fklr', 1, [0, 0, 0.3, 0, 0.3, 1, 0, 1]);
  },
};
/** Aerocity's office court: brown fins the height of it under a great pitched roof of steel that flies out past the walls. */
SHOPS.world = {
  w: 58, d: 34, h: 30, set: 12,
  build(st) {
    const { S, lite } = st, w = st.w0, G = 5.4, H = 22, K = C('#6f4a36');
    glass(w, 0, w.W, G, H, { tint: TINT.dark, S: 4.1 });
    fins(w, 0, w.W, G - 0.2, H + 0.5, { every: 1.2, wide: 0.34, out: 0.7, col: K, key: 'panel' });
    floors(w, 0, w.W, G, 4, 4.1, { h: 0.5, out: 0.3, col: C('#4a342a') });
    lobby(w, 0.6, 57.4, 0.4, G - 0.2, { rooms: ['in_lobby2', 'in_cafe', 'in_lobby'], every: 6.4, postCol: K });
    w.wall('stone', 58, w.W, 0, G, 0, K, 0.8, 1, { tile: [4.8, 4.8] });
    w.cap('flood', H, COL.roof);
    // the roof: two slopes up to a point off the middle, their frame under them, open at the eaves
    const Y = H + 1.4, top = H + 11, U = 34, O0 = -40, O1 = 7, px = 6;
    const q = (a, b, c, d, n) => {
      S.quad('panel', a, b, c, d, n, C('#c9ced0'), 1, [0, 0, 8, 0, 8, 7, 0, 7]);
      S.quad('panel', [a[0], a[1] - 0.5, a[2]], [b[0], b[1] - 0.5, b[2]], [c[0], c[1] - 0.5, c[2]], [d[0], d[1] - 0.5, d[2]], n.map((v) => -v), C('#8f979b'), 0.8, [0, 0, 8, 0, 8, 7, 0, 7]);
    };
    q([-U, Y, O1], [px, top, O1], [px, top - 3, O0], [-U, Y, O0], [-0.25, 1, 0]);
    q([px, top, O1], [U, Y, O1], [U, Y, O0], [px, top - 3, O0], [0.35, 1, 0]);
    prism(st, 'flood', [[-U, Y - 0.5], [px, top - 0.5], [U, Y - 0.5], [U, Y + 0.02], [px, top + 0.02], [-U, Y + 0.02]], O1 - 0.02, O1 + 0.2, COL.white);
    if (!lite) for (let k = 0; k < 9; k++) {
      const u = -U + 4 + k * 7.4, y = u < px ? Y + ((top - Y) * (u + U)) / (px + U) : Y + ((top - Y) * (U - u)) / (U - px);
      S.tube('plain', [[u, Math.max(H, y - 6), 0.6], [u, y - 0.6, O1 - 1]], 0.11, COL.steel, 5);
      S.tube('plain', [[u, H + 0.4, 0.3], [u, y - 0.6, 0.3]], 0.12, COL.steel, 5);
    }
    name(st, 'l_vayu', -16, G + 0.1 - 1.5, 0.9, 1.2);
  },
};
export { MARKET, VILLAGE, CITY };
void grid;
