import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { mulberry32 } from './textures.js';
import { CROSS } from '../track/roadMesh.js';
import { paintWorld, RAMP_SOFT } from './materials.js';

/**
 * Doom City (layout.env.doom: the track doom, World 1 of the Doomsday event;
 * the user's reference art in Racing Game/DoomsDay): a city already fallen.
 *
 *  - Dr. D's citadel on its rock in the middle of the lap: a curtain wall with
 *    round towers, a gothic keep of spires and lancets lit green from inside,
 *    a green beam from its needle up into the storm's eye (the vortex);
 *  - the Iron Gate across the road at the start straight: two towers, a
 *    pointed arch, the portcullis raised over the road, the crown banners;
 *  - the Clock Tower in the hairpin: its four faces show the race's clock
 *    (world.doomClock, set by race/Boss.js);
 *  - ruined towers all round, gutted to their frames, broken off at the top,
 *    burning (world.fireSpots: Game puts the flames on the nearest);
 *  - green light coming up through cracks in the road, rubble heaps,
 *    searchlights sweeping, meteors coming down;
 *  - the easter eggs: highway boards to NH 616 and NH 828, a ring of empty
 *    chairs under the clock, our own crown crest on every banner.
 *
 * Everything is ours (no film's logo or lettering). Removed with the event:
 * see race/doomsday.js.
 */
export function buildDoomCity(world) {
  const { track } = world;
  const cb = new ChunkedBuilder(200);
  const group = new THREE.Group();
  group.name = 'doomCity';
  const ctx = { world, track, cb, group, lite: !!world.lite, update: [], fires: [], rnd: mulberry32(1218) };
  world.animated.push({ update: (dt, t, camera) => ctx.update.forEach((f) => f(dt, t, camera)) });
  ctx.banner = bannerMaterial();
  ctx.marks = track.layout.marks;

  citadel(ctx);
  ironGate(ctx);
  clockTower(ctx);
  ruins(ctx);
  roadCracks(ctx);
  rubble(ctx);
  highwayBoards(ctx);
  searchlights(ctx);
  vortex(ctx);
  meteors(ctx);

  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const crack = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const crackDark = new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const ruinMat = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, map: ruinFacadeTexture(), vertexColors: true }), { paint: 0.7, grime: 1 });
  ruinMat.userData.ruin = true; // (the high-quality build's cracked concrete on it: World._eventSurfaces)
  cb.build(
    group,
    { plain: world.mats.plain, ruin: ruinMat, glow, crack, crackDark, banner: ctx.banner },
    new Set(['plain', 'ruin'])
  );
  group.traverse((o) => {
    if (o.isMesh && (o.material === crack || o.material === crackDark)) o.receiveShadow = false;
    if (o.isMesh && o.material === ctx.banner) o.castShadow = true;
  });
  world.fireSpots = ctx.fires;
  return group;
}

// ------------------------------------------------------------------ palette

const C = (h) => new THREE.Color(h);
const ROCK = C('#2a2e2b');
const ROCK_L = C('#3a3f3a');
const STONE = C('#4d5d53'); // the citadel: a dark green-grey stone
const STONE_D = C('#36443c');
const STONE_L = C('#66796c');
const SLATE = C('#1c2621'); // its roofs and spires
const IRON = C('#202326');
const GOLD = C('#a8823a');
const GREEN = new THREE.Color(0.32, 1.9, 0.62); // lit from inside: > 1 feeds the bloom
const GREEN_D = new THREE.Color(0.12, 0.75, 0.26);
const FIRE = new THREE.Color(2.4, 0.95, 0.28);
const RUIN = ['#8a8c86', '#7a7d78', '#8f8c82', '#6f726e', '#85867c', '#8d887a', '#767a7e'].map(C);
const SOOT = C('#22231f');
const CORE = C('#141513');

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _proj = {};

/** m from the road's centre line (the nearest point on the lap). */
const roadDist = (track, x, z) => Math.abs(track.project(x, z, -1, _proj).d);

/** Unit shapes, placed by matrix. */
const UNIT = {
  box: new THREE.BoxGeometry(1, 1, 1),
  oct: new THREE.CylinderGeometry(1, 1, 1, 8),
  cone8: new THREE.ConeGeometry(1, 1, 8),
  cone4: new THREE.ConeGeometry(1, 1, 4),
  cone6: new THREE.ConeGeometry(1, 1, 6),
};
UNIT.cone4.rotateY(Math.PI / 4); // (a square spire, its faces square to the tower's)

/** A unit shape at (x, y, z) (its centre), scaled (sx, sy, sz), turned by (rx, ry, rz). */
function put(b, geo, x, y, z, sx, sy, sz, color, ry = 0, rx = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
  b.addGeometry(geo, _m, color);
}

/** A frame in a placed thing's own axes: local (lx, lz) → world, turned ry. */
function frame(x, z, ry) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return { x, z, ry, at: (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c] };
}

// ------------------------------------------------------------------ banner

/** Our own crest: a gold five-point crown over a ring, on the house green. */
export function bannerMaterial() {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 256;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#0e3a22');
  grad.addColorStop(1, '#0a2817');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 256);
  // (the swallow-tail hem cut out: alphaTest)
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  g.moveTo(0, 256);
  g.lineTo(64, 214);
  g.lineTo(128, 256);
  g.fill();
  g.globalCompositeOperation = 'source-over';
  g.strokeStyle = '#b8903f';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(8, 6);
  g.lineTo(8, 236);
  g.lineTo(64, 200);
  g.lineTo(120, 236);
  g.lineTo(120, 6);
  g.stroke();
  // the crown
  g.fillStyle = '#c9a24c';
  g.beginPath();
  g.moveTo(30, 96);
  g.lineTo(30, 52);
  g.lineTo(44, 72);
  g.lineTo(54, 44);
  g.lineTo(64, 66);
  g.lineTo(74, 44);
  g.lineTo(84, 72);
  g.lineTo(98, 52);
  g.lineTo(98, 96);
  g.closePath();
  g.fill();
  g.fillRect(28, 98, 72, 9);
  // the ring under it, a green stone in it
  g.lineWidth = 7;
  g.strokeStyle = '#c9a24c';
  g.beginPath();
  g.arc(64, 146, 24, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#3fe08a';
  g.beginPath();
  g.arc(64, 146, 9, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide, alphaTest: 0.5 });
}

/** A banner w × h hanging from (x, z) at yTop, facing ry (both faces carry the crest). */
function banner(ctx, x, z, yTop, w, h, ry) {
  ctx.cb.get(x, z, 'banner').box(x, yTop - h / 2, z, w, h, 0.04, ry, C('#ffffff'), { uv: 'unit', faces: '+z-z' });
  // (its pole across the top)
  ctx.cb.get(x, z, 'plain').box(x, yTop + 0.08, z, w + 0.5, 0.14, 0.14, ry, IRON);
}

// ------------------------------------------------------------------ the citadel

function citadel(ctx) {
  const { track, cb, rnd } = ctx;
  // (in the middle of the lap, where the road keeps furthest off: every leg sees it over the
  // ruins; its front to the viaduct, the climb that runs at it as in the reference)
  const X = -128;
  const Z = 30;
  const toward = track.frameAt(track.cpS[ctx.marks.viaduct], {});
  const ry = Math.atan2(toward.x - X, toward.z - Z);
  const F = frame(X, Z, ry);
  ctx.citadelAt = { x: X, z: Z };
  const reach = roadDist(track, X, Z);
  const b = cb.get(X, Z, 'plain');
  const g = cb.get(X, Z, 'glow');
  const box = (lx, y, lz, sx, sy, sz, col, lry = 0) => {
    const [x, z] = F.at(lx, lz);
    b.box(x, y, z, sx, sy, sz, ry + lry, col);
  };
  const glowBox = (lx, y, lz, sx, sy, sz, col = GREEN, lry = 0) => {
    const [x, z] = F.at(lx, lz);
    g.box(x, y, z, sx, sy, sz, ry + lry, col);
  };
  const shape = (geo, lx, y, lz, sx, sy, sz, col, lry = 0, rx = 0, rz = 0) => {
    const [x, z] = F.at(lx, lz);
    put(b, geo, x, y, z, sx, sy, sz, col, ry + lry, rx, rz);
  };

  // the rock it stands on: a broken mound, 10 m up
  const R = Math.min(84, reach - 24);
  const HILL = 10;
  {
    const geo = new THREE.CylinderGeometry(R * 0.84, R, HILL, 18, 2);
    const pos = geo.attributes.position;
    // (by where a vertex is, not its order: the caps' copies of the side's rim move with it)
    const jit = (x, y, z, k) => {
      const v = Math.sin(Math.round(x * 10) * 12.9898 + Math.round(y * 10) * 78.233 + Math.round(z * 10) * 37.719 + k) * 43758.5453;
      return v - Math.floor(v) - 0.5;
    };
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (y < -HILL / 2 + 0.01) continue; // (its foot stays on the ground)
      const k = 1 + jit(x, y, z, 1) * 0.14;
      pos.setX(i, x * k);
      pos.setZ(i, z * k);
      pos.setY(i, y + (y > HILL / 2 - 0.01 && Math.hypot(x, z) < R * 0.6 ? 0 : jit(x, y, z, 2) * 1.6));
    }
    geo.computeVertexNormals();
    _m.compose(_p.set(X, HILL / 2, Z), _q.identity(), _s.set(1, 1, 1));
    b.addGeometry(geo, _m, ROCK);
    // (boulders broken off round its foot)
    for (let k = 0; k < 26; k++) {
      const a = rnd() * Math.PI * 2;
      const r = R * (0.9 + rnd() * 0.18);
      const s = 2.5 + rnd() * 5;
      put(b, UNIT.box, X + Math.cos(a) * r, s * 0.3, Z + Math.sin(a) * r, s, s * 0.8, s * 1.2, rnd() < 0.5 ? ROCK : ROCK_L, rnd() * 3, rnd() * 0.6, rnd() * 0.6);
    }
    // the causeway up to the gate, cut into the rock
    const z0 = R * 0.84 - 2;
    const z1 = R + 4;
    const len = Math.hypot(z1 - z0, HILL);
    shape(UNIT.box, 0, HILL / 2 - 0.6, (z0 + z1) / 2, 12, 1.6, len, ROCK_L, 0, Math.atan2(HILL, z1 - z0));
  }
  ctx.world.occ.markCircle(X, Z, R + 6);
  const Y = HILL;

  // the curtain wall, a round tower at each corner and halfway along each side
  const WX = 46;
  const WZ = 38;
  const WALL_H = 15;
  const WT = 3.6;
  const wallRun = (x0, z0, x1, z1, gate = 0) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const a = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2;
    const seg = (u0, u1) => {
      if (u1 - u0 < 0.5) return;
      const um = (u0 + u1) / 2;
      const lx = x0 + ((x1 - x0) * um) / len;
      const lz = z0 + ((z1 - z0) * um) / len;
      box(lx, Y + WALL_H / 2, lz, u1 - u0, WALL_H, WT, STONE, a);
      // (a darker plinth course, a cornice)
      box(lx, Y + 1.2, lz, u1 - u0, 2.4, WT + 0.6, STONE_D, a);
      box(lx, Y + WALL_H - 0.4, lz, u1 - u0, 0.8, WT + 0.8, STONE_L, a);
      // the merlons
      for (let u = u0 + 1.2; u < u1 - 0.8; u += 3) {
        const mx = x0 + ((x1 - x0) * u) / len;
        const mz = z0 + ((z1 - z0) * u) / len;
        box(mx, Y + WALL_H + 1, mz, 1.6, 2, WT + 0.4, STONE, a);
      }
    };
    if (!gate) seg(0, len);
    else {
      seg(0, len / 2 - gate / 2);
      seg(len / 2 + gate / 2, len);
    }
  };
  wallRun(-WX, WZ, WX, WZ, 12); // the front, the gate in it
  wallRun(WX, -WZ, -WX, -WZ);
  wallRun(-WX, -WZ, -WX, WZ);
  wallRun(WX, WZ, WX, -WZ);
  const roundTower = (lx, lz, r, h, roofH) => {
    shape(UNIT.oct, lx, Y + h / 2, lz, r, h, r, STONE);
    shape(UNIT.oct, lx, Y + h + 1, lz, r + 0.9, 2, r + 0.9, STONE_L); // (the machicolation)
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      shape(UNIT.box, lx + Math.cos(a) * (r + 0.5), Y + h + 2.9, lz + Math.sin(a) * (r + 0.5), 1.6, 1.8, 1, STONE, -a + Math.PI / 2);
    }
    shape(UNIT.cone8, lx, Y + h + 2 + roofH / 2, lz, r + 0.6, roofH, r + 0.6, SLATE);
    // (arrow slits lit green, two tiers)
    for (let t = 0; t < 2; t++) {
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + t * 0.6;
        const [x, z] = F.at(lx + Math.cos(a) * (r - 0.05), lz + Math.sin(a) * (r - 0.05));
        g.box(x, Y + h * (0.45 + t * 0.3), z, 0.5, 2.6, 0.4, ry - a + Math.PI / 2, GREEN_D);
      }
    }
  };
  ctx.lampAt = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    roundTower(sx * WX, sz * WZ, 6.5, 26, 15);
    const [x, z] = F.at(sx * (WX + 4), sz * (WZ + 4));
    ctx.lampAt.push([x, Y + 27, z]);
  }
  for (const [lx, lz] of [[0, -WZ], [-WX, 0], [WX, 0]]) roundTower(lx, lz, 4.5, 21, 11);

  // the gatehouse: two towers, a pointed arch lit green from inside (the way in is a portal)
  for (const s of [-1, 1]) {
    box(s * 9.5, Y + 12, WZ + 1, 7, 24, 8, STONE);
    box(s * 9.5, Y + 24.6, WZ + 1, 8, 1.2, 9, STONE_L);
    shape(UNIT.cone4, s * 9.5, Y + 25.2 + 6, WZ + 1, 5.8, 12, 5.8, SLATE);
  }
  box(0, Y + 18, WZ + 1, 12, 8, 8, STONE);
  // (the arch's glow, and its pointed head: two leaning slabs)
  glowBox(0, Y + 6.5, WZ + 0.6, 11.4, 13, 0.6, GREEN);
  for (const s of [-1, 1]) shape(UNIT.box, s * 2.9, Y + 13.2, WZ + 1.9, 6.6, 1.1, 1.2, STONE_D, 0, 0, -s * 0.62);
  banner(ctx, ...F.at(-9.5, WZ + 5.1), Y + 21, 3.2, 10, ry);
  banner(ctx, ...F.at(9.5, WZ + 5.1), Y + 21, 3.2, 10, ry);

  // the keep: a cathedral of a castle, its two front towers either side of a great window
  const KX = 22;
  const KZ = 16;
  const KZ0 = -6; // (set back in the court)
  const KH = 52;
  box(0, Y + KH / 2, KZ0, KX * 2, KH, KZ * 2, STONE);
  box(0, Y + KH - 0.6, KZ0, KX * 2 + 1.2, 1.4, KZ * 2 + 1.2, STONE_L);
  // (a pitched roof over it)
  shape(UNIT.cone4, 0, Y + KH + 6, KZ0, KX * 1.25, 12, KZ * 1.25, SLATE, 0);
  // the upper stage and the needle
  box(0, Y + KH + 13, KZ0 - 2, 22, 26, 18, STONE);
  box(0, Y + KH + 25.6, KZ0 - 2, 23.2, 1.2, 19.2, STONE_L);
  shape(UNIT.oct, 0, Y + KH + 34, KZ0 - 2, 6, 16, 6, STONE);
  shape(UNIT.oct, 0, Y + KH + 42.6, KZ0 - 2, 6.8, 1.2, 6.8, STONE_L);
  const TIP = Y + KH + 43 + 48;
  shape(UNIT.cone8, 0, Y + KH + 43 + 24, KZ0 - 2, 6.4, 48, 6.4, SLATE);
  ctx.spireTip = { x: F.at(0, KZ0 - 2)[0], y: TIP, z: F.at(0, KZ0 - 2)[1] };
  // (the needle's lit ring and slits)
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const [x, z] = F.at(Math.cos(a) * 6.05, KZ0 - 2 + Math.sin(a) * 6.05);
    g.box(x, Y + KH + 34, z, 0.8, 7, 0.3, ry - a + Math.PI / 2, GREEN);
  }
  // the front towers
  for (const s of [-1, 1]) {
    const lx = s * 15;
    const lz = KZ0 + KZ + 3;
    box(lx, Y + 40, lz, 9, 80, 9, STONE);
    box(lx, Y + 80.6, lz, 10, 1.4, 10, STONE_L);
    shape(UNIT.cone4, lx, Y + 81.3 + 20, lz, 7, 40, 7, SLATE);
    // (their pinnacles)
    for (const [px, pz] of [[-4.2, -4.2], [4.2, -4.2], [-4.2, 4.2], [4.2, 4.2]]) {
      shape(UNIT.box, lx + px, Y + 83, lz + pz, 1.1, 4.4, 1.1, STONE_L);
      shape(UNIT.cone4, lx + px, Y + 87.4, lz + pz, 0.8, 4.4, 0.8, SLATE);
    }
    // lancets up the front and the sides, lit
    for (let t = 0; t < 5; t++) {
      glowBox(lx, Y + 14 + t * 14, lz + 4.55, 1.6, 8, 0.3, t >= 3 ? GREEN : GREEN_D);
      glowBox(lx + s * 4.55, Y + 14 + t * 14, lz, 0.3, 8, 1.6, GREEN_D);
    }
  }
  // the great window between them, and the rose over it
  glowBox(0, Y + 20, KZ0 + KZ + 0.35, 10, 24, 0.5, GREEN);
  for (let k = 0; k < 3; k++) box(-3.4 + k * 3.4, Y + 20, KZ0 + KZ + 0.7, 0.6, 24, 0.6, STONE_D); // (its mullions)
  box(0, Y + 33, KZ0 + KZ + 0.7, 11, 1.2, 0.8, STONE_D);
  shape(UNIT.oct, 0, Y + 38, KZ0 + KZ + 0.4, 4, 0.5, 4, GREEN, 0, Math.PI / 2);
  // the corner turrets
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const lx = sx * (KX + 0.5);
    const lz = KZ0 + sz * (KZ + 0.5);
    shape(UNIT.oct, lx, Y + 30, lz, 2.6, 60, 2.6, STONE_D);
    shape(UNIT.cone8, lx, Y + 60 + 8, lz, 3, 16, 3, SLATE);
  }
  // lancets down both sides, two tiers, and the buttresses flying out between them
  for (const s of [-1, 1]) {
    for (let k = -2; k <= 2; k++) {
      const lz = KZ0 + k * 6;
      for (let t = 0; t < 3; t++) glowBox(s * (KX + 0.2), Y + 10 + t * 14, lz, 0.4, 8, 1.6, t === 2 ? GREEN : GREEN_D);
      if (k === 2) continue;
      // (the pier, and the flying arm up to the keep's wall)
      const pz = lz + 3;
      box(s * (KX + 9), Y + 12, pz, 2.6, 24, 2.6, STONE_D);
      shape(UNIT.cone4, s * (KX + 9), Y + 26, pz, 1.8, 4, 1.8, SLATE);
      shape(UNIT.box, s * (KX + 4.6), Y + 28, pz, 9.6, 1.6, 1.6, STONE_D, 0, 0, s * -0.55);
    }
  }
  // (the court's flags: the crest hung down the keep's flanks)
  for (const s of [-1, 1]) banner(ctx, ...F.at(s * 15, KZ0 + KZ + 7.65), Y + 54, 4, 14, ry);

  // its glow: green light pooled on the court (a self-lit disc, faint)
  glowBox(0, Y + 0.05, KZ0 + KZ + 10, 30, 0.1, 12, new THREE.Color(0.05, 0.3, 0.12));
  ctx.citadelR = R;
}

// ------------------------------------------------------------------ the Iron Gate

function ironGate(ctx) {
  const { track, cb } = ctx;
  const s = track.cpS[ctx.marks.gate];
  const f = track.frameAt(s, {});
  const y0 = f.y;
  const ry = f.heading; // (its local z along the road: its faces to the oncoming autos are ±z)
  const F = frame(f.x, f.z, ry); // local x across the road, local z along it
  // (the towers stand clear of the footpaths)
  const D = CROSS.walkEnd + 5.6;
  const b = cb.get(f.x, f.z, 'plain');
  const g = cb.get(f.x, f.z, 'glow');
  const box = (lx, y, lz, sx, sy, sz, col, rz = 0) => {
    const [x, z] = F.at(lx, lz);
    if (rz) put(b, UNIT.box, x, y0 + y, z, sx, sy, sz, col, ry, 0, rz);
    else b.box(x, y0 + y, z, sx, sy, sz, ry, col);
  };
  // the towers (local x: across the road; local z: along it)
  for (const side of [-1, 1]) {
    const lx = side * D;
    box(lx, 12, 0, 10, 24, 10, STONE);
    box(lx, 1.4, 0, 11, 2.8, 11, STONE_D);
    box(lx, 24.5, 0, 11.2, 1.2, 11.2, STONE_L);
    for (const [mx, mz] of [[-4.4, -4.4], [0, -4.4], [4.4, -4.4], [-4.4, 4.4], [0, 4.4], [4.4, 4.4], [-4.4, 0], [4.4, 0]]) box(lx + mx, 26.1, mz, 1.8, 2, 1.8, STONE);
    const [tx, tz] = F.at(lx, 0);
    put(b, UNIT.cone4, tx, y0 + 25.1 + 7, tz, 7.2, 14, 7.2, SLATE, ry);
    // (green slits up the faces the road sees, a brazier burning on each side of the top)
    for (const fz of [-1, 1]) {
      for (let t = 0; t < 3; t++) {
        const [x, z] = F.at(lx, fz * 5.05);
        g.box(x, y0 + 6 + t * 6, z, 0.6, 2.8, 0.2, ry, GREEN_D);
      }
      const [bx, bz] = F.at(lx - side * 4, fz * 4);
      ctx.fires.push({ x: bx, y: y0 + 27.4, z: bz, k: 0.7, size: 1.6 });
      put(b, UNIT.oct, bx, y0 + 26.9, bz, 0.9, 1, 0.9, IRON);
    }
    // the crest down each tower, to the oncoming road
    for (const fz of [-1, 1]) {
      const [x, z] = F.at(lx, fz * 5.4);
      banner(ctx, x, z, y0 + 21.5, 3.4, 11, ry);
    }
  }
  // the span over the road, and the pointed arch under it
  const inner = D - 5;
  box(0, 19.5, 0, 2 * inner + 0.4, 5, 8, STONE);
  box(0, 22.4, 0, 2 * inner + 0.8, 0.9, 8.8, STONE_L);
  for (let u = -inner + 1.5; u < inner - 1; u += 3) box(u, 23.8, 0, 1.6, 1.9, 8.4, STONE);
  const APEX = 15.4;
  const FOOT = 9.6;
  for (const side of [-1, 1]) {
    // (each leaning slab from the tower's face up to the crown)
    const dx = inner;
    const dy = APEX - FOOT;
    const len = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx) * -side;
    box((side * inner) / 2, (FOOT + APEX) / 2, 0, len + 0.8, 1.6, 7.6, STONE_D, ang);
    // (the spandrel filled in above it)
    box(side * inner * 0.62, APEX + 1, 0, inner * 0.8, 4.4, 7.4, STONE);
  }
  // the portcullis, raised: iron bars down to spikes, hung in the arch
  const under = (u) => FOOT + (APEX - FOOT) * (1 - Math.abs(u) / inner) - 0.9;
  for (let u = -inner + 1.2; u <= inner - 1.2; u += 1.1) {
    const top = under(u);
    const bot = Math.max(top - 3, 7.6);
    if (top - bot < 0.6) continue;
    box(u, (top + bot) / 2, 0, 0.18, top - bot, 0.18, IRON);
    const [x, z] = F.at(u, 0);
    put(b, UNIT.cone4, x, y0 + bot - 0.35, z, 0.16, 0.7, 0.16, IRON, 0, Math.PI);
  }
  for (const h of [0.6, 1.8]) {
    const top = under(0) - h;
    box(0, top, 0, 2 * inner * 0.85, 0.16, 0.16, IRON);
  }
  // (the crown banners hung from the span over the road, both faces)
  for (const fz of [-1, 1]) {
    for (const u of [-4.2, 4.2]) {
      const [x, z] = F.at(u, fz * 4.25);
      banner(ctx, x, z, y0 + 21.6, 2.6, 6, ry);
    }
  }
  ctx.world.occ.markCircle(f.x, f.z, D + 7);
}

// ------------------------------------------------------------------ the Clock Tower

/** The race's clock on the tower's four faces (race/Boss.js sets it). */
class DoomClock {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = 256;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.left = 180;
    this.shown = null;
    this.draw();
  }

  set(seconds) {
    this.left = Math.max(0, seconds);
  }

  draw() {
    const sec = Math.ceil(this.left);
    if (sec === this.shown) return;
    this.shown = sec;
    const g = this.canvas.getContext('2d');
    g.clearRect(0, 0, 256, 256);
    g.fillStyle = '#071009';
    g.beginPath();
    g.arc(128, 128, 124, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#b8903f';
    g.lineWidth = 8;
    g.stroke();
    g.strokeStyle = '#3cf08a';
    g.lineWidth = 3;
    for (let k = 0; k < 60; k++) {
      const a = (k / 60) * Math.PI * 2;
      const r0 = k % 5 === 0 ? 96 : 106;
      g.beginPath();
      g.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0);
      g.lineTo(128 + Math.cos(a) * 114, 128 + Math.sin(a) * 114);
      g.stroke();
    }
    // (what's left of the minute, a green arc running down)
    const part = (this.left % 60) / 60;
    g.strokeStyle = this.left <= 30 ? '#ff5a3c' : '#3cf08a';
    g.lineWidth = 7;
    g.beginPath();
    g.arc(128, 128, 86, -Math.PI / 2, -Math.PI / 2 + part * Math.PI * 2);
    g.stroke();
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    g.fillStyle = this.left <= 30 ? '#ff7a5a' : '#7dffb4';
    g.font = 'bold 64px "Barlow Condensed", Impact, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`${m}:${String(s).padStart(2, '0')}`, 128, 134);
    g.font = 'bold 18px "Barlow Condensed", Impact, sans-serif';
    g.fillStyle = '#c9a24c';
    g.fillText('DOOMSDAY', 128, 84);
    this.tex.needsUpdate = true;
  }
}

function clockTower(ctx) {
  const { track, cb, world } = ctx;
  // (inside the hairpin: the spot furthest from the road there)
  const m = ctx.marks;
  const pts = [m.down, m.clockIn, m.clock, m.clockOut].map((cp) => track.frameAt(track.cpS[cp], {}));
  let cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
  let cz = pts.reduce((a, p) => a + p.z, 0) / pts.length;
  let best = -1;
  for (let dx = -40; dx <= 40; dx += 4) {
    for (let dz = -40; dz <= 40; dz += 4) {
      const d = roadDist(track, cx + dx, cz + dz);
      if (d > best && Math.hypot(dx, dz) < 45) {
        best = d;
        ctx._ct = [cx + dx, cz + dz];
      }
    }
  }
  [cx, cz] = ctx._ct;
  // (its faces square to the way the autos come down the gorge at it)
  const ry = track.frameAt(track.cpS[m.down], {}).heading;
  const b = cb.get(cx, cz, 'plain');
  const g = cb.get(cx, cz, 'glow');
  b.box(cx, 1.5, cz, 15, 3, 15, ry, STONE_D);
  b.box(cx, 3 + 18.5, cz, 10, 37, 10, ry, STONE);
  const F = frame(cx, cz, ry);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const [x, z] = F.at(sx * 5.1, sz * 5.1);
    b.box(x, 3 + 22, z, 1.4, 44, 1.4, ry, STONE_L);
    put(b, UNIT.cone4, x, 47 + 15 + 4, z, 1, 8, 1, SLATE, ry);
    b.box(x, 47 + 15 - 4, z, 1.4, 8, 1.4, ry, STONE_L);
  }
  // lancets up its faces
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const [x, z] = F.at(Math.sin(a) * 5.05, Math.cos(a) * 5.05);
    for (let t = 0; t < 3; t++) g.box(x, 10 + t * 9, z, 1.3, 5, 0.2, ry + a, GREEN_D);
  }
  // the clock stage, its four faces, the belfry and the spire
  b.box(cx, 40 + 6, cz, 12.4, 12, 12.4, ry, STONE);
  b.box(cx, 52.4, cz, 13.4, 0.8, 13.4, ry, STONE_L);
  b.box(cx, 39.6, cz, 13.4, 0.8, 13.4, ry, STONE_L);
  b.box(cx, 52.8 + 4, cz, 9, 8, 9, ry, STONE);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const [x, z] = F.at(Math.sin(a) * 4.55, Math.cos(a) * 4.55);
    g.box(x, 56.8, z, 3, 5.4, 0.2, ry + a, GREEN);
  }
  put(b, UNIT.cone4, cx, 60.8 + 13, cz, 7, 26, 7, SLATE, ry);
  const clock = (world.doomClock = new DoomClock());
  const faces = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ map: clock.tex, transparent: true, toneMapped: false });
  const geo = new THREE.CircleGeometry(4.6, 40);
  for (let k = 0; k < 4; k++) {
    const a = ry + (k * Math.PI) / 2;
    const face = new THREE.Mesh(geo, mat);
    face.position.set(cx + Math.sin(a) * 6.25, 46, cz + Math.cos(a) * 6.25);
    face.rotation.y = a;
    faces.add(face);
  }
  ctx.group.add(faces);
  ctx.update.push(() => clock.draw());
  world.occ.markCircle(cx, cz, 10);

  // the easter egg: a ring of empty chairs on a round of paving at its foot
  const [ex, ez] = F.at(0, 13);
  if (roadDist(track, ex, ez) > CROSS.walkEnd + 7) {
    const pb = cb.get(ex, ez, 'plain');
    put(pb, new THREE.CylinderGeometry(1, 1, 1, 28), ex, 0.06, ez, 6.2, 0.12, 6.2, C('#5a5c58'));
    const WOOD = C('#5b3d26');
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const x = ex + Math.cos(a) * 4.4;
      const z = ez + Math.sin(a) * 4.4;
      const face = Math.atan2(ex - x, ez - z); // (each one turned to the middle)
      const c = Math.cos(face);
      const s = Math.sin(face);
      const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
      pb.box(x, 0.47, z, 0.5, 0.06, 0.48, face, WOOD);
      const [bx, bz] = at(0, -0.22);
      pb.box(bx, 0.82, bz, 0.5, 0.56, 0.05, face, WOOD);
      for (const [lx, lz] of [[-0.21, -0.2], [0.21, -0.2], [-0.21, 0.2], [0.21, 0.2]]) {
        const [lx2, lz2] = at(lx, lz);
        pb.box(lx2, 0.22, lz2, 0.05, 0.44, 0.05, face, WOOD);
      }
    }
    world.occ.markCircle(ex, ez, 7);
  }
}

// ------------------------------------------------------------------ the ruins

function ruins(ctx) {
  const { track, world, rnd } = ctx;
  const B = track.layout.cityBounds;
  const step = ctx.lite ? 52 : 40;
  const spots = [];
  for (let x = B.minX + 20; x < B.maxX - 20; x += step) {
    for (let z = B.minZ + 20; z < B.maxZ - 20; z += step) {
      spots.push([x + (rnd() - 0.5) * step * 0.5, z + (rnd() - 0.5) * step * 0.5]);
    }
  }
  const cit = ctx.citadelAt;
  let n = 0;
  for (const [x, z] of spots) {
    const w = 13 + rnd() * 12;
    const d = 11 + rnd() * 10;
    const half = Math.hypot(w, d) / 2;
    const ry = rnd() * Math.PI;
    if (Math.hypot(x - cit.x, z - cit.z) < ctx.citadelR + half + 6) continue;
    const near = roadDist(track, x, z) - half;
    if (near < 17) continue;
    if (!world.occ.rectFree(x, z, w, d, ry, 2)) continue;
    // (taller the further off: the near ones low and broken, a skyline of gutted towers behind)
    const floors = Math.round(Math.min(22, 4 + rnd() * 6 + Math.max(0, near - 20) * 0.09 * (0.5 + rnd())));
    ruin(ctx, x, z, w, d, ry, floors, (n + 1) * 7919);
    world.occ.markRect(x, z, w + 2, d + 2, ry);
    n++;
  }
  ctx.ruinCount = n;
}

/**
 * One gutted tower: its walls still up in places, a dark hole where every
 * window was (the facade texture), blown out to the frame in others, broken
 * off on a slant at the top: the floors and columns standing out of it, rebar
 * sticking out of the stumps, a slab hanging; black inside; now and then a
 * floor on fire.
 */
function ruin(ctx, x, z, w, d, ry, floors, seed) {
  const r = mulberry32(seed);
  const b = ctx.cb.get(x, z, 'plain');
  const wb = ctx.cb.get(x, z, 'ruin');
  const F = frame(x, z, ry);
  const FH = 3.4;
  const top = floors * FH;
  const base = RUIN[Math.floor(r() * RUIN.length)];
  const tint = (y, k = 1) => base.clone().lerp(SOOT, Math.min(0.75, (0.15 + 0.5 * (y / Math.max(top, 1)) + r() * 0.15) * k));
  // the break: the top falls away on one side
  const ca = Math.cos(r() * 6.28);
  const sa = Math.sqrt(1 - ca * ca) * (r() < 0.5 ? -1 : 1);
  const cut = (0.1 + r() * 0.28) * top;
  const hAt = (lx, lz) => top - cut * (0.5 + 0.5 * ((lx / (w / 2)) * ca + (lz / (d / 2)) * sa) * 0.7) - r() * FH;
  const nx = Math.max(2, Math.round(w / 4.6));
  const nz = Math.max(2, Math.round(d / 4.6));
  const bx = w / nx;
  const bz = d / nz;
  const box = (lx, y, lz, sx, sy, sz, col) => {
    const [px, pz] = F.at(lx, lz);
    b.box(px, y, pz, sx, sy, sz, ry, col);
  };
  // the dark inside (seen through the blown-out bays instead of the sky)
  const coreH = Math.max(FH, top - cut - FH * 1.5);
  box(0, coreH / 2, 0, w - 3.2, coreH, d - 3.2, CORE);
  // columns round the edge, each to its own broken height
  const stumps = [];
  const colH = new Map();
  const col = (lx, lz) => {
    const h = Math.max(FH, hAt(lx, lz));
    box(lx, h / 2, lz, 0.75, h, 0.75, tint(h * 0.6));
    stumps.push([lx, lz, h]);
    colH.set(`${lx.toFixed(2)},${lz.toFixed(2)}`, h);
  };
  for (let i = 0; i <= nx; i++) col(-w / 2 + i * bx, -d / 2), col(-w / 2 + i * bx, d / 2);
  for (let j = 1; j < nz; j++) col(-w / 2, -d / 2 + j * bz), col(w / 2, -d / 2 + j * bz);
  const hCol = (lx, lz) => colH.get(`${lx.toFixed(2)},${lz.toFixed(2)}`) ?? FH;
  // the floors: whole while under the break, in pieces through it
  const whole = Math.min(...stumps.map((s) => s[2]));
  for (let f = 1; f * FH < top; f++) {
    const y = f * FH;
    if (y < whole - FH * 0.5) box(0, y, 0, w + 0.35, 0.36, d + 0.35, tint(y, 0.7));
    else {
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          const lx = -w / 2 + (i + 0.5) * bx;
          const lz = -d / 2 + (j + 0.5) * bz;
          if (hAt(lx, lz) < y + 0.4 || r() < 0.18) continue;
          box(lx, y, lz, bx + 0.05, 0.36, bz + 0.05, tint(y, 0.8));
        }
      }
    }
  }
  // the walls, a bay at a time: up to a floor or two under the columns either side, blown out
  // lower now and then, gone altogether in some
  const UV = [18.4, 13.6]; // (the facade texture: four bays by four floors)
  const bay = (lx0, lz0, lx1, lz1, len, rot) => {
    const h0 = Math.min(hCol(lx0, lz0), hCol(lx1, lz1));
    const x = r();
    const hw = x < 0.12 ? 0 : x < 0.3 ? FH * (1 + Math.floor(r() * 3)) : Math.max(FH, Math.floor((h0 - r() * FH * 1.6) / FH) * FH + FH * 0.3);
    if (hw < FH * 0.9) return;
    const [px, pz] = F.at((lx0 + lx1) / 2, (lz0 + lz1) / 2);
    wb.box(px, hw / 2, pz, len - 0.7, hw, 0.32, ry + rot, base.clone().lerp(SOOT, r() * 0.25), { tile: UV, uvOff: [r(), 0], faces: '+z-z+y' });
  };
  for (let i = 0; i < nx; i++) {
    const a = -w / 2 + i * bx;
    bay(a, d / 2, a + bx, d / 2, bx, 0);
    bay(a, -d / 2, a + bx, -d / 2, bx, 0);
  }
  for (let j = 0; j < nz; j++) {
    const a = -d / 2 + j * bz;
    bay(w / 2, a, w / 2, a + bz, bz, Math.PI / 2);
    bay(-w / 2, a, -w / 2, a + bz, bz, Math.PI / 2);
  }
  // rebar out of the broken stumps
  const REBAR = C('#4a3326');
  for (const [lx, lz, h] of stumps) {
    if (h > whole + FH * 0.5 && r() < 0.7) {
      for (let k = 0; k < 3; k++) {
        const [px, pz] = F.at(lx + (r() - 0.5) * 0.5, lz + (r() - 0.5) * 0.5);
        put(b, UNIT.box, px, h + 0.6, pz, 0.05, 1.3 + r(), 0.05, REBAR, r() * 3, (r() - 0.5) * 0.7, (r() - 0.5) * 0.7);
      }
    }
  }
  // a slab torn loose, hanging off the edge
  if (r() < 0.55 && floors > 5) {
    const y = Math.floor((whole / FH) * (0.5 + r() * 0.4)) * FH;
    const side = r() < 0.5 ? -1 : 1;
    const [px, pz] = F.at((r() - 0.5) * w * 0.5, side * (d / 2 + 1.6));
    put(b, UNIT.box, px, y - 1.6, pz, bx * 1.6, 0.36, 3.6, tint(y), ry, side * 1.0, (r() - 0.5) * 0.4);
  }
  // fallen at its foot
  for (let k = 0; k < 5; k++) {
    const [px, pz] = F.at((r() - 0.5) * (w + 6), (r() < 0.5 ? -1 : 1) * (d / 2 + 1 + r() * 3));
    const s = 1.2 + r() * 2.8;
    put(b, UNIT.box, px, s * 0.25, pz, s * 1.4, s * 0.5, s, tint(0, 0.5), r() * 3, (r() - 0.5) * 0.6, (r() - 0.5) * 0.6);
  }
  // burning: a floor on fire, its glow in the windows and the flames out of the side
  if (r() < 0.3 && floors > 3) {
    const f = 1 + Math.floor(r() * Math.max(1, Math.floor(whole / FH) - 1));
    const y = f * FH + 1.4;
    const gb = ctx.cb.get(x, z, 'glow');
    const side = r() < 0.5 ? -1 : 1;
    const [gx, gz] = F.at(0, side * (d / 2 + 0.2));
    gb.box(gx, y, gz, w * 0.8, 1.7, 0.1, ry, FIRE);
    const [fx, fz] = F.at((r() - 0.5) * w * 0.5, side * (d / 2 + 0.4));
    ctx.fires.push({ x: fx, y: y - 1, z: fz, k: 1, size: 3.6 + r() * 1.8, smoke: true });
  }
}

/** The ground's material for a fallen city (World swaps it in for env.groundTex 'ash'). */
export function ashGround(mats) {
  const m = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, map: ashTexture(mats.tex.ground) }), { paint: 0.5, grime: 0.3, road: true });
  m.polygonOffset = true;
  m.polygonOffsetFactor = 2;
  m.polygonOffsetUnits = 2;
  return m;
}

/** A fallen city's ground: ash and grit, broken concrete, scorch. */
function ashTexture(like) {
  const N = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  const r = mulberry32(828);
  g.fillStyle = '#4a4741';
  g.fillRect(0, 0, N, N);
  // (soft blotches: scorch, ash drifts, damp)
  for (let k = 0; k < 140; k++) {
    const x = r() * N;
    const y = r() * N;
    const rad = 10 + r() * 60;
    const dark = r() < 0.55;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, dark ? 'rgba(20,19,17,0.35)' : 'rgba(120,114,102,0.25)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    for (const [ox, oy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]]) {
      g.save();
      g.translate(ox, oy);
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      g.restore();
    }
  }
  // grit and chips of concrete
  for (let k = 0; k < 9000; k++) {
    const v = 40 + r() * 110;
    g.fillStyle = `rgba(${v},${v * 0.96},${v * 0.9},${0.25 + r() * 0.5})`;
    const s = r() < 0.92 ? 1 + r() * 1.5 : 2 + r() * 4;
    g.fillRect(r() * N, r() * N, s, s * (0.6 + r() * 0.8));
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.copy(like.repeat);
  t.anisotropy = like.anisotropy;
  t.colorSpace = like.colorSpace;
  return t;
}

/**
 * A gutted tower's front, four bays by four floors: weathered concrete, the
 * floor bands, every window a dark hole (some blown out wider, ragged), soot
 * up from them, cracks.
 */
function ruinFacadeTexture() {
  const W = 512;
  const H = 512;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  const r = mulberry32(616);
  g.fillStyle = '#9c9a92';
  g.fillRect(0, 0, W, H);
  for (let k = 0; k < 5000; k++) {
    const v = 120 + r() * 70;
    g.fillStyle = `rgba(${v},${v},${v * 0.95},0.25)`;
    g.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 3);
  }
  const cw = W / 4;
  const ch = H / 4;
  for (let j = 0; j < 4; j++) {
    // (the floor band: the slab's edge)
    g.fillStyle = 'rgba(70,68,62,0.55)';
    g.fillRect(0, j * ch, W, 7);
    for (let i = 0; i < 4; i++) {
      const x0 = i * cw;
      const y0 = j * ch;
      const blown = r() < 0.22;
      const wx = cw * (blown ? 0.12 : 0.2 + r() * 0.06);
      const wy = ch * (blown ? 0.18 : 0.26);
      const ww = cw - wx * 2;
      const wh = ch * (blown ? 0.7 : 0.48);
      // soot streaked up from it
      const sg = g.createLinearGradient(0, y0 + wy - ch * 0.35, 0, y0 + wy);
      sg.addColorStop(0, 'rgba(20,20,18,0)');
      sg.addColorStop(1, 'rgba(20,20,18,0.55)');
      g.fillStyle = sg;
      g.fillRect(x0 + wx - 4, y0 + wy - ch * 0.35, ww + 8, ch * 0.35);
      // the hole, ragged if blown
      g.fillStyle = '#0b0b0a';
      g.beginPath();
      const n = blown ? 14 : 4;
      const pts = [];
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const side = Math.floor(t * 4);
        const u = (t * 4) % 1;
        const jag = blown ? (r() - 0.5) * 18 : 0;
        if (side === 0) pts.push([x0 + wx + ww * u, y0 + wy + jag]);
        else if (side === 1) pts.push([x0 + wx + ww + jag, y0 + wy + wh * u]);
        else if (side === 2) pts.push([x0 + wx + ww * (1 - u), y0 + wy + wh + jag]);
        else pts.push([x0 + wx + jag, y0 + wy + wh * (1 - u)]);
      }
      pts.forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.closePath();
      g.fill();
      // (a frame's bar left hanging in some)
      if (!blown && r() < 0.4) {
        g.fillStyle = '#3a3833';
        g.fillRect(x0 + wx + ww / 2 - 2, y0 + wy, 4, wh * (0.4 + r() * 0.6));
      }
    }
  }
  // cracks
  g.strokeStyle = 'rgba(30,30,28,0.6)';
  g.lineWidth = 1.5;
  for (let k = 0; k < 26; k++) {
    let x = r() * W;
    let y = r() * H;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += (r() - 0.5) * 30;
      y += 8 + r() * 18;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ------------------------------------------------------------------ the road

/**
 * Green light up through the road: cracks branching across the asphalt every
 * few tens of metres, a dark split with a glowing seam down it.
 */
function roadCracks(ctx) {
  const { track, cb, rnd } = ctx;
  const L = track.length;
  const hw = track.layout.halfWidth ?? 7;
  const out = {};
  const seg = (x0, z0, x1, z1, y, w, glow) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * w;
    const nz = (dx / len) * w;
    const gb = cb.get(x0, z0, glow ? 'crack' : 'crackDark');
    const c = glow ? GREEN.clone().multiplyScalar(0.7 + rnd() * 0.5) : C('#0b0d0b');
    gb.quad([x0 - nx, y, z0 - nz], [x0 + nx, y, z0 + nz], [x1 + nx, y, z1 + nz], [x1 - nx, y, z1 - nz], undefined, c, [0, 1, 0]);
  };
  const branch = (x, z, a, n, w, hint) => {
    for (let k = 0; k < n; k++) {
      const l = 0.5 + rnd() * 1.3;
      const nx = x + Math.sin(a) * l;
      const nz = z + Math.cos(a) * l;
      track.project(nx, nz, hint, out);
      if (Math.abs(out.d) > hw - 0.4) return;
      const y = out.y + 0.025;
      seg(x, z, nx, nz, y, w * 2.6, false);
      seg(x, z, nx, nz, y + 0.004, w, true);
      if (rnd() < 0.22 && n > 2) branch(nx, nz, a + (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 0.6), Math.ceil(n / 2), w * 0.7, out.index);
      x = nx;
      z = nz;
      a += (rnd() - 0.5) * 1.1;
      w *= 0.9;
    }
  };
  // (none on the grid: the start straight's first 60 m clean)
  for (let s = 70; s < L - 20; s += 14 + rnd() * 26) {
    const f = track.frameAt(s, {});
    const d = (rnd() - 0.5) * (hw * 1.6);
    const x = f.x + f.rx * d;
    const z = f.z + f.rz * d;
    const a0 = rnd() * Math.PI * 2;
    const idx = track.indexAt(s);
    branch(x, z, a0, 5 + Math.floor(rnd() * 6), 0.07 + rnd() * 0.05, idx);
    branch(x, z, a0 + Math.PI + (rnd() - 0.5), 3 + Math.floor(rnd() * 4), 0.06 + rnd() * 0.04, idx);
  }
}

/** Heaps of broken concrete beyond the footpaths, a burnt-out car or two in them. */
function rubble(ctx) {
  const { track, cb, rnd, world } = ctx;
  const L = track.length;
  const reach = CROSS.walkEnd + 3.5;
  for (let s = 30; s < L; s += 22 + rnd() * 30) {
    const f = track.frameAt(s, {});
    if (track.elevated[track.indexAt(s)]) continue; // (under a flyover's deck: its piers are there)
    const side = rnd() < 0.5 ? -1 : 1;
    const off = reach + 1.5 + rnd() * 6;
    const x = f.x + f.rx * off * side;
    const z = f.z + f.rz * off * side;
    if (roadDist(track, x, z) < reach + 1) continue;
    if (!world.occ.rectFree(x, z, 7, 7, 0, 0)) continue;
    const b = cb.get(x, z, 'plain');
    const n = 4 + Math.floor(rnd() * 6);
    for (let k = 0; k < n; k++) {
      const sx = 0.8 + rnd() * 2.4;
      const px = x + (rnd() - 0.5) * 5;
      const pz = z + (rnd() - 0.5) * 5;
      if (roadDist(track, px, pz) < reach + 0.5) continue;
      put(b, UNIT.box, px, sx * 0.22, pz, sx, sx * 0.5, sx * (0.6 + rnd() * 0.8), RUIN[k % RUIN.length].clone().lerp(SOOT, rnd() * 0.5), rnd() * 3, (rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.7);
    }
    // (a burnt-out car, rusted, on its side or roof now and then)
    if (rnd() < 0.18) {
      const ry = rnd() * 3;
      const roll = rnd() < 0.5 ? Math.PI / 2 : 0;
      const RUST = C('#4b2f22');
      put(b, UNIT.box, x, roll ? 0.85 : 0.5, z, 1.75, 0.9, 4.2, RUST, ry, 0, roll);
      put(b, UNIT.box, x + (roll ? 0.45 : 0), roll ? 0.85 : 1.15, z, roll ? 0.8 : 1.5, roll ? 1.4 : 0.55, 2.2, SOOT, ry, 0, roll);
    }
    world.occ.markRect(x, z, 7, 7, 0);
  }
}

/**
 * The easter egg on the road: green national-highway boards, as India's are,
 * to NH 616 and NH 828 (the worlds), on posts beside the footpath.
 */
function highwayBoards(ctx) {
  const { track, group } = ctx;
  const board = (s, num, line1, line2) => {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 256;
    const g = cv.getContext('2d');
    g.fillStyle = '#0d6b3a';
    g.fillRect(0, 0, 512, 256);
    g.strokeStyle = '#f2f2f2';
    g.lineWidth = 8;
    g.strokeRect(10, 10, 492, 236);
    // (the highway's number in its shield)
    g.fillStyle = '#f2d43a';
    g.fillRect(30, 34, 150, 92);
    g.fillStyle = '#121212';
    g.font = 'bold 30px "Barlow Condensed", Impact, sans-serif';
    g.textAlign = 'center';
    g.fillText('NH', 105, 70);
    g.font = 'bold 44px "Barlow Condensed", Impact, sans-serif';
    g.fillText(num, 105, 114);
    g.fillStyle = '#ffffff';
    g.textAlign = 'left';
    g.font = 'bold 50px "Barlow Condensed", Impact, sans-serif';
    g.fillText(line1, 205, 98);
    g.font = '36px "Barlow Condensed", Impact, sans-serif';
    g.fillText(line2, 40, 200);
    // (an arrow on)
    g.beginPath();
    g.moveTo(420, 170);
    g.lineTo(470, 195);
    g.lineTo(420, 220);
    g.closePath();
    g.fill();
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const f = track.frameAt(s, {});
    const off = CROSS.walkEnd - 1.2;
    const x = f.x + f.rx * off;
    const z = f.z + f.rz * off;
    const y = f.y;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.2), new THREE.MeshLambertMaterial({ map: tex }));
    sign.position.set(x, y + 4.4, z);
    sign.rotation.y = f.heading + Math.PI; // (facing the oncoming autos)
    group.add(sign);
    const back = new THREE.Mesh(new THREE.BoxGeometry(4.5, 2.3, 0.08), new THREE.MeshLambertMaterial({ color: 0x6b6f72 }));
    back.position.set(x + f.tx * 0.06, y + 4.4, z + f.tz * 0.06);
    back.rotation.y = f.heading;
    group.add(back);
    const b = ctx.cb.get(x, z, 'plain');
    for (const u of [-1.6, 1.6]) b.box(x + f.rx * u + f.tx * 0.1, y + 1.65, z + f.rz * u + f.tz * 0.1, 0.12, 3.3, 0.12, f.heading, C('#7c8084'));
  };
  const m = ctx.marks;
  board(track.cpS[m.east] - 30, '616', 'DOOM CITY', 'CITADEL  2 km');
  board(track.cpS[m.foot] - 40, '828', 'THE RIFT', 'NO RETURN  →');
}

// ------------------------------------------------------------------ the sky

/** Green searchlights from the citadel's towers and the gate, sweeping the clouds. */
function searchlights(ctx) {
  const { group, update } = ctx;
  const geo = new THREE.CylinderGeometry(9, 0.6, 260, 20, 1, true);
  geo.translate(0, 130, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: { k: { value: 1 } },
    vertexShader: /* glsl */ `
      varying float vAlong;
      varying vec3 vN, vV;
      void main() {
        vAlong = position.y / 260.0;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float k;
      varying float vAlong;
      varying vec3 vN, vV;
      void main() {
        // (brightest at the lamp, gone by the cloud; soft at the cone's edges)
        float edge = pow(abs(dot(vN, vV)), 1.5);
        float a = (1.0 - vAlong) * (1.0 - vAlong) * edge * 0.22 * k;
        gl_FragColor = vec4(vec3(0.3, 1.0, 0.5) * a, 1.0);
      }`,
  });
  const lamps = [];
  const at = ctx.lampAt;
  for (let k = 0; k < at.length; k++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...at[k]);
    m.renderOrder = 5;
    m.frustumCulled = false;
    group.add(m);
    lamps.push({ m, phase: k * 1.7, speed: 0.12 + k * 0.03 });
  }
  update.push((dt, t) => {
    for (const l of lamps) {
      const a = t * l.speed + l.phase;
      l.m.rotation.set(0.45 + 0.2 * Math.sin(a * 1.3), a, 0, 'YXZ');
    }
  });
}

/**
 * The storm's eye over the citadel: a slow green whirl in the cloud, its
 * beam coming up out of the needle into it, pulsing.
 */
function vortex(ctx) {
  const { group, update, spireTip } = ctx;
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    side: THREE.DoubleSide,
    uniforms: { t: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float t;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        float a = atan(vUv.y, vUv.x);
        // (the arms wound tighter to the eye, turning)
        float sw = a + 3.2 * log(r + 0.05) - t * 0.25;
        float arms = 0.5 + 0.5 * sin(sw * 3.0);
        float n = noise(vec2(sw * 1.6, r * 9.0 - t * 0.2)) * 0.6 + noise(vec2(sw * 4.0, r * 22.0)) * 0.4;
        float k = arms * n * smoothstep(1.0, 0.35, r) * smoothstep(0.02, 0.16, r);
        float eye = smoothstep(0.2, 0.0, r) * 0.6;
        gl_FragColor = vec4(vec3(0.25, 1.0, 0.45) * (k * 0.75 + eye), 1.0);
      }`,
  });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(1500, 1500), mat);
  disc.rotation.x = Math.PI / 2;
  disc.position.set(spireTip.x, 460, spireTip.z);
  disc.renderOrder = -8;
  disc.frustumCulled = false;
  group.add(disc);
  // the beam
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    side: THREE.DoubleSide,
    uniforms: { t: { value: 0 } },
    vertexShader: /* glsl */ `
      varying float vY; varying vec3 vN, vV;
      void main() {
        vY = uv.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float t;
      varying float vY; varying vec3 vN, vV;
      void main() {
        float edge = pow(abs(dot(vN, vV)), 2.0);
        float pulse = 0.75 + 0.25 * sin(t * 3.0 - vY * 30.0);
        float a = edge * pulse * (0.35 + 0.65 * smoothstep(1.0, 0.0, vY)) * 0.9;
        gl_FragColor = vec4(vec3(0.4, 1.0, 0.6) * a, 1.0);
      }`,
  });
  const h = 460 - spireTip.y;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 1.2, h, 16, 1, true), beamMat);
  beam.position.set(spireTip.x, spireTip.y + h / 2, spireTip.z);
  beam.frustumCulled = false;
  beam.renderOrder = 6;
  group.add(beam);
  update.push((dt, t) => {
    mat.uniforms.t.value = t;
    beamMat.uniforms.t.value = t;
  });
}

/** Burning rocks coming down out of the storm far off: a glowing head, its trail behind it. */
export function meteors(ctx) {
  const { group, update, world } = ctx;
  const tex = world.mats?.tex?.glow;
  if (!tex) return;
  const TRAIL = 7;
  const list = [];
  for (let k = 0; k < 3; k++) {
    const parts = [];
    for (let i = 0; i <= TRAIL; i++) {
      const sm = new THREE.SpriteMaterial({ map: tex, color: i === 0 ? 0xffd08a : 0xff6a1e, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, opacity: 1 - i / (TRAIL + 1) });
      const sp = new THREE.Sprite(sm);
      sp.visible = false;
      sp.renderOrder = 4;
      group.add(sp);
      parts.push(sp);
    }
    list.push({ parts, wait: 1 + k * 2.5, life: 0, p: new THREE.Vector3(), v: new THREE.Vector3() });
  }
  const fwd = new THREE.Vector3();
  update.push((dt, t, camera) => {
    if (!camera) return;
    for (const m of list) {
      if (m.life <= 0) {
        m.wait -= dt;
        for (const s of m.parts) s.visible = false;
        if (m.wait > 0) continue;
        // (somewhere ahead, high and far, coming down slantwise)
        camera.getWorldDirection(fwd);
        fwd.y = 0;
        fwd.normalize();
        const a = (Math.random() - 0.5) * 1.6;
        const dir = fwd.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, a);
        m.p.copy(camera.position).addScaledVector(dir, 650 + Math.random() * 300);
        m.p.y = 380 + Math.random() * 120;
        const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(Math.random() < 0.5 ? -1 : 1);
        m.v.copy(side).multiplyScalar(110 + Math.random() * 60);
        m.v.y = -(90 + Math.random() * 50);
        m.life = 3.2;
        m.wait = 2 + Math.random() * 5;
      }
      m.life -= dt;
      m.p.addScaledVector(m.v, dt);
      for (let i = 0; i < m.parts.length; i++) {
        const s = m.parts[i];
        s.visible = m.life > 0 && m.p.y > 30;
        s.position.copy(m.p).addScaledVector(m.v, -i * 0.045);
        const size = (i === 0 ? 34 : 26 - i * 2.4) * Math.min(1, m.life);
        s.scale.set(size, size, 1);
      }
    }
  });
}
