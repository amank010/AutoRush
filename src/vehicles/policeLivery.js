import { makeCanvas, canvasTexture, mulberry32 } from '../world/textures.js';

// The police's paint jobs, painted on a canvas when the game loads (no image
// files): panels, door seams, hinges, stripes, lettering, road dust and
// scuffs, the way the street photos in Police/ look. Two jeep liveries, the
// white one with its blue and red stripes and the navy one with its checked
// band, and the yellow motorbike. Generic on purpose: POLICE / पुलिस and the
// 112 helpline, with no real force's crest and no maker's badge.
//
// One atlas per jeep livery, every face projected straight onto it from the
// side, front, back or above (JEEP_MAP): reference size AW x AH, PM pixels
// to the metre.

export const AW = 2048;
export const AH = 1024;
const PM = 222;
const ZS = 2.3; // the side views cover z -ZS..ZS
const YS = 2; // … and y up to YS

/** Reference pixels of each view (x, y on the atlas). */
export const JEEP_MAP = {
  sideP: (z, y) => [(ZS - z) * PM, (YS - y) * PM], // the +x side, nose to the left
  sideN: (z, y) => [1024 + (z + ZS) * PM, (YS - y) * PM], // the -x side, nose to the right
  front: (x, y) => [(x + 0.99) * PM, 400 + (1.28 - y) * PM],
  rear: (x, y) => [440 + (0.99 - x) * PM, 400 + (2.02 - y) * PM],
  hood: (x, z) => [880 + (x + 0.9) * PM, 400 + (z - 0.85) * PM],
  roof: (x, z) => [1280 + (x + 0.9) * PM, 400 + (z + 2.1) * PM],
};
export const JEEP_DISC = { wheel: [1808, 528, 126], spare: [1808, 788, 126] }; // centre, radius
export const WHITE_PX = [2010, 440]; // plain white: for parts coloured by their vertices
export const BAR_FACE = [880, 700, 400, 60]; // the light bar's middle: x, y, w, h

/** Where the jeep's doors and windows are (shared with policeModel's panels). */
export const JEEP_WINDOWS = [
  // z at the bottom rear, bottom front, top front, top rear; y from BELT_Y to TOP_Y
  { z0: -1.86, z1: -1.16, z2: -1.16, z3: -1.86 }, // the back
  { z0: -1.02, z1: -0.2, z2: -0.2, z3: -1.02 }, // the rear door
  { z0: -0.04, z1: 0.74, z2: 0.42, z3: -0.04 }, // the front door, its top cut by the screen pillar
];
export const WIN_Y0 = 1.27;
export const WIN_Y1 = 1.76;
export const REAR_WIN = { x: 0.62, y0: 1.24, y1: 1.78 };
export const ARCH_Z = 1.34; // the axles
export const ARCH_Y = 0.37;
export const ARCH_R = 0.47;

/**
 * body, shade: paint and its darker tone; flare: wheel arches; bumper; rim;
 * stripes: 'bands' (khaki, blue, red) or 'check'. The rest is the lettering.
 */
export const LIVERIES = [
  {
    id: 'white',
    body: '#ddd7c9',
    shade: '#bdb6a5',
    flare: '#b4b1a9',
    bumper: '#d8d2c4',
    trim: '#c4c7cb',
    rim: '#4b4e54',
    seam: 'rgba(52, 44, 34, 0.62)',
    light: 'rgba(255, 255, 250, 0.6)',
    dust: '122, 104, 84',
    stripes: 'bands',
  },
  {
    id: 'navy',
    body: '#1d2b40',
    shade: '#142033',
    flare: '#12161c',
    bumper: '#191d24',
    trim: '#22262c',
    rim: '#2a2d33',
    seam: 'rgba(4, 7, 12, 0.85)',
    light: 'rgba(120, 140, 170, 0.28)',
    dust: '150, 138, 120',
    stripes: 'check',
  },
];

const BLUE = '#1b4cbc';
const RED = '#d4232b';
const KHAKI = '#a9966b';
const LATIN = 'Arial, Helvetica, sans-serif';
const HINDI = '"Baloo 2", sans-serif';

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Road dust: a film rising from the bottom, thick round the wheels; a few scuffs and chips. */
function dust(ctx, x, y, w, h, rgb, rnd, amount = 1) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, `rgba(${rgb}, 0)`);
  g.addColorStop(0.55, `rgba(${rgb}, ${0.06 * amount})`);
  g.addColorStop(1, `rgba(${rgb}, ${0.5 * amount})`);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  for (let i = 0; i < 150 * amount; i++) {
    const a = 0.03 + rnd() * 0.08;
    ctx.fillStyle = `rgba(${rgb}, ${a})`;
    const r = 1 + rnd() * 5;
    ctx.fillRect(x + rnd() * w, y + h * rnd() ** 0.6, r * (1 + rnd() * 2), r * 0.6);
  }
  for (let i = 0; i < 14 * amount; i++) {
    const x0 = x + rnd() * w;
    const y0 = y + h * (0.3 + rnd() * 0.7);
    ctx.strokeStyle = `rgba(20, 16, 12, ${0.1 + rnd() * 0.25})`;
    ctx.lineWidth = 0.6 + rnd() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + (rnd() - 0.5) * 50, y0 + (rnd() - 0.5) * 12);
    ctx.stroke();
  }
}

/** A flat sticker's worth of letters, slightly weathered with a dark edge. */
function letters(ctx, text, x, y, font, fill, stroke = null, w = 0) {
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (stroke) {
    ctx.lineWidth = w;
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** The faded blue and silver-white check band of the navy jeeps. */
function checkBand(ctx, x, y, w, h, rnd, cell = 13) {
  ctx.fillStyle = '#d7dadd';
  ctx.fillRect(x, y, w, h);
  for (let i = 0; i * cell < w; i++) {
    for (let j = 0; j * cell < h; j++) {
      if ((i + j) % 2) continue;
      ctx.fillStyle = `rgba(86, 136, 190, ${0.42 + rnd() * 0.42})`;
      ctx.fillRect(x + i * cell, y + j * cell, Math.min(cell, w - i * cell), Math.min(cell, h - j * cell));
    }
  }
  // peeling and sun-bleached
  for (let k = 0; k < w / 16; k++) {
    ctx.fillStyle = `rgba(232, 228, 216, ${rnd() * 0.55})`;
    ctx.fillRect(x + rnd() * w, y + rnd() * h, 6 + rnd() * 30, 3 + rnd() * 10);
  }
}

/** A plain shield (no crest), on the navy jeeps' front wings. */
function shield(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x - s, y - s * 0.86);
  ctx.quadraticCurveTo(x - s * 0.5, y - s * 1.0, x - s * 0.34, y - s * 1.12);
  ctx.quadraticCurveTo(x, y - s * 1.2, x + s * 0.34, y - s * 1.12);
  ctx.quadraticCurveTo(x + s * 0.5, y - s * 1.0, x + s, y - s * 0.86);
  ctx.quadraticCurveTo(x + s * 1.02, y + s * 0.42, x, y + s * 1.2);
  ctx.quadraticCurveTo(x - s * 1.02, y + s * 0.42, x - s, y - s * 0.86);
  ctx.closePath();
  ctx.fillStyle = '#d9d9d3';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function paintSide(ctx, L, flip, rnd) {
  const X = (z) => (flip ? 1024 + (z + ZS) * PM : (ZS - z) * PM);
  const Y = (y) => (YS - y) * PM;
  const rx0 = flip ? 1024 : 0;
  ctx.save();
  ctx.beginPath();
  ctx.rect(rx0, 0, 1024, 400);
  ctx.clip();
  // the paint, a little lighter along the shoulder than down by the sill
  const g = ctx.createLinearGradient(0, 0, 0, 400);
  g.addColorStop(0, L.body);
  g.addColorStop(0.75, L.body);
  g.addColorStop(1, L.shade);
  ctx.fillStyle = g;
  ctx.fillRect(rx0, 0, 1024, 400);
  const rect = (z0, z1, y0, y1, col) => {
    const a = X(z0);
    const b = X(z1);
    ctx.fillStyle = col;
    ctx.fillRect(Math.min(a, b), Y(y1), Math.abs(b - a), Y(y0) - Y(y1));
  };
  // ---- the stripes
  if (L.stripes === 'bands') {
    const front = 1.72; // (they run out to the headlamp)
    rect(-2.05, front, 0.74, 0.88, RED);
    rect(-2.05, front, 0.88, 1.0, BLUE);
    rect(-2.05, 0.88, 1.0, 1.16, KHAKI);
    // lettering on the bands: POLICE and 112 on the front door, पुलिस and DIAL behind
    letters(ctx, 'POLICE', X(0.4), Y(1.075), `700 31px ${LATIN}`, '#f5f1e6');
    letters(ctx, '112', X(0.4), Y(0.81), `800 28px ${LATIN}`, '#fbf8ef');
    letters(ctx, 'पुलिस', X(-0.62), Y(1.07), `800 32px ${HINDI}`, '#f5f1e6');
    letters(ctx, 'DIAL 112', X(-0.62), Y(0.81), `800 25px ${LATIN}`, '#fbf8ef');
    // worn through at the edges, as old stickers are
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(233, 226, 208, ${0.2 + rnd() * 0.6})`;
      const z = -2 + rnd() * 3.7;
      ctx.fillRect(X(z), Y(0.74 + rnd() * 0.42), 1 + rnd() * 9, 1 + rnd() * 3);
    }
  } else {
    // the band under the windows, the rub strips, big red POLICE
    const a = X(-1.98);
    const b = X(0.88);
    checkBand(ctx, Math.min(a, b), Y(1.2), Math.abs(b - a), Y(1.02) - Y(1.2), rnd);
    rect(-2.0, 1.96, 0.97, 1.02, '#0f141b');
    rect(-2.0, 1.96, 1.02, 1.03, 'rgba(120, 130, 150, 0.45)');
    letters(ctx, 'POLICE', X(0.38), Y(0.76), `900 44px ${LATIN}`, '#e8392c');
    letters(ctx, 'DIAL', X(-0.62), Y(0.87), `800 28px ${LATIN}`, '#e9e8e2');
    letters(ctx, '112', X(-0.62), Y(0.73), `800 28px ${LATIN}`, '#e9e8e2');
    letters(ctx, 'पुलिस', X(-1.6), Y(0.86), `800 30px ${HINDI}`, '#d8392e');
    shield(ctx, X(1.14), Y(0.84), 21);
    // the indicator repeater on the wing
    rect(0.98, 1.06, 0.99, 1.015, '#e8891c');
  }
  // ---- the seams: door shuts, the wing, a light edge beside each dark one
  const seam = (z0, y0, z1, y1) => {
    ctx.strokeStyle = L.seam;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(X(z0), Y(y0));
    ctx.lineTo(X(z1), Y(y1));
    ctx.stroke();
    ctx.strokeStyle = L.light;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(X(z0) + 1.5, Y(y0) + 1.2);
    ctx.lineTo(X(z1) + 1.5, Y(y1) + 1.2);
    ctx.stroke();
  };
  for (const [z0, z1] of [[-0.12, 0.9], [-1.14, -0.12]]) {
    seam(z0, 0.52, z0, 1.84);
    seam(z1, 0.52, z1, z1 > 0.5 ? 1.22 : 1.84);
    seam(z0, 0.52, z1, 0.52);
  }
  seam(0.9, 1.22, 0.52, 1.84); // (up the screen pillar)
  seam(-2.0, 1.22, 0.9, 1.22); // the waist
  seam(-2.0, 1.83, 0.5, 1.83); // the rain gutter
  seam(1.95, 1.1, 0.9, 1.19); // the bonnet's edge
  // ---- door handles and the big bolted-on hinges of these jeeps
  for (const z of [0.08, -0.94]) {
    ctx.fillStyle = '#16181c';
    rrect(ctx, X(z) - 16, Y(1.16), 32, 12, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(190, 195, 205, 0.55)';
    ctx.fillRect(X(z) - 13, Y(1.16) + 2, 26, 2);
  }
  for (const z of [0.9, -0.12]) {
    for (const y of [1.08, 0.72]) {
      ctx.fillStyle = L.stripes === 'bands' ? '#ded7c7' : '#10151d';
      rrect(ctx, X(z) - 15, Y(y) - 11, 30, 22, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
  // the filler cap and the vent behind the last door
  ctx.fillStyle = L.shade;
  ctx.beginPath();
  ctx.arc(X(-1.72), Y(0.66), 11, 0, 7);
  ctx.fill();
  ctx.strokeStyle = L.seam;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#14161a';
  rrect(ctx, X(-1.62) - 17, Y(1.19), 34, 13, 2);
  ctx.fill();
  // ---- black rubber round the glass (the openings are in the mesh)
  ctx.fillStyle = '#0d0f12';
  for (const w of JEEP_WINDOWS) {
    const m = 0.035;
    ctx.beginPath();
    ctx.moveTo(X(w.z0 - m), Y(WIN_Y0 - m));
    ctx.lineTo(X(w.z1 + m), Y(WIN_Y0 - m));
    ctx.lineTo(X(w.z2 + m), Y(WIN_Y1 + m));
    ctx.lineTo(X(w.z3 - m), Y(WIN_Y1 + m));
    ctx.closePath();
    ctx.fill();
  }
  // ---- dust from the wheels, thickest behind each arch
  dust(ctx, rx0, Y(1.14), 1024, 400 - Y(1.14), L.dust, rnd, L.stripes === 'bands' ? 0.7 : 1);
  for (const c of [ARCH_Z, -ARCH_Z]) {
    const gr = ctx.createRadialGradient(X(c - 0.2), Y(0.5), 10, X(c - 0.2), Y(0.5), 150);
    gr.addColorStop(0, `rgba(${L.dust}, 0.42)`);
    gr.addColorStop(1, `rgba(${L.dust}, 0)`);
    ctx.fillStyle = gr;
    ctx.fillRect(rx0, 0, 1024, 400);
  }
  ctx.restore();
}

function paintFront(ctx, L, rnd) {
  const X = (x) => JEEP_MAP.front(x, 0)[0];
  const Y = (y) => JEEP_MAP.front(0, y)[1];
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 400, 440, 240);
  ctx.clip();
  ctx.fillStyle = L.body;
  ctx.fillRect(0, 400, 440, 240);
  // the bumper
  ctx.fillStyle = L.bumper;
  ctx.fillRect(0, Y(0.8), 440, Y(0.2) - Y(0.8));
  // the grille's dark mouth
  ctx.fillStyle = '#07090c';
  rrect(ctx, X(-0.44), Y(1.08), (0.88) * PM, 0.3 * PM, 8);
  ctx.fill();
  // headlamps: a chrome bowl, a lens, a bright round reflector
  for (const s of [-1, 1]) {
    const cx = X(s * 0.63);
    const cy = Y(0.95);
    ctx.fillStyle = '#23262b';
    rrect(ctx, cx - 40, cy - 25, 80, 50, 12);
    ctx.fill();
    const lg = ctx.createLinearGradient(0, cy - 22, 0, cy + 22);
    lg.addColorStop(0, '#e6edf2');
    lg.addColorStop(0.5, '#a9b4bd');
    lg.addColorStop(1, '#dfe6ea');
    ctx.fillStyle = lg;
    rrect(ctx, cx - 36, cy - 21, 72, 42, 10);
    ctx.fill();
    const rg = ctx.createRadialGradient(cx - s * 6, cy, 2, cx - s * 6, cy, 19);
    rg.addColorStop(0, '#ffffff');
    rg.addColorStop(0.45, '#c6d0d8');
    rg.addColorStop(1, '#5e6871');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx - s * 6, cy, 19, 0, 7);
    ctx.fill();
    // the indicator at the outer end
    ctx.fillStyle = '#e8891c';
    ctx.fillRect(cx + (s > 0 ? 22 : -34), cy - 7, 12, 14);
    // the fog lamp, low on the bumper
    const fy = Y(0.6);
    ctx.fillStyle = '#17191d';
    rrect(ctx, X(s * 0.68) - 28, fy - 15, 56, 30, 7);
    ctx.fill();
    ctx.fillStyle = '#3e454c';
    ctx.beginPath();
    ctx.arc(X(s * 0.68), fy, 11, 0, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.beginPath();
    ctx.arc(X(s * 0.68) - 3, fy - 3, 3.5, 0, 7);
    ctx.fill();
  }
  // lower air dam, 112 on the corner (the number plate goes on last: jeepPlates)
  ctx.fillStyle = '#121418';
  rrect(ctx, X(-0.4), Y(0.5), 0.8 * PM, 0.08 * PM, 3);
  ctx.fill();
  if (L.stripes === 'bands') {
    letters(ctx, '112', X(0.44), Y(0.54), `800 19px ${LATIN}`, RED);
    letters(ctx, 'DIAL', X(-0.44), Y(0.54), `800 15px ${LATIN}`, RED);
  }
  dust(ctx, 0, Y(0.9), 440, Y(0.2) - Y(0.9), L.dust, rnd, 0.6);
  ctx.restore();
}

function paintRear(ctx, L, rnd) {
  const X = (x) => JEEP_MAP.rear(x, 0)[0];
  const Y = (y) => JEEP_MAP.rear(0, y)[1];
  ctx.save();
  ctx.beginPath();
  ctx.rect(440, 400, 440, 420);
  ctx.clip();
  ctx.fillStyle = L.body;
  ctx.fillRect(440, 400, 440, 420);
  // the stripes carry round the tail
  if (L.stripes === 'bands') {
    ctx.fillStyle = RED;
    ctx.fillRect(440, Y(0.88), 440, 0.14 * PM);
    ctx.fillStyle = BLUE;
    ctx.fillRect(440, Y(1.0), 440, 0.12 * PM);
    ctx.fillStyle = KHAKI;
    ctx.fillRect(440, Y(1.16), 440, 0.16 * PM);
  } else {
    checkBand(ctx, 440, Y(1.2), 440, 0.18 * PM, rnd);
    ctx.fillStyle = '#0f141b';
    ctx.fillRect(440, Y(1.02), 440, 0.05 * PM);
    letters(ctx, 'DIAL 112', X(0.42), Y(0.86), `800 22px ${LATIN}`, '#e9e8e2');
    letters(ctx, 'पुलिस', X(-0.42), Y(0.86), `800 26px ${HINDI}`, '#d8392e');
  }
  // the door's seam, the handle, the rubber round the glass
  ctx.strokeStyle = L.seam;
  ctx.lineWidth = 2.2;
  ctx.strokeRect(X(0.72), Y(1.82), 1.44 * PM, 1.32 * PM);
  ctx.fillStyle = '#121418';
  rrect(ctx, X(0.2), Y(1.18), 0.4 * PM, 0.06 * PM, 3);
  ctx.fill();
  ctx.fillStyle = '#0d0f12';
  rrect(ctx, X(REAR_WIN.x + 0.035), Y(REAR_WIN.y1 + 0.035), (REAR_WIN.x + 0.035) * 2 * PM, (REAR_WIN.y1 - REAR_WIN.y0 + 0.07) * PM, 12);
  ctx.fill();
  // tall tail lamps at the corners
  for (const s of [-1, 1]) {
    const x = X(s * 0.8);
    ctx.fillStyle = '#16181b';
    rrect(ctx, x - 20, Y(1.26), 40, 0.42 * PM, 4);
    ctx.fill();
    ctx.fillStyle = '#c4141a';
    ctx.fillRect(x - 16, Y(1.23), 32, 0.2 * PM);
    ctx.fillStyle = '#e8821c';
    ctx.fillRect(x - 16, Y(1.0), 32, 0.08 * PM);
    ctx.fillStyle = '#e8e8e2';
    ctx.fillRect(x - 16, Y(0.9), 32, 0.04 * PM);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(x - 13, Y(1.22), 6, 0.3 * PM);
  }
  // the bumper: a body-coloured bar with a POLICE sticker and the plate
  ctx.fillStyle = L.bumper;
  ctx.fillRect(440, Y(0.72), 440, 0.6 * PM);
  ctx.fillStyle = '#efefe9';
  rrect(ctx, X(0.82), Y(0.68), 0.6 * PM, 0.14 * PM, 3);
  ctx.fill();
  letters(ctx, 'POLICE', X(0.52), Y(0.61), `800 22px ${LATIN}`, BLUE);
  dust(ctx, 440, Y(1.3), 440, Y(0.2) - Y(1.3), L.dust, rnd, 1);
  ctx.restore();
}

function paintHood(ctx, L, rnd) {
  const X = (x) => JEEP_MAP.hood(x, 0)[0];
  const Y = (z) => JEEP_MAP.hood(0, z)[1];
  ctx.save();
  ctx.beginPath();
  ctx.rect(880, 400, 400, 290);
  ctx.clip();
  ctx.fillStyle = L.body;
  ctx.fillRect(880, 400, 400, 290);
  // the bonnet's two raised creases and its shut line
  for (const s of [-1, 1]) {
    const g = ctx.createLinearGradient(X(s * 0.72), 0, X(s * 0.5), 0);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.13)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(X(s * 0.72), X(s * 0.5)), 400, Math.abs(X(s * 0.72) - X(s * 0.5)), 290);
  }
  ctx.strokeStyle = L.seam;
  ctx.lineWidth = 2;
  ctx.strokeRect(X(-0.8), Y(1.0), 1.6 * PM, 1.08 * PM);
  if (L.stripes === 'bands') {
    letters(ctx, '112', X(0), Y(1.52), `900 96px ${LATIN}`, RED);
    // a plain round emblem, split red and blue (no real crest)
    const cx = X(0);
    const cy = Y(1.14);
    ctx.fillStyle = BLUE;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, 7);
    ctx.fill();
    ctx.fillStyle = RED;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, Math.PI * 0.9, Math.PI * 1.9);
    ctx.fill();
    ctx.strokeStyle = '#f5f1e6';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 15, 0, 7);
    ctx.stroke();
  } else {
    const a = X(-0.86);
    checkBand(ctx, a, Y(1.98), 1.72 * PM, 0.22 * PM, rnd, 14);
    letters(ctx, 'पुलिस', X(0), Y(1.42), `800 72px ${HINDI}`, 'rgba(216, 216, 208, 0.82)');
  }
  // wiper rest and the washer jets
  ctx.fillStyle = '#121418';
  for (const s of [-0.3, 0.3]) {
    ctx.beginPath();
    ctx.arc(X(s), Y(0.97), 3.5, 0, 7);
    ctx.fill();
  }
  dust(ctx, 880, 400, 400, 290, L.dust, rnd, 0.55);
  ctx.restore();
}

function paintRoof(ctx, L, rnd) {
  const X = (x) => JEEP_MAP.roof(x, 0)[0];
  const Y = (z) => JEEP_MAP.roof(0, z)[1];
  ctx.save();
  ctx.beginPath();
  ctx.rect(1280, 400, 400, 600);
  ctx.clip();
  ctx.fillStyle = L.body;
  ctx.fillRect(1280, 400, 400, 600);
  // the long pressed ribs
  for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) {
    const g = ctx.createLinearGradient(X(x) - 9, 0, X(x) + 9, 0);
    g.addColorStop(0, 'rgba(0, 0, 0, 0)');
    g.addColorStop(0.45, 'rgba(0, 0, 0, 0.16)');
    g.addColorStop(0.55, L.light);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(X(x) - 9, Y(-1.95), 18, 2.3 * PM);
  }
  // the stickers across the front of the roof: red and blue, POLICE | पुलिस
  const stickerZ = 0.32;
  for (const s of [-1, 1]) {
    const x0 = X(s > 0 ? 0.05 : -0.67);
    const w = 0.62 * PM;
    const y0 = Y(stickerZ);
    const h = 0.17 * PM;
    if (L.stripes === 'bands') {
      ctx.fillStyle = BLUE;
      ctx.fillRect(x0, y0, w, h);
      ctx.fillStyle = RED;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + w, y0);
      ctx.lineTo(x0, y0 + h * 1.0);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(x0, y0, w * 0.35, h * 0.55);
    } else {
      ctx.fillStyle = '#c9ccca';
      ctx.fillRect(x0, y0, w, h);
    }
    const cx = x0 + w / 2;
    if (s > 0) letters(ctx, 'POLICE', cx, y0 + h / 2 + 1, `800 28px ${LATIN}`, L.stripes === 'bands' ? '#ffffff' : '#10151d');
    else letters(ctx, 'पुलिस', cx, y0 + h / 2, `800 29px ${HINDI}`, L.stripes === 'bands' ? '#ffffff' : '#10151d');
  }
  // the light bar's two straps
  ctx.strokeStyle = 'rgba(30, 30, 34, 0.45)';
  ctx.lineWidth = 7;
  for (const z of [-0.42, 0.02]) {
    ctx.beginPath();
    ctx.moveTo(X(-0.9), Y(z));
    ctx.lineTo(X(0.9), Y(z));
    ctx.stroke();
  }
  dust(ctx, 1280, 400, 400, 600, L.dust, rnd, 0.5);
  ctx.restore();
}

/** A steel wheel: tyre sidewall, dusty rim, its bolts and vents. */
function paintWheel(ctx, L, rnd) {
  const [cx, cy, R] = JEEP_DISC.wheel;
  ctx.save();
  ctx.fillStyle = '#17181c';
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(95, 95, 100, 0.6)';
  for (const [r, w] of [[0.94, 1.5], [0.84, 3], [0.76, 1.5]]) {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(cx, cy, R * r, 0, 7);
    ctx.stroke();
  }
  // the sidewall's moulded lettering, as a broken ring
  ctx.strokeStyle = 'rgba(120, 120, 122, 0.45)';
  ctx.lineWidth = 6;
  ctx.setLineDash([11, 4]);
  for (const a of [0.2, 3.3]) {
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.89, a, a + 1.7);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const g = ctx.createRadialGradient(cx - 12, cy - 12, 8, cx, cy, R * 0.68);
  g.addColorStop(0, L.rim);
  g.addColorStop(0.7, L.rim);
  g.addColorStop(1, '#0e0f12');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.68, 0, 7);
  ctx.fill();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + 0.2;
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * R * 0.5, cy + Math.sin(a) * R * 0.5, 9, 5, a, 0, 7);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.33, 0, 7);
  ctx.fill();
  ctx.fillStyle = L.rim;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.3, 0, 7);
  ctx.fill();
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    ctx.fillStyle = '#c5c8cc';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * R * 0.2, cy + Math.sin(a) * R * 0.2, 5, 0, 7);
    ctx.fill();
  }
  ctx.fillStyle = '#34373c';
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.11, 0, 7);
  ctx.fill();
  dust(ctx, cx - R, cy - R * 0.2, R * 2, R * 1.2, L.dust, rnd, 0.14);
  ctx.restore();
}

/** The spare wheel's hard cover on the tail door. */
function paintSpare(ctx, L, rnd) {
  const [cx, cy, R] = JEEP_DISC.spare;
  ctx.save();
  const g = ctx.createRadialGradient(cx - 30, cy - 40, 10, cx, cy, R);
  g.addColorStop(0, L.body);
  g.addColorStop(0.85, L.body);
  g.addColorStop(1, L.shade);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, 7);
  ctx.fill();
  ctx.strokeStyle = L.seam;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.9, 0, 7);
  ctx.stroke();
  letters(ctx, 'POLICE', cx, cy, `800 40px ${LATIN}`, L.stripes === 'bands' ? '#1b2f70' : '#e8392c');
  dust(ctx, cx - R, cy, R * 2, R, L.dust, rnd, 0.5);
  ctx.restore();
}

/** The light bar's middle: brushed aluminium with the siren's speaker slots. */
function paintBar(ctx) {
  const [x, y, w, h] = BAR_FACE;
  ctx.save();
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#d9dcdf');
  g.addColorStop(0.5, '#a4a8ad');
  g.addColorStop(1, '#7c8086');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#26282c';
  for (let i = 0; i < 26; i++) {
    for (let j = 0; j < 4; j++) ctx.fillRect(x + w * 0.2 + i * (w * 0.6) / 26, y + 10 + j * 10, 8, 5);
  }
  ctx.restore();
}

/**
 * The registration plates, by the city the race is in: Delhi Police's DL
 * series, Gurugram's Haryana HR 26, Mumbai Police's MH 01, Bengaluru's KA 01, Manali's HP 58. (A city change repaints just the plates:
 * repaintJeepPlates, repaintBikePlate.)
 */
export const PLATES = {
  delhi: { jeep: 'DL 1C PC 112', bike: 'DL 1S PC 112' },
  mumbai: { jeep: 'MH 01 PC 100', bike: 'MH 01 PS 100' },
  // (Bengaluru City Police: Karnataka's KA 01, the government's G series)
  bengaluru: { jeep: 'KA 01 G 1537', bike: 'KA 01 G 2011' },
  // (Himachal Pradesh: HP 58 is Manali's own registration office; the series is made up)
  manali: { jeep: 'HP 58 P 0112', bike: 'HP 58 P 0100' },
  gurugram: { jeep: 'HR 26 PC 112', bike: 'HR 26 PS 112' },
  // (Indonesia's police: a number and the force's Roman numeral; Bandung's in West Java)
  bandung: { jeep: '11955-IX', bike: '11953-IX' },
  // (Thailand's police: five white numbers on maroon; these are made up)
  bangkok: { jeep: '21470', bike: '19083' },
};
const platesOf = (city) => PLATES[city] || PLATES.gurugram;

/** A plate: yellow (the jeeps') or white, its number squeezed to fit if need be. */
function plate(ctx, x, y, w, h, text, font, { fill, ring = 0, bed = null }) {
  if (bed) {
    // (what it is screwed to, under it: a repaint leaves nothing of the old one round its edge)
    ctx.fillStyle = bed;
    ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  }
  ctx.fillStyle = fill;
  rrect(ctx, x, y, w, h, 3);
  ctx.fill();
  if (ring) {
    ctx.strokeStyle = '#1b1b1b';
    ctx.lineWidth = ring;
    ctx.stroke();
  }
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#14130f';
  ctx.fillText(text, x + w / 2, y + h / 2 + 1, w - 10);
}

/** The jeep's plates, front and back: painted last, over the dust. */
function jeepPlates(ctx, L, city) {
  const text = platesOf(city).jeep;
  const F = (x, y) => JEEP_MAP.front(x, y);
  const [fx, fy] = F(-0.29, 0.68);
  plate(ctx, fx, fy, 0.58 * PM, 0.15 * PM, text, `800 22px ${LATIN}`, { fill: '#efc832', ring: 2, bed: L.bumper });
  // (the back view is mirrored: the plate's left edge is at x -0.18, its right at -0.8)
  const [rx, ry] = JEEP_MAP.rear(-0.18, 0.68);
  plate(ctx, rx, ry, 0.62 * PM, 0.14 * PM, text, `800 16px ${LATIN}`, { fill: '#efc832', bed: L.bumper });
}

/** A jeep livery's plates for another city, on the texture already painted. */
export function repaintJeepPlates(texture, L, city) {
  const c = texture.image;
  const ctx = c.getContext('2d');
  const S = c.width / AW;
  ctx.setTransform(S, 0, 0, S, 0, 0);
  jeepPlates(ctx, L, city);
  texture.needsUpdate = true;
}

/** Paint one jeep livery. lite: half the pixels (a phone's small screen doesn't miss them). city: for the plates. */
export function jeepTexture(L, lite = false, city = 'gurugram') {
  const S = lite ? 0.5 : 1;
  const c = makeCanvas(AW * S, AH * S);
  const ctx = c.getContext('2d');
  ctx.scale(S, S);
  const rnd = mulberry32(L.id === 'white' ? 1122 : 2211);
  ctx.fillStyle = L.body;
  ctx.fillRect(0, 0, AW, AH);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(WHITE_PX[0] - 30, WHITE_PX[1] - 30, 60, 60);
  paintSide(ctx, L, false, rnd);
  paintSide(ctx, L, true, rnd);
  paintFront(ctx, L, rnd);
  paintRear(ctx, L, rnd);
  paintHood(ctx, L, rnd);
  paintRoof(ctx, L, rnd);
  paintWheel(ctx, L, rnd);
  paintSpare(ctx, L, rnd);
  paintBar(ctx);
  jeepPlates(ctx, L, city);
  return canvasTexture(c, { repeat: false, aniso: lite ? 4 : 8 });
}

/** The light bar's lenses: rows of bright LED modules, dark between them. u along the bar, v up it. */
export function lensTexture() {
  const c = makeCanvas(128, 32);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6a6a6a';
  ctx.fillRect(0, 0, 128, 32);
  const N = 6;
  for (let k = 0; k < N; k++) {
    const x = ((k + 0.5) / N) * 128;
    const g = ctx.createRadialGradient(x, 16, 0.5, x, 16, 11);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.5, '#e4e4e4');
    g.addColorStop(1, 'rgba(160, 160, 160, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 11, 3, 22, 26);
  }
  return canvasTexture(c, { repeat: false, aniso: 4 });
}

// ---------------------------------------------------------------------------
// The motorbike: Delhi Police yellow
// ---------------------------------------------------------------------------
export const BW = 1024;
export const BH = 512;
const BM = 400; // pixels to the metre
export const BIKE_MAP = {
  tankP: (z, y) => [200 + (0.25 - z) * BM, 100 + (0.84 - y) * BM], // the +x side, nose to the left
  tankN: (z, y) => [600 + (z - 0.25) * BM, 100 + (0.84 - y) * BM],
  boxP: (z, y) => [900 + (-0.22 - z) * BM, 80 + (0.72 - y) * BM],
  boxN: (z, y) => [900 + (z + 0.22) * BM, 240 + (0.72 - y) * BM],
};
export const BIKE_SEAT = [0, 210, 400, 120]; // ribbed seat: x, y, w, h
export const BIKE_WHITE = [720, 240];
export const BIKE_PLATE = [420, 216, 240, 60];

/** The bike's plate (white, black ring) for the city. */
function bikePlate(ctx, city) {
  const [px, py, pw, ph] = BIKE_PLATE;
  const thai = city === 'bangkok';
  ctx.fillStyle = thai ? '#6f1b28' : '#f2f1ea';
  ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = thai ? '#e9e4dc' : '#1b1b1b';
  ctx.lineWidth = 3;
  ctx.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
  ctx.font = `800 28px ${LATIN}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = thai ? '#f4f1ea' : '#14130f';
  if (thai) ctx.font = `800 40px ${LATIN}`;
  ctx.fillText(platesOf(city).bike, px + pw / 2, py + ph / 2 + 1, pw - 16);
}

/** The bike's plate for another city, on the texture already painted. */
export function repaintBikePlate(texture, city) {
  const c = texture.image;
  const ctx = c.getContext('2d');
  const S = c.width / BW;
  ctx.setTransform(S, 0, 0, S, 0, 0);
  bikePlate(ctx, city);
  texture.needsUpdate = true;
}

export function bikeTexture(lite = false, city = 'gurugram', style = 'in') {
  const S = lite ? 0.5 : 1;
  const c = makeCanvas(BW * S, BH * S);
  const ctx = c.getContext('2d');
  ctx.scale(S, S);
  const rnd = mulberry32(1035);
  // (style 'id': Indonesia's traffic police, white with a blue lower edge, POLISI in blue, 110)
  // (style 'th': Bangkok's traffic police, white with a sky blue lower edge, POLICE in navy, 191)
  const th = style === 'th';
  const id = style === 'id' || th;
  const NAVY = th ? '#1d3a86' : '#1f3f9a';
  ctx.fillStyle = id ? '#eef1f4' : '#f2b619';
  ctx.fillRect(0, 0, BW, BH);
  // the tank's two sides: deep glossy yellow, a dark lower edge, a white glint, POLICE in red
  for (const [x0, flip] of [[0, false], [400, true]]) {
    const g = ctx.createLinearGradient(0, 0, 0, 200);
    g.addColorStop(0, id ? '#ffffff' : '#ffd23c');
    g.addColorStop(0.55, id ? '#e6ebf0' : '#f4b414');
    g.addColorStop(1, th ? '#58b2e2' : id ? NAVY : '#b97c08');
    ctx.fillStyle = g;
    ctx.fillRect(x0, 0, 400, 200);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.beginPath();
    ctx.ellipse(x0 + 200, 44, 120, 11, 0, 0, 7);
    ctx.fill();
    letters(ctx, id && !th ? 'POLISI' : 'POLICE', x0 + 200, 112, `900 56px ${LATIN}`, id ? NAVY : '#c8161d', 'rgba(255, 245, 210, 0.6)', 3);
    // the pinstripe under it
    ctx.strokeStyle = 'rgba(70, 40, 0, 0.6)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x0 + 40, 160);
    ctx.quadraticCurveTo(x0 + 200, flip ? 178 : 178, x0 + 360, 160);
    ctx.stroke();
  }
  // the tool boxes: yellow, a little dusty, a chrome catch
  for (const y0 of [0, 160]) {
    ctx.fillStyle = id ? '#f2f4f6' : '#e9a913';
    ctx.fillRect(800, y0, 224, 160);
    ctx.fillStyle = id ? NAVY : '#d7dce0';
    ctx.fillRect(885, y0 + 66, 30, 12);
    letters(ctx, th ? '191' : id ? '110' : '112', 900, y0 + 110, `800 28px ${LATIN}`, id ? NAVY : '#c8161d');
  }
  // the seat: black ribbed vinyl
  const [sx, sy, sw, sh] = BIKE_SEAT;
  ctx.fillStyle = '#17181b';
  ctx.fillRect(sx, sy, sw, sh);
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = i % 2 ? '#25262b' : '#0d0e10';
    ctx.fillRect(sx + (i * sw) / 26, sy, sw / 26, sh);
  }
  // plain white, and the plate
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(BIKE_WHITE[0] - 16, BIKE_WHITE[1] - 16, 32, 32);
  bikePlate(ctx, city);
  dust(ctx, 800, 0, 224, 320, '130, 110, 85', rnd, 0.5);
  return canvasTexture(c, { repeat: false, aniso: lite ? 4 : 8 });
}
