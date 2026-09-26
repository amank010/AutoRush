import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GeoBuilder } from '../core/GeoBuilder.js';
import { RAMP_HARD } from '../world/materials.js';
import { makeCanvas, canvasTexture } from '../world/textures.js';

// Local frame: +Z forward, +Y up, origin on the ground midway between axles.
// The driver's right is -X.

const col = (hex) => new THREE.Color(hex);
const lerp = (a, b, t) => a + (b - a) * t;
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------------------
// Shared materials (vertex coloured so one material serves every livery).
// ---------------------------------------------------------------------------
let shared = null;
// A touch of self-illumination keeps the autos readable at night.
const selfLight = { value: 0.06 };
export function setAutoSelfLight(v) {
  selfLight.value = v;
}
function withSelfLight(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.selfLight = selfLight;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float selfLight;\nvoid main() {')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * selfLight;');
  };
  mat.customProgramCacheKey = () => 'selfLight';
  return mat;
}
function sharedMaterials() {
  if (shared) return shared;
  shared = {
    body: withSelfLight(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP_HARD })),
    glass: new THREE.MeshBasicMaterial({ color: 0x9fc8e8, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }),
    head: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.95, 0.8).multiplyScalar(4) }),
    outline: makeOutlineMaterial(0.03),
    outlineThin: makeOutlineMaterial(0.016),
  };
  return shared;
}

/** Inverted-hull ink outline (comic look from the design references). */
export function makeOutlineMaterial(thickness, color = '#140f1f') {
  return new THREE.ShaderMaterial({
    uniforms: {
      thickness: { value: thickness },
      color: { value: new THREE.Color(color) },
      ...THREE.UniformsLib.fog,
    },
    vertexShader: /* glsl */ `
      uniform float thickness;
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = -mvPosition.z;
        // keep far-away outlines visible, near ones not too fat
        float t = thickness * clamp(dist / 7.0, 0.8, 3.0);
        vec3 n = normalize(normalMatrix * normal);
        mvPosition.xyz += n * t;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(color, 1.0);
        #include <fog_fragment>
      }
    `,
    side: THREE.BackSide,
    fog: true,
  });
}

/** Smooth-normal hull so the outline has no cracks at hard edges. */
function outlineGeometry(geom) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geom.attributes.position.clone());
  g.setIndex(geom.index ? geom.index.clone() : null);
  const merged = mergeVertices(g, 1e-4);
  merged.computeVertexNormals();
  return merged;
}

function deformBox(segs, fn) {
  const g = new THREE.BoxGeometry(1, 1, 1, segs[0], segs[1], segs[2]);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    fn(v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Extrude a (z, y) side profile across the width (X). */
function extrudeSide(shapeFn, width, bevel = 0.03, curveSegments = 10) {
  const shape = new THREE.Shape();
  shapeFn(shape);
  const depth = Math.max(0.01, width - bevel * 2);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments,
  });
  g.rotateY(-Math.PI / 2);
  g.translate(depth / 2, 0, 0);
  g.computeVertexNormals();
  return g;
}

/** Extrude an (x, z) top-view outline vertically between y0 and y1. */
function extrudeTop(shapeFn, y0, y1, bevel = 0.03) {
  const shape = new THREE.Shape();
  shapeFn(shape);
  const depth = Math.max(0.01, y1 - y0 - bevel * 2);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  g.rotateX(Math.PI / 2); // extrusion now points down (-Y), shape Y -> +Z
  g.translate(0, y1 - bevel, 0);
  g.computeVertexNormals();
  return g;
}

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const P = new THREE.Vector3();
const E = new THREE.Euler();

function mat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  E.set(rx, ry, rz);
  Q.setFromEuler(E);
  return M.compose(P.set(x, y, z), Q, S.set(sx, sy, sz));
}

/** Matrix placing a Y-aligned primitive between points a and b. */
function between(a, b) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  Q.setFromUnitVectors(UP, dir.normalize());
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  return { m: M.compose(mid, Q, S.set(1, 1, 1)), len };
}

// ---------------------------------------------------------------------------
// Decals (rear panel with louvres, slogan, CNG sticker, plate; side sticker)
// ---------------------------------------------------------------------------
function decalTexture(livery) {
  const W = 512;
  const H = 512;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const body = new THREE.Color(livery.body);
  const dark = `rgb(${(body.r * 0.55 * 255) | 0},${(body.g * 0.55 * 255) | 0},${(body.b * 0.55 * 255) | 0})`;
  const darkS = '#' + new THREE.Color(livery.body).multiplyScalar(0.62).getHexString();
  ctx.clearRect(0, 0, W, H);

  // ---- rear panel (top half, 512 x 256)
  // louvres
  ctx.fillStyle = darkS || dark;
  for (let r = 0; r < 4; r++) {
    for (let k = 0; k < 2; k++) {
      const x = 118 + k * 146;
      const y = 40 + r * 26;
      ctx.beginPath();
      ctx.roundRect(x, y, 128, 13, 6);
      ctx.fill();
    }
  }
  // slogan (hand-painted look)
  const isHindi = /[ऀ-ॿ]/.test(livery.slogan);
  ctx.font = isHindi ? '700 44px "Baloo 2", sans-serif' : '700 46px "Teko", "Impact", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = isHindi ? 44 : 46;
  while (ctx.measureText(livery.slogan).width > 420 && size > 20) {
    size -= 2;
    ctx.font = isHindi ? `700 ${size}px "Baloo 2", sans-serif` : `700 ${size}px "Teko", "Impact", sans-serif`;
  }
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.strokeText(livery.slogan, 256, 172);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(livery.slogan, 256, 172);
  // number plate (commercial = yellow)
  ctx.fillStyle = '#f8d648';
  ctx.beginPath();
  ctx.roundRect(186, 205, 140, 40, 5);
  ctx.fill();
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#111';
  ctx.font = '700 30px "Teko", sans-serif';
  ctx.fillText(livery.plate, 256, 227);
  // CNG diamond sticker
  const cng = (cx, cy, s) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-s, -s, s * 2, s * 2);
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 3;
    ctx.strokeRect(-s + 4, -s + 4, s * 2 - 8, s * 2 - 8);
    ctx.restore();
    ctx.fillStyle = '#111';
    ctx.font = `700 ${s * 0.9}px "Teko", sans-serif`;
    ctx.fillText('CNG', cx, cy + 2);
  };
  cng(62, 196, 26);

  // ---- side sticker area (bottom-left quarter, 256 x 256)
  cng(128, 384, 70);
  // ---- side stripe band (bottom-right quarter)
  ctx.fillStyle = livery.stripe;
  ctx.fillRect(256, 300, 256, 26);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(256, 330, 256, 10);

  const t = canvasTexture(c, { repeat: false, aniso: 4 });
  return t;
}

// ---------------------------------------------------------------------------
// The model
// ---------------------------------------------------------------------------
/**
 * Build an auto-rickshaw. Returns handles to the animated parts.
 * opts.passengers: 0..2, opts.cap: driver wears a cap
 */
export function buildAuto(livery, opts = {}) {
  const mats = sharedMaterials();
  const C = {
    body: col(livery.body),
    bodyDark: col(livery.body).multiplyScalar(0.6),
    roof: col(livery.roof),
    trim: col(livery.trim),
    stripe: col(livery.stripe),
    seat: col(livery.seat),
    black: col('#1a1a22'),
    chrome: col('#d9dde3'),
    tyre: col('#1b1b21'),
    rim: col('#c9ccd2'),
    skin: col(opts.skin || '#8a5a3c'),
    hair: col('#15110f'),
    shirt: col(livery.shirt),
    pants: col('#3a3a48'),
    rearGlass: col('#27324a'),
    indicator: col('#ff9a1f'),
  };

  const body = new GeoBuilder(); // everything static, vertex coloured
  const ink = new GeoBuilder(); // subset that gets an outline
  const add = (geom, m, c, outline = true) => {
    body.addGeometry(geom, m, c);
    if (outline) ink.addGeometry(geom, m, c);
  };
  const I = new THREE.Matrix4();

  // ---- lower tub (rear passenger body)
  const tub = extrudeTop(
    (s) => {
      const x0 = -0.64, x1 = 0.64, z0 = -1.28, z1 = -0.32, r = 0.2;
      s.moveTo(x0, z1);
      s.lineTo(x0, z0 + r);
      s.quadraticCurveTo(x0, z0, x0 + r, z0);
      s.lineTo(x1 - r, z0);
      s.quadraticCurveTo(x1, z0, x1, z0 + r);
      s.lineTo(x1, z1);
      s.lineTo(x0, z1);
    },
    0.36,
    0.96,
    0.035
  );
  add(tub, I, C.body);
  // belt-line trim strip along the tub top
  add(new THREE.BoxGeometry(1.36, 0.05, 1.0), mat(0, 0.975, -0.8), C.trim);
  // floor / entry sill
  add(new THREE.BoxGeometry(1.2, 0.1, 0.8), mat(0, 0.4, 0.02), C.bodyDark);
  // rear bumper
  add(new THREE.BoxGeometry(1.34, 0.1, 0.1), mat(0, 0.4, -1.34), C.trim);
  add(new THREE.BoxGeometry(1.2, 0.05, 0.06), mat(0, 0.47, -1.33), C.black, false);

  // ---- front cowl (tapered nose housing the headlight)
  const cowl = deformBox([8, 8, 6], (v) => {
    const t = v.y + 0.5; // 0 bottom .. 1 top
    const f = v.z + 0.5; // 0 back .. 1 front
    const yBot = lerp(0.37, 0.56, f);
    const y = lerp(yBot, 1.22, t);
    const zFront = lerp(1.3, 1.02, t) + Math.sin(t * Math.PI) * 0.06;
    let z = lerp(0.28, zFront, f);
    const halfFront = lerp(0.34, 0.56, t);
    const half = lerp(0.62, halfFront, f * f);
    const x = v.x * 2 * half;
    z -= f * (x / half) ** 2 * 0.16;
    v.set(x, y, z);
  });
  add(cowl, I, C.body);
  // coloured band + stripes under the windscreen (reference photo #2)
  add(new THREE.BoxGeometry(1.12, 0.1, 0.05), mat(0, 1.17, 1.06, -0.38), C.trim);
  add(new THREE.BoxGeometry(1.08, 0.025, 0.055), mat(0, 1.1, 1.085, -0.38), C.stripe, false);
  // headlight: chrome ring + lens
  const headZ = 1.17;
  add(new THREE.CylinderGeometry(0.11, 0.12, 0.08, 18), mat(0, 0.95, headZ, Math.PI / 2 - 0.4), C.chrome);
  // black "face" grille under the headlight
  add(new THREE.BoxGeometry(0.34, 0.16, 0.06), mat(0, 0.7, 1.25, -0.3), C.black);
  // indicators
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.1, 0.06, 0.06), mat(sx * 0.47, 1.2, 1.0), C.indicator, false);

  // ---- front fender + fork are part of the steerable front assembly (below)

  // ---- windscreen frame
  const wsBottom = { y: 1.23, z: 0.95, hw: 0.54 };
  const wsTop = { y: 1.76, z: 0.8, hw: 0.57 };
  for (const sx of [-1, 1]) {
    const a = new THREE.Vector3(sx * wsBottom.hw, wsBottom.y, wsBottom.z);
    const b = new THREE.Vector3(sx * wsTop.hw, wsTop.y, wsTop.z);
    const { m, len } = between(a, b);
    add(new THREE.BoxGeometry(0.05, len, 0.05), m, C.black);
  }
  add(new THREE.BoxGeometry(1.16, 0.05, 0.06), mat(0, wsTop.y - 0.02, wsTop.z), C.black);
  // sun-visor band (green/yellow like the Bajaj RE)
  add(new THREE.BoxGeometry(1.14, 0.09, 0.03), mat(0, wsTop.y - 0.08, wsTop.z + 0.01, -0.28), C.trim, false);
  // mirrors on stalks
  for (const sx of [-1, 1]) {
    const a = new THREE.Vector3(sx * 0.55, 1.36, 0.9);
    const b = new THREE.Vector3(sx * 0.72, 1.46, 0.95);
    const { m, len } = between(a, b);
    add(new THREE.CylinderGeometry(0.012, 0.012, len, 6), m, C.black, false);
    add(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 14), mat(sx * 0.74, 1.5, 0.96, Math.PI / 2, 0, 0), C.chrome);
  }

  // ---- canvas canopy: roof slab + rear hood with rounded back (one profile)
  const canopy = extrudeSide(
    (s) => {
      s.moveTo(0.86, 1.73);
      s.lineTo(-0.78, 1.73);
      s.lineTo(-0.78, 0.99);
      s.lineTo(-1.24, 0.99);
      s.lineTo(-1.28, 1.36);
      s.quadraticCurveTo(-1.3, 1.78, -1.0, 1.79);
      s.lineTo(0.78, 1.79);
      s.quadraticCurveTo(0.89, 1.79, 0.9, 1.76);
      s.lineTo(0.86, 1.73);
    },
    1.3,
    0.04
  );
  add(canopy, I, C.roof);
  // side canvas flap edge (darker seam)
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.02, 0.05, 1.62), mat(sx * 0.675, 1.72, 0.05), C.roof.clone().multiplyScalar(0.75), false);
  // oval rear window
  add(new THREE.CylinderGeometry(0.36, 0.36, 0.03, 24), mat(0, 1.4, -1.335, Math.PI / 2, 0, 0, 1, 1, 0.42), C.black);
  add(new THREE.CylinderGeometry(0.32, 0.32, 0.035, 24), mat(0, 1.4, -1.34, Math.PI / 2, 0, 0, 1, 1, 0.38), C.rearGlass, false);
  add(new THREE.BoxGeometry(0.2, 0.03, 0.01), mat(-0.08, 1.46, -1.36, 0, 0, 0.3), col('#6b7fa8'), false);
  // roof support poles at the entry
  for (const sx of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.78, 6), mat(sx * 0.62, 1.35, -0.34), C.chrome, false);
  }

  // ---- seats
  add(new THREE.BoxGeometry(1.14, 0.16, 0.48), mat(0, 0.8, -0.56), C.seat);
  add(new THREE.BoxGeometry(1.14, 0.5, 0.1), mat(0, 1.12, -0.74, 0.08), C.seat);
  add(new THREE.BoxGeometry(0.5, 0.1, 0.3), mat(0, 0.82, 0.16), C.seat);

  // ---- driver
  const addPerson = (x, z, shirt, seatY, leanFwd, driver) => {
    // torso
    add(new THREE.CapsuleGeometry(0.16, 0.3, 4, 10), mat(x, seatY + 0.36, z, leanFwd, 0, 0, 1.18, 1, 0.85), shirt);
    // head + hair
    const hz = z + (driver ? 0.07 : 0.02);
    add(new THREE.SphereGeometry(0.1, 14, 10), mat(x, seatY + 0.75, hz), C.skin);
    if (opts.cap && driver) {
      add(new THREE.CylinderGeometry(0.105, 0.11, 0.07, 14), mat(x, seatY + 0.82, hz), col(opts.capColor || '#e9e2cf'));
    } else {
      add(new THREE.SphereGeometry(0.106, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(x, seatY + 0.765, hz - 0.012), C.hair);
    }
    // thighs
    for (const sx of [-1, 1]) {
      const a = new THREE.Vector3(x + sx * 0.09, seatY + 0.06, z);
      const b = new THREE.Vector3(x + sx * 0.11, seatY + 0.1, z + 0.36);
      const { m, len } = between(a, b);
      add(new THREE.CapsuleGeometry(0.07, len, 3, 8), m, C.pants, false);
      const c2 = new THREE.Vector3(x + sx * 0.12, 0.47, z + 0.44);
      const r = between(b, c2);
      add(new THREE.CapsuleGeometry(0.06, r.len, 3, 8), r.m, C.pants, false);
    }
  };
  addPerson(0, 0.12, C.shirt, 0.86, 0.18, true);
  // arms reaching the handlebar
  for (const sx of [-1, 1]) {
    const a = new THREE.Vector3(sx * 0.2, 1.37, 0.14);
    const b = new THREE.Vector3(sx * 0.29, 1.13, 0.5);
    const { m, len } = between(a, b);
    add(new THREE.CapsuleGeometry(0.055, len, 3, 8), m, C.shirt, false);
    add(new THREE.SphereGeometry(0.05, 8, 6), mat(b.x, b.y, b.z), C.skin, false);
  }
  const passengerShirts = ['#d8452f', '#3b7dd8', '#f2c14e', '#7e57c2', '#26a69a'];
  for (let p = 0; p < (opts.passengers || 0); p++) {
    const x = p === 0 ? 0.28 : -0.28;
    addPerson(x, -0.56, col(passengerShirts[((opts.seed || 0) + p * 2) % passengerShirts.length]), 0.84, -0.05, false);
  }

  // ---- geometry -> meshes
  const root = new THREE.Group();
  root.name = 'auto';
  const pivot = new THREE.Group(); // roll pivot (moved to the outer wheel line)
  const chassis = new THREE.Group(); // offset opposite to pivot
  root.add(pivot);
  pivot.add(chassis);

  const bodyMesh = new THREE.Mesh(body.toGeometry(), mats.body);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  chassis.add(bodyMesh);
  const inkMesh = new THREE.Mesh(outlineGeometry(ink.toGeometry()), mats.outline);
  chassis.add(inkMesh);

  // windscreen glass
  const glassGeo = new THREE.BufferGeometry();
  const gv = [
    -wsBottom.hw, wsBottom.y, wsBottom.z, wsBottom.hw, wsBottom.y, wsBottom.z, wsTop.hw, wsTop.y, wsTop.z,
    -wsBottom.hw, wsBottom.y, wsBottom.z, wsTop.hw, wsTop.y, wsTop.z, -wsTop.hw, wsTop.y, wsTop.z,
  ];
  glassGeo.setAttribute('position', new THREE.Float32BufferAttribute(gv, 3));
  glassGeo.computeVertexNormals();
  const glass = new THREE.Mesh(glassGeo, mats.glass);
  glass.renderOrder = 2;
  chassis.add(glass);

  // decals
  const decalTex = decalTexture(livery);
  const decalMat = withSelfLight(new THREE.MeshToonMaterial({ map: decalTex, transparent: true, alphaTest: 0.35, gradientMap: RAMP_HARD, depthWrite: true }));
  const decalGeo = new GeoBuilder();
  const w = new THREE.Color(1, 1, 1);
  // rear panel (faces -Z)
  decalGeo.quad([0.6, 0.42, -1.325], [-0.6, 0.42, -1.325], [-0.6, 0.94, -1.325], [0.6, 0.94, -1.325], [0, 0.5, 1, 0.5, 1, 1, 0, 1], w);
  // side CNG stickers on the cowl
  const stk = [0.02, 0.02, 0.48, 0.02, 0.48, 0.48, 0.02, 0.48];
  decalGeo.quad([0.565, 0.62, 0.72], [0.61, 0.62, 0.42], [0.61, 0.92, 0.42], [0.565, 0.92, 0.72], stk, w);
  decalGeo.quad([-0.61, 0.62, 0.42], [-0.565, 0.62, 0.72], [-0.565, 0.92, 0.72], [-0.61, 0.92, 0.42], stk, w);
  // side stripes along the tub
  decalGeo.quad([0.68, 0.62, -0.34], [0.68, 0.62, -1.12], [0.68, 0.72, -1.12], [0.68, 0.72, -0.34], [0.5, 0.33, 1, 0.33, 1, 0.43, 0.5, 0.43], w);
  decalGeo.quad([-0.68, 0.62, -1.12], [-0.68, 0.62, -0.34], [-0.68, 0.72, -0.34], [-0.68, 0.72, -1.12], [0.5, 0.33, 1, 0.33, 1, 0.43, 0.5, 0.43], w);
  const decal = new THREE.Mesh(decalGeo.toGeometry(), decalMat);
  chassis.add(decal);

  // tail lights (own material so brake lights can flare)
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.08, 0.05).multiplyScalar(1.6) });
  const tailGeo = new THREE.BoxGeometry(0.1, 0.13, 0.04);
  const tails = [];
  for (const sx of [-1, 1]) {
    const t = new THREE.Mesh(tailGeo, tailMat);
    t.position.set(sx * 0.5, 0.74, -1.33);
    chassis.add(t);
    tails.push(t);
  }
  // headlight lens
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.085, 18), mats.head);
  lens.position.set(0, 0.95, headZ + 0.045);
  lens.rotation.x = -0.4;
  chassis.add(lens);

  // ---- handlebar (rotates with steering)
  const handle = new THREE.Group();
  handle.position.set(0, 0.95, 0.66);
  handle.rotation.x = -0.35;
  const hb = new GeoBuilder();
  hb.addGeometry(new THREE.CylinderGeometry(0.025, 0.025, 0.32, 8), mat(0, 0.12, 0), C.black);
  hb.addGeometry(new THREE.CylinderGeometry(0.018, 0.018, 0.66, 8), mat(0, 0.27, -0.02, 0, 0, Math.PI / 2), C.chrome);
  for (const sx of [-1, 1]) hb.addGeometry(new THREE.CylinderGeometry(0.028, 0.028, 0.12, 8), mat(sx * 0.3, 0.27, -0.02, 0, 0, Math.PI / 2), C.black);
  const hbMesh = new THREE.Mesh(hb.toGeometry(), mats.body);
  handle.add(hbMesh);
  chassis.add(handle);

  // ---- wheels
  const wheelGeo = (() => {
    const g = new GeoBuilder();
    g.addGeometry(new THREE.CylinderGeometry(0.23, 0.23, 0.13, 20), mat(0, 0, 0, 0, 0, Math.PI / 2), C.tyre);
    g.addGeometry(new THREE.CylinderGeometry(0.135, 0.135, 0.135, 14), mat(0, 0, 0, 0, 0, Math.PI / 2), C.rim);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      for (const sx of [-1, 1]) g.addGeometry(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 6), mat(sx * 0.072, Math.cos(a) * 0.085, Math.sin(a) * 0.085, 0, 0, Math.PI / 2), C.black);
    }
    for (const sx of [-1, 1]) g.addGeometry(new THREE.TorusGeometry(0.115, 0.012, 6, 20), mat(sx * 0.068, 0, 0, 0, Math.PI / 2, 0), C.black);
    g.addGeometry(new THREE.CylinderGeometry(0.05, 0.05, 0.145, 10), mat(0, 0, 0, 0, 0, Math.PI / 2), C.bodyDark);
    return g.toGeometry();
  })();
  const tyreInk = outlineGeometry(new THREE.CylinderGeometry(0.23, 0.23, 0.13, 20).rotateZ(Math.PI / 2));
  const makeWheel = () => {
    const w = new THREE.Group();
    const m = new THREE.Mesh(wheelGeo, mats.body);
    m.castShadow = true;
    w.add(m);
    w.add(new THREE.Mesh(tyreInk, mats.outlineThin));
    return w;
  };
  const rearWheels = [];
  for (const sx of [-1, 1]) {
    const w = makeWheel();
    w.position.set(sx * 0.56, 0.23, -0.86);
    chassis.add(w);
    rearWheels.push(w);
  }

  // ---- front assembly: fork, fender, wheel (yaws with steering)
  const front = new THREE.Group();
  front.position.set(0, 0.23, 1.02);
  const fa = new GeoBuilder();
  for (const sx of [-1, 1]) {
    const a = new THREE.Vector3(sx * 0.09, 0.0, 0);
    const b = new THREE.Vector3(sx * 0.07, 0.42, -0.08);
    const { m, len } = between(a, b);
    fa.addGeometry(new THREE.CylinderGeometry(0.022, 0.022, len, 8), m, C.chrome);
  }
  // fender arc (boxes along an arc over the wheel)
  for (let k = 0; k <= 6; k++) {
    const a = lerp(0.3, 2.45, k / 6);
    // box length (local z) tangent to the arc, thickness (local y) radial
    fa.addGeometry(new THREE.BoxGeometry(0.2, 0.035, 0.13), mat(0, Math.sin(a) * 0.3, Math.cos(a) * 0.3, -(a + Math.PI / 2), 0, 0), C.body);
  }
  const faGeo = fa.toGeometry();
  const faMesh = new THREE.Mesh(faGeo, mats.body);
  faMesh.castShadow = true;
  front.add(faMesh);
  front.add(new THREE.Mesh(outlineGeometry(faGeo), mats.outlineThin));
  const frontWheel = makeWheel();
  front.add(frontWheel);
  chassis.add(front);

  // ---- light glows
  const glowTex = opts.glowTexture;
  let tailGlows = [];
  let headGlow = null;
  if (glowTex) {
    const tailGlowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xff2a1a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 });
    for (const t of tails) {
      const s = new THREE.Sprite(tailGlowMat);
      s.scale.set(0.55, 0.55, 1);
      s.position.copy(t.position).add(new THREE.Vector3(0, 0, -0.06));
      chassis.add(s);
      tailGlows.push(s);
    }
    const headGlowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xfff1d0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 });
    headGlow = new THREE.Sprite(headGlowMat);
    headGlow.scale.set(1.1, 1.1, 1);
    headGlow.position.set(0, 0.95, headZ + 0.12);
    chassis.add(headGlow);
  }

  // contact shadow blob (always under the auto)
  if (opts.shadowMaterial) {
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 3.2), opts.shadowMaterial);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.03;
    blob.renderOrder = 1;
    root.add(blob);
  }

  return {
    root,
    pivot,
    chassis,
    front,
    frontWheel,
    rearWheels,
    handle,
    tailMat,
    tailGlows,
    headGlow,
    lensPos: new THREE.Vector3(0, 0.95, headZ),
    exhaustPos: new THREE.Vector3(0.42, 0.3, -1.3),
    dispose() {
      decalTex.dispose();
      decalMat.dispose();
      tailMat.dispose();
    },
  };
}
