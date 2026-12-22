import * as THREE from 'three';
import { COVER_GLSL } from './RainCover.js';
import { coverUniforms } from './Rain.js';

// Falling snow (a mountain track set to rain: World.setRain), animated wholly
// on the GPU like the rain: every flake's place is a function of its seed and
// the clock, wrapped into a box round the camera. Flakes fall slowly, each
// drifting on the wind and swaying in its own small circles; close ones are
// big soft discs (out of focus), far ones small and sharp; they thin out into
// the mist. Nothing per frame on the CPU but a few uniforms.
//
// Park Street's midnight snow (World.setMagicSnow) falls in the GENTLE style: a light fall, no
// flake near enough to the lens to blot the screen, and each one drawn as the short streak it
// makes as the auto drives through it (the user's snowy-night reference, 22 Dec: "too much snow
// around when I move"). The mountain's snowfall keeps its own look.

const flakeVert = /* glsl */ `
  attribute vec2 corner; // -1..1
  attribute vec4 seed;
  uniform float uTime, uAmount, uSize;
  uniform vec3 uCenter, uBox, uWind;
  // the style: where a flake starts to show (m from the lens: x fade-in start, y fully there),
  // how much bigger the near ones are drawn, and the streak (s of the auto's motion a flake smears over)
  uniform vec2 uNear;
  uniform float uBig, uStreak;
  uniform vec3 uCamVel;
  varying float vK;
  // a tunnel's bore (none falls in it): its line (start xz, unit dir), length, half width, floor and roof
  uniform vec4 uCutA, uCutB;
  varying vec2 vUv;
  varying float vA;
  ${COVER_GLSL}
  void main() {
    if (seed.w > uAmount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; return; }
    // falling at 0.7 to 1.6 m/s, carried on the wind
    float fall = 0.7 + 0.9 * fract(seed.w * 7.31);
    vec3 p = seed.xyz * uBox + vec3(uWind.x, -fall, uWind.z) * uTime;
    // its own sway: a slow lazy circle, a faster flutter
    float ph = seed.x * 31.0 + seed.y * 17.0;
    p.x += sin(uTime * (0.7 + seed.z) + ph) * 0.45 + sin(uTime * 3.1 + ph * 2.0) * 0.05;
    p.z += cos(uTime * (0.6 + seed.x) + ph) * 0.45;
    p = uCenter + mod(p - uCenter + uBox * 0.5, uBox) - uBox * 0.5;
    if (uCutB.x > 0.0) {
      vec2 rel = p.xz - uCutA.xy;
      float along = dot(rel, uCutA.zw);
      float across = abs(rel.x * uCutA.w - rel.y * uCutA.z);
      if (along > -0.5 && along < uCutB.x + 0.5 && across < uCutB.y && p.y > uCutB.z && p.y < uCutB.w) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; return; }
    }
    // (under a roof, a gallery, the tunnel's mountain: none falls in its shelter; RainCover)
    if (p.y < coverAt(p.xz) - 0.2) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; return; }
    float dist = length(p - cameraPosition);
    // (big and soft up close, a point far off; none right at the lens)
    float size = uSize * (0.55 + 0.9 * fract(seed.z * 13.7)) * (1.0 + uBig * (1.0 - smoothstep(0.6, 5.0, dist)));
    vA = smoothstep(uNear.x, uNear.y, dist) * (1.0 - smoothstep(22.0, 38.0, dist));
    // a billboard facing the camera
    vec3 toCam = normalize(cameraPosition - p);
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
    vec3 up = cross(toCam, right);
    vK = 1.0;
    // (the gentle style: stretched along the way it crosses the view as the auto drives through it)
    vec3 vrel = vec3(uWind.x, -fall, uWind.z) - uCamVel;
    vec3 vp = vrel - toCam * dot(vrel, toCam);
    float vl = length(vp);
    if (uStreak > 0.0 && vl > 0.5) {
      right = vp / vl;
      up = normalize(cross(toCam, right));
      float len = size + min(vl * uStreak, 0.35);
      vK = max(0.35, size / len);
      vec3 wp = p + right * corner.x * len + up * corner.y * size * 0.8;
      vUv = corner;
      gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      return;
    }
    vec3 wp = p + (right * corner.x + up * corner.y) * size;
    vUv = corner;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }
`;
const flakeFrag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying float vA;
  varying float vK;
  void main() {
    float d = length(vUv);
    float a = (1.0 - smoothstep(0.35, 1.0, d)) * vA * vK * uOpacity;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

export class Snow {
  constructor(scene, { flakes = 15000, cover = null } = {}) {
    this.amount = 0; // 0..1, eased towards target
    this.target = 0;
    this.time = 0;
    const seeds = new Float32Array(flakes * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('corner', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2));
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
    g.instanceCount = flakes;
    this.u = {
      uTime: { value: 0 },
      uAmount: { value: 0 },
      uSize: { value: 0.034 },
      uCenter: { value: new THREE.Vector3() },
      uBox: { value: new THREE.Vector3(48, 26, 48) },
      uWind: { value: new THREE.Vector3(0.9, 0, 0.35) },
      uColor: { value: new THREE.Color(0.96, 0.97, 1.0) },
      uOpacity: { value: 0.9 },
      uNear: { value: new THREE.Vector2(0.35, 1.4) },
      uBig: { value: 1.4 },
      uStreak: { value: 0 },
      uCamVel: { value: new THREE.Vector3() },
      uCutA: { value: new THREE.Vector4() },
      uCutB: { value: new THREE.Vector4() },
      ...coverUniforms(cover),
    };
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.u,
        vertexShader: flakeVert,
        fragmentShader: flakeFrag,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true, // (see Rain: one pass for a double-sided transparent mesh)
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** A tunnel's bore no flake falls in ({ x, z, dx, dz, len, half, y0, y1 } as world/terrain.js's cuts), or null. */
  setCut(c) {
    this.u.uCutA.value.set(c?.x ?? 0, c?.z ?? 0, c?.dx ?? 0, c?.dz ?? 0);
    this.u.uCutB.value.set(c?.len ?? 0, c?.half ?? 0, c?.y0 ?? 0, c?.y1 ?? 0);
  }

  /**
   * How it falls: 'mountain' (the hills' snowfall: as many flakes as the weather sends, the
   * near ones big soft discs) or 'gentle' (Park Street's midnight: a light fall, smaller, none
   * within a few metres of the lens, each a short streak as the auto drives through it).
   */
  setStyle(style = 'mountain') {
    const gentle = style === 'gentle';
    this.style = style;
    this.cap = gentle ? 0.4 : 1; // (of the flakes: seed.w > uAmount is skipped)
    this.u.uSize.value = gentle ? 0.024 : 0.034;
    this.u.uNear.value.set(gentle ? 2.6 : 0.35, gentle ? 6.5 : 1.4);
    this.u.uBig.value = gentle ? 0.3 : 1.4;
    this.u.uStreak.value = gentle ? 0.022 : 0;
  }

  /** Flakes catch the lamps at night: greyer, a little blue. */
  setNight(night) {
    this.u.uColor.value.setRGB(...(night ? [0.62, 0.68, 0.8] : [0.96, 0.97, 1.0]));
  }

  /** (Slow motion: the flakes already fall on game time; nothing changes about how one looks.) */
  setTimeScale() {}

  setSnowing(on, instant = false) {
    this.target = on ? 1 : 0;
    if (instant) this.amount = this.target;
  }

  update(dt, camera) {
    this.time += dt;
    this.amount += (this.target - this.amount) * Math.min(1, dt * 0.5);
    if (Math.abs(this.amount - this.target) < 0.002) this.amount = this.target;
    const on = this.amount > 0.01;
    this.mesh.visible = on;
    // the camera's velocity, smoothed (the streaks): a jump (a cut, a respawn) is no motion
    const vel = this.u.uCamVel.value;
    if (this.lastCam && dt > 0) {
      const dx = camera.position.x - this.lastCam.x, dy = camera.position.y - this.lastCam.y, dz = camera.position.z - this.lastCam.z;
      const jump = dx * dx + dy * dy + dz * dz > 36;
      const k = Math.min(1, dt * 10);
      vel.x += ((jump ? 0 : dx / dt) - vel.x) * k;
      vel.y += ((jump ? 0 : dy / dt) - vel.y) * k;
      vel.z += ((jump ? 0 : dz / dt) - vel.z) * k;
    }
    (this.lastCam ||= new THREE.Vector3()).copy(camera.position);
    if (!on) return;
    this.u.uTime.value = this.time;
    this.u.uAmount.value = this.amount * (this.cap ?? 1);
    this.u.uCenter.value.copy(camera.position);
  }
}
