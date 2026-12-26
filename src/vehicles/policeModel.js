import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { GeoBuilder } from '../core/GeoBuilder.js';
import { RAMP_HARD, withCityAO } from '../world/materials.js';
import { ENV_PARS, ENV_AMBIENT, envUniforms } from '../world/envLight.js';
import { outlineGeometry, sharedMaterials, selfLight, LENS_FADE, seatedPeople } from './autoModel.js';
import { DIM_RED, DIM_BLUE, skyUniform } from './policeLights.js';
import { weaponMesh, MUZZLE } from '../weapons/gunModels.js';
import {
  AW, AH, JEEP_MAP, JEEP_DISC, WHITE_PX, BAR_FACE, JEEP_WINDOWS, WIN_Y0, WIN_Y1, REAR_WIN, ARCH_Z, ARCH_Y, ARCH_R, LIVERIES, jeepTexture,
  BW, BH, BIKE_MAP, BIKE_SEAT, BIKE_WHITE, BIKE_PLATE, bikeTexture, lensTexture, PLATES, repaintJeepPlates, repaintBikePlate,
} from './policeLivery.js';

// The police: a boxy four-wheel-drive jeep with a roof light bar, and a big
// old single-cylinder motorbike, both built from street photos (Police/) and
// painted on canvases (policeLivery.js) over the autos' comic shading (cel
// bands, a hard painted highlight, ink outlines). The liveries are generic
// on purpose: no real force's crest and no maker's badge.
//
// Local frame as the autos': +Z forward, +Y up, origin on the ground midway
// between the axles; the driver's right is -X.

const col = (hex) => new THREE.Color(hex);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const WHITE = col('#ffffff');
const DARK = col('#22242b');
const STEEL = col('#8d939c');
const CHROME = col('#c9ced4');
const TYRE = col('#1c1c22');
const KHAKI = col('#8f7c52');
const KHAKI_DARK = col('#786846');
const SKIN = col('#8a5a3c');
const NAVY_CAP = col('#1c2748');
const GOLD = col('#c99a2e');
const HELMET = col('#e9b113');

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------
let shared = null;
export function materials() {
  if (shared) return shared;
  const autos = sharedMaterials();
  shared = {
    paint: paintMaterial(), // (the cones)
    glass: glassMaterial(),
    lamps: new THREE.MeshBasicMaterial({ vertexColors: true }),
    head: autos.head,
    people: autos.people,
    ink: autos.outline,
    inkThin: autos.outlineThin,
  };
  shared.paint.userData.lens.value = 0;
  return shared;
}

/**
 * Painted over a canvas (and vertex colours for the parts that are one
 * colour), lit like the autos: their toon bands, hard painted highlight and
 * sky rim light; and, because a car's flat panels only look solid by what
 * they reflect, the street in the paint: the bright sky and horizon above,
 * the dark road below, a soft sheen of the sun, stronger at a glancing
 * angle. Road dust dulls it low down, chrome is nearly all reflection,
 * rubber none. uFlash: the light bar's colour falling on the body round it.
 * Each vehicle has its own (its own LENS_FADE switch and flash); they all
 * share one shader.
 */
export function paintMaterial(map = null) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP_HARD, map });
  const lens = { value: 1 };
  const flash = { value: new THREE.Color(0, 0, 0) };
  m.userData.lens = lens;
  m.userData.flash = flash;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.selfLight = selfLight;
    shader.uniforms.uLens = lens;
    shader.uniforms.uFlash = flash;
    envUniforms(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform float selfLight;
        uniform float uLens;
        uniform vec3 uFlash;
        varying vec3 vObj;
        ${ENV_PARS}
        float polHash(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.zyx + 31.32);
          return fract((p.x + p.y) * p.z);
        }
        float polNoise(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(polHash(i), polHash(i + vec3(1, 0, 0)), f.x), mix(polHash(i + vec3(0, 1, 0)), polHash(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(polHash(i + vec3(0, 0, 1)), polHash(i + vec3(1, 0, 1)), f.x), mix(polHash(i + vec3(0, 1, 1)), polHash(i + vec3(1, 1, 1)), f.x), f.y),
            f.z);
        }`
      )
      .replace(
        '#include <lights_toon_pars_fragment>',
        /* glsl */ `#include <lights_toon_pars_fragment>
        float polGloss = 0.3; // how much it reflects
        float polMetal = 0.0; // and how much of it is nothing but reflection
        void RE_Direct_Police(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight) {
          RE_Direct_Toon(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
          vec3 h = normalize(directLight.direction + geometryViewDir);
          float nh = max(dot(geometryNormal, h), 0.0);
          float spec = smoothstep(0.975, 0.999, nh);
          reflectedLight.directSpecular += directLight.color * spec * spec * polGloss * 0.07;
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Police`
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        #ifdef USE_MAP
          // (plain white on the canvas: a part coloured by its vertices, shiny by how bright it is)
          if (min(sampledDiffuseColor.r, min(sampledDiffuseColor.g, sampledDiffuseColor.b)) > 0.985) {
            float lum = max(vColor.r, max(vColor.g, vColor.b));
            polGloss = smoothstep(0.06, 0.6, lum) * 0.8;
            polMetal = smoothstep(0.42, 0.62, lum) * (1.0 - smoothstep(0.03, 0.09, max(vColor.r, max(vColor.g, vColor.b)) - min(vColor.r, min(vColor.g, vColor.b))));
          } else {
            polGloss = 0.35 + 0.65 * smoothstep(0.42, 1.05, vObj.y);
          }
        #endif
        float n = polNoise(vObj * vec3(5.0, 9.0, 5.0)) * 0.6 + polNoise(vObj * 21.0) * 0.4;
        polGloss *= 0.8 + 0.2 * n;
        diffuseColor.rgb *= 0.95 + 0.1 * n;
        diffuseColor.rgb *= mix(0.8, 1.0, smoothstep(0.1, 0.8, vObj.y + n * 0.06));
        ${LENS_FADE}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        // the light bar's flash on the roof, the bonnet and the tops of the doors
        totalEmissiveRadiance += diffuseColor.rgb * (selfLight + uFlash * smoothstep(0.75, 1.95, vObj.y));`
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
        ${ENV_AMBIENT}
        #if NUM_HEMI_LIGHTS > 0
          vec3 polV = normalize(vViewPosition);
          float ndv = saturate(dot(normal, polV));
          float fres = 1.0 - ndv;
          reflectedLight.indirectDiffuse += hemisphereLights[0].skyColor * diffuseColor.rgb * smoothstep(0.55, 0.82, fres) * 0.22;
          // the street in the paint
          vec3 polR = reflect(-polV, normal);
          vec3 polW = inverseTransformDirection(polR, viewMatrix);
          vec3 skyC = hemisphereLights[0].skyColor * RECIPROCAL_PI;
          vec3 gndC = hemisphereLights[0].groundColor * RECIPROCAL_PI;
          // road, a crisp horizon, bright low sky, deeper overhead
          vec3 envC = mix(gndC * 0.45, mix(skyC * 1.6, skyC * 0.8, smoothstep(0.02, 0.65, polW.y)), smoothstep(-0.03, 0.02, polW.y));
          // (sky reflections on, world/envLight.js: the real sky, its clouds and the sun, in place of the hemisphere's two colours)
          if (uEnv > 0.001) envC = mix(envC, envDome(polW) * 1.15, uEnv);
          float polF = 0.018 + 0.982 * fres * fres * fres * fres * fres;
          reflectedLight.directSpecular += envC * mix(polF, 1.25, polMetal) * polGloss;
          // chrome has no colour of its own
          reflectedLight.indirectDiffuse *= 1.0 - polMetal * 0.75;
          reflectedLight.directDiffuse *= 1.0 - polMetal * 0.75;
          #if NUM_DIR_LIGHTS > 0
            // a broad soft sheen of the sun
            float polSun = saturate(dot(polR, directionalLights[0].direction));
            reflectedLight.directSpecular += directionalLights[0].color * (polSun * polSun * polSun * polSun * polSun * polSun * polSun * polSun) * polGloss * 0.025;
          #endif
        #endif`
      )
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + totalEmissiveRadiance;'
      );
  };
  m.customProgramCacheKey = () => 'policePaint';
  return m;
}

/**
 * Windows: a dark tint you can see the crew through, the sky reflecting more
 * the flatter you look across them, and one faint diagonal glint.
 */
function glassMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: 0x1d2c3a, transparent: true, opacity: 0.5, depthWrite: false, forceSinglePass: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSky = skyUniform;
    envUniforms(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGl;\nvarying vec3 vGlV;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGl = position;\nvGlV = -(modelViewMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uSky;\nvarying vec3 vGl;\nvarying vec3 vGlV;\n${ENV_PARS}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec3 glN = normalize(cross(dFdx(vGlV), dFdy(vGlV)));
        float glF = 1.0 - abs(dot(glN, normalize(vGlV)));
        float glSky = 0.1 + 0.62 * glF * glF * glF + 0.16 * smoothstep(1.4, 1.85, vGl.y);
        vec3 glCol = uSky * 0.5;
        if (uEnv > 0.001) {
          // sky reflections (world/envLight.js): what the pane really faces
          vec3 glV = normalize(vGlV);
          vec3 glNf = glN * sign(dot(glN, glV) + 1e-4);
          glCol = mix(glCol, envDome(inverseTransformDirection(reflect(-glV, glNf), viewMatrix)), uEnv);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, glCol, min(0.85, glSky));
        float s = fract((vGl.z * 0.4 + vGl.y * 0.7 + vGl.x * 0.2) * 0.8);
        diffuseColor.rgb += glCol * 0.14 * smoothstep(0.1, 0.13, s) * (1.0 - smoothstep(0.24, 0.27, s));
        diffuseColor.a = mix(diffuseColor.a, 0.86, min(1.0, glSky * 0.9));`
      );
  };
  m.customProgramCacheKey = () => 'policeGlass';
  return m;
}

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------
const ID = new THREE.Matrix4();
const hull = (pts) => new ConvexGeometry(pts.map(([x, y, z]) => V(x, y, z)));

/** Matrix placing a Y-aligned primitive between points a and b. */
function between(a, b) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
  return { m: new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), q, V(1, 1, 1)), len };
}

/** Just the positions (geometries to merge into one ink shell must match). */
const bare = (g, m = ID) => {
  const src = g.index ? g.toNonIndexed() : g;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', src.attributes.position.clone());
  return out.applyMatrix4(m);
};

/** A police officer, for seatedPeople's addPerson: the autos' people in khaki and boots. */
const OFFICER = { shirt: KHAKI, legs: KHAKI_DARK, skinTone: SKIN, hair: '#17120f', shoes: '#17120e', plain: true };
/**
 * The officers' uniforms, by force: India's khaki with a navy cap and a
 * yellow helmet; Indonesia's police (Polri) in their brown (Sabhara, the
 * patrols) and the traffic police (Lalu Lintas) in a hi-vis vest and a
 * white cap or helmet; Thailand's in khaki with a maroon cap, their traffic
 * police (on the bikes) in a navy vest banded in lime and a white helmet.
 */
const THAI_OFFICER = { ...OFFICER, shirt: col('#a18a5f'), legs: col('#7f6a45'), skinTone: '#b9855e', hair: '#120f0e', moustache: false };
export const UNIFORMS = {
  in: { officer: OFFICER, cap: NAVY_CAP, helmet: HELMET },
  polri: { officer: { ...OFFICER, shirt: col('#86684a'), legs: col('#4e3c2a') }, cap: col('#4a3826'), helmet: col('#f2f2f0') },
  lantas: { officer: { ...OFFICER, shirt: col('#d2f03a'), legs: col('#3a3328') }, cap: col('#f4f4f2'), helmet: col('#f4f4f2') },
  thai: { officer: THAI_OFFICER, cap: col('#5a1626'), helmet: col('#f2f2f0') },
  thaitraffic: { officer: { ...THAI_OFFICER, vest: { c: col('#1d3a86'), band: col('#d8f03c') } }, cap: col('#f4f4f2'), helmet: col('#f4f4f2') },
};

/** A full helmet (shell, dark visor) on the head at h. */
function helmet(crew, h, shell = HELMET) {
  const m = new THREE.Matrix4().makeTranslation(h.x, h.y + 0.012, h.z);
  crew.wear(new THREE.SphereGeometry(1, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.66).scale(0.128, 0.138, 0.14), m, shell);
  crew.wear(new THREE.SphereGeometry(1, 12, 6, Math.PI / 2 - 0.95, 1.9, Math.PI * 0.42, Math.PI * 0.2).scale(0.134, 0.13, 0.142), m, col('#10141a'));
}

/** The light bar's two halves, glows and road pools (each vehicle flashes on its own). */
export function lightBar(group, red, blue, glowTexture, size, at = null, lens = null, only = false) {
  // (only: both halves one colour, flashing in turn: 'blue' as Indonesia's are, or 'red', Thailand's)
  const blueOnly = only === true || only === 'blue';
  const redOnly = only === 'red';
  const redMat = new THREE.MeshBasicMaterial({ color: (blueOnly ? DIM_BLUE : DIM_RED).clone(), map: lens });
  const blueMat = new THREE.MeshBasicMaterial({ color: (redOnly ? DIM_RED : DIM_BLUE).clone(), map: lens });
  for (const [geo, mat] of [[red, redMat], [blue, blueMat]]) group.add(new THREE.Mesh(geo, mat));
  const glows = [];
  if (glowTexture) {
    [[red, blueOnly ? 0x2a5cff : 0xff2418], [blue, redOnly ? 0xff2418 : 0x2a5cff]].forEach(([geo, c], k) => {
      geo.computeBoundingBox();
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
      if (at) s.position.copy(at[k]);
      else geo.boundingBox.getCenter(s.position);
      s.position.y += 0.05;
      s.scale.set(size, size, 1);
      group.add(s);
      glows.push(s);
    });
  }
  return { redMat, blueMat, glows, blueOnly, redOnly };
}

/**
 * A flashing red/blue pool on the road round the vehicle (night only),
 * reaching further ahead than behind: one on the player's tail lights up
 * the road round the player.
 */
export function roadPool(root, poolMaterial, size) {
  if (!poolMaterial) return null;
  const g = new THREE.PlaneGeometry(size, size * 1.3).rotateX(-Math.PI / 2).translate(0, 0, size * 0.25);
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  const mat = poolMaterial.clone();
  mat.visible = true; // (the street lamps' pools are hidden by day, not this one)
  const pool = new THREE.Mesh(g, mat);
  pool.position.y = 0.05;
  pool.renderOrder = 2;
  pool.visible = false;
  root.add(pool);
  return pool;
}

export function blobShadow(root, material, w, l) {
  if (!material) return null;
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(w, l), material);
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.03;
  blob.renderOrder = 1;
  root.add(blob);
  return blob;
}

// ---------------------------------------------------------------------------
// Built on a painted atlas
// ---------------------------------------------------------------------------
/**
 * Add a geometry to a builder, each triangle looking up its place on the
 * atlas by which way it faces: map(position, face normal) gives reference
 * pixels [x, y], or null for plain white (the colour c then shows as it
 * is). Its vertices keep their own normals (smooth, where it is rounded).
 */
function addMapped(b, geom, map, size, c = WHITE, matrix = ID) {
  const g = geom.index ? geom.toNonIndexed() : geom;
  const P = g.attributes.position;
  const N = g.attributes.normal;
  const nm = new THREE.Matrix3().getNormalMatrix(matrix);
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const n = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const base = b.count;
  for (let i = 0; i + 2 < P.count; i += 3) {
    for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(P, i + k).applyMatrix4(matrix);
    const face = e1.subVectors(v[1], v[0]).cross(e2.subVectors(v[2], v[0])).normalize();
    for (let k = 0; k < 3; k++) {
      n.fromBufferAttribute(N, i + k).applyMatrix3(nm).normalize();
      const px = map(v[k], face) || size.white;
      b.vert(v[k].x, v[k].y, v[k].z, n.x, n.y, n.z, px[0] / size.w, 1 - px[1] / size.h, c);
    }
  }
  for (let i = 0; i + 2 < P.count; i += 3) b.idx.push(base + i, base + i + 1, base + i + 2);
}

/**
 * Crown a body's panels: bend its normals gently out from the middle (a real
 * panel is never flat), so the light and the sky's reflection sweep across
 * them. The bend is linear in position, so it reads the same over a panel
 * however it was cut into triangles.
 */
function crownNormals(b, cy, kx, ky, kz) {
  for (let i = 0; i < b.count; i++) {
    const nx = b.nor[i * 3];
    const ny = b.nor[i * 3 + 1];
    const nz = b.nor[i * 3 + 2];
    const x = nx + b.pos[i * 3] * kx * (1 - Math.abs(nx));
    const y = ny + (b.pos[i * 3 + 1] - cy) * ky * (1 - Math.abs(ny));
    const z = nz + b.pos[i * 3 + 2] * kz * (1 - Math.abs(nz));
    const l = Math.hypot(x, y, z) || 1;
    b.nor[i * 3] = x / l;
    b.nor[i * 3 + 1] = y / l;
    b.nor[i * 3 + 2] = z / l;
  }
}

/** A hull with its small angles smoothed over: a rounded shape, its real edges kept. */
const rounded = (pts, crease = 0.62) => toCreasedNormals(hull(pts), crease);

/** A flat panel with holes: outline points (a, b) -> world by toWorld; n: which way it faces. */
function panel(b, outer, holes, toWorld, n, map, size, c = WHITE) {
  const tris = THREE.ShapeUtils.triangulateShape(outer.map(([x, y]) => new THREE.Vector2(x, y)), holes.map((h) => h.map(([x, y]) => new THREE.Vector2(x, y))));
  const all = [outer, ...holes].flat();
  const base = b.count;
  const W = all.map(([x, y]) => toWorld(x, y));
  const normal = new THREE.Vector3(...n).normalize();
  for (const w of W) {
    const px = map(w, normal) || size.white;
    b.vert(w.x, w.y, w.z, normal.x, normal.y, normal.z, px[0] / size.w, 1 - px[1] / size.h, c);
  }
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (const [i, j, k] of tris) {
    u.subVectors(W[j], W[i]);
    v.subVectors(W[k], W[i]);
    if (u.cross(v).dot(normal) >= 0) b.idx.push(base + i, base + j, base + k);
    else b.idx.push(base + i, base + k, base + j);
  }
}

/** Part of a circle round (cz, cy), from angle a0 to a1. */
function arc(cz, cy, r, a0, a1, n = 10) {
  const out = [];
  for (let k = 0; k <= n; k++) {
    const a = a0 + ((a1 - a0) * k) / n;
    out.push([cz + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

/** A rounded tyre along x: outer radius R, width w, down to rimR on each side. */
function tyreGeometry(R, w, rimR) {
  const hw = w / 2;
  const sh = Math.min(0.05, hw * 0.5);
  const pts = [new THREE.Vector2(rimR, -hw * 0.82), new THREE.Vector2((rimR + R) / 2, -hw * 0.98)];
  for (let k = 0; k <= 4; k++) {
    const a = (k / 4) * (Math.PI / 2);
    pts.push(new THREE.Vector2(R - sh + Math.sin(a) * sh, -hw + sh - Math.cos(a) * sh));
  }
  for (let k = 0; k <= 4; k++) {
    const a = (k / 4) * (Math.PI / 2);
    pts.push(new THREE.Vector2(R - sh + Math.cos(a) * sh, hw - sh + Math.sin(a) * sh));
  }
  pts.push(new THREE.Vector2((rimR + R) / 2, hw * 0.98), new THREE.Vector2(rimR, hw * 0.82));
  return new THREE.LatheGeometry(pts, 26).rotateZ(Math.PI / 2);
}

/** A pressed steel wheel, dished, facing +x and -x (its bolts and vents off the atlas). */
function steelWheel(b, R, w, disc, size) {
  const hw = w / 2;
  const prof = [[0, 0.98], [0.05, 0.98], [0.062, 0.72], [0.1, 0.5], [0.19, 0.42], [0.225, 0.62], [0.243, 0.95], [0.262, 0.98], [0.274, 0.8]].map(([r, a]) => new THREE.Vector2(r, -hw * a));
  const face = new THREE.LatheGeometry(prof, 22).rotateZ(Math.PI / 2);
  const look = (p) => [disc[0] + (p.z / R) * disc[2], disc[1] - (p.y / R) * disc[2]];
  addMapped(b, face, look, size);
  addMapped(b, face.clone().rotateY(Math.PI), look, size);
  addMapped(b, tyreGeometry(R, w, 0.27), () => null, size, TYRE);
}

const SIZE_JEEP = { w: AW, h: AH, white: WHITE_PX };
const SIZE_BIKE = { w: BW, h: BH, white: BIKE_WHITE };
// (a quad all on plain white, its colour its own)
const W_UV = [0, 1, 2, 3].flatMap(() => [WHITE_PX[0] / AW, 1 - WHITE_PX[1] / AH]);

// ---------------------------------------------------------------------------
// The jeep
// ---------------------------------------------------------------------------
const JX = 0.86; // half width of the body's sides
const SILL = 0.46;
const BELT = 1.2;
const GUTTER = 1.86;
const NOSE = 2.04;
const TAIL = -2.0;
const COWL = 0.92; // where the windscreen meets the bonnet
const HEADER = 0.52; // … and the roof
const JEEP_WHEEL_R = 0.365;
const CORNER = 0.09; // how round the body's rear corners and front wings are
const upperX = (y) => JX - ((y - BELT) / (GUTTER - BELT)) * 0.07; // (the sides lean in above the waist)

/** Every painted face looks up its view of the atlas (policeLivery.js): from the side, the ends, above. */
function jeepMap(p, n) {
  const ax = Math.abs(n.x);
  const ay = Math.abs(n.y);
  const az = Math.abs(n.z);
  if (ax >= ay && ax >= az) return n.x > 0 ? JEEP_MAP.sideP(p.z, p.y) : JEEP_MAP.sideN(p.z, p.y);
  if (az >= ay) {
    if (n.z < 0) return JEEP_MAP.rear(p.x, p.y);
    return p.y < 1.27 ? JEEP_MAP.front(p.x, p.y) : JEEP_MAP.roof(p.x, 0.5);
  }
  if (n.y < 0) return null;
  return p.z > 0.75 ? JEEP_MAP.hood(p.x, p.z) : JEEP_MAP.roof(p.x, p.z);
}

/** The windows an officer leans out of (JEEP_WINDOWS): the front door's on the left, the rear door's on the right. */
const GUNNER_PANES = [2, 1];
const REVEAL = 0.075; // m: how thick the door is round a window (its frame's rubber, its sill)
const RUBBER = col('#121419');
/**
 * Round a window's hole in the side (sx: which side; hole: its corners [z, y],
 * round the way JEEP_WINDOWS gives them), the door's thickness: each edge of
 * the hole goes REVEAL in from the skin, facing into the hole. Seen through the
 * glass it's the frame's rubber; with the glass wound down, the sill.
 */
function windowReveal(b, sx, hole) {
  const cz = hole.reduce((a, p) => a + p[0], 0) / hole.length;
  const cy = hole.reduce((a, p) => a + p[1], 0) / hole.length;
  for (let k = 0; k < hole.length; k++) {
    const [z0, y0] = hole[k];
    const [z1, y1] = hole[(k + 1) % hole.length];
    if (Math.hypot(z1 - z0, y1 - y0) < 1e-4) continue;
    const out0 = [sx * upperX(y0), y0, z0];
    const out1 = [sx * upperX(y1), y1, z1];
    const in0 = [sx * (upperX(y0) - REVEAL), y0, z0];
    const in1 = [sx * (upperX(y1) - REVEAL), y1, z1];
    // (facing into the hole: towards its middle, square to the edge)
    const ez = z1 - z0;
    const ey = y1 - y0;
    const len = Math.hypot(ez, ey);
    let nz = -ey / len;
    let ny = ez / len;
    if (nz * (cz - (z0 + z1) / 2) + ny * (cy - (y0 + y1) / 2) < 0) {
      nz = -nz;
      ny = -ny;
    }
    // the winding that faces that way
    const ax = out1[0] - out0[0], ay = out1[1] - out0[1], az = out1[2] - out0[2];
    const bx = in0[0] - out0[0], by = in0[1] - out0[1], bz = in0[2] - out0[2];
    const gy = az * bx - ax * bz;
    const gz = ax * by - ay * bx;
    if (gy * ny + gz * nz >= 0) b.quad(out0, out1, in1, in0, W_UV, RUBBER, [0, ny, nz]);
    else b.quad(out1, out0, in0, in1, W_UV, RUBBER, [0, ny, nz]);
  }
}

const jeepCache = new Map();
/** The jeep's parts, one set of geometry per livery (its colours are in its vertices). */
function jeepGeometry(L) {
  if (jeepCache.has(L.id)) return jeepCache.get(L.id);
  const b = new GeoBuilder(); // the whole body, on the atlas
  const head = new GeoBuilder(); // the bulbs
  const tail = new GeoBuilder(); // the tail lamps' red
  const glass = new GeoBuilder();
  const panes = [new GeoBuilder(), new GeoBuilder()]; // (the windows the officer winds down: GUNNER_PANES)
  const ink = [];
  const plain = (g, c, m = ID) => addMapped(b, g, () => null, SIZE_JEEP, c, m);
  const painted = (g, m = ID) => addMapped(b, g, jeepMap, SIZE_JEEP, WHITE, m);
  const box = (x, y, z, sx, sy, sz, c) => plain(new THREE.BoxGeometry(sx, sy, sz), c, new THREE.Matrix4().makeTranslation(x, y, z));
  // a small part with its edges rounded off (a mirror, a handle, a grille slat)
  const pill = (x, y, z, sx, sy, sz, c, r = 0.012) => plain(new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(r, sx / 2.01, sy / 2.01, sz / 2.01)), c, new THREE.Matrix4().makeTranslation(x, y, z));
  const flare = col(L.flare);
  const bumperCol = col(L.bumper);
  const hingeCol = L.stripes === 'bands' ? col('#d6cfbf') : col('#10151d');
  const tailEnd = TAIL + CORNER;
  const noseEnd = NOSE - 0.16;

  for (const sx of [1, -1]) {
    // ---- the side below the waist, with the wheel arches cut out of it
    const a0 = Math.asin((SILL - ARCH_Y) / ARCH_R);
    const low = [
      [tailEnd, SILL],
      ...arc(-ARCH_Z, ARCH_Y, ARCH_R, Math.PI - a0, a0, 14),
      ...arc(ARCH_Z, ARCH_Y, ARCH_R, Math.PI - a0, a0, 14),
      [noseEnd, SILL],
      [noseEnd, 1.14],
      [COWL, BELT],
      [tailEnd, BELT],
    ];
    panel(b, low, [], (z, y) => V(sx * JX, y, z), [sx, 0, 0], jeepMap, SIZE_JEEP);
    // ---- above it, leaning in: the pillars and the roof rail round the windows
    const up = [[tailEnd, BELT], [COWL, BELT], [HEADER, GUTTER], [tailEnd, GUTTER]];
    const holes = JEEP_WINDOWS.map((w) => [[w.z0, WIN_Y0], [w.z1, WIN_Y0], [w.z2, WIN_Y1], [w.z3, WIN_Y1]]);
    panel(b, up, holes, (z, y) => V(sx * upperX(y), y, z), [sx * 0.995, 0.1, 0], jeepMap, SIZE_JEEP);
    // ---- the rear corner, rounded from the sill to the gutter
    const cornerPts = [];
    for (const y of [SILL, BELT, GUTTER]) {
      const k = upperX(Math.max(y, BELT)) / JX;
      for (let t = 0; t <= 5; t++) {
        const ang = (t / 5) * (Math.PI / 2);
        cornerPts.push([sx * (JX - CORNER + Math.cos(ang) * CORNER) * k, y, tailEnd - Math.sin(ang) * CORNER]);
      }
      cornerPts.push([sx * (JX - CORNER) * k, y, tailEnd]);
    }
    painted(rounded(cornerPts, 0.8));
    // ---- the window glass, set just inside (the two the officer leans out of are panes of their
    // own, that wind down into the door: GUNNER_AT); and round each window, the door's thickness:
    // its frame's rubber, and the sill an open window shows
    for (const w of JEEP_WINDOWS) {
      const pane = sx > 0 && w === JEEP_WINDOWS[GUNNER_PANES[0]] ? panes[0] : sx < 0 && w === JEEP_WINDOWS[GUNNER_PANES[1]] ? panes[1] : glass;
      const at = (z, y) => [sx * (upperX(y) - 0.012), y, z];
      const q = [at(w.z0, WIN_Y0), at(w.z1, WIN_Y0), at(w.z2, WIN_Y1), at(w.z3, WIN_Y1)];
      if (sx > 0) pane.quad(q[1], q[0], q[3], q[2], undefined, WHITE, [1, 0.1, 0]);
      else pane.quad(q[0], q[1], q[2], q[3], undefined, WHITE, [-1, 0.1, 0]);
      windowReveal(b, sx, [[w.z0, WIN_Y0], [w.z1, WIN_Y0], [w.z2, WIN_Y1], [w.z3, WIN_Y1]]);
    }
    // ---- the wheel arches' flares: a rounded lip of black or grey plastic round each
    for (const cz of [ARCH_Z, -ARCH_Z]) {
      const rings = [
        [ARCH_R - 0.002, JX - 0.14, -1, 0, col('#08090b')],
        [ARCH_R + 0.004, JX - 0.01, -1, 0.15, col('#121317')],
        [ARCH_R + 0.012, JX + 0.038, -0.5, 0.9, flare],
        [ARCH_R + 0.06, JX + 0.052, 0.3, 0.95, flare],
        [ARCH_R + 0.098, JX + 0.002, 1, 0.2, flare],
      ];
      const segs = 20;
      const base = b.count;
      for (let k = 0; k <= segs; k++) {
        const a = -0.12 + ((Math.PI + 0.24) * k) / segs;
        for (const [r, x, wr, wx, c] of rings) {
          const n = V(sx * wx, Math.sin(a) * wr, Math.cos(a) * wr).normalize();
          b.vert(sx * x, ARCH_Y + r * Math.sin(a), cz + r * Math.cos(a), n.x, n.y, n.z, W_UV[0], W_UV[1], c);
        }
      }
      const R = rings.length;
      for (let k = 0; k < segs; k++) {
        for (let j = 0; j < R - 1; j++) {
          const i0 = base + k * R + j;
          const i1 = i0 + 1;
          const i2 = i0 + R;
          const i3 = i2 + 1;
          if (sx > 0) b.idx.push(i0, i2, i1, i1, i2, i3);
          else b.idx.push(i0, i1, i2, i1, i3, i2);
        }
      }
    }
    // ---- the ribbed step between the wheels on its brackets, mud flaps
    plain(new RoundedBoxGeometry(0.2, 0.055, 1.72, 2, 0.022), col(L.stripes === 'bands' ? '#b4b6b8' : '#6f7276'), new THREE.Matrix4().makeTranslation(sx * 0.93, 0.36, 0));
    for (let k = 0; k < 9; k++) box(sx * 0.93, 0.391, -0.76 + k * 0.19, 0.17, 0.012, 0.05, col('#3d4045'));
    for (const z of [-0.84, 0.84]) box(sx * 0.87, 0.41, z, 0.1, 0.1, 0.08, DARK);
    box(sx * 0.82, 0.33, 0.8, 0.14, 0.3, 0.03, col('#17181b'));
    box(sx * 0.82, 0.3, -1.86, 0.2, 0.34, 0.03, col('#17181b'));
    // ---- door hinges and handles stand proud; a mirror on its arm
    for (const z of [0.9, -0.12]) for (const y of [1.08, 0.72]) pill(sx * (JX + 0.012), y, z, 0.026, 0.09, 0.13, hingeCol, 0.008);
    for (const z of [0.08, -0.94]) pill(sx * (JX + 0.016), 1.135, z, 0.034, 0.05, 0.15, col('#16181c'), 0.012);
    const arm = between(V(sx * 0.82, 1.24, 0.82), V(sx * 1.0, 1.32, 0.86));
    plain(new THREE.CylinderGeometry(0.014, 0.014, arm.len, 6), DARK, arm.m);
    pill(sx * 1.05, 1.36, 0.86, 0.11, 0.25, 0.06, col('#16181c'), 0.022);
    box(sx * 1.05, 1.36, 0.826, 0.088, 0.21, 0.008, col('#8ea6bb'));
    // ---- the rain gutter
    plain(new RoundedBoxGeometry(0.03, 0.03, 2.5, 1, 0.012), L.stripes === 'bands' ? col('#cfc9ba') : col('#121720'), new THREE.Matrix4().makeTranslation(sx * (upperX(GUTTER) + 0.012), GUTTER, -0.74));
    // ---- the wheel well's dark inside
    for (const z of [ARCH_Z, -ARCH_Z]) box(sx * 0.39, 0.74, z, 0.48, 0.52, 1.0, col('#0a0b0e'));
  }

  // ---- the tail door, its window hole
  const rearX = JX - CORNER;
  const rearTop = upperX(GUTTER) - CORNER;
  panel(
    b,
    [[-rearX, SILL], [rearX, SILL], [rearX, BELT], [rearTop, GUTTER], [-rearTop, GUTTER], [-rearX, BELT]],
    [[[-REAR_WIN.x, REAR_WIN.y0], [REAR_WIN.x, REAR_WIN.y0], [REAR_WIN.x, REAR_WIN.y1], [-REAR_WIN.x, REAR_WIN.y1]]],
    (x, y) => V(x, y, TAIL),
    [0, 0, -1],
    jeepMap,
    SIZE_JEEP
  );
  glass.quad([REAR_WIN.x, REAR_WIN.y0, TAIL + 0.01], [-REAR_WIN.x, REAR_WIN.y0, TAIL + 0.01], [-REAR_WIN.x, REAR_WIN.y1, TAIL + 0.01], [REAR_WIN.x, REAR_WIN.y1, TAIL + 0.01], undefined, WHITE, [0, 0, -1]);
  // the spare wheel in its hard cover, hung on the door: rounded at the rim
  const sparePos = new THREE.Matrix4().makeTranslation(0.3, 0.98, TAIL - 0.13);
  const sparePts = [[0.27, 0.115], [0.33, 0.1], [0.36, 0.06], [0.365, 0], [0.36, -0.06], [0.33, -0.1], [0.27, -0.115], [0, -0.125]].map(([r, a]) => new THREE.Vector2(r, a)).reverse();
  const spare = new THREE.LatheGeometry(sparePts, 28).rotateX(Math.PI / 2);
  const [scx, scy, sR] = JEEP_DISC.spare;
  // (round the rim: the cover's own painted edge, the disc's outermost pixels)
  addMapped(b, spare, (p, n) => {
    const dx = (0.3 - p.x) / 0.365;
    const dy = (0.98 - p.y) / 0.365;
    const k = n.z < -0.4 ? 1 : 0.96 / (Math.hypot(dx, dy) || 1);
    return [scx + dx * k * sR, scy + dy * k * sR];
  }, SIZE_JEEP, WHITE, sparePos);
  // bumpers, wrapped round the corners, rounded in plan and section
  const bumper = (zIn, zOut, y0, y1) => {
    const pts = [];
    const dir = Math.sign(zOut - zIn);
    for (const [xk, zk] of [[0, 1], [0.45, 0.97], [0.72, 0.84], [0.88, 0.6], [0.98, 0.25], [1, 0]]) {
      for (const [yk, ik] of [[0, 0.82], [0.14, 0.97], [0.5, 1], [0.86, 0.98], [1, 0.84]]) {
        const y = y0 + (y1 - y0) * yk;
        const z = zIn + (zOut - zIn) * zk * ik;
        for (const s of [1, -1]) pts.push([s * 0.925 * xk, y, z]);
      }
    }
    for (const s of [1, -1]) pts.push([s * 0.925, y0, zIn - dir * 0.1], [s * 0.925, y1, zIn - dir * 0.1]);
    return rounded(pts, 0.75);
  };
  const backBar = bumper(TAIL + 0.1, TAIL - 0.1, 0.46, 0.74);
  addMapped(b, backBar, (p, n) => (Math.abs(n.y) > 0.6 ? JEEP_MAP.rear(p.x, 0.7) : jeepMap(p, n)), SIZE_JEEP);
  plain(new THREE.CylinderGeometry(0.035, 0.035, 0.26, 10).rotateX(Math.PI / 2), col('#6f7276'), new THREE.Matrix4().makeTranslation(0.72, 0.34, TAIL - 0.04)); // (the tailpipe)
  // ---- the nose: a crowned bonnet, the face and its rounded wings, the bumper
  const hoodPts = [];
  for (const [z, top, hw] of [[COWL + 0.02, 1.222, 0.84], [1.3, 1.205, 0.84], [1.7, 1.175, 0.83], [NOSE - 0.1, 1.15, 0.81], [NOSE - 0.03, 1.12, 0.77]]) {
    for (const [xk, dy] of [[0, 0], [0.35, 0.002], [0.62, 0.009], [0.8, 0.024], [0.93, 0.05], [1, 0.1]]) {
      for (const s of [1, -1]) hoodPts.push([s * hw * xk, top - dy, z]);
    }
    for (const s of [1, -1]) hoodPts.push([s * hw, top - 0.2, z]);
  }
  painted(rounded(hoodPts, 0.5));
  const facePts = [];
  for (const y of [0.72, 0.9, 1.1]) {
    for (let t = 0; t <= 5; t++) {
      const ang = (t / 5) * (Math.PI / 2);
      const r = 0.16;
      for (const s of [1, -1]) facePts.push([s * (JX - r + Math.cos(ang) * r), y, noseEnd + Math.sin(ang) * r]);
    }
    for (const s of [1, -1]) facePts.push([s * JX, y, noseEnd - 0.1]);
  }
  painted(rounded(facePts, 0.7));
  const bar = bumper(NOSE - 0.14, NOSE + 0.13, 0.46, 0.8);
  addMapped(b, bar, (p, n) => (Math.abs(n.y) > 0.6 ? JEEP_MAP.front(p.x, 0.77) : jeepMap(p, n)), SIZE_JEEP);
  // the plate stands proud of the bumper
  // the grille: a bright surround, deep slats, no badge on it
  const bright = L.stripes === 'bands' ? CHROME : col('#2a2e34');
  const frameZ = NOSE + 0.018;
  pill(0, 1.078, frameZ, 0.9, 0.034, 0.05, bright);
  pill(0, 0.783, frameZ, 0.9, 0.034, 0.05, bright);
  for (const s of [1, -1]) pill(s * 0.435, 0.93, frameZ, 0.034, 0.3, 0.05, bright);
  for (let k = -3; k <= 3; k++) pill(k * 0.113, 0.93, NOSE + 0.008, 0.062, 0.27, 0.04, bright, 0.018);
  // the headlamps stand out, the painted lens on them, curved round into the wing
  for (const sx of [1, -1]) {
    const pts = [];
    for (const [xk, z] of [[0.47, NOSE + 0.022], [0.56, NOSE + 0.034], [0.68, NOSE + 0.03], [0.77, NOSE - 0.0], [0.81, NOSE - 0.05]]) {
      for (const [y, ik] of [[0.85, 0.7], [0.87, 1], [1.03, 1], [1.06, 0.7]]) pts.push([sx * xk, y, NOSE - 0.04 + (z - NOSE + 0.04) * ik]);
      pts.push([sx * xk, 0.85, NOSE - 0.1], [sx * xk, 1.06, NOSE - 0.1]);
    }
    painted(rounded(pts, 0.7));
    head.addGeometry(new THREE.CircleGeometry(0.052, 14), new THREE.Matrix4().makeTranslation(sx * 0.6, 0.95, NOSE + 0.038), WHITE);
    // a tail lamp's bright red, a lens that stands off the corner
    const x0 = Math.min(sx * 0.875, sx * 0.725);
    const x1 = Math.max(sx * 0.875, sx * 0.725);
    tail.addGeometry(new RoundedBoxGeometry(x1 - x0, 0.2, 0.04, 2, 0.012), new THREE.Matrix4().makeTranslation((x0 + x1) / 2, 1.1, TAIL - 0.012), WHITE);
  }
  // ---- the glasshouse: pillars, the screen, the roof
  for (const sx of [1, -1]) {
    painted(rounded([
      [sx * JX, BELT, COWL], [sx * (JX - 0.08), BELT, COWL + 0.01], [sx * JX, BELT, COWL - 0.1], [sx * (JX - 0.08), BELT, COWL - 0.1],
      [sx * upperX(GUTTER), GUTTER, HEADER], [sx * (upperX(GUTTER) - 0.07), GUTTER, HEADER + 0.01], [sx * upperX(GUTTER), GUTTER, HEADER - 0.1], [sx * (upperX(GUTTER) - 0.07), GUTTER, HEADER - 0.1],
    ], 0.5));
  }
  const scw = [[-JX + 0.05, BELT, COWL - 0.015], [JX - 0.05, BELT, COWL - 0.015], [upperX(GUTTER) - 0.05, GUTTER, HEADER - 0.015], [-upperX(GUTTER) + 0.05, GUTTER, HEADER - 0.015]];
  glass.quad(scw[0], scw[1], scw[2], scw[3], undefined, WHITE, [0, 0.55, 0.83]);
  // the rubber round the screen, a sun strip across its top, wipers
  const tilt = (x, f, out = 0.003) => [x, BELT + (GUTTER - BELT) * f + out, COWL - 0.03 + (HEADER - COWL) * f + out];
  const seal = col('#0d0f12');
  b.quad(tilt(-0.8, 0), tilt(0.8, 0), tilt(0.8, 0.045), tilt(-0.8, 0.045), W_UV, seal, [0, 0.55, 0.83]);
  b.quad(tilt(-0.78, 0.97), tilt(0.78, 0.97), tilt(0.78, 1), tilt(-0.78, 1), W_UV, seal, [0, 0.55, 0.83]);
  b.quad(tilt(-0.75, 0.86), tilt(0.75, 0.86), tilt(0.75, 0.97), tilt(-0.75, 0.97), W_UV, col(L.stripes === 'bands' ? '#d9dcdf' : '#10151d'), [0, 0.55, 0.83]);
  for (const x of [-0.4, 0.3]) {
    const w = between(V(x, BELT + 0.02, COWL + 0.015), V(x + 0.34, BELT + 0.15, COWL - 0.075));
    plain(new THREE.BoxGeometry(0.018, w.len, 0.012), col('#101114'), w.m);
  }
  pill(0, BELT - 0.005, COWL + 0.03, 1.7, 0.03, 0.08, col('#141518')); // (the scuttle)
  const roofPts = [];
  for (const [z, drop, inset] of [[HEADER, 0.05, 0.03], [HEADER - 0.1, 0, 0], [-0.4, -0.008, 0], [TAIL + 0.2, 0, 0], [TAIL + 0.05, 0.05, 0.03]]) {
    for (const [xk, y] of [[0, 1.962], [0.45, 1.957], [0.72, 1.944], [0.86, 1.922], [0.95, 1.89], [1, GUTTER]]) {
      for (const s of [1, -1]) roofPts.push([s * (upperX(GUTTER) - inset) * xk, y - (y > GUTTER ? drop : 0), z]);
    }
  }
  const roof = rounded(roofPts, 0.6);
  painted(roof);
  // ---- inside, seen through the glass: dark trim, seats, dash, a wheel; a floor under it all
  const CABIN = col('#1a1b20');
  const SEAT = col('#4e4438');
  const wall = (p0, p1, p2, p3, n) => b.quad(p0, p1, p2, p3, W_UV, CABIN, n);
  const ix = 0.7;
  wall([-ix, 0.9, TAIL + 0.02], [ix, 0.9, TAIL + 0.02], [ix, GUTTER, TAIL + 0.02], [-ix, GUTTER, TAIL + 0.02], [0, 0, 1]);
  wall([ix, 0.9, COWL], [-ix, 0.9, COWL], [-ix, BELT, COWL], [ix, BELT, COWL], [0, 0, -1]);
  wall([-ix, GUTTER, TAIL], [ix, GUTTER, TAIL], [ix, GUTTER, HEADER], [-ix, GUTTER, HEADER], [0, -1, 0]);
  wall([-ix, 0.92, COWL], [ix, 0.92, COWL], [ix, 0.92, TAIL], [-ix, 0.92, TAIL], [0, 1, 0]);
  // (the sides: up to the screen's foot, then back along its slope to the roof; square to the top,
  // they'd stand out in front of the screen either side, above the bonnet)
  wall([ix, 0.9, TAIL], [ix, 0.9, COWL], [ix, BELT, COWL], [ix, BELT, TAIL], [-1, 0, 0]);
  wall([ix, BELT, TAIL], [ix, BELT, COWL - 0.02], [ix, GUTTER, HEADER - 0.02], [ix, GUTTER, TAIL], [-1, 0, 0]);
  wall([-ix, 0.9, COWL], [-ix, 0.9, TAIL], [-ix, BELT, TAIL], [-ix, BELT, COWL], [1, 0, 0]);
  wall([-ix, BELT, COWL - 0.02], [-ix, BELT, TAIL], [-ix, GUTTER, TAIL], [-ix, GUTTER, HEADER - 0.02], [1, 0, 0]);
  for (const sx of [1, -1]) {
    pill(sx * 0.38, 1.06, 0.02, 0.5, 0.26, 0.5, SEAT, 0.05);
    pill(sx * 0.38, 1.42, -0.2, 0.48, 0.64, 0.12, SEAT, 0.05);
    pill(sx * 0.38, 1.76, -0.2, 0.24, 0.14, 0.1, SEAT, 0.04);
  }
  pill(0, 1.06, -0.92, 1.4, 0.26, 0.46, SEAT, 0.05);
  pill(0, 1.42, -1.12, 1.4, 0.6, 0.1, SEAT, 0.04);
  pill(0, 1.2, 0.78, 1.5, 0.18, 0.28, col('#232429'), 0.05);
  plain(new THREE.TorusGeometry(0.16, 0.014, 6, 16).rotateX(0.35), DARK, new THREE.Matrix4().makeTranslation(-0.38, 1.3, 0.56));
  box(0, 0.48, 0, 1.68, 0.05, 3.9, col('#0c0d10')); // (the floor pan)
  // ---- the light bar: brackets, an aluminium middle with the speaker, clear strobes
  for (const sx of [1, -1]) box(sx * 0.42, 1.975, -0.2, 0.09, 0.05, 0.4, DARK);
  pill(0, 2.008, -0.2, 1.34, 0.032, 0.27, DARK);
  const mid = new RoundedBoxGeometry(0.46, 0.15, 0.26, 2, 0.02).translate(0, 2.098, -0.2);
  const [fx, fy, fw, fh] = BAR_FACE;
  addMapped(b, mid, (p, n) => (Math.abs(n.z) > 0.5 ? [fx + ((p.x + 0.23) / 0.46) * fw, fy + ((2.173 - p.y) / 0.15) * fh] : [fx + 8, fy + 6]), SIZE_JEEP);
  for (const sx of [1, -1]) pill(sx * 0.27, 2.098, -0.2, 0.08, 0.146, 0.25, col('#e4e8ec'), 0.014);
  const lens = (s) => {
    const pts = [];
    for (const [x, y0, y1, d] of [[0.31, 2.024, 2.172, 0.13], [0.5, 2.024, 2.172, 0.13], [0.62, 2.024, 2.163, 0.12], [0.67, 2.036, 2.15, 0.085], [0.69, 2.05, 2.135, 0.055]]) {
      for (const [y, dk] of [[y0, 0.86], [y0 + 0.018, 1], [y1 - 0.02, 1], [y1, 0.84]]) for (const z of [-1, 1]) pts.push([s * x, y, -0.2 + z * d * dk]);
    }
    const g = rounded(pts, 0.8);
    // the lens's own pattern: along the bar, up it
    const P = g.attributes.position;
    const uv = new Float32Array(P.count * 2);
    for (let i = 0; i < P.count; i++) {
      uv[i * 2] = (Math.abs(P.getX(i)) - 0.31) / 0.38;
      uv[i * 2 + 1] = (P.getY(i) - 2.024) / 0.148;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  };
  const red = lens(1);
  const blue = lens(-1);
  // ---- the aerial, whipping up off the roof
  const aerial = between(V(-0.68, 1.9, 0.3), V(-0.72, 2.75, 0.02));
  plain(new THREE.CylinderGeometry(0.006, 0.01, aerial.len, 5), col('#15161a'), aerial.m);
  crownNormals(b, 1.0, 0.26, 0.42, 0.06);
  // ---- the ink shell's shapes: only the big silhouettes
  const lowerShell = hull([
    [rearX, SILL, TAIL], [-rearX, SILL, TAIL], [rearX, BELT, TAIL], [-rearX, BELT, TAIL],
    [JX + 0.01, SILL, tailEnd], [-JX - 0.01, SILL, tailEnd], [JX + 0.01, BELT, tailEnd], [-JX - 0.01, BELT, tailEnd],
    [JX + 0.01, SILL, noseEnd], [-JX - 0.01, SILL, noseEnd], [0.8, SILL, NOSE], [-0.8, SILL, NOSE], [0.78, 1.11, NOSE], [-0.78, 1.11, NOSE], [JX, 1.12, COWL], [-JX, 1.12, COWL], [JX, BELT, COWL], [-JX, BELT, COWL],
  ]);
  const house = hull([
    [rearX, BELT, TAIL], [-rearX, BELT, TAIL], [rearTop, GUTTER, TAIL], [-rearTop, GUTTER, TAIL],
    [JX, BELT, tailEnd], [-JX, BELT, tailEnd], [upperX(GUTTER), GUTTER, tailEnd], [-upperX(GUTTER), GUTTER, tailEnd],
    [JX, BELT, COWL], [-JX, BELT, COWL], [upperX(GUTTER), GUTTER, HEADER], [-upperX(GUTTER), GUTTER, HEADER],
  ]);
  ink.push(bare(lowerShell), bare(house), bare(hull(roofPts)), bare(bar), bare(backBar), bare(new THREE.CylinderGeometry(0.365, 0.365, 0.24, 20).rotateX(Math.PI / 2), sparePos));
  // the wheel: a rounded tyre and a dished steel rim
  const wb = new GeoBuilder();
  steelWheel(wb, JEEP_WHEEL_R, 0.235, JEEP_DISC.wheel, SIZE_JEEP);
  const G = {
    body: b.toGeometry(),
    glass: glass.toGeometry(),
    panes: panes.map((p) => p.toGeometry()),
    head: head.toGeometry(),
    tail: tail.toGeometry(),
    ink: outlineGeometry(mergeGeometries(ink)),
    red,
    blue,
    wheel: { geo: wb.toGeometry(), ink: outlineGeometry(new THREE.CylinderGeometry(JEEP_WHEEL_R, JEEP_WHEEL_R, 0.235, 20).rotateZ(Math.PI / 2)) },
  };
  jeepCache.set(L.id, G);
  return G;
}

let crewGeo = null;
/** The driver and the officer beside him, each a mesh of its own (the passenger climbs out of the window to shoot). */
export function crewGeometry(u = 'in', feetY = 0.42, feetZ = 0) {
  crewGeo ||= {};
  const key = `${u}:${feetY}:${feetZ}`;
  if (crewGeo[key]) return crewGeo[key];
  const U = UNIFORMS[u];
  const seat = { ...U.officer, z: 0.03, seatY: 0.81, cap: true, capColor: U.cap };
  // (at the wheel: right-hand drive. feetY / feetZ: where the feet rest, a saloon's floor
  // being higher under the crew than a jeep's, its legs stretched further forward)
  const driver = seatedPeople(0);
  driver.addPerson({ ...seat, x: -0.38, lean: 0.12, arms: 'bar', hands: [[-0.24, 1.32, 0.5], [-0.52, 1.32, 0.5]], feet: [[-0.28, feetY, 0.56 + feetZ], [-0.48, feetY, 0.56 + feetZ]] });
  const passenger = seatedPeople(0);
  passenger.addPerson({ ...seat, x: 0.38, lean: 0.08, feet: [[0.48, feetY, 0.5 + feetZ], [0.28, feetY, 0.5 + feetZ]] });
  crewGeo[key] = { driver: driver.geometry(), passenger: passenger.geometry() };
  return crewGeo[key];
}

/** The officer leaning out of a window, from the waist up: built facing +z, his hip over the origin. */
const GUNNER_POSE = {
  ...OFFICER,
  x: 0,
  z: 0,
  seatY: 0,
  lean: 0.06,
  cap: true,
  capColor: NAVY_CAP,
  arms: 'bar',
  hands: [[-0.07, 0.54, 0.6], [-0.12, 0.49, 0.27]],
  part: 'upper',
};
/**
 * …and his legs, which stay in the jeep: sat on the window's sill, his thighs
 * go in over the door and his shins hang down inside by the seat. Built facing
 * +z (turned to face into the jeep: GUNNER_AT.legs); they don't turn with him
 * as he aims.
 */
const GUNNER_LEGS = {
  ...OFFICER,
  x: 0,
  z: 0,
  seatY: 0,
  lean: 0,
  part: 'legs',
  knees: [[0.1, -0.06, 0.4], [-0.1, -0.06, 0.4]],
  feet: [[0.13, -0.5, 0.47], [-0.13, -0.5, 0.43]],
};

/** …climbing out of the window, his hands held in to his chest (they'd go through the door, out in front). */
const CLIMB_HANDS = [[0.1, 0.42, 0.21], [-0.1, 0.4, 0.21]];

let gunnerGeo = null;
/**
 * An officer with a rifle at the shoulder, for leaning out of a window, built
 * in two: his upper body, that turns and leans out, and his legs, that stay in
 * (out of sight behind the door). The rifle's butt is in his right shoulder,
 * his right hand on its grip and his left out on the handguard. And the same
 * officer about to throw a grenade (a roadblock's, weapons/Combat.js): his
 * right arm left off, a rig of its own (the arm that throws), his left held
 * out toward where it's going.
 */
function gunnerGeometry(u = 'in') {
  gunnerGeo ||= {};
  if (gunnerGeo[u]) return gunnerGeo[u];
  const U = UNIFORMS[u];
  const pose = { ...GUNNER_POSE, ...U.officer, capColor: U.cap };
  const crew = seatedPeople(2);
  crew.addPerson(pose);
  const thrower = seatedPeople(2);
  thrower.addPerson({ ...pose, noArm: -1, hands: [[0.12, 0.6, 0.48], [0, 0, 0]] });
  const arm = seatedPeople(2);
  arm.addArm({ shirt: U.officer.shirt, skinTone: U.officer.skinTone, length: THROW_ARM, sx: -1 });
  const legs = seatedPeople(2);
  legs.addPerson({ ...GUNNER_LEGS, ...U.officer });
  const climb = seatedPeople(2);
  climb.addPerson({ ...pose, hands: CLIMB_HANDS });
  gunnerGeo[u] = {
    body: crew.geometry(),
    ink: crew.ink(),
    climb: climb.geometry(),
    climbInk: climb.ink(),
    thrower: thrower.geometry(),
    throwerInk: thrower.ink(),
    arm: arm.geometry(),
    armInk: arm.ink(),
    legs: legs.geometry(),
    legsInk: legs.ink(),
  };
  return gunnerGeo[u];
}

/**
 * A grenade thrown (a roadblock's, weapons/Combat.js): the way his throwing arm
 * points (from his right shoulder, in his frame: +z where he faces, +x his left),
 * s into the throw, and how far his shoulders turn with it.
 */
const THROW_ARM = 0.5; // m: his shoulder to his fist
const THROW_KEYS = [
  [0, V(-0.2, -0.5, 0.84), 0], // the grenade in his hand, ready
  [0.34, V(-0.32, 0.6, -0.73), -0.4], // wound up, back over his shoulder
  [0.5, V(-0.06, 0.62, 0.78), 0.1], // let go: forward and up
  [0.62, V(0.18, -0.25, 0.95), 0.25], // and on through
  [1, V(-0.2, -0.5, 0.84), 0],
].map(([t, d, twist]) => ({ t, q: new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), d.normalize()), twist }));
const THROW_RELEASE = 0.5; // s into a throw that the grenade leaves his hand
/** His right shoulder in his own frame (as seatedPeople puts it: the torso leant over the hip). */
const THROW_SHOULDER = V(-0.172, 0.4, -0.005)
  .applyAxisAngle(V(1, 0, 0), GUNNER_POSE.lean)
  .add(V(GUNNER_POSE.x, GUNNER_POSE.seatY + 0.06, GUNNER_POSE.z));

/**
 * Each window he leans out of (0: the front passenger's, on the left; 1: the
 * rear one on the right): his hip on its seat (in) and sat on its sill (out);
 * how far he leans out over the sill (rad, about the jeep's length); the way
 * he faces to sit there (his legs, in over the door); how far round he can
 * turn to aim (from ahead, round through outward, to behind).
 */
const GUNNER_AT = [
  { in: new THREE.Vector3(0.38, 0.87, 0.18), out: new THREE.Vector3(0.8, 1.31, 0.24), lean: -0.58, legs: -Math.PI / 2, yaw: [0.25, 2.8] },
  { in: new THREE.Vector3(-0.36, 0.86, -0.66), out: new THREE.Vector3(-0.8, 1.31, -0.6), lean: 0.58, legs: Math.PI / 2, yaw: [-2.8, -0.25] },
];
const RIFLE_AT = new THREE.Vector3(-0.11, 0.57, 0.36);
/** How far out he is (0..1) when his rifle comes up, and when he turns from the window to aim. */
const GUNNER_STAGE = { rifle: 0.9, turn: 0.86 };
/**
 * His way out of the window, as he goes (k 0..1): [k, how far over to the sill
 * (0 his seat .. 1 sat on it), how far up, how far he's leaning out], eased
 * from each to the next. His head and shoulders go out through the window as
 * he rises, so neither goes through the roof, nor his body through the door.
 */
const GUNNER_PATH = [
  [0, 0, 0, 0],
  [0.37, 0.04, 0.035, 0.035],
  [0.536, 0.49, 0.283, 0.525],
  [0.76, 0.572, 1.1, 1.36],
  [1, 1, 1, 1],
];
const _path = [0, 0, 0];
function gunnerPath(k) {
  const P = GUNNER_PATH;
  let i = 0;
  while (i < P.length - 2 && k > P[i + 1][0]) i++;
  const a = P[i];
  const b = P[i + 1];
  let f = THREE.MathUtils.clamp((k - a[0]) / (b[0] - a[0]), 0, 1);
  f = f * f * (3 - 2 * f);
  for (let j = 0; j < 3; j++) _path[j] = a[j + 1] + (b[j + 1] - a[j + 1]) * f;
  return _path;
}
// the window: s to wind it down before he leans out, s to wind it back up, s it stays down once he's
// back in (he may well be out again in a moment), m it goes down (into the door, under its sill)
const WINDOW_DOWN = 0.32;
const WINDOW_UP = 0.7;
const WINDOW_HOLD = 2.5;
const WINDOW_DROP = WIN_Y1 - WIN_Y0 + 0.04;

/**
 * The officer who leans out of a window to shoot (weapons/Combat.js drives
 * him): want 0..1 (stay in, or lean out), side (which window), aimAt(point,
 * unit) turns him to face it. The window winds down first, then he rises off
 * the seat onto its sill and leans out, his legs staying in; back in, it winds
 * up again a little later. The seated passenger is hidden while he's out of
 * the front window. At a roadblock he throws grenades too (throwNow): the
 * rifle goes down while he does. panes: the two windows' glass (GUNNER_PANES).
 */
export function buildGunner(shell, passenger, M, lite, panes = [], uniform = 'in') {
  const G = gunnerGeometry(uniform);
  const group = new THREE.Group();
  group.name = 'gunner';
  const inks = [];
  const part = (into, geo, inkGeo) => {
    const m = new THREE.Mesh(geo, M.people);
    m.castShadow = !lite;
    into.add(m);
    if (!lite) {
      const ink = new THREE.Mesh(inkGeo, M.inkThin);
      into.add(ink);
      inks.push(ink);
    }
    return m;
  };
  // his legs, for each window: in over the door, facing into the jeep
  const legs = GUNNER_AT.map((at) => {
    const g = new THREE.Group();
    g.rotation.y = at.legs;
    part(g, G.legs, G.legsInk);
    group.add(g);
    return g;
  });
  // from the waist up: leaning out over the sill, and turning to aim
  const lean = new THREE.Group();
  group.add(lean);
  const aim = new THREE.Group();
  lean.add(aim);
  // climbing out, his hands in to his chest
  const climbing = new THREE.Group();
  aim.add(climbing);
  part(climbing, G.climb, G.climbInk);
  // with his rifle up
  const armed = new THREE.Group();
  aim.add(armed);
  part(armed, G.body, G.ink);
  const rifle = weaponMesh('rifle', { lite });
  rifle.position.copy(RIFLE_AT);
  armed.add(rifle);
  const tip = new THREE.Object3D();
  tip.position.copy(MUZZLE.rifle);
  rifle.add(tip);
  // throwing: one-armed, and the arm that throws, at his shoulder (+z the way it points)
  const throwing = new THREE.Group();
  throwing.visible = false;
  aim.add(throwing);
  part(throwing, G.thrower, G.throwerInk);
  const swing = new THREE.Group();
  swing.position.copy(THROW_SHOULDER);
  swing.quaternion.copy(THROW_KEYS[0].q);
  throwing.add(swing);
  part(swing, G.arm, G.armInk);
  const fist = new THREE.Object3D();
  fist.position.set(0, 0.01, THROW_ARM + 0.03);
  swing.add(fist);
  const grenade = weaponMesh('grenade', { scale: 1.3, lite });
  fist.add(grenade);
  group.visible = false;
  shell.add(group);
  const _p = new THREE.Vector3();
  const smooth = (t) => t * t * (3 - 2 * t);
  const setPane = (i) => {
    const pane = panes[i];
    if (!pane) return;
    pane.position.y = -WINDOW_DROP * smooth(rig.win[i]);
    pane.visible = rig.win[i] < 0.999; // (all the way down: in the door, under its sill)
  };
  const rig = {
    group,
    inks,
    poses: GUNNER_AT,
    path: GUNNER_PATH,
    stage: GUNNER_STAGE,
    out: 0,
    want: 0,
    side: 0,
    shown: 0,
    yaw: 0.9,
    aimYaw: 0.9,
    cool: 0,
    kick: 0,
    firing: false,
    throwT: -1, // s into a throw (-1: not throwing)
    released: false, // the grenade has just left his hand (Combat lobs it, and clears this)
    win: [0, 0], // each window: 0 up .. 1 wound right down
    openT: [0, 0], // s each stays down for yet, nobody wanting it
    /** In his seat, both windows up (a unit back from the pool). */
    reset() {
      Object.assign(rig, { out: 0, want: 0, firing: false, throwT: -1, released: false });
      for (let i = 0; i < 2; i++) {
        rig.win[i] = rig.openT[i] = 0;
        setPane(i);
      }
      group.visible = false;
      passenger.visible = true;
    },
    /** Throw a grenade (he's out of the window, facing where it's to go): false if he's busy throwing one. */
    throwNow() {
      if (rig.throwT >= 0) return false;
      rig.throwT = 0;
      rig.released = false;
      grenade.visible = true;
      return true;
    },
    /** Where the grenade in his hand is in the world, now. */
    hand(out) {
      fist.updateWorldMatrix(true, false);
      return fist.getWorldPosition(out || _p);
    },
    /** Face `point` (world), from `unit`'s frame. */
    aimAt(point, unit) {
      const at = GUNNER_AT[rig.shown];
      const h = unit.renderHeading ?? unit.heading;
      const c = Math.cos(h);
      const s = Math.sin(h);
      const p = unit.renderPos || unit.pos;
      const dx = point.x - (p.x + at.out.x * c + at.out.z * s);
      const dz = point.z - (p.z - at.out.x * s + at.out.z * c);
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      rig.aimYaw = THREE.MathUtils.clamp(Math.atan2(lx, lz), at.yaw[0], at.yaw[1]);
    },
    update(dt) {
      // a throw: his arm back over his shoulder and through, the grenade gone as it comes forward
      let twist = 0;
      if (rig.throwT >= 0) {
        const t0 = rig.throwT;
        rig.throwT += dt;
        if (t0 < THROW_RELEASE && rig.throwT >= THROW_RELEASE) {
          rig.released = true;
          grenade.visible = false;
        }
        if (rig.throwT >= THROW_KEYS[THROW_KEYS.length - 1].t) rig.throwT = -1;
        else {
          let i = 0;
          while (rig.throwT > THROW_KEYS[i + 1].t) i++;
          const a = THROW_KEYS[i];
          const b = THROW_KEYS[i + 1];
          let f = (rig.throwT - a.t) / (b.t - a.t);
          f = f * f * (3 - 2 * f);
          swing.quaternion.slerpQuaternions(a.q, b.q, f);
          twist = a.twist + (b.twist - a.twist) * f;
        }
      }
      // (his rifle comes up once he's out: on the way, in to his chest, it would go through the door)
      armed.visible = rig.throwT < 0 && rig.out > GUNNER_STAGE.rifle;
      climbing.visible = rig.throwT < 0 && !armed.visible;
      throwing.visible = rig.throwT >= 0;
      // (going round to the other window: in first, then out of that one)
      if (rig.side !== rig.shown && rig.out < 0.05) rig.shown = rig.side;
      // the window he's going out of winds down first (the other one while he comes back in for it);
      // it stays down a while once he's in again, then winds back up
      for (let i = 0; i < 2; i++) {
        if ((rig.want > 0 && rig.side === i) || (rig.shown === i && rig.out > 0)) rig.openT[i] = WINDOW_HOLD;
        else rig.openT[i] = Math.max(0, rig.openT[i] - dt);
        const was = rig.win[i];
        rig.win[i] = rig.openT[i] > 0 ? Math.min(1, was + dt / WINDOW_DOWN) : Math.max(0, was - dt / WINDOW_UP);
        if (rig.win[i] !== was) setPane(i);
      }
      const want = rig.side === rig.shown && rig.win[rig.shown] >= 0.92 ? rig.want : 0;
      rig.out += (want - rig.out) * Math.min(1, dt * (want > rig.out ? 4.5 : 6));
      if (rig.out < 0.01 && !want) rig.out = 0;
      const k = rig.out * rig.out * (3 - 2 * rig.out);
      const at = GUNNER_AT[rig.shown];
      group.visible = rig.out > 0.02;
      passenger.visible = !(rig.shown === 0 && group.visible);
      if (!group.visible) return;
      // up off the seat and over onto the sill, leaning out as he goes (GUNNER_PATH)
      const [over, up, out] = gunnerPath(rig.out);
      group.position.set(
        THREE.MathUtils.lerp(at.in.x, at.out.x, over),
        THREE.MathUtils.lerp(at.in.y, at.out.y, up),
        THREE.MathUtils.lerp(at.in.z, at.out.z, k)
      );
      legs[0].visible = rig.shown === 0;
      legs[1].visible = rig.shown === 1;
      lean.rotation.z = at.lean * out;
      rig.yaw += (rig.aimYaw - rig.yaw) * Math.min(1, dt * 8);
      // (facing the window as he climbs out, his arms out through it; turning to aim once he's up on the sill)
      const turn = smooth(THREE.MathUtils.clamp((rig.out - GUNNER_STAGE.turn) / (1 - GUNNER_STAGE.turn), 0, 1));
      aim.rotation.y = THREE.MathUtils.lerp(rig.shown ? -Math.PI / 2 : Math.PI / 2, rig.yaw, turn) + twist * k;
      // the rifle bucks with each round, and comes back
      rig.kick = Math.max(0, rig.kick - dt * 14);
      rifle.position.z = RIFLE_AT.z - 0.035 * rig.kick;
      rifle.rotation.x = -0.06 * rig.kick;
    },
    /** Where the rifle's muzzle is in the world (as of the last frame drawn). */
    muzzle(out) {
      tip.updateWorldMatrix(true, false);
      return tip.getWorldPosition(out || _p);
    },
  };
  return rig;
}

const textures = new Map();
function liveryTexture(L, lite) {
  if (!textures.has(L.id)) textures.set(L.id, jeepTexture(L, lite, plateCity));
  return textures.get(L.id);
}

let plateCity = 'gurugram';
/**
 * Number plates for the city the race is in (Delhi's DL, Gurugram's HR): the
 * jeeps' and bike's paint, painted already or not yet. Call before the units
 * are drawn (Game.loadTrack: the textures go up again behind the loading screen).
 */
export function setPolicePlates(city) {
  const c = PLATES[city] ? city : 'gurugram';
  if (c === plateCity) return;
  plateCity = c;
  for (const [id, tex] of textures) repaintJeepPlates(tex, LIVERIES.find((L) => L.id === id), c);
  if (bikePaintMap) repaintBikePlate(bikePaintMap, c);
}

/** A soft additive glow at each of these points (a lamp's halo). */
export function lampGlows(group, glowTexture, color, opacity, size, points) {
  if (!glowTexture) return [];
  const mat = new THREE.SpriteMaterial({ map: glowTexture, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity });
  return points.map((p) => {
    const s = new THREE.Sprite(mat);
    s.scale.set(size, size, 1);
    s.position.copy(p);
    group.add(s);
    return s;
  });
}

/**
 * A police jeep. opts: glowTexture, shadowMaterial, poolMaterial (the
 * world's lamp-pool material: red and blue flashes on the road at night),
 * seed (it also picks the livery), lite (fewer shadow casters and outlines).
 */
export function buildPoliceJeep(opts = {}) {
  const M = materials();
  const L = LIVERIES[(opts.seed ?? 0) % LIVERIES.length];
  const G = jeepGeometry(L);
  const paint = withCityAO(paintMaterial(liveryTexture(L, opts.lite)));
  const root = new THREE.Group();
  root.name = 'police-jeep';
  const body = new THREE.Group(); // sways on its springs; the wheels stay on the road
  body.position.y = 0.45;
  root.add(body);
  const shell = new THREE.Group();
  shell.position.y = -0.45;
  body.add(shell);
  const inks = [];
  const casters = [];
  const bodyMesh = new THREE.Mesh(G.body, paint);
  bodyMesh.castShadow = bodyMesh.receiveShadow = true;
  casters.push(bodyMesh);
  shell.add(bodyMesh);
  const ink = new THREE.Mesh(G.ink, M.ink);
  inks.push(ink);
  shell.add(ink);
  // the crew: driver and a second officer, seen through the glass (who can lean out of the window to shoot)
  const crew = crewGeometry();
  shell.add(new THREE.Mesh(crew.driver, M.people));
  const passenger = new THREE.Mesh(crew.passenger, M.people);
  shell.add(passenger);
  // the glass: the windows the officer winds down are panes of their own
  const glass = new THREE.Mesh(G.glass, M.glass);
  glass.renderOrder = 2;
  shell.add(glass);
  const panes = G.panes.map((geo) => {
    const m = new THREE.Mesh(geo, M.glass);
    m.renderOrder = 2;
    shell.add(m);
    return m;
  });
  const gunner = buildGunner(shell, passenger, M, opts.lite, panes);
  inks.push(...gunner.inks);
  shell.add(new THREE.Mesh(G.head, M.head));
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.08, 0.05).multiplyScalar(1.6) });
  shell.add(new THREE.Mesh(G.tail, tailMat));
  const halo = opts.lite ? null : opts.glowTexture; // (a draw call each: a phone's bloom does without)
  const headGlows = lampGlows(shell, halo, 0xfff1d0, 0.55, 0.5, [V(0.6, 0.95, NOSE + 0.16), V(-0.6, 0.95, NOSE + 0.16)]);
  const tailGlows = lampGlows(shell, halo, 0xff2a1a, 0.3, 0.42, [V(0.8, 1.1, TAIL - 0.1), V(-0.8, 1.1, TAIL - 0.1)]);
  const bar = lightBar(shell, G.red, G.blue, opts.glowTexture, 1.5, null, barLens());
  // wheels: the front pair steers
  const wheels = [];
  const steer = [];
  const rearWheels = [];
  for (const z of [ARCH_Z, -ARCH_Z]) {
    for (const sx of [1, -1]) {
      const hub = new THREE.Group();
      hub.position.set(sx * 0.755, JEEP_WHEEL_R, z);
      const w = new THREE.Group();
      const m = new THREE.Mesh(G.wheel.geo, paint);
      if (!opts.lite) {
        m.castShadow = true;
        casters.push(m);
        const wi = new THREE.Mesh(G.wheel.ink, M.inkThin);
        inks.push(wi);
        w.add(wi);
      }
      w.add(m);
      hub.add(w);
      root.add(hub);
      wheels.push(w);
      if (z > 0) steer.push(hub);
      else rearWheels.push(hub);
    }
  }
  return {
    kind: 'jeep',
    root,
    body,
    shell,
    gunner,
    wheels,
    steer,
    rearWheels,
    wheelR: JEEP_WHEEL_R,
    bar,
    tailMat,
    tailGlows,
    headGlows,
    lens: paint.userData.lens,
    flash: paint.userData.flash,
    map: paint.map,
    pool: roadPool(root, opts.poolMaterial, 12),
    blob: blobShadow(root, opts.shadowMaterial, 2.4, 4.9),
    exhaustPos: V(0.72, 0.36, TAIL - 0.16),
    detail: { inks, casters, halos: [...headGlows, ...tailGlows], level: 0 },
  };
}

let lensMap = null;
export const barLens = () => (lensMap ||= lensTexture());
// ---------------------------------------------------------------------------
// The motorbike
// ---------------------------------------------------------------------------
const BIKE_AXLE = 0.69;
const BIKE_WHEEL_R = 0.33;
let bikeGeo = null;
function bikeGeometry(u = 'in') {
  bikeGeo ||= {};
  if (bikeGeo[u]) return bikeGeo[u];
  const U = UNIFORMS[u];
  const b = new GeoBuilder();
  const lamps = new GeoBuilder();
  const head = new GeoBuilder();
  const tail = new GeoBuilder();
  const ink = [];
  // (Bangkok's traffic police: a white bike, half faired, a clear screen, hard white panniers and a
  // black box behind, from a photograph of one)
  const thai = u === 'thaitraffic';
  const YELLOW = col(thai ? '#f1f3f4' : '#f4b616');
  const BLACK = col('#16171b');
  const ENGINE = col('#3c3e44');
  const plain = (g, c, m = ID) => addMapped(b, g, () => null, SIZE_BIKE, c, m);
  const tube = (r, p, q, c, outline = false, sides = 7) => {
    const t = between(p, q);
    const g = new THREE.CylinderGeometry(r, r, t.len, sides);
    plain(g, c, t.m);
    if (outline) ink.push(bare(g, t.m));
  };
  const path = (r, pts, c, outline = false) => {
    for (let k = 0; k + 1 < pts.length; k++) tube(r, pts[k], pts[k + 1], c, outline);
  };
  const block = (x, y, z, sx, sy, sz, c, outline = true, rx = 0) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    const m = new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), rx), V(1, 1, 1));
    plain(g, c, m);
    if (outline) ink.push(bare(g, m));
  };
  // ---- the tank: a long teardrop, POLICE down each side
  const prof = [];
  for (let k = 0; k <= 12; k++) {
    const t = k / 12;
    prof.push(new THREE.Vector2(0.002 + Math.sin(Math.PI * t ** 0.72) * 0.17, t * 0.62 - 0.31));
  }
  const tankG = new THREE.LatheGeometry(prof, 16).rotateX(-Math.PI / 2 + 0.06);
  const tankM = new THREE.Matrix4().compose(V(0, 0.775, 0.25), new THREE.Quaternion(), V(1, 0.82, 1));
  const tankMap = (p, n) => {
    if (Math.abs(n.y) > 0.92) return [p.x > 0 ? 40 : 440, 4];
    return p.x > 0 ? BIKE_MAP.tankP(p.z, p.y) : BIKE_MAP.tankN(p.z, p.y);
  };
  addMapped(b, tankG, tankMap, SIZE_BIKE, WHITE, tankM);
  ink.push(bare(tankG, tankM));
  // ---- frame, engine, the finned cylinder, the chrome covers
  path(0.022, [V(0, 0.94, 0.5), V(0, 0.68, 0.48), V(0, 0.28, 0.2), V(0, 0.26, -0.18), V(0, 0.62, -0.32), V(0, 0.62, -0.7)], DARK);
  path(0.018, [V(0.1, 0.26, -0.18), V(0.1, BIKE_WHEEL_R, -BIKE_AXLE)], DARK);
  path(0.018, [V(-0.1, 0.26, -0.18), V(-0.1, BIKE_WHEEL_R, -BIKE_AXLE)], DARK);
  const crank = new RoundedBoxGeometry(0.24, 0.24, 0.42, 3, 0.07);
  const crankM = new THREE.Matrix4().makeTranslation(0, 0.36, 0.02);
  plain(crank, ENGINE, crankM);
  ink.push(bare(crank, crankM));
  plain(new THREE.CylinderGeometry(0.052, 0.058, 0.2, 12), col('#4c5056'), new THREE.Matrix4().makeTranslation(0, 0.58, 0.14));
  for (let k = 0; k < 7; k++) plain(new THREE.CylinderGeometry(0.094 - k * 0.003, 0.094 - k * 0.003, 0.012, 16), col('#aeb2b7'), new THREE.Matrix4().makeTranslation(0, 0.5 + k * 0.028, 0.14));
  plain(new RoundedBoxGeometry(0.15, 0.06, 0.15, 2, 0.02), col('#7f8388'), new THREE.Matrix4().makeTranslation(0, 0.7, 0.14));
  for (const [sx, r] of [[1, 0.12], [-1, 0.1]]) {
    const cov = new THREE.CylinderGeometry(r, r, 0.03, 16).rotateZ(Math.PI / 2);
    plain(cov, CHROME, new THREE.Matrix4().makeTranslation(sx * 0.135, 0.34, sx > 0 ? 0.04 : -0.06));
  }
  // ---- the long chrome exhaust down the right, the silencer
  path(0.028, [V(-0.05, 0.58, 0.2), V(-0.17, 0.36, 0.24), V(-0.2, 0.28, 0.02), V(-0.2, 0.3, -0.3)], CHROME);
  const can = new THREE.CylinderGeometry(0.052, 0.036, 0.5, 12).rotateX(Math.PI / 2 + 0.05);
  plain(can, CHROME, new THREE.Matrix4().makeTranslation(-0.2, 0.32, -0.56));
  // ---- the seat: a long black dual seat on its springs
  const [sx0, sy0, sw, sh] = BIKE_SEAT;
  const seatPts = [];
  for (const [z, hw, top] of [[0.0, 0.09, 0.81], [-0.04, 0.12, 0.84], [-0.2, 0.15, 0.87], [-0.34, 0.15, 0.875], [-0.6, 0.15, 0.87], [-0.66, 0.13, 0.85], [-0.68, 0.1, 0.8]]) {
    for (const s of [1, -1]) seatPts.push([s * hw, 0.76, z], [s * hw * 0.98, top - 0.03, z], [s * hw * 0.62, top, z]);
  }
  const seatG = rounded(seatPts, 0.8);
  addMapped(b, seatG, (p) => [sx0 + ((p.z + 0.68) / 0.68) * sw, sy0 + ((p.x + 0.15) / 0.3) * sh], SIZE_BIKE);
  ink.push(bare(seatG));
  // ---- the yellow tool boxes under it
  for (const s of [1, -1]) {
    const m = (p) => (s > 0 ? BIKE_MAP.boxP(p.z, p.y) : BIKE_MAP.boxN(p.z, p.y));
    const g = new RoundedBoxGeometry(0.075, 0.22, 0.36, 3, 0.022).translate(s * 0.122, 0.61, -0.26);
    addMapped(b, g, m, SIZE_BIKE);
    ink.push(bare(g));
  }
  // ---- mudguards: curved sheets over the wheels, with a red spot on the front one
  const guard = (cz, a0, a1, r, w, c) => {
    const N = 14;
    for (let k = 0; k < N; k++) {
      const a = a0 + ((a1 - a0) * k) / N;
      const e = a0 + ((a1 - a0) * (k + 1)) / N;
      const P = (ang, x) => [x, BIKE_WHEEL_R + Math.sin(ang) * r, cz + Math.cos(ang) * r];
      const U = [0, 1, 2, 3].flatMap(() => [BIKE_WHITE[0] / BW, 1 - BIKE_WHITE[1] / BH]);
      const n = [0, Math.sin(a), Math.cos(a)];
      b.quad(P(a, -w), P(a, w), P(e, w), P(e, -w), U, c, n);
      b.quad(P(e, -w), P(e, w), P(a, w), P(a, -w), U, c, [0, -n[1], -n[2]]);
    }
  };
  guard(BIKE_AXLE, 0.45, Math.PI * 0.86, BIKE_WHEEL_R + 0.05, 0.075, YELLOW);
  guard(-BIKE_AXLE, Math.PI * 0.2, Math.PI * 1.02, BIKE_WHEEL_R + 0.06, 0.08, YELLOW);
  if (!thai) plain(new THREE.CircleGeometry(0.055, 12).rotateX(-0.6), col('#d2202a'), new THREE.Matrix4().makeTranslation(0, 0.6, 0.99));
  path(0.01, [V(0.085, 0.55, 0.92), V(0.085, BIKE_WHEEL_R, BIKE_AXLE)], STEEL);
  path(0.01, [V(-0.085, 0.55, 0.92), V(-0.085, BIKE_WHEEL_R, BIKE_AXLE)], STEEL);
  // ---- forks, the round headlamp in its chrome shell, speedo, bars and mirrors
  for (const s of [1, -1]) tube(0.024, V(s * 0.08, BIKE_WHEEL_R, BIKE_AXLE), V(s * 0.08, 1.0, 0.5), STEEL);
  const shellG = new THREE.CylinderGeometry(0.095, 0.085, 0.14, 16).rotateX(Math.PI / 2);
  const shellM = new THREE.Matrix4().makeTranslation(0, 0.98, 0.6);
  plain(shellG, CHROME, shellM);
  ink.push(bare(shellG, shellM));
  plain(new THREE.CylinderGeometry(0.105, 0.105, 0.016, 16).rotateX(Math.PI / 2), col('#e4e8ec'), new THREE.Matrix4().makeTranslation(0, 0.98, 0.675));
  head.addGeometry(new THREE.CircleGeometry(0.086, 16), new THREE.Matrix4().makeTranslation(0, 0.98, 0.685), WHITE);
  for (const s of [1, -1]) lamps.addGeometry(new THREE.SphereGeometry(0.02, 6, 4), new THREE.Matrix4().makeTranslation(s * 0.15, 0.97, 0.58), col('#ff9a2a'));
  plain(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 12), col('#1d1f23'), new THREE.Matrix4().makeTranslation(0, 1.09, 0.5));
  path(0.012, [V(-0.34, 1.13, 0.4), V(-0.15, 1.1, 0.46), V(0.15, 1.1, 0.46), V(0.34, 1.13, 0.4)], CHROME, true);
  for (const s of [1, -1]) {
    tube(0.018, V(s * 0.26, 1.125, 0.42), V(s * 0.36, 1.135, 0.39), BLACK);
    tube(0.006, V(s * 0.24, 1.12, 0.43), V(s * 0.3, 1.34, 0.42), CHROME);
    const mirror = new THREE.CylinderGeometry(0.05, 0.05, 0.012, 10).rotateX(Math.PI / 2 - 0.2);
    plain(mirror, CHROME, new THREE.Matrix4().makeTranslation(s * 0.3, 1.36, 0.42));
  }
  // ---- the leg guards, the foot pegs and the rear carrier with its wire basket
  for (const s of [1, -1]) {
    path(0.016, [V(s * 0.05, 0.72, 0.42), V(s * 0.27, 0.68, 0.46), V(s * 0.29, 0.42, 0.42), V(s * 0.08, 0.22, 0.26)], CHROME);
    tube(0.012, V(s * 0.1, 0.27, -0.02), V(s * 0.22, 0.27, -0.02), BLACK);
    path(0.012, [V(s * 0.16, 0.72, -0.5), V(s * 0.16, 0.86, -0.72), V(s * 0.16, 0.86, -1.0)], DARK);
    tube(0.012, V(s * 0.16, 0.5, -0.7), V(s * 0.16, 0.86, -0.72), DARK);
  }
  tube(0.012, V(-0.16, 0.86, -1.0), V(0.16, 0.86, -1.0), DARK);
  if (thai) thaiBody(plain, ink, tube);
  else for (let k = 0; k < 4; k++) tube(0.005, V(-0.16, 0.87, -0.72 - k * 0.09), V(0.16, 0.87, -0.72 - k * 0.09), DARK, false, 4);
  for (let k = 0; k < (thai ? 0 : 3); k++) {
    const z = -0.74 - k * 0.12;
    path(0.005, [V(-0.16, 0.87, z), V(-0.17, 1.03, z), V(0.17, 1.03, z), V(0.16, 0.87, z)], DARK);
  }
  // ---- the plates and the tail lamp
  const [px, py, pw, ph] = BIKE_PLATE;
  const plate = (x0, x1, y0, y1, z, back) => {
    const u0 = px / BW;
    const u1 = (px + pw) / BW;
    const v0 = 1 - (py + ph) / BH;
    const v1 = 1 - py / BH;
    const uv = [u0, v0, u1, v0, u1, v1, u0, v1];
    if (back) b.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], uv, WHITE, [0, 0, -1]);
    else b.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], uv, WHITE, [0, 0, 1]);
  };
  plate(-0.1, 0.1, 0.68, 0.73, 0.95, false);
  plate(-0.1, 0.1, 0.58, 0.64, -1.02, true);
  tail.addGeometry(new THREE.SphereGeometry(0.035, 8, 6), new THREE.Matrix4().makeTranslation(0, 0.67, -1.02), WHITE);
  // ---- the beacons: a red and a blue dome on the leg guards, and again on the carrier
  const dome = (x, y, z) => new THREE.SphereGeometry(0.05, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(x, y, z);
  // (Thailand's: a pair of red ones on stalks either side of the box, nothing on the guards)
  const red = mergeGeometries(thai ? [dome(0.24, 1.33, -1.0)] : [dome(-0.27, 0.71, 0.47), dome(0.17, 1.05, -0.82)]);
  const blue = mergeGeometries(thai ? [dome(-0.24, 1.33, -1.0)] : [dome(0.27, 0.71, 0.47), dome(-0.17, 1.05, -0.82)]);
  const wb = new GeoBuilder();
  bikeWheel(wb);
  const tyreShell = new THREE.CylinderGeometry(BIKE_WHEEL_R, BIKE_WHEEL_R, 0.1, 18).rotateZ(Math.PI / 2);
  const pose = {
    ...U.officer,
    x: RIDER.x,
    z: RIDER.z,
    seatY: RIDER.seatY,
    lean: RIDER.lean,
    arms: 'bar',
    hands: [[0.3, 1.13, 0.41], RIDER.grip.toArray()],
    knees: [[0.2, 0.84, 0.12], [-0.2, 0.84, 0.12]],
    feet: [[0.2, 0.36, 0.02], [-0.2, 0.36, 0.02]],
  };
  const rider = seatedPeople(1);
  helmet(rider, rider.addPerson(pose), U.helmet);
  // the same rider with his right arm left off, and that arm on its own: the one that raises the pistol (buildRiderGun)
  const oneArm = seatedPeople(1);
  helmet(oneArm, oneArm.addPerson({ ...pose, noArm: -1 }), U.helmet);
  const arm = seatedPeople(1);
  arm.addArm({ shirt: U.officer.shirt, skinTone: U.officer.skinTone, length: riderShoulder().distanceTo(RIDER.grip), sx: -1 });
  bikeGeo[u] = { rider: rider.geometry(), riderInk: rider.ink(), oneArm: oneArm.geometry(), oneArmInk: oneArm.ink(), arm: arm.geometry(), armInk: arm.ink(), body: b.toGeometry(), lamps: lamps.toGeometry(), head: head.toGeometry(), tail: tail.toGeometry(), ink: outlineGeometry(mergeGeometries(ink)), red, blue, wheel: { geo: wb.toGeometry(), ink: outlineGeometry(tyreShell) } };
  return bikeGeo[u];
}

/** What the Thai bike has that the others don't: the half fairing and its screen, the panniers, the box, the beacons' stalks. */
function thaiBody(plain, ink, tube) {
  const WHITE_P = col('#f3f5f6');
  const SKY = col('#58b2e2');
  const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  const solid = (g, c, m = ID, outline = true) => {
    plain(g, c, m);
    if (outline) ink.push(bare(g, m));
  };
  // the nose: a shell over the forks, open in the middle for the headlamp, its sides swept back
  const rows = 9, cols = 14;
  const skin = (y, a) => {
    // (y 0 its foot .. 1 its brow; a -1..1 round it)
    const w = 0.205 - 0.05 * y ** 2;
    const zf = 0.665 - 0.13 * y ** 1.6 - 0.05 * (1 - y) ** 2;
    const t = Math.abs(a);
    return [Math.sin(a * 1.45) * w, 0.83 + y * 0.32, zf - (1 - Math.cos(t * 1.45)) * 0.36];
  };
  const pos = [];
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const y0 = i / rows, y1 = (i + 1) / rows;
      const a0 = -1 + (2 * j) / cols, a1 = -1 + (2 * (j + 1)) / cols;
      const c = skin((y0 + y1) / 2, (a0 + a1) / 2);
      if (Math.hypot(c[0], c[1] - 0.98) < 0.098) continue; // (the lamp)
      const A = skin(y0, a0), B = skin(y0, a1), C = skin(y1, a1), D = skin(y1, a0);
      pos.push(...A, ...B, ...C, ...A, ...C, ...D);
      // (and its inside)
      pos.push(...A, ...C, ...B, ...A, ...D, ...C);
    }
  }
  const nose = new THREE.BufferGeometry();
  nose.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  nose.computeVertexNormals();
  solid(nose, WHITE_P);
  // the screen over its brow, tinted sky blue, leaning back at the rider
  const scr = [];
  const S = (v, a) => {
    const [x, y, z] = skin(1, a * 0.92);
    return [x * (1 - 0.32 * v), y - 0.01 + v * 0.23 * (1 - 0.35 * a * a), z - 0.005 - v * 0.17];
  };
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 10; j++) {
      const p = [S(i / 4, -1 + j / 5), S(i / 4, -1 + (j + 1) / 5), S((i + 1) / 4, -1 + (j + 1) / 5), S((i + 1) / 4, -1 + j / 5)];
      scr.push(...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3], ...p[0], ...p[2], ...p[1], ...p[0], ...p[3], ...p[2]);
    }
  }
  const screen = new THREE.BufferGeometry();
  screen.setAttribute('position', new THREE.Float32BufferAttribute(scr, 3));
  screen.computeVertexNormals();
  solid(screen, col('#9fd3ec'), ID, false);
  for (const s of [1, -1]) {
    // the side panels, down past the engine, a sky blue flash along each
    const g = rounded([
      [s * 0.17, 0.98, 0.5], [s * 0.2, 0.86, 0.5], [s * 0.21, 0.6, 0.44], [s * 0.19, 0.42, 0.32], [s * 0.18, 0.46, 0.12], [s * 0.19, 0.74, 0.16], [s * 0.18, 0.9, 0.24],
      [s * 0.145, 0.98, 0.5], [s * 0.15, 0.6, 0.42], [s * 0.15, 0.44, 0.3], [s * 0.15, 0.48, 0.14], [s * 0.15, 0.88, 0.24],
    ], 0.7);
    solid(g, WHITE_P);
    const flash = new THREE.BufferGeometry();
    const f = [[0.218, 0.83, 0.47], [0.214, 0.9, 0.44], [0.212, 0.66, 0.2], [0.212, 0.6, 0.24]].map(([x, y, z]) => [s * x, y, z]);
    flash.setAttribute('position', new THREE.Float32BufferAttribute([...f[0], ...f[1], ...f[2], ...f[0], ...f[2], ...f[3], ...f[0], ...f[2], ...f[1], ...f[0], ...f[3], ...f[2]], 3));
    flash.computeVertexNormals();
    plain(flash, SKY);
    // the panniers: a hard white case each side, a blue and white band round it, its lid's line
    solid(new RoundedBoxGeometry(0.19, 0.31, 0.44, 3, 0.045), WHITE_P, at(s * 0.285, 0.64, -0.67));
    plain(new RoundedBoxGeometry(0.196, 0.05, 0.446, 2, 0.02), col('#2456b8'), at(s * 0.285, 0.6, -0.67));
    plain(new RoundedBoxGeometry(0.195, 0.008, 0.445, 1, 0.003), DARK, at(s * 0.285, 0.715, -0.67));
    // the beacons' stalks
    tube(0.009, V(s * 0.2, 0.86, -0.98), V(s * 0.24, 1.3, -1.0), DARK);
    plain(new THREE.CylinderGeometry(0.045, 0.045, 0.035, 12), DARK, at(s * 0.24, 1.315, -1.0));
  }
  // the box on the carrier, its lid and the reflector across its back
  solid(new RoundedBoxGeometry(0.4, 0.27, 0.36, 3, 0.06), col('#1b1c20'), at(0, 1.01, -0.86));
  plain(new RoundedBoxGeometry(0.406, 0.01, 0.366, 1, 0.004), col('#3a3c42'), at(0, 1.05, -0.86));
  plain(new RoundedBoxGeometry(0.26, 0.045, 0.012, 1, 0.004), col('#b3161c'), at(0, 0.98, -1.042));
}

/** A wire wheel: a tyre, a bright rim, a drum at the hub and the spokes between. */
function bikeWheel(b) {
  const plain = (g, c, m = ID) => addMapped(b, g, () => null, SIZE_BIKE, c, m);
  const tread = new THREE.TorusGeometry(BIKE_WHEEL_R - 0.045, 0.048, 7, 24).rotateY(Math.PI / 2);
  plain(tread, TYRE);
  const rim = new THREE.TorusGeometry(BIKE_WHEEL_R - 0.085, 0.012, 4, 22).rotateY(Math.PI / 2);
  plain(rim, CHROME);
  const drum = new THREE.CylinderGeometry(0.07, 0.07, 0.09, 12).rotateZ(Math.PI / 2);
  plain(drum, col('#a7abb0'));
  const hubR = BIKE_WHEEL_R - 0.09;
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2;
    const s = k % 2 ? 1 : -1;
    const t = between(V(s * 0.035, Math.sin(a + 0.25) * 0.05, Math.cos(a + 0.25) * 0.05), V(0, Math.sin(a) * hubR, Math.cos(a) * hubR));
    plain(new THREE.CylinderGeometry(0.0035, 0.0035, t.len, 3), CHROME, t.m);
  }
}

/**
 * Where the motorbike's rider sits (the bike's frame: +x its left, +z its nose):
 * his hip over the seat, leaning into the bars, his right hand on its grip.
 */
const RIDER = { x: 0, z: -0.2, seatY: 0.82, lean: 0.24, grip: V(-0.3, 1.13, 0.41) };
/** How far round he can point the pistol: from back over his right shoulder to a little left of dead ahead (yaw, +: left). */
const RIDER_ARC = [-2.1, 0.5];
const Z_AXIS = V(0, 0, 1);

/** His right shoulder, as seatedPeople puts it (the torso leant over the hip). */
function riderShoulder() {
  return V(-0.172, 0.4, -0.005)
    .applyAxisAngle(V(1, 0, 0), RIDER.lean)
    .add(V(RIDER.x, RIDER.seatY + 0.06, RIDER.z));
}

/**
 * A motorbike's rider shooting (the user's call: not from guns on the bike while
 * he sits there, but his hand raised with a pistol in it). Driven as the jeep's
 * gunner is (weapons/Combat.js): want 0..1 (hand on the bars, or up), aimAt(point,
 * unit) points it (inArc: whether he can, from the saddle), muzzle(). His right
 * arm comes off the grip and swings up to point the pistol; while it's off, the
 * one-armed rider stands in for the one with both hands on the bars.
 */
function buildRiderGun(body, riderBars, G, M, { inks, casters, lite }) {
  const S = riderShoulder();
  const riderArm = new THREE.Group();
  riderArm.visible = false;
  body.add(riderArm);
  const oneArm = new THREE.Mesh(G.oneArm, M.people);
  oneArm.castShadow = !lite;
  casters.push(oneArm);
  riderArm.add(oneArm);
  const swing = new THREE.Group(); // at the shoulder: +z the way the arm points
  swing.position.copy(S);
  riderArm.add(swing);
  const arm = new THREE.Mesh(G.arm, M.people);
  arm.castShadow = !lite;
  casters.push(arm);
  swing.add(arm);
  if (!lite) {
    for (const [geo, at] of [[G.oneArmInk, riderArm], [G.armInk, swing]]) {
      const ink = new THREE.Mesh(geo, M.inkThin);
      inks.push(ink);
      at.add(ink);
    }
  }
  const reach = S.distanceTo(RIDER.grip);
  const pistol = weaponMesh('pistol', { lite });
  pistol.position.set(0, 0.006, reach); // (its grip in his fist)
  swing.add(pistol);
  const tip = new THREE.Object3D();
  tip.position.copy(MUZZLE.pistol);
  pistol.add(tip);
  const rest = new THREE.Quaternion().setFromUnitVectors(Z_AXIS, RIDER.grip.clone().sub(S).normalize());
  const aimQ = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const rig = {
    group: riderArm,
    weapon: 'pistol',
    out: 0,
    want: 0,
    side: 0,
    cool: 0,
    kick: 0,
    firing: false,
    inArc: false,
    aim: V(0, 0, 1), // the way he points it, in the bike's frame
    /** Point at `point` (world), from `unit`'s frame (as far round as he can). */
    aimAt(point, unit) {
      const h = unit.renderHeading ?? unit.heading;
      const c = Math.cos(h);
      const s = Math.sin(h);
      const p = unit.renderPos || unit.pos;
      const dx = point.x - (p.x + S.x * c + S.z * s);
      const dz = point.z - (p.z - S.x * s + S.z * c);
      const dy = point.y + 0.9 - (p.y + S.y);
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      const yaw = Math.atan2(lx, lz);
      rig.inArc = yaw > RIDER_ARC[0] && yaw < RIDER_ARC[1];
      const y = THREE.MathUtils.clamp(yaw, RIDER_ARC[0], RIDER_ARC[1]);
      const pitch = THREE.MathUtils.clamp(Math.atan2(dy, Math.hypot(lx, lz)), -0.35, 0.3);
      rig.aim.set(Math.sin(y) * Math.cos(pitch), Math.sin(pitch), Math.cos(y) * Math.cos(pitch));
    },
    update(dt) {
      rig.out += (rig.want - rig.out) * Math.min(1, dt * (rig.want > rig.out ? 5 : 6));
      if (rig.out < 0.01 && !rig.want) rig.out = 0;
      const up = rig.out > 0.02;
      riderArm.visible = up;
      riderBars.visible = !up;
      if (!up) return;
      // off the grip and up to point it, easing: the pistol bucks with each round
      const k = rig.out * rig.out * (3 - 2 * rig.out);
      aimQ.setFromUnitVectors(Z_AXIS, rig.aim);
      swing.quaternion.slerpQuaternions(rest, aimQ, k);
      rig.kick = Math.max(0, rig.kick - dt * 12);
      pistol.rotation.x = -0.3 * rig.kick;
    },
    /** Where the pistol's muzzle is in the world (as of the last frame drawn). */
    muzzle(out) {
      tip.updateWorldMatrix(true, false);
      return tip.getWorldPosition(out || _p);
    },
  };
  return rig;
}

let bikePaintMap = null;
let bikePaintMapId = null;
let bikePaintMapTh = null;
/** A police motorbike and its rider (opts as buildPoliceJeep's). */
export function buildPoliceBike(opts = {}) {
  const M = materials();
  // (style 'id': Indonesia's traffic police bike, white and blue, POLISI, its rider in a hi-vis vest)
  const indo = opts.style === 'id';
  // (style 'th': Bangkok's, white and half faired, its rider in a navy vest and a white helmet)
  const thai = opts.style === 'th';
  const G = bikeGeometry(thai ? 'thaitraffic' : indo ? 'lantas' : 'in');
  let map;
  if (thai) map = bikePaintMapTh ||= bikeTexture(opts.lite, 'bangkok', 'th');
  else if (indo) map = bikePaintMapId ||= bikeTexture(opts.lite, plateCity, 'id');
  else map = bikePaintMap ||= bikeTexture(opts.lite, plateCity);
  const paint = withCityAO(paintMaterial(map));
  const root = new THREE.Group();
  root.name = 'police-bike';
  // root -> rig (a wheelie or stoppie: turned about one axle) -> inner (offset back from it)
  const rig = new THREE.Group();
  const inner = new THREE.Group();
  rig.add(inner);
  root.add(rig);
  const body = new THREE.Group(); // the whole bike leans into a turn, over its tyres' line
  inner.add(body);
  const inks = [];
  const casters = [];
  const bodyMesh = new THREE.Mesh(G.body, paint);
  bodyMesh.castShadow = bodyMesh.receiveShadow = true;
  casters.push(bodyMesh);
  body.add(bodyMesh);
  const ink = new THREE.Mesh(G.ink, M.inkThin);
  inks.push(ink);
  body.add(ink);
  // the rider with both hands on the bars; while he has the pistol up, the one-armed
  // rider and his arm (buildRiderGun) take his place
  const riderBars = new THREE.Group();
  body.add(riderBars);
  const people = new THREE.Mesh(G.rider, M.people);
  people.castShadow = true;
  casters.push(people);
  riderBars.add(people);
  const pInk = new THREE.Mesh(G.riderInk, M.inkThin);
  inks.push(pInk);
  riderBars.add(pInk);
  const gunner = buildRiderGun(body, riderBars, G, M, { inks, casters, lite: opts.lite });
  body.add(new THREE.Mesh(G.lamps, M.lamps));
  body.add(new THREE.Mesh(G.head, M.head));
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.08, 0.05).multiplyScalar(1.6) });
  body.add(new THREE.Mesh(G.tail, tailMat));
  const halo = opts.lite ? null : opts.glowTexture;
  const headGlows = lampGlows(body, halo, 0xfff1d0, 0.55, 0.42, [V(0, 0.98, 0.76)]);
  const tailGlows = lampGlows(body, halo, 0xff2a1a, 0.4, 0.3, [V(0, 0.67, -1.08)]);
  const bar = lightBar(body, G.red, G.blue, opts.glowTexture, 0.9, thai ? [V(0.24, 1.33, -1.0), V(-0.24, 1.33, -1.0)] : [V(0.17, 1.05, -0.82), V(-0.17, 1.05, -0.82)], null, thai ? 'red' : indo); // (Indonesia's: both blue)
  const wheels = [];
  const steer = [];
  const rearWheels = [];
  for (const z of [BIKE_AXLE, -BIKE_AXLE]) {
    const hub = new THREE.Group();
    hub.position.set(0, BIKE_WHEEL_R, z);
    const w = new THREE.Group();
    w.add(new THREE.Mesh(G.wheel.geo, paint));
    if (!opts.lite) {
      const wi = new THREE.Mesh(G.wheel.ink, M.inkThin);
      inks.push(wi);
      w.add(wi);
    }
    hub.add(w);
    body.add(hub);
    wheels.push(w);
    if (z > 0) steer.push(hub);
    else rearWheels.push(hub);
  }
  return {
    kind: 'bike',
    root,
    rig,
    inner,
    body,
    wheels,
    steer,
    rearWheels,
    wheelR: BIKE_WHEEL_R,
    bar,
    tailMat,
    tailGlows,
    headGlows,
    lens: paint.userData.lens,
    flash: paint.userData.flash,
    map: paint.map,
    pool: roadPool(root, opts.poolMaterial, 8),
    blob: blobShadow(root, opts.shadowMaterial, 0.9, 2.3),
    exhaustPos: V(-0.2, 0.32, -0.84),
    gunner,
    detail: { inks, casters, halos: [...headGlows, ...tailGlows], level: 0 },
  };
}

// ---------------------------------------------------------------------------
// Traffic cones
// ---------------------------------------------------------------------------
/**
 * The traffic cones a roadblock sets out, one instanced mesh for them all:
 * place(list of { x, y, z }), hide(i) one that got run over, clear().
 */
export function buildPoliceCones(count = 6) {
  const b = new GeoBuilder();
  const at = (y) => new THREE.Matrix4().makeTranslation(0, y, 0);
  b.addGeometry(new THREE.ConeGeometry(0.2, 0.62, 10), at(0.37), col('#f0661c'));
  b.addGeometry(new THREE.CylinderGeometry(0.1, 0.135, 0.13, 10), at(0.36), col('#f2f0ea'));
  b.box(0, 0.03, 0, 0.48, 0.06, 0.48, 0, DARK);
  const mesh = new THREE.InstancedMesh(b.toGeometry(), materials().paint, count);
  mesh.name = 'police-cones';
  mesh.frustumCulled = false;
  mesh.visible = false;
  const m = new THREE.Matrix4();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  return {
    mesh,
    place(list) {
      for (let i = 0; i < count; i++) {
        const c = list[i];
        mesh.setMatrixAt(i, c ? m.makeRotationY(i * 1.3).setPosition(c.x, c.y + 0.015, c.z) : hidden);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = true;
    },
    hide(i) {
      mesh.setMatrixAt(i, hidden);
      mesh.instanceMatrix.needsUpdate = true;
    },
    clear() {
      mesh.visible = false;
    },
  };
}
