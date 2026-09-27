import * as THREE from 'three';
import { makeCanvas, canvasTexture, mulberry32 } from './textures.js';

const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww; // always at the far plane
  }
`;

const skyFrag = /* glsl */ `
  uniform vec3 top, mid, horizon, ground, sunColor, sunDir, cloudColor, cloudShade;
  uniform float time, cloudAmount, stars, overcast;
  varying vec3 vDir;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    // bands sit low so the whole gradient reads from a race camera
    vec3 col = mix(horizon, mid, smoothstep(-0.02, 0.16, h));
    col = mix(col, top, smoothstep(0.12, 0.55, h));
    col = mix(ground, col, smoothstep(-0.08, 0.0, h));

    float sd = max(dot(d, normalize(sunDir)), 0.0);
    // horizon glow toward the sun
    col += sunColor * pow(sd, 6.0) * 0.35 * (1.0 - smoothstep(0.0, 0.5, h)) * (1.0 - overcast * 0.7);

    // painterly cloud streaks: stretched fbm on the dome
    vec2 uv = d.xz / (h + 0.18);
    uv *= vec2(0.9, 2.4);
    float n = fbm(uv * 0.9 + vec2(time * 0.004, 0.0));
    float n2 = fbm(uv * 2.3 - vec2(time * 0.006, 3.0));
    float cl = smoothstep(0.5, 0.78, n * 0.75 + n2 * 0.35);
    cl *= smoothstep(0.02, 0.12, h) * (1.0 - smoothstep(0.45, 0.8, h));
    float lit = pow(sd, 3.0) * 0.8 + 0.25 + (1.0 - smoothstep(0.0, 0.35, h)) * 0.3;
    vec3 cc = mix(cloudShade, cloudColor, clamp(lit + (n2 - 0.5) * 0.6, 0.0, 1.0));
    // monsoon: a rolling grey deck of cloud over the whole dome
    cl = max(cl * cloudAmount, overcast * smoothstep(-0.05, 0.08, h) * (0.55 + 0.45 * smoothstep(0.35, 0.75, n)));
    col = mix(col, cc, cl);

    // sun disc on top of everything
    col += sunColor * (smoothstep(0.9993, 0.9997, sd) * 5.0 + pow(sd, 400.0) * 1.5) * (1.0 - overcast);

    // stars
    if (stars > 0.0) {
      vec2 sp = d.xz / (h + 0.05) * 120.0;
      float s = step(0.996, hash(floor(sp))) * smoothstep(0.1, 0.5, h);
      float tw = 0.6 + 0.4 * sin(time * 3.0 + hash(floor(sp)) * 40.0);
      col += vec3(s * tw * stars * 1.6);
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

export class Sky {
  constructor(scene) {
    this.uniforms = {
      top: { value: new THREE.Color() },
      mid: { value: new THREE.Color() },
      horizon: { value: new THREE.Color() },
      ground: { value: new THREE.Color() },
      sunColor: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(-1, 0.2, 0) },
      cloudColor: { value: new THREE.Color() },
      cloudShade: { value: new THREE.Color() },
      cloudAmount: { value: 1 },
      stars: { value: 0 },
      overcast: { value: 0 },
      time: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    scene.add(this.mesh);

    this.skyline = new Skyline(scene);
  }

  applyPreset(p) {
    const u = this.uniforms;
    u.top.value.set(p.skyTop);
    u.mid.value.set(p.skyMid);
    u.horizon.value.set(p.skyHorizon);
    u.ground.value.set(p.skyGround);
    u.sunColor.value.set(p.sunColor);
    u.sunDir.value.set(...p.sunDir).normalize();
    u.cloudColor.value.set(p.cloudColor);
    u.cloudShade.value.set(p.cloudShade);
    u.cloudAmount.value = p.cloudAmount;
    u.stars.value = p.stars;
    u.overcast.value = p.overcast || 0;
    this.skyline.applyPreset(p);
  }

  update(dt, camera) {
    this.uniforms.time.value += dt;
    this.mesh.position.copy(camera.position);
    this.skyline.update(camera);
  }
}

/**
 * Distant Gurugram skyline: two painted cylinders (far + near) with lit
 * windows, following the camera so they always sit on the horizon.
 */
class Skyline {
  constructor(scene) {
    this.group = new THREE.Group();
    this.layers = [];
    const specs = [
      { radius: 900, height: 150, seed: 3, dense: 0.8, key: 'skylineFar', yOff: -8 },
      { radius: 760, height: 120, seed: 8, dense: 1.0, key: 'skylineColor', yOff: -10 },
    ];
    for (const sp of specs) {
      const canvas = makeCanvas(4096, 256);
      const tex = canvasTexture(canvas, { repeat: true, aniso: 4 });
      tex.wrapT = THREE.ClampToEdgeWrapping;
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, side: THREE.BackSide });
      const geo = new THREE.CylinderGeometry(sp.radius, sp.radius, sp.height, 64, 1, true);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = sp.height / 2 + sp.yOff;
      mesh.renderOrder = -9;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.layers.push({ ...sp, canvas, tex, mat, mesh });
    }
    scene.add(this.group);
  }

  paint(layer, color, windowCol) {
    const { canvas, seed, dense } = layer;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const rnd = mulberry32(seed);
    ctx.clearRect(0, 0, W, H);
    let x = 0;
    while (x < W) {
      const w = 20 + rnd() * 70;
      const tall = rnd() < 0.18 * dense;
      const h = (tall ? 90 + rnd() * 130 : 25 + rnd() * 70) * (0.8 + dense * 0.2);
      ctx.fillStyle = color;
      ctx.fillRect(x, H - h, w, h);
      // occasional crown / antenna / slanted top (Cyber City towers)
      if (tall && rnd() < 0.5) ctx.fillRect(x + w * 0.45, H - h - 18, 3, 18);
      if (tall && rnd() < 0.3) {
        ctx.beginPath();
        ctx.moveTo(x, H - h);
        ctx.lineTo(x + w, H - h - 20);
        ctx.lineTo(x + w, H - h);
        ctx.fill();
      }
      // lit windows
      ctx.fillStyle = windowCol;
      for (let wy = H - h + 6; wy < H - 6; wy += 7) {
        for (let wx = x + 4; wx < x + w - 4; wx += 6) {
          if (rnd() < 0.16) ctx.fillRect(wx, wy, 2.5, 3);
        }
      }
      x += w + (rnd() < 0.3 ? rnd() * 30 : 0);
    }
    // haze at the base
    const g = ctx.createLinearGradient(0, H * 0.55, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, color);
    ctx.fillStyle = g;
    ctx.fillRect(0, H * 0.55, W, H * 0.45);
    layer.tex.needsUpdate = true;
  }

  applyPreset(p) {
    const win = p.stars > 0 ? 'rgba(255,214,150,0.95)' : 'rgba(255,220,170,0.55)';
    this.paint(this.layers[0], p.skylineFar, win);
    this.paint(this.layers[1], p.skylineColor, win);
    this.layers[0].tex.repeat.set(3, 1);
    this.layers[1].tex.repeat.set(2, 1);
  }

  update(camera) {
    this.group.position.x = camera.position.x;
    this.group.position.z = camera.position.z;
  }
}
