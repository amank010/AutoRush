import * as THREE from 'three';
import { CROSS } from '../track/roadMesh.js';
import { RAMP_SOFT, WORLD_FX, paintWorld } from './materials.js';
import { makeCanvas, canvasTexture, mulberry32 } from './textures.js';
import { Stand } from './bangkokShapes.js';
import { bar } from './bangkokKit.js';
import { LAMP_EVERY, outOf } from './bangkokNeon.js';
import { streetAt } from './bangkok.js';

/**
 * Bangkok's black cables, the way photographs of these streets have them (Wikimedia Commons,
 * looked at only): along Yaowarat a twisted bundle as thick as an arm runs from house to house
 * at the first floor, a few loose wires over it; on Charoen Krung they hang from concrete poles
 * at the kerb, three bundles and a dozen wires, coils of spare cable on them, a transformer here
 * and there; over every side street's mouth and over the big junctions they cross in the air.
 *
 * A bundle is a real tube, lit; a wire is a ribbon turned to the eye that is never drawn thinner
 * than a pixel: it fades with distance instead (thin lines drawn as they are would crawl).
 */
const C = (h) => new THREE.Color(h);
const WHITE = new THREE.Color(1, 1, 1);
const STEEL = C('#8f979a'), GALV = C('#a9b0b3'), DARK = C('#2a2d2f'), CONC = C('#c9c4b6'), GREY = C('#7f8a8c'), GLAZE = C('#6a3a26'), PALE = C('#e4e2da');

let CABLE_TEX = null;
/** A bundle's skin: black strands laid together, a brown one among them, tied every half metre. u round it, v along it (1 m). */
function cableTexture() {
  if (CABLE_TEX) return CABLE_TEX;
  const W = 64, H = 128, c = makeCanvas(W, H), g = c.getContext('2d'), r = mulberry32(12);
  g.fillStyle = '#17181a';
  g.fillRect(0, 0, W, H);
  const n = 9;
  for (let k = -n; k < n * 2; k++) {
    const x = (k / n) * W, f = (k + n * 3) % n;
    const col = f === 2 ? ['#4a3524', '#2a1d13'] : f === 6 ? ['#54595c', '#2b2e30'] : [`rgb(${34 + r() * 16},${35 + r() * 16},${38 + r() * 16})`, '#0b0b0c'];
    // (each strand leans round the bundle)
    for (const [o, w, q] of [[0, W / n, col[1]], [1.2, W / n - 3.4, col[0]]]) {
      g.strokeStyle = q;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(x + o, -2);
      g.lineTo(x + o + W * 0.34, H + 2);
      g.stroke();
    }
  }
  for (const y of [18, 82]) {
    g.fillStyle = '#0c0c0d';
    g.fillRect(0, y, W, 7);
    g.fillStyle = 'rgba(150,154,158,0.5)';
    g.fillRect(0, y + 1, W, 1.4);
  }
  CABLE_TEX = canvasTexture(c, { repeat: true, aniso: 4 });
  return CABLE_TEX;
}

// ------------------------------------------------------------------ bundles and wires

/**
 * A tube along the points P ([x, y, z], the world's), r thick (or r(how far along it, 0 to 1)),
 * n sides, mapped by the metre. lobes: a bundle of so many cables, twisted. closed: a ring.
 */
export function rope(cb, key, P, r, { n = 6, lobes = 0, twist = 2.4, col = WHITE, closed = false, k = 1 } = {}) {
  const m = P.length;
  let prev = null, along = 0;
  const v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(1, 0, 0), e = new THREE.Vector3(), f = new THREE.Vector3();
  const plane = new THREE.Vector3();
  if (closed) {
    const q = P[Math.floor(m / 3)], w = P[Math.floor((m * 2) / 3)], o = P[0];
    plane.set(q[0] - o[0], q[1] - o[1], q[2] - o[2]).cross(v.set(w[0] - o[0], w[1] - o[1], w[2] - o[2])).normalize();
  }
  for (let i = 0; i < (closed ? m + 1 : m); i++) {
    const p = P[i % m], a = P[closed ? (i + m - 1) % m : Math.max(0, i - 1)], b = P[closed ? (i + 1) % m : Math.min(m - 1, i + 1)];
    v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    // (a ring keeps to its own plane; a line to the upright)
    if (closed) e.copy(plane);
    else e.crossVectors(v, Math.abs(v.y) > 0.94 ? side : up).normalize();
    f.crossVectors(e, v).normalize();
    if (i) {
      const o = P[(i - 1) % m];
      along += Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
    }
    const R = typeof r === 'function' ? r(i / (m - 1)) : r, ring = [];
    for (let j = 0; j <= n; j++) {
      const t = (j / n) * Math.PI * 2, q = lobes ? R * (1 + 0.16 * Math.cos(lobes * t + along * twist)) : R, x = Math.cos(t), y = Math.sin(t);
      ring.push([p[0] + (e.x * x + f.x * y) * q, p[1] + (e.y * x + f.y * y) * q, p[2] + (e.z * x + f.z * y) * q, e.x * x + f.x * y, e.y * x + f.y * y, e.z * x + f.z * y]);
    }
    if (prev) {
      const B = cb.get(p[0], p[2], key);
      for (let j = 0; j < n; j++) {
        const A = prev.ring[j], D = prev.ring[j + 1], G = ring[j], H = ring[j + 1];
        B.note();
        const at = B.count;
        for (const q of [A, G, H, D]) {
          B.pos.push(q[0], q[1], q[2]);
          B.nor.push(q[3], q[4], q[5]);
          B.col.push(col.r * k, col.g * k, col.b * k);
        }
        B.uv.push(j / n, prev.along, j / n, along, (j + 1) / n, along, (j + 1) / n, prev.along);
        B.idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
      }
    }
    prev = { ring, along };
  }
}

/** Points along a cable hung from a to b, sag m at its middle. */
export function hung(a, b, sag, n) {
  const P = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    P.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
  }
  return P;
}
const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

/** The thin wires of a street, all of them one mesh to a stretch of it. */
class Wires {
  constructor(ctx) {
    this.lite = ctx.lite;
    this.chunks = new Map();
  }
  chunk(x, z) {
    const k = `${Math.floor(x / 260)},${Math.floor(z / 260)}`;
    let c = this.chunks.get(k);
    if (!c) this.chunks.set(k, (c = { pos: [], dir: [], side: [], idx: [] }));
    return c;
  }
  /** Through the points P, r thick (its radius). */
  through(P, r) {
    const c = this.chunk(P[0][0], P[0][2]), n = P.length;
    for (let i = 0; i < n; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = len(a, b) || 1, v = c.pos.length / 3;
      for (const s of [-r, r]) {
        c.pos.push(P[i][0], P[i][1], P[i][2]);
        c.dir.push((b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l);
        c.side.push(s);
      }
      if (i) c.idx.push(v - 2, v - 1, v + 1, v - 2, v + 1, v);
    }
  }
  hang(a, b, sag, r) {
    const n = Math.max(2, Math.min(this.lite ? 6 : 14, Math.round(len(a, b) / (this.lite ? 4 : 1.8))));
    this.through(hung(a, b, sag, n), r);
  }
  build(ctx) {
    const mat = wireMaterial();
    for (const c of this.chunks.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3));
      g.setAttribute('aDir', new THREE.Float32BufferAttribute(c.dir, 3));
      g.setAttribute('aSide', new THREE.Float32BufferAttribute(c.side, 1));
      g.setIndex(c.idx);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.name = 'yaowarat:wires';
      m.renderOrder = 1; // (before the steam and the glows, over the street)
      m.matrixAutoUpdate = false;
      const size = new THREE.Vector2();
      m.onBeforeRender = (renderer) => {
        const t = renderer.getRenderTarget();
        mat.uniforms.uPixels.value = t ? t.height : renderer.getDrawingBufferSize(size).y;
      };
      ctx.group.add(m);
    }
  }
}

function wireMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uPixels: { value: 720 }, uDaylight: WORLD_FX.uDaylight, uCityGlow: WORLD_FX.uCityGlow },
    vertexShader: /* glsl */ `
      attribute vec3 aDir;
      attribute float aSide;
      uniform float uPixels;
      varying float vAcross; // px from its middle
      varying float vR;      // its radius, px
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 d = (modelViewMatrix * vec4(aDir, 0.0)).xyz;
        vec3 n = cross(d, mv.xyz);
        n /= max(length(n), 1e-4);
        float px = max(-mv.z, 0.05) * 2.0 / (projectionMatrix[1][1] * uPixels); // m to a pixel there
        float r = abs(aSide) / px, w = max(r, 0.5) + 1.0;
        mv.xyz += n * sign(aSide) * w * px;
        gl_Position = projectionMatrix * mv;
        vAcross = sign(aSide) * w;
        vR = r;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uDaylight;
      uniform vec3 uCityGlow;
      varying float vAcross;
      varying float vR;
      void main() {
        // (half a pixel at the least, and then as faint as it is thinner than that)
        float a = clamp(max(vR, 0.5) + 0.5 - abs(vAcross), 0.0, 1.0) * min(1.0, vR * 2.0);
        vec3 c = mix(vec3(0.012, 0.012, 0.014), vec3(0.045, 0.047, 0.052), uDaylight) + uCityGlow * 0.04;
        gl_FragColor = vec4(c, a * 0.94);
      }`,
  });
}

/** A coil of spare cable hung on a bundle at p (its top there), facing along n [x, z]: a few turns, none quite on another. */
function coil(ctx, p, n, R, rnd, col = WHITE) {
  const { cb, lite } = ctx, t = [n[1], -n[0]], turns = lite ? 1 : 3;
  for (let k = 0; k < turns; k++) {
    const q = R * (0.9 + rnd() * 0.16), o = (k - 1) * 0.045, lean = (rnd() - 0.5) * 0.24, a0 = rnd() * 0.4, N = lite ? 8 : 14, P = [];
    for (let i = 0; i < N; i++) {
      const a = a0 + (i / N) * Math.PI * 2, u = Math.cos(a) * q, v = Math.sin(a) * q * 1.06, w = o + v * lean + Math.sin(a * 2 + k) * 0.012;
      P.push([p[0] + t[0] * u + n[0] * w, p[1] - R + v, p[2] + t[1] * u + n[1] * w]);
    }
    rope(cb, 'cable', P, lite ? 0.05 : 0.026, { n: lite ? 4 : 5, closed: true, col });
  }
}

// ------------------------------------------------------------------ along the lap

const wrap = (s, L) => ((s % L) + L) % L;
/** By street: how thick the bundle is (m, its radius) and how many loose wires go with it. */
const LINES = { neon: [0.05, 4], finish: [0.05, 4], old: [0.056, 5], hardware: [0, 2], mangkon: [0.036, 3], tail: [0.04, 3], traimit: [0.04, 3], odeon: [0.03, 2] };
/** Their height (m): over the shops' boards, under the first floor's sills. */
const Y = 5.02;

export function buildCables(ctx) {
  const { mats } = ctx;
  mats.cable = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, map: cableTexture() }), { paint: 0.05, grime: 0.1 });
  const W = new Wires(ctx);
  ctx.solidsQuiet = ctx.world.solids ? (f) => ctx.world.solids.quiet(f) : (f) => f();
  ctx.solidsQuiet(() => {
    const ends = houseToHouse(ctx, W);
    overJunctions(ctx, W, ends);
  });
  poles(ctx, W);
  W.build(ctx);
}

/**
 * From house to house along both sides, tied to each front at its two ends, just clear of its
 * balconies; over a side street in one long droop. Returns where each front has it: [{ s0, s1, a, b }]
 * by side (a, b: the points at its ends).
 */
function houseToHouse(ctx, W) {
  const { track, cb, lite } = ctx, L = track.length, fr = {}, out = { '-1': [], 1: [] };
  const point = (b, u, y, more = 0) => {
    const s = wrap(b.lot.s0 + u, L);
    track.frameAt(s, fr);
    const d = b.sg * (b.lot.f - outOf(b) - 0.1 - more);
    return [fr.x + fr.rx * d, track.y[track.indexAt(s)] + y, fr.z + fr.rz * d];
  };
  for (const sg of [-1, 1]) {
    const list = ctx.built.filter((b) => b.sg === sg).sort((a, b) => a.lot.s0 - b.lot.s0);
    const rnd = mulberry32(sg < 0 ? 3301 : 3302);
    let last = null;
    list.forEach((b, i) => {
      const kind = streetAt(track, track.indexAt(wrap(b.lot.s0 + b.lot.len / 2, L))), [R, n] = b.kind === 'tidy' ? [0, 0] : LINES[kind] || [0, 0];
      const j = 0.06 * (rnd() - 0.5), l = b.lot.len;
      if (!n) {
        last = null;
        return;
      }
      // (a corner house's end is cut back: tied where its front begins)
      const u0 = b.lot.end0 && l > 6 ? 2.7 : 0.12, u1 = l - (b.lot.end1 && l > 6 ? 2.7 : 0.12);
      const ties = [point(b, u0, Y + j)];
      if (u1 - u0 > 9) ties.push(point(b, (u0 + u1) / 2, Y + j + 0.05));
      ties.push(point(b, u1, Y - j));
      const here = { s0: b.lot.s0, s1: b.lot.s0 + l, a: ties[0], b: ties[ties.length - 1], R, n, house: b };
      out[sg].push(here);
      const gap = last ? b.lot.s0 - last.s1 : 1e9;
      // ---- to it from the last one
      if (gap < 30) {
        const wide = gap > 3, A = last.b, B = here.a;
        const thick = Math.max(R, last.R);
        if (thick) {
          const m = Math.max(1, Math.round(len(A, B) / (lite ? 3 : 1.4)));
          rope(cb, 'cable', hung(A, B, wide ? 0.3 + gap * 0.014 : 0.01, m), thick, { n: lite ? 4 : 8, lobes: lite ? 0 : 3 });
        }
        const more = wide ? Math.min(9, n + 4) : n;
        for (let k = 0; k < (lite ? Math.ceil(more / 3) : more); k++) {
          const h = 0.1 + k * (wide ? 0.26 : 0.2), q = [0, 1].map(() => (rnd() - 0.5) * 0.08);
          W.hang([A[0], A[1] + h, A[2]], [B[0], B[1] + h + q[0], B[2]], wide ? 0.25 + rnd() * 0.5 : 0.02, 0.007 + rnd() * 0.006);
        }
      }
      last = here;
      // ---- along its own front
      for (let k = 0; k + 1 < ties.length; k++) {
        const A = ties[k], B = ties[k + 1], l2 = len(A, B);
        if (R) rope(cb, 'cable', hung(A, B, 0.06 + l2 * 0.012 + rnd() * 0.05, Math.max(2, Math.round(l2 / (lite ? 3.4 : 1.5)))), R * (0.9 + rnd() * 0.2), { n: lite ? 4 : 8, lobes: lite ? 0 : 3 });
        for (let q = 0; q < (lite ? Math.ceil(n / 3) : n); q++) {
          const h = 0.1 + q * 0.2 + (rnd() - 0.5) * 0.06;
          W.hang([A[0], A[1] + h, A[2]], [B[0], B[1] + h, B[2]], 0.03 + rnd() * (0.1 + l2 * 0.012), 0.007 + rnd() * 0.006);
        }
        // (one that has come loose)
        if (!lite && rnd() < 0.3) {
          const t = 0.1 + rnd() * 0.5, m = 1.4 + rnd() * 1.4, p = (v) => [A[0] + (B[0] - A[0]) * v, A[1] + (B[1] - A[1]) * v - 0.05, A[2] + (B[2] - A[2]) * v];
          W.hang(p(t), p(Math.min(1, t + m / l2)), 0.14 + rnd() * 0.12, 0.008);
        }
      }
      // ---- what holds it: a flat iron from the wall at each tie, a coil on some
      if (lite || !R) return;
      const f = b.front;
      [u0, u1].forEach((u, k) => {
        const p = k ? here.b : here.a, d = outOf(b) + 0.1;
        bar(cb, p[0], p[1] + 0.07, p[2], p[0] - f.nx * d, p[1] + 0.07, p[2] - f.nz * d, 0.035, 0.03, STEEL, 'plain', false);
        if (rnd() < 0.2) {
          const v = k ? -0.42 : 0.42;
          track.frameAt(wrap(b.lot.s0 + u, L), fr);
          coil(ctx, [p[0] + fr.tx * v + f.nx * 0.08, p[1] + 0.4, p[2] + fr.tz * v + f.nz * 0.08], [f.nx, f.nz], 0.2 + rnd() * 0.05, rnd, rnd() < 0.3 ? C('#c98a4a') : WHITE);
        }
        void i;
      });
    });
  }
  return out;
}

/** Over the road at the big junctions, corner house to corner house: [where (m along the lap), how high]. */
const OVER = [[532, 7.5], [877, 7.8], [1947, 7.4], [2285, 7.3], [3278, 7.6]];
function overJunctions(ctx, W, ends) {
  const { track, cb, lite } = ctx, L = track.length, rnd = mulberry32(515);
  const next = (sg, s, before) => {
    let best = null, d = 34;
    for (const e of ends[sg]) {
      const q = before ? wrap(s - e.s1 + L / 2, L) - L / 2 : wrap(e.s0 - s + L / 2, L) - L / 2;
      if (q > 2 && q < d) [best, d] = [e, q];
    }
    return best;
  };
  for (const [s, y] of OVER) for (const [sg, h] of [[-1, 0], [1, 0.55]]) {
    const A = next(sg, s, true), B = next(-sg, s, false);
    if (!A || !B) continue;
    const a = [A.b[0], y + h, A.b[2]], b = [B.a[0], y + h - 0.3, B.a[2]];
    if (A.house.H < y + h + 1.2 || B.house.H < y + h + 0.9) continue;
    // (an iron upright at each end on two arms from the wall)
    if (!lite) for (const [e, p] of [[A, a], [B, b]]) {
      const f = e.house.front, d = outOf(e.house) + 0.4;
      bar(cb, p[0], p[1] - 0.08, p[2], p[0], p[1] + 0.8, p[2], 0.045, 0.045, STEEL, 'plain', false);
      for (const v of [0, 0.7]) bar(cb, p[0], p[1] + v, p[2], p[0] - f.nx * d, p[1] + v, p[2] - f.nz * d, 0.04, 0.04, STEEL, 'plain', false);
    }
    if (sg < 0) rope(cb, 'cable', hung(a, b, 0.9, lite ? 7 : 18), 0.034, { n: lite ? 4 : 7, lobes: lite ? 0 : 3 });
    for (let k = 0; k < (lite ? 1 : 4); k++) {
      const q = 0.16 + k * 0.17;
      W.hang([a[0], a[1] + q, a[2]], [b[0], b[1] + q, b[2]], 0.6 + rnd() * 0.5, 0.008 + rnd() * 0.005);
    }
  }
}

// ------------------------------------------------------------------ Charoen Krung's poles

/** Which sides of which stretches have them. */
const RUNS = [
  { sg: -1, a: ['trees', -2], b: ['sab', -14] },
  { sg: 1, a: ['trees', -2], b: ['sab', -14] },
  { sg: -1, a: ['sab', 16], b: ['mangkon', -12] },
];
const POLE_H = 9.7;

function poles(ctx, W) {
  const { world, track, cb, lite } = ctx, L = track.length, m = track.layout.marks, E = LAMP_EVERY(track), fr = {}, list = (ctx.poles = []);
  const at = ([mark, off]) => track.cpS[m[mark]] + off;
  let nth = 0;
  for (const run of RUNS) {
    const { sg } = run, a = at(run.a), b = at(run.b), lamp = sg < 0 ? 4 : 19;
    let last = null;
    // (halfway between two street lamps, or as near it as there is room)
    for (let k = Math.ceil((a - lamp - E / 2) / E); lamp + E / 2 + k * E < b + 4; k++) {
      let got = null;
      for (const o of [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6, 7.5, -7.5]) {
        const s = lamp + E / 2 + k * E + o;
        if (s < a || s > b) continue;
        const i = track.indexAt(wrap(s, L)), kerb = Math.abs(track.warpD(i, sg * (CROSS.HW + CROSS.CURB)));
        if ([-1.6, 0, 1.6].some((q) => (track.mouth?.[track.indexAt(wrap(s + q, L))] || 0) & (sg < 0 ? 1 : 2))) continue;
        track.frameAt(wrap(s, L), fr);
        const d = sg * (kerb + 0.42), x = fr.x + fr.rx * d, z = fr.z + fr.rz * d;
        if (world.occ.get(x, z) >= 2 || world.clear?.blocked(x, z, 0.1, POLE_H, 0.5)) continue;
        if ((ctx.trees || []).some(([p, q]) => (p - x) ** 2 + (q - z) ** 2 < 5)) continue;
        got = { s, i, x, z, S: new Stand(x, z, -sg * fr.rx, -sg * fr.rz, track.y[i] + 0.2, (key) => cb.get(x, z, key)), tx: fr.tx, tz: fr.tz, sg, nth: nth++ };
        break;
      }
      if (!got) {
        last = null;
        continue;
      }
      list.push(got);
      ctx.solidsQuiet(() => {
        pole(ctx, got, W);
        if (last && got.s - last.s < 52) between(ctx, W, last, got);
        toHouses(ctx, W, got);
      });
      world.solids?.offer(got.x, got.z, 0.15, 0.15, got.S.ry, 0, POLE_H, false, 'concrete');
      world.solids?.pole(got.x, got.z, 0.3);
      world.occ.markCircle(got.x, got.z, 0.6, 2);
      last = got;
    }
  }
}

/** What each pole carries, in its own frame: [height, out towards the road]. */
const BUNDLES = [[5.35, 0.2, 0.075, 0.75], [5.75, -0.2, 0.055, 0.6], [6.15, 0.19, 0.045, 0.5]];
const LOW = [7.35, 7.62, 7.89, 8.16];
const HIGH = [-0.62, 0.06, 0.62];

/** A concrete pole: tapering, its corners cut, a steel arm and its insulators at the top, a rack of them below, bills round its foot. */
function pole(ctx, P, W) {
  const { lite } = ctx, { S } = P, rnd = mulberry32(880 + P.nth * 13), I = ctx.stall?.items;
  const r0 = 0.2, r1 = 0.125;
  if (lite) S.turned('plain', 0, 0, [[r0, 0], [r1, POLE_H]], 4, CONC, { sq: 0.5, tile: [1, 3] });
  else {
    // (square, its corners cut: eight sides, the four flat ones wider)
    const w = (y) => (r0 + ((r1 - r0) * y) / POLE_H) * 0.72, c = 0.3;
    const pt = (k, y) => {
      const q = w(y), a = [[1, -1 + c], [1, 1 - c], [1 - c, 1], [-1 + c, 1], [-1, 1 - c], [-1, -1 + c], [-1 + c, -1], [1 - c, -1]][k % 8];
      return [a[0] * q, y, a[1] * q];
    };
    for (let k = 0; k < 8; k++) for (const [y0, y1] of [[0, 3.2], [3.2, 6.5], [6.5, POLE_H]]) {
      const a = pt(k, y0), b = pt(k + 1, y0), e = pt(k + 1, y1), d = pt(k, y1), n = [(a[0] + b[0]) / 2, 0.01, (a[2] + b[2]) / 2];
      S.quad('plain', a, b, e, d, n, CONC, y0 ? 1 : 0.86, [k * 0.1, y0 / 3, k * 0.1 + 0.08, y0 / 3, k * 0.1 + 0.08, y1 / 3, k * 0.1, y1 / 3], 1);
    }
    // the slot up its middle, both ways it faces along the road
    for (const e of [-1, 1]) for (let y = 3.4; y < 8.6; y += 0.62) S.box('plain', e > 0 ? w(y) + 0.001 : -w(y) - 0.006, e > 0 ? w(y) + 0.006 : -w(y) - 0.001, y, y + 0.4, -0.032, 0.032, DARK, e > 0 ? 'r' : 'l', 0.8);
  }
  S.box('plain', -r1 * 0.72, r1 * 0.72, POLE_H - 0.01, POLE_H, -r1 * 0.72, r1 * 0.72, CONC, 't');
  // ---- the top arm, across the street, three insulators standing on it
  S.box('metal', -0.05, 0.05, POLE_H - 0.42, POLE_H - 0.33, -0.76, 0.76, GALV, 'fklrtb');
  if (!lite) for (const e of [-1, 1]) S.tube('metal', [[0, POLE_H - 0.95, e * 0.1], [0, POLE_H - 0.42, e * 0.52]], 0.018, GALV, 4);
  for (const z of HIGH) S.turned('plain', 0, z, lite ? [[0.06, POLE_H - 0.33], [0.05, POLE_H - 0.08], [0, POLE_H - 0.08]] : [[0.025, POLE_H - 0.33], [0.025, POLE_H - 0.28], [0.075, POLE_H - 0.27], [0.045, POLE_H - 0.2], [0.068, POLE_H - 0.19], [0.04, POLE_H - 0.12], [0.045, POLE_H - 0.07], [0, POLE_H - 0.06]], lite ? 5 : 9, GLAZE);
  // ---- the rack for the four below
  S.box('metal', -0.03, 0.03, LOW[0] - 0.14, LOW[3] + 0.14, 0.1, 0.13, GALV, 'flrt');
  for (const y of LOW) S.turned('plain', 0, 0.17, lite ? [[0.045, y - 0.05], [0.045, y + 0.05], [0, y + 0.05]] : [[0.045, y - 0.05], [0.048, y - 0.02], [0.026, y], [0.048, y + 0.02], [0.045, y + 0.05], [0, y + 0.05]], lite ? 5 : 8, PALE);
  // ---- the bundles' hooks, coils of spare cable
  for (const [y, z] of BUNDLES) S.box('metal', -0.03, 0.03, y - 0.03, y + 0.03, Math.min(0, z), Math.max(0, z), STEEL, 'fklrtb');
  const nc = lite ? (rnd() < 0.5 ? 1 : 0) : 1 + Math.floor(rnd() * 2.6);
  for (let k = 0; k < nc; k++) {
    // (on the bundles' own hooks, flat against the pole)
    const [hy, hz] = BUNDLES[k % 3], p = S.p((rnd() - 0.5) * 0.05, hy + 0.045, Math.sign(hz) * 0.17);
    coil(ctx, p, [S.nx, S.nz], 0.24 + rnd() * 0.08, rnd, rnd() < 0.35 ? C('#d09150') : WHITE);
  }
  // ---- a grey box on the pole with its pipe down
  if (!lite) {
    if (rnd() < 0.6) {
      const y = 3.1 + rnd() * 0.7;
      S.box('plain', -0.19, 0.19, y, y + 0.52, -0.34, -0.14, GREY, 'fklrtb');
      S.tube('metal', [[0.05, 0, -0.18], [0.05, y, -0.18]], 0.022, GALV, 6);
    }
  }
  // ---- bills pasted round it
  if (I) for (const [k, h] of [[0, 1.35], [1, 1.62], [2, 1.18]]) if (rnd() < 0.62) {
    const it = I['ad_' + (1 + Math.floor(rnd() * 3))], q = (r0 + ((r1 - r0) * h) / POLE_H) * 0.72 + 0.006, a = k === 1 ? 0 : k ? 0 : Math.PI, T = S.sub(0, 0, 0, a + (k === 1 ? Math.PI / 2 : 0));
    T.cell(it, -0.1, 0.1, h, h + 0.28, q, { key: 'stall' });
  }
  // ---- a transformer on some: its tank and fins on two arms, bushings on top, wires up to the line
  if (P.nth % 4 === 1) {
    const x = 0.62, y = 6.5, w = 0.36, d = 0.27, h = 0.86;
    for (const z of [-0.16, 0.16]) S.box('metal', 0, x + w, y - 0.09, y - 0.02, z - 0.03, z + 0.03, GALV, 'fklrtb');
    if (!lite) for (const z of [-0.16, 0.16]) S.tube('metal', [[0.08, y - 0.62, z], [x + 0.2, y - 0.09, z]], 0.02, GALV, 4);
    S.box('plain', x - w, x + w, y, y + h, -d, d, GREY, 'fklrtb');
    if (I) for (const [z, back] of [[d + 0.07, false], [-d - 0.07, true]]) {
      S.cell(I.fins, x - w + 0.03, x + w - 0.03, y + 0.1, y + h - 0.12, z, { key: 'stall', back });
      S.box('plain', x - w + 0.03, x + w - 0.03, y + 0.1, y + h - 0.12, back ? z : d, back ? -d : z, GREY, 'lrtb');
    }
    S.box('plain', x - w - 0.03, x + w + 0.03, y + h, y + h + 0.05, -d - 0.03, d + 0.03, GREY, 'fklrt');
    for (const u of [-0.2, 0, 0.2]) {
      S.turned('plain', x + u, 0.05, [[0.05, y + h + 0.05], [0.03, y + h + 0.12], [0.055, y + h + 0.13], [0.03, y + h + 0.2], [0.05, y + h + 0.21], [0.02, y + h + 0.3], [0, y + h + 0.3]], lite ? 5 : 8, GLAZE);
      P.up ||= [];
      P.up.push(S.p(x + u, y + h + 0.3, 0.05));
    }
  }
  if (P.up) {
    const T = HIGH.map((z) => S.p(0, POLE_H - 0.08, z));
    P.up.forEach((p, k) => W.hang(p, T[k], -0.16, 0.009));
  }
}

/** The lines from one pole to the next. */
function between(ctx, W, A, B) {
  const { cb, lite } = ctx, rnd = mulberry32(4000 + A.nth * 7), l = B.s - A.s, q = (l / 30) ** 2;
  const dice = mulberry32(7100 + A.nth * 11);
  BUNDLES.forEach(([y, z, r, sag], k) => {
    const a = A.S.p(0, y, z), b = B.S.p(0, y, z), droop = sag * q * (0.85 + rnd() * 0.3);
    if (lite && z < 0) W.hang(a, b, sag * q, r);
    else rope(cb, 'cable', hung(a, b, droop, Math.round(l / (lite ? 3.6 : 1.7))), r, { n: lite ? 4 : 8, lobes: lite ? 0 : 3 });
    // (a joint box near a pole on the lowest)
    if (!lite && !k) for (const e of [0, 1]) if (dice() < 0.55) {
      const o = (0.75 + dice() * 0.5) / l;
      joint(cb, a, b, droop, e ? 1 - o : o);
    }
  });
  for (const y of LOW) W.hang(A.S.p(0, y, 0.2), B.S.p(0, y, 0.2), 0.42 * q, 0.009);
  for (const z of HIGH) W.hang(A.S.p(0, POLE_H - 0.08, z), B.S.p(0, POLE_H - 0.08, z), 0.36 * q, 0.01);
  for (let k = 0; k < (lite ? 2 : 7); k++) {
    const y = 5.3 + rnd() * 1.4, z = rnd() < 0.6 ? 0.12 + rnd() * 0.16 : -0.1 - rnd() * 0.16;
    W.hang(A.S.p(0, y, z), B.S.p(0, y + (rnd() - 0.5) * 0.4, z), (0.3 + rnd() * 0.8) * q, 0.007 + rnd() * 0.006);
  }
}

/** A black joint box on a strand from a to b, t of the way along (the strand hangs `sag` at its middle). */
function joint(cb, a, b, sag, t) {
  const l = len(a, b), P = [-0.24, -0.2, 0.2, 0.24].map((o) => {
    const q = t + o / l;
    return [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q - 4 * sag * q * (1 - q), a[2] + (b[2] - a[2]) * q];
  });
  rope(cb, 'cable', P, (u) => (u < 0.1 || u > 0.9 ? 0.05 : 0.105), { n: 8, col: DARK });
}

/** Two or three wires from a pole to the houses behind it. */
function toHouses(ctx, W, P) {
  const { track, lite } = ctx, L = track.length, rnd = mulberry32(6100 + P.nth * 17), fr = {};
  for (let k = 0; k < (lite ? 1 : 3); k++) {
    const s = wrap(P.s + (k - 1) * 5 + rnd() * 2, L), b = ctx.built.find((h) => h.sg === P.sg && wrap(s - h.lot.s0, L) > 0.4 && wrap(s - h.lot.s0, L) < h.lot.len - 0.4);
    if (!b) continue;
    track.frameAt(s, fr);
    const d = P.sg * (b.lot.f - 0.02), y = Math.min(b.H - 0.5, 5.9 + rnd() * 1.6);
    W.hang(P.S.p(0, 6.2 + rnd() * 0.7, -0.12), [fr.x + fr.rx * d, y, fr.z + fr.rz * d], 0.25 + rnd() * 0.3, 0.009);
  }
}
