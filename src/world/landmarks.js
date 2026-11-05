import * as THREE from 'three';
import { ChunkedBuilder, capture } from '../core/GeoBuilder.js';
import { FACADE_TILE } from './textures.js';
import { addSignQuad } from './signs.js';
import { CROSS } from '../track/roadMesh.js';

const C = (h) => new THREE.Color(h);
const WHITE = C('#f3f1ec');
const STEEL = C('#8e959f');

/**
 * Hand-placed landmarks from the reference photos, per track (layout
 * .landmarks): the DLF Gateway Tower, WeWork and the slanted DLF tower on
 * the Cyber City boulevard, the NH-48 toll plaza, the IGI Airport control
 * tower over Mahipalpur. Every footprint is checked against the occupancy
 * grid first, so nothing can ever stand on a road or flyover.
 * Runs before the building rows so they flow around it.
 */
export function buildLandmarks(world) {
  const cb = new ChunkedBuilder(200);
  const cfg = world.track.layout.landmarks || {};
  if (cfg.gateway) gatewayTower(world, cb, cfg.gateway);
  if (cfg.cowork) coworkBuilding(world, cb, cfg.cowork);
  if (cfg.toll) tollPlaza(world, cb, cfg.toll);
  if (cfg.atc) controlTower(world, cb, cfg.atc);
  const group = new THREE.Group();
  group.name = 'landmarks';
  cb.build(
    group,
    {
      glass: world.mats.glass,
      plain: world.mats.plain,
      emissive: world.mats.emissiveVC,
      signBoard: world.signMats.board,
      signToon: world.signMats.toon,
      signCut: world.signMats.cut,
      signNeon: world.signMats.neon,
    },
    new Set(['glass', 'plain'])
  );
  return group;
}

/**
 * Local building frame: x along the road (direction of travel), z toward
 * the road, y up. Returns helpers that emit world-space geometry.
 */
export function frame(cb, ox, oz, ax, az, fx, fz) {
  const P = (lx, y, lz) => [ox + ax * lx + fx * lz, y, oz + az * lx + fz * lz];
  const dir = (lx, ly, lz) => [ax * lx + fx * lz, ly, az * lx + fz * lz];

  /** Quad with outward-facing winding whatever the frame's handedness. */
  const quad = (b, pts, uv, c, out) => {
    const [p0, p1, , p3] = pts;
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const u = uv || [0, 0, 1, 0, 1, 1, 0, 1];
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0) b.quad(pts[0], pts[1], pts[2], pts[3], u, c);
    else b.quad(pts[0], pts[3], pts[2], pts[1], [u[0], u[1], u[6], u[7], u[4], u[5], u[2], u[3]], c);
  };

  /**
   * Box whose z shifts by sh(y): with a linear sh it leans, with a constant
   * one it is just offset. shFront (optional) moves only the +z face, for a
   * wedge. Facade UVs (tile in metres) run along the lean, so window columns
   * lean with the building and floors stay level.
   */
  const box = (key, x0, x1, y0, y1, z0, z1, c, { sh = () => 0, shFront = null, faces = '+x-x+y-y+z-z', tile = null, uvOff = [0, 0] } = {}) => {
    const [mx, , mz] = P((x0 + x1) / 2, 0, (z0 + z1) / 2 + sh((y0 + y1) / 2));
    const b = cb.get(mx, mz, key);
    const q = (x, y, z) => P(x, y, z + sh(y) + (shFront && z === z1 ? shFront(y) : 0));
    const uv = (a0, a1, b0, b1) =>
      tile ? [uvOff[0] + a0 / tile[0], uvOff[1] + b0 / tile[1], uvOff[0] + a1 / tile[0], uvOff[1] + b0 / tile[1], uvOff[0] + a1 / tile[0], uvOff[1] + b1 / tile[1], uvOff[0] + a0 / tile[0], uvOff[1] + b1 / tile[1]] : [0, 0, 1, 0, 1, 1, 0, 1];
    if (faces.includes('-x')) quad(b, [q(x0, y0, z1), q(x0, y0, z0), q(x0, y1, z0), q(x0, y1, z1)], uv(z1, z0, y0, y1), c, dir(-1, 0, 0));
    if (faces.includes('+x')) quad(b, [q(x1, y0, z0), q(x1, y0, z1), q(x1, y1, z1), q(x1, y1, z0)], uv(z0, z1, y0, y1), c, dir(1, 0, 0));
    if (faces.includes('+z')) quad(b, [q(x0, y0, z1), q(x1, y0, z1), q(x1, y1, z1), q(x0, y1, z1)], uv(x0, x1, y0, y1), c, dir(0, 0, 1));
    if (faces.includes('-z')) quad(b, [q(x1, y0, z0), q(x0, y0, z0), q(x0, y1, z0), q(x1, y1, z0)], uv(x1, x0, y0, y1), c, dir(0, 0, -1));
    if (faces.includes('+y')) quad(b, [q(x0, y1, z1), q(x1, y1, z1), q(x1, y1, z0), q(x0, y1, z0)], uv(x0, x1, z0, z1), c, [0, 1, 0]);
    if (faces.includes('-y')) quad(b, [q(x0, y0, z0), q(x1, y0, z0), q(x1, y0, z1), q(x0, y0, z1)], uv(x0, x1, z0, z1), c, [0, -1, 0]);
    // (built from quads, so offered as a box here: see capture)
    if (capture.fn && b.chunked) capture.fn(b, mx, mz, Math.abs(x1 - x0) / 2, Math.abs(z1 - z0) / 2, Math.atan2(-az, ax), Math.min(y0, y1), Math.max(y0, y1), false);
  };
  return { P, dir, quad, box };
}

/**
 * A building site beside the track: frame centred `dist` metres to one side
 * of arc length s, plus occupancy helpers in the same local coordinates.
 */
function siteAt(world, cb, s, side, dist) {
  const fr = world.track.frameAt(s);
  const ox = fr.x + fr.rx * side * dist;
  const oz = fr.z + fr.rz * side * dist;
  const fx = -side * fr.rx;
  const fz = -side * fr.rz; // local +z: toward the road
  const f = frame(cb, ox, oz, fr.tx, fr.tz, fx, fz);
  f.side = side;
  f.fr = fr;
  f.ry = Math.atan2(fx, fz);
  const at = (lx, lz) => f.P(lx, 0, lz);
  f.free = (lx, lz, w, d, margin = 0.5) => {
    const [x, , z] = at(lx, lz);
    return world.occ.rectFree(x, z, w, d, f.ry, margin);
  };
  f.mark = (lx, lz, w, d, v = 3) => {
    const [x, , z] = at(lx, lz);
    world.occ.markRect(x, z, w, d, f.ry, v);
  };
  /** First offset (in local x/z) at which a w x d footprint fits, or null. */
  f.fit = (lx, lz, w, d, tries = [[0, 0]]) => {
    for (const [dx, dz] of tries) if (f.free(lx + dx, lz + dz, w, d)) return [lx + dx, lz + dz];
    return null;
  };
  /**
   * Sign on an end face (x = xFace, facing -x or +x) whose lettering reads
   * left-to-right for someone looking at that face. sh shifts z with height.
   */
  f.endSign = (key, item, xFace, facing, zc, yc, w, h, sh = () => 0, color = null) => {
    const [u0, v0, u1, v1] = item.uv;
    // for a viewer facing that face, the road (+z) is on their left when
    // (facing * side) is negative
    const roadOnLeft = facing * side < 0;
    const zl = roadOnLeft ? zc + w / 2 : zc - w / 2;
    const zr = roadOnLeft ? zc - w / 2 : zc + w / 2;
    const q = (y, z) => f.P(xFace, y, z + sh(y));
    const [mx, , mz] = q(yc, zc);
    f.quad(cb.get(mx, mz, key), [q(yc - h / 2, zl), q(yc - h / 2, zr), q(yc + h / 2, zr), q(yc + h / 2, zl)], [u0, v0, u1, v0, u1, v1, u0, v1], color || C('#ffffff'), f.dir(facing, 0, 0));
  };
  return f;
}

/** Steel member between two local points (square section). */
function strut(cb, f, a, b, t, color) {
  const A = new THREE.Vector3(...f.P(a[0], a[1], a[2]));
  const B = new THREE.Vector3(...f.P(b[0], b[1], b[2]));
  const len = A.distanceTo(B);
  const mid = A.clone().add(B).multiplyScalar(0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
  cb.get(mid.x, mid.z, 'plain').addGeometry(new THREE.BoxGeometry(t, len, t), m, color);
}

const kerbFor = (track, s, side) => (side > 0 && track.divided[track.indexAt(s)] ? CROSS.farWalkEnd : CROSS.walkEnd);

/**
 * The first site near arc length s0 (stepping along the road either way)
 * where test(f) passes, or null. The real streets and metro round a track
 * can take a hand-placed spot; a landmark moves along rather than vanish.
 */
function findSite(world, cb, s0, side, distFor, test) {
  for (const ds of [0, 15, -15, 30, -30, 45, -45, 60, -60, 80, -80, 100, -100]) {
    const s = s0 + ds;
    const f = siteAt(world, cb, s, side, distFor(s));
    if (test(f)) return { f, s };
  }
  return null;
}

// ---------------------------------------------------------------------------
/**
 * DLF Gateway Tower: a glass slab leaning out toward the road, its leading
 * edge a broad white pier running from the pavement to the crown with the
 * logo near the top, a steel A-frame at its foot and a glass crown in a
 * white lattice. Behind it, a wide glass block with an empty billboard
 * lattice on its roof (the right-hand side of the Cyber City photo).
 */
function gatewayTower(world, cb, cfg) {
  const { track, atlas } = world;
  const side = cfg.side ?? 1;
  const s0 = track.cpS[cfg.at[0]] + cfg.at[1];
  const W = 26; // along the road
  const D = 25; // deep
  const H = 62; // glass slab height (17 floors)
  const LEAN = 13; // how far the top overhangs toward the road
  const setback = cfg.setback ?? 24; // forecourt between the footpath and the base
  // base + forecourt, stopping short of the footpath (which is road)
  const site = findSite(world, cb, s0, side, (s) => kerbFor(track, s, side) + setback + D / 2, (f) => f.free(0, (setback - 5.5) / 2, W + 20, D + setback - 3.5));
  if (!site) {
    console.warn('[landmarks] no room for the Gateway Tower');
    return;
  }
  const { f } = site;
  const { box } = f;
  const lean = (y) => (LEAN * y) / H;
  const top = () => LEAN;
  const glassTint = C('#7fb3c8');
  const band = C('#c9ccd2');
  const tile = FACADE_TILE.glass;

  // ---- the leaning glass slab and its roof
  box('glass', -W / 2, W / 2, 0, H, -D / 2, D / 2, glassTint, { sh: lean, faces: '+x-x+z-z', tile, uvOff: [1, 0] });
  box('plain', -W / 2, W / 2, H, H + 0.6, -D / 2, D / 2, WHITE, { sh: top });

  // ---- white leading-edge pier wrapping the road-side corners, full height,
  // with floor lines; slim white frames on the back edges
  const PIER = 6.8;
  for (const sx of [-1, 1]) {
    const xa = sx * (W / 2 - 2.6), xb = sx * (W / 2 + 0.8);
    box('plain', Math.min(xa, xb), Math.max(xa, xb), 0, H + 3.2, D / 2 - PIER, D / 2 + 0.8, WHITE, { sh: lean });
    for (let y = 3.6; y < H; y += 3.6) {
      const xc = sx * (W / 2 + 0.86);
      box('plain', Math.min(xa, xc), Math.max(xa, xc), y, y + 0.22, D / 2 - PIER - 0.06, D / 2 + 0.86, band, { sh: lean, faces: sx < 0 ? '-x+z' : '+x+z' });
    }
    const ba = sx * (W / 2 - 0.9), bb = sx * (W / 2 + 0.45);
    box('plain', Math.min(ba, bb), Math.max(ba, bb), 0, H + 0.8, -D / 2 - 0.45, -D / 2 + 1.1, WHITE, { sh: lean });
  }
  // the developer's logo on the pier near the top, on both end faces
  {
    const item = atlas.get('tower_logo');
    const zc = D / 2 - PIER / 2;
    const w = PIER - 0.8;
    for (const facing of [-1, 1]) f.endSign('signBoard', item, facing * (W / 2 + 0.92), facing, zc, H - 4.5, w, w / item.aspect, lean);
  }

  // ---- glass crown in a white lattice
  {
    const y0 = H + 0.6, y1 = H + 8.5;
    box('glass', -W / 2 + 2.5, W / 2 - 3, y0, y0 + 6.4, -D / 2 + 2, D / 2 - PIER, C('#a8d4e6'), { sh: top, faces: '+x-x+z-z', tile, uvOff: [2, 0] });
    box('plain', -W / 2 + 2.5, W / 2 - 3, y0 + 6.4, y0 + 6.8, -D / 2 + 2, D / 2 - PIER, WHITE, { sh: top });
    const bar = 0.45;
    const ring = (y, t) => {
      box('plain', -W / 2, W / 2, y, y + t, D / 2 - bar, D / 2, WHITE, { sh: top });
      box('plain', -W / 2, W / 2, y, y + t, -D / 2, -D / 2 + bar, WHITE, { sh: top });
      box('plain', -W / 2, -W / 2 + bar, y, y + t, -D / 2, D / 2, WHITE, { sh: top });
      box('plain', W / 2 - bar, W / 2, y, y + t, -D / 2, D / 2, WHITE, { sh: top });
    };
    ring(y1 - 0.6, 0.6);
    for (let i = 0; i <= 6; i++) {
      const x = -W / 2 + (i / 6) * (W - bar);
      for (const z of [-D / 2, D / 2 - bar]) box('plain', x, x + bar, y0, y1, z, z + bar, WHITE, { sh: top });
    }
    for (let i = 1; i < 6; i++) {
      const z = -D / 2 + (i / 6) * (D - bar);
      for (const x of [-W / 2, W / 2 - bar]) box('plain', x, x + bar, y0, y1, z, z + bar, WHITE, { sh: top });
    }
    for (const sx of [-1, 1]) box('emissive', sx * (W / 2 - 0.4) - 0.3, sx * (W / 2 - 0.4) + 0.3, y1, y1 + 0.5, D / 2 - 0.6, D / 2, C('#ff2a1a').multiplyScalar(2.5), { sh: top });
  }

  // ---- foot of the tower: lit lobby, and a steel A-frame under each end
  box('emissive', -W / 2 + 3, W / 2 - 3, 0.3, 7.5, D / 2, D / 2 + 0.08, C('#ffd9a0').multiplyScalar(0.8), { sh: lean, faces: '+z' });
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 + 1.7);
    const apex = [x, 18, D / 2 - 3 + lean(18)];
    strut(cb, f, [x, 0, D / 2 + 2.5], apex, 0.9, STEEL);
    strut(cb, f, [x, 0, D / 2 - 11], apex, 0.9, STEEL);
    strut(cb, f, [x, 0.4, D / 2 + 2.5], [x, 0.4, D / 2 - 11], 0.6, STEEL);
  }
  // forecourt paving, clipped hedges along the footpath, and the cleared approach
  {
    const zFoot = D / 2 + setback;
    box('plain', -W / 2 - 10, W / 2 + 10, 0, 0.18, D / 2 - 2, zFoot, C('#c9bfb2'), { faces: '+y+x-x+z' });
    for (const [xa, xb] of [[-W / 2 - 10, -4], [4, W / 2 + 10]]) box('plain', xa, xb, 0.18, 1.2, zFoot - 1.6, zFoot - 0.4, C('#3e7d3b'));
    if (cfg.clearBefore) box('plain', -W / 2 - cfg.clearBefore, -W / 2 - 10, 0, 1.3, zFoot - 1.6, zFoot - 0.4, C('#3e7d3b'));
  }
  f.mark(0, setback / 2, W + 22, D + setback + 4);
  // the cleared approach: roadside strip from the footpath back to the tower's rear
  if (cfg.clearBefore) f.mark(-W / 2 - cfg.clearBefore / 2, setback / 2, cfg.clearBefore, D + setback);

  // ---- the wide glass block behind it, with an empty billboard lattice
  {
    const w2 = 44, d2 = 28, h2 = 44;
    const spot = f.fit(0, -D / 2 - 8 - d2 / 2, w2 + 2, d2 + 2, [[0, 0], [-6, 0], [0, -6], [-6, -6], [-12, 0], [-12, -10], [-20, -16]]);
    if (spot) {
      const [xc, zc] = spot;
      box('glass', xc - w2 / 2, xc + w2 / 2, 0, h2, zc - d2 / 2, zc + d2 / 2, C('#8ccdb8'), { faces: '+x-x+z-z', tile, uvOff: [3, 0] });
      box('plain', xc - w2 / 2 - 0.3, xc + w2 / 2 + 0.3, h2, h2 + 1.2, zc - d2 / 2 - 0.3, zc + d2 / 2 + 0.3, C('#e2e6ea'));
      box('plain', xc - w2 / 2 - 0.2, xc + w2 / 2 + 0.2, 0, 6.5, zc - d2 / 2 - 0.2, zc + d2 / 2 + 0.2, C('#9aa3ad'), { faces: '+x-x+z-z' });
      // roof-top billboard frame: a steel grid standing on the front edge
      const bw = 30, bh = 12, zf = zc + d2 / 2 - 3;
      const x0 = xc - bw / 2 + 6;
      const truss = C('#7d838c');
      for (let i = 0; i <= 10; i++) box('plain', x0 + (i * bw) / 10 - 0.18, x0 + (i * bw) / 10 + 0.18, h2 + 1.2, h2 + 1.2 + bh, zf - 0.18, zf + 0.18, truss);
      for (let j = 0; j <= 4; j++) box('plain', x0, x0 + bw, h2 + 1.2 + (j * bh) / 4 - 0.15, h2 + 1.2 + (j * bh) / 4 + 0.15, zf - 0.15, zf + 0.15, truss);
      for (let i = 0; i <= 10; i += 2) strut(cb, f, [x0 + (i * bw) / 10, h2 + 1.2, zf - 6], [x0 + (i * bw) / 10, h2 + 1.2 + bh * 0.8, zf], 0.25, truss);
      f.mark(xc, zc, w2 + 2, d2 + 2);
    }
  }
  const [lx, , lz] = f.P(0, 0, 0);
  world.landmarks.push({ name: 'Gateway Tower', x: lx, z: lz });
}

// ---------------------------------------------------------------------------
/**
 * WeWork (DLF Forum): a white shell whose roof sweeps up in a quarter circle
 * from a low glass front on the road to a tall back, lettered on the end the
 * racers drive towards, with a developer's logo on a pillar at its tall corner.
 * Behind it the slanted DLF glass tower with a white fin.
 */
function coworkBuilding(world, cb, cfg) {
  const { track, atlas } = world;
  const side = cfg.side ?? -1;
  const s0 = track.cpS[cfg.at[0]] + cfg.at[1];
  const W = 42; // along the road
  const D = 34; // deep
  const H = 40; // tall back
  const LOW = 10; // glass front on the road
  const setback = cfg.setback ?? 9;
  const site = findSite(world, cb, s0, side, (s) => kerbFor(track, s, side) + setback + D / 2, (f) => f.free(0, 0, W + 6, D + 4));
  if (!site) {
    console.warn('[landmarks] no room for the cowork forum');
    return;
  }
  const { f } = site;
  const { box, P, quad, dir } = f;
  const tile = FACADE_TILE.glass;
  const shell = C('#f1f0ec');
  const seam = C('#d3d4d6');
  // quarter-circle roof profile, back (z = -D/2, y = H) to front (z = D/2, y = LOW)
  const prof = [];
  const N = 18;
  for (let k = 0; k <= N; k++) {
    const phi = (k / N) * (Math.PI / 2);
    prof.push([-D / 2 + D * Math.sin(phi), LOW + (H - LOW) * Math.cos(phi)]);
  }
  const roofY = (z) => {
    const u = Math.min(1, Math.max(0, (z + D / 2) / D));
    return LOW + (H - LOW) * Math.sqrt(1 - u * u);
  };

  // glass podium along the road, dark lobby glass
  box('glass', -W / 2, W / 2, 0, LOW, -D / 2, D / 2, C('#6f8fae'), { faces: '+x-x+z-z', tile });
  box('emissive', -W / 2 + 4, W / 2 - 4, 0.3, 4.2, D / 2, D / 2 + 0.06, C('#ffe2b0').multiplyScalar(0.75), { faces: '+z' });
  // the white sweep: curved roof and the end walls under it
  for (let k = 0; k < N; k++) {
    const [za, ya] = prof[k];
    const [zb, yb] = prof[k + 1];
    const mid = P(0, 0, (za + zb) / 2);
    const b = cb.get(mid[0], mid[2], 'plain');
    // roof strip, outward = up and toward the road
    quad(b, [P(-W / 2, ya, za), P(W / 2, ya, za), P(W / 2, yb, zb), P(-W / 2, yb, zb)], null, shell, dir(0, zb - za, ya - yb));
    for (const sx of [-1, 1]) {
      quad(b, [P((sx * W) / 2, LOW, za), P((sx * W) / 2, LOW, zb), P((sx * W) / 2, yb, zb), P((sx * W) / 2, ya, za)], null, shell, dir(sx, 0, 0));
    }
  }
  box('plain', -W / 2, W / 2, LOW, H, -D / 2, -D / 2 + 0.01, shell, { faces: '-z' });
  // panel seams on the end walls: verticals every 3 m, floor lines every 3.6 m
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 + 0.05);
    const xi = sx * (W / 2 - 0.02);
    const face = sx < 0 ? '-x' : '+x';
    for (let z = -D / 2 + 3; z < D / 2 - 0.5; z += 3) {
      const yTop = roofY(z) - 0.1;
      if (yTop > LOW + 0.5) box('plain', Math.min(x, xi), Math.max(x, xi), LOW, yTop, z - 0.07, z + 0.07, seam, { faces: face });
    }
    for (let y = LOW + 3.6; y < H - 0.5; y += 3.6) {
      const t = (y - LOW) / (H - LOW);
      const zEnd = -D / 2 + D * Math.sqrt(1 - t * t); // where the roof comes down to y
      box('plain', Math.min(x, xi), Math.max(x, xi), y - 0.07, y + 0.07, -D / 2, zEnd - 0.1, seam, { faces: face });
    }
  }
  // lettering on both ends
  {
    const item = atlas.get('cowork');
    const zc = -D / 2 + D * 0.42;
    const yc = LOW + (H - LOW) * 0.52;
    const w = 17;
    for (const facing of [-1, 1]) f.endSign('signCut', item, facing * (W / 2 + 0.12), facing, zc, yc, w, w / item.aspect);
  }
  // logo pillar at the tall back corner, on the end the racers approach
  {
    const x0 = -W / 2 - 0.6, x1 = -W / 2 + 4.8;
    box('plain', x0, x1, 0, H + 5, -D / 2 - 0.6, -D / 2 + 4.8, shell);
    const item = atlas.get('tower_logo');
    f.endSign('signBoard', item, x0 - 0.05, -1, -D / 2 + 2.1, H + 2, 5, 5 / item.aspect);
  }
  f.mark(0, 0, W + 6, D + 4);

  // ---- the slanted DLF glass tower behind WeWork
  {
    const w3 = 34, d3 = 28, h3 = 72, back = 10; // top of the road face sets back
    const spot = f.fit(12, -D / 2 - 14 - d3 / 2, w3 + 4, d3 + 4, [[0, 0], [8, 0], [-8, 0], [0, -10], [14, -10], [-14, -10]]);
    if (spot) {
      const [xc, zc] = spot;
      const slant = (y) => (-back * y) / h3;
      box('glass', xc - w3 / 2, xc + w3 / 2, 0, h3, zc - d3 / 2, zc + d3 / 2, C('#6fa5c8'), { shFront: slant, faces: '+x-x+z-z', tile, uvOff: [5, 0] });
      box('plain', xc - w3 / 2, xc + w3 / 2, h3, h3 + 0.7, zc - d3 / 2, zc + d3 / 2 - back, WHITE);
      // white fin on the incoming front corner, standing proud of the roof
      const fx0 = xc - w3 / 2 - 0.8, fx1 = xc - w3 / 2 + 2.2;
      box('plain', fx0, fx1, 0, h3 + 7, zc + d3 / 2 - 3, zc + d3 / 2 + 0.8, WHITE, { sh: slant });
      const item = atlas.get('tower_logo');
      f.endSign('signBoard', item, fx0 - 0.05, -1, zc + d3 / 2 - 1.1, h3 + 2.5, 3.6, 3.6 / item.aspect, slant);
      // lattice crown
      for (let i = 0; i <= 6; i++) {
        const x = xc - w3 / 2 + (i / 6) * (w3 - 0.4);
        for (const z of [zc - d3 / 2, zc + d3 / 2 - back - 0.4]) box('plain', x, x + 0.4, h3 + 0.7, h3 + 6, z, z + 0.4, WHITE);
      }
      box('plain', xc - w3 / 2, xc + w3 / 2, h3 + 5.6, h3 + 6, zc - d3 / 2, zc + d3 / 2 - back, WHITE, { faces: '+x-x+z-z+y' });
      f.mark(xc, zc, w3 + 4, d3 + 4);
    }
  }
  const [lx, , lz] = f.P(0, 0, 0);
  world.landmarks.push({ name: 'Cowork Forum', x: lx, z: lz });
}

// ---------------------------------------------------------------------------
/**
 * NH-48 toll plaza: a long lit canopy across the service road on slim
 * columns, booths on both kerbs with raised barrier arms and green lane
 * lights, and the plaza name on the fascia facing the racers.
 */
function tollPlaza(world, cb, cfg) {
  const { track, atlas } = world;
  const s0 = track.cpS[cfg.at[0]] + cfg.at[1];
  const fr = track.frameAt(s0);
  if (track.elevated[track.indexAt(s0)]) return;
  // frame on the track centreline; local x along the road, local z = the driver's left
  const f = frame(cb, fr.x, fr.z, fr.tx, fr.tz, fr.tz, -fr.tx);
  const { box } = f;
  const span = CROSS.walkEnd + 0.6; // canopy half width
  const len = 18; // along the road
  const y0 = 7.2;
  const band = C('#1d7a44');
  // canopy slab, lit soffit, fascia band
  box('plain', -len / 2, len / 2, y0, y0 + 1.1, -span, span, C('#ecebe6'));
  world.clear.markRect(fr.x, fr.z, span * 2 + 0.6, len + 0.6, fr.heading, y0 - 0.1, y0 + 1.2);
  box('plain', -len / 2 - 0.2, len / 2 + 0.2, y0 + 0.25, y0 + 0.9, -span - 0.2, span + 0.2, band, { faces: '+x-x+z-z' });
  for (const lx of [-6, -2, 2, 6]) box('emissive', lx - 0.4, lx + 0.4, y0 - 0.06, y0, -span + 1, span - 1, C('#fff4dc').multiplyScalar(1.5), { faces: '-y' });
  // columns on the footpaths
  for (const lz of [-(CROSS.walkEnd - 1.4), CROSS.walkEnd - 1.4]) {
    for (const lx of [-len / 2 + 1.5, len / 2 - 1.5]) box('plain', lx - 0.45, lx + 0.45, 0.22, y0, lz - 0.45, lz + 0.45, C('#d8d4cc'));
  }
  // booths + barrier arms + lane lights on both kerbs
  for (const sz of [-1, 1]) {
    const lz = sz * (CROSS.HW + 1.3);
    box('plain', -2.2, 2.2, 0.22, 2.9, lz - 0.9, lz + 0.9, C('#f2c14e'));
    box('glass', -2.0, 2.0, 1.2, 2.6, lz - 0.92, lz + 0.92, C('#9ecfe8'), { faces: '+x-x+z-z', tile: [4, 3.6] });
    box('plain', -2.4, 2.4, 2.9, 3.2, lz - 1.1, lz + 1.1, band);
    // boom raised: race day
    box('plain', -2.6, -2.35, 1.0, 5.2, lz - sz * 0.9 - 0.08, lz - sz * 0.9 + 0.08, C('#e53935'));
    box('emissive', -0.3, 0.3, 3.4, 4.0, lz - 0.3, lz + 0.3, C('#35ff7a').multiplyScalar(2));
  }
  // plaza name on the fascia, both faces
  const item = atlas.get('toll_name');
  for (const facing of [-1, 1]) {
    const [px, , pz] = f.P(facing * (len / 2 + 0.25), 0, 0);
    const ry = Math.atan2(fr.tx * facing, fr.tz * facing);
    const w = span * 1.6;
    addSignQuad(cb.get(px, pz, 'signBoard'), item, px, y0 + 0.57, pz, w, w / item.aspect, ry);
  }
  world.landmarks.push({ name: 'Toll plaza', x: fr.x, z: fr.z });
}

// ---------------------------------------------------------------------------
/**
 * IGI Airport air traffic control tower, standing over the green belt on
 * the Mahipalpur track: a tapering shaft, a flared cab with a band of glass
 * and a mast with a red warning light.
 */
function controlTower(world, cb, cfg) {
  const { track } = world;
  const s0 = track.cpS[cfg.at[0]] + cfg.at[1];
  const fr = track.frameAt(s0);
  const side = cfg.side ?? -1;
  let x = fr.x + fr.rx * side * (cfg.dist ?? 150);
  let z = fr.z + fr.rz * side * (cfg.dist ?? 150);
  if (!world.occ.rectFree(x, z, 28, 22, 0, 1)) {
    x += fr.rx * side * 40;
    z += fr.rz * side * 40;
  }
  const b = cb.get(x, z, 'plain');
  const at = (y) => new THREE.Matrix4().makeTranslation(x, y, z);
  const H = 92;
  b.addGeometry(new THREE.CylinderGeometry(3.2, 4.6, H, 20), at(H / 2), C('#e6e1d8'));
  b.addGeometry(new THREE.CylinderGeometry(9, 5, 1.6, 16), at(H + 0.8), C('#d9d6cf'));
  b.addGeometry(new THREE.CylinderGeometry(6.2, 9, 4, 24), at(H + 3.6), C('#e9e6df'));
  cb.get(x, z, 'glass').addGeometry(new THREE.CylinderGeometry(8.4, 7.2, 5.4, 24, 1, true), at(H + 8.3), C('#7fd6ff'), [7, 1.5], [0, 0]);
  b.addGeometry(new THREE.CylinderGeometry(9.2, 8.4, 1.2, 24), at(H + 11.6), C('#f0ede6'));
  b.addGeometry(new THREE.CylinderGeometry(4, 8.5, 3, 24), at(H + 13.7), C('#d9d6cf'));
  b.addGeometry(new THREE.CylinderGeometry(0.3, 0.45, 10, 8), at(H + 20), C('#9aa0aa'));
  cb.get(x, z, 'emissive').addGeometry(new THREE.SphereGeometry(0.7, 10, 8), at(H + 25.4), C('#ff2a1a').multiplyScalar(3));
  b.addGeometry(new THREE.BoxGeometry(24, 8, 18), at(4), C('#d8d2c8'));
  world.occ.markRect(x, z, 28, 22, 0, 3);
  world.landmarks.push({ name: 'IGI control tower', x, z });
}
