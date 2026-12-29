import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { AIR_PARS, LAMPS } from '../world/roadLight.js';

const quadVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// (one texel a cell of the screen: open where none of its depth taps is nearer than `far`)
const skyMaskFrag = /* glsl */ `
  uniform sampler2D tDepth;
  uniform float cameraNear;
  uniform float cameraFar;
  uniform float far;
  uniform vec2 cell;
  varying vec2 vUv;
  float dist(vec2 uv) {
    float d = texture2D(tDepth, uv).x;
    return (cameraFar * cameraNear) / (cameraFar - d * (cameraFar - cameraNear));
  }
  void main() {
    float near = 1e9;
    for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++)
      near = min(near, dist(vUv + cell * (vec2(float(i), float(j)) / 3.0 - 1.0 / 3.0)));
    gl_FragColor = vec4(near > far ? 1.0 : 0.0, 0.0, 0.0, 1.0);
  }
`;

const downFrag = /* glsl */ `
  uniform sampler2D src;
  uniform vec2 texel;
  uniform float threshold;
  uniform float knee;
  uniform bool prefilter;
  varying vec2 vUv;
  void main() {
    vec3 a = texture2D(src, vUv + texel * vec2(-1.0, -1.0)).rgb;
    vec3 b = texture2D(src, vUv + texel * vec2( 1.0, -1.0)).rgb;
    vec3 c = texture2D(src, vUv + texel * vec2(-1.0,  1.0)).rgb;
    vec3 d = texture2D(src, vUv + texel * vec2( 1.0,  1.0)).rgb;
    vec3 col = (a + b + c + d) * 0.25;
    if (prefilter) {
      float br = max(col.r, max(col.g, col.b));
      float soft = clamp(br - threshold + knee, 0.0, 2.0 * knee);
      soft = soft * soft / (4.0 * knee + 1e-4);
      float contrib = max(soft, br - threshold) / max(br, 1e-4);
      col = min(col * contrib, vec3(24.0));
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

const upFrag = /* glsl */ `
  uniform sampler2D src;
  uniform vec2 texel;
  varying vec2 vUv;
  void main() {
    vec2 o = texel;
    vec3 c = texture2D(src, vUv).rgb * 4.0;
    c += texture2D(src, vUv + vec2(-o.x, 0.0)).rgb * 2.0;
    c += texture2D(src, vUv + vec2( o.x, 0.0)).rgb * 2.0;
    c += texture2D(src, vUv + vec2(0.0, -o.y)).rgb * 2.0;
    c += texture2D(src, vUv + vec2(0.0,  o.y)).rgb * 2.0;
    c += texture2D(src, vUv + vec2(-o.x, -o.y)).rgb;
    c += texture2D(src, vUv + vec2( o.x, -o.y)).rgb;
    c += texture2D(src, vUv + vec2(-o.x,  o.y)).rgb;
    c += texture2D(src, vUv + vec2( o.x,  o.y)).rgb;
    gl_FragColor = vec4(c / 16.0, 1.0);
  }
`;

const DEPTH_HELPERS = /* glsl */ `
  uniform sampler2D tDepth;
  uniform float cameraNear;
  uniform float cameraFar;
  uniform mat4 invProj;
  float invZ(float d) { return (cameraFar - d * (cameraFar - cameraNear)) / (cameraFar * cameraNear); }
  vec3 viewPos(vec2 uv, float d) {
    vec4 v = invProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    return v.xyz / v.w;
  }
`;

/**
 * Soft ambient shading from the depth buffer: what stands close to something
 * else gets less of the sky. It's what sits a kerb on the road, a person on the
 * paving, a window in its wall; half resolution, then smoothed.
 */
const aoFrag = /* glsl */ `
  ${DEPTH_HELPERS}
  uniform vec2 texel;
  uniform float pxPerMetre; // at 1 m from the lens
  varying vec2 vUv;
  const float RADIUS = 1.1; // m
  void main() {
    float d = texture2D(tDepth, vUv).x;
    if (d >= 0.99999) { gl_FragColor = vec4(1.0); return; }
    vec3 P = viewPos(vUv, d);
    float dist = -P.z;
    vec3 Pr = viewPos(vUv + vec2(texel.x, 0.0), texture2D(tDepth, vUv + vec2(texel.x, 0.0)).x);
    vec3 Pl = viewPos(vUv - vec2(texel.x, 0.0), texture2D(tDepth, vUv - vec2(texel.x, 0.0)).x);
    vec3 Pu = viewPos(vUv + vec2(0.0, texel.y), texture2D(tDepth, vUv + vec2(0.0, texel.y)).x);
    vec3 Pd = viewPos(vUv - vec2(0.0, texel.y), texture2D(tDepth, vUv - vec2(0.0, texel.y)).x);
    vec3 dx = abs(Pr.z - P.z) < abs(P.z - Pl.z) ? Pr - P : P - Pl;
    vec3 dy = abs(Pu.z - P.z) < abs(P.z - Pd.z) ? Pu - P : P - Pd;
    vec3 N = normalize(cross(dx, dy));
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float rPx = clamp(RADIUS * pxPerMetre / dist, 3.0, 60.0);
    float occ = 0.0;
    for (int i = 0; i < AO_TAPS; i++) {
      float fi = float(i) + 0.5;
      float a = fi * 2.399963 + ign * 6.283185;
      float r = sqrt(fi / float(AO_TAPS));
      vec2 uv2 = vUv + vec2(cos(a), sin(a)) * r * rPx * texel;
      vec3 Q = viewPos(uv2, texture2D(tDepth, uv2).x);
      vec3 v = Q - P;
      float vv = dot(v, v);
      // near things only: a wall far behind the kerb shades nothing
      float fall = 1.0 - smoothstep(RADIUS * RADIUS, RADIUS * RADIUS * 4.0, vv);
      occ += max(0.0, dot(v, N) - 0.012 * dist) / (vv + 0.04) * fall;
    }
    float ao = 1.0 - clamp(occ * 1.5 * RADIUS / float(AO_TAPS), 0.0, 1.0);
    // gone by the distance it would only shimmer
    ao = mix(ao, 1.0, smoothstep(70.0, 160.0, dist));
    gl_FragColor = vec4(ao, ao, ao, 1.0);
  }
`;

const aoBlurFrag = /* glsl */ `
  ${DEPTH_HELPERS}
  uniform sampler2D tAO;
  uniform vec2 texel;
  varying vec2 vUv;
  void main() {
    float z0 = invZ(texture2D(tDepth, vUv).x);
    float sum = 0.0;
    float wsum = 0.0;
    for (int y = -2; y <= 1; y++) {
      for (int x = -2; x <= 1; x++) {
        vec2 uv2 = vUv + (vec2(float(x), float(y)) + 0.5) * texel;
        float z = invZ(texture2D(tDepth, uv2).x);
        float w = max(0.002, 1.0 - abs(z - z0) / (z0 * 0.06 + 1e-5));
        sum += texture2D(tAO, uv2).r * w;
        wsum += w;
      }
    }
    float ao = sum / wsum;
    gl_FragColor = vec4(ao, ao, ao, 1.0);
  }
`;

/**
 * Focus: the auto and the road round it stay sharp, and the distance softens, by
 * how far off it is and nothing else. Done as a chain, so a blur has no pattern
 * to show: half size, quarter size, read back through a tent filter. Each pixel counts
 * for as much as it is blurred (premultiplied), so nothing sharp bleeds a halo onto the
 * soft distance behind it, and a bright one is held back (Karis), so a lit window
 * melts into its wall instead of leaving a square block of light.
 */
const COC = /* glsl */ `
  uniform vec3 focus; // sharp as far as x metres, soft by y, how soft then (0..1) z
  float coc(float dist) {
    return smoothstep(focus.x, focus.y, dist) * focus.z + (1.0 - smoothstep(0.7, 2.0, dist)) * 0.5;
  }
`;

const dofDownFrag = /* glsl */ `
  ${DEPTH_HELPERS}
  ${COC}
  uniform sampler2D tSrc;
  uniform vec2 texel;
  varying vec2 vUv;
  vec4 tap(vec2 uv) {
    vec3 c = texture2D(tSrc, uv).rgb;
    float d = texture2D(tDepth, uv).x;
    // (open sky has nothing to spread)
    float w = d >= 0.99999 ? 0.0 : coc(1.0 / invZ(d)) / (1.0 + max(c.r, max(c.g, c.b)));
    return vec4(c * w, w);
  }
  void main() {
    gl_FragColor = (tap(vUv + texel * vec2(-0.5, -0.5)) + tap(vUv + texel * vec2(0.5, -0.5)) + tap(vUv + texel * vec2(-0.5, 0.5)) + tap(vUv + texel * vec2(0.5, 0.5))) * 0.25;
  }
`;

const dofQuarterFrag = /* glsl */ `
  uniform sampler2D tSrc;
  uniform vec2 texel;
  varying vec2 vUv;
  void main() {
    gl_FragColor = (texture2D(tSrc, vUv + texel * vec2(-1.0, -1.0)) + texture2D(tSrc, vUv + texel * vec2(1.0, -1.0)) + texture2D(tSrc, vUv + texel * vec2(-1.0, 1.0)) + texture2D(tSrc, vUv + texel * vec2(1.0, 1.0))) * 0.25;
  }
`;

/**
 * Light shafts: from each pixel towards the sun, how much open sky lies on the
 * way. Only round the sun itself: over the whole picture this is just a coat of
 * paint that washes everything out.
 */
const shaftFrag = /* glsl */ `
  uniform sampler2D tDepth;
  uniform vec2 sunUv;
  uniform float aspect;
  varying vec2 vUv;
  void main() {
    vec2 step_ = (sunUv - vUv) / 18.0;
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec2 uv = vUv + step_ * ign;
    float sum = 0.0;
    float w = 1.0;
    float wsum = 0.0;
    for (int i = 0; i < 18; i++) {
      float sky = (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0 && texture2D(tDepth, uv).x >= 0.99999) ? 1.0 : 0.0;
      sum += sky * w;
      wsum += w;
      w *= 0.96;
      uv += step_;
    }
    float near = 1.0 - clamp(length((vUv - sunUv) * vec2(aspect, 1.0)) / 0.85, 0.0, 1.0);
    gl_FragColor = vec4(vec3(sum / wsum * near * near), 1.0);
  }
`;

/**
 * The picture as a camera takes it, before the lens effects of the composite:
 * ambient shading, the blur of focus, and the air between here and there (a
 * haze that climbs thin and warms towards the sun: far things go pale and soft).
 */
const lensFrag = /* glsl */ `
  ${DEPTH_HELPERS}
  ${COC}
  uniform sampler2D tSrc;
  uniform sampler2D tAO;
  uniform sampler2D tDofA;
  uniform sampler2D tDofB;
  uniform vec2 texelA;
  uniform vec2 texelB;
  uniform float aoAmount;
  uniform mat4 camWorld;
  uniform vec3 sunDir;
  uniform vec3 hazeColor;
  uniform vec3 hazeSun;
  uniform float hazeDensity;
  #ifdef USE_AO
  uniform vec4 uMask[MASKS]; // (the vehicles' boxes, as the composite has them: setCameraRiders)
  uniform vec4 uMaskS[MASKS];
  #endif
  varying vec2 vUv;
  ${AIR_PARS}
  vec4 tent(sampler2D t, vec2 k) {
    return (texture2D(t, vUv + k * vec2(-1.0, -1.0)) + texture2D(t, vUv + k * vec2(1.0, -1.0)) + texture2D(t, vUv + k * vec2(-1.0, 1.0)) + texture2D(t, vUv + k * vec2(1.0, 1.0))) * 0.25;
  }
  void main() {
    vec4 s = texture2D(tSrc, vUv);
    vec3 col = s.rgb;
    float d = texture2D(tDepth, vUv).x;
    float sky = step(0.99999, d);
    #ifdef USE_AO
      if (sky < 0.5) {
        float ao = texture2D(tAO, vUv).r;
        // (none on the vehicles near the lens: with their insides drawn two-sided, the people sat
        // in an auto among its panels, seats and canopy came out in crawling dark and orange blotches,
        // the user's flickering driver and passengers, 2026-12-06; they're shaded by their own light)
        vec3 wp = (camWorld * vec4(viewPos(vUv, d), 1.0)).xyz;
        float ride = 0.0;
        for (int k = 0; k < MASKS; k++) {
          vec4 B = uMaskS[k];
          if (B.x <= 0.0) continue;
          vec3 dw = wp - uMask[k].xyz;
          float cH = uMask[k].w;
          vec3 q = vec3(dw.x * cH - dw.z * B.w, dw.y, dw.x * B.w + dw.z * cH) / B.xyz;
          ride = max(ride, 1.0 - smoothstep(0.94, 1.1, max(abs(q.x), max(abs(q.y), abs(q.z)))));
        }
        ao = mix(ao, 1.0, ride);
        float lum = max(col.r, max(col.g, col.b));
        // (a look may ask for more shade than was measured, 1.35 of it: the deepest creases end in a dark
        // shade of their own colour. Past black the colours turned inside out: burnt edges inside a
        // kurta's slit, black flecks on its back, 2026-12-28)
        float shade = 1.0 - aoAmount * (1.0 - ao);
        if (shade < 0.3) shade = 0.12 + 0.18 * exp((shade - 0.3) / 0.18);
        // (a lit sign or lamp isn't shaded by what's beside it)
        col *= mix(shade, 1.0, smoothstep(1.2, 3.0, lum));
      }
    #endif
    float dist = sky > 0.5 ? 3000.0 : 1.0 / invZ(d);
    #ifdef USE_DOF
      vec4 far = tent(tDofB, texelB);
      // (the open sky isn't blurred, the stars stay points, but what's soft spreads over it)
      float c = sky > 0.5 ? clamp(far.a * 3.0, 0.0, 1.0) : coc(dist);
      if (c > 0.004 && far.a > 0.0005) {
        vec3 soft = far.rgb / far.a;
        vec4 mid = tent(tDofA, texelA);
        if (mid.a > 0.0005) soft = mix(mid.rgb / mid.a, soft, smoothstep(0.2, 0.55, c));
        col = mix(col, soft, smoothstep(0.0, 0.2, c));
      }
    #endif
    if (hazeDensity > 0.0 && sky < 0.5) {
      vec3 vp = viewPos(vUv, d);
      vec3 wp = (camWorld * vec4(vp, 1.0)).xyz;
      vec3 dir = normalize(wp - camWorld[3].xyz);
      // thins out with height: a low haze over the city, towers rising out of it
      float h = max(0.0, 0.5 * (wp.y + camWorld[3].y));
      float amount = 1.0 - exp(-hazeDensity * dist * exp(-h * 0.018));
      float toSun = pow(max(dot(dir, sunDir), 0.0), 5.0);
      col = mix(col, mix(hazeColor, hazeSun, toSun), amount);
    }
    // the mist on the ground, and the glow round the street lamps
    col = airOver(col, camWorld[3].xyz, normalize(mat3(camWorld) * viewPos(vUv, 0.5)), dist);
    gl_FragColor = vec4(col, s.a);
  }
`;

const compositeFrag = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tShaft;
  uniform float shaftAmount;
  uniform vec3 shaftColor;
  uniform float motion; // shutter time over frame time (0: no motion blur)
  uniform mat4 prevVP;
  uniform vec4 uMask[MASKS]; // what moves with the camera: its box's middle (world), cos(heading)
  uniform vec4 uMaskS[MASKS]; // its box's half width, height, length (0: unused), sin(heading)
  uniform float aspect;
  uniform vec2 inkFade; // ink fades away between these distances (m)
  uniform sampler2D tDepth;
  uniform sampler2D tBloom;
  uniform vec2 resolution;
  uniform float pixelRatio;
  uniform float cameraNear;
  uniform float cameraFar;
  uniform float bloomStrength;
  uniform float exposure;
  uniform float outlineStrength;
  uniform float speedBlur;
  uniform float speedLines;
  uniform float aberration;
  uniform float vignette;
  uniform float saturation;
  uniform float contrast;
  uniform float warm;
  uniform float time;
  uniform float flash;
  uniform vec3 flashColor;
  uniform vec2 focus;
  uniform float wet;
  uniform float sea; // a sea in the city (Marine Drive): what writes alpha 0 is open water, a mirror rain or shine
  uniform float lightning;
  uniform mat4 proj;
  uniform mat4 invProj;
  uniform mat4 viewMat;
  uniform mat4 camWorld;
  uniform sampler2D tNoise;
  uniform sampler2D tPortal; // (the next world through Dr. D's portal, finished: race/PortalView.js)
  uniform float portalOn;
  uniform float sharpen; // the picture's fine detail lifted a little (computers)
  uniform vec3 gradeShadow; // the shades' and the lights' own tints (a look's split tone)
  uniform vec3 gradeLight;
  varying vec2 vUv;
  #ifdef USE_AIR
  ${AIR_PARS}
  #endif

  float invZ(float d) {
    // perspective depth is affine in 1/z -> planes have zero Laplacian
    return (cameraFar - d * (cameraFar - cameraNear)) / (cameraFar * cameraNear);
  }

  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

  vec3 viewPos(vec2 uv, float d) {
    vec4 v = invProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    return v.xyz / v.w;
  }

  vec2 toUv(vec3 v) {
    vec4 c = proj * vec4(v, 1.0);
    return c.xy / c.w * 0.5 + 0.5;
  }

  bool onScreen(vec2 p) { return p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0; }

  /**
   * Wet ground is a rippled horizontal mirror. Trace the mirrored view ray
   * through the depth buffer so every light reflects below the spot where it
   * stands (not straight down the screen), then stretch the glow toward the
   * viewer the way lights streak on real wet asphalt.
   */
  vec3 wetReflection(vec2 uv, float d0, float mask, float seaPix) {
    vec3 P = viewPos(uv, d0);
    vec3 Pw = (camWorld * vec4(P, 1.0)).xyz;
    // rain-rippled water film: wobble the mirror normal, anchored in the world
    // (coarse mips blur the brush strokes into soft swells; explicit LOD
    // because this runs in a branch, where derivatives are undefined)
    vec2 np = Pw.xz * 0.16 + vec2(time * 0.04, time * 0.07);
    vec2 rip = vec2(textureLod(tNoise, np, 3.0).r, textureLod(tNoise, np.yx * 1.3 + 0.37, 3.0).r) - 0.5;
    rip += (vec2(textureLod(tNoise, np * 3.1 - time * 0.05, 2.0).r, textureLod(tNoise, np.yx * 2.7 + 0.61, 2.0).r) - 0.5) * 0.5;
    vec3 nW = normalize(vec3(rip.x * 0.07, 1.0, rip.y * 0.035));
    vec3 N = normalize(mat3(viewMat) * nW);
    vec3 V = normalize(P);
    vec3 R = reflect(V, N);
    if (dot(R, N) < 0.02) return vec3(0.0);

    float jit = hash(uv * resolution + fract(time) * 7.0);
    float dist0 = -P.z;
    float stepLen = (0.35 + dist0 * 0.012) * RAY_SCALE;
    float t = stepLen * (0.5 + jit);
    float tPrev = 0.0;
    vec2 hit = vec2(-1.0);
    bool sky = false;
    for (int i = 0; i < RAY_STEPS; i++) {
      vec3 Q = P + R * t;
      if (-Q.z < cameraNear) break;
      vec2 s = toUv(Q);
      if (!onScreen(s)) break;
      float sd = texture2D(tDepth, s).x;
      if (sd >= 0.99999 || invZ(sd) < 1.0 / 600.0) {
        // ray reached open sky, or the far skyline: reflect it
        if (i > 1) { hit = s; sky = true; }
        break;
      }
      float diff = -Q.z - 1.0 / invZ(sd);
      if (diff > 0.0 && diff < 0.6 + stepLen * 2.0) {
        // refine between the last miss and this hit
        float a = tPrev, b = t;
        for (int k = 0; k < RAY_REFINE; k++) {
          float m = 0.5 * (a + b);
          vec3 Qm = P + R * m;
          vec2 sm = toUv(Qm);
          if (-Qm.z - 1.0 / invZ(texture2D(tDepth, sm).x) > 0.0) b = m;
          else a = m;
        }
        hit = toUv(P + R * b);
        break;
      }
      tPrev = t;
      t += stepLen;
      stepLen *= RAY_GROWTH;
    }
    if (hit.x < 0.0) return vec3(0.0);

    // Fresnel: grazing wet asphalt is nearly a mirror, looking down it is not
    float cosV = clamp(dot(-V, N), 0.0, 1.0);
    float F = 0.05 + 0.95 * pow(1.0 - cosV, 5.0);
    // fade reflections that come from the edges of the frame
    float edge = smoothstep(0.0, 0.06, hit.x) * smoothstep(1.0, 0.94, hit.x) * smoothstep(1.0, 0.9, hit.y);

    // screen direction of "world up" at this pixel: sampling above the hit
    // stretches the reflection toward the viewer
    vec2 upDir = toUv(P + normalize(mat3(viewMat) * vec3(0.0, 1.0, 0.0)) * 0.5) - uv;
    upDir = normalize(vec2(upDir.x * resolution.x / resolution.y, upDir.y));
    upDir.x *= resolution.y / resolution.x;
    float streak = 0.1 * clamp(9.0 / dist0, 0.35, 1.0);

    vec3 mirror = texture2D(tScene, hit).rgb * 0.5;
    mirror += texture2D(tScene, hit + upDir * streak * 0.08).rgb * 0.3;
    mirror += texture2D(tScene, hit + upDir * streak * 0.18).rgb * 0.2;
    vec3 glow = vec3(0.0);
    float wsum = 0.0;
    for (int k = 0; k < GLOW_TAPS; k++) {
      float f = float(k) / float(GLOW_TAPS - 1);
      float o = mix(-0.12, 1.0, f) * streak;
      float w = 1.0 - f * 0.75;
      glow += texture2D(tBloom, hit + upDir * o).rgb * w;
      wsum += w;
    }
    glow /= wsum;
    vec3 refl = mirror * F * (sky ? 0.3 * (1.0 - seaPix) : 0.7) + glow * (0.35 + 1.4 * F);
    return refl * edge * mask;
  }

  vec3 aces(vec3 x) {
    const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  vec3 toSRGB(vec3 c) {
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }

  void main() {
    vec2 uv = vUv;
    vec2 dir = uv - focus;
    float r = length(dir * vec2(resolution.x / resolution.y, 1.0));

    // ---- the shutter: while it's open the world slides past the lens. Each
    // pixel smears along the way its bit of the world moved on screen since the
    // last frame: fast and long close by, nothing in the distance, nothing on
    // what moves along with the camera (the auto itself)
    vec3 col;
    float d00 = texture2D(tDepth, uv).x;
    float slide = 0.0;
    #ifdef USE_MOTION
    if (motion > 0.0) {
      vec3 vp = viewPos(uv, min(d00, 0.99999));
      vec3 wp = (camWorld * vec4(vp, 1.0)).xyz;
      vec4 prev = prevVP * vec4(wp, 1.0);
      vec2 v = (uv - (prev.xy / prev.w * 0.5 + 0.5)) * motion;
      float z0 = -vp.z;
      // (only what is inside an auto's own box rides along: the road round it and under it
      // smears with the rest, a screen-space patch round the auto left a sharp ring of road)
      float still = 0.0;
      for (int k = 0; k < MASKS; k++) {
        vec4 B = uMaskS[k];
        if (B.x <= 0.0) continue;
        vec3 dw = wp - uMask[k].xyz;
        float cH = uMask[k].w;
        vec3 q = vec3(dw.x * cH - dw.z * B.w, dw.y, dw.x * B.w + dw.z * cH) / B.xyz;
        float m = max(abs(q.x), max(abs(q.y), abs(q.z)));
        still = max(still, 1.0 - smoothstep(0.94, 1.1, m));
      }
      v *= 1.0 - still;
      float len = length(v * vec2(aspect, 1.0));
      if (len > 0.07) v *= 0.07 / len;
      slide = min(len, 0.07);
      if (slide > 0.0006) {
        float jit = hash(uv * resolution + fract(time) * 3.0);
        vec3 acc = vec3(0.0);
        float wsum = 0.0;
        for (int i = 0; i < BLUR_TAPS; i++) {
          vec2 uv2 = uv + v * ((float(i) + jit) / float(BLUR_TAPS) - 0.5);
          // (nothing nearer than this pixel smears over it: an auto stays crisp against the blurred road)
          float near2 = 1.0 / invZ(texture2D(tDepth, uv2).x);
          float w = near2 < z0 - 1.5 ? 0.0 : 1.0;
          acc += texture2D(tScene, uv2).rgb * w;
          wsum += w;
        }
        col = wsum > 0.0 ? acc / wsum : texture2D(tScene, uv).rgb;
      } else {
        col = texture2D(tScene, uv).rgb;
      }
    } else {
      col = texture2D(tScene, uv).rgb;
    }
    #else
    // ---- radial speed blur (stronger toward the edges)
    float blurAmt = speedBlur * smoothstep(0.12, 0.75, r);
    if (blurAmt > 0.0005) {
      vec3 acc = vec3(0.0);
      float wsum = 0.0;
      for (int i = 0; i < BLUR_TAPS; i++) {
        float t = float(i) / float(BLUR_TAPS - 1);
        float w = 1.0 - t * 0.6;
        acc += texture2D(tScene, uv - dir * t * blurAmt).rgb * w;
        wsum += w;
      }
      col = acc / wsum;
    } else {
      col = texture2D(tScene, uv).rgb;
    }
    #endif
    // ---- what's still in the shot a touch crisper (not what the shutter smeared); held to a share
    // of the pixel's own brightness, so no edge ever rings
    if (sharpen > 0.0 && slide < 0.002) {
      vec2 px = 1.0 / resolution;
      vec3 nb = texture2D(tScene, uv + vec2(px.x, 0.0)).rgb + texture2D(tScene, uv - vec2(px.x, 0.0)).rgb + texture2D(tScene, uv + vec2(0.0, px.y)).rgb + texture2D(tScene, uv - vec2(0.0, px.y)).rgb;
      col += clamp((col - nb * 0.25) * sharpen, -col * 0.22, col * 0.22);
    }
    #ifndef USE_MOTION
    if (aberration > 0.0005) {
      float ab = aberration * r;
      col.r = texture2D(tScene, uv - dir * ab).r * 0.7 + col.r * 0.3;
      col.b = texture2D(tScene, uv + dir * ab).b * 0.7 + col.b * 0.3;
    }
    #endif

    // ---- ink outlines from the depth buffer (comic look)
    float d0 = texture2D(tDepth, uv).x;
    if (outlineStrength > 0.0 && d0 < 1.0) {
      vec2 t = pixelRatio / resolution;
      float c0 = invZ(d0);
      float l = invZ(texture2D(tDepth, uv - vec2(t.x, 0.0)).x);
      float rr = invZ(texture2D(tDepth, uv + vec2(t.x, 0.0)).x);
      float dn = invZ(texture2D(tDepth, uv - vec2(0.0, t.y)).x);
      float up = invZ(texture2D(tDepth, uv + vec2(0.0, t.y)).x);
      float lap = abs(l + rr + dn + up - 4.0 * c0) / c0;
      float e = smoothstep(0.06, 0.22, lap);
      float dist = 1.0 / c0;
      e *= 1.0 - smoothstep(inkFade.x, inkFade.y, dist);
      // (it would stand out sharp on a blurred wall)
      e *= 1.0 - smoothstep(0.004, 0.018, slide);
      col *= 1.0 - e * outlineStrength;
    }

    // ---- wet road: mirror reflections traced through the depth buffer. Wet
    // ground writes (1 - wetness) to alpha; everything else writes 1. (Dr. D's portal's
    // window writes below 0: how much of the next world shows there, race/PortalView.js)
    float sceneA = texture2D(tScene, uv).a;
    float winVis = portalOn > 0.5 ? clamp(-sceneA, 0.0, 1.0) : 0.0;
    float wetMask = sceneA < -0.001 ? 0.0 : max((1.0 - sceneA) * wet, step(sceneA, 0.004) * sea);
    if (wetMask > 0.003 && d0 < 1.0) col += wetReflection(uv, d0, wetMask, step(sceneA, 0.004) * sea);

    // ---- the air (a phone's: with no lens pass it is drawn here): mist, the lamps' glow
    #ifdef USE_AIR
      col = airOver(col, camWorld[3].xyz, normalize(mat3(camWorld) * viewPos(uv, 0.5)), d0 > 0.99999 ? 3000.0 : 1.0 / invZ(d0));
    #endif

    // ---- bloom + the sun's shafts + exposure + tone map
    col += texture2D(tBloom, uv).rgb * bloomStrength;
    #ifdef USE_SHAFTS
      if (shaftAmount > 0.001) col += shaftColor * texture2D(tShaft, uv).r * shaftAmount;
    #endif
    // (a lightning flash: the world's own lights carry it now, World._flashLight; this is the lens's pop)
    col *= 1.0 + lightning * 0.3;
    col *= exposure;
    col = aces(col);
    col = toSRGB(col);

    // ---- grading (display space)
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(lum), col, saturation);
    col = (col - 0.5) * contrast + 0.5;
    col += vec3(warm, warm * 0.35, -warm) * smoothstep(0.35, 1.0, lum);
    col += vec3(-warm * 0.4, 0.0, warm * 0.8) * (1.0 - smoothstep(0.0, 0.45, lum));
    // (the split tone: only the dark half and the bright half, each fading out by the middle)
    col += gradeShadow * smoothstep(0.0, 0.06, lum) * (1.0 - smoothstep(0.06, 0.5, lum)) + gradeLight * smoothstep(0.45, 0.9, lum) * (1.0 - smoothstep(0.9, 1.0, lum));

    // ---- anime speed lines during boost
    if (speedLines > 0.001) {
      float ang = atan(dir.y, dir.x);
      float bins = 140.0;
      float id = floor((ang + 3.14159) / 6.28318 * bins);
      float rnd = hash(vec2(id, 7.0));
      float phase = fract(rnd * 13.0 + time * (1.2 + rnd * 1.5));
      float start = 0.32 + rnd * 0.25 + phase * 0.3;
      float band = abs(fract((ang + 3.14159) / 6.28318 * bins) - 0.5);
      float line = step(0.82, rnd) * smoothstep(0.5, 0.25, band) * smoothstep(start, start + 0.1, r);
      col = mix(col, vec3(1.0), line * speedLines * 0.55);
    }

    // ---- vignette, flash, grain
    col *= mix(1.0, smoothstep(1.15, 0.35, r), vignette);
    // (through the portal's window: the next world as its own pass finished it, graded as it is there)
    if (winVis > 0.0) col = mix(col, texture2D(tPortal, uv).rgb, winVis);
    col = mix(col, flashColor, flash);
    col += (hash(uv * resolution + fract(time) * 100.0) - 0.5) * 0.025;
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

/**
 * Edge smoothing, for the renderer without MSAA (after Timothy Lottes' FXAA):
 * find the edge through this pixel, walk along it a few steps both ways, and
 * shift the lookup across it by how near the edge's end this pixel lies. Works
 * on the finished picture, so the ink lines come out smooth too. Flat pixels
 * leave after five reads.
 */
const edgesFrag = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tPic;
  uniform vec2 texel;
  const int STEPS = 5;
  float luma(vec2 uv) { return dot(texture2D(tPic, uv).rgb, vec3(0.299, 0.587, 0.114)); }
  void main() {
    vec3 mid = texture2D(tPic, vUv).rgb;
    float m = dot(mid, vec3(0.299, 0.587, 0.114));
    float n = luma(vUv + vec2(0.0, texel.y));
    float s = luma(vUv - vec2(0.0, texel.y));
    float e = luma(vUv + vec2(texel.x, 0.0));
    float w = luma(vUv - vec2(texel.x, 0.0));
    float hi = max(m, max(max(n, s), max(e, w)));
    float lo = min(m, min(min(n, s), min(e, w)));
    float range = hi - lo;
    if (range < max(0.05, hi * 0.125)) {
      gl_FragColor = vec4(mid, 1.0);
      return;
    }
    float ne = luma(vUv + texel);
    float sw = luma(vUv - texel);
    float se = luma(vUv + vec2(texel.x, -texel.y));
    float nw = luma(vUv + vec2(-texel.x, texel.y));
    // which way the edge runs, and which side of this pixel it's on
    float across = abs(n + s - 2.0 * m) * 2.0 + abs(ne + se - 2.0 * e) + abs(nw + sw - 2.0 * w);
    float along = abs(e + w - 2.0 * m) * 2.0 + abs(ne + nw - 2.0 * n) + abs(se + sw - 2.0 * s);
    bool level = across >= along;
    float a = level ? s : w;
    float b = level ? n : e;
    float ga = abs(a - m);
    float gb = abs(b - m);
    float side = level ? texel.y : texel.x;
    float edgeLuma = 0.5 * (b + m);
    if (ga >= gb) {
      side = -side;
      edgeLuma = 0.5 * (a + m);
    }
    float enough = 0.25 * max(ga, gb);
    // walk along it, either way, to where it ends
    vec2 at = vUv + (level ? vec2(0.0, side * 0.5) : vec2(side * 0.5, 0.0));
    vec2 walk = level ? vec2(texel.x, 0.0) : vec2(0.0, texel.y);
    vec2 p1 = at - walk;
    vec2 p2 = at + walk;
    float e1 = luma(p1) - edgeLuma;
    float e2 = luma(p2) - edgeLuma;
    bool end1 = abs(e1) >= enough;
    bool end2 = abs(e2) >= enough;
    float grow = 1.5;
    for (int i = 0; i < STEPS && !(end1 && end2); i++) {
      if (!end1) {
        p1 -= walk * grow;
        e1 = luma(p1) - edgeLuma;
        end1 = abs(e1) >= enough;
      }
      if (!end2) {
        p2 += walk * grow;
        e2 = luma(p2) - edgeLuma;
        end2 = abs(e2) >= enough;
      }
      grow *= 1.5;
    }
    float d1 = level ? vUv.x - p1.x : vUv.y - p1.y;
    float d2 = level ? p2.x - vUv.x : p2.y - vUv.y;
    bool nearer1 = d1 < d2;
    // (only when the edge's end is on the far side of the luma this pixel has)
    bool good = ((nearer1 ? e1 : e2) < 0.0) != (m < edgeLuma);
    float off = good ? 0.5 - min(d1, d2) / (d1 + d2) : 0.0;
    // what's thinner than a pixel: by how far this pixel is from its neighbours' mean
    float avg = (2.0 * (n + s + e + w) + ne + se + nw + sw) / 12.0;
    float sub = clamp(abs(avg - m) / range, 0.0, 1.0);
    sub = (3.0 - 2.0 * sub) * sub * sub;
    off = max(off, sub * sub * 0.6);
    vec2 uv = vUv + (level ? vec2(0.0, off * side) : vec2(off * side, 0.0));
    gl_FragColor = vec4(texture2D(tPic, uv).rgb, 1.0);
  }
`;

/**
 * Sample counts of the composite's loops. The light set (phones and tablets)
 * traces the wet-road reflections in half the steps, each one longer, so the
 * rays still reach the far streetlights; their edges are a little rougher.
 */
const TAPS = {
  full: { RAY_STEPS: 28, RAY_REFINE: 5, RAY_GROWTH: '1.2', RAY_SCALE: '1.0', GLOW_TAPS: 7, BLUR_TAPS: 10, MASKS: 6 },
  lite: { RAY_STEPS: 14, RAY_REFINE: 4, RAY_GROWTH: '1.44', RAY_SCALE: '1.3', GLOW_TAPS: 4, BLUR_TAPS: 6, MASKS: 6 },
};
const MASKS = 6;
/** What a street lamp scatters from the haze round it, where the preset has no colour of its own for its lamps (lampHue). */
const LAMP_AIR = [1, 0.7, 0.4];

/**
 * How much of the camera work each graphics tier runs (Game._adaptQuality steps
 * down through them if the frame rate suffers; phones start at the bottom):
 *  2: everything: ambient shading, focus, motion blur, light shafts, the air;
 *  1: focus off, shading off (the two half-size passes), the rest stays;
 *  0: the plain renderer: the radial speed blur and bloom.
 */
export const TIER = { TOP: 2, MID: 1, BASE: 0 };

/** The uniforms AIR_PARS reads (PostFX._setAir). */
const airUniforms = () => ({
  uLamps: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
  lampAir: { value: new THREE.Color(0, 0, 0) },
  mist: { value: new THREE.Vector4() },
  mistColor: { value: new THREE.Color() },
  mistSun: { value: new THREE.Color() },
  mistSunDir: { value: new THREE.Vector3(0, 1, 0) },
  tAirNoise: { value: null },
});

/**
 * Custom render pipeline: HDR scene -> bloom mip chain -> composite with
 * ink outlines, speed blur/lines, ACES tone mapping and colour grading.
 *
 * lite (phones and tablets): no MSAA. Resolving a 4x multisampled HDR
 * target and its depth every frame is the heaviest memory traffic in the
 * frame for a tile-based mobile GPU. It also frees ~60 MB of GPU memory, which
 * iOS counts against the tab. A last pass over the finished picture smooths
 * the edges instead (setEdges), for ~5 MB and a few reads a pixel: without it
 * the auto, a hundred-odd pixels wide on a phone, is all stair-steps.
 */
export class PostFX {
  constructor(renderer, { lite = false, tier } = {}) {
    this.renderer = renderer;
    this.enabled = true;
    this.lite = lite;
    this.tier = tier ?? (lite ? TIER.BASE : TIER.TOP);
    this.prevVP = new THREE.Matrix4();
    this.lastCam = new THREE.Vector3();
    this.lastFwd = new THREE.Vector3();
    this.hadFrame = false;
    this.masks = Array.from({ length: MASKS }, () => new THREE.Vector4());
    this.maskS = Array.from({ length: MASKS }, () => new THREE.Vector4());
    this._vp = new THREE.Matrix4();
    this.rtScene = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      samples: lite ? 0 : 4,
      depthBuffer: true,
    });
    this.rtScene.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType);
    this.mips = [];
    for (let i = 0; i < 5; i++) {
      this.mips.push(
        new THREE.WebGLRenderTarget(4, 4, {
          type: THREE.HalfFloatType,
          depthBuffer: false,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
        })
      );
    }
    this.downMat = new THREE.ShaderMaterial({
      uniforms: {
        src: { value: null },
        texel: { value: new THREE.Vector2() },
        threshold: { value: 1.0 },
        knee: { value: 0.5 },
        prefilter: { value: false },
      },
      vertexShader: quadVert,
      fragmentShader: downFrag,
      depthTest: false,
      depthWrite: false,
    });
    this.upMat = new THREE.ShaderMaterial({
      uniforms: { src: { value: null }, texel: { value: new THREE.Vector2() } },
      vertexShader: quadVert,
      fragmentShader: upFrag,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    });
    this.params = {
      bloomStrength: 0.55,
      threshold: 1.0,
      exposure: 1.0,
      outlineStrength: 0.6,
      speedBlur: 0,
      speedLines: 0,
      aberration: 0,
      vignette: 0.35,
      saturation: 1.1,
      contrast: 1.05,
      warm: 0.03,
      flash: 0,
      flashColor: new THREE.Color(1, 1, 1),
      wet: 0,
      sea: 0,
      lightning: 0,
      focus: new THREE.Vector2(0.5, 0.55),
      // the camera: where it's focused (m), how far the world has gone soft, the air, the sun
      focusFar: 60,
      focusRange: 340,
      dof: 0.6,
      dofScale: 1, // (how much of it this view wants: see Game)
      ao: 0.75,
      hazeDensity: 0,
      hazeColor: new THREE.Color(0.8, 0.85, 0.9),
      hazeSun: new THREE.Color(1, 0.9, 0.7),
      sunDir: new THREE.Vector3(0, 1, 0),
      sunColor: new THREE.Color(1, 0.95, 0.8),
      shafts: 0,
      // s: how long the shutter stays open (1/100 hardly showed: the user asked for a blur that
      // reacts to the auto's motion, 2026-12-04; 1/45 smeared the walls beside the road past reading)
      shutter: 1 / 55,
      // the air near the ground (world/roadLight.js AIR_PARS): the street lamps nearest (the world's
      // own list), how thick their glow; the mist: how thick, how high (m), the road's height, its colour
      lamps: Array.from({ length: 8 }, () => new THREE.Vector4()),
      lampAir: 0,
      lampHue: null,
      mist: 0,
      mistTop: 6,
      mistBase: 0,
      mistColor: new THREE.Color(0.8, 0.85, 0.9),
      sharpen: 0,
      gradeShadow: new THREE.Vector3(),
      gradeLight: new THREE.Vector3(),
      motionBlur: 1, // Settings → Motion blur: 0 off (Game._applyBlur)
    };
    this._buildCameraPasses();
    this.compMat = new THREE.ShaderMaterial({
      defines: { ...TAPS[lite ? 'lite' : 'full'], LAMPS_N: lite ? LAMPS.lite : LAMPS.full, ...(this.lensMat ? {} : { USE_AIR: 1 }), ...(this.tier >= TIER.MID || !lite ? { USE_MOTION: 1 } : {}), ...(this.tier >= TIER.MID ? { USE_SHAFTS: 1 } : {}) },
      uniforms: {
        tScene: { value: this.rtScene.texture },
        tDepth: { value: this.rtScene.depthTexture },
        tBloom: { value: this.mips[0].texture },
        resolution: { value: new THREE.Vector2(1, 1) },
        pixelRatio: { value: 1 },
        cameraNear: { value: 0.3 },
        cameraFar: { value: 2000 },
        bloomStrength: { value: 0.5 },
        exposure: { value: 1 },
        outlineStrength: { value: 0.6 },
        speedBlur: { value: 0 },
        speedLines: { value: 0 },
        aberration: { value: 0 },
        vignette: { value: 0.35 },
        saturation: { value: 1.1 },
        contrast: { value: 1.05 },
        warm: { value: 0.03 },
        time: { value: 0 },
        flash: { value: 0 },
        flashColor: { value: new THREE.Color(1, 1, 1) },
        focus: { value: new THREE.Vector2(0.5, 0.55) },
        wet: { value: 0 },
        sea: { value: 0 },
        lightning: { value: 0 },
        proj: { value: new THREE.Matrix4() },
        invProj: { value: new THREE.Matrix4() },
        viewMat: { value: new THREE.Matrix4() },
        camWorld: { value: new THREE.Matrix4() },
        tNoise: { value: null },
        tShaft: { value: this.rtShaft?.texture ?? null },
        shaftAmount: { value: 0 },
        shaftColor: { value: new THREE.Color() },
        motion: { value: 0 },
        prevVP: { value: new THREE.Matrix4() },
        uMask: { value: this.masks },
        uMaskS: { value: this.maskS },
        aspect: { value: 1 },
        inkFade: { value: new THREE.Vector2(40, 160) },
        tPortal: { value: null },
        portalOn: { value: 0 },
        sharpen: { value: 0 },
        gradeShadow: { value: new THREE.Vector3() },
        gradeLight: { value: new THREE.Vector3() },
        ...airUniforms(),
      },
      vertexShader: quadVert,
      fragmentShader: compositeFrag,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.downMat);
    this.time = 0;
    this.noiseTexture = null; // tiling greyscale noise for the wet-road ripples
    this.edges = false;
    this.edgesMat = new THREE.ShaderMaterial({
      uniforms: { tPic: { value: null }, texel: { value: new THREE.Vector2() } },
      vertexShader: quadVert,
      fragmentShader: edgesFrag,
      depthTest: false,
      depthWrite: false,
    });
    this.setEdges(lite);
  }

  /**
   * The last pass that smooths edges (the light renderer). It stays on however
   * slow the phone: it's a sliver of the frame, resolution is the lever that
   * pays, and at a lower resolution the edges need it all the more.
   */
  setEdges(on) {
    if (on === this.edges) return;
    this.edges = on;
    if (on) {
      const { width, height } = this.rtScene;
      this.rtPicture = new THREE.WebGLRenderTarget(width, height, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
      this.edgesMat.uniforms.tPic.value = this.rtPicture.texture;
      this.edgesMat.uniforms.texel.value.set(1 / width, 1 / height);
    } else {
      this.rtPicture.dispose();
      this.rtPicture = null;
    }
  }

  /** The half-size passes and the lens pass. Only when this tier can use them. */
  _buildCameraPasses() {
    const color = (type = THREE.HalfFloatType) => new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const depthUniforms = () => ({
      tDepth: { value: this.rtScene.depthTexture },
      cameraNear: { value: 0.3 },
      cameraFar: { value: 2000 },
      invProj: { value: new THREE.Matrix4() },
    });
    const pass = (fragmentShader, uniforms, defines = {}) => new THREE.ShaderMaterial({ uniforms, defines, vertexShader: quadVert, fragmentShader, depthTest: false, depthWrite: false });
    if (this.tier < TIER.MID) {
      this.lensMat = null;
      return;
    }
    this.rtLit = color();
    this.rtShaft = new THREE.WebGLRenderTarget(4, 4, { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.shaftMat = pass(shaftFrag, { tDepth: { value: this.rtScene.depthTexture }, sunUv: { value: new THREE.Vector2() }, aspect: { value: 1 } });
    const top = this.tier >= TIER.TOP;
    if (top) {
      this.rtAO = color(THREE.UnsignedByteType);
      this.rtAO2 = color(THREE.UnsignedByteType);
      this.rtDofA = color();
      this.rtDofB = color();
      this.aoMat = pass(aoFrag, { ...depthUniforms(), texel: { value: new THREE.Vector2() }, pxPerMetre: { value: 500 } }, { AO_TAPS: 10 });
      this.aoBlurMat = pass(aoBlurFrag, { ...depthUniforms(), tAO: { value: this.rtAO.texture }, texel: { value: new THREE.Vector2() } });
      this.dofDownMat = pass(dofDownFrag, { ...depthUniforms(), tSrc: { value: this.rtScene.texture }, texel: { value: new THREE.Vector2() }, focus: { value: new THREE.Vector3() } });
      this.dofQuarterMat = pass(dofQuarterFrag, { tSrc: { value: this.rtDofA.texture }, texel: { value: new THREE.Vector2() } });
    }
    this.lensMat = pass(
      lensFrag,
      {
        ...depthUniforms(),
        tSrc: { value: this.rtScene.texture },
        tAO: { value: top ? this.rtAO2.texture : null },
        tDofA: { value: top ? this.rtDofA.texture : null },
        tDofB: { value: top ? this.rtDofB.texture : null },
        texelA: { value: new THREE.Vector2() },
        texelB: { value: new THREE.Vector2() },
        aoAmount: { value: 0.75 },
        camWorld: { value: new THREE.Matrix4() },
        sunDir: { value: new THREE.Vector3() },
        hazeColor: { value: new THREE.Color() },
        hazeSun: { value: new THREE.Color() },
        hazeDensity: { value: 0 },
        focus: { value: new THREE.Vector3() },
        uMask: { value: this.masks },
        uMaskS: { value: this.maskS },
        ...airUniforms(),
      },
      { LAMPS_N: this.lite ? LAMPS.lite : LAMPS.full, ...(top ? { USE_AO: 1, USE_DOF: 1, MASKS } : {}) }
    );
  }

  /**
   * Things moving along with the camera (the player's auto, those racing beside
   * it): no motion blur on them. list: [{ x, y, z, h, hw, hh, hl }]: each one's box,
   * its middle in the world, its heading and its half width, height and length.
   */
  /** Whether the shutter's motion blur is drawn (every tier on a computer; MID and up on a phone). */
  get motionOn() {
    return !!this.compMat.defines.USE_MOTION;
  }

  /** Whether anything uses the vehicles' boxes: the motion blur (none on them) or the ambient shading (none on them either). */
  get ridersWanted() {
    return this.motionOn || !!this.lensMat?.defines.USE_AO;
  }

  setCameraRiders(list, camera) {
    if (!this.ridersWanted) return;
    for (let k = 0; k < MASKS; k++) {
      const o = list[k];
      if (!o) {
        this.maskS[k].set(0, 0, 0, 0);
        continue;
      }
      this.masks[k].set(o.x, o.y, o.z, Math.cos(o.h));
      this.maskS[k].set(o.hw, o.hh, o.hl, Math.sin(o.h));
    }
  }

  /** Quality tier (TIER): rebuilds what that tier needs. */
  setTier(tier) {
    if (tier === this.tier) return;
    const size = this.size;
    for (const rt of [this.rtLit, this.rtShaft, this.rtAO, this.rtAO2, this.rtDofA, this.rtDofB]) rt?.dispose();
    for (const m of [this.lensMat, this.shaftMat, this.aoMat, this.aoBlurMat, this.dofDownMat, this.dofQuarterMat]) m?.dispose();
    this.rtLit = this.rtShaft = this.rtAO = this.rtAO2 = this.rtDofA = this.rtDofB = null;
    this.lensMat = this.shaftMat = this.aoMat = this.aoBlurMat = this.dofDownMat = this.dofQuarterMat = null;
    this.tier = tier;
    this._buildCameraPasses();
    const defines = this.compMat.defines;
    delete defines.USE_MOTION;
    delete defines.USE_SHAFTS;
    delete defines.USE_AIR;
    if (!this.lensMat) defines.USE_AIR = 1;
    // (a computer keeps its motion blur at every tier, ~0.1 ms: a slow track that stepped down to
    // BASE lost it, the user's "motion blur should be there in all tracks"; phones have their speed blur)
    if (tier >= TIER.MID) Object.assign(defines, { USE_SHAFTS: 1 });
    if (tier >= TIER.MID || !this.lite) Object.assign(defines, { USE_MOTION: 1 });
    this.compMat.uniforms.tShaft.value = this.rtShaft?.texture ?? null;
    this.compMat.needsUpdate = true;
    if (size) this.setSize(...size);
  }

  /** How many samples a pixel the scene's edges are smoothed with (4; 2 on a fast screen that can't keep up: core/fastScreen.js). */
  setSamples(n) {
    if (this.rtScene.samples === n) return;
    this.rtScene.samples = n;
    this.rtScene.dispose(); // (built again as it is next drawn into)
  }

  setSize(w, h, pixelRatio) {
    const W = Math.max(1, Math.floor(w * pixelRatio));
    const H = Math.max(1, Math.floor(h * pixelRatio));
    this.rtScene.setSize(W, H);
    let mw = W;
    let mh = H;
    for (const m of this.mips) {
      mw = Math.max(1, mw >> 1);
      mh = Math.max(1, mh >> 1);
      m.setSize(mw, mh);
    }
    this.compMat.uniforms.resolution.value.set(W, H);
    // (ink lines a thinner share of what's on screen: the phone's auto has few pixels to spare)
    this.compMat.uniforms.pixelRatio.value = this.lite ? 1 : Math.max(1, pixelRatio);
    if (this.rtPicture) {
      this.rtPicture.setSize(W, H);
      this.edgesMat.uniforms.texel.value.set(1 / W, 1 / H);
    }
    this.compMat.uniforms.aspect.value = W / H;
    this.size = [w, h, pixelRatio];
    const half = [Math.max(1, W >> 1), Math.max(1, H >> 1)];
    this.rtLit?.setSize(W, H);
    this.rtShaft?.setSize(Math.max(1, W >> 2), Math.max(1, H >> 2));
    const quarter = [Math.max(1, W >> 2), Math.max(1, H >> 2)];
    for (const rt of [this.rtAO, this.rtAO2, this.rtDofA]) rt?.setSize(half[0], half[1]);
    this.rtDofB?.setSize(quarter[0], quarter[1]);
    this.aoMat?.uniforms.texel.value.set(1 / half[0], 1 / half[1]);
    this.aoBlurMat?.uniforms.texel.value.set(1 / half[0], 1 / half[1]);
    this.dofDownMat?.uniforms.texel.value.set(1 / W, 1 / H);
    this.dofQuarterMat?.uniforms.texel.value.set(1 / half[0], 1 / half[1]);
    if (this.lensMat) {
      this.lensMat.uniforms.texelA.value.set(1 / half[0], 1 / half[1]);
      this.lensMat.uniforms.texelB.value.set(1 / quarter[0], 1 / quarter[1]);
    }
  }

  /** The mist and the lamps' glow (AIR_PARS), for whichever pass draws them. */
  _setAir(u) {
    const p = this.params;
    u.uLamps.value = p.lamps;
    u.lampAir.value.setRGB(...(p.lampHue || LAMP_AIR)).multiplyScalar(p.lamps.some((l) => l.w > 0) ? p.lampAir : 0);
    // (its patches drift on a light wind; a whole number of the noise's tiles, so it never jumps)
    u.mist.value.set(p.mist, 1 / Math.max(1, p.mistTop), p.mistBase, (this.time * 0.004) % 10);
    u.mistColor.value.copy(p.mistColor);
    u.mistSun.value.copy(p.hazeSun);
    u.mistSunDir.value.copy(p.sunDir);
    u.tAirNoise.value = this.noiseTexture;
  }

  /** The camera's own passes, between the scene and the bloom. */
  _renderCamera(camera) {
    const r = this.renderer;
    const q = this.quad;
    const p = this.params;
    const setDepth = (u) => {
      u.cameraNear.value = camera.near;
      u.cameraFar.value = camera.far;
      u.invProj.value.copy(camera.projectionMatrixInverse);
    };
    const run = (mat, target) => {
      q.material = mat;
      r.setRenderTarget(target);
      q.render(r);
    };
    if (this.tier >= TIER.TOP) {
      setDepth(this.aoMat.uniforms);
      setDepth(this.aoBlurMat.uniforms);
      setDepth(this.dofDownMat.uniforms);
      // px per metre at one metre: half the half-size picture's height over tan(fov/2)
      this.aoMat.uniforms.pxPerMetre.value = (this.rtAO.height * 0.5) / Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
      run(this.aoMat, this.rtAO);
      run(this.aoBlurMat, this.rtAO2);
      this.dofDownMat.uniforms.focus.value.set(p.focusFar, p.focusFar + p.focusRange, p.dof * p.dofScale);
      run(this.dofDownMat, this.rtDofA);
      run(this.dofQuarterMat, this.rtDofB);
    }
    const lu = this.lensMat.uniforms;
    setDepth(lu);
    lu.aoAmount.value = p.ao;
    lu.camWorld.value.copy(camera.matrixWorld);
    lu.sunDir.value.copy(p.sunDir);
    lu.hazeColor.value.copy(p.hazeColor);
    lu.hazeSun.value.copy(p.hazeSun);
    lu.hazeDensity.value = p.hazeDensity;
    lu.focus.value.set(p.focusFar, p.focusFar + p.focusRange, p.dof * p.dofScale);
    this._setAir(lu);
    run(this.lensMat, this.rtLit);
    // the shafts: only with the sun in or near the picture
    const cu = this.compMat.uniforms;
    cu.shaftAmount.value = 0;
    if (p.shafts > 0) {
      const sun = _tmp.copy(camera.position).addScaledVector(p.sunDir, 1000).project(camera);
      const facing = -p.sunDir.dot(_tmp2.setFromMatrixColumn(camera.matrixWorld, 2));
      if (facing > 0.1) {
        this.shaftMat.uniforms.sunUv.value.set(sun.x * 0.5 + 0.5, sun.y * 0.5 + 0.5);
        this.shaftMat.uniforms.aspect.value = camera.aspect;
        run(this.shaftMat, this.rtShaft);
        const on = Math.abs(sun.x) < 2.2 && Math.abs(sun.y) < 2.2 ? 1 - Math.max(0, Math.max(Math.abs(sun.x), Math.abs(sun.y)) - 1) / 1.2 : 0;
        cu.shaftAmount.value = p.shafts * on * THREE.MathUtils.smoothstep(facing, 0.1, 0.6);
        cu.shaftColor.value.copy(p.sunColor);
      }
    }
  }

  /**
   * The motion blur's memory: how far this frame's view is from the last, in shutter times. Every
   * frame at every tier that draws it (motionOn). It was once part of the camera's passes, which
   * the lowest tier goes without: a computer that had stepped down to it smeared the whole picture,
   * the home page's too, against the one view it had last kept, until the page was loaded again
   * (the user, 2026-12-29).
   */
  _motion(camera, dt) {
    const p = this.params;
    const cu = this.compMat.uniforms;
    this._vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const fwd = _tmp2.setFromMatrixColumn(camera.matrixWorld, 2);
    // (a cut to another shot, or the very first frame: no streak across the screen)
    const cut = !this.hadFrame || camera.position.distanceTo(this.lastCam) > 18 || fwd.dot(this.lastFwd) < 0.8;
    cu.motion.value = cut || dt <= 0 || !p.motionBlur ? 0 : Math.min((p.shutter * p.motionBlur * (1 + p.speedBlur * 7)) / Math.max(dt, 1 / 240), 5);
    cu.prevVP.value.copy(this.prevVP);
    this.prevVP.copy(this._vp);
    this.lastCam.copy(camera.position);
    this.lastFwd.copy(fwd);
    this.hadFrame = true;
  }

  /**
   * Compile the scene's shaders in the background (parallel shader compile).
   * three.js keys programs on the render target (colour space, tone mapping),
   * and the scene is drawn into rtScene, so it must be compiled against that:
   * programs compiled for the screen would never be used.
   */
  compileAsync(scene, camera) {
    const r = this.renderer;
    const prev = r.getRenderTarget();
    r.setRenderTarget(this.enabled ? this.rtScene : null);
    const done = r.compileAsync(scene, camera); // compiles synchronously, then waits for the driver
    r.setRenderTarget(prev);
    return done;
  }

  /**
   * Where the frame just drawn shows open sky, nothing nearer than `far` m: a coarse mask (row 0 at
   * the bottom, red 255 = open), read back without stalling the frame. Lightning aims its bolts
   * into the gaps. Null when there's no depth to read (post off).
   */
  skyMask(camera, far = 1000, w = 64, h = 36) {
    const r = this.renderer;
    if (!this.enabled || !r.readRenderTargetPixelsAsync) return null;
    if (this.rtMask?.width !== w || this.rtMask?.height !== h) {
      this.rtMask?.dispose();
      this.rtMask = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
      this.maskMat ??= new THREE.ShaderMaterial({
        uniforms: { tDepth: { value: this.rtScene.depthTexture }, cameraNear: { value: 0.3 }, cameraFar: { value: 2000 }, far: { value: far }, cell: { value: new THREE.Vector2() } },
        vertexShader: quadVert,
        fragmentShader: skyMaskFrag,
        depthTest: false,
        depthWrite: false,
      });
    }
    const u = this.maskMat.uniforms;
    u.cameraNear.value = camera.near;
    u.cameraFar.value = camera.far;
    u.far.value = far;
    u.cell.value.set(1 / w, 1 / h);
    const prev = r.getRenderTarget();
    const mat = this.quad.material;
    this.quad.material = this.maskMat;
    r.setRenderTarget(this.rtMask);
    this.quad.render(r);
    r.setRenderTarget(prev);
    this.quad.material = mat;
    const buf = new Uint8Array(w * h * 4);
    return r.readRenderTargetPixelsAsync(this.rtMask, 0, 0, w, h, buf).then(() => ({ mask: buf, w, h }));
  }

  /**
   * The next world through Dr. D's portal (race/PortalView.js: its own pass, finished), mixed
   * into the next frame where the portal's window shows (or none: null).
   */
  setPortal(tex) {
    this.compMat.uniforms.tPortal.value = tex;
    this.compMat.uniforms.portalOn.value = tex ? 1 : 0;
  }

  /** The motion blur's memory of the last frame (saveView, loadView: a second view's own, PortalView). */
  saveView(into = {}) {
    (into.prevVP ||= new THREE.Matrix4()).copy(this.prevVP);
    (into.lastCam ||= new THREE.Vector3()).copy(this.lastCam);
    (into.lastFwd ||= new THREE.Vector3()).copy(this.lastFwd);
    into.hadFrame = this.hadFrame;
    return into;
  }

  loadView(v) {
    if (!v?.prevVP) {
      this.hadFrame = false;
      return;
    }
    this.prevVP.copy(v.prevVP);
    this.lastCam.copy(v.lastCam);
    this.lastFwd.copy(v.lastFwd);
    this.hadFrame = v.hadFrame;
  }

  /**
   * opts (a second view, PortalView's): target, where the finished picture goes (not the
   * screen); rect, the part of the picture wanted ({ x, y, w, h } in pixels: only that drawn
   * and finished); the clock isn't moved on by it.
   */
  render(scene, camera, dt, opts = null) {
    const r = this.renderer;
    if (!opts) this.time += dt;
    if (!this.enabled) {
      r.setRenderTarget(opts?.target ?? null);
      r.render(scene, camera);
      return;
    }
    const cut = opts?.rect ? [this.rtScene, this.rtLit, this.rtPicture, opts.target].filter(Boolean) : null;
    if (cut) {
      for (const rt of cut) {
        rt.scissor.set(opts.rect.x, opts.rect.y, opts.rect.w, opts.rect.h);
        rt.scissorTest = true;
      }
    }
    try {
      this._render(scene, camera, dt, opts?.target ?? null);
    } finally {
      if (cut) for (const rt of cut) rt.scissorTest = false;
    }
  }

  _render(scene, camera, dt, out) {
    const r = this.renderer;
    r.setRenderTarget(this.rtScene);
    r.clear();
    r.render(scene, camera);
    const q = this.quad;
    if (this.lensMat) this._renderCamera(camera);
    if (this.motionOn) this._motion(camera, dt);
    // (a crisp ink line on a soft wall gives the lens blur away: only the TOP tier has any)
    const soft = this.tier >= TIER.TOP ? this.params.focusFar : Infinity;
    this.compMat.uniforms.inkFade.value.set(Math.min(40, soft), Math.min(160, soft + 70));
    this.compMat.uniforms.tScene.value = this.lensMat ? this.rtLit.texture : this.rtScene.texture;

    // bloom: prefilter + downsample chain
    q.material = this.downMat;
    let src = this.rtScene.texture;
    let sw = this.rtScene.width;
    let sh = this.rtScene.height;
    for (let i = 0; i < this.mips.length; i++) {
      const u = this.downMat.uniforms;
      u.src.value = src;
      u.texel.value.set(1 / sw, 1 / sh);
      u.prefilter.value = i === 0;
      u.threshold.value = this.params.threshold;
      r.setRenderTarget(this.mips[i]);
      q.render(r);
      src = this.mips[i].texture;
      sw = this.mips[i].width;
      sh = this.mips[i].height;
    }
    // upsample, accumulating into the larger mip
    q.material = this.upMat;
    const autoClear = r.autoClear;
    r.autoClear = false;
    for (let i = this.mips.length - 1; i > 0; i--) {
      const u = this.upMat.uniforms;
      u.src.value = this.mips[i].texture;
      u.texel.value.set(1 / this.mips[i].width, 1 / this.mips[i].height);
      r.setRenderTarget(this.mips[i - 1]);
      q.render(r);
    }
    r.autoClear = autoClear;

    // composite
    const cu = this.compMat.uniforms;
    const p = this.params;
    cu.cameraNear.value = camera.near;
    cu.cameraFar.value = camera.far;
    cu.bloomStrength.value = p.bloomStrength;
    cu.exposure.value = p.exposure;
    cu.outlineStrength.value = p.outlineStrength;
    cu.speedBlur.value = p.speedBlur * p.motionBlur;
    cu.speedLines.value = p.speedLines;
    cu.aberration.value = p.aberration;
    cu.vignette.value = p.vignette;
    cu.saturation.value = p.saturation;
    cu.contrast.value = p.contrast;
    cu.warm.value = p.warm;
    cu.flash.value = p.flash;
    cu.flashColor.value.copy(p.flashColor);
    cu.wet.value = p.wet;
    cu.sea.value = p.sea;
    cu.lightning.value = p.lightning;
    cu.proj.value.copy(camera.projectionMatrix);
    cu.invProj.value.copy(camera.projectionMatrixInverse);
    cu.viewMat.value.copy(camera.matrixWorldInverse);
    cu.camWorld.value.copy(camera.matrixWorld);
    cu.tNoise.value = this.noiseTexture;
    cu.focus.value.copy(p.focus);
    cu.sharpen.value = p.sharpen;
    cu.gradeShadow.value.copy(p.gradeShadow);
    cu.gradeLight.value.copy(p.gradeLight);
    if (!this.lensMat) this._setAir(cu);
    cu.time.value = this.time;
    q.material = this.compMat;
    r.setRenderTarget(this.rtPicture ?? out);
    q.render(r);
    if (this.rtPicture) {
      q.material = this.edgesMat;
      r.setRenderTarget(out);
      q.render(r);
    }
  }
}

const _tmp = new THREE.Vector3();
const _tmp2 = new THREE.Vector3();
