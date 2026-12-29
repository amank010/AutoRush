import * as THREE from 'three';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { RAMP_SOFT, paintWorld } from './materials.js';
import { addSignQuad } from './signs.js';
import { makeCanvas, canvasTexture, mulberry32 } from './textures.js';

// The Atal Tunnel's two portals, from the drives (February 2021 in snow, both
// ways; a 2024 walk-up), photos (Wikimedia Commons: the opening in 2020, a
// drive in 2022, the South Portal in 2023) and the map.
//
// The South Portal (Dhundi, 3,060 m):
//  - the cut-and-cover box the road runs into, standing in its cutting: its
//    piers clad in grey stone laid in courses with timber bands between them
//    (the hills' kath-kuni way of building), a timber-slatted, lit ceiling
//  - over the mouth a broad mono-pitch timber canopy, rising from left to
//    right as you face it, its fascia lettered in steel: SOUTH PORTAL (ALT.
//    10,040 FT.) over ATAL TUNNEL, ROHTANG, the mark at its end
//  - above and behind it all the avalanche gallery's great plain concrete face
//  - lit panels either side of the mouth, signals, the 40 signs, the zebra
//    crossing; on the left a white booth and the low timber building with its
//    arched windows; boards on stands (NO STOPPING HERE)
//  - the great retaining wall of long grey blocks along the approach's right
//
// The North Portal (Teling, 3,071 m):
//  - a steep gable over the mouth clad in brown timber, braced under its
//    eaves, a green metal roof; on it the mark, BORDER ROADS ORGANISATION,
//    ATAL TUNNEL, ROHTANG (ALT 10,075 FT.) and NORTH PORTAL in white
//  - a stepped timber cornice over the mouth, grey stone piers, the louvred
//    wall of the ventilation plant on the left, the LED board (WELCOME TO
//    ATAL TUNNEL ROHTANG), signals, the boom raised
//  - behind, the ventilation building's long green-roofed shed
//
// Local frame: x across the road (+ right, facing the portal), y up from the
// road at the mouth, z along the axis (+ into the tunnel); the facade at z 0.

const C = (h) => new THREE.Color(h);
const STONE = [C('#8f8b85'), C('#7f7b76'), C('#9b968f'), C('#86827c')];
const STONE_N = [C('#b4b2ad'), C('#a3a19c'), C('#bdbbb5'), C('#aaa7a1')];
// (stained deodar, a warm mid-brown in the photos; lit by the snow's glare, any redder reads as orange)
const TIMBER = C('#7c4a2b');
const TIMBER_DK = C('#56311b');
const TIMBER_RED = C('#8a3d22');
const BAND = C('#7a3a26');
const SLAT = C('#8c5a37');
const CONCRETE = C('#c9c6bf');
const GALLERY = C('#a9a8a3');
const WALL_IN = C('#d5cfc1');
const CREAM = C('#d9cfae');
const ROOF_G = C('#3f7d4c');
const LIGHT = C('#fff3d6').multiplyScalar(2.2);
const AMBER = C('#ffb02e').multiplyScalar(2.4);
const GREEN_LIT = C('#3dff6a').multiplyScalar(1.8);
const SNOW = C('#f2f5f9');

/** Long grey precast blocks with deep joints (the retaining wall): a tile 6.4 m x 3.6 m, two blocks by four courses. */
function blockTexture() {
  const W = 512;
  const H = 288;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(17);
  const bw = W / 2;
  const bh = H / 4;
  for (let j = 0; j < 4; j++) {
    for (let i = -1; i < 3; i++) {
      const x = i * bw + (j % 2 ? bw / 2 : 0);
      const g = 168 + rnd() * 26;
      ctx.fillStyle = `rgb(${g},${g - 1},${g - 4})`;
      ctx.fillRect(x, j * bh, bw, bh);
      // weathering streaks down each block
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = `rgba(80,76,70,${rnd() * 0.14})`;
        ctx.fillRect(x + rnd() * bw, j * bh, 2 + rnd() * 7, bh * (0.4 + rnd() * 0.6));
      }
    }
  }
  ctx.strokeStyle = 'rgba(70,68,64,0.9)';
  ctx.lineWidth = 4;
  for (let j = 0; j <= 4; j++) {
    ctx.beginPath();
    ctx.moveTo(0, j * bh);
    ctx.lineTo(W, j * bh);
    ctx.stroke();
    for (let i = -1; i < 3; i++) {
      const x = i * bw + (j % 2 ? bw / 2 : 0);
      ctx.beginPath();
      ctx.moveTo(x, j * bh);
      ctx.lineTo(x, (j + 1) * bh);
      ctx.stroke();
    }
  }
  return canvasTexture(c);
}

/**
 * Builds a portal at `at` (the road's centre line where the bore begins:
 * { x, y, z, tx, tz, rx, rz } with t into the tunnel). Returns a Group.
 * opts.wall: [[x, y, z], ...] the road's right edge (facing the portal) along
 * the approach, for the retaining wall; opts.south: the South Portal (else
 * the North).
 */
export function buildPortal(world, at, { wall = [], south = true, yAt = null } = {}) {
  const { atlas, mats } = world;
  const groundAt = world.groundAt || (() => at.y);
  const group = new THREE.Group();
  group.name = south ? 'atalSouthPortal' : 'atalNorthPortal';
  const cb = new ChunkedBuilder(1000);
  const heading = Math.atan2(at.tx, at.tz);
  // (y up from the race road's own height: at the facade outside, z m in inside the box; opts.yAt)
  const baseY = (z) => (yAt ? yAt(Math.max(0, z)) : at.y);
  const P = (x, y, z) => [at.x + at.rx * x + at.tx * z, baseY(z) + y, at.z + at.rz * x + at.tz * z];
  const box = (key, x, y, z, sx, sy, sz, col) => {
    const [wx, wy, wz] = P(x, y, z);
    cb.get(wx, wz, key).box(wx, wy, wz, sx, sy, sz, heading, col);
  };
  // (a quad's corners in the frame above: x right, y up, z in is a mirror of
  // the world's axes, so whichever way round they're given, it is drawn
  // two-sided: plainQ, roof, paint)
  const quad = (key, a, b, c, d, col) => {
    const q = [P(...a), P(...b), P(...c), P(...d)];
    cb.get(q[0][0], q[0][2], key === 'plain' ? 'plainQ' : key).quad(q[0], q[1], q[2], q[3], [0, 0, 1, 0, 1, 1, 0, 1], col);
  };
  // a sign facing out of the tunnel (towards whoever comes up to the portal), its centre at (x, y, z)
  const sign = (key, item, x, y, z, w) => {
    const it = atlas.get(item);
    const [sx, sy, sz] = P(x, y, z);
    addSignQuad(cb.get(sx, sz, key), it, sx, sy, sz, w, w / it.aspect, heading + Math.PI);
    return w / it.aspect;
  };
  // the road's own height at a point of the frame (the ground under the asphalt is 0.35 below it)
  const carvedAt = world.carvedAt || groundAt;
  const roadY = (x, z) => {
    const [wx, wy, wz] = P(x, 0, z);
    return carvedAt(wx, wz) + 0.35 - wy;
  };

  // a block from x0 to x1, y0 to y1, z0 to z1 with the box's own volume left
  // out (the road and its walls, up to the box's roof): three blocks, left,
  // right and over it
  const aroundBox = (x0, x1, y0, y1, z0, z1, col) => {
    const OW = 8.45;
    const RF = 8.65;
    const zc = (z0 + z1) / 2;
    const dz = z1 - z0;
    if (x0 < -OW) box('plain', (x0 - OW) / 2, (y0 + y1) / 2, zc, -OW - x0, y1 - y0, dz, col);
    if (x1 > OW) box('plain', (x1 + OW) / 2, (y0 + y1) / 2, zc, x1 - OW, y1 - y0, dz, col);
    if (y1 > RF) box('plain', (Math.max(x0, -OW) + Math.min(x1, OW)) / 2, (Math.max(y0, RF) + y1) / 2, zc, Math.min(x1, OW) - Math.max(x0, -OW), y1 - Math.max(y0, RF), dz, col);
  };

  // ---- the cut-and-cover box: its shell, standing out of the mountain.
  // Inside it (its walls, ceiling and beams, its lamps, the walkways) it is
  // drawn with the bore, by the tunnel's own light (buildBore)
  const BOX_L = 30; // m it stands out of the mountain
  const IN_W = 5.25; // half the clear width (8 m of road, a walkway each side)
  const OUT_W = 8.4; // half its outer width
  const CEIL = 7.2;
  const ROOF = 8.6;
  for (const side of [-1, 1]) box('plain', side * (IN_W + OUT_W) / 2, ROOF / 2, BOX_L / 2, OUT_W - IN_W, ROOF, BOX_L, CONCRETE);
  box('plain', 0, (CEIL + ROOF) / 2, BOX_L / 2, OUT_W * 2, ROOF - CEIL, BOX_L, CONCRETE);

  if (south) southFront();
  else northFront();

  function southFront() {
    // As the photos and the drives (2021-2024) show it, facing it:
    //  - two stone pillars either side of the mouth (grey stone in courses,
    //    thin red-brown bands), standing out in front of the box
    //  - over them a broad timber fascia, its foot level, its top the roof's
    //    line rising to the right; on it in steel letters SOUTH PORTAL (ALT.
    //    10,040 FT.) over ATAL TUNNEL, ROHTANG, the mark at its high end
    //  - the roof's high end carried on a timber post right of the right pillar
    //  - the same roof line on down to the left over the low timber building
    //    with its arched windows, one long mono-pitch roof
    //  - the porch under the canopy: stone walls, a lit ceiling, the box beyond
    //  - the gallery's plain concrete headwall over it all, the LED board on top
    const ZP = -4.2; // the pillars' middle (1.6 m deep)
    const ZF = -5.15; // the fascia's face
    const ZE = -5.5; // the roof's front edge
    const ZB = 2.5; // the roof's back, against the headwall
    const FB = 8.0; // the fascia's foot (level), the porch's ceiling
    const XA = -28; // the building's left end: the roof line's low end
    const XE = 9.5; // the roof's high end: the timber post's outer face
    const roofY = (x) => 6.2 + ((x - XA) * (12.8 - 6.2)) / (XE - XA);
    const PX1 = 7.9; // the pillars from the mouth's walls (IN_W) out to here
    // stone in courses with thin red-brown bands (the gate's stone)
    const stonePier = (x0, x1, z0, z1, top) => {
      let y = 0.3;
      for (let k = 0; y < top - 0.01; k++) {
        const band = k % 2 === 1;
        const h = Math.min(top - y, band ? 0.1 : 0.62);
        box('plain', (x0 + x1) / 2, y + h / 2, (z0 + z1) / 2, x1 - x0 + (band ? 0.04 : 0), h, z1 - z0 + (band ? 0.04 : 0), band ? BAND : STONE[(k * 7 + Math.round(x0 * 3)) % STONE.length]);
        y += h;
      }
      // (its plinth)
      box('plain', (x0 + x1) / 2, 0.15, (z0 + z1) / 2, x1 - x0 + 0.24, 0.3, z1 - z0 + 0.24, C('#77736d'));
    };
    for (const sg of [-1, 1]) {
      const xi = sg * IN_W;
      const xo = sg * PX1;
      stonePier(Math.min(xi, xo), Math.max(xi, xo), ZP - 0.8, ZP + 0.8, FB);
      // the porch's side, back from the pillar to the box: solid, its face to the road stone, then plain
      box('plain', sg * (IN_W + OUT_W) / 2, FB / 2, (ZP + 0.8) / 2, OUT_W - IN_W, FB, -(ZP + 0.8), CONCRETE);
      for (let y = 0.3, k = 0; y < 3.6; k++) {
        const band = k % 2 === 1;
        const h = band ? 0.1 : 0.62;
        box('plain', sg * (IN_W - 0.03), y + h / 2, (ZP + 0.8) / 2, 0.08, h, -(ZP + 0.8), band ? BAND : STONE[(k * 3 + 1) % STONE.length]);
        y += h;
      }
      box('plain', sg * (IN_W - 0.02), (3.6 + FB) / 2, (ZP + 0.8) / 2, 0.06, FB - 3.6, -(ZP + 0.8), WALL_IN);
      // a row of lamps along each of its walls, under the canopy
      for (let z = ZP + 1.2; z < -0.3; z += 0.7) box('emissive', sg * (IN_W - 0.08), 5.6, z, 0.06, 0.16, 0.3, LIGHT);
    }
    // the roof's high end: a timber post right of the right pillar, boarded
    {
      const x0 = PX1;
      const x1 = XE;
      const top = roofY(XE);
      box('plain', (x0 + x1) / 2, top / 2, ZP, x1 - x0, top, 1.8, TIMBER);
      for (let x = x0 + 0.2; x < x1 - 0.1; x += 0.4) box('plain', x, top / 2, ZP - 0.92, 0.05, top, 0.04, TIMBER_DK);
      box('plain', (x0 + x1) / 2, 0.15, ZP, x1 - x0 + 0.2, 0.3, 2.0, C('#77736d'));
    }
    // the fascia: timber boards laid along (the photos), its foot level at FB, its top the roof's line
    {
      const xAt = (y) => XA + ((y - 6.2) * (XE - XA)) / (12.8 - 6.2); // (where the roof's line is at height y)
      const BH = 0.32;
      for (let ya = FB, k = 0; ya < roofY(XE) - 0.01; ya += BH, k++) {
        const yb = Math.min(roofY(XE), ya + BH);
        const x0 = Math.max(-PX1, xAt(ya));
        const x1 = Math.max(-PX1, xAt(yb));
        if (x0 >= XE - 0.01) break;
        quad('plain', [XE, ya, ZF], [x0, ya, ZF], [x1, yb, ZF], [XE, yb, ZF], k % 2 ? TIMBER : SLAT);
        // (the shadow line between each board and the next)
        quad('plain', [XE, ya, ZF - 0.012], [x0, ya, ZF - 0.012], [Math.max(-PX1, xAt(ya + 0.035)), ya + 0.035, ZF - 0.012], [XE, ya + 0.035, ZF - 0.012], TIMBER_DK);
      }
      // a dark beam along its foot, the porch's lintel
      box('plain', (XE - PX1) / 2, FB - 0.12, ZF + 0.25, XE + PX1, 0.36, 0.6, TIMBER_DK);
      // its left end, down to the building's own roof line
      quad('plain', [-PX1, FB, ZF], [-PX1, FB, -4.6], [-PX1, roofY(-PX1), -4.6], [-PX1, roofY(-PX1), ZF], TIMBER);
      // the name: steel letters fixed on the boards
      sign('cut', 'portal_atal', 0.9, FB + 1.25, ZF - 0.05, 14.2);
    }
    // the porch's ceiling: level at FB, boarded, two lines of lamps converging on the mouth
    {
      quad('plain', [-PX1, FB, ZF], [XE, FB, ZF], [XE, FB, 0], [-PX1, FB, 0], SLAT);
      for (let z = ZF + 0.4; z < -0.2; z += 0.6) for (const x of [-3.2, 3.2]) box('emissive', x + (z - ZF) * 0.12 * Math.sign(-x), FB - 0.04, z, 0.24, 0.05, 0.36, LIGHT);
      // (over the box's mouth, from its ceiling up to the porch's: timber)
      box('plain', 0, (CEIL + FB) / 2, -0.1, IN_W * 2, FB - CEIL, 0.2, TIMBER);
    }
    // ---- the roof: one mono-pitch roof from the building's left end to the
    // post, its front edge a deep timber eave, snow lying on it
    {
      const N = 18;
      for (let k = 0; k < N; k++) {
        const xa = XA - 0.5 + ((XE + 0.6 - XA) * k) / N;
        const xb = XA - 0.5 + ((XE + 0.6 - XA) * (k + 1)) / N;
        const ya = roofY(xa);
        const yb = roofY(xb);
        // the roof itself (dark timber shingles), rising a little to the back
        quad('roof', [xa, ya + 0.38, ZE], [xb, yb + 0.38, ZE], [xb, yb + 0.7, ZB], [xa, ya + 0.7, ZB], TIMBER_DK);
        // snow on it
        quad('over', [xa, ya + 0.62, ZE + 0.3], [xb, yb + 0.62, ZE + 0.3], [xb, yb + 0.92, ZB - 0.3], [xa, ya + 0.92, ZB - 0.3], SNOW);
        // the eave board along its front edge
        quad('plain', [xb, yb - 0.08, ZE], [xa, ya - 0.08, ZE], [xa, ya + 0.4, ZE], [xb, yb + 0.4, ZE], TIMBER_RED);
        // its underside, out to the fascia / the building's front
        quad('plain', [xa, ya - 0.08, ZE], [xa, ya - 0.08, ZF + 0.01], [xb, yb - 0.08, ZF + 0.01], [xb, yb - 0.08, ZE], SLAT);
      }
      // its high end, over the post and back to the headwall
      quad('plain', [XE + 0.1, FB, ZE], [XE + 0.1, FB, ZB], [XE + 0.1, roofY(XE) + 0.7, ZB], [XE + 0.1, roofY(XE) + 0.4, ZE], TIMBER);
    }

    // ---- the low timber building on the left: five arched windows, a railing under them, timber over them to the roof
    {
      const X0 = XA;
      const X1 = -PX1;
      const ZF0 = -4.6;
      const H = 4.6;
      const zc = (ZF0 + ZB) / 2;
      box('plain', (X0 + X1) / 2, 0.35, zc, X1 - X0, 0.7, ZB - ZF0, STONE[1]);
      box('plain', (X0 + X1) / 2, (0.7 + H) / 2, zc + 0.1, X1 - X0, H - 0.7, ZB - ZF0 - 0.2, TIMBER);
      const NW = 5;
      const span = (X1 - X0) / NW;
      const TEAL = C('#3f6f7a');
      for (let k = 0; k < NW; k++) {
        const xc = X0 + span * (k + 0.5);
        const ww = span * 0.62;
        const r = ww / 2;
        const SPRING = 3.0; // (where each arch springs: a half round of the window's width over it, to about 4.25 m)
        // the window: its glass, its arch (a half round, in steps), timber round it
        box('plain', xc, (1.4 + SPRING) / 2, ZF0 - 0.03, ww, SPRING - 1.4, 0.06, TEAL);
        const NS = 8;
        for (let j = 0; j < NS; j++) {
          const f = Math.sqrt(Math.max(0, 1 - ((j + 0.5) / NS) ** 2));
          box('plain', xc, SPRING + ((j + 0.5) / NS) * r, ZF0 - 0.03, ww * f, r / NS + 0.01, 0.06, TEAL);
        }
        for (const sd of [-1, 1]) box('plain', xc + sd * (r + 0.08), (1.3 + SPRING) / 2, ZF0 - 0.06, 0.16, SPRING - 1.3, 0.1, TIMBER_DK);
        // (the arch's frame: in short pieces round the half round)
        for (let j = 0; j <= 10; j++) {
          const a = (j / 10) * Math.PI;
          box('plain', xc + Math.cos(a) * (r + 0.08), SPRING + Math.sin(a) * (r + 0.08), ZF0 - 0.06, 0.2, 0.2, 0.1, TIMBER_DK);
        }
        box('plain', xc, 1.32, ZF0 - 0.06, ww + 0.3, 0.14, 0.12, TIMBER_DK);
      }
      // the railing along the front, under the windows
      box('plain', (X0 + X1) / 2, 1.15, ZF0 - 0.25, X1 - X0, 0.1, 0.1, TIMBER_DK);
      for (let x = X0 + 0.3; x < X1; x += 0.35) box('plain', x, 0.92, ZF0 - 0.25, 0.06, 0.45, 0.06, TIMBER_DK);
      // the slate pent roof over the windows, snow on it (the photos: a dark band between the arches and the timber above)
      quad('plain', [X0, 4.85, ZF0 + 0.05], [X1, 4.85, ZF0 + 0.05], [X1, 4.42, ZF0 - 0.75], [X0, 4.42, ZF0 - 0.75], C('#4a4f55'));
      quad('over', [X0, 4.95, ZF0 - 0.02], [X1, 4.95, ZF0 - 0.02], [X1, 4.58, ZF0 - 0.62], [X0, 4.58, ZF0 - 0.62], SNOW);
      box('plain', (X0 + X1) / 2, 4.38, ZF0 - 0.76, X1 - X0, 0.12, 0.06, TIMBER_DK);
      // over the windows to the roof: boards, laid along
      for (let y = H, k = 0; y < roofY(X1) - 0.05; y += 0.3, k++) {
        const ya = y;
        const yb = y + 0.3;
        // (each course from the left end, where the roof is low, to the right)
        const xs = Math.max(X0, XA + ((ya - 6.2) * (XE - XA)) / (12.8 - 6.2));
        if (xs >= X1) continue;
        quad('plain', [X1, ya, ZF0 - 0.01], [xs, ya, ZF0 - 0.01], [xs, Math.min(yb, roofY(xs)), ZF0 - 0.01], [X1, Math.min(yb, roofY(X1)), ZF0 - 0.01], k % 2 ? TIMBER : SLAT);
      }
      // its left end up to the roof
      quad('plain', [X0, 0.7, ZF0], [X0, 0.7, ZB], [X0, roofY(X0) + 0.4, ZB], [X0, roofY(X0) + 0.2, ZF0], TIMBER);
    }

    // ---- the gallery's headwall: plain concrete over and behind it all, along the hillside; the LED board on top
    {
      const X0 = -38;
      const X1 = 17;
      const ZG = ZB + 0.3;
      const DEPTH = 42;
      const TOP = 16;
      // (around the box, never across it: the road runs on through under it)
      aroundBox(X0, X1, 0, TOP, ZG, ZG + DEPTH, GALLERY);
      box('plain', (X0 + X1) / 2, TOP + 0.25, ZG + DEPTH / 2, X1 - X0 - 0.4, 0.5, DEPTH - 0.4, SNOW);
      // its panels' joints (down to the ground either side of the box, from its roof up over it), its coping
      for (let x = X0 + 6; x < X1; x += 6) {
        const y0 = Math.abs(x) < 8.5 ? 8.65 : 0;
        box('plain', x, (TOP + y0) / 2, ZG - 0.03, 0.12, TOP - y0, 0.06, C('#8b8a86'));
      }
      box('plain', (X0 + X1) / 2, TOP - 0.3, ZG - 0.12, X1 - X0, 0.6, 0.3, C('#bab9b4'));
      // the LED board on its frame on top
      const bx = -3;
      const h = sign('board', 'led_atal', bx, TOP + 2.0, ZG - 0.32, 7.0);
      box('plain', bx, TOP + 2.0, ZG - 0.2, 7.2, h + 0.2, 0.18, C('#1d1f22'));
      for (const o of [-2.8, 2.8]) box('plain', bx + o, TOP + 0.5, ZG - 0.2, 0.18, 1.2, 0.18, C('#3a3c40'));
    }

    // ---- at the mouth: the booth (white, a pitched roof), the signals, the 40 signs, the boards
    {
      box('plain', -8.2, 1.3, -6.5, 2.0, 2.6, 2.2, C('#eef0ee'));
      for (const sg of [-1, 1]) quad('plain', sg < 0 ? [-9.4, 2.6, -6.5 + sg * 1.35] : [-7.0, 2.6, -6.5 + sg * 1.35], sg < 0 ? [-7.0, 2.6, -6.5 + sg * 1.35] : [-9.4, 2.6, -6.5 + sg * 1.35], sg < 0 ? [-7.0, 3.3, -6.5] : [-9.4, 3.3, -6.5], sg < 0 ? [-9.4, 3.3, -6.5] : [-7.0, 3.3, -6.5], C('#5d6a72'));
      box('plain', -7.18, 1.55, -6.5, 0.04, 0.9, 1.4, C('#3e5266'));
      for (const side of [-1, 1]) {
        // the signal on its pole by the mouth, the 40 sign on the pillar's face
        const x = side * 4.95;
        box('plain', x, 1.6, -5.9, 0.12, 3.2, 0.12, C('#2a2d31'));
        box('plain', x, 3.4, -5.9, 0.4, 0.9, 0.3, C('#1d1f23'));
        for (const y of [3.65, 3.15]) box('emissive', x, y, -6.06, 0.22, 0.22, 0.04, side < 0 ? GREEN_LIT : AMBER);
        sign('cut', 'speed_40', side * (IN_W + PX1) / 2, 4.9, ZP - 0.84, 1.0);
      }
      // the boards on their stands, on the left
      const stand = (item, x, z, w, y) => {
        const h = sign('board', item, x, y, z - 0.04, w);
        for (const o of [-w * 0.42, w * 0.42]) box('plain', x + o, (y - h / 2) / 2, z, 0.05, y - h / 2, 0.05, C('#d9d9d6'));
        box('plain', x, y, z + 0.02, w + 0.04, h + 0.04, 0.03, C('#d9d9d6'));
      };
      stand('no_stopping', -6.6, -8.6, 0.8, 1.35);
      stand('bro_caution', -7.2, -10.5, 1.5, 1.6);
      // the zebra crossing outside the mouth
      for (let k = 0; k < 6; k++) {
        const x0 = -3.9 + k * 1.4;
        const x1 = x0 + 0.75;
        const z0 = -11.5;
        const z1 = -8.8;
        // (on the race road's own surface, level here on the top of the climb: the frame's y 0)
        quad('paint', [x0, 0.025, z0], [x0, 0.025, z1], [x1, 0.025, z1], [x1, 0.025, z0], C('#f4f4f0'));
      }
    }
  }

  function northFront() {
    // ---- the mouth's frame: grey stone piers, the louvred wall of the ventilation plant on the left
    const stonePier = (x0, x1) => {
      let y = 0;
      for (let k = 0; y < CEIL; k++) {
        const h = Math.min(CEIL - y, 0.42);
        box('plain', (x0 + x1) / 2, y + h / 2, -0.75, x1 - x0, h, 1.5, STONE_N[(k * 5 + Math.round(x0 * 3)) % STONE_N.length]);
        y += h;
      }
    };
    stonePier(-7.0, -IN_W);
    stonePier(IN_W, 7.2);
    stonePier(-16.6, -15.0);
    box('plain', -11, CEIL / 2, -0.5, 8, CEIL, 1.0, CREAM);
    // the louvres: a big grey panel of slats
    box('plain', -11, 3.4, -1.02, 5.4, 5.6, 0.06, C('#5d6064'));
    for (let y = 0.8; y < 6.1; y += 0.28) box('plain', -11, y, -1.1, 5.2, 0.07, 0.12, C('#7b7f84'));
    box('plain', -14.2, 5.5, -1.04, 0.8, 0.8, 0.05, C('#6e7d72'));

    // ---- the cornice over the mouth, stepped out in three courses of timber
    const X0 = -16.6;
    const X1 = 9.4;
    box('plain', (X0 + X1) / 2, CEIL + 0.2, -0.3, X1 - X0, 0.4, 0.6, TIMBER_DK);
    for (let x = X0 + 0.3; x < X1; x += 0.62) box('plain', x, CEIL + 0.7, -0.62, 0.32, 0.6, 0.62, TIMBER);
    box('plain', (X0 + X1) / 2, CEIL + 0.62, -0.3, X1 - X0, 0.8, 0.5, TIMBER_DK);
    box('plain', (X0 + X1) / 2, CEIL + 1.3, -0.95, X1 - X0 + 0.4, 0.75, 0.6, TIMBER);
    box('plain', (X0 + X1) / 2, CEIL + 1.75, -1.0, X1 - X0 + 0.6, 0.15, 0.75, TIMBER_DK);
    // the floodlights under it, the LED board on its brackets over the mouth's right half
    for (const x of [-13.5, -4.4, 4.0]) box('emissive', x, CEIL + 0.98, -1.28, 0.9, 0.36, 0.06, LIGHT);
    {
      const h = sign('board', 'led_atal', 2.6, CEIL + 1.05, -1.62, 7.2);
      box('plain', 2.6, CEIL + 1.05, -1.5, 7.4, h + 0.2, 0.2, C('#222428'));
    }

    // ---- the gable: brown timber, its boards along, braced under its eaves; a green metal roof
    const XC = (X0 + X1) / 2;
    const HALF = (X1 - X0) / 2;
    const BASE = CEIL + 1.82;
    const PITCH = 0.74;
    const top = (x) => BASE + (HALF - Math.abs(x - XC)) * PITCH;
    const APEX = top(XC);
    const ZG = -0.35;
    for (let y = BASE, k = 0; y < APEX - 0.05; y += 0.32, k++) {
      const y1 = Math.min(APEX, y + 0.32);
      const hw0 = (APEX - y) / PITCH;
      const hw1 = (APEX - y1) / PITCH;
      quad('plain', [XC + hw0, y, ZG], [XC - hw0, y, ZG], [XC - hw1, y1, ZG], [XC + hw1, y1, ZG], k % 2 ? TIMBER : SLAT);
    }
    // the brackets: battens up the face to the rafters
    for (const dx of [-10.4, -7.6, -4.8, -2.0, 2.0, 4.8, 7.6, 10.4]) {
      const x = XC + dx;
      const y1 = top(x) - 0.25;
      if (y1 - BASE < 0.4) continue;
      box('plain', x, (BASE + y1) / 2, ZG - 0.12, 0.28, y1 - BASE, 0.24, TIMBER_DK);
    }
    box('plain', XC, (BASE + APEX - 0.3) / 2, ZG - 0.12, 0.32, APEX - 0.3 - BASE, 0.26, TIMBER_DK);
    // the roof: two slopes back along the axis over the shed, its bargeboards, snow on it
    const OVER = 1.1;
    const ZR0 = ZG - 1.4;
    const ZR1 = 30;
    for (const sg of [-1, 1]) {
      const xe = XC + sg * (HALF + OVER);
      const ye = BASE - OVER * PITCH;
      const a = [XC, APEX + 0.25, ZR0];
      const b = [xe, ye + 0.25, ZR0];
      const c = [xe, ye + 0.25, ZR1];
      const d = [XC, APEX + 0.25, ZR1];
      if (sg < 0) quad('roof', a, b, c, d, ROOF_G);
      else quad('roof', b, a, d, c, ROOF_G);
      // the snow on it (the upper slope; the metal sheds it at the eaves)
      const sx = XC + sg * (HALF + OVER) * 0.72;
      const sy = APEX - (HALF + OVER) * 0.72 * PITCH;
      const a2 = [XC, APEX + 0.33, ZR0 + 0.3];
      const b2 = [sx, sy + 0.33, ZR0 + 0.3];
      const c2 = [sx, sy + 0.33, ZR1];
      const d2 = [XC, APEX + 0.33, ZR1];
      if (sg < 0) quad('over', a2, b2, c2, d2, SNOW);
      else quad('over', b2, a2, d2, c2, SNOW);
      // the bargeboard along the rake, the soffit under the overhang
      const q = (t) => [XC + sg * (HALF + OVER) * t, APEX - (HALF + OVER) * t * PITCH, ZR0];
      for (let t = 0; t < 1; t += 0.125) {
        const p0 = q(t);
        const p1 = q(t + 0.125);
        const mx = (p0[0] + p1[0]) / 2;
        const my = (p0[1] + p1[1]) / 2;
        box('plain', mx, my - 0.1, ZR0 + 0.2, Math.abs(p1[0] - p0[0]) + 0.3, 0.62, 0.4, TIMBER_DK);
      }
      quad('plain', sg < 0 ? [XC, APEX - 0.1, ZG] : [XC, APEX - 0.1, ZR0], sg < 0 ? [XC, APEX - 0.1, ZR0] : [XC, APEX - 0.1, ZG], sg < 0 ? [xe, ye - 0.1, ZR0] : [xe, ye - 0.1, ZG], sg < 0 ? [xe, ye - 0.1, ZG] : [xe, ye - 0.1, ZR0], SLAT);
    }
    // the name on the gable
    sign('cut', 'portal_atal_n', XC + 0.4, BASE + 4.15, ZG - 0.08, 12.6);

    // ---- the signals on the piers, the boom (raised) beside the mouth on the right
    box('plain', -6.1, 2.7, -1.6, 0.42, 1.2, 0.32, C('#1d1f23'));
    for (const [y, col] of [[3.1, C('#2a2a2a')], [2.7, C('#2a2a2a')], [2.3, GREEN_LIT]]) box(col === GREEN_LIT ? 'emissive' : 'plain', -6.1, y, -1.78, 0.24, 0.24, 0.04, col);
    box('plain', 6.1, 2.7, -1.6, 0.42, 1.2, 0.32, C('#1d1f23'));
    box('emissive', 6.1, 2.7, -1.78, 0.24, 0.24, 0.04, AMBER);
    box('plain', 7.9, 0.55, -2.4, 0.45, 1.1, 0.45, C('#e9e9e6'));
    for (let k = 0; k < 8; k++) box('plain', 7.9 + Math.cos(1.38) * (k * 0.7 + 0.35) * 0.18, 1.15 + (k * 0.7 + 0.35), -2.4, 0.12, 0.7, 0.12, k % 2 ? C('#d6202a') : C('#f4f4f0'));

    // ---- the ventilation building behind: a long shed, stone and concrete, its green roof higher than the gable's
    {
      const SX0 = -22;
      const SX1 = 12;
      const SZ0 = 4;
      const SZ1 = 56;
      const WALL = 12.5;
      const SP = 0.66;
      const SXC = (SX0 + SX1) / 2;
      const SH = (SX1 - SX0) / 2;
      const SAPEX = WALL + SH * SP;
      const ground = Math.min(roadY(SX0, SZ0), roadY(SX1, SZ0)) - 2;
      aroundBox(SX0, SX1, ground, WALL, SZ0, SZ1, C('#b6b3ac'));
      // its pilasters and two big dark windows on each long side
      for (const sx of [SX0, SX1]) {
        for (let z = SZ0 + 2; z < SZ1; z += 6.5) box('plain', sx, (WALL + ground) / 2, z, 0.7, WALL - ground, 0.9, C('#9d9a93'));
        for (const zc of [SZ0 + 12, SZ0 + 20]) box('over', sx, 6.5, zc, 0.3, 6.5, 4.6, C('#3c4347'));
      }
      // its gable end over the portal's: the stone band, then timber
      for (let y = WALL, k = 0; y < SAPEX - 0.05; y += 0.4, k++) {
        const y1 = Math.min(SAPEX, y + 0.4);
        const hw0 = (SAPEX - y) / SP;
        const hw1 = (SAPEX - y1) / SP;
        quad('plain', [SXC + hw0, y, SZ0], [SXC - hw0, y, SZ0], [SXC - hw1, y1, SZ0], [SXC + hw1, y1, SZ0], k % 2 ? TIMBER : SLAT);
      }
      aroundBox(SX0, SX1, ground, WALL, SZ0 - 0.4, SZ0, C('#aeaba4'));
      for (const sg of [-1, 1]) {
        const xe = SXC + sg * (SH + 1);
        const ye = WALL - SP;
        const a = [SXC, SAPEX + 0.3, SZ0 - 1];
        const b = [xe, ye + 0.3, SZ0 - 1];
        const c = [xe, ye + 0.3, SZ1 + 1];
        const d = [SXC, SAPEX + 0.3, SZ1 + 1];
        if (sg < 0) quad('roof', a, b, c, d, ROOF_G);
        else quad('roof', b, a, d, c, ROOF_G);
        const sx = SXC + sg * (SH + 1) * 0.75;
        const sy = SAPEX - (SH + 1) * 0.75 * SP;
        const a2 = [SXC, SAPEX + 0.38, SZ0 - 0.7];
        const b2 = [sx, sy + 0.38, SZ0 - 0.7];
        const c2 = [sx, sy + 0.38, SZ1 + 0.7];
        const d2 = [SXC, SAPEX + 0.38, SZ1 + 0.7];
        if (sg < 0) quad('over', a2, b2, c2, d2, SNOW);
        else quad('over', b2, a2, d2, c2, SNOW);
      }
    }
  }

  // ---- the retaining wall along the cutting, the approach's right side
  if (wall.length > 1) {
    const tex = (mats.tex.blockWall ||= blockTexture());
    const wm = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, map: tex }), { paint: 0.35, grime: 0.6 });
    const pos = [];
    const uv = [];
    const idx = [];
    let acc = 0;
    const HTOP = 10.5;
    for (let k = 0; k < wall.length; k++) {
      const [x, y, z] = wall[k];
      if (k) acc += Math.hypot(x - wall[k - 1][0], z - wall[k - 1][2]);
      // (it rises towards the portal: 6 m out on the approach, 10.5 at the mouth; eleven courses or so)
      const ht = 6 + (HTOP - 6) * (k / (wall.length - 1));
      pos.push(x, y - 0.6, z, x, y + ht, z);
      uv.push(acc / 6.4, -0.6 / 3.6, acc / 6.4, ht / 3.6);
    }
    for (let k = 0; k < wall.length - 1; k++) {
      const a = k * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, wm);
    m.material.side = THREE.DoubleSide;
    m.name = 'retainingWall';
    m.receiveShadow = true;
    group.add(m);
    // its coping, a snow line along the top; floodlights on it here and there
    for (let k = 0; k < wall.length - 1; k++) {
      const [x, y, z] = wall[k];
      const [x2, y2, z2] = wall[k + 1];
      const ht = 6 + (HTOP - 6) * (k / (wall.length - 1));
      const ht2 = 6 + (HTOP - 6) * ((k + 1) / (wall.length - 1));
      const mx = (x + x2) / 2;
      const mz = (z + z2) / 2;
      cb.get(mx, mz, 'plain').box(mx, (y + ht + y2 + ht2) / 2 + 0.12, mz, 0.7, 0.24, Math.hypot(x2 - x, z2 - z) + 0.05, Math.atan2(x2 - x, z2 - z), SNOW);
    }
  }

  const roofMat = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, side: THREE.DoubleSide }), { paint: 0.3, grime: 0.15 });
  const paintMat = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { paint: 0.2, grime: 0.3 });
  const plainQ = (mats.plainTwoSided ||= paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, side: THREE.DoubleSide }), { paint: 1.1, grime: 1 }));
  // ('over': a layer lying a few centimetres over another, the snow on the roofs, the shed's
  // windows on its walls; and the letters on the gables: drawn to win the depth test against
  // what they lie on. From far off, up the valley on the way back, the depth buffer's steps
  // grow wider than the gap (16 cm at 900 m), and the two fought: the roofs flickered green
  // and white, the windows and letters speckled.)
  const OFFSET = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 };
  // (two-sided as plainQ: quads given in the frame above, a mirror, come out either way round)
  const over = (mats.plainOver ||= paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, side: THREE.DoubleSide, ...OFFSET }), { paint: 1.1, grime: 1 }));
  const cutOver = (mats.cutOver ||= Object.assign(world.signMats.cut.clone(), OFFSET));
  cutOver.map = world.signMats.cut.map; // (the atlas is redrawn for each city: World._buildSigns)
  cb.build(group, { plain: mats.plain, plainQ, over, emissive: mats.emissiveVC, signBoard: world.signMats.board, board: world.signMats.board, cut: cutOver, roof: roofMat, paint: paintMat }, new Set(['plain', 'plainQ', 'roof']));
  group.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true;
  });
  return group;
}

/** The bore's road: pale concrete (as the drives show it, not asphalt), solid white edge lines with yellow studs, the double solid centre line (8 m wide, 18 m a repeat). */
function boreRoadTexture() {
  const W = 256;
  const H = 1024;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(29);
  ctx.fillStyle = '#8d8c88';
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(60,60,64,0.22)' : 'rgba(190,190,186,0.22)';
    ctx.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  // the slabs' joints across, every 4.5 m
  ctx.fillStyle = 'rgba(55,55,58,0.45)';
  for (let y = 0; y < H; y += H / 4) ctx.fillRect(0, y, W, 2);
  // the wheel paths, polished darker and a little wet-looking
  for (const f of [0.17, 0.33, 0.67, 0.83]) {
    const g = ctx.createLinearGradient(W * f - 16, 0, W * f + 16, 0);
    g.addColorStop(0, 'rgba(30,30,34,0)');
    g.addColorStop(0.5, 'rgba(30,30,34,0.28)');
    g.addColorStop(1, 'rgba(30,30,34,0)');
    ctx.fillStyle = g;
    ctx.fillRect(W * f - 16, 0, 32, H);
  }
  const pxM = W / 8;
  const pxV = H / 18;
  ctx.fillStyle = 'rgba(244,244,240,0.95)';
  ctx.fillRect(0.12 * pxM, 0, 0.15 * pxM, H);
  ctx.fillRect(W - 0.27 * pxM, 0, 0.15 * pxM, H);
  ctx.fillRect(W / 2 - 0.23 * pxM, 0, 0.13 * pxM, H);
  ctx.fillRect(W / 2 + 0.1 * pxM, 0, 0.13 * pxM, H);
  // the studs along the edge lines
  ctx.fillStyle = '#f2c80f';
  for (let y = 0; y < H; y += 4.5 * pxV) for (const x of [0.36 * pxM, W - 0.5 * pxM]) ctx.fillRect(x, y, 0.14 * pxM, 0.2 * pxV);
  return canvasTexture(c);
}

/**
 * The bore's lining (one 12 m ring of it across, 6 m up): bare concrete, a
 * grey with a little warmth, the ring's joint at its end, the lift's joint
 * across at 2.8 m, the water's streaks down it, darker and dirtier along the
 * foot where the spray from the road lands.
 */
function liningTexture() {
  const W = 512;
  const H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(912);
  ctx.fillStyle = '#d2cfc7';
  ctx.fillRect(0, 0, W, H);
  // broad cloudy patches (the pours, the shotcrete under it)
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 10 + rnd() * 40;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const d = rnd() < 0.5;
    g.addColorStop(0, d ? 'rgba(120,114,104,0.16)' : 'rgba(236,233,226,0.18)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // the streaks the seepage leaves, down from the joints and the top
  for (let i = 0; i < 90; i++) {
    const x = rnd() * W;
    const y0 = rnd() < 0.6 ? 0 : rnd() * H * 0.5;
    const len = H * (0.15 + rnd() * 0.6);
    const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
    g.addColorStop(0, `rgba(88,82,74,${0.1 + rnd() * 0.22})`);
    g.addColorStop(1, 'rgba(88,82,74,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y0, 1 + rnd() * 4, len);
  }
  // the dirty foot (the road's spray), its top ragged
  for (let x = 0; x < W; x += 2) {
    const h = H * (0.14 + 0.04 * Math.sin(x * 0.05) + rnd() * 0.03);
    const g = ctx.createLinearGradient(0, H - h, 0, H);
    g.addColorStop(0, 'rgba(70,66,60,0)');
    g.addColorStop(0.35, 'rgba(70,66,60,0.35)');
    g.addColorStop(1, 'rgba(60,56,50,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(x, H - h, 2, h);
  }
  // the joints: the ring's (down at its end), the lift's (across at 2.8 m: 1 - 2.8 / 6 of the way down)
  ctx.fillStyle = 'rgba(70,66,60,0.7)';
  ctx.fillRect(0, 0, 3, H);
  ctx.fillRect(0, H * (1 - 2.8 / 6), W, 2);
  return canvasTexture(c);
}

/**
 * The bore and the two boxes at its ends, inside, as the drives show them
 * (2021 in snow; 2024, both ways through):
 *
 * The bore, a single tube: the road (pale concrete, solid white lines, the
 * double line down the middle) between raised walkways (paved, their kerbs
 * in black and white blocks); the walls bare concrete, near upright, leaning
 * in at the top to a flat false ceiling (the ventilation duct over it), dark
 * with soot, its dampers in pairs; along each wall's top, under the ceiling's
 * edge, a row of lamps (close together for the first 150 m in from each end,
 * where the eye needs the light, sparser deeper in) and the big round lamps
 * every 12 m; under them the cable tray (the dark line along the wall) and
 * two pipes; the cyan-lit emergency boxes, the red hydrant cabinets, the SOS
 * niches, the cross-passage doors, the LED boards, the 40 signs hanging from
 * the ceiling, the amber lights at the lay-bys.
 *
 * The boxes (30 m at each end): taller and square, cream walls in bays
 * between pilasters, steel doors and a roller shutter to the plant rooms, the
 * ceiling crossed by deep beams with the vents' black openings between,
 * clusters of square lamps along both walls; at the South Portal's mouth
 * the walls are stone to above head height (its porch's stone carried in).
 *
 * All of it lit by its own lamps, not the sun: drawn unlit, so no daylight
 * reaches in however the shadows fall. The floor runs right through the
 * boxes (the race road isn't drawn under a roof).
 * a, b: the road's centre line at the two facades ({ x, y, z } game metres).
 */
export function buildBore(world, a, b, { lite = false, yAt = null } = {}) {
  const { atlas } = world;
  const group = new THREE.Group();
  group.name = 'atalBore';
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const tx = dx / len;
  const tz = dz / len;
  const rx = -tz;
  const rz = tx;
  const heading = Math.atan2(tx, tz);
  // (the floor at the race road's own height, opts.yAt, so the wheels are on it; else straight from end to end)
  const base = (t) => (yAt ? yAt(Math.max(0, Math.min(len, t))) : a.y + (b.y - a.y) * (t / len));
  const P = (x, y, t) => [a.x + rx * x + tx * t, base(t) + y, a.z + rz * x + tz * t];
  const cb = new ChunkedBuilder(240);
  const quad = (key, q, col) => {
    const w = q.map((p) => P(...p));
    cb.get(w[0][0], w[0][2], key).quad(w[0], w[1], w[2], w[3], [0, 0, 1, 0, 1, 1, 0, 1], col);
  };
  const box = (key, x, y, t, sx, sy, sz, col) => {
    const [wx, wy, wz] = P(x, y, t);
    cb.get(wx, wz, key).box(wx, wy, wz, sx, sy, sz, heading, col);
  };
  // a sign at (x, y, t): facing the way along (f 1: towards a driver coming from a, -1: from b), or across the road from a wall (f 0, side)
  const sign = (item, x, y, t, w, f, side = 0) => {
    const it = atlas.get(item);
    const [sx, sy, sz] = P(x, y, t);
    const ry = f > 0 ? heading + Math.PI : f < 0 ? heading : heading + side * Math.PI / 2;
    addSignQuad(cb.get(sx, sz, 'sign'), it, sx, sy, sz, w, w / it.aspect, ry);
    return w / it.aspect;
  };
  const HW = 5.25;
  const BOX = 30; // (each portal's box: its own first 30 m)
  const CEIL_B = 5.6; // the bore's false ceiling
  const CEIL_X = 4.62; // its edge, where the walls have leaned in to
  const BOX_CEIL = 7.18;
  // the bore's walls across, left to right, up from the walkway: upright, then leaning in under the ceiling's edge
  const wallProf = [[0.25, 0], [1.1, 0], [2.8, 0], [3.6, 0.05], [4.3, 0.16], [4.9, 0.34], [5.35, 0.52], [CEIL_B, HW - CEIL_X]];
  // (how far out from the middle the wall's face is at a height: what's mounted on it goes in from there)
  const wallX = (y) => {
    for (let k = 1; k < wallProf.length; k++) {
      const [y0, i0] = wallProf[k - 1];
      const [y1, i1] = wallProf[k];
      if (y <= y1) return HW - (i0 + (i1 - i0) * THREE.MathUtils.clamp((y - y0) / (y1 - y0), 0, 1));
    }
    return CEIL_X;
  };
  // (the light on them: brighter towards the lamps at the top, brighter in the first 150 m from either end)
  const near = (t) => 1 - THREE.MathUtils.smoothstep(Math.min(t - BOX, len - BOX - t), 40, 170);
  const WALL = C('#c9c5bb');
  const CEILING = C('#5f6164');
  const tmp = new THREE.Color();
  const lit = (col, t, y) => tmp.copy(col).multiplyScalar((0.74 + 0.2 * (y / CEIL_B)) * (1 + 0.18 * near(t)));

  // ---- the floor: both walkways (paved, a red-brown band at the kerb) all the way, the boxes too, their kerbs
  const PAVER = C('#a99a8b');
  const PAVER_BAND = C('#7d4637');
  const SEG = 6;
  for (let t = 0; t < len - 0.01; t += SEG) {
    const t1 = Math.min(len, t + SEG);
    for (const side of [-1, 1]) {
      const x0 = side * 4.05;
      const xb = side * 4.4;
      const x1 = side * HW;
      quad('plain', [[x0, 0.25, t], [xb, 0.25, t], [xb, 0.25, t1], [x0, 0.25, t1]], PAVER_BAND);
      quad('plain', [[xb, 0.25, t], [x1, 0.25, t], [x1, 0.25, t1], [xb, 0.25, t1]], PAVER);
      for (let k = 0; k < SEG - 0.01; k += 1.2) quad('plain', [[x0, 0, t + k], [x0, 0.25, t + k], [x0, 0.25, Math.min(t1, t + k + 1.2)], [x0, 0, Math.min(t1, t + k + 1.2)]], Math.round((t + k) / 1.2) % 2 ? C('#eeeeea') : C('#1a1a1a'));
    }
  }

  // ---- the bore's lining: one mesh, its texture (the rings, the streaks) under the light's shading
  {
    const pos = [];
    const uv = [];
    const col = [];
    const idx = [];
    const n = Math.ceil((len - 2 * BOX) / SEG);
    for (const side of [-1, 1]) {
      const v0 = pos.length / 3;
      const cols = wallProf.length;
      for (let k = 0; k <= n; k++) {
        const t = BOX + ((len - 2 * BOX) * k) / n;
        for (const [y, inX] of wallProf) {
          pos.push(...P(side * (HW - inX), y, t));
          uv.push(t / 12, y / 6);
          const c = lit(WALL, t, y);
          col.push(c.r, c.g, c.b);
        }
      }
      for (let k = 0; k < n; k++) {
        for (let q = 0; q < cols - 1; q++) {
          const p0 = v0 + k * cols + q;
          const p1 = p0 + cols;
          idx.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    world.mats.tex.boreLining ||= liningTexture();
    const tex = world.mats.tex.boreLining;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, side: THREE.DoubleSide }));
    m.name = 'boreLining';
    group.add(m);
  }
  for (let t = BOX; t < len - BOX - 0.01; t += SEG) {
    const t1 = Math.min(len - BOX, t + SEG);
    // the false ceiling: dark with the soot, a lighter strip along each edge where the lamps wash it
    const cm = (t + t1) / 2;
    quad('plain', [[-CEIL_X, CEIL_B, t1], [CEIL_X, CEIL_B, t1], [CEIL_X, CEIL_B, t], [-CEIL_X, CEIL_B, t]], lit(CEILING, cm, 4.2));
    for (const side of [-1, 1]) {
      quad('plain', [[side * CEIL_X, CEIL_B - 0.01, t], [side * (CEIL_X - 0.9), CEIL_B - 0.01, t], [side * (CEIL_X - 0.9), CEIL_B - 0.01, t1], [side * CEIL_X, CEIL_B - 0.01, t1]], lit(C('#8a8b8c'), cm, 5));
      // the lamps' tray along the ceiling's edge, the cable tray along the wall, two pipes: pale
      // galvanised metal, as the drives show them (near black, drawn unlit and inked, they ran
      // down both sides of the screen the whole way through as two black stripes)
      box('plain', side * (CEIL_X - 0.12), CEIL_B - 0.1, cm, 0.3, 0.12, t1 - t, C('#b4b7ba'));
      box('plain', side * (wallX(4.15) - 0.12), 4.15, cm, 0.24, 0.06, t1 - t, C('#9a9ea2'));
      box('plain', side * (HW - 0.14), 3.15, cm, 0.2, 0.2, t1 - t, C('#a3a7aa'));
      box('plain', side * (HW - 0.11), 3.5, cm, 0.12, 0.12, t1 - t, C('#8e9396'));
    }
  }
  // the lamps along the ceiling's edges: close together near the ends (two rows), every 4 m deeper in; the big round ones every 12 m
  for (let t = BOX + 0.8; t < len - BOX; t += near(t) > 0.5 ? 1.6 : 4) {
    const nr = near(t);
    for (const side of [-1, 1]) {
      box('lamp', side * (CEIL_X - 0.12), CEIL_B - 0.22, t, 0.16, 0.06, 0.36, LIGHT);
      if (nr > 0.5) box('lamp', side * (CEIL_X - 0.42), CEIL_B - 0.06, t, 0.16, 0.06, 0.36, LIGHT);
    }
  }
  for (let t = BOX + 6; t < len - BOX; t += 12) for (const side of [-1, 1]) box('lamp', side * (CEIL_X - 0.7), CEIL_B - 0.05, t, 0.46, 0.05, 0.46, C('#ffffff').multiplyScalar(2.6));
  // the dampers in the ceiling, in pairs, every 50 m
  for (let t = BOX + 15; t < len - BOX - 10; t += 50) {
    for (const xc of [-1.35, 1.35]) {
      quad('plain', [[xc - 1.0, CEIL_B - 0.03, t + 1.4], [xc + 1.0, CEIL_B - 0.03, t + 1.4], [xc + 1.0, CEIL_B - 0.03, t], [xc - 1.0, CEIL_B - 0.03, t]], C('#202226'));
      for (let k = 0.15; k < 1.4; k += 0.25) box('plain', xc, CEIL_B - 0.08, t + k, 1.9, 0.04, 0.07, C('#9a9ea2'));
    }
  }
  // where each box meets the bore: the box's taller square section closed down to the bore's
  for (const t of [BOX, len - BOX]) {
    const pts = [[-HW, 0.25], ...wallProf.slice(1).map(([y, i]) => [-(HW - i), y]), ...wallProf.slice(1).reverse().map(([y, i]) => [HW - i, y])];
    for (let k = 0; k < pts.length - 1; k++) {
      const [xa, ya] = pts[k];
      const [xb, yb] = pts[k + 1];
      if (Math.abs(xa) >= HW - 0.001 && Math.abs(xb) >= HW - 0.001) continue;
      quad('plain', [[xa, ya, t], [xb, yb, t], [xb, BOX_CEIL + 0.05, t], [xa, BOX_CEIL + 0.05, t]], C('#b9b4a9'));
    }
    // (a lit header across it)
    for (let x = -3.6; x <= 3.61; x += 1.2) box('lamp', x, CEIL_B + 0.25, t + (t < len / 2 ? -0.06 : 0.06), 0.5, 0.12, 0.04, LIGHT);
  }

  // ---- the boxes, inside: cream walls in bays between pilasters, deep beams across the ceiling, the vents between
  for (const [t0, t1, south] of [[0, BOX, true], [len - BOX, len, false]]) {
    // (the South Portal's warm, cream; the North Portal's bare grey concrete, its beams dark: the 2024 drive)
    const WALLC = south ? C('#d6c9a6') : C('#a8a6a0');
    const CEILC = south ? C('#c8bb98') : C('#8d8b86');
    const BEAM = south ? C('#a89c7d') : C('#5f5e5b');
    const out = (t) => (south ? t : len - t); // (m in from the portal)
    for (const side of [-1, 1]) {
      // the walls (stone to 3.4 m for the South Portal's first 9 m in, its porch's stone carried on)
      // (4 cm in from the shell's own face: seen from down the valley a centimetre flickered)
      quad('plain', [[side * (HW - 0.04), 0.25, t0], [side * (HW - 0.04), 0.25, t1], [side * (HW - 0.04), BOX_CEIL, t1], [side * (HW - 0.04), BOX_CEIL, t0]], WALLC);
      if (south) {
        for (let y = 0.3, k = 0; y < 3.6; k++) {
          const band = k % 2 === 1;
          const h = band ? 0.1 : 0.62;
          box('plain', side * (HW - 0.04), y + h / 2, 4.5, 0.08, h, 9, band ? C('#7a3a26') : [C('#8f8b85'), C('#9b968f'), C('#86827c')][k % 3]);
          y += h;
        }
      }
      // pilasters every 5 m, a steel door in every other bay, a roller shutter in one, a cabinet or two
      for (let t = t0 + 2.5, k = 0; t < t1; t += 5, k++) {
        box('plain', side * (HW - 0.08), (0.25 + BOX_CEIL) / 2, t, 0.16, BOX_CEIL - 0.25, 0.6, WALLC.clone().multiplyScalar(0.9));
        const bay = t + 2.5;
        if (bay > t1 - 1 || (south && out(bay) < 9)) continue;
        if (k % 2 === 0) {
          box('plain', side * (HW - 0.03), 1.35, bay, 0.06, 2.2, 1.3, C('#7d858b'));
          box('plain', side * (HW - 0.06), 2.6, bay, 0.04, 0.22, 0.9, C('#2a6b3c'));
        } else if (k === 3 && side > 0) {
          box('plain', side * (HW - 0.03), 1.75, bay, 0.06, 3.0, 2.6, C('#9aa0a5'));
          for (let y = 0.35; y < 3.2; y += 0.12) box('plain', side * (HW - 0.06), y, bay, 0.02, 0.03, 2.6, C('#80868b'));
        } else box('plain', side * (HW - 0.25), 1.0, bay, 0.45, 1.5, 0.8, C('#b8bcbf'));
      }
      // the lamps: clusters of four squares along the top of each wall
      for (let t = t0 + 0.9; t < t1; t += 1.6) {
        for (const [dy, dt] of [[0, 0], [0.3, 0], [0, 0.3], [0.3, 0.3]]) box('lamp', side * (HW - 0.06), 6.25 + dy, t + dt, 0.05, 0.22, 0.22, LIGHT);
      }
      // a fire cabinet near each end of the box
      box('plain', side * (HW - 0.12), 1.1, south ? t1 - 4 : t0 + 4, 0.24, 1.2, 0.8, C('#b3261e'));
    }
    // the ceiling, its beams across every 3 m, the vents' black openings between
    quad('plain', [[-HW, BOX_CEIL, t1], [HW, BOX_CEIL, t1], [HW, BOX_CEIL, t0], [-HW, BOX_CEIL, t0]], CEILC);
    for (let t = t0 + 1.5; t < t1; t += 3) box('plain', 0, BOX_CEIL - 0.3, t, HW * 2, 0.6, 0.45, BEAM);
    for (let t = t0 + 4.5; t < t1 - 2; t += 9) quad('plain', [[-1.6, BOX_CEIL - 0.02, t + 2.1], [1.6, BOX_CEIL - 0.02, t + 2.1], [1.6, BOX_CEIL - 0.02, t + 0.3], [-1.6, BOX_CEIL - 0.02, t + 0.3]], C('#16171a'));
    // the 40 sign at the box's inner end, each way
    sign('speed_40', -(HW - 0.5), 4.2, south ? t1 - 6 : t0 + 6, 0.8, south ? 1 : -1);
  }

  // ---- the road through it all (drawn unlit, by its lamps)
  {
    const pos = [];
    const uv = [];
    const col = [];
    const idx = [];
    const n = Math.ceil(len / 6);
    for (let k = 0; k <= n; k++) {
      const t = (len * k) / n;
      // (brighter where the lamps are close: the boxes and the first 150 m)
      const inBox = t < BOX || t > len - BOX;
      const v = inBox ? 1.0 : 0.82 + 0.16 * near(t);
      for (const x of [-4.05, 4.05]) {
        pos.push(...P(x, 0.01, t));
        uv.push(x < 0 ? 0 : 1, t / 18);
        col.push(v, v, v * 0.98);
      }
    }
    for (let k = 0; k < n; k++) idx.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    world.mats.tex.boreRoad ||= boreRoadTexture();
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: world.mats.tex.boreRoad, vertexColors: true, side: THREE.DoubleSide }));
    m.name = 'boreRoad';
    group.add(m);
  }

  // ---- along the bore's walls
  // the hydrant cabinets (red) on the left every 60 m, their drop from the pipe
  for (let t = BOX + 20; t < len - BOX - 5; t += 60) {
    box('plain', -(HW - 0.16), 1.05, t, 0.32, 1.1, 0.8, C('#b3261e'));
    box('plain', -(HW - 0.1), 2.1, t, 0.1, 1.0, 0.1, C('#9e221b'));
  }
  // the emergency boxes, lit cyan, low on both walls every 50 m (staggered); the lit exit sign every 125 m
  for (let t = BOX + 10, k = 0; t < len - BOX - 5; t += 25, k++) {
    const side = k % 2 ? 1 : -1;
    box('plain', side * (HW - 0.06), 1.75, t, 0.1, 0.46, 0.66, C('#2a2d31'));
    box('lamp', side * (HW - 0.12), 1.75, t, 0.04, 0.36, 0.54, C('#45e3d3').multiplyScalar(1.7));
  }
  for (let t = BOX + 62; t < len - BOX - 5; t += 125) for (const side of [-1, 1]) sign('exit_run', side * (wallX(2.75) - 0.05), 2.5, t, 0.5, 0, side);
  // an SOS niche every 150 m on the left: the recess, its cabinet, the sign over it
  for (let t = BOX + 40; t < len - BOX - 20; t += 150) {
    box('plain', -(HW - 0.15), 1.4, t, 0.3, 2.3, 2.0, C('#4d5054'));
    box('plain', -(HW - 0.32), 1.3, t, 0.06, 1.0, 0.7, C('#e8731c'));
    sign('sos_phone', -(wallX(3.3) - 0.05), 2.9, t, 0.8, 0, -1);
  }
  // a cross-passage door every 500 m on the right, lit green over it
  for (let t = BOX + 250; t < len - BOX - 50; t += 500) {
    box('plain', HW - 0.08, 1.35, t, 0.16, 2.2, 1.6, C('#3a6b52'));
    box('lamp', HW - 0.12, 2.75, t, 0.06, 0.4, 1.4, C('#1f8a4c').multiplyScalar(1.7));
  }
  // the LED boards on the walls every 250 m, across the way, lit both sides (the race runs
  // through both ways: from behind, a bare black board); the amber lay-by lamps.
  // (Out from the wall where it has leaned in at the board's top, on a bracket to it: at a
  // metre from the wall's foot the boards' outer ends were in it, their words cut off.)
  for (let t = BOX + 90, k = 0; t < len - BOX - 60; t += 250, k++) {
    const side = k % 2 ? 1 : -1;
    const f = k % 4 < 2 ? 1 : -1;
    const W = 2.1;
    const H = 1.12;
    const Y = 4.6;
    const xo = wallX(Y + H / 2) - 0.12; // (the board's outer end)
    const x = side * (xo - W / 2);
    box('plain', x, Y, t, W, H, 0.08, C('#222428'));
    sign(k % 3 ? 'led_tunnel' : 'led_tunnel2', x, Y, t - f * 0.045, 2.0, f);
    sign(k % 3 ? 'led_tunnel2' : 'led_tunnel', x, Y, t + f * 0.045, 2.0, -f);
    // (its bracket, from the board's end into the wall)
    const xw = wallX(Y + 0.15);
    box('plain', side * (xo + xw) / 2, Y + 0.15, t, xw - xo + 0.1, 0.08, 0.08, C('#3a3c40'));
    for (const s2 of [-1, 1]) box('lamp', s2 * (wallX(4.68) - 0.03), 4.55, t + 30, 0.06, 0.26, 0.26, AMBER);
  }
  // the electronic 40 signs hanging from the ceiling every 300 m, each way: lit both sides too
  for (let t = BOX + 150, k = 0; t < len - BOX - 40; t += 300, k++) {
    const f = k % 2 ? -1 : 1;
    const x = -(CEIL_X - 1.2) * f;
    box('plain', x, CEIL_B - 0.4, t, 0.06, 0.8, 0.06, C('#3a3c40'));
    box('plain', x, CEIL_B - 1.05, t, 0.95, 0.95, 0.08, C('#18191b'));
    sign('speed_40', x, CEIL_B - 1.05, t - f * 0.045, 0.8, f);
    sign('speed_40', x, CEIL_B - 1.05, t + f * 0.045, 0.8, -f);
  }
  // the cameras on the left wall's top
  for (let t = BOX + 60; t < len - BOX - 30; t += 120) box('plain', -(HW - 0.55), 4.85, t, 0.22, 0.2, 0.42, C('#30353a'));
  const unlit = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  cb.build(group, { plain: unlit, lamp: world.mats.emissiveVC, sign: world.signMats.board });
  group.traverse((o) => {
    if (o.isMesh) {
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    }
  });
  void lite;
  return group;
}
