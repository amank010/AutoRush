import * as THREE from 'three';
import {
  roadTexture,
  curbTexture,
  paverTexture,
  grassTexture,
  groundTexture,
  glassFacade,
  concreteFacade,
  shopFacade,
  colonialFacade,
  sandstoneFacade,
  brickFacade,
  slabTexture,
  glowTexture,
  blobTexture,
  lampPoolTexture,
  checkerTexture,
  brushTexture,
} from './textures.js';

/** Stepped lighting ramp for the cel-shaded look. */
export function gradientMap(values) {
  const data = new Uint8Array(values.length * 4);
  values.forEach((v, i) => {
    const c = Math.round(v * 255);
    data.set([c, c, c, 255], i * 4);
  });
  const t = new THREE.DataTexture(data, values.length, 1, THREE.RGBAFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export const RAMP_HARD = gradientMap([0.32, 0.62, 1.0]); // vehicles: crisp comic bands

// The world's ramp: five painterly bands, or (by daylight, see
// setWorldLight) a smooth falloff from the shade into full sun. Both live in
// one 20-texel texture so switching never reallocates it; the stepped one is
// each band repeated, which samples exactly like the 5-texel original.
const BANDS = [0.3, 0.42, 0.58, 0.78, 1.0];
const RAMP_RES = 20;
const rampValues = (smooth) =>
  Array.from({ length: RAMP_RES }, (_, i) => {
    if (!smooth) return BANDS[Math.floor((i * BANDS.length) / RAMP_RES)];
    const ndl = ((i + 0.5) / RAMP_RES) * 2 - 1; // the toon lookup is n.l * 0.5 + 0.5
    return 0.3 + 0.7 * Math.pow(Math.min(1, Math.max(0, (ndl + 0.08) / 1.08)), 0.85);
  });
export const RAMP_SOFT = gradientMap(rampValues(false)); // world: painterly

/** Daylight realism on or off: smooth shading on the world, less brush paint. */
export function setWorldLight(smooth, paint = 1) {
  WORLD_FX.uPaintMul.value = paint;
  if (RAMP_SOFT.userData.smooth === smooth) return;
  RAMP_SOFT.userData.smooth = smooth;
  rampValues(smooth).forEach((v, i) => RAMP_SOFT.image.data.fill(Math.round(v * 255), i * 4, i * 4 + 3));
  RAMP_SOFT.minFilter = RAMP_SOFT.magFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter;
  RAMP_SOFT.needsUpdate = true;
}

/**
 * Shadow-map materials for instanced shadow casters (customDepthMaterial).
 * three.js draws every other caster with one shared depth material, and each
 * switch of that material between instanced and plain meshes sends it back
 * through the shader lookup, allocating as it goes, several times a frame.
 * Instance colours count as a switch too, hence two of them.
 */
export const INSTANCED_DEPTH = new THREE.MeshDepthMaterial(); // with instanceColor
export const INSTANCED_DEPTH_PLAIN = new THREE.MeshDepthMaterial(); // without

/**
 * Uniforms shared by every "painted" world material. World updates them
 * (wetness when it rains, the sky colour that wet ground reflects).
 */
export const WORLD_FX = {
  uPaintMul: { value: 1 }, // scales every material's brush paint (daylight realism: less)
  uBrush: { value: null },
  uWet: { value: 0 },
  uSkyRefl: { value: new THREE.Color('#f7a879') },
};

/**
 * Turn a toon material into a hand-painted one (GameDesignStyle backdrops):
 * world-space brush grain, grime creeping up from the pavement, rain-stain
 * streaks down walls, a sky-tinted rim light, and wet darkening + sky sheen
 * on flat ground when it rains.
 *   paint:  strength of the brush grain (0..1)
 *   grime:  strength of base grime / wall streaks (0..1)
 *   road:   ground surface; also writes a wetness mask to alpha for the
 *           screen-space light streak reflections in PostFX
 */
export function paintWorld(mat, { paint = 1, grime = 1, road = false, rim = 1 } = {}) {
  WORLD_FX.uBrush.value ||= brushTexture();
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, WORLD_FX);
    shader.uniforms.uPaint = { value: paint };
    shader.uniforms.uGrime = { value: grime };
    shader.uniforms.uRim = { value: rim };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNorm;')
      .replace(
        '#include <fog_vertex>',
        `#include <fog_vertex>
        vec4 wp4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        wp4 = modelMatrix * wp4;
        vWPos = wp4.xyz;
        vWNorm = normalize((vec4(transformedNormal, 0.0) * viewMatrix).xyz);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWPos;
        varying vec3 vWNorm;
        uniform sampler2D uBrush;
        uniform float uWet, uPaint, uGrime, uRim, uPaintMul;
        uniform vec3 uSkyRefl;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 wn = normalize(vWNorm);
        vec3 bw = pow(abs(wn), vec3(4.0));
        bw /= (bw.x + bw.y + bw.z);
        vec3 bp = vWPos * 0.14;
        float brush = texture2D(uBrush, bp.zy).r * bw.x + texture2D(uBrush, bp.xz).r * bw.y + texture2D(uBrush, bp.xy).r * bw.z;
        // fine grain in the surface's own plane, slightly blurred so it
        // reads as paint texture rather than long grain lines
        vec2 fp = bw.y > 0.5 ? bp.xz : (bw.x > bw.z ? bp.zy : bp.xy);
        float fine = texture2D(uBrush, fp * 2.9 + 0.37, 1.0).r;
        diffuseColor.rgb *= 1.0 + clamp((brush - 0.5) * 0.7 + (fine - 0.5) * 0.2, -0.3, 0.3) * uPaint * uPaintMul;
        // painters shift hue as well as value: warm and cool strokes
        float hueN = texture2D(uBrush, bp.zx * 0.37 + bp.y * 0.21 + 0.5).r;
        vec3 tint = mix(vec3(1.07, 0.98, 0.9), vec3(0.9, 0.97, 1.09), smoothstep(0.35, 0.65, hueN));
        diffuseColor.rgb *= mix(vec3(1.0), tint, 0.75 * uPaint * uPaintMul);
        float vert = 1.0 - smoothstep(0.35, 0.7, abs(wn.y));
        // grime at the foot of walls, and rain stains running down them
        float g0 = (1.0 - smoothstep(0.0, 2.6, vWPos.y + (brush - 0.5) * 1.6)) * vert;
        // rain stains: broad soft washes running down the walls (a blurred
        // mip keeps them from turning into thin plank-like lines)
        float streak = texture2D(uBrush, vec2((vWPos.x + vWPos.z) * 0.08, vWPos.y * 0.01), 2.5).r;
        float stains = smoothstep(0.5, 0.66, streak) * vert * 0.26;
        diffuseColor.rgb *= 1.0 - (g0 * 0.32 + stains) * uGrime;
        // monsoon: everything a little darker, flat ground much darker
        float flatG = smoothstep(0.55, 0.9, wn.y);
        diffuseColor.rgb *= 1.0 - uWet * (0.16 + 0.3 * flatG);`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          vec3 vdir = normalize(vViewPosition);
          float fres = pow(1.0 - saturate(dot(normal, vdir)), 3.0);
          #if NUM_HEMI_LIGHTS > 0
            reflectedLight.indirectDiffuse += hemisphereLights[0].skyColor * diffuseColor.rgb * smoothstep(0.5, 0.85, 1.0 - saturate(dot(normal, vdir))) * 0.25 * uRim;
          #endif
          // wet sheen: flat ground mirrors the sky, strongest in puddles
          float pud = smoothstep(0.42, 0.62, texture2D(uBrush, vWPos.xz * 0.045).r);
          reflectedLight.indirectDiffuse += uSkyRefl * (0.05 + 0.5 * fres) * (0.45 + 0.8 * pud) * flatG * uWet;
        }`
      );
    if (road) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        float wetMask = uWet * flatG * (0.45 + 0.55 * smoothstep(0.4, 0.6, texture2D(uBrush, vWPos.xz * 0.045).r));
        gl_FragColor.a = 1.0 - wetMask;`
      );
    }
  };
  mat.customProgramCacheKey = () => `paintWorld${road ? 'Road' : ''}`;
  return mat;
}

/**
 * Shared material library. Everything that changes with time of day is kept
 * here so World.applyPreset() can retune it in one place.
 */
export function createMaterials() {
  const tex = {
    road: roadTexture({ lanes: true, seed: 1 }),
    roadOld: roadTexture({ lanes: false, worn: true, seed: 4 }),
    curb: curbTexture(),
    paver: paverTexture(),
    grass: grassTexture(),
    ground: groundTexture(),
    glow: glowTexture(),
    blob: blobTexture(),
    lampPool: lampPoolTexture(),
    checker: checkerTexture(),
  };
  const glass = glassFacade();
  const concrete = concreteFacade();
  const shop = shopFacade();
  const colonial = colonialFacade();
  const sandstone = sandstoneFacade();
  const brick = brickFacade();

  const toon = (params, fx) => paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, ...params }), fx);
  const ROAD = { paint: 0.45, grime: 0, road: true };

  const m = {
    tex,
    road: toon({ map: tex.road }, ROAD),
    roadOld: toon({ map: tex.roadOld }, ROAD),
    curb: toon({ map: tex.curb }, { paint: 0.5, grime: 0.4, road: true }),
    paver: toon({ map: tex.paver }, ROAD),
    grass: toon({ map: tex.grass }, { paint: 0.6, grime: 0 }),
    ground: toon({ map: tex.ground }, { paint: 0.6, grime: 0, road: true }),
    checker: toon({ map: tex.checker }, ROAD),
    // vertex-coloured, untextured (trim, roofs, concrete, props, metro, flyover)
    plain: toon({ vertexColors: true }, { paint: 1.1, grime: 1 }),
    // facades: map tinted by vertex colour + lit windows
    glass: toon({ map: glass.map, emissiveMap: glass.emissiveMap, emissive: 0xffffff, vertexColors: true }, { paint: 0.55, grime: 0.6 }),
    concrete: toon({ map: concrete.map, emissiveMap: concrete.emissiveMap, emissive: 0xffffff, vertexColors: true }, { paint: 0.8, grime: 1 }),
    shop: toon({ map: shop.map, emissiveMap: shop.emissiveMap, emissive: 0xffffff, vertexColors: true }, { paint: 0.8, grime: 1 }),
    // Delhi's walls (and Mahipalpur's brick)
    colonial: toon({ map: colonial.map, emissiveMap: colonial.emissiveMap, emissive: 0xffffff, vertexColors: true }, { paint: 0.7, grime: 0.9 }),
    sandstone: toon({ map: sandstone.map, emissiveMap: sandstone.emissiveMap, emissive: 0xffffff, vertexColors: true }, { paint: 0.7, grime: 0.8 }),
    brick: toon({ map: brick.map, emissiveMap: brick.emissiveMap, emissive: 0xffffff, vertexColors: true }, { paint: 0.7, grime: 1 }),
    // self-lit: lamp bulbs, neon tubes (colour > 1 feeds the bloom)
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.85, 0.55).multiplyScalar(3) }),
    neonPink: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3fae').multiplyScalar(2.2) }),
    emissiveVC: new THREE.MeshBasicMaterial({ vertexColors: true }),
    // road studs: dull by day, bright at night (World.applyPreset)
    stud: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glowSprite: new THREE.SpriteMaterial({ map: tex.glow, color: 0xffd9a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    // Lamplight on the ground. It multiplies what is already drawn there
    // (out = dst * (1 + light)) the way real light scales a surface's own
    // colour: asphalt keeps its grain and the lane paint glows, instead of an
    // additive orange haze painted over the road. Strength: World.applyPreset.
    lightPool: new THREE.MeshBasicMaterial({
      map: tex.lampPool,
      vertexColors: true, // pools fade to black where there is nothing to light
      color: new THREE.Color(1, 0.84, 0.6),
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.OneFactor,
      depthWrite: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    shadowBlob: new THREE.MeshBasicMaterial({
      map: tex.blob,
      color: 0x000000,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  };
  m.facades = [m.glass, m.concrete, m.shop, m.colonial, m.sandstone, m.brick];
  // pavement stone per track (World.buildTrack swaps the paver material's map)
  tex.pavers = { interlock: tex.paver, sandstone: slabTexture('sandstone'), granite: slabTexture('granite') };
  return m;
}
