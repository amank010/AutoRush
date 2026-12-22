import { realRoute } from '../route.js';

// Park Street, Kolkata, at its real size (1:1), traced from OpenStreetMap: the
// Christmas event's track (race/christmas.js, Jingle Rush), raced at night under
// the lights the street puts up every December, off the home's city list as Doom
// City is (layout.event), and put away again when the event ends.
//
// The lap, 2.85 km, every corner a right turn: east down Park Street from
// Chowringhee, past the Asiatic Society on the corner, the old restaurants and
// the bakery, the hotel and the bookshop, under the canopy of lights; right at
// Camac Street, past Allen Park and its Christmas fair, south to Shakespeare
// Sarani; right along it, west, past the hospital and the offices to Chowringhee
// (Jawaharlal Nehru Road); right again, north up Chowringhee past the Tata
// Centre and the mansions with the Maidan beyond them, and right into Park Street.
// (Camac Street, Shakespeare Sarani and Chowringhee are Kolkata's tidal one-ways:
// the map has them 'alternating', the way the lap runs one of their hours.)
//
// Widths from the map's lanes: Park Street six lanes, about 17 m kerb to kerb;
// Camac Street four, Shakespeare Sarani three, Chowringhee's northbound four.
// Black asphalt with its lane lines, the footpaths broad.

const geo = { origin: [-405, -140], scale: 1, frame: 'kolkata' }; // (the lap's middle)

// real metres, Kolkata's frame (route.js GEO_FRAMES): x east, z south
const waypoints = [
  // Park Street, eastbound from Chowringhee (the corner: the lap's last turn)
  [-516.6, -697, { mark: 'parkSt', r: 15 }],
  [-484.1, -673.3],
  [-440.3, -639.2, { mark: 'asiatic' }],
  // the start: past the Asiatic Society, the grid back towards the corner
  [-395.4, -591, { mark: 'start' }],
  [-344.5, -536.2, { mark: 'hotel' }],
  [-318.9, -508.7],
  [-293.8, -481.7],
  [-269.6, -456.6],
  [-237.2, -422, { mark: 'bakery' }],
  [-211.5, -390.6],
  [-203.2, -380.3],
  [-155.6, -317.3],
  [-130.9, -284.9],
  [-108.8, -257.7],
  // Camac Street: right, south
  [-87.3, -230.1, { mark: 'camac', r: 16 }],
  [-92.1, -189.1],
  // (Allen Park on the left: the Christmas fair)
  [-112, -104.6, { mark: 'allen' }],
  [-126.1, -47.7],
  [-136, -7.9],
  [-147.2, 41.6],
  [-162.9, 104.2],
  [-170.6, 136.9],
  [-184.1, 189.9],
  [-193.3, 227.3],
  [-207.6, 280.4],
  [-212.1, 300.1],
  // Shakespeare Sarani: right, west
  [-244, 415.7, { mark: 'shakes', r: 16 }],
  [-348.2, 400.7],
  [-402.9, 390.7],
  [-432.3, 386.4],
  [-531.3, 373.2],
  [-606, 362.1],
  [-620.4, 359.9],
  // Chowringhee: right, north
  [-722.8, 344.8, { mark: 'jln', r: 14 }],
  [-725.7, 328.9],
  [-695.8, 148.2],
  [-688.8, 111.2, { mark: 'tata' }],
  [-679.2, 56.3],
  [-646.4, -72],
  [-622.7, -175],
  [-612.2, -227.1],
  [-597.6, -301.6],
  [-572.6, -452.3],
  [-556.9, -517],
  [-545.6, -563.7],
  [-529.7, -629.2],
  [-520.4, -667.5],
];

const { points, marks: m } = realRoute({ ...geo, radius: 20, spacing: 4, waypoints });

export const PARK_STREET = {
  id: 'parkstreet',
  city: 'kolkata',
  // (the Christmas event's: no city's list, ladder or cup has it; race/christmas.js)
  event: 'christmas',
  rev: 1,
  name: 'PARK STREET',
  short: 'Park Street',
  tag: 'Park Street',
  tagline: 'Down Park Street under the Christmas lights, past Allen Park, and back up Chowringhee',
  // (the narrowest: Shakespeare Sarani's three lanes; the rest wider, sections)
  halfWidth: 5.4,
  lanes: 3,
  sampleSpacing: 1.0,
  // (online, once the race server has it: rooms pick it during the event, ui/lobby.js)
  needs: 'parkstreet',
  // the streets' own widths (m): carriageway half-width, footpath
  sections: [
    // Park Street: six lanes, about 17 m kerb to kerb, broad footpaths under the arcades
    { from: [m.parkSt, 0], to: [m.camac, 0], hw: 8.4, median: 0, walk: 3.6 },
    // Camac Street: four lanes
    { from: [m.camac, 0], to: [m.shakes, 0], hw: 6.5, median: 0, walk: 3.0 },
    // Shakespeare Sarani: three lanes
    { from: [m.shakes, 0], to: [m.jln, 0], hw: 5.4, median: 0, walk: 3.0 },
    // Chowringhee, northbound: four lanes, the arcades' wide footpath
    { from: [m.jln, 0], to: [m.parkSt, 0], hw: 7.0, median: 0, walk: 4.2 },
  ],
  // (a lap of long straights: a station about every 420 m)
  nitroEvery: 125,
  // the gifts (race/gifts.js): gold at every second station (gold: how many, for the API's
  // caps, economy/limits.js: a test keeps it equal to gifts.js goldSpots), Santa's sack
  // just round the turn at Allen Park, on the player's last lap
  gifts: { gold: 4, sack: ['allen', 0] },
  env: {
    // (always the Christmas night, dry: Game._applyLook)
    time: 'night',
    dry: true,
    paver: 'granite',
    // (the race closes Park Street: a line of water-filled barriers across every side street,
    // NO ENTRY and AHEAD ONLY at its corners, world/junctions.js; never an open mouth that
    // ends at an invisible wall a few metres in)
    // (the side streets drawn whole, kerbs and footpaths, as Bandung's: world/streets.js)
    sideWalks: true,
    // (the ground between the buildings: Kolkata's paved compounds and dust, not a lawn)
    ground: [0.5, 0.52, 0.47],
    // (Kolkata's trident lamps, props.js: on every main street since 2011)
    lamps: 'trident',
    // (the turn boards run on across the straight-on street's mouth at each corner, props.js)
    turnBoards: 'across',
    kerb: 'bw',
    foliage: [0.86, 0.96, 0.82],
    treeScale: 1.1,
    parkTrees: 'none',
    gapTrees: 0,
    hoardings: { zone: 'none', side: 0 },
    medianLine: 'none',
    busStops: false,
    tufts: false,
  },
  geo,
  points,
  marks: m,
  startBanner: 'banner_start_kolkata',

  zones: [
    { name: 'Park Street', kind: 'park', from: [m.parkSt, 0], to: [m.camac, 0], style: 'boulevard' },
    { name: 'Camac Street', kind: 'camac', from: [m.camac, 0], to: [m.shakes, 0], style: 'boulevard' },
    { name: 'Shakespeare Sarani', kind: 'shakes', from: [m.shakes, 0], to: [m.jln, 0], style: 'boulevard' },
    { name: 'Chowringhee', kind: 'chowringhee', from: [m.jln, 0], to: [m.parkSt, 0], style: 'boulevard' },
  ],

  elevation: [],
  underpasses: [],
  dividedRoads: [],
  metro: null,
  stations: [],

  // what world/parkStreet.js builds: every building from its real outline, Park Street's
  // lights, Allen Park's fair, the tree, the stars and the lanterns
  kolkata: { parkStreet: true },
  // (the Park Street flyover's decks over Chowringhee: not built, and not laid on the ground either)
  mapBridges: true,

  // place names on the minimap (real metres, Kolkata's frame)
  mapLabels: [['PARK STREET', -300, -560], ['ALLEN PARK', -40, -150], ['CAMAC STREET', -120, 120], ['SHAKESPEARE SARANI', -470, 410], ['CHOWRINGHEE', -720, -150], ['MAIDAN', -900, -300]],

  cityBounds: { minX: -560, maxX: 560, minZ: -800, maxZ: 800 },
  gridBounds: { minX: -760, maxX: 760, minZ: -1000, maxZ: 1000 },
  // (every building here is from the real map: world/parkStreet.js)
  cityFill: { style: 'kolkata', density: 0, places: false },
  streetChunk: 400,

  decor: {
    speedSigns: [],
  },
};
