import * as THREE from 'three';

const MAX = 2400; // quads in the ring buffer (the oldest marks are reused)
const HALF = 0.13; // m: half a tyre mark's width (the rubber smears wider than the tread)
const STEP = 0.35; // m: a new quad every this far
const FADE = [12, 20]; // s: marks start to fade, and are gone

const vert = /* glsl */ `
  attribute vec2 aux; // (opacity, time laid)
  uniform float uTime;
  varying float vA;
  #include <fog_pars_vertex>
  void main() {
    vA = aux.x * (1.0 - smoothstep(${FADE[0].toFixed(1)}, ${FADE[1].toFixed(1)}, uTime - aux.y));
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;
const frag = /* glsl */ `
  uniform vec3 uColor;
  varying float vA;
  #include <fog_pars_fragment>
  void main() {
    if (vA < 0.004) discard;
    gl_FragColor = vec4(uColor, vA);
    #include <fog_fragment>
  }
`;

/**
 * Tyre marks left on the road by a sliding auto: a strip per rear wheel,
 * laid quad by quad into a ring buffer and drawn in one call. They fade out
 * after a while, so the road never fills up with them.
 */
export class SkidMarks {
  constructor(scene) {
    this.pos = new THREE.BufferAttribute(new Float32Array(MAX * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aux = new THREE.BufferAttribute(new Float32Array(MAX * 4 * 2), 2).setUsage(THREE.DynamicDrawUsage);
    const idx = new Uint16Array(MAX * 6);
    for (let q = 0; q < MAX; q++) {
      const v = q * 4;
      idx.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], q * 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos);
    g.setAttribute('aux', this.aux);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uColor: { value: new THREE.Color(0.006, 0.0055, 0.005) } }]),
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.name = 'skidMarks';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.next = 0;
    this.lo = Infinity; // quads written since the last upload
    this.hi = -1;
    this.wrapped = false;
    this.tracks = new Map(); // wheel key -> where its strip ends
  }

  /**
   * A sliding wheel touching the road at (x, y, z). key names the wheel;
   * strength 0..1 is how dark its mark is; now: game time (s).
   */
  mark(key, x, y, z, strength, now) {
    const t = this.tracks.get(key);
    if (!t) {
      this.tracks.set(key, { x, y, z, lx: NaN, lz: NaN, rx: 0, rz: 0, a: strength });
      return;
    }
    const dx = x - t.x;
    const dz = z - t.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < STEP * STEP) return;
    if (d2 > 4 * 4 || Math.abs(y - t.y) > 1) {
      // a rescue or a jump: start a new strip
      this.tracks.set(key, { x, y, z, lx: NaN, lz: NaN, rx: 0, rz: 0, a: strength });
      return;
    }
    const len = Math.sqrt(d2);
    const nx = (-dz / len) * HALF;
    const nz = (dx / len) * HALF;
    if (Number.isNaN(t.lx)) {
      t.lx = t.x + nx;
      t.lz = t.z + nz;
      t.rx = t.x - nx;
      t.rz = t.z - nz;
    }
    const q = this.next;
    this.next = (q + 1) % MAX;
    if (this.next === 0) this.wrapped = true;
    const P = this.pos.array;
    const A = this.aux.array;
    const o = q * 12;
    P[o] = t.lx;
    P[o + 1] = t.y;
    P[o + 2] = t.lz;
    P[o + 3] = t.rx;
    P[o + 4] = t.y;
    P[o + 5] = t.rz;
    P[o + 6] = x + nx;
    P[o + 7] = y;
    P[o + 8] = z + nz;
    P[o + 9] = x - nx;
    P[o + 10] = y;
    P[o + 11] = z - nz;
    const a0 = t.a * 0.8;
    const a1 = strength * 0.8;
    const b = q * 8;
    A[b] = a0;
    A[b + 1] = now;
    A[b + 2] = a0;
    A[b + 3] = now;
    A[b + 4] = a1;
    A[b + 5] = now;
    A[b + 6] = a1;
    A[b + 7] = now;
    this.lo = Math.min(this.lo, q);
    this.hi = Math.max(this.hi, q);
    Object.assign(t, { x, y, z, lx: x + nx, lz: z + nz, rx: x - nx, rz: z - nz, a: strength });
  }

  /** The wheel has stopped sliding: its next mark starts a new strip. */
  lift(key) {
    this.tracks.delete(key);
  }

  /** Once a frame: upload what was laid, and age the marks. */
  update(now) {
    this.mat.uniforms.uTime.value = now;
    if (this.hi < 0) return;
    const lo = this.wrapped ? 0 : this.lo;
    const hi = this.wrapped ? MAX - 1 : this.hi;
    this.pos.clearUpdateRanges();
    this.aux.clearUpdateRanges();
    this.pos.addUpdateRange(lo * 12, (hi - lo + 1) * 12);
    this.aux.addUpdateRange(lo * 8, (hi - lo + 1) * 8);
    this.pos.needsUpdate = true;
    this.aux.needsUpdate = true;
    this.lo = Infinity;
    this.hi = -1;
    this.wrapped = false;
  }

  /** A new race: no marks. */
  clear() {
    this.aux.array.fill(0);
    this.aux.clearUpdateRanges();
    this.aux.needsUpdate = true;
    this.tracks.clear();
    this.lo = Infinity;
    this.hi = -1;
    this.wrapped = false;
  }
}
