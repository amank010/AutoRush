import * as THREE from 'three';
import { isIndonesia, isThailand } from '../track/cities.js';
import { SHELTERS } from './cityPlan.js';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { CROSS } from '../track/roadMesh.js';
import { Crowd } from '../people/Crowd.js';
import { propModels } from './propModels.js';
import { addSignQuad } from './signs.js';
import { mulberry32 } from './textures.js';
import { Signals, CYCLE_T } from './signals.js';
import { signalSpots } from './realSignals.js';
import { surfaceAt, openWall, SURF } from './corridor.js';

const C = (h) => new THREE.Color(h);
const UP = new THREE.Vector3(0, 1, 0);
const STEEL = C('#5f6670');
const DARK = C('#23262b');
const WOOD = C('#9a6a3a');
const WOOD_DARK = C('#6e4a28');
const GLASS = C('#bfe6ef');
const ORANGE = C('#f0661c');
const WHITE = C('#f1eee6');
const FOOT = 0.22; // the footpath's top
const ADS = ['bb_chai', 'bb_samosa', 'bb_bollywood', 'bb_namaste', 'bb_autorush', 'bb_realestate'];

/**
 * Street furniture along the footpaths, every piece of it something an
 * auto can knock flat (a breakable, see Solids.begin): twin dustbins,
 * fruit carts (thelas), food stalls, bus stops, traffic signals where the
 * real map has them, road works fenced off with water-filled barriers and
 * cones, and plastic posts on the nose of a median. All on the kerb side of
 * the footpath, where a car swerving onto it meets them; the back of the
 * footpath is the lamps' and the trees'. Built after the city's set pieces
 * (it keeps clear of them) and before the lamps and trees (they keep clear
 * of it). People stand where there's a reason to: at a stall, a bus stop, a
 * metro station, a signal's crossing. Returns the group; world.signals
 * cycles the lights.
 */
export function buildStreetProps(world) {
  const { track, occ, atlas, solids } = world;
  const cb = new ChunkedBuilder(200);
  const rnd = mulberry32(9137 + track.N);
  const fr = {};
  const HW = CROSS.HW;
  const kerb = HW + CROSS.CURB; // the footpath's road edge
  const people = world.people || [];
  const lights = []; // traffic signals' lamps: { x, y, z, ry, phase }
  // who's out and about: at the carts, the bus stops, along the footpaths (with dice of their
  // own, pdice, never rnd: the props after them must come out the same on a phone, see Crowd)
  // (Gurugram's and Delhi's: one crowd with whoever walks there, gurugramStreet.js)
  const shared = world.real?.crowd, crowd = shared || new Crowd({ lite: world.lite, seed: 5521 + track.N });
  const spots = (world.gatherings ||= []); // [x, z] of what people stand round: carts, stalls, bus stops (a city's own shops already in it)
  const pdice = mulberry32(6607 + track.N);
  const proj0 = { index: 0, s: 0, d: 0, y: 0 };
  /**
   * Can someone stand here? A footpath or open ground: not the road, its kerb or a
   * side street's mouth, not a street, a lane or a building. Nor ground an auto can
   * drive over (NH-48's verge, on the way to the expressway): the corridor keeps
   * autos off people by walling them out, and that would close the road to them there.
   */
  const standable = (x, z) => {
    if (occ.get(x, z) >= 2) return false;
    track.project(x, z, -1, proj0);
    surfaceAt(track, proj0.index, proj0.d);
    if (SURF.kind === 'road' || SURF.kind === 'kerb') return false;
    // (nobody stands on a median the lap runs both sides of)
    if (proj0.d > 0 && track.twin?.[proj0.index] && proj0.d < track.twinD[proj0.index]) return false;
    return !driven();
  };
  /** Is the point just projected (proj0) on ground an auto can drive over? */
  const driven = () => {
    const wall = openWall(track, proj0.index, proj0.d < 0 ? -1 : 1);
    // (each street's own width: Park Street's and 100 Feet Road's wide stretches were taken for open
    // verges all along, and nine carts stood there with nobody at them, 28 Dec 2026)
    return wall > (track.hws ? track.hws[proj0.index] : HW) + 1 && Math.abs(proj0.d) < wall + 2;
  };
  /** Someone standing about, if they can stand there. */
  const person = (x, y, z, ry, s, opts) => {
    if (standable(x, z)) crowd.add(x, y, z, ry, s, opts);
  };
  /**
   * A cart nobody could stand at the usual side of (its back to a wall, its front on the kerb) isn't
   * left alone: whoever keeps it stands at its end, or as near as there is ground to stand on.
   * at: where it is, ry the way it faces, hx and hz its half length and depth.
   */
  const tend = (at, ry, hx, hz) => {
    // (everybody who is out, those a phone leaves undrawn too: the same street on both)
    if (crowd.spots.some((p) => Math.hypot(p[0] - at.x, p[1] - at.z) < 2.9)) return;
    const c = Math.cos(ry), n = Math.sin(ry);
    for (const easy of [false, true]) for (const [lx, lz] of [[-hx - 0.5, 0], [hx + 0.5, 0], [0, -hz - 0.45], [-hx - 0.5, -hz - 0.3], [hx + 0.5, -hz - 0.3], [0, hz + 0.6], [-hx - 0.9, -hz], [hx + 0.9, -hz], [-1, -hz - 0.8], [1, -hz - 0.8]]) {
      const x = at.x + lx * c + lz * n, z = at.z - lx * n + lz * c;
      if (easy) {
        // (its own ground and the shop front's count as taken: only a wall, the road, a post are in the way)
        if (world.buildMask?.get(x, z) === 1) continue;
        track.project(x, z, -1, proj0);
        surfaceAt(track, proj0.index, proj0.d);
        if (SURF.kind === 'road' || SURF.kind === 'kerb' || driven()) continue;
        if (nearby(solids, x, z).some((q) => Math.hypot(q.x - x, q.z - z) < Math.min(q.hx, q.hz) + 0.3)) continue;
      } else if (!standable(x, z)) continue;
      crowd.add(x, FOOT, z, Math.abs(lx) > hx ? ry + (lx < 0 ? 0.7 : -0.7) : lz < 0 ? ry : ry + Math.PI, 0.98, { clip: 'folded', body: 'man_shirt', work: true });
      return;
    }
  };
  /**
   * A spot on the footpath at (s, side), d from the road's middle, that someone could
   * stand on: at street level, nothing solid there, nobody else on it. Or null.
   */
  const footing = (s, side, d, taken = []) => {
    const i = track.indexAt(s);
    if (track.elevated[i] || track.sunk?.[i]) return null;
    track.frameAt(s, fr);
    // (d across the standard cross-section: onto this street's own widths, or a wide one puts it in the road)
    const w = track.warpD(i, side * d);
    const x = fr.x + fr.rx * w;
    const z = fr.z + fr.rz * w;
    if (!standable(x, z) || taken.some(([ox, oz]) => (ox - x) ** 2 + (oz - z) ** 2 < 0.8)) return null;
    if (nearby(solids, x, z).some((c) => Math.hypot(c.x - x, c.z - z) < Math.max(c.hx, c.hz) + 0.45)) return null;
    return [x, z];
  };

  /**
   * Room for a prop of radius r at (s, side, d)? (footpath, at grade, clear
   * of streets, crowds, everything). corner: it may stand right at a side
   * street's mouth (a signal), just not in it.
   */
  const room = (s, side, d, r, along = r, corner = false) => {
    for (let ds = -along - 6; ds <= along + 6; ds += 1) {
      const i = track.indexAt(s + ds);
      if (track.elevated[i] || track.sunk?.[i]) return false;
      if (Math.abs(ds) <= along + (corner ? 0.5 : 4) && track.mouth?.[i] & (side < 0 ? 1 : 2)) return false;
      if (Math.abs(ds) <= along + (corner ? 0.5 : 6) && ((side < 0 ? track.openL : track.openR)?.[i] || 0) > HW + 0.1) return false;
      if (side > 0 && (track.divided[i] || track.twin?.[i])) return false; // (the median: the far carriageway, or the lap's other leg)
    }
    track.frameAt(s, fr);
    // (d across the standard cross-section: onto this street's own widths, or a wide one puts it in the road)
    const w = track.warpD(track.indexAt(s), side * d);
    const x = fr.x + fr.rx * w;
    const z = fr.z + fr.rz * w;
    if (occ.get(x, z) >= 3) return false;
    // (a light's pole on Yaowarat's packed footpaths: people stand by it, as they do; three of the map's found no room 8 m from anyone)
    const alone = corner && isThailand(track.layout.city) ? 1.3 : 64;
    for (const [px, pz] of people) if ((px - x) ** 2 + (pz - z) ** 2 < alone) return false;
    if (world.clear.blocked(x, z, 0, 3.6, r)) return false;
    // not on top of anything already standing there (a metro pier, a kiosk)
    for (const c of nearby(solids, x, z)) if (Math.hypot(c.x - x, c.z - z) < r + Math.max(c.hx, c.hz) + 0.4) return false;
    return { x, z, fr: { ...fr } };
  };
  /**
   * Room for a cart or a stall, and the side it is on. On NH-48's right is the verge an auto may
   * cross to the expressway, where nobody stands (standable): five of its nine carts stood there
   * with no one at them. Over the road then, or none.
   */
  const pitchAt = (s, side, d, r, along) => {
    for (const sg of [side, -side]) {
      const at = room(s, sg, d, r, along);
      if (!at) break;
      track.project(at.x, at.z, -1, proj0);
      if (!shared || !driven()) return { at, side: sg };
    }
    return {};
  };
  /** A frame at (x, z) whose local +z faces ry (local +x along the road). */
  const local = (x, z, ry) => {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const W = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const q = new THREE.Quaternion();
    return {
      W,
      box(key, lx, y, lz, sx, sy, sz, col) {
        const [wx, wz] = W(lx, lz);
        cb.get(wx, wz, key).box(wx, y, wz, sx, sy, sz, ry, col);
      },
      geo(key, geom, lx, y, lz, col, tilt = null, scale = null) {
        const [wx, wz] = W(lx, lz);
        q.setFromAxisAngle(UP, ry);
        if (tilt) q.multiply(tilt);
        const m = new THREE.Matrix4().compose(new THREE.Vector3(wx, y, wz), q, scale || _one);
        cb.get(wx, wz, key).addGeometry(geom, m, col);
      },
      sign(item, lx, y, lz, w, back = true) {
        const [wx, wz] = W(lx, lz);
        addSignQuad(cb.get(wx, wz, 'signBoard'), item, wx, y, wz, w, w / item.aspect, ry, null, back);
      },
    };
  };
  /** Record one breakable prop: its looks (without per-box colliders) and its footprint. */
  const prop = (spec, build, footprint) => {
    solids.begin(spec);
    try {
      solids.quiet(build);
      for (const f of footprint) solids.offer(...f);
    } finally {
      solids.end();
    }
  };
  const faceRoad = (f, side) => Math.atan2(-side * f.rx, -side * f.rz);
  // a sea front (env.street 'seaface', Marine Drive): no market carts, stalls,
  // dug-up footpaths or made-up bus shelters; its own life is world/mumbai.js's
  const seaface = track.layout.env?.street === 'seaface';
  // (a city abroad, Indonesia's or Thailand's: none of India's street furniture, its twin bins, thelas,
  // panipuri carts, chai stalls, its hoardings or its traffic police; the city's own is its builder's)
  const abroad = isIndonesia(track.layout.city) || isThailand(track.layout.city);

  // the ice-cream men of a lane across a lawn, behind its railings by their carts (shortcuts.js)
  for (const [x, z, y, ry] of world.sellers || []) {
    crowd.add(x, y, z, ry, 0.97, { clip: pdice() < 0.5 ? 'idle' : 'folded', work: true, body: 'man_shirt' });
    spots.push([x, z]);
  }

  // ---------------------------------------------------------- dustbins
  // twin bins on a steel frame, green for wet waste and blue for dry
  const binGeo = new THREE.CylinderGeometry(0.24, 0.21, 0.62, 10);
  const lidGeo = new THREE.CylinderGeometry(0.255, 0.255, 0.06, 10);
  for (let s = 30 + rnd() * 30, n = 0; !abroad && s < track.length - 20; s += 70 + rnd() * 45, n++) {
    const side = n % 2 ? 1 : -1;
    const at = room(s, side, kerb + 0.55, 0.7);
    if (!at) continue;
    const ry = faceRoad(at.fr, side);
    const L = local(at.x, at.z, ry);
    prop({ kind: 'bin', mat: 'plastic', strength: 2.2, mass: 0.07, x: at.x, y: FOOT, z: at.z, ry, colors: [C('#2e9e4f'), C('#2f6fd6'), C('#d9d4c8')] }, () => {
      for (const sx of [-0.62, 0.62]) L.box('plain', sx, FOOT + 0.5, 0, 0.06, 1.0, 0.06, STEEL);
      L.box('plain', 0, FOOT + 0.92, 0, 1.3, 0.06, 0.06, STEEL);
      [[-0.32, '#2e9e4f'], [0.32, '#2f6fd6']].forEach(([lx, col]) => {
        L.geo('plain', binGeo, lx, FOOT + 0.55, 0, C(col));
        L.geo('plain', lidGeo, lx, FOOT + 0.89, 0, DARK);
        L.box('plain', lx, FOOT + 0.6, 0.22, 0.26, 0.12, 0.03, WHITE);
      });
    }, [[at.x, at.z, 0.66, 0.28, ry, FOOT, FOOT + 0.95, false, 'plastic']]);
    occ.markCircle(at.x, at.z, 1, 3);
  }

  // ------------------------------------------------------- fruit carts
  const fruit = new THREE.IcosahedronGeometry(0.1, 0);
  const wheel = new THREE.CylinderGeometry(0.36, 0.36, 0.06, 14);
  const hub = new THREE.CylinderGeometry(0.07, 0.07, 0.12, 8);
  const brolly = new THREE.ConeGeometry(0.95, 0.38, 8);
  const sideways = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const HEAPS = [['#ff9a1f', '#ffb347'], ['#d62828', '#b71c1c'], ['#ffd23f', '#f2c14e'], ['#7cb342', '#558b2f']];
  for (let s = 60 + rnd() * 80; !seaface && !abroad && s < track.length - 30; ) {
    const zone = track.zoneAt(s).style;
    const busy = zone === 'bazaar';
    const { at, side } = pitchAt(s, rnd() < 0.5 ? -1 : 1, kerb + 1.05, 1.15, 1.2);
    s += busy ? 110 + rnd() * 60 : 260 + rnd() * 160;
    if (!at) continue;
    const ry = faceRoad(at.fr, side);
    const L = local(at.x, at.z, ry);
    const heaps = [HEAPS[Math.floor(rnd() * 4)], HEAPS[Math.floor(rnd() * 4)]];
    const canopy = rnd() < 0.5 ? C('#e53935') : C('#1e88e5');
    prop({ kind: 'cart', mat: 'wood', strength: 3.5, mass: 0.22, x: at.x, y: FOOT, z: at.z, ry, colors: [WOOD, WOOD_DARK, canopy], fruit: heaps.flat().map(C) }, () => {
      // the bed, its rim and the handles
      L.box('plain', 0, FOOT + 0.86, 0, 1.9, 0.08, 1.0, WOOD);
      for (const lz of [-0.485, 0.485]) L.box('plain', 0, FOOT + 0.955, lz, 1.93, 0.13, 0.05, WOOD_DARK);
      for (const lx of [-0.935, 0.935]) L.box('plain', lx, FOOT + 0.955, 0, 0.05, 0.13, 0.93, WOOD_DARK);
      for (const lz of [-0.3, 0.3]) L.box('plain', 1.25, FOOT + 0.82, lz, 0.6, 0.04, 0.04, WOOD_DARK);
      // two big wheels under the middle, a prop leg at each end
      for (const lz of [-0.56, 0.56]) {
        L.geo('plain', wheel, 0, FOOT + 0.38, lz, DARK, sideways);
        L.geo('plain', hub, 0, FOOT + 0.38, lz, STEEL, sideways);
      }
      for (const lx of [-0.85, 0.85]) L.box('plain', lx, FOOT + 0.42, 0, 0.06, 0.84, 0.06, WOOD_DARK);
      // heaps of fruit
      heaps.forEach((cols, h) => {
        const cx = h ? 0.45 : -0.45;
        for (let layer = 0; layer < 3; layer++) {
          const r = 0.34 - layer * 0.11;
          const n = layer === 2 ? 1 : 7 - layer * 3;
          for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2 + layer;
            L.geo('plain', fruit, cx + Math.cos(a) * r * (layer === 2 ? 0 : 1), FOOT + 0.98 + layer * 0.13, Math.sin(a) * r * (layer === 2 ? 0 : 0.9), C(cols[k % 2]));
          }
        }
      });
      // the sun umbrella
      L.box('plain', -0.85, FOOT + 1.55, -0.4, 0.04, 1.4, 0.04, STEEL);
      L.geo('plain', brolly, -0.6, FOOT + 2.35, -0.25, canopy);
    }, [[at.x, at.z, 1.0, 0.56, ry, FOOT, FOOT + 1.3, false, 'wood']]);
    spots.push([at.x, at.z]);
    // the fruit seller beside the cart, someone picking over the fruit
    const [sx, sz] = L.W(-1.45, -0.1);
    person(sx, FOOT, sz, ry + 0.9, 0.98, { clip: pdice() < 0.5 ? 'folded' : 'talk', work: true });
    const buyers = busy ? 2 : 1 + Math.floor(pdice() * 2);
    for (let k = 0; k < buyers; k++) {
      const [bx, bz] = L.W(0.55 - k * 1.1 + (pdice() - 0.5) * 0.25, 1.05 + pdice() * 0.2);
      person(bx, FOOT, bz, ry + Math.PI + (pdice() - 0.5) * 0.5, 0.94 + pdice() * 0.1, { clip: k ? 'phone' : 'talk' });
    }
    tend(at, ry, 1.0, 0.56);
    occ.markCircle(at.x, at.z, 1.6, 3);
  }

  // ------------------------------------------------------- panipuri carts
  // a tricycle cart with its glass case of puris, the seller beside it, people
  // eating from little plates round it
  const cartGeo = propModels()?.geo.cart_body_0;
  const CART = new THREE.Color(1, 1, 1);
  for (let s = 140 + rnd() * 120; cartGeo && !seaface && !abroad && s < track.length - 30; ) {
    const zone = track.zoneAt(s).style;
    const busy = zone === 'bazaar' || zone === 'oldDelhi';
    const { at, side } = pitchAt(s, rnd() < 0.5 ? -1 : 1, kerb + 1.55, 1.6, 1.8);
    s += busy ? 170 + rnd() * 90 : 320 + rnd() * 240;
    if (!at) continue;
    const road = faceRoad(at.fr, side);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(at.x, FOOT, at.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), road + Math.PI / 2), new THREE.Vector3(1, 1, 1));
    prop({ kind: 'cart', mat: 'wood', strength: 3.5, mass: 0.22, x: at.x, y: FOOT, z: at.z, ry: road, colors: [C('#2f7fc4'), C('#4a7f4a'), C('#c79a3e')] }, () => {
      cb.get(at.x, at.z, 'plain').addGeometry(cartGeo, m);
    }, [[at.x, at.z, 1.3, 0.6, road + Math.PI / 2 + Math.PI / 2, FOOT, FOOT + 1.6, false, 'wood']]);
    void CART;
    spots.push([at.x, at.z]);
    // the seller on the footpath side, looking out; customers round the far end
    const bx = at.x - Math.sin(road) * 1.15;
    const bz = at.z - Math.cos(road) * 1.15;
    person(bx, FOOT, bz, road, 0.98, { clip: pdice() < 0.5 ? 'talk' : 'idle', body: pdice() < 0.5 ? 'man_kurta' : 'man_shirt', work: true });
    const eaters = busy ? 3 : 2;
    for (let k = 0; k < eaters; k++) {
      const a = road + Math.PI * 0.5 + (k - 1) * 0.55 + (pdice() - 0.5) * 0.3;
      const ex = at.x + Math.sin(a) * 2.25;
      const ez = at.z + Math.cos(a) * 2.25;
      person(ex, FOOT, ez, a + Math.PI, 0.94 + pdice() * 0.1, { clip: 'eat' });
    }
    tend(at, road, 1.3, 0.6);
    occ.markCircle(at.x, at.z, 2.4, 3);
  }

  // --------------------------------------------------------- food stalls
  // a chai or snack stall at the back of the footpath, open to the road: the seller
  // behind the counter, people standing round it with a glass or a plate
  const STALLS = [
    { shop: 2, body: '#c9702a', panel: '#e8a04a', top: ['#d32f2f', '#f4efe4'], goods: 'chai' },
    { shop: 14, body: '#2f6f9e', panel: '#5a9ac4', top: ['#f6c62a', '#d9541e'], goods: 'pot' },
    { shop: 12, body: '#2e7d4f', panel: '#59a877', top: ['#1e88e5', '#f4efe4'], goods: 'paan' },
    { shop: 3, body: '#9c3b2e', panel: '#c9654f', top: ['#2e7d32', '#f6c62a'], goods: 'jars' },
    { shop: 8, body: '#6b4a2f', panel: '#94704a', top: ['#ef6c00', '#fff0d4'], goods: 'pot' },
  ];
  const STALL_W = 2.9;
  const STALL_D = 1.25;
  const tinGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.2, 10);
  const potGeo = new THREE.CylinderGeometry(0.27, 0.21, 0.26, 14);
  const kettleGeo = new THREE.CylinderGeometry(0.1, 0.15, 0.25, 12);
  const glassGeo = new THREE.CylinderGeometry(0.035, 0.028, 0.09, 6);
  const postGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 6);
  const bulbGeo = new THREE.SphereGeometry(0.055, 8, 6);
  const gasGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.52, 10);
  const stripeGeo = new THREE.BoxGeometry(1, 0.035, 1);
  const pitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.2);
  const sdice = mulberry32(3301 + track.N); // (dice of their own: what's built after them stays where it was)
  const stallAt = kerb + 2.35;
  for (let s = 70 + sdice() * 90; !seaface && !abroad && s < track.length - 30; ) {
    const zone = track.zoneAt(s).style;
    const busy = zone === 'bazaar' || zone === 'oldDelhi' || zone === 'paharganj' || zone === 'cpInner';
    const first = sdice() < 0.5 ? -1 : 1;
    const kind = STALLS[Math.floor(sdice() * STALLS.length)];
    const { at, side } = pitchAt(s, first, stallAt, 1.7, STALL_W / 2 + 0.3);
    s += busy ? 75 + sdice() * 55 : 170 + sdice() * 110;
    if (!at) continue;
    const ry = faceRoad(at.fr, side);
    const L = local(at.x, at.z, ry);
    const [BODY, PANEL] = [C(kind.body), C(kind.panel)];
    const [T0, T1] = kind.top.map(C);
    const hx = STALL_W / 2;
    const hz = STALL_D / 2;
    prop({ kind: 'cart', mat: 'wood', strength: 3.5, mass: 0.2, x: at.x, y: FOOT, z: at.z, ry, colors: [BODY, PANEL, T0, T1] }, () => {
      // the counter: a plinth set back under it, a frame with sunk panels, the worktop overhanging
      L.box('plain', 0, FOOT + 0.06, 0, STALL_W - 0.14, 0.12, STALL_D - 0.14, DARK);
      L.box('plain', 0, FOOT + 0.53, 0, STALL_W, 0.82, STALL_D, BODY);
      for (const lx of [-0.94, 0, 0.94]) {
        L.box('plain', lx, FOOT + 0.53, hz + 0.004, 0.84, 0.62, 0.012, PANEL);
        L.box('plain', lx, FOOT + 0.86, hz + 0.012, 0.84, 0.03, 0.016, WHITE); // (a line of bright trim on each)
      }
      L.box('plain', 0, FOOT + 0.97, 0.03, STALL_W + 0.16, 0.05, STALL_D + 0.2, STEEL);
      L.box('plain', 0, FOOT + 1.01, hz + 0.1, STALL_W + 0.1, 0.035, 0.03, WHITE);
      // four steel posts, and the frame the roof sits on
      const postTo = (lx, lz, h) => L.geo('plain', postGeo, lx, FOOT + 0.97 + h / 2, lz, STEEL, null, new THREE.Vector3(1, h, 1));
      for (const lx of [-hx + 0.05, hx - 0.05]) {
        postTo(lx, hz + 0.04, 1.32);
        postTo(lx, -hz + 0.02, 1.62);
      }
      L.box('plain', 0, FOOT + 2.27, hz + 0.04, STALL_W, 0.05, 0.05, STEEL);
      L.box('plain', 0, FOOT + 2.57, -hz + 0.02, STALL_W, 0.05, 0.05, STEEL);
      // the board across the front, under the roof
      L.box('plain', 0, FOOT + 1.98, hz + 0.05, 2.55, 0.74, 0.04, DARK);
      L.sign(atlas.get('shop_' + kind.shop), 0, FOOT + 1.98, hz + 0.08, 2.46, false);
      // the striped roof, falling to the front, and its scalloped edge
      const stripes = 7;
      for (let k = 0; k < stripes; k++) {
        const w = (STALL_W + 0.5) / stripes;
        L.geo('plain', stripeGeo, -(STALL_W + 0.5) / 2 + (k + 0.5) * w, FOOT + 2.45, 0.28, k % 2 ? T1 : T0, pitch, new THREE.Vector3(w, 1, STALL_D + 1.15));
      }
      for (let k = 0; k < stripes * 2; k++) {
        const w = (STALL_W + 0.5) / (stripes * 2);
        L.box('plain', -(STALL_W + 0.5) / 2 + (k + 0.5) * w, FOOT + 2.2, 0.28 + (STALL_D + 1.15) / 2 + 0.04, w * 0.86, 0.14, 0.015, Math.floor(k / 2) % 2 ? T1 : T0);
      }
      // a bare bulb under the roof
      L.box('plain', 0, FOOT + 2.2, 0.32, 0.015, 0.16, 0.015, DARK);
      L.geo('emissive', bulbGeo, 0, FOOT + 2.1, 0.32, C('#ffdca8').multiplyScalar(1.4));
      // what's on the worktop
      const top = FOOT + 0.995;
      if (kind.goods === 'chai') {
        L.geo('plain', tinGeo, -0.85, top + 0.03, 0.05, DARK, null, new THREE.Vector3(1.6, 0.3, 1.6)); // (the burner)
        L.geo('plain', kettleGeo, -0.85, top + 0.19, 0.05, C('#c9ccd1'));
        L.box('plain', -0.85 + 0.17, top + 0.2, 0.05, 0.2, 0.025, 0.025, C('#c9ccd1')); // (its spout)
        for (let k = 0; k < 8; k++) L.geo('plain', glassGeo, 0.15 + (k % 4) * 0.11, top + 0.045, 0.2 - Math.floor(k / 4) * 0.12, C('#d9b98a'));
      }
      if (kind.goods === 'pot') {
        L.geo('plain', tinGeo, -0.7, top + 0.03, 0.02, DARK, null, new THREE.Vector3(3.2, 0.3, 3.2));
        L.geo('plain', potGeo, -0.7, top + 0.19, 0.02, C('#c9ccd1'));
        L.geo('plain', potGeo, -0.7, top + 0.31, 0.02, C('#b0792c'), null, new THREE.Vector3(0.9, 0.04, 0.9)); // (what's in it)
        for (let k = 0; k < 5; k++) L.box('plain', 0.5, top + 0.01 + k * 0.016, 0.1, 0.26, 0.012, 0.26, C('#d8dbe0')); // (a stack of plates)
      }
      if (kind.goods === 'paan' || kind.goods === 'jars') {
        const JARS = ['#d9a441', '#c9733a', '#8fb04f', '#e8dcc0', '#b5472f', '#e0c24a'];
        for (let k = 0; k < 6; k++) L.geo('plain', tinGeo, -1 + k * 0.4, top + 0.1, -0.1 + (k % 2) * 0.2, C(JARS[k]), null, new THREE.Vector3(1, 1 + (k % 3) * 0.25, 1));
      }
      if (kind.goods === 'paan') L.box('plain', 0.1, top + 0.02, 0.32, 0.8, 0.02, 0.3, C('#3f8f3a')); // (the betel leaves)
      // strips of little packets hung off the front rail
      const PACKS = ['#d32f2f', '#1e88e5', '#f6c62a', '#43a047', '#ff7043', '#8e24aa'];
      for (let k = 0; k < 7; k++) L.box('plain', -hx + 0.32 + k * 0.38, FOOT + 1.42 - (k % 2) * 0.05, hz + 0.02, 0.15, 0.68 - (k % 2) * 0.1, 0.012, C(PACKS[k % PACKS.length]));
      // the gas cylinder at its side, a bench on the other
      L.geo('plain', gasGeo, hx + 0.22, FOOT + 0.26, -0.3, C('#c62828'));
      L.box('plain', -hx - 0.55, FOOT + 0.44, 0.1, 0.9, 0.05, 0.34, WOOD);
      for (const lx of [-0.34, 0.34]) L.box('plain', -hx - 0.55 + lx, FOOT + 0.21, 0.1, 0.05, 0.42, 0.3, WOOD_DARK);
    }, [[at.x, at.z, hx, hz, ry, FOOT, FOOT + 1.05, false, 'wood']]);
    spots.push([at.x, at.z]);
    // the seller behind the counter, looking out; customers round the front
    const [bx, bz] = L.W(0.2 - sdice() * 0.4, -hz - 0.42);
    person(bx, FOOT, bz, ry, 0.98, { clip: pdice() < 0.5 ? 'talk' : 'idle', work: true });
    const round = busy ? 3 + Math.floor(pdice() * 2) : 2 + Math.floor(pdice() * 2);
    const taken = [];
    for (let k = 0, tries = 0; k < round && tries < 12; tries++) {
      const lx = -hx + 0.4 + pdice() * (STALL_W - 0.8);
      const [x, z] = L.W(lx, hz + 0.72 + pdice() * 0.5);
      if (taken.some(([ox, oz]) => (ox - x) ** 2 + (oz - z) ** 2 < 0.8)) continue;
      taken.push([x, z]);
      k++;
      // (turned to the stall, or to whoever's next to them)
      person(x, FOOT, z, ry + Math.PI + (pdice() - 0.5) * 1.1, 0.94 + pdice() * 0.1, { clip: k === 1 ? 'eat' : pdice() < 0.5 ? 'eat' : pdice() < 0.5 ? 'talk' : 'phone' });
    }
    tend(at, ry, hx, hz);
    occ.markCircle(at.x, at.z, 2.6, 3);
  }

  // ---------------------------------------------------------- bus stops
  // on a long straight, at the back of the footpath, open to the road: a
  // city bus shelter, three autos long and well over an auto's height
  const BUS_L = 8.8;
  const BUS_D = 2.3;
  const BUS_H = 3.2;
  const stops = [];
  // (env.busStops false: the layout's city builds the real ones, world/bengaluru.js)
  const ownStops = track.layout.env?.busStops === false;
  if (shared) world.shelters = []; // (Gurugram's and Delhi's are steel, with their own names: world/gurugramThings.js, shelter)
  // (Delhi's: where the map has a stop, on its side of the road, or a few metres along: cityPlan.js SHELTERS)
  const mapped = (shared && SHELTERS[track.layout.id]) || [], real = Array.isArray(mapped[0]);
  const tries = real
    ? mapped.flatMap(([s, , sg = -1]) => [0, 6, -6, 12, -12, 18, -18, 26, -26].map((o) => [track.wrapS(s + o), sg]))
    : Array.from({ length: Math.max(0, Math.ceil((track.length - 140) / 9)) }, (_, k) => [80 + k * 9, 0]);
  for (const [s, sg] of seaface || ownStops ? [] : tries) {
    if (stops.some((t) => Math.abs(track.deltaS(t, s)) < (real ? 80 : track.length / 3)) || (!real && stops.length >= 2)) continue;
    let straight = true;
    for (let ds = -10; ds <= 10; ds += 2) if (Math.abs(track.curv[track.indexAt(s + ds)]) > 1 / (real ? 70 : 300)) straight = false;
    if (!straight) continue;
    // (Gurugram's always on the left, where its buses stop: on NH-48's right is the verge an auto may
    // cross to the expressway, and whoever waits there keeps it off, corridor.js: a wall nobody can see)
    const side = sg || (shared || track.divided[track.indexAt(s)] || stops.length % 2 === 0 ? -1 : 1);
    const dBack = CROSS.walkEnd - 0.15 - BUS_D / 2;
    const at = room(s, side, dBack, 2.6, BUS_L / 2 + 0.5);
    if (!at || !room(s - BUS_L / 2 + 1, side, dBack, 1.4, 1) || !room(s + BUS_L / 2 - 1, side, dBack, 1.4, 1)) continue;
    stops.push(s);
    const ry = faceRoad(at.fr, side);
    const L = local(at.x, at.z, ry);
    const trim = track.layout.city === 'delhi' ? C('#d32f2f') : C('#1d7a44');
    spots.push([at.x, at.z]);
    // people waiting for the bus: on their feet in front of the shelter, looking up the road
    for (let k = 0; k < 4; k++) {
      const off = -BUS_L * 0.4 + pdice() * BUS_L * 0.8;
      const ox = Math.cos(ry) * off + Math.sin(ry) * (BUS_D / 2 + 0.2);
      const oz = -Math.sin(ry) * off + Math.cos(ry) * (BUS_D / 2 + 0.2);
      person(at.x + ox, FOOT, at.z + oz, ry + (pdice() < 0.5 ? 1.2 : -1.2) + (pdice() - 0.5) * 0.5, 0.95 + pdice() * 0.1, { clip: k % 2 ? 'phone' : 'idle' });
    }
    const hx = BUS_L / 2;
    const zBack = -BUS_D / 2 + 0.1;
    const ad = atlas.get(ADS[stops.length % ADS.length]);
    // (a real bus stop is bolted down: it doesn't come off for an auto)
    if (shared) world.shelters.push({ s, side, x: at.x, y: FOOT, z: at.z, ry, L: BUS_L, D: BUS_D });
    else solids.quiet(() => {
      // steel uprights, back and front
      for (const lx of [-hx + 0.1, -hx / 3, hx / 3, hx - 0.1]) L.box('plain', lx, FOOT + BUS_H / 2, zBack, 0.11, BUS_H, 0.11, STEEL);
      for (const lx of [-hx + 0.1, hx - 0.1]) L.box('plain', lx, FOOT + BUS_H / 2, BUS_D / 2 - 0.15, 0.11, BUS_H, 0.11, STEEL);
      // the roof (overhanging the front), with a coloured fascia
      L.box('plain', 0, FOOT + BUS_H + 0.06, 0.2, BUS_L + 0.5, 0.14, BUS_D + 0.5, C('#e8e4dc'));
      // (the fascia a few centimetres proud of the roof's edge all round: level with it, the two flickered)
      L.box('plain', 0, FOOT + BUS_H - 0.12, BUS_D / 2 + 0.46, BUS_L + 0.56, 0.36, 0.08, trim);
      // glass at the back and the ends
      L.box('plain', 0, FOOT + 1.75, zBack - 0.02, BUS_L - 0.2, 2.5, 0.04, GLASS);
      // (a rail along it, well clear: a finger's breadth off the glass the sun came through to it in dots)
      L.box('plain', 0, FOOT + 2.2, zBack + 0.13, BUS_L - 0.2, 0.07, 0.07, WHITE);
      for (const lx of [-hx + 0.1, hx - 0.1]) L.box('plain', lx, FOOT + 1.75, 0, 0.04, 2.5, BUS_D - 0.3, GLASS);
      // two long benches
      for (const lx of [-hx / 2, hx / 2]) {
        L.box('plain', lx, FOOT + 0.48, zBack + 0.32, BUS_L * 0.42, 0.07, 0.46, STEEL);
        for (const o of [-1.4, 0, 1.4]) L.box('plain', lx + o, FOOT + 0.23, zBack + 0.32, 0.06, 0.46, 0.38, DARK);
      }
      // the route board hung under the fascia, and a lit advert in the end panel
      L.sign(atlas.get('bus_stop'), 0, FOOT + BUS_H - 0.62, BUS_D / 2 + 0.46, 2.3);
      L.box('emissive', hx - 1.3, FOOT + 1.45, zBack + 0.1, 1.5, 2.3, 0.14, C('#ffffff').multiplyScalar(0.55));
      L.sign(ad, hx - 1.3, FOOT + 1.45, zBack + 0.19, 1.4, false);
    });
    solids.offer(at.x, at.z, hx, BUS_D / 2 - 0.1, ry, FOOT, FOOT + BUS_H + 0.2, false, 'frame');
    occ.markRect(at.x, at.z, BUS_L + 1.2, BUS_D + 0.6, ry, 3);
    for (const lx of [-hx + 1, 0, hx - 1]) solids.pole(...L.W(lx, 0), 1.4);
  }

  // ----------------------------------------------- hoardings on two legs
  // a real roadside hoarding, 6 m by 3 up on steel legs, over the back of the
  // footpath and angled to the oncoming race: an auto passes under it between
  // the legs; hit a leg and the lot comes down
  let boards = 0;
  // (env.hoardings: only in that zone kind, on that side: Connaught Place's
  // colonnades have none in front of them)
  const hz = track.layout.env?.hoardings;
  // (false: none at all: New Delhi's council allows none on Lutyens' avenues)
  for (let s = 140 + rnd() * 120; !abroad && hz !== false && s < track.length - 60 && boards < 4; s += 31) {
    let side = rnd() < 0.5 ? -1 : 1;
    if (hz) {
      if (track.zoneAt(s).kind !== hz.zone) continue;
      side = hz.side;
    }
    const at = room(s, side, CROSS.walkEnd - 0.8, 2.6, 3.2);
    if (!at) continue;
    if (world.clear.blocked(at.x, at.z, 0, 7.4, 3.2)) continue;
    boards++;
    s += track.length * 0.18;
    // facing the road and turned a little towards the race coming up
    const ry = faceRoad(at.fr, side) + side * 0.35;
    const L = local(at.x, at.z, ry);
    const ad = atlas.get(ADS[(boards + Math.floor(rnd() * ADS.length)) % ADS.length]);
    const item = world.festival === 'diwali' && boards % 2 ? atlas.get('bb_diwali') : ad; // (every other one wishes the city well)
    const legs = [-2.2, 2.2].map((lx) => L.W(lx, -0.32));
    prop({ kind: 'hoarding', mat: 'sheet', strength: 7, mass: 0.32, x: at.x, y: FOOT, z: at.z, ry, colors: [STEEL, C('#2a2433'), C('#ffd23f')] }, () => {
      // the legs behind the board (never across its face)
      for (const lx of [-2.2, 2.2]) {
        L.box('plain', lx, FOOT + 3.2, -0.32, 0.18, 6.4, 0.18, STEEL);
        L.box('plain', lx, FOOT + 0.07, -0.32, 0.5, 0.14, 0.5, DARK); // (the foot plate)
        L.box('plain', lx, FOOT + 2.2, -0.6, 0.08, 4.4, 0.08, STEEL); // (its stay)
      }
      L.box('plain', 0, FOOT + 5, -0.12, 6.2, 3.3, 0.14, C('#2a2433'));
      L.sign(item, 0, FOOT + 5, 0, 5.9, false);
    }, legs.map(([x, z]) => [x, z, 0.12, 0, 0, FOOT, FOOT + 6.5, true, 'pole']));
    occ.markRect(at.x, at.z, 6.8, 1.2, ry, 3);
    for (const lx of [-2.6, 0, 2.6]) solids.pole(...L.W(lx, 0), 0.8);
    // (Gurugram's poles and trees come after it: none up through the board between its legs)
    if (shared) world.clear.markRect(at.x, at.z, 6.6, 1.2, ry, FOOT + 3.2, FOOT + 6.8);
  }

  // ------------------------------------------------- the real traffic lights
  // where the map has them (OpenStreetMap, see realSignals.js): a pole at the
  // kerb just before the junction or crossing, facing the race, with a mast
  // arm that hangs a second head over the road: running a red brings the
  // police (race/Police.js), so a red has to be seen from a long way back. A
  // stop line and a zebra crossing are painted across the road in front of it.
  const pole = new THREE.CylinderGeometry(0.075, 0.09, 3.3, 8);
  const mast = new THREE.CylinderGeometry(0.09, 0.12, MAST_H, 8);
  const PAINT = C('#e9e6dc');
  for (const spot of signalSpots(track, track.geo?.signals || [], track.layout.geo?.scale || 1)) {
    // (the kerb right there may be taken: a step along, or across the road)
    let at = null;
    let side = 0;
    let s = 0;
    for (const off of POLE_NUDGE) {
      for (const sd of spot.side ? [spot.side, -spot.side] : [-1, 1]) {
        at = at || room(spot.s + off, sd, kerb + 0.45, 0.3, 0.3, true);
        if (at && !side) {
          side = sd;
          s = spot.s + off;
        }
      }
    }
    if (!at) continue;
    const ry = at.fr.heading + Math.PI; // its lamps face the oncoming race
    const L = local(at.x, at.z, ry);
    const k = lights.length;
    // (local +x is the road's right: the arm reaches in towards the middle)
    const armX = -side * (kerb + 0.45 - ARM_D);
    const signalHead = (lx, y, lz, big) => {
      const w = big ? 1.25 : 1;
      L.box('plain', lx, y, lz + 0.1, 0.36 * w, 0.98 * w, 0.26, C('#1c2a22'));
      L.box('plain', lx, y, lz - 0.04, 0.48 * w, 1.12 * w, 0.03, C('#ffd23f')); // backboard rim
      for (const dy of [0.3, 0, -0.3]) L.box('plain', lx, y + dy * w + 0.11 * w, lz + 0.3, 0.3 * w, 0.04, 0.16 * w, C('#1c2a22')); // visors
    };
    for (const f of [0, 0.5, 1]) solids.pole(...L.W(armX * f, -0.2), 0.5); // (no tree round its mast or arm)
    prop({
      kind: 'signal', mat: 'pole', strength: 7, mass: 0.25, x: at.x, y: FOOT, z: at.z, ry, colors: [DARK, C('#ffd23f')],
      onBreak: () => signals.dark(k, true), onReset: () => signals.dark(k, false),
    }, () => {
      L.geo('plain', pole, 0, FOOT + 1.65, 0, C('#3b3f46'));
      L.box('plain', 0, FOOT + 0.35, 0, 0.2, 0.7, 0.2, C('#ffd23f')); // the striped foot
      for (const y of [0.15, 0.45]) L.box('plain', 0, FOOT + y, 0, 0.21, 0.1, 0.21, DARK);
      signalHead(0, FOOT + 3.0, 0, false);
      // the mast behind it, and its arm out over the road
      L.geo('plain', mast, 0, FOOT + MAST_H / 2, -0.32, C('#3b3f46'));
      L.box('plain', armX / 2, FOOT + MAST_H - 0.2, -0.32, Math.abs(armX) + 0.2, 0.16, 0.16, C('#3b3f46'));
      signalHead(armX, FOOT + ARM_Y, -0.2, true); // (hung off the arm's front)
    }, [[at.x, at.z, 0.11, 0, 0, FOOT, FOOT + 3.5, true, 'pole']]);
    const [lx, lz] = L.W(0, 0.24);
    const [ax, az] = L.W(armX, 0.06);
    // the stop line and the zebra crossing in front of it, across the race's
    // carriageway (where it stands, the road is at street level)
    const line = s - STOP_BACK;
    const paint = (s0, s1, d0, d1) => {
      const c0 = track.frameAt(s0, {});
      const c1 = track.frameAt(s1, {});
      const P = (c, d) => [c.x + c.rx * d, c.y + 0.02, c.z + c.rz * d];
      cb.get(c0.x, c0.z, 'plain').quad(P(c0, d0), P(c0, d1), P(c1, d1), P(c1, d0), undefined, PAINT, [0, 1, 0]);
    };
    // (not across a bend as tight as a U-turn's: it would fan out across it)
    const h0 = track.frameAt(line - 0.5, {});
    const h1 = track.frameAt(line + 4, {});
    const bend = Math.abs(Math.atan2(h0.tx * h1.tz - h0.tz * h1.tx, h0.tx * h1.tx + h0.tz * h1.tz)) / 4.5;
    if (bend < 0.1 && !world.paintRoad) {
      paint(line - 0.25, line + 0.25, -HW + 0.3, HW - 0.3);
      for (let d = -HW + 0.9; d < HW - 0.6; d += 1.1) paint(line + 0.9, line + 3.6, d, d + 0.55);
    }
    lights.push({
      x: lx, y: FOOT + 3.0, z: lz, ry, phase: rnd() * CYCLE_T,
      s: track.wrapS(line), lead: track.deltaS(0, line), side, arm: { x: ax, y: FOOT + ARM_Y, z: az },
    });
    occ.markCircle(at.x, at.z, 0.8, 3);
  }
  // (a city that paints its own crossings where its lights turned out to stand: Bangkok's, world/bangkok.js)
  world.paintRoad?.(lights);

  // ---------------------------------------------------------- road works
  // the footpath dug up for a cable, fenced along the kerb
  // (long along local z: the road, as at the junctions)
  const barrierA = new THREE.BoxGeometry(0.55, 0.5, 1.7);
  const barrierB = new THREE.BoxGeometry(0.34, 0.36, 1.55);
  const cone = new THREE.ConeGeometry(0.16, 0.55, 10);
  let works = 0;
  for (let s = track.length * (0.2 + rnd() * 0.15); !seaface && !abroad && s < track.length - 40 && works < 2; s += 23) {
    const side = rnd() < 0.5 ? -1 : 1;
    if (!room(s, side, kerb + 1.4, 1.5, 7.5)) continue;
    works++;
    const at0 = s;
    s += track.length * 0.3; // (the next one well round the lap)
    for (let b = 0; b < 5; b++) {
      const at = room(at0 - 3.6 + b * 1.8, side, kerb + 0.38, 0.4, 0.9) || null;
      if (!at) continue;
      const ry = at.fr.heading;
      const L = local(at.x, at.z, ry);
      const col = b % 2 ? WHITE : ORANGE;
      prop({ kind: 'barrier', mat: 'plastic', strength: 2.8, mass: 0.12, water: true, x: at.x, y: FOOT, z: at.z, ry, colors: [col, ORANGE, WHITE] }, () => {
        L.geo('plain', barrierA, 0, FOOT + 0.25, 0, col, null);
        L.geo('plain', barrierB, 0, FOOT + 0.68, 0, col, null);
        if (col === ORANGE) L.box('plain', 0, FOOT + 0.64, 0, 0.36, 0.08, 1.5, WHITE);
      }, [[at.x, at.z, 0.28, 0.86, ry, FOOT, FOOT + 0.86, false, 'plastic']]);
    }
    // behind the fence: the trench and its heap of earth, and a sign
    const back = room(at0, side, kerb + 2.2, 0.5, 5);
    if (back) {
      // (both along the road, the heap on the side away from it: laid across the footpath, the
      // trench's end stood out over the kerb, something to hit where nothing was to be seen)
      const L = local(back.x, back.z, back.fr.heading);
      const out = -side * 0.9; // (local +x is the road's left)
      solids.quiet(() => {
        L.box('plain', 0, FOOT + 0.01, 0, 1.0, 0.02, 6.5, C('#4a3526'));
        L.box('plain', out, FOOT + 0.18, 1.5, 0.8, 0.36, 2.2, C('#b58a5a'));
        L.box('plain', out * 1.05, FOOT + 0.12, -1.2, 0.7, 0.24, 1.6, C('#a67c50'));
      });
      solids.offer(back.x, back.z, 0.9, 3.2, back.fr.heading, FOOT, FOOT + 0.36, false, 'concrete');
    }
    for (const e of [-1, 1]) {
      for (const k of [0, 1]) {
        const at = room(at0 + e * (5 + k * 1.1), side, kerb + 0.35 + k * 0.5, 0.2, 0.2);
        if (!at) continue;
        prop({ kind: 'cone', mat: 'plastic', strength: 0.6, mass: 0.01, x: at.x, y: FOOT, z: at.z, ry: 0, colors: [ORANGE, WHITE] }, () => {
          const L = local(at.x, at.z, 0);
          L.geo('plain', cone, 0, FOOT + 0.3, 0, ORANGE);
          L.box('plain', 0, FOOT + 0.03, 0, 0.36, 0.06, 0.36, DARK);
        }, [[at.x, at.z, 0.16, 0, 0, FOOT, FOOT + 0.58, true, 'plastic']]);
      }
    }
    const signAt = room(at0 - 6.5, side, kerb + 0.6, 0.6, 0.6);
    if (signAt) {
      const ry = signAt.fr.heading + Math.PI;
      const L = local(signAt.x, signAt.z, ry);
      prop({ kind: 'sign', mat: 'sheet', strength: 2.2, mass: 0.05, x: signAt.x, y: FOOT, z: signAt.z, ry, colors: [C('#f6c62a'), STEEL] }, () => {
        for (const lx of [-0.45, 0.45]) L.box('plain', lx, FOOT + 0.6, 0, 0.05, 1.2, 0.05, STEEL);
        L.sign(atlas.get('men_at_work'), 0, FOOT + 1.05, 0.03, 1.2);
      }, [[signAt.x, signAt.z, 0.6, 0.06, ry, FOOT, FOOT + 1.4, false, 'sheet']]);
    }
  }

  // ------------------------------------------- posts on a median's nose
  const post = new THREE.CylinderGeometry(0.05, 0.06, 0.9, 8);
  const band = new THREE.CylinderGeometry(0.055, 0.055, 0.08, 8);
  for (let i = 0; i < track.N; i++) {
    const prev = (i - 1 + track.N) % track.N;
    if (!track.divided[i] || track.divided[prev]) continue;
    for (let k = 0; k < 4; k++) {
      track.frameAt((i + 0.8 + k * 1.3) * track.ds, fr);
      const d = track.warpD(i, kerb + 0.3);
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      const y = fr.y + FOOT + 0.04;
      if (nearby(solids, x, z).some((c) => Math.hypot(c.x - x, c.z - z) < Math.max(c.hx, c.hz) + 0.5)) continue;
      prop({ kind: 'post', mat: 'plastic', strength: 0.6, mass: 0.01, x, y, z, ry: 0, colors: [ORANGE, WHITE] }, () => {
        const L = local(x, z, 0);
        L.geo('plain', post, 0, y + 0.45, 0, ORANGE);
        for (const by of [0.62, 0.78]) L.geo('plain', band, 0, y + by, 0, WHITE);
      }, [[x, z, 0.06, 0, 0, y, y + 0.9, true, 'plastic']]);
    }
  }

  // ------------------------------------------ traffic police at the signals
  for (let k = 0; !abroad && k < lights.length; k += 2) {
    const l = lights[k];
    track.project(l.x, l.z, -1, proj0);
    const side = proj0.d < 0 ? -1 : 1;
    const f = track.frameAt(proj0.s, {});
    // a step along the footpath from the mast, on whichever side isn't the street
    for (const [along, out] of [[-1.6, 0.8], [1.6, 0.8], [-2.6, 1.6], [2.6, 1.6]]) {
      const x = l.x + f.tx * along + f.rx * side * out;
      const z = l.z + f.tz * along + f.rz * side * out;
      if (!standable(x, z)) continue;
      crowd.add(x, FOOT, z, faceRoad(f, side) + (pdice() - 0.5) * 0.5, 1, { body: 'police', clip: pdice() < 0.6 ? 'atEase' : 'idle' });
      break;
    }
  }

  // ------------------------------------------- waiting to cross at the signals
  for (const l of lights) {
    const at = l.s + 2.2; // (the zebra's middle)
    for (const sd of [-1, 1]) {
      if (pdice() < 0.35) continue;
      const taken = [];
      for (let k = 0, n = 1 + Math.floor(pdice() * 3), tries = 0; k < n && tries < 10; tries++) {
        const spot = footing(at + (pdice() - 0.5) * 2.2, sd, kerb + 0.55 + pdice() * 0.9, taken);
        if (!spot) continue;
        taken.push(spot);
        k++;
        crowd.add(spot[0], FOOT, spot[1], faceRoad(fr, sd) + (pdice() - 0.5) * 0.6, 0.94 + pdice() * 0.1, { clip: pdice() < 0.3 ? 'phone' : 'idle' });
      }
    }
  }

  // --------------------------------------------- at the metro stations
  // the footpaths at a station's stairs, either side of the road, or by a gate's
  // forecourt: people waiting for a friend, on the phone, just come out
  const COMMUTERS = ['phone', 'idle', 'talk', 'folded', 'phone', 'idle'];
  for (const st of world.stationNames) {
    track.project(st.x, st.z, -1, proj0);
    if (Math.abs(proj0.d) > (st.gate ? 45 : 22)) continue; // (a platform further off: its stairs are out of sight)
    const s0 = proj0.s;
    const gateSide = proj0.d < 0 ? -1 : 1;
    const taken = [];
    for (const sd of st.gate ? [gateSide] : [-1, 1]) {
      const n = (st.gate ? 6 : 4) + Math.floor(pdice() * 3);
      for (let k = 0, tries = 0; k < n && tries < 40; tries++) {
        const s = s0 + (pdice() - 0.5) * (st.gate ? 18 : 44);
        const spot = footing(s, sd, kerb + 0.8 + pdice() * (CROSS.WALK - 1.5), taken);
        if (!spot) continue;
        taken.push(spot);
        k++;
        // (turned to the station, more or less; every other one in a pair, talking)
        crowd.add(spot[0], FOOT, spot[1], Math.atan2(st.x - spot[0], st.z - spot[1]) + (pdice() - 0.5) * 1.8, 0.94 + pdice() * 0.12, { clip: COMMUTERS[Math.floor(pdice() * COMMUTERS.length)] });
      }
    }
  }

  const group = new THREE.Group();
  group.name = 'streetProps';
  if (!shared) crowd.build(world, group);
  cb.build(group, { plain: world.mats.plain, signBoard: world.signMats.board, emissive: world.mats.emissiveVC }, new Set(['plain']));
  const signals = (world.signals = new Signals(lights, group, world.mats.tex.glow));
  world.animated.push(signals);
  return group;
}

/** The colliders near (x, z) (one grid cell of a Solids). */
export function nearby(solids, x, z) {
  const out = [];
  for (const dx of [-3, 0, 3]) {
    for (const dz of [-3, 0, 3]) {
      const list = solids.cells.get((Math.floor((x + dx) / 4) + 4096) * 8192 + (Math.floor((z + dz) / 4) + 4096));
      if (list) for (const id of list) out.push(solids.colliders[id]);
    }
  }
  return out;
}

/**
 * Where the far carriageway of a two-way road begins and ends: a line of
 * red and white barriers along the wall that eases an auto back over (see
 * corridor.js), with chevron boards pointing the way at the end of it.
 */
export function buildFunnels(world) {
  const { track } = world;
  if (!track.twoWay?.length) return null;
  const cb = new ChunkedBuilder(200);
  const HW = track.halfWidth;
  const fr = {};
  const next = {};
  const RED = C('#d32f2f');
  const chevron = world.atlas.get('chevron_y');
  const left = { uv: [chevron.uv[2], chevron.uv[1], chevron.uv[0], chevron.uv[3]] };
  for (const { i0, n } of track.twoWay) {
    let boards = 0;
    for (let k = 0; k < n; k += 3) {
      const i = (i0 + k) % track.N;
      const j = (i0 + Math.min(n - 1, k + 3)) % track.N;
      const wall = track.wallR[i];
      if (!track.eased[i] || wall < HW + 1) continue; // (only where it is easing across)
      const d = wall + 0.5;
      track.frameAt(i * track.ds, fr);
      track.frameAt(j * track.ds, next);
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      const nx = next.x + next.rx * (track.wallR[j] + 0.5);
      const nz = next.z + next.rz * (track.wallR[j] + 0.5);
      const len = Math.hypot(nx - x, nz - z);
      if (len < 0.5) continue;
      const ry = Math.atan2(nx - x, nz - z);
      const mx = (x + nx) / 2;
      const mz = (z + nz) / 2;
      const y = fr.y + surfaceAt(track, i, d);
      const b = cb.get(mx, mz, 'plain');
      b.box(mx, y + 0.25, mz, 0.6, 0.5, len * 0.92, ry, Math.floor(k / 3) % 2 ? RED : WHITE);
      b.box(mx, y + 0.68, mz, 0.34, 0.36, len * 0.86, ry, Math.floor(k / 3) % 2 ? RED : WHITE);
      // the boards along the end of it, turned to the race coming up
      if (k > n / 2 && ++boards % 6 === 1) {
        const face = fr.heading + Math.PI;
        cb.get(x, z, 'plain').box(x, y + 0.75, z, 0.1, 1.5, 0.1, face, STEEL);
        addSignQuad(cb.get(x, z, 'chevron'), left, x, y + 1.95, z, 2.6, 0.85, face);
      }
    }
  }
  const group = new THREE.Group();
  group.name = 'funnels';
  cb.build(group, { plain: world.mats.plain, chevron: world.chevronMat }, new Set(['plain']));
  return group;
}

const _one = new THREE.Vector3(1, 1, 1);
const MAST_H = 6.1; // m: the mast's top, over the footpath
const ARM_Y = 5.15; // m: the hanging head's middle (clear of the high camera)
const ARM_D = 3.2; // m from the middle of the road to the hanging head
const STOP_BACK = 4.6; // m: the stop line, back from the pole (as realSignals.js has it)
const POLE_NUDGE = [0, -3, 3, -6, 6, -10, 10, -15, 15, -21, 21]; // m along the kerb, if its real spot is taken

/**
 * Concrete bollards across the end of a footpath where the corridor
 * narrows (the foot of a flyover's ramp, the mouth of an underpass, the
 * end of a crowd): what an auto on the footpath stops against. steps:
 * buildCorridor's [{ s, side, d0, d1 }].
 */
export function buildBollards(world, steps) {
  const { track, solids } = world;
  if (!steps.length) return null;
  const cb = new ChunkedBuilder(200);
  const body = new THREE.CylinderGeometry(0.17, 0.19, 0.78, 10);
  const top = new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const ring = new THREE.CylinderGeometry(0.195, 0.195, 0.1, 10);
  const fr = {};
  for (const st of steps) {
    track.frameAt(st.s, fr);
    for (let d = st.d0 + 0.35; d <= Math.min(st.d1 - 0.5, CROSS.walkEnd - 0.3); d += 1.1) {
      const x = fr.x + fr.rx * st.side * d;
      const z = fr.z + fr.rz * st.side * d;
      const y = fr.y + FOOT;
      const at = (dy) => new THREE.Matrix4().makeTranslation(x, y + dy, z);
      const b = cb.get(x, z, 'plain');
      b.addGeometry(body, at(0.39), C('#d8d2c6'));
      b.addGeometry(top, at(0.78), C('#d8d2c6'));
      b.addGeometry(ring, at(0.6), C('#f6c62a'));
      solids.circle(x, z, 0.19, y, y + 0.95, 'concrete');
    }
  }
  const group = new THREE.Group();
  group.name = 'bollards';
  cb.build(group, { plain: world.mats.plain }, new Set(['plain']));
  return group;
}
