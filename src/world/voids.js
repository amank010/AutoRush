import * as THREE from 'three';
import { CROSS } from '../track/roadMesh.js';

/**
 * The gaps in a road (Track.voids: the Collision's broken slabs, track/layouts/rift.js):
 * whatever the builders laid across them (the road, its kerbs and footpaths, the parapets,
 * the studs and lamps) cut away, so the gap is open down to the abyss. Run once the city is
 * built (World.buildTrack). What a builder put there on purpose (the broken lips, the rebar,
 * the falling slabs: world/riftWorld.js) sits under a group marked userData.voidSafe.
 *
 * Every triangle whose middle lies over a gap, within the road's full width and not far
 * below it, goes; an instance there is shrunk to nothing.
 */
export function cutVoids(world) {
  const tr = world.track;
  if (!tr?.voids?.length || !world.content) return 0;
  const W = CROSS.parapetOuter + 1.6;
  // each gap as a circle round it (a quick test) and its own span
  const gaps = tr.voids.map((v) => {
    const len = tr.deltaS(v.s0, v.s1);
    const mid = tr.frameAt(tr.wrapS(v.s0 + len / 2), {});
    return { ...v, len, x: mid.x, z: mid.z, y: mid.y, r: len / 2 + W + 2, hint: tr.indexAt(v.s0 + len / 2) };
  });
  const proj = {};
  const over = (x, y, z) => {
    for (const g of gaps) {
      const dx = x - g.x;
      const dz = z - g.z;
      if (dx * dx + dz * dz > g.r * g.r) continue;
      tr.project(x, z, g.hint, proj);
      if (Math.abs(proj.d) > W) continue;
      const into = tr.deltaS(g.s0, proj.s);
      if (into <= 0 || into >= g.len) continue;
      // (not what hangs far below the road: rock, the abyss)
      if (y < tr.frameAt(proj.s, _fr).y - 7) continue;
      return true;
    }
    return false;
  };
  world.content.updateMatrixWorld(true);
  const _sph = new THREE.Sphere();
  const near = (sph) => gaps.some((g) => Math.hypot(sph.center.x - g.x, sph.center.z - g.z) < sph.radius + g.r);
  let cut = 0;
  const visit = (o) => {
    if (o.userData?.voidSafe) return;
    if (o.isInstancedMesh) cut += cutInstances(o, over, near, _sph);
    else if (o.isMesh && o.geometry?.attributes?.position) cut += cutMesh(o, over, near, _sph);
    for (const c of o.children) visit(c);
  };
  visit(world.content);
  return cut;
}

const _fr = {};
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** A mesh's triangles over a gap dropped from its index (one made if it had none). */
function cutMesh(mesh, over, near, sph) {
  const geo = mesh.geometry;
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  sph.copy(geo.boundingSphere).applyMatrix4(mesh.matrixWorld);
  if (!near(sph)) return 0;
  const pos = geo.attributes.position;
  const idx = geo.index;
  const n = idx ? idx.count : pos.count;
  const mw = mesh.matrixWorld;
  // (by its groups, each kept as one: a mesh of several materials stays so)
  const groups = geo.groups.length ? geo.groups.map((g) => ({ ...g })) : [{ start: 0, count: n, materialIndex: 0 }];
  const keep = [];
  let cut = 0;
  for (const g of groups) {
    const from = keep.length;
    const end = Math.min(n, g.start + g.count);
    for (let t = g.start; t < end; t += 3) {
      const i0 = idx ? idx.getX(t) : t;
      const i1 = idx ? idx.getX(t + 1) : t + 1;
      const i2 = idx ? idx.getX(t + 2) : t + 2;
      _a.fromBufferAttribute(pos, i0);
      _b.fromBufferAttribute(pos, i1);
      _c.fromBufferAttribute(pos, i2);
      _a.add(_b).add(_c).multiplyScalar(1 / 3).applyMatrix4(mw);
      if (over(_a.x, _a.y, _a.z)) {
        cut++;
        continue;
      }
      keep.push(i0, i1, i2);
    }
    g.start = from;
    g.count = keep.length - from;
  }
  if (!cut) return 0;
  geo.setIndex(keep);
  if (geo.groups.length) {
    geo.clearGroups();
    for (const g of groups) geo.addGroup(g.start, g.count, g.materialIndex);
  }
  return cut;
}

/** An instanced mesh's instances over a gap shrunk to nothing. */
function cutInstances(mesh, over, near, sph) {
  if (!mesh.boundingSphere) mesh.computeBoundingSphere();
  if (mesh.boundingSphere) {
    sph.copy(mesh.boundingSphere).applyMatrix4(mesh.matrixWorld);
    if (!near(sph)) return 0;
  }
  let cut = 0;
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, _m);
    _m.premultiply(mesh.matrixWorld).decompose(_p, _q, _s);
    if (!over(_p.x, _p.y, _p.z)) continue;
    mesh.setMatrixAt(i, ZERO);
    cut++;
  }
  if (cut) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }
  return cut;
}
