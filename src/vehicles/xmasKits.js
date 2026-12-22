import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The Christmas event's three autos (race/christmas.js; liveries with `xmas`), our own auto
 * dressed up, as the proposal drew them (claude.ai/artifact/T35ZYZPDQjLHorUNRSTvEr, 20 Dec
 * 2026; the renders were made from this same auto and these same parts):
 *
 *  - 'deer', Barasingha (India's own antlered deer): antlers at the canopy's front corners,
 *    ears, a cream ruff along its front edge, a harness of bells round the cowl, a cotton tail;
 *    a black nose on purpose (a red one is Rudolph's, still under copyright), a red scarf on
 *    the driver;
 *  - 'star', Taara ("star" in Hindi): a Christmas tree on three wheels, fairy lights round the
 *    canopy's rim, a paper star lantern on the roof (Kerala's nakshathram), a lit tree, a cake
 *    tin and a present on the back seat;
 *  - 'santa', Christmas Baba (what Hindi speakers call Santa): Santa's hat for a canopy (its
 *    tip and pompom down the back, white fur round the rim), gold sleigh rails down the sides,
 *    sleigh bells across the nose, holly, a sack and presents on the back seat, the driver in
 *    Santa's hat and beard (the livery's red shirt is his suit).
 *
 * Every part is in the chassis' frame (metres, +z forward, +x the auto's left, y up), merged
 * into three meshes an auto: painted (toon, vertex colours), lit (the bulbs and the star,
 * always on) and its ink; built once a kind and shared by every auto wearing it.
 */

const cache = new Map();

/** Where the driver's head is and the cowl's face: what the parts fit to (autoModel buildAuto measures them). */
export function xmasParts(kind, fit) {
  const key = kind;
  if (!cache.has(key)) cache.set(key, build(kind, fit));
  return cache.get(key);
}

function build(kind, { head, frontZ, outline }) {
  const toon = [];
  const lit = [];
  const inked = [];
  const col = (g, c) => {
    const ng = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal') ng.deleteAttribute(k);
    if (!ng.attributes.normal) ng.computeVertexNormals();
    const cc = new THREE.Color(c);
    const n = ng.attributes.position.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([cc.r, cc.g, cc.b], i * 3);
    ng.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return ng;
  };
  /** A painted part; ink: outlined too. */
  const add = (g, c, ink = true) => {
    const ng = col(g, c);
    toon.push(ng);
    if (ink) inked.push(ng);
    return ng;
  };
  const glow = (g, c, k = 1.4) => {
    const cc = new THREE.Color(c).multiplyScalar(k);
    lit.push(col(g, cc));
  };
  const tube = (pts, r, seg = 64, radial = 10, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', 0.5), seg, r, radial, closed);
  const taper = (pts, r0, r1, seg = 40, radial = 12, flat = 1) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(curve, seg, 1, radial, false);
    const pos = g.attributes.position;
    const P = new THREE.Vector3();
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const c = curve.getPointAt(t);
      const r = r0 + (r1 - r0) * t;
      for (let j = 0; j <= radial; j++) {
        const k = i * (radial + 1) + j;
        P.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r);
        P.y *= flat + (1 - flat) * t;
        P.add(c);
        pos.setXYZ(k, P.x, P.y, P.z);
      }
    }
    g.computeVertexNormals();
    return g;
  };
  // fur: each vertex pushed along its normal by a little noise (the same at a shared corner)
  const fluff = (g, amt, seed = 1) => {
    let s = seed;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const map = new Map();
    for (let i = 0; i < pos.count; i++) {
      const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
      let d = map.get(key);
      if (d === undefined) map.set(key, (d = (rnd() - 0.3) * amt));
      pos.setXYZ(i, pos.getX(i) + nor.getX(i) * d, pos.getY(i) + nor.getY(i) * d, pos.getZ(i) + nor.getZ(i) * d);
    }
    g.computeVertexNormals();
    return g;
  };
  const at = (g, x, y, z) => g.translate(x, y, z);
  const bell = (x, y, z, r = 0.045) => {
    add(at(new THREE.SphereGeometry(r, 12, 9), x, y, z), '#e2b23a');
    add(at(new THREE.BoxGeometry(r * 1.5, r * 0.18, r * 0.5), x, y - r * 0.35, z + r * 0.75), '#3a2a10', false);
  };
  const giftBox = ([sx, sy, sz], x, y, z, paper, ribbon, ry = 0) => {
    const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
    add(new THREE.BoxGeometry(sx, sy, sz).applyMatrix4(m), paper);
    add(new THREE.BoxGeometry(sx * 1.02, sy * 1.02, sz * 0.16).applyMatrix4(m), ribbon, false);
    add(new THREE.BoxGeometry(sx * 0.16, sy * 1.02, sz * 1.02).applyMatrix4(m), ribbon, false);
    const r = Math.min(sx, sz);
    for (const s of [-1, 1]) {
      const loop = new THREE.TorusGeometry(r * 0.16, r * 0.05, 6, 14).rotateY(Math.PI / 2).rotateZ(s * 0.6).translate(s * r * 0.14, sy / 2 + r * 0.1, 0);
      add(loop.applyMatrix4(m), ribbon, false);
    }
  };
  // the canopy's rim (measured from the model: its edge at |x| 0.585, front z 0.62, rear z -1.36)
  const rimY = (z) => (z > 0.3 ? 1.66 : z > -0.9 ? 1.69 + (0.3 - z) * 0.025 : z > -1.2 ? 1.7 - (-0.9 - z) * 0.4 : 1.58 - (-1.2 - z) * 1.2);
  const rimLoop = (x0 = 0.585, zf = 0.63, zr = -1.37, yf = 1.665, yr = 1.42) => {
    const pts = [];
    for (let z = zf - 0.06; z >= zr + 0.08; z -= 0.12) pts.push([x0, rimY(z), z]);
    pts.push([x0 - 0.05, yr + 0.05, zr]);
    for (let x = x0 - 0.18; x >= -x0 + 0.18; x -= 0.2) pts.push([x, yr, zr - 0.01]);
    pts.push([-x0 + 0.05, yr + 0.05, zr]);
    for (let z = zr + 0.08; z <= zf - 0.06; z += 0.12) pts.push([-x0, rimY(z), z]);
    pts.push([-x0 + 0.06, yf, zf]);
    for (let x = -x0 + 0.2; x <= x0 - 0.2; x += 0.2) pts.push([x, yf + 0.01, zf + 0.01]);
    pts.push([x0 - 0.06, yf, zf]);
    return pts;
  };
  const star = (R0, R1, depth, bevel = true) => {
    const shape = new THREE.Shape();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? R1 : R0;
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const g = new THREE.ExtrudeGeometry(shape, bevel ? { depth, bevelEnabled: true, bevelThickness: depth * 0.35, bevelSize: depth * 0.3, bevelSegments: 1 } : { depth, bevelEnabled: false });
    return g.translate(0, 0, -depth / 2);
  };
  const H = head;
  const F = frontZ;

  if (kind === 'santa') {
    // white fur round the canopy's rim
    add(fluff(tube(rimLoop(), 0.055, 160, 8, true), 0.028, 7), '#fbf8f2');
    // the hat's floppy tip over the back of the canopy, and its pompom
    add(taper([[0.0, 1.66, -0.42], [0.02, 1.84, -0.72], [0.1, 1.93, -1.02], [0.27, 1.84, -1.32], [0.4, 1.62, -1.5], [0.45, 1.44, -1.53]], 0.34, 0.04, 48, 16, 0.5), '#c4122f');
    add(at(fluff(new THREE.SphereGeometry(0.1, 14, 10), 0.03, 3), 0.455, 1.37, -1.54), '#fbf8f2');
    // gold sleigh rails down each side, curling up at the cowl
    for (const s of [1, -1]) add(tube([[s * 0.615, 0.64, -0.62], [s * 0.62, 0.62, -0.2], [s * 0.62, 0.62, 0.25], [s * 0.6, 0.72, 0.55], [s * 0.56, 0.95, 0.72], [s * 0.53, 1.08, 0.66], [s * 0.53, 1.02, 0.58], [s * 0.54, 0.95, 0.62]], 0.028, 60, 8), '#e0b13c');
    // the sack and the presents on the back seat
    add(at(fluff(new THREE.SphereGeometry(0.34, 18, 13).scale(1.15, 1.0, 0.95), 0.03, 11), 0, 1.0, -0.98), '#7a1b22');
    add(taper([[0, 1.28, -0.98], [0.02, 1.42, -1.0], [0.06, 1.5, -1.02]], 0.12, 0.05, 12, 10), '#7a1b22');
    add(new THREE.TorusGeometry(0.1, 0.022, 6, 16).rotateX(Math.PI / 2).translate(0.015, 1.36, -0.99), '#e0b13c', false);
    giftBox([0.3, 0.26, 0.3], 0.36, 0.86, -0.62, '#1f7a3e', '#e0b13c', 0.3);
    giftBox([0.26, 0.3, 0.26], -0.36, 0.86, -0.66, '#1f4fa8', '#f4f1ea', -0.4);
    giftBox([0.24, 0.2, 0.24], 0.28, 1.22, -1.12, '#e0b13c', '#c4122f', 0.6);
    // sleigh bells on a red strap across the cowl
    add(tube([[-0.47, 1.02, 0.84], [-0.25, 0.97, 0.93], [0, 0.95, 0.96], [0.25, 0.97, 0.93], [0.47, 1.02, 0.84]], 0.022, 30, 6), '#8c1424');
    for (const x of [-0.36, -0.18, 0, 0.18, 0.36]) bell(x, 0.91 + Math.abs(x) * 0.12, 0.965 - Math.abs(x) * 0.09);
    // holly on the cowl's top
    for (const [a, c] of [[-0.5, '#1f7a3e'], [0.5, '#2a8c48'], [0, '#1b6b36']]) add(new THREE.SphereGeometry(0.09, 10, 6).scale(1, 0.18, 0.45).rotateY(a).translate(Math.sin(a) * 0.08, 1.08, 0.86 + Math.cos(a) * 0.02), c, false);
    for (const [x, z] of [[-0.02, 0.9], [0.03, 0.91], [0.0, 0.94]]) add(at(new THREE.SphereGeometry(0.026, 8, 6), x, 1.11, z), '#d4102a', false);
    // Santa's hat and beard on the driver (the tip flops to the side, under the roof)
    add(new THREE.SphereGeometry(0.115, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1.05).translate(H.x, H.top - 0.07, H.z), '#c4122f');
    add(fluff(new THREE.TorusGeometry(0.115, 0.03, 8, 22).rotateX(Math.PI / 2).translate(H.x, H.top - 0.075, H.z), 0.01, 5), '#fbf8f2');
    add(taper([[H.x, H.top - 0.01, H.z], [H.x + 0.09, H.top - 0.02, H.z - 0.04], [H.x + 0.15, H.top - 0.1, H.z - 0.05]], 0.07, 0.02, 14, 8), '#c4122f');
    add(at(fluff(new THREE.SphereGeometry(0.04, 10, 8), 0.012, 9), H.x + 0.16, H.top - 0.14, H.z - 0.05), '#fbf8f2');
    add(at(fluff(new THREE.SphereGeometry(0.1, 14, 10, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.65).scale(0.95, 1.25, 0.7), 0.015, 13), H.x, H.top - 0.2, H.z + 0.07), '#fbf8f2');
  } else if (kind === 'deer') {
    const velvet = '#5e3d22';
    // antlers at the canopy's front corners: a beam up and back, three tines each
    for (const s of [1, -1]) {
      add(taper([[s * 0.36, 1.7, 0.42], [s * 0.42, 1.86, 0.36], [s * 0.52, 2.02, 0.22], [s * 0.6, 2.16, 0.02], [s * 0.62, 2.26, -0.18]], 0.042, 0.018, 28, 8), velvet);
      const tines = [
        [[s * 0.44, 1.9, 0.34], [s * 0.44, 2.04, 0.44], [s * 0.42, 2.12, 0.5]],
        [[s * 0.53, 2.04, 0.2], [s * 0.5, 2.2, 0.26], [s * 0.46, 2.3, 0.26]],
        [[s * 0.6, 2.16, 0.02], [s * 0.66, 2.32, 0.06], [s * 0.68, 2.4, 0.02]],
      ];
      for (const t of tines) add(taper(t, 0.026, 0.012, 12, 6), velvet);
      for (const p of [[s * 0.62, 2.26, -0.18], [s * 0.42, 2.12, 0.5], [s * 0.46, 2.3, 0.26], [s * 0.68, 2.4, 0.02]]) add(at(new THREE.SphereGeometry(0.013, 8, 6), ...p), '#e6d3ae', false);
      // the ear, out sideways behind the antler
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, s * 0.45, s * 0.35)).setPosition(s * 0.52, 1.74, 0.3);
      add(new THREE.SphereGeometry(1, 14, 8).scale(0.21, 0.045, 0.09).translate(s * 0.17, 0, 0).applyMatrix4(m), '#7b4a2a');
      add(new THREE.SphereGeometry(1, 12, 6).scale(0.15, 0.03, 0.055).translate(s * 0.18, 0.022, 0).applyMatrix4(m), '#efc9aa', false);
    }
    // a cream ruff along the canopy's front edge
    add(fluff(tube([[0.58, 1.6, 0.6], [0.3, 1.67, 0.65], [0, 1.68, 0.66], [-0.3, 1.67, 0.65], [-0.58, 1.6, 0.6]], 0.06, 40, 8), 0.03, 21), '#efe0c2');
    // the nose: dark and glossy, never a red one
    add(at(new THREE.SphereGeometry(0.075, 16, 12).scale(1.2, 0.9, 0.9), 0, 0.6, F + 0.035), '#1a120d');
    add(at(new THREE.SphereGeometry(0.02, 8, 6), -0.03, 0.635, F + 0.1), '#ffffff', false);
    // the harness: a red strap with gold bells round the cowl
    add(tube([[-0.5, 1.05, 0.78], [-0.3, 0.95, 0.92], [0, 0.9, 0.97], [0.3, 0.95, 0.92], [0.5, 1.05, 0.78]], 0.026, 30, 6), '#a3172b');
    for (const x of [-0.3, -0.15, 0.15, 0.3]) bell(x, 0.86 + Math.abs(x) * 0.15, 0.97 - Math.abs(x) * 0.12, 0.04);
    // a tail tuft at the back
    add(at(fluff(new THREE.SphereGeometry(0.11, 14, 10).scale(0.8, 1.2, 0.7), 0.04, 31), 0, 1.6, -1.36), '#f6efe2');
    // a red scarf on the driver
    add(fluff(new THREE.TorusGeometry(0.085, 0.03, 8, 20).rotateX(Math.PI / 2).translate(H.x, H.top - 0.27, H.z), 0.008, 3), '#c4122f');
  } else if (kind === 'star') {
    // the paper star lantern (a Kerala nakshathram) on a short pole over the canopy, two stars crossed
    const lamp = new THREE.Matrix4().makeRotationY(0.62).setPosition(0, 2.14, -0.42);
    glow(star(0.28, 0.12, 0.1).applyMatrix4(lamp), '#ffb43a', 1.25);
    glow(star(0.28, 0.12, 0.1).rotateY(Math.PI / 2).applyMatrix4(lamp), '#ffa52e', 1.15);
    for (const sx of [-1, 1]) {
      const a = Math.PI / 2 + ((sx > 0 ? 4 : 6) * Math.PI) / 5;
      const px = Math.cos(a) * 0.28;
      const py = Math.sin(a) * 0.28;
      add(tube([[px, py, 0], [px * 1.02, py - 0.05, 0.0], [px * 1.04, py - 0.1, 0.01]], 0.007, 8, 5).applyMatrix4(lamp), '#d4102a', false);
      add(new THREE.ConeGeometry(0.026, 0.1, 8).translate(px * 1.04, py - 0.15, 0.01).applyMatrix4(lamp), '#e0b13c', false);
    }
    add(new THREE.CylinderGeometry(0.018, 0.022, 0.3, 8).translate(0, 1.92, -0.42), '#3a2a10');
    // fairy lights draped along the canopy's rim (warm white, red, green, blue, gold)
    const cols = ['#ffe7a3', '#ff4a4a', '#4cff7a', '#5aa8ff', '#ffc23a'];
    const curve = new THREE.CatmullRomCurve3(rimLoop(0.6, 0.64, -1.38, 1.65, 1.43).map((p) => new THREE.Vector3(...p)), true);
    add(new THREE.TubeGeometry(curve, 160, 0.006, 4, true), '#1b2a1b', false);
    const N = 64;
    for (let i = 0; i < N; i++) {
      const p = curve.getPointAt(i / N);
      const sag = Math.abs(Math.sin((i / N) * Math.PI * 16)) * 0.035;
      glow(new THREE.SphereGeometry(0.018, 6, 5).scale(1, 1.4, 1).translate(p.x * 1.01, p.y - 0.03 - sag, p.z), cols[i % cols.length], 1.4);
    }
    // a cake tin and a present on the back seat
    add(at(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 20), 0.2, 0.84, -0.9), '#c4122f');
    giftBox([0.28, 0.24, 0.28], -0.3, 0.86, -0.7, '#f4f1ea', '#d4102a', 0.4);
    // a little tree in the back, lit, its star on top
    add(at(new THREE.ConeGeometry(0.2, 0.5, 12), 0.05, 0.85 + 0.25, -1.15), '#1b6b36');
    glow(star(0.18 * 0.28, 0.18 * 0.12, 0.02, false).translate(0.05, 0.85 + 0.53, -1.15), '#ffd34d', 1.5);
  }

  const merge = (list) => {
    if (!list.length) return null;
    const g = mergeGeometries(list, false);
    return g;
  };
  const toonGeo = merge(toon);
  const inkGeo = inked.length ? outline(merge(inked.map((g) => g.clone()))) : null;
  return { toon: toonGeo, lit: merge(lit), ink: inkGeo };
}

let mats = null;
/** The parts' materials, shared: painted (toon, the auto's ramp, its self light), and lit. */
export function xmasMaterials(ramp, withSelfLight) {
  mats ||= {
    toon: withSelfLight(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp })),
    lit: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  };
  return mats;
}
