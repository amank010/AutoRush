import * as THREE from 'three';

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m3 = new THREE.Matrix3();
const WHITE = new THREE.Color(1, 1, 1);

/**
 * While a city is built (World.buildTrack) every box and placed geometry a
 * ChunkedBuilder takes is offered to capture.fn as something an auto could
 * drive into (see world/solids.js): fn(builder, cx, cz, hx, hz, ry, y0, y1,
 * round) is a footprint centred at (cx, cz) with half sizes hx, hz turned ry
 * about Y, from height y0 to y1 (round: a cylinder of radius hx).
 */
export const capture = { fn: null };

// what each builder had when recordGeometry() started: Map builder -> [vertices, indices]
let rec = null;

/** Start noting which builders gain geometry (one prop's worth; see stopRecording). */
export function recordGeometry() {
  rec = new Map();
}

/**
 * Stop, and return where the geometry since recordGeometry() went:
 * [{ b, v0, v1, i0, i1 }] (vertex and index ranges in each builder).
 */
export function stopRecording() {
  const out = [];
  for (const [b, [v0, i0]] of rec || []) if (b.count > v0) out.push({ b, v0, v1: b.count, i0, i1: b.idx.length });
  rec = null;
  return out;
}

/**
 * Metal (2026-12-05, the user: "make sure metal objects also get their texture"): what a builder
 * puts on its 'plain' key that is a bar, a rail, a post or a thin pipe (lamp and signal posts,
 * railings, sign posts, gantry tubes, bollards: thin in two directions, long in the third) goes to
 * a 'metal' key beside it instead, the same geometry, the same colliders, drawn with the metal
 * registered for that plain material (registerMetal; its own surface, world/hqAssets.js), or the
 * plain one if there is none. Panels and slabs stay plain.
 */
const METAL = new WeakMap();
export function registerMetal(plain, metal) {
  METAL.set(plain, metal);
}
/**
 * Whether builders split their metal off at all (World.buildTrack: only where the walls' and the
 * metal's real surfaces are drawn, a computer's or a phone's with High detail on; elsewhere the
 * split would only add a draw to every block for nothing to see).
 */
export const METAL_SPLIT = { on: true };
/** Thin in two directions and long in the third (m): a bar, a rail, a post. */
export function barLike(sx, sy, sz) {
  const d = [Math.abs(sx), Math.abs(sy), Math.abs(sz)].sort((a, b) => a - b);
  return (d[1] < 0.13 && d[2] > 0.45) || (d[1] <= 0.22 && d[2] >= 2.2);
}
const BAR_GEOS = new Set(['CylinderGeometry', 'TubeGeometry', 'TorusGeometry', 'CapsuleGeometry', 'BoxGeometry']);

const _bb = new THREE.Box3();
const _bc = new THREE.Vector3();
const _bs = new THREE.Vector3();
const _bq = new THREE.Quaternion();

/**
 * Accumulates raw vertex data (position / normal / uv / colour) so that
 * thousands of procedural boxes and quads can be merged into a single
 * BufferGeometry per material. Colours are expected in linear space
 * (THREE.Color instances already are).
 */
export class GeoBuilder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.col = [];
    this.idx = [];
  }

  get count() {
    return this.pos.length / 3;
  }

  get isEmpty() {
    return this.idx.length === 0;
  }

  vert(x, y, z, nx, ny, nz, u, v, c) {
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.uv.push(u, v);
    this.col.push(c.r, c.g, c.b);
  }

  /** About to add vertices by hand (vert, idx): one prop's worth is being recorded (recordGeometry). */
  note() {
    if (rec && !rec.has(this)) rec.set(this, [this.count, this.idx.length]);
  }

  /** Quad from 4 corner arrays [x,y,z] in counter-clockwise order (seen from the front). */
  quad(p0, p1, p2, p3, uv = [0, 0, 1, 0, 1, 1, 0, 1], c = WHITE, n = null) {
    this.note();
    const b = this.count;
    if (!n) {
      const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
      const bx = p3[0] - p0[0], by = p3[1] - p0[1], bz = p3[2] - p0[2];
      let nx = ay * bz - az * by;
      let ny = az * bx - ax * bz;
      let nz = ax * by - ay * bx;
      const l = Math.hypot(nx, ny, nz);
      // (one tapering to nothing at one end: a zero normal would light as NaN, a white flare)
      n = l > 0 ? [nx / l, ny / l, nz / l] : [0, 1, 0];
    }
    this.vert(p0[0], p0[1], p0[2], n[0], n[1], n[2], uv[0], uv[1], c);
    this.vert(p1[0], p1[1], p1[2], n[0], n[1], n[2], uv[2], uv[3], c);
    this.vert(p2[0], p2[1], p2[2], n[0], n[1], n[2], uv[4], uv[5], c);
    this.vert(p3[0], p3[1], p3[2], n[0], n[1], n[2], uv[6], uv[7], c);
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }

  /**
   * Axis-aligned (then Y-rotated) box.
   * opts.faces   : string of faces to emit, subset of "+x-x+y-y+z-z" (default all)
   * opts.uv      : 'world' (default) -> facade style tiling using opts.tile [w, h]
   *                'unit'            -> 0..1 on each face
   * opts.tile    : world size of one texture repeat [u, v] (default [4, 4])
   * opts.uvOff   : [u, v] offset in texture repeats (lets buildings vary)
   * opts.faceColors : { '+y': Color, ... } overrides per face
   */
  box(cx, cy, cz, sx, sy, sz, ry = 0, c = WHITE, opts = {}) {
    if (this.twin && barLike(sx, sy, sz)) return this.twin().box(cx, cy, cz, sx, sy, sz, ry, c, opts);
    const faces = opts.faces || '+x-x+y-y+z-z';
    const tile = opts.tile || [4, 4];
    const off = opts.uvOff || [0, 0];
    const unit = opts.uv === 'unit';
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const cos = Math.cos(ry), sin = Math.sin(ry);
    const T = (x, y, z) => [cx + x * cos + z * sin, cy + y, cz - x * sin + z * cos];
    const N = (x, y, z) => [x * cos + z * sin, y, -x * sin + z * cos];
    const y0 = cy - hy; // absolute bottom, keeps floors aligned across stacked boxes
    const fc = opts.faceColors || {};
    const side = (key, a, b, cc, d, n, width) => {
      if (!faces.includes(key)) return;
      let uv;
      if (unit) uv = [0, 0, 1, 0, 1, 1, 0, 1];
      else {
        const u0 = off[0], u1 = off[0] + width / tile[0];
        const v0 = off[1] + y0 / tile[1], v1 = off[1] + (y0 + sy) / tile[1];
        uv = [u0, v0, u1, v0, u1, v1, u0, v1];
      }
      this.quad(T(...a), T(...b), T(...cc), T(...d), uv, fc[key] || c, N(...n));
    };
    // +z (front)
    side('+z', [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], [0, 0, 1], sx);
    side('-z', [hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], [0, 0, -1], sx);
    side('+x', [hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [1, 0, 0], sz);
    side('-x', [-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-1, 0, 0], sz);
    if (faces.includes('+y')) {
      const uv = unit ? [0, 0, 1, 0, 1, 1, 0, 1] : [0, 0, sx / tile[0], 0, sx / tile[0], sz / tile[1], 0, sz / tile[1]];
      this.quad(T(-hx, hy, hz), T(hx, hy, hz), T(hx, hy, -hz), T(-hx, hy, -hz), uv, fc['+y'] || c, N(0, 1, 0));
    }
    if (faces.includes('-y')) {
      const uv = [0, 0, 1, 0, 1, 1, 0, 1];
      this.quad(T(-hx, -hy, -hz), T(hx, -hy, -hz), T(hx, -hy, hz), T(-hx, -hy, hz), uv, fc['-y'] || c, N(0, -1, 0));
    }
    if (capture.fn && this.chunked) capture.fn(this, cx, cz, hx, hz, ry, cy - hy, cy + hy, false);
  }

  /**
   * Slanted-top block: a box whose top slopes from height h0 (at local -x)
   * to h1 (at local +x). Base at y0. Facade-style UVs on the vertical faces.
   */
  slantBox(cx, y0, cz, sx, sz, h0, h1, ry, c, tile = [4, 4], uvOff = [0, 0], topColor = null) {
    const hx = sx / 2, hz = sz / 2;
    const cos = Math.cos(ry), sin = Math.sin(ry);
    const T = (x, y, z) => [cx + x * cos + z * sin, y, cz - x * sin + z * cos];
    const N = (x, y, z) => [x * cos + z * sin, y, -x * sin + z * cos];
    const uvq = (w, ya, yb, yc, yd) => {
      const u0 = uvOff[0], u1 = uvOff[0] + w / tile[0];
      return [u0, uvOff[1] + ya / tile[1], u1, uvOff[1] + yb / tile[1], u1, uvOff[1] + yc / tile[1], u0, uvOff[1] + yd / tile[1]];
    };
    const yA = y0 + h0, yB = y0 + h1;
    // +z face (front): left edge at -x (h0), right edge at +x (h1)
    this.quad(T(-hx, y0, hz), T(hx, y0, hz), T(hx, yB, hz), T(-hx, yA, hz), uvq(sx, y0, y0, yB, yA), c, N(0, 0, 1));
    // -z face (back)
    this.quad(T(hx, y0, -hz), T(-hx, y0, -hz), T(-hx, yA, -hz), T(hx, yB, -hz), uvq(sx, y0, y0, yA, yB), c, N(0, 0, -1));
    // +x face (tall or short side)
    this.quad(T(hx, y0, hz), T(hx, y0, -hz), T(hx, yB, -hz), T(hx, yB, hz), uvq(sz, y0, y0, yB, yB), c, N(1, 0, 0));
    this.quad(T(-hx, y0, -hz), T(-hx, y0, hz), T(-hx, yA, hz), T(-hx, yA, -hz), uvq(sz, y0, y0, yA, yA), c, N(-1, 0, 0));
    // sloped roof, glazed like the facade: pane columns across it and
    // "floors" up the slope, at the facade's scale (not one stretched tile)
    const dy = h1 - h0;
    const len = Math.hypot(sx, dy);
    const n = N(-dy / len, sx / len, 0);
    const u1 = uvOff[0] + sz / tile[0];
    const vA = uvOff[1] + (dy >= 0 ? 0 : len / tile[1]);
    const vB = uvOff[1] + (dy >= 0 ? len / tile[1] : 0);
    this.quad(T(-hx, yA, hz), T(hx, yB, hz), T(hx, yB, -hz), T(-hx, yA, -hz), [uvOff[0], vA, uvOff[0], vB, u1, vB, u1, vA], topColor || c, n);
    if (capture.fn && this.chunked) capture.fn(this, cx, cz, hx, hz, ry, y0, Math.max(yA, yB), false);
  }

  /** Append an existing BufferGeometry transformed by a Matrix4, tinted with colour c. */
  addGeometry(geom, matrix, c = WHITE, uvScale = null, uvOffset = null) {
    if (this.twin && BAR_GEOS.has(geom.type)) {
      if (!geom.boundingBox) geom.computeBoundingBox();
      matrix.decompose(_bc, _bq, _bs);
      const bb = geom.boundingBox;
      const thin = geom.type === 'TorusGeometry' ? (geom.parameters?.tube ?? 1) * _bs.x < 0.08 : barLike((bb.max.x - bb.min.x) * _bs.x, (bb.max.y - bb.min.y) * _bs.y, (bb.max.z - bb.min.z) * _bs.z) || (geom.type !== 'BoxGeometry' && Math.min((bb.max.x - bb.min.x) * _bs.x, (bb.max.z - bb.min.z) * _bs.z) <= 0.4 && (bb.max.y - bb.min.y) * _bs.y >= 0.5);
      if (thin) return this.twin().addGeometry(geom, matrix, c, uvScale, uvOffset);
    }
    this.note();
    if (capture.fn && this.chunked) this._captureGeometry(geom, matrix);
    const p = geom.attributes.position;
    const n = geom.attributes.normal;
    const t = geom.attributes.uv;
    const vc = geom.attributes.color;
    _m3.getNormalMatrix(matrix);
    const b = this.count;
    const tmpC = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      if (n) _n.fromBufferAttribute(n, i).applyMatrix3(_m3).normalize();
      else _n.set(0, 1, 0);
      let u = t ? t.getX(i) : 0;
      let v = t ? t.getY(i) : 0;
      if (uvScale) {
        u *= uvScale[0];
        v *= uvScale[1];
      }
      if (uvOffset) {
        u += uvOffset[0];
        v += uvOffset[1];
      }
      let cc = c;
      if (vc) {
        tmpC.setRGB(vc.getX(i) * c.r, vc.getY(i) * c.g, vc.getZ(i) * c.b);
        cc = tmpC;
      }
      this.vert(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, u, v, cc);
    }
    if (geom.index) {
      const ix = geom.index.array;
      for (let i = 0; i < ix.length; i++) this.idx.push(b + ix[i]);
    } else {
      for (let i = 0; i < p.count; i++) this.idx.push(b + i);
    }
  }

  /**
   * Offer a placed geometry to capture.fn: its bounding box turned with the
   * matrix about Y (an upright cylinder as a circle), or, if the matrix
   * tilts it, the box round all of it.
   */
  _captureGeometry(geom, matrix) {
    if (!geom.boundingBox) geom.computeBoundingBox();
    matrix.decompose(_bc, _bq, _bs);
    const e = matrix.elements;
    // upright: the local Y axis still points up
    const upright = Math.abs(e[4]) < 1e-3 * _bs.y && Math.abs(e[6]) < 1e-3 * _bs.y;
    const bb = geom.boundingBox;
    if (upright) {
      const ry = Math.atan2(e[8], e[10]);
      const cx = (bb.min.x + bb.max.x) / 2;
      const cz = (bb.min.z + bb.max.z) / 2;
      const cos = Math.cos(ry);
      const sin = Math.sin(ry);
      const lx = cx * _bs.x;
      const lz = cz * _bs.z;
      const wx = e[12] + lx * cos + lz * sin;
      const wz = e[14] - lx * sin + lz * cos;
      const y0 = e[13] + bb.min.y * _bs.y;
      const y1 = e[13] + bb.max.y * _bs.y;
      const prm = geom.parameters;
      const round = geom.type === 'CylinderGeometry' && prm && !(prm.thetaLength < Math.PI * 2 - 1e-3) && Math.abs(_bs.x - _bs.z) < 1e-3;
      if (round) capture.fn(this, wx, wz, Math.max(prm.radiusTop, prm.radiusBottom) * _bs.x, 0, 0, y0, y1, true);
      else capture.fn(this, wx, wz, ((bb.max.x - bb.min.x) / 2) * _bs.x, ((bb.max.z - bb.min.z) / 2) * _bs.z, ry, y0, y1, false);
      return;
    }
    _bb.copy(bb).applyMatrix4(matrix);
    capture.fn(this, (_bb.min.x + _bb.max.x) / 2, (_bb.min.z + _bb.max.z) / 2, (_bb.max.x - _bb.min.x) / 2, (_bb.max.z - _bb.min.z) / 2, 0, _bb.min.y, _bb.max.y, false);
  }

  toGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    g.userData.built = true; // (the city's: packed once it stands, core/packGeometry.js)
    return g;
  }

  /** Build a mesh (kept as this.mesh); returns null if nothing was added. */
  toMesh(material, { castShadow = false, receiveShadow = true, name = '' } = {}) {
    if (this.isEmpty) return null;
    const m = new THREE.Mesh(this.toGeometry(), material);
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    m.name = name;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    this.mesh = m;
    return m;
  }

  /** Done building: drop the vertex lists (a breakable prop keeps the builder for its mesh). */
  release() {
    this.pos = this.nor = this.uv = this.col = this.idx = null;
  }
}

/**
 * Spatially chunked set of builders keyed by material name, so that large
 * static worlds still benefit from frustum culling.
 */
export class ChunkedBuilder {
  constructor(chunkSize = 160) {
    this.size = chunkSize;
    this.chunks = new Map();
  }

  get(x, z, key) {
    const cx = Math.floor(x / this.size);
    const cz = Math.floor(z / this.size);
    const id = `${cx},${cz},${key}`;
    let b = this.chunks.get(id);
    if (!b) {
      b = new GeoBuilder();
      b.key = key;
      b.chunked = true; // (placed in the world: see capture)
      this.chunks.set(id, b);
      // (its bars and posts to the metal beside it: registerMetal)
      if (key === 'plain' && METAL_SPLIT.on) {
        let twin = null;
        b.twin = () => (twin ||= this.get(x, z, 'metal'));
      }
    }
    return b;
  }

  /** materials: { key: Material }, shadowKeys: Set of keys that cast shadows */
  build(parent, materials, shadowKeys = new Set()) {
    let n = 0;
    for (const b of this.chunks.values()) {
      const metal = b.key === 'metal' && !materials.metal;
      const mat = metal ? materials.plain && (METAL.get(materials.plain) || materials.plain) : materials[b.key];
      if (!mat) continue;
      const mesh = b.toMesh(mat, { castShadow: shadowKeys.has(b.key) || (metal && shadowKeys.has('plain')), name: b.key });
      b.release();
      if (mesh) {
        parent.add(mesh);
        n++;
      }
    }
    this.chunks.clear();
    return n;
  }
}
