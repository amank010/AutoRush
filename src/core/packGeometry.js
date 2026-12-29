import * as THREE from 'three';

/**
 * Mesh quantization for the city: a corner's normal in 4 bytes (it was 12) and its colour in 8 (12),
 * so a block takes about a third less of the graphics card's memory and of what it reads to draw it.
 * Done as the last thing, once a city stands (World._collectStatics): what builds, bakes and merges
 * works in plain floats. An attribute anything still writes to (needsUpdate) is left as it is.
 *
 * Interleaved with a byte or two to spare, so every corner starts on 4 bytes (graphics cards read
 * nothing else without converting it), and read as three numbers like before: the shaders are the same.
 */
export function packGeometry(g) {
  if (g.userData.packed) return 0;
  let saved = 0;
  const n = g.attributes.normal, c = g.attributes.color;
  if (n?.isBufferAttribute && n.itemSize === 3 && n.array instanceof Float32Array && !n.version) {
    const a = n.array, out = new Int8Array(n.count * 4);
    for (let i = 0, k = 0; i < a.length; i += 3, k += 4) {
      out[k] = Math.round(clamp1(a[i]) * 127);
      out[k + 1] = Math.round(clamp1(a[i + 1]) * 127);
      out[k + 2] = Math.round(clamp1(a[i + 2]) * 127);
    }
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(out, 4), 3, 0, true));
    saved += a.byteLength - out.byteLength;
  }
  if (c?.isBufferAttribute && c.itemSize === 3 && c.array instanceof Float32Array && !c.version && inUnit(c.array)) {
    const a = c.array, out = new Uint16Array(c.count * 4);
    for (let i = 0, k = 0; i < a.length; i += 3, k += 4) {
      out[k] = Math.round(a[i] * 65535);
      out[k + 1] = Math.round(a[i + 1] * 65535);
      out[k + 2] = Math.round(a[i + 2] * 65535);
    }
    g.setAttribute('color', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(out, 4), 3, 0, true));
    saved += a.byteLength - out.byteLength;
  }
  g.userData.packed = true;
  return saved;
}

const clamp1 = (x) => (x > 1 ? 1 : x < -1 ? -1 : x);
/** Nothing past what 0..1 holds (a colour over 1 glows, and stays in floats). */
const inUnit = (a) => {
  for (let i = 0; i < a.length; i++) if (!(a[i] >= 0 && a[i] <= 1)) return false;
  return true;
};

/** An attribute's numbers for corners v0..v1 as floats, packed or not (what breaks off a block: fx/Wreckage.js). */
export function plainRange(attr, v0, v1) {
  const k = attr.itemSize;
  if (!attr.isInterleavedBufferAttribute && !attr.normalized) return Float32Array.from(attr.array.subarray(v0 * k, v1 * k));
  const out = new Float32Array((v1 - v0) * k);
  for (let v = v0, o = 0; v < v1; v++) for (let j = 0; j < k; j++) out[o++] = attr.getComponent(v, j);
  return out;
}
