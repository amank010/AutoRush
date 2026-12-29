import { realRoute } from '../route.js';

// Mahipalpur Junction, traced from the real road map (OpenStreetMap) at the
// Delhi end of NH-48, beside the airport. Clockwise: out of the Rangpuri
// hairpin and up onto the elevated Mahipalpur Flyover, a long sweeping
// climb north-east, down to the junction and right along Abdul Gaffar Khan
// Marg, then right again into the lanes of Mahipalpur village and back
// down to Rangpuri. Real distances scaled by 0.9.

const geo = { origin: [5150, -8120], scale: 0.9 };

const { points, marks: m } = realRoute({
  ...geo,
  radius: 30,
  waypoints: [
    // --- Mahipalpur village main lane (heading west-south-west)
    [5441, -8183, { mark: 'start' }],
    [5350, -8142],
    [5270, -8101, { mark: 'lane1' }],
    [5195, -8068],
    [5114, -8007, { mark: 'lane2' }],
    [5046, -7958],
    [4967, -7914, { mark: 'lane3' }],
    // --- the Rangpuri hairpin onto NH-48 northbound
    [4599, -7718, { r: 30, mark: 'rangpuri' }],
    [4680, -7915, { mark: 'ramp0' }],
    [4740, -8062, { mark: 'fly0' }],
    // --- the Mahipalpur Flyover (elevated, sweeping right)
    [4789, -8141, { r: 120 }],
    [4857, -8208, { r: 120, mark: 'fly1' }],
    [5042, -8310, { mark: 'fly2' }],
    [5189, -8394, { mark: 'down0' }],
    // --- down to the junction, right onto Abdul Gaffar Khan Marg
    [5330, -8500, { r: 30, mark: 'junction' }],
    [5480, -8418, { mark: 'agk' }],
    [5644, -8332],
    // --- right into the village
    [5686, -8281, { r: 28, mark: 'village' }],
    [5609, -8237],
    [5529, -8210, { mark: 'lane0' }],
  ],
});

// Put the shared start/finish beyond the gali's rejoin, with ~60 m of main
// road before the line (and room for the grid). Otherwise the shortcut's
// mapped lap progress crosses zero while the auto is still inside the gali.
// Rotate the existing spline points and their marks together so the road,
// elevation and named scenery stay in the same physical places.
const finishCp = m.lane1 + 3;
points.push(...points.splice(0, finishCp));
for (const name of Object.keys(m)) m[name] = (m[name] - finishCp + points.length) % points.length;

export const MAHIPALPUR = {
  id: 'mahipalpur',
  city: 'gurugram',
  rev: 3, // 3: real road widths, underpasses and crests (best laps from before are kept apart)
  name: 'MAHIPALPUR JUNCTION',
  short: 'Mahipalpur',
  tagline: 'The elevated Mahipalpur Flyover, then down into the village lanes',
  halfWidth: 7,
  sampleSpacing: 1.0,
  // an urban village: brick and patchy plaster, dust
  env: { paver: 'interlock', ground: [1.09, 0.97, 0.82], lowrise: 'brick', shopSides: 'brick', foliage: [1.08, 1.0, 0.8], lamps: 'gurugram', gapTrees: 0.3, road: 'smooth', sideWalks: true },
  geo,
  points,
  marks: m,

  elevation: [
    { cp: m.ramp0, off: -20, y: 0 },
    { cp: m.fly0, off: 60, y: 9.2 },
    { cp: m.fly2, off: 0, y: 9.2 },
    { cp: m.down0, off: 40, y: 0 },
  ],

  zones: [
    { name: 'village', kind: 'bazaar', from: [m.village, 25], to: [m.rangpuri, -20], style: 'bazaar' },
    { name: 'greenbelt', kind: 'greenbelt', from: [m.rangpuri, -20], to: [m.ramp0, 0], style: 'boulevard' },
    { name: 'elevated', kind: 'highwayEdge', from: [m.ramp0, 0], to: [m.down0, 40], style: 'flyover' },
    { name: 'aerocity', kind: 'aerocity', from: [m.down0, 40], to: [m.village, 25], style: 'boulevard' },
  ],

  // place names on the minimap (real metres)
  mapLabels: [['MAHIPALPUR', 5330, -7990], ['RANGPURI', 4480, -7640], ['AEROCITY', 4900, -8620], ['NH-48', 4930, -8420], ['A.G. KHAN MARG', 5640, -8440]],

  // the village galis (on the map): off A.G. Khan Marg by the junction,
  // through the lanes of Mahipalpur and out before the start/finish.
  // Shorter, but four tight corners.
  shortcuts: [
    {
      name: 'MAHIPALPUR GALI',
      halfWidth: 3.4,
      radius: 7,
      houses: true,
      way: [[5427, -8429], [5419, -8403], [5411, -8378], [5402, -8353], [5396, -8331], [5370, -8330], [5343, -8330], [5339, -8310], [5314, -8307], [5287, -8307], [5273, -8293], [5272, -8267], [5272, -8240], [5271, -8213], [5271, -8186], [5271, -8159], [5270, -8132], [5270, -8119]],
    },
  ],

  // the junctions too wide for the side streets' own rules (world/junctions.js), as wide as the roads
  // that leave there (world/gurugramPlan.js ROADS): the highway's Gurugram side at the hairpin, the
  // road off to Aerocity and the terminals before the ramp, and the highway itself, straight on for
  // Delhi where the lap turns right at the crossing
  mouths: [
    { at: [m.rangpuri, 21], side: -1, span: 13.5, reach: 16 },
    { at: [m.ramp0, -26.5], side: -1, span: 7.5, reach: 17 },
    { at: [m.junction, -8], side: -1, span: 23, reach: 27 },
  ],
  dividedRoads: [
    { from: [m.down0, 45], to: [m.junction, -30] },
    { from: [m.agk, -24], to: [m.village, -30] }, // (opens just after the village gali)
  ],
  metro: null,
  stations: [],
  landmarks: { atc: { at: [m.fly1, 0], side: -1, dist: 170 } },
  cityBounds: { minX: -560, maxX: 560, minZ: -560, maxZ: 560 },
  // an urban village and the airport's edge: low, green, a few hotel towers
  // (its surroundings from the real map and Street View: world/gurugram.js; no made-up city round it)
  gurugram: true,
  streetChunk: 400,
  cityFill: { density: 0, towers: 0, glass: 0, places: false },

  decor: {
    hoardings: [
      { cp: m.lane1, off: 0, side: -1, key: 'bb_samosa' },
      { cp: m.fly0, off: -40, side: -1, out: 19, key: 'bb_realestate' }, // (these three past the highway's other carriageway)
      { cp: m.fly1, off: 40, side: -1, out: 20, key: 'bb_autorush' },
      { cp: m.junction, off: -60, side: -1, out: 25, key: 'bb_bollywood' },
      { cp: m.agk, off: 0, side: -1, key: 'bb_chai' },
    ],
    // (what each says: world/gurugramSheet.js GUIDES; the ramp's and the second one's are on the foot bridges by them)
    gantries: [
      { cp: m.fly2, off: 0, boards: ['g_chowk'] },
      { cp: m.agk, off: 30, boards: [] },
    ],
    slogans: [
      { cp: m.start, off: -30, key: 'sl_horn' },
      { cp: m.lane2, off: 0, key: 'sl_slow' },
      { cp: m.fly1, off: 0, key: 'sl_lane' },
      { cp: m.agk, off: -20, key: 'sl_speed' },
    ],
    speedSigns: [[m.lane3, 20], [m.fly2, 20], [m.junction, -50], [m.village, -40]],
    temple: { cp: m.lane2, off: 15, side: 1, setback: 15, board: 'temple_shiv_big', name: 'Shiv Mandir' },
    shrines: [
      { cp: m.lane1, off: 20, side: -1, kind: 'hanuman' },
      { cp: m.lane3, off: -10, side: 1, kind: 'shiv' },
      { cp: m.agk, off: 40, side: -1, kind: 'hanuman' },
    ],
  },
};
