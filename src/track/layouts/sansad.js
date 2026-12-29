import { realRoute } from '../route.js';

// Jantar Mantar to Parliament: Delhi's protest route, traced from the real
// road map (OpenStreetMap; see src/track/route.js for the coordinate frame).
// The lap starts at the dharna site on Jantar Mantar Road beside the old
// observatory, runs the march route south past Rotary No. 2 and along
// Raisina Road to the roundabout at Parliament, swings past the new
// Parliament on Red Cross Road, then climbs Sansad Marg through Patel Chowk
// and turns back at the police lines into a hairpin onto Jantar Mantar Road.
// Real distances scaled by 0.85 — almost life size.

const geo = { origin: [14000, -16850], scale: 0.85 };

const { points, marks: m } = realRoute({
  ...geo,
  radius: 30,
  waypoints: [
    // Jantar Mantar Road, heading south from the dharna site (start)
    [14281, -17150, { mark: 'start' }],
    [14278, -17040, { mark: 'dharna' }],
    [14272, -16880],
    [14270, -16790, { r: 40, mark: 'rotary2' }],
    [14268, -16734],
    [14258, -16580, { mark: 'jm2' }],
    [14247, -16420, { r: 26, mark: 'raisinaTurn' }],
    // Raisina Road to the Parliament roundabout
    [14076, -16325, { mark: 'raisina' }],
    [13961, -16276],
    [13915, -16252, { r: 24, mark: 'rotary45' }],
    // Red Cross Road past the new Parliament
    [13780, -16340, { mark: 'parliament' }],
    [13635, -16440, { r: 24, mark: 'redCross' }],
    // Sansad Marg north-east through Patel Chowk
    [13724, -16595, { mark: 'sansad0' }],
    [13833, -16763],
    [13950, -16950, { r: 40, mark: 'patelChowk' }],
    [14009, -16983],
    [14120, -17170, { mark: 'sansad1' }],
    [14225, -17349, { mark: 'policeLine' }],
    // the hairpin round the observatory's corner onto Jantar Mantar Road
    [14250, -17395, { r: 22, mark: 'hairpin' }],
    [14290, -17282, { r: 22 }],
  ],
});

export const SANSAD = {
  id: 'sansad',
  city: 'delhi',
  rev: 1,
  name: 'JANTAR MANTAR – SANSAD MARG',
  short: 'Jantar Mantar',
  tagline: 'Race the march route: from the Jantar Mantar dharna to Parliament and back up Sansad Marg',
  halfWidth: 8, // Sansad Marg and Raisina Road: wide Lutyens' avenues
  sampleSpacing: 1.0,
  // Lutyens' Delhi: lawns, red sandstone pavements, heritage lamps, big old trees
  env: { paver: 'sandstone', ground: [0.74, 0.98, 0.6], lamps: 'heritage', treeScale: 1.3, lowrise: 'colonial', foliage: [0.6, 0.8, 0.62], road: 'smooth', sideWalks: true, gapTrees: 0.6, hoardings: false },
  geo,
  points,
  marks: m,
  startBanner: 'banner_start_delhi',
  elevation: [],

  zones: [
    { name: 'dharna', kind: 'protest', from: [m.hairpin, 25], to: [m.rotary2, -30], style: 'boulevard' },
    { name: 'jmRoad', kind: 'lutyens', from: [m.rotary2, -30], to: [m.raisinaTurn, 0], style: 'boulevard' },
    { name: 'raisina', kind: 'govt', from: [m.raisinaTurn, 0], to: [m.rotary45, 0], style: 'boulevard' },
    { name: 'parliament', kind: 'parliament', from: [m.rotary45, 0], to: [m.redCross, 30], style: 'boulevard' },
    { name: 'sansadMarg', kind: 'govt', from: [m.redCross, 30], to: [m.hairpin, 25], style: 'boulevard' },
  ],

  dividedRoads: [
    { from: [m.raisinaTurn, 35], to: [m.rotary45, -30] },
    { from: [m.redCross, 40], to: [m.patelChowk, -35] },
    { from: [m.patelChowk, 35], to: [m.policeLine, -15] },
  ],
  metro: null,
  stations: [],

  // the Delhi set pieces (src/world/delhi.js), real metres
  delhi: {
    jantarMantar: { at: [14346, -17371] },
    protest: { from: [m.hairpin, 40], to: [m.rotary2, -40], stage: [m.start, 40] },
    police: [
      { cp: m.policeLine, off: -40, side: -1 },
      { cp: m.rotary2, off: 10, side: 1 },
      { cp: m.raisina, off: 0, side: -1, cannon: true },
      { cp: m.rotary45, off: -25, side: 1 },
      { cp: m.parliament, off: 10, side: 1 },
    ],
    barricades: [
      // the march is stopped short of Parliament: barricades across the
      // side streets and along the kerbs
      { from: [m.raisina, -30], to: [m.rotary45, -10] },
      { from: [m.parliament, -30], to: [m.redCross, -20] },
    ],
    parliament: { oldAt: [13524, -16275], newAt: [13722, -16267] },
    gurdwara: { at: [13611, -17283] },
    metro: true,
  },

  mapLabels: [['JANTAR MANTAR', 14420, -17330], ['PARLIAMENT', 13600, -16180], ['SANSAD MARG', 13700, -16800], ['PATEL CHOWK', 14010, -17040], ['CONNAUGHT PLACE', 14600, -17760], ['RAISINA RD', 14180, -16300]],

  cityBounds: { minX: -480, maxX: 440, minZ: -600, maxZ: 640 },
  cityFill: { style: 'delhi', density: 0.6 },

  decor: {
    hoardings: [],
    gantries: [
      { cp: m.jm2, off: 0, boards: ['g_parl'] },
      { cp: m.sansad0, off: 30, boards: ['g_cp'] },
      { cp: m.sansad1, off: 20, boards: ['g_jantar'] },
    ],
    slogans: [
      { cp: m.dharna, off: 60, key: 'sl_delhi_lane' },
      { cp: m.jm2, off: 40, key: 'sl_speed' },
      { cp: m.sansad0, off: 0, key: 'sl_delhi_belt' },
      { cp: m.sansad1, off: -40, key: 'sl_horn' },
    ],
    speedSigns: [[m.raisinaTurn, -40], [m.rotary45, -40], [m.redCross, -40], [m.policeLine, -20]],
    shrines: [],
  },
};
