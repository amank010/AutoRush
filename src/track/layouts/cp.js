import { realRoute } from '../route.js';

// Connaught Place, traced from the real road map (OpenStreetMap). The lap
// starts on the Outer Circle's east side and runs clockwise to Janpath,
// turns up Radial Road 1 past Palika Bazar, goes round the Inner Circle and
// Central Park, out along Radial Road 3, up Chelmsford Road to New Delhi
// railway station, over the station flyover across the tracks, down
// Bhavbhuti Marg on the Ajmeri Gate side and back to the Outer Circle by
// Vivekanand Marg (the old Minto Road side). Real distances scaled by 0.56.

const geo = { origin: [14700, -18450], scale: 0.56 };

const { points, marks: m } = realRoute({
  ...geo,
  radius: 30,
  waypoints: [
    // Outer Circle, east side, clockwise (start)
    [14968, -18010, { mark: 'start' }],
    [14950, -17905],
    [14917, -17830, { r: 60 }],
    [14850, -17752, { r: 60, mark: 'outerSE' }],
    [14768, -17701, { r: 60 }],
    [14660, -17680, { r: 22, mark: 'janpath' }],
    // left up Radial Road 1 (Janpath) past Palika Bazar
    [14634, -17790, { mark: 'palika' }],
    [14640, -17880, { r: 26, mark: 'innerS' }],
    // the Inner Circle, round Central Park
    [14566, -17908, { r: 45 }],
    [14525, -17982, { r: 45, mark: 'innerW' }],
    [14540, -18062, { r: 26, mark: 'radial3' }],
    // out along Radial Road 3, a short run of the Outer Circle
    [14440, -18130],
    [14395, -18172, { r: 30, mark: 'outerNW' }],
    [14460, -18240, { r: 40 }],
    [14515, -18300, { r: 26, mark: 'chelmsford' }],
    // Chelmsford Road north to New Delhi station (Paharganj side)
    [14518, -18600],
    [14527, -19005, { mark: 'station' }],
    [14530, -19170, { mark: 'ramp0' }],
    [14536, -19284, { r: 30, mark: 'flyover' }],
    // the station flyover, east over the tracks
    [14801, -19337, { mark: 'flyTop' }],
    [14990, -19372, { r: 26, mark: 'ramp1' }],
    [15048, -19279, { r: 24, mark: 'ajmeri' }],
    // Bhavbhuti Marg south, Vivekanand Marg back to CP
    [15041, -19137],
    [15025, -18925, { mark: 'bhavbhuti' }],
    [15007, -18682],
    [14995, -18527, { r: 30, mark: 'minto' }],
    [14843, -18289, { r: 30, mark: 'outerNE' }],
    [14914, -18177, { r: 60 }],
  ],
});

const FLY_Y = 8.6;

export const CP = {
  id: 'cp',
  city: 'delhi',
  rev: 1,
  // (Connaught Place itself, at its real size, is its own track now: cpc.js)
  name: 'NEW DELHI STATION',
  short: 'New Delhi Station',
  tag: 'NDLS', // (a short label where room is tight: the lobby's track buttons)
  tagline: 'From the CP circles over the New Delhi station flyover, back under Minto Bridge',
  halfWidth: 8, // the CP circles and Chelmsford Road
  sampleSpacing: 1.0,
  // Connaught Place: white plaster, grey stone, heritage lamps
  env: { paver: 'granite', ground: [0.88, 0.96, 0.8], lamps: 'heritage', treeScale: 1.15, lowrise: 'colonial', shopSides: 'colonial', foliage: [0.68, 0.84, 0.66], road: 'smooth', sideWalks: true, gapTrees: 0.4, kerb: 'cp' },
  geo,
  points,
  marks: m,
  startBanner: 'banner_start_delhi',

  // the station flyover: up off Chelmsford Road, over the platforms, down
  // to the Ajmeri Gate side
  elevation: [
    { cp: m.ramp0, off: -30, y: 0 },
    { cp: m.flyover, off: 22, y: FLY_Y },
    { cp: m.flyTop, off: 45, y: FLY_Y },
    { cp: m.ramp1, off: -6, y: 0 },
  ],

  zones: [
    { name: 'outerE', kind: 'cpOuter', from: [m.outerNE, 0], to: [m.janpath, 0], style: 'boulevard' },
    { name: 'radial1', kind: 'cpInner', from: [m.janpath, 0], to: [m.radial3, 15], style: 'boulevard' },
    { name: 'outerW', kind: 'cpOuter', from: [m.radial3, 15], to: [m.chelmsford, 20], style: 'boulevard' },
    { name: 'paharganj', kind: 'paharganj', from: [m.chelmsford, 20], to: [m.station, -60], style: 'bazaar' },
    { name: 'station', kind: 'station', from: [m.station, -60], to: [m.ramp1, 0], style: 'flyover' },
    { name: 'ajmeri', kind: 'ajmeri', from: [m.ramp1, 0], to: [m.minto, 0], style: 'boulevard' },
    { name: 'minto', kind: 'cpEdge', from: [m.minto, 0], to: [m.outerNE, 0], style: 'boulevard' },
  ],

  // Minto Bridge: the road dips under the railway bridge on the way back to
  // CP (the famous underpass that floods every monsoon)
  underpasses: [{ from: [m.minto, 22], to: [m.minto, 128], depth: 4.6, roof: [[m.minto, 54], [m.minto, 96]], name: 'MINTO BRIDGE', rail: true }],

  // Chelmsford Road and Bhavbhuti Marg have a median; the circles are one-way
  dividedRoads: [
    { from: [m.chelmsford, 40], to: [m.ramp0, -40] },
    { from: [m.ajmeri, 30], to: [m.minto, -25] },
  ],
  metro: null,
  stations: [],

  delhi: {
    cpRings: { centre: [14648, -18001], inner: 124, outer: 320 },
    flag: { at: [14660, -18010] },
    palika: { at: [14585, -17790] },
    newDelhiStation: { paharganj: [14600, -19060], ajmeri: [14860, -19000] },
    ajmeriGate: { at: [15070.7, -19489], deg: -39 },
    towers: [
      { at: [14527, -17643], kind: 'jeevan' },
      { at: [15060, -17700], kind: 'round' },
    ],
    rails: true,
    metro: true,
  },

  mapLabels: [['CONNAUGHT PLACE', 14660, -17560], ['PALIKA BAZAR', 14480, -17790], ['NEW DELHI STN', 14700, -19450], ['PAHARGANJ', 14280, -18900], ['AJMERI GATE', 15150, -19200], ['JANPATH', 14560, -17560]],

  cityBounds: { minX: -380, maxX: 420, minZ: -640, maxZ: 560 },
  cityFill: { style: 'delhi', density: 0.75, towers: 0.12 },

  decor: {
    flyoverBanners: [{ at: [m.flyTop, 0], key: 'banner_ndls' }],
    hoardings: [
      { cp: m.station, off: -120, side: -1, key: 'bb_chai' },
      { cp: m.bhavbhuti, off: 20, side: -1, key: 'bb_samosa' },
      { cp: m.minto, off: 20, side: -1, key: 'bb_autorush' },
    ],
    gantries: [
      { cp: m.chelmsford, off: 80, boards: ['g_ndls'] },
      { cp: m.bhavbhuti, off: -40, boards: ['g_ajmeri'] },
    ],
    slogans: [
      { cp: m.chelmsford, off: 140, key: 'sl_delhi_lane' },
      { cp: m.bhavbhuti, off: 60, key: 'sl_speed' },
      { cp: m.minto, off: 40, key: 'sl_delhi_belt' },
    ],
    speedSigns: [[m.janpath, -40], [m.chelmsford, -30], [m.ajmeri, 20], [m.minto, -30]],
    shrines: [
      { cp: m.bhavbhuti, off: 40, side: -1, kind: 'hanuman' },
    ],
  },
};
