import { geoFrame } from './route.js';

// The real map around each track (baked by scripts/geo/build-geo.mjs from
// OpenStreetMap). Loaded on demand, one small JSON chunk per track, and
// decoded into the track's game coordinates.

const FILES = import.meta.glob('./geo/*.json', { import: 'default' });

/** Street widths (game metres, one carriageway) by class: expressway .. lane. */
export const ROAD_WIDTH = [11, 9, 8, 6.5, 4.6];

/** How wide a map street is drawn: its real width where the layout knows it (layout.streetWidths, by name), else its class's. */
export const streetWidth = (layout, road) => layout.streetWidths?.[road.name] ?? ROAD_WIDTH[road.cls];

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
  const frame = geoFrame(layout.geo);
  // (a file whose numbers are tenths of a metre says so: Yaowarat's, build-geo.mjs)
  const f = raw.unit ? { ...frame, toGame: (x, z) => frame.toGame(x / raw.unit, z / raw.unit) } : frame;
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
    // (3: a mountain area's forests and woods)
    green: raw.green.map((r) => ({ kind: ['park', 'water', 'golf', 'forest'][r[0]], pts: decode(r, 1, f) })),
    // rivers and streams (a mountain track's map): { kind: 'river' | 'stream', pts }
    rivers: (raw.rivers || []).map((r) => ({ kind: r[0] ? 'stream' : 'river', pts: decode(r, 1, f) })),
    places: raw.pois.map(([k, x, z]) => {
      const [gx, gz] = g(x, z);
      return { kind: raw.poiKinds[k], x: gx, z: gz };
    }),
    signals: (raw.signals || []).map(([x, z]) => g(x, z)),
    metro: Object.fromEntries(Object.entries(raw.metro || {}).map(([k, pts]) => [k, pts.map(([x, z]) => g(x, z))])),
    // monument outlines (Delhi), closed rings in game metres
    sights: Object.fromEntries(Object.entries(raw.sights || {}).map(([k, enc]) => [k, decode(enc, 0, f)])),
    // a neighbourhood in detail (Connaught Place at 1:1, see build-geo.mjs):
    // every building's outline with its floors and height where mapped (-1:
    // not), the petrol pumps, the metro's street entrances, trees
    ...(raw.buildings && {
      buildings: raw.buildings.map((b) => ({
        levels: b[0],
        height: b[1] >= 0 ? b[1] / 10 : -1,
        name: b[2] >= 0 ? raw.names[b[2]] : null,
        kind: raw.buildingKinds[b[3]],
        pts: decode(b, 4, f),
      })),
      fuel: raw.fuel.map(([n, x, z]) => {
        const [gx, gz] = g(x, z);
        return { brand: n >= 0 ? raw.names[n] : null, x: gx, z: gz };
      }),
      entrances: raw.entrances.map(([ref, n, x, z]) => {
        const [gx, gz] = g(x, z);
        return { ref, station: n >= 0 ? raw.names[n] : null, x: gx, z: gz };
      }),
      trees: raw.trees.map(([x, z]) => g(x, z)),
      // (Indiranagar: each tree's species where the map has it, in step with trees; 'unknown' where not)
      treeKinds: raw.treeKinds ? raw.treeKinds.map((k) => raw.treeSpecies[k]) : null,
      // what each shop, eatery and office along the streets is: { kind, name, x, z, levels }
      places: (raw.places || []).map(([k, n, x, z, levels]) => {
        const [gx, gz] = g(x, z);
        return { kind: raw.placeKinds[k], name: n >= 0 ? raw.names[n] : null, x: gx, z: gz, levels };
      }),
      // compound walls, fences, hedges: { kind, pts (flat x, z) }
      barriers: (raw.barriers || []).map((b) => ({ kind: raw.barrierKinds[b[0]], pts: decode(b, 1, f) })),
      // in the parks: flagpoles [[x, z]], an amphitheatre's seating and stage (rings), paths (lines)
      flagpoles: (raw.flagpoles || []).map(([x, z]) => g(x, z)),
      seats: (raw.seats || []).map((r) => decode(r, 0, f)),
      stages: (raw.stages || []).map((r) => decode(r, 0, f)),
      paths: (raw.paths || []).map((r) => decode(r, 0, f)),
      // the walked lanes between the houses (Yaowarat's sois): { name, pts }
      alleys: (raw.alleys || []).map((r) => ({ name: r[0] >= 0 ? raw.names[r[0]] : null, pts: decode(r, 1, f) })),
      // a sea front's promenades (lines), the bus stops on the map
      walks: (raw.walks || []).map((w) => ({ name: w[0] >= 0 ? raw.names[w[0]] : null, pts: decode(w, 1, f) })),
      // stadiums' stands and stations' halls (a track that builds them): { kind, levels, name, pts }
      venues: (raw.venues || []).map((v) => ({ kind: v[0] === 1 ? 'station' : 'stadium', levels: v[1], name: v[2] >= 0 ? raw.names[v[2]] : null, pts: decode(v, 3, f) })),
      busStops: (raw.busStops || []).map(([n, x, z]) => {
        const [gx, gz] = g(x, z);
        return { name: n >= 0 ? raw.names[n] : null, x: gx, z: gz };
      }),
    }),
    // the sea (a coast track, Marine Drive): rings of open water as far as the
    // area's map goes, beaches (rings) and piers / breakwaters (lines)
    ...(raw.sea && {
      sea: raw.sea.map((r) => decode(r, 0, f)),
      beaches: (raw.beaches || []).map((r) => decode(r, 0, f)),
      piers: (raw.piers || []).map((p) => ({ breakwater: p[0] === 1, pts: decode(p, 1, f) })),
      seaBox: [...g(raw.seaBox[0], raw.seaBox[1]), ...g(raw.seaBox[2], raw.seaBox[3])],
    }),
  };
}
