import * as THREE from 'three';
import { barrierInstances } from './hqAssets.js';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { streetWidth } from '../track/geoData.js';
import { CROSS, RAMP_SOLID_BELOW } from '../track/roadMesh.js';
import { TrackGrid } from './streets.js';
import { addSignQuad } from './signs.js';

const C = (h) => new THREE.Color(h);
const ORANGE = C('#f0661c');
const WHITE = C('#f1eee6');
const POST = C('#8f969e');
const RED = C('#d3202a');
const BLUE = C('#1f56b8'); // (the round blue of a mandatory sign: AHEAD ONLY)
const STEEL = C('#8a6a1a');
const SCUFF = C('#3c3833'); // (road dirt along a barrier's foot)
/**
 * A Jersey barrier's body, 1.9 m long (local z), its foot at y 0: the safety
 * shape, a broad base stepping in to a sloped face and a narrow rounded top.
 */
let JERSEY_GEO = null;
export function jerseyGeometry() {
  return JERSEY();
}
function JERSEY() {
  if (JERSEY_GEO) return JERSEY_GEO;
  const s = new THREE.Shape();
  s.moveTo(-0.3, 0);
  s.lineTo(0.3, 0);
  s.lineTo(0.3, 0.08);
  s.lineTo(0.2, 0.26);
  s.lineTo(0.09, 0.78);
  s.quadraticCurveTo(0, 0.84, -0.09, 0.78);
  s.lineTo(-0.2, 0.26);
  s.lineTo(-0.3, 0.08);
  s.closePath();
  JERSEY_GEO = new THREE.ExtrudeGeometry(s, { depth: 1.82, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02, bevelSegments: 2, curveSegments: 4 });
  JERSEY_GEO.translate(0, 0, -0.91);
  return JERSEY_GEO;
}
const FOOT = C('#5a4a1a');

/**
 * Where the real side streets meet the race road. Found on the map before
 * the road is built, so the kerb and footpath open up for each one and the
 * asphalt runs on into the street; once the city is built the openings are
 * closed with barriers (Delhi Police barricades in Delhi, water-filled
 * barriers in Gurugram) and a NO ENTRY sign. You can see down the streets,
 * you can't drive into them.
 *
 * A crossing too wide for the rules below (several carriageways side by side, or
 * a slip road running off alongside) opens where its layout says: layout.mouths
 * [{ at: [cp, m], side, span (half its length along the road), reach (m out from
 * the lap's middle its asphalt runs), signal }]; `named` in the list, so the traffic
 * lights stay where the map has them (realSignals.js), unless one is this junction's:
 * signal, the side of the road its pole stands on, just before the opening.
 *
 * Sets track.junctions [{ s, i, side, w, span, reach, ux, uz }], and per
 * sample track.mouth (bit 1: a street opens on the left, bit 2: on the
 * right) and track.mouthReach (how far out from the centreline it runs).
 */
export function findJunctions(track) {
  const N = track.N;
  const mouth = (track.mouth = new Uint8Array(N));
  const reach = (track.mouthReach = new Float32Array(N));
  track.junctions = [];
  const geo = track.geo;
  const L = track.layout;
  if (!geo || !L.geo) return;
  const grid = new TrackGrid(track);
  const scale = L.geo.scale;
  const maxCls = scale >= 0.7 ? 4 : scale >= 0.3 ? 3 : 2; // (as streets.js draws them)
  const divided = new Uint8Array(N);
  for (const r of L.dividedRoads) {
    const s0 = track.cpS[r.from[0]] + r.from[1];
    const s1 = track.cpS[r.to[0]] + r.to[1];
    for (let i = 0; i < N; i++) if (track.inRange(i * track.ds, s0, s1)) divided[i] = 1;
  }
  const band = (w) => CROSS.walkEnd + w / 2;
  const level = (i) => track.y[i] < 0.25 && track.y[i] > -0.05;
  const found = [];
  const n = {};

  const record = (out, inn, cls, w, name = null) => {
    const m = grid.nearest(out[0], out[1], {});
    if (!m) return;
    const i = m.i;
    const side = m.d < 0 ? -1 : 1;
    if (Math.abs(m.d) > band(w) + 4 || !level(i)) return;
    if (side > 0 && (divided[i] || track.exD?.[i] || track.twin?.[i])) return; // (across the opposite carriageway, the expressway, the lap's other leg)
    let ux = out[0] - inn[0];
    let uz = out[1] - inn[1];
    const ul = Math.hypot(ux, uz) || 1;
    ux /= ul;
    uz /= ul;
    const along = Math.abs(ux * track.tx[i] + uz * track.tz[i]);
    if (along > 0.82) return; // a street running alongside, not into the road
    const s = i * track.ds;
    if (s < 45 || s > track.length - 30) return; // the grid and the finish line
    // half the opening along the road: wider for a street meeting it at a
    // slant, plus a flare for the corners
    const span = Math.min(2.2 * w, w / Math.sqrt(1 - along * along)) / 2 + 2.5;
    found.push({ i, s, side, w, cls, span, reach: band(w) + 1.5, ux, uz, name });
  };

  for (const road of geo.roads) {
    if (road.cls > maxCls || road.tunnel || road.bridge) continue;
    const rw = streetWidth(L, road);
    const P = road.pts;
    const S = [];
    for (let k = 0; k + 3 < P.length; k += 2) {
      const [ax, az, bx, bz] = [P[k], P[k + 1], P[k + 2], P[k + 3]];
      const len = Math.hypot(bx - ax, bz - az);
      const m = Math.max(1, Math.round(len / 2));
      for (let t = 0; t < m; t++) S.push([ax + ((bx - ax) * t) / m, az + ((bz - az) * t) / m]);
    }
    if (P.length >= 2) S.push([P[P.length - 2], P[P.length - 1]]);
    let was = null;
    for (let k = 0; k < S.length; k++) {
      const hit = grid.nearest(S[k][0], S[k][1], n);
      const inside = !!hit && Math.abs(n.d) < band(rw) && Math.abs(n.t) < 3 && track.y[n.i] < RAMP_SOLID_BELOW;
      if (was !== null && inside !== was) {
        if (inside) record(S[k - 1], S[k], road.cls, rw, road.name);
        else record(S[k], S[k - 1], road.cls, rw, road.name);
      }
      was = inside;
    }
  }

  // one opening per street mouth: merge what lands close together on a side
  found.sort((a, b) => a.s - b.s);
  const merged = [];
  for (const j of found) {
    let last = null;
    for (let k = merged.length - 1; k >= 0 && !last; k--) if (merged[k].side === j.side) last = merged[k];
    if (last && j.s - last.s < last.span + j.span + 3) {
      const s0 = Math.min(last.s - last.span, j.s - j.span);
      const s1 = Math.max(last.s + last.span, j.s + j.span);
      if (j.w > last.w) Object.assign(last, { w: j.w, cls: j.cls, ux: j.ux, uz: j.uz, name: j.name ?? last.name });
      last.s = (s0 + s1) / 2;
      last.span = (s1 - s0) / 2;
      last.reach = Math.max(last.reach, j.reach);
      last.i = track.indexAt(last.s);
      continue;
    }
    merged.push({ ...j });
  }
  // the shortcuts' openings (no barriers: that's the way in), and no street
  // junction on top of one
  const lanes = [];
  for (const sc of track.shortcuts || []) {
    lanes.push({ i: track.indexAt(sc.mouth0), s: sc.mouth0, side: sc.side0, w: sc.halfWidth * 2, span: sc.halfWidth + 4, reach: CROSS.walkEnd + 3, open: true, entry: true, sc });
    lanes.push({ i: track.indexAt(sc.mouth1), s: sc.mouth1, side: sc.side1, w: sc.halfWidth * 2, span: sc.halfWidth + 4, reach: CROSS.walkEnd + 3, open: true, entry: false, sc });
  }
  for (let k = merged.length - 1; k >= 0; k--) {
    const j = merged[k];
    if (lanes.some((l) => l.side === j.side && Math.abs(track.deltaS(l.s, j.s)) < l.span + j.span + 2)) merged.splice(k, 1);
  }
  merged.push(...lanes);
  for (const q of L.mouths || []) {
    const s = track.wrapS(track.cpS[q.at[0]] + q.at[1]);
    const i = track.indexAt(s);
    // (whatever the rules found there is part of it)
    for (let k = merged.length - 1; k >= 0; k--) if (!merged[k].open && merged[k].side === q.side && Math.abs(track.deltaS(merged[k].s, s)) < merged[k].span + q.span) merged.splice(k, 1);
    merged.push({ i, s, side: q.side, w: q.span * 2, cls: 0, span: q.span, reach: q.reach, ux: -q.side * track.tz[i], uz: q.side * track.tx[i], name: null, named: true, signal: q.signal || 0 });
  }
  // keep an opening only where the whole of it is a plain stretch of road
  // (not on a bend as tight as a U-turn's: a street there meets the turn's
  // middle, Marine Drive's at G Road, not its kerb)
  const tight = (i) => {
    const a = track.indexAt((i - 1) * track.ds);
    const b = track.indexAt((i + 1) * track.ds);
    const turn = Math.abs(Math.atan2(track.tx[a] * track.tz[b] - track.tz[a] * track.tx[b], track.tx[a] * track.tx[b] + track.tz[a] * track.tz[b]));
    return turn / (2 * track.ds) > 0.1;
  };
  for (const j of merged) {
    let ok = j.span < 26 || j.open;
    for (let ds = -j.span; ok && ds <= j.span; ds += 1) {
      const i = track.indexAt(j.s + ds);
      if (!level(i) || (j.side > 0 && (divided[i] || track.exD?.[i] || track.twin?.[i]))) ok = false;
      if (!j.open && tight(i)) ok = false;
    }
    if (!ok) continue;
    track.junctions.push(j);
    for (let ds = -j.span; ds <= j.span; ds += 0.5) {
      const i = track.indexAt(j.s + ds);
      mouth[i] |= j.side < 0 ? 1 : 2;
      reach[i] = Math.max(reach[i], j.reach);
    }
  }
}

/**
 * The barriers across every junction, right at the road's edge (no auto
 * goes down a side street: this is where the wall is), and a NO ENTRY
 * sign at one corner.
 */
export function buildJunctions(world) {
  const { track } = world;
  if (!track.junctions?.length) return null;
  const cb = new ChunkedBuilder(200);
  const delhi = track.layout.city === 'delhi';
  const panel = delhi ? world.atlas.get('barricade') : null;
  const jersey = !panel && track.layout.env?.barrier === 'jersey';
  // (the high-quality build's real concrete barriers, world.hq: noted here, drawn as one at the end)
  const models = [];
  const fr = {};
  const solids = world.solids;
  const line = CROSS.HW + CROSS.CURB + 0.35;
  const disc = new THREE.CylinderGeometry(0.42, 0.42, 0.05, 20);
  const discQ = new THREE.Quaternion();
  const islands = track.layout.env?.junctions === 'island';
  // (a layout's own carriageways running on past a corner it turns at —
  // Marine Drive's, past the Air India Building — are left open, as the real
  // junction is: the corridor's wall a few metres in still keeps the race on
  // the lap, and nothing stands across a real road)
  const unblocked = new Set(track.layout.openMouths || []);
  // (env.junctions 'open': every side street left open, as Indiranagar's are)
  const allOpen = track.layout.env?.junctions === 'open';
  for (const j of track.junctions) {
    if (!j.open && ((j.name && unblocked.has(j.name)) || allOpen)) continue;
    if (j.open) {
      // a shortcut's way in: a yellow SHORTCUT board just before it
      const item = j.entry && world.atlas.get(j.side < 0 ? 'shortcut_l' : 'shortcut_r');
      if (!item) continue;
      track.frameAt(j.s - j.span - 8, fr);
      const d = track.warpD(track.indexAt(j.s - j.span - 8), j.side * (CROSS.HW + 1.4));
      const px = fr.x + fr.rx * d;
      const pz = fr.z + fr.rz * d;
      const face = fr.heading + Math.PI - j.side * 0.25;
      solids?.begin({ kind: 'sign', mat: 'sheet', strength: 2.5, mass: 0.07, x: px, y: fr.y + 0.22, z: pz, ry: face, colors: [C('#ffd23f'), POST] });
      for (const o of [-1.1, 1.1]) {
        const qx = px + Math.cos(face) * o;
        const qz = pz - Math.sin(face) * o;
        // (the posts stop at the board's bottom edge: none of them across its face)
        cb.get(qx, qz, 'plain').box(qx, fr.y + (2.58 - 1.4 / item.aspect) / 2, qz, 0.09, 2.58 - 1.4 / item.aspect, 0.09, face, POST);
      }
      const h = 2.8 / item.aspect;
      addSignQuad(cb.get(px, pz, 'signBoard'), item, px, fr.y + 2.55, pz, 2.8, h, face, null, true);
      solids?.offer(px, pz, 1.4, 0.06, face, fr.y + 2.55 - h / 2, fr.y + 2.55 + h / 2, false, 'sheet');
      solids?.end();
      continue;
    }
    const open = Math.max(1.2, j.span - 0.8); // all the way across the opening
    if (islands) {
      // (layout.env.junctions 'island', Connaught Place: a kerbed traffic
      // island across the mouth, as CP's junctions have, planted on top)
      trafficIsland(cb, track, j, open);
      continue;
    }
    const step = panel ? 2.5 : jersey ? (world.hq ? 1.6 : 1.95) : 1.85;
    const n = Math.max(1, Math.round((open * 2) / step));
    for (let k = 0; k < n; k++) {
      const s = j.s - open + ((k + 0.5) * open * 2) / n;
      track.frameAt(s, fr);
      const lw = track.warpD(track.indexAt(s), j.side * line);
      const x = fr.x + fr.rx * lw;
      const z = fr.z + fr.rz * lw;
      const y = fr.y;
      if (panel) {
        // a Delhi Police barricade: the panel on steel A-frame legs, facing the road
        solids?.material('barricade');
        const ry = Math.atan2(-j.side * fr.rx, -j.side * fr.rz);
        const c = Math.cos(ry);
        const sn = Math.sin(ry);
        for (const sx of [-1.15, 1.15]) {
          const lx = x + sx * c;
          const lz = z - sx * sn;
          cb.get(lx, lz, 'plain').box(lx, y + 0.6, lz, 0.07, 1.2, 0.07, ry, STEEL);
          cb.get(lx, lz, 'plain').box(lx, y + 0.05, lz, 0.1, 0.1, 0.9, ry, FOOT);
        }
        addSignQuad(cb.get(x, z, 'signBoard'), panel, x, y + 0.82, z, 2.4, 2.4 / panel.aspect, ry, null, true);
        solids?.offer(x, z, 1.25, 0.08, ry, y + 0.1, y + 1.3, false, 'barricade'); // (the panel itself)
      } else if (jersey && world.hq) {
        // the real concrete Jersey barrier (its length along its own x: turned to lie across the
        // mouth as the line runs), and its collider by hand
        solids?.material('concrete');
        models.push([x, y, z, fr.heading + Math.PI / 2]);
        solids?.offer(x, z, 0.32, 0.77, fr.heading, y, y + 0.83, false, 'concrete');
      } else if (jersey) {
        // a Jersey barrier (layout.env.barrier 'jersey', drawn for realism): the safety-shape
        // profile, orange and white turn about, scuffed dark along its foot
        solids?.material('plastic');
        const col = k % 2 ? WHITE : ORANGE;
        cb.get(x, z, 'plain').addGeometry(JERSEY(), new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), fr.heading), new THREE.Vector3(1, 1, 1)), col);
        cb.get(x, z, 'plain').box(x, y + 0.05, z, 0.62, 0.1, 1.86, fr.heading, SCUFF);
      } else {
        // a water-filled road barrier, orange and white turn about
        solids?.material('plastic');
        const col = k % 2 ? WHITE : ORANGE, bl = Math.min(1.75, (open * 2) / n - 0.05); // (never into the next one)
        cb.get(x, z, 'plain').box(x, y + 0.24, z, 0.56, 0.48, bl, fr.heading, col);
        cb.get(x, z, 'plain').box(x, y + 0.66, z, 0.34, 0.36, bl - 0.15, fr.heading, col);
        if (col === ORANGE) cb.get(x, z, 'plain').box(x, y + 0.62, z, 0.36, 0.08, 1.5, fr.heading, WHITE);
      }
    }
    // NO ENTRY, at the far corner of the opening (seen as the auto comes up to it)
    track.frameAt(j.s + open + 0.8, fr);
    const d = track.warpD(track.indexAt(j.s + open + 0.8), j.side * (CROSS.HW + 1.3));
    const px = fr.x + fr.rx * d;
    const pz = fr.z + fr.rz * d;
    const py = fr.y + 0.22;
    solids?.begin({ kind: 'sign', mat: 'sheet', strength: 2.5, mass: 0.05, x: px, y: py, z: pz, ry: fr.heading, colors: [RED, WHITE, POST] });
    cb.get(px, pz, 'plain').box(px, py + 1.2, pz, 0.08, 2.4, 0.08, fr.heading, POST);
    const face = fr.heading + Math.PI; // towards the oncoming race
    discQ.setFromEuler(new THREE.Euler(Math.PI / 2, face, 0, 'YXZ'));
    const FX = Math.sin(face), FZ = Math.cos(face); // (the disc stands on its post's face, the bar on the disc's)
    const m = new THREE.Matrix4().compose(new THREE.Vector3(px + FX * 0.07, py + 2.45, pz + FZ * 0.07), discQ, new THREE.Vector3(1, 1, 1));
    cb.get(px, pz, 'plain').addGeometry(disc, m, RED);
    const bx = px + FX * 0.105;
    const bz = pz + FZ * 0.105;
    cb.get(bx, bz, 'plain').box(bx, py + 2.45, bz, 0.56, 0.13, 0.02, face, WHITE);
    solids?.end();
    // AHEAD ONLY, at the near corner (a blue disc, a white arrow up): the race goes on, not in here
    // (Gurugram's and Delhi's, where the lap itself goes round a corner there: an arrow that way)
    {
      const s0 = j.s - open - 0.8;
      track.frameAt(j.s + open + 6, fr);
      const h1 = fr.heading;
      track.frameAt(s0 - 4, fr);
      const bend = Math.atan2(Math.sin(h1 - fr.heading), Math.cos(h1 - fr.heading)); // (left is positive)
      const turn = world.real && Math.abs(bend) > 0.7 ? Math.sign(bend) * (Math.PI / 2) : 0;
      track.frameAt(s0, fr);
      const d0 = track.warpD(track.indexAt(s0), j.side * (CROSS.HW + 1.3));
      const ax = fr.x + fr.rx * d0;
      const az = fr.z + fr.rz * d0;
      const ay = fr.y + 0.22;
      const aface = fr.heading + Math.PI;
      solids?.begin({ kind: 'sign', mat: 'sheet', strength: 2.5, mass: 0.05, x: ax, y: ay, z: az, ry: fr.heading, colors: [BLUE, WHITE, POST] });
      cb.get(ax, az, 'plain').box(ax, ay + 1.2, az, 0.08, 2.4, 0.08, fr.heading, POST);
      discQ.setFromEuler(new THREE.Euler(Math.PI / 2, aface, 0, 'YXZ'));
      cb.get(ax, az, 'plain').addGeometry(disc, new THREE.Matrix4().compose(new THREE.Vector3(ax + Math.sin(aface) * 0.07, ay + 2.45, az + Math.cos(aface) * 0.07), discQ, new THREE.Vector3(1, 1, 1)), BLUE);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, aface, 0));
      for (const [w, h, rz, ox, oy] of [[0.09, 0.36, 0, 0, -0.06], [0.08, 0.2, -0.785, -0.062, 0.07], [0.08, 0.2, 0.785, 0.062, 0.07]]) {
        const g = new THREE.BoxGeometry(w, h, 0.02).rotateZ(rz).translate(ox, oy, 0).rotateZ(turn).translate(0, 0, 0.105);
        cb.get(ax, az, 'plain').addGeometry(g, new THREE.Matrix4().compose(new THREE.Vector3(ax, ay + 2.45, az), q, new THREE.Vector3(1, 1, 1)), WHITE);
        g.dispose();
      }
      solids?.end();
    }
  }
  solids?.material('concrete');
  const group = new THREE.Group();
  group.name = 'junctions';
  cb.build(group, { plain: world.mats.plain, signBoard: world.signMats.board }, new Set(['plain']));
  const bars = world.hq ? barrierInstances(world.hq, models) : null;
  if (bars) group.add(bars);
  return group;
}

/**
 * A kerbed traffic island along a junction's mouth, at the road's edge: kerb
 * stones painted black and yellow in metre lengths, a planted top (a low
 * clipped hedge, flowers), a bollard at each end.
 */
function trafficIsland(cb, track, j, open) {
  const fr = {};
  const W = 1.9; // across
  const Hk = 0.25; // the kerb's height
  const d0 = CROSS.HW + CROSS.CURB + 0.1;
  const dm = j.side * (d0 + W / 2);
  // as CP's are (the drive, 0:57, 15:08): paved on top, nothing planted; on
  // the Outer Circle the kerb painted yellow and black in blocks about
  // 0.65 m long, round the Inner Circle plain grey
  const plain = track.zoneAt?.(j.s)?.kind === 'cpcInner';
  const n = Math.max(2, Math.round((open * 2) / 0.65));
  for (let k = 0; k < n; k++) {
    const s = j.s - open + ((k + 0.5) * open * 2) / n;
    const len = (open * 2) / n + 0.02;
    track.frameAt(s, fr);
    const x = fr.x + fr.rx * dm;
    const z = fr.z + fr.rz * dm;
    const ry = Math.atan2(fr.tx, fr.tz);
    const paint = plain ? KERB_GREY : k % 2 ? KERB_YELLOW : KERB_BLACK, less = k % 2 ? 0 : 0.008; // (every other block a hair smaller: where two overlap on the bend, one is over the other)
    // the kerb all round (its sides painted), paving on top
    cb.get(x, z, 'plain').box(x, fr.y + (Hk - less) / 2, z, W - less * 2, Hk - less, len, ry, paint, { faces: '+x-x+y' });
    cb.get(x, z, 'plain').box(x, fr.y + Hk + 0.01, z, W - 0.36, 0.02, len, ry, ISLAND_PAVING, { faces: '+y' });
  }
  // the ends: rounded off by a bollard each, the kerb painted across
  for (const e of [-1, 1]) {
    track.frameAt(j.s + e * (open + 0.3), fr);
    const x = fr.x + fr.rx * dm;
    const z = fr.z + fr.rz * dm;
    const ry = Math.atan2(fr.tx, fr.tz);
    cb.get(x, z, 'plain').box(x, fr.y + Hk / 2, z, W, Hk, 0.6, ry, plain ? KERB_GREY : KERB_YELLOW, { faces: '+x-x+y+z-z' });
    cb.get(x, z, 'plain').box(x, fr.y + Hk + 0.45, z, 0.22, 0.9, 0.22, ry, KERB_BLACK);
    cb.get(x, z, 'plain').box(x, fr.y + Hk + 0.75, z, 0.24, 0.16, 0.24, ry, plain ? KERB_GREY : KERB_YELLOW, { faces: '+x-x+y+z-z' });
  }
}
const KERB_YELLOW = C('#f2c21b');
const KERB_BLACK = C('#1d1d22');
const KERB_GREY = C('#a9a59c');
const ISLAND_PAVING = C('#b9a89a');
