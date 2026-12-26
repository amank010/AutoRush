// Download the OpenStreetMap extracts the race tracks are traced from.
//
//   node scripts/geo/fetch-osm.mjs [area] [layer]
//
// Writes scripts/geo/cache/<area>-<layer>.json (Overpass JSON, gitignored).
// Overpass often answers 504 when busy; each query is retried with a pause.
// Then run build-geo.mjs. Map data © OpenStreetMap contributors (ODbL).
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AREAS } from './areas.mjs';

const CACHE = join(dirname(fileURLToPath(import.meta.url)), 'cache');
// (overpass-api.de is often overloaded: 502/504; kumi.systems and openstreetmap.fr serve the same
// data: on 21 Dec 2026 only openstreetmap.fr answered, kumi.systems' database was down)
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

const LAYERS = {
  major: 'way["highway"~"^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link)$"];',
  minor: 'way["highway"~"^(residential|unclassified|living_street)$"];',
  rail: '(way["railway"~"^(subway|light_rail|monorail|rail)$"];node["railway"="station"];);',
  green: '(way["leisure"~"^(park|golf_course|garden|stadium)$"];way["landuse"~"^(grass|recreation_ground|forest|meadow)$"];way["natural"~"^(water|wood|scrub)$"];);',
  pois: '(nwr["shop"="mall"];nwr["amenity"="hospital"]["name"];nwr["tourism"="hotel"]["name"];nwr["amenity"="place_of_worship"]["name"];);',
  // the real traffic lights: at junctions, and the ones that stop the road for a pedestrian crossing
  signals: '(node["highway"="traffic_signals"];node["crossing"="traffic_signals"];);',
  // named monuments and big buildings, for placing landmarks (only fetched where an area asks for it)
  sights: '(nwr["historic"]["name"];nwr["tourism"~"^(attraction|museum|artwork)$"]["name"];way["building"]["name"];nwr["government"]["name"];nwr["office"="government"]["name"];);',
  // one neighbourhood in detail (only fetched where an area asks for it): every
  // building's outline (with its floors, where mapped), the petrol pumps, the
  // metro's street entrances, trees, compound walls, fences and hedges, and
  // what is in the parks (the flagpole, an amphitheatre's seats and stage, paths)
  detail: '(way["building"];relation["building"];nwr["amenity"="fuel"];node["railway"="subway_entrance"];node["natural"="tree"];way["barrier"~"^(wall|fence|hedge|retaining_wall)$"];node["man_made"="flagpole"];way["leisure"="bleachers"];way["amenity"="stage"];way["highway"~"^(footway|pedestrian)$"];node["highway"="bus_stop"];);',
  // the sea's edge (land on a coastline's left, water on its right), beaches,
  // breakwaters and piers
  coast: '(way["natural"~"^(coastline|beach)$"];way["man_made"~"^(breakwater|groyne|pier)$"];);',
  // what the shops and offices along a street are (only fetched where an area
  // asks for it): every shop, eatery, pub, bank, office and clinic with a name,
  // for the shop fronts on the buildings they are in
  // a mountain road's map (only where an area asks for it): its service roads
  // and tracks, the rivers and streams it crosses, the glaciers above it
  mountain: '(way["highway"~"^(service|track)$"];way["waterway"~"^(river|stream)$"];way["natural"~"^(glacier|scree|bare_rock)$"];)',
  places: '(nwr["shop"];nwr["amenity"~"^(pub|bar|biergarten|nightclub|restaurant|cafe|fast_food|ice_cream|bank|atm|pharmacy|clinic|doctors|dentist|hospital|cinema|theatre|school|college|post_office|police|fuel|bureau_de_change|marketplace|place_of_worship|community_centre|library|events_venue)$"];nwr["office"];nwr["craft"~"^(brewery|bakery|tailor)$"];nwr["tourism"~"^(hotel|guest_house|hostel|attraction|artwork)$"];nwr["leisure"~"^(fitness_centre|sports_centre)$"];);',
};
const AREA_LAYERS = { delhi: ['major', 'minor', 'rail', 'green', 'pois', 'signals', 'sights'], cp: ['detail'], mumbai: ['major', 'minor', 'rail', 'green', 'pois', 'signals', 'sights', 'coast', 'detail'], bengaluru: ['major', 'minor', 'rail', 'green', 'pois', 'signals', 'sights', 'detail', 'places'], manali: ['major', 'minor', 'green', 'mountain', 'detail'], bandung: ['major', 'minor', 'rail', 'green', 'pois', 'signals', 'sights', 'detail'], kolkata: ['major', 'minor', 'rail', 'green', 'pois', 'signals', 'sights', 'detail', 'places'], bangkok: ['major', 'minor', 'rail', 'green', 'pois', 'signals', 'sights', 'detail', 'places'] };
// (detail is `out geom;`, not `out geom tags;`: without the body a relation
// comes with no members, and a building mapped as a multipolygon, such as
// Statesman House, would have no outline)
const OUT = { pois: 'out center tags;', sights: 'out geom tags;', signals: 'out;', detail: 'out geom;', places: 'out center tags;', mountain: 'out geom;' };

async function fetchLayer(area, layer) {
  const bbox = AREAS[area].join(',');
  const query = `[out:json][timeout:180][bbox:${bbox}];${LAYERS[layer]}${OUT[layer] || 'out geom;'}`;
  for (let attempt = 1; attempt <= 8; attempt++) {
    // (a server can also hang without answering at all: give up on it after 4 minutes)
    const res = await fetch(ENDPOINTS[(attempt - 1) % ENDPOINTS.length], {
      method: 'POST',
      signal: AbortSignal.timeout(240000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'User-Agent': 'osm-track-builder/1.0' },
      body: 'data=' + encodeURIComponent(query),
    }).catch((e) => ({ ok: false, status: e.name, text: async () => '' }));
    const text = await res.text();
    if (res.ok && text.trimStart().startsWith('{')) return text;
    console.warn(`  ${area}-${layer}: HTTP ${res.status}, retrying (${attempt}/8)`);
    await new Promise((r) => setTimeout(r, 30000));
  }
  throw new Error(`Overpass kept failing for ${area}-${layer}`);
}

const [onlyArea, onlyLayer] = process.argv.slice(2);
mkdirSync(CACHE, { recursive: true });
for (const area of Object.keys(AREAS)) {
  if (onlyArea && area !== onlyArea) continue;
  for (const layer of AREA_LAYERS[area] || Object.keys(LAYERS).filter((l) => l !== 'sights' && l !== 'detail' && l !== 'places' && l !== 'coast' && l !== 'mountain')) {
    if (onlyLayer && layer !== onlyLayer) continue;
    const file = join(CACHE, `${area}-${layer}.json`);
    if (existsSync(file) && !onlyLayer) {
      console.log(`${area}-${layer}: cached`);
      continue;
    }
    console.log(`${area}-${layer}: fetching…`);
    writeFileSync(file, await fetchLayer(area, layer));
  }
}
