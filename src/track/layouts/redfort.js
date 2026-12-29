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
  env: { paver: 'interlock', ground: [1.0, 0.9, 0.8], lowrise: 'brick', shopSides: 'brick', foliage: [0.78, 0.86, 0.7], road: 'smooth', sideWalks: true, gapTrees: 0.5 },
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
    // the walls on their real line (OpenStreetMap's: the Lahori Gate in the
    // west, the Delhi Gate in the south, the river side set well back from the
    // Ring Road), but for the north corner, drawn in from the lap, which runs
    // closer there than the real road; river: the edges the palaces stand over
    redFort: {
      lahori: [16511, -20555],
      delhiGate: [16652, -20149],
      walls: [[16503, -20531], [16482, -20235], [16557, -20150], [16886, -20128], [16970, -20206], [16985, -20381], [16997, -20581], [16999, -20682], [16984, -20837], [16909, -20903], [16742, -21004], [16670, -21004], [16610, -20963], [16527, -20885]],
      river: [5, 6],
      palaces: [
        { at: [16977, -20404], w: 20, d: 16, h: 6.6, bays: 5 }, // Mumtaz Mahal
        { at: [16984, -20531], w: 33, d: 16, h: 7.4, bays: 5, roof: 'kiosks' }, // Rang Mahal
        { at: [16990, -20581], w: 14, d: 15, h: 6.6, bays: 3, burj: true }, // Khas Mahal and the Muthamman Burj
        { at: [16989, -20619], w: 20, d: 15, h: 7, bays: 5, roof: 'kiosks' }, // Diwan-i-Khas
        { at: [16979, -20657], w: 15, d: 18, h: 5.6, bays: 3, roof: 'low' }, // the Hammam
        { at: [16943, -20660], w: 10, d: 13, h: 9.5, bays: 3, roof: 'domes', back: 26 }, // Moti Masjid, behind it
      ],
      court: { half: 14 },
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
      { cp: m.start, off: 60, boards: ['g_lalqila'] },
      { cp: m.ring, off: -60, boards: ['g_rajghat'] },
      { cp: m.nishadraj, off: 20, boards: ['g_jama'] },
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
