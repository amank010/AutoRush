import * as THREE from 'three';
import { RAMP_SOFT, WORLD_FX, paintWorld, paintKey } from './materials.js';
import { gridHeight } from '../track/demData.js';
import { mulberry32 } from './textures.js';

// The ground round a mountain track: the real elevation model (track.dem, see
// track/demData.js) as three nested grids, each a hole where the finer one
// lies inside it so they meet edge to edge, never overlapping:
//
//   fine    every 8 m round the roads (and a margin), carved where a road runs:
//           level under it, a cutting into the hill on the uphill side, an
//           embankment falling away on the other
//   coarse  every 32 m out to the near grid's edge (~2.6 km)
//   far     every 150 m out to ~16 km: the peaks on the skyline
//
// The camera sees 2 km (its far plane); ground further off than R0 is drawn
// pulled in along its own line of sight to between R0 and R1 (the vertex
// shader): every peak keeps its true size and place on screen, and ridges
// still hide what is behind them. Haze over distance is worked out from the
// true distance: the scene's fog close to, then a thinner one far off.
//
// Snow, rock and forest are painted by the shader from the slope, the height
// and a mask baked here (forest, the riverbed, the roads' slush).

// (the elevation model is 15 m a sample; along the roads the near grid has the detail: 2 m, 3 on a phone)
const FINE = 12;
const COARSE = 36;
export const TERRAIN_R0 = 1350;
const R1 = 1960;
const CUT = 1.35; // the cutting's slope above a road's edge (rise per metre)
const FILL = 0.85; // the embankment's below it
const REACH = 70; // m from a road its carving reaches

/**
 * Where the roads are, for the carving: polylines with heights and widths
 * (x, y, z game metres), hashed into cells for nearest-point queries.
 */
export class RoadIndex {
  constructor(roads, cell = 24) {
    this.cell = cell;
    this.roads = roads; // [{ pts: [[x, y, z]...], hw }]
    this.map = new Map();
    roads.forEach((r, ri) => {
      for (let k = 0; k < r.pts.length - 1; k++) {
        const a = r.pts[k];
        const b = r.pts[k + 1];
        const x0 = Math.floor((Math.min(a[0], b[0]) - REACH) / cell);
        const x1 = Math.floor((Math.max(a[0], b[0]) + REACH) / cell);
        const z0 = Math.floor((Math.min(a[2], b[2]) - REACH) / cell);
        const z1 = Math.floor((Math.max(a[2], b[2]) + REACH) / cell);
        for (let cz = z0; cz <= z1; cz++) {
          for (let cx = x0; cx <= x1; cx++) {
            const key = cx + ',' + cz;
            let list = this.map.get(key);
            if (!list) this.map.set(key, (list = []));
            list.push(ri, k);
          }
        }
      }
    });
    this._best = new Float64Array(roads.length * 3);
  }

  /**
   * For each road within REACH of (x, z): calls fn(d, y, hw, road) with the
   * distance to its centre line, its height there and its half width.
   */
  each(x, z, fn) {
    const list = this.map.get(Math.floor(x / this.cell) + ',' + Math.floor(z / this.cell));
    if (!list) return;
    const best = this._best;
    best.fill(Infinity);
    for (let q = 0; q < list.length; q += 2) {
      const ri = list[q];
      const k = list[q + 1];
      const pts = this.roads[ri].pts;
      const a = pts[k];
      const b = pts[k + 1];
      const vx = b[0] - a[0];
      const vz = b[2] - a[2];
      const l2 = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[2]) * vz) / l2));
      const dx = a[0] + vx * t - x;
      const dz = a[2] + vz * t - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < best[ri * 3]) {
        best[ri * 3] = d2;
        best[ri * 3 + 1] = a[1] + (b[1] - a[1]) * t;
        best[ri * 3 + 2] = this.roads[ri].hw;
      }
    }
    for (let ri = 0; ri < this.roads.length; ri++) {
      const d2 = best[ri * 3];
      if (d2 >= REACH * REACH) continue;
      const road = this.roads[ri];
      fn(road.square ? this._squareD(road, x, z, Math.sqrt(d2)) : Math.sqrt(d2), best[ri * 3 + 1], best[ri * 3 + 2], road);
    }
  }

  /**
   * A paved area's distance (road.square): past its first or last point's
   * plane it counts as that far beyond its edge, so its levelling stops square
   * at its end, as the paving does, instead of in a round end as wide as it is.
   */
  _squareD(road, x, z, d) {
    const P = road.pts;
    const n = P.length;
    if (n < 2) return d;
    for (const [i0, i1] of [[0, 1], [n - 1, n - 2]]) {
      let dx = P[i0][0] - P[i1][0];
      let dz = P[i0][2] - P[i1][2];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      const along = (x - P[i0][0]) * dx + (z - P[i0][2]) * dz;
      if (along > 0) {
        const lat = Math.abs(-(x - P[i0][0]) * dz + (z - P[i0][2]) * dx);
        return Math.max(d, road.hw + along + Math.max(0, lat - road.hw));
      }
    }
    return d;
  }

  /** The nearest road's distance (Infinity if none within REACH). */
  dist(x, z) {
    let best = Infinity;
    this.each(x, z, (d, y, hw) => (best = Math.min(best, d - hw)));
    return best;
  }
}

// (smooth value noise: the ground's own lumps and hollows, finer than the elevation model's 15 m)
const hash2 = (i, j) => {
  let h = (i * 374761393 + j * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
function valueNoise(x, z) {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const fx = x - i;
  const fz = z - j;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash2(i, j);
  const b = hash2(i + 1, j);
  const c = hash2(i, j + 1);
  const d = hash2(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Lumps (m) at (x, z): two octaves, about +-1.2 m. */
export const relief = (x, z) => (valueNoise(x / 34, z / 34) - 0.5) * 1.8 + (valueNoise(x / 11 + 17, z / 11 + 5) - 0.5) * 0.7;

/**
 * The carved ground's height at (x, z): the elevation model, levelled
 * under every road and cut and filled beside it (smoothly blended where two
 * stretches of road come close, as round a hairpin).
 */
export function carvedHeight(index, natural, x, z) {
  const h0 = natural(x, z);
  let under = null;
  let underD = Infinity;
  let wsum = 0;
  let hsum = 0;
  index.each(x, z, (d, yR, hw, road) => {
    const W = hw + (road.verge ?? 1);
    if (d < W) {
      if (d < underD) {
        underD = d;
        under = yR - (road.below ?? 0.35);
      }
      return;
    }
    const e = d - W;
    const rise = h0 - yR;
    // (road.cut: a steeper cutting than usual, the rock face at the Atal Tunnel's gate)
    const t = rise > 0 ? yR + Math.min(rise, e * (road.cut ?? CUT)) : yR + Math.max(rise, -e * (road.fill ?? FILL));
    const w = 1 / Math.pow(e + 2, 4);
    wsum += w;
    hsum += w * t;
  });
  if (under !== null) return under;
  if (!wsum) return h0;
  // (fading back to the natural ground at the carving's reach)
  const T = hsum / wsum;
  return T;
}

// ---- the shader ----------------------------------------------------------------

const TERRAIN_VERT_PARS = /* glsl */ `
  uniform float uR0, uR1;
  varying float vTrueDist;
  varying vec3 vTruePos;
`;
// (after begin_vertex: pull the ground beyond uR0 in along its view ray)
const TERRAIN_VERT = /* glsl */ `
  {
    vTruePos = transformed; // (the ground's meshes stand at the origin: object space is the world's)
    vec3 rel = transformed - cameraPosition;
    float d = length(rel);
    vTrueDist = d;
    if (d > uR0) {
      float k = 1.0 - exp(-(d - uR0) / 5200.0);
      float dd = uR0 + (uR1 - uR0) * k;
      transformed = cameraPosition + rel * (dd / d);
    }
  }
`;

const TERRAIN_FRAG_PARS = /* glsl */ `
  uniform sampler2D uMask;
  uniform vec4 uMaskBox;
  // how far the drawn roads' edges are (m, +2 then x10 a step): the ground isn't drawn under the asphalt
  uniform sampler2D uEdge;
  uniform vec4 uEdgeBox;
  uniform float uNearW;
  uniform float uDatum, uFarHaze, uR0;
  // a tunnel through the mountain (up to two): its line (start xz, unit dir), length, half width, its floor and roof heights
  uniform vec4 uCutA, uCutB;
  uniform vec4 uCutC, uCutD;
  uniform vec3 uRockA, uRockB, uSnowCol, uSlush, uGravel, uForest;
  varying float vTrueDist;
  varying vec3 vTruePos;
`;
// (straight after color_fragment, before the painted brush: the ground's own colour)
const TERRAIN_COLOR = /* glsl */ `
  // under a road's asphalt: no ground (its 8 m grid can't follow the road's
  // edge: a cell across it would rise through the road, or the bank beside
  // it, towards the cutting)
  // Along the roads the ground is a finer grid of its own (NEAR_GRID), out to
  // uNearW from each road's edge, where it meets the coarse one exactly: each
  // draws only its own side of that line
  {
    vec2 eUv = (vTruePos.xz - uEdgeBox.xy) * uEdgeBox.zw;
    if (eUv.x > 0.0 && eUv.y > 0.0 && eUv.x < 1.0 && eUv.y < 1.0) {
      float ed = texture2D(uEdge, eUv).r * 25.5 - 2.0;
      // (the fine grid only within NEAR_FAR of the camera: its chunks can be culled like anything else;
      // past that the coarse grid covers the roads' sides too, too far off for its 36 m to show)
      #ifdef NEAR_GRID
        if (ed < -0.08 || ed > uNearW || vTrueDist > 1250.0) discard;
      #else
        if (ed < uNearW && vTrueDist < 1250.0) discard;
      #endif
    }
  }
  // inside a tunnel's bore: no ground (the grid can't follow it; the bore's own walls are the tunnel)
  {
    vec2 rel = vTruePos.xz - uCutA.xy;
    float along = dot(rel, uCutA.zw);
    float across = abs(rel.x * uCutA.w - rel.y * uCutA.z);
    if (uCutB.x > 0.0 && along > -0.2 && along < uCutB.x && across < uCutB.y && vTruePos.y > uCutB.z && vTruePos.y < uCutB.w) discard;
    rel = vTruePos.xz - uCutC.xy;
    along = dot(rel, uCutC.zw);
    across = abs(rel.x * uCutC.w - rel.y * uCutC.z);
    if (uCutD.x > 0.0 && along > -0.2 && along < uCutD.x && across < uCutD.y && vTruePos.y > uCutD.z && vTruePos.y < uCutD.w) discard;
  }
  vec3 nTW = normalize(vWNorm);
  float tSteep = 1.0 - nTW.y; // 0 flat .. 1 vertical
  // the ground's own relief, triplanar (cliffs get it as well as slopes): a height, bumped below
  vec3 tbw = pow(abs(nTW), vec3(4.0));
  tbw /= (tbw.x + tbw.y + tbw.z);
  vec3 tp = vTruePos;
  // (the brush's strokes run in a few set directions: at this size, blurred a little, they read as rock and drifts, not hatching)
  float tRelief = (texture2D(uBrush, tp.zy * 0.045, 1.0).r * tbw.x + texture2D(uBrush, tp.xz * 0.045, 1.0).r * tbw.y + texture2D(uBrush, tp.xy * 0.045, 1.0).r * tbw.z)
    + 0.45 * (texture2D(uBrush, tp.zy * 0.17 + 0.3, 1.5).r * tbw.x + texture2D(uBrush, tp.xz * 0.17 + 0.3, 1.5).r * tbw.y + texture2D(uBrush, tp.xy * 0.17 + 0.3, 1.5).r * tbw.z);
  float tRock = 0.0;
  {
    vec2 mUv = (vTruePos.xz - uMaskBox.xy) * uMaskBox.zw;
    vec4 mk = (mUv.x > 0.0 && mUv.y > 0.0 && mUv.x < 1.0 && mUv.y < 1.0) ? texture2D(uMask, mUv) : vec4(0.0);
    float n1 = texture2D(uBrush, vTruePos.xz * 0.011).r;
    float n2 = texture2D(uBrush, vTruePos.xz * 0.043 + 0.31).r;
    float n3 = texture2D(uBrush, vTruePos.xz * 0.19 + 0.57).r;
    float elev = vTruePos.y + uDatum;
    // rock: grey-brown gneiss in bands along the slope (its layers), darker in the gullies
    float band = texture2D(uBrush, vec2(vTruePos.x * 0.004 + vTruePos.z * 0.003, vTruePos.y * 0.022 + n1 * 0.6), 2.5).r;
    vec3 rock = mix(uRockA, uRockB, smoothstep(0.32, 0.68, band * 0.7 + n2 * 0.3));
    rock *= 0.78 + 0.34 * tRelief / 1.45;
    // where snow lies: anything not too steep (and in the gullies of what is); the higher, the steeper it still holds.
    // Down a slope it lies in streaks (snow in the gullies, rock on the ribs
    // between): a grain stretched down the fall line
    // (how far the nearest road's edge is: the fine field, where there is one)
    float edgeD = 1e3;
    {
      vec2 eUv0 = (vTruePos.xz - uEdgeBox.xy) * uEdgeBox.zw;
      if (eUv0.x > 0.0 && eUv0.y > 0.0 && eUv0.x < 1.0 && eUv0.y < 1.0) edgeD = texture2D(uEdge, eUv0).r * 25.5 - 2.0;
    }
    vec2 across = normalize(vec2(-nTW.z, nTW.x) + 1e-4);
    // (a blurred mip of the grain, and broad: soft gullies, never fine hatching)
    float ribs = texture2D(uBrush, vec2(dot(vTruePos.xz, across) * 0.018, vTruePos.y * 0.0025 + n1 * 0.2), 3.5).r;
    // (in winter snow holds on steep slopes too, between the ribs of rock: the higher, the steeper)
    // (a winter face: snow to about 60 degrees, rock in bands and ribs and on what's steeper)
    float hold = 0.46 + 0.06 * smoothstep(3100.0, 4200.0, elev) + (n2 - 0.5) * 0.24 + (tRelief / 1.45 - 0.5) * 0.16 + (ribs - 0.5) * 0.3 * smoothstep(0.12, 0.3, tSteep);
    // (a cutting's face by the road: broken rock and earth, the snow holding on
    // its ledges and in streaks, the rest bare, as the drives show the cuts
    // above NH-3 in February; not one white wall)
    hold += (1.0 - smoothstep(6.0, 18.0, edgeD)) * (0.2 * smoothstep(0.3, 0.65, ribs * 0.6 + n3 * 0.4) - 0.12);
    float snow = 1.0 - smoothstep(hold - 0.05, hold + 0.04, tSteep);
    // fresh snow falling: it settles on steeper ground too
    snow = max(snow, (1.0 - smoothstep(0.38, 0.56, tSteep)) * uSnow);
    tRock = 1.0 - snow;
    // (winter: even the rock where snow can't lie is dusted, white in its cracks and on its ledges)
    rock = mix(rock, uSnowCol * 0.86, 0.08 + 0.3 * smoothstep(0.55, 0.85, n3 * 0.6 + tRelief / 1.45 * 0.4));
    // (the snow itself not one flat white: drifts and wind crust, a little brighter or greyer by the hectare and by the metre)
    vec3 snowC = uSnowCol * (0.9 + 0.08 * n3 + 0.06 * n1) * mix(vec3(0.97, 0.98, 1.02), vec3(1.0), n2);
    // under the forest: the snow shaded and littered, blue-grey
    snowC = mix(snowC, snowC * vec3(0.74, 0.79, 0.86) * (0.85 + 0.2 * n3), mk.r * 0.75 * (1.0 - 0.5 * uSnow));
    vec3 col = mix(rock, snowC, snow);
    // the riverbed: grey stones through the snow
    col = mix(col, mix(uGravel * (0.85 + 0.3 * n3), uSnowCol, 0.42 + 0.35 * uSnow), mk.a);
    // slush and grit thrown up along the roads
    col = mix(col, uSlush * (0.9 + 0.2 * n3), mk.b * (1.0 - 0.7 * uSnow));
    // right along a road's edge (the fine field): the snow the ploughs threw
    // up, grey-brown with grit and spray low down, cleaner higher; on a steep
    // face close by, the cut the blower left, scored up and down
    {
      if (edgeD < 1e2) {
        float ed = edgeD;
        float sprayN = texture2D(uBrush, vTruePos.xz * 0.37 + vTruePos.y * 0.2).r;
        float spray = (1.0 - smoothstep(0.4, 3.4 + sprayN * 2.0, ed)) * (1.0 - 0.6 * uSnow);
        col = mix(col, mix(uSlush, vec3(0.55, 0.51, 0.46), 0.35 + 0.3 * sprayN) * (0.92 + 0.16 * n3), spray * 0.75);
        float cut = (1.0 - smoothstep(4.0, 14.0, ed)) * smoothstep(0.16, 0.36, tSteep);
        vec2 hz = abs(nTW.x) > abs(nTW.z) ? vTruePos.zy : vTruePos.xy;
        float score = texture2D(uBrush, vec2(hz.x * 1.6, hz.y * 0.09)).r;
        col *= 1.0 - cut * snow * 0.16 * smoothstep(0.35, 0.7, score);
        // (a cutting's face: earth and broken rock through the snow, in patches)
        float bare = cut * smoothstep(0.45, 0.7, texture2D(uBrush, vec2(hz.x * 0.11, hz.y * 0.05) + 0.17).r * 0.7 + n2 * 0.3) * (1.0 - 0.8 * uSnow);
        col = mix(col, mix(vec3(0.36, 0.31, 0.27), rock, 0.5) * (0.85 + 0.3 * score), bare * 0.55 * (1.0 - snow * 0.6));
      }
    }
    // the forest seen from afar: dark conifers standing out of the snow
    // (close to, the trees themselves: vegetation.js)
    float far = smoothstep(260.0, 900.0, vTrueDist);
    float trees = mk.r * smoothstep(0.3, 0.7, n3 * 0.6 + n2 * 0.4 + mk.r * 0.3);
    col = mix(col, uForest * (0.8 + 0.4 * n2), trees * far * 0.9);
    diffuseColor.rgb = col;
  }
`;
// (bumped by the relief: crisp on rock, soft wind-scoured ripples on snow; fading with distance)
const TERRAIN_NORMAL = /* glsl */ `
  {
    float amp = mix(0.06, 0.32, tRock) * (1.0 - smoothstep(250.0, 1300.0, vTrueDist));
    vec2 dH = vec2(dFdx(tRelief), dFdy(tRelief)) * amp * 4.0;
    vec3 sx = normalize(dFdx(-vViewPosition));
    vec3 sy = normalize(dFdy(-vViewPosition));
    vec3 r1 = cross(sy, normal);
    vec3 r2 = cross(normal, sx);
    float det = dot(sx, r1);
    vec3 grad = sign(det) * (dH.x * r1 + dH.y * r2);
    normal = normalize(abs(det) * normal - grad);
  }
`;
// (the haze: the scene's fog close to, a thinner one past R0 so the peaks stay in sight)
const TERRAIN_FOG = /* glsl */ `
  #ifdef USE_FOG
  {
    float dn = min(vTrueDist, uR0);
    float near = 1.0 - exp(-fogDensity * fogDensity * dn * dn);
    float farF = 1.0 - exp(-max(vTrueDist - uR0, 0.0) * uFarHaze);
    float f = near + (1.0 - near) * farF;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(f, 0.0, 1.0));
  }
  #endif
`;

export const TERRAIN_COLORS = {
  rockA: '#5f5953',
  rockB: '#38332f',
  snow: '#eef3f8',
  slush: '#9c968e',
  gravel: '#8d8a84',
  forest: '#28372c',
};

// ---- snow's own surface, for whatever is built of it (the banks, the caps on things) and the ground

// glints: tiny facets of the snow catching the sun, twinkling as the camera
// moves (two grains multiplied, one of them shifted by the view: they only
// line up here and there, and not in the same places from a step further on)
export const SNOW_GLINT = /* glsl */ `
  {
    float gd = length(vWPos - cameraPosition);
    if (gd < 42.0) {
      vec3 gp = vWPos * 2.7;
      vec3 vd = normalize(vWPos - cameraPosition);
      float g1 = texture2D(uBrush, gp.xz + gp.y * 0.31).r;
      float g2 = texture2D(uBrush, gp.zx * 1.37 + vd.xz * 2.3 + vd.y * 1.1 + 0.43).r;
      float glint = smoothstep(0.86, 0.95, g1 * g2 * 1.75);
      float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
      gl_FragColor.rgb += vec3(glint * smoothstep(0.6, 0.88, lum) * (1.0 - smoothstep(12.0, 42.0, gd)) * 0.6);
    }
  }
`;
// soft lumps and the wind's ripples in the snow, close to (a bump from a world-space grain)
const SNOW_BUMP = /* glsl */ `
  {
    float dS = length(vWPos - cameraPosition);
    float hS = texture2D(uBrush, vWPos.xz * 0.21 + vWPos.y * 0.04).r + 0.6 * texture2D(uBrush, vWPos.zx * 0.83 + vWPos.y * 0.1 + 0.29).r + 0.25 * texture2D(uBrush, vWPos.xz * 2.4 + 0.61).r;
    vec2 dH = vec2(dFdx(hS), dFdy(hS)) * 1.1 * (1.0 - smoothstep(25.0, 140.0, dS));
    vec3 sx = normalize(dFdx(-vViewPosition));
    vec3 sy = normalize(dFdy(-vViewPosition));
    vec3 r1 = cross(sy, normal);
    vec3 r2 = cross(normal, sx);
    float det = dot(sx, r1);
    vec3 grad = sign(det) * (dH.x * r1 + dH.y * r2);
    normal = normalize(abs(det) * normal - grad);
  }
`;

/** A material of snow (vertex colours: dirt where it's dirty), lumpy and glinting close to. */
export function snowMaterial() {
  const mat = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true }), { paint: 0.18, grime: 0 });
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    prev.call(mat, shader, r);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${SNOW_BUMP}`)
      .replace('#include <fog_fragment>', `${SNOW_GLINT}\n#include <fog_fragment>`);
  };
  mat.customProgramCacheKey = () => 'snowSurface' + paintKey();
  mat.userData.snow = true; // (the snow pack's surface on it: World._snowSurfaces)
  return mat;
}

// (no roads: nothing discarded)
const NO_EDGE = (() => {
  const t = new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
  t.needsUpdate = true;
  return t;
})();

/**
 * The drawn roads' edges as a field (R8, every `res` m over their box): at
 * each texel how far the nearest road's edge is, (d + 2) x 10 (d < 0 on the
 * asphalt; 0 at 2 m in, 255 at 23.5 m out). A road's ends are cut square (a
 * round end would reach past the asphalt). roads: [{ pts: [[x, y, z, hw?]...], hw }].
 */
function edgeField(roads, res) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const r of roads) {
    for (const p of r.pts) {
      x0 = Math.min(x0, p[0]);
      x1 = Math.max(x1, p[0]);
      z0 = Math.min(z0, p[2]);
      z1 = Math.max(z1, p[2]);
    }
  }
  const M = 30;
  x0 -= M;
  z0 -= M;
  const w = Math.ceil((x1 + M - x0) / res);
  const h = Math.ceil((z1 + M - z0) / res);
  const data = new Uint8Array(w * h).fill(255);
  const REACH = 23;
  for (const r of roads) {
    const P = r.pts;
    const last = P.length - 2;
    if (last < 0) continue;
    // (a surface ends square at its first and last points: past their planes
    // nothing of it counts, not even the round ends of the points just inside
    // it, which on a wide strip (the gate's plaza) reached metres past its end.
    // Only tested near each end, so a line that bends right round, a hairpin,
    // isn't cut by its own start)
    const n = P.length;
    const sq = !!r.square;
    // (inset: the cut-out drawn in that far from the edge all round, the ground running on under the
    // paving's edge, where it lies a little below it: the filtering never leaves a sliver with neither)
    const inset = r.inset || 0;
    const endOf = (i0, i1) => {
      const dx = P[i0][0] - P[i1][0];
      const dz = P[i0][2] - P[i1][2];
      const l = Math.hypot(dx, dz) || 1;
      return [P[i0][0], P[i0][2], dx / l, dz / l];
    };
    const E0 = endOf(0, 1);
    const E1 = endOf(n - 1, n - 2);
    const cum = [0];
    for (let k = 1; k < n; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][2] - P[k - 1][2]));
    const total = cum[n - 1];
    for (let k = 0; k <= last; k++) {
      const a = P[k];
      const b = P[k + 1];
      const ha = a[3] ?? r.hw;
      const hb = b[3] ?? r.hw;
      const vx = b[0] - a[0];
      const vz = b[2] - a[2];
      const l2 = vx * vx + vz * vz;
      if (l2 < 1e-6) continue;
      const nearStart = cum[k] < Math.max(ha, hb) + 3;
      const nearEnd = total - cum[k + 1] < Math.max(ha, hb) + 3;
      const m = Math.max(ha, hb) + REACH;
      const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - m - x0) / res));
      const i1 = Math.min(w - 1, Math.ceil((Math.max(a[0], b[0]) + m - x0) / res));
      const j0 = Math.max(0, Math.floor((Math.min(a[2], b[2]) - m - z0) / res));
      const j1 = Math.min(h - 1, Math.ceil((Math.max(a[2], b[2]) + m - z0) / res));
      for (let j = j0; j <= j1; j++) {
        const z = z0 + (j + 0.5) * res;
        for (let i = i0; i <= i1; i++) {
          const x = x0 + (i + 0.5) * res;
          // (past an end: the distance to that end's square edge, from its own segment only)
          const past0 = nearStart ? (x - E0[0]) * E0[2] + (z - E0[1]) * E0[3] : -1;
          const past1 = nearEnd ? (x - E1[0]) * E1[2] + (z - E1[1]) * E1[3] : -1;
          let d;
          if (past0 > 0 || past1 > 0) {
            if (past0 > 0 && k !== 0) continue;
            if (past1 > 0 && past0 <= 0 && k !== last) continue;
            const E = past0 > 0 ? E0 : E1;
            const hw = past0 > 0 ? ha : hb;
            const lat = Math.abs(-(x - E[0]) * E[3] + (z - E[1]) * E[2]);
            d = Math.max(past0, past1) + Math.max(0, lat - hw);
          } else {
            let t = ((x - a[0]) * vx + (z - a[2]) * vz) / l2;
            if ((k === 0 && t < 0) || (k === last && t > 1)) continue;
            t = Math.max(0, Math.min(1, t));
            d = Math.hypot(a[0] + vx * t - x, a[2] + vz * t - z) - (ha + (hb - ha) * t);
            // (a square-ended strip (paving): inside it, near an end, no deeper than
            // the distance to that end, so the field runs through 0 at the end.
            // It fell from 0 straight to the full half width there, and the GPU's
            // filtering between texels 2.5 m apart smeared that a metre or two
            // past the end: the ground cut away with nothing over it, a hole.)
            if (sq && nearStart) d = Math.max(d, past0);
            if (sq && nearEnd) d = Math.max(d, past1);
          }
          d += inset;
          const v = Math.max(0, Math.min(255, Math.round((d + 2) * 10)));
          const q = j * w + i;
          if (v < data[q]) data[q] = v;
        }
      }
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType);
  tex.unpackAlignment = 1;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  // (the same distance on the CPU, filtered as the GPU filters it: texel centres, bilinear)
  const at = (x, z) => {
    const u = (x - x0) / res - 0.5;
    const v = (z - z0) / res - 0.5;
    if (u < 0 || v < 0 || u > w - 1 || v > h - 1) return Infinity;
    const i = Math.min(w - 2, Math.floor(u));
    const j = Math.min(h - 2, Math.floor(v));
    const fx = u - i;
    const fz = v - j;
    const k = j * w + i;
    const a = data[k] + (data[k + 1] - data[k]) * fx;
    const b = data[k + w] + (data[k + w + 1] - data[k + w]) * fx;
    return (a + (b - a) * fz) * 0.1 - 2;
  };
  return { tex, box: new THREE.Vector4(x0, z0, 1 / (w * res), 1 / (h * res)), at, x0, z0, x1: x0 + w * res, z1: z0 + h * res };
}

/** The ground's material (shared by the grids; near: the fine grid along the roads, sharing the coarse ones' uniforms `shared`). */
export function terrainMaterial(mask, maskBox, datum, { near = false, shared = null } = {}) {
  const mat = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT }), { paint: 0.35, grime: 0, rim: 0.6 });
  if (near) mat.defines = { ...(mat.defines || {}), NEAR_GRID: '' };
  const prev = mat.onBeforeCompile;
  const u = shared || {
    uR0: { value: TERRAIN_R0 },
    uR1: { value: R1 },
    uMask: { value: mask },
    uMaskBox: { value: maskBox },
    uEdge: { value: NO_EDGE },
    uEdgeBox: { value: new THREE.Vector4(0, 0, 0, 0) },
    uNearW: { value: 0.9 },
    uDatum: { value: datum },
    uCutA: { value: new THREE.Vector4() },
    uCutB: { value: new THREE.Vector4() },
    uCutC: { value: new THREE.Vector4() },
    uCutD: { value: new THREE.Vector4() },
    uSnow: WORLD_FX.uSnow,
    uFarHaze: { value: 0.00009 },
    uRockA: { value: new THREE.Color(TERRAIN_COLORS.rockA) },
    uRockB: { value: new THREE.Color(TERRAIN_COLORS.rockB) },
    uSnowCol: { value: new THREE.Color(TERRAIN_COLORS.snow) },
    uSlush: { value: new THREE.Color(TERRAIN_COLORS.slush) },
    uGravel: { value: new THREE.Color(TERRAIN_COLORS.gravel) },
    uForest: { value: new THREE.Color(TERRAIN_COLORS.forest) },
  };
  mat.userData.terrain = u;
  mat.onBeforeCompile = (shader, r) => {
    prev.call(mat, shader, r);
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${TERRAIN_VERT_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${TERRAIN_VERT}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${TERRAIN_FRAG_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${TERRAIN_COLOR}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${TERRAIN_NORMAL}`)
      .replace('#include <fog_fragment>', `if (tRock < 0.5) ${SNOW_GLINT}\n${TERRAIN_FOG}`);
  };
  mat.customProgramCacheKey = () => (near ? 'terrainGroundNear' : 'terrainGround') + paintKey();
  return mat;
}

// ---- the meshes ------------------------------------------------------------------

/**
 * A grid of (nx x nz) cells of `step` from (x0, z0), heights from h(x, z), as
 * chunks of `chunk` cells; cells inside `hole` ({x0, z0, x1, z1}, on the grid's
 * lines) are left out, and its vertices on the hole's edge take `edgeH` so the
 * finer grid inside meets them exactly.
 */
function gridMesh(x0, z0, step, nx, nz, h, material, { hole = null, chunk = 32, name = 'ground', heights = null } = {}) {
  const group = new THREE.Group();
  group.name = name;
  const H = heights || new Float32Array((nx + 1) * (nz + 1));
  if (!heights) for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) H[j * (nx + 1) + i] = h(x0 + i * step, z0 + j * step);
  const inHole = (i, j) => hole && x0 + i * step >= hole.x0 - 1e-6 && x0 + (i + 1) * step <= hole.x1 + 1e-6 && z0 + j * step >= hole.z0 - 1e-6 && z0 + (j + 1) * step <= hole.z1 + 1e-6;
  for (let cj = 0; cj < nz; cj += chunk) {
    for (let ci = 0; ci < nx; ci += chunk) {
      const ni = Math.min(chunk, nx - ci);
      const nj = Math.min(chunk, nz - cj);
      const pos = new Float32Array((ni + 1) * (nj + 1) * 3);
      for (let j = 0; j <= nj; j++) {
        for (let i = 0; i <= ni; i++) {
          const k = (j * (ni + 1) + i) * 3;
          pos[k] = x0 + (ci + i) * step;
          pos[k + 1] = H[(cj + j) * (nx + 1) + ci + i];
          pos[k + 2] = z0 + (cj + j) * step;
        }
      }
      const idx = [];
      for (let j = 0; j < nj; j++) {
        for (let i = 0; i < ni; i++) {
          if (inHole(ci + i, cj + j)) continue;
          const a = j * (ni + 1) + i;
          const b = a + 1;
          const c = a + ni + 1;
          const d = c + 1;
          // (split along the shorter diagonal: ridges stay ridges)
          const ya = pos[a * 3 + 1];
          const yb = pos[b * 3 + 1];
          const yc = pos[c * 3 + 1];
          const yd = pos[d * 3 + 1];
          if (Math.abs(ya - yd) < Math.abs(yb - yc)) idx.push(a, c, d, a, d, b);
          else idx.push(a, c, b, b, c, d);
        }
      }
      if (!idx.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, material);
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      m.name = name;
      group.add(m);
    }
  }
  return group;
}

/** A grid's surface at (x, z) as gridMesh triangulates it: its cell's four corners, split along the shorter diagonal. */
function cellHeight(h, x0, z0, step, x, z) {
  const fx = (x - x0) / step;
  const fz = (z - z0) / step;
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const u = fx - i;
  const v = fz - j;
  const xa = x0 + i * step;
  const za = z0 + j * step;
  const ya = h(xa, za);
  const yb = h(xa + step, za);
  const yc = h(xa, za + step);
  const yd = h(xa + step, za + step);
  if (Math.abs(ya - yd) < Math.abs(yb - yc)) {
    // (triangles a c d and a d b)
    return v > u ? ya + (yd - yc) * u + (yc - ya) * v : ya + (yb - ya) * u + (yd - yb) * v;
  }
  // (triangles a c b and b c d)
  return u + v < 1 ? ya + (yb - ya) * u + (yc - ya) * v : yd + (yc - yd) * (1 - u) + (yb - yd) * (1 - v);
}

/** h along a box's edge from a coarser grid's vertices (every `step` from `o`): straight between them, as that grid draws it. */
function edgeLerp(h, box, step, ox, oz) {
  return (x, z) => {
    const onX = Math.abs(x - box.x0) < 0.01 || Math.abs(x - box.x1) < 0.01;
    const onZ = Math.abs(z - box.z0) < 0.01 || Math.abs(z - box.z1) < 0.01;
    if (onX && !onZ) {
      const f = (z - oz) / step;
      const a = Math.floor(f + 1e-6);
      const t = f - a;
      if (t < 1e-4) return h(x, oz + a * step);
      return h(x, oz + a * step) * (1 - t) + h(x, oz + (a + 1) * step) * t;
    }
    if (onZ && !onX) {
      const f = (x - ox) / step;
      const a = Math.floor(f + 1e-6);
      const t = f - a;
      if (t < 1e-4) return h(ox + a * step, z);
      return h(ox + a * step, z) * (1 - t) + h(ox + (a + 1) * step, z) * t;
    }
    return h(x, z);
  };
}

/**
 * Builds the ground for a mountain track and returns { group, groundAt,
 * natural, index, mask }. roads: [{ pts: [[x, y, z]...], hw, verge?, below?, cut? }]
 * (every road to carve: the lap and the road beyond it). maskFn(x, z, h,
 * steep, index) -> [forest, rock, slush, riverbed] in 0..1 paints the ground.
 */
export function buildTerrain(world, roads, { lite = false, maskFn = null, cuts = [], surfaces = [], naturalCap = null } = {}) {
  const dem = world.track.dem;
  const datum = world.track.layout.datum;
  // (naturalCap(x, z, h): the ground as the elevation model has it, held lower
  // where the model can't follow the real shape, e.g. a road's valley side)
  const natural = (x, z) => {
    let h = gridHeight(dem.near, x, z);
    if (h !== h) h = gridHeight(dem.far, x, z) || 0;
    return naturalCap ? naturalCap(x, z, h) : h;
  };
  const index = new RoadIndex(roads);
  // (the ground's own small relief, none near a road: it lies level under it and beside it)
  const groundAt = (x, z) => {
    const h = carvedHeight(index, natural, x, z);
    const d = index.dist(x, z);
    const w = d === Infinity ? 1 : Math.max(0, Math.min(1, (d - 6) / 22));
    return w > 0 ? h + relief(x, z) * w * w * (3 - 2 * w) : h;
  };
  // grid steps that nest exactly: fine in coarse in far
  const fine = lite ? 16 : FINE;
  const coarse = lite ? 48 : COARSE;
  const farStep = 288;

  // the fine grid's box: round every road, on the coarse grid's lines
  let bx0 = Infinity;
  let bx1 = -Infinity;
  let bz0 = Infinity;
  let bz1 = -Infinity;
  for (const r of roads) {
    for (const p of r.pts) {
      bx0 = Math.min(bx0, p[0]);
      bx1 = Math.max(bx1, p[0]);
      bz0 = Math.min(bz0, p[2]);
      bz1 = Math.max(bz1, p[2]);
    }
  }
  const M = 160;
  const snap = (v, s, up) => (up ? Math.ceil(v / s) * s : Math.floor(v / s) * s);
  const fineBox = { x0: snap(bx0 - M, coarse, false), x1: snap(bx1 + M, coarse, true), z0: snap(bz0 - M, coarse, false), z1: snap(bz1 + M, coarse, true) };
  // the coarse grid: the near model's extent, on the far grid's lines (multiples of both)
  const NG = dem.near;
  const nearBox = {
    x0: snap(NG.x0 + NG.step, farStep, true),
    x1: snap(NG.x0 + (NG.nx - 2) * NG.step, farStep, false),
    z0: snap(NG.z0 + NG.step, farStep, true),
    z1: snap(NG.z0 + (NG.nz - 2) * NG.step, farStep, false),
  };
  const FG = dem.far;
  const farBox = {
    x0: snap(FG.x0 + FG.step, farStep, true),
    x1: snap(FG.x0 + (FG.nx - 2) * FG.step, farStep, false),
    z0: snap(FG.z0 + FG.step, farStep, true),
    z1: snap(FG.z0 + (FG.nz - 2) * FG.step, farStep, false),
  };

  // the paint mask over the near grid's extent
  const MR = lite ? 10 : 8; // m per texel
  const mw = Math.ceil((nearBox.x1 - nearBox.x0) / MR);
  const mh = Math.ceil((nearBox.z1 - nearBox.z0) / MR);
  const maskData = new Uint8Array(mw * mh * 4);
  if (maskFn) {
    const nat = new Float32Array((mw + 2) * (mh + 2));
    for (let j = -1; j <= mh; j++) for (let i = -1; i <= mw; i++) nat[(j + 1) * (mw + 2) + i + 1] = natural(nearBox.x0 + (i + 0.5) * MR, nearBox.z0 + (j + 0.5) * MR);
    const at = (i, j) => nat[(j + 1) * (mw + 2) + i + 1];
    for (let j = 0; j < mh; j++) {
      for (let i = 0; i < mw; i++) {
        const x = nearBox.x0 + (i + 0.5) * MR;
        const z = nearBox.z0 + (j + 0.5) * MR;
        const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * MR);
        const gz = (at(i, j + 1) - at(i, j - 1)) / (2 * MR);
        const steep = 1 - 1 / Math.sqrt(1 + gx * gx + gz * gz);
        const v = maskFn(x, z, at(i, j), steep, index);
        const k = (j * mw + i) * 4;
        for (let c = 0; c < 4; c++) maskData[k + c] = Math.round(Math.max(0, Math.min(1, v[c])) * 255);
      }
    }
  }
  const mask = new THREE.DataTexture(maskData, mw, mh, THREE.RGBAFormat);
  mask.magFilter = THREE.LinearFilter;
  mask.minFilter = THREE.LinearFilter;
  mask.needsUpdate = true;
  const maskBox = new THREE.Vector4(nearBox.x0, nearBox.z0, 1 / (mw * MR), 1 / (mh * MR));
  const material = terrainMaterial(mask, maskBox, datum);
  const ef = surfaces.length ? edgeField(surfaces, lite ? 3.5 : 2.5) : null;
  if (ef) {
    material.userData.terrain.uEdge.value = ef.tex;
    material.userData.terrain.uEdgeBox.value.copy(ef.box);
  }
  // (tunnels: { x, z, dx, dz, len, half, y0, y1 } in game metres)
  cuts.slice(0, 2).forEach((c, k) => {
    const u = material.userData.terrain;
    (k ? u.uCutC : u.uCutA).value.set(c.x, c.z, c.dx, c.dz);
    (k ? u.uCutD : u.uCutB).value.set(c.len, c.half, c.y0, c.y1);
  });

  const group = new THREE.Group();
  group.name = 'terrain';
  // the far grid's own surface (its vertices), and the near model's
  const farH = (x, z) => {
    const h = gridHeight(FG, x, z);
    return h === h ? h : 0;
  };
  // (each grid's edge on the next one out lies straight between that grid's own vertices)
  const onEdge = (b, x, z) => Math.abs(x - b.x0) < 0.01 || Math.abs(x - b.x1) < 0.01 || Math.abs(z - b.z0) < 0.01 || Math.abs(z - b.z1) < 0.01;
  const farEdge = edgeLerp(farH, nearBox, farStep, nearBox.x0, nearBox.z0);
  const coarseH = (x, z) => (onEdge(nearBox, x, z) ? farEdge(x, z) : natural(x, z));
  const fineEdge = edgeLerp(coarseH, fineBox, coarse, fineBox.x0, fineBox.z0);
  // fine: carved (its edge: the coarse grid's)
  const fnx = Math.round((fineBox.x1 - fineBox.x0) / fine);
  const fnz = Math.round((fineBox.z1 - fineBox.z0) / fine);
  const fineH = (x, z) => (onEdge(fineBox, x, z) ? fineEdge(x, z) : groundAt(x, z));
  const FH = new Float32Array((fnx + 1) * (fnz + 1));
  for (let j = 0; j <= fnz; j++) for (let i = 0; i <= fnx; i++) FH[j * (fnx + 1) + i] = fineH(fineBox.x0 + i * fine, fineBox.z0 + j * fine);
  const fineAt = (x, z) => {
    const i = Math.max(0, Math.min(fnx, Math.round((x - fineBox.x0) / fine)));
    const j = Math.max(0, Math.min(fnz, Math.round((z - fineBox.z0) / fine)));
    return FH[j * (fnx + 1) + i];
  };
  group.add(gridMesh(fineBox.x0, fineBox.z0, fine, fnx, fnz, null, material, { chunk: 64, name: 'ground:fine', heights: FH }));
  // the fine grid's surface as drawn (its triangles)
  const drawnFine = (x, z) => cellHeight(fineAt, fineBox.x0, fineBox.z0, fine, x, z);

  // ---- along the roads: a finer grid, the carving as it is (the cuttings'
  // faces, the verges), out to NEAR_W from every drawn road's edge, easing
  // into the coarse grid's own surface at its edge (each grid drawn only on
  // its own side of that line: the shader, NEAR_GRID)
  let nearAt = null;
  if (ef) {
    const NEAR_W = 12;
    const step = lite ? 3 : 2;
    const nx0 = Math.floor(ef.x0 / step) * step;
    const nz0 = Math.floor(ef.z0 / step) * step;
    const nnx = Math.ceil((ef.x1 - nx0) / step);
    const nnz = Math.ceil((ef.z1 - nz0) / step);
    const nearMat = terrainMaterial(mask, maskBox, datum, { near: true, shared: material.userData.terrain });
    material.userData.terrain.uNearW.value = NEAR_W;
    // (vertex heights, computed once each, by index)
    const VH = new Map();
    const vh = (i, j) => {
      const key = j * (nnx + 1) + i;
      let h = VH.get(key);
      if (h === undefined) {
        const x = nx0 + i * step;
        const z = nz0 + j * step;
        const ed = ef.at(x, z);
        const t = ed === Infinity ? 1 : THREE.MathUtils.smoothstep(ed, NEAR_W - 4, NEAR_W - 0.4);
        h = t >= 1 ? drawnFine(x, z) : t <= 0 ? groundAt(x, z) : groundAt(x, z) * (1 - t) + drawnFine(x, z) * t;
        VH.set(key, h);
      }
      return h;
    };
    const CH = 32; // cells a chunk
    for (let cj = 0; cj < nnz; cj += CH) {
      for (let ci = 0; ci < nnx; ci += CH) {
        const pos = [];
        const idx = [];
        const vid = new Map();
        const vert = (i, j) => {
          const key = j * (nnx + 1) + i;
          let v = vid.get(key);
          if (v === undefined) {
            v = pos.length / 3;
            pos.push(nx0 + i * step, vh(i, j), nz0 + j * step);
            vid.set(key, v);
          }
          return v;
        };
        for (let j = cj; j < Math.min(nnz, cj + CH); j++) {
          for (let i = ci; i < Math.min(nnx, ci + CH); i++) {
            const ed = ef.at(nx0 + (i + 0.5) * step, nz0 + (j + 0.5) * step);
            if (!(ed < NEAR_W + step)) continue;
            const a = vert(i, j);
            const b = vert(i + 1, j);
            const c = vert(i, j + 1);
            const d = vert(i + 1, j + 1);
            if (Math.abs(pos[a * 3 + 1] - pos[d * 3 + 1]) < Math.abs(pos[b * 3 + 1] - pos[c * 3 + 1])) idx.push(a, c, d, a, d, b);
            else idx.push(a, c, b, b, c, d);
          }
        }
        if (!idx.length) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
        g.computeVertexNormals();
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, nearMat);
        m.receiveShadow = true;
        m.matrixAutoUpdate = false;
        m.updateMatrix();
        m.name = 'ground:near';
        m.userData.cullable = true; // (drawn only within 1250 m of the camera: its true bounds hold, see below)
        group.add(m);
      }
    }
    const vAt = (x, z) => vh(Math.round((x - nx0) / step), Math.round((z - nz0) / step));
    nearAt = (x, z) => (ef.at(x, z) < NEAR_W ? cellHeight(vAt, nx0, nz0, step, x, z) : null);
  }
  // coarse: the natural ground, a hole for the fine grid; its edge on the far grid's
  const cnx = Math.round((nearBox.x1 - nearBox.x0) / coarse);
  const cnz = Math.round((nearBox.z1 - nearBox.z0) / coarse);
  group.add(gridMesh(nearBox.x0, nearBox.z0, coarse, cnx, cnz, coarseH, material, { hole: fineBox, chunk: 84, name: 'ground:coarse' }));
  // far: a hole for the near grid
  const anx = Math.round((farBox.x1 - farBox.x0) / farStep);
  const anz = Math.round((farBox.z1 - farBox.z0) / farStep);
  group.add(gridMesh(farBox.x0, farBox.z0, farStep, anx, anz, farH, material, { hole: nearBox, chunk: 200, name: 'ground:far' }));
  group.traverse((o) => {
    // (pulled in by the shader: its true bounds aren't where it's drawn; but the fine grid along the
    // roads never is: it is discarded where it would be, so it is culled by its own bounds)
    if (o.isMesh) o.frustumCulled = !!o.userData.cullable;
  });
  // the ground as it is drawn (between a grid's vertices it lies flat across
  // each triangle, not on the carved surface): what anything standing on it
  // must stand on
  const drawnAt = (x, z) => {
    const nh = nearAt ? nearAt(x, z) : null;
    if (nh !== null) return nh;
    if (x >= fineBox.x0 && x <= fineBox.x1 && z >= fineBox.z0 && z <= fineBox.z1) return drawnFine(x, z);
    if (x >= nearBox.x0 && x <= nearBox.x1 && z >= nearBox.z0 && z <= nearBox.z1) return cellHeight(coarseH, nearBox.x0, nearBox.z0, coarse, x, z);
    return cellHeight(farH, farBox.x0, farBox.z0, farStep, x, z);
  };
  return { group, groundAt: drawnAt, carvedAt: groundAt, natural, index, mask, maskBox, fineBox, nearBox, material };
}
