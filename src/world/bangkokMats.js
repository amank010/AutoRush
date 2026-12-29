import * as THREE from 'three';
import { makeCanvas, canvasTexture, mulberry32 } from './textures.js';
import { paintWorld, RAMP_SOFT, setWallDetail, WORLD_FX } from './materials.js';
import { ornamentSheet } from './bangkokOrnament.js';

/**
 * What Yaowarat's big buildings, gates and temples are made of (world/bangkokMarks.js):
 *  - curtain: mirror glass in a frame of metal, every pane set a hair differently, so what it
 *    mirrors breaks up from pane to pane (tinted by the vertex colour);
 *  - gold: leaf on carved plaster, the sky in it;
 *  - flood: painted things lit from below at night (gates, temples, billboards); orn the same,
 *    painted from the ornament sheet; ornCut its cut-out pieces;
 *  - glaze: round glazed roof tile, 2 m to a tile; shingle: a temple's flat ones;
 *  - stone: cladding in slabs, their joints;
 *  - lamp: whatever is a light: its own colour, bright once it is dark.
 */
export function markMaterials(ctx) {
  const { world, mats } = ctx;
  const lite = world.lite;
  const O = (ctx.orn = ornamentSheet(lite));
  const toon = (p, fx) => paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, ...p }), fx);
  const c = curtainTexture();
  mats.curtain = mirror(toon({ map: c.map, emissiveMap: c.emissive, emissive: 0xffffff }, { paint: 0.12, grime: 0.12 }), { kind: 'pane', lite });
  mats.gold = mirror(flooded(toon({ emissive: 0xffffff }, { paint: 0.18, grime: 0.12 }), 'Gold'), { kind: 'gold', lite });
  mats.flood = flooded(toon({ emissive: 0xffffff }, { paint: 0.3, grime: 0.35 }), 'Flood');
  mats.orn = flooded(toon({ map: O.map, emissive: 0xffffff }, { paint: 0.16, grime: 0.22 }), 'Flood');
  mats.ornCut = flooded(toon({ map: O.map, emissive: 0xffffff, alphaTest: 0.45, side: THREE.DoubleSide }, { paint: 0.16, grime: 0.15 }), 'Flood');
  mats.glaze = flooded(toon({ map: glazeTexture(), emissive: 0xffffff }, { paint: 0.12, grime: 0.18 }), 'Flood');
  mats.shingle = flooded(toon({ map: shingleTexture(), emissive: 0xffffff }, { paint: 0.12, grime: 0.12 }), 'Flood');
  mats.stone = flooded(toon({ map: stoneTexture(), emissive: 0xffffff }, { paint: 0.25, grime: 0.55 }), 'Flood');
  mats.hedge = toon({ map: hedgeTexture() }, { paint: 0.3, grime: 0 });
  mats.lamp = flooded(toon({ emissive: 0xffffff }, { paint: 0, grime: 0 }), 'Lamp');
  if (ctx.hq) {
    setWallDetail(mats.stone, ctx.hq.walls.concrete_wall_004, 0.35, { tile: 3 });
    setWallDetail(mats.flood, ctx.hq.walls.concrete_wall_004, 0.25, { tile: 2 });
  }
  // (their light follows the time of day: World.applyPreset)
  const glow = { curtain: 0.85, gold: 0.4, flood: 0.24, orn: 0.34, ornCut: 0.28, glaze: 0.16, shingle: 0.2, stone: 0.16, lamp: 1.3 };
  for (const [k, v] of Object.entries(glow)) {
    mats[k].userData.glowK = v;
    (world.windowMats ||= []).push(mats[k]);
  }
  ctx.shadowKeys = [...(ctx.shadowKeys || []), 'curtain', 'gold', 'flood', 'orn', 'glaze', 'shingle', 'stone'];
}

/** Lit from the ground at night by warm floodlights: its own colour, most on what faces down or sideways and low down, hardly any on a top. */
export function flooded(mat, name) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    base(shader, r);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance *= diffuseColor.rgb${name === 'Lamp' ? '' : ' * vec3(1.1, 0.93, 0.72) * mix(1.0, 0.14, smoothstep(-0.1, 0.8, normalize(vWNorm).y)) * mix(1.0, 0.5, smoothstep(6.0, 22.0, vWPos.y))'};`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => key() + name;
  return mat;
}

/** The sky in it: mirror glass ('pane') or gold leaf ('gold'), both in the vertex colour. Phones: a plain gradient of the horizon's colours. grey: how much of the sky's own colour the glass takes out (0 to 1). */
export function mirror(mat, { kind, lite, grey = 0 }) {
  const base = mat.onBeforeCompile;
  const pane = kind === 'pane';
  mat.onBeforeCompile = (shader, r) => {
    base(shader, r);
    shader.uniforms.uSkyTexM = WORLD_FX.uSkyTex;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uSkyTexM;\nfloat glassK = 1.0;')
      .replace('#include <map_fragment>', pane ? `#include <map_fragment>
        glassK = smoothstep(0.075, 0.03, max(sampledDiffuseColor.r, max(sampledDiffuseColor.g, sampledDiffuseColor.b)));` : '#include <map_fragment>')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (glassK > 0.01) {
          vec3 Vw = normalize(cameraPosition - vWPos);
          vec3 N = normalize(vWNorm);
          ${pane ? `// (every pane leans its own way, by a hair)
          vec2 id = floor(vMapUv * vec2(8.0, 6.0));
          vec2 h = fract(sin(vec2(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)))) * 43758.5453) - 0.5;
          N = normalize(N + vec3(h.x * 0.05, h.y * 0.045, h.x * 0.05));` : ''}
          vec3 R = reflect(-Vw, N);
          float F = pow(1.0 - max(dot(Vw, N), 0.0), 5.0);
          float alt = asin(clamp(R.y, -1.0, 1.0));
          vec2 suv = vec2(atan(R.x, R.z) / 6.2831853 + 0.5, pow(clamp((alt + 0.12) / 1.6908, 0.0, 1.0), 0.625));
          vec3 sky = ${lite ? 'mix(fogColor * 0.8, fogColor * 1.3, smoothstep(0.0, 0.5, R.y))' : `textureLod(uSkyTexM, suv, ${pane ? '1.0' : '3.5'}).rgb`};
          // (low down it is the houses across the street it shows, not the sky)
          sky *= mix(0.3, 1.0, smoothstep(${pane ? '0.02, 0.3' : '-0.5, 0.3'}, R.y));
          vec3 tint = vColor.rgb;${grey ? `
          sky = mix(sky, vec3(dot(sky, vec3(0.3, 0.59, 0.11))) * vec3(0.97, 1.0, 1.03), ${grey.toFixed(2)});` : ''}
          totalEmissiveRadiance += sky * mix(tint * ${pane ? '0.62' : '0.75'}, vec3(1.0), F * 0.8) * glassK${pane ? '' : ' * 0.62'};
        }`);
    if (lite) shader.fragmentShader = shader.fragmentShader.replace('uniform sampler2D uSkyTexM;', '#ifndef USE_FOG\nconst vec3 fogColor = vec3(0.3, 0.32, 0.36);\n#endif');
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => key() + 'Mirror' + kind + (lite ? 'L' : '') + (grey || '');
  return mat;
}

let CURTAIN = null;
/** 8 by 6 panes, 1.35 by 1.6 m each: near black (the mirror is the shader's), metal bars, a lit room here and there. */
export const PANES = { w: 8 * 1.35, h: 6 * 1.6 };
export function curtainTexture() {
  if (CURTAIN) return CURTAIN;
  const W = 1024, H = 1024;
  const c = makeCanvas(W, H), l = makeCanvas(W / 2, H / 2);
  const g = c.getContext('2d'), e = l.getContext('2d');
  e.scale(0.5, 0.5);
  e.fillStyle = '#000';
  e.fillRect(0, 0, W, H);
  const r = mulberry32(61);
  const w = W / 8, h = H / 6;
  for (let j = 0; j < 6; j++) for (let i = 0; i < 8; i++) {
    const x = i * w, y = j * h, v = 0.8 + r() * 0.5;
    g.fillStyle = `rgb(${(28 * v) | 0},${(35 * v) | 0},${(42 * v) | 0})`;
    g.fillRect(x, y, w, h);
    // (every other row the floor's edge shows through, dimly)
    if (j % 2 === 1) {
      g.fillStyle = 'rgba(8,10,12,0.5)';
      g.fillRect(x, y + h * 0.62, w, h * 0.38);
    }
    if (r() < 0.13) {
      const cool = r() < 0.5;
      const q = e.createLinearGradient(0, y, 0, y + h);
      q.addColorStop(0, cool ? '#cfe3e6' : '#ffd9a0');
      q.addColorStop(1, cool ? '#5d7176' : '#7a5530');
      e.fillStyle = q;
      e.fillRect(x, y, w, h * (j % 2 ? 0.6 : 1));
    } else if (r() < 0.3) {
      g.fillStyle = 'rgba(120,130,134,0.12)'; // (a blind down)
      g.fillRect(x, y, w, h * (0.3 + r() * 0.6));
    }
  }
  for (const [q, f] of [[g, '#8d9aa2'], [e, '#000']]) {
    q.fillStyle = f;
    for (let i = 0; i <= 8; i++) q.fillRect(i * w - 4, 0, 8, H);
    for (let j = 0; j <= 6; j++) q.fillRect(0, j * h - 4, W, 8);
  }
  g.fillStyle = 'rgba(0,0,0,0.5)';
  for (let i = 0; i < 8; i++) g.fillRect(i * w + 4, 0, 3, H);
  for (let j = 0; j < 6; j++) g.fillRect(0, j * h + 4, W, 3);
  CURTAIN = { map: canvasTexture(c, { repeat: true, aniso: 8 }), emissive: canvasTexture(l, { repeat: true, aniso: 4 }) };
  return CURTAIN;
}

let HEDGE = null;
/** Clipped leaves: small, crowded, dark between; 1.6 m to a tile. */
export const HEDGE_M = 1.6;
export function hedgeTexture() {
  if (HEDGE) return HEDGE;
  const S = 512;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const r = mulberry32(404);
  g.fillStyle = '#16240f';
  g.fillRect(0, 0, S, S);
  const TONE = [[38, 62, 24], [52, 82, 30], [66, 100, 38], [84, 120, 46], [112, 146, 60]];
  for (let k = 0; k < 5200; k++) {
    // (from the dark ones in the depth out to the light ones on the face)
    const v = TONE[Math.min(4, Math.floor((k / 5200) * 3.4 + r() * 1.7))], q = 0.86 + r() * 0.28;
    const x = r() * S, y = r() * S, a = r() * Math.PI, w = 5 + r() * 6;
    g.fillStyle = `rgb(${(v[0] * q) | 0},${(v[1] * q) | 0},${(v[2] * q) | 0})`;
    for (const [ox, oy] of [[0, 0], [x > S - 12 ? -S : x < 12 ? S : 0, y > S - 12 ? -S : y < 12 ? S : 0]]) {
      g.save();
      g.translate(x + ox, y + oy);
      g.rotate(a);
      g.beginPath();
      g.ellipse(0, 0, w, w * 0.46, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
      if (!(x > S - 12 || x < 12 || y > S - 12 || y < 12)) break;
    }
  }
  HEDGE = canvasTexture(c, { repeat: true, aniso: 8 });
  return HEDGE;
}

let GLAZE = null;
/** Chinese roof tile: rows of half-round ribs with a channel between, glazed; 8 ribs to 2 m. */
function glazeTexture() {
  if (GLAZE) return GLAZE;
  const S = 512;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const r = mulberry32(12);
  const w = S / 8, n = 7, h = S / n;
  for (let i = 0; i < 8; i++) {
    const q = g.createLinearGradient(i * w, 0, (i + 1) * w, 0);
    for (const [t, v] of [[0, 96], [0.1, 60], [0.2, 118], [0.36, 214], [0.44, 255], [0.54, 226], [0.72, 150], [0.82, 66], [0.92, 92], [1, 96]]) q.addColorStop(t, `rgb(${v},${v},${v})`);
    g.fillStyle = q;
    g.fillRect(i * w, 0, w + 1, S);
    for (let j = 0; j < n; j++) {
      const v = 0.05 + r() * 0.16;
      g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${v})` : `rgba(255,255,255,${v * 0.7})`;
      g.fillRect(i * w + w * 0.17, j * h, w * 0.66, h);
      // each tile's lip over the next
      g.fillStyle = 'rgba(0,0,0,0.42)';
      g.fillRect(i * w + w * 0.17, j * h, w * 0.66, 4);
      g.fillStyle = 'rgba(255,255,255,0.3)';
      g.fillRect(i * w + w * 0.17, j * h + 4, w * 0.66, 2);
    }
  }
  GLAZE = canvasTexture(c, { repeat: true, aniso: 8 });
  return GLAZE;
}

let SHINGLE = null;
/** A Thai temple's roof: small flat tiles with pointed ends, glazed; 10 to 2 m. */
function shingleTexture() {
  if (SHINGLE) return SHINGLE;
  const S = 512, n = 10, w = S / n, m = 12, h = S / m;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const r = mulberry32(19);
  g.fillStyle = '#8a8a8a';
  g.fillRect(0, 0, S, S);
  for (let j = m; j >= 0; j--) for (let i = -1; i <= n; i++) {
    const x = i * w + (j % 2 ? w / 2 : 0), y = j * h, v = 186 + r() * 62;
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + w, y);
    g.lineTo(x + w, y + h * 0.86 + 4);
    g.lineTo(x + w / 2, y + h * 1.34 + 4);
    g.lineTo(x, y + h * 0.86 + 4);
    g.fill();
    const q = g.createLinearGradient(0, y, 0, y + h * 1.3);
    q.addColorStop(0, `rgb(${v * 0.72},${v * 0.72},${v * 0.72})`);
    q.addColorStop(1, `rgb(${v},${v},${v})`);
    g.fillStyle = q;
    g.beginPath();
    g.moveTo(x + 1, y);
    g.lineTo(x + w - 1, y);
    g.lineTo(x + w - 1, y + h * 0.84);
    g.lineTo(x + w / 2, y + h * 1.3);
    g.lineTo(x + 1, y + h * 0.84);
    g.fill();
  }
  SHINGLE = canvasTexture(c, { repeat: true, aniso: 8 });
  return SHINGLE;
}

let STONE = null;
/** Slabs of polished stone or panel, 1.2 by 0.6 m, their joints; 4.8 m to a repeat. */
export const SLAB = [4.8, 4.8];
export function stoneTexture() {
  if (STONE) return STONE;
  const S = 512;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const r = mulberry32(7);
  const w = S / 4, h = S / 8;
  for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) {
    const v = 226 + r() * 26;
    g.fillStyle = `rgb(${v},${v},${v * 0.985})`;
    g.fillRect(i * w, j * h, w, h);
    g.save();
    g.beginPath();
    g.rect(i * w, j * h, w, h);
    g.clip();
    for (let k = 0; k < 3; k++) {
      g.strokeStyle = `rgba(110,112,116,${0.05 + r() * 0.09})`;
      g.lineWidth = 0.8 + r() * 1.8;
      g.beginPath();
      const x = i * w + r() * w, y = j * h;
      g.moveTo(x, y);
      g.bezierCurveTo(x + (r() - 0.5) * 60, y + h * 0.4, x + (r() - 0.5) * 90, y + h * 0.7, x + (r() - 0.5) * 120, y + h);
      g.stroke();
    }
    g.restore();
  }
  g.fillStyle = 'rgba(70,72,74,0.5)';
  for (let i = 0; i < 4; i++) g.fillRect(i * w, 0, 1.6, S);
  for (let j = 0; j < 8; j++) g.fillRect(0, j * h, S, 1.6);
  STONE = canvasTexture(c, { repeat: true, aniso: 8 });
  return STONE;
}
