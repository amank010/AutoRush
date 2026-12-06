import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAMP_HARD, withCityAO } from '../world/materials.js';
import { outlineGeometry, makeOutlineMaterial, selfLight, LENS_FADE } from '../vehicles/autoModel.js';
import gunsUrl from './models/guns.glb?url';

/**
 * The weapons' models (src/weapons/models/guns.glb, built in Blender by
 * scripts/models/build-guns.py): each weapon baked into one geometry with its
 * parts' colours as vertex colours, drawn with one cel-shaded material and an
 * ink outline like the autos'. Frame: +Z the muzzle's way, +Y up, metres.
 *
 * Every auto and police jeep carries a pair of the mounted guns, one each
 * side (MOUNTS); the left one as modelled (its ammo can outboard), the right
 * one its mirror image. A police motorbike has none: its rider raises a pistol
 * (policeModel.js). A pickup shows its weapon, spinning.
 */

export const NAMES = ['mg', 'rifle', 'shotgun', 'grenade', 'launcher', 'rocket', 'pistol'];
/** Where the muzzle is on each weapon, as modelled (the end of its barrel). */
export const MUZZLE = {
  mg: new THREE.Vector3(0, 0.165, 0.775),
  rifle: new THREE.Vector3(0, 0, 0.6),
  shotgun: new THREE.Vector3(0, 0.008, 0.56),
  launcher: new THREE.Vector3(0, 0, -0.5), // (a rocket goes out of the front, the blast out of the back)
  pistol: new THREE.Vector3(0, 0.056, 0.152), // (a police motorbike rider's: the grip at the origin, in his fist)
};

/**
 * The rods either side of an auto's driver's seat: the canopy's uprights just
 * behind the driver ('dark' in auto-rickshaw.glb), which the guns are clamped
 * to (the user's call: they looked to float beside the cab). Measured off the
 * model: the left one at x 0.565, the right at -0.555 (the model isn't quite
 * symmetrical), both at z -0.128, 15.5 mm round, straight from the side panel's
 * top (y 0.864) up to 1.55, where they bend in to the roof. low: the height of
 * the lower clamp, just clear of the panel.
 */
const ROD = { x: 0.565, xR: -0.555, z: -0.128, r: 0.0155, low: 0.905 };

/**
 * The pair of guns on each kind of vehicle: x, y, z of the left gun's pintle
 * (the right one is at -x), the gun's scale, and what holds it there: an
 * auto's rod (clamped to it, see rodMount), or a bracket from the body out to
 * it (from x0 to x). Measured against each model: the guns clear the body's
 * side, their muzzles stop short of the nose. An auto's sit low enough to leave
 * a clear gap under its mirrors (the user's call: they looked to touch them).
 */
export const MOUNTS = {
  auto: { x: 0.735, y: 1.03, z: ROD.z, scale: 1, rod: ROD },
  jeep: { x: 0.97, y: 1.02, z: 1.02, scale: 1.05, x0: 0.84 },
};

let loading = null;
let G = null;

export function loadGunModels() {
  loading ||= new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync(gunsUrl)
    .then((gltf) => (G = bake(gltf.scene)));
  return loading;
}

export const gunModelsReady = () => !!G;

/** One weapon's baked geometry (after loadGunModels). */
export function gunGeometry(name) {
  if (!G) throw new Error('gunGeometry: call loadGunModels() first');
  return G[name];
}

// the real colours are dark (gunmetal is near black): lifted a little, so the
// toon bands still show the shapes in the shade
const tone = (c) => new THREE.Color(Math.max(0.028, c.r * 1.15 + 0.012), Math.max(0.028, c.g * 1.15 + 0.012), Math.max(0.03, c.b * 1.15 + 0.014));

/** Plain float attributes (a quantized GLB's normalized ints can't be moved about in place). */
function floats(attr) {
  const n = attr.count;
  const k = attr.itemSize;
  const out = new Float32Array(n * k);
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) out[i * k + j] = attr.getComponent(i, j);
  return new THREE.BufferAttribute(out, k);
}

function bake(scene) {
  scene.updateMatrixWorld(true);
  const out = {};
  for (const root of scene.children) {
    if (!NAMES.includes(root.name)) continue;
    const inv = root.matrixWorld.clone().invert();
    const parts = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      const src = o.geometry;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', floats(src.attributes.position));
      if (src.attributes.normal) g.setAttribute('normal', floats(src.attributes.normal));
      else g.computeVertexNormals();
      const n = g.attributes.position.count;
      g.setIndex(src.index ? Array.from(src.index.array) : Array.from({ length: n }, (_, i) => i));
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      const c = tone(o.material.color);
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      parts.push(g);
    });
    out[root.name] = mergeGeometries(parts);
    for (const p of parts) p.dispose();
  }
  return out;
}

/** The mirror image of a geometry across x (faces turned the right way out again). */
function mirrored(geo) {
  const g = geo.clone();
  g.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1));
  const idx = g.index.array;
  for (let i = 0; i < idx.length; i += 3) {
    const t = idx[i + 1];
    idx[i + 1] = idx[i + 2];
    idx[i + 2] = t;
  }
  g.index.needsUpdate = true;
  return g;
}

// the mount's metal: a painted steel bracket (a shade lighter than the black rod
// it's clamped to, so its shape reads), bright bolts, the dark split of a clamp
const BRACKET = '#2c2e33';
const BOLT = '#62666e';
const SPLIT = '#050506';

/**
 * A part's colour as vertex colours (as the guns' own), and which gun it kicks
 * back with when that gun fires (aKick: 0 none, the mount; 1 the left gun; 2
 * the right one), so a mount stays put on its rod while its gun recoils.
 */
function finish(g, hex, kick = 0) {
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  if (hex) {
    const c = tone(new THREE.Color(hex));
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  g.setAttribute('aKick', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(kick), 1));
  return g;
}

/** A plain box with a colour, turned `rz` about its length's z axis. */
function colouredBox(w, h, d, x, y, z, hex, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rz) g.rotateZ(rz);
  return finish(g.translate(x, y, z), hex);
}

/** A round bar (a bolt's shank, a hex head: seg 6) across the vehicle, along x. */
function crossBar(r, len, seg, x, y, z, hex) {
  return finish(new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2).translate(x, y, z), hex);
}

/** A clamp's ring round an upright rod: its outside and its top and bottom faces (the rod fills the inside). */
function clampRing(rIn, rOut, h, x, y, z) {
  const seg = 18;
  const wall = new THREE.CylinderGeometry(rOut, rOut, h, seg, 1, true);
  const top = new THREE.RingGeometry(rIn, rOut, seg).rotateX(-Math.PI / 2).translate(0, h / 2, 0);
  const bottom = new THREE.RingGeometry(rIn, rOut, seg).rotateX(Math.PI / 2).translate(0, -h / 2, 0);
  const parts = [wall, top, bottom].map((g) => finish(g, BRACKET));
  const ring = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return ring.translate(x, y, z);
}

/**
 * How an auto's left gun is held on its rod (ROD), as a real one would be: a
 * split clamp round the rod, bolted up through its ears, with an arm straight
 * out to the pad the gun's mounting plate is bolted down to; a second clamp
 * lower down, with a brace up to the arm's far end (the gun's weight is out
 * there). The pad sits at the gun's own origin (m.x, m.y, m.z).
 */
function rodMount(m) {
  const rod = m.rod;
  const rIn = rod.r + 0.001;
  const rOut = rod.r + 0.014;
  const parts = [];
  const armH = 0.032;
  const armY = m.y - 0.012 - armH / 2; // (right under the pad)
  const clamp = (y, h) => {
    parts.push(clampRing(rIn, rOut, h, rod.x, y, rod.z));
    // its ears behind the rod, the split between them, the bolt through
    const earZ = rod.z - rOut - 0.012;
    parts.push(colouredBox(0.026, h * 0.86, 0.03, rod.x, y, earZ, BRACKET));
    parts.push(colouredBox(0.003, h * 0.86 + 0.002, 0.031, rod.x, y, earZ - 0.0005, SPLIT));
    parts.push(crossBar(0.0048, 0.044, 8, rod.x, y, earZ - 0.004, BOLT));
    for (const sx of [-1, 1]) parts.push(crossBar(0.0085, 0.007, 6, rod.x + sx * 0.0165, y, earZ - 0.004, BOLT));
  };
  clamp(armY, 0.058);
  clamp(rod.low, 0.042);
  // the pad, and the arm from the clamp out under it
  parts.push(colouredBox(0.088, 0.012, 0.128, m.x, m.y - 0.006, m.z, BRACKET));
  const x0 = rod.x + rIn + 0.004; // (into the ring's wall)
  const x1 = m.x + 0.03;
  parts.push(colouredBox(x1 - x0, armH, 0.042, (x0 + x1) / 2, armY, m.z, BRACKET));
  // the brace: from the lower clamp up to the arm's far end
  const a = new THREE.Vector2(rod.x + rOut - 0.005, rod.low);
  const b = new THREE.Vector2(m.x - 0.004, armY - armH / 2 + 0.006);
  const len = a.distanceTo(b) + 0.012;
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  parts.push(colouredBox(len, 0.016, 0.026, (a.x + b.x) / 2, (a.y + b.y) / 2, m.z, BRACKET, ang));
  // bolts down through the pad's corners, either side of the gun's plate
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) parts.push(finish(new THREE.CylinderGeometry(0.0065, 0.0065, 0.006, 6).translate(m.x + sx * 0.03, m.y - 0.012 - 0.003, m.z + sz * 0.058), BOLT));
  const geo = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return geo;
}

/** A jeep's: a bracket out from the body to the pintle, under its mounting plate, and a strut. */
function bracketMount(m) {
  const s = m.scale;
  const parts = [
    colouredBox(m.x - m.x0 + 0.05, 0.026, 0.1 * s + 0.02, (m.x + m.x0) / 2, m.y - 0.012, m.z, '#1a1b1f'),
    colouredBox(0.022, 0.12, 0.022, m.x0 + 0.02, m.y - 0.07, m.z, '#1a1b1f'),
  ];
  const geo = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return geo;
}

/** `geo`'s ink hull, kicking back with it (aKick). */
function inked(geo, kick) {
  const g = outlineGeometry(geo);
  g.setAttribute('aKick', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(kick), 1));
  return g;
}

/** Move a geometry to the other side of the vehicle: its mirror image across x, then over by dx. */
function otherSide(geo, dx) {
  return mirrored(geo).translate(dx, 0, 0);
}

const twins = new Map();
/**
 * Both guns of a vehicle and what holds them on, in one geometry (one draw,
 * and one for its ink), and where their muzzles are in the vehicle's frame:
 * [left, right].
 */
export function twinGuns(kind) {
  if (twins.has(kind)) return twins.get(kind);
  const m = MOUNTS[kind];
  const s = m.scale;
  const dx = m.rod ? m.rod.x + m.rod.xR : 0; // (an auto's right-hand rod isn't quite the mirror of its left)
  const placed = gunGeometry('mg').clone().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(m.x, m.y, m.z), new THREE.Quaternion(), new THREE.Vector3(s, s, s)));
  const left = finish(placed, null, 1);
  const right = otherSide(left, dx);
  right.getAttribute('aKick').array.fill(2);
  const mountL = m.rod ? rodMount(m) : bracketMount(m);
  const mountR = otherSide(mountL, dx);
  const geo = mergeGeometries([left, right, mountL, mountR]);
  const hull = [inked(left, 1), inked(right, 2), inked(mergeGeometries([mountL, mountR]), 0)];
  const ink = mergeGeometries(hull);
  for (const g of [left, right, mountL, mountR, ...hull]) g.dispose();
  const muzzle = MUZZLE.mg.clone().multiplyScalar(s);
  const out = {
    geo,
    ink,
    muzzles: [new THREE.Vector3(m.x + muzzle.x, m.y + muzzle.y, m.z + muzzle.z), new THREE.Vector3(-m.x - muzzle.x + dx, m.y + muzzle.y, m.z + muzzle.z)],
  };
  twins.set(kind, out);
  return out;
}

const inks = {};
const ink = (t) => (inks[t] ||= makeOutlineMaterial(t));

// the recoil, in the vertex shaders: a gun (aKick 1 or 2) slides back by uKick.x or .y
const KICK_DECL = 'attribute float aKick;\nuniform vec2 uKick;';
const KICK = 'aKick > 1.5 ? uKick.y : (aKick > 0.5 ? uKick.x : 0.0)';
const STILL = { value: new THREE.Vector2() };

/** The guns' ink, kicking back with them (per vehicle: its own uKick). */
function gunInk(thickness, kick) {
  const m = makeOutlineMaterial(thickness);
  m.uniforms.uKick = kick;
  m.vertexShader = m.vertexShader
    .replace('uniform float thickness;', `uniform float thickness;\n${KICK_DECL}`)
    .replace('vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);', `vec3 kicked = position;\nkicked.z -= ${KICK};\nvec4 mvPosition = modelViewMatrix * vec4(kicked, 1.0);`);
  return m;
}

/**
 * The guns' cel material. lens: the vehicle's own lens-fade uniform (its paint's),
 * so a gun dissolves near the camera with the body it's bolted to; kick: its
 * guns' recoil (uKick: how far back each has slid), none for a weapon on its own.
 */
export function gunMaterial(lens = { value: 0 }, kick = STILL) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP_HARD });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.selfLight = selfLight;
    shader.uniforms.uLens = lens;
    shader.uniforms.uKick = kick;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${KICK_DECL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed.z -= ${KICK};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float selfLight;\nuniform float uLens;\nvoid main() {' + LENS_FADE)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * (selfLight + 0.05);')
      // metal catches a hard highlight off the sky, as the autos' chrome does
      .replace(
        '#include <opaque_fragment>',
        `{ vec3 nv = normalize(vNormal); float rim = pow(1.0 - max(0.0, dot(nv, normalize(vViewPosition))), 3.0);
           outgoingLight += step(0.55, rim) * 0.06 + step(0.8, dot(nv, normalize(vec3(-0.3, 0.9, 0.3)))) * 0.05; }
         #include <opaque_fragment>`
      );
  };
  m.customProgramCacheKey = () => 'gunToon';
  return withCityAO(m);
}

/**
 * Bolt a pair of guns onto a vehicle model (an auto's chassis, a jeep's shell, a
 * bike's body: whatever sways with it). Returns { group, mesh, muzzles, kick(side) }:
 * kick() jolts that gun back on its mount (the recoil), easing home in update(dt);
 * the mount itself stays where it's clamped.
 */
export function mountGuns(model, kind, opts = {}) {
  const t = twinGuns(kind);
  const group = new THREE.Group();
  group.name = 'guns';
  const kick = { value: new THREE.Vector2() }; // (how far back each gun has slid: x the left, y the right)
  const mat = gunMaterial(model.lens || { value: 0 }, kick);
  const mesh = new THREE.Mesh(t.geo, mat);
  mesh.castShadow = !opts.lite;
  group.add(mesh);
  let outline = null;
  if (!opts.lite) {
    outline = new THREE.Mesh(t.ink, gunInk(0.012, kick));
    group.add(outline);
  }
  const parent = opts.parent || model.chassis || model.body;
  if (opts.y) group.position.y = opts.y;
  parent.add(group);
  const detail = model.detail;
  if (detail) {
    if (outline) detail.inks.push(outline);
    if (mesh.castShadow) detail.casters.push(mesh);
    detail.small?.push(group);
  }
  const back = 0.03 * MOUNTS[kind].scale; // m a gun slides back on its cradle, firing
  const rig = {
    group,
    mesh,
    muzzles: t.muzzles.map((m) => m.clone().add(group.position)),
    recoil: [0, 0],
    /** side: 0 the left gun, 1 the right. */
    kick(side = 0) {
      rig.recoil[side ? 1 : 0] = 1;
    },
    update(dt) {
      const r = rig.recoil;
      if (!r[0] && !r[1]) return;
      r[0] = Math.max(0, r[0] - dt * 18);
      r[1] = Math.max(0, r[1] - dt * 18);
      kick.value.set(back * r[0], back * r[1]);
    },
  };
  return rig;
}

/**
 * A road mine (a pickup, or one laid on the road), made to read as one from a
 * long way off (the user, 2026-12-06: the first, olive and yellow, couldn't be
 * told from anything else): a dark gunmetal dome with eight spikes, their tips
 * red, a red and white hazard band round its rim, a steel pressure plate on top
 * and a big red lamp that blinks once it's armed (Combat). 0.66 m across.
 */
let MINE = null;
function mineGeometry() {
  if (MINE) return MINE;
  const parts = [];
  const add = (geo, rgb, at = null) => {
    if (at) geo.applyMatrix4(at);
    const n = geo.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set(rgb, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(geo.index ? geo.toNonIndexed() : geo);
  };
  const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  const metal = [0.13, 0.135, 0.15];
  const red = [0.92, 0.07, 0.09];
  // (the dome, squat)
  add(new THREE.SphereGeometry(0.27, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1), metal, T(0, 0.045, 0));
  // (its rim: a hazard band, red and white by turns)
  for (let k = 0; k < 12; k++) {
    const seg = new THREE.CylinderGeometry(0.33, 0.33, 0.055, 4, 1, true, (k / 12) * Math.PI * 2, (Math.PI * 2) / 12);
    add(seg, k % 2 ? [0.95, 0.95, 0.95] : red, T(0, 0.028, 0));
  }
  add(new THREE.CylinderGeometry(0.33, 0.33, 0.012, 24), metal, T(0, 0.002, 0));
  // (the spikes, out of the dome at a slant, red at the tips)
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const dir = new THREE.Vector3(Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const base = new THREE.Vector3(Math.cos(a) * 0.19, 0.1, Math.sin(a) * 0.19);
    const shaft = new THREE.CylinderGeometry(0.014, 0.02, 0.09, 6).applyQuaternion(q);
    add(shaft, metal, T(base.x + dir.x * 0.045, base.y + dir.y * 0.045, base.z + dir.z * 0.045));
    const tip = new THREE.ConeGeometry(0.022, 0.06, 6).applyQuaternion(q);
    add(tip, red, T(base.x + dir.x * 0.115, base.y + dir.y * 0.115, base.z + dir.z * 0.115));
  }
  // (the pressure plate)
  add(new THREE.CylinderGeometry(0.085, 0.095, 0.03, 16), [0.5, 0.52, 0.55], T(0, 0.205, 0));
  const merged = new THREE.BufferGeometry();
  let count = 0;
  for (const g of parts) count += g.attributes.position.count;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
  }
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(col, 3));
  merged.computeBoundingSphere();
  MINE = merged;
  return MINE;
}
/**
 * A repair kit (RepairPickups): two dark steel spanners crossed behind a white plate,
 * the way a game says "mends you"; the plate's glowing green cross is RepairPickups'
 * own, unlit, so it reads on any road in any light (the user, 2026-12-06: the first,
 * pale spanners in a green beam, was hard to see). Upright in its x-y plane, so it
 * shows face on as it spins; 0.6 m across.
 */
let REPAIR_GEO = null;
function repairGeometry() {
  if (REPAIR_GEO) return REPAIR_GEO;
  const parts = [];
  const add = (geo, rgb, at) => {
    geo.applyMatrix4(at);
    const n = geo.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set(rgb, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(geo.index ? geo.toNonIndexed() : geo);
  };
  const steel = [0.42, 0.47, 0.56];
  const M = (x, y, z, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(1, 1, 1));
  // a spanner along x, open jaws at both ends facing out, turned by a about the plate's middle
  const spanner = (a) => {
    const turn = M(0, 0, 0, a);
    add(new THREE.BoxGeometry(0.42, 0.055, 0.024), steel, turn.clone());
    for (const sx of [-1, 1]) {
      const gap = 0.55; // (half the jaw's opening, radians)
      const jaw = new THREE.TorusGeometry(0.062, 0.024, 6, 14, Math.PI * 2 - gap * 2);
      add(jaw, steel, turn.clone().multiply(M(sx * 0.25, 0, 0, sx > 0 ? gap : Math.PI + gap)));
    }
  };
  spanner(Math.PI / 4);
  spanner(-Math.PI / 4);
  // the white plate the cross sits on (a rounded square: a cylinder of 4 sides with its corners cut)
  const face = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  add(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 28), [0.97, 0.97, 0.95], face.clone());
  REPAIR_GEO = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  REPAIR_GEO.computeBoundingSphere();
  return REPAIR_GEO;
}

const LAMP_MAT = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.15, 0.08) });
const LAMP_GEO = new THREE.SphereGeometry(0.05, 12, 8);

/** A weapon on its own (a pickup's, a thrown grenade, a rocket in flight, a laid mine): mesh + ink. */
export function weaponMesh(name, { scale = 1, lite = false } = {}) {
  const geo = name === 'mine' ? mineGeometry() : name === 'repair' ? repairGeometry() : gunGeometry(name);
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(geo, (shared[name] ||= gunMaterial()));
  group.add(mesh);
  if (name === 'mine') {
    // (its lamp: Combat blinks it once the mine's armed)
    const lamp = new THREE.Mesh(LAMP_GEO, LAMP_MAT);
    lamp.position.set(0, 0.24, 0);
    group.add(lamp);
    group.userData.lamp = lamp;
  }
  if (!lite) group.add(new THREE.Mesh((outlines[name] ||= outlineGeometry(geo)), ink(0.016 / Math.max(0.5, scale))));
  group.scale.setScalar(scale);
  return group;
}
const shared = {};
const outlines = {};
