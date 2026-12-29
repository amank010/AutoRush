import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GeoBuilder } from '../core/GeoBuilder.js';
import { RAMP_SOFT, INSTANCED_DEPTH, paintWorld } from './materials.js';
import { mulberry32, makeCanvas, canvasTexture } from './textures.js';
import { CROSS, MEDIAN_WALL_H } from '../track/roadMesh.js';
import { planned } from './cityPlan.js';
import { TrackGrid } from './streets.js';
import { wetAt } from './water.js';

const C = (h) => new THREE.Color(h);
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const V = new THREE.Vector3();
const S = new THREE.Vector3();
const E = new THREE.Euler();
function mat(x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  E.set(rx, ry, rz);
  Q.setFromEuler(E);
  return M.compose(V.set(x, y, z), Q, S.set(sx, sy, sz));
}

/** Lumpy icosphere (indexed, so its normals stay smooth) with crack-free vertex noise. */
function lumpy(radius, detail, seed, amount = 0.18) {
  let g = new THREE.IcosahedronGeometry(radius, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = Math.sin(x * 3.1 + seed) * Math.cos(y * 2.7 + seed * 1.3) * Math.sin(z * 3.7 + seed * 0.7);
    const k = 1 + n * amount;
    p.setXYZ(i, x * k, y * k * 0.92, z * k);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Painted canopy: a cluster of lumpy blobs shaded as one soft volume. Normals
 * are bent towards the canopy centre (so the toon ramp paints one big form
 * instead of faceted lumps) and vertex colours run from a shadowed underside
 * to a sunlit crown, with a little per-vertex mottling.
 */
function canopy(blobs, { top, bottom, seed = 1, detail = 1, bend = 0.65, amount = 0.18, column = false }) {
  const parts = blobs.map(([x, y, z, r], i) => lumpy(r, detail, seed + i * 2.3, amount).translate(x, y, z));
  const g = mergeGeometries(parts, false);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  g.computeBoundingBox();
  const bb = g.boundingBox;
  const centre = bb.getCenter(new THREE.Vector3());
  centre.y -= (bb.max.y - bb.min.y) * 0.12; // bias normals upwards a touch
  const cTop = C(top);
  const cBot = C(bottom);
  const colors = new Float32Array(p.count * 3);
  const rnd = mulberry32(seed * 977);
  const v = new THREE.Vector3();
  const r = new THREE.Vector3();
  const nn = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    r.subVectors(v, centre);
    if (column) r.y *= 0.2; // bend towards the trunk axis, not a point
    r.normalize();
    nn.fromBufferAttribute(n, i).lerp(r, bend).normalize();
    n.setXYZ(i, nn.x, nn.y, nn.z);
    const t = THREE.MathUtils.clamp((v.y - bb.min.y) / (bb.max.y - bb.min.y), 0, 1);
    c.copy(cBot).lerp(cTop, Math.pow(t, 0.8));
    c.multiplyScalar(0.92 + rnd() * 0.16);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** Tapered tube along a list of points (bark rings as alternating vertex colours). */
function tube(points, r0, r1, radial, colA, colB, bandEvery = 1) {
  const pos = [];
  const nor = [];
  const col = [];
  const idx = [];
  const ca = C(colA);
  const cb = C(colB);
  const t = new THREE.Vector3();
  const s = new THREE.Vector3();
  const u = new THREE.Vector3();
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(n - 1, i + 1)];
    t.subVectors(b, a).normalize();
    s.set(1, 0, 0).cross(t).normalize();
    if (s.lengthSq() < 1e-6) s.set(0, 0, 1);
    u.crossVectors(t, s).normalize();
    const rad = THREE.MathUtils.lerp(r0, r1, i / (n - 1));
    const cc = Math.floor(i / bandEvery) % 2 ? ca : cb;
    for (let k = 0; k <= radial; k++) {
      const ang = (k / radial) * Math.PI * 2;
      const nx = Math.cos(ang) * s.x + Math.sin(ang) * u.x;
      const ny = Math.cos(ang) * s.y + Math.sin(ang) * u.y;
      const nz = Math.cos(ang) * s.z + Math.sin(ang) * u.z;
      pos.push(points[i].x + nx * rad, points[i].y + ny * rad, points[i].z + nz * rad);
      nor.push(nx, ny, nz);
      col.push(cc.r, cc.g, cc.b);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < radial; k++) {
      const a = i * (radial + 1) + k;
      const b = a + radial + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

function trunkWithBranches(b, h, r0, r1, branches, bark, lo = false) {
  b.addGeometry(tube([new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0.05, h * 0.5, 0.03), new THREE.Vector3(0, h, 0)], r0, r1, lo ? 5 : 7, bark, bark), mat(0, 0, 0));
  for (const [dx, dz, len, up] of branches) {
    const a = new THREE.Vector3(0, h * 0.85, 0);
    const m = new THREE.Vector3(dx * len * 0.5, h * 0.85 + up * 0.55, dz * len * 0.5);
    const e = new THREE.Vector3(dx * len, h * 0.85 + up, dz * len);
    b.addGeometry(tube(lo ? [a, e] : [a, m, e], r1 * 0.8, r1 * 0.35, lo ? 3 : 5, bark, bark), mat(0, 0, 0));
  }
}

// Every tree comes in two versions: the full one, and (lo) a low-poly one
// for the far distance, about a quarter of the triangles (see LOD below).

function roundTree(lo = false, bark = '#6b4a32') {
  const b = new GeoBuilder();
  trunkWithBranches(b, 2.9, 0.26, 0.15, [[0.8, 0.3, 1.3, 1.3], [-0.6, 0.5, 1.2, 1.4], [0.1, -0.9, 1.2, 1.2]], bark, lo);
  b.addGeometry(
    canopy(
      [
        [0, 4.7, 0, 1.95],
        [1.35, 4.2, 0.5, 1.4],
        [-1.3, 4.3, -0.4, 1.45],
        [0.3, 5.7, -0.2, 1.35],
        [-0.4, 4.1, 1.2, 1.35],
      ],
      { top: '#8cc152', bottom: '#2c5e25', seed: 3, detail: lo ? 0 : 1 }
    ),
    mat(0, 0, 0)
  );
  return b.toGeometry();
}

function peepalTree(lo = false, bark = '#7a5a40') {
  const b = new GeoBuilder();
  trunkWithBranches(b, 4.4, 0.8, 0.42, [[1, 0.4, 2.6, 1.8], [-0.9, -0.3, 2.5, 2.0], [0.2, 1, 2.3, 1.7], [-0.2, -1, 2.4, 1.6]], bark, lo);
  // sacred red and saffron threads around the trunk
  if (!lo) {
    b.addGeometry(new THREE.TorusGeometry(0.72, 0.05, 4, 16), mat(0, 1.2, 0, 1, 1, 1, Math.PI / 2), C('#d32f2f'));
    b.addGeometry(new THREE.TorusGeometry(0.7, 0.05, 4, 16), mat(0, 1.45, 0, 1, 1, 1, Math.PI / 2), C('#ffb300'));
  }
  b.addGeometry(
    canopy(
      [
        [0, 7.6, 0, 3.4],
        [2.5, 6.6, 1.2, 2.6],
        [-2.6, 6.8, -0.8, 2.7],
        [0.8, 9.0, -1.0, 2.4],
        [-1.0, 6.4, 2.3, 2.4],
        [1.2, 6.2, -2.5, 2.3],
        [-1.6, 8.6, 1.0, 2.1],
      ],
      { top: '#7fb548', bottom: '#24521f', seed: 11, detail: lo ? 0 : 1 }
    ),
    mat(0, 0, 0)
  );
  return b.toGeometry();
}

/**
 * Indian almond (Terminalia catappa), the tree of Marine Drive's promenade:
 * a short trunk, then the branches in whorls that stand out flat, tier over
 * tier, each tier's leaves a broad flat shelf, so the crown is a wide
 * pagoda of layers with daylight between them, widest at the bottom.
 */
function almondTree(lo = false) {
  const b = new GeoBuilder();
  const bark = '#5e5046';
  b.addGeometry(tube([new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0.06, 1.4, 0.02), new THREE.Vector3(0, 5.2, 0)], 0.27, 0.11, lo ? 5 : 7, bark, bark), mat(0, 0, 0));
  // the whorls, one over another up the crown: [height, reach, branches, leaf clusters' radius]
  const tiers = [
    [2.8, 3.9, 8, 1.3],
    [3.9, 3.3, 7, 1.35],
    [5.0, 2.5, 6, 1.25],
    [5.9, 1.5, 4, 1.15],
  ];
  tiers.forEach(([y, len, n, r], t) => {
    const blobs = [];
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + t * 0.45;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      // the branch: out nearly flat, its tip lifting
      if (t < 3 && (!lo || t === 0)) {
        const s0 = new THREE.Vector3(0, y - 0.2, 0);
        const s1 = new THREE.Vector3(dx * len * 0.5, y - 0.05, dz * len * 0.5);
        const s2 = new THREE.Vector3(dx * len * 0.85, y + 0.2, dz * len * 0.85);
        b.addGeometry(tube(lo ? [s0, s2] : [s0, s1, s2], 0.1 - t * 0.02, 0.035, 3, bark, bark), mat(0, 0, 0));
      }
      // its leaves: a shelf of clusters out along it, the rim ragged
      blobs.push([dx * len * 0.82, (k % 2) * 0.15, dz * len * 0.82, r * 1.12]);
    }
    const col = { top: t >= 2 ? '#80af4c' : '#6a9a40', bottom: '#244a1f', seed: 21 + t * 5, bend: 0.55, amount: 0.24 };
    // (each tier a little flattened: the layers show at the crown's edge;
    // the shelf's middle one big round cluster about the trunk; seen from
    // under it, close by the kerb, its clusters have to be round)
    b.addGeometry(canopy(blobs, { ...col, detail: lo ? 0 : 1 }), mat(0, y + 0.35, 0, 1, 0.72, 1));
    b.addGeometry(canopy([[0, 0.2, 0, Math.max(r * 1.6, len * 0.62)]], { ...col, detail: lo ? 0 : 1 }), mat(0, y + 0.35, 0, 1, 0.72, 1));
  });
  return b.toGeometry();
}

/**
 * Rain tree (Samanea saman) and its like (gulmohar, peltophorum): the big
 * old street trees of South Mumbai. A stout trunk that splits low into
 * spreading limbs, and a vast umbrella of a crown, wider than it is tall,
 * arching over the footpath and out over the road.
 */
function rainTree(lo = false) {
  const b = new GeoBuilder();
  const bark = '#5f4b3b';
  b.addGeometry(tube([new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0.05, 1.4, 0.03), new THREE.Vector3(0, 2.7, 0)], 0.5, 0.34, lo ? 5 : 7, bark, bark), mat(0, 0, 0));
  // its limbs: up and out from the fork right into the crown, each under a
  // cluster of the rim (the rings' clusters stand every 40 and 60 degrees),
  // and a fork off each one's elbow up into the middle: wood holds up every
  // cluster of leaves, none of them hangs in the air
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const reach = 3.9 + (k % 2) * 0.25;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const p0 = new THREE.Vector3(dx * 0.12, 2.3, dz * 0.12);
    const p1 = new THREE.Vector3(dx * reach * 0.42, 3.75, dz * reach * 0.42);
    const p2 = new THREE.Vector3(dx * reach, 5.8, dz * reach);
    b.addGeometry(tube(lo ? [p0, p2] : [p0, p1, p2], 0.27, 0.09, lo ? 3 : 5, bark, bark), mat(0, 0, 0));
    if (!lo) {
      const a2 = a + 0.62;
      const q = new THREE.Vector3(Math.cos(a2) * reach * 0.6, 6.0, Math.sin(a2) * reach * 0.6);
      b.addGeometry(tube([p1, q], 0.15, 0.06, 4, bark, bark), mat(0, 0, 0));
    }
  }
  const blobs = [];
  const ring = lo ? 6 : 9;
  for (let k = 0; k < ring; k++) {
    const a = (k / ring) * Math.PI * 2;
    const R = 4.6 + (k % 3) * 0.5;
    blobs.push([Math.cos(a) * R, -0.3 + (k % 2) * 0.35, Math.sin(a) * R, 2.3 + (k % 2) * 0.3]);
  }
  if (!lo) for (let k = 0; k < 4; k++) blobs.push([Math.cos(k * 1.6) * 2.4, 1.3, Math.sin(k * 1.6) * 2.4, 2.2]);
  // (deep enough to hide the limbs under it: they show only from below; the
  // rim's clusters coarse, the big middle one smooth)
  const col = { top: '#84b54d', bottom: '#28541f', seed: 57 };
  b.addGeometry(canopy(blobs, { ...col, detail: lo ? 0 : 1 }), mat(0, 6.3, 0, 1, 0.78, 1));
  b.addGeometry(canopy([[0, 0.6, 0, 3.4]], { ...col, detail: lo ? 0 : 1 }), mat(0, 6.3, 0, 1, 0.78, 1));
  return b.toGeometry();
}

// ---------------------------------------------------------------------------
// The trembesi (Samanea saman, the rain tree) drawn for realism (a city with
// env.leafCards: Bandung): a short trunk forking low into great limbs that
// spread out and up, and an umbrella of foliage made of leaf-cluster cards cut
// out of a painted texture of feathery leaflets (alpha-tested), so light comes
// through the gaps and the sun throws dappled shade under it. The cards are lit
// as one rounded crown (their normals point out from its middle), not as flat
// planes. One atlas: three leaf clusters and a patch of bark.
// ---------------------------------------------------------------------------
let LEAF_ATLAS = null;
function leafAtlas() {
  if (LEAF_ATLAS) return LEAF_ATLAS;
  const S = 512;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  const rnd = mulberry32(5551);
  // three clusters (quadrants 0-2): stalks out from the middle, each a row of small paired leaflets
  for (let q = 0; q < 3; q++) {
    const ox = (q % 2) * 256, oy = Math.floor(q / 2) * 256;
    const cx = ox + 128, cy = oy + 128;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + rnd() * 0.4;
      const len = 60 + rnd() * 50;
      for (let i = 2; i < len; i += 5) {
        const t = i / len;
        const bx = cx + Math.cos(a) * i + Math.sin(a) * Math.sin(t * 3 + k) * 6;
        const by = cy + Math.sin(a) * i - Math.cos(a) * Math.sin(t * 3 + k) * 6;
        for (const side of [-1, 1]) {
          const la = a + side * (1.1 + rnd() * 0.3);
          const L = 7 + rnd() * 4 * (1 - t * 0.5);
          const lx = bx + Math.cos(la) * L * 0.55, ly = by + Math.sin(la) * L * 0.55;
          const v = 105 + Math.floor(rnd() * 110);
          g.fillStyle = `rgb(${Math.floor(v * 0.6)},${Math.floor(v * 0.86)},${Math.floor(v * 0.34)})`;
          g.beginPath();
          g.ellipse(lx, ly, L * 0.55, 2.4 + rnd() * 1.2, la, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  }
  // bark (quadrant 3): opaque, a pale grey with dark furrows (the vertex colour browns it)
  g.fillStyle = '#d9d4cc';
  g.fillRect(256, 256, 256, 256);
  for (let k = 0; k < 120; k++) {
    g.strokeStyle = `rgba(60,50,40,${0.2 + rnd() * 0.3})`;
    g.lineWidth = 1 + rnd() * 2;
    const x = 256 + rnd() * 256;
    g.beginPath();
    g.moveTo(x, 256);
    g.bezierCurveTo(x + (rnd() - 0.5) * 20, 340, x + (rnd() - 0.5) * 20, 430, x + (rnd() - 0.5) * 16, 512);
    g.stroke();
  }
  LEAF_ATLAS = canvasTexture(c, { repeat: false, aniso: 4 });
  return LEAF_ATLAS;
}
const BARK_UV = [0.76, 0.24]; // (in the bark patch: quadrant 3, the bottom right of the canvas)
let GUM_ATLAS = null;
/** A eucalyptus's own: the same layout, its clusters long narrow leaves that hang from thin twigs, grey-green, the sky between them (k: how many times 512). */
function gumAtlas(k = 1) {
  if (GUM_ATLAS) return GUM_ATLAS;
  const S = 512 * k, c = makeCanvas(S, S), g = c.getContext('2d'), rnd = mulberry32(808);
  g.scale(k, k);
  g.lineCap = 'round';
  for (let q = 0; q < 3; q++) {
    const cx = (q % 2) * 256 + 128, cy = Math.floor(q / 2) * 256 + 128, twigs = [];
    for (let k = 0; k < 9; k++) {
      const x = cx + (rnd() - 0.5) * 150, y = cy - 96 + rnd() * 84, x1 = x + (rnd() - 0.5) * 60, y1 = y + 34 + rnd() * 52;
      twigs.push([x, y, x1, y1]);
      g.strokeStyle = '#7d6d58';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x, (y + y1) / 2, x1, y1);
      g.stroke();
    }
    for (const [x0, y0, x1, y1] of twigs) for (let k = 0; k < 15; k++) {
      const t = k / 14, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, a = Math.PI / 2 + (rnd() - 0.5) * 1.5, L = 26 + rnd() * 26, w = 3.6 + rnd() * 2.6, bend = (rnd() - 0.5) * 12;
      const ex = Math.min(cx + 122, Math.max(cx - 122, x + Math.cos(a) * L)), ey = Math.min(cy + 122, y + Math.sin(a) * L), mx = (x + ex) / 2 - Math.sin(a) * bend, my = (y + ey) / 2 + Math.cos(a) * bend, v = 118 + rnd() * 104, young = rnd() < 0.1;
      g.fillStyle = `rgb(${(v * (young ? 0.86 : 0.7)) | 0},${(v * 0.84) | 0},${(v * (young ? 0.5 : 0.62)) | 0})`;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(mx + w, my, ex, ey);
      g.quadraticCurveTo(mx - w, my, x, y);
      g.fill();
    }
  }
  g.drawImage(leafAtlas().image, 256, 256, 256, 256, 256, 256, 256, 256); // (its bark)
  return (GUM_ATLAS = canvasTexture(c, { repeat: false, aniso: 4 }));
}

// The high-quality build's atlas (world.hq: the jacaranda's photographed fronds and bark,
// GraphicUpgrade): the same layout as leafAtlas (clusters in quadrants 0-2, bark in 3), at
// 2048, each cluster a pinwheel of real fronds; and its normal map (the bark's, flat elsewhere).
const FROND_BOXES = [[0.156, 0.023, 0.992, 0.469], [0.0, 0.32, 0.43, 0.695], [0.242, 0.594, 1.0, 0.992]];
let REAL_ATLAS = null;
function realLeafAtlas(lib) {
  if (REAL_ATLAS) return REAL_ATLAS;
  const S = 2048, Q = S / 2;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  const rnd = mulberry32(777);
  const F = lib.fronds;
  const fw = F.width, fh = F.height;
  for (let q = 0; q < 3; q++) {
    const cx = (q % 2) * Q + Q / 2, cy = Math.floor(q / 2) * Q + Q / 2;
    const n = 9 + q * 2;
    for (let k = 0; k < n; k++) {
      const [x0, y0, x1, y1] = FROND_BOXES[Math.floor(rnd() * 3)];
      const sw = (x1 - x0) * fw, sh = (y1 - y0) * fh;
      // (each frond's stalk at the cluster's middle, radiating out: a leaf cluster as it grows)
      const len = Q * (0.36 + rnd() * 0.12);
      const k2 = len / sw;
      g.save();
      g.translate(cx, cy);
      g.rotate((k / n) * Math.PI * 2 + rnd() * 0.5);
      g.drawImage(F, x0 * fw, y0 * fh, sw, sh, 0, -sh * k2 * 0.5, sw * k2, sh * k2);
      g.restore();
    }
  }
  g.drawImage(lib.trunk.map.image, Q, Q, Q, Q);
  const map = canvasTexture(c, { repeat: false, aniso: 8 });
  const nc = makeCanvas(S, S);
  const ng = nc.getContext('2d');
  ng.fillStyle = 'rgb(128,128,255)';
  ng.fillRect(0, 0, S, S);
  if (lib.trunk.normalMap?.image) ng.drawImage(lib.trunk.normalMap.image, Q, Q, Q, Q);
  const normalMap = canvasTexture(nc, { repeat: false, srgb: false, aniso: 4 });
  REAL_ATLAS = { map, normalMap };
  return REAL_ATLAS;
}

/**
 * A breeze in the trees (paintWorld's material `mat`, instanced): each crown leans and comes back in its
 * own time as a gust goes by down the street, further the higher up it is, its leaves fluttering a
 * centimetre or so; the trunk stands. A few sines a corner, nothing to load. WORLD_FX.uWind: how hard.
 */
function windy(mat) {
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, r) => {
    base.call(mat, shader, r);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uClock, uWind;').replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 wAt = instanceMatrix[3].xz;
        float wOwn = fract(sin(dot(wAt, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832, wUp = max(position.y - 1.5, 0.0);
        float wGust = 0.6 + 0.4 * sin(uClock * 0.43 - dot(wAt, vec2(0.063, 0.051)));
        vec3 wPush = vec3(0.8, 0.0, 0.6) * (uWind * wGust * min(wUp * wUp * 0.0011, 0.2) * (0.5 + 0.5 * sin(uClock * 1.15 + wOwn)));
        wPush += uWind * 0.012 * smoothstep(0.4, 1.6, length(position.xz)) * vec3(sin(uClock * 3.1 + position.x * 2.7 + position.y * 1.3 + wOwn), 0.6 * sin(uClock * 2.6 + position.z * 3.1 + wOwn), cos(uClock * 3.4 + position.z * 2.3 + wOwn));
        transformed += (wPush * mat3(instanceMatrix)) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
      #endif`);
  };
  mat.customProgramCacheKey = () => key() + 'Windy';
  return mat;
}

/** The trembesi's leaves and wood: one alpha-tested, two-sided material, and its shadow's (lib: the real atlas). */
const LEAF_MATS = new Map();
function leafCardMaterials(lib = null, gum = false) {
  const key = gum ? 'gum' : lib ? 'real' : 'drawn';
  if (LEAF_MATS.has(key)) return LEAF_MATS.get(key);
  const real = lib && !gum ? realLeafAtlas(lib) : null;
  const map = real ? real.map : gum ? gumAtlas(lib ? 2 : 1) : leafAtlas();
  const material = windy(paintWorld(new THREE.MeshToonMaterial({ vertexColors: true, map, normalMap: real?.normalMap || null, alphaTest: 0.42, side: THREE.DoubleSide, gradientMap: RAMP_SOFT }), { paint: real ? 0.08 : 0.2, grime: 0, rim: 1.1 }));
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.42, side: THREE.DoubleSide });
  LEAF_MATS.set(key, { material, depth });
  return LEAF_MATS.get(key);
}

/**
 * An avenue's trembesi (TREMBESI_LEAN): a kerbside tree, its trunk upright
 * (the user, 2026-12-04: the leaning ones looked tilted and stretched), its
 * crown lopsided as the old rain trees along a street grow towards the light:
 * centred 2 m out over the road (local +x), drawn in on the buildings' side.
 * The shade falls on the road, and the crown keeps out of the buildings
 * behind it (r: its back half's reach from the crown's middle, what has to
 * fit before a wall).
 */
export const TREMBESI_LEAN = { off: 2.0, r: 3.6 };

function trembesiTree(lo = false, seed = 21, lean = 0, lib = null, realTrunk = true) {
  const rnd = mulberry32(seed);
  const parts = [];
  // (the real atlas's leaves are coloured already: only shaded, not tinted green)
  const real = !!lib;
  // (the photographed jacaranda's trunk near by, or (realTrunk false: a smaller tree, many of them)
  // drawn limbs in its bark)
  const realWood = real && !lo && realTrunk;
  const bark = '#6a5644', barkDark = '#4a3b2f';
  // (a lopsided one, lean > 0: the wood upright as it grew, never sheared; the crown's middle
  // `lean` out along +x, its back half drawn in towards the trunk)
  const bend = (v) => v;
  const crownBend = (v) => (lean ? v.setX((v.x < 0 ? v.x * 0.55 : v.x) + lean) : v);
  // (the leaves round a real limb's end: on the buildings' side drawn in a little)
  const backIn = (v) => (lean && v.x < 0 ? v.setX(v.x * 0.7) : v);
  const wood = (pts0, r0, r1, radial) => {
    const pts = pts0.map((v) => bend(v.clone()));
    const t = tube(pts, r0, r1, radial, bark, barkDark, 2);
    const n = t.attributes.position.count;
    t.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2).map((_, k) => BARK_UV[k % 2]), 2));
    parts.push(t.toNonIndexed());
  };
  const tips = [];
  if (realWood) {
    // the jacaranda's real trunk and limbs (scaled evenly to a street tree, upright), its bark
    // in the atlas's quadrant 3; the canopy's clusters gather round its limbs' ends
    const t = lib.trunk.geo.clone();
    t.computeBoundingBox();
    const k = 6.6 / t.boundingBox.max.y;
    t.scale(k, k, k);
    const pos = t.attributes.position, uv = t.attributes.uv;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      bend(v.fromBufferAttribute(pos, i));
      pos.setXYZ(i, v.x, v.y, v.z);
      // (glTF's v runs down the image, the atlas canvas's up: the bark in quadrant 3, the bottom right)
      uv.setXY(i, 0.5 + uv.getX(i) * 0.5, 0.5 - uv.getY(i) * 0.5);
    }
    t.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.count * 3).fill(1), 3));
    t.computeVertexNormals();
    parts.push(t.index ? t.toNonIndexed() : t);
    // (its limbs' ends: the farthest-out of its upper vertices, spread round)
    const ups = [];
    for (let i = 0; i < pos.count; i += 3) {
      v.fromBufferAttribute(pos, i);
      if (v.y > 3.6) ups.push(v.clone());
    }
    const C0 = new THREE.Vector3(0, 0, 0);
    ups.sort((a, b) => Math.hypot(b.x - C0.x, b.z) - Math.hypot(a.x - C0.x, a.z) + (b.y - a.y) * 0.3);
    for (const p of ups) {
      if (tips.length >= 14) break;
      if (tips.every((q) => q.distanceTo(p) > 1.6)) tips.push(p);
    }
  }
  // the trunk: short and thick, leaning a little, forking at 2.4 m
  if (!realWood) wood([new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0.08, 1.3, 0.04), new THREE.Vector3(0.05, 2.5, 0)], 0.56, 0.4, lo ? 6 : 9);
  // the great limbs: up and out, each forking again towards the crown's rim
  const limbs = realWood ? 0 : lo ? 4 : 5;
  for (let k = 0; k < limbs; k++) {
    const a = (k / limbs) * Math.PI * 2 + rnd() * 0.5;
    const reach = 4.4 + rnd() * 1.1;
    const dx = Math.cos(a), dz = Math.sin(a);
    const p0 = new THREE.Vector3(dx * 0.15, 2.3, dz * 0.15);
    const p1 = new THREE.Vector3(dx * reach * 0.38, 3.9 + rnd() * 0.4, dz * reach * 0.38);
    const p2 = new THREE.Vector3(dx * reach * 0.8, 5.5 + rnd() * 0.4, dz * reach * 0.8);
    wood(lo ? [p0, p2] : [p0, p1, p2], 0.3, 0.12, lo ? 4 : 6);
    tips.push(p2);
    if (!lo) {
      for (const side of [-1, 1]) {
        const a2 = a + side * (0.45 + rnd() * 0.25);
        const q = new THREE.Vector3(Math.cos(a2) * reach, 6.0 + rnd() * 0.5, Math.sin(a2) * reach);
        wood([p1, p1.clone().lerp(q, 0.5).setY(p1.y + 1.2), q], 0.16, 0.05, 4);
        tips.push(q);
      }
    }
  }
  // the umbrella: clusters over a broad low dome (wider than it is tall), thicker over the limbs'
  // tips, and a skirt round its rim low enough to hide the limbs from the side
  const R = 6.2;
  const centre = new THREE.Vector3(0, 6.0, 0);
  const count = lo ? 44 : 130;
  const cB = crownBend(centre.clone()); // (the crown's middle, where a leaning one has it)
  const pos = [], nor = [], uv = [], col = [];
  const n = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), p = new THREE.Vector3();
  const tint = new THREE.Color();
  const card = (P, size) => {
    // a cluster faces mostly up (the crown's top) and out, never edge-on to everything
    n.set(rnd() - 0.5, 1.3 + rnd(), rnd() - 0.5).add(p.copy(P).sub(cB).setY(0).multiplyScalar(0.12)).normalize();
    t1.set(0, 1, 0).cross(n);
    if (t1.lengthSq() < 1e-4) t1.set(1, 0, 0);
    t1.normalize();
    t2.crossVectors(n, t1).normalize();
    const q = Math.floor(rnd() * 3);
    const u0 = (q % 2) * 0.5, v0 = 1 - Math.floor(q / 2) * 0.5 - 0.5;
    const ang = rnd() * Math.PI * 2;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    // (two crossed planes: from the side a cluster is still a cluster)
    for (const cross of [0, 1]) {
      const a = cross ? t2.clone().multiplyScalar(0.85).add(n.clone().multiplyScalar(0.5)).normalize() : t2.clone();
      const ax = t1.clone().multiplyScalar(ca).add(a.clone().multiplyScalar(sa));
      const ay = a.clone().multiplyScalar(ca).sub(t1.clone().multiplyScalar(sa));
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
      // (lit as the crown: the normal out from its middle, a little up)
      const out = P.clone().sub(cB).multiplyScalar(1 / R).add(new THREE.Vector3(0, 0.55, 0)).normalize();
      tint.setRGB(1, 1, 1).offsetHSL((rnd() - 0.5) * 0.05, 0, (rnd() - 0.5) * 0.12);
      for (const [cx, cy] of corners) {
        pos.push(P.x + (ax.x * cx + ay.x * cy) * size, P.y + (ax.y * cx + ay.y * cy) * size, P.z + (ax.z * cx + ay.z * cy) * size);
        nor.push(out.x, out.y, out.z);
        uv.push(u0 + (cx * 0.5 + 0.5) * 0.5, v0 + (cy * 0.5 + 0.5) * 0.5);
        // (deeper green low in the crown and inside it, warmer on top)
        const top = Math.min(1, Math.max(0, (P.y - 5.0) / 2.6));
        if (real) col.push(tint.r * (0.78 + 0.26 * top), tint.g * (0.8 + 0.24 * top), tint.b * (0.72 + 0.2 * top));
        else col.push(tint.r * (0.44 + 0.22 * top), tint.g * (0.6 + 0.2 * top), tint.b * (0.32 + 0.1 * top));
      }
    }
  };
  for (let k = 0; k < count; k++) {
    let P;
    const layer = k / count;
    if (k < tips.length * 3 && !lo) {
      // (round a limb's end, where the limb is)
      const tip = tips[k % tips.length];
      const P0 = tip.clone().add(new THREE.Vector3((rnd() - 0.5) * 2.4, 0.3 + rnd() * 1.0, (rnd() - 0.5) * 2.4));
      card(backIn(P0), (lo ? 1.9 : 1.45) * (0.85 + rnd() * 0.35));
      continue;
    } else if (layer > 0.7) {
      // the skirt: round the rim, hanging lower
      const a = rnd() * Math.PI * 2;
      const r = R * (0.62 + rnd() * 0.38);
      P = new THREE.Vector3(Math.cos(a) * r, centre.y - 0.7 + rnd() * 1.1, Math.sin(a) * r);
    } else {
      const r = R * Math.sqrt(rnd());
      const a = rnd() * Math.PI * 2;
      const dome = 1 - (r / R) ** 2;
      P = new THREE.Vector3(Math.cos(a) * r, centre.y + dome * 1.8 + (rnd() - 0.5) * 1.1, Math.sin(a) * r);
    }
    card(crownBend(P), (lo ? 1.9 : 1.45) * (0.85 + rnd() * 0.35));
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  leaves.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  parts.push(leaves);
  return mergeGeometries(parts);
}

/**
 * A street tree as Bangkok plants and prunes them at its kerbs: a slim straight trunk bare to
 * 2.7 m, limbs going up steeply, an oval crown 3.6 m across, its foot over a head and an auto's
 * roof, its middle half a metre out over the road (local +x), cut back on the houses' side.
 */
export const SLIM = { off: 0.5, r: 1.3 };
function kerbTree(lo = false, lib = null) {
  const rnd = mulberry32(57), real = !!lib, parts = [];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const wood = (pts, r0, r1, radial) => {
    const t = tube(pts, r0, r1, radial, '#75685a', '#5c5146', 2), n = t.attributes.position.count;
    t.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2).map((_, k) => BARK_UV[k % 2]), 2));
    parts.push(t.toNonIndexed());
  };
  wood(lo ? [V(0, -0.2, 0), V(0.06, 4.6, 0)] : [V(0, -0.2, 0), V(0.03, 0.12, 0), V(-0.02, 1.5, 0.03), V(0.05, 3.0, 0), V(0.1, 4.9, 0.02)], 0.17, 0.07, lo ? 5 : 9);
  const limbs = lo ? 3 : 7, tips = [];
  for (let k = 0; k < limbs; k++) {
    const a = (k / limbs) * Math.PI * 2 + rnd() * 0.5, y = 2.6 + (k % 3) * 0.38, q = 0.95 + rnd() * 0.5;
    const dx = Math.cos(a) * (Math.cos(a) < 0 ? 0.6 : 1.15), dz = Math.sin(a);
    const top = V(dx * q, y + 1.5 + rnd() * 0.7, dz * q);
    wood(lo ? [V(0.03, y, 0), top] : [V(0.03, y, 0), V(dx * q * 0.55, y + 0.62, dz * q * 0.55), top], 0.07, 0.025, lo ? 3 : 5);
    tips.push(top);
  }
  // the leaves: clusters over an egg standing on its blunt end, close at its skin, a few inside
  const mid = V(SLIM.off, 4.85, 0), R = V(1.62, 1.62, 1.62), count = lo ? 34 : 120, size = lo ? 0.92 : 0.6;
  const pos = [], nor = [], uv = [], col = [], tint = new THREE.Color();
  const n = V(0, 0, 0), t1 = V(0, 0, 0), t2 = V(0, 0, 0), P = V(0, 0, 0), d = V(0, 0, 0);
  for (let k = 0; k < count; k++) {
    // (evenly round it: a golden spiral, each a little off its place)
    const h = 1 - (2 * (k + 0.5)) / count, w = k * 2.39996 + (rnd() - 0.5) * 0.5, c = Math.sqrt(1 - h * h);
    d.set(Math.cos(w) * c, h, Math.sin(w) * c);
    const skin = k % 5 === 0 ? 0.45 : 0.78 + rnd() * 0.24;
    P.set(d.x * R.x * skin * (d.x < 0 ? 0.72 : 1), d.y * R.y * skin * (d.y < 0 ? 0.82 : 1.1), d.z * R.z * skin).add(mid);
    n.copy(d).multiplyScalar(0.7).add(t1.set(rnd() - 0.5, 0.5 + rnd() * 0.6, rnd() - 0.5)).normalize();
    t1.set(0, 1, 0).cross(n);
    if (t1.lengthSq() < 1e-4) t1.set(1, 0, 0);
    t1.normalize();
    t2.crossVectors(n, t1).normalize();
    const q = Math.floor(rnd() * 3), u0 = (q % 2) * 0.5, v0 = 0.5 - Math.floor(q / 2) * 0.5, ang = rnd() * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang), z = size * (0.85 + rnd() * 0.35);
    const out = d.clone().add(V(0, 0.45, 0)).normalize(), top = Math.min(1, Math.max(0, (P.y - 3.6) / 2.6));
    tint.setRGB(1, 1, 1).offsetHSL((rnd() - 0.5) * 0.05, 0, (rnd() - 0.5) * 0.12);
    for (const cross of [0, 1]) {
      const a = cross ? t2.clone().multiplyScalar(0.8).add(n.clone().multiplyScalar(0.6)).normalize() : t2.clone();
      const ax = t1.clone().multiplyScalar(ca).add(a.clone().multiplyScalar(sa)), ay = a.clone().multiplyScalar(ca).sub(t1.clone().multiplyScalar(sa));
      for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        pos.push(P.x + (ax.x * cx + ay.x * cy) * z, P.y + (ax.y * cx + ay.y * cy) * z, P.z + (ax.z * cx + ay.z * cy) * z);
        nor.push(out.x, out.y, out.z);
        uv.push(u0 + (cx * 0.5 + 0.5) * 0.5, v0 + (cy * 0.5 + 0.5) * 0.5);
        if (real) col.push(tint.r * (0.66 + 0.36 * top), tint.g * (0.7 + 0.32 * top), tint.b * (0.62 + 0.28 * top));
        else col.push(tint.r * (0.38 + 0.28 * top), tint.g * (0.54 + 0.26 * top), tint.b * (0.28 + 0.14 * top));
      }
    }
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  leaves.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  parts.push(leaves);
  return mergeGeometries(parts);
}

/**
 * Safeda (eucalyptus), in rows along Haryana's highways and canals: a pale straight stem bare for
 * nearly half its height, steep limbs, the leaves in loose clumps hanging off them with the sky
 * between; 16 m tall and only 5 across.
 */
function gumTree(lo = false) {
  const rnd = mulberry32(91), parts = [], V = (x, y, z) => new THREE.Vector3(x, y, z);
  const wood = (pts, r0, r1, radial) => {
    const t = tube(pts, r0, r1, radial, '#d6cbb8', '#b9ab95', 1), n = t.attributes.position.count;
    t.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2).map((_, k) => BARK_UV[k % 2]), 2));
    parts.push(t.toNonIndexed());
  };
  wood(lo ? [V(0, -0.2, 0), V(-0.1, 8, 0.1), V(0.05, 14.4, 0)] : [V(0, -0.2, 0), V(0.05, 0.4, 0), V(0.1, 3.6, 0.05), V(-0.06, 7, 0.12), V(-0.12, 9.4, 0.06), V(0.08, 12, -0.04), V(0.04, 14.6, 0)], 0.21, 0.045, lo ? 5 : 8);
  const limbs = lo ? 6 : 11, tips = [[0.05, 14.7, 0]];
  for (let k = 0; k < limbs; k++) {
    const t = k / (limbs - 1), a = k * 2.39996 + rnd() * 0.5, y = 6.2 + t * 6.6, q = (1.9 - t * 0.9) * (0.75 + rnd() * 0.4), up = 1.7 + rnd() * 0.9, dx = Math.cos(a) * q, dz = Math.sin(a) * q;
    wood(lo ? [V(0, y, 0), V(dx, y + up, dz)] : [V(0, y, 0), V(dx * 0.45, y + up * 0.62, dz * 0.45), V(dx, y + up, dz)], 0.075 - t * 0.03, 0.02, lo ? 3 : 5);
    tips.push([dx, y + up, dz]);
    if (k % 2 === 0) tips.push([dx * 0.5, y + up * 0.55, dz * 0.5]);
  }
  const pos = [], nor = [], uv = [], col = [], tint = new THREE.Color(), n = V(0, 0, 0), t1 = V(0, 0, 0), t2 = V(0, 0, 0), d = V(0, 0, 0), P = V(0, 0, 0);
  for (const [x, y, z] of tips) {
    // (each clump round its limb's end, longer down than across: the leaves hang)
    const count = lo ? 3 : 8, size = lo ? 0.98 : 0.62;
    for (let k = 0; k < count; k++) {
      const h = 1 - (2 * (k + 0.5)) / count, w = k * 2.39996 + rnd() * 0.6, c = Math.sqrt(1 - h * h);
      d.set(Math.cos(w) * c, h, Math.sin(w) * c);
      P.set(x + d.x * 0.62, y - 0.12 + d.y * 0.86, z + d.z * 0.62);
      n.set(d.x + (rnd() - 0.5) * 0.7, 0.28 + rnd() * 0.3, d.z + (rnd() - 0.5) * 0.7).normalize();
      t1.set(0, 1, 0).cross(n).normalize();
      t2.crossVectors(n, t1).normalize();
      const q = Math.floor(rnd() * 3), u0 = (q % 2) * 0.5, v0 = 0.5 - Math.floor(q / 2) * 0.5, ang = (rnd() - 0.5) * 0.7, ca = Math.cos(ang), sa = Math.sin(ang), z1 = size * (0.9 + rnd() * 0.44);
      const out = V(P.x, (P.y - 10.5) * 0.16 + 0.5, P.z).normalize(), top = Math.min(1, Math.max(0, (P.y - 6.5) / 8));
      tint.setRGB(1, 1, 1).offsetHSL((rnd() - 0.5) * 0.04, 0, (rnd() - 0.5) * 0.12);
      for (const cross of [0, 1]) {
        const a = cross ? n.clone().multiplyScalar(0.9).add(t2.clone().multiplyScalar(0.3)).normalize() : t2.clone();
        const ax = t1.clone().multiplyScalar(ca).add(a.clone().multiplyScalar(sa)), ay = a.clone().multiplyScalar(ca).sub(t1.clone().multiplyScalar(sa));
        for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
          pos.push(P.x + (ax.x * cx + ay.x * cy) * z1, P.y + (ax.y * cx + ay.y * cy) * z1, P.z + (ax.z * cx + ay.z * cy) * z1);
          nor.push(out.x, out.y, out.z);
          uv.push(u0 + (cx * 0.5 + 0.5) * 0.5, v0 + (cy * 0.5 + 0.5) * 0.5);
          col.push(tint.r * (0.5 + 0.3 * top), tint.g * (0.54 + 0.3 * top), tint.b * (0.46 + 0.28 * top));
        }
      }
    }
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  leaves.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  parts.push(leaves);
  return mergeGeometries(parts);
}

/**
 * Ashoka (Polyalthia longifolia) as it really hangs: a pole of a tree, its branches drooping flat
 * against the stem and its long wavy leaves down over one another like thatch, ragged at the edge,
 * paler where they are new. As tall and as wide as the drawn one (ashokaTree), whose places were
 * checked for that. Leaf cards in the eucalyptus's atlas: long hanging leaves too, darker here.
 */
function ashokaCards(lo = false) {
  const rnd = mulberry32(67), parts = [], V = (x, y, z) => new THREE.Vector3(x, y, z);
  const solid = (g) => {
    const n = g.attributes.position.count;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2).map((_, k) => BARK_UV[k % 2]), 2));
    parts.push(g.index ? g.toNonIndexed() : g);
  };
  // its width at t up the crown: a skirt low down, then narrower all the way
  const wide = (t) => (t < 0.14 ? 0.62 + t * 2.7 : 1 - ((t - 0.14) / 0.86) ** 1.45 * 0.88), Y0 = 1.15, Y1 = 8.7;
  solid(tube([V(0, -0.2, 0), V(0.03, 2.2, 0.02)], 0.14, 0.1, lo ? 4 : 7, '#8a7a66', '#75654f'));
  // (the dark inside it, between the leaves)
  solid(tube([V(0, Y0 + 0.35, 0), V(0, Y0 + 1.6, 0), V(0, Y0 + 4.2, 0), V(0, Y1 - 0.5, 0)], 0.42, 0.06, lo ? 5 : 8, '#2a4426', '#31502b'));
  const pos = [], nor = [], uv = [], col = [], tint = new THREE.Color(), n = V(0, 0, 0), across = V(0, 0, 0), down = V(0, 0, 0);
  const card = (x, y, z, face, w, h, t, roll) => {
    // (face: which way it looks; its top leaning in over the stem, its foot hanging out)
    n.copy(face).normalize();
    across.set(0, 1, 0).cross(n).normalize();
    down.crossVectors(n, across).normalize();
    const q = Math.floor(rnd() * 3), u0 = (q % 2) * 0.5, v0 = 0.5 - Math.floor(q / 2) * 0.5, c = Math.cos(roll), s = Math.sin(roll);
    const out = V(x, 0.34, z).normalize(), pale = 0.16 + 0.84 * t, fresh = rnd() < 0.14 ? 0.16 : 0;
    tint.setRGB(1, 1, 1).offsetHSL((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.14);
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      const a = (cx * c - cy * s) * w, b = (cx * s + cy * c) * h;
      pos.push(x + across.x * a + down.x * b, y + across.y * a + down.y * b, z + across.z * a + down.z * b);
      nor.push(out.x, out.y, out.z);
      uv.push(u0 + (cx * 0.5 + 0.5) * 0.5, v0 + (cy * 0.5 + 0.5) * 0.5);
      col.push(tint.r * (0.27 + 0.2 * pale + fresh), tint.g * (0.45 + 0.22 * pale + fresh), tint.b * (0.21 + 0.12 * pale));
    }
  };
  const tiers = lo ? 7 : 14;
  for (let j = 0; j < tiers; j++) {
    const t = (j + 0.5) / tiers, y = Y0 + 0.2 + t * (Y1 - Y0 - 0.5), R = 0.98 * wide(t), m = lo ? (t < 0.6 ? 4 : 3) : Math.max(3, Math.round(7.4 - 4.2 * t));
    for (let k = 0; k < m; k++) {
      const a = (k / m) * Math.PI * 2 + j * 0.9 + rnd() * 0.5, x = Math.cos(a), z = Math.sin(a), w = (lo ? 0.72 : 0.5) * (0.62 + 0.5 * wide(t)), h = (lo ? 0.92 : 0.66) * (0.9 + rnd() * 0.3);
      card(x * R * 0.7, y + (rnd() - 0.5) * 0.3, z * R * 0.7, V(x, 0.3, z), w, h, t, (rnd() - 0.5) * 0.36);
      // (edge on to the stem: the ragged outline)
      if (!lo && k % 2 === 0) card(x * R * 0.74, y - 0.1, z * R * 0.74, V(-z, 0.06, x), w * 0.62, h * 0.96, t, 0.16);
    }
  }
  for (const a of lo ? [0.4] : [0.4, 1.97]) card(0, Y1 - 0.25, 0, V(Math.cos(a), 0, Math.sin(a)), 0.3, 0.56, 1, 0);
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  leaves.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  parts.push(leaves);
  return mergeGeometries(parts);
}

/**
 * The high-quality build's broadleaves in every city drawn for realism (world/looks.js, 2026-12-04):
 * the neem and jamun ('round'), the peepal, the rain tree, the almond and the avenues' rain trees
 * drawn as Bandung's trembesi are, leaf cards in the real atlas (the jacaranda's photographed
 * fronds: the same feathery leaves as neem, gulmohar and rain tree) round limbs in its bark (the
 * big trees on the photographed trunk), each sized to the drawn tree it stands in for, so the
 * crown checks, the spacing and the shade are as they were.
 */
const CARD_TREES = {
  round: { seed: 41, realTrunk: false },
  peepal: { seed: 51, realTrunk: true },
  rain: { seed: 61, realTrunk: true },
  almond: { seed: 71, realTrunk: false },
};
function cardTree(type, drawn, lo, lib) {
  if (type === 'avenue') return trembesiTree(lo, 33, AVENUE.off, lib, true);
  const spec = CARD_TREES[type];
  const g = trembesiTree(lo, spec.seed, 0, lib, spec.realTrunk);
  drawn.computeBoundingBox();
  g.computeBoundingBox();
  const ob = drawn.boundingBox, nb = g.boundingBox;
  const reach = (b) => Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z);
  const k = reach(ob) / reach(nb);
  g.scale(k, ob.max.y / nb.max.y, k);
  return g;
}

// An avenue's rain tree (Indiranagar's 100 Feet Road and Double Road): grown
// out over the road, its trunk leaning a little that way (local +x), most of
// its crown spread out over the carriageway, little of it on the buildings'
// side. Planted facing the road (world/bengaluru.js); AVENUE.off is how far
// out its crown's middle is from the trunk, AVENUE.r the crown's radius.
export const AVENUE = { off: 3.6, r: 7.4 };
function avenueTree(lo = false) {
  const b = new GeoBuilder();
  const bark = '#584535';
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  b.addGeometry(tube([V(0, -0.2, 0), V(0.35, 1.7, 0.05), V(1.0, 3.3, 0)], 0.56, 0.36, lo ? 5 : 7, bark, bark), mat(0, 0, 0));
  // the limbs: out from the fork, most of them over the road, two back over the footpath
  const limbs = lo ? [[0, 5.6], [0.9, 5.2], [-0.9, 5.2], [2.6, 3.0]] : [[0, 6.0], [0.55, 5.6], [-0.55, 5.6], [1.15, 5.0], [-1.15, 5.0], [2.5, 3.2], [-2.5, 3.2]];
  for (const [a, reach] of limbs) {
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const p0 = V(1.0 + dx * 0.1, 3.0, dz * 0.1);
    const p1 = V(1.0 + dx * reach * 0.45, 4.6, dz * reach * 0.45);
    const p2 = V(1.0 + dx * reach, 6.6, dz * reach);
    b.addGeometry(tube(lo ? [p0, p2] : [p0, p1, p2], 0.28, 0.09, lo ? 3 : 5, bark, bark), mat(0, 0, 0));
  }
  // the crown: a wide flat spread, its middle out over the road
  const blobs = [];
  const ring = lo ? 7 : 11;
  const O = AVENUE.off;
  for (let k = 0; k < ring; k++) {
    const a = (k / ring) * Math.PI * 2;
    // (shallower on the buildings' side: its rim there pulled in)
    const R = (5.1 + (k % 3) * 0.45) * (Math.cos(a) < -0.4 ? 0.72 : 1);
    blobs.push([O + Math.cos(a) * R, -0.2 + (k % 2) * 0.4, Math.sin(a) * R, 2.4 + (k % 2) * 0.35]);
  }
  if (!lo) for (let k = 0; k < 5; k++) blobs.push([O + Math.cos(k * 1.3) * 2.6, 1.2, Math.sin(k * 1.3) * 2.6, 2.3]);
  const col = { top: '#7fb24a', bottom: '#25501d', seed: 83 };
  b.addGeometry(canopy(blobs, { ...col, detail: lo ? 0 : 1 }), mat(0, 7.2, 0, 1, 0.66, 1));
  b.addGeometry(canopy([[O, 0.5, 0, 3.8]], { ...col, detail: lo ? 0 : 1 }), mat(0, 7.2, 0, 1, 0.66, 1));
  return b.toGeometry();
}

/**
 * A clipped cone (thuja, clipped into a spire) as Madame Cama Road plants
 * them down its median among the shrubs: dense, dark, about 2.5 m tall.
 */
function coneShrub(lo = false) {
  const b = new GeoBuilder();
  b.addGeometry(tube([new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0, 0.5, 0)], 0.07, 0.06, 4, '#4a3a2c', '#4a3a2c'), mat(0, 0, 0));
  b.addGeometry(
    canopy(
      [
        [0, 0.78, 0, 0.7],
        [0, 1.32, 0, 0.58],
        [0, 1.8, 0, 0.44],
        [0, 2.2, 0, 0.3],
        [0, 2.5, 0, 0.16],
      ],
      { top: '#5d8a3c', bottom: '#1d401c', seed: 71, detail: lo ? 0 : 1, column: true, amount: 0.1 }
    ),
    mat(0, 0, 0)
  );
  return b.toGeometry();
}

/** Ashoka (Polyalthia longifolia): a slender flame of drooping foliage. */
function ashokaTree(lo = false, bark = '#5a4030') {
  const b = new GeoBuilder();
  b.addGeometry(tube([new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0, 1.6, 0)], 0.14, 0.1, lo ? 4 : 6, bark, bark), mat(0, 0, 0));
  // silhouette: rounded skirt near the ground, widest low down, pointed crown
  const profile = new THREE.SplineCurve(
    [[0, 0.15], [0.05, 0.78], [0.2, 1.0], [0.45, 0.84], [0.7, 0.55], [0.9, 0.22], [1, 0]].map(([t, r]) => new THREE.Vector2(t, r))
  );
  const rows = lo ? 8 : 16;
  const seg = lo ? 10 : 14; // the leaf ridges repeat 5 times around: keep seg a multiple of 5
  const y0 = 1.1;
  const y1 = 8.8;
  const pos = [];
  const col = [];
  const idx = [];
  const dark = C('#1d4623');
  const light = C('#64984a');
  const c = new THREE.Color();
  for (let j = 0; j <= rows; j++) {
    const pt = profile.getPoint(j / rows);
    const t = pt.x;
    const y = y0 + (y1 - y0) * t;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      const kk = k % seg;
      // clumps of drooping leaves: ridges that twist slightly down the column
      const streak = Math.sin(kk * ((Math.PI * 2 * 5) / seg) - j * (lo ? 1.2 : 0.6));
      const wob = 1 + 0.09 * streak + 0.06 * Math.sin(kk * ((Math.PI * 2 * 3) / seg) + j * 1.3);
      const r = 0.98 * pt.y * wob;
      pos.push(Math.cos(a) * r, y - (j === 1 ? 0.12 * (1 + streak) : 0), Math.sin(a) * r);
      c.copy(dark).lerp(light, Math.pow(t, 0.9) * 0.85 + 0.1);
      c.multiplyScalar(0.88 + 0.12 * streak);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let k = 0; k < seg; k++) {
      const a0 = j * (seg + 1) + k;
      const b0 = a0 + seg + 1;
      idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // soften: bend normals towards the trunk axis so it shades as one form
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), 0.35, p.getZ(i)).normalize();
    v.lerp(new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i)), 0.5).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  b.addGeometry(g, mat(0, 0, 0));
  return b.toGeometry();
}

/** A drooping palm frond: V-folded leaf blade on an arched rachis, double sided. */
function frond(b, base, yaw, length, lift, droop, width, colBase, colTip, lo = false) {
  const N = lo ? 3 : 7;
  const dir = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
  const up = new THREE.Vector3(0, 1, 0);
  const spine = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    spine.push(base.clone().addScaledVector(dir, length * t * 0.9).addScaledVector(up, length * (lift * t - droop * t * t)));
  }
  const cb = C(colBase);
  const ct = C(colTip);
  const rachis = C('#b3a64e');
  const pos = [];
  const nor = [];
  const col = [];
  const idx = [];
  const tan = new THREE.Vector3();
  const side = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const pushV = (p, n, c) => {
    pos.push(p.x, p.y, p.z);
    nor.push(n.x, n.y, n.z);
    col.push(c.r, c.g, c.b);
  };
  const leaf = new THREE.Color();
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    tan.subVectors(spine[Math.min(N, i + 1)], spine[Math.max(0, i - 1)]).normalize();
    side.crossVectors(tan, up).normalize();
    nrm.crossVectors(side, tan).normalize();
    // leaflets: widest in the middle, jagged edge
    let w = width * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + t * 1.02)), 0.6) * (i % 2 ? 1 : 0.78);
    if (i === 0) w *= 0.3;
    const fold = w * 0.45; // leaflets hang below the rachis
    leaf.copy(cb).lerp(ct, t);
    const P = spine[i];
    const L = P.clone().addScaledVector(side, w).addScaledVector(nrm, -fold);
    const R = P.clone().addScaledVector(side, -w).addScaledVector(nrm, -fold);
    const nL = nrm.clone().addScaledVector(side, 0.6).normalize();
    const nR = nrm.clone().addScaledVector(side, -0.6).normalize();
    pushV(L, nL, leaf);
    pushV(P, nrm, rachis.clone().lerp(leaf, 0.5));
    pushV(R, nR, leaf);
  }
  for (let i = 0; i < N; i++) {
    const a = i * 3;
    const n = a + 3;
    idx.push(a, n, a + 1, a + 1, n, n + 1); // left half
    idx.push(a + 1, n + 1, a + 2, a + 2, n + 1, n + 2); // right half
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  b.addGeometry(g, mat(0, 0, 0));
  // back faces (the vegetation material is single sided)
  const back = g.clone();
  const bi = back.index.array;
  for (let i = 0; i < bi.length; i += 3) [bi[i + 1], bi[i + 2]] = [bi[i + 2], bi[i + 1]];
  const bn = back.attributes.normal;
  for (let i = 0; i < bn.count; i++) bn.setXYZ(i, -bn.getX(i), -bn.getY(i), -bn.getZ(i));
  b.addGeometry(back, mat(0, 0, 0));
}

function palmTree(lo = false) {
  const b = new GeoBuilder();
  const H = 7.4;
  const lean = 0.85;
  const pts = [];
  const rings = lo ? 6 : 12;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    pts.push(new THREE.Vector3(lean * Math.pow(t, 1.7), H * t, 0));
  }
  // flared base, ringed bark
  b.addGeometry(tube(pts, 0.25, 0.17, lo ? 5 : 7, '#8a6a4a', '#6f5238', 1), mat(0, 0, 0));
  b.addGeometry(new THREE.CylinderGeometry(0.25, 0.36, 0.5, 7), mat(0, 0.1, 0), C('#6f5238'));
  const top = pts[pts.length - 1];
  // crown shaft + coconuts (too small to see from the far distance)
  b.addGeometry(new THREE.CylinderGeometry(0.2, 0.26, 0.7, 7), mat(top.x, top.y - 0.1, 0), C('#5f6b2a'));
  for (let k = 0; k < (lo ? 0 : 4); k++) {
    const a = (k / 4) * Math.PI * 2 + 0.4;
    b.addGeometry(new THREE.IcosahedronGeometry(0.15, 0), mat(top.x + Math.cos(a) * 0.28, top.y - 0.35 - (k % 2) * 0.08, Math.sin(a) * 0.28), C(k % 2 ? '#7a6a24' : '#5a6a22'));
  }
  const crown = new THREE.Vector3(top.x, top.y + 0.15, 0);
  // drooping outer fronds
  const n = lo ? 8 : 10;
  for (let k = 0; k < n; k++) {
    const yaw = (k / n) * Math.PI * 2 + (k % 2) * 0.18;
    const len = 3.3 + (k % 3) * 0.3;
    frond(b, crown, yaw, len, 0.62, 1.05 + (k % 2) * 0.2, 0.5, k % 2 ? '#2e6a2a' : '#356f2c', k % 2 ? '#8fbf4f' : '#7db246', lo);
  }
  // young fronds reaching up from the centre
  for (let k = 0; k < (lo ? 0 : 3); k++) {
    frond(b, crown, (k / 3) * Math.PI * 2 + 0.5, 2.2, 1.2, 0.75, 0.36, '#4a8a34', '#a4cc5a', lo);
  }
  return b.toGeometry();
}

/**
 * A palm in a terracotta pot (a shop's doorway, Braga's cafes): a tapered pot
 * with a rim, soil, and a sheaf of young fronds arching out, about 1.6 m tall.
 */
export function pottedPalmGeometry() {
  const b = new GeoBuilder();
  const prof = [[0, 0], [0.2, 0], [0.24, 0.05], [0.3, 0.5], [0.34, 0.52], [0.34, 0.58], [0.29, 0.58], [0, 0.56]].map(([x, y]) => new THREE.Vector2(x, y));
  b.addGeometry(new THREE.LatheGeometry(prof, 14), mat(0, 0, 0), C('#a85a3a'));
  b.addGeometry(new THREE.CylinderGeometry(0.28, 0.28, 0.02, 12), mat(0, 0.55, 0), C('#3a2a1e'));
  const crown = new THREE.Vector3(0, 0.62, 0);
  for (let k = 0; k < 9; k++) {
    const yaw = (k / 9) * Math.PI * 2 + (k % 2) * 0.3;
    frond(b, crown, yaw, 0.9 + (k % 3) * 0.18, 1.0 + (k % 2) * 0.35, 0.7, 0.2, '#2f6a2c', '#86b84c', false);
  }
  return b.toGeometry();
}

/** Bougainvillea shrub: a painted leafy mound with clumps of magenta bracts. */
function bushGeometry(lo = false) {
  const b = new GeoBuilder();
  // a clipped median shrub: overlapping leafy lobes, dark inside, the
  // sunlit tops a lighter green, a little irregular so a row doesn't repeat
  const leaves = canopy(
    [
      [0, 0.48, 0, 0.6],
      [0.48, 0.36, 0.18, 0.44],
      [-0.5, 0.38, -0.12, 0.46],
      [0.08, 0.4, 0.48, 0.4],
      [-0.12, 0.34, -0.5, 0.4],
      [0.3, 0.62, -0.2, 0.34],
    ],
    { top: '#79ad4a', bottom: '#24502a', seed: 21, amount: 0.24, bend: 0.75, detail: lo ? 0 : 1 }
  );
  leaves.scale(1, 0.82, 1);
  b.addGeometry(leaves, mat(0, 0, 0));
  if (!lo) {
    // fresh growth: small yellow-green tufts on the sunny upper surface
    const rnd = mulberry32(99);
    const greens = ['#9cc457', '#8dbb4c', '#a9cf63'];
    const p = leaves.attributes.position;
    const n = leaves.attributes.normal;
    let placed = 0;
    for (let tries = 0; tries < 400 && placed < 7; tries++) {
      const i = Math.floor(rnd() * p.count);
      if (n.getY(i) < 0.35 || p.getY(i) < 0.4) continue;
      const s2 = 0.16 + rnd() * 0.1;
      const x = p.getX(i) + n.getX(i) * s2 * 0.3;
      const y = p.getY(i) + n.getY(i) * s2 * 0.3;
      const z = p.getZ(i) + n.getZ(i) * s2 * 0.3;
      b.addGeometry(lumpy(1, 0, placed * 3.1, 0.35), mat(x, y, z, s2, s2 * 0.7, s2), C(greens[placed % greens.length]));
      placed++;
    }
  }
  return b.toGeometry();
}

/**
 * Deodar (Cedrus deodara), the Himalayan cedar of the Manali hills, in
 * winter: a tall narrow cone of flat tiers of foliage on a straight trunk,
 * each tier drooping at its rim, the leader nodding at the top; snow lying
 * along the top of every tier, the dark blue-green showing beneath and at
 * the tips. (Fir and spruce grow among them, darker and narrower: `narrow`.)
 */
function deodarTree(lo = false, { H = 18, R = 3.7, tiers = 11, seed = 5, narrow = 1 } = {}) {
  const b = new GeoBuilder();
  const rnd = mulberry32(seed * 131 + (lo ? 7 : 0));
  // the trunk: straight, dark grey-brown, from below the ground (it stands on slopes)
  b.addGeometry(tube([new THREE.Vector3(0, -1.4, 0), new THREE.Vector3(0, H * 0.5, 0), new THREE.Vector3(0.05, H * 0.97, 0)], 0.46, 0.07, lo ? 5 : 7, '#4a3a2f', '#3b2f27'), mat(0, 0, 0));
  const n = lo ? 7 : 12;
  const T = lo ? Math.max(5, Math.round(tiers * 0.55)) : tiers;
  const green = C('#1c3226');
  const tip = C('#2f4c38');
  const snow = C('#eef2f6');
  const shade = C('#b7c3d0');
  const c = new THREE.Color();
  for (let t = 0; t < T; t++) {
    const f = t / (T - 1);
    const y = 2.1 + (H - 2.8) * Math.pow(f, 0.88);
    const r = (R * Math.pow(1 - f, 0.8) * (0.88 + rnd() * 0.24) + 0.35) * narrow * (lo ? 1.08 : 1);
    const thick = (0.6 + 0.6 * (1 - f)) * (lo ? 1.3 : 1);
    const droop = (0.55 + 0.7 * (1 - f)) * (0.8 + rnd() * 0.4);
    const turn = rnd() * Math.PI * 2;
    const pos = [];
    const col = [];
    const idx = [];
    // three rings: the top at the trunk, the rim (lobed, drooping), the underside back at the trunk
    const rings = [
      [0.25, y + thick * 0.55, 'top'],
      [1, y - droop, 'rim'],
      [0.22, y - thick * 0.45, 'under'],
    ];
    // (branches in lobes round the tier: long ones droop further)
    const wob = [];
    for (let k = 0; k < n; k++) wob.push(k % 2 ? 0.7 + rnd() * 0.2 : 0.95 + rnd() * 0.3);
    // snow lies in clumps, the green between (more of it lower down, where the tiers shelter)
    const clump = [];
    for (let k = 0; k < n; k++) clump.push(rnd() < 0.62 - 0.25 * (1 - f));
    for (const [rr, yy, kind] of rings) {
      for (let k = 0; k <= n; k++) {
        const a = turn + (k / n) * Math.PI * 2;
        const w = kind === 'rim' ? wob[k % n] : 1;
        const rad = kind === 'rim' ? r * w : rr;
        pos.push(Math.cos(a) * rad, yy - (kind === 'rim' ? (w - 0.85) * 0.9 : 0), Math.sin(a) * rad);
        if (kind === 'top') c.copy(clump[k % n] ? snow : tip).lerp(shade, rnd() * 0.2);
        else if (kind === 'rim') c.copy(green).lerp(snow, clump[k % n] && w > 0.9 ? 0.45 + rnd() * 0.3 : rnd() * 0.12);
        else c.copy(green);
        col.push(c.r, c.g, c.b);
      }
    }
    const row = n + 1;
    for (let k = 0; k < n; k++) {
      // top surface: trunk ring -> rim; underside: rim -> trunk ring below
      idx.push(k, row + k, k + 1, k + 1, row + k, row + k + 1);
      idx.push(row + k, 2 * row + k, row + k + 1, row + k + 1, 2 * row + k, 2 * row + k + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    b.addGeometry(g, mat(0, 0, 0));
  }
  // the leader, nodding over at the top
  if (!lo) b.addGeometry(tube([new THREE.Vector3(0, H * 0.94, 0), new THREE.Vector3(0.25, H + 0.6, 0.1), new THREE.Vector3(0.7, H + 0.9, 0.2)], 0.12, 0.03, 4, '#2c4434', '#2c4434'), mat(0, 0, 0));
  return b.toGeometry();
}

/**
 * A broadleaf tree in winter (walnut, horse chestnut, birch along the
 * Manali-Leh road): bare, grey-brown branches forking up and out, a line of
 * snow along the top of the big ones.
 */
function bareTree(lo = false, seed = 9) {
  const b = new GeoBuilder();
  const rnd = mulberry32(seed * 97);
  const H = 7.5;
  const bark = '#5e5249';
  const barkB = '#4d433b';
  b.addGeometry(tube([new THREE.Vector3(0, -1.2, 0), new THREE.Vector3(0.1, H * 0.45, 0.05), new THREE.Vector3(0, H * 0.62, 0)], 0.34, 0.2, lo ? 5 : 7, bark, barkB), mat(0, 0, 0));
  const limbs = lo ? 4 : 6;
  for (let k = 0; k < limbs; k++) {
    const a = (k / limbs) * Math.PI * 2 + rnd() * 0.6;
    const y0 = H * (0.45 + rnd() * 0.2);
    const len = 3.2 + rnd() * 2.2;
    const up = 2.4 + rnd() * 2.2;
    const p0 = new THREE.Vector3(0, y0, 0);
    const p1 = new THREE.Vector3(Math.cos(a) * len * 0.5, y0 + up * 0.6, Math.sin(a) * len * 0.5);
    const p2 = new THREE.Vector3(Math.cos(a) * len, y0 + up, Math.sin(a) * len);
    b.addGeometry(tube(lo ? [p0, p2] : [p0, p1, p2], 0.16, 0.05, lo ? 3 : 5, bark, barkB), mat(0, 0, 0));
    if (lo) continue;
    // twigs off each limb, and snow along the limb's top
    for (let q = 0; q < 3; q++) {
      const t = 0.4 + q * 0.22;
      const s0 = new THREE.Vector3().lerpVectors(p1, p2, t - 0.2);
      const da = a + (rnd() - 0.5) * 1.6;
      const tl = 1 + rnd() * 1.4;
      const s1 = new THREE.Vector3(s0.x + Math.cos(da) * tl, s0.y + 0.7 + rnd() * 1.2, s0.z + Math.sin(da) * tl);
      b.addGeometry(tube([s0, s1], 0.05, 0.015, 3, barkB, barkB), mat(0, 0, 0));
    }
    const sn = [p0.clone().lerp(p1, 0.3), p1, p2.clone().lerp(p1, 0.15)].map((v) => v.add(new THREE.Vector3(0, 0.1, 0)));
    b.addGeometry(tube(sn, 0.09, 0.04, 3, '#eef1f5', '#e3e8ee'), mat(0, 0, 0));
  }
  return b.toGeometry();
}

/** Trees whose shadows can land on screen are all within this of the camera. */
const SHADOW_NEAR = 160;
/** Re-pick the trees once the camera has moved this far (m) or turned this much (cos). */
const REPICK_MOVE = 1.5;
const REPICK_TURN = Math.cos(0.04);
/** View-frustum slack, as a share of the distance, so a turn between re-picks shows no gap. */
const MARGIN = 0.07;

/**
 * One kind of tree, drawn as three InstancedMeshes: full detail within
 * world.lodNear of the camera, low-poly out to SHADOW_NEAR (still casting
 * shadows), and low-poly without shadows beyond that.
 * Trees had been over half of all triangles drawn, shadow map included, and
 * most of them were far away, behind the camera or lost in the fog. pick()
 * refills the three meshes with just the trees that are in view (and not
 * fogged out) or inside the shadow map's box, so every kind costs three draw
 * calls (two in the shadow pass) however big the city is.
 */
class Grove {
  /** geoFar: what the trees past SHADOW_NEAR are drawn as (phones: farTree), else geoLo. */
  constructor(items, geo, geoLo, material, castShadow, group, geoFar = null) {
    const n = items.length;
    this.n = n;
    this.matrices = new Float32Array(n * 16);
    this.colors = new Float32Array(n * 3);
    this.spheres = [];
    geo.computeBoundingSphere();
    const local = geo.boundingSphere;
    // the crown's solid core (local): the camera inside it (an auto followed
    // along a footpath under a low tree) sees no leaves over the lens; passing
    // under a high crown, or beside a wide one, the tree stays
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const H = bb.max.y;
    const coreR = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * 0.28;
    this.core = new Float32Array(n * 4); // x, z, r² per tree
    this.coreY = new Float32Array(n * 2); // the core's bottom and top
    this.meshes = [geo, geoLo, geoFar || geoLo].map((g, i) => {
      const im = new THREE.InstancedMesh(g, material, n);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
      im.count = 0;
      im.visible = false;
      im.frustumCulled = false; // pick() culls tree by tree
      im.castShadow = castShadow && i < 2;
      im.customDepthMaterial = INSTANCED_DEPTH;
      im.receiveShadow = true;
      group.add(im);
      return im;
    });
    const e = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const q = new THREE.Quaternion();
    items.forEach(({ matrix, color }, k) => {
      matrix.toArray(this.matrices, k * 16);
      color.toArray(this.colors, k * 3);
      this.spheres.push(local.clone().applyMatrix4(matrix));
      matrix.decompose(e, q, sc);
      const r = coreR * sc.x;
      this.core[k * 4] = e.x;
      this.core[k * 4 + 1] = e.z;
      this.core[k * 4 + 2] = r * r;
      this.coreY[k * 2] = e.y + H * 0.55 * sc.y;
      this.coreY[k * 2 + 1] = e.y + H * 0.92 * sc.y;
    });
    this.castShadow = castShadow;
  }

  /** Every tree in the plainest level, for one drawing from above (cityAmbient.js); pick() sets it back. */
  fillAll() {
    const im = this.meshes[2];
    im.count = this.n;
    im.visible = this.n > 0;
    im.instanceMatrix.array.set(this.matrices);
    im.instanceMatrix.clearUpdateRanges();
    im.instanceMatrix.needsUpdate = true;
    _lastCam.set(1e9, 0, 0);
  }

  pick(cam, view, shadow, fogCut, lodNear, fwd) {
    const counts = [0, 0, 0];
    for (let k = 0; k < this.n; k++) {
      const s = this.spheres[k];
      const c = s.center;
      const d = c.distanceTo(cam) - s.radius;
      // the camera inside a tree's crown (following an auto along the footpath): no leaves over the lens
      if (d < 0) {
        const dx = cam.x - this.core[k * 4];
        const dz = cam.z - this.core[k * 4 + 1];
        if (dx * dx + dz * dz < this.core[k * 4 + 2] && cam.y > this.coreY[k * 2] && cam.y < this.coreY[k * 2 + 1]) continue;
      }
      const depth = (c.x - cam.x) * fwd.x + (c.y - cam.y) * fwd.y + (c.z - cam.z) * fwd.z - s.radius;
      _s.center.copy(c);
      _s.radius = s.radius + MARGIN * Math.max(0, d) + 1;
      const inView = depth < fogCut && view.intersectsSphere(_s);
      const inShadow = this.castShadow && d < SHADOW_NEAR && shadow.intersectsSphere(s);
      if (!inView && !inShadow) continue;
      const level = d < lodNear ? 0 : d < SHADOW_NEAR ? 1 : 2;
      const im = this.meshes[level];
      const i = counts[level]++;
      // copied by hand: subarray() views would be garbage, thousands a re-pick
      const m = im.instanceMatrix.array;
      for (let j = 0; j < 16; j++) m[i * 16 + j] = this.matrices[k * 16 + j];
      const col = im.instanceColor.array;
      for (let j = 0; j < 3; j++) col[i * 3 + j] = this.colors[k * 3 + j];
    }
    this.meshes.forEach((im, level) => {
      im.count = counts[level];
      im.visible = im.count > 0; // an empty instanced draw still costs a call
      if (!im.count) return;
      im.instanceMatrix.clearUpdateRanges();
      im.instanceMatrix.addUpdateRange(0, im.count * 16);
      im.instanceMatrix.needsUpdate = true;
      im.instanceColor.clearUpdateRanges();
      im.instanceColor.addUpdateRange(0, im.count * 3);
      im.instanceColor.needsUpdate = true;
    });
  }
}

const _s = new THREE.Sphere();
const _view = new THREE.Frustum();
const _pm = new THREE.Matrix4();
const _cam = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _lastCam = new THREE.Vector3();
const _lastFwd = new THREE.Vector3();
const LENS = [0, 5, 8, 9]; // projection matrix elements: x/y scale and view offset

/**
 * Plants every tree and hedge (instanced; see Grove for how they are culled).
 */
export function buildVegetation(world) {
  const { track, occ } = world;
  const rnd = mulberry32(4242);
  const lists = { round: [], peepal: [], ashoka: [], palm: [], bush: [], almond: [], rain: [], cone: [], avenue: [], deodar: [], fir: [], bare: [], trembesi: [], trembesiLean: [], slim: [], gum: [] };
  // (layout.env.treeScale: Lutyens' Delhi's neem and jamun are old and huge)
  const grow = track.layout.env?.treeScale ?? 1;
  const fr = {};
  // (tx, tz: along the road here, the way to move it if it has to give way to a lamp post)
  const add = (type, x, z, s = 1, y = 0) => lists[type].push({ x, y, z, s: s * (0.85 + rnd() * 0.3) * (type === 'bush' ? 1 : grow), r: rnd() * Math.PI * 2, t: rnd(), tx: fr.tx ?? 1, tz: fr.tz ?? 0 });
  const N = track.N;
  // Delhi's avenue trees by neighbourhood: [species, share] (Lutyens' neem,
  // jamun and arjun are 'round', the great spreading ones 'peepal')
  const DELHI_TREES = {
    lutyens: [['round', 0.6], ['peepal', 1]],
    protest: [['round', 0.5], ['peepal', 1]],
    govt: [['round', 0.55], ['ashoka', 0.75], ['peepal', 1]],
    rajpath: [['round', 0.75], ['ashoka', 1]],
    hexagon: [['round', 0.7], ['peepal', 1]],
    cpOuter: [['ashoka', 0.5], ['peepal', 0.8], ['round', 1]],
    cpInner: [['ashoka', 0.4], ['peepal', 1]],
    cpEdge: [['round', 0.5], ['ashoka', 1]],
    fortGreen: [['round', 0.5], ['peepal', 0.75], ['palm', 1]],
    parliament: [['round', 0.5], ['ashoka', 1]],
    // Connaught Place at 1:1 (the drive): big old neem, jamun and peepal along the Outer Circle
    cpcOuter: [['peepal', 0.4], ['round', 1]],
    cpcRadial: [['round', 0.8], ['peepal', 1]],
  };
  // South Mumbai's streets off Marine Drive (Marine Drive's own trees, where
  // the drives pass each: world/mumbai.js): rain trees, gulmohar and the odd
  // palm both sides of Veer Nariman Road (the drive, 2:12-2:40), none in its
  // walled median
  const MUMBAI_TREES = {
    vnRoad: [['rain', 0.6], ['round', 0.92], ['palm', 1]],
    oval: [['rain', 0.5], ['round', 1]],
    madameCama: [['rain', 0.35], ['round', 0.75], ['palm', 1]],
  };
  const pickTree = (mix) => {
    const t = rnd();
    return mix.find(([, p]) => t < p)[0];
  };
  const metro = track.layout.metro;
  const metroS0 = metro ? track.cpS[metro.from[0]] + metro.from[1] : 0;
  const metroS1 = metro ? track.cpS[metro.to[0]] + metro.to[1] : 0;
  const bounds = track.layout.cityBounds;
  const twinLap = !!track.layout.twin;
  const lapNear = {};
  const onLap = (x, z) => {
    world.trackGrid ||= new TrackGrid(track);
    const hit = world.trackGrid.nearest(x, z, lapNear);
    return !!hit && hit.dist < track.hwAt(hit.i) + 1.2;
  };

  // (a mountain road: no footpath trees nor medians; its forest is world/manali.js's.
  // Bandung's, Bangkok's, Gurugram's and Delhi's streets: the map's trees and their own rows, world/bandung.js, bangkokStreet.js, gurugramStreet.js)
  const mountainRoad = track.layout.road === 'mountain';
  const plain = planned(track.layout); // (Gurugram's and Delhi's: the plain's own trees, no palms, no cones)
  const delhi = plain && !track.layout.gurugram; // (hers have hardly an ashoka: neem, jamun, arjun, peepal)
  const ownTrees = !!(track.layout.bandung || track.layout.bangkok || plain);
  for (let s = 0; !mountainRoad && !ownTrees && s < track.length; s += 1) {
    const i = track.indexAt(s);
    if (track.elevated[i]) continue;
    track.frameAt(s, fr);
    const zn = track.zones[track.zoneIndex[i]];
    const zone = zn.kind || zn.name;
    const P = (d) => [fr.x + fr.rx * d, fr.z + fr.rz * d];
    const free = (x, z) => occ.get(x, z) < 2;
    const k = Math.round(s);
    // footpath trees (between lamp posts)
    // (Delhi: Lutyens' avenues are lined with neem and jamun every few metres)
    const spacing = { bazaar: 34, greenbelt: 10, expressway: 12, lutyens: 11, protest: 13, govt: 13, rajpath: 10, hexagon: 12, fortGreen: 12, oldDelhi: 40, paharganj: 40, cpOuter: 22, cpInner: 26, cpEdge: 18, station: 30, parliament: 14, cpcOuter: 13, cpcRadial: 17, cpcInner: 100000, mdTurn: 100000, mdSB: 100000, mdNB: 100000, vnRoad: 15, oval: 19, madameCama: 17, hft: 100000, cmh: 100000, double: 100000 }[zone] || 16;
    // (none beside an underpass's cutting where its wall tops have a railing or a hedge, not trees)
    if (k % spacing === 8 && !track.underpasses?.some((u) => u.tops && track.inRange(s, u.s0 - 6, u.s1 + 6))) {
      const [x, z] = P(-(CROSS.walkEnd - 1.0));
      // (a lap doubling back on itself: a footpath tree round one of its hairpins
      // can land on the road coming out of it; other tracks keep their old trees)
      if (twinLap && (onLap(x, z) || onLap(...P(CROSS.walkEnd - 1.0)))) continue;
      const kind =
        zone === 'golf' || zone === 'cyber' || zone === 'aerocity' || zone === 'expressway'
          ? rnd() < 0.5 ? 'ashoka' : 'round'
          : zone === 'greenbelt' ? (rnd() < 0.25 ? 'peepal' : 'round')
          : DELHI_TREES[zone] ? pickTree(DELHI_TREES[zone])
          : MUMBAI_TREES[zone] ? pickTree(MUMBAI_TREES[zone]) : 'round';
      // (the Oval Maidan's side: its palms stand inside its railing, world/mumbai.js)
      if (free(x, z) && zone !== 'oval') add(kind, x, z, zone === 'bazaar' ? 1.1 : 1);
      if (track.divided[i]) {
        // (not Marine Drive's sea side: its promenade is open to the sea)
        const [x2, z2] = P(CROSS.farWalkEnd - 1.0);
        if (free(x2, z2) && !track.medianFence?.[i]) add(MUMBAI_TREES[zone] ? pickTree(MUMBAI_TREES[zone]) : rnd() < 0.5 ? 'ashoka' : 'round', x2, z2);
      } else if (track.exD?.[i]) {
        // (beside the expressway: no solid row of trunks in the way of crossing to it; its verge has its own trees)
      } else if (track.twin?.[i]) {
        // (the lap's other leg is over there, across the median: its own footpath has its trees)
      } else if ((zone !== 'bazaar' && zone !== 'oldDelhi' && zone !== 'paharganj') || k % 68 === 42) {
        const [x2, z2] = P(CROSS.walkEnd - 1.0);
        if (free(x2, z2)) add(DELHI_TREES[zone] ? pickTree(DELHI_TREES[zone]) : MUMBAI_TREES[zone] ? pickTree(MUMBAI_TREES[zone]) : 'round', x2, z2, 1.05);
      }
    }
    // median planting (not where the median has a fence: Marine Drive's)
    if (track.divided[i] && !track.medianFence?.[i] && !track.medianBare?.[i]) {
      // (a walled median, Veer Nariman Road's: a hedge close along its top)
      const walled = track.medianWall?.[i];
      if (k % (walled ? 2 : 3) === 0) {
        const [x, z] = P(CROSS.medianCentre + (rnd() - 0.5) * (walled ? 0.6 : 1.2));
        // (an opening in it, and the way back across at its end, are kept clear)
        if (occ.get(x, z) < 2 && !track.medianClear?.[i]) add('bush', x, z, walled ? 1.05 : 0.9, walled ? MEDIAN_WALL_H - 0.15 : 0);
      }
      // (Madame Cama Road's: a clipped cone every 15 m or so among the shrubs)
      if (track.medianCones?.[i] && k % 15 === 7 && !track.medianClear?.[i]) {
        const [x, z] = P(CROSS.medianCentre);
        if (occ.get(x, z) < 2) add('cone', x, z, 0.95 / grow, track.medianKerbH?.[i] ?? 0);
      }
      const underMetro = !!metro && track.inRange(s, metroS0 - 10, metroS1 + 10);
      // (a tree every so often, with room between to cross a two-way road's median)
      if (!underMetro && k % 44 === 11 && !track.medianClear?.[i] && !MUMBAI_TREES[zone]) {
        const [x, z] = P(CROSS.medianCentre);
        add(zone === 'cyber' || zone === 'aerocity' ? 'palm' : 'ashoka', x, z, 1.1);
      }
    }
  }

  // requested specimen trees (peepal next to temples)
  for (const r of world.treeRequests || []) {
    if (wetAt(world, r.x, r.z)) continue; // (nothing grows in a pond)
    const type = delhi && r.type === 'ashoka' ? 'round' : r.type;
    add(type, r.x, r.z, r.s || 1, r.y || 0);
    const it = lists[type][lists[type].length - 1];
    // a tree asked for inside a plot on purpose (a bungalow's lawn) may stand there
    if (r.lawn) it.lawn = true;
    if (r.sure) it.sure = true; // (its crown against the monument it stands by, as the real one's is)
    // (one planted facing a way: an avenue's, its crown out over the road)
    if (r.r !== undefined) it.r = r.r;
    // (the way along its street, to make room for a lamp post or a building's wall)
    if (r.tx !== undefined) [it.tx, it.tz] = [r.tx, r.tz];
  }

  // parks & gaps between buildings (env.gapTrees: how many; CP's open ground is lawns and paving, not woods)
  const gapShare = track.layout.env?.gapTrees ?? 0.42;
  for (let z = bounds.minZ; z < bounds.maxZ; z += 11) {
    for (let x = bounds.minX; x < bounds.maxX; x += 11) {
      if (rnd() > gapShare) continue;
      const px = x + (rnd() - 0.5) * 8;
      const pz = z + (rnd() - 0.5) * 8;
      if (occ.get(px, pz) !== 0) continue;
      if (occ.get(px + 2.5, pz) !== 0 || occ.get(px - 2.5, pz) !== 0 || occ.get(px, pz + 2.5) !== 0 || occ.get(px, pz - 2.5) !== 0) continue;
      const t = rnd();
      // (Gurugram's: neem and peepal, an ashoka here and there; no palms)
      add(track.layout.gurugram ? (t < 0.66 ? 'round' : t < 0.74 ? 'ashoka' : 'peepal') : plain ? (t < 0.72 ? 'round' : t < 0.9 ? 'peepal' : 'rain') : t < 0.62 ? 'round' : t < 0.82 ? 'ashoka' : t < 0.9 ? 'peepal' : 'palm', px, pz, 0.9 + rnd() * 0.5);
      occ.markCircle(px, pz, 2.5, 4);
    }
  }

  // (Gurugram's, on a phone: the leaves' colour below, short of green, is on the trunks too. Theirs is
  // greener for it, and comes out the grey-brown of bark: at the usual one they stood there maroon)
  const [B0, B1, B2] = world.lite && plain ? ['#6c725c', '#787f65', '#646956'] : [];
  const geos = { round: roundTree(false, B0), peepal: peepalTree(false, B1), ashoka: ashokaTree(false, B2), palm: palmTree(), bush: bushGeometry(), almond: almondTree(), rain: rainTree(), cone: coneShrub() };
  const geosFar = {}; // (phones only: farTree, made as a kind is first planted)
  const geosLo = { round: roundTree(true, B0), peepal: peepalTree(true, B1), ashoka: ashokaTree(true, B2), palm: palmTree(true), bush: bushGeometry(true), almond: almondTree(true), rain: rainTree(true), cone: coneShrub(true) };
  // (the avenue's trees only where a city plants them: Bengaluru's)
  if (lists.avenue.length) {
    geos.avenue = avenueTree();
    geosLo.avenue = avenueTree(true);
  }
  // (the mountain's: Manali's deodars, firs among them, and the bare broadleaves of winter)
  if (lists.deodar.length) {
    geos.deodar = deodarTree();
    geosLo.deodar = deodarTree(true);
  }
  if (lists.fir.length) {
    geos.fir = deodarTree(false, { H: 15, R: 2.6, tiers: 13, seed: 9, narrow: 0.85 });
    geosLo.fir = deodarTree(true, { H: 15, R: 2.6, tiers: 13, seed: 9, narrow: 0.85 });
  }
  if (lists.bare.length) {
    geos.bare = bareTree();
    geosLo.bare = bareTree(true);
  }
  // (Bandung's rain trees, drawn for realism: leaf cards, their own material)
  // (the high-quality build's: the jacaranda's real trunk and fronds, world.hq; the far ones the
  // drawn tree in the same atlas)
  const bdg = world.hq || null;
  if (lists.trembesi.length) {
    geos.trembesi = trembesiTree(false, 21, 0, bdg);
    geosLo.trembesi = trembesiTree(true, 21, 0, bdg);
  }
  if (lists.trembesiLean.length) {
    geos.trembesiLean = trembesiTree(false, 33, TREMBESI_LEAN.off, bdg);
    geosLo.trembesiLean = trembesiTree(true, 33, TREMBESI_LEAN.off, bdg);
  }
  if (lists.slim.length) {
    geos.slim = kerbTree(false, bdg);
    geosLo.slim = kerbTree(true, bdg);
  }
  // (the highways' rows of eucalyptus: Gurugram's)
  if (lists.gum.length) {
    geos.gum = gumTree(false);
    geosLo.gum = gumTree(true);
  }
  // where a tree's crown is: over its trunk, or (an avenue's) out over the road
  // (the leaning kinds: their crown out over the road, LEANS[type].off from the trunk)
  const LEANS = { avenue: AVENUE, trembesiLean: TREMBESI_LEAN, slim: SLIM };
  const crownAt = (type, it) => (LEANS[type] ? [it.x + Math.cos(it.r) * LEANS[type].off * it.s, it.z - Math.sin(it.r) * LEANS[type].off * it.s] : [it.x, it.z]);

  // Only the trunk spot was checked above, but a canopy spreads 2-3 m: a
  // footpath tree beside a building (value 3 in the occupancy grid) would
  // grow straight through its wall or overhang.
  const hitsBuilding = (x, z, r) => {
    for (let dz = -r; dz <= r; dz += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (dx * dx + dz * dz <= r * r && occ.get(x + dx, z + dz) === 3) return true;
      }
    }
    return false;
  };
  // nor stand where an auto over on the far carriageway is eased back across (corridor.js)
  const nearest = {};
  const inFunnel = (x, z) => {
    if (!track.medianClear) return false;
    world.trackGrid ||= new TrackGrid(track);
    const hit = world.trackGrid.nearest(x, z, nearest);
    return !!hit && hit.d > 0 && hit.d < CROSS.oppStart && !!track.medianClear[hit.i];
  };
  // (the occupancy grid lets a tree onto the road band, 1, for the footpath's
  // own: a tree moved out of a lamp post's way must not land on a carriageway,
  // this one or another stretch of the lap that comes close at a corner)
  const onCarriageway = (x, z) => {
    world.trackGrid ||= new TrackGrid(track);
    const hit = world.trackGrid.nearest(x, z, nearest);
    return !!hit && hit.dist < track.hwAt(hit.i) + 1;
  };
  // No crown grows into a building (world.buildMask: the buildings' own
  // outlines, Mumbai's; a margin for their balconies and fins): a tree with
  // too little room is a smaller one of its kind, as a tree by a wall grows,
  // or a smaller kind (a rain tree's place, a gulmohar's), or moves a little
  // along its street, or isn't planted
  if (world.buildMask) {
    const m = world.buildMask;
    const MARGIN = 1.4;
    const crownR = {};
    for (const [type, g] of Object.entries(geos)) {
      g.computeBoundingBox();
      const bb = g.boundingBox;
      crownR[type] = LEANS[type] ? LEANS[type].r : Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z);
    }
    const LOOK = 13;
    // m from (x, z) to the nearest building cell, up to LOOK
    const room = (x, z) => {
      let best = LOOK;
      for (let dz = -LOOK; dz <= LOOK; dz += 1) {
        if (Math.abs(dz) >= best) continue;
        for (let dx = -LOOK; dx <= LOOK; dx += 1) {
          if (Math.abs(dx) >= best) continue;
          if (m.get(x + dx, z + dz) !== 1) continue;
          const d = Math.max(0, Math.hypot(dx, dz) - 0.5);
          if (d < best) best = d;
        }
      }
      return best;
    };
    const fits = (type, s, r) => crownR[type] * s + MARGIN <= r;
    const SMALLER = { rain: 'round', peepal: 'round', almond: 'round', round: delhi ? null : 'ashoka', palm: null, ashoka: null, cone: null, avenue: null, trembesi: null, trembesiLean: null, slim: null, gum: null };
    for (const [type, list] of Object.entries(lists)) {
      if (type === 'bush' || !geos[type]) continue;
      lists[type] = list.filter((it) => {
        let r = room(...crownAt(type, it));
        if (fits(type, it.s, r)) return true;
        const k = (r - MARGIN) / (crownR[type] * it.s);
        if (k >= (delhi ? 0.5 : 0.62)) {
          it.s *= k;
          return true;
        }
        const small = SMALLER[type];
        if (small && fits(small, Math.min(it.s, 1), r)) {
          lists[small].push({ ...it, s: Math.min(it.s, 1) });
          return false;
        }
        for (const off of [3, -3, 6, -6]) {
          const x = it.x + it.tx * off;
          const z = it.z + it.tz * off;
          if (occ.get(x, z) >= 2 && !it.lawn) continue;
          r = room(...crownAt(type, { ...it, x, z }));
          if (fits(type, it.s * 0.8, r)) {
            it.x = x;
            it.z = z;
            it.s *= 0.8;
            return true;
          }
        }
        return false;
      });
    }
  }

  // No trunk stands on the race's carriageway or its kerb line: one the map or a kerb's
  // offset put there (on the inside of a tight bend an offset from one stretch of road
  // lands on the next: Bandung's Braga-Lembong corner, the user's screenshot, 2026-12-04)
  // steps back onto the footpath, if that is free, or isn't planted.
  const offTheRoad = (it) => {
    world.trackGrid ||= new TrackGrid(track);
    const h = world.trackGrid.nearest(it.x, it.z, nearest);
    if (!h) return true;
    const keep = track.hwAt(h.i) + 0.75;
    if (Math.abs(h.d) >= keep) return true;
    const sgn = h.d < 0 ? -1 : 1;
    const push = keep + 0.5 - Math.abs(h.d);
    const x = it.x - track.tz[h.i] * sgn * push, z = it.z + track.tx[h.i] * sgn * push;
    const again = world.trackGrid.nearest(x, z, nearest);
    if (!again || Math.abs(again.d) < track.hwAt(again.i) + 0.75 || occ.get(x, z) >= 2 || world.buildMask?.get(x, z) === 1) return false;
    it.x = x;
    it.z = z;
    return true;
  };
  // no tree may grow up through a flyover, the metro viaduct, a canopy or a building
  for (const [type, list] of Object.entries(lists)) {
    const g = geos[type];
    if (!g) continue; // (a kind nobody planted here: the avenue's, outside Bengaluru)
    g.computeBoundingBox();
    const bb = g.boundingBox;
    const height = bb.max.y;
    const radius = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * 0.4;
    const R0 = LEANS[type] ? LEANS[type].r * 0.8 : radius;
    lists[type] = list.filter((it) => {
      if (it.sure) return true;
      if (type !== 'bush' && !it.lawn && !offTheRoad(it)) return false;
      const sy = it.s * (type === 'bush' ? 1 : 0.9 + it.t * 0.25);
      const [cx, cz] = crownAt(type, it);
      if (type !== 'bush' && it.y < 0.5 && !it.lawn && hitsBuilding(cx, cz, R0 * it.s)) return false;

      if (world.clear.blocked(cx, cz, it.y, it.y + height * sy, R0 * it.s)) return false;
      // … and nothing tall stands up through its crown: it moves along the road
      // for a lamp post, a gantry's leg or a signal mast, or isn't planted
      const poles = world.solids;
      if (type !== 'bush' && inFunnel(it.x, it.z)) return false;
      // (an avenue's crown roofs the road, the leaning kinds': the street lights stand among
      // its leaves, as they do on 100 Feet Road; only a post through its trunk moves it)
      if (type === 'bush' || !poles?.poleNear(it.x, it.z, LEANS[type] ? 1.2 : radius * it.s)) return true;
      for (const off of [2, -2, 4, -4, 6, -6]) {
        const x = it.x + it.tx * off;
        const z = it.z + it.tz * off;
        if (occ.get(x, z) < 2 && !onCarriageway(x, z) && !poles.poleNear(x, z, radius * it.s) && (it.lawn || !hitsBuilding(x, z, radius * it.s))) {
          it.x = x;
          it.z = z;
          return true;
        }
      }
      return false;
    });
  }
  // every tree its own crown (layout.env.distinctCrowns, Bengaluru's): no two
  // crowns grown into each other, nor meeting over the road from either side
  // (as one green roof they read as one shapeless mass); the biggest planted
  // first, a crown that would run into one already there shrunk to fit (to
  // 0.7 of its size), else not planted
  if (track.layout.env?.distinctCrowns) {
    const crownR = {};
    for (const [type, g] of Object.entries(geos)) {
      if (type === 'bush' || type === 'cone') continue;
      g.computeBoundingBox();
      const bb = g.boundingBox;
      crownR[type] = LEANS[type] ? LEANS[type].r : Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z) * 0.86;
    }
    const GAP = 0.9; // m left between two crowns
    const all = [];
    for (const [type, list] of Object.entries(lists)) if (crownR[type]) for (const it of list) all.push([type, it]);
    all.sort((a, b) => crownR[b[0]] * b[1].s - crownR[a[0]] * a[1].s);
    const kept = [];
    const cell = 12;
    const grid = new Map();
    const key = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
    const drop = new Set();
    for (const [type, it] of all) {
      const [cx, cz] = crownAt(type, it);
      let room = Infinity;
      for (let i = -2; i <= 2; i++) {
        for (let j = -2; j <= 2; j++) {
          for (const o of grid.get(Math.floor(cx / cell) + i + ',' + (Math.floor(cz / cell) + j)) || []) room = Math.min(room, Math.hypot(o.x - cx, o.z - cz) - o.r - GAP);
        }
      }
      const r = crownR[type] * it.s;
      if (room < r) {
        if (room >= r * 0.7) it.s *= room / r;
        else {
          drop.add(it);
          continue;
        }
      }
      const o = { x: cx, z: cz, r: crownR[type] * it.s };
      kept.push(o);
      const k = key(cx, cz);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(o);
    }
    for (const type of Object.keys(lists)) if (crownR[type]) lists[type] = lists[type].filter((it) => !drop.has(it));
  }
  // (every city's broadleaves as leaf cards in the high-quality build: CARD_TREES. Only now, with every
  // tree placed by the drawn trees' sizes: where trees stand, and which are solid, are the same on a
  // phone as on a desktop, an online race's street the same in every browser)
  const cards = new Set();
  if (bdg) {
    for (const type of [...Object.keys(CARD_TREES), 'avenue']) {
      if (!lists[type].length || !geos[type]) continue;
      geos[type] = cardTree(type, geos[type], false, bdg);
      geosLo[type] = cardTree(type, geosLo[type], true, bdg);
      cards.add(type);
    }
    if (track.layout.gurugram && lists.ashoka.length) {
      geos.ashoka = ashokaCards();
      geosLo.ashoka = ashokaCards(true);
      cards.add('ashoka');
    }
  }
  const material = windy(paintWorld(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP_SOFT }), { paint: 0.5, grime: 0, rim: 1.2, leaf: plain ? 'fine' : true }));
  // foliage by place (layout.env.foliage): Lutyens' deep green, dusty villages
  // (Gurugram's, on a phone: the plain's neem and ficus under a season's dust, as its leaf cards have it elsewhere)
  material.color.setRGB(...(world.lite && plain ? [0.98, 0.7, 0.86] : track.layout.env?.foliage || [1, 1, 1]));
  const group = new THREE.Group();
  group.name = 'vegetation';
  const groves = [];
  for (const [type, list] of Object.entries(lists)) {
    if (!list.length) continue;
    const items = list.map((it) => {
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(it.x, it.y, it.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.r),
        new THREE.Vector3(it.s, it.s * (type === 'bush' ? 1 : 0.9 + it.t * 0.25), it.s)
      );
      const h = type === 'bush' ? 0 : (it.t - 0.5) * 0.08;
      const color = new THREE.Color().setHSL(0, 0, 1).offsetHSL(h, 0, (it.t - 0.5) * 0.12);
      return { matrix, color };
    });
    if (type === 'trembesi' || type === 'trembesiLean' || type === 'slim' || type === 'gum' || cards.has(type)) {
      // leaf cards: their own alpha-tested material, and a shadow cut out by the leaves (dappled)
      const lm = leafCardMaterials(world.hq || null, type === 'gum' || type === 'ashoka');
      // (a city's foliage a little: Lutyens' deep green, the villages' dusty; Bandung's as photographed)
      const fol = track.layout.bandung ? [1, 1, 1] : track.layout.env?.foliage || [1, 1, 1];
      lm.material.color.setRGB(...fol.map((v) => 0.5 + v * 0.5));
      const grove = new Grove(items, geos[type], geosLo[type], lm.material, true, group, null);
      for (const im of grove.meshes) im.customDepthMaterial = lm.depth;
      groves.push(grove);
      continue;
    }
    // (phones: the far trees, thousands of them in a big city, as a blob on a post)
    const far = world.lite ? (geosFar[type] ||= farTree(geosLo[type])) : null;
    groves.push(new Grove(items, geos[type], geosLo[type], material, type !== 'bush', group, far));
  }
  world.groves = groves;
  // (what leaves fall from: world/leafLitter.js; none from a conifer, a palm or a bush)
  world.leafTrees = Object.entries(lists).flatMap(([type, l]) => (/ashoka|palm|deodar|fir|bare|bush/.test(type) ? [] : l.map((it) => ({ x: it.x, z: it.z, s: it.s }))));
  world.treeCount = Object.values(lists).reduce((a, l) => a + l.length, 0);
  // trunks an auto can run into (a hedge or bush it just pushes through)
  const TRUNK = { round: 0.26, peepal: 0.7, ashoka: 0.2, palm: 0.3, almond: 0.3, rain: 0.55, avenue: 0.56, deodar: 0.46, fir: 0.4, bare: 0.34, trembesi: 0.56, trembesiLean: 0.56, slim: 0.16, gum: 0.2 };
  for (const [type, list] of Object.entries(lists)) {
    if (!TRUNK[type]) continue;
    for (const it of list) world.solids?.offer(it.x, it.z, TRUNK[type] * it.s, 0, 0, it.y, it.y + 3, true, 'wood');
  }
  // re-pick when the camera has moved or turned enough, its lens changed (a
  // phone turned sideways, the garage's offset view) or the fog changed
  let fog = -1;
  const lens = [0, 0, 0, 0]; // LENS terms at the last re-pick
  let stale = 0;
  world.animated.push({
    update(dt, t, camera) {
      camera.getWorldPosition(_cam);
      camera.getWorldDirection(_fwd);
      const pe = camera.projectionMatrix.elements;
      let zoomed = false;
      for (let i = 0; i < 4; i++) if (Math.abs(pe[LENS[i]] - lens[i]) > 0.01) zoomed = true;
      stale++;
      const moved = _cam.distanceTo(_lastCam) > REPICK_MOVE || _fwd.dot(_lastFwd) < REPICK_TURN;
      if (!moved && !zoomed && fog === world.scene.fog.density && stale < 30) return;
      stale = 0;
      for (let i = 0; i < 4; i++) lens[i] = pe[LENS[i]];
      fog = world.scene.fog.density;
      _lastCam.copy(_cam);
      _lastFwd.copy(_fwd);
      camera.updateMatrixWorld();
      _view.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      // the shadow map's box, as World.update has just placed the sun
      const sun = world.sun;
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
      sun.shadow.updateMatrices(sun);
      // (env.treeReach: a track whose air is clear further than its trees need drawing, Manali's)
      const reach = (world.lite && world.env?.treeReachLite) || world.env?.treeReach || Infinity;
      const cut = Math.min(world.fogCut(), reach);
      for (const g of groves) g.pick(_cam, _view, sun.shadow.getFrustum(), cut, world.lodNear, _fwd);
    },
  });
  // World.disposeTrack frees these with the city
  group.userData.geometries = [...Object.values(geos), ...Object.values(geosLo), ...Object.values(geosFar).filter(Boolean)];
  return group;
}

/**
 * A tree far off, on a phone (past SHADOW_NEAR, a few pixels across): its
 * crown as one 20-sided blob over the low-poly crown's box, shaded from its
 * underside colour to its top's, on a four-sided trunk. ~28 triangles where
 * the low-poly tree has 120-310: the far trees had been a third of all the
 * triangles a phone drew. null: a tree without leaves (a winter one) keeps
 * its low-poly shape, its branches being all there is to it.
 */
export function farTree(geo) {
  const p = geo.attributes.position;
  const c = geo.attributes.color;
  if (!c) return null;
  const leafBox = new THREE.Box3();
  const woodBox = new THREE.Box3();
  const v = new THREE.Vector3();
  const isLeaf = (i) => c.getY(i) - c.getX(i) > 0.02; // (green over red: the leaf shader's own test)
  let leaves = 0;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    if (isLeaf(i)) {
      leafBox.expandByPoint(v);
      leaves++;
    } else woodBox.expandByPoint(v);
  }
  if (!leaves) return null;
  const mid = (leafBox.min.y + leafBox.max.y) / 2;
  const top = new THREE.Color(0, 0, 0);
  const bottom = new THREE.Color(0, 0, 0);
  const wood = new THREE.Color(0, 0, 0);
  let nt = 0, nb = 0, nw = 0;
  for (let i = 0; i < p.count; i++) {
    const r = c.getX(i), g = c.getY(i), b = c.getZ(i);
    if (!isLeaf(i)) {
      wood.r += r; wood.g += g; wood.b += b; nw++;
    } else if (p.getY(i) > mid) {
      top.r += r; top.g += g; top.b += b; nt++;
    } else {
      bottom.r += r; bottom.g += g; bottom.b += b; nb++;
    }
  }
  if (nt) top.multiplyScalar(1 / nt);
  if (nb) bottom.multiplyScalar(1 / nb);
  if (!nt) top.copy(bottom);
  if (!nb) bottom.copy(top);
  const size = leafBox.getSize(new THREE.Vector3());
  const centre = leafBox.getCenter(new THREE.Vector3());
  const crown = new THREE.IcosahedronGeometry(1, 0);
  crown.deleteAttribute('uv');
  crown.scale(size.x / 2, size.y / 2, size.z / 2).translate(centre.x, centre.y, centre.z);
  const parts = [crown];
  const tint = (geom, colorAt) => {
    const q = geom.attributes.position;
    const col = new Float32Array(q.count * 3);
    for (let i = 0; i < q.count; i++) colorAt(q.getY(i)).toArray(col, i * 3);
    geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
  };
  const k = new THREE.Color();
  tint(crown, (y) => k.copy(bottom).lerp(top, THREE.MathUtils.clamp((y - leafBox.min.y) / Math.max(size.y, 1e-3), 0, 1)));
  if (nw && leafBox.min.y > 0.3) {
    wood.multiplyScalar(1 / nw);
    const h = leafBox.min.y + size.y * 0.25;
    const r = THREE.MathUtils.clamp(Math.min(size.x, size.z) * 0.05, 0.12, 0.45);
    const trunk = new THREE.CylinderGeometry(r * 0.75, r, h, 4, 1, true).toNonIndexed();
    trunk.deleteAttribute('uv');
    trunk.translate(0, h / 2, 0);
    tint(trunk, () => wood);
    parts.push(trunk);
  }
  const out = mergeGeometries(parts, false);
  out.computeBoundingSphere();
  return out;
}
