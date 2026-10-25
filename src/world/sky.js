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
  uniform float time, cloudAmount, stars, overcast, cumulus;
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
    // (a clear morning keeps only a few high streaks: the cumulus below take over)
    cl *= 1.0 - cumulus * 0.75;
    float lit = pow(sd, 3.0) * 0.8 + 0.25 + (1.0 - smoothstep(0.0, 0.35, h)) * 0.3;
    vec3 cc = mix(cloudShade, cloudColor, clamp(lit + (n2 - 0.5) * 0.6, 0.0, 1.0));
    // monsoon: a rolling grey deck of cloud over the whole dome
    cl = max(cl * cloudAmount, overcast * smoothstep(-0.05, 0.08, h) * (0.55 + 0.45 * smoothstep(0.35, 0.75, n)));
    col = mix(col, cc, cl);

    // fair-weather cumulus: rounded heaps with a flat-ish base, lit from the
    // sun's side (density sampled a step towards the sun = self shadow),
    // bright silver edges near the sun, bluish shade underneath
    if (cumulus > 0.0) {
      // projected onto a cloud layer: heaps stay big overhead, shrink to the horizon
      vec2 cu = d.xz / (h + 0.06) * 0.3 + vec2(time * 0.004, 0.0);
      float c1 = fbm(cu * 1.1);
      float c2 = fbm(cu * 3.2 + 7.3);
      float c3 = fbm(cu * 7.5 - 2.1);
      // coverage: separate heaps of cloud with clean blue gaps between them
      float shape = c1 * 0.78 + c2 * 0.26 + c3 * 0.08;
      float dens = smoothstep(0.54, 0.64, shape);
      // self-shadowing: density a step towards the sun darkens the far side
      vec2 toSun = normalize(sunDir.xz + vec2(1e-4)) * 0.09;
      float sh = fbm((cu + toSun) * 1.1) * 0.78 + c2 * 0.26;
      float light = clamp(0.55 + (shape - sh) * 6.0, 0.0, 1.0);
      // flat grey-blue bases, bright billowing tops
      float core = smoothstep(0.58, 0.78, shape);
      light = mix(light, light * 0.72, core);
      vec3 ccu = mix(cloudShade, cloudColor, light);
      // sunlit rims and a silver lining near the sun
      ccu += sunColor * (1.0 - core) * (0.12 + pow(sd, 12.0) * 0.6);
      float band = smoothstep(0.012, 0.08, h) * (1.0 - smoothstep(0.62, 0.95, h));
      float m = dens * band * cloudAmount * cumulus * (1.0 - overcast);
      // distant clouds melt into the haze
      ccu = mix(ccu, horizon, (1.0 - smoothstep(0.012, 0.14, h)) * 0.8);
      col = mix(col, ccu, m);
      // morning haze along the horizon, and the soft glow round the sun
      col = mix(col, horizon * 1.04, (1.0 - smoothstep(0.0, 0.07, h)) * 0.45 * cumulus);
      col += sunColor * pow(sd, 28.0) * 0.22 * cumulus * (1.0 - overcast);
    }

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
      cumulus: { value: 0 },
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
    u.cumulus.value = p.cumulus || 0;
    this.preset = p;
    this.skyline.applyPreset(p);
  }

  update(dt, camera) {
    this.uniforms.time.value += dt;
    this.mesh.position.copy(camera.position);
    this.skyline.update(camera);
  }

  /** The city on the horizon: 'gurugram' (glass towers) or 'delhi' (domes and minarets). */
  setSkyline(style) {
    if (this.skyline.style === style) return;
    this.skyline.style = style;
    if (this.preset) this.skyline.applyPreset(this.preset);
  }
}

/**
 * Distant skyline: two painted cylinders (far + near) with lit windows,
 * following the camera so they always sit on the horizon. Gurugram's is
 * glass towers; Delhi's is low, with domes, minarets and the odd tower.
 */
class Skyline {
  constructor(scene) {
    this.style = 'gurugram';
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
    if (this.style === 'delhi') return this.paintDelhi(layer, color, windowCol);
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

  /** Delhi: low roofs, domes on drums, minaret pairs, chhatris, a tower here and there. */
  paintDelhi(layer, color, windowCol) {
    const { canvas, seed, dense } = layer;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const rnd = mulberry32(seed + 100);
    ctx.fillStyle = color;
    let x = 0;
    while (x < W) {
      const w = 30 + rnd() * 80;
      const h = (18 + rnd() * 40) * (0.8 + dense * 0.2);
      ctx.fillRect(x, H - h, w, h);
      const t = rnd();
      if (t < 0.12) {
        // a dome on a drum
        const r = Math.min(w * 0.35, 24);
        ctx.fillRect(x + w / 2 - r * 0.8, H - h - 10, r * 1.6, 10);
        ctx.beginPath();
        ctx.arc(x + w / 2, H - h - 10, r, Math.PI, 0);
        ctx.fill();
        ctx.fillRect(x + w / 2 - 1.5, H - h - 10 - r - 8, 3, 8);
      } else if (t < 0.2) {
        // a pair of minarets
        for (const mx of [x + 4, x + w - 9]) {
          ctx.fillRect(mx, H - h - 46, 5, 46);
          ctx.beginPath();
          ctx.arc(mx + 2.5, H - h - 46, 5, Math.PI, 0);
          ctx.fill();
        }
      } else if (t < 0.32) {
        // chhatris along the roof
        for (let cx = x + 8; cx < x + w - 8; cx += 18) {
          ctx.fillRect(cx - 5, H - h - 7, 10, 7);
          ctx.beginPath();
          ctx.arc(cx, H - h - 7, 6, Math.PI, 0);
          ctx.fill();
        }
      } else if (t < 0.38) {
        // an office tower near CP
        const th = 80 + rnd() * 60;
        ctx.fillRect(x + w * 0.2, H - th, w * 0.5, th);
      }
      ctx.fillStyle = windowCol;
      for (let wy = H - h + 6; wy < H - 6; wy += 8) {
        for (let wx = x + 4; wx < x + w - 4; wx += 7) if (rnd() < 0.12) ctx.fillRect(wx, wy, 2.5, 3);
      }
      ctx.fillStyle = color;
      x += w + (rnd() < 0.35 ? rnd() * 40 : 0);
    }
    const g = ctx.createLinearGradient(0, H * 0.55, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, color);
    ctx.fillStyle = g;
    ctx.fillRect(0, H * 0.55, W, H * 0.45);
    layer.tex.needsUpdate = true;
  }

  applyPreset(p) {
    // lit windows at dusk and night; by day the far towers just look glazed
    const win = p.stars > 0 ? 'rgba(255,214,150,0.95)' : p.windowGlow < 0.4 ? 'rgba(70,92,120,0.45)' : 'rgba(255,220,170,0.55)';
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
