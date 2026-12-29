import * as THREE from 'three';
import { geoFrame } from '../route.js';

// NH-48 Expressway: the Delhi–Gurgaon highway between Shankar Chowk and the
// Sirhaul toll at the Delhi border, on its real alignment (the centreline
// between the two carriageways in OpenStreetMap, scaled by 0.4). The race
// runs up the northbound service road past Cyber City, swings over all the
// lanes on an elevated U-turn flyover, races back down the southbound side
// through the toll plaza and loops over again at Shankar Chowk.

const geo = { origin: [1800, -3550], scale: 0.4 };
const frame = geoFrame(geo);

// Real centreline, south (Shankar Chowk) to north (the toll and beyond).
const REAL_AXIS = [
  [1150, -2310],
  [1819, -3099],
  [2091, -3432],
  [2316, -3736],
  [2420, -3899],
  [2449, -4016],
  [2448, -4138],
  [2403, -4267],
  [2312, -4457],
  [2264, -4580],
  [2246, -4673],
  [2255, -4796],
];
// The decorative expressway carries on along the real road at both ends.
const REAL_HIGHWAY = [[418, -1462], [860, -1985], ...REAL_AXIS, [2290, -4900], [2380, -5050], [2500, -5260]];
const REAL_TOLL = [2330, -4410];
const REAL_CYBER = [[1650, -2900], [2150, -3500]]; // the Cyber City stretch

const AXIS = REAL_AXIS.map(([x, z]) => frame.toGame(x, z).map((v) => Math.round(v * 10) / 10));
export const NH48_AXIS = AXIS;
// service-road centreline offset from the expressway axis (both sides)
export const NH48_OFFSET = 32;

const axisCurve = new THREE.CatmullRomCurve3(AXIS.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
const AXIS_LEN = axisCurve.getLength();

/** Axis point + tangent + right-hand normal at arc length u from the south end. */
function axisAt(u) {
  const t = Math.min(1, Math.max(0, u / AXIS_LEN));
  const p = axisCurve.getPointAt(t);
  const tan = axisCurve.getTangentAt(t);
  // driver's right when heading along the tangent: (-tz, tx)
  return { x: p.x, z: p.z, tx: tan.x, tz: tan.z, nx: -tan.z, nz: tan.x };
}
/** Arc length along the axis nearest a real-world point. */
function uOf([rx, rz]) {
  const [x, z] = frame.toGame(rx, rz);
  let best = 0;
  let bd = Infinity;
  for (let u = 0; u <= AXIS_LEN; u += 2) {
    const a = axisAt(u);
    const d = (a.x - x) ** 2 + (a.z - z) ** 2;
    if (d < bd) {
      bd = d;
      best = u;
    }
  }
  return best;
}

const R = NH48_OFFSET; // U-turn radius (the loops swing around the axis ends)
const U0 = 30; // south loop centre (arc length along the axis)
const U1 = AXIS_LEN - 40; // north loop centre
const RAMP = 125; // length of each approach ramp
const STEP = 55;
const U_TOLL = uOf(REAL_TOLL);
const U_CYBER = REAL_CYBER.map(uOf);

const points = [];
const marks = {};
const push = (a, side, name) => {
  if (name) marks[name] = points.length;
  points.push([Math.round((a.x + a.nx * side) * 10) / 10, Math.round((a.z + a.nz * side) * 10) / 10]);
};

// start line on the northbound (west) service road, clear of the south ramp
const uStart = U0 + RAMP + 95;
push(axisAt(uStart), -R, 'start');
for (let u = uStart + STEP; u < U1 - RAMP - 20; u += STEP) {
  push(axisAt(u), -R, u >= U_CYBER[0] && marks.cyberN0 === undefined ? 'cyberN0' : u >= U_CYBER[1] && marks.cyberN1 === undefined ? 'cyberN1' : null);
}
push(axisAt(U1 - RAMP), -R, 'nRamp0');
push(axisAt(U1 - RAMP * 0.45), -R);
// north U-turn: around the axis end, over every expressway lane
{
  const c = axisAt(U1);
  for (let k = 0; k <= 6; k++) {
    const f = (k / 6) * Math.PI;
    const ox = -Math.cos(f) * c.nx * R + Math.sin(f) * c.tx * R;
    const oz = -Math.cos(f) * c.nz * R + Math.sin(f) * c.tz * R;
    if (k === 0) marks.nLoop0 = points.length;
    if (k === 6) marks.nLoop1 = points.length;
    points.push([Math.round((c.x + ox) * 10) / 10, Math.round((c.z + oz) * 10) / 10]);
  }
}
push(axisAt(U1 - RAMP * 0.45), R);
push(axisAt(U1 - RAMP), R, 'nRamp1');
// southbound (east) service road, all the way down
for (let u = U1 - RAMP - STEP; u > U0 + RAMP + 20; u -= STEP) {
  let name = null;
  if (u <= U_TOLL && marks.toll === undefined) name = 'toll';
  else if (u <= U_CYBER[1] && marks.cyberS0 === undefined) name = 'cyberS0';
  else if (u <= U_CYBER[0] && marks.cyberS1 === undefined) name = 'cyberS1';
  push(axisAt(u), R, name);
}
push(axisAt(U0 + RAMP), R, 'sRamp0');
push(axisAt(U0 + RAMP * 0.45), R);
// south U-turn
{
  const c = axisAt(U0);
  for (let k = 0; k <= 6; k++) {
    const f = (k / 6) * Math.PI;
    const ox = Math.cos(f) * c.nx * R - Math.sin(f) * c.tx * R;
    const oz = Math.cos(f) * c.nz * R - Math.sin(f) * c.tz * R;
    if (k === 0) marks.sLoop0 = points.length;
    if (k === 6) marks.sLoop1 = points.length;
    points.push([Math.round((c.x + ox) * 10) / 10, Math.round((c.z + oz) * 10) / 10]);
  }
}
push(axisAt(U0 + RAMP * 0.45), -R);
push(axisAt(U0 + RAMP), -R, 'sRamp1');
const m = marks;
const LOOP_Y = 8.2;

export const NH48 = {
  id: 'nh48',
  city: 'gurugram',
  rev: 3, // 3: real road widths, underpasses and crests (best laps from before are kept apart)
  name: 'NH-48 EXPRESSWAY',
  short: 'NH-48',
  tagline: 'Flat out past Cyber City on the Delhi–Gurugram highway, U-turn flyovers at both ends',
  halfWidth: 9.5, // the expressway: four lanes and a shoulder each way
  sampleSpacing: 1.0,
  // the highway's dusty verges
  env: { paver: 'interlock', ground: [1.07, 0.99, 0.84], foliage: [1.02, 1.0, 0.86], lamps: 'gurugram', road: 'smooth', kerb: 'bw', sideWalks: true, gapTrees: 0.3 },
  geo,
  points,
  marks,

  elevation: [
    { cp: m.nRamp0, off: 0, y: 0 },
    { cp: m.nLoop0, off: 0, y: LOOP_Y },
    { cp: m.nLoop1, off: 0, y: LOOP_Y },
    { cp: m.nRamp1, off: 0, y: 0 },
    { cp: m.sRamp0, off: 0, y: 0 },
    { cp: m.sLoop0, off: 0, y: LOOP_Y },
    { cp: m.sLoop1, off: 0, y: LOOP_Y },
    { cp: m.sRamp1, off: 0, y: 0 },
  ],

  zones: [
    { name: 'northbound', kind: 'expressway', from: [m.start, 0], to: [m.cyberN0, 0], style: 'boulevard' },
    { name: 'cyberN', kind: 'cyber', from: [m.cyberN0, 0], to: [m.cyberN1, 0], style: 'boulevard' },
    { name: 'northbound1', kind: 'expressway', from: [m.cyberN1, 0], to: [m.nRamp0, 0], style: 'boulevard' },
    { name: 'uturnN', kind: 'uturn', from: [m.nRamp0, 0], to: [m.nRamp1, 0], style: 'flyover' },
    { name: 'southbound', kind: 'expressway', from: [m.nRamp1, 0], to: [m.cyberS0, 0], style: 'boulevard' },
    { name: 'cyberS', kind: 'cyber', from: [m.cyberS0, 0], to: [m.cyberS1, 0], style: 'boulevard' },
    { name: 'southbound1', kind: 'expressway', from: [m.cyberS1, 0], to: [m.sRamp0, 0], style: 'boulevard' },
    { name: 'uturnS', kind: 'uturn', from: [m.sRamp0, 0], to: [m.sRamp1, 0], style: 'flyover' },
    { name: 'northbound2', kind: 'expressway', from: [m.sRamp1, 0], to: [m.start, 0], style: 'boulevard' },
  ],

  // the service roads are single carriageways; the expressway beside them is
  // built by the highway decor (it runs on under both U-turns)
  // (as wide as the two dual roads that leave there, Shankar Chowk Road and Raghvendra Marg: world/junctions.js)
  mouths: [
    { at: [m.cyberN1, -50.4], side: -1, span: 10.3, reach: 18 },
    { at: [m.cyberS0, 156.5], side: -1, span: 10.7, reach: 18 },
  ],
  dividedRoads: [],
  metro: null,
  // the Rapid Metro runs beside the expressway at Cyber City
  metroLines: [{ key: 'rapid' }],
  stations: [],

  // expressway between the two service roads, following the real road on
  highway: {
    kind: 'ground',
    axis: REAL_HIGHWAY.map(([x, z]) => frame.toGame(x, z)),
    extend: 200,
    carriageway: 14, // each direction
    median: 3,
    verge: 4.1, // green strip between expressway and service road
  },

  // place names on the minimap (real metres)
  mapLabels: [['CYBER CITY', 2250, -3050], ['UDYOG VIHAR', 1450, -3350], ['SHANKAR CHOWK', 1000, -2420], ['SIRHAUL', 2050, -4560], ['NH-48', 2560, -4150]],

  cityBounds: { minX: -560, maxX: 560, minZ: -640, maxZ: 640 },
  // highway edge: green with scattered offices, housing and showrooms
  // (its surroundings from the real map and Street View: world/gurugram.js; no made-up city round it)
  gurugram: true,
  streetChunk: 400,
  cityFill: { density: 0, towers: 0, glass: 0, places: false },

  decor: {
    hoardings: [
      { cp: m.start, off: 60, side: -1, key: 'bb_autorush' },
      { cp: m.start + 4, off: 20, side: -1, key: 'bb_realestate' },
      { cp: m.cyberN1 + 2, off: 0, side: -1, key: 'bb_bollywood' },
      { cp: m.nRamp1 + 2, off: 0, side: -1, key: 'bb_samosa' },
      { cp: m.nRamp1 + 5, off: 20, side: -1, key: 'bb_chai' },
      { cp: m.cyberS0, off: 0, side: -1, key: 'bb_namaste' },
      { cp: m.sRamp1 + 1, off: 10, side: -1, key: 'bb_realestate' },
    ],
    // (what each says: world/gurugramSheet.js GUIDES)
    gantries: [
      { cp: m.start + 2, off: 0, boards: ['g_shankar'] },
      { cp: m.nRamp0, off: -60, boards: ['g_uturn'] },
      { cp: m.nRamp1 + 3, off: 0, boards: ['g_jaipur'] },
      { cp: m.sRamp0, off: -60, boards: ['g_uturn2'] },
    ],
    slogans: [
      { cp: m.start + 1, off: -20, key: 'sl_speed' },
      { cp: m.cyberN0, off: 24, key: 'sl_lane' }, // (clear of the gantry's foot)
      { cp: m.nRamp1 + 4, off: 0, key: 'sl_horn' },
      { cp: m.sRamp0 - 2, off: 0, key: 'sl_slow' },
    ],
    speedSigns: [[m.start + 3, 0], [m.nRamp1 + 6, 0]],
    flyoverBanners: [
      { at: [m.nLoop0 + 3, 0], key: 'banner_uturn' },
      { at: [m.sLoop0 + 3, 0], key: 'banner_shankar' },
    ],
    shrines: [
      { cp: m.start + 3, off: 10, side: -1, kind: 'hanuman' },
      { cp: m.nRamp1 + 7, off: 0, side: -1, kind: 'shiv' },
    ],
  },
};
