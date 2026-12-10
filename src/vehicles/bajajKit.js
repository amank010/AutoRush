import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The Indonesian three-wheeler (a livery with kit: 'bajaj'): the parts that
 * turn our auto into the orange one of Jakarta's streets, built on the same
 * chassis (its frame: metres, +z forward, +x the auto's left, y up), from
 * photographs of the real ones (Racing Game/Indonesia/Auto Rickshaw):
 *
 *  - round "bullet" headlamps standing proud of the cowl's corners, a chrome
 *    bezel round each lens, and the cowl's black vertical air vent between
 *    them, slatted;
 *  - a low hinged half-door each side of the driver, up to the tub's waist,
 *    with a painted rail along its top, two hinges and a handle;
 *  - the canvas curtains rolled up under the canopy's edge over the
 *    passengers' openings, with their straps;
 *  - the chrome tube that runs round each rear corner and over the rear wheel;
 *  - black rubber mud flaps behind the rear wheels;
 *  - pressed-steel wheels, painted, with a dished face, round holes, four nuts
 *    and a chrome cap, on chunky block-tread tyres;
 *  - the coil spring on the front fork, beside the wheel;
 *  - flat quads for the kit's own stickers (the door's diamond, the sticker
 *    band across the top of the windscreen), mapped into the decal atlas.
 *
 * h: the model's helpers ({ tag, outline, screenZ, slots, meta, pivots, regions, atlas }).
 */
export function buildBajajKit(h) {
  const { tag, outline, screenZ, slots, meta, pivots, regions, atlas } = h;
  const O = new THREE.Vector3(); // chassis-frame geometry: no pivot offset
  const body = []; // painted chassis parts (merged, inked)
  const fine = []; // painted, too thin to ink (slats, straps, nuts)
  const lens = []; // lamp glass (the head lamp material)
  const decals = [];
  let bandGeo = null;

  // ---- surface finder: where a ray along an axis meets the body / cowl
  const hitMesh = new THREE.Mesh(mergeGeometries([slots.body, slots.mask].map((g) => g.clone()), false), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  hitMesh.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const surfaceZ = (x, y, fallback) => {
    ray.set(new THREE.Vector3(x, y, 3), new THREE.Vector3(0, 0, -1));
    const hit = ray.intersectObject(hitMesh)[0];
    return hit ? hit.point.z : fallback;
  };

  // ---- the bullet headlamps (on the model's own lamps, which they cover)
  const lights = {};
  for (const [k, b] of [['headL', meta.headL], ['headR', meta.headR]]) {
    const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
    const r = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]) / 2 + 0.012;
    const z0 = b.min[2] - 0.03, z1 = b.max[2] + 0.075;
    // the shell: a short barrel, slightly tapered to the back, rounded into the bezel
    const shell = lathe([[r * 0.72, z0], [r * 0.93, z0 + 0.03], [r, z0 + 0.07], [r, z1 - 0.012]], 24);
    body.push(tag(place(shell, cx, cy), 'trim', O));
    // the bezel: a chrome ring standing a little proud, and the lens inside it
    const bezel = lathe([[r, z1 - 0.012], [r + 0.009, z1 - 0.006], [r + 0.006, z1 + 0.004], [r * 0.84, z1 + 0.002], [r * 0.82, z1 - 0.006]], 24);
    body.push(tag(place(bezel, cx, cy), 'chrome', O));
    const glass = lathe([[r * 0.82, z1 - 0.006], [r * 0.55, z1 + 0.006], [0.001, z1 + 0.012]], 24);
    lens.push(place(glass, cx, cy));
    // a stalk into the cowl (the pod stands off it on a bracket)
    const bracket = new THREE.BoxGeometry(0.05, 0.03, 0.08).translate(cx * 0.92, cy - r * 0.55, z0 + 0.02);
    body.push(tag(bracket, 'dark', O));
    lights[k] = new THREE.Vector3(cx, cy, z1 + 0.012);
  }

  // ---- the air vent down the cowl's face: a black panel with chrome slats
  {
    const y0 = 0.47, y1 = 0.77, w = 0.15;
    const ys = [];
    for (let y = y0; y <= y1 + 1e-6; y += 0.015) ys.push(y);
    const zs = ys.map((y) => surfaceZ(0, y, 0.93));
    // the panel: a strip of quads following the cowl, 7 mm out
    body.push(tag(strip(ys, zs, -w / 2, w / 2, 0.007), 'dark', O));
    // its rim (a raised frame) and the slats
    for (const sx of [-1, 1]) body.push(tag(ridge(ys, zs, (sx * w) / 2, 0.016, 0.018), 'chrome', O));
    for (let k = 1; k < 9; k++) {
      const y = y0 + ((y1 - y0) * k) / 9;
      const z = surfaceZ(0, y, 0.93);
      fine.push(tag(new THREE.BoxGeometry(w - 0.02, 0.008, 0.012).translate(0, y, z + 0.012), 'chrome', O));
    }
  }

  // ---- the driver's half-doors (both sides), hinged at the front
  const DOOR = { z0: -0.115, z1: 0.515, y0: 0.31, y1: 0.915, x: 0.637, t: 0.024 };
  for (const sx of [-1, 1]) {
    const s = new THREE.Shape();
    // in (z, y): bottom, the slanted front edge the cowl's line follows, a rounded top corner
    s.moveTo(DOOR.z0, DOOR.y0);
    s.lineTo(DOOR.z1 - 0.03, DOOR.y0);
    s.quadraticCurveTo(DOOR.z1, DOOR.y0, DOOR.z1, DOOR.y0 + 0.05);
    s.lineTo(DOOR.z1 + 0.02, DOOR.y1 - 0.08);
    s.quadraticCurveTo(DOOR.z1 + 0.02, DOOR.y1, DOOR.z1 - 0.06, DOOR.y1);
    s.lineTo(DOOR.z0 + 0.03, DOOR.y1);
    s.quadraticCurveTo(DOOR.z0, DOOR.y1, DOOR.z0, DOOR.y1 - 0.03);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: DOOR.t, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.006, bevelSegments: 2, curveSegments: 6 });
    // shape (x, y) = (z, y), extruded along +z: turn so the depth runs across the auto
    // (rotateY(-90): shape x -> z, the extrusion -> -x)
    g.rotateY(-Math.PI / 2);
    g.translate(sx > 0 ? DOOR.x : -DOOR.x + DOOR.t, 0, 0);
    // outer face body colour (the stripes run over it), the inside the interior's
    body.push(paintBy(g.toNonIndexed(), (n) => (n.x * sx > 0.5 ? 'body' : n.x * sx < -0.5 ? 'seat' : 'body'), tag));
    // the rail along its top (painted), two hinges and a handle
    const rail = new THREE.CylinderGeometry(0.014, 0.014, DOOR.z1 - DOOR.z0 - 0.05, 10).rotateX(Math.PI / 2);
    body.push(tag(rail.translate(sx * (DOOR.x - DOOR.t / 2 + 0.006), DOOR.y1 + 0.006, (DOOR.z0 + DOOR.z1) / 2 - 0.02), 'trim', O));
    for (const y of [0.45, 0.8]) fine.push(tag(new THREE.CylinderGeometry(0.011, 0.011, 0.06, 8).translate(sx * (DOOR.x + 0.012), y, DOOR.z1 - 0.005), 'chrome', O));
    fine.push(tag(new THREE.BoxGeometry(0.018, 0.022, 0.1).translate(sx * (DOOR.x + 0.012), DOOR.y1 - 0.09, DOOR.z0 + 0.09), 'chrome', O));
    // the door's diamond, painted on: a sticker quad just off the outer face
    decals.push(quadX(sx, sx * (DOOR.x + 0.0075), 0.6, (DOOR.z0 + DOOR.z1) / 2 + 0.02, 0.27, 0.27, regions.medal, atlas));
  }

  // ---- the passengers' sides, closed as Jakarta's are: a steel door panel up to the
  // tub's waist, and above it the black canvas down from the canopy with a clear
  // vinyl window sewn in (its frame of canvas, a stitched welt round the window)
  const win = [];
  const PZ = { z0: -0.555, z1: -0.145 };
  for (const sx of [-1, 1]) {
    const x = sx * 0.664;
    // the door panel: painted (the stripes run on over it), a rail along its top
    body.push(tag(new THREE.BoxGeometry(0.026, 0.5, PZ.z1 - PZ.z0).translate(x, 0.655, (PZ.z0 + PZ.z1) / 2), 'body', O));
    body.push(tag(new THREE.CylinderGeometry(0.013, 0.013, PZ.z1 - PZ.z0, 8).rotateX(Math.PI / 2).translate(sx * 0.672, 0.912, (PZ.z0 + PZ.z1) / 2), 'trim', O));
    fine.push(tag(new THREE.BoxGeometry(0.016, 0.02, 0.09).translate(sx * 0.68, 0.86, PZ.z0 + 0.09), 'chrome', O));
    // the canvas round the window: below, above, in front of and behind it
    const cx = sx * 0.668, T = 0.022;
    const canvas = (y0, y1, z0, z1) => body.push(tag(new THREE.BoxGeometry(T, y1 - y0, z1 - z0).translate(cx, (y0 + y1) / 2, (z0 + z1) / 2), 'roof', O));
    canvas(0.92, 1.08, PZ.z0, PZ.z1);
    canvas(1.42, 1.585, PZ.z0, PZ.z1);
    canvas(1.08, 1.42, PZ.z0, -0.5);
    canvas(1.08, 1.42, -0.215, PZ.z1);
    // the welt round the window (a shade lighter, stitched)
    for (const [y0, y1, z0, z1] of [[1.075, 1.09, -0.5, -0.215], [1.41, 1.425, -0.5, -0.215], [1.08, 1.42, -0.505, -0.49], [1.08, 1.42, -0.225, -0.21]]) {
      fine.push(tag(new THREE.BoxGeometry(T + 0.008, y1 - y0, z1 - z0).translate(cx, (y0 + y1) / 2, (z0 + z1) / 2), 'roofSeam', O));
    }
    // the vinyl: a pane in the opening, a little in from the canvas's face
    win.push(new THREE.PlaneGeometry(0.29, 0.34).rotateY((sx * Math.PI) / 2).translate(sx * 0.662, 1.25, -0.3575));
  }

  // ---- the chrome tube round each rear corner, over the rear wheel
  for (const sx of [-1, 1]) {
    const pts = [
      [0.5, 0.39, -1.5], [0.64, 0.4, -1.49], [0.71, 0.42, -1.42], [0.73, 0.45, -1.28],
      [0.735, 0.49, -1.1], [0.73, 0.47, -0.9], [0.72, 0.42, -0.76], [0.68, 0.35, -0.68],
    ].map(([x, y, z]) => new THREE.Vector3(sx * x, y, z));
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.017, 8, false);
    body.push(tag(tube, 'chrome', O));
    // its two feet on the chassis
    for (const z of [-1.32, -0.74]) fine.push(tag(new THREE.CylinderGeometry(0.011, 0.011, 0.1, 6).rotateZ(Math.PI / 2).translate(sx * 0.67, z < -1 ? 0.42 : 0.4, z), 'chrome', O));
  }

  // ---- mud flaps behind the rear wheels (black rubber, a little splayed)
  for (const sx of [-1, 1]) {
    const flap = new THREE.BoxGeometry(0.2, 0.3, 0.012).translate(0, -0.15, 0).rotateX(0.08).translate(sx * Math.abs(pivots.rear.x), 0.42, -1.315);
    body.push(tag(flap, 'dark', O));
  }

  // ---- the sticker band across the top of the windscreen
  {
    const [yA, yB] = [1.505, 1.585];
    const xs = [];
    for (let x = -0.49; x <= 0.4901; x += 0.035) xs.push(x);
    const pos = [], uv = [], idx = [];
    const [u0, v0, u1, v1] = uvRect(regions.band, atlas);
    xs.forEach((x, i) => {
      for (const [y, v] of [[yA, v0], [yB, v1]]) {
        pos.push(x, y, screenZ(x, y) + 0.004);
        uv.push(u0 + ((u1 - u0) * i) / (xs.length - 1), v);
      }
      if (i) idx.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    bandGeo = cleanUV(g.toNonIndexed());
  }

  // ---- the front fork's coil spring and damper (in the front assembly's frame)
  const front = [];
  {
    const helix = [];
    const turns = 7, r = 0.028;
    for (let k = 0; k <= turns * 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      helix.push(new THREE.Vector3(Math.cos(a) * r, 0.07 + (k / (turns * 16)) * 0.24, Math.sin(a) * r));
    }
    const spring = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helix), turns * 24, 0.0055, 5, false);
    spring.rotateX(-0.22).translate(0.098, 0, -0.035);
    front.push(tag(spring, 'chrome', pivots.front));
    const rod = new THREE.CylinderGeometry(0.011, 0.011, 0.3, 8).translate(0, 0.21, 0).rotateX(-0.22).translate(0.098, 0, -0.035);
    front.push(tag(rod, 'dark', pivots.front));
  }

  // ---- steel wheels on block-tread tyres
  // out: the side the wheel's face looks to (-1: -x, the template's right-hand
  // rear wheel, mirrored for the left; +1: the front wheel's hub side)
  const wheel = (tyre, pivot, out) => {
    const xo = out < 0 ? tyre.xMin : tyre.xMax; // the outer side
    const xi = out < 0 ? tyre.xMax : tyre.xMin;
    const X = (d) => xo - out * d; // d metres in from the outer side
    const rl = tyre.rimMax + 0.004;
    // the dished steel disc, from the hub out to the lip (in that order its faces look out, -x;
    // reversed, +x)
    const prof = [
      [0.001, X(0.022)], [rl * 0.3, X(0.022)], [rl * 0.36, X(0.026)], [rl * 0.42, X(0.034)], [rl * 0.72, X(0.03)],
      [rl - 0.02, X(0.016)], [rl - 0.006, X(0.012)], [rl, X(0.02)], [rl, xi + out * 0.02],
    ];
    const disc = lathe(out < 0 ? prof : prof.reverse(), 28, 'x');
    const parts = [tag(disc, 'rim', pivot)];
    // round holes in the dish (dark discs just proud of it)
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.26;
      const rr = rl * 0.58;
      parts.push(tag(new THREE.CircleGeometry(0.019, 12).rotateY((out * Math.PI) / 2).translate(X(0.029), Math.cos(a) * rr, Math.sin(a) * rr), 'dark', pivot));
    }
    // four wheel nuts and the chrome cap
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      parts.push(tag(new THREE.CylinderGeometry(0.009, 0.009, 0.016, 6).rotateZ(Math.PI / 2).translate(X(0.016), Math.cos(a) * 0.045, Math.sin(a) * 0.045), 'chrome', pivot));
    }
    const cap = [[0.001, X(-0.002)], [0.016, X(0.0)], [0.03, X(0.008)], [0.034, X(0.022)]];
    parts.push(tag(lathe(out < 0 ? cap : cap.reverse(), 16, 'x'), 'chrome', pivot));
    // the tyre: a fatter section, block tread round its crown
    const t = blockTyre(tyre);
    parts.push(tag(t.clone(), 'tyre', pivot));
    return { geo: mergeGeometries(parts.map(clean), false), ink: outline(blockTyre(tyre, 20)) };
  };

  const geo = mergeGeometries(body.map(clean), false);
  const kit = {
    geo,
    fineGeo: mergeGeometries(fine.map(clean), false),
    ink: outline(geo),
    head: mergeGeometries(lens, false),
    window: mergeGeometries(win, false),
    decalGeo: mergeGeometries(decals.map((g) => cleanUV(g)), false),
    bandGeo,
    frontGeo: mergeGeometries(front.map(clean), false),
    wheelR: wheel(meta.wheelRTyre, pivots.rear, -1),
    wheelF: wheel(meta.wheelFTyre, pivots.front, 1),
    lights,
  };
  hitMesh.geometry.dispose();
  hitMesh.material.dispose();
  return kit;
}

// ---------------------------------------------------------------------------
// helpers

/** A lathe from [radius, along] pairs, about z (default: a lamp pointing forward) or x (a wheel). */
function lathe(pairs, seg, axis = 'z') {
  const g = new THREE.LatheGeometry(pairs.map(([r, a]) => new THREE.Vector2(r, a)), seg);
  // LatheGeometry turns about y: put y on the axis we want
  if (axis === 'z') g.rotateX(Math.PI / 2);
  else g.rotateZ(-Math.PI / 2);
  // (rotateX(+90): y -> z; rotateZ(-90): y -> x)
  return g;
}

/** Translate a lamp lathe to its place (x, y; its z is in the lathe already). */
const place = (g, x, y) => g.translate(x, y, 0);

/** A strip of quads across x0..x1 following (ys, zs), `off` in front of the surface. */
function strip(ys, zs, x0, x1, off) {
  const pos = [], idx = [];
  ys.forEach((y, i) => {
    pos.push(x0, y, zs[i] + off, x1, y, zs[i] + off);
    if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A small square-section ridge up (ys, zs) at x: w wide, d proud. */
function ridge(ys, zs, x, w, d) {
  const parts = [];
  for (let i = 1; i < ys.length; i++) {
    const y = (ys[i] + ys[i - 1]) / 2, z = (zs[i] + zs[i - 1]) / 2;
    const len = Math.hypot(ys[i] - ys[i - 1], zs[i] - zs[i - 1]) + 0.002;
    const b = new THREE.BoxGeometry(w, len, d);
    b.rotateX(Math.atan2(zs[i] - zs[i - 1], ys[i] - ys[i - 1]));
    parts.push(b.translate(x, y, z + d / 2));
  }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()), false);
}

/** A tyre whose crown is cut into blocks (grooves every 15 degrees), its section a little squarer than the model's. */
function blockTyre(t, segs = 72) {
  const hw = (t.xMax - t.xMin) / 2 + 0.006;
  const r0 = t.rimMax - 0.004;
  const r1 = t.rMax + 0.004;
  const sh = Math.min(0.03, hw * 0.4);
  const pts = [new THREE.Vector2(r0, -hw * 0.86)];
  for (let k = 0; k <= 4; k++) {
    const a = (k / 4) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r1 - sh + Math.sin(a) * sh, -hw + sh - Math.cos(a) * sh));
  }
  for (let k = 0; k <= 4; k++) {
    const a = (k / 4) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r1 - sh + Math.cos(a) * sh, hw - sh + Math.sin(a) * sh));
  }
  pts.push(new THREE.Vector2(r0, hw * 0.86));
  const g = new THREE.LatheGeometry(pts, segs);
  // grooves: pull the crown in by 6 mm over a quarter of each block
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = p.getY(i);
    const r = Math.hypot(x, z);
    if (r < r1 - sh * 0.6) continue;
    const a = Math.atan2(z, x);
    const f = (((a / (Math.PI * 2)) * 24) % 1 + 1) % 1;
    const groove = f < 0.22 && Math.abs(y) < hw - sh * 0.3 ? 0.006 : 0;
    const k = (r - groove) / r;
    p.setX(i, x * k);
    p.setZ(i, z * k);
  }
  g.computeVertexNormals();
  g.rotateZ(-Math.PI / 2);
  g.translate((t.xMin + t.xMax) / 2, 0, 0);
  return g;
}

/** Slot each triangle by its normal (fn(normal) -> slot name). */
function paintBy(g, fn, tag) {
  g.computeVertexNormals();
  const n = g.attributes.normal;
  const groups = {};
  const tri = new THREE.Vector3();
  for (let i = 0; i < n.count; i += 3) {
    tri.set(n.getX(i) + n.getX(i + 1) + n.getX(i + 2), n.getY(i) + n.getY(i + 1) + n.getY(i + 2), n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2)).normalize();
    (groups[fn(tri)] ||= []).push(i);
  }
  const parts = [];
  for (const [slot, list] of Object.entries(groups)) {
    const pos = [], nor = [];
    for (const i of list) for (let k = 0; k < 3; k++) {
      pos.push(g.attributes.position.getX(i + k), g.attributes.position.getY(i + k), g.attributes.position.getZ(i + k));
      nor.push(n.getX(i + k), n.getY(i + k), n.getZ(i + k));
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    pg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    parts.push(tag(pg, slot, new THREE.Vector3()));
  }
  return mergeGeometries(parts, false);
}

/** A sticker quad facing out of side sx (x = the plane), centred (y, z), w along z, h up. */
function quadX(sx, x, y, z, w, h, region, atlas) {
  const g = new THREE.PlaneGeometry(w, h);
  g.rotateY((sx * Math.PI) / 2);
  g.translate(x, y, z);
  const [u0, v0, u1, v1] = uvRect(region, atlas);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    // (turned to face its side, the plane's u still runs left to right as seen from that side)
    uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
  }
  return g.toNonIndexed();
}

/** Atlas pixels [x0, y0, x1, y1] (canvas, y down) to texture uv [u0, v0, u1, v1]. */
function uvRect([x0, y0, x1, y1], atlas) {
  return [x0 / atlas.w, 1 - y1 / atlas.h, x1 / atlas.w, 1 - y0 / atlas.h];
}

/** Keep the attributes the paint material reads (and flatten indices). */
function clean(g) {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'aSlot', 'aPos'].includes(k)) ng.deleteAttribute(k);
  if (!ng.attributes.normal) ng.computeVertexNormals();
  return ng;
}
function cleanUV(g) {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(k)) ng.deleteAttribute(k);
  if (!ng.attributes.normal) ng.computeVertexNormals();
  return ng;
}
