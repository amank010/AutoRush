import * as THREE from 'three';
import { makeCanvas, canvasTexture, mulberry32 } from './textures.js';
import { paintWorld, RAMP_SOFT } from './materials.js';
import { CROSS } from '../track/roadMesh.js';
import { C, COL, plotAt, roof, tank, ownRooms, punched } from './gurugramKit.js';
import { rooms } from './gurugramNight.js';
import { BEHIND } from './cityPlan.js';

/**
 * The town behind the front rows (gurugramMap.js, delhiMap.js): every building where the map has it, turned as it
 * stands, whole from every side, but plain: its walls one repeating picture of floors and windows, a
 * parapet, a stair head and its water tanks on the roof. They fill the gaps between the towers and
 * the skyline in the haze.
 */
const T = {};
/** W by H px, its light in a second canvas; draw(g, e, r) paints both. */
function facade(key, seed, draw, lite) {
  const id = key + (lite ? 'L' : '');
  if (T[id]) return T[id];
  const S = lite ? 512 : 1024, c = makeCanvas(S, S), n = makeCanvas(S >> 1, S >> 1), g = c.getContext('2d'), e = n.getContext('2d');
  e.fillStyle = '#000';
  e.fillRect(0, 0, S, S);
  g.scale(S / 1024, S / 1024);
  e.scale(S / 2048, S / 2048);
  draw(g, e, mulberry32(seed));
  return (T[id] = { map: canvasTexture(c, { repeat: true, aniso: 8 }), emissive: canvasTexture(n, { repeat: true, aniso: 4 }) });
}
const R = (g, x, y, w, h, f) => {
  g.fillStyle = f;
  g.fillRect(x, y, w, h);
};
/** Glass: the sky low in it, a room dark behind, a blind half down here and there. All of them lit in the second picture, in greys: which are, and in what light, is the shader's (rooms). */
function pane(g, e, x, y, w, h, r, { frame = '#5d6468', tone = [92, 116, 128] } = {}) {
  const k = 0.72 + r() * 0.5, l = g.createLinearGradient(x, y, x + w * 0.4, y + h);
  l.addColorStop(0, `rgb(${tone[0] * k * 1.45},${tone[1] * k * 1.45},${tone[2] * k * 1.45})`);
  l.addColorStop(0.5, `rgb(${tone[0] * k},${tone[1] * k},${tone[2] * k})`);
  l.addColorStop(1, `rgb(${tone[0] * k * 0.55},${tone[1] * k * 0.58},${tone[2] * k * 0.6})`);
  R(g, x, y, w, h, l);
  if (r() < 0.36) R(g, x, y, w, h * (0.2 + r() * 0.6), `rgba(${214 + r() * 30},${204 + r() * 26},${180 + r() * 30},0.62)`);
  const v = 118 + r() * 90, m = e.createLinearGradient(0, y, 0, y + h), grey = (k) => `rgb(${v * k},${v * k},${v * k})`;
  m.addColorStop(0, grey(1.2));
  m.addColorStop(0.4, grey(1));
  m.addColorStop(0.44, grey(0.66));
  m.addColorStop(1, grey(0.4));
  R(e, x, y, w, h, m);
  if (r() < 0.3) R(e, x, y + h * 0.7, w, h * 0.3, grey(0.16)); // (a cupboard, a bed's head)
  g.strokeStyle = frame;
  g.lineWidth = 5;
  g.strokeRect(x, y, w, h);
}
/** Offices: four floors of glass bands between their spandrels, four bays; 12 m by 15.2. */
const office = (lite) => facade('office', 61, (g, e, r) => {
  R(g, 0, 0, 1024, 1024, '#e9e7e1');
  for (let f = 0; f < 4; f++) {
    const y = f * 256;
    for (let b = 0; b < 8; b++) {
      const v = 226 + r() * 18;
      R(g, b * 128 + 1.5, y + 158, 125, 96, `rgb(${v},${v - 2},${v - 7})`);
      pane(g, e, b * 128 + 4, y + 8, 120, 146, r);
      R(g, b * 128 - 4, y, 8, 256, b % 2 ? '#8e9498' : '#c9c8c2');
    }
    R(g, 0, y + 154, 1024, 5, '#77797a');
    R(g, 0, y + 159, 1024, 4, 'rgba(255,255,255,0.6)');
    R(g, 0, y, 1024, 9, 'rgba(24,28,32,0.42)'); // (the shade under the band above)
  }
  for (let k = 0; k < 60; k++) R(g, r() * 1024, r() * 1024, 2 + r() * 5, 40 + r() * 170, `rgba(92,84,70,${0.03 + r() * 0.07})`);
}, lite);
/** Flats and builders' floors: windows under their sunshades, balconies with their rails and washing, AC units; 13.6 m by 12.4. */
const flats = (lite) => facade('flats', 73, (g, e, r) => {
  R(g, 0, 0, 1024, 1024, '#ece7dc');
  for (let k = 0; k < 240; k++) R(g, r() * 1024, r() * 1024, 20 + r() * 90, 14 + r() * 60, `rgba(${r() < 0.5 ? '120,106,84' : '255,250,238'},${r() * 0.05})`);
  const W = 256;
  for (let f = 0; f < 4; f++) {
    const y = f * W;
    R(g, 0, y + 246, 1024, 10, '#cfc7b8');
    R(g, 0, y, 1024, 5, 'rgba(60,50,38,0.35)');
    for (let b = 0; b < 4; b++) {
      const x = b * W;
      if ((b + (f > 1 ? 0 : 0)) % 2 === 0) {
        // a balcony set back in shade, its door, its rail, sometimes washing
        R(g, x + 22, y + 18, 204, 222, '#6d675d');
        const l = g.createLinearGradient(0, y + 18, 0, y + 150);
        l.addColorStop(0, 'rgba(18,15,12,0.72)');
        l.addColorStop(1, 'rgba(18,15,12,0.2)');
        R(g, x + 22, y + 18, 204, 222, l);
        pane(g, e, x + 48, y + 52, 74, 186, r, { frame: '#d8d4ca' });
        pane(g, e, x + 124, y + 52, 74, 186, r, { frame: '#d8d4ca' });
        if (r() < 0.55) for (let q = x + 34, m = 0; q < x + 200 && m < 6; m++) {
          const w = 16 + r() * 18;
          R(g, q, y + 116, w, 44 + r() * 40, ['#b8483c', '#e6e2d6', '#3a6aa0', '#c79a3c', '#5a8a62', '#7e4a86'][Math.floor(r() * 6)]);
          q += w + 4 + r() * 18;
        }
        const glass = f % 2 === 0;
        R(g, x + 14, y + 172, 220, 74, glass ? 'rgba(150,186,194,0.72)' : 'rgba(0,0,0,0)');
        if (!glass) for (let q = 0; q < 24; q++) R(g, x + 16 + q * 9.4, y + 174, 3, 70, '#3b3f42');
        R(g, x + 12, y + 168, 224, 7, '#4a4f52');
        R(g, x + 12, y + 240, 224, 14, '#d9d2c4');
      } else {
        const n = r() < 0.5 ? 1 : 2;
        for (let q = 0; q < n; q++) {
          const w = n === 1 ? 128 : 84, X = x + (n === 1 ? 62 : 26 + q * 116);
          R(g, X - 10, y + 52, w + 20, 9, '#d3ccbd');
          R(g, X - 10, y + 61, w + 20, 12, 'rgba(40,32,24,0.4)');
          pane(g, e, X, y + 66, w, 112, r, { frame: r() < 0.5 ? '#e4e0d6' : '#6b5646' });
          R(g, X + w / 2 - 2, y + 66, 4, 112, '#d8d4ca');
          R(g, X - 6, y + 178, w + 12, 8, '#d9d2c4');
          R(g, X + 4, y + 186, w - 8, 34, 'rgba(90,76,58,0.12)');
        }
        if (r() < 0.6) {
          const X = x + 92 + r() * 40, Y = y + 196;
          R(g, X, Y, 58, 40, '#d6d5ce');
          R(g, X + 4, Y + 4, 36, 32, '#8f9290');
          R(g, X, Y + 40, 58, 7, 'rgba(40,32,24,0.4)');
        }
      }
    }
  }
  for (let k = 0; k < 46; k++) R(g, r() * 1024, r() * 1024, 2 + r() * 6, 50 + r() * 190, `rgba(96,82,62,${0.04 + r() * 0.09})`);
}, lite);

/** Delhi's ministries and old offices: buff plaster between stone bands, steel windows in pairs under a sunshade, a cooler or an air conditioner in some; four floors, eight bays, 13.2 m by 15.2. */
const ministry = (lite) => facade('ministry', 67, (g, e, r) => {
  R(g, 0, 0, 1024, 1024, '#efe4ca');
  for (let k = 0; k < 220; k++) R(g, r() * 1024, r() * 1024, 20 + r() * 90, 14 + r() * 60, `rgba(${r() < 0.5 ? '124,96,66' : '255,248,230'},${r() * 0.05})`);
  for (let f = 0; f < 4; f++) {
    const y = f * 256;
    R(g, 0, y + 30, 1024, 15, '#f3ead4');
    R(g, 0, y + 45, 1024, 20, 'rgba(48,34,22,0.42)'); // (the shade under the sunshade)
    R(g, 0, y + 246, 1024, 10, '#b98468');
    for (let b = 0; b < 8; b++) {
      const x = b * 128;
      pane(g, e, x + 15, y + 66, 98, 116, r, { frame: '#d6cfba', tone: [84, 100, 104] });
      for (const q of [1, 2]) R(g, x + 15 + (98 * q) / 3 - 2, y + 66, 4, 116, '#d6cfba');
      R(g, x + 15, y + 92, 98, 4, '#d6cfba');
      R(g, x + 9, y + 182, 110, 8, '#d9caa8');
      const m = r();
      if (m < 0.24) {
        R(g, x + 52, y + 142, 44, 40, '#d5d3ca');
        for (let q = 0; q < 5; q++) R(g, x + 56, y + 147 + q * 7, 30, 3, '#8a8a84');
      } else if (m < 0.36) {
        R(g, x + 24, y + 128, 56, 60, '#97a6aa');
        R(g, x + 30, y + 134, 44, 46, '#a38b58');
      }
      if (b % 2 === 0) R(g, x - 5, y + 65, 10, 181, '#e3d4b2');
    }
  }
  for (let k = 0; k < 52; k++) R(g, r() * 1024, r() * 1024, 2 + r() * 6, 50 + r() * 190, `rgba(92,70,48,${0.04 + r() * 0.08})`);
}, lite);

const PAINTS = ['#e9d9b8', '#efe6d2', '#dcc3a0', '#e6cdb4', '#d9d6cc', '#e3b99a', '#cfd6d2', '#efe0c4', '#d8b48c', '#e8e2d6'].map(C);
const CLAD = ['#e2dfd6', '#d2c3a6', '#c9cfd2', '#dcd6ca', '#b9a58a', '#e6e4de', '#c08a68'].map(C);
const GOV = ['#f1e6cc', '#e6d2ae', '#efe6d6', '#dcc6a2', '#f3ead8', '#e0b99c', '#e8dcc4'].map(C), CHALK = C('#efece2');
const GLASSY = ['#86aebb', '#7c868a', '#a9c9ce', '#5f8fa6', '#86b39d'].map(C);

export function raiseBack(ctx) {
  const list = BEHIND[ctx.track.layout.id] || [];
  if (!list.length) return;
  const { world, lite } = ctx, delhi = !ctx.track.layout.gurugram;
  const toon = (t, glow) => {
    const m = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, map: t.map, emissiveMap: t.emissive, emissive: 0xffffff }), { paint: 0.18, grime: 0.4 });
    m.userData.glowK = glow;
    (world.windowMats ||= []).push(m);
    return m;
  };
  ctx.mats.bko = rooms(toon(delhi ? ministry(lite) : office(lite), 1.0), { cols: 8, rows: 4, key: 'O', ...(delhi ? { bay: 1, whole: 0.05, some: 0.9, of: 0.12 } : {}) });
  // (homes: a room here and there, warm mostly)
  ctx.mats.bkf = rooms(toon(flats(lite), 1.0), { cols: 4, rows: 4, bay: 1, whole: 0, some: 1, of: 0.36, warm: 0.55, key: 'F' });
  let n = 0;
  list.forEach(([x, z, w, d, deg, floors, kind], k) => {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), rnd = mulberry32(k * 97 + 11);
    // which of its four sides looks at the lap
    const sides = [[-s, c, w, d], [s, -c, w, d], [c, s, d, w], [-c, -s, d, w]].map(([nx, nz, W, D]) => ({ nx, nz, W, D, far: ctx.far(x + (nx * D) / 2, z + (nz * D) / 2) }));
    const F = sides.reduce((p, q) => (q.far < p.far - 0.5 ? q : p));
    if (F.far < CROSS.walkEnd + 9) return;
    const S = kind === 0 ? 3.8 : kind === 3 ? 4.6 : 3.1, h = floors * S + (kind === 2 ? 0 : kind === 3 ? 0.5 : 1.2);
    // (a little smaller, or to one side, if something in front takes its corner)
    let st = null;
    for (const [m, o] of [[1, 0], [0.86, 0], [0.86, -5], [0.72, 0], [0.72, -7]]) {
      const W = Math.max(kind === 2 ? 10 : 13, F.W * m), D = Math.max(kind === 2 ? 10 : 12, F.D * m);
      st = plotAt(ctx, x + F.nx * (D / 2 + o), z + F.nz * (D / 2 + o), F.nx, F.nz, { w: W, d: D, h, seed: k + 400, m: 1 });
      if (st) break;
    }
    if (!st) return;
    n++;
    st.kind = 'back';
    st.back = true;
    ctx.built.push(st);
    const W0 = st.w0, tall = floors > 9;
    if (kind === 3) {
      // (a bungalow of Lutyens' Delhi in its garden: white, tall windows under their sunshades)
      punched(W0, 0, W0.W, 0, floors, S, { every: 4.6, ww: 1.75, h: 2.3, sill: 1.1, col: CHALK, item: (i) => ['w_lut', 'w_lut3', 'w_lut', 'w_lut2'][(i + k) % 4], hood: 0.5, hoodCol: CHALK });
      W0.band('wall', 0, W0.W, h - 0.3, h - 0.1, 0, 0.5, CHALK, 'ftb');
    } else if (kind === 0 && rnd() < (delhi ? 0.1 : 0.42)) {
      // mirror glass between two stone cores, a white edge at every third floor
      const t = GLASSY[Math.floor(rnd() * GLASSY.length)], y0 = 4.4;
      W0.wall('flood', 0, W0.W, 0, y0, 0, COL.grey, 0.7, 0.86);
      W0.wall('curtain', 0, W0.W, y0, h, 0, t, 0.84, 1, { tile: [10.8, 11.4], from: y0 });
      for (let y = y0; y < h - 1; y += S * 3) W0.band('flood', 0, W0.W, y - 0.25, y + 0.25, 0, 0.22, COL.white, 'ft');
    } else if (kind === 0) W0.wall('bko', 0, W0.W, 0, h, 0, (delhi ? GOV : CLAD)[Math.floor(rnd() * 7)], 0.86, 1, { tile: [delhi ? 13.2 : 12, 15.2] });
    else {
      const col = PAINTS[Math.floor(rnd() * PAINTS.length)];
      W0.wall('bkf', 0, W0.W, 0, h, 0, col, 0.84, 1, { tile: [13.6, 12.4] });
      if (tall && !lite) for (const u of [0.12, 0.5, 0.88]) W0.band('wall', W0.runs[0][0] + (W0.runs[0][1] - W0.runs[0][0]) * u - 0.7, W0.runs[0][0] + (W0.runs[0][1] - W0.runs[0][0]) * u + 0.7, 0, h + 1.6, 0, 0.9, C(['#b07a52', '#a9643f', '#8d7a62'][k % 3]), 'flrt');
    }
    st.lod = Math.max(st.lod, 1);
    roof(W0, h, { h: kind === 3 ? 0.6 : 1, col: kind === 0 ? COL.off : kind === 3 ? CHALK : COL.cream, key: kind === 0 ? 'flood' : 'wall', plant: kind !== 3 && Math.min(st.w, st.d) > 13 ? 1 : 0, tanks: 0 });
    // (its water tanks, black ones mostly)
    if (kind) for (let q = 0; q < (kind === 1 ? 3 : 2); q++) tank(st, (rnd() - 0.5) * st.w * 0.6, h, -st.d * (0.2 + rnd() * 0.6), rnd() < 0.75);
    ownRooms(st);
  });
  ctx.backCount = n;
}
