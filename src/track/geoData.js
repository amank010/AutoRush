import { geoFrame } from './route.js';

// The real map around each track (baked by scripts/geo/build-geo.mjs from
// OpenStreetMap). Loaded on demand, one small JSON chunk per track, and
// decoded into the track's game coordinates.

const FILES = import.meta.glob('./geo/*.json', { import: 'default' });

/** Street widths (game metres, one carriageway) by class: expressway .. lane. */
export const ROAD_WIDTH = [11, 9, 8, 6.5, 4.6];

function decode(enc, from, frame) {
  const n = (enc.length - from) / 2;
  const pts = new Float32Array(n * 2);
  let x = 0;
  let z = 0;
  for (let k = 0; k < n; k++) {
    x += enc[from + k * 2];
    z += enc[from + k * 2 + 1];
    const [gx, gz] = frame.toGame(x, z);
    pts[k * 2] = gx;
    pts[k * 2 + 1] = gz;
  }
  return pts;
}

/**
 * { roads: [{ cls, bridge, tunnel, link, name, pts }], rail: [{ line, bridge, tunnel, pts }],
 *   stations: [{ name, line, x, z }], green: [{ kind: 'park'|'water'|'golf', pts }],
 *   places: [{ kind, x, z }], signals: [[x, z]...] (the real traffic lights),
 *   metro: { rapid: [[x, z]...] } } in game metres,
 * or null if the track has no map data.
 */
export async function loadGeo(layout) {
  const load = FILES[`./geo/${layout.id}.json`];
  if (!load || !layout.geo) return null;
  const raw = await load();
  const f = geoFrame(layout.geo);
  const g = (x, z) => f.toGame(x, z);
  return {
    attribution: raw.attribution,
    roads: raw.roads.map((r) => ({
      cls: r[0],
      bridge: !!(r[1] & 1),
      tunnel: !!(r[1] & 2),
      link: !!(r[1] & 4),
      name: r[2] >= 0 ? raw.names[r[2]] : null,
      pts: decode(r, 3, f),
    })),
    // rail: [line, flags, ...points] (flags: 1 bridge, 2 underground)
    rail: raw.rail.map((r) => ({ line: raw.lines[r[0]], bridge: !!(r[1] & 1), tunnel: !!(r[1] & 2), pts: decode(r, 2, f) })),
    stations: raw.stations.map(([name, line, x, z]) => {
      const [gx, gz] = g(x, z);
      return { name, line, x: gx, z: gz };
    }),
    green: raw.green.map((r) => ({ kind: ['park', 'water', 'golf'][r[0]], pts: decode(r, 1, f) })),
    places: raw.pois.map(([k, x, z]) => {
      const [gx, gz] = g(x, z);
      return { kind: raw.poiKinds[k], x: gx, z: gz };
    }),
    signals: (raw.signals || []).map(([x, z]) => g(x, z)),
    metro: Object.fromEntries(Object.entries(raw.metro || {}).map(([k, pts]) => [k, pts.map(([x, z]) => g(x, z))])),
    // monument outlines (Delhi), closed rings in game metres
    sights: Object.fromEntries(Object.entries(raw.sights || {}).map(([k, enc]) => [k, decode(enc, 0, f)])),
  };
}
