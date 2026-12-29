import { registerBangkokSigns } from './bangkokSigns.js';
import * as THREE from 'three';
import { makeCanvas, canvasTexture, mulberry32 } from './textures.js';

const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const HINDI = '"Baloo 2", "Kohinoor Devanagari", "Devanagari Sangam MN", sans-serif';
const TEKO = '"Teko", "Arial Narrow", sans-serif';
// (Bengaluru's signs: Baloo Tamma 2 is Baloo 2's Kannada sibling; world/bengaluru.js loads it first)
const KANNADA = '"Baloo Tamma 2", "Noto Sans Kannada", "Kannada Sangam MN", "Tunga", sans-serif';
const isKn = (t) => /[\u0C80-\u0CFF]/.test(t);
const SERIF = 'Georgia, "Times New Roman", serif';
const MONO_LED = '"Courier New", Courier, monospace';

/**
 * All signage text lives in one canvas atlas so that every sign in the city
 * shares a single texture (a handful of draw calls instead of hundreds).
 *
 * Signs are laid out in `width`-wide logical pixels and drawn at `scale`:
 * phones get a half-size canvas (a full one is ~4096×5120 — over iOS
 * Safari's 16.7-megapixel canvas limit, and ~190 MB of canvas and GPU memory).
 */
export class SignAtlas {
  constructor(width = 4096, { scale = 1 } = {}) {
    this.width = width;
    this.scale = scale;
    this.requests = [];
    this.items = new Map();
  }

  add(key, w, h, draw) {
    if (this.items.has(key) || this.requests.some((r) => r.key === key)) return;
    this.requests.push({ key, w, h, draw });
  }

  build() {
    const pad = 4;
    const reqs = [...this.requests].sort((a, b) => b.h - a.h);
    let x = 0;
    let y = 0;
    let rowH = 0;
    for (const r of reqs) {
      if (x + r.w + pad > this.width) {
        x = 0;
        y += rowH + pad;
        rowH = 0;
      }
      r.x = x;
      r.y = y;
      x += r.w + pad;
      rowH = Math.max(rowH, r.h);
    }
    const H = Math.ceil((y + rowH + pad) / 256) * 256;
    const s = this.scale;
    const canvas = makeCanvas(Math.round(this.width * s), Math.round(H * s));
    const ctx = canvas.getContext('2d');
    ctx.scale(s, s);
    const inset = 0.5 / s; // half a texel, so neighbours don't bleed in
    for (const r of reqs) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();
      ctx.translate(r.x, r.y);
      r.draw(ctx, r.w, r.h);
      ctx.restore();
      const u0 = (r.x + inset) / this.width;
      const u1 = (r.x + r.w - inset) / this.width;
      const v1 = 1 - (r.y + inset) / H;
      const v0 = 1 - (r.y + r.h - inset) / H;
      this.items.set(r.key, { uv: [u0, v0, u1, v1], w: r.w, h: r.h, aspect: r.w / r.h });
    }
    this.canvas = canvas;
    this.texture = canvasTexture(canvas, { repeat: false, aniso: 8 });
    this.texture.wrapS = this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.requests = [];
    return this.texture;
  }

  get(key) {
    const it = this.items.get(key);
    if (!it) throw new Error('Unknown sign ' + key);
    return it;
  }
}

/**
 * Vertical quad facing direction ry (normal = (sin ry, 0, cos ry)), centred
 * at (cx, cy, cz). Pass `back` to also add the reverse face.
 */
export function addSignQuad(builder, item, cx, cy, cz, w, h, ry, color = null, back = false) {
  const rx = Math.cos(ry);
  const rz = -Math.sin(ry);
  const hw = w / 2;
  const hh = h / 2;
  const [u0, v0, u1, v1] = item.uv;
  const c = color || new THREE.Color(1, 1, 1);
  const bl = [cx - rx * hw, cy - hh, cz - rz * hw];
  const br = [cx + rx * hw, cy - hh, cz + rz * hw];
  const tr = [cx + rx * hw, cy + hh, cz + rz * hw];
  const tl = [cx - rx * hw, cy + hh, cz - rz * hw];
  builder.quad(bl, br, tr, tl, [u0, v0, u1, v0, u1, v1, u0, v1], c, [Math.sin(ry), 0, Math.cos(ry)]);
  if (back) {
    // reverse side reads correctly from behind
    builder.quad(br.slice(), bl.slice(), tl.slice(), tr.slice(), [u0, v0, u1, v0, u1, v1, u0, v1], c, [-Math.sin(ry), 0, -Math.cos(ry)]);
  }
}

/**
 * A sign bent along a curve (round towers, curved flyover fascias). pts are
 * the sign's centre line from the viewer's left to right, each {x, y, z}
 * with y the centre height there; the atlas item is spread along it by
 * arc length, h is the sign's height.
 */
export function addCurvedSign(builder, item, pts, h, color = null) {
  const [u0, v0, u1, v1] = item.uv;
  const c = color || new THREE.Color(1, 1, 1);
  const cum = [0];
  for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z));
  const L = cum[cum.length - 1] || 1;
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k];
    const b = pts[k + 1];
    const ua = u0 + ((u1 - u0) * cum[k]) / L;
    const ub = u0 + ((u1 - u0) * cum[k + 1]) / L;
    builder.quad([a.x, a.y - h / 2, a.z], [b.x, b.y - h / 2, b.z], [b.x, b.y + h / 2, b.z], [a.x, a.y + h / 2, a.z], [ua, v0, ub, v0, ub, v1, ua, v1], c);
  }
}

// ---------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------
function fitFont(ctx, text, maxW, size, weight, family) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  // (two pixels at a time, but for most of the way at once: measuring is what costs)
  const wide = ctx.measureText(text).width;
  if (wide > maxW && s > 12) {
    s -= 2 * Math.max(0, Math.min(Math.floor((s * (1 - maxW / wide)) / 2) - 1, Math.floor((s - 8) / 2) - 1));
    ctx.font = `${weight} ${s}px ${family}`;
  }
  while (ctx.measureText(text).width > maxW && s > 8) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  return s;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Glowing channel letters on a transparent background (for bloom). */
function neonText(text, { color = '#ffffff', family = SANS, weight = 800, italic = false, letterColors = null, size = 0.72 } = {}) {
  return (ctx, w, h) => {
    const s = fitFont(ctx, text, w * 0.94, h * size, weight, family);
    ctx.font = `${italic ? 'italic ' : ''}${weight} ${s}px ${family}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (letterColors) {
      const total = ctx.measureText(text).width;
      let x = w / 2 - total / 2;
      ctx.textAlign = 'left';
      [...text].forEach((ch, i) => {
        ctx.fillStyle = letterColors[i % letterColors.length];
        ctx.fillText(ch, x, h / 2 + s * 0.04);
        x += ctx.measureText(ch).width;
      });
    } else {
      ctx.fillStyle = color;
      ctx.fillText(text, w / 2, h / 2 + s * 0.04);
    }
  };
}

function boardText(lines, { bg = '#1d4fa8', fg = '#ffffff', border = '#ffffff', radius = 18, family = SANS } = {}) {
  return (ctx, w, h) => {
    ctx.fillStyle = bg;
    roundRect(ctx, 3, 3, w - 6, h - 6, radius);
    ctx.fill();
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = Math.max(4, h * 0.035);
      roundRect(ctx, h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12, radius * 0.7);
      ctx.stroke();
    }
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const n = lines.length;
    lines.forEach((ln, i) => {
      const t = typeof ln === 'string' ? { text: ln } : ln;
      const isHindi = /[ऀ-ॿ]/.test(t.text);
      const fam = t.family || (isHindi ? HINDI : isKn(t.text) ? KANNADA : family);
      const slot = (h * 0.84) / n;
      const size = fitFont(ctx, t.text, w * 0.86, slot * (t.scale || 0.78), t.weight || 700, fam);
      ctx.font = `${t.weight || 700} ${size}px ${fam}`;
      ctx.fillStyle = t.color || fg;
      ctx.fillText(t.text, w / 2, h * 0.08 + slot * (i + 0.5) + size * (isHindi ? 0.12 : 0.04));
    });
  };
}

function arrowGlyph(ctx, x, y, s, dir) {
  ctx.save();
  ctx.translate(x, y);
  if (dir === 'uturn') {
    // up the right, over the top, back down the left with a head
    ctx.lineWidth = s * 0.42;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = ctx.fillStyle;
    ctx.beginPath();
    ctx.moveTo(s * 0.45, s);
    ctx.lineTo(s * 0.45, -s * 0.2);
    ctx.arc(0, -s * 0.2, s * 0.45, 0, Math.PI, true);
    ctx.lineTo(-s * 0.45, s * 0.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-s * 0.45, s);
    ctx.lineTo(-s * 0.9, s * 0.3);
    ctx.lineTo(0, s * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }
  ctx.rotate({ up: 0, right: Math.PI / 2, left: -Math.PI / 2, upright: Math.PI / 4, upleft: -Math.PI / 4 }[dir] || 0);
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s * 0.7, -s * 0.2);
  ctx.lineTo(s * 0.25, -s * 0.2);
  ctx.lineTo(s * 0.25, s);
  ctx.lineTo(-s * 0.25, s);
  ctx.lineTo(-s * 0.25, -s * 0.2);
  ctx.lineTo(-s * 0.7, -s * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Indian direction sign: blue (city) or green (NH), bilingual, with arrows. */
function directionSign(rows, bg = '#1a56b8') {
  return (ctx, w, h) => {
    ctx.fillStyle = bg;
    roundRect(ctx, 2, 2, w - 4, h - 4, 16);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 6;
    roundRect(ctx, 10, 10, w - 20, h - 20, 10);
    ctx.stroke();
    const n = rows.length;
    const rh = (h - 30) / n;
    rows.forEach((r, i) => {
      const cy = 15 + rh * (i + 0.5);
      ctx.fillStyle = '#fff';
      arrowGlyph(ctx, 50, cy, rh * 0.3, r.dir);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const s1 = fitFont(ctx, r.en, w - 130, rh * 0.42, 700, SANS);
      ctx.font = `700 ${s1}px ${SANS}`;
      ctx.fillText(r.en, 95, cy - rh * 0.17);
      if (r.hi) {
        const fam = isKn(r.hi) ? KANNADA : HINDI;
        const s2 = fitFont(ctx, r.hi, w - 130, rh * 0.36, 700, fam);
        ctx.font = `700 ${s2}px ${fam}`;
        ctx.fillText(r.hi, 95, cy + rh * 0.22);
      }
      if (i < n - 1) {
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fillRect(30, 15 + rh * (i + 1) - 1, w - 60, 2);
      }
    });
  };
}

/**
 * Over a gate of the Delhi Metro, as over the real ones: white on its blue, the gate's number, the
 * Hindi name, the roundel (the game's own), the English one; the lines' colours along its foot.
 * Drawn to be seen 6.4 wide to 1 high (delhiMetro.js).
 */
const LINE_COLOURS = { yellow: ['#f6c62a'], blue: ['#2f7fe0'], violet: ['#8a4fc0'], airport: ['#e57a1e'], yellowBlue: ['#f6c62a', '#2f7fe0'], yellowViolet: ['#f6c62a', '#8a4fc0'], yellowAirport: ['#f6c62a', '#e57a1e'], blueViolet: ['#2f7fe0', '#8a4fc0'] };
function metroBoard(name, hindi, line, gate) {
  return (ctx, w0, h) => {
    const w = h * 6.4, cols = LINE_COLOURS[line] || LINE_COLOURS.yellow;
    ctx.save();
    ctx.scale(w0 / w, 1);
    ctx.fillStyle = '#123f86';
    ctx.fillRect(0, 0, w, h);
    cols.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect((w * i) / cols.length, h * 0.91, w / cols.length, h * 0.09);
    });
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let x0 = h * 0.14;
    if (gate) {
      ctx.fillStyle = '#ffd21a';
      ctx.fillRect(h * 0.1, h * 0.09, h * 0.74, h * 0.74);
      ctx.fillStyle = '#14181f';
      ctx.font = `900 ${h * 0.66}px ${SANS}`;
      ctx.fillText(String(gate), h * 0.47, h * 0.49);
      x0 = h * 1.0;
    }
    const r = h * 0.35, one = (w - x0 - h * 0.14 - 2 * r - h * 0.28) / 2;
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${fitFont(ctx, hindi, one, h * 0.52, 700, HINDI)}px ${HINDI}`;
    ctx.fillText(hindi, x0 + one / 2, h * 0.5);
    ctx.font = `800 ${fitFont(ctx, name, one, h * 0.5, 800, SANS)}px ${SANS}`;
    ctx.fillText(name, w - h * 0.14 - one / 2, h * 0.48);
    const cx = x0 + one + h * 0.14 + r, cy = h * 0.455;
    for (const [q, f] of [[1, '#ffffff'], [0.86, '#d7262f']]) {
      ctx.fillStyle = f;
      ctx.beginPath();
      ctx.arc(cx, cy, r * q, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${r * 1.1}px ${SANS}`;
    ctx.fillText('M', cx, cy + r * 0.07);
    ctx.restore();
  };
}

function stationBoard(name, hindi, line) {
  const theme = {
    rapid: { band: '#1b62c9', text: '#ffffff', tag: 'RAPID METRO', tagBg: '#f39c12' },
    yellow: { band: '#f6c62a', text: '#1b1b22', tag: 'YELLOW LINE', tagBg: '#1b1b22' },
    interchange: { band: '#1b62c9', text: '#ffffff', tag: 'RAPID METRO  •  YELLOW LINE', tagBg: '#f6c62a' },
    // Delhi Metro (fictionalised styling, generic roundel)
    violet: { band: '#7a3fa8', text: '#ffffff', tag: 'VIOLET LINE', tagBg: '#1b1b22' },
    blue: { band: '#1d5fc4', text: '#ffffff', tag: 'BLUE LINE', tagBg: '#1b1b22' },
    airport: { band: '#e57a1e', text: '#ffffff', tag: 'AIRPORT EXPRESS', tagBg: '#1b1b22' },
    yellowBlue: { band: '#f6c62a', text: '#1b1b22', tag: 'YELLOW LINE  •  BLUE LINE', tagBg: '#1d5fc4' },
    yellowViolet: { band: '#f6c62a', text: '#1b1b22', tag: 'YELLOW LINE  •  VIOLET LINE', tagBg: '#7a3fa8' },
    yellowAirport: { band: '#f6c62a', text: '#1b1b22', tag: 'YELLOW LINE  •  AIRPORT EXPRESS', tagBg: '#e57a1e' },
    blueViolet: { band: '#1d5fc4', text: '#ffffff', tag: 'BLUE LINE  •  VIOLET LINE', tagBg: '#7a3fa8' },
  }[line];
  return (ctx, w, h) => {
    ctx.fillStyle = '#f4f1ea';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = theme.band;
    ctx.fillRect(0, h * 0.08, w, h * 0.66);
    // metro roundel (generic)
    ctx.fillStyle = theme.text;
    ctx.beginPath();
    ctx.arc(h * 0.44, h * 0.41, h * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.band;
    ctx.font = `800 ${h * 0.28}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('M', h * 0.44, h * 0.43);
    ctx.fillStyle = theme.text;
    ctx.textAlign = 'left';
    // (each in its own half of what's left: a long name in one must not run into the other)
    const room = w - h * 0.85 - w * 0.06;
    const s1 = fitFont(ctx, name, room * 0.58, h * 0.36, 800, SANS);
    ctx.font = `800 ${s1}px ${SANS}`;
    ctx.fillText(name, h * 0.85, h * 0.43);
    const s2 = fitFont(ctx, hindi, room * 0.38, h * 0.34, 800, HINDI);
    ctx.font = `800 ${s2}px ${HINDI}`;
    ctx.textAlign = 'right';
    ctx.fillText(hindi, w - h * 0.25, h * 0.47);
    // line tag
    ctx.fillStyle = theme.tagBg;
    ctx.fillRect(0, h * 0.78, w, h * 0.2);
    ctx.fillStyle = theme.tagBg === '#1b1b22' ? '#f6c62a' : theme.tagBg === '#f6c62a' ? '#1b1b22' : '#ffffff';
    ctx.font = `700 ${h * 0.14}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(theme.tag, w / 2, h * 0.885);
  };
}

function shopBoard(en, hi, bg, fg) {
  return (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, bg);
    g.addColorStop(1, shade(bg, -0.25));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = fg;
    const s1 = fitFont(ctx, hi, w * 0.9, h * 0.44, 800, HINDI);
    ctx.font = `800 ${s1}px ${HINDI}`;
    ctx.fillText(hi, w / 2, h * 0.36);
    const s2 = fitFont(ctx, en, w * 0.9, h * 0.3, 700, SANS);
    ctx.font = `700 ${s2}px ${SANS}`;
    ctx.fillText(en.toUpperCase(), w / 2, h * 0.76);
  };
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return '#' + c.getHexString();
}

/** A hoarding: what draw paints, its lines kept inside the frame (a line too long for it is set smaller), and the frame. */
function billboard(draw) {
  return (ctx, w, h) => {
    const m = w * 0.045, own = { fillText: ctx.fillText, strokeText: ctx.strokeText };
    for (const [name, put] of Object.entries(own)) ctx[name] = (text, x, y) => {
      const long = ctx.measureText(text).width, room = ctx.textAlign === 'center' ? 2 * Math.min(x - m, w - m - x) : ctx.textAlign === 'right' ? x - m : w - m - x, font = ctx.font;
      if (long > room) ctx.font = font.replace(/([\d.]+)px/, (_, n) => `${(n * room) / long}px`);
      put.call(ctx, text, x, y);
      ctx.font = font;
    };
    draw(ctx, w, h);
    Object.assign(ctx, own);
    ctx.strokeStyle = '#1b1233';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
  };
}

function speedLimit(n) {
  return (ctx, w, h) => {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.47, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d0202a';
    ctx.lineWidth = w * 0.1;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#111';
    ctx.font = `700 ${w * 0.46}px ${TEKO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(n), w / 2, h * 0.56);
  };
}

function chevronBoard(color = '#ff3fae', bg = '#16102a') {
  return (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = color;
    const n = 4;
    const cw = w / n;
    for (let i = 0; i < n; i++) {
      const x = i * cw + cw * 0.18;
      ctx.beginPath();
      ctx.moveTo(x, h * 0.1);
      ctx.lineTo(x + cw * 0.38, h * 0.1);
      ctx.lineTo(x + cw * 0.78, h * 0.5);
      ctx.lineTo(x + cw * 0.38, h * 0.9);
      ctx.lineTo(x, h * 0.9);
      ctx.lineTo(x + cw * 0.4, h * 0.5);
      ctx.closePath();
      ctx.fill();
    }
  };
}

// ---------------------------------------------------------------------------
// Catalogue
// ---------------------------------------------------------------------------
// Every company and mall here is made up: real trademarks on in-game signs
// get games rejected by portal review.
export const BRANDS = [
  { key: 'coworkadda', text: 'CoWork Adda', color: '#ffffff', family: SANS, weight: 800 },
  { key: 'jugaadco', text: 'Jugaad & Company', color: '#ffffff', family: SERIF, weight: 700 },
  { key: 'signalwala', text: 'signalwala', color: '#ff2a2a', family: SANS, weight: 800 },
  { key: 'khojo', text: 'Khojo', letterColors: ['#ff5a8a', '#ffd23f', '#3ee0c0', '#7c8cff', '#ff8a3d'], family: SANS, weight: 600 },
  { key: 'consultopia', text: 'consultopia', color: '#b45bff', family: SANS, weight: 700 },
  { key: 'hisaab', text: 'Hisaab-Kitaab.', color: '#86e05a', family: SANS, weight: 800 },
  { key: 'taxo', text: 'TAXO', color: '#3b7bff', family: SANS, weight: 900 },
  { key: 'oye', text: 'OYE', color: '#ffe600', family: SANS, weight: 900 },
  { key: 'desiexpress', text: 'DESI EXPRESS', color: '#6fb6ff', family: SANS, weight: 800 },
  { key: 'codekarma', text: 'CodeKarma', color: '#ff8a3d', family: SANS, weight: 700 },
  { key: 'bytebazaar', text: 'Byte Bazaar', color: '#e8e8e8', family: SANS, weight: 600 },
  { key: 'samosatech', text: 'SAMOSA TECH', color: '#4f7bff', family: SANS, weight: 900 },
  { key: 'tiffinwala', text: 'tiffinwala', color: '#ff4057', family: SANS, weight: 900, italic: true },
  { key: 'ghoomo', text: 'Ghoomo', color: '#ff5a4f', family: SANS, weight: 800 },
  { key: 'sojao', text: 'SOJAO', color: '#ff2a2a', family: SANS, weight: 900 },
  { key: 'addaadvisors', text: 'Adda Advisors', color: '#3ddc84', family: SERIF, weight: 700 },
  { key: 'nazaara', text: 'nazaara', color: '#3ee0c0', family: SANS, weight: 700 },
  { key: 'riderani', text: 'RideRani', color: '#ffffff', family: SANS, weight: 700 },
  { key: 'cybercity', text: 'CYBER CITY', color: '#ffd27a', family: SANS, weight: 800 },
  { key: 'cyberadda', text: 'CYBER ADDA', color: '#ff4fd8', family: SANS, weight: 900 },
  { key: 'qubit', text: 'QUBIT', color: '#5aa8ff', family: SANS, weight: 900 },
  { key: 'nimbusoda', text: 'Nimbu Soda Co.', color: '#4aa3ff', family: SANS, weight: 800 },
];

export const MALLS = [
  { key: 'mall_metro', text: 'METRO PLAZA', color: '#ffcf5a' },
  { key: 'mall_sitara', text: 'SITARA MALL', color: '#ff6b9a' },
  { key: 'mall_ambar', text: 'AMBAR MALL', color: '#7ff3ff' },
  { key: 'mall_city', text: 'CITY CENTRE', color: '#b9ff5a' },
];

export const SHOPS = [
  ['Sharma Sweets', 'शर्मा स्वीट्स', '#d32f2f', '#ffe082'],
  ['Gupta General Store', 'गुप्ता जनरल स्टोर', '#1565c0', '#ffffff'],
  ['Raju Chai Stall', 'राजू चाय', '#ff8f00', '#1b1233'],
  ['Bikaner Namkeen', 'बीकानेर नमकीन', '#2e7d32', '#fff59d'],
  ['Jai Mata Di Mobiles', 'जय माता दी मोबाइल', '#6a1b9a', '#ffffff'],
  ['Aggarwal Sweets', 'अग्रवाल स्वीट्स', '#c62828', '#ffffff'],
  ['Lucky Tailors', 'लकी टेलर्स', '#00838f', '#ffffff'],
  ['Shiv Hardware', 'शिव हार्डवेयर', '#ef6c00', '#ffffff'],
  ['Krishna Dhaba', 'कृष्णा ढाबा', '#4e342e', '#ffcc80'],
  ['New Punjab Hotel', 'न्यू पंजाब होटल', '#ad1457', '#ffffff'],
  ['Balaji Medicos', 'बालाजी मेडिकोज़', '#00695c', '#ffffff'],
  ['Om Sai Photostat', 'ॐ साईं फोटोस्टेट', '#f9a825', '#1b1233'],
  ['Ganesh Paan Bhandar', 'गणेश पान भंडार', '#2e7d32', '#ffffff'],
  ['Haryana Handloom', 'हरियाणा हैंडलूम', '#5d4037', '#ffe0b2'],
  ['Chole Bhature Corner', 'छोले भटूरे', '#e65100', '#ffffff'],
  ['Laxmi Jewellers', 'लक्ष्मी ज्वेलर्स', '#b71c1c', '#ffd54f'],
  ['Delhi Darbar', 'दिल्ली दरबार', '#1a237e', '#ffd54f'],
  ['Sadar Bazaar Cloth House', 'सदर बाज़ार क्लॉथ हाउस', '#880e4f', '#ffffff'],
];

// (Gurugram's other direction boards: world/gurugramSheet.js GUIDES)
export const ROAD_SIGNS = {
  // over the way into the Sikanderpur underpass (the drive, 3:12)
  rs_sikanderpur_up: [
    { dir: 'up', en: 'DLF 5, Sector 42-43', hi: 'डी.एल.एफ.-5, सेक्टर 42-43' },
    { dir: 'up', en: 'Raghvendra Marg', hi: 'राघवेंद्र मार्ग' },
  ],
};

/** Direction signs on the Delhi tracks. */
export const DELHI_ROAD_SIGNS = {
  rs_parliament: [
    { dir: 'up', en: 'Parliament House', hi: 'संसद भवन' },
    { dir: 'upright', en: 'Rashtrapati Bhavan', hi: 'राष्ट्रपति भवन' },
  ],
  rs_patel: [
    { dir: 'up', en: 'Connaught Place', hi: 'कनॉट प्लेस' },
    { dir: 'right', en: 'Patel Chowk', hi: 'पटेल चौक' },
  ],
  rs_jantar: [
    { dir: 'uturn', en: 'Jantar Mantar', hi: 'जंतर मंतर' },
  ],
  rs_cp: [
    { dir: 'up', en: 'Connaught Place', hi: 'कनॉट प्लेस' },
    { dir: 'left', en: 'Janpath', hi: 'जनपथ' },
  ],
  rs_ndls: [
    { dir: 'up', en: 'New Delhi Rly Station', hi: 'नई दिल्ली रेलवे स्टेशन' },
    { dir: 'left', en: 'Paharganj', hi: 'पहाड़गंज' },
  ],
  rs_ajmeri: [
    { dir: 'right', en: 'Ajmeri Gate', hi: 'अजमेरी गेट' },
    { dir: 'up', en: 'Minto Road', hi: 'मिंटो रोड' },
  ],
  rs_rb: [
    { dir: 'up', en: 'Rashtrapati Bhavan', hi: 'राष्ट्रपति भवन' },
    { dir: 'right', en: 'Vijay Chowk', hi: 'विजय चौक' },
  ],
  rs_indiagate: [
    { dir: 'up', en: 'India Gate', hi: 'इंडिया गेट' },
    { dir: 'left', en: 'Pragati Maidan', hi: 'प्रगति मैदान' },
  ],
  rs_redfort: [
    { dir: 'up', en: 'Red Fort', hi: 'लाल किला' },
    { dir: 'left', en: 'Chandni Chowk', hi: 'चांदनी चौक' },
  ],
  rs_ringroad: [
    { dir: 'up', en: 'Ring Road', hi: 'रिंग रोड' },
    { dir: 'right', en: 'Rajghat', hi: 'राजघाट' },
  ],
  rs_daryaganj: [
    { dir: 'up', en: 'Daryaganj', hi: 'दरियागंज' },
    { dir: 'right', en: 'Delhi Gate', hi: 'दिल्ली गेट' },
  ],
};

/**
 * Delhi Metro stations near the Delhi tracks (all underground there), by
 * their OpenStreetMap name: Hindi name, line colours; where a lap passes one, the number of the
 * real gate nearest to ours (OpenStreetMap) and how that line builds its gates (delhiMetro.js).
 */
export const DELHI_STATIONS = {
  'Rajiv Chowk': ['राजीव चौक', 'yellowBlue', 5, 'glass'],
  'Patel Chowk': ['पटेल चौक', 'yellow', 3, 'stone'],
  'Central Secretariat': ['केंद्रीय सचिवालय', 'yellowViolet', 5, 'stone'],
  Janpath: ['जनपथ', 'violet'],
  'New Delhi': ['नई दिल्ली', 'yellowAirport', 4, 'glass'],
  'Shivaji Stadium': ['शिवाजी स्टेडियम', 'airport'],
  'Barakhambha Road': ['बाराखंभा रोड', 'blue', 1, 'glass'],
  'Mandi House': ['मंडी हाउस', 'blueViolet'],
  'Lal Quila': ['लाल किला', 'violet', 1, 'steel'],
  'Jama Masjid': ['जामा मस्जिद', 'violet', 4, 'steel'],
  'Delhi Gate': ['दिल्ली गेट', 'violet'],
  'Chandni Chowk': ['चांदनी चौक', 'yellow'],
  'Chawri Bazaar': ['चावड़ी बाज़ार', 'yellow'],
  'Seva Teerth': ['सेवा तीर्थ', 'yellow', 4, 'stone'],
  'Khan Market': ['ख़ान मार्केट', 'violet'],
  ITO: ['आई.टी.ओ.', 'violet'],
  'Supreme Court': ['सुप्रीम कोर्ट', 'blue'],
  'Ramakrishna Ashram Marg': ['रामकृष्ण आश्रम मार्ग', 'blue'],
};
export const stationKey = (name) => 'dst_' + name.toLowerCase().replace(/[^a-z]+/g, '');

export const SLOGANS = [
  { key: 'sl_speed', text: 'SPEED THRILLS BUT KILLS' },
  { key: 'sl_horn', text: 'HORN NOT OK PLEASE' },
  { key: 'sl_lane', text: 'LANE DRIVING IS SANE DRIVING' },
  { key: 'sl_slow', text: 'DRIVE SLOW, LIVE LONG' },
];
export const DELHI_SLOGANS = [
  { key: 'sl_delhi_lane', text: 'DILLI KI SADAK, LANE MEIN CHALEN' },
  { key: 'sl_delhi_belt', text: 'BELT LAGAO, GHAR JAO' },
];

// the protest at Jantar Mantar: what any dharna there carries. Kept generic on
// purpose — no party, person or cause — so the scene is about the place.
export const PLACARDS = [
  ['हमें न्याय चाहिए', '#ffffff', '#c62828'],
  ['WE WANT JUSTICE', '#1b1b22', '#ffeb3b'],
  ['आवाज़ उठाओ', '#ffffff', '#1565c0'],
  ['हमारी माँगें पूरी करो', '#1b1b22', '#ffffff'],
  ['शांतिपूर्ण धरना', '#ffffff', '#2e7d32'],
  ['इंक़लाब ज़िंदाबाद', '#ffeb3b', '#b71c1c'],
  ['JAI HIND', '#ffffff', '#ff7a00'],
  ['HEAR US', '#ffffff', '#6a1b9a'],
];

/** A (made-up) developer's wordmark on a white panel (tower crowns and pillars). */
function towerLogo(ctx, w, h) {
  ctx.fillStyle = '#f7f5f0';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const s = fitFont(ctx, 'GGN', w * 0.6, h * 0.62, 900, SANS);
  ctx.font = `900 ${s}px ${SANS}`;
  ctx.fillStyle = '#1d2d5c';
  ctx.fillText('GGN', w * 0.44, h * 0.52);
  // a little red tower after the letters
  const x = w * 0.44 + ctx.measureText('GGN').width / 2 + w * 0.035;
  ctx.fillStyle = '#d32330';
  ctx.fillRect(x, h * 0.3, h * 0.12, h * 0.42);
  ctx.fillRect(x + h * 0.15, h * 0.44, h * 0.1, h * 0.28);
}

/** Brushed-steel lowercase lettering, cut out (drawn on transparent). */
function coworkLetters(ctx, w, h) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const s = fitFont(ctx, 'cowork', w * 0.9, h * 0.8, 800, SANS);
  ctx.font = `800 ${s}px ${SANS}`;
  const g = ctx.createLinearGradient(0, h * 0.2, 0, h * 0.8);
  g.addColorStop(0, '#6c7078');
  g.addColorStop(1, '#3a3d44');
  ctx.fillStyle = g;
  ctx.fillText('cowork', w / 2, h * 0.5);
}

/** Chequered start/finish banner with the grand prix's name. */
function startBanner(title, colors = ['#ff4f8b', '#ff8a3d']) {
  return (ctx, w, h) => {
    const sq = h / 4;
    for (let i = 0; i < w / sq; i++) {
      for (let j = 0; j < 4; j++) {
        if (i > 3 && i < w / sq - 4) continue;
        ctx.fillStyle = (i + j) % 2 ? '#111' : '#fff';
        ctx.fillRect(i * sq, j * sq, sq, sq);
      }
    }
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, colors[0]);
    g.addColorStop(1, colors[1]);
    ctx.fillStyle = g;
    ctx.fillRect(sq * 4, 0, w - sq * 8, h);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const s = fitFont(ctx, title, w - sq * 10, h * 0.62, 400, '"Bangers", Impact, sans-serif');
    ctx.font = `400 ${s}px "Bangers", Impact, sans-serif`;
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#1b1233';
    ctx.strokeText(title, w / 2, h * 0.54);
    ctx.fillText(title, w / 2, h * 0.54);
  };
}

/**
 * Register every sign a city uses. The atlas holds one city's signs at a
 * time (World rebuilds it when the race moves to the other city): the
 * shared ones, plus Gurugram's or Delhi's own.
 */
export function registerSigns(atlas, city = 'gurugram') {
  const gurugram = city === 'gurugram';
  for (const b of BRANDS) atlas.add('brand_' + b.key, 1024, 176, neonText(b.text, b));
  for (const m of MALLS) atlas.add(m.key, 1024, 176, neonText(m.text, { color: m.color, weight: 900 }));
  SHOPS.forEach(([en, hi, bg, fg], i) => atlas.add('shop_' + i, 512, 144, shopBoard(en, hi, bg, fg)));
  if (gurugram) {
    for (const [key, rows] of Object.entries(ROAD_SIGNS)) atlas.add(key, 640, 320, directionSign(rows));
  }
  for (const s of SLOGANS) atlas.add(s.key, 768, 160, boardText([s.text], { bg: '#f6c62a', fg: '#1b1b22', border: '#1b1b22', radius: 10 }));
  atlas.add('speed40', 256, 256, speedLimit(40));
  // a shortcut's way in, off the race road on the left or the right
  atlas.add('shortcut_l', 640, 220, boardText([{ text: '← SHORTCUT', scale: 0.78 }, { text: 'शॉर्टकट', scale: 0.62 }], { bg: '#f6c62a', fg: '#1b1b22', border: '#1b1b22', radius: 12 }));
  atlas.add('shortcut_r', 640, 220, boardText([{ text: 'SHORTCUT →', scale: 0.78 }, { text: 'शॉर्टकट', scale: 0.62 }], { bg: '#f6c62a', fg: '#1b1b22', border: '#1b1b22', radius: 12 }));
  // street furniture (streetProps.js)
  atlas.add('bus_stop', 512, 150, boardText(['BUS STOP', { text: 'बस स्टॉप', scale: 0.72 }], { bg: '#1d5fbf', fg: '#ffffff', border: '#ffffff', radius: 10 }));
  atlas.add('men_at_work', 512, 150, boardText(['MEN AT WORK', { text: 'काम चालू है', scale: 0.72 }], { bg: '#f6c62a', fg: '#1b1b22', border: '#1b1b22', radius: 10 }));
  atlas.add('chevron', 512, 128, chevronBoard('#ff3fae'));
  atlas.add('chevron_y', 512, 128, chevronBoard('#ffd23f'));
  // (the Doomsday event's three worlds share one atlas, 'doomsday', every one's signs in it: a
  // portal swaps worlds within a frame, World.unpark, with no atlas to rebuild)
  const event = city === 'doomsday';
  // (Doom City's, the Doomsday event's: green on black, as the storm is)
  if (city === 'doom' || event) {
    atlas.add('chevron_g', 512, 128, chevronBoard('#3cff86', '#07130b'));
    atlas.add('banner_start_doom', 1536, 200, startBanner('DOOMSDAY  ·  DOOM CITY', ['#0b4a2a', '#1d8f4f']));
  }
  // (Sky City's, World 2: cyan on night blue)
  if (city === 'sky' || event) {
    atlas.add('chevron_c', 512, 128, chevronBoard('#5ff2ff', '#0b1430'));
    atlas.add('banner_start_sky', 1536, 200, startBanner('DOOMSDAY  ·  SKY CITY', ['#23306e', '#5b3fa8']));
  }
  // (the Collision's, World 3: white on red, the barrier boards of the user's reference, 12 Dec)
  if (city === 'rift' || event) {
    atlas.add('chevron_r', 512, 128, chevronBoard('#fff4ee', '#c8121f'));
    atlas.add('banner_start_rift', 1536, 200, startBanner('DOOMSDAY  ·  THE COLLISION', ['#5a0a1c', '#b0263e']));
  }
  if (gurugram) registerGurugramStations(atlas);
  atlas.add('temple_shiv_big', 768, 176, boardText(['प्राचीन शिव मंदिर', { text: 'PRACHEEN SHIV MANDIR', scale: 0.62 }], { bg: '#ff7a00', fg: '#fff8e1', border: '#b71c1c' }));
  // landmark places from the map: hospitals and hotels (generic, no brands)
  atlas.add('place_hospital', 768, 176, boardText(['HOSPITAL', { text: 'अस्पताल', scale: 0.7 }], { bg: '#ffffff', fg: '#c62828', border: '#c62828', radius: 8 }));
  atlas.add('place_hotel', 1024, 176, neonText('HOTEL', { color: '#ffd27a', weight: 900 }));
  atlas.add('place_civic', 1024, 176, boardText(['सामुदायिक भवन', { text: 'COMMUNITY HALL', scale: 0.62 }], { bg: '#f7f3e4', fg: '#1b3f92', border: '#7d3323', radius: 6 }));
  atlas.add('temple_hanuman', 512, 144, boardText(['श्री हनुमान मंदिर'], { bg: '#e65100', fg: '#fff8e1', border: '#ffd54f' }));
  atlas.add('temple_shiv', 512, 144, boardText(['ॐ नमः शिवाय'], { bg: '#c62828', fg: '#fff8e1', border: '#ffd54f' }));
  if (gurugram) {
    atlas.add('tower_logo', 512, 224, towerLogo);
    atlas.add('cowork', 1024, 240, coworkLetters);
    atlas.add('toll_name', 1536, 176, boardText([{ text: 'SIRHAUL BORDER TOLL PLAZA  •  NH-48', scale: 0.62 }, { text: 'सरहौल बॉर्डर टोल प्लाज़ा', scale: 0.7 }], { bg: '#1d7a44', fg: '#ffffff', border: '#ffffff', radius: 8 }));
    atlas.add('banner_start', 1536, 200, startBanner('GURUGRAM GRAND PRIX'));
    atlas.add('banner_iffco', 1536, 200, neonText('IFFCO CHOWK FLYOVER', { color: '#7ff3ff', weight: 900 }));
    atlas.add('banner_shankar', 1536, 200, neonText('SHANKAR CHOWK U-TURN', { color: '#7ff3ff', weight: 900 }));
    atlas.add('banner_uturn', 1536, 200, neonText('SIRHAUL U-TURN FLYOVER', { color: '#7ff3ff', weight: 900 }));
    atlas.add('banner_nh48', 1536, 200, neonText('NH-48  DELHI – GURUGRAM', { color: '#ffd27a', weight: 900 }));
    atlas.add('welcome', 1536, 200, boardText([{ text: 'WELCOME TO MILLENNIUM CITY', scale: 0.55 }, { text: 'GURUGRAM  •  गुरुग्राम', scale: 0.8 }], { bg: '#0f7a3c', fg: '#fff', border: '#fff' }));
  } else if (city === 'mumbai') registerMumbaiSigns(atlas);
  else if (city === 'bengaluru') registerBengaluruSigns(atlas);
  else if (city === 'manali') registerManaliSigns(atlas);
  else if (city === 'bandung') registerBandungSigns(atlas);
  else if (city === 'kolkata') registerKolkataSigns(atlas);
  else if (city === 'bangkok') registerBangkokSigns(atlas, startBanner);
  else registerDelhiSigns(atlas);
  registerBillboards(atlas, gurugram, city);
}

function registerGurugramStations(atlas) {
  atlas.add('st_rapid_cyber', 1280, 240, stationBoard('CYBER CITY', 'साइबर सिटी', 'rapid'));
  atlas.add('st_sikanderpur', 1280, 240, stationBoard('SIKANDERPUR', 'सिकंदरपुर', 'interchange'));
  atlas.add('st_mgroad', 1280, 240, stationBoard('M.G. ROAD', 'एम. जी. रोड', 'yellow'));
  // Rapid Metro stations round Cyber City (on their real sites, from the map data)
  atlas.add('st_moulsari', 1280, 240, stationBoard('MOULSARI AVENUE', 'मौलसरी एवेन्यू', 'rapid'));
  atlas.add('st_belvedere', 1280, 240, stationBoard('BELVEDERE TOWERS', 'बेल्वेडियर टावर्स', 'rapid'));
  atlas.add('st_phase1', 1280, 240, stationBoard('PHASE 1', 'फेज़ 1', 'rapid'));
  atlas.add('st_phase2', 1280, 240, stationBoard('PHASE 2', 'फेज़ 2', 'rapid'));
  atlas.add('st_phase3', 1280, 240, stationBoard('PHASE 3', 'फेज़ 3', 'rapid'));
}

/** Billboards (fictional ads), every city. */
function registerBillboards(atlas, gurugram, city = gurugram ? 'gurugram' : 'delhi') {
  const mumbai = city === 'mumbai';
  const blr = city === 'bengaluru';
  // Billboards (fictional ads)
  atlas.add('bb_chai', 1024, 512, billboard((ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#ffb300');
    g.addColorStop(1, '#ff6f00');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(w * 0.22, h * 0.55, w * 0.13, h * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8d5524';
    ctx.beginPath();
    ctx.ellipse(w * 0.22, h * 0.42, w * 0.11, h * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b1233';
    ctx.textAlign = 'left';
    ctx.font = `400 ${h * 0.24}px "Bangers", Impact, sans-serif`;
    ctx.fillText('RAJU CHAI', w * 0.42, h * 0.38);
    ctx.font = `800 ${h * 0.16}px ${HINDI}`;
    ctx.fillText('एक कप, दो दोस्त', w * 0.42, h * 0.6);
    ctx.font = `700 ${h * 0.1}px ${SANS}`;
    ctx.fillText('Since 1987  •  Only ₹10', w * 0.42, h * 0.8);
  }));
  atlas.add('bb_realestate', 1024, 512, billboard((ctx, w, h) => {
    ctx.fillStyle = '#0d1b3e';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3a6fd8';
    for (let i = 0; i < 6; i++) ctx.fillRect(w * 0.62 + i * 55, h * (0.2 + (i % 3) * 0.08), 40, h);
    ctx.fillStyle = '#ffd54f';
    ctx.textAlign = 'left';
    ctx.font = `800 ${h * 0.12}px ${SANS}`;
    ctx.fillText('LUXURY 3 BHK', w * 0.06, h * 0.25);
    ctx.fillStyle = '#fff';
    ctx.font = `400 ${h * 0.22}px "Bangers", Impact, sans-serif`;
    ctx.fillText('from ₹4.99 Cr*', w * 0.06, h * 0.52);
    ctx.font = `600 ${h * 0.08}px ${SANS}`;
    ctx.fillText(`${gurugram ? 'Golf Course Extension' : mumbai ? 'Worli Sea Face' : blr ? 'Off Outer Ring Road' : 'Greater Kailash'}  •  Possession 2031`, w * 0.06, h * 0.7);
    ctx.fillStyle = '#9fb3d9';
    ctx.font = `500 ${h * 0.06}px ${SANS}`;
    ctx.fillText('*Terms, conditions & traffic apply', w * 0.06, h * 0.86);
  }));
  atlas.add('bb_samosa', 1024, 512, billboard((ctx, w, h) => {
    ctx.fillStyle = '#c62828';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f5b041';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      const x = w * (0.66 + i * 0.1);
      ctx.moveTo(x, h * 0.25);
      ctx.lineTo(x + w * 0.1, h * 0.75);
      ctx.lineTo(x - w * 0.1, h * 0.75);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.font = `400 ${h * 0.26}px "Bangers", Impact, sans-serif`;
    ctx.fillText('SAMOSA', w * 0.06, h * 0.38);
    ctx.fillText('EXPRESS', w * 0.06, h * 0.64);
    ctx.font = `700 ${h * 0.09}px ${SANS}`;
    ctx.fillText('Hot. Crispy. Faster than your auto.', w * 0.06, h * 0.84);
  }));
  atlas.add('bb_bollywood', 1024, 512, billboard((ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#2b0f54');
    g.addColorStop(1, '#ab1f65');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `hsla(${280 + Math.random() * 80},90%,70%,0.6)`;
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, 3 + Math.random() * 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffd23f';
    ctx.textAlign = 'center';
    ctx.font = `400 ${h * 0.24}px "Bangers", Impact, sans-serif`;
    ctx.fillText('BOLLYWOOD NIGHTS', w / 2, h * 0.45);
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${h * 0.11}px ${SANS}`;
    ctx.fillText(`LIVE @ ${gurugram ? 'CYBER' : mumbai ? 'BANDRA' : blr ? '12TH MAIN' : 'CP'} ADDA  •  EVERY FRIDAY`, w / 2, h * 0.7);
  }));
  atlas.add('bb_autorush', 1024, 512, billboard((ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#ff4f8b');
    g.addColorStop(1, '#ff8a3d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffd23f';
    ctx.textAlign = 'center';
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#1b1233';
    ctx.font = `400 ${h * 0.34}px "Bangers", Impact, sans-serif`;
    ctx.strokeText('AUTO RUSH', w / 2, h * 0.46);
    ctx.fillText('AUTO RUSH', w / 2, h * 0.46);
    ctx.fillStyle = '#fff';
    ctx.font = `800 ${h * 0.13}px ${HINDI}`;
    ctx.fillText('तेज़ चलो, सुरक्षित चलो', w / 2, h * 0.72);
    ctx.font = `700 ${h * 0.08}px ${SANS}`;
    ctx.fillText(`${gurugram ? 'GURUGRAM' : mumbai ? 'MUMBAI' : blr ? 'BENGALURU' : city === 'bandung' ? 'BANDUNG' : city === 'kolkata' ? 'KOLKATA' : city === 'bangkok' ? 'BANGKOK' : 'DELHI'} GRAND PRIX 2026`, w / 2, h * 0.88);
  }));
  atlas.add('bb_namaste', 1024, 512, billboard((ctx, w, h) => {
    ctx.fillStyle = '#fff3e0';
    ctx.fillRect(0, 0, w, h);
    const colors = ['#ff9933', '#ffffff', '#138808'];
    colors.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(0, (h / 3) * i, w * 0.08, h / 3);
    });
    ctx.fillStyle = '#1b1233';
    ctx.textAlign = 'center';
    ctx.font = `800 ${h * 0.26}px ${blr ? KANNADA : HINDI}`;
    ctx.fillText(gurugram ? 'नमस्ते गुरुग्राम' : mumbai ? 'नमस्कार मुंबई' : blr ? 'ನಮಸ್ಕಾರ ಬೆಂಗಳೂರು' : 'नमस्ते दिल्ली', w * 0.54, h * 0.48);
    ctx.font = `700 ${h * 0.1}px ${SANS}`;
    ctx.fillText(gurugram ? 'The Millennium City welcomes you' : mumbai ? 'The city of dreams welcomes you' : blr ? 'The Garden City welcomes you' : 'The heart of India welcomes you', w * 0.54, h * 0.74);
  }));
}

// invented shop fascias for the Connaught Place colonnades
export const CP_SHOPS = [
  ['CIRCLE CAFÉ', '#1b1b22', '#ffd27a'],
  ['JANPATH EMPORIUM', '#7a1f2b', '#fff3d6'],
  ['RADIAL BOOKS', '#0f4c81', '#ffffff'],
  ['KULFI CORNER', '#f2f0ea', '#c62828'],
  ['COLONNADE CLOTHING', '#1b1b22', '#ffffff'],
  ['INNER CIRCLE OPTICALS', '#ffffff', '#1d5fc4'],
  ['CHAAT CENTRAL', '#ff7a00', '#ffffff'],
  ['SHAHI SHOES', '#4a148c', '#ffd54f'],
  ['DILLI DENIM', '#0d47a1', '#ffffff'],
  ['PURANI KITAAB', '#3e2723', '#ffcc80'],
  // (invented, in the colours CP's frontages carry: no real brand)
  ['CHAI SUTTA', '#0f6b3c', '#ffffff'],
  ['RAJA TAILORS', '#b71c1c', '#fff3d6'],
  ['MOTI MAHAL SWEETS', '#ffd54f', '#7a1f12'],
  ['GALAXY MOBILES', '#c62828', '#ffffff'],
  ['KHAN BROS JEWELLERS', '#1b1b22', '#e8c06a'],
  ['ROYAL BANK OF DILLI', '#0d3c78', '#ffffff'],
  ['PIZZA PALACE', '#d32f2f', '#ffeb3b'],
  ['SURYA WATCHES', '#ffffff', '#b71c1c'],
  ['NEW BOMBAY CLOTH HOUSE', '#fff8e1', '#1b5e20'],
  ['THE GARMENT CO.', '#212121', '#f5f5f5'],
  ['DOSA EXPRESS', '#2e7d32', '#ffeb3b'],
  ['VIVA ELECTRONICS', '#1565c0', '#ffffff'],
  ['CP TRAVELS', '#ffffff', '#0d47a1'],
  ['GUPTA MEDICOS', '#e53935', '#ffffff'],
  ['BEANS & BREW', '#4e342e', '#fff3e0'],
  ['SPORTS ZONE', '#000000', '#ffca28'],
  ['MEHTA OPTICIANS', '#f5f5f5', '#c62828'],
  ['SHREE LEATHER', '#6d4c41', '#ffffff'],
  ['ICE CREAM PARLOUR', '#f8bbd0', '#880e4f'],
  ['DELHI STATIONERS', '#fbc02d', '#1a237e'],
];

/** Cloth banner: tied between poles, bold Devanagari over English. */
function clothBanner(hi, en, { bg = '#fffaf0', fg = '#b71c1c', fg2 = '#1b1b22' } = {}) {
  return (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // creases
    for (let x = 0; x < w; x += 96) {
      ctx.fillStyle = 'rgba(0,0,0,0.05)';
      ctx.fillRect(x, 0, 30, h);
    }
    ctx.fillStyle = '#ff7a00';
    ctx.fillRect(0, 0, w, h * 0.08);
    ctx.fillStyle = '#138808';
    ctx.fillRect(0, h * 0.92, w, h * 0.08);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const s1 = fitFont(ctx, hi, w * 0.92, h * 0.46, 800, HINDI);
    ctx.font = `800 ${s1}px ${HINDI}`;
    ctx.fillStyle = fg;
    ctx.fillText(hi, w / 2, h * 0.38);
    const s2 = fitFont(ctx, en, w * 0.92, h * 0.26, 800, SANS);
    ctx.font = `800 ${s2}px ${SANS}`;
    ctx.fillStyle = fg2;
    ctx.fillText(en, w / 2, h * 0.74);
  };
}

/** Barricade panel: black-and-yellow, Delhi Police lettering. */
function barricadePanel(ctx, w, h) {
  ctx.fillStyle = '#f2c230';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1b1b22';
  for (let x = -h; x < w + h; x += h * 0.7) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + h * 0.35, h);
    ctx.lineTo(x + h * 0.35 + h * 0.3, h * 0.72);
    ctx.lineTo(x + h * 0.3, h * 0.72);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#c62828';
  ctx.fillRect(0, 0, w, h * 0.1);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1b1b22';
  const s = fitFont(ctx, 'DELHI POLICE', w * 0.6, h * 0.4, 900, SANS);
  ctx.font = `900 ${s}px ${SANS}`;
  ctx.fillText('DELHI POLICE', w * 0.36, h * 0.42);
  const s2 = fitFont(ctx, 'दिल्ली पुलिस', w * 0.34, h * 0.4, 800, HINDI);
  ctx.font = `800 ${s2}px ${HINDI}`;
  ctx.fillStyle = '#c62828';
  ctx.fillText('दिल्ली पुलिस', w * 0.82, h * 0.46);
}

/** Delhi's own signs (drawn a little smaller than Gurugram's: there are a lot of them). */
function registerDelhiSigns(atlas) {
  for (const [key, rows] of Object.entries(DELHI_ROAD_SIGNS)) atlas.add(key, 640, 320, directionSign(rows));
  for (const s of DELHI_SLOGANS) atlas.add(s.key, 768, 160, boardText([s.text], { bg: '#f6c62a', fg: '#1b1b22', border: '#1b1b22', radius: 10 }));
  atlas.add('banner_start_delhi', 1536, 200, startBanner('DELHI GRAND PRIX'));
  atlas.add('banner_ndls', 1536, 200, neonText('NEW DELHI STATION FLYOVER', { color: '#7ff3ff', weight: 900 }));
  for (const [name, [hi, line, gate]] of Object.entries(DELHI_STATIONS)) atlas.add(stationKey(name), 768, 144, metroBoard(name, hi, line, gate));
  PLACARDS.forEach(([text, fg, bg], i) => atlas.add('placard_' + i, 256, 128, boardText([text], { bg, fg, border: null, radius: 6 })));
  CP_SHOPS.forEach(([text, bg, fg], i) => atlas.add('cpshop_' + i, 512, 96, boardText([{ text, weight: 800, scale: 0.7 }], { bg, fg, border: null, radius: 4 })));
  atlas.add('dharna_banner', 1024, 176, clothBanner('धरना स्थल • जंतर मंतर', 'DHARNA STHAL  •  JANTAR MANTAR'));
  atlas.add('barricade', 512, 112, barricadePanel);
  atlas.add('police_side', 512, 112, boardText([{ text: 'DELHI POLICE', weight: 900, scale: 0.6 }, { text: 'दिल्ली पुलिस', scale: 0.55 }], { bg: '#f4f4f2', fg: '#123c8c', border: '#c62828', radius: 4 }));
  atlas.add('jantar_board', 512, 128, boardText([{ text: 'JANTAR MANTAR', weight: 800, scale: 0.62 }, { text: 'जंतर मंतर  •  1724', scale: 0.6 }], { bg: '#5d3a1f', fg: '#fff3d6', border: '#e0c08a', radius: 10 }));
  // New Delhi station's name, Hindi, the railway's roundel, English, Urdu: on
  // a cream board; white on the blue box over the Paharganj porch; and as
  // dark letters alone (no board: the 'cut' material) along Ajmeri Gate's roof
  const ndlsName = (bg, fg, ring, ringText) => (ctx, w, h) => {
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = fg;
    const s1 = fitFont(ctx, 'नई दिल्ली', w * 0.3, h * 0.62, 800, HINDI);
    ctx.font = `800 ${s1}px ${HINDI}`;
    ctx.fillText('नई दिल्ली', w * 0.2, h * 0.56);
    const s2 = fitFont(ctx, 'NEW DELHI', w * 0.36, h * 0.6, 900, SANS);
    ctx.font = `900 ${s2}px ${SANS}`;
    ctx.fillText('NEW DELHI', w * 0.56, h * 0.54);
    ctx.font = `700 ${h * 0.5}px ${SANS}`;
    ctx.fillText('نئی دہلی', w * 0.86, h * 0.54);
    // a railway roundel between the Hindi and English
    ctx.beginPath();
    ctx.arc(w * 0.355, h * 0.5, h * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = ring;
    ctx.fill();
    ctx.fillStyle = ringText;
    ctx.font = `900 ${h * 0.3}px ${SANS}`;
    ctx.fillText('IR', w * 0.355, h * 0.52);
  };
  atlas.add('ndls_name', 1024, 128, ndlsName('#f7e7b6', '#7a1f12', '#b71c1c', '#f7e7b6'));
  atlas.add('ndls_name_blue', 1024, 128, ndlsName('#1e5fae', '#ffffff', '#c62828', '#ffffff'));
  atlas.add('ndls_letters', 1024, 128, ndlsName(null, '#4a2a1c', '#c0392b', '#f3e3c8'));
  // Rajiv Chowk's gate boards (the metro's blue, Hindi over English, the gate's number)
  for (let n = 1; n <= 8; n++) atlas.add('rc_gate_' + n, 384, 192, boardText([{ text: 'राजीव चौक मेट्रो स्टेशन', scale: 0.5 }, { text: 'RAJIV CHOWK METRO STATION', weight: 800, scale: 0.42 }, { text: 'GATE NO. ' + n, weight: 900, scale: 0.6 }], { bg: '#1d4fa8', fg: '#ffffff', border: '#ffffff', radius: 6 }));
  // petrol pumps (CP has several in its blocks): an invented company, no real brand
  atlas.add('fuel_fascia', 1024, 112, boardText([{ text: 'DILLI FUELS  •  दिल्ली फ़्यूल्स', weight: 900, scale: 0.66 }], { bg: '#f4f2ea', fg: '#0f5f3a', border: '#f2b21b', radius: 4 }));
  atlas.add('fuel_price', 320, 448, (ctx, w, h) => {
    ctx.fillStyle = '#0f5f3a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f2b21b';
    ctx.fillRect(0, 0, w, h * 0.2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0f5f3a';
    ctx.font = `900 ${h * 0.1}px ${SANS}`;
    ctx.fillText('DILLI FUELS', w / 2, h * 0.1);
    const rows = [['पेट्रोल', 'PETROL', '96.72'], ['डीज़ल', 'DIESEL', '89.62'], ['CNG', 'CNG', '75.09']];
    rows.forEach(([hi, en, price], k) => {
      const y = h * (0.32 + k * 0.23);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${h * 0.055}px ${HINDI}`;
      ctx.textAlign = 'left';
      ctx.fillText(hi, w * 0.08, y - h * 0.04);
      ctx.font = `800 ${h * 0.045}px ${SANS}`;
      ctx.fillText(en, w * 0.08, y + h * 0.04);
      ctx.fillStyle = '#111111';
      ctx.fillRect(w * 0.48, y - h * 0.075, w * 0.45, h * 0.15);
      ctx.fillStyle = '#ff3b2f';
      ctx.font = `700 ${h * 0.09}px "Courier New", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(price, w * 0.705, y + h * 0.005);
    });
  });
  atlas.add('palika_board', 768, 192, (ctx, w, h) => {
    ctx.fillStyle = '#1d3f9c';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    const s1 = fitFont(ctx, 'पालिका बाज़ार', w * 0.7, h * 0.36, 800, HINDI);
    ctx.font = `800 ${s1}px ${HINDI}`;
    ctx.fillText('पालिका बाज़ार', w * 0.5, h * 0.33);
    const s2 = fitFont(ctx, 'PALIKA BAZAR', w * 0.7, h * 0.3, 900, SANS);
    ctx.font = `900 ${s2}px ${SANS}`;
    ctx.fillText('PALIKA BAZAR', w * 0.5, h * 0.7);
    ctx.beginPath();
    ctx.arc(w * 0.92, h * 0.5, h * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1d3f9c';
    ctx.font = `900 ${h * 0.26}px ${SANS}`;
    ctx.fillText('1', w * 0.92, h * 0.52);
  });
  // the national flag (Red Fort, Central Park, the protest)
  atlas.add('flag_in', 384, 256, (ctx, w, h) => {
    ctx.fillStyle = '#ff9933';
    ctx.fillRect(0, 0, w, h / 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, h / 3, w, h / 3);
    ctx.fillStyle = '#138808';
    ctx.fillRect(0, (2 * h) / 3, w, h / 3);
    const r = h / 6 - 3;
    ctx.strokeStyle = '#000080';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
    ctx.stroke();
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(w / 2, h / 2);
      ctx.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  });
  // the metro roundel on the pylons outside every station gate (generic M)
  atlas.add('metro_m', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d7262f';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${h * 0.5}px ${SANS}`;
    ctx.fillText('M', w / 2, h * 0.53);
  });
  atlas.add('india_text', 512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#d9b48a';
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#7a5a3a';
    ctx.font = `700 ${h * 0.62}px ${SERIF}`;
    ctx.fillText('I N D I A', w / 2, h * 0.55);
  });
  atlas.add('temple_jain', 768, 176, boardText(['श्री दिगंबर जैन लाल मंदिर', { text: 'SHRI DIGAMBAR JAIN LAL MANDIR', scale: 0.55 }], { bg: '#b71c1c', fg: '#fff8e1', border: '#ffd54f' }));
}


// ---------------------------------------------------------------------------
// Mumbai
// ---------------------------------------------------------------------------

/**
 * The houses along Marine Drive whose names the map has (OpenStreetMap):
 * their names are on their fronts in Deco letters, so the game puts them
 * there too (world/mumbai.js decoBuilding). Residents' buildings, not brands.
 */
export const MARINE_NAMES = [
  'Soona Mahal', 'Keval Mahal', 'Zaver Mahal', 'Krishna Mahal', 'Kapur Mahal', 'Sonawala Building', 'Hem Prabha',
  'Seksaria', 'Matruchhaya', 'Giri Kunj', 'Bharatiya Bhavan', 'Al-Sabah Court', 'Al-Jabreya Court, colaba', 'Bharat Mahal',
  'Shri Niketan', 'Gobind Mahal', 'Parijat', 'Shanti Niketan', 'Meghdoot', 'Shiv Sadan', 'Chateau Marine', 'Norman Firdaus',
  'Jyoti Sadan', 'Podar House', 'Sunder Mahal', 'Riviera', 'Shalimar', 'Oceana', 'St. James Court', 'Framroz Court',
  'Ganga Vihar', 'Shanti Kuteer', 'Rakhi Mahal', 'Shyam Sadan', 'Pushp Kunj', 'Jay Mahal', 'Nagin Mahal', 'Manek Mahal',
  'Parekh Mahal', 'Sagar', 'Charleville', 'Churchgate Mansion', 'Raj Mahal', 'Tushar',
];
const marineKey = (name) => 'mdn_' + name.toLowerCase().replace(/[^a-z0-9]+/g, '_');

/** A building's name in Art Deco letters: tall, thin, spaced, a shadow under them, no board. */
function decoName(text) {
  return (ctx, w, h) => {
    const t = text.replace(/,.*$/, '').toUpperCase();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fam = '"Teko", "Arial Narrow", sans-serif';
    const s = fitFont(ctx, t, w * 0.92, h * 0.9, 600, fam);
    ctx.font = `600 ${s}px ${fam}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(s * 0.08)}px`;
    ctx.fillStyle = 'rgba(40,34,30,0.35)';
    ctx.fillText(t, w / 2 + 3, h / 2 + 4);
    ctx.fillStyle = '#5a4630';
    ctx.fillText(t, w / 2, h / 2 + 1);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  };
}

/**
 * A Mumbai street's name board: BMC blue, white letters, Marathi above
 * English, a thin white rule round it.
 */
function bmcBoard(mr, en) {
  return boardText([{ text: mr, scale: 0.66 }, { text: en, scale: 0.6, weight: 800 }], { bg: '#1f4fa6', fg: '#ffffff', border: '#ffffff', radius: 8 });
}

/** A lit banner on a lamp's bracket (invented sponsors and the city's own messages). */
function poleBanner(top, bottom, bg, fg = '#ffffff') {
  return (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, bg);
    g.addColorStop(1, shade(bg, -0.18));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(0, 0, w * 0.08, h);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const isMr = (t) => /[ऀ-ॿ]/.test(t);
    const s1 = fitFont(ctx, top, w * 0.84, h * 0.3, 800, isMr(top) ? HINDI : SANS);
    ctx.font = `800 ${s1}px ${isMr(top) ? HINDI : SANS}`;
    ctx.fillText(top, w / 2, h * 0.36);
    const s2 = fitFont(ctx, bottom, w * 0.84, h * 0.18, 700, isMr(bottom) ? HINDI : SANS);
    ctx.font = `700 ${s2}px ${isMr(bottom) ? HINDI : SANS}`;
    ctx.fillText(bottom, w / 2, h * 0.7);
  };
}

/** Mumbai's own signs (the Marine Drive track). */
function registerMumbaiSigns(atlas) {
  atlas.add('banner_start_mumbai', 1536, 200, startBanner('MUMBAI GRAND PRIX'));
  // street names, BMC blue, Marathi and English
  atlas.add('mb_netaji', 640, 200, bmcBoard('नेताजी सुभाषचंद्र बोस मार्ग', 'NETAJI SUBHASH CHANDRA BOSE MARG'));
  atlas.add('mb_dorabji', 640, 200, bmcBoard('सर दोराबजी टाटा मार्ग', 'SIR DORABJI TATA ROAD'));
  atlas.add('mb_marinedrive', 640, 200, bmcBoard('मरीन ड्राइव्ह', 'MARINE DRIVE'));
  // (the rest of the lap's roads: CSMT, Fort, Marine Lines, Churchgate)
  atlas.add('mb_hazarimal', 640, 200, bmcBoard('हजारीमल सोमाणी मार्ग', 'HAZARIMAL SOMANI MARG'));
  atlas.add('mb_mahapalika', 640, 200, bmcBoard('महापालिका मार्ग', 'MAHAPALIKA MARG'));
  atlas.add('mb_jsmarg', 640, 200, bmcBoard('जगन्नाथ शंकरशेट मार्ग', 'JAGANNATH SHANKARSHETH MARG'));
  atlas.add('mb_groad', 640, 200, bmcBoard('जी रोड', 'G ROAD'));
  atlas.add('mb_vnroad', 640, 200, bmcBoard('वीर नरिमन मार्ग', 'VEER NARIMAN ROAD'));
  atlas.add('mb_mkroad', 640, 200, bmcBoard('महर्षी कर्वे मार्ग', 'MAHARSHI KARVE ROAD'));
  atlas.add('mb_madamecama', 640, 200, bmcBoard('मादाम कामा मार्ग', 'MADAME CAMA ROAD'));
  // the junction islands' boards (the drives: Kilachand Chowk, 12:16; B D
  // Somani Chowk at G Road, 0:36): black, gold letters
  const chowk = (name) => (ctx, w, h) => {
    ctx.fillStyle = '#121212';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#c9a44c';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#d8b45a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const s1 = fitFont(ctx, name, w * 0.84, h * 0.28, 800, SERIF);
    ctx.font = `800 ${s1}px ${SERIF}`;
    ctx.fillText(name, w / 2, h * 0.36);
    ctx.fillText('CHOWK', w / 2, h * 0.68);
  };
  atlas.add('mb_kilachand', 512, 300, chowk('KILACHAND'));
  atlas.add('mb_bdsomani', 512, 300, chowk('B D SOMANI'));
  // D Road's (Street View, the median's nose going south)
  atlas.add('mb_garware', 512, 300, chowk('ABASAHEB GARWARE'));
  // Mantralaya's junction, BMC blue (Street View)
  atlas.add('mb_rajguru', 640, 200, bmcBoard('हुतात्मा राजगुरू चौक', 'HUTATMA RAJGURU CHOWK'));
  // the BEST shelters' name bands, white on teal (Street View: Marine Drive,
  // Wankhede Stadium, Government Law College, Mantralaya)
  const stop = (mr, en) => (ctx, w, h) => {
    ctx.fillStyle = '#2b5c6b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const s1 = fitFont(ctx, mr, w * 0.4, h * 0.62, 700, HINDI);
    ctx.font = `700 ${s1}px ${HINDI}`;
    ctx.fillText(mr, w * 0.04, h * 0.54);
    ctx.textAlign = 'right';
    const s2 = fitFont(ctx, en, w * 0.48, h * 0.5, 800, SANS);
    ctx.font = `800 ${s2}px ${SANS}`;
    ctx.fillText(en, w * 0.96, h * 0.54);
  };
  // the compound walls along Madame Cama Road (Street View): white panels of
  // wheels, each a rim and eight spokes, open between (cut out)
  atlas.add('mb_chakra', 256, 96, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#f2f0ea';
    ctx.lineWidth = 7;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    const n = 3;
    const r = (h - 16) / 2;
    for (let k = 0; k < n; k++) {
      const cx = ((k + 0.5) * w) / n;
      const cy = h / 2;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 4;
      for (let a = 0; a < 8; a++) {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos((a * Math.PI) / 4) * (r - 3), cy + Math.sin((a * Math.PI) / 4) * (r - 3));
        ctx.stroke();
      }
      ctx.fillStyle = '#f2f0ea';
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  // Hutatma Rajguru's memorial (Street View): the plinth's gold letters, the
  // roundel with his portrait (a plain drawing), his name and dates under it
  atlas.add('mb_rajguru_plinth', 768, 116, (ctx, w, h) => {
    ctx.fillStyle = '#2b2926';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#d6ad4f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const t = '॥ हुतात्मा राजगुरु चौक ॥';
    const s1 = fitFont(ctx, t, w * 0.86, h * 0.62, 800, HINDI);
    ctx.font = `800 ${s1}px ${HINDI}`;
    ctx.fillText(t, w / 2, h * 0.56);
  });
  atlas.add('mb_rajguru_medal', 256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = '#c9a24c';
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f6f3ea';
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.43, 0, Math.PI * 2);
    ctx.fill();
    // the bust: shoulders, the face, the cap
    ctx.fillStyle = '#26231f';
    ctx.beginPath();
    ctx.ellipse(cx, cy + h * 0.33, w * 0.3, h * 0.17, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#f6f3ea';
    ctx.strokeStyle = '#26231f';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.ellipse(cx, cy + h * 0.02, w * 0.13, h * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#26231f';
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.15, cy - h * 0.08);
    ctx.lineTo(cx - w * 0.12, cy - h * 0.2);
    ctx.lineTo(cx + w * 0.14, cy - h * 0.2);
    ctx.lineTo(cx + w * 0.15, cy - h * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(cx - w * 0.05, cy + h * 0.0, w * 0.1, 5);
    ctx.fillRect(cx - w * 0.015, cy + h * 0.05, w * 0.03, h * 0.05);
    ctx.fillRect(cx - w * 0.05, cy + h * 0.11, w * 0.1, 5);
  });
  atlas.add('mb_rajguru_name', 512, 300, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#efe9da';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = [['शिवराम हरी राजगुरु', 0.3, 0.2], ['जन्म - २४ ऑगस्ट १९०८', 0.56, 0.15], ['मृत्यु - २३ मार्च १९३१', 0.8, 0.15]];
    for (const [t, y, sz] of lines) {
      const s1 = fitFont(ctx, t, w * 0.9, h * sz, 700, HINDI);
      ctx.font = `700 ${s1}px ${HINDI}`;
      ctx.fillText(t, w / 2, h * y);
    }
  });
  // the stops the map names near the lap (OpenStreetMap), their real names
  for (const [en, mr] of MUMBAI_STOPS) atlas.add('mb_stop_' + en.toLowerCase().replace(/[^a-z0-9]+/g, '_'), 1024, 64, stop(mr, en.toUpperCase()));
  // BEST's own mark, red on white (the older shelters carry it, no name)
  atlas.add('mb_best_logo', 512, 64, (ctx, w, h) => {
    ctx.fillStyle = '#2d5fa8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(w * 0.38, h * 0.12, w * 0.24, h * 0.76);
    ctx.fillStyle = '#d32027';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${h * 0.6}px ${HINDI}`;
    ctx.fillText('बेस्ट', w / 2, h * 0.55);
  });
  // shops' boards (invented names), Eros's clock, the pump's company (invented), the chowks' brown boards
  MUMBAI_SHOPS.forEach(([en, mr, bg, fg], k) => atlas.add('mbshop_' + k, 512, 128, shopBoard(en, mr, bg, fg)));
  atlas.add('mb_clock', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f4f2ec';
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const r = w * 0.4;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#2a2a2a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2a2a2a';
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6;
      ctx.fillRect(cx + Math.sin(a) * r * 0.82 - 4, cy - Math.cos(a) * r * 0.82 - 4, 8, 8);
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(-0.5) * r * 0.5, cy - Math.cos(-0.5) * r * 0.5);
    ctx.stroke();
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(2.1) * r * 0.75, cy - Math.cos(2.1) * r * 0.75);
    ctx.stroke();
  });
  atlas.add('mb_fuel', 768, 96, (ctx, w, h) => {
    ctx.fillStyle = '#f2c21b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1d4f9c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const s1 = fitFont(ctx, 'SAAGAR PETROLEUM', w * 0.86, h * 0.62, 800, SANS);
    ctx.font = `italic 800 ${s1}px ${SANS}`;
    ctx.fillText('SAAGAR PETROLEUM', w / 2, h * 0.55);
  });
  atlas.add('mb_notice', 256, 150, (ctx, w, h) => {
    ctx.fillStyle = '#5b3a24';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d9c08a';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    // (its lettering, carved and weathered past reading)
    ctx.fillStyle = '#d9c08a';
    for (const [y, l] of [[0.3, 0.7], [0.5, 0.56], [0.7, 0.3]]) ctx.fillRect(w * (0.5 - l / 2), h * y - 5, w * l, 10);
  });
  atlas.add('mb_stop_marinedrive', 1024, 64, stop('मरीन ड्राइव्ह', 'MARINE DRIVE'));
  atlas.add('mb_stop_wankhede', 1024, 64, stop('वानखेडे स्टेडियम', 'WANKHEDE STADIUM'));
  atlas.add('mb_stop_lawcollege', 1024, 64, stop('गव्हर्नमेंट लॉ कॉलेज', 'GOVT. LAW COLLEGE'));
  // the Coastal Road's gate just past G Road (the drives, 6:44 and 14:24): an
  // LED panel in orange, and the road's name in white on blue under it
  atlas.add('mb_coastal_led', 384, 256, (ctx, w, h) => {
    ctx.fillStyle = '#0c0c0e';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ff9a1f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = ['WELCOME', 'TO', 'MUMBAI', 'COASTAL ROAD'];
    const sz = Math.min(...lines.map((t) => fitFont(ctx, t, w * 0.86, h * 0.2, 700, SANS)));
    ctx.font = `700 ${sz}px ${SANS}`;
    lines.forEach((t, k) => ctx.fillText(t, w / 2, h * (0.17 + k * 0.22)));
    // (the dots of the matrix)
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1.4);
    for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1.4, h);
  });
  atlas.add('mb_coastal_sign', 1024, 96, (ctx, w, h) => {
    ctx.fillStyle = '#1f5cb0';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const mr = 'धर्मवीर स्वराज्यरक्षक छत्रपती संभाजी महाराज मुंबई किनारी मार्ग';
    const en = 'Dharmveer Swarajyarakshak Chhatrapati Sambhaji Maharaj Mumbai Coastal Road';
    ctx.font = `600 ${fitFont(ctx, mr, w * 0.44, h * 0.42, 600, SANS)}px ${SANS}`;
    ctx.fillText(mr, w * 0.25, h / 2);
    ctx.font = `600 ${fitFont(ctx, en, w * 0.44, h * 0.36, 600, SANS)}px ${SANS}`;
    ctx.fillText(en, w * 0.75, h / 2);
  });
  // Marine Drive's pick-up zones (the drive, 5:44-6:07): a letter on a yellow
  // board on a post at the promenade's kerb, every 15 m or so; and on the
  // median's lamp posts, the next two letters under PICK UP ZONE with an arrow
  // across to them
  const pickBoard = (txt, pair) => (ctx, w, h) => {
    const top = h * (pair ? 0.2 : 0.18);
    {
      ctx.fillStyle = '#163f8c';
      ctx.fillRect(0, 0, w, top);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${fitFont(ctx, 'PICK UP ZONE', w * 0.86, top * 0.62, 700, SANS)}px ${SANS}`;
      ctx.fillText('PICK UP ZONE', w / 2, top / 2);
    }
    ctx.fillStyle = '#f7c81e';
    ctx.fillRect(0, top, w, h - top);
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = w * 0.035;
    ctx.strokeRect(w * 0.04, top + w * 0.04, w * 0.92, h - top - w * 0.08);
    ctx.fillStyle = '#141414';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const bh = h - top;
    ctx.font = `900 ${fitFont(ctx, txt, w * 0.8, bh * (pair ? 0.42 : 0.72), 900, SANS)}px ${SANS}`;
    ctx.fillText(txt, w / 2, top + bh * (pair ? 0.36 : 0.52));
    if (pair) {
      // the arrow, pointing across to the promenade's kerb
      const y = top + bh * 0.76;
      ctx.lineWidth = bh * 0.07;
      ctx.beginPath();
      ctx.moveTo(w * 0.78, y);
      ctx.lineTo(w * 0.3, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(w * 0.2, y);
      ctx.lineTo(w * 0.36, y - bh * 0.12);
      ctx.lineTo(w * 0.36, y + bh * 0.12);
      ctx.closePath();
      ctx.fill();
    }
  };
  for (const L of PICKUP_LETTERS) atlas.add('mb_pick_' + L, 192, 230, pickBoard(L, false));
  for (let k = 0; k < PICKUP_LETTERS.length; k += 2) {
    const txt = PICKUP_LETTERS.slice(k, k + 2).join('');
    atlas.add('mb_pickpair_' + txt, 256, 320, pickBoard(txt, true));
  }
  atlas.add('bus_stop_mumbai', 512, 200, boardText([{ text: 'बस थांबा', scale: 0.66 }, { text: 'BUS STOP', scale: 0.62, weight: 800 }], { bg: '#c62828', fg: '#ffffff', border: '#ffffff', radius: 10 }));
  // the lamp posts' banners
  atlas.add('mb_ban_0', 256, 512, poleBanner('मरीन ड्राइव्ह', 'MARINE DRIVE', '#1d5fbf'));
  atlas.add('mb_ban_1', 256, 512, poleBanner('AUTO RUSH', 'MUMBAI GRAND PRIX', '#d81b72'));
  atlas.add('mb_ban_2', 256, 512, poleBanner('स्वच्छ मुंबई', 'CLEAN MUMBAI', '#2e7d32'));
  atlas.add('mb_ban_3', 256, 512, poleBanner('SAAGAR 5G', 'FASTER THAN THE TIDE', '#6a1b9a'));
  for (const name of MARINE_NAMES) atlas.add(marineKey(name), 768, 128, decoName(name));
  for (const s of MUMBAI_SLOGANS) atlas.add(s.key, 768, 160, boardText([s.text], { bg: '#f6c62a', fg: '#1b1b22', border: '#1b1b22', radius: 10 }));
}

// invented shops: [English, Marathi, board, letters, kind]
export const MUMBAI_SHOPS = [
  ['Marine Jewellers', 'मरीन ज्वेलर्स', '#7a1f1f', '#f2d27a', 'gold'],
  ['Sea View Café', 'सी व्ह्यू कॅफे', '#1f5fae', '#ffffff', ''],
  ['Irani Bakery', 'इराणी बेकरी', '#f3ead2', '#7a3b12', ''],
  ['Churchgate Book Depot', 'चर्चगेट बुक डेपो', '#22543d', '#f4f1e6', ''],
  ['Bay Pizzeria', 'बे पिझेरिया', '#b3261e', '#ffffff', ''],
  ['Deco Opticians', 'डेको ऑप्टिशियन्स', '#1b1b22', '#f2f2f2', ''],
  ['City Chemists', 'सिटी केमिस्ट', '#0f7a48', '#ffffff', ''],
  ['Saagar Restaurant', 'सागर रेस्टॉरंट', '#173f7a', '#f7d774', ''],
  ['Kilachand Silks', 'किलाचंद सिल्क्स', '#5b2a6e', '#f3e1a8', ''],
  ['Oval Tailors', 'ओव्हल टेलर्स', '#e9e4d8', '#202020', ''],
];

/** BEST stops the map names near the lap: [the map's name, in Marathi]. */
export const MUMBAI_STOPS = [
  ['K.C. College', 'के. सी. कॉलेज'],
  ['Mantralaya', 'मंत्रालय'],
  ['Churchgate', 'चर्चगेट'],
  ['Yashwantrao Chavan Center', 'यशवंतराव चव्हाण सेंटर'],
  ['Hutatma Chowk', 'हुतात्मा चौक'],
  ['Ahilyabai Holkar Chowk', 'अहिल्याबाई होळकर चौक'],
];
const MUMBAI_SLOGANS = [{ key: 'mb_slow', text: 'SLOW DOWN  •  सावकाश चला' }];
/** Marine Drive's pick-up zones, south to north (world/mumbai.js pickUpZone). */
export const PICKUP_LETTERS = 'ABCDEFGHIJKLM'.split('');

// ------------------------------------------------------------- Bengaluru

/** A Kannada-over-English board (Bengaluru's shops: Kannada first, by the city's rule, 2024). */
function knBoard(kn, en, bg, fg) {
  return (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, bg);
    g.addColorStop(1, shade(bg, -0.22));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = fg;
    const s1 = fitFont(ctx, kn, w * 0.9, h * 0.5, 800, KANNADA);
    ctx.font = `800 ${s1}px ${KANNADA}`;
    ctx.fillText(kn, w / 2, h * 0.38);
    const s2 = fitFont(ctx, en, w * 0.9, h * 0.26, 700, SANS);
    ctx.font = `700 ${s2}px ${SANS}`;
    ctx.fillText(en.toUpperCase(), w / 2, h * 0.78);
  };
}

/**
 * Invented shops for Indiranagar's streets, by what the map says each real
 * one is (world/bengaluru.js puts a pub's name on a pub): [Kannada, English,
 * board, letters]. No real brand among them.
 */
export const BLR_SHOPS = {
  pub: [['ಪೀಕ್ ಹಾಪ್ಸ್ ಬ್ರೂಪಬ್', 'Peak Hops Brewpub', '#2b1d14', '#f2c14e'], ['ಬೈಟ್ ಅಂಡ್ ಬ್ಯಾರೆಲ್', 'Byte & Barrel', '#14213d', '#fca311'], ['100 ಅಡಿ ಟ್ಯಾಪ್‌ರೂಮ್', '100 Feet Taproom', '#1e3d2f', '#f1e3c6'], ['ಗಾರ್ಡನ್ ಸಿಟಿ ಬ್ರೂಯಿಂಗ್', 'Garden City Brewing', '#264d2a', '#ffffff'], ['ಸಿಲ್ಕ್ ಬೋರ್ಡ್ ಟಾವರ್ನ್', 'The Silk Board Tavern', '#5a1a1a', '#ffd27a'], ['ಮಾನ್ಸೂನ್ ಮಾಲ್ಟ್ ಹೌಸ್', 'Monsoon Malt House', '#1f2f4a', '#9fd3ff']],
  bar: [['ಕಮಿಟ್ ಅಂಡ್ ಪುಶ್', 'Commit & Push Bar', '#111111', '#39ff88'], ['ನಮ್ಮ ಬಾರ್ ಅಂಡ್ ಕಿಚನ್', 'Namma Bar & Kitchen', '#3b0d2e', '#ffb3de'], ['ಸ್ಪ್ರಿಂಟ್ ಲೌಂಜ್', 'Sprint Lounge', '#0f1c2e', '#7ff3ff'], ['ಇಂದಿರಾ ಸೋಶಿಯಲ್', 'Indira Social', '#202020', '#ffcc00']],
  cafe: [['ಫಿಲ್ಟರ್ ಕಾಫಿ ಕಂಪನಿ', 'Filter Kaapi Co.', '#5b3a1e', '#f6e7c8'], ['ಥರ್ಡ್ ವೇವ್ ಕಾಫಿ ಮನೆ', 'Third Wave Kaapi Mane', '#e9e1d3', '#3a2a1a'], ['ಸ್ಟ್ಯಾಂಡ್-ಅಪ್ ಕೆಫೆ', 'Stand-Up Café', '#f4d35e', '#1d1d1d'], ['ಸ್ಟಾರ್ಟ್‌ಅಪ್ ಬ್ರೂ ಕೆಫೆ', 'Startup Brew Café', '#0b6e4f', '#ffffff'], ['ಕಬ್ಬನ್ ಕೆಫೆ', 'Cubbon Café', '#2d4a22', '#f0e6c8']],
  restaurant: [['ಉಡುಪಿ ಉಪಹಾರ', 'Udupi Upahara', '#7a1f1f', '#ffe08a'], ['ಬೆಣ್ಣೆ ದೋಸೆ ಮನೆ', 'Benne Dose Mane', '#f3c623', '#7a1f1f'], ['ಕರಾವಳಿ ಕಿಚನ್', 'Karavali Kitchen', '#0e4d64', '#ffffff'], ['ಬಿರಿಯಾನಿ ಜಂಕ್ಷನ್', 'Biryani Junction', '#5c1d4a', '#ffd166'], ['ಹೊಸ ರುಚಿ', 'Hosa Ruchi', '#e85d04', '#ffffff'], ['ನಾಟಿ ಊಟ', 'Naati Oota', '#3d2b1f', '#f4e2b8']],
  fast_food: [['ಮಸಾಲೆ ಪುರಿ ಪಾಯಿಂಟ್', 'Masala Puri Point', '#d62828', '#fcbf49'], ['ಮೋಮೋ ಎಕ್ಸ್‌ಪ್ರೆಸ್', 'Momo Express', '#003049', '#fcbf49'], ['ಚಾಟ್ ಕಾರ್ನರ್', 'Chaat Corner', '#f77f00', '#ffffff']],
  sweets: [['ಮೈಸೂರು ಪಾಕ್ ಮಹಲ್', 'Mysore Pak Mahal', '#8a1c1c', '#ffd166'], ['ಐಸ್ ಕ್ರೀಮ್ ಪಾರ್ಲರ್', 'Ice Cream Parlour', '#ff99c8', '#5a189a']],
  clothes: [['ಸಿಲ್ಕ್ ರೂಟ್ ಎಥ್ನಿಕ್', 'Silk Route Ethnic', '#6a0d47', '#f3d9a4'], ['ಗಾರ್ಡನ್ ಸಿಟಿ ಫ್ಯಾಷನ್ಸ್', 'Garden City Fashions', '#111111', '#ffffff'], ['ಇಂದಿರಾ ಥ್ರೆಡ್ಸ್', 'Indira Threads', '#e5e5e5', '#222222'], ['ಡೆನಿಮ್ ಲೇನ್', 'Denim Lane', '#1d3557', '#f1faee'], ['ಮೈಸೂರು ಸಿಲ್ಕ್ ಹೌಸ್', 'Mysore Silk House', '#7b2d26', '#f6d55c']],
  shoes: [['ಸ್ಟ್ರೈಡ್ ಸ್ಟುಡಿಯೋ', 'Stride Studio', '#222222', '#ff5c39'], ['ಫುಟ್‌ಪ್ರಿಂಟ್ ಶೂಸ್', 'Footprint Shoes', '#f2f2f2', '#c1121f']],
  jewellery: [['ಲಕ್ಷ್ಮಿ ಜ್ಯುವೆಲರ್ಸ್', 'Lakshmi Jewellers', '#4a1c1c', '#f2c14e']],
  electronics: [['ಕಿಲೋಬೈಟ್ ಎಲೆಕ್ಟ್ರಾನಿಕ್ಸ್', 'Kilobyte Electronics', '#0a2463', '#3e92cc']],
  phones: [['ಮೊಬೈಲ್ ಮಹಲ್', 'Mobile Mahal', '#c1121f', '#ffffff']],
  optician: [['ಕ್ಲಿಯರ್‌ವ್ಯೂ ಆಪ್ಟಿಕಲ್ಸ್', 'ClearView Opticals', '#ffffff', '#1d3557']],
  beauty: [['ಗ್ಲೋ ಸ್ಟುಡಿಯೋ', 'Glow Studio', '#ffe5ec', '#9d0208']],
  salon: [['ಮಲ್ಲಿಗೆ ಸಲೂನ್', 'Mallige Salon', '#2b2d42', '#edf2f4']],
  bakery: [['ಅಯ್ಯಂಗಾರ್ ಬೇಕರಿ', 'Iyengar Bakery', '#f4a261', '#3d1f0f']],
  grocery: [['ಹಸಿರು ಮಾರ್ಟ್', 'Hasiru Mart', '#2a9d8f', '#ffffff'], ['ನಮ್ಮ ಸೂಪರ್ ಮಾರ್ಕೆಟ್', 'Namma Supermarket', '#e63946', '#ffffff']],
  furniture: [['ಟೀಕ್ ಅಂಡ್ ರೋಸ್‌ವುಡ್', 'Teak & Rosewood', '#3e2723', '#d7ccc8']],
  bank: [['ಕಾವೇರಿ ಬ್ಯಾಂಕ್', 'Kaveri Bank', '#003566', '#ffd60a'], ['ಗಾರ್ಡನ್ ಸಿಟಿ ಬ್ಯಾಂಕ್', 'Garden City Bank', '#1b4332', '#ffffff']],
  atm: [['ಎಟಿಎಂ 24x7', 'ATM 24x7', '#023e8a', '#ffffff']],
  pharmacy: [['ಆರೋಗ್ಯ ಮೆಡಿಕಲ್ಸ್', 'Arogya Medicals', '#2d6a4f', '#ffffff']],
  clinic: [['ಇಂದಿರಾ ಕ್ಲಿನಿಕ್', 'Indira Clinic', '#ffffff', '#0077b6']],
  hospital: [['ದೊಮ್ಮಲೂರು ಕೇರ್ ಆಸ್ಪತ್ರೆ', 'Domlur Care Hospital', '#ffffff', '#c1121f']],
  office: [['ಯೂನಿಕಾರ್ನ್ ಲ್ಯಾಬ್ಸ್', 'Unicorn Labs', '#1d1d1d', '#ff6bd6'], ['10x ಟೆಕ್ ಪಾರ್ಕ್', '10x Tech Park', '#0b132b', '#5bc0be'], ['ಸ್ಕೇಲ್-ಅಪ್ ವರ್ಕ್ಸ್', 'Scale-Up Works', '#f8f9fa', '#3a0ca3']],
  fuel: [['ಕಾವೇರಿ ಫ್ಯುಯೆಲ್ಸ್', 'Kaveri Fuels', '#0b6e4f', '#ffd60a']],
  hotel: [['ಹೋಟೆಲ್ ಇಂದಿರಾ ರೆಸಿಡೆನ್ಸಿ', 'Hotel Indira Residency', '#3d348b', '#f7b801']],
  gym: [['ಐರನ್ ಮಾನ್ಸೂನ್ ಜಿಮ್', 'Iron Monsoon Gym', '#111111', '#f94144']],
  school: [['ಲಿಟಲ್ ಸ್ಯಾಪ್ಲಿಂಗ್ಸ್ ಶಾಲೆ', 'Little Saplings School', '#ffffff', '#2a9d8f']],
  books: [['ಪೇಜ್ ಟರ್ನರ್ ಪುಸ್ತಕ', 'Page Turner Books', '#283618', '#fefae0']],
  sports: [['ಕ್ರಿಕೆಟ್ ಕಾರ್ನರ್', 'Cricket Corner', '#023047', '#ffb703']],
  gifts: [['ಚನ್ನಪಟ್ಟಣ ಆಟಿಕೆಗಳು', 'Channapatna Toys', '#ffb703', '#7a1f1f']],
  flowers: [['ಮಲ್ಲಿಗೆ ಹೂವು', 'Mallige Flowers', '#ffffff', '#2d6a4f']],
  tailor: [['ಪರ್ಫೆಕ್ಟ್ ಫಿಟ್ ಟೈಲರ್ಸ್', 'Perfect Fit Tailors', '#e9ecef', '#212529']],
  other: [['ಶ್ರೀ ಗಣೇಶ ಸ್ಟೋರ್ಸ್', 'Sri Ganesha Stores', '#ffd166', '#7a1f1f'], ['ನಮ್ಮ ಅಂಗಡಿ', 'Namma Angadi', '#118ab2', '#ffffff']],
};
const hash = (s) => {
  let h = 2166136261;
  for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619);
  return h >>> 0;
};
/** The board for a real place (its kind and the map's name): the same invented shop every time. */
export function blrShopKey(kind, name) {
  const list = BLR_SHOPS[kind] || BLR_SHOPS.other;
  const k = hash(String(name || kind)) % list.length;
  return `blrshop_${BLR_SHOPS[kind] ? kind : 'other'}_${k}`;
}

/** BMTC's stops near the lap (the map's names) and in Kannada. */
export const BLR_STOPS = [
  // (the Kannada as the map has it, name:kn, where it has one)
  ['Double Road Indiranagara', 'ಇಂದಿರಾನಗರ ಜೋಡಿ ರಸ್ತೆ'],
  ['Indira Nagar Double Road', 'ಇಂದಿರಾನಗರ ಜೋಡಿ ರಸ್ತೆ'],
  ['Indiranagar 6th Main', 'ಇಂದಿರಾನಗರ ೬ನೇ ಮುಖ್ಯ ರಸ್ತೆ'],
  ['Indiranagar 6th main', 'ಇಂದಿರಾನಗರ ೬ನೇ ಮುಖ್ಯ ರಸ್ತೆ'],
  ['Indiranagar 12th Main', 'ಇಂದಿರಾನಗರ ೧೨ನೇ ಮುಖ್ಯ ರಸ್ತೆ'],
  ['HAL 2nd Stage', 'ಎಚ್ಎಎಲ್ ೨ನೇ ಹಂತ'],
  ['Chinmaya Mission Hospital', 'ಚಿನ್ಮಯ ಮಿಷನ್ ಆಸ್ಪತ್ರೆ'],
  ['CMH Hospital', 'ಚಿನ್ಮಯ ಮಿಷನ್ ಆಸ್ಪತ್ರೆ'],
  ['Indiranagar Police Station', 'ಇಂದಿರಾನಗರ ಆರಕ್ಷಕ ಠಾಣೆ'],
  ['Indira Nagar Police Station', 'ಇಂದಿರಾನಗರ ಆರಕ್ಷಕ ಠಾಣೆ'],
  ['New Horizon School Indiranagar', 'ನ್ಯೂ ಹಾರಿಜ಼ೋನ್ ಕಾಲೇಜ್, ಇಂದಿರಾನಗರ'],
  ['New Horizon School', 'ನ್ಯೂ ಹಾರಿಜ಼ೋನ್ ಕಾಲೇಜ್'],
  ['Domlur Bridge', 'ದೊಮ್ಮಲೂರ್ ಬ್ರಿಜ್'],
  ['Domlur Flyover', 'ದೊಮ್ಮಲೂರು ಮೇಲ್ಸೇತುವೆ'],
  ['Domlur', 'ಡೊಮಲೂರು'],
  ['Binnamangala', 'ಬಿನ್ನಮಂಗಲ'],
  ['Indiranagar BMTC Depot', 'ಇಂದಿರಾನಗರ ಬಿಎಂಟಿಸಿ ಘಟಕ'],
];

/**
 * Manali's own signs (the Atal Tunnel track): the South Portal's name over
 * its mouth (as the drives show it: SOUTH PORTAL small over ATAL TUNNEL,
 * ROHTANG, cream letters on the timber gable's dark band, the mountain mark
 * at its end), Border Roads' yellow boards with their safety lines (our own
 * lines, in their manner), the hairpin warning, the milestone, the green
 * direction board.
 */
function registerManaliSigns(atlas) {
  atlas.add('banner_start_manali', 1536, 200, startBanner('MANALI GRAND PRIX'));
  atlas.add('banner_finish_manali', 1536, 200, startBanner('FINISH • LAHAUL'));
  // the portals' names: letters fixed straight onto the timber (cut out of
  // the atlas: drawn with world.signMats.cut, no board behind them), as the
  // photos show them. A mountain in a triangle beside them: our own mark, in
  // the manner of the one there (not a copy of it)
  const mark = (ctx, cx, cy, s) => {
    const tri = (k) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * 0.55 * k);
      ctx.lineTo(cx + s * 0.62 * k, cy + s * 0.45 * k);
      ctx.lineTo(cx - s * 0.62 * k, cy + s * 0.45 * k);
      ctx.closePath();
    };
    tri(1);
    ctx.fillStyle = '#2c4f9e';
    ctx.fill();
    tri(0.86);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    // the peaks (grey), the red ground under them
    ctx.fillStyle = '#c62b2b';
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.5, cy + s * 0.37);
    ctx.lineTo(cx + s * 0.5, cy + s * 0.37);
    ctx.lineTo(cx + s * 0.34, cy + s * 0.12);
    ctx.lineTo(cx - s * 0.2, cy + s * 0.26);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5d6673';
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.36, cy + s * 0.2);
    ctx.lineTo(cx - s * 0.06, cy - s * 0.3);
    ctx.lineTo(cx + s * 0.08, cy - s * 0.08);
    ctx.lineTo(cx + s * 0.18, cy - s * 0.2);
    ctx.lineTo(cx + s * 0.4, cy + s * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.06, cy - s * 0.3);
    ctx.lineTo(cx + s * 0.03, cy - s * 0.14);
    ctx.lineTo(cx - s * 0.1, cy - s * 0.17);
    ctx.closePath();
    ctx.fill();
  };
  // raised letters: a dark copy under them for their depth, then the face
  const raised = (ctx, text, x, y, size, align, face, depth = '#2d3138') => {
    ctx.font = `800 ${size}px ${SANS}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = depth;
    ctx.fillText(text, x + size * 0.04, y + size * 0.05);
    ctx.fillStyle = face(y - size * 0.75, y);
    ctx.fillText(text, x, y);
  };
  const steelFace = (ctx) => (y0, y1) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, '#eef2f6');
    g.addColorStop(0.55, '#b9c2cc');
    g.addColorStop(1, '#8e98a4');
    return g;
  };
  // SOUTH PORTAL (ALT. 10,040 FT.) over ATAL TUNNEL, ROHTANG, the mark at its end (steel letters on the canopy's fascia)
  atlas.add('portal_atal', 2048, 360, (ctx, w, h) => {
    const main = 'ATAL TUNNEL, ROHTANG';
    const size = fitFont(ctx, main, w * 0.74, h * 0.4, 800, SANS);
    ctx.font = `800 ${size}px ${SANS}`;
    const mw = ctx.measureText(main).width;
    const x0 = w * 0.42 - mw / 2;
    raised(ctx, main, x0, h * 0.9, size, 'left', steelFace(ctx));
    const right = x0 + mw;
    raised(ctx, 'SOUTH PORTAL', right, h * 0.38, size * 0.58, 'right', steelFace(ctx));
    raised(ctx, 'ALT. 10,040 FT.', right, h * 0.5, size * 0.22, 'right', steelFace(ctx));
    mark(ctx, w * 0.9, h * 0.56, h * 0.8);
  });
  // the North Portal's gable: the mark, BORDER ROADS ORGANISATION, ATAL TUNNEL, ROHTANG (ALT 10,075 FT.), NORTH PORTAL (white letters on the timber)
  atlas.add('portal_atal_n', 1536, 1152, (ctx, w, h) => {
    const white = () => '#f7f7f4';
    mark(ctx, w * 0.5, h * 0.13, h * 0.22);
    let size = fitFont(ctx, 'BORDER ROADS ORGANISATION', w * 0.6, h * 0.07, 800, SANS);
    raised(ctx, 'BORDER ROADS ORGANISATION', w * 0.5, h * 0.37, size, 'center', white, '#3a2414');
    const main = 'ATAL TUNNEL, ROHTANG';
    size = fitFont(ctx, main, w * 0.97, h * 0.15, 800, SANS);
    ctx.font = `800 ${size}px ${SANS}`;
    const mw = ctx.measureText(main).width;
    raised(ctx, main, w * 0.5, h * 0.58, size, 'center', white, '#3a2414');
    raised(ctx, 'ALT 10,075 FT.', w * 0.5 + mw / 2, h * 0.645, size * 0.22, 'right', white, '#3a2414');
    size = fitFont(ctx, 'NORTH PORTAL', w * 0.42, h * 0.09, 800, SANS);
    raised(ctx, 'NORTH PORTAL', w * 0.5, h * 0.8, size, 'center', white, '#3a2414');
  });
  // the entry gate 92 m before the South Portal (Street View, Oct 2025): white
  // letters on its navy gable, the mark at the apex, ALT. 10,040 FT under the
  // name's end (laid out to fit the gable's triangle: wide and low)
  atlas.add('gate_atal', 2048, 512, (ctx, w, h) => {
    const white = () => '#f7f7f4';
    mark(ctx, w * 0.5, h * 0.2, h * 0.3);
    let size = fitFont(ctx, 'BORDER ROADS ORGANISATION', w * 0.3, h * 0.08, 800, SANS);
    raised(ctx, 'BORDER ROADS ORGANISATION', w * 0.5, h * 0.52, size, 'center', white, '#0b1222');
    const main = 'ATAL TUNNEL, ROHTANG';
    size = fitFont(ctx, main, w * 0.86, h * 0.26, 800, SANS);
    ctx.font = `800 ${size}px ${SANS}`;
    const mw = ctx.measureText(main).width;
    raised(ctx, main, w * 0.5, h * 0.8, size, 'center', white, '#0b1222');
    raised(ctx, 'ALT. 10,040 FT', w * 0.5 + mw / 2, h * 0.93, size * 0.24, 'right', white, '#0b1222');
  });
  // the board on the plaza: what the tunnel is (the facts BRO puts on its boards)
  atlas.add('gate_info', 768, 512, boardText([{ text: 'अटल सुरंग  •  ATAL TUNNEL', scale: 0.62 }, { text: '9.02 KM  •  10,040 FT', scale: 0.5 }, { text: "WORLD'S LONGEST HIGHWAY TUNNEL", scale: 0.42 }, { text: 'ABOVE 10,000 FT', scale: 0.42 }, { text: 'BORDER ROADS ORGANISATION', scale: 0.34 }], { bg: '#f3f1ea', fg: '#1c2a52', border: '#1c2a52', radius: 6 }));
  // its middle pillar: अटल / टनल / रोहतांग, a word cut into each of its top
  // three stone courses (between the red-brown bands), the letters dark in
  // the grey stone, as the drives show them (2021, 2024)
  ['अटल', 'टनल', 'रोहतांग'].forEach((t, i) => {
    atlas.add(`gate_hi_${i}`, 512, 128, (ctx, w, h) => {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const size = fitFont(ctx, t, w * 0.84, h * 0.82, 700, HINDI);
      ctx.font = `700 ${size}px ${HINDI}`;
      // (cut in: a lighter lip under each stroke, the stroke dark)
      ctx.fillStyle = 'rgba(214,212,205,0.85)';
      ctx.fillText(t, w / 2 + 2, h * 0.53 + 3);
      ctx.fillStyle = '#26221f';
      ctx.fillText(t, w / 2, h * 0.53);
    });
  });
  // Border Roads' turn boards on the hill roads: black chevrons on yellow (pointing right; flipped for left)
  atlas.add('chevron_bro', 512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f4c20d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#121212';
    const n = 4;
    const cw = w / n;
    for (let i = 0; i < n; i++) {
      const x = i * cw + cw * 0.2;
      ctx.beginPath();
      ctx.moveTo(x, h * 0.12);
      ctx.lineTo(x + cw * 0.34, h * 0.12);
      ctx.lineTo(x + cw * 0.72, h * 0.5);
      ctx.lineTo(x + cw * 0.34, h * 0.88);
      ctx.lineTo(x, h * 0.88);
      ctx.lineTo(x + cw * 0.38, h * 0.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#121212';
    ctx.lineWidth = h * 0.06;
    ctx.strokeRect(h * 0.03, h * 0.03, w - h * 0.06, h - h * 0.06);
  });
  // the North Portal's police check post (the 2024 drive: booths, a boom, boards on stands)
  atlas.add('police_check', 512, 320, boardText([{ text: 'POLICE CHECK POST', scale: 0.62, color: '#c4161c' }, { text: 'पुलिस जाँच चौकी', scale: 0.55, color: '#1c2a52' }, { text: 'STOP FOR CHECKING', scale: 0.5 }], { bg: '#ffffff', fg: '#141414', border: '#c4161c', radius: 6 }));
  // the stalls' boards along the walk: tea, and the numbered ones the snow-gear sellers carry
  atlas.add('tea_board', 384, 448, boardText([{ text: 'चाय', scale: 0.8, color: '#7a1f12' }, { text: 'HOT TEA', scale: 0.62 }, { text: 'COFFEE • SOUP', scale: 0.46 }, { text: 'MOMOS', scale: 0.5, color: '#7a1f12' }], { bg: '#fff6dc', fg: '#141414', border: '#7a1f12', radius: 10 }));
  for (const n of [17, 18]) {
    atlas.add(`stall_${n}`, 256, 320, (ctx, w, h) => {
      ctx.fillStyle = '#f4c20d';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#c4161c';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${h * 0.5}px ${SANS}`;
      ctx.fillText(String(n), w / 2, h * 0.42);
      ctx.fillStyle = '#141414';
      ctx.font = `800 ${h * 0.09}px ${SANS}`;
      ctx.fillText('SNOW BOOTS', w / 2, h * 0.78);
      ctx.fillText('JACKETS', w / 2, h * 0.89);
    });
  }
  // the green board on its stand by the gate
  atlas.add('gate_green', 512, 384, boardText([{ text: 'धीरे चलें', scale: 0.8 }, { text: 'DRIVE SLOWLY', scale: 0.6 }, { text: 'BORDER ROADS', scale: 0.38 }], { bg: '#17663a', fg: '#ffffff', border: '#ffffff', radius: 8 }));
  // the LED board over the North Portal's mouth (amber dots on black)
  const ledBoard = (lines, { header = null } = {}) => (ctx, w, h) => {
    ctx.fillStyle = '#121314';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffae2a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const all = header ? [header, ...lines] : lines;
    const slot = (h * 0.86) / all.length;
    all.forEach((t, i) => {
      const size = fitFont(ctx, t, w * 0.9, slot * 0.78, 700, MONO_LED);
      ctx.font = `700 ${size}px ${MONO_LED}`;
      ctx.fillStyle = header && i === 0 ? '#ff7a1a' : '#ffae2a';
      ctx.fillText(t, w / 2, h * 0.07 + slot * (i + 0.5));
    });
    // the dot matrix: dark lines between the LEDs
    const p = Math.max(3, Math.round(h / 40));
    ctx.fillStyle = 'rgba(10,10,10,0.75)';
    for (let x = 0; x < w; x += p) ctx.fillRect(x, 0, 1, h);
    for (let y = 0; y < h; y += p) ctx.fillRect(0, y, w, 1);
    ctx.strokeStyle = '#3a3c40';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
  };
  atlas.add('led_atal', 1024, 224, ledBoard(['WELCOME TO', 'ATAL TUNNEL ROHTANG']));
  // inside: the message boards on the walls, ATAL TUNNEL over the message
  atlas.add('led_tunnel', 512, 256, ledBoard(['NO OVERTAKING', 'NO STOPPING'], { header: 'ATAL TUNNEL' }));
  atlas.add('led_tunnel2', 512, 256, ledBoard(['KEEP DISTANCE', 'HEADLIGHTS ON'], { header: 'ATAL TUNNEL' }));
  // the speed limit (a red ring, cut out round)
  atlas.add('speed_40', 256, 256, (ctx, w, h) => {
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.48, 0, Math.PI * 2);
    ctx.fillStyle = '#d6202a';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.37, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.fillStyle = '#111111';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${w * 0.38}px ${SANS}`;
    ctx.fillText('40', w / 2, h * 0.53);
  });
  // the boards on stands at the South Portal's mouth
  atlas.add('no_stopping', 256, 320, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d6202a';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#c4161c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ['NO', 'STOPPING', 'HERE'].forEach((t, i) => {
      const size = fitFont(ctx, t, w * 0.8, h * 0.2, 800, SANS);
      ctx.font = `800 ${size}px ${SANS}`;
      ctx.fillText(t, w / 2, h * (0.27 + i * 0.24));
    });
  });
  // the race's closed road: on the barricades behind the grid and past the finish
  atlas.add('road_closed', 512, 256, boardText([{ text: 'ROAD CLOSED', scale: 0.8, color: '#c4161c' }, { text: 'सड़क बंद', scale: 0.62, color: '#c4161c' }], { bg: '#ffffff', fg: '#141414', border: '#c4161c', radius: 6 }));
  // (the Atal Tunnel race's two ends: round the turning bay and back)
  atlas.add('turn_back', 640, 320, boardText([{ text: 'END', scale: 0.9, color: '#c4161c' }, { text: 'TURN BACK', scale: 0.62 }, { text: 'वापस मुड़ें', scale: 0.56 }], { bg: '#ffffff', fg: '#141414', border: '#c4161c', radius: 6 }));
  atlas.add('bro_caution', 512, 384, boardText([{ text: 'BORDER ROADS ORGANISATION', scale: 0.5, color: '#c4161c' }, { text: 'CAUTION', scale: 0.8, color: '#c4161c' }, { text: 'DRIVE SLOWLY AND', scale: 0.55 }, { text: 'BE ALERT IN THE TUNNEL', scale: 0.55 }], { bg: '#ffffff', fg: '#141414', border: '#c4161c', radius: 4 }));
  // inside the bore: the lit exit sign (a figure running for the door), the SOS telephone
  atlas.add('exit_run', 256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#12924a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineWidth = h * 0.09;
    const x = w * 0.3;
    const y = h * 0.5;
    ctx.beginPath();
    ctx.arc(x + h * 0.08, y - h * 0.28, h * 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - h * 0.02, y - h * 0.14);
    ctx.lineTo(x - h * 0.08, y + h * 0.08);
    ctx.lineTo(x - h * 0.22, y + h * 0.3);
    ctx.moveTo(x - h * 0.08, y + h * 0.08);
    ctx.lineTo(x + h * 0.1, y + h * 0.18);
    ctx.lineTo(x + h * 0.14, y + h * 0.36);
    ctx.moveTo(x - h * 0.02, y - h * 0.12);
    ctx.lineTo(x + h * 0.16, y - h * 0.02);
    ctx.moveTo(x - h * 0.03, y - h * 0.12);
    ctx.lineTo(x - h * 0.2, y - h * 0.04);
    ctx.stroke();
    // the arrow to the door
    ctx.beginPath();
    ctx.moveTo(w * 0.55, y);
    ctx.lineTo(w * 0.85, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w * 0.92, y);
    ctx.lineTo(w * 0.8, y - h * 0.16);
    ctx.lineTo(w * 0.8, y + h * 0.16);
    ctx.closePath();
    ctx.fill();
  });
  atlas.add('sos_phone', 256, 128, boardText([{ text: 'SOS', scale: 0.9 }, { text: 'TELEPHONE', scale: 0.55 }], { bg: '#e8731c', fg: '#ffffff', border: null, radius: 6 }));
  // the name again in Hindi, on the green plaque beside the mouth
  atlas.add('portal_atal_hi', 768, 288, boardText(['अटल सुरंग', { text: 'ATAL TUNNEL', scale: 0.62 }, { text: '9.02 KM  •  3,060 M', scale: 0.5 }], { bg: '#17663a', fg: '#ffffff', border: '#ffffff', radius: 10 }));
  // Border Roads' boards: black letters on yellow, the organisation's name small under them
  const bro = (line1, line2) => (ctx, w, h) => {
    ctx.fillStyle = '#f6c90e';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = h * 0.05;
    ctx.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h - h * 0.1);
    ctx.fillStyle = '#141414';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = fitFont(ctx, line1, w * 0.88, h * 0.3, 800, SANS);
    ctx.font = `800 ${size}px ${SANS}`;
    ctx.fillText(line1, w / 2, line2 ? h * 0.3 : h * 0.42);
    if (line2) {
      size = fitFont(ctx, line2, w * 0.88, h * 0.3, 800, SANS);
      ctx.font = `800 ${size}px ${SANS}`;
      ctx.fillText(line2, w / 2, h * 0.6);
    }
    size = fitFont(ctx, 'BORDER ROADS', w * 0.5, h * 0.12, 700, SANS);
    ctx.font = `700 ${size}px ${SANS}`;
    ctx.fillText('BORDER ROADS', w / 2, h * 0.85);
  };
  atlas.add('bro_slow', 1024, 384, bro('SNOW ON ROAD', 'DRIVE SLOW'));
  atlas.add('bro_curves', 1024, 384, bro('BE PATIENT', 'ON MY BENDS'));
  atlas.add('bro_ice', 1024, 384, bro('ICE IS NICE', 'NOT UNDER YOUR WHEELS'));
  atlas.add('bro_hurry', 1024, 384, bro('THE MOUNTAINS WAIT', 'SO CAN YOU'));
  atlas.add('bro_horn', 1024, 384, bro('HAIRPIN AHEAD', 'BLOW HORN'));
  // over the bridge's way in (as the photos read it)
  atlas.add('bro_deepak', 1536, 288, bro('PROJECT DEEPAK WELCOMES YOU', 'TO CHANDRA BRIDGE'));
  // the hairpin warning: a red-ringed triangle, the bend in black
  atlas.add('warn_hairpin', 512, 448, (ctx, w, h) => {
    const tri = (pad) => {
      ctx.beginPath();
      ctx.moveTo(w / 2, pad);
      ctx.lineTo(w - pad, h - pad * 0.8);
      ctx.lineTo(pad, h - pad * 0.8);
      ctx.closePath();
    };
    ctx.fillStyle = '#d6202a';
    tri(6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    tri(58);
    ctx.fill();
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 30;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(w * 0.42, h * 0.84);
    ctx.lineTo(w * 0.42, h * 0.55);
    ctx.arc(w * 0.5, h * 0.55, w * 0.08, Math.PI, 0);
    ctx.lineTo(w * 0.58, h * 0.72);
    ctx.stroke();
  });
  // the milestone's face: NH 3, Manali this far (the road from Manali to the South Portal is ~25 km)
  for (let km = 21; km <= 25; km++) {
    atlas.add(`km_${km}`, 256, 384, (ctx, w, h) => {
      ctx.fillStyle = '#f4f4f0';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f2c80f';
      ctx.fillRect(0, 0, w, h * 0.34);
      ctx.fillStyle = '#141414';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${h * 0.14}px ${SANS}`;
      ctx.fillText('NH 3', w / 2, h * 0.18);
      ctx.font = `700 ${h * 0.11}px ${SANS}`;
      ctx.fillText('MANALI', w / 2, h * 0.5);
      ctx.font = `800 ${h * 0.2}px ${SANS}`;
      ctx.fillText(String(km), w / 2, h * 0.72);
    });
  }
  // the green board on the gantry before the portal
  atlas.add('dir_atal', 1536, 512, boardText([{ text: 'ATAL TUNNEL  ↑', scale: 0.7 }, { text: 'KEYLONG  •  LEH', scale: 0.6 }, { text: 'अटल सुरंग  •  केलांग  •  लेह', scale: 0.58 }], { bg: '#17663a', fg: '#ffffff', border: '#ffffff', radius: 10 }));
  // at the junction past the bridge: NH-3 on to Sissu and Keylong (the race's way), NH-505 to Gramphu
  atlas.add('dir_sissu', 1536, 512, boardText([{ text: '←  SISSU 5 KM  •  KEYLONG', scale: 0.62 }, { text: 'GRAMPHU  •  KAZA  →', scale: 0.62 }, { text: 'सिस्सू  •  केलांग  •  ग्राम्फू', scale: 0.58 }], { bg: '#17663a', fg: '#ffffff', border: '#ffffff', radius: 10 }));
  atlas.add('dir_manali', 1536, 384, boardText([{ text: 'MANALI  ↓', scale: 0.7 }, { text: 'मनाली  •  SOLANG', scale: 0.55 }], { bg: '#17663a', fg: '#ffffff', border: '#ffffff', radius: 10 }));
}

/** Bengaluru's own signs (the Indiranagar track). */
function registerBengaluruSigns(atlas) {
  atlas.add('banner_start_bengaluru', 1536, 200, startBanner('BENGALURU GRAND PRIX'));
  // Indiranagar station's name over the road, as the 2026 captures show it:
  // a long blue board, white raised letters, the Kannada over the English
  // (no Hindi: the metro took it off its boards in 2017), a white panel at
  // its left end with the metro's mark (here an invented one, not the
  // operator's logo); the rest of the board plain blue
  atlas.add('st_indiranagar', 2048, 192, (ctx, w, h) => {
    ctx.fillStyle = '#3567ad';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2a5592';
    ctx.fillRect(0, h * 0.93, w, h * 0.07);
    ctx.fillStyle = '#4c7cbf';
    ctx.fillRect(0, 0, w, h * 0.04);
    // (the panel and the name together, a little right of the board's middle)
    const kn = 'ಇಂದಿರಾನಗರ';
    const s1 = fitFont(ctx, kn, w * 0.3, h * 0.38, 700, KANNADA);
    ctx.font = `700 ${s1}px ${KANNADA}`;
    const k1 = ctx.measureText(kn).width;
    const s2 = fitFont(ctx, 'Indiranagar', w * 0.3, h * 0.31, 600, SANS);
    ctx.font = `600 ${s2}px ${SANS}`;
    const k2 = ctx.measureText('Indiranagar').width;
    const ph = h * 0.8;
    const pw = ph * 0.95;
    const gap = h * 0.14;
    const blockW = pw + gap + Math.max(k1, k2);
    const px = w * 0.53 - blockW / 2;
    const py = h * 0.1;
    // the white panel and its mark: a pink ribbon looped once, two green leaves
    ctx.fillStyle = '#f6f4ef';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#b8336a';
    ctx.lineWidth = h * 0.06;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px + pw * 0.22, py + ph * 0.8);
    ctx.bezierCurveTo(px + pw * 0.05, py + ph * 0.25, px + pw * 0.62, py + ph * 0.08, px + pw * 0.56, py + ph * 0.5);
    ctx.bezierCurveTo(px + pw * 0.5, py + ph * 0.88, px + pw * 0.95, py + ph * 0.78, px + pw * 0.8, py + ph * 0.28);
    ctx.stroke();
    ctx.fillStyle = '#5c9a48';
    for (const [lx, ly, ang] of [[0.3, 0.3, -0.7], [0.72, 0.72, 0.6]]) {
      ctx.save();
      ctx.translate(px + pw * lx, py + ph * ly);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.ellipse(0, 0, pw * 0.1, pw * 0.045, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // the letters, white, raised (their shadow on the board under them)
    const x0 = px + pw + gap;
    const raised = (text, x, y) => {
      ctx.fillStyle = '#1d3f73';
      ctx.fillText(text, x + h * 0.012, y + h * 0.018);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(text, x, y);
    };
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 ${s1}px ${KANNADA}`;
    raised(kn, x0, h * 0.46);
    ctx.font = `600 ${s2}px ${SANS}`;
    raised('Indiranagar', x0, h * 0.85);
  });
  // a NO PARKING board (the station's entrance steps)
  atlas.add('blr_noparking', 128, 160, (ctx, w, h) => {
    ctx.fillStyle = '#f4f1ea';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#c8202a';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    const r = w * 0.32;
    const cy = h * 0.4;
    ctx.fillStyle = '#1f5fae';
    ctx.beginPath();
    ctx.arc(w / 2, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${r * 1.3}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P', w / 2, cy + r * 0.05);
    ctx.strokeStyle = '#c8202a';
    ctx.lineWidth = r * 0.24;
    ctx.beginPath();
    ctx.arc(w / 2, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w / 2 - r * 0.7, cy - r * 0.7);
    ctx.lineTo(w / 2 + r * 0.7, cy + r * 0.7);
    ctx.stroke();
    ctx.fillStyle = '#c8202a';
    ctx.font = `800 ${fitFont(ctx, 'NO PARKING', w * 0.86, h * 0.14, 800, SANS)}px ${SANS}`;
    ctx.fillText('NO PARKING', w / 2, h * 0.86);
  });
  // over it on the concourse's face: a white board, red letters, the no-horn
  // sign at either end (the drivers under it, autos most of all, honk anyway)
  atlas.add('blr_metro_nohorn', 1536, 176, (ctx, w, h) => {
    ctx.fillStyle = '#f2eee6';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#c8202a';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    const icon = (cx) => {
      const r = h * 0.34;
      const cy = h / 2;
      ctx.fillStyle = '#1b1b1f';
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.55, cy - r * 0.14);
      ctx.lineTo(cx + r * 0.05, cy - r * 0.14);
      ctx.lineTo(cx + r * 0.5, cy - r * 0.45);
      ctx.lineTo(cx + r * 0.5, cy + r * 0.45);
      ctx.lineTo(cx + r * 0.05, cy + r * 0.14);
      ctx.lineTo(cx - r * 0.55, cy + r * 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#c8202a';
      ctx.lineWidth = h * 0.07;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.7, cy + r * 0.7);
      ctx.lineTo(cx + r * 0.7, cy - r * 0.7);
      ctx.stroke();
    };
    icon(h * 0.6);
    icon(w - h * 0.6);
    ctx.fillStyle = '#c8202a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const kn = 'ಮೆಟ್ರೋ ಆವರಣ : ಹಾರ್ನ್ ಮಾಡಬೇಡಿ';
    ctx.font = `700 ${fitFont(ctx, kn, w - h * 2.6, h * 0.36, 700, KANNADA)}px ${KANNADA}`;
    ctx.fillText(kn, w / 2, h * 0.33);
    const en = 'METRO PREMISES : NO HONKING';
    ctx.font = `800 ${fitFont(ctx, en, w - h * 2.6, h * 0.3, 800, SANS)}px ${SANS}`;
    ctx.fillText(en, w / 2, h * 0.75);
  });
  // the number BMRCL stencils on every column (64 x 64 each)
  for (let n = 1; n <= 160; n++) {
    atlas.add('pier_' + n, 96, 64, (ctx, w, h) => {
      ctx.fillStyle = '#f3f1ea';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#16161a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${h * 0.62}px ${SANS}`;
      ctx.fillText(String(n), w / 2, h * 0.54);
    });
  }
  // BMTC's stops: the stop's name on its shelter's fascia
  const stop = (kn, en) => (ctx, w, h) => {
    ctx.fillStyle = '#1c5d3a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const s1 = fitFont(ctx, kn, w * 0.46, h * 0.6, 700, KANNADA);
    ctx.font = `700 ${s1}px ${KANNADA}`;
    ctx.fillText(kn, w * 0.03, h * 0.54);
    ctx.textAlign = 'right';
    const s2 = fitFont(ctx, en, w * 0.46, h * 0.46, 800, SANS);
    ctx.font = `800 ${s2}px ${SANS}`;
    ctx.fillText(en, w * 0.97, h * 0.54);
  };
  for (const [en, kn] of BLR_STOPS) atlas.add('blr_stop_' + en.toLowerCase().replace(/[^a-z0-9]+/g, '_'), 1024, 64, stop(kn, en.toUpperCase()));
  // the city's road boards (blue, Kannada over English)
  const road = (kn, en) => boardText([{ text: kn, scale: 0.7 }, { text: en, scale: 0.56, weight: 800 }], { bg: '#1f4fa6', fg: '#ffffff', border: '#ffffff', radius: 8 });
  atlas.add('blr_rd_cmh', 640, 200, road('ಚಿನ್ಮಯ ಆಸ್ಪತ್ರೆ ರಸ್ತೆ', 'C.M.H. ROAD'));
  atlas.add('blr_rd_double', 640, 200, road('ಇಂದಿರಾನಗರ ಜೋಡಿ ರಸ್ತೆ', 'INDIRANAGAR DOUBLE ROAD'));
  atlas.add('blr_rd_hft', 640, 200, road('೧೦೦ ಅಡಿ ರಸ್ತೆ', '100 FEET ROAD'));
  atlas.add('blr_rd_12th', 640, 200, road('೧೨ನೇ ಮುಖ್ಯ ರಸ್ತೆ', '12TH MAIN ROAD'));
  atlas.add('blr_rd_13th', 640, 200, road('೧೩ನೇ ಮುಖ್ಯ ರಸ್ತೆ', '13TH MAIN ROAD'));
  // the shops' boards
  for (const [kind, list] of Object.entries(BLR_SHOPS)) list.forEach(([kn, en, bg, fg], k) => atlas.add(`blrshop_${kind}_${k}`, 512, 140, knBoard(kn, en, bg, fg)));
  // the brewpub at Pillar 62: its own name, in lights (invented, for a real place)
  atlas.add('blr_pillar62', 1024, 176, neonText('PILLAR 62 BREWING CO.', { color: '#ffcf7a', weight: 900 }));
  registerIndiranagarStreet(atlas);
}

/**
 * What Indiranagar's streets have painted and lettered on them (the 2026
 * Street View captures, world/indiranagarStreet.js): every brand on them
 * swapped for an invented one, every real notice for a made-up one.
 */
function registerIndiranagarStreet(atlas) {
  const road = (kn, en) => boardText([{ text: kn, scale: 0.7 }, { text: en, scale: 0.56, weight: 800 }], { bg: '#1f4fa6', fg: '#ffffff', border: '#ffffff', radius: 8 });
  // the hoarding along the Domlur skywalk (an orange one there: a home brand's)
  atlas.add('blr_skywalk_ad', 1024, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f47b20';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const s1 = fitFont(ctx, 'NESTWELL', w * 0.42, h * 0.46, 900, SANS);
    ctx.font = `900 ${s1}px ${SANS}`;
    ctx.fillText('NESTWELL', w * 0.04, h * 0.36);
    ctx.font = `600 ${h * 0.13}px ${SANS}`;
    ctx.fillText('INTERIORS  •  MODULAR KITCHENS  •  WARDROBES', w * 0.04, h * 0.68);
    ctx.fillStyle = '#2b1606';
    roundRect(ctx, w * 0.5, h * 0.14, w * 0.46, h * 0.44, 14);
    ctx.fill();
    ctx.fillStyle = '#ffe1c4';
    ctx.textAlign = 'center';
    const t = 'Done before your cab clears Silk Board.';
    const s2 = fitFont(ctx, t, w * 0.42, h * 0.16, 700, SANS);
    ctx.font = `italic 700 ${s2}px ${SANS}`;
    ctx.fillText(t, w * 0.73, h * 0.36);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${h * 0.11}px ${KANNADA}`;
    ctx.fillText('ನಿಮ್ಮ ಮನೆ, ನಿಮ್ಮ ಶೈಲಿ', w * 0.73, h * 0.84);
  });
  // the Domlur flyover's parapets: red and white flowers on green
  atlas.add('blr_fly_band', 512, 64, (ctx, w, h) => {
    ctx.fillStyle = '#3f9a74';
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 8; k++) {
      const cx = (k + 0.5) * (w / 8);
      const cy = h / 2 + (k % 2 ? 4 : -4);
      ctx.fillStyle = '#2b6d4f';
      ctx.fillRect(cx - 30, h * 0.5 - 2, 60, 4);
      for (let p = 0; p < 6; p++) {
        const a = (p / 6) * Math.PI * 2;
        ctx.fillStyle = k % 2 ? '#f5f3ee' : '#d23a3a';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10, 8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#f2c230';
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  // the station's columns: a purple skirt, a wavy top, orange and white honeycomb dots rising from its foot (alpha above the wave)
  atlas.add('blr_pier_skirt', 512, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#5b2a86';
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) ctx.lineTo(x, h * 0.18 + Math.sin((x / w) * Math.PI * 12) * h * 0.08);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    const hex = (cx, cy, r) => {
      ctx.beginPath();
      for (let k = 0; k < 6; k++) ctx.lineTo(cx + Math.cos((k / 6) * Math.PI * 2) * r, cy + Math.sin((k / 6) * Math.PI * 2) * r);
      ctx.closePath();
      ctx.fill();
    };
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 24; col++) {
        const cx = (col + (row % 2 ? 0.5 : 0)) * (w / 24);
        const cy = h - 10 - row * 18;
        ctx.fillStyle = (row + col) % 3 ? '#f08a2a' : '#f6efe2';
        hex(cx, cy, 6 - row * 0.8);
      }
    }
  });
  // the viaduct's columns from the 100 Feet Road junction to the station: blue dots and a zig-zag on mustard
  atlas.add('blr_pier_dots', 512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#d99a2b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1f4fa6';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.35);
    for (let k = 0; k <= 16; k++) ctx.lineTo((k / 16) * w, h * (k % 2 ? 0.22 : 0.35));
    ctx.lineTo(w, h * 0.42);
    for (let k = 16; k >= 0; k--) ctx.lineTo((k / 16) * w, h * (k % 2 ? 0.29 : 0.42));
    ctx.closePath();
    ctx.fill();
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 20; col++) {
        ctx.beginPath();
        ctx.arc((col + (row % 2 ? 0.5 : 0)) * (w / 20), h * 0.56 + row * 15, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
  // the timber road-name arches at the junctions (cream, brown letters, Kannada over English)
  const arch = (kn, en) => (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const path = (m) => {
      ctx.beginPath();
      ctx.moveTo(m, h - m);
      ctx.lineTo(m, h * 0.34);
      ctx.quadraticCurveTo(w / 2, -h * 0.12 + m * 1.4, w - m, h * 0.34);
      ctx.lineTo(w - m, h - m);
      ctx.closePath();
    };
    ctx.fillStyle = '#6b4424';
    path(0);
    ctx.fill();
    ctx.fillStyle = '#f2e6c4';
    path(10);
    ctx.fill();
    ctx.fillStyle = '#5a3418';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const s1 = fitFont(ctx, kn, w * 0.8, h * 0.26, 700, KANNADA);
    ctx.font = `700 ${s1}px ${KANNADA}`;
    ctx.fillText(kn, w / 2, h * 0.46);
    const s2 = fitFont(ctx, en, w * 0.8, h * 0.2, 800, SANS);
    ctx.font = `800 ${s2}px ${SANS}`;
    ctx.fillText(en, w / 2, h * 0.75);
  };
  atlas.add('blr_arch_hft', 384, 192, arch('೧೦೦ ಅಡಿ ರಸ್ತೆ', '100 FEET ROAD'));
  atlas.add('blr_arch_12th', 384, 192, arch('೧೨ನೇ ಮುಖ್ಯ ರಸ್ತೆ', '12TH MAIN ROAD'));
  atlas.add('blr_arch_13th', 384, 192, arch('೧೩ನೇ ಮುಖ್ಯ ರಸ್ತೆ', '13TH MAIN ROAD'));
  atlas.add('blr_arch_7th', 384, 192, arch('೭ನೇ ಮುಖ್ಯ ರಸ್ತೆ', '7TH MAIN ROAD'));
  atlas.add('blr_arch_10th', 384, 192, arch('೧೦ನೇ ಮುಖ್ಯ ರಸ್ತೆ', '10TH MAIN ROAD'));
  // Doopanahalli Park's golden arch over its gate
  atlas.add('blr_park_arch', 640, 200, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#e3b23c';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.4);
    ctx.quadraticCurveTo(w / 2, -h * 0.25, w, h * 0.4);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#8a5a12';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fillStyle = '#5a2d0c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const s1 = fitFont(ctx, 'ದೂಪನಹಳ್ಳಿ ಉದ್ಯಾನವನ', w * 0.8, h * 0.3, 800, KANNADA);
    ctx.font = `800 ${s1}px ${KANNADA}`;
    ctx.fillText('ದೂಪನಹಳ್ಳಿ ಉದ್ಯಾನವನ', w / 2, h * 0.5);
    const s2 = fitFont(ctx, 'DOOPANAHALLI PARK', w * 0.8, h * 0.22, 900, SANS);
    ctx.font = `900 ${s2}px ${SANS}`;
    ctx.fillText('DOOPANAHALLI PARK', w / 2, h * 0.8);
  });
  // Double Road's own name, yellow at the 7th Main corner, the city's blue at the baking school's
  atlas.add('blr_name_pyr', 640, 160, boardText([{ text: 'ಪರಮಹಂಸ ಯೋಗಾನಂದ ರಸ್ತೆ', scale: 0.72 }, { text: 'PARAMAHANSA YOGANANDA ROAD', scale: 0.56, weight: 800 }], { bg: '#f2b632', fg: '#1d1d22', border: '#1d1d22', radius: 6 }));
  atlas.add('blr_rd_pyr', 640, 200, road('ಪರಮಹಂಸ ಯೋಗಾನಂದ ರಸ್ತೆ', 'PARAMAHANSA YOGANANDA RD'));
  // the green boards over the junctions (Kannada under English)
  atlas.add('blr_dir_cmh', 768, 256, directionSign([{ dir: 'left', en: 'M.G. ROAD  •  ULSOOR', hi: 'ಎಂ.ಜಿ. ರಸ್ತೆ  •  ಹಲಸೂರು' }, { dir: 'up', en: 'OLD MADRAS ROAD', hi: 'ಹಳೆ ಮದ್ರಾಸ್ ರಸ್ತೆ' }], '#1c6b3a'));
  atlas.add('blr_dir_double', 768, 256, directionSign([{ dir: 'up', en: 'M.G. ROAD  •  ULSOOR', hi: 'ಎಂ.ಜಿ. ರಸ್ತೆ  •  ಹಲಸೂರು' }, { dir: 'left', en: 'E.S.I. HOSPITAL', hi: 'ಇ.ಎಸ್.ಐ. ಆಸ್ಪತ್ರೆ' }], '#1c6b3a'));
  atlas.add('blr_dir_7th', 768, 256, directionSign([{ dir: 'right', en: 'INDIRANAGAR 100 FEET ROAD', hi: 'ಇಂದಿರಾನಗರ ೧೦೦ ಅಡಿ ರಸ್ತೆ' }, { dir: 'left', en: 'ULSOOR ROAD', hi: 'ಹಲಸೂರು ರಸ್ತೆ' }], '#1c6b3a'));
  // the school-zone signs (a yellow triangle, children crossing) and the 25 under them
  atlas.add('blr_school_sign', 256, 224, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#c62828';
    ctx.beginPath();
    ctx.moveTo(w / 2, 6);
    ctx.lineTo(w - 6, h - 6);
    ctx.lineTo(6, h - 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd22e';
    ctx.beginPath();
    ctx.moveTo(w / 2, 34);
    ctx.lineTo(w - 32, h - 22);
    ctx.lineTo(32, h - 22);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1d1d22';
    for (const [x, sc] of [[w * 0.43, 1], [w * 0.58, 0.8]]) {
      ctx.beginPath();
      ctx.arc(x, h * 0.5, 9 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(x - 6 * sc, h * 0.55, 12 * sc, 34 * sc);
      ctx.fillRect(x - 10 * sc, h * 0.55 + 32 * sc, 7 * sc, 22 * sc);
      ctx.fillRect(x + 3 * sc, h * 0.55 + 32 * sc, 7 * sc, 22 * sc);
    }
  });
  atlas.add('blr_speed25', 256, 256, speedLimit(25));
  // the red wall on Double Road: a band of low-poly triangles, a white swoosh,
  // a court notice painted on it (an invented one: names and all)
  atlas.add('blr_mural_legal', 1024, 256, (ctx, w, h) => {
    ctx.fillStyle = '#7a1f1c';
    ctx.fillRect(0, 0, w, h);
    const tri = ['#e8b93a', '#5f9a4a', '#efe3c4', '#d98a2b'];
    for (let k = 0; k < 40; k++) {
      ctx.fillStyle = tri[k % 4];
      const x = (k / 40) * w;
      ctx.beginPath();
      ctx.moveTo(x, h * 0.08);
      ctx.lineTo(x + w / 40, h * (k % 2 ? 0.08 : 0.3));
      ctx.lineTo(x + w / 80, h * (k % 2 ? 0.3 : 0.08));
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#f6f2ea';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(w * 0.62, h * 0.95);
    ctx.bezierCurveTo(w * 0.72, h * 0.3, w * 0.86, h * 0.9, w * 0.98, h * 0.4);
    ctx.stroke();
    ctx.fillStyle = '#f6f2ea';
    ctx.fillRect(w * 0.04, h * 0.4, w * 0.52, h * 0.5);
    ctx.fillStyle = '#121214';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const lines = ['THIS PROPERTY BELONGS TO THE LEGAL HEIRS', 'OF LATE SRI M. K. NANJUNDAPPA.', "MATTER PENDING BEFORE THE HON'BLE COURT.", 'TRESPASSERS AND AUTOS WILL BE PROSECUTED.'];
    lines.forEach((t, k) => {
      const sz = fitFont(ctx, t, w * 0.48, h * 0.1, 800, SANS);
      ctx.font = `800 ${sz}px ${SANS}`;
      ctx.fillText(t, w * 0.06, h * (0.44 + k * 0.11));
    });
  });
  // the coral restaurant's tiger, licking an ice cream (an invented parlour's)
  atlas.add('blr_mural_tiger', 512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f07a6a';
    ctx.fillRect(0, 0, w, h);
    const cx = w * 0.36;
    const cy = h * 0.52;
    ctx.fillStyle = '#f39a2b';
    ctx.beginPath();
    ctx.arc(cx, cy, h * 0.34, 0, Math.PI * 2);
    ctx.fill();
    for (const sd of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + sd * h * 0.26, cy - h * 0.28, h * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#1d1d22';
    ctx.lineWidth = 9;
    for (const [a, b] of [[-0.9, -0.55], [-0.3, 0.05], [0.35, 0.7]]) {
      for (const sd of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + sd * h * 0.32, cy + a * h * 0.3);
        ctx.lineTo(cx + sd * h * 0.16, cy + b * h * 0.3);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#fff6ea';
    ctx.beginPath();
    ctx.ellipse(cx, cy + h * 0.12, h * 0.15, h * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1d1d22';
    for (const sd of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + sd * h * 0.11, cy - h * 0.06, h * 0.035, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e05a7a';
    ctx.beginPath();
    ctx.ellipse(cx + h * 0.05, cy + h * 0.2, h * 0.04, h * 0.07, 0.3, 0, Math.PI * 2);
    ctx.fill();
    // the cone
    ctx.fillStyle = '#d8a35a';
    ctx.beginPath();
    ctx.moveTo(w * 0.62, h * 0.48);
    ctx.lineTo(w * 0.74, h * 0.48);
    ctx.lineTo(w * 0.68, h * 0.92);
    ctx.closePath();
    ctx.fill();
    for (const [dx, col] of [[0, '#ffd1e0'], [0.04, '#8be0c8'], [-0.04, '#fff3c4']]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(w * (0.68 + dx), h * (0.42 - Math.abs(dx) * 2), h * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = `900 ${h * 0.13}px ${SANS}`;
    ctx.fillText('TIGER SCOOPS', w * 0.8, h * 0.16);
  });
  // the wall at the 3rd Cross corner: a red dragon breathing fire
  atlas.add('blr_mural_dragon', 768, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#b3161b');
    g.addColorStop(1, '#6d0c10');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f2a51f';
    for (let k = 0; k < 26; k++) {
      const t = k / 25;
      const x = w * (0.08 + t * 0.62);
      const y = h * (0.55 + Math.sin(t * Math.PI * 2.2) * 0.2);
      ctx.beginPath();
      ctx.arc(x, y, h * (0.08 - t * 0.02), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = k % 2 ? '#f2a51f' : '#e8731c';
    }
    ctx.fillStyle = '#f2c230';
    ctx.beginPath();
    ctx.moveTo(w * 0.7, h * 0.32);
    ctx.lineTo(w * 0.8, h * 0.4);
    ctx.lineTo(w * 0.7, h * 0.5);
    ctx.closePath();
    ctx.fill();
    for (let k = 0; k < 9; k++) {
      ctx.fillStyle = k % 2 ? '#ffd65c' : '#ff8a1f';
      ctx.beginPath();
      ctx.ellipse(w * (0.83 + k * 0.018), h * (0.4 + Math.sin(k) * 0.06), h * (0.05 + k * 0.012), h * 0.035, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  // the school wall on Double Road: children in yellow and blue
  atlas.add('blr_mural_school', 768, 192, (ctx, w, h) => {
    ctx.fillStyle = '#f2e6c8';
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 9; k++) {
      const x = (k + 0.5) * (w / 9);
      ctx.fillStyle = k % 2 ? '#1f5fb8' : '#f2b632';
      ctx.beginPath();
      ctx.arc(x, h * 0.28, h * 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(x - h * 0.05, h * 0.36, h * 0.1, h * 0.28);
      const kick = k % 3 === 0;
      ctx.save();
      ctx.translate(x, h * 0.62);
      ctx.rotate(kick ? -0.9 : 0.25);
      ctx.fillRect(-h * 0.02, 0, h * 0.045, h * 0.3);
      ctx.restore();
      ctx.save();
      ctx.translate(x, h * 0.62);
      ctx.rotate(-0.25);
      ctx.fillRect(-h * 0.02, 0, h * 0.045, h * 0.3);
      ctx.restore();
    }
  });
  // festival flex banners on bamboo frames (greetings, no faces)
  const banner = (kn, en, bg, fg) => (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 12; k++) {
      ctx.fillStyle = k % 2 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.12)';
      ctx.beginPath();
      ctx.moveTo(w / 2, h * 0.42);
      ctx.arc(w / 2, h * 0.42, w * 0.9, (k / 12) * Math.PI * 2, ((k + 1) / 12) * Math.PI * 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#ffd65c';
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.42, w * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const s1 = fitFont(ctx, kn, w * 0.86, h * 0.1, 800, KANNADA);
    ctx.font = `800 ${s1}px ${KANNADA}`;
    ctx.fillText(kn, w / 2, h * 0.76);
    const s2 = fitFont(ctx, en, w * 0.86, h * 0.07, 800, SANS);
    ctx.font = `800 ${s2}px ${SANS}`;
    ctx.fillText(en, w / 2, h * 0.88);
  };
  atlas.add('blr_banner_1', 256, 340, banner('ಹಬ್ಬದ ಶುಭಾಶಯಗಳು', 'FESTIVAL GREETINGS', '#c2185b', '#ffffff'));
  atlas.add('blr_banner_2', 256, 340, banner('ಕನ್ನಡ ರಾಜ್ಯೋತ್ಸವದ ಶುಭಾಶಯಗಳು', 'HAPPY RAJYOTSAVA', '#d32f2f', '#ffe14d'));
  atlas.add('blr_banner_3', 256, 340, banner('ಶ್ರೀ ಗಣೇಶ ಉತ್ಸವ', 'GANESHA UTSAVA', '#f57c00', '#ffffff'));
  // the shops the captures single out, their names invented
  atlas.add('blr_kfc', 640, 160, knBoard('ಕರ್ನಾಟಕ ಫ್ರೈಡ್ ಚಿಕನ್', 'KARNATAKA FRIED CHICKEN', '#1f7a3a', '#ffe14d'));
  atlas.add('blr_burger', 512, 140, knBoard('ಬರ್ಗರ್ ಭವನ', 'BURGER BHAVAN', '#1f4fa6', '#ffb347'));
  atlas.add('blr_hopscotch', 768, 192, neonText('HOPSCOTCH', { color: '#f2c14e', weight: 900 }));
  atlas.add('blr_knockout', 768, 160, neonText('KNOCKOUT CLUB', { color: '#ffffff', weight: 900 }));
  atlas.add('blr_eye', 640, 160, knBoard('ದೃಷ್ಟಿ ಕಣ್ಣಿನ ಆಸ್ಪತ್ರೆ', 'DRISHTI EYE HOSPITAL', '#ffffff', '#c62828'));
  atlas.add('blr_megastore', 640, 160, knBoard('ಪೈಸಾ ವಸೂಲ್ ಎಲೆಕ್ಟ್ರಾನಿಕ್ಸ್', 'PAISA VASOOL ELECTRONICS', '#e8531c', '#ffffff'));
  atlas.add('blr_bakery', 512, 140, knBoard('ಸಕ್ಕರೆ ಬೇಕರಿ', 'SAKKARE BAKERY', '#2e7d4f', '#fff3c4'));
  atlas.add('blr_traffic', 512, 140, knBoard('ಸಂಚಾರ ಪೊಲೀಸ್ ಠಾಣೆ', 'TRAFFIC POLICE STATION', '#1f4fa6', '#ffffff'));
  atlas.add('blr_school1', 640, 160, knBoard('ಶಿಶು ವಿಕಾಸ ಪಬ್ಲಿಕ್ ಶಾಲೆ', 'SHISHU VIKAS PUBLIC SCHOOL', '#1f4fa6', '#ffffff'));
  atlas.add('blr_school2', 640, 160, knBoard('ಕಾವೇರಿ ವಿದ್ಯಾ ಮಂದಿರ', 'KAVERI VIDYA MANDIRA', '#7a1f1c', '#ffe14d'));
  atlas.add('blr_toilet', 384, 120, knBoard('ಇ-ಶೌಚಾಲಯ ₹2', 'e-TOILET  ₹2', '#1f8f8c', '#ffffff'));
  // the temples' names over their gates (the one on Double Road by the service road the map names after it)
  atlas.add('blr_temple_mun', 640, 120, knBoard('ಶ್ರೀ ಮುನೇಶ್ವರ ಸ್ವಾಮಿ ದೇವಸ್ಥಾನ', 'SRI MUNESHWARA SWAMY TEMPLE', '#b8432f', '#ffe14d'));
  atlas.add('blr_temple_vin', 640, 120, knBoard('ಶ್ರೀ ವಿನಾಯಕ ದೇವಸ್ಥಾನ', 'SRI VINAYAKA TEMPLE', '#b8432f', '#ffe14d'));
  atlas.add('blr_tea', 384, 120, knBoard('ಶ್ರೀ ಮಂಜುನಾಥ ಟೀ ಸ್ಟಾಲ್', 'SRI MANJUNATHA TEA STALL', '#1f5fb8', '#ffe14d'));
  // the city's humour on the hoardings, the bus shelters' roofs
  const ad = (head, sub, bg, fg, accent) => (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, h * 0.78, w, h * 0.22);
    ctx.fillStyle = fg;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const s1 = fitFont(ctx, head, w * 0.92, h * 0.34, 900, SANS);
    ctx.font = `900 ${s1}px ${SANS}`;
    ctx.fillText(head, w * 0.04, h * 0.32);
    const s2 = fitFont(ctx, sub, w * 0.92, h * 0.16, 700, SANS);
    ctx.font = `700 ${s2}px ${SANS}`;
    ctx.fillText(sub, w * 0.04, h * 0.62);
  };
  atlas.add('blr_ad_1', 768, 192, ad('SILK BOARD SURVIVORS CLUB', 'Membership: two hours, every evening. Snacks not included.', '#12355b', '#ffd65c', '#ffd65c'));
  atlas.add('blr_ad_2', 768, 192, ad('FILTER KAAPI AS A SERVICE', '99.9% uptime since 1942. Strong. Always.', '#4e2a12', '#fff1d6', '#c8893a'));
  atlas.add('blr_ad_3', 768, 192, ad('PG FOR TECHIES', 'Wi-Fi first. Walls later. 2 min to the metro.', '#1d6b3a', '#ffffff', '#ffd65c'));
  atlas.add('blr_ad_4', 768, 192, ad('100 FT ROAD PUB CRAWL', 'Finish before the last metro. We mean it.', '#4a1a6b', '#ffcf7a', '#e0457b'));
  atlas.add('blr_ad_5', 768, 192, ad('1BHK, INDIRANAGAR', 'Rent negotiable. (It is not.) Brokerage: one month.', '#ffffff', '#1d1d22', '#e8531c'));
  // the welded mesh on CMH Road's median past the station (cut out between its wires)
  atlas.add('blr_mesh', 128, 96, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#2f5d3a';
    ctx.lineWidth = 3;
    for (let x = 2; x < w; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 2; y < h; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
  });
  // the Kannada flag (yellow over red) on a pole at the junctions
  atlas.add('blr_kn_flag', 96, 64, (ctx, w, h) => {
    ctx.fillStyle = '#f2c81e';
    ctx.fillRect(0, 0, w, h / 2);
    ctx.fillStyle = '#d32f2f';
    ctx.fillRect(0, h / 2, w, h / 2);
  });
}

// ------------------------------------------------------------- Bandung

/**
 * Bandung's signs (the Asia-Afrika track, world/bandung.js): the start
 * banner, the city's green street-name boards, the lettering on the
 * landmarks, the shops' boards (invented names, no real brands), the
 * painters' canvases along Braga, the year plaques on the Deco parapets.
 */
function registerBandungSigns(atlas) {
  atlas.add('banner_start_bandung', 1536, 200, startBanner('BANDUNG GRAND PRIX'));
  for (const [key, name] of BDG_STREETS) {
    atlas.add('bdg_st_' + key, 768, 150, (ctx, w, h) => {
      ctx.fillStyle = '#0c6b3a';
      roundRect(ctx, 2, 2, w - 4, h - 4, 10);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      roundRect(ctx, 9, 9, w - 18, h - 18, 7);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const sz = fitFont(ctx, name, w * 0.88, h * 0.46, 700, SANS);
      ctx.font = `700 ${sz}px ${SANS}`;
      ctx.fillText(name, w / 2, h * 0.54);
    });
  }
  // the landmarks' names, cut out (no board behind)
  for (const [key, text, color, face] of BDG_LETTERS) {
    atlas.add('bdg_lt_' + key, 1536, 160, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const f = face === 'sans' ? SANS : SERIF;
      const sz = fitFont(ctx, text, w * 0.96, h * 0.74, 700, f);
      ctx.font = `700 ${sz}px ${f}`;
      ctx.fillStyle = 'rgba(40,40,40,0.5)';
      ctx.fillText(text, w / 2 + sz * 0.04, h * 0.54 + sz * 0.05);
      ctx.fillStyle = color;
      ctx.fillText(text, w / 2, h * 0.54);
    });
  }
  // the shops' boards: [name, ground, letters]
  BDG_SHOPS.forEach(([name, bg, fg], k) => {
    atlas.add('bdg_shop_' + k, 1024, 200, (ctx, w, h) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = fg;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.globalAlpha = 1;
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const sz = fitFont(ctx, name, w * 0.86, h * 0.58, 800, SANS);
      ctx.font = `800 ${sz}px ${SANS}`;
      ctx.fillText(name, w / 2, h * 0.54);
    });
  });
  // the painters' canvases along Braga (its sidewalk art market): oil paintings, brushwork
  // all over (a flat cartoon read as a picture stuck on the ground, the user said, 2026-12-04):
  // Tangkuban Perahu over rice terraces, a paddy at sunset, flowers in a vase, a Braga street,
  // a fishing boat at sea, a colour-field abstract, a Sundanese village, a mosque at dusk
  for (let k = 0; k < 8; k++) {
    atlas.add('bdg_paint_' + k, 256, 192, (ctx, w, h) => paintCanvas(ctx, w, h, k));
  }
  // year plaques on the Art Deco parapets
  for (const y of BDG_YEARS) {
    atlas.add('bdg_year_' + y, 512, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${h * 0.72}px ${SERIF}`;
      ctx.fillStyle = 'rgba(60,50,40,0.75)';
      ctx.fillText(String(y), w / 2, h * 0.56);
    });
  }
}

// ------------------------------------------------------------- Kolkata (the Christmas event)

/**
 * Park Street's signs (the Christmas event's track, world/parkStreet.js): the start banner,
 * the shops' boards (invented names, no real brands), the year plaques on the Deco parapets,
 * the Christmas banners strung across the street, the fair's gate at Allen Park, Santa's
 * signpost, the barricades' boards and the eight reindeer's names (Clement Clarke Moore's
 * 1823 poem: public domain) on the shutters.
 */
function registerKolkataSigns(atlas) {
  atlas.add('banner_start_kolkata', 1536, 200, startBanner('JINGLE RUSH  ·  PARK STREET', ['#a50f27', '#e0a91c']));
  KOL_SHOPS.forEach(([name, bg, fg], k) => {
    atlas.add('kol_shop_' + k, 1024, 200, (ctx, w, h) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = fg;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.globalAlpha = 1;
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const sz = fitFont(ctx, name, w * 0.86, h * 0.58, 800, SANS);
      ctx.font = `800 ${sz}px ${SANS}`;
      ctx.fillText(name, w / 2, h * 0.54);
    });
  });
  for (const y of KOL_YEARS) {
    atlas.add('kol_year_' + y, 512, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${h * 0.72}px ${SERIF}`;
      ctx.fillStyle = 'rgba(60,50,40,0.75)';
      ctx.fillText(String(y), w / 2, h * 0.56);
    });
  }
  // the banners across Park Street, lit: gold letters on red velvet
  atlas.add('kol_xmas_banner', 1536, 200, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#b3122c');
    g.addColorStop(1, '#7a0a1d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 8;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.fillStyle = '#ffe27a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = 'MERRY CHRISTMAS  ★  SHUBHO BORODIN';
    const sz = fitFont(ctx, text, w * 0.9, h * 0.5, 800, SERIF);
    ctx.font = `800 ${sz}px ${SERIF}`;
    ctx.fillText(text, w / 2, h * 0.54);
  });
  // the oval on Park Street's light gates (the festival's own sign, its words ours): a green
  // ring lettered round, the blue oval across it with CHRISTMAS in white, cut out
  atlas.add('kol_gate_logo', 1024, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    // the ring
    ctx.beginPath();
    ctx.ellipse(cx, cy, h * 0.47, h * 0.47, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#0c7a3e';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#9dffb8';
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, h * 0.33, h * 0.33, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#9dffb8';
    ctx.lineWidth = 6;
    ctx.stroke();
    // its words round the ring, top and bottom
    const arc = (text, r, top) => {
      ctx.save();
      ctx.font = `800 ${h * 0.085}px ${SANS}`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const span = Math.PI * 0.62;
      const n = text.length;
      for (let k = 0; k < n; k++) {
        const a = (top ? -Math.PI / 2 : Math.PI / 2) + (top ? 1 : -1) * (k / (n - 1) - 0.5) * span;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        ctx.rotate(a + (top ? Math.PI / 2 : -Math.PI / 2));
        ctx.fillText(text[k], 0, 0);
        ctx.restore();
      }
      ctx.restore();
    };
    arc('BORO DIN', h * 0.4, true);
    arc('PARK STREET', h * 0.4, false);
    // the oval across it
    ctx.beginPath();
    ctx.ellipse(cx, cy, w * 0.47, h * 0.19, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#123a9c';
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#7fd0ff';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const sz = fitFont(ctx, 'CHRISTMAS', w * 0.78, h * 0.26, 800, SERIF);
    ctx.font = `800 ${sz}px ${SERIF}`;
    ctx.shadowColor = '#bfe6ff';
    ctx.shadowBlur = 18;
    ctx.fillText('CHRISTMAS', cx, cy + h * 0.015);
    ctx.shadowBlur = 0;
  });
  // the fair's gate at Allen Park
  atlas.add('kol_fair_gate', 1536, 260, (ctx, w, h) => {
    ctx.fillStyle = '#0f5a3a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e0b13c';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe9a8';
    let sz = fitFont(ctx, 'CHRISTMAS FAIR', w * 0.86, h * 0.42, 800, SERIF);
    ctx.font = `800 ${sz}px ${SERIF}`;
    ctx.fillText('CHRISTMAS FAIR', w / 2, h * 0.4);
    ctx.fillStyle = '#ffffff';
    sz = fitFont(ctx, 'ALLEN PARK  ·  ALL WELCOME', w * 0.8, h * 0.22, 700, SANS);
    ctx.font = `700 ${sz}px ${SANS}`;
    ctx.fillText('ALLEN PARK  ·  ALL WELCOME', w / 2, h * 0.74);
  });
  // Santa's signpost: the North Pole, as far as it is from Park Street (about 7,500 km)
  atlas.add('kol_santa_sign', 768, 200, boardText([{ text: 'NORTH POLE', scale: 0.8 }, { text: '7,500 KM  →', scale: 0.62 }], { bg: '#f4f1ea', fg: '#a50f27', border: '#a50f27', radius: 10 }));
  atlas.add('kol_barricade', 768, 140, boardText([{ text: 'CROWD CONTROL', scale: 0.8 }], { bg: '#ffffff', fg: '#c8202b', border: '#c8202b', radius: 6 }));
  KOL_REINDEER.forEach((name, k) => atlas.add('kol_deer_' + k, 512, 128, boardText([{ text: name, scale: 0.8 }], { bg: '#7b4a2a', fg: '#efe0c2', border: '#efe0c2', radius: 8 })));
  atlas.add('kol_since', 768, 160, boardText([{ text: 'BAKERS & CONFECTIONERS', scale: 0.55 }, { text: 'SINCE 1883', scale: 0.75 }], { bg: '#2b1a12', fg: '#f1d9a8', border: '#c9a23a', radius: 8 }));
}

/** Park Street's shops (invented: no real brand): [name, ground, letters]. */
export const KOL_SHOPS = [
  ['ESPRESSO ROW', '#2b1a12', '#f1d9a8'],
  ['PLUM & CO. BAKERS', '#6d0f1c', '#fff3d6'],
  ['THE JAZZ CELLAR', '#14233f', '#ffd23f'],
  ['BOOKS & PRINTS', '#1f3d5a', '#ffffff'],
  ['CHELO KEBAB HOUSE', '#7a2e12', '#fff8e0'],
  ['MISHTI · SWEETS', '#e8a21a', '#3a1a0a'],
  ['TAILORS & OUTFITTERS', '#222222', '#f3c64a'],
  ['CAMERA HOUSE', '#3a3a3a', '#ffffff'],
  ['TANGRA NOODLES', '#c8202b', '#fff3d6'],
  ['THE OLD MANSION BAR', '#0f3b2a', '#e8d9a0'],
  ['RECORD ROOM', '#5a2a6b', '#ffffff'],
  ['CHEMIST', '#0f6b3a', '#ffffff'],
  ['BIRYANI HOUSE', '#1d3f8f', '#ffd27a'],
  ['TRAVELS & TOURS', '#14478a', '#ffffff'],
  ['ROSOGOLLA CORNER', '#f0e2c0', '#7a2e12'],
  ['CHRISTMAS CAKES', '#a50f27', '#ffe27a'],
];
export const KOL_YEARS = [1910, 1922, 1928, 1934, 1936, 1940];
/** The eight reindeer, as Moore's poem names them (1823). */
export const KOL_REINDEER = ['DASHER', 'DANCER', 'PRANCER', 'VIXEN', 'COMET', 'CUPID', 'DONDER', 'BLITZEN'];

/** Bandung's street names: [key, name as the boards letter it]. */
export const BDG_STREETS = [
  ['braga', 'Jl. Braga'],
  ['asiaafrika', 'Jl. Asia Afrika'],
  ['lembong', 'Jl. Lembong'],
  ['veteran', 'Jl. Veteran'],
  ['embong', 'Jl. Embong'],
  ['banceuy', 'Jl. Banceuy'],
  ['majapahit', 'Jl. Majapahit'],
  ['abc', 'Jl. ABC'],
  ['naripan', 'Jl. Naripan'],
];
/** The lettering on Bandung's landmarks: [key, text, colour, face]. */
export const BDG_LETTERS = [
  ['merdeka', 'GEDUNG MERDEKA', '#c9a74a'],
  ['preanger', 'GRAND HOTEL PREANGER', '#2f3d4b', 'sans'],
  ['savoy', 'SAVOY HOMANN', '#2f3d4b', 'sans'],
  ['bi', 'BANK INDONESIA', '#3c3a36'],
  ['masjid', 'MASJID RAYA BANDUNG', '#1f6b4a'],
  ['citywalk', 'BRAGA CITYWALK', '#ffffff', 'sans'],
  ['kaa', 'MUSEUM KONFERENSI ASIA AFRIKA', '#c9a74a'],
];
/** The shops' boards (invented: no real brand): [name, ground, letters]. */
export const BDG_SHOPS = [
  ['KOPI BRAGA', '#3b2a20', '#f1d9a8'],
  ['TOKO ROTI SARI', '#7a1f1f', '#fff3d6'],
  ['GALERI LUKIS', '#1f3d5a', '#ffffff'],
  ['APOTEK SEHAT', '#0f6b3a', '#ffffff'],
  ['BATIK PARAHYANGAN', '#5a2a12', '#f6d27a'],
  ['OPTIK KOTA', '#1d3f8f', '#ffffff'],
  ['ELEKTRONIK JAYA', '#c8202b', '#ffffff'],
  ['RUMAH MAKAN SUNDA', '#2e6b2e', '#fff8e0'],
  ['SEPATU & TAS', '#222222', '#f3c64a'],
  ['TOKO BUKU', '#6b3a8a', '#ffffff'],
  ['ES KRIM', '#e8618c', '#ffffff'],
  ['BAKSO MANG UDIN', '#e8a21a', '#3a1a0a'],
  ['SERVIS HP', '#3a3a3a', '#ffd21f'],
  ['PERCETAKAN', '#14478a', '#ffffff'],
  ['KAIN & TEKSTIL', '#7a4a12', '#ffffff'],
  ['SURABI ENHAI', '#f0e2c0', '#7a2e12'],
];
export const BDG_YEARS = [1923, 1926, 1929, 1931, 1936, 1938];


/**
 * One of Braga's oil paintings (registerBandungSigns): each scene laid in as broad shapes, then
 * worked over with short strokes of varied colour, so it reads as paint on canvas from the road.
 */
function paintCanvas(ctx, w, h, k) {
  const rnd = mulberry32(400 + k * 17);
  const hex = (c) => new THREE.Color(c);
  // (a stroke of colour c varied a little, along angle a)
  const stroke = (x, y, c, len = 10, a = rnd() * Math.PI, wid = 3 + rnd() * 3, vary = 0.08) => {
    const col = hex(c).offsetHSL((rnd() - 0.5) * vary * 0.4, (rnd() - 0.5) * vary, (rnd() - 0.5) * vary * 1.6);
    ctx.strokeStyle = '#' + col.getHexString();
    ctx.lineWidth = wid;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - (Math.cos(a) * len) / 2, y - (Math.sin(a) * len) / 2);
    ctx.lineTo(x + (Math.cos(a) * len) / 2, y + (Math.sin(a) * len) / 2);
    ctx.stroke();
  };
  // (strokes over a band of rows y0..y1, the colour by height)
  const band = (y0, y1, colAt, n = 260, a = 0.1, len = 12) => {
    for (let i = 0; i < n; i++) {
      const y = y0 + rnd() * (y1 - y0);
      stroke(rnd() * w, y, colAt((y - y0) / Math.max(1, y1 - y0)), len * (0.6 + rnd() * 0.8), a + (rnd() - 0.5) * 0.5);
    }
  };
  const mix = (c1, c2, t) => '#' + hex(c1).lerp(hex(c2), Math.max(0, Math.min(1, t))).getHexString();
  const sky = (top, low, y1) => {
    const g = ctx.createLinearGradient(0, 0, 0, y1);
    g.addColorStop(0, top);
    g.addColorStop(1, low);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, y1 + 2);
    band(0, y1, (t) => mix(top, low, t), 220, 0.05, 16);
  };
  const poly = (pts, c) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h)));
    ctx.closePath();
    ctx.fill();
  };
  // (strokes inside a polygon's bounding rows, kept to it by the canvas clip)
  const inside = (pts, colAt, n = 180, a = 0.2, len = 10) => {
    ctx.save();
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h)));
    ctx.closePath();
    ctx.clip();
    const ys = pts.map((p) => p[1] * h);
    band(Math.min(...ys), Math.max(...ys), colAt, n, a, len);
    ctx.restore();
  };
  ctx.fillStyle = '#d8cdb4';
  ctx.fillRect(0, 0, w, h);
  if (k === 0 || k === 6) {
    // Tangkuban Perahu's long back over terraced green (6: bamboo houses in front)
    sky(k ? '#8fb8d8' : '#6fa3d6', '#f2e4c2', h * 0.55);
    const hill = [[0, 0.6], [0.18, 0.4], [0.32, 0.33], [0.7, 0.31], [0.86, 0.42], [1, 0.52], [1, 1], [0, 1]];
    poly(hill, '#55657e');
    inside(hill, (t) => mix('#4d5c78', '#5f7a64', t), 220, -0.2, 14);
    for (let r = 0; r < 6; r++) {
      const y0 = 0.6 + r * 0.07;
      const terrace = [[0, y0], [1, y0 - 0.04], [1, y0 + 0.06], [0, y0 + 0.1]];
      const c = ['#5d9a3e', '#78b04f', '#4f8a36', '#8cc45c', '#66a046', '#4a7f33'][r];
      poly(terrace, c);
      inside(terrace, () => c, 90, -0.05, 12);
    }
    if (k === 6) {
      for (let i = 0; i < 4; i++) {
        const x = 0.12 + i * 0.22, y = 0.66 + (i % 2) * 0.05;
        poly([[x, y + 0.14], [x + 0.14, y + 0.14], [x + 0.14, y + 0.05], [x, y + 0.05]], '#c9a46c');
        poly([[x - 0.03, y + 0.06], [x + 0.07, y - 0.04], [x + 0.17, y + 0.06]], '#5a3a26');
      }
    }
  } else if (k === 1) {
    // a paddy at sunset, palms against the sky
    sky('#e86a3a', '#f8d276', h * 0.6);
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(w * 0.62, h * 0.52, 16, 0, Math.PI * 2);
    ctx.fill();
    const field = [[0, 0.6], [1, 0.6], [1, 1], [0, 1]];
    poly(field, '#7a5a2c');
    inside(field, (t) => mix('#f0a24a', '#4a3a1e', t), 320, 0.02, 18);
    for (const px of [0.14, 0.3, 0.82]) {
      ctx.strokeStyle = '#2a1a12';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(px * w, h * 0.62);
      ctx.quadraticCurveTo(px * w + 6, h * 0.42, px * w + 2, h * 0.3);
      ctx.stroke();
      for (let f = 0; f < 7; f++) stroke(px * w + 2 + Math.cos(f) * 10, h * 0.3 + Math.sin(f * 1.7) * 4, '#2a1a12', 22, f * 0.9, 3, 0.02);
    }
  } else if (k === 2) {
    // flowers in a blue vase on a dark ground
    ctx.fillStyle = '#2e2a26';
    ctx.fillRect(0, 0, w, h);
    band(0, h, (t) => mix('#3a332b', '#1e1b18', t), 300, 0.8, 14);
    poly([[0.4, 0.62], [0.6, 0.62], [0.63, 0.92], [0.37, 0.92]], '#355a8c');
    inside([[0.4, 0.62], [0.6, 0.62], [0.63, 0.92], [0.37, 0.92]], (t) => mix('#4a78b0', '#22406a', t), 80, 1.4, 8);
    for (let f = 0; f < 16; f++) {
      const x = w * (0.28 + rnd() * 0.44), y = h * (0.16 + rnd() * 0.42);
      const c = ['#d8262b', '#f3c64a', '#e8618c', '#f4f0e6', '#8a5ac8'][f % 5];
      for (let p = 0; p < 7; p++) stroke(x + (rnd() - 0.5) * 12, y + (rnd() - 0.5) * 12, c, 8, rnd() * 6, 5, 0.12);
      stroke(x, y + 14, '#3f6a2e', 16, 1.5, 2, 0.1);
    }
  } else if (k === 3) {
    // a Braga street: white colonial fronts, a red roof, the shade under the awnings
    sky('#7fb2dc', '#e8eef2', h * 0.45);
    const fronts = [[0, 0.24, 0.3], [0.3, 0.3, 0.24], [0.54, 0.18, 0.26], [0.8, 0.28, 0.2]];
    for (const [x, y, ww] of fronts) {
      const r = [[x, y], [x + ww, y], [x + ww, 0.82], [x, 0.82]];
      const c = ['#efe6d2', '#e6dcc4', '#f2ebdc', '#dfe6e0'][Math.floor(rnd() * 4)];
      poly(r, c);
      inside(r, (t) => mix(c, '#b9ad94', t * 0.6), 90, 1.57, 8);
      for (let wy = y + 0.07; wy < 0.62; wy += 0.14) for (let wx = x + 0.04; wx < x + ww - 0.05; wx += 0.09) poly([[wx, wy], [wx + 0.04, wy], [wx + 0.04, wy + 0.08], [wx, wy + 0.08]], '#3a4a5a');
    }
    poly([[0.54, 0.18], [0.67, 0.08], [0.8, 0.18]], '#b5502e');
    poly([[0, 0.82], [1, 0.82], [1, 1], [0, 1]], '#6c6660');
    inside([[0, 0.82], [1, 0.82], [1, 1], [0, 1]], (t) => mix('#8a847a', '#4c4844', t), 160, 0, 10);
  } else if (k === 4) {
    // a fishing boat on a green-blue sea
    sky('#a9cfe6', '#f4efe0', h * 0.5);
    const sea = [[0, 0.5], [1, 0.5], [1, 1], [0, 1]];
    poly(sea, '#2f7a8a');
    inside(sea, (t) => mix('#5fb0bc', '#1f4f66', t), 360, 0, 16);
    poly([[0.3, 0.66], [0.72, 0.66], [0.66, 0.76], [0.36, 0.76]], '#c0392b');
    poly([[0.36, 0.76], [0.66, 0.76], [0.64, 0.79], [0.38, 0.79]], '#f2e6c8');
    poly([[0.5, 0.3], [0.5, 0.66], [0.66, 0.64]], '#f4ecd8');
    ctx.fillStyle = '#3a2a1a';
    ctx.fillRect(w * 0.495, h * 0.28, 2, h * 0.39);
  } else if (k === 5) {
    // a colour-field abstract
    const cols = ['#c2402e', '#e7b33a', '#2c4f7a', '#e8e0cc', '#3a6a4a'];
    for (let i = 0; i < 5; i++) {
      const x0 = rnd() * 0.5, y0 = rnd() * 0.6;
      const r = [[x0, y0], [x0 + 0.3 + rnd() * 0.3, y0], [x0 + 0.3 + rnd() * 0.3, y0 + 0.25 + rnd() * 0.3], [x0, y0 + 0.25 + rnd() * 0.3]];
      poly(r, cols[i]);
      inside(r, () => cols[i], 120, rnd() * 3, 14);
    }
  } else {
    // the mosque's dome and minarets at dusk
    sky('#2c3a6e', '#e59a6a', h * 0.72);
    poly([[0.3, 0.72], [0.3, 0.5], [0.5, 0.36], [0.7, 0.5], [0.7, 0.72]], '#1f1c2a');
    for (const x of [0.16, 0.84]) poly([[x - 0.025, 0.72], [x - 0.025, 0.22], [x, 0.16], [x + 0.025, 0.22], [x + 0.025, 0.72]], '#1f1c2a');
    for (let i = 0; i < 6; i++) poly([[0.34 + i * 0.055, 0.58], [0.37 + i * 0.055, 0.58], [0.37 + i * 0.055, 0.64], [0.34 + i * 0.055, 0.64]], '#f6c66a');
    const ground = [[0, 0.72], [1, 0.72], [1, 1], [0, 1]];
    poly(ground, '#2a2438');
    inside(ground, (t) => mix('#3c3450', '#1a1626', t), 140, 0, 14);
  }
  // the canvas's weave under the paint, and its varnish's sheen
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(${rnd() < 0.5 ? '255,250,240' : '30,24,18'},${0.04 + rnd() * 0.05})`;
    ctx.fillRect(rnd() * w, rnd() * h, 1.5, 1.5);
  }
}
