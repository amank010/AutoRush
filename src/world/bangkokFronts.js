import * as THREE from 'three';
import { mulberry32, makeCanvas, canvasTexture } from './textures.js';
import { paintWorld, RAMP_SOFT, setWallDetail, WORLD_FX } from './materials.js';
import { CROSS } from '../track/roadMesh.js';
import { ROWS } from './bangkokPlan.js';
import { bangkokAtlas } from './bangkokAtlas.js';
import { bar } from './bangkokKit.js';
import { Occupancy } from './occupancy.js';
import { SIDE_WALK } from './streets.js';
import { streetWidth } from '../track/geoData.js';

/**
 * Yaowarat's shophouses, bay by bay (world/bangkok.js; what stands where: bangkokPlan.js).
 *
 * A Bangkok shophouse is a slot four metres wide and four deep rooms long, one family's, the shop
 * open to the footpath and three to six floors of rooms over it; they were put up a row at a time,
 * three to seven to a design, and lived in since: cages on the balconies, air conditioners on
 * whatever holds, plants on every ledge, a tin room on the roof. Ten designs, from photographs of
 * the street (Wikimedia Commons, December 2026), each built in depth, not painted on:
 *
 *  - balcony: a slab and a parapet to every floor (solid, tiled, pierced blocks, turned
 *    balusters or bent steel), the party walls run out between, doors and windows behind;
 *  - band: flat, casements set in the wall under a concrete hood, a sill, a drainpipe;
 *  - crate: the 1970s' deep grid of slabs and fins, a painted panel under every window;
 *  - arch: a loggia behind round arches; fins: upright metal blades over the glass;
 *  - clad: a goldsmith's or a bank's, panelled over; ribbon: offices, glass and spandrels in bands;
 *  - stucco: the 1900s', pilasters, louvred shutters, a cornice, a gable over the parapet;
 *  - tidy: the restored rows by the bridge, cream and white, green shutters, a tiled roof;
 *  - timber: the old two-storey houses of Charoen Krung, a wooden upper floor under deep eaves.
 */

const C = (h) => new THREE.Color(h);
const WHITE = new THREE.Color(1, 1, 1);
const pick = (a, r) => a[Math.floor(r() * a.length)];
/** One of [[weight, thing], ...]. */
const choose = (list, r) => {
  let t = list.reduce((a, [w]) => a + w, 0) * r();
  for (const [w, v] of list) if ((t -= w) <= 0) return v;
  return list[list.length - 1][1];
};

const WALLS = {
  // (sun-bleached creams and greys, and among them the pastels its owners pick: mint, sky, salmon, butter)
  neon: ['#d9d3c3', '#cfc9b9', '#e6dcc2', '#b9d0c0', '#e2cfa0', '#b4c8d2', '#e9e4d8', '#dcbba6', '#c9c4b6', '#e4d69a', '#c4d6c4'],
  old: ['#e6d6a6', '#e0cb8e', '#d8d2c0', '#b8d0bc', '#e8dec6', '#b2c6cf', '#e0b89a', '#ddd4bc', '#cfe0cf'],
  tidy: ['#efe8d6', '#f2eee4', '#eadfc2', '#efe6cc'],
  low: ['#dccfb0', '#c6cfb8', '#ded3b6', '#c2bba6', '#d6c096', '#b9c8cc'],
  trade: ['#ddd6c6', '#d2ccba', '#b9cfc4', '#e4d3a2', '#cabca2', '#bcd0d8', '#dcb7a4', '#dccaa8', '#e8e2d2'],
  block: ['#d8d4c8', '#c8c6bc', '#dfdaca', '#bccbcf', '#d4c8b0', '#c6d4c4'],
};
for (const k of Object.keys(WALLS)) WALLS[k] = WALLS[k].map(C);
const ACCENT = ['#8a5a3a', '#5c7f6e', '#5f7f96', '#a8553c', '#b98f4a', '#7d8a84', '#94a48a', '#c9b27c', '#a65a52'].map(C);
const CONC = C('#a9a498'), DARK = C('#4a4640'), PIPE = C('#b9b7ae'), STEEL = C('#7b8285'), AC = C('#cbc7ba'), ROOF = C('#8f8a80');
const TANK_BLUE = C('#2c6ca8'), TANK_STEEL = C('#c4cacc');

const DESIGNS = {
  neon: [[34, 'balcony'], [22, 'band'], [12, 'crate'], [8, 'arch'], [14, 'clad'], [10, 'fins']],
  old: [[34, 'balcony'], [30, 'band'], [14, 'stucco'], [12, 'arch'], [10, 'crate']],
  tidy: [[1, 'tidy']],
  low: [[62, 'timber'], [38, 'stucco']],
  trade: [[36, 'balcony'], [36, 'band'], [13, 'crate'], [7, 'fins'], [8, 'arch']],
  block: [[26, 'band'], [44, 'ribbon'], [30, 'crate']],
};
/** What the shops are, by stretch: [weight, kind]; 'shut': its gate across. */
const SHOPS = {
  neon: [[22, 'gold'], [25, 'eat'], [13, 'gift'], [10, 'dry'], [6, 'med'], [5, 'store'], [19, 'shut']],
  old: [[4, 'gold'], [16, 'eat'], [10, 'dry'], [9, 'med'], [8, 'temple'], [6, 'gift'], [47, 'shut']],
  tidy: [[24, 'eat'], [14, 'gift'], [8, 'med'], [54, 'shut']],
  low: [[14, 'eat'], [10, 'temple'], [10, 'hard'], [66, 'shut']],
  trade: [[24, 'hard'], [12, 'eat'], [8, 'temple'], [6, 'dry'], [4, 'store'], [46, 'shut']],
  block: [[22, 'store'], [16, 'eat'], [16, 'hard'], [46, 'shut']],
};
const ROOMS = {
  gold: { back: ['in_gold'], side: 'side_gold', ceil: 'ceil_warm', glass: true },
  eat: { back: ['in_eat0', 'in_eat1', 'in_eat2'], side: ['side_eat0', 'side_eat1'], ceil: 'ceil_cool', glass: false },
  dry: { back: ['in_dry'], side: 'side_dry', ceil: 'ceil_warm', glass: false },
  gift: { back: ['in_gift'], side: 'side_red', ceil: 'ceil_warm', glass: true },
  med: { back: ['in_med'], side: 'in_med', ceil: 'ceil_warm', glass: false },
  temple: { back: ['in_temple'], side: 'side_temple', ceil: 'ceil_warm', glass: false },
  hard: { back: ['in_hard'], side: 'side_hard', ceil: 'ceil_cool', glass: false },
  store: { back: ['in_store'], side: 'side_store', ceil: 'ceil_cool', glass: true },
};
const GATES = ['gate_grey', 'gate_blue', 'gate_green', 'gate_cream', 'roll_grey', 'gate_grey', 'roll_red'];
const TIMBER_GATES = ['timber_brown', 'timber_green', 'timber_brown', 'gate_cream'];
const AWNINGS = ['aw_navy', 'aw_green', 'aw_greenp', 'aw_red', 'aw_redp', 'aw_orange', 'aw_blue', 'aw_brown'];
const FLOOR_Y = 0.3; // (a shop's floor: a step up from the footpath)

// ------------------------------------------------------------------ materials

let TILES = null;
/** Clay roof tiles, row over row (1.6 m to a tile of the texture). */
function tilesTexture() {
  if (TILES) return TILES;
  const S = 256;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const r = mulberry32(88);
  g.fillStyle = '#6e3f2c';
  g.fillRect(0, 0, S, S);
  const n = 8, q = S / n;
  for (let j = 0; j < n; j++) for (let i = -1; i <= n; i++) {
    const x = i * q + (j % 2 ? q / 2 : 0), y = j * q;
    const k = 0.82 + r() * 0.34;
    g.fillStyle = `rgb(${(170 * k) | 0},${(98 * k) | 0},${(66 * k) | 0})`;
    g.beginPath();
    g.moveTo(x + 1, y);
    g.lineTo(x + q - 1, y);
    g.lineTo(x + q - 1, y + q * 0.72);
    g.lineTo(x + q / 2, y + q * 1.04);
    g.lineTo(x + 1, y + q * 0.72);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.32)';
    g.fillRect(x + 1, y, q - 2, 5);
    g.fillStyle = 'rgba(255,226,196,0.14)';
    g.fillRect(x + 2, y + 6, 3, q * 0.6);
  }
  for (let k = 0; k < 26; k++) {
    g.fillStyle = `rgba(40,44,30,${0.08 + r() * 0.2})`;
    g.beginPath();
    g.ellipse(r() * S, r() * S, 6 + r() * 26, 4 + r() * 12, 0, 0, Math.PI * 2);
    g.fill();
  }
  TILES = canvasTexture(c, { repeat: true, aniso: 8 });
  return TILES;
}

let FAR = null;
/** The houses behind the first row, whole: four bays by four floors (16 by 13.2 m), and their light. */
function farTexture() {
  if (FAR) return FAR;
  const W = 1024, H = 832;
  const c = makeCanvas(W, H), l = makeCanvas(W / 2, H / 2);
  const g = c.getContext('2d'), e = l.getContext('2d');
  e.scale(0.5, 0.5);
  e.fillStyle = '#000';
  e.fillRect(0, 0, W, H);
  g.fillStyle = '#d8d4c9';
  g.fillRect(0, 0, W, H);
  const r = mulberry32(909);
  const bw = W / 4, fh = H / 4;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const x = i * bw, y = j * fh;
    g.fillStyle = `rgba(${r() < 0.5 ? '90,80,66' : '255,252,240'},${r() * 0.1})`;
    g.fillRect(x, y, bw, fh);
    const ww = bw * 0.68, wh = fh * 0.46, wx = x + (bw - ww) / 2, wy = y + fh * 0.2;
    const lit = r() < 0.34, cool = r() < 0.35;
    g.fillStyle = 'rgba(30,26,22,0.4)';
    g.fillRect(wx - 6, wy - 10, ww + 12, 12); // (the hood and its shade)
    g.fillStyle = lit ? (cool ? '#d9e8e4' : '#f3cf8c') : ['#28323a', '#2f3a3c', '#23262c'][Math.floor(r() * 3)];
    g.fillRect(wx, wy, ww, wh);
    if (lit) {
      e.fillStyle = cool ? '#b9cfca' : '#e2b163';
      e.fillRect(wx, wy, ww, wh);
      for (let k = 0; k < 3; k++) {
        const bx = wx + r() * ww * 0.8, bh = wh * (0.2 + r() * 0.4);
        for (const q of [g, e]) {
          q.fillStyle = 'rgba(70,46,28,0.5)';
          q.fillRect(bx, wy + wh - bh, ww * 0.16, bh);
        }
      }
    } else {
      g.fillStyle = 'rgba(170,192,206,0.2)';
      g.beginPath();
      g.moveTo(wx, wy);
      g.lineTo(wx + ww * 0.7, wy);
      g.lineTo(wx, wy + wh * 0.8);
      g.fill();
    }
    for (let k = 0; k <= 3; k++) for (const q of [g, e]) {
      q.fillStyle = q === g ? '#cfcabe' : '#000';
      q.fillRect(wx + (k * ww) / 3 - 3, wy, 6, wh);
    }
    for (const q of [g, e]) {
      q.fillStyle = q === g ? '#cfcabe' : '#000';
      q.fillRect(wx, wy + wh * 0.26, ww, 6);
      q.fillRect(wx, wy + wh - 5, ww, 6);
    }
    g.fillStyle = 'rgba(255,253,244,0.5)';
    g.fillRect(wx - 6, wy + wh, ww + 12, 6);
    // stains under the sill, a unit on the wall
    for (let k = 0; k < 7; k++) {
      const s = g.createLinearGradient(0, wy + wh + 6, 0, y + fh);
      s.addColorStop(0, `rgba(52,44,36,${0.14 + r() * 0.2})`);
      s.addColorStop(1, 'rgba(52,44,36,0)');
      g.fillStyle = s;
      g.fillRect(wx + r() * ww, wy + wh + 6, 2 + r() * 7, fh * 0.34);
    }
    if (r() < 0.4) {
      const ax = wx + r() * ww * 0.6, ay = wy + wh + 14;
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.fillRect(ax + 4, ay + 5, 54, 38);
      g.fillStyle = '#c9c5b8';
      g.fillRect(ax, ay, 54, 38);
      g.fillStyle = '#3a3d3c';
      g.beginPath();
      g.arc(ax + 20, ay + 19, 14, 0, Math.PI * 2);
      g.fill();
    }
  }
  for (let j = 0; j <= 4; j++) {
    g.fillStyle = 'rgba(60,52,44,0.2)';
    g.fillRect(0, j * fh - 3, W, 4);
  }
  for (let i = 0; i < 4; i++) {
    g.fillStyle = 'rgba(120,116,106,0.7)';
    g.fillRect(i * bw + 6, 0, 5, H);
  }
  FAR = { map: canvasTexture(c, { repeat: true, aniso: 8 }), emissive: canvasTexture(l, { repeat: true, aniso: 4 }) };
  return FAR;
}

/** Glass in a painted sheet: the sky and the street's glow on whatever is dark and blue in it, more at a glance. */
export function glassy(mat) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    base(shader, r);
    shader.uniforms.uSkyTexG = WORLD_FX.uSkyTex;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uSkyTexG;\nfloat paneK = 0.0;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          // (the panes are the only near-black, no warmer than grey, colours in the sheet)
          vec3 q = sampledDiffuseColor.rgb;
          float m = max(q.r, max(q.g, q.b));
          paneK = smoothstep(0.075, 0.03, m) * smoothstep(0.012, -0.004, q.r - q.b);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (paneK > 0.01) {
          vec3 Vw = normalize(cameraPosition - vWPos);
          vec3 N = normalize(vWNorm);
          vec3 R = reflect(-Vw, N);
          float F = 0.06 + 0.94 * pow(1.0 - max(dot(Vw, N), 0.0), 4.0);
          float alt = asin(clamp(R.y, -1.0, 1.0));
          vec2 suv = vec2(atan(R.x, R.z) / 6.2831853 + 0.5, pow(clamp((alt + 0.12) / 1.6908, 0.0, 1.0), 0.625));
          vec3 sky = textureLod(uSkyTexG, suv, 2.0).rgb;
          totalEmissiveRadiance += sky * F * paneK * 0.85;
        }`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => key() + 'Glassy';
  return mat;
}

export function frontMaterials(ctx) {
  if (ctx.bk) return;
  const { world, mats } = ctx;
  const A = (ctx.bk = bangkokAtlas(world.lite));
  const toon = (p, fx) => paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, ...p }), fx);
  mats.wall = toon({}, { paint: 0.45, grime: 0.72 });
  mats.bk = toon({ map: A.map, emissiveMap: A.emissive, emissive: 0xffffff }, { paint: 0.2, grime: 0.45 });
  if (!world.lite) glassy(mats.bk);
  mats.bkCut = toon({ map: A.map, alphaTest: 0.42, side: THREE.DoubleSide }, { paint: 0.2, grime: 0.3 });
  const f = farTexture();
  mats.bkFar = toon({ map: f.map, emissiveMap: f.emissive, emissive: 0xffffff }, { paint: 0.45, grime: 1 });
  mats.tiles = toon({ map: tilesTexture() }, { paint: 0.35, grime: 0.2 });
  mats.pane = new THREE.MeshBasicMaterial({ color: 0xbfd2d8, transparent: true, opacity: 0.1, depthWrite: false });
  if (ctx.hq) {
    setWallDetail(mats.wall, ctx.hq.walls.concrete_wall_007, 0.95, { tile: 2.6 });
    setWallDetail(mats.bkFar, ctx.hq.walls.concrete_wall_007, 0.6);
  }
  // (their windows' light follows the time of day: World.applyPreset)
  (world.windowMats ||= []).push(mats.bk, mats.bkFar);
  mats.bk.userData.glowK = 1;
  mats.bkFar.userData.glowK = 0.7;
  ctx.shadowKeys = [...(ctx.shadowKeys || []), 'wall', 'bk', 'bkFar', 'tiles'];
}

// ------------------------------------------------------------------ one face of a building

/**
 * One face: its left end P and right end Q as seen from outside ([x, z]); u along it, y up, o out
 * of it. B(key): the builder it all goes into (one building, one chunk).
 */
export class Face {
  constructor(P, Q, B) {
    this.x = P[0];
    this.z = P[1];
    this.W = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1e-3;
    this.rx = (Q[0] - P[0]) / this.W;
    this.rz = (Q[1] - P[1]) / this.W;
    this.nx = -this.rz;
    this.nz = this.rx;
    this.ry = Math.atan2(this.nx, this.nz);
    this.B = B;
    // Its two ends. Round a corner of its own building what stands out of one face meets what
    // stands out of the next on the corner's bisector (mL, mR: metres along for each metre out);
    // against a neighbour it stops short (tL, tR), or their two ends lie on one plane and flicker.
    this.mL = this.mR = this.tL = this.tR = 0;
  }
  p(u, y, o) {
    if (this.mL && u < 1e-6) u -= this.mL * o;
    else if (this.mR && u > this.W - 1e-6) u += this.mR * o;
    return [this.x + this.rx * u + this.nx * o, y, this.z + this.rz * u + this.nz * o];
  }
  /** Any quad, its corners' shades k (1: the colour as it is). */
  q(key, a, b, c, d, uv, n, col, k0 = 1, k1 = k0, k2 = k0, k3 = k0) {
    const B = this.B(key);
    B.note();
    const i = B.count;
    const P = B.pos, N = B.nor, U = B.uv, K = B.col;
    P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    N.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
    U.push(uv[0], uv[1], uv[2], uv[3], uv[4], uv[5], uv[6], uv[7]);
    const { r, g, b: bl } = col;
    K.push(r * k0, g * k0, bl * k0, r * k1, g * k1, bl * k1, r * k2, g * k2, bl * k2, r * k3, g * k3, bl * k3);
    B.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Facing out: u0..u1, y0..y1 at o. kb, kt: its shade at the bottom and the top. */
  front(key, u0, u1, y0, y1, o, col, kb = 1, kt = 1, uv = NOUV) {
    if (u1 - u0 < 0.01 || y1 - y0 < 0.01) return;
    this.q(key, this.p(u0, y0, o), this.p(u1, y0, o), this.p(u1, y1, o), this.p(u0, y1, o), uv, [this.nx, 0, this.nz], col, kb, kb, kt, kt);
  }
  /** Facing right (dir 1) or left (-1) at u, from o0 (in) to o1 (out). ki, ko: its shade inside and out. */
  side(key, u, y0, y1, o0, o1, dir, col, ki = 1, ko = 1, uv = NOUV) {
    if (o1 - o0 < 0.01 || y1 - y0 < 0.01) return;
    const n = [this.rx * dir, 0, this.rz * dir];
    if (dir > 0) this.q(key, this.p(u, y0, o1), this.p(u, y0, o0), this.p(u, y1, o0), this.p(u, y1, o1), uv, n, col, ko, ki, ki, ko);
    else this.q(key, this.p(u, y0, o0), this.p(u, y0, o1), this.p(u, y1, o1), this.p(u, y1, o0), uv, n, col, ki, ko, ko, ki);
  }
  top(key, u0, u1, o0, o1, y, col, k = 1, uv = NOUV) {
    this.q(key, this.p(u0, y, o1), this.p(u1, y, o1), this.p(u1, y, o0), this.p(u0, y, o0), uv, [0, 1, 0], col, k);
  }
  under(key, u0, u1, o0, o1, y, col, ki = 1, ko = ki, uv = NOUV) {
    this.q(key, this.p(u0, y, o0), this.p(u1, y, o0), this.p(u1, y, o1), this.p(u0, y, o1), uv, [0, -1, 0], col, ki, ki, ko, ko);
  }
  /** A box on the face: faces of 'f' front, 'l' 'r' ends, 't' top, 'b' underneath. */
  box(key, u0, u1, y0, y1, o0, o1, col, faces = 'flrb', k = 1) {
    if (this.tL || this.mL) u0 = Math.max(u0, this.tL);
    if (this.tR || this.mR) u1 = Math.min(u1, this.W - this.tR);
    if (u1 - u0 < 0.004) return;
    if (faces.includes('f')) this.front(key, u0, u1, y0, y1, o1, col, k, k);
    if (faces.includes('l')) this.side(key, u0, y0, y1, o0, o1, -1, col, k * 0.82, k);
    if (faces.includes('r')) this.side(key, u1, y0, y1, o0, o1, 1, col, k * 0.82, k);
    if (faces.includes('t')) this.top(key, u0, u1, o0, o1, y1, col, k);
    if (faces.includes('b')) this.under(key, u0, u1, o0, o1, y0, col, k * 0.42, k * 0.62);
  }
  /** A cell of the painted sheet on the face (fx0..fx1: that part of its width). */
  cell(it, u0, u1, y0, y1, o, col = WHITE, kb = 1, kt = 1, key = 'bk', fx0 = 0, fx1 = 1) {
    const [a, b, c, d] = it.uv;
    const l = a + (c - a) * fx0, r = a + (c - a) * fx1;
    this.front(key, u0, u1, y0, y1, o, col, kb, kt, [l, b, r, b, r, d, l, d]);
  }
}
const NOUV = [0, 0, 1, 0, 1, 1, 0, 1];
const cellUv = (it) => [it.uv[0], it.uv[1], it.uv[2], it.uv[1], it.uv[2], it.uv[3], it.uv[0], it.uv[3]];

// ------------------------------------------------------------------ what stands where

/** Something no awning or board may run into: its outline on the ground ([x, z]...), its foot, its head, whose it is. */
export function stands(ctx, P, y0 = 0, y1 = 99, own = null) {
  let x = 0, z = 0, r = 0;
  for (const p of P) (x += p[0] / P.length), (z += p[1] / P.length);
  for (const p of P) r = Math.max(r, Math.hypot(p[0] - x, p[1] - z));
  (ctx.stands ||= []).push({ P, x, z, r, y0, y1, own });
}
/** A post, a tree's trunk and lowest branches: r round (x, z). */
export function standsRound(ctx, x, z, r, y0, y1) {
  stands(ctx, [0, 1, 2, 3, 4, 5].map((k) => [x + Math.cos(k * 1.0472) * r * 1.08, z + Math.sin(k * 1.0472) * r * 1.08]), y0, y1);
}
/** Of [u0, u1] along face f, what is clear from o0 to o1 out of it, y0 to y1 up, in pieces at least `least` long: [[from, to]...]. */
export function clearOf(ctx, own, f, u0, u1, o0, o1, y0, y1, least, gap = 0.1) {
  let S = u1 - u0 >= least ? [[u0, u1]] : [];
  const c = f.p((u0 + u1) / 2, 0, (o0 + o1) / 2), R = (u1 - u0) / 2 + (o1 - o0) + 1;
  for (const q of ctx.stands || []) {
    if ((own && q.own === own) || q.y1 < y0 || q.y0 > y1 || Math.hypot(q.x - c[0], q.z - c[2]) > R + q.r) continue;
    let P = q.P.map(([x, z]) => [(x - f.x) * f.rx + (z - f.z) * f.rz, (x - f.x) * f.nx + (z - f.z) * f.nz]);
    P = cutAt(cutAt(P, 1, o0 - gap), -1, -(o1 + gap));
    if (P.length < 3) continue;
    let a = Infinity, b = -Infinity;
    for (const p of P) (a = Math.min(a, p[0] - gap)), (b = Math.max(b, p[0] + gap));
    S = S.flatMap(([p, r]) => (a >= r || b <= p ? [[p, r]] : [[p, a], [b, r]])).filter(([p, r]) => r - p >= least);
    if (!S.length) break;
  }
  return S;
}
/** The part of an outline ([u, o]...) where e * o >= v. */
function cutAt(P, e, v) {
  const out = [];
  P.forEach((a, i) => {
    const b = P[(i + 1) % P.length], p = a[1] * e - v, q = b[1] * e - v;
    if (p >= 0) out.push(a);
    if (p >= 0 !== q >= 0) out.push([a[0] + ((b[0] - a[0]) * p) / (p - q), v * e]);
  });
  return out;
}

// ------------------------------------------------------------------ the lap's fronts

export function buildFronts(ctx) {
  frontMaterials(ctx);
  const { world, track } = ctx;
  ctx.built = []; // (each front, for the signs, the awnings' stalls and the wires: bangkokSigns.js, bangkokStreet.js)
  const rows = ctx.lots.filter((l) => ROWS.has(l.kind));
  let last = null;
  const mark = (b) => {
    world.occ.markRect(b.cx, b.cz, b.w, b.depth, b.ry, 3);
    world.buildMask?.markRect(b.cx, b.cz, b.w, b.depth, b.ry, 1);
  };
  const run = () => {
    for (const lot of rows) {
      const b = shophouse(ctx, lot, last && last.side === lot.side ? last : null);
      ctx.built.push(b);
      last = b;
    }
    ctx.built.forEach(mark);
    for (const b of ctx.built) stands(ctx, b.st.ring, 0, b.H + 1, b.st);
    behindRows(ctx);
    for (const b of sideRows(ctx)) {
      mark(b);
      if (b.st) stands(ctx, b.st.ring, 0, b.H + 1, b.st);
    }
  };
  if (world.solids) world.solids.quiet(run);
  else run();
  for (const b of ctx.built) world.solids?.offer(b.cx, b.cz, b.w / 2, b.depth / 2, b.ry, 0, b.H, false, 'concrete');
}

/** The corner a lot has on a street's mouth: how far its front is cut back at 45 degrees, and the way its side runs. */
function cornerOf(ctx, lot, atEnd) {
  const { track } = ctx;
  if (atEnd ? lot.open1 : lot.open0) return { cut: 0, ux: 0, uz: 0, lane: true };
  if (!(atEnd ? lot.end1 : lot.end0)) return null;
  const s = atEnd ? lot.s0 + lot.len : lot.s0;
  let best = null, bd = 9;
  for (const j of track.junctions || []) {
    if (j.side !== lot.sg) continue;
    const d = Math.abs(track.deltaS ? track.deltaS(j.s, s % track.length) : j.s - s) - j.span;
    if (d < bd) [best, bd] = [j, d];
  }
  if (!best) return { cut: 0, ux: 0, uz: 0, lane: true };
  return { cut: best.cls >= 4 ? 1.4 : 2.6, ux: best.ux, uz: best.uz, lane: best.cls >= 4 };
}

function shophouse(ctx, lot, prev) {
  const { track, cb } = ctx;
  const lite = ctx.lite || !!lot.ends;
  const rnd = mulberry32(lot.seed * 7 + 3);
  // (its ends as seen from the road, left first; a side street's come ready: sideRows)
  const flip = lot.sg > 0;
  let [l, r] = lot.ends || [pointAt(track, lot.s0, lot.sg * lot.f), pointAt(track, lot.s0 + lot.len, lot.sg * lot.f)];
  if (flip && !lot.ends) [l, r] = [r, l];
  const cl = lot.ends ? null : cornerOf(ctx, lot, flip), cr = lot.ends ? null : cornerOf(ctx, lot, !flip);
  const depth = lot.depth;
  const back = (e, c) => {
    // straight back from the road, or along the side street if it runs near enough that way
    let dx = -e.nx, dz = -e.nz;
    if (c && (c.ux || c.uz) && c.ux * dx + c.uz * dz > 0.72) [dx, dz] = [c.ux, c.uz];
    return [e.x + dx * depth, e.z + dz * depth, dx, dz];
  };
  const bl = back(l, cl), br = back(r, cr);
  const W = Math.hypot(r.x - l.x, r.z - l.z);
  const kind = lot.kind;
  let design = choose(DESIGNS[kind], rnd);
  // (never the same twice running, but for the restored rows: they are one design)
  if (prev && design === prev.design && kind !== 'tidy' && rnd() < 0.75) design = choose(DESIGNS[kind], rnd);
  if (design === 'timber' && lot.floors > 2) design = rnd() < 0.5 ? 'stucco' : 'band';
  if (design === 'clad' && W < 6) design = 'band';
  const K = lot.known || {};
  if (K.design) design = K.design;
  const wall = (K.wall ? C(K.wall) : pick(WALLS[kind], rnd).clone()).multiplyScalar(0.93 + rnd() * 0.1);
  const G = design === 'timber' ? 3.7 : design === 'tidy' ? 4.0 : 4.0 + rnd() * 0.4;
  const S = design === 'timber' ? 3.1 : design === 'stucco' || design === 'tidy' ? 3.5 : 3.15 + rnd() * 0.3;
  const floors = Math.max(2, lot.floors);
  const H = G + (floors - 1) * S;
  const cx = (l.x + r.x + bl[0] + br[0]) / 4, cz = (l.z + r.z + bl[1] + br[1]) / 4;
  const keep = {};
  const B = (key) => (keep[key] ||= cb.get(cx, cz, key));
  const st = {
    kind, design, wall, G, S, H, floors, W, depth, rnd, lite, ctx, B, cx, cz,
    accent: pick(ACCENT, rnd),
    trim: wall.clone().lerp(WHITE, 0.32),
    frame: pick(['w', 'w', 't', 's', 's'], rnd),
    A: ctx.bk.items,
    night: kind === 'neon' ? 0.42 : kind === 'old' || kind === 'tidy' ? 0.34 : 0.26, // (the share of windows lit)
    seed: lot.seed,
    lot,
  };
  // ---- its outline: the front, cut back at a street's corner, round its sides
  const P = [];
  const fx = (r.x - l.x) / W, fz = (r.z - l.z) / W;
  const cutL = cl && W > 6 && design !== 'timber' ? Math.min(cl.cut, W * 0.3) : 0, cutR = cr && W > 6 && design !== 'timber' ? Math.min(cr.cut, W * 0.3) : 0;
  P.push(cutL ? [l.x + fx * cutL, l.z + fz * cutL] : [l.x, l.z]);
  P.push(cutR ? [r.x - fx * cutR, r.z - fz * cutR] : [r.x, r.z]);
  const faces = [];
  faces.push({ f: new Face(P[0], P[1], B), type: 'front', bays: Math.max(1, Math.round((W - cutL - cutR) / (W / lot.bays))) });
  const RS = [r.x + br[2] * cutR, r.z + br[3] * cutR], LS = [l.x + bl[2] * cutL, l.z + bl[3] * cutL];
  if (cutR) faces.push({ f: new Face(P[1], RS, B), type: 'corner', bays: 1 });
  faces.push({ f: new Face(RS, [br[0], br[1]], B), type: cr ? 'side' : 'party', bays: Math.max(1, Math.round((depth - cutR) / 4)) });
  faces.push({ f: new Face([br[0], br[1]], [bl[0], bl[1]], B), type: 'back', bays: lot.bays });
  faces.push({ f: new Face([bl[0], bl[1]], LS, B), type: cl ? 'side' : 'party', bays: Math.max(1, Math.round((depth - cutL) / 4)) });
  if (cutL) faces.push({ f: new Face(LS, P[0], B), type: 'corner', bays: 1 });
  // (its outline: the rooms stay inside it, and what stands on its roof)
  st.ring = [P[0], P[1], cutR ? RS : null, [br[0], br[1]], [bl[0], bl[1]], cutL ? LS : null].filter(Boolean);
  st.faces = faces; // (ring[k] to ring[k + 1] is faces[k])
  // what each face's end meets: the next face round the corner, or the neighbour
  const street = (F) => F.type !== 'party' && F.type !== 'back';
  faces.forEach((F, k) => {
    const Q = faces[(k + 1) % faces.length];
    const turn = Math.acos(Math.min(1, Math.max(-1, F.f.nx * Q.f.nx + F.f.nz * Q.f.nz)));
    F.next = Q;
    Q.prev = F;
    F.miterR = Q.miterL = Math.min(1.3, Math.tan(turn / 2));
    F.turnR = Q.turnL = turn;
  });
  const ends = (F, same) => {
    F.f.mL = street(F.prev) && same(F.prev) ? F.miterL : 0;
    F.f.mR = street(F.next) && same(F.next) ? F.miterR : 0;
    F.f.tL = F.prev.type === 'party' ? 0.015 : 0;
    F.f.tR = F.next.type === 'party' ? 0.015 : 0;
  };
  for (const F of faces) {
    if (F.type === 'party') blind(F.f, st);
    else if (F.type === 'back') rear(F.f, st);
    else {
      ends(F, () => true);
      F.shops = ground(F, st);
      ends(F, (Q) => upperOf(Q, st) === upperOf(F, st));
      upper(F, st);
    }
  }
  for (const F of faces) if (street(F)) ends(F, () => true);
  roof(st, faces);
  const front = faces[0].f;
  return { side: lot.side, sg: lot.sg, kind, design, lot, st, faces, front, cx, cz, w: W, depth, ry: front.ry, H, G, S, bays: faces[0].bays, shops: faces[0].shops };
}
/** A point off the lap and the way it faces the road. */
function pointAt(track, s, d) {
  const L = track.length;
  track.frameAt(((s % L) + L) % L, _f);
  const sg = Math.sign(d) || 1;
  return { x: _f.x + _f.rx * d, z: _f.z + _f.rz * d, nx: -_f.rx * sg, nz: -_f.rz * sg };
}
const _f = {};

// ------------------------------------------------------------------ walls nobody looks out of

function blind(f, st) {
  const c = st.wall;
  f.front('wall', 0, f.W, 0, st.H, 0, c, 0.72, 0.9);
  if (st.lite) return;
  // a pipe or two down it; where it stands up over a lower neighbour, a small window cut in here and there, a unit
  if (st.rnd() < 0.5) f.box('wall', f.W * 0.3, f.W * 0.3 + 0.1, 0, st.H, 0, 0.1, PIPE, 'flr', 0.8);
  const n = Math.floor(f.W / 3.6);
  for (let k = 0; k < n; k++) for (let j = 2; j < st.floors; j++) {
    if (st.rnd() > 0.24) continue;
    const u = (k + 0.5) * (f.W / n), y = st.G + (j - 1) * st.S + 1.1;
    f.cell(st.A[pick(['louv_dark', 'louv_dark', 'slide_dark', 'slide_warm'], st.rnd)] || windowCell(st, 'louv', 'dark'), u - 0.45, u + 0.45, y, y + 1.05, 0.02, WHITE, 0.9);
    f.box('wall', u - 0.52, u + 0.52, y - 0.1, y, 0, 0.085, st.trim, 'ftb', 0.9);
    if (st.rnd() < 0.4) unit(f, st, u - 0.407, y - 0.85, 0);
  }
}
function rear(f, st) {
  const n = Math.max(1, Math.round(f.W / 4)), m = st.floors;
  f.front('bkFar', 0, f.W, 0, st.H, 0, st.wall, 0.8, 0.95, [0, 0, n / 4, 0, n / 4, m / 4, 0, m / 4]);
}

// ------------------------------------------------------------------ the shops

/** The street storey of a face: piers, the shops' rooms or their gates, the beam the boards go on, awnings. */
function ground(F, st) {
  const { f, bays, type } = F;
  const { A, G, lite, kind, ctx } = st;
  // (past the front, dice of their own: the floors over the front throw more on a computer than on a phone, and the shops round the corner must be the same)
  st.walls = (st.walls || 0) + 1;
  const rnd = type === 'front' ? st.rnd : mulberry32((st.seed || 0) * 31 + st.walls * 977);
  const W = f.W, bw = W / bays;
  const top = Math.min(G - 0.75, 3.35) - ((st.seed || 0) % 5) * 0.008; // (the opening's head; a hair apart from house to house)
  const pier = Math.min(0.34, bw * 0.12);
  // (at a street's corner the end pier is as wide as the next face's shops begin back from it)
  const corner = (Q, t) => (Q && Q.type !== 'party' && Q.type !== 'back' && t > 0.05 ? Math.min(W * 0.3, Math.max(pier, (REVEAL * (1 - Math.cos(t)) + 0.02) / Math.sin(t) + 0.03)) : pier);
  const pL = corner(F.prev, F.turnL), pR = corner(F.next, F.turnR);
  const tiled = rnd() < 0.42 ? A[pick(['tile_white', 'tile_green', 'tile_brown', 'tile_blue'], rnd)] : null;
  const shops = [];
  // ---- the piers and the beam
  for (let k = 0; k <= bays; k++) {
    const u0 = k === 0 ? 0 : k === bays ? W - pR : k * bw - pier / 2, u1 = k === bays ? W : k === 0 ? pL : k * bw + pier / 2;
    if (tiled) f.cell(tiled, u0, u1, 0, 1.2, 0.03, WHITE, 0.6, 1), f.cell(tiled, u0, u1, 1.2, 2.4, 0.03), f.cell(tiled, u0, u1, 2.4, top, 0.03, WHITE, 1, 0.8);
    else f.front('wall', u0, u1, 0, top, 0, st.trim, 0.62, 0.95);
    if (k > 0) f.side('wall', u0, 0, top, -0.5, tiled ? 0.03 : 0, -1, st.trim, 0.45, 0.8);
    if (k < bays) f.side('wall', u1, 0, top, -0.5, tiled ? 0.03 : 0, 1, st.trim, 0.45, 0.8);
  }
  f.front('wall', 0, W, top, G, 0, st.wall, 0.86, 0.96);
  f.under('wall', 0, W, -0.5, 0, top, st.trim, 0.3, 0.5);
  // ---- each bay
  let run = null;
  for (let k = 0; k < bays; k++) {
    const u0 = k === 0 ? pL : k * bw + pier / 2, u1 = k === bays - 1 ? W - pR : (k + 1) * bw - pier / 2;
    let shop;
    // (a restaurant or a goldsmith often has the next one too)
    if (run && rnd() < 0.55) shop = run;
    else shop = choose(SHOPS[kind], rnd);
    if (type !== 'front' && (type === 'side' ? k > 1 || rnd() < 0.5 : false)) shop = 'shut';
    if (st.design === 'clad' && shop === 'shut' && rnd() < 0.7) shop = 'gold';
    if (st.lot.known?.shop && type === 'front') shop = st.lot.known.shop;
    run = shop === 'eat' || shop === 'gold' ? shop : null;
    shops.push(shop);
    if (type === 'side' && k > 1 && rnd() < 0.4) {
      // further down the side street: a wall and a door
      f.front('wall', u0, u1, 0, top, -0.02, st.wall, 0.7, 0.9);
      if (rnd() < 0.6) {
        f.cell(A.gate_cream, u0 + 0.4, u0 + 1.5, FLOOR_Y, 2.4, 0.0, WHITE, 0.9, 0.7, 'bk', 0, 0.28);
        f.box('wall', u0 + 0.3, u0 + 1.6, 0, FLOOR_Y - 0.02, -0.02, 0.32, CONC, 'flrt', 0.8);
      }
      continue;
    }
    // (the step up into it, between the piers: before them its narrow edge ran the length of the house as a thread of light)
    f.box('wall', u0, u1, 0, FLOOR_Y, -0.5, -0.006, CONC, 'ft', 0.8);
    if (shop !== 'shut' && !room(f, st, u0, u1, top, shop)) {
      // (no room for a room there: a corner's wedge, a wall that runs in at a slant)
      shop = shops[shops.length - 1] = 'shut';
      run = null;
    }
    if (shop === 'shut') {
      const gate = A[pick(st.design === 'timber' || (st.design === 'stucco' && rnd() < 0.5) ? TIMBER_GATES : st.design === 'tidy' ? ['timber_green', 'timber_green', 'gate_green'] : GATES, rnd)];
      f.cell(gate, u0, u1, FLOOR_Y, top, -0.3, WHITE, 0.9, 0.75);
    }
  }
  // ---- awnings and a concrete canopy
  if (type === 'front') {
    const [reach, low] = reachOf(st, f);
    let k = 0;
    while (k < bays) {
      const n = Math.min(bays - k, rnd() < 0.4 ? 2 : 1);
      // (its top edge up over the opening's head: under it the lit room showed through as a bright broken line)
      // (put up last, when the trees and the posts are known: buildAwnings)
      if (rnd() < (kind === 'neon' ? 0.5 : kind === 'tidy' ? 0.3 : 0.62)) (ctx.awnings ||= []).push({ f, st, u0: k * bw + 0.12, u1: (k + n) * bw - 0.12, y: top + 0.045, reach, low, it: A[pick(AWNINGS, rnd)], sag: rnd() });
      k += n;
    }
  }
  return shops;
}

const REVEAL = 0.5; // (the piers' and the beam's depth: the rooms begin behind it)
/**
 * How a shop's room fits behind its opening [u0, u1]: D deep at the most, its back corners l and r
 * in from its front ones so that it stays inside the house (a side street's wall may run in at a
 * slant) and out of the rooms already there (a corner's is a wedge between two). Null: no room.
 */
function roomFit(f, st, u0, u1, D) {
  if (!st.ring) return { D, l: 0, r: 0 };
  const R = st.ring, w = u1 - u0, taken = (st.rooms ||= []);
  let mx = 0, mz = 0;
  for (const p of R) (mx += p[0] / R.length), (mz += p[1] / R.length);
  const edges = R.map((a, i) => {
    const b = R[(i + 1) % R.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
    if ((mx - a[0]) * nx + (mz - a[1]) * nz < 0) (nx = -nx), (nz = -nz);
    // (another street front's own piers, beam and step are REVEAL deep: clear of those too)
    const g = st.faces?.[i], other = g && g.f !== f && g.type !== 'party' && g.type !== 'back';
    return [a[0], a[1], nx, nz, other ? REVEAL + 0.012 : 0.09];
  });
  const inside = (p) => edges.every(([x, z, nx, nz, gap]) => (p[0] - x) * nx + (p[1] - z) * nz > gap);
  const at = (u, o) => {
    const p = f.p(u, 0, o);
    return [p[0], p[2]];
  };
  const A = at(u0, -REVEAL), B = at(u1, -REVEAL);
  if (!inside(A) || !inside(B)) return null;
  for (const d of [D, D * 0.75, D * 0.5, 1.3]) for (let t = 0; t <= w - 0.8; t += 0.15) for (let l = 0; l <= t + 1e-6; l += 0.15) {
    const q = [A, B, at(u1 - (t - l), -REVEAL - d), at(u0 + l, -REVEAL - d)];
    if (!inside(q[2]) || !inside(q[3]) || taken.some((T) => meet(q, T))) continue;
    taken.push(q);
    return { D: d, l, r: t - l };
  }
  return null;
}
/** Do two convex outlines overlap (or come within 6 cm)? */
function meet(P, Q) {
  for (const [A, B] of [[P, Q], [Q, P]]) for (let i = 0; i < A.length; i++) {
    const a = A[i], b = A[(i + 1) % A.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L;
    let p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity;
    for (const v of A) (p0 = Math.min(p0, v[0] * nx + v[1] * nz)), (p1 = Math.max(p1, v[0] * nx + v[1] * nz));
    for (const v of B) (q0 = Math.min(q0, v[0] * nx + v[1] * nz)), (q1 = Math.max(q1, v[0] * nx + v[1] * nz));
    if (q0 > p1 + 0.06 || p0 > q1 + 0.06) return false;
  }
  return true;
}

/** One shop: a real room behind the opening, lit; glass across a goldsmith's. False: there is no room for it. */
function room(f, st, u0, u1, top, shop) {
  const { A, rnd } = st;
  const R = ROOMS[shop];
  const fit = roomFit(f, st, u0, u1, shop === 'eat' ? 4.2 : 3.2);
  if (!fit) return false;
  const { D, l, r } = fit, o1 = -REVEAL, o0 = o1 - D, b0 = u0 + l, b1 = u1 - r;
  const y0 = FLOOR_Y, y1 = top;
  f.cell(A[pick(R.back, rnd)], b0, b1, y0, y1, o0);
  const side = cellUv(A[Array.isArray(R.side) ? pick(R.side, rnd) : R.side]);
  const wallN = (a, dir) => {
    const L = Math.hypot(D, a), u = (dir * D) / L, o = a / L;
    return [f.rx * u + f.nx * o, 0, f.rz * u + f.nz * o];
  };
  f.q('bk', f.p(u0, y0, o1), f.p(b0, y0, o0), f.p(b0, y1, o0), f.p(u0, y1, o1), [side[2], side[3], side[0], side[1], side[6], side[7], side[4], side[5]], wallN(l, 1), WHITE, 0.8, 1, 1, 0.8);
  f.q('bk', f.p(b1, y0, o0), f.p(u1, y0, o1), f.p(u1, y1, o1), f.p(b1, y1, o0), side, wallN(r, -1), WHITE, 1, 0.8, 0.8, 1);
  f.q('bk', f.p(b0, y1, o0), f.p(b1, y1, o0), f.p(u1, y1, o1), f.p(u0, y1, o1), cellUv(A[R.ceil]), [0, -1, 0], WHITE, 1, 1, 0.8, 0.8);
  f.q('bk', f.p(u0, y0, o1), f.p(u1, y0, o1), f.p(b1, y0, o0), f.p(b0, y0, o0), cellUv(A.floor), [0, 1, 0], WHITE, 1);
  if (R.glass) {
    const n = 4, w = (u1 - u0) / n;
    const m = shop === 'gold' ? C('#c9982e') : STEEL;
    for (let k = 0; k <= n; k++) {
      const u = u0 + k * w;
      f.box('plain', Math.max(u0, u - 0.03), Math.min(u1, u + 0.03), y0 + 0.4, y1, -0.16, -0.08, m, 'flr');
    }
    f.box('plain', u0, u1, y0, y0 + 0.4, -0.16, -0.07, shop === 'gold' ? C('#8e1015') : C('#6c7274'), 'ft');
    f.box('plain', u0, u1, 2.55, 2.62, -0.16, -0.07, m, 'ftb');
    f.front('pane', u0, u1, y0 + 0.4, y1, -0.1, WHITE);
  }
  (st.ctx.lit ||= []).push({ f, u0, u1, shop }); // (its light on the footpath, the goods outside: bangkokStreet.js)
  return true;
}

/**
 * How far a front's awnings may come out, and how low their edge may hang: over a footpath wide
 * enough for the vendors at its kerb they end behind the stalls' own roofs, or hang clear of the
 * umbrellas' tops.
 */
function reachOf(st, f) {
  const { ctx, lot } = st;
  if (lot.side === 'S') return [lot.reach, 2.3];
  const m = f.p(f.W / 2, 0, 0), d = ctx.far(m[0], m[2]), walk = d - Math.abs(ctx.track.warpD(ctx.far.i, CROSS.HW + CROSS.CURB));
  const reach = Math.min(lot.reach || 1.7, Math.max(0.75, walk - (walk > 2.45 ? 1.95 : 0.95)));
  return [reach, walk > 2.45 && walk - reach < 2.65 ? 2.83 : 2.3];
}
const VALANCE = 0.26;
/** The awnings the fronts asked for, each as long as there is room for it between the trees, the posts, the signs and the next house's walls. */
export function buildAwnings(ctx) {
  const go = () => {
    for (const { f, st, u0, u1, y, reach, low, it, sag } of ctx.awnings || []) {
      const drop = Math.min(reach * (0.3 + sag * 0.12), y - VALANCE - low);
      for (const [a, b] of clearOf(ctx, st, f, u0, u1, 0.05, reach, y - drop - VALANCE, y, 1.5)) awning(f, st, a, b, y, reach, drop, it);
    }
  };
  if (ctx.world.solids) ctx.world.solids.quiet(go);
  else go();
}
/** A canvas awning on its arms: the slope, its drop, the underside with the light through it. */
function awning(f, st, u0, u1, y, reach, drop, it) {
  const [a, b, c, d] = it.uv, y1 = y - drop;
  const n = Math.max(1, Math.round((u1 - u0) / 2.6));
  for (let k = 0; k < n; k++) {
    const p = u0 + ((u1 - u0) * k) / n, q = u0 + ((u1 - u0) * (k + 1)) / n;
    const s = Math.hypot(reach, drop), ny = reach / s, no = drop / s;
    const N = [f.nx * no, ny, f.nz * no];
    f.q('bk', f.p(p, y1, reach), f.p(q, y1, reach), f.p(q, y, 0.02), f.p(p, y, 0.02), [a, b, c, b, c, d, a, d], N, WHITE, 0.92);
    f.q('bk', f.p(p, y - 0.02, 0.02), f.p(q, y - 0.02, 0.02), f.p(q, y1 - 0.02, reach), f.p(p, y1 - 0.02, reach), [a, d, c, d, c, b, a, b], [-N[0], -N[1], -N[2]], WHITE, 0.5, 0.5, 0.72, 0.72);
    // the valance
    const v = b + (d - b) * 0.16;
    f.front('bk', p, q, y1 - VALANCE, y1, reach, WHITE, 0.95, 1, [a, b, c, b, c, v, a, v]);
  }
  if (st.lite) return;
  for (const u of [u0 + 0.05, u1 - 0.05]) {
    const p = f.p(u, y - 0.75, 0.04), q = f.p(u, y1 + 0.02, reach - 0.06);
    bar(st.ctx.cb, p[0], p[1], p[2], q[0], q[1], q[2], 0.04, 0.04, STEEL);
  }
}

// ------------------------------------------------------------------ the floors above

const stateOf = (st) => (st.rnd() < st.night ? (st.rnd() < 0.5 ? 'warm' : 'drawn') : 'dark');

/** What a face's upper floors are built as: a side street's wall is flat where the front is all balconies. */
function upperOf(F, st) {
  const fn = { balcony, band, crate, arch, fins, clad, ribbon, stucco, tidy: stucco, timber }[st.design];
  return F.type === 'side' && (st.design === 'clad' || st.design === 'balcony' || st.design === 'timber' || st.design === 'arch') ? (st.design === 'timber' ? timberSide : band) : fn;
}
const upper = (F, st) => upperOf(F, st)(F, st);

/** An air conditioner's outdoor unit on its bracket. */
function unit(f, st, u, y, o) {
  const it = st.A.aircon;
  (st.units ||= []).push([f, u, y]); // (the boards keep clear of them: bangkokNeon.js)
  f.box('wall', u, u + 0.84, y, y + 0.58, o, o + 0.32, AC, 'lrtb', 0.95);
  f.cell(it, u, u + 0.84, y, y + 0.58, o + 0.32);
  if (st.lite) return;
  for (const v of [0.12, 0.68]) f.box('plain', u + v, u + v + 0.04, y - 0.05, y, o - 0.02, o + 0.36, STEEL, 'flrb');
}
/** Pots along a ledge. */
function pots(f, st, u0, u1, y, o, tall = false) {
  const it = st.A[tall ? 'cut_plant1' : 'cut_plant0'];
  const w = Math.min(u1 - u0, 2.6);
  f.cell(it, u0, u0 + w, y, y + it.h * (w / 2.6), o, WHITE, 1, 1, 'bkCut', 0, 1);
}
const WIN = { w: ['case_w', 'case_w', 'louv'], t: ['case_t', 'case_t', 'steel'], s: ['slide', 'slide', 'case_w'] };
/** The painted window for this building's frames, in state s ('dark', 'warm', 'drawn'). */
function windowCell(st, name, s) {
  const A = st.A;
  return A[`${name}_${s}`] || A[`${name}_${s === 'drawn' ? 'warm' : s}`] || A[`${name}_dark`];
}

/** Balconies: a slab and a parapet to every floor, the party walls between them. */
function balcony(F, st) {
  const { f, bays, type } = F;
  const { rnd, A, G, S, H, lite, trim, wall, accent, floors } = st;
  const W = f.W, bw = W / bays;
  // (round a corner they run on as deep as along the front)
  const out = type === 'corner' ? st.out || 0.7 : 0.85 + rnd() * 0.25;
  if (type === 'front') st.out = out; // (the signs hang clear of it: bangkokNeon.js)
  st.rail ||= choose([[30, 'solid'], [14, 'tile'], [16, 'balu'], [16, 'rail'], [12, 'block'], [12, 'mixed']], rnd);
  st.cages ??= rnd() < 0.55 ? 0.35 + rnd() * 0.4 : 0.05;
  st.fin ??= rnd() < 0.72;
  const door = st.frame === 's' ? 'door_s' : st.frame === 't' ? 'door_t' : 'door_w';
  const paint = rnd() < 0.36 ? accent.clone().lerp(wall, 0.35) : trim;
  const tile = A[pick(['tile_white', 'tile_green', 'tile_brown', 'tile_blue'], rnd)];
  const railCell = A[pick(['cut_rail0', 'cut_rail1', 'cut_rail2'], rnd)];
  const cageCell = A[rnd() < 0.6 ? 'cut_cage0' : 'cut_cage1'];
  // (its ends: a party wall stands there, it runs on round the corner, or it closes itself)
  const e0 = f.tL, e1 = W - f.tR, shutL = !st.fin && !f.mL, shutR = !st.fin && !f.mR, closed = (shutL ? 'l' : '') + (shutR ? 'r' : '');
  for (let k = 0; k < floors - 1; k++) {
    const y = G + k * S;
    // the slab
    f.box('wall', 0, W, y - 0.14, y, 0, out, trim, 'fb' + closed);
    // the rooms behind
    for (let b = 0; b < bays; b++) {
      const u0 = b * bw, u1 = u0 + bw;
      f.cell(windowCell(st, door, stateOf(st)), u0, u1, y, y + S - 0.14, 0, wall.clone().lerp(WHITE, 0.35), 1, 0.7);
    }
    // the parapet
    const h = 0.92, kindR = st.rail === 'mixed' ? pick(['solid', 'rail', 'block'], rnd) : st.rail;
    if (kindR === 'solid' || kindR === 'tile') {
      if (kindR === 'tile') for (let b = 0; b < bays; b++) for (let v = 0; v < 3; v++) f.cell(tile, b * bw + (v * bw) / 3, b * bw + ((v + 1) * bw) / 3, y, y + h, out);
      else f.front('wall', e0, e1, y, y + h, out, paint, 0.82, 1);
      f.top('wall', e0, e1, out - 0.1, out, y + h, trim, 1);
      if (shutL) f.side('wall', e0, y, y + h, 0, out, -1, paint, 0.7, 0.95);
      if (shutR) f.side('wall', e1, y, y + h, 0, out, 1, paint, 0.7, 0.95);
    } else {
      const it = kindR === 'balu' ? A.cut_balu : kindR === 'block' ? A.cut_block : railCell;
      const n = Math.max(1, Math.round(W / 2));
      for (let v = 0; v < n; v++) f.cell(it, (v * W) / n, ((v + 1) * W) / n, y, y + h, out - 0.02, WHITE, 0.95, 1, 'bkCut');
      if (shutL) f.side('bkCut', e0 + 0.02, y, y + h, 0, out - 0.02, -1, WHITE, 0.8, 1, cellUv(it));
      if (shutR) f.side('bkCut', e1 - 0.02, y, y + h, 0, out - 0.02, 1, WHITE, 0.8, 1, cellUv(it));
      if (kindR === 'balu') f.box('wall', 0, W, y + h - 0.02, y + h + 0.08, out - 0.16, out + 0.04, trim, 'ftb' + closed);
    }
    // what they've done to it since
    for (let b = 0; b < bays; b++) {
      const u0 = b * bw + 0.1, u1 = (b + 1) * bw - 0.1;
      const caged = rnd() < st.cages;
      if (caged) for (let v = 0; v < 2; v++) f.cell(cageCell, u0 + (v * (u1 - u0)) / 2, u0 + ((v + 1) * (u1 - u0)) / 2, y + h, y + S - 0.14, out - 0.03, WHITE, 1, 0.8, 'bkCut');
      else if (rnd() < 0.2 && st.fin && !(b === 0 && f.mL) && !(b === bays - 1 && f.mR)) {
        // (the washing, on a line from wall to wall)
        f.cell(A.cut_wash, u0 + 0.4, Math.min(u1, u0 + 3.0), y + h + 0.1, y + h + 1.1, out - 0.2, WHITE, 1, 1, 'bkCut');
        f.box('plain', u0 - 0.1, u1 + 0.1, y + h + 1.09, y + h + 1.11, out - 0.21, out - 0.19, STEEL, 'fb');
      }
      if (rnd() < 0.24) {
        // (none on the first floor's: the shop's board hangs before it)
        const u = u0 + rnd() * (u1 - u0 - 0.9);
        if (k) unit(f, st, u, y + 0.12, out);
      } else if (rnd() < 0.32) pots(f, st, u0 + rnd() * 0.8, u1, y + h, out - 0.045, rnd() < 0.3);
    }
  }
  // the top slab, over the last balcony
  f.box('wall', 0, W, H - 0.14, H, 0, out + 0.1, trim, 'ftb' + (f.mL ? '' : 'l') + (f.mR ? '' : 'r'));
  // the party walls between (none where it runs on round the corner)
  if (st.fin) for (let b = 0; b <= bays; b++) {
    if ((b === 0 && f.mL) || (b === bays && f.mR)) continue;
    const u = b * bw, u0 = b === 0 ? 0 : u - 0.08, u1 = b === bays ? W : u + 0.08;
    f.box('wall', u0, u1, G - 0.15, H - 0.14, 0, out + 0.03, wall, 'flrb', 0.96);
  }
  if (!lite) pipes(f, st, bw, bays, out + 0.03);
}

/**
 * A drainpipe or two down the front, between two bays: from the roof to the footpath, behind the
 * shops' boards and past the ends of their awnings; from a balcony's edge in under its slab first.
 */
function pipes(f, st, bw, bays, o) {
  const T = 0.09, foot = 0.035, y = st.G - 0.26;
  for (let b = 0; b <= bays; b++) if (st.rnd() < 0.3) {
    const u = Math.min(f.W - 0.13, Math.max(0.04, b * bw + (st.rnd() < 0.5 ? 0.0 : -0.09)));
    if (o > 0.1) {
      f.box('wall', u, u + T, y, st.H, o, o + T, PIPE, 'flrb');
      f.box('wall', u, u + T, y, y + T, foot, o, PIPE, 'lrtb', 0.8);
    }
    f.box('wall', u, u + T, FLOOR_Y, o > 0.1 ? y : st.H, o > 0.1 ? foot : 0, foot + T, PIPE, 'flr');
  }
}

/** A window set back in the wall: the pane, its reveals; [u0, u1] by [y0, y1], d deep. */
function sunk(f, st, it, u0, u1, y0, y1, d, o = 0, fx0 = 0, fx1 = 1) {
  f.cell(it, u0, u1, y0, y1, o - d, WHITE, 1, 0.82, 'bk', fx0, fx1);
  const c = st.trim;
  f.side('wall', u0, y0, y1, o - d, o, 1, c, 0.5, 0.8);
  f.side('wall', u1, y0, y1, o - d, o, -1, c, 0.5, 0.8);
  f.under('wall', u0, u1, o - d, o, y1, c, 0.32, 0.55);
  f.top('wall', u0, u1, o - d, o, y0, c, 0.9);
}

/** Flat, the windows cut into it under hoods. */
function band(F, st) {
  const { f, bays, type } = F;
  const { rnd, G, S, H, wall, trim, accent, floors, lite } = st;
  const W = f.W, bw = W / bays;
  st.win ||= pick(WIN[st.frame], rnd);
  st.hood ??= rnd() < 0.7;
  st.strip ??= rnd() < 0.34; // (one window running the whole front, piers only drawn on it)
  const sill = 0.95, wh = 1.5 + (st.seed % 3) * 0.1;
  const pier = st.strip ? 0.22 : 0.62;
  let below = G;
  for (let k = 0; k < floors - 1; k++) {
    const y = G + k * S, y0 = y + sill, y1 = y0 + wh;
    f.front('wall', 0, W, below, y0, 0, wall, k ? 0.86 : 0.9, 0.98);
    for (let b = 0; b <= bays; b++) {
      const u0 = b === 0 ? 0 : b * bw - pier / 2, u1 = b === bays ? W : b * bw + pier / 2;
      f.front('wall', u0, u1, y0, y1, 0, wall, 0.98, 0.88);
    }
    for (let b = 0; b < bays; b++) {
      const u0 = b === 0 ? pier / 2 : b * bw + pier / 2, u1 = b === bays - 1 ? W - pier / 2 : (b + 1) * bw - pier / 2;
      sunk(f, st, windowCell(st, st.win, stateOf(st)), u0, u1, y0, y1, 0.17);
      if (st.hood && !st.strip) f.box('wall', u0 - 0.12, u1 + 0.12, y1 + 0.02, y1 + 0.1, 0, 0.5, trim, lite ? 'fb' : 'flrtb');
      f.box('wall', u0 - 0.06, u1 + 0.06, y0 - 0.08, y0, 0, 0.1, trim, 'ftb');
      if (type !== 'corner' && rnd() < 0.34) unit(f, st, u0 + rnd() * Math.max(0.1, u1 - u0 - 0.9), y + 0.2, 0.02);
      else if (rnd() < 0.12) pots(f, st, u0, u1, y0, 0.06);
      if (rnd() < 0.16) for (let v = 0; v < 2; v++) f.cell(st.A.cut_cage0, u0 + (v * (u1 - u0)) / 2, u0 + ((v + 1) * (u1 - u0)) / 2, y0, y1, 0.1, WHITE, 1, 0.85, 'bkCut');
    }
    if (st.hood && st.strip) f.box('wall', 0, W, y1 + 0.02, y1 + 0.12, 0, 0.55, trim, 'flrtb');
    // (a painted line at the floor)
    if (!st.hood) f.box('wall', 0, W, y - 0.06, y + 0.08, 0, 0.07, accent, 'fb');
    below = y1;
  }
  f.front('wall', 0, W, below, H, 0, wall, 0.88, 1);
  if (!lite) pipes(f, st, bw, bays, 0);
}

/** The 1970s' grid: slabs and fins standing out half a metre, a window and a painted panel in each square. */
function crate(F, st) {
  const { f, bays } = F;
  const { rnd, G, S, H, wall, trim, accent, floors, A } = st;
  const W = f.W, n = Math.max(1, Math.round(W / 2)), w = W / n;
  const out = 0.42 + (st.seed % 4) * 0.06;
  st.panel ||= rnd() < 0.7 ? accent.clone().lerp(WHITE, 0.12) : trim;
  st.win ||= pick(['slide', 'case_w', 'steel'], rnd);
  for (let k = 0; k < floors - 1; k++) {
    const y = G + k * S;
    f.box('wall', 0, W, y - 0.09, y + 0.05, 0, out, trim, 'fb'); // (its ends are in the end fins)
    f.front('wall', 0, W, y + 0.05, y + 0.95, 0.04, st.panel, 0.7, 0.92);
    for (let b = 0; b < n; b++) {
      const half = b % 2;
      f.cell(windowCell(st, st.win, half ? st.was || 'dark' : (st.was = stateOf(st))), b * w, (b + 1) * w, y + 0.95, y + S - 0.09, 0, WHITE, 1, 0.55, 'bk', half ? 0.5 : 0, half ? 1 : 0.5);
    }
    f.box('wall', 0, W, y + 0.93, y + 0.99, 0, 0.12, trim, 'ftb');
    // (an air conditioner stands between two fins, never across one)
    for (let b = 0; b < bays; b++) if (rnd() < 0.16) {
      const i = Math.min(n - 1, Math.floor((b * (W / bays) + 0.3 + rnd() * 0.6) / w));
      if (w > 1.06) unit(f, st, i * w + (w - 0.84) / 2, y + 0.12, 0.05);
    }
  }
  f.box('wall', 0, W, H - 0.09, H + 0.05, 0, out, trim, 'flrtb');
  for (let b = 0; b <= n; b++) {
    const u = b * w, thin = b % 2 && b < n, t = thin ? 0.05 : 0.08;
    f.box('wall', Math.max(0, u - t), Math.min(W, u + t), G - 0.1, H - 0.09, 0, out + (thin ? -0.06 : 0.03), wall, 'flrb');
  }
}

/** A loggia behind round arches, one to a bay and floor. */
function arch(F, st) {
  const { f, bays } = F;
  const { rnd, G, S, H, wall, trim, floors, A, lite } = st;
  const W = f.W, bw = W / bays, d = 0.75, seg = lite ? 5 : 8;
  const door = st.frame === 't' ? 'door_t' : 'door_w';
  st.rail ||= pick(['balu', 'rail', 'block'], rnd);
  const it = st.rail === 'balu' ? A.cut_balu : st.rail === 'block' ? A.cut_block : A.cut_rail0;
  for (let k = 0; k < floors - 1; k++) {
    const y = G + k * S, yTop = y + S;
    for (let b = 0; b < bays; b++) {
      const c = (b + 0.5) * bw, r = Math.min(bw / 2 - 0.26, 1.7), spring = y + S - 0.34 - r * 0.72;
      f.cell(windowCell(st, door, stateOf(st)), b * bw, (b + 1) * bw, y, yTop - 0.1, -d, wall.clone().lerp(WHITE, 0.3), 0.92, 0.55);
      f.under('wall', b * bw, (b + 1) * bw, -d, 0, yTop - 0.1, trim, 0.25, 0.4);
      // the wall round the arch
      f.front('wall', b * bw, c - r, y, yTop, 0, wall, 0.9, 1);
      f.front('wall', c + r, (b + 1) * bw, y, yTop, 0, wall, 0.9, 1);
      let pu = c - r, py = spring;
      f.side('wall', c - r, y, spring, -d, 0, 1, trim, 0.4, 0.75);
      f.side('wall', c + r, y, spring, -d, 0, -1, trim, 0.4, 0.75);
      for (let v = 1; v <= seg; v++) {
        const a = Math.PI * (1 - v / seg), u = c + Math.cos(a) * r, Y = spring + Math.sin(a) * r * 0.72;
        f.q('wall', f.p(pu, py, 0), f.p(u, Y, 0), f.p(u, yTop, 0), f.p(pu, yTop, 0), NOUV, [f.nx, 0, f.nz], wall, 0.95, 0.95, 1, 1);
        // the soffit
        f.q('wall', f.p(pu, py, -d), f.p(u, Y, -d), f.p(u, Y, 0), f.p(pu, py, 0), NOUV, [0, -1, 0], trim, 0.35, 0.35, 0.7, 0.7);
        // its raised rim
        const e = 0.13, a0 = Math.PI * (1 - (v - 1) / seg);
        const R = (g, q) => [c + Math.cos(g) * (r + q), spring + Math.sin(g) * (r + q) * 0.74];
        const [a1, b1] = R(a0, 0), [a2, b2] = R(a, 0), [a3, b3] = R(a, e), [a4, b4] = R(a0, e);
        f.q('wall', f.p(a1, b1, 0.05), f.p(a2, b2, 0.05), f.p(a3, b3, 0.05), f.p(a4, b4, 0.05), NOUV, [f.nx, 0, f.nz], trim, 1);
        {
          // (its edges back to the wall: up and out of the arch, and under it)
          const mu = Math.cos((a0 + a) / 2), my = Math.sin((a0 + a) / 2);
          f.q('wall', f.p(a4, b4, 0.05), f.p(a3, b3, 0.05), f.p(a3, b3, 0), f.p(a4, b4, 0), NOUV, [f.rx * mu, my, f.rz * mu], trim, 0.96);
          f.q('wall', f.p(a2, b2, 0.05), f.p(a1, b1, 0.05), f.p(a1, b1, 0), f.p(a2, b2, 0), NOUV, [-f.rx * mu, -my, -f.rz * mu], trim, 0.55);
        }
        [pu, py] = [u, Y];
      }
      f.cell(it, c - r, c + r, y, y + 0.9, -0.08, WHITE, 0.95, 1, 'bkCut');
      if (rnd() < 0.2) unit(f, st, c - r + 0.1 + rnd(), y + 0.1, 0.02);
    }
    f.box('wall', 0, W, y - 0.1, y + 0.06, 0, 0.12, trim, 'flrtb');
  }
  f.box('wall', 0, W, H - 0.02, H + 0.14, 0, 0.3, trim, 'flrtb');
}

/** Blades of sheet metal standing over the glass from the first floor to the roof. */
function fins(F, st) {
  const { f, bays } = F;
  const { rnd, G, S, H, wall, accent, trim, floors, lite } = st;
  const W = f.W, bw = W / bays;
  st.win ||= 'slide';
  for (let k = 0; k < floors - 1; k++) {
    const y = G + k * S;
    f.front('wall', 0, W, y, y + 0.85, 0, wall, 0.8, 0.95);
    for (let b = 0; b < bays; b++) f.cell(windowCell(st, st.win, stateOf(st)), b * bw, (b + 1) * bw, y + 0.85, y + S - 0.25, 0, WHITE, 1, 0.75);
    f.front('wall', 0, W, y + S - 0.25, y + S, 0, wall, 0.7, 0.8);
    f.box('wall', 0, W, y - 0.05, y + 0.05, 0, 0.34, trim, 'fb');
  }
  st.blade ||= accent.clone();
  const step = lite ? 0.62 : 0.42, n = Math.round((W - 0.5) / step);
  for (let k = 0; k <= n; k++) {
    const u = 0.25 + (k * (W - 0.5)) / n;
    f.box('wall', u - 0.03, u + 0.03, G + 0.1, H - 0.1, 0.06, 0.38, st.blade, 'flr', 0.92 + (k % 2) * 0.08);
  }
  f.box('wall', 0, W, H - 0.1, H + 0.05, 0, 0.44, trim, 'flrtb');
  f.box('wall', 0, 0.22, G - 0.06, H - 0.1, 0, 0.44, wall, 'flrb');
  f.box('wall', W - 0.22, W, G - 0.06, H - 0.1, 0, 0.44, wall, 'flrb');
}

/** Panelled over from the shop to the roof: a goldsmith's red and gold, a bank's grey. (Its name goes on it: bangkokSigns.js.) */
function clad(F, st) {
  const { f } = F;
  const { rnd, G, H, A, trim } = st;
  const W = f.W, o = 0.24;
  st.pan ||= choose([[46, ['pan_red', 'pan_gold']], [20, ['pan_grey', 'pan_white']], [14, ['pan_gold', 'pan_red']], [20, ['pan_white', 'pan_red']]], rnd);
  const [a, b] = st.pan;
  const nx = Math.max(1, Math.round(W / 1.3)), ny = Math.max(1, Math.round((H + 0.9 - G) / 1.3));
  const w = W / nx, h = (H + 0.9 - G) / ny;
  // (a glazed strip up the middle of the wider ones, its rooms lit)
  const strip = nx > 5 && rnd() < 0.6 ? [Math.floor(nx * 0.62), Math.floor(nx * 0.62) + 2] : null;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const y = G + j * h;
    if (strip && i >= strip[0] && i < strip[1] && j < ny - 1) {
      if (i === strip[0]) f.cell(windowCell(st, 'slide', stateOf(st)), i * w, (i + 2) * w, y, y + h, o - 0.1, WHITE);
      continue;
    }
    const edge = j === ny - 1 || (i === 0 && a !== 'pan_white') || (i === nx - 1 && a !== 'pan_white');
    f.cell(A[edge ? b : a], i * w, (i + 1) * w, y, y + h, o, WHITE, 0.92, 1);
  }
  f.side('wall', 0, G, H + 0.9, 0, o, -1, trim, 0.7, 0.9);
  f.side('wall', W, G, H + 0.9, 0, o, 1, trim, 0.7, 0.9);
  f.under('wall', 0, W, 0, o, G, trim, 0.4, 0.5);
  f.top('wall', 0, W, -0.1, o, H + 0.9, trim);
  f.B('wall');
  st.high = 0.9;
}

/** Offices: a band of glass and a band of concrete to each floor, columns every other bay. */
function ribbon(F, st) {
  const { f } = F;
  const { rnd, G, S, H, wall, trim, floors, A, lite } = st;
  const W = f.W, n = Math.max(1, Math.round(W / 3.8)), w = W / n;
  const out = 0.16 + (st.seed % 3) * 0.1;
  let below = G;
  for (let k = 0; k < floors - 1; k++) {
    const y = G + k * S, y0 = y + 0.9, y1 = y + 0.9 + 1.75;
    f.box('wall', 0, W, below, y0, -0.05, out, wall, 'ftb', 0.96); // (a column stands over each end)
    for (let b = 0; b < n; b++) f.cell(A[rnd() < st.night + 0.1 ? 'office_cool' : 'office_dark'], b * w, (b + 1) * w, y0, y1, -0.05, WHITE, 1, 0.7);
    if (!lite && rnd() < 0.4) unit(f, st, rnd() * (W - 1), y + 0.15, out);
    below = y1;
  }
  f.box('wall', 0, W, below, H, -0.05, out, wall, 'fb', 0.96);
  f.top('wall', 0, W, 0, out + 0.1, H, trim);
  for (let b = 0; b <= n; b++) if (b % 2 === 0 || b === n) f.box('wall', Math.max(0, b * w - 0.16), Math.min(W, b * w + 0.16), G - 0.05, H, 0, out + 0.1, trim, 'flrb');
}

/** The old stucco: pilasters, louvred shutters, bands and a cornice. Restored (tidy): all of it whole and white. */
function stucco(F, st) {
  const { f, bays, type } = F;
  const { rnd, G, S, H, wall, floors, lite, design } = st;
  const tidy = design === 'tidy';
  const trim = tidy ? C('#f7f4ea') : wall.clone().lerp(WHITE, 0.42);
  const W = f.W, bw = W / bays;
  st.shut ||= tidy ? 'shut' : pick(['shut', 'shutd', 'shutt', 'shut'], rnd);
  const y00 = 0.72, wh = 2.05;
  let below = G;
  for (let k = 0; k < floors - 1; k++) {
    const y = G + k * S, y0 = y + y00, y1 = y0 + wh;
    f.front('wall', 0, W, below, y0, 0, wall, 0.88, 0.98);
    for (let b = 0; b < bays; b++) {
      const u0 = b * bw + 0.45, u1 = (b + 1) * bw - 0.45;
      f.front('wall', b * bw, u0, y0, y1, 0, wall, 0.98, 0.92);
      f.front('wall', u1, (b + 1) * bw, y0, y1, 0, wall, 0.98, 0.92);
      const s = rnd();
      const name = s < st.night ? '_warm' : s < st.night + 0.2 ? '_open' : '_dark';
      sunk(f, st, st.A[st.shut + name] || st.A[st.shut + '_dark'], u0, u1, y0, y1, 0.14);
      // the hood mould over the pair, the sill on its brackets
      f.box('wall', u0 - 0.12, u1 + 0.12, y1 + 0.03, y1 + 0.13, 0, 0.2, trim, 'flrtb');
      f.box('wall', u0 - 0.04, u1 + 0.04, y1 + 0.13, y1 + 0.24, 0, 0.1, trim, 'ft');
      f.box('wall', u0 - 0.1, u1 + 0.1, y0 - 0.1, y0, 0, 0.16, trim, 'flrtb');
      if (!lite) for (const u of [u0 + 0.05, u1 - 0.19]) f.box('wall', u, u + 0.14, y0 - 0.28, y0 - 0.1, 0, 0.12, trim, 'flr');
      if (!tidy && rnd() < 0.14) unit(f, st, Math.min(u0 + 0.21 + rnd() * 0.8, (b + 1) * bw - 1.06), y + 0.15, 0.02);
      if (rnd() < 0.18) pots(f, st, u0, u1, y0, 0.12);
    }
    below = y1;
    // the band at the floor
    f.box('wall', 0, W, y - 0.12, y + 0.1, 0, 0.12, trim, 'flrtb');
  }
  f.front('wall', 0, W, below, H, 0, wall, 0.9, 1);
  // pilasters, their foot and head
  for (let b = 0; b <= bays; b++) {
    const u0 = b === 0 ? 0 : b * bw - 0.17, u1 = b === bays ? W : b * bw + 0.17;
    f.box('wall', u0, u1, G + 0.1, H - 0.35, 0, 0.1, trim, 'flr');
    f.box('wall', u0 - 0.05, u1 + 0.05, H - 0.5, H - 0.34, 0, 0.16, trim, 'flrtb');
  }
  // the cornice: three steps, little blocks under it
  f.box('wall', 0, W, H - 0.3, H - 0.16, 0, 0.18, trim, 'flrb');
  f.box('wall', 0, W, H - 0.16, H, 0, 0.32, trim, 'flrb');
  f.box('wall', 0, W, H, H + 0.1, 0, 0.42, trim, 'flrtb');
  if (!lite) for (let u = 0.2; u < W - 0.1; u += 0.42) f.box('wall', u, u + 0.16, H - 0.3, H - 0.17, 0.18, 0.3, trim, 'flrb');
}

const BOARD = ['#7a5638', '#8a6a4a', '#6a4c36', '#7d6f5c', '#6f7f72'].map(C);
/** A wooden upper floor: boards, a band of shutters the whole way along, deep eaves (roof: gabled). */
function timber(F, st) {
  const { f, bays } = F;
  const { rnd, G, S, H, A, lite } = st;
  const W = f.W, bw = W / bays, o = 0.32;
  const wood = (st.wood ||= pick(BOARD, rnd));
  const base = wood.clone().multiplyScalar(0.9);
  f.box('wall', 0, W, G - 0.12, G, 0, o + 0.06, base, 'flrb');
  f.front('wall', 0, W, G, G + 0.85, o, base, 0.8, 0.95);
  if (!lite) for (let u = 0.3; u < W - 0.12; u += 0.3) if (Math.abs(u + 0.01 - Math.round((u + 0.01) / bw) * bw) > 0.11) f.box('wall', u, u + 0.025, G, G + 0.85, o, o + 0.02, wood, 'flr', 0.55);
  for (let b = 0; b < bays; b++) {
    const u0 = b * bw, u1 = u0 + bw;
    const s = rnd();
    f.cell(A[s < st.night ? 'shutt_open' : 'shutt_dark'], u0 + 0.06, u1 - 0.06, G + 0.85, H - 0.3, o - 0.05, WHITE, 1, 0.6);
    f.box('wall', u0 - 0.06, u0 + 0.08, G, H - 0.1, o - 0.06, o + 0.05, wood, 'flr', 0.9);
    // a rail of carved boards along the front of some
    if (st.seed % 3 === 0) f.cell(A.cut_rail2, u0, u1, G + 0.05, G + 0.95, o + 0.36, C('#d9b878'), 0.95, 1, 'bkCut');
  }
  if (st.seed % 3 === 0) f.box('wall', 0, W, G - 0.1, G + 0.02, o, o + 0.42, base, 'flrtb');
  f.box('wall', W - 0.08, W + 0.012, G, H - 0.1, o - 0.06, o + 0.05, wood, 'flr', 0.9);
  f.front('wall', 0, W, H - 0.3, H, o, base, 0.7, 0.5);
  f.box('wall', 0, W, G + 0.82, G + 0.9, o, o + 0.09, wood, 'ftb');
  for (const [u, d] of [[0, -1], [W, 1]]) f.side('wall', u, G, H, 0, o, d, base, 0.7, 0.9);
}
/** A timber house's gable end on a lane: boards, one shuttered window. */
function timberSide(F, st) {
  const { f } = F;
  const { G, H, A } = st;
  const wood = (st.wood ||= pick(BOARD, st.rnd)).clone().multiplyScalar(0.9);
  f.front('wall', 0, f.W, G, H, 0, wood, 0.8, 0.9);
  for (let u = 0.35; u < f.W; u += 0.35) f.box('wall', u, u + 0.025, G, H, 0, 0.02, wood, 'f', 0.6);
  if (f.W > 6) f.cell(A.shutt_dark, f.W * 0.35, f.W * 0.35 + 2.6, G + 0.9, G + 2.45, 0.05);
}

// ------------------------------------------------------------------ roofs

const CYL = new THREE.CylinderGeometry(1, 1, 1, 12, 1);
const M4 = new THREE.Matrix4(), QT = new THREE.Quaternion(), V3 = new THREE.Vector3(), SC = new THREE.Vector3();

/** How far the house reaches along its front, o back from it (its sides may run in at a slant): [from, to]. */
function reachAt(st, f, o) {
  let lo = Infinity, hi = -Infinity;
  const R = st.ring, loc = R.map(([x, z]) => [(x - f.x) * f.rx + (z - f.z) * f.rz, (x - f.x) * f.nx + (z - f.z) * f.nz]);
  loc.forEach((a, i) => {
    const b = loc[(i + 1) % loc.length];
    if (a[1] > o === b[1] > o) return;
    const u = a[0] + ((b[0] - a[0]) * (o - a[1])) / (b[1] - a[1]);
    lo = Math.min(lo, u);
    hi = Math.max(hi, u);
  });
  return [lo, hi];
}
/** A water tank on its concrete stand: nothing on a roof hangs over it. */
function tank(B, x, y, z, r, h, ry, col) {
  B('wall').box(x, y + 0.25, z, r * 2 + 0.2, 0.5, r * 2 + 0.2, ry, CONC, { faces: '+x-x+y+z-z' });
  M4.compose(V3.set(x, y + 0.5 + h / 2, z), QT.identity(), SC.set(r, h, r));
  B('plain').addGeometry(CYL, M4, col);
}

function roof(st, faces) {
  const { rnd, H, wall, trim, design, lite, A, B, ctx, ring } = st;
  const f = faces[0].f;
  const W = f.W, D = st.depth;
  if (design === 'timber' || design === 'tidy') return pitched(st, faces);
  // the flat
  const c = [0, 0];
  for (const p of ring) (c[0] += p[0] / ring.length), (c[1] += p[1] / ring.length);
  for (let k = 0; k < ring.length; k++) {
    const p = ring[k], q = ring[(k + 1) % ring.length];
    f.q('wall', [p[0], H, p[1]], [q[0], H, q[1]], [c[0], H, c[1]], [c[0], H, c[1]], NOUV, [0, 1, 0], ROOF, 0.75, 0.75, 0.9, 0.9);
  }
  // the parapet round it: whole along the street, low at the back
  const high = st.high || (design === 'stucco' ? 1.05 : 0.85 + rnd() * 0.3);
  const style = design === 'clad' ? 'none' : design === 'stucco' ? 'gable' : choose([[46, 'plain'], [16, 'balu'], [16, 'rail'], [22, 'step']], rnd);
  for (const F of faces) {
    const g = F.f, street = F.type !== 'party' && F.type !== 'back';
    const h = street ? high : 0.45;
    if (street && design === 'clad') {
      g.front('wall', 0, g.W, H, H + h, -0.1, trim, 1, 1); // (behind the panels)
      continue;
    }
    if (street && (style === 'balu' || style === 'rail')) {
      const it = A[style === 'balu' ? 'cut_balu' : 'cut_rail1'], n = Math.max(1, Math.round(g.W / 2));
      g.box('wall', 0, g.W, H, H + 0.16, -0.16, 0, trim, 'ft');
      for (let v = 0; v < n; v++) g.cell(it, (v * g.W) / n, ((v + 1) * g.W) / n, H + 0.16, H + 1.02, -0.08, WHITE, 1, 1, 'bkCut');
      continue;
    }
    g.front('wall', 0, g.W, H, H + h, 0, F.type === 'party' ? wall : trim, 0.92, 1);
    g.top('wall', 0, g.W, -0.14, 0, H + h, trim, 1);
    // (a lower neighbour of its own: close its end)
    if (street && F.prev.type === 'party') g.side('wall', 0, H + 0.45, H + h, -0.14, 0, -1, trim, 0.85, 0.95);
    if (street && F.next.type === 'party') g.side('wall', g.W, H + 0.45, H + h, -0.14, 0, 1, trim, 0.85, 0.95);
    // (its inside, seen from across the roof)
    g.q('wall', g.p(g.W, H, -0.14), g.p(0, H, -0.14), g.p(0, H + h, -0.14), g.p(g.W, H + h, -0.14), NOUV, [-g.nx, 0, -g.nz], wall, 0.7, 0.7, 0.85, 0.85);
  }
  if (style === 'step') {
    // a raised piece in the middle, where the family's name or the year was
    const w = Math.min(W * 0.5, 5), u = (W - w) / 2;
    f.box('wall', u, u + w, H + high, H + high + 0.6, -0.14, 0.02, trim, 'flrt');
    f.q('wall', f.p(u + w, H + high, -0.14), f.p(u, H + high, -0.14), f.p(u, H + high + 0.6, -0.14), f.p(u + w, H + high + 0.6, -0.14), NOUV, [-f.nx, 0, -f.nz], wall, 0.8);
    f.box('wall', u + 0.2, u + w - 0.2, H + high + 0.12, H + high + 0.46, 0.02, 0.05, wall, 'flrtb', 0.86);
  }
  if (style === 'gable') gable(f, st, H, high);
  if (design === 'clad' && W > 9) return;
  // ---- what is up there: the stair's head, tanks, a tin room, plants, a dish. All of it inside
  // the house's own outline, whichever way its sides run, and none of it in another.
  const put = []; // ([u0, u1, o0, o1] taken)
  const fits = (u0, u1, o0, o1) => {
    for (const o of [o0 - 0.4, o0, o1]) {
      const [lo, hi] = reachAt(st, f, o);
      if (!(u0 > lo + 0.3 && u1 < hi - 0.3)) return false;
    }
    return !put.some(([a, b, c, d]) => u0 < b + 0.2 && u1 > a - 0.2 && o0 < d + 0.2 && o1 > c - 0.2);
  };
  const take = (u0, u1, o0, o1) => put.push([u0, u1, o0, o1]);
  const n = Math.max(1, Math.round(W / 4));
  if (rnd() < 0.75) {
    const w = 2.6, d = 3, o = -D * (0.5 + rnd() * 0.25), at = 0.2 + rnd() * 0.5;
    const [lo, hi] = reachAt(st, f, o - d / 2);
    const u = lo + (hi - lo - w) * at;
    if (fits(u, u + w, o - d, o)) {
      take(u, u + w, o - d, o + 0.3);
      f.box('wall', u, u + w, H, H + 2.4, o - d, o, wall, 'flr', 0.9);
      f.q('wall', f.p(u + w, H, o - d), f.p(u, H, o - d), f.p(u, H + 2.4, o - d), f.p(u + w, H + 2.4, o - d), NOUV, [-f.nx, 0, -f.nz], wall, 0.8);
      f.front('wall', u + 0.8, u + 1.7, H, H + 1.95, o + 0.02, DARK, 0.6, 0.7);
      f.box('wall', u - 0.15, u + w + 0.15, H + 2.4, H + 2.52, o - d - 0.1, o + 0.25, trim, 'flrtb');
    }
  }
  if (rnd() < 0.4 && W > 5) {
    // rooms of corrugated sheet along the roof's front, a lean-to roof over them
    const o1 = -0.9 - rnd(), o0 = o1 - 4.5, h = 2.35;
    const [lo, hi] = [Math.max(reachAt(st, f, o0)[0], reachAt(st, f, o1)[0], 0) + 0.35, Math.min(reachAt(st, f, o0)[1], reachAt(st, f, o1)[1], W) - 0.35];
    const u0 = lo + (hi - lo) * rnd() * 0.3, u1 = Math.min(hi, u0 + 4 + rnd() * (W - 4));
    if (u1 - u0 > 2.4 && fits(u0, u1, o0, o1)) {
      take(u0, u1, o0, o1 + 0.5);
      const it = A[rnd() < 0.5 ? 'sheet_blue' : 'sheet_rust'], m = Math.max(1, Math.round((u1 - u0) / 2)), uv = cellUv(it);
      for (let k = 0; k < m; k++) {
        const a = u0 + ((u1 - u0) * k) / m, b = u0 + ((u1 - u0) * (k + 1)) / m;
        if (k % 2 && !lite) {
          f.cell(windowCell(st, 'louv', stateOf(st)), a, b, H + 0.9, H + h - 0.1, o1);
          f.cell(it, a, b, H, H + 0.9, o1);
        } else f.cell(it, a, b, H, H + h - 0.1, o1);
        const nr = [f.nx * 0.12, 0.99, f.nz * 0.12];
        f.q('bk', f.p(a, H + h - 0.05, o1 + 0.5), f.p(b, H + h - 0.05, o1 + 0.5), f.p(b, H + h + 0.55, o0), f.p(a, H + h + 0.55, o0), uv, nr, WHITE);
        f.q('bk', f.p(a, H + h + 0.52, o0), f.p(b, H + h + 0.52, o0), f.p(b, H + h - 0.08, o1 + 0.5), f.p(a, H + h - 0.08, o1 + 0.5), uv, nr.map((v) => -v), WHITE, 0.5);
      }
      for (const [u, d] of [[u0, -1], [u1, 1]]) {
        // (its ends go up to the slope of its roof)
        const y0 = H + h + 0.02, y1 = H + h + 0.52, nn = [f.rx * d, 0, f.rz * d];
        if (d < 0) f.q('bk', f.p(u, H, o0), f.p(u, H, o1), f.p(u, y0, o1), f.p(u, y1, o0), uv, nn, WHITE, 0.8, 0.9, 0.9, 0.8);
        else f.q('bk', f.p(u, H, o1), f.p(u, H, o0), f.p(u, y1, o0), f.p(u, y0, o1), uv, nn, WHITE, 0.9, 0.8, 0.8, 0.9);
      }
      f.q('bk', f.p(u1, H, o0), f.p(u0, H, o0), f.p(u0, H + h + 0.52, o0), f.p(u1, H + h + 0.52, o0), uv, [-f.nx, 0, -f.nz], WHITE, 0.8);
    }
  }
  for (let k = 0; k < n; k++) {
    if (rnd() > 0.45) continue;
    const blue = rnd() < 0.3, r = blue ? 0.62 : 0.55, h = blue ? 1.3 : 1.6, a = (k + 0.3 + rnd() * 0.4) / n, back = rnd();
    // (tried from there on back, till there is roof under it and nothing else on it)
    for (const t of [back, back * 0.5 + 0.4, 0.1, 0.9]) {
      const o = -2 - t * Math.max(0, D - 5), [lo, hi] = reachAt(st, f, o), u = lo + (hi - lo) * a;
      if (!fits(u - r - 0.1, u + r + 0.1, o - r - 0.1, o + r + 0.1)) continue;
      take(u - r - 0.1, u + r + 0.1, o - r - 0.1, o + r + 0.1);
      const p = f.p(u, 0, o);
      tank(B, p[0], H, p[2], r, h, f.ry, blue ? TANK_BLUE : TANK_STEEL);
      break;
    }
  }
  if (rnd() < 0.5 && style !== 'gable') for (let k = 0; k < n; k++) if (rnd() < 0.6) pots(f, st, (k * W) / n + 0.2, ((k + 1) * W) / n - 0.2, H + (style === 'balu' || style === 'rail' ? 0.16 : high), -0.1, true);
}

/** The gable over an old front's parapet: a stepped or a round one, urns at the corners. */
function gable(f, st, y, high) {
  const { wall, trim, B, lite } = st;
  const W = f.W, w = Math.min(W * 0.46, 5.2), c = W / 2, n = lite ? 6 : 12, h = 1.15;
  const round = st.seed % 2 === 0;
  let pu = c - w / 2, py = 0;
  for (let k = 1; k <= n; k++) {
    const t = k / n, u = c - w / 2 + w * t;
    const Y = round ? Math.sin(Math.PI * t) * h : (1 - Math.abs(2 * t - 1)) * h;
    f.q('wall', f.p(pu, y + high, 0), f.p(u, y + high, 0), f.p(u, y + high + Y, 0), f.p(pu, y + high + py, 0), NOUV, [f.nx, 0, f.nz], wall, 1);
    f.q('wall', f.p(pu, y + high + py, 0.12), f.p(u, y + high + Y, 0.12), f.p(u, y + high + Y + 0.14, 0.12), f.p(pu, y + high + py + 0.14, 0.12), NOUV, [f.nx, 0, f.nz], trim, 1);
    f.q('wall', f.p(pu, y + high + py + 0.14, 0.12), f.p(u, y + high + Y + 0.14, 0.12), f.p(u, y + high + Y + 0.14, -0.16), f.p(pu, y + high + py + 0.14, -0.16), NOUV, [0, 1, 0], trim, 1);
    f.q('wall', f.p(pu, y + high + py, 0), f.p(u, y + high + Y, 0), f.p(u, y + high + Y, 0.12), f.p(pu, y + high + py, 0.12), NOUV, [0, -1, 0], trim, 0.55);
    f.q('wall', f.p(u, y + high + Y, -0.16), f.p(pu, y + high + py, -0.16), f.p(pu, y + high + py + 0.14, -0.16), f.p(u, y + high + Y + 0.14, -0.16), NOUV, [-f.nx, 0, -f.nz], trim, 0.85);
    f.q('wall', f.p(u, y + high, -0.16), f.p(pu, y + high, -0.16), f.p(pu, y + high + py, -0.16), f.p(u, y + high + Y, -0.16), NOUV, [-f.nx, 0, -f.nz], wall, 0.8);
    [pu, py] = [u, Y];
  }
  for (const u of [0.25, W - 0.25]) {
    const p = f.p(u, 0, -0.08);
    M4.compose(V3.set(p[0], y + high + 0.2, p[2]), QT.identity(), SC.set(0.17, 0.4, 0.17));
    B('wall').addGeometry(CYL, M4, trim);
  }
}

/** Tiled, its ridge along the street: the restored rows behind a parapet, the timber houses out over the footpath. */
function pitched(st, faces) {
  const { H, wall, trim, design, B, W, depth: D } = st;
  const f = faces[0].f;
  const over = design === 'timber' ? 1.05 : -0.2, y0 = design === 'timber' ? H - 0.35 : H + 0.1;
  const full = st.W, lone = (F) => (F && F.type !== 'party' ? 0.15 : 0);
  const eL = lone(faces[0].prev), eR = lone(faces[0].next), u0 = (f.W - full) / 2 - eL, u1 = u0 + full + eL + eR;
  const pitch = design === 'timber' ? 0.52 : 0.42, half = D / 2;
  const rise = (half + over) * pitch, yr = y0 + rise;
  const col = st.seed % 4 === 0 ? C('#c9c2b4') : C('#e8ddd2');
  const s = Math.hypot(half + over, rise), ny = (half + over) / s, no = rise / s;
  const t = 1.6, uw = (u1 - u0) / t, vh = s / t;
  f.q('tiles', f.p(u0, y0, over), f.p(u1, y0, over), f.p(u1, yr, -half), f.p(u0, yr, -half), [0, 0, uw, 0, uw, vh, 0, vh], [f.nx * no, ny, f.nz * no], col, 0.92, 0.92, 1, 1);
  f.q('tiles', f.p(u1, y0, -D - over), f.p(u0, y0, -D - over), f.p(u0, yr, -half), f.p(u1, yr, -half), [0, 0, uw, 0, uw, vh, 0, vh], [-f.nx * no, ny, -f.nz * no], col, 0.92, 0.92, 1, 1);
  // the ridge, the eaves' board, the underside of the overhang
  f.box('wall', u0, u1, yr - 0.08, yr + 0.12, -half - 0.16, -half + 0.16, C('#8e8375'), 'flrt');
  if (over > 0) {
    f.box('wall', u0, u1, y0 - 0.16, y0 + 0.02, over - 0.06, over, st.wood || trim, 'flrb', 0.9);
    f.q('wall', f.p(u0, y0 + over * pitch, 0), f.p(u1, y0 + over * pitch, 0), f.p(u1, y0 - 0.02, over), f.p(u0, y0 - 0.02, over), NOUV, [0, -1, 0], st.wood || trim, 0.4, 0.4, 0.62, 0.62);
    if (!st.lite) for (let u = u0 + 0.3; u < u1; u += 0.9) f.box('wall', u, u + 0.07, y0 + 0.02, y0 + 0.12, 0, over - 0.08, st.wood || trim, 'flrb', 0.7);
  }
  // the gable ends' walls
  for (const [u, d] of [[u0 + eL, -1], [u1 - eR, 1]]) {
    const n = [f.rx * d, 0, f.rz * d];
    const a = f.p(u, H, 0), b = f.p(u, H, -D), c = f.p(u, yr - 0.06, -half);
    if (d > 0) f.q('wall', a, b, c, c, NOUV, n, wall, 0.85);
    else f.q('wall', b, a, c, c, NOUV, n, wall, 0.85);
  }
  if (design === 'tidy') {
    // (behind its parapet)
    f.front('wall', 0, f.W, H, H + 0.8, 0, wall, 0.95, 1);
    f.top('wall', 0, f.W, -0.16, 0, H + 0.8, trim);
    f.q('wall', f.p(f.W, H, -0.16), f.p(0, H, -0.16), f.p(0, H + 0.8, -0.16), f.p(f.W, H + 0.8, -0.16), NOUV, [-f.nx, 0, -f.nz], wall, 0.8);
    f.box('wall', 0, f.W, H + 0.72, H + 0.84, -0.18, 0.08, C('#f7f4ea'), 'flrtb');
    for (const F of faces.slice(1)) if (F.type === 'corner' || F.type === 'side') F.f.front('wall', 0, F.f.W, H, H + 0.8, 0, wall, 0.95, 1), F.f.top('wall', 0, F.f.W, -0.16, 0, H + 0.8, trim);
  }
}

// ------------------------------------------------------------------ the houses behind

/** Every other building on the map: whole, plain, its windows painted; none where the first row stands. */
function behindRows(ctx) {
  const { world, track, geo, cb } = ctx;
  const mask = world.buildMask;
  // (the first row's own ground, marked now: what the map has there is that row)
  const row = new Set();
  const near = {};
  for (const b of ctx.built) {
    const n = Math.ceil(b.w / 1.5), m = Math.ceil(b.depth / 1.5);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      const p = b.front.p((i / n) * b.front.W, 0, -(j / m) * b.depth);
      row.add(Math.round(p[0] / 1.5) + ',' + Math.round(p[2] / 1.5));
    }
  }
  const inRow = (x, z) => row.has(Math.round(x / 1.5) + ',' + Math.round(z / 1.5));
  // (every roof up so far, its height: no two that meet lie on one plane, or they flicker through each other)
  const roofs = ctx.built.map((b) => [b.cx, b.cz, (b.w + b.depth) / 2, b.H]);
  const skip = ctx.skipBuildings || (() => false);
  // (does an outline come out before a front of the first row? Its corner stood in the shop's awning there)
  const before = (P, n, cx, cz, R) => {
    const F = ctx.built.filter((b) => Math.hypot(b.cx - cx, b.cz - cz) < R + (b.w + b.depth) / 2 + 5).map((b) => b.front);
    if (F.length) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, l = Math.hypot(P[j * 2] - P[i * 2], P[j * 2 + 1] - P[i * 2 + 1]), m = Math.max(1, Math.ceil(l / 0.7));
      for (let q = 0; q < m; q++) {
        const x = P[i * 2] + ((P[j * 2] - P[i * 2]) * q) / m, z = P[i * 2 + 1] + ((P[j * 2 + 1] - P[i * 2 + 1]) * q) / m;
        for (const f of F) {
          const o = (x - f.x) * f.nx + (z - f.z) * f.nz, u = (x - f.x) * f.rx + (z - f.z) * f.rz;
          if (o > 0.12 && o < 4 && u > -0.15 && u < f.W + 0.15) return true;
        }
      }
    }
    return false;
  };
  (geo.buildings || []).forEach((b, k) => {
    if (b.kind === 'roof' || skip(b, k)) return;
    const P = b.pts, n = P.length / 2;
    if (n < 3) return;
    let cx = 0, cz = 0, A = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      cx += P[i * 2] / n;
      cz += P[i * 2 + 1] / n;
      A += P[i * 2] * P[j * 2 + 1] - P[j * 2] * P[i * 2 + 1];
    }
    if (Math.abs(A) < 24) return;
    // how much of it the first row already covers, and none of it in the road
    let hit = inRow(cx, cz) ? 2 : 0, road = false;
    for (let i = 0; i < n; i++) {
      const x = P[i * 2] * 0.92 + cx * 0.08, z = P[i * 2 + 1] * 0.92 + cz * 0.08;
      if (inRow(x, z)) hit++;
      const q = world.trackGrid.nearest(P[i * 2], P[i * 2 + 1], near);
      if (q && q.dist < 40 && Math.abs(q.d) < Math.abs(track.warpD(q.i, CROSS.walkEnd)) - 0.1 && Math.abs(q.t) < 3) road = true;
    }
    if (hit > n * 0.34 || (ctx.taken.has(k) && hit) || road) return;
    // (the houses round the lap whole, further off their walls and roofs; past that nothing sees them)
    const dist = ctx.far(cx, cz);
    if (dist > (ctx.lite ? 190 : 300)) return;
    let R = 0;
    for (let i = 0; i < n; i++) R = Math.max(R, Math.hypot(P[i * 2] - cx, P[i * 2 + 1] - cz));
    if (dist < R + 24 && before(P, n, cx, cz, R)) return;
    const plain = dist > (ctx.lite ? 60 : 130);
    const r = mulberry32(k * 31 + 5);
    const area = Math.abs(A) / 2;
    const fl = b.levels > 0 ? b.levels : area > 900 ? 5 + Math.floor(r() * 6) : 3 + Math.floor(r() * 3);
    let H = 0.8 + fl * 3.3 + (k % 7) * 0.06;
    for (let q = 0; q < 12 && roofs.some(([x, z, r2, h]) => (Math.abs(h - H) < 0.035 || Math.abs(h - H - 0.7) < 0.035 || Math.abs(H - h - 0.7) < 0.035) && Math.hypot(x - cx, z - cz) < R + r2); q++) H += 0.047;
    roofs.push([cx, cz, R, H]);
    const col = pick(WALLS[r() < 0.5 ? 'trade' : 'old'], r).clone().multiplyScalar(0.86 + r() * 0.16);
    const ccw = A > 0 ? 1 : -1;
    const B = (key) => cb.get(cx, cz, key);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const p = [P[i * 2], P[i * 2 + 1]], v = [P[j * 2], P[j * 2 + 1]];
      const f = ccw > 0 ? new Face(v, p, B) : new Face(p, v, B);
      if (f.W < 0.3) continue;
      const w = Math.max(1, Math.round(f.W / 4)), off = Math.floor(r() * 4) / 4;
      if (f.W < 2.4) f.front('wall', 0, f.W, 0, H, 0, col, 0.75, 0.95);
      else f.front('bkFar', 0, f.W, 0, H, 0, col, 0.78, 1, [off, 0, off + w / 4, 0, off + w / 4, fl / 4, off, fl / 4]);
      f.front('wall', 0, f.W, H, H + 0.7, 0, col, 0.95, 1.04);
      if (plain) continue;
      f.q('wall', f.p(f.W, H - 0.1, -0.15), f.p(0, H - 0.1, -0.15), f.p(0, H + 0.7, -0.15), f.p(f.W, H + 0.7, -0.15), NOUV, [-f.nx, 0, -f.nz], col, 0.8);
      f.top('wall', 0, f.W, -0.15, 0, H + 0.7, col, 1);
    }
    // its roof, a tank and a stair's head on it
    const pts = [];
    for (let i = 0; i < n; i++) pts.push(new THREE.Vector2(P[i * 2], P[i * 2 + 1]));
    const F = new Face([P[0], P[1]], [P[2], P[3]], B);
    for (const [a, c, d] of THREE.ShapeUtils.triangulateShape(pts, [])) {
      const T = [a, c, d].map((v) => [pts[v].x, H, pts[v].y]);
      const s = (T[1][0] - T[0][0]) * (T[2][2] - T[0][2]) - (T[1][2] - T[0][2]) * (T[2][0] - T[0][0]);
      const [x, y, z] = s < 0 ? T : [T[0], T[2], T[1]];
      F.q('wall', x, y, z, z, NOUV, [0, 1, 0], ROOF, 0.82);
    }
    if (!plain && area > 60) {
      const w = Math.min(3, Math.sqrt(area) * 0.3), cy = Math.cos(F.ry), sy = Math.sin(F.ry);
      const over = (x, z, hx, hz) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([a, c]) => inPoly(P, x + a * hx * cy + c * hz * sy, z - a * hx * sy + c * hz * cy));
      if (over(cx, cz, w / 2 + 0.2, w * 0.6 + 0.2)) B('wall').box(cx, H + 1.2, cz, w, 2.4, w * 1.2, F.ry, col, { faces: '+x-x+y+z-z' });
      const x = cx + w * 1.4 * cy, z = cz - w * 1.4 * sy;
      if (over(x, z, 0.8, 0.8)) tank(B, x, H, z, 0.6, 1.5, F.ry, r() < 0.3 ? TANK_BLUE : TANK_STEEL);
    }
    mask?.markRect(cx, cz, 2, 2, 0, 1);
    world.occ.markPoint(cx, cz, 3);
    markPoly(world, P, n);
    if (dist < R + 40) stands(ctx, pts.map((v) => [v.x, v.y]), 0, H);
  });
}

/**
 * The side streets' own houses. The map has few of them drawn, the satellite view shows them solid:
 * shophouses along both sides of every street and lane, wherever nothing else stands, no street,
 * canal, park, temple or site is in the way. Built like the lap's within 60 m of it; past that
 * their floors are painted, only the shops' gates and awnings are not.
 */
function sideRows(ctx) {
  const { world, track, geo } = ctx;
  const L = track.layout, bb = L.cityBounds, M = 150;
  const near = {};
  const roads = (geo.roads || []).filter((r) => r.cls <= 4 && !r.tunnel && !r.bridge);
  // every street's own width, its footpaths with it; then each house as it is put up
  const taken = new Occupancy(bb.minX - M, bb.minZ - M, bb.maxX + M, bb.maxZ + M, 1);
  for (const r of roads) {
    const w = streetWidth(L, r) + 2 * SIDE_WALK, P = r.pts;
    for (let k = 0; k + 3 < P.length; k += 2) {
      const dx = P[k + 2] - P[k], dz = P[k + 3] - P[k + 1], l = Math.hypot(dx, dz);
      if (l > 0.1) taken.markRect(P[k] + dx / 2, P[k + 1] + dz / 2, w, l + w * 0.6, Math.atan2(dx, dz), 1);
    }
  }
  const wet = (geo.green || []).filter((g) => g.kind !== 'grass' || g.pts.length > 14).map((g) => {
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (let k = 0; k < g.pts.length; k += 2) {
      a = Math.min(a, g.pts[k]);
      b = Math.max(b, g.pts[k]);
      c = Math.min(c, g.pts[k + 1]);
      d = Math.max(d, g.pts[k + 1]);
    }
    return [a - 9, b + 9, c - 9, d + 9, g];
  });
  const inside = (P, x, z) => {
    let c = false;
    for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) if (P[i + 1] > z !== P[j + 1] > z && x < ((P[j] - P[i]) * (z - P[i + 1])) / (P[j + 1] - P[i + 1]) + P[i]) c = !c;
    return c;
  };
  const OPEN = { forecourt: 30, plaza: 22, temple: 62, site: 46, canal: 60, median: 30, circle: 40, hospital: 30, shrine: 34, hotelCourt: 34, hotelTower: 30, hotelTall: 24, hotelSlab: 26, mall: 40, office: 22, podium: 26, station: 20, grid: 22, sab: 18, rotunda: 26 };
  const free = (x, z) => {
    if (taken.get(x, z) || world.occ.get(x, z) >= 3 || world.buildMask?.get(x, z) === 1) return false;
    const q = world.trackGrid.nearest(x, z, near);
    if (q && q.dist < 70) {
      const d = Math.abs(q.d);
      if (d < Math.abs(track.warpD(q.i, CROSS.walkEnd)) + 1.2) return false;
      const k = ctx.openLots?.[q.d < 0 ? 'L' : 'R'][q.i];
      if (k && d < (OPEN[k] || 0) + 8) return false;
    }
    for (const [a, b, c, d, g] of wet) if (x > a && x < b && z > c && z < d) {
      if (inside(g.pts, x, z)) return false;
      if (g.kind === 'water') for (let k = 0; k < 8; k++) if (inside(g.pts, x + Math.cos(k * 0.785) * 8, z + Math.sin(k * 0.785) * 8)) return false;
    }
    return true;
  };
  const out = [];
  for (const [ri, road] of roads.entries()) {
    const P = road.pts, half = streetWidth(L, road) / 2;
    const cum = [0];
    for (let k = 2; k < P.length; k += 2) cum.push(cum[cum.length - 1] + Math.hypot(P[k] - P[k - 2], P[k + 1] - P[k - 1]));
    const T = cum[cum.length - 1];
    if (T < 12) continue;
    const pos = (s, off, sg) => {
      let k = 0;
      while (k < cum.length - 2 && cum[k + 1] < s) k++;
      const l = cum[k + 1] - cum[k] || 1, t = (s - cum[k]) / l;
      const tx = (P[k * 2 + 2] - P[k * 2]) / l, tz = (P[k * 2 + 3] - P[k * 2 + 1]) / l;
      // (sg 1: the right of the way the street is drawn)
      return { x: P[k * 2] + tx * l * t - tz * sg * off, z: P[k * 2 + 1] + tz * l * t + tx * sg * off, nx: tz * sg, nz: -tx * sg };
    };
    const off = half + SIDE_WALK + 0.15;
    for (const sg of [-1, 1]) {
      const r = mulberry32(ri * 17 + (sg > 0 ? 5 : 0));
      const n = Math.floor(T / 4);
      const ok = [];
      for (let b = 0; b < n; b++) {
        let g = true;
        for (const a of [0.4, 2, 3.6]) for (const d of [0.4, 3, 6, 9]) if (g) {
          const p = pos(b * 4 + a, off + d, sg);
          if (!free(p.x, p.z)) g = false;
        }
        ok.push(g);
      }
      for (let b = 0; b < n; ) {
        if (!ok[b]) {
          b++;
          continue;
        }
        let m = 1;
        const want = 3 + Math.floor(r() * 4);
        while (m < want && ok[b + m]) m++;
        if (m < 2) {
          b++;
          continue;
        }
        const a = pos(b * 4 + 0.02, off, sg), z = pos((b + m) * 4 - 0.02, off, sg);
        const dist = ctx.far((a.x + z.x) / 2, (a.z + z.z) / 2);
        if (dist < (ctx.lite ? 150 : 240)) {
          const kind = dist < 60 ? (track.zones[track.zoneIndex[ctx.far.i]].kind === 'trees' ? 'low' : r() < 0.5 ? 'trade' : 'old') : 'trade';
          const lot = { side: 'S', sg: 1, kind, ends: sg > 0 ? [z, a] : [a, z], len: m * 4, bays: m, floors: 3 + Math.floor(r() * 2.6), depth: 11, f: 0, reach: Math.min(1.1, SIDE_WALK - 0.5), seed: Math.floor(r() * 1e6), mapped: -1 };
          const h = dist < 60 ? shophouse(ctx, lot, null) : plainRow(ctx, lot);
          out.push(h);
          taken.markRect(h.cx, h.cz, h.w + 0.4, h.depth, h.ry, 1);
        }
        b += m;
      }
    }
  }
  return out;
}

/** A row past 60 m off the lap: a closed body, its floors painted, gates and awnings along the street. */
function plainRow(ctx, lot) {
  const { cb, bk } = ctx;
  const [l, r] = lot.ends;
  const rnd = mulberry32(lot.seed);
  const D = lot.depth, H = 4 + (lot.floors - 1) * 3.3;
  const bl = [l.x - l.nx * D, l.z - l.nz * D], br = [r.x - r.nx * D, r.z - r.nz * D];
  const cx = (l.x + r.x + bl[0] + br[0]) / 4, cz = (l.z + r.z + bl[1] + br[1]) / 4;
  const keep = {};
  const B = (key) => (keep[key] ||= cb.get(cx, cz, key));
  const col = pick(WALLS.trade, rnd).clone().multiplyScalar(0.9 + rnd() * 0.12);
  const f = new Face([l.x, l.z], [r.x, r.z], B);
  const n = lot.bays, m = lot.floors - 1, w = f.W / n, o = Math.floor(rnd() * 4) / 4;
  f.front('bkFar', 0, f.W, 4, H, 0, col, 0.85, 1, [o, 0, o + n / 4, 0, o + n / 4, m / 4, o, m / 4]);
  for (let k = 0; k < n; k++) f.cell(bk.items[pick(GATES, rnd)], k * w, (k + 1) * w, 0, 3.3, 0, WHITE, 0.8, 0.7);
  f.front('wall', 0, f.W, 3.3, 4, 0, col, 0.8);
  const it = bk.items[pick(AWNINGS, rnd)].uv;
  f.q('bk', f.p(0.1, 2.7, 1), f.p(f.W - 0.1, 2.7, 1), f.p(f.W - 0.1, 3.2, 0), f.p(0.1, 3.2, 0), [it[0], it[1], it[2], it[1], it[2], it[3], it[0], it[3]], [f.nx * 0.45, 0.89, f.nz * 0.45], WHITE);
  for (const [a, b] of [[[r.x, r.z], br], [bl, [l.x, l.z]]]) new Face(a, b, B).front('wall', 0, D, 0, H + 0.6, 0, col, 0.72, 0.92);
  new Face(br, bl, B).front('bkFar', 0, f.W, 0, H, 0, col, 0.8, 0.95, [o, 0, o + n / 4, 0, o + n / 4, lot.floors / 4, o, lot.floors / 4]);
  f.front('wall', 0, f.W, H, H + 0.6, 0, col, 1);
  f.q('wall', [l.x, H, l.z], [r.x, H, r.z], [br[0], H, br[1]], [bl[0], H, bl[1]], NOUV, [0, 1, 0], ROOF, 0.85);
  return { cx, cz, w: f.W, depth: D, ry: f.ry, H };
}

/** Is (x, z) in the ring P (flat x, z)? */
function inPoly(P, x, z) {
  let c = false;
  for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) if (P[i + 1] > z !== P[j + 1] > z && x < ((P[j] - P[i]) * (z - P[i + 1])) / (P[j + 1] - P[i + 1]) + P[i]) c = !c;
  return c;
}

/** A map outline into the two masks: nothing else is put there. */
function markPoly(world, P, n) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    x0 = Math.min(x0, P[i * 2]);
    x1 = Math.max(x1, P[i * 2]);
    z0 = Math.min(z0, P[i * 2 + 1]);
    z1 = Math.max(z1, P[i * 2 + 1]);
  }
  for (let x = x0; x <= x1; x += 1) for (let z = z0; z <= z1; z += 1) {
    let c = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = P[i * 2], az = P[i * 2 + 1], bx = P[j * 2], bz = P[j * 2 + 1];
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) c = !c;
    }
    if (!c) continue;
    world.occ.markPoint(x, z, 3);
    world.buildMask?.markPoint(x, z, 1);
  }
}

/** The kit, for the buildings put up one by one (bangkokMarks.js). */
export const KIT = { NOUV, WALLS, ACCENT, CONC, STEEL, PIPE, ROOF, ROOMS, GATES, AWNINGS, FLOOR_Y, pick, choose, cellUv, windowCell, stateOf, unit, pots, sunk, room, ground, roof, markPoly, UP: { balcony, band, crate, arch, fins, clad, ribbon, stucco, timber } };
