import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { addSignQuad } from './signs.js';
import { CROSS } from '../track/roadMesh.js';

const C = (h) => new THREE.Color(h);
const COL = {
  body: C('#f6ecdc'),
  bodyWarm: C('#f3dcc0'),
  saffron: C('#ff8c1a'),
  red: C('#c62828'),
  gold: C('#f2c14e'),
  stone: C('#d9c7ae'),
  dark: C('#3a2a22'),
  flag: C('#ff7a00'),
};

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const V = new THREE.Vector3();
const S = new THREE.Vector3();
const E = new THREE.Euler();
function mat(x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  E.set(rx, ry, rz, 'YXZ');
  Q.setFromEuler(E);
  return M.compose(V.set(x, y, z), Q, S.set(sx, sy, sz));
}

/** Curvilinear Nagara-style spire as a lathe with 8 ribs. */
function shikharaGeometry(h, R) {
  const pts = [];
  const n = 14;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const r = R * (1 - 0.82 * Math.pow(t, 1.35)) * (1 + 0.08 * Math.sin(Math.PI * t));
    pts.push(new THREE.Vector2(Math.max(0.01, r), t * h));
  }
  const g = new THREE.LatheGeometry(pts, 8);
  g.rotateY(Math.PI / 8);
  return g;
}

/**
 * Adds a temple spire (shikhara + bands + amalaka + kalash + flag) with its
 * base centred at (x, y, z).
 */
function addSpire(cb, x, y, z, h, R, ry, bandColor) {
  cb.get(x, z, 'plain').addGeometry(shikharaGeometry(h, R), mat(x, y, z, ry), COL.body);
  // horizontal tier bands
  for (let k = 1; k <= 5; k++) {
    const t = k / 6.2;
    const r = R * (1 - 0.82 * Math.pow(t, 1.35)) * (1 + 0.08 * Math.sin(Math.PI * t));
    cb.get(x, z, 'plain').addGeometry(new THREE.TorusGeometry(r * 1.01, Math.max(0.05, R * 0.045), 4, 8), mat(x, y + t * h, z, ry + Math.PI / 8, 1, 1, 1, Math.PI / 2), k % 2 ? bandColor : COL.red);
  }
  const topR = R * 0.2;
  // amalaka (ribbed disc)
  cb.get(x, z, 'plain').addGeometry(new THREE.SphereGeometry(topR * 1.5, 12, 6), mat(x, y + h + topR * 0.3, z, 0, 1, 0.42, 1), COL.stone);
  // kalash
  cb.get(x, z, 'emissive').addGeometry(new THREE.SphereGeometry(topR * 0.75, 10, 8), mat(x, y + h + topR * 1.4, z), COL.gold.clone().multiplyScalar(1.3));
  cb.get(x, z, 'emissive').addGeometry(new THREE.ConeGeometry(topR * 0.45, topR * 1.6, 8), mat(x, y + h + topR * 2.6, z), COL.gold.clone().multiplyScalar(1.3));
  // flag pole + saffron pennant (waving, see flags.js, when the city has a FlagSet)
  const poleH = h * 0.28 + 1.2;
  cb.get(x, z, 'plain').addGeometry(new THREE.CylinderGeometry(0.035, 0.035, poleH, 5), mat(x, y + h + topR * 2 + poleH / 2, z), COL.dark);
  const fy = y + h + topR * 2 + poleH - 0.1;
  const fl = Math.max(1.2, h * 0.12);
  if (FLAGS) {
    FLAGS.add([x, fy, z], fl, fl * 0.7, 'pennant');
    return;
  }
  const flag = new THREE.BufferGeometry();
  flag.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, fl, -fl * 0.35, 0, 0, -fl * 0.7, 0, 0, 0, 0, 0, -fl * 0.7, 0, fl, -fl * 0.35, 0], 3));
  flag.computeVertexNormals();
  cb.get(x, z, 'plain').addGeometry(flag, mat(x, fy, z, ry + 0.4), COL.flag);
}

/** A village temple complex (board key per layout), facing +z local. */
function bigTemple(cb, atlas, x, z, ry, diyas, board = 'temple_shiv_big') {
  const L2W = (lx, lz) => [x + lx * Math.cos(ry) + lz * Math.sin(ry), z - lx * Math.sin(ry) + lz * Math.cos(ry)];
  const box = (lx, ly, lz, sx, sy, sz, col, key = 'plain') => {
    const [wx, wz] = L2W(lx, lz);
    cb.get(wx, wz, key).box(wx, ly, wz, sx, sy, sz, ry, col);
  };
  // boundary wall with gate
  const W = 34;
  const D = 30;
  box(0, 0.8, -D / 2, W, 1.6, 0.6, COL.bodyWarm);
  box(-W / 2, 0.8, 0, 0.6, 1.6, D, COL.bodyWarm);
  box(W / 2, 0.8, 0, 0.6, 1.6, D, COL.bodyWarm);
  box(-W / 4 - 3, 0.8, D / 2, W / 2 - 6, 1.6, 0.6, COL.bodyWarm);
  box(W / 4 + 3, 0.8, D / 2, W / 2 - 6, 1.6, 0.6, COL.bodyWarm);
  // red band on the wall top
  box(0, 1.65, -D / 2, W, 0.12, 0.7, COL.red);
  // gate (toran) with small domes
  for (const gx of [-3.6, 3.6]) {
    box(gx, 3.2, D / 2, 1.3, 6.4, 1.3, COL.body);
    const [wx, wz] = L2W(gx, D / 2);
    cb.get(wx, wz, 'plain').addGeometry(new THREE.SphereGeometry(0.9, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(wx, 6.4, wz), COL.saffron);
    cb.get(wx, wz, 'emissive').addGeometry(new THREE.ConeGeometry(0.15, 0.6, 6), mat(wx, 7.5, wz), COL.gold.clone().multiplyScalar(1.3));
  }
  box(0, 6.0, D / 2, 8.6, 1.0, 1.4, COL.saffron);
  box(0, 5.3, D / 2, 7.0, 0.3, 1.2, COL.red);
  const sign = atlas.get(board);
  {
    const [wx, wz] = L2W(0, D / 2 + 0.75);
    addSignQuad(cb.get(wx, wz, 'signBoard'), sign, wx, 6.0, wz, 8.2, 8.2 / sign.aspect, ry);
  }
  // plinth with steps
  box(0, 0.6, -2, 20, 1.2, 16, COL.stone);
  for (let k = 0; k < 3; k++) box(0, 0.2 + k * 0.2, 6.3 + (2 - k) * 0.45, 7, 0.4 + k * 0.4, 0.5, COL.stone);
  // sanctum + main spire
  box(0, 1.2 + 3.5, -5, 8, 7, 8, COL.body);
  box(0, 1.2 + 7.1, -5, 8.6, 0.4, 8.6, COL.saffron);
  const [mx, mz] = L2W(0, -5);
  addSpire(cb, mx, 8.3, mz, 16, 4.6, ry, COL.saffron);
  // mandapa with pillars and a smaller spire
  box(0, 1.2 + 5.2, 1.5, 9, 0.6, 8, COL.bodyWarm);
  for (const px of [-3.8, -1.3, 1.3, 3.8]) box(px, 1.2 + 2.5, 5, 0.6, 5, 0.6, COL.body);
  box(-4.2, 1.2 + 2.46, 0.5, 0.6, 4.92, 7, COL.body);
  box(4.2, 1.2 + 2.46, 0.5, 0.6, 4.92, 7, COL.body);
  const [hx, hz] = L2W(0, 1.5);
  addSpire(cb, hx, 7.0, hz, 6.5, 3.4, ry, COL.red);
  // glowing sanctum doorway
  box(0, 1.2 + 1.9, -0.95, 2.2, 3.4, 0.1, C('#ffb347').multiplyScalar(1.8), 'emissive');
  // side shrines
  for (const sx of [-12, 12]) {
    box(sx, 1.8, -8, 4, 3.6, 4, COL.body);
    const [ssx, ssz] = L2W(sx, -8);
    addSpire(cb, ssx, 3.6, ssz, 5.5, 2.4, ry, COL.saffron);
  }
  // corner flag poles
  for (const [fx, fz] of [[-W / 2 + 1, D / 2 - 1], [W / 2 - 1, D / 2 - 1]]) {
    const [wx, wz] = L2W(fx, fz);
    cb.get(wx, wz, 'plain').addGeometry(new THREE.CylinderGeometry(0.06, 0.06, 9, 5), mat(wx, 4.5, wz), COL.dark);
    if (FLAGS) FLAGS.add([wx, 8.9, wz], 1.5, 0.95, 'pennant');
    else cb.get(wx, wz, 'plain').box(wx + 0.6, 8.3, wz, 1.2, 0.8, 0.03, ry, COL.flag);
  }
  // diyas along the plinth front and gate
  for (let k = -9; k <= 9; k += 1.5) {
    const [wx, wz] = L2W(k, 6.1);
    diyas.push(new THREE.Vector3(wx, 1.3, wz));
  }
  for (let k = -16; k <= 16; k += 2) {
    const [wx, wz] = L2W(k, D / 2 + 0.1);
    diyas.push(new THREE.Vector3(wx, 1.75, wz));
  }
}

/** Small roadside shrine (Hanuman / Shiv), facing +z local. */
function smallShrine(cb, atlas, x, z, ry, kind, diyas) {
  const L2W = (lx, lz) => [x + lx * Math.cos(ry) + lz * Math.sin(ry), z - lx * Math.sin(ry) + lz * Math.cos(ry)];
  const color = kind === 'hanuman' ? C('#ff7a1a') : C('#f3f0ea');
  const band = kind === 'hanuman' ? COL.red : C('#1f6fd1');
  cb.get(x, z, 'plain').box(x, 0.35, z, 3.4, 0.7, 3.4, ry, COL.stone);
  cb.get(x, z, 'plain').box(x, 0.7 + 1.1, z, 2.4, 2.2, 2.4, ry, color);
  cb.get(x, z, 'plain').box(x, 0.7 + 2.3, z, 2.8, 0.25, 2.8, ry, band);
  addSpire(cb, x, 3.1, z, 3.4, 1.35, ry, band);
  const [dx, dz] = L2W(0, 1.21);
  cb.get(dx, dz, 'emissive').box(dx, 1.5, dz, 1.0, 1.4, 0.06, ry, C('#ffb347').multiplyScalar(1.8));
  const item = atlas.get(kind === 'hanuman' ? 'temple_hanuman' : 'temple_shiv');
  const [bx, bz] = L2W(0, 1.6);
  addSignQuad(cb.get(bx, bz, 'signBoard'), item, bx, 2.65, bz, 2.6, 2.6 / item.aspect, ry);
  // bell
  const [lx, lz] = L2W(0.9, 1.6);
  cb.get(lx, lz, 'emissive').addGeometry(new THREE.ConeGeometry(0.14, 0.24, 8), mat(lx, 2.3, lz), COL.gold.clone().multiplyScalar(1.1));
  for (const k of [-0.7, 0.7]) {
    const [wx, wz] = L2W(k, 1.75);
    diyas.push(new THREE.Vector3(wx, 0.8, wz));
  }
}

/**
 * Places the village temple and several roadside shrines. Reserves
 * their footprints (and peepal-tree spots) before the buildings go in.
 */
let FLAGS = null; // the city's FlagSet while buildTemples runs

export function buildTemples(world) {
  const { track, occ, atlas } = world;
  FLAGS = world.flags;
  const cb = new ChunkedBuilder(200);
  const diyas = [];
  world.treeRequests = world.treeRequests || [];
  world.landmarks = world.landmarks || [];
  const fr = {};
  const place = (s, side, dist) => {
    track.frameAt(s, fr);
    const d = side * dist;
    const x = fr.x + fr.rx * d;
    const z = fr.z + fr.rz * d;
    const ry = Math.atan2(-side * fr.rx, -side * fr.rz); // face the road
    return { x, z, ry, fr: { ...fr } };
  };

  const decor = track.layout.decor || {};
  // Main temple (the old Shiv Mandir in Mahipalpur village)
  if (decor.temple) {
    const t = decor.temple;
    const s = track.cpS[t.cp] + t.off;
    // never nearer than its own half-depth past the footpath: the gate and
    // the boundary wall stay off the road whatever the layout asks for
    const p = place(s, t.side, CROSS.walkEnd + Math.max(t.setback, 15));
    bigTemple(cb, atlas, p.x, p.z, p.ry, diyas, t.board);
    occ.markRect(p.x, p.z, 36, 32, p.ry, 3);
    world.treeRequests.push({ x: p.x + Math.cos(p.ry) * 22, z: p.z - Math.sin(p.ry) * 22, type: 'peepal' });
    world.treeRequests.push({ x: p.x - Math.cos(p.ry) * 22, z: p.z + Math.sin(p.ry) * 22, type: 'peepal' });
    world.landmarks.push({ name: t.name || 'Shiv Mandir', x: p.x, z: p.z });
  }
  // Roadside shrines
  for (const sh of decor.shrines || []) {
    const s = track.cpS[sh.cp] + sh.off;
    const i = track.indexAt(s);
    let dist = CROSS.walkEnd + 3;
    if (sh.side > 0 && track.divided[i]) dist = CROSS.farWalkEnd + 3;
    if (track.elevated[i]) dist = 14;
    const p = place(s, sh.side, dist);
    if (!occ.rectFree(p.x, p.z, 4, 4, p.ry, 0.5)) continue;
    smallShrine(cb, atlas, p.x, p.z, p.ry, sh.kind, diyas);
    occ.markRect(p.x, p.z, 8, 6, p.ry, 3);
    // sacred peepal next to it
    const tx = p.x + Math.cos(p.ry) * 4.5;
    const tz = p.z - Math.sin(p.ry) * 4.5;
    world.treeRequests.push({ x: tx, z: tz, type: 'peepal' });
    occ.markCircle(tx, tz, 3, 3);
  }

  const group = new THREE.Group();
  group.name = 'temples';
  cb.build(group, { plain: world.mats.plain, emissive: world.mats.emissiveVC, signBoard: world.signMats.board }, new Set(['plain']));
  world.diyas = diyas;
  return group;
}
