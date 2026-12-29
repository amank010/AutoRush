import * as THREE from 'three';
import { makeCanvas, canvasTexture, mulberry32 } from './textures.js';
import { ON_TOP, paintWorld, RAMP_SOFT, setWallDetail } from './materials.js';
import { flooded, mirror, curtainTexture, hedgeTexture, stoneTexture } from './bangkokMats.js';
import { glassy } from './bangkokFronts.js';
import { gurugramSheet } from './gurugramSheet.js';
import { delhiSheet } from './delhiSheet.js';
import { rooms, uplit, litPanes } from './gurugramNight.js';

/** Clipped hedge: Delhi's landmarks (delhi.js, cpReal.js) have it too. */
export const clipped = (world) => (world.mats.hedge ||= paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, map: hedgeTexture() }), { paint: 0.3, grime: 0 }));

/**
 * What Gurugram and Delhi are built of (world/gurugram.js), by builder key:
 *  - curtain: mirror glass, the sky in it, in the building's own tint (the vertex colour);
 *  - stone: cladding in slabs; panel: aluminium sheet in big squares; flood: painted steel and
 *    concrete, lit from the ground at night; wall: plaster, stained by the rains; brick;
 *  - gg: the painted sheet (gurugramSheet.js, delhiSheet.js): shops' rooms, shutters, windows, boards, posters;
 *    ggCut: its cut-out pieces (letters, rails, washing); neon: its boards that light up;
 *  - hedge, sprig, bloom: clipped leaves, a few sprays of bougainvillea in them, the lot; lawn, dust, tar, setts: the ground;
 *  - lamp: whatever is a light.
 */
export function gurugramMaterials(ctx) {
  const { world, mats } = ctx, lite = world.lite;
  const { id, gurugram } = ctx.track.layout, S = (ctx.sheet = gurugram ? gurugramSheet(lite) : delhiSheet(lite, id === 'redfort' || id === 'cp'));
  const toon = (p, fx) => paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, ...p }), fx);
  const c = curtainTexture();
  mats.curtain = rooms(mirror(toon({ map: c.map, emissive: 0xffffff, ...(lite ? { emissiveMap: litPanes() } : {}) }, { paint: 0.1, grime: 0.1 }), { kind: 'pane', lite, grey: 0.55 }), { deep: !lite, key: 'G' });
  mats.stone = uplit(toon({ map: stoneTexture(), emissive: 0xffffff }, { paint: 0.2, grime: 0.45 }));
  mats.panel = uplit(toon({ map: panelTexture(), emissive: 0xffffff }, { paint: 0.12, grime: 0.3 }));
  mats.flood = uplit(toon({ emissive: 0xffffff }, { paint: 0.22, grime: 0.3 }));
  mats.wall = uplit(toon({ emissive: 0xffffff }, { paint: 0.4, grime: 0.7 }));
  mats.brick = uplit(toon({ map: brickTexture(), emissive: 0xffffff }, { paint: 0.3, grime: 0.6 }));
  mats.gg = toon({ map: S.map, emissiveMap: S.emissive, emissive: 0xffffff, ...ON_TOP }, { paint: 0.14, grime: 0.32 });
  if (!lite) glassy(mats.gg);
  mats.ggCut = toon({ map: S.map, emissiveMap: S.emissive, emissive: 0xffffff, alphaTest: 0.42, side: THREE.DoubleSide, ...ON_TOP }, { paint: 0.14, grime: 0.2 });
  mats.hedge = clipped(world);
  mats.bloom = toon({ map: bloomTexture() }, { paint: 0.3, grime: 0 });
  mats.sprig = toon({ map: bloomTexture(17) }, { paint: 0.3, grime: 0 });
  mats.lamp = flooded(toon({ emissive: 0xffffff }, { paint: 0, grime: 0 }), 'Lamp');
  const flat = (p, fx = {}) => toon(p, { paint: 0.35, grime: 0.25, road: true, ...fx });
  mats.lawn = flat({ map: lawnTexture() }, { grime: 0 });
  mats.dust = flat({ map: dustTexture() });
  mats.tar = flat({ map: tarTexture() });
  mats.setts = flat({ map: settsTexture() });
  if (ctx.hq) {
    const W = ctx.hq.walls;
    setWallDetail(mats.stone, W.concrete_wall_004, 0.3, { tile: 3 });
    setWallDetail(mats.flood, W.concrete_wall_004, 0.22, { tile: 2 });
    setWallDetail(mats.wall, W.concrete_wall_007, 0.55, { tile: 3.2 });
    setWallDetail(mats.tar, W.asphalt_02, 0.7, { tile: 4 });
    setWallDetail(mats.dust, W.concrete_floor_damaged_01, 0.4, { tile: 5 });
  }
  // (their light follows the time of day: World.applyPreset)
  const glow = { curtain: 0.62, stone: 0.2, panel: 0.22, flood: 0.24, wall: 0.16, brick: 0.16, gg: 1.05, ggCut: 1.1, lamp: 1.3 };
  for (const [k, v] of Object.entries(glow)) {
    mats[k].userData.glowK = v;
    (world.windowMats ||= []).push(mats[k]);
  }
  ctx.shadowKeys = ['curtain', 'bko', 'bkf', 'stone', 'panel', 'flood', 'wall', 'brick', 'gg', 'hedge', 'sprig', 'bloom', 'plain', 'metal', 'stucco', 'concrete'];
}

let PANEL = null;
/** Aluminium composite sheet: squares 1.2 m, a dark joint, each a hair off its neighbour; 4.8 m to a repeat. */
function panelTexture() {
  if (PANEL) return PANEL;
  const S = 512, n = 4, q = S / n, c = makeCanvas(S, S), g = c.getContext('2d'), r = mulberry32(23);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const v = 232 + r() * 18, l = g.createLinearGradient(i * q, j * q, (i + 1) * q, (j + 1) * q);
    l.addColorStop(0, `rgb(${v + 5},${v + 5},${v + 6})`);
    l.addColorStop(1, `rgb(${v - 9},${v - 8},${v - 6})`);
    g.fillStyle = l;
    g.fillRect(i * q, j * q, q, q);
  }
  g.fillStyle = 'rgba(52,56,60,0.62)';
  for (let i = 0; i < n; i++) {
    g.fillRect(i * q, 0, 2, S);
    g.fillRect(0, i * q, S, 2);
  }
  g.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < n; i++) {
    g.fillRect(i * q + 2, 0, 1.2, S);
    g.fillRect(0, i * q + 2, S, 1.2);
  }
  return (PANEL = canvasTexture(c, { repeat: true, aniso: 8 }));
}

let BRICK = null;
/** Bare brick between its mortar, as the backs and sides of the market houses are left; 1.84 m to a repeat. */
function brickTexture() {
  if (BRICK) return BRICK;
  const S = 512, c = makeCanvas(S, S), g = c.getContext('2d'), r = mulberry32(88), n = 16, m = 8, h = S / n, w = S / m;
  g.fillStyle = '#8f8576';
  g.fillRect(0, 0, S, S);
  for (let j = 0; j < n; j++) for (let i = -1; i < m; i++) {
    const v = 0.78 + r() * 0.36, x = i * w + (j % 2 ? w / 2 : 0);
    g.fillStyle = `rgb(${(158 * v) | 0},${(84 * v) | 0},${(60 * v) | 0})`;
    g.fillRect(x + 1.5, j * h + 1.5, w - 3, h - 3);
    if (i === -1) g.fillRect(x + S + 1.5, j * h + 1.5, w - 3, h - 3);
    g.fillStyle = 'rgba(40,20,12,0.28)';
    g.fillRect(x + 1.5, j * h + h - 5, w - 3, 3);
  }
  return (BRICK = canvasTexture(c, { repeat: true, aniso: 8 }));
}

const BLOOMS = {};
/** Bougainvillea: a hedge half hidden by its magenta bracts, in sprays (n: how many; a few of them, or the lot); 1.6 m to a tile. */
function bloomTexture(n0 = 74) {
  if (BLOOMS[n0]) return BLOOMS[n0];
  const S = 512, c = makeCanvas(S, S), g = c.getContext('2d'), r = mulberry32(5150);
  g.drawImage(hedgeTexture().image, 0, 0, S, S);
  const TONE = ['#b3185e', '#cf2f78', '#dd4a8c', '#e76ba3', '#a01450', '#d63a3f'];
  for (let k = 0; k < n0; k++) {
    // (a spray: bracts crowded round a point, thinning out)
    const X = r() * S, Y = r() * S, q = 14 + r() * 34, n = 10 + r() * 26;
    for (let j = 0; j < n; j++) {
      const a = r() * Math.PI * 2, d = q * Math.sqrt(r()) * 1.2, w = 3.4 + r() * 3.4;
      const x = X + Math.cos(a) * d, y = Y + Math.sin(a) * d * 0.8;
      g.fillStyle = TONE[Math.floor(r() * TONE.length)];
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        if (x + ox < -9 || x + ox > S + 9 || y + oy < -9 || y + oy > S + 9) continue;
        g.beginPath();
        for (let t = 0; t < 3; t++) {
          const b = a + (t * Math.PI * 2) / 3;
          g.ellipse(x + ox + Math.cos(b) * w * 0.55, y + oy + Math.sin(b) * w * 0.55, w * 0.7, w * 0.42, b, 0, Math.PI * 2);
        }
        g.fill();
      }
    }
  }
  return (BLOOMS[n0] = canvasTexture(c, { repeat: true, aniso: 8 }));
}

/** A patch of ground: base, blotches in tones, flecks, wrapped at its edges. */
function ground(S, seed, base, tones, flecks, more = null) {
  const c = makeCanvas(S, S), g = c.getContext('2d'), r = mulberry32(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  for (let k = 0; k < 90; k++) {
    const x = r() * S, y = r() * S, q = 16 + r() * 74, t = tones[Math.floor(r() * tones.length)], a = 0.05 + r() * 0.16;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const X = x + ox, Y = y + oy;
      if (X + q < 0 || X - q > S || Y + q < 0 || Y - q > S) continue;
      const l = g.createRadialGradient(X, Y, 0, X, Y, q);
      l.addColorStop(0, `rgba(${t},${a})`);
      l.addColorStop(1, `rgba(${t},0)`);
      g.fillStyle = l;
      g.fillRect(X - q, Y - q, q * 2, q * 2);
    }
  }
  for (const [n, t, s0, s1, a0, a1] of flecks) for (let k = 0; k < n; k++) {
    g.fillStyle = `rgba(${t[Math.floor(r() * t.length)]},${a0 + r() * (a1 - a0)})`;
    const s = s0 + r() * (s1 - s0);
    g.fillRect(r() * S, r() * S, s, s * (0.6 + r() * 0.9));
  }
  more?.(g, r, S);
  return canvasTexture(c, { repeat: true, aniso: 8 });
}
const T = {};
/** The verge: pale sandy soil, tyre-packed, gravel, dry grass at its edges; 5 m to a tile. */
const dustTexture = () => (T.dust ||= ground(512, 41, '#b59c7a', ['214,192,156', '148,122,90', '170,144,110', '126,104,78'], [[2600, ['112,92,68', '224,206,176', '92,78,60'], 0.8, 2.6, 0.1, 0.4], [260, ['196,190,178', '120,112,102', '162,150,134'], 2, 5, 0.4, 0.85]], (g, r, S) => {
  for (let k = 0; k < 240; k++) {
    const x = r() * S, y = r() * S, a = r() * 6.3, l = 4 + r() * 9;
    g.strokeStyle = `rgba(${r() < 0.5 ? '132,128,66' : '96,104,52'},${0.25 + r() * 0.4})`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
}));
/** A lawn, mown, worn thin in places; 4 m to a tile. */
const lawnTexture = () => (T.lawn ||= ground(512, 52, '#5e7a37', ['92,118,52', '66,92,40', '122,128,66', '54,78,34'], [[7000, ['112,142,62', '58,84,34', '136,150,78', '44,66,28'], 0.8, 2.6, 0.15, 0.5]]));
/** Old asphalt: a service lane's, a petrol pump's; 6 m to a tile. */
const tarTexture = () => (T.tar ||= ground(512, 63, '#6d6b69', ['88,86,84', '58,57,56', '120,114,104', '74,72,70'], [[5200, ['128,126,122', '44,43,43', '96,94,92'], 0.7, 2.2, 0.12, 0.42]], (g, r, S) => {
  for (let k = 0; k < 7; k++) {
    let x = r() * S, y = r() * S, a = r() * 6.3;
    g.strokeStyle = 'rgba(38,37,37,0.55)';
    g.lineWidth = 1.1;
    g.beginPath();
    g.moveTo(x, y);
    for (let j = 0; j < 12; j++) {
      a += (r() - 0.5) * 1.1;
      x += Math.cos(a) * 16;
      y += Math.sin(a) * 16;
      g.lineTo(x, y);
    }
    g.stroke();
  }
}));
/** Interlocking concrete pavers, grey with a dull red band, sand in the joints; 2.4 m to a tile. */
const settsTexture = () => (T.setts ||= (() => {
  const S = 512, c = makeCanvas(S, S), g = c.getContext('2d'), r = mulberry32(74), n = 24, h = S / n, w = h * 2;
  g.fillStyle = '#83786a';
  g.fillRect(0, 0, S, S);
  for (let j = 0; j < n; j++) for (let i = -1; i < n / 2; i++) {
    const v = 0.84 + r() * 0.26, red = j % 12 < 3, x = i * w + (j % 2 ? h : 0), k = red ? [158, 96, 78] : [158, 155, 148];
    g.fillStyle = `rgb(${(k[0] * v) | 0},${(k[1] * v) | 0},${(k[2] * v) | 0})`;
    g.fillRect(x + 1, j * h + 1, w - 2, h - 2);
    if (i === -1) g.fillRect(x + S + 1, j * h + 1, w - 2, h - 2);
  }
  for (let k = 0; k < 1500; k++) {
    g.fillStyle = r() < 0.6 ? `rgba(60,52,42,${r() * 0.2})` : `rgba(226,214,190,${r() * 0.2})`;
    g.fillRect(r() * S, r() * S, 1 + r() * 3, 1 + r() * 3);
  }
  return canvasTexture(c, { repeat: true, aniso: 8 });
})());
