import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GeoBuilder } from '../core/GeoBuilder.js';
import { PAINT, RAMP_HARD, WORLD_FX, withCityAO } from '../world/materials.js';
import { LAMPS, canopyPars } from '../world/roadLight.js';
import { ENV_PARS, ENV_AMBIENT, envUniforms } from '../world/envLight.js';
import { makeCanvas, canvasTexture, mulberry32 } from '../world/textures.js';
import { crackFalls } from './rearPane.js';
import { lamps, TAIL } from './lamps.js';
import autoUrl from './models/auto-rickshaw.glb?url';
import { buildDrdKit, animateCape } from './drdKit.js';
import { xmasParts, xmasMaterials } from './xmasKits.js';

// (the Indonesian auto's kit: optional, a checkout may leave Indonesia's files out: layouts/index.js)
const buildBajajKit = Object.values(import.meta.glob('./bajajKit.js', { eager: true }))[0]?.buildBajajKit || null;
// (Bangkok's tuk-tuk, a body of its own: optional in the same way)
const TUKTUK = Object.values(import.meta.glob('./tuktukKit.js', { eager: true }))[0] || null;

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
// (and the tuk-tuk's two more, vehicles/tuktukKit.js: its piping and fringe, its canopy's lining)
const SLOTS = ['body', 'mask', 'roof', 'trim', 'dark', 'floor', 'seat', 'chrome', 'amber', 'rim', 'tyre', 'roofSeam', 'accent', 'lining'];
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
  accent: [0.8, 0],
  lining: [0.4, 0],
};
// only the painted chassis panels get the livery stripes
const PATTERN_SLOTS = [SLOT.body, SLOT.mask];

// ---------------------------------------------------------------------------
// Shared materials
// ---------------------------------------------------------------------------
let shared = null;
// A touch of self-illumination keeps the autos (and the police) readable at night.
export const selfLight = { value: 0.06 };
export function setAutoSelfLight(v) {
  selfLight.value = v;
}
/** The autos' own light now (setAutoSelfLight's). */
export const autoSelfLightNow = () => selfLight.value;
// Snow lying on every auto's canopy (a mountain track: World.applyPreset): a
// little always in the hills, more while it snows. 0 everywhere else.
const autoSnow = { value: 0 };
// The realistic look (setVehicleLook smooth): a soft highlight instead of the comic band
const vehSmooth = { value: 0 };
export function setAutoSnow(v) {
  autoSnow.value = v;
}

// the headlamps' lens (every auto's, and the police's): glass over a silvered
// reflector, shaded by the light of day like the paint, and glowing when lit
const HEAD_GLASS = col('#8d97a2');
const HEAD_LIT = new THREE.Color(1.0, 0.95, 0.8).multiplyScalar(4);
const HEAD_OFF = new THREE.Color(0, 0, 0);
function headMaterial() {
  const m = withSelfLight(new THREE.MeshToonMaterial({ color: HEAD_GLASS, gradientMap: RAMP_HARD }));
  m.emissive.copy(lamps.on ? HEAD_LIT : HEAD_OFF);
  return m;
}
/**
 * The running lights on or off (World.applyPreset: on with the street
 * lights). The headlamps' lens and halos and the tail lamps follow
 * (lamps.js); brake lights and flashers don't care.
 */
/**
 * A city drawn for realism (World.applyPreset: the look's `inks` / `vehicleSmooth`):
 * the autos' and the police's ink outlines hidden, their comic light bands made
 * a smooth fall-off. Elsewhere the comic look.
 */
export function setVehicleLook({ inks = true, smooth = false } = {}) {
  const m = sharedMaterials();
  m.outline.visible = inks;
  m.outlineThin.visible = inks;
  vehSmooth.value = smooth ? 1 : 0;
  if (RAMP_HARD.userData.smooth === smooth) return;
  RAMP_HARD.userData.smooth = smooth;
  RAMP_HARD.minFilter = RAMP_HARD.magFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter;
  RAMP_HARD.needsUpdate = true;
}

// (the tuk-tuks' TAXI lamps, their coloured lamps, the line of light under their canopies: one material)
let tuktukLit = null;
/** (and the coloured light that line throws: on their insides, in the paint's shader, and on the road under them) */
const ledOn = { value: 1 };
const ledPools = new Map(); // livery.glow -> its pool's material
export function setAutoLamps(on) {
  lamps.on = on;
  ledOn.value = on ? 1 : 0;
  if (tuktukLit) tuktukLit.userData.on.value = ledOn.value;
  for (const m of ledPools.values()) m.visible = on;
  sharedMaterials().head.emissive.copy(on ? HEAD_LIT : HEAD_OFF);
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
/**
 * Whatever passes right by the camera dissolves, a fragment at a time, a
 * few metres from the lens: never a wall of paint in the shot, and it never
 * pops out of sight either (uLens 0: the player's own, which doesn't).
 */
export const LENS_FADE = /* glsl */ `
  if (uLens > 0.5) {
    float lensD = length(vViewPosition);
    if (lensD < 2.0 && smoothstep(0.6, 2.0, lensD) < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
  }`;

/** The materials every auto shares (people, glass, ink); the police vehicles use them too. */
export function sharedMaterials() {
  if (shared) return shared;
  shared = {
    people: withCityAO(peopleMaterial()),
    glass: glassMaterial(),
    head: headMaterial(),
    outline: makeOutlineMaterial(0.022),
    outlineThin: makeOutlineMaterial(0.014),
  };
  return shared;
}

let GARLAND = null;
/**
 * A marigold garland, the way autos are dressed for a festival: tied at the two top corners
 * of the windscreen and hanging on the outside of the glass, every flower of it lying
 * on the glass's own curve (measured from the model: it bows out to the middle and
 * leans out to its foot), so none of it passes through. One set of flowers, shared by every auto.
 */
function festiveGarland() {
  if (GARLAND) return GARLAND;
  const cols = ['#f58a0c', '#ffb31a', '#ef7a00', '#ffc42e'].map((c) => new THREE.Color(c));
  const RED = new THREE.Color('#d6246e');
  const LEAF = new THREE.Color('#2f7d32');
  const parts = [];
  const R = 0.04;
  const flower = new THREE.IcosahedronGeometry(1, 1);
  // the windscreen's outside at (x, y)
  const glassZ = (x, y) => 0.652 - 0.337 * x * x + (1.6 - y) * 0.42;
  const add = (x, y, c, size = 1) => {
    const g = flower.clone().scale(R * size, R * size, R * size * 0.8).translate(x, y, glassZ(x, y) + R * size * 0.8 + 0.012);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
  };
  const N = 24;
  const half = 0.49;
  const top = 1.565;
  const sag = 0.17;
  for (let k = 0; k <= N; k++) {
    const t = k / N;
    add(-half + 2 * half * t, top - sag * 4 * t * (1 - t), k % 6 === 0 ? LEAF : cols[k % cols.length], k % 6 === 0 ? 0.78 : 1);
  }
  // the knots it's tied by, up at the corners
  for (const x of [-half, half]) add(x, top + 0.012, LEAF, 1.05);
  // and a short string hanging from the middle
  for (let q = 1; q <= 3; q++) add(0, top - sag - q * 0.062, q === 3 ? RED : cols[q % cols.length], q === 3 ? 1.15 : 0.92);
  flower.dispose();
  const geometry = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  GARLAND = { geometry, material: new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP_HARD }) };
  return GARLAND;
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
        // a little behind the body: past its silhouette it still shows, but it
        // can't poke through small details as black shards
        mvPosition.z -= 0.06;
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
export function outlineGeometry(geom) {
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
    accent: col(livery.accent || livery.stripe),
    lining: col(livery.lining || livery.roof),
  };
  if (livery.kit === 'tuktuk') {
    // (the windscreen's surround in a colour of its own; bright chequer plate; a bench in plain
    // sight all race, not the deep shade under a closed cab the shader keeps the others' seats in)
    palette.mask = col(livery.mask || livery.trim);
    palette.floor = col('#7d8288');
    palette.seat = col(livery.seat).multiplyScalar(2);
  }
  const uniforms = {
    uPalette: { value: SLOTS.map((s) => palette[s]) },
    uSlotFx: { value: SLOTS.map((s) => new THREE.Vector2(...SLOT_FX[s])) },
    uTrim: { value: col(livery.trim) },
    uStripe: { value: col(livery.stripe) },
    uKit: { value: livery.kit === 'tuktuk' ? 3 : livery.kit === 'drd' ? 2 : livery.kit === 'bajaj' ? 1 : 0 },
    uLens: { value: 1 },
    uBlink: { value: new THREE.Vector2() }, // the front indicators' flash: left, right (lamps.js)
    uGlowC: { value: col(livery.glow || '#000000') },
    uLedOn: ledOn,
    selfLight,
    autoSnow,
    uVehSmooth: vehSmooth,
  };
  // (both sides of every surface: the model's panels, canopy, floor and wheel discs are single
  // sheets, and from inside the cab, from below or from a wheel's inner side their backs weren't
  // drawn: the street showed through the canopy's back, the floor, the tyres, the user's
  // screenshots, 2026-12-05. Its shadow as before: cast by the back faces)
  const m = new THREE.MeshToonMaterial({ gradientMap: RAMP_HARD, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  m.userData.lens = uniforms.uLens;
  m.userData.blink = uniforms.uBlink;
  const N = SLOTS.length;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    envUniforms(shader);
    for (const k of ['uEnvLamps', 'uLampLight', 'uCityGlow', 'uWet']) shader.uniforms[k] = WORLD_FX[k];
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        attribute float aSlot;
        attribute vec3 aPos;
        uniform vec3 uPalette[${N}];
        uniform vec2 uSlotFx[${N}];
        uniform vec2 uBlink;
        varying vec3 vPaint;
        varying vec3 vObj;
        varying vec3 vFx;
        varying float vMetal;
        varying float vCanvas;
        varying float vStuff;
        varying float vUpN;
        varying vec3 vAutoW;`
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        vUpN = normalize(mat3(modelMatrix) * objectNormal).y;
        vAutoW = (modelMatrix * vec4(transformed, 1.0)).xyz;
        int si = int(aSlot + 0.5);
        vPaint = uPalette[si];
        // (the seats, always in the canopy's shade: through the rear window they read as a flat pale
        // panel, the cab's own ambient shade being kept off the autos: PostFX, 6 Dec)
        if (si == ${SLOT.seat}) vPaint *= 0.42;
        vFx = vec3(uSlotFx[si], (${PATTERN_SLOTS.map((s) => `si == ${s}`).join(' || ')}) ? 1.0 : 0.0);
        vMetal = si == ${SLOT.chrome} ? 1.0 : 0.0;
        vCanvas = (si == ${SLOT.roof} || si == ${SLOT.roofSeam}) ? 1.0 : 0.0;
        // (what the tuk-tuk's open cab is made of: 1 vinyl, 2 the floor's chequer plate)
        vStuff = si == ${SLOT.floor} ? 2.0 : (si == ${SLOT.seat} || si == ${SLOT.accent} || si == ${SLOT.lining}) ? 1.0 : 0.0;
        // the front indicators (the amber lenses up in the corners under the windscreen):
        // their outer glass glows, and flashes; the housing's inside, seen through the
        // cab from behind, is plain amber plastic
        if (si == ${SLOT.amber} && aPos.z > 0.55 && aPos.y > 0.99 && abs(aPos.x) > 0.3) {
          float outer = step(0.35, dot(normal, vec3(sign(aPos.x) * 0.5, 0.0, 0.87)));
          vFx.y = (vFx.y + (aPos.x > 0.0 ? uBlink.x : uBlink.y)) * outer;
        }
        vObj = aPos;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        // (the canvas's sags and creases on its outside only: on its inside, seen through the
        // windscreen, they broke the hard light band into dark and orange blotches, 2026-12-06)
        if (vCanvas > 0.5 && gl_FrontFacing) {
          vec3 cp = -vViewPosition;
          vec3 dpx = dFdx(cp), dpy = dFdy(cp);
          float h = canvasH(vObj) * 0.02;
          float dhx = dFdx(h), dhy = dFdy(h);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
          normal = normalize(abs(det) * normal - grad);
        }`
      )
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform vec3 uTrim;
        uniform vec3 uStripe;
        uniform float uKit;
        uniform float selfLight;
        uniform vec3 uGlowC;
        uniform float uLedOn;
        uniform float uLens;
        uniform float autoSnow;
        uniform float uVehSmooth;
        varying vec3 vPaint;
        varying vec3 vObj;
        varying vec3 vFx;
        varying float vMetal;
        varying float vCanvas;
        varying float vStuff;
        varying float vUpN;
        varying vec3 vAutoW;
        ${ENV_PARS}
        ${canopyPars(PAINT.lite ? LAMPS.lite : LAMPS.full)}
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
        }
        // the canopy's canvas, as a height (metres x 1): sagging between the bows it is
        // stretched over (every 42 cm along), creased where it is pulled, wrinkled finer
        float canvasH(vec3 p) {
          float bows = 1.0 - abs(sin(p.z * 7.48));
          float creases = vnoise(p * vec3(7.0, 2.5, 3.0)) * 0.6 + vnoise(p * vec3(19.0, 6.0, 11.0)) * 0.4;
          return bows * 0.55 + creases * 0.7;
        }`
      )
      .replace(
        '#include <lights_toon_pars_fragment>',
        /* glsl */ `#include <lights_toon_pars_fragment>
        // hard-edged painted highlight on top of the toon diffuse
        void RE_Direct_Painted(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight) {
          // (no stronger than the midday sun: our headlamp on the back of the auto just ahead burnt it white)
          IncidentLight capped = directLight;
          capped.color = min(directLight.color, vec3(3.6));
          RE_Direct_Toon(capped, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
          vec3 h = normalize(directLight.direction + geometryViewDir);
          float nh = max(dot(geometryNormal, h), 0.0);
          float spec = smoothstep(0.95, 0.962, nh) + smoothstep(0.84, 0.855, nh) * 0.22;
          // (the realistic look: a soft sheen, no painted band)
          spec = mix(spec, pow(nh, 70.0) * 0.9 + pow(nh, 14.0) * 0.1, uVehSmooth);
          // (none on the canopy's canvas: its creases broke the hard band into sharp tan blotches
          // that read as holes in the cloth with a low sun ahead, the user's 2026-12-04 screenshots)
          reflectedLight.directSpecular += capped.color * spec * vFx.x * 0.42 * (1.0 - vCanvas);
          // (the canvas has a dull sheen of its own, whatever its dye: a black one was a flat cut-out
          // by day too; too broad and faint to break into blotches: roadLight.js canopyPars)
          reflectedLight.directSpecular += capped.color * vCanvas * (gl_FrontFacing ? 1.0 : 0.0) * saturate(dot(geometryNormal, directLight.direction)) * (0.008 + 0.035 * pow(nh, 9.0))
            // (the tuk-tuk's is vinyl, not cloth: a tighter, brighter shine along its curve)
            * (uKit > 2.5 ? 0.55 + 2.2 * pow(nh, 24.0) : 1.0);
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
          if (uKit > 2.5) {
            // Bangkok's (vehicles/tuktukKit.js): lines drawn along the panels' edges with a fine
            // brush, one in the stripe's colour and a thinner one in the trim's inside it
            float tub = step(vObj.z, -0.38);
            float line = tub * bandY(y, 0.7, 0.711, aa) + tub * bandY(y, 0.45, 0.456, aa);
            float thin = tub * bandY(y, 0.69, 0.695, aa);
            float face = step(0.55, vObj.z) * step(vPaint.x + vPaint.y + vPaint.z, 9.0);
            float ax = max(fwidth(vObj.x) * 0.75, 0.001);
            // (round the shell's face: along its foot, under the windscreen, up beside the pods)
            float inF = step(abs(vObj.x), 0.392) * step(y, 1.146);
            line += face * inF * step(0.41, y) * (bandY(y, 0.425, 0.434, aa) + bandY(y, 1.128, 1.137, aa) + bandY(abs(vObj.x), 0.381, 0.389, ax) * step(0.425, y) * step(y, 1.137));
            thin += face * inF * step(0.41, y) * (bandY(y, 0.443, 0.447, aa) + bandY(y, 1.115, 1.119, aa));
            paint = mix(paint, uStripe, clamp(line, 0.0, 1.0));
            paint = mix(paint, uTrim, clamp(thin, 0.0, 1.0));
          } else if (uKit > 1.5) {
            // Dr. D's (vehicles/drdKit.js): riveted gunmetal plates, their seams dark, gold bands
            // (a wide one under the windscreen, a thin one round the tub's waist), rust coming
            // through, scratches, and a gold chevron down the cowl's face
            float sideP = step(0.45, abs(vObj.x));
            float az = max(fwidth(vObj.z) * 0.75, 0.001);
            // (the rear tub's plates are drdKit's own, bevelled, with their own rivets: 13 Dec)
            float seam = bandY(y, 0.62, 0.632, aa) * sideP;
            seam = max(seam, cowl * sideP * bandY(vObj.z, 0.296, 0.308, az));
            paint = mix(paint, vec3(0.05, 0.055, 0.06), clamp(seam, 0.0, 1.0) * 0.9);
            // rivets along the seams (every 7 cm), raised and catching the light
            float rz = abs(fract(vObj.z * 14.0) - 0.5) / 14.0;
            float riv = smoothstep(0.0085, 0.006, length(vec2(rz, min(abs(y - 0.655), abs(y - 0.598))))) * sideP;
            paint = mix(paint, vec3(0.78, 0.8, 0.82), riv * 0.8);
            paint = mix(paint, uTrim, cowl * bandY(y, 0.905, 0.99, aa));
            paint = mix(paint, uTrim, (1.0 - cowl) * bandY(y, 0.95, 0.975, aa));
            float vy = 0.36 + 0.9 * abs(vObj.x);
            paint = mix(paint, uTrim, step(0.7, vObj.z) * step(abs(vObj.x), 0.5) * bandY(y, vy - 0.015, vy + 0.015, aa * 1.5));
            // rust where the water runs and sits, and bright scratches
            // (13 Dec: fewer, darker: the old orange blotches read as camouflage)
            float rust = smoothstep(0.7, 0.86, vnoise(vObj * vec3(13.0, 21.0, 13.0)) * 0.6 + vnoise(vObj * 47.0) * 0.4);
            rust *= 0.25 + 0.75 * smoothstep(0.9, 0.25, y);
            paint = mix(paint, vec3(0.2, 0.11, 0.06), rust * 0.34);
            float scr = smoothstep(0.93, 0.97, vnoise(vObj * vec3(60.0, 4.0, 60.0)));
            paint = mix(paint, vec3(0.72, 0.74, 0.76), scr * 0.35);
          } else if (uKit > 0.5) {
            // Jakarta's: a band of the trim colour low round the whole body, a white
            // and a stripe-colour pinstripe over it, rising into a point on the doors
            float rise = cowl * (1.0 - step(0.52, vObj.z)) * max(0.0, 0.11 - abs(vObj.z - 0.2) * 0.5) * step(0.6, abs(vObj.x));
            float b0 = 0.32 + rise;
            // (not on the front mudguard: it is plain)
            float shell = step(vObj.z, 0.985);
            paint = mix(paint, uTrim, shell * bandY(y, b0, b0 + 0.07, aa));
            paint = mix(paint, vec3(0.95), shell * bandY(y, b0 + 0.07, b0 + 0.088, aa));
            paint = mix(paint, uStripe, shell * bandY(y, b0 + 0.088, b0 + 0.104, aa));
            // the reflective V across the cowl's face, from the mudguard up to the lamps
            float vy = 0.43 + 0.75 * abs(vObj.x);
            paint = mix(paint, uStripe, shell * step(0.66, vObj.z) * step(abs(vObj.x), 0.46) * bandY(y, vy - 0.02, vy + 0.02, aa * 1.5));
            // a white band under the windscreen, a stripe-colour line round the tub's waist
            paint = mix(paint, vec3(0.95), cowl * bandY(y, 0.9, 0.975, aa));
            paint = mix(paint, uTrim, cowl * bandY(y, 0.975, 0.99, aa));
            paint = mix(paint, uStripe, (1.0 - cowl) * bandY(y, 0.835, 0.85, aa));
            paint = mix(paint, vec3(0.06), (1.0 - cowl) * bandY(y, 0.85, 0.862, aa));
          } else {
          // band under the windscreen with a pinstripe below it (Delhi CNG autos)
          paint = mix(paint, uTrim, cowl * bandY(y, 0.905, 0.99, aa));
          paint = mix(paint, uStripe, cowl * bandY(y, 0.868, 0.89, aa));
          // waist stripe round the passenger tub
          paint = mix(paint, uStripe, (1.0 - cowl) * bandY(y, 0.62, 0.665, aa));
          paint = mix(paint, vec3(0.92), (1.0 - cowl) * bandY(y, 0.598, 0.61, aa));
          }
        }
        if (vCanvas > 0.5 && !gl_FrontFacing) {
          // the canvas's inside: plain and in its own shade, the roof over the passengers
          paint *= 0.62;
        } else if (vCanvas > 0.5) {
          // canvas: a fine weave (fading out before it would shimmer), dust settled in the sags
          float wv = sin(vObj.x * 520.0) * sin((vObj.y + vObj.z) * 520.0);
          float fw = fwidth(vObj.x * 520.0) + fwidth((vObj.y + vObj.z) * 520.0);
          paint *= 1.0 + wv * 0.07 * (1.0 - smoothstep(0.6, 1.6, fw));
          paint *= 0.9 + 0.2 * canvasH(vObj) * 0.6;
        }
        if (uKit > 2.5 && vStuff > 1.5) {
          // the tuk-tuk's floor: chequer plate, short raised bars turned this way and that in
          // turn, each bright along the top and in shade down one side, the steel between them
          // scuffed and dirtier (fading to its plain tone before it would shimmer)
          vec2 cq = vObj.xz * 21.0;
          vec2 cc = floor(cq);
          vec2 cf = cq - cc - 0.5;
          float ct = mod(cc.x + cc.y, 2.0) * 2.0 - 1.0;
          vec2 cb = vec2(cf.x + ct * cf.y, cf.y - ct * cf.x) * 0.7071;
          float bar = 1.0 - smoothstep(0.75, 1.0, length(cb / vec2(0.46, 0.135)));
          float side = smoothstep(-0.13, 0.13, cb.y * ct);
          float cw = 1.0 - smoothstep(0.35, 1.1, fwidth(cq.x) + fwidth(cq.y));
          float scuff = vnoise(vObj * vec3(60.0, 1.0, 9.0));
          paint *= mix(1.0, (0.72 + 0.2 * scuff) + bar * (0.35 + 0.5 * side), cw);
        } else if (uKit > 2.5 && vStuff > 0.5) {
          // vinyl (the bench, the saddle, the roll, the lining): a leather grain pressed into it
          vec3 vg = vObj * 420.0;
          float vw = 1.0 - smoothstep(0.8, 2.4, fwidth(vg.x) + fwidth(vg.y) + fwidth(vg.z));
          paint *= 1.0 + (vnoise(vg) - 0.5) * 0.2 * vw;
        }
        // brush-stroke tone variation + road grime creeping up from the wheels
        float n = vnoise(vObj * vec3(5.0, 9.0, 5.0)) * 0.6 + vnoise(vObj * 21.0) * 0.4;
        paint *= 0.9 + 0.2 * n;
        paint *= mix(0.72, 1.0, smoothstep(0.18, 0.62, vObj.y + n * 0.08));
        diffuseColor.rgb *= paint;
        // snow (a mountain track): lying in clumps on the canopy's top, thicker towards its middle
        if (autoSnow > 0.001) {
          float sn = vnoise(vObj * vec3(7.0, 3.0, 7.0)) * 0.65 + vnoise(vObj * 23.0) * 0.35;
          float lie = smoothstep(0.55, 0.85, vUpN) * smoothstep(1.32, 1.5, vObj.y);
          lie *= smoothstep(0.62, 0.3, sn - autoSnow * 0.32 + length(vObj.xz) * 0.12);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.96, 1.0), clamp(lie * (0.55 + 0.45 * autoSnow), 0.0, 1.0));
        }
        ${LENS_FADE}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * (selfLight + vFx.y);
        if (uKit > 2.5 && vCanvas < 0.5) {
          // (a tuk-tuk after dark: the line of light under its canopy, on whatever is near it)
          float led = uLedOn * exp(-max(1.74 - vObj.y, 0.0) * 2.6) * step(abs(vObj.x), 0.665) * step(-1.56, vObj.z) * smoothstep(0.8, 0.5, vObj.z);
          totalEmissiveRadiance += (diffuseColor.rgb * 1.5 + 0.05) * uGlowC * led;
        }`
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
        ${ENV_AMBIENT}
        #if NUM_HEMI_LIGHTS > 0
          float fres = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
          reflectedLight.indirectDiffuse += hemisphereLights[0].skyColor * diffuseColor.rgb * smoothstep(0.55, 0.82, fres) * 0.5;
          // a soft fill from the camera's side: with the sun ahead, all we ever see of an auto is its shaded back
          reflectedLight.indirectDiffuse += dot(hemisphereLights[0].skyColor, vec3(0.333)) * diffuseColor.rgb * (1.0 - fres) * (1.0 - fres) * 0.3;
        #endif
        if (vCanvas > 0.5 && gl_FrontFacing) {
          vec3 cN = inverseTransformDirection(normal, viewMatrix);
          #if NUM_HEMI_LIGHTS > 0
            // the sky on the cloth: most on the roof's top and where it curves away from us
            float cEdge = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
            reflectedLight.indirectSpecular += hemisphereLights[0].skyColor * (0.012 + 0.025 * max(cN.y, 0.0) + 0.07 * cEdge * cEdge * cEdge) * vCityAO
              // (vinyl shows more of it, streaked where it's pulled over the bows)
              * (uKit > 2.5 ? 0.25 + 0.75 * canvasH(vObj) : 1.0);
          #endif
          reflectedLight.indirectSpecular += canopyLit(vAutoW, cN, normalize(cameraPosition - vAutoW));
        }`
      )
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        /* glsl */ `vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
        // sky reflections (world/envLight.js): the paint's clear coat shows the sky and the
        // road, by its angle; chrome is nearly all reflection; canvas and rubber hardly any
        if (uEnv > 0.001) {
          vec3 eV = normalize(vViewPosition);
          float eNdv = saturate(dot(normal, eV));
          vec3 eR = inverseTransformDirection(reflect(-eV, normal), viewMatrix);
          // (the clear coat shows a lamp or a bright sky as a highlight, never so bright the
          // paint goes white under it: chrome takes the full range)
          vec3 env = min(envDome(eR), vec3(mix(1.5, 5.0, vMetal)));
          float eGloss = vFx.x * vFx.x;
          // (a clear coat's own curve: a few per cent head on, rising only towards a glance; it
          // was 16% head on and half the sky at the side, so in a bright place a panel read as glass
          // or chrome, its colour lost: the user's "too white, glassy", 2026-12-04)
          float eG = 1.0 - eNdv;
          float eG2 = eG * eG;
          // (canvas is matte: it takes next to none of the sky)
          float eK = mix((0.06 + 0.6 * eG2 * eG2) * eGloss, 0.8, vMetal) * uEnv * (1.0 - vCanvas * 0.9);
          outgoingLight = outgoingLight * (1.0 - eK * mix(0.45, 0.9, vMetal)) + env * eK * 1.25;
        }
        #if NUM_HEMI_LIGHTS > 0
          else if (uKit > 2.5 && vMetal > 0.5) {
            // the tuk-tuk's chrome where there are no sky reflections (phones): the sky over a
            // dark line of street over the road, read off which way it faces, so its bars and
            // lamp rims look like metal and not white plastic
            float mY = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix).y;
            vec3 mC = mix(hemisphereLights[0].groundColor * 0.55, hemisphereLights[0].skyColor * 0.85, smoothstep(0.0, 0.3, mY));
            mC *= 1.0 - 0.8 * exp(-(mY - 0.03) * (mY - 0.03) * 90.0);
            outgoingLight = outgoingLight * mix(0.34, 0.75, smoothstep(0.25, 0.9, abs(mY))) + mC * 0.6;
          }
        #endif`
      );
  };
  m.customProgramCacheKey = () => 'autoPaint';
  return m;
}

/**
 * The tail lamps: one mesh, each side as bright as its own (uSide: left,
 * right, times the red; lamps.js TAIL), so one can flash while the other
 * doesn't, in the one draw. The model's left is +X.
 */
function tailMaterial() {
  const side = { value: new THREE.Vector2(TAIL.run, TAIL.run) };
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.08, 0.05) });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSide = side;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vLeft;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeft = step(0.0, position.x);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uSide;\nvarying float vLeft;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.rgb *= mix(uSide.y, uSide.x, vLeft);');
  };
  m.customProgramCacheKey = () => 'autoTail';
  m.userData.side = side;
  return m;
}

/**
 * The rear window's cracks (crack: its rectangle, [x0, y0, x1, y1] in the chassis's
 * frame): Combat raises `level` as rounds and blasts land on the back of the auto
 * (the user's call, 2026-12-06: cracked, then breaking piece by piece, then gone):
 * a spider of cracks from where it was first struck, the pane's pieces outlined in
 * white as it goes, each piece falling out at its own level, all of it at 1.
 */
const CRACK_GLSL = /* glsl */ `
  if (uCrack > 0.001) {
    vec2 cuv = (vGl.xy - uRect.xy) / (uRect.zw - uRect.xy);
    float best = 9.0, second = 9.0, cid = 0.0;
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      vec2 site = vec2((mod(fi, 3.0) + 0.2 + 0.6 * crackHash(fi * 7.1 + uCrackSeed)) / 3.0, (floor(fi / 3.0) + 0.2 + 0.6 * crackHash(fi * 3.7 + uCrackSeed * 1.3)) / 2.0);
      float d = length((cuv - site) * vec2(2.0, 1.0));
      if (d < best) { second = best; best = d; cid = fi; } else if (d < second) { second = d; }
    }
    // (this piece gone once the level passes its own: CRACK_FALL in JS has the same)
    if (uCrack >= 1.0 || uCrack > 0.45 + 0.5 * crackHash(cid * 5.3 + uCrackSeed)) discard;
    float edge = (1.0 - smoothstep(0.0, 0.012 + 0.01 * uCrack, second - best)) * smoothstep(0.12, 0.45, uCrack);
    vec2 c0 = vec2(0.3 + 0.4 * crackHash(uCrackSeed * 9.1), 0.35 + 0.3 * crackHash(uCrackSeed * 4.7));
    vec2 dv = (cuv - c0) * vec2(2.0, 1.0);
    float r = length(dv);
    float ang = atan(dv.y, dv.x);
    float spokes = abs(sin(ang * 4.5 + uCrackSeed * 6.0 + sin(r * 18.0) * 0.4));
    float spider = (1.0 - smoothstep(0.0, 0.05, spokes * r * 3.0)) * (1.0 - smoothstep(0.08, 0.1 + 0.9 * uCrack, r));
    float ring = (1.0 - smoothstep(0.0, 0.01, abs(r - 0.11 - 0.04 * sin(ang * 3.0)))) * step(0.18, uCrack);
    float crack = max(max(edge, spider), ring);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.96, 1.0), crack * 0.9);
    // (and the pane goes milky round the breaks as it takes more)
    diffuseColor.a = max(max(diffuseColor.a, crack * 0.85), 0.14 * smoothstep(0.15, 0.9, uCrack));
  }
`;

/** Tinted glass with painted diagonal reflection streaks (crack: a rear pane's rectangle, see CRACK_GLSL). */
function glassMaterial(crack = null) {
  // one pass (see Rain.js): the panes are one faint tint, so the order
  // they blend in barely shows, and the draw calls halve
  // (a faint tint: at 15% with the sky in it the driver and passengers behind it went pale and
  // hazy, the user's "the front window glass is not clear, earlier was clearer", 2026-12-06)
  const m = new THREE.MeshBasicMaterial({ color: 0x7fa2c0, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  if (crack) {
    m.userData.crack = { value: 0 };
    m.userData.crackSeed = { value: Math.random() * 100 };
    m.userData.rect = { value: new THREE.Vector4(...crack) };
  }
  m.onBeforeCompile = (shader) => {
    envUniforms(shader);
    if (crack) {
      shader.uniforms.uCrack = m.userData.crack;
      shader.uniforms.uCrackSeed = m.userData.crackSeed;
      shader.uniforms.uRect = m.userData.rect;
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGl;\nvarying vec3 vGlV;\nvarying vec3 vGlN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGl = position;\nvGlN = normalMatrix * normal;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvGlV = -mvPosition.xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGl;\nvarying vec3 vGlV;\nvarying vec3 vGlN;\n${ENV_PARS}${crack ? '\nuniform float uCrack;\nuniform float uCrackSeed;\nuniform vec4 uRect;\nfloat crackHash(float n) { return fract(sin(n) * 43758.5453); }' : ''}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        if (uEnv > 0.001) {
          // sky reflections (world/envLight.js): the sky and the street in the screen, in
          // place of the painted streaks, more of it the flatter you look across the pane
          vec3 gV = normalize(vGlV);
          // (the pane's own smooth normal: one made from screen derivatives broke up along the
          // windscreen's triangles and crawled as the auto moved, the user's flickering windscreen)
          vec3 gN = normalize(vGlN);
          gN *= sign(dot(gN, gV) + 1e-4);
          vec3 gR = inverseTransformDirection(reflect(-gV, gN), viewMatrix);
          float gF = envFresnel(saturate(dot(gN, gV)), 0.06);
          // (glass reflects a few per cent head on: at 22% a rear window read as a navy hole, the
          // passengers and the road beyond it gone)
          // (and less again on 6 Dec: clear glass shows what's behind it head on, the sky only at a glance)
          float gK = (0.025 + 0.6 * gF) * uEnv;
          diffuseColor.rgb = mix(diffuseColor.rgb, envDome(gR), gK);
          diffuseColor.a = mix(diffuseColor.a, 0.85, gK * 0.7);
        } else {
        float s = fract((vGl.x * 0.8 + vGl.y + vGl.z * 0.3) * 1.1);
        float streak = step(0.1, s) * step(s, 0.155) + step(0.2, s) * step(s, 0.22);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), streak * 0.8);
        diffuseColor.a = mix(diffuseColor.a, 0.32, streak);
        }
        ${crack ? CRACK_GLSL : ''}`
      );
  };
  m.customProgramCacheKey = () => (crack ? 'autoGlassCrack' : 'autoGlass');
  return m;
}

/**
 * The glass cut in two: the rear window (every triangle behind z = -0.6), which each
 * auto gets a pane of its own of, to crack and break (CRACK_GLSL), and the rest.
 * Returns { front, rear, rect: [x0, y0, x1, y1] of the rear one }.
 */
function splitRearGlass(geo) {
  const pos = geo.attributes.position;
  const idx = geo.index;
  const front = [];
  const rear = [];
  const rect = [Infinity, Infinity, -Infinity, -Infinity];
  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t);
    const b = idx.getX(t + 1);
    const c = idx.getX(t + 2);
    const back = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3 < -0.6;
    (back ? rear : front).push(a, b, c);
    if (!back) continue;
    for (const i of [a, b, c]) {
      rect[0] = Math.min(rect[0], pos.getX(i));
      rect[1] = Math.min(rect[1], pos.getY(i));
      rect[2] = Math.max(rect[2], pos.getX(i));
      rect[3] = Math.max(rect[3], pos.getY(i));
    }
  }
  const part = (list) => {
    const g = geo.clone();
    g.setIndex(list);
    return g;
  };
  return { front: part(front), rear: rear.length ? part(rear) : null, rect };
}

// ---------------------------------------------------------------------------
// Model template (loaded once, shared by every auto)
// ---------------------------------------------------------------------------
let template = null;
let loading = null;

/** Load and prepare the auto model. Call (and await) before buildAuto(). */
export function loadAutoModel() {
  loading ||= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(autoUrl).then((gltf) => (template = prepareTemplate(gltf)));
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

/**
 * A tail lamp's halo: a soft light (a gaussian, no edge), warm white where the
 * lamp is, red round it, faint red further out, as a lit lens glows through haze.
 */
let TAIL_GLOW_TEX = null;
function tailGlowTexture() {
  if (TAIL_GLOW_TEX) return TAIL_GLOW_TEX;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const r = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2) / (S / 2);
      const core = Math.exp(-r * r * 40); // (the lamp itself, through the haze)
      const halo = Math.exp(-r * r * 7) * (1 - Math.min(1, r) ** 4); // (its light round it)
      const i = (y * S + x) * 4;
      img.data[i] = Math.round(255 * Math.min(1, 0.85 * halo + core));
      img.data[i + 1] = Math.round(255 * Math.min(1, 0.12 * halo + 0.75 * core));
      img.data[i + 2] = Math.round(255 * Math.min(1, 0.08 * halo + 0.6 * core));
      img.data[i + 3] = Math.round(255 * Math.min(1, 0.7 * halo + core * 0.3));
    }
  }
  g.putImageData(img, 0, 0);
  TAIL_GLOW_TEX = new THREE.CanvasTexture(c);
  return TAIL_GLOW_TEX;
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
const ATLAS = { w: 1024, h: 640 };
const R_SLOGAN = [0, 0, 1024, 176];
const R_PLATE = [0, 192, 384, 320];
const R_CNG = [400, 192, 528, 320];
const R_PLATE_FRONT = [544, 192, 800, 320]; // (2:1, two lines)
const R_SIDE = [0, 336, 640, 416];
// (the Indonesian kit's own stickers: the door's diamond, the windscreen's band)
const R_KIT_MEDAL = [640, 336, 816, 512];
const R_KIT_BAND = [0, 416, 640, 512];
// (every auto's own tag, painted across its rear panel over the plate, in its own language)
const R_TAG = [0, 520, 372, 640];

function remapUV(geom, r) {
  const uv = geom.attributes.uv;
  const u0 = r[0] / ATLAS.w, u1 = r[2] / ATLAS.w;
  const v0 = 1 - r[3] / ATLAS.h, v1 = 1 - r[1] / ATLAS.h;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return geom;
}

/**
 * The side mirrors made round, as a real auto's are (the user's call): the
 * model's heads came out of its simplification as octagons. Each one, measured
 * off auto-rickshaw.glb (c: the middle of its chrome glass; n: the way the
 * glass faces, back at the driver), is cut out of the chassis and a round one
 * put on the same stalk: the glass, a lip round it, and the housing domed out
 * in front.
 */
const MIRRORS = [
  { c: [0.7267, 1.4933, 0.5348], n: [-0.0164, 0.0345, -0.9993] },
  { c: [-0.7121, 1.4866, 0.5341], n: [-0.0185, 0.0764, -0.9969] },
];
const MIRROR_GLASS = 0.064; // m: the glass's radius (the octagons' corners were at 0.068)

function roundMirrors(slots) {
  if (!slots.dark || !slots.chrome) return;
  const R = MIRROR_GLASS;
  // the housing's outline, turned round the glass's axis: (radius, along it: + behind
  // the glass, toward the driver; - in front), from the middle of the back round to the lip
  const outline = [
    [0, -0.032],
    [0.02, -0.031],
    [0.04, -0.029],
    [R - 0.006, -0.025],
    [R + 0.005, -0.019],
    [R + 0.009, -0.011],
    [R + 0.009, -0.003],
    [R + 0.006, 0.003],
    [R + 0.001, 0.004],
    [R - 0.002, -0.001], // (the lip's inside, just past the glass's edge)
  ].map(([r, a]) => new THREE.Vector2(r, a));
  const v = new THREE.Vector3();
  const plain = (g) => {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    return g;
  };
  const add = { dark: [slots.dark], chrome: [slots.chrome] };
  for (const m of MIRRORS) {
    const c = new THREE.Vector3(...m.c);
    const n = new THREE.Vector3(...m.n).normalize();
    // out with the old head: every triangle wholly inside where the new one goes
    const inside = (pos, i) => {
      v.fromBufferAttribute(pos, i).sub(c);
      const along = v.dot(n);
      return along > -0.036 && along < 0.009 && v.addScaledVector(n, -along).length() < 0.075;
    };
    for (const slot of ['dark', 'chrome']) {
      const g = slots[slot];
      const pos = g.attributes.position;
      const idx = g.index.array;
      const keep = [];
      for (let t = 0; t < idx.length; t += 3) {
        if (inside(pos, idx[t]) && inside(pos, idx[t + 1]) && inside(pos, idx[t + 2])) continue;
        keep.push(idx[t], idx[t + 1], idx[t + 2]);
      }
      g.setIndex(keep);
    }
    // in with the round one: built round +y (the glass's way), then turned to face n
    const place = new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n), new THREE.Vector3(1, 1, 1));
    add.dark.push(plain(new THREE.LatheGeometry(outline, 28)).applyMatrix4(place));
    add.chrome.push(plain(new THREE.CircleGeometry(R, 28).rotateX(-Math.PI / 2)).applyMatrix4(place));
  }
  slots.dark = mergeGeometries(add.dark);
  slots.chrome = mergeGeometries(add.chrome);
}

// ---------------------------------------------------------------------------
// The wiper
// ---------------------------------------------------------------------------
/**
 * The windscreen's outside, z at (x, y) in the chassis frame: fitted to
 * auto-rickshaw.glb's glass (raycast every 3 cm across, 1.5 cm up: 3.6 mm out
 * on average, 12 at the far top corners). It bows back to its sides and curves
 * over harder near the top, so nothing flat would do: the wiper rides on this.
 */
const SCREEN = [0.77959, -0.3991, -0.35329, -0.08947, -0.62598, 0.7242, 1.44708, 0.09185];
const SCREEN_TOP = 1.6; // m: the glass's top edge, in the middle (the frame above it)
export function screenZ(x, y) {
  const X = x * x;
  const Y = y - 1.35;
  const c = SCREEN;
  return c[0] + Y * (c[1] + Y * (c[2] + Y * c[3])) + X * (c[4] + Y * (c[5] + Y * c[6]) + X * c[7]);
}
/** Sweeps across the glass and back, a second or so each (a monsoon's fast setting). */
const WIPE_RATE = 0.9;
/** It's raining: every auto's wiper going (World.applyPreset). */
const WIPERS = { on: false };
export function setAutoWipers(on) {
  WIPERS.on = !!on;
}

/**
 * The wiper: an auto has the one, pivoted at the middle of the windscreen's
 * foot, its arm and blade lying across the glass. The model has it parked
 * there (up and over to the left). Its pieces (the arm, the blade, the clip
 * between them: the dark parts standing just proud of the glass, every corner
 * of them) are cut out of the chassis here, so they can sweep the glass in the
 * rain (makeWiper). Returns null if the model has none.
 */
function cutWiper(slots) {
  const g = slots.dark;
  const pos = g.attributes.position;
  const idx = g.index.array;
  // the dark parts' pieces: triangles that share a corner (welded by position)
  const weld = new Map();
  const vid = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const k = `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
    if (!weld.has(k)) weld.set(k, weld.size);
    vid[i] = weld.get(k);
  }
  const up = new Int32Array(weld.size).map((_, i) => i);
  const find = (a) => {
    while (up[a] !== a) a = up[a] = up[up[a]];
    return a;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = find(vid[idx[t]]);
    up[find(vid[idx[t + 1]])] = a;
    up[find(vid[idx[t + 2]])] = a;
  }
  // (a corner anywhere else, behind the glass or below its foot, and it's the frame, the panel)
  const proud = (i) => {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const h = pos.getZ(i) - screenZ(x, y);
    return Math.abs(x) < 0.6 && y > 1.04 && y < SCREEN_TOP + 0.02 && h > -0.006 && h < 0.08;
  };
  const not = new Set();
  for (let t = 0; t < idx.length; t++) if (!proud(idx[t])) not.add(find(vid[idx[t]]));
  const keep = [];
  const cut = [];
  for (let t = 0; t < idx.length; t += 3) (not.has(find(vid[idx[t]])) ? keep : cut).push(idx[t], idx[t + 1], idx[t + 2]);
  if (cut.length < 60) return null; // (no wiper there: leave the chassis be)
  g.setIndex(keep);
  // its own geometry: just the corners it uses
  const map = new Map();
  const P = [];
  const N = [];
  const nrm = g.attributes.normal;
  const index = cut.map((i) => {
    if (!map.has(i)) {
      map.set(i, map.size);
      P.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      N.push(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
    }
    return map.get(i);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geo.setIndex(index);
  // where it pivots: the boss at the foot of the arm (its lowest couple of centimetres)
  let low = Infinity;
  for (let i = 1; i < P.length; i += 3) low = Math.min(low, P[i]);
  const pivot = new THREE.Vector3();
  let n = 0;
  for (let i = 0; i < P.length; i += 3) {
    if (P[i + 1] > low + 0.025) continue;
    pivot.x += P[i];
    pivot.y += P[i + 1];
    pivot.z += P[i + 2];
    n++;
  }
  pivot.divideScalar(n);
  // it turns about the glass's normal at the middle of the band it wipes
  const e = 1e-3;
  const yMid = pivot.y + 0.26;
  const axis = new THREE.Vector3((screenZ(e, yMid) - screenZ(-e, yMid)) / (-2 * e), (screenZ(0, yMid + e) - screenZ(0, yMid - e)) / (-2 * e), 1).normalize();
  // up the glass, in its plane, and across it (+x, the auto's left)
  const along = UP.clone().addScaledVector(axis, -axis.y).normalize();
  const across = new THREE.Vector3().crossVectors(along, axis);
  // how far it reaches, and at what angle it's parked (from straight up the glass, + toward +x)
  let reach = 0;
  let park = 0;
  const d = new THREE.Vector3();
  for (let i = 0; i < P.length; i += 3) {
    d.set(P[i] - pivot.x, P[i + 1] - pivot.y, P[i + 2] - pivot.z);
    const a = d.dot(across);
    const b = d.dot(along);
    if (Math.hypot(a, b) > reach) {
      reach = Math.hypot(a, b);
      park = Math.atan2(a, b);
    }
  }
  // (upright, the model's would reach past the top of the glass onto its frame:
  // it's drawn in a little toward the pivot there, more the nearer upright)
  const top = (SCREEN_TOP - pivot.y) / along.y - 0.015;
  return { geo, pivot, axis, park, reach, squeeze: Math.max(0, 1 - top / reach) };
}

/**
 * Each corner of the wiper as built (pos, nrm) and its height off the glass
 * (h): wherever it sweeps, it stays that far off, lying on the glass's curve.
 */
function wiperBase(geo) {
  const pos = geo.attributes.position.array.slice();
  const nrm = geo.attributes.normal.array.slice();
  const h = new Float32Array(pos.length / 3);
  for (let i = 0; i < h.length; i++) h[i] = pos[i * 3 + 2] - screenZ(pos[i * 3], pos[i * 3 + 1]);
  return { pos, nrm, h };
}

const _wq = new THREE.Quaternion();
const _wd = new THREE.Vector3();
const _wn = new THREE.Vector3();
/**
 * The wiper swung `phi` radians from where it's parked (toward -x, the auto's
 * right): turned about its pivot, in toward it a little when upright, every
 * corner set back down at its own height off the glass. geo gets the result.
 */
function poseWiper(W, geo, base, phi) {
  const ax = W.axis;
  const P = W.pivot;
  _wq.setFromAxisAngle(ax, phi);
  const c = Math.cos(W.park - phi);
  const c0 = Math.cos(W.park) ** 2;
  const s = 1 - W.squeeze * Math.max(0, (c * c - c0) / (1 - c0));
  const pos = geo.attributes.position.array;
  const nrm = geo.attributes.normal.array;
  const { pos: bp, nrm: bn, h } = base;
  for (let i = 0, k = 0; i < h.length; i++, k += 3) {
    _wd.set(bp[k] - P.x, bp[k + 1] - P.y, bp[k + 2] - P.z).applyQuaternion(_wq);
    if (s < 1) {
      const out = _wd.dot(ax);
      _wd.addScaledVector(ax, -out).multiplyScalar(s).addScaledVector(ax, out);
    }
    const x = P.x + _wd.x;
    const y = P.y + _wd.y;
    pos[k] = x;
    pos[k + 1] = y;
    pos[k + 2] = screenZ(x, y) + h[i];
    _wn.set(bn[k], bn[k + 1], bn[k + 2]).applyQuaternion(_wq);
    nrm[k] = _wn.x;
    nrm[k + 1] = _wn.y;
    nrm[k + 2] = _wn.z;
  }
  geo.attributes.position.needsUpdate = true;
  geo.attributes.normal.needsUpdate = true;
}

/**
 * One auto's wiper (W: the template's), painted as its other dark parts are.
 * No ink: the outline sits a little behind what it outlines, which here is
 * behind the glass, and a thin dark arm reads as a line of ink anyway.
 * update(dt) every frame: while it rains it sweeps across the glass and back,
 * each auto in its own time; when the rain stops it finishes its sweep and
 * parks where the model has it.
 */
function makeWiper(W, paint) {
  const geo = W.geo.clone();
  geo.boundingSphere = new THREE.Sphere(W.pivot.clone(), W.reach + 0.1);
  const mesh = new THREE.Mesh(geo, paint);
  mesh.name = 'wiper';
  const rate = WIPE_RATE * (0.9 + Math.random() * 0.2);
  const w = {
    mesh,
    phase: 0, // 0..1 through a sweep there and back (0: parked)
    k: 0,
    wait: Math.random() / rate, // (before its first sweep: no two autos wiping in step)
    update(dt) {
      if (w.phase > 0 || (WIPERS.on && (w.wait -= dt) <= 0)) {
        w.phase += dt * rate;
        if (w.phase >= 1) {
          if (WIPERS.on) w.phase -= Math.floor(w.phase);
          else {
            w.phase = 0; // (the rain's over: parked)
            w.wait = Math.random() / rate;
          }
        }
      }
      const k = (1 - Math.cos(w.phase * Math.PI * 2)) / 2;
      // (moved only while it can be seen: one that was out of sight catches up as it comes back;
      // and parked, it's put exactly where it parks)
      if (k === w.k || (k > 0 && Math.abs(k - w.k) < 1e-4) || !mesh.visible) return;
      w.k = k;
      poseWiper(W, geo, W.base, k * W.sweep);
    },
    dispose() {
      geo.dispose();
    },
  };
  return w;
}

/**
 * The headlamps' glass. In the model each lens is a ring round a dark bulb:
 * lit, the glow hides the bulb, but switched off by day the pair looked like
 * two staring eyes. A cap of the same glass closes each ring, just in front
 * of where its inside edge stands.
 */
function capLamps(geo) {
  const P = geo.attributes.position;
  const caps = [];
  for (const side of [-1, 1]) {
    const mine = [];
    for (let i = 0; i < P.count; i++) if (Math.sign(P.getX(i)) === side) mine.push(i);
    if (!mine.length) continue;
    const cx = mine.reduce((a, i) => a + P.getX(i), 0) / mine.length;
    const cy = mine.reduce((a, i) => a + P.getY(i), 0) / mine.length;
    const r = (i) => Math.hypot(P.getX(i) - cx, P.getY(i) - cy);
    // the ring's inside edge (past the odd stray point near the middle)
    const inner = Math.min(...mine.map(r).filter((d) => d > 0.015));
    if (!Number.isFinite(inner) || inner > 0.06) continue;
    const edge = mine.filter((i) => r(i) < inner + 0.006);
    const z = Math.max(...edge.map((i) => P.getZ(i)));
    const cap = new THREE.CircleGeometry(inner + 0.004, 20).translate(cx, cy, z + 0.001);
    cap.deleteAttribute('uv');
    caps.push(cap);
  }
  if (!caps.length) return geo;
  const out = mergeGeometries([geo, ...caps], false);
  for (const c of caps) c.dispose();
  return out || geo;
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
  roundMirrors(parts.chassis.slots);
  // (out of the chassis, and so out of its ink, before that is made)
  const wiper = cutWiper(parts.chassis.slots);
  if (wiper) {
    tag(wiper.geo, 'dark', parts.chassis.pivot);
    Object.assign(wiper, { base: wiperBase(wiper.geo), sweep: 2 * wiper.park });
  }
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
  // number plates: flat boards just proud of the panel behind them (the
  // corners and middle all checked: a curved panel stays behind the board)
  const ray = new THREE.Raycaster();
  const hitMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const plate = (target, x, y, fromZ, dirZ, w, h, gap, region) => {
    const hitMesh = new THREE.Mesh(target, hitMat);
    hitMesh.updateMatrixWorld(true);
    let z = null;
    for (const [dx, dy] of [[0, 0], [-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) {
      ray.set(new THREE.Vector3(x + dx * w, y + dy * h, fromZ), new THREE.Vector3(0, 0, dirZ));
      const hit = ray.intersectObject(hitMesh)[0];
      if (hit) z = z === null ? hit.point.z : dirZ < 0 ? Math.max(z, hit.point.z) : Math.min(z, hit.point.z);
    }
    if (z === null) return;
    const g = new THREE.PlaneGeometry(w, h);
    if (dirZ > 0) g.rotateY(Math.PI); // rear plate faces backwards
    g.translate(x, y, z - dirZ * gap);
    decals.push(remapUV(g, region));
  };
  plate(body, 0, 0.53, -3, 1, 0.3, 0.1, 0.012, R_PLATE);
  // the tag across the rear panel, between the tail lamps, over the plate
  plate(body, 0, 0.79, -3, 1, 0.6, 0.195, 0.007, R_TAG);
  // the front one in its holder: the black recess between the indicators,
  // under the windscreen (23 x 10.5 cm, measured off the model), and a
  // three-wheeler's plate is 200 x 100 mm, on two lines
  plate(ch.slots.dark, -0.005, 1.0025, 3, -1, 0.2, 0.1, 0.004, R_PLATE_FRONT);
  hitMat.dispose();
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
  // the kits (world-specific versions of the auto), built the first time one is asked for
  const kits = {};
  const kitArgs = { tag, outline: outlineGeometry, screenZ, slots: ch.slots, meta, pivots: { front: fr.pivot.clone(), rear: parts.wheelR.pivot.clone() }, regions: { medal: R_KIT_MEDAL, band: R_KIT_BAND }, atlas: ATLAS, driver: personFrame(DRIVER_SEAT) };
  // (the plain wheels too: Dr. D's kit keeps them)
  kitArgs.wheels = { R: wheelR, F: wheelF };
  const kit = (name, lite = false) => {
    if (name === 'bajaj' && buildBajajKit) return (kits.bajaj ||= buildBajajKit(kitArgs));
    if (name === 'drd') return (kits.drd ||= buildDrdKit(kitArgs));
    // (a body of its own, `whole`: it stands in for this template's parts, buildAuto)
    // (and lighter on a phone)
    const key = name + (lite ? '-lite' : '');
    if (name === 'tuktuk' && TUKTUK) return (kits[key] ||= TUKTUK.buildTuktukKit({ ...kitArgs, lite, base: { handle, handlePivot: parts.handle.pivot.clone(), meta } }));
    return null;
  };
  return {
    kit,
    meta,
    chassis,
    chassisInk,
    ...(({ front, rear, rect }) => ({ glass: front, rearGlass: rear, rearRect: rect }))(splitRearGlass(ch.slots.glass)),
    head: capLamps(ch.slots.head),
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
    wiper,
  };
}

// ---------------------------------------------------------------------------
// Decals (slogan, number plates, CNG stickers, side registration)
// ---------------------------------------------------------------------------
const luminance = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

/**
 * The lettering for words in their own script: an Indian script in its own Baloo (the ones
 * main.js loads: Devanagari for Hindi and Marathi, Tamil, Telugu, Kannada), else the Latin
 * sign-painter's. indic: whether it's one of the Indian scripts (set a little lower, a little smaller).
 */
export function scriptFace(text = '') {
  const t = String(text);
  if (/[\u0B80-\u0BFF]/.test(t)) return { face: '"Baloo Thambi 2", sans-serif', indic: true };
  if (/[\u0C00-\u0C7F]/.test(t)) return { face: '"Baloo Tammudu 2", sans-serif', indic: true };
  if (/[\u0C80-\u0CFF]/.test(t)) return { face: '"Baloo Tamma 2", sans-serif', indic: true };
  if (/[\u0900-\u097F]/.test(t)) return { face: '"Baloo 2", sans-serif', indic: true };
  return { face: '"Bangers", "Teko", "Impact", sans-serif', indic: false };
}

/** tag: the rear panel's words (the livery's own, or a Christmas auto's in the player's language: liveries.js tagText). */
function decalTexture(livery, tag = livery.tag) {
  const c = makeCanvas(ATLAS.w, ATLAS.h);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, ATLAS.w, ATLAS.h);
  if (livery.kit === 'tuktuk' && TUKTUK) {
    TUKTUK.tuktukDecals(ctx, livery, tag);
    return canvasTexture(c, { repeat: false, aniso: 8 });
  }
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

  // ---- the front plate: two lines (HR 26 CN / 4207), as on a three-wheeler
  {
    const [x0, y0, x1, y1] = R_PLATE_FRONT;
    ctx.fillStyle = '#f8d648';
    ctx.beginPath();
    ctx.roundRect(x0 + 4, y0 + 4, x1 - x0 - 8, y1 - y0 - 8, 10);
    ctx.fill();
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#111';
    const words = livery.plate.split(' ');
    const lines = words.length > 1 ? [words.slice(0, -1).join(' '), words.at(-1)] : [livery.plate];
    lines.forEach((line, k) => {
      fitFont(line, x1 - x0 - 36, 62, '"Teko", sans-serif');
      ctx.fillText(line, (x0 + x1) / 2, y0 + (y1 - y0) * (lines.length > 1 ? (k ? 0.73 : 0.31) : 0.5) + 5);
    });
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

  // ---- the tag on the rear panel: the auto's own words, hand-lettered in its colours
  if (tag) {
    const [x0, y0, x1, y1] = R_TAG;
    const { face, indic: hindi } = scriptFace(tag);
    const size = hindi ? 78 : 84;
    fitFont(tag, x1 - x0 - 30, size, face);
    // (words that would shrink to a thin line, a long greeting in Tamil, Telugu or Kannada: two
    // lines, split at the space nearest the middle, each as big as the panel lets it be)
    let lines = [tag];
    let got = parseFloat(ctx.font.match(/(\d+)px/)[1]);
    if (got < size * 0.66 && tag.includes(' ')) {
      const gaps = [...tag.matchAll(/ /g)].map((m) => m.index);
      const at = gaps.reduce((a, b) => (Math.abs(b - tag.length / 2) < Math.abs(a - tag.length / 2) ? b : a));
      lines = [tag.slice(0, at), tag.slice(at + 1)];
      const wide = lines.reduce((a, b) => (b.length > a.length ? b : a));
      fitFont(wide, x1 - x0 - 30, Math.round(size * 0.62), face);
      for (const l of lines) {
        if (ctx.measureText(l).width > x1 - x0 - 30) fitFont(l, x1 - x0 - 30, parseFloat(ctx.font.match(/(\d+)px/)[1]), face);
      }
      got = parseFloat(ctx.font.match(/(\d+)px/)[1]);
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 + (hindi ? 8 : 4);
    const step = lines.length > 1 ? got * (hindi ? 0.98 : 0.92) : 0;
    // (white on the deep colours, dark on the pale: a fat outline either way, so it reads from the car behind)
    const pale = luminance(col(livery.body)) > 0.5;
    ctx.lineJoin = 'round';
    ctx.lineWidth = lines.length > 1 ? 12 : 16;
    lines.forEach((l, k) => {
      const y = cy + (k - (lines.length - 1) / 2) * step;
      ctx.strokeStyle = pale ? '#ffffff' : '#141018';
      ctx.strokeText(l, cx, y);
      ctx.fillStyle = pale ? '#141018' : '#ffffff';
      ctx.fillText(l, cx, y);
    });
  }
  if (livery.kit === 'bajaj') kitDecals(ctx, livery, fitFont);
  return canvasTexture(c, { repeat: false, aniso: 4 });
}

/**
 * The Indonesian kit's stickers and paintwork (over the regions the Indian
 * auto uses for its CNG sticker and painted registration): the door's
 * diamond, the sticker band across the windscreen, a round emblem on the
 * cowl's sides, and the route board on the tub's sides.
 */
function kitDecals(ctx, livery, fitFont) {
  // ---- the door's diamond: nested lozenges, a ring of small diamonds, a starred roundel
  {
    const [x0, y0, x1, y1] = R_KIT_MEDAL;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = (x1 - x0) / 2 - 4;
    ctx.save();
    ctx.translate(cx, cy);
    const lozenge = (r, fill) => {
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r, 0);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    lozenge(R, livery.trim);
    lozenge(R * 0.88, '#f4f1e8');
    lozenge(R * 0.8, '#1f8a70');
    // a ring of small diamonds, alternating
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ctx.save();
      ctx.translate(Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5);
      ctx.beginPath();
      ctx.moveTo(0, -R * 0.13);
      ctx.lineTo(R * 0.09, 0);
      ctx.lineTo(0, R * 0.13);
      ctx.lineTo(-R * 0.09, 0);
      ctx.closePath();
      ctx.fillStyle = k % 2 ? livery.stripe : '#f08a24';
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = '#f4f1e8';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.24, 0, Math.PI * 2);
    ctx.fillStyle = livery.trim;
    ctx.fill();
    star(ctx, 0, 0, R * 0.17, R * 0.07, 8, livery.stripe);
    ctx.restore();
  }

  // ---- the band across the top of the windscreen (a dealer's or a prayer sticker)
  {
    const [x0, y0, x1, y1] = R_KIT_BAND;
    ctx.fillStyle = '#ffd21f';
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.fillStyle = '#1846b8';
    ctx.fillRect(x0, y0, x1 - x0, 7);
    ctx.fillRect(x0, y1 - 7, x1 - x0, 7);
    const text = livery.band || 'SUKSES SELALU';
    fitFont(text, x1 - x0 - 150, 70, '"Bangers", "Teko", "Impact", sans-serif');
    ctx.fillStyle = '#1846b8';
    ctx.fillText(text, (x0 + x1) / 2, (y0 + y1) / 2 + 4);
    for (const sx of [-1, 1]) star(ctx, (x0 + x1) / 2 + sx * (ctx.measureText(text).width / 2 + 40), (y0 + y1) / 2, 22, 9, 5, '#d8262b');
  }

  // ---- the cowl's round emblem (over the CNG sticker)
  {
    const [x0, y0, x1, y1] = R_CNG;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = (y1 - y0) / 2 - 4;
    ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#f4f1e8';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
    ctx.fillStyle = '#1f8a70';
    ctx.fill();
    star(ctx, cx, cy, r * 0.55, r * 0.22, 5, '#ffd21f');
  }

  // ---- the route board on the tub's sides (over the painted registration)
  {
    const [x0, y0, x1, y1] = R_SIDE;
    ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
    ctx.fillStyle = '#121214';
    ctx.beginPath();
    ctx.roundRect(x0 + 40, y0 + 4, x1 - x0 - 80, y1 - y0 - 8, 8);
    ctx.fill();
    const text = livery.route || livery.plate;
    fitFont(text, x1 - x0 - 120, 54, '"Teko", sans-serif');
    ctx.fillStyle = '#f4f1e8';
    ctx.fillText(text, (x0 + x1) / 2, (y0 + y1) / 2 + 4);
  }
}

function star(ctx, x, y, R, r, n, fill) {
  ctx.beginPath();
  for (let k = 0; k < n * 2; k++) {
    const a = (k / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const rr = k % 2 ? r : R;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

// ---------------------------------------------------------------------------
// Driver and passengers (procedural, vertex coloured)
// ---------------------------------------------------------------------------
// Modelled sitting down, so nothing has to bend to fit a seat (the real bodies
// stand, and stay on the street). Each part carries a cloth kind in uv.x (the
// people material has no map) so the shader can weave checks into shirts,
// twill into trousers and strands into hair; uv.y is a per-person pattern seed.
const KIND = { skin: 0, shirt: 1, pants: 2, hair: 3, plain: 4 };
const SKINS = ['#8a5a3c', '#a86f4c', '#6e4630', '#b97f58', '#7a4e34'];
const HAIRS = ['#15110f', '#15110f', '#2a1c14', '#15110f', '#6f6a66'];
const TROUSERS = ['#3a3a48', '#4a4034', '#2c3444', '#57524a'];
const PASSENGER_SHIRTS = ['#d8452f', '#3b7dd8', '#f2c14e', '#7e57c2', '#26a69a', '#e86a9a'];
const HIJABS = ['#f2f0ea', '#1f2430', '#c9a9a6', '#5b7fa6', '#7a5a8a', '#d9c7a3'];
const CAPS_ID = ['#2f3238', '#e9e2cf', '#1f4fb8', '#b2464f'];
const SKIRTS_TH = ['#2f3e63', '#d8d2c6', '#5a3550', '#3c4a45'];
const CAPS_TH = ['#24324f', '#1f2126', '#d9d3c4', '#7d1f2a'];
const SKINS_TH = ['#b9855e', '#c99a72', '#a5714b', '#d6a981'];
function peopleMaterial() {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP_HARD });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.selfLight = selfLight;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjP;\nvarying vec2 vCloth;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjP = position;\nvCloth = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform float selfLight;
        varying vec3 vObjP;
        varying vec2 vCloth;
        float pHash(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.zyx + 31.32);
          return fract((p.x + p.y) * p.z);
        }
        float pNoise(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(pHash(i), pHash(i + vec3(1, 0, 0)), f.x), mix(pHash(i + vec3(0, 1, 0)), pHash(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(pHash(i + vec3(0, 0, 1)), pHash(i + vec3(1, 0, 1)), f.x), mix(pHash(i + vec3(0, 1, 1)), pHash(i + vec3(1, 1, 1)), f.x), f.y),
            f.z);
        }
        // crisp line of width w in a repeating coordinate (aa = its screen
        // derivative), faded out before it can shimmer
        float weave(float c, float w, float aa) {
          float f = abs(fract(c) - 0.5);
          return smoothstep(w + aa, w - aa, f) * (1.0 - smoothstep(0.25, 0.5, aa));
        }`
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          vec3 p = vObjP;
          int kind = int(vCloth.x + 0.5);
          float seed = vCloth.y;
          float n = pNoise(p * 38.0) * 0.6 + pNoise(p * 90.0) * 0.4;
          float tone = 0.92 + 0.16 * n;
          // pattern coordinates and their derivatives, taken outside the
          // per-kind branches
          float u = (p.x + p.z * 0.35) * 26.0 + seed * 5.0;
          float v = p.y * 26.0 + seed * 3.0;
          float twill = (p.x + p.y + p.z) * 140.0;
          float comb = (p.x * 0.9 + p.y * 0.4) * 160.0;
          float du = fwidth(u), dv = fwidth(v), dt = fwidth(twill), dc = fwidth(comb);
          if (kind == 1) {
            // shirts: madras checks, pinstripes or plain, by person
            if (seed < 0.4) {
              float a = weave(u, 0.16, du), b = weave(v, 0.16, dv);
              float a2 = weave(u * 0.5 + 0.25, 0.05, du * 0.5), b2 = weave(v * 0.5 + 0.25, 0.05, dv * 0.5);
              tone *= 1.0 - 0.16 * max(a, b) - 0.12 * a * b + 0.1 * max(a2, b2);
            } else if (seed < 0.75) {
              tone *= 1.0 - 0.2 * weave(u * 0.8, 0.09, du * 0.8);
            }
            // fabric folds: soft darker creases
            tone *= 0.93 + 0.1 * smoothstep(0.3, 0.7, pNoise(p * vec3(10.0, 4.0, 10.0)));
          } else if (kind == 2) {
            tone *= 1.0 - 0.07 * weave(twill, 0.2, dt);
            tone *= 0.9 + 0.12 * smoothstep(0.35, 0.65, pNoise(p * vec3(12.0, 3.0, 12.0)));
          } else if (kind == 3) {
            // combed strands
            tone *= 1.0 - 0.22 * weave(comb, 0.18, dc);
          } else if (kind == 0) {
            tone = 0.95 + 0.1 * n;
          }
          diffuseColor.rgb *= tone;
        }`
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * selfLight;')
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
        #if NUM_HEMI_LIGHTS > 0
          // sky rim light, same as the auto's paint
          float fresP = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
          reflectedLight.indirectDiffuse += hemisphereLights[0].skyColor * diffuseColor.rgb * smoothstep(0.55, 0.82, fresP) * 0.4;
        #endif`
      );
  };
  m.customProgramCacheKey = () => 'autoPeople';
  return m;
}

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const _qe = new THREE.Quaternion();
const _ee = new THREE.Euler();

/** base * T(x,y,z) R(rx,ry,rz) S(sx,sy,sz) as a new matrix. */
function place(base, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _qe.setFromEuler(_ee.set(rx, ry, rz));
  const local = new THREE.Matrix4().compose(V3(x, y, z), _qe, V3(sx, sy, sz));
  return base ? new THREE.Matrix4().multiplyMatrices(base, local) : local;
}

/** Matrix placing a Y-aligned primitive between points a and b. */
function between(a, b) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  return { m: new THREE.Matrix4().compose(mid, q, V3(1, 1, 1)), len };
}

// torso profile (radius, height above the hips) for the lathe
const TORSO = [[0.0, -0.02], [0.135, 0.0], [0.148, 0.05], [0.138, 0.13], [0.15, 0.22], [0.162, 0.32], [0.158, 0.4], [0.125, 0.47], [0.055, 0.515], [0.0, 0.52]];
const TORSO_SX = 1.16;
const TORSO_SZ = 0.8;
/** Half depth of the torso's front surface at height y above the hips. */
function torsoFront(y) {
  for (let i = 1; i < TORSO.length; i++) {
    const [r0, y0] = TORSO[i - 1];
    const [r1, y1] = TORSO[i];
    if (y <= y1) return (r0 + ((y - y0) / (y1 - y0)) * (r1 - r0)) * TORSO_SZ;
  }
  return 0;
}

/** The driver's head (seated people's geometry, y up): the middle of what's over 1.45 m, and its top. */
function headTop(geo) {
  const pos = geo.attributes.position;
  let sx = 0;
  let sz = 0;
  let n = 0;
  let top = 0;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > 1.45) {
      sx += pos.getX(i);
      sz += pos.getZ(i);
      n++;
    }
    top = Math.max(top, y);
  }
  return n ? { x: sx / n, z: sz / n, top } : { x: 0, z: 0.17, top: 1.61 };
}

let cowlZ = null;
/** How far forward the cowl's face is, 60 cm up its middle (a ray along -z at the model). */
function cowlFace(T) {
  if (cowlZ !== null) return cowlZ;
  const mesh = new THREE.Mesh(T.chassis, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  mesh.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 0.6, 4), new THREE.Vector3(0, 0, -1));
  cowlZ = ray.intersectObject(mesh)[0]?.point.z ?? 1.2;
  mesh.material.dispose();
  return cowlZ;
}

/** Where the auto's driver sits (buildPeopleAt; Dr. D's armour fits him: drdKit.js, kitArgs.driver). */
export const DRIVER_SEAT = { x: 0, z: 0, seatY: 0.78, lean: 0.2 };

/**
 * A seated person's frame: `body` (the hips, the torso leant forward by `lean` about them) and
 * `head`, the centre of the head (kept upright). addPerson builds on these; a kit fitting armour
 * to the driver reads the same (personFrame(DRIVER_SEAT)).
 */
export function personFrame({ x, z, seatY, lean }) {
  const hip = V3(x, seatY + 0.06, z);
  const body = new THREE.Matrix4().compose(hip, new THREE.Quaternion().setFromAxisAngle(V3(1, 0, 0), lean), V3(1, 1, 1));
  const head = V3(0, 0.665, 0.03).applyMatrix4(body);
  head.z += lean * 0.06;
  return { body, head };
}

/**
 * People sitting down, for one mesh: addPerson() each (it returns the centre
 * of their head), wear() anything on top, then geometry() and ink().
 * lod 1: the same people for far off, without what a few pixels can't show.
 */
export function seatedPeople(seed = 0, lod = 0) {
  const people = new GeoBuilder();
  const outline = new GeoBuilder();
  const rnd = mulberry32(9173 + seed * 131);
  const fine = lod === 0;
  let variant = 0;
  const add = (geom, m, c, kind, inked = false) => {
    people.addGeometry(geom, m, c, [0, 0], [kind, variant]);
    if (inked) outline.addGeometry(geom, m, c);
  };
  // shared primitives (scaled by the placement matrices)
  const sphere = new THREE.SphereGeometry(1, fine ? 16 : 8, fine ? 12 : 6);
  const ball = new THREE.SphereGeometry(1, fine ? 8 : 5, fine ? 6 : 4);
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const hairGeo = new THREE.SphereGeometry(1, fine ? 16 : 8, fine ? 10 : 5, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const torsoGeo = new THREE.LatheGeometry(TORSO.map(([r, y]) => new THREE.Vector2(r, y)), fine ? 16 : 8);
  const capsule = (r, a, b, c, kind, inked, radial = 10) => {
    const t = between(a, b);
    add(new THREE.CapsuleGeometry(r, t.len, fine ? 3 : 1, fine ? radial : 6), t.m, c, kind, inked);
  };
  const cone = (r0, r1, a, b, c, kind, inked) => {
    const t = between(a, b);
    add(new THREE.CylinderGeometry(r1, r0, t.len, fine ? 10 : 6, 1, false), t.m, c, kind, inked);
  };
  const seedSkin = SKINS[seed % SKINS.length];
  const seedLegs = TROUSERS[seed % TROUSERS.length];
  const dark = col('#1a1418');

  /** An arm: a short sleeve from the shoulder S, the bare forearm from the elbow E, a fist at the hand. */
  const limb = (S, E, hand, sx, shirt, shirtHi, skin) => {
    const cuff = S.clone().lerp(E, 0.62);
    capsule(0.062, S, cuff, shirt, KIND.shirt, true);
    if (fine) cone(0.066, 0.066, S.clone().lerp(E, 0.56), S.clone().lerp(E, 0.66), shirtHi, KIND.shirt); // sleeve hem
    capsule(0.043, cuff, E, skin, KIND.skin, true);
    const wrist = E.clone().lerp(hand, 0.84);
    cone(0.042, 0.034, E, wrist, skin, KIND.skin, true);
    add(ball, place(null, E.x, E.y, E.z, 0, 0, 0, 0.042, 0.042, 0.042), skin, KIND.skin);
    // fist, oriented along the forearm, with the thumb on top
    const fa = between(E, hand);
    const fist = fa.m.clone().setPosition(hand);
    add(sphere, fist.clone().multiply(place(null, 0, 0, 0, 0, 0, 0, 0.042, 0.055, 0.047)), skin, KIND.skin, true);
    if (fine) add(ball, fist.clone().multiply(place(null, sx * -0.012, 0.012, 0.03, 0.4, 0, 0, 0.016, 0.03, 0.016)), skin, KIND.skin);
  };

  /**
   * One arm on its own, to be swung about at the shoulder (a rider raising a
   * pistol): the shoulder at the origin, the arm held out along +z, nearly
   * straight, the fist `length` out. sx: the side it's on (-1 the right).
   */
  const addArm = ({ shirt, skinTone = seedSkin, length = 0.55, sx = -1, plain = true }) => {
    variant = plain ? 0.9 : rnd();
    const skin = col(skinTone);
    limb(V3(0, 0, 0), V3(sx * 0.012, -0.03, length * 0.52), V3(0, 0, length), sx, shirt, shirt.clone().multiplyScalar(1.12), skin);
  };

  /**
   * One seated person. (x, z): seat position; lean: forward tilt of the torso
   * (radians); arms: 'bar' (hands on the handlebar, or at hands: [+x, -x]) or
   * 'lap'. knees, feet: [+x, -x] where a seat wants them other than an auto's;
   * shoes: their colour, for chappals' bare feet; plain: no checks or stripes;
   * noArm: +1 or -1, that side's arm left off (it's a rig of its own: addArm).
   * part: 'upper' (no legs) or 'legs' (only them), for a body built in two
   * pieces that move apart (an officer leaning out of a window: his legs stay in).
   * moustache, bindi, kurta: an Indian man's and an Indian woman's, unless told otherwise (abroad: none);
   * hairdo, a woman's: 'bun', 'long' (straight, down her back) or 'tail' (tied up).
   * vest: { c, band } a sleeveless vest worn over the shirt, two reflective bands round it.
   * armour: under a suit of armour (Dr. D, vehicles/drdKit.js puts the plates and helm on):
   * no face, hair or bare skin (dark mail and gauntlets where skin would be), no shirt pocket.
   */
  const addPerson = ({ x, z, seatY, lean, shirt, arms, hands, knees, feet, floorY = 0.42, cap, capColor = '#e9e2cf', female, hijab, hair, skinTone = seedSkin, legs = seedLegs, shoes, plain, noArm = 0, part = 'all', armour = false, moustache = !female, bindi = true, kurta = female, hairdo = 'bun', vest = null }) => {
    const pattern = rnd();
    variant = plain || armour ? 0.9 : pattern;
    const skin = col(armour ? '#1c1e22' : skinTone);
    const pants = col(armour ? '#202328' : legs);
    const hairCol = col(hair);
    if (armour) shoes = '#141518';
    const { body, head: H } = personFrame({ x, z, seatY, lean });
    const T = (lx, ly, lz) => V3(lx, ly, lz).applyMatrix4(body);
    const shirtHi = shirt.clone().multiplyScalar(1.12);
    if (part !== 'legs') {
      // ---- torso: shaped chest and shoulders, belt, collar, placket, pocket
      add(torsoGeo, place(body, 0, 0, 0, 0, 0, 0, TORSO_SX, 1, TORSO_SZ), shirt, KIND.shirt, true);
      for (const sx of [-1, 1]) add(sphere, place(body, sx * 0.168, 0.405, -0.005, 0, 0, 0, 0.072, 0.066, 0.07), shirt, KIND.shirt, true);
      if (vest) {
        add(torsoGeo, place(body, 0, 0.012, 0, 0, 0, 0, TORSO_SX * 1.06, 0.965, TORSO_SZ * 1.1), vest.c, KIND.plain, true);
        for (const y of [0.14, 0.29]) {
          const r = torsoFront(y) / TORSO_SZ;
          add(new THREE.CylinderGeometry(r, r, 0.042, fine ? 16 : 8, 1, true), place(body, 0, y, 0, 0, 0, 0, TORSO_SX * 1.085, 1, TORSO_SZ * 1.13), vest.band, KIND.plain);
        }
      }
      if (kurta) {
        // kurta falls over the lap
        add(new THREE.CylinderGeometry(0.17, 0.2, 0.16, fine ? 16 : 8, 1, true), place(body, 0, -0.02, 0.05, -0.25, 0, 0, TORSO_SX, 1, 1.05), shirt, KIND.shirt);
      } else if (female) {
        // a blouse worn out: its hem over the waistband
        add(new THREE.CylinderGeometry(0.147, 0.158, 0.1, fine ? 16 : 8, 1, true), place(body, 0, 0.03, 0.002, 0, 0, 0, TORSO_SX, 1, TORSO_SZ * 1.04), shirt, KIND.shirt, true);
        if (fine) for (const y of [0.2, 0.3, 0.39]) add(ball, place(body, 0, y, torsoFront(y) + 0.003, 0, 0, 0, 0.007, 0.007, 0.005), shirtHi, KIND.plain);
      } else {
        add(new THREE.CylinderGeometry(1, 1, 1, fine ? 16 : 8, 1, true), place(body, 0, 0.045, 0, 0, 0, 0, 0.14 * TORSO_SX + 0.004, 0.04, 0.14 * TORSO_SZ + 0.004), col('#3b271c'), KIND.plain);
        if (fine && !armour && !vest) {
          add(cube, place(body, 0, 0.045, 0.14 * TORSO_SZ + 0.006, 0, 0, 0, 0.045, 0.034, 0.012), col('#c9b98f'), KIND.plain);
          // placket buttons and a breast pocket with a pen, as every auto-wallah has
          for (const y of [0.17, 0.26, 0.35]) add(ball, place(body, 0, y, torsoFront(y) + 0.004, 0, 0, 0, 0.009, 0.009, 0.006), col('#f4efe4'), KIND.plain);
          add(cube, place(body, -0.075, 0.305, torsoFront(0.305) - 0.004, 0.08, 0.28, 0, 0.068, 0.072, 0.014), shirtHi, KIND.shirt);
          add(new THREE.CylinderGeometry(0.0065, 0.0065, 0.07, 6), place(body, -0.058, 0.335, torsoFront(0.335) + 0.008), col('#1f4fb8'), KIND.plain);
        }
      }
      // collar: band round the neck plus two points folded onto the chest
      add(new THREE.TorusGeometry(0.058, 0.017, fine ? 6 : 4, fine ? 16 : 8), place(body, 0, 0.49, 0.008, Math.PI / 2 - 0.25, 0, 0, 1.05, 1, 1), shirtHi, KIND.shirt, true);
      if (!female && fine) {
        for (const sx of [-1, 1]) add(cube, place(body, sx * 0.038, 0.452, 0.067, -0.55, sx * -0.35, sx * 0.55, 0.06, 0.012, 0.05), shirtHi, KIND.shirt);
      }

      // ---- neck and head (kept upright, not leaning with the body)
      const neckBase = T(0, 0.47, 0.01);
      cone(0.046, 0.042, neckBase, V3(H.x, H.y - 0.06, H.z - 0.01), skin, KIND.skin, true);
      const head = new THREE.Matrix4().makeTranslation(H.x, H.y, H.z);
      add(sphere, place(head, 0, 0, 0, 0, 0, 0, 0.092, 0.108, 0.1), skin, KIND.skin, true);
      // the jaw (a moustache covers where it leaves the cheeks; without one, just the chin's)
      if (moustache) add(sphere, place(head, 0, -0.05, 0.028, 0, 0, 0, 0.066, 0.052, 0.068), skin, KIND.skin);
      else add(sphere, place(head, 0, -0.064, 0.022, 0, 0, 0, female ? 0.05 : 0.06, 0.046, 0.0605), skin, KIND.skin);
      for (const sx of armour ? [] : [-1, 1]) {
        add(ball, place(head, sx * 0.09, -0.004, -0.004, 0, 0, 0, 0.013, 0.027, 0.021), skin, KIND.skin, true); // ears
        if (fine) {
          add(ball, place(head, sx * 0.034, 0.016, 0.084, 0, sx * 0.3, 0, 0.017, 0.012, 0.008), col('#f3ede4'), KIND.plain); // eyes
          add(ball, place(head, sx * 0.032, 0.015, 0.09, 0, 0, 0, 0.009, 0.01, 0.006), dark, KIND.plain);
          add(cube, place(head, sx * 0.036, cap ? 0.0315 : 0.042, cap ? 0.0905 : 0.089, -0.2, 0, sx * (cap ? -0.08 : -0.18), 0.042, female || cap ? 0.0065 : 0.011, 0.012), hairCol, KIND.plain); // brows (under a cap's peak: below it)
        }
      }
      if (fine && !armour) {
        add(ball, place(head, 0, -0.008, 0.1, 0.15, 0, 0, 0.017, 0.024, 0.019), skin.clone().multiplyScalar(0.94), KIND.skin); // nose
        if (moustache) {
          // the mustache: bushy, drooping at the ends
          const mu = hairCol.clone().multiplyScalar(0.9);
          capsule(0.012, V3(H.x - 0.03, H.y - 0.038, H.z + 0.094), V3(H.x + 0.03, H.y - 0.038, H.z + 0.094), mu, KIND.hair);
          for (const sx of [-1, 1]) capsule(0.009, V3(H.x + sx * 0.028, H.y - 0.038, H.z + 0.092), V3(H.x + sx * 0.046, H.y - 0.06, H.z + 0.08), mu, KIND.hair);
        } else if (female && !hijab && bindi) {
          add(ball, place(head, 0, 0.034, 0.093, 0, 0, 0, 0.007, 0.007, 0.004), col('#c2182b'), KIND.plain); // bindi
        }
        if (moustache) add(cube, place(head, 0, -0.056, 0.0935, 0, 0, 0, 0.034, 0.007, 0.008), col('#5a2a24'), KIND.plain); // mouth
        else if (!armour) {
          // lips: a line that turns up at its ends, the fuller one under it
          const lip = female ? col('#b8434a') : skin.clone().multiplyScalar(0.66);
          for (const sx of [-1, 1]) capsule(0.0032, V3(H.x, H.y - 0.0515, H.z + 0.0905), V3(H.x + sx * 0.021, H.y - 0.0475, H.z + 0.0862), col(female ? '#7c2430' : '#6a3a2e'), KIND.plain, false, 6);
          add(ball, place(head, 0, -0.0565, 0.0865, 0.3, 0, 0, 0.0155, 0.0052, 0.0058), lip, KIND.plain);
          if (female) add(ball, place(head, 0, -0.0476, 0.0884, -0.2, 0, 0, 0.0145, 0.0036, 0.0045), lip, KIND.plain);
        }
      }

      // hair (or cap): a cap of hair tilted back to show the forehead
      if (armour) {
        // (under the helm: nothing)
      } else if (cap) {
        const capCol = col(capColor);
        add(hairGeo, place(head, 0, 0.006, -0.008, -0.85, 0, 0, 0.1, 0.11, 0.106), hairCol, KIND.hair, true);
        add(new THREE.SphereGeometry(1, fine ? 16 : 8, fine ? 8 : 4, 0, Math.PI * 2, 0, Math.PI / 2), place(head, 0, 0.036, -0.006, -0.08, 0, 0, 0.109, 0.087, 0.115), capCol, KIND.shirt, true);
        add(new THREE.CylinderGeometry(1, 1, 1, fine ? 16 : 8, 1, false, -1.0, 2.0), place(head, 0, 0.0415, 0.026, 0.12, 0, 0, 0.114, 0.011, 0.142), capCol.clone().multiplyScalar(0.85), KIND.plain, true);
      } else if (hijab) {
        // a hijab (Indonesia): the scarf round the head, open at the face, and its fall
        // over the neck and shoulders to the chest
        const hc = col(hijab);
        add(new THREE.SphereGeometry(1, fine ? 18 : 9, fine ? 10 : 5, (5 * Math.PI) / 6, (4 * Math.PI) / 3), place(head, 0, 0.012, -0.004, 0, 0, 0, 0.112, 0.124, 0.114), hc, KIND.plain, true);
        add(new THREE.SphereGeometry(1, fine ? 16 : 8, fine ? 6 : 3, 0, Math.PI * 2, 0, Math.PI / 2), place(head, 0, 0.03, -0.004, -0.12, 0, 0, 0.114, 0.1, 0.116), hc, KIND.plain);
        add(new THREE.CylinderGeometry(0.075, 0.185, 0.17, fine ? 16 : 8, 1, true), place(body, 0, 0.43, 0.004, 0, 0, 0, TORSO_SX, 1, 0.92), hc, KIND.plain, true);
      } else {
        add(hairGeo, place(head, 0, 0.012, -0.01, -0.8, 0, 0, 0.1, 0.113, 0.108), hairCol, KIND.hair, true);
        if (fine) {
          // side parting sweep and sideburns
          add(sphere, place(head, -0.035, 0.07, 0.035, 0.3, 0, 0.4, 0.055, 0.03, 0.06), hairCol, KIND.hair);
          for (const sx of [-1, 1]) add(cube, place(head, sx * 0.087, 0.004, 0.036, 0, 0, 0, 0.01, 0.036, 0.016), hairCol, KIND.hair);
        }
        if (female) {
          if (hairdo === 'long') {
            // straight, down her back: from the crown over her ears to below the shoulders
            add(new THREE.CapsuleGeometry(1, 1.5, fine ? 5 : 2, fine ? 14 : 7), place(head, 0, -0.105, -0.05, 0.1, 0, 0, 0.096, 0.076, 0.05), hairCol, KIND.hair, true);
            for (const sx of [-1, 1]) add(sphere, place(head, sx * 0.086, -0.045, -0.012, 0, 0, sx * 0.06, 0.02, 0.098, 0.036), hairCol, KIND.hair, true);
          } else if (hairdo === 'tail') {
            add(ball, place(head, 0, 0.05, -0.108, 0, 0, 0, 0.026, 0.024, 0.024), shirtHi, KIND.plain);
            capsule(0.03, V3(H.x, H.y + 0.045, H.z - 0.128), V3(H.x, H.y - 0.1, H.z - 0.142), hairCol, KIND.hair, true);
          } else add(sphere, place(head, 0, 0.0, -0.1, 0, 0, 0, 0.05, 0.05, 0.045), hairCol, KIND.hair, true); // bun
          // long hair pulled back over the ears
          add(sphere, place(head, 0, 0.012, -0.022, -0.15, 0, 0, 0.1, 0.1, 0.104), hairCol, KIND.hair);
        }
      }

      // ---- arms: short sleeves, bare forearms, fists
      for (const sx of [-1, 1]) {
        if (sx === noArm) continue;
        const S = T(sx * 0.172, 0.4, -0.005);
        let hand;
        let E;
        if (arms === 'bar') {
          hand = hands ? V3(...hands[sx > 0 ? 0 : 1]) : V3(sx * 0.29, 1.08, 0.56);
          E = S.clone().lerp(hand, 0.48).add(V3(sx * 0.075, -0.1, -0.05));
        } else {
          hand = V3(x + sx * 0.11, seatY + 0.15, z + 0.3);
          E = S.clone().lerp(hand, 0.5).add(V3(sx * 0.07, -0.02, -0.08));
        }
        limb(S, E, hand, sx, shirt, shirtHi, skin);
      }
    }

    // ---- legs: trousers, bare ankles, chappals (or shoes)
    for (const sx of part === 'upper' ? [] : [-1, 1]) {
      const at = sx > 0 ? 0 : 1;
      const Hp = V3(x + sx * 0.085, seatY + 0.07, z);
      const K = knees ? V3(...knees[at]) : V3(x + sx * 0.12, seatY + 0.12, z + 0.37);
      const A = feet ? V3(...feet[at]) : V3(x + sx * 0.13, floorY + 0.09, z + 0.44);
      const floor = A.y - 0.09;
      capsule(0.08, Hp, K, pants, KIND.pants, true);
      capsule(0.064, K, A, pants, KIND.pants, true);
      if (fine) cone(0.069, 0.069, A.clone().add(V3(0, 0.02, 0)), A.clone().add(V3(0, 0.055, 0)), pants.clone().multiplyScalar(0.9), KIND.pants); // hem
      if (shoes) {
        capsule(0.05, A, V3(A.x, floor + 0.05, A.z + 0.13), col(shoes), KIND.plain, true);
      } else {
        capsule(0.034, A, V3(A.x, floor + 0.045, A.z + 0.12), skin, KIND.skin);
        add(cube, place(null, A.x, floor + 0.012, A.z + 0.06, 0, 0, 0, 0.1, 0.022, 0.25), col('#3b2a20'), KIND.plain);
        if (fine) add(cube, place(null, A.x, floor + 0.05, A.z + 0.085, 0, 0, 0, 0.085, 0.022, 0.03), col(female ? '#c2182b' : '#6b4a2e'), KIND.plain);
      }
      if (kurta) capsule(0.083, Hp.clone().add(V3(0, 0.01, 0.02)), K.clone().lerp(Hp, 0.25).add(V3(0, 0.015, 0)), shirt, KIND.shirt); // kurta over the thighs
    }
    return H;
  };

  return {
    addPerson,
    addArm,
    /** Something plain worn on top (a helmet); m places it. */
    wear: (geom, m, c, inked = true) => add(geom, m, c, KIND.plain, inked),
    geometry: () => people.toGeometry(),
    ink: () => outlineGeometry(outline.toGeometry()),
  };
}

/** Whose crew: 'id' (Indonesia's), 'th' (Thailand's), '' (India's). (`indo: true` is 'id', as it was.) */
const crewOf = (who) => (who === true ? 'id' : who === 'in' ? '' : who || '');

/**
 * The driver and the passengers. opts.crew (or indo): the country the race is in. In Indonesia the
 * driver's in a cap and the women in hijabs; in Thailand nobody has the auto-wallah's moustache, a
 * bindi or a kurta, and most drivers a cap. seats: a kit's own seats (tuktukKit.js), else ours.
 */
function buildPeopleAt(livery, opts, lod, seats) {
  const seed = opts.seed || 0;
  const crew = seatedPeople(seed, lod);
  const who = crewOf(opts.crew ?? opts.indo);
  const indo = who === 'id';
  const thai = who === 'th';
  // (Dr. D in his armour: drdKit.js puts the plates and the helm on him)
  const armour = livery.kit === 'drd';
  // driver on the front seat, hands on the handlebar grips
  const local = thai ? { moustache: false, bindi: false, kurta: false } : null;
  crew.addPerson({
    ...(seats?.driver || DRIVER_SEAT),
    shirt: col(livery.shirt),
    arms: 'bar',
    cap: !armour && (indo || opts.cap || (thai && seed % 3 !== 1)),
    capColor: indo ? CAPS_ID[seed % CAPS_ID.length] : thai ? CAPS_TH[seed % CAPS_TH.length] : opts.capColor,
    skinTone: opts.skin || (thai ? SKINS_TH[seed % SKINS_TH.length] : undefined),
    hair: thai ? HAIRS[0] : HAIRS[seed % HAIRS.length],
    armour,
    ...local,
  });
  for (let p = 0; p < (opts.passengers || 0); p++) {
    const x = p === 0 ? 0.28 : -0.28;
    const female = (seed + p) % 3 === 1;
    const hijab = indo && female ? HIJABS[(seed + p) % HIJABS.length] : null;
    crew.addPerson({
      ...(seats?.passenger(x) || { x, z: -0.78, seatY: 0.8, lean: -0.05 }),
      shirt: col(PASSENGER_SHIRTS[(seed + p * 2) % PASSENGER_SHIRTS.length]),
      arms: 'lap',
      female,
      hijab,
      skinTone: opts.skin || (thai ? SKINS_TH[(seed + p * 3 + 1) % SKINS_TH.length] : undefined),
      hair: female || thai ? '#15110f' : HAIRS[(seed + p + 1) % 4],
      hairdo: thai ? (seed % 2 ? 'long' : 'tail') : 'bun',
      ...(thai && female ? { legs: SKIRTS_TH[seed % SKIRTS_TH.length] } : null),
      ...local,
    });
  }
  return crew;
}

function buildPeople(livery, opts, seats) {
  const near = buildPeopleAt(livery, opts, 0, seats);
  return { geo: near.geometry(), far: buildPeopleAt(livery, opts, 1, seats).geometry(), ink: near.ink() };
}

// ---------------------------------------------------------------------------
// The auto
// ---------------------------------------------------------------------------
/**
 * Detail levels by distance from the camera. An auto is ~22 draw calls, and
 * most of them buy nothing far away:
 *  1 (past INK_FAR): no ink outline shells. They are a centimetre or two
 *    thick, under a pixel by then, and the post pass still inks the silhouette.
 *  2 (past SHADOW_FAR): not drawn into the shadow map; the contact blob stays.
 *  3 (past SMALL_FAR): no passengers or decals, a few pixels across by then.
 */
const INK_FAR = 35;
const SHADOW_FAR = 60;
const SMALL_FAR = 110;
/**
 * The same on a phone (opts.lite), nearer: its auto 20 m off is ~60 px wide,
 * and at the start the whole grid is within 35 m of the camera, every rival
 * in full (ink shells, guns, two people each): ~50k triangles an auto.
 */
const FAR = { ink: INK_FAR, shadow: SHADOW_FAR, small: SMALL_FAR };
const FAR_LITE = { ink: 18, shadow: 32, small: 55 };

/** model: what buildAuto returned. dist: metres from the camera. */
export function setAutoDetail(model, dist) {
  const d = model.detail;
  const f = d.far || FAR;
  const level = dist > f.small ? 3 : dist > f.shadow ? 2 : dist > f.ink ? 1 : 0;
  if (level === d.level) return;
  d.level = level;
  for (const m of d.inks) m.visible = level < 1 && !d.atLens;
  for (const m of d.casters) m.castShadow = level < 2;
  for (const m of d.small) m.visible = level < 3;
  for (const m of d.near || []) m.visible = level < 1;
  // (the people: in full up close, a simple version off past the ink's reach, gone far off)
  if (d.peopleNear) {
    d.peopleNear.visible = level < 1;
    d.peopleFar.visible = level >= 1 && level < 3;
  }
}

/**
 * Right at the lens, the ink shell goes: dissolving paint would show its
 * black inside. model: buildAuto's or a police model; at: so near.
 */
export function setLensInk(model, at) {
  const d = model.detail;
  if (!!d.atLens === at) return;
  d.atLens = at;
  for (const m of d.inks) m.visible = d.level < 1 && !at;
}

/**
 * Build an auto-rickshaw (loadAutoModel() must have resolved). Returns handles
 * to the animated parts.
 * opts.passengers: 0..2, opts.cap: driver wears a cap, opts.lite: fewer shadow draws,
 * opts.tag: the rear panel's words when not the livery's own (setTag changes them later)
 */
export function buildAuto(livery, opts = {}) {
  if (!template) throw new Error('buildAuto: call loadAutoModel() first');
  const mats = sharedMaterials();
  const paint = withCityAO(paintMaterial(livery));
  // (a world's own version of the auto: livery.kit. Indonesia's 'bajaj' is parts put on ours;
  // Thailand's 'tuktuk' a whole body in its place, W)
  const kit = livery.kit ? template.kit(livery.kit, opts.lite) : null;
  const W = kit?.whole ? kit : null;
  const K = W ? null : kit;
  const T = W ? { ...template, ...W.whole } : template;

  const root = new THREE.Group();
  root.name = 'auto';
  const pivot = new THREE.Group(); // roll pivot (moved to the outer wheel line)
  const chassis = new THREE.Group(); // offset opposite to pivot
  root.add(pivot);
  pivot.add(chassis);

  // parts setAutoDetail() drops with distance
  const inks = [];
  const casters = [];
  const small = [];
  const ink = (m) => (inks.push(m), m);
  const caster = (m) => ((m.castShadow = true), casters.push(m), m);

  const bodyMesh = caster(new THREE.Mesh(T.chassis, paint));
  bodyMesh.receiveShadow = true;
  chassis.add(bodyMesh);
  chassis.add(ink(new THREE.Mesh(T.chassisInk, mats.outline)));

  const glass = new THREE.Mesh(T.glass, mats.glass);
  glass.renderOrder = 2;
  chassis.add(glass);
  // (the rear window: a pane of its own, to crack and break under fire, Combat._crack)
  let rearPane = null;
  if (T.rearGlass) {
    const mat = glassMaterial(T.rearRect);
    const mesh = new THREE.Mesh(T.rearGlass, mat);
    mesh.renderOrder = 2;
    chassis.add(mesh);
    const [x0, y0, x1, y1] = T.rearRect;
    rearPane = { mesh, mat, level: mat.userData.crack, seed: mat.userData.crackSeed.value, falls: crackFalls(mat.userData.crackSeed.value), down: 0, centre: new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, -1.37), rect: [x0, y0, x1, y1] };
  }
  const headLens = new THREE.Mesh(T.head, mats.head); // (lit from dusk: setAutoLamps)
  chassis.add(headLens);
  // the windscreen's wiper (it sweeps in the rain: setAutoWipers)
  const wiper = T.wiper ? makeWiper(T.wiper, paint) : null;
  if (wiper) {
    chassis.add(wiper.mesh);
    small.push(wiper.mesh);
  }

  // tail lamps (their own material: brake lights flare, an indicator flashes one side)
  const tailMat = tailMaterial();
  chassis.add(new THREE.Mesh(T.tail, tailMat));

  // (the tuk-tuk's: its thin parts, gone past the ink's reach; what glows on it from dusk)
  const near = [];
  let litGeo = null;
  if (W) {
    const fine = new THREE.Mesh(W.fine, paint);
    chassis.add(fine);
    near.push(fine);
    if (!tuktukLit) tuktukLit = TUKTUK.litMaterial();
    litGeo = W.lit(livery);
    chassis.add(new THREE.Mesh(litGeo, tuktukLit));
  }

  // livery decals
  let tagNow = opts.tag || livery.tag;
  // (whether the tag's font was there when it was painted: a canvas letters with what's loaded then)
  const fontIn = (t) => !t || typeof document === 'undefined' || !document.fonts?.check || document.fonts.check(`700 78px ${scriptFace(t).face.split(',')[0]}`, t);
  let tagReady = fontIn(tagNow);
  let decalTex = decalTexture(livery, tagNow);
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
  small.push(decal);

  // (the papers inside its windscreen: seen through the glass, so drawn after it)
  if (W) {
    const papers = new THREE.Mesh(W.stuck, decalMat);
    papers.renderOrder = 3;
    chassis.add(papers);
    small.push(papers);
  }

  // the kit's parts: painted (inked), the fine ones (dropped with distance), its lamp glass, its stickers
  if (K) {
    const kitMesh = caster(new THREE.Mesh(K.geo, paint));
    kitMesh.receiveShadow = true;
    chassis.add(kitMesh);
    chassis.add(ink(new THREE.Mesh(K.ink, mats.outline)));
    const fine = new THREE.Mesh(K.fineGeo, paint);
    chassis.add(fine);
    small.push(fine);
    chassis.add(new THREE.Mesh(K.head, mats.head));
    // (the vinyl windows in the passengers' canvas sides)
    const vinyl = new THREE.Mesh(K.window, mats.glass);
    vinyl.renderOrder = 2;
    chassis.add(vinyl);
    const kd = new THREE.Mesh(K.decalGeo, decalMat);
    kd.renderOrder = 1;
    chassis.add(kd);
    small.push(kd);
    // (the windscreen's sticker is on the glass: drawn after it)
    const band = new THREE.Mesh(K.bandGeo, decalMat);
    band.renderOrder = 3;
    chassis.add(band);
    small.push(band);
  }
  // (Dr. D's: his eyes, always lit; his cape, moved with the speed: animateCape)
  let cape = null;
  let eyeMat = null;
  if (K?.eyes) {
    eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(K.eyeColor).multiplyScalar(1.6), toneMapped: false });
    chassis.add(new THREE.Mesh(K.eyes, eyeMat));
  }
  if (K?.cape) {
    const mesh = caster(new THREE.Mesh(K.cape.geo.clone(), paint));
    mesh.frustumCulled = false;
    chassis.add(mesh);
    cape = { mesh, hem: K.cape.hem, rest: K.cape.rest };
    animateCape(cape, 0, 0);
  }

  // driver + passengers
  const people = buildPeople(livery, opts, W?.seats);
  // (the Christmas event's autos: antlers, Santa's hat, the star lantern, fitted to this driver's
  // head and this cowl's face: vehicles/xmasKits.js)
  if (livery.xmas) {
    const X = xmasParts(livery.xmas, { head: headTop(people.geo), frontZ: cowlFace(T), outline: outlineGeometry });
    const xm = xmasMaterials(RAMP_HARD, withSelfLight);
    if (X.toon) chassis.add(caster(new THREE.Mesh(X.toon, xm.toon)));
    if (X.lit) chassis.add(new THREE.Mesh(X.lit, xm.lit));
    if (X.ink) chassis.add(ink(new THREE.Mesh(X.ink, mats.outlineThin)));
  }
  const peopleMesh = caster(new THREE.Mesh(people.geo, mats.people));
  chassis.add(peopleMesh);
  const peopleFar = new THREE.Mesh(people.far, mats.people);
  peopleFar.visible = false;
  chassis.add(peopleFar);
  const peopleInk = ink(new THREE.Mesh(people.ink, mats.outlineThin));
  chassis.add(peopleInk);
  let crew = people;
  let crewNow = crewOf(opts.crew ?? opts.indo);
  /** Dress the driver and passengers for the country the race is in: 'id', 'th', or '' (India's). */
  const setCrew = (who) => {
    if (crewOf(who) === crewNow) return;
    crewNow = crewOf(who);
    const next = buildPeople(livery, { ...opts, crew: crewNow }, W?.seats);
    peopleMesh.geometry = next.geo;
    peopleFar.geometry = next.far;
    peopleInk.geometry = next.ink;
    crew.geo.dispose();
    crew.far.dispose();
    crew.ink.dispose();
    crew = next;
  };

  // ---- handlebar (rotates with steering)
  const handle = new THREE.Group();
  handle.position.copy(T.handlePivot);
  handle.add(new THREE.Mesh(T.handle, paint));
  chassis.add(handle);

  // ---- wheels: each rides its spring and squashes (the group), and turns
  // (userData.spin, inside it)
  const makeWheel = (w) => {
    const g = new THREE.Group();
    const spin = new THREE.Group();
    const m = new THREE.Mesh(w.geo, paint);
    // opts.lite: the body's shadow and the contact blob cover the wheels'
    spin.add(opts.lite ? m : caster(m));
    spin.add(ink(new THREE.Mesh(w.ink, mats.outlineThin)));
    g.add(spin);
    g.userData.spin = spin;
    g.userData.mirror = 1;
    return g;
  };
  const rearWheels = [];
  for (const sx of [-1, 1]) {
    const w = makeWheel(K ? K.wheelR : T.wheelR);
    // the model has the right-hand wheel; mirror it for the left
    w.position.set(sx * Math.abs(T.rearPivot.x), T.rearPivot.y, T.rearPivot.z);
    if (sx > 0) w.scale.x = w.userData.mirror = -1;
    w.userData.baseY = T.rearPivot.y;
    w.userData.radius = T.meta.wheelRTyre.rMax;
    chassis.add(w);
    rearWheels.push(w);
  }

  // ---- front assembly: fork, mudguard, wheel (yaws with steering; rides
  // the front spring as one, the mudguard over the tyre)
  const front = new THREE.Group();
  front.position.copy(T.frontPivot);
  front.userData.baseY = T.frontPivot.y;
  front.add(caster(new THREE.Mesh(T.front, paint)));
  front.add(ink(new THREE.Mesh(T.frontInk, mats.outlineThin)));
  if (K) front.add(new THREE.Mesh(K.frontGeo, paint));
  const frontWheel = makeWheel(K ? K.wheelF : T.wheelF);
  frontWheel.userData.radius = T.meta.wheelFTyre.rMax;
  front.add(frontWheel);
  chassis.add(front);

  // ---- light glows
  // (the kit's head lamps stand out on pods: the glow and the lens flare sit on their glass)
  const L = K ? { ...T.lights, headL: K.lights.headL, headR: K.lights.headR } : T.lights;
  const headOut = kit ? 0.04 : 0.14;
  const glowTex = opts.glowTexture;
  const tailGlows = [];
  const headGlows = [];
  if (glowTex) {
    // (a material each: one side's halo flashes with its indicator. Its own soft light, warm
    // white at the heart going red, falling away smoothly: the street lamps' bright-cored glow in
    // red read as a solid red disc, the user's "glow in circles", 2026-12-05)
    for (const p of [L.tailL, L.tailR]) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tailGlowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }));
      s.scale.set(0.62, 0.5, 1);
      s.position.copy(p).add(new THREE.Vector3(0, 0, -0.05));
      chassis.add(s);
      tailGlows.push(s);
    }
    const headGlowMat = new THREE.SpriteMaterial({ map: glowTex, color: K?.eyeColor ?? 0xfff1d0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 });
    for (const p of [L.headL, L.headR]) {
      const s = new THREE.Sprite(headGlowMat);
      s.scale.set(0.6, 0.6, 1);
      s.position.copy(p).add(new THREE.Vector3(0, 0, headOut));
      chassis.add(s);
      headGlows.push(s);
    }
    // (a tuk-tuk's big one, in the middle of its face)
    if (L.headC) {
      const s = new THREE.Sprite(headGlowMat);
      s.scale.set(0.82, 0.82, 1);
      s.position.copy(L.headC).add(new THREE.Vector3(0, 0, headOut));
      chassis.add(s);
      headGlows.push(s);
    }
  }

  if (opts.garland) {
    const g = festiveGarland();
    const m = new THREE.Mesh(g.geometry, g.material);
    m.name = 'garland';
    small.push(m);
    chassis.add(m);
  }
  // contact shadow blob (always under the auto)
  let blob = null;
  if (opts.shadowMaterial) {
    blob = new THREE.Mesh(new THREE.PlaneGeometry(...(W?.blob || [1.85, 3.3])), opts.shadowMaterial);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.03;
    blob.renderOrder = 1;
    root.add(blob);
  }
  // (a tuk-tuk's coloured light on the road under it, after dark)
  if (W && opts.glowTexture && livery.glow) {
    let m = ledPools.get(livery.glow);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ map: opts.glowTexture, color: col(livery.glow).multiplyScalar(0.62), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      m.visible = lamps.on;
      ledPools.set(livery.glow, m);
    }
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 4.7).rotateX(-Math.PI / 2), m);
    pool.position.set(0, 0.034, -0.1);
    pool.renderOrder = 2;
    root.add(pool);
    near.push(pool);
  }

  return {
    root,
    pivot,
    chassis,
    front,
    frontWheel,
    rearWheels,
    handle,
    wiper,
    tailMat,
    tailSide: tailMat.userData.side, // each tail lamp's brightness: left, right (lamps.js)
    tailGlows,
    blink: paint.userData.blink, // the front indicators' flash: left, right
    blob,
    headGlow: headGlows[0] || null,
    headGlows,
    headLens,
    lensPos: W ? W.lensPos.clone() : new THREE.Vector3(0, (L.headL.y + L.headR.y) / 2, K ? L.headL.z + 0.02 : 0.96),
    lens: paint.userData.lens,
    exhaustPos: kit?.exhaust ? kit.exhaust.clone() : new THREE.Vector3(0.2, 0.24, -1.46),
    // (a kit with a pipe each side, Dr. D's: both smoke and burn, and his pilot flames: Game)
    exhaustPos2: K?.exhausts?.[1] ? K.exhausts[1].clone() : null,
    pipeFlame: K?.pipeFlame || null,
    cape, // (Dr. D's: animateCape each frame, Vehicle.syncModel)
    skin: W?.skin || null, // (another shape's own surface, for bullet holes: Combat._hole)
    detail: { inks, casters, small, near, level: 0, peopleNear: peopleMesh, peopleFar, far: opts.lite ? FAR_LITE : FAR },
    setCrew,
    rearPane,
    /** The rear panel's words repainted (a Christmas auto's in the player's language): only when they change, or their font came late. */
    setTag(text) {
      if (!text || (text === tagNow && tagReady)) return;
      tagNow = text;
      tagReady = fontIn(text);
      const old = decalTex;
      decalTex = decalTexture(livery, text);
      decalMat.map = decalTex;
      old.dispose();
    },
    get tag() {
      return tagNow;
    },
    dispose() {
      rearPane?.mat.dispose();
      decalTex.dispose();
      decalMat.dispose();
      tailMat.dispose();
      for (const g of tailGlows) g.material.dispose();
      paint.dispose();
      crew.geo.dispose();
      crew.far.dispose();
      crew.ink.dispose();
      wiper?.dispose();
      litGeo?.dispose();
      eyeMat?.dispose();
      cape?.mesh.geometry.dispose();
    },
  };
}

export { animateCape };
