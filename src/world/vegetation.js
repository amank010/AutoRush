import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GeoBuilder } from '../core/GeoBuilder.js';
import { RAMP_SOFT } from './materials.js';
import { mulberry32 } from './textures.js';
import { CROSS } from '../track/roadMesh.js';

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

/** Lumpy blob: icosphere with deterministic, crack-free vertex noise. */
function blob(radius, detail, seed, amount = 0.22) {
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
  g = g.toNonIndexed();
  g.computeVertexNormals();
  return g;
}

function roundTree() {
  const b = new GeoBuilder();
  b.addGeometry(new THREE.CylinderGeometry(0.2, 0.32, 3.4, 7), mat(0, 1.7, 0), C('#6b4a32'));
  b.addGeometry(new THREE.CylinderGeometry(0.1, 0.14, 1.6, 5), mat(0.5, 3.4, 0.2, 1, 1, 1, 0.3, 0, -0.7), C('#6b4a32'));
  const greens = ['#4f8a3a', '#5f9a42', '#3f7a30', '#6aa84a'];
  const blobs = [
    [0, 4.6, 0, 2.3],
    [1.3, 4.0, 0.6, 1.6],
    [-1.2, 4.1, -0.5, 1.7],
    [0.2, 5.6, -0.3, 1.5],
    [-0.4, 4.0, 1.2, 1.4],
  ];
  blobs.forEach(([x, y, z, r], i) => b.addGeometry(blob(r, 1, i * 3.7), mat(x, y, z), C(greens[i % greens.length])));
  return b.toGeometry();
}

function peepalTree() {
  const b = new GeoBuilder();
  b.addGeometry(new THREE.CylinderGeometry(0.45, 0.8, 4.5, 8), mat(0, 2.25, 0), C('#7a5a40'));
  for (const [rx, rz] of [[0.5, 0.3], [-0.5, -0.2], [0.1, -0.6]]) b.addGeometry(new THREE.CylinderGeometry(0.18, 0.3, 3, 6), mat(rx * 1.4, 4.8, rz * 1.4, 1, 1, 1, rz, 0, -rx), C('#7a5a40'));
  // sacred red threads around the trunk
  b.addGeometry(new THREE.TorusGeometry(0.62, 0.05, 4, 14), mat(0, 1.2, 0, 1, 1, 1, Math.PI / 2), C('#d32f2f'));
  b.addGeometry(new THREE.TorusGeometry(0.6, 0.05, 4, 14), mat(0, 1.45, 0, 1, 1, 1, Math.PI / 2), C('#ffb300'));
  const greens = ['#3f7f32', '#4f9040', '#2f6a28', '#5a9a3c'];
  const blobs = [
    [0, 7.4, 0, 3.6],
    [2.4, 6.4, 1.2, 2.6],
    [-2.5, 6.6, -0.8, 2.7],
    [0.8, 8.8, -1.0, 2.4],
    [-1.0, 6.2, 2.2, 2.3],
    [1.2, 6.0, -2.4, 2.2],
  ];
  blobs.forEach(([x, y, z, r], i) => b.addGeometry(blob(r, 1, 10 + i * 2.1), mat(x, y, z), C(greens[i % greens.length])));
  return b.toGeometry();
}

function ashokaTree() {
  const b = new GeoBuilder();
  b.addGeometry(new THREE.CylinderGeometry(0.12, 0.18, 1.6, 6), mat(0, 0.8, 0), C('#5a4030'));
  const g = blob(1, 1, 5.3, 0.12);
  b.addGeometry(g, mat(0, 5.2, 0, 1.25, 4.8, 1.25), C('#2f6b2a'));
  b.addGeometry(blob(1, 1, 8.1, 0.15), mat(0, 2.6, 0, 1.45, 1.6, 1.45), C('#3a7a30'));
  return b.toGeometry();
}

function palmTree() {
  const b = new GeoBuilder();
  const segs = 6;
  let x = 0;
  let y = 0;
  for (let i = 0; i < segs; i++) {
    const h = 1.35;
    const lean = 0.06 * i;
    b.addGeometry(new THREE.CylinderGeometry(0.2 - i * 0.012, 0.24 - i * 0.012, h, 7), mat(x, y + h / 2, 0, 1, 1, 1, 0, 0, -lean), C(i % 2 ? '#8a6a4a' : '#7a5a3c'));
    x += Math.sin(lean) * h;
    y += Math.cos(lean) * h;
  }
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    const frond = new THREE.BoxGeometry(0.5, 0.06, 3.2);
    frond.translate(0, 0, 1.6);
    b.addGeometry(frond, mat(x, y, 0, 1, 1, 1, 0.55 + (k % 2) * 0.25, a, 0), C(k % 2 ? '#3f8a3a' : '#5aa040'));
  }
  b.addGeometry(new THREE.SphereGeometry(0.35, 8, 6), mat(x, y - 0.1, 0), C('#6b5a2a'));
  return b.toGeometry();
}

/** Bougainvillea hedge blob: green with magenta flower clusters. */
function bushGeometry() {
  let g = new THREE.IcosahedronGeometry(1, 2);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + Math.sin(x * 4 + 1) * Math.cos(z * 3.5) * 0.12;
      p.setXYZ(i, x * k, y * k, z * k);
    }
    g.computeVertexNormals();
  }
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  const green = C('#3f7a30');
  const green2 = C('#4a8a36');
  const pink = C('#e83e9c');
  const pink2 = C('#c93a8a');
  const rnd = mulberry32(99);
  const pos = g.attributes.position;
  for (let i = 0; i < n; i++) {
    // flowers cluster on the sunny top half, in patches
    const y = pos.getY(i);
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const patch = Math.sin(x * 4.1 + z * 2.3) * Math.cos(y * 3.3 - z) > 0.05;
    const r = rnd();
    const c = y > -0.2 && patch ? (r < 0.6 ? pink : pink2) : r < 0.5 ? green : green2;
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const b = new GeoBuilder();
  b.addGeometry(g, mat(0, 0.45, 0, 0.85, 0.5, 0.75));
  return b.toGeometry();
}

/**
 * Plants every tree and hedge as a handful of InstancedMeshes.
 */
export function buildVegetation(world) {
  const { track, occ } = world;
  const rnd = mulberry32(4242);
  const lists = { round: [], peepal: [], ashoka: [], palm: [], bush: [] };
  const add = (type, x, z, s = 1, y = 0) => lists[type].push({ x, y, z, s: s * (0.85 + rnd() * 0.3), r: rnd() * Math.PI * 2, t: rnd() });
  const fr = {};
  const N = track.N;
  const metroS0 = track.cpS[track.layout.metro.from[0]] + track.layout.metro.from[1];
  const metroS1 = track.cpS[track.layout.metro.to[0]] + track.layout.metro.to[1];

  for (let s = 0; s < track.length; s += 1) {
    const i = track.indexAt(s);
    if (track.elevated[i]) continue;
    track.frameAt(s, fr);
    const zone = track.zones[track.zoneIndex[i]].name;
    const P = (d) => [fr.x + fr.rx * d, fr.z + fr.rz * d];
    const free = (x, z) => occ.get(x, z) < 2;
    const k = Math.round(s);
    // footpath trees (between lamp posts)
    const spacing = zone === 'bazaar' ? 34 : 16;
    if (k % spacing === 8) {
      const [x, z] = P(-(CROSS.walkEnd - 1.0));
      if (free(x, z)) add(zone === 'golf' || zone === 'cyber' ? (rnd() < 0.5 ? 'ashoka' : 'round') : 'round', x, z, zone === 'bazaar' ? 1.1 : 1);
      if (track.divided[i]) {
        const [x2, z2] = P(CROSS.farWalkEnd - 1.0);
        if (free(x2, z2)) add(rnd() < 0.5 ? 'ashoka' : 'round', x2, z2);
      } else if (zone !== 'bazaar' || k % 68 === 42) {
        const [x2, z2] = P(CROSS.walkEnd - 1.0);
        if (free(x2, z2)) add('round', x2, z2, 1.05);
      }
    }
    // median planting
    if (track.divided[i]) {
      if (k % 3 === 0) {
        const [x, z] = P(CROSS.medianCentre + (rnd() - 0.5) * 1.2);
        if (occ.get(x, z) < 2) add('bush', x, z, 0.9);
      }
      const underMetro = track.inRange(s, metroS0 - 10, metroS1 + 10);
      if (!underMetro && k % 22 === 11) {
        const [x, z] = P(CROSS.medianCentre);
        add(zone === 'cyber' ? 'palm' : 'ashoka', x, z, 1.1);
      }
    }
  }

  // requested specimen trees (peepal next to temples)
  for (const r of world.treeRequests || []) add(r.type, r.x, r.z, 1);

  // parks & gaps between buildings
  for (let z = -560; z < 660; z += 11) {
    for (let x = -620; x < 700; x += 11) {
      if (rnd() > 0.42) continue;
      const px = x + (rnd() - 0.5) * 8;
      const pz = z + (rnd() - 0.5) * 8;
      if (occ.get(px, pz) !== 0) continue;
      if (occ.get(px + 2.5, pz) !== 0 || occ.get(px - 2.5, pz) !== 0 || occ.get(px, pz + 2.5) !== 0 || occ.get(px, pz - 2.5) !== 0) continue;
      const t = rnd();
      add(t < 0.62 ? 'round' : t < 0.82 ? 'ashoka' : t < 0.9 ? 'peepal' : 'palm', px, pz, 0.9 + rnd() * 0.5);
      occ.markCircle(px, pz, 2.5, 4);
    }
  }

  const geos = { round: roundTree(), peepal: peepalTree(), ashoka: ashokaTree(), palm: palmTree(), bush: bushGeometry() };
  const material = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP_SOFT });
  const group = new THREE.Group();
  group.name = 'vegetation';
  const tint = new THREE.Color();
  for (const [type, list] of Object.entries(lists)) {
    if (!list.length) continue;
    // split into spatial buckets so frustum culling still helps
    const buckets = new Map();
    for (const it of list) {
      const key = `${Math.floor(it.x / 250)},${Math.floor(it.z / 250)}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(it);
    }
    for (const items of buckets.values()) {
      const im = new THREE.InstancedMesh(geos[type], material, items.length);
      items.forEach((it, idx) => {
        M.compose(V.set(it.x, it.y, it.z), Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.r), S.set(it.s, it.s * (type === 'bush' ? 1 : 0.9 + it.t * 0.25), it.s));
        im.setMatrixAt(idx, M);
        const h = type === 'bush' ? 0 : (it.t - 0.5) * 0.08;
        tint.setHSL(0, 0, 1);
        tint.offsetHSL(h, 0, (it.t - 0.5) * 0.12);
        im.setColorAt(idx, tint);
      });
      im.castShadow = type !== 'bush';
      im.receiveShadow = true;
      im.computeBoundingSphere();
      group.add(im);
    }
  }
  world.treeCount = Object.values(lists).reduce((a, l) => a + l.length, 0);
  return group;
}
