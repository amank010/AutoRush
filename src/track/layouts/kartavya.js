import { realRoute } from '../route.js';

// Kartavya Path, traced from the real road map (OpenStreetMap). The lap
// starts below Vijay Chowk and races east down Kartavya Path between the
// lawns and canals with India Gate dead ahead, goes all the way round the
// C-Hexagon, back west along Ashoka Road and Dr Rajendra Prasad Road, past
// Parliament on Raisina Road with Rashtrapati Bhavan on Raisina Hill in
// front, and down through Vijay Chowk onto Kartavya Path again.
// Real distances scaled by 0.42.

const geo = { origin: [14850, -15840], scale: 0.42 };

const { points, marks: m } = realRoute({
  ...geo,
  radius: 30,
  waypoints: [
    // Kartavya Path, eastbound towards India Gate (start)
    [14000, -15890, { mark: 'start' }],
    [14529, -15862, { mark: 'janpath' }],
    [15150, -15829, { mark: 'igApproach' }],
    [15429, -15814, { r: 30, mark: 'hexW' }],
    // round the C-Hexagon, India Gate in the middle
    [15430, -15600, { r: 50, mark: 'hexSW' }],
    [15770, -15400, { r: 60, mark: 'hexS' }],
    [16110, -15600, { r: 60, mark: 'hexSE' }],
    [16110, -15990, { r: 60, mark: 'hexNE' }],
    [15770, -16200, { r: 60, mark: 'hexN' }],
    [15400, -16030, { r: 30, mark: 'hexNW' }],
    // Ashoka Road and Dr Rajendra Prasad Road, westbound
    [15150, -16190, { r: 30, mark: 'ashokaTurn' }],
    [14930, -16201],
    [14476, -16222, { mark: 'rpr' }],
    [14088, -16243],
    [13930, -16250, { r: 30, mark: 'rotary45' }],
    // Raisina Road past Parliament, Rashtrapati Bhavan ahead
    [13893, -16234, { mark: 'raisina' }],
    [13624, -16102],
    [13600, -16060, { r: 30 }],
    [13596, -15912, { r: 30, mark: 'vijayChowk' }],
    [13916, -15896, { mark: 'rafiMarg' }],
  ],
});

export const KARTAVYA = {
  id: 'kartavya',
  city: 'delhi',
  rev: 1,
  name: 'KARTAVYA PATH',
  short: 'India Gate',
  tagline: 'Down Kartavya Path to India Gate, round the hexagon and back past Parliament and Rashtrapati Bhavan',
  halfWidth: 9.5, // Kartavya Path and the C-Hexagon: the widest roads in Delhi
  sampleSpacing: 1.0,
  // the Central Vista: lush lawns, sandstone walks, heritage lamps
  env: { paver: 'sandstone', ground: [0.68, 1.0, 0.56], lamps: 'heritage', treeScale: 1.25, lowrise: 'colonial', foliage: [0.62, 0.82, 0.62], road: 'smooth', sideWalks: true, gapTrees: 0.6, hoardings: false, kerb: 'grey' },
  geo,
  points,
  marks: m,
  startBanner: 'banner_start_delhi',
  elevation: [],

  zones: [
    { name: 'kartavya', kind: 'rajpath', from: [m.vijayChowk, 40], to: [m.hexW, -20], style: 'boulevard' },
    { name: 'hexagon', kind: 'hexagon', from: [m.hexW, -20], to: [m.hexNW, 0], style: 'boulevard' },
    { name: 'rpr2', kind: 'lutyens', from: [m.hexNW, 0], to: [m.rpr, 0], style: 'boulevard' },
    // (west of Janpath: the ministries on the left are set pieces, delhi.ministries; on
    // the right walled compounds and bungalows behind trees, no more ministries)
    { name: 'rpr', kind: 'lutyens', from: [m.rpr, 0], to: [m.rotary45, 0], style: 'boulevard' },
    { name: 'vijayChowk', kind: 'govt', from: [m.rotary45, 0], to: [m.vijayChowk, 40], style: 'boulevard' },
  ],

  dividedRoads: [
    { from: [m.vijayChowk, 40], to: [m.hexW, -30] },
    { from: [m.ashokaTurn, 35], to: [m.rotary45, -35] },
  ],
  metro: null,
  stations: [],

  delhi: {
    indiaGate: { at: [15608, -15804], canopy: [15768, -15794], memorial: [15955, -15785] },
    rashtrapati: { at: [12676, -15963], north: [13288, -16046], south: [13275, -15808] },
    parliament: { oldAt: [13524, -16275], newAt: [13722, -16267] },
    // along Dr Rajendra Prasad Road, from their real outlines (OSM; the three
    // Kartavya Bhavans from the CPWD plans and 2025 imagery): real heights
    ministries: [
      { name: 'Kartavya Bhavan 1', box: [14964, -16182, 15117, -16040], h: 32, style: 'ccs' },
      { name: 'Kartavya Bhavan 2', box: [14785, -16182, 14937, -16040], h: 32, style: 'ccs' },
      { name: 'Kartavya Bhavan 3', box: [14604, -16182, 14759, -16040], h: 32, style: 'ccs' },
      { name: 'National Archives', box: [14380, -16118, 14508, -16011], h: 12, style: 'archives', front: 30 },
      { name: 'Shastri Bhawan', box: [14115, -16203, 14349, -16102], h: 25, style: 'shastri' },
      { name: 'Krishi Bhawan', box: [13987, -16219, 14092, -16081], h: 18, style: 'shastri' },
      { name: 'Hyderabad House', box: [15386, -16197, 15514, -16089], h: 15, style: 'hyderabad' },
    ],
    metro: true,
    // Vijay Chowk's long pools, from the map (OSM): [x, z, length, width, degrees]
    fountains: [[13531, -15829, 71, 19.5, 2], [13670, -16001, 71, 19.5, 2], [13659, -15821, 71, 19.5, 3], [13592, -15761, 71, 19.5, 93], [13609, -16069, 71, 19.5, 92], [13541, -16009, 71, 19.5, 93]],
  },

  mapLabels: [['INDIA GATE', 15620, -15700], ['KARTAVYA PATH', 14300, -15780], ['VIJAY CHOWK', 13560, -15780], ['RASHTRAPATI BHAVAN', 12900, -16080], ['PARLIAMENT', 13650, -16380], ['DR R. PRASAD RD', 14500, -16300]],

  cityBounds: { minX: -680, maxX: 700, minZ: -380, maxZ: 380 },
  cityFill: { style: 'delhi', density: 0.45 },

  decor: {
    hoardings: [],
    // (no overhead gantries: the 2026 drive has none here, only boards on posts)
    gantries: [],
    slogans: [
      { cp: m.start, off: 80, key: 'sl_delhi_lane' },
      { cp: m.janpath, off: 140, key: 'sl_delhi_belt' },
      { cp: m.rpr, off: 40, key: 'sl_speed' },
    ],
    speedSigns: [[m.hexW, -40], [m.ashokaTurn, -30], [m.rotary45, -30], [m.vijayChowk, -40]],
    shrines: [],
  },
};
