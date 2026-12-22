import { realRoute } from '../route.js';

// Doom City: the Doomsday event's track (race/doomsday.js), World 1 of the
// event's design (the user's approval, 2026-12-11): a made-up city, not a map.
// One loop, driven anticlockwise on the map:
//  - the Iron Gate straight (the grid, under the fort's gate);
//  - up onto the broken flyover and round over the gorge, the river far below;
//  - down into the hairpin round the Clock Tower square (its face counts the
//    race's clock down);
//  - along the citadel's foot and up its stone viaduct, the citadel above;
//  - down through the stone arches and back round to the gate.
// Waypoints are game metres (scale 1), the loop centred on the origin.

const geo = { origin: [0, 0], scale: 1 };

const { points, marks: m } = realRoute({
  ...geo,
  radius: 40,
  spacing: 20,
  waypoints: [
    // --- the Iron Gate straight (heading east)
    [-200, 150, { mark: 'start' }],
    [-60, 152, { mark: 'gate' }],
    [60, 150, { mark: 'east' }],
    // --- the broken flyover: up and round over the gorge
    [150, 140, { r: 70, mark: 'ramp0' }],
    [260, 90, { r: 80, mark: 'gorge' }],
    [300, -10, { r: 70, mark: 'gorge1' }],
    // --- down to the Clock Tower and round its square (a hairpin)
    [272, -110, { r: 40, mark: 'down' }],
    [222, -162, { r: 22, mark: 'clockIn' }],
    [160, -140, { r: 20, mark: 'clock' }],
    [138, -72, { r: 30, mark: 'clockOut' }],
    // --- along the citadel's foot (heading west), then up its viaduct
    [60, -52, { r: 50, mark: 'foot' }],
    [-70, -84, { r: 60, mark: 'viaduct' }],
    [-190, -128, { r: 50, mark: 'crest' }],
    // --- down through the stone arches, round to the gate
    [-272, -88, { r: 45, mark: 'arches0' }],
    [-292, 30, { r: 50, mark: 'arches' }],
    [-262, 128, { r: 45, mark: 'gateBend' }],
  ],
});

/** The storm over Doom City, whatever the hour. */
const STORM = {
  label: 'Storm',
  skyTop: '#08100c',
  skyMid: '#1b2b23',
  skyHorizon: '#4f7c5a',
  skyGround: '#18201b',
  sunColor: '#b8e8c4',
  sunDir: [0.3, 0.45, -0.85],
  sunIntensity: 1.25,
  sunLightColor: '#a6d6b2',
  hemiSky: '#5f8a6c',
  hemiGround: '#2b2a24',
  hemiIntensity: 1.55,
  // (a richer green in the air, the user's reference, 12 Dec: "richer green atmospheric lighting")
  fogColor: '#27412f',
  fogDensity: 0.0028,
  cloudColor: '#3a4f42',
  cloudShade: '#0c130f',
  cloudAmount: 0.95,
  cloudCover: 0.85,
  stars: 0,
  windowGlow: 1.2,
  lampGlow: 1,
  lampPool: 2.2,
  lampStreak: 0.6,
  neon: 1.2,
  exposure: 1,
  autoSelfLight: 0.12,
  skylineColor: '#19221d',
  skylineFar: '#25322a',
  skyReflect: '#384c40',
  grade: { saturation: 0.96, contrast: 1.12, warm: -0.02 },
  particleLight: 0.55,
  studGlow: 1.5,
  beam: 3,
  headlight: { intensity: 20, distance: 70, angle: 0.7, penumbra: 1, decay: 1.1 },
  // (world/roadLight.js: the few lamps still burning, the autos' lamps on the cracked wet road, a
  // low green mist between the ruins)
  lampLight: 0.8,
  vehLight: 1,
  lampAir: 0.032,
  mist: 0.0046,
  mistTop: 7,
  mistColor: '#2f5a42',
  shadeTint: [-0.01, 0.008, 0.002],
  lightTint: [0, 0.008, -0.004],
  hazeColor: '#365c45',
  hazeSun: '#7fe09a',
  hazeDensity: 0.0026,
  post: { vignette: 0.28, saturation: 1.04, contrast: 1.12, warm: -0.02, exposure: 1.12, bloomStrength: 0.42, threshold: 1.25, dof: 0.5, ao: 0.9, shafts: 0.42 },
};

export const DOOM = {
  id: 'doom',
  city: 'doom', // (not a city of the home screen's: the event's own, race/doomsday.js)
  event: 'doomsday',
  rev: 1,
  name: 'DOOM CITY',
  short: 'Doom City',
  tagline: 'Wreck Dr. D before the clock runs out',
  halfWidth: 7,
  sampleSpacing: 1.0,
  laps: 99, // (no finish line: the race ends when Dr. D is wrecked or the clock runs out)
  // pickup stations about every 250 m (a normal track's every 420: race/nitroSpots.js)
  nitroEvery: 75,
  // (he's always ahead: what fires ahead, and a mine for when you get past him; no grenades, thrown back)
  pickups: ['rifle', 'rocket', 'shotgun', 'rifle', 'rocket', 'mine'],
  // a ruined city under a green storm: cracked dark asphalt, broken paving, no green verges
  env: {
    paver: 'granite',
    ground: [0.95, 0.95, 0.95],
    groundTex: 'ash', // (ash and grit, not grass: world/doomCity.js ashTexture)
    doom: true,
    storm: true, // (lightning all race, no rain: World)
    dry: true, // (the player's rain setting doesn't come here: the storm is the weather)
    bolts: 'doom', // (green lightning: fx/Lightning.js LOOKS)
    noTraffic: true,
    // (none of a living city's furniture: no hoardings, bus stops, studs, grass tufts)
    hoardings: { zone: 'none', side: 0 },
    medianLine: 'none',
    studs: false,
    busStops: false,
    tufts: false,
    // the storm's own sky at every hour (the Doomsday references: a dark green-grey storm, its eye
    // over the citadel, a sick green on the horizon, the ruins lit by fires and the lightning)
    presets: { morning: STORM, sunset: STORM, night: STORM },
    look: {
      inks: false,
      vehicleSmooth: true,
      smoothLight: true,
      paint: 0.16,
      shadowSoft: 2.4,
      shadowReach: 105,
      asphalt: [1.55, 1.55, 1.42], // (a dark, burnt road)
      grime: 2.2,
      puddles: 0.3,
      wet: 0.5, // (the storm's rain just stopped: the fires and the lamps in the cracked road, the user's reference, 12 Dec)
      cracks: 1,
      crackGlow: [0.22, 1.25, 0.5], // (its cracks lit green from below, the user's reference, 12 Dec)
      detail: true,
      ambientK: 0.8,
      sunK: 1.0,
      aoK: 1.8,
      post: { outlineStrength: 0, ao: 1.35 },
    },
  },
  geo,
  points,
  marks: m,
  startBanner: 'banner_start_doom',

  // the flyover over the gorge, and the citadel's viaduct
  elevation: [
    { cp: m.east, off: 40, y: 0 },
    { cp: m.ramp0, off: 90, y: 10 },
    { cp: m.gorge1, off: 40, y: 10 },
    { cp: m.down, off: 60, y: 0 },
    { cp: m.foot, off: 40, y: 0 },
    { cp: m.viaduct, off: 40, y: 8 },
    { cp: m.crest, off: 10, y: 8 },
    { cp: m.arches0, off: 70, y: 0 },
  ],

  zones: [
    { name: 'gate', kind: 'doomGate', from: [m.gateBend, 30], to: [m.east, 40], style: 'boulevard' },
    { name: 'flyover', kind: 'doomFlyover', from: [m.east, 40], to: [m.down, 60], style: 'flyover' },
    { name: 'clock', kind: 'doomClock', from: [m.down, 60], to: [m.foot, 40], style: 'boulevard' },
    { name: 'viaduct', kind: 'doomViaduct', from: [m.foot, 40], to: [m.arches0, 70], style: 'flyover' },
    { name: 'arches', kind: 'doomArches', from: [m.arches0, 70], to: [m.gateBend, 30], style: 'boulevard' },
  ],

  dividedRoads: [],
  metro: null,
  stations: [],
  landmarks: {},
  mapLabels: [],
  cityBounds: { minX: -420, maxX: 420, minZ: -330, maxZ: 330 },
  cityFill: { density: 0, towers: 0, glass: 0 },
  decor: { speedSigns: [] },
};
