import { realRoute } from '../route.js';

// Yaowarat, Bangkok's Chinatown, at its real size (1:1), traced from OpenStreetMap and fitted
// between the real building fronts (the map's own centre line is up to 4 m off along Yaowarat).
//
// The lap, 3.34 km, clockwise, every metre of it in the streets' own one-way direction: west
// down Yaowarat under the neon sign towers, over the Ong Ang canal by Phanuphan Bridge; right,
// up Maha Chai Road; right again into Charoen Krung Road, back over the canal by Damrong Sathit
// Bridge and under the Dragon Head gate; the old houses under the trees, the hardware shops, the
// MRT station at Wat Mangkon, the Dragon Tail gate, Wat Traimit's gold spire; round the Odeon
// Circle's gate and back into Yaowarat.
//
// Widths from the map's lanes (Yaowarat five, Charoen Krung two to four, Maha Chai four and its
// kerb lanes) and the room between the fronts; the gates' spans and heights as published
// (January 2025: 16 m and 14 m between the posts, 23 m high).

const geo = { origin: [0, 0], scale: 1, frame: 'bangkok' };

// real metres, Bangkok's frame (route.js GEO_FRAMES): x east, z south
const waypoints = [
  // Yaowarat Road, westbound: the first of the sign towers
  [271.5, 89.2, { mark: 'start' }],
  [178.9, 33.7],
  [112.9, -3.8],
  [73.6, -23.1],
  [39.8, -35.1],
  [28.6, -39.7],
  [10.8, -49.1],
  // Soi Yaowarat 11 and Soi 6: the red crossing
  [-3.0, -57.2, { mark: 'soi11' }],
  [-12.8, -64.3],
  [-38.1, -84.0],
  [-105.8, -140.2],
  [-129.0, -162.3],
  [-137.5, -170.9],
  // Ratchawong Road
  [-166.1, -204.4, { mark: 'ratchawong' }],
  [-178.4, -220.2],
  [-199.5, -249.3],
  [-209.6, -261.6],
  [-223.1, -276.2],
  [-240.4, -292.7],
  [-258.6, -308.2],
  [-284.0, -327.5],
  [-297.0, -336.6],
  [-324.2, -353.3],
  [-338.3, -360.7],
  [-349.1, -365.9],
  [-411.6, -392.2],
  [-449.4, -405.0],
  [-460.6, -409.5],
  [-506.4, -434.1],
  // Phanuphan Bridge, over the Ong Ang canal
  [-562.3, -465.2, { mark: 'canalBridge' }],
  [-607.7, -490.4],
  [-625.8, -498.7],
  [-628.7, -500.6],
  // right, up Maha Chai Road
  [-630.6, -502.9, { mark: 'mahaChai' }],
  [-631.5, -505.7],
  [-631.4, -509.1],
  [-610.4, -577.8],
  [-578.3, -705.6],
  [-576.8, -708.6],
  // right again, into Charoen Krung Road
  [-574.7, -710.6, { mark: 'charoenKrung' }],
  [-571.9, -711.6],
  [-568.6, -711.6],
  // over Damrong Sathit Bridge, under the first gate
  [-494.7, -694.4, { mark: 'dragonHead' }],
  [-475.3, -689.7],
  // the old houses under the trees
  [-464.0, -685.9, { mark: 'trees' }],
  [-453.4, -680.4],
  [-440.2, -671.3],
  // the corner with the clock: Worachak Road
  [-304.8, -565.5, { mark: 'sab' }],
  [-272.8, -541.6],
  [-174.4, -459.8],
  // Wat Mangkon
  [-53.1, -361.9, { mark: 'mangkon' }],
  [9.1, -311.7],
  [39.9, -286.2],
  [68.2, -264.0],
  // the MRT station
  [161.6, -188.8, { mark: 'station' }],
  [397.2, 3.1],
  [402.7, 8.4],
  // the five-way junction
  [404.9, 11.5, { mark: 'moMi' }],
  [408.0, 18.3],
  // under the second gate
  [417.2, 48.9, { mark: 'dragonTail' }],
  [443.4, 137.0],
  [470.6, 224.9],
  [477.1, 248.0],
  // Wat Traimit
  [486.0, 282.8, { mark: 'traimit' }],
  // round the Odeon Circle
  [506.9, 355.8, { mark: 'odeon' }],
  [508.0, 363.5],
  [507.8, 367.2],
  [506.9, 370.9],
  [505.3, 374.2],
  [503.0, 377.1],
  [500.2, 379.4],
  [496.9, 381.2],
  [489.4, 383.0],
  [485.6, 383.1],
  [481.8, 382.6],
  [478.2, 381.4],
  [474.9, 379.7],
  [472.1, 377.3],
  [469.9, 374.4],
  [468.4, 371.0],
  [467.9, 367.4],
  [468.2, 363.8],
  [469.3, 360.2],
  // left, into Yaowarat and home
  [473.1, 353.4, { mark: 'yaowaratE' }],
  [479.7, 343.5],
  [482.6, 336.3],
  [483.2, 332.3],
  [483.3, 328.4],
  [482.3, 320.5],
  [480.0, 312.8],
  [475.8, 301.6],
  [470.2, 291.0],
  [439.1, 244.5],
  // the building sites
  [408.2, 202.7, { mark: 'hoarding' }],
  [379.1, 164.5],
  [371.1, 155.6],
  [365.2, 150.2],
  [355.7, 142.8],
  [345.9, 135.9],
];

const { points, marks: m } = realRoute({ ...geo, radius: 14, spacing: 4, waypoints });

export const YAOWARAT = {
  id: 'yaowarat',
  city: 'bangkok',
  rev: 1,
  name: 'YAOWARAT',
  short: 'Yaowarat',
  tag: 'Chinatown',
  tagline: 'Down Yaowarat under the neon, over the canal and back along Charoen Krung beneath the dragon gates',
  halfWidth: 6.0,
  lanes: 5,
  sampleSpacing: 1.0,
  // (online, once the race server has Bangkok: see ui/lobby.js)
  needs: 'bangkok',
  // each street's carriageway (half-width) and footpath
  sections: [
    // Yaowarat: five lanes one way
    { from: [m.start, 0], to: [m.ratchawong, 0], hw: 6.6, median: 0, walk: 2.6 },
    { from: [m.ratchawong, 0], to: [m.ratchawong, 340], hw: 6.6, median: 0, walk: 2.1 },
    { from: [m.ratchawong, 340], to: [m.canalBridge, 0], hw: 6.4, median: 0, walk: 2.4 },
    // Phanuphan Bridge
    { from: [m.canalBridge, 0], to: [m.mahaChai, 0], hw: 6.4, median: 0, walk: 2.6 },
    // Maha Chai
    { from: [m.mahaChai, 0], to: [m.charoenKrung, 0], hw: 8.6, median: 0, walk: 3.2 },
    // Charoen Krung: Damrong Sathit Bridge and the Dragon Head gate
    { from: [m.charoenKrung, 0], to: [m.trees, 0], hw: 6.4, median: 0, walk: 2.4 },
    // ... two lanes and the kerb between the old houses and their trees
    { from: [m.trees, 0], to: [m.sab, 0], hw: 4.6, median: 0, walk: 2.1 },
    // ... three lanes past the hardware shops and Wat Mangkon
    { from: [m.sab, 0], to: [m.mangkon, 0], hw: 4.6, median: 0, walk: 2.3 },
    { from: [m.mangkon, 0], to: [m.moMi, 0], hw: 5.0, median: 0, walk: 2.6 },
    // ... under the Dragon Tail gate to Wat Traimit
    { from: [m.moMi, 0], to: [m.traimit, -12], hw: 5.4, median: 0, walk: 2.2 },
    // ... beside the road back into Yaowarat, a planted strip between the two, 2 m at its
    // narrowest (the paving past the footpath on the other side is world/bangkok.js's)
    { from: [m.traimit, -12], to: [m.odeon, 0], hw: 5.4, median: 0, walk: 0.85 },
    // round the Odeon Circle
    { from: [m.odeon, 0], to: [m.yaowaratE, 0], hw: 5.2, median: 0, walk: 1.2 },
    // back into Yaowarat
    { from: [m.yaowaratE, 0], to: [m.yaowaratE, 78], hw: 6.2, median: 0, walk: 0.85 },
    { from: [m.yaowaratE, 78], to: [m.start, 0], hw: 6.6, median: 0, walk: 2.6 },
  ],
  nitroEvery: 110,
  // By the temples and under the two gates nobody fights: no shots, no pickups, no roadblocks and
  // no wreck scenes (the user's pick, 26 Dec 2026; race/holdFire.js). [mark, m], from and to.
  holdFire: [
    { name: 'the Dragon Head gate', from: [m.dragonHead, -30], to: [m.dragonHead, 30] },
    { name: 'Wat Mangkon', from: [m.mangkon, 114], to: [m.mangkon, 174] },
    { name: 'the Dragon Tail gate', from: [m.dragonTail, -30], to: [m.dragonTail, 30] },
    { name: 'Wat Traimit', from: [m.traimit, -20], to: [m.yaowaratE, 0] },
  ],
  env: {
    // (its hour for a player who hasn't picked one: Yaowarat is a night street. Any hour races)
    firstTime: 'night',
    // (and it is at night that it fills: nobody stays home, people/Crowd.js)
    nightCrowd: 1,
    // (red-brown pressed tiles on the footpaths, red and white kerbs)
    paver: 'yaowarat',
    kerb: 'rw',
    // (the ground between the buildings: Bangkok's grey concrete yards)
    ground: [0.52, 0.51, 0.48],
    // (its own lamps, on the poles with the cables: world/bangkokStreet.js)
    lamps: 'bangkok',
    // (the turn boards run on across the straight-on street's mouth at each corner, props.js)
    turnBoards: 'across',
    // (the side streets drawn whole and closed with concrete barriers, as Bandung's are)
    sideWalks: true,
    barrier: 'jersey',
    foliage: [0.8, 0.98, 0.76],
    treeScale: 0.95,
    distinctCrowns: false,
    parkTrees: 'none',
    gapTrees: 0,
    hoardings: { zone: 'none', side: 0 },
    medianLine: 'none',
    studs: false,
    busStops: false,
    tufts: false,
  },
  geo,
  points,
  marks: m,
  startBanner: 'banner_start_bangkok',
  // (the gantry's left post at the kerb: the footpath is too narrow for the pair)
  startGantry: { kerb: 0.85 },

  zones: [
    { name: 'Yaowarat Road', kind: 'neon', from: [m.start, 0], to: [m.ratchawong, 0], style: 'clean' },
    { name: 'Yaowarat Road', kind: 'old', from: [m.ratchawong, 0], to: [m.canalBridge, 0], style: 'clean' },
    { name: 'Phanuphan Bridge', kind: 'bridge', from: [m.canalBridge, 0], to: [m.mahaChai, 0], style: 'clean' },
    { name: 'Maha Chai Road', kind: 'mahachai', from: [m.mahaChai, 0], to: [m.charoenKrung, 0], style: 'clean' },
    { name: 'Dragon Head Gate', kind: 'head', from: [m.charoenKrung, 0], to: [m.trees, 0], style: 'clean' },
    { name: 'Charoen Krung Road', kind: 'trees', from: [m.trees, 0], to: [m.sab, 0], style: 'clean' },
    { name: 'Charoen Krung Road', kind: 'hardware', from: [m.sab, 0], to: [m.mangkon, 0], style: 'clean' },
    { name: 'Wat Mangkon', kind: 'mangkon', from: [m.mangkon, 0], to: [m.moMi, 0], style: 'clean' },
    { name: 'Dragon Tail Gate', kind: 'tail', from: [m.moMi, 0], to: [m.dragonTail, 60], style: 'clean' },
    { name: 'Charoen Krung Road', kind: 'traimit', from: [m.dragonTail, 60], to: [m.odeon, 0], style: 'clean' },
    { name: 'Odeon Circle', kind: 'odeon', from: [m.odeon, 0], to: [m.yaowaratE, 0], style: 'clean' },
    { name: 'Yaowarat Road', kind: 'finish', from: [m.yaowaratE, 0], to: [m.start, 0], style: 'clean' },
  ],

  elevation: [],
  underpasses: [],
  dividedRoads: [],
  metro: null,
  stations: [],
  // (the streets off the lap, kerb to kerb: the map's lanes at 2.7 m)
  streetWidths: { 'ถนนราชวงศ์': 11, 'ถนนมหาไชย': 14, 'ถนนวรจักร': 14, 'ถนนจักรวรรดิ์': 14, 'ถนนเสือป่า': 11, 'ถนนทรงสวัสดิ์': 7, 'ถนนแปลงนาม': 6.5, 'ถนนพลับพลาไชย': 9, 'ถนนไมตรีจิตต์': 8, 'ถนนพระรามที่ 4': 16 },
  // what world/bangkok.js builds: the ground, the canal, every front, the signs, the gates
  bangkok: true,
  // (both bridges over the canal carry the race itself; no other deck is laid on the ground)
  mapBridges: true,

  // place names on the minimap (real metres, Bangkok's frame)
  mapLabels: [['YAOWARAT ROAD', 60, 60], ['ONG ANG CANAL', -640, -420], ['MAHA CHAI ROAD', -690, -600], ['CHAROEN KRUNG ROAD', -140, -330], ['WAT MANGKON', 60, -330], ['WAT TRAIMIT', 640, 290], ['ODEON CIRCLE', 560, 420]],

  cityBounds: { minX: -760, maxX: 640, minZ: -840, maxZ: 510 },
  gridBounds: { minX: -960, maxX: 840, minZ: -1040, maxZ: 710 },
  // (every building here is from the real map: world/bangkokFronts.js)
  cityFill: { style: 'bangkok', density: 0, places: false },
  streetChunk: 400,

  decor: {
    hoardings: [],
    gantries: [],
    slogans: [],
    speedSigns: [],
    shrines: [],
  },
};
