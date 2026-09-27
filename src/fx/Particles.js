import * as THREE from 'three';

const vert = /* glsl */ `
  attribute float size;
  attribute vec4 rgba;
  varying vec4 vColor;
  uniform float scale;
  void main() {
    vColor = rgba;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * scale / max(0.1, -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;
const frag = /* glsl */ `
  varying vec4 vColor;
  uniform float softness;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c) * 2.0;
    float a = 1.0 - smoothstep(softness, 1.0, d);
    if (a <= 0.001) discard;
    gl_FragColor = vec4(vColor.rgb, vColor.a * a);
  }
`;

/** One pool of CPU-simulated point particles drawn in a single call. */
class Pool {
  constructor(scene, max, additive, softness) {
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
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('size', this.sizeAttr);
    this.geo.setAttribute('rgba', this.colAttr);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 400 }, softness: { value: softness } },
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 5 : 4;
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
  }

  update(dt) {
    const P = this.posAttr.array;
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
      Cc[i * 4] = this.col[i * 4];
      Cc[i * 4 + 1] = this.col[i * 4 + 1];
      Cc[i * 4 + 2] = this.col[i * 4 + 2];
      Cc[i * 4 + 3] = this.col[i * 4 + 3] * (1 - t) * Math.min(1, t * 8);
    }
    this.geo.setDrawRange(0, n);
    this.posAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  copy(from, to) {
    for (let k = 0; k < 3; k++) {
      this.p[to * 3 + k] = this.p[from * 3 + k];
      this.v[to * 3 + k] = this.v[from * 3 + k];
    }
    for (let k = 0; k < 4; k++) this.col[to * 4 + k] = this.col[from * 4 + k];
    this.life[to] = this.life[from];
    this.maxLife[to] = this.maxLife[from];
    this.size0[to] = this.size0[from];
    this.size1[to] = this.size1[from];
    this.drag[to] = this.drag[from];
    this.grav[to] = this.grav[from];
  }

  clear() {
    this.count = 0;
    this.geo.setDrawRange(0, 0);
  }
}

export class Particles {
  constructor(scene) {
    this.smoke = new Pool(scene, 700, false, 0.05);
    this.glow = new Pool(scene, 900, true, 0.0);
  }

  setViewport(heightPx, fovDeg) {
    const scale = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
    this.smoke.mat.uniforms.scale.value = scale;
    this.glow.mat.uniforms.scale.value = scale;
  }

  /** Two-stroke exhaust puff. */
  exhaust(p, vel, heavy = false) {
    const r = Math.random;
    const g = 0.42 + r() * 0.12;
    this.smoke.spawn(p.x, p.y, p.z, vel.x * 0.25 + (r() - 0.5) * 0.5, 0.35 + r() * 0.4, vel.z * 0.25 + (r() - 0.5) * 0.5, 0.6 + r() * 0.4, 0.15, heavy ? 0.9 : 0.6, g, g, g + 0.06, heavy ? 0.28 : 0.16, 2.2, -0.15);
  }

  nitroFlame(p, back, vel) {
    const r = Math.random;
    for (let k = 0; k < 2; k++) {
      const sp = 3 + r() * 3;
      const hue = r() < 0.5;
      this.glow.spawn(p.x, p.y, p.z, back.x * sp + vel.x * 0.85 + (r() - 0.5), back.y * sp + (r() - 0.5) * 0.6, back.z * sp + vel.z * 0.85 + (r() - 0.5), 0.18 + r() * 0.12, 0.5, 0.1, hue ? 0.4 : 0.8, hue ? 0.9 : 0.4, 1.8, 0.9, 2, 0);
    }
  }

  sparks(p, n = 6) {
    const r = Math.random;
    for (let k = 0; k < n; k++) {
      this.glow.spawn(p.x, p.y, p.z, (r() - 0.5) * 8, 1 + r() * 4, (r() - 0.5) * 8, 0.3 + r() * 0.3, 0.18, 0.05, 1.6, 0.8, 0.25, 1, 1.2, 9);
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

  /** Spray thrown up by tyres on a wet road. */
  spray(p, vel) {
    const r = Math.random;
    const c = 0.78 + r() * 0.1;
    this.smoke.spawn(p.x, p.y, p.z, vel.x * 0.35 + (r() - 0.5) * 1.2, 0.6 + r() * 0.9, vel.z * 0.35 + (r() - 0.5) * 1.2, 0.3 + r() * 0.25, 0.25, 0.95, c, c + 0.02, c + 0.06, 0.14, 1.6, 2.5);
  }

  update(dt) {
    this.smoke.update(dt);
    this.glow.update(dt);
  }

  clear() {
    this.smoke.clear();
    this.glow.clear();
  }
}
