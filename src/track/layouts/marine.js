import * as THREE from 'three';
import { realRoute, geoFrame } from '../route.js';

// South Mumbai at its real size (1:1), traced from OpenStreetMap and checked
// against four drives through it (2025-26 dashcam videos: both directions
// along Marine Drive, by day, at sunset and at night; Churchgate).
//
// The lap runs as the traffic does, on the left. North up the sea-side
// carriageway of Marine Drive (Netaji Subhash Chandra Bose Marg) from below
// Dinshaw Wachha Road, the sea on the left all the way, past Kilachand
// Chowk to the median crossing at G Road; round through it and back south
// down the inland carriageway past the Art Deco row; left at Kilachand Chowk
// onto Veer Nariman Road past Brabourne Stadium to Churchgate and Eros;
// right down Maharshi Karve Road along the Oval Maidan, its Art Deco row on
// the right and the High Court and the Rajabai Tower across the grass; right
// along Madame Cama Road to the Air India Building, and right onto Marine
// Drive again. (Every turn one the map allows but one: from Veer Nariman
// Road into Maharshi Karve Road at Churchgate, a real junction whose turn the
// map leaves out.)
//
// Marine Drive's two carriageways are 11-17 m apart on the map (13.9 m on
// average: OpenStreetMap's lines wander a little, the road doesn't), so they
// are one smoothed line between them (SPINE, real metres in Mumbai's frame,
// from the tip of Nariman Point to G Road) offset either side by half of
// SEP: the lap's two legs there (Track.twin), and where only one of them is
// the lap's, the other carriageway beside it (a closed median: dividedRoads).

const SEP = 14.5; // centre to centre: a 10.8 m carriageway each way, the 3.7 m median (kerbs, grass, the fence) between
const R = SEP / 2;
const geo = { origin: [600, 600], scale: 1, frame: 'mumbai' };
const frame = geoFrame(geo);

// the median's line, tip of Nariman Point (south-west) to G Road (north), every 15 m
const SPINE = [[-146.2, 1588.2], [-136.7, 1576.6], [-127.2, 1565.0], [-117.7, 1553.3], [-108.3, 1541.7], [-98.8, 1530.1], [-89.3, 1518.5], [-79.8, 1506.9], [-70.3, 1495.3], [-60.8, 1483.6], [-51.3, 1472.0], [-41.8, 1460.4], [-32.3, 1448.8], [-22.8, 1437.2], [-13.3, 1425.6], [-3.7, 1414.1], [5.8, 1402.5], [15.3, 1390.9], [24.9, 1379.3], [34.4, 1367.7], [44.0, 1356.2], [53.5, 1344.6], [63.0, 1333.0], [72.6, 1321.4], [82.1, 1309.9], [91.6, 1298.3], [101.0, 1286.6], [110.2, 1274.7], [119.2, 1262.7], [127.9, 1250.5], [136.4, 1238.1], [144.7, 1225.6], [153.0, 1213.2], [161.4, 1200.7], [169.7, 1188.2], [178.0, 1175.7], [186.1, 1163.1], [194.0, 1150.4], [201.6, 1137.4], [209.0, 1124.4], [216.4, 1111.3], [223.7, 1098.2], [230.9, 1085.1], [238.1, 1071.9], [245.1, 1058.6], [251.9, 1045.3], [258.6, 1031.9], [265.2, 1018.4], [271.7, 1004.9], [278.1, 991.3], [284.4, 977.7], [290.7, 964.1], [296.9, 950.4], [303.0, 936.7], [309.0, 922.9], [314.9, 909.2], [320.8, 895.4], [326.6, 881.5], [332.2, 867.6], [337.6, 853.6], [342.9, 839.6], [347.9, 825.5], [352.7, 811.3], [357.4, 797.0], [361.8, 782.7], [366.2, 768.3], [370.5, 753.9], [374.7, 739.6], [378.9, 725.2], [382.9, 710.7], [386.6, 696.2], [390.1, 681.6], [393.5, 667.0], [396.7, 652.3], [399.9, 637.7], [403.1, 623.0], [406.3, 608.3], [409.5, 593.7], [412.5, 579.0], [415.5, 564.3], [418.3, 549.6], [420.8, 534.8], [423.2, 520.0], [425.3, 505.1], [427.2, 490.2], [429.0, 475.3], [430.8, 460.4], [432.5, 445.5], [434.2, 430.6], [435.8, 415.7], [437.5, 400.8], [439.0, 385.9], [440.6, 371.0], [442.1, 356.1], [443.5, 341.1], [444.5, 326.2], [445.1, 311.2], [445.3, 296.2], [445.3, 281.2], [445.1, 266.2], [445.0, 251.2], [444.9, 236.2], [444.8, 221.2], [444.7, 206.2], [444.6, 191.2], [444.3, 176.2], [443.9, 161.2], [443.2, 146.2], [442.3, 131.2], [441.3, 116.3], [440.1, 101.3], [438.8, 86.4], [437.4, 71.4], [435.8, 56.5], [434.0, 41.6], [432.0, 26.8], [429.7, 11.9], [427.3, -2.9], [424.8, -17.7], [422.3, -32.5], [419.7, -47.2], [417.1, -62.0], [414.4, -76.8], [411.7, -91.5], [408.8, -106.2], [405.8, -120.9], [402.8, -135.6], [399.5, -150.3], [396.1, -164.9], [392.5, -179.4], [388.9, -194.0], [385.1, -208.5], [381.2, -223.0], [377.3, -237.5], [373.3, -251.9], [369.2, -266.3], [365.9, -277.6], [362.7, -288.0]];
// along the spine (m from the tip): where the real junctions cross it (OSM)
const AT = { vinay: 187, airIndia: 552, dinshaw: 802, kilachand: 1037, dRoad: 1421 };
const START = 690; // the start line, on the sea side between Madame Cama Road and Dinshaw Wachha Road
// the median's kerbs, painted in black and white blocks: knee high where the
// fence stands on them (Dinshaw Wachha Road to G Road), lower before it (the
// drives' close-ups, 4:16 and 11:28)
const KERB = { low: 0.32, high: 0.42 };

// (real metres)
const curve = new THREE.CatmullRomCurve3(SPINE.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
curve.arcLengthDivisions = 4000;
const LEN = curve.getLength();
const spine = (u) => {
  const t = Math.min(1, Math.max(0, u / LEN));
  const p = curve.getPointAt(t);
  const d = curve.getTangentAt(t);
  return { x: p.x, z: p.z, tx: d.x, tz: d.z, rx: -d.z, rz: d.x };
};
const sea = (u) => {
  const a = spine(u);
  return [a.x - a.rx * R, a.z - a.rz * R];
};
const land = (u) => {
  const a = spine(u);
  return [a.x + a.rx * R, a.z + a.rz * R];
};
// where two lines (a point and a direction each) cross
const cross = ([ax, az], [ux, uz], [bx, bz], [vx, vz]) => {
  const den = ux * vz - uz * vx;
  const t = ((bx - ax) * vz - (bz - az) * vx) / den;
  return [Math.round((ax + ux * t) * 10) / 10, Math.round((az + uz * t) * 10) / 10];
};
const dir = (a, b) => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
};

const wp = [];
const STEP = 8;
const named = (leg, u0, u1) => {
  for (const [k, v] of Object.entries(AT)) if ((v - u0) * (v - u1) <= 0 && v !== u1) return leg + k[0].toUpperCase() + k.slice(1);
  return null;
};
const done = new Set();
const mark = (name) => (name && !done.has(name) ? (done.add(name), name) : null);
const add = (p, o) => wp.push([Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10, o || {}]);

// north along the sea from the start line to G Road
add(sea(START), { mark: 'start' });
let prev = START;
for (let u = START + STEP; u < LEN - 6; u += STEP) {
  const nm = mark(named('n', prev, u));
  add(sea(u), nm ? { mark: nm } : null);
  prev = u;
}
add(sea(LEN - 2), { mark: 'nGRoad', r: 2 });
// round through the median at G Road (a right-hand U-turn about the spine's end)
{
  const a = spine(LEN);
  const K = 12;
  for (let k = 0; k <= K; k++) {
    const f = (k / K) * Math.PI;
    const p = [a.x - Math.cos(f) * a.rx * R + Math.sin(f) * a.tx * R, a.z - Math.cos(f) * a.rz * R + Math.sin(f) * a.tz * R];
    add(p, { r: 2, mark: k === 0 ? 'uN0' : k === K / 2 ? 'gRoad' : k === K ? 'uN1' : undefined });
  }
}
add(land(LEN - 2), { mark: 'sGRoad', r: 2 });
// south down the inland carriageway, the Art Deco row on the left
prev = LEN - 2;
for (let u = LEN - 2 - STEP; u > AT.kilachand + 40; u -= STEP) {
  const nm = mark(named('s', prev, u));
  add(land(u), nm ? { mark: nm } : null);
  prev = u;
}
// Kilachand Chowk: left onto Veer Nariman Road
const VN = [[750.1, 758.4], [784.7, 767.5], [835.2, 777.0]];
// (Veer Nariman Road's line from the junction: the map's, Kilachand Chowk to (750, 758))
const kc = cross(land(AT.kilachand + 20), dir(land(AT.kilachand + 20), land(AT.kilachand - 20)), VN[0], dir([393.9, 706.1], VN[0]));
add(kc, { r: 15, mark: 'kilachand' });
for (const p of VN) add(p);
// Churchgate: right at the junction itself (its statue's island on the
// right) and down Maharshi Karve Road, the map's southbound carriageway:
// it leaves the junction where Veer Nariman Road's westbound side meets it,
// jinks east round the island where the two carriageways part, and runs
// along the Oval Maidan's railing (Street View's drive down it, 2021 and
// 2026, within 2 m of this line)
const CG = [854.0, 780.5];
const MK_IN = [[861.5, 805.0], [866.5, 842.0], [873.5, 866.0], [877.5, 884.0], [877.6, 900.0]];
const MK = [[869.0, 1147.0], [862.0, 1272.0], [857.0, 1379.0]];
add(CG, { r: 9, mark: 'churchgate' });
add(MK_IN[0], { r: 10 });
add(MK_IN[1], { r: 18 });
add(MK_IN[2], { r: 14 });
add(MK_IN[3], { r: 14 });
add(MK_IN[4]);
add(MK[0], { mark: 'oval' });
add(MK[1]);
add(MK[2]);
// right along Madame Cama Road, past the Oval's south end, Mantralaya and the NCPA's towers
const MC = [[766.0, 1501.0], [743.0, 1500.0], [728.0, 1491.0], [718.0, 1484.0], [630.0, 1421.0], [321.0, 1233.0]];
const mc = cross(MK[2], dir(MK[1], MK[2]), MC[0], dir(MC[0], MC[1]));
add(mc, { r: 12, mark: 'madameCama' });
for (const p of MC) add(p);
// the Air India Building: right onto Marine Drive, the sea on the left again
const ai = cross(MC[5], dir(MC[4], MC[5]), sea(AT.airIndia - 30), dir(sea(AT.airIndia - 30), sea(AT.airIndia + 30)));
add(ai, { r: 16, mark: 'airIndia' });
for (let u = AT.airIndia + 40; u < START - 4; u += STEP) add(sea(u));

const { points, marks: m } = realRoute({ ...geo, radius: 20, spacing: 4, waypoints: wp });

/** Marine Drive's median line in game metres at u m from the tip of Nariman Point (for the builders: world/mumbai.js). */
export const MARINE_SPINE = {
  length: LEN,
  sep: SEP,
  at_: AT,
  start: START,
  kerb: KERB,
  at(u) {
    const a = spine(u);
    const [x, z] = frame.toGame(a.x, a.z);
    return { x, z, tx: a.tx, tz: a.tz, rx: a.rx, rz: a.rz };
  },
};

export const MARINE = {
  id: 'marine',
  city: 'mumbai',
  rev: 3,
  name: 'MARINE DRIVE',
  short: 'Marine Drive',
  tag: 'Marine Drive',
  tagline: "Up the Queen's Necklace by the sea, back past the Art Deco row, round Churchgate and the Oval Maidan",
  // three lanes each way, 10.8 m kerb to kerb (the drives: lanes about 3.5 m)
  halfWidth: 5.4,
  lanes: 3,
  sampleSpacing: 1.0,
  // (online, once the server has Mumbai: see ui/lobby.js)
  needs: 'mumbai',
  // Marine Drive's two legs share one median (see above): Track.twin finds the other leg
  twin: { sep: SEP, minGap: 40, kerbH: KERB.high, turn: 'mdTurn' },
  // (a long lap of long straights: the cans about 8 to the kilometre)
  nitroEvery: 125,
  // (Veer Nariman Road's lamps: black iron standards, two lanterns each; no
  // yellow line along Marine Drive's median kerb, only the kerb's paint)
  env: { paver: 'granite', ground: [0.93, 0.95, 0.9], lamps: 'marine', heritageZones: ['vnRoad', 'madameCama'], kerb: 'bw', street: 'seaface', foliage: [0.9, 1.0, 0.86], treeScale: 1.15, parkTrees: 'none', gapTrees: 0, hoardings: { zone: 'none', side: 0 }, medianLine: 'none', tufts: false },
  geo,
  points,
  marks: m,
  startBanner: 'banner_start_mumbai',

  zones: [
    { name: 'Marine Drive', kind: 'mdNB', from: [m.start, 0], to: [m.uN0, 0], style: 'boulevard' },
    { name: 'G Road', kind: 'mdTurn', from: [m.uN0, 0], to: [m.uN1, 0], style: 'boulevard' },
    { name: 'Marine Drive', kind: 'mdSB', from: [m.uN1, 0], to: [m.kilachand, -8], style: 'boulevard' },
    { name: 'Veer Nariman Road', kind: 'vnRoad', from: [m.kilachand, -8], to: [m.churchgate, 0], style: 'boulevard' },
    { name: 'Maharshi Karve Road', kind: 'oval', from: [m.churchgate, 0], to: [m.madameCama, 0], style: 'boulevard' },
    { name: 'Madame Cama Road', kind: 'madameCama', from: [m.madameCama, 0], to: [m.airIndia, 8], style: 'boulevard' },
    { name: 'Marine Drive', kind: 'mdNB', from: [m.airIndia, 8], to: [m.start, 0], style: 'boulevard' },
  ],

  elevation: [],
  underpasses: [],
  // where the lap has only one of Marine Drive's carriageways (Kilachand Chowk
  // to the Air India Building), the other beside it across the closed median
  // with its fence; Veer Nariman Road's other carriageway across its divider
  // with its fence (shrubs before Dinshaw Wachha Road) on kerbs higher than a
  // footpath's; Veer Nariman Road's other carriageway across its walled median
  // (a planter as high as a bonnet, painted in black and white, its hedge on top)
  dividedRoads: [
    { from: [m.airIndia, 30], to: [m.nDinshaw, -10], closed: true, median: 'fence', kerbH: KERB.low },
    { from: [m.nDinshaw, -10], to: [m.nKilachand, -34], closed: true, median: 'fence', kerbH: KERB.high },
    { from: [m.kilachand, 30], to: [m.churchgate, -24], closed: true, median: 'wall' },
    // Maharshi Karve Road's northbound carriageway across its median (black
    // and white kerbs, a low hedge), parted at the island below Churchgate
    // and open at Dinshaw Wachha Road's crossing; Madame Cama Road's (grass,
    // flowering shrubs, clipped cones), open at Hutatma Rajguru Chowk (Street View)
    { from: [m.churchgate, 85], to: [m.oval, -14], closed: true, kerbH: 0.42 },
    { from: [m.oval, 12], to: [m.madameCama, -22], closed: true, kerbH: 0.42 },
    { from: [m.madameCama, 22], to: [m.madameCama, 100], closed: true, kerbH: 0.45, median: 'cones' },
    { from: [m.madameCama, 136], to: [m.airIndia, -30], closed: true, kerbH: 0.45, median: 'cones' },
  ],
  metro: null,
  stations: [],
  // (at the Air India Building, Marine Drive carries on south as Barrister
  // Rajni Patel Marg, and its other carriageway comes down to the corner: no
  // barricades across them, as on the real road; world/junctions.js)
  openMouths: ['Marine Drive', 'Barrister Rajni Patel Marg'],

  // the sea, the promenade and its wall, the median's fence and lamps, the
  // Art Deco rows (Marine Drive's and the Oval's), Nariman Point's towers,
  // Churchgate and the Oval's Gothic across the grass (world/mumbai.js)
  mumbai: {
    marine: true,
    // the BMC's blue name boards (world/mumbai.js streetSigns)
    signs: [
      { key: 'mb_netaji', at: [m.start, 60] },
      { key: 'mb_marinedrive', at: [m.uN1, 60] },
      { key: 'mb_vnroad', at: [m.kilachand, 40] },
      { key: 'mb_mkroad', at: [m.churchgate, 34] },
      { key: 'mb_madamecama', at: [m.madameCama, 34] },
      { key: 'mb_rajguru', at: [m.madameCama, 104] },
    ],
    // the BEST shelters Street View passes (the map has none along Marine
    // Drive): on the promenade before Dinshaw Wachha Road, on the Art Deco
    // row's footpath (Marine Drive, Wankhede Stadium, Government Law
    // College), by the Oval and at Mantralaya
    busStops: [
      // (the promenade's sun shelter: a flat oval canopy, benches facing the sea)
      { at: [m.start, -36], style: 'canopy' },
      { at: [m.sGRoad, 151], key: 'mb_stop_marinedrive' },
      { at: [m.sGRoad, 423], key: 'mb_stop_wankhede' },
      { at: [m.sGRoad, 776], key: 'mb_stop_lawcollege' },
      // (an older shelter by the Oval's railing: its name isn't in the pictures)
      { at: [m.oval, -237], style: 'old' },
      { at: [m.airIndia, -309], key: 'mb_stop_mantralaya' },
    ],
    // where the Victorian Gothic stands (real metres: x0, z0, x1, z1): the
    // Oval Maidan's east side, the High Court, the University and the
    // Rajabai Tower, the Old Secretariat, looking across the grass
    gothic: [[1035, 830, 1165, 1505]],
    // the Oval Maidan's middle (real metres): its cricket
    cricket: [957, 1180],
  },

  // place names on the minimap (real metres, Mumbai's frame)
  mapLabels: [['BACK BAY', 120, 300], ['CHURCHGATE', 820, 640], ['OVAL MAIDAN', 960, 1150], ['NARIMAN POINT', 60, 1420], ['MARINE LINES', 520, -420]],

  cityBounds: { minX: -1000, maxX: 650, minZ: -1500, maxZ: 1050 },
  // (the occupancy grid round the lap and out over the promenade: World)
  gridBounds: { minX: -1150, maxX: 760, minZ: -1650, maxZ: 1200 },
  // (every building here is from the real map: world/mumbai.js)
  cityFill: { style: 'mumbai', density: 0, places: false },
  // (South Mumbai's street grid is drawn in big chunks: a few draws for all of it)
  streetChunk: 480,

  decor: {
    speedSigns: [],
  },
};
