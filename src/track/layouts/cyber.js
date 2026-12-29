import { realRoute } from '../route.js';

// Cyber City circuit, traced from the real road map (OpenStreetMap; see
// src/track/route.js for the coordinate frame). The lap runs clockwise:
// down Sector Road through the Cyber City towers, along DLF Phase 2 past the
// Rapid Metro, round the Sikanderpur bend onto MG Road under the Yellow Line,
// up the IFFCO Chowk flyover onto NH-48, and back up the expressway to the
// Cyber City turn. Real distances are scaled by 0.32 so a lap stays near
// 2.4 km; the shape matches the map.

const geo = { origin: [1140, -1990], scale: 0.32 };

const { points, marks: m } = realRoute({
  ...geo,
  radius: 30,
  waypoints: [
    // --- Sector Road through Cyber City (start, heading south-east)
    [2160, -2903, { mark: 'start' }],
    [2205, -2872, { r: 45, mark: 'bend1' }],
    [2224, -2805, { r: 45 }],
    [2132, -2605, { mark: 'sector' }],
    [2041, -2406],
    [1975, -2262],
    [1957, -2175, { r: 28, mark: 'phase2Bend' }],
    [2030, -2096, { r: 28 }],
    // --- DLF Phase 2 (Rapid Metro overhead)
    [2250, -1952, { mark: 'phase2' }],
    [2348, -1887],
    // --- Sikanderpur: round onto Golf Course Road, then right onto MG Road
    [2445, -1799, { r: 30, mark: 'sikBend' }],
    [2473, -1690, { r: 40 }],
    [2450, -1480, { mark: 'golf' }],
    [2425, -1300, { r: 28, mark: 'sikanderpur' }],
    // --- MG Road (westbound, Yellow Line on the median)
    [2338, -1262, { mark: 'mg0' }],
    [2251, -1236, { mark: 'stSik' }],
    [2201, -1224],
    [1898, -1162, { mark: 'mg1' }],
    [1595, -1152],
    [1326, -1107, { mark: 'mg2' }],
    [1101, -1069],
    [968, -1045, { mark: 'stMG' }],
    [894, -1032],
    [599, -975, { mark: 'mg3' }],
    [300, -915, { mark: 'ramp0' }],
    // --- IFFCO Chowk: the hairpin flyover onto NH-48 northbound
    [-110, -827, { r: 30, mark: 'iffco' }],
    [100, -1080, { mark: 'iffcoOut' }],
    [204, -1205],
    [418, -1462, { mark: 'nh48' }],
    [860, -1985, { mark: 'nh48b' }],
    [1299, -2504, { mark: 'shankar' }],
    [1495, -2736, { mark: 'nh48c' }],
    // --- the Cyber City turn
    [1829, -3138, { r: 30, mark: 'cyberTurn' }],
  ],
});

export const CYBER_CITY = {
  id: 'cyber',
  city: 'gurugram',
  rev: 3, // 3: real road widths, underpasses and crests (best laps from before are kept apart)
  name: 'CYBER CITY CIRCUIT',
  short: 'Cyber City',
  tagline: 'Cyber City, MG Road under the metro, the IFFCO flyover and NH-48',
  halfWidth: 8.5, // drivable half-width (m): Golf Course Road and MG Road are six-lane roads
  sampleSpacing: 1.0,
  // glass towers on grey granite: modern Gurugram, dust on its open ground
  env: { paver: 'granite', ground: [1.07, 1.0, 0.86], lamps: 'gurugram', road: 'smooth', sideWalks: true, gapTrees: 0.3 },
  geo,
  points,
  marks: m,
  // (its surroundings from the real map and Street View: world/gurugram.js; no made-up city round it)
  gurugram: true,
  streetChunk: 400,
  cityFill: { density: 0, towers: 0, glass: 0, places: false },

  // Elevation keys: { cp, off (metres along track from that control point), y }.
  // Values are blended with a C2 smootherstep between consecutive keys.
  // The ramp starts just past the Yellow Line, which swings south over MG Road.
  elevation: [
    { cp: m.ramp0, off: 0, y: 0 },
    { cp: m.iffcoOut, off: 0, y: 9.5 },
    { cp: m.iffcoOut, off: 30, y: 9.5 },
    { cp: m.nh48, off: 0, y: 0 },
  ],

  // Themed zones (by control point + metres, inclusive start / exclusive end).
  zones: [
    { name: 'cyber', from: [m.cyberTurn, 30], to: [m.phase2Bend, 0], style: 'boulevard' },
    { name: 'golf', from: [m.phase2Bend, 0], to: [m.mg0, 0], style: 'boulevard' },
    { name: 'mgroad', from: [m.mg0, 0], to: [m.ramp0, 0], style: 'boulevard' },
    { name: 'flyover', from: [m.ramp0, 0], to: [m.nh48, 0], style: 'flyover' },
    { name: 'nh48', kind: 'expressway', from: [m.nh48, 0], to: [m.shankar, 0], style: 'boulevard' },
    { name: 'cyberEdge', kind: 'cyber', from: [m.shankar, 0], to: [m.cyberTurn, 30], style: 'boulevard' },
  ],

  // Straights that are divided roads: median + opposite carriageway on the
  // driver's right (India drives on the left).
  dividedRoads: [
    { from: [m.start, -30], to: [m.bend1, -25] },
    { from: [m.sector, -40], to: [m.phase2Bend, -25] },
    { from: [m.phase2, -20], to: [m.sikBend, -25] },
    { from: [m.mg0, 5], to: [m.ramp0, 0] },
    { from: [m.nh48, 10], to: [m.cyberTurn, -35] },
  ],

  // (as wide as NH-48 is where it runs straight on for Delhi and the lap turns off it: world/junctions.js)
  mouths: [{ at: [m.cyberTurn, -3.5], side: -1, span: 15.5, reach: 19, signal: 1 }],

  // The Yellow Line on MG Road's median, carrying on along its real route
  // at both ends: east towards Guru Dronacharya, south to IFFCO Chowk.
  metro: {
    offset: 8.85,
    from: [m.mg0, 30],
    to: [m.mg3, 0],
    before: [[2683, -1335], [2468, -1303], [2390, -1285]],
    after: [[387, -944], [304, -902], [208, -773], [240, -258], [250, 300]],
  },
  // the Rapid Metro loop round Cyber City (OpenStreetMap geometry, geo data)
  metroLines: [{ key: 'rapid' }],

  // place names on the minimap (real metres)
  mapLabels: [['NH-48', 760, -2080], ['MG ROAD', 1500, -1060], ['CYBER CITY', 1980, -2780], ['IFFCO CHOWK', -60, -700], ['SIKANDERPUR', 2580, -1180], ['UDYOG VIHAR', 700, -2700]],

  // Area the background city fills.
  cityBounds: { minX: -620, maxX: 620, minZ: -560, maxZ: 560 },

  // Roadside dressing, all placed by control point + metres.
  decor: {
    flyoverBanners: [{ at: [m.iffcoOut, 10], key: 'banner_iffco' }],
    hoardings: [
      { cp: m.start, off: 60, side: -1, key: 'bb_autorush' },
      { cp: m.sector, off: 20, side: -1, key: 'bb_realestate' },
      { cp: m.phase2, off: 10, side: -1, key: 'bb_bollywood' },
      { cp: m.mg1, off: 10, side: -1, key: 'bb_samosa' },
      { cp: m.mg2, off: 30, side: -1, key: 'bb_namaste' },
      { cp: m.nh48b, off: 0, side: -1, key: 'bb_chai' },
      { cp: m.shankar, off: 40, side: -1, key: 'bb_realestate' },
      { cp: m.nh48c, off: 30, side: -1, key: 'bb_autorush' },
    ],
    // (what each says: world/gurugramSheet.js GUIDES)
    gantries: [
      { cp: m.sector, off: -30, boards: ['g_welcome'] },
      { cp: m.mg0, off: 60, boards: ['g_iffco'] },
      { cp: m.mg3, off: -10, boards: ['g_flyover'] },
      { cp: m.nh48, off: 80, boards: ['g_delhi'] },
      { cp: m.nh48c, off: -20, boards: ['g_exit1', 'g_exit2', 'g_exit3'] },
    ],
    slogans: [
      { cp: m.sector, off: 60, key: 'sl_speed' },
      { cp: m.golf, off: 0, key: 'sl_lane' },
      { cp: m.mg2, off: -20, key: 'sl_horn' },
      { cp: m.nh48b, off: 40, key: 'sl_slow' },
    ],
    speedSigns: [[m.bend1, -40], [m.phase2Bend, -40], [m.sikBend, -40], [m.ramp0, -30], [m.nh48c, 0]],
    shrines: [
      { cp: m.sector, off: 0, side: -1, kind: 'hanuman' },
      { cp: m.golf, off: 10, side: -1, kind: 'shiv' },
      { cp: m.mg1, off: 40, side: -1, kind: 'hanuman' },
      { cp: m.mg2, off: 0, side: -1, kind: 'shiv' },
      { cp: m.nh48b, off: 60, side: -1, kind: 'hanuman' },
    ],
  },

  // The Sikanderpur Underpass (on the map, under the Rapid Metro and the
  // crossing at the top of Golf Course Road): down into a cutting, under the
  // junction, and up again before the turn onto MG Road.
  // (its wall tops and the board over the way in as the drive shows them:
  // a pipe railing on the outer wall, a hedge on the median's; no trees)
  underpasses: [{ from: [m.sikBend, 12], to: [m.sikanderpur, -8], depth: 4.8, roof: [[m.golf, -32], [m.golf, -6]], name: 'SIKANDERPUR UNDERPASS', tops: { left: 'railing', right: 'hedge' }, sign: 'rs_sikanderpur_up' }],

  // Yellow Line stations straddling MG Road (control point + metres).
  stations: [
    { at: [m.stSik, 0], name: 'SIKANDERPUR', hindi: 'सिकंदरपुर', line: 'interchange' },
    { at: [m.stMG, 0], name: 'M.G. ROAD', hindi: 'एम. जी. रोड', line: 'yellow' },
  ],
};
