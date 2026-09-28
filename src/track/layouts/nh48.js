import * as THREE from 'three';

// NH-48 Expressway: the Delhi–Gurgaon highway. The race runs up the
// northbound service road beside the expressway, swings over all its lanes
// on an elevated U-turn flyover, races back down the southbound side
// (through the toll plaza) and loops over again at the south end
// (the view in the "Delhi Gurgaon Highway Without traffic" reference).
// Coordinates are metres: +X = east, +Z = south.

// Centreline of the expressway itself, south to north: a long lazy S.
const AXIS = [
  [-70, 470],
  [-58, 330],
  [-20, 190],
  [30, 50],
  [62, -90],
  [66, -230],
  [44, -370],
  [20, -500],
];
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

const R = NH48_OFFSET; // U-turn radius (the loops swing around the axis ends)
const U0 = 30; // south loop centre (arc length along the axis)
const U1 = AXIS_LEN - 40; // north loop centre
const RAMP = 110; // length of each approach ramp
const STEP = 55;

const points = [];
const marks = {};
const push = (a, side, name) => {
  if (name) marks[name] = points.length;
  points.push([Math.round((a.x + a.nx * side) * 10) / 10, Math.round((a.z + a.nz * side) * 10) / 10]);
};

// start line on the northbound (west) service road, clear of the south ramp
const uStart = U0 + RAMP + 95;
push(axisAt(uStart), -R, 'start');
for (let u = uStart + STEP; u < U1 - RAMP - 20; u += STEP) push(axisAt(u), -R);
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
for (let u = U1 - RAMP - STEP; u > U0 + RAMP + 20; u -= STEP) push(axisAt(u), R, u < AXIS_LEN * 0.55 && !marks.toll ? 'toll' : null);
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
  name: 'NH-48 EXPRESSWAY',
  short: 'NH-48',
  tagline: 'Flat out on the Delhi–Gurgaon highway, U-turn flyovers at both ends',
  halfWidth: 7,
  sampleSpacing: 1.0,
  scale: 1,
  points,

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
    { name: 'northbound', kind: 'expressway', from: [m.start, 0], to: [m.nRamp0, 0], style: 'boulevard' },
    { name: 'uturnN', kind: 'uturn', from: [m.nRamp0, 0], to: [m.nRamp1, 0], style: 'flyover' },
    { name: 'southbound', kind: 'expressway', from: [m.nRamp1, 0], to: [m.sRamp0, 0], style: 'boulevard' },
    { name: 'uturnS', kind: 'uturn', from: [m.sRamp0, 0], to: [m.sRamp1, 0], style: 'flyover' },
    { name: 'northbound2', kind: 'expressway', from: [m.sRamp1, 0], to: [m.start, 0], style: 'boulevard' },
  ],

  // the service roads are single carriageways; the expressway beside them is
  // built by the highway decor (it runs on under both U-turns)
  dividedRoads: [],
  metro: null,
  stations: [],

  // expressway between the two service roads, running on to the horizon
  highway: {
    kind: 'ground',
    axis: AXIS,
    extend: 420,
    carriageway: 14, // each direction
    median: 3,
    verge: 4.1, // green strip between expressway and service road
  },

  landmarks: { toll: { at: [m.toll, 20], side: 1 } },
  cityBounds: { minX: -520, maxX: 560, minZ: -640, maxZ: 640 },
  // highway edge: green with scattered offices, housing and showrooms
  cityFill: { density: 0.5, towers: 0.2, glass: 0.18 },

  decor: {
    hoardings: [
      { cp: 1, off: 10, side: -1, key: 'bb_autorush' },
      { cp: 4, off: 20, side: -1, key: 'bb_realestate' },
      { cp: 7, off: 0, side: -1, key: 'bb_bollywood' },
      { cp: m.nRamp1 + 2, off: 0, side: -1, key: 'bb_samosa' },
      { cp: m.nRamp1 + 5, off: 20, side: -1, key: 'bb_chai' },
      { cp: m.nRamp1 + 8, off: 0, side: -1, key: 'bb_namaste' },
      { cp: m.sRamp1 + 1, off: 10, side: -1, key: 'bb_realestate' },
    ],
    gantries: [
      { cp: 2, off: 0, signs: ['rs_nh48', 'rs_airport'] },
      { cp: m.nRamp0, off: -60, signs: ['rs_uturn'] },
      { cp: m.nRamp1 + 3, off: 0, signs: ['rs_gurugram', 'rs_jaipur'] },
      { cp: m.sRamp0, off: -60, signs: ['rs_uturn'] },
    ],
    slogans: [
      { cp: 1, off: -20, key: 'sl_speed' },
      { cp: 5, off: 0, key: 'sl_lane' },
      { cp: m.nRamp1 + 4, off: 0, key: 'sl_horn' },
      { cp: m.sRamp0 - 2, off: 0, key: 'sl_slow' },
    ],
    speedSigns: [[3, 0], [m.nRamp1 + 6, 0]],
    flyoverBanners: [
      { at: [m.nLoop0 + 3, 0], key: 'banner_uturn' },
      { at: [m.sLoop0 + 3, 0], key: 'banner_uturn' },
    ],
    shrines: [
      { cp: 3, off: 10, side: -1, kind: 'hanuman' },
      { cp: m.nRamp1 + 7, off: 0, side: -1, kind: 'shiv' },
    ],
  },
};
