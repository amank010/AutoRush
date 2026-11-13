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
const TRACK_AREA = { cyber: 'gurugram', nh48: 'gurugram', mahipalpur: 'mahipalpur', sansad: 'delhi', cp: 'delhi', kartavya: 'delhi', redfort: 'delhi', cpc: 'delhi' };
// tracks built from a neighbourhood in detail (fetch-osm's `detail` layer):
// every building's outline, the petrol pumps, the metro's entrances, trees
const TRACK_DETAIL = { cpc: 'cp' };
const DETAIL_REACH = 560; // m from the lap's centre the detail goes out to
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
// walls and fences round compounds and parks, in the order the game reads them (geoData.js)
const BARRIER_KINDS = ['wall', 'fence', 'hedge', 'retaining_wall'];
// building kinds, in the order the game reads them (geoData.js)
const BUILDING_KINDS = ['yes', 'commercial', 'retail', 'office', 'roof', 'public', 'religious', 'mosque', 'temple', 'hotel', 'apartments', 'residential', 'government', 'civic', 'train_station', 'shed', 'toilets', 'other'];
/**
 * A neighbourhood in detail (around the lap's centre, out to DETAIL_REACH):
 *   buildings [[levels (-1 unknown), height dm (-1), name, kind, ...ring]],
 *   fuel [[brand name, x, z]], entrances [[ref (-1), station name, x, z]],
 *   trees [[x, z]] (real metres). Underground outlines (a metro station's
 *   concourse under a park) are left out: nothing of them stands in the street.
 */
function buildDetail(els, f, nameIdx, parkRings = []) {
  const inPark = ([x, z]) => parkRings.some((R) => {
    let c = false;
    for (let i = 0, j = R.length - 1; i < R.length; j = i++) {
      if (R[i][1] > z !== R[j][1] > z && x < ((R[j][0] - R[i][0]) * (z - R[i][1])) / (R[j][1] - R[i][1]) + R[i][0]) c = !c;
    }
    return c;
  });
  const flagpoles = [];
  const seats = [];
  const stages = [];
  const paths = [];
  const [cx, cz] = f.toReal(0, 0);
  const near = ([x, z]) => Math.hypot(x - cx, z - cz) < DETAIL_REACH;
  const at = (e) => (e.type === 'node' ? lonLatToReal(e.lon, e.lat) : e.geometry?.length ? centroid(e.geometry.map((p) => lonLatToReal(p.lon, p.lat))) : e.bounds ? lonLatToReal((e.bounds.minlon + e.bounds.maxlon) / 2, (e.bounds.minlat + e.bounds.maxlat) / 2) : null);
  const buildings = [];
  const fuel = [];
  const entrances = [];
  const trees = [];
  const barriers = [];
  for (const e of els) {
    const t = e.tags || {};
    if (t.man_made === 'flagpole' && e.type === 'node') {
      const p = lonLatToReal(e.lon, e.lat);
      if (near(p)) flagpoles.push([Math.round(p[0]), Math.round(p[1])]);
      continue;
    }
    if ((t.leisure === 'bleachers' || t.amenity === 'stage') && e.type === 'way' && e.geometry?.length > 3) {
      const ring = e.geometry.map((p) => lonLatToReal(p.lon, p.lat));
      if (ring.some(near)) (t.amenity === 'stage' ? stages : seats).push(encode(simplifyRing(ring, 0.5)));
      continue;
    }
    if (t.highway === 'footway' && e.type === 'way' && e.geometry?.length > 1) {
      const line = e.geometry.map((p) => lonLatToReal(p.lon, p.lat));
      // (only the paths across the parks: a park's lawns, seen from the road)
      const mid = line[Math.floor(line.length / 2)];
      if (near(mid) && inPark(mid) && t.footway !== 'sidewalk' && t.footway !== 'crossing' && t.layer == null) paths.push(encode(rdp(line, 0.8)));
      continue;
    }
    if (BARRIER_KINDS.includes(t.barrier) && e.type === 'way' && e.geometry?.length > 1) {
      const line = e.geometry.map((p) => lonLatToReal(p.lon, p.lat));
      if (line.some(near)) barriers.push([BARRIER_KINDS.indexOf(t.barrier), ...encode(rdp(line, 0.5))]);
      continue;
    }
    // a building mapped as one outline (a way), or as a multipolygon (a
    // relation: its outer rings, from member ways joined end to end; a
    // courtyard, an inner ring, can't be seen from the street)
    const outlines = !t.building ? [] : e.type === 'way' ? (e.geometry?.length > 3 ? [e.geometry] : []) : e.type === 'relation' ? outerRings(e.members) : [];
    if (outlines.length) {
      const levels = t['building:levels'] != null ? parseFloat(t['building:levels']) : -1;
      // (a stadium's outline is its stands round an open ground, not a block)
      const under = t.location === 'underground' || parseFloat(t.layer) < 0 || levels === 0 || t.building === 'train_station' || t.building === 'stadium';
      if (under) continue;
      for (const geom of outlines) {
        const ring = geom.map((p) => lonLatToReal(p.lon, p.lat));
        if (!ring.some(near)) continue;
        const P = simplifyRing(ring, 0.6);
        if (P.length < 3) continue;
        const h = t.height != null ? Math.round(parseFloat(t.height) * 10) : -1;
        let kind = BUILDING_KINDS.indexOf(t.building);
        if (kind < 0) kind = t.amenity === 'place_of_worship' ? BUILDING_KINDS.indexOf('religious') : BUILDING_KINDS.length - 1;
        buildings.push([Number.isFinite(levels) ? levels : -1, Number.isFinite(h) ? h : -1, nameIdx(t.name || null), kind, ...encode(P)]);
      }
    } else if (t.amenity === 'fuel') {
      const p = at(e);
      if (p && near(p)) fuel.push([nameIdx(t.brand || t.name || null), Math.round(p[0]), Math.round(p[1])]);
    } else if (t.railway === 'subway_entrance' && e.type === 'node') {
      const p = at(e);
      const ref = parseInt(t.ref ?? (t.name || '').match(/(\d+)\s*$/)?.[1], 10);
      if (p && near(p)) entrances.push([Number.isFinite(ref) ? ref : -1, nameIdx((t.name || '').replace(/\s*(Metro\s*)?(Station\s*)?Gate.*$/i, '') || null), Math.round(p[0]), Math.round(p[1])]);
    } else if (t.natural === 'tree' && e.type === 'node') {
      const p = at(e);
      if (p && near(p)) trees.push([Math.round(p[0]), Math.round(p[1])]);
    }
  }
  return { buildingKinds: BUILDING_KINDS, buildings, fuel, entrances, trees, barrierKinds: BARRIER_KINDS, barriers, flagpoles, seats, stages, paths };
}

/**
 * A multipolygon's outer rings (lists of {lat, lon}, closed like a way's:
 * the last point is the first again): its outer member ways, joined where one ends at
 * another's end (a ring is often mapped in several pieces).
 */
function outerRings(members = []) {
  const key = (p) => `${p.lat},${p.lon}`;
  const parts = members.filter((m) => m.type === 'way' && m.role === 'outer' && m.geometry?.length > 1).map((m) => m.geometry.slice());
  const rings = [];
  while (parts.length) {
    let run = parts.shift();
    for (let joined = true; joined && key(run[0]) !== key(run[run.length - 1]); ) {
      joined = false;
      const end = key(run[run.length - 1]);
      for (let k = 0; k < parts.length; k++) {
        const q = parts[k];
        if (key(q[0]) === end) run = run.concat(q.slice(1));
        else if (key(q[q.length - 1]) === end) run = run.concat(q.slice(0, -1).reverse());
        else continue;
        parts.splice(k, 1);
        joined = true;
        break;
      }
    }
    // (an unclosed piece the map left broken: no ring to build)
    if (run.length > 3 && key(run[0]) === key(run[run.length - 1])) rings.push(run);
  }
  return rings;
}

function centroid(P) {
  let x = 0;
  let z = 0;
  for (const p of P) {
    x += p[0];
    z += p[1];
  }
  return [x / P.length, z / P.length];
}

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
      // (rdp collapses a closed way to a point or two: a detailed track's
      // circles are simplified as rings; other tracks keep what they had)
      const closed = run.length > 3 && run[0][0] === run[run.length - 1][0] && run[0][1] === run[run.length - 1][1];
      const P = closed && TRACK_DETAIL[layout.id] ? [...simplifyRing(run.slice(0, -1), cls >= 4 ? 1.5 : 1), simplifyRing(run.slice(0, -1), cls >= 4 ? 1.5 : 1)[0]] : rdp(run, cls >= 4 ? 1.5 : 2);
      // (a detailed track keeps the lanes' names too: CP's Middle Circle is one)
      roads.push([cls, flags, nameIdx(cls <= 3 || TRACK_DETAIL[layout.id] ? w.tags.name : null), ...encode(P)]);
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
  const parkRings = A.green.filter((w) => w.tags?.leisure === 'park' && w.nodes[0] === w.nodes[w.nodes.length - 1]).map((w) => w.pts);
  const detail = TRACK_DETAIL[layout.id] ? buildDetail(load(TRACK_DETAIL[layout.id], 'detail'), f, nameIdx, parkRings) : null;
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
    ...(detail || {}),
  };
  const json = JSON.stringify(out);
  writeFileSync(join(OUT, `${layout.id}.json`), json);
  if (detail) console.log(`  ${layout.id} detail: ${detail.buildings.length} buildings, ${detail.fuel.length} pumps, ${detail.entrances.length} metro entrances, ${detail.trees.length} trees, ${detail.barriers.length} walls and fences, ${detail.flagpoles.length} flagpoles, ${detail.seats.length} seating, ${detail.stages.length} stages, ${detail.paths.length} park paths`);
  console.log(`${layout.id}: ${roads.length} roads, ${rail.length} rail, ${stations.length} stations, ${green.length} green, ${pois.length} places, ${Object.keys(sights).length} sights, ${signals.length} signals — ${(json.length / 1024).toFixed(0)} KB`);
}
