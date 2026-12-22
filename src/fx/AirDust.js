import * as THREE from 'three';
import { WORLD_FX } from '../world/materials.js';
import { leafWake } from '../world/leafLitter.js';
import { LAMPS, VEHICLES } from '../world/roadLight.js';

/**
 * Dust in the air (23 Dec 2026, the user: "add dust particles around, and
 * little bit of scattering of dust and light through lights like lamp and
 * auto lights"). Two things, a draw call each, both worked out on the GPU:
 *
 *  - motes: fine specks drifting in a box ahead of the camera, wrapped as it
 *    moves (as fx/Snow.js). Next to nothing in the shade; each lights up in
 *    whatever light it floats through: a street lamp's cone, a headlamp's
 *    beam, the red behind a tail lamp. An auto stirs up the ones it passes.
 *    Only where it is dark: at night, and by day in a tunnel or an underpass
 *    (the user, the same day: "in night mainly, or while in dark area", and
 *    small, smooth, light and few: they had been long blobs at speed).
 *  - beams: the light itself, seen in the dust. A soft shaft under each
 *    street lamp and ahead of each headlamp, with the dust moving through it.
 *
 * As in real air ("see in how real life these scattering shows and work"):
 * specks this size throw light onward, along its own way (Mie scattering's
 * forward lobe), so both glow with a lamp ahead of you, are dim from the
 * side, and go to almost nothing with the light behind you: your own
 * headlamps' beam. And they add light, so they show against the dark only.
 *
 * The lamps are the ones the road is lit by (world/roadLight.js's uniforms),
 * so what glows in the air and what is lit on the ground always agree, and
 * none of it is a three.js light. Rain washes it out of the air.
 */
export const DUST = {
  motes: { full: 1000, lite: 330 },
  // m: the air it floats in (a phone's is smaller, so a third of the motes are as thick in it)
  box: { full: [40, 8.5, 40], lite: [25, 7, 25] },
  size: 0.009, // m, half a mote (0.6 to 1.6 of it)
  px: 1.5, // half a mote's least size on the screen, pixels (smaller ones shimmer; they are drawn fainter instead)
  most: 0.0032, // … and its most, of the picture's height: none is ever a blob, however near
  lampLong: 6.4, // m: how far down a street lamp's shaft shows
  headLong: 15, // m: … and ahead a headlamp's
};
const SEGS = 8; // along a beam

/** How much of the light going `way` is thrown on to the eye (Henyey-Greenstein, g 0.55): 3 towards the lamp, 0.47 side on, 0.19 with it behind us. */
const PHASE = /* glsl */ `
  float onward(vec3 way, vec3 toEye) {
    return min(0.6975 / pow(1.3025 - 1.1 * dot(way, toEye), 1.5), 3.0);
  }
`;

const moteVert = (lamps, vehicles) => /* glsl */ `
  attribute vec2 corner;
  attribute vec4 seed;
  uniform float uTime, uAmount, uSize, uPx, uMost;
  uniform vec3 uCenter, uBox, uWind, uCamVel, uAir;
  uniform vec4 uEnvLamps[8];
  uniform vec3 uEnvLampCol;
  uniform vec4 uVeh[6];
  uniform vec4 uVehDir[6];
  uniform float uWake[6];
  uniform vec4 uBeam, uBeamDir;
  varying vec2 vUv;
  varying vec3 vCol;
  const vec3 HEADCOL = vec3(1.0, 0.92, 0.76);
  ${PHASE}
  float inBeam(vec3 p, vec3 from, vec2 dir) {
    vec3 d = p - from;
    float f = dot(d.xz, dir);
    float w = 0.35 + max(f, 0.0) * 0.16;
    float lat = dot(d.xz, vec2(-dir.y, dir.x));
    float up = d.y + f * 0.03;
    return step(0.0, f) * exp(-(lat * lat + up * up * 1.6) / (w * w)) * (1.0 - smoothstep(4.0, 16.0, f));
  }
  void main() {
    vUv = corner;
    vCol = vec3(0.0);
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    if (seed.w > uAmount) return;
    float r = fract(seed.w * 91.7);
    // carried on the wind, sinking and rising by turns, each in a lazy circle of its own
    vec3 p = seed.xyz * uBox + uWind * uTime * (0.6 + 0.8 * r);
    float ph = seed.x * 40.0 + seed.z * 23.0;
    p += vec3(sin(uTime * 0.7 + ph), sin(uTime * 0.43 + ph * 1.7) * 0.6, cos(uTime * 0.6 + ph)) * 0.3;
    p = uCenter + mod(p - uCenter + uBox * 0.5, uBox) - uBox * 0.5;
    float stir = 0.0;
    vec3 lit = uAir;
    vec3 toEye = normalize(cameraPosition - p);
    for (int i = 0; i < ${vehicles}; i++) {
      vec4 T = uVeh[i];
      vec4 D = uVehDir[i];
      if (uWake[i] <= 0.0 && T.w <= 0.0 && D.z <= 0.0) continue;
      vec3 rel = p - T.xyz;
      float along = dot(rel.xz, D.xy);
      float lat = dot(rel.xz, vec2(-D.y, D.x));
      float back = max(-along, 0.0);
      float k = uWake[i] * smoothstep(0.6, -1.0, along) * (1.0 - smoothstep(3.0, 13.0, back)) * exp(-lat * lat * 0.35);
      stir += k;
      float ang = uTime * 3.0 + ph + back;
      p += (vec3(sin(ang), 0.5 + 0.5 * cos(ang * 0.8), cos(ang)) * 0.45 + vec3(D.x, 0.0, D.y) * 0.5) * k;
      lit += vec3(1.0, 0.09, 0.05) * T.w * 0.5 * step(along, 0.2) * exp(-(lat * lat + rel.y * rel.y) / (0.5 + back * 0.5)) / (1.0 + back * back * 0.12);
      if (D.z > 0.0) lit += HEADCOL * D.z * 1.6 * onward(vec3(D.x, 0.0, D.y), toEye) * inBeam(p, T.xyz + vec3(D.x, 0.0, D.y) * D.w, D.xy);
    }
    if (uBeam.w > 0.0) lit += HEADCOL * uBeam.w * 1.6 * onward(vec3(uBeamDir.x, 0.0, uBeamDir.y), toEye) * inBeam(p, uBeam.xyz, uBeamDir.xy);
    for (int i = 0; i < ${lamps}; i++) {
      vec4 L = uEnvLamps[i];
      if (L.w <= 0.0) continue;
      vec3 d = p - L.xyz;
      float down = max(-d.y, 0.0);
      float cone = 1.0 - smoothstep(0.35, 1.0, length(d.xz) / (0.5 + down * 0.75));
      lit += uEnvLampCol * L.w * cone * step(d.y, 0.0) * 2.4 * onward(normalize(d), toEye) / (1.0 + dot(d, d) * 0.05);
    }
    vec3 to = p - cameraPosition;
    float dist = length(to);
    vec3 fwd = to / dist;
    float size = uSize * (0.6 + r);
    float px = dist * uPx;
    // (none in front of the player's own auto, 5 to 7 m off: they read as spots on its roof)
    float a = min(1.0, (size * size) / (px * px)) * smoothstep(7.0, 11.0, dist) * (1.0 - smoothstep(uBox.x * 0.42, uBox.x * 0.7, dist)) * (1.0 + stir * 0.6);
    size = clamp(size, px, max(px, dist * uMost));
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), -fwd));
    vec3 up = cross(-fwd, right);
    // drawn out a little along the way it goes past, as a lens sees it: never more than twice its size
    vec3 vp = -uCamVel + fwd * dot(uCamVel, fwd);
    float vl = length(vp);
    float len = size;
    if (vl > 0.5) {
      right = vp / vl;
      up = normalize(cross(-fwd, right));
      len = size * (1.0 + min(vl * 0.035, 1.0));
    }
    a *= size / len;
    vCol = lit * a * 2.4;
    if (max(vCol.r, max(vCol.g, vCol.b)) < 0.003) return;
    gl_Position = projectionMatrix * viewMatrix * vec4(p + right * corner.x * len + up * corner.y * size, 1.0);
  }
`;
const moteFrag = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vCol;
  void main() {
    float d = dot(vUv, vUv);
    if (d > 1.0) discard;
    // (soft right to its edge, a bright middle and no rim)
    gl_FragColor = vec4(vCol * (exp(-3.5 * d) - 0.0302), 1.0);
  }
`;

const beamVert = (lamps, vehicles) => /* glsl */ `
  attribute vec2 corner; // (-1..1 across, 0 the lamp .. 1 the end)
  attribute float which;
  uniform float uShaft, uHeads;
  uniform vec4 uEnvLamps[8];
  uniform vec3 uEnvLampCol;
  uniform vec4 uVeh[6];
  uniform vec4 uVehDir[6];
  uniform vec4 uBeam, uBeamDir;
  varying vec3 vP;
  varying vec3 vCol;
  varying vec2 vAt;
  varying float vUp; // (m over the road)
  ${PHASE}
  void main() {
    int i = int(which + 0.5);
    vec3 from, axis;
    float len, w0, w1, k;
    float ground = -1000.0;
    float near = 1.5;
    vCol = vec3(1.0, 0.92, 0.76) * uHeads;
    if (i < ${lamps}) {
      vec4 L = uEnvLamps[i];
      from = L.xyz - vec3(0.0, 0.12, 0.0);
      axis = vec3(0.0, -1.0, 0.0);
      len = ${DUST.lampLong.toFixed(1)};
      w0 = 0.2;
      w1 = 2.5;
      k = L.w;
      vCol = uEnvLampCol * uShaft;
    } else if (i < ${lamps + vehicles}) {
      vec4 T = uVeh[i - ${lamps}];
      vec4 D = uVehDir[i - ${lamps}];
      axis = normalize(vec3(D.x, -0.05, D.y));
      from = T.xyz + vec3(D.x, 0.0, D.y) * D.w;
      len = ${DUST.headLong.toFixed(1)};
      w0 = 0.28;
      w1 = 2.2;
      k = D.z;
      ground = T.y - 0.7;
      near = 3.0;
    } else {
      axis = normalize(vec3(uBeamDir.x, -0.05, uBeamDir.y));
      from = uBeam.xyz;
      len = ${DUST.headLong.toFixed(1)};
      w0 = 0.28;
      w1 = 2.2;
      k = uBeam.w;
      ground = uBeam.y - 0.72;
      near = 3.0;
    }
    vAt = corner;
    vP = from + axis * corner.y * len;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    if (k <= 0.002) return;
    vec3 to = vP - cameraPosition;
    float dist = length(to);
    vec3 across = cross(axis, to / dist);
    float side = length(across); // (0: looking straight along it)
    if (side < 0.02) return;
    vP += across / side * corner.x * mix(w0, w1, corner.y);
    vUp = vP.y - ground;
    // (never a sheet of light over the lens, nor a card seen end on; gone into the distance)
    vCol *= onward(axis, -to / dist) * 1.6;
    vCol *= k * smoothstep(near, near * 3.4, dist) * (1.0 - smoothstep(45.0, 75.0, dist)) * smoothstep(0.03, 0.22, side);
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }
`;
const beamFrag = /* glsl */ `
  uniform sampler2D uBrush;
  uniform float uTime, uClear;
  varying vec3 vP;
  varying vec3 vCol;
  varying vec2 vAt;
  varying float vUp; // (m over the road)
  void main() {
    // (max: at a ribbon's very edge these run a hair below 0, and a power of that is no number at all)
    float e = max(1.0 - vAt.x * vAt.x, 0.0);
    float a = e * e * pow(max(1.0 - vAt.y, 0.0), 1.6) * smoothstep(0.0, 0.05, vAt.y) * smoothstep(0.0, 0.75, vUp); // (it thins out into the road, no edge where it meets it)
    // the dust going through it, in two sizes of drift (small mips: clouds of it, not the brush's strokes)
    vec2 at = vec2(vP.x + vP.z * 0.8, vP.y * 1.2);
    float n = textureLod(uBrush, at * 0.05 + vec2(uTime * 0.012, uTime * 0.007), 4.5).r * 0.6 + textureLod(uBrush, at * 0.13 - vec2(uTime * 0.021, uTime * 0.013), 4.0).r * 0.4;
    a *= mix(mix(0.7, 1.25, smoothstep(0.35, 0.65, n)), 0.8, uClear);
    if (a < 0.003) discard;
    gl_FragColor = vec4(vCol * a, 1.0);
  }
`;

export class AirDust {
  constructor(scene, { lite = false } = {}) {
    this.time = 0;
    this.amount = 1; // eased towards target: none in the rain
    this.target = 1;
    this.night = false;
    this.dark = 0; // how dark it is round the camera by day: 1 deep under a roof (setDark)
    const lamps = lite ? LAMPS.lite : LAMPS.full;
    const vehicles = lite ? VEHICLES.lite : VEHICLES.full;
    const shared = {
      uTime: { value: 0 },
      uEnvLamps: WORLD_FX.uEnvLamps,
      uEnvLampCol: WORLD_FX.uEnvLampCol,
      uVeh: WORLD_FX.uVeh,
      uVehDir: WORLD_FX.uVehDir,
      uBeam: { value: new THREE.Vector4(0, 0, 0, 0) }, // the player's headlamp: where, how bright
      uBeamDir: { value: new THREE.Vector4(0, 1, 0, 0) },
    };
    this.u = {
      ...shared,
      uAmount: { value: 1 },
      uSize: { value: DUST.size },
      uPx: { value: 0.0024 },
      uMost: { value: 0.0037 },
      uCenter: { value: new THREE.Vector3() },
      uBox: { value: new THREE.Vector3(...(lite ? DUST.box.lite : DUST.box.full)) },
      uWind: { value: new THREE.Vector3(0.35, 0.02, 0.2) },
      uCamVel: { value: new THREE.Vector3() },
      uAir: { value: new THREE.Color(0, 0, 0) },
      uWake: leafWake,
    };
    this.b = { ...shared, uBrush: WORLD_FX.uBrush, uShaft: { value: 0 }, uHeads: { value: 0 }, uClear: { value: 0 } };
    const look = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true };

    const count = lite ? DUST.motes.lite : DUST.motes.full;
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('corner', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2));
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
    g.instanceCount = count;
    this.motes = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: moteVert(lamps, vehicles), fragmentShader: moteFrag, ...look }));
    this.motes.name = 'dustMotes';

    const b = new THREE.InstancedBufferGeometry();
    const corners = [];
    const idx = [];
    for (let s = 0; s <= SEGS; s++) {
      corners.push(-1, s / SEGS, 1, s / SEGS);
      if (s < SEGS) idx.push(s * 2, s * 2 + 1, s * 2 + 2, s * 2 + 1, s * 2 + 3, s * 2 + 2);
    }
    b.setAttribute('corner', new THREE.Float32BufferAttribute(corners, 2));
    b.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((SEGS + 1) * 6), 3));
    b.setIndex(idx);
    const n = lamps + vehicles + 1;
    b.setAttribute('which', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => i), 1));
    b.instanceCount = n;
    this.beams = new THREE.Mesh(b, new THREE.ShaderMaterial({ uniforms: this.b, vertexShader: beamVert(lamps, vehicles), fragmentShader: beamFrag, ...look }));
    this.beams.name = 'dustBeams';
    for (const m of [this.motes, this.beams]) {
      m.frustumCulled = false;
      m.renderOrder = 5;
      m.visible = false;
      scene.add(m);
    }
  }

  /** The air of this time of day and place (World.applyPreset). p: the preset; env: the world's. */
  setLook(p, { night = false, snow = false } = {}) {
    this.k = (p.dust ?? 1) * (snow ? 0.35 : 1);
    this.night = night;
    // (what no lamp reaches is next to nothing)
    this.u.uAir.value.set(p.hazeColor || p.fogColor).multiplyScalar(night ? 0.05 : 0.03);
    this.b.uShaft.value = (p.dustShaft ?? (night ? 0.24 : 0)) * this.k;
    this.b.uHeads.value = (p.dustBeam ?? (night ? 0.42 : 0.18)) * this.k;
  }

  /** How dark it is round the camera, whatever the time of day: a tunnel or an underpass (Game's tunnelK, 0..1). */
  setDark(k) {
    this.dark = k;
  }

  /** Wet weather: rain takes the dust out of the air (the beams stay, in the rain's own haze). */
  setRain(on, instant = false) {
    this.target = on ? 0 : 1;
    if (instant) this.amount = this.target;
  }

  /** The player's headlamp (the others' are in World.setVehicleLights' list): its place, heading, how bright 0..1. */
  setBeam(x, y, z, h, k) {
    this.u.uBeam.value.set(x, y, z, k);
    this.u.uBeamDir.value.set(Math.sin(h), Math.cos(h), 0, 0);
  }

  update(dt, camera, viewHeight = 720) {
    this.time += dt;
    this.amount += (this.target - this.amount) * Math.min(1, dt * 0.6);
    const k = this.amount * (this.k ?? 1) * (this.night ? 1 : this.dark);
    this.u.uTime.value = this.time % 3600;
    this.b.uClear.value = 1 - this.amount;
    this.motes.visible = k > 0.02;
    this.beams.visible = (this.b.uShaft.value > 0 && this.b.uEnvLampCol.value.r > 0.01) || (this.b.uHeads.value > 0 && this.u.uBeam.value.w > 0.01);
    // the camera's velocity, smoothed; a cut or a rescue is no motion (as Snow)
    const vel = this.u.uCamVel.value;
    const c = camera.position;
    if (this.lastCam && dt > 0) {
      const d = _v.subVectors(c, this.lastCam);
      if (d.lengthSq() > 36) d.set(0, 0, 0);
      vel.lerp(d.divideScalar(dt), Math.min(1, dt * 10));
    }
    (this.lastCam ||= new THREE.Vector3()).copy(c);
    if (!this.motes.visible) return;
    this.u.uAmount.value = Math.min(1, k);
    // (the box sits ahead of the lens, where it is looked at)
    camera.getWorldDirection(_v);
    const ahead = this.u.uBox.value.x * 0.42;
    this.u.uCenter.value.set(c.x + _v.x * ahead, c.y + 0.7, c.z + _v.z * ahead);
    const high = 2 * Math.tan((camera.fov * Math.PI) / 360); // (the picture's height, a metre away)
    this.u.uPx.value = (DUST.px * high) / Math.max(200, viewHeight);
    this.u.uMost.value = DUST.most * high;
  }
}
const _v = new THREE.Vector3();
