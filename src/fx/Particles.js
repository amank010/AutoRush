import * as THREE from 'three';

const vert = /* glsl */ `
  attribute float size;
  attribute vec4 rgba;
  varying vec4 vColor;
  uniform float scale;
  uniform float nearFade;
  void main() {
    vColor = rgba;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float z = max(0.1, -mv.z);
    gl_PointSize = size * scale / z;
    // (a smoke sprite drifting into the lens fades rather than fill the screen)
    vColor.a *= mix(1.0, smoothstep(1.5, 6.0, z - size * 0.5), nearFade);
    gl_Position = projectionMatrix * mv;
  }
`;
const frag = /* glsl */ `
  varying vec4 vColor;
  uniform float softness;
  uniform float light;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c) * 2.0;
    float a = 1.0 - smoothstep(softness, 1.0, d);
    if (a <= 0.001) discard;
    gl_FragColor = vec4(vColor.rgb * light, vColor.a * a);
  }
`;

/**
 * Smoke and dust drawn soft (2026-12-05, the user: "the smoke and dust are in
 * circles, they should be soft and random waves flowing"): no disc, no rim.
 * Each point is a soft body (a gaussian) torn into wisps by two layers of noise
 * that drift through it at their own speeds and curl its edge, turned its own
 * way and with its own patch of the noise (its seed), lit a little from above.
 * As it ages it thins out from the middle and its wisps spread. dense: how thick
 * the middle is (the crash clouds more than a puff of exhaust).
 */
const smokeVert = /* glsl */ `
  attribute float size;
  attribute vec4 rgba;
  attribute float seed;
  varying vec4 vColor;
  varying float vSeed;
  uniform float scale;
  uniform float nearFade;
  uniform float lensNear;
  void main() {
    vColor = rgba;
    vSeed = seed;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float z = max(0.1, -mv.z);
    gl_PointSize = size * scale / z;
    // (a cloud drifting into the lens fades rather than fill the screen)
    vColor.a *= mix(1.0, smoothstep(lensNear, lensNear * 3.75, z - size * 0.5), nearFade);
    gl_Position = projectionMatrix * mv;
  }
`;
const smokeFrag = /* glsl */ `
  uniform sampler2D noiseMap;
  uniform float time;
  uniform float light;
  uniform float dense;
  varying vec4 vColor;
  varying float vSeed;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float an = vSeed * 6.2831;
    float ca = cos(an), sa = sin(an);
    vec2 r = vec2(c.x * ca - c.y * sa, c.x * sa + c.y * ca);
    vec2 uv = r * 0.85 + vec2(vSeed * 3.71, vSeed * 1.37);
    float n1 = texture2D(noiseMap, uv + vec2(time * 0.045, -time * 0.1)).r;
    float n2 = texture2D(noiseMap, uv * 2.4 + vec2(-time * 0.08, time * 0.06) + n1 * 0.4).r;
    // (the body's edge pushed in and out by the noise: never a circle)
    float d = length(r * 2.0 + (vec2(n1, n2) - 0.5) * 0.7);
    float body = exp(-d * d * 2.6);
    float wisp = smoothstep(0.2, 0.78, n1 * 0.6 + n2 * 0.4 + body * 0.3);
    float a = body * mix(wisp, 1.0, dense * body);
    if (a < 0.004) discard;
    // (a little lighter on top, where the sky is)
    float shade = 0.84 + 0.26 * (1.0 - gl_PointCoord.y) - 0.08 * (1.0 - wisp);
    gl_FragColor = vec4(vColor.rgb * shade * light, vColor.a * min(1.0, a * 1.45));
  }
`;

/**
 * Fire: each point a tongue of flame, round at its root and drawn up to a
 * ragged tip, torn about by turbulence rising through it (a scrolling noise),
 * hottest low down and while young: pale yellow, orange, red, cooling as it
 * rises and ages to soot. Laid over what's behind it (premultiplied), never
 * added on: however many tongues pile up they're never brighter than the
 * hottest flame's own colour (a soft bloom), so what's in or behind the fire
 * (a round going in) is still there to see.
 */
const fireVert = /* glsl */ `
  attribute float size;
  attribute vec4 rgba;
  varying vec4 vData;
  uniform float scale;
  void main() {
    vData = rgba;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float z = max(0.1, -mv.z);
    gl_PointSize = size * scale / z;
    // (a flame drifting into the lens fades rather than fill the screen)
    vData.w *= smoothstep(0.6, 2.4, z - size * 0.4);
    gl_Position = projectionMatrix * mv;
  }
`;
const fireFrag = /* glsl */ `
  uniform sampler2D noiseMap;
  uniform float time;
  uniform float glow;
  uniform float light;
  varying vec4 vData; // the heat it started with, a seed, its age (0..1), how opaque
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    c.y = -c.y;
    float seed = vData.y * 61.7;
    vec2 uv = c * 0.8 + vec2(seed * 0.37, seed * 0.11);
    float n = texture2D(noiseMap, uv + vec2(0.0, -time * 0.6)).r * 0.62
            + texture2D(noiseMap, uv * 2.2 + vec2(seed * 0.5, -time * 1.5)).r * 0.38;
    vec2 q = c * 2.0;
    q.x *= 1.0 + max(0.0, q.y) * 0.75;
    float d = length(q - vec2(0.0, -0.1)) + (n - 0.5) * 1.0;
    float body = 1.0 - smoothstep(0.25, 0.95, d);
    float a = body * vData.w;
    if (a < 0.004) discard;
    // (hottest low in it and young; cooler up its tongue, at its ragged edge, and in pockets of
    // the turbulence, where it's soot already)
    float heat = vData.x * (1.0 - vData.z * 1.05) * (0.7 + 0.5 * smoothstep(0.9, -0.6, q.y)) * (0.3 + 0.95 * n) * (0.4 + 0.6 * body);
    heat = clamp(heat, 0.0, 1.2);
    vec3 col = mix(vec3(0.05, 0.04, 0.035), vec3(0.55, 0.1, 0.03), smoothstep(0.05, 0.32, heat));
    col = mix(col, vec3(1.0, 0.4, 0.07), smoothstep(0.3, 0.66, heat));
    col = mix(col, vec3(1.0, 0.74, 0.36), smoothstep(0.66, 1.08, heat));
    // its own light (flame), or soot, lit by the day
    float lit = smoothstep(0.12, 0.42, heat);
    col *= mix(light, glow * (0.6 + 0.7 * heat), lit);
    gl_FragColor = vec4(col * a, a * 0.85);
  }
`;

/** A tiling value noise (three octaves), for the fire's turbulence. */
function noiseTexture(size = 64) {
  let seed = 1234567;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) & 0xffffff) / 0xffffff;
  const lattice = (n) => Float32Array.from({ length: n * n }, rnd);
  const octave = (g, n, x, y) => {
    const fx = (x / size) * n;
    const fy = (y / size) * n;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const sx = (fx - x0) * (fx - x0) * (3 - 2 * (fx - x0));
    const sy = (fy - y0) * (fy - y0) * (3 - 2 * (fy - y0));
    const at = (i, j) => g[(j % n) * n + (i % n)];
    const a = at(x0, y0);
    const b = at(x0 + 1, y0);
    const c = at(x0, y0 + 1);
    const d = at(x0 + 1, y0 + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const g1 = lattice(8);
  const g2 = lattice(16);
  const g3 = lattice(32);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = octave(g1, 8, x, y) * 0.55 + octave(g2, 16, x, y) * 0.3 + octave(g3, 32, x, y) * 0.15;
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(v * 255);
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** One pool of CPU-simulated point particles drawn in a single call. */
class Pool {
  constructor(scene, max, additive, softness, shader = null) {
    this.max = max;
    this.count = 0;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.size1 = new Float32Array(max);
    this.col = new Float32Array(max * 4);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.seed = new Float32Array(max);
    this.geo = new THREE.BufferGeometry();
    this.seedAttr = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('seed', this.seedAttr);
    this.posAttr = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('size', this.sizeAttr);
    this.geo.setAttribute('rgba', this.colAttr);
    // (age: its colour's blue is how far through its life it is, for a shader that colours by that: fire)
    this.age = !!shader?.age;
    this.mat = new THREE.ShaderMaterial({
      // light: how lit the scene is (smoke and dust are unlit sprites; at
      // night they would glow): 1 by day, low at night. Glows stay at 1.
      uniforms: { scale: { value: 400 }, softness: { value: softness }, light: { value: 1 }, nearFade: { value: additive ? 0 : 1 }, ...shader?.uniforms },
      vertexShader: shader ? shader.vert : vert,
      fragmentShader: shader ? shader.frag : frag,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      ...shader?.blend,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = shader?.order ?? (additive ? 5 : 4);
    scene.add(this.points);
  }

  spawn(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, drag = 1, grav = 0) {
    let i;
    if (this.count < this.max) i = this.count++;
    else i = Math.floor(Math.random() * this.max);
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size0[i] = s0;
    this.size1[i] = s1;
    this.col.set([r, g, b, a], i * 4);
    this.drag[i] = drag;
    this.grav[i] = grav;
    this.seed[i] = Math.random();
  }

  update(dt) {
    const P = this.posAttr.array;
    const SD = this.seedAttr.array;
    const S = this.sizeAttr.array;
    const Cc = this.colAttr.array;
    let n = this.count;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // swap-remove
        n--;
        this.copy(n, i);
        i--;
        continue;
      }
      const k = i * 3;
      const damp = Math.exp(-this.drag[i] * dt);
      this.v[k] *= damp;
      this.v[k + 1] = this.v[k + 1] * damp - this.grav[i] * dt;
      this.v[k + 2] *= damp;
      this.p[k] += this.v[k] * dt;
      this.p[k + 1] += this.v[k + 1] * dt;
      this.p[k + 2] += this.v[k + 2] * dt;
    }
    this.count = n;
    for (let i = 0; i < n; i++) {
      const t = 1 - this.life[i] / this.maxLife[i];
      P[i * 3] = this.p[i * 3];
      P[i * 3 + 1] = this.p[i * 3 + 1];
      P[i * 3 + 2] = this.p[i * 3 + 2];
      S[i] = this.size0[i] + (this.size1[i] - this.size0[i]) * t;
      SD[i] = this.seed[i];
      Cc[i * 4] = this.col[i * 4];
      Cc[i * 4 + 1] = this.col[i * 4 + 1];
      Cc[i * 4 + 2] = this.age ? t : this.col[i * 4 + 2];
      Cc[i * 4 + 3] = this.col[i * 4 + 3] * (1 - t) * Math.min(1, t * 8);
    }
    this.geo.setDrawRange(0, n);
    this.posAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.seedAttr.needsUpdate = true;
  }

  copy(from, to) {
    for (let k = 0; k < 3; k++) {
      this.p[to * 3 + k] = this.p[from * 3 + k];
      this.v[to * 3 + k] = this.v[from * 3 + k];
    }
    this.seed[to] = this.seed[from];
    for (let k = 0; k < 4; k++) this.col[to * 4 + k] = this.col[from * 4 + k];
    this.life[to] = this.life[from];
    this.maxLife[to] = this.maxLife[from];
    this.size0[to] = this.size0[from];
    this.size1[to] = this.size1[from];
    this.drag[to] = this.drag[from];
    this.grav[to] = this.grav[from];
  }

  /** Every one carried by M (a Doomsday portal's crossing: Particles.carry). */
  carry(M) {
    const e = M.elements;
    const { p, v } = this;
    for (let i = 0, k = 0; i < this.count; i++, k += 3) {
      const x = p[k], y = p[k + 1], z = p[k + 2];
      p[k] = e[0] * x + e[4] * y + e[8] * z + e[12];
      p[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      p[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const vx = v[k], vy = v[k + 1], vz = v[k + 2];
      v[k] = e[0] * vx + e[4] * vy + e[8] * vz;
      v[k + 1] = e[1] * vx + e[5] * vy + e[9] * vz;
      v[k + 2] = e[2] * vx + e[6] * vy + e[10] * vz;
    }
  }

  clear() {
    this.count = 0;
    this.geo.setDrawRange(0, 0);
  }
}

/**
 * Sparks as streaks: each a thin ribbon from where it was a moment ago to
 * where it is, turned to face the camera, white-hot at its head and orange
 * down its tail (a spark off metal is a line of fire, not a dot). The CPU
 * moves the heads; the vertex shader lays each ribbon out, never thinner
 * than a pixel and a half so one far down the road still shows.
 */
const streakVert = /* glsl */ `
  attribute vec3 trail; // head minus tail
  attribute vec2 corner; // x: 0 tail .. 1 head; y: -1 .. 1 across
  attribute vec4 rgba;
  attribute float width;
  uniform float scale;
  varying vec4 vC;
  varying vec2 vK;
  void main() {
    vec4 mvH = viewMatrix * vec4(position, 1.0);
    vec4 mvT = viewMatrix * vec4(position - trail, 1.0);
    vec4 mv = mix(mvT, mvH, corner.x);
    vec3 d = mvH.xyz - mvT.xyz + vec3(1e-5, 0.0, 0.0);
    vec3 side = normalize(cross(d, mv.xyz));
    float w = max(width, 1.5 * max(0.1, -mv.z) / scale);
    mv.xyz += side * corner.y * w * 0.5;
    vC = rgba;
    vK = corner;
    gl_Position = projectionMatrix * mv;
  }
`;
const streakFrag = /* glsl */ `
  uniform float light;
  varying vec4 vC;
  varying vec2 vK;
  void main() {
    float across = 1.0 - vK.y * vK.y;
    float head = vK.x * vK.x;
    vec3 c = mix(vC.rgb * vec3(1.0, 0.55, 0.18), vec3(1.0, 0.94, 0.78) * 1.7, head * head);
    float a = across * mix(0.1, 1.0, head) * vC.a;
    gl_FragColor = vec4(c * a * light, a);
  }
`;

class Streaks {
  constructor(scene, max) {
    this.max = max;
    this.count = 0;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.width = new Float32Array(max);
    this.stretch = new Float32Array(max);
    this.col = new Float32Array(max * 3);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    const g = (this.geo = new THREE.BufferGeometry());
    const attr = (n) => new THREE.BufferAttribute(new Float32Array(max * 4 * n), n).setUsage(THREE.DynamicDrawUsage);
    this.posAttr = attr(3);
    this.trailAttr = attr(3);
    this.colAttr = attr(4);
    this.widthAttr = attr(1);
    const corner = new Float32Array(max * 8);
    const index = [];
    for (let i = 0; i < max; i++) {
      corner.set([0, -1, 0, 1, 1, -1, 1, 1], i * 8);
      const b = i * 4;
      index.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    g.setAttribute('position', this.posAttr);
    g.setAttribute('trail', this.trailAttr);
    g.setAttribute('rgba', this.colAttr);
    g.setAttribute('width', this.widthAttr);
    g.setAttribute('corner', new THREE.BufferAttribute(corner, 2));
    g.setIndex(index);
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 400 }, light: { value: 1 } },
      vertexShader: streakVert,
      fragmentShader: streakFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
  }

  /** stretch: how many seconds of its flight the streak shows (its length is its speed times that). */
  spawn(x, y, z, vx, vy, vz, life, width, stretch, r, g, b, drag = 1.2, grav = 9) {
    let i;
    if (this.count < this.max) i = this.count++;
    else i = Math.floor(Math.random() * this.max);
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.life[i] = life;
    this.maxLife[i] = life;
    this.width[i] = width;
    this.stretch[i] = stretch;
    this.col.set([r, g, b], i * 3);
    this.drag[i] = drag;
    this.grav[i] = grav;
  }

  update(dt) {
    let n = this.count;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        n--;
        this.copy(n, i);
        i--;
        continue;
      }
      const k = i * 3;
      const damp = Math.exp(-this.drag[i] * dt);
      this.v[k] *= damp;
      this.v[k + 1] = this.v[k + 1] * damp - this.grav[i] * dt;
      this.v[k + 2] *= damp;
      this.p[k] += this.v[k] * dt;
      this.p[k + 1] += this.v[k + 1] * dt;
      this.p[k + 2] += this.v[k + 2] * dt;
    }
    this.count = n;
    const P = this.posAttr.array, T = this.trailAttr.array, C = this.colAttr.array, W = this.widthAttr.array;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      const vx = this.v[k], vy = this.v[k + 1], vz = this.v[k + 2];
      const sp = Math.hypot(vx, vy, vz) || 1e-6;
      // (never a dot, never a laser: 5 cm to 60 cm)
      const len = Math.min(0.6, Math.max(0.05, sp * this.stretch[i]));
      const t = 1 - this.life[i] / this.maxLife[i];
      const a = (1 - t * t) * Math.min(1, t * 12 + 0.4);
      for (let c = 0; c < 4; c++) {
        const j = i * 4 + c;
        P.set([this.p[k], this.p[k + 1], this.p[k + 2]], j * 3);
        T.set([(vx / sp) * len, (vy / sp) * len, (vz / sp) * len], j * 3);
        C.set([this.col[k], this.col[k + 1], this.col[k + 2], a], j * 4);
        W[j] = this.width[i];
      }
    }
    this.geo.setDrawRange(0, n * 6);
    this.posAttr.needsUpdate = this.trailAttr.needsUpdate = this.colAttr.needsUpdate = this.widthAttr.needsUpdate = true;
  }

  copy(from, to) {
    for (let k = 0; k < 3; k++) {
      this.p[to * 3 + k] = this.p[from * 3 + k];
      this.v[to * 3 + k] = this.v[from * 3 + k];
      this.col[to * 3 + k] = this.col[from * 3 + k];
    }
    this.life[to] = this.life[from];
    this.maxLife[to] = this.maxLife[from];
    this.width[to] = this.width[from];
    this.stretch[to] = this.stretch[from];
    this.drag[to] = this.drag[from];
    this.grav[to] = this.grav[from];
  }

  /** Every one carried by M (a Doomsday portal's crossing: Particles.carry). */
  carry(M) {
    const e = M.elements;
    const { p, v } = this;
    for (let i = 0, k = 0; i < this.count; i++, k += 3) {
      const x = p[k], y = p[k + 1], z = p[k + 2];
      p[k] = e[0] * x + e[4] * y + e[8] * z + e[12];
      p[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      p[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const vx = v[k], vy = v[k + 1], vz = v[k + 2];
      v[k] = e[0] * vx + e[4] * vy + e[8] * vz;
      v[k + 1] = e[1] * vx + e[5] * vy + e[9] * vz;
      v[k + 2] = e[2] * vx + e[6] * vy + e[10] * vz;
    }
  }

  clear() {
    this.count = 0;
    this.geo.setDrawRange(0, 0);
  }
}

export class Particles {
  constructor(scene) {
    this.streaks = new Streaks(scene, 500); // sparks: lines of fire
    // (smoke and dust: soft wisps drifting, smokeFrag; one noise and one clock for both)
    const noise = noiseTexture(128);
    this.smokeTime = { value: 0 };
    const soft = (dense, lensNear) => ({ vert: smokeVert, frag: smokeFrag, uniforms: { noiseMap: { value: noise }, time: this.smokeTime, dense: { value: dense }, lensNear: { value: lensNear } } });
    this.smoke = new Pool(scene, 700, false, 0.05, soft(0.15, 1.5)); // exhaust, tyre smoke, kicked-up dust
    this.glow = new Pool(scene, 700, true, 0.0); // sparks, nitro, bursts: small and quick
    this.puffs = new Pool(scene, 700, false, 0, soft(0.55, 1.2)); // crash smoke and dust
    // fire (wrecks burning, fireballs): laid over the smoke, under the glows
    this.fire = new Pool(scene, 900, false, 0, {
      vert: fireVert,
      frag: fireFrag,
      age: true,
      order: 4.5,
      uniforms: { noiseMap: { value: noiseTexture() }, time: { value: 0 }, glow: { value: 1 } },
      blend: {
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      },
    });
  }

  /** How lit smoke and dust (and a fire's soot) look (the time of day's `particleLight`). */
  setLight(k) {
    this.smoke.mat.uniforms.light.value = k;
    this.puffs.mat.uniforms.light.value = k;
    this.fire.mat.uniforms.light.value = k;
  }

  /** How bright glows and flames are (1; a slow-motion shot close to a fire exposes for it: less). */
  setGlow(k) {
    this.glow.mat.uniforms.light.value = k;
    this.streaks.mat.uniforms.light.value = k;
    this.fire.mat.uniforms.glow.value = k;
  }

  setViewport(heightPx, fovDeg) {
    const scale = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
    this.smoke.mat.uniforms.scale.value = scale;
    this.glow.mat.uniforms.scale.value = scale;
    this.puffs.mat.uniforms.scale.value = scale;
    this.fire.mat.uniforms.scale.value = scale;
    this.streaks.mat.uniforms.scale.value = scale;
  }

  /** Two-stroke exhaust puff. */
  exhaust(p, vel, heavy = false) {
    const r = Math.random;
    const g = 0.42 + r() * 0.12;
    this.smoke.spawn(p.x, p.y, p.z, vel.x * 0.25 + (r() - 0.5) * 0.5, 0.35 + r() * 0.4, vel.z * 0.25 + (r() - 0.5) * 0.5, 0.6 + r() * 0.4, 0.15, heavy ? 0.9 : 0.6, g, g, g + 0.06, heavy ? 0.28 : 0.16, 2.2, -0.15);
  }

  /**
   * Nitro burning (2026-12-06, after the user's clip of a street racer): a jet out of the
   * pipe, white-hot at its root and blue along it, a halo of its light on the back of the
   * auto, and now and then an orange tongue licking off its tip. k: how fierce (0..1);
   * tongue: the dice for that (0..1), one roll for every pipe of an auto, so a pair flares together.
   */
  nitroFlame(p, back, vel, k = 1, tongue = Math.random()) {
    const r = Math.random;
    for (let i = 0; i < 3; i++) {
      const core = i === 0;
      const sp = (core ? 4 : 6) + r() * 5;
      this.glow.spawn(
        p.x,
        p.y,
        p.z,
        vel.x * 0.92 + back.x * sp + (r() - 0.5) * 0.7,
        back.y * sp + (r() - 0.5) * 0.4,
        vel.z * 0.92 + back.z * sp + (r() - 0.5) * 0.7,
        core ? 0.1 : 0.15 + r() * 0.1,
        (core ? 0.5 : 0.7) * (0.75 + 0.25 * k),
        core ? 0.14 : 0.08,
        core ? 1.6 : 0.32,
        core ? 1.75 : 0.62,
        core ? 2.4 : 2.2,
        core ? 1 : 0.8,
        2.2,
        0
      );
    }
    // (its light on the bumper: a big faint halo that goes with the auto)
    this.glow.spawn(p.x - back.x * 0.25, p.y + 0.15, p.z - back.z * 0.25, vel.x, 0, vel.z, 0.05, 1.5, 1.4, 0.35, 0.55, 1.4, 0.22 * k, 0, 0);
    if (tongue < 0.22 * k) {
      const sp = 7 + r() * 3;
      const s0 = 0.18 + r() * 0.12;
      this.fire.spawn(p.x + back.x * 0.5, p.y, p.z + back.z * 0.5, vel.x * 0.9 + back.x * sp, 0.3 + r() * 0.5, vel.z * 0.9 + back.z * sp, 0.09 + r() * 0.06, s0, s0 * 1.7, 1.05, r(), 0, 0.8, 5, -1);
    }
  }

  /**
   * A pilot flame at a pipe's tip (Dr. D's side pipes): a small tongue of coloured fire
   * licking back off it, k (0..1) how hard he's on it; col [r, g, b], lit (> 1 glows);
   * halo: the dice for its glow (0..1), one roll for both pipes.
   */
  pipeFlame(p, back, vel, k, col, halo = Math.random()) {
    const r = Math.random;
    const sp = 2 + k * 6 + r() * 2;
    const s0 = 0.09 + k * 0.1;
    this.glow.spawn(p.x, p.y, p.z, vel.x * 0.94 + back.x * sp + (r() - 0.5) * 0.4, back.y * sp + 0.25 + r() * 0.3, vel.z * 0.94 + back.z * sp + (r() - 0.5) * 0.4, 0.07 + k * 0.08, s0, s0 * 0.4, col[0], col[1], col[2], 0.9, 2.2, -1);
    if (halo < 0.5) this.glow.spawn(p.x, p.y, p.z, vel.x, 0, vel.z, 0.04, s0 * 1.8, s0 * 1.2, col[0] * 0.6, col[1] * 0.6, col[2] * 0.6, 0.35, 0, 0);
  }

  /**
   * A backfire out of an exhaust (vehicles/nitroIgnite.js: a pop as nitro lights, or the
   * throttle lifting at speed): a gout of flame thrown back, a white-hot flash at the
   * pipe, a few sparks. back: the way the pipe points (unit); vel: the auto's velocity;
   * k: how big (0.5..1.6); blue: nitro's own blue-white (its full hit), not a fuel pop's orange.
   */
  backfire(p, back, vel, k = 1, blue = false) {
    const r = Math.random;
    const n = Math.round(4 + 5 * k);
    for (let i = 0; i < n; i++) {
      const sp = (6 + r() * 7) * (0.6 + 0.4 * k);
      const s0 = (0.3 + r() * 0.25) * (0.7 + 0.5 * k);
      this.fire.spawn(
        p.x,
        p.y,
        p.z,
        vel.x * 0.92 + back.x * sp + (r() - 0.5) * 1.6,
        back.y * sp + 0.3 + r() * 0.8,
        vel.z * 0.92 + back.z * sp + (r() - 0.5) * 1.6,
        0.12 + r() * 0.14,
        s0,
        s0 * (1.8 + r()),
        blue ? 1.2 : 1.05 + r() * 0.15,
        r(),
        0,
        0.95,
        7,
        -1.5
      );
    }
    // the flash at the pipe (it goes with the auto), white-hot: blue for nitro, orange for a pop
    const [fr, fg, fb] = blue ? [0.8, 1.1, 2.4] : [2, 1.15, 0.45];
    this.glow.spawn(p.x, p.y, p.z, vel.x, 0, vel.z, 0.08 + 0.04 * k, 1.2 * k, 0.5 * k, fr, fg, fb, 1, 0, 0);
    // (its light thrown on the back of the auto and the road: a big soft halo, a moment)
    this.glow.spawn(p.x, p.y + 0.25, p.z, vel.x, 0, vel.z, 0.1 + 0.06 * k, 2.4 * k, 1.2 * k, fr * 0.3, fg * 0.3, fb * 0.3, 0.6, 0, 0);
    if (blue) this.glow.spawn(p.x, p.y + 0.2, p.z, vel.x, 0, vel.z, 0.18, 3.6, 1.6, 0.4, 0.6, 1.6, 0.45, 0, 0);
    for (let i = 0; i < Math.round(2 + 3 * k); i++) {
      const sp = 4 + r() * 7;
      this.streaks.spawn(p.x, p.y, p.z, vel.x * 0.9 + back.x * sp + (r() - 0.5) * 3, 0.6 + r() * 2.5, vel.z * 0.9 + back.z * sp + (r() - 0.5) * 3, 0.14 + r() * 0.18, 0.014 + r() * 0.008, 0.03, blue ? 1.2 : 1.8, blue ? 1.3 : 0.95, blue ? 1.9 : 0.32, 1.4, 9);
    }
  }

  /**
   * Golden sparks showering off an auto that has slid to a stop at the end of a race
   * (race/FinishCine.js, the user's clip: the car drifts in and a burst goes up off it):
   * fanned up and out, falling back.
   */
  finishSparks(p, n = 40) {
    const r = Math.random;
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const sp = 3 + r() * 6;
      this.streaks.spawn(p.x + Math.cos(a) * 0.6, p.y + 0.4 + r() * 0.6, p.z + Math.sin(a) * 0.6, Math.cos(a) * sp, 3 + r() * 6, Math.sin(a) * sp, 0.4 + r() * 0.5, 0.02 + r() * 0.012, 0.035, 2, 1.3, 0.45, 1.1, 9);
    }
    this.burst(p.clone ? p.clone().setY(p.y + 0.8) : p, new THREE.Color(1.8, 1.2, 0.4), Math.round(n * 0.4));
  }

  /** Sparks off metal (a scrape, a round striking, a wreck): streaks flung every way, a little up, falling. */
  sparks(p, n = 6) {
    const r = Math.random;
    for (let k = 0; k < n; k++) {
      this.streaks.spawn(p.x, p.y, p.z, (r() - 0.5) * 11, 1.5 + r() * 5, (r() - 0.5) * 11, 0.22 + r() * 0.28, 0.016 + r() * 0.01, 0.026, 1.6, 0.8, 0.25, 1.2, 9);
    }
  }

  /**
   * One of the player's rounds striking metal (weapons/Combat.js): a fan of
   * sparks thrown back off the face it hit, wide and a little up. dir: the
   * way the round was flying (unit); scale: the sparks' size (bigger far off,
   * so a hit down the road still reads).
   */
  hitSparks(p, dir, n = 8, scale = 1, fast = 1) {
    const r = Math.random;
    // (a ricochet skates off along the panel: a little back off it, most of it along it and
    // up; never straight back down the line of fire, where a chase camera behind the shot
    // sees every streak end on, as a dot)
    const l = Math.hypot(dir.x, dir.z) || 1;
    const nx = -dir.x / l, nz = -dir.z / l;
    const tx = nz, tz = -nx;
    for (let k = 0; k < n; k++) {
      const sp = (7 + r() * 9) * fast;
      const back = sp * (0.12 + r() * 0.3);
      const along = sp * (r() - 0.5) * 2.2;
      const vx = nx * back + tx * along;
      const vz = nz * back + tz * along;
      this.streaks.spawn(p.x, p.y, p.z, vx, sp * (0.15 + r() * 0.55), vz, 0.18 + r() * 0.24, (0.02 + r() * 0.014) * scale, 0.036, 1.8, 1, 0.38, 1.4, 9);
    }
  }

  burst(p, color, n = 30) {
    const r = Math.random;
    for (let k = 0; k < n; k++) {
      const a = r() * Math.PI * 2;
      const e = (r() - 0.3) * 1.5;
      const sp = 4 + r() * 5;
      this.glow.spawn(p.x, p.y, p.z, Math.cos(a) * sp, e * sp * 0.6 + 2, Math.sin(a) * sp, 0.45 + r() * 0.3, 0.32, 0.05, color.r, color.g, color.b, 1, 2.4, 4);
    }
  }

  dust(p, vel) {
    const r = Math.random;
    this.smoke.spawn(p.x, p.y, p.z, vel.x * 0.2 + (r() - 0.5), 0.3 + r() * 0.4, vel.z * 0.2 + (r() - 0.5), 0.7 + r() * 0.5, 0.4, 1.8, 0.62, 0.5, 0.42, 0.35, 1.2, -0.1);
  }

  /**
   * A sliding tyre: road dust and rubber smoke rolling out behind it, and
   * now and then grit flung out sideways. k: how hard it slides (0..1).
   */
  driftDust(p, vel, k = 1) {
    const r = Math.random;
    // tyre smoke: pale, soft, rolling up and spreading behind
    const c = 0.52 + r() * 0.12; // (linear)
    this.smoke.spawn(p.x + (r() - 0.5) * 0.3, p.y + 0.12, p.z + (r() - 0.5) * 0.3, vel.x * 0.1 + (r() - 0.5) * 1.6, 0.35 + r() * 0.5, vel.z * 0.1 + (r() - 0.5) * 1.6, 1.3 + r() * 1.1, 0.7, 3 + r() * 2 * k, c, c * 0.97, c * 0.92, 0.07 + 0.15 * k, 1.5, -0.14);
    // road dust: browner, lower, thrown wider
    if (r() < 0.6) {
      const d = 0.34 + r() * 0.1;
      this.smoke.spawn(p.x, p.y + 0.06, p.z, vel.x * 0.18 + (r() - 0.5) * 2.6, 0.15 + r() * 0.3, vel.z * 0.18 + (r() - 0.5) * 2.6, 0.9 + r() * 0.7, 0.5, 2 + r() * 1.2 * k, d * 1.15, d, d * 0.78, 0.12 + 0.18 * k, 2, -0.05);
    }
    if (r() < 0.45 * k) {
      const g = 0.06 + r() * 0.05;
      this.smoke.spawn(p.x, p.y + 0.1, p.z, vel.x * 0.25 + (r() - 0.5) * 3.5, 0.9 + r() * 1.6, vel.z * 0.25 + (r() - 0.5) * 3.5, 0.32 + r() * 0.22, 0.09, 0.06, g * 1.3, g * 1.05, g * 0.8, 0.95, 0.6, 9.8);
    }
  }

  /** Dust knocked up round an auto landing after a jump (k 0..1: how hard). */
  landDust(p, vel, k = 0.5) {
    const r = Math.random;
    const n = 6 + Math.round(10 * k);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.5;
      const sp = 1.2 + r() * 2.2 * (0.5 + k);
      const d = 0.4 + r() * 0.1;
      this.smoke.spawn(p.x + Math.cos(a) * 0.8, p.y + 0.1, p.z + Math.sin(a) * 0.8, vel.x * 0.3 + Math.cos(a) * sp, 0.2 + r() * 0.5, vel.z * 0.3 + Math.sin(a) * sp, 0.9 + r() * 0.8, 0.6, 2.4 + r() * 1.6 * k, d * 1.12, d, d * 0.8, 0.14 + 0.2 * k, 2.4, -0.05);
    }
  }

  /** Water thrown out round an auto landing on a wet road (k 0..1: how hard). */
  landSplash(p, vel, k = 0.5) {
    const r = Math.random;
    const n = 8 + Math.round(14 * k);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.6;
      const sp = 1.6 + r() * 2.8 * (0.4 + k);
      const c = 0.76 + r() * 0.12;
      this.smoke.spawn(p.x + Math.cos(a) * 0.7, p.y + 0.08, p.z + Math.sin(a) * 0.7, vel.x * 0.4 + Math.cos(a) * sp, 1.2 + r() * 2.2 * (0.5 + k), vel.z * 0.4 + Math.sin(a) * sp, 0.4 + r() * 0.35, 0.3, 1.2 + r() * 0.8 * k, c, c + 0.02, c + 0.06, 0.16 + 0.1 * k, 1.4, 7);
    }
  }

  /** Spray thrown up by tyres on a wet road. */
  spray(p, vel) {
    const r = Math.random;
    const c = 0.78 + r() * 0.1;
    this.smoke.spawn(p.x, p.y, p.z, vel.x * 0.35 + (r() - 0.5) * 1.2, 0.6 + r() * 0.9, vel.z * 0.35 + (r() - 0.5) * 1.2, 0.3 + r() * 0.25, 0.25, 0.95, c, c + 0.02, c + 0.06, 0.14, 1.6, 2.5);
  }

  // ------------------------------------------------------------ crashes
  /** Thick smoke rolling off a wreck (dark = burning engine, else grey). */
  smokePuff(p, vel, dark = true) {
    const r = Math.random;
    // (linear colour: 0.03 is near black on screen, 0.2 a mid grey)
    const g = dark ? 0.025 + r() * 0.03 : 0.16 + r() * 0.08;
    this.puffs.spawn(p.x + (r() - 0.5) * 0.5, p.y, p.z + (r() - 0.5) * 0.5, vel.x * 0.3 + (r() - 0.5) * 0.8, 1.1 + r() * 1.3, vel.z * 0.3 + (r() - 0.5) * 0.8, 2.2 + r() * 1.6, 0.9 + r() * 0.5, 2.8 + r() * 1.6, g, g * 0.94, g * 1.08, dark ? 0.92 : 0.7, 0.9, -0.25);
  }

  /**
   * Fire licking up off a wreck (k: how big, 0..1): tongues of flame, white-hot
   * at the root, orange then red as they rise and shrink, flickering about.
   * vel: the burning thing's own velocity (a wreck tumbling down the road):
   * the flames go with it, trailing a little, not left hanging in the air.
   * size: the tongues' size (smaller for a camera right up close).
   */
  flame(p, k = 1, vel = null, size = 1) {
    const r = Math.random;
    const cx = vel ? vel.x * 0.85 : 0;
    const cy = vel ? vel.y * 0.6 : 0;
    const cz = vel ? vel.z * 0.85 : 0;
    for (let i = 0; i < 3; i++) {
      const w = 0.7 * k;
      const s0 = (0.9 + r() * 0.8) * (0.55 + 0.45 * k) * size;
      this.fire.spawn(
        p.x + (r() - 0.5) * w,
        p.y + r() * 0.15,
        p.z + (r() - 0.5) * w,
        cx + (r() - 0.5) * 0.6,
        cy + 1.3 + r() * 1.5 * k,
        cz + (r() - 0.5) * 0.6,
        0.4 + r() * 0.45,
        s0,
        s0 * 0.45, // (thinning as it rises)
        0.85 + r() * 0.35, // (how hot it starts)
        r(), // (its own turbulence)
        0,
        0.85,
        1.4,
        -2.2
      );
    }
  }

  /** A ring of road dust kicked out sideways from a heavy landing. */
  dustCloud(p, n = 16, power = 1) {
    const r = Math.random;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + r() * 0.4;
      const sp = (2.5 + r() * 4) * power;
      const c = 0.3 + r() * 0.08;
      this.puffs.spawn(p.x + Math.cos(a) * 0.5, p.y + 0.15 + r() * 0.3, p.z + Math.sin(a) * 0.5, Math.cos(a) * sp, 0.4 + r() * 1.1, Math.sin(a) * sp, 1.3 + r() * 1.2, 0.6, 2.4 + r() * 1.6 * power, c, c * 0.8, c * 0.62, 0.72, 2.2, -0.05);
    }
  }

  /**
   * The blast: a ball of fire rolling out from it, slowing fast and going up,
   * cooling as it goes to black smoke; sparks, and a gout of black smoke.
   */
  fireball(p, vel, power = 1) {
    const r = Math.random;
    const n = Math.round(14 * power);
    const grow = Math.sqrt(power);
    for (let k = 0; k < n; k++) {
      const a = r() * Math.PI * 2;
      const e = r() * 0.9 - 0.15; // (out, and mostly up)
      const sp = 2.5 + r() * 3.5;
      this.fire.spawn(
        p.x + (r() - 0.5) * 0.5,
        p.y + r() * 0.4,
        p.z + (r() - 0.5) * 0.5,
        vel.x * 0.45 + Math.cos(a) * Math.cos(e) * sp,
        0.8 + Math.sin(e) * sp,
        vel.z * 0.45 + Math.sin(a) * Math.cos(e) * sp,
        0.55 + r() * 0.5,
        0.5 + r() * 0.3,
        (1.5 + r() * 0.9) * grow, // (swelling as it rolls out)
        0.95 + r() * 0.2,
        r(),
        0,
        0.95,
        3.2,
        -1.6
      );
    }
    for (let k = 0; k < 14 * power; k++) this.smokePuff(p, vel, true);
    this.sparks(p, Math.round(20 * power));
  }

  update(dt) {
    this.smoke.update(dt);
    this.glow.update(dt);
    this.streaks.update(dt);
    this.puffs.update(dt);
    this.fire.update(dt);
    this.fire.mat.uniforms.time.value = (this.fire.mat.uniforms.time.value + dt) % 1000;
    this.smokeTime.value = (this.smokeTime.value + dt) % 1000;
  }

  clear() {
    this.smoke.clear();
    this.glow.clear();
    this.streaks.clear();
    this.puffs.clear();
    this.fire.clear();
  }

  /** Everything in the air carried rigidly by M into another world (a Doomsday portal's crossing, Game._riftSwap). */
  carry(M) {
    for (const pool of [this.smoke, this.glow, this.streaks, this.puffs, this.fire]) pool.carry(M);
  }
}
