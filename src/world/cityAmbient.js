import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { WORLD_FX } from './materials.js';

const MARGIN = 170; // m round the track the map reaches (past it nothing is near enough to see it)
const TIGHT = 3.5; // m: the contact shade at a wall's foot
const WIDE = 13; // m: a street between buildings, the ground under a flyover
const LOW = 1.5; // m: lower than this shades nothing (kerbs, a footpath, the road itself)

const quadVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/**
 * City-wide ambient occlusion, worked out once per track. Everything in the city is
 * drawn once from straight above, its height in a texture, and from that a soft
 * map of how much of the sky each spot on the ground can't see: dark at the foot of a
 * wall, under a flyover or a metro station, between tall buildings, under the trees.
 * The world's materials dim their ambient light by it, walls less the higher up they
 * are (WORLD_FX.uCityAO, see paintWorld): one texture read a pixel, so phones get it too.
 *
 *  map: r the tight shade, g the wide one, b how tall what's shading it is (/64 m).
 */
export class CityAmbient {
  constructor(renderer, { lite = false } = {}) {
    this.renderer = renderer;
    const S = lite ? 512 : 1024;
    this.rtHeight = new THREE.WebGLRenderTarget(S, S, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
    const map = () => new THREE.WebGLRenderTarget(S >> 1, S >> 1, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.rtBlur = map();
    this.rtMap = map();
    this.heightMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying float vY;
        void main() {
          vec4 p = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            p = instanceMatrix * p;
          #endif
          vec4 w = modelMatrix * p;
          vY = w.y;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying float vY;
        void main() { gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }`,
      side: THREE.DoubleSide,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tH: { value: this.rtHeight.texture }, rT: { value: new THREE.Vector2() }, rW: { value: new THREE.Vector2() } },
      vertexShader: quadVert,
      fragmentShader: /* glsl */ `
        uniform sampler2D tH;
        uniform vec2 rT, rW;
        varying vec2 vUv;
        void main() {
          float t = 0.0, w = 0.0, hs = 0.0;
          for (int i = 0; i < 16; i++) {
            float a = float(i) * 2.399963;
            vec2 o = vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 16.0) * rT;
            t += step(${LOW.toFixed(1)}, texture2D(tH, vUv + o).r);
          }
          for (int i = 0; i < 32; i++) {
            float a = float(i) * 2.399963;
            vec2 o = vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 32.0) * rW;
            float h = texture2D(tH, vUv + o).r;
            float c = step(${LOW.toFixed(1)}, h);
            w += c;
            hs += c * h;
          }
          gl_FragColor = vec4(t / 16.0, w / 32.0, w > 0.0 ? min(hs / w / 64.0, 1.0) : 0.0, 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.smoothMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: this.rtBlur.texture }, texel: { value: new THREE.Vector2(2 / S, 2 / S) } },
      vertexShader: quadVert,
      fragmentShader: /* glsl */ `
        uniform sampler2D tSrc;
        uniform vec2 texel;
        varying vec2 vUv;
        void main() {
          vec4 c = texture2D(tSrc, vUv) * 4.0;
          c += (texture2D(tSrc, vUv + vec2(texel.x, 0.0)) + texture2D(tSrc, vUv - vec2(texel.x, 0.0)) + texture2D(tSrc, vUv + vec2(0.0, texel.y)) + texture2D(tSrc, vUv - vec2(0.0, texel.y))) * 2.0;
          c += texture2D(tSrc, vUv + texel) + texture2D(tSrc, vUv - texel) + texture2D(tSrc, vUv + vec2(texel.x, -texel.y)) + texture2D(tSrc, vUv + vec2(-texel.x, texel.y));
          gl_FragColor = c / 16.0;
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.blurMat);
    this.box = new THREE.Vector4(0, 0, 1, 1); // (uv.x = (x - box.x) * box.z, uv.y = (z - box.y) * box.w)
    WORLD_FX.uCityAO.value = this.rtMap.texture;
  }

  /** This map on the world's materials (a Doomsday world's, built ahead and swapped in: World.unpark). */
  use() {
    WORLD_FX.uCityAO.value = this.rtMap.texture;
    WORLD_FX.uCityBox.value.copy(this.box);
  }

  dispose() {
    for (const rt of [this.rtHeight, this.rtBlur, this.rtMap]) rt?.dispose();
    for (const m of [this.heightMat, this.blurMat, this.smoothMat]) m?.dispose();
  }

  /** Draw the map for the city now in world.content (trees and all). */
  build(world) {
    const { track, content, scene } = world;
    const r = this.renderer;
    // (a mountain track: no city round it; the hills would read as towers)
    if (track.layout.road === 'mountain') {
      const prevRt = r.getRenderTarget();
      const prevColor = r.getClearColor(new THREE.Color());
      const prevAlpha = r.getClearAlpha();
      r.setClearColor(0x000000, 0);
      r.setRenderTarget(this.rtMap);
      r.clear(true, false, false);
      r.setRenderTarget(prevRt);
      r.setClearColor(prevColor, prevAlpha);
      return;
    }
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < track.N; i++) {
      x0 = Math.min(x0, track.x[i]);
      x1 = Math.max(x1, track.x[i]);
      z0 = Math.min(z0, track.z[i]);
      z1 = Math.max(z1, track.z[i]);
    }
    x0 -= MARGIN;
    x1 += MARGIN;
    z0 -= MARGIN;
    z1 += MARGIN;
    const W = x1 - x0;
    const D = z1 - z0;
    const cam = new THREE.OrthographicCamera(-W / 2, W / 2, D / 2, -D / 2, 1, 900);
    cam.position.set((x0 + x1) / 2, 450, (z0 + z1) / 2);
    cam.up.set(0, 0, -1); // (screen right is +x, screen up is -z: see uCityBox)
    cam.lookAt((x0 + x1) / 2, 0, (z0 + z1) / 2);
    cam.updateMatrixWorld();

    // what stands there: meshes only (no wires, glows or people), every tree
    const hidden = [];
    content.traverse((o) => {
      if (o.visible && !o.isGroup && (!o.isMesh || o.name === 'crowd')) {
        o.visible = false;
        hidden.push(o);
      }
    });
    for (const g of world.groves || []) g.fillAll();
    const top = new THREE.Scene();
    top.overrideMaterial = this.heightMat;
    scene.remove(content);
    top.add(content);

    const prevRt = r.getRenderTarget();
    const prevAuto = r.autoClear;
    const prevColor = r.getClearColor(new THREE.Color());
    const prevAlpha = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    r.autoClear = true;
    r.setRenderTarget(this.rtHeight);
    r.render(top, cam);

    top.remove(content);
    scene.add(content);
    for (const o of hidden) o.visible = true;

    this.blurMat.uniforms.rT.value.set(TIGHT / W, TIGHT / D);
    this.blurMat.uniforms.rW.value.set(WIDE / W, WIDE / D);
    this.quad.material = this.blurMat;
    r.setRenderTarget(this.rtBlur);
    this.quad.render(r);
    this.quad.material = this.smoothMat;
    r.setRenderTarget(this.rtMap);
    this.quad.render(r);

    r.setRenderTarget(prevRt);
    r.autoClear = prevAuto;
    r.setClearColor(prevColor, prevAlpha);
    // uv.x = (x - x0) / W, uv.y = (z1 - z) / D
    this.box.set(x0, z1, 1 / W, -1 / D);
    WORLD_FX.uCityBox.value.copy(this.box);
  }
}
