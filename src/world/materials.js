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
  glowTexture,
  blobTexture,
  checkerTexture,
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
export const RAMP_SOFT = gradientMap([0.3, 0.42, 0.58, 0.78, 1.0]); // world: painterly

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
    checker: checkerTexture(),
  };
  const glass = glassFacade();
  const concrete = concreteFacade();
  const shop = shopFacade();

  const toon = (params) => new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, ...params });

  const m = {
    tex,
    road: toon({ map: tex.road }),
    roadOld: toon({ map: tex.roadOld }),
    curb: toon({ map: tex.curb }),
    paver: toon({ map: tex.paver }),
    grass: toon({ map: tex.grass }),
    ground: toon({ map: tex.ground }),
    checker: toon({ map: tex.checker }),
    // vertex-coloured, untextured (trim, roofs, concrete, props)
    plain: toon({ vertexColors: true }),
    // facades: map tinted by vertex colour + lit windows
    glass: toon({ map: glass.map, emissiveMap: glass.emissiveMap, emissive: 0xffffff, vertexColors: true }),
    concrete: toon({ map: concrete.map, emissiveMap: concrete.emissiveMap, emissive: 0xffffff, vertexColors: true }),
    shop: toon({ map: shop.map, emissiveMap: shop.emissiveMap, emissive: 0xffffff, vertexColors: true }),
    // self-lit: lamp bulbs, neon tubes (colour > 1 feeds the bloom)
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.85, 0.55).multiplyScalar(3) }),
    neonPink: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3fae').multiplyScalar(2.2) }),
    emissiveVC: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glowSprite: new THREE.SpriteMaterial({ map: tex.glow, color: 0xffd9a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    lightPool: new THREE.MeshBasicMaterial({
      map: tex.blob,
      color: new THREE.Color(1, 0.72, 0.4),
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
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
  m.facades = [m.glass, m.concrete, m.shop];
  return m;
}
