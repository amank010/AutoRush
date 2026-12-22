import * as THREE from 'three';
import { RAMP_SOFT, WORLD_FX, withCityAO } from './materials.js';
import { makeCanvas, mulberry32 } from './textures.js';
import { surfaceAt } from './corridor.js';

/**
 * Fallen leaves (2026-12-22; the user's racing references all have something
 * lying on the road): dry ones under every street tree, most of them swept
 * into the gutter, some on the footpath, a few across the lanes; one in five
 * is still coming down, on the wind (23 Dec 2026, the user: "little more
 * falling leaves around"). An auto at speed lifts the ones behind it: they
 * tumble up in its wake and settle where they were (worked out in the vertex
 * shader from where the vehicles are, nothing is simulated).
 *
 * Only to look at: nothing to hit, its own dice (nothing here may move
 * anything a phone and a computer must agree on). One draw per 70 m of road,
 * only the few near the camera; a phone has a third of the leaves.
 */

const STEP = 2.5; // m along the road between handfuls
const REACH = 9; // m from the kerb a tree drops leaves on the road
const BLOCK = 70;
const FAR = 74; // m from the camera the last of them have shrunk away
const WAKES = { full: 6, lite: 2 };
const FALLING = 0.2; // … of the leaves are coming down
const DROP = 6.2; // m they come down from

/** How hard each vehicle's wake pulls (0..1): World.setVehicleLights, in its order. */
export const leafWake = { value: new Array(6).fill(0) };
const uTime = { value: 0 };

const COLOURS = {
  dry: ['#a9792f', '#8b5a25', '#b98f3b', '#77672b', '#c8a24c', '#6d4a22'],
  green: ['#8f8a35', '#a98f3a', '#6f7a30', '#b99b45', '#7c5c28'],
};

let leafTex = null;
function leafTexture() {
  if (leafTex) return leafTex;
  const S = 64;
  const c = makeCanvas(S, S);
  const x = c.getContext('2d');
  x.clearRect(0, 0, S, S);
  x.fillStyle = '#e6e6e6';
  x.beginPath();
  x.moveTo(S * 0.5, 2);
  x.bezierCurveTo(S * 0.92, S * 0.28, S * 0.86, S * 0.7, S * 0.5, S * 0.9);
  x.bezierCurveTo(S * 0.14, S * 0.7, S * 0.08, S * 0.28, S * 0.5, 2);
  x.fill();
  x.strokeStyle = '#8a8a8a';
  x.lineWidth = 2.5;
  x.beginPath();
  x.moveTo(S * 0.5, 6);
  x.lineTo(S * 0.5, S - 1);
  for (let k = 0; k < 4; k++) {
    const y = S * (0.3 + k * 0.14);
    x.moveTo(S * 0.5, y + 6);
    x.lineTo(S * 0.26, y - 3);
    x.moveTo(S * 0.5, y + 6);
    x.lineTo(S * 0.74, y - 3);
  }
  x.stroke();
  leafTex = new THREE.CanvasTexture(c);
  leafTex.colorSpace = THREE.SRGBColorSpace;
  return leafTex;
}

let material = null;
function leafMaterial(lite) {
  if (material) return material;
  const n = lite ? WAKES.lite : WAKES.full;
  const m = new THREE.MeshToonMaterial({ map: leafTexture(), alphaTest: 0.45, gradientMap: RAMP_SOFT, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uLeafTime = uTime;
    shader.uniforms.uLeafWake = leafWake;
    shader.uniforms.uVeh = WORLD_FX.uVeh;
    shader.uniforms.uVehDir = WORLD_FX.uVehDir;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uLeafTime;
        uniform float uLeafWake[6];
        uniform vec4 uVeh[6];
        uniform vec4 uVehDir[6];
        attribute float aSeed;`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        {
          vec3 at = instanceMatrix[3].xyz;
          float lift = 0.0;
          vec2 pull = vec2(0.0);
          for (int i = 0; i < ${n}; i++) {
            if (uLeafWake[i] <= 0.0) continue;
            vec2 rel = at.xz - uVeh[i].xz;
            float back = -dot(rel, uVehDir[i].xy);
            float lat = dot(rel, vec2(-uVehDir[i].y, uVehDir[i].x));
            float k = uLeafWake[i] * smoothstep(-1.4, 1.0, back) * (1.0 - smoothstep(2.0, 10.0, back)) * exp(-lat * lat * 0.32) * step(abs(at.y + 0.7 - uVeh[i].y), 1.6);
            lift += k;
            pull += uVehDir[i].xy * k;
          }
          lift = min(lift, 1.0);
          float fall = step(${(1 - FALLING).toFixed(2)}, aSeed);
          float down = fract(uLeafTime * (0.05 + 0.03 * fract(aSeed * 71.0)) + aSeed * 37.0);
          float air = max(lift, fall * step(down, 0.8));
          // (it lies nearly flat, a corner up; in the air it tumbles)
          float a = (0.3 + 0.45 * fract(aSeed * 17.0)) + air * (uLeafTime * (4.0 + 5.0 * aSeed) + aSeed * 40.0);
          float ca = cos(a), sa = sin(a);
          transformed = vec3(transformed.x, transformed.y * ca - transformed.z * sa, transformed.y * sa + transformed.z * ca);
          float dist = length((viewMatrix * vec4(at, 1.0)).xyz);
          transformed *= 1.0 - smoothstep(${(FAR * 0.6).toFixed(1)}, ${FAR.toFixed(1)}, dist);
        }`)
      .replace('#include <project_vertex>', /* glsl */ `
        vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
        {
          float sw = uLeafTime * 2.3 + aSeed * 50.0;
          mvPosition.y += lift2 * (0.2 + 1.1 * fract(aSeed * 29.0)) + fall2 * (1.0 - min(down2 * 1.25, 1.0)) * ${DROP.toFixed(1)};
          mvPosition.xz += pull2 * 0.8 + vec2(sin(sw), cos(sw * 0.8)) * (0.35 * lift2 + 0.55 * fall2 * step(down2, 0.8))
            + vec2(1.9, 1.1) * fall2 * step(down2, 0.8) * (down2 * 1.25 - 1.0);
        }
        mvPosition = viewMatrix * modelMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`)
      // (what the second part needs of the first)
      .replace('void main() {', 'void main() {\n float lift2 = 0.0, fall2 = 0.0, down2 = 0.0; vec2 pull2 = vec2(0.0);')
      .replace('          transformed *= 1.0 - smoothstep(', '          lift2 = lift; fall2 = fall; down2 = down; pull2 = pull;\n          transformed *= 1.0 - smoothstep(');
  };
  m.customProgramCacheKey = () => 'leafLitter' + (lite ? 'Lite' : '');
  material = withCityAO(m);
  return material;
}

/** The leaves for this track (after its trees: world.leafTrees), or null. */
export function buildLeafLitter(world) {
  const { track, lite } = world;
  const trees = world.leafTrees || [];
  if (!trees.length || world.env?.snow) return null;
  const rnd = mulberry32(5150);
  const cell = 12;
  const grid = new Map();
  const key = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
  for (const t of trees) {
    const k = key(t.x, t.z);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(t);
  }
  // how much falls at a point: the trees over it, by how near
  const shed = (x, z) => {
    let n = 0;
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const t of grid.get(cx + i + ',' + (cz + j)) || []) {
        const d = Math.hypot(t.x - x, t.z - z);
        if (d < REACH) n += (1 - d / REACH) * Math.min(1.4, t.s || 1);
      }
    }
    return Math.min(n, 1.6);
  };
  const cols = (COLOURS[world.env?.leaves] || COLOURS.dry).map((c) => new THREE.Color(c));
  const blocks = new Map();
  const fr = {};
  const c = new THREE.Color();
  for (let s = 0; s < track.length; s += STEP) {
    track.frameAt(s, fr);
    const i = track.indexAt(s);
    if (track.elevated?.[i] || track.sunk?.[i] || track.roofed?.[i]) continue;
    const hw = track.hws ? track.hws[i] : track.halfWidth;
    for (const side of [-1, 1]) {
      const k = shed(fr.x + fr.rx * side * hw, fr.z + fr.rz * side * hw);
      if (k <= 0.05) continue;
      const n = k * (lite ? 7 : 20) * (0.4 + rnd() * 1.2);
      for (let q = 0; q < n; q++) {
        const r = rnd();
        // most of them in the gutter, against the kerb; some on the footpath; a few out in the lanes
        const d = side * (r < 0.56 ? hw - 0.06 - rnd() * rnd() * 1.1 : r < 0.8 ? hw + 0.35 + rnd() * 2.4 : hw - rnd() * hw * 0.95);
        const along = (rnd() - 0.5) * STEP;
        const x = fr.x + fr.rx * d + fr.tx * along;
        const z = fr.z + fr.rz * d + fr.tz * along;
        const y = fr.y + surfaceAt(track, i, d) + 0.015 + rnd() * 0.012;
        const b = Math.floor(s / BLOCK);
        if (!blocks.has(b)) blocks.set(b, []);
        c.copy(cols[Math.floor(rnd() * cols.length)]).multiplyScalar(1.1 + rnd() * 0.7);
        blocks.get(b).push({ x, y, z, a: rnd() * Math.PI * 2, w: 0.13 + rnd() * 0.12, seed: rnd(), r: c.r, g: c.g, b: c.b });
      }
    }
  }
  const group = new THREE.Group();
  group.name = 'leaves';
  const mat = leafMaterial(lite);
  const quad = new THREE.PlaneGeometry(1, 1.5).rotateX(-Math.PI / 2);
  const m4 = new THREE.Matrix4();
  const q4 = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const meshes = [];
  for (const list of blocks.values()) {
    const g = new THREE.BufferGeometry();
    g.setIndex(quad.index);
    for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, quad.attributes[k]);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(list.map((l) => l.seed)), 1));
    const im = new THREE.InstancedMesh(g, mat, list.length);
    let cx = 0, cz = 0;
    list.forEach((l, k) => {
      im.setMatrixAt(k, m4.compose(new THREE.Vector3(l.x, l.y, l.z), q4.setFromAxisAngle(up, l.a), new THREE.Vector3(l.w, l.w, l.w)));
      im.setColorAt(k, c.setRGB(l.r, l.g, l.b));
      cx += l.x / list.length;
      cz += l.z / list.length;
    });
    im.receiveShadow = true;
    im.castShadow = false;
    im.frustumCulled = true;
    im.computeBoundingSphere();
    im.boundingSphere.radius += 5; // (the ones in the air)
    im.visible = false;
    im.userData.at = [cx, cz, im.boundingSphere.radius];
    meshes.push(im);
    group.add(im);
  }
  world.leafCount = [...blocks.values()].reduce((a, l) => a + l.length, 0);
  world.animated.push({
    update: (dt, t, camera) => {
      uTime.value = t % 1000;
      const p = camera.position;
      for (const im of meshes) {
        const [x, z, r] = im.userData.at;
        im.visible = Math.hypot(x - p.x, z - p.z) < FAR + r;
      }
    },
  });
  return group;
}
