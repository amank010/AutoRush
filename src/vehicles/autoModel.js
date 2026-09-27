import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GeoBuilder } from '../core/GeoBuilder.js';
import { RAMP_HARD } from '../world/materials.js';
import { makeCanvas, canvasTexture } from '../world/textures.js';
import autoUrl from './models/auto-rickshaw.glb?url';

// Local frame: +Z forward, +Y up, origin on the ground midway between axles.
// The driver's right is -X.
//
// The body comes from a Bajaj RE style FBX, simplified (900k -> 15k triangles)
// and split into paint slots. Every auto shares the same geometry; a per-livery
// material maps slots to colours and paints the stripes, so there are no
// per-livery meshes to build.

const col = (hex) => new THREE.Color(hex);
const UP = new THREE.Vector3(0, 1, 0);

// Paint slots baked into the model (material names in the GLB) plus the tyre.
const SLOTS = ['body', 'mask', 'roof', 'trim', 'dark', 'floor', 'seat', 'chrome', 'amber', 'rim', 'tyre', 'roofSeam'];
const SLOT = Object.fromEntries(SLOTS.map((s, i) => [s, i]));
// per slot: [gloss, emission]
const SLOT_FX = {
  body: [1, 0],
  mask: [1, 0],
  roof: [0.3, 0],
  trim: [1, 0],
  dark: [0.35, 0],
  floor: [0.1, 0],
  seat: [0.6, 0],
  chrome: [1.0, 0],
  amber: [1, 0.55],
  rim: [0.3, 0],
  tyre: [0.12, 0],
  roofSeam: [0.2, 0],
};
// only the painted chassis panels get the livery stripes
const PATTERN_SLOTS = [SLOT.body, SLOT.mask];

// ---------------------------------------------------------------------------
// Shared materials
// ---------------------------------------------------------------------------
let shared = null;
// A touch of self-illumination keeps the autos readable at night.
const selfLight = { value: 0.06 };
export function setAutoSelfLight(v) {
  selfLight.value = v;
}
function withSelfLight(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.selfLight = selfLight;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float selfLight;\nvoid main() {')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * selfLight;');
  };
  mat.customProgramCacheKey = () => 'selfLight';
  return mat;
}
function sharedMaterials() {
  if (shared) return shared;
  shared = {
    people: withSelfLight(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP_HARD })),
    glass: glassMaterial(),
    head: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.95, 0.8).multiplyScalar(4) }),
    outline: makeOutlineMaterial(0.022),
    outlineThin: makeOutlineMaterial(0.014),
  };
  return shared;
}

/** Inverted-hull ink outline (comic look from the design references). */
export function makeOutlineMaterial(thickness, color = '#140f1f') {
  return new THREE.ShaderMaterial({
    uniforms: {
      thickness: { value: thickness },
      color: { value: new THREE.Color(color) },
      ...THREE.UniformsLib.fog,
    },
    vertexShader: /* glsl */ `
      uniform float thickness;
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = -mvPosition.z;
        // keep far-away outlines visible, near ones not too fat
        float t = thickness * clamp(dist / 7.0, 0.8, 3.0);
        vec3 n = normalize(normalMatrix * normal);
        mvPosition.xyz += n * t;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(color, 1.0);
        #include <fog_fragment>
      }
    `,
    side: THREE.BackSide,
    fog: true,
  });
}

/** Smooth-normal hull so the outline has no cracks at hard edges. */
function outlineGeometry(geom) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geom.attributes.position.clone());
  g.setIndex(geom.index ? geom.index.clone() : null);
  const merged = mergeVertices(g, 1e-4);
  merged.computeVertexNormals();
  return merged;
}

/**
 * Cel-shaded "painted" material for one livery: slot palette, livery stripes,
 * brush-stroke tone variation, road grime, a hard painted highlight and a sky
 * rim light (the comic-book car renders in GameDesignStyle/).
 */
function paintMaterial(livery) {
  const body = col(livery.body);
  const palette = {
    body,
    mask: body,
    roof: col(livery.roof),
    trim: col(livery.trim),
    dark: col('#1d1d25'),
    floor: col('#34343e'),
    seat: col(livery.seat),
    chrome: col('#b9bec8'),
    amber: col('#ff9a1f'),
    rim: col(livery.rim || '#8e939c'),
    tyre: col('#1c1c22'),
    roofSeam: col(livery.roof).multiplyScalar(0.7),
  };
  const uniforms = {
    uPalette: { value: SLOTS.map((s) => palette[s]) },
    uSlotFx: { value: SLOTS.map((s) => new THREE.Vector2(...SLOT_FX[s])) },
    uTrim: { value: col(livery.trim) },
    uStripe: { value: col(livery.stripe) },
    selfLight,
  };
  const m = new THREE.MeshToonMaterial({ gradientMap: RAMP_HARD });
  const N = SLOTS.length;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        attribute float aSlot;
        attribute vec3 aPos;
        uniform vec3 uPalette[${N}];
        uniform vec2 uSlotFx[${N}];
        varying vec3 vPaint;
        varying vec3 vObj;
        varying vec3 vFx;`
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        int si = int(aSlot + 0.5);
        vPaint = uPalette[si];
        vFx = vec3(uSlotFx[si], (${PATTERN_SLOTS.map((s) => `si == ${s}`).join(' || ')}) ? 1.0 : 0.0);
        vObj = aPos;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform vec3 uTrim;
        uniform vec3 uStripe;
        uniform float selfLight;
        varying vec3 vPaint;
        varying vec3 vObj;
        varying vec3 vFx;
        float hash13(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.zyx + 31.32);
          return fract((p.x + p.y) * p.z);
        }
        float vnoise(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y),
            f.z);
        }
        float bandY(float y, float a, float b, float aa) {
          return smoothstep(a - aa, a + aa, y) - smoothstep(b - aa, b + aa, y);
        }`
      )
      .replace(
        '#include <lights_toon_pars_fragment>',
        /* glsl */ `#include <lights_toon_pars_fragment>
        // hard-edged painted highlight on top of the toon diffuse
        void RE_Direct_Painted(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight) {
          RE_Direct_Toon(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
          vec3 h = normalize(directLight.direction + geometryViewDir);
          float nh = max(dot(geometryNormal, h), 0.0);
          float spec = smoothstep(0.95, 0.962, nh) + smoothstep(0.84, 0.855, nh) * 0.22;
          reflectedLight.directSpecular += directLight.color * spec * vFx.x * 0.42;
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Painted`
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec3 paint = vPaint;
        if (vFx.z > 0.5) {
          float y = vObj.y;
          float aa = max(fwidth(y) * 0.75, 0.001);
          float cowl = step(-0.2, vObj.z);
          // band under the windscreen with a pinstripe below it (Delhi CNG autos)
          paint = mix(paint, uTrim, cowl * bandY(y, 0.905, 0.99, aa));
          paint = mix(paint, uStripe, cowl * bandY(y, 0.868, 0.89, aa));
          // waist stripe round the passenger tub
          paint = mix(paint, uStripe, (1.0 - cowl) * bandY(y, 0.62, 0.665, aa));
          paint = mix(paint, vec3(0.92), (1.0 - cowl) * bandY(y, 0.598, 0.61, aa));
        }
        // brush-stroke tone variation + road grime creeping up from the wheels
        float n = vnoise(vObj * vec3(5.0, 9.0, 5.0)) * 0.6 + vnoise(vObj * 21.0) * 0.4;
        paint *= 0.9 + 0.2 * n;
        paint *= mix(0.72, 1.0, smoothstep(0.18, 0.62, vObj.y + n * 0.08));
        diffuseColor.rgb *= paint;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * (selfLight + vFx.y);'
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
        #if NUM_HEMI_LIGHTS > 0
          float fres = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
          reflectedLight.indirectDiffuse += hemisphereLights[0].skyColor * diffuseColor.rgb * smoothstep(0.55, 0.82, fres) * 0.5;
        #endif`
      )
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + totalEmissiveRadiance;'
      );
  };
  m.customProgramCacheKey = () => 'autoPaint';
  return m;
}

/** Tinted glass with painted diagonal reflection streaks. */
function glassMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: 0x9fc8e8, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGl;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGl = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGl;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float s = fract((vGl.x * 0.8 + vGl.y + vGl.z * 0.3) * 1.1);
        float streak = step(0.1, s) * step(s, 0.155) + step(0.2, s) * step(s, 0.22);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), streak * 0.8);
        diffuseColor.a = mix(diffuseColor.a, 0.45, streak);`
      );
  };
  m.customProgramCacheKey = () => 'autoGlass';
  return m;
}

// ---------------------------------------------------------------------------
// Model template (loaded once, shared by every auto)
// ---------------------------------------------------------------------------
let template = null;
let loading = null;

/** Load and prepare the auto model. Call (and await) before buildAuto(). */
export function loadAutoModel() {
  loading ||= new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync(autoUrl)
    .then((gltf) => (template = prepareTemplate(gltf)));
  return loading;
}

function toFloat(attr) {
  const n = attr.count;
  const s = attr.itemSize;
  const out = new Float32Array(n * s);
  for (let i = 0; i < n; i++) {
    out[i * s] = attr.getX(i);
    if (s > 1) out[i * s + 1] = attr.getY(i);
    if (s > 2) out[i * s + 2] = attr.getZ(i);
  }
  return new THREE.BufferAttribute(out, s);
}

/** Tag a geometry with its paint slot and its position in the chassis frame. */
function tag(geom, slot, offset) {
  const n = geom.attributes.position.count;
  geom.setAttribute('aSlot', new THREE.BufferAttribute(new Float32Array(n).fill(SLOT[slot]), 1));
  const p = geom.attributes.position.array;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = p[i * 3] + offset.x;
    a[i * 3 + 1] = p[i * 3 + 1] + offset.y;
    a[i * 3 + 2] = p[i * 3 + 2] + offset.z;
  }
  geom.setAttribute('aPos', new THREE.BufferAttribute(a, 3));
  for (const k of Object.keys(geom.attributes)) if (!['position', 'normal', 'aSlot', 'aPos'].includes(k)) geom.deleteAttribute(k);
  return geom;
}

/** A clean lathe tyre (the scanned tread did not survive simplification). */
function tyreGeometry(t) {
  const hw = (t.xMax - t.xMin) / 2;
  const r0 = t.rimMax - 0.012;
  const r1 = t.rMax;
  const sh = Math.min(0.045, hw * 0.55); // rounded shoulder
  const pts = [new THREE.Vector2(r0, -hw * 0.82)];
  for (let k = 0; k <= 5; k++) {
    const a = (k / 5) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r1 - sh + Math.sin(a) * sh, -hw + sh - Math.cos(a) * sh));
  }
  for (let k = 0; k <= 5; k++) {
    const a = (k / 5) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r1 - sh + Math.cos(a) * sh, hw - sh + Math.sin(a) * sh));
  }
  pts.push(new THREE.Vector2(r0, hw * 0.82));
  const g = new THREE.LatheGeometry(pts, 30);
  g.rotateZ(Math.PI / 2);
  g.translate((t.xMin + t.xMax) / 2, 0, 0);
  return g;
}

/** Keep only triangles that face `dir` (so decals don't bleed onto hidden faces). */
function facing(geom, dir, minDot = 0.35) {
  const src = geom.index ? geom.toNonIndexed() : geom;
  const p = src.attributes.position;
  const out = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
    if (n.dot(dir) > minDot) out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}

// decal atlas regions [x0, y0, x1, y1] on a 1024 x 512 canvas
const ATLAS = { w: 1024, h: 512 };
const R_SLOGAN = [0, 0, 1024, 176];
const R_PLATE = [0, 192, 384, 320];
const R_CNG = [400, 192, 528, 320];
const R_SIDE = [0, 336, 640, 416];

function remapUV(geom, r) {
  const uv = geom.attributes.uv;
  const u0 = r[0] / ATLAS.w, u1 = r[2] / ATLAS.w;
  const v0 = 1 - r[3] / ATLAS.h, v1 = 1 - r[1] / ATLAS.h;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return geom;
}

function prepareTemplate(gltf) {
  const meta = gltf.scene.userData.meta;
  const parts = {};
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', toFloat(o.geometry.attributes.position));
    g.setAttribute('normal', toFloat(o.geometry.attributes.normal));
    g.setIndex(o.geometry.index.clone());
    g.applyMatrix4(o.matrix); // undo quantisation, into the part's pivot frame
    const part = (parts[o.parent.name] ||= { pivot: o.parent.position.clone(), slots: {} });
    part.slots[o.material.name] = g;
  });
  const V = (a) => new THREE.Vector3(...a);
  const centre = (b) => V(b.min).add(V(b.max)).multiplyScalar(0.5);

  const painted = (part, skip = []) => {
    const list = [];
    for (const [slot, g] of Object.entries(part.slots)) {
      if (skip.includes(slot) || SLOT[slot] === undefined) continue;
      list.push(tag(g.clone(), slot, part.pivot));
    }
    return list;
  };
  const merge = (list) => mergeGeometries(list, false);

  // chassis: painted body, plus separate glass / lamps
  const ch = parts.chassis;
  const chassisList = painted(ch, ['glass', 'head', 'tail']);
  const chassis = merge(chassisList);
  const inkSlots = ['body', 'mask', 'roof', 'trim', 'seat', 'dark'];
  const chassisInk = outlineGeometry(merge(chassisList.filter((g) => inkSlots.includes(SLOTS[g.attributes.aSlot.array[0]]))));

  // front fork + mudguard (steers), front wheel, rear wheel, handlebar
  const fr = parts.front;
  const front = merge(painted(fr));
  const wheel = (part, tyreDims) => {
    const tyre = tag(tyreGeometry(tyreDims), 'tyre', part.pivot);
    return { geo: merge([...painted(part), tyre]), ink: outlineGeometry(tyreGeometry(tyreDims)) };
  };
  const wheelF = wheel(parts.wheelF, meta.wheelFTyre);
  const wheelR = wheel(parts.wheelR, meta.wheelRTyre);
  const handle = merge(painted(parts.handle));

  // decals projected onto the painted panels
  const decals = [];
  const tmp = new THREE.Mesh();
  const project = (target, dir, pos, rotY, size, region) => {
    tmp.geometry = facing(target, dir);
    tmp.updateMatrixWorld(true);
    const d = new DecalGeometry(tmp, pos, new THREE.Euler(0, rotY, 0), size);
    tmp.geometry.dispose();
    if (d.attributes.position.count) decals.push(remapUV(d, region));
  };
  const body = merge([ch.slots.body, ch.slots.mask].map((g) => g.clone()));
  const roof = ch.slots.roof;
  const back = new THREE.Vector3(0, 0, -1);
  // slogan painted on the canopy below the rear window
  project(roof, back, new THREE.Vector3(0, 0.99, -1.4), Math.PI, new THREE.Vector3(1.02, 0.175, 0.3), R_SLOGAN);
  // CNG stickers on the cowl sides, registration number on the tub sides
  for (const sx of [-1, 1]) {
    const side = new THREE.Vector3(sx, 0, 0);
    project(body, side, new THREE.Vector3(sx * 0.6, 0.6, 0.42), (sx * Math.PI) / 2, new THREE.Vector3(0.16, 0.16, 0.3), R_CNG);
    project(body, side, new THREE.Vector3(sx * 0.66, 0.53, -0.72), (sx * Math.PI) / 2, new THREE.Vector3(0.44, 0.055, 0.3), R_SIDE);
  }
  // number plates: flat boards just proud of the panel behind them
  const ray = new THREE.Raycaster();
  const hitMesh = new THREE.Mesh(body, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  hitMesh.updateMatrixWorld(true);
  const plate = (x, y, fromZ, dirZ, w, h) => {
    ray.set(new THREE.Vector3(x, y, fromZ), new THREE.Vector3(0, 0, dirZ));
    const hit = ray.intersectObject(hitMesh)[0];
    if (!hit) return;
    const z = hit.point.z - dirZ * 0.012;
    const g = new THREE.PlaneGeometry(w, h);
    if (dirZ > 0) g.rotateY(Math.PI); // rear plate faces backwards
    g.translate(x, y, z);
    decals.push(remapUV(g, R_PLATE));
  };
  plate(0, 0.53, -3, 1, 0.3, 0.1);
  plate(0, 0.42, 3, -1, 0.24, 0.08);
  hitMesh.material.dispose();
  const decalGeo = mergeGeometries(
    decals.map((g) => {
      const ng = g.index ? g.toNonIndexed() : g;
      for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(k)) ng.deleteAttribute(k);
      if (!ng.attributes.normal) ng.computeVertexNormals();
      return ng;
    }),
    false
  );
  body.dispose();

  const tailL = centre(meta.tailL), tailR = centre(meta.tailR);
  const headL = centre(meta.headL), headR = centre(meta.headR);
  return {
    meta,
    chassis,
    chassisInk,
    glass: ch.slots.glass,
    head: ch.slots.head,
    tail: ch.slots.tail,
    front,
    frontInk: outlineGeometry(front),
    frontPivot: fr.pivot.clone(),
    wheelF,
    wheelR,
    rearPivot: parts.wheelR.pivot.clone(),
    handle,
    handlePivot: parts.handle.pivot.clone(),
    decalGeo,
    lights: { tailL, tailR, headL, headR },
  };
}

// ---------------------------------------------------------------------------
// Decals (slogan, number plates, CNG stickers, side registration)
// ---------------------------------------------------------------------------
const luminance = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

function decalTexture(livery) {
  const c = makeCanvas(ATLAS.w, ATLAS.h);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, ATLAS.w, ATLAS.h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fitFont = (text, maxW, size, face) => {
    let s = size;
    ctx.font = `700 ${s}px ${face}`;
    while (ctx.measureText(text).width > maxW && s > 16) {
      s -= 2;
      ctx.font = `700 ${s}px ${face}`;
    }
  };

  // ---- slogan, hand-painted on the canopy
  {
    const [x0, y0, x1, y1] = R_SLOGAN;
    const lightRoof = luminance(col(livery.roof)) > 0.35;
    const isHindi = /[ऀ-ॿ]/.test(livery.slogan);
    const face = isHindi ? '"Baloo 2", sans-serif' : '"Bangers", "Teko", "Impact", sans-serif';
    fitFont(livery.slogan, x1 - x0 - 90, isHindi ? 104 : 116, face);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 + (isHindi ? 8 : 4);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 14;
    ctx.strokeStyle = lightRoof ? 'rgba(255,255,255,0.55)' : 'rgba(10,8,20,0.8)';
    ctx.strokeText(livery.slogan, cx, cy);
    ctx.fillStyle = lightRoof ? '#1b1624' : '#ffffff';
    ctx.fillText(livery.slogan, cx, cy);
    // little painted flourishes either side
    ctx.fillStyle = livery.stripe;
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + sx * (ctx.measureText(livery.slogan).width / 2 + 26), cy, 11, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---- number plate (commercial = yellow)
  {
    const [x0, y0, x1, y1] = R_PLATE;
    ctx.fillStyle = '#f8d648';
    ctx.beginPath();
    ctx.roundRect(x0 + 4, y0 + 4, x1 - x0 - 8, y1 - y0 - 8, 12);
    ctx.fill();
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.fillStyle = '#111';
    fitFont(livery.plate, x1 - x0 - 40, 84, '"Teko", sans-serif');
    ctx.fillText(livery.plate, (x0 + x1) / 2, (y0 + y1) / 2 + 6);
  }

  // ---- CNG diamond sticker
  {
    const [x0, y0, x1, y1] = R_CNG;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, s = (x1 - x0) * 0.34;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-s, -s, s * 2, s * 2);
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 4;
    ctx.strokeRect(-s + 6, -s + 6, s * 2 - 12, s * 2 - 12);
    ctx.restore();
    ctx.fillStyle = '#111';
    ctx.font = '700 34px "Teko", sans-serif';
    ctx.fillText('CNG', cx, cy + 3);
  }

  // ---- registration painted on the tub sides
  {
    const [x0, y0, x1, y1] = R_SIDE;
    const light = luminance(col(livery.body)) > 0.35;
    fitFont(livery.plate, x1 - x0 - 20, 76, '"Teko", sans-serif');
    ctx.fillStyle = light ? '#1b1624' : '#ffffff';
    ctx.fillText(livery.plate, (x0 + x1) / 2, (y0 + y1) / 2 + 5);
  }

  return canvasTexture(c, { repeat: false, aniso: 4 });
}

// ---------------------------------------------------------------------------
// Driver and passengers (procedural, vertex coloured)
// ---------------------------------------------------------------------------
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const P = new THREE.Vector3();
const E = new THREE.Euler();

function mat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  E.set(rx, ry, rz);
  Q.setFromEuler(E);
  return M.compose(P.set(x, y, z), Q, S.set(sx, sy, sz));
}

/** Matrix placing a Y-aligned primitive between points a and b. */
function between(a, b) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  Q.setFromUnitVectors(UP, dir.normalize());
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  return { m: M.compose(mid, Q, S.set(1, 1, 1)), len };
}

function buildPeople(livery, opts) {
  const people = new GeoBuilder();
  const ink = new GeoBuilder();
  const add = (geom, m, c, outline = true) => {
    people.addGeometry(geom, m, c);
    if (outline) ink.addGeometry(geom, m, c);
  };
  const skin = col(opts.skin || '#8a5a3c');
  const hair = col('#15110f');
  const pants = col('#3a3a48');
  const FLOOR_Y = 0.42;
  const addPerson = (x, z, shirt, seatY, leanFwd, driver) => {
    // torso
    add(new THREE.CapsuleGeometry(0.16, 0.3, 4, 10), mat(x, seatY + 0.36, z, leanFwd, 0, 0, 1.18, 1, 0.85), shirt);
    // head + hair
    const hz = z + (driver ? 0.07 : 0.02);
    add(new THREE.SphereGeometry(0.1, 14, 10), mat(x, seatY + 0.75, hz), skin);
    if (opts.cap && driver) {
      add(new THREE.CylinderGeometry(0.105, 0.11, 0.07, 14), mat(x, seatY + 0.82, hz), col(opts.capColor || '#e9e2cf'));
    } else {
      add(new THREE.SphereGeometry(0.106, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(x, seatY + 0.765, hz - 0.012), hair);
    }
    // thighs and shins
    for (const sx of [-1, 1]) {
      const a = new THREE.Vector3(x + sx * 0.09, seatY + 0.06, z);
      const b = new THREE.Vector3(x + sx * 0.11, seatY + 0.1, z + 0.36);
      const t = between(a, b);
      add(new THREE.CapsuleGeometry(0.07, t.len, 3, 8), t.m, pants, false);
      const c2 = new THREE.Vector3(x + sx * 0.12, FLOOR_Y, z + 0.44);
      const r = between(b, c2);
      add(new THREE.CapsuleGeometry(0.06, r.len, 3, 8), r.m, pants, false);
    }
  };
  // driver on the front seat, hands on the handlebar grips
  const seatY = 0.78;
  addPerson(0, 0.0, col(livery.shirt), seatY, 0.2, true);
  for (const sx of [-1, 1]) {
    const a = new THREE.Vector3(sx * 0.2, seatY + 0.5, 0.03);
    const b = new THREE.Vector3(sx * 0.29, 1.08, 0.56);
    const { m, len } = between(a, b);
    add(new THREE.CapsuleGeometry(0.055, len, 3, 8), m, col(livery.shirt), false);
    add(new THREE.SphereGeometry(0.05, 8, 6), mat(b.x, b.y, b.z), skin, false);
  }
  const passengerShirts = ['#d8452f', '#3b7dd8', '#f2c14e', '#7e57c2', '#26a69a'];
  for (let p = 0; p < (opts.passengers || 0); p++) {
    const x = p === 0 ? 0.28 : -0.28;
    addPerson(x, -0.78, col(passengerShirts[((opts.seed || 0) + p * 2) % passengerShirts.length]), 0.8, -0.05, false);
  }
  return { geo: people.toGeometry(), ink: outlineGeometry(ink.toGeometry()) };
}

// ---------------------------------------------------------------------------
// The auto
// ---------------------------------------------------------------------------
/**
 * Build an auto-rickshaw (loadAutoModel() must have resolved). Returns handles
 * to the animated parts.
 * opts.passengers: 0..2, opts.cap: driver wears a cap
 */
export function buildAuto(livery, opts = {}) {
  if (!template) throw new Error('buildAuto: call loadAutoModel() first');
  const T = template;
  const mats = sharedMaterials();
  const paint = paintMaterial(livery);

  const root = new THREE.Group();
  root.name = 'auto';
  const pivot = new THREE.Group(); // roll pivot (moved to the outer wheel line)
  const chassis = new THREE.Group(); // offset opposite to pivot
  root.add(pivot);
  pivot.add(chassis);

  const bodyMesh = new THREE.Mesh(T.chassis, paint);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  chassis.add(bodyMesh);
  chassis.add(new THREE.Mesh(T.chassisInk, mats.outline));

  const glass = new THREE.Mesh(T.glass, mats.glass);
  glass.renderOrder = 2;
  chassis.add(glass);
  chassis.add(new THREE.Mesh(T.head, mats.head));

  // tail lights (own material so brake lights can flare)
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.08, 0.05).multiplyScalar(1.6) });
  chassis.add(new THREE.Mesh(T.tail, tailMat));

  // livery decals
  const decalTex = decalTexture(livery);
  const decalMat = withSelfLight(
    new THREE.MeshToonMaterial({
      map: decalTex,
      transparent: true,
      alphaTest: 0.3,
      gradientMap: RAMP_HARD,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  const decal = new THREE.Mesh(T.decalGeo, decalMat);
  decal.renderOrder = 1;
  chassis.add(decal);

  // driver + passengers
  const people = buildPeople(livery, opts);
  const peopleMesh = new THREE.Mesh(people.geo, mats.people);
  peopleMesh.castShadow = true;
  chassis.add(peopleMesh);
  chassis.add(new THREE.Mesh(people.ink, mats.outlineThin));

  // ---- handlebar (rotates with steering)
  const handle = new THREE.Group();
  handle.position.copy(T.handlePivot);
  handle.add(new THREE.Mesh(T.handle, paint));
  chassis.add(handle);

  // ---- wheels
  const makeWheel = (w) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(w.geo, paint);
    m.castShadow = true;
    g.add(m);
    g.add(new THREE.Mesh(w.ink, mats.outlineThin));
    return g;
  };
  const rearWheels = [];
  for (const sx of [-1, 1]) {
    const w = makeWheel(T.wheelR);
    // the model has the right-hand wheel; mirror it for the left
    w.position.set(sx * Math.abs(T.rearPivot.x), T.rearPivot.y, T.rearPivot.z);
    if (sx > 0) w.scale.x = -1;
    chassis.add(w);
    rearWheels.push(w);
  }

  // ---- front assembly: fork, mudguard, wheel (yaws with steering)
  const front = new THREE.Group();
  front.position.copy(T.frontPivot);
  const faMesh = new THREE.Mesh(T.front, paint);
  faMesh.castShadow = true;
  front.add(faMesh);
  front.add(new THREE.Mesh(T.frontInk, mats.outlineThin));
  const frontWheel = makeWheel(T.wheelF);
  front.add(frontWheel);
  chassis.add(front);

  // ---- light glows
  const L = T.lights;
  const glowTex = opts.glowTexture;
  const tailGlows = [];
  const headGlows = [];
  if (glowTex) {
    const tailGlowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xff2a1a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 });
    for (const p of [L.tailL, L.tailR]) {
      const s = new THREE.Sprite(tailGlowMat);
      s.scale.set(0.5, 0.5, 1);
      s.position.copy(p).add(new THREE.Vector3(0, 0, -0.08));
      chassis.add(s);
      tailGlows.push(s);
    }
    const headGlowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xfff1d0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 });
    for (const p of [L.headL, L.headR]) {
      const s = new THREE.Sprite(headGlowMat);
      s.scale.set(0.6, 0.6, 1);
      s.position.copy(p).add(new THREE.Vector3(0, 0, 0.14));
      chassis.add(s);
      headGlows.push(s);
    }
  }

  // contact shadow blob (always under the auto)
  if (opts.shadowMaterial) {
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 3.3), opts.shadowMaterial);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.03;
    blob.renderOrder = 1;
    root.add(blob);
  }

  return {
    root,
    pivot,
    chassis,
    front,
    frontWheel,
    rearWheels,
    handle,
    tailMat,
    tailGlows,
    headGlow: headGlows[0] || null,
    headGlows,
    lensPos: new THREE.Vector3(0, (L.headL.y + L.headR.y) / 2, 0.96),
    exhaustPos: new THREE.Vector3(0.2, 0.24, -1.46),
    dispose() {
      decalTex.dispose();
      decalMat.dispose();
      tailMat.dispose();
      paint.dispose();
      people.geo.dispose();
      people.ink.dispose();
    },
  };
}
