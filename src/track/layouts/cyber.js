// Cyber City circuit: the original "Auto Rush: Gurugram Grand Prix" track.
// Coordinates are metres: +X = east, +Z = south. The route is a figure-8:
// the Cyber City start straight runs east, loops clockwise through
// Golf Course Road and MG Road, climbs the flyover heading north (crossing
// OVER the start straight), then loops anticlockwise through old Gurgaon.

export const CYBER_CITY = {
  id: 'cyber',
  name: 'CYBER CITY CIRCUIT',
  short: 'Cyber City',
  tagline: 'Glass towers, the Rapid Metro and old Gurgaon bazaar',
  halfWidth: 7, // drivable half-width of the carriageway (m)
  sampleSpacing: 1.0,
  scale: 0.9, // uniform scale applied to the control points below

  points: [
    // --- Cyber City boulevard (start / finish straight, eastbound)
    [-140, 0], //  0 start line
    [-50, 0], //  1
    [50, 0], //  2 (flyover crosses overhead at x = 0)
    [170, 0], //  3
    [270, 4], //  4
    // --- Turn 1: Cyber Hub sweeper (right, to south)
    [318, 35], //  5
    [333, 95], //  6
    // --- Golf Course Road (southbound)
    [331, 175], //  7
    [336, 250], //  8
    [333, 312], //  9
    // --- Turn 2: IFFCO Chowk hairpin-ish (right, to west)
    [318, 350], // 10
    [280, 368], // 11
    // --- MG Road (westbound)
    [200, 370], // 12
    [120, 368], // 13
    [60, 366], // 14
    // --- Turn 3: Sikanderpur turn (right, to north)
    [20, 350], // 15
    [2, 312], // 16
    [0, 260], // 17
    // --- Cyber City flyover (northbound, crosses start straight)
    [0, 160], // 18
    [0, 60], // 19
    [0, -60], // 20
    [-3, -150], // 21
    // --- Turn 4 (left, to west)
    [-18, -200], // 22
    [-55, -226], // 23
    [-100, -232], // 24
    // --- Old Gurgaon bazaar (westbound S-bends)
    [-150, -222], // 25
    [-200, -240], // 26
    [-245, -226], // 27
    // --- Turn 5 (left, to south)
    [-275, -196], // 28
    [-285, -148], // 29
    // --- Sheetla Mata road (southbound S-bends)
    [-278, -100], // 30
    [-288, -55], // 31
    // --- Turn 6 (left, onto the start straight)
    [-272, -18], // 32
    [-232, -2], // 33
    [-190, 0], // 34
  ],

  // Elevation keys: { cp, off (metres along track from that control point), y }.
  // Values are blended with a C2 smootherstep between consecutive keys.
  // ramps ~130-140 m long (peak grade ~13%, like the NH-48 flyovers)
  elevation: [
    { cp: 17, off: 0, y: 0 },
    { cp: 17, off: 40, y: 0 },
    { cp: 19, off: 0, y: 9.5 },
    { cp: 20, off: 0, y: 9.5 },
    { cp: 22, off: 0, y: 0 },
  ],

  // Themed zones (by control point, inclusive start / exclusive end).
  zones: [
    { name: 'cyber', from: [33, 0], to: [4, 30], style: 'boulevard' },
    { name: 'golf', from: [4, 30], to: [10, 0], style: 'boulevard' },
    { name: 'mgroad', from: [10, 0], to: [16, 0], style: 'boulevard' },
    { name: 'flyover', from: [16, 0], to: [22, 0], style: 'flyover' },
    { name: 'bazaar', from: [22, 0], to: [33, 0], style: 'bazaar' },
  ],

  // Straights that are divided roads: median + opposite carriageway on the
  // driver's right (India drives on the left).
  dividedRoads: [
    { from: [33, 25], to: [4, -5] },
    { from: [6, 15], to: [9, 12] },
    { from: [11, 12], to: [14, 5] },
  ],

  // Elevated metro: follows the median (d = +8.85) between these points,
  // then runs straight on into the city.
  metro: {
    offset: 8.85,
    from: [1, 72], // just east of the flyover crossing
    to: [14, 5],
    extendEnd: 700, // metres of straight viaduct beyond `to`
  },

  // Hand-placed landmarks (control point + metres, side +1 = driver's right).
  landmarks: {
    // DLF Gateway Tower, leaning over the start straight before the flyover
    gateway: { at: [0, 87], side: 1, setback: 24, clearBefore: 50 },
    // WeWork's white sweep opposite it, the slanted DLF tower behind
    cowork: { at: [0, 66], side: -1, setback: 8 },
  },

  // Area the background city fills (the original hand-tuned rectangle).
  cityBounds: { minX: -620, maxX: 700, minZ: -560, maxZ: 660 },

  // Nitro canister spots: [arc length s, lateral d]. Spread over the lap and
  // mostly on straights, so boosting is a choice.
  nitroSpots: [
    [70, -3.5], [70, 3.5], [250, 0], [360, 3.5], [560, -3.2], [600, 3.2], [800, 0], [900, -3.5], [900, 3.5],
    [1110, 0], [1260, -3.2], [1320, 3.2], [1420, 0], [1600, -3], [1760, 3], [1960, 0],
  ],

  // Roadside dressing, all placed by control point + metres.
  decor: {
    // "CYBER CITY FLYOVER" lettering on the bridge fascia over the start straight
    flyoverBanners: [{ between: [19, 20], key: 'banner_flyover' }],
    hoardings: [
      { cp: 1, off: 20, side: -1, key: 'bb_autorush' },
      { cp: 3, off: 30, side: 1, key: 'bb_realestate' },
      { cp: 7, off: 40, side: -1, key: 'bb_bollywood' },
      { cp: 12, off: 10, side: -1, key: 'bb_samosa' },
      { cp: 17, off: 20, side: -1, key: 'bb_namaste' },
      { cp: 24, off: 5, side: -1, key: 'bb_chai' },
      { cp: 31, off: 10, side: 1, key: 'bb_realestate' },
      { cp: 21, off: 20, side: 1, key: 'bb_autorush' },
    ],
    gantries: [
      { cp: 3, off: -40, signs: ['rs_cyber', 'rs_nh48'] },
      { cp: 8, off: 0, signs: ['rs_sikanderpur'] },
      { cp: 12, off: 0, signs: ['rs_mg'] },
      { cp: 19, off: -25, signs: ['rs_flyover', 'rs_nh48'] },
      { cp: 25, off: 20, signs: ['rs_sadar'] },
    ],
    slogans: [
      { cp: 1, off: -30, key: 'sl_speed' },
      { cp: 6, off: 20, key: 'sl_lane' },
      { cp: 14, off: -10, key: 'sl_horn' },
      { cp: 24, off: 20, key: 'sl_slow' },
      { cp: 30, off: 15, key: 'sl_speed' },
    ],
    speedSigns: [[4, -20], [10, -30], [15, -25], [22, 10], [28, -10], [32, -15]],
    // Sheetla Mata Mandir on the inside of the old-town loop
    temple: { cp: 25, off: 10, side: -1, setback: 17 },
    shrines: [
      { cp: 27, off: 12, side: 1, kind: 'hanuman' },
      { cp: 30, off: 8, side: -1, kind: 'shiv' },
      { cp: 23, off: 5, side: 1, kind: 'hanuman' },
      { cp: 7, off: 30, side: -1, kind: 'hanuman' },
      { cp: 18, off: -40, side: 1, kind: 'shiv' },
      { cp: 13, off: -18, side: -1, kind: 'shiv' },
      { cp: 32, off: 6, side: 1, kind: 'hanuman' },
    ],
  },

  // Stations straddle the road at these positions (control point + metres).
  stations: [
    { at: [2, 42], name: 'CYBER CITY', hindi: 'साइबर सिटी', line: 'rapid' },
    { at: [7, 20], name: 'SIKANDERPUR', hindi: 'सिकंदरपुर', line: 'interchange' },
    { at: [11, 30], name: 'IFFCO CHOWK', hindi: 'इफको चौक', line: 'yellow' },
    { at: [13, 20], name: 'M.G. ROAD', hindi: 'एम. जी. रोड', line: 'yellow' },
  ],
};
