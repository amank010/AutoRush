import * as THREE from 'three';
import { noteBoxFront } from './hqDressing.js';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { FACADE_TILE, mulberry32 } from './textures.js';
import { addSignQuad, addCurvedSign, BRANDS, MALLS, SHOPS, CP_SHOPS } from './signs.js';
import { CROSS } from '../track/roadMesh.js';
import { planned } from './cityPlan.js';
import { geoFrame } from '../track/route.js';
import { propModels } from './propModels.js';

const C = (h) => new THREE.Color(h);
const GLASS_TINTS = ['#8fd3e8', '#8fb8f0', '#a8c4d8', '#9fe0c8', '#e6cfae', '#c8b8f0', '#9cc9ff'].map(C);
const CONCRETE_TINTS = ['#f2e6d8', '#f5d0b8', '#e8e0d0', '#f0e0a8', '#d8e0e8', '#f0c8c8', '#e0d4f0'].map(C);
const BAZAAR_TINTS = ['#f7a8b8', '#f7e08a', '#a8d8f0', '#b8e8b0', '#f7c08a', '#d8b8f0', '#fff1dc', '#9fe8d8'].map(C);
const PODIUM = ['#bfb4a8', '#8a8a96', '#d8d0c8', '#6f7a8a'].map(C);
const LED = ['#3ee0ff', '#ff3fae', '#ffffff', '#b45bff', '#ffd23f'].map((h) => C(h).multiplyScalar(2.2));
const TANK = C('#1c1c22');
const WHITE_TINT = C('#ffffff');
// Delhi: Lutyens' whitewash, Dholpur sandstone, CP's colonnade white
const BUNGALOW_TINTS = ['#f4efe4', '#f1e6cf', '#efe9df', '#f3e2c4'].map(C);
const SANDSTONE = C('#e3c79a');
const RED_SANDSTONE = C('#b55a3c');
const CP_WHITE = C('#f5f3ee');
const OLD_DELHI_TINTS = ['#e8c9a0', '#d9a382', '#f0dcb4', '#c98b6b', '#e6d2b8', '#b9c7a3', '#f2b8a0'].map(C);

/**
 * City builder: places themed buildings along each zone of the track, then
 * fills the rest of the map with background blocks for a dense skyline.
 */
export function buildBuildings(world) {
  const { track, occ, atlas } = world;
  const rnd = mulberry32(2026);
  const cb = new ChunkedBuilder(200);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const range = (a, b) => a + rnd() * (b - a);
  let brandIdx = 0;
  let shopIdx = 0;
  let mallIdx = 0;

  const neonColor = new THREE.Color(1, 1, 1).multiplyScalar(1.0);
  // the track's own walls (layout.env): what its ordinary low buildings and
  // shop-house sides are made of, so each place has its own look
  const env = track.layout.env || {};
  const LOW = env.lowrise || 'concrete';
  const SIDES = env.shopSides || 'concrete';
  const lowTile = FACADE_TILE[LOW];

  // ---------------------------------------------------------------- helpers
  // local -> world for a building at (x, z) rotated ry (local +z = front)
  const L2W = (x, z, ry, lx, lz) => [x + lx * Math.cos(ry) + lz * Math.sin(ry), z - lx * Math.sin(ry) + lz * Math.cos(ry)];

  world.brandPlacements = [];
  /**
   * Lit company lettering, top edge at height y, faceOffset in front of
   * (x, z) along ry. With wrap, it bends round a cylinder of radius
   * faceOffset centred on (x, z) instead of standing flat.
   */
  function brandSign(key, x, y, z, ry, maxW, faceOffset, wrap = false) {
    const item = atlas.get(key);
    const w = Math.min(maxW, 30);
    const h = w / item.aspect;
    const fx = Math.sin(ry);
    const fz = Math.cos(ry);
    const [px, pz] = [x + fx * faceOffset, z + fz * faceOffset];
    world.brandPlacements.push({ key, x: Math.round(px), y: Math.round(y), z: Math.round(pz), w: Math.round(w), ry: +ry.toFixed(3), wrap });
    if (!wrap) {
      addSignQuad(cb.get(px, pz, 'signNeon'), item, px, y - h / 2, pz, w, h, ry);
      return;
    }
    // viewer's right is (fz, -fx); sweep the arc from their left to right
    const n = Math.max(6, Math.ceil(w / 2));
    const half = w / 2 / faceOffset;
    const pts = [];
    for (let k = 0; k <= n; k++) {
      const a = -half + (2 * half * k) / n;
      const dx = fx * Math.cos(a) + fz * Math.sin(a);
      const dz = fz * Math.cos(a) - fx * Math.sin(a);
      pts.push({ x: x + dx * faceOffset, y: y - h / 2, z: z + dz * faceOffset });
    }
    addCurvedSign(cb.get(px, pz, 'signNeon'), item, pts, h);
  }

  function nextBrand() {
    const b = BRANDS[brandIdx % BRANDS.length];
    brandIdx++;
    return 'brand_' + b.key;
  }

  // ---------------------------------------------------------------- relief
  let closeUp = false; // (on the road itself: the background blocks stay plain, they're only ever far off)
  const RING = { faces: '+x-x+z-z+y-y' };
  /**
   * What makes a block read as built and not a textured box, in real geometry
   * and at real depths, as on any real building: a base course it stands on, a
   * string course standing out at each floor's slab, piers up the corners, a
   * cornice under the parapet. y0..h: the part of the block to dress; floor: its
   * storey height; slabAt: where in the storey the slab line falls.
   */
  function dress(x, z, ry, w, d, y0, h, { color, floor = 3.2, slabAt = 0.25, every = 1, plinth = 0.9, plinthColor = null, bandOut = 0.1, bandH = 0.22, piers = 1, pierOut = 0.22, cornice = 0.35 } = {}) {
    if (!closeUp) return;
    const b = cb.get(x, z, 'plain');
    const c = color || C('#d8d0c4');
    const dark = c.clone().multiplyScalar(0.82);
    if (plinth) b.box(x, y0 + plinth / 2, z, w + 0.36, plinth, d + 0.36, ry, plinthColor || c.clone().multiplyScalar(0.62), RING);
    for (let k = Math.ceil((y0 + plinth) / floor), n = 0; (k + 1) * floor < h - 1; k++, n++) {
      if (n % every) continue;
      b.box(x, k * floor + slabAt, z, w + bandOut * 2, bandH, d + bandOut * 2, ry, dark, RING);
    }
    if (cornice) b.box(x, h - 0.3, z, w + cornice * 2, 0.34, d + cornice * 2, ry, dark, RING);
    if (piers) {
      const my = (y0 + h) / 2;
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const [px, pz] = L2W(x, z, ry, sx * (w / 2 - 0.2 + pierOut), sz * (d / 2 - 0.2 + pierOut));
        cb.get(px, pz, 'plain').box(px, my, pz, 0.9, h - y0, 0.9, ry, c.clone().multiplyScalar(0.92));
      }
    }
  }

  /**
   * A tower's frame, off the glass as a real curtain wall's is: a slab edge at
   * each floor, fins up the faces every other bay. (Real towers set the glass a
   * metre or so behind these: that's the whole depth of their look.)
   */
  function towerFrame(x, z, ry, w, d, y0, h, color) {
    if (!closeUp) return;
    const b = cb.get(x, z, 'plain');
    const STOREY = FACADE_TILE.glass[1] / 4;
    for (let k = Math.ceil(y0 / STOREY); k * STOREY + 0.3 < h - 1; k++) b.box(x, k * STOREY + 0.3, z, w + 0.5, 0.42, d + 0.5, ry, color, RING);
    const fin = color.clone().multiplyScalar(1.05);
    const my = (y0 + h) / 2;
    const BAY = (FACADE_TILE.glass[0] / 4) * 2;
    for (const sz of [-1, 1]) {
      for (let lx = -w / 2; lx <= w / 2 + 0.01; lx += BAY) {
        const [fx, fz] = L2W(x, z, ry, lx, sz * (d / 2 + 0.28));
        cb.get(fx, fz, 'plain').box(fx, my, fz, 0.2, h - y0, 0.56, ry, fin);
      }
    }
    for (const sx of [-1, 1]) {
      for (let lz = -d / 2; lz <= d / 2 + 0.01; lz += BAY) {
        const [fx, fz] = L2W(x, z, ry, sx * (w / 2 + 0.28), lz);
        cb.get(fx, fz, 'plain').box(fx, my, fz, 0.56, h - y0, 0.2, ry, fin);
      }
    }
  }

  /** A row of balconies up the front: slab, solid front and sides, a dark doorway behind. */
  function balconies(x, z, ry, w, d, h, floor, color, rows = 2) {
    if (!closeUp) return;
    const bw = Math.min(5, (w / rows) * 0.7);
    for (let r = 0; r < rows; r++) {
      const lx = -w / 2 + (w / rows) * (r + 0.5);
      for (let fy = floor; fy < h - floor * 0.8; fy += floor) {
        const [ax, az] = L2W(x, z, ry, lx, d / 2 + 0.6);
        const bb = cb.get(ax, az, 'plain');
        bb.box(ax, fy, az, bw, 0.16, 1.25, ry, color);
        const [fx, fz] = L2W(x, z, ry, lx, d / 2 + 1.18);
        bb.box(fx, fy + 0.52, fz, bw, 0.9, 0.1, ry, color.clone().multiplyScalar(0.9));
        for (const s of [-1, 1]) {
          const [sx, sz] = L2W(x, z, ry, lx + s * (bw / 2 - 0.05), d / 2 + 0.6);
          bb.box(sx, fy + 0.52, sz, 0.1, 0.9, 1.2, ry, color.clone().multiplyScalar(0.84));
        }
      }
    }
  }

  /** A roof's life: stair and lift room, water tanks, an air conditioner or two. */
  function roofStuff(x, z, ry, w, d, h, tint) {
    if (!closeUp) return;
    const [qx, qz] = L2W(x, z, ry, range(-w * 0.2, w * 0.2), range(-d * 0.2, d * 0.2));
    cb.get(qx, qz, 'plain').box(qx, h + 1.4, qz, Math.min(5, w * 0.3), 2.8, Math.min(4, d * 0.3), ry, tint.clone().multiplyScalar(0.88));
    for (let k = 0; k < 3; k++) {
      const [ax, az] = L2W(x, z, ry, range(-w * 0.4, w * 0.4), range(-d * 0.4, d * 0.4));
      cb.get(ax, az, 'plain').box(ax, h + 0.45, az, 1.1, 0.9, 0.7, ry + 0.3, C('#c7c9cb'));
    }
  }

  /**
   * A converted building (propModels): 'tower' or 'office', its frame in the
   * tint given, its glass mirroring the sky. Long side along the road.
   */
  function heroBuilding(kind, x, z, ry, tint, turn = Math.PI / 2) {
    const lib = propModels();
    if (!lib) return;
    (world.heroPlaced ||= []).push([kind, x, z, ry]);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry + turn);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(1, 1, 1));
    cb.get(x, z, 'plain').addGeometry(lib.geo[`${kind}_frame_0`], m, tint);
    cb.get(x, z, 'heroGlass').addGeometry(lib.geo[`${kind}_glass_0`], m, new THREE.Color(1, 1, 1));
  }

  /**
   * A roadside civic block, of the kind every Indian town has, built from
   * nothing but boxes in layers: limewashed walls on a stained plinth, a drip
   * moulding round each floor, deep-set windows, a boundary wall with its grimy
   * coping, a parapet round the roof with a black plastic water tank on it, a
   * board over the door, the pipes and the meter box of a real one.
   */
  function civicBlock(x, z, ry, w, d) {
    (world.civicPlaced ||= []).push([x, z, ry]);
    const LIME = pick([C('#d9c35a'), C('#e0c766'), C('#cdbb72')]);
    const MAROON = C('#7d3323');
    const GRIME = C('#8f8778');
    const H1 = 3.4;
    const H = 6.6;
    // walls, set back from the front by the forecourt
    const yard = 3.2;
    const [wx, wz] = L2W(x, z, ry, 0, -yard / 2);
    const dd = d - yard;
    const b = cb.get(wx, wz, 'plain');
    b.box(wx, H / 2, wz, w, H, dd, ry, LIME);
    b.box(wx, 0.45, wz, w + 0.14, 0.9, dd + 0.14, ry, GRIME, RING); // the plinth
    // the drip mouldings: a coloured band standing out at each floor
    for (const y of [H1, H - 0.3]) b.box(wx, y, wz, w + 0.5, 0.2, dd + 0.5, ry, MAROON, RING);
    // the parapet round the roof: four low walls, not a block
    const para = 1.0;
    const t = 0.22;
    b.box(wx, H + para / 2, wz, w, para, t, ry, LIME);
    for (const [lx, lz, sx, sz] of [[0, dd / 2 - t / 2, w, t], [0, -dd / 2 + t / 2, w, t], [w / 2 - t / 2, 0, t, dd], [-w / 2 + t / 2, 0, t, dd]]) {
      const [px, pz] = L2W(wx, wz, ry, lx, lz);
      cb.get(px, pz, 'plain').box(px, H + para / 2, pz, sx, para, sz, ry, LIME.clone().multiplyScalar(0.94));
    }
    b.box(wx, H + 0.03, wz, w - t * 2, 0.06, dd - t * 2, ry, C('#8e8a80'));
    // windows: a frame standing proud of the wall, the dark glass well back inside it
    const front = dd / 2;
    const win = (lx, y, ww, wh) => {
      const [fx, fz] = L2W(wx, wz, ry, lx, front + 0.03);
      const g = cb.get(fx, fz, 'plain');
      g.box(fx, y, fz, ww, wh, 0.06, ry, C('#1c2028'));
      for (const s2 of [-1, 1]) {
        const [sx, sz] = L2W(wx, wz, ry, lx + s2 * (ww / 2 + 0.06), front + 0.09);
        cb.get(sx, sz, 'plain').box(sx, y, sz, 0.14, wh + 0.28, 0.18, ry, MAROON);
        const [tx, tz] = L2W(wx, wz, ry, lx, front + 0.09);
        cb.get(tx, tz, 'plain').box(tx, y + s2 * (wh / 2 + 0.07), tz, ww + 0.28, 0.14, 0.18, ry, MAROON);
      }
    };
    for (const lx of [-w * 0.3, w * 0.3]) win(lx, H1 + 1.5, 1.5, 1.1);
    for (const lx of [-w * 0.3, w * 0.3]) win(lx, 1.9, 1.3, 1.5);
    // the doorway: a dark opening, and over it the board
    const [dx, dz] = L2W(wx, wz, ry, 0, front + 0.03);
    cb.get(dx, dz, 'plain').box(dx, 1.25, dz, 1.7, 2.5, 0.06, ry, C('#10121a'));
    const item = atlas.get('place_civic');
    if (item) {
      const [bx, bz] = L2W(wx, wz, ry, 0, front + 0.28);
      addSignQuad(cb.get(bx, bz, 'signBoard'), item, bx, H1 + 0.62, bz, Math.min(6.4, w * 0.8), Math.min(6.4, w * 0.8) / item.aspect, ry);
    }
    // the forecourt's boundary wall, rendered and stained, a gap for the gate
    const W2 = C('#a39a88');
    const wallZ = d / 2 - 0.12;
    for (const s2 of [-1, 1]) {
      const [mx, mz] = L2W(x, z, ry, s2 * (w / 4 + 1.1), wallZ);
      const g = cb.get(mx, mz, 'plain');
      g.box(mx, 0.7, mz, w / 2 - 2.2, 1.4, 0.24, ry, W2);
      g.box(mx, 1.44, mz, w / 2 - 2.0, 0.08, 0.32, ry, C('#6f6a5f'));
      const [px, pz] = L2W(x, z, ry, s2 * 1.15, wallZ);
      cb.get(px, pz, 'plain').box(px, 0.95, pz, 0.44, 1.9, 0.44, ry, GRIME);
      const [sx, sz] = L2W(x, z, ry, s2 * (w / 2 - 0.12), wallZ - yard / 2);
      cb.get(sx, sz, 'plain').box(sx, 0.7, sz, 0.24, 1.4, yard, ry, W2);
    }
    // the black water tank on its stand, ribbed like a real one, and its pipe down the wall
    const [tx, tz] = L2W(wx, wz, ry, w * 0.18, -dd * 0.12);
    const tank = new THREE.CylinderGeometry(0.75, 0.82, 1.5, 14);
    const tg = cb.get(tx, tz, 'plain');
    tg.box(tx, H + 0.22, tz, 1.9, 0.3, 1.9, ry, C('#7b7a74'));
    tg.addGeometry(tank, new THREE.Matrix4().makeTranslation(tx, H + 1.15, tz), C('#14151a'));
    tg.addGeometry(new THREE.CylinderGeometry(0.28, 0.32, 0.16, 12), new THREE.Matrix4().makeTranslation(tx, H + 1.98, tz), C('#1c1d22'));
    for (const y of [0.75, 1.15, 1.55]) tg.addGeometry(new THREE.TorusGeometry(0.8, 0.03, 4, 18).rotateX(Math.PI / 2), new THREE.Matrix4().makeTranslation(tx, H + y, tz), C('#1a1b20'));
    const [px, pz] = L2W(wx, wz, ry, w / 2 - 0.5, front + 0.1);
    cb.get(px, pz, 'plain').box(px, H / 2 + 0.3, pz, 0.1, H, 0.1, ry, C('#a7a59d'));
    // the meter box and its conduit
    const [mx, mz] = L2W(wx, wz, ry, -w / 2 + 0.9, front + 0.09);
    cb.get(mx, mz, 'plain').box(mx, 1.7, mz, 0.5, 0.7, 0.14, ry, C('#5b6066'));
    cb.get(mx, mz, 'plain').box(mx, 3.1, mz, 0.05, 2.1, 0.05, ry, C('#20222a'));
  }

  /** Glass office tower (Cyber City). incomingSide: +1 if local +x faces oncoming traffic, -1 for -x. */
  function glassTower(x, z, ry, w, d, h, incomingSide, withSign = true) {
    const tint = pick(GLASS_TINTS);
    const podH = range(6, 9);
    const variant = rnd();
    const off = [Math.floor(rnd() * 8), Math.floor(rnd() * 8)];
    const tile = FACADE_TILE.glass;
    // podium (full footprint, darker)
    const pod = pick(PODIUM);
    cb.get(x, z, 'plain').box(x, podH / 2, z, w, podH, d, ry, pod, { faces: '+x-x+z-z+y' });
    // street-level brand sign on the podium, readable from the road
    const brand = withSign ? nextBrand() : null;
    if (brand) {
      const item = atlas.get(brand);
      const sw = Math.min(w * 0.75, 17);
      const sh = sw / item.aspect;
      // dark fascia band so the lit letters pop against the podium
      const [fx0, fz0] = L2W(x, z, ry, 0, d / 2 + 0.12);
      cb.get(fx0, fz0, 'plain').box(fx0, podH - 0.2 - sh / 2, fz0, sw + 1.2, sh + 0.9, 0.24, ry, C('#1c1a2a'));
      const [bx, bz] = L2W(x, z, ry, 0, d / 2);
      brandSign(brand, bx, podH - 0.2, bz, ry, sw, 0.3);
    }
    // entrance canopy + lit lobby strip
    const [cx, cz] = L2W(x, z, ry, 0, d / 2 + 1.2);
    cb.get(cx, cz, 'plain').box(cx, podH * 0.55, cz, w * 0.5, 0.35, 2.4, ry, C('#e8e2da'));
    // it juts out over the footpath at tree-canopy height: keep trees out of it
    world.clear.markRect(cx, cz, w * 0.5 + 0.6, 3, ry, podH * 0.55 - 0.3, podH * 0.55 + 0.3);
    const [lx, lz] = L2W(x, z, ry, 0, d / 2 + 0.05);
    cb.get(lx, lz, 'emissive').box(lx, podH * 0.28, lz, w * 0.6, podH * 0.3, 0.1, ry, C('#ffd9a0').multiplyScalar(0.75));
    const tw = w - 2;
    const td = d - 2;
    // brand signs go on the part of the tower that reaches the top, below
    // the roof line all the way across (never floating above a low corner)
    const signs = { hw: tw / 2, hd: td / 2, roofL: h, roofR: h };
    if (variant < 0.18) {
      // DLF-Gateway-like slanted crown (a glazed slope)
      const slant = range(8, 16);
      const flip = rnd() < 0.5 ? -1 : 1;
      const hL = flip > 0 ? h - slant : h;
      const hR = flip > 0 ? h : h - slant;
      cb.get(x, z, 'glass').slantBox(x, podH, z, tw, td, hL - podH, hR - podH, ry, tint, tile, off, tint.clone().lerp(C('#ffffff'), 0.2));
      towerFrame(x, z, ry, tw, td, podH, Math.min(hL, hR) - 0.5, C('#b6bcc4'));
      signs.roofL = hL;
      signs.roofR = hR;
    } else if (variant < 0.32) {
      // stepped tower
      const h1 = podH + (h - podH) * 0.6;
      cb.get(x, z, 'glass').box(x, (podH + h1) / 2, z, tw, h1 - podH, td, ry, tint, { faces: '+x-x+z-z', tile, uvOff: off });
      cb.get(x, z, 'glass').box(x, (h1 + h) / 2, z, tw * 0.7, h - h1, td * 0.75, ry, tint, { faces: '+x-x+z-z', tile, uvOff: off });
      towerFrame(x, z, ry, tw, td, podH, h1 - 0.3, C('#aeb5bd'));
      towerFrame(x, z, ry, tw * 0.7, td * 0.75, h1 + 0.5, h - 0.3, C('#aeb5bd'));
      cb.get(x, z, 'plain').box(x, h1 + 0.2, z, tw, 0.4, td, ry, C('#dfe6ee'), { faces: '+y+x-x+z-z' });
      cb.get(x, z, 'plain').box(x, h + 0.3, z, tw * 0.7, 0.6, td * 0.75, ry, C('#dfe6ee'), { faces: '+y+x-x+z-z' });
      signs.hw = tw * 0.35;
      signs.hd = td * 0.375;
    } else if (variant < 0.42 && Math.min(w, d) > 22) {
      // cylindrical tower (DLF Infinity style) on the podium
      const r = Math.min(tw, td) / 2;
      const geo = new THREE.CylinderGeometry(r, r, h - podH, 28, 1, true);
      const m = new THREE.Matrix4().makeTranslation(x, (h + podH) / 2, z);
      const circ = 2 * Math.PI * r;
      cb.get(x, z, 'glass').addGeometry(geo, m, tint, [circ / tile[0], (h - podH) / tile[1]], [off[0], podH / tile[1]]);
      const capGeo = new THREE.CylinderGeometry(r * 1.02, r * 1.02, 1.2, 28);
      cb.get(x, z, 'plain').addGeometry(capGeo, new THREE.Matrix4().makeTranslation(x, h + 0.6, z), C('#e8eef4'));
      cb.get(x, z, 'emissive').addGeometry(new THREE.CylinderGeometry(r * 1.03, r * 1.03, 0.35, 28, 1, true), new THREE.Matrix4().makeTranslation(x, h - 0.4, z), pick(LED));
      if (brand) {
        // sign on the side facing oncoming racers
        const face = ry + (incomingSide > 0 ? Math.PI / 2 : -Math.PI / 2);
        brandSign(brand, x, h - 2, z, face, r * 1.5, r * 1.03 + 0.15, true);
      }
      return;
    } else {
      cb.get(x, z, 'glass').box(x, (podH + h) / 2, z, tw, h - podH, td, ry, tint, { faces: '+x-x+z-z', tile, uvOff: off });
      cb.get(x, z, 'plain').box(x, h + 0.4, z, tw + 0.4, 0.8, td + 0.4, ry, C('#dfe6ee'), { faces: '+y+x-x+z-z' });
      towerFrame(x, z, ry, tw, td, podH, h - 0.2, pick([C('#b6bcc4'), C('#8d8478'), C('#c9cdd2'), C('#6e727a')]));
      // LED crown band
      if (rnd() < 0.6) cb.get(x, z, 'emissive').box(x, h - 0.6, z, tw + 0.1, 0.3, td + 0.1, ry, pick(LED), { faces: '+x-x+z-z' });
      // rooftop plant room
      cb.get(x, z, 'plain').box(x, h + 2.2, z, tw * 0.4, 3, td * 0.4, ry, C('#c9ccd4'));
      // vertical fins on the front
      if (rnd() < 0.5) {
        for (const fx of [-tw / 2 + 1, tw / 2 - 1]) {
          const [fx2, fz2] = L2W(x, z, ry, fx, td / 2 + 0.3);
          cb.get(fx2, fz2, 'plain').box(fx2, (podH + h) / 2, fz2, 0.6, h - podH, 0.6, ry, C('#eef2f6'));
        }
      }
    }
    if (brand) {
      const { hw, hd, roofL, roofR } = signs;
      const roofAt = (lx) => roofL + ((roofR - roofL) * (lx + hw)) / (2 * hw);
      const side = incomingSide > 0 ? hw : -hw;
      const [sx, sz] = L2W(x, z, ry, side, 0);
      const face = ry + (incomingSide > 0 ? Math.PI / 2 : -Math.PI / 2);
      brandSign(brand, sx, roofAt(side) - 2.5, sz, face, hd * 1.8, 0.35);
      // same brand on the crown, facing the road: centred toward the high
      // side of a slanted roof, and narrowed until it clears the podium
      const aspect = atlas.get(brand).aspect;
      const cx0 = roofR > roofL ? hw * 0.35 : roofR < roofL ? -hw * 0.35 : 0;
      let fw = Math.min(hw * 1.7, 2 * (hw - Math.abs(cx0)) * 0.95, 30);
      const topAt = (w) => Math.min(roofAt(cx0 - w / 2), roofAt(cx0 + w / 2)) - 2.5;
      while (fw > 6 && topAt(fw) - fw / aspect < podH + 1) fw *= 0.85;
      if (topAt(fw) - fw / aspect >= podH + 1) {
        const [fx, fz] = L2W(x, z, ry, cx0, hd);
        brandSign(brand, fx, topAt(fw), fz, ry, fw, 0.35);
      }
    }
  }

  function residentialTower(x, z, ry, w, d, h) {
    if (closeUp) noteBoxFront(world, x, z, ry, w, d, 0, Math.round(h / 3.2), 'tower');
    const tint = pick(CONCRETE_TINTS);
    const off = [Math.floor(rnd() * 4), Math.floor(rnd() * 4)];
    const tile = FACADE_TILE.concrete;
    cb.get(x, z, 'concrete').box(x, h / 2, z, w, h, d, ry, tint, { faces: '+x-x+z-z', tile, uvOff: off });
    cb.get(x, z, 'plain').box(x, h + 0.5, z, w + 0.3, 1.0, d + 0.3, ry, tint.clone().multiplyScalar(0.85), { faces: '+y+x-x+z-z' });
    // mumty + lift room + water tanks (very Gurgaon)
    cb.get(x, z, 'plain').box(x, h + 2.5, z, w * 0.3, 3, d * 0.35, ry, tint.clone().multiplyScalar(0.9));
    for (let i = 0; i < 3; i++) {
      const [tx, tz] = L2W(x, z, ry, range(-w * 0.35, w * 0.35), range(-d * 0.35, d * 0.35));
      cb.get(tx, tz, 'plain').addGeometry(new THREE.CylinderGeometry(0.8, 0.8, 1.5, 10), new THREE.Matrix4().makeTranslation(tx, h + 1.75, tz), TANK);
    }
    dress(x, z, ry, w, d, 0, h, { color: tint, floor: tile[1] / 4 });
    if (closeUp) balconies(x, z, ry, w, d, h, tile[1] / 4, tint.clone().lerp(WHITE_TINT, 0.35), Math.max(2, Math.round(w / 9)));
    else if (rnd() < 0.6) {
      // accent stripe of balconies on the front
      const [bx, bz] = L2W(x, z, ry, w * 0.25, d / 2 + 0.6);
      for (let fy = 3.2; fy < h - 2; fy += 3.2) cb.get(bx, bz, 'plain').box(bx, fy, bz, w * 0.4, 0.25, 1.2, ry, C('#f4efe8'));
    }
  }

  function mall(x, z, ry, w, d, h) {
    const band = pick(['#d6307a', '#1f8a8c', '#ff8a3d', '#6b2bff', '#2a62d8']);
    const tile = FACADE_TILE.glass;
    cb.get(x, z, 'glass').box(x, (h - 6) / 2, z, w, h - 6, d, ry, C('#ffd9b0'), { faces: '+x-x+z-z', tile, uvOff: [0, 2] });
    cb.get(x, z, 'plain').box(x, h - 3, z, w + 1, 6, d + 1, ry, C(band), { faces: '+x-x+z-z+y' });
    dress(x, z, ry, w, d, 0, h - 6, { color: C('#c8c0b6'), floor: tile[1] / 4, slabAt: 0.3, bandH: 0.36, bandOut: 0.2, cornice: 0, plinth: 0.7 });
    const [cx, cz] = L2W(x, z, ry, 0, d / 2 + 3);
    cb.get(cx, cz, 'plain').box(cx, 5.5, cz, w * 0.6, 0.5, 6, ry, C('#eeeeee'));
    // the drop-off canopy reaches 6 m over the footpath: no tree or lamp may
    // grow up through it or its posts
    world.clear.markRect(cx, cz, w * 0.6 + 0.8, 6.6, ry, 5.0, 6.0);
    for (const px of [-w * 0.28, w * 0.28]) {
      const [qx, qz] = L2W(x, z, ry, px, d / 2 + 5.5);
      cb.get(qx, qz, 'plain').box(qx, 2.75, qz, 0.5, 5.5, 0.5, ry, C('#dddddd'));
      world.clear.markRect(qx, qz, 1, 1, ry, -1, 5.5);
    }
    const m = MALLS[mallIdx % MALLS.length];
    mallIdx++;
    const [sx, sz] = L2W(x, z, ry, 0, d / 2 + 0.5);
    brandSign(m.key, sx, h - 1, sz, ry, w * 0.8, 0.1);
  }

  /** Hotel: a glass tower with HOTEL lit along its crown (a real one the map has: its own look, HOTEL_LOOKS). */
  function hotel(x, z, ry, w, d, h, look = null) {
    if (look === 'meridien') return leMeridien(x, z, ry, w, d);
    if (look === 'eros') return erosHotel(x, z, ry, w, d);
    glassTower(x, z, ry, w, d, h, 1, false);
    const [fx, fz] = L2W(x, z, ry, 0, (d - 2) / 2);
    brandSign('place_hotel', fx, h - 1.2, fz, ry, (w - 2) * 0.8, 0.35);
  }

  /**
   * Le Méridien, Windsor Place (photos; the 2026 drive, seen up Janpath over
   * the trees): about 70 m of silver-blue reflective glass, maroon piers up
   * its corners and a maroon band round its crown, on a cream podium. No
   * name up top (it is on the podium).
   */
  function leMeridien(x, z, ry, w, d) {
    const h = 70;
    const POD = 9;
    const MAROON = C('#7a3e44');
    cb.get(x, z, 'plain').box(x, POD / 2, z, w + 10, POD, d + 10, ry, C('#fad9c5'), { faces: '+x-x+z-z+y' });
    cb.get(x, z, 'heroGlass').box(x, POD + (h - POD) / 2, z, w - 2, h - POD, d - 2, ry, C('#bcc9d9'), { faces: '+x-x+z-z' });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const [cx, cz] = L2W(x, z, ry, sx * (w / 2 - 1), sz * (d / 2 - 1));
      cb.get(cx, cz, 'plain').box(cx, POD + (h - POD) / 2, cz, 2.6, h - POD, 2.6, ry, MAROON);
    }
    cb.get(x, z, 'plain').box(x, h - 2.2, z, w + 0.4, 4.4, d + 0.4, ry, MAROON, { faces: '+x-x+z-z+y' });
    roofStuff(x, z, ry, w - 4, d - 4, h, C('#cfc9c2'));
  }

  /** Shangri-La's Eros: a white concrete tower of about 19 floors, its windows in long strips, a stepped top. */
  function erosHotel(x, z, ry, w, d) {
    const h = 64;
    cb.get(x, z, 'plain').box(x, h / 2, z, w, h, d, ry, C('#eeece6'), { faces: '+x-x+z-z+y' });
    for (let y = 5; y < h - 3; y += 3.3) cb.get(x, z, 'plain').box(x, y, z, w + 0.1, 1.5, d + 0.1, ry, C('#4a5560'), { faces: '+x-x+z-z' });
    for (const k of [0, 1, 2]) cb.get(x, z, 'plain').box(x, h + 1.2 + k * 2.4, z, w - 6 - k * 5, 2.4, d - 6 - k * 4, ry, C('#e4e1da'), { faces: '+x-x+z-z+y' });
  }

  /** Hospital: a white block with a red-cross board over the entrance. */
  function hospital(x, z, ry, w, d, h) {
    const tile = FACADE_TILE.concrete;
    cb.get(x, z, 'concrete').box(x, h / 2, z, w, h, d, ry, C('#f4f4f2'), { faces: '+x-x+z-z', tile });
    cb.get(x, z, 'plain').box(x, h + 0.5, z, w + 0.4, 1, d + 0.4, ry, C('#d9dde2'), { faces: '+y+x-x+z-z' });
    dress(x, z, ry, w, d, 0, h, { color: C('#e6e8ea'), floor: tile[1] / 4 });
    roofStuff(x, z, ry, w, d, h + 1, C('#dfe2e6'));
    const item = atlas.get('place_hospital');
    const bw = Math.min(w * 0.6, 16);
    const [bx, bz] = L2W(x, z, ry, 0, d / 2 + 0.25);
    addSignQuad(cb.get(bx, bz, 'signBoard'), item, bx, h - 2.2, bz, bw, bw / item.aspect, ry);
    // red cross on the roof edge, lit
    const [rx, rz] = L2W(x, z, ry, w / 2 - 4, d / 2 - 1);
    cb.get(rx, rz, 'emissive').box(rx, h + 3, rz, 3.6, 1.1, 0.4, ry, C('#ff2a2a').multiplyScalar(1.8));
    cb.get(rx, rz, 'emissive').box(rx, h + 3, rz, 1.1, 3.6, 0.4, ry, C('#ff2a2a').multiplyScalar(1.8));
    // canopy over the drop-off
    const [cx, cz] = L2W(x, z, ry, 0, d / 2 + 2.5);
    cb.get(cx, cz, 'plain').box(cx, 4.2, cz, w * 0.4, 0.4, 5, ry, C('#e8eef4'));
    world.clear.markRect(cx, cz, w * 0.4 + 0.8, 5.6, ry, 3.8, 4.6);
  }

  /** Old Gurgaon shop-house: shop at street level, 1-3 floors above. */
  function shopHouse(x, z, ry, w, d, floors) {
    const tint = pick(BAZAAR_TINTS);
    const h = floors * 3.2;
    // (the high-quality build's AC units and shutters on its front: world/hqDressing.js)
    if (closeUp) noteBoxFront(world, x, z, ry, w, d, 0, floors, 'shop');
    const tile = FACADE_TILE.shop;
    const off = [Math.floor(rnd() * 2) * 0.5, 0];
    cb.get(x, z, 'shop').box(x, h / 2, z, w, h, d, ry, tint, { faces: '+z', tile, uvOff: off });
    cb.get(x, z, SIDES).box(x, h / 2, z, w, h, d, ry, SIDES === 'concrete' ? tint : tint.clone().lerp(WHITE_TINT, 0.6), { faces: '+x-x-z', tile: FACADE_TILE[SIDES] });
    // parapet + roof
    cb.get(x, z, 'plain').box(x, h + 0.45, z, w, 0.9, d, ry, tint.clone().multiplyScalar(0.8), { faces: '+y+x-x+z-z' });
    dress(x, z, ry, w, d, 3.2, h, { color: tint, floor: tile[1] / 3, plinth: 0, piers: 0, cornice: 0.28, slabAt: 0.1 });
    // a tin awning sloping out over the shutter, on two brackets
    if (closeUp) {
      const [ax, az] = L2W(x, z, ry, 0, d / 2 + 0.8);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.26, ry, 0, 'YXZ'));
      const m = new THREE.Matrix4().compose(new THREE.Vector3(ax, 3.02, az), q, new THREE.Vector3(1, 1, 1));
      cb.get(ax, az, 'plain').addGeometry(new THREE.BoxGeometry(w * 0.96, 0.05, 1.7), m, pick([C('#b9c0c4'), C('#a24d38'), C('#3f6e8c'), C('#c79a3e')]));
      world.clear.markRect(ax, az, w, 2.2, ry, 2.6, 3.4);
    }
    // shop board over the shutter
    const shop = 'shop_' + (shopIdx++ % SHOPS.length);
    const item = atlas.get(shop);
    const bw = Math.min(w * 0.92, 7.5);
    const [bx, bz] = L2W(x, z, ry, 0, d / 2 + 0.25);
    addSignQuad(cb.get(bx, bz, 'signBoard'), item, bx, 2.75, bz, bw, bw / item.aspect, ry);
    // water tank + stair room on the roof
    if (rnd() < 0.8) {
      const [tx, tz] = L2W(x, z, ry, range(-w * 0.25, w * 0.25), -d * 0.2);
      cb.get(tx, tz, 'plain').addGeometry(new THREE.CylinderGeometry(0.65, 0.65, 1.3, 10), new THREE.Matrix4().makeTranslation(tx, h + 1.55, tz), TANK);
      cb.get(tx, tz, 'plain').box(tx, h + 0.8, tz, 1.6, 0.3, 1.6, ry, C('#777777'));
    }
    if (rnd() < 0.4) {
      const [ax, az] = L2W(x, z, ry, 0, -d * 0.25);
      cb.get(ax, az, 'plain').box(ax, h + 1.4, az, w * 0.45, 2.8, d * 0.3, ry, tint.clone().multiplyScalar(0.92));
    }
    // small balcony slab
    if (floors > 1 && rnd() < 0.6) {
      const [px, pz] = L2W(x, z, ry, 0, d / 2 + 0.6);
      cb.get(px, pz, 'plain').box(px, 3.3, pz, w * 0.9, 0.2, 1.2, ry, C('#d8d0c4'));
    }
  }

  function lowrise(x, z, ry, w, d, h) {
    const tint = pick(CONCRETE_TINTS);
    if (closeUp) noteBoxFront(world, x, z, ry, w, d, 0, Math.round(h / 3.2), 'flat');
    // (plaster and brick carry their own colour: just a hint of the tint)
    cb.get(x, z, LOW).box(x, h / 2, z, w, h, d, ry, LOW === 'concrete' ? tint : tint.clone().lerp(WHITE_TINT, 0.65), { faces: '+x-x+z-z', tile: lowTile, uvOff: [Math.floor(rnd() * 4), 0] });
    cb.get(x, z, 'plain').box(x, h + 0.4, z, w + 0.2, 0.8, d + 0.2, ry, tint.clone().multiplyScalar(0.8), { faces: '+y+x-x+z-z' });
    dress(x, z, ry, w, d, 0, h, { color: tint, floor: lowTile[1] / (LOW === 'colonial' || LOW === 'brick' ? 3 : 4) });
    roofStuff(x, z, ry, w, d, h + 0.8, tint);
    if (rnd() < 0.7) {
      const [tx, tz] = L2W(x, z, ry, range(-w * 0.3, w * 0.3), range(-d * 0.3, d * 0.3));
      cb.get(tx, tz, 'plain').addGeometry(new THREE.CylinderGeometry(0.7, 0.7, 1.4, 10), new THREE.Matrix4().makeTranslation(tx, h + 1.5, tz), TANK);
    }
  }

  // ----------------------------------------------------------------- Delhi
  /**
   * Lutyens' bungalow at the back of a walled compound: a whitewashed
   * house with a colonnaded verandah, a lawn in front and a low compound
   * wall with gate piers on the road. The plot is d deep; the house fills
   * the back houseD of it.
   */
  function bungalow(x, z, ry, w, d, houseD, floors) {
    const tint = pick(BUNGALOW_TINTS);
    const h = floors * 3.8;
    const lz = -d / 2 + houseD / 2; // house centre, local z
    const [hx, hz] = L2W(x, z, ry, 0, lz);
    cb.get(hx, hz, 'colonial').box(hx, h / 2, hz, w * 0.8, h, houseD, ry, tint, { faces: '+x-x+z-z', tile: [FACADE_TILE.colonial[0], h], uvOff: [Math.floor(rnd() * 4) * 0.25, 0] });
    cb.get(hx, hz, 'plain').box(hx, h + 0.35, hz, w * 0.8 + 0.6, 0.7, houseD + 0.6, ry, tint.clone().multiplyScalar(0.86), { faces: '+y+x-x+z-z' });
    // verandah: a slab on white columns across the front
    const vw = w * 0.6;
    const [vx, vz] = L2W(x, z, ry, 0, lz + houseD / 2 + 1.6);
    cb.get(vx, vz, 'plain').box(vx, 3.6, vz, vw, 0.4, 3.4, ry, C('#fbf8f1'));
    const cols = Math.max(3, Math.round(vw / 3));
    for (let k = 0; k <= cols; k++) {
      const [cx, cz] = L2W(x, z, ry, -vw / 2 + 0.3 + ((vw - 0.6) * k) / cols, lz + houseD / 2 + 3);
      cb.get(cx, cz, 'plain').box(cx, 1.8, cz, 0.42, 3.4, 0.42, ry, C('#fbf8f1'));
    }
    // ochre string course
    const [bx, bz] = L2W(x, z, ry, 0, lz);
    cb.get(bx, bz, 'plain').box(bx, 3.9, bz, w * 0.8 + 0.2, 0.3, houseD + 0.2, ry, C('#c98d4e'), { faces: '+x-x+z-z' });
    // compound wall with a gate on the road side
    const wallZ = d / 2 - 0.3;
    for (const sx of [-1, 1]) {
      const [wx, wz] = L2W(x, z, ry, sx * (w / 4 + 1.5), wallZ);
      cb.get(wx, wz, 'plain').box(wx, 0.8, wz, w / 2 - 3, 1.6, 0.4, ry, C('#efe8da'));
      const [px, pz] = L2W(x, z, ry, sx * 2.6, wallZ);
      cb.get(px, pz, 'plain').box(px, 1.1, pz, 0.9, 2.2, 0.9, ry, C('#d8cbb4'));
    }
    for (const sx of [-1, 1]) {
      const [wx, wz] = L2W(x, z, ry, (sx * w) / 2 - sx * 0.2, 0);
      cb.get(wx, wz, 'plain').box(wx, 0.8, wz, 0.4, 1.6, d, ry, C('#efe8da'));
    }
    // a tree or two on the lawn
    for (let k = 0; k < 2; k++) {
      const [tx, tz] = L2W(x, z, ry, range(-w * 0.35, w * 0.35), range(lz + houseD / 2 + 5, d / 2 - 3));
      world.treeRequests.push({ x: tx, z: tz, type: rnd() < 0.3 ? 'peepal' : 'round', lawn: true });
    }
  }

  /**
   * Government block in Dholpur sandstone: red plinth, cream above, a flat
   * roof behind its cornice. (No chhatris: in New Delhi only North and South
   * Block, Rashtrapati Bhavan, India Gate's canopy and Parliament's gates
   * have them; the ministries along the avenues have none.)
   */
  function govtBlock(x, z, ry, w, d, h) {
    const plinth = 4.2;
    cb.get(x, z, 'plain').box(x, plinth / 2, z, w, plinth, d, ry, RED_SANDSTONE, { faces: '+x-x+z-z' });
    cb.get(x, z, 'sandstone').box(x, plinth + (h - plinth) / 2, z, w - 0.4, h - plinth, d - 0.4, ry, C('#fff6ea'), { faces: '+x-x+z-z', tile: FACADE_TILE.sandstone, uvOff: [Math.floor(rnd() * 4) * 0.25, 0] });
    cb.get(x, z, 'plain').box(x, h + 0.5, z, w + 0.8, 1.0, d + 0.8, ry, C('#c9a878'), { faces: '+y+x-x+z-z' });
    cb.get(x, z, 'plain').box(x, h - 2.2, z, w + 0.2, 0.5, d + 0.2, ry, RED_SANDSTONE, { faces: '+x-x+z-z' });
    dress(x, z, ry, w - 0.4, d - 0.4, plinth, h, { color: C('#e6cfa8'), floor: FACADE_TILE.sandstone[1] / 4, slabAt: 0.1, plinth: 0, piers: 1, every: 2, bandH: 0.3 });
    if (closeUp) {
      // the red plinth's coursing: a band at its foot and a chamfered top
      const pb = cb.get(x, z, 'plain');
      pb.box(x, 0.5, z, w + 0.34, 1.0, d + 0.34, ry, RED_SANDSTONE.clone().multiplyScalar(0.84), RING);
      pb.box(x, plinth, z, w + 0.26, 0.3, d + 0.26, ry, SANDSTONE, RING);
    }
    // portico on the road side
    const [px, pz] = L2W(x, z, ry, 0, d / 2 + 2.5);
    cb.get(px, pz, 'plain').box(px, 6.2, pz, w * 0.3, 0.8, 5, ry, SANDSTONE);
    for (let k = 0; k < 4; k++) {
      const [qx, qz] = L2W(x, z, ry, -w * 0.13 + (w * 0.26 * k) / 3, d / 2 + 4.52);
      cb.get(qx, qz, 'plain').box(qx, 2.92, qz, 0.8, 5.84, 0.8, ry, C('#f0e2c8')); // (up into the slab, not flush with its edge)
    }
    world.clear.markRect(px, pz, w * 0.3 + 0.6, 5.6, ry, 5.6, 6.8);
  }

  /**
   * Connaught Place block: two whitewashed storeys over a colonnade of
   * Tuscan columns, shop fascias in the arcade, a balustraded parapet.
   */
  function cpBlock(x, z, ry, w, d) {
    const H1 = 5.2; // arcade
    const H = 11.5;
    const AR = 3.2; // arcade depth (the colonnade walk)
    cb.get(x, z, 'colonial').box(x, (H1 + H) / 2, z, w, H - H1, d, ry, CP_WHITE, { faces: '+x-x+z-z', tile: [FACADE_TILE.colonial[0], (H - H1) * 1.5], uvOff: [0.5, 0] });
    // shopfronts behind the colonnade, lit
    const [sx, sz] = L2W(x, z, ry, 0, -AR / 2);
    cb.get(sx, sz, 'shop').box(sx, H1 / 2, sz, w, H1, d - AR, ry, C('#efe9dd'), { faces: '+z+x-x', tile: FACADE_TILE.shop, uvOff: [0, 0] });
    // the colonnade: columns along the front, a cornice over them
    const n = Math.max(3, Math.round(w / 3.4));
    for (let k = 0; k <= n; k++) {
      const [cx, cz] = L2W(x, z, ry, -w / 2 + 0.4 + ((w - 0.8) * k) / n, d / 2 - 0.4);
      cb.get(cx, cz, 'plain').addGeometry(new THREE.CylinderGeometry(0.32, 0.38, H1, 8), new THREE.Matrix4().makeTranslation(cx, H1 / 2, cz), CP_WHITE);
      cb.get(cx, cz, 'plain').box(cx, 0.2, cz, 0.95, 0.4, 0.95, ry, C('#e2ded4'));
    }
    const [fx, fz] = L2W(x, z, ry, 0, d / 2 - AR / 2);
    cb.get(fx, fz, 'plain').box(fx, H1 + 0.35, fz, w + 0.2, 0.7, AR + 0.4, ry, C('#ecebe5'));
    // parapet with a balustrade band, and a pediment on some
    cb.get(x, z, 'plain').box(x, H + 0.6, z, w + 0.3, 1.2, d + 0.3, ry, CP_WHITE, { faces: '+y+x-x+z-z' });
    const [bx, bz] = L2W(x, z, ry, 0, d / 2 + 0.16);
    cb.get(bx, bz, 'plain').box(bx, H + 0.5, bz, w, 0.5, 0.1, ry, C('#c9c5bb'));
    if (rnd() < 0.45) {
      const [qx, qz] = L2W(x, z, ry, 0, d / 2 - 1);
      cb.get(qx, qz, 'plain').box(qx, H + 2.2, qz, Math.min(9, w * 0.4), 2.2, 2, ry, CP_WHITE);
      cb.get(qx, qz, 'plain').box(qx, H + 3.5, qz, Math.min(9, w * 0.4) - 1.5, 0.6, 2.1, ry, C('#e8e4da'));
    }
    // shop board under the cornice, on the colonnade's inner wall
    const shop = 'cpshop_' + (shopIdx++ % CP_SHOPS.length);
    const item = atlas.get(shop);
    const bw = Math.min(w * 0.7, 9);
    const [kx, kz] = L2W(x, z, ry, 0, d / 2 - AR + 0.12);
    addSignQuad(cb.get(kx, kz, 'signBoard'), item, kx, H1 - 0.75, kz, bw, bw / item.aspect, ry);
    // the arcade overhangs the footpath edge: no trees through it
    world.clear.markRect(fx, fz, w + 0.4, AR + 0.6, ry, -1, H + 1);
  }

  /** Old Delhi house: narrow, three or four storeys, jharokha balcony, a shop below. */
  function oldDelhiHouse(x, z, ry, w, d, floors) {
    const tint = pick(OLD_DELHI_TINTS);
    const h = floors * 3.3;
    if (closeUp) noteBoxFront(world, x, z, ry, w, d, 0, floors, 'shop');
    cb.get(x, z, 'shop').box(x, h / 2, z, w, h, d, ry, tint, { faces: '+z', tile: FACADE_TILE.shop, uvOff: [Math.floor(rnd() * 2) * 0.5, 0] });
    cb.get(x, z, 'brick').box(x, h / 2, z, w, h, d, ry, tint.clone().lerp(WHITE_TINT, 0.6), { faces: '+x-x-z', tile: FACADE_TILE.brick });
    cb.get(x, z, 'plain').box(x, h + 0.5, z, w, 1.0, d, ry, tint.clone().multiplyScalar(0.78), { faces: '+y+x-x+z-z' });
    // jharokha: a little covered balcony on brackets
    if (rnd() < 0.55) {
      const [jx, jz] = L2W(x, z, ry, 0, d / 2 + 0.7);
      cb.get(jx, jz, 'plain').box(jx, 5.1, jz, w * 0.5, 1.4, 1.2, ry, tint.clone().multiplyScalar(0.9));
      cb.get(jx, jz, 'plain').box(jx, 6.2, jz, w * 0.56, 0.25, 1.5, ry, C('#7a4a2a'));
    }
    const shop = 'shop_' + (shopIdx++ % SHOPS.length);
    const item = atlas.get(shop);
    const bw = Math.min(w * 0.92, 7.5);
    const [bx, bz] = L2W(x, z, ry, 0, d / 2 + 0.25);
    addSignQuad(cb.get(bx, bz, 'signBoard'), item, bx, 2.75, bz, bw, bw / item.aspect, ry);
    if (rnd() < 0.7) {
      const [tx, tz] = L2W(x, z, ry, range(-w * 0.25, w * 0.25), -d * 0.2);
      cb.get(tx, tz, 'plain').addGeometry(new THREE.CylinderGeometry(0.65, 0.65, 1.3, 10), new THREE.Matrix4().makeTranslation(tx, h + 1.65, tz), TANK);
    }
  }

  // ------------------------------------------------------- roadside rows
  const fr = {};
  function roadsideRow(zone, side, opts) {
    let len = zone.s1 - zone.s0;
    if (len < 0) len += track.length;
    let s = opts.startPad || 0;
    while (s < len - (opts.endPad || 0)) {
      const sAbs = zone.s0 + s;
      track.frameAt(sAbs, fr);
      const i = track.indexAt(sAbs);
      const divided = track.divided[i];
      const elevated = track.elevated[i];
      const spec = opts.spec(rnd, { divided, elevated, s: sAbs, side });
      if (!spec) {
        s += 6;
        continue;
      }
      let dFront;
      if (side > 0) dFront = (divided ? CROSS.farWalkEnd : CROSS.walkEnd) + (opts.setback ?? 3);
      else dFront = CROSS.walkEnd + (opts.setback ?? 3);
      if (elevated) dFront = Math.max(dFront, 16);
      const dc = side * (dFront + spec.d / 2);
      const x = fr.x + fr.rx * dc;
      const z = fr.z + fr.rz * dc;
      // front faces the road
      const fx = -side * fr.rx;
      const fz = -side * fr.rz;
      const ry = Math.atan2(fx, fz);
      // which local side faces oncoming traffic (-tangent)?
      const lxw = Math.cos(ry) * -fr.tx + -Math.sin(ry) * -fr.tz; // local +x . (-T)
      const incoming = lxw > 0 ? 1 : -1;
      if (occ.rectFree(x, z, spec.w, spec.d, ry, 0.5)) {
        closeUp = true;
        spec.build(x, z, ry, incoming);
        closeUp = false;
        occ.markRect(x, z, spec.w + 1, spec.d + 1, ry, 3);
        s += spec.w + (opts.gap ? opts.gap(rnd) : 2);
      } else {
        s += 5;
      }
    }
  }

  // (the big converted office buildings: a few to a track, long side to the road)
  let heroes = 0;
  const heroSpec = (r) => {
    const lib = propModels();
    if (!lib || heroes >= 4 || r() > 0.14) return null;
    const kind = heroes % 2 ? 'office' : 'tower';
    const [sx, , sz] = lib.meta[kind].size;
    const long = kind === 'tower';
    const w = (long ? sz : sx) + 1;
    const d = (long ? sx : sz) + 1;
    const tint = pick([C('#d9d2c4'), C('#b8b2a6'), C('#a9b0b8'), C('#c9b9a0')]);
    // (the tower's long side runs along its z; the office's glass front looks down its -z)
    return {
      w,
      d,
      build(x, z, ry) {
        heroes++;
        heroBuilding(kind, x, z, ry, tint, long ? Math.PI / 2 : Math.PI);
      },
    };
  };
  const cyberSpec = (r) => {
    const hero = heroSpec(r);
    if (hero) return hero;
    const w = 24 + r() * 16;
    const d = 20 + r() * 12;
    const h = 38 + r() * 55;
    return { w, d, build: (x, z, ry, inc) => glassTower(x, z, ry, w, d, h, inc) };
  };
  const golfSpec = (r) => {
    if (r() < 0.5) {
      const w = 18 + r() * 8;
      const d = 16 + r() * 6;
      const h = 45 + r() * 45;
      return { w, d, build: (x, z, ry) => residentialTower(x, z, ry, w, d, h) };
    }
    return cyberSpec(r);
  };
  const mgSpec = (r) => {
    const t = r();
    if (t < 0.3) {
      const w = 46 + r() * 20;
      const d = 34 + r() * 12;
      const h = 18 + r() * 6;
      return { w, d, build: (x, z, ry) => mall(x, z, ry, w, d, h) };
    }
    if (t < 0.6) {
      const w = 20 + r() * 10;
      const d = 16 + r() * 8;
      const h = 12 + r() * 14;
      return { w, d, build: (x, z, ry) => lowrise(x, z, ry, w, d, h) };
    }
    return cyberSpec(r);
  };
  const bazaarSpec = (r) => {
    // (one of the town's civic blocks every so often)
    if (r() < 0.05) {
      const w = 13 + r() * 3;
      const d = 12;
      return { w, d, build: (x, z, ry) => civicBlock(x, z, ry, w, d) };
    }
    const w = 7 + r() * 4;
    const d = 10 + r() * 3;
    const floors = 2 + Math.floor(r() * 3);
    return { w, d, build: (x, z, ry) => shopHouse(x, z, ry, w, d, floors) };
  };
  const flyoverSpec = (r) => {
    if (r() < 0.5) {
      const w = 18 + r() * 12;
      const d = 16 + r() * 8;
      const h = 10 + r() * 20;
      return { w, d, build: (x, z, ry) => lowrise(x, z, ry, w, d, h) };
    }
    return golfSpec(r);
  };

  // NH-48: car showrooms, hotels and warehouses set well back behind trees
  const expresswaySpec = (r) => {
    const t = r();
    if (t < 0.3) {
      const w = 40 + r() * 22;
      const d = 26 + r() * 10;
      const h = 12 + r() * 6;
      return { w, d, build: (x, z, ry) => mall(x, z, ry, w, d, h) };
    }
    if (t < 0.55) {
      const w = 26 + r() * 16;
      const d = 20 + r() * 12;
      const h = 9 + r() * 8;
      return { w, d, build: (x, z, ry) => lowrise(x, z, ry, w, d, h) };
    }
    if (t < 0.85) {
      const w = 24 + r() * 12;
      const d = 20 + r() * 10;
      const h = 30 + r() * 40;
      return { w, d, build: (x, z, ry, inc) => glassTower(x, z, ry, w, d, h, inc) };
    }
    return golfSpec(r);
  };
  // Aerocity: hotel towers along the boulevard
  const aerocitySpec = (r) => {
    if (r() < 0.25) {
      const w = 22 + r() * 10;
      const d = 18 + r() * 8;
      const h = 14 + r() * 10;
      return { w, d, build: (x, z, ry) => lowrise(x, z, ry, w, d, h) };
    }
    const w = 26 + r() * 14;
    const d = 20 + r() * 10;
    const h = 28 + r() * 34;
    return { w, d, build: (x, z, ry, inc) => glassTower(x, z, ry, w, d, h, inc) };
  };
  // beside an elevated highway: mostly trees, some sheds and a hotel or two
  const highwayEdgeSpec = (r) => {
    const t = r();
    if (t < 0.45) return null;
    if (t < 0.85) {
      const w = 26 + r() * 20;
      const d = 18 + r() * 10;
      const h = 7 + r() * 7;
      return { w, d, build: (x, z, ry) => lowrise(x, z, ry, w, d, h) };
    }
    const w = 22 + r() * 8;
    const d = 18 + r() * 8;
    const h = 24 + r() * 20;
    return { w, d, build: (x, z, ry, inc) => glassTower(x, z, ry, w, d, h, inc) };
  };
  // the green belt: the odd farmhouse wall among the trees
  const greenbeltSpec = (r) => {
    if (r() < 0.7) return null;
    const w = 14 + r() * 10;
    const d = 12 + r() * 8;
    const h = 5 + r() * 5;
    return { w, d, build: (x, z, ry) => lowrise(x, z, ry, w, d, h) };
  };

  // Delhi
  const lutyensSpec = (r) => {
    if (r() < 0.15) return null; // a gap: a lane, a park
    const w = 34 + r() * 16;
    const houseD = 14 + r() * 6;
    const d = houseD + 14 + r() * 8;
    const floors = r() < 0.7 ? 1 : 2;
    return { w, d, build: (x, z, ry) => bungalow(x, z, ry, w, d, houseD, floors) };
  };
  const govtSpec = (r) => {
    if (r() < 0.35) return lutyensSpec(r);
    const w = 60 + r() * 40;
    const d = 30 + r() * 14;
    const h = 16 + r() * 10;
    return { w, d, build: (x, z, ry) => govtBlock(x, z, ry, w, d, h) };
  };
  const cpSpec = (r, { side }) => {
    const w = 22 + r() * 14;
    const d = 18 + r() * 6;
    return { w, d, build: (x, z, ry) => cpBlock(x, z, ry, w, d) };
  };
  // the Inner Circle: blocks on the outside, Central Park on the inside (right)
  const cpInnerSpec = (r, ctx) => (ctx.side > 0 ? null : cpSpec(r, ctx));
  const cpEdgeSpec = (r) => {
    const t = r();
    if (t < 0.45) return cpSpec(r, {});
    if (t < 0.7) {
      const w = 22 + r() * 10;
      const d = 18 + r() * 8;
      const h = 30 + r() * 30;
      return { w, d, build: (x, z, ry) => residentialTower(x, z, ry, w, d, h) };
    }
    const w = 24 + r() * 12;
    const d = 18 + r() * 8;
    const h = 12 + r() * 12;
    return { w, d, build: (x, z, ry) => lowrise(x, z, ry, w, d, h) };
  };
  const oldDelhiSpec = (r) => {
    const w = 6 + r() * 4;
    const d = 10 + r() * 3;
    const floors = 3 + Math.floor(r() * 2);
    return { w, d, build: (x, z, ry) => oldDelhiHouse(x, z, ry, w, d, floors) };
  };
  // Paharganj: hotels and guest houses over the shops, a little taller
  const paharganjSpec = (r) => {
    if (r() < 0.25) {
      const w = 14 + r() * 6;
      const d = 14 + r() * 4;
      const h = 14 + r() * 8;
      return { w, d, build: (x, z, ry) => lowrise(x, z, ry, w, d, h) };
    }
    return oldDelhiSpec(r);
  };
  const ajmeriSpec = (r) => {
    if (r() < 0.3) return null;
    const w = 24 + r() * 14;
    const d = 16 + r() * 10;
    const h = 9 + r() * 12;
    return { w, d, build: (x, z, ry) => lowrise(x, z, ry, w, d, h) };
  };

  // reserve landmark spots before the rows so rows flow around them
  if (world.reserved) for (const rsv of world.reserved) occ.markRect(rsv.x, rsv.z, rsv.w, rsv.d, rsv.ry, 3);

  // ------------------------------------------ Connaught Place's two rings
  // White colonnaded blocks in concentric rings round Central Park: the
  // inner ring faces the Inner Circle, the outer ring the Outer Circle
  // (gaps where the radial roads run, which the side streets have marked).
  const rings = track.layout.delhi?.cpRings;
  if (rings) {
    const f = geoFrame(track.layout.geo);
    const [cx, cz] = f.toGame(...rings.centre);
    const k = f.scale;
    const ri = rings.inner * k;
    const ro = rings.outer * k;
    const rm = (ri + ro) / 2 + 6; // the Middle Circle road
    const bands = [
      // [front radius, depth, faces the centre?]
      [ri + CROSS.walkEnd + 3, Math.min(30, rm - 7 - (ri + CROSS.walkEnd + 3)), true],
      [ro - CROSS.walkEnd - 3, Math.min(24, ro - CROSS.walkEnd - 3 - (rm + 7)), false],
    ];
    for (const [front, depth, inward] of bands) {
      if (depth < 12) continue;
      const mid = inward ? front + depth / 2 : front - depth / 2;
      const w = 24;
      const n = Math.floor((Math.PI * 2 * front) / (w + 2));
      for (let j = 0; j < n; j++) {
        const a = (j / n) * Math.PI * 2;
        const x = cx + Math.cos(a) * mid;
        const z = cz + Math.sin(a) * mid;
        const ry = inward ? Math.atan2(cx - x, cz - z) : Math.atan2(x - cx, z - cz);
        // a narrower block where a full one would cross a radial road
        const bw = [w, 15].find((v) => occ.rectFree(x, z, v, depth, ry, 0.5));
        if (!bw) continue;
        cpBlock(x, z, ry, bw, depth);
        occ.markRect(x, z, bw + 1, depth + 1, ry, 3);
      }
    }
  }

  // ------------------------------------------------ real places from the map
  // Malls, hotels and hospitals go up where the real ones stand (with
  // made-up names), facing the race road when it is close. Before the rows,
  // so the rows flow round them.
  // (a city built wholly from the map, Mumbai's, has its own: cityFill.places false)
  if (track.geo && world.trackGrid && track.layout.cityFill?.places !== false) {
    const bbx = track.layout.cityBounds;
    const SIZE = { mall: [64, 46], hotel: [28, 22], hospital: [44, 26] };
    // the real hotels the map has, by where they stand (real metres): their own looks
    const geoF = geoFrame(track.layout.geo);
    const HOTEL_LOOKS = [[14454, -16454, 'meridien'], [14469, -16699, 'eros']].map(([rx, rz, look]) => [...geoF.toGame(rx, rz), look]);
    const lookAt = (x, z) => HOTEL_LOOKS.find(([hx, hz]) => Math.hypot(hx - x, hz - z) < 12)?.[2] ?? null;
    const CAP = { mall: 4, hotel: 8, hospital: 3 };
    const count = {};
    const placed = [];
    const near = {};
    for (const pl of track.geo.places) {
      const size = SIZE[pl.kind];
      if (!size || (count[pl.kind] || 0) >= CAP[pl.kind]) continue;
      if (pl.x < bbx.minX || pl.x > bbx.maxX || pl.z < bbx.minZ || pl.z > bbx.maxZ) continue;
      if (placed.some((p) => Math.hypot(p.x - pl.x, p.z - pl.z) < 70)) continue;
      const [w, d] = size;
      for (const [ox, oz] of [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14], [20, 20], [-20, -20], [20, -20], [-20, 20]]) {
        const x = pl.x + ox;
        const z = pl.z + oz;
        const n = world.trackGrid.nearest(x, z, near);
        const ry = n && n.dist < 160 ? Math.atan2(track.x[n.i] - x, track.z[n.i] - z) : 0;
        if (!occ.rectFree(x, z, w, d, ry, 2)) continue;
        if (pl.kind === 'mall') mall(x, z, ry, w, d, range(18, 24));
        else if (pl.kind === 'hotel') hotel(x, z, ry, w, d, range(34, 56), track.layout.city === 'delhi' ? lookAt(pl.x, pl.z) : null);
        else hospital(x, z, ry, w, d, range(18, 26));
        occ.markRect(x, z, w + 2, d + 2, ry, 3);
        placed.push({ x, z });
        count[pl.kind] = (count[pl.kind] || 0) + 1;
        world.landmarks.push({ name: pl.kind, x, z });
        break;
      }
    }
  }

  // [zone kind, row options] in placement order (the order drives the city's
  // random sequence, so new kinds only ever go after the ones before them)
  const ROWS = [
    ['cyber', { spec: cyberSpec, setback: 4, gap: (r) => 3 + r() * 6 }],
    ['golf', { spec: golfSpec, setback: 4, gap: (r) => 4 + r() * 8 }],
    ['mgroad', { spec: mgSpec, setback: 3, gap: (r) => 2 + r() * 6 }],
    ['flyover', { spec: flyoverSpec, setback: 6, gap: (r) => 4 + r() * 10 }],
    ['bazaar', { spec: bazaarSpec, setback: 0.3, gap: () => 0.2 }],
    ['expressway', { spec: expresswaySpec, setback: 9, gap: (r) => 10 + r() * 22 }],
    ['aerocity', { spec: aerocitySpec, setback: 7, gap: (r) => 6 + r() * 12 }],
    ['greenbelt', { spec: greenbeltSpec, setback: 10, gap: (r) => 10 + r() * 20 }],
    ['highwayEdge', { spec: highwayEdgeSpec, setback: 14, gap: (r) => 8 + r() * 18 }],
    // second row behind the first for depth
    ['cyber', { spec: cyberSpec, setback: 44, gap: (r) => 6 + r() * 10 }],
    ['golf', { spec: golfSpec, setback: 40, gap: (r) => 6 + r() * 10 }],
    ['bazaar', { spec: bazaarSpec, setback: 16, gap: () => 1.5 }],
    ['expressway', { spec: expresswaySpec, setback: 60, gap: (r) => 14 + r() * 26 }],
    ['aerocity', { spec: aerocitySpec, setback: 46, gap: (r) => 8 + r() * 14 }],
    // Delhi (after every Gurugram kind, so those cities stay as they were).
    // Setbacks of 3+: the race road's reserved band reaches past the footpath.
    ['lutyens', { spec: lutyensSpec, setback: 2, gap: (r) => 4 + r() * 10 }],
    ['protest', { spec: lutyensSpec, setback: 16, gap: (r) => 6 + r() * 10 }],
    ['govt', { spec: govtSpec, setback: 8, gap: (r) => 6 + r() * 12 }],
    ['cpOuter', { spec: cpSpec, setback: 3, gap: () => 1.2 }],
    ['cpInner', { spec: cpInnerSpec, setback: 3, gap: () => 1.2 }],
    ['cpEdge', { spec: cpEdgeSpec, setback: 3, gap: (r) => 2 + r() * 6 }],
    ['oldDelhi', { spec: oldDelhiSpec, setback: 3, gap: () => 0.2 }],
    ['paharganj', { spec: paharganjSpec, setback: 3, gap: () => 0.4 }],
    ['ajmeri', { spec: ajmeriSpec, setback: 5, gap: (r) => 4 + r() * 10 }],
    ['lutyens', { spec: lutyensSpec, setback: 46, gap: (r) => 8 + r() * 12 }],
    ['govt', { spec: govtSpec, setback: 52, gap: (r) => 8 + r() * 14 }],
    ['oldDelhi', { spec: oldDelhiSpec, setback: 14, gap: () => 1 }],
    ['paharganj', { spec: paharganjSpec, setback: 14, gap: () => 1 }],
  ];
  // (Gurugram's own stand there already, as they do on the map, and Delhi's: world/gurugram.js. Only
  // Connaught Place's colonnades are still these)
  const own = planned(track.layout);
  if (!track.layout.gurugram) for (const side of [-1, 1]) {
    for (const [kind, opts] of ROWS) {
      if (own && !kind.startsWith('cp')) continue;
      for (const zone of track.zones) if ((zone.kind || zone.name) === kind) roadsideRow(zone, side, opts);
    }
  }

  // ----------------------------------------------------- background fill
  const bb = track.layout.cityBounds;
  const fill = track.layout.cityFill || {};
  const empty = 1 - (fill.density ?? 0.75); // share of plots left open (parks, fields)
  const towerMix = fill.towers ?? 0.35; // residential towers
  const glassMix = towerMix + (fill.glass ?? 0.25); // glass offices; the rest low-rise
  if (own && !track.layout.gurugram) void 0; // (Delhi's town behind is on the map too: world/gurugramBack.js)
  else if (fill.style === 'delhi' || fill.style === 'oldDelhi') delhiFill(bb, fill);
  else for (let gz = bb.minZ; gz < bb.maxZ; gz += 34) {
    for (let gx = bb.minX; gx < bb.maxX; gx += 34) {
      if (rnd() < empty) continue;
      const x = gx + range(-6, 6);
      const z = gz + range(-6, 6);
      // find which neighbourhood we're in (nearest track sample)
      const w = 16 + rnd() * 16;
      const d = 14 + rnd() * 14;
      const ry = (Math.floor(rnd() * 4) * Math.PI) / 2 + range(-0.05, 0.05);
      if (!occ.rectFree(x, z, w, d, ry, 2)) continue;
      const nearest = track._globalNearest(x, z);
      const zn = track.zones[track.zoneIndex[nearest]];
      const zone = zn.kind || zn.name;
      const t = rnd();
      // the green belt stays mostly trees; the highway edge mostly low
      if ((zone === 'greenbelt' || zone === 'highwayEdge') && t < 0.8) continue;
      if ((zone === 'expressway' || zone === 'uturn') && t < 0.3) continue;
      if (zone === 'bazaar' && t < 0.7) lowrise(x, z, ry, w * 0.7, d * 0.7, 6 + rnd() * 9);
      else if (t < towerMix) residentialTower(x, z, ry, w, d, 30 + rnd() * 50);
      else if (t < glassMix) glassTower(x, z, ry, w + 6, d + 6, 30 + rnd() * 60, 1, rnd() < 0.3);
      else lowrise(x, z, ry, w, d, 8 + rnd() * 18);
      occ.markRect(x, z, w + 2, d + 2, ry, 3);
    }
  }

  /**
   * Delhi's background: the neighbourhood decides — bungalows in Lutyens'
   * Delhi, sandstone blocks round the ministries, white blocks and the odd
   * tower round CP, packed three-storey houses in Old Delhi and Paharganj,
   * and open lawns along Kartavya Path and round the Red Fort.
   */
  function delhiFill(bb, fill) {
    const empty = 1 - (fill.density ?? 0.6);
    const step = fill.style === 'oldDelhi' ? 22 : 40;
    for (let gz = bb.minZ; gz < bb.maxZ; gz += step) {
      for (let gx = bb.minX; gx < bb.maxX; gx += step) {
        if (rnd() < empty) continue;
        const x = gx + range(-5, 5);
        const z = gz + range(-5, 5);
        const nearest = track._globalNearest(x, z);
        const zn = track.zones[track.zoneIndex[nearest]];
        const zone = zn.kind || zn.name;
        const ry = (Math.floor(rnd() * 4) * Math.PI) / 2 + range(-0.04, 0.04);
        const t = rnd();
        let w, d, build;
        if (zone === 'rajpath' || zone === 'hexagon' || zone === 'fortGreen' || zone === 'parliament') {
          continue;
        } else if (zone === 'oldDelhi' || zone === 'paharganj' || fill.style === 'oldDelhi') {
          w = 8 + rnd() * 8;
          d = 10 + rnd() * 8;
          const h = 9 + rnd() * 7;
          const tint = pick(OLD_DELHI_TINTS);
          build = () => {
            cb.get(x, z, 'brick').box(x, h / 2, z, w, h, d, ry, tint.clone().lerp(WHITE_TINT, 0.6), { faces: '+x-x+z-z', tile: FACADE_TILE.brick, uvOff: [Math.floor(rnd() * 3) / 3, 0] });
            cb.get(x, z, 'plain').box(x, h + 0.45, z, w + 0.2, 0.9, d + 0.2, ry, tint.clone().multiplyScalar(0.8), { faces: '+y+x-x+z-z' });
          };
        } else if (zone === 'cpOuter' || zone === 'cpInner' || zone === 'cpEdge' || zone === 'ajmeri' || zone === 'station') {
          w = 20 + rnd() * 16;
          d = 16 + rnd() * 14;
          if (t < (fill.towers ?? 0.1)) {
            const h = 30 + rnd() * 30;
            build = () => residentialTower(x, z, ry, w, d, h);
          } else {
            const h = 10 + rnd() * 14;
            build = () => lowrise(x, z, ry, w, d, h);
          }
        } else if (zone === 'govt' && t < 0.45) {
          w = 50 + rnd() * 30;
          d = 28 + rnd() * 12;
          const h = 15 + rnd() * 10;
          build = () => govtBlock(x, z, ry, w, d, h);
        } else {
          w = 30 + rnd() * 12;
          d = 30 + rnd() * 10;
          const houseD = 13 + rnd() * 5;
          const floors = rnd() < 0.75 ? 1 : 2;
          build = () => bungalow(x, z, ry, w, d, houseD, floors);
        }
        if (!occ.rectFree(x, z, w, d, ry, 2)) continue;
        build();
        occ.markRect(x, z, w + 2, d + 2, ry, 3);
      }
    }
  }

  const group = new THREE.Group();
  group.name = 'buildings';
  cb.build(
    group,
    {
      glass: world.mats.glass,
      concrete: world.mats.concrete,
      shop: world.mats.shop,
      colonial: world.mats.colonial,
      sandstone: world.mats.sandstone,
      brick: world.mats.brick,
      plain: world.mats.plain,
      emissive: world.mats.emissiveVC,
      signNeon: world.signMats.neon,
      signBoard: world.signMats.board,
      heroGlass: world.mats.heroGlass,
    },
    new Set(['glass', 'concrete', 'shop', 'colonial', 'sandstone', 'brick', 'plain', 'heroGlass'])
  );
  return group;
}
