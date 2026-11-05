import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { CROSS } from '../track/roadMesh.js';
import { makeGlowPoints } from './props.js';
import { addSignQuad } from './signs.js';
import { makeCanvas, canvasTexture, mulberry32 } from './textures.js';
import { surfaceAt, SURF } from './corridor.js';
import { nearby } from './streetProps.js';

const C = (h) => new THREE.Color(h);
const MARIGOLD = ['#f08a12', '#f2a311', '#dd6d00', '#f5b81f', '#c9d14a'].map(C);
const LEAF = C('#2f7a2e');
const BULBS = ['#ffd27a', '#ff9d4a', '#ff5fb0', '#ffe9a8'].map(C);
const FLAME = C('#ffc75a');
const HINDI = '"Baloo 2", "Kohinoor Devanagari", "Devanagari Sangam MN", sans-serif';
const SIGNAL_CLEAR = 40; // m: nothing hung across the road in front of a signal
const ARCH_EVERY = 165; // m round the lap
const FESTOON_EVERY = 110;
const PERIOD = 7; // s between one burst of a firework and its next

/** A row of little lit diyas, for the signs. */
function paintDiyas(ctx, w, y, size, n) {
  for (let k = 0; k < n; k++) {
    const x = ((k + 0.5) / n) * w;
    const glow = ctx.createRadialGradient(x, y - size * 0.9, 0, x, y - size * 0.9, size * 1.9);
    glow.addColorStop(0, 'rgba(255,200,90,0.85)');
    glow.addColorStop(1, 'rgba(255,160,40,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - size * 2, y - size * 3, size * 4, size * 4);
    ctx.fillStyle = '#c4622a';
    ctx.beginPath();
    ctx.moveTo(x - size, y - size * 0.3);
    ctx.quadraticCurveTo(x, y + size * 0.75, x + size, y - size * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd84d';
    ctx.beginPath();
    ctx.moveTo(x, y - size * 1.5);
    ctx.quadraticCurveTo(x + size * 0.42, y - size * 0.7, x, y - size * 0.32);
    ctx.quadraticCurveTo(x - size * 0.42, y - size * 0.7, x, y - size * 1.5);
    ctx.fill();
  }
}

const nightSky = (ctx, w, h) => {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2a0845');
  g.addColorStop(1, '#8a1c4a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
};

/** The hoarding and the banner: original art, painted here. */
export function registerDiwaliSigns(atlas) {
  atlas.add('bb_diwali', 1024, 512, (ctx, w, h) => {
    nightSky(ctx, w, h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd34d';
    ctx.font = `400 ${h * 0.3}px "Bangers", Impact, sans-serif`;
    ctx.fillText('HAPPY DIWALI', w / 2, h * 0.36);
    ctx.fillStyle = '#fff4d6';
    ctx.font = `800 ${h * 0.2}px ${HINDI}`;
    ctx.fillText('शुभ दीपावली', w / 2, h * 0.62);
    paintDiyas(ctx, w, h * 0.87, h * 0.05, 9);
    ctx.strokeStyle = '#ffb31a';
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, w - 12, h - 12);
  });
  // (the shape of the start gantry's own banner: at a festival it takes that one's place)
  atlas.add('banner_diwali', 1536, 200, (ctx, w, h) => {
    nightSky(ctx, w, h);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    const fit = (text, font, x, max, y) => {
      ctx.font = font;
      const k = Math.min(1, max / ctx.measureText(text).width);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(k, k);
      ctx.fillText(text, 0, 0);
      ctx.restore();
    };
    ctx.fillStyle = '#ffd34d';
    fit('HAPPY DIWALI', `400 ${h * 0.66}px "Bangers", Impact, sans-serif`, w * 0.27, w * 0.46, h * 0.53);
    ctx.fillStyle = '#fff4d6';
    fit('शुभ दीपावली', `800 ${h * 0.56}px ${HINDI}`, w * 0.73, w * 0.42, h * 0.56);
    paintDiyas(ctx, w, h * 0.72, h * 0.13, 1);
    ctx.strokeStyle = '#ffb31a';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  });
}

let RANGOLI = null;
/** A rangoli, painted in rings of petals and dots on nothing (the road shows through). */
function rangoliTexture() {
  if (RANGOLI) return RANGOLI;
  const S = 768;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.translate(S / 2, S / 2);
  const R = S / 2;
  const petals = (n, r, len, wide, col, turn = 0) => {
    ctx.fillStyle = col;
    for (let k = 0; k < n; k++) {
      ctx.save();
      ctx.rotate(turn + (k / n) * Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(wide, -r - len / 2, 0, -r - len);
      ctx.quadraticCurveTo(-wide, -r - len / 2, 0, -r);
      ctx.fill();
      ctx.restore();
    }
  };
  const dots = (n, r, size, col) => {
    ctx.fillStyle = col;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r, Math.sin(a) * r, size, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  const disc = (r, col) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  };
  disc(R * 0.86, 'rgba(246,240,226,0.95)');
  disc(R * 0.83, '#b5176b');
  petals(24, R * 0.62, R * 0.2, R * 0.07, '#ff9a1f');
  petals(24, R * 0.66, R * 0.12, R * 0.035, '#fff3cf', Math.PI / 24);
  disc(R * 0.6, '#fff3cf');
  disc(R * 0.575, '#1b6fb5');
  petals(16, R * 0.34, R * 0.22, R * 0.09, '#ffd34d');
  petals(16, R * 0.38, R * 0.12, R * 0.04, '#d6246e', Math.PI / 16);
  disc(R * 0.33, '#fff3cf');
  disc(R * 0.305, '#1f8a4c');
  petals(8, R * 0.08, R * 0.2, R * 0.09, '#fff3cf');
  disc(R * 0.1, '#ff9a1f');
  disc(R * 0.045, '#ffe680');
  dots(36, R * 0.92, R * 0.024, '#fff3cf');
  RANGOLI = canvasTexture(c, { repeat: false });
  return RANGOLI;
}

/** Bursts over the city at dusk and through the night, round the lap: one draw, nothing per frame but a clock. */
class Fireworks {
  constructor(world, group, dice) {
    this.world = world;
    const track = world.track;
    const bursts = Math.round(track.length / (world.lite ? 240 : 150));
    const each = world.lite ? 70 : 130;
    const n = bursts * each;
    const pos = new Float32Array(n * 3);
    const dir = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const anim = new Float32Array(n * 2);
    const PALETTE = ['#ffb52e', '#ff4f9a', '#57d0ff', '#ff6a2b', '#9dff5a', '#ffe9a8'].map(C);
    const v = new THREE.Vector3();
    const fr = {};
    for (let b = 0, i = 0; b < bursts; b++) {
      // off to one side of the road, over the buildings; each on its own turn
      track.frameAt(((b + dice()) / bursts) * track.length, fr);
      const side = (dice() < 0.5 ? -1 : 1) * (70 + dice() * 130);
      const o = [fr.x + fr.rx * side, fr.y + 65 + dice() * 60, fr.z + fr.rz * side];
      const phase = (b * 2.3 + dice()) % PERIOD;
      const c0 = PALETTE[Math.floor(dice() * PALETTE.length)];
      const c1 = PALETTE[Math.floor(dice() * PALETTE.length)];
      const speed = 62 + dice() * 46;
      for (let k = 0; k < each; k++, i++) {
        v.set(dice() - 0.5, dice() - 0.5, dice() - 0.5).normalize().multiplyScalar(speed * (0.72 + dice() * 0.28));
        pos.set(o, i * 3);
        dir.set([v.x, v.y, v.z], i * 3);
        const c = k % 3 ? c0 : c1;
        col.set([c.r, c.g, c.b], i * 3);
        anim.set([phase, 0.7 + dice() * 0.6], i * 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aAnim', new THREE.BufferAttribute(anim, 2));
    this.u = { uTime: { value: 0 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.u,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aDir, aCol;
        attribute vec2 aAnim;
        uniform float uTime;
        varying vec3 vCol;
        varying float vA;
        const float LIFE = 2.8;
        void main() {
          float t = mod(uTime + aAnim.x, ${PERIOD.toFixed(1)});
          // (flung out fast, slowed by the air, falling as it fades)
          vec3 p = position + aDir * (1.0 - exp(-1.9 * t)) / 1.9;
          p.y -= 5.5 * t * t * 0.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float life = LIFE * aAnim.y;
          vA = t < life ? pow(1.0 - t / life, 1.3) : 0.0;
          vCol = aCol;
          gl_PointSize = t < life ? clamp(2200.0 / -mv.z, 2.5, 10.0) : 0.0;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vCol;
        varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.0, d);
          gl_FragColor = vec4(vCol * 1.5 * a * a * vA, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.name = 'fireworks';
    group.add(this.points);
  }

  update(dt, t) {
    // (nobody lets off fireworks by daylight)
    const on = this.world.presetName !== 'morning';
    this.points.visible = on;
    if (on) this.u.uTime.value = t;
  }
}

/**
 * The city dressed for Diwali: rows of diyas along the footpaths, marigold garlands
 * and lights strung over the road, rangoli at the start and along the way, fireworks at
 * dusk and at night. All of it is only looked at: nothing here is solid or takes up
 * room, and it rolls dice of its own, so the street an auto drives is the same with or
 * without it, on every device (see Crowd). Built last, round what's already standing.
 */
export function buildDiwali(world) {
  const { track, occ, clear, solids, atlas, mats } = world;
  const lite = world.lite;
  const dice = mulberry32(2026 + track.N);
  const cb = new ChunkedBuilder(400);
  const group = new THREE.Group();
  group.name = 'diwali';
  const HW = CROSS.HW;
  const kerb = HW + CROSS.CURB;
  const glowPos = [];
  const glowCol = [];
  const glow = (x, y, z, c) => {
    glowPos.push(x, y, z);
    glowCol.push(c.r, c.g, c.b);
  };
  const m4 = new THREE.Matrix4();
  // (key 'lit': flowers and flames that read in the dark, strung with lights as they are)
  const put = (geo, x, y, z, col, sy = 1, key = 'plain') => {
    m4.makeScale(1, sy, 1).setPosition(x, y, z);
    cb.get(x, z, key).addGeometry(geo, m4, col);
  };
  const fr = {};
  /** Footpath at (s, side, d)? With nothing standing there (radius r). Returns [x, y, z], or null. */
  const onWalk = (s, side, d, r = 0.3, median = false) => {
    const i = track.indexAt(s);
    if (track.elevated[i] || track.sunk?.[i]) return null;
    const h = surfaceAt(track, i, side * d);
    if (SURF.kind !== 'walk' && !(median && SURF.kind === 'grass')) return null;
    track.frameAt(s, fr);
    const x = fr.x + fr.rx * side * d;
    const z = fr.z + fr.rz * side * d;
    if (occ.get(x, z) >= 3 || clear.blocked(x, z, 0, 1, r)) return null;
    if (nearby(solids, x, z).some((c) => Math.hypot(c.x - x, c.z - z) < Math.max(c.hx, c.hz) + r)) return null;
    return [x, fr.y + h, z];
  };

  // ------------------------------------------------- diyas along the kerb
  const bowl = new THREE.CylinderGeometry(0.1, 0.055, 0.07, 7);
  const flame = new THREE.ConeGeometry(0.028, 0.1, 5);
  const CLAY = C('#b5532a');
  const CLAY2 = C('#c9682f');
  const step = lite ? 13 : 6.5;
  const row = lite ? 1 : 2;
  for (let s = 12; s < track.length - 6; s += step) {
    for (const side of [-1, 1]) {
      for (let k = 0; k < row; k++) {
        // (down a two-way road's median too: a line of light each side of the lanes)
        const at = onWalk(s + k * 0.55, side, kerb + 0.24, 0.12, true);
        if (!at) continue;
        put(bowl, at[0], at[1] + 0.035, at[2], k ? CLAY2 : CLAY);
        put(flame, at[0], at[1] + 0.12, at[2], FLAME, 1, 'lit');
        if (!k) glow(at[0], at[1] + 0.2, at[2], FLAME);
      }
    }
  }

  // ------------------------------------------ marigolds and lights on a rope
  const ball = new THREE.IcosahedronGeometry(0.115, 0);
  const small = new THREE.IcosahedronGeometry(0.085, 0);
  const pole = new THREE.CylinderGeometry(0.07, 0.09, 1, 8);
  const flower = () => MARIGOLD[Math.floor(dice() * MARIGOLD.length)];
  const rope = (a, b, sag, { gap = 0.28, strands = 0, bulbEvery = 4 } = {}) => {
    const n = Math.max(2, Math.round(a.distanceTo(b) / gap));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t);
      const z = a.z + (b.z - a.z) * t;
      put(ball, x, y, z, k % 9 === 4 ? LEAF : flower(), 1, 'lit');
      if (k % bulbEvery === 0) glow(x, y - 0.2, z, BULBS[(k / bulbEvery) % BULBS.length]);
      // strings of marigold hanging off it (a toran)
      if (strands && k % strands === 0 && t > 0.05 && t < 0.95) {
        const long = 3 + ((k / strands) % 3);
        for (let q = 1; q <= long; q++) put(small, x, y - q * 0.17, z, q === long ? LEAF : flower(), 1, 'lit');
      }
    }
  };
  /** A slim post wrapped in the festival's colours, up to height h. */
  const post = (x, y, z, h) => {
    put(pole, x, y + h / 2, z, C('#6a6f78'), h);
    for (let q = 1; q < 5; q++) put(pole, x, y + (h * q) / 5, z, q % 2 ? C('#d9531e') : C('#ffc42e'), 0.34);
  };
  const lights = world.signals?.lights || [];
  const clearOfSignals = (s) => !lights.some((l) => Math.abs(track.deltaS(l.s, s)) < SIGNAL_CLEAR);

  // over the road: post to post, footpath to footpath (over both carriageways of a two-way road)
  const banner = atlas.get('banner_diwali');
  const archS = [];
  const TOP = 8.2; // m: the rope's ends (its middle clears the highest camera, and any auto)
  for (let s = 34; s < track.length - 50; s += 6) {
    if (archS.length && s - archS[archS.length - 1] < ARCH_EVERY) continue;
    if (!clearOfSignals(s)) continue;
    const i = track.indexAt(s);
    if (track.exD?.[i] || Math.abs(track.curv[i]) > 1 / 90) continue;
    const dL = CROSS.walkEnd - 0.7;
    const dR = track.divided[i] ? CROSS.farWalkEnd - 0.7 : dL;
    const A = onWalk(s, -1, dL, 0.7);
    const B = onWalk(s, 1, dR, 0.7);
    if (!A || !B) continue;
    track.frameAt(s, fr);
    let free = true;
    for (const d of [-HW, 0, HW]) if (clear.blocked(fr.x + fr.rx * d, fr.z + fr.rz * d, 5.2, TOP + 1, 1)) free = false;
    if (!free) continue;
    post(A[0], A[1], A[2], TOP);
    post(B[0], B[1], B[2], TOP);
    const a = new THREE.Vector3(A[0], A[1] + TOP - 0.1, A[2]);
    const b = new THREE.Vector3(B[0], B[1] + TOP - 0.1, B[2]);
    rope(a, b, 1.3, { gap: lite ? 0.52 : 0.28, strands: lite ? 5 : 7, bulbEvery: lite ? 2 : 4 });
    // the greeting again, hung from one about halfway round
    if (archS.length === Math.round(track.length / ARCH_EVERY / 2)) {
      const w = 12;
      const mx = (a.x + b.x) / 2;
      const mz = (a.z + b.z) / 2;
      const y = 5.4 + w / banner.aspect / 2; // (its lower edge over the highest camera)
      cb.get(mx, mz, 'plain').box(mx, y, mz, w + 0.3, w / banner.aspect + 0.3, 0.1, fr.heading, C('#1b1233'));
      for (const f of [1, -1]) {
        const ox = mx - fr.tx * f * 0.07;
        const oz = mz - fr.tz * f * 0.07;
        addSignQuad(cb.get(ox, oz, 'signBoard'), banner, ox, y, oz, w, w / banner.aspect, fr.heading + (f > 0 ? Math.PI : 0));
      }
    }
    archS.push(s);
  }

  // a garland along the top of the start gantry (its banner carries the greeting: see props.js)
  {
    track.frameAt(1.5, fr);
    const [d0, d1] = [-(CROSS.walkEnd - 1.2), CROSS.medianCentre];
    const at = (d) => new THREE.Vector3(fr.x + fr.rx * d - fr.tx * 0.5, 8.85, fr.z + fr.rz * d - fr.tz * 0.5);
    rope(at(d0), at(d1), 0, { gap: lite ? 0.5 : 0.3, bulbEvery: 3 });
  }

  // along the footpaths, between them
  for (let s = 60 + dice() * 40; s < track.length - 40; s += lite ? FESTOON_EVERY * 2 : FESTOON_EVERY) {
    for (const side of [-1, 1]) {
      const d = CROSS.walkEnd - 0.7;
      const A = onWalk(s, side, d, 0.6);
      const B = onWalk(s + 24, side, d, 0.6);
      if (!A || !B || archS.some((q) => Math.abs(track.deltaS(q, s + 12)) < 26)) continue;
      post(A[0], A[1], A[2], 5);
      post(B[0], B[1], B[2], 5);
      rope(new THREE.Vector3(A[0], A[1] + 4.9, A[2]), new THREE.Vector3(B[0], B[1] + 4.9, B[2]), 0.7, { gap: lite ? 0.7 : 0.42, strands: lite ? 0 : 8, bulbEvery: lite ? 2 : 3 });
    }
  }

  // --------------------------------------------------------------- rangoli
  const spots = [];
  // the big one on the road, in front of the grid
  track.frameAt(22, fr);
  if (!track.elevated[track.indexAt(22)] && !track.sunk?.[track.indexAt(22)]) spots.push([fr.x, fr.y + 0.035, fr.z, Math.min(HW * 1.45, 12)]);
  for (let s = 90 + dice() * 60; s < track.length - 30; s += lite ? 240 : 150) {
    const side = dice() < 0.5 ? -1 : 1;
    const at = onWalk(s, side, kerb + 2.2, 1.5);
    if (at) spots.push([at[0], at[1] + 0.02, at[2], 2.7]);
  }
  const rangoli = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ map: rangoliTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, emissive: 0xffffff, emissiveMap: rangoliTexture(), emissiveIntensity: 0.28 }),
    spots.length,
  );
  spots.forEach(([x, y, z, size], k) => {
    m4.makeScale(size, 1, size).setPosition(x, y, z);
    rangoli.setMatrixAt(k, m4);
  });
  rangoli.frustumCulled = false;
  rangoli.receiveShadow = true;
  rangoli.name = 'rangoli';
  rangoli.renderOrder = -1;
  group.add(rangoli);

  cb.build(group, { plain: mats.plain, lit: mats.emissiveVC, signBoard: world.signMats.board }, new Set());
  for (const g of [bowl, flame, ball, small, pole]) g.dispose();
  const glows = makeGlowPoints(glowPos, glowCol, 0.75, mats.tex.glow);
  glows.name = 'diwali-glow';
  group.add(glows);
  world.glowMaterials.push(glows.material);
  const sky = new Fireworks(world, group, dice);
  world.animated.push(sky);
  world.festivalStats = { arches: archS.length, rangoli: spots.length, glows: glowPos.length / 3 };
  return group;
}
