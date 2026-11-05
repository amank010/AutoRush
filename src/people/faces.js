import * as THREE from 'three';
import { makeCanvas, mulberry32 } from '../world/textures.js';

/**
 * The painted faces, one atlas every person shares: 16 faces nobody has, drawn
 * with canvas strokes in the game's comic style: big, clear features, because a
 * face is a few dozen pixels across when anyone sees it. Eight men, eight women, young
 * and old, moustaches, stubble, kajal, a bindi... Each cell is what goes over
 * the skin: features and soft painted shadows, transparent elsewhere, so a face
 * takes any skin tone (Person shader: skin * (1 - a) + rgb). The cell's
 * coordinates are the head's flat projection from the front, set up by the
 * asset build so that eyes fall at (0.33, 0.58) and (0.67, 0.58) and the mouth
 * at (0.5, 0.24).
 */
export const FACE_GRID = 4;
export const MEN = [0, 1, 2, 3, 4, 5, 6, 7];
export const WOMEN = [8, 9, 10, 11, 12, 13, 14, 15];

const FACES = [
  // men
  { brow: 1.25, stache: 1, beard: 0.15, age: 0.2, lip: '#7b3f35' },
  { brow: 1.1, stache: 0.7, beard: 0.6, age: 0.1, lip: '#83463b' },
  { brow: 1, stache: 0, beard: 0.12, age: 0, lip: '#8b4f43' },
  { brow: 1.35, stache: 1.2, beard: 0, age: 0.55, lip: '#6f3a31', grey: 0.5 },
  { brow: 1.05, stache: 0.5, beard: 0.85, age: 0.25, lip: '#7b3f35' },
  { brow: 1.15, stache: 0.9, beard: 0.1, age: 0.75, lip: '#6a3a32', grey: 0.9, specs: 1 },
  { brow: 1, stache: 0, beard: 0.05, age: 0.1, lip: '#8f5346', specs: 1 },
  { brow: 1.2, stache: 1, beard: 0.3, age: 0.4, lip: '#74403a', tilak: 1 },
  // women
  { brow: 0.72, kajal: 1, lip: '#a4323f', bindi: '#c2182b', age: 0.05 },
  { brow: 0.78, kajal: 0.7, lip: '#8e3a44', age: 0 },
  { brow: 0.7, kajal: 1, lip: '#b72c46', bindi: '#7a1f5c', age: 0.15 },
  { brow: 0.82, kajal: 0.5, lip: '#8f4a48', age: 0.55, bindi: '#b5121f', grey: 0.15 },
  { brow: 0.75, kajal: 0.9, lip: '#c43a3f', age: 0 },
  { brow: 0.8, kajal: 0.6, lip: '#94464a', age: 0.35, bindi: '#c2182b' },
  { brow: 0.72, kajal: 1, lip: '#a92a5a', bindi: '#1d1a55', age: 0.05 },
  { brow: 0.85, kajal: 0.4, lip: '#7f4442', age: 0.75, grey: 0.7, specs: 1 },
];

function paintFace(c, x0, y0, S, f, rnd) {
  // u, v of the face -> canvas (v up)
  const X = (u) => x0 + u * S;
  const Y = (v) => y0 + (1 - v) * S;
  const L = (u) => u * S;
  const hair = f.grey ? `rgba(${40 + 150 * f.grey},${36 + 150 * f.grey},${34 + 150 * f.grey},1)` : '#191210';
  const blob = (u, v, ru, rv, rgba, stop = 0) => {
    c.save();
    c.translate(X(u), Y(v));
    c.scale(1, rv / ru);
    const g = c.createRadialGradient(0, 0, L(ru) * stop, 0, 0, L(ru));
    g.addColorStop(0, rgba);
    g.addColorStop(1, rgba.replace(/[\d.]+\)$/, '0)'));
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, L(ru), 0, Math.PI * 2);
    c.fill();
    c.restore();
  };
  // ---- soft painted shadows: the form under the features
  const SH = '58,28,14';
  for (const s of [-1, 1]) {
    const u = 0.5 + s * 0.17;
    blob(u, 0.585, 0.135, 0.085, `rgba(${SH},0.32)`); // the eye's socket
    blob(0.5 + s * 0.062, 0.42, 0.04, 0.12, `rgba(${SH},0.2)`); // the nose's side
    blob(0.5 + s * 0.33, 0.28, 0.13, 0.17, `rgba(${SH},0.22)`); // under the cheekbone
    blob(0.5 + s * 0.25, 0.42, 0.11, 0.08, 'rgba(255,214,180,0.13)'); // the cheekbone's light
    if (f.age) {
      c.strokeStyle = `rgba(${SH},${0.3 * f.age})`;
      c.lineWidth = L(0.008);
      c.beginPath();
      c.moveTo(X(0.5 + s * 0.12), Y(0.36));
      c.quadraticCurveTo(X(0.5 + s * 0.19), Y(0.28), X(0.5 + s * 0.17), Y(0.19)); // smile line
      c.moveTo(X(0.5 + s * 0.27), Y(0.59));
      c.lineTo(X(0.5 + s * 0.33), Y(0.57)); // crow's foot
      c.stroke();
    }
  }
  blob(0.5, 0.45, 0.03, 0.12, 'rgba(255,224,196,0.2)'); // the bridge's light
  blob(0.5, 0.16, 0.13, 0.035, `rgba(${SH},0.28)`); // under the lower lip
  blob(0.5, 0.78, 0.26, 0.1, 'rgba(255,220,190,0.08)'); // forehead
  blob(0.5, 0.335, 0.06, 0.032, `rgba(${SH},0.5)`); // the nose's underside
  // ---- nostrils
  c.fillStyle = 'rgba(38,16,10,0.75)';
  for (const s of [-1, 1]) {
    c.beginPath();
    c.ellipse(X(0.5 + s * 0.034), Y(0.345), L(0.02), L(0.012), s * 0.3, 0, Math.PI * 2);
    c.fill();
  }
  // ---- eyes
  for (const s of [-1, 1]) {
    const cx = 0.5 + s * 0.17;
    const cy = 0.58;
    const w = 0.098;
    const h = f.kajal ? 0.058 : 0.054;
    const outer = cx + s * w;
    const inner = cx - s * w;
    const lid = new Path2D();
    lid.moveTo(X(inner), Y(cy - 0.006));
    lid.quadraticCurveTo(X(cx), Y(cy + h * 1.5), X(outer), Y(cy + 0.008));
    lid.quadraticCurveTo(X(cx), Y(cy - h * 0.95), X(inner), Y(cy - 0.006));
    c.fillStyle = '#f6f1e8';
    c.fill(lid);
    c.save();
    c.clip(lid);
    c.fillStyle = '#2d1a0e';
    c.beginPath();
    c.arc(X(cx), Y(cy + 0.006), L(0.046), 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#07040a';
    c.beginPath();
    c.arc(X(cx), Y(cy + 0.006), L(0.026), 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.95)';
    c.beginPath();
    c.arc(X(cx + 0.016), Y(cy + 0.024), L(0.011), 0, Math.PI * 2);
    c.fill();
    // the upper lid's shadow across the eye
    const g = c.createLinearGradient(0, Y(cy + h), 0, Y(cy - 0.002));
    g.addColorStop(0, 'rgba(30,14,8,0.35)');
    g.addColorStop(1, 'rgba(30,14,8,0)');
    c.fillStyle = g;
    c.fillRect(X(cx - w), Y(cy + h * 1.5), L(w * 2), L(h * 1.6));
    c.restore();
    // lashes: the upper line, heavy with kajal, a flick at the corner
    c.lineCap = 'round';
    c.strokeStyle = '#120b08';
    c.lineWidth = L(f.kajal ? 0.017 + f.kajal * 0.008 : 0.016);
    c.beginPath();
    c.moveTo(X(inner), Y(cy - 0.004));
    c.quadraticCurveTo(X(cx), Y(cy + h * 1.52), X(outer + (f.kajal ? s * 0.014 : 0)), Y(cy + (f.kajal ? 0.022 : 0.008)));
    c.stroke();
    c.lineWidth = L(0.005 + (f.kajal || 0) * 0.005);
    c.strokeStyle = f.kajal ? '#1a100c' : 'rgba(40,20,12,0.7)';
    c.beginPath();
    c.moveTo(X(inner + s * 0.01), Y(cy - 0.012));
    c.quadraticCurveTo(X(cx), Y(cy - h * 1.02), X(outer), Y(cy + 0.004));
    c.stroke();
    // the crease over it
    c.lineWidth = L(0.006);
    c.strokeStyle = 'rgba(50,24,14,0.55)';
    c.beginPath();
    c.moveTo(X(inner + s * 0.006), Y(cy + h * 1.15));
    c.quadraticCurveTo(X(cx), Y(cy + h * 2.05), X(outer), Y(cy + h * 0.7));
    c.stroke();
    // the brow: thick by the nose, tapering out
    const bw = f.brow;
    c.fillStyle = hair;
    c.beginPath();
    c.moveTo(X(cx - s * 0.108), Y(cy + 0.098));
    c.quadraticCurveTo(X(cx + s * 0.005), Y(cy + 0.14 + 0.016 * bw), X(cx + s * 0.128), Y(cy + 0.08));
    c.quadraticCurveTo(X(cx + s * 0.005), Y(cy + 0.122 - 0.012 * bw), X(cx - s * 0.108), Y(cy + 0.098 - 0.04 * bw));
    c.closePath();
    c.fill();
  }
  // ---- mouth: the lips' colour, the upper one in shade, the line between them
  const my = 0.24;
  const mw = f.kajal !== undefined ? 0.098 : 0.112;
  const lip = f.lip;
  c.fillStyle = lip;
  c.beginPath();
  c.moveTo(X(0.5 - mw), Y(my));
  c.quadraticCurveTo(X(0.5 - mw * 0.4), Y(my + 0.038), X(0.5 - 0.012), Y(my + 0.03));
  c.quadraticCurveTo(X(0.5), Y(my + 0.024), X(0.5 + 0.012), Y(my + 0.03));
  c.quadraticCurveTo(X(0.5 + mw * 0.4), Y(my + 0.038), X(0.5 + mw), Y(my));
  c.quadraticCurveTo(X(0.5), Y(my - 0.066), X(0.5 - mw), Y(my));
  c.closePath();
  c.fill();
  c.fillStyle = 'rgba(30,10,8,0.28)';
  c.beginPath();
  c.moveTo(X(0.5 - mw), Y(my));
  c.quadraticCurveTo(X(0.5 - mw * 0.4), Y(my + 0.038), X(0.5 - 0.012), Y(my + 0.03));
  c.quadraticCurveTo(X(0.5), Y(my + 0.024), X(0.5 + 0.012), Y(my + 0.03));
  c.quadraticCurveTo(X(0.5 + mw * 0.4), Y(my + 0.038), X(0.5 + mw), Y(my));
  c.quadraticCurveTo(X(0.5), Y(my - 0.012), X(0.5 - mw), Y(my));
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(30,10,8,0.9)';
  c.lineWidth = L(0.011);
  c.beginPath();
  c.moveTo(X(0.5 - mw * 1.06), Y(my + 0.002));
  c.quadraticCurveTo(X(0.5), Y(my - 0.012), X(0.5 + mw * 1.06), Y(my + 0.002));
  c.stroke();
  c.fillStyle = 'rgba(255,240,230,0.25)';
  c.beginPath();
  c.ellipse(X(0.5), Y(my - 0.032), L(0.04), L(0.009), 0, 0, Math.PI * 2);
  c.fill();
  // ---- moustache: thick, from under the nose out past the mouth's corners, its ends turned down
  if (f.stache) {
    c.fillStyle = hair;
    const sz = 0.6 + f.stache * 0.55;
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(X(0.5 - s * 0.008), Y(my + 0.092));
      c.quadraticCurveTo(X(0.5 + s * 0.09), Y(my + 0.09 + 0.05 * sz), X(0.5 + s * (0.15 + 0.05 * sz)), Y(my - 0.03 * sz));
      c.quadraticCurveTo(X(0.5 + s * 0.1), Y(my + 0.03), X(0.5 - s * 0.008), Y(my + 0.042));
      c.closePath();
      c.fill();
    }
  }
  // ---- beard or stubble, flecked in stroke by stroke
  if (f.beard) {
    for (let k = 0; k < 900 * f.beard; k++) {
      const a = rnd() * Math.PI;
      const r = 0.75 + rnd() * 0.4;
      const u = 0.5 + Math.cos(a) * 0.33 * r;
      const v = 0.3 - Math.sin(a) * 0.3 * r;
      if (v > 0.33 + Math.abs(u - 0.5) * 0.25 || (Math.abs(u - 0.5) < 0.12 && Math.abs(v - my) < 0.07)) continue;
      // (not round the cheeks: the paint is projected from the front, and there a fleck smears into a dirty patch)
      if (Math.abs(u - 0.5) > 0.24) continue;
      c.strokeStyle = `rgba(22,14,10,${0.14 + f.beard * 0.3})`;
      c.lineWidth = L(0.004 + f.beard * 0.005);
      c.beginPath();
      c.moveTo(X(u), Y(v));
      c.lineTo(X(u + (0.5 - u) * 0.05), Y(v - 0.016 - rnd() * 0.012));
      c.stroke();
    }
  }
  if (f.bindi) {
    c.fillStyle = f.bindi;
    c.beginPath();
    c.arc(X(0.5), Y(0.68), L(0.019), 0, Math.PI * 2);
    c.fill();
  }
  if (f.tilak) {
    c.fillStyle = '#c22a18';
    c.fillRect(X(0.487), Y(0.76), L(0.026), L(0.09));
  }
  if (f.specs) {
    c.strokeStyle = '#1c1612';
    c.lineWidth = L(0.012);
    for (const s of [-1, 1]) {
      c.beginPath();
      c.ellipse(X(0.5 + s * 0.17), Y(0.575), L(0.1), L(0.075), 0, 0, Math.PI * 2);
      c.stroke();
    }
    c.beginPath();
    c.moveTo(X(0.42), Y(0.59));
    c.quadraticCurveTo(X(0.5), Y(0.61), X(0.58), Y(0.59));
    c.stroke();
  }
}

/** The atlas, on a canvas. size: pixels across (each cell a quarter of that). */
export function faceAtlas(size = 1024) {
  const canvas = makeCanvas(size, size);
  const c = canvas.getContext('2d');
  const S = size / FACE_GRID;
  FACES.forEach((f, i) => {
    const rnd = mulberry32(100 + i);
    c.save();
    c.beginPath();
    c.rect((i % FACE_GRID) * S, Math.floor(i / FACE_GRID) * S, S, S);
    c.clip();
    paintFace(c, (i % FACE_GRID) * S, Math.floor(i / FACE_GRID) * S, S, f, rnd);
    c.restore();
  });
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.premultiplyAlpha = true;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
