import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { CROSS } from '../track/roadMesh.js';
import { geoFrame } from '../track/route.js';
import { makeGlowPoints } from './props.js';
import { addSignQuad, KOL_SHOPS, KOL_YEARS, KOL_REINDEER } from './signs.js';
import { mulberry32 } from './textures.js';
import { surfaceAt, SURF } from './corridor.js';
import { nearby } from './streetProps.js';
import { buildFronts } from './bandung.js';
import { inside } from './mumbai.js';
import { kolkataBuild, kolkataFloors } from './kolkataFronts.js';

/**
 * Park Street, Kolkata, dressed for Christmas (the Christmas event's track,
 * track/layouts/parkStreet.js; race/christmas.js), built from the map and from
 * photos of the real streets (Wikimedia Commons, 2026-12-21):
 *
 *  - every building on the map near the lap on its real outline, placed as
 *    Bandung's are (world/bandung.js buildFronts) but in Kolkata's own
 *    architecture (world/kolkataFronts.js): Park Street's arcaded mansions,
 *    the offices and towers of Camac Street, Shakespeare Sarani and
 *    Chowringhee at the map's heights, Queens Mansions' twin domes, the
 *    Asiatic Society's colonnade; shops' boards with invented names;
 *  - Chowringhee's west side the Maidan: no buildings, the footpath's iron
 *    railing, old trees on the grass, the statue at the corner;
 *  - rain trees leaning out over Camac Street and Shakespeare Sarani;
 *  - the lights Park Street puts up every December: a net of fairy lights
 *    across the street from front to front (green, warm white, cool white),
 *    the festival's gates (white snowflake branches either side of the
 *    CHRISTMAS oval, a bell under it), white stars and bells hung in the net,
 *    the fronts draped in net lights, the trees' trunks wound with lights;
 *    the net carries on round the corner past Allen Park;
 *  - Allen Park's Christmas fair: its gate on Camac Street, the tall tree lit
 *    from top to bottom, the stalls (each named for one of the eight reindeer),
 *    Santa's signpost to the North Pole.
 *
 * Everything lit is one 'lit' chunk (the emissive vertex colour material), one
 * 'net' chunk (fairy lights as a texture) and one set of glow points: a few
 * draws whatever the number of bulbs.
 */

const C = (h) => new THREE.Color(h);
// Park Street's fronts: cream, ochre, terracotta, butter, white, faded pink, stone
const PARK = ['#efe3c4', '#e8c98a', '#d9a07a', '#f2e6b8', '#f4f1e9', '#e9cfc4', '#d6d2c8'].map(C);
// Chowringhee's and Camac Street's offices: off-whites and sandstone
const OFFICE = ['#ece6d6', '#e3d3b0', '#d8cfc0', '#c9c3b5', '#efe9dc'].map(C);
// the lanes: weathered greys and tans
const LANES = ['#d9d2c4', '#cfc6b2', '#c8cdd0', '#e2d6be', '#bfb6a2'].map(C);

/** How Kolkata dresses (world/bandung.js BANDUNG_STYLE's shape). */
export const KOLKATA_STYLE = {
  name: 'kolkata',
  dress(kind) {
    if (kind === 'park') return 'braga';
    if (kind === 'camac' || kind === 'shakes' || kind === 'chowringhee') return 'office';
    return 'ruko';
  },
  walls: { braga: PARK, office: OFFICE, ruko: LANES },
  shopKey: 'kol_shop_',
  shops: KOL_SHOPS.length,
  yearKey: 'kol_year_',
  years: KOL_YEARS,
  // Kolkata's own architecture (world/kolkataFronts.js), and its heights
  build: kolkataBuild,
  floors: kolkataFloors,
  // (Chowringhee's left: the Maidan, open ground and trees, never a row of buildings)
  noInfill: (kind, side) => kind === 'chowringhee' && side < 0,
};

// the lights
const WARM = C('#ffd98a');
const BULBS = ['#ffd98a', '#ffe9b0', '#ff4a5e', '#ffd23f', '#5cff8a', '#ffe9b0'].map(C);
const STAR = C('#ffe27a');
const RED = C('#c4122f');
const WHITE = C('#f4f1ea');
const PINE = C('#14532d');
const PINE2 = C('#1d6b3a');
const GOLD = C('#e0b13c');
const WHITE_LED = C('#eef6ff');
const GOLD_LED = C('#ffd56a');
const TRUSS = C('#f2f2ee');
const ALLEN_PARK = [-58, -141]; // the park's middle (real metres, Kolkata's frame: the map's)

export function buildParkStreet(world) {
  const group = new THREE.Group();
  group.name = 'parkStreet';
  const fronts = buildFronts(world, KOLKATA_STYLE, 1883);
  if (fronts) group.add(fronts);
  group.add(maidan(world));
  streetTrees(world);
  group.add(christmas(world));
  return group;
}

/**
 * Chowringhee's west side, the Maidan (the lap's left, going north): no buildings, the
 * footpath's iron railing and the open ground behind it, big old trees across it; the
 * statue on its garlanded plinth at the Shakespeare Sarani corner (the map's).
 */
function maidan(world) {
  const { track, occ, solids } = world;
  const cb = new ChunkedBuilder(400);
  const group = new THREE.Group();
  group.name = 'parkStreet:maidan';
  const dice = mulberry32(1858);
  const m = track.layout.marks;
  const s0 = track.cpS[m.jln] + 30, s1 = track.cpS[m.parkSt] + track.length - 26;
  const fr = {};
  const RAIL = C('#1d2a24');
  const TIP = C('#b8913a');
  let last = null;
  for (let s = s0; s < s1; s += 2.5) {
    const ss = s % track.length;
    const i = track.indexAt(ss);
    if (track.mouth?.[i] & 1) {
      last = null;
      continue;
    }
    track.frameAt(ss, fr);
    const d = -(track.warpD(i, CROSS.walkEnd) + 0.25);
    const x = fr.x + fr.rx * d, z = fr.z + fr.rz * d;
    if (occ.get(x, z) >= 3) {
      last = null;
      continue;
    }
    const b = cb.get(x, z, 'plain');
    b.box(x, fr.y + 0.75, z, 0.12, 1.5, 0.12, fr.heading, RAIL);
    b.box(x, fr.y + 1.56, z, 0.07, 0.14, 0.07, fr.heading, TIP);
    if (last) {
      const mx = (x + last[0]) / 2, mz = (z + last[1]) / 2, len = Math.hypot(x - last[0], z - last[1]);
      const ry = Math.atan2(x - last[0], z - last[1]);
      for (const y of [0.3, 1.35]) b.box(mx, fr.y + y, mz, 0.06, 0.06, len, ry, RAIL);
      // (its bars between the posts)
      for (let k = 1; k < 6; k++) {
        const t = k / 6;
        b.box(last[0] + (x - last[0]) * t, fr.y + 0.82, last[1] + (z - last[1]) * t, 0.03, 1.05, 0.03, ry, RAIL);
      }
    }
    last = [x, z];
    // the Maidan's trees: rain trees and mahogany standing about in the grass
    if (dice() < 0.22) {
      const back = 7 + dice() * 26;
      const tx = fr.x + fr.rx * (d - back), tz = fr.z + fr.rz * (d - back);
      if (occ.get(tx, tz) < 2) world.treeRequests?.push({ type: 'trembesi', x: tx, z: tz, s: 1.0 + dice() * 0.4, lawn: true, tx: fr.tx, tz: fr.tz });
    }
  }
  // the statue at the corner (by the map's Indira Gandhi Statue): a plinth, a bronze figure, its garland
  {
    const ss = track.cpS[m.jln] + 23;
    const i = track.indexAt(ss);
    track.frameAt(ss, fr);
    const d = -(track.warpD(i, CROSS.walkEnd) + 6);
    const x = fr.x + fr.rx * d, z = fr.z + fr.rz * d;
    if (occ.get(x, z) < 3) {
      const b = cb.get(x, z, 'plain');
      const STONE = C('#d8d2c2'), BRONZE = C('#4a4038');
      b.box(x, 0.25, z, 3.4, 0.5, 3.4, fr.heading, STONE.clone().multiplyScalar(0.85));
      b.box(x, 1.6, z, 2.2, 2.2, 2.2, fr.heading, STONE);
      b.box(x, 2.8, z, 2.6, 0.25, 2.6, fr.heading, STONE.clone().multiplyScalar(0.9));
      const body = new THREE.CylinderGeometry(0.34, 0.62, 2.3, 10);
      b.addGeometry(body, new THREE.Matrix4().makeTranslation(x, 4.1, z), BRONZE);
      body.dispose();
      const head = new THREE.SphereGeometry(0.27, 10, 8);
      b.addGeometry(head, new THREE.Matrix4().makeTranslation(x, 5.5, z), BRONZE);
      head.dispose();
      const garland = new THREE.TorusGeometry(0.42, 0.09, 6, 16).rotateX(Math.PI / 2.3);
      b.addGeometry(garland, new THREE.Matrix4().makeTranslation(x, 4.7, z), C('#f29a18'));
      garland.dispose();
      occ.markCircle?.(x, z, 2, 3);
      solids?.offer?.(x, z, 1.7, 1.7, fr.heading, 0, 3, true, 'stone');
      world.landmarks?.push({ name: 'Maidan statue', x, z });
    }
  }
  cb.build(group, { plain: world.mats.plain }, new Set(['plain']));
  return group;
}

/**
 * The streets' trees (the photos: rain trees and mahogany along Camac Street and Shakespeare
 * Sarani, close set, their crowns over the road; fewer on Park Street; Chowringhee's east
 * footpath): at the kerb, both sides staggered, none in a side street's mouth.
 */
function streetTrees(world) {
  const { track, occ } = world;
  const dice = mulberry32(1911);
  const fr = {};
  const every = { park: 24, camac: 13, shakes: 12, chowringhee: 18 };
  const trees = (world.kolStreetTrees = []);
  const mouthNear = (s, side) => [-6, 0, 6].some((o) => track.mouth?.[track.indexAt((s + o + track.length) % track.length)] & (side < 0 ? 1 : 2));
  const start = track.cpS[track.layout.marks.start];
  for (let s = 30; s < track.length - 30; s += 1) {
    const i = track.indexAt(s);
    const kind = track.zones[track.zoneIndex[i]]?.kind;
    const gap = every[kind];
    if (!gap) continue;
    for (const side of [-1, 1]) {
      // (on Chowringhee only the east footpath: the Maidan has its own)
      if (kind === 'chowringhee' && side < 0) continue;
      const phase = side > 0 ? Math.round(gap / 2) : 0;
      if ((Math.round(s) + phase) % gap) continue;
      if (Math.abs(track.deltaS(s, start)) < 40 || mouthNear(s, side) || dice() < 0.15) continue;
      track.frameAt(s, fr);
      const d = side * track.warpD(i, CROSS.HW + CROSS.CURB + 0.95);
      const x = fr.x + fr.rx * d, z = fr.z + fr.rz * d;
      if (occ.get(x, z) >= 2 || trees.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 49)) continue;
      const park = kind === 'park';
      // (the rain tree that leans out over the road from the kerb, as Bandung's avenues: its crown
      // over the carriageway, clear of the fronts; vegetation.js. Local +x out over the road)
      const toward = side < 0 ? 1 : -1;
      const r = Math.atan2(-track.tx[i] * toward, -track.tz[i] * toward);
      world.treeRequests?.push({ type: 'trembesiLean', x, z, s: park ? 0.8 + dice() * 0.15 : 0.9 + dice() * 0.3, lawn: false, tx: fr.tx, tz: fr.tz, r });
      trees.push({ x, z, park });
    }
  }
}

function christmas(world) {
  const { track, occ, clear, solids, atlas, mats } = world;
  const lite = world.lite;
  const dice = mulberry32(1225 + track.N);
  const cb = new ChunkedBuilder(400);
  const group = new THREE.Group();
  group.name = 'parkStreet:christmas';
  const glowPos = [];
  const glowCol = [];
  const glow = (x, y, z, c) => {
    glowPos.push(x, y, z);
    glowCol.push(c.r, c.g, c.b);
  };
  const m4 = new THREE.Matrix4();
  const put = (geo, x, y, z, col, key = 'plain', sx = 1, sy = 1, sz = 1, ry = 0) => {
    m4.makeRotationY(ry).scale(new THREE.Vector3(sx, sy, sz)).setPosition(x, y, z);
    cb.get(x, z, key).addGeometry(geo, m4, col);
  };
  const fr = {};
  const m = track.layout.marks;
  const sAt = (mark) => track.cpS[m[mark]];
  const inRange = (s, a, b) => (a <= b ? s >= a && s <= b : s >= a || s <= b);
  const parkA = sAt('parkSt');
  const parkB = sAt('camac');
  /** Footpath at (s, side, d), nothing standing there (radius r): [x, y, z], or null. */
  const onWalk = (s, side, d, r = 0.3) => {
    const i = track.indexAt(s);
    if (track.elevated[i] || track.sunk?.[i]) return null;
    const h = surfaceAt(track, i, side * d);
    if (SURF.kind !== 'walk') return null;
    track.frameAt(s, fr);
    const x = fr.x + fr.rx * side * d;
    const z = fr.z + fr.rz * side * d;
    if (occ.get(x, z) >= 3 || clear.blocked(x, z, 0, 1, r)) return null;
    if (nearby(solids, x, z).some((c) => Math.hypot(c.x - x, c.z - z) < Math.max(c.hx, c.hz) + r)) return null;
    return [x, fr.y + h, z];
  };
  const lights = world.signals?.lights || [];
  const logo = atlas?.items.has('kol_gate_logo') ? atlas.get('kol_gate_logo') : null;

  const bulb = new THREE.IcosahedronGeometry(0.075, 0);
  const pole = new THREE.CylinderGeometry(0.07, 0.09, 1, 8);
  const lantern = new THREE.OctahedronGeometry(0.32, 0);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cone = new THREE.ConeGeometry(1, 1, lite ? 8 : 12);

  /** A string of bulbs from a to b, sagging, a glow every few. */
  const string = (a, b, sag, { gap = 0.34, every = 3, colours = BULBS } = {}) => {
    const n = Math.max(2, Math.round(a.distanceTo(b) / gap));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t);
      const z = a.z + (b.z - a.z) * t;
      const c = colours[k % colours.length];
      put(bulb, x, y, z, c, 'lit');
      if (k % every === 0) glow(x, y - 0.1, z, c);
    }
  };
  /** A light pole up to height h (dark green, a lit cap). */
  const post = (x, y, z, h) => {
    put(pole, x, y + h / 2, z, C('#1f3a2c'), 'plain', 1, h, 1);
    put(bulb, x, y + h + 0.1, z, STAR, 'lit', 2, 2, 2);
    glow(x, y + h + 0.15, z, STAR);
  };
  /** A five-pointed star of bulbs, radius r, upright, facing along (tx, tz). */
  const star = (x, y, z, r, tx, tz) => {
    const pts = [];
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + Math.PI / 2;
      const rr = k % 2 ? r * 0.42 : r;
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
    const rx = -tz, rz = tx; // (across the road: the star's face looks along it)
    for (let k = 0; k < 10; k++) {
      const [ax, ay] = pts[k];
      const [bx, by] = pts[(k + 1) % 10];
      const n = 4;
      for (let j = 0; j < n; j++) {
        const t = j / n;
        const u = ax + (bx - ax) * t;
        const v = ay + (by - ay) * t;
        put(bulb, x + rx * u, y + v, z + rz * u, STAR, 'lit', 1.3, 1.3, 1.3);
        if (j === 0) glow(x + rx * u, y + v, z + rz * u, STAR);
      }
    }
  };

  // ------------------------------------------------ Park Street's canopy of lights
  // (as the street has it, from photos of December 2014-2023: a net of fairy lights across
  // the whole street from front to front, a stretch green, a stretch warm white, a stretch
  // cool white; white outlines of stars and bells hung in it; every hundred metres or so a
  // gate across the road, white snowflake branches either side of the festival's oval; the
  // fronts draped in white net lights)
  const parkLen = (parkB - parkA + track.length) % track.length;
  const NET_TOP = 8.8; // m at the fronts (its middle sags a metre: over any auto, any camera)
  const NET_SAG = 1.1;
  const NETS = [C('#4dff7a'), C('#ffe3a8'), C('#cfe6ff'), C('#4dff7a'), C('#ffd6f2')];
  let strung = 0;
  {
    const SEG = 2; // m along the street per strip
    const ACROSS = lite ? 6 : 10;
    const allenEnd = (sAt('allen') + 70 - parkA + track.length) % track.length;
    for (let u = 6; u < allenEnd; u += SEG) {
      // (not over the turn into Camac Street itself: from Park Street's end to its first straight)
      if (u > parkLen - 16 && u < parkLen + 24) continue;
      const s0 = (parkA + u) % track.length, s1 = (parkA + u + SEG) % track.length;
      const i0 = track.indexAt(s0), i1 = track.indexAt(s1);
      const f0 = track.frameAt(s0, {}), f1 = track.frameAt(s1, {});
      const d0 = track.warpD(i0, CROSS.walkEnd) - 0.2, d1 = track.warpD(i1, CROSS.walkEnd) - 0.2;
      // (nothing overhead there: a sign gantry, a canopy)
      if (clear.blocked(f0.x, f0.z, NET_TOP - NET_SAG - 0.4, NET_TOP + 0.4, 2)) continue;
      const col = NETS[Math.floor(u / 46) % NETS.length];
      const net = cb.get(f0.x, f0.z, 'net');
      const P = (f, d, t) => [f.x + f.rx * d * (2 * t - 1), f.y + NET_TOP - NET_SAG * 4 * t * (1 - t), f.z + f.rz * d * (2 * t - 1)];
      for (let k = 0; k < ACROSS; k++) {
        const ta = k / ACROSS, tb = (k + 1) / ACROSS;
        // (a bulb every 0.4 m each way: the net)
        const va = (ta * 2 * d0) / 0.4, vb = (tb * 2 * d0) / 0.4;
        net.quad(P(f0, d0, ta), P(f1, d1, ta), P(f1, d1, tb), P(f0, d0, tb), [u / 0.4, va, (u + SEG) / 0.4, va, (u + SEG) / 0.4, vb, u / 0.4, vb], col, [0, -1, 0]);
      }
      strung++;
    }
  }
  // the outlines hung in it: stars and bells in white bulbs, over the middle of the road
  for (let u = 24; u < parkLen - 24; u += lite ? 48 : 24) {
    const ss = (parkA + u) % track.length;
    track.frameAt(ss, fr);
    const off = ((u / 24) % 3 - 1) * 3.2;
    const x = fr.x + fr.rx * off, z = fr.z + fr.rz * off;
    const y = fr.y + NET_TOP - NET_SAG - 1.5;
    if ((u / 24) % 2) star(x, y, z, 0.95, fr.tx, fr.tz);
    else bell(x, y, z, 1.0, fr.tx, fr.tz);
  }
  // the gates
  for (let u = 40; u < parkLen - 30; u += 96) {
    const ss = (parkA + u) % track.length;
    if (!lights.every((l) => Math.abs(track.deltaS(l.s, ss)) > 16)) continue;
    gate(ss);
  }
  // the fronts' net lights: every other one or so on Park Street, white (the odd one violet)
  for (const fz of world.kolFronts || []) {
    if (fz.i < 0 || !inRange(fz.i * track.ds, parkA, parkB) || dice() > 0.55) continue;
    const [ax, az, bx, bz, nx, nz, L] = fz.e;
    if (L < 5) continue;
    const top = Math.min(fz.H - 0.4, fz.G + 4 * 3.6);
    const out = 1.05;
    const col = (dice() < 0.2 ? C('#d9b8ff') : dice() < 0.5 ? C('#ffe9c4') : C('#e6f0ff')).multiplyScalar(0.75);
    const A = (y, t) => [ax + (bx - ax) * t + nx * out, y, az + (bz - az) * t + nz * out];
    const tx = bx - ax, tz = bz - az;
    const net = cb.get((ax + bx) / 2, (az + bz) / 2, 'net');
    const uv = [0, 0, L / 0.42, 0, L / 0.42, (top - fz.G - 1.3) / 0.42, 0, (top - fz.G - 1.3) / 0.42];
    // (wound to face the road: as bandung.js wallQuad)
    if (-tz * nx + tx * nz >= 0) net.quad(A(fz.G + 1.3, 0), A(fz.G + 1.3, 1), A(top, 1), A(top, 0), uv, col, [nx, 0, nz]);
    else net.quad(A(fz.G + 1.3, 1), A(fz.G + 1.3, 0), A(top, 0), A(top, 1), uv, col, [nx, 0, nz]);
  }

  /** A bell outline in bulbs (its bow, its lip, the clapper), facing along (tx, tz), hung from its top. */
  function bell(x, y, z, r, tx, tz) {
    const rx = -tz, rz = tx;
    const pts = [];
    for (let k = 0; k <= 16; k++) {
      const t = k / 16; // round the outline from the lip's left, over the crown, to the lip's right
      const a = Math.PI * (1 - t);
      const w = r * (0.55 + 0.45 * Math.abs(Math.cos(a)) ** 0.6) * Math.sign(Math.cos(a) || 1);
      const h = r * (0.15 + 1.2 * Math.sin(a));
      pts.push([t < 0.5 ? -Math.abs(w) : Math.abs(w), h]);
    }
    pts.push([r * 1.1, 0], [-r * 1.1, 0], pts[0]);
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1], [bx, by] = pts[k];
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 0.16));
      for (let j = 0; j < n; j++) {
        const t = j / n, u = ax + (bx - ax) * t, v = ay + (by - ay) * t;
        put(bulb, x + rx * u, y - r * 1.4 + v, z + rz * u, WHITE_LED, 'lit', 1.2, 1.2, 1.2);
        if (j === 0) glow(x + rx * u, y - r * 1.4 + v, z + rz * u, WHITE_LED);
      }
    }
    put(bulb, x, y - r * 1.55, z, GOLD_LED, 'lit', 2.6, 2.6, 2.6);
  }

  /**
   * A gate across Park Street at ss: white posts on both footpaths, a truss across at 7 m, the
   * festival's oval in its middle (its back the same: both ways), a bell under it, and white
   * snowflake branches out from the oval to the posts, bulb by bulb.
   */
  function gate(ss) {
    const i = track.indexAt(ss);
    track.frameAt(ss, fr);
    const d = track.warpD(i, CROSS.walkEnd) - 0.9;
    const A = onWalk(ss, -1, d, 0.5), B = onWalk(ss, 1, d, 0.5);
    if (!A || !B) return;
    const Y = 7.0;
    const span = Math.hypot(B[0] - A[0], B[2] - A[2]);
    const ry = Math.atan2(B[0] - A[0], B[2] - A[2]); // (a box's local z across the road)
    for (const p of [A, B]) {
      put(box, p[0], p[1] + Y / 2 + 0.4, p[2], TRUSS, 'plain', 0.36, Y + 0.8, 0.36, ry);
      put(box, p[0], p[1] + 0.2, p[2], C('#9a9a9a'), 'plain', 0.7, 0.4, 0.7, ry);
      occ.markCircle?.(p[0], p[2], 0.5, 3);
      solids?.pole?.(p[0], p[2], 0.3);
    }
    const mx = (A[0] + B[0]) / 2, mz = (A[2] + B[2]) / 2, my = Math.max(A[1], B[1]);
    // the truss: two chords and the zigzag between
    put(box, mx, my + Y, mz, TRUSS, 'plain', 0.12, 0.12, span, ry);
    put(box, mx, my + Y + 0.7, mz, TRUSS, 'plain', 0.12, 0.12, span, ry);
    const zig = Math.round(span / 0.9);
    for (let k = 0; k < zig; k++) {
      const t = (k + 0.5) / zig - 0.5;
      const x = mx + fr.rx * t * span, z = mz + fr.rz * t * span;
      put(box, x, my + Y + 0.35, z, TRUSS, 'plain', 0.06, 0.82, 0.06, ry);
    }
    // the oval, both faces
    if (logo) {
      const w = 6.2, h = w / logo.aspect;
      for (const f of [1, -1]) {
        const ox = mx - fr.tx * f * 0.16, oz = mz - fr.tz * f * 0.16; // (clear of the truss's own bars)
        addSignQuad(cb.get(ox, oz, 'neon'), logo, ox, my + Y + 0.35, oz, w, h, fr.heading + (f > 0 ? Math.PI : 0));
      }
      for (let k = 0; k < 28; k++) {
        const a = (k / 28) * Math.PI * 2;
        glow(mx + fr.rx * Math.cos(a) * w * 0.47, my + Y + 0.35 + Math.sin(a) * h * 0.19 * 1.0, mz + fr.rz * Math.cos(a) * w * 0.47, k % 2 ? C('#7fd0ff') : C('#9dffb8'));
      }
    }
    // the bell under it, gold, ringed in bulbs
    put(cone, mx, my + Y - 1.6, mz, GOLD, 'plain', 0.5, 0.9, 0.5);
    put(bulb, mx, my + Y - 2.1, mz, GOLD_LED, 'lit', 3, 3, 3);
    glow(mx, my + Y - 2.0, mz, GOLD_LED);
    // the snowflake branches: from the oval's edge out to the posts, a frond every metre or so
    const half = span / 2;
    const reach = half - 3.3;
    if (reach > 1) {
      for (const side of [-1, 1]) {
        const fronds = Math.max(2, Math.round(reach / 1.3));
        for (let q = 0; q < fronds; q++) {
          const c0 = 3.3 + (q / fronds) * reach; // (along the truss from the middle)
          const up = q % 2 ? 1 : -1;
          // a frond: a stem curving up (or down) and out, twigs off it both ways
          const stem = [];
          for (let k = 0; k <= 6; k++) {
            const t = k / 6;
            stem.push([c0 + t * 1.2, up * (0.15 + t * 1.25 - 0.35 * t * t)]);
          }
          const line = (pts) => {
            for (let k = 1; k < pts.length; k++) {
              const [a0, b0] = pts[k - 1], [a1, b1] = pts[k];
              const n = Math.max(1, Math.round(Math.hypot(a1 - a0, b1 - b0) / (lite ? 0.24 : 0.13)));
              for (let j = 0; j < n; j++) {
                const t = j / n, c = a0 + (a1 - a0) * t, h = b0 + (b1 - b0) * t;
                const x = mx + fr.rx * side * c, z = mz + fr.rz * side * c;
                put(bulb, x, my + Y + 0.35 + h, z, WHITE_LED, 'lit');
                if (j % 3 === 0) glow(x, my + Y + 0.35 + h, z, WHITE_LED);
              }
            }
          };
          line(stem);
          for (const k of [2, 4]) {
            const [sc, sh] = stem[k];
            for (const w of [-1, 1]) line([[sc, sh], [sc + 0.45, sh + up * 0.25 + w * 0.4]]);
          }
        }
      }
    }
  }

  // -------------------------------- the trees along Park Street, lights wound up their trunks
  for (const t of world.kolStreetTrees || []) {
    if (!t.park) continue;
    const turns = 5, n = lite ? 22 : 44, h = 4.2;
    for (let k = 0; k < n; k++) {
      const f = k / n, a = f * turns * Math.PI * 2;
      const r = 0.36 - f * 0.08;
      const c = k % 2 ? C('#6bff8f') : WHITE_LED;
      put(bulb, t.x + Math.cos(a) * r, 0.4 + f * h, t.z + Math.sin(a) * r, c, 'lit');
      if (k % 4 === 0) glow(t.x + Math.cos(a) * r, 0.4 + f * h, t.z + Math.sin(a) * r, c);
    }
  }

  // ------------------------------------------------ Allen Park's Christmas fair
  allenPark(world, { put, glow, star, string, cb, box, cone, bulb, atlas, dice });

  // ------------------------------------------------ a tree by the start line
  // (its whole crown off every stretch of the lap, not only off its own road: the line is just
  // before a tight corner, and at s 18 the tree's skirt and bulbs reached 1.2 m over the finish
  // straight's edge, solid at an auto's height. So from there on along the footpath to the first
  // spot with room, the crown no wider than the room; QA 22 Dec)
  {
    const H = 6.5, FULL = H * 0.36;
    const pj = { index: 0, s: 0, d: 0, y: 0 };
    // (the kerb's middle, where the road's wall stands once corridor.js has built it)
    const clear = (x, z) => (track.project(x, z, -1, pj), Math.abs(pj.d) - track.warpD(pj.index, CROSS.HW + CROSS.CURB / 2) > 0.15);
    const fits = (x, z, r) => { for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; if (!clear(x + Math.cos(a) * r, z + Math.sin(a) * r)) return false; } return clear(x, z); };
    let spot = null;
    for (const side of [1, -1]) {
      for (let s0 = 18; s0 <= 40 && !spot; s0 += 2) {
        const i = track.indexAt(s0);
        const d = track.warpD(i, CROSS.walkEnd) - 1.6;
        const at = onWalk(s0, side, d, 1.6);
        if (!at) continue;
        let r = FULL;
        while (r >= 1.8 && !fits(at[0], at[2], r + 0.05)) r -= 0.1;
        if (r >= 1.8) spot = { s0, at, r };
      }
    }
    if (spot) {
      const f0 = {};
      track.frameAt(spot.s0, f0);
      tree(spot.at[0], spot.at[1], spot.at[2], H, { put, glow, star, cone, bulb, dice, fr: f0, rMax: spot.r });
      world.kolStartTree = { s: spot.s0, r: +spot.r.toFixed(2) };
    }
  }

  cb.build(group, { plain: mats.plain, lit: mats.emissiveVC, signBoard: world.signMats.board, neon: world.signMats.neon, net: netMaterial() }, new Set());
  for (const g of [bulb, pole, lantern, box, cone]) g.dispose();
  const glows = makeGlowPoints(glowPos, glowCol, 0.7, mats.tex.glow);
  glows.name = 'parkStreet-glow';
  group.add(glows);
  world.glowMaterials.push(glows.material);
  world.festivalStats = { strung, glows: glowPos.length / 3 };
  return group;
}

/** A Christmas tree h m tall at (x, y, z): tiers of pine, baubles, bulbs spiralling up, the star; its skirt reaching at most rMax from the trunk. */
function tree(x, y, z, h, { put, glow, star, cone, bulb, dice, fr, rMax = Infinity }) {
  const base = Math.min(h * 0.36, rMax);
  const tiers = 5;
  for (let t = 0; t < tiers; t++) {
    const k = t / tiers;
    const r = base * (1 - k * 0.78);
    const th = h * 0.3;
    const cy = y + h * 0.1 + k * h * 0.78 + th / 2;
    put(cone, x, cy, z, t % 2 ? PINE2 : PINE, 'plain', r, th, r);
  }
  put(cone, x, y + h * 0.05, z, C('#5a3a22'), 'plain', 0.25, h * 0.12, 0.25); // (the trunk)
  // the lights, spiralling up round it, and the baubles
  const turns = 6;
  const n = Math.round(h * 16);
  for (let k = 0; k < n; k++) {
    const t = k / n;
    const a = t * turns * Math.PI * 2;
    const r = base * (1 - t * 0.85) + 0.05;
    const yy = y + h * 0.12 + t * h * 0.82;
    const c = BULBS[k % BULBS.length];
    put(bulb, x + Math.cos(a) * r, yy, z + Math.sin(a) * r, c, 'lit', 1.4, 1.4, 1.4);
    if (k % 3 === 0) glow(x + Math.cos(a) * r, yy, z + Math.sin(a) * r, c);
    if (k % 7 === 3) put(bulb, x + Math.cos(a + 1.3) * r * 0.97, yy - 0.2, z + Math.sin(a + 1.3) * r * 0.97, dice() < 0.5 ? RED : GOLD, 'plain', 3, 3, 3);
  }
  star(x, y + h + 0.45, z, h * 0.07, fr?.tx ?? 1, fr?.tz ?? 0);
}

/**
 * Allen Park's fair (just round the turn into Camac Street, on the left): the gate facing the
 * street, the big tree in the park's middle, eight stalls round it (each named for a reindeer),
 * Santa's signpost by the gate.
 */
function allenPark(world, k) {
  const { track, geo, occ } = world;
  const { put, glow, cb, box, atlas } = k;
  const { toGame } = geoFrame(track.layout.geo);
  const [px, pz] = toGame(...ALLEN_PARK);
  const park = (geo?.green || []).find((g) => g.kind === 'park' && inside(g.pts, px, pz));
  // the park's middle, and its edge nearest the lap: where the gate stands
  let cx = px, cz = pz;
  if (park) {
    let sx = 0, sz = 0;
    const n = park.pts.length / 2;
    for (let q = 0; q < n; q++) {
      sx += park.pts[q * 2];
      sz += park.pts[q * 2 + 1];
    }
    cx = sx / n;
    cz = sz / n;
  }
  const near = world.trackGrid?.nearest(cx, cz, {});
  if (!near) return;
  const i = near.i;
  const side = near.d < 0 ? -1 : 1;
  // the gate: on the footpath's back, facing the road
  const dGate = track.warpD(i, CROSS.walkEnd) + 1.2;
  const gx = track.x[i] + -track.tz[i] * side * dGate;
  const gz = track.z[i] + track.tx[i] * side * dGate;
  const gy = track.y?.[i] ?? 0;
  const rx = -track.tz[i], rz = track.tx[i];
  // (a box turned by `along` lies along the road; a board turned by `toRoad` faces it)
  const along = Math.atan2(-track.tz[i], track.tx[i]);
  const toRoad = Math.atan2(-rx * side, -rz * side);
  const W = 9;
  // two pillars, the beam, the board both ways, bulbs along it
  for (const f of [-1, 1]) {
    const x = gx + track.tx[i] * f * (W / 2), z = gz + track.tz[i] * f * (W / 2);
    put(box, x, gy + 2.6, z, C('#0f5a3a'), 'plain', 0.6, 5.2, 0.6, along);
    put(box, x, gy + 5.3, z, GOLD, 'plain', 0.75, 0.2, 0.75, along);
    occ.markCircle?.(x, z, 0.6, 3);
  }
  put(box, gx, gy + 5.6, gz, C('#0f5a3a'), 'plain', W + 0.6, 0.5, 0.5, along);
  const board = atlas?.items.has('kol_fair_gate') ? atlas.get('kol_fair_gate') : null;
  if (board) {
    const bw = W - 1, bh = bw / board.aspect;
    for (const f of [1, -1]) {
      const ox = gx - rx * side * f * 0.27, oz = gz - rz * side * f * 0.27;
      addSignQuad(cb.get(ox, oz, 'signBoard'), board, ox, gy + 5.6 + 0.3 + bh / 2, oz, bw, bh, toRoad + (f > 0 ? 0 : Math.PI));
    }
  }
  for (let q = 0; q <= 24; q++) {
    const u = (q / 24 - 0.5) * W;
    const x = gx + track.tx[i] * u, z = gz + track.tz[i] * u;
    const c = BULBS[q % BULBS.length];
    put(k.bulb, x, gy + 5.88, z, c, 'lit', 1.3, 1.3, 1.3);
    if (q % 2 === 0) glow(x, gy + 5.9, z, c);
  }
  // Santa's signpost beside the gate
  const sign = atlas?.items.has('kol_santa_sign') ? atlas.get('kol_santa_sign') : null;
  {
    const x = gx + track.tx[i] * (W / 2 + 1.6), z = gz + track.tz[i] * (W / 2 + 1.6);
    put(box, x, gy + 1.4, z, WHITE, 'plain', 0.12, 2.8, 0.12, along);
    if (sign) {
      const bw = 1.6, bh = bw / sign.aspect;
      for (const f of [1, -1]) {
        const ox = x - rx * side * f * 0.07, oz = z - rz * side * f * 0.07;
        addSignQuad(cb.get(ox, oz, 'signBoard'), sign, ox, gy + 2.3, oz, bw, bh, toRoad + (f > 0 ? 0 : Math.PI));
      }
    }
  }
  // the tree: in the park's middle, 12 m, lit top to bottom (seen over the gate from the road)
  tree(cx, gy, cz, 12, { ...k, fr: { tx: rx * side, tz: rz * side } });
  occ.markCircle?.(cx, cz, 4.5, 3);
  // eight stalls in a ring round it, their boards to the tree's side, each a reindeer's name
  for (let q = 0; q < 8; q++) {
    const a = (q / 8) * Math.PI * 2 + 0.3;
    const R = 10;
    const x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R;
    if (park && !inside(park.pts, x, z)) continue;
    const face = Math.atan2(cx - x, cz - z);
    put(box, x, gy + 0.55, z, C('#7b4a2a'), 'plain', 2.4, 1.1, 1.2, face);
    put(box, x, gy + 2.45, z, q % 2 ? RED : WHITE, 'plain', 2.8, 0.14, 1.8, face);
    for (const f of [-1, 1]) {
      const ox = x + Math.cos(face) * f * 1.15, oz = z - Math.sin(face) * f * 1.15;
      put(box, ox, gy + 1.3, oz, C('#5a3a22'), 'plain', 0.08, 2.5, 0.08, face);
    }
    const deer = atlas?.items.has('kol_deer_' + q) ? atlas.get('kol_deer_' + q) : null;
    const fx = Math.sin(face), fz = Math.cos(face);
    if (deer) addSignQuad(cb.get(x, z, 'signBoard'), deer, x + fx * 0.92, gy + 2.15, z + fz * 0.92, 1.8, 1.8 / deer.aspect, face);
    for (let b = 0; b <= 8; b++) {
      const u = (b / 8 - 0.5) * 2.6;
      const bx = x + Math.cos(face) * u + fx * 0.9, bz = z - Math.sin(face) * u + fz * 0.9;
      put(k.bulb, bx, gy + 2.35, bz, WARM, 'lit');
      if (b % 2 === 0) glow(bx, gy + 2.3, bz, WARM);
    }
    occ.markCircle?.(x, z, 1.6, 3);
  }
  world.landmarks?.push({ name: 'Allen Park', x: cx, z: cz });
}

export { KOL_REINDEER };

let NET = null;
/**
 * Fairy lights as a net: a bulb in every cell of a repeating texture (its UVs set the spacing),
 * added on top of what is behind, tinted by the vertex colour. One draw for the whole street's
 * canopy and every draped front; far off, the mipmaps blur the bulbs into a glow.
 */
function netMaterial() {
  if (NET) return NET;
  const S = 32;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c = cv.getContext('2d');
  c.fillStyle = '#000';
  c.fillRect(0, 0, S, S);
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  NET = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, color: new THREE.Color(2.0, 2.0, 2.0), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  NET.name = 'fairyNet';
  return NET;
}
