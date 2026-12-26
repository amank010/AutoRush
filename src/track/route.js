// Race routes traced from the real road map.
//
// Real coordinates are metres east (+x) and south (+z) of 28.47° N, 77.07° E
// (near IFFCO Chowk), the same frame as the OpenStreetMap extracts in
// src/track/geo/ (see scripts/geo/); Mumbai's are of 18.94° N, 72.82° E,
// Bengaluru's of 12.97° N, 77.64° E, Bandung's of 6.919° S, 107.61° E, Bangkok's of 13.7405° N,
// 100.5085° E (GEO_FRAMES). A track maps them into game space with a
// uniform scale about an origin, so its shape matches the real map while a
// lap stays a few kilometres long.

export const GEO_LAT0 = 28.47;
export const GEO_LON0 = 77.07;
const KZ = 110574; // metres per degree of latitude

/**
 * The real-metre frames: Gurugram and Delhi share one (about 30 km apart,
 * the same latitude near enough); Mumbai, 1,100 km south, has its own,
 * centred on Marine Drive (a degree of longitude is 7.6% longer there:
 * one frame for both would stretch Mumbai east to west).
 */
export const GEO_FRAMES = {
  north: { lat0: GEO_LAT0, lon0: GEO_LON0 },
  mumbai: { lat0: 18.94, lon0: 72.82 }, // (between Churchgate and the Marine Drive sea face)
  bengaluru: { lat0: 12.97, lon0: 77.64 }, // (Indiranagar, between 100 Feet Road and Double Road)
  manali: { lat0: 32.36, lon0: 77.13 }, // (Dhundi, below the Atal Tunnel's South Portal)
  bandung: { lat0: -6.919, lon0: 107.61 }, // (central Bandung, between Braga, Asia-Afrika and Veteran)
  kolkata: { lat0: 22.549, lon0: 88.355 }, // (inside the Park Street lap: Park Street, Camac Street, Shakespeare Sarani, Chowringhee)
  bangkok: { lat0: 13.7405, lon0: 100.5085 }, // (Yaowarat, between the MRT station and the river)
};

/** Real metres for a latitude / longitude in a frame (used by the map extract script). */
export const lonLatToReal = (lon, lat, frame = GEO_FRAMES.north) => [
  (lon - frame.lon0) * 111320 * Math.cos((frame.lat0 * Math.PI) / 180),
  -(lat - frame.lat0) * KZ,
];

/** { origin: [x, z] real metres, scale } -> functions between real and game space. */
export function geoFrame({ origin, scale }) {
  return {
    origin,
    scale,
    toGame: (x, z) => [(x - origin[0]) * scale, (z - origin[1]) * scale],
    toReal: (x, z) => [x / scale + origin[0], z / scale + origin[1]],
  };
}

/**
 * Closed race route through real waypoints. Every waypoint is [x, z] or
 * [x, z, { r, mark }] in real metres: r is the bend radius (game metres) the
 * corner at that waypoint is rounded to, mark names the control point nearest
 * it (for zones, elevation and decoration). The rounded polyline is resampled
 * at an even spacing, which keeps the track's centripetal Catmull-Rom curve
 * from overshooting between unevenly spaced points.
 * Returns { points, marks } in game metres.
 */
export function realRoute({ origin, scale, spacing = 24, radius = 30, waypoints }) {
  const { toGame } = geoFrame({ origin, scale });
  const P = waypoints.map(([x, z, o = {}]) => ({ p: toGame(x, z), r: o.r ?? radius, mark: o.mark }));
  const n = P.length;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const len = (v) => Math.hypot(v[0], v[1]);
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  // turn angle at every waypoint (corners share a segment's length; a
  // straight-through waypoint lends its arc room to the neighbouring corner)
  const turnAt = (i) => {
    const a = P[(i - 1 + n) % n].p;
    const b = P[i].p;
    const c = P[(i + 1) % n].p;
    const u = sub(b, a);
    const v = sub(c, b);
    return Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
  };
  const share = (j) => (Math.abs(turnAt(j)) < 0.05 ? 0.95 : 0.48);

  // ---- round every corner with a circular arc
  const poly = [];
  const markAt = {}; // mark -> index into poly
  for (let i = 0; i < n; i++) {
    const a = P[(i - 1 + n) % n].p;
    const b = P[i].p;
    const c = P[(i + 1) % n].p;
    const u = sub(b, a);
    const v = sub(c, b);
    const lu = len(u);
    const lv = len(v);
    const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
    const th = Math.abs(turn);
    if (th < 0.05 || lu < 1e-6 || lv < 1e-6) {
      if (P[i].mark) markAt[P[i].mark] = poly.length;
      poly.push(b);
      continue;
    }
    // tangent length, limited so neighbouring arcs never overlap
    const t = Math.min(P[i].r * Math.tan(th / 2), lu * share((i - 1 + n) % n), lv * share((i + 1) % n));
    const r = t / Math.tan(th / 2);
    const p0 = lerp(b, a, t / lu);
    const nu = [u[0] / lu, u[1] / lu];
    // centre: perpendicular to the incoming direction, on the inside of the bend
    const sgn = Math.sign(turn);
    const cx = p0[0] - nu[1] * r * sgn;
    const cz = p0[1] + nu[0] * r * sgn;
    const a0 = Math.atan2(p0[1] - cz, p0[0] - cx);
    const steps = Math.max(2, Math.ceil((r * th) / 4));
    for (let k = 0; k <= steps; k++) {
      const ang = a0 + (turn * k) / steps;
      if (k === steps >> 1 && P[i].mark) markAt[P[i].mark] = poly.length;
      poly.push([cx + Math.cos(ang) * r, cz + Math.sin(ang) * r]);
    }
  }

  // ---- even resampling along the closed polyline
  const cum = [0];
  for (let i = 1; i <= poly.length; i++) cum.push(cum[i - 1] + len(sub(poly[i % poly.length], poly[i - 1])));
  const total = cum[poly.length];
  const count = Math.round(total / spacing);
  const step = total / count;
  const points = [];
  let j = 0;
  for (let k = 0; k < count; k++) {
    const s = k * step;
    while (cum[j + 1] < s) j++;
    const p = lerp(poly[j], poly[(j + 1) % poly.length], (s - cum[j]) / (cum[j + 1] - cum[j] || 1));
    points.push([Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
  }
  const marks = {};
  for (const [name, idx] of Object.entries(markAt)) marks[name] = Math.round(cum[idx] / step) % count;
  return { points, marks };
}

/** Real polyline -> game polyline. */
export function toGamePath(frame, pts) {
  return pts.map(([x, z]) => frame.toGame(x, z));
}
