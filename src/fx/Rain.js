import * as THREE from 'three';
import { COVER_GLSL } from './RainCover.js';

// Monsoon rain, animated entirely on the GPU: every drop's position is a
// function of its seed and the clock, wrapped into a box that follows the
// camera, so there is no per-frame CPU work beyond a few uniforms.

const streakVert = /* glsl */ `
  attribute vec2 corner; // x across (-0.5..0.5), y along (0 head .. 1 tail)
  attribute vec4 seed;
  uniform float uTime, uAmount, uLen, uWidth;
  uniform vec3 uCenter, uBox, uVel;
  varying float vA;
  varying float vX;
  ${COVER_GLSL}
  void main() {
    if (seed.w > uAmount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; return; }
    vec3 vel = uVel * (0.85 + 0.3 * seed.w);
    vec3 p = seed.xyz * uBox + vel * uTime;
    p = uCenter + mod(p - uCenter + uBox * 0.5, uBox) - uBox * 0.5;
    // (under a viaduct, a flyover, a roof: in its shelter, no rain falls; RainCover)
    if (p.y < coverAt(p.xz) - 0.2) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; return; }
    // fall on a fixed world-space wind, independent of the camera/auto's own
    // motion so the rain never looks like it is chasing the vehicle
    vec3 d = normalize(vel);
    float len = uLen;
    vec3 wp = p - d * len * corner.y;
    vec3 toCam = normalize(cameraPosition - wp);
    vec3 side = normalize(cross(d, toCam));
    wp += side * corner.x * uWidth;
    float dist = length(wp - cameraPosition);
    vA = smoothstep(1.5, 4.5, dist) * (1.0 - smoothstep(18.0, 30.0, dist)) * (1.0 - corner.y * 0.75);
    vX = corner.x * 2.0;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }
`;
const streakFrag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vA;
  varying float vX;
  void main() {
    float a = vA * (1.0 - vX * vX) * uOpacity;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

const splashVert = /* glsl */ `
  attribute vec2 corner; // -1..1
  attribute vec3 seed;
  uniform float uTime, uAmount, uArea, uGround;
  uniform vec3 uCenter;
  varying vec2 vUv;
  varying float vPh;
  ${COVER_GLSL}
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    if (seed.z > uAmount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vPh = 1.0; return; }
    // a fixed spot on the ground, wrapped around the (moving) player so
    // there is always a scattering of splashes nearby — the position does
    // NOT track the player continuously, so a splash never drags along
    // behind the car; it stays put on the road while it fades.
    vec2 raw = (seed.xy - 0.5) * uArea;
    vec2 anchor = uCenter.xz + mod(raw - uCenter.xz + vec2(uArea) * 0.5, vec2(uArea)) - vec2(uArea) * 0.5;
    float period = 0.38 + hash(seed.xy) * 0.3;
    float t = uTime / period + hash(seed.xy + 11.0) * 23.0;
    float cyc = floor(t);
    vPh = fract(t);
    // a little per-cycle jitter so the same spot doesn't splash identically every time
    vec2 j = vec2(hash(vec2(cyc, seed.x * 91.7)), hash(vec2(seed.y * 53.1, cyc + 7.3))) - 0.5;
    vec3 c = vec3(anchor.x + j.x * 1.4, uGround + 0.05, anchor.y + j.y * 1.4);
    // (no drop lands where something is overhead: RainCover)
    if (coverAt(c.xz) > uGround + 1.2) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vPh = 1.0; return; }
    float r = 0.03 + vPh * 0.13;
    vUv = corner;
    gl_Position = projectionMatrix * viewMatrix * vec4(c + vec3(corner.x * r, 0.0, corner.y * r), 1.0);
  }
`;
const splashFrag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying float vPh;
  void main() {
    float d = length(vUv);
    float ring = smoothstep(0.65, 0.85, d) * (1.0 - smoothstep(0.88, 1.0, d));
    float crown = (1.0 - smoothstep(0.0, 0.35, d)) * (1.0 - smoothstep(0.0, 0.3, vPh));
    float a = (ring + crown) * pow(1.0 - vPh, 1.5) * uOpacity;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

// a streak is a drop's fall over the shutter: this long, this thin, this bright at normal speed
const LEN = 0.75;
const WIDTH = 0.022;
const OPACITY = 0.6;

/** RainCover's uniforms, or stand-ins saying there's nothing overhead (no cover given: the unit tests). */
export function coverUniforms(cover) {
  return cover || { uCover: { value: null }, uCoverBox: { value: new THREE.Vector4(0, 0, 1, 0) }, uCoverY: { value: new THREE.Vector2(0, 0) } };
}

function instancedQuad(corners, seeds, seedSize) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('corner', new THREE.Float32BufferAttribute(corners, 2));
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((corners.length / 2) * 3), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, seedSize));
  g.instanceCount = seeds.length / seedSize;
  return g;
}

export class Rain {
  /** cover: RainCover's uniforms (what keeps the rain off), shared with the snow. */
  constructor(scene, { drops = 12000, splashes = 1400, cover = null } = {}) {
    this.amount = 0; // 0..1, eased towards target
    this.target = 0;
    this.time = 0;
    this.timeScale = 1; // (slow motion: see setTimeScale)

    const ds = new Float32Array(drops * 4);
    for (let i = 0; i < ds.length; i++) ds[i] = Math.random();
    this.streakU = {
      uTime: { value: 0 },
      uAmount: { value: 0 },
      uLen: { value: LEN },
      uWidth: { value: WIDTH },
      uCenter: { value: new THREE.Vector3() },
      uBox: { value: new THREE.Vector3(56, 34, 56) },
      uVel: { value: new THREE.Vector3(1.6, -17, 0.8) },
      uColor: { value: new THREE.Color(0.78, 0.82, 0.9) },
      uOpacity: { value: OPACITY },
      ...coverUniforms(cover),
    };
    this.streaks = new THREE.Mesh(
      instancedQuad([-0.5, 0, 0.5, 0, 0.5, 1, -0.5, 1], ds, 4),
      new THREE.ShaderMaterial({
        uniforms: this.streakU,
        vertexShader: streakVert,
        fragmentShader: streakFrag,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        // Without this, three.js draws a transparent double-sided mesh twice
        // (back faces, then front) and flags the material for a shader
        // re-check before each pass, every frame. Thin quads never overlap
        // their own back faces, so one pass looks the same at half the cost.
        forceSinglePass: true,
      })
    );
    this.streaks.frustumCulled = false;
    this.streaks.renderOrder = 6;
    this.streaks.visible = false;
    scene.add(this.streaks);

    const ss = new Float32Array(splashes * 3);
    for (let i = 0; i < ss.length; i++) ss[i] = Math.random();
    this.splashU = {
      uTime: { value: 0 },
      uAmount: { value: 0 },
      uArea: { value: 34 },
      uGround: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uColor: { value: new THREE.Color(0.8, 0.84, 0.92) },
      uOpacity: { value: 0.26 },
      ...coverUniforms(cover),
    };
    this.splashes = new THREE.Mesh(
      instancedQuad([-1, -1, 1, -1, 1, 1, -1, 1], ss, 3),
      new THREE.ShaderMaterial({
        uniforms: this.splashU,
        vertexShader: splashVert,
        fragmentShader: splashFrag,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    this.splashes.frustumCulled = false;
    this.splashes.renderOrder = 5;
    this.splashes.visible = false;
    scene.add(this.splashes);
  }

  /** Streak colour: pale at dusk, dimmer blue-grey at night. */
  setNight(night) {
    this.baseStreak = new THREE.Color(...(night ? [0.5, 0.56, 0.72] : [0.8, 0.84, 0.92]));
    this.baseSplash = new THREE.Color(...(night ? [0.55, 0.6, 0.75] : [0.82, 0.86, 0.94]));
    this.flashK = -1;
    this.setFlash(0);
  }

  /** Lightning (World): every drop catching the flash, k 0..~1.3. */
  setFlash(k) {
    if (k === this.flashK || !this.baseStreak) return;
    this.flashK = k;
    this.streakU.uColor.value.copy(this.baseStreak).multiplyScalar(1 + k * 2.4);
    this.splashU.uColor.value.copy(this.baseSplash).multiplyScalar(1 + k * 1.6);
  }

  /**
   * Slow motion (k: game seconds to a real one; the drops already fall on
   * game time): a fast shutter catches each drop as a short bright bead, not
   * a long streak.
   */
  setTimeScale(k) {
    const s = THREE.MathUtils.clamp(k, 0.12, 1);
    if (s === this.timeScale) return;
    this.timeScale = s;
    const u = this.streakU;
    u.uLen.value = LEN * s;
    u.uWidth.value = WIDTH * (1 + 0.45 * (1 - s));
    u.uOpacity.value = OPACITY * (1 + 0.35 * (1 - s));
  }

  setRaining(on, instant = false) {
    this.target = on ? 1 : 0;
    if (instant) this.amount = this.target;
  }

  /** focus: the point splashes gather around (the player / showroom auto). */
  update(dt, camera, focus) {
    this.time += dt;
    this.amount += (this.target - this.amount) * Math.min(1, dt * 0.6);
    if (Math.abs(this.amount - this.target) < 0.002) this.amount = this.target;
    const on = this.amount > 0.01;
    this.streaks.visible = this.splashes.visible = on;
    if (!on) return;
    const su = this.streakU;
    su.uTime.value = this.time;
    su.uAmount.value = this.amount;
    su.uCenter.value.copy(camera.position);
    const pu = this.splashU;
    pu.uTime.value = this.time;
    pu.uAmount.value = this.amount;
    pu.uCenter.value.copy(focus || camera.position);
    pu.uGround.value = focus ? focus.y : 0;
  }
}
