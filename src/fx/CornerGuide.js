import * as THREE from 'three';
import { surfaceAt } from '../world/corridor.js';

/**
 * The corner guide (22 Dec 2026, from the player's side of Need for Speed No
 * Limits' corner arrows and Forza's braking line): arrows lying on the road
 * into a bend and through it, on the line the rivals take, coloured by
 * whether this speed will make it: blue, fine; yellow, ease off; red, brake.
 * Nothing on a straight. For players still learning the road: on Easy and in
 * the first races, with no switch for it (the user, 23 Dec 2026).
 */
export const GUIDE = {
  step: 8, // m between arrows
  from: 7, // m ahead of the auto: the first
  to: 118, // … and the last
  long: 5.4, // m: an arrow (long: it's seen nearly edge-on)
  wide: 3.1,
  lead: 42, // m before the braking starts: the first arrow, so a bend is seen coming
  races: 10, // the races it stays on for (and on Easy, always)
  // a corner is worth arrows where the safe speed falls below this share of the auto's own top speed
  slow: 0.94,
  over: [1.05, 1.26], // speed over the safe one: yellow from, red by
};

/** 0 fine .. 0.5 ease off .. 1 brake: this speed (m/s) against the safe one there. */
export function guideHeat(speed, safe) {
  const [a, b] = GUIDE.over;
  return Math.max(0, Math.min(1, (speed / Math.max(safe, 1) - a) / (b - a)));
}

/** Whether this player sees it in this race. force: 'on' | 'off' for tests (?guides=). */
export function guideOn(force, { races = 0, difficulty = 'normal', online = false, event = false } = {}) {
  if (force === 'on') return true;
  if (force === 'off') return false;
  if (event) return false; // (the events are for players who know the way round)
  return races < GUIDE.races || (difficulty === 'easy' && !online);
}

/**
 * How much each sample of the road wants an arrow (0..1), for an auto this
 * quick: all through a bend that asks for less than flat out, and `lead` m of
 * road before it. Worked out once a track (and a top speed).
 */
export function guideWant(data, ds, top) {
  const had = data.guide;
  if (had && Math.abs(had.top - top) < 0.05) return had.want;
  const N = data.speed.length;
  const want = new Float32Array(N);
  const bend = (i) => Math.min(1, Math.max(0, (GUIDE.slow * top - data.speed[i]) / (0.1 * top)));
  // backwards round the lap, twice (the lead-in runs over the start line as well): a bend's
  // own want, or what's left of the one ahead's
  const fade = ds / GUIDE.lead;
  let left = 0;
  let peak = 0;
  for (let n = 2 * N - 1; n >= 0; n--) {
    const i = n % N;
    const b = bend(i);
    if (b >= peak * Math.min(1, left * 3)) {
      peak = b;
      left = 1;
    } else left = Math.max(0, left - fade);
    want[i] = Math.max(b, peak * Math.min(1, left * 3)); // (whole for two thirds of the lead, then going)
  }
  data.guide = { top, want };
  return want;
}

const vert = /* glsl */ `
  attribute vec2 aux; // (heat, alpha)
  varying vec2 vUv;
  varying vec2 vAux;
  void main() {
    vUv = uv;
    vAux = aux;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const frag = /* glsl */ `
  uniform float uGain;
  varying vec2 vUv;
  varying vec2 vAux;
  void main() {
    // a chevron pointing up the road: how far this point is behind its tip's V
    float x = abs(vUv.x - 0.5) * 2.0;
    float v = vUv.y + x * 0.46;
    float w = min(0.12, fwidth(v) * 0.7) + 0.001;
    float a = smoothstep(0.52 - w, 0.52 + w, v) * (1.0 - smoothstep(1.0 - w, 1.0 + w, v));
    a *= 1.0 - smoothstep(0.94, 1.0, x);
    // (fading towards its open end, as light would)
    a *= 0.55 + 0.45 * smoothstep(0.5, 0.95, v);
    a *= vAux.y;
    if (a < 0.01) discard;
    vec3 blue = vec3(0.04, 0.42, 1.0);
    vec3 yellow = vec3(1.0, 0.62, 0.02);
    vec3 red = vec3(1.0, 0.045, 0.06);
    vec3 c = vAux.x < 0.5 ? mix(blue, yellow, vAux.x * 2.0) : mix(yellow, red, vAux.x * 2.0 - 1.0);
    gl_FragColor = vec4(c * uGain, a);
  }
`;

export class CornerGuide {
  constructor(scene) {
    const n = (this.max = Math.ceil((GUIDE.to - GUIDE.from) / GUIDE.step) + 1);
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.aux = new THREE.BufferAttribute(new Float32Array(n * 8), 2).setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array(n * 8);
    const idx = [];
    for (let q = 0; q < n; q++) {
      uv.set([0, 0, 1, 0, 0, 1, 1, 1], q * 8);
      const v = q * 4;
      idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos);
    g.setAttribute('aux', this.aux);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uGain: { value: 1 } },
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.name = 'cornerGuide';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.k = 0; // how much it shows now (it comes and goes softly)
    this.fr = {};
    this.fr2 = {};
  }

  clear() {
    this.k = 0;
    this.mesh.visible = false;
  }

  /**
   * Per frame. on: wanted at all; data: the rivals' RacingData (line, speed);
   * top: the auto's own top speed (m/s, without nitro); gain: how bright (day
   * and night want different ones).
   */
  update(dt, v, track, data, { on, top, gain = 1 }) {
    const i0 = v.proj.index;
    const ahead = Math.sin(v.heading) * track.tx[i0] + Math.cos(v.heading) * track.tz[i0];
    // (not the wrong way round, across a median, in the air or upside down)
    const want = on && !v.crash && !v.finished && !v.wrecked && ahead > 0.3 && Math.abs(v.proj.d) < track.hwAt(i0) + 2 ? 1 : 0;
    this.k += Math.sign(want - this.k) * Math.min(Math.abs(want - this.k), dt * 3);
    this.mesh.visible = this.k > 0.01;
    if (!this.mesh.visible) return;
    this.mat.uniforms.uGain.value = gain;
    const P = this.pos.array;
    const A = this.aux.array;
    const s0 = v.proj.s;
    const speed = v.speedAbs;
    const wants = guideWant(data, track.ds, top);
    // (arrows stay where they lie: at whole steps along the lap, not carried ahead of the auto)
    const first = Math.ceil((s0 + GUIDE.from) / GUIDE.step) * GUIDE.step;
    for (let q = 0; q < this.max; q++) {
      const s = first + q * GUIDE.step;
      const far = s - s0;
      const i = track.indexAt(s);
      const safe = data.speed[i];
      const end = Math.min(1, (GUIDE.to - far) / 30) * Math.min(1, Math.max(0, (far - GUIDE.from + 4) / 8));
      const a = wants[i] * Math.max(0, end) * this.k * 0.85;
      const heat = guideHeat(speed, safe);
      for (let e = 0; e < 4; e++) {
        A[q * 8 + e * 2] = heat;
        A[q * 8 + e * 2 + 1] = a;
      }
      if (a < 0.01) {
        P.fill(0, q * 12, q * 12 + 12);
        continue;
      }
      const d = data.line[i] * 0.85;
      const b = track.frameAt(s - GUIDE.long / 2, this.fr);
      const f = track.frameAt(s + GUIDE.long / 2, this.fr2);
      const h = surfaceAt(track, i, d) + 0.05;
      const w = GUIDE.wide / 2;
      const o = q * 12;
      // (left and right as the driver sees them: the shape is the same either way)
      P[o] = b.x + b.rx * (d - w);
      P[o + 1] = b.y + h;
      P[o + 2] = b.z + b.rz * (d - w);
      P[o + 3] = b.x + b.rx * (d + w);
      P[o + 4] = b.y + h;
      P[o + 5] = b.z + b.rz * (d + w);
      P[o + 6] = f.x + f.rx * (d - w);
      P[o + 7] = f.y + h;
      P[o + 8] = f.z + f.rz * (d - w);
      P[o + 9] = f.x + f.rx * (d + w);
      P[o + 10] = f.y + h;
      P[o + 11] = f.z + f.rz * (d + w);
    }
    this.pos.needsUpdate = true;
    this.aux.needsUpdate = true;
  }
}
