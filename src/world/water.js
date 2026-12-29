import * as THREE from 'three';
import { WORLD_FX } from './materials.js';
import { streetWidth } from '../track/geoData.js';
import { CROSS } from '../track/roadMesh.js';
import { planned } from './cityPlan.js';

/**
 * Still water: a canal, a pond, a fountain's pool (the open sea: mumbai.js). All of it worked out in
 * the shader, nothing to load: ripples (sines crossing each other, their slope only) tilting a mirror
 * of the painted sky and of the dark band of trees and walls round it, more of a mirror the flatter
 * it's looked at (Fresnel), its own murky colour looked down into, the sun's glitter; in a shallow
 * pool the floor, with the net of light ripples throw on it (caustics). What stands beside it shows in
 * it through PostFX's mirror, as in the sea (alpha 0 = open water, WORLD_FX.uSea).
 */
const VERT = /* glsl */ `
  varying vec3 vWPos;
  #include <fog_pars_vertex>
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWPos = wp.xyz;
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;
const FRAG = /* glsl */ `
  uniform float uClock, uDaylight, uPool, uBank;
  uniform sampler2D uSkyTex;
  uniform vec3 uSunDirW, uSunLit, uHemiLit, uBody;
  uniform vec2 uFlow;
  varying vec3 vWPos;
  #include <common>
  #include <fog_pars_fragment>
  #define RIP(dx, dz, k, w, a) slope += vec2(dx, dz) * a * cos(dot(q, vec2(dx, dz)) * k + uClock * w);
  vec3 dome(vec3 r) {
    float alt = asin(clamp(r.y, -1.0, 1.0));
    return textureLod(uSkyTex, vec2(atan(r.x, r.z) / 6.2831853 + 0.5, pow(clamp((alt + 0.12) / 1.6908, 0.0, 1.0), 0.625)), 0.0).rgb;
  }
  // (light through ripples onto a floor: bright threads where two warped families of them focus)
  float net(vec2 p, float t) {
    vec2 w = p + 0.35 * vec2(sin(p.y * 2.1 + t), cos(p.x * 1.8 - t * 0.8));
    float a = 1.0 - abs(sin(w.x * 2.3 + w.y * 0.7 + t * 0.6)), b = 1.0 - abs(sin(w.y * 2.5 - w.x * 0.9 - t * 0.7));
    return pow(max(a, b), 7.0) + 0.6 * pow(a * b, 2.0);
  }
  void main() {
    vec3 toCam = cameraPosition - vWPos;
    float dist = length(toCam);
    vec3 V = toCam / dist;
    vec2 p = vWPos.xz - uFlow * uClock, q = p + 0.4 * sin(p.yx * 0.33 + uClock * 0.17), slope = vec2(0.0);
    RIP(0.80, 0.60, 1.3, 0.9, 0.020)
    RIP(-0.55, 0.83, 2.3, 1.3, 0.020)
    RIP(0.20, -0.98, 3.9, 1.8, 0.016)
    float close = 1.0 - smoothstep(14.0, 70.0, dist);
    if (close > 0.0) {
      vec2 far = slope;
      RIP(-0.93, -0.36, 6.7, 2.4, 0.016)
      RIP(0.62, -0.78, 11.0, 3.3, 0.012)
      slope = mix(far, slope, close);
    }
    slope *= mix(1.0, 0.3, smoothstep(30.0, 220.0, dist)) * (1.0 + uPool * 1.4);
    vec3 N = normalize(vec3(slope.x, 1.0, slope.y));
    float cosV = max(dot(N, V), 0.0);
    float F = 0.02 + 0.98 * pow(1.0 - cosV, 5.0);
    vec3 R = reflect(-V, N);
    // what stands round it, a dark line of leaves (uBank: how high), then the sky
    float u = atan(R.x, R.z);
    float line = uBank * (0.8 + 0.22 * sin(u * 13.0) + 0.14 * sin(u * 31.0 + 1.3));
    vec3 sky = dome(vec3(R.x, max(R.y, 0.01), R.z)) * mix(vec3(1.0), vec3(0.82, 0.89, 0.9), uDaylight);
    sky = mix(uHemiLit * vec3(0.075, 0.1, 0.06), sky, smoothstep(line - 0.09, line + 0.05, R.y));
    vec3 lit = uHemiLit * 0.75 + uSunLit * max(uSunDirW.y, 0.0) * 0.55;
    vec3 body = uBody * lit;
    if (uPool > 0.5) {
      // (the floor 0.4 m down, seen where the ray bends to; its sun's net, by day)
      vec3 T = refract(-V, N, 0.75);
      body *= 0.72 + net(vWPos.xz + T.xz / max(-T.y, 0.2) * 0.4, uClock) * 0.75 * uDaylight * step(0.02, uSunLit.r + uSunLit.g);
    }
    float sd = max(dot(R, uSunDirW), 0.0);
    vec3 glint = uSunLit * (pow(sd, 700.0) * 6.0 + pow(sd, 90.0) * 0.8) * step(line - 0.02, R.y);
    gl_FragColor = vec4(mix(body, sky, clamp(F, 0.0, 0.92)) + glint, 0.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

/** One kind of still water (kept with the world's materials). body: its own colour; bank: how high (sine of the angle) what stands round it reaches; pool: a shallow one's floor; flow: m/s, x and z. */
export function stillWater(world, name, { body = '#4d5a40', bank = 0.3, pool = 0, flow = [0, 0] } = {}) {
  WORLD_FX.uSea.value = 1; // (PostFX traces its mirror)
  return (world.mats['water_' + name] ||= Object.assign(new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uClock: WORLD_FX.uClock, uDaylight: WORLD_FX.uDaylight, uSkyTex: WORLD_FX.uSkyTex, uSunDirW: WORLD_FX.uSunDirW, uSunLit: WORLD_FX.uSunLit, uHemiLit: WORLD_FX.uHemiLit,
      uBody: { value: new THREE.Color(body) }, uBank: { value: bank }, uPool: { value: pool }, uFlow: { value: new THREE.Vector2(...flow) },
    },
    vertexShader: VERT, fragmentShader: FRAG, fog: true,
  }), { name: 'water_' + name }));
}

// ------------------------------------------------------------------ where it is

const inRing = (P, x, z) => {
  let c = false;
  for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) if (P[i + 1] > z !== P[j + 1] > z && x < ((P[j] - P[i]) * (z - P[i + 1])) / (P[j + 1] - P[i + 1]) + P[i]) c = !c;
  return c;
};
/** Note a ring (flat x, z) of water: nothing grows or stands in it (wetAt). */
export function noteWater(world, P, r = 1) {
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = 0; k < P.length; k += 2) [x0, z0, x1, z1] = [Math.min(x0, P[k]), Math.min(z0, P[k + 1]), Math.max(x1, P[k]), Math.max(z1, P[k + 1])];
  (world.waters ||= []).push({ P, r, box: [x0 - r, z0 - r, x1 + r, z1 + r] });
}
/** Is (x, z) in water, or within its edge's stone? */
export function wetAt(world, x, z) {
  for (const { P, r, box } of world.waters || []) {
    if (x < box[0] || z < box[1] || x > box[2] || z > box[3]) continue;
    if (inRing(P, x, z)) return true;
    for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
      const dx = P[i] - P[j], dz = P[i + 1] - P[j + 1], t = Math.min(1, Math.max(0, ((x - P[j]) * dx + (z - P[j + 1]) * dz) / (dx * dx + dz * dz || 1)));
      if ((P[j] + dx * t - x) ** 2 + (P[j + 1] + dz * t - z) ** 2 < r * r) return true;
    }
  }
  return false;
}

/**
 * The map's own water beside the lap (geo.green), noted once for whoever builds there: [{ g, P }], its outline P
 * kept off the race road and its footpath, where the map's canal and the lap's eased bends don't quite agree.
 * (Bandung's river and Bangkok's canal run in channels of their own: bandung.js, bangkok.js.)
 */
export function mapWaters(world) {
  if (world.mapWaters) return world.mapWaters;
  const { track } = world, { layout, geo } = track, out = [];
  if (geo && !layout.bandung && !layout.bangkok) for (const g of geo.green) {
    if (g.kind !== 'water' || g.pts.length < 6) continue;
    const P = offLap(track, g.pts);
    if (!P) continue;
    noteWater(world, P, 1.1);
    out.push({ g, P });
  }
  return (world.mapWaters = out);
}

/** Something stands at (x, z), r across from its middle: whichever of the map's waters runs under it ends short of it. */
export function endWater(world, x, z, r) {
  for (const m of [...(world.mapWaters || [])]) {
    const { P } = m, w = world.waters.find((q) => q.P === P);
    if (!w || x < w.box[0] - r || z < w.box[1] - r || x > w.box[2] + r || z > w.box[3] + r) continue;
    // (cut across its length: along its longest side, on whichever side of the thing more of it lies)
    let u = [1, 0], best = 0, mid = 0;
    for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
      const L = Math.hypot(P[i] - P[j], P[i + 1] - P[j + 1]);
      if (L > best) [best, u] = [L, [(P[i] - P[j]) / L, (P[i + 1] - P[j + 1]) / L]];
    }
    const at = (k) => (P[k] - x) * u[0] + (P[k + 1] - z) * u[1];
    let near = false;
    for (let k = 0; k < P.length; k += 2) {
      mid += at(k);
      const n = (k + 2) % P.length, a = at(k), b = at(n), off = Math.abs((P[k] - x) * u[1] - (P[k + 1] - z) * u[0]);
      if (off < r && Math.min(a, b) < r && Math.max(a, b) > -r) near = true;
    }
    if (!near) continue;
    const s = Math.sign(mid) || 1, out = [];
    for (let k = 0; k < P.length; k += 2) {
      const n = (k + 2) % P.length, a = at(k) * s - r, b = at(n) * s - r;
      if (a >= 0) out.push(P[k], P[k + 1]);
      if (a >= 0 !== b >= 0) {
        const t = a / (a - b);
        out.push(P[k] + (P[n] - P[k]) * t, P[k + 1] + (P[n + 1] - P[k + 1]) * t);
      }
    }
    world.waters.splice(world.waters.indexOf(w), 1);
    if (out.length < 6) world.mapWaters.splice(world.mapWaters.indexOf(m), 1);
    else noteWater(world, (m.P = out), 1.1);
  }
}

/** A ring of water, its edge set back to the far side of the footpath wherever it comes on to the race road (null: all of it does). */
function offLap(track, P) {
  // (a street of the plan's has 3.2 m of lawn or paving behind its footpath at the least: gurugramStreet.js verges)
  // (on the driver's right the other carriageway and its own footpath may lie between)
  const back = planned(track.layout) ? 4.2 : 1.8, pts = [];
  const lim = (i, side) => Math.abs(track.warpD(i, side * (side > 0 && track.divided?.[i] ? CROSS.farWalkEnd : CROSS.walkEnd))) + back;
  for (let k = 0; k < P.length; k += 2) {
    const j = (k + 2) % P.length, L = Math.hypot(P[j] - P[k], P[j + 1] - P[k + 1]), n = Math.max(1, Math.ceil(L / 2.5));
    for (let q = 0; q < n; q++) {
      const x = P[k] + ((P[j] - P[k]) * q) / n, z = P[k + 1] + ((P[j + 1] - P[k + 1]) * q) / n, i = track._globalNearest(x, z);
      const d = (x - track.x[i]) * -track.tz[i] + (z - track.z[i]) * track.tx[i];
      pts.push({ x, z, i, corner: q === 0, d, on: !track.elevated[i] && Math.hypot(x - track.x[i], z - track.z[i]) < lim(i, d < 0 ? -1 : 1) });
    }
  }
  if (!pts.some((p) => p.on)) return P;
  const from = pts.findIndex((p, k) => !p.on && pts[(k + 1) % pts.length].on);
  if (from < 0) return null;
  const ring = [];
  let side = 1;
  for (let k = 0; k < pts.length; k++) {
    const p = pts[(from + k) % pts.length];
    if (!p.on) {
      side = Math.sign(p.d) || 1;
      if (p.corner || pts[(from + k + 1) % pts.length].on || pts[(from + k + pts.length - 1) % pts.length].on) ring.push([p.x, p.z]);
      continue;
    }
    const d = side * lim(p.i, side), x = track.x[p.i] - track.tz[p.i] * d, z = track.z[p.i] + track.tx[p.i] * d, last = ring.at(-1);
    if (Math.hypot(x - last[0], z - last[1]) > 1.2) ring.push([x, z]);
  }
  const R = ring.flat();
  // (the race road right across it, on a bridge or a dam: as the map has it, under the road)
  for (let i = 0; i < track.N; i += 2) if (!track.elevated[i] && inRing(R, track.x[i], track.z[i])) return P;
  return R.length < 6 ? null : R;
}

/**
 * The stone edge round water: a low coping, `w` wide, from `y0` under the ground up to `top`, its
 * inner face down to the water. pick(x, z): the builder for a piece there; skip(x, z): none there (a road over it).
 */
export function coping(P, pick, { top, y0, w, col, side, skip = null, step = 7 }) {
  const n = P.length / 2;
  let A = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    A += P[i * 2] * P[j * 2 + 1] - P[j * 2] * P[i * 2 + 1];
  }
  const o = A > 0 ? 1 : -1, N = []; // (outwards at every corner, mitred)
  for (let i = 0; i < n; i++) {
    const h = (i + n - 1) % n, j = (i + 1) % n;
    const a = [P[i * 2] - P[h * 2], P[i * 2 + 1] - P[h * 2 + 1]], b = [P[j * 2] - P[i * 2], P[j * 2 + 1] - P[i * 2 + 1]], la = Math.hypot(...a) || 1, lb = Math.hypot(...b) || 1;
    const nx = (a[1] / la + b[1] / lb) * o, nz = -(a[0] / la + b[0] / lb) * o, l = Math.hypot(nx, nz) || 1;
    const k = 1 / Math.max(0.5, l / 2);
    N.push([(nx / l) * k, (nz / l) * k]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, L = Math.hypot(P[j * 2] - P[i * 2], P[j * 2 + 1] - P[i * 2 + 1]), m = Math.max(1, Math.ceil(L / step));
    if (L < 0.02) continue;
    for (let q = 0; q < m; q++) {
      const at = (t) => {
        const x = P[i * 2] + (P[j * 2] - P[i * 2]) * t, z = P[i * 2 + 1] + (P[j * 2 + 1] - P[i * 2 + 1]) * t, nx = N[i][0] + (N[j][0] - N[i][0]) * t, nz = N[i][1] + (N[j][1] - N[i][1]) * t;
        return [x, z, x + nx * w, z + nz * w, nx, nz];
      };
      // (always the way round that faces out)
      let a = at(q / m), b = at((q + 1) / m);
      if (o > 0) [a, b] = [b, a];
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (skip?.(mx, mz)) continue;
      const B = pick(mx, mz), uv = [0, 0, L / m / 2, 0, L / m / 2, 0.3, 0, 0.3], nl = Math.hypot(a[4], a[5]) || 1, out = [a[4] / nl, 0, a[5] / nl];
      B.quad([a[0], top, a[1]], [b[0], top, b[1]], [b[2], top, b[3]], [a[2], top, a[3]], uv, col, [0, 1, 0]);
      B.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], top, a[1]], [b[0], top, b[1]], uv, side, [-out[0], 0, -out[2]]);
      B.quad([a[2], y0, a[3]], [b[2], y0, b[3]], [b[2], top, b[3]], [a[2], top, a[3]], uv, side, out);
    }
  }
}

// ------------------------------------------------------------------ fountains

const STONE = new THREE.Color('#c4886a'), STONE_D = new THREE.Color('#9c5f48');

/** A pool's outline: straight sides `len` long over all, `wid` across, round ends; turned `ang`. Flat x, z. */
function stadium(cx, cz, len, wid, ang, n = 7) {
  const r = wid / 2, h = Math.max(0, len / 2 - r), c = Math.cos(ang), s = Math.sin(ang), out = [];
  for (const e of [1, -1]) for (let k = 0; k <= n; k++) {
    const a = (k / n - 0.5) * Math.PI, x = e * (h + Math.cos(a) * r), z = e * Math.sin(a) * r;
    out.push(cx + x * c - z * s, cz + x * s + z * c);
  }
  return out;
}

/**
 * The fountains the map has beside a lap (layout.delhi.fountains, real metres: [x, z, length, width, degrees]):
 * Vijay Chowk's long pools in red stone, each with a row of jets down its middle and small ones arching
 * in from its edge. Each gives way to the roads as they run here, a little shorter or to one side; one left
 * with no room isn't built.
 */
export function buildFountains(ctx, group, list) {
  const { world, track, cb, G } = ctx, scale = track.layout.geo.scale, roads = track.geo?.roads || [];
  const clear = (x, z) => {
    const i = track._globalNearest(x, z);
    if (Math.hypot(track.x[i] - x, track.z[i] - z) < Math.abs(track.warpD(i, CROSS.walkEnd)) + 1.2) return false;
    for (const r of roads) {
      if (r.cls > 3 || r.tunnel) continue;
      const P = r.pts, h = streetWidth(track.layout, r) / 2 + 2.8;
      for (let k = 0; k + 3 < P.length; k += 2) {
        const dx = P[k + 2] - P[k], dz = P[k + 3] - P[k + 1], t = Math.min(1, Math.max(0, ((x - P[k]) * dx + (z - P[k + 1]) * dz) / (dx * dx + dz * dz || 1)));
        if ((P[k] + dx * t - x) ** 2 + (P[k + 1] + dz * t - z) ** 2 < h * h) return false;
      }
    }
    return world.occ.get(x, z) < 3;
  };
  const jets = [], waters = [];
  for (const [rx, rz, len, wid, deg] of list) {
    const g = G.toGame(rx, rz), a = (deg * Math.PI) / 180, W = wid * scale;
    let hit = null;
    for (const k of [1, 0.85, 0.7, 0.55]) {
      for (const [e, f] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5], [5, 0], [-5, 0], [0, 5], [0, -5]]) {
        const x = g[0] + e * Math.cos(a) - f * Math.sin(a), z = g[1] + e * Math.sin(a) + f * Math.cos(a), O = stadium(x, z, len * scale * k + 1.2, W + 1.2, a);
        let ok = true;
        for (let q = 0; q < O.length && ok; q += 2) ok = clear(O[q], O[q + 1]);
        if (ok) {
          hit = [x, z, len * scale * k];
          break;
        }
      }
      if (hit) break;
    }
    if (!hit) continue;
    const [x, z, L] = hit, P = stadium(x, z, L, W, a), c = Math.cos(a), s = Math.sin(a);
    noteWater(world, P, 1.4);
    for (let u = -L / 2; u <= L / 2; u += 1.5) for (let v = -W / 2; v <= W / 2; v += 1.5) if (inRing(P, x + u * c - v * s, z + u * s + v * c)) world.occ.markCircle(x + u * c - v * s, z + u * s + v * c, 2, 3);
    coping(P, (px, pz) => cb.get(px, pz, 'plain'), { top: 0.52, y0: -0.12, w: 0.55, col: STONE, side: STONE_D });
    waters.push(P);
    // the jets: a tall one every 3 m down the middle, small ones in from both long sides
    for (let u = -L / 2 + W / 2; u <= L / 2 - W / 2 + 0.01; u += 3) jets.push([x + u * c, z + u * s, 3.1 + 0.9 * Math.cos((u / L) * 5), 0.95, 0]);
    for (let u = -L / 2 + W / 2; u <= L / 2 - W / 2; u += 1.5) for (const v of [-1, 1]) jets.push([x + u * c - v * (W / 2 - 0.35) * s, z + u * s + v * (W / 2 - 0.35) * c, 1.25, W / 2 - 1.1, Math.atan2(v * s, -v * c)]);
  }
  if (!waters.length) return;
  const pos = [], idx = [];
  for (const P of waters) {
    const ring = [];
    for (let k = 0; k < P.length; k += 2) ring.push(new THREE.Vector2(P[k], P[k + 1]));
    const b = pos.length / 3;
    for (const p of ring) pos.push(p.x, 0.36, p.y);
    for (const t of THREE.ShapeUtils.triangulateShape(ring, [])) {
      const [i, j, k] = t, A = (ring[j].x - ring[i].x) * (ring[k].y - ring[i].y) - (ring[k].x - ring[i].x) * (ring[j].y - ring[i].y);
      idx.push(b + i, b + (A < 0 ? j : k), b + (A < 0 ? k : j));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, stillWater(world, 'pool', { body: '#5f8a86', bank: 0.16, pool: 1 }));
  m.name = 'fountains';
  group.add(m, spray(world, jets));
}

/** Every jet as a few ribbons along the way its drops fly (one draw): streaks running up and over, thinning as they fall. */
function spray(world, jets) {
  const pos = [], at = [], idx = [], N = 7;
  jets.forEach(([x, z, h, r, dir], q) => {
    // (a tall one opens like an umbrella; a small one arches one way)
    const tall = r < 1, n = tall ? 5 : 1;
    for (let k = 0; k < n; k++) {
      const a = tall ? (k / n) * Math.PI * 2 + q : dir, dx = tall ? Math.cos(a) : Math.sin(a), dz = tall ? Math.sin(a) : Math.cos(a), b = pos.length / 3;
      for (let i = 0; i <= N; i++) {
        const t = i / N, up = tall ? 1 - (1 - t * 1.72) ** 2 : 4 * t * (1 - t), y = 0.36 + Math.max(0, tall ? (t < 0.58 ? up : 1 - ((t - 0.58) / 0.42) ** 2) : up) * h, o = tall ? r * t * t * 1.05 : r * t, w = (tall ? 0.09 : 0.05) + (tall ? 0.24 : 0.12) * t;
        for (const e of [-1, 1]) {
          pos.push(x + dx * o - dz * e * w, y, z + dz * o + dx * e * w);
          at.push(e, t, (q * 0.37 + k * 0.61) % 1);
        }
        if (i) idx.push(b + i * 2 - 2, b + i * 2 - 1, b + i * 2 + 1, b + i * 2 - 2, b + i * 2 + 1, b + i * 2);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aJet', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(idx);
  const mat = (world.mats.spray ||= Object.assign(new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uClock: WORLD_FX.uClock, uHemiLit: WORLD_FX.uHemiLit, uSunLit: WORLD_FX.uSunLit },
    vertexShader: /* glsl */ `
      attribute vec3 aJet;
      uniform float uClock;
      varying vec3 vJ;
      #include <fog_pars_vertex>
      void main() {
        vJ = aJet;
        vec3 p = position;
        // (a breath of wind bends the falling half)
        p.xz += vec2(0.8, 0.6) * aJet.y * aJet.y * (0.16 + 0.12 * sin(uClock * 0.9 + aJet.z * 6.0));
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uClock;
      uniform vec3 uHemiLit, uSunLit;
      varying vec3 vJ;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        float t = vJ.y, run = sin(t * 34.0 - uClock * 11.0 + vJ.z * 40.0 + vJ.x * 2.0) * 0.5 + 0.5, drop = sin(t * 71.0 - uClock * 17.0 + vJ.x * 5.0 + vJ.z * 17.0) * 0.5 + 0.5;
        float a = (1.0 - vJ.x * vJ.x) * mix(0.85, 0.42, t) * mix(0.55, 1.0, run) * mix(1.0, drop, t * 0.7) * smoothstep(1.0, 0.9, t);
        gl_FragColor = vec4(uHemiLit * 0.62 + uSunLit * 0.34 + 0.02, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }), { name: 'spray' }));
  const m = new THREE.Mesh(g, mat);
  m.name = 'fountains:spray';
  m.renderOrder = 2;
  return m;
}
