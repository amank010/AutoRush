import * as THREE from 'three';
import { CROSS } from '../track/roadMesh.js';
import { STOOL_Y } from '../people/clips.js';
import { RAMP_SOFT, WORLD_FX, paintWorld } from './materials.js';
import { mulberry32 } from './textures.js';
import { LightPools } from './lightPools.js';
import { Stand } from './bangkokShapes.js';
import { stallSheet } from './bangkokStallSheet.js';
import { LAMP_EVERY } from './bangkokNeon.js';

/**
 * Yaowarat's food street: the carts and stalls along both kerbs, their cooks and customers, the
 * folding tables and plastic stools between them, umbrellas, bulbs and steam. Sixteen kinds of
 * stall, each built the way it stands in photographs of the street (Wikimedia Commons, looked at
 * only): a cart about 1.7 m long and 0.7 deep, its cooking and its goods on top, a board, an
 * awning or an umbrella over it. All of it stands on the footpath, back from the kerb, and an auto
 * that gets among it knocks it over (world/solids.js). December 2026.
 */

const C = (h) => new THREE.Color(h);
const WHITE = new THREE.Color(1, 1, 1);
const STEEL = C('#bcc3c6'), DULL = C('#7c8488'), BLACK = C('#1b1a1a'), WOOD = C('#8a6238'), PALE = C('#c9a878'), RED = C('#c2211d'), CREAM = C('#efe8d8');
const WARM = C('#ffd9a0'), COLD = C('#eef4ff');
const PLASTIC = ['#c9241f', '#1f62b0', '#1f8a50', '#e0701c', '#e8e4da', '#d8398a'].map(C);
const TOP = [C('#c4251f'), C('#c4251f'), STEEL, C('#2a62a8')];

export function stallMaterials(ctx) {
  const { world, mats, lite } = ctx;
  const A = (ctx.stall = stallSheet(lite));
  mats.stall = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, map: A.map, emissiveMap: A.emissive, emissive: 0xffffff, alphaTest: 0.5, side: THREE.DoubleSide }), { paint: 0.12, grime: 0.22 });
  mats.stall.userData.glowK = 0.78;
  // (whatever stands under a stall's bulbs: lit from above in its own colour once it is dark)
  const G = (mats.goods = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, emissive: 0xffffff }), { paint: 0.2, grime: 0.2 }));
  const base = G.onBeforeCompile, key = G.customProgramCacheKey.bind(G);
  G.onBeforeCompile = (shader, r) => {
    base(shader, r);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance *= diffuseColor.rgb * vec3(1.14, 0.94, 0.7) * mix(0.3, 1.0, smoothstep(-0.7, 0.7, normalize(vWNorm).y));`);
  };
  G.customProgramCacheKey = () => key() + 'Goods';
  G.userData.glowK = 0.27;
  (world.windowMats ||= []).push(mats.stall, G);
  ctx.shadowKeys = [...(ctx.shadowKeys || []), 'stall', 'goods'];
}

// ------------------------------------------------------------------ what a stall is made of

/** One stall's parts, in its own frame S: x along the road, y up from the footpath, z out to the road. */
export class Kit {
  constructor(ctx, S, r) {
    this.S = S;
    this.r = r;
    this.L = ctx.lite;
    this.I = ctx.stall.items;
    this.steam = [];
  }
  pick(a) {
    return a[Math.floor(this.r() * a.length)];
  }
  /** A painted panel, upright at z, facing the road; back: facing the shops. */
  face(id, x0, x1, y0, y1, z, back = false, k = 1) {
    this.S.cell(this.I[id], x0, x1, y0, y1, z, { key: 'stall', back, k });
  }
  /** The same on both long sides of something z0..z1 thick. */
  both(id, x0, x1, y0, y1, z0, z1, k = 1) {
    this.face(id, x0, x1, y0, y1, z1, false, k);
    this.face(id, x0, x1, y0, y1, z0, true, k);
  }
  /** Lying or sloping, seen from above: its near edge at (z0, y0), its far one at (z1, y1). */
  flat(id, x0, x1, z0, y0, z1, y1, k = 1) {
    const [a, b, c, d] = this.I[id].uv, road = z0 > z1;
    const [l, r] = road ? [x0, x1] : [x1, x0];
    this.S.quad('stall', [l, y0, z0], [r, y0, z0], [r, y1, z1], [l, y1, z1], [0, Math.abs(z0 - z1), road ? y1 - y0 : y0 - y1], WHITE, k, [a, b, c, b, c, d, a, d]);
  }
  bar(x0, x1, y0, y1, z0, z1, col = STEEL, faces = 'fklr') {
    this.S.box('metal', x0, x1, y0, y1, z0, z1, col, faces);
  }
  /** The cart: painted sides, tin ends, its steel top (its height given back), wheels and a leg. */
  body(id, hw, hd, { y0 = 0.3, y1 = 0.88, ends = null, wheels = true, k = 1 } = {}) {
    const { S, L } = this;
    this.rim = [hw + 0.014, hd + 0.014, y1 + 0.03]; // (the edge of its steel top: the roof's posts stand there)
    this.both(id, -hw, hw, y0, y1, -hd, hd, k);
    if (ends) S.box('goods', -hw, hw, y0, y1, -hd, hd, ends, 'lr', 0.9);
    else for (const m of [-1, 1]) {
      const [a, b, c, d] = this.I.p_plain.uv;
      S.quad('stall', [m * hw, y0, m * hd], [m * hw, y0, -m * hd], [m * hw, y1, -m * hd], [m * hw, y1, m * hd], [m, 0, 0], ends || WHITE, 0.92, [a, b, c, b, c, d, a, d]);
    }
    S.box('goods', -hw, hw, y0, y0 + 0.02, -hd, hd, BLACK, 'b');
    S.box('metal', -hw - 0.03, hw + 0.03, y1, y1 + 0.035, -hd - 0.03, hd + 0.03, STEEL, 'fklrt');
    if (wheels) {
      const x = -hw * 0.5, q = 0.31;
      for (const z of [hd + 0.035, -hd - 0.035]) this.face('wheel', x - q, x + q, 0, q * 2, z);
      if (!L) S.box('goods', x - 0.02, x + 0.02, q - 0.02, q + 0.02, -hd - 0.05, hd + 0.05, DULL, 'fklrtb');
      for (const z of [hd - 0.06, -hd + 0.06]) this.bar(hw - 0.12, hw - 0.08, 0, y0, z - 0.02, z + 0.02, DULL);
      // the handle it is pushed home by
      if (!L) {
        for (const z of [hd - 0.05, -hd + 0.05]) this.bar(hw, hw + 0.24, y1 - 0.1, y1 - 0.075, z - 0.012, z + 0.012, STEEL, 'fkt');
        this.bar(hw + 0.23, hw + 0.255, y1 - 0.1, y1 - 0.075, -hd + 0.04, hd - 0.04, STEEL, 'rlt');
      }
    } else for (const x of [-hw + 0.06, hw - 0.06]) for (const z of [hd - 0.06, -hd + 0.06]) this.bar(x - 0.022, x + 0.022, 0, y0, z - 0.022, z + 0.022, DULL);
    return y1 + 0.035;
  }
  /** Its board, lit from inside, both sides: w wide, hung from y down, on two straps from the awning over it. */
  board(id, w, y, z, x = 0) {
    const h = w * (0.42 / 1.7), { S } = this;
    // (tied to the front of the roof's two posts, not on them)
    if (this.cloth && this.rim && Math.abs(z - this.rim[1]) < 0.054 && w / 2 + 0.03 > this.rim[0] - 0.014) z = this.rim[1] + 0.054;
    this.both(id, x - w / 2, x + w / 2, y - h, y, z - 0.035, z + 0.035);
    S.box('metal', x - w / 2 - 0.015, x + w / 2 + 0.015, y - h - 0.015, y + 0.015, z - 0.03, z + 0.03, DULL, 'lrtb');
    if (this.cloth) for (const m of [-0.36, 0.36]) this.bar(x + m * w - 0.011, x + m * w + 0.011, y + 0.01, this.cloth(z) + 0.004, z - 0.006, z + 0.006, DULL);
    return h;
  }
  /** An awning on four thin posts: cloth a little slack between its bars, lettered edges all round. */
  awning(cloth, edge, x0, x1, z0, z1, yf, yb, foot = 0.9) {
    const { S, L } = this, zm = (z0 + z1) / 2, ym = (yf + yb) / 2 - 0.04;
    const [a, b, c, d] = this.I[cloth].uv, m = (b + d) / 2;
    S.quad('stall', [x0, yf, z1], [x1, yf, z1], [x1, ym, zm], [x0, ym, zm], [0, z1 - zm, ym - yf], WHITE, 1, [a, b, c, b, c, m, a, m]);
    S.quad('stall', [x0, ym, zm], [x1, ym, zm], [x1, yb, z0], [x0, yb, z0], [0, zm - z0, yb - ym], WHITE, 1, [a, m, c, m, c, d, a, d]);
    this.face(edge, x0, x1, yf - 0.19, yf, z1 + 0.004);
    this.face(edge, x0, x1, yb - 0.19, yb, z0 - 0.004, true);
    const e = this.I[edge].uv, q = e[0] + ((e[2] - e[0]) * (z1 - z0)) / (x1 - x0);
    for (const x of [x0, x1]) S.quad('stall', [x, yf - 0.19, z1], [x, yb - 0.19, z0], [x, yb, z0], [x, yf, z1], [x === x0 ? -1 : 1, 0, 0], WHITE, 0.94, [e[0], e[1], q, e[1], q, e[3], e[0], e[3]]);
    // how high the cloth is over z; its frame just under it: a rail down each side, one along each edge
    const Y = (this.cloth = (z) => (z > zm ? yf + ((ym - yf) * (z1 - z)) / (z1 - zm) : ym + ((yb - ym) * (zm - z)) / (zm - z0)));
    const t = 0.014, [rx, rz, ry] = foot > 0 && this.rim ? this.rim : [x1 - 0.05, 0, 0], X = [-rx, rx], Z = rz ? [rz, -rz] : [z1 - 0.1, z0 + 0.1];
    for (const x of X) for (const z of Z) this.bar(x - t, x + t, ry, Y(z) - 0.004, z - t, z + t, STEEL);
    if (!L) {
      for (const x of X) S.tube('metal', [[x, Y(z1 - 0.05) - 0.014, z1 - 0.05], [x, ym - 0.014, zm], [x, Y(z0 + 0.05) - 0.014, z0 + 0.05]], 0.011, STEEL, 4);
      for (const z of [z1 - 0.1, z0 + 0.1]) this.bar(x0 + 0.03, x1 - 0.03, Y(z) - 0.036, Y(z) - 0.012, z - 0.012, z + 0.012, STEEL, 'fkb');
    }
  }
  /** A cart's own gabled roof (the bird's-nest cart): two red slopes, tin gables, a lettered edge hung all round. */
  gable(cloth, edge, x0, x1, z0, z1, y, h) {
    const { S } = this, zm = (z0 + z1) / 2, [a, b, c, d] = this.I[cloth].uv, uv = [a, b, c, b, c, d, a, d];
    S.quad('stall', [x0, y, z1], [x1, y, z1], [x1, y + h, zm], [x0, y + h, zm], [0, z1 - zm, h], WHITE, 1, uv);
    S.quad('stall', [x1, y, z0], [x0, y, z0], [x0, y + h, zm], [x1, y + h, zm], [0, zm - z0, -h], WHITE, 1, uv);
    for (const x of [x0 + 0.03, x1 - 0.03]) S.quad('goods', [x, y, z1], [x, y, z0], [x, y + h, zm], [x, y + h, zm], [x < (x0 + x1) / 2 ? -1 : 1, 0, 0], CREAM, 0.9);
    this.face(edge, x0, x1, y - 0.2, y, z1 + 0.004);
    this.face(edge, x0, x1, y - 0.2, y, z0 - 0.004, true);
    const e = this.I[edge].uv, q = e[0] + ((e[2] - e[0]) * (z1 - z0)) / (x1 - x0);
    for (const x of [x0, x1]) S.quad('stall', [x, y - 0.2, z1], [x, y - 0.2, z0], [x, y, z0], [x, y, z1], [x === x0 ? -1 : 1, 0, 0], WHITE, 0.94, [e[0], e[1], q, e[1], q, e[3], e[0], e[3]]);
    const Y = (this.cloth = (z) => y + h * (1 - Math.abs(z - zm) / (z1 - zm))), [rx, rz, ry] = this.rim;
    for (const x of [-rx, rx]) for (const z of [-rz, rz]) this.bar(x - 0.016, x + 0.016, ry, Y(z) - 0.004, z - 0.016, z + 0.016, STEEL);
  }
  /** A market umbrella: R at the rim, its rim H up, eight gores in one colour or two, on a pole in a concrete foot. */
  umbrella(x, z, R, H, ca, cb = ca, { foot = true, k = 1 } = {}) {
    const { S, L } = this, n = 8, U = [this.I[ca].uv, this.I[cb].uv];
    const ring = L ? [[0, 0.36], [1, 0]] : [[0, 0.4], [0.5, 0.27], [1, 0]];
    this.under = (px, pz) => {
      const q = Math.min(1, Math.hypot(px - x, pz - z) / R), j = !L && q > 0.5 ? 1 : 0, a = ring[j], b = ring[j + 1];
      return H + a[1] + ((b[1] - a[1]) * (q - a[0])) / (b[0] - a[0]);
    };
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2 + 0.2, a1 = ((i + 1) / n) * Math.PI * 2 + 0.2, [a, b, c, d] = U[i % 2];
      const P = (q, w) => [x + Math.sin(w) * R * q[0], H + q[1], z + Math.cos(w) * R * q[0]];
      const am = (a0 + a1) / 2;
      for (let j = 0; j + 1 < ring.length; j++) {
        const lo = ring[j + 1], hi = ring[j], v0 = b + (d - b) * hi[0], v1 = b + (d - b) * lo[0];
        const w = (c - a) / 2, mid = (a + c) / 2;
        S.quad('stall', P(lo, a0), P(lo, a1), P(hi, a1), P(hi, a0), [Math.sin(am) * 0.35, 1, Math.cos(am) * 0.35], WHITE, k * (i % 2 ? 0.95 : 1), [mid - w * lo[0], v1, mid + w * lo[0], v1, mid + w * hi[0], v0, mid - w * hi[0], v0]);
      }
      if (!L) {
        // the flap round the rim
        const p = P(ring[2], a0), q = P(ring[2], a1);
        S.quad('stall', [p[0], p[1] - 0.09, p[2]], [q[0], q[1] - 0.09, q[2]], q, p, [Math.sin(am), 0, Math.cos(am)], WHITE, k, [a, b, c, b, c, b + (d - b) * 0.2, a, b + (d - b) * 0.2]);
      }
    }
    this.bar(x - 0.018, x + 0.018, foot ? 0.1 : 0.9, H + 0.4, z - 0.018, z + 0.018, STEEL);
    if (foot) S.turned('goods', x, z, [[0.2, 0], [0.2, 0.15], [0.17, 0.19], [0.03, 0.19]], L ? 6 : 10, C('#a5a199'));
  }
  /** A bare bulb on its cord, down to y from the cloth over it (or from y0). */
  bulb(x, y, z, y0 = this.under ? this.under(x, z) : this.cloth(z)) {
    this.S.box('goods', x - 0.005, x + 0.005, y + 0.035, y0, z - 0.005, z + 0.005, BLACK, this.L ? 'fl' : 'fklr');
    if (this.L) return void this.S.box('lamp', x - 0.04, x + 0.04, y - 0.04, y + 0.04, z - 0.04, z + 0.04, WARM, 'fklrb');
    this.S.turned('goods', x, z, [[0.02, y + 0.035], [0.022, y + 0.075], [0, y + 0.08]], 6, BLACK);
    this.S.blob('lamp', [x, y, z], [0.042, 0.05, 0.042], WARM, { n: 7, m: 5 });
  }
  /** A white tube light along x; up: hung on two cords from that height. */
  led(x0, x1, y, z, col = COLD, up = 0) {
    this.S.box('lamp', x0, x1, y, y + 0.03, z - 0.015, z + 0.015, col, 'fkb');
    if (up) for (const x of [x0 + 0.1, x1 - 0.1]) this.S.box('goods', x - 0.004, x + 0.004, y + 0.03, up, z - 0.004, z + 0.004, BLACK, 'fklr');
    if (!this.L) this.S.box('goods', x0 - 0.02, x1 + 0.02, y + 0.03, y + 0.05, z - 0.025, z + 0.025, CREAM, 'fkt');
  }
  /** A pot, w across at the rim, h high, standing at y. what: the colour of what is in it (null: its lid). */
  pot(x, y, z, r, h, what = null, col = STEEL, hot = true) {
    const { S, L } = this, n = L ? 8 : 14;
    S.turned(L ? 'goods' : 'metal', x, z, [[r * 0.94, y], [r, y + h * 0.1], [r, y + h], [r * 1.07, y + h + 0.012], [r * 0.95, y + h + 0.004]], n, col);
    if (what) S.turned('goods', x, z, [[r * 0.96, y + h * 0.9], [0, y + h * 0.9]], n, what);
    else S.turned(L ? 'goods' : 'metal', x, z, [[r * 1.03, y + h + 0.004], [r * 0.7, y + h + r * 0.24], [r * 0.12, y + h + r * 0.32], [r * 0.12, y + h + r * 0.42], [0, y + h + r * 0.44]], n, col);
    if (!L) for (const m of [-1, 1]) S.box('metal', x + m * (r + 0.02) - 0.02, x + m * (r + 0.02) + 0.02, y + h * 0.62, y + h * 0.7, z - 0.04, z + 0.04, col, 'fkltrb');
    if (hot) this.steam.push([x, y + h + 0.04, z, r]);
  }
  /** A stack of bowls. */
  bowls(x, y, z, n, col = WHITE, r = 0.075) {
    for (let k = 0; k < (this.L ? 1 : n); k++) {
      const q = y + k * 0.028, h = this.L ? n * 0.028 + 0.03 : 0.055;
      this.S.turned('goods', x, z, [[r * 0.5, q], [r, q + h], [r * 0.92, q + h]], this.L ? 6 : 9, col);
    }
  }
  /** Little jars and bottles in a row along x. */
  jars(x0, y, z, n, dx, cols) {
    for (let k = 0; k < n; k++) {
      const h = 0.1 + this.r() * 0.08, c = cols[k % cols.length], x = x0 + k * dx;
      if (this.L) this.S.box('goods', x - 0.03, x + 0.03, y, y + h, z - 0.03, z + 0.03, c, 'fklrt');
      else this.S.turned('goods', x, z, [[0.034, y], [0.034, y + h * 0.75], [0.018, y + h * 0.86], [0.02, y + h], [0, y + h]], 7, c);
    }
  }
  /** A bottle of cooking gas. */
  gas(x, z, col) {
    this.S.turned('goods', x, z, [[0.14, 0], [0.16, 0.06], [0.16, 0.42], [0.1, 0.52], [0.09, 0.52], [0.09, 0.6], [0.075, 0.6]], this.L ? 7 : 12, col);
  }
  crate(x0, x1, y0, y1, z0, z1, col) {
    this.S.box('goods', x0, x1, y0, y1, z0, z1, col, 'fklrt');
    if (!this.L) for (const y of [0.3, 0.62]) this.S.box('goods', x0 - 0.008, x1 + 0.008, y0 + (y1 - y0) * y, y0 + (y1 - y0) * (y + 0.1), z0 - 0.008, z1 + 0.008, BLACK, 'fk', 0.6);
  }
  bucket(x, z, col) {
    this.S.turned('goods', x, z, [[0.13, 0], [0.17, 0.3], [0.18, 0.31], [0.16, 0.3], [0.13, 0.1], [0, 0.1]], this.L ? 7 : 12, col);
  }
  /** A glass case: its steel frame, the glass, a solid top; what is in it is up to whoever built it. */
  glass(x0, x1, y0, y1, z0, z1, light = true) {
    const { S, L } = this, t = 0.012;
    for (const x of [x0, x1]) for (const z of [z0, z1]) this.bar(x - t, x + t, y0, y1, z - t, z + t, STEEL);
    S.box('metal', x0 - 0.02, x1 + 0.02, y1, y1 + 0.03, z0 - 0.02, z1 + 0.02, STEEL, 'fklrtb');
    if (light) this.led(x0 + 0.06, x1 - 0.06, y1 - 0.035, (z0 + z1) / 2, WARM);
    if (!L) S.box('pane', x0, x1, y0, y1, z0, z1, WHITE, 'fklr');
  }
}

// ------------------------------------------------------------------ the sixteen

const AWN = [['c_rw', 'e_red'], ['c_orange', 'e_white'], ['c_red', 'e_red'], ['c_bw', 'e_blue'], ['c_gw', 'e_green'], ['c_green', 'e_green'], ['c_blue', 'e_blue'], ['c_yellow', 'e_white'], ['c_cream', 'e_white']];
const awn = (K, list) => AWN[list ? list[Math.floor(K.r() * list.length)] : Math.floor(K.r() * AWN.length)];

/**
 * Each kind: hw, hd half its length and depth on the ground, h how high it is solid, build(K) puts
 * it up; menu: the board that stands beside it.
 */
const STALLS = {
  // ducks and red pork on their hooks in a lit case, the block they are chopped on
  duck: {
    hw: 0.88, hd: 0.36, menu: 'm_a', cols: ['#e2701a', '#c2211d'],
    build(K) {
      const { S } = K, y = K.body(K.pick(['p_red', 'p_steel', 'p_yellow']), 0.85, 0.34);
      K.glass(-0.82, 0.22, y, y + 0.7, -0.24, 0.24);
      for (const z of K.L ? [0] : [0.1, -0.1]) K.face('d_ducks', -0.79, 0.19, y + 0.155, y + 0.695, z); // (hooked on the case's own top)
      K.flat('f_counter', -0.8, 0.2, 0.22, y + 0.012, -0.22, y + 0.012, 0.8);
      S.turned('goods', 0.52, 0.02, [[0.17, y], [0.17, y + 0.09], [0, y + 0.09]], K.L ? 8 : 14, PALE);
      S.box('goods', 0.44, 0.62, y + 0.09, y + 0.15, -0.06, 0.08, C('#9a3a1a'), 'fklrt');
      if (!K.L) S.box('metal', 0.58, 0.76, y + 0.1, y + 0.17, 0.05, 0.056, STEEL, 'fkt');
      K.jars(0.36, y, -0.24, 4, 0.12, [C('#5a1a0c'), C('#c9701e'), C('#8a1c10'), C('#2a1810')]);
      const [c, e] = awn(K, [0, 1, 2, 7]);
      K.awning(c, e, -1.02, 1.02, -0.62, 0.52, 2.36, 2.52);
      K.board('s_duck', 1.66, 2.16, 0.4);
      K.bulb(0.5, 1.86, 0.1);
      K.gas(1.04, -0.12, C('#1f8a50'));
    },
  },
  // egg noodles: the big pots, tubs of noodles and greens, bowls in stacks
  noodle: {
    hw: 0.88, hd: 0.36, menu: 'm_a', cols: ['#b9c0c3', '#c2211d'],
    build(K) {
      const y = K.body(K.pick(['p_steel', 'p_red', 'p_blue']), 0.85, 0.34);
      K.pot(-0.56, y, 0.02, 0.22, 0.3, C('#a8703a'));
      if (!K.L) K.S.tube('metal', [[-0.5, y + 0.26, 0.05], [-0.4, y + 0.46, 0.1], [-0.3, y + 0.5, 0.12]], 0.008, STEEL, 4);
      K.pot(-0.14, y, -0.1, 0.16, 0.22, C('#d8c79a'));
      K.flat('f_counter', 0.04, 0.84, 0.32, y + 0.012, -0.32, y + 0.012);
      K.glass(0.04, 0.84, y, y + 0.36, 0.02, 0.32);
      K.flat('f_dim', 0.07, 0.81, 0.3, y + 0.05, 0.05, y + 0.2);
      for (let k = 0; k < 4; k++) K.bowls(0.14 + k * 0.17, y + 0.39, 0.17, 4 + (k % 3), k % 2 ? CREAM : WHITE);
      const [c, e] = awn(K, [0, 2, 3, 6]);
      K.awning(c, e, -1.02, 1.02, -0.64, 0.5, 2.38, 2.54);
      K.board(K.pick(['s_noodle', 's_kuay']), 1.66, 2.18, 0.38);
      K.led(-0.7, 0.7, K.cloth(0) - 0.053, 0);
      K.bulb(-0.5, 1.9, 0);
      K.gas(-1.06, -0.1, C('#d9701c'));
      K.bucket(1.1, 0.05, PLASTIC[1]);
    },
  },
  // the bird's-nest cart: red and gold, a gabled roof of its own, jars on two shelves
  nest: {
    hw: 0.88, hd: 0.36, menu: null, cols: ['#c2211d', '#ffd23a'],
    build(K) {
      const { S } = K, y = K.body('p_red', 0.85, 0.34, { ends: C('#b81f1b') });
      S.box('goods', -0.5, 0.82, y, y + 0.6, -0.13, 0.13, C('#8a1512'), 'lrt');
      K.both('f_nest', -0.5, 0.82, y, y + 0.58, -0.135, 0.135);
      K.pot(-0.68, y, 0, 0.13, 0.2, null, C('#d8c06a'));
      K.bowls(-0.62, y, 0.24, 5, CREAM, 0.06);
      K.bowls(-0.44, y, 0.25, 4, CREAM, 0.06);
      K.gable('c_red', 'e_red', -1.0, 1.0, -0.56, 0.56, 2.1, 0.34);
      K.board('s_nest', 1.5, 1.9, 0.46);
      K.bulb(-0.5, 1.72, 0.2);
      K.bulb(0.5, 1.72, 0.2);
      // red lanterns at its two front corners
      if (!K.L) for (const x of [-0.94, 0.94]) {
        S.blob('lamp', [x, 1.7, 0.56], [0.11, 0.1, 0.11], C('#c81e16'), { n: 9, m: 6, k: 0.8 });
        S.box('gold', x - 0.035, x + 0.035, 1.6, 1.615, 0.525, 0.595, WHITE, 'fklrb');
        S.box('goods', x - 0.004, x + 0.004, 1.78, 1.93, 0.556, 0.564, BLACK, 'fklr');
        S.box('goods', x - 0.004, x + 0.004, 1.44, 1.6, 0.556, 0.564, C('#ffb020'), 'fklr');
      }
    },
  },
  // cut fruit in bags on ice, sloping down to both sides
  fruit: {
    hw: 0.92, hd: 0.44, menu: 'm_c', cols: ['#1f7a48', '#f6b41c', '#e8412f'],
    build(K) {
      const { S } = K, y = K.body('p_green', 0.88, 0.42, { y1: 0.74 });
      K.flat('f_cut', -0.88, 0.88, 0.45, y + 0.05, 0, y + 0.36);
      K.flat('f_cut', -0.88, 0.88, -0.45, y + 0.05, 0, y + 0.36);
      for (const m of [-1, 1]) S.quad('metal', [m * 0.88, y, 0.45], [m * 0.88, y, -0.45], [m * 0.88, y + 0.36, 0], [m * 0.88, y + 0.36, 0], [m, 0, 0], STEEL, 0.9);
      S.box('metal', -0.9, 0.9, y, y + 0.06, -0.46, 0.46, STEEL, 'fk');
      const [c, e] = awn(K, [4, 5, 0]);
      K.awning(c, e, -1.06, 1.06, -0.7, 0.54, 2.34, 2.52, 0.75);
      K.board('s_fruit', 1.7, 2.14, 0.42);
      for (const x of K.L ? [0] : [-0.55, 0, 0.55]) K.bulb(x, 1.84, 0);
      // hands of bananas and bags of rose apples hung from the bar
      if (!K.L) for (let k = 0; k < 5; k++) {
        const x = -0.72 + k * 0.36, f = k % 2 ? C('#f0c22e') : C('#c93a4a');
        S.box('goods', x - 0.003, x + 0.003, 1.92, K.cloth(-0.6) - 0.02, -0.603, -0.597, BLACK, 'fk');
        for (let q = 0; q < 4; q++) S.blob('goods', [x + (q - 1.5) * 0.035, 1.88 - (q % 2) * 0.03, -0.6], k % 2 ? [0.022, 0.09, 0.03] : [0.04, 0.05, 0.04], f, { n: 6, m: 4 });
      }
      K.crate(-1.2, -0.94, 0, 0.3, -0.2, 0.2, PLASTIC[3]);
    },
  },
  // pomegranate and orange juice in bottles, step over step
  juice: {
    hw: 0.88, hd: 0.36, menu: null, cols: ['#b3142e', '#f08a12'],
    build(K) {
      const { S } = K, red = K.r() < 0.6, y = K.body('p_red', 0.85, 0.34, { y1: 0.8 });
      const B = red ? ['b_red', 'b_mix'] : ['b_mix', 'b_red'];
      for (const m of [1, -1]) for (let j = 0; j < 3; j++) {
        const z = m * (0.32 - j * 0.11), q = y + j * 0.13;
        S.box('goods', -0.84, 0.36, q - 0.02, q + 0.012, Math.min(z, z - m * 0.12), Math.max(z, z - m * 0.12), C('#dfe9ee'), 'fkt', 1);
        K.face(B[j % 2], -0.83, 0.35, q + 0.012, q + 0.23, z - m * 0.04, m < 0);
      }
      const h = red ? 'h_pom' : 'h_orange';
      K.flat(h, 0.38, 0.85, 0.34, y + 0.03, 0, y + 0.34);
      K.flat(h, 0.38, 0.85, -0.34, y + 0.03, 0, y + 0.34);
      S.quad('goods', [0.85, y, 0.34], [0.85, y, -0.34], [0.85, y + 0.33, 0], [0.85, y + 0.33, 0], [1, 0, 0], WOOD);
      // the hand press
      if (!K.L) {
        K.bar(0.6, 0.63, y + 0.3, y + 0.74, -0.02, 0.02, C('#c23a22'));
        S.tube('metal', [[0.615, y + 0.72, 0], [0.75, y + 0.86, 0], [0.86, y + 0.94, 0]], 0.012, STEEL, 5);
        S.turned('metal', 0.615, 0.06, [[0.05, y + 0.44], [0.07, y + 0.5], [0, y + 0.5]], 8, STEEL);
      }
      const [c, e] = awn(K, [2, 1, 0]);
      K.awning(c, e, -1.0, 1.0, -0.6, 0.52, 2.34, 2.5, 0.8);
      K.board(red ? 's_juice' : 's_orange', 1.66, 2.14, 0.4);
      K.led(-0.8, 0.8, 1.86, 0.02, COLD, K.cloth(0.02));
      K.crate(0.94, 1.22, 0, 0.28, -0.24, 0.16, PLASTIC[4]);
      K.crate(0.96, 1.2, 0.28, 0.54, -0.22, 0.14, PLASTIC[3]);
    },
  },
  // prawns and crabs over charcoal, the day's catch on ice beside it
  grill: {
    hw: 1.16, hd: 0.4, menu: 'm_b', cols: ['#241512', '#ff8a2a'],
    build(K) {
      const { S } = K;
      // the fire: a steel trough on legs
      S.box('metal', -1.12, 0.14, 0.62, 0.86, -0.24, 0.24, DULL, 'fklr');
      K.flat('f_prawn', -1.1, 0.12, 0.22, 0.862, -0.22, 0.862);
      for (const x of [-1.05, 0.06]) for (const z of [-0.2, 0.2]) K.bar(x - 0.02, x + 0.02, 0, 0.62, z - 0.02, z + 0.02, DULL);
      S.box('lamp', -1.06, 0.08, 0.655, 0.675, 0.236, 0.246, C('#ff7a26'), 'f', 0.75);
      K.steam.push([-0.8, 0.95, 0, 0.3, 1], [-0.2, 0.95, 0, 0.3, 1]);
      // the ice, sloped to the road and to the footpath
      K.both('p_steel', 0.22, 1.14, 0, 0.74, -0.38, 0.38);
      for (const m of [-1, 1]) S.box('metal', 0.22, 1.14, 0, 0.74, -0.38, 0.38, STEEL, m < 0 ? 'l' : 'r');
      K.flat('f_sea', 0.2, 1.16, 0.41, 0.77, 0, 1.06);
      K.flat('f_sea', 0.2, 1.16, -0.41, 0.77, 0, 1.06);
      for (const x of [0.2, 1.16]) S.quad('metal', [x, 0.74, 0.41], [x, 0.74, -0.41], [x, 1.06, 0], [x, 1.06, 0], [x < 0.5 ? -1 : 1, 0, 0], STEEL, 0.9);
      const [c, e] = awn(K, [6, 1, 5]);
      K.awning(c, e, -1.28, 1.28, -0.74, 0.54, 2.46, 2.62, 0);
      K.board('s_grill', 1.9, 2.24, 0.42);
      for (const x of K.L ? [0.65] : [-0.6, 0.35, 0.95]) K.bulb(x, 1.9, 0.02);
      K.bucket(-1.34, 0.05, PLASTIC[2]);
    },
  },
  // pork on sticks
  pork: {
    hw: 0.78, hd: 0.34, menu: null, cols: ['#8a3f18', '#f7e7c0'],
    build(K) {
      const { S } = K, y = K.body(K.pick(['p_steel', 'p_yellow']), 0.75, 0.32);
      S.box('metal', -0.72, 0.3, y, y + 0.12, -0.18, 0.18, DULL, 'fklr');
      K.flat('f_skewer', -0.7, 0.28, 0.17, y + 0.122, -0.17, y + 0.122);
      K.steam.push([-0.4, y + 0.2, 0, 0.26, 1], [0.05, y + 0.2, 0, 0.26, 1]);
      K.pot(0.54, y, 0, 0.15, 0.17, null, C('#b98a4a'));
      K.jars(0.36, y, 0.24, 3, 0.11, [C('#8a1c10'), C('#c9701e')]);
      const u = K.pick([['c_red', 'c_cream'], ['c_blue', 'c_yellow'], ['c_green', 'c_green'], ['c_orange', 'c_orange']]);
      K.umbrella(0.62, -0.42, 1.08, 2.14, ...u);
      K.board('s_pork', 1.4, 0.86, 0.37);
      K.bulb(-0.2, 1.72, 0);
    },
  },
  // chestnuts turned in hot black sand
  chest: {
    hw: 0.92, hd: 0.46, menu: null, cols: ['#c2211d', '#6a2f14'],
    build(K) {
      const { S, L } = K, n = L ? 9 : 16, x = -0.36;
      S.turned('goods', x, 0, [[0.36, 0.06], [0.36, 0.5], [0.44, 0.62], [0.47, 0.84], [0.48, 0.86], [0.44, 0.84]], n, C('#3a3634'));
      S.turned('metal', x, 0, [[0.37, 0.3], [0.375, 0.33], [0.37, 0.36]], n, DULL);
      // the pan's face, heaped to the middle
      const [a, b, c, d] = K.I.f_nuts.uv;
      for (let i = 0; i < n; i++) {
        const p = (w, q, h) => [x + Math.sin(w) * q, h, Math.cos(w) * q], w0 = (i / n) * Math.PI * 2, w1 = ((i + 1) / n) * Math.PI * 2;
        const uv = (w, q) => [(a + c) / 2 + Math.sin(w) * q * (c - a) * 0.5, (b + d) / 2 + Math.cos(w) * q * (d - b) * 0.5];
        S.quad('stall', p(w0, 0.45, 0.84), p(w1, 0.45, 0.84), p(w1, 0.001, 0.98), p(w0, 0.001, 0.98), [Math.sin(w0) * 0.3, 1, Math.cos(w0) * 0.3], WHITE, 1, [...uv(w0, 1), ...uv(w1, 1), ...uv(w1, 0), ...uv(w0, 0)]);
      }
      K.steam.push([x, 1.02, 0, 0.36]);
      if (!L) S.tube('goods', [[x + 0.1, 0.94, 0.1], [x + 0.5, 1.2, 0.26], [x + 0.78, 1.36, 0.34]], 0.016, WOOD, 5);
      // the counter beside it: bags weighed out, a heap under a light
      K.both('p_red', 0.2, 0.9, 0.1, 0.8, -0.32, 0.32);
      S.box('goods', 0.2, 0.9, 0.1, 0.8, -0.32, 0.32, RED, 'lr');
      S.box('metal', 0.18, 0.92, 0.8, 0.83, -0.35, 0.35, STEEL, 'fklrt');
      K.flat('f_nuts', 0.24, 0.6, 0.3, 0.86, -0.1, 1.0);
      for (let k = 0; k < (L ? 3 : 8); k++) {
        const X = 0.66 + (k % 2) * 0.13, z = 0.26 - Math.floor(k / 2) * 0.16;
        S.box('goods', X - 0.05, X + 0.05, 0.83, 1.0, z - 0.035, z + 0.035, k % 3 ? C('#d8c39a') : C('#c2211d'), 'fklrt');
      }
      K.umbrella(0.1, -0.5, 1.12, 2.2, 'c_red', K.r() < 0.5 ? 'c_yellow' : 'c_red');
      K.board('s_chest', 1.5, 1.86, 0.3, 0.1);
      for (const m of [-0.62, 0.82]) K.bar(m - 0.014, m + 0.014, 0.83, 1.86, 0.286, 0.314, STEEL);
      K.bulb(0.42, 1.36, 0.3, 1.49);
    },
  },
  // toast and buns with custard
  toast: {
    hw: 0.86, hd: 0.36, menu: null, cols: ['#e8a81c', '#a8261a'],
    build(K) {
      const { S } = K, y = K.body('p_yellow', 0.83, 0.34);
      K.glass(-0.8, 0.4, y, y + 0.52, -0.28, 0.28);
      K.flat('f_buns', -0.78, 0.38, 0.27, y + 0.02, -0.27, y + 0.02);
      if (!K.L) K.flat('f_buns', -0.8, 0.4, 0.27, y + 0.24, -0.27, y + 0.3);
      S.box('metal', 0.46, 0.8, y, y + 0.14, -0.2, 0.2, DULL, 'fklr');
      K.flat('f_skewer', 0.47, 0.79, 0.19, y + 0.142, -0.19, y + 0.142);
      K.steam.push([0.62, y + 0.2, 0, 0.18, 1]);
      K.bowls(-0.6, y + 0.55, 0, 3, CREAM, 0.09);
      const [c, e] = awn(K, [7, 1, 0]);
      K.awning(c, e, -1.0, 1.0, -0.6, 0.5, 2.32, 2.48);
      K.board('s_toast', 1.66, 2.12, 0.38);
      K.led(-0.7, 0.7, K.cloth(0) - 0.053, 0);
      K.bulb(0.62, 1.8, 0);
    },
  },
  // dough sticks out of a pan of oil, soya milk in a pot
  dough: {
    hw: 0.88, hd: 0.36, menu: null, cols: ['#dd9c3c', '#2464a8'],
    build(K) {
      const { S, L } = K, y = K.body(K.pick(['p_steel', 'p_blue']), 0.85, 0.34);
      S.turned('goods', -0.54, 0, [[0.12, y], [0.27, y + 0.13], [0.29, y + 0.13], [0.25, y + 0.11]], L ? 9 : 16, C('#2a2725'));
      S.turned('goods', -0.54, 0, [[0.25, y + 0.1], [0, y + 0.1]], L ? 9 : 16, C('#c98a2a'));
      for (let k = 0; k < (L ? 2 : 6); k++) S.sub(-0.54, y + 0.11, 0, k * 1.1).box('goods', 0.02, 0.2, 0, 0.03, -0.02, 0.02, C('#dda044'), 'fklrt');
      K.steam.push([-0.54, y + 0.2, 0, 0.24]);
      K.flat('f_dough', -0.16, 0.42, 0.3, y + 0.03, -0.28, y + 0.2);
      S.box('metal', -0.18, 0.44, y, y + 0.05, -0.3, 0.32, STEEL, 'fklr');
      K.pot(0.65, y, -0.02, 0.17, 0.3, C('#f4efdf'));
      for (let k = 0; k < (L ? 2 : 5); k++) K.bowls(-0.1 + k * 0.13, y, -0.2, 2, WHITE, 0.05);
      const [c, e] = awn(K, [3, 6, 8]);
      K.awning(c, e, -1.02, 1.02, -0.62, 0.5, 2.36, 2.52);
      K.board('s_dough', 1.66, 2.16, 0.38);
      K.bulb(0.1, 1.86, 0.05);
      K.gas(1.06, -0.1, C('#1f8a50'));
    },
  },
  // cold sweets in steel bowls on ice under glass
  sweet: {
    hw: 0.86, hd: 0.4, menu: null, cols: ['#f07fa6', '#e8a81c'],
    build(K) {
      const { S } = K, y = K.body('p_yellow', 0.83, 0.38, { y1: 0.8 });
      K.flat('f_sweet', -0.82, 0.82, 0.39, y + 0.04, 0, y + 0.24);
      K.flat('f_sweet', -0.82, 0.82, -0.39, y + 0.04, 0, y + 0.24);
      for (const m of [-1, 1]) S.quad('metal', [m * 0.8, y, 0.38], [m * 0.8, y, -0.38], [m * 0.8, y + 0.24, 0], [m * 0.8, y + 0.24, 0], [m, 0, 0], STEEL, 0.9); // (inside the glass, not in its plane)
      K.glass(-0.82, 0.82, y + 0.03, y + 0.42, -0.4, 0.4);
      for (let k = 0; k < (K.L ? 2 : 6); k++) K.bowls(-0.7 + k * 0.16, y + 0.45, 0.2, 6, k % 2 ? C('#f4c8d4') : WHITE, 0.055);
      S.box('goods', 0.36, 0.7, y + 0.45, y + 0.7, -0.14, 0.14, C('#2f6fb2'), 'fklrt');
      K.umbrella(-0.62, -0.5, 1.12, 2.2, 'c_rw', 'c_cream');
      K.board('s_sweet', 1.5, y + 0.86, 0.36, -0.02);
      for (const m of [-0.72, 0.68]) K.bar(m - 0.012, m + 0.012, y + 0.45, y + 0.9, 0.35, 0.37, STEEL);
    },
  },
  // ripe mangoes in a heap, boxes of sticky rice
  mango: {
    hw: 0.9, hd: 0.42, menu: 'm_c', cols: ['#f7bd1f', '#2f8a3a'],
    build(K) {
      const { S } = K, y = K.body('p_green', 0.86, 0.4, { y1: 0.72 });
      for (const m of [1, -1]) K.flat('h_mango', -0.86, 0.34, m * 0.42, y + 0.05, 0, y + 0.42);
      for (const x of [-0.86, 0.34]) S.quad('goods', [x, y, 0.42], [x, y, -0.42], [x, y + 0.42, 0], [x, y + 0.42, 0], [x < 0 ? -1 : 1, 0, 0], WOOD);
      S.box('goods', -0.88, 0.36, y, y + 0.07, -0.44, 0.44, WOOD, 'fk');
      // the rice in its boxes, sliced fruit on it
      for (let k = 0; k < (K.L ? 3 : 9); k++) {
        const x = 0.46 + (k % 3) * 0.14, z = 0.26 - Math.floor(k / 3) * 0.22;
        S.box('goods', x - 0.055, x + 0.055, y, y + 0.06, z - 0.08, z + 0.08, WHITE, 'fklrt');
        S.box('goods', x - 0.04, x + 0.04, y + 0.06, y + 0.085, z - 0.06, z + 0.02, C('#f6b81c'), 'fklrt');
      }
      const [c, e] = awn(K, [7, 5, 4]);
      K.awning(c, e, -1.04, 1.04, -0.68, 0.52, 2.32, 2.5, 0.72);
      K.board('s_mango', 1.7, 2.12, 0.4);
      for (const x of K.L ? [-0.2] : [-0.5, 0.45]) K.bulb(x, 1.82, 0);
    },
  },
  durian: {
    hw: 0.92, hd: 0.46, menu: null, cols: ['#7e8a2e', '#f7e06a'],
    build(K) {
      const { S, L } = K;
      K.both('p_plain', -0.9, 0.9, 0, 0.5, -0.4, 0.4);
      S.box('goods', -0.9, 0.9, 0, 0.5, -0.4, 0.4, WOOD, 'lr');
      for (const m of [1, -1]) K.flat('h_durian', -0.9, 0.5, m * 0.46, 0.5, 0, 0.98);
      for (const x of [-0.9, 0.5]) S.quad('goods', [x, 0.505, 0.46], [x, 0.505, -0.46], [x, 0.98, 0], [x, 0.98, 0], [x < 0 ? -1 : 1, 0, 0], C('#5a4a1c'));
      // a few whole ones that stand out of the heap
      if (!L) for (let k = 0; k < 7; k++) S.blob('goods', [-0.78 + k * 0.19, 0.74 + (k % 2) * 0.12, 0.26 - (k % 2) * 0.12], [0.11, 0.13, 0.11], k % 3 ? C('#7e8a2e') : C('#949a3a'), { n: 8, m: 5 });
      S.box('metal', 0.54, 0.9, 0.5, 0.53, -0.4, 0.4, STEEL, 'fklrt');
      for (let k = 0; k < 4; k++) S.box('goods', 0.58, 0.84, 0.53, 0.58, 0.3 - k * 0.2, 0.42 - k * 0.2, k % 2 ? C('#f6da6a') : C('#f2cf4a'), 'fklrt');
      K.umbrella(0.7, -0.52, 1.14, 2.18, 'c_green', 'c_yellow');
      K.board('s_durian', 1.6, 1.72, 0.05, -0.1);
      for (const m of [-0.84, 0.64]) K.bar(m - 0.014, m + 0.014, 0.5, 1.72, 0.036, 0.064, STEEL);
      K.bulb(-0.1, 1.22, 0.05, 1.33);
    },
  },
  // dumplings in bamboo baskets, tier on tier over the steam
  dim: {
    hw: 0.88, hd: 0.36, menu: null, cols: ['#d9b071', '#c2211d'],
    build(K) {
      const { S, L } = K, y = K.body(K.pick(['p_red', 'p_steel']), 0.85, 0.34);
      for (let k = 0; k < 3; k++) {
        const x = -0.62 + k * 0.38, n = 3 + Math.floor(K.r() * 4), R = 0.165;
        S.turned(L ? 'goods' : 'metal', x, 0, [[R * 1.08, y], [R * 1.08, y + 0.11], [0, y + 0.11]], L ? 8 : 14, STEEL);
        for (let j = 0; j < (L ? 1 : n); j++) {
          const q = y + 0.11 + j * 0.088, h = L ? n * 0.088 : 0.088;
          S.turned('goods', x, 0, [[R, q], [R, q + h * 0.8], [R * 0.93, q + h * 0.86], [R * 0.93, q + h]], L ? 8 : 14, j % 2 ? C('#c99f5e') : C('#d9b071'));
        }
        S.turned('goods', x, 0, [[R, y + 0.11 + n * 0.088], [R * 0.6, y + 0.16 + n * 0.088], [0, y + 0.17 + n * 0.088]], L ? 8 : 14, C('#b98a4a'));
        K.steam.push([x, y + 0.2 + n * 0.088, 0, 0.18]);
      }
      K.flat('f_dim', 0.4, 0.83, 0.32, y + 0.02, -0.3, y + 0.14);
      const [c, e] = awn(K, [0, 2, 8]);
      K.awning(c, e, -1.02, 1.02, -0.62, 0.5, 2.38, 2.54);
      K.board('s_dim', 1.66, 2.18, 0.38);
      K.bulb(0.6, 1.86, 0.05);
      K.led(-0.8, 0.3, K.cloth(0) - 0.053, 0);
    },
  },
  // mussels and noodles on a flat iron
  mussel: {
    hw: 0.88, hd: 0.38, menu: 'm_a', cols: ['#e2701a', '#2a2725'],
    build(K) {
      const { S, L } = K, y = K.body(K.pick(['p_blue', 'p_steel', 'p_red']), 0.85, 0.36, { y1: 0.8 }), n = L ? 10 : 18;
      S.turned('goods', -0.44, 0, [[0.3, y], [0.38, y + 0.05], [0.4, y + 0.075], [0.36, y + 0.06], [0, y + 0.055]], n, C('#24211f'));
      K.flat('f_dough', -0.66, -0.2, 0.18, y + 0.066, -0.2, y + 0.066, 0.95);
      K.steam.push([-0.5, y + 0.12, 0, 0.3], [-0.34, y + 0.12, 0, 0.26]);
      K.flat('f_counter', 0.04, 0.82, 0.33, y + 0.02, -0.33, y + 0.1);
      // eggs on their trays
      for (let j = 0; j < (L ? 1 : 3); j++) S.box('goods', 0.5, 0.8, y + 0.1 + j * 0.05, y + 0.145 + j * 0.05, -0.3, -0.02, C('#a8a090'), 'fklrt');
      if (!L) for (let k = 0; k < 12; k++) S.blob('goods', [0.535 + (k % 4) * 0.076, y + 0.262, -0.26 + Math.floor(k / 4) * 0.09], [0.026, 0.034, 0.026], C('#e6c3a0'), { n: 5, m: 4 });
      const [c, e] = awn(K, [1, 3, 6]);
      K.awning(c, e, -1.02, 1.02, -0.64, 0.52, 2.36, 2.52, 0.8);
      K.board('s_mussel', 1.66, 2.16, 0.4);
      for (const x of L ? [-0.3] : [-0.44, 0.4]) K.bulb(x, 1.86, 0.04);
      K.gas(-1.06, -0.12, C('#1f8a50'));
    },
  },
  // marigolds and jasmine strung for the temples, gold paper and red candles
  garland: {
    hw: 0.78, hd: 0.34, menu: null, cols: ['#f08a12', '#f4f0e2'],
    build(K) {
      const { S, L } = K, y = K.body('p_red', 0.75, 0.32, { y1: 0.74, wheels: false });
      for (const z of [0.24, -0.24]) {
        K.bar(-0.72, 0.72, y + 0.72, y + 0.74, z - 0.01, z + 0.01, STEEL, 'fkt');
        for (const x of [-0.72, 0.72]) K.bar(x - 0.012, x + 0.012, y, y + 0.74, z - 0.012, z + 0.012, STEEL);
        const n = L ? 5 : 9;
        for (let k = 0; k < n; k++) {
          const x = -0.62 + (k * 1.24) / (n - 1), f = k % 3 === 1 ? C('#f4f0e2') : k % 3 ? C('#f0a01c') : C('#ee7a14');
          // a loop of flowers, a red tassel at its foot
          if (L) S.box('goods', x - 0.04, x + 0.04, y + 0.3, y + 0.72, z - 0.02, z + 0.02, f, 'fklr');
          else {
            S.tube('goods', Array.from({ length: 9 }, (_, q) => [x + Math.sin((q / 8) * Math.PI) * 0.055 * (q % 2 ? 1.12 : 0.92), y + 0.72 - (q / 8) * 0.4, z + 0.012]), 0.024, f, 5);
            S.tube('goods', Array.from({ length: 9 }, (_, q) => [x - Math.sin((q / 8) * Math.PI) * 0.055 * (q % 2 ? 1.12 : 0.92), y + 0.72 - (q / 8) * 0.4, z + 0.012]), 0.024, f, 5);
            S.box('goods', x - 0.012, x + 0.012, y + 0.2, y + 0.33, z, z + 0.024, RED, 'fklr');
          }
        }
      }
      for (let k = 0; k < (L ? 4 : 10); k++) S.box(k % 2 ? 'gold' : 'goods', -0.68 + k * 0.15, -0.58 + k * 0.15, y, y + 0.1 + (k % 3) * 0.03, -0.1, 0.1, k % 2 ? WHITE : RED, 'fklrt');
      K.umbrella(0, -0.44, 1.1, 2.16, 'c_yellow', 'c_red');
      K.bulb(0, 1.72, 0);
    },
  },
  // a lottery seller's open case on its stand
  lottery: {
    hw: 0.44, hd: 0.28, menu: null, cols: ['#6a4526', '#f3e3a8'],
    build(K) {
      const { S } = K;
      for (const x of [-0.32, 0.32]) for (const z of [-0.18, 0.18]) K.bar(x - 0.014, x + 0.014, 0, 0.78, z - 0.014, z + 0.014, DULL);
      S.box('goods', -0.4, 0.4, 0.76, 0.84, -0.27, 0.27, WOOD, 'fklrb');
      K.flat('lottery', -0.38, 0.38, -0.27, 0.85, 0.25, 0.87);
      // the lid stands up behind them, tickets in it too: it faces the footpath, its painted back the road
      K.face('lottery', -0.38, 0.38, 0.88, 1.36, 0.255, true);
      S.box('goods', -0.4, 0.4, 0.84, 1.38, 0.26, 0.29, WOOD, 'flrt');
      K.umbrella(-0.34, 0.02, 0.92, 2.08, 'c_blue', 'c_cream');
    },
  },
};

/** What each part of the street sells, how far apart (m, and how much more by chance), and how often a table stands by it. */
const NEON = ['duck', 'noodle', 'nest', 'fruit', 'juice', 'grill', 'chest', 'toast', 'dough', 'sweet', 'mango', 'dim', 'mussel', 'pork', 'durian', 'noodle', 'juice', 'chest', 'grill'];
const ZONES = [
  { a: ['yaowaratE', 12], b: ['hoarding', -8], kinds: ['noodle', 'fruit', 'sweet', 'mango', 'pork', 'dough', 'juice', 'lottery'], gap: [11, 15], tables: 0.35 },
  { a: ['hoarding', 20], b: ['start', -4], kinds: NEON, gap: [2.6, 5], tables: 0.55 },
  { a: ['start', 4], b: ['ratchawong', -14], kinds: NEON, gap: [1.2, 3.8], tables: 0.6 },
  { a: ['ratchawong', 16], b: ['canalBridge', -26], kinds: ['chest', 'fruit', 'juice', 'toast', 'nest', 'lottery', 'pork', 'dim'], gap: [15, 22], tables: 0.14 },
  { a: ['sab', 16], b: ['mangkon', -10], kinds: ['noodle', 'juice', 'fruit', 'lottery', 'pork'], gap: [34, 40], tables: 0.3 },
  { a: ['mangkon', 10], b: ['mangkon', 112], kinds: ['garland', 'fruit', 'dim', 'nest', 'juice', 'lottery'], gap: [9, 12], tables: 0.12 },
  { a: ['mangkon', 176], b: ['moMi', -14], kinds: ['garland', 'fruit', 'juice', 'dough', 'mango', 'noodle', 'lottery', 'chest'], gap: [16, 22], tables: 0.25 },
  { a: ['moMi', 14], b: ['traimit', -40], kinds: ['noodle', 'juice', 'fruit', 'lottery', 'pork'], gap: [30, 34], tables: 0.3 },
];

/** The stalls, stools and people along the lap. ctx.crowd: whoever is out, theirs to add to. */
export function buildStalls(ctx) {
  const { world, track, cb, lite } = ctx;
  const L = track.length, m = track.layout.marks;
  const sAt = ([mark, off]) => (((track.cpS[m[mark]] + off) % L) + L) % L;
  const fr = {}, steam = [], placed = (ctx.stallSpots = []);
  const E = LAMP_EVERY(track);
  const pools = new LightPools({ get: (x, z) => cb.get(x, z, 'neonPool') }, C('#ffc988').multiplyScalar(0.72));
  const lampNear = (s, sg, r) => {
    const q = (((s - (sg < 0 ? 4 : 19)) % E) + E) % E;
    return Math.min(q, E - q) < r;
  };
  const kerbAt = (i, sg) => Math.abs(track.warpD(i, sg * (CROSS.HW + CROSS.CURB)));
  const backAt = (i, sg) => Math.abs(track.warpD(i, sg * CROSS.walkEnd));
  const DEPTH = 1.0; // m from the kerb to a stall's middle
  /** Is the footpath free from s - h to s + h: no side street, tree, lamp, post or gate, and room to walk behind? */
  const free = (s, sg, h) => {
    if (lampNear(s, sg, h + 0.75)) return false;
    for (let q = -h - 0.5; q <= h + 0.51; q += 0.5) {
      const i = track.indexAt((((s + q) % L) + L) % L);
      if ((track.mouth?.[i] || 0) & (sg < 0 ? 1 : 2)) return false;
      const k = kerbAt(i, sg);
      if (backAt(i, sg) - k < 2.5 || Math.abs(track.curv[i]) > 1 / 90) return false;
      track.frameAt((((s + q) % L) + L) % L, fr);
      for (const o of [0.5, 0.95]) if (world.occ.get(fr.x + fr.rx * sg * (k + o), fr.z + fr.rz * sg * (k + o)) >= 2) return false;
      const x = fr.x + fr.rx * sg * (k + DEPTH), z = fr.z + fr.rz * sg * (k + DEPTH);
      if (world.clear.blocked(x, z, 0.1, 2.6, 0.5)) return false;
      if ((ctx.trees || []).some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 1.7)) return false;
      if ((ctx.things || []).some(([a, b, r]) => r > 0.9 && Math.hypot(a - x, b - z) < r + 0.5)) return false; // (a finger post's arms)
    }
    // (well clear of a side street's corner)
    for (const q of [-h - 3, h + 3]) if ((track.mouth?.[track.indexAt((((s + q) % L) + L) % L)] || 0) & (sg < 0 ? 1 : 2)) return false;
    return true;
  };
  /** A frame on the footpath there, facing the road. */
  const stand = (s, sg, out) => {
    const i = track.indexAt(s), d = sg * (kerbAt(i, sg) + out);
    track.frameAt(s, fr);
    const x = fr.x + fr.rx * d, z = fr.z + fr.rz * d;
    const S = new Stand(x, z, -sg * fr.rx, -sg * fr.rz, track.y[i] + 0.22, (key) => cb.get(x, z, key));
    S.i = i;
    return S;
  };
  const who = (S, x, z, a, o = {}) => {
    const p = S.p(x, 0, z);
    ctx.crowd.add(p[0], p[1], p[2], S.ry + a, 0.94 + o.r() * 0.1, { clip: o.clip, work: o.work, female: o.female, color: o.color });
  };
  /** One breakable thing: its looks, then its footprint. */
  const prop = (S, spec, build, foot) => {
    world.solids.begin({ mass: 0.18, strength: 3.4, x: S.x, y: S.y, z: S.z, ry: S.ry, ...spec });
    try {
      world.solids.quiet(build);
      for (const [x, z, hx, hz, h, round] of foot) {
        const p = S.p(x, 0, z);
        world.solids.offer(p[0], p[2], hx, hz, S.ry, S.y, S.y + h, !!round, spec.mat);
      }
    } finally {
      world.solids.end();
    }
  };
  const puffs = (S, list) => {
    for (const [x, y, z, r, smoke = 0] of list) {
      const p = S.p(x, y, z);
      steam.push([p[0], p[1], p[2], r, smoke]);
    }
  };
  let nth = 0;
  const putStall = (s, sg, kind) => {
    const T = STALLS[kind], S = stand(s, sg, DEPTH + (T.hd - 0.36)), r = mulberry32(7000 + nth++ * 37), K = new Kit(ctx, S, r);
    prop(S, { kind: 'cart', mat: 'wood', colors: T.cols.map(C) }, () => {
      T.build(K);
      const g = S.p(0, 0, 0.1);
      pools.onTrack(track, g[0], g[2], S.i, 2.7, world.pavedY, 1.25);
    }, [[0, 0, T.hw, T.hd, 1.1]]);
    puffs(S, K.steam);
    world.occ.markCircle(S.x, S.z, 1.1, 2);
    placed.push({ s, sg, kind, x: S.x, z: S.z });
    // whoever cooks stands at its end, turned to the pans; those buying are on the footpath's side
    const p = mulberry32(9000 + nth * 53), end = r() < 0.5 ? -1 : 1;
    who(S, end * (T.hw + 0.4), -0.06, -end * 1.75, { r: p, clip: p() < 0.7 ? 'cook' : 'talk', work: true });
    const n = kind === 'lottery' ? 1 : 1 + Math.floor(p() * 2.6);
    for (let k = 0; k < n; k++) {
      const x = -T.hw + 0.25 + ((k + 0.2 + p() * 0.6) * (T.hw * 2 - 0.5)) / n;
      who(S, x, -T.hd - 0.5 - p() * 0.12, (p() - 0.5) * 0.7, { r: p, clip: ['idle', 'talk', 'phone', 'folded', 'idle'][Math.floor(p() * 5)] });
    }
    // its menu on an easel, turned to whoever comes along the road
    if (T.menu) {
      const x = -end * (T.hw + 0.5), M = S.sub(x, 0, 0.1);
      const mk = new Kit(ctx, M, r);
      prop(M, { kind: 'sign', mat: 'sheet', strength: 1.2, mass: 0.02, colors: [C('#c4161c'), CREAM] }, () => {
        mk.face(T.menu, -0.28, 0.28, 0.34, 1.17, 0.05);
        mk.face(T.menu, -0.28, 0.28, 0.34, 1.17, -0.05, true);
        M.box('goods', -0.3, 0.3, 0.32, 1.19, -0.046, 0.046, BLACK, 'lrtb');
        for (const q of [-0.26, 0.26]) mk.bar(q - 0.012, q + 0.012, 0, 0.34, -0.012, 0.012, DULL);
      }, [[0, 0, 0.3, 0.06, 1.15]]);
    }
  };
  /** A folding table, a stool each side of it along the road, bowls and sauces, whoever is eating. */
  const putTable = (s, sg) => {
    const r = mulberry32(5000 + nth++ * 41), S = stand(s, sg, DEPTH + 0.02), K = new Kit(ctx, S, r);
    const col = TOP[Math.floor(r() * TOP.length)], pc = PLASTIC[Math.floor(r() * PLASTIC.length)], t = 0.35;
    prop(S, { kind: 'table', mat: 'metal', strength: 1.6, mass: 0.06, colors: [col, pc] }, () => {
      S.box(col === STEEL ? 'metal' : 'goods', -t, t, 0.71, 0.735, -t, t, col, 'fklrtb');
      if (!lite) {
        for (const z of [-t + 0.06, t - 0.06]) for (const e of [-1, 1]) S.tube('metal', [[e * (t - 0.05), 0, z], [-e * (t - 0.09), 0.71, z]], 0.012, col === STEEL ? STEEL : RED, 4);
      } else S.box('goods', -0.04, 0.04, 0, 0.71, -0.04, 0.04, DULL, 'fklr');
      const y = 0.735;
      for (const e of [-1, 1]) {
        K.bowls(e * 0.18, y, 0.02 + (r() - 0.5) * 0.16, 1, WHITE, 0.085);
        S.turned('goods', e * 0.18, 0.02, [[0.07, y + 0.045], [0, y + 0.045]], lite ? 6 : 9, C(e < 0 ? '#b5651d' : '#e0c890'));
      }
      K.jars(-0.09, y, -0.24, 3, 0.09, [C('#8a1c10'), C('#e8e4da'), C('#c9701e')]);
      S.turned('goods', 0.04, 0.24, [[0.032, y], [0.032, y + 0.17], [0.012, y + 0.2], [0.012, y + 0.23], [0, y + 0.23]], lite ? 6 : 8, r() < 0.5 ? C('#3f8a3a') : C('#d8e6ea'));
      S.box('goods', -0.2, -0.08, y, y + 0.08, 0.2, 0.29, C('#d84a8a'), 'fklrt');
    }, [[0, 0, t, t, 0.76]]);
    const p = mulberry32(6000 + nth * 59);
    for (const e of [-1, 1]) for (const z of r() < 0.4 ? [0.2, -0.24] : [0]) {
      const x = e * 0.68, Q = S.sub(x, 0, z);
      prop(Q, { kind: 'stool', mat: 'plastic', strength: 0.8, mass: 0.01, colors: [pc] }, () => {
        Q.turned('goods', 0, 0, [[0.215, 0], [0.18, STOOL_Y - 0.05], [0.19, STOOL_Y - 0.05], [0.185, STOOL_Y], [0, STOOL_Y]], 4, pc, { sq: 0.5 });
        // (the gaps between its legs)
        if (!lite) for (let k = 0; k < 4; k++) Q.sub(0, 0, 0, (k * Math.PI) / 2).quad('goods', [-0.075, 0, 0.1555], [0.075, 0, 0.1555], [0.055, 0.26, 0.143], [-0.055, 0.26, 0.143], [0, 0, 1], BLACK, 0.5);
      }, [[0, 0, 0.15, 0.15, 0.42]]);
      if (p() < 0.8) who(S, x, z, -e * (Math.PI / 2) + (p() - 0.5) * 0.2, { r: p, clip: 'stool' });
    }
    if (r() < 0.62) {
      const u = [['c_green', 'c_green'], ['c_orange', 'c_orange'], ['c_red', 'c_cream'], ['c_blue', 'c_yellow'], ['c_green', 'c_orange']][Math.floor(r() * 5)];
      prop(S, { kind: 'umbrella', mat: 'wood', strength: 2, mass: 0.04, colors: [C('#1d6b41'), C('#e2701a')] }, () => {
        K.umbrella(0, 0.46, 1.12, 2.12 + r() * 0.12, ...u);
        K.bulb(0, 1.86, 0.2);
      }, [[0, 0.46, 0.2, 0.2, 1.9, true]]);
    }
    world.occ.markCircle(S.x, S.z, 1.1, 2);
  };
  const dice = mulberry32(2551);
  let last = '';
  for (const Z of ZONES) {
    const a = sAt(Z.a), len = (sAt(Z.b) - a + L) % L;
    for (const sg of [-1, 1]) {
      let q = 1 + dice() * 4;
      while (q < len) {
        let kind = Z.kinds[Math.floor(dice() * Z.kinds.length)];
        if (kind === last) kind = Z.kinds[(Z.kinds.indexOf(kind) + 1) % Z.kinds.length];
        const h = STALLS[kind].hw + (STALLS[kind].menu ? 0.7 : 0.55);
        if (q + h * 2 > len) break;
        if (!free((a + q + h) % L, sg, h)) {
          q += 0.8;
          continue;
        }
        putStall((a + q + h) % L, sg, kind);
        last = kind;
        q += h * 2 + 0.25;
        for (let k = 0; k < 2 && dice() < Z.tables && q + 2 < len; k++) {
          if (!free((a + q + 1) % L, sg, 0.95)) break;
          putTable((a + q + 1) % L, sg);
          q += 2.05;
        }
        q += Z.gap[0] + dice() * Z.gap[1];
      }
    }
  }
  const mesh = steamMesh(ctx, steam);
  if (mesh) ctx.group.add(mesh);
}

// ------------------------------------------------------------------ steam

/**
 * Steam off the pots and smoke off the coals: a few soft puffs over each that rise, spread, lean
 * with the air and thin out, all of it worked out in the vertex shader from the clock (one draw).
 */
function steamMesh(ctx, list) {
  if (!list.length) return null;
  const N = ctx.lite ? 3 : 6, n = list.length * N;
  const at = new Float32Array(n * 4 * 3), info = new Float32Array(n * 4 * 4), idx = [];
  const r = mulberry32(4242);
  let v = 0;
  for (const [x, y, z, R, smoke] of list) for (let k = 0; k < N; k++) {
    const ph = (k + r() * 0.7) / N, w = r();
    for (let c = 0; c < 4; c++) {
      at.set([x, y, z], v * 3);
      // (which corner, its phase, its size and kind, a seed)
      info.set([c, ph, R * (smoke ? -1 : 1), w], v * 4);
      v++;
    }
    idx.push(v - 4, v - 3, v - 2, v - 4, v - 2, v - 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uClock: WORLD_FX.uClock, uTint: { value: new THREE.Color(1, 1, 1) }, uK: { value: 0.2 } },
    vertexShader: /* glsl */ `
      attribute vec4 aInfo;
      uniform float uClock;
      varying vec2 vC;
      varying float vA;
      varying float vS;
      void main() {
        float smoke = step(aInfo.z, 0.0), R = abs(aInfo.z);
        float t = fract(uClock * mix(0.34, 0.26, smoke) + aInfo.y);
        vec2 c = vec2(aInfo.x == 1.0 || aInfo.x == 2.0 ? 1.0 : -1.0, aInfo.x >= 2.0 ? 1.0 : -1.0);
        float turn = aInfo.w * 6.28 + t * 1.4 * (aInfo.w - 0.5);
        vec2 q = vec2(c.x * cos(turn) - c.y * sin(turn), c.x * sin(turn) + c.y * cos(turn));
        vec3 p = position;
        float up = mix(1.05, 1.5, smoke) * t * (1.0 - 0.25 * t);
        p.y += up;
        p.x += sin(uClock * 0.7 + aInfo.w * 9.0 + t * 3.0) * 0.12 * t + 0.28 * t * t;
        p.z += cos(uClock * 0.6 + aInfo.w * 7.0 + t * 2.4) * 0.12 * t;
        vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
        float s = R * (0.62 + 1.5 * t);
        mv.xy += q * s;
        gl_Position = projectionMatrix * mv;
        vC = c;
        vS = aInfo.w;
        // (in quickly, out slowly; gone where it would fill the lens, and far off)
        vA = smoothstep(0.0, 0.14, t) * pow(1.0 - t, 1.5) * smoothstep(1.2, 3.2, -mv.z) * (1.0 - smoothstep(60.0, 95.0, -mv.z));
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      uniform float uK;
      varying vec2 vC;
      varying float vA;
      varying float vS;
      void main() {
        float d = length(vC);
        float puff = smoothstep(1.0, 0.15, d + 0.16 * sin(vC.x * 5.0 + vS * 20.0) * sin(vC.y * 4.0 - vS * 13.0));
        gl_FragColor = vec4(uTint, puff * vA * uK);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'yaowarat:steam';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.matrixAutoUpdate = false;
  // (lit by the stalls' own bulbs after dark, by the sky before)
  const day = new THREE.Color('#e8ecef'), night = new THREE.Color('#ffdcb0').multiplyScalar(0.85);
  ctx.world.animated.push({
    update() {
      const dark = 1 - WORLD_FX.uDaylight.value;
      m.uniforms.uTint.value.copy(day).lerp(night, dark);
      m.uniforms.uK.value = 0.2 + 0.05 * dark;
    },
  });
  return mesh;
}
