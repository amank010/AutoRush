import * as THREE from 'three';
import { COVER_GLSL } from './RainCover.js';
import { coverUniforms } from './Rain.js';

// Falling snow (a mountain track set to rain: World.setRain), animated wholly
// on the GPU like the rain: every flake's place is a function of its seed and
// the clock, wrapped into a box round the camera. Flakes fall slowly, each
// drifting on the wind and swaying in its own small circles; close ones are
// big soft discs (out of focus), far ones small and sharp; they thin out into
// the mist. Nothing per frame on the CPU but a few uniforms.

const flakeVert = /* glsl */ `
  attribute vec2 corner; // -1..1
  attribute vec4 seed;
  uniform float uTime, uAmount, uSize;
  uniform vec3 uCenter, uBox, uWind;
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
    float size = uSize * (0.55 + 0.9 * fract(seed.z * 13.7)) * (1.0 + 1.4 * (1.0 - smoothstep(0.6, 5.0, dist)));
    vA = smoothstep(0.35, 1.4, dist) * (1.0 - smoothstep(22.0, 38.0, dist));
    // a billboard facing the camera
    vec3 toCam = normalize(cameraPosition - p);
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
    vec3 up = cross(toCam, right);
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
  void main() {
    float d = length(vUv);
    float a = (1.0 - smoothstep(0.35, 1.0, d)) * vA * uOpacity;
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
    if (!on) return;
    this.u.uTime.value = this.time;
    this.u.uAmount.value = this.amount;
    this.u.uCenter.value.copy(camera.position);
  }
}
