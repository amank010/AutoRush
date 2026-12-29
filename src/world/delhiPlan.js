/**
 * What stands along Delhi's five laps, in the order the driver meets it: from the map (OpenStreetMap),
 * the photographs of each street and, where Google has it, Street View (December 2026; looked at,
 * never used as textures). Written as gurugramPlan.js, whose notes say what each row is; the kinds
 * are in delhiBlocks.js, gurugramTowers.js and gurugramShops.js. The great set pieces (the protest,
 * Parliament, India Gate, the Red Fort, New Delhi station, Connaught Place's circles) are where
 * they always were: delhi.js and cpReal.js. The laps themselves are unchanged.
 */
const row = (a, b, step, side, kind, plot = {}, how = {}) => {
  const out = [];
  for (let s = a; s <= b; s += step) out.push([s, side, kind, typeof plot === 'function' ? plot(out.length) : plot, typeof how === 'function' ? how(out.length) : how]);
  return out;
};
const two = (list, sides = [-1, 1]) => list.flatMap(([a, b, o]) => sides.map((sg) => [a, b, sg, o]));
/** Paharganj's and Ajmeri Gate's hotels, by turns. */
const HOTELS = ['h_runway', 'h_udaan', 'h_safar', 'h_chandra', 'h_neel', 'h_mor', 'h_shiv', 'h_aram'], UPS = ['u_hotel1', 'u_rooms', 'u_hotel2', 'u_hotel5', 'u_hotel3', 'u_bar', 'u_hotel4', 'u_rooms'];
const inn = (k) => ({ n: 3 + ((k * 5) % 3), sign: HOTELS[(k * 3) % 8], up: UPS[(k * 3) % 8] });

export const PLOTS = {
  sansad: [
    // ---- Jantar Mantar Road: bungalows deep in their gardens, Kerala House among them
    [330, -1, 'bungalow', { w: 30, set: 17 }],
    [372, 1, 'bungalow', { w: 26, set: 18 }],
    [388, -1, 'bungalow', { w: 26, set: 19 }],
    [438, 1, 'bhawan', { w: 46, d: 16, set: 14 }, { n: 3, col: '#efe9dc', base: '#c7a184', plain: true, dome: 0, mid: 5 }],
    [452, -1, 'bungalow', { w: 32, set: 17 }],
    [505, 1, 'bungalow', { w: 28, set: 18 }],
    [516, -1, 'bungalow', { w: 26, set: 18 }],
    [566, 1, 'bungalow', { w: 30, set: 16 }],
    [574, -1, 'bungalow', { w: 26, set: 17 }],
    // ---- Raisina Road: Shastri Bhawan and Krishi Bhawan on the left, the press's bungalows across
    [700, -1, 'bhawan', { w: 92, d: 24, set: 13 }, { n: 6, label: 'l_shastri', dome: 2, mid: 8 }],
    [856, -1, 'bhawan', { w: 104, d: 26, set: 14 }, { n: 5, label: 'l_krishi', dome: 2, mid: 9 }],
    [676, 1, 'bungalow', { w: 28, set: 15 }],
    [724, 1, 'bungalow', { w: 26, set: 17 }],
    [775, 1, 'office', { w: 44, d: 20, set: 13 }, { n: 6, style: 'grid', tint: 'smoke', col: '#cdbd9f' }],
    [830, 1, 'bungalow', { w: 30, set: 16 }],
    [884, 1, 'bungalow', { w: 26, set: 15 }],
    // ---- Red Cross Road: the scientists' offices facing Parliament
    [1008, 1, 'bhawan', { w: 66, d: 20, set: 12 }, { n: 5, col: '#e3d6bb', base: '#b0705a', plain: true, dome: 0 }],
    [1090, 1, 'bungalow', { w: 30, set: 15 }],
    [1142, 1, 'bungalow', { w: 26, set: 16 }],
    // ---- Sansad Marg: Parivahan Bhawan, the Press Trust, the Reserve Bank; Broadcasting House opposite
    [1268, 1, 'bhawan', { w: 56, d: 24, set: 10 }, { n: 6, label: 'l_parivahan', col: '#d8cdb8', base: '#b6a78c', plain: true, dome: 0, mid: 6 }],
    [1334, 1, 'office', { w: 50, d: 20, set: 9 }, { n: 7, style: 'fins', tint: 'smoke', col: '#cfc3ab', label: 'l_press' }],
    [1428, 1, 'rbi', { w: 84, d: 26, set: 9 }],
    [1466, -1, 'akash', { w: 88, d: 28, set: 14 }],
    [1546, 1, 'bhawan', { w: 72, d: 22, set: 10 }, { n: 6, col: '#e0cfa9', base: '#a8604a', dome: 0, mid: 6 }],
    [1572, -1, 'bhawan', { w: 60, d: 20, set: 12 }, { n: 5, col: '#e6dcc4', base: '#bb8a6e', plain: true, dome: 0, mid: 6 }],
    [1650, -1, 'bhawan', { w: 72, d: 24, set: 11 }, { n: 5, col: '#dccfb2', base: '#a8604a', plain: true, dome: 0 }],
    [1640, 1, 'office', { w: 56, d: 22, set: 10 }, { n: 8, style: 'ribbon', tint: 'smoke', col: '#c9bb9f' }],
    [1812, -1, 'bhawan', { w: 72, d: 24, set: 12 }, { n: 6, label: 'l_patel', col: '#e4d5b2', base: '#a65a44', dome: 1 }],
    [1800, 1, 'office', { w: 44, d: 22, set: 11 }, { n: 9, style: 'grid', tint: 'dark', col: '#cfc5b0', board: 'bank1' }],
    [1862, 1, 'office', { w: 48, d: 24, set: 10 }, { n: 11, style: 'core', tint: 'smoke', col: '#b98a6c' }],
    [1896, -1, 'office', { w: 52, d: 22, set: 10 }, { n: 7, style: 'panel', tint: 'blue', col: '#dedbd2', board: 'bank2' }],
    [1930, 1, 'office', { w: 44, d: 22, set: 10 }, { n: 8, style: 'ribbon', tint: 'bronze', col: '#d5c4a2' }],
    [1962, -1, 'office', { w: 40, d: 22, set: 9 }, { n: 9, style: 'fins', tint: 'smoke', col: '#d2cab9' }],
    [2016, 1, 'quarter', { w: 46, d: 12, set: 8 }, { n: 3, col: '#c98f74' }],
    [2030, -1, 'bhawan', { w: 78, d: 24, set: 10 }, { n: 5, col: '#e9dfc9', base: '#c49a7c', plain: true, dome: 0 }],
    [2106, -1, 'kendra', { set: 13 }],
  ],
  kartavya: [
    // ---- Kartavya Path: the new Bhavans and the old ministry stand back beyond the trees
    // ---- the hexagon: the princes' houses in their gardens
    [742, 1, 'mansion', { w: 66, set: 18 }, { red: 1, label: '' }],
    [935, 1, 'mansion', { w: 70, set: 16 }, { label: 'l_jaipur', red: 1, dome: '#cdb79a' }],
    [1012, 1, 'bhawan', { w: 62, d: 20, set: 20 }, { n: 6, col: '#e4d3ae', base: '#a8604a', dome: 0 }],
    [1118, 1, 'bhawan', { w: 58, d: 20, set: 18 }, { n: 5, col: '#e8ddc6', base: '#b5745c', plain: true, dome: 0 }],
    [1196, 1, 'mansion', { w: 72, set: 18 }, { col: '#e8dabb' }],
    [1342, 1, 'mansion', { w: 68, set: 15 }, { label: 'l_baroda' }],
    [1420, 1, 'quarter', { w: 52, d: 14, set: 18 }, { n: 4, col: '#d3a68a' }],
    [1476, 1, 'mansion', { w: 66, set: 18 }, { col: '#ecdcb8', base: '#b06a52' }],
    // ---- Dr Rajendra Prasad Road: three Kartavya Bhavans, the National Archives, Shastri and Krishi Bhawan; bungalows across
    [1656, -1, 'ccs', { w: 64, d: 30, set: 9 }, { n: 6 }],
    [1731, -1, 'ccs', { w: 64, d: 30, set: 9 }, { n: 6 }],
    [1807, -1, 'ccs', { w: 64, d: 30, set: 9 }, { n: 6 }],
    [1918, -1, 'mansion', { w: 52, d: 24, set: 14 }, { col: '#e2c9a0', dome: '#c98f74' }],
    [2002, -1, 'bhawan', { w: 88, d: 24, set: 10 }, { n: 6, label: 'l_shastri', dome: 2, mid: 8 }],
    [2080, -1, 'bhawan', { w: 44, d: 26, set: 10 }, { n: 5, label: 'l_krishi', dome: 1, mid: 7 }],
    ...row(1618, 1866, 41, 1, 'bungalow', (k) => ({ w: 24 + (k % 3) * 3, set: 14 + (k % 2) * 2 })),
    [1912, 1, 'office', { w: 46, d: 26, set: 16 }, { n: 13, style: 'grid', tint: 'smoke', col: '#d9d2c4' }],
    [1966, 1, 'bungalow', { w: 28, set: 15 }],
    [2012, 1, 'bungalow', { w: 28, set: 16 }],
    [2062, 1, 'bungalow', { w: 26, set: 15 }],
  ],
  redfort: [
    // ---- Netaji Subhash Marg: the old city's fronts, the great bazaars across from the fort
    [2406, -1, 'haveli', { w: 42, set: 3 }, { list: 'CHANDNI' }],
    [2448, -1, 'haveli', { w: 40, set: 3 }, { list: 'CHANDNI', tall: 3 }],
    [40, -1, 'haveli', { w: 42, set: 3 }, { list: 'CHANDNI', tall: 2.2 }],
    [83, -1, 'haveli', { w: 40, set: 3 }, { list: 'CHANDNI', tall: 3.1 }],
    [236, -1, 'market', { w: 60, d: 12, set: 3 }, { list: 'ELECTRO', tall: 1.3, unit: 4 }],
    [298, -1, 'market', { w: 60, d: 12, set: 3 }, { list: 'ELECTRO', tall: 1.1, unit: 4 }],
    [356, -1, 'haveli', { w: 46, set: 3 }, { list: 'CHANDNI', tall: 2.6 }],
    [398, -1, 'haveli', { w: 32, set: 3 }, { list: 'CHANDNI', tall: 2 }],
    // ---- under the Lothian and the railway bridges: rail offices of brick
    [512, -1, 'quarter', { w: 46, set: 7 }, { n: 2 }],
    [560, -1, 'quarter', { w: 34, set: 8 }, { n: 2, col: '#b9805f' }],
    // ---- the Ring Road: nothing but trees, the fort's own wall across it
    // ---- Shantivan to Daryaganj: the public works' long blocks
    [1782, -1, 'quarter', { w: 62, d: 14, set: 11 }, { n: 3, col: '#c4886a' }],
    [1862, -1, 'quarter', { w: 56, d: 14, set: 10 }, { n: 3, col: '#d3a487' }],
    // ---- Daryaganj: books and paper, surgical goods, old hotels, by the divided road
    [2110, -1, 'haveli', { w: 44, set: 4 }, { list: 'DARYA', tall: 2.8, now: 0.6 }],
    [2154, -1, 'inn', { w: 15, set: 4 }, inn(2)],
    [2184, -1, 'haveli', { w: 44, set: 4 }, { list: 'DARYA', tall: 3.1, now: 0.6 }],
    [2229, -1, 'sco', { w: 40, d: 15, set: 5 }, { list: 'DARYA', unit: 7, n: 3 }],
    [2272, -1, 'haveli', { w: 42, set: 4 }, { list: 'DARYA', tall: 2.7, now: 0.5 }],
    [2314, -1, 'inn', { w: 14, set: 4 }, inn(5)],
    [2344, -1, 'haveli', { w: 38, set: 4 }, { list: 'DARYA', tall: 2.4, now: 0.4 }],
    [2126, 1, 'sco', { w: 46, d: 15, set: 6 }, { list: 'DARYA', unit: 7.4, n: 3 }],
    [2176, 1, 'haveli', { w: 44, set: 4 }, { list: 'DARYA', tall: 3, now: 0.7 }],
    [2224, 1, 'haveli', { w: 44, set: 4 }, { list: 'DARYA', tall: 2.6, now: 0.6 }],
    [2270, 1, 'sco', { w: 40, d: 15, set: 6 }, { list: 'DARYA', unit: 6.8, n: 3 }],
  ],
  cp: [
    // ---- Chelmsford Road, Paharganj's edge: hotels over the shops, one against the next
    ...row(752, 1064, 39, -1, 'market', (k) => ({ w: 25, set: 3 + (k % 3 === 2 ? 1 : 0) }), (k) => ({ list: 'PAHAR', tall: [2.2, 1.6, 2.6][k % 3], inn: k % 2 })),
    ...row(771.5, 1050, 39, -1, 'inn', (k) => ({ w: 13, set: 3 }), inn),
    ...row(752, 1010, 52, 1, 'market', (k) => ({ w: 38, set: 4 }), (k) => ({ list: 'PAHAR', tall: [1.5, 2.3, 2][k % 3], inn: 1 })),
    ...row(779, 1000, 52, 1, 'inn', () => ({ w: 13, set: 4 }), (k) => inn(k + 4)),
    // ---- Ajmeri Gate and Bhavbhuti Marg: Kamla Market's shops, the tower by the station, rail quarters
    [1586, -1, 'market', { w: 50, d: 12, set: 4 }, { list: 'KAMLA', tall: 1.2 }],
    [1602, 1, 'market', { w: 34, d: 11, set: 5 }, { list: 'KAMLA', tall: 1.4 }],
    [1690, -1, 'office', { w: 66, d: 30, set: 12 }, { n: 8, style: 'frame', tint: 'deep', col: '#d9dcdc', board: 'bank2' }],
    [1764, -1, 'quarter', { w: 48, set: 9 }, { n: 3 }],
    [1822, -1, 'quarter', { w: 48, set: 9 }, { n: 3, col: '#d3a487' }],
    [1880, -1, 'quarter', { w: 48, set: 9 }, { n: 4, col: '#c4886a' }],
    [1700, 1, 'quarter', { w: 48, set: 8 }, { n: 2, col: '#c98f74' }],
    [1760, 1, 'quarter', { w: 48, set: 8 }, { n: 3, col: '#cf9a7e' }],
    [1830, 1, 'office', { w: 44, d: 20, set: 9 }, { n: 5, style: 'ribbon', tint: 'smoke', col: '#d8c9a9' }],
    [1892, 1, 'quarter', { w: 48, set: 8 }, { n: 3 }],
    [1940, -1, 'office', { w: 30, d: 24, set: 12 }, { n: 16, style: 'grid', tint: 'smoke', col: '#e2d8c4' }],
    [1950, 1, 'quarter', { w: 40, set: 8 }, { n: 2, col: '#b9805f' }],
  ],
};

// ------------------------------------------------------------------ the footpaths

const LUTYENS = ['round', 'round', 'peepal', 'rain'], NEEM = ['round', 'round', 'round', 'peepal'], JAMUN = ['round'];
/** A garden's wall and the trees behind it, right along an avenue. */
const garden = (bound, more = {}) => ({ verge: 'lawn', deep: 10, bound, tree: 9, kinds: LUTYENS, size: 1.32, walk: 20, belt: { lo: 11, hi: 34, every: 12, row: 10, kinds: NEEM, size: 1.25 }, ...more });

export const STREETS = {
  sansad: [
    ...two([[330, 612, garden('white', { walk: 24, tree: 8 })]]),
    [640, 925, -1, garden('terra', { tree: 10, walk: 15 })],
    [640, 925, 1, garden('white', { walk: 24 })],
    // ---- Parliament's red wall; lawns and offices across
    [945, 1195, -1, garden('jali', { tree: 8, deep: 7, walk: 34 })],
    [945, 1195, 1, garden('terra', { walk: 22 })],
    // ---- Sansad Marg, under its trees
    [1215, 1700, -1, garden('terra', { tree: 10, walk: 11 })],
    [1215, 1700, 1, garden('terra', { tree: 10, walk: 10 })],
    [1700, 1772, -1, garden('terra', { tree: 12, walk: 9 })],
    [1772, 2150, -1, garden('terra', { tree: 11, walk: 9, verge: 'stone', bound: null })],
    [1772, 2150, 1, garden('terra', { tree: 11, walk: 10 })],
    // ---- the medians: clipped, low
    [655, 912, 0, { plant: 'hedge', h: 0.62, w: 1.2 }],
    [1240, 2130, 0, { plant: 'mixed', h: 0.66, w: 1.25 }],
  ],
  kartavya: [
    // ---- Kartavya Path: red gravel walks, white bollards on black chains, lawns, two ranks of jamun either side
    ...two([[2375, 575, { kerb: 'chain', verge: 'lawn', deep: 34, bound: null, tree: 0, walk: 9, belt: { lo: 6, hi: 31, every: 11, row: 8.2, kinds: JAMUN, size: 1.42 } }]]),
    [2375, 575, 0, { plant: 'hedge', h: 0.45, w: 1.4 }],
    // ---- the hexagon: a low red wall and black railings outside, India Gate's lawns within
    [600, 1500, 1, garden('terra', { kerb: 'hedge', h: 0.55, tree: 8, walk: 20, belt: { lo: 12, hi: 44, every: 11, row: 10, kinds: NEEM, size: 1.35 } })],
    [612, 1484, -1, { kerb: 'chain', verge: 'lawn', deep: 30, bound: null, walk: 13, belt: { lo: 7, hi: 27, every: 13, row: 10, kinds: JAMUN, size: 1.3 } }],
    // ---- Dr Rajendra Prasad Road
    [1505, 2090, -1, garden('terra', { tree: 9, walk: 14 })],
    [1505, 2090, 1, garden('white', { tree: 9, walk: 26 })],
    [1640, 2080, 0, { plant: 'hedge', h: 0.6, w: 1.2 }],
    // ---- round by Parliament's south gate to Vijay Chowk
    [2110, 2368, -1, { kerb: 'hedge', h: 0.5, verge: 'lawn', deep: 14, bound: 'terra', tree: 10, kinds: NEEM, size: 1.25, walk: 24 }],
    [2110, 2368, 1, garden('jali', { walk: 30 })],
  ],
  redfort: [
    // ---- Chandni Chowk's end: red stone paving up to the shops; the fort's railed green across
    [2380, 440, -1, { kerb: null, verge: 'setts', deep: 5, bound: null, tree: 34, kinds: ['peepal', 'round'], size: 0.95, walk: 5 }],
    [2330, 440, 1, { kerb: null, verge: 'lawn', deep: 14, bound: 'iron', tree: 12, kinds: NEEM, size: 1.2, walk: 9 }],
    [470, 640, -1, { verge: 'dust', deep: 7, bound: 'plaster', tree: 12, kinds: ['peepal', 'round'], walk: 17 }],
    [470, 640, 1, { verge: 'lawn', deep: 9, bound: 'iron', tree: 11, kinds: NEEM, size: 1.15, walk: 20 }],
    // ---- the Ring Road by the river's old bed: belts of trees, a green rail
    [640, 1700, -1, { kerb: 'wbeam', verge: 'scrub', deep: 12, bound: 'iron', tree: 8, kinds: ['round', 'peepal', 'round', 'gum'], size: 1.15, walk: 46, belt: { lo: 14, hi: 48, every: 9, row: 8, kinds: ['round', 'peepal', 'round', 'gum'], size: 1.2 } }],
    [640, 1700, 1, { verge: 'lawn', deep: 12, bound: 'iron', tree: 11, kinds: NEEM, size: 1.15, walk: 34 }],
    [1700, 2085, -1, garden('iron', { kinds: NEEM, walk: 24 })],
    [1700, 2085, 1, garden('iron', { kinds: NEEM, walk: 26 })],
    // ---- Daryaganj
    [2095, 2380, -1, { kerb: 'grille', verge: 'setts', deep: 6, bound: null, tree: 21, kinds: ['peepal', 'round'], size: 1.05, walk: 5 }],
    [2095, 2330, 1, { kerb: 'grille', verge: 'setts', deep: 6, bound: null, tree: 21, kinds: ['round', 'peepal'], size: 1.05, walk: 6 }],
    [1110, 1660, 0, { plant: 'mixed', h: 0.8, w: 1.3 }],
    [2135, 2330, 0, { plant: 'mixed', h: 0.72, w: 1.2 }],
  ],
  cp: [
    // ---- the circles: paved, trees in the footpath, flower beds along the kerb
    // (outside them, between the blocks, the towers' and the offices' walls with their trees behind)
    [2140, 284, 1, { verge: 'stone', deep: 5, bound: null, tree: 19, kinds: ['round', 'peepal'], size: 1.1, walk: 6 }],
    [2140, 284, -1, { verge: 'stone', deep: 7, bound: 'plaster', tree: 19, kinds: ['round', 'peepal'], size: 1.1, walk: 6, belt: { lo: 10, hi: 24, every: 13, row: 9, kinds: NEEM, size: 1.1 } }],
    ...two([[290, 520, { tree: 24, kinds: ['round'], size: 1.05, walk: 5 }]]),
    ...two([[545, 690, { verge: 'stone', deep: 7, bound: 'plaster', tree: 19, kinds: ['round', 'peepal'], size: 1.1, walk: 7, belt: { lo: 10, hi: 24, every: 13, row: 9, kinds: NEEM, size: 1.1 } }]]),
    // ---- Chelmsford Road and the station
    [715, 1090, -1, { verge: 'setts', deep: 5, bound: null, tree: 32, kinds: ['peepal', 'round'], size: 0.95, walk: 5 }],
    [715, 1090, 1, { verge: 'setts', deep: 5, bound: null, tree: 32, kinds: ['round', 'peepal'], size: 0.95, walk: 6 }],
    [1520, 1640, -1, { verge: 'setts', deep: 6, bound: null, tree: 26, kinds: ['peepal'], walk: 6 }],
    [1520, 1640, 1, { verge: 'setts', deep: 6, bound: null, tree: 26, kinds: ['round'], walk: 7 }],
    // ---- Bhavbhuti Marg to Minto Bridge: rail land behind long walls, old trees over the road
    [1640, 1990, -1, { verge: 'dust', deep: 9, bound: 'plaster', tree: 11, kinds: NEEM, size: 1.2, walk: 13, belt: { lo: 12, hi: 30, every: 14, row: 10, kinds: NEEM, size: 1.1 } }],
    [1640, 1990, 1, { verge: 'dust', deep: 9, bound: 'plaster', tree: 11, kinds: NEEM, size: 1.2, walk: 14, belt: { lo: 12, hi: 30, every: 14, row: 10, kinds: NEEM, size: 1.1 } }],
    [740, 1155, 0, { plant: 'mixed', h: 0.7, w: 1.2 }],
    [1595, 1960, 0, { plant: 'hedge', h: 0.68, w: 1.2 }],
  ],
  cpc: [
    // ---- the Outer Circle: offices and the bus stops' side; the Inner Circle's arcades across
    [1700, 1065, -1, { verge: 'stone', deep: 4, bound: null, tree: 17, kinds: ['round', 'peepal', 'round'], size: 1.12, walk: 8 }],
    [1700, 1065, 1, { tree: 30, kinds: ['round'], size: 1.0, walk: 5 }],
    ...two([[1080, 1250, { tree: 26, kinds: ['round'], size: 1.0, walk: 6 }]]),
    ...two([[1275, 1505, { walk: 5 }]]),
    ...two([[1525, 1685, { tree: 26, kinds: ['round'], size: 1.0, walk: 6 }]]),
  ],
};

// ------------------------------------------------------------------ what stands on them

/** A road's name plate at both ends of it. */
const plate = (key, ...at) => at.map(([s, sg]) => [s, sg, 'plate', { key }]);

export const THINGS = {
  sansad: [
    ...plate('st_jantar', [322, -1], [600, 1]), ...plate('st_raisina', [648, -1], [906, 1]), ...plate('st_sansad', [1226, 1], [1700, -1], [1786, -1], [2128, 1]),
    [336, 1, 'booth'], [930, 1, 'booth'], [1216, -1, 'booth'], [1716, 1, 'booth'], [2120, -1, 'booth'],
    [610, -1, 'kiosk'], [1300, -1, 'kiosk'], [1604, 1, 'kiosk', { board: 'b_dosa' }], [1782, -1, 'kiosk', { board: 'b_momo' }], [1990, -1, 'kiosk'], [2070, 1, 'kiosk'],
    [664, -1, 'seller'], [1390, 1, 'seller'], [1700, 1, 'seller'], [1940, -1, 'seller'], [2084, -1, 'seller'],
    [470, 1, 'bench'], [560, -1, 'bench'], [1236, -1, 'bench'], [1520, -1, 'bench'], [1876, -1, 'bench'],
    [780, -1, 'cabinet'], [1120, 1, 'cabinet'], [1370, 1, 'cabinet'], [1744, -1, 'cabinet'], [1920, 1, 'cabinet'],
    [1500, 1, 'transformer'], [1988, 1, 'transformer'],
    [1210, 1, 'icecream'], [1484, -1, 'icecream'], [952, 1, 'icecream'],
  ],
  kartavya: [
    ...plate('st_kartavya', [2390, -1], [205, -1], [590, 1]), ...plate('st_janpath', [232, -1]), ...plate('st_hexagon', [628, 1], [1240, 1]), ...plate('st_ashoka', [1522, -1]), ...plate('st_prasad', [1632, -1], [1886, 1]), ...plate('st_raisina', [2152, -1]),
    [2400, -1, 'icecream'], [2450, 1, 'icecream', { out: 2.9 }], [40, -1, 'icecream'], [120, 1, 'icecream', { out: 2.9 }], [300, -1, 'icecream'], [420, -1, 'icecream'], [520, 1, 'icecream'], [700, -1, 'icecream'], [1290, -1, 'icecream'],
    [20, -1, 'balloons'], [160, -1, 'balloons'], [352, -1, 'balloons'], [500, -1, 'balloons'], [660, -1, 'balloons'], [1420, -1, 'balloons'],
    [70, -1, 'bench'], [130, -1, 'bench'], [270, -1, 'bench'], [390, -1, 'bench'], [460, -1, 'bench'], [760, -1, 'bench'], [980, -1, 'bench'], [1180, -1, 'bench'], [1380, -1, 'bench'],
    [226, 1, 'booth'], [586, -1, 'booth'], [1500, 1, 'booth'], [2116, -1, 'booth'], [2350, 1, 'booth'],
    [1530, 1, 'kiosk'], [1880, -1, 'kiosk'], [2080, 1, 'kiosk'],
    [860, 1, 'seller'], [1260, 1, 'seller'], [1720, -1, 'seller'],
    [890, 1, 'cabinet'], [1560, 1, 'cabinet'], [1990, 1, 'cabinet'],
  ],
  redfort: [
    ...plate('st_netaji', [2394, -1], [330, -1]), ...plate('st_chandni', [150, -1]), ...plate('st_spm', [470, -1]), ...plate('st_shanti', [1722, -1]), ...plate('st_darya', [2098, -1], [2330, -1]),
    ...[2424, 12, 62, 104, 214, 262, 320, 376].flatMap((s, k) => [[s, -1, 'rickshaw', { n: 1 + (k % 3) }]]),
    [2132, -1, 'rickshaw', { n: 2 }], [2296, -1, 'rickshaw', { n: 2 }], [2208, 1, 'rickshaw', { n: 2, out: 2.5 }],
    [30, -1, 'kiosk'], [120, 1, 'kiosk'], [282, -1, 'kiosk', { board: 'b_momo' }], [420, -1, 'kiosk'], [540, -1, 'kiosk'], [2170, -1, 'kiosk'], [2262, 1, 'kiosk', { board: 'b_dosa' }],
    [2438, -1, 'seller'], [70, -1, 'seller'], [190, -1, 'seller'], [246, -1, 'seller'], [342, -1, 'seller'], [2142, -1, 'seller'], [2240, -1, 'seller'], [2330, -1, 'seller'], [2190, 1, 'seller'],
    [50, -1, 'handcart', { load: 'sacks' }], [204, -1, 'handcart', { load: 'cartons' }], [310, -1, 'handcart', { load: 'cartons' }], [388, -1, 'handcart', { load: 'none' }], [2220, -1, 'handcart', { load: 'cartons' }], [2356, -1, 'handcart', { load: 'sacks' }],
    [40, 1, 'icecream'], [130, 1, 'icecream'], [250, 1, 'icecream'], [180, 1, 'balloons'], [60, 1, 'balloons'],
    [196, 1, 'booth'], [470, 1, 'booth'], [2092, -1, 'booth'], [1740, 1, 'booth'],
    [100, -1, 'transformer'], [2160, 1, 'transformer'], [1810, -1, 'transformer'], [350, -1, 'cabinet'], [2250, -1, 'cabinet'], [1960, 1, 'cabinet'],
  ],
  cp: [
    ...plate('st_connaught', [36, -1], [560, -1]), ...plate('st_chelms', [722, -1]), ...plate('st_pahar', [1044, -1]), ...plate('st_bhav', [1648, -1]), ...plate('st_minto', [1960, -1]),
    [746, -1, 'rickshaw', { n: 2 }], [860, -1, 'rickshaw', { n: 2 }], [960, -1, 'rickshaw', { n: 3 }], [1060, -1, 'rickshaw', { n: 3 }], [1572, -1, 'rickshaw', { n: 3 }],
    [120, -1, 'kiosk'], [640, 1, 'kiosk', { board: 'b_momo' }], [800, -1, 'kiosk'], [1000, -1, 'kiosk'], [1610, -1, 'kiosk'], [1780, -1, 'kiosk', { board: 'b_dosa' }], [2170, 1, 'kiosk'],
    [60, 1, 'seller'], [250, -1, 'seller'], [420, -1, 'seller'], [660, -1, 'seller'], [830, -1, 'seller'], [936, 1, 'seller'], [1020, -1, 'seller'], [1640, -1, 'seller'],
    [774, -1, 'handcart', { load: 'cartons' }], [908, 1, 'handcart', { load: 'sacks' }], [980, -1, 'handcart', { load: 'cartons' }], [1592, -1, 'handcart', { load: 'pipes' }], [1744, 1, 'handcart', { load: 'none' }],
    [300, 1, 'booth'], [700, 1, 'booth'], [1090, -1, 'booth'], [1530, 1, 'booth'],
    [200, -1, 'cabinet'], [880, 1, 'cabinet'], [1820, 1, 'cabinet'], [820, 1, 'transformer'], [1720, -1, 'transformer'],
    [90, -1, 'bench'], [600, -1, 'bench'], [2190, -1, 'bench'], [350, 1, 'icecream'], [470, -1, 'icecream'],
  ],
  cpc: [
    ...plate('st_connaught', [30, -1], [600, -1], [1712, -1]),
    [130, -1, 'kiosk'], [520, -1, 'kiosk', { board: 'b_momo' }], [900, -1, 'kiosk'], [1820, -1, 'kiosk'],
    [80, -1, 'seller'], [320, -1, 'seller'], [700, -1, 'seller'], [1010, -1, 'seller'], [1300, 1, 'balloons'], [1450, 1, 'icecream'], [1380, 1, 'icecream'],
    [240, -1, 'booth'], [930, -1, 'booth'], [1706, -1, 'booth'],
    [180, -1, 'bench'], [460, -1, 'bench'], [820, -1, 'bench'], [1780, -1, 'bench'], [380, -1, 'cabinet'], [760, -1, 'cabinet'], [1900, -1, 'cabinet'],
  ],
};

/** The bus stops, [s, the name on the sheet, side (the left if not said)], where the map has them. */
export const SHELTERS = {
  sansad: [[834, 'n_krishi'], [1048, 'n_redcross'], [1427, 'n_akash'], [1977, 'n_parl']],
  kartavya: [[899, 'n_ngma', 1], [1218, 'n_patiala', 1], [1360, 'n_baroda', 1], [2062, 'n_krishi'], [2452, 'n_udyog']],
  redfort: [[289, 'n_lal'], [1182, 'n_vijay'], [2235, 'n_jama']],
  cp: [[18, 'n_super'], [791, 'n_marina'], [1592, 'n_kamla'], [1910, 'n_minto']],
  cpc: [[330, 'n_super'], [640, 'n_shivaji'], [1800, 'n_barakhamba']],
};

/**
 * The direction boards, as gurugramPlan.js SIGNS: each before a road that really leaves the lap there,
 * on its mast (gurugramSigns.js); the words are delhiSheet.js's. The gantries' are in the layouts.
 */
export const SIGNS = {
  sansad: [
    [272, -1, 'mast', 'g_ashoka'], // Ashoka Road, across the roundabout at 313
    [588, -1, 'mast', 'g_raisina'], // round to the right at 625
    [1690, -1, 'mast', 'g_patel'], // Patel Chowk, at 1730
  ],
  kartavya: [
    [1852, -1, 'mast', 'g_janpath'], // Janpath, at 1880
  ],
  redfort: [
    [118, -1, 'mast', 'g_chandni'], // Chandni Chowk, opposite the Lahori Gate at 168
    [2064, -1, 'mast', 'g_darya'], // Delhi Gate to the left, the old city to the right, at 2091
  ],
  cp: [
    [664, -1, 'mast', 'g_chelms'], // off the Outer Circle at 694
    [1948, -1, 'mast', 'g_minto'], // Minto Road, at 1991
  ],
  cpc: [
    [186, -1, 'mast', 'g_sansad'], // Sansad Marg, at 228
    [796, -1, 'mast', 'g_chelms'], // Chelmsford Road, at 925
  ],
};
/** Overhead lines: the bazaars by the station have them still (Chandni Chowk's went under the ground in 2021). */
export const WIRES = { cp: [[752, 1052, -1], [1650, 1860, 1, 3.75, 34]] };
