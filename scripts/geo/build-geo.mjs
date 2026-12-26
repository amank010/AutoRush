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
import { lonLatToReal, geoFrame, GEO_FRAMES } from '../../src/track/route.js';
import { Track } from '../../src/track/Track.js';
import { TRACKS } from '../../src/track/layouts/index.js';
import { AREAS as AREAS_BOX } from './areas.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, 'cache');
const OUT = join(HERE, '../../src/track/geo');

// which cached area each track is in, and how far round it the map reaches
// (game metres past the track and the city bounds)
const TRACK_AREA = { cyber: 'gurugram', nh48: 'gurugram', mahipalpur: 'mahipalpur', sansad: 'delhi', cp: 'delhi', kartavya: 'delhi', redfort: 'delhi', cpc: 'delhi', marine: 'mumbai', indiranagar: 'bengaluru', atal: 'manali', asiaafrika: 'bandung', parkstreet: 'kolkata', yaowarat: 'bangkok' };
// the real-metre frame each area's map is in (src/track/route.js)
const AREA_FRAME = { mumbai: GEO_FRAMES.mumbai, bengaluru: GEO_FRAMES.bengaluru, manali: GEO_FRAMES.manali, bandung: GEO_FRAMES.bandung, kolkata: GEO_FRAMES.kolkata, bangkok: GEO_FRAMES.bangkok };
const frameOf = (area) => AREA_FRAME[area] || GEO_FRAMES.north;
// tracks built from a neighbourhood in detail (fetch-osm's `detail` layer):
// every building's outline, the petrol pumps, the metro's entrances, trees
const TRACK_DETAIL = { cpc: 'cp', marine: 'mumbai', indiranagar: 'bengaluru', atal: 'manali', asiaafrika: 'bandung', parkstreet: 'kolkata', yaowarat: 'bangkok' };
const DETAIL_REACH = 560; // m from the lap's centre the detail goes out to
// (a long thin lap, Marine Drive: the detail runs this far either side of the
// lap itself instead; and the towers on the skyline, across the bay, further)
const DETAIL_BAND = { marine: 330, indiranagar: 300, atal: 600, asiaafrika: 360, parkstreet: 300, yaowarat: 170 };
// what the numbers in a track's file count: whole metres, or (Yaowarat, whose shophouses are 4 m
// wide) tenths of one; the file says so (`unit`), geoData.js reads it
const TRACK_UNIT = { yaowarat: 10 };
let UNIT = 1;
const U = (v) => Math.round(v * UNIT);
// (Yaowarat: outlines drawn from slanted aerial photographs stand up to 4 m into the road the map
// itself gives five lanes: cut back to the footpath's far edge, trimToRoad)
const TRACK_TRIM = { yaowarat: true };
const SKYLINE_REACH = { marine: 3300 };
const REACH = 320;

// road classes: 0 expressway, 1 arterial (trunk / primary), 2 secondary,
// 3 tertiary, 4 residential lanes
const ROAD_CLASS = {
  motorway: 0, motorway_link: 0, trunk: 1, trunk_link: 1, primary: 1, primary_link: 1,
  secondary: 2, secondary_link: 2, tertiary: 3, tertiary_link: 3, residential: 4, unclassified: 4, living_street: 4,
  // (only a mountain area fetches these: its service roads and tracks, fetch-osm's 'mountain' layer)
  service: 4, track: 4,
};
// (new lines go on the end: each track's file carries the list it was built with)
const LINES = ['yellow', 'rapid', 'airport', 'magenta', 'metro', 'rail', 'violet', 'blue', 'purple'];
const lineOf = (t) => {
  const n = `${t.name || ''} ${t.network || ''}`;
  if (/yellow/i.test(n)) return 'yellow';
  if (/rapid/i.test(n)) return 'rapid';
  if (/airport/i.test(n)) return 'airport';
  if (/magenta/i.test(n)) return 'magenta';
  if (/violet/i.test(n)) return 'violet';
  if (/blue/i.test(n)) return 'blue';
  // (Bengaluru's Namma Metro: Reach 1, Baiyappanahalli to MG Road, is the Purple Line)
  if (/namma metro|purple/i.test(n)) return 'purple';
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

/** Integer real metres (or tenths: UNIT), delta-encoded after the first point. */
function encode(P) {
  const out = [];
  let px = 0;
  let pz = 0;
  P.forEach(([x, z], i) => {
    const ix = U(x);
    const iz = U(z);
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
// a tree's species, where the map has it (Bengaluru's avenues: the game plants each as it is)
const TREE_KINDS = ['unknown', 'rain', 'tulip', 'palm', 'gulmohar', 'tabebuia', 'ficus', 'ashoka', 'mahogany', 'neem', 'jacaranda', 'copperpod', 'mango', 'bauhinia', 'eucalyptus', 'jamun', 'honge', 'silveroak', 'teak', 'jackfruit'];
const TREE_RE = [
  [/albizia saman|samanea|rain ?tree|trembesi|ki hujan/i, 'rain'], [/spathodea|tulip/i, 'tulip'], [/cocos|coconut|nucifera|roystonea|areca|palm|palem|kelapa|caryota|dypsis|phoenix/i, 'palm'],
  [/delonix|gul ?mohar|flame/i, 'gulmohar'], [/tabebuia|handroanthus|trumpet/i, 'tabebuia'], [/ficus|banyan|peepal|pipal|beringin/i, 'ficus'],
  [/polyalthia|saraca|ashoka/i, 'ashoka'], [/swietenia|mahogany|mahoni/i, 'mahogany'], [/azadirachta|neem/i, 'neem'], [/jacaranda/i, 'jacaranda'],
  [/peltophorum|copper ?pod/i, 'copperpod'], [/mangifera|mango/i, 'mango'], [/bauhinia/i, 'bauhinia'], [/eucalyptus/i, 'eucalyptus'],
  [/syzygium|jamun/i, 'jamun'], [/pongamia|millettia|honge|indian beech/i, 'honge'], [/grevillea|silver ?oak/i, 'silveroak'], [/tectona|teak/i, 'teak'], [/artocarpus|jack ?fruit/i, 'jackfruit'],
];
function treeKind(t) {
  const s = [t.species, t['species:en'], t.genus, t['genus:en'], t.taxon, t['taxon:en'], t.name].filter(Boolean).join(' ');
  for (const [re, k] of TREE_RE) if (re.test(s)) return TREE_KINDS.indexOf(k);
  return 0;
}
// what a shop or eatery is (the fronts the game puts on its building: a pub's, a café's, a bank's)
const PLACE_KINDS = ['pub', 'bar', 'cafe', 'restaurant', 'fast_food', 'sweets', 'clothes', 'shoes', 'jewellery', 'electronics', 'phones', 'optician', 'beauty', 'salon', 'bakery', 'grocery', 'furniture', 'bank', 'atm', 'pharmacy', 'clinic', 'hospital', 'office', 'fuel', 'hotel', 'gym', 'school', 'temple', 'church', 'mosque', 'books', 'sports', 'gifts', 'flowers', 'tailor', 'other'];
function placeKind(t) {
  const a = t.amenity;
  const s = t.shop;
  const pick = (k) => PLACE_KINDS.indexOf(k);
  if (a === 'pub' || a === 'biergarten' || t.craft === 'brewery' || t.microbrewery === 'yes') return pick('pub');
  if (a === 'bar' || a === 'nightclub') return pick('bar');
  if (a === 'cafe') return pick('cafe');
  if (a === 'restaurant') return pick('restaurant');
  if (a === 'fast_food') return pick('fast_food');
  if (a === 'ice_cream' || s === 'confectionery' || s === 'pastry') return pick('sweets');
  if (a === 'bank' || a === 'bureau_de_change') return pick('bank');
  if (a === 'atm') return pick('atm');
  if (a === 'pharmacy' || s === 'chemist') return pick('pharmacy');
  if (a === 'clinic' || a === 'doctors' || a === 'dentist') return pick('clinic');
  if (a === 'hospital') return pick('hospital');
  if (a === 'fuel') return pick('fuel');
  if (a === 'school' || a === 'college') return pick('school');
  if (a === 'place_of_worship') return pick(t.religion === 'christian' ? 'church' : t.religion === 'muslim' ? 'mosque' : 'temple');
  if (t.tourism === 'hotel' || t.tourism === 'guest_house' || t.tourism === 'hostel') return pick('hotel');
  if (t.leisure === 'fitness_centre' || t.leisure === 'sports_centre') return pick('gym');
  if (t.office) return pick('office');
  if (t.craft === 'tailor' || s === 'tailor') return pick('tailor');
  if (t.craft === 'bakery' || s === 'bakery') return pick('bakery');
  if (!s) return a ? pick('other') : -1;
  if (/^(clothes|boutique|fashion|fabric|bag|leather|baby_goods)$/.test(s)) return pick('clothes');
  if (s === 'shoes') return pick('shoes');
  if (s === 'jewelry' || s === 'jewellery' || s === 'watches') return pick('jewellery');
  if (/^(electronics|computer|appliance|hifi)$/.test(s)) return pick('electronics');
  if (s === 'mobile_phone') return pick('phones');
  if (s === 'optician') return pick('optician');
  if (s === 'cosmetics' || s === 'perfumery' || s === 'beauty') return pick('beauty');
  if (s === 'hairdresser') return pick('salon');
  if (/^(supermarket|convenience|greengrocer|butcher|dairy|deli|grocery|wine|alcohol|beverages)$/.test(s)) return pick('grocery');
  if (/^(furniture|interior_decoration|houseware|kitchen|bed|lighting|doityourself|hardware|paint)$/.test(s)) return pick('furniture');
  if (s === 'books' || s === 'stationery') return pick('books');
  if (s === 'sports' || s === 'bicycle' || s === 'outdoor') return pick('sports');
  if (s === 'gift' || s === 'toys' || s === 'art' || s === 'variety_store') return pick('gifts');
  if (s === 'florist') return pick('flowers');
  return pick('other');
}
// building kinds, in the order the game reads them (geoData.js)
const BUILDING_KINDS = ['yes', 'commercial', 'retail', 'office', 'roof', 'public', 'religious', 'mosque', 'temple', 'hotel', 'apartments', 'residential', 'government', 'civic', 'train_station', 'shed', 'toilets', 'other'];
/**
 * A neighbourhood in detail (around the lap's centre, out to DETAIL_REACH):
 *   buildings [[levels (-1 unknown), height dm (-1), name, kind, ...ring]],
 *   fuel [[brand name, x, z]], entrances [[ref (-1), station name, x, z]],
 *   trees [[x, z]] (real metres). Underground outlines (a metro station's
 *   concourse under a park) are left out: nothing of them stands in the street.
 */
function buildDetail(els, f, nameIdx, parkRings = [], { R = lonLatToReal, lap = null, band = 0, skyline = 0, venues: keepVenues = false, species = false, placeEls = null, shape = null, alleys: keepAlleys = false } = {}) {
  const lonLatToReal = R; // (this area's frame)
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
  // near the lap: round its centre, or (a long lap) along its whole length
  const lapDist = lap ? distanceTo(lap) : null;
  const near = lap ? (p) => lapDist(p) < band : ([x, z]) => Math.hypot(x - cx, z - cz) < DETAIL_REACH;
  const walks = [];
  const alleys = [];
  const busStops = [];
  // (a track that builds them: stadiums' stands and stations' halls, kept apart from the blocks)
  const venues = [];
  const at = (e) => (e.type === 'node' ? lonLatToReal(e.lon, e.lat) : e.geometry?.length ? centroid(e.geometry.map((p) => lonLatToReal(p.lon, p.lat))) : e.bounds ? lonLatToReal((e.bounds.minlon + e.bounds.maxlon) / 2, (e.bounds.minlat + e.bounds.maxlat) / 2) : null);
  const buildings = [];
  const fuel = [];
  const entrances = [];
  const trees = [];
  const treeKinds = [];
  const barriers = [];
  for (const e of els) {
    const t = e.tags || {};
    if (t.man_made === 'flagpole' && e.type === 'node') {
      const p = lonLatToReal(e.lon, e.lat);
      if (near(p)) flagpoles.push([U(p[0]), U(p[1])]);
      continue;
    }
    if ((t.leisure === 'bleachers' || t.amenity === 'stage') && e.type === 'way' && e.geometry?.length > 3) {
      const ring = e.geometry.map((p) => lonLatToReal(p.lon, p.lat));
      if (ring.some(near)) (t.amenity === 'stage' ? stages : seats).push(encode(simplifyRing(ring, 0.5)));
      continue;
    }
    // a sea front's promenade (Marine Drive's): its line, wherever it runs near the lap
    if ((t.highway === 'pedestrian' || t.highway === 'footway') && e.type === 'way' && e.geometry?.length > 1 && /promenade|sea face/i.test(t.name || '')) {
      const line = e.geometry.map((p) => lonLatToReal(p.lon, p.lat));
      if (line.some(near)) walks.push([nameIdx(t.name), ...encode(rdp(line, 0.8))]);
      continue;
    }
    if (t.highway === 'bus_stop' && e.type === 'node') {
      const p = lonLatToReal(e.lon, e.lat);
      if (near(p)) busStops.push([nameIdx(t.name || null), U(p[0]), U(p[1])]);
      continue;
    }
    // (a track that builds them: the walked lanes between its houses, not the footpaths along its streets)
    if (keepAlleys && /^(footway|pedestrian|path)$/.test(t.highway) && e.type === 'way' && e.geometry?.length > 1) {
      const line = e.geometry.map((p) => lonLatToReal(p.lon, p.lat));
      if (line.some(near) && t.footway !== 'sidewalk' && t.footway !== 'crossing' && !(parseFloat(t.layer) < 0) && t.indoor !== 'yes') alleys.push([nameIdx(t['name:en'] || t.name || null), ...encode(rdp(line, 0.4))]);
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
      if (under && keepVenues && (t.building === 'train_station' || t.building === 'stadium') && t.location !== 'underground' && !(parseFloat(t.layer) < 0)) {
        for (const geom of outlines) {
          const ring = geom.map((p) => lonLatToReal(p.lon, p.lat));
          if (!ring.some(near)) continue;
          const P = simplifyRing(ring, 0.6);
          if (P.length >= 3) venues.push([t.building === 'train_station' ? 1 : 0, Number.isFinite(levels) ? levels : -1, nameIdx(t.name || null), ...encode(P)]);
        }
        continue;
      }
      if (under) continue;
      for (const geom of outlines) {
        const ring = geom.map((p) => lonLatToReal(p.lon, p.lat));
        // (a tower on the skyline, across the water: kept from much further off)
        const tall = skyline && (levels >= 12 || parseFloat(t.height) >= 40) && lapDist(ring[0]) < skyline;
        if (!tall && !ring.some(near)) continue;
        const P = shape ? shape(ring) : simplifyRing(ring, 0.6);
        if (!P || P.length < 3) continue;
        const h = t.height != null ? Math.round(parseFloat(t.height) * 10) : -1;
        let kind = BUILDING_KINDS.indexOf(t.building);
        if (kind < 0) kind = t.amenity === 'place_of_worship' ? BUILDING_KINDS.indexOf('religious') : BUILDING_KINDS.length - 1;
        buildings.push([Number.isFinite(levels) ? levels : -1, Number.isFinite(h) ? h : -1, nameIdx(t.name || null), kind, ...encode(P)]);
      }
    } else if (t.amenity === 'fuel') {
      const p = at(e);
      if (p && near(p)) fuel.push([nameIdx(t.brand || t.name || null), U(p[0]), U(p[1])]);
    } else if (t.railway === 'subway_entrance' && e.type === 'node') {
      const p = at(e);
      const ref = parseInt(t.ref ?? (t.name || '').match(/(\d+)\s*$/)?.[1], 10);
      if (p && near(p)) entrances.push([Number.isFinite(ref) ? ref : -1, nameIdx((t.name || '').replace(/\s*(Metro\s*)?(Station\s*)?Gate.*$/i, '') || null), U(p[0]), U(p[1])]);
    } else if (t.natural === 'tree' && e.type === 'node') {
      const p = at(e);
      if (p && near(p)) {
        trees.push([U(p[0]), U(p[1])]);
        if (species) treeKinds.push(treeKind(t));
      }
    }
  }
  // what each shop, eatery, office along the streets is (a track that builds their fronts)
  const places = [];
  for (const e of placeEls || []) {
    const t = e.tags || {};
    const p = e.center ? lonLatToReal(e.center.lon, e.center.lat) : e.lon != null ? lonLatToReal(e.lon, e.lat) : null;
    if (!p || !near(p)) continue;
    const k = placeKind(t);
    if (k < 0) continue;
    places.push([k, nameIdx(t.name || t.brand || null), U(p[0]), U(p[1]), t['building:levels'] ? parseInt(t['building:levels'], 10) || -1 : -1]);
  }
  return { buildingKinds: BUILDING_KINDS, buildings, fuel, entrances, trees, barrierKinds: BARRIER_KINDS, barriers, flagpoles, seats, stages, paths, ...(lap && { walks, busStops }), ...(keepVenues && { venues }), ...(species && { treeSpecies: TREE_KINDS, treeKinds }), ...(placeEls && { placeKinds: PLACE_KINDS, places }), ...(keepAlleys && { alleys }) };
}

/**
 * An outline cut back off the lap's road (real metres): any of it nearer the carriageway than the
 * footpath's far edge moves out to that edge, along the road's own normal; what is left keeps its
 * shape. Null where next to nothing is left (or it stood across the road).
 */
function trimToRoad(track, f) {
  const cell = 12;
  const grid = new Map();
  for (let i = 0; i < track.N; i++) {
    const [x, z] = f.toReal(track.x[i], track.z[i]);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      const k = Math.floor(x / cell) + a + ',' + (Math.floor(z / cell) + b);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    }
  }
  // the nearest sample; its signed side; how far the point is off the centre line
  const at = (x, z) => {
    let best = null;
    let bd = 30 * 30;
    for (const i of grid.get(Math.floor(x / cell) + ',' + Math.floor(z / cell)) || []) {
      const [cx, cz] = f.toReal(track.x[i], track.z[i]);
      const d = (x - cx) ** 2 + (z - cz) ** 2;
      if (d < bd) [bd, best] = [d, i];
    }
    if (best === null) return null;
    const [cx, cz] = f.toReal(track.x[best], track.z[best]);
    return { i: best, d: (x - cx) * -track.tz[best] + (z - cz) * track.tx[best], cx, cz };
  };
  const keep = (i) => track.hwAt(i) + 0.35 + track.walks[i % track.N];
  return (ring) => {
    const P = simplifyRing(ring, 0.25);
    const far = P.map(([x, z]) => at(x, z)).map((q) => !q || Math.abs(q.d) >= keep(q.i));
    if (P.length < 3) return null;
    let cut = far.includes(false);
    // (its side of the road: most of its points')
    let side = 0;
    for (const [x, z] of P) side += Math.sign(at(x, z)?.d || 0);
    side = Math.sign(side) || 1;
    const out = [];
    for (let k = 0; k < P.length; k++) {
      const a = P[k];
      const b = P[(k + 1) % P.length];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
      for (let j = 0; j < n; j++) {
        const x = a[0] + ((b[0] - a[0]) * j) / n;
        const z = a[1] + ((b[1] - a[1]) * j) / n;
        const q = at(x, z);
        if (q && q.d * side < keep(q.i)) {
          cut = true;
          const L = keep(q.i) * side;
          out.push([q.cx - track.tz[q.i] * L, q.cz + track.tx[q.i] * L]);
        } else out.push([x, z]);
      }
    }
    if (!cut) return P;
    const R = simplifyRing(out, 0.15);
    let A = 0;
    let A0 = 0;
    for (let k = 0; k < R.length; k++) A += R[k][0] * R[(k + 1) % R.length][1] - R[(k + 1) % R.length][0] * R[k][1];
    for (let k = 0; k < P.length; k++) A0 += P[k][0] * P[(k + 1) % P.length][1] - P[(k + 1) % P.length][0] * P[k][1];
    if (A * A0 <= 0 || Math.abs(A) / 2 < 14) return null;
    return R;
  };
}

/** Distance from a point to a polyline (flat [x, z] pairs, closed), through a coarse grid of its segments. */
function distanceTo(P) {
  const CELL = 100;
  const grid = new Map();
  const segs = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i];
    const b = P[(i + 1) % P.length];
    segs.push([a, b]);
    const x0 = Math.floor(Math.min(a[0], b[0]) / CELL);
    const x1 = Math.floor(Math.max(a[0], b[0]) / CELL);
    const z0 = Math.floor(Math.min(a[1], b[1]) / CELL);
    const z1 = Math.floor(Math.max(a[1], b[1]) / CELL);
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
      const k = gx + ',' + gz;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(segs.length - 1);
    }
  }
  const seg = ([px, pz], [[ax, az], [bx, bz]]) => {
    const dx = bx - ax;
    const dz = bz - az;
    const L2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2));
    return Math.hypot(px - ax - t * dx, pz - az - t * dz);
  };
  return (p) => {
    const gx = Math.floor(p[0] / CELL);
    const gz = Math.floor(p[1] / CELL);
    let best = Infinity;
    // (rings of cells outward until one beats everything further off)
    for (let r = 0; r < 60; r++) {
      for (let x = gx - r; x <= gx + r; x++) for (let z = gz - r; z <= gz + r; z++) {
        if (Math.max(Math.abs(x - gx), Math.abs(z - gz)) !== r) continue;
        for (const k of grid.get(x + ',' + z) || []) best = Math.min(best, seg(p, segs[k]));
      }
      if (best < r * CELL) break;
    }
    return best;
  };
}

/**
 * The sea inside the box, from the map's coastline (land on its left, water
 * on its right as it runs): every run of coast across the box, closed round
 * the box's edge the way the water lies, into rings of open water (real
 * metres, x east, z south). Islands (a closed coastline inside the box) are
 * left out: nothing here has one big enough to see.
 */
function seaRings(coastWays, box) {
  // work north-up (y = -z): a rectangle walked clockwise from its north-west corner
  const [x0, y0, x1, y1] = [box[0], -box[3], box[2], -box[1]];
  const W = x1 - x0;
  const H = y1 - y0;
  const P = 2 * (W + H);
  const perim = ([x, y]) => {
    const e = 1e-6;
    if (Math.abs(y - y1) < e) return x - x0; // north edge, west to east
    if (Math.abs(x - x1) < e) return W + (y1 - y); // east edge, north to south
    if (Math.abs(y - y0) < e) return W + H + (x1 - x); // south edge, east to west
    return 2 * W + H + (y - y0); // west edge, south to north
  };
  const corner = (t) => (t < W ? [x0 + t, y1] : t < W + H ? [x1, y1 - (t - W)] : t < 2 * W + H ? [x1 - (t - W - H), y0] : [x0, y0 + (t - 2 * W - H)]);
  const inside = ([x, y]) => x > x0 && x < x1 && y > y0 && y < y1;
  // where a segment from a (inside) to b (outside), or the reverse, crosses the box's edge
  const crossing = (a, b) => {
    let best = null;
    let bt = Infinity;
    const tryT = (t) => {
      if (t < 0 || t > 1) return;
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (p[0] < x0 - 1e-6 || p[0] > x1 + 1e-6 || p[1] < y0 - 1e-6 || p[1] > y1 + 1e-6) return;
      const d = inside(a) ? t : 1 - t; // (from the inside point)
      if (d < bt) [bt, best] = [d, p];
    };
    for (const [X, i] of [[x0, 0], [x1, 0], [y0, 1], [y1, 1]]) if (b[i] !== a[i]) tryT((X - a[i]) / (b[i] - a[i]));
    if (best) {
      best[0] = Math.min(x1, Math.max(x0, best[0]));
      best[1] = Math.min(y1, Math.max(y0, best[1]));
      // snap onto the edge it is on
      const dx0 = Math.abs(best[0] - x0);
      const dx1 = Math.abs(best[0] - x1);
      const dy0 = Math.abs(best[1] - y0);
      const dy1 = Math.abs(best[1] - y1);
      const m = Math.min(dx0, dx1, dy0, dy1);
      if (m === dx0) best[0] = x0;
      else if (m === dx1) best[0] = x1;
      else if (m === dy0) best[1] = y0;
      else best[1] = y1;
    }
    return best;
  };
  // chain the ways end to end (the map draws the coast in pieces, all one way round)
  const key = (p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
  const pieces = coastWays.map((w) => w.map(([x, z]) => [x, -z]));
  const byStart = new Map(pieces.map((w, i) => [key(w[0]), i]));
  const used = new Set();
  const chains = [];
  for (let i = 0; i < pieces.length; i++) {
    if (used.has(i)) continue;
    // go back to the start of this chain
    let s0 = i;
    const seen = new Set([s0]);
    for (;;) {
      const prev = pieces.findIndex((w, k) => !seen.has(k) && !used.has(k) && key(w[w.length - 1]) === key(pieces[s0][0]));
      if (prev < 0) break;
      s0 = prev;
      seen.add(prev);
    }
    let chain = pieces[s0].slice();
    used.add(s0);
    for (;;) {
      const next = byStart.get(key(chain[chain.length - 1]));
      if (next === undefined || used.has(next)) break;
      chain = chain.concat(pieces[next].slice(1));
      used.add(next);
    }
    chains.push(chain);
  }
  // runs across the box: [entry, ...points inside..., exit]
  const runs = [];
  for (const c of chains) {
    let cur = inside(c[0]) ? [c[0]] : null;
    for (let k = 1; k < c.length; k++) {
      const a = c[k - 1];
      const b = c[k];
      if (inside(a) && inside(b)) cur?.push(b);
      else if (inside(a) && !inside(b)) {
        const q = crossing(a, b);
        if (cur && q) {
          cur.push(q);
          runs.push(cur);
        }
        cur = null;
      } else if (!inside(a) && inside(b)) {
        const q = crossing(a, b);
        cur = q ? [q, b] : null;
      } else {
        // a segment passing through the box without a point in it: rare at this scale, skipped
      }
    }
    // (a chain starting or ending inside the box can't be closed: dropped)
  }
  const rings = [];
  const open = runs.filter((r) => r.length > 1 && !inside(r[0]) && !inside(r[r.length - 1]));
  const done = new Set();
  for (let r0 = 0; r0 < open.length; r0++) {
    if (done.has(r0)) continue;
    const ring = [];
    let r = r0;
    for (let guard = 0; guard < open.length + 1; guard++) {
      done.add(r);
      ring.push(...open[r]);
      // along the edge, clockwise (the water side), to the next run's entry
      const tX = perim(open[r][open[r].length - 1]);
      let next = -1;
      let gap = Infinity;
      for (let k = 0; k < open.length; k++) {
        const g = (perim(open[k][0]) - tX + P) % P;
        if (g < gap && (k === r0 || !done.has(k))) [gap, next] = [g, k];
      }
      if (next < 0) break;
      // the box's corners passed on the way
      for (const tc of [0, W, W + H, 2 * W + H]) {
        const g = (tc - tX + P) % P;
        if (g > 0 && g < gap) ring.push([g, corner(tc)]);
      }
      // (sort just the corners we added by their distance round)
      const tail = ring.splice(ring.length - ring.filter((p) => p.length === 2 && Array.isArray(p[1])).length);
      tail.sort((a, b) => a[0] - b[0]);
      for (const [, p] of tail) ring.push(p);
      if (next === r0) break;
      r = next;
    }
    if (ring.length > 3) rings.push(ring.map(([x, y]) => [x, -y]));
  }
  return rings;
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
const lonLatToRealIn = lonLatToReal;
/**
 * A map moved in part (layout.geo.shift, the Atal Tunnel's: the north side
 * brought south by what the game takes out of the tunnel): a point this side
 * of the seam stays put, one the far side moves by `by`, and one inside the
 * stretch taken out goes far off the map (nothing of it is kept).
 */
const AREA_SHIFT = { manali: TRACKS.find((t) => t.id === 'atal')?.geo.shift };
function shifter(shift) {
  if (!shift) return (p) => p;
  const { from, axis, at, by } = shift;
  const real = Math.hypot(by[0], by[1]) + at * 2; // the tunnel's real length
  // (each point says which side it was on, `side`: 0 this side, 1 the far side, -1 taken out)
  const mark = (p, side) => ((p.side = side), p);
  return ([x, z]) => {
    const a = (x - from[0]) * axis[0] + (z - from[1]) * axis[1];
    if (a <= at) return mark([x, z], 0);
    if (a >= real - at) return mark([x - by[0], z - by[1]], 1);
    return mark([1e7, 1e7], -1);
  };
}
/**
 * A way across a moved map's seam: cut where it goes into the stretch taken
 * out or jumps across it (two points on either side, now brought together),
 * each piece a way of its own; a closed one (an area) touching it is dropped.
 */
function splitAtSeam(w) {
  if (!w.pts.some((p) => p.side !== undefined)) return [w];
  const closed = w.pts.length > 3 && w.pts[0][0] === w.pts[w.pts.length - 1][0] && w.pts[0][1] === w.pts[w.pts.length - 1][1];
  const sides = new Set(w.pts.map((p) => p.side));
  if (sides.size === 1 && !sides.has(-1)) return [w];
  if (closed) {
    // (an area across it, a forest over the mountain: the part on its larger side, closed straight across the cut)
    const n0 = w.pts.filter((p) => p.side === 0).length;
    const n1 = w.pts.filter((p) => p.side === 1).length;
    const keep = n0 >= n1 ? 0 : 1;
    const ring = w.pts.filter((p) => p.side === keep);
    if (ring.length < 3) return [];
    return [{ ...w, pts: [...ring, ring[0]] }];
  }
  const out = [];
  let run = [];
  for (const p of w.pts) {
    if (p.side === -1 || (run.length && run[run.length - 1].side !== p.side)) {
      if (run.length > 1) out.push({ ...w, pts: run });
      run = p.side === -1 ? [] : [p];
      continue;
    }
    run.push(p);
  }
  if (run.length > 1) out.push({ ...w, pts: run });
  return out;
}
function area(name) {
  if (areaCache[name]) return areaCache[name];
  const frame = frameOf(name);
  const move = shifter(AREA_SHIFT[name]);
  const lonLatToReal = (lon, lat) => move(lonLatToRealIn(lon, lat, frame));
  const ways = (els) => els.filter((e) => e.type === 'way' && e.geometry).flatMap((e) => splitAtSeam({ ...e, pts: e.geometry.map((p) => lonLatToReal(p.lon, p.lat)) }));
  const rail = load(name, 'rail');
  // (a mountain area: its service roads and tracks, rivers and streams, glaciers)
  const mountain = ways(load(name, 'mountain'));
  const a = {
    roads: [...ways(load(name, 'major')), ...ways(load(name, 'minor')), ...mountain.filter((w) => w.tags?.highway)],
    rivers: mountain.filter((w) => w.tags?.waterway),
    rail: ways(rail),
    stations: rail.filter((e) => e.type === 'node' && e.tags?.name).map((e) => ({ name: e.tags.name, p: lonLatToReal(e.lon, e.lat) })),
    green: ways(load(name, 'green')),
    sights: load(name, 'sights').filter((e) => e.tags?.name && e.type !== 'node'),
    pois: load(name, 'pois').map((e) => ({ tags: e.tags || {}, p: e.center ? lonLatToReal(e.center.lon, e.center.lat) : e.lon ? lonLatToReal(e.lon, e.lat) : null })).filter((e) => e.p),
    signals: load(name, 'signals').map((e) => lonLatToReal(e.lon, e.lat)),
    coast: ways(load(name, 'coast')),
    R: lonLatToReal,
  };
  const rapid = a.rail.filter((w) => lineOf(w.tags) === 'rapid');
  a.rapidPath = rapid.length ? routeRail(rapid, RAPID_VIA) : null;
  return (areaCache[name] = a);
}

// (node scripts/geo/build-geo.mjs atal: only those tracks' files)
const ONLY = process.argv.slice(2);
for (const layout of TRACKS.filter((t) => !ONLY.length || ONLY.includes(t.id))) {
  UNIT = TRACK_UNIT[layout.id] || 1;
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
      const P = closed && TRACK_DETAIL[layout.id] ? [...simplifyRing(run.slice(0, -1), cls >= 4 ? 1.5 : 1), simplifyRing(run.slice(0, -1), cls >= 4 ? 1.5 : 1)[0]] : rdp(run, UNIT > 1 ? 0.4 : cls >= 4 ? 1.5 : 2);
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
    stations.push([st.name.replace(/ (Metro )?Station$/i, '').replace(/ RMRG$/, ''), best, U(st.p[0]), U(st.p[1])]);
  }
  const green = [];
  for (const w of A.green) {
    const t = w.tags || {};
    if (w.nodes[0] !== w.nodes[w.nodes.length - 1] || !w.pts.some(inBox)) continue;
    // (a mountain area's woods and forests are their own kind: everywhere else they stay parks, as they were)
    const kind = t.natural === 'water' ? 1 : t.leisure === 'golf_course' ? 2 : TRACK_AREA[layout.id] === 'manali' && (t.landuse === 'forest' || t.natural === 'wood') ? 3 : 0;
    const P = simplifyRing(w.pts, UNIT > 1 && kind === 1 ? 0.4 : 3);
    if (P.length >= 3) green.push([kind, ...encode(P)]);
  }
  const POI = ['mall', 'hotel', 'hospital', 'temple'];
  const pois = [];
  for (const { tags, p } of A.pois) {
    if (!inBox(p)) continue;
    const kind = tags.shop === 'mall' ? 0 : tags.tourism === 'hotel' ? 1 : tags.amenity === 'hospital' ? 2 : tags.religion === 'hindu' ? 3 : -1;
    if (kind >= 0) pois.push([kind, U(p[0]), U(p[1])]);
  }
  // monument outlines (outer ring of a relation, or the way itself)
  const sights = {};
  for (const [key, re] of Object.entries(SIGHTS)) {
    const e = A.sights.find((x) => re.test(x.tags.name));
    if (!e) continue;
    let ring = e.geometry?.filter(Boolean);
    if (!ring && e.members) ring = e.members.filter((mb) => mb.role === 'outer' && mb.geometry).sort((a, b) => b.geometry.length - a.geometry.length)[0]?.geometry;
    if (!ring || ring.length < 3) continue;
    const P = ring.map((p) => A.R(p.lon, p.lat));
    if (!P.some(inBox)) continue;
    sights[key] = encode(simplifyRing(P, 1.5));
  }
  const signals = A.signals.filter(inBox).map(([x, z]) => [U(x), U(z)]);
  const metro = {};
  if (A.rapidPath) {
    const runs = clip(A.rapidPath, box);
    if (runs.length) metro.rapid = runs.sort((a, b) => b.length - a.length)[0].map(([x, z]) => [U(x), U(z)]);
  }
  const parkRings = A.green.filter((w) => w.tags?.leisure === 'park' && w.nodes[0] === w.nodes[w.nodes.length - 1]).map((w) => w.pts);
  // the lap in real metres (a long lap's detail follows it)
  const lap = [];
  for (let i = 0; i < track.N; i += 4) lap.push(f.toReal(track.x[i], track.z[i]));
  const band = DETAIL_BAND[layout.id];
  // (Indiranagar: each tree's species, and what every shop and eatery is, for their fronts)
  const blr = layout.id === 'indiranagar';
  const detail = TRACK_DETAIL[layout.id] ? buildDetail(load(TRACK_DETAIL[layout.id], 'detail'), f, nameIdx, parkRings, { R: A.R, lap: band ? lap : null, band, skyline: SKYLINE_REACH[layout.id] || 0, venues: layout.id === 'marine' || blr, species: blr, placeEls: blr || layout.id === 'yaowarat' ? load(TRACK_DETAIL[layout.id], 'places') : null, shape: TRACK_TRIM[layout.id] ? trimToRoad(track, f) : null, alleys: layout.id === 'yaowarat' }) : null;
  // the sea: open water inside the whole area's map (it reaches the horizon), beaches, piers
  let coast = null;
  if (A.coast.length) {
    const coastline = A.coast.filter((w) => w.tags?.natural === 'coastline').map((w) => w.pts);
    const [S, Wl, Nl, E] = AREAS_BOX[TRACK_AREA[layout.id]];
    const [ax0, az0] = A.R(Wl, Nl);
    const [ax1, az1] = A.R(E, S);
    // (a closed ring: simplified as one, rdp would collapse it)
    const sea = seaRings(coastline, [ax0, az0, ax1, az1]).map((r) => encode(simplifyRing(r, 1.2))).filter((r) => r.length >= 6);
    const beaches = A.coast.filter((w) => w.tags?.natural === 'beach' && w.pts.length > 3 && w.pts.some(inBox)).map((w) => encode(simplifyRing(w.pts.slice(0, -1), 1.5)));
    const piers = A.coast.filter((w) => w.tags?.man_made && w.pts.some(inBox)).map((w) => [w.tags.man_made === 'breakwater' ? 1 : 0, ...encode(rdp(w.pts, 1))]);
    coast = { sea, beaches, piers, seaBox: [Math.round(ax0), Math.round(az0), Math.round(ax1), Math.round(az1)] };
  }
  // rivers and streams (a mountain area's): [0 river | 1 stream, ...points]
  const rivers = [];
  for (const w of A.rivers || []) for (const run of clip(w.pts, box)) rivers.push([w.tags.waterway === 'river' ? 0 : 1, ...encode(rdp(run, 2))]);
  const out = {
    attribution: '© OpenStreetMap contributors (ODbL)',
    ...(UNIT > 1 && { unit: UNIT }), // (its numbers are tenths of a metre: geoData.js)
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
    ...(coast || {}),
    ...(rivers.length ? { rivers } : {}),
  };
  const json = JSON.stringify(out);
  writeFileSync(join(OUT, `${layout.id}.json`), json);
  if (detail) console.log(`  ${layout.id} detail: ${detail.buildings.length} buildings, ${detail.fuel.length} pumps, ${detail.entrances.length} metro entrances, ${detail.trees.length} trees, ${detail.barriers.length} walls and fences, ${detail.flagpoles.length} flagpoles, ${detail.seats.length} seating, ${detail.stages.length} stages, ${detail.paths.length} park paths`);
  if (coast) console.log(`  ${layout.id} coast: ${coast.sea.length} sea rings, ${coast.beaches.length} beaches, ${coast.piers.length} piers; ${detail?.walks?.length ?? 0} promenades, ${detail?.busStops?.length ?? 0} bus stops`);
  console.log(`${layout.id}: ${roads.length} roads, ${rail.length} rail, ${stations.length} stations, ${green.length} green, ${pois.length} places, ${Object.keys(sights).length} sights, ${signals.length} signals — ${(json.length / 1024).toFixed(0)} KB`);
}
