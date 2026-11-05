import * as THREE from 'three';

// The metro's line as geometry: the map's raw polyline made into one route a
// train could run, and where along it a straight station box can stand.

export const STATION_LEN = 46; // m along the viaduct
export const STATION_WANDER = 1.6; // m: how far the viaduct may stray from a straight box before it pokes out of its side

/**
 * The map holds a line as several runs of the same rails, end to end, each
 * doubling back where the last one stopped. One viaduct needs one route: the
 * longest run, up to where it starts over rails it has already covered.
 */
export function oneRoute(line) {
  const raw = line.filter((p, k) => !k || p[0] !== line[k - 1][0] || p[1] !== line[k - 1][1]);
  const runs = [];
  let cur = [raw[0]];
  for (let k = 1; k < raw.length; k++) {
    cur.push(raw[k]);
    if (k === raw.length - 1) break;
    const h0 = Math.atan2(raw[k][0] - raw[k - 1][0], raw[k][1] - raw[k - 1][1]);
    const h1 = Math.atan2(raw[k + 1][0] - raw[k][0], raw[k + 1][1] - raw[k][1]);
    let turn = Math.abs(h1 - h0);
    if (turn > Math.PI) turn = 2 * Math.PI - turn;
    if (turn > 2.4) {
      runs.push(cur);
      cur = [raw[k]];
    }
  }
  runs.push(cur);
  const length = (run) => run.reduce((sum, p, k) => (k ? sum + Math.hypot(p[0] - run[k - 1][0], p[1] - run[k - 1][1]) : 0), 0);
  const main = runs.reduce((a, b) => (length(b) > length(a) ? b : a));
  // distance from p to the segment a-b
  const toSeg = (p, a, b) => {
    const bx = b[0] - a[0];
    const bz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * bx + (p[1] - a[1]) * bz) / (bx * bx + bz * bz || 1)));
    return Math.hypot(p[0] - a[0] - bx * t, p[1] - a[1] - bz * t);
  };
  for (let k = 4; k < main.length; k++) {
    for (let j = 0; j < k - 3; j++) {
      // (it comes back to a point it has passed: the loop closes there)
      if (toSeg(main[k], main[j], main[j + 1]) < 8) return main.slice(0, k + 1);
    }
  }
  return main;
}

/**
 * Where a line, its loop done, runs back across itself: it joins itself
 * there, with no stub of viaduct left dangling beyond (points about 2 m apart).
 */
export function stopAtCrossing(pts) {
  for (let k = 60; k < pts.length; k++) {
    for (let j = 0; j < k - 60; j++) {
      if (Math.hypot(pts[k].x - pts[j].x, pts[k].z - pts[j].z) < 1.6) return pts.slice(0, k + 1);
    }
  }
  return pts;
}

/**
 * A polyline without its knots: thinned out, then rid of any point where it
 * turns sharply, until a train could actually run along it.
 */
export function untangle(pts) {
  let Q = pts.filter((_, k) => k % 2 === 0 || k === pts.length - 1);
  for (let pass = 0; pass < 8; pass++) {
    const out = [Q[0]];
    let dropped = 0;
    for (let k = 1; k < Q.length - 1; k++) {
      const a = out[out.length - 1];
      const b = Q[k];
      const c = Q[k + 1];
      const h0 = Math.atan2(b[0] - a[0], b[1] - a[1]);
      const h1 = Math.atan2(c[0] - b[0], c[1] - b[1]);
      let turn = Math.abs(h1 - h0);
      if (turn > Math.PI) turn = 2 * Math.PI - turn;
      if (turn > 0.45) dropped++;
      else out.push(b);
    }
    out.push(Q[Q.length - 1]);
    Q = out;
    if (!dropped) break;
  }
  return Q;
}

/**
 * The stretch of viaduct nearest path position u0 that runs straight enough
 * for a station: a box is straight, and laid across a bend or a kink it
 * would stick out to the side. Returns { u, wander, x, z, tx, tz }: its
 * middle, how far the viaduct strays from the line between its ends, and
 * the direction of that line.
 */
export function straightStretch(path, u0, half = STATION_LEN / 2) {
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const m = new THREE.Vector3();
  let best = null;
  for (let k = 0; k <= 60; k++) {
    const u = u0 + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 6;
    if (u < half + 8 || u > path.length - half - 8) continue;
    path.at(u - half, a);
    path.at(u + half, b);
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const tx = (b.x - a.x) / len;
    const tz = (b.z - a.z) / len;
    let wander = 0;
    for (let e = -half; e <= half; e += 4) {
      path.at(u + e, m);
      wander = Math.max(wander, Math.abs((m.x - a.x) * -tz + (m.z - a.z) * tx));
    }
    const spot = { u, wander, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, tx, tz };
    if (wander <= STATION_WANDER) return spot;
    if (!best || wander < best.wander) best = spot;
  }
  return best;
}
