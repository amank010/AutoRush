import { realRoute } from '../route.js';

// Central Bandung at its real size (1:1), traced from OpenStreetMap with its
// one-way streets as they run (one-way-aware routing, December 2026). The lap
// goes round clockwise, on the left, the way the traffic does:
//
//  - the start is on Jalan Braga, northbound, in the middle of the old
//    shopping street (its Dutch-era fronts, the andesite cobbles, the
//    painters' pictures on the footpath; Braga City Walk ahead on the left,
//    Bank Indonesia closing the view at the top);
//  - right along Jalan Lembong under its big trees, then Jalan Veteran;
//  - right down Jalan Embong, one narrow lane, to Asia-Afrika;
//  - west along Jalan Asia-Afrika, four lanes one way: the Grand Hotel
//    Preanger and the Savoy Homann, Gedung Merdeka (the hall of the 1955
//    Asian-African Conference) on the right, then the Alun-alun square and
//    the Masjid Raya's twin minarets on the left;
//  - right up Jalan Banceuy, through the back lanes the one-way system
//    forces (Belakang Factory, Majapahit, ABC), and left onto Braga again.

const geo = { origin: [0, 0], scale: 1, frame: 'bandung' };

// real metres in Bandung's frame (route.js GEO_FRAMES): east of 107.61 E, south of 6.919 S
const waypoints = [
  // Jalan Braga, northbound (the start)
  [-40.7, -46.8, { mark: 'start' }],
  [-107.8, -292.2, { mark: 'bragaN' }],
  // right onto Jalan Lembong
  [-105.1, -303.2, { r: 8 }],
  [-102.2, -306.9, { r: 8 }],
  [-99.0, -309.8, { r: 8 }],
  [-93.8, -311.8, { r: 8 }],
  [-87.5, -311.4, { mark: 'lembong' }],
  [8.0, -269.8],
  [209.9, -167.8],
  [219.2, -165.7],
  [287.7, -127.4],
  [307.4, -114.3],
  // Jalan Veteran
  [419.9, -51.2, { mark: 'veteran' }],
  [478.5, -20.8],
  [630.9, 50.1, { r: 10 }],
  // right down Jalan Embong
  [616.3, 94.8, { mark: 'embong' }],
  [570.5, 255.7],
  [544.2, 340.4, { r: 10, mark: 'aaEast' }],
  // Jalan Asia-Afrika, westbound (the Preanger and the Savoy Homann; Gedung Merdeka at Braga's corner)
  [276.1, 307.6, { mark: 'preanger' }],
  [-59.7, 266.7, { mark: 'merdeka' }],
  // (the Alun-alun on the left, the Masjid Raya's minarets past it)
  [-243.6, 246.0, { mark: 'alunAlun' }],
  [-391.4, 226.8, { r: 9, mark: 'banceuy' }],
  // the back lanes: Banceuy north, Belakang Factory, Majapahit, ABC
  [-377.8, 112.2, { r: 8, mark: 'factory' }],
  [-199.5, 132.7, { r: 8, mark: 'majapahit' }],
  [-187.2, 81.1],
  [-180.2, 62.1, { r: 8, mark: 'abc' }],
  [-158.5, 72.1],
  [-111.5, 80.3],
  // left onto Braga at the Naripan corner
  [-2.8, 79.1, { r: 9, mark: 'bragaS' }],
];

const { points, marks: m } = realRoute({ ...geo, radius: 12, spacing: 4, waypoints });

export const ASIAAFRIKA = {
  id: 'asiaafrika',
  city: 'bandung',
  rev: 1,
  name: 'ASIA-AFRIKA',
  short: 'Asia-Afrika',
  tag: 'Braga',
  tagline: 'Up Braga, round by Lembong and Veteran, and west along Asia-Afrika past Gedung Merdeka and the Alun-alun',
  // Braga's two lanes at the start; each street keeps its own width (sections)
  halfWidth: 4.2,
  lanes: 2,
  sampleSpacing: 1.0,
  // (online, once the race server has Bandung: see ui/lobby.js)
  needs: 'bandung',
  // each street's carriageway (half-width), from the map's lane counts and the photographs
  sections: [
    // Braga: two lanes of andesite setts between broad footpaths
    { from: [m.start, 0], to: [m.bragaN, 0], hw: 4.2, median: 0, walk: 3.6 },
    // Lembong and Veteran: three lanes one way
    { from: [m.bragaN, 0], to: [m.veteran, 0], hw: 5.0, median: 0, walk: 2.6 },
    { from: [m.veteran, 0], to: [m.embong, 0], hw: 5.2, median: 0, walk: 2.4 },
    // Embong: one lane between house walls
    { from: [m.embong, 0], to: [m.aaEast, 0], hw: 3.3, median: 0, walk: 1.6 },
    // Asia-Afrika: four lanes one way, the wide stone footpaths with the globe lamps
    { from: [m.aaEast, 0], to: [m.banceuy, 0], hw: 7.0, median: 0, walk: 5.2 },
    // the back lanes
    { from: [m.banceuy, 0], to: [m.factory, 0], hw: 4.0, median: 0, walk: 2.0 },
    { from: [m.factory, 0], to: [m.abc, 0], hw: 3.4, median: 0, walk: 1.6 },
    { from: [m.abc, 0], to: [m.bragaS, 0], hw: 4.0, median: 0, walk: 2.2 },
    { from: [m.bragaS, 0], to: [m.start, 0], hw: 4.2, median: 0, walk: 3.6 },
  ],
  nitroEvery: 110,
  env: {
    // (grey andesite slabs on the footpaths, as Asia-Afrika and Braga have)
    paver: 'granite',
    // (the shared ground far out past the paved town: grey, not green)
    ground: [0.6, 0.6, 0.58],
    // (the globe lamps along Asia-Afrika and Braga's iron posts: world/bandung.js)
    lamps: 'bandung',
    kerb: 'grey',
    foliage: [0.84, 1.0, 0.8],
    treeScale: 1.25,
    // (the rain trees' crowns meet over the road from both kerbs, as the references show:
    // not kept apart as Bengaluru's are)
    distinctCrowns: false,
    parkTrees: 'none',
    gapTrees: 0,
    hoardings: { zone: 'none', side: 0 },
    medianLine: 'none',
    studs: false,
    busStops: false,
    tufts: false,
    // Drawn for realism (the user's GraphicUpgrade references, 2026-12-04): the same light
    // and materials in every view, the home screen's showroom, the start, the race.
    // Its own sky for the race's "sunset" (2026-12-04, matched to the golden_bay panorama the
    // user picked for the evening): the last of a gold sun about 15 degrees up in the west,
    // under a deep blue sky going peach on the horizon, so the street is in long blue shade
    // and only the upper fronts and the cross streets catch the sun; the street lamps, shop
    // signs and windows already lit warm in the shade (golden hour going into blue hour).
    presets: {
      sunset: {
        skyTop: '#1c4a96',
        skyMid: '#5f88c2',
        skyHorizon: '#f6c592',
        skyGround: '#c99c74',
        sunColor: '#ffc97e',
        sunDir: [-0.922, 0.256, 0.292],
        sunIntensity: 3.4,
        sunLightColor: '#ffbe7c',
        // (the blue sky's fill in the shade, the gold street's warm bounce from below)
        hemiSky: '#a3b6d2',
        hemiGround: '#a07a58',
        hemiIntensity: 1.65,
        fogColor: '#d6bea2',
        fogDensity: 0.0038,
        cloudColor: '#ffd6a8',
        cloudShade: '#6e7ea2',
        cloudAmount: 0.7,
        cloudCover: 0.36,
        cumulus: 1,
        windowGlow: 0.85,
        lampGlow: 1,
        lampPool: 1.6,
        lampStreak: 0.2,
        neon: 0.9,
        autoSelfLight: 0.06,
        skylineColor: '#8a8698',
        skylineFar: '#c6b3a2',
        skyReflect: '#a4bad8',
        particleLight: 0.9,
        studGlow: 1,
        beam: 0.8,
        hazeColor: '#dfc4a6',
        hazeSun: '#ffc88a',
        hazeDensity: 0.0026,
        headlight: { intensity: 14 },
        lampLight: 0.36, // (world/roadLight.js, as every city's evening: world/looks.js GOLDEN)
        damp: 0.14,
        mist: 0.0014,
        post: { vignette: 0.18, saturation: 1.07, contrast: 1.1, warm: 0.07, exposure: 1.08, bloomStrength: 0.26, threshold: 1.45, dof: 0.55, ao: 0.9, shafts: 0.55 },
      },
    },
    // ... and over every time of day and weather: no comic ink on anything, smooth light
    // instead of painted bands, little brush grain, soft long shadows, grey asphalt with
    // its cracks, water standing in the hollows (materials.js: uPuddle, uCracks)
    // (the side streets closed with Jersey barriers, as Bandung's works and checkpoints are)
    barrier: 'jersey',
    // (the side streets drawn whole: a kerbed footpath along each side, joined to the race road's at
    // the corners, so a street off the lap reads as a street behind its barriers: world/streets.js)
    sideWalks: true,
    look: {
      inks: false,
      vehicleSmooth: true,
      smoothLight: true,
      paint: 0.16,
      shadowSoft: 2.2,
      shadowReach: 105,
      // (the shared road texture is a painted blue-purple: this brings it to a warm mid grey)
      asphalt: [2.6, 2.4, 1.45],
      grime: 1.9,
      puddles: 0.75,
      cracks: 1,
      // (the high-quality build's wall surfaces and street panoramas: world/hqAssets.js, hdri.js)
      detail: true,
      // depth in the light (the user: shade looked as bright as sun): less sky fill, more sun, the
      // buildings' shade deeper down the streets, the corners and ledges darker
      ambientK: 0.62,
      sunK: 1.18,
      aoK: 1.8,
      post: { outlineStrength: 0, ao: 1.35 },
    },
  },
  geo,
  points,
  marks: m,
  startBanner: 'banner_start_bandung',
  // (the gantry's left post at the kerb: by the fronts, Braga's awnings and shop boards ran into it)
  startGantry: { kerb: 0.85 },

  zones: [
    { name: 'Jalan Braga', kind: 'braga', from: [m.start, 0], to: [m.bragaN, 0], style: 'clean' },
    { name: 'Jalan Lembong', kind: 'lembong', from: [m.bragaN, 0], to: [m.veteran, 0], style: 'clean' },
    { name: 'Jalan Veteran', kind: 'veteran', from: [m.veteran, 0], to: [m.embong, 0], style: 'clean' },
    { name: 'Jalan Embong', kind: 'embong', from: [m.embong, 0], to: [m.aaEast, 0], style: 'clean' },
    { name: 'Jalan Asia Afrika', kind: 'asiaafrika', from: [m.aaEast, 0], to: [m.banceuy, 0], style: 'clean' },
    { name: 'Jalan Banceuy', kind: 'lanes', from: [m.banceuy, 0], to: [m.bragaS, 0], style: 'clean' },
    { name: 'Jalan Braga', kind: 'braga', from: [m.bragaS, 0], to: [m.start, 0], style: 'clean' },
  ],

  elevation: [],
  underpasses: [],
  dividedRoads: [],
  metro: null,
  stations: [],
  // (the streets off the lap: their widths are their own, by name)
  streetWidths: { 'Jalan Asia Afrika': 14, 'Jalan Braga': 8, 'Jalan Naripan': 8, 'Jalan Suniaraja': 10, 'Jalan Otto Iskandardinata': 12, 'Jalan Dalem Kaum': 10, 'Jalan Lembong': 10, 'Jalan Veteran': 10, 'Jalan Sunda': 10 },
  // what world/bandung.js builds round the lap
  bandung: true,

  mapLabels: [['BRAGA', -150, -150], ['ALUN-ALUN', -264, 330], ['MASJID RAYA', -477, 370], ['GEDUNG MERDEKA', -88, 205], ['PREANGER', 182, 235], ['BANK INDONESIA', -42, -500]],

  cityBounds: { minX: -640, maxX: 820, minZ: -560, maxZ: 560 },
  gridBounds: { minX: -900, minZ: -820, maxX: 1080, maxZ: 820 },
  cityFill: { style: 'bandung', density: 0, places: false },

  decor: {
    hoardings: [],
    gantries: [],
    slogans: [],
    speedSigns: [],
    shrines: [],
  },
};
