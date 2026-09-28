import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { FACADE_TILE, mulberry32 } from './textures.js';
import { addSignQuad, addCurvedSign, BRANDS, MALLS, SHOPS } from './signs.js';
import { CROSS } from '../track/roadMesh.js';

const C = (h) => new THREE.Color(h);
const GLASS_TINTS = ['#8fd3e8', '#8fb8f0', '#a8c4d8', '#9fe0c8', '#e6cfae', '#c8b8f0', '#9cc9ff'].map(C);
const CONCRETE_TINTS = ['#f2e6d8', '#f5d0b8', '#e8e0d0', '#f0e0a8', '#d8e0e8', '#f0c8c8', '#e0d4f0'].map(C);
const BAZAAR_TINTS = ['#f7a8b8', '#f7e08a', '#a8d8f0', '#b8e8b0', '#f7c08a', '#d8b8f0', '#fff1dc', '#9fe8d8'].map(C);
const PODIUM = ['#bfb4a8', '#8a8a96', '#d8d0c8', '#6f7a8a'].map(C);
const LED = ['#3ee0ff', '#ff3fae', '#ffffff', '#b45bff', '#ffd23f'].map((h) => C(h).multiplyScalar(2.2));
const TANK = C('#1c1c22');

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
      signs.roofL = hL;
      signs.roofR = hR;
    } else if (variant < 0.32) {
      // stepped tower
      const h1 = podH + (h - podH) * 0.6;
      cb.get(x, z, 'glass').box(x, (podH + h1) / 2, z, tw, h1 - podH, td, ry, tint, { faces: '+x-x+z-z', tile, uvOff: off });
      cb.get(x, z, 'glass').box(x, (h1 + h) / 2, z, tw * 0.7, h - h1, td * 0.75, ry, tint, { faces: '+x-x+z-z', tile, uvOff: off });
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
    // accent stripe of balconies on the front
    if (rnd() < 0.6) {
      const [bx, bz] = L2W(x, z, ry, w * 0.25, d / 2 + 0.6);
      for (let fy = 3.2; fy < h - 2; fy += 3.2) cb.get(bx, bz, 'plain').box(bx, fy, bz, w * 0.4, 0.25, 1.2, ry, C('#f4efe8'));
    }
  }

  function mall(x, z, ry, w, d, h) {
    const band = pick(['#d6307a', '#1f8a8c', '#ff8a3d', '#6b2bff', '#2a62d8']);
    const tile = FACADE_TILE.glass;
    cb.get(x, z, 'glass').box(x, (h - 6) / 2, z, w, h - 6, d, ry, C('#ffd9b0'), { faces: '+x-x+z-z', tile, uvOff: [0, 2] });
    cb.get(x, z, 'plain').box(x, h - 3, z, w + 1, 6, d + 1, ry, C(band), { faces: '+x-x+z-z+y' });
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

  /** Old Gurgaon shop-house: shop at street level, 1-3 floors above. */
  function shopHouse(x, z, ry, w, d, floors) {
    const tint = pick(BAZAAR_TINTS);
    const h = floors * 3.2;
    const tile = FACADE_TILE.shop;
    const off = [Math.floor(rnd() * 2) * 0.5, 0];
    cb.get(x, z, 'shop').box(x, h / 2, z, w, h, d, ry, tint, { faces: '+z', tile, uvOff: off });
    cb.get(x, z, 'concrete').box(x, h / 2, z, w, h, d, ry, tint, { faces: '+x-x-z', tile: FACADE_TILE.concrete });
    // parapet + roof
    cb.get(x, z, 'plain').box(x, h + 0.45, z, w, 0.9, d, ry, tint.clone().multiplyScalar(0.8), { faces: '+y+x-x+z-z' });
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
    cb.get(x, z, 'concrete').box(x, h / 2, z, w, h, d, ry, tint, { faces: '+x-x+z-z', tile: FACADE_TILE.concrete, uvOff: [Math.floor(rnd() * 4), 0] });
    cb.get(x, z, 'plain').box(x, h + 0.4, z, w + 0.2, 0.8, d + 0.2, ry, tint.clone().multiplyScalar(0.8), { faces: '+y+x-x+z-z' });
    if (rnd() < 0.7) {
      const [tx, tz] = L2W(x, z, ry, range(-w * 0.3, w * 0.3), range(-d * 0.3, d * 0.3));
      cb.get(tx, tz, 'plain').addGeometry(new THREE.CylinderGeometry(0.7, 0.7, 1.4, 10), new THREE.Matrix4().makeTranslation(tx, h + 1.5, tz), TANK);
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
      const spec = opts.spec(rnd, { divided, elevated, s: sAbs });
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
        spec.build(x, z, ry, incoming);
        occ.markRect(x, z, spec.w + 1, spec.d + 1, ry, 3);
        s += spec.w + (opts.gap ? opts.gap(rnd) : 2);
      } else {
        s += 5;
      }
    }
  }

  const cyberSpec = (r) => {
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

  // reserve landmark spots before the rows so rows flow around them
  if (world.reserved) for (const rsv of world.reserved) occ.markRect(rsv.x, rsv.z, rsv.w, rsv.d, rsv.ry, 3);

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
  ];
  for (const side of [-1, 1]) {
    for (const [kind, opts] of ROWS) {
      for (const zone of track.zones) if ((zone.kind || zone.name) === kind) roadsideRow(zone, side, opts);
    }
  }

  // ----------------------------------------------------- background fill
  const bb = track.layout.cityBounds;
  const fill = track.layout.cityFill || {};
  const empty = 1 - (fill.density ?? 0.75); // share of plots left open (parks, fields)
  const towerMix = fill.towers ?? 0.35; // residential towers
  const glassMix = towerMix + (fill.glass ?? 0.25); // glass offices; the rest low-rise
  for (let gz = bb.minZ; gz < bb.maxZ; gz += 34) {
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

  const group = new THREE.Group();
  group.name = 'buildings';
  cb.build(
    group,
    {
      glass: world.mats.glass,
      concrete: world.mats.concrete,
      shop: world.mats.shop,
      plain: world.mats.plain,
      emissive: world.mats.emissiveVC,
      signNeon: world.signMats.neon,
      signBoard: world.signMats.board,
    },
    new Set(['glass', 'concrete', 'shop', 'plain'])
  );
  return group;
}
