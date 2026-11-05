// Runs in a browser (see build.mjs): a reference prop or building -> simplified
// pieces in vertex colours, its textures read once and thrown away.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptSimplifier } from 'meshoptimizer';

function sampler(tex) {
  const img = tex?.image;
  if (!img || !img.width) return null;
  const c = document.createElement('canvas');
  c.width = Math.min(1024, img.width);
  c.height = Math.min(1024, img.height);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  return (u, v) => {
    u -= Math.floor(u);
    v -= Math.floor(v);
    if (tex.flipY) v = 1 - v;
    const i = (Math.floor(v * (c.height - 1)) * c.width + Math.floor(u * (c.width - 1))) * 4;
    return [d[i] / 255, d[i + 1] / 255, d[i + 2] / 255];
  };
}

/** Colours the game's way: fewer, cleaner, bolder (nothing here is the source's texture any more). */
function restyle(rgb, mode) {
  const c = new THREE.Color(rgb[0], rgb[1], rgb[2]);
  const h = {};
  c.getHSL(h, THREE.LinearSRGBColorSpace);
  if (mode === 'grey') return [h.l, h.l, h.l];
  const hue = Math.round(h.h * 14) / 14;
  const sat = Math.min(1, Math.round(h.s * 5) / 5 * 1.1);
  const lum = Math.round(h.l * 7) / 7;
  c.setHSL(hue, sat, Math.max(0.05, lum), THREE.LinearSRGBColorSpace);
  return [c.r, c.g, c.b];
}

const b64 = (arr) => {
  const u8 = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  let s = '';
  for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
  return btoa(s);
};

window.buildProp = async (spec) => {
  await MeshoptSimplifier.ready;
  const raw = (await new GLTFLoader().loadAsync(`/env/${encodeURIComponent(spec.file)}`)).scene;
  raw.updateMatrixWorld(true);
  await new Promise((r) => setTimeout(r, 800));
  const groups = {};
  const v = new THREE.Vector3();
  const box = new THREE.Box3();
  raw.traverse((o) => {
    if (!o.isMesh) return;
    const part = spec.part(o.material.name, o.name);
    if (!part) return;
    const g = o.geometry;
    const P = g.attributes.position;
    const UV = g.attributes.uv;
    const smp = sampler(o.material.map);
    const base = o.material.color;
    const list = (groups[part] ||= { pos: [], col: [], idx: [], map: new Map() });
    const remap = new Int32Array(P.count).fill(-1);
    const add = (i) => {
      if (remap[i] >= 0) return remap[i];
      v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
      const key = `${Math.round(v.x * 200)},${Math.round(v.y * 200)},${Math.round(v.z * 200)}`;
      let k = list.map.get(key);
      if (k === undefined) {
        k = list.pos.length / 3;
        list.map.set(key, k);
        list.pos.push(v.x, v.y, v.z);
        box.expandByPoint(v);
        const c = smp && UV ? smp(UV.getX(i), UV.getY(i)) : [1, 1, 1];
        const rgb = restyle([c[0] * base.r, c[1] * base.g, c[2] * base.b], spec.grey?.includes(part) ? 'grey' : 'bold');
        list.col.push(...rgb);
      }
      remap[i] = k;
      return k;
    };
    const n = g.index ? g.index.count : P.count;
    for (let t = 0; t < n; t += 3) {
      const a = add(g.index ? g.index.getX(t) : t);
      const b = add(g.index ? g.index.getX(t + 1) : t + 1);
      const c = add(g.index ? g.index.getX(t + 2) : t + 2);
      if (a !== b && b !== c && a !== c) list.idx.push(a, b, c);
    }
  });
  const size = box.getSize(new THREE.Vector3());
  const scale = spec.size ? spec.size / Math.max(size.x, size.z) : 1;
  const centre = box.getCenter(new THREE.Vector3());
  const out = { key: spec.key, size: [size.x * scale, size.y * scale, size.z * scale], parts: {} };
  for (const [part, l] of Object.entries(groups)) {
    const pos = new Float32Array(l.pos.length);
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] = (l.pos[i] - centre.x) * scale;
      pos[i + 1] = (l.pos[i + 1] - box.min.y) * scale;
      pos[i + 2] = (l.pos[i + 2] - centre.z) * scale;
    }
    const idx = new Uint32Array(l.idx);
    const lods = (spec.tris[part] || [2000]).map((target) => {
      const want = Math.min(idx.length, target * 3);
      const [res] = want >= idx.length ? [idx] : MeshoptSimplifier.simplify(idx, pos, 3, want - (want % 3), 0.5, spec.lock ? ['LockBorder'] : target > 3000 && spec.key !== 'cart' ? [] : ['Prune']);
      // new vertices for what's left
      const map = new Map();
      const P2 = [];
      const C2 = [];
      const I2 = [];
      for (const i of res) {
        let k = map.get(i);
        if (k === undefined) {
          k = P2.length / 3;
          map.set(i, k);
          P2.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
          C2.push(l.col[i * 3], l.col[i * 3 + 1], l.col[i * 3 + 2]);
        }
        I2.push(k);
      }
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P2), 3));
      gg.setIndex(I2);
      // (flat-ish faces with hard edges read better on buildings: split by crease)
      gg.computeVertexNormals();
      return { pos: b64(new Float32Array(P2)), col: b64(new Float32Array(C2)), nor: b64(new Float32Array(gg.attributes.normal.array)), idx: b64(new Uint32Array(I2)), tris: I2.length / 3 };
    });
    out.parts[part] = lods;
  }
  return out;
};
window.ready = true;
