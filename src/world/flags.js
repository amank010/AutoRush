import * as THREE from 'three';
import { makeCanvas, canvasTexture } from './textures.js';
import { RAMP_SOFT } from './materials.js';

/** The way the wind blows over the city (every flag flies with it). */
export const WIND = new THREE.Vector2(0.82, -0.57).normalize();

let FLAG_TEX = null;
/** Three cloths side by side: the tricolour (u 0..1/3), a saffron pennant (1/3..2/3), Indonesia's red and white (2/3..1). */
function flagTexture() {
  if (FLAG_TEX) return FLAG_TEX;
  const W = 768;
  const H = 192;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const w = W / 3;
  ctx.fillStyle = '#ff9933';
  ctx.fillRect(0, 0, w, H / 3);
  ctx.fillStyle = '#f7f5ef';
  ctx.fillRect(0, H / 3, w, H / 3);
  ctx.fillStyle = '#138808';
  ctx.fillRect(0, (2 * H) / 3, w, H / 3);
  const r = H / 6 - 6;
  ctx.strokeStyle = '#000080';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(w / 2, H / 2, r, 0, Math.PI * 2);
  ctx.stroke();
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(w / 2, H / 2);
    ctx.lineTo(w / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r);
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  // the pennant: a saffron triangle (transparent round it)
  ctx.fillStyle = '#ff8f1f';
  ctx.beginPath();
  ctx.moveTo(w + 2, 4);
  ctx.lineTo(2 * w - 4, H / 2);
  ctx.lineTo(w + 2, H - 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(160,60,0,0.35)';
  ctx.fillRect(w + 2, 4, 10, H - 8);
  // Sang Merah Putih: red over white, halves
  ctx.fillStyle = '#d7141a';
  ctx.fillRect(2 * w, 0, w, H / 2);
  ctx.fillStyle = '#f7f5ef';
  ctx.fillRect(2 * w, H / 2, w, H / 2);
  FLAG_TEX = canvasTexture(c, { repeat: false, aniso: 4 });
  FLAG_TEX.wrapS = FLAG_TEX.wrapT = THREE.ClampToEdgeWrapping;
  return FLAG_TEX;
}

/**
 * Every flag in a city, as one waving mesh. A flag is a cloth hung from its
 * pole edge: the hoist edge stays on the pole, the fly end ripples in the
 * wind (a travelling wave whose amplitude grows towards the free end), sags
 * a little, and each flag has its own phase. The motion is all in the
 * vertex shader, so a hundred flags cost one draw call.
 */
export class FlagSet {
  constructor() {
    this.flags = [];
  }

  /**
   * top: [x, y, z] of the top of the hoist edge (on the pole); w, h: size;
   * kind: 'india', 'pennant' or 'indonesia'; dir: optional [x, z] the cloth flies towards
   * (default: with the wind).
   */
  add(top, w, h, kind = 'india', dir = null) {
    this.flags.push({ top, w, h, kind, dir: dir ? new THREE.Vector2(...dir).normalize() : WIND.clone() });
  }

  build(world) {
    if (!this.flags.length) return null;
    const SX = 10;
    const SY = 4;
    const pos = [];
    const uv = [];
    const wave = [];
    const idx = [];
    for (const f of this.flags) {
      const base = pos.length / 3;
      const phase = (f.top[0] * 0.37 + f.top[2] * 0.21) % 6.28;
      const u0 = f.kind === 'india' ? 0 : f.kind === 'pennant' ? 1 / 3 : 2 / 3;
      for (let j = 0; j <= SY; j++) {
        for (let i = 0; i <= SX; i++) {
          const a = i / SX; // 0 at the pole, 1 at the fly end
          const b = j / SY; // 0 at the top
          pos.push(f.top[0] + f.dir.x * f.w * a, f.top[1] - f.h * b, f.top[2] + f.dir.y * f.w * a);
          uv.push(u0 + a / 3, 1 - b);
          wave.push(f.dir.x, f.dir.y, a * f.w, phase);
        }
      }
      for (let j = 0; j < SY; j++) {
        for (let i = 0; i < SX; i++) {
          const k = base + j * (SX + 1) + i;
          idx.push(k, k + SX + 1, k + 1, k + 1, k + SX + 1, k + SX + 2);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aWave', new THREE.Float32BufferAttribute(wave, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    const uTime = { value: 0 };
    const mat = new THREE.MeshToonMaterial({ map: flagTexture(), gradientMap: RAMP_SOFT, side: THREE.DoubleSide, alphaTest: 0.5 });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute vec4 aWave;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            float d = aWave.z; // metres from the pole
            vec2 dir = aWave.xy;
            vec2 side = vec2(-dir.y, dir.x);
            float t = uTime * 5.2 + aWave.w;
            float k = 1.6;
            float amp = 0.08 + d * 0.11;
            float ripple = sin(t - d * k) * amp + sin(t * 1.7 - d * k * 2.3 + 1.3) * amp * 0.35;
            transformed.xz += side * ripple * smoothstep(0.0, 0.6, d);
            // the cloth shortens a little as it ripples, and sags at the fly end
            transformed.xz -= dir * abs(ripple) * 0.25;
            transformed.y -= d * d * 0.012 + (0.5 + 0.5 * sin(t * 0.7 - d)) * d * 0.02;
          }`
        );
    };
    mat.customProgramCacheKey = () => 'flags';
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'flags';
    mesh.castShadow = false; // (a resting shadow under a waving cloth would give it away)
    mesh.frustumCulled = false; // (it spans the whole city)
    world.animated.push({ update: (dt, t) => (uTime.value = t) });
    return mesh;
  }
}
