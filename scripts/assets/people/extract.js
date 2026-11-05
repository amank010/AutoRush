// Runs in a browser (see build.mjs): reads a reference model, keeps only its
// shape, and hands back three simplified, re-weighted levels of detail.
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptSimplifier } from 'meshoptimizer';
import { BODIES, JOINTS, PARENTS, PART } from './bodies.js';

const J = new Map(JOINTS.map((n, i) => [n, i]));
const canon = (name) => {
  const n = name.replace(/^mixamorig[:_]?/, '').replace(/_\d+$/, '').replace(/_end.*$/i, '');
  if (J.has(n)) return J.get(n);
  if (/^(Left|Right)Hand/.test(n)) return J.get(n.startsWith('Left') ? 'LeftHand' : 'RightHand');
  if (/^(Left|Right)Toe/.test(n)) return J.get(n.startsWith('Left') ? 'LeftToeBase' : 'RightToeBase');
  if (/^Neck/.test(n)) return J.get('Neck');
  if (/^HeadTop|^Head/.test(n)) return J.get('Head');
  return -1;
};

/** Fingers half curled (a relaxed hand), about the line across the knuckles. */
function relaxHands(bones) {
  const by = new Map(bones.map((b) => [b.name.replace(/^mixamorig[:_]?/, '').replace(/_\d+$/, ''), b]));
  const up = (b) => b.updateWorldMatrix(true, false);
  const wp = (b) => { up(b); return new THREE.Vector3().setFromMatrixPosition(b.matrixWorld); };
  for (const side of ['Left', 'Right']) {
    const index = by.get(side + 'HandIndex1');
    const pinky = by.get(side + 'HandPinky1');
    const hand = by.get(side + 'Hand');
    if (!index || !pinky || !hand) continue;
    const across = wp(index).sub(wp(pinky)).normalize();
    const along = wp(by.get(side + 'HandMiddle1') || index).sub(wp(hand)).normalize();
    // the palm's side: down in a T-pose, and bend towards it
    let palm = new THREE.Vector3().crossVectors(along, across).normalize();
    if (palm.y > 0) palm.negate();
    const axis = new THREE.Vector3().crossVectors(along, palm).normalize();
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) {
      for (let k = 1; k <= 3; k++) {
        const b = by.get(`${side}Hand${f}${k}`);
        if (!b) continue;
        const pq = new THREE.Quaternion();
        b.parent.getWorldQuaternion(pq);
        const bq = new THREE.Quaternion();
        b.getWorldQuaternion(bq);
        const R = new THREE.Quaternion().setFromAxisAngle(axis, k === 1 ? 0.55 : 0.7);
        b.quaternion.copy(pq.clone().invert().multiply(R).multiply(bq));
        b.updateMatrixWorld(true);
      }
    }
  }
}

function sampler(tex) {
  const img = tex?.image;
  if (!img || !img.width) return null;
  const c = document.createElement('canvas');
  c.width = Math.min(512, img.width);
  c.height = Math.min(512, img.height);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  const flip = tex.flipY;
  return (u, v) => {
    u = u - Math.floor(u);
    v = v - Math.floor(v);
    if (flip) v = 1 - v;
    const i = (Math.floor(v * (c.height - 1)) * c.width + Math.floor(u * (c.width - 1))) * 4;
    return [d[i] / 255, d[i + 1] / 255, d[i + 2] / 255];
  };
}
const hsl = ([r, g, b]) => {
  const c = new THREE.Color(r, g, b);
  const o = {};
  c.getHSL(o, THREE.LinearSRGBColorSpace);
  return o;
};

/**
 * The model as one list of triangles, in metres, feet on the ground, facing
 * +z: each corner's position, joints and weights; each triangle's part.
 */
async function read(spec) {
  const url = '/people/' + encodeURIComponent(spec.file);
  const raw = spec.file.endsWith('.fbx') ? await new FBXLoader().loadAsync(url) : (await new GLTFLoader().loadAsync(url)).scene;
  raw.updateMatrixWorld(true);
  await new Promise((r) => setTimeout(r, 2500)); // (embedded FBX textures finish decoding)
  // one figure (a file can hold two, each with its own skeleton)
  const skeletons = [];
  raw.traverse((o) => {
    if (o.isSkinnedMesh && !skeletons.some((s) => s.bones[0].uuid === o.skeleton.bones[0].uuid)) skeletons.push(o.skeleton);
  });
  const meshes = [];
  raw.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    if (spec.skeleton !== undefined && o.skeleton.bones[0].uuid !== skeletons[spec.skeleton].bones[0].uuid) return;
    meshes.push(o);
  });
  // ready for use: this pose is what the weights are measured from
  const handsDone = new Set();
  for (const m of meshes) {
    if (handsDone.has(m.skeleton.bones[0].uuid)) continue;
    handsDone.add(m.skeleton.bones[0].uuid);
    relaxHands(m.skeleton.bones);
  }
  raw.updateMatrixWorld(true);
  for (const m of meshes) m.skeleton.update();
  // joints, from the first mesh that has them
  const rest = JOINTS.map(() => null);
  for (const m of meshes) {
    for (const b of m.skeleton.bones) {
      const k = canon(b.name);
      const n = b.name.replace(/^mixamorig[:_]?/, '').replace(/_\d+$/, '');
      if (k >= 0 && JOINTS[k] === n && !rest[k]) rest[k] = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
    }
  }
  if (rest.some((r) => !r)) throw new Error(`${spec.file}: missing joints ${JOINTS.filter((_, i) => !rest[i])}`);
  // measure the figure
  const v = new THREE.Vector3();
  let ymin = Infinity;
  let ymax = -Infinity;
  for (const m of meshes) {
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i += 7) {
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
      ymin = Math.min(ymin, v.y);
      ymax = Math.max(ymax, v.y);
    }
  }
  const scale = spec.height / (ymax - ymin);
  const origin = new THREE.Vector3(rest[0].x, ymin, rest[0].z);
  const toM = (p) => p.sub(origin).multiplyScalar(scale);
  const joints = rest.map((r) => toM(r.clone()).toArray());
  const tris = { pos: [], jnt: [], wgt: [], part: [], mesh: [] };
  const landmarks = { eyes: [], teeth: [] };
  const names = [];
  const scalp = [];
  meshes.forEach((m, mi) => {
    const g = m.geometry;
    const P = g.attributes.position;
    const SI = g.attributes.skinIndex;
    const SW = g.attributes.skinWeight;
    const UV = g.attributes.uv;
    const idx = g.index;
    const mats = [].concat(m.material);
    const samplers = mats.map((mat) => sampler(mat.map));
    // each source bone -> a joint (its own, or the nearest parent that is one)
    const remap = m.skeleton.bones.map((b) => {
      for (let o = b; o; o = o.parent) {
        const k = o.isBone ? canon(o.name) : -1;
        if (k >= 0) return k;
      }
      return 0;
    });
    const groups = g.groups.length ? g.groups : [{ start: 0, count: idx ? idx.count : P.count, materialIndex: 0 }];
    names.push(`${m.name}:${mats.map((x) => x.name).join('+')}`);
    const a = new THREE.Vector3();
    for (const gr of groups) {
      const mat = mats[gr.materialIndex] || mats[0];
      const smp = samplers[gr.materialIndex] || samplers[0];
      for (let t = gr.start; t < gr.start + gr.count; t += 3) {
        const c = [0, 1, 2].map((k) => (idx ? idx.getX(t + k) : t + k));
        const pts = c.map((vi) => toM(m.getVertexPosition(vi, new THREE.Vector3()).applyMatrix4(m.matrixWorld)));
        if (/Teeth/i.test(m.name) || /material_0/.test(mat.name)) landmarks.teeth.push(...pts.map((q) => q.toArray()));
        const cy = (pts[0].y + pts[1].y + pts[2].y) / 3;
        let col = [0.5, 0.5, 0.5];
        if (smp && UV) {
          col = [0, 0, 0];
          for (const vi of c) {
            const s = smp(UV.getX(vi), UV.getY(vi));
            col = col.map((q, k) => q + s[k] / 3);
          }
        }
        const lum = 0.2126 * col[0] + 0.7152 * col[1] + 0.0722 * col[2];
        const h = hsl(col);
        // (how much of this triangle goes with the arms: a sleeve, rather than what's beside it)
        let arm = 0;
        for (const vi of c) for (let q = 0; q < 4; q++) if (ARM_JOINTS.has(remap[SI.getComponent(vi, q)])) arm += SW.getComponent(vi, q) / 3;
        const part = spec.part(m.name, cy, lum, h.s, h.h, mat.name, mi, arm);
        if (part < 0) continue;
        for (let k = 0; k < 3; k++) {
          const vi = c[k];
          tris.pos.push(pts[k].x, pts[k].y, pts[k].z);
          const w = [];
          for (let q = 0; q < 4; q++) {
            const wt = SW.getComponent(vi, q);
            if (wt > 0) w.push([remap[SI.getComponent(vi, q)], wt]);
          }
          const merged = new Map();
          for (const [jj, wt] of w) merged.set(jj, (merged.get(jj) || 0) + wt);
          const sorted = [...merged].sort((x, y) => y[1] - x[1]).slice(0, 4);
          const sum = sorted.reduce((s, x) => s + x[1], 0) || 1;
          for (let q = 0; q < 4; q++) {
            tris.jnt.push(sorted[q]?.[0] ?? 0);
            tris.wgt.push((sorted[q]?.[1] ?? 0) / sum);
          }
        }
        // hair painted on the scalp (no hair mesh of its own): dark, and (decided below) above the brow
        if (spec.hairFromScalp && part === PART.SKIN && /Head/.test(m.name) && lum < 0.22) scalp.push([tris.part.length, cy, (pts[0].z + pts[1].z + pts[2].z) / 3]);
        tris.part.push(part);
        tris.mesh.push(mi);
        if (part === PART.EYE) landmarks.eyes.push(...pts.map((q) => q.toArray()));
      }
    }
    void a;
  });
  const eyeTop = Math.max(...landmarks.eyes.map((p) => p[1]));
  for (const [t, cy, cz] of scalp) if (cy > eyeTop + 0.035 || (cy > eyeTop - 0.03 && cz < joints[5][2] - 0.02)) tris.part[t] = PART.HAIR;
  if (spec.cap) addCap(tris, joints, eyeTop, meshes.length);
  if (spec.belt) addBelt(tris, spec.belt, meshes.length);
  return { joints, tris, landmarks, names };
}

/**
 * A peaked cap, modelled here and not from any file: a band round the head just above
 * the brow, a crown flaring out over it, a stiff visor over the eyes, a chin strap
 * laid across the front of the band. All of it on the head joint. It fits the head as measured.
 */
function addCap(tris, joints, eyeTop, mesh) {
  let [x0, x1, z0, z1, top] = [Infinity, -Infinity, Infinity, -Infinity, -Infinity];
  for (let t = 0; t < tris.part.length; t++) {
    if (tris.part[t] !== PART.SKIN && tris.part[t] !== PART.HAIR) continue;
    for (let k = 0; k < 3; k++) {
      const x = tris.pos[t * 9 + k * 3], y = tris.pos[t * 9 + k * 3 + 1], z = tris.pos[t * 9 + k * 3 + 2];
      if (y < eyeTop) continue;
      top = Math.max(top, y);
      if (y > eyeTop + 0.07) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
  }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const rx = (x1 - x0) / 2 + 0.008, rz = (z1 - z0) / 2 + 0.008;
  const tri = (a, b, c) => {
    for (const p of [a, b, c]) {
      tris.pos.push(p[0], p[1], p[2]);
      tris.jnt.push(5, 0, 0, 0);
      tris.wgt.push(1, 0, 0, 0);
    }
    tris.part.push(PART.HAT);
    tris.mesh.push(mesh);
  };
  const quad = (a, b, c, d) => {
    tri(a, b, c);
    tri(a, c, d);
  };
  const N = 28;
  const ringAt = (y, kx, kz = kx, dz = 0) => Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2;
    return [cx + Math.sin(a) * rx * kx, y, cz + dz + Math.cos(a) * rz * kz];
  });
  // up from the band, out to the crown's rim, back in over the top (higher in front), closed off
  const y0 = eyeTop + 0.036;
  const rings = [ringAt(y0, 1), ringAt(y0 + 0.03, 1.005), ringAt(y0 + 0.038, 1.035), ringAt(top + 0.002, 1.16, 1.2, 0.01), ringAt(top + 0.018, 1.15, 1.19, 0.01), ringAt(top + 0.026, 0.74, 0.76, 0.006)];
  for (let r = 0; r + 1 < rings.length; r++) {
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      quad(rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i]);
    }
  }
  const lid = [cx, top + 0.029, cz + 0.006];
  for (let i = 0; i < N; i++) tri(rings[5][i], rings[5][(i + 1) % N], lid);
  const under = [cx, y0, cz];
  for (let i = 0; i < N; i++) tri(rings[0][(i + 1) % N], rings[0][i], under);
  // the visor: a stiff curved plate out over the eyes, its front edge lower
  const V = 12;
  const plate = (lift) => Array.from({ length: V + 1 }, (_, i) => {
    const a = ((i / V) - 0.5) * 2.1;
    const inner = [cx + Math.sin(a) * rx * 0.99, y0 + 0.006 + lift, cz + Math.cos(a) * rz * 0.99];
    const outer = [cx + Math.sin(a) * rx * 1.1, y0 - 0.01 + lift, cz + Math.cos(a) * (rz + 0.06)];
    return [inner, outer];
  });
  const hi = plate(0.008);
  const lo = plate(0);
  for (let i = 0; i < V; i++) {
    quad(hi[i][0], hi[i + 1][0], hi[i + 1][1], hi[i][1]);
    quad(lo[i][1], lo[i + 1][1], lo[i + 1][0], lo[i][0]);
    quad(hi[i][1], hi[i + 1][1], lo[i + 1][1], lo[i][1]);
  }
  quad(hi[0][0], hi[0][1], lo[0][1], lo[0][0]);
  quad(hi[V][1], hi[V][0], lo[V][0], lo[V][1]);
}

/**
 * A belt, modelled here to the waist as measured: a clean band round it. Picked out of
 * the clothes' triangles instead it comes out with a saw's edge.
 */
function addBelt(tris, [y0, y1], mesh) {
  const N = 28;
  let [cx, cz, count] = [0, 0, 0];
  const near = [];
  for (let t = 0; t < tris.part.length; t++) {
    if (tris.part[t] !== PART.TOP && tris.part[t] !== PART.BOTTOM) continue;
    for (let k = 0; k < 3; k++) {
      const c = (t * 3 + k) * 3;
      const y = tris.pos[c + 1];
      if (y < y0 - 0.03 || y > y1 + 0.03) continue;
      near.push(tris.pos[c], tris.pos[c + 2]);
      cx += tris.pos[c];
      cz += tris.pos[c + 2];
      count++;
    }
  }
  cx /= count;
  cz /= count;
  // how far the clothes reach, by direction
  const R = new Float32Array(N);
  for (let i = 0; i < near.length; i += 2) {
    const dx = near[i] - cx, dz = near[i + 1] - cz;
    const a = Math.floor(((Math.atan2(dx, dz) + Math.PI * 2) / (Math.PI * 2)) * N) % N;
    R[a] = Math.max(R[a], Math.hypot(dx, dz));
  }
  const fill = R.map((r, i) => r || Math.max(R[(i + 1) % N], R[(i + N - 1) % N]));
  // (never inside the clothes: a simplified shirt bulges between what was measured here)
  const smooth = fill.map((r, i) => Math.max(fill[(i + N - 2) % N], fill[(i + N - 1) % N], r, fill[(i + 1) % N], fill[(i + 2) % N]));
  const ring = (y, grow) => Array.from({ length: N }, (_, i) => {
    const a = ((i + 0.5) / N) * Math.PI * 2 - Math.PI;
    const r = smooth[i] + grow;
    return [cx + Math.sin(a) * r, y, cz + Math.cos(a) * r];
  });
  const rings = [ring(y0, 0.006), ring(y0 + 0.004, 0.014), ring(y1 - 0.004, 0.014), ring(y1, 0.006)];
  const tri = (a, b, c) => {
    for (const p of [a, b, c]) {
      tris.pos.push(p[0], p[1], p[2]);
      tris.jnt.push(0, 0, 0, 0);
      tris.wgt.push(1, 0, 0, 0);
    }
    tris.part.push(PART.TRIM);
    tris.mesh.push(mesh);
  };
  for (let r = 0; r + 1 < rings.length; r++) {
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      tri(rings[r][i], rings[r + 1][i], rings[r + 1][j]);
      tri(rings[r][i], rings[r + 1][j], rings[r][j]);
    }
  }
}

/** Which triangles can be seen from outside at all: one id render from each of many directions. */
function visibleTriangles(tris, parts) {
  const n = tris.part.length;
  const seen = new Uint8Array(n);
  const pos = new Float32Array(tris.pos);
  const col = new Uint8Array(n * 9);
  for (let t = 0; t < n; t++) {
    const id = t + 1;
    for (let k = 0; k < 3; k++) {
      col[t * 9 + k * 3] = id & 255;
      col[t * 9 + k * 3 + 1] = (id >> 8) & 255;
      col[t * 9 + k * 3 + 2] = (id >> 16) & 255;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aId', new THREE.BufferAttribute(col, 3, true));
  const mat = new THREE.ShaderMaterial({
    vertexShader: 'attribute vec3 aId; varying vec3 vId; void main(){ vId=aId; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} ',
    fragmentShader: 'varying vec3 vId; void main(){ gl_FragColor=vec4(vId,1.0);} ',
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const S = 768;
  const rt = new THREE.WebGLRenderTarget(S, S, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
  const r = (window._r ||= new THREE.WebGLRenderer());
  r.setRenderTarget(rt);
  r.setClearColor(0x000000, 1);
  g.computeBoundingBox();
  const c = g.boundingBox.getCenter(new THREE.Vector3());
  const R = g.boundingBox.getSize(new THREE.Vector3()).length() * 0.55;
  const buf = new Uint8Array(S * S * 4);
  const DIRS = 140;
  for (let i = 0; i < DIRS; i++) {
    // a spiral round the sphere
    const y = 1 - (2 * (i + 0.5)) / DIRS;
    const rad = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    const dir = new THREE.Vector3(rad * Math.cos(a), y, rad * Math.sin(a));
    const cam = new THREE.OrthographicCamera(-R, R, R, -R, 0.01, R * 4);
    cam.position.copy(c).addScaledVector(dir, R * 2);
    cam.up.set(Math.abs(y) > 0.95 ? 1 : 0, Math.abs(y) > 0.95 ? 0 : 1, 0);
    cam.lookAt(c);
    r.clear();
    r.render(scene, cam);
    r.readRenderTargetPixels(rt, 0, 0, S, S, buf);
    for (let p = 0; p < buf.length; p += 4) {
      const id = buf[p] | (buf[p + 1] << 8) | (buf[p + 2] << 16);
      if (id) seen[id - 1] = 1;
    }
  }
  r.setRenderTarget(null);
  g.dispose();
  mat.dispose();
  rt.dispose();
  return seen;
}

/** Weld a triangle soup by position; attributes are the first corner's. */
function weld(tris, keep, part) {
  const map = new Map();
  const pos = [];
  const jnt = [];
  const wgt = [];
  const idx = [];
  const n = tris.part.length;
  const Q = 2000; // (half a millimetre)
  for (let t = 0; t < n; t++) {
    if (!keep(t)) continue;
    if (part !== undefined && tris.part[t] !== part) continue;
    for (let k = 0; k < 3; k++) {
      const c = t * 3 + k;
      const x = tris.pos[c * 3];
      const y = tris.pos[c * 3 + 1];
      const z = tris.pos[c * 3 + 2];
      const key = `${Math.round(x * Q)},${Math.round(y * Q)},${Math.round(z * Q)}`;
      let i = map.get(key);
      if (i === undefined) {
        i = pos.length / 3;
        map.set(key, i);
        pos.push(x, y, z);
        for (let q = 0; q < 4; q++) {
          jnt.push(tris.jnt[c * 4 + q]);
          wgt.push(tris.wgt[c * 4 + q]);
        }
      }
      idx.push(i);
    }
  }
  // drop triangles that collapsed in the welding
  const out = [];
  for (let t = 0; t < idx.length; t += 3) if (idx[t] !== idx[t + 1] && idx[t + 1] !== idx[t + 2] && idx[t] !== idx[t + 2]) out.push(idx[t], idx[t + 1], idx[t + 2]);
  return { pos: new Float32Array(pos), jnt: new Uint8Array(jnt), wgt: new Float32Array(wgt), idx: new Uint32Array(out) };
}

/** The outer surface of what's there, as a solid (hair cards and all): a band-limited distance field, flood filled from outside. */
function shrinkWrap(src, voxel, band) {
  const P = src.pos;
  const I = src.idx;
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], P[i + k]); max[k] = Math.max(max[k], P[i + k]); }
  min = min.map((m) => m - band - voxel * 2);
  max = max.map((m) => m + band + voxel * 2);
  const nx = Math.ceil((max[0] - min[0]) / voxel) + 1;
  const ny = Math.ceil((max[1] - min[1]) / voxel) + 1;
  const nz = Math.ceil((max[2] - min[2]) / voxel) + 1;
  const field = new Float32Array(nx * ny * nz).fill(1e3);
  const at = (i, j, k) => i + nx * (j + ny * k);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), cc = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3();
  const tri = new THREE.Triangle();
  for (let t = 0; t < I.length; t += 3) {
    a.fromArray(P, I[t] * 3); b.fromArray(P, I[t + 1] * 3); cc.fromArray(P, I[t + 2] * 3);
    tri.set(a, b, cc);
    const lo = [Math.min(a.x, b.x, cc.x), Math.min(a.y, b.y, cc.y), Math.min(a.z, b.z, cc.z)];
    const hi = [Math.max(a.x, b.x, cc.x), Math.max(a.y, b.y, cc.y), Math.max(a.z, b.z, cc.z)];
    const reach = band + voxel;
    for (let k = Math.max(0, Math.floor((lo[2] - reach - min[2]) / voxel)); k <= Math.min(nz - 1, Math.ceil((hi[2] + reach - min[2]) / voxel)); k++) {
      for (let j = Math.max(0, Math.floor((lo[1] - reach - min[1]) / voxel)); j <= Math.min(ny - 1, Math.ceil((hi[1] + reach - min[1]) / voxel)); j++) {
        for (let i = Math.max(0, Math.floor((lo[0] - reach - min[0]) / voxel)); i <= Math.min(nx - 1, Math.ceil((hi[0] + reach - min[0]) / voxel)); i++) {
          p.set(min[0] + i * voxel, min[1] + j * voxel, min[2] + k * voxel);
          tri.closestPointToPoint(p, q);
          const d = p.distanceTo(q);
          const id = at(i, j, k);
          if (d < field[id]) field[id] = d;
        }
      }
    }
  }
  // flood fill from the corner: whatever it can't reach is inside
  const outside = new Uint8Array(field.length);
  const stack = [0];
  outside[0] = 1;
  while (stack.length) {
    const id = stack.pop();
    const k = Math.floor(id / (nx * ny));
    const j = Math.floor((id - k * nx * ny) / nx);
    const i = id - k * nx * ny - j * nx;
    for (const [di, dj, dk] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const ii = i + di, jj = j + dj, kk = k + dk;
      if (ii < 0 || jj < 0 || kk < 0 || ii >= nx || jj >= ny || kk >= nz) continue;
      const n2 = at(ii, jj, kk);
      if (outside[n2] || field[n2] < band) continue;
      outside[n2] = 1;
      stack.push(n2);
    }
  }
  // value: >0 out in the open, <0 in the solid; surface nets on it
  const val = (i, j, k) => {
    const id = at(i, j, k);
    return outside[id] ? Math.min(field[id], band * 2) - band : Math.min(-0.0001, field[id] - band);
  };
  const vid = new Int32Array(field.length).fill(-1);
  const verts = [];
  const faces = [];
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0;
        const c = [];
        for (let z = 0; z < 2; z++) for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
          const f = val(i + x, j + y, k + z);
          c.push(f);
          if (f < 0) mask |= 1 << (x + 2 * y + 4 * z);
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, m = 0;
        for (const [e0, e1] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) {
          const f0 = c[e0], f1 = c[e1];
          if ((f0 < 0) === (f1 < 0)) continue;
          const u = f0 / (f0 - f1);
          const x0 = e0 & 1, y0 = (e0 >> 1) & 1, z0 = (e0 >> 2) & 1;
          const x1 = e1 & 1, y1 = (e1 >> 1) & 1, z1 = (e1 >> 2) & 1;
          sx += x0 + (x1 - x0) * u; sy += y0 + (y1 - y0) * u; sz += z0 + (z1 - z0) * u; m++;
        }
        vid[at(i, j, k)] = verts.length / 3;
        verts.push(min[0] + (i + sx / m) * voxel, min[1] + (j + sy / m) * voxel, min[2] + (k + sz / m) * voxel);
      }
    }
  }
  const quad = (a0, b0, c0, d0, flip) => {
    if (a0 < 0 || b0 < 0 || c0 < 0 || d0 < 0) return;
    if (flip) faces.push(a0, c0, b0, a0, d0, c0);
    else faces.push(a0, b0, c0, a0, c0, d0);
  };
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const f0 = val(i, j, k) < 0;
        if (f0 !== (val(i + 1, j, k) < 0)) quad(vid[at(i, j - 1, k - 1)], vid[at(i, j, k - 1)], vid[at(i, j, k)], vid[at(i, j - 1, k)], !f0);
        if (f0 !== (val(i, j + 1, k) < 0)) quad(vid[at(i - 1, j, k - 1)], vid[at(i - 1, j, k)], vid[at(i, j, k)], vid[at(i, j, k - 1)], !f0);
        if (f0 !== (val(i, j, k + 1) < 0)) quad(vid[at(i - 1, j - 1, k)], vid[at(i, j - 1, k)], vid[at(i, j, k)], vid[at(i - 1, j, k)], !f0);
      }
    }
  }
  return { pos: new Float32Array(verts), idx: new Uint32Array(faces) };
}

/**
 * Soften a solid and, if it was blown up to close its gaps, bring it back in by `inward`:
 * blowing up and shrinking back (a morphological closing) fills the dents between a garment's
 * layers, which simplified down would read as holes in the cloth.
 */
function relax(m, passes, inward = 0) {
  const n = m.pos.length / 3;
  const nbr = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < m.idx.length; t += 3) {
    const [a, b, c] = [m.idx[t], m.idx[t + 1], m.idx[t + 2]];
    nbr[a].add(b).add(c);
    nbr[b].add(a).add(c);
    nbr[c].add(a).add(b);
  }
  for (let pass = 0; pass < passes; pass++) {
    const next = new Float32Array(m.pos);
    for (let i = 0; i < n; i++) {
      if (!nbr[i].size) continue;
      let [x, y, z] = [0, 0, 0];
      for (const q of nbr[i]) {
        x += m.pos[q * 3];
        y += m.pos[q * 3 + 1];
        z += m.pos[q * 3 + 2];
      }
      const w = 1 / nbr[i].size;
      next[i * 3] = m.pos[i * 3] * 0.4 + x * w * 0.6;
      next[i * 3 + 1] = m.pos[i * 3 + 1] * 0.4 + y * w * 0.6;
      next[i * 3 + 2] = m.pos[i * 3 + 2] * 0.4 + z * w * 0.6;
    }
    m.pos = next;
  }
  if (inward) {
    fullNormals(m, 2);
    // (which way is out: the surface's far side from its middle)
    let [cx, cy, cz] = [0, 0, 0];
    for (let i = 0; i < n; i++) { cx += m.pos[i * 3]; cy += m.pos[i * 3 + 1]; cz += m.pos[i * 3 + 2]; }
    cx /= n; cy /= n; cz /= n;
    let dot = 0;
    for (let i = 0; i < n; i++) dot += (m.pos[i * 3] - cx) * m.nor[i * 3] + (m.pos[i * 3 + 1] - cy) * m.nor[i * 3 + 1] + (m.pos[i * 3 + 2] - cz) * m.nor[i * 3 + 2];
    const out = dot >= 0 ? 1 : -1;
    for (let i = 0; i < n * 3; i++) m.pos[i] -= m.nor[i] * inward * out;
  }
  return m;
}

/** Each new vertex takes the skin weights of the nearest old one. */
function transferWeights(dst, src) {
  const CELL = 0.05;
  const grid = new Map();
  const key = (x, y, z) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
  for (let i = 0; i < src.pos.length / 3; i++) {
    const k = key(src.pos[i * 3], src.pos[i * 3 + 1], src.pos[i * 3 + 2]);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  }
  const n = dst.pos.length / 3;
  dst.jnt = new Uint8Array(n * 4);
  dst.wgt = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = dst.pos[i * 3], y = dst.pos[i * 3 + 1], z = dst.pos[i * 3 + 2];
    let best = -1, bd = Infinity;
    for (let r = 0; r <= 3 && best < 0; r++) {
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) {
        const l = grid.get(key(x + a * CELL, y + b * CELL, z + c * CELL));
        if (!l) continue;
        for (const s of l) {
          const d = (src.pos[s * 3] - x) ** 2 + (src.pos[s * 3 + 1] - y) ** 2 + (src.pos[s * 3 + 2] - z) ** 2;
          if (d < bd) { bd = d; best = s; }
        }
      }
    }
    if (best < 0) best = 0;
    for (let q = 0; q < 4; q++) {
      dst.jnt[i * 4 + q] = src.jnt[best * 4 + q];
      dst.wgt[i * 4 + q] = src.wgt[best * 4 + q];
    }
  }
  return dst;
}

/**
 * Skin lying just under clothes would poke through them once both are
 * simplified: triangles whose corners are all that close to cloth go.
 */
function trimUnderCloth(m, tris, seen, keepAbove, neckX) {
  const CELL = 0.02;
  const R = 0.017;
  const grid = new Set();
  const n = tris.part.length;
  for (let t = 0; t < n; t++) {
    const pt = tris.part[t];
    if (pt !== PART.TOP && pt !== PART.BOTTOM && pt !== PART.TRIM) continue;
    if (!seen[t]) continue;
    for (let k = 0; k < 3; k++) {
      const c = (t * 3 + k) * 3;
      grid.add(`${Math.floor(tris.pos[c] / CELL)},${Math.floor(tris.pos[c + 1] / CELL)},${Math.floor(tris.pos[c + 2] / CELL)}`);
    }
  }
  const near = (i) => {
    const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2];
    for (const dx of [-R, 0, R]) for (const dy of [-R, 0, R]) for (const dz of [-R, 0, R]) {
      if (grid.has(`${Math.floor((x + dx) / CELL)},${Math.floor((y + dy) / CELL)},${Math.floor((z + dz) / CELL)}`)) return true;
    }
    return false;
  };
  const flags = new Int8Array(m.pos.length / 3).fill(-1);
  const test = (i) => (flags[i] >= 0 ? flags[i] : (flags[i] = near(i) ? 1 : 0));
  const idx = [];
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = m.idx[t], b = m.idx[t + 1], c = m.idx[t + 2];
    // (not the neck: a collar stands away from it, and a hole there shows the street behind.
    // Out on the shoulders it goes, whatever the height: there it pokes through a sleeve)
    const y = Math.max(m.pos[a * 3 + 1], m.pos[b * 3 + 1], m.pos[c * 3 + 1]);
    const out = Math.abs((m.pos[a * 3] + m.pos[b * 3] + m.pos[c * 3]) / 3 - neckX) > 0.085;
    if ((y < keepAbove || out) && test(a) && test(b) && test(c)) continue;
    idx.push(a, b, c);
  }
  m.idx = new Uint32Array(idx);
}

/** Little separate bits (bangles, buttons, stray fragments of a hidden surface) go. */
function dropIslands(m) {
  const n = m.pos.length / 3;
  const up = new Int32Array(n).map((_, i) => i);
  const find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = find(m.idx[t]);
    up[find(m.idx[t + 1])] = a;
    up[find(m.idx[t + 2])] = a;
  }
  const size = new Map();
  for (let t = 0; t < m.idx.length; t += 3) size.set(find(m.idx[t]), (size.get(find(m.idx[t])) || 0) + 1);
  const min = Math.max(12, (m.idx.length / 3) * 0.02);
  const idx = [];
  for (let t = 0; t < m.idx.length; t += 3) if (size.get(find(m.idx[t])) >= min) idx.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]);
  m.idx = new Uint32Array(idx);
}

/**
 * The surface's real normals, from every triangle it has: a simplified mesh keeps them,
 * so a few hundred triangles shade like the thousands they came from, in smooth bands
 * instead of facets. Where something folds right back on itself there's no one normal:
 * zero length, and the simplified mesh's own is used.
 */
function fullNormals(m, passes = 6) {
  const nor = new Float32Array(m.pos.length);
  const v = (i) => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
  for (let t = 0; t < m.idx.length; t += 3) {
    const [a, b, c] = [m.idx[t], m.idx[t + 1], m.idx[t + 2]];
    const [A, B, C] = [v(a), v(b), v(c)];
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
    const wx = C[0] - A[0], wy = C[1] - A[1], wz = C[2] - A[2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    for (const i of [a, b, c]) {
      nor[i * 3] += nx;
      nor[i * 3 + 1] += ny;
      nor[i * 3 + 2] += nz;
    }
  }
  const unit = (a) => {
    for (let i = 0; i < a.length; i += 3) {
      const l = Math.hypot(a[i], a[i + 1], a[i + 2]);
      if (l < 1e-9) continue;
      a[i] /= l;
      a[i + 1] /= l;
      a[i + 2] /= l;
    }
    return a;
  };
  unit(nor);
  // softened across the surface: small bumps (a voxel's stair, a sculpt's pores) mean nothing once
  // simplified, and in cel shading they'd show as blotches
  let cur = nor;
  for (let pass = 0; pass < passes; pass++) {
    const sum = new Float32Array(cur);
    for (let t = 0; t < m.idx.length; t += 3) {
      const tri = [m.idx[t], m.idx[t + 1], m.idx[t + 2]];
      for (const a of tri) for (const b of tri) {
        if (a === b) continue;
        sum[a * 3] += cur[b * 3] * 0.5;
        sum[a * 3 + 1] += cur[b * 3 + 1] * 0.5;
        sum[a * 3 + 2] += cur[b * 3 + 2] * 0.5;
      }
    }
    cur = unit(sum);
  }
  m.nor = cur;
  return m;
}

/** Which of a body's meshes is the head (its painted scalp counts as part of the head's shape). */
function headMesh(tris, names) {
  return names.findIndex((n) => /Head/.test(n));
}

/** Only the n biggest connected pieces of a mesh. */
function keepLargest(m, n) {
  const up = new Int32Array(m.pos.length / 3).map((_, i) => i);
  const find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = find(m.idx[t]);
    up[find(m.idx[t + 1])] = a;
    up[find(m.idx[t + 2])] = a;
  }
  const size = new Map();
  for (let t = 0; t < m.idx.length; t += 3) size.set(find(m.idx[t]), (size.get(find(m.idx[t])) || 0) + 1);
  const keep = new Set([...size.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map((e) => e[0]));
  const idx = [];
  for (let t = 0; t < m.idx.length; t += 3) if (keep.has(find(m.idx[t]))) idx.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]);
  m.idx = new Uint32Array(idx);
}

/** Keep the part of a mesh a test on each triangle allows. */
function subset(m, test) {
  const idx = [];
  for (let t = 0; t < m.idx.length; t += 3) if (test(m.idx[t], m.idx[t + 1], m.idx[t + 2])) idx.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]);
  return { ...m, idx: new Uint32Array(idx) };
}

function simplified(m, target, flags, error = 1) {
  const count = Math.min(m.idx.length, target * 3);
  if (count >= m.idx.length) return m.idx;
  const [out] = MeshoptSimplifier.simplify(m.idx, m.pos, 3, count - (count % 3), error, flags);
  return out;
}

const HEM_RANGE = 0.25; // m up from the ground that the hem attribute measures
const ARM_JOINTS = new Set([7, 8, 9, 11, 12, 13]); // (the upper arms down: not the shoulders)

// triangle budgets per level of detail: what each part is worth
const BUDGET = [
  { face: 1500, limbs: 560, [PART.TOP]: 680, [PART.BOTTOM]: 440, [PART.HAIR]: 520, [PART.SHOES]: 190, [PART.TRIM]: 150, [PART.HAT]: 200, [PART.EYE]: 60 },
  { face: 320, limbs: 170, [PART.TOP]: 220, [PART.BOTTOM]: 140, [PART.HAIR]: 110, [PART.SHOES]: 60, [PART.TRIM]: 40, [PART.HAT]: 70, [PART.EYE]: 10 },
  { face: 30, limbs: 90, [PART.TOP]: 70, [PART.BOTTOM]: 50, [PART.HAIR]: 24, [PART.SHOES]: 14, [PART.TRIM]: 14, [PART.HAT]: 16, [PART.EYE]: 0 },
];

/** Simplified parts → one mesh for a level of detail. */
function buildLod(parts, lod, joints, landmarks, hemmed) {
  const HEM = [];
  const POS = [];
  const JNT = [];
  const WGT = [];
  const PRT = [];
  const FACE = [];
  const IDX = [];
  const head = joints[5];
  for (const { part, mesh, key } of parts) {
    const target = BUDGET[lod][key];
    if (!target) continue;
    // (the skin stays joined at the neck; further off, little bits like bangles go)
    const flags = lod === 0 ? ['LockBorder'] : ['Prune'];
    const out = simplified(mesh, target, flags, lod === 2 ? 1 : 0.5);
    const remap = new Map();
    for (const vi of out) {
      if (remap.has(vi)) continue;
      remap.set(vi, POS.length / 3);
      const x = mesh.pos[vi * 3], y = mesh.pos[vi * 3 + 1], z = mesh.pos[vi * 3 + 2];
      POS.push(x, y, z);
      // (how far up a long garment this is, for the border round its hem: see material.js)
      // (a sari's whole cloth stays just under 1, which is how the shader knows to draw its pallu)
      HEM.push(hemmed && (part === PART.TOP || part === PART.BOTTOM) ? Math.min(hemmed === 'sari' ? 0.97 : 1, y / HEM_RANGE) : 1);
      for (let q = 0; q < 4; q++) {
        JNT.push(mesh.jnt[vi * 4 + q]);
        WGT.push(mesh.wgt[vi * 4 + q]);
      }
      // (the scalp: simplified apart from the hair over it, a bit of it can poke through, so that bit is hair)
      PRT.push(key === 'face' && y > landmarks.eyeY + 0.075 ? PART.HAIR : part);
      // painted face: a flat projection from the front, eyes and mouth where the atlas draws them
      // (the front of it only: paint carried round the side of a head by a flat projection is a smear)
      const turned = Math.atan2(Math.abs(x - landmarks.cx), z - head[2] + 0.02);
      const front = (part === PART.SKIN || part === PART.EYE) && y > joints[4][1] - 0.02 && z > head[2] + 0.005 && turned < 0.95 ? 1 : 0;
      const u = 0.5 + ((x - landmarks.cx) / landmarks.eyeDist) * 0.34;
      const v = 0.58 + ((y - landmarks.eyeY) / (landmarks.eyeY - landmarks.mouthY)) * 0.34;
      // (stored in 0..1, the atlas cell being the middle half: quantizes well; nothing off the face needs it)
      const onHead = (part === PART.SKIN || part === PART.EYE) && y > joints[4][1] - 0.03;
      FACE.push(onHead ? Math.max(0, Math.min(1, (u + 0.5) / 2)) : 0, onHead ? Math.max(0, Math.min(1, (v + 0.5) / 2)) : 0, front);
    }
    for (const vi of out) IDX.push(remap.get(vi));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POS), 3));
  geo.setIndex(IDX);
  return { geo, pos: new Float32Array(POS), hem: new Float32Array(HEM), jnt: new Uint8Array(JNT), wgt: new Float32Array(WGT), part: new Uint8Array(PRT), face: new Float32Array(FACE), idx: new Uint32Array(IDX) };
}

/** The simplified surface's normals averaged with their neighbours' (within a part): soft cel bands, no facets. */
function softenNormals(L, passes) {
  for (let pass = 0; pass < passes; pass++) {
    const sum = new Float32Array(L.nor);
    for (let t = 0; t < L.idx.length; t += 3) {
      const tri = [L.idx[t], L.idx[t + 1], L.idx[t + 2]];
      for (const a of tri) for (const b of tri) {
        if (a === b || L.part[a] !== L.part[b]) continue;
        sum[a * 3] += L.nor[b * 3] * 0.5;
        sum[a * 3 + 1] += L.nor[b * 3 + 1] * 0.5;
        sum[a * 3 + 2] += L.nor[b * 3 + 2] * 0.5;
      }
    }
    for (let i = 0; i < sum.length; i += 3) {
      const l = Math.hypot(sum[i], sum[i + 1], sum[i + 2]) || 1;
      L.nor[i] = sum[i] / l;
      L.nor[i + 1] = sum[i + 1] / l;
      L.nor[i + 2] = sum[i + 2] / l;
    }
  }
}

/**
 * A face is lit nearly as a ball would be, the way cel-shaded heads are: one clean soft
 * line between light and shade across it, whatever its few hundred triangles do, and
 * the painted features do the rest. (On its own normals, cel bands break up into blotches.)
 */
function shadeHead(L) {
  if (!L.head) return;
  const [cx, cy, cz, neck] = L.head;
  for (let i = 0; i < L.pos.length / 3; i++) {
    if (L.part[i] !== PART.SKIN) continue;
    const x = L.pos[i * 3] - cx, y = L.pos[i * 3 + 1] - cy, z = L.pos[i * 3 + 2] - cz;
    const w = THREE.MathUtils.smoothstep(L.pos[i * 3 + 1], neck, neck + 0.05) * 0.7;
    if (!w) continue;
    const r = Math.hypot(x, y, z) || 1;
    const nx = L.nor[i * 3] * (1 - w) + (x / r) * w;
    const ny = L.nor[i * 3 + 1] * (1 - w) + (y / r) * w;
    const nz = L.nor[i * 3 + 2] * (1 - w) + (z / r) * w;
    const l = Math.hypot(nx, ny, nz) || 1;
    L.nor.set([nx / l, ny / l, nz / l], i * 3);
  }
}

/** Normals that don't smooth across the parts' seams; ambient occlusion by depth renders. */
function finish(L) {
  L.geo.computeVertexNormals();
  L.nor = new Float32Array(L.geo.attributes.normal.array);
  softenNormals(L, 2);
  shadeHead(L);
  L.geo.attributes.normal.array.set(L.nor);
  const n = L.pos.length / 3;
  const g = L.geo;
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    vertexShader: 'varying float vZ; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); vZ=-mv.z; gl_Position=projectionMatrix*mv; }',
    fragmentShader: 'varying float vZ; void main(){ float f=vZ/8.0; vec3 e=fract(f*vec3(1.0,255.0,65025.0)); e-=e.yzz*vec3(1.0/255.0,1.0/255.0,0.0); gl_FragColor=vec4(e,1.0);} ',
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const S = 512;
  const rt = new THREE.WebGLRenderTarget(S, S, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
  const r = window._r;
  r.setRenderTarget(rt);
  r.setClearColor(0xffffff, 1);
  g.computeBoundingBox();
  const c = g.boundingBox.getCenter(new THREE.Vector3());
  const R = g.boundingBox.getSize(new THREE.Vector3()).length() * 0.55;
  const buf = new Uint8Array(S * S * 4);
  const ao = new Float32Array(n);
  const wsum = new Float32Array(n);
  const DIRS = 90;
  const v = new THREE.Vector3();
  const nv = new THREE.Vector3();
  for (let i = 0; i < DIRS; i++) {
    const y = 1 - (2 * (i + 0.5)) / DIRS;
    const rad = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    const dir = new THREE.Vector3(rad * Math.cos(a), y, rad * Math.sin(a));
    const cam = new THREE.OrthographicCamera(-R, R, R, -R, 0.01, 8);
    cam.position.copy(c).addScaledVector(dir, 4);
    cam.up.set(Math.abs(y) > 0.95 ? 1 : 0, Math.abs(y) > 0.95 ? 0 : 1, 0);
    cam.lookAt(c);
    cam.updateMatrixWorld(true);
    r.clear();
    r.render(scene, cam);
    r.readRenderTargetPixels(rt, 0, 0, S, S, buf);
    const pv = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    for (let k = 0; k < n; k++) {
      nv.fromArray(L.nor, k * 3);
      const ndl = nv.dot(dir);
      if (ndl <= 0.02) continue;
      v.fromArray(L.pos, k * 3);
      const d = (cam.position.x - v.x) * -cam.getWorldDirection(new THREE.Vector3()).x + 0;
      void d;
      const q = v.clone().addScaledVector(nv, 0.012).applyMatrix4(pv);
      const px = Math.floor((q.x * 0.5 + 0.5) * S);
      const py = Math.floor((q.y * 0.5 + 0.5) * S);
      if (px < 0 || py < 0 || px >= S || py >= S) continue;
      const p = (py * S + px) * 4;
      const stored = (buf[p] / 255 + buf[p + 1] / 255 / 255 + buf[p + 2] / 255 / 65025) * 8;
      const here = -v.clone().addScaledVector(nv, 0.012).applyMatrix4(cam.matrixWorldInverse).z;
      wsum[k] += ndl;
      if (here <= stored + 0.006) ao[k] += ndl;
    }
  }
  r.setRenderTarget(null);
  rt.dispose();
  mat.dispose();
  L.ao = new Uint8Array(n);
  // (each corner sampled on its own comes out in blotches, on a collar most of all: a soft pass over them)
  let val = Float32Array.from({ length: n }, (_, k) => Math.min(1, wsum[k] ? (ao[k] / wsum[k]) * 1.2 : 1));
  for (let pass = 0; pass < 3; pass++) {
    const sum = new Float32Array(n);
    const cnt = new Float32Array(n);
    for (let t = 0; t < L.idx.length; t += 3) {
      const tri = [L.idx[t], L.idx[t + 1], L.idx[t + 2]];
      for (const a of tri) for (const b of tri) {
        if (L.part[a] !== L.part[b]) continue;
        sum[a] += val[b];
        cnt[a]++;
      }
    }
    val = val.map((v, k) => (cnt[k] ? sum[k] / cnt[k] : v));
  }
  for (let k = 0; k < n; k++) L.ao[k] = Math.round(255 * val[k]);
}

const b64 = (arr) => {
  const u8 = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  let s = '';
  for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
  return btoa(s);
};

window.buildBody = async (key) => {
  await MeshoptSimplifier.ready;
  const spec = BODIES[key];
  const { joints, tris, landmarks, names } = await read(spec);
  const log = { key, names, tris: tris.part.length };
  // landmarks: the eyes' centres, the mouth
  const eyes = landmarks.eyes;
  const headJ = joints[5];
  const L = eyes.filter((p) => p[0] > headJ[0]);
  const R = eyes.filter((p) => p[0] <= headJ[0]);
  const mean = (l, k) => l.reduce((s, p) => s + p[k], 0) / Math.max(1, l.length);
  const eyeDist = L.length && R.length ? Math.max(0.05, mean(L, 0) - mean(R, 0)) : 0.062;
  const cx = L.length && R.length ? (mean(L, 0) + mean(R, 0)) / 2 : headJ[0];
  const eyeY = eyes.length ? mean(eyes, 1) : headJ[1] + 0.07;
  const teeth = landmarks.teeth;
  const mouthY = teeth.length ? mean(teeth, 1) : eyeY - eyeDist * 1.15;
  const marks = { cx, eyeDist, eyeY, mouthY };
  log.marks = marks;
  // what can't ever be seen goes first: bodies under clothes, the insides of things
  const seen = visibleTriangles(tris);
  log.visible = seen.reduce((a, b) => a + b, 0);
  const parts = [];
  const hasPart = (p) => tris.part.includes(p);
  // keep what is seen, and the triangles touching it: a seam mustn't open up
  for (const p of Object.values(PART)) {
    if (!hasPart(p) || p === PART.EYE) continue; // (eyes are painted on: see faces.js)
    const all = weld(tris, () => true, p);
    if (p === PART.HAIR || p === PART.SHOES || p === PART.HAT || spec.solid?.includes(p)) {
      // hair cards and shells (and fiddly shoes) become one solid of the same shape; so does
      // a garment of many layers (a sari: simplified, its inner folds poke through as shards)
      const cloth = spec.solid?.includes(p);
      const solid = shrinkWrap(all, 0.0085, cloth ? 0.03 : p === PART.HAIR ? 0.007 : 0.008);
      if (cloth) relax(solid, 8, 0.03 - 0.008);
      transferWeights(solid, all);
      parts.push({ part: p, key: p, mesh: solid });
      if (p === PART.HAIR) log.hairRemesh = solid.idx.length / 3;
      continue;
    }
    const m = weld(tris, (t) => seen[t], p);
    if (!m.idx.length) continue;
    if (p === PART.SKIN) trimUnderCloth(m, tris, seen, joints[4][1] - 0.1, joints[4][0]);
    dropIslands(m);
    if (p === PART.TRIM && spec.solid) keepLargest(m, 2); // (a sari's blouse: its two sleeves, no scraps of it poking out through the folds)
    if (p === PART.SKIN) {
      // (head and body overlap down the neck: simplified apart, no gap opens between them)
      const neck = joints[4][1];
      // the head, one smooth closed surface for the face to be painted on. As it comes it has
      // slits (mouth, eyelids, nostrils) that show as dark specks and scars once simplified
      const head = weld(tris, (t) => {
        const part = tris.part[t];
        if (part !== PART.SKIN && !(spec.hairFromScalp && part === PART.HAIR && tris.mesh[t] === headMesh(tris, names))) return false;
        return (tris.pos[t * 9 + 1] + tris.pos[t * 9 + 4] + tris.pos[t * 9 + 7]) / 3 > neck - 0.07;
      });
      const face = relax(shrinkWrap(head, 0.006, 0.0035), 4);
      transferWeights(face, head);
      parts.push({ part: p, key: 'face', mesh: face });
      parts.push({ part: p, key: 'limbs', mesh: subset(m, (a, b, c) => (m.pos[a * 3 + 1] + m.pos[b * 3 + 1] + m.pos[c * 3 + 1]) / 3 <= neck - 0.06) });
    } else parts.push({ part: p, key: p, mesh: m });
  }
  const lods = [0, 1, 2].map((l) => {
    const m = buildLod(parts, l, joints, marks, spec.hem);
    // (the middle of the head, and the neck below which it isn't one)
    m.head = [marks.cx, joints[5][1] + 0.06, joints[5][2] - 0.005, joints[4][1] - 0.015];
    finish(m);
    log['tris' + l] = m.idx.length / 3;
    log['verts' + l] = m.pos.length / 3;
    return {
      pos: b64(m.pos), nor: b64(m.nor), hem: b64(m.hem), jnt: b64(m.jnt), wgt: b64(m.wgt), part: b64(m.part), face: b64(m.face), ao: b64(m.ao), idx: b64(m.idx),
    };
  });
  return { key, log, joints, parents: PARENTS, female: spec.female, height: spec.height, source: spec.source, lods };
};

// a quick look at a level of detail, each part in its own colour
window.preview = (out, lod = 0) => {
  const u8 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const L = out.lods[lod];
  const pos = new Float32Array(u8(L.pos).buffer);
  const nor = new Float32Array(u8(L.nor).buffer);
  const prt = u8(L.part);
  const ao = u8(L.ao);
  const face = new Float32Array(u8(L.face).buffer);
  const idx = new Uint32Array(u8(L.idx).buffer);
  const COL = ['#c98d66', '#c8443a', '#3a55a8', '#1a1412', '#5a3a22', '#e0c040', '#20306a', '#ffffff'].map((c) => new THREE.Color(c));
  const col = new Float32Array(pos.length);
  for (let i = 0; i < prt.length; i++) {
    const c = COL[prt[i]].clone().multiplyScalar(0.35 + 0.65 * (ao[i] / 255));
    const f = face[i * 3 + 2];
    const u = face[i * 3] * 2 - 0.5, v = face[i * 3 + 1] * 2 - 0.5;
    // eye and mouth marks, to see the landmarks line up
    if (f > 0.5 && ((Math.abs(u - 0.33) < 0.03 || Math.abs(u - 0.67) < 0.03) && Math.abs(v - 0.58) < 0.03)) c.setRGB(0, 1, 1);
    if (f > 0.5 && Math.abs(u - 0.5) < 0.12 && Math.abs(v - 0.24) < 0.025) c.setRGB(1, 0, 1);
    col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const r = window._r;
  r.setRenderTarget(null);
  r.setSize(1400, 700);
  if (!r.domElement.parentNode) document.body.appendChild(r.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#7b8494');
  scene.add(new THREE.HemisphereLight(0xffffff, 0x665544, 1.6));
  const d = new THREE.DirectionalLight(0xffffff, 2.0);
  d.position.set(2, 4, 3);
  scene.add(d);
  scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })));
  g.computeBoundingBox();
  const c = g.boundingBox.getCenter(new THREE.Vector3());
  const views = [[0, 0.05, 1.05], [1.2, 0.05, 1.05], [Math.PI, 0.05, 1.05], [0.4, 0.05, 0.26]];
  r.setScissorTest(true);
  r.autoClear = false;
  r.clear();
  views.forEach(([az, el, rad], i) => {
    const W = 350;
    const cam = new THREE.PerspectiveCamera(26, W / 700, 0.01, 50);
    const D = rad / Math.tan(THREE.MathUtils.degToRad(13)) * 1.0;
    const focus = i === 3 ? new THREE.Vector3(out.joints[5][0], out.joints[5][1] + 0.06, out.joints[5][2]) : c;
    cam.position.set(focus.x + D * Math.sin(az), focus.y + D * Math.sin(el), focus.z + D * Math.cos(az));
    cam.lookAt(focus);
    r.setViewport(i * W, 0, W, 700);
    r.setScissor(i * W, 0, W, 700);
    r.clear();
    r.render(scene, cam);
  });
  r.setScissorTest(false);
  r.autoClear = true;
  return r.domElement.toDataURL('image/jpeg', 0.92);
};
window.ready = true;
