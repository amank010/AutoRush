import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { makeCanvas, canvasTexture, mulberry32 } from './textures.js';
import { WORLD_FX, IRR_W, IRR_H } from './materials.js';

const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww; // always at the far plane
  }
`;

/**
 * The dome, painted into a texture a bit at a time (it drifts too slowly to
 * need more): a gradient of air, the glow round the sun, and clouds with depth.
 * Heaps of cumulus lit by marching towards the sun (thick parts go grey-blue
 * underneath, thin edges light up); a high thin veil of streaks over them. Being
 * a texture read back smoothed, it's soft by nature, and no phone has to work
 * out thirty noises a pixel across half the screen.
 */
const domeFrag = /* glsl */ `
  uniform vec3 top, mid, horizon, ground, sunColor, sunDir, cloudColor, cloudShade;
  uniform float time, cloudAmount, overcast, cumulus, cloudCover;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(1.7, 9.2); a *= 0.5; }
    return v;
  }
  float fbm3(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(1.7, 9.2); a *= 0.5; }
    return v;
  }
  // how much cloud there is at p, 0 up (a little domain warp keeps the shapes from looking like noise)
  float shapeAt(vec2 p, float cover) {
    vec2 w = vec2(fbm3(p * 1.7 + 3.1), fbm3(p * 1.7 - 5.7)) - 0.5;
    return fbm(p + w * 0.42) - cover;
  }

  void main() {
    float az = (vUv.x - 0.5) * 6.2831853;
    float alt = -0.12 + 1.6908 * pow(vUv.y, 1.6);
    vec3 d = vec3(sin(az) * cos(alt), sin(alt), cos(az) * cos(alt));
    float h = d.y;

    // the air: bands low enough that the whole gradient reads from a race camera
    vec3 col = mix(horizon, mid, smoothstep(-0.02, 0.2, h));
    col = mix(col, top, smoothstep(0.12, 0.62, h));
    col = mix(ground, col, smoothstep(-0.08, 0.0, h));
    float sd = max(dot(d, sunDir), 0.0);
    // light scattered round the sun, warm along the horizon
    float lowSun = 1.0 - smoothstep(0.0, 0.55, h);
    col += sunColor * (pow(sd, 5.0) * 0.12 * lowSun + pow(sd, 18.0) * 0.12 + pow(sd, 90.0) * 0.3) * (1.0 - overcast * 0.8);

    // painterly streaks: stretched noise on the dome, a thin veil high up
    vec2 uv = d.xz / (h + 0.18);
    uv *= vec2(0.9, 2.4);
    float n = fbm(uv * 0.9 + vec2(time * 0.004, 0.0));
    float n2 = fbm(uv * 2.3 - vec2(time * 0.006, 3.0));
    float cl = smoothstep(0.46, 0.82, n * 0.75 + n2 * 0.35);
    cl *= smoothstep(0.02, 0.14, h) * (1.0 - smoothstep(0.45, 0.85, h));
    cl *= 1.0 - cumulus * 0.72;
    float lit = pow(sd, 3.0) * 0.8 + 0.25 + (1.0 - smoothstep(0.0, 0.35, h)) * 0.3;
    vec3 cc = mix(cloudShade, cloudColor, clamp(lit + (n2 - 0.5) * 0.6, 0.0, 1.0));
    // monsoon: a rolling grey deck over the whole dome
    cl = max(cl * cloudAmount, overcast * smoothstep(-0.05, 0.08, h) * (0.55 + 0.45 * smoothstep(0.3, 0.8, n)));
    col = mix(col, cc, cl);

    // fair-weather cumulus: rounded heaps projected on a layer, so they're big overhead and small at the horizon
    if (cumulus > 0.0 && h > -0.01) {
      vec2 cu = d.xz / (h + 0.08) * 0.34 + vec2(time * 0.0035, time * 0.001);
      float cover = cloudCover;
      float shape = shapeAt(cu, cover);
      float dens = smoothstep(0.0, 0.2, shape);
      if (dens > 0.001) {
        // light: how much cloud lies between here and the sun, a few steps along the layer
        vec2 toSun = normalize(sunDir.xz + vec2(1e-4)) * (0.07 + sunDir.y * 0.03);
        float acc = 0.0;
        for (int i = 1; i <= 5; i++) acc += max(0.0, shapeAt(cu + toSun * float(i), cover)) * (1.0 + float(i) * 0.15);
        float T = exp(-acc * 3.6);
        // thick parts dark from below, thin wisps lit through
        float thick = smoothstep(0.02, 0.34, shape);
        vec3 lit2 = mix(cloudShade, cloudColor, clamp(T * 1.15 + 0.12 - thick * 0.2, 0.0, 1.0));
        // bright silver edges looking towards the sun
        lit2 += sunColor * (1.0 - thick) * (0.1 + pow(sd, 7.0) * 0.55);
        float band = smoothstep(0.01, 0.1, h) * (1.0 - smoothstep(0.72, 0.98, h));
        float m = dens * band * cloudAmount * cumulus * (1.0 - overcast);
        // far ones melt into the haze
        lit2 = mix(lit2, horizon, (1.0 - smoothstep(0.012, 0.2, h)) * 0.72);
        col = mix(col, lit2, m);
      }
      // morning haze along the horizon
      col = mix(col, horizon * 1.03, (1.0 - smoothstep(0.0, 0.09, h)) * 0.42 * cumulus);
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

const skyFrag = /* glsl */ `
  uniform sampler2D tDome;
  uniform vec3 ground, sunColor, sunDir;
  uniform float time, stars, overcast;
  uniform float flash, storm; // lightning (fx/Lightning.js): how bright, how dark the cloud it comes out of,
  uniform vec3 flashDir, flashCol; // where that is, its light
  varying vec3 vDir;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    float alt = asin(clamp(h, -1.0, 1.0));
    vec2 uv = vec2(atan(d.x, d.z) / 6.2831853 + 0.5, pow(clamp((alt + 0.12) / 1.6908, 0.0, 1.0), 1.0 / 1.6));
    // (textureLod: the seam behind the camera has no usable derivatives)
    vec3 col = textureLod(tDome, uv, 0.0).rgb;
    if (flash > 0.001 || storm > 0.001) {
      float fd = max(dot(d, flashDir), 0.0);
      float up = smoothstep(-0.04, 0.1, h);
      // the storm cell it comes out of: the cloud round it darker, heavier (not down at the
      // horizon, which has to meet the haze over the city)
      col *= 1.0 - storm * 0.42 * pow(fd, 2.5) * smoothstep(0.0, 0.22, h);
      // the cloud deck lit from inside: round where the bolt comes out of it, a glow over the whole
      // sky; the clouds' own shapes kept (lit by how bright they already are); never a white-out
      float lit = flash * up * (0.08 + 0.3 * pow(fd, 6.0) + 0.6 * pow(fd, 40.0));
      float body = clamp(dot(col, vec3(0.2126, 0.7152, 0.0722)) * 1.6 + 0.35, 0.35, 1.2);
      col += flashCol * lit * body;
    }
    float sd = max(dot(d, sunDir), 0.0);
    // the sun's disc, on top of everything
    col += sunColor * (smoothstep(0.9993, 0.9997, sd) * 5.0 + pow(sd, 400.0) * 1.5) * (1.0 - overcast);
    if (stars > 0.0) {
      vec2 sp = d.xz / (h + 0.05) * 120.0;
      float s = step(0.996, hash(floor(sp))) * smoothstep(0.1, 0.5, h);
      float tw = 0.6 + 0.4 * sin(time * 3.0 + hash(floor(sp)) * 40.0);
      col += vec3(s * tw * stars * 1.6);
    }
    // (no banding across a wide smooth sky)
    col += (hash(gl_FragCoord.xy + fract(time)) - 0.5) / 255.0;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const DOME_STRIPS = 24; // the dome is repainted a strip a frame

/**
 * The sky's light by direction (the Sky reflections setting: world/envLight.js),
 * worked out from the painted dome on the GPU: for each way a surface can face
 * (a 32 x 16 map, u round the compass, v the height of its normal), the dome's
 * light averaged over the half of the sky that surface sees, each part of it by
 * how square on it falls; below the horizon, the sunlit street's bounce. Its
 * alpha is the whole sky's average brightness, to compare against. It doubles
 * as the dome blurred right out, for what rough surfaces reflect.
 */
const irrFrag = /* glsl */ `
  uniform sampler2D tDome;
  uniform sampler2D tHdri;
  uniform float uHdriOn, uHdriK, uHdriRot;
  varying vec2 vUv;
  vec3 domeL(vec3 d) {
    // (a real street's panorama when there is one: world/hdri.js, its ground and all; its sun held
    // down to its sky's level, the sun already being the world's own light)
    if (uHdriOn > 0.5) return min(textureLod(tHdri, vec2(atan(d.x, d.z) / 6.2831853 + 0.5 + uHdriRot, 0.5 + asin(clamp(d.y, -1.0, 1.0)) / 3.14159265), 0.0).rgb * uHdriK, vec3(1.6));
    float u = atan(d.x, d.z) / 6.2831853 + 0.5;
    // (below the horizon: the street, lit by the sky over it)
    if (d.y < -0.02) return textureLod(tDome, vec2(u, 0.2), 0.0).rgb * 0.3;
    float alt = asin(clamp(d.y, -1.0, 1.0));
    return textureLod(tDome, vec2(u, pow(clamp((alt + 0.12) / 1.6908, 0.0, 1.0), 0.625)), 0.0).rgb;
  }
  void main() {
    float phi = (vUv.x - 0.5) * 6.2831853;
    // (rows from straight down to straight up, both ends included: envEq reads it the same way)
    float y = clamp((vUv.y * ${IRR_H}.0 - 0.5) / ${IRR_H - 1}.0, 0.0, 1.0) * 2.0 - 1.0;
    float r = sqrt(max(0.0, 1.0 - y * y));
    vec3 n = vec3(sin(phi) * r, y, cos(phi) * r);
    vec3 sum = vec3(0.0), all = vec3(0.0);
    float wsum = 0.0;
    // (a fixed spread of directions over the whole sphere, the same for every texel: no shimmer)
    for (int i = 0; i < 192; i++) {
      float fi = float(i) + 0.5;
      float yy = 1.0 - 2.0 * fi / 192.0;
      float rr = sqrt(max(0.0, 1.0 - yy * yy));
      float a = fi * 2.39996323;
      vec3 d = vec3(cos(a) * rr, yy, sin(a) * rr);
      vec3 L = domeL(d);
      float w = max(dot(n, d), 0.0);
      sum += L * w;
      wsum += w;
      all += L;
    }
    gl_FragColor = vec4(sum / max(wsum, 1e-4), dot(all / 192.0, vec3(0.2126, 0.7152, 0.0722)));
  }
`;
/** The whole sky's average colour (one pixel), the same spread of directions. */
const meanFrag = /* glsl */ `
  uniform sampler2D tDome;
  uniform sampler2D tHdri;
  uniform float uHdriOn, uHdriK, uHdriRot;
  ${irrFrag.slice(irrFrag.indexOf('vec3 domeL'), irrFrag.indexOf('void main'))}
  void main() {
    vec3 all = vec3(0.0);
    for (int i = 0; i < 192; i++) {
      float fi = float(i) + 0.5;
      float yy = 1.0 - 2.0 * fi / 192.0;
      float rr = sqrt(max(0.0, 1.0 - yy * yy));
      float a = fi * 2.39996323;
      all += domeL(vec3(cos(a) * rr, yy, sin(a) * rr));
    }
    gl_FragColor = vec4(all / 192.0, 1.0);
  }
`;
const IRR_EVERY = 8; // frames between updates (the dome drifts slowly)

export class Sky {
  constructor(scene, { lite = false } = {}) {
    const W = lite ? 1024 : 2048;
    const H = lite ? 320 : 640;
    this.dome = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.uniforms = {
      top: { value: new THREE.Color() },
      mid: { value: new THREE.Color() },
      horizon: { value: new THREE.Color() },
      ground: { value: new THREE.Color() },
      sunColor: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(-1, 0.2, 0) },
      cloudColor: { value: new THREE.Color() },
      cloudShade: { value: new THREE.Color() },
      cloudAmount: { value: 1 },
      cloudCover: { value: 0.5 },
      stars: { value: 0 },
      overcast: { value: 0 },
      cumulus: { value: 0 },
      time: { value: 0 },
      tDome: { value: this.dome.texture },
      flash: { value: 0 },
      storm: { value: 0 },
      flashDir: { value: new THREE.Vector3(0, 0.5, 1).normalize() },
      flashCol: { value: new THREE.Color(1, 1, 1) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    scene.add(this.mesh);
    this.domeMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: domeFrag,
      depthTest: false,
      depthWrite: false,
    });
    this.domeQuad = new FullScreenQuad(this.domeMat);
    // the sky's light by direction (only worked out while the sky lighting is on: needed(): world/envLight.js)
    this.irr = new THREE.WebGLRenderTarget(IRR_W, IRR_H, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    // (the panorama's uniforms are the world's own: world/hdri.js sets them)
    this.hdriUniforms = { tHdri: WORLD_FX.uEnvHdri, uHdriOn: WORLD_FX.uEnvHdriOn, uHdriK: WORLD_FX.uEnvHdriK, uHdriRot: WORLD_FX.uEnvHdriRot };
    this.irrQuad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDome: { value: this.dome.texture }, ...this.hdriUniforms },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: irrFrag,
      depthTest: false,
      depthWrite: false,
    }));
    this.irrMean = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.meanQuad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDome: { value: this.dome.texture }, ...this.hdriUniforms },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: meanFrag,
      depthTest: false,
      depthWrite: false,
    }));
    this.irrFrame = 0;
    this.irrNeeded = () => false;
    this.strip = 0;
    this.domeDirty = true;
    this.renderer = null; // (World hands it over: the dome is painted with it)

    this.skyline = new Skyline(scene);
  }

  applyPreset(p) {
    const u = this.uniforms;
    u.top.value.set(p.skyTop);
    u.mid.value.set(p.skyMid);
    u.horizon.value.set(p.skyHorizon);
    u.ground.value.set(p.skyGround);
    u.sunColor.value.set(p.sunColor);
    u.sunDir.value.set(...p.sunDir).normalize();
    u.cloudColor.value.set(p.cloudColor);
    u.cloudShade.value.set(p.cloudShade);
    u.cloudAmount.value = p.cloudAmount;
    u.cloudCover.value = p.cloudCover ?? 0.5;
    u.stars.value = p.stars;
    u.overcast.value = p.overcast || 0;
    u.cumulus.value = p.cumulus || 0;
    this.preset = p;
    this.domeDirty = true;
    this.skyline.applyPreset(p);
  }

  /**
   * Lightning (fx/Lightning.js): k how bright, dir from the camera to where the cloud lights up, col
   * its light; storm how dark the cloud round it has gathered (0..1).
   */
  setFlash(k, dir, col, storm = 0) {
    const u = this.uniforms;
    u.flash.value = k;
    u.storm.value = storm;
    if (k > 0 || storm > 0) {
      u.flashDir.value.copy(dir);
      u.flashCol.value.copy(col);
    }
  }

  /** Repaint the dome: all of it after a change of sky, otherwise one strip. */
  _paintDome() {
    const r = this.renderer;
    if (!r) return;
    const rt = this.dome;
    const prev = r.getRenderTarget();
    const autoClear = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(rt);
    if (this.domeDirty) {
      rt.scissorTest = false;
      this.domeDirty = false;
    } else {
      const h = Math.ceil(rt.height / DOME_STRIPS);
      rt.scissorTest = true;
      rt.scissor.set(0, this.strip * h, rt.width, h);
      this.strip = (this.strip + 1) % DOME_STRIPS;
    }
    r.setRenderTarget(rt);
    this.domeQuad.render(r);
    rt.scissorTest = false;
    r.setRenderTarget(prev);
    r.autoClear = autoClear;
  }

  update(dt, camera) {
    this.uniforms.time.value += dt;
    this.mesh.position.copy(camera.position);
    this.skyline.update(camera);
    const full = this.domeDirty;
    this._paintDome();
    if (this.irrNeeded() && (full || ++this.irrFrame % IRR_EVERY === 0 || this.irrStale)) this._paintIrradiance();
    else if (!this.irrNeeded()) this.irrStale = true;
  }

  /** The sky's light by direction, from the dome as it is now. */
  _paintIrradiance() {
    const r = this.renderer;
    if (!r) return;
    const prev = r.getRenderTarget();
    r.setRenderTarget(this.irr);
    this.irrQuad.render(r);
    r.setRenderTarget(this.irrMean);
    this.meanQuad.render(r);
    r.setRenderTarget(prev);
    this.irrStale = false;
  }

  /** The city on the horizon: 'gurugram' (glass towers) or 'delhi' (domes and minarets). */
  setSkyline(style) {
    if (this.skyline.style === style) return;
    this.skyline.style = style;
    if (this.preset) this.skyline.applyPreset(this.preset);
  }
}

/**
 * Distant skyline: two painted cylinders (far + near) with lit windows,
 * following the camera so they always sit on the horizon. Gurugram's is
 * glass towers; Delhi's is low, with domes, minarets and the odd tower.
 */
class Skyline {
  constructor(scene) {
    this.style = 'gurugram';
    this.group = new THREE.Group();
    this.layers = [];
    const specs = [
      // (the far one always first: left to sort them by their centres, three.js flips them as
      // the camera tips down, and the near one's depth then cuts the far towers off in mid-air)
      { radius: 900, height: 150, seed: 3, dense: 0.8, key: 'skylineFar', yOff: -8, order: -9.5 },
      { radius: 760, height: 120, seed: 8, dense: 1.0, key: 'skylineColor', yOff: -10, order: -9 },
    ];
    for (const sp of specs) {
      const canvas = makeCanvas(4096, 256);
      const tex = canvasTexture(canvas, { repeat: true, aniso: 4 });
      tex.wrapT = THREE.ClampToEdgeWrapping;
      // (it writes depth: to the camera passes it's the far city, not open sky, and softens with the rest)
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, depthWrite: true, fog: false, side: THREE.BackSide });
      const geo = new THREE.CylinderGeometry(sp.radius, sp.radius, sp.height, 64, 1, true);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = sp.height / 2 + sp.yOff;
      mesh.renderOrder = sp.order;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.layers.push({ ...sp, canvas, tex, mat, mesh });
    }
    scene.add(this.group);
  }

  paint(layer, color, windowCol) {
    const { canvas, seed, dense } = layer;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const rnd = mulberry32(seed);
    ctx.clearRect(0, 0, W, H);
    // (Manali: no city on the horizon; the real mountains stand there: world/terrain.js)
    if (this.style === 'manali') {
      layer.tex.needsUpdate = true;
      return;
    }
    if (this.style === 'delhi') return this.paintDelhi(layer, color, windowCol);
    if (this.style === 'mumbai') return this.paintMumbai(layer, color, windowCol);
    if (this.style === 'bengaluru') return this.paintBengaluru(layer, color, windowCol);
    if (this.style === 'bandung') return this.paintBandung(layer, color, windowCol);
    let x = 0;
    while (x < W) {
      const w = 20 + rnd() * 70;
      const tall = rnd() < 0.18 * dense;
      const h = (tall ? 90 + rnd() * 130 : 25 + rnd() * 70) * (0.8 + dense * 0.2);
      ctx.fillStyle = color;
      ctx.fillRect(x, H - h, w, h);
      // occasional crown / antenna / slanted top (Cyber City towers)
      if (tall && rnd() < 0.5) ctx.fillRect(x + w * 0.45, H - h - 18, 3, 18);
      if (tall && rnd() < 0.3) {
        ctx.beginPath();
        ctx.moveTo(x, H - h);
        ctx.lineTo(x + w, H - h - 20);
        ctx.lineTo(x + w, H - h);
        ctx.fill();
      }
      // lit windows
      ctx.fillStyle = windowCol;
      for (let wy = H - h + 6; wy < H - 6; wy += 7) {
        for (let wx = x + 4; wx < x + w - 4; wx += 6) {
          if (rnd() < 0.16) ctx.fillRect(wx, wy, 2.5, 3);
        }
      }
      x += w + (rnd() < 0.3 ? rnd() * 30 : 0);
    }
    this.hazeBase(ctx, W, H, color);
    layer.tex.needsUpdate = true;
  }

  /** Haze at the base: low enough that a tower's lit windows carry on down to the city under it. */
  hazeBase(ctx, W, H, color) {
    const g = ctx.createLinearGradient(0, H * 0.72, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, color);
    ctx.fillStyle = g;
    ctx.fillRect(0, H * 0.72, W, H * 0.28);
  }

  /**
   * Bandung, in its bowl of mountains: on the far layer the volcanoes round
   * the basin (Tangkuban Perahu's long flat back to the north, the "upturned
   * boat", Burangrang north-west, Bukit Tunggul north-east, the Malabar and
   * Patuha ranges to the south), hills between; on the near one the low city,
   * a hotel or apartment tower here and there, minarets, trees.
   * (u 0.5 is north: the cylinder's u starts at +z, south.)
   */
  paintBandung(layer, color, windowCol) {
    const { canvas, seed, dense, key } = layer;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const rnd = mulberry32(seed + 1955);
    ctx.fillStyle = color;
    if (key === 'skylineFar') {
      // [centre (u), half width (u), height (px), shape]
      const peaks = [
        [0.5, 0.075, 150, 'boat'], [0.43, 0.035, 132, 'peak'], [0.59, 0.04, 122, 'peak'], [0.66, 0.05, 96, 'ridge'],
        [0.35, 0.05, 92, 'ridge'], [0.02, 0.06, 112, 'peak'], [0.93, 0.05, 104, 'peak'], [0.12, 0.05, 86, 'ridge'], [0.82, 0.06, 80, 'ridge'],
      ];
      // the low hills all round first
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 16) ctx.lineTo(x, H - 46 - 14 * Math.sin(x * 0.011) - 10 * Math.sin(x * 0.037 + 1.3));
      ctx.lineTo(W, H);
      ctx.fill();
      for (const [u, hw, h, shape] of peaks) {
        const cx = u * W, w = hw * W;
        ctx.beginPath();
        ctx.moveTo(cx - w * 1.6, H);
        if (shape === 'boat') {
          // a long back, gently rounded, steeper at its ends, a dip where the crater is
          ctx.bezierCurveTo(cx - w * 1.3, H - h * 0.55, cx - w * 1.0, H - h * 0.95, cx - w * 0.6, H - h);
          ctx.bezierCurveTo(cx - w * 0.1, H - h * 1.02, cx + w * 0.05, H - h * 0.93, cx + w * 0.3, H - h * 0.97);
          ctx.bezierCurveTo(cx + w * 0.8, H - h * 1.0, cx + w * 1.15, H - h * 0.8, cx + w * 1.6, H - h * 0.35);
        } else if (shape === 'peak') {
          ctx.bezierCurveTo(cx - w * 0.9, H - h * 0.5, cx - w * 0.3, H - h * 0.96, cx, H - h);
          ctx.bezierCurveTo(cx + w * 0.35, H - h * 0.95, cx + w * 0.9, H - h * 0.45, cx + w * 1.6, H - h * 0.2);
        } else {
          for (let k = 0; k <= 8; k++) ctx.lineTo(cx - w * 1.6 + (w * 3.2 * k) / 8, H - h * (0.55 + 0.45 * Math.sin((k / 8) * Math.PI)) - rnd() * 8);
        }
        ctx.lineTo(cx + w * 1.6, H);
        ctx.closePath();
        ctx.fill();
      }
      // (a little of the far city at their feet)
      for (let x = 0; x < W; x += 14 + rnd() * 30) {
        const h = 10 + rnd() * 16;
        ctx.fillRect(x, H - h, 10 + rnd() * 20, h);
      }
    } else {
      let x = 0;
      while (x < W) {
        const w = 24 + rnd() * 60;
        const t = rnd();
        const h = (t < 0.06 ? 70 + rnd() * 50 : t < 0.2 ? 34 + rnd() * 24 : 12 + rnd() * 20) * (0.8 + dense * 0.2);
        ctx.fillRect(x, H - h, w, h);
        if (t >= 0.2 && rnd() < 0.35) {
          // a tiled roof's ridge
          ctx.beginPath();
          ctx.moveTo(x - 2, H - h);
          ctx.lineTo(x + w / 2, H - h - 8);
          ctx.lineTo(x + w + 2, H - h);
          ctx.fill();
        }
        if (rnd() < 0.04) {
          // a mosque's minaret and dome
          ctx.fillRect(x + w * 0.2, H - h - 40, 4, 40);
          ctx.beginPath();
          ctx.arc(x + w * 0.2 + 2, H - h - 40, 4, Math.PI, 0);
          ctx.arc(x + w * 0.6, H - h, Math.min(14, w * 0.3), Math.PI, 0);
          ctx.fill();
        }
        ctx.fillStyle = windowCol;
        for (let wy = H - h + 6; wy < H - 6; wy += 8) for (let wx = x + 4; wx < x + w - 4; wx += 7) if (rnd() < 0.12) ctx.fillRect(wx, wy, 2.5, 3);
        ctx.fillStyle = color;
        x += w + (rnd() < 0.3 ? rnd() * 20 : 0);
      }
      for (let k = 0; k < W / 12; k++) {
        const cx = rnd() * W, r = 8 + rnd() * 18, cy = H - 10 - rnd() * 18;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.hazeBase(ctx, W, H, color);
    layer.tex.needsUpdate = true;
  }

  /**
   * Bengaluru from Indiranagar: the Garden City's canopy over low roofs, flats
   * of six to twelve floors here and there, the odd office tower, water tanks
   * and mobile masts on the roofs.
   */
  paintBengaluru(layer, color, windowCol) {
    const { canvas, seed, dense } = layer;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const rnd = mulberry32(seed + 1537);
    ctx.fillStyle = color;
    let x = 0;
    while (x < W) {
      const w = 26 + rnd() * 70;
      const t = rnd();
      const h = (t < 0.1 ? 70 + rnd() * 60 : t < 0.3 ? 40 + rnd() * 30 : 16 + rnd() * 26) * (0.8 + dense * 0.2);
      ctx.fillRect(x, H - h, w, h);
      // a tank or a mast on the roof
      if (rnd() < 0.5) ctx.fillRect(x + w * (0.2 + rnd() * 0.5), H - h - 6, 7, 6);
      if (rnd() < 0.08) ctx.fillRect(x + w * 0.5, H - h - 26, 2, 26);
      ctx.fillStyle = windowCol;
      for (let wy = H - h + 6; wy < H - 6; wy += 8) {
        for (let wx = x + 4; wx < x + w - 4; wx += 7) if (rnd() < 0.13) ctx.fillRect(wx, wy, 2.5, 3);
      }
      ctx.fillStyle = color;
      x += w + (rnd() < 0.3 ? rnd() * 24 : 0);
    }
    // the canopy: rounded crowns over everything low
    for (let k = 0; k < W / 9; k++) {
      const cx = rnd() * W;
      const r = 9 + rnd() * 22;
      const cy = H - 14 - rnd() * 22;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.8, cy + r * 0.25, r * 0.75, 0, Math.PI * 2);
      ctx.fill();
    }
    this.hazeBase(ctx, W, H, color);
    layer.tex.needsUpdate = true;
  }

  /** Delhi: low roofs, domes on drums, minaret pairs, chhatris, a tower here and there. */
  paintDelhi(layer, color, windowCol) {
    const { canvas, seed, dense } = layer;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const rnd = mulberry32(seed + 100);
    ctx.fillStyle = color;
    let x = 0;
    while (x < W) {
      const w = 30 + rnd() * 80;
      const h = (18 + rnd() * 40) * (0.8 + dense * 0.2);
      ctx.fillRect(x, H - h, w, h);
      const t = rnd();
      if (t < 0.12) {
        // a dome on a drum
        const r = Math.min(w * 0.35, 24);
        ctx.fillRect(x + w / 2 - r * 0.8, H - h - 10, r * 1.6, 10);
        ctx.beginPath();
        ctx.arc(x + w / 2, H - h - 10, r, Math.PI, 0);
        ctx.fill();
        ctx.fillRect(x + w / 2 - 1.5, H - h - 10 - r - 8, 3, 8);
      } else if (t < 0.2) {
        // a pair of minarets
        for (const mx of [x + 4, x + w - 9]) {
          ctx.fillRect(mx, H - h - 46, 5, 46);
          ctx.beginPath();
          ctx.arc(mx + 2.5, H - h - 46, 5, Math.PI, 0);
          ctx.fill();
        }
      } else if (t < 0.32) {
        // chhatris along the roof
        for (let cx = x + 8; cx < x + w - 8; cx += 18) {
          ctx.fillRect(cx - 5, H - h - 7, 10, 7);
          ctx.beginPath();
          ctx.arc(cx, H - h - 7, 6, Math.PI, 0);
          ctx.fill();
        }
      } else if (t < 0.38) {
        // an office tower near CP
        const th = 80 + rnd() * 60;
        ctx.fillRect(x + w * 0.2, H - th, w * 0.5, th);
      }
      ctx.fillStyle = windowCol;
      for (let wy = H - h + 6; wy < H - 6; wy += 8) {
        for (let wx = x + 4; wx < x + w - 4; wx += 7) if (rnd() < 0.12) ctx.fillRect(wx, wy, 2.5, 3);
      }
      ctx.fillStyle = color;
      x += w + (rnd() < 0.35 ? rnd() * 40 : 0);
    }
    this.hazeBase(ctx, W, H, color);
    layer.tex.needsUpdate = true;
  }

  applyPreset(p) {
    // lit windows at dusk and night; by day the far towers just look glazed
    const win = p.stars > 0 ? 'rgba(255,214,150,0.95)' : p.windowGlow < 0.4 ? 'rgba(70,92,120,0.45)' : 'rgba(255,220,170,0.55)';
    this.paint(this.layers[0], p.skylineFar, win);
    this.paint(this.layers[1], p.skylineColor, win);
    // (Mumbai's is painted once round, each direction what's really there)
    const once = this.style === 'mumbai';
    this.layers[0].tex.repeat.set(once ? 1 : 3, 1);
    this.layers[1].tex.repeat.set(once ? 1 : 2, 1);
  }

  /**
   * Mumbai from Marine Drive, by the compass (the canvas runs once round,
   * from south through east): Cuffe Parade's towers to the south, Colaba low
   * beyond it, the old city east, Girgaum and its towers north-east, Malabar
   * Hill across the bay to the north-west with towers all over it, then the
   * open Arabian Sea from the west round to the south-west: nothing but sea
   * and sky (the near towers of Nariman Point are built for real).
   */
  paintMumbai(layer, color, windowCol) {
    const { canvas, seed, key } = layer;
    const far = key === 'skylineFar';
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const rnd = mulberry32(seed + 300);
    const deg = (x) => (x / W) * 360;
    // Malabar Hill's ridge above the water, by bearing (deg from south through east)
    const hill = (a) => {
      if (a < 166 || a > 256) return 0;
      const up = Math.min(1, (a - 166) / 16);
      const down = Math.min(1, (256 - a) / 44);
      const t = Math.min(up, down);
      return (far ? 34 : 24) * t * t * (3 - 2 * t);
    };
    // the ridge itself, green-grey under the towers
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) ctx.lineTo(x, H - hill(deg(x)));
    ctx.lineTo(W, H);
    ctx.fill();
    let x = 0;
    while (x < W) {
      const a = deg(x);
      const sector = a < 22 ? 'cuffe' : a < 66 ? 'colaba' : a < 140 ? 'city' : a < 166 ? 'girgaum' : a < 256 ? 'malabar' : a < 342 ? 'sea' : 'nariman';
      if (sector === 'sea' || sector === 'nariman') {
        x += 10;
        continue;
      }
      const base = hill(a);
      let w;
      let h;
      if (sector === 'cuffe') {
        w = 14 + rnd() * 20;
        h = rnd() < 0.55 ? 60 + rnd() * 60 : 24 + rnd() * 30;
      } else if (sector === 'colaba') {
        w = 18 + rnd() * 30;
        h = 8 + rnd() * 20;
      } else if (sector === 'city') {
        w = 16 + rnd() * 34;
        h = rnd() < 0.12 ? 55 + rnd() * 45 : 12 + rnd() * 30;
      } else if (sector === 'girgaum') {
        w = 12 + rnd() * 18;
        h = rnd() < 0.5 ? 70 + rnd() * 80 : 20 + rnd() * 30;
      } else {
        // the hill: slender towers on it, thinning out towards its point
        w = 10 + rnd() * 16;
        h = (rnd() < 0.6 ? 40 + rnd() * 75 : 10 + rnd() * 20) * Math.min(1, base / 16 + 0.35);
      }
      h *= far ? 0.92 : 0.78;
      ctx.fillStyle = color;
      ctx.fillRect(x, H - base - h, w, h + base);
      // a crown on some of the tall ones
      if (h > 60 && rnd() < 0.35) ctx.fillRect(x + w * 0.3, H - base - h - 8, w * 0.4, 8);
      ctx.fillStyle = windowCol;
      for (let wy = H - base - h + 5; wy < H - base - 3; wy += 6) {
        for (let wx = x + 3; wx < x + w - 3; wx += 5) if (rnd() < 0.18) ctx.fillRect(wx, wy, 2, 2.5);
      }
      x += w + (rnd() < 0.3 ? rnd() * 18 : 1);
    }
    // haze at the city's foot, not over the open sea (its horizon stays clean)
    const g = ctx.createLinearGradient(0, H * 0.72, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, color);
    ctx.fillStyle = g;
    const x0 = (256 / 360) * W;
    const x1 = (342 / 360) * W;
    const fade = (8 / 360) * W;
    ctx.fillRect(0, H * 0.72, x0 - fade, H * 0.28);
    ctx.fillRect(x1 + fade, H * 0.72, W - x1 - fade, H * 0.28);
    // (its ends: faded out sideways, no hard edge on the sea's horizon)
    for (const [a, b] of [[x0 - fade, x0], [x1 + fade, x1]]) {
      for (let k = 0; k < 16; k++) {
        ctx.globalAlpha = 1 - (k + 0.5) / 16;
        ctx.fillRect(a + ((b - a) * k) / 16, H * 0.72, (b - a) / 16 + (a < b ? 1 : -1), H * 0.28);
      }
    }
    ctx.globalAlpha = 1;
    layer.tex.needsUpdate = true;
  }

  update(camera) {
    this.group.position.x = camera.position.x;
    this.group.position.z = camera.position.z;
  }
}
