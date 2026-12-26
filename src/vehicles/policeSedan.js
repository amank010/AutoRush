import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { withCityAO, RAMP_HARD } from '../world/materials.js';
import { makeCanvas, canvasTexture } from '../world/textures.js';
import { outlineGeometry } from './autoModel.js';
import { materials, paintMaterial, lightBar, roadPool, blobShadow, lampGlows, barLens, crewGeometry, buildGunner } from './policeModel.js';
import { ARCH_Z, PLATES } from './policeLivery.js';
import { THAI, hasThai } from './thai.js';

/**
 * Indonesia's police car (the 4-wheel unit in an Indonesian city: kind
 * 'jeep' to the chase, a saloon to the eye), from the photographs in
 * Racing Game/Indonesia/Police: a four-door saloon of the Lancer / Almera /
 * Mazda 6 size, in one of the two schemes Polri runs:
 *
 *  - sabhara (the patrols): gunmetal grey, yellow bumpers wrapping round
 *    the corners, a red band across the nose, double yellow chevrons on the
 *    bonnet and the front doors, POLISI in big yellow letters, the unit's
 *    name under it;
 *  - lantas (the traffic police, PATWAL): white, a big blue panel across the
 *    doors with POLISI / LALU LINTAS, the motto and a badge, a blue and white
 *    chequer along its foot, blue and white chevrons ahead of it, a blue
 *    bonnet with white stripes, PATWAL on the rear quarter.
 *
 * Both carry an all-blue light bar. No maker's badge, no real crest: the
 * badge is a generic shield and star.
 *
 * And Thailand's (style 'th'), the same body in the two coats Bangkok's wear
 * (photographs on Wikimedia Commons, looked at, 27 Dec 2026):
 *
 *  - nakhon (most of them): silver, one broad band of maroon down each side at
 *    the door handles, edged in white, from the tail lamp to a point over the
 *    front wheel; a badge on it on the front door, POLICE in dark letters under;
 *  - sornor (the older coat): dark maroon with a white roof and doors, yellow letters.
 *
 * An all-red bar, white numbers on a maroon plate, ตำรวจ (police) and 191, the
 * number to ring. The badge is a plain star: no crest here either.
 *
 * Built smooth, the way a car's body is: one lofted skin from the tail to
 * the nose, cross-sections along its length (a flat floor, a sill tucked
 * in under the doors, the side swelling out to the shoulder, a rounded
 * shoulder into the bonnet and the boot lid), narrowed in plan to a round
 * nose and tail and lowered in profile into the bumpers; the wheel arches
 * pushed up into it (their lips a little flared, the wells dark), the cabin
 * hollowed out of it between the bulkheads. Over it the glasshouse, one
 * curved surface (the sides leaning in, a rounded rail, a crowned roof)
 * from the screen's foot to the back light's, cut along lines on it into
 * the windscreen, the side windows, the back light (glass), the A, B and C
 * pillars, the roof and the black window surrounds (paint), so every edge
 * meets the next exactly. The livery is painted on the body itself, each
 * panel taking its picture from the side it faces (sides, bonnet, boot,
 * nose, tail), with the door shut lines drawn in; lamps lie on the body's
 * curve. Mirrors, handles, plates, a slim light bar, alloy wheels; seats
 * and a dashboard inside. The crew are the jeep's (policeModel.js), dressed
 * in Polri brown or a hi-vis vest, sitting 31 cm lower.
 *
 * Local frame as the jeep's: +Z forward, +Y up, origin on the ground midway
 * between the axles; the driver's right is -X (right-hand drive).
 */

const C = (h) => new THREE.Color(h);
const HX = 0.88; // half the body's width at the shoulder
const NOSE = 2.31;
const TAIL = -2.33;
const WHEEL_R = 0.32;
const TRACK = 0.77; // the wheels' half track
const ARCH_R = 0.41; // the wheel arches' radius, round the axles
const CREW_DROP = -0.31; // the jeep's seated crew, lowered into a saloon's seats
const CAB_F = 0.95; // the cabin, hollowed out between the bulkheads
const CAB_R = -1.48;
const FLOOR = 0.43;
const BAR_Z = -0.3; // the light bar on the roof

const SCHEMES = {
  sabhara: { body: '#555b63', yellow: '#f2b705', red: '#c8202b', rim: C('#f2b705'), uniform: 'polri' },
  lantas: { body: '#f1f2f0', blue: '#1f3f9a', red: '#c8202b', rim: C('#c9ccd0'), uniform: 'lantas' },
  nakhon: { thai: true, body: '#959ba2', band: '#7d142d', ink: '#2a2d33', rim: C('#c9ccd0'), uniform: 'thai' },
  sornor: { thai: true, body: '#541522', door: '#f0f0ec', roof: '#f0f0ec', yellow: '#eab93c', rim: C('#c9ccd0'), uniform: 'thai' },
};
/** ตำรวจ, or POLICE on a device that can't letter Thai. */
const TAMRUAT = () => (hasThai() ? ['ตำรวจ', THAI] : ['POLICE', '"Avenir Next", "Helvetica Neue", Arial, sans-serif']);
const LATIN = '"Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
const DARK = C('#15171b');
const TRIM = C('#26282d');
const CHROME = C('#c9ced4');
const TYRE = C('#1b1b20');
// (not pure white: the paint shader takes a pure white texel for "coloured by its vertices")
const OFFWHITE = '#f6f6f4';

// ---------------------------------------------------------------------------
// The body's shape: plan, profile and cross-section
// ---------------------------------------------------------------------------

/** A smooth curve through points [x, y] (x ascending): cubic Hermite, Catmull-Rom tangents. */
function spline(pts) {
  const n = pts.length;
  const m = pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    return (b[1] - a[1]) / (b[0] - a[0]);
  });
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (x > pts[i + 1][0]) i++;
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const h = x1 - x0, t = (x - x0) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m[i + 1];
  };
}

/** The body's half-width along its length: full between the wheels, rounding in (a superellipse) to the nose and the tail. */
function hwAt(z) {
  let t = 0, p = 2;
  if (z > 1.45) { t = (z - 1.45) / (NOSE - 1.45); p = 2.8; }
  else if (z < -1.7) { t = (-1.7 - z) / (-1.7 - TAIL); p = 3.4; }
  return HX * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, t), p)), 1 / p);
}
/** The top of the body down its middle: the nose, the bonnet rising to the screen, the waist, the boot lid, the tail. */
const yTopAt = spline([
  [-2.33, 0.62], [-2.3, 0.86], [-2.26, 0.96], [-2.2, 1.0], [-2.05, 1.025], [-1.8, 1.03], [-1.5, 1.0], [-0.5, 0.975],
  [0.5, 0.955], [1.0, 0.945], [1.5, 0.905], [1.9, 0.85], [2.12, 0.8], [2.24, 0.745], [2.29, 0.67], [2.31, 0.56],
]);
/** The bottom: the sills, the bumpers' lower edges curling up at the ends. */
const yBotAt = spline([[-2.33, 0.44], [-2.3, 0.35], [-2.2, 0.31], [-1.9, 0.29], [0, 0.27], [1.9, 0.28], [2.2, 0.3], [2.28, 0.34], [2.31, 0.42]]);

/** Where a station is in the cabin: its top is the door's sill, then the inside of the door down to the floor. */
const inCabin = (z) => z < CAB_F && z > CAB_R;

/**
 * Half a cross-section (x ≥ 0), from the middle of the floor round to the
 * middle of the top: [x, y, tag]. Tags: 'bot' the underside, 'well' a
 * wheel well, 'side' the outside, 'lip' an arch's edge, 'in' the cabin's
 * inside. Every station has the same number of points, open or closed.
 */
function halfSection(z, open) {
  const hw = hwAt(z), yb = yBotAt(z), yt = yTopAt(z);
  const r = hw / HX; // (insets shrink with the body at the rounded ends)
  const H = yt - yb;
  const w = Math.max(0, hw - 0.04 * r);
  const pts = [];
  for (const f of [0, 0.3, 0.6, 0.64, 0.76, 0.88]) pts.push([w * f, yb, 'bot']);
  // the sill, tucked under
  pts.push([hw - 0.03 * r, yb + Math.min(0.02, 0.1 * H), 'side']);
  pts.push([hw - 0.012 * r, yb + Math.min(0.07, 0.25 * H), 'side']);
  // the side swelling out to the shoulder, just under the waist
  pts.push([hw - 0.006 * r, yb + 0.32 * H, 'side']);
  pts.push([hw - 0.002 * r, yb + 0.55 * H, 'side']);
  pts.push([hw, yb + 0.74 * H, 'side']);
  pts.push([hw - 0.012 * r, yb + 0.88 * H, 'side']);
  // the shoulder rounding over
  pts.push([hw - 0.04 * r, yt - Math.min(0.035, 0.06 * H), 'side']);
  pts.push([hw - 0.085 * r, yt - Math.min(0.009, 0.02 * H), 'side']);
  pts.push([hw - 0.13 * r, yt, 'side']);
  if (open) {
    // the door's sill, its inside, the floor
    pts.push([hw - 0.165 * r, yt - 0.03, 'in']);
    pts.push([hw - 0.175 * r, yt - 0.22, 'in']);
    pts.push([hw - 0.18 * r, FLOOR + 0.04, 'in']);
    pts.push([0.4 * r, FLOOR, 'in']);
    pts.push([0, FLOOR, 'in']);
  } else {
    // the bonnet / the boot lid, crowned
    const x0 = hw - 0.13 * r;
    for (let k = 1; k <= 5; k++) {
      const x = x0 * (1 - k / 5);
      pts.push([x, yt + 0.022 * (1 - (x / Math.max(hw, 1e-6)) ** 2) - 0.022 * (1 - (x0 / Math.max(hw, 1e-6)) ** 2), 'side']);
    }
  }
  // the wheel arches pushed up into the body (the well's roof dark, the lip flared a touch)
  for (const zA of [ARCH_Z, -ARCH_Z]) {
    const dz = z - zA;
    if (Math.abs(dz) >= ARCH_R) continue;
    const yArc = WHEEL_R + Math.sqrt(ARCH_R * ARCH_R - dz * dz);
    for (const p of pts) {
      if (p[0] < w * 0.62 || p[2] === 'in') continue;
      if (p[1] < yArc) {
        p[1] = yArc;
        p[2] = p[2] === 'side' ? 'lip' : 'well';
      } else if (p[2] === 'side' && p[1] < yArc + 0.08) {
        p[0] += 0.014 * r * (1 - (p[1] - yArc) / 0.08);
      }
    }
  }
  return pts;
}

/** The stations along the body: closer at the ends and round the arches; the bulkheads a pair each, a few mm apart. */
function stations(lite) {
  const zs = [];
  for (let z = TAIL; z < NOSE - 0.004;) {
    zs.push(z);
    const end = Math.min(z - TAIL, NOSE - z);
    const arch = Math.min(Math.abs(z - ARCH_Z), Math.abs(z + ARCH_Z));
    let dz = end < 0.1 ? 0.012 : end < 0.35 ? 0.03 : arch < ARCH_R + 0.06 ? 0.026 : 0.07;
    if (lite) dz *= 1.7;
    z += dz;
  }
  zs.push(NOSE);
  for (const zc of [CAB_F + 0.002, CAB_F - 0.002, CAB_R + 0.002, CAB_R - 0.002]) zs.push(zc);
  zs.sort((a, b) => a - b);
  return zs.filter((z, i) => i === 0 || z - zs[i - 1] > 0.0015);
}

/** One ring round a station: the right half (+x) up from the floor, then the left half back down. */
function ring(z, open) {
  const half = halfSection(z, open);
  const left = half.slice(1, -1).reverse().map(([x, y, t]) => [-x, y, t]);
  return [...half, ...left];
}

// ---------------------------------------------------------------------------
// The livery canvas: the sides (one region each, each with the front where
// it is seen), the bonnet, the boot lid, the nose, the tail, the lamps, the
// plates; swatches of the body colour and of gloss black; a white corner for
// the parts coloured by their vertices. All of it on the body colour, so
// whatever a panel shows round its picture is its paint.
// ---------------------------------------------------------------------------
const CW = 2048, CH = 1024;
const R_SIDE_R = [0, 0, 2048, 360]; // the right-hand side (-x): the front to the right
const R_SIDE_L = [0, 380, 2048, 740]; // the left-hand side (+x): the front to the left
const R_HOOD = [0, 760, 1000, 1024];
const R_BOOT = [1020, 760, 1520, 1024];
const R_FRONT = [1540, 760, 1790, 900];
const R_REAR = [1800, 760, 2040, 900];
const R_PLATE = [1540, 910, 1760, 966];
const R_BODY = [1780, 910, 1880, 966];
const R_BLACK = [1890, 910, 2040, 966];
const R_HEADL = [1540, 976, 1700, 1022];
const R_TAILL = [1712, 976, 1872, 1022];
const R_WHITE = [1990, 978, 2048, 1024];
// what each picture covers, in the car's metres
const SIDE_Z = [-2.42, 2.42];
const SIDE_Y = [0.2, 1.06];
const HOOD_Z = [0.9, 2.42]; // (from the screen to the nose)
const BOOT_Z = [-2.42, -1.4];
const FRONT_Y = [0.2, 0.9];
const REAR_Y = [0.2, 1.06];
const SPAN_X = 0.95;
const HEAD_X = [0.38, 0.88], HEAD_Y = [0.58, 0.8];
const TAIL_X = [0.4, 0.92], TAIL_Y = [0.76, 1.0];

const textures = new Map();
function liveryTexture(scheme, lite, plateText) {
  const key = `${scheme}:${lite ? 1 : 0}`;
  if (textures.has(key)) return textures.get(key);
  const S = lite ? 0.5 : 1;
  const P = SCHEMES[scheme];
  const c = makeCanvas(CW * S, CH * S);
  const g = c.getContext('2d');
  g.scale(S, S);
  g.fillStyle = P.body;
  g.fillRect(0, 0, CW, CH);
  for (const [region, front] of [[R_SIDE_R, 1], [R_SIDE_L, -1]]) side(g, scheme, region, front);
  hood(g, scheme);
  boot(g, scheme);
  nose(g, scheme);
  tail(g, scheme);
  plate(g, plateText, P.thai);
  headLamp(g);
  tailLamp(g);
  if (P.roof) {
    // (the roof and its pillars in a colour of their own: BODY_UV)
    g.fillStyle = P.roof;
    g.fillRect(R_BODY[0], R_BODY[1], R_BODY[2] - R_BODY[0], R_BODY[3] - R_BODY[1]);
  }
  g.fillStyle = '#17191d';
  g.fillRect(R_BLACK[0], R_BLACK[1], R_BLACK[2] - R_BLACK[0], R_BLACK[3] - R_BLACK[1]);
  g.fillStyle = '#ffffff';
  g.fillRect(R_WHITE[0], R_WHITE[1], R_WHITE[2] - R_WHITE[0], R_WHITE[3] - R_WHITE[1]);
  const t = canvasTexture(c, { repeat: false, aniso: lite ? 4 : 8 });
  textures.set(key, t);
  return t;
}

const SANS = '"Teko", "Arial Narrow", sans-serif';
const BOLD = '"Bangers", "Impact", sans-serif';

/** Canvas drawing in a region by the car's own coordinates: X(a), Y(b) map metres to pixels. */
function painter(g, [x0, y0, x1, y1], X, Y) {
  const poly = (pts, fill) => {
    g.beginPath();
    pts.forEach(([a, b], k) => (k ? g.lineTo(X(a), Y(b)) : g.moveTo(X(a), Y(b))));
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };
  // (wide: the most it may take, in metres along the car, so a word stays on its door)
  const text = (t, a, b, size, fill, face = BOLD, stroke = null, sw = 0, wide = 0) => {
    g.font = `700 ${size}px ${face}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const max = wide ? Math.abs(X(a + wide / 2) - X(a - wide / 2)) : undefined;
    if (stroke) {
      g.lineJoin = 'round';
      g.lineWidth = sw;
      g.strokeStyle = stroke;
      g.strokeText(t, X(a), Y(b), max);
    }
    g.fillStyle = fill;
    g.fillText(t, X(a), Y(b), max);
  };
  g.save();
  g.beginPath();
  g.rect(x0, y0, x1 - x0, y1 - y0);
  g.clip();
  return { poly, text };
}

/** One side, in its region. front: +1 the front is to the right (seen from -x), -1 to the left. */
function side(g, scheme, region, front) {
  const [x0, y0, x1, y1] = region;
  const W = x1 - x0, H = y1 - y0;
  const X = (z) => x0 + W * (front > 0 ? (z - SIDE_Z[0]) / (SIDE_Z[1] - SIDE_Z[0]) : (SIDE_Z[1] - z) / (SIDE_Z[1] - SIDE_Z[0]));
  const Y = (y) => y1 - H * ((y - SIDE_Y[0]) / (SIDE_Y[1] - SIDE_Y[0]));
  const { poly, text } = painter(g, region, X, Y);
  const P = SCHEMES[scheme];
  if (scheme === 'sabhara') {
    // the yellow bumpers wrapping round the corners, back to the arches
    poly([[2.42, 0.2], [2.42, 0.73], [1.86, 0.73], [1.79, 0.64], [1.79, 0.2]], P.yellow);
    poly([[-2.42, 0.2], [-2.42, 0.86], [-1.86, 0.86], [-1.79, 0.76], [-1.79, 0.2]], P.yellow);
    // the red of the nose round its corner, low
    poly([[2.42, 0.2], [2.42, 0.36], [2.12, 0.36], [2.08, 0.2]], P.red);
    // double chevrons on the front door, their points to the back
    for (const k of [0, 1]) {
      const z = 0.6 - k * 0.2;
      poly([[z + 0.16, 0.92], [z + 0.08, 0.92], [z - 0.12, 0.64], [z + 0.08, 0.36], [z + 0.16, 0.36], [z - 0.04, 0.64]], P.yellow);
    }
    // (each word on one door: no shut line runs through it)
    text('POLISI', -0.6, 0.71, 140, P.yellow, BOLD, '#1a1c20', 14, 0.84);
    text('POLRESTABES BANDUNG', -0.56, 0.5, 40, P.yellow, SANS, null, 0, 0.7);
    text('Contact Center 110', -1.52, 0.92, 36, P.yellow, SANS, null, 0, 0.62);
  } else if (scheme === 'nakhon') {
    const [word, face] = TAMRUAT();
    // the band: from the tail lamp forward, narrowing past the front door to a point over the wheel
    const band = (m, fill) => poly([[-2.42, 0.935 + m], [0.62, 0.925 + m], [1.3, 0.895 + m], [1.66 + m * 6, 0.862], [1.2, 0.812 - m], [0.62, 0.782 - m], [-2.42, 0.785 - m]], fill);
    band(0.013, OFFWHITE);
    band(0, P.band);
    text(word, -1.56, 0.858, 47, OFFWHITE, face, null, 0, 0.5); // (clear of the tail lamp, which wraps round to z -1.95)
    badge(g, X(0.38), Y(0.85), 41, OFFWHITE, '#8f949b', P.band);
    text('POLICE', 0.36, 0.6, 84, P.ink, LATIN, null, 0, 0.7);
    text('191', -0.62, 0.6, 62, P.ink, LATIN, null, 0, 0.4);
  } else if (scheme === 'sornor') {
    const [word, face] = TAMRUAT();
    // white doors on the maroon (their back edge is the wheel arch's: painted plain below)
    poly([[0.86, 1.06], [0.88, 0.62], [0.86, 0.34], [-1.12, 0.34], [-1.12, 1.06]], P.door);
    text(word, -0.62, 0.62, 112, P.body, face, null, 0, 0.74); // (under the door's handle: on the letters it read as a vowel over the last one)
    badge(g, X(0.36), Y(0.78), 46, P.yellow, P.body, P.body);
    text('POLICE', 0.36, 0.55, 62, P.body, LATIN, null, 0, 0.62);
    text('191', -1.56, 0.89, 60, P.yellow, LATIN, null, 0, 0.4);
  } else {
    const B = P.blue;
    // blue and white chevrons ahead of the panel
    for (const [k, fill] of [[0, B], [1, OFFWHITE], [2, B]]) {
      const z = 1.16 - k * 0.12;
      poly([[z + 0.1, 0.95], [z, 0.95], [z - 0.18, 0.66], [z, 0.37], [z + 0.1, 0.37], [z - 0.08, 0.66]], fill);
    }
    // the panel across both doors
    g.fillStyle = B;
    g.beginPath();
    g.roundRect(Math.min(X(-1.08), X(0.82)), Y(0.95), Math.abs(X(0.82) - X(-1.08)), Y(0.39) - Y(0.95), 12);
    g.fill();
    // its chequer along the foot
    const n = 34;
    for (let k = 0; k < n; k++) {
      for (const row of [0, 1]) {
        const za = -1.08 + (1.9 * k) / n, zb = -1.08 + (1.9 * (k + 1)) / n;
        if ((k + row) % 2) poly([[za, 0.39 + row * 0.045], [zb, 0.39 + row * 0.045], [zb, 0.435 + row * 0.045], [za, 0.435 + row * 0.045]], OFFWHITE);
      }
    }
    // (the words on the rear door, the badge on the front: as the real ones, nothing across the door's gap)
    text('MELINDUNGI, MENGAYOMI DAN MELAYANI', -0.6, 0.9, 25, OFFWHITE, SANS, null, 0, 0.8);
    text('POLISI', -0.6, 0.71, 135, OFFWHITE, BOLD, P.red, 8, 0.84);
    text('LALU LINTAS', -0.56, 0.53, 52, OFFWHITE, SANS, null, 0, 0.7);
    // the badge: a generic shield with a star
    const bz = 0.38, by = 0.66;
    g.fillStyle = OFFWHITE;
    g.beginPath();
    g.moveTo(X(bz - 0.11), Y(by + 0.13));
    g.lineTo(X(bz + 0.11), Y(by + 0.13));
    g.lineTo(X(bz + 0.11), Y(by));
    g.quadraticCurveTo(X(bz + 0.11), Y(by - 0.12), X(bz), Y(by - 0.16));
    g.quadraticCurveTo(X(bz - 0.11), Y(by - 0.12), X(bz - 0.11), Y(by));
    g.closePath();
    g.fill();
    star(g, X(bz), Y(by), 22, 9, B);
    text('PATWAL', -1.55, 0.86, 72, B, BOLD);
  }
  // the paint round the arches stays plain (nothing runs over a lip)
  g.fillStyle = P.body;
  for (const z of [ARCH_Z, -ARCH_Z]) {
    g.beginPath();
    g.arc(X(z), Y(WHEEL_R), (W / (SIDE_Z[1] - SIDE_Z[0])) * (ARCH_R + 0.025), 0, Math.PI * 2);
    g.fill();
  }
  // the shut lines: the front door from behind the front arch, the B-pillar, the rear door
  // round the rear arch; the doors' bottom edge over the sill; the fuel flap
  g.strokeStyle = scheme === 'sabhara' || scheme === 'sornor' ? 'rgba(12, 13, 16, 0.7)' : 'rgba(40, 44, 52, 0.5)';
  g.lineWidth = 3;
  g.lineJoin = 'round';
  const line = (pts) => {
    g.beginPath();
    pts.forEach(([a, b], k) => (k ? g.lineTo(X(a), Y(b)) : g.moveTo(X(a), Y(b))));
    g.stroke();
  };
  line([[0.86, 1.0], [0.88, 0.62], [0.86, 0.34]]);
  line([[-0.15, 1.0], [-0.15, 0.34]]);
  const rr = ARCH_R + 0.035;
  const yTop = WHEEL_R + Math.sqrt(rr * rr - (-1.12 + ARCH_Z) ** 2);
  const arc = [];
  for (let k = 0; k <= 12; k++) {
    const a0 = Math.atan2(yTop - WHEEL_R, -1.12 + ARCH_Z), a1 = Math.atan2(0.34 - WHEEL_R, Math.sqrt(rr * rr - 0.0004));
    const a = a0 + (a1 - a0) * (k / 12);
    arc.push([-ARCH_Z + Math.cos(a) * rr, WHEEL_R + Math.sin(a) * rr]);
  }
  line([[-1.12, 1.0], [-1.12, yTop], ...arc]);
  line([[0.86, 0.34], [-0.88, 0.34]]);
  g.beginPath();
  g.arc(X(-1.86), Y(0.88), (W / (SIDE_Z[1] - SIDE_Z[0])) * 0.07, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}

/** A plain badge (no crest): a disc, a ring in it, a star. */
function badge(g, x, y, r, fill, ring, mark) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = ring;
  g.lineWidth = r * 0.09;
  g.beginPath();
  g.arc(x, y, r * 0.8, 0, Math.PI * 2);
  g.stroke();
  star(g, x, y, r * 0.56, r * 0.24, mark);
}

function star(g, x, y, R, r, fill) {
  g.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
    g.lineTo(x + Math.cos(a) * (k % 2 ? r : R), y + Math.sin(a) * (k % 2 ? r : R));
  }
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

/** The bonnet (and the wings' tops): x across (read from in front), z from the screen to the nose. */
function hood(g, scheme) {
  const [x0, y0, x1, y1] = R_HOOD;
  const X = (x) => x0 + (x1 - x0) * ((x + SPAN_X) / (2 * SPAN_X));
  const Y = (z) => y1 - (y1 - y0) * ((HOOD_Z[1] - z) / (HOOD_Z[1] - HOOD_Z[0]));
  const { poly, text } = painter(g, R_HOOD, X, Y);
  const P = SCHEMES[scheme];
  if (scheme === 'sabhara') {
    // double yellow chevrons, their points to the nose, POLISI over them
    for (const k of [0, 1]) {
      const z = 2.14 - k * 0.2;
      poly([[0, z], [-0.62, z - 0.52], [-0.62, z - 0.62], [0, z - 0.1], [0.62, z - 0.62], [0.62, z - 0.52]], P.yellow);
    }
    // the red band along the bonnet's front edge
    poly([[-0.95, 2.42], [0.95, 2.42], [0.95, 2.2], [-0.95, 2.2]], P.red);
    text('POLISI', 0, 1.18, 92, P.yellow, BOLD, '#1a1c20', 10);
  } else if (P.thai) {
    const [word, face] = TAMRUAT();
    text(word, 0, 1.42, 104, scheme === 'nakhon' ? P.band : P.yellow, face);
  } else {
    poly([[-0.62, 2.42], [0.62, 2.42], [0.56, 0.9], [-0.56, 0.9]], P.blue);
    for (const f of [-0.3, -0.18, 0.18, 0.3]) poly([[f - 0.02, 2.42], [f + 0.02, 2.42], [f * 0.7 + 0.02, 0.9], [f * 0.7 - 0.02, 0.9]], OFFWHITE);
    text('POLISI', 0, 1.3, 80, OFFWHITE, BOLD);
  }
  g.restore();
}

/** The boot lid: POLISI read from behind (x across to -x, z forward). */
function boot(g, scheme) {
  const [x0, y0, x1, y1] = R_BOOT;
  const X = (x) => x0 + (x1 - x0) * ((SPAN_X - x) / (2 * SPAN_X));
  const Y = (z) => y1 - (y1 - y0) * ((z - BOOT_Z[0]) / (BOOT_Z[1] - BOOT_Z[0]));
  const { poly, text } = painter(g, R_BOOT, X, Y);
  const P = SCHEMES[scheme];
  if (scheme === 'lantas') {
    poly([[-0.95, -2.42], [0.95, -2.42], [0.95, -2.16], [-0.95, -2.16]], P.blue);
    for (let k = 0; k < 16; k += 2) poly([[-0.95 + k * 0.119, -2.3], [-0.95 + (k + 1) * 0.119, -2.3], [-0.95 + (k + 1) * 0.119, -2.24], [-0.95 + k * 0.119, -2.24]], OFFWHITE);
  }
  if (P.thai) {
    const [word, face] = TAMRUAT();
    const c = scheme === 'nakhon' ? P.band : P.yellow;
    text(word, 0, -1.7, 74, c, face);
    text('POLICE', 0, -2.0, 60, scheme === 'nakhon' ? P.ink : P.yellow, LATIN);
  } else text('POLISI', 0, -1.85, 78, scheme === 'sabhara' ? P.yellow : P.blue, BOLD, scheme === 'sabhara' ? '#1a1c20' : OFFWHITE, 8);
  g.restore();
}

/** The nose, seen from in front (x to the viewer's right is +x): bumper, the band over the grille, the grille, the intake. */
function nose(g, scheme) {
  const [x0, y0, x1, y1] = R_FRONT;
  const X = (x) => x0 + (x1 - x0) * ((x + SPAN_X) / (2 * SPAN_X));
  const Y = (y) => y1 - (y1 - y0) * ((y - FRONT_Y[0]) / (FRONT_Y[1] - FRONT_Y[0]));
  const { poly } = painter(g, R_FRONT, X, Y);
  const P = SCHEMES[scheme];
  if (scheme === 'sabhara') {
    poly([[-0.95, 0.2], [0.95, 0.2], [0.95, 0.64], [-0.95, 0.64]], P.yellow);
    // the red band across the nose, between the lamps, and the red lip under the intake
    poly([[-0.5, 0.62], [0.5, 0.62], [0.42, 0.79], [-0.42, 0.79]], P.red);
    poly([[-0.62, 0.2], [0.62, 0.2], [0.55, 0.27], [-0.55, 0.27]], P.red);
    // the bonnet's chevrons running down over the band
    for (const k of [0, 1]) poly([[-0.3 + k * 0.1, 0.79], [-0.22 + k * 0.1, 0.79], [-0.1 + k * 0.1, 0.62], [-0.18 + k * 0.1, 0.62]], P.yellow);
    for (const k of [0, 1]) poly([[0.3 - k * 0.1, 0.79], [0.22 - k * 0.1, 0.79], [0.1 - k * 0.1, 0.62], [0.18 - k * 0.1, 0.62]], P.yellow);
  } else if (!P.thai) {
    poly([[-0.95, 0.66], [0.95, 0.66], [0.95, 0.9], [-0.95, 0.9]], P.blue);
  }
  // the grille: a dark trapezoid with a fine mesh
  poly([[-0.38, 0.47], [0.38, 0.47], [0.43, 0.62], [-0.43, 0.62]], '#121317');
  g.strokeStyle = 'rgba(120, 126, 136, 0.55)';
  g.lineWidth = 1;
  for (let k = 0; k < 9; k++) {
    g.beginPath();
    g.moveTo(X(-0.4), Y(0.48 + k * 0.016));
    g.lineTo(X(0.4), Y(0.48 + k * 0.016));
    g.stroke();
  }
  // a chrome strip over it (no maker's badge)
  poly([[-0.43, 0.615], [0.43, 0.615], [0.44, 0.63], [-0.44, 0.63]], '#b9bfc8');
  // the intake and the fog lamps' bezels
  poly([[-0.52, 0.28], [0.52, 0.28], [0.48, 0.39], [-0.48, 0.39]], '#121317');
  for (const s of [-1, 1]) poly([[s * 0.6, 0.29], [s * 0.78, 0.31], [s * 0.76, 0.4], [s * 0.62, 0.39]], '#121317');
  g.fillStyle = '#e9edf4';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.arc(X(s * 0.69), Y(0.35), 6, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/** The tail, seen from behind (x to the viewer's right is -x): the bumper, its black diffuser, the reflectors. */
function tail(g, scheme) {
  const [x0, y0, x1, y1] = R_REAR;
  const X = (x) => x0 + (x1 - x0) * ((SPAN_X - x) / (2 * SPAN_X));
  const Y = (y) => y1 - (y1 - y0) * ((y - REAR_Y[0]) / (REAR_Y[1] - REAR_Y[0]));
  const { poly } = painter(g, R_REAR, X, Y);
  const P = SCHEMES[scheme];
  if (scheme === 'sabhara') poly([[-0.95, 0.2], [0.95, 0.2], [0.95, 0.58], [-0.95, 0.58]], P.yellow);
  else if (P.thai) {
    // (the band carried across between the lamps)
    if (P.band) {
      poly([[-0.95, 0.772], [0.95, 0.772], [0.95, 0.948], [-0.95, 0.948]], OFFWHITE);
      poly([[-0.95, 0.785], [0.95, 0.785], [0.95, 0.935], [-0.95, 0.935]], P.band);
    }
  } else {
    poly([[-0.95, 0.46], [0.95, 0.46], [0.95, 0.56], [-0.95, 0.56]], P.blue);
    for (let k = 0; k < 16; k += 2) poly([[-0.95 + k * 0.119, 0.49], [-0.95 + (k + 1) * 0.119, 0.49], [-0.95 + (k + 1) * 0.119, 0.53], [-0.95 + k * 0.119, 0.53]], OFFWHITE);
  }
  poly([[-0.7, 0.2], [0.7, 0.2], [0.66, 0.29], [-0.66, 0.29]], '#121317');
  for (const s of [-1, 1]) poly([[s * 0.74, 0.36], [s * 0.86, 0.36], [s * 0.86, 0.39], [s * 0.74, 0.39]], '#a3141c');
  // the boot lid's shut line across the tail, and the plate's recess
  g.strokeStyle = 'rgba(12, 13, 16, 0.55)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(X(-0.7), Y(0.74));
  g.lineTo(X(0.7), Y(0.74));
  g.stroke();
  poly([[-0.27, 0.58], [0.27, 0.58], [0.27, 0.73], [-0.27, 0.73]], scheme === 'sabhara' ? '#30343a' : scheme === 'sornor' ? '#2f0c13' : '#d9dbd8');
  g.restore();
}

/** Indonesia's police plate: black, the number in yellow, a little star to its left. Thailand's: maroon, the number in white. */
function plate(g, text, thai = false) {
  const [x0, y0, x1, y1] = R_PLATE;
  if (thai) {
    g.fillStyle = '#6f1b28';
    g.beginPath();
    g.roundRect(x0 + 2, y0 + 2, x1 - x0 - 4, y1 - y0 - 4, 6);
    g.fill();
    g.strokeStyle = '#e9e4dc';
    g.lineWidth = 3;
    g.stroke();
    g.beginPath();
    g.arc(x0 + 30, (y0 + y1) / 2, 14, 0, Math.PI * 2);
    g.setLineDash([3, 3]);
    g.stroke();
    g.setLineDash([]);
    g.font = `700 42px ${LATIN}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#f4f1ea';
    g.fillText([...text].join('\u2009'), (x0 + x1) / 2 + 20, (y0 + y1) / 2 + 2, x1 - x0 - 70);
    return;
  }
  g.fillStyle = '#121214';
  g.beginPath();
  g.roundRect(x0 + 2, y0 + 2, x1 - x0 - 4, y1 - y0 - 4, 6);
  g.fill();
  g.strokeStyle = '#d8b13a';
  g.lineWidth = 3;
  g.stroke();
  star(g, x0 + 26, (y0 + y1) / 2, 14, 6, '#d8b13a');
  g.font = `700 44px ${SANS}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#e8c547';
  g.fillText(text, (x0 + x1) / 2 + 14, (y0 + y1) / 2 + 3, x1 - x0 - 64);
}

/**
 * A headlamp (the left one; the right is its mirror), as it lies on the nose's corner seen
 * from in front: u from its inner end to its outer, v up. A swept shape, taller at the
 * outer end: chrome rim, dark housing, a projector lens and a reflector, an LED strip
 * along its foot; transparent round it (its material lights only what's bright).
 */
function headLamp(g) {
  const [x0, y0, x1, y1] = R_HEADL;
  const W = x1 - x0, H = y1 - y0;
  const U = (u) => x0 + W * u, V = (v) => y1 - H * v;
  g.clearRect(x0, y0, W, H);
  const shape = (inset) => {
    g.beginPath();
    g.moveTo(U(0.04 + inset), V(0.32 + inset));
    g.lineTo(U(0.12 + inset), V(0.62 - inset));
    g.quadraticCurveTo(U(0.55), V(0.86 - inset), U(0.95 - inset), V(0.93 - inset * 1.5));
    g.lineTo(U(0.97 - inset), V(0.28 + inset));
    g.quadraticCurveTo(U(0.5), V(0.12 + inset), U(0.04 + inset), V(0.32 + inset));
    g.closePath();
  };
  shape(0);
  g.fillStyle = '#6a7079';
  g.fill();
  shape(0.018);
  g.fillStyle = '#1b1e23';
  g.fill();
  // the projector, the reflector, the LED strip
  const lens = (u, v, r, fill) => {
    g.beginPath();
    g.arc(U(u), V(v), r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  };
  lens(0.72, 0.56, 12, '#4c525b');
  lens(0.72, 0.56, 8, '#f3f6ff');
  lens(0.42, 0.5, 9, '#3f444c');
  lens(0.42, 0.5, 5.5, '#dfe5f0');
  g.strokeStyle = '#f4f7ff';
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(U(0.12), V(0.3));
  g.quadraticCurveTo(U(0.5), V(0.2), U(0.92), V(0.33));
  g.stroke();
}

/** A tail lamp (tinted red by its material: grey here, white where it's brightest), the left one as seen from behind. */
function tailLamp(g) {
  const [x0, y0, x1, y1] = R_TAILL;
  const W = x1 - x0, H = y1 - y0;
  const U = (u) => x0 + W * u, V = (v) => y1 - H * v;
  g.clearRect(x0, y0, W, H);
  const shape = (inset) => {
    g.beginPath();
    g.moveTo(U(0.05 + inset), V(0.3 + inset));
    g.lineTo(U(0.05 + inset), V(0.72 - inset));
    g.quadraticCurveTo(U(0.6), V(0.8 - inset), U(0.97 - inset), V(0.86 - inset));
    g.lineTo(U(0.97 - inset), V(0.2 + inset));
    g.quadraticCurveTo(U(0.5), V(0.24 + inset), U(0.05 + inset), V(0.3 + inset));
    g.closePath();
  };
  shape(0);
  g.fillStyle = '#3a3c40';
  g.fill();
  shape(0.04);
  g.fillStyle = '#b8b8b8';
  g.fill();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 3;
  for (const v of [0.42, 0.6]) {
    g.beginPath();
    g.moveTo(U(0.12), V(v));
    g.quadraticCurveTo(U(0.6), V(v + 0.06), U(0.92), V(v + 0.1));
    g.stroke();
  }
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------
const uvOf = ([px, py]) => [px / CW, 1 - py / CH];
const centreOf = ([x0, y0, x1, y1]) => uvOf([(x0 + x1) / 2, (y0 + y1) / 2]);
const WU = centreOf(R_WHITE);
const BODY_UV = centreOf(R_BODY);
const BLACK_UV = centreOf(R_BLACK);
const clampTo = ([x0, y0, x1, y1], px, py) => uvOf([Math.min(x1 - 1.5, Math.max(x0 + 1.5, px)), Math.min(y1 - 1.5, Math.max(y0 + 1.5, py))]);

/** A geometry in a flat colour (its uv on the canvas's white corner, a colour per vertex). */
function painted(geo, c) {
  return tinted(geo, WU, c);
}
/** A geometry on one spot of the canvas (a swatch), times a colour. */
function tinted(geo, uv, c = new THREE.Color(1, 1, 1)) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
  const n = g.attributes.position.count;
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).map((_, k) => [c.r, c.g, c.b][k % 3]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2).map((_, k) => uv[k % 2]), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}
const grey = (v) => new THREE.Color(v, v, v);

/** Where a point of the body takes its paint from, by the way its face looks. */
function liveryUV(kind, [x, y, z]) {
  switch (kind) {
    case 'R': return clampTo(R_SIDE_R, R_SIDE_R[0] + 2048 * (z - SIDE_Z[0]) / (SIDE_Z[1] - SIDE_Z[0]), R_SIDE_R[3] - 360 * (y - SIDE_Y[0]) / (SIDE_Y[1] - SIDE_Y[0]));
    case 'L': return clampTo(R_SIDE_L, R_SIDE_L[0] + 2048 * (SIDE_Z[1] - z) / (SIDE_Z[1] - SIDE_Z[0]), R_SIDE_L[3] - 360 * (y - SIDE_Y[0]) / (SIDE_Y[1] - SIDE_Y[0]));
    case 'hood': return clampTo(R_HOOD, R_HOOD[0] + 1000 * (x + SPAN_X) / (2 * SPAN_X), R_HOOD[3] - 264 * (HOOD_Z[1] - z) / (HOOD_Z[1] - HOOD_Z[0]));
    case 'boot': return clampTo(R_BOOT, R_BOOT[0] + 500 * (SPAN_X - x) / (2 * SPAN_X), R_BOOT[3] - 264 * (z - BOOT_Z[0]) / (BOOT_Z[1] - BOOT_Z[0]));
    case 'front': return clampTo(R_FRONT, R_FRONT[0] + 250 * (x + SPAN_X) / (2 * SPAN_X), R_FRONT[3] - 140 * (y - FRONT_Y[0]) / (FRONT_Y[1] - FRONT_Y[0]));
    case 'rear': return clampTo(R_REAR, R_REAR[0] + 240 * (SPAN_X - x) / (2 * SPAN_X), R_REAR[3] - 140 * (y - REAR_Y[0]) / (REAR_Y[1] - REAR_Y[0]));
    case 'black': return BLACK_UV;
    default: return BODY_UV;
  }
}

/**
 * The lofted body. Returns the painted skin (non-indexed: each triangle takes
 * its picture from the side it faces), the patches the lamps lie on, and a
 * closed copy for the ink.
 */
function bodyGeometry(lite) {
  const zs = stations(lite);
  const rings = zs.map((z) => ring(z, inCabin(z)).map(([x, y, tag]) => ({ p: [x, y, z], tag })));
  const M = rings[0].length;
  const pos = [], uv = [], col = [];
  const head = [], headUV = [], tailP = [], tailUV = [];
  const tri = (a, b, c) => {
    const A = a.p, B = b.p, Cp = c.p;
    const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [Cp[0] - A[0], Cp[1] - A[1], Cp[2] - A[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const len = Math.hypot(...n);
    if (len < 1e-9) return; // (the arches' squashed rows)
    n[0] /= len; n[1] /= len; n[2] /= len;
    const tags = [a.tag, b.tag, c.tag];
    const mid = [(A[0] + B[0] + Cp[0]) / 3, (A[1] + B[1] + Cp[1]) / 3, (A[2] + B[2] + Cp[2]) / 3];
    let kind, tint = [1, 1, 1];
    if (tags.includes('in')) { kind = 'black'; tint = [1.6, 1.6, 1.6]; }
    else if (tags.includes('bot') || tags.every((t) => t === 'well' || t === 'lip')) { kind = 'black'; }
    else {
      const ax = Math.abs(n[0]), ay = n[1], az = Math.abs(n[2]);
      if (az >= ax && az >= ay) kind = n[2] > 0 ? 'front' : 'rear';
      else if (ay >= ax) kind = mid[2] > HOOD_Z[0] ? 'hood' : mid[2] < BOOT_Z[1] ? 'boot' : 'body';
      else kind = n[0] > 0 ? 'L' : 'R';
    }
    for (const v of [a, b, c]) {
      pos.push(...v.p);
      uv.push(...liveryUV(kind, v.p));
      const dark = v.tag === 'well' ? 0.55 : v.tag === 'lip' ? 0.6 : 1;
      col.push(tint[0] * dark, tint[1] * dark, tint[2] * dark);
    }
    // the lamps lie on the body's own curve, a few mm proud of it
    const inRect = (X, Y) => [A, B, Cp].some((q) => Math.abs(q[0]) >= X[0] - 0.04 && Math.abs(q[0]) <= X[1] + 0.04 && q[1] >= Y[0] - 0.04 && q[1] <= Y[1] + 0.04);
    if (n[2] > 0.18 && mid[2] > 1.7 && inRect(HEAD_X, HEAD_Y)) {
      for (const q of [A, B, Cp]) {
        head.push(q[0] + n[0] * 0.005, q[1] + n[1] * 0.005, q[2] + n[2] * 0.005);
        headUV.push(...clampTo(R_HEADL, R_HEADL[0] + 160 * (Math.abs(q[0]) - HEAD_X[0]) / (HEAD_X[1] - HEAD_X[0]), R_HEADL[3] - 46 * (q[1] - HEAD_Y[0]) / (HEAD_Y[1] - HEAD_Y[0])));
      }
    }
    if (n[2] < -0.15 && mid[2] < -1.9 && inRect(TAIL_X, TAIL_Y)) {
      for (const q of [A, B, Cp]) {
        tailP.push(q[0] + n[0] * 0.005, q[1] + n[1] * 0.005, q[2] + n[2] * 0.005);
        tailUV.push(...clampTo(R_TAILL, R_TAILL[0] + 160 * (Math.abs(q[0]) - TAIL_X[0]) / (TAIL_X[1] - TAIL_X[0]), R_TAILL[3] - 46 * (q[1] - TAIL_Y[0]) / (TAIL_Y[1] - TAIL_Y[0])));
      }
    }
  };
  for (let i = 0; i + 1 < rings.length; i++) {
    const r0 = rings[i], r1 = rings[i + 1];
    for (let k = 0; k < M; k++) {
      const k1 = (k + 1) % M;
      // (wound so the outside faces out: round the ring, then forward)
      tri(r0[k], r0[k1], r1[k]);
      tri(r0[k1], r1[k1], r1[k]);
    }
  }
  const skin = new THREE.BufferGeometry();
  skin.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  skin.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  skin.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // smooth over the panels, crisp at the arches' lips and the bulkheads
  const body = toCreasedNormals(skin, 0.75);
  const lamp = (p, t) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
    return toCreasedNormals(g, 0.9);
  };
  // the ink: the body closed over (no cabin), as one indexed hull (from fewer stations: it's only an edge)
  const zi = stations(true);
  const closed = zi.map((z) => ring(z, false));
  const ip = [], idx = [];
  closed.forEach((r, i) => r.forEach(([x, y]) => ip.push(x, y, zi[i])));
  for (let i = 0; i + 1 < closed.length; i++) {
    for (let k = 0; k < M; k++) {
      const a = i * M + k, b = i * M + ((k + 1) % M), c = (i + 1) * M + k, d = (i + 1) * M + ((k + 1) % M);
      idx.push(a, b, c, b, d, c);
    }
  }
  const hull = new THREE.BufferGeometry();
  hull.setAttribute('position', new THREE.Float32BufferAttribute(ip, 3));
  hull.setIndex(idx);
  return { body, head: lamp(head, headUV), tail: lamp(tailP, tailUV), hull };
}

// ---- the glasshouse --------------------------------------------------------
const GH_F = 1.02; // the screen's foot
const GH_R = -1.56; // the back light's
const ROOF_F = 0.2; // where the screen meets the roof
const ROOF_B = -0.86; // and the roof the back light
const S_SIDE = 0.42; // across the glasshouse (0 the waist, 1 the roof's middle): the side up to here,
const S_CORNER = 0.6; // the rail round to here, then the roof
const roofAt = spline([
  [GH_R, yTopAt(GH_R) - 0.012], [-1.25, 1.2], [-0.95, 1.355], [-0.6, 1.445], [-0.2, 1.465],
  [0.2, 1.435], [0.45, 1.33], [0.75, 1.14], [GH_F, yTopAt(GH_F) - 0.012],
]);

/** A point on the glasshouse: z along, s across (0 the waist .. 1 the roof's middle), on side sx. */
function ghPoint(z, s, sx) {
  const yb = yTopAt(z) - 0.012;
  const hb = hwAt(z) - 0.1;
  const h = Math.max(yb, roofAt(z));
  const Hh = h - yb;
  const rc = Math.min(0.09, 0.45 * Hh);
  const crown = Math.min(0.025, 0.2 * Hh);
  const lean = 0.3;
  const ys = h - rc;
  const hr = hb - lean * (ys - yb);
  const xe = hr - lean * rc - rc;
  let x, y;
  if (s <= S_SIDE) {
    y = yb + (ys - yb) * (s / S_SIDE);
    x = hb - lean * (y - yb);
  } else if (s <= S_CORNER) {
    const t = (s - S_SIDE) / (S_CORNER - S_SIDE), u = 1 - t;
    const p1x = hr - lean * rc, p1y = h - crown;
    x = u * u * hr + 2 * u * t * p1x + t * t * xe;
    y = u * u * ys + 2 * u * t * p1y + t * t * (h - crown);
  } else {
    const t = (s - S_CORNER) / (1 - S_CORNER);
    x = xe * (1 - t);
    y = h - crown * (1 - t) * (1 - t);
  }
  return [sx * x, y, z];
}

/** The glasshouse's outward normal there (from its own curve, so the patches' shading runs on across their edges). */
function ghNormal(z, s, sx) {
  const zc = Math.min(GH_F - 0.01, Math.max(GH_R + 0.01, z));
  const sc = Math.min(0.995, Math.max(0.005, s));
  const a = ghPoint(zc + 0.006, sc, sx), b = ghPoint(zc - 0.006, sc, sx);
  const c = ghPoint(zc, sc + 0.004, sx), d = ghPoint(zc, sc - 0.004, sx);
  const dz = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], ds = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
  const n = new THREE.Vector3(dz[1] * ds[2] - dz[2] * ds[1], dz[2] * ds[0] - dz[0] * ds[2], dz[0] * ds[1] - dz[1] * ds[0]).normalize();
  const p = ghPoint(zc, sc, sx);
  if (n.x * p[0] + n.y * (p[1] - 0.6) < 0) n.negate();
  return n;
}

/**
 * One patch of the glasshouse: z from za(s) to zb(s), s from s0 to s1, on side sx; nz × ns
 * cells. inset pushes it in along the normal (the glass sits in its frame).
 */
function ghPatch(za, zb, s0, s1, sx, nz, ns, inset = 0) {
  const fz = (f) => (typeof f === 'function' ? f : () => f);
  const A = fz(za), B = fz(zb);
  const P = [], N = [];
  for (let j = 0; j <= ns; j++) {
    const s = s0 + (s1 - s0) * (j / ns);
    for (let i = 0; i <= nz; i++) {
      const z = A(s) + (B(s) - A(s)) * (i / nz);
      const p = ghPoint(z, s, sx), n = ghNormal(z, s, sx);
      P.push([p[0] - n.x * inset, p[1] - n.y * inset, p[2] - n.z * inset]);
      N.push(n);
    }
  }
  const pos = [], nor = [];
  const at = (i, j) => j * (nz + 1) + i;
  // wind each cell so it faces out
  const emit = (a, b, c) => {
    const e1 = new THREE.Vector3(...P[b]).sub(new THREE.Vector3(...P[a]));
    const e2 = new THREE.Vector3(...P[c]).sub(new THREE.Vector3(...P[a]));
    const face = e1.cross(e2);
    if (face.lengthSq() < 1e-14) return;
    const order = face.dot(N[a].clone().add(N[b]).add(N[c])) >= 0 ? [a, b, c] : [a, c, b];
    for (const v of order) {
      pos.push(...P[v]);
      nor.push(N[v].x, N[v].y, N[v].z);
    }
  };
  for (let j = 0; j < ns; j++) {
    for (let i = 0; i < nz; i++) {
      emit(at(i, j), at(i + 1, j), at(i, j + 1));
      emit(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** The rear door window's back edge, leaning forward as it rises (along the C-pillar). */
const S_WIN0 = 0.035, S_WIN1 = S_SIDE - 0.03;
const zC = (s) => -1.13 + 0.22 * Math.min(1, Math.max(0, (s - S_WIN0) / (S_WIN1 - S_WIN0)));

function glasshouse(lite) {
  const q = lite ? 0.6 : 1;
  const n = (k) => Math.max(2, Math.round(k * q));
  const paint = [], glass = [];
  const panes = [];
  for (const sx of [1, -1]) {
    // the black surrounds: along the waist, the mirror's triangle, over the windows, the B-pillar
    paint.push(tinted(ghPatch(GH_F, GH_R, 0, S_WIN0, sx, n(40), 1), BLACK_UV));
    paint.push(tinted(ghPatch(GH_F, 0.82, S_WIN0, S_SIDE, sx, n(4), n(6)), BLACK_UV));
    paint.push(tinted(ghPatch(0.82, zC(S_WIN1), S_WIN1, S_SIDE, sx, n(20), 1), BLACK_UV));
    paint.push(tinted(ghPatch(-0.1, -0.2, S_WIN0, S_WIN1, sx, 2, n(6)), BLACK_UV));
    // the C-pillar (the sail panel) and the rail round the top (the A-pillar along the screen)
    paint.push(tinted(ghPatch(zC, GH_R, S_WIN0, S_SIDE, sx, n(8), n(6)), BODY_UV));
    paint.push(tinted(ghPatch(GH_F, GH_R, S_SIDE, S_CORNER, sx, n(44), n(4)), BODY_UV));
    // the roof
    paint.push(tinted(ghPatch(ROOF_F, ROOF_B, S_CORNER, 1, sx, n(10), n(8)), BODY_UV));
    // glass: the side windows (the gunner's two on their own), the screen, the back light
    const front = ghPatch(0.82, -0.1, S_WIN0, S_WIN1, sx, n(10), n(6), 0.008);
    const rear = ghPatch(-0.2, zC, S_WIN0, S_WIN1, sx, n(10), n(6), 0.008);
    // (the gunner's: GUNNER_AT[0] the left front, GUNNER_AT[1] the right rear)
    if (sx > 0) { panes[0] = front; glass.push(rear); } else { panes[1] = rear; glass.push(front); }
    glass.push(ghPatch(GH_F, ROOF_F, S_CORNER, 1, sx, n(12), n(10), 0.006));
    glass.push(ghPatch(ROOF_B, GH_R, S_CORNER, 1, sx, n(10), n(10), 0.006));
  }
  // the ink: the whole glasshouse, one hull
  const hull = mergeGeometries([1, -1].map((sx) => {
    const g = ghPatch(GH_F, GH_R, 0, 1, sx, n(24), n(12));
    g.deleteAttribute('normal');
    return g;
  }));
  return { paint, glass: mergeGeometries(glass), panes, hull };
}

function sedanGeometry(scheme, lite) {
  const S = SCHEMES[scheme];
  const B = bodyGeometry(lite);
  const H = glasshouse(lite);
  const parts = [B.body, ...H.paint];
  const at = (g, x, y, z) => g.translate(x, y, z);
  for (const sx of [-1, 1]) {
    // the mirror: a rounded shell on a short arm from the door, its glass facing back
    const zm = 0.74, xm = sx * (hwAt(zm) + 0.1);
    parts.push(tinted(at(new THREE.SphereGeometry(1, 14, 10).scale(0.1, 0.062, 0.075), xm, 1.03, zm), BODY_UV));
    parts.push(tinted(at(new THREE.SphereGeometry(1, 12, 8).scale(0.085, 0.05, 0.02), xm, 1.03, zm - 0.06), BLACK_UV));
    parts.push(tinted(at(new RoundedBoxGeometry(0.1, 0.035, 0.07, 1, 0.012), sx * (hwAt(zm) + 0.03), 1.0, zm + 0.02), BLACK_UV));
    // door handles, set into the paint
    for (const z of [0.12, -0.9]) parts.push(tinted(at(new RoundedBoxGeometry(0.028, 0.03, 0.14, 1, 0.012), sx * (hwAt(z) - 0.002), 0.83, z), BODY_UV, grey(0.78)));
  }
  // plates: front on the bumper, back on the boot's face; each a dark board with the plate on it
  const plateQuad = (y, z, facing) => {
    const g = new THREE.PlaneGeometry(0.44, 0.11);
    const u0 = R_PLATE[0] / CW, u1 = R_PLATE[2] / CW, v0 = 1 - R_PLATE[3] / CH, v1 = 1 - R_PLATE[1] / CH;
    g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v1, u1, v1, u0, v0, u1, v0], 2));
    if (facing < 0) g.rotateY(Math.PI);
    const t = g.translate(0, y, z).toNonIndexed();
    t.setAttribute('color', new THREE.Float32BufferAttribute(new Array(t.attributes.position.count * 3).fill(1), 3));
    return t;
  };
  parts.push(plateQuad(0.43, NOSE + 0.017, 1), plateQuad(0.655, TAIL - 0.017, -1));
  parts.push(tinted(new RoundedBoxGeometry(0.47, 0.13, 0.02, 1, 0.01).translate(0, 0.43, NOSE + 0.004), BLACK_UV));
  parts.push(tinted(new RoundedBoxGeometry(0.47, 0.13, 0.02, 1, 0.01).translate(0, 0.655, TAIL - 0.004), BLACK_UV));
  // the inside: dashboard, the steering wheel (on the right), seats front and back
  const inner = grey(1.6);
  parts.push(tinted(new RoundedBoxGeometry(1.5, 0.2, 0.34, 2, 0.06).translate(0, 0.86, 0.76), BLACK_UV, inner));
  parts.push(painted(new THREE.TorusGeometry(0.17, 0.022, 6, 18).rotateX(-0.35).translate(-0.38, 0.95, 0.52), DARK));
  for (const sx of [-1, 1]) {
    parts.push(tinted(new RoundedBoxGeometry(0.46, 0.12, 0.5, 2, 0.04).translate(sx * 0.38, 0.5, 0.17), BLACK_UV, inner));
    parts.push(tinted(new RoundedBoxGeometry(0.44, 0.58, 0.11, 2, 0.04).rotateX(-0.18).translate(sx * 0.38, 0.82, -0.12), BLACK_UV, inner));
  }
  parts.push(tinted(new RoundedBoxGeometry(1.4, 0.13, 0.55, 2, 0.04).translate(0, 0.51, -0.85), BLACK_UV, inner));
  parts.push(tinted(new RoundedBoxGeometry(1.4, 0.5, 0.12, 2, 0.04).rotateX(-0.22).translate(0, 0.8, -1.27), BLACK_UV, inner));
  // the light bar's base: two feet on the roof, a slim black spine
  const yR = roofAt(BAR_Z);
  for (const sx of [-1, 1]) parts.push(tinted(new RoundedBoxGeometry(0.08, 0.05, 0.24, 1, 0.012).translate(sx * 0.44, yR + 0.02, BAR_Z), BLACK_UV));
  parts.push(tinted(new RoundedBoxGeometry(1.18, 0.03, 0.22, 1, 0.01).translate(0, yR + 0.05, BAR_Z), BLACK_UV));
  parts.push(painted(new RoundedBoxGeometry(0.08, 0.085, 0.24, 2, 0.02).translate(0, yR + 0.105, BAR_Z), CHROME));
  // the antenna on the roof's back
  parts.push(painted(new THREE.CylinderGeometry(0.006, 0.01, 0.34, 6).translate(0.25, roofAt(-0.75) + 0.16, -0.75), DARK));
  const half = (sx) => new RoundedBoxGeometry(0.52, 0.09, 0.24, 2, 0.035).translate(sx * 0.31, yR + 0.105, BAR_Z);

  const merged = mergeGeometries(parts.map((g) => {
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    return g.index ? g.toNonIndexed() : g;
  }));
  return {
    body: merged,
    ink: outlineGeometry(mergeGeometries([B.hull, H.hull].map((g) => {
      for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
      if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
      return g;
    }))),
    glass: H.glass,
    panes: H.panes,
    head: B.head,
    tail: B.tail,
    red: half(1),
    blue: half(-1),
    wheel: wheelGeometry(S),
  };
}

/** An alloy wheel on a low tyre: ten thin spokes in pairs, the hub's cap, the rim's lip; the axis along x. */
function wheelGeometry(S) {
  const parts = [];
  const w = 0.21;
  const r0 = 0.215, r1 = WHEEL_R;
  const tyre = new THREE.LatheGeometry([
    new THREE.Vector2(r0, -w / 2 * 0.9), new THREE.Vector2(r1 - 0.03, -w / 2), new THREE.Vector2(r1 - 0.006, -w / 2 + 0.02),
    new THREE.Vector2(r1, -w / 2 + 0.05), new THREE.Vector2(r1, w / 2 - 0.05), new THREE.Vector2(r1 - 0.006, w / 2 - 0.02),
    new THREE.Vector2(r1 - 0.03, w / 2), new THREE.Vector2(r0, w / 2 * 0.9),
  ], 32);
  tyre.rotateZ(Math.PI / 2);
  parts.push(painted(tyre, TYRE));
  for (const sx of [-1, 1]) {
    const dish = new THREE.CylinderGeometry(r0, r0 * 0.9, 0.03, 28).rotateZ(Math.PI / 2).translate(sx * (w / 2 - 0.035), 0, 0);
    parts.push(painted(dish, TRIM));
    for (let k = 0; k < 10; k++) {
      const a = (Math.floor(k / 2) / 5) * Math.PI * 2 + (k % 2 ? 0.17 : -0.17);
      const sp = new THREE.BoxGeometry(0.018, 0.17, 0.028).translate(0, 0.105, 0).rotateX(a).translate(sx * (w / 2 - 0.008), 0, 0);
      parts.push(painted(sp, S.rim));
    }
    parts.push(painted(new THREE.TorusGeometry(r0 - 0.008, 0.012, 6, 28).rotateY(Math.PI / 2).translate(sx * (w / 2 - 0.012), 0, 0), S.rim));
    parts.push(painted(new THREE.CylinderGeometry(0.042, 0.048, 0.03, 14).rotateZ(Math.PI / 2).translate(sx * (w / 2), 0, 0), S.rim));
    parts.push(painted(new THREE.CylinderGeometry(0.022, 0.022, 0.034, 10).rotateZ(Math.PI / 2).translate(sx * (w / 2 + 0.002), 0, 0), CHROME));
  }
  const geo = mergeGeometries(parts);
  return { geo, ink: outlineGeometry(new THREE.CylinderGeometry(r1, r1, w, 22).rotateZ(Math.PI / 2)) };
}

// ---------------------------------------------------------------------------
// The unit
// ---------------------------------------------------------------------------
const geoCache = new Map();

/**
 * Build an Indonesian police car (opts as buildPoliceJeep's; seed picks the
 * scheme: Sabhara's grey and yellow, Lalu Lintas's white and blue, in turn),
 * or with style 'th' a Thai one (silver and maroon, one in three the older coat).
 * Returns what a jeep model returns: the chase treats it as one (kind 'jeep').
 */
export function buildPoliceSedan(opts = {}) {
  const M = materials();
  const seed = opts.seed ?? 0;
  const thai = opts.style === 'th';
  const scheme = thai ? (seed % 3 === 1 ? 'sornor' : 'nakhon') : seed % 2 ? 'lantas' : 'sabhara';
  const S = SCHEMES[scheme];
  const key = `${scheme}:${opts.lite ? 1 : 0}`;
  if (!geoCache.has(key)) geoCache.set(key, sedanGeometry(scheme, opts.lite));
  const G = geoCache.get(key);
  const map = liveryTexture(scheme, opts.lite, opts.plate || PLATES[thai ? 'bangkok' : 'bandung'].jeep);
  const paint = withCityAO(paintMaterial(map));
  // (the cabin's inside is seen through the glass: the pillars and the roof from within too)
  paint.side = THREE.DoubleSide;
  const root = new THREE.Group();
  root.name = 'police-sedan';
  const body = new THREE.Group();
  body.position.y = 0.4;
  root.add(body);
  const shell = new THREE.Group();
  shell.position.y = -0.4;
  body.add(shell);
  const inks = [];
  const casters = [];
  const bodyMesh = new THREE.Mesh(G.body, paint);
  bodyMesh.castShadow = bodyMesh.receiveShadow = true;
  casters.push(bodyMesh);
  shell.add(bodyMesh);
  const ink = new THREE.Mesh(G.ink, M.ink);
  inks.push(ink);
  shell.add(ink);
  // the crew: the jeep's, in this force's uniform, sat lower (a saloon's seats)
  const crewRoot = new THREE.Group();
  crewRoot.position.y = CREW_DROP;
  shell.add(crewRoot);
  // (their feet on this floor, not a jeep's: a jeep's floor is lower than a saloon's sills)
  const crew = crewGeometry(S.uniform, FLOOR + 0.03 - CREW_DROP, 0.12);
  crewRoot.add(new THREE.Mesh(crew.driver, M.people));
  const passenger = new THREE.Mesh(crew.passenger, M.people);
  crewRoot.add(passenger);
  const glass = new THREE.Mesh(G.glass, M.glass);
  glass.renderOrder = 2;
  shell.add(glass);
  const panes = G.panes.map((geo) => {
    const m = new THREE.Mesh(geo, M.glass);
    m.renderOrder = 2;
    shell.add(m);
    return m;
  });
  // (the gunner's panes are lowered by the jeep's measure, from the crew's frame: they
  // live in the shell, so the drop is the same)
  const gunner = buildGunner(crewRoot, passenger, M, opts.lite, panes, S.uniform);
  inks.push(...gunner.inks);
  // the headlamps on the nose's corners: their housings lit by the day, the lenses by the lamps
  const headMat = new THREE.MeshToonMaterial({ map, emissiveMap: map, gradientMap: RAMP_HARD, alphaTest: 0.5 });
  headMat.emissive = M.head.emissive; // (the same colour: on with the street lights)
  headMat.emissiveIntensity = 0.85;
  headMat.polygonOffset = true;
  headMat.polygonOffsetFactor = -2;
  headMat.polygonOffsetUnits = -2;
  shell.add(new THREE.Mesh(G.head, headMat));
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.08, 0.05).multiplyScalar(1.6), map, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  shell.add(new THREE.Mesh(G.tail, tailMat));
  const halo = opts.lite ? null : opts.glowTexture;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const headGlows = lampGlows(shell, halo, 0xfff1d0, 0.55, 0.45, [V(0.66, 0.7, 2.2), V(-0.66, 0.7, 2.2)]);
  const tailGlows = lampGlows(shell, halo, 0xff2a1a, 0.3, 0.38, [V(0.7, 0.88, -2.25), V(-0.7, 0.88, -2.25)]);
  const bar = lightBar(shell, G.red, G.blue, opts.glowTexture, 1.3, null, barLens(), thai ? 'red' : 'blue');
  // wheels: the front pair steers
  const wheels = [];
  const steer = [];
  const rearWheels = [];
  for (const z of [ARCH_Z, -ARCH_Z]) {
    for (const sx of [1, -1]) {
      const hub = new THREE.Group();
      hub.position.set(sx * TRACK, WHEEL_R, z);
      const w = new THREE.Group();
      const m = new THREE.Mesh(G.wheel.geo, paint);
      if (!opts.lite) {
        m.castShadow = true;
        casters.push(m);
        const wi = new THREE.Mesh(G.wheel.ink, M.inkThin);
        inks.push(wi);
        w.add(wi);
      }
      w.add(m);
      hub.add(w);
      root.add(hub);
      wheels.push(w);
      if (z > 0) steer.push(hub);
      else rearWheels.push(hub);
    }
  }
  return {
    kind: 'jeep',
    style: thai ? 'th' : 'id',
    scheme,
    root,
    body,
    shell,
    gunner,
    wheels,
    steer,
    rearWheels,
    wheelR: WHEEL_R,
    bar,
    tailMat,
    tailGlows,
    headGlows,
    lens: paint.userData.lens,
    flash: paint.userData.flash,
    map,
    pool: roadPool(root, opts.poolMaterial, 12),
    blob: blobShadow(root, opts.shadowMaterial, 2.0, 4.7),
    exhaustPos: V(0.5, 0.3, TAIL + 0.06),
    detail: { inks, casters, halos: [...headGlows, ...tailGlows], level: 0 },
  };
}
