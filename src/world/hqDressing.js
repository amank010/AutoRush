import * as THREE from 'three';
import { CROSS } from '../track/roadMesh.js';
import { mulberry32 } from './textures.js';
import { modelMaterial, propInstances } from './hqAssets.js';

/**
 * The high-quality build's real street things in every city drawn for
 * realism (world/looks.js; the user's GraphicUpgrade pack, as Bandung has
 * them, 2026-12-04), for the Indian cities (Bandung dresses its own streets,
 * world/bandung.js):
 *
 *  - on the building fronts the builders note (noteFront): split AC units
 *    hung under the windows of the flats and the floors over the shops, a
 *    few to a floor, plain and rusted, as every Indian street has them; a
 *    rolled-down steel shutter over some of the shop bays (the shop shut for
 *    the evening), now and then one sprayed;
 *  - along the lap's footpaths, at the back of them, clear of the trees, the
 *    lamps, the people and the side streets: bins, a utility cabinet now and
 *    then, a potted plant by a shop door, benches along Delhi's avenues and
 *    lawns, oil drums by the bazaars' shops.
 *
 * Each kind one draw per 70 m block (hqAssets.js propInstances). Nothing here
 * on phones (no world.hq there), so nothing here may change what an auto can
 * hit (an online race knocks down the same street in every browser): built
 * after the corridor's walls, only beyond them, out of every auto's reach,
 * and not solid.
 */

/**
 * A building front facing the street, for the dressing: the wall's face from (ax, az) to (bx, bz)
 * (its outward normal nx, nz), its foot at y0, its storeys, and what it is: 'shop' (shops below,
 * flats over them), 'flat' (homes or offices), 'tower' (a tall block: only its lower floors
 * dressed, the rest too far up to notice).
 */
export function noteFront(world, ax, az, bx, bz, nx, nz, y0, floors, kind) {
  if (!world?.fronts) return;
  const L = Math.hypot(bx - ax, bz - az);
  if (L < 2.5 || floors < 1) return;
  world.fronts.push({ ax, az, bx, bz, nx, nz, y0, floors, kind, L });
}

/** A box-shaped building (centre x, z, turned ry: local +z its front, w wide, d deep), noted by its front face. */
export function noteBoxFront(world, x, z, ry, w, d, y0, floors, kind) {
  if (!world?.fronts) return;
  const c = Math.cos(ry), s = Math.sin(ry);
  const fx = x + s * (d / 2), fz = z + c * (d / 2);
  noteFront(world, fx - c * (w / 2), fz + s * (w / 2), fx + c * (w / 2), fz - s * (w / 2), s, c, y0, floors, kind);
}

const STOREY = 3.2;
const MAX_AC = 2200;

/** Build every real thing for this city: returns a group (or null). */
export function buildHqDressing(world) {
  const lib = world.hq;
  if (!lib || world.track.layout.bandung || world.track.layout.bangkok) return null; // (these two have street furniture of their own)
  const rnd = mulberry32(9071);
  const P = lib.props;
  const group = new THREE.Group();
  group.name = 'hqDressing';
  const ac = [[], []];
  const shutters = [];
  const pots = [];
  frontDressing(world, rnd, ac, shutters, pots);
  const things = streetThings(world, rnd, pots);
  const add = (o) => o && group.add(o);
  ac.forEach((l, v) => add(propInstances(P.aircon[v], l, 'acUnits', false, 120)));
  add(shutterInstances(lib, shutters));
  add(propInstances(P.plant, pots, 'plants', false, 140));
  add(propInstances(P.bench, things.bench, 'benches'));
  things.trash.forEach((l, v) => add(propInstances(P.trash[v], l, 'bins')));
  add(propInstances(P.utility, things.utility, 'cabinets'));
  add(propInstances(P.barrel, things.barrel, 'drums'));
  things.poles.forEach((l, v) => add(propInstances(P.poles[v], l, 'poles', true, 300)));
  add(cableLines(things.cables));
  world.hqCounts = { ac: ac[0].length + ac[1].length, shutters: shutters.length, plants: pots.length, benches: things.bench.length, bins: things.trash[0].length + things.trash[1].length, cabinets: things.utility.length, drums: things.barrel.length, poles: things.poles[0].length + things.poles[1].length };
  return group.children.length ? group : null;
}

/** The fronts' AC units, shutters and the plants by the shop doors. */
function frontDressing(world, rnd, ac, shutters, pots) {
  const fronts = world.fronts || [];
  const variants = world.hq.shutters;
  let n = 0;
  for (const f of fronts) {
    const ux = (f.bx - f.ax) / f.L, uz = (f.bz - f.az) / f.L;
    const ry = Math.atan2(f.nx, f.nz);
    const at = (u, out) => [f.ax + ux * u + f.nx * out, f.az + uz * u + f.nz * out];
    const bays = Math.max(1, Math.round(f.L / 3.4));
    const bw = f.L / bays;
    // AC units: under the windows of the floors over the shops, and of the flats from the first floor
    // up (a tall block only its lower six floors), a third of the bays or so
    const top = Math.min(f.floors - 1, f.kind === 'tower' ? 6 : 5);
    const share = f.kind === 'tower' ? 0.22 : f.kind === 'shop' ? 0.36 : 0.3;
    for (let fl = 1; fl <= top && n < MAX_AC; fl++) {
      for (let k = 0; k < bays; k++) {
        if (rnd() > share) continue;
        const u = (k + 0.5) * bw + (rnd() < 0.5 ? -1 : 1) * bw * 0.22;
        const [x, z] = at(u, 0.02);
        ac[rnd() < 0.3 ? 1 : 0].push([x, f.y0 + fl * STOREY + 0.32, z, ry]);
        n++;
      }
    }
    if (f.kind !== 'shop') continue;
    // the shops below: some shut for the evening, their steel shutter down (one in four sprayed);
    // a plant in a pot by an open one's door now and then
    for (let k = 0; k < bays; k++) {
      const r = rnd();
      if (r < 0.3) {
        const graffiti = rnd() < 0.25;
        const pool = variants.map((s, i) => [s, i]).filter(([s]) => s.graffiti === graffiti);
        const [, variant] = pool[Math.floor(rnd() * pool.length)];
        const [x, z] = at((k + 0.5) * bw, 0.04);
        shutters.push([variant, x, f.y0 + 0.02, z, ry, bw - 0.4, 2.5]);
      } else if (r > 0.86) {
        const [x, z] = at((k + 0.5) * bw + (rnd() < 0.5 ? -1 : 1) * bw * 0.38, 0.45);
        if (world.occ.get(x, z) < 3) pots.push([x, f.y0 + 0.02, z, rnd() * Math.PI * 2, 0.8 + rnd() * 0.3]);
      }
    }
  }
}

/** The shutters, each scaled to its bay: one draw per variant. */
function shutterInstances(lib, shutters) {
  if (!shutters.length) return null;
  const g = new THREE.Group();
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), S = new THREE.Vector3();
  lib.shutters.forEach((sh, variant) => {
    const list = shutters.filter((t) => t[0] === variant);
    if (!list.length) return;
    sh.material ||= modelMaterial(sh);
    const im = new THREE.InstancedMesh(sh.geo, sh.material, list.length);
    // (its box no deeper than 18 cm: the shop's board, 25 cm out from the wall, stays in front of it)
    const kz = Math.min(1, 0.18 / sh.size.z);
    list.forEach(([, x, y, z, ry, w, h], k) => im.setMatrixAt(k, M4.compose(V.set(x, y, z), Q.setFromAxisAngle(Y, ry), S.set(w / sh.size.x, h / sh.size.y, kz))));
    im.computeBoundingSphere();
    im.castShadow = false;
    im.receiveShadow = true;
    im.name = 'rollerShutters';
    g.add(im);
  });
  return g;
}

// (the streets with their electricity still on poles, the wires slung pole to pole: Mahipalpur's bazaar,
// Paharganj and Ajmeri Gate, the old city, Indiranagar's roads. Lutyens' Delhi, Connaught Place, Cyber
// City, the expressway and Marine Drive have theirs underground)
const POLE_ZONES = new Set(['bazaar', 'paharganj', 'ajmeri', 'oldDelhi', 'cmh', 'double', 'hft']);
const POLE_SCALE = 1.4; // (the model's 6 m pole to an Indian street's 8.4 m)
const POLE_STEP = 34; // m from one to the next

/** The wires between the poles: each a sagging line from one arm's end to the next pole's, in eight pieces. */
function cableLines(cables) {
  if (!cables.length) return null;
  const pos = [];
  for (const [x0, y0, z0, x1, y1, z1, sag] of cables) {
    let px = x0, py = y0, pz = z0;
    for (let k = 1; k <= 8; k++) {
      const t = k / 8;
      const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      const y = y0 + (y1 - y0) * t - sag * 4 * t * (1 - t);
      pos.push(px, py, pz, x, y, z);
      px = x;
      py = y;
      pz = z;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x18181a }));
  lines.name = 'cables';
  return lines;
}

// (the zones where the lap's footpaths get benches: Delhi's avenues and lawns, Connaught Place)
const BENCH_ZONES = new Set(['rajpath', 'hexagon', 'lutyens', 'govt', 'parliament', 'cpcOuter', 'cpOuter', 'fortGreen', 'golf']);
// (the bazaars: drums and crates by the shops)
const BAZAAR_ZONES = new Set(['bazaar', 'paharganj', 'oldDelhi', 'station']);

/**
 * Along the lap: what stands at the back of a footpath, every so often, each side that has a
 * footpath of its own (a divided road's far side has the other carriageway's).
 */
function streetThings(world, rnd, pots) {
  const { track, occ } = world;
  const T = { bench: [], trash: [[], []], utility: [], barrel: [], poles: [[], []], cables: [] };
  if (track.layout.road === 'mountain') return T;
  const L = track.length;
  const fr = {};
  // (the trees as planted: a thing stands clear of a trunk)
  const trunks = [];
  for (const g of world.groves || []) for (let k = 0; k < g.n; k++) trunks.push(g.matrices[k * 16 + 12], g.matrices[k * 16 + 14]);
  const people = world.people || [];
  const clearOf = (x, z, r) => {
    for (let k = 0; k < trunks.length; k += 2) if ((trunks[k] - x) ** 2 + (trunks[k + 1] - z) ** 2 < (r + 1.1) ** 2) return false;
    for (const p of people) if ((p[0] - x) ** 2 + (p[1] - z) ** 2 < (r + 0.8) ** 2) return false;
    return !world.solids?.poleNear(x, z, r + 0.35);
  };
  const free = (x, z, r) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => occ.get(x + a, z + b) < 2) && !world.clear?.blocked?.(x, z, 0, 2.2, r);
  const mouthNear = (s, side, span) => [-span, 0, span].some((o) => track.mouth?.[track.indexAt((((s + o) % L) + L) % L)] & (side < 0 ? 1 : 2));
  const WALK = CROSS.WALK;
  // (a place on a footpath: off metres out from the kerb; face: the way a thing's +z looks to face the road)
  const spot = (s, side, off) => {
    s = ((s % L) + L) % L;
    const i = track.indexAt(s);
    track.frameAt(s, fr);
    const base = side > 0 && track.divided[i] ? CROSS.farWalkEnd - WALK : CROSS.HW + CROSS.CURB;
    const d = track.warpD(i, side * (base + off));
    return { s, i, d, x: fr.x + fr.rx * d, z: fr.z + fr.rz * d, y: track.y[i] + 0.22, face: Math.atan2(-side * fr.rx, -side * fr.rz), along: fr.heading, rx: fr.rx, rz: fr.rz };
  };
  // (out of reach: past the wall an auto drives between, track.wallL / wallR (world/corridor.js), by a margin)
  const pastWall = (p, r, side) => Math.abs(p.d) - r > (side < 0 ? track.wallL?.[p.i] : track.wallR?.[p.i]) + 0.6;
  const ok = (p, r, side) => pastWall(p, r, side) && free(p.x, p.z, r) && clearOf(p.x, p.z, r) && !mouthNear(p.s, side, 6);
  // (its footprint kept, so nothing else noted here lands on it; never solid: see above)
  const keep = (p, across, along) => occ.markRect(p.x, p.z, across + 0.4, along + 0.4, p.along, 2);
  const usable = (i, side) => !track.elevated[i] && !(track.underpassAt?.(i)) && !(side > 0 && (track.exD?.[i] || track.twin?.[i] || track.medianFence?.[i]));
  const zoneOf = (i) => {
    const z = track.zones[track.zoneIndex[i]];
    return z.kind || z.name;
  };
  for (let s = 9; s < L; s += 13) {
    for (const side of [-1, 1]) {
      const i = track.indexAt(s);
      if (!usable(i, side) || Math.abs(track.y[i]) > 0.6) continue;
      const zone = zoneOf(i);
      const r = rnd();
      if (BENCH_ZONES.has(zone) && r < 0.16) {
        // a bench facing the road, a bin beside it
        const p = spot(s, side, WALK - 0.7);
        if (!ok(p, 1.15, side)) continue;
        T.bench.push([p.x, p.y, p.z, p.face]);
        keep(p, 0.75, 2.1, 0.9, 'wood');
        const q = spot(s + 1.8, side, WALK - 0.45);
        if (ok(q, 0.35, side)) {
          T.trash[rnd() < 0.3 ? 1 : 0].push([q.x, q.y, q.z, q.face]);
          keep(q, 0.62, 0.62, 0.92, 'metal');
        }
        continue;
      }
      if (r < 0.2) {
        const p = spot(s, side, WALK - 0.45);
        if (!ok(p, 0.35, side)) continue;
        T.trash[rnd() < 0.35 ? 1 : 0].push([p.x, p.y, p.z, p.face + (rnd() - 0.5) * 0.6]);
        keep(p, 0.62, 0.62, 0.92, 'metal');
      } else if (r < 0.28) {
        // a utility cabinet, its back to the fronts
        const p = spot(s, side, WALK - 0.32);
        if (!ok(p, 0.6, side)) continue;
        T.utility.push([p.x, p.y, p.z, p.face]);
        keep(p, 0.45, 0.95, 1.12, 'metal');
      } else if (r < 0.36 && BAZAAR_ZONES.has(zone)) {
        // drums by a shop, one to three
        const n = 1 + Math.floor(rnd() * 3);
        for (let k = 0; k < n; k++) {
          const q = spot(s + k * 0.62, side, WALK - 0.4 - (k === 2 ? 0.55 : 0));
          if (!ok(q, 0.32, side)) break;
          T.barrel.push([q.x, q.y, q.z, rnd() * Math.PI * 2]);
          keep(q, 0.58, 0.58, 0.88, 'metal', true);
        }
      } else if (r < 0.42) {
        // a plant in a pot at the back of the footpath
        const p = spot(s, side, WALK - 0.5);
        if (!ok(p, 0.4, side)) continue;
        // (Gurugram's and Delhi's streets have open ground too: there only by somebody's wall, not alone on a footpath)
        if (world.real && ![1.2, 2, 2.8].some((o) => world.buildMask?.get(p.x + p.rx * side * o, p.z + p.rz * side * o))) continue;
        pots.push([p.x, p.y, p.z, rnd() * Math.PI * 2, 0.85 + rnd() * 0.3]);
        keep(p, 0.6, 0.6, 1.0, 'stone', true);
      }
    }
  }
  // the electricity poles of the streets that have them, every 34 m along the left, at the back of the
  // footpath, their arms across the street, three wires from each to the next (a run broken by a side
  // street, a tree's crown, a bridge starts again after it)
  const P = world.hq.props;
  let last = null;
  for (let s = 12; s < L; s += POLE_STEP) {
    const side = -1;
    const i = track.indexAt(s);
    // (a bazaar-style street has its own drawn poles and wires already: world/props.js)
    if (!POLE_ZONES.has(zoneOf(i)) || track.zones[track.zoneIndex[i]].style === 'bazaar' || !usable(i, side) || Math.abs(track.y[i]) > 0.6) {
      last = null;
      continue;
    }
    let p = spot(s, side, WALK - 1.1);
    if (!ok(p, 0.3, side) || !clearOf(p.x, p.z, 2.2)) p = spot(s + 6, side, WALK - 1.1);
    if (!ok(p, 0.3, side) || !clearOf(p.x, p.z, 2.2)) {
      last = null;
      continue;
    }
    const v = rnd() < 0.5 ? 0 : 1;
    T.poles[v].push([p.x, p.y, p.z, Math.atan2(-p.rz, p.rx), POLE_SCALE]);
    keep(p, 0.5, 0.5);
    const arm = P.poles[v].arm;
    const top = p.y + arm.y * POLE_SCALE;
    const ends = [-arm.x * 0.9, 0, arm.x * 0.9].map((u, k) => [p.x + p.rx * u * POLE_SCALE, top + (k === 1 ? 0.25 : 0.02), p.z + p.rz * u * POLE_SCALE]);
    if (last && Math.hypot(p.x - last.x, p.z - last.z) < POLE_STEP + 14) {
      ends.forEach(([x, y, z], k) => {
        const [x0, y0, z0] = last.ends[k];
        T.cables.push([x0, y0, z0, x, y, z, 0.45 + rnd() * 0.4]);
      });
    }
    last = { x: p.x, z: p.z, ends };
  }
  return T;
}
