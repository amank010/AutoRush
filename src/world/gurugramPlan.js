/**
 * What stands along the three Gurugram laps, in the order the driver meets it: from the map
 * (OpenStreetMap), Street View, photographs and a drive of the real road (December 2026).
 * Every lap keeps its real shape at its own scale, so a kilometre of road is shorter here than
 * its buildings are wide: these are the ones a driver would name, near their real size and in
 * their real order; the map's others fill in behind (gurugramMap.js).
 *
 * [s, side, kind, plot, how]: s metres along the lap; side -1 the driver's left, 1 the right;
 * kind in gurugramTowers.js or gurugramShops.js; plot changes its plot (w, d, set, turn), how is
 * passed to what builds it. Names are invented.
 */
/** The same kind over and over, `step` apart from a to b: a street of houses, a row of flats. */
const row = (a, b, step, side, kind, plot = {}, how = {}) => {
  const out = [];
  for (let s = a; s <= b; s += step) out.push([s, side, kind, typeof plot === 'function' ? plot(out.length) : plot, typeof how === 'function' ? how(out.length) : how]);
  return out;
};
/**
 * A street's front, one against the next: [s, kind, w, d, set] each, how: what each kind is given,
 * by turns (its place in the row, k).
 */
const front = (side, list, how) => list.map(([s, kind, w, d, set], k) => [s, side, kind, { w, d, set, m: 0.3 }, how[kind]?.(k) || {}]);
/** Mahipalpur's hotels by the night, its shops with rooms over them, its houses. */
const HOTELS = ['h_udaan', 'h_neel', 'h_safar', 'h_mor', 'h_runway', 'h_aram', 'h_chandra', 'h_shiv'], UPS = ['u_hotel1', 'u_rooms', 'u_hotel3', 'u_hotel5', 'u_hotel2', 'u_bar', 'u_hotel4', 'u_rooms'];
const VILLAGE = {
  inn: (k) => ({ n: 4 + ((k * 5) % 3), sign: HOTELS[(k * 3) % 8], up: UPS[(k * 3) % 8] }),
  market: (k) => ({ list: 'VILLAGE', tall: [1.7, 2.5, 1, 2.1, 0.7][k % 5], inn: k % 2, unit: 4 + (k % 3) * 0.5 }),
  sco: (k) => ({ list: 'VILLAGE', unit: 6.4, n: 2 + (k % 2) }),
  house: (k) => ({ n: 3 + (k % 2) }),
};
/** ... and beside the flyover, taller, their names over the parapet. */
const HIGHWAY = { ...VILLAGE, inn: (k) => ({ n: 5 + ((k * 7) % 3), sign: HOTELS[(k * 5 + 1) % 8], up: UPS[(k * 5 + 1) % 8] }), sco: () => ({ list: 'VILLAGE', unit: 7.6, n: 4 }) };
const CREAM = ['#ecdfc4', '#e3cda6', '#eee6d6', '#dcc9ad'];
const TRIM = ['#c08a5e', '#a86f4c', '#b99a74', '#8f6a50'];

export const PLOTS = {
  cyber: [
    // ---- the Cyber City corner: the tower at the turn, then the leaning blades
    [2352, -1, 'gateway'],
    [2354, 1, 'stepped', { w: 56, set: 16 }],
    [2400, -1, 'sail', { w: 54, set: 9 }],
    [2412, 1, 'infinity', { w: 48, set: 22 }],
    [22, -1, 'blade', {}, { label: 'l_nav' }],
    [124, 1, 'drum', { w: 51, d: 22, set: 42 }],
    [71, -1, 'shell', { w: 38, d: 20, set: 5 }],
    [82, -1, 'blade', { w: 56, set: 50 }, { flip: -1, label: 'l_tri' }],
    [142, -1, 'greens', { set: 46 }],
    [150, 1, 'hospital', { set: 14, w: 52, d: 24 }],
    [150, -1, 'office', { w: 34, d: 16, set: 5 }, { n: 7, style: 'core', tint: 'green', label: 'l_urvi' }],
    [188, -1, 'office', { w: 26, d: 17, set: 5 }, { n: 5, style: 'panel', tint: 'smoke', board: 'bank1' }],
    [222, -1, 'slant', { w: 40, d: 20, set: 5 }],
    ...row(196, 227, 31, -1, 'flats', { set: 50, w: 26 }, (k) => ({ n: 20, col: CREAM[k % 4], trim: TRIM[k % 4] })),
    [250, 1, 'flats', { set: 32, w: 26, d: 20 }, { n: 19, col: CREAM[3], trim: TRIM[2] }],
    ...row(194, 194, 32, 1, 'flats', { set: 9, w: 26, d: 20 }, (k) => ({ n: 19, col: CREAM[(k + 2) % 4], trim: TRIM[(k + 1) % 4] })),
    // ---- down to Sikanderpur: the pump, food shops, tyre shops; houses across the road
    [352, -1, 'market', { w: 42, d: 12, set: 4 }, { list: 'FOOD', tall: 1.1 }],
    [392, -1, 'showroom', { w: 30, set: 6 }, { board: 'car', col: '#c9d0d3' }],
    [380, -1, 'epitome', { set: 34, w: 28, d: 22 }],
    [430, -1, 'market', { w: 44, set: 5 }, { list: 'TYRES', tall: 1.2 }],
    [474, -1, 'market', { w: 38, set: 11 }, { tall: 1.8 }],
    ...row(250, 372, 17, 1, 'house', (k) => ({ set: k < 8 ? 14 : 13, w: 13.5 + (k % 3), d: 15 })),
    [386, 1, 'house', { set: 9, w: 15 }],
    ...row(446, 510, 16, 1, 'house', (k) => ({ set: 7, w: 13.5 + (k % 3), d: 15 })),
    // ---- Sikanderpur's market: marble, glass, workshops, the fish market
    [556, -1, 'market', { w: 44, set: 5 }, { list: 'STONE', tall: 1.3 }],
    [584, 1, 'sco', { w: 42, set: 23 }, { n: 3 }],
    [662, -1, 'market', { w: 44, set: 5 }, { tall: 2.2 }],
    [668, 1, 'sco', { w: 34, set: 6 }, { n: 3 }],
    [694, -1, 'market', { w: 12, d: 8, set: 2 }, { list: 'FOOD', tall: 0.4, unit: 4 }],
    // ---- MG Road: the malls, one against the next
    [752, -1, 'grandArcade', { w: 48 }],
    [800, -1, 'megaSquare', { w: 44 }],
    [841, -1, 'regent', { w: 32 }],
    [887, -1, 'sitara', { w: 54 }],
    [931, -1, 'round', { w: 25, d: 25, set: 9 }, { n: 9, tint: 'deep', disc: 1, label: 'l_vip', col: '#dfe3e6', F: 5.6 }],
    [752, 1, 'sco', { w: 50, set: 7 }, { corner: 1 }],
    [806, 1, 'sco', { w: 50, set: 7 }],
    [860, 1, 'sco', { w: 50, set: 7 }, { n: 4 }],
    [914, 1, 'sco', { w: 50, set: 7 }, { corner: 1 }],
    [962, 1, 'showroom', { w: 34 }, { board: 'bike' }],
    [988, -1, 'sco', { w: 34, set: 7 }, { corner: 1 }],
    [968, -1, 'school', { set: 38 }],
    [1005, 1, 'regent', { w: 40, d: 28 }, { label: 'l_kavya', col: '#c9b08c' }],
    [1024, -1, 'drivein', { set: 9 }, { board: 'burger', col: '#a81f1a' }],
    [1051, -1, 'drivein', { w: 22, set: 9 }, { board: 'pizza', col: '#2c5f3f' }],
    [1064, 1, 'metropolis', { w: 66 }],
    [1097, -1, 'cityCentre', { w: 58 }],
    [1122, 1, 'office', { w: 38, set: 9 }, { n: 9, style: 'grid', tint: 'green', board: 'bank2' }],
    [1148, -1, 'office', { w: 34, d: 24, set: 9 }, { n: 7, style: 'panel', round: [1, 12, 1, 1], tint: 'blue', col: '#e6e4dd', board: 'bank1' }],
    [1163, 1, 'office', { w: 34, set: 9 }, { n: 11, style: 'frame', tint: 'deep' }],
    [1190, -1, 'office', { w: 34, d: 28, set: 11 }, { n: 14, style: 'core', tint: 'smoke', label: 'l_samay', col: '#cbb79a', mast: 12 }],
    [1214, 1, 'store', { w: 52, set: 9 }],
    ...row(1230, 1290, 30, -1, 'flats', (k) => ({ set: 18 + (k % 2) * 8, w: 26 }), (k) => ({ n: 16 + (k % 2) * 3, col: CREAM[(k + 1) % 4], trim: TRIM[k % 4] })),
    [1266, 1, 'sco', { w: 34, set: 8 }],
    [1306, 1, 'office', { w: 40, set: 10 }, { n: 8, style: 'ribbon', tint: 'smoke', board: 'bank1' }],
    // ---- IFFCO Chowk and its flyover
    [1366, -1, 'hotel', { set: 40 }],
    [1408, -1, 'iffco', { set: 30 }],
    [1360, 1, 'office', { w: 20, d: 12, set: 6 }, { n: 5, style: 'panel', tint: 'blue' }],
    [1488, 1, 'office', { w: 36, d: 19, set: 4 }, { n: 9, style: 'ribbon', tint: 'bronze' }],
    [1470, -1, 'flats', { set: 24 }, { n: 15, col: CREAM[1], trim: TRIM[2] }],
    [1510, -1, 'flats', { set: 24 }, { n: 15, col: CREAM[0], trim: TRIM[1] }],
    // ---- the expressway: offices behind their trees, the plotted colony across it
    [1556, -1, 'shed', { w: 60, set: 16 }],
    [1604, -1, 'office', { w: 44, set: 24 }, { n: 6, style: 'panel', tint: 'blue', col: '#d9dbd8' }],
    [1656, -1, 'office', { w: 54, d: 30, set: 24 }, { n: 7, style: 'grid', tint: 'green' }],
    [1712, -1, 'office', { w: 44, set: 26 }, { n: 5, style: 'ribbon', tint: 'smoke', col: '#cdbb9e' }],
    [1776, -1, 'shed', { w: 36, d: 18, set: 7 }, { col: '#b8c0b4', h: 11 }],
    [1764, -1, 'office', { w: 50, d: 24, set: 54 }, { n: 9, style: 'grid', tint: 'deep' }],
    [1822, -1, 'office', { w: 46, set: 24 }, { n: 8, style: 'fins', tint: 'deep' }],
    [1880, -1, 'office', { w: 50, d: 28, set: 22 }, { n: 6, style: 'core', tint: 'teal', col: '#b0472f' }],
    [1932, -1, 'office', { w: 46, d: 26, set: 22 }, { n: 10, style: 'frame', tint: 'smoke', mast: 9 }],
    ...row(1580, 1952, 17, 1, 'house', (k) => ({ set: 15 + (k % 4 === 3 ? 3 : 0), w: 13 + (k % 3), d: 15 })),
    // ---- Shankar Chowk to the turn: DLF's square, the hub, HSIIDC's offices
    [1986, 1, 'round', { w: 32, d: 32, set: 16 }, { n: 12, tint: 'blue', col: '#d9d2c4', bands: 1.5, key: 'stone', disc: 0 }],
    [1996, -1, 'office', { w: 40, d: 24, set: 12 }, { n: 7, style: 'frame', tint: 'deep' }],
    [2030, 1, 'office', { w: 40, set: 14 }, { n: 10, style: 'panel', tint: 'blue', col: '#e2e5e4', round: [9, 9, 1, 1] }],
    [2072, 1, 'office', { w: 40, set: 14 }, { n: 12, style: 'fins', tint: 'teal' }],
    [2076, -1, 'office', { w: 50, d: 30, set: 24 }, { n: 12, style: 'core', tint: 'blue', col: '#dfe2e2', label: 'l_vayu' }],
    [2121, 1, 'office', { w: 40, d: 24, set: 6 }, { n: 9, style: 'grid', tint: 'bottle' }],
    [2116, -1, 'office', { w: 29, d: 17, set: 6 }, { n: 8, style: 'fins', tint: 'deep', mast: 6 }],
    [2226, 1, 'hub', { w: 74, d: 22, set: 12 }],
    [2232, -1, 'office', { w: 46, d: 24, set: 16 }, { n: 6, style: 'ribbon', tint: 'smoke', col: '#c98f6a' }],
    [2276, -1, 'office', { w: 34, set: 16 }, { n: 7, style: 'grid', tint: 'green', col: '#ddd3bf' }],
    [2306, -1, 'office', { w: 34, d: 26, set: 22 }, { n: 17, style: 'ribbon', tint: 'smoke', col: '#d6c9ae', mast: 12 }],
  ],
  nh48: [
    // ---- north from Shankar Chowk: HSIIDC's offices, the stone hotel, the corporate park
    [2350, -1, 'office', { w: 42, d: 27, set: 16 }, { n: 12, style: 'core', tint: 'blue', col: '#dfe2e2', label: 'l_tri', mast: 10 }],
    [2404, -1, 'office', { w: 46, d: 27, set: 14 }, { n: 8, style: 'grid', tint: 'green', board: 'bank2' }],
    [7, -1, 'factory', { w: 36, d: 20, set: 9 }, { n: 2, brick: 1, col: '#e2d4b8', trim: '#d8cbb0', board: 'print', sheet: '#8d999d' }],
    [52, -1, 'office', { w: 40, d: 26, set: 11 }, { n: 8, style: 'frame', tint: 'deep' }],
    [104, -1, 'office', { w: 48, d: 24, set: 14 }, { n: 9, style: 'ribbon', tint: 'smoke', col: '#c98a6b' }],
    [158, -1, 'office', { w: 40, d: 24, set: 11 }, { n: 5, style: 'panel', tint: 'blue', col: '#e2e5e4', round: [9, 9, 1, 1], board: 'gym' }],
    [212, -1, 'office', { w: 38, d: 28, set: 14 }, { n: 17, style: 'core', tint: 'smoke', col: '#dcc9a4', mast: 14 }],
    [288, -1, 'palace', { set: 11 }],
    [252, -1, 'round', { w: 32, d: 32, set: 58 }, { n: 12, tint: 'blue', col: '#dfe7ec', disc: 1 }],
    [371, -1, 'office', { w: 50, d: 30, set: 12 }, { n: 13, style: 'fins', tint: 'blue', label: 'l_urvi' }],
    // ---- Udyog Vihar to the border: exporters' factories, sheds, offices between them, the pump
    [420, -1, 'factory', { w: 40, d: 24, set: 9 }, { n: 3, board: 'cloth', stair: -1 }],
    [466, -1, 'office', { w: 38, d: 24, set: 11 }, { n: 6, style: 'panel', tint: 'deep', col: '#cdbb9e' }],
    [516, -1, 'shed', { w: 56, d: 32, set: 13 }, { label: 'l_vayu' }],
    [612, -1, 'office', { w: 40, d: 26, set: 11 }, { n: 7, style: 'fins', tint: 'teal' }],
    [658, -1, 'office', { w: 36, d: 22, set: 10 }, { n: 8, style: 'core', tint: 'bronze', col: '#e3d8c4', label: 'l_neem' }],
    [710, -1, 'pump', { set: 3 }, { col: '#c8421f' }],
    [748, -1, 'factory', { w: 32, d: 20, set: 9 }, { n: 3, col: '#cfd6d6', trim: '#4d6d86', board: 'elec' }],
    [782, -1, 'house', { set: 12, w: 14 }], [798, -1, 'house', { set: 14, w: 14 }],
    // (the village's edge below the flyover, its top floors and tanks over the parapet)
    ...row(822, 890, 17, -1, 'house', (k) => ({ set: 14 + (k % 3) * 3, w: 13 + (k % 3), d: 15 }), (k) => ({ n: 5 + (k % 2) })),
    [470, -1, 'flats', { set: 56, w: 26 }, { n: 17, col: CREAM[0], trim: TRIM[0] }], [604, -1, 'flats', { set: 58, w: 26 }, { n: 15, col: CREAM[2], trim: TRIM[2] }],
    // ---- south from the border: the plaza's office in the trees, then Ambience Island
    [1196, -1, 'factory', { w: 30, d: 16, set: 22 }, { n: 1, col: '#e6e2d6', trim: '#2f6a8f', board: 'taxi', stair: 0 }],
    [1262, -1, 'hotel', { w: 62, d: 30, set: 14 }, { n: 21, label: 'l_nilaya', col: '#e2d2b4' }],
    ...row(1216, 1300, 42, -1, 'flats', { set: 60, w: 28 }, (k) => ({ n: 23 + (k % 2) * 2, col: CREAM[(k + 2) % 4], trim: TRIM[k % 4] })),
    [1344, -1, 'ambar', { w: 84, d: 40, set: 13 }],
    [1412, -1, 'office', { w: 42, d: 30, set: 12 }, { n: 11, style: 'mirror', tint: 'blue', label: 'l_centre' }],
    [1457, -1, 'office', { w: 36, d: 28, set: 12 }, { n: 11, style: 'mirror', tint: 'deep' }],
    [1430, -1, 'office', { w: 48, d: 28, set: 52 }, { n: 18, style: 'grid', tint: 'teal' }],
    // ---- Cyber City beside the metro: the stepped blocks, the ship's prow at the corner, the leaning blade
    [1614, -1, 'stepped', { w: 56, set: 10 }],
    [1656, -1, 'office', { w: 24, d: 18, set: 9 }, { n: 4, style: 'mirror', tint: 'sea', board: 'cafe' }],
    [1690, -1, 'gateway', { set: 9 }],
    [1650, -1, 'greens', { set: 50 }],
    [1772, -1, 'blade', { set: 9 }, { flip: -1, label: 'l_nav' }],
    [1818, -1, 'office', { w: 40, d: 23, set: 21 }, { n: 13, style: 'core', tint: 'sea', col: '#e8ebea', label: 'l_zen' }],
    [1846, -1, 'epitome', { set: 50 }],
    [1894, -1, 'office', { w: 24, d: 15, set: 8 }, { n: 5, style: 'panel', tint: 'smoke', board: 'bank1' }],
    // ---- to Shankar Chowk and over it: DLF's square, the glass corner, the telephone company
    [1945, -1, 'office', { w: 38, d: 24, set: 12 }, { n: 8, style: 'mirror', tint: 'smoke', label: 'l_lotus' }],
    [1989, -1, 'office', { w: 40, d: 26, set: 12 }, { n: 10, style: 'panel', tint: 'blue', col: '#d9d2c4', round: [9, 9, 1, 1] }],
    [2046, -1, 'round', { w: 34, d: 34, set: 8 }, { n: 13, tint: 'blue', col: '#d9d2c4', bands: 1.5, key: 'stone', label: 'l_vip' }],
    [2094, -1, 'office', { w: 44, d: 26, set: 9 }, { n: 9, style: 'mirror', tint: 'blue', round: [12, 12, 1, 1], label: 'l_kavya' }],
    [2234, -1, 'office', { w: 34, d: 20, set: 7 }, { n: 6, style: 'grid', tint: 'bottle', col: '#ddd3bf' }],
    [2280, -1, 'office', { w: 44, d: 26, set: 9 }, { n: 9, style: 'ribbon', tint: 'smoke', col: '#d6c9ae' }],
    [2316, -1, 'market', { w: 16, d: 11, set: 3 }, { list: 'FOOD', tall: 0.8 }],
  ],
  mahipalpur: [
    // ---- the village's main road (its hotels a night's stay from the airport), left and right as the lap runs
    ...front(-1, [
      [1942.5, 'market', 13, 12, 4], [1957.8, 'inn', 13, 17, 4], [1971.1, 'house', 11, 14, 4], [1986.9, 'market', 20, 12, 4], [2005.2, 'inn', 14, 17, 4], [2021.5, 'sco', 14, 15, 4],
      [2034.3, 'market', 7, 9, 4], [2046.1, 'sco', 14, 15, 4], [2060.9, 'inn', 13, 14, 4], [2078.2, 'market', 17, 12, 4], [2094, 'market', 12, 7, 4], [2104.8, 'market', 5, 7, 3],
      [2154.6, 'house', 10, 14, 4], [2187.4, 'market', 13, 12, 4], [2201.2, 'house', 10, 14, 4], [2212, 'market', 7, 9, 3], [2220.3, 'market', 5, 7, 5], [2255.6, 'market', 7, 9, 4],
      [2272.4, 'market', 22, 12, 4], [2288.2, 'market', 5, 9, 3], [2311, 'sco', 14, 12, 4], [2326.3, 'market', 12, 7, 4], [2350.6, 'market', 6, 6, 3], [2357.4, 'market', 5, 9, 4],
      [8.5, 'sco', 17, 12, 4], [24.3, 'house', 10, 14, 4], [35.1, 'market', 5, 9, 4], [53.4, 'market', 5, 6, 4], [85.2, 'market', 14, 7, 4], [99, 'house', 11, 14, 4],
      [117.8, 'market', 22, 10, 4], [136.6, 'inn', 13, 17, 3], [154.4, 'sco', 18, 12, 4], [168.2, 'market', 7, 9, 4], [182, 'sco', 18, 15, 4], [210.8, 'market', 5, 7, 3],
      [223.6, 'market', 16, 12, 4], [243.4, 'market', 21, 7, 5], [260.7, 'house', 11, 9, 5], [275, 'inn', 13, 17, 4], [290.8, 'market', 16, 10, 5], [309.6, 'sco', 17, 15, 4],
      [325.9, 'inn', 11, 17, 4], [338.7, 'house', 10, 14, 4], [363, 'sco', 14, 15, 4], [375.3, 'market', 8, 7, 4], [386.1, 'inn', 11, 17, 3], [399.4, 'house', 11, 9, 5],
      [435.7, 'market', 5, 6, 3], [446.5, 'market', 12, 7, 4], [463.3, 'inn', 11, 11, 4], [475.6, 'house', 11, 11, 4], [486.4, 'market', 8, 7, 4], [498.7, 'inn', 14, 17, 4],
      [516, 'market', 16, 12, 4], [532.3, 'house', 12, 11, 4], [542.1, 'market', 5, 7, 4],
    ], VILLAGE),
    [2170, -1, 'market', { w: 18, d: 12, set: 5 }, { list: ['cloth', 'bout', 'shoes', 'mobile'], tall: 1.6 }],
    ...front(1, [
      [1955.5, 'inn', 11, 17, 4], [1970.3, 'house', 12, 14, 4], [1988.1, 'market', 17, 7, 4], [2006.4, 'sco', 13, 15, 4], [2022.2, 'market', 16, 12, 4], [2039.5, 'sco', 14, 15, 4],
      [2055.3, 'inn', 13, 17, 4], [2071.6, 'market', 15, 12, 4], [2088.4, 'inn', 14, 17, 4], [2104.7, 'market', 14, 12, 4], [2118, 'market', 8, 9, 4], [2132.8, 'sco', 19, 15, 4],
      [2151.6, 'market', 18, 12, 4], [2169.4, 'house', 13, 14, 4], [2200.2, 'inn', 12, 17, 4], [2210, 'market', 5, 9, 5], [2233.8, 'inn', 12, 17, 3], [2249.1, 'sco', 14, 15, 4],
      [2277.9, 'market', 19, 12, 4], [2316.7, 'sco', 12, 12, 4], [2333.5, 'market', 17, 12, 4], [2350.3, 'inn', 12, 17, 4], [2363.6, 'house', 10, 11, 4],
      [7, 'sco', 14, 15, 4], [21.3, 'market', 12, 7, 5], [43.6, 'house', 12, 14, 5], [55.4, 'market', 7, 7, 3], [81.2, 'market', 12, 10, 3], [148.5, 'market', 22, 10, 4],
      [169.3, 'house', 13, 14, 4], [185.1, 'market', 12, 12, 5], [199.4, 'sco', 12, 15, 4], [219.7, 'market', 12, 7, 4], [235.5, 'sco', 17, 15, 5], [252.8, 'inn', 13, 17, 4],
      [268.1, 'house', 13, 14, 4], [282.4, 'inn', 13, 17, 4], [301.7, 'market', 23, 12, 4], [326.5, 'market', 22, 12, 4], [356.3, 'inn', 13, 11, 4], [390.1, 'market', 14, 12, 4],
      [407.4, 'sco', 18, 15, 4], [425.2, 'inn', 13, 17, 5], [441, 'house', 12, 14, 4], [456.3, 'inn', 14, 17, 4], [468.6, 'market', 8, 7, 4], [480.9, 'market', 12, 12, 4],
      [495.2, 'inn', 12, 17, 3], [510.5, 'market', 14, 12, 4], [526.8, 'inn', 12, 17, 4], [544.1, 'sco', 18, 12, 5],
    ], VILLAGE),
    // ---- Rangpuri: the hotel at the bend, the pump across the highway, the village's back
    [559, -1, 'inn', { w: 24, d: 18, set: 5 }, { n: 6, sign: 'h_chandra', up: 'u_hotel4' }],
    [614, -1, 'pump', { w: 32, d: 20, set: 29 }, { col: '#1c5fae' }],
    ...front(1, [
      [624, 'market', 14, 7, 12], [644.8, 'house', 13, 14, 12], [659.6, 'inn', 14, 17, 12], [675.4, 'house', 13, 14, 14], [693.7, 'market', 19, 12, 12], [713.5, 'inn', 14, 17, 12],
      [729.3, 'house', 13, 14, 12],
    ], VILLAGE),
    // ---- the highway's frontage: hotel beside hotel, their names up over the flyover's parapet; the big one, and a pump, in their places
    [940, 1, 'aero', { set: 40 }, { label: 'l_radiant', col: '#cbb593', tint: 'smoke', n: 7, curve: 0 }],
    [1250, 1, 'pump', { w: 32, d: 18, set: 6 }, { col: '#c8421f' }],
    [1364, 1, 'market', { w: 24, d: 12, set: 3 }, { list: ['rest', 'dosa', 'sweets', 'chai', 'dairy'], tall: 1 }],
    ...front(1, [
      [750.5, 'inn', 13, 17, 12], [770.3, 'sco', 20, 15, 12], [802.1, 'inn', 15, 11, 10], [820.9, 'inn', 16, 17, 9], [840.7, 'sco', 19, 15, 8], [861, 'inn', 15, 17, 9],
      [881.3, 'inn', 15, 11, 9], [899.1, 'inn', 14, 17, 8], [916.9, 'inn', 15, 17, 8], [935.2, 'inn', 15, 17, 7], [956, 'sco', 18, 9, 7], [976.8, 'inn', 13, 17, 6],
      [993.6, 'inn', 16, 17, 6], [1012.4, 'inn', 17, 17, 6], [1033.2, 'inn', 14, 17, 7], [1053.5, 'inn', 14, 17, 6], [1076.3, 'sco', 23, 9, 6], [1098.1, 'inn', 16, 17, 6],
      [1116.9, 'inn', 15, 17, 6], [1133.2, 'inn', 13, 17, 6], [1148.5, 'inn', 13, 14, 6], [1165.3, 'inn', 16, 17, 6], [1186.1, 'sco', 21, 15, 6], [1206.4, 'inn', 13, 17, 6],
      [1222.7, 'inn', 15, 17, 7], [1276.5, 'inn', 16, 17, 6], [1311.3, 'sco', 17, 15, 6], [1329.6, 'inn', 13, 17, 6], [1391.9, 'inn', 13, 17, 12], [1419.7, 'sco', 16, 9, 6],
    ], HIGHWAY),
    // ---- Aerocity across the highway: its curved stone hotels, the office court under its steel roof
    [1096, -1, 'aero', { set: 76 }, { label: 'l_mayura', col: '#d2b48c', tint: 'sea', n: 8 }],
    [1190, -1, 'world', { set: 70 }],
    [1258, -1, 'aero', { set: 88 }, { label: 'l_kesar', col: '#8f8a80', tint: 'smoke', n: 6, curve: 0 }],
    [1326, -1, 'aero', { w: 60, set: 66 }, { label: 'l_samira', col: '#e6ded0', tint: 'bronze', n: 9 }],
    [1402, -1, 'aero', { set: 98 }, { label: 'l_varenya', col: '#b9a184', tint: 'green', n: 7, curve: 0 }],
    [1478, -1, 'aero', { w: 56, d: 24, set: 66 }, { label: 'l_nilaya', col: '#d8c7a4', tint: 'deep', n: 8 }],
    [1300, -1, 'office', { w: 50, d: 28, set: 140 }, { n: 11, style: 'grid', tint: 'smoke' }], [1220, -1, 'office', { w: 50, d: 28, set: 146 }, { n: 9, style: 'fins', tint: 'deep' }],
    // ---- the junction and Abdul Gaffar Khan Marg: the forex and the sweet shop, the showroom, the mart
    [1472, 1, 'market', { w: 20, d: 12, set: 5 }, { list: ['travel', 'mobile', 'print', 'sweets', 'chai'], tall: 1.2 }],
    [1492, 1, 'inn', { w: 15, d: 17, set: 6 }, { n: 5, sign: 'h_neel', up: 'u_forex' }],
    [1586, 1, 'showroom', { w: 22, d: 14, set: 5 }, { board: 'bike' }],
    [1613, 1, 'sco', { w: 24, d: 15, set: 5 }, { list: ['mart', 'bank1', 'veg'], unit: 8, n: 2 }],
    [1712, -1, 'aero', { w: 56, d: 24, set: 34 }, { label: 'l_skyport', col: '#dcd3c2', tint: 'blue', n: 7, curve: 0 }],
    ...front(-1, [
      [1591, 'inn', 14, 17, 4], [1604.8, 'market', 9, 10, 4], [1618.6, 'inn', 16, 17, 4], [1643.4, 'sco', 29, 16, 4], [1669.2, 'market', 20, 10, 4], [1708, 'sco', 29, 16, 6],
      [1731.8, 'inn', 14, 17, 4], [1744.6, 'market', 7, 10, 4], [1757.9, 'inn', 15, 17, 4], [1794.2, 'sco', 25, 10, 4], [1818.5, 'market', 19, 10, 4], [1844.3, 'sco', 30, 16, 4],
      [1866.1, 'inn', 13, 17, 4], [1878.4, 'market', 9, 10, 6], [1886.7, 'market', 7, 10, 4],
    ], VILLAGE),
    ...front(1, [
      [1630.5, 'market', 7, 10, 4], [1676.8, 'sco', 41, 10, 6], [1709.6, 'market', 22, 12, 4], [1730.4, 'inn', 15, 17, 4], [1758.2, 'sco', 38, 16, 8], [1787, 'inn', 15, 11, 6],
      [1806.8, 'market', 22, 10, 4], [1824.6, 'market', 9, 10, 6], [1837.4, 'inn', 14, 17, 6], [1863.2, 'market', 7, 6, 6], [1876.5, 'inn', 13, 17, 4],
    ], VILLAGE),
  ],
};

/**
 * What lies between the kerb and those buildings, stretch by stretch: [from, to, side, what]
 * (side 0: the median; a later stretch goes over an earlier one). kerb: what stands behind it, h
 * high (hedge, bloom, wbeam: the expressway's steel rail, rope, grille); verge: the ground past the
 * footpath (setts, tar, stone, lawn, dust, scrub), deep: how far back; bound: what closes it off from
 * the footpath (rail, wall, hedge, net, plaster); tree: m from one to the next, of these kinds;
 * walk: m of footpath to each walker; belt: rows of tall trees on the open ground beyond, lo to hi m
 * out (a flyover's too: they stand round its foot). A median's plant: hedge, bloom or mixed.
 */
const AVENUE = ['round', 'peepal', 'round'];
export const STREETS = {
  cyber: [
    // ---- Cyber City: clipped hedges, lawns, offices behind railings; ropes along the kerb by the station
    [2240, 263, -1, { kerb: 'hedge', h: 1.0, verge: 'lawn', deep: 12, bound: 'rail', tree: 17, kinds: AVENUE, walk: 13 }],
    [62, 134, -1, { kerb: 'rope', walk: 10 }],
    [2180, 263, 1, { kerb: 'hedge', h: 1.0, verge: 'lawn', deep: 12, bound: 'rail', tree: 17, kinds: AVENUE, walk: 13 }],
    [2180, 2272, 1, { verge: 'stone', bound: null, tree: 15, walk: 8 }],
    // ---- down to Sikanderpur: the dusty verge and its shops; the colony's garden walls across the road
    [263, 470, -1, { kerb: null, verge: 'dust', deep: 9, bound: null, tree: 14, kinds: ['peepal', 'round'], walk: 11 }],
    [263, 470, 1, { kerb: null, verge: 'lawn', deep: 9, bound: 'plaster', tree: 12, kinds: AVENUE, walk: 20 }],
    [589, 650, -1, { kerb: null, verge: 'dust', deep: 8, tree: 24, kinds: ['peepal'], walk: 7 }],
    [589, 650, 1, { kerb: null, verge: 'dust', deep: 8, tree: 24, kinds: ['round'], walk: 9 }],
    // ---- MG Road: paved right up to the malls, a green railing along the kerb
    [650, 1300, -1, { kerb: 'grille', verge: 'setts', deep: 9, bound: null, tree: 34, kinds: ['round'], walk: 8 }],
    [650, 1300, 1, { kerb: 'grille', verge: 'setts', deep: 9, bound: null, tree: 34, kinds: ['round'], walk: 9 }],
    // ---- the expressway: its guard rail, the green fence, scrub and trees
    [1591, 2240, -1, { kerb: 'wbeam', verge: 'scrub', deep: 14, bound: 'net', tree: 10, kinds: AVENUE, walk: 42 }],
    [1591, 1975, 1, { kerb: 'wbeam', verge: 'lawn', deep: 12, bound: 'plaster', tree: 11, kinds: AVENUE, walk: 42 }],
    [1975, 2180, 1, { kerb: 'hedge', h: 0.95, verge: 'lawn', deep: 12, bound: 'rail', tree: 14, kinds: AVENUE, walk: 22 }],
    // ---- the medians
    [2380, 238, 0, { plant: 'mixed', h: 0.92, w: 1.35 }],
    [360, 432, 0, { plant: 'hedge', h: 0.75, w: 1.2 }],
    [650, 1298, 0, { plant: 'hedge', h: 0.7, w: 1.1 }],
    [1612, 2270, 0, { plant: 'mixed', h: 0.88, w: 1.4 }],
  ],
  nh48: [
    // ---- northbound past HSIIDC's lawns: ropes and grass; then Udyog Vihar's dust and factory walls
    [2332, 400, -1, { kerb: 'rope', verge: 'lawn', deep: 11, bound: 'rail', tree: 15, kinds: AVENUE, walk: 18 }],
    [400, 740, -1, { kerb: 'wbeam', verge: 'dust', deep: 9, bound: 'plaster', tree: 13, kinds: ['peepal', 'round', 'round'], walk: 24 }],
    // ---- southbound: the border's belt of trees behind its rail and net, then Ambience's hedges and lawns
    [1080, 1238, -1, { kerb: 'wbeam', verge: 'scrub', deep: 20, bound: 'net', tree: 6, kinds: ['peepal', 'round', 'round'], walk: 58 }],
    [1238, 1482, -1, { kerb: 'hedge', h: 0.95, verge: 'lawn', deep: 12, bound: 'rail', tree: 14, kinds: AVENUE, walk: 15 }],
    // ---- Moulsari Avenue's corner: the long wall, brick below and cream above, small trees along it
    [1512, 1586, -1, { kerb: null, verge: 'dust', deep: 7, bound: 'wall', tree: 7, kinds: ['round'], size: 0.72, walk: 17 }],
    // ---- Cyber City beside the metro: grass, ropes and a hedge, as the drive has it
    [1586, 1706, -1, { kerb: 'rope', verge: 'lawn', deep: 10, bound: 'hedge', tree: 17, kinds: AVENUE, walk: 10 }],
    [1738, 1906, -1, { kerb: 'hedge', h: 0.95, verge: 'lawn', deep: 10, bound: 'rail', tree: 15, kinds: AVENUE, walk: 12 }],
    [1918, 2014, -1, { kerb: 'wbeam', verge: 'scrub', deep: 11, bound: 'net', tree: 10, kinds: AVENUE, walk: 30 }],
    // ---- the border's belt of eucalyptus round the flyover's foot, and along the rail before and after it
    [758, 1075, -1, { belt: { lo: 3, hi: 23, every: 5, row: 5, kinds: ['gum', 'gum', 'gum', 'gum', 'peepal', 'round'], size: 1.08 } }],
    [1080, 1200, -1, { belt: { lo: 10, hi: 24, every: 8, row: 7, kinds: ['gum', 'gum', 'peepal'] } }],
    // ---- the strip of green between the service roads and the expressway
    [2332, 758, 1, { plant: 'mixed', h: 0.82, w: 1.25 }],
    [1075, 2014, 1, { plant: 'mixed', h: 0.82, w: 1.25 }],
  ],
  mahipalpur: [
    // ---- the village's main road: shops and hotels right up to the footpath, the dust between them
    [1926, 560, -1, { kerb: null, verge: 'dust', deep: 5, bound: null, tree: 38, kinds: ['round', 'peepal'], size: 0.8, walk: 8 }],
    [1926, 566, 1, { kerb: null, verge: 'dust', deep: 5, bound: null, tree: 38, kinds: ['round', 'peepal'], size: 0.8, walk: 8 }],
    // ---- Rangpuri's hairpin onto the highway: the guard rail, scrub and the airport's belt of trees
    // (the highway's other carriageway runs beside it on the left from here to the crossing: ROADS)
    [611, 742, -1, { kerb: 'wbeam', verge: 'scrub', deep: 3, bound: null, walk: 40, belt: { lo: 18, hi: 34, every: 8, row: 6, kinds: ['gum', 'peepal', 'round'] } }],
    [588, 742, 1, { kerb: null, verge: 'dust', deep: 10, bound: null, tree: 16, kinds: ['peepal', 'round'], walk: 14 }],
    // ---- the flyover: eucalyptus on the islands between the highway's roads
    [742, 1408, -1, { belt: { lo: 18, hi: 52, every: 8, row: 7, kinds: ['gum', 'gum', 'round', 'peepal'], size: 1.05 } }],
    // ---- down to the junction, and Abdul Gaffar Khan Marg: paved forecourts, trees in the footpath
    [1408, 1506, -1, { kerb: 'wbeam', verge: 'scrub', deep: 9, bound: null, walk: 30, belt: { lo: 25, hi: 46, every: 8, row: 7, kinds: ['gum', 'peepal', 'round'] } }],
    [1408, 1536, 1, { kerb: null, verge: 'setts', deep: 8, bound: null, tree: 20, kinds: ['round'], walk: 9 }],
    [1536, 1900, -1, { kerb: null, verge: 'setts', deep: 8, bound: null, tree: 21, kinds: ['round', 'round', 'peepal'], size: 0.9, walk: 8 }],
    [1536, 1900, 1, { kerb: null, verge: 'setts', deep: 8, bound: null, tree: 21, kinds: ['round', 'round', 'peepal'], size: 0.9, walk: 8 }],
    // ---- the medians
    [1436, 1510, 0, { plant: 'mixed', h: 0.8, w: 1.3 }],
    [1652, 1872, 0, { plant: 'mixed', h: 0.8, w: 1.3 }],
  ],
};

/** Things of their own on the footpaths (gurugramThings.js): [s, side, kind, how]. */
export const THINGS = {
  cyber: [
    [655, -1, 'booth'], [1088, 1, 'booth'], [2262, 1, 'booth'], [1236, -1, 'booth'],
    [300, -1, 'kiosk'], [452, -1, 'kiosk', { board: 'b_momo' }], [696, -1, 'kiosk'], [702, 1, 'kiosk'], [1040, 1, 'kiosk', { board: 'b_dosa' }], [1176, -1, 'kiosk'], [2270, -1, 'kiosk'],
    [620, 1, 'seller'], [710, -1, 'seller'], [905, -1, 'seller'], [1060, 1, 'seller'], [1080, 1, 'seller'], [1104, -1, 'seller'], [606, 1, 'seller'],
    [366, -1, 'handcart', { load: 'cartons' }], [440, -1, 'handcart', { load: 'sacks' }], [600, -1, 'handcart', { load: 'pipes' }], [646, 1, 'handcart'], [668, -1, 'handcart', { load: 'none' }], [835, 1, 'handcart', { load: 'cartons' }],
    [30, 1, 'cabinet'], [286, 1, 'cabinet'], [412, -1, 'cabinet'], [782, 1, 'cabinet'], [968, -1, 'cabinet'], [1636, -1, 'cabinet'], [2008, 1, 'cabinet'], [2190, -1, 'cabinet'],
    [422, -1, 'transformer'], [604, 1, 'transformer'], [976, 1, 'transformer'], [1702, 1, 'transformer'],
    [1612, -1, 'barricade', { n: 3 }], [2052, -1, 'barricade', { n: 4 }], [430, 1, 'barricade', { n: 3 }],
    [2060, -1, 'works'], [448, 1, 'works'],
    ...[733, 768, 818, 858, 872, 1078, 1108, 1132].map((s) => [s, -1, 'planter']), ...[740, 790, 846, 898, 1046, 1082, 1200, 1226].map((s) => [s, 1, 'planter']),
    [728, -1, 'poster'], [826, 1, 'poster'], [1012, -1, 'poster'], [1172, 1, 'poster'], [2352, -1, 'poster'], [2404, 1, 'poster'], [150, 1, 'poster'], [884, 1, 'poster'],
    [94, 1, 'slab', { name: 'l_neem' }], [1610, -1, 'slab', { name: 'l_kavya', pale: 1 }], [1662, -1, 'slab', { name: 'l_zen', pale: 1 }], [1826, -1, 'slab', { name: 'l_nav' }], [2080, -1, 'slab', { name: 'l_vayu' }], [2034, 1, 'slab', { name: 'l_urvi', pale: 1 }],
    [2384, -1, 'bench'], [12, -1, 'bench'], [128, 1, 'bench'], [2250, 1, 'bench'], [2212, 1, 'bench'], [892, -1, 'bench'], [1072, 1, 'bench'],
  ],
  nh48: [
    [312, -1, 'booth'], [1108, -1, 'booth'], [1480, -1, 'booth'], [1746, -1, 'booth'],
    [28, -1, 'kiosk'], [404, -1, 'kiosk', { board: 'b_dosa' }], [590, -1, 'kiosk'], [724, -1, 'kiosk', { board: 'b_momo' }], [1520, -1, 'kiosk'], [1700, -1, 'kiosk'], [1924, -1, 'kiosk'],
    [40, -1, 'seller'], [310, -1, 'seller'], [596, -1, 'seller'], [1390, -1, 'seller'], [1530, -1, 'seller'], [1744, -1, 'seller'],
    [446, -1, 'handcart', { load: 'cartons' }], [544, -1, 'handcart', { load: 'pipes' }], [638, -1, 'handcart', { load: 'sacks' }], [1548, -1, 'handcart', { load: 'none' }],
    [80, -1, 'cabinet'], [344, -1, 'cabinet'], [490, -1, 'cabinet'], [1236, -1, 'cabinet'], [1484, -1, 'cabinet'], [1800, -1, 'cabinet'], [1936, -1, 'cabinet'],
    [134, -1, 'transformer'], [540, -1, 'transformer'], [736, -1, 'transformer'], [1574, -1, 'transformer'],
    [2342, -1, 'barricade', { n: 4 }], [1104, -1, 'barricade', { n: 3 }], [452, -1, 'barricade', { n: 3 }], [2000, -1, 'barricade', { n: 3 }],
    [2350, -1, 'works'], [1994, -1, 'works'], [640, -1, 'works'],
    [2380, -1, 'slab', { name: 'l_tri' }], [74, -1, 'slab', { name: 'l_nav' }], [262, -1, 'slab', { name: 'l_mayura', pale: 1 }], [396, -1, 'slab', { name: 'l_urvi', pale: 0 }], [1296, -1, 'slab', { name: 'l_ambar', pale: 1 }], [1436, -1, 'slab', { name: 'l_centre' }], [1640, -1, 'slab', { name: 'l_kavya' }], [1966, -1, 'slab', { name: 'l_lotus' }],
    [130, -1, 'poster'], [330, -1, 'poster'], [630, -1, 'poster'], [1310, -1, 'poster'], [1666, -1, 'poster'], [1868, -1, 'poster'],
    [20, -1, 'bench'], [232, -1, 'bench'], [1330, -1, 'bench'], [1376, -1, 'bench'], [1636, -1, 'bench'], [1756, -1, 'bench'],
    ...[1306, 1322, 1338, 1354, 1370].map((s) => [s, -1, 'planter']),
  ],
  mahipalpur: [
    [1498, -1, 'booth'], [612, 1, 'booth'], [1896, -1, 'booth'],
    [20, 1, 'kiosk'], [160, -1, 'kiosk', { board: 'b_momo' }], [330, 1, 'kiosk'], [480, -1, 'kiosk', { board: 'b_dosa' }], [600, 1, 'kiosk'], [1560, 1, 'kiosk', { board: 'b_momo' }], [1680, -1, 'kiosk'], [1830, 1, 'kiosk'], [2010, -1, 'kiosk'], [2130, 1, 'kiosk', { board: 'b_dosa' }], [2290, 1, 'kiosk'],
    ...[14, 58, 122, 176, 232, 300, 372, 428, 502, 1550, 1604, 1690, 1764, 1812, 1960, 2030, 2098, 2160, 2222, 2320].flatMap((s, k) => [[s, k % 2 ? 1 : -1, 'seller']]),
    ...[[36, 1, 'cartons'], [146, 1, 'sacks'], [262, -1, 'pipes'], [344, 1, 'cartons'], [410, 1, 'none'], [520, 1, 'sacks'], [1622, 1, 'cartons'], [1740, -1, 'none'], [1984, 1, 'cartons'], [2066, -1, 'sacks'], [2196, 1, 'pipes'], [2262, -1, 'cartons'], [2340, 1, 'none']].map(([s, sg, load]) => [s, sg, 'handcart', { load }]),
    [90, -1, 'transformer'], [420, 1, 'transformer'], [1700, 1, 'transformer'], [2080, 1, 'transformer'], [2250, -1, 'transformer'],
    ...[48, 214, 290, 454, 1596, 1650, 1776, 1970, 2118, 2280].map((s, k) => [s, k % 2 ? 1 : -1, 'cabinet']),
    [1488, -1, 'barricade', { n: 4 }], [1568, 1, 'barricade', { n: 3 }], [703, -1, 'barricade', { n: 3 }],
    [1590, -1, 'works'], [1410, 1, 'works'],
    ...[128, 316, 1580, 1724, 1850, 2044, 2180].map((s, k) => [s, k % 2 ? 1 : -1, 'poster']),
    [1598, -1, 'bench'], [1716, 1, 'bench'], [1800, -1, 'bench'], [2000, 1, 'bench'], [266, 1, 'bench'],
  ],
};

/**
 * The direction signs (gurugramSigns.js), besides the gantries (the layouts' decor.gantries, their
 * `boards`) and the boards on the foot bridges (BIG): [s, side (0: in the median), 'mast' | 'post',
 * board]. One before each road that really leaves the lap; the boards are gurugramSheet.js GUIDES'.
 */
export const SIGNS = {
  cyber: [
    [404, -1, 'mast', 'g_mehrauli'], // (where the real one with these names stands, short of the Sikanderpur underpass)
    [593, -1, 'mast', 'g_golf'], // out of the underpass: Golf Course Road to the left, MG Road round to the right
    [908, -1, 'mast', 'g_phase1'], // the road at 952
    [2228, 0, 'mast', 'g_cyber'], // the turn off the highway
  ],
  nh48: [
    [272, -1, 'mast', 'g_udyog'], // Shankar Chowk Road, at 325
    [1636, -1, 'mast', 'g_cybercity'], // the Sector Road, at 1706, past the station
  ],
  mahipalpur: [
    [506, -1, 'mast', 'g_rangpuri'], // the highway: its Gurugram side at 573, round the hairpin for Delhi's
    [1446, -1, 'mast', 'g_kunj'], // the crossing
    [1893, -1, 'post', 's_vasant'], // the fork at 1902: the marg straight on, the village to the right
  ],
};

/**
 * The bus shelters in their order round the lap (streetProps.js finds the straights they stand on;
 * gurugramThings.js, shelter, builds them): the name on each, the map's own stop nearest to it.
 */
export const SHELTERS = { cyber: ['n_phase3', 'n_mgroad'], nh48: ['n_cyber', 'n_sirhaul'], mahipalpur: ['n_village', 'n_cross'] };

/** Paint on the road: [s, 'arrows', one for each lane from the left], [s, 'slow'], [s, 'rumble']. */
// (only where a road really goes that way: LEFT before one on the left, TURN where the lap itself turns right)
const ON = ['ahead', 'ahead', 'ahead', 'ahead'], TURN = ['ahead', 'ahead', 'right', 'right'], LEFT = ['left', 'both', 'ahead', 'ahead'], THREE = ['ahead', 'ahead', 'ahead'];
export const PAINT = {
  cyber: [
    [150, 'arrows', ON], [212, 'slow'], [236, 'rumble'], [342, 'arrows', ON], [442, 'slow'], [456, 'rumble'], [602, 'arrows', LEFT], [738, 'arrows', ON], [920, 'arrows', LEFT], [1040, 'arrows', ON], [1138, 'arrows', ON], [1216, 'arrows', ON], [1276, 'slow'],
    [1290, 'rumble'], [1640, 'arrows', ON], [1712, 'arrows', ON], [1862, 'arrows', ON], [2012, 'arrows', ON], [2120, 'arrows', LEFT], [2206, 'rumble'], [2240, 'slow'], [2256, 'arrows', TURN], [2392, 'arrows', ON],
  ],
  nh48: [
    [120, 'arrows', ON], [236, 'rumble'], [300, 'arrows', LEFT], [470, 'arrows', ON], [640, 'arrows', ON], [704, 'slow'], [722, 'rumble'],
    [1092, 'slow'], [1112, 'rumble'], [1126, 'arrows', ON], [1250, 'arrows', ON], [1400, 'arrows', ON], [1464, 'arrows', LEFT], [1590, 'rumble'], [1672, 'arrows', LEFT], [1786, 'arrows', ON], [1880, 'arrows', LEFT], [1982, 'slow'], [1998, 'rumble'],
    [2372, 'arrows', ON],
  ],
  mahipalpur: [
    [86, 'slow'], [104, 'rumble'], [330, 'slow'], [346, 'rumble'], [536, 'slow'], [552, 'rumble'], [660, 'arrows', ['both', 'ahead', 'ahead']], [1424, 'arrows', ['ahead', 'right', 'right']], [1470, 'slow'], [1486, 'rumble'],
    [1606, 'arrows', ['ahead', 'ahead', 'right']], [1690, 'arrows', THREE], [1744, 'arrows', ['left', 'ahead', 'ahead']], [1846, 'arrows', ['ahead', 'right', 'right']], [1874, 'slow'], [1888, 'rumble'], [2120, 'slow'], [2136, 'rumble'],
  ],
};

/**
 * What crosses the road or strides beside it (gurugramBig.js), set down before the buildings:
 * ['planted' | 'truss', s, how], ['pylons', from, to, side, m out], ['canopy', s, side, how].
 * A bridge's how: sign, the direction board on it to whoever drives up; back, the one on its other
 * face (to the other carriageway, or the lap's other leg); across, roof.
 */
export const BIG = {
  cyber: [
    ['planted', 40, {}],
    ['planted', 166, { sign: 'g_sikander', back: 'g_tonh' }],
    ['truss', 1746, {}],
    ['truss', 1960, { sign: 'g_vihar', roof: 'red' }],
    ['pylons', 1600, 2150, -1, 50],
  ],
  nh48: [
    ['toll', 1146, {}],
    ['truss', 494, { across: 64, sign: 'g_delhi', back: 'g_moulsari', roof: 'red' }],
    ['truss', 34, { across: 64, back: 'g_phase2' }],
    ['pylons', 392, 742, -1, 46, { every: 74 }],
    ['pylons', 1094, 1300, -1, 40, { every: 68 }],
  ],
  mahipalpur: [
    ['truss', 1734, { roof: 'red', sign: 'g_vasant' }],
    ['truss', 662, { sign: 'g_aero', left: 17.6 }], // (over both of the highway's carriageways)
  ],
};

/**
 * The roads that leave the laps where a board or an arrow says so, on their real lines (OpenStreetMap),
 * out to where they are lost to sight (gurugramRoads.js, which says how one is written): way, from
 * the lap outwards; bands, across it from its left. `under`: a road that another crosses, a hair lower.
 */
const PATH = (o) => ['walk', 2.4, { tree: 12, people: 2, ...o }], RAILS = (o = {}) => ['rail', 1.8, o];
const DUAL = (w, m, o = {}, mid = {}) => [PATH(o), ['cw', w, 2], ['median', m, { plant: 'mixed', w: m * 0.52, lamps: 30, ...mid }], ['cw', w, 2], PATH(o)];
const TWO = (w, o = {}) => [PATH({ lamps: 34, ...o }), ['cw', w, 2], PATH({ lamps: 34, from: 17, ...o })];
export const ROADS = {
  cyber: [
    // Golf Course Road, on south from the lights at Sikanderpur, the Rapid Metro's columns down its median
    { name: 'Golf Course Road', way: [[397.6, 236], [398, 243], [397.5, 254], [394, 279], [388.5, 305], [383.4, 330], [381, 372], [382, 420], [383, 485], [384, 560], [384, 640]], bands: DUAL(8, 2.6, { lamps: 32, people: 3 }, { lamps: 0, w: 1.2 }) },
    // into DLF Phase 1 off MG Road
    { name: 'Phase 1', way: [[72.5, 287], [74.5, 296], [74, 315], [30, 415], [13, 448], [-17, 513]], bands: TWO(7.4, { people: 3 }) },
    // Udyog Vihar's two roads off the highway
    { name: 'Udyog Vihar', way: [[119.6, -257], [111, -265], [103, -271], [92, -278], [16, -320], [-8, -338]], bands: TWO(8) },
    { name: 'Jwala Mill Marg', way: [[134.5, -275], [125, -282], [54, -344], [21, -372]], bands: TWO(8.4) },
    // NH-48 itself, straight on for Delhi where the lap turns right into Cyber City
    { name: 'NH-48', way: [[216, -351], [218.5, -354.1], [314.5, -473.1], [377.5, -558], [405.5, -601], [418, -637], [425, -680]], off: -15, gates: [[34, 1, ['g_delhi']]], bands: [RAILS({ tree: 11 }), ['cw', 12, 3], ['median', 1.3, { plant: 'hedge', w: 0.85, h: 0.8, lamps: 32 }], ['cw', 9, 2], RAILS()] },
  ],
  nh48: [
    { name: 'Shankar Chowk Road', way: [[84, 24.2], [77.4, 19], [56, 3], [42, -12], [-55, -93], [-279, -280]], bands: DUAL(8, 2.4) },
    { name: 'Moulsari Avenue', way: [[186.5, 20.9], [195.5, 27], [302, 100.5], [324, 116.5], [507, 239]], bands: DUAL(7.4, 2, { people: 3 }) },
    // Raghvendra Marg, into Cyber City
    { name: 'Sector Road', way: [[48.7, 193.3], [54, 197], [103, 231], [152, 265], [165, 277], [170, 290], [168, 310], [125, 398], [96, 458]], bands: DUAL(8, 3, { people: 3 }) },
    { name: 'Phase 2', way: [[-73, 337.7], [-69.6, 343.8], [-32.5, 408], [-27, 424], [-26, 445], [-24, 470]], bands: TWO(7.6) },
  ],
  mahipalpur: [
    // the highway's own two roads: the lap runs up one of them (the wrong way) and over the flyover, the other beside it all the way, up on its own deck
    { name: 'NH-48, for Gurugram', way: [[-466.5, 294.5], [-482, 329], [-553, 500], [-590, 590]], off: -7.3, bands: [RAILS({ tree: 11 }), ['cw', 11, 3], ['median', 2, { plant: 'mixed', w: 1.1, lamps: 32 }]] },
    {
      name: 'NH-48, for Delhi', lift: true, off: -7.3, gates: [[1326, 1, ['g_delhi']]], bands: [RAILS({ lamps: 34 }), ['cw', 11, 3], RAILS()],
      way: [[-606, 592], [-568.5, 500], [-533, 412], [-503, 336], [-482, 281], [-464, 234], [-456, 212], [-445, 187], [-427, 143], [-409, 99], [-391, 55], [-378, 31], [-366, 10], [-352, -13], [-336, -34], [-319, -54], [-301, -73], [-281, -90], [-259, -106], [-237, -119], [-217, -131], [-193, -145], [-152, -168], [-110, -190], [-68, -213], [-26, -236], [16, -259], [35, -273], [53, -287], [71, -302], [92, -320], [109, -335], [130, -353], [579, -748]],
    },
    { name: 'NH-48, from Delhi', way: [[129, -323.3], [593, -735]], off: -11.85, bands: [['median', 6, { plant: 'mixed', w: 1.3, tree: 14, lamps: 34 }], ['cw', 11, 3], RAILS()] },
    // to Aerocity and the terminals, over the other road before it climbs
    { name: 'Aerocity', under: -0.006, way: [[-438, 221], [-447, 210], [-462, 185], [-470, 155], [-512, 42], [-528, 2], [-551, -28], [-591, -52], [-640, -86]], bands: TWO(8) },
    // Abdul Gaffar Khan Marg, straight on where the lap turns into the village
    { name: 'Abdul Gaffar Khan Marg', way: [[476, -152], [482.4, -144.9], [486, -130], [505, -70], [553, 75], [568, 122], [590, 161], [610, 182], [667, 240]], off: -6.75, bands: DUAL(8, 3, { people: 3 }) },
  ],
};

/** Streets with their wires still overhead: [from, to, side, m out from the kerb, m apart]. */
export const WIRES = {
  cyber: [[266, 460, -1], [592, 706, -1], [272, 462, 1]],
  nh48: [[402, 556, -1], [584, 692, -1]],
  mahipalpur: [],
};
