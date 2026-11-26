import { realRoute } from '../route.js';

// Indiranagar, Bengaluru, at its real size (1:1), traced from OpenStreetMap
// (the carriageways' own lines, one-way by one-way) and checked against
// drives along it (a 2024 dashcam up 100 Feet Road, a 2026 ride along CMH
// Road and down 100 Feet Road, a 2025 drive at dusk).
//
// The lap runs as the traffic does, on the left, every corner a left turn:
// west along CMH Road (Chinmaya Mission Hospital Road) under the Purple
// Line, straight through Indiranagar station, which stands across the whole
// road; left down Indiranagar Double Road, past 12th Main, all the way to
// Domlur; left at the foot of the Domlur flyover onto 100 Feet Road, up its
// whole length under the rain trees, past the pubs, 13th Main and 12th Main,
// to the metro again, the viaduct swinging over the junction and the
// brewpub at Pillar 62 straight ahead; left under it onto CMH Road.
//
// The start is on CMH Road at Indiranagar station: the line under the east
// end of its concourse, the start banner hung from it (startGantry.hang),
// the grid lined up in front, facing the station (the old start, on 100 Feet
// Road just past 12th Main, keeps its mark 'review': every distance in the
// Street View review, and in world/indiranagarStreet.js, is counted from there).
//
// Every street has its own cross-section (layout.sections, Track.warpD),
// stretch by stretch as the 2026 Street View captures show them (8,300 of
// them, read spot by spot): 100 Feet Road about 9.5 m each way (its map
// lines' spacing), a low concrete kerb between; CMH Road two lanes each way
// either side of the metro's planted median; Double Road two lanes each way
// either side of a raised earth strip under rain trees, then for most of a
// kilometre one undivided two-way street (the lap down its middle), then two
// lanes each way again either side of a precast concrete barrier. Black
// asphalt all of it, worn, no lane lines.

const geo = { origin: [-140, -95], scale: 1, frame: 'bengaluru' }; // (the lap's middle, near 13th Main's end)

// real metres, Bengaluru's frame (route.js GEO_FRAMES): east of 77.64 E, south of 12.97 N
const waypoints = [
  // CMH Road, westbound under the Purple Line: the start line under the
  // station's east end (its concourse's face), the grid in front of it
  [-85.3, -915.7, { mark: 'start' }],
  [-145.8, -914, { mark: 'station' }],
  [-265.9, -910.5],
  // Double Road's junction: left
  [-353.7, -908, { mark: 'cmhDouble', r: 11 }],
  // Indiranagar Double Road, southbound
  [-373.4, -793.8],
  [-402.6, -661.3],
  // (the raised median's nose: from here to past the park the road is undivided)
  [-427.6, -511.8, { mark: 'dMedEnd' }],
  [-439.6, -493.5],
  [-450.2, -460.2],
  [-453.5, -440],
  [-454.2, -422.5],
  [-449.5, -368.4],
  // (down the middle of the undivided street: half way between the map's
  // two one-way lines, 3 to 5 m apart along here)
  [-445.4, -340.9],
  [-444.4, -306.7],
  [-438.5, -187.3],
  [-439.7, -141.4],
  [-438.9, 20.2, { mark: 'd12th' }],
  [-436.8, 75.4],
  [-430, 119.5],
  [-407.5, 177.3],
  // (the concrete barrier begins: back on the southbound carriageway's own line)
  [-371.3, 243.6, { mark: 'dMedStart' }],
  [-318.4, 344.4],
  [-310.1, 364.6],
  [-245.2, 444.8],
  [-205.8, 489.6],
  [-158.4, 538.9],
  [-120.8, 571.1],
  [-85.7, 596.7],
  [-33.2, 628.5],
  [101.7, 697.9],
  // Domlur: left onto 100 Feet Road at the foot of the flyover
  [171.3, 729.9, { mark: 'domlur', r: 11 }],
  [170, 702.4],
  [158.6, 459.1],
  [153.3, 349.3],
  [145.3, 156.7, { mark: 'h13th' }],
  [133.8, -35.2, { mark: 'h12th' }],
  // 100 Feet Road, northbound, from just past 12th Main (the old start: the review's 0)
  [131.1, -85.1, { mark: 'review' }],
  [119.6, -293.7],
  [112.3, -426.8],
  [102.1, -671.6],
  [92.9, -851],
  // the CMH Road junction under the viaduct: left
  [88.5, -921.8, { mark: 'cmhIn', r: 11 }],
  // CMH Road, westbound, under the Purple Line, to the line
  [22.7, -919.2],
  [-18.3, -917.8],
  [-67.7, -916.2],
];

const { points, marks: m } = realRoute({ ...geo, radius: 20, spacing: 4, waypoints });
// (a place on the lap by the Street View review's s: m on from the old start, mark 'review')
const S = (s) => [m.review, s];

export const INDIRANAGAR = {
  id: 'indiranagar',
  city: 'bengaluru',
  rev: 1,
  name: 'INDIRANAGAR',
  short: 'Indiranagar',
  tag: 'Indiranagar',
  tagline: 'Under the metro through Indiranagar station, down Double Road to Domlur, and up 100 Feet Road past the pubs',
  // the narrowest of its streets (CMH Road and Double Road: two lanes each
  // way, about 7.2 m kerb to kerb); 100 Feet Road is wider (sections)
  halfWidth: 3.6,
  lanes: 2,
  sampleSpacing: 1.0,
  // (online, once the server has Bengaluru: see ui/lobby.js)
  needs: 'bengaluru',
  // the streets' own widths (m, real): carriageway half-width, the median
  // between the kerbs, the footpath
  // (end to end round the lap, each street's own: the ends ease over 24 m)
  sections: [
    // 100 Feet Road, from Domlur: its map lines 9.5 to 9.8 m apart (each
    // carriageway's middle), a low kerb no wider than its two kerbs between,
    // 3 to 5 m of paving each side under the trees
    { from: [m.domlur, 0], to: S(3590), hw: 4.45, median: 0, walk: 4.0 },
    // (narrower past the school and the church to 13th Main: 8.3 to 9.3 m)
    { from: S(3590), to: S(3880), hw: 4.0, median: 0, walk: 4.0 },
    // (and wider again from 12th Main up to the metro: 10 to 10.9 m)
    { from: S(3880), to: [m.cmhIn, 0], hw: 4.8, median: 0, walk: 4.0 },
    // CMH Road: two lanes each way, the metro's planted median, 2.5 to 3 m of paving
    { from: [m.cmhIn, 0], to: [m.cmhDouble, 0], hw: 3.4, median: 2.0, walk: 2.8 },
    // Double Road: two lanes each way either side of a raised earth strip 2 to 3 m wide
    { from: [m.cmhDouble, 0], to: [m.dMedEnd, -4], hw: 3.3, median: 2.4, walk: 2.6 },
    // one undivided two-way street, 9 to 10 m kerb to kerb (the lap down its middle)
    { from: [m.dMedEnd, -4], to: [m.dMedStart, -6], hw: 4.75, median: 0, walk: 2.4 },
    // two lanes each way either side of a precast concrete barrier on a low kerb
    // (its 0.3 m strip between the kerbs: an auto pressed against the wall stays clear of the barrier)
    { from: [m.dMedStart, -6], to: [m.domlur, 0], hw: 3.6, median: 0.3, walk: 2.6 },
  ],
  // the median's real openings (centre, length): the crossroads and the
  // gaps, not one every 150 m (world/corridor.js markOpenings)
  openings: [
    [S(340), 24], // 6th Main, the signals
    [S(1518), 26], // 10th Cross, the nose either side
    [S(2610), 30], // the junction at the baking school's corner
    [S(2843), 30],
    [S(2978), 30], // 3rd Cross
    [S(3762), 22], // 13th Main, the signals
    [S(3945), 22], // 12th Main, the signals
  ],
  // (a long lap of long straights: the cans about 8 to the kilometre)
  nitroEvery: 120,
  env: {
    // (grey concrete pavers along the footpaths, the drives' close-ups)
    paver: 'granite',
    // (every side street left open, as the real ones are: world/junctions.js)
    junctions: 'open',
    ground: [0.92, 0.93, 0.88],
    // (single-arm galvanised poles along the left footpath, none in the medians)
    lamps: 'bengaluru',
    kerb: 'grey',
    street: 'canopy',
    foliage: [0.86, 1.0, 0.82],
    treeScale: 1.25,
    // (every tree its own crown, none grown into another over the road: world/vegetation.js)
    distinctCrowns: true,
    parkTrees: 'none',
    gapTrees: 0,
    hoardings: { zone: 'none', side: 0 },
    medianLine: 'none',
    // (no cat's eyes: no lines on these streets to put them between)
    studs: false,
    // (the BMTC shelters at the real stops are world/bengaluru.js's, none made up)
    busStops: false,
    tufts: false,
  },
  geo,
  points,
  marks: m,
  startBanner: 'banner_start_bengaluru',
  // (no posts: the banner hangs under the station's concourse, from the
  // cross-head over the line between its first pair of columns, 6.4 m up;
  // hung from the soffit at 7.4 that beam cut through the banner's top)
  startGantry: { hang: 6.42 },

  zones: [
    // (black asphalt, worn and patched, no lane lines, all of it: the 2026
    // captures; the map's 'concrete' surface tags on 100 Feet Road are out of date)
    // (the grid is on CMH Road, short of the station: the lap runs on under
    // it, down Double Road, back up 100 Feet Road and left onto CMH Road again)
    { name: 'CMH Road', kind: 'cmh', from: [m.start, 0], to: [m.cmhDouble, 0], style: 'worn' },
    { name: 'Double Road', kind: 'double', from: [m.cmhDouble, 0], to: [m.domlur, 0], style: 'worn' },
    { name: '100 Feet Road', kind: 'hft', from: [m.domlur, 0], to: [m.cmhIn, 0], style: 'worn' },
    { name: 'CMH Road', kind: 'cmh', from: [m.cmhIn, 0], to: [m.start, 0], style: 'worn' },
  ],

  elevation: [],
  underpasses: [],
  // every street of the lap is one carriageway of a divided road: the other
  // across its median (nobody crosses it but at the junctions)
  // (the medians are bare: world/bengaluru.js builds what really stands on
  // each, its paint, railings, barrier and trees)
  dividedRoads: [
    // 100 Feet Road: a low concrete kerb, about 25 cm
    { from: [m.domlur, 34], to: [m.cmhIn, -24], closed: true, median: 'bare', kerbH: 0.25 },
    // CMH Road: the planted strip, its kerbs 30 cm
    { from: [m.cmhIn, 24], to: [m.cmhDouble, -24], closed: true, median: 'bare', kerbH: 0.3 },
    // Double Road: the earth strip under the rain trees, a pale kerb 15 to 20 cm
    { from: [m.cmhDouble, 26], to: [m.dMedEnd, -12], closed: true, median: 'bare', kerbH: 0.18 },
    // and the barrier's low kerb, from past the park nearly to Domlur
    { from: [m.dMedStart, -6], to: [m.domlur, -14], closed: true, median: 'bare', kerbH: 0.15 },
  ],
  metro: null,
  stations: [],

  // what world/bengaluru.js builds: the Purple Line and Indiranagar station
  // over CMH Road (and on up 100 Feet Road), the Domlur flyover, every
  // building from its real outline, the shops, trees, bus stops and signs
  bengaluru: {
    indiranagar: true,
    // the foot over-bridge across 100 Feet Road at Domlur (the map's
    // footbridge, way 346556958: real metres, Bengaluru's frame)
    skywalk: [[161, 714], [186, 714]],
  },
  // (the map's bridges, the Domlur flyover's decks and loops, are built up in the air by world/bengaluru.js, not laid on the ground)
  mapBridges: true,

  // place names on the minimap (real metres, Bengaluru's frame)
  mapLabels: [['INDIRANAGAR', -150, -300], ['DOMLUR', 330, 820], ['HAL 2ND STAGE', -130, 220], ['HALASURU', -1250, -800]],

  cityBounds: { minX: -560, maxX: 620, minZ: -1120, maxZ: 1040 },
  // (the occupancy grid round the lap: a long lap north to south)
  gridBounds: { minX: -760, maxX: 760, minZ: -1240, maxZ: 1180 },
  // (every building here is from the real map: world/bengaluru.js)
  cityFill: { style: 'bengaluru', density: 0, places: false },
  streetChunk: 400,

  decor: {
    speedSigns: [],
  },
};
