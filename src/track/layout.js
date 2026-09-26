// Track layout for "Auto Rush: Gurugram Grand Prix".
// Coordinates are metres: +X = east, +Z = south. The route is a figure-8:
// the Cyber City start straight runs east, loops clockwise through
// Golf Course Road and MG Road, climbs the flyover heading north (crossing
// OVER the start straight), then loops anticlockwise through old Gurgaon.

export const LAYOUT = {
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
  elevation: [
    { cp: 17, off: 0, y: 0 },
    { cp: 18, off: 10, y: 0 },
    { cp: 19, off: 0, y: 9.5 },
    { cp: 20, off: 0, y: 9.5 },
    { cp: 21, off: 5, y: 0 },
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

  // Stations straddle the road at these positions (control point + metres).
  stations: [
    { at: [2, 42], name: 'CYBER CITY', hindi: 'साइबर सिटी', line: 'rapid' },
    { at: [7, 20], name: 'SIKANDERPUR', hindi: 'सिकंदरपुर', line: 'interchange' },
    { at: [11, 30], name: 'IFFCO CHOWK', hindi: 'इफको चौक', line: 'yellow' },
    { at: [13, 20], name: 'M.G. ROAD', hindi: 'एम. जी. रोड', line: 'yellow' },
  ],
};
