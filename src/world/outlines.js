import * as THREE from 'three';

// Helpers for building on a map outline (OpenStreetMap's building footprints, flat x, z):
// the oriented box that holds one, and a hipped roof over it.

const C = (h) => new THREE.Color(h);

/**
 * The smallest oriented box round an outline: { cx, cz, ang, a, b, area },
 * a the half-length along its heading ang (sin ang, cos ang), b the half-width.
 */
export function obb(P) {
  const n = P.length / 2;
  if (n < 3) return null;
  let best = null;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    const ex = P[j * 2] - P[k * 2];
    const ez = P[j * 2 + 1] - P[k * 2 + 1];
    const L = Math.hypot(ex, ez);
    if (L < 0.5) continue;
    const ux = ex / L;
    const uz = ez / L;
    let u0 = Infinity;
    let u1 = -Infinity;
    let v0 = Infinity;
    let v1 = -Infinity;
    for (let q = 0; q < n; q++) {
      const x = P[q * 2];
      const z = P[q * 2 + 1];
      const u = x * ux + z * uz;
      const v = x * -uz + z * ux;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) best = { area, ux, uz, u0, u1, v0, v1 };
  }
  if (!best) return null;
  const { ux, uz, u0, u1, v0, v1 } = best;
  const um = (u0 + u1) / 2;
  const vm = (v0 + v1) / 2;
  const cx = ux * um - uz * vm;
  const cz = uz * um + ux * vm;
  let a = (u1 - u0) / 2;
  let b = (v1 - v0) / 2;
  // heading along the u axis: (sin ang, cos ang) = (ux, uz)
  let ang = Math.atan2(ux, uz);
  if (b > a) {
    [a, b] = [b, a];
    ang += Math.PI / 2;
  }
  return { cx, cz, ang, a, b, area: best.area };
}

/**
 * A hipped roof over an oriented box: the ridge along its length, the four
 * slopes pitched at `pitch` (rise over run), the gable ends hipped back. The
 * eaves stand 0.5 m out past the walls.
 */
export function hipRoof(cb, ob, h, col, pitch = 0.55) {
  const { cx, cz, ang, a: a0, b: b0 } = ob;
  const a = a0 + 0.5;
  const b = b0 + 0.5;
  const ux = Math.sin(ang);
  const uz = Math.cos(ang);
  const vx = Math.cos(ang);
  const vz = -Math.sin(ang);
  const rise = b * pitch;
  const ridge = Math.max(0, a - b);
  const P = (u, v, y) => [cx + ux * u + vx * v, y, cz + uz * u + vz * v];
  const y0 = h;
  const y1 = h + rise;
  const B = cb.get(cx, cz, 'plain');
  const dark = col.clone().multiplyScalar(0.86);
  // every slope faces up: its normal from three corners that are never the
  // same point (a hip's end is a triangle, two of its four corners on the
  // ridge's end), the corners turned round if it came out facing down, the
  // normal passed in (quad() would find none for a triangle turned round)
  const face = (p0, p1, p2, p3, c) => {
    const ax = p1[0] - p0[0];
    const ay = p1[1] - p0[1];
    const az = p1[2] - p0[2];
    const bx = p2[0] - p0[0];
    const by = p2[1] - p0[1];
    const bz = p2[2] - p0[2];
    let nx = ay * bz - az * by;
    let ny = az * bx - ax * bz;
    let nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz) || 1;
    [nx, ny, nz] = [nx / l, ny / l, nz / l];
    if (ny < 0) B.quad(p3, p2, p1, p0, undefined, c, [-nx, -ny, -nz]);
    else B.quad(p0, p1, p2, p3, undefined, c, [nx, ny, nz]);
  };
  // the long slopes
  face(P(-a, -b, y0), P(a, -b, y0), P(ridge, 0, y1), P(-ridge, 0, y1), col);
  face(P(a, b, y0), P(-a, b, y0), P(-ridge, 0, y1), P(ridge, 0, y1), col);
  // the hipped ends (triangles: a quad with two corners at the ridge's end)
  face(P(a, -b, y0), P(a, b, y0), P(ridge, 0, y1), P(ridge, 0, y1), dark);
  face(P(-a, b, y0), P(-a, -b, y0), P(-ridge, 0, y1), P(-ridge, 0, y1), dark);
  // the eaves' underside, facing down: closes the roof from below
  B.quad(P(-a, b, y0 - 0.02), P(a, b, y0 - 0.02), P(a, -b, y0 - 0.02), P(-a, -b, y0 - 0.02), undefined, C('#d8d2c6'), [0, -1, 0]);
  // the ridge capping
  if (ridge > 0.5) B.box(cx, y1 + 0.06, cz, 0.22, 0.12, ridge * 2 + 0.2, ang, dark);
}
