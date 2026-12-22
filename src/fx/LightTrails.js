import * as THREE from 'three';

/**
 * Light trails (22 Dec 2026, as in Need for Speed Unbound and No Limits): at
 * speed after dark the tail lamps draw red lines behind an auto, following
 * the way it went; longer and brighter on nitro and under braking. One mesh
 * for the nearest few vehicles, camera-facing ribbons, one draw call.
 *
 * The camera rides a few metres behind, so of a trail drawn true to size only
 * the last sixth of a second shows, and that is always straight (the user,
 * 23 Dec: "not bending when I change direction"). So a trail is the last
 * three quarters of a second of driving, drawn at `near` of its length with
 * all of its sideways movement kept: it swings out on a change of lane and
 * curls through a bend, in the few metres there are to see it in.
 */
export const TRAIL = {
  autos: 7, // the nearest ones
  points: 22, // along each ribbon
  step: 0.9, // m: how often the way is noted down
  wide: 0.05, // m: half a ribbon's width at the lamp (it spreads to three times that)
  out: 0.14, // m behind the lamp and `up` over its middle: where one starts, clear of the bodywork
  up: 0.09,
  from: 17, // m/s: none below
  full: 36, // … all of it from here
  secs: 0.75, // s of travel each remembers (on nitro: secsNitro)
  secsNitro: 0.85,
  most: 36, // m of travel: never more
  near: 0.32, // how much of that length it is drawn at
  sway: 1.15, // … and how much of its way sideways
  swayMost: 2.7, // m: never further out than this
  ahead: 3, // m of the way just driven that say which way is straight back
};

/** How strong a trail is at this speed (0..1). */
export const trailAt = (speed) => {
  const k = Math.max(0, Math.min(1, (speed - TRAIL.from) / (TRAIL.full - TRAIL.from)));
  return k * k * (3 - 2 * k);
};

const vert = /* glsl */ `
  attribute vec3 dir;
  attribute vec3 aux; // (which side of the ribbon, how bright, how far along it: 0 the lamp .. 1 the end)
  uniform float uWide;
  varying float vA;
  varying float vSide;
  varying float vT;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 d = (modelViewMatrix * vec4(dir, 0.0)).xyz;
    vec3 across = cross(d, mv.xyz);
    float l = length(across);
    float far = -mv.z;
    // (never thinner than a pixel or so, far off, or it would crawl)
    if (l > 1e-5) mv.xyz += across / l * aux.x * (uWide * (1.0 + 2.0 * aux.z) + far * 0.0011);
    vSide = aux.x;
    vT = aux.z;
    // (right past the lens a ribbon would be a red slab: gone by then)
    vA = aux.y * smoothstep(1.4, 4.2, far);
    gl_Position = projectionMatrix * mv;
  }
`;
const frag = /* glsl */ `
  uniform vec3 uColor;
  varying float vA;
  varying float vSide;
  varying float vT;
  void main() {
    // a thin hot line in a soft glow, the line gone before the glow is
    float e = max(1.0 - vSide * vSide, 0.0); // (a hair below 0 at the edge, it would be no number at all to pow)
    float glow = e * e * 0.42;
    float core = pow(e, 9.0) * max(1.0 - vT, 0.0);
    float a = vA * (glow + core * 0.75);
    if (a < 0.004) discard;
    // (it covers a little of what is behind it: red light added to a green bumper would be orange)
    gl_FragColor = vec4(uColor * a + vec3(0.95, 0.32, 0.2) * vA * core * core * 0.7, min(a * 0.75, 0.8));
  }
`;

export class LightTrails {
  constructor(scene) {
    const ribbons = TRAIL.autos * 2;
    const nv = ribbons * TRAIL.points * 2;
    this.pos = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.dir = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aux = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const idx = [];
    for (let r = 0; r < ribbons; r++) {
      for (let p = 0; p < TRAIL.points - 1; p++) {
        const a = (r * TRAIL.points + p) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos);
    g.setAttribute('dir', this.dir);
    g.setAttribute('aux', this.aux);
    g.setIndex(idx);
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uWide: { value: TRAIL.wide }, uColor: { value: new THREE.Color(1.5, 0.06, 0.045) } },
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.name = 'lightTrails';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.ways = new Map(); // vehicle -> the way it came: [x, y, z, heading], newest first
  }

  clear() {
    this.ways.clear();
    this.mesh.visible = false;
  }

  /** Per frame. list: the lit vehicles near the camera, nearest first ({ of, x, y, z, h, half, tail, speed, nitro }: Game._streetLights); k: 0 by day .. 1. */
  update(list, k) {
    let r = 0;
    const seen = (this._seen ||= new Set());
    seen.clear();
    if (k > 0.01) {
      for (const it of list) {
        if (seen.size >= TRAIL.autos) break;
        seen.add(it.of);
        const way = this._note(it);
        const a = trailAt(it.speed) * k;
        if (a < 0.02) continue;
        const len = Math.min(TRAIL.most, it.speed * (it.nitro ? TRAIL.secsNitro : TRAIL.secs));
        const bright = a * (0.5 + 0.35 * it.tail + (it.nitro ? 0.3 : 0));
        const [tx, tz] = this._going(it, way);
        for (const side of it.half > 0.05 ? [-1, 1] : [0]) this._ribbon(r++, it, way, tx, tz, side * it.half, len, bright);
      }
    }
    for (const v of this.ways.keys()) if (!seen.has(v)) this.ways.delete(v);
    this.mesh.visible = r > 0;
    if (!r) return;
    this.geo.setDrawRange(0, r * (TRAIL.points - 1) * 6);
    for (const at of [this.pos, this.dir, this.aux]) at.needsUpdate = true;
  }

  /** The way this vehicle came, a point every step (a rescue or a rewind starts a new one). */
  _note(it) {
    let way = this.ways.get(it.of);
    if (!way) this.ways.set(it.of, (way = []));
    const last = way[0];
    const d = last ? Math.hypot(it.x - last[0], it.y - last[1], it.z - last[2]) : Infinity;
    if (d > 9) way.length = 0;
    if (d > TRAIL.step) {
      way.unshift([it.x, it.y, it.z, it.h]);
      const most = Math.ceil(TRAIL.most / TRAIL.step) + 3;
      if (way.length > most) way.length = most;
    }
    return way;
  }

  /** Which way it is going now, from the last few metres of its way (a slide goes one way and points another). */
  _going(it, way) {
    let px = it.x;
    let pz = it.z;
    let left = TRAIL.ahead;
    for (const w of way) {
      const d = Math.hypot(w[0] - px, w[2] - pz);
      if (d >= left) {
        px += ((w[0] - px) * left) / d;
        pz += ((w[2] - pz) * left) / d;
        break;
      }
      left -= d;
      px = w[0];
      pz = w[2];
    }
    const dx = it.x - px;
    const dz = it.z - pz;
    const l = Math.hypot(dx, dz);
    return l > 0.3 ? [dx / l, dz / l] : [Math.sin(it.h), Math.cos(it.h)];
  }

  /**
   * One lamp's ribbon: from the lamp now, back along the way, `points` evenly
   * spaced over `len` m of it; each drawn nearer along the way it is going
   * (tx, tz), its distance to the side kept.
   */
  _ribbon(r, it, way, tx, tz, lat, len, bright) {
    const P = this.pos.array;
    const D = this.dir.array;
    const A = this.aux.array;
    const n = TRAIL.points;
    let seg = 0; // (way[seg] is the point behind the one we're at)
    let px = it.x;
    let py = it.y;
    let pz = it.z;
    let ph = it.h;
    const gap = len / (n - 1);
    let ox = 0;
    let oz = 0;
    let oy = 0;
    let out = false;
    for (let p = 0; p < n; p++) {
      let need = p ? gap : 0;
      while (need > 1e-6 && !out) {
        const w = way[seg];
        if (!w) {
          out = true;
          break;
        }
        const d = Math.hypot(w[0] - px, w[1] - py, w[2] - pz);
        if (d <= need) {
          need -= d;
          [px, py, pz, ph] = w;
          seg++;
        } else {
          const t = need / d;
          px += (w[0] - px) * t;
          py += (w[1] - py) * t;
          pz += (w[2] - pz) * t;
          ph += Math.atan2(Math.sin(w[3] - ph), Math.cos(w[3] - ph)) * t;
          need = 0;
        }
      }
      const rx = px - it.x;
      const rz = pz - it.z;
      const along = (rx * tx + rz * tz) * TRAIL.near;
      const side = TRAIL.swayMost * Math.tanh(((rx * tz - rz * tx) * TRAIL.sway) / TRAIL.swayMost);
      const out0 = TRAIL.out * (1 - p / (n - 1)); // (off the lamp's glass)
      const x = it.x - Math.sin(it.h) * out0 + tx * along + tz * side + Math.cos(ph) * lat;
      const y = it.y + TRAIL.up + (py - it.y) * TRAIL.near;
      const z = it.z - Math.cos(it.h) * out0 + tz * along - tx * side - Math.sin(ph) * lat;
      const a = out ? 0 : bright * (1 - p / (n - 1)) ** 1.25;
      const o = (r * n + p) * 2;
      for (let e = 0; e < 2; e++) {
        const q = o + e;
        P[q * 3] = x;
        P[q * 3 + 1] = y;
        P[q * 3 + 2] = z;
        const dx = p ? x - ox : -Math.sin(it.h);
        const dy = p ? y - oy : 0;
        const dz = p ? z - oz : -Math.cos(it.h);
        D[q * 3] = dx;
        D[q * 3 + 1] = dy;
        D[q * 3 + 2] = dz;
        A[q * 3] = e ? 1 : -1;
        A[q * 3 + 1] = a;
        A[q * 3 + 2] = p / (n - 1);
      }
      ox = x;
      oy = y;
      oz = z;
    }
  }
}
