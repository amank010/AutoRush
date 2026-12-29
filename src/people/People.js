import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Rig, JOINT_COUNT, J } from './Rig.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CLIPS, CLIP_NAMES, CLIP_FRAMES, HANG } from './clips.js';
import { faceAtlas } from './faces.js';
import { BONE_TEXELS } from './material.js';
import url from './models/people.glb?url';

/**
 * The bodies NPCs are made from (src/people/models/people.glb, built by
 * scripts/assets/people/): each with three levels of detail and a skeleton,
 * but no colours, textures or face. Those are the game's own, painted at
 * runtime (faces.js, material.js).
 */
export class PeopleLib {
  constructor(gltf, { lite = false } = {}) {
    this.lite = lite;
    const meta = gltf.scene.userData.people || gltf.parser.json.scenes[0].extras.people;
    this.bodies = {};
    for (const key of Object.keys(meta)) {
      const m = meta[key];
      this.bodies[key] = { key, female: m.female, height: m.height, rig: new Rig(m.joints, m.parents), lods: [null, null, null] };
      this.bodies[key].rig.hang = HANG[key] || 0;
    }
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const mt = /^(.+)_(\d)$/.exec(o.name);
      if (!mt || !this.bodies[mt[1]]) return;
      o.updateMatrixWorld(true);
      this.bodies[mt[1]].lods[+mt[2]] = this._geometry(o);
    });
    // Thailand's woman: the kurta's body in a blouse and trousers, built here
    this._addBlouse('woman_kurta', 'woman_blouse');
    this._underKurta('woman_kurta');
    // Indonesia's woman (abroad crowds): the kurta's body in a hijab, built here
    this._addHijab('woman_kurta', 'woman_hijab');
    this.keys = Object.keys(this.bodies);
    this.faces = faceAtlas(lite ? 512 : 1024);
    this.bones = this._boneTexture();
  }

  /** Her thighs drawn in a little above the kurta's hem, so that they never come through the front of it in a stride. */
  _underKurta(key, hem = 0.5) {
    const src = this.bodies[key];
    if (!src || src.lods.some((g) => !g)) return;
    const R = src.rig.rest, v = new THREE.Vector3(), q = new THREE.Vector3(), d = new THREE.Vector3();
    src.lods = src.lods.map((g0, l) => {
      const g = new THREE.BufferGeometry().copy(g0), P = g.attributes.position, I = g.attributes.aInfo;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i);
        if (Math.round(I.getX(i) * 255) !== 2 || v.y < hem) continue;
        // (towards the bone: the thigh's, or above it the middle of her hips on that side)
        const [a, b] = v.x > 0 ? [R[J.L_UP], R[J.L_LEG]] : [R[J.R_UP], R[J.R_LEG]];
        const along = q.subVectors(v, a).dot(d.subVectors(b, a)) / d.lengthSq();
        q.copy(a).addScaledVector(d, Math.max(0, Math.min(1, along)));
        const { thin, front } = UNDER_KURTA[l], k = 1 - thin * Math.min(1, (v.y - hem) / 0.12);
        P.setXYZ(i, q.x + (v.x - q.x) * k, v.y, q.z + Math.min(front, (v.z - q.z) * k));
      }
      return g;
    });
  }

  /**
   * A woman in a hijab, as most women in West Java wear it, made from the
   * tunic-and-trousers body: her own body and pose, and over her head a scarf
   * of cloth (the trim's colour) closed round the face, covering the hair, the
   * ears and the neck, falling over the shoulders and the chest. The scarf is
   * skinned to the head, the neck and the upper chest, so it moves with her.
   * (The crowd colours her tunic and trousers alike, a long dress.)
   */
  _addHijab(from, key) {
    const src = this.bodies[from];
    if (!src || src.lods.some((g) => !g)) return;
    const rest = src.rig.rest;
    // the head's size, from its own vertices
    const g0 = src.lods[0];
    const p = g0.attributes.position, jn = g0.attributes.aJoint, wt = g0.attributes.aWeight;
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) if (Math.round(jn.getX(i)) === J.HEAD && wt.getX(i) > 0.6) box.expandByPoint(v.fromBufferAttribute(p, i));
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const r = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const shoulder = { x: Math.max(0.15, Math.abs(rest[J.L_SH].x - rest[J.R_SH].x) / 2 + 0.03), y: (rest[J.L_SH].y + rest[J.R_SH].y) / 2 };
    const lods = src.lods.map((g, l) => {
      const h = hijabGeometry(c, r, shoulder, [[22, 16], [14, 10], [8, 6]][l]);
      const b = g.clone();
      // her hair tucked in under the scarf: drawn in towards the head's middle, inside the shell
      const bp = b.attributes.position, bi = b.attributes.aInfo;
      for (let i = 0; i < bp.count; i++) {
        if (Math.round(bi.getX(i) * 255) !== 3) continue;
        bp.setXYZ(i, c.x + (bp.getX(i) - c.x) * 0.62, Math.max(c.y - r.y * 0.4, c.y + (bp.getY(i) - c.y) * 0.62), c.z + (bp.getZ(i) - c.z) * 0.62);
      }
      return mergeGeometries([b, h]);
    });
    this.bodies[key] = { key, female: true, height: src.height, rig: src.rig, lods };
  }

  /**
   * A woman in a short-sleeved blouse and trousers, as on any Bangkok street, cut from the
   * tunic-and-trousers body: the tunic ends in a straight hem at her hips (the trousers under it
   * go up to the waist), its sleeves above the elbow, and what was sleeve below that is her arm.
   */
  _addBlouse(from, key, { hem = 0.79, sleeve = 0.66 } = {}) {
    const src = this.bodies[from];
    if (!src || src.lods.some((g) => !g)) return;
    const R = src.rig.rest;
    const ARM = new Set([J.L_ARM, J.L_FORE, J.L_HAND, J.R_ARM, J.R_FORE, J.R_HAND]);
    const arm = [[J.L_ARM, J.L_FORE, J.L_HAND], [J.R_ARM, J.R_FORE, J.R_HAND]].map(([a, b, c]) => ({ a: R[a], b: R[b], c: R[c], d: R[b].clone().sub(R[a]) }));
    const v = new THREE.Vector3(), q = new THREE.Vector3();
    const lods = src.lods.map((g) => {
      const onArm = (V) => ARM.has(Math.round(V.aJoint[0]));
      let T = triangles(g);
      T = waistUp(T, hem, [R[J.L_UP], R[J.R_UP]]);
      T = cutPart(T, 1, (V) => (onArm(V) ? 1 : V.position[1] - hem), null);
      T = cutPart(T, 1, (V) => {
        if (!onArm(V)) return 1;
        const A = arm[V.position[0] > 0 ? 0 : 1];
        return sleeve - v.set(...V.position).sub(A.a).dot(A.d) / A.d.lengthSq();
      }, (V) => {
        // (skin now: drawn in round the bone, an arm rather than a sleeve)
        const A = arm[V.position[0] > 0 ? 0 : 1];
        v.set(...V.position);
        const low = v.clone().sub(A.b).dot(A.d) > 0;
        const [m, n] = low ? [A.b, A.c] : [A.a, A.b];
        q.copy(n).sub(m);
        const t = Math.max(0, Math.min(1, v.clone().sub(m).dot(q) / q.lengthSq()));
        q.multiplyScalar(t).add(m);
        v.sub(q).multiplyScalar(0.76).add(q);
        return { ...V, position: [v.x, v.y, v.z], aInfo: [0, V.aInfo[1], 0, 1] };
      });
      // and a round neck, higher behind: what the tunic left bare of her back, her chest and the
      // points of her shoulders is blouse too, up to a clean edge
      T = cutPart(T, 0, (V) => {
        const [x, y, z] = V.position;
        if (!onArm(V)) return y - neckline(x, z);
        const A = arm[x > 0 ? 0 : 1];
        return v.set(x, y, z).sub(A.a).dot(A.d) / A.d.lengthSq() - sleeve;
      }, (V) => ({ ...V, aInfo: [1 / 255, Math.max(0.85, V.aInfo[1]), 0, 1] }));
      return fromTriangles(T);
    });
    this.bodies[key] = { key, female: true, height: src.height, rig: src.rig, lods };
  }

  /** A loaded mesh as plain floats, in metres, attributes under the shader's names. */
  _geometry(mesh) {
    const src = mesh.geometry;
    const g = new THREE.BufferGeometry();
    const plain = (a) => {
      const out = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
      return new THREE.BufferAttribute(out, a.itemSize);
    };
    const pos = plain(src.attributes.position);
    pos.applyMatrix4(mesh.matrixWorld);
    g.setAttribute('position', pos);
    g.setAttribute('normal', plain(src.attributes.normal));
    g.setAttribute('uv', plain(src.attributes.uv));
    g.setAttribute('aJoint', plain(src.attributes._jnt));
    g.setAttribute('aWeight', plain(src.attributes._wgt));
    g.setAttribute('aInfo', plain(src.attributes._info));
    g.setIndex(src.index.clone());
    g.computeBoundingSphere();
    return g;
  }

  /** Every clip of every body, solved once, as a texture of skin matrices. Rows: frames; 3 texels a joint. */
  _boneTexture() {
    const rows = this.keys.length * CLIP_NAMES.length * CLIP_FRAMES;
    const data = new Float32Array(BONE_TEXELS * rows * 4);
    const m = new Float32Array(JOINT_COUNT * 12);
    this.rowOf = {};
    let row = 0;
    for (const key of this.keys) {
      const { rig } = this.bodies[key];
      this.rowOf[key] = {};
      for (const name of CLIP_NAMES) {
        this.rowOf[key][name] = row;
        for (let f = 0; f < CLIP_FRAMES; f++, row++) {
          rig.solve(CLIPS[name].pose(rig, f / CLIP_FRAMES)).matrices(m, 0);
          data.set(m, row * BONE_TEXELS * 4);
        }
      }
    }
    const t = new THREE.DataTexture(data, BONE_TEXELS, rows, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  }
}

/** Under a kurta, by level of detail: how much of a thigh's thickness is drawn in, and how far before its bone its front may come (m). The coarser the cloth, the more it cuts its corners. */
const UNDER_KURTA = [{ thin: 0.2, front: 1 }, { thin: 0.3, front: 0.005 }, { thin: 0.3, front: 0.005 }];

/** A round neck, higher behind: how high the cloth goes on her at (x, z). */
const neckline = (x, z) => 1.292 - z * 0.42 - Math.abs(x) * 0.12;

const ATTRS = ['position', 'normal', 'uv', 'aJoint', 'aWeight', 'aInfo'];
/** A geometry's triangles, each corner its own { attribute: [numbers] }. */
function triangles(g) {
  const ix = g.index.array, out = [];
  const corner = (i) => Object.fromEntries(ATTRS.map((k) => {
    const a = g.attributes[k], z = a.itemSize;
    return [k, Array.from(a.array.subarray(i * z, i * z + z))];
  }));
  for (let t = 0; t < ix.length; t += 3) out.push([corner(ix[t]), corner(ix[t + 1]), corner(ix[t + 2])]);
  return out;
}
/**
 * Trousers whose top edge was hidden under a long tunic, and runs up and down as it likes, carried
 * straight up to a waist above a hem at that height; from just under it they are drawn in towards
 * the hips' middle on either side, so that no thigh comes through the cloth over it.
 */
function waistUp(T, hem, hips) {
  const at = (V) => V.position.map((x) => Math.round(x * 2000)).join(), legs = T.filter((t) => t.every((V) => Math.round(V.aInfo[0] * 255) === 2)), edges = new Map();
  for (const t of legs) for (let k = 0; k < 3; k++) {
    const a = t[k], b = t[(k + 1) % 3], key = [at(a), at(b)].sort().join('|');
    if (edges.has(key)) edges.set(key, null);
    else edges.set(key, [a, b]);
  }
  const top = hem + 0.04, up = (V) => ({ ...V, position: [V.position[0], top, V.position[2]] }), add = [];
  for (const e of edges.values()) {
    if (!e || e.some((V) => V.position[1] < hem - 0.12 || V.position[1] > top - 0.002)) continue;
    const [a, b] = e, A = up(a), B = up(b);
    add.push([b, a, A], [b, A, B]);
  }
  const inside = (V) => {
    const [x, y, z] = V.position, k = 0.12 * Math.max(0, Math.min(1, (y - hem + 0.015) / 0.03)), H = hips[x > 0 ? 0 : 1];
    return k ? { ...V, position: [x + (H.x - x) * k, y, z + (H.z - z) * k] } : V;
  };
  return T.concat(add).map((t) => (Math.round(t[0].aInfo[0] * 255) === 2 ? t.map(inside) : t));
}
/** Those of one part cut along f = 0, straight whatever way they run: past it (f < 0) each corner goes through turn, or is dropped. */
function cutPart(T, part, f, turn) {
  const out = [];
  const mix = (a, b, t) => {
    const near = t < 0.5 ? a : b, o = {};
    for (const k of ATTRS) o[k] = k === 'aJoint' || k === 'aWeight' ? near[k] : a[k].map((x, i) => x + (b[k][i] - x) * t);
    o.aInfo[0] = near.aInfo[0];
    return o;
  };
  const fan = (P) => {
    for (let k = 1; k + 1 < P.length; k++) out.push([P[0], P[k], P[k + 1]]);
  };
  for (const tri of T) {
    if (tri.some((V) => Math.round(V.aInfo[0] * 255) !== part)) {
      out.push(tri);
      continue;
    }
    const d = tri.map(f), keep = [], past = [];
    for (let k = 0; k < 3; k++) {
      const a = tri[k], b = tri[(k + 1) % 3], da = d[k], db = d[(k + 1) % 3];
      (da >= 0 ? keep : past).push(a);
      if (da >= 0 !== db >= 0) {
        const m = mix(a, b, da / (da - db));
        keep.push(m);
        past.push(m);
      }
    }
    fan(keep);
    if (turn) fan(past.map(turn));
  }
  return out;
}
function fromTriangles(T) {
  const g = new THREE.BufferGeometry();
  // (corners that are the same one again, once)
  const seen = new Map(), idx = [], rows = [];
  for (const tri of T) for (const V of tri) {
    const key = V.position.map((x) => Math.round(x * 1e5)).join() + '|' + V.normal.map((x) => Math.round(x * 50)).join() + '|' + Math.round(V.aInfo[0] * 255);
    let i = seen.get(key);
    if (i === undefined) {
      seen.set(key, (i = rows.length));
      rows.push(V);
    }
    idx.push(i);
  }
  for (const k of ATTRS) g.setAttribute(k, new THREE.Float32BufferAttribute(rows.flatMap((V) => V[k]), rows[0][k].length));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/**
 * The scarf: a shell round the head (an ellipsoid a little over the head's
 * size, the face left open in front), and its fall from the neck over the
 * shoulders to the chest. Attributes as a body's: part 5 (the trim's colour).
 */
function hijabGeometry(c, r, shoulder, [ws, hs]) {
  const parts = [];
  const info = (n) => new THREE.BufferAttribute(new Float32Array(n * 4).map((_, k) => (k % 4 === 0 ? 5 / 255 : 0)), 4);
  const skin = (g, j0, j1, w0) => {
    const n = g.attributes.position.count;
    g.setAttribute('aJoint', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, k) => [j0, j1, 0, 0][k % 4]), 4));
    g.setAttribute('aWeight', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, k) => [w0, 1 - w0, 0, 0][k % 4]), 4));
    g.setAttribute('aInfo', info(n));
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    return g;
  };
  // the shell: everything but the face's window (in front, from the brows to the chin)
  {
    const sph = new THREE.SphereGeometry(1, ws, hs).toNonIndexed();
    const pos = sph.attributes.position;
    const keep = [];
    const d = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 3) {
      d.set(0, 0, 0);
      for (let k = 0; k < 3; k++) d.x += pos.getX(i + k), d.y += pos.getY(i + k), d.z += pos.getZ(i + k);
      d.normalize();
      const face = d.z > 0.42 && d.y > -0.55 && d.y < 0.46 && Math.abs(d.x) < 0.66;
      if (!face) for (let k = 0; k < 3; k++) keep.push(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
    g.scale(r.x * 1.16, r.y * 1.1, r.z * 1.14);
    g.translate(c.x, c.y + r.y * 0.04, c.z - r.z * 0.04);
    g.computeVertexNormals();
    parts.push(skin(g, J.HEAD, J.HEAD, 1));
  }
  // the fall: a short cape from under the head over the shoulders, a little longer in
  // front where it covers the top of the chest (not a bell: it lies on her)
  {
    const top = c.y - r.y * 0.62;
    const bottom = shoulder.y - 0.05;
    const g = new THREE.CylinderGeometry(r.x * 1.02, shoulder.x * 0.95, Math.max(0.05, top - bottom), Math.max(8, ws), 3, true);
    const zc = c.z - r.z * 0.1;
    g.translate(c.x, (top + bottom) / 2, zc);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const k = (top - pos.getY(i)) / Math.max(0.05, top - bottom); // 0 at the neck, 1 at the shoulders
      // (front to back it is a body's depth, not a round tube)
      pos.setZ(i, zc + (pos.getZ(i) - zc) * (1 - 0.32 * k));
      // the front edge hangs lower over the chest, the back over the shoulder blades a little
      if (pos.getZ(i) > zc) pos.setY(i, pos.getY(i) - k * 0.055 * Math.min(1, (pos.getZ(i) - zc) / 0.08));
      else pos.setY(i, pos.getY(i) - k * 0.03);
    }
    g.computeVertexNormals();
    // (its top moves with the head and neck, its foot with the chest)
    const ng = g.toNonIndexed();
    skin(ng, J.HEAD, J.NECK, 1);
    const fj = ng.attributes.aJoint, fw = ng.attributes.aWeight, fp = ng.attributes.position;
    for (let i = 0; i < fp.count; i++) {
      const up = (fp.getY(i) - bottom) / (top - bottom) > 0.5;
      fj.setXYZW(i, up ? J.HEAD : J.SPINE2, J.NECK, 0, 0);
      fw.setXYZW(i, up ? 0.55 : 0.85, up ? 0.45 : 0.15, 0, 0);
    }
    parts.push(ng);
  }
  const out = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  // (indexed, as the body it joins)
  const idx = new Array(out.attributes.position.count).fill(0).map((_, i) => i);
  out.setIndex(idx);
  return out;
}

let lib = null;
let loading = null;

/** Load the bodies (once). Await before anything builds a person. */
export function loadPeople(opts) {
  loading ||= new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync(url)
    .then((gltf) => (lib = new PeopleLib(gltf, opts)));
  return loading;
}

export const peopleLib = () => lib;
