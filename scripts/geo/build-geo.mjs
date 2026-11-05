// Bake the real map around each race track into src/track/geo/<id>.json.
//
//   node scripts/geo/fetch-osm.mjs   (once: downloads into scripts/geo/cache)
//   node scripts/geo/build-geo.mjs
//
// For every track it keeps what lies within reach of the lap: streets by
// class, metro lines and stations, parks and water, the positions of malls,
// hotels, hospitals and temples, and the real traffic lights. Geometry is in the real-metre frame
// of src/track/route.js (whole metres, simplified, delta-encoded); the game
// maps it with the track's own origin and scale. The HUD draws it as the
// minimap, the world builds side streets, parks and the Rapid Metro from it.
// Map data © OpenStreetMap contributors, ODbL 1.0.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lonLatToReal, geoFrame } from '../../src/track/route.js';
import { Track } from '../../src/track/Track.js';
import { TRACKS } from '../../src/track/layouts/index.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, 'cache');
const OUT = join(HERE, '../../src/track/geo');

// which cached area each track is in, and how far round it the map reaches
// (game metres past the track and the city bounds)
const TRACK_AREA = { cyber: 'gurugram', nh48: 'gurugram', mahipalpur: 'mahipalpur', sansad: 'delhi', cp: 'delhi', kartavya: 'delhi', redfort: 'delhi' };
const REACH = 320;

// road classes: 0 expressway, 1 arterial (trunk / primary), 2 secondary,
// 3 tertiary, 4 residential lanes
const ROAD_CLASS = {
  motorway: 0, motorway_link: 0, trunk: 1, trunk_link: 1, primary: 1, primary_link: 1,
  secondary: 2, secondary_link: 2, tertiary: 3, tertiary_link: 3, residential: 4, unclassified: 4, living_street: 4,
};
const LINES = ['yellow', 'rapid', 'airport', 'magenta', 'metro', 'rail', 'violet', 'blue'];
const lineOf = (t) => {
  const n = `${t.name || ''} ${t.network || ''}`;
  if (/yellow/i.test(n)) return 'yellow';
  if (/rapid/i.test(n)) return 'rapid';
  if (/airport/i.test(n)) return 'airport';
  if (/magenta/i.test(n)) return 'magenta';
  if (/violet/i.test(n)) return 'violet';
  if (/blue/i.test(n)) return 'blue';
  return t.railway === 'rail' ? 'rail' : 'metro';
};
// the Rapid Metro as one running line for the 3D viaduct: routed over its
// tracks through these real points (south spur, the loop round Cyber City)
// monuments whose real outline the game builds on (Delhi): key -> OSM name
const SIGHTS = {
  redFort: /^Red Fort$/,
  jantarMantar: /^Jantar Mantar$/,
  oldParliament: /^Old Parliament House$/,
  newParliament: /^New Parliament House$/,
  rashtrapati: /^Rashtrapati Bhavan$/,
  northBlock: /^North Block$/,
  southBlock: /^South Block$/,
  centralPark: /^Rajiv Chowk Central Park$/,
  jamaMasjid: /^Jama Masjid$/,
  warMemorial: /^National War Memorial$/,
};
const RAPID_VIA = [[2352, -700], [2391, -1216], [2250, -1942], [1774, -2400], [1884, -3104], [2410, -3403], [2315, -2606], [2215, -2020]];

const load = (area, layer) => {
  try {
    return JSON.parse(readFileSync(join(CACHE, `${area}-${layer}.json`), 'utf8')).elements;
  } catch {
    console.warn(`  (no ${area}-${layer}.json in the cache)`);
    return [];
  }
};

function rdp(P, eps) {
  if (P.length < 3) return P;
  const [a, b] = [P[0], P[P.length - 1]];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
  let dm = 0;
  let im = 0;
  for (let i = 1; i < P.length - 1; i++) {
    const d = Math.abs((b[0] - a[0]) * (a[1] - P[i][1]) - (a[0] - P[i][0]) * (b[1] - a[1])) / L;
    if (d > dm) [dm, im] = [d, i];
  }
  if (dm <= eps) return [a, b];
  return [...rdp(P.slice(0, im + 1), eps).slice(0, -1), ...rdp(P.slice(im), eps)];
}

/**
 * A closed ring (first point = last): rdp can't take it whole (its ends
 * coincide), so simplify its two halves, split at the point farthest from
 * the start. Returns the ring without the repeated last point.
 */
function simplifyRing(pts, eps) {
  let k = 0;
  pts.forEach((q, i) => (Math.hypot(q[0] - pts[0][0], q[1] - pts[0][1]) > Math.hypot(pts[k][0] - pts[0][0], pts[k][1] - pts[0][1]) ? (k = i) : 0));
  return [...rdp(pts.slice(0, k + 1), eps).slice(0, -1), ...rdp(pts.slice(k), eps).slice(0, -1)];
}

/** Integer real metres, delta-encoded after the first point. */
function encode(P) {
  const out = [];
  let px = 0;
  let pz = 0;
  P.forEach(([x, z], i) => {
    const ix = Math.round(x);
    const iz = Math.round(z);
    out.push(i ? ix - px : ix, i ? iz - pz : iz);
    px = ix;
    pz = iz;
  });
  return out;
}

/** Runs of a polyline inside the box (each keeps one point beyond the edge). */
function clip(P, box) {
  const inside = ([x, z]) => x >= box[0] && x <= box[2] && z >= box[1] && z <= box[3];
  const runs = [];
  let cur = null;
  for (let i = 0; i < P.length; i++) {
    if (inside(P[i])) {
      if (!cur) cur = i > 0 ? [P[i - 1]] : [];
      cur.push(P[i]);
    } else if (cur) {
      cur.push(P[i]);
      runs.push(cur);
      cur = null;
    }
  }
  if (cur) runs.push(cur);
  return runs.filter((r) => r.length > 1);
}

function routeRail(ways, via) {
  // undirected graph over the line's nodes, Dijkstra between the via points
  const pos = new Map();
  const adj = new Map();
  for (const w of ways) {
    w.nodes.forEach((id, i) => pos.set(id, w.pts[i]));
    for (let i = 1; i < w.nodes.length; i++) {
      const [a, b] = [w.nodes[i - 1], w.nodes[i]];
      const d = Math.hypot(w.pts[i][0] - w.pts[i - 1][0], w.pts[i][1] - w.pts[i - 1][1]);
      if (!adj.has(a)) adj.set(a, []);
      if (!adj.has(b)) adj.set(b, []);
      adj.get(a).push([b, d]);
      adj.get(b).push([a, d]);
    }
  }
  const nearest = (p) => {
    let best = null;
    let bd = Infinity;
    for (const [id, q] of pos) {
      const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
      if (d < bd && adj.has(id)) [bd, best] = [d, id];
    }
    return best;
  };
  const path = (s, g) => {
    const dist = new Map([[s, 0]]);
    const prev = new Map();
    const open = new Set([s]);
    while (open.size) {
      let u = null;
      let ud = Infinity;
      for (const n of open) if (dist.get(n) < ud) [ud, u] = [dist.get(n), n];
      open.delete(u);
      if (u === g) break;
      for (const [v, w] of adj.get(u) || []) {
        if (ud + w < (dist.get(v) ?? Infinity)) {
          dist.set(v, ud + w);
          prev.set(v, u);
          open.add(v);
        }
      }
    }
    const out = [g];
    while (out[out.length - 1] !== s) out.push(prev.get(out[out.length - 1]));
    return out.reverse();
  };
  const ids = via.map(nearest);
  let all = [];
  for (let i = 1; i < ids.length; i++) {
    const p = path(ids[i - 1], ids[i]);
    all = all.length ? all.concat(p.slice(1)) : p;
  }
  return rdp(all.map((id) => pos.get(id)), 2);
}

mkdirSync(OUT, { recursive: true });
const areaCache = {};
function area(name) {
  if (areaCache[name]) return areaCache[name];
  const ways = (els) => els.filter((e) => e.type === 'way' && e.geometry).map((e) => ({ ...e, pts: e.geometry.map((p) => lonLatToReal(p.lon, p.lat)) }));
  const rail = load(name, 'rail');
  const a = {
    roads: [...ways(load(name, 'major')), ...ways(load(name, 'minor'))],
    rail: ways(rail),
    stations: rail.filter((e) => e.type === 'node' && e.tags?.name).map((e) => ({ name: e.tags.name, p: lonLatToReal(e.lon, e.lat) })),
    green: ways(load(name, 'green')),
    sights: load(name, 'sights').filter((e) => e.tags?.name && e.type !== 'node'),
    pois: load(name, 'pois').map((e) => ({ tags: e.tags || {}, p: e.center ? lonLatToReal(e.center.lon, e.center.lat) : e.lon ? lonLatToReal(e.lon, e.lat) : null })).filter((e) => e.p),
    signals: load(name, 'signals').map((e) => lonLatToReal(e.lon, e.lat)),
  };
  const rapid = a.rail.filter((w) => lineOf(w.tags) === 'rapid');
  a.rapidPath = rapid.length ? routeRail(rapid, RAPID_VIA) : null;
  return (areaCache[name] = a);
}

for (const layout of TRACKS) {
  const A = area(TRACK_AREA[layout.id]);
  const track = new Track(layout);
  const f = geoFrame(layout.geo);
  // window: the lap and the city bounds, plus REACH, in real metres
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < track.N; i += 4) {
    x0 = Math.min(x0, track.x[i]);
    x1 = Math.max(x1, track.x[i]);
    z0 = Math.min(z0, track.z[i]);
    z1 = Math.max(z1, track.z[i]);
  }
  const cb = layout.cityBounds;
  x0 = Math.min(x0, cb.minX) - REACH;
  x1 = Math.max(x1, cb.maxX) + REACH;
  z0 = Math.min(z0, cb.minZ) - REACH;
  z1 = Math.max(z1, cb.maxZ) + REACH;
  const [rx0, rz0] = f.toReal(x0, z0);
  const [rx1, rz1] = f.toReal(x1, z1);
  const box = [rx0, rz0, rx1, rz1];
  const inBox = ([x, z]) => x >= box[0] && x <= box[2] && z >= box[1] && z <= box[3];

  const names = [];
  const nameIdx = (n) => {
    if (!n) return -1;
    let i = names.indexOf(n);
    if (i < 0) i = names.push(n) - 1;
    return i;
  };
  const roads = [];
  for (const w of A.roads) {
    const cls = ROAD_CLASS[w.tags?.highway];
    if (cls === undefined) continue;
    const flags = (w.tags.bridge && w.tags.bridge !== 'no' ? 1 : 0) | (w.tags.tunnel && w.tags.tunnel !== 'no' ? 2 : 0) | (/_link$/.test(w.tags.highway) ? 4 : 0);
    for (const run of clip(w.pts, box)) {
      const P = rdp(run, cls >= 4 ? 1.5 : 2);
      roads.push([cls, flags, nameIdx(cls <= 3 ? w.tags.name : null), ...encode(P)]);
    }
  }
  const rail = [];
  for (const w of A.rail) {
    // flags: 1 bridge, 2 underground
    const t = w.tags || {};
    const flags = (t.bridge && t.bridge !== 'no' ? 1 : 0) | (t.tunnel && t.tunnel !== 'no' ? 2 : 0);
    for (const run of clip(w.pts, box)) rail.push([LINES.indexOf(lineOf(t)), flags, ...encode(rdp(run, 2))]);
  }
  // a station's line: the nearest line in the extract
  const stations = [];
  for (const st of A.stations) {
    if (!inBox(st.p)) continue;
    let best = 'metro';
    let bd = Infinity;
    for (const w of A.rail) {
      for (const q of w.pts) {
        const d = (q[0] - st.p[0]) ** 2 + (q[1] - st.p[1]) ** 2;
        if (d < bd) [bd, best] = [d, lineOf(w.tags)];
      }
    }
    stations.push([st.name.replace(/ (Metro )?Station$/i, '').replace(/ RMRG$/, ''), best, Math.round(st.p[0]), Math.round(st.p[1])]);
  }
  const green = [];
  for (const w of A.green) {
    const t = w.tags || {};
    if (w.nodes[0] !== w.nodes[w.nodes.length - 1] || !w.pts.some(inBox)) continue;
    const kind = t.natural === 'water' ? 1 : t.leisure === 'golf_course' ? 2 : 0;
    const P = simplifyRing(w.pts, 3);
    if (P.length >= 3) green.push([kind, ...encode(P)]);
  }
  const POI = ['mall', 'hotel', 'hospital', 'temple'];
  const pois = [];
  for (const { tags, p } of A.pois) {
    if (!inBox(p)) continue;
    const kind = tags.shop === 'mall' ? 0 : tags.tourism === 'hotel' ? 1 : tags.amenity === 'hospital' ? 2 : tags.religion === 'hindu' ? 3 : -1;
    if (kind >= 0) pois.push([kind, Math.round(p[0]), Math.round(p[1])]);
  }
  // monument outlines (outer ring of a relation, or the way itself)
  const sights = {};
  for (const [key, re] of Object.entries(SIGHTS)) {
    const e = A.sights.find((x) => re.test(x.tags.name));
    if (!e) continue;
    let ring = e.geometry?.filter(Boolean);
    if (!ring && e.members) ring = e.members.filter((mb) => mb.role === 'outer' && mb.geometry).sort((a, b) => b.geometry.length - a.geometry.length)[0]?.geometry;
    if (!ring || ring.length < 3) continue;
    const P = ring.map((p) => lonLatToReal(p.lon, p.lat));
    if (!P.some(inBox)) continue;
    sights[key] = encode(simplifyRing(P, 1.5));
  }
  const signals = A.signals.filter(inBox).map(([x, z]) => [Math.round(x), Math.round(z)]);
  const metro = {};
  if (A.rapidPath) {
    const runs = clip(A.rapidPath, box);
    if (runs.length) metro.rapid = runs.sort((a, b) => b.length - a.length)[0].map(([x, z]) => [Math.round(x), Math.round(z)]);
  }
  const out = {
    attribution: '© OpenStreetMap contributors (ODbL)',
    box: box.map(Math.round),
    lines: LINES,
    poiKinds: POI,
    names,
    roads,
    rail,
    stations,
    green,
    pois,
    signals,
    metro,
    sights,
  };
  const json = JSON.stringify(out);
  writeFileSync(join(OUT, `${layout.id}.json`), json);
  console.log(`${layout.id}: ${roads.length} roads, ${rail.length} rail, ${stations.length} stations, ${green.length} green, ${pois.length} places, ${Object.keys(sights).length} sights, ${signals.length} signals — ${(json.length / 1024).toFixed(0)} KB`);
}
