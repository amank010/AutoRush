import * as THREE from 'three';
import { RAMP_SOFT, withCityAO, ENV_PARS, ENV_AMBIENT, envUniforms } from '../world/materials.js';
import { FACE_GRID } from './faces.js';
import { JOINT_COUNT } from './Rig.js';
import { CLIP_FRAMES, WALK_TURN } from './clips.js';

/** What a person's parts are painted as (the asset's part numbers, see bodies.js). */
export const PART = { SKIN: 0, TOP: 1, BOTTOM: 2, HAIR: 3, SHOES: 4, TRIM: 5, HAT: 6, EYE: 7 };

// a colour as one float (sqrt-encoded 8 bits a channel: the attribute budget is tight)
export const packColor = (c) => {
  const q = (v) => Math.round(Math.sqrt(Math.max(0, Math.min(1, v))) * 255);
  return q(c.r) * 65536 + q(c.g) * 256 + q(c.b);
};

/**
 * Whoever walks (iMore.w: how long a stretch, m) goes up one side of it and back down the other at
 * the pace of their steps, round a small half-circle at each end, as anyone turns back: never an
 * about-face on the spot. x, y: where they are, across it and along it; z, w: the cosine and the
 * sine of which way they face.
 */
const PERSON_WALK = /* glsl */ `
  vec4 personWalk() {
    float W = iMore.w;
    if (W <= 0.0) return vec4(0.0, 0.0, 1.0, 0.0);
    const float R = ${WALK_TURN.toFixed(3)};
    float L = W + 3.14159265 * R; // one way, and its turn
    float q = mod((uTime * iAnim.z + iAnim.w) * iAnim.y + fract(iAnim.w * 7.31) * 2.0 * L, 2.0 * L);
    float back = step(L, q);
    q -= back * L;
    float a = max(0.0, q - W) / R, s = 1.0 - 2.0 * back;
    float c = cos(a), n = sin(a);
    return vec4(-s * R * c, mix(min(q, W) + R * n, W - min(q, W) - R * n, back), s * c, s * n);
  }
  vec2 personTurn(vec2 p, vec4 w) {
    return vec2(p.x * w.z + p.y * w.w, p.y * w.z - p.x * w.w);
  }
`;

const PERSON_VERT = /* glsl */ `
  attribute vec4 aInfo;
  varying vec3 vObjP;
  varying vec3 vPCol;
  varying vec2 vFaceUv;
  varying vec3 vMeta; // front of the head, ambient occlusion, pattern seed
  varying float vKind;
  varying vec2 vCell;
  varying vec4 vHem; // the hem's border colour, how far up a long garment this is
  #ifdef PERSON_CROWD
    attribute vec4 aJoint;
    attribute vec4 aWeight;
    attribute vec4 iColors; // skin, top, bottom, hair
    attribute vec4 iMore;   // trim, face cell, pattern seed, (shoes are the trim's dark)
    attribute vec4 iAnim;   // the clip's first row in the bone texture, what their walk covers in a loop (m), cycles a second, phase
    uniform highp sampler2D uBones;
    uniform float uTime;
    vec3 unpackColor(float v) {
      vec3 c = vec3(mod(floor(v / 65536.0), 256.0), mod(floor(v / 256.0), 256.0), mod(v, 256.0)) / 255.0;
      return c * c;
    }
    mat4 bone(float j, float row) {
      ivec2 p = ivec2(int(j) * 3, int(row));
      vec4 a = texelFetch(uBones, p, 0);
      vec4 b = texelFetch(uBones, p + ivec2(1, 0), 0);
      vec4 c = texelFetch(uBones, p + ivec2(2, 0), 0);
      return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
    }
    mat4 personSkin() {
      float t = fract(uTime * iAnim.z + iAnim.w) * ${CLIP_FRAMES}.0;
      float f0 = floor(t);
      float row0 = iAnim.x + f0;
      #ifdef PERSON_FAR
        return bone(aJoint.x, row0); // (far off: its strongest joint alone, no blending between frames)
      #else
        float f1 = mod(f0 + 1.0, ${CLIP_FRAMES}.0);
        float row1 = iAnim.x + f1;
        float k = t - f0;
        // (its two strongest joints: enough at this size, and a quarter of the texture reads)
        float w = aWeight.x / (aWeight.x + aWeight.y);
        mat4 m0 = bone(aJoint.x, row0) * w + bone(aJoint.y, row0) * (1.0 - w);
        mat4 m1 = bone(aJoint.x, row1) * w + bone(aJoint.y, row1) * (1.0 - w);
        return m0 * (1.0 - k) + m1 * k;
      #endif
    }
    ${PERSON_WALK}
  #endif
`;

const PERSON_BEGIN = /* glsl */ `
  #ifdef PERSON_CROWD
    mat4 pSkin = personSkin();
    objectNormal = mat3(pSkin) * objectNormal;
    vec4 pWalk = personWalk();
    objectNormal.xz = personTurn(objectNormal.xz, pWalk);
  #endif
`;
const PERSON_POS = /* glsl */ `
  vObjP = position;
  #ifdef PERSON_CROWD
    transformed = (pSkin * vec4(transformed, 1.0)).xyz;
    transformed.xz = personTurn(transformed.xz, pWalk) + pWalk.xy;
    {
      int part = int(aInfo.x * 255.0 + 0.5);
      vec3 cs = unpackColor(iColors.x);
      vec3 ct = unpackColor(iColors.y);
      vec3 cb = unpackColor(iColors.z);
      vec3 ch = unpackColor(iColors.w);
      vec3 ctr = unpackColor(iMore.x);
      vPCol = part == 0 || part == 7 ? cs : part == 1 ? ct : part == 2 ? cb : part == 3 ? ch : part == 4 ? ctr * ctr * 0.35 + vec3(0.03, 0.02, 0.015) : part == 5 ? ctr : part == 6 ? cb : cs;
      vMeta = vec3(aInfo.z, aInfo.y, iMore.z);
      vKind = float(part);
      vHem = vec4(ctr, aInfo.w);
      vCell = vec2(mod(iMore.y, ${FACE_GRID}.0), ${FACE_GRID - 1}.0 - floor(iMore.y / ${FACE_GRID}.0)); // (its rows run down the canvas, up the texture)
    }
  #endif
  vFaceUv = uv * 2.0 - 0.5;
`;

const PERSON_FRAG_HEAD = /* glsl */ `
  #ifndef PERSON_FAR
    uniform sampler2D uFaces;
  #endif
  varying vec3 vObjP;
  varying vec3 vPCol;
  varying vec2 vFaceUv;
  varying vec3 vMeta;
  varying float vKind;
  varying vec2 vCell;
  varying vec4 vHem;
  float pSoftLight = 0.0; // (1 on skin and cloth: see the gradient lookup)
  float pSkin = 0.0;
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
  // a crisp line of width w in a repeating coordinate, faded out before it shimmers
  float weave(float c, float w, float aa) {
    float f = abs(fract(c) - 0.5);
    return smoothstep(w + aa, w - aa, f) * (1.0 - smoothstep(0.25, 0.5, aa));
  }
`;

const PERSON_COLOR = /* glsl */ `
  {
    vec3 p = vObjP;
    float kind = vKind + 0.5;
    float seed = vMeta.z;
    vec3 col = vPCol;
    // a border round the hem of a sari or a long skirt, drawn here: a straight, clean edge whatever
    // the triangles under it do (vHem.a is 1 for anything else). The band and a fine line over it.
    if (vHem.a < 0.98) {
      float aaH = fwidth(vHem.a) + 0.002;
      float band = smoothstep(0.34 + aaH, 0.34 - aaH, vHem.a) + smoothstep(0.024 + aaH, 0.024 - aaH, abs(vHem.a - 0.42));
      col = mix(col, vHem.rgb, clamp(band, 0.0, 1.0));
      // a sari's pallu: its border, down across the body from the left shoulder to the right hip
      if (vHem.a > 0.95) {
        float d = dot(vObjP.xy - vec2(0.17, 1.33), vec2(0.806, -0.591));
        float aaP = fwidth(d) + 0.001;
        float front = smoothstep(-0.03, 0.02, vObjP.z);
        float reach = smoothstep(0.85, 0.88, vObjP.y) * smoothstep(1.4, 1.36, vObjP.y);
        col = mix(col, vHem.rgb, smoothstep(0.016 + aaP, 0.016 - aaP, abs(d)) * front * reach);
      }
    }
    // (ambient occlusion baked into the body: folds, under the chin, between the legs. Hardly any on
    // skin: over a few hundred triangles it comes out as blotches, on arms and faces most of all)
    float occl = kind < 1.0 ? 0.9 + 0.1 * vMeta.y : 0.42 + 0.58 * vMeta.y;
    #ifdef PERSON_FAR
      diffuseColor.rgb = col * (kind < 1.0 ? 0.92 : 0.55 + 0.45 * vMeta.y);
    #else
      float n = pNoise(p * 36.0) * 0.6 + pNoise(p * 88.0) * 0.4;
      float tone = 1.0;
      float u = (p.x + p.z * 0.35) * 24.0 + seed * 5.0;
      float v = p.y * 24.0 + seed * 3.0;
      float comb = (p.x * 0.9 + p.y * 0.4) * 150.0;
      float twill = (p.x + p.y + p.z) * 130.0;
      float du = fwidth(u), dv = fwidth(v), dc = fwidth(comb), dt = fwidth(twill);
      if (kind < 1.0) {
        // skin: a little warmth and unevenness
        tone = 0.96 + 0.08 * n;
        pSoftLight = pSkin = 1.0;
      } else if (kind < 3.0) {
        // cloth: checks, stripes or plain by person, soft folds, the weave
        pSoftLight = 1.0;
        float folds = pNoise(p * vec3(11.0, 3.5, 11.0));
        tone = 0.86 + 0.2 * smoothstep(0.25, 0.75, folds) + (n - 0.5) * 0.05;
        if (kind < 2.0) {
          if (seed < 0.3) {
            float a = weave(u, 0.15, du), b = weave(v, 0.15, dv);
            tone *= 1.0 - 0.16 * max(a, b) - 0.1 * a * b;
          } else if (seed < 0.55) {
            tone *= 1.0 - 0.2 * weave(u * 0.8, 0.1, du * 0.8);
          }
        } else {
          tone *= 1.0 - 0.07 * weave(twill, 0.2, dt);
        }
      } else if (kind < 4.0) {
        // hair: combed strands, a sheen
        tone = 1.0 - 0.3 * weave(comb, 0.2, dc);
        tone *= 0.9 + 0.3 * n;
      } else {
        tone = 0.94 + 0.12 * n;
      }
      diffuseColor.rgb = col * tone;
      // the painted face, over the skin
      if (kind < 1.0 || kind > 7.0) {
        vec4 f = texture2D(uFaces, (vCell + clamp(vFaceUv, 0.0, 1.0)) / ${FACE_GRID}.0);
        // (only over the face: paint stops at its edge, rather than streaking on down the neck)
        vec2 edge = smoothstep(vec2(0.0), vec2(0.03), vFaceUv) * smoothstep(vec2(1.0), vec2(0.97), vFaceUv);
        float m = smoothstep(0.25, 0.85, vMeta.x) * edge.x * edge.y;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (1.0 - f.a) + f.rgb, m);
      }
      diffuseColor.rgb *= occl;
    #endif
  }
`;

/**
 * A person's look: the same cel-shaded light as the street round them (the
 * world's ramp: smooth by day, in painted bands at dusk), their own colours,
 * a painted face, instanced and animated on the GPU (Crowd.js). far: distant
 * people, no face or patterns.
 */
export function personMaterial({ far = false, faces, bones = null, time = null, ramp = RAMP_SOFT } = {}) {
  // (both sides: a collar, the fall of a sari, seen from within)
  const m = new THREE.MeshToonMaterial({ gradientMap: ramp, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  m.defines = { PERSON_CROWD: 1, ...(far ? { PERSON_FAR: 1 } : {}) };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFaces = { value: faces };
    shader.uniforms.uBones = { value: bones };
    shader.uniforms.uTime = time;
    envUniforms(shader);
    // skin and cloth take the light softly: on a few hundred triangles, hard cel bands break up into patches
    // (ahead of the toon lighting chunk, which is what calls it)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <gradientmap_pars_fragment>',
      `#include <gradientmap_pars_fragment>
      vec3 personGradient(vec3 normal, vec3 lightDirection) {
        vec3 hard = getGradientIrradiance(normal, lightDirection);
        if (pSoftLight < 0.5) return hard;
        float d = dot(normal, lightDirection), k = mix(0.58, 1.0, smoothstep(-0.35, 0.75, d));
        // (light goes into skin and comes out again red, further round into the shade than the rest of it does)
        return pSkin > 0.5 ? vec3(mix(0.58, 1.0, smoothstep(-0.6, 0.66, d)), k, mix(0.58, 1.0, smoothstep(-0.27, 0.8, d))) : vec3(k);
      }
      #define getGradientIrradiance personGradient`,
    );
    // which side of a surface this is goes by its normal, not by how its triangle happens to wind: simplifying
    // a mesh flips the odd triangle, and two-sided, that one would be lit as its own back: a shard in the skin
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `#include <normal_fragment_begin>
      normal = normalize(vNormal);
      if (dot(normal, vViewPosition) < 0.0) normal = -normal;`,
    );
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PERSON_VERT}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${PERSON_BEGIN}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${PERSON_POS}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PERSON_FRAG_HEAD}\n${ENV_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${PERSON_COLOR}`)
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
        ${ENV_AMBIENT}
        #if NUM_HEMI_LIGHTS > 0
          // the sky round their edges, as on the autos
          float fresP = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
          // (softly on skin and cloth: a hard edge to it, on their few triangles, is a patch of light with corners)
          reflectedLight.indirectDiffuse += hemisphereLights[0].skyColor * diffuseColor.rgb * (pSoftLight > 0.5 ? smoothstep(0.4, 1.0, fresP) * 0.2 : smoothstep(0.55, 0.85, fresP) * 0.32);
        #endif`
      );
  };
  m.customProgramCacheKey = () => `person${far ? 'F' : ''}`;
  return withCityAO(m);
}

/** The shadow map's version of an animated person (their shadow moves with them). */
export function personDepthMaterial({ far = false, bones, time }) {
  const m = new THREE.MeshDepthMaterial();
  m.defines = { PERSON_CROWD: 1, PERSON_DEPTH: 1, ...(far ? { PERSON_FAR: 1 } : {}) };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uBones = { value: bones };
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 aJoint;
        attribute vec4 aWeight;
        attribute vec4 iAnim;
        attribute vec4 iMore;
        uniform highp sampler2D uBones;
        uniform float uTime;
        ${PERSON_WALK}
        mat4 bone(float j, float row) {
          ivec2 p = ivec2(int(j) * 3, int(row));
          vec4 a = texelFetch(uBones, p, 0);
          vec4 b = texelFetch(uBones, p + ivec2(1, 0), 0);
          vec4 c = texelFetch(uBones, p + ivec2(2, 0), 0);
          return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
        }`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        {
          float t = fract(uTime * iAnim.z + iAnim.w) * ${CLIP_FRAMES}.0;
          float row0 = iAnim.x + floor(t);
          float w = aWeight.x / (aWeight.x + aWeight.y);
          transformed = ((bone(aJoint.x, row0) * w + bone(aJoint.y, row0) * (1.0 - w)) * vec4(transformed, 1.0)).xyz;
          vec4 pWalk = personWalk();
          transformed.xz = personTurn(transformed.xz, pWalk) + pWalk.xy;
        }`);
  };
  m.customProgramCacheKey = () => `personDepth${far ? 'F' : ''}`;
  return m;
}

export const BONE_TEXELS = JOINT_COUNT * 3;
