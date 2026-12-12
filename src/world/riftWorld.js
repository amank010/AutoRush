import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { mulberry32 } from './textures.js';
import { paintWorld, RAMP_SOFT } from './materials.js';
import { CROSS } from '../track/roadMesh.js';
import { bannerMaterial, meteors } from './doomCity.js';
import { RIFT_GAPS } from '../track/layouts/rift.js';

/**
 * The Collision (layout.env.rift: the track rift, World 3 of the Doomsday
 * event; the event's design, approved 2026-12-11, and the user's reference art
 * of the shattered city, Racing Game/DoomsDay/3Cities*.png): where Dr. D's two
 * worlds crash into each other, crimson and black with green breaking through.
 *
 *  - the ring of road hangs in the storm, rock under its slabs, no piers;
 *  - the stitched road: Kaalgarh's setts down its left half (the road's own
 *    surface: World._eventSurfaces), Sky City's chrome laid down its right, a
 *    crack of light between them all the way round;
 *  - its edges: the fort's battlements, banners and fire on the left, Sky
 *    City's chrome rail lit cyan on the right;
 *  - two slab gaps: the kicker up to the slab's broken end, a chasm of red
 *    light across the road, the next slab lower;
 *  - rocks hanging all round at every height, the ruins of both worlds on them;
 *  - the throne island in the middle: an iron throne, its cushion green, a
 *    beam from it up into the sky;
 *  - the other Earth hanging huge in the sky, coming closer the longer the
 *    fight goes on; burning debris coming down out of the storm.
 *
 * Everything is ours (the crest is the event's crown; no film's names, marks
 * or lettering). Removed with the event: see race/doomsday.js.
 */
export function buildRiftWorld(world) {
  const { track } = world;
  const cb = new ChunkedBuilder(200);
  const group = new THREE.Group();
  group.name = 'riftWorld';
  const quiet = (fn) => (world.solids?.quiet ? world.solids.quiet(fn) : fn());
  const ctx = { world, track, cb, group, quiet, lite: !!world.lite, update: [], rnd: mulberry32(616828), marks: track.layout.marks };
  ctx.centre = centreOf(track);
  ctx.gaps = RIFT_GAPS.map(([a, b]) => [track.cpS[ctx.marks[a]], track.cpS[ctx.marks[b]]]);
  ctx.banner = typeof document !== 'undefined' ? bannerMaterial() : null;
  world.animated.push({ update: (dt, t, camera) => ctx.update.forEach((f) => f(dt, t, camera)) });

  quiet(() => undersides(ctx));
  quiet(() => stitch(ctx));
  quiet(() => chasms(ctx));
  edges(ctx);
  quiet(() => throne(ctx));
  quiet(() => islands(ctx));
  quiet(() => landing(ctx));
  otherEarth(ctx);
  redMoon(ctx);
  ctx.throne.earth = ctx.earth; // (the last shot's wide frames find it: race/ThroneCine.js)
  tears(ctx);
  meteors(ctx);
  // (for the fight's last shot, race/ThroneCine.js: where the throne is; the storm easing once he's down)
  // (its fx: race/ThroneCine.js sets them, the throne's and the sky's updates follow)
  world.riftThrone = ctx.throne;
  world.riftCalm = () => (ctx.throne.fx.earth = -1);

  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const mats = { plain: world.mats.plain, glow };
  if (ctx.banner) mats.banner = ctx.banner;
  cb.build(group, mats, new Set(['plain', 'banner']));
  group.traverse((o) => {
    if (o.isMesh && o.material === glow) {
      o.castShadow = false;
      o.receiveShadow = false;
    }
  });
  return group;
}

// ------------------------------------------------------------------ palette

const C = (h) => new THREE.Color(h);
const ROCK = [C('#2b2326'), C('#33292b'), C('#241d20'), C('#3a2e2e')];
const ROCK_TOP = C('#4a3b38');
const STONE = C('#4d5d53'); // (Kaalgarh's green-grey stone)
const STONE_D = C('#36443c');
const STONE_T = C('#3f4a44'); // (the throne's dark stone)
const IRON = C('#1e2124');
const GOLD = C('#a8823a');
const WHITE = C('#e6eaf1');
const PEARL = C('#c9d2de');
const CRIMSON = new THREE.Color(2.2, 0.28, 0.38); // lit: > 1 feeds the bloom
const CRIMSON_D = new THREE.Color(0.9, 0.08, 0.14);
const GREEN = new THREE.Color(0.32, 1.9, 0.62);
const CYAN = new THREE.Color(0.35, 1.65, 2.2);
const FIRE = new THREE.Color(2.4, 0.95, 0.28);
const ABYSS = new THREE.Color(1.4, 0.12, 0.2);

const UNIT = {
  cone: new THREE.ConeGeometry(1, 1, 9),
  disc: new THREE.CylinderGeometry(1, 1, 1, 28, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12, 1),
  octa: new THREE.OctahedronGeometry(1, 0),
  box: new THREE.BoxGeometry(1, 1, 1),
  ring: new THREE.TorusGeometry(1, 0.05, 6, 36).rotateX(Math.PI / 2), // (lying flat, round a tower)
};

/**
 * A rock's body (one of three): 1 across, its flat top at y 0, faceted, a jagged point hanging
 * off its middle down to y -1; lighter on top, strata down its sides (its vertex colours, times
 * the rock's own). The user's reference, 12 Dec: believable rocks, not cones.
 */
const ROCK_GEOS = [];
function rockGeo(k, detail = 2) {
  const id = k + detail * 3;
  if (ROCK_GEOS[id]) return ROCK_GEOS[id];
  const rnd = mulberry32(4242 + k * 97);
  const g = new THREE.IcosahedronGeometry(1, detail); // (corners: 60, 240, 960; the coarse ones for phones and what's seen least)
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  // (one jitter per corner: the faces that share a corner keep sharing it)
  const jit = new Map();
  const tip = [(rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6];
  // (lumps round it, so it's never round from any side; bulges down it)
  const ph = [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const key = `${Math.round(x * 1e3)},${Math.round(y * 1e3)},${Math.round(z * 1e3)}`;
    let j = jit.get(key);
    if (!j) jit.set(key, (j = [rnd(), rnd(), rnd()]));
    const h = Math.hypot(x, z) || 1e-6;
    const th = Math.atan2(z, x);
    const lump = 1 + 0.22 * Math.sin(3 * th + ph[0]) + 0.12 * Math.sin(5 * th + ph[1]);
    let R;
    let Y;
    let c;
    if (y > 0.3) {
      // the top: flat, a little uneven, its edge ragged
      R = (h / 0.954) * (0.94 + j[0] * 0.12) * lump;
      Y = (j[1] - 0.5) * 0.025;
      c = 1.28;
    } else {
      const u = (y + 1) / 1.3; // (1 at the top's edge, 0 at the point)
      Y = -Math.pow(1 - u, 1.1) + (j[1] - 0.5) * 0.09;
      const band = Math.floor(-Y * 9 + j[2] * 0.6) % 2;
      // (fat under the top, bulging and stepping in down to the point)
      R = Math.pow(u, 0.55) * (1 - 0.16 * Math.sin(u * 9 + ph[2])) * (band ? 0.92 : 1) * (0.74 + j[0] * 0.52) * lump;
      c = (band ? 0.84 : 1.05) * (1 - 0.3 * -Y);
    }
    const lean = y > 0.3 ? 0 : 1 - (y + 1) / 1.3;
    p.setXYZ(i, (x / h) * R + tip[0] * lean, Y, (z / h) * R + tip[1] * lean);
    col[i * 3] = c;
    col[i * 3 + 1] = c;
    col[i * 3 + 2] = c;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals(); // (a face's own: faceted)
  return (ROCK_GEOS[id] = g);
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _proj = {};

/** A unit shape at (x, y, z) (its centre), scaled (sx, sy, sz), turned by (rx, ry, rz). */
function put(b, geo, x, y, z, sx, sy, sz, color, ry = 0, rx = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
  b.addGeometry(geo, _m, color);
}

/** m from the road's centre line (the nearest point on the lap). */
const near = (track, x, z) => {
  track.project(x, z, -1, _proj);
  return Math.abs(_proj.d);
};

/** The middle of the ring (the mean of its points). */
function centreOf(track) {
  let x = 0;
  let z = 0;
  let y = 0;
  for (let i = 0; i < track.N; i++) {
    x += track.x[i];
    z += track.z[i];
    y += track.y[i];
  }
  return { x: x / track.N, z: z / track.N, y: y / track.N };
}

/** Whether s is over one of the slab gaps' chasms (pad: m more either side). */
const inGap = (ctx, s, pad = 0) => ctx.gaps.some(([a, b]) => ctx.track.deltaS(a - pad, s) > 0 && ctx.track.deltaS(s, b + pad) > 0);

// ------------------------------------------------------------------ the ground far below

/** The abyss under the ring: black rock, crimson cracks glowing in it. */
export function riftGround(mats) {
  const N = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  const r = mulberry32(828);
  g.fillStyle = '#1a1012';
  g.fillRect(0, 0, N, N);
  for (let k = 0; k < 900; k++) {
    const v = 18 + Math.floor(r() * 22);
    g.fillStyle = `rgba(${v + 8}, ${v}, ${v}, 0.5)`;
    g.fillRect(r() * N, r() * N, 4 + r() * 18, 4 + r() * 18);
  }
  // the cracks, crimson, branching
  for (let k = 0; k < 26; k++) {
    let x = r() * N;
    let y = r() * N;
    g.strokeStyle = r() < 0.85 ? 'rgba(255, 60, 80, 0.75)' : 'rgba(90, 255, 150, 0.7)';
    g.lineWidth = 1 + r() * 2;
    g.beginPath();
    g.moveTo(x, y);
    for (let i = 0; i < 9; i++) {
      x += (r() - 0.5) * 60;
      y += (r() - 0.5) * 60;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const like = mats.tex.ground;
  if (like?.repeat) tex.repeat.copy(like.repeat);
  tex.anisotropy = 8;
  const m = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, map: tex, emissive: new THREE.Color('#3a0810'), emissiveMap: tex }), { paint: 0.3, grime: 0.2, road: true });
  return m;
}

// ------------------------------------------------------------------ under the slabs

/** Rock hanging under the deck all the way round (none under the chasms), crystals in it. */
function undersides(ctx) {
  const { track, cb, rnd } = ctx;
  const fr = {};
  const hw = CROSS.parapetOuter;
  for (let s = 0; s < track.length; s += 7) {
    if (inGap(ctx, s, 1.5)) continue;
    track.frameAt(s, fr);
    const b = cb.get(fr.x, fr.z, 'plain');
    const top = fr.y - 1.4; // (the deck's underside)
    // (deeper near the middle of a slab, shallower by a gap's broken end)
    const toGap = Math.min(...ctx.gaps.map(([a, c]) => Math.min(Math.abs(track.deltaS(s, a)), Math.abs(track.deltaS(s, c)))));
    const deep = Math.min(1, 0.35 + toGap / 40);
    for (let k = 0; k < 3; k++) {
      const w = (hw + 1.5) * (1 - k * 0.24) * (0.85 + rnd() * 0.3);
      const h = (5 + rnd() * 7) * deep * (1 + k * 0.5);
      const off = (rnd() - 0.5) * hw * 0.6;
      const x = fr.x + fr.rx * off;
      const z = fr.z + fr.rz * off;
      put(b, rockGeo((k + Math.floor(rnd() * 3)) % 3, ctx.lite ? 0 : 1), x, top + 0.4 - k * 1.2, z, w, h, 5 + rnd() * 3, ROCK[(k + Math.floor(rnd() * 4)) % 4], fr.heading + (rnd() - 0.5) * 0.5, 0, (rnd() - 0.5) * 0.3);
    }
    // the slab's own thickness, rough, under the deck's edges
    put(b, UNIT.box, fr.x, top - 0.9, fr.z, hw * 2 + 1.2, 1.8, 7.6, ROCK_TOP, fr.heading);
    // a crystal of the rift poking out of the rock, now and then
    if (rnd() < 0.18) {
      const side = rnd() < 0.5 ? -1 : 1;
      const x = fr.x + fr.rx * side * (hw * 0.6);
      const z = fr.z + fr.rz * side * (hw * 0.6);
      put(cb.get(x, z, 'glow'), UNIT.octa, x, top - 3 - rnd() * 3, z, 0.6, 2.2 + rnd() * 1.5, 0.6, rnd() < 0.8 ? CRIMSON : GREEN, rnd() * 3, (rnd() - 0.5) * 1.2, (rnd() - 0.5) * 1.2);
    }
  }
}

// ------------------------------------------------------------------ the stitched road

/** Sky City's chrome laid down the road's right half, and the crack of light between the halves. */
function stitch(ctx) {
  const { track, group, cb, rnd } = ctx;
  const hw = track.halfWidth;
  const d0 = 0.22;
  const d1 = hw - 0.3;
  const step = 2;
  const n = Math.ceil(track.length / step) + 1;
  const pos = new Float32Array(n * 2 * 3);
  const nor = new Float32Array(n * 2 * 3);
  const uv = new Float32Array(n * 2 * 2);
  const idx = [];
  const fr = {};
  for (let i = 0; i < n; i++) {
    const s = Math.min(i * step, track.length);
    track.frameAt(s, fr);
    const y = fr.y + 0.03;
    for (const [j, d] of [[0, d0], [1, d1]]) {
      const k = i * 2 + j;
      pos.set([fr.x + fr.rx * d, y, fr.z + fr.rz * d], k * 3);
      nor.set([0, 1, 0], k * 3);
      uv.set([j, s / 4], k * 2);
    }
    if (i < n - 1) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const tex = chromeTexture();
  const mat = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, map: tex.map, emissive: new THREE.Color(1, 1, 1), emissiveMap: tex.glow, emissiveIntensity: 1.3, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { paint: 0.3, grime: 0.12, road: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'rift-chrome';
  mesh.receiveShadow = true;
  // (whichever way round the road's normals face: both)
  group.add(mesh);
  // the crack of light between the halves: jagged, crimson, green breaking through here and there
  let off = 0;
  for (let s = 0; s < track.length; s += 1.6) {
    if (inGap(ctx, s)) continue;
    track.frameAt(s, fr);
    off = THREE.MathUtils.clamp(off + (rnd() - 0.5) * 0.18, -0.12, 0.12);
    const x = fr.x + fr.rx * (off + 0.05);
    const z = fr.z + fr.rz * (off + 0.05);
    const g = cb.get(x, z, 'glow');
    const col = rnd() < 0.12 ? GREEN : rnd() < 0.5 ? CRIMSON : CRIMSON_D;
    g.box(x, fr.y + 0.045, z, 0.16 + rnd() * 0.12, 0.02, 1.75, fr.heading + (rnd() - 0.5) * 0.2, col);
  }
}

/** Sky City's chrome deck plates: pale steel panels, their seams lit, a cyan dash down the lane line ({ map, glow }). */
function chromeTexture() {
  const make = () => {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    return [cv, cv.getContext('2d')];
  };
  const [cv, g] = make();
  const [gv, gg] = make();
  const r = mulberry32(1828);
  g.fillStyle = '#4a5466';
  g.fillRect(0, 0, 256, 256);
  gg.fillStyle = '#000000';
  gg.fillRect(0, 0, 256, 256);
  // the panels, each its own shade, brushed along
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const v = 92 + Math.floor(r() * 26);
      g.fillStyle = `rgb(${v}, ${v + 8}, ${v + 22})`;
      g.fillRect(i * 64 + 2, j * 64 + 2, 60, 60);
      g.fillStyle = 'rgba(255, 255, 255, 0.06)';
      for (let k = 0; k < 6; k++) g.fillRect(i * 64 + 4 + r() * 54, j * 64 + 3, 1, 58);
    }
  }
  // the seams across, lit (both maps), and the lane line's cyan dash down the middle
  for (const [c, a] of [[g, 0.8], [gg, 0.5]]) {
    c.fillStyle = `rgba(110, 225, 255, ${a})`;
    c.fillRect(0, 0, 256, 2);
    c.fillRect(0, 128, 256, 2);
    c.fillStyle = '#7fefff';
    c.fillRect(124, 30, 8, 150);
  }
  const tex = (c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  return { map: tex(cv), glow: tex(gv) };
}

// ------------------------------------------------------------------ the slab gaps

/** Each gap: a chasm of red light across the road, the slabs' broken ends, arrows up the kicker. */
function chasms(ctx) {
  const { track, cb, rnd, group, update } = ctx;
  const fr = {};
  const W = CROSS.parapetOuter + 0.6;
  // (what hangs over the gaps themselves: kept when the road across them is cut away, world/voids.js)
  const over = new THREE.Group();
  over.name = 'riftGaps';
  over.userData.voidSafe = true;
  group.add(over);
  const ob = new ChunkedBuilder(400);
  const slabs = [];
  for (const [a, b] of ctx.gaps) {
    const len = track.deltaS(a, b);
    // the broken ends: a slab's torn face down into the dark, jagged teeth along its top, rebar
    // sticking out over the drop, its edge lit from the abyss
    for (const [s, dir] of [[a + 1.2, 1], [b - 0.4, -1]]) {
      track.frameAt(s, fr);
      const fx = fr.tx;
      const fz = fr.tz;
      for (let d = -W; d <= W; d += 1.1) {
        const x = fr.x + fr.rx * d;
        const z = fr.z + fr.rz * d;
        // (the face: 1.2-2.2 m of slab, its bottom broken off unevenly)
        const deep = 1.2 + rnd() * 1.0;
        put(ob.get(x, z, 'plain'), UNIT.box, x + fx * dir * 0.25, fr.y - deep / 2 - 0.02, z + fz * dir * 0.25, 1.15, deep, 0.5 + rnd() * 0.4, rnd() < 0.5 ? ROCK_TOP : ROCK[3], fr.heading + (rnd() - 0.5) * 0.25, (rnd() - 0.5) * 0.25 * dir);
        // (teeth: tall at the kerbs, the lanes' just proud of the road)
        const tall = Math.abs(d) > track.halfWidth - 0.4 ? 0.9 + rnd() * 0.8 : 0.06 + rnd() * 0.08;
        put(cb.get(x, z, 'plain'), UNIT.box, x - fx * dir * 0.5, fr.y + tall / 2 - 0.02, z - fz * dir * 0.5, 1.1, tall, 0.5 + rnd() * 0.5, ROCK_TOP, fr.heading + (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3 * dir);
        // rebar: a few dark rods out of the face over the drop, bent down
        for (let r = 0; r < 2; r++) {
          if (rnd() < 0.35) continue;
          const l = 0.6 + rnd() * 1.4;
          const yy = fr.y - 0.25 - rnd() * 0.7;
          const ox = x + fr.rx * (rnd() - 0.5) * 0.9 + fx * dir * (0.5 + l / 2);
          const oz = z + fr.rz * (rnd() - 0.5) * 0.9 + fz * dir * (0.5 + l / 2);
          put(ob.get(ox, oz, 'plain'), UNIT.box, ox, yy - l * 0.18, oz, 0.06, 0.06, l, IRON, fr.heading + (rnd() - 0.5) * 0.4, dir * (0.2 + rnd() * 0.5));
        }
        // (the lip lit from below: a thin crimson edge under the torn top)
        ob.get(x, z, 'glow').box(x + fx * dir * 0.52, fr.y - 0.12, z + fz * dir * 0.52, 1.1, 0.05, 0.05, fr.heading, CRIMSON);
      }
      // cracks running back from the lip across the road, crimson light in them
      for (let k = 0; k < 7; k++) {
        let cd = (rnd() - 0.5) * 2 * (track.halfWidth - 1);
        let cs = s - dir * 0.6;
        let ang = (rnd() - 0.5) * 0.9;
        const n = 5 + Math.floor(rnd() * 6);
        for (let j = 0; j < n; j++) {
          const step = 0.8 + rnd() * 0.8;
          const s1 = cs - dir * Math.cos(ang) * step;
          const d1 = cd + Math.sin(ang) * step;
          const f0 = track.frameAt(cs, {});
          const f1 = track.frameAt(s1, {});
          const x0 = f0.x + f0.rx * cd;
          const z0 = f0.z + f0.rz * cd;
          const x1 = f1.x + f1.rx * d1;
          const z1 = f1.z + f1.rz * d1;
          const mx = (x0 + x1) / 2;
          const mz = (z0 + z1) / 2;
          const h = Math.atan2(x1 - x0, z1 - z0);
          const l = Math.hypot(x1 - x0, z1 - z0);
          const w = 0.09 * (1 - j / n) + 0.03;
          ob.get(mx, mz, 'crack').box(mx, (f0.y + f1.y) / 2 + 0.03, mz, w, 0.015, l + 0.05, h, CRIMSON_D.clone().lerp(CRIMSON, 1 - j / n));
          ob.get(mx, mz, 'crackDark').box(mx, (f0.y + f1.y) / 2 + 0.025, mz, w * 3.2, 0.012, l + 0.1, h, C('#140a0b'));
          cs = s1;
          cd = d1;
          ang += (rnd() - 0.5) * 0.8;
        }
      }
    }
    // the slabs that fell: road broken off in chunks, hanging and turning in the drop under the
    // jump (well below anyone flying across), lane paint still on them
    for (let k = 0; k < 4; k++) {
      const t = len * (0.15 + 0.7 * (k / 3)) + (rnd() - 0.5) * 2;
      track.frameAt(a + t, fr);
      const d = (rnd() - 0.5) * 2 * (track.halfWidth - 1.5);
      const slab = new THREE.Group();
      slab.position.set(fr.x + fr.rx * d, fr.y - 7 - rnd() * 9, fr.z + fr.rz * d);
      slab.rotation.set((rnd() - 0.5) * 0.9, fr.heading + (rnd() - 0.5) * 1.2, (rnd() - 0.5) * 0.9);
      const sb = new ChunkedBuilder(1000);
      const sw = 2.4 + rnd() * 2.2;
      const sl = 2 + rnd() * 2.5;
      sb.get(0, 0, 'plain').box(0, 0, 0, sw, 0.55, sl, 0, C('#1c1a1d'));
      put(sb.get(0, 0, 'plain'), UNIT.cone, 0, -0.9, 0, sw * 0.4, 1.4, sl * 0.4, ROCK[k % 4], 0.4, Math.PI);
      sb.get(0, 0, 'glow').box(sw * 0.15, 0.29, 0, 0.16, 0.02, sl * 0.8, 0, k % 2 ? C('#e8e8e8') : CYAN);
      sb.build(slab, { plain: ctx.world.mats.plain, glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }) }, new Set(['plain']));
      slab.userData.spin = [(rnd() - 0.5) * 0.25, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.25];
      slab.userData.y0 = slab.position.y;
      slab.userData.ph = rnd() * 6;
      over.add(slab);
      slabs.push(slab);
    }
    // the abyss's light coming up through the gap: a glow far down, brightest under the middle
    track.frameAt(a + len / 2, fr);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(W * 4.5, len * 2.4), abyssGlow());
    pool.position.set(fr.x, fr.y - 18, fr.z);
    pool.rotation.set(-Math.PI / 2, 0, 0);
    pool.rotateZ(fr.heading);
    pool.renderOrder = -2;
    over.add(pool);
    // arrows up the kicker: go!
    for (let k = 0; k < 6; k++) {
      track.frameAt(a - 36 + k * 6, fr);
      for (const side of [-1, 1]) {
        const x = fr.x + fr.rx * side * 2.6;
        const z = fr.z + fr.rz * side * 2.6;
        cb.get(x, z, 'glow').box(x, fr.y + 0.05, z, 3.2, 0.03, 0.6, fr.heading - side * 0.6, k % 2 ? CRIMSON : CRIMSON_D);
      }
    }
  }
  const crack = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const crackDark = new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  ob.build(over, { plain: ctx.world.mats.plain, glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), crack, crackDark }, new Set(['plain']));
  update.push((dt, t) => {
    for (const sl of slabs) {
      const [a, b, c] = sl.userData.spin;
      sl.rotation.x += a * dt;
      sl.rotation.y += b * dt;
      sl.rotation.z += c * dt;
      sl.position.y = sl.userData.y0 + Math.sin(t * 0.6 + sl.userData.ph) * 0.6;
    }
  });
}

/** The abyss's crimson light, seen down a gap: soft, brightest in the middle, gone at the edges. */
function abyssGlow() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vec2 q = (vUv - 0.5) * 2.0;
        float k = pow(max(0.0, 1.0 - dot(q, q)), 2.6);
        gl_FragColor = vec4(vec3(1.4, 0.12, 0.2) * k * 0.14, 1.0);
      }`,
  });
}

// ------------------------------------------------------------------ the edges

/** The left edge the fort's (battlements, banners, braziers), the right Sky City's (a chrome rail lit cyan). */
function edges(ctx) {
  const { track, cb, rnd } = ctx;
  const fr = {};
  const P = CROSS.parapetOuter - 0.15;
  const top = 1.05;
  let k = 0;
  for (let s = 0; s < track.length; s += 4, k++) {
    if (inGap(ctx, s, 2)) continue;
    track.frameAt(s, fr);
    // left: a merlon every other step, a brazier every 24 m, a banner every 48 m
    const lx = fr.x - fr.rx * P;
    const lz = fr.z - fr.rz * P;
    if (k % 2 === 0) {
      const h = rnd() < 0.15 ? 0.4 : 0.95; // (the odd one broken)
      cb.get(lx, lz, 'plain').box(lx, fr.y + top + h / 2, lz, 0.7, h, 1.9, fr.heading, rnd() < 0.5 ? STONE : STONE_D);
    }
    if (k % 6 === 3) {
      const b = cb.get(lx, lz, 'plain');
      put(b, UNIT.cyl, lx, fr.y + top + 0.35, lz, 0.32, 0.7, 0.32, IRON);
      put(b, UNIT.cyl, lx, fr.y + top + 0.78, lz, 0.55, 0.16, 0.55, IRON);
      put(cb.get(lx, lz, 'glow'), UNIT.cone, lx, fr.y + top + 1.15, lz, 0.38, 0.75, 0.38, rnd() < 0.3 ? GREEN : FIRE);
    }
    if (k % 12 === 9 && ctx.banner) {
      // (hung down the outside of the wall: the crest to whoever looks from the road's own side)
      const bx = fr.x - fr.rx * (P + 0.45);
      const bz = fr.z - fr.rz * (P + 0.45);
      cb.get(bx, bz, 'banner').box(bx, fr.y + top - 1.4, bz, 0.04, 3.2, 1.6, fr.heading, C('#ffffff'), { uv: 'unit', faces: '+x-x' });
    }
    // right: a white post every 8 m, the rail between lit cyan
    const rx = fr.x + fr.rx * P;
    const rz = fr.z + fr.rz * P;
    if (k % 2 === 0) cb.get(rx, rz, 'plain').box(rx, fr.y + top + 0.45, rz, 0.18, 0.9, 0.18, fr.heading, WHITE);
    cb.get(rx, rz, 'plain').box(rx, fr.y + top + 0.86, rz, 0.24, 0.12, 4.05, fr.heading, PEARL);
    cb.get(rx, rz, 'glow').box(rx, fr.y + top + 0.78, rz, 0.06, 0.05, 4.05, fr.heading, CYAN);
  }
}

// ------------------------------------------------------------------ the rocks hanging round

/** A rock hanging in the air at (x, y, z): its flat top at y, `r` across, its jagged point under it. */
function rock(ctx, x, y, z, r, seed) {
  const { cb } = ctx;
  const rnd = mulberry32(seed);
  const b = cb.get(x, z, 'plain');
  const ry = rnd() * Math.PI * 2;
  const deep = r * (1.5 + rnd() * 1.1);
  const tone = () => ROCK[Math.floor(rnd() * 4)];
  const body = () => rockGeo(Math.floor(rnd() * 3), ctx.lite ? 1 : 2);
  put(b, body(), x, y, z, r, deep, r * (0.75 + rnd() * 0.4), tone(), ry);
  // a second point beside the first; a lump of it falling away under it now and then
  put(b, body(), x + (rnd() - 0.5) * r * 0.8, y - r * 0.12, z + (rnd() - 0.5) * r * 0.8, r * 0.5, deep * 0.6, r * 0.45, tone(), ry + 1.7);
  if (rnd() < 0.5) put(b, body(), x + (rnd() - 0.5) * r * 1.6, y - deep * (0.7 + rnd() * 0.5), z + (rnd() - 0.5) * r * 1.6, r * 0.2, r * 0.32, r * 0.17, tone(), rnd() * 6);
  // a crystal or two in its underside
  if (rnd() < 0.6) put(cb.get(x, z, 'glow'), UNIT.octa, x + (rnd() - 0.5) * r * 0.5, y - deep * (0.35 + rnd() * 0.2), z + (rnd() - 0.5) * r * 0.5, r * 0.08, r * 0.3, r * 0.08, rnd() < 0.75 ? CRIMSON : GREEN, rnd() * 3, 0.4, 0.3);
  return { b, rnd, ry };
}

/** What stands on a rock: a fort's broken walls and an arch, a white tower snapped off, or a ring tower. */
function ruinOn(ctx, x, y, z, r, kind, rnd, ry) {
  const { cb } = ctx;
  const b = cb.get(x, z, 'plain');
  if (kind === 'fort') {
    // a broken wall round part of its edge, a stump of a tower, an arch
    for (let k = 0; k < 5; k++) {
      const a = ry + k * 0.5;
      const h = 3 + rnd() * r * 0.4;
      b.box(x + Math.cos(a) * r * 0.7, y + h / 2, z + Math.sin(a) * r * 0.7, 1.4, h, r * 0.45, -a, rnd() < 0.5 ? STONE : STONE_D);
    }
    const th = r * (0.5 + rnd() * 0.6);
    put(b, UNIT.cyl, x - Math.cos(ry) * r * 0.3, y + th / 2, z - Math.sin(ry) * r * 0.3, r * 0.2, th, r * 0.2, STONE);
    // the arch: two piers and a lintel
    const ax = x + Math.sin(ry) * r * 0.3;
    const az = z + Math.cos(ry) * r * 0.3;
    for (const sd of [-1, 1]) b.box(ax + Math.cos(ry) * sd * 2.2, y + 3, az - Math.sin(ry) * sd * 2.2, 1, 6, 1, ry, STONE_D);
    b.box(ax, y + 6.4, az, 5.4, 1, 1.1, ry, STONE);
  } else if (kind === 'rings') {
    // a ring tower: a dark spire, rings of light round it, a red light at its point (the user's reference)
    const h = r * (1.5 + rnd() * 1.1);
    const tw = r * 0.09;
    put(b, UNIT.cyl, x, y + 1.2, z, tw * 3.2, 2.4, tw * 3.2, STONE_D, ry);
    put(b, UNIT.cyl, x, y + h * 0.42, z, tw * 1.3, h * 0.84, tw * 1.3, IRON, ry);
    put(b, UNIT.cone, x, y + h * 0.92, z, tw * 1.1, h * 0.18, tw * 1.1, IRON, ry);
    const g = cb.get(x, z, 'glow');
    for (let k = 0; k < 3; k++) {
      const rr = tw * (5.2 - k * 1.2);
      put(g, UNIT.ring, x, y + h * (0.34 + k * 0.19), z, rr, rr, rr, k === 1 ? FIRE : CRIMSON, ry + k, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3);
    }
    put(g, UNIT.octa, x, y + h * 1.03, z, tw * 0.5, tw * 0.8, tw * 0.5, CRIMSON);
  } else {
    // a white tower snapped off, leaning, its bands lit
    const h = r * (0.9 + rnd() * 1.2);
    const tw = r * (0.18 + rnd() * 0.1);
    const lean = (rnd() - 0.5) * 0.35;
    put(b, UNIT.cyl, x, y + h / 2, z, tw, h, tw, WHITE, ry, lean, (rnd() - 0.5) * 0.2);
    for (let k = 1; k < 4; k++) put(cb.get(x, z, 'glow'), UNIT.cyl, x + Math.sin(lean) * h * (k / 4 - 0.5) * 0.0, y + (h * k) / 4, z, tw * 1.03, 0.25, tw * 1.03, CYAN, ry, lean, 0);
  }
}

/** Rocks hanging all round at every height, out to the horizon; the ruins of both worlds on the big ones. */
function islands(ctx) {
  const { track, rnd, centre } = ctx;
  const count = ctx.lite ? 26 : 44;
  let made = 0;
  for (let tries = 0; made < count && tries < count * 6; tries++) {
    const a = rnd() * Math.PI * 2;
    const dist = 230 + rnd() * 520;
    const x = centre.x + Math.cos(a) * dist;
    const z = centre.z + Math.sin(a) * dist;
    if (near(track, x, z) < 45) continue;
    const r = 9 + rnd() * (dist > 450 ? 34 : 22);
    const y = centre.y - 30 + rnd() * 110;
    const { rnd: rr, ry } = rock(ctx, x, y, z, r, 9000 + tries);
    if (r > 14) {
      const pick = rr();
      ruinOn(ctx, x, y, z, r, pick < 0.42 ? 'fort' : pick < 0.72 ? 'tower' : 'rings', rr, ry);
    }
    made++;
  }
  // smaller ones between the ring and the throne
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + rnd() * 0.4;
    const dist = 70 + rnd() * 40;
    const x = centre.x + Math.cos(a) * dist;
    const z = centre.z + Math.sin(a) * dist;
    if (near(track, x, z) < 30) continue;
    rock(ctx, x, centre.y - 14 + rnd() * 22, z, 4 + rnd() * 6, 7000 + k);
  }
}

// ------------------------------------------------------------------ the throne

/** The throne island in the middle of the ring: steps up to a stone throne, green glyphs in its back, fire round it, a beam into the sky. */
function throne(ctx) {
  const { track, cb, centre, group, update } = ctx;
  const x = centre.x;
  const z = centre.z;
  const y = centre.y - 6; // (its top a little under the road's: seen from the ring)
  const R = 40;
  const b = cb.get(x, z, 'plain');
  // the rock
  put(b, UNIT.disc, x, y - 2, z, R, 4, R, ROCK_TOP);
  put(b, rockGeo(0, ctx.lite ? 1 : 2), x, y - 3.6, z, R * 1.02, 64, R * 1.02, ROCK[0], 0.3);
  put(b, rockGeo(1, ctx.lite ? 1 : 2), x + 14, y - 4, z - 8, R * 0.55, 36, R * 0.55, ROCK[1], 1.1);
  put(b, rockGeo(2, ctx.lite ? 1 : 2), x - 16, y - 4, z + 10, R * 0.5, 44, R * 0.5, ROCK[2], 2.1);
  // facing the landing (the way in to the world)
  const f = track.frameAt(6, {});
  const face = Math.atan2(f.x - x, f.z - z);
  const fx = Math.sin(face);
  const fz = Math.cos(face);
  // the steps up to the dais
  for (let k = 0; k < 5; k++) put(b, UNIT.disc, x, y + 0.5 + k * 0.9, z, 22 - k * 3.4, 0.9, 22 - k * 3.4, k % 2 ? STONE : STONE_D);
  const top = y + 4.5;
  // a ring of broken pillars
  for (let k = 0; k < 10; k++) {
    const a = face + (k / 10) * Math.PI * 2 + Math.PI / 10;
    const h = k % 3 === 0 ? 4 + (k % 4) : 10 + (k % 5) * 2.5;
    put(b, UNIT.cyl, x + Math.sin(a) * 30, y + h / 2, z + Math.cos(a) * 30, 1.5, h, 1.5, k % 2 ? STONE : STONE_D);
  }
  // the throne itself (thronePieces): the seat, the back's lower half, its upper half (what
  // breaks off and falls when he's beaten), the glyphs cut into its face, the cracks
  const T = (dx, dz) => [x + fx * dz + fz * dx, z + fz * dz - fx * dx];
  const S = 3.2; // (big: it reads from the ring, 130 m off)
  const th = (ctx.throne = { x, z, y: top, face, S, fx: { crack: 0, topple: 0, beam: 1, glyph: 1, fire: 1, earth: 0 } });
  thronePieces(ctx, th, T);
  // braziers, green fire (their flames a mesh of their own: out when he's beaten, roaring when he takes the throne)
  const flame = new THREE.MeshBasicMaterial({ color: GREEN, toneMapped: false });
  th.fires = [];
  for (const [dx, dz] of [[-12, 6], [12, 6], [-12, -10], [12, -10]]) {
    const [bx, bz] = T(dx, dz);
    put(b, UNIT.cyl, bx, top + 1, bz, 0.7, 2, 0.7, IRON);
    put(b, UNIT.cyl, bx, top + 2.1, bz, 1.4, 0.3, 1.4, IRON);
    const fg = new THREE.Mesh(UNIT.cone, flame);
    fg.position.set(bx, top + 2.1 + 1.1, bz);
    fg.scale.set(1, 2.2, 1);
    fg.castShadow = false;
    group.add(fg);
    th.fires.push(fg);
  }
  // the beam out of the throne's back up into the sky: what pulls the other Earth down
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    side: THREE.DoubleSide,
    uniforms: { t: { value: 0 }, uOn: { value: 1 }, uCut: { value: 0 } },
    vertexShader: /* glsl */ `
      varying float vY; varying vec3 vN, vV;
      void main() {
        vY = uv.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float t, uOn, uCut;
      varying float vY; varying vec3 vN, vV;
      void main() {
        float edge = pow(abs(dot(vN, vV)), 2.0);
        float pulse = 0.7 + 0.3 * sin(t * 4.0 - vY * 40.0);
        float a = edge * pulse * (0.3 + 0.7 * smoothstep(1.0, 0.0, vY));
        // (dying: cut off from the throne up, the light left in the sky running away up it)
        a *= smoothstep(uCut, uCut + 0.06, vY);
        vec3 col = mix(vec3(0.4, 1.0, 0.6), vec3(1.0, 0.25, 0.35), smoothstep(0.2, 0.9, vY));
        gl_FragColor = vec4(col * a * uOn, 1.0);
      }`,
  });
  const [bx, bz] = T(0, -1.3 * S);
  const h = 700;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(4, 1.6, h, 16, 1, true), beamMat);
  beam.position.set(bx, top + 7 * S + h / 2, bz);
  beam.frustumCulled = false;
  beam.renderOrder = 6;
  group.add(beam);
  update.push((dt, t) => {
    const f = th.fx;
    beamMat.uniforms.t.value = t;
    // (beam: 1 as it is, up to 2.5 flared wide and bright; below 1 dying, cut away from the bottom)
    beamMat.uniforms.uOn.value = f.beam >= 1 ? f.beam : f.beam > 0 ? 0.55 + 0.45 * Math.sin(t * 61) * Math.sin(t * 23) : 0;
    beamMat.uniforms.uCut.value = f.beam >= 1 ? 0 : 1 - f.beam;
    beam.visible = f.beam > 0.001;
    beam.scale.set(Math.max(1, f.beam), 1, Math.max(1, f.beam));
    for (const fg of th.fires) {
      const k = f.fire * (0.92 + 0.08 * Math.sin(t * 13 + fg.position.x));
      const w = Math.sqrt(Math.max(0, f.fire));
      fg.scale.set(Math.max(0.001, w), Math.max(0.001, 2.2 * k), Math.max(0.001, w));
      fg.position.y = top + 2.1 + 1.1 * Math.max(0.001, k);
      fg.visible = f.fire > 0.01;
    }
  });
}

/**
 * The throne (the Doomsday fight's last shot sits on it: race/ThroneCine.js): dark stone, gold
 * trimmed, the event's green glyphs cut into its back and lit from inside (our own marks, no
 * film's), its cushion green. Built as pieces that move: the seat and the back's lower half
 * stand; the back's upper half (spikes, crest) can break off along the crack and fall behind
 * (fx.topple); the glyphs burn green, flicker crimson and go dark (fx.glyph, fx.crack), or blaze
 * when he takes the throne. th gets: seatY, seatAt (the cushion's middle), parts.
 */
function thronePieces(ctx, th, T) {
  const { group, update } = ctx;
  const { x, z, y: top, face, S } = th;
  const fxx = Math.sin(face);
  const fzz = Math.cos(face);
  // (painted as the rest of the city is, lit by its sky; the high-quality build's cracked stone on it: World._eventSurfaces)
  const stone = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true }), { paint: 0.6, grime: 1.2 });
  stone.userData.ruin = true;
  // (old gold, dulled and dark in the creases: bright gold under this sky reads as orange plastic)
  const gold = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, color: new THREE.Color('#8f7436'), emissive: new THREE.Color('#140d03') }), { paint: 0.3, grime: 1 });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  // (each piece its own group, about where it turns: what breaks off turns about the crack's back edge)
  const piece = (px, py, pz) => {
    const gr = new THREE.Group();
    gr.position.set(px, py, pz);
    gr.rotation.y = face;
    group.add(gr);
    return gr;
  };
  const build = (gr, fill) => {
    const cb = new ChunkedBuilder(1000);
    fill((key) => cb.get(0, 0, key));
    cb.build(gr, { stone, gold, glow }, new Set(['stone', 'gold']));
    gr.traverse((o) => o.isMesh && o.material === glow && (o.castShadow = false));
  };
  // (in a piece: dx across, dy up from the dais, dz out from the throne's middle, its own place taken off)
  const crackY = 4.05 * S;
  const backZ = -1.3 * S;
  const seat = piece(x, top, z);
  build(seat, (b) => {
    b('stone').box(0, 0.4 * S, 0, 3.4 * S, 0.8 * S, 2.8 * S, 0, STONE_D);
    b('stone').box(0, 1.2 * S, 0, 3.6 * S, 0.8 * S, 3 * S, 0, STONE_T);
    b('gold').box(0, 1.6 * S, 1.5 * S, 3.62 * S, 0.06 * S, 0.06 * S, 0, WHITE);
    for (const sd of [-1, 1]) {
      b('stone').box(sd * 1.7 * S, 2.1 * S, -0.1 * S, 0.42 * S, 0.3 * S, 2.6 * S, 0, STONE_T);
      b('gold').box(sd * 1.7 * S, 2.27 * S, -0.1 * S, 0.44 * S, 0.05 * S, 2.62 * S, 0, WHITE);
      b('stone').box(sd * 1.7 * S, 1.4 * S, 1.05 * S, 0.36 * S, 1.2 * S, 0.36 * S, 0, STONE_D);
      // (an arm's end: a gold claw over the stone)
      b('gold').box(sd * 1.7 * S, 2.2 * S, 1.22 * S, 0.5 * S, 0.22 * S, 0.24 * S, 0, WHITE);
    }
    // the cushion: the house green, lit a little from inside (the event's colour)
    b('glow').box(0, 1.66 * S, 0.1 * S, 3 * S, 0.14 * S, 2.4 * S, 0, new THREE.Color(0.08, 0.5, 0.22));
    // the back's lower half, up to the crack
    b('stone').box(0, (1.5 * S + crackY) / 2, backZ, 3.8 * S, crackY - 1.5 * S, 0.6 * S, 0, STONE_T);
    for (const sd of [-1, 1]) b('gold').box(sd * 1.92 * S, (1.5 * S + crackY) / 2, backZ, 0.1 * S, crackY - 1.5 * S, 0.66 * S, 0, WHITE);
  });
  const topH = 7.3 * S - crackY;
  // what breaks off: hinged at the crack's back edge (it falls back, away from the dais's front)
  const hingeZ = backZ - 0.3 * S;
  const upper = piece(x + fxx * hingeZ, top + crackY, z + fzz * hingeZ);
  build(upper, (b) => {
    const dz = backZ - hingeZ;
    b('stone').box(0, topH / 2, dz, 3.8 * S, topH, 0.6 * S, 0, STONE_T);
    for (const sd of [-1, 1]) b('gold').box(sd * 1.92 * S, topH / 2, dz, 0.1 * S, topH, 0.66 * S, 0, WHITE);
    b('gold').box(0, topH + 0.03 * S, dz, 3.86 * S, 0.08 * S, 0.66 * S, 0, WHITE);
    // the spikes along its top, the crown crest's in the middle
    for (let k = -2; k <= 2; k++) {
      const hh = (k === 0 ? 2.2 : 1.3) * S;
      put(b(k === 0 ? 'gold' : 'stone'), UNIT.cone, k * 0.8 * S, topH + hh / 2 + (k === 0 ? 0.3 * S : 0), dz, 0.22 * S, hh, 0.22 * S, k === 0 ? WHITE : STONE_D);
    }
    // (the crest: a gold diamond in the glyphs' ring, high on the back)
    put(b('gold'), UNIT.octa, 0, 6.22 * S - crackY, dz + 0.33 * S, 0.42 * S, 0.58 * S, 0.07 * S, WHITE);
  });
  // the glyphs cut into the back's face, lower and upper halves (one texture: each half its rows)
  const glyphs = glyphTexture();
  const glyphMat = (v0, v1) => {
    const m = new THREE.MeshBasicMaterial({ map: glyphs.tex, color: new THREE.Color(0.3, 1.9, 0.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
    m.userData.v = [v0, v1];
    return m;
  };
  const panel = (gr, y0, y1, dz, v0, v1) => {
    const geo = new THREE.PlaneGeometry(3.2 * S, y1 - y0);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, v0 + uv.getY(i) * (v1 - v0));
    const m = new THREE.Mesh(geo, glyphMat(v0, v1));
    m.position.set(0, (y0 + y1) / 2, dz);
    m.renderOrder = 3;
    gr.add(m);
    return m;
  };
  const face0 = backZ + 0.31 * S;
  const lo = 1.9 * S;
  const hi = 7.0 * S;
  const split = (crackY - lo) / (hi - lo);
  const gLo = panel(seat, lo, crackY, face0, 0, split);
  const gHi = panel(upper, 0, hi - crackY, face0 - hingeZ, split, 1);
  // the cracks over them: crimson light in a jagged web, from where his wreck strikes up the back
  const cracks = crackTexture();
  const crackMat = new THREE.MeshBasicMaterial({ map: cracks, color: new THREE.Color(2.4, 0.3, 0.4), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  const crackPanel = (gr, y0, y1, dz, v0, v1) => {
    const geo = new THREE.PlaneGeometry(3.7 * S, y1 - y0);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, v0 + uv.getY(i) * (v1 - v0));
    const m = new THREE.Mesh(geo, crackMat);
    m.position.set(0, (y0 + y1) / 2, dz + 0.02);
    m.renderOrder = 4;
    gr.add(m);
  };
  const c0 = 1.5 * S;
  const c1 = 7.3 * S;
  const cs = (crackY - c0) / (c1 - c0);
  crackPanel(seat, c0, crackY, face0, 0, cs);
  crackPanel(upper, 0, c1 - crackY, face0 - hingeZ, cs, 1);
  th.seatY = top + 1.73 * S;
  th.seatAt = new THREE.Vector3(x + fxx * 0.1 * S, th.seatY, z + fzz * 0.1 * S);
  th.parts = { seat, upper };
  const up0 = upper.position.clone();
  const GREEN_G = new THREE.Color(0.2, 1.25, 0.45);
  const RED_G = new THREE.Color(2.2, 0.25, 0.32);
  update.push((dt, t) => {
    const f = th.fx;
    // the glyphs: green as they are; crimson flicker as it cracks; dark when it's dead; ablaze when he sits
    const lit = f.glyph <= 0 ? 0 : f.glyph * (f.crack > 0 && f.crack < 1 ? 0.45 + 0.55 * Math.abs(Math.sin(t * 37) * Math.sin(t * 11)) : 0.85 + 0.15 * Math.sin(t * 2.4));
    for (const m of [gLo.material, gHi.material]) {
      m.color.copy(GREEN_G).lerp(RED_G, Math.min(1, f.crack * 1.4)).multiplyScalar(lit);
      m.visible = lit > 0.002;
    }
    crackMat.opacity = Math.min(1, f.crack) * (f.glyph > 0 ? 1 : 0.35);
    crackMat.visible = f.crack > 0.001;
    // the upper half falling back off the crack: tipped over its hinge, dropping onto the steps behind
    const k = f.topple;
    upper.rotation.set(-1.5 * k * k, face, 0.18 * k, 'YXZ');
    upper.position.set(up0.x - fxx * 2.2 * k * k, up0.y - 5.5 * k * k, up0.z - fzz * 2.2 * k * k);
  });
}

/** The glyphs (ours: no film's marks): rows of angular cut signs, white on black, for the additive panels. */
function glyphTexture() {
  const W = 512;
  const H = 768;
  if (typeof document === 'undefined') return { tex: null };
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  const rnd = mulberry32(7331);
  g.strokeStyle = '#fff';
  g.lineCap = 'square';
  // the frame round them, and a ring round the crest's place
  g.lineWidth = 6;
  g.strokeRect(14, 14, W - 28, H - 28);
  g.lineWidth = 3;
  g.strokeRect(30, 30, W - 60, H - 60);
  g.beginPath();
  g.arc(W / 2, 120, 64, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(W / 2, 120, 44, 0, Math.PI * 2);
  g.stroke();
  // the signs: each a few strokes on a 3 x 4 grid, mirrored about a stem (so they read as a script)
  const sign = (cx, cy, sz) => {
    g.lineWidth = sz * 0.12;
    g.beginPath();
    g.moveTo(cx, cy - sz * 0.5);
    g.lineTo(cx, cy + sz * 0.5);
    const n = 2 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) {
      const y0 = cy + (Math.floor(rnd() * 5) / 4 - 0.5) * sz;
      const y1 = cy + (Math.floor(rnd() * 5) / 4 - 0.5) * sz;
      const w = (0.2 + rnd() * 0.25) * sz;
      for (const sd of [-1, 1]) {
        g.moveTo(cx, y0);
        g.lineTo(cx + sd * w, y1);
      }
    }
    g.stroke();
  };
  for (let row = 0; row < 9; row++) {
    const cy = 230 + row * 58;
    const n = row % 3 === 2 ? 4 : 5;
    for (let c = 0; c < n; c++) sign(W / 2 + (c - (n - 1) / 2) * 84, cy, 40);
    if (row % 3 === 2) {
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(60, cy + 32);
      g.lineTo(W - 60, cy + 32);
      g.stroke();
    }
  }
  // the crest's own sign in the ring
  sign(W / 2, 120, 62);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex };
}

/** A web of cracks across the back, from a strike low in the middle (white on black, additive). */
function crackTexture() {
  if (typeof document === 'undefined') return null;
  const W = 512;
  const H = 768;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  const rnd = mulberry32(90210);
  g.strokeStyle = '#fff';
  g.lineJoin = 'miter';
  const branch = (x, y, a, len, w, depth) => {
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    let px = x;
    let py = y;
    const steps = 6 + Math.floor(rnd() * 5);
    for (let k = 0; k < steps; k++) {
      a += (rnd() - 0.5) * 0.9;
      px += Math.sin(a) * (len / steps);
      py -= Math.cos(a) * (len / steps);
      g.lineTo(px, py);
      if (depth < 3 && rnd() < 0.3) branch(px, py, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), len * 0.5, w * 0.6, depth + 1);
    }
    g.stroke();
  };
  // (from the bottom middle, up and out; and the crack right across where the upper half breaks off)
  for (let k = 0; k < 7; k++) branch(W / 2 + (rnd() - 0.5) * 60, H - 10, (k - 3) * 0.32, 420 + rnd() * 260, 7, 0);
  const yc = H * (1 - 0.441); // (the crack's height up the panel: crackY over the back's span)
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(0, yc);
  for (let xx = 0; xx <= W; xx += 32) g.lineTo(xx, yc + (rnd() - 0.5) * 26);
  g.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ------------------------------------------------------------------ the landing

/** Where the second portal puts you down: a highway board split down the middle, NH 616 on one half, NH 828 on the other. */
function landing(ctx) {
  const { track, cb, group } = ctx;
  if (typeof document === 'undefined') return;
  const f = track.frameAt(70, {});
  const hw = track.hwAt(track.indexAt(70));
  const b = cb.get(f.x, f.z, 'plain');
  // the gantry over the road, broken: its left post the fort's stone, its right Sky City's white
  for (const side of [-1, 1]) {
    const x = f.x + f.rx * side * (hw + 1.4);
    const z = f.z + f.rz * side * (hw + 1.4);
    b.box(x, f.y + 4, z, 0.6, 8, 0.6, f.heading, side < 0 ? STONE : WHITE);
  }
  const mx = f.x + f.rx * hw * 0.35;
  const mz = f.z + f.rz * hw * 0.35;
  b.box(f.x, f.y + 8.1, f.z, (hw + 1.4) * 2, 0.4, 0.4, f.heading, IRON);
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 256;
  const g = cv.getContext('2d');
  // (the left half the fort's green board, the right Sky City's night blue, a crack between)
  g.fillStyle = '#0e3a22';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#16244e';
  g.fillRect(256, 0, 256, 256);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 8;
  g.strokeRect(6, 6, 500, 244);
  g.font = '700 64px sans-serif';
  g.textAlign = 'center';
  g.fillStyle = '#ffffff';
  g.fillText('NH 616', 128, 110);
  g.fillText('NH 828', 384, 110);
  g.font = '600 34px sans-serif';
  g.fillStyle = '#ffd24a';
  g.fillText('NO ROAD', 128, 180);
  g.fillText('NO ROAD', 384, 180);
  g.strokeStyle = '#ff4a62';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(258, 0);
  for (let y = 0; y <= 256; y += 32) g.lineTo(250 + ((y / 32) % 2) * 14, y);
  g.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.2), new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
  board.position.set(mx, f.y + 6.3, mz);
  board.rotation.set(0.12, f.heading + Math.PI, 0.05);
  group.add(board);
}

// ------------------------------------------------------------------ the sky

/** The other Earth hanging in the sky, oceans and land and cloud, crimson cracks over it, closer as the fight goes on. */
function otherEarth(ctx) {
  const { group, update, centre, track } = ctx;
  const mat = new THREE.ShaderMaterial({
    fog: false,
    depthWrite: false,
    uniforms: { t: { value: 0 }, uCalm: { value: 0 }, uSun: { value: new THREE.Vector3(0.55, 0.3, 0.78).normalize() } },
    vertexShader: /* glsl */ `
      varying vec3 vP, vN, vV;
      void main() {
        vP = position;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float t, uCalm;
      uniform vec3 uSun;
      varying vec3 vP, vN, vV;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float noise(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
      void main() {
        vec3 p = normalize(vP);
        vec3 N = normalize(vN);
        vec3 V = normalize(vV);
        float land = smoothstep(0.5, 0.56, fbm(p * 2.4 + 3.0));
        vec3 ocean = vec3(0.03, 0.11, 0.27);
        vec3 ground = mix(vec3(0.16, 0.27, 0.11), vec3(0.42, 0.34, 0.22), fbm(p * 6.0));
        // (ice at its poles, desert toward the middle)
        ground = mix(ground, vec3(0.55, 0.45, 0.3), smoothstep(0.55, 0.7, fbm(p * 3.0 + 7.0)) * (1.0 - abs(p.y)));
        vec3 col = mix(ocean, ground, land);
        col = mix(col, vec3(0.9, 0.93, 0.96), smoothstep(0.78, 0.86, abs(p.y)));
        float cloud = smoothstep(0.55, 0.75, fbm(p * 4.0 + vec3(t * 0.01, 0.0, 0.0)));
        col = mix(col, vec3(0.88), cloud * 0.8);
        // day and night: a soft terminator, the night side not black (the storm's own light on it)
        float sd = dot(N, uSun);
        float day = smoothstep(-0.12, 0.3, sd);
        col *= 0.07 + 0.93 * day * clamp(sd * 0.8 + 0.4, 0.0, 1.0);
        // its oceans catching the sun
        vec3 R = reflect(-uSun, N);
        col += vec3(1.0, 0.85, 0.7) * pow(max(dot(R, V), 0.0), 36.0) * (1.0 - land) * (1.0 - cloud) * day * 0.9;
        // its cities' lights on the night side, warm, along the coasts and in clusters
        float town = step(0.9, hash(floor(p * 210.0))) * smoothstep(0.45, 0.6, fbm(p * 9.0 + 2.0));
        col += vec3(1.0, 0.72, 0.4) * town * land * (1.0 - cloud * 0.8) * (1.0 - day) * 1.4;
        // the crimson cracks where it is breaking up, glowing; green breaking through some
        float c = abs(fbm(p * 5.0 + 11.0) - 0.5);
        float crack = smoothstep(0.03, 0.0, c);
        col += vec3(1.6, 0.18, 0.25) * crack * (0.6 + 0.4 * sin(t * 2.0 + p.x * 9.0)) * (1.0 - uCalm);
        float g = smoothstep(0.012, 0.0, abs(fbm(p * 3.0 + 29.0) - 0.5));
        col += vec3(0.3, 1.6, 0.6) * g * 0.6;
        // its air at the rim, blue on the day side, thin on the night's
        float rim = pow(1.0 - abs(dot(N, V)), 3.0);
        col += vec3(0.45, 0.7, 1.0) * rim * (0.15 + 0.75 * day);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), mat);
  earth.renderOrder = -7;
  earth.frustumCulled = false;
  // its atmosphere: a halo round the limb, fading out into the storm (the far side of a shell
  // a little bigger, drawn first: the planet over its middle)
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(1.08, 48, 24),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      side: THREE.BackSide,
      uniforms: { uSun: mat.uniforms.uSun },
      vertexShader: /* glsl */ `
        varying vec3 vN, vV;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal);
          vV = normalize(cameraPosition - w.xyz);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSun;
        varying vec3 vN, vV;
        void main() {
          float f = pow(max(0.0, -dot(normalize(vN), normalize(vV))), 6.0);
          float day = 0.25 + 0.75 * smoothstep(-0.3, 0.4, dot(-normalize(vN), uSun));
          gl_FragColor = vec4(vec3(0.35, 0.6, 1.0) * f * day * 0.9, 1.0);
        }`,
    })
  );
  halo.renderOrder = -8;
  halo.frustumCulled = false;
  earth.add(halo);
  // (hanging over the landing's way on, high: the first thing seen through the portal)
  const f = track.frameAt(6, {});
  const dir = new THREE.Vector3(Math.sin(f.heading + 0.35), 0.45, Math.cos(f.heading + 0.35)).normalize();
  const base = { dist: 1650, r: 380 };
  const place = (k) => {
    // (closer the longer the fight goes on in this world: k 0..1)
    const dist = base.dist - 380 * k;
    const r = base.r * (1 + 0.45 * k);
    earth.position.set(centre.x + dir.x * dist, centre.y + dir.y * dist, centre.z + dir.z * dist);
    earth.scale.setScalar(r);
  };
  place(0);
  earth.rotation.set(0.4, 0.2, -0.3);
  group.add(earth);
  ctx.earth = earth;
  let k = 0;
  let here = 0; // (s in this world: its own clock, from when it's raced in; World.time runs from the page's start)
  let fall = 0;
  let from = 0;
  update.push((dt, t) => {
    here += dt;
    mat.uniforms.t.value = t;
    earth.rotation.y += dt * 0.004;
    const e = ctx.throne?.fx.earth || 0;
    // (closer and closer while he fights; once he's down, backing away, its cracks going dark;
    // he on his throne, rushing in until it fills the sky, its cracks ablaze)
    if (e < 0) {
      k = Math.max(-0.6, k - dt * 0.35);
      mat.uniforms.uCalm.value = Math.min(1, mat.uniforms.uCalm.value + dt * 0.5);
    } else if (e > 0) {
      if (!fall) from = k;
      // (faster and faster: at 1.9 it's 930 m off, 700 m across, half the sky)
      fall = Math.min(1, fall + dt * 0.4 * e);
      k = from + (1.9 - from) * fall * fall;
      mat.uniforms.uCalm.value = -1.2 * fall;
    } else k = Math.min(1, here / 150);
    place(k);
  });
}

// ------------------------------------------------------------------ the red moon

/**
 * The red moon low in the storm, where the key light comes from (layouts/rift.js CRIMSON.sunDir;
 * the user's reference, 12 Dec): a painted disc, craters and dark seas, its glow round it.
 */
function redMoon(ctx) {
  if (typeof document === 'undefined') return;
  const { group, centre } = ctx;
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c = cv.getContext('2d');
  const rnd = mulberry32(7171);
  const R = S * 0.29;
  const halo = c.createRadialGradient(S / 2, S / 2, R * 0.9, S / 2, S / 2, S / 2);
  halo.addColorStop(0, 'rgba(255, 70, 48, 0.42)');
  halo.addColorStop(0.45, 'rgba(255, 40, 34, 0.12)');
  halo.addColorStop(1, 'rgba(255, 30, 30, 0)');
  c.fillStyle = halo;
  c.fillRect(0, 0, S, S);
  const disc = c.createRadialGradient(S / 2 - R * 0.3, S / 2 - R * 0.3, R * 0.1, S / 2, S / 2, R);
  disc.addColorStop(0, '#ff9468');
  disc.addColorStop(0.5, '#d8301e');
  disc.addColorStop(1, '#5a0709');
  c.fillStyle = disc;
  c.beginPath();
  c.arc(S / 2, S / 2, R, 0, Math.PI * 2);
  c.fill();
  c.save();
  c.clip();
  // (its dark seas, then craters with a lit rim)
  for (let k = 0; k < 9; k++) {
    c.fillStyle = `rgba(110, 14, 16, ${0.16 + rnd() * 0.16})`;
    c.beginPath();
    c.arc(S / 2 + (rnd() - 0.5) * R * 1.4, S / 2 + (rnd() - 0.5) * R * 1.4, R * (0.15 + rnd() * 0.3), 0, Math.PI * 2);
    c.fill();
  }
  for (let k = 0; k < 40; k++) {
    const x = S / 2 + (rnd() - 0.5) * R * 1.9;
    const y = S / 2 + (rnd() - 0.5) * R * 1.9;
    const r = R * (0.02 + rnd() * 0.07);
    c.fillStyle = 'rgba(90, 10, 12, 0.35)';
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(255, 170, 130, 0.25)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(x - r * 0.15, y - r * 0.15, r, Math.PI * 0.9, Math.PI * 1.6);
    c.stroke();
  }
  c.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false, transparent: true, toneMapped: false });
  mat.color.setScalar(1.1);
  const moon = new THREE.Sprite(mat);
  const dir = new THREE.Vector3(0.55, 0.3, 0.78).normalize();
  const dist = 1500;
  moon.position.set(centre.x + dir.x * dist, centre.y + dir.y * dist, centre.z + dir.z * dist);
  moon.scale.setScalar(470);
  moon.renderOrder = -8;
  moon.frustumCulled = false;
  group.add(moon);
  ctx.moon = moon;
  // (kept on the sky's own sun line from wherever the camera is: it is the sun's glow, world/sky.js)
  ctx.update.push((dt, t, camera) => camera && moon.position.copy(camera.position).addScaledVector(dir, dist));
}

/** Green tearing through the crimson storm: jagged rifts of light far off in the sky. */
function tears(ctx) {
  const { group, centre, rnd, update } = ctx;
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 2.0, 0.75), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide });
  const n = 5;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + rnd() * 0.8;
    const dist = 900 + rnd() * 250;
    const cx = centre.x + Math.cos(a) * dist;
    const cz = centre.z + Math.sin(a) * dist;
    const cy = 180 + rnd() * 220;
    const len = 160 + rnd() * 200;
    // a jagged ribbon down the sky, facing the middle of the ring
    const pts = [];
    let x = 0;
    for (let i = 0; i <= 12; i++) {
      x += (rnd() - 0.5) * 30;
      pts.push([x, -(i / 12) * len, (1 - Math.abs(i / 12 - 0.5) * 2) * 7 + 1.5]);
    }
    const pos = [];
    const idx = [];
    pts.forEach(([px, py, w], i) => {
      pos.push(px - w, py, 0, px + w, py, 0);
      if (i) idx.push((i - 1) * 2, i * 2, (i - 1) * 2 + 1, (i - 1) * 2 + 1, i * 2, i * 2 + 1);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(cx, cy, cz);
    m.rotation.y = Math.atan2(centre.x - cx, centre.z - cz);
    m.renderOrder = -6;
    m.frustumCulled = false;
    group.add(m);
  }
  update.push((dt, t) => (mat.opacity = 0.65 + 0.25 * Math.sin(t * 1.7) * Math.sin(t * 0.63)));
}
