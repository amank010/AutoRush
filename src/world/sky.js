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

/** A colour's shades for the painted horizons: shade(k, a) is `hex` times k (k > 1 lighter), alpha a. */
function shadeOf(hex) {
  const c = new THREE.Color(hex).getRGB({}, THREE.SRGBColorSpace); // (the hex's own numbers, not linear)
  const r = c.r * 255;
  const g = c.g * 255;
  const b = c.b * 255;
  return (k, a = 1) => `rgba(${Math.min(255, Math.round(r * k))}, ${Math.min(255, Math.round(g * k))}, ${Math.min(255, Math.round(b * k))}, ${a})`;
}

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
    u.stars.value = p.starShow ?? p.stars; // (starShow: how many are seen through a city's haze)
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
    if (this.style === 'gurugram') return this.paintGurugram(layer, color, windowCol);
    if (this.style === 'mumbai') return this.paintMumbai(layer, color, windowCol);
    if (this.style === 'bengaluru') return this.paintBengaluru(layer, color, windowCol);
    if (this.style === 'bandung') return this.paintBandung(layer, color, windowCol);
    if (this.style === 'bangkok') return this.paintBangkok(layer, color, windowCol);
    if (this.style === 'doom') return this.paintDoom(layer, color);
    if (this.style === 'sky') return this.paintSky(layer, color);
    if (this.style === 'rift') return this.paintRift(layer, color);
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

  /**
   * Gurugram's horizon: treetops and low roofs along the bottom; behind them, in clusters with sky
   * between, estates of flats (four or five slim towers of a height, notched down their sides, a
   * frame of beams on the roof) and glass offices (broad, some cut on a slope, some stepped, a mast
   * on the odd one); a crane where one is still going up.
   */
  paintGurugram(layer, color, windowCol) {
    const { canvas, seed, dense } = layer;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const rnd = mulberry32(seed + 48);
    const far = layer.key === 'skylineFar';
    const lit = (x, y, w, h, p, dx, dy) => {
      ctx.fillStyle = windowCol;
      for (let wy = y + 5; wy < y + h - 6; wy += dy) for (let wx = x + 2; wx < x + w - 3; wx += dx) if (rnd() < p) ctx.fillRect(wx, wy, 2, 2.4);
      ctx.fillStyle = color;
    };
    ctx.fillStyle = color;
    // the clusters, the far ones closer together
    let x = rnd() * 60;
    while (x < W) {
      if (rnd() < (far ? 0.62 : 0.45)) {
        // an estate: the same tower over and over
        const n = 2 + Math.floor(rnd() * (far ? 5 : 3)), w = 15 + rnd() * 9, h = (far ? 78 : 58) + rnd() * (far ? 74 : 58), cut = 2 + rnd() * 1.6, crown = rnd() < 0.7, gap = 5 + rnd() * 9;
        for (let k = 0; k < n && x < W; k++) {
          const t = h * (0.9 + rnd() * 0.16), top = H - t;
          ctx.fillRect(x + cut, top, w - cut * 2, t);
          ctx.fillRect(x, top + 5, w * 0.3, t);
          ctx.fillRect(x + w * 0.7, top + 5, w * 0.3, t);
          if (crown) {
            ctx.fillRect(x + w * 0.2, top - 7, 1.6, 8);
            ctx.fillRect(x + w * 0.72, top - 7, 1.6, 8);
            ctx.fillRect(x + w * 0.14, top - 8, w * 0.72, 2);
          } else ctx.fillRect(x + w * 0.32, top - 6, w * 0.36, 7);
          lit(x + 1, top + 4, w - 2, t, 0.2, 4, 5);
          x += w + gap * (0.6 + rnd() * 0.8);
        }
      } else {
        // an office or two
        const n = 1 + Math.floor(rnd() * 2.4 * dense);
        for (let k = 0; k < n && x < W; k++) {
          const w = 24 + rnd() * 34, h = (far ? 60 : 44) + rnd() * (far ? 84 : 62), top = H - h, q = rnd();
          ctx.fillRect(x, top, w, h);
          if (q < 0.26) {
            ctx.beginPath();
            ctx.moveTo(x, top + 0.5);
            ctx.lineTo(x + w, top - 9 - rnd() * 10);
            ctx.lineTo(x + w, top + 0.5);
            ctx.fill();
          } else if (q < 0.5) ctx.fillRect(x + w * 0.42, top - 13 - rnd() * 10, w * 0.58, 26);
          else if (q < 0.62) ctx.fillRect(x + w * 0.44, top - 26, 1.6, 27);
          else if (q < 0.7) {
            ctx.fillRect(x + w * 0.5, top - 24, 1.6, 24);
            ctx.fillRect(x + w * 0.5 - 9, top - 24, 34, 1.4);
          }
          lit(x, top, w, h, 0.17, 5, 6);
          x += w + 3 + rnd() * 14;
        }
      }
      x += (far ? 26 : 60) + rnd() * (far ? 90 : 210);
    }
    // the low roofs and the trees before them
    for (x = 0; x < W; ) {
      const w = 12 + rnd() * 30, h = 15 + rnd() * 15;
      if (rnd() < 0.55) {
        ctx.fillRect(x, H - h, w + 1, h);
        if (rnd() < 0.4) ctx.fillRect(x + rnd() * (w - 7), H - h - 4, 6, 5);
      } else {
        for (let a = x - 3; a < x + w + 3; a += 5) {
          ctx.beginPath();
          ctx.arc(a, H - h * 0.72 + rnd() * 4, 5 + rnd() * 4, 0, 7);
          ctx.fill();
        }
        ctx.fillRect(x - 2, H - h * 0.72, w + 4, h);
      }
      x += w;
    }
    this.hazeBase(ctx, W, H, color);
    layer.tex.needsUpdate = true;
  }

  /**
   * Bangkok's horizon: flat and wide, a clutter of six-floor roofs with their tanks, and out of
   * it, singly and in clumps, tall condominiums and offices, some stepped, some with a slab
   * crown, a mast or a slanted top; a crane on the odd one.
   */
  paintBangkok(layer, color, windowCol) {
    const { canvas, seed, dense } = layer;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const rnd = mulberry32(seed + 2325);
    const far = layer.key === 'skylineFar';
    const lit = (x, y, w, h, p, dx = 5, dy = 6) => {
      ctx.fillStyle = windowCol;
      for (let wy = y + 5; wy < y + h - 4; wy += dy) for (let wx = x + 2; wx < x + w - 3; wx += dx) if (rnd() < p) ctx.fillRect(wx, wy, 2, 2.4);
      ctx.fillStyle = color;
    };
    // the low roofs, tanks and stair heads on them
    let x = 0;
    ctx.fillStyle = color;
    while (x < W) {
      const w = 14 + rnd() * 34, h = 20 + rnd() * 24;
      ctx.fillRect(x, H - h, w + 1, h);
      if (rnd() < 0.5) ctx.fillRect(x + rnd() * (w - 8), H - h - 5, 6 + rnd() * 6, 6);
      if (rnd() < 0.3) ctx.fillRect(x + rnd() * w, H - h - 12, 1.2, 12);
      lit(x, H - h, w, h, 0.13);
      x += w;
    }
    // the towers, in clumps
    x = rnd() * 80;
    while (x < W) {
      const clump = 1 + Math.floor(rnd() * (far ? 6 : 4) * dense);
      for (let k = 0; k < clump && x < W; k++) {
        const w = 14 + rnd() * 26, h = (far ? 80 : 62) + rnd() * (far ? 130 : 96);
        const top = H - h;
        ctx.fillStyle = color;
        ctx.fillRect(x, top, w, h);
        const crown = rnd();
        if (crown < 0.22) ctx.fillRect(x + w * 0.2, top - 9, w * 0.6, 9);
        else if (crown < 0.4) {
          ctx.fillRect(x + w * 0.15, top - 8, w * 0.7, 8);
          ctx.fillRect(x + w * 0.32, top - 15, w * 0.36, 8);
          ctx.fillRect(x + w * 0.48, top - 34, 1.6, 20);
        } else if (crown < 0.55) {
          ctx.beginPath();
          ctx.moveTo(x, top + 0.5);
          ctx.lineTo(x + w, top - 13);
          ctx.lineTo(x + w, top + 0.5);
          ctx.fill();
        } else if (crown < 0.62) {
          // (still going up: a crane over it)
          ctx.fillRect(x + w * 0.4, top - 22, 1.6, 22);
          ctx.fillRect(x + w * 0.4 - 8, top - 22, 30, 1.4);
        }
        lit(x, top, w, h, 0.15, 4.5, 5.5);
        x += w + 2 + rnd() * 10;
      }
      x += 40 + rnd() * (far ? 90 : 190);
    }
    this.hazeBase(ctx, W, H, color);
    layer.tex.needsUpdate = true;
  }

  /**
   * Doom City's horizon (the Doomsday event's): a fallen city, tower after tower
   * gutted and broken off on a slant, rebar against the sky, a few still
   * burning (orange), the odd green glint; no lit windows.
   */
  paintDoom(layer, color) {
    const { canvas, seed, dense } = layer;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const rnd = mulberry32(seed + 616);
    let x = 0;
    while (x < W) {
      const w = 22 + rnd() * 60;
      const tall = rnd() < 0.3 * dense;
      const h = (tall ? 80 + rnd() * 120 : 20 + rnd() * 60) * (0.8 + dense * 0.2);
      // (the break: one side lower, a ragged edge along it)
      const drop = h * (0.15 + rnd() * 0.4);
      const left = rnd() < 0.5;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, H);
      ctx.lineTo(x, H - (left ? h - drop : h));
      const steps = 4 + Math.floor(rnd() * 4);
      for (let k = 1; k < steps; k++) {
        const u = k / steps;
        const base = left ? h - drop + drop * u : h - drop * u;
        ctx.lineTo(x + w * u, H - base - (rnd() - 0.5) * 10);
      }
      ctx.lineTo(x + w, H - (left ? h : h - drop));
      ctx.lineTo(x + w, H);
      ctx.closePath();
      ctx.fill();
      // (the empty floors: rows of holes the sky shows through)
      ctx.globalCompositeOperation = 'destination-out';
      for (let wy = H - h + drop + 8; wy < H - 14; wy += 9) {
        for (let wx = x + 4; wx < x + w - 5; wx += 7) if (rnd() < 0.12) ctx.fillRect(wx, wy, 4, 4);
      }
      ctx.globalCompositeOperation = 'source-over';
      // rebar out of the top
      if (rnd() < 0.5) for (let k = 0; k < 3; k++) ctx.fillRect(x + rnd() * w, H - h - 8, 1.5, 10);
      // burning floors
      if (rnd() < 0.3) {
        const fy = H - h * (0.3 + rnd() * 0.5);
        ctx.fillStyle = rnd() < 0.8 ? '#ff7a2a' : '#3cff86';
        for (let k = 0; k < 4; k++) ctx.fillRect(x + 3 + rnd() * (w - 8), fy + rnd() * 6, 3 + rnd() * 4, 2.5);
      }
      x += w + (rnd() < 0.35 ? rnd() * 40 : 0);
    }
    this.hazeBase(ctx, W, H, color);
    layer.tex.needsUpdate = true;
  }

  /**
   * Sky City's horizon (World 2 of the Doomsday event's): slim towers banded
   * with cyan, saucers on stems, the odd spire; the dusk's own colour, lit
   * lines on them, no windows in rows.
   */
  paintSky(layer, color) {
    const { canvas, seed, dense } = layer;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const rnd = mulberry32(seed + 828);
    let x = 0;
    while (x < W) {
      const kind = rnd();
      const h = (60 + rnd() * 150) * (0.8 + dense * 0.2);
      ctx.fillStyle = color;
      if (kind < 0.22) {
        // a saucer: a stem, a disc, a rim of light
        const r = 14 + rnd() * 18;
        ctx.fillRect(x + r - 2, H - h, 4, h);
        ctx.beginPath();
        ctx.ellipse(x + r, H - h, r, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(110, 235, 255, 0.85)';
        ctx.fillRect(x + 1, H - h + 1, r * 2 - 2, 1.2);
        x += r * 2 + 6 + rnd() * 20;
        continue;
      }
      const w = 10 + rnd() * 26;
      ctx.fillRect(x, H - h, w, h);
      // a spire, or a step back at the top
      if (rnd() < 0.4) {
        ctx.beginPath();
        ctx.moveTo(x + w * 0.2, H - h);
        ctx.lineTo(x + w / 2, H - h - 24 - rnd() * 20);
        ctx.lineTo(x + w * 0.8, H - h);
        ctx.fill();
      } else ctx.fillRect(x + w * 0.2, H - h - 10, w * 0.6, 10);
      // bands of light up it, and its seams
      ctx.fillStyle = rnd() < 0.2 ? 'rgba(205, 140, 255, 0.8)' : 'rgba(110, 235, 255, 0.8)';
      for (let y = H - h + 12 + rnd() * 10; y < H - 10; y += 18 + rnd() * 10) ctx.fillRect(x, y, w, 1.3);
      if (rnd() < 0.5) {
        ctx.fillRect(x, H - h, 1, h);
        ctx.fillRect(x + w - 1, H - h, 1, h);
      }
      x += w + 3 + (rnd() < 0.4 ? rnd() * 30 : 0);
    }
    this.hazeBase(ctx, W, H, color);
    layer.tex.needsUpdate = true;
  }

  /**
   * The Collision's horizon (World 3 of the Doomsday event's; the user's reference, 12 Dec):
   * far off, cliffs out of the abyss with an industrial city along their tops (stacks
   * smoking, furnaces glowing, cooling towers, cranes, red lights on the stacks); nearer,
   * rocks hanging in the storm, jagged under, strata in their sides, their edges lit red,
   * ruins and ring towers on them.
   */
  paintRift(layer, color) {
    if (layer.key === 'skylineFar') this.paintRiftCliffs(layer, color);
    else this.paintRiftRocks(layer, color);
    layer.tex.needsUpdate = true;
  }

  /** The far ring: cliffs, and the city along their tops. */
  paintRiftCliffs(layer, color) {
    const { canvas, seed, dense } = layer;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const rnd = mulberry32(seed + 2626);
    const tone = shadeOf(color);
    let x = -rnd() * 60;
    while (x < W) {
      const w = 300 + rnd() * 560;
      const top = H * (0.5 + rnd() * 0.15);
      // (its top: ragged, the ends falling away to the abyss)
      const n = Math.ceil(w / 12);
      const pts = [];
      let y = top;
      for (let k = 0; k <= n; k++) {
        const u = k / n;
        y = Math.min(H * 0.7, Math.max(H * 0.42, y + (rnd() - 0.5) * 7));
        const shoulder = Math.max(0, 1 - Math.min(u, 1 - u) / 0.12);
        pts.push([x + w * u, y + shoulder * shoulder * (H * 0.3) + (rnd() - 0.5) * 3]);
      }
      ctx.beginPath();
      ctx.moveTo(x, H);
      for (const [px, py] of pts) ctx.lineTo(px, py);
      ctx.lineTo(x + w, H);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, top - 10, 0, H);
      g.addColorStop(0, tone(1.18));
      g.addColorStop(0.5, tone(0.86));
      g.addColorStop(1, tone(0.62));
      ctx.fillStyle = g;
      ctx.fill();
      // (its face: strata across it, cracks down it; inside its own outline)
      ctx.save();
      ctx.clip();
      for (let k = 0; k < 9; k++) {
        const sy = top + 6 + k * (6 + rnd() * 7);
        ctx.strokeStyle = k % 2 ? tone(1.35, 0.22) : tone(0.5, 0.35);
        ctx.lineWidth = 1 + rnd() * 1.5;
        ctx.beginPath();
        ctx.moveTo(x, sy);
        for (let px = x; px < x + w; px += 24) ctx.lineTo(px, sy + (rnd() - 0.5) * 4);
        ctx.stroke();
      }
      ctx.strokeStyle = tone(0.45, 0.5);
      ctx.lineWidth = 1;
      for (let k = 0; k < w / 40; k++) {
        let cx = x + rnd() * w;
        let cy = top + rnd() * 20;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let i = 0; i < 6; i++) ctx.lineTo((cx += (rnd() - 0.5) * 6), (cy += 6 + rnd() * 9));
        ctx.stroke();
      }
      ctx.restore();
      // the city along its top
      this._riftIndustry(ctx, pts, rnd, tone, dense);
      // its edge lit by the storm
      ctx.strokeStyle = 'rgba(255, 96, 72, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      pts.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.stroke();
      x += w + (rnd() < 0.4 ? 30 + rnd() * 140 : 0);
    }
    // (the abyss's haze up their feet)
    const hz = ctx.createLinearGradient(0, H * 0.66, 0, H);
    hz.addColorStop(0, tone(1.2, 0));
    hz.addColorStop(1, tone(1.25, 1));
    ctx.fillStyle = hz;
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillRect(0, H * 0.66, W, H * 0.34);
    ctx.globalCompositeOperation = 'source-over';
  }

  /** An industrial city on a cliff's top line (pts: [x, y] along it, left to right). */
  _riftIndustry(ctx, pts, rnd, tone, dense) {
    const x0 = pts[0][0];
    const x1 = pts[pts.length - 1][0];
    const step = (pts[1][0] - pts[0][0]) || 1;
    // (where its top is at x: the lowest of the line over the footprint, so nothing hangs over the edge)
    const groundAt = (a, b) => {
      let y = -Infinity;
      for (let k = Math.max(0, Math.floor((a - x0) / step)); k <= Math.min(pts.length - 1, Math.ceil((b - x0) / step)); k++) y = Math.max(y, pts[k][1]);
      return y;
    };
    const lit = 'rgba(255, 150, 70, 0.85)';
    const plumes = [];
    const glows = [];
    let x = x0 + 30 + rnd() * 30;
    while (x < x1 - 40) {
      const r = rnd();
      let w;
      if (r < 0.3) {
        // a shed, its roof a saw's teeth, a row of lit windows
        w = 30 + rnd() * 50;
        const h = 10 + rnd() * 16;
        const gy = groundAt(x, x + w);
        if (gy > pts[0][1] + 40 && gy > pts[pts.length - 1][1] + 40) break;
        ctx.fillStyle = tone(0.72);
        ctx.fillRect(x, gy - h, w, h + 4);
        const teeth = Math.max(2, Math.round(w / 9));
        ctx.beginPath();
        for (let k = 0; k < teeth; k++) {
          const tx = x + (k * w) / teeth;
          ctx.moveTo(tx, gy - h);
          ctx.lineTo(tx + w / teeth, gy - h - 5);
          ctx.lineTo(tx + w / teeth, gy - h);
        }
        ctx.fill();
        ctx.fillStyle = lit;
        for (let wx = x + 3; wx < x + w - 3; wx += 4) if (rnd() < 0.45) ctx.fillRect(wx, gy - h * 0.55, 2, 1.6);
        if (rnd() < 0.4) glows.push([x + w * rnd(), gy - 2, 14 + rnd() * 10]);
      } else if (r < 0.52) {
        // a stack or two, smoking, a red light on top
        const count = 1 + Math.floor(rnd() * 3);
        w = count * 9;
        const gy = groundAt(x, x + w);
        for (let k = 0; k < count; k++) {
          const sx = x + k * 9;
          const h = (40 + rnd() * 50) * (0.8 + dense * 0.25);
          const bw = 3.5 + rnd() * 2.5;
          ctx.fillStyle = tone(0.66);
          ctx.beginPath();
          ctx.moveTo(sx, gy + 2);
          ctx.lineTo(sx + bw * 0.15, gy - h);
          ctx.lineTo(sx + bw * 0.85, gy - h);
          ctx.lineTo(sx + bw, gy + 2);
          ctx.fill();
          ctx.fillStyle = tone(1.3, 0.6);
          ctx.fillRect(sx + bw * 0.15, gy - h * 0.82, bw * 0.7, 1);
          ctx.fillStyle = '#ff3030';
          ctx.fillRect(sx + bw * 0.5 - 1, gy - h - 2, 2, 2);
          if (rnd() < 0.8) plumes.push([sx + bw / 2, gy - h - 2, 0.8 + rnd() * 0.6, false]);
        }
      } else if (r < 0.64) {
        // a cooling tower, steam off it
        w = 24 + rnd() * 16;
        const h = 28 + rnd() * 18;
        const gy = groundAt(x, x + w);
        ctx.fillStyle = tone(0.8);
        ctx.beginPath();
        ctx.moveTo(x, gy + 2);
        ctx.quadraticCurveTo(x + w * 0.3, gy - h * 0.55, x + w * 0.16, gy - h);
        ctx.lineTo(x + w * 0.84, gy - h);
        ctx.quadraticCurveTo(x + w * 0.7, gy - h * 0.55, x + w, gy + 2);
        ctx.fill();
        ctx.fillStyle = tone(1.25, 0.35);
        ctx.fillRect(x + w * 0.16, gy - h, w * 0.68, 1.5);
        plumes.push([x + w / 2, gy - h, 1.6 + rnd() * 0.8, true]);
      } else if (r < 0.74) {
        // a gas holder: a drum and its dome, banded
        w = 18 + rnd() * 14;
        const h = 12 + rnd() * 9;
        const gy = groundAt(x, x + w);
        ctx.fillStyle = tone(0.76);
        ctx.fillRect(x, gy - h, w, h + 3);
        ctx.beginPath();
        ctx.ellipse(x + w / 2, gy - h, w / 2, 3.5, 0, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = tone(1.2, 0.35);
        for (let by = gy - h + 4; by < gy; by += 4) ctx.fillRect(x, by, w, 0.8);
      } else if (r < 0.82) {
        // a crane: a mast, its jib, a light at the top
        w = 6;
        const h = 45 + rnd() * 30;
        const gy = groundAt(x, x + w);
        const jib = 28 + rnd() * 20;
        ctx.strokeStyle = tone(0.7);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + 3, gy + 2);
        ctx.lineTo(x + 3, gy - h);
        ctx.moveTo(x + 3 - jib * 0.3, gy - h + 2);
        ctx.lineTo(x + 3 + jib, gy - h + 2);
        ctx.moveTo(x + 3 + jib * 0.8, gy - h + 2);
        ctx.lineTo(x + 3 + jib * 0.8, gy - h + 14 + rnd() * 16);
        ctx.stroke();
        ctx.fillStyle = '#ff3030';
        ctx.fillRect(x + 2, gy - h - 3, 2, 2);
      } else {
        // a block: lit windows here and there
        w = 16 + rnd() * 26;
        const h = 20 + rnd() * 40 * dense;
        const gy = groundAt(x, x + w);
        ctx.fillStyle = tone(0.7);
        ctx.fillRect(x, gy - h, w, h + 3);
        if (rnd() < 0.5) ctx.fillRect(x + w * 0.3, gy - h - 6, 1.5, 6);
        ctx.fillStyle = lit;
        for (let wy = gy - h + 4; wy < gy - 3; wy += 5) for (let wx = x + 3; wx < x + w - 3; wx += 4) if (rnd() < 0.14) ctx.fillRect(wx, wy, 1.8, 2);
      }
      x += w + 2 + rnd() * (rnd() < 0.2 ? 40 : 12);
    }
    // furnaces' glow at their feet, up the smoke
    for (const [gx, gy, r] of glows) {
      const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
      g.addColorStop(0, 'rgba(255, 140, 50, 0.75)');
      g.addColorStop(1, 'rgba(255, 70, 30, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(gx - r, gy - r, r * 2, r * 2);
    }
    // smoke and steam: puffs drifting off with the wind, thinning as they go
    for (const [px, py, size, steam] of plumes) {
      let cx = px;
      let cy = py;
      for (let k = 0; k < 9; k++) {
        const rr = (2.5 + k * 1.6) * size;
        const a = (steam ? 0.32 : 0.42) * (1 - k / 10);
        ctx.fillStyle = steam ? `rgba(150, 78, 74, ${a})` : tone(0.5, a);
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.fill();
        cx += 3 + k * 1.4 + rnd() * 2;
        cy -= 2.4 + rnd() * 1.6 - k * 0.12;
      }
    }
  }

  /** The near ring: rocks hanging in the storm, ruins and ring towers on them. */
  paintRiftRocks(layer, color) {
    const { canvas, seed, dense } = layer;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const rnd = mulberry32(seed + 1616);
    const tone = shadeOf(color);
    let x = rnd() * 40;
    while (x < W) {
      const w = 36 + rnd() * 130 * (0.7 + dense * 0.3);
      const cy = H * (0.28 + rnd() * 0.5);
      const th = 4 + rnd() * 6;
      const deep = w * (0.4 + rnd() * 0.45);
      // (its outline: a ragged top, then under it a jagged point, a drip or two beside it)
      const n = 9;
      const top = [];
      for (let k = 0; k <= n; k++) top.push([x + (w * k) / n, cy + (rnd() - 0.5) * 2.5]);
      const tip = 0.35 + rnd() * 0.3;
      const under = [];
      for (let k = n; k >= 0; k--) {
        const u = k / n;
        const bell = Math.max(0, 1 - Math.abs(u - tip) / Math.max(tip, 1 - tip)) ** 1.6;
        const drip = rnd() < 0.25 ? rnd() * deep * 0.3 : 0;
        under.push([x + w * u + (rnd() - 0.5) * 3, cy + th + bell * deep + drip + rnd() * 3]);
      }
      ctx.beginPath();
      top.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      for (const [px, py] of under) ctx.lineTo(px, py);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, cy, 0, cy + th + deep);
      g.addColorStop(0, tone(1.5));
      g.addColorStop(0.12, tone(1.05));
      g.addColorStop(1, tone(0.55));
      ctx.fillStyle = g;
      ctx.fill();
      ctx.save();
      ctx.clip();
      // (strata down its sides)
      for (let k = 1; k < 7; k++) {
        const sy = cy + th + k * (deep / 8) * (0.8 + rnd() * 0.4);
        ctx.strokeStyle = k % 2 ? tone(1.4, 0.18) : tone(0.4, 0.3);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, sy);
        for (let px = x; px < x + w; px += 10) ctx.lineTo(px, sy + (rnd() - 0.5) * 3);
        ctx.stroke();
      }
      ctx.restore();
      // its top edge lit by the storm; a crystal glowing in its underside now and then
      ctx.strokeStyle = 'rgba(255, 86, 74, 0.8)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      top.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.stroke();
      if (rnd() < 0.5) {
        const gx = x + w * tip;
        const gy = cy + th + deep * (0.45 + rnd() * 0.3);
        const gr = 3 + rnd() * 4;
        const gg = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr * 2.2);
        const green = rnd() < 0.2;
        gg.addColorStop(0, green ? 'rgba(120, 255, 160, 0.95)' : 'rgba(255, 110, 90, 0.95)');
        gg.addColorStop(1, 'rgba(255, 40, 60, 0)');
        ctx.fillStyle = gg;
        ctx.fillRect(gx - gr * 2.2, gy - gr * 2.2, gr * 4.4, gr * 4.4);
      }
      // bits of it falling away under it
      ctx.fillStyle = tone(0.8);
      for (let k = 0; k < Math.floor(rnd() * 4); k++) {
        const bx = x + w * (0.15 + rnd() * 0.7);
        const by = cy + th + deep * (0.6 + rnd() * 0.9);
        const bs = 1.5 + rnd() * 3.5;
        ctx.beginPath();
        ctx.moveTo(bx - bs, by);
        ctx.lineTo(bx + bs, by - bs * 0.3);
        ctx.lineTo(bx + bs * 0.2, by + bs * 1.4);
        ctx.fill();
      }
      // what stands on it: a ring tower (rings of light round a spire), a fort's stumps, or a white tower snapped off
      const big = w > 70;
      if (big && rnd() < 0.3) {
        const tx = x + w * (0.3 + rnd() * 0.4);
        const h = 40 + rnd() * 50 * dense;
        const tw = 3 + rnd() * 3;
        ctx.fillStyle = tone(0.9);
        ctx.beginPath();
        ctx.moveTo(tx - tw, cy + 1);
        ctx.lineTo(tx - tw * 0.5, cy - h * 0.85);
        ctx.lineTo(tx, cy - h);
        ctx.lineTo(tx + tw * 0.5, cy - h * 0.85);
        ctx.lineTo(tx + tw, cy + 1);
        ctx.fill();
        const rings = 2 + Math.floor(rnd() * 3);
        for (let k = 0; k < rings; k++) {
          const ry = cy - h * (0.25 + (0.55 * k) / Math.max(1, rings - 1));
          const rw = tw * (2.6 + rnd() * 2.4) * (1 - k * 0.12);
          ctx.strokeStyle = 'rgba(255, 70, 50, 0.25)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.ellipse(tx, ry, rw, rw * 0.22, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255, 128, 92, 0.95)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
        ctx.fillStyle = '#ff3a3a';
        ctx.fillRect(tx - 1, cy - h - 3, 2, 2);
      } else {
        const towers = Math.floor(rnd() * (big ? 4 : 2));
        for (let t = 0; t < towers; t++) {
          const tw = 4 + rnd() * 9;
          const tx = x + 4 + rnd() * Math.max(1, w - tw - 8);
          const h = 8 + rnd() * (30 + 40 * dense);
          ctx.fillStyle = tone(0.95);
          ctx.beginPath();
          ctx.moveTo(tx, cy + 1);
          ctx.lineTo(tx, cy - h);
          ctx.lineTo(tx + tw * 0.4, cy - h + 4 + rnd() * 6);
          ctx.lineTo(tx + tw * 0.7, cy - h - 3 - rnd() * 5);
          ctx.lineTo(tx + tw, cy - h + 6);
          ctx.lineTo(tx + tw, cy + 1);
          ctx.fill();
          if (rnd() < 0.4) {
            ctx.fillStyle = 'rgba(110, 235, 255, 0.5)';
            for (let y = cy - h + 10; y < cy - 3; y += 9 + rnd() * 6) ctx.fillRect(tx, y, tw, 1);
          } else if (rnd() < 0.5) {
            ctx.fillStyle = 'rgba(255, 150, 70, 0.8)';
            for (let y = cy - h + 6; y < cy - 3; y += 5) if (rnd() < 0.4) ctx.fillRect(tx + tw * rnd() * 0.7, y, 1.6, 1.6);
          }
        }
      }
      x += w + 16 + rnd() * 70;
    }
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
    // (painted as this already: a Doomsday world's own sky, swapped in at a portal, World.unpark)
    const key = `${this.style}|${p.skylineFar}|${p.skylineColor}|${p.stars}|${p.windowGlow}`;
    if (key === this.painted) return;
    this.painted = key;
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
