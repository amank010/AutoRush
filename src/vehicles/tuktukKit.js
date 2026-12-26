import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { lamps } from './lamps.js';
import { THAI, hasThai } from './thai.js';

/**
 * Bangkok's tuk-tuk (a livery with kit: 'tuktuk'): a body of its own on our auto's frame
 * (metres, +z forward, +x its left, y up), nothing of the Indian auto's left but its handlebar.
 * Built from photographs of the real ones (2.9 m long, 1.4 wide, 1.9 high, its wheels 2.06 apart):
 *
 *  - a narrow front shell leaning out over the wheel, one big headlamp in the middle of it and a
 *    smaller one on a pod at each corner, the windscreen in a surround of another colour, the
 *    yellow plate across its foot;
 *  - a round mudguard like a hat, on a sprung fork, painted steel wheels;
 *  - open sides: a floor of chequer plate, the driver's saddle over the engine, a striped roll
 *    cushion behind him;
 *  - a painted tub over the rear wheels, its corners round, stainless strips along its edges,
 *    chrome wings, the registration in a yellow oval; a pleated vinyl bench in it, its back
 *    looking out over a chrome rack of bars and scrolls;
 *  - a vinyl canopy stretched over bows on chrome posts, a scalloped fringe round it, a TAXI
 *    lamp on its front; five coloured lamps and a line of light under it, lit from dusk.
 *
 * h: the model's helpers ({ tag, outline, base, atlas }): base the Indian auto's template.
 */

const O = new THREE.Vector3();
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** A value read off a list of [at, value], straight between them. */
function along(list, x) {
  if (x <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) {
    const [b, v] = list[i];
    if (x <= b) {
      const [a, u] = list[i - 1];
      const t = (x - a) / (b - a);
      return lerp(u, v, t * t * (3 - 2 * t) * 0.5 + t * 0.5);
    }
  }
  return list.at(-1)[1];
}

// the two axles and the wheels on them
export const AXLES = { front: 1.06, rear: -1.0, r: 0.25, wide: 0.066, track: 0.592 };
// (the uprights behind the driver stand where the guns' clamps are: weapons/gunModels.js ROD)
const POST = { xL: 0.565, xR: -0.555, z: -0.128, r: 0.0155 };
// the tub: its sides' middle, its back, its floor and its rail
const TUB = { x: 0.6, back: -1.5, front: -0.4, y0: 0.42, y1: 0.76, r: 0.1 };
// the canopy: its front lip and its back, its height over the middle, how far its edges hang under that
const ROOF = { front: 0.98, back: -1.57, x: 0.69, top: 1.885, drop: 0.125 };
const BOWS = [-1.5, -1.03, -0.56, -0.128, 0.34, 0.74];

// ------------------------------------------------------------------ shapes

/** A sheet through a grid of points (rows of [x, y, z], each as long as the next). */
function sheet(rows, { closed = false, flip = false } = {}) {
  const n = rows[0].length;
  const pos = [];
  const idx = [];
  for (const r of rows) for (const p of r) pos.push(p[0], p[1], p[2]);
  const m = closed ? n : n - 1;
  for (let i = 1; i < rows.length; i++) {
    for (let j = 0; j < m; j++) {
      const a = (i - 1) * n + j;
      const b = (i - 1) * n + ((j + 1) % n);
      const c = i * n + j;
      const d = i * n + ((j + 1) % n);
      if (flip) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * On a phone (h.lite) the same tuk-tuk in fewer triangles: its bars and turned parts with fewer sides,
 * its sheets coarser. Eight of them stand on a grid, and it has far more bars than the Indian auto.
 * Set as a kit is built (buildTuktukKit), read by the helpers below.
 */
let LITE = false;
/** n on a computer, about `k` of it on a phone, `least` at the fewest. */
const few = (n, k = 0.6, least = 4) => (LITE ? Math.max(least, Math.round(n * k)) : n);

/** A round bar from a to b. */
function rod(a, b, r, radial = 8, r1 = r, open = false) {
  radial = few(radial, 0.55, r < 0.016 ? 4 : 5);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r, len, radial, 1, open);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

/** A bent tube through points. */
function tube(pts, r, { seg = pts.length * 4, radial = 7, closed = false, tension = 0.5 } = {}) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => (Array.isArray(p) ? V(...p) : p)), closed, 'catmullrom', tension);
  return new THREE.TubeGeometry(c, few(seg, 0.5, 6), r, few(radial, 0.6), closed);
}

/** A bar with round corners: straight from point to point, each corner turned on radius c. */
function bent(pts, r, c = 0.05, radial = 7) {
  const p = pts.map((q) => V(...q));
  const out = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1].clone().sub(p[i]);
    const b = p[i + 1].clone().sub(p[i]);
    const k = Math.min(c, a.length() * 0.45, b.length() * 0.45);
    const s = p[i].clone().addScaledVector(a.normalize(), k);
    const e = p[i].clone().addScaledVector(b.normalize(), k);
    const turns = LITE ? 2 : 4;
    for (let j = 0; j <= turns; j++) {
      const t = j / turns;
      out.push(s.clone().multiplyScalar((1 - t) * (1 - t)).addScaledVector(p[i], 2 * t * (1 - t)).addScaledVector(e, t * t));
    }
  }
  out.push(p.at(-1));
  // (straight pieces, joined by their rings: a curve through these points would wobble)
  const path = new THREE.CurvePath();
  for (let i = 1; i < out.length; i++) if (out[i].distanceTo(out[i - 1]) > 1e-4) path.add(new THREE.LineCurve3(out[i - 1], out[i]));
  return polyTube(out.filter((q, i) => !i || q.distanceTo(out[i - 1]) > 1e-4), r, radial);
}

/** A tube whose rings stand on the points given, each square to the way through it. */
function polyTube(p, r, radial = 7) {
  radial = few(radial, 0.6);
  const rows = [];
  let up = Math.abs(p[1].clone().sub(p[0]).normalize().y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0);
  for (let i = 0; i < p.length; i++) {
    const t = p[Math.min(p.length - 1, i + 1)].clone().sub(p[Math.max(0, i - 1)]).normalize();
    const s = new THREE.Vector3().crossVectors(t, up).normalize();
    up = new THREE.Vector3().crossVectors(s, t).normalize();
    const row = [];
    for (let k = 0; k < radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      row.push([p[i].x + (s.x * Math.cos(a) + up.x * Math.sin(a)) * r, p[i].y + (s.y * Math.cos(a) + up.y * Math.sin(a)) * r, p[i].z + (s.z * Math.cos(a) + up.z * Math.sin(a)) * r]);
    }
    rows.push(row);
  }
  return sheet(rows, { closed: true, flip: true });
}

/** Something turned on a lathe: [radius, along] about z (a lamp looking forward) or x (a wheel). */
function turned(pairs, seg = 20, axis = 'z') {
  seg = few(seg, 0.62, 8);
  const g = new THREE.LatheGeometry(pairs.map(([r, a]) => new THREE.Vector2(r, a)), seg);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  else if (axis === 'x') g.rotateZ(-Math.PI / 2);
  return g;
}

/** A box with its edges rounded. */
const pad = (w, hgt, d, r, seg = 2) => new RoundedBoxGeometry(w, hgt, d, LITE ? 1 : seg, r);
const box = (w, hgt, d) => new THREE.BoxGeometry(w, hgt, d);

// ------------------------------------------------------------------ the front shell

const SHELL = { y0: 0.268, belt: 1.16, top: 1.79 };
/** The shell's outline in plan at height y: half-width, its face, its sides' back edge, how square. */
function shellAt(y) {
  if (y <= SHELL.belt) {
    const t = (y - SHELL.y0) / (SHELL.belt - SHELL.y0);
    return {
      w: lerp(0.436, 0.502, smooth(0, 1, t)),
      zf: along([[0.268, 0.735], [0.32, 0.737], [0.46, 0.752], [0.6, 0.798], [0.76, 0.874], [0.9, 0.93], [1.0, 0.948], [1.09, 0.944], [1.16, 0.922]], y),
      zb: along([[0.268, 0.6], [0.6, 0.625], [1.0, 0.655], [1.16, 0.645]], y),
      n: 3.3,
    };
  }
  const t = (y - SHELL.belt) / (SHELL.top - SHELL.belt);
  return { w: lerp(0.502, 0.452, t), zf: lerp(0.922, 0.632, t), zb: lerp(0.645, 0.462, t), n: lerp(3.3, 2.9, t) };
}

const OUTLINES = new Map();
/** The outline at y as points a millimetre-true, with how far along each is (from the left side's back edge). */
function outlineAt(y) {
  const key = Math.round(y * 2000);
  let o = OUTLINES.get(key);
  if (o) return o;
  const { w, zf, zb, n } = shellAt(y);
  const pts = [];
  const N = 120;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI;
    const c = Math.cos(a);
    const s = Math.sin(a);
    pts.push([Math.sign(c) * Math.abs(c) ** (2 / n) * w, zb + (zf - zb) * Math.max(0, s) ** (2 / n)]);
  }
  const at = [0];
  for (let i = 1; i <= N; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  o = { pts, at, half: at[N] / 2 };
  OUTLINES.set(key, o);
  return o;
}
/** The shell's surface: m metres along its outline from the middle of its face (+ its left), at height y, `off` out from it. */
function shell(m, y, off = 0) {
  const o = outlineAt(y);
  const d = Math.min(o.at.at(-1), Math.max(0, o.half - m));
  let i = 1;
  while (i < o.at.length - 1 && o.at[i] < d) i++;
  const t = (d - o.at[i - 1]) / Math.max(1e-9, o.at[i] - o.at[i - 1]);
  const a = o.pts[i - 1];
  const b = o.pts[i];
  const tx = b[0] - a[0];
  const tz = b[1] - a[1];
  const l = Math.hypot(tx, tz) || 1;
  // (out: the way through it turned a quarter, to its left as it goes round from +x over the front)
  return [lerp(a[0], b[0], t) + (tz / l) * off * 1, y, lerp(a[1], b[1], t) - (tx / l) * off];
}
const halfAt = (y) => outlineAt(y).half;

/** A strip along the shell at height y0..y1, `off` out from it. */
function shellBand(y0, y1, off, from = -1, to = 1, n = 40) {
  n = few(n);
  const row = (y) => Array.from({ length: n + 1 }, (_, j) => shell(lerp(from, to, j / n) * halfAt(y), y, off));
  return sheet([row(y0), row(y1)], { flip: true });
}

/** A rounded rectangle, 60 points round it, as [m, y]: hw(y) its half-width, y0..y1, r its corners'. */
function roundRect(hw, y0, y1, r, lift = null) {
  const pts = [];
  const side = (ax, ay, bx, by, n) => {
    for (let i = 0; i < n; i++) pts.push([lerp(ax, bx, i / n), lerp(ay, by, i / n)]);
  };
  const turn = (cx, cy, a0, rr, n) => {
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
  };
  // (in fractions of the half-width first, so the corners stay round where the outline narrows)
  const w0 = hw(y0);
  const w1 = hw(y1);
  side(-w0 + r[0], y0, w0 - r[0], y0, 12);
  turn(w0 - r[0], y0 + r[0], -Math.PI / 2, r[0], 5);
  side(w0, y0 + r[0], w1, y1 - r[1], 8);
  turn(w1 - r[1], y1 - r[1], 0, r[1], 5);
  side(w1 - r[1], y1, -w1 + r[1], y1, 12);
  turn(-w1 + r[1], y1 - r[1], Math.PI / 2, r[1], 5);
  side(-w1, y1 - r[1], -w0, y0 + r[0], 8);
  turn(-w0 + r[0], y0 + r[0], Math.PI, r[0], 5);
  return lift ? pts.map(([m, y]) => [m, y + lift(m, y)]) : pts;
}

// ------------------------------------------------------------------ the canopy

/** The canopy's top: s 0 its back edge .. 1 its front lip, u -1..1 across it (1 its left). */
function canopy(s, u, under = 0) {
  const a = Math.abs(u);
  const back = ROOF.back + 0.03 * a ** 3;
  const front = ROOF.front - 0.17 * a ** 2.4;
  const z = lerp(back, front, s);
  // (narrower toward the lip, whose corners are round)
  const hw = ROOF.x - 0.07 * smooth(0.3, 0.98, z) - 0.02 * smooth(-1.2, -1.57, z) - under * 0.4;
  let y = ROOF.top - 0.035 * smooth(-0.9, -1.57, z) - 0.15 * smooth(0.36, 1.05, z) ** 1.4;
  y -= ROOF.drop * a ** 2.3;
  // the vinyl sags a little between the bows it's stretched over
  for (let i = 1; i < BOWS.length; i++) {
    if (z < BOWS[i - 1] || z > BOWS[i]) continue;
    const t = (z - BOWS[i - 1]) / (BOWS[i] - BOWS[i - 1]);
    y -= 0.016 * Math.sin(Math.PI * t) ** 0.8 * (1 - a ** 5);
  }
  return [u * hw, y - under, z];
}

/** Round the canopy's edge, from the middle of its back, to its left, the front, its right and home: n points. */
function rim(n, drop = 0, out = 0) {
  const pts = [];
  const push = (s, u) => {
    const p = canopy(s, u);
    const k = 1 + out / ROOF.x;
    pts.push([p[0] * k, p[1] - drop, p[2] + (s > 0.5 ? out : -out) * (Math.abs(u) < 0.98 ? 1 : 0)]);
  };
  const across = Math.round(n * 0.17);
  const down = Math.round(n * 0.33);
  for (let i = 0; i < across; i++) push(0, lerp(-1, 1, i / across));
  for (let i = 0; i < down; i++) push(i / down, 1);
  for (let i = 0; i < across; i++) push(1, lerp(1, -1, i / across));
  for (let i = 0; i < down; i++) push(1 - i / down, -1);
  return pts;
}

// ------------------------------------------------------------------ the tub

/** The tub's outline in plan (its sides, round corners, back), `off` out from it: from its left front to its right front. */
function tubLine(off = 0, corner = 7) {
  const x = TUB.x + off;
  const z = TUB.back - off;
  const r = TUB.r + off;
  const pts = [];
  for (let i = 0; i <= 5; i++) pts.push([x, lerp(TUB.front, z + r, i / 5)]);
  for (let i = 1; i <= corner; i++) {
    const a = (i / corner) * (Math.PI / 2);
    pts.push([x - r + Math.cos(a) * r, z + r - Math.sin(a) * r]);
  }
  for (let i = 1; i <= 8; i++) pts.push([lerp(x - r, -(x - r), i / 8), z]);
  for (let i = 1; i <= corner; i++) {
    const a = (i / corner) * (Math.PI / 2);
    pts.push([-(x - r) - Math.sin(a) * r, z + r - Math.cos(a) * r]);
  }
  for (let i = 1; i <= 5; i++) pts.push([-x, lerp(z + r, TUB.front, i / 5)]);
  return pts;
}
const tubBand = (y0, y1, off, from = 0, to = null) => {
  const line = tubLine(off).slice(from, to ?? undefined);
  return sheet([line.map(([x, z]) => [x, y0, z]), line.map(([x, z]) => [x, y1, z])], { flip: false });
};

/**
 * Where a round that struck its box at p (the chassis's own space) on the face n
 * looks out of (weapons/Combat.js _hole) meets the body itself: p moved onto it, the
 * way it faces there given back; null where there's only air (its open sides, over
 * the bench's back) or glass.
 */
export function skin(p, n, off = 0.004) {
  if (n[1] > 0) {
    const s = clamp01((p.z - ROOF.back) / (ROOF.front - ROOF.back));
    const q = canopy(s, Math.max(-0.94, Math.min(0.94, p.x / 0.68)));
    p.set(q[0], q[1] + off, q[2]);
    return n;
  }
  if (n[2] < 0) {
    if (p.y > TUB.y0 + 0.04 && p.y < TUB.y1 - 0.03 && Math.abs(p.x) < TUB.x - TUB.r) p.z = TUB.back - off;
    else if (p.y > TUB.y1 && p.y < 1.13 && Math.abs(p.x) < 0.53) p.z = -1.333 - off; // (the bench's back)
    else return null;
    return n;
  }
  if (n[2] > 0 || p.z > 0.6) {
    if (p.y < SHELL.y0 + 0.06 || p.y > SHELL.belt - 0.02) return null; // (under it; the windscreen)
    const half = halfAt(p.y);
    const m = n[2] > 0 ? Math.max(-half * 0.7, Math.min(half * 0.7, p.x)) : Math.sign(p.x) * Math.min(half * 0.94, half * 0.72 + Math.max(0, shellAt(p.y).zf - p.z) * 0.6);
    const a = shell(m, p.y);
    const b = shell(m, p.y, 1);
    p.set(lerp(a[0], b[0], off), p.y, lerp(a[2], b[2], off));
    return [b[0] - a[0], 0, b[2] - a[2]];
  }
  if (p.y < TUB.y0 + 0.04 || p.y > TUB.y1 - 0.03 || p.z > TUB.front - 0.04 || p.z < TUB.back + TUB.r) return null;
  if (Math.hypot(p.z - AXLES.rear, p.y - AXLES.r) < 0.37) return null; // (the wheel's arch)
  p.x = Math.sign(p.x) * (TUB.x + off);
  return n;
}

// ------------------------------------------------------------------ the scrolls

/** An S of bent bar, a curl at each end, in a w x h box round the middle: [along, up] points. */
function scroll(w, hgt, turns = 1.15) {
  const pts = [];
  const curl = (cx, cy, r, a0, dir, inward) => {
    const n = 16;
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = a0 + dir * t * Math.PI * 2 * turns;
      const rr = r * (1 - 0.72 * t);
      out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
    return inward ? out : out.reverse();
  };
  const r = hgt * 0.27;
  // (from the middle of the left curl out, across the middle, into the right one)
  pts.push(...curl(-w / 2 + r, hgt / 2 - r, r, -Math.PI / 2, 1, false));
  pts.push([0, 0]);
  pts.push(...curl(w / 2 - r, -hgt / 2 + r, r, Math.PI / 2, 1, true));
  return pts;
}

// ------------------------------------------------------------------ the kit

export function buildTuktukKit(h) {
  const { tag, outline, base, atlas } = h;
  LITE = !!h.lite;
  const body = []; // painted parts, and what of them the comic look's ink goes round
  const ink = [];
  const fine = []; // thin or small: dropped a little way off
  const lens = [];
  const tail = [];
  const decals = [];
  const add = (g, slot, inked = false) => {
    body.push(tag(g, slot, O));
    if (inked) ink.push(body.at(-1));
  };
  const small = (g, slot) => fine.push(tag(g, slot, O));

  // ---- the shell: its face, the hem turned in under it, its stainless edges
  {
    const ys = [0.268, 0.29, 0.35, 0.42, 0.52, 0.62, 0.72, 0.82, 0.92, 1.0, 1.08, 1.13, 1.16];
    const n = few(34);
    const row = (y, off = 0) => Array.from({ length: n + 1 }, (_, j) => shell(lerp(-1, 1, j / n) * halfAt(y), y, off));
    add(sheet([row(0.278, -0.022), row(0.268, -0.006), ...ys.slice(1).map((y) => row(y))], { flip: true }), 'body', true);
    add(shellBand(0.264, 0.352, 0.006, -1, 1, 34), 'chrome');
    for (const sx of [-1, 1]) {
      const p = [];
      for (let i = 0; i <= 14; i++) {
        const y = lerp(0.266, 1.17, i / 14);
        const q = shell(sx * halfAt(y), y, 0);
        p.push(V(q[0], q[1], q[2]));
      }
      add(polyTube(p, 0.0125, 7), 'chrome');
    }
    // the bead between the shell and the windscreen's surround
    const p = [];
    const nb = few(30);
    for (let j = 0; j <= nb; j++) p.push(V(...shell(lerp(-1, 1, j / nb) * halfAt(1.163), 1.163, 0.002)));
    add(polyTube(p, 0.0085, 6), 'chrome');
  }

  // ---- the windscreen's surround: one skin round the glass, from the opening's edge out to its own
  const OPEN = { y0: 1.262, y1: 1.7, hw: (y) => lerp(0.408, 0.37, (y - 1.262) / 0.438) };
  {
    const inner = roundRect(OPEN.hw, OPEN.y0, OPEN.y1, [0.055, 0.075]);
    // (its top follows the canopy's curve over it)
    const outer = roundRect((y) => halfAt(y), 1.166, 1.742, [0.006, 0.06], (m, y) => (y > 1.6 ? 0.052 * Math.max(0, 1 - (m / 0.5) ** 2) * smooth(1.6, 1.74, y) : 0));
    const rows = [];
    for (const [f, off] of [[0, -0.016], [0.02, 0.002], [0.12, 0.006], [0.4, 0.002], [0.75, 0], [1, 0]]) {
      rows.push(inner.map(([m, y], i) => shell(lerp(m, outer[i][0], f), lerp(y, outer[i][1], f), off)));
    }
    add(sheet(rows, { closed: true, flip: true }), 'mask', true);
    // the rubber round the glass
    add(tube(inner.filter((_, i) => i % 2 === 0).map(([m, y]) => shell(m, y, -0.003)), 0.0115, { seg: 72, radial: 6, closed: true }), 'dark');
  }
  // ---- the glass
  const paneRows = [];
  for (let i = 0; i <= 5; i++) {
    const y = lerp(OPEN.y0 - 0.008, OPEN.y1 + 0.008, i / 5);
    paneRows.push(Array.from({ length: 15 }, (_, j) => shell(lerp(-1, 1, j / 14) * (OPEN.hw(y) + 0.006), y, -0.008)));
  }
  const glass = sheet(paneRows, { flip: true });

  // ---- inside: the dash across the shell, its clocks, the column down to the fork
  add(pad(0.86, 0.07, 0.17, 0.02).rotateX(0.18).translate(0, 1.135, 0.735), 'dark');
  add(pad(0.6, 0.15, 0.05, 0.015).rotateX(-0.25).translate(0, 1.05, 0.7), 'body');
  for (const [x, r] of [[-0.16, 0.034], [0, 0.046], [0.16, 0.034]]) {
    small(turned([[r + 0.006, 0], [r + 0.006, 0.014], [r, 0.016], [r, 0.008]], 14).rotateX(Math.PI - 0.25).translate(x, 1.065, 0.678), 'chrome');
    small(new THREE.CircleGeometry(r, 14).rotateX(Math.PI - 0.25).translate(x, 1.0665, 0.668), 'trim');
  }
  add(rod(V(0, 0.52, 0.86), V(0, 1.075, 0.625), 0.02, 8), 'dark');

  // ---- the headlamps: the big one in the middle of the face, one on a pod at each corner
  const lamp = (x, y, z, r, deep, back, seg = 22) => {
    const c = (g) => g.translate(x, y, 0);
    add(c(turned([[r * 0.55, z - back], [r * 0.86, z - back + deep * 0.18], [r * 0.99, z - deep * 0.45], [r, z - 0.012]], seg)), 'chrome');
    add(c(turned([[r, z - 0.012], [r + 0.011, z - 0.008], [r + 0.012, z + 0.004], [r + 0.002, z + 0.01], [r * 0.9, z + 0.004], [r * 0.88, z - 0.006]], seg)), 'chrome');
    lens.push(c(turned([[r * 0.89, z - 0.004], [r * 0.6, z + 0.013], [r * 0.3, z + 0.02], [0, z + 0.022]], seg)));
  };
  const zc = shell(0, 0.995)[2];
  lamp(0, 0.995, zc + 0.052, 0.1, 0.085, 0.1, 26);
  // (its little chrome peak)
  add(sheet([0, 1].map((k) => Array.from({ length: 11 }, (_, j) => {
    const a = lerp(0.62, Math.PI - 0.62, j / 10);
    const r = 0.113 + 0.004 * k;
    return [Math.cos(a) * r, 0.995 + Math.sin(a) * r - 0.006 * k, zc + 0.05 + k * 0.05 * Math.sin(a)];
  }))), 'chrome');
  const sideLamp = { x: 0.468, y: 0.99, z: 0.93, r: 0.071 };
  for (const sx of [-1, 1]) {
    lamp(sx * sideLamp.x, sideLamp.y, sideLamp.z, sideLamp.r, 0.11, 0.17, 18);
    // (its arm out of the shell's corner)
    add(rod(V(sx * 0.4, 0.95, 0.76), V(sx * sideLamp.x, 0.965, 0.8), 0.019, 7), 'chrome');
    // the indicator, a small amber glass over the lamp
    const q = shell(sx * 0.375, 1.108, 0.006);
    add(turned([[0.034, q[2] - 0.012], [0.034, q[2] + 0.01], [0.029, q[2] + 0.014]], 14).translate(q[0], q[1], 0), 'chrome');
    add(turned([[0.03, q[2] + 0.01], [0.024, q[2] + 0.02], [0, q[2] + 0.026]], 14).translate(q[0], q[1], 0), 'amber');
  }
  // the horn's grille under the big lamp, and a maker's flash of chrome wings
  for (let k = 0; k < 3; k++) {
    const y = 0.845 - k * 0.022;
    const p = [];
    for (let j = 0; j <= 8; j++) p.push(V(...shell(lerp(-0.095 + k * 0.012, 0.095 - k * 0.012, j / 8), y, 0.007)));
    small(polyTube(p, 0.0055, 5), 'chrome');
  }

  // ---- mirrors on their stalks, from the surround's cheeks
  for (const sx of [-1, 1]) {
    const q = shell(sx * (halfAt(1.42) - 0.05), 1.42, 0);
    add(bent([[q[0], 1.4, q[2]], [sx * 0.57, 1.42, q[2] + 0.02], [sx * 0.605, 1.5, q[2] + 0.02]], 0.0075, 0.03, 6), 'chrome');
    add(pad(0.105, 0.15, 0.03, 0.014).rotateY(sx * 0.16).translate(sx * 0.612, 1.54, q[2] + 0.02), 'dark');
    add(new THREE.PlaneGeometry(0.088, 0.13).rotateY(Math.PI + sx * 0.16).translate(sx * 0.612 - sx * 0.0028, 1.54, q[2] + 0.0035), 'chrome');
  }

  // ---- the floor: chequer plate (its bars drawn by the paint shader: autoModel.js vStuff) from the shell to the tub, a painted sill tube along each side
  {
    const plan = [[0.425, 0.605], [0.462, 0.47], [0.545, 0.2], [0.58, -0.05], [0.585, -0.44]];
    const top = plan.map(([x, z]) => [[-x, 0.3, z], [-x * 0.5, 0.3, z], [0, 0.3, z], [x * 0.5, 0.3, z], [x, 0.3, z]]);
    add(sheet(top, { flip: true }), 'floor');
    add(sheet(plan.map(([x, z]) => [[-x, 0.262, z], [0, 0.262, z], [x, 0.262, z]]), { flip: false }), 'dark');
    for (const sx of [-1, 1]) {
      add(sheet([plan.map(([x, z]) => [sx * (x + 0.004), 0.246, z]), plan.map(([x, z]) => [sx * (x + 0.004), 0.306, z])], { flip: sx > 0 }), 'accent', true);
      add(polyTube(plan.map(([x, z]) => V(sx * (x + 0.004), 0.3065, z)), 0.0075, 6), 'chrome');
      add(bent([[sx * 0.4, 0.262, 0.62], [sx * 0.5, 0.232, 0.42], [sx * 0.602, 0.232, 0.1], [sx * 0.63, 0.232, -0.14], [sx * 0.63, 0.232, -0.5], [sx * 0.55, 0.29, -0.6]], 0.0175, 0.08, 9), 'chrome', true);
      for (const z of [0.12, -0.36]) add(rod(V(sx * 0.52, 0.27, z), V(sx * (z > 0 ? 0.6 : 0.63), 0.232, z), 0.011, 6), 'dark');
    }
    // (closed under the shell as well)
    const pan = Array.from({ length: 25 }, (_, j) => shell(lerp(-1, 1, j / 24) * halfAt(0.28), 0.28, -0.01));
    add(sheet([pan, pan.map(([x]) => [x, 0.28, 0.595])], { flip: false }), 'dark');
  }

  // ---- the driver's saddle over the engine's box, his backrest, the striped roll behind him
  add(pad(0.44, 0.33, 0.49, 0.03).translate(0, 0.465, -0.045), 'body', true);
  for (let k = 0; k < 5; k++) for (const sx of [-1, 1]) small(box(0.004, 0.018, 0.26).translate(sx * 0.2215, 0.4 + k * 0.04, -0.06), 'dark');
  add(pad(0.46, 0.1, 0.51, 0.04, 3).translate(0, 0.665, 0.005), 'seat', true); // (under his thighs all the way: 12 mm into it at the hips, 10 cm short of the knees)
  add(tube([[0.225, 0.665, 0.255], [0.225, 0.665, -0.245], [-0.225, 0.665, -0.245], [-0.225, 0.665, 0.255]], 0.006, { seg: 40, radial: 5, closed: true, tension: 0.12 }), 'accent');
  add(pad(0.42, 0.3, 0.07, 0.03, 3).rotateX(-0.1).translate(0, 0.93, -0.245), 'seat');
  for (const sx of [-1, 1]) add(rod(V(sx * 0.15, 0.64, -0.29), V(sx * 0.16, 1.1, -0.325), 0.012, 7), 'chrome');
  {
    // (its colours in bands, a button at each end)
    const y = 1.115;
    const z = -0.315;
    const R = 0.066;
    const bands = [[-0.27, -0.15, 'accent'], [-0.15, -0.05, 'trim'], [-0.05, 0.05, 'seat'], [0.05, 0.15, 'trim'], [0.15, 0.27, 'accent']];
    for (const [a, b, slot] of bands) add(turned([[R - 0.004, a], [R, a + 0.008], [R, b - 0.008], [R - 0.004, b]], 16, 'x').translate(0, y, z), slot);
    for (const sx of [-1, 1]) {
      add(turned(sx > 0 ? [[R - 0.004, 0.27], [R * 0.7, 0.283], [0, 0.286]] : [[0, -0.286], [R * 0.7, -0.283], [R - 0.004, -0.27]], 16, 'x').translate(0, y, z), 'accent');
    }
  }
  // the battery's box one side, a cooler the other, on the floor behind the driver's heels
  add(pad(0.2, 0.2, 0.26, 0.012).translate(0.41, 0.405, -0.27), 'chrome');
  add(pad(0.2, 0.17, 0.26, 0.02).translate(-0.4, 0.39, -0.27), 'accent');
  add(pad(0.212, 0.03, 0.272, 0.012).translate(-0.4, 0.485, -0.27), 'mask');

  // ---- the tub: its sides cut round the wheels, its corners and its back in one skin
  {
    const { x, y0, y1, front } = TUB;
    const R = 0.3;
    const ay = AXLES.r;
    const az = AXLES.rear;
    for (const sx of [-1, 1]) {
      // (a fan between the arch and the panel's edge: columns down the panel, each from its foot to the rail)
      const zs = [front, -0.5, -0.6, -0.68];
      const arch = [];
      for (let i = 0; i <= 12; i++) {
        const a = Math.PI * (i / 12);
        arch.push([az + Math.cos(a) * R, ay + Math.sin(a) * R]);
      }
      const cols = [];
      for (const z of zs) cols.push([z, y0]);
      for (const [z, y] of arch) if (y > y0 && z < zs.at(-1) - 0.004) cols.push([z, y]);
      // (where the arch meets the panel's foot, exactly)
      const cut = Math.sqrt(R * R - (y0 - ay) ** 2);
      cols.push([az + cut, y0], [az - cut, y0], [TUB.back + TUB.r, y0]);
      cols.sort((p, q) => q[0] - p[0]);
      const at = (z, y) => [sx * x, y, z];
      add(sheet([cols.map(([z, y]) => at(z, y)), cols.map(([z, y]) => at(z, lerp(y, y1, 0.5))), cols.map(([z]) => at(z, y1))], { flip: sx < 0 }), 'body', true);
      // the wheel's well inside it
      add(sheet([arch.map(([z, y]) => [sx * (x - 0.17), y, z]), arch.map(([z, y]) => [sx * x, y, z])], { flip: sx < 0 }), 'dark');
      add(sheet([arch.map(([z, y]) => [sx * (x - 0.17), y, z]), arch.map(([z]) => [sx * (x - 0.17), y0 - 0.1, z])], { flip: sx > 0 }), 'dark');
      // the wing over it: chrome, a rolled lip on its edge
      const wing = [];
      for (const [out, r] of [[-0.004, R - 0.004], [0.03, R + 0.004], [0.072, R + 0.002], [0.098, R - 0.008], [0.106, R - 0.022], [0.1, R - 0.03]]) {
        wing.push(Array.from({ length: 19 }, (_, i) => {
          const a = lerp(-0.2, Math.PI + 0.1, i / 18);
          return [sx * (x + out), ay + Math.sin(a) * r, az + Math.cos(a) * r];
        }));
      }
      add(sheet(wing, { flip: sx < 0 }), 'chrome', true);
      // the front edge of the tub: a stainless angle up it
      add(pad(0.03, y1 - y0 + 0.02, 0.022, 0.006).translate(sx * (x - 0.012), (y0 + y1) / 2, front - 0.004), 'chrome');
    }
    // the corners and the back
    const line = tubLine(0);
    const mid = line.slice(5, line.length - 5);
    add(sheet([mid.map(([a, z]) => [a * 0.985, y0 - 0.012, z + 0.012]), ...[y0, 0.53, 0.65, y1].map((y) => mid.map(([a, z]) => [a, y, z]))]), 'body', true);
    // its rail: a flat stainless ledge round the top, turned down over the edge
    const rows = [[0, y1 - 0.034, 0.005], [0, y1, 0.008], [0, y1 + 0.007, 0.002], [0, y1 + 0.008, -0.05], [0, y1 - 0.004, -0.056]];
    add(sheet(rows.map(([, y, off]) => tubLine(off).map(([a, z]) => [a, y, z]))), 'chrome', true);
    add(tubBand(y0 - 0.006, y0 + 0.022, 0.0045, 5, -5), 'chrome');
    // the seat's box and the floor within
    add(box(1.1, 0.035, 0.6).translate(0, 0.34, -0.68), 'dark');
    add(box(1.13, 0.26, 0.5).translate(0, 0.55, -1.05), 'dark');
    add(pad(1.14, 0.055, 0.04, 0.012).translate(0, 0.36, -0.42), 'chrome');
  }

  // ---- the bench: its cushion and its pleated back, seen from behind all race
  {
    const pleats = 15;
    const bw = 0.545;
    // (round its section: up the front of the back, over its top, down behind)
    const sect = [[-1.125, 0.735], [-1.165, 0.9], [-1.2, 1.05], [-1.216, 1.13], [-1.235, 1.166], [-1.265, 1.178], [-1.295, 1.166], [-1.313, 1.13], [-1.318, 1.03], [-1.316, 0.9], [-1.31, 0.775]];
    const N = pleats * (LITE ? 3 : 5);
    for (const [from, to, slot] of [[0, 3, 'accent'], [3, 6, 'seat'], [6, 9, 'accent'], [9, 12, 'seat'], [12, 15, 'accent']]) {
      const j0 = (from / pleats) * N;
      const j1 = (to / pleats) * N;
      const rows = sect.map(([z, y], i) => {
        const cz = -1.235;
        const out = Math.sign(z - cz) || 0;
        const puff = i === 0 || i === sect.length - 1 ? 0.3 : 1;
        return Array.from({ length: j1 - j0 + 1 }, (_, k) => {
          const u = (j0 + k) / N;
          const f = Math.abs(Math.sin(Math.PI * u * pleats)) ** 0.55 * 0.017 * puff;
          const e = 1 - 0.03 * Math.abs(2 * u - 1) ** 6;
          return [lerp(-bw, bw, u), y * (i > 2 && i < 8 ? e : 1) + (Math.abs(out) < 0.5 || (i > 3 && i < 7) ? f : 0), z + out * f];
        });
      });
      add(sheet(rows, { flip: true }), slot);
    }
    // its two ends, buttoned
    for (const sx of [-1, 1]) {
      const c = [];
      for (let i = 1; i < sect.length; i++) c.push(sect[i]);
      const pos = [];
      for (let i = 0; i < c.length; i++) {
        const a = sect[i], b = sect[(i + 1) % sect.length];
        pos.push(sx * (bw + 0.018), 0.97, -1.23, sx * bw, a[1], a[0], sx * bw, b[1], b[0]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      add(g, 'accent');
    }
    add(tube([[-bw, 1.174, -1.24], [0, 1.196, -1.24], [bw, 1.174, -1.24]], 0.006, { seg: 14, radial: 5 }), 'trim');
    // the cushion
    add(pad(1.09, 0.12, 0.5, 0.045, 3).translate(0, 0.685, -0.93), 'seat', true);
    for (let k = -4; k <= 4; k++) small(box(0.006, 0.006, 0.4).translate(k * 0.115, 0.7465, -0.93), 'accent');
    add(tube([[-0.53, 0.685, -0.682], [0, 0.685, -0.676], [0.53, 0.685, -0.682]], 0.006, { seg: 10, radial: 5 }), 'accent');
    // a hoop of chrome over each half of it, to hold on by
    for (const sx of [-1, 1]) add(bent([[sx * 0.09, 1.15, -1.262], [sx * 0.09, 1.245, -1.27], [sx * 0.5, 1.245, -1.27], [sx * 0.5, 1.15, -1.262]], 0.0105, 0.06, 7), 'chrome');
  }

  // ---- the canopy's uprights: one each side behind the driver, a pair at each back corner
  const under = (x, z) => {
    // (the canopy's underside over a point)
    let s = 0.5;
    const u = Math.max(-1, Math.min(1, x / 0.68));
    for (let k = 0; k < 18; k++) s += (z - canopy(s, u)[2]) / 2.6;
    return canopy(clamp01(s), u)[1];
  };
  {
    for (const x of [POST.xL, POST.xR]) {
      add(rod(V(x, 0.29, POST.z), V(x, under(x, POST.z) - 0.012, POST.z), POST.r, 9), 'chrome');
      add(turned([[0.036, 0], [0.036, 0.008], [0.02, 0.02], [0.016, 0.032]], 12, 'y').translate(x, 0.302, POST.z), 'chrome');
    }
    for (const sx of [-1, 1]) {
      for (const [x, z] of [[0.565, -1.435], [0.528, -1.472]]) {
        add(rod(V(sx * x, TUB.y1, z), V(sx * x, under(sx * x, z) - 0.012, z), 0.0145, 8), 'chrome'); // (no ink: the comic look's line would be thicker than the post)
        add(turned([[0.028, 0], [0.028, 0.007], [0.016, 0.018]], 10, 'y').translate(sx * x, TUB.y1 + 0.007, z), 'chrome');
      }
      // the rail along the canopy's edge, and its bows across
      const p = [];
      for (let i = 0; i <= 18; i++) {
        const z = lerp(-1.5, 0.66, i / 18);
        const x = 0.628 - 0.05 * smooth(0.3, 0.7, z);
        p.push(V(sx * x, under(sx * x, z) - 0.034, z));
      }
      add(polyTube(p, 0.0125, 7), 'chrome');
    }
    for (const z of BOWS) {
      const p = [];
      const w = 0.625 - 0.06 * smooth(0.3, 0.75, z);
      for (let i = 0; i <= 12; i++) {
        const x = lerp(-w, w, i / 12);
        p.push(V(x, under(x, z) - 0.034, z));
      }
      add(polyTube(p, 0.0105, 6), 'trim');
    }
  }

  // ---- the canopy: vinyl outside, a quilted lining, its edge bound in aluminium, its fringe
  {
    const across = few(22, 0.64);
    const down = few(46, 0.55);
    const grid = (un, inset) => Array.from({ length: down + 1 }, (_, i) => Array.from({ length: across + 1 }, (_, j) => canopy(lerp(inset, 1 - inset, i / down), lerp(-1, 1, j / across), un)));
    add(sheet(grid(0, 0), { flip: false }), 'roof', true); // (facing up: the paint shader lights the canvas's outside and its inside differently)
    // (the seams over its bows, stitched)
    for (const z of BOWS.slice(1, -1)) {
      const p = [];
      for (let i = 0; i <= 20; i++) {
        const u = lerp(-0.985, 0.985, i / 20);
        let s = 0.5;
        for (let k = 0; k < 18; k++) s += (z - canopy(s, u)[2]) / 2.6;
        p.push(V(...canopy(s, u)).add(V(0, 0.001, 0)));
      }
      small(polyTube(p, 0.0055, 5), 'roofSeam');
    }
    const [qi, qj] = LITE ? [18, 10] : [36, 20];
    const quilt = Array.from({ length: qi + 1 }, (_, i) => Array.from({ length: qj + 1 }, (_, j) => {
      const p = canopy(lerp(0.006, 0.994, i / qi), lerp(-0.985, 0.985, j / qj), 0.022);
      if (!LITE) p[1] -= 0.008 * Math.abs(Math.sin((i + j) * (Math.PI / 4)) * Math.sin((i - j) * (Math.PI / 4)));
      return p;
    }));
    add(sheet(quilt, { flip: false }), 'lining');
    // the binding: from the vinyl's edge down over it, and in under
    const n = few(132, 0.55);
    add(sheet([rim(n, -0.004, -0.012), rim(n, -0.003, 0.004), rim(n, 0.012, 0.007), rim(n, 0.03, 0.005), rim(n, 0.031, -0.012)], { closed: true, flip: true }), 'chrome', true);
    // the fringe under it: scallops, a bead between each two
    const edge = rim(600, 0.029, 0.001);
    const pos = [];
    const step = 6;
    for (let k = 0; k < edge.length; k += step) {
      const a = edge[k];
      const b = edge[(k + step) % edge.length];
      const at = (t, drop) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - drop, lerp(a[2], b[2], t)];
      const ts = LITE ? [0, 0.3, 0.7, 1] : [0, 0.25, 0.5, 0.75, 1];
      const top = ts.map((t) => at(t, 0));
      const low = ts.map((t) => at(t, 0.012 + 0.034 * Math.sin(Math.PI * t) ** 0.7));
      for (let i = 0; i + 1 < ts.length; i++) pos.push(...top[i], ...low[i], ...top[i + 1], ...top[i + 1], ...low[i], ...low[i + 1]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    add(g, 'accent');
  }

  // ---- the TAXI lamp's foot (the lamp itself is lit: K.lit)
  const SIGN = { z: 0.5, w: 0.36, h: 0.125, d: 0.1 };
  SIGN.y = under(0, SIGN.z) + 0.012;
  add(pad(SIGN.w + 0.05, 0.02, SIGN.d + 0.05, 0.008).translate(0, SIGN.y + 0.004, SIGN.z), 'dark');

  // ---- the rack behind the bench, and the rails along the tub's sides: three bars, scrolls between
  {
    const z = -1.466;
    const y0 = TUB.y1 + 0.035;
    const bars = [y0, y0 + 0.1, y0 + 0.2];
    // the back's: a frame between the corner posts
    add(bent([[-0.5, bars[0], z], [-0.5, bars[2], z], [0.5, bars[2], z], [0.5, bars[0], z], [0, bars[0], z], [-0.5, bars[0], z]], 0.0105, 0.045, 7), 'chrome');
    small(rod(V(-0.5, bars[1], z), V(0.5, bars[1], z), 0.0085, 6), 'chrome');
    for (const x of [-0.36, 0, 0.36]) small(rod(V(x, TUB.y1, z), V(x, bars[0], z), 0.0085, 6), 'chrome');
    const s = scroll(0.215, 0.084);
    for (const [x, y, m] of [[-0.36, 0, 1], [-0.12, 0, -1], [0.12, 0, 1], [0.36, 0, -1], [-0.36, 1, -1], [-0.12, 1, 1], [0.12, 1, -1], [0.36, 1, 1]]) {
      const cy = (bars[y] + bars[y + 1]) / 2;
      small(tube(s.map(([a, b]) => [x + a * m, cy + b, z]), 0.0052, { seg: 46, radial: 5 }), 'chrome');
    }
    // the sides', from the corner posts forward, their front ends turned down
    for (const sx of [-1, 1]) {
      const x = sx * 0.574;
      add(bent([[x, bars[2] - 0.04, -1.42], [x, bars[2] - 0.04, -0.62], [x, TUB.y1, -0.52]], 0.0105, 0.07, 7), 'chrome');
      small(bent([[x, bars[1] - 0.03, -1.42], [x, bars[1] - 0.03, -0.6]], 0.0085, 0.02, 6), 'chrome');
      const c = scroll(0.2, 0.075);
      for (const [zc2, m] of [[-1.29, 1], [-1.07, -1], [-0.85, 1]]) small(tube(c.map(([a, b]) => [x, bars[1] + 0.028 + b, zc2 + a * m]), 0.005, { seg: 46, radial: 5 }), 'chrome');
      for (const zp of [-1.18, -0.86]) small(rod(V(x, TUB.y1, zp), V(x, bars[1] - 0.03, zp), 0.0085, 6), 'chrome');
      // (the arm a passenger holds on the way up: a loop off the tub's front corner)
      add(bent([[sx * 0.596, TUB.y1, -0.44], [sx * 0.62, 0.94, -0.42], [sx * 0.61, 1.0, -0.36], [sx * 0.6, 0.98, -0.22]], 0.0095, 0.06, 7), 'chrome');
    }
  }

  // ---- behind: tail lamps in chrome bezels, the bumper, the pipe, the mud flaps
  const zb = TUB.back;
  const lampsAt = [[0.462, 0.6, 0.046], [0.355, 0.6, 0.034]];
  for (const sx of [-1, 1]) {
    for (const [x, y, r] of lampsAt) {
      add(turned([[r + 0.012, 0], [r + 0.013, 0.01], [r + 0.004, 0.02], [r - 0.002, 0.016]], 18).rotateY(Math.PI).translate(sx * x, y, zb - 0.001), 'chrome');
      tail.push(turned([[r, 0.012], [r * 0.7, 0.024], [0, 0.029]], 16).rotateY(Math.PI).translate(sx * x, y, zb - 0.001));
    }
    // the flap behind the wheel, hung off the wing, splayed back a little
    add(pad(0.17, 0.26, 0.012, 0.004, 1).translate(0, -0.13, 0).rotateX(-0.12).translate(sx * 0.605, 0.375, AXLES.rear - 0.335), 'dark');
    small(box(0.12, 0.016, 0.004).rotateX(-0.12).translate(sx * 0.605, 0.185, AXLES.rear - 0.322), 'mask');
  }
  add(bent([[-0.44, 0.4, zb + 0.06], [-0.47, 0.345, zb - 0.045], [0.47, 0.345, zb - 0.045], [0.44, 0.4, zb + 0.06]], 0.019, 0.06, 9), 'chrome', true);
  for (const sx of [-1, 1]) small(rod(V(sx * 0.26, 0.345, zb - 0.045), V(sx * 0.26, 0.4, zb + 0.08), 0.012, 7), 'dark');
  const exhaust = V(-0.27, 0.262, zb - 0.075);
  add(rod(V(-0.24, 0.25, -0.75), V(-0.27, 0.262, zb - 0.02), 0.024, 9), 'dark');
  add(turned([[0.0245, 0], [0.031, 0.012], [0.032, 0.085], [0.027, 0.088], [0.026, 0.05], [0, 0.045]], 12).rotateY(Math.PI).translate(-0.27, 0.262, zb + 0.005), 'chrome');
  // the frame underneath, the axle across, a leaf spring over each side of it
  for (const sx of [-1, 1]) {
    add(box(0.05, 0.06, 2.0).translate(sx * 0.29, 0.29, -0.42), 'dark');
    for (let k = 0; k < 3; k++) small(tube([[sx * 0.4, 0.31 - k * 0.012, -0.66 - k * 0.07], [sx * 0.4, 0.255 - k * 0.012, -1.0], [sx * 0.4, 0.31 - k * 0.012, -1.34 + k * 0.07]], 0.0085, { seg: 10, radial: 5 }), 'dark');
  }
  add(rod(V(-0.52, AXLES.r, AXLES.rear), V(0.52, AXLES.r, AXLES.rear), 0.03, 9), 'dark');
  add(new THREE.SphereGeometry(0.085, 12, 9).scale(1.1, 1, 1).translate(0.03, AXLES.r + 0.005, AXLES.rear), 'dark');

  // ---- the string the garland hangs from, inside the windscreen (the flowers in their own colours: litParts)
  const HANG = { y: 1.62, z: shell(0, 1.62)[2] - 0.07 };
  small(rod(V(0, HANG.y + 0.08, HANG.z), V(0, HANG.y - 0.008, HANG.z), 0.002, 4), 'dark');

  // ---- the front fork, its wheel's hat (in the front assembly's own frame: the axle its middle)
  const frontPivot = V(0, AXLES.r, AXLES.front);
  const front = [];
  const frontInk = [];
  const addF = (g, slot, inked = false) => {
    front.push(tag(g, slot, frontPivot));
    if (inked) frontInk.push(front.at(-1));
  };
  {
    for (const sx of [-1, 1]) {
      const x = sx * 0.108;
      addF(rod(V(x, -0.02, 0), V(x, 0.17, -0.034), 0.0175, 9), 'chrome');
      addF(rod(V(x, 0.15, -0.03), V(x, 0.43, -0.085), 0.026, 10), 'trim', true);
      addF(turned([[0.031, 0], [0.031, 0.02], [0.022, 0.026]], 10, 'y').rotateX(-0.19).translate(x, 0.142, -0.029), 'chrome');
      const helix = [];
      for (let k = 0; k <= 5 * 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        helix.push(V(Math.cos(a) * 0.025, 0.045 + (k / 50) * 0.11, Math.sin(a) * 0.025));
      }
      addF((LITE ? new THREE.CylinderGeometry(0.027, 0.027, 0.11, 7, 1, true).translate(0, 0.1, 0) : new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helix), 70, 0.0042, 5)).rotateX(-0.18).translate(x, 0, 0.0), 'chrome');
      addF(rod(V(sx * 0.09, 0, 0), V(sx * 0.128, 0, 0), 0.019, 8), 'chrome');
    }
    addF(pad(0.29, 0.045, 0.07, 0.015).translate(0, 0.425, -0.085), 'dark');
    addF(rod(V(0, 0.42, -0.085), V(0, 0.52, -0.13), 0.022, 8), 'dark');
    // the hat: a crown over the wheel falling to a wide brim, longer in front
    const brim = (a) => {
      const c = Math.cos(a); // (+ forward)
      const s = Math.sin(a);
      return [s * 0.252, c * (c > 0 ? 0.285 : 0.228)];
    };
    const hat = (rho, a, lift = 0) => {
      const [bx, bz] = brim(a);
      const fw = Math.cos(a);
      const x = bx * rho;
      const z = bz * rho + 0.0;
      const ridge = 0.012 * Math.exp(-((x / 0.035) ** 2));
      const drop = 0.165 * (1 - (1 - rho * rho) ** 1.55) + 0.03 * Math.max(0, fw) * rho * rho - 0.018 * Math.max(0, -fw) * rho;
      return [x, 0.487 - drop + ridge * (1 - rho * 0.6) + lift, z];
    };
    const around = few(36, 0.62);
    const rows = (LITE ? [0.02, 0.3, 0.58, 0.8, 0.93, 1] : [0.02, 0.18, 0.34, 0.5, 0.64, 0.76, 0.86, 0.94, 1]).map((q) => Array.from({ length: around }, (_, k) => hat(q, (k / around) * Math.PI * 2)));
    addF(sheet(rows, { closed: true, flip: false }), 'body', true);
    // its brim's edge rolled, a chrome comb along its ridge
    const edge = Array.from({ length: around }, (_, k) => V(...hat(1, (k / around) * Math.PI * 2)));
    addF(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, true), few(60, 0.5), 0.0062, few(5, 0.8), true), 'accent');
    const comb = [];
    for (let k = 0; k <= 14; k++) {
      const t = k / 14;
      comb.push(t < 0.4 ? hat(1 - t / 0.4, Math.PI, 0.006) : hat((t - 0.4) / 0.6, 0, 0.006));
    }
    addF(polyTube(comb.map((p) => V(...p)), 0.0095, 6), 'chrome');
  }

  // ---- the wheels: a painted steel disc with holes, a chrome rim and cap, on a road tyre
  // (sides: which way its painted face looks. A rear wheel's looks out, its inner side a dark
  // dish; the front one stands in the open, so it has one on either side)
  const wheel = (pivot, sides, half) => {
    const { r } = AXLES;
    const rl = 0.158;
    const parts = [];
    for (const out of sides) {
      const X = (d) => out * (half - d); // d metres in from its outer side
      const face = (list) => turned(out > 0 ? list.slice().reverse() : list, 26, 'x');
      parts.push(tag(face([[0, X(0.03)], [0.045, X(0.03)], [0.055, X(0.036)], [0.075, X(0.052)], [0.12, X(0.046)], [0.138, X(0.03)], [0.145, X(0.024)]]), 'rim', pivot));
      parts.push(tag(face([[0.145, X(0.024)], [0.15, X(0.014)], [rl, X(0.01)], [rl + 0.007, X(0.013)], [rl + 0.006, X(0.024)]]), 'chrome', pivot));
      if (sides.length < 2) parts.push(tag(face([[0.145, X(0.024)], [rl, X(0.03)], [rl, X(half * 2 - 0.014)], [0.05, X(half * 2 - 0.05)], [0, X(half * 2 - 0.05)]]), 'dark', pivot));
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        parts.push(tag(new THREE.CircleGeometry(0.0135, 9).scale(1, 1.25, 1).rotateY((out * Math.PI) / 2).rotateX(a).translate(X(0.0445), Math.cos(a) * 0.1, Math.sin(a) * 0.1), 'dark', pivot));
      }
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.4;
        parts.push(tag(new THREE.CylinderGeometry(0.0085, 0.0085, 0.014, 6).rotateZ(Math.PI / 2).translate(X(0.028), Math.cos(a) * 0.058, Math.sin(a) * 0.058), 'chrome', pivot));
      }
      parts.push(tag(face([[0, X(0.002)], [0.018, X(0.004)], [0.032, X(0.012)], [0.036, X(0.026)]]), 'chrome', pivot));
    }
    parts.push(tag(tyre(r, half, rl + 0.002, LITE ? 22 : 40), 'tyre', pivot));
    return { geo: weld(parts), ink: outline(tyre(r, half, rl + 0.002, LITE ? 16 : 22)) };
  };
  const rearPivot = V(-AXLES.track, AXLES.r, AXLES.rear); // (its right-hand wheel; the left is its mirror image)

  // ---- lettering and plates, on the atlas of its own (tuktukDecals)
  const sticker = (w, hgt, region, place) => decals.push(place(cut(w, hgt, region, atlas)));
  {
    // the plate at the windscreen's foot, on its board
    const zf = shell(0, 1.205)[2];
    const at = (g, dz) => g.rotateX(-0.2).translate(0, 1.203, zf + 0.026 + dz);
    add(at(pad(0.372, 0.162, 0.012, 0.005, 1), 0), 'dark');
    sticker(0.36, 0.15, REGIONS.plate, (g) => at(g, 0.0078));
    // the one behind, in the middle of the tub's back
    add(pad(0.372, 0.162, 0.012, 0.005, 1).translate(0, 0.516, zb - 0.013), 'dark');
    sticker(0.36, 0.15, REGIONS.plate, (g) => g.rotateY(Math.PI).translate(0, 0.516, zb - 0.0205));
    // its name across the back, over the plate
    sticker(0.62, 0.108, REGIONS.name, (g) => g.rotateY(Math.PI).translate(0, 0.662, zb - 0.0035));
    // the red and white reflectors beside the plate, under the lamps
    for (const sx of [-1, 1]) sticker(0.2, 0.03, REGIONS.reflect, (g) => g.rotateY(Math.PI).translate(sx * 0.4, 0.51, zb - 0.0035));
    for (const sx of [-1, 1]) {
      // the registration in its oval on the tub's side, ahead of the wheel
      sticker(0.25, 0.125, REGIONS.oval, (g) => g.rotateY((sx * Math.PI) / 2).translate(sx * (TUB.x + 0.0035), 0.632, -0.555));
      // a painted flourish behind it
      sticker(0.3, 0.1, REGIONS.lai, (g) => mirrorU(g, sx).rotateY((sx * Math.PI) / 2).translate(sx * (TUB.x + 0.0035), 0.665, -1.17));
    }
    // TAXI, both ways
    const lean = 0.104; // (as the box's faces do)
    for (const dir of [1, -1]) {
      sticker(SIGN.w * 0.86, SIGN.h * 0.86, REGIONS.taxi, (g) => {
        g.rotateX(-lean);
        if (dir < 0) g.rotateY(Math.PI);
        return g.translate(0, SIGN.y + SIGN.h * 0.5 + 0.012, SIGN.z + dir * (SIGN.d * 0.495 + 0.0035));
      });
    }
  }
  // the papers stuck inside the windscreen: tax, insurance, the driver's card
  const stuck = [];
  {
    const [u0, v0, u1, v1] = uvOf(REGIONS.stick, atlas);
    const pos = [], uv = [], idx = [];
    const n = 12;
    for (let i = 0; i <= n; i++) {
      for (const k of [0, 1]) {
        const y = lerp(1.285, 1.372, k);
        pos.push(...shell(lerp(-0.33, 0.33, i / n), y, -0.0045));
        // (read from in front: its left is the auto's right)
        uv.push(lerp(u0, u1, i / n), lerp(v0, v1, k));
      }
      if (i) idx.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    stuck.push(flat(g));
  }

  const chassis = weld(body);
  const frontGeo = weld(front);
  return {
    /** What stands in for the Indian auto's own parts (autoModel.js template). */
    whole: {
      chassis,
      chassisInk: outline(mergeGeometries(ink.map(clean), false)),
      glass,
      rearGlass: null,
      rearRect: null,
      head: mergeGeometries(lens.map(plain), false),
      tail: mergeGeometries(tail.map(plain), false),
      wiper: null,
      front: frontGeo,
      frontInk: outline(mergeGeometries(frontInk.map(clean), false)),
      frontPivot,
      wheelF: wheel(frontPivot, [1, -1], AXLES.wide * 0.94),
      wheelR: wheel(rearPivot, [-1], AXLES.wide),
      rearPivot,
      handle: base.handle,
      handlePivot: base.handlePivot,
      decalGeo: mergeGeometries(decals.map(flat), false),
      lights: {
        headL: V(sideLamp.x, sideLamp.y, sideLamp.z + 0.02),
        headR: V(-sideLamp.x, sideLamp.y, sideLamp.z + 0.02),
        headC: V(0, 0.995, zc + 0.075),
        tailL: V(0.42, 0.6, zb - 0.02),
        tailR: V(-0.42, 0.6, zb - 0.02),
      },
      meta: { ...base.meta, wheelRTyre: { rMax: AXLES.r }, wheelFTyre: { rMax: AXLES.r } },
    },
    fine: weld(fine),
    /** Its papers inside the windscreen, drawn after the glass. */
    stuck: mergeGeometries(stuck, false),
    lit: (livery) => litParts(livery, SIGN, under, HANG),
    exhaust,
    lensPos: V(0, 0.99, zc + 0.08),
    blob: [1.72, 3.35],
    seats: {
      driver: { x: 0, z: -0.02, seatY: 0.71, lean: 0.17, floorY: 0.3, hands: [[0.29, 1.08, 0.56], [-0.29, 1.08, 0.56]], knees: [[0.155, 0.82, 0.36], [-0.155, 0.82, 0.36]], feet: [[0.17, 0.39, 0.43], [-0.17, 0.39, 0.43]] },
      passenger: (x) => ({ x, z: -0.99, seatY: 0.735, lean: -0.13, floorY: 0.36, knees: [[x + 0.1, 0.86, -0.6], [x - 0.1, 0.86, -0.6]], feet: [[x + 0.11, 0.447, -0.55], [x - 0.11, 0.447, -0.55]] }),
    },
    skin,
  };
}

/**
 * What glows on it from dusk: the TAXI lamp's box, five round lamps under the canopy's front (green,
 * red, amber, red, green), and a line of light along the inside of its edge in the livery's `glow`.
 * One mesh, coloured by vertex; by day the same things unlit.
 */
function litParts(livery, SIGN, under, HANG) {
  const parts = [];
  const add = (g, hex, k) => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const a of Object.keys(n.attributes)) if (a !== 'position' && a !== 'normal') n.deleteAttribute(a);
    const c = new THREE.Color(hex);
    const col = new Float32Array(n.attributes.position.count * 4);
    for (let i = 0; i < col.length; i += 4) col.set([c.r, c.g, c.b, k], i);
    n.setAttribute('color', new THREE.BufferAttribute(col, 4));
    parts.push(n);
  };
  // the sign: narrower at its top
  {
    const g = pad(SIGN.w, SIGN.h, SIGN.d, 0.018, 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) / SIGN.h + 0.5;
      p.setX(i, p.getX(i) * lerp(1.06, 0.88, t));
      p.setZ(i, p.getZ(i) * lerp(1.12, 0.86, t));
    }
    g.computeVertexNormals();
    add(g.translate(0, SIGN.y + SIGN.h / 2 + 0.012, SIGN.z), '#fff4d8', 0.92);
  }
  ['#1fbf6a', '#e0282a', '#f2a01c', '#e0282a', '#1fbf6a'].forEach((hex, k) => {
    const x = (k - 2) * 0.165;
    const z = 0.4;
    const y = under(x, z) - 0.095;
    // (they look back at the passengers, a little down)
    add(turned([[0.04, -0.006], [0.03, 0.012], [0.016, 0.02], [0, 0.023]], 12).rotateY(Math.PI).rotateX(0.35).translate(x, y, z), hex, 1.5);
  });
  // the garland for luck: a whole ring of white jasmine, a rose at its foot and its tassel of two
  // more (white all round, never yellow: a yellow loop and tassel over the red lining's gold lines
  // made a hammer and sickle of it from a few metres off). It hardly glows
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    add(new THREE.IcosahedronGeometry(0.0115, 0).translate(Math.cos(a) * 0.034, HANG.y - 0.052 + Math.sin(a) * 0.045, HANG.z), '#f6f3e6', 0.12);
  }
  add(new THREE.IcosahedronGeometry(0.0155, 0).translate(0, HANG.y - 0.105, HANG.z), '#c21f3e', 0.12);
  for (const sx of [-1, 1]) {
    add(new THREE.ConeGeometry(0.0075, 0.05, 5).translate(sx * 0.011, HANG.y - 0.14, HANG.z), '#f6f3e6', 0.12);
    add(new THREE.IcosahedronGeometry(0.0095, 0).translate(sx * 0.011, HANG.y - 0.168, HANG.z), '#c21f3e', 0.12);
  }
  // the line of light: along both sides and across the back, tucked in behind the fringe
  const glow = livery.glow || '#2f7bff';
  const strip = (pts) => {
    const rows = [pts, pts.map(([x, y, z]) => [x, y - 0.012, z])];
    add(sheet(rows), glow, 2.1);
  };
  for (const sx of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const z = lerp(-1.47, 0.6, i / 16);
      const x = 0.646 - 0.055 * smooth(0.3, 0.7, z);
      pts.push([sx * x, under(sx * x, z) - 0.03, z]);
    }
    strip(pts);
  }
  const back = [];
  for (let i = 0; i <= 10; i++) {
    const x = lerp(-0.62, 0.62, i / 10);
    back.push([x, under(x, -1.52) - 0.032, -1.52]);
  }
  strip(back);
  return mergeGeometries(parts, false);
}

/** The five lamps' cans, the sign's body… by day nothing of it glows: the material's own brightness (setTuktukLamps). */
export function litMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const on = { value: lamps.on ? 1 : 0 };
  m.userData.on = on;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uOn = on;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = color.a;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uOn;\nvarying float vGlow;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a = 1.0;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * mix(0.05, vGlow * 1.35, uOn);');
  };
  m.customProgramCacheKey = () => 'tuktukLit';
  return m;
}

// ------------------------------------------------------------------ the lettering

/** Its own places on the decals' atlas (autoModel.js ATLAS, 1024 x 640), in pixels from its top left. */
export const REGIONS = {
  name: [0, 0, 1024, 178],
  plate: [0, 188, 512, 401],
  taxi: [524, 188, 1020, 360],
  oval: [0, 412, 320, 572],
  stick: [332, 412, 844, 480],
  reflect: [332, 492, 844, 568],
  lai: [524, 370, 1020, 408],
};

/** A line of text in the middle of a box, as big as fits it (its ink measured: Thai stacks its marks). */
function line(g, text, [x0, y0, x1, y1], face, weight, { fill = 0.92, max = 400 } = {}) {
  let px = Math.min(max, (y1 - y0) * 1.2);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'center';
  const measure = () => {
    g.font = `${weight} ${px}px ${face}`;
    const m = g.measureText(text);
    return { w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, up: m.actualBoundingBoxAscent, low: m.actualBoundingBoxDescent, shift: (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2 };
  };
  let m = measure();
  px *= Math.min(1, ((x1 - x0) * fill) / m.w, ((y1 - y0) * fill) / (m.up + m.low));
  m = measure();
  return { x: (x0 + x1) / 2 + m.shift, y: (y0 + y1) / 2 + (m.up - m.low) / 2, px };
}

/** The tuk-tuk's whole atlas: its name, its plates, TAXI, the oval, papers, reflectors, a line of kanok. */
export function tuktukDecals(g, livery, tag) {
  const thai = hasThai();
  const box = (r, m = 0) => [r[0] + m, r[1] + m, r[2] - m, r[3] - m];
  // ---- its name, brushed on: fat letters in the trim's colour, a dark edge and a light one
  {
    const text = thai ? tag : livery.tagLatin || livery.name;
    const at = line(g, text, box(REGIONS.name, 16), thai ? THAI : '"Bangers", "Impact", sans-serif', 800, { fill: 0.96 });
    g.lineJoin = 'round';
    g.lineWidth = at.px * 0.22;
    g.strokeStyle = '#17120f';
    g.strokeText(text, at.x, at.y);
    g.lineWidth = at.px * 0.1;
    g.strokeStyle = '#fdf6e2';
    g.strokeText(text, at.x, at.y);
    g.fillStyle = livery.ink || '#d42a22';
    g.fillText(text, at.x, at.y);
  }
  // ---- the plate: amber, green letters raised off it, a green line round it
  {
    const [x0, y0, x1, y1] = REGIONS.plate;
    const gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, '#f7b733');
    gr.addColorStop(1, '#eda01f');
    g.fillStyle = gr;
    g.beginPath();
    g.roundRect(x0 + 3, y0 + 3, x1 - x0 - 6, y1 - y0 - 6, 16);
    g.fill();
    g.strokeStyle = '#1c6a34';
    g.lineWidth = 7;
    g.beginPath();
    g.roundRect(x0 + 11, y0 + 11, x1 - x0 - 22, y1 - y0 - 22, 12);
    g.stroke();
    const put = (text, b, weight, face) => {
      const at = line(g, text, b, face, weight, { fill: 0.98 });
      g.fillStyle = 'rgba(255,232,150,0.75)';
      g.fillText(text, at.x - 2.5, at.y - 2.5);
      g.fillStyle = '#185a2c';
      g.fillText(text, at.x, at.y);
    };
    const [series, number] = livery.plate.split(' ');
    const latin = { 'สก': 'SK', 'สข': 'SX' }[series] || 'SK';
    put(`${thai ? series : latin} ${number}`, [x0 + 40, y0 + 22, x1 - 40, y0 + 146], 700, THAI);
    put(thai ? 'กรุงเทพมหานคร' : 'BANGKOK', [x0 + 90, y0 + 150, x1 - 90, y1 - 20], 700, THAI);
    g.fillStyle = '#a3a7ab';
    for (const dx of [70, -70]) {
      g.beginPath();
      g.arc(dx > 0 ? x0 + 74 : x1 - 118, y0 + 146, 7, 0, Math.PI * 2);
      g.fill();
    }
  }
  // ---- TAXI, red with a blue shade
  {
    const at = line(g, 'TAXI', box(REGIONS.taxi, 10), '"Arial Black", "Helvetica Neue", Arial, sans-serif', 900, { fill: 0.9 });
    g.fillStyle = '#1a3f9a';
    g.fillText('TAXI', at.x + 6, at.y + 5);
    g.fillStyle = '#cf1f24';
    g.fillText('TAXI', at.x, at.y);
  }
  // ---- the registration again in a yellow oval, as it's painted on their sides
  {
    const [x0, y0, x1, y1] = REGIONS.oval;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const ring = (rx, ry, fill) => {
      g.beginPath();
      g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      g.fillStyle = fill;
      g.fill();
    };
    ring(154, 76, '#17120f');
    ring(149, 71, '#f6c62a');
    ring(139, 62, '#17120f');
    ring(136, 59, '#f6c62a');
    const [series, number] = livery.plate.split(' ');
    const at = line(g, thai ? `${series} ${number}` : number, [x0 + 40, y0 + 30, x1 - 40, y1 - 30], THAI, 800, { fill: 1 });
    g.fillStyle = '#17120f';
    g.fillText(thai ? `${series} ${number}` : number, at.x, at.y);
  }
  // ---- the papers in the windscreen
  {
    const [x0, y0, , y1] = REGIONS.stick;
    const card = (x, w, paper, ink, kind) => {
      g.fillStyle = paper;
      g.fillRect(x0 + x, y0 + 4, w, y1 - y0 - 8);
      g.fillStyle = ink;
      if (kind === 'photo') {
        g.fillRect(x0 + x + 5, y0 + 10, w * 0.36, y1 - y0 - 22);
        for (let k = 0; k < 4; k++) g.fillRect(x0 + x + w * 0.5, y0 + 14 + k * 11, w * (0.42 - 0.08 * (k % 2)), 4);
      } else if (kind === 'round') {
        g.beginPath();
        g.arc(x0 + x + w / 2, (y0 + y1) / 2, 20, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = paper;
        g.beginPath();
        g.arc(x0 + x + w / 2, (y0 + y1) / 2, 12, 0, Math.PI * 2);
        g.fill();
      } else for (let k = 0; k < 5; k++) g.fillRect(x0 + x + 6, y0 + 12 + k * 10, w * (0.8 - 0.2 * (k % 3)), 4);
    };
    card(4, 64, '#f3f1e6', '#2c5fb0', 'round');
    card(78, 92, '#ffffff', '#6f7682', 'photo');
    card(336, 70, '#eef5f0', '#1f8a4c', 'lines');
    card(416, 92, '#f6e7a8', '#a5382a', 'lines');
  }
  // ---- red and white reflectors, slanting
  {
    const [x0, y0, x1, y1] = REGIONS.reflect;
    g.save();
    g.beginPath();
    g.rect(x0, y0, x1 - x0, y1 - y0);
    g.clip();
    g.fillStyle = '#f2efe8';
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.fillStyle = '#d0202a';
    for (let x = x0 - 80; x < x1 + 80; x += 104) {
      g.beginPath();
      g.moveTo(x, y1);
      g.lineTo(x + 52, y1);
      g.lineTo(x + 92, y0);
      g.lineTo(x + 40, y0);
      g.closePath();
      g.fill();
    }
    g.restore();
  }
  // ---- a line of kanok, the flame that runs along Thai gilding, in the livery's stripe
  {
    const [x0, y0, x1, y1] = REGIONS.lai;
    const H = y1 - y0;
    g.save();
    g.translate(x0, y1 - 3);
    g.fillStyle = livery.stripe;
    g.fillRect(0, -3, x1 - x0, 3);
    for (let k = 0; k < 11; k++) {
      const x = 8 + k * 45;
      const s = (H - 8) * (0.62 + 0.38 * (1 - Math.abs(k - 5) / 6));
      g.beginPath();
      g.moveTo(x, -3);
      g.bezierCurveTo(x + 2, -s * 0.5, x + 26, -s * 0.45, x + 30, -s);
      g.bezierCurveTo(x + 34, -s * 0.55, x + 40, -s * 0.35, x + 26, -s * 0.16);
      g.bezierCurveTo(x + 22, -s * 0.34, x + 16, -s * 0.3, x + 16, -3);
      g.closePath();
      g.fill();
    }
    g.restore();
  }
}

// ------------------------------------------------------------------ helpers

/** Atlas pixels (y down) to texture uv [u0, v0, u1, v1]. */
const uvOf = ([x0, y0, x1, y1], atlas) => [x0 / atlas.w, 1 - y1 / atlas.h, x1 / atlas.w, 1 - y0 / atlas.h];

/** A sticker w x h, its picture cut from the atlas. */
function cut(w, hgt, region, atlas) {
  const g = new THREE.PlaneGeometry(w, hgt);
  const [u0, v0, u1, v1] = uvOf(region, atlas);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, lerp(u0, u1, uv.getX(i)), lerp(v0, v1, uv.getY(i)));
  return g;
}

/** (its picture turned round, so a flame points the same way down both sides) */
function mirrorU(g, sx) {
  if (sx > 0) return g;
  const uv = g.attributes.uv;
  let a = Infinity;
  let b = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    a = Math.min(a, uv.getX(i));
    b = Math.max(b, uv.getX(i));
  }
  for (let i = 0; i < uv.count; i++) uv.setX(i, a + b - uv.getX(i));
  return g;
}

/** A road tyre: a rounded crown with three grooves round it, on a rim rl out. */
function tyre(r, half, rl, segs = 40) {
  const sh = 0.034;
  const pts = [new THREE.Vector2(rl - 0.004, -half * 0.8), new THREE.Vector2(rl + 0.02, -half * 0.97)];
  for (let k = 0; k <= 3; k++) {
    const a = (k / 3) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - sh - 0.003 + Math.sin(a) * sh, -half + sh * 0.8 - Math.cos(a) * sh * 0.8));
  }
  if (segs > 24) {
    for (const x of [-0.42, 0, 0.42]) {
      const w = 0.0045;
      pts.push(new THREE.Vector2(r - 0.001, half * x * 0.8 - w), new THREE.Vector2(r - 0.009, half * x * 0.8 - w * 0.6), new THREE.Vector2(r - 0.009, half * x * 0.8 + w * 0.6), new THREE.Vector2(r - 0.001, half * x * 0.8 + w));
    }
  }
  for (let k = 0; k <= 3; k++) {
    const a = (k / 3) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - sh - 0.003 + Math.cos(a) * sh, half - sh * 0.8 + Math.sin(a) * sh * 0.8));
  }
  pts.push(new THREE.Vector2(rl + 0.02, half * 0.97), new THREE.Vector2(rl - 0.004, half * 0.8));
  return new THREE.LatheGeometry(pts, segs).rotateZ(-Math.PI / 2);
}

/** Only what the paint reads, no index. */
function clean(g) {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'aSlot', 'aPos'].includes(k)) n.deleteAttribute(k);
  if (!n.attributes.normal) n.computeVertexNormals();
  return n;
}
/** One geometry out of many, its shared corners shared again. */
const weld = (list) => mergeVertices(mergeGeometries(list.map(clean), false), 1e-4);
function plain(g) {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
  return n;
}
function flat(g) {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
  return n;
}
