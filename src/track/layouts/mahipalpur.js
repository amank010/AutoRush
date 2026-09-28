// Mahipalpur Junction: the elevated NH-48 sweep past Mahipalpur village.
// A figure-8: the start straight runs north through Aerocity and passes
// UNDER the elevated highway, sweeps round the green belt, climbs onto the
// long elevated arc heading west, slips down into Mahipalpur village and
// threads its lanes back to the start (the aerial junction reference).
// Coordinates are metres before `scale`: +X = east, +Z = south.

export const MAHIPALPUR = {
  id: 'mahipalpur',
  name: 'MAHIPALPUR JUNCTION',
  short: 'Mahipalpur',
  tagline: 'Elevated NH-48 sweeper, then down into the village lanes',
  halfWidth: 7,
  sampleSpacing: 1.0,
  scale: 0.8,

  points: [
    // --- Aerocity boulevard (start straight, northbound)
    [-60, 200], //  0 start line
    [-60, 80], //  1
    [-60, -40], //  2
    [-60, -160], //  3
    [-60, -280], //  4 (the elevated arc passes overhead here)
    // --- Green belt sweeper (right, round to the south)
    [-50, -385], //  5
    [-10, -455], //  6
    [70, -492], //  7
    [170, -497], //  8
    [270, -470], //  9
    [352, -412], // 10
    [402, -330], // 11
    // --- ramp up onto the elevated highway, turning west
    [412, -240], // 12
    [385, -160], // 13
    [310, -112], // 14
    // --- the elevated arc (westbound)
    [205, -150], // 15
    [95, -212], // 16
    [-25, -240], // 17
    [-145, -232], // 18
    [-255, -200], // 19
    [-345, -145], // 20
    // --- slip road down to the junction (south)
    [-412, -68], // 21
    [-448, 20], // 22
    // --- Mahipalpur village (left, then the lanes back east)
    [-432, 108], // 23
    [-372, 150], // 24
    [-300, 168], // 25
    [-242, 214], // 26
    [-190, 276], // 27
    [-124, 328], // 28
    [-72, 318], // 29
    [-60, 268], // 30
  ],

  elevation: [
    { cp: 12, off: 0, y: 0 },
    { cp: 14, off: 0, y: 9.2 },
    { cp: 19, off: 0, y: 9.2 },
    { cp: 21, off: 20, y: 0 },
  ],

  zones: [
    { name: 'aerocity', kind: 'aerocity', from: [30, 0], to: [5, 0], style: 'boulevard' },
    { name: 'greenbelt', kind: 'greenbelt', from: [5, 0], to: [12, 0], style: 'boulevard' },
    { name: 'elevated', kind: 'highwayEdge', from: [12, 0], to: [21, 40], style: 'flyover' },
    { name: 'village', kind: 'bazaar', from: [21, 40], to: [30, 0], style: 'bazaar' },
  ],

  dividedRoads: [
    { from: [30, 10], to: [4, -20] },
    { from: [6, 20], to: [11, 0] },
  ],
  metro: null,
  stations: [],
  landmarks: { atc: { at: [8, 10], side: -1 } },
  cityBounds: { minX: -560, maxX: 560, minZ: -600, maxZ: 480 },
  // an urban village and the airport's edge: low, green, a few hotel towers
  cityFill: { density: 0.55, towers: 0.08, glass: 0.14 },

  decor: {
    hoardings: [
      { cp: 1, off: 20, side: -1, key: 'bb_realestate' },
      { cp: 3, off: 0, side: -1, key: 'bb_autorush' },
      { cp: 7, off: 30, side: -1, key: 'bb_bollywood' },
      { cp: 10, off: 0, side: -1, key: 'bb_chai' },
      { cp: 25, off: 0, side: 1, key: 'bb_samosa' },
    ],
    gantries: [
      { cp: 2, off: 0, signs: ['rs_airport', 'rs_mahipalpur'] },
      { cp: 11, off: 20, signs: ['rs_nh48', 'rs_gurugram'] },
      { cp: 17, off: 0, signs: ['rs_mahipalpur', 'rs_airport'] },
    ],
    slogans: [
      { cp: 1, off: -30, key: 'sl_speed' },
      { cp: 8, off: 0, key: 'sl_lane' },
      { cp: 24, off: 10, key: 'sl_slow' },
      { cp: 28, off: 0, key: 'sl_horn' },
    ],
    speedSigns: [[2, 30], [9, 0], [23, 0], [27, 0]],
    // lettering on the elevated deck where it crosses the start straight
    flyoverBanners: [{ at: [17, 28], key: 'banner_nh48' }],
    temple: { cp: 25, off: 5, side: -1, setback: 17 },
    shrines: [
      { cp: 24, off: 0, side: 1, kind: 'hanuman' },
      { cp: 27, off: 10, side: -1, kind: 'shiv' },
      { cp: 9, off: 0, side: 1, kind: 'hanuman' },
    ],
  },
};
