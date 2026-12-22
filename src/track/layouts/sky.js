import { realRoute } from '../route.js';

// Sky City: the Doomsday event's second world (race/doomsday.js), reached through
// the portal Dr. D opens when a third of his health is gone (race/Boss.js). A
// made-up city of white towers and cyan light at dusk (the user's references,
// Racing Game/DoomsDay/3Cities*.png: the high-tech city between the fortress and
// the shattered one), not a map. One loop:
//  - the landing: the elevated highway (heading east), wide and fast, the
//    monorail beside it; you come out of the portal onto it;
//  - the Tower Jump: a kicker between two white towers, airtime off its crest;
//  - the loop ramp: right round the drum of a round car park, down three
//    floors' worth, and under the highway it came off;
//  - the Glass Tube: a long straight on the ground inside a glass tunnel;
//  - up the climb at the west end, back onto the highway.
// Waypoints are game metres (scale 1), the loop round the origin.

const geo = { origin: [0, 0], scale: 1 };

const { points, marks: m } = realRoute({
  ...geo,
  radius: 40,
  spacing: 20,
  waypoints: [
    // --- the highway, heading east (the landing first)
    [-240, 120, { mark: 'start' }],
    [-160, 120, { mark: 'jump0' }],
    [-112, 120, { mark: 'jump' }],
    [-98, 120, { mark: 'jumpLand' }],
    [60, 120, { mark: 'hw1' }],
    // --- the loop ramp: right, right, right round the car park, down to the ground
    [250, 120, { r: 50, mark: 'loop0' }],
    [250, 20, { r: 50, mark: 'loopS' }],
    [150, 20, { r: 50, mark: 'loopW' }],
    // --- north on the ground, under the highway
    [150, 120, { mark: 'under' }],
    [150, 220, { r: 40, mark: 'north' }],
    // --- the Glass Tube, heading west
    [80, 220, { mark: 'tube0' }],
    [-200, 220, { mark: 'tube1' }],
    // --- the climb, back up onto the highway
    [-290, 220, { r: 45, mark: 'westN' }],
    [-290, 120, { r: 45, mark: 'westS' }],
  ],
});

/** Dusk over Sky City at every hour: a violet sky going pink and orange low down, the towers' cyan lit. */
const DUSK = {
  label: 'Dusk',
  skyTop: '#160f3a',
  skyMid: '#4a2f86',
  skyHorizon: '#ff9c86',
  skyGround: '#2a2046',
  sunColor: '#ffc29a',
  sunDir: [-0.62, 0.16, -0.77],
  sunIntensity: 1.7,
  sunLightColor: '#ffbf9a',
  hemiSky: '#9a8ade',
  hemiGround: '#3a3058',
  hemiIntensity: 1.3, // (12 Dec: less lavender fill on the white towers, their lit windows the light)
  fogColor: '#7462a8',
  fogDensity: 0.0017, // (12 Dec: the far towers further off, the user's "atmospheric depth")
  cloudColor: '#d690b8',
  cloudShade: '#3b2a66',
  cloudAmount: 0.7,
  cloudCover: 0.45,
  stars: 0.35,
  windowGlow: 1.7,
  lampGlow: 1,
  lampPool: 1.6,
  lampStreak: 0.5,
  neon: 1.7,
  exposure: 1.05,
  autoSelfLight: 0.1,
  skylineColor: '#3b2f6a',
  skylineFar: '#5c4c92',
  skyReflect: '#8a78c0',
  grade: { saturation: 1.08, contrast: 1.06, warm: 0.02 },
  particleLight: 0.8,
  studGlow: 1.6,
  beam: 1.5,
  headlight: { intensity: 14, distance: 60, angle: 0.7, penumbra: 1, decay: 1.2 },
  // (world/roadLight.js; the mist: cloud lying along the highway and round the towers' feet)
  lampLight: 0.5,
  vehLight: 0.8,
  lampAir: 0.018,
  mist: 0.0022,
  mistTop: 7,
  mistColor: '#a184cc',
  damp: 0.3,
  shadeTint: [-0.006, 0, 0.016],
  lightTint: [0.014, 0.002, -0.006],
  hazeColor: '#8a6fb8',
  hazeSun: '#ffb08a',
  hazeDensity: 0.0018,
  post: { vignette: 0.24, saturation: 1.1, contrast: 1.1, warm: 0.03, exposure: 1.08, bloomStrength: 0.52, threshold: 1.15, dof: 0.4, ao: 0.8, shafts: 0.35 },
};

export const SKY = {
  id: 'sky',
  city: 'sky', // (the event's own, never on the home screen: race/doomsday.js)
  event: 'doomsday',
  world: 2, // (reached through Dr. D's portal, never raced from a grid)
  rev: 1,
  name: 'SKY CITY',
  short: 'Sky City',
  tagline: 'He went through the portal: after him',
  halfWidth: 8, // (the elevated highway: wide and fast)
  sampleSpacing: 1.0,
  laps: 99,
  nitroEvery: 75, // (pickup stations about every 250 m, as in Doom City)
  pickups: ['rifle', 'rocket', 'shotgun', 'rifle', 'rocket', 'mine'],
  env: {
    paver: 'interlock',
    ground: [1, 1, 1],
    groundTex: 'sky', // (the city floor far below: world/skyCity.js skyGround)
    kerb: 'grey', // (bare concrete: no yellow and black in the future)
    skyCity: true,
    dry: true,
    noTraffic: true,
    hoardings: { zone: 'none', side: 0 },
    medianLine: 'none',
    studs: true,
    busStops: false,
    tufts: false,
    presets: { morning: DUSK, sunset: DUSK, night: DUSK },
    look: {
      inks: false,
      vehicleSmooth: true,
      smoothLight: true,
      paint: 0.14,
      shadowSoft: 2.2,
      shadowReach: 110,
      asphalt: [1.05, 1.05, 1.12], // (new, dark and clean)
      grime: 0.5,
      puddles: 0.35, // (wet from the last shower: the lights in it, as in the references)
      wet: 0.6, // (a shower just past: the neon and the towers in the road, as in the user's reference, 12 Dec)
      cracks: 0,
      detail: true,
      ambientK: 0.9,
      sunK: 1.05,
      aoK: 1.5,
      post: { outlineStrength: 0, ao: 1.2 },
    },
  },
  geo,
  points,
  marks: m,
  startBanner: 'banner_start_sky',

  // the highway at 14 m, its jump, the loop ramp down to the ground, the climb back up
  // (a key past the end of the lap holds the highway's height round to the start)
  elevation: [
    { cp: m.start, off: 0, y: 14 },
    { cp: m.jump0, off: 0, y: 14 },
    { cp: m.jump, off: 0, y: 17.5 },
    { cp: m.jumpLand, off: 0, y: 14 },
    { cp: m.loop0, off: -40, y: 14 },
    { cp: m.loopW, off: 25, y: 0 },
    { cp: m.tube1, off: 0, y: 0 },
    { cp: m.westS, off: -25, y: 14 },
    { cp: m.westS, off: 400, y: 14 },
  ],

  zones: [
    { name: 'highway', kind: 'skyHighway', from: [m.start, 0], to: [m.loop0, -40], style: 'flyover' },
    { name: 'loop', kind: 'skyLoop', from: [m.loop0, -40], to: [m.loopW, 25], style: 'flyover' },
    { name: 'tube', kind: 'skyTube', from: [m.loopW, 25], to: [m.tube1, 0], style: 'boulevard' },
    { name: 'climb', kind: 'skyClimb', from: [m.tube1, 0], to: [m.start, 0], style: 'flyover' },
  ],

  dividedRoads: [],
  metro: null,
  stations: [],
  landmarks: {},
  mapLabels: [],
  cityBounds: { minX: -460, maxX: 460, minZ: -300, maxZ: 420 },
  cityFill: { density: 0, towers: 0, glass: 0 },
  decor: { speedSigns: [] },
};
