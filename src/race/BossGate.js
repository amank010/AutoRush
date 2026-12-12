import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bannerMaterial } from '../world/doomCity.js';

/**
 * Dr. D's portal between worlds (race/Boss.js): a great ring standing across
 * the road, the next world seen through it (the user, 11 Dec, after the first
 * cut, a green flood over the whole screen: "the portal should be attached
 * from one city to another"; their reference, DoomsDay/Auto Rush Through the
 * Neon Portal.png: a stone arch over the road, the bright city through it).
 *
 *  - The ring rises out of the road, then its window opens from the middle,
 *    a swirl of the world's energy round its edge.
 *  - Through the window: the next world, a picture taken in the game at the
 *    spot the player lands on (race/doom/portal-*.jpg, scripts in the event's
 *    notes), mapped to the screen so it lines up as the view it is, and taken
 *    back through the picture's grading first so this world's grading turns
 *    it into what was taken.
 *  - The crossing (Game._riftTo): the last frame held on the screen and
 *    pushed in while the next world is built, then let go onto the live view
 *    from the same spot.
 *
 * Two styles: 'stone' (Doom City's, to Sky City) and 'chrome' (Sky City's, to
 * the Collision). Everything is ours (the crest is the event's crown, no
 * film's mask or lettering). Removed with the event (race/doomsday.js).
 */

// the pictures through the window (taken in the game; absent, the window is the energy alone)
// (under node's tests, no Vite: none)
const PICS = import.meta.env ? import.meta.glob('./doom/portal-*.jpg', { query: '?url', import: 'default', eager: true }) : {};

/** The picture of a world's landing for the window: its URL, or null. */
export const portalPic = (name) => PICS[`./doom/portal-${name}.jpg`] || null;

const YC = 0.45; // the ring's centre above the road, in radii (the road cuts its foot off)
const FOOT = Math.sqrt(1 - YC * YC); // half the road it spans where it meets it, in radii
const A0 = -Math.asin(YC); // the angle it meets the road at (from +x, anticlockwise)
const SPAN = Math.PI - 2 * A0; // its arc over the top

export const GATE = {
  rise: 0.75, // s out of the road
  open: 0.65, // s for the window to open, after that
  // (radius: the road's half width over FOOT, with room past the kerbs)
  room: 1.6,
};

const STYLES = {
  stone: {
    stone: '#4d5d53',
    stoneDark: '#36443c',
    trim: '#c9a24c',
    trimGlow: 0.55, // (12 Dec: the gold lit, the gate against the ruins)
    rimA: [0.25, 1.7, 0.55],
    rimB: [0.85, 2.4, 1.25],
    gem: [0.32, 1.9, 0.62],
    pic: 'sky',
    banners: true,
  },
  chrome: {
    stone: '#e2e8f0',
    stoneDark: '#9aa6b8',
    trim: '#5fd3e6',
    trimGlow: 1.2,
    rimA: [2.1, 0.22, 0.3], // (crimson, green breaking through: the Collision's)
    rimB: [0.35, 2.1, 0.75],
    gem: [2.2, 0.3, 0.4],
    pic: 'rift',
    banners: false,
  },
};

const VERT = /* glsl */ `
  uniform float uYc;
  varying vec2 vL;
  varying float vY;
  varying vec3 vClip;
  void main() {
    vL = position.xy;
    vY = position.y + uYc;
    vec4 c = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vClip = c.xyw;
    gl_Position = c;
  }
`;

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  // (the swirl: arms wound round the window, turning, broken up)
  float swirl(float a, float r, float t) {
    float n = noise(vec2(a * 2.6 + t * 0.9, r * 7.0 - t * 1.4)) * 0.6 + noise(vec2(a * 6.0 - t * 1.7, r * 15.0)) * 0.4;
    float arms = 0.5 + 0.5 * sin(a * 5.0 + r * 16.0 - t * 5.0 + n * 5.0);
    return arms * (0.45 + 0.9 * n);
  }
`;

// the window: the next world (the picture, mapped to the screen), the energy round its edge
const WINDOW_FRAG = /* glsl */ `
  uniform sampler2D map;
  uniform sampler2D tLive;
  uniform float uHasMap, uLive, uAspect, uImgAspect, uOpen, uT, uZoom;
  uniform float uSat, uCon, uExp, uVig;
  uniform vec3 uRimA, uRimB, uVoid;
  varying vec2 vL;
  varying float vY;
  varying vec3 vClip;
  ${NOISE}
  // a pixel of the picture (as the screen showed it) back to the light the world gave it: the
  // final pass's grading (PostFX) undone, step by step backwards
  vec3 fromScreen(vec3 P, vec2 s) {
    float rr = length((s - 0.5) * vec2(uAspect, 1.0));
    P /= max(0.25, mix(1.0, smoothstep(1.15, 0.35, rr), uVig));
    vec3 c = (P - 0.5) / uCon + 0.5;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = clamp(l + (c - l) / uSat, 0.0, 0.985);
    c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
    vec3 A = 2.51 - 2.43 * c;
    vec3 B = 0.03 - 0.59 * c;
    vec3 x = (-B + sqrt(B * B + 4.0 * A * 0.14 * c)) / (2.0 * A);
    return x / uExp;
  }
  void main() {
    if (vY < 0.0) discard;
    float r = length(vL);
    float a = atan(vL.y, vL.x);
    float n = noise(vec2(a * 3.0 - uT * 1.3, uT * 0.7));
    float edge = uOpen * (0.97 + 0.05 * (n - 0.5));
    if (r > edge) discard;
    // (0 deep in the window, 1 at its edge)
    float rim = smoothstep(edge - 0.32, edge, r);
    vec2 s = vClip.xy / vClip.z * 0.5 + 0.5;
    vec2 bend = vec2(cos(a), sin(a)) * (n - 0.5) * 0.035 * rim; // (bent round the edge, as through moving water)
    vec3 dest;
    if (uLive > 0.5) {
      // the next world drawn live from where the camera would be there (race/PortalView.js), its
      // own pass finished: the same pixel of it. Below, taken back through this world's grading
      // (what shows where something passes in front: smoke, a flame); PostFX puts the finished
      // pixel itself wherever the window is seen clear (alpha below 0)
      dest = fromScreen(texture2D(tLive, clamp(s + bend, 0.001, 0.999)).rgb, s);
    } else {
      vec2 uv = s - 0.5;
      if (uAspect > uImgAspect) uv.y *= uImgAspect / uAspect;
      else uv.x *= uAspect / uImgAspect;
      uv = uv / uZoom + 0.5 + bend;
      dest = uHasMap > 0.5 ? fromScreen(texture2D(map, clamp(uv, 0.001, 0.999)).rgb, s) : uVoid;
    }
    float sw = swirl(a, r, uT);
    vec3 glow = mix(uRimA, uRimB, sw) * sw;
    vec3 col = mix(dest, glow * 1.4, rim * 0.9) + glow * rim * rim * 0.8;
    gl_FragColor = vec4(col, uLive > 0.5 ? -(1.0 - rim * 0.92) : 1.0);
  }
`;

// the energy past the window's edge, out to the stone: added light
const HALO_FRAG = /* glsl */ `
  uniform float uOpen, uT, uRise;
  uniform vec3 uRimA, uRimB;
  varying vec2 vL;
  varying float vY;
  varying vec3 vClip;
  ${NOISE}
  void main() {
    if (vY < 0.0) discard;
    float r = length(vL);
    if (r > 1.0) discard;
    float a = atan(vL.y, vL.x);
    float edge = uOpen;
    // (a band round the window's edge; before it opens, a slow churn over the whole ring)
    float band = smoothstep(edge - 0.06, edge + 0.02, r) * smoothstep(1.0, edge + 0.05, r);
    float churn = (1.0 - uOpen) * uRise * 0.35 * smoothstep(1.0, 0.2, r);
    float sw = swirl(a, r, uT * 1.2);
    vec3 col = mix(uRimA, uRimB, sw) * sw * (band * 1.4 + churn);
    // arcs of lightning jumping off the window's edge to the stone, a new set a tenth of a second,
    // each in its own sector, some sectors quiet (the user, 12 Dec: "more realistic portal energy")
    float st = floor(uT * 10.0);
    float sector = floor((a + 3.14159) / 6.28318 * 9.0);
    float on = step(0.5, hash(vec2(sector, st)));
    float wob = noise(vec2(a * 14.0 + st * 3.7, r * 6.0 + st * 1.3));
    float arcL = 1.0 - smoothstep(0.0, 0.022, abs(wob - 0.5));
    float out_ = smoothstep(edge - 0.01, edge + 0.03, r) * smoothstep(1.0, 0.9, r);
    col += mix(uRimB, vec3(2.4, 2.8, 2.6), 0.6) * arcL * on * out_ * uOpen * 1.3;
    gl_FragColor = vec4(col, 1.0);
  }
`;

// the window's light on the road under it: a pool either side of it, stronger as it opens, breathing
const POOL_VERT = /* glsl */ `
  varying vec2 vP;
  void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const POOL_FRAG = /* glsl */ `
  uniform float uOpen, uT;
  uniform vec3 uRimA, uRimB;
  varying vec2 vP;
  void main() {
    // (x across the road, y along it, in the ring's radii)
    float d = length(vP * vec2(1.0, 0.75));
    float k = exp(-d * d * 3.2) * (0.85 + 0.15 * sin(uT * 3.1)) * uOpen;
    float streak = exp(-vP.x * vP.x * 14.0) * exp(-abs(vP.y) * 1.6) * uOpen;
    gl_FragColor = vec4(mix(uRimA, uRimB, 0.35) * (k * 0.11 + streak * 0.06), 1.0);
  }
`;

// the energy drawn into the window: motes spiralling in round its edge and gone through it
const MOTE_VERT = /* glsl */ `
  attribute vec3 aSeed;
  uniform float uT, uOpen, uPx, uYc;
  varying float vA;
  varying float vMix;
  void main() {
    float life = fract(aSeed.x + uT * (0.22 + aSeed.y * 0.18));
    float r = mix(1.55, 0.94, life * life);
    float ang = aSeed.z * 6.28318 + life * (2.2 + aSeed.y * 2.0);
    vec3 p = vec3(cos(ang) * r, sin(ang) * r + uYc, (aSeed.y - 0.5) * 0.5 * (1.0 - life));
    // (none below the road)
    float above = step(0.02, p.y);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uPx * (0.018 + 0.02 * aSeed.y) * (1.0 - life * 0.5) / max(0.1, -mv.z) * length(modelMatrix[0].xyz);
    vA = above * uOpen * smoothstep(0.0, 0.15, life) * (1.0 - smoothstep(0.85, 1.0, life));
    vMix = aSeed.y;
  }
`;
const MOTE_FRAG = /* glsl */ `
  uniform vec3 uRimA, uRimB;
  varying float vA;
  varying float vMix;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = dot(c, c) * 4.0;
    if (d > 1.0 || vA < 0.002) discard;
    float k = (1.0 - d) * (1.0 - d);
    gl_FragColor = vec4((mix(uRimA, uRimB, vMix) * 1.2 + vec3(0.6) * k) * k * vA, 1.0);
  }
`;
/** Added light that leaves the alpha alone (the window marks where the next world shows with it: PostFX). */
const ADD_LIGHT = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  blendEquationAlpha: THREE.AddEquation,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
  fog: false,
};

const _v = new THREE.Vector3();

export class BossGate {
  /** style: 'stone' | 'chrome'; renderer: to compile it up front (no stall when it opens). */
  constructor(style = 'stone') {
    const S = (this.S = STYLES[style] || STYLES.stone);
    this.style = style;
    const root = (this.root = new THREE.Group());
    root.name = 'boss-gate:' + style;
    root.visible = false;
    // (the ring's parts, built round a ring of radius 1 on the road at the origin, facing +z;
    // the whole scaled to the road it stands over)
    const body = (this.body = new THREE.Group());
    root.add(body);
    this._buildStone(S);
    // the window and the halo round it (radius 1, its centre YC up)
    const tex = (this.tex = null);
    const common = {
      uYc: { value: YC },
      uOpen: { value: 0 },
      uT: { value: 0 },
      uRimA: { value: new THREE.Vector3(...S.rimA) },
      uRimB: { value: new THREE.Vector3(...S.rimB) },
    };
    this.winMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: WINDOW_FRAG,
      uniforms: {
        ...common,
        map: { value: tex },
        uHasMap: { value: 0 },
        tLive: { value: null },
        uLive: { value: 0 },
        uAspect: { value: 16 / 9 },
        uImgAspect: { value: 16 / 9 },
        uZoom: { value: 1 },
        uSat: { value: 1.1 },
        uCon: { value: 1.05 },
        uExp: { value: 1 },
        uVig: { value: 0.2 },
        uVoid: { value: new THREE.Vector3(...S.rimA).multiplyScalar(0.15) },
      },
      side: THREE.DoubleSide,
      fog: false,
    });
    // (added light that leaves the alpha alone: the window's mark of where the next world
    // shows, below 0, mustn't be filled in by the energy over it)
    this.haloMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: HALO_FRAG,
      uniforms: { ...common, uRise: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      side: THREE.DoubleSide,
      fog: false,
    });
    // (the halo's uniforms are the window's own, but for uRise)
    for (const k of ['uYc', 'uOpen', 'uT', 'uRimA', 'uRimB']) this.haloMat.uniforms[k] = this.winMat.uniforms[k];
    const disc = new THREE.CircleGeometry(1, 96);
    this.win = new THREE.Mesh(disc, this.winMat);
    this.win.position.y = YC;
    this.win.frustumCulled = false;
    this.halo = new THREE.Mesh(disc, this.haloMat);
    this.halo.position.set(0, YC, 0.02);
    this.halo.renderOrder = 4;
    this.halo.frustumCulled = false;
    body.add(this.win, this.halo);
    // its light on the road, and the motes it draws in (the user, 12 Dec: "portal shaders, particle
    // effects and energy animations"; a quad and one draw of points, nothing lit by them)
    const shared = { uOpen: this.winMat.uniforms.uOpen, uT: this.winMat.uniforms.uT, uRimA: this.winMat.uniforms.uRimA, uRimB: this.winMat.uniforms.uRimB };
    this.poolMat = new THREE.ShaderMaterial({ vertexShader: POOL_VERT, fragmentShader: POOL_FRAG, uniforms: { ...shared }, ...ADD_LIGHT, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 3.8), this.poolMat);
    this.pool.rotation.x = -Math.PI / 2;
    this.pool.position.y = 0.004;
    this.pool.renderOrder = 3;
    this.pool.frustumCulled = false;
    const N = 110;
    const seed = new Float32Array(N * 3);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    mg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    this.moteMat = new THREE.ShaderMaterial({ vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG, uniforms: { ...shared, uPx: { value: 720 }, uYc: { value: YC } }, ...ADD_LIGHT });
    this.motes = new THREE.Points(mg, this.moteMat);
    this.motes.renderOrder = 5;
    this.motes.frustumCulled = false;
    body.add(this.pool, this.motes);
    this._loadPic(S.pic);
    this.state = null; // { t, s, d, r }
  }

  /** The stone (or chrome) of the ring: its blocks, trims, feet and crest; one mesh a material. */
  _buildStone(S) {
    const stone = [];
    const dark = [];
    const trim = [];
    const gems = [];
    const place = (geo, x, y, z, rz = 0, ry = 0) => {
      const g = geo.clone();
      g.rotateY(ry);
      g.rotateZ(rz);
      g.translate(x, y, z);
      return g;
    };
    // the blocks round the arc: alternately proud and set back, the keystone the biggest
    const n = 19;
    for (let i = 0; i < n; i++) {
      const a = A0 + ((i + 0.5) / n) * SPAN;
      const key = i === (n - 1) / 2;
      const len = (SPAN / n) * 1.1 * 0.94;
      const depth = key ? 0.3 : i % 2 ? 0.2 : 0.24;
      const thick = key ? 0.3 : i % 2 ? 0.19 : 0.22;
      const rr = 1.0 + thick / 2 + 0.02;
      const g = new THREE.BoxGeometry(thick, len, depth);
      (i % 2 ? dark : stone).push(place(g, Math.cos(a) * rr, YC + Math.sin(a) * rr, 0, a));
      // (spikes on the top half, pointing out)
      if (Math.sin(a) > 0.35 && i % 2 === 0) {
        const sp = new THREE.ConeGeometry(0.045, key ? 0.32 : 0.2, 6);
        sp.rotateZ(-Math.PI / 2);
        const out = rr + thick / 2 + (key ? 0.16 : 0.1);
        dark.push(place(sp, Math.cos(a) * out, YC + Math.sin(a) * out, 0, a));
      }
    }
    // the trims: gold (or lit) bands along the inner and outer edge, both faces
    for (const [r, tube] of [[1.012, 0.016], [1.27, 0.012]]) {
      for (const z of [-0.125, 0.125]) {
        const t = new THREE.TorusGeometry(r, tube, 6, 96, SPAN);
        t.rotateZ(A0);
        t.translate(0, YC, z);
        trim.push(t);
      }
    }
    // the feet: a pier each side where the ring meets the road, a gem on top
    for (const sx of [-1, 1]) {
      const x = sx * (FOOT + 0.16);
      stone.push(place(new THREE.BoxGeometry(0.42, 0.5, 0.46), x, 0.25, 0));
      dark.push(place(new THREE.BoxGeometry(0.5, 0.08, 0.54), x, 0.04, 0));
      dark.push(place(new THREE.BoxGeometry(0.48, 0.06, 0.52), x, 0.53, 0));
      gems.push(place(new THREE.OctahedronGeometry(0.075, 0), x, 0.66, 0));
    }
    // the keystone's crest disc
    trim.push(place(new THREE.CylinderGeometry(0.11, 0.11, 0.33, 24).rotateX(Math.PI / 2), 0, YC + 1.17, 0));
    gems.push(place(new THREE.OctahedronGeometry(0.05, 0), 0, YC + 1.17, -0.18));
    gems.push(place(new THREE.OctahedronGeometry(0.05, 0), 0, YC + 1.17, 0.18));
    const std = (color, rough, metal, emissive = 0) =>
      new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: rough, metalness: metal, emissive: new THREE.Color(color), emissiveIntensity: emissive });
    const mats = (this.mats = {
      stone: std(S.stone, this.style === 'chrome' ? 0.25 : 0.92, this.style === 'chrome' ? 0.6 : 0),
      dark: std(S.stoneDark, this.style === 'chrome' ? 0.3 : 0.95, this.style === 'chrome' ? 0.7 : 0),
      trim: std(S.trim, 0.35, 0.85, S.trimGlow),
      gem: new THREE.MeshBasicMaterial({ color: new THREE.Color(...S.gem), toneMapped: false }),
    });
    // (lit from the window: its energy's colour on the stone, faint)
    for (const m of [mats.stone, mats.dark]) {
      m.emissive.setRGB(...S.rimA).multiplyScalar(0.05);
      m.emissiveIntensity = 1;
    }
    for (const [list, mat, shadow] of [[stone, mats.stone, true], [dark, mats.dark, true], [trim, mats.trim, false], [gems, mats.gem, false]]) {
      const geo = mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => {
        // (one set of attributes for all: position, normal, uv)
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        return g;
      }), false);
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = shadow;
      m.receiveShadow = shadow;
      this.body.add(m);
    }
    // the crown banners down the feet, to the oncoming road (the crest, Doom City's)
    if (S.banners && typeof document !== 'undefined') {
      const bm = (this.mats.banner = bannerMaterial());
      for (const sx of [-1, 1]) {
        for (const z of [-0.24, 0.24]) {
          const b = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.6), bm);
          b.position.set(sx * (FOOT + 0.16), 0.86, z);
          this.body.add(b);
        }
      }
      // (and high on the ring, either side of the crown)
      for (const sx of [-1, 1]) {
        const a = Math.PI / 2 + sx * 0.62;
        const b = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.42), bm);
        b.position.set(Math.cos(a) * 1.13, YC + Math.sin(a) * 1.13 - 0.33, -0.15);
        this.body.add(b);
      }
    }
  }

  _loadPic(name) {
    const url = portalPic(name);
    if (!url) return;
    new THREE.TextureLoader().load(url, (t) => {
      // (the picture as the screen had it: its grading taken back in the shader, not by three)
      t.colorSpace = THREE.NoColorSpace;
      t.minFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      this.tex = t;
      this.winMat.uniforms.map.value = t;
      this.winMat.uniforms.uHasMap.value = 1;
      this.winMat.uniforms.uImgAspect.value = t.image.width / t.image.height;
    });
  }

  /** The next world drawn live through the window (race/PortalView.js: its finished picture), or the still (null). */
  setLive(tex) {
    this.winMat.uniforms.tLive.value = tex;
    this.winMat.uniforms.uLive.value = tex ? 1 : 0;
  }

  /**
   * Where the window is on the screen (camera's), as a pixel rectangle of a w x h picture with
   * a margin, or null when none of it is in view; the whole picture when the camera is too near
   * to tell (a point of its rim behind the lens).
   */
  screenRect(camera, w, h) {
    const st = this.state;
    if (!st || !this.win.visible) return null;
    this.root.updateMatrixWorld(true);
    const m = this.win.matrixWorld;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      // (the part above the road: the window's foot is cut off by it)
      _v.set(Math.cos(a) * 1.04, Math.max(-YC, Math.sin(a) * 1.04), 0).applyMatrix4(m);
      _v.applyMatrix4(camera.matrixWorldInverse);
      if (_v.z > -camera.near) return { x: 0, y: 0, w, h };
      _v.applyMatrix4(camera.projectionMatrix);
      x0 = Math.min(x0, _v.x);
      x1 = Math.max(x1, _v.x);
      y0 = Math.min(y0, _v.y);
      y1 = Math.max(y1, _v.y);
    }
    if (x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1) return null;
    const px = (u, n) => Math.min(n, Math.max(0, Math.round((u * 0.5 + 0.5) * n)));
    const pad = Math.ceil(Math.max(w, h) * 0.02);
    const rx = Math.max(0, px(x0, w) - pad), ry = Math.max(0, px(y0, h) - pad);
    const rw = Math.min(w, px(x1, w) + pad) - rx, rh = Math.min(h, px(y1, h) + pad) - ry;
    return rw > 0 && rh > 0 ? { x: rx, y: ry, w: rw, h: rh } : null;
  }

  /** The picture through the window (for the crossing's held frame): its URL, or null. */
  get picUrl() {
    return portalPic(this.S.pic);
  }

  /** Stand it across the road at s (track: the road), rising out of it. */
  open(track, s) {
    const hw = track.hwAt(track.indexAt(track.wrapS(s)));
    this.state = { t: 0, s: track.wrapS(s), r: (hw + GATE.room) / FOOT };
    this._place(track);
    this.root.visible = true;
  }

  /** Take it away. */
  close() {
    this.state = null;
    this.root.visible = false;
  }

  /** Its window fully open. */
  get isOpen() {
    return !!this.state && this.state.t >= GATE.rise + GATE.open;
  }

  _place(track) {
    const st = this.state;
    const fr = track.frameAt(st.s);
    this.root.position.set(fr.x, fr.y, fr.z);
    this.root.rotation.set(0, fr.heading, 0);
    this.root.scale.setScalar(st.r);
  }

  /** Per frame: the rise, the window opening, the swirl. post: the game's PostFX (its grading). */
  update(dt, camera, post) {
    const st = this.state;
    if (!st) return;
    st.t += dt;
    const u = this.winMat.uniforms;
    u.uT.value += dt;
    const rise = Math.min(1, st.t / GATE.rise);
    const k = 1 - (1 - rise) ** 3;
    this.body.position.y = -(1 + YC + 0.4) * (1 - k);
    this.haloMat.uniforms.uRise.value = rise;
    const open = Math.max(0, Math.min(1, (st.t - GATE.rise) / GATE.open));
    u.uOpen.value = open <= 0 ? 0 : 0.04 + 0.96 * (1 - (1 - open) ** 2);
    this.win.visible = open > 0;
    // (the screen's shape and this world's grading, to take the picture back through)
    u.uAspect.value = camera?.aspect || 16 / 9;
    const p = post?.params;
    if (p) {
      u.uSat.value = p.saturation ?? 1.1;
      u.uCon.value = p.contrast ?? 1.05;
      u.uExp.value = p.exposure ?? 1;
      u.uVig.value = p.vignette ?? 0.2;
    }
    // (the gems and the trims' light breathing)
    this.mats.gem.color.setRGB(...this.S.gem).multiplyScalar(0.8 + 0.3 * Math.sin(u.uT.value * 5));
    // (the motes' size: the picture's height in pixels, as the scene is drawn)
    this.moteMat.uniforms.uPx.value = (post?.rtScene?.height || 720) * (camera?.projectionMatrix?.elements[5] || 1.7) * 0.5;
  }

  /** How far the camera is short of the ring's face along the road (m; negative: through it). */
  cameraShort(camera) {
    if (!this.state) return Infinity;
    const r = this.root;
    _v.copy(camera.position).sub(r.position);
    return -(_v.x * Math.sin(r.rotation.y) + _v.z * Math.cos(r.rotation.y));
  }

  /** Ready the shaders (before it is first seen: no stall when it opens). */
  precompile(renderer, camera, scene) {
    const was = this.root.visible;
    this.root.visible = true;
    this.win.visible = true;
    try {
      renderer.compile(this.root, camera, scene);
    } catch {
      /* (a browser that can't: it compiles when first seen) */
    }
    this.root.visible = was;
  }

  dispose() {
    this.root.parent?.remove(this.root);
    this.root.traverse((o) => o.geometry?.dispose?.());
    for (const m of Object.values(this.mats)) {
      m.map?.dispose?.();
      m.dispose();
    }
    this.winMat.dispose();
    this.haloMat.dispose();
    this.poolMat.dispose();
    this.moteMat.dispose();
    this.tex?.dispose?.();
  }
}
