import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const quadVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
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

const compositeFrag = /* glsl */ `
  uniform sampler2D tScene;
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
  uniform float lightning;
  uniform mat4 proj;
  uniform mat4 invProj;
  uniform mat4 viewMat;
  uniform mat4 camWorld;
  uniform sampler2D tNoise;
  varying vec2 vUv;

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
  vec3 wetReflection(vec2 uv, float d0, float mask) {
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
      if (sd >= 0.99999) {
        // ray reached open sky: reflect it (skyline silhouettes included)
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
    vec3 refl = mirror * F * (sky ? 0.3 : 0.7) + glow * (0.35 + 1.4 * F);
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

    // ---- radial speed blur (stronger toward the edges)
    vec3 col;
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
    if (aberration > 0.0005) {
      float ab = aberration * r;
      col.r = texture2D(tScene, uv - dir * ab).r * 0.7 + col.r * 0.3;
      col.b = texture2D(tScene, uv + dir * ab).b * 0.7 + col.b * 0.3;
    }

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
      e *= 1.0 - smoothstep(40.0, 160.0, dist);
      col *= 1.0 - e * outlineStrength;
    }

    // ---- wet road: mirror reflections traced through the depth buffer. Wet
    // ground writes (1 - wetness) to alpha; everything else writes 1.
    float wetMask = (1.0 - texture2D(tScene, uv).a) * wet;
    if (wetMask > 0.003 && d0 < 1.0) col += wetReflection(uv, d0, wetMask);

    // ---- bloom + exposure + tone map
    col += texture2D(tBloom, uv).rgb * bloomStrength;
    col *= 1.0 + lightning * 1.6;
    col *= exposure;
    col = aces(col);
    col = toSRGB(col);

    // ---- grading (display space)
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(lum), col, saturation);
    col = (col - 0.5) * contrast + 0.5;
    col += vec3(warm, warm * 0.35, -warm) * smoothstep(0.35, 1.0, lum);
    col += vec3(-warm * 0.4, 0.0, warm * 0.8) * (1.0 - smoothstep(0.0, 0.45, lum));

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
    col = mix(col, flashColor, flash);
    col += (hash(uv * resolution + fract(time) * 100.0) - 0.5) * 0.025;
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

/**
 * Sample counts of the composite's loops. The light set (phones and tablets)
 * traces the wet-road reflections in half the steps, each one longer, so the
 * rays still reach the far streetlights; their edges are a little rougher.
 */
const TAPS = {
  full: { RAY_STEPS: 28, RAY_REFINE: 5, RAY_GROWTH: '1.2', RAY_SCALE: '1.0', GLOW_TAPS: 7, BLUR_TAPS: 10 },
  lite: { RAY_STEPS: 14, RAY_REFINE: 4, RAY_GROWTH: '1.44', RAY_SCALE: '1.3', GLOW_TAPS: 4, BLUR_TAPS: 6 },
};

/**
 * Custom render pipeline: HDR scene -> bloom mip chain -> composite with
 * ink outlines, speed blur/lines, ACES tone mapping and colour grading.
 *
 * lite (phones and tablets): no MSAA. Resolving a 4x multisampled HDR
 * target and its depth every frame is the heaviest memory traffic in the
 * frame for a tile-based mobile GPU, and on a 2x-density screen the jaggies
 * it removes are hard to see. It also frees ~60 MB of GPU memory, which iOS
 * counts against the tab.
 */
export class PostFX {
  constructor(renderer, { lite = false } = {}) {
    this.renderer = renderer;
    this.enabled = true;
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
      lightning: 0,
      focus: new THREE.Vector2(0.5, 0.55),
    };
    this.compMat = new THREE.ShaderMaterial({
      defines: TAPS[lite ? 'lite' : 'full'],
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
        lightning: { value: 0 },
        proj: { value: new THREE.Matrix4() },
        invProj: { value: new THREE.Matrix4() },
        viewMat: { value: new THREE.Matrix4() },
        camWorld: { value: new THREE.Matrix4() },
        tNoise: { value: null },
      },
      vertexShader: quadVert,
      fragmentShader: compositeFrag,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.downMat);
    this.time = 0;
    this.noiseTexture = null; // tiling greyscale noise for the wet-road ripples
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
    this.compMat.uniforms.pixelRatio.value = Math.max(1, pixelRatio);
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

  render(scene, camera, dt) {
    const r = this.renderer;
    this.time += dt;
    if (!this.enabled) {
      r.setRenderTarget(null);
      r.render(scene, camera);
      return;
    }
    r.setRenderTarget(this.rtScene);
    r.clear();
    r.render(scene, camera);

    // bloom: prefilter + downsample chain
    const q = this.quad;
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
    cu.speedBlur.value = p.speedBlur;
    cu.speedLines.value = p.speedLines;
    cu.aberration.value = p.aberration;
    cu.vignette.value = p.vignette;
    cu.saturation.value = p.saturation;
    cu.contrast.value = p.contrast;
    cu.warm.value = p.warm;
    cu.flash.value = p.flash;
    cu.flashColor.value.copy(p.flashColor);
    cu.wet.value = p.wet;
    cu.lightning.value = p.lightning;
    cu.proj.value.copy(camera.projectionMatrix);
    cu.invProj.value.copy(camera.projectionMatrixInverse);
    cu.viewMat.value.copy(camera.matrixWorldInverse);
    cu.camWorld.value.copy(camera.matrixWorld);
    cu.tNoise.value = this.noiseTexture;
    cu.focus.value.copy(p.focus);
    cu.time.value = this.time;
    q.material = this.compMat;
    r.setRenderTarget(null);
    q.render(r);
  }
}
