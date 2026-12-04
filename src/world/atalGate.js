import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { RAMP_SOFT, paintWorld } from './materials.js';
import { addSignQuad } from './signs.js';
import { mulberry32 } from './textures.js';

// The Atal Tunnel's entry gate and the plaza by it, 92 m short of the South
// Portal, from Street View (Oct 2025), the satellite, the drives and photos:
//
//  - the gate: three pillars across the road, grey stone laid in courses with
//    thin red-brown bands, the middle one on the road's centre line with
//    अटल / टनल / रोहतांग down its face; stepped timber brackets on their
//    tops, a carved beam across them, one broad gable over all of it, its
//    roof dark corrugated metal edged in timber, its gable navy, lettered
//    BORDER ROADS ORGANISATION, ATAL TUNNEL, ROHTANG, ALT. 10,040 FT
//  - the white booth by the left pillar, the control cabin with its
//    antennas on a plinth behind it; cones and a green board at the middle
//    pillar, the zebra crossing in front
//  - on the plaza (left of the road, south of the gate): the tall flagpole
//    with the tricolour, the ibex made of scrap metal on its rock mound,
//    the board about the tunnel, the electrical panels on their stand
//    under a green roof, the tea hut (walls in grey bands, a pink roof, its
//    porch to the road) with its drums, the parking bays, the wooden posts
//    along the edge over the valley
//
// In winter (the race's): snow on the roofs, heaped where the ploughs left it.
// Local frame: x the real road's offset (m, + right as you drive in), y up
// from the road, z along it (m, + towards the portal) from the gate.

const C = (h) => new THREE.Color(h);
// (grey stone, a little warm; the bands a rusty brown, as Street View shows them)
const STONE = [C('#9a9893'), C('#8b8984'), C('#a3a19b'), C('#93918b')];
const BAND = C('#7a3a26');
const TIMBER = C('#7c4a2b');
const TIMBER_DK = C('#56311b');
const TIMBER_RED = C('#9b3f25');
const NAVY = C('#1f2a44');
const ROOF = C('#2d3546');
const SNOW = C('#f2f5f9');
const WHITE = C('#e9e8e2');
const POST = C('#6b5a46');

/**
 * Builds the gate and the plaza round it. frameAt(z): the real road's centre
 * line z m on from the gate ({ x, y, z, tx, tz, rx, rz }, y the road's
 * height). Returns { group, flagTop } (flagTop: where the flag's hoist meets
 * the pole, for world.flags).
 */
export function buildGate(world, frameAt, { lite = false } = {}) {
  const { atlas, mats } = world;
  const groundAt = world.groundAt || (() => 0);
  const group = new THREE.Group();
  group.name = 'atalGate';
  const cb = new ChunkedBuilder(400);
  const rnd = mulberry32(1004);
  // a point of the frame: x across, y up, z along (the frame where it is along the road)
  const P = (x, y, z) => {
    const f = frameAt(z);
    return [f.x + f.rx * x, f.y + y, f.z + f.rz * x];
  };
  const headingAt = (z) => {
    const f = frameAt(z);
    return Math.atan2(f.tx, f.tz);
  };
  const box = (key, x, y, z, sx, sy, sz, col, turn = 0) => {
    const [wx, wy, wz] = P(x, y, z);
    cb.get(wx, wz, key).box(wx, wy, wz, sx, sy, sz, headingAt(z) + turn, col);
  };
  // (quads in this frame are drawn two-sided: its axes are a mirror of the world's)
  const quad = (key, a, b, c, d, col) => {
    const q = [P(...a), P(...b), P(...c), P(...d)];
    cb.get(q[0][0], q[0][2], key).quad(q[0], q[1], q[2], q[3], [0, 0, 1, 0, 1, 1, 0, 1], col);
  };
  const sign = (key, item, x, y, z, w, facing = -1) => {
    const it = atlas.get(item);
    const [sx, sy, sz] = P(x, y, z);
    addSignQuad(cb.get(sx, sz, key), it, sx, sy, sz, w, w / it.aspect, headingAt(z) + (facing < 0 ? Math.PI : 0));
    return w / it.aspect;
  };
  const ground = (x, z) => {
    const [wx, , wz] = P(x, 0, z);
    return groundAt(wx, wz) - frameAt(z).y;
  };

  // ---- the gate ---------------------------------------------------------------
  const PIL = [[-11.2, -9.0], [-1.1, 1.1], [9.0, 11.2]];
  const PD = 1.1; // half a pillar's depth along the road
  const PH = 5.6; // to the brackets
  for (const [x0, x1] of PIL) {
    const xc = (x0 + x1) / 2;
    const w = x1 - x0;
    // stone in courses, a thin red-brown band between each (a course every 0.56 m)
    let y = 0;
    for (let k = 0; y < PH - 0.01; k++) {
      const band = k % 2 === 1;
      const h = Math.min(PH - y, band ? 0.09 : 0.47);
      box('plain', xc, y + h / 2, 0, w + (band ? 0.04 : 0), h, PD * 2 + (band ? 0.04 : 0), band ? BAND : STONE[(k * 3 + Math.round(x0)) % STONE.length]);
      y += h;
    }
    // the plinth at its foot
    box('plain', xc, 0.12, 0, w + 0.3, 0.24, PD * 2 + 0.3, C('#8e8c86'));
    // stepped timber brackets on its top
    for (let k = 0; k < 3; k++) box('plain', xc, PH + 0.15 + k * 0.3, 0, w + 0.35 + k * 0.45, 0.3, PD * 2 + 0.2 + k * 0.25, k % 2 ? TIMBER_RED : TIMBER);
  }
  // the beams across all three, front and back, and the dentils under the eaves
  const BEAM_Y = PH + 1.05;
  for (const zf of [-1.05, 1.05]) {
    box('plain', 0, BEAM_Y + 0.22, zf, 26.6, 0.44, 0.34, TIMBER_DK);
    for (let x = -13.0; x <= 13.01; x += 0.55) box('plain', x, BEAM_Y - 0.08, zf + Math.sign(zf) * 0.12, 0.22, 0.18, 0.12, TIMBER_RED);
  }
  // the roof: eaves at EAVE, the ridge at APEX, over z -RD..RD
  const EAVE = BEAM_Y + 0.55;
  const APEX = EAVE + 4.0;
  const HALF = 13.5;
  const RD = 3.4;
  const top = (x) => EAVE + (APEX - EAVE) * (1 - Math.abs(x) / HALF);
  // the ceiling under it: light, its downlights in two rows (the drives: a white soffit, lit)
  quad('plainQ', [-HALF, EAVE - 0.02, -RD], [HALF, EAVE - 0.02, -RD], [HALF, EAVE - 0.02, RD], [-HALF, EAVE - 0.02, RD], C('#d9d5ca'));
  for (let x = -11.5; x <= 11.51; x += 2.3) for (const z of [-1.9, 1.9]) box('lamp', x, EAVE - 0.05, z, 0.32, 0.04, 0.32, C('#fff3d6').multiplyScalar(2.2));
  // the skirt roof round the gable's foot: blue-grey corrugated metal sloping
  // out over the beams, front and back, a timber board along its edge
  for (const sz of [-1, 1]) {
    const zi = sz * (RD - 0.1);
    const zo = sz * (RD + 1.35);
    const N = 16;
    for (let k = 0; k < N; k++) {
      const xa = -(HALF + 0.4) + ((2 * HALF + 0.8) * k) / N;
      const xb = -(HALF + 0.4) + ((2 * HALF + 0.8) * (k + 1)) / N;
      quad('plainQ', [xa, EAVE + 0.55, zi], [xb, EAVE + 0.55, zi], [xb, EAVE - 0.32, zo], [xa, EAVE - 0.32, zo], k % 2 ? C('#4f5d6e') : C('#5b6a7c'));
    }
    quad('snowQ', [-HALF, EAVE + 0.62, zi + sz * 0.1], [HALF, EAVE + 0.62, zi + sz * 0.1], [HALF, EAVE + 0.05, sz * (RD + 0.85)], [-HALF, EAVE + 0.05, sz * (RD + 0.85)], SNOW);
    box('plain', 0, EAVE - 0.47, zo, 2 * HALF + 0.8, 0.3, 0.08, TIMBER_DK);
    // (its underside, out to the beams)
    quad('plainQ', [-(HALF + 0.4), EAVE - 0.33, zo], [HALF + 0.4, EAVE - 0.33, zo], [HALF + 0.4, EAVE - 0.03, sz * RD], [-(HALF + 0.4), EAVE - 0.03, sz * RD], TIMBER);
  }
  for (const sg of [-1, 1]) {
    // the slope: dark corrugated metal, in ribs
    const N = 14;
    for (let k = 0; k < N; k++) {
      const xa = (sg * HALF * k) / N;
      const xb = (sg * HALF * (k + 1)) / N;
      quad('plainQ', [xa, top(xa) + 0.12, -RD], [xb, top(xb) + 0.12, -RD], [xb, top(xb) + 0.12, RD], [xa, top(xa) + 0.12, RD], k % 2 ? ROOF : C('#343d50'));
    }
    // snow lying on it (winter: the upper three quarters of each slope)
    const xs = sg * HALF * 0.78;
    quad('snowQ', [0, APEX + 0.2, -RD + 0.15], [xs, top(xs) + 0.2, -RD + 0.15], [xs, top(xs) + 0.2, RD - 0.15], [0, APEX + 0.2, RD - 0.15], SNOW);
    // the timber fascia along the rakes (front and back) and the eaves
    for (const zf of [-RD, RD]) {
      for (let k = 0; k < 10; k++) {
        const xa = (sg * HALF * k) / 10;
        const xb = (sg * HALF * (k + 1)) / 10;
        const mx = (xa + xb) / 2;
        const len = Math.hypot(xb - xa, top(xb) - top(xa));
        const [wx, wy, wz] = P(mx, (top(xa) + top(xb)) / 2 + 0.05, zf);
        // (a box's local x, turned to the road's heading, points left across it: tilted to the rake from there)
        const g = new THREE.BoxGeometry(len + 0.05, 0.38, 0.14);
        g.rotateZ(Math.atan2(top(xb) - top(xa), xa - xb));
        g.rotateY(headingAt(zf));
        g.translate(wx, wy, wz);
        cb.get(wx, wz, 'plain').addGeometry(g, new THREE.Matrix4(), TIMBER_RED);
      }
    }
    box('plain', sg * (HALF - 0.05), EAVE + 0.02, 0, 0.16, 0.36, RD * 2, TIMBER_RED);
  }
  // the gables, front and back: navy, the name on them
  for (const zf of [-RD + 0.02, RD - 0.02]) {
    const N = 12;
    for (let k = 0; k < N; k++) {
      const xa = -HALF + (2 * HALF * k) / N;
      const xb = -HALF + (2 * HALF * (k + 1)) / N;
      quad('plainQ', [xa, EAVE, zf], [xb, EAVE, zf], [xb, top(xb) - 0.02, zf], [xa, top(xa) - 0.02, zf], NAVY);
    }
    sign('cut', 'gate_atal', 0, EAVE + 1.92, zf + (zf < 0 ? -0.03 : 0.03), 15.4, zf < 0 ? -1 : 1);
  }
  // अटल / टनल / रोहतांग down the middle pillar's face, to the traffic coming
  // in: a word in each of its top three stone courses (the courses every
  // 0.56 m, 0.47 m of stone, the band between), centred in the course
  for (let k = 0; k < 3; k++) {
    const y0 = (9 - k) * 0.56; // (the stone courses start every 0.56 m: the top one, 9, at 5.04)
    sign('cut', `gate_hi_${k}`, 0, y0 + 0.235, -PD - 0.025, 1.5, -1);
  }

  // ---- at the gate: the booth, the control cabin, cones, the green board, the zebra crossing
  {
    // the white booth by the left pillar, its little pitched roof
    box('plain', -12.4, 1.2, -3.0, 1.9, 2.4, 1.9, WHITE);
    box('plain', -11.43, 1.4, -3.0, 0.04, 0.9, 1.2, C('#3e5266'));
    quad('plainQ', [-13.5, 2.4, -4.1], [-11.3, 2.4, -4.1], [-11.3, 2.9, -3.0], [-13.5, 2.9, -3.0], C('#5d6a72'));
    quad('plainQ', [-13.5, 2.4, -1.9], [-11.3, 2.4, -1.9], [-11.3, 2.9, -3.0], [-13.5, 2.9, -3.0], C('#5d6a72'));
    // the control cabin on its plinth, antennas on a mast, a dish
    box('plain', -17.2, 0.4, -5.4, 4.0, 0.8, 3.2, C('#9d9a93'));
    box('plain', -17.2, 2.1, -5.4, 3.6, 2.6, 2.8, WHITE);
    box('plain', -15.38, 2.3, -5.4, 0.04, 1.0, 1.4, C('#33424e'));
    box('plain', -17.2, 3.46, -5.4, 3.8, 0.12, 3.0, C('#c9c7c0'));
    box('plain', -17.2, 3.55, -5.4, 3.5, 0.1, 2.7, SNOW);
    box('plain', -18.4, 5.2, -6.2, 0.08, 3.4, 0.08, C('#8a8d92'));
    for (const [dy, l] of [[1.1, 1.0], [1.7, 0.7], [0.5, 1.3]]) box('plain', -18.4, 3.5 + dy, -6.2, l, 0.05, 0.05, C('#8a8d92'));
    box('plain', -16.2, 4.1, -4.4, 0.7, 0.7, 0.12, C('#d9dadc'));
    // cones round the middle pillar's island, and the green board on its stand
    for (const z of [-2.6, -4.0]) {
      const [cx, cy, cz] = P(0, 0, z);
      const cone = new THREE.ConeGeometry(0.2, 0.72, 10);
      cone.translate(cx, cy + 0.38, cz);
      cb.get(cx, cz, 'plain').addGeometry(cone, new THREE.Matrix4(), C('#ef5a1f'));
      box('plain', 0, 0.03, z, 0.42, 0.06, 0.42, C('#ef5a1f'));
      box('plain', 0, 0.46, z, 0.31, 0.08, 0.31, WHITE);
    }
    // the police boards on their stands (STOP FOR CHECKING): on the middle pillar's island and by the booth
    // (the island's things on its middle line, clear of both bays' lanes: the race comes back down by the right one)
    for (const [bx, bz] of [[0, -5.2], [-11.6, -4.6]]) {
      const bh = sign('board', 'police_check', bx, 1.05, bz - 0.03, 1.1, -1);
      for (const o of [-0.45, 0.45]) box('plain', bx + o, (1.05 - bh / 2) / 2, bz, 0.05, 1.05 - bh / 2, 0.05, C('#3b3b3b'));
      box('plain', bx, 1.05, bz + 0.01, 1.14, bh + 0.04, 0.03, C('#3b3b3b'));
    }
    const gh = sign('board', 'gate_green', 0, 1.45, -6.6, 1.3, -1);
    for (const o of [-0.55, 0.55]) box('plain', o, (1.45 - gh / 2) / 2, -6.57, 0.05, 1.45 - gh / 2, 0.05, C('#d9d9d6'));
    box('plain', 0, 1.45, -6.56, 1.34, gh + 0.04, 0.03, C('#d9d9d6'));
    // the zebra crossing in front of the gate, across the whole road
    for (let x = -8.6; x < 12.2; x += 1.1) quad('paint', [x, 0.025, -9.6], [x + 0.55, 0.025, -9.6], [x + 0.55, 0.025, -6.6], [x, 0.025, -6.6], C('#f2f2ee'));
  }

  // ---- the plaza: on its raised paving (0.15 m) left of the road, south of the gate
  const PL = 0.15;
  let flagTop = null;
  {
    // the parking bays on the band beside the road (white lines across it)
    for (let z = -54; z <= -12; z += 2.6) quad('paint', [-12.7, 0.025, z], [-8.9, 0.025, z], [-8.9, 0.025, z + 0.12], [-12.7, 0.025, z + 0.12], C('#eeeeea'));
    quad('paint', [-12.8, 0.025, -54], [-12.68, 0.025, -54], [-12.68, 0.025, -11.9], [-12.8, 0.025, -11.9], C('#eeeeea'));

    // the flagpole: white steel tapering 25 m up from a stepped white plinth; a finial on top
    const FX = -23;
    const FZ = -27;
    box('plain', FX, PL + 0.18, FZ, 2.8, 0.36, 2.8, C('#e4e2dc'));
    box('plain', FX, PL + 0.5, FZ, 1.9, 0.3, 1.9, C('#ecebe6'));
    box('plain', FX, PL + 0.7, FZ, 1.0, 0.12, 1.0, C('#d3d2cd'));
    const [px, py, pz] = P(FX, PL + 0.76, FZ);
    const pole = new THREE.CylinderGeometry(0.17, 0.32, 24.2, lite ? 10 : 16);
    pole.translate(px, py + 12.1, pz);
    cb.get(px, pz, 'plain').addGeometry(pole, new THREE.Matrix4(), C('#f1f0ec'));
    const ball = new THREE.SphereGeometry(0.28, 12, 8);
    ball.translate(px, py + 24.45, pz);
    cb.get(px, pz, 'plain').addGeometry(ball, new THREE.Matrix4(), C('#c9b37a'));
    flagTop = [px + 0.2, py + 23.9, pz];
    // (its base, solid to an auto)
    world.solids?.circle(px, pz, 1.4, py - 1, py + 3, 'concrete');

    // the ibex: a statue of the Himalayan ibex in dark weathered metal, on a
    // cairn of rough stones (the plaza's, by the flag): the barrel of its body,
    // its short strong legs, the thick neck, the bearded head, and the great
    // ridged horns sweeping back over its shoulders
    {
      const IX = -21;
      const IZ = -11;
      const t = 0.5; // (turned to face the road, a little towards the gate)
      const toPlaza = (lx, lz) => [IX + lx * Math.cos(t) + lz * Math.sin(t), IZ - lx * Math.sin(t) + lz * Math.cos(t)];
      // (a geometry in the statue's own space: x across, y up from the plaza, z towards its head; into the
      // world. This frame is a mirror of the world's, so each triangle's winding is turned back round)
      const place = (g, key, col) => {
        const pos = g.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const [x, z] = toPlaza(pos.getX(i), pos.getZ(i));
          const [wx, wy, wz] = P(x, pos.getY(i), z);
          pos.setXYZ(i, wx, wy, wz);
        }
        if (g.index) {
          const ix = g.index.array;
          for (let i = 0; i < ix.length; i += 3) {
            const k = ix[i + 1];
            ix[i + 1] = ix[i + 2];
            ix[i + 2] = k;
          }
        } else {
          // (a polyhedron has no index: its triangles' second and third corners change places)
          const a = pos.array;
          for (let i = 0; i < a.length; i += 9) {
            for (let c = 0; c < 3; c++) {
              const k = a[i + 3 + c];
              a[i + 3 + c] = a[i + 6 + c];
              a[i + 6 + c] = k;
            }
          }
        }
        g.computeVertexNormals();
        const [cx, , cz] = P(IX, 0, IZ);
        cb.get(cx, cz, key).addGeometry(g, new THREE.Matrix4(), col);
      };
      // the cairn: rough stones, heaped, snow lying on their tops
      const rock = (x, y, z, sx, sy, sz, seed, col) => {
        const g = new THREE.IcosahedronGeometry(1, 1);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const n = 1 + 0.16 * Math.sin(p.getX(i) * 5.3 + seed) * Math.cos(p.getZ(i) * 4.1 + seed * 1.7) + 0.08 * Math.sin(p.getY(i) * 7.7 + seed * 2.3);
          p.setXYZ(i, p.getX(i) * n * sx, p.getY(i) * n * sy, p.getZ(i) * n * sz);
        }
        g.translate(x, y, z);
        place(g, 'plain', col);
      };
      const GREY = [C('#6f6b66'), C('#7d7973'), C('#625f5a'), C('#77736c')];
      const B = PL;
      for (const [x, y, z, sx, sy, sz, k] of [
        [0, 0.25, 0, 1.75, 0.55, 1.3, 0], [-0.9, 0.3, 0.5, 0.8, 0.45, 0.7, 1], [0.95, 0.28, -0.45, 0.85, 0.42, 0.75, 2],
        [0.85, 0.3, 0.65, 0.6, 0.38, 0.55, 3], [-0.8, 0.26, -0.7, 0.7, 0.36, 0.6, 1], [0.1, 0.72, 0.05, 1.15, 0.38, 0.85, 2],
      ]) rock(x, B + y, z, sx, sy, sz, k * 1.9 + x, GREY[k]);
      // (snow on the cairn's top and lying in its hollows)
      {
        const g = new THREE.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2);
        g.scale(1.05, 0.12, 0.78);
        g.translate(0.1, B + 1.02, 0.05);
        place(g, 'snow', SNOW);
        for (const [x, z, r] of [[-1.25, 0.2, 0.55], [1.2, -0.1, 0.6], [0.3, 1.1, 0.5]]) {
          const h = new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2);
          h.scale(r, 0.22, r * 0.8);
          h.translate(x, B, z);
          place(h, 'snow', SNOW);
        }
      }
      // the animal (life size and a little more), standing on the cairn's top
      const Y0 = B + 1.04;
      const METAL = C('#4b3a2c');
      const METAL2 = C('#5d4835');
      const HORN = C('#6e5a43');
      const ell = (x, y, z, sx, sy, sz, col, rx = 0) => {
        const g = new THREE.SphereGeometry(1, 18, 12);
        g.scale(sx, sy, sz);
        if (rx) g.rotateX(rx);
        g.translate(x, Y0 + y, z);
        place(g, 'plain', col);
      };
      // (a tapered limb or neck from a to b)
      const limb = (a, b, r0, r1, col) => {
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const dz = b[2] - a[2];
        const len = Math.hypot(dx, dy, dz);
        const g = new THREE.CylinderGeometry(r1, r0, len, 10, 1);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
        g.applyQuaternion(q);
        g.translate((a[0] + b[0]) / 2, Y0 + (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
        place(g, 'plain', col);
      };
      ell(0, 0.98, 0, 0.36, 0.38, 0.78, METAL); // (the barrel)
      ell(0, 1.06, 0.42, 0.37, 0.43, 0.42, METAL2); // (the shoulders, deep)
      ell(0, 1.02, -0.5, 0.34, 0.37, 0.36, METAL); // (the haunches)
      limb([0, 1.18, 0.6], [0, 1.62, 0.92], 0.24, 0.16, METAL2); // (the thick neck)
      ell(0, 1.74, 1.04, 0.13, 0.15, 0.27, METAL, 0.45); // (the head, nose down)
      ell(0, 1.62, 1.24, 0.085, 0.09, 0.12, METAL2); // (the muzzle)
      limb([0, 1.56, 1.16], [0, 1.3, 1.1], 0.06, 0.012, METAL); // (the beard)
      for (const sg of [-1, 1]) {
        limb([sg * 0.1, 1.85, 0.94], [sg * 0.24, 1.9, 0.86], 0.035, 0.012, METAL2); // (the ears)
        // the legs: the forelegs straight under the shoulders, the hind ones angled at the hock; hooves
        limb([sg * 0.19, 0.9, 0.48], [sg * 0.2, 0.46, 0.5], 0.1, 0.07, METAL);
        limb([sg * 0.2, 0.46, 0.5], [sg * 0.2, 0.05, 0.52], 0.06, 0.05, METAL);
        limb([sg * 0.18, 0.92, -0.52], [sg * 0.19, 0.5, -0.64], 0.11, 0.07, METAL);
        limb([sg * 0.19, 0.5, -0.64], [sg * 0.2, 0.05, -0.56], 0.06, 0.05, METAL);
        for (const z of [0.53, -0.55]) {
          const hoof = new THREE.CylinderGeometry(0.055, 0.07, 0.09, 8);
          hoof.translate(sg * 0.2, Y0 + 0.045, z);
          place(hoof, 'plain', C('#2f251c'));
        }
        // the horn: a thick ridged arc up from the brow and back over the shoulders, tapering to its tip
        {
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(sg * 0.07, 1.86, 0.98),
            new THREE.Vector3(sg * 0.12, 2.18, 0.9),
            new THREE.Vector3(sg * 0.17, 2.46, 0.6),
            new THREE.Vector3(sg * 0.21, 2.5, 0.22),
            new THREE.Vector3(sg * 0.24, 2.3, -0.08),
            new THREE.Vector3(sg * 0.25, 2.02, -0.2),
          ]);
          const NS = 40;
          const NR = 9;
          const pos = [];
          const idx = [];
          const up = new THREE.Vector3();
          const side = new THREE.Vector3();
          for (let i = 0; i <= NS; i++) {
            const u = i / NS;
            const c = curve.getPointAt(u);
            const tan = curve.getTangentAt(u);
            side.set(1, 0, 0).sub(tan.clone().multiplyScalar(tan.x)).normalize();
            up.crossVectors(tan, side).normalize();
            // (the ridges across its front, every few centimetres, fading to the tip)
            const r = (0.075 * (1 - u) + 0.014) * (1 + 0.18 * Math.max(0, Math.sin(u * Math.PI * 2 * 11)) * (1 - u));
            for (let j = 0; j < NR; j++) {
              const a = (j / NR) * Math.PI * 2;
              pos.push(c.x + (side.x * Math.cos(a) + up.x * Math.sin(a)) * r, Y0 + c.y + (side.y * Math.cos(a) + up.y * Math.sin(a)) * r, c.z + (side.z * Math.cos(a) + up.z * Math.sin(a)) * r);
            }
          }
          for (let i = 0; i < NS; i++) {
            for (let j = 0; j < NR; j++) {
              const a0 = i * NR + j;
              const a1 = i * NR + ((j + 1) % NR);
              idx.push(a0, a0 + NR, a1, a1, a0 + NR, a1 + NR);
            }
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          g.setIndex(idx);
          place(g, 'plain', HORN);
        }
      }
      limb([0, 1.18, -0.82], [0, 1.32, -0.95], 0.05, 0.015, METAL); // (the short tail)
      const [mx, my, mz] = P(IX, PL, IZ);
      world.solids?.circle(mx, mz, 1.6, my - 1, my + 3, 'concrete');
    }
    // the board about the tunnel, on its two posts
    {
      const h = sign('board', 'gate_info', -17.6, PL + 1.75, -15.0, 1.9, -1);
      for (const o of [-0.8, 0.8]) box('plain', -17.6 + o, PL + (1.75 - h / 2) / 2, -14.95, 0.08, 1.75 - h / 2, 0.08, C('#7d858c'));
      box('plain', -17.6, PL + 1.75, -14.93, 1.95, h + 0.06, 0.04, C('#7d858c'));
    }
    // the electrical panels: a concrete stand on four legs, three white cabinets, a green roof on red posts
    {
      const EX = -27;
      const EZ = -38;
      for (const [dx, dz] of [[-1.7, -0.8], [1.7, -0.8], [-1.7, 0.8], [1.7, 0.8]]) box('plain', EX + dx, PL + 0.7, EZ + dz, 0.35, 1.4, 0.35, C('#9a978f'));
      box('plain', EX, PL + 1.5, EZ, 4.3, 0.2, 2.2, C('#a9a69e'));
      for (const dx of [-1.2, 0, 1.2]) box('plain', EX + dx, PL + 2.35, EZ, 0.85, 1.5, 0.55, C('#e3e4e1'));
      for (const [dx, dz] of [[-2.0, -0.9], [2.0, -0.9], [-2.0, 0.9], [2.0, 0.9]]) box('plain', EX + dx, PL + 2.9, EZ + dz, 0.1, 2.8, 0.1, C('#c8542c'));
      quad('plainQ', [EX - 2.3, PL + 4.35, EZ - 1.2], [EX + 2.3, PL + 4.35, EZ - 1.2], [EX + 2.3, PL + 4.05, EZ + 1.2], [EX - 2.3, PL + 4.05, EZ + 1.2], C('#4f9a86'));
      quad('snowQ', [EX - 2.1, PL + 4.43, EZ - 1.0], [EX + 2.1, PL + 4.43, EZ - 1.0], [EX + 2.1, PL + 4.15, EZ + 1.0], [EX - 2.1, PL + 4.15, EZ + 1.0], SNOW);
      // the concrete pole beside it
      const [qx, qy, qz] = P(EX + 3.2, PL, EZ - 2.5);
      const pole = new THREE.CylinderGeometry(0.11, 0.16, 9, 8);
      pole.translate(qx, qy + 4.5, qz);
      cb.get(qx, qz, 'plain').addGeometry(pole, new THREE.Matrix4(), C('#a7a8a4'));
    }
    // the tea hut: walls in grey bands, a pink hip roof, its porch to the road; drums by it
    {
      const X0 = -21.0;
      const X1 = -15.5;
      const Z0 = -51.0;
      const Z1 = -43.0;
      const WH = 2.7;
      const xc = (X0 + X1) / 2;
      const zc = (Z0 + Z1) / 2;
      box('plain', xc, PL + 0.12, zc, X1 - X0 + 0.4, 0.24, Z1 - Z0 + 0.4, C('#8e8c86'));
      for (let y = 0.24, k = 0; y < WH; k++) {
        const dark = k % 2 === 1;
        const h = Math.min(WH - y, dark ? 0.22 : 0.42);
        box('plain', xc, PL + y + h / 2, zc, X1 - X0, h, Z1 - Z0, dark ? C('#55565a') : C('#c9c8c3'));
        y += h;
      }
      // its door and window to the road, the window on the end
      box('plain', X1 + 0.02, PL + 1.2, zc + 1.4, 0.04, 2.0, 1.0, C('#3a3a3c'));
      box('plain', X1 + 0.02, PL + 1.6, zc - 1.6, 0.04, 0.8, 1.0, C('#2f3a44'));
      box('plain', xc, PL + 1.8, Z0 - 0.02, 0.9, 0.7, 0.04, C('#2f3a44'));
      // the hip roof: four slopes up to a short ridge, pink corrugated
      const PINK = C('#d23a5f');
      const PINK2 = C('#bd3354');
      const ov = 0.45;
      const ey = PL + WH + 0.05;
      const ry = ey + 1.5;
      const a = [X0 - ov, ey, Z0 - ov];
      const b = [X1 + ov, ey, Z0 - ov];
      const c = [X1 + ov, ey, Z1 + ov];
      const d = [X0 - ov, ey, Z1 + ov];
      const r0 = [xc, ry, Z0 + 1.6];
      const r1 = [xc, ry, Z1 - 1.6];
      quad('plainQ', b, c, r1, r0, PINK);
      quad('plainQ', d, a, r0, r1, PINK2);
      quad('plainQ', a, b, r0, r0, PINK2);
      quad('plainQ', c, d, r1, r1, PINK);
      // snow on its roof's upper part
      const sh = (p, k) => [xc + (p[0] - xc) * k, ey + (p[1] - ey) * k + (ry - ey) * (1 - k) + 0.08, zc + (p[2] - zc) * k];
      quad('snowQ', sh(b, 0.75), sh(c, 0.75), [r1[0], r1[1] + 0.08, r1[2]], [r0[0], r0[1] + 0.08, r0[2]], SNOW);
      quad('snowQ', sh(d, 0.75), sh(a, 0.75), [r0[0], r0[1] + 0.08, r0[2]], [r1[0], r1[1] + 0.08, r1[2]], SNOW);
      // the porch: a little gable on two posts over the door, steps down to the road
      const PX = X1 + 1.5;
      for (const dz of [-1.2, 1.2]) box('plain', PX - 0.1, PL + 1.3, zc + 1.4 + dz, 0.1, 2.6, 0.1, C('#d6d4ce'));
      quad('plainQ', [X1, ey - 0.2, zc + 0.0], [PX + 0.2, ey - 0.35, zc + 0.0], [PX + 0.2, ey + 0.35, zc + 1.4], [X1, ey + 0.5, zc + 1.4], PINK);
      quad('plainQ', [X1, ey - 0.2, zc + 2.8], [PX + 0.2, ey - 0.35, zc + 2.8], [PX + 0.2, ey + 0.35, zc + 1.4], [X1, ey + 0.5, zc + 1.4], PINK2);
      box('plain', X1 + 0.9, PL + 0.08, zc + 1.4, 1.6, 0.16, 2.6, C('#a9a69e'));
      // the drums: orange and blue, by the porch
      for (const [dx, dz, col] of [[0.5, -1.0, C('#d4541c')], [0.55, -1.75, C('#2457a3')], [1.15, -1.4, C('#2457a3')]]) {
        const [qx, qy, qz] = P(X1 + dx, PL, zc + dz);
        const drum = new THREE.CylinderGeometry(0.29, 0.29, 0.88, 12);
        drum.translate(qx, qy + 0.44, qz);
        cb.get(qx, qz, 'plain').addGeometry(drum, new THREE.Matrix4(), col);
      }
    }
    // the wooden posts along the plaza's edge over the valley
    for (let z = -56; z <= -5; z += 2.5) box('plain', -31.5, PL + 0.35, z, 0.16, 0.7, 0.16, POST);
  }

  // ---- snow the ploughs left: heaped at the plaza's far edge, round the corners
  {
    // (a soft mound: half a sphere, lumpy by where each point faces, so the seam's twin points move alike)
    const dome = new THREE.SphereGeometry(1, lite ? 9 : 14, lite ? 4 : 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const heap = (x, z, sx, sy, sz, turn = 0) => heapAt(x, z, Math.max(ground(x, z), 0), sx, sy, sz, turn);
    function heapAt(x, z, gy, sx, sy, sz, turn = 0) {
      const [wx, wy, wz] = P(x, gy - 0.12, z);
      const g = dome.clone();
      const pos = g.attributes.position;
      const seed = x * 0.37 + z * 0.61;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        const n = 1 + 0.13 * Math.sin(px * 3.1 + pz * 1.7 + seed) * Math.cos(pz * 2.6 - px * 0.9 + seed * 1.3) + 0.06 * Math.sin(px * 7.3 + pz * 5.1 + seed);
        pos.setXYZ(i, px * n, py * (0.92 + 0.16 * n - 0.08), pz * n);
      }
      g.scale(sx / 2, sy, sz / 2);
      g.rotateY(headingAt(z) + turn);
      g.translate(wx, wy, wz);
      g.computeVertexNormals();
      cb.get(wx, wz, 'snow').addGeometry(g, new THREE.Matrix4(), SNOW);
    }
    // (round the plaza and the yard on the left the snow lies in the ploughs' windrow: world/manali.js)
    // (the snow pushed against the foot of the cut face, on the paving's edge)
    const foot = (z, sx, sy, sz, turn) => {
      const [wx, wy, wz] = P(12.6, -0.12, z);
      const g = dome.clone();
      g.scale(sx / 2, sy, sz / 2);
      g.rotateY(headingAt(z) + turn);
      g.translate(wx, wy, wz);
      g.computeVertexNormals();
      cb.get(wx, wz, 'snow').addGeometry(g, new THREE.Matrix4(), SNOW);
    };
    foot(-50, 2.4, 1.2, 6.0, 0.1);
    foot(-36, 2.0, 1.4, 7.5, -0.05);
    foot(-20, 2.2, 1.1, 6.5, 0.08);
    heap(6.6, -62.5, 2.8, 1.2, 3.6, -0.2);
  }

  const snowMat = mats.snowSurface;
  const paintMat = (mats.gatePaint ||= paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { paint: 0.2, grime: 0.3 }));
  const plainQ = (mats.plainTwoSided ||= paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, side: THREE.DoubleSide }), { paint: 1.1, grime: 1 }));
  const snowQ = (mats.snowTwoSided ||= paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, side: THREE.DoubleSide }), { paint: 0.18, grime: 0 }));
  snowQ.userData.snow = true;
  cb.build(group, { plain: mats.plain, plainQ, snow: snowMat || snowQ, snowQ, paint: paintMat, cut: world.signMats.cut, board: world.signMats.board, lamp: mats.emissiveVC }, new Set(['plain', 'plainQ']));
  group.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true;
  });
  return { group, flagTop };
}
