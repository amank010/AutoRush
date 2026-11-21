import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { RAMP_SOFT } from './materials.js';
import { makeCanvas, mulberry32 } from './textures.js';
import { CROSS } from '../track/roadMesh.js';

const STEP = 1.05; // m along the road between rows of tufts
const REACH = 15; // m out from the footpath
const FADE_NEAR = 42; // m from the camera the tufts start sinking into the ground
const FADE_FAR = 66;

let bladeTex = null;
/** Four tufts of blades side by side on a canvas, alpha cut. */
function bladeTexture() {
  if (bladeTex) return bladeTex;
  const W = 512;
  const H = 128;
  const c = makeCanvas(W, H).getContext('2d');
  const rnd = mulberry32(77);
  for (let t = 0; t < 4; t++) {
    const x0 = (t * W) / 4;
    const cw = W / 4;
    c.save();
    c.beginPath();
    c.rect(x0, 0, cw, H);
    c.clip();
    for (let k = 0; k < 46; k++) {
      const x = x0 + cw * (0.1 + rnd() * 0.8);
      const h = H * (0.4 + rnd() * 0.56);
      const lean = (rnd() - 0.5) * cw * 0.34;
      const w = 2.5 + rnd() * 3.5;
      const g = 50 + rnd() * 95;
      c.fillStyle = `rgb(${g * 0.72 + rnd() * 40},${g + 50},${g * 0.32})`;
      c.beginPath();
      c.moveTo(x - w, H);
      c.quadraticCurveTo(x - w * 0.4, H - h * 0.6, x + lean, H - h);
      c.quadraticCurveTo(x + w * 0.6, H - h * 0.5, x + w, H);
      c.closePath();
      c.fill();
    }
    c.restore();
  }
  const t = new THREE.CanvasTexture(c.canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  bladeTex = t;
  return t;
}

/**
 * Tufts of grass on the open ground beside the road and along the medians:
 * crossed cards with blades cut out of them, moving a little in the wind, gone
 * into the ground by the distance they'd only shimmer. One merged mesh per
 * stretch of road (nothing is drawn for what's out of sight), none on phones.
 */
export function buildGrassTufts(world) {
  if (world.lite) return null;
  // (a city with no bare ground by its roads: South Mumbai's is paved, built on or a garden)
  if (world.track.layout.env?.tufts === false) return null;
  const { track, occ } = world;
  const rnd = mulberry32(4242);
  const cb = new ChunkedBuilder(140);
  const fr = {};
  const nUp = [0, 1, 0];
  const uTime = { value: 0 };
  const dryCol = new THREE.Color();
  const tuft = (x, y, z, size, tone) => {
    const b = cb.get(x, z, 'tuft');
    const a = rnd() * Math.PI;
    const h = size * (0.5 + rnd() * 0.5);
    const w = size * 0.75;
    const u0 = Math.floor(rnd() * 4) / 4;
    const u1 = u0 + 0.25;
    dryCol.setRGB(0.72 + tone * 0.5, 0.86 + tone * 0.1, 0.55 + tone * 0.1);
    for (let q = 0; q < 2; q++) {
      const ca = Math.cos(a + (q * Math.PI) / 2) * w;
      const sa = Math.sin(a + (q * Math.PI) / 2) * w;
      const i = b.count;
      b.vert(x - ca, y, z - sa, ...nUp, u0, 0, dryCol);
      b.vert(x + ca, y, z + sa, ...nUp, u1, 0, dryCol);
      b.vert(x + ca, y + h, z + sa, ...nUp, u1, 1, dryCol);
      b.vert(x - ca, y + h, z - sa, ...nUp, u0, 1, dryCol);
      b.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
  };
  for (let s = 0; s < track.length; s += STEP) {
    track.frameAt(s, fr);
    const i = track.indexAt(s);
    if (track.elevated?.[i] || track.sunk?.[i]) continue;
    // patchy, like real verges: bare stretches between thicker ones
    const p = 0.5 + 0.5 * Math.sin(s * 0.09) * Math.cos(s * 0.023 + 1);
    for (const side of [-1, 1]) {
      const base = side > 0 && track.divided[i] ? CROSS.farWalkEnd : CROSS.walkEnd;
      const n = 2 + Math.floor(p * 5);
      for (let k = 0; k < n; k++) {
        const d = base + 0.4 + rnd() * rnd() * REACH;
        const x = fr.x + fr.rx * side * d + fr.tx * (rnd() - 0.5) * STEP * 2;
        const z = fr.z + fr.rz * side * d + fr.tz * (rnd() - 0.5) * STEP * 2;
        if (occ.get(x, z) !== 0) continue;
        tuft(x, -0.1, z, 0.3 + rnd() * 0.42, rnd());
      }
    }
    // the planted median
    if (track.divided[i] && !track.medianClear?.[i] && rnd() < 0.8) {
      for (let k = 0; k < 2; k++) {
        const d = CROSS.medianCentre + (rnd() - 0.5) * (CROSS.MEDIAN - 0.3);
        tuft(fr.x + fr.rx * d + fr.tx * (rnd() - 0.5), fr.y + CROSS.CURB_H + 0.04, fr.z + fr.rz * d + fr.tz * (rnd() - 0.5), 0.24 + rnd() * 0.2, rnd() * 0.5);
      }
    }
  }
  const mat = new THREE.MeshToonMaterial({ map: bladeTexture(), alphaTest: 0.5, gradientMap: RAMP_SOFT, vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        {
          float top = uv.y;
          float dist = length((modelViewMatrix * vec4(position, 1.0)).xyz);
          // the wind; nearer the ground the less
          float w = sin(uTime * 1.6 + position.x * 0.55 + position.z * 0.4) + 0.5 * sin(uTime * 3.4 + position.x * 1.7);
          transformed.xz += vec2(0.05, 0.035) * w * top;
          transformed.y -= top * 0.8 * smoothstep(${FADE_NEAR}.0, ${FADE_FAR}.0, dist);
        }`
      );
  };
  mat.customProgramCacheKey = () => 'grassTuft';
  const group = new THREE.Group();
  group.name = 'grass';
  cb.build(group, { tuft: mat });
  group.traverse((o) => {
    if (o.isMesh) o.matrixAutoUpdate = false;
  });
  world.animated.push({ update: (dt, t) => (uTime.value = t) });
  return group;
}
