import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Tiny seeded RNG so the city looks the same every time it loads.
// ---------------------------------------------------------------------------
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function canvasTexture(canvas, { repeat = true, srgb = true, aniso = 8, mips = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = mips;
  if (!mips) t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Soft painterly blotches: many low-alpha radial gradients. */
function blotches(ctx, w, h, rnd, colors, count, rMin, rMax, alpha) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = rMin + rnd() * (rMax - rMin);
    const col = colors[Math.floor(rnd() * colors.length)];
    // draw with wrap-around so tiles stay seamless
    for (const ox of [-w, 0, w]) {
      for (const oy of [-h, 0, h]) {
        const cx = x + ox;
        const cy = y + oy;
        if (cx + r < 0 || cx - r > w || cy + r < 0 || cy - r > h) continue;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, col.replace('ALPHA', alpha));
        g.addColorStop(1, col.replace('ALPHA', 0));
        ctx.fillStyle = g;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    }
  }
}

function speckle(ctx, w, h, rnd, colors, count, sMin, sMax) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    const s = sMin + rnd() * (sMax - sMin);
    ctx.fillRect(rnd() * w, rnd() * h, s, s);
  }
}

/** Short brush strokes along a direction — gives the "painted" feel. */
function strokes(ctx, w, h, rnd, colors, count, len, width, angle = 0, jitter = 0.4) {
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const a = angle + (rnd() - 0.5) * jitter;
    const l = len * (0.5 + rnd());
    ctx.strokeStyle = colors[Math.floor(rnd() * colors.length)];
    ctx.lineWidth = width * (0.5 + rnd());
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
}

// ---------------------------------------------------------------------------
// Road surfaces. u spans the carriageway's width (14 m on a standard road),
// v runs along it.
// ---------------------------------------------------------------------------
export const ROAD_TEX_LENGTH = 18; // metres of road per texture repeat
/** Lanes painted on a carriageway this wide (3 on a standard 14 m road, 4 on a wide one). */
export const laneCount = (width, lanes = 0) => lanes || Math.max(2, Math.round(width / 4.4));

/** (smooth: a main road kept up, machine-laid, as Gurugram's are: fine grey stone, the paver's joints, a sealed crack or two; fine: twice the pixels) */
export function roadTexture({ lanes = true, worn = false, seed = 1, width = 14, count = 0, medianLine = true, edges = true, smooth = false, fine = false } = {}) {
  const W = fine ? 1024 : 512;
  const H = fine ? 2048 : 1024;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed);
  const pxPerM = W / width;
  const half = width / 2;
  const nLanes = laneCount(width, count);
  const laneW = width / nLanes;

  ctx.fillStyle = worn ? '#4a4852' : '#3d4052';
  ctx.fillRect(0, 0, W, H);
  if (smooth) {
    const q = W / 512;
    // (soft and broad: nothing in it the eye can pick out again 18 m on)
    blotches(ctx, W, H, rnd, ['rgba(40,42,54,ALPHA)', 'rgba(78,80,98,ALPHA)'], 40, 60 * q, 190 * q, 0.1);
    speckle(ctx, W, H, rnd, ['rgba(128,130,150,0.34)', 'rgba(20,21,30,0.4)', 'rgba(96,96,112,0.4)', 'rgba(34,35,46,0.4)'], 26000 * q * q, 0.8, 1.7);
    speckle(ctx, W, H, rnd, ['rgba(168,168,186,0.4)', 'rgba(14,15,22,0.35)'], 1500 * q * q, 1, 2.2);
    // the joints between two passes of the paver, a hand's breadth off the lane lines
    for (let l = 1; l < nLanes; l++) {
      const x = (l * laneW + (l % 2 ? 0.34 : -0.3)) * pxPerM;
      ctx.strokeStyle = 'rgba(16,17,24,0.15)';
      ctx.lineWidth = 1.2 * q;
      ctx.beginPath();
      for (let y = 0; y <= H; y += H / 32) ctx.lineTo(x + Math.sin((y / H) * Math.PI * 4) * 0.8 * q, y);
      ctx.stroke();
    }
    // two cracks run over with bitumen
    ctx.strokeStyle = 'rgba(18,19,26,0.17)';
    ctx.lineWidth = 1.6 * q;
    for (let i = 0; i < 2; i++) {
      let x = W * (0.2 + 0.55 * i + rnd() * 0.1), y = H * (0.15 + 0.4 * i);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 9; k++) ctx.lineTo((x += (rnd() - 0.5) * 14 * q), (y += (8 + rnd() * 16) * q));
      ctx.stroke();
    }
    // (a village's road: dug up for a pipe and filled in again, patched, dust along its edges)
    if (worn) {
      const cut = (x, y, w, h, a) => {
        ctx.beginPath();
        for (let k = 0; k <= 24; k++) {
          const t = (k / 24) * 4, e = Math.floor(t) % 4, u = t - Math.floor(t), j = (rnd() - 0.5) * 2.4 * q;
          const X = e === 0 ? x + w * u : e === 1 ? x + w + j : e === 2 ? x + w * (1 - u) : x + j, Y = e === 0 ? y + j : e === 1 ? y + h * u : e === 2 ? y + h + j : y + h * (1 - u);
          k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
        }
        ctx.closePath();
        ctx.fillStyle = `rgba(24,25,33,${a})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(12,13,18,${a * 0.8})`;
        ctx.lineWidth = 2 * q;
        ctx.stroke();
      };
      cut(W * 0.17, H * 0.06, 0.62 * pxPerM, H * 0.52, 0.17);
      cut(W * 0.62, H * 0.48, 0.55 * pxPerM, H * 0.4, 0.13);
      cut(-6, H * 0.3, W * 0.36, 26 * q, 0.16);
      for (let k = 0; k < 5; k++) cut(W * (0.06 + rnd() * 0.72), H * (0.04 + k * 0.19 + rnd() * 0.05), (0.9 + rnd() * 1.6) * pxPerM, (30 + rnd() * 70) * q, 0.08 + rnd() * 0.1);
      for (const s of [0, 1]) {
        const g = ctx.createLinearGradient(s ? W : 0, 0, s ? W - 1.7 * pxPerM : 1.7 * pxPerM, 0);
        g.addColorStop(0, 'rgba(150,132,102,0.5)');
        g.addColorStop(0.35, 'rgba(150,132,102,0.24)');
        g.addColorStop(1, 'rgba(150,132,102,0)');
        ctx.fillStyle = g;
        ctx.fillRect(s ? W - 1.7 * pxPerM : 0, 0, 1.7 * pxPerM, H);
      }
      blotches(ctx, W, H, rnd, ['rgba(142,126,98,ALPHA)'], 26, 12 * q, 60 * q, 0.1);
    }
  } else {
    blotches(ctx, W, H, rnd, ['rgba(30,32,45,ALPHA)', 'rgba(85,86,104,ALPHA)', 'rgba(60,55,70,ALPHA)'], 90, 20, 120, 0.35);
    strokes(ctx, W, H, rnd, ['rgba(20,22,32,0.18)', 'rgba(110,110,130,0.10)'], 500, 26, 5, Math.PI / 2, 0.25);
    speckle(ctx, W, H, rnd, ['rgba(140,140,160,0.35)', 'rgba(15,15,22,0.4)', 'rgba(120,110,120,0.3)'], 5000, 1, 2.5);

    // worn tyre paths in each lane (slightly darker/polished bands)
    for (let l = 0; l < nLanes; l++) {
      const lc = -half + laneW * (l + 0.5);
      for (const off of [-0.8, 0.8]) {
        const x = (lc + off + half) * pxPerM;
        const g = ctx.createLinearGradient(x - 18, 0, x + 18, 0);
        g.addColorStop(0, 'rgba(20,20,30,0)');
        g.addColorStop(0.5, 'rgba(20,20,30,0.22)');
        g.addColorStop(1, 'rgba(20,20,30,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 18, 0, 36, H);
      }
    }

    // repaired patches: roughly cut, painted with soft brushed edges
    for (let i = 0; i < (worn ? 9 : 4); i++) {
      const pw = 30 + rnd() * 90;
      const ph = 30 + rnd() * 140;
      const cx = pw / 2 + rnd() * (W - pw);
      const cy = ph / 2 + rnd() * (H - ph);
      const outline = () => {
        ctx.beginPath();
        const n = 12;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + rnd() * 0.2;
          const ca = Math.cos(a), sa = Math.sin(a);
          // squarish (cut) shape with wobbly edges
          const px = Math.sign(ca) * Math.pow(Math.abs(ca), 0.5) * (pw / 2) * (0.88 + rnd() * 0.18);
          const py = Math.sign(sa) * Math.pow(Math.abs(sa), 0.5) * (ph / 2) * (0.88 + rnd() * 0.18);
          if (k === 0) ctx.moveTo(cx + px, cy + py);
          else ctx.lineTo(cx + px, cy + py);
        }
        ctx.closePath();
      };
      const tone = worn ? '35,34,40' : '28,30,40';
      ctx.lineJoin = 'round';
      outline();
      ctx.fillStyle = `rgba(${tone},${0.16 + rnd() * 0.12})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(${tone},0.14)`;
      ctx.lineWidth = 7;
      ctx.stroke();
      // a slightly lighter sealed seam round the edge
      ctx.strokeStyle = 'rgba(120,120,140,0.12)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.save();
      outline();
      ctx.clip();
      strokes(ctx, W, H, rnd, [`rgba(${tone},0.12)`, 'rgba(110,110,130,0.06)'], 40, 22, 6, Math.PI / 2, 0.4);
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(15,15,20,0.5)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < (worn ? 30 : 12); i++) {
      let x = rnd() * W;
      let y = rnd() * H;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += (rnd() - 0.5) * 30;
        y += rnd() * 25;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  const paint = (x0, y0, w, h, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(x0, y0, w, h);
    // worn paint
    for (let i = 0; i < w * h * 0.02; i++) {
      ctx.fillStyle = `rgba(60,60,75,${0.3 + rnd() * 0.5})`;
      ctx.fillRect(x0 + rnd() * w, y0 + rnd() * h, 2 + rnd() * 3, 2 + rnd() * 3);
    }
  };
  const pxPerMV = H / ROAD_TEX_LENGTH;
  // edge lines
  const edge = 0.16 * pxPerM;
  const edgeCol = worn ? 'rgba(230,200,90,0.55)' : 'rgba(245,245,240,0.92)';
  // India drives on the left: white shoulder line on the left, yellow line
  // along the median on the right. (edges false: worn away, none at all)
  if (edges) paint(0.35 * pxPerM, 0, edge, H, edgeCol);
  if (medianLine && edges) paint((width - 0.35) * pxPerM - edge, 0, edge, H, worn ? edgeCol : 'rgba(245,205,60,0.92)');
  if (lanes) {
    const dashLen = 3 * pxPerMV;
    const period = 9 * pxPerMV;
    for (let l = 1; l < nLanes; l++) {
      const x = l * laneW * pxPerM - 0.07 * pxPerM;
      for (let y = 0; y < H; y += period) paint(x, y, 0.14 * pxPerM, dashLen, 'rgba(240,240,235,0.85)');
    }
  }
  return canvasTexture(c);
}

/** Checkered start/finish strip (u across road, v along 3 m). */
export function checkerTexture() {
  const c = makeCanvas(512, 128);
  const ctx = c.getContext('2d');
  const n = 16;
  const s = 512 / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 4; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#1a1a22' : '#f4f1ea';
      ctx.fillRect(i * s, j * s, s, s);
    }
  }
  return canvasTexture(c, { repeat: false });
}

/** Black & yellow painted kerb blocks: v repeats every 2 m. */
export function curbTexture(bw = false) {
  const c = makeCanvas(64, 128);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(7);
  if (bw === 'grey') {
    // (Bengaluru's: bare grey concrete blocks, a joint every metre, dust and tyre marks)
    ctx.fillStyle = '#a7a59f';
    ctx.fillRect(0, 0, 64, 128);
    blotches(ctx, 64, 128, rnd, ['rgba(70,62,50,ALPHA)', 'rgba(235,232,222,ALPHA)'], 26, 4, 16, 0.22);
    speckle(ctx, 64, 128, rnd, ['rgba(0,0,0,0.18)'], 180, 1, 2);
    ctx.fillStyle = 'rgba(40,38,34,0.45)';
    ctx.fillRect(0, 62, 64, 2);
    ctx.fillRect(0, 126, 64, 2);
    return canvasTexture(c);
  }
  // (Bangkok's, 'rw': red and white, no parking: a metre of each)
  ctx.fillStyle = bw ? '#f1efe8' : '#f2c230';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = bw === 'rw' ? '#b3261e' : '#1c1c22';
  ctx.fillRect(0, 64, 64, 64);
  blotches(ctx, 64, 128, rnd, ['rgba(120,100,60,ALPHA)', 'rgba(255,255,255,ALPHA)'], 20, 4, 14, 0.25);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, 62, 64, 3);
  ctx.fillRect(0, 126, 64, 2);
  return canvasTexture(c);
}

/** Red-and-grey interlocking pavers (2 m tile). */
export function paverTexture() {
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(11);
  ctx.fillStyle = '#8f8a86';
  ctx.fillRect(0, 0, S, S);
  const bw = S / 8;
  const bh = S / 16;
  for (let j = 0; j < 16; j++) {
    for (let i = -1; i < 9; i++) {
      const x = i * bw + (j % 2 ? bw / 2 : 0);
      const y = j * bh;
      const red = (Math.floor(j / 4) + Math.floor((i + 8) / 2)) % 3 === 0;
      const base = red ? [168, 92, 78] : [158, 152, 146];
      const k = 0.85 + rnd() * 0.25;
      ctx.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`;
      ctx.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
    }
  }
  blotches(ctx, S, S, rnd, ['rgba(60,50,45,ALPHA)', 'rgba(200,190,170,ALPHA)'], 30, 10, 50, 0.2);
  speckle(ctx, S, S, rnd, ['rgba(0,0,0,0.25)'], 600, 1, 2);
  return canvasTexture(c);
}

/** Median / verge grass with soil patches (4 m tile). */
export function grassTexture(seed = 3) {
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed);
  ctx.fillStyle = '#5d8a3a';
  ctx.fillRect(0, 0, S, S);
  blotches(ctx, S, S, rnd, ['rgba(120,100,60,ALPHA)', 'rgba(60,110,40,ALPHA)', 'rgba(140,170,70,ALPHA)'], 40, 12, 60, 0.45);
  strokes(ctx, S, S, rnd, ['rgba(40,80,30,0.5)', 'rgba(150,190,80,0.4)', 'rgba(90,140,50,0.5)'], 900, 6, 2, -Math.PI / 2, 0.9);
  return canvasTexture(c);
}

/** Dusty ground with dry grass (large tile, ~40 m). */
export function groundTexture() {
  const S = 512;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(21);
  ctx.fillStyle = '#a58a66';
  ctx.fillRect(0, 0, S, S);
  blotches(ctx, S, S, rnd, ['rgba(110,130,70,ALPHA)', 'rgba(170,140,100,ALPHA)', 'rgba(120,95,70,ALPHA)', 'rgba(90,110,60,ALPHA)'], 120, 20, 110, 0.4);
  strokes(ctx, S, S, rnd, ['rgba(80,100,50,0.35)', 'rgba(190,170,120,0.25)'], 1500, 8, 2, -Math.PI / 2, 1.2);
  speckle(ctx, S, S, rnd, ['rgba(70,60,50,0.4)', 'rgba(210,200,170,0.3)'], 3000, 1, 3);
  return canvasTexture(c);
}

/** A city's open ground (South Mumbai): compacted earth, concrete and stains, no grass. */
export function cityGroundTexture() {
  const S = 512;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(23);
  ctx.fillStyle = '#9a948a';
  ctx.fillRect(0, 0, S, S);
  blotches(ctx, S, S, rnd, ['rgba(120,112,100,ALPHA)', 'rgba(170,164,152,ALPHA)', 'rgba(110,98,84,ALPHA)', 'rgba(140,138,132,ALPHA)'], 140, 20, 120, 0.4);
  strokes(ctx, S, S, rnd, ['rgba(80,74,66,0.22)', 'rgba(200,194,180,0.2)'], 900, 10, 2, 0, 3.1);
  speckle(ctx, S, S, rnd, ['rgba(60,56,50,0.35)', 'rgba(215,210,198,0.3)'], 3500, 1, 3);
  return canvasTexture(c);
}

// ---------------------------------------------------------------------------
// Facades. Each has a colour map (tinted by vertex colour) and an emissive
// map of lit windows. `cols` x `rows` windows per tile.
// ---------------------------------------------------------------------------
export const FACADE_TILE = {
  deco: [12, 10.2], // 4 bays x 3 floors of 3 m x 3.4 m (Marine Drive's Art Deco row)
  glass: [12, 14.4], // 4 cols x 4 floors of 3 m x 3.6 m
  concrete: [12, 12.8], // 4 cols x 4 floors of 3 m x 3.2 m
  shop: [8, 9.6], // 2 shop units x 3 floors
  colonial: [12, 12], // 4 bays x 3 floors of 4 m (CP, Lutyens' Delhi)
  sandstone: [12, 12.8], // 4 bays x 4 floors of 3.2 m (the ministries)
  brick: [9, 9.6], // 3 bays x 3 floors (Old Delhi, urban villages)
  gothic: [12, 13.5], // 4 bays x 3 floors of 4.5 m (Mumbai's Fort: CSMT, the BMC, Churchgate)
};

export function glassFacade(seed = 5) {
  const S = 512;
  const col = makeCanvas(S, S);
  const emi = makeCanvas(S, S);
  const c = col.getContext('2d');
  const e = emi.getContext('2d');
  const rnd = mulberry32(seed);
  const cols = 4;
  const rows = 4;
  const cw = S / cols;
  const rh = S / rows;
  c.fillStyle = '#d7dde6';
  c.fillRect(0, 0, S, S);
  e.fillStyle = '#000';
  e.fillRect(0, 0, S, S);
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const x = k * cw;
      const y = r * rh;
      // spandrel band
      c.fillStyle = '#c6ced8';
      c.fillRect(x, y + rh * 0.8, cw, rh * 0.2);
      // glass: painted sky reflection, warm at the top, cool below
      const g = c.createLinearGradient(x, y, x + cw * 0.3, y + rh * 0.8);
      const t = rnd();
      g.addColorStop(0, `rgb(${178 + t * 40},${196 + t * 25},${222 + t * 20})`);
      g.addColorStop(0.5, `rgb(${98 + t * 30},${132 + t * 30},${178 + t * 20})`);
      g.addColorStop(1, `rgb(${58 + t * 20},${80 + t * 20},${122 + t * 20})`);
      c.fillStyle = g;
      c.fillRect(x + 3, y + 3, cw - 6, rh * 0.8 - 4);
      // loose brush reflections across the pane
      c.save();
      c.beginPath();
      c.rect(x + 3, y + 3, cw - 6, rh * 0.8 - 4);
      c.clip();
      const nStroke = 1 + Math.floor(rnd() * 3);
      for (let k2 = 0; k2 < nStroke; k2++) {
        const sx = x + cw * (0.1 + rnd() * 0.8);
        const wdt = 4 + rnd() * 16;
        c.strokeStyle = `rgba(255,255,255,${0.1 + rnd() * 0.22})`;
        c.lineWidth = wdt;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(sx + 26, y);
        c.lineTo(sx - 26, y + rh * 0.8);
        c.stroke();
      }
      strokes(c, S, S, rnd, ['rgba(255,255,255,0.08)', 'rgba(30,40,80,0.12)'], 6, 22, 5, -1.1, 0.3);
      c.restore();
      // ink frame (comic line work)
      c.strokeStyle = 'rgba(28,22,48,0.55)';
      c.lineWidth = 2.5;
      c.strokeRect(x + 3, y + 3, cw - 6, rh * 0.8 - 4);
      // mullions
      c.fillStyle = '#e9edf2';
      c.fillRect(x, y, 3, rh);
      c.fillRect(x + cw / 2 - 1, y, 2, rh * 0.8);
      c.fillStyle = 'rgba(28,22,48,0.35)';
      c.fillRect(x + cw / 2 + 1, y + 3, 1.5, rh * 0.8 - 4);
      // lit interior
      if (rnd() < 0.42) {
        const warm = rnd() < 0.75;
        const b = 0.55 + rnd() * 0.45;
        e.fillStyle = warm ? `rgba(255,${200 + rnd() * 40 | 0},${130 + rnd() * 50 | 0},${b})` : `rgba(190,225,255,${b})`;
        e.fillRect(x + 4, y + 4, cw - 8, rh * 0.8 - 6);
        // ceiling light strips
        e.fillStyle = 'rgba(255,255,240,0.9)';
        e.fillRect(x + 8, y + 8, cw - 16, 4);
        // silhouettes / blinds
        e.fillStyle = 'rgba(0,0,0,0.45)';
        if (rnd() < 0.5) e.fillRect(x + 4, y + 4, cw - 8, (rh * 0.8 - 6) * rnd() * 0.6);
        if (rnd() < 0.4) e.fillRect(x + cw * (0.2 + rnd() * 0.5), y + rh * 0.45, 10, rh * 0.33);
      }
    }
  }
  return { map: canvasTexture(col), emissiveMap: canvasTexture(emi) };
}

export function concreteFacade(seed = 9) {
  const S = 512;
  const col = makeCanvas(S, S);
  const emi = makeCanvas(S, S);
  const c = col.getContext('2d');
  const e = emi.getContext('2d');
  const rnd = mulberry32(seed);
  const cols = 4;
  const rows = 4;
  const cw = S / cols;
  const rh = S / rows;
  c.fillStyle = '#efe9df';
  c.fillRect(0, 0, S, S);
  blotches(c, S, S, rnd, ['rgba(170,150,130,ALPHA)', 'rgba(255,255,255,ALPHA)'], 60, 10, 60, 0.25);
  // rain streaks
  strokes(c, S, S, rnd, ['rgba(120,105,95,0.18)'], 160, 30, 3, Math.PI / 2, 0.05);
  e.fillStyle = '#000';
  e.fillRect(0, 0, S, S);
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const x = k * cw;
      const y = r * rh;
      // slab edge
      c.fillStyle = 'rgba(150,135,120,0.55)';
      c.fillRect(x, y + rh - 6, cw, 6);
      const wx = x + cw * 0.18;
      const wy = y + rh * 0.2;
      const ww = cw * 0.64;
      const wh = rh * 0.52;
      // drip stain below the sill
      const dg = c.createLinearGradient(0, wy + wh, 0, wy + wh + rh * 0.35);
      dg.addColorStop(0, 'rgba(90,75,70,0.28)');
      dg.addColorStop(1, 'rgba(90,75,70,0)');
      c.fillStyle = dg;
      c.fillRect(wx + ww * 0.1, wy + wh, ww * 0.8, rh * 0.35);
      // window: painted glass with a loose reflection stroke
      const wg = c.createLinearGradient(wx, wy, wx, wy + wh);
      wg.addColorStop(0, '#5a6a86');
      wg.addColorStop(1, '#2c3346');
      c.fillStyle = wg;
      c.fillRect(wx, wy, ww, wh);
      c.strokeStyle = 'rgba(200,220,240,0.3)';
      c.lineWidth = 6 + rnd() * 6;
      c.beginPath();
      c.moveTo(wx + ww * (0.3 + rnd() * 0.4) + 12, wy + 2);
      c.lineTo(wx + ww * 0.2, wy + wh - 2);
      c.stroke();
      c.strokeStyle = '#d9d2c6';
      c.lineWidth = 4;
      c.strokeRect(wx, wy, ww, wh);
      c.fillStyle = '#d9d2c6';
      c.fillRect(wx + ww / 2 - 2, wy, 4, wh);
      // ink line work
      c.strokeStyle = 'rgba(40,28,40,0.55)';
      c.lineWidth = 2;
      c.strokeRect(wx - 2, wy - 2, ww + 4, wh + 4);
      // sunshade (chajja) with a painted shadow under it
      c.fillStyle = 'rgba(60,45,50,0.22)';
      c.fillRect(wx - 6, wy - 1, ww + 12, 10);
      c.fillStyle = 'rgba(110,95,85,0.85)';
      c.fillRect(wx - 6, wy - 8, ww + 12, 7);
      c.strokeStyle = 'rgba(40,28,40,0.5)';
      c.lineWidth = 1.5;
      c.strokeRect(wx - 6, wy - 8, ww + 12, 7);
      // AC unit on some windows — very Gurgaon
      if (rnd() < 0.35) {
        const ax = wx + (rnd() < 0.5 ? -4 : ww - 30);
        c.fillStyle = '#f4f4f0';
        c.fillRect(ax, wy + wh + 4, 34, 22);
        c.fillStyle = '#9aa0a8';
        for (let i = 0; i < 4; i++) c.fillRect(ax + 3, wy + wh + 8 + i * 4, 28, 1.5);
      }
      if (rnd() < 0.45) {
        const warm = rnd() < 0.8;
        const b = 0.5 + rnd() * 0.5;
        e.fillStyle = warm ? `rgba(255,${190 + rnd() * 50 | 0},${110 + rnd() * 60 | 0},${b})` : `rgba(180,220,255,${b})`;
        e.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
        e.fillStyle = 'rgba(0,0,0,0.5)';
        if (rnd() < 0.5) e.fillRect(wx + 3, wy + 3, ww - 6, (wh - 6) * 0.35);
        e.fillRect(wx + ww / 2 - 2, wy, 4, wh);
      }
    }
  }
  return { map: canvasTexture(col), emissiveMap: canvasTexture(emi) };
}

/** Old-town facade: shop shutters at street level, balconies above. */
export function shopFacade(seed = 13) {
  const S = 512;
  const col = makeCanvas(S, S);
  const emi = makeCanvas(S, S);
  const c = col.getContext('2d');
  const e = emi.getContext('2d');
  const rnd = mulberry32(seed);
  const units = 2;
  const floors = 3;
  const uw = S / units;
  const fh = S / floors;
  c.fillStyle = '#f1ece2';
  c.fillRect(0, 0, S, S);
  blotches(c, S, S, rnd, ['rgba(150,120,90,ALPHA)', 'rgba(255,255,255,ALPHA)', 'rgba(90,80,70,ALPHA)'], 80, 10, 70, 0.3);
  strokes(c, S, S, rnd, ['rgba(90,70,60,0.2)'], 200, 26, 3, Math.PI / 2, 0.08);
  e.fillStyle = '#000';
  e.fillRect(0, 0, S, S);
  // canvas y=0 is the TOP of the tile; floor 0 (street level) is the bottom band.
  for (let u = 0; u < units; u++) {
    const x = u * uw;
    // ---- ground floor shop
    const gy = S - fh;
    const open = rnd() < 0.7;
    if (open) {
      // lit shop interior with shelves
      c.fillStyle = '#5a4636';
      c.fillRect(x + 10, gy + fh * 0.28, uw - 20, fh * 0.72);
      e.fillStyle = `rgba(255,${200 + rnd() * 40 | 0},${120 + rnd() * 60 | 0},0.95)`;
      e.fillRect(x + 12, gy + fh * 0.3, uw - 24, fh * 0.7);
      e.fillStyle = 'rgba(0,0,0,0.55)';
      for (let i = 0; i < 4; i++) e.fillRect(x + 14, gy + fh * (0.4 + i * 0.14), uw - 28, 4);
      for (let i = 0; i < 10; i++) {
        e.fillStyle = `hsla(${rnd() * 360},70%,${45 + rnd() * 20}%,0.9)`;
        e.fillRect(x + 16 + rnd() * (uw - 50), gy + fh * (0.33 + Math.floor(rnd() * 4) * 0.14), 10 + rnd() * 16, 12);
      }
    } else {
      // rolling shutter
      c.fillStyle = '#8d8f95';
      c.fillRect(x + 10, gy + fh * 0.28, uw - 20, fh * 0.72);
      c.fillStyle = 'rgba(40,40,50,0.4)';
      for (let yy = gy + fh * 0.28; yy < S; yy += 7) c.fillRect(x + 10, yy, uw - 20, 2);
      // graffiti-ish paint
      c.fillStyle = 'rgba(200,60,60,0.35)';
      c.fillRect(x + 30 + rnd() * 60, gy + fh * 0.6, 60, 18);
    }
    // awning strip
    c.fillStyle = ['#c0392b', '#1f7a8c', '#e67e22', '#2e86de', '#27ae60'][Math.floor(rnd() * 5)];
    c.fillRect(x + 6, gy + fh * 0.2, uw - 12, fh * 0.08);
    // ---- upper floors: windows + balconies
    for (let f = 1; f < floors; f++) {
      const fy = S - fh * (f + 1);
      for (let w = 0; w < 2; w++) {
        const wx = x + uw * (0.12 + w * 0.46);
        const wy = fy + fh * 0.22;
        const ww = uw * 0.32;
        const wh = fh * 0.46;
        c.fillStyle = '#2f3544';
        c.fillRect(wx, wy, ww, wh);
        c.strokeStyle = ['#2e7d32', '#1565c0', '#6d4c41', '#00897b'][Math.floor(rnd() * 4)];
        c.lineWidth = 5;
        c.strokeRect(wx, wy, ww, wh);
        c.strokeStyle = 'rgba(35,25,35,0.55)';
        c.lineWidth = 2;
        c.strokeRect(wx - 3, wy - 3, ww + 6, wh + 6);
        // window grille
        c.strokeStyle = 'rgba(30,30,30,0.7)';
        c.lineWidth = 2;
        for (let g = 1; g < 4; g++) {
          c.beginPath();
          c.moveTo(wx + (ww * g) / 4, wy);
          c.lineTo(wx + (ww * g) / 4, wy + wh);
          c.stroke();
        }
        if (rnd() < 0.5) {
          e.fillStyle = `rgba(255,${180 + rnd() * 60 | 0},${100 + rnd() * 60 | 0},${0.5 + rnd() * 0.5})`;
          e.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
          e.fillStyle = 'rgba(0,0,0,0.6)';
          for (let g = 1; g < 4; g++) e.fillRect(wx + (ww * g) / 4 - 1, wy, 2, wh);
        }
      }
      // balcony slab + railing
      c.fillStyle = 'rgba(90,80,70,0.85)';
      c.fillRect(x + 4, fy + fh * 0.78, uw - 8, 8);
      c.strokeStyle = 'rgba(40,40,45,0.8)';
      c.lineWidth = 2;
      for (let bx = x + 8; bx < x + uw - 8; bx += 9) {
        c.beginPath();
        c.moveTo(bx, fy + fh * 0.66);
        c.lineTo(bx, fy + fh * 0.78);
        c.stroke();
      }
      c.fillRect(x + 6, fy + fh * 0.65, uw - 12, 3);
      // laundry on the railing
      if (rnd() < 0.5) {
        for (let i = 0; i < 3; i++) {
          c.fillStyle = `hsl(${rnd() * 360},60%,55%)`;
          c.fillRect(x + 20 + rnd() * (uw - 60), fy + fh * 0.63, 18, 26);
        }
      }
    }
  }
  return { map: canvasTexture(col), emissiveMap: canvasTexture(emi) };
}

// ---------------------------------------------------------------------------
// Delhi facades and pavements
// ---------------------------------------------------------------------------

/** Lit-window helper: a warm (or cool) interior with blinds, on the emissive map. */
function litWindow(e, rnd, x, y, w, h, chance) {
  if (rnd() >= chance) return;
  const warm = rnd() < 0.8;
  const b = 0.5 + rnd() * 0.5;
  e.fillStyle = warm ? `rgba(255,${190 + rnd() * 50 | 0},${110 + rnd() * 60 | 0},${b})` : `rgba(185,220,255,${b})`;
  e.fillRect(x, y, w, h);
  e.fillStyle = 'rgba(0,0,0,0.5)';
  if (rnd() < 0.5) e.fillRect(x, y, w, h * (0.2 + rnd() * 0.4));
}

/**
 * Lutyens' and Connaught Place plaster: limewash over brick, tall windows in
 * moulded surrounds with dark green louvred shutters (some folded back),
 * a cornice and a string course on every floor, pilaster strips between bays.
 * 4 bays x 3 floors of 4 m.
 */
export function colonialFacade(seed = 31) {
  const S = 512;
  const col = makeCanvas(S, S);
  const emi = makeCanvas(S, S);
  const c = col.getContext('2d');
  const e = emi.getContext('2d');
  const rnd = mulberry32(seed);
  const bays = 4;
  const floors = 3;
  const bw = S / bays;
  const fh = S / floors;
  c.fillStyle = '#f3efe6';
  c.fillRect(0, 0, S, S);
  // limewash: soft uneven coats, damp stains climbing from each ledge
  blotches(c, S, S, rnd, ['rgba(214,200,176,ALPHA)', 'rgba(255,255,252,ALPHA)', 'rgba(190,182,168,ALPHA)'], 90, 12, 80, 0.32);
  strokes(c, S, S, rnd, ['rgba(140,128,112,0.12)'], 140, 40, 4, Math.PI / 2, 0.06);
  e.fillStyle = '#000';
  e.fillRect(0, 0, S, S);
  for (let f = 0; f < floors; f++) {
    const y = f * fh;
    // cornice at the top of the floor: a light ledge with a shadow under it
    c.fillStyle = '#fbf9f4';
    c.fillRect(0, y, S, 9);
    c.fillStyle = 'rgba(92,80,70,0.32)';
    c.fillRect(0, y + 9, S, 7);
    // string course at sill level
    c.fillStyle = 'rgba(205,194,176,0.9)';
    c.fillRect(0, y + fh * 0.84, S, 6);
    c.fillStyle = 'rgba(92,80,70,0.2)';
    c.fillRect(0, y + fh * 0.84 + 6, S, 4);
    for (let b = 0; b < bays; b++) {
      const x = b * bw;
      // pilaster strip
      c.fillStyle = 'rgba(255,255,255,0.75)';
      c.fillRect(x, y + 16, 9, fh - 16);
      c.fillStyle = 'rgba(110,98,86,0.18)';
      c.fillRect(x + 9, y + 16, 3, fh - 16);
      const wx = x + bw * 0.28;
      const ww = bw * 0.44;
      const wy = y + fh * 0.2;
      const wh = fh * 0.6;
      // moulded surround with a keystone
      c.fillStyle = '#fdfcf8';
      c.fillRect(wx - 7, wy - 9, ww + 14, wh + 12);
      c.fillStyle = 'rgba(96,84,72,0.3)';
      c.fillRect(wx - 7, wy + wh + 3, ww + 14, 4);
      c.fillStyle = '#efe8da';
      c.fillRect(wx + ww / 2 - 6, wy - 14, 12, 12);
      // dark glass, a sky reflection in the upper panes
      const g = c.createLinearGradient(0, wy, 0, wy + wh);
      g.addColorStop(0, '#8fa3b6');
      g.addColorStop(0.35, '#3d4652');
      g.addColorStop(1, '#262b33');
      c.fillStyle = g;
      c.fillRect(wx, wy, ww, wh);
      // glazing bars
      c.fillStyle = '#e9e4d8';
      c.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
      for (let k = 1; k < 4; k++) c.fillRect(wx, wy + (wh * k) / 4 - 1, ww, 2);
      litWindow(e, rnd, wx + 2, wy + 2, ww - 4, wh - 4, 0.35);
      // green louvred shutters: closed over the glass, or folded back
      const shut = rnd();
      const green = ['#2f5d46', '#365e3c', '#2c4f5c'][Math.floor(rnd() * 3)];
      const louvre = (sx, sw) => {
        c.fillStyle = green;
        c.fillRect(sx, wy, sw, wh);
        c.fillStyle = 'rgba(0,0,0,0.28)';
        for (let ly = wy + 3; ly < wy + wh; ly += 5) c.fillRect(sx + 2, ly, sw - 4, 2);
        c.strokeStyle = 'rgba(20,30,24,0.6)';
        c.lineWidth = 1.5;
        c.strokeRect(sx + 0.5, wy + 0.5, sw - 1, wh - 1);
      };
      if (shut < 0.35) {
        louvre(wx, ww / 2);
        louvre(wx + ww / 2, ww / 2);
        e.fillStyle = '#000';
        e.fillRect(wx, wy, ww, wh);
      } else if (shut < 0.75) {
        louvre(wx - ww / 2 - 4, ww / 2);
        louvre(wx + ww + 4, ww / 2);
      }
      // ink line round the opening
      c.strokeStyle = 'rgba(40,32,40,0.45)';
      c.lineWidth = 2;
      c.strokeRect(wx - 1, wy - 1, ww + 2, wh + 2);
      // the odd air conditioner and its drip stain
      if (rnd() < 0.18) {
        const ax = wx + ww - 8;
        c.fillStyle = '#ecebe6';
        c.fillRect(ax, wy + wh * 0.62, 30, 20);
        c.fillStyle = 'rgba(110,110,110,0.6)';
        for (let i = 0; i < 3; i++) c.fillRect(ax + 3, wy + wh * 0.62 + 5 + i * 5, 24, 1.5);
        const dg = c.createLinearGradient(0, wy + wh, 0, wy + wh + fh * 0.4);
        dg.addColorStop(0, 'rgba(110,98,84,0.3)');
        dg.addColorStop(1, 'rgba(110,98,84,0)');
        c.fillStyle = dg;
        c.fillRect(ax + 8, wy + wh * 0.7, 10, fh * 0.45);
      }
    }
  }
  return { map: canvasTexture(col), emissiveMap: canvasTexture(emi) };
}

/**
 * Dholpur sandstone (the ministries, Shastri and Krishi Bhawan): cream
 * ashlar courses, a red sandstone band at every floor, deep-set windows,
 * some behind red jaali screens. 4 bays x 4 floors of 3.2 m.
 */
export function sandstoneFacade(seed = 37) {
  const S = 512;
  const col = makeCanvas(S, S);
  const emi = makeCanvas(S, S);
  const c = col.getContext('2d');
  const e = emi.getContext('2d');
  const rnd = mulberry32(seed);
  const bays = 4;
  const floors = 4;
  const bw = S / bays;
  const fh = S / floors;
  c.fillStyle = '#ead6b2';
  c.fillRect(0, 0, S, S);
  // ashlar: courses of blocks, each a shade off
  for (let yy = 0; yy < S; yy += 16) {
    for (let xx = (yy / 16) % 2 ? -24 : 0; xx < S; xx += 48) {
      const k = 0.9 + rnd() * 0.16;
      c.fillStyle = `rgb(${234 * k | 0},${214 * k | 0},${178 * k | 0})`;
      c.fillRect(xx + 1, yy + 1, 46, 14);
    }
  }
  blotches(c, S, S, rnd, ['rgba(160,120,80,ALPHA)', 'rgba(255,245,225,ALPHA)'], 50, 10, 60, 0.2);
  e.fillStyle = '#000';
  e.fillRect(0, 0, S, S);
  for (let f = 0; f < floors; f++) {
    const y = f * fh;
    // the red band (and its shadow) under each floor's windows
    c.fillStyle = '#b4573b';
    c.fillRect(0, y + fh - 14, S, 10);
    c.fillStyle = 'rgba(70,40,30,0.35)';
    c.fillRect(0, y + fh - 4, S, 4);
    for (let b = 0; b < bays; b++) {
      const x = b * bw;
      const wx = x + bw * 0.24;
      const ww = bw * 0.52;
      const wy = y + fh * 0.16;
      const wh = fh * 0.62;
      // deep reveal: dark top and left inside the opening
      c.fillStyle = '#5b4a3c';
      c.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
      const g = c.createLinearGradient(0, wy, 0, wy + wh);
      g.addColorStop(0, '#2a2f38');
      g.addColorStop(1, '#3b434f');
      c.fillStyle = g;
      c.fillRect(wx + 4, wy + 6, ww - 4, wh - 6);
      litWindow(e, rnd, wx + 5, wy + 7, ww - 6, wh - 8, 0.3);
      if (rnd() < 0.4) {
        // red jaali: a lattice of small openings over the window
        c.fillStyle = '#a4513a';
        c.fillRect(wx, wy, ww, wh);
        c.fillStyle = '#2c2a30';
        for (let jy = wy + 4; jy < wy + wh - 4; jy += 9) {
          for (let jx = wx + 4 + ((jy - wy) / 9) % 2 * 4; jx < wx + ww - 4; jx += 9) {
            c.beginPath();
            c.arc(jx + 2.5, jy + 2.5, 2.4, 0, Math.PI * 2);
            c.fill();
          }
        }
        e.fillStyle = 'rgba(0,0,0,0.65)';
        e.fillRect(wx, wy, ww, wh);
      }
      // chhajja (a thin stone shade) over each window
      c.fillStyle = '#c99f75';
      c.fillRect(wx - 10, wy - 12, ww + 20, 7);
      c.fillStyle = 'rgba(60,40,30,0.35)';
      c.fillRect(wx - 10, wy - 5, ww + 20, 6);
      c.strokeStyle = 'rgba(50,36,30,0.4)';
      c.lineWidth = 1.5;
      c.strokeRect(wx - 4, wy - 4, ww + 8, wh + 8);
    }
  }
  return { map: canvasTexture(col), emissiveMap: canvasTexture(emi) };
}

/**
 * Old Delhi walls: lakhori and modern brick, half plastered in faded
 * colours, small windows with iron grilles and wooden doors, wires and
 * stains. 3 bays x 3 floors of 3.2 m.
 */
export function brickFacade(seed = 41) {
  const S = 512;
  const col = makeCanvas(S, S);
  const emi = makeCanvas(S, S);
  const c = col.getContext('2d');
  const e = emi.getContext('2d');
  const rnd = mulberry32(seed);
  const bays = 3;
  const floors = 3;
  const bw = S / bays;
  const fh = S / floors;
  // brick courses
  c.fillStyle = '#8a4a36';
  c.fillRect(0, 0, S, S);
  for (let yy = 0; yy < S; yy += 8) {
    for (let xx = (yy / 8) % 2 ? -10 : 0; xx < S; xx += 20) {
      const k = 0.82 + rnd() * 0.3;
      c.fillStyle = `rgb(${158 * k | 0},${82 * k | 0},${60 * k | 0})`;
      c.fillRect(xx + 1, yy + 1, 18, 6);
    }
  }
  // plaster over most of it, in whatever colour was going, peeling at the edges
  const plaster = ['#e9d8b8', '#d9a98c', '#c9d3b4', '#e6c5a5', '#b9c9cf', '#efe3c8'];
  for (let f = 0; f < floors; f++) {
    if (rnd() < 0.25) continue; // this floor never got plastered
    c.fillStyle = plaster[Math.floor(rnd() * plaster.length)];
    const y = f * fh;
    c.beginPath();
    c.moveTo(0, y);
    for (let xx = 0; xx <= S; xx += 32) c.lineTo(xx, y + rnd() * 10);
    for (let xx = S; xx >= 0; xx -= 32) c.lineTo(xx, y + fh - rnd() * 26);
    c.closePath();
    c.fill();
    // peeled patches showing the brick
    for (let i = 0; i < 4; i++) {
      c.save();
      c.beginPath();
      c.ellipse(rnd() * S, y + rnd() * fh, 10 + rnd() * 26, 6 + rnd() * 16, rnd(), 0, Math.PI * 2);
      c.clip();
      c.fillStyle = '#8f4c38';
      c.fillRect(0, y - 40, S, fh + 80);
      c.restore();
    }
  }
  blotches(c, S, S, rnd, ['rgba(60,45,35,ALPHA)', 'rgba(255,240,210,ALPHA)'], 70, 8, 50, 0.22);
  strokes(c, S, S, rnd, ['rgba(50,40,35,0.22)'], 180, 30, 3, Math.PI / 2, 0.06);
  e.fillStyle = '#000';
  e.fillRect(0, 0, S, S);
  for (let f = 0; f < floors; f++) {
    const y = f * fh;
    for (let b = 0; b < bays; b++) {
      const x = b * bw;
      const arch = rnd() < 0.4;
      const wx = x + bw * (0.22 + rnd() * 0.1);
      const ww = bw * 0.4;
      const wy = y + fh * 0.22;
      const wh = fh * 0.5;
      c.fillStyle = '#2b2522';
      if (arch) {
        c.beginPath();
        c.moveTo(wx, wy + wh);
        c.lineTo(wx, wy + ww / 2);
        c.arc(wx + ww / 2, wy + ww / 2, ww / 2, Math.PI, 0);
        c.lineTo(wx + ww, wy + wh);
        c.closePath();
        c.fill();
      } else c.fillRect(wx, wy, ww, wh);
      litWindow(e, rnd, wx + 3, wy + 3, ww - 6, wh - 6, 0.45);
      // iron grille
      c.strokeStyle = 'rgba(30,28,30,0.85)';
      c.lineWidth = 2;
      for (let gx = wx + 6; gx < wx + ww - 3; gx += 7) {
        c.beginPath();
        c.moveTo(gx, wy + (arch ? ww * 0.3 : 0));
        c.lineTo(gx, wy + wh);
        c.stroke();
      }
      // wooden frame or a painted surround
      c.strokeStyle = ['#6b4429', '#2e6b5a', '#7a2f2a', '#3b5c8a'][Math.floor(rnd() * 4)];
      c.lineWidth = 4;
      if (!arch) c.strokeRect(wx - 2, wy - 2, ww + 4, wh + 4);
      // a little balcony with a railing on some
      if (f > 0 && rnd() < 0.35) {
        c.fillStyle = 'rgba(80,70,62,0.9)';
        c.fillRect(wx - 12, wy + wh + 2, ww + 24, 6);
        c.strokeStyle = 'rgba(30,30,32,0.85)';
        c.lineWidth = 1.5;
        for (let rx = wx - 10; rx < wx + ww + 12; rx += 6) {
          c.beginPath();
          c.moveTo(rx, wy + wh - 18);
          c.lineTo(rx, wy + wh + 2);
          c.stroke();
        }
        c.fillRect(wx - 12, wy + wh - 20, ww + 24, 3);
      }
    }
  }
  // sagging wires across the wall
  c.strokeStyle = 'rgba(20,18,20,0.75)';
  c.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    const y0 = rnd() * S;
    c.beginPath();
    c.moveTo(0, y0);
    c.quadraticCurveTo(S / 2, y0 + 20 + rnd() * 30, S, y0 + (rnd() - 0.5) * 20);
    c.stroke();
  }
  return { map: canvasTexture(col), emissiveMap: canvasTexture(emi) };
}

/** Pavement stone by city: 'sandstone' (Lutyens' red and buff slabs) or 'granite' (Cyber City's grey tiles). */
export function slabTexture(kind = 'sandstone') {
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(kind === 'granite' ? 51 : 53);
  const grout = kind === 'granite' ? '#6d6e72' : '#7a5d4c';
  ctx.fillStyle = grout;
  ctx.fillRect(0, 0, S, S);
  const n = kind === 'granite' ? 4 : 4;
  const t = S / n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = 0.88 + rnd() * 0.2;
      const red = kind === 'sandstone' && (i + j) % 2 === 0;
      const base = kind === 'granite' ? [168, 170, 174] : red ? [176, 98, 74] : [214, 190, 150];
      ctx.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`;
      ctx.fillRect(i * t + 1.5, j * t + 1.5, t - 3, t - 3);
    }
  }
  if (kind === 'granite') speckle(ctx, S, S, rnd, ['rgba(40,40,45,0.35)', 'rgba(250,250,250,0.35)', 'rgba(120,110,105,0.4)'], 2400, 1, 2);
  else blotches(ctx, S, S, rnd, ['rgba(120,70,50,ALPHA)', 'rgba(240,220,190,ALPHA)'], 30, 8, 40, 0.18);
  blotches(ctx, S, S, rnd, ['rgba(40,35,30,ALPHA)'], 16, 8, 30, 0.12);
  return canvasTexture(c);
}

/**
 * Yaowarat's footpaths: dark maroon cement tiles, 40 cm square, pressed with overlapping fans of
 * raised arcs (the city's own tile, from photographs), a few of them newer and redder or patched
 * in grey, dirt in the grooves, cement in the joints (2 m to a repeat). S: pixels across it.
 */
export function pressedTileTexture(S = 1024) {
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(2551);
  const n = 5, t = S / n, u = S / 1024;
  ctx.fillStyle = '#8a7f74';
  ctx.fillRect(0, 0, S, S);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = 0.88 + rnd() * 0.2, r = rnd();
      const base = r < 0.05 ? [116, 108, 102] : r < 0.2 ? [130, 82, 72] : r < 0.42 ? [106, 80, 74] : [117, 81, 75];
      ctx.fillStyle = `rgb(${(base[0] * k) | 0},${(base[1] * k) | 0},${(base[2] * k) | 0})`;
      ctx.fillRect(i * t + 1.6 * u, j * t + 1.6 * u, t - 3.2 * u, t - 3.2 * u);
    }
  }
  // the fans: each one's foot under the two below it, four arcs to a fan; a dark groove and the
  // light its raised edge catches (drawn on a sheet of their own, the lower rows rubbing out what they cover)
  const lay = makeCanvas(S, S), g = lay.getContext('2d');
  const R = t / 2;
  for (let row = -1; row <= n * 2 + 2; row++) {
    const y = row * R;
    for (let q = -1; q <= n + 1; q++) {
      const x = q * t + (row & 1 ? t / 2 : 0);
      g.globalCompositeOperation = 'destination-out';
      g.beginPath();
      g.arc(x, y, R, 0, Math.PI * 2);
      g.fill();
      g.globalCompositeOperation = 'source-over';
      for (let m = 1; m <= 4; m++) {
        const e = (R * m) / 4 - 1.4 * u;
        g.lineWidth = 3.4 * u;
        g.strokeStyle = 'rgba(28,14,12,0.62)';
        g.beginPath();
        g.arc(x, y, e, 0, Math.PI * 2);
        g.stroke();
        g.lineWidth = 2 * u;
        g.strokeStyle = 'rgba(255,214,190,0.2)';
        g.beginPath();
        g.arc(x, y + 0.6 * u, e - 3 * u, Math.PI, Math.PI * 2);
        g.stroke();
      }
    }
  }
  ctx.drawImage(lay, 0, 0);
  // (the joints over them, trodden dirt in some)
  for (let k = 0; k < n; k++) {
    ctx.fillStyle = k % 2 ? 'rgba(74,62,54,0.85)' : 'rgba(126,114,102,0.8)';
    ctx.fillRect(k * t - 1.6 * u, 0, 3.2 * u, S);
    ctx.fillRect(0, k * t - 1.6 * u, S, 3.2 * u);
  }
  ctx.fillRect(S - 1.6 * u, 0, 1.6 * u, S);
  ctx.fillRect(0, S - 1.6 * u, S, 1.6 * u);
  blotches(ctx, S, S, rnd, ['rgba(26,18,16,ALPHA)', 'rgba(26,18,16,ALPHA)', 'rgba(206,176,156,ALPHA)'], 46, 20 * u, 104 * u, 0.22);
  speckle(ctx, S, S, rnd, ['rgba(16,10,10,0.42)', 'rgba(226,206,190,0.22)'], 1500, 1, 3);
  return canvasTexture(c);
}

/** Radial glow sprite (white, alpha falloff). */
export function glowTexture() {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.6)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.15)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return canvasTexture(c, { repeat: false, srgb: false });
}

/** Soft elliptical blob used for fake contact shadows and light pools. */
export function blobTexture() {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return canvasTexture(c, { repeat: false, srgb: false });
}

/**
 * Footprint of a street lamp on the ground: the cos³/r² falloff of a lamp a
 * few metres up (bright under the head, fading smoothly), taken to zero at
 * the edge of the pool mesh. Stored in RGB (light amount), alpha unused.
 */
export function lampPoolTexture() {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const H = 0.62; // lamp height relative to the pool radius
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const x = (i + 0.5) / S - 0.5;
      const y = (j + 0.5) / S - 0.5;
      const r = Math.hypot(x, y) * 2; // 0 centre .. 1 edge
      const falloff = Math.pow((H * H) / (H * H + r * r), 1.5);
      const edge = Math.min(1, Math.max(0, (1 - r) / 0.3));
      const v = Math.round(255 * falloff * edge * edge * (3 - 2 * edge));
      const k = (j * S + i) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = v;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(c, { repeat: false, srgb: false });
}

/**
 * Grey painterly brush-stroke tile (mean ~0.5, seamless). Sampled in world
 * space by the world shader to give every surface a hand-painted grain.
 */
export function brushTexture() {
  const S = 512;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(404);
  ctx.fillStyle = 'rgb(128,128,128)';
  ctx.fillRect(0, 0, S, S);
  blotches(ctx, S, S, rnd, ['rgba(255,255,255,ALPHA)', 'rgba(0,0,0,ALPHA)'], 70, 30, 110, 0.28);
  // layered strokes in a few dominant directions, drawn wrapped for tiling
  const layers = [
    { n: 220, len: 50, w: 12, a: 0.3, alpha: 0.2 },
    { n: 300, len: 30, w: 7, a: -0.5, alpha: 0.2 },
    { n: 380, len: 16, w: 3, a: 1.2, alpha: 0.22 },
  ];
  ctx.lineCap = 'round';
  for (const L of layers) {
    for (let i = 0; i < L.n; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const ang = L.a + (rnd() - 0.5) * 0.5;
      const len = L.len * (0.5 + rnd());
      const light = rnd() < 0.5;
      ctx.strokeStyle = light ? `rgba(255,255,255,${L.alpha})` : `rgba(0,0,0,${L.alpha})`;
      ctx.lineWidth = L.w * (0.5 + rnd());
      for (const ox of [-S, 0, S]) {
        for (const oy of [-S, 0, S]) {
          ctx.beginPath();
          ctx.moveTo(x + ox, y + oy);
          ctx.lineTo(x + ox + Math.cos(ang) * len, y + oy + Math.sin(ang) * len);
          ctx.stroke();
        }
      }
    }
  }
  return canvasTexture(c, { repeat: true, srgb: false, aniso: 4 });
}


/**
 * Marine Drive's Art Deco front: plastered walls, and in every bay a wide
 * opening of steel-framed glass (horizontal glazing bars, the Deco way),
 * deep behind the balconies the builder hangs in front of it. Lit windows
 * in the emissive map, warm.
 */
export function decoFacade(seed = 61) {
  const S = 512;
  const col = makeCanvas(S, S);
  const emi = makeCanvas(S, S);
  const c = col.getContext('2d');
  const e = emi.getContext('2d');
  const rnd = mulberry32(seed);
  const cols = 4;
  const rows = 3;
  const cw = S / cols;
  const rh = S / rows;
  c.fillStyle = '#f2ece0';
  c.fillRect(0, 0, S, S);
  blotches(c, S, S, rnd, ['rgba(165,150,128,ALPHA)', 'rgba(255,255,255,ALPHA)'], 70, 10, 70, 0.22);
  // the monsoon's streaks down the plaster
  strokes(c, S, S, rnd, ['rgba(110,100,90,0.16)'], 170, 34, 3, Math.PI / 2, 0.05);
  e.fillStyle = '#000';
  e.fillRect(0, 0, S, S);
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const x = k * cw;
      const y = r * rh;
      const wx = x + cw * 0.1;
      const wy = y + rh * 0.16;
      const ww = cw * 0.8;
      const wh = rh * 0.66;
      // the glass: dark, a sky-blue sheen at its top
      const wg = c.createLinearGradient(wx, wy, wx, wy + wh);
      wg.addColorStop(0, '#5f7488');
      wg.addColorStop(1, '#262c34');
      c.fillStyle = wg;
      c.fillRect(wx, wy, ww, wh);
      // steel frames: the outline, mullions, the Deco horizontal bars
      c.fillStyle = '#2c3035';
      c.fillRect(wx, wy, ww, 4);
      c.fillRect(wx, wy + wh - 4, ww, 4);
      for (let m = 0; m <= 4; m++) c.fillRect(wx + (ww - 3) * (m / 4), wy, 3, wh);
      for (let h = 1; h < 4; h++) c.fillRect(wx, wy + (wh * h) / 4, ww, 2);
      // curtains half drawn in some
      if (rnd() < 0.4) {
        const side = rnd() < 0.5 ? 0 : 1;
        c.fillStyle = ['rgba(220,200,160,0.85)', 'rgba(190,120,100,0.8)', 'rgba(160,180,170,0.8)'][Math.floor(rnd() * 3)];
        c.fillRect(wx + 3 + side * ww * 0.6, wy + 4, ww * 0.37, wh - 8);
      }
      // the slab's line under the next floor
      c.fillStyle = 'rgba(150,138,120,0.5)';
      c.fillRect(x, y + rh - 5, cw, 5);
      if (rnd() < 0.5) {
        const b = 0.55 + rnd() * 0.45;
        e.fillStyle = `rgba(255,${200 + ((rnd() * 40) | 0)},${130 + ((rnd() * 50) | 0)},${b})`;
        e.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);
        e.fillStyle = 'rgba(0,0,0,0.6)';
        for (let m = 0; m <= 4; m++) e.fillRect(wx + (ww - 3) * (m / 4), wy, 3, wh);
        if (rnd() < 0.5) e.fillRect(wx + 3, wy + 3, ww * 0.45, wh - 6);
      }
    }
  }
  return { map: canvasTexture(col), emissiveMap: canvasTexture(emi) };
}

/**
 * Bombay Gothic (CSMT, the BMC, Churchgate, the Fort): buff Kurla stone in
 * courses with bands of blue-grey basalt at the sills and the arches'
 * springing, paired lancet windows under pointed arches of alternating pale
 * and red stones, a colonnette between, deep reveals, a hood over each arch.
 * 4 bays x 3 floors of 4.5 m.
 */
export function gothicFacade(seed = 73) {
  const S = 512;
  const col = makeCanvas(S, S);
  const emi = makeCanvas(S, S);
  const c = col.getContext('2d');
  const e = emi.getContext('2d');
  const rnd = mulberry32(seed);
  const bays = 4;
  const floors = 3;
  const bw = S / bays;
  const fh = S / floors;
  c.fillStyle = '#e3d1a4';
  c.fillRect(0, 0, S, S);
  // coursed stone, each block a shade off
  for (let yy = 0; yy < S; yy += 14) {
    for (let xx = (yy / 14) % 2 ? -20 : 0; xx < S; xx += 40) {
      const k = 0.9 + rnd() * 0.15;
      c.fillStyle = `rgb(${227 * k | 0},${209 * k | 0},${164 * k | 0})`;
      c.fillRect(xx + 1, yy + 1, 38, 12);
    }
  }
  blotches(c, S, S, rnd, ['rgba(120,100,70,ALPHA)', 'rgba(255,248,230,ALPHA)'], 60, 10, 70, 0.18);
  e.fillStyle = '#000';
  e.fillRect(0, 0, S, S);
  const BASALT = '#76807f';
  for (let f = 0; f < floors; f++) {
    const y = f * fh;
    // the basalt bands: the sill course (and its shadow), a thin one at the arches' springing
    c.fillStyle = BASALT;
    c.fillRect(0, y + fh - 16, S, 11);
    c.fillStyle = 'rgba(40,40,40,0.35)';
    c.fillRect(0, y + fh - 5, S, 5);
    c.fillStyle = 'rgba(118,128,127,0.85)';
    c.fillRect(0, y + fh * 0.36, S, 5);
    for (let b = 0; b < bays; b++) {
      const x = b * bw;
      const cx = x + bw / 2;
      const ww = bw * 0.3; // each lancet
      const gap = bw * 0.08; // the colonnette between them
      const top = y + fh * 0.14; // the arch's crown
      const spring = y + fh * 0.36; // where the arch springs
      const sill = y + fh - 17;
      // the hood over the pair: a pointed arch of alternating pale and red voussoirs
      const R = ww + gap / 2 + 10;
      const arch = (r) => {
        c.beginPath();
        c.moveTo(cx - r, sill);
        c.lineTo(cx - r, spring);
        c.quadraticCurveTo(cx - r, top - 12 + (R - r), cx, top - 14 + (R - r) * 0.6);
        c.quadraticCurveTo(cx + r, top - 12 + (R - r), cx + r, spring);
        c.lineTo(cx + r, sill);
        c.closePath();
      };
      const segs = 9;
      for (let k = 0; k < segs; k++) {
        c.save();
        arch(R);
        c.clip();
        c.fillStyle = k % 2 ? '#b0553f' : '#efe2c0';
        const a0 = Math.PI + (k / segs) * Math.PI;
        const a1 = Math.PI + ((k + 1) / segs) * Math.PI;
        c.beginPath();
        c.moveTo(cx, spring + 30);
        c.arc(cx, spring + 30, R * 3, a0, a1);
        c.closePath();
        c.fill();
        c.restore();
      }
      // the opening: deep reveal, then the two lancets' glass
      c.fillStyle = '#4f453a';
      arch(R - 7);
      c.fill();
      for (const side of [-1, 1]) {
        const lx = side < 0 ? cx - gap / 2 - ww : cx + gap / 2;
        const g = c.createLinearGradient(0, top, 0, sill);
        g.addColorStop(0, '#262b33');
        g.addColorStop(1, '#38404b');
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(lx, sill - 2);
        c.lineTo(lx, spring + 4);
        c.quadraticCurveTo(lx, top + 6, lx + ww / 2, top + 2);
        c.quadraticCurveTo(lx + ww, top + 6, lx + ww, spring + 4);
        c.lineTo(lx + ww, sill - 2);
        c.closePath();
        c.fill();
        // glazing bars
        c.strokeStyle = 'rgba(200,190,160,0.35)';
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(lx + ww / 2, top + 6);
        c.lineTo(lx + ww / 2, sill - 2);
        c.moveTo(lx, (spring + sill) / 2);
        c.lineTo(lx + ww, (spring + sill) / 2);
        c.stroke();
        litWindow(e, rnd, lx + 2, spring + 6, ww - 4, sill - spring - 9, 0.32);
      }
      // the colonnette, and a little quatrefoil over it
      c.fillStyle = '#9aa3a0';
      c.fillRect(cx - gap / 2 + 2, spring - 6, gap - 4, sill - spring + 4);
      c.fillStyle = '#e8dbb8';
      c.beginPath();
      c.arc(cx, top + 4, 5, 0, Math.PI * 2);
      c.fill();
      // pilaster strips between bays
      c.fillStyle = 'rgba(255,248,228,0.45)';
      c.fillRect(x, y, 5, fh - 16);
      c.fillStyle = 'rgba(90,80,60,0.25)';
      c.fillRect(x + 5, y, 2, fh - 16);
    }
  }
  return { map: canvasTexture(col), emissiveMap: canvasTexture(emi) };
}

/**
 * The sea's surface: a tiling normal map of crossing swells and chop (sines
 * on whole periods across the tile, so it repeats without a seam), as RGB
 * normals. Linear data, not a colour.
 */
export function waveNormals(size = 256, seed = 71) {
  const rnd = mulberry32(seed);
  const waves = [];
  for (let k = 0; k < 22; k++) {
    // whole numbers of periods across the tile: it tiles
    const fx = Math.round((rnd() - 0.5) * (k < 6 ? 6 : 22));
    const fy = Math.round((rnd() - 0.5) * (k < 6 ? 6 : 22)) || 1;
    const amp = 1 / Math.pow(Math.hypot(fx, fy), 1.25);
    waves.push([fx, fy, amp, rnd() * Math.PI * 2]);
  }
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let h = 0;
      for (const [fx, fy, a, ph] of waves) {
        const t = ((fx * x + fy * y) / size) * Math.PI * 2 + ph;
        // (sharper crests than troughs: the chop)
        h += a * (Math.sin(t) + 0.25 * Math.sin(2 * t + 0.6));
      }
      H[y * size + x] = h;
    }
  }
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const at = (x, y) => H[((y + size) % size) * size + ((x + size) % size)];
  const k = 2.2; // steepness
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * k;
      const dy = (at(x, y + 1) - at(x, y - 1)) * k;
      const l = Math.hypot(dx, dy, 1);
      const o = (y * size + x) * 4;
      img.data[o] = Math.round(((-dx / l) * 0.5 + 0.5) * 255);
      img.data[o + 1] = Math.round(((-dy / l) * 0.5 + 0.5) * 255);
      img.data[o + 2] = Math.round(((1 / l) * 0.5 + 0.5) * 255);
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(c, { srgb: false, aniso: 4 });
}

// ---------------------------------------------------------------------------
// A Himalayan highway in winter (the Manali track, track/mountainRoad.js): one
// way of the road, its shoulder at u = 0 (the road's real edge, the snow bank
// beyond it), the centre line at u = 1; v along MOUNTAIN_ROAD.len metres.
// Ploughed asphalt, dark and wet in the two wheel paths, grey slush and packed
// snow between them and over the shoulder, a worn white edge line.
// ---------------------------------------------------------------------------
export const MOUNTAIN_ROAD = { width: 5.2, shoulder: 1.3, len: 18 };
export function mountainRoadTexture(seed = 7) {
  const W = 512;
  const H = 1024;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed);
  const { width, shoulder, len } = MOUNTAIN_ROAD;
  const pxM = W / width;
  const pxV = H / len;
  // asphalt: dark, a little blue from the wet
  ctx.fillStyle = '#3a3d44';
  ctx.fillRect(0, 0, W, H);
  blotches(ctx, W, H, rnd, ['rgba(26,28,34,ALPHA)', 'rgba(78,80,90,ALPHA)', 'rgba(58,56,62,ALPHA)'], 80, 20, 110, 0.32);
  strokes(ctx, W, H, rnd, ['rgba(18,20,26,0.18)', 'rgba(110,112,124,0.1)'], 450, 26, 5, Math.PI / 2, 0.25);
  speckle(ctx, W, H, rnd, ['rgba(150,150,160,0.35)', 'rgba(12,12,18,0.4)', 'rgba(120,115,120,0.3)'], 4500, 1, 2.5);
  // the shoulder: gravel and grit over old asphalt
  ctx.fillStyle = 'rgba(120,116,110,0.55)';
  ctx.fillRect(0, 0, shoulder * pxM, H);
  speckle(ctx, shoulder * pxM, H, rnd, ['rgba(170,165,155,0.6)', 'rgba(70,66,62,0.6)', 'rgba(200,198,194,0.5)'], 2600, 1, 3);
  // the wheel paths: wet, near black, polished
  const laneMid = shoulder + (width - shoulder) / 2;
  for (const off of [-0.85, 0.9]) {
    const x = (laneMid + off) * pxM;
    const g = ctx.createLinearGradient(x - 34, 0, x + 34, 0);
    g.addColorStop(0, 'rgba(14,15,20,0)');
    g.addColorStop(0.5, 'rgba(14,15,20,0.42)');
    g.addColorStop(1, 'rgba(14,15,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 34, 0, 68, H);
  }
  // cracks and patches
  ctx.strokeStyle = 'rgba(12,12,16,0.5)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 16; i++) {
    let x = rnd() * W;
    let y = rnd() * H;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x += (rnd() - 0.5) * 30;
      y += rnd() * 25;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // the edge line: white, worn, under snow in places
  const ex = shoulder * pxM;
  ctx.fillStyle = 'rgba(238,238,232,0.85)';
  ctx.fillRect(ex, 0, 0.15 * pxM, H);
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(60,60,70,${0.3 + rnd() * 0.5})`;
    ctx.fillRect(ex + rnd() * 0.15 * pxM - 2, rnd() * H, 3 + rnd() * 6, 3 + rnd() * 14);
  }
  // packed snow and slush: over the shoulder, in a ridge between the wheel
  // paths, and along the centre where the plough's blade leaves a lip
  const snowBand = (u0, u1, alpha, count) => {
    for (let i = 0; i < count; i++) {
      const x = (u0 + rnd() * (u1 - u0)) * pxM;
      const y = rnd() * H;
      const rw = 6 + rnd() * 22;
      const rh = 20 + rnd() * 120;
      const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(rw, rh));
      g.addColorStop(0, `rgba(226,230,236,${alpha * (0.5 + rnd() * 0.5)})`);
      g.addColorStop(1, 'rgba(226,230,236,0)');
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(rw / Math.max(rw, rh), rh / Math.max(rw, rh));
      ctx.translate(-x, -y);
      ctx.fillRect(x - Math.max(rw, rh), y - Math.max(rw, rh), Math.max(rw, rh) * 2, Math.max(rw, rh) * 2);
      ctx.restore();
    }
  };
  snowBand(0, shoulder * 0.85, 0.75, 120);
  snowBand(laneMid - 0.25, laneMid + 0.25, 0.4, 50);
  snowBand(width - 0.45, width - 0.02, 0.55, 60);
  // grit sprayed over everything by the trucks
  speckle(ctx, W, H, rnd, ['rgba(90,84,78,0.35)', 'rgba(40,38,36,0.3)'], 3000, 1, 2);
  return canvasTexture(c);
}

/** The strip between the race's two ways: the dashed centre line, the cones on it (world/manali.js). */
export function mountainCentreTexture(seed = 11) {
  const W = 64;
  const H = 1024;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed);
  const pxV = H / MOUNTAIN_ROAD.len;
  ctx.fillStyle = '#3c3e45';
  ctx.fillRect(0, 0, W, H);
  speckle(ctx, W, H, rnd, ['rgba(150,150,160,0.35)', 'rgba(12,12,18,0.4)'], 600, 1, 2.5);
  // the centre line: 3 m dashes, 6 m gaps (every road in the hills), worn
  for (let y = 0; y < H; y += 9 * pxV) {
    ctx.fillStyle = 'rgba(236,236,230,0.85)';
    ctx.fillRect(W * 0.3, y, W * 0.4, 3 * pxV);
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = `rgba(60,60,70,${0.3 + rnd() * 0.5})`;
      ctx.fillRect(W * 0.3 + rnd() * W * 0.4 - 2, y + rnd() * 3 * pxV, 3 + rnd() * 5, 3 + rnd() * 10);
    }
  }
  // slush along both sides
  for (let i = 0; i < 60; i++) {
    const x = rnd() < 0.5 ? rnd() * W * 0.22 : W - rnd() * W * 0.22;
    const y = rnd() * H;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 30);
    g.addColorStop(0, `rgba(220,224,230,${0.3 + rnd() * 0.3})`);
    g.addColorStop(1, 'rgba(220,224,230,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 30, y - 30, 60, 60);
  }
  return canvasTexture(c);
}

let ASPHALT_DETAIL = null;
/**
 * Old asphalt's wear, as a detail over any road (materials.js paintWorld, `asphalt`):
 * a seamless 8 m tile, mapped by world position. R: how dark the surface is there
 * (x1.3: cracks dark, repair patches a newer darker black, oil stains, the
 * aggregate's pale grains); G, B: the surface's tilt in x and z (the cracks are
 * grooves, a patch's edge a lip), so the low sun and the sky catch them.
 * Data, not colour: kept linear.
 */
export function asphaltDetail() {
  if (ASPHALT_DETAIL) return ASPHALT_DETAIL;
  const S = 1024;
  const rnd = mulberry32(6.919 * 1e4);
  const height = makeCanvas(S, S);
  const hc = height.getContext('2d');
  const albedo = makeCanvas(S, S);
  const ac = albedo.getContext('2d');
  hc.fillStyle = 'rgb(128,128,128)';
  hc.fillRect(0, 0, S, S);
  ac.fillStyle = 'rgb(196,196,196)'; // 1.0 / 1.3
  ac.fillRect(0, 0, S, S);
  // (everything drawn nine times, shifted a tile each way: no seams)
  const wrap = (fn) => {
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      hc.save(); ac.save();
      hc.translate(dx, dy); ac.translate(dx, dy);
      fn();
      hc.restore(); ac.restore();
    }
  };
  // the surface's own unevenness and tone: soft blotches
  for (let k = 0; k < 140; k++) {
    const x = rnd() * S, y = rnd() * S, r = 30 + rnd() * 120;
    const dark = rnd() < 0.5;
    const v = dark ? 0 : 255;
    wrap(() => {
      const g = ac.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${v},${v},${v},${0.05 + rnd() * 0.05})`);
      g.addColorStop(1, `rgba(${v},${v},${v},0)`);
      ac.fillStyle = g;
      ac.fillRect(x - r, y - r, r * 2, r * 2);
    });
  }
  // repair patches: a rougher-cut rectangle of newer, darker asphalt, its edge a little proud
  for (let k = 0; k < 5; k++) {
    const w = 90 + rnd() * 220, h = 70 + rnd() * 180, x = rnd() * S, y = rnd() * S, a = (rnd() - 0.5) * 0.3;
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const t = (i / 10) * Math.PI * 2;
      pts.push([Math.cos(t) * (w / 2) * (Math.abs(Math.cos(t)) > 0.7 ? 1 : 1.05) + (rnd() - 0.5) * 14, Math.sin(t) * (h / 2) + (rnd() - 0.5) * 14]);
    }
    wrap(() => {
      for (const c of [hc, ac]) {
        c.save();
        c.translate(x, y);
        c.rotate(a);
        c.beginPath();
        pts.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
        c.closePath();
        if (c === ac) {
          c.fillStyle = 'rgba(70,70,70,0.32)';
          c.fill();
        } else {
          c.strokeStyle = 'rgb(160,160,160)';
          c.lineWidth = 3;
          c.stroke();
        }
        c.restore();
      }
    });
  }
  // cracks: wandering lines that branch; a groove in the height, dark in the tone
  const crack = (x, y, ang, len, w, depth) => {
    let px = x, py = y;
    for (let i = 0; i < len; i++) {
      ang += (rnd() - 0.5) * 0.9;
      const step = 5 + rnd() * 7;
      const nx = px + Math.cos(ang) * step, ny = py + Math.sin(ang) * step;
      const ww = w * (1 - i / len) + 0.6;
      wrap(() => {
        hc.strokeStyle = `rgb(${128 - depth},${128 - depth},${128 - depth})`;
        hc.lineWidth = ww + 1.5;
        hc.lineCap = 'round';
        hc.beginPath(); hc.moveTo(px, py); hc.lineTo(nx, ny); hc.stroke();
        ac.strokeStyle = 'rgba(30,30,30,0.62)';
        ac.lineWidth = ww;
        ac.lineCap = 'round';
        ac.beginPath(); ac.moveTo(px, py); ac.lineTo(nx, ny); ac.stroke();
      });
      if (rnd() < 0.06 && len - i > 8) crack(nx, ny, ang + (rnd() < 0.5 ? 1 : -1) * (0.6 + rnd() * 0.8), Math.floor((len - i) * 0.5), ww * 0.7, depth * 0.8);
      px = nx;
      py = ny;
    }
  };
  for (let k = 0; k < 9; k++) crack(rnd() * S, rnd() * S, rnd() * Math.PI * 2, 30 + Math.floor(rnd() * 70), 1.8 + rnd() * 1.4, 80);
  // crocodile cracking: a patch of small irregular cells where the surface has fatigued
  for (let k = 0; k < 2; k++) {
    const cx = rnd() * S, cy = rnd() * S, R = 45 + rnd() * 55;
    const cell = 16 + rnd() * 8;
    const n = Math.ceil((R * 2) / cell);
    const jit = [];
    for (let i = 0; i <= n; i++) {
      jit.push([]);
      for (let j = 0; j <= n; j++) jit[i].push([cx - R + i * cell + (rnd() - 0.5) * cell * 0.6, cy - R + j * cell + (rnd() - 0.5) * cell * 0.6]);
    }
    const seg = (a, b) => {
      const mx = (a[0] + b[0]) / 2 - cx, my = (a[1] + b[1]) / 2 - cy;
      if (mx * mx + my * my > R * R * (0.6 + rnd() * 0.4)) return;
      wrap(() => {
        hc.strokeStyle = 'rgb(60,60,60)';
        hc.lineWidth = 2.2;
        hc.beginPath(); hc.moveTo(a[0], a[1]); hc.lineTo(b[0], b[1]); hc.stroke();
        ac.strokeStyle = 'rgba(25,25,25,0.7)';
        ac.lineWidth = 1.4;
        ac.beginPath(); ac.moveTo(a[0], a[1]); ac.lineTo(b[0], b[1]); ac.stroke();
      });
    };
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      if (i < n) seg(jit[i][j], jit[i + 1][j]);
      if (j < n) seg(jit[i][j], jit[i][j + 1]);
    }
  }
  // oil stains and the aggregate's grains
  for (let k = 0; k < 10; k++) {
    const x = rnd() * S, y = rnd() * S, r = 14 + rnd() * 34;
    wrap(() => {
      const g = ac.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(10,10,12,0.35)');
      g.addColorStop(1, 'rgba(10,10,12,0)');
      ac.fillStyle = g;
      ac.beginPath(); ac.ellipse(x, y, r, r * (0.5 + rnd() * 0.5), rnd() * 3, 0, Math.PI * 2); ac.fill();
    });
  }
  for (let k = 0; k < 26000; k++) {
    const x = rnd() * S, y = rnd() * S;
    const v = rnd() < 0.6 ? 215 : 90;
    ac.fillStyle = `rgba(${v},${v},${v},${0.1 + rnd() * 0.14})`;
    ac.fillRect(x, y, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
    hc.fillStyle = `rgba(${v > 128 ? 150 : 110},128,128,0.35)`;
    hc.fillRect(x, y, 1.5, 1.5);
  }
  // pack: R the tone, G/B the tilt from the height (wrapping round the tile's edges)
  const H = hc.getImageData(0, 0, S, S).data;
  const A = ac.getImageData(0, 0, S, S).data;
  const out = makeCanvas(S, S);
  const oc = out.getContext('2d');
  const img = oc.createImageData(S, S);
  const h = (x, y) => H[(((y + S) % S) * S + ((x + S) % S)) * 4] / 255;
  const K = 2.6;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const dx = (h(x + 1, y) - h(x - 1, y)) * K;
      const dr = (h(x, y + 1) - h(x, y - 1)) * K;
      // (world x along the image's x; world z up the image: its rows run the other way)
      img.data[i] = A[i];
      img.data[i + 1] = Math.max(0, Math.min(255, Math.round((-dx * 0.5 + 0.5) * 255)));
      img.data[i + 2] = Math.max(0, Math.min(255, Math.round((dr * 0.5 + 0.5) * 255)));
      img.data[i + 3] = 255;
    }
  }
  oc.putImageData(img, 0, 0);
  ASPHALT_DETAIL = canvasTexture(out, { repeat: true, srgb: false, aniso: 8 });
  return ASPHALT_DETAIL;
}


let AC_TEX = null;
/**
 * An air-conditioner's outdoor unit, its front: a pale grey case, the fan's round
 * grille (rings and spokes over the dark), side louvres, a rust streak under it.
 * The top right corner is plain case, for the box's other faces.
 */
export function acUnitTexture() {
  if (AC_TEX) return AC_TEX;
  const W = 256, H = 192;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  g.fillStyle = '#d6d3ca';
  g.fillRect(0, 0, W, H);
  const cx = 92, cy = 96, R = 70;
  g.fillStyle = '#26272a';
  g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#8f9196';
  g.lineWidth = 3;
  for (let r = 12; r < R; r += 11) { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke(); }
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke();
  }
  g.fillStyle = '#b9b6ad';
  for (let y = 24; y < 170; y += 12) g.fillRect(180, y, 60, 5);
  const grime = g.createLinearGradient(0, 120, 0, H);
  grime.addColorStop(0, 'rgba(90,70,50,0)');
  grime.addColorStop(1, 'rgba(90,70,50,0.45)');
  g.fillStyle = grime;
  g.fillRect(0, 120, W, H - 120);
  g.fillStyle = '#d6d3ca';
  g.fillRect(232, 0, 24, 16);
  AC_TEX = canvasTexture(c, { repeat: false, aniso: 4 });
  return AC_TEX;
}

let GRATE_TEX = null;
/** A gutter's drain grate: a steel frame, dark slots across it, dirt in the corners. */
export function grateTexture() {
  if (GRATE_TEX) return GRATE_TEX;
  const W = 64, H = 128;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  g.fillStyle = '#5f5d58';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#121213';
  for (let y = 10; y < H - 8; y += 9) g.fillRect(8, y, W - 16, 5);
  g.strokeStyle = '#7d7a72';
  g.lineWidth = 3;
  g.strokeRect(2, 2, W - 4, H - 4);
  GRATE_TEX = canvasTexture(c, { repeat: false, aniso: 4 });
  return GRATE_TEX;
}

// A shophouse's rolled steel shutters (world/bandung.js), 14.4 m by 4.4 m of them: four units
// side by side, each a housing box over a corrugated curtain and a rail at its foot; painted
// (the vertex colour tints it), rust running down from the housing, grime at the foot, a tag
// sprayed across one. The ridges' relief is shutterNormal's.
const SHUT_W = 2048, SHUT_H = 640, SHUT_RIDGE = 8, SHUT_TOP = 80, SHUT_FOOT = 22;
let SHUTTER_TEX = null;
export function shutterTexture() {
  if (SHUTTER_TEX) return SHUTTER_TEX;
  const c = makeCanvas(SHUT_W, SHUT_H);
  const g = c.getContext('2d');
  const rnd = mulberry32(4444);
  g.fillStyle = '#e6e3dc';
  g.fillRect(0, 0, SHUT_W, SHUT_H);
  // the curtain's ridges: each a light crest and a dark trough
  for (let y = SHUT_TOP; y < SHUT_H - SHUT_FOOT; y += SHUT_RIDGE) {
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(0, y, SHUT_W, 2);
    g.fillStyle = 'rgba(40,40,40,0.22)';
    g.fillRect(0, y + 5, SHUT_W, 2);
  }
  // the housings over each unit, the rails at their foot, the seam between the units
  g.fillStyle = '#d8d5cc';
  g.fillRect(0, 0, SHUT_W, SHUT_TOP - 6);
  g.fillStyle = 'rgba(30,30,30,0.45)';
  g.fillRect(0, SHUT_TOP - 6, SHUT_W, 6);
  g.fillStyle = '#5c5a55';
  g.fillRect(0, SHUT_H - SHUT_FOOT, SHUT_W, SHUT_FOOT);
  g.fillStyle = '#3c3b38';
  for (const x of [0, SHUT_W / 4 - 3, SHUT_W / 2 - 3, (SHUT_W * 3) / 4 - 3, SHUT_W - 6]) g.fillRect(x, 0, 6, SHUT_H);
  // padlock hasps at the foot of each unit
  for (const x of [SHUT_W * 0.125, SHUT_W * 0.375, SHUT_W * 0.625, SHUT_W * 0.875]) {
    g.fillStyle = '#2a2a2a';
    g.fillRect(x - 10, SHUT_H - SHUT_FOOT - 20, 20, 26);
  }
  // rust runs from the housing, grime rising from the street
  for (let k = 0; k < 80; k++) {
    const x = rnd() * SHUT_W, len = 40 + rnd() * 260, w = 2 + rnd() * 6;
    const gr = g.createLinearGradient(0, SHUT_TOP, 0, SHUT_TOP + len);
    gr.addColorStop(0, `rgba(122,70,38,${0.25 + rnd() * 0.3})`);
    gr.addColorStop(1, 'rgba(122,70,38,0)');
    g.fillStyle = gr;
    g.fillRect(x, SHUT_TOP - 10, w, len);
  }
  const grime = g.createLinearGradient(0, SHUT_H - 170, 0, SHUT_H);
  grime.addColorStop(0, 'rgba(70,58,44,0)');
  grime.addColorStop(1, 'rgba(70,58,44,0.5)');
  g.fillStyle = grime;
  g.fillRect(0, SHUT_H - 170, SHUT_W, 170);
  // a tag sprayed across the third unit (one in four): bold bubble letters in two colours, an outline
  g.save();
  g.translate(SHUT_W * 0.625, SHUT_H * 0.52);
  g.rotate(-0.06);
  g.font = '900 128px "Bangers", "Impact", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 16;
  g.strokeStyle = 'rgba(25,25,35,0.85)';
  g.strokeText('BDG', 0, 0);
  const sp = g.createLinearGradient(-200, 0, 200, 0);
  sp.addColorStop(0, '#e2443c');
  sp.addColorStop(0.5, '#f2b62a');
  sp.addColorStop(1, '#3d9be0');
  g.fillStyle = sp;
  g.fillText('BDG', 0, 0);
  g.restore();
  SHUTTER_TEX = canvasTexture(c, { repeat: true, aniso: 8 });
  return SHUTTER_TEX;
}

let SHUTTER_NRM = null;
/** The shutters' corrugation as a tangent-space normal map: ridges across, the housing and rail flat. */
export function shutterNormal() {
  if (SHUTTER_NRM) return SHUTTER_NRM;
  const W = 8, H = SHUT_H; // (the same down every column: a narrow strip, repeated across)
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    let ny = 0;
    if (y >= SHUT_TOP && y < H - SHUT_FOOT) ny = Math.cos(((y - SHUT_TOP) / SHUT_RIDGE) * Math.PI * 2) * 0.55;
    else if (y >= SHUT_TOP - 6 && y < SHUT_TOP) ny = -0.6; // (the housing's lip, facing down)
    const l = Math.hypot(ny, 1);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      img.data[i] = 128;
      img.data[i + 1] = Math.round((ny / l * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  SHUTTER_NRM = canvasTexture(c, { repeat: true, srgb: false, aniso: 4 });
  return SHUTTER_NRM;
}
