import { realRoute } from '../route.js';

// The Collision: the Doomsday event's third world (race/doomsday.js), reached
// through the portal Dr. D opens in Sky City with two thirds of his health
// gone (race/Boss.js). Where his two worlds crash into each other: a ring of
// road hanging in a crimson storm, broken into slabs (the event's design, the
// user's approval 2026-12-11; their references, Racing Game/DoomsDay/3Cities*.png:
// the shattered city). Not a map:
//  - the stitched road: down its left half Kaalgarh's setts, down its right
//    Sky City's chrome, a crack of light between them all the way round;
//  - two slab gaps, each a kicker up to the slab's broken end, a chasm, the
//    next slab lower down: airtime across;
//  - the Sky Fall straight, under the other Earth;
//  - the throne island hanging in the middle, where his wreck comes down.
// Waypoints are game metres (scale 1), the ring round the throne at the origin.

const geo = { origin: [0, 0], scale: 1 };

const { points, marks: m } = realRoute({
  ...geo,
  radius: 40,
  spacing: 20,
  waypoints: [
    // --- the landing, heading east: the stitched straight, then the first gap
    [-150, 140, { mark: 'start' }],
    [-60, 142, { mark: 'stitch' }],
    [20, 140, { mark: 'gap0' }],
    [38, 139, { mark: 'gap0L' }],
    // --- round to the south: the Sky Fall straight
    [130, 110, { r: 60, mark: 'east' }],
    [172, 10, { r: 55, mark: 'fall0' }],
    [150, -100, { r: 50, mark: 'fall1' }],
    // --- back west along the south side: the second gap
    [60, -150, { r: 50, mark: 'south' }],
    [-20, -152, { mark: 'gap1' }],
    [-38, -151, { mark: 'gap1L' }],
    // --- the west end, round to the landing
    [-140, -122, { r: 55, mark: 'sw' }],
    [-192, -20, { r: 60, mark: 'west' }],
    [-182, 90, { r: 50, mark: 'nw' }],
  ],
});

/**
 * The storm where the worlds meet, at every hour: crimson and black, green breaking through.
 * (The user's reference, 12 Dec: darker and harder, a red moon low in the storm for the key
 * light, heavy clouds lit red from under, lamps pooling on a wet road, the far side deep in haze.)
 */
const CRIMSON = {
  label: 'Crimson storm',
  skyTop: '#050106',
  skyMid: '#1c050b',
  skyHorizon: '#8e1c22',
  skyGround: '#120308',
  sunColor: '#ff5a46',
  sunDir: [0.55, 0.3, 0.78], // (the red moon's way: world/riftWorld.js redMoon)
  sunIntensity: 1.9, // (a harder light than the sky's glow: the slabs' shadows read)
  sunLightColor: '#ff7f66',
  hemiSky: '#6e3442',
  hemiGround: '#1c0a0e',
  hemiIntensity: 1.05,
  fogColor: '#38101a',
  fogDensity: 0.0023,
  // (storm heaps: the sky's cumulus, lit red-orange from under, near black where they're thick)
  cloudColor: '#b03a30',
  cloudShade: '#070104',
  cloudAmount: 1,
  cloudCover: 0.4,
  cumulus: 0.85,
  stars: 0,
  windowGlow: 1.3,
  lampGlow: 1.25,
  lampPool: 2.6,
  lampStreak: 1.3,
  neon: 1.5,
  chevronGlow: 0.95, // (the red barrier boards: lit, never blown out to white)
  exposure: 1.0,
  autoSelfLight: 0.12,
  skylineColor: '#1a050b',
  skylineFar: '#3a0e18',
  skyReflect: '#5a2030',
  grade: { saturation: 1.12, contrast: 1.2, warm: 0.04 },
  particleLight: 0.65,
  studGlow: 1.6,
  beam: 2,
  headlight: { intensity: 26, distance: 80, angle: 0.7, penumbra: 1, decay: 1.1 },
  // (world/roadLight.js: smoke lying red along the broken ring)
  lampLight: 0.6,
  vehLight: 1,
  lampAir: 0.032,
  mist: 0.0036,
  mistTop: 6,
  mistColor: '#4c1420',
  shadeTint: [0.004, -0.004, 0.012],
  lightTint: [0.014, 0.004, -0.01],
  hazeColor: '#4a1220',
  hazeSun: '#a8261a',
  hazeDensity: 0.0019,
  // (light through the storm: shafts round the sun's glare, a little more bloom on the cracks' and the fires' glow)
  post: { vignette: 0.4, saturation: 1.06, contrast: 1.18, warm: 0.03, exposure: 1.1, bloomStrength: 0.55, threshold: 1.15, dof: 0.45, ao: 1, shafts: 0.7 },
};

const Y = 26; // (the ring's height over the abyss)

export const RIFT = {
  id: 'rift',
  city: 'rift', // (the event's own, never on the home screen: race/doomsday.js)
  event: 'doomsday',
  world: 3, // (reached through Dr. D's second portal, never raced from a grid)
  rev: 1,
  name: 'THE COLLISION',
  short: 'The Collision',
  tagline: 'Where his worlds crash: finish him',
  halfWidth: 7.5,
  sampleSpacing: 1.0,
  laps: 99,
  nitroEvery: 75, // (pickup stations about every 250 m, as in his other worlds)
  pickups: ['rocket', 'rifle', 'shotgun', 'rocket', 'grenade', 'rifle'],
  env: {
    paver: 'granite',
    ground: [0.5, 0.36, 0.38],
    parapet: ['#4f4748', '#3a3334'], // (the walls' dark wet concrete, not the city's pale one: track/roadMesh.js)
    groundTex: 'rift', // (the abyss far below: world/riftWorld.js riftGround)
    rift: true,
    floating: true, // (no piers: the slabs hang in the air, rock under them)
    storm: true, // (lightning all race: crimson, fx/Lightning.js LOOKS.rift)
    bolts: 'rift',
    dry: true,
    noTraffic: true,
    hoardings: { zone: 'none', side: 0 },
    medianLine: 'none',
    kerb: 'grey',
    studs: true,
    busStops: false,
    tufts: false,
    presets: { morning: CRIMSON, sunset: CRIMSON, night: CRIMSON },
    look: {
      inks: false,
      vehicleSmooth: true,
      smoothLight: true,
      paint: 0.16,
      shadowSoft: 2.3,
      shadowReach: 110,
      asphalt: [1.4, 1.35, 1.35],
      grime: 1.6,
      puddles: 0.45,
      wet: 0.72, // (the sky's red and the lamps in the road, spray off the wheels over 0.4: the user's references, 12 Dec)
      cracks: 1,
      detail: true,
      ambientK: 0.85,
      sunK: 1.05,
      aoK: 1.6,
      post: { outlineStrength: 0, ao: 1.25 },
    },
  },
  geo,
  points,
  marks: m,
  startBanner: 'banner_start_rift',

  // the ring at 26 m, each gap a kicker 3 m up to the slab's broken end and the next slab
  // lower; the east side a little higher, the south lower (the slabs hang at their own heights)
  // (a key past the end of the lap holds the height round to the start)
  elevation: [
    // (the lap begins on the bend before the start mark: held up from before it)
    { cp: m.start, off: -40, y: Y },
    { cp: m.start, off: 0, y: Y },
    { cp: m.gap0, off: -40, y: Y },
    { cp: m.gap0, off: 0, y: Y + 3 },
    { cp: m.gap0L, off: 0, y: Y - 1 },
    { cp: m.east, off: 30, y: Y + 2 },
    { cp: m.fall1, off: 0, y: Y - 2 },
    { cp: m.gap1, off: -40, y: Y - 2 },
    { cp: m.gap1, off: 0, y: Y + 1 },
    { cp: m.gap1L, off: 0, y: Y - 3 },
    { cp: m.sw, off: 40, y: Y - 2 },
    { cp: m.west, off: 40, y: Y },
    { cp: m.nw, off: 400, y: Y },
  ],

  zones: [
    { name: 'stitch', kind: 'riftStitch', from: [m.nw, 0], to: [m.east, 0], style: 'flyover' },
    { name: 'fall', kind: 'riftFall', from: [m.east, 0], to: [m.south, 0], style: 'flyover' },
    { name: 'slabs', kind: 'riftSlabs', from: [m.south, 0], to: [m.nw, 0], style: 'flyover' },
  ],

  // (the gaps are real: no road across them, an auto too slow to clear one falls in and is put
  // back on the far slab, Game._voidRescue; the user, 11 Dec: "destroyed road with gaps in between")
  voids: [
    { from: [m.gap0, 1.2], to: [m.gap0L, -0.4] },
    { from: [m.gap1, 1.2], to: [m.gap1L, -0.4] },
  ],

  dividedRoads: [],
  metro: null,
  stations: [],
  landmarks: {},
  mapLabels: [],
  cityBounds: { minX: -420, maxX: 420, minZ: -380, maxZ: 380 },
  cityFill: { density: 0, towers: 0, glass: 0 },
  decor: { speedSigns: [] },
};

/** The two slab gaps: the kicker's crest mark and the landing's (world/riftWorld.js, the chasm between). */
export const RIFT_GAPS = [
  ['gap0', 'gap0L'],
  ['gap1', 'gap1L'],
];
