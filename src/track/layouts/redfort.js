import { realRoute } from '../route.js';

// Lal Qila, traced from the real road map (OpenStreetMap): a lap round the
// Red Fort. North up Netaji Subhash Marg past Chandni Chowk and the Lahori
// Gate, right at Tulsi Das Chowk and under the railway bridge to the Hanuman
// Mandir junction, along Mahatma Gandhi Marg on the Yamuna side, south down
// the Ring Road behind the fort to Shantivan, west on Nishadraj Marg and
// back up through Daryaganj past the fort's Delhi Gate.
// Real distances scaled by 0.67.

const geo = { origin: [16700, -20500], scale: 0.67 };

const { points, marks: m } = realRoute({
  ...geo,
  radius: 30,
  waypoints: [
    // Netaji Subhash Marg, north past the Lahori Gate (start)
    [16295, -20330, { mark: 'start' }],
    [16300, -20430],
    [16316, -20565, { mark: 'lahori' }],
    [16334, -20720],
    [16336, -20833, { r: 60 }],
    [16300, -20940, { r: 50, mark: 'nsmTop' }],
    [16273, -21010, { r: 26, mark: 'spm' }],
    // Shyama Prasad Mukherji Marg, under the railway to Hanuman Mandir
    [16410, -21006],
    [16462, -21045, { r: 24, mark: 'railBridge' }],
    [16476, -21140, { r: 26, mark: 'hanuman' }],
    [16541, -21200, { r: 26 }],
    // Mahatma Gandhi Marg round the north of the fort, the Yamuna side
    [16700, -21119, { mark: 'salimgarh' }],
    [16800, -21044],
    [16964, -20939, { r: 60, mark: 'ringNE' }],
    [17140, -20752, { r: 60 }],
    [17140, -20400, { mark: 'ring' }],
    [17135, -19996, { r: 30, mark: 'shantivan' }],
    // Nishadraj Marg west by Shantivan, back to Netaji Subhash Marg
    [17049, -19936],
    [16886, -19922, { mark: 'nishadraj' }],
    [16692, -19930],
    [16559, -19879, { r: 30, mark: 'daryaganj' }],
    [16447, -20011],
    [16370, -20127, { mark: 'delhiGate' }],
    [16300, -20240, { r: 40 }],
  ],
});

export const REDFORT = {
  id: 'redfort',
  city: 'delhi',
  rev: 1,
  name: 'LAL QILA CIRCUIT',
  short: 'Red Fort',
  tagline: 'Old Delhi: past Chandni Chowk and the Lahori Gate, round the Red Fort walls',
  halfWidth: 8.5, // Netaji Subhash Marg and the Ring Road
  sampleSpacing: 1.0,
  // Old Delhi: brick, dust and wires
  env: { paver: 'interlock', ground: [1.0, 0.9, 0.8], lowrise: 'brick', shopSides: 'brick', foliage: [1.0, 0.96, 0.84] },
  geo,
  points,
  marks: m,
  startBanner: 'banner_start_delhi',
  elevation: [],

  zones: [
    // the fort is on the driver's right all the way round; Old Delhi on the left
    { name: 'chandni', kind: 'oldDelhi', from: [m.delhiGate, 40], to: [m.nsmTop, 0], style: 'bazaar' },
    { name: 'kelaGhat', kind: 'oldDelhi', from: [m.nsmTop, 0], to: [m.hanuman, 30], style: 'boulevard' },
    { name: 'yamuna', kind: 'fortGreen', from: [m.hanuman, 30], to: [m.shantivan, 0], style: 'boulevard' },
    { name: 'shantivan', kind: 'fortGreen', from: [m.shantivan, 0], to: [m.daryaganj, 0], style: 'boulevard' },
    { name: 'daryaganj', kind: 'oldDelhi', from: [m.daryaganj, 0], to: [m.delhiGate, 40], style: 'boulevard' },
  ],

  // a lane across the lawns between Netaji Subhash Marg and the fort's
  // moat (on the map), cutting the corner onto S.P. Mukherji Marg
  shortcuts: [
    {
      name: 'LAL QILA LAWNS',
      halfWidth: 3.8,
      radius: 10,
      houses: false,
      way: [[16357, -20773], [16382, -20799], [16399, -20828], [16404, -20861], [16399, -20894], [16390, -20928], [16399, -20961], [16409, -20988]],
    },
  ],

  dividedRoads: [
    { from: [m.ringNE, 70], to: [m.shantivan, -40] },
    { from: [m.daryaganj, 40], to: [m.delhiGate, 30] },
  ],
  metro: null,
  stations: [],

  delhi: {
    // the walls' real line (an elongated octagon: the Lahori Gate in the
    // west wall, the Delhi Gate in the south, the east wall above the old
    // Yamuna bank along the Ring Road); OpenStreetMap's outline is the
    // whole site, lawns and all, right up to the roads
    redFort: {
      lahori: [16511, -20555],
      delhiGate: [16652, -20149],
      walls: [[16510, -20843], [16610, -20948], [16924, -20896], [17088, -20724], [17088, -20209], [17028, -20149], [16570, -20149], [16510, -20209]],
    },
    jamaMasjid: { at: [15997, -19979] },
    railBridge: true,
    rails: true,
    metro: true,
  },

  mapLabels: [['RED FORT', 16720, -20560], ['CHANDNI CHOWK', 16050, -20600], ['JAMA MASJID', 16000, -19900], ['DARYAGANJ', 16420, -19820], ['SHANTIVAN', 17020, -19860], ['RING ROAD', 17260, -20420]],

  cityBounds: { minX: -440, maxX: 460, minZ: -620, maxZ: 560 },
  cityFill: { style: 'oldDelhi', density: 0.8 },

  decor: {
    hoardings: [
      { cp: m.salimgarh, off: 0, side: -1, key: 'bb_chai' },
      { cp: m.ring, off: 40, side: -1, key: 'bb_bollywood' },
    ],
    gantries: [
      { cp: m.start, off: 60, signs: ['rs_redfort'] },
      { cp: m.ring, off: -60, signs: ['rs_ringroad'] },
      { cp: m.nishadraj, off: 20, signs: ['rs_daryaganj'] },
    ],
    slogans: [
      { cp: m.salimgarh, off: 40, key: 'sl_delhi_lane' },
      { cp: m.ring, off: 60, key: 'sl_delhi_belt' },
      { cp: m.nishadraj, off: -30, key: 'sl_horn' },
    ],
    speedSigns: [[m.spm, -40], [m.hanuman, -30], [m.shantivan, -40], [m.daryaganj, -30]],
    temple: { cp: m.lahori, off: -20, side: -1, setback: 6, board: 'temple_jain', name: 'Jain Lal Mandir' },
    shrines: [
      { cp: m.hanuman, off: 20, side: -1, kind: 'hanuman' },
      { cp: m.delhiGate, off: 0, side: -1, kind: 'shiv' },
    ],
  },
};
