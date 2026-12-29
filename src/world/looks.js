import { PRESETS } from './palette.js';

/**
 * Every city drawn for realism (2026-12-04: the user asked for Bandung's
 * GraphicUpgrade pass on every track and auto): the same art direction as
 * Bandung's (layouts/asiaafrika.js env.look), the sky's own light for each
 * city at the race's evening, and which real panorama (world/hdri.js) each
 * city is lit by and reflects, by time of day and weather.
 *
 * A layout's own env.look / env.presets (Bandung's) win over these.
 */

/**
 * The look over every time of day and weather: no comic ink on anything (the
 * autos too), smooth light instead of painted bands, little brush grain, soft
 * long shadows, grey asphalt with its cracks, water in the hollows (with sky
 * lighting on), the walls' and the ground's real surfaces (the high-quality
 * build: world/hqAssets.js), less of the sky's even fill and more sun so shade
 * reads as shade, the corners and ledges darker.
 */
export const REAL_LOOK = {
  inks: false,
  vehicleSmooth: true,
  smoothLight: true,
  paint: 0.16,
  shadowSoft: 2.2,
  shadowReach: 105,
  // (the shared lane-marked road texture is a painted blue-purple: this brings it to a mid grey)
  asphalt: [1.95, 1.86, 1.32],
  grime: 1.9,
  // (a dry winter's roads: a few hollows still wet, not Bandung's after-the-rain streets)
  puddles: 0.12,
  cracks: 1,
  tyres: 1, // (the traffic's wheel tracks polished into it, oil down the lanes, grit in the gutters)
  detail: true,
  ambientK: 0.62,
  sunK: 1.18,
  aoK: 1.8,
  post: { outlineStrength: 0, ao: 1.35 },
};

/** A city's changes to the look (Manali's: snow country, its own mountain road). */
const CITY_LOOK = {
  // (the mountain road's own grey: a little less lift; no standing water on a snow road, few cracks)
  manali: { asphalt: [1.7, 1.66, 1.4], puddles: 0.15, cracks: 0.6, grime: 1.2, damp: 0, tyres: 0.5 },
  // (Marine Drive's sea air: the walls salt-stained, the promenade often damp)
  mumbai: { puddles: 0.25 },
  // (Park Street's Christmas night: the road wet and glossy, every lamp, light net and shop in it,
  // water standing along the gutters; the user's snowy-night reference, 22 Dec)
  kolkata: { wet: 0.62, puddles: 0.4, grime: 1.4 },
  // (Gurugram, as Street View and a night's drive have it: wide roads of dry grey asphalt, dust along
  // the kerbs; by night too, polished by its traffic, a broad dull shine under every lamp)
  gurugram: {
    grime: 1.3,
    // (the expressway and Cyber City's roads are kept up: hardly a crack in the drive's frames)
    cracks: 0.12,
    tyres: 0.7,
    at: {
      night: { damp: 0.1, puddles: 0.05, asphalt: [2.45, 2.24, 1.52] },
      sunset: { puddles: 0.08, asphalt: [2.7, 2.5, 1.74] },
      morning: { puddles: 0.03, asphalt: [2.2, 2.09, 1.5] },
    },
  },
  // (Delhi: the avenues' and the Ring Road's asphalt the same dry grey, patched here and there; dust along the kerbs)
  delhi: {
    grime: 1.35,
    cracks: 0.16,
    tyres: 0.75,
    at: {
      night: { damp: 0.1, puddles: 0.05, asphalt: [2.45, 2.24, 1.52] },
      sunset: { puddles: 0.07, asphalt: [2.6, 2.4, 1.68] },
      morning: { puddles: 0.03, asphalt: [2.2, 2.09, 1.5] },
    },
  },
  // (Yaowarat: by night a tropical street hosed down by its kitchens, the signs' colours running down
  // it; by day dry, sun-bleached asphalt)
  bangkok: {
    grime: 1.7,
    at: {
      night: { wet: 0.4, puddles: 0.24 },
      sunset: { wet: 0.16, puddles: 0.16, asphalt: [2.2, 2.08, 1.46] },
      morning: { puddles: 0.08, asphalt: [4.3, 3.75, 2.25], ambientK: 1.12 },
    },
  },
};

/**
 * The evening each city races at (the "Sunset" time), drawn as Bandung's is: the last of a gold
 * sun low in the west under a blue sky going peach at the horizon, the street in long blue
 * shade, only the upper fronts and the cross streets catching the sun, the lamps and the shop
 * signs already lit (golden hour into blue hour). Each city's air its own: Gurugram's and
 * Delhi's dusty winter haze (the sun a dull gold, the horizon smoky), Mumbai's sea air (a
 * clearer, pinker west over the Arabian Sea), Bengaluru's mild green evening, Manali's thin
 * mountain air (a deep sky, a crisp light, the snow going rose).
 */
const GOLDEN = {
  skyTop: '#1c4a96',
  skyMid: '#5f88c2',
  skyHorizon: '#f6c592',
  skyGround: '#c99c74',
  sunColor: '#ffc97e',
  sunDir: [-0.922, 0.256, 0.292],
  sunIntensity: 3.4,
  sunLightColor: '#ffbe7c',
  hemiSky: '#a3b6d2',
  hemiGround: '#a07a58',
  hemiIntensity: 1.65,
  fogColor: '#d6bea2',
  fogDensity: 0.0031,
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
  hazeDensity: 0.002,
  headlight: { intensity: 14 },
  // (a little damp, so the low sun and the lamps run down the road: the user's NFS evenings, 22 Dec)
  damp: 0.14,
  lampLight: 0.36,
  mist: 0.0014,
  post: { vignette: 0.2, saturation: 1.08, contrast: 1.13, warm: 0.06, exposure: 1.08, bloomStrength: 0.3, threshold: 1.45, dof: 0.55, ao: 0.9, shafts: 0.75 },
};

// (North India's winter evening: dust and smoke in the air, the sun a dull gold low in it)
const NCR_EVENING = {
  ...GOLDEN,
  skyTop: '#26528f',
  skyMid: '#7194bd',
  skyHorizon: '#f0b682',
  skyGround: '#c49a74',
  sunColor: '#ffbf72',
  sunDir: [-0.9, 0.24, 0.36],
  sunIntensity: 3.25,
  sunLightColor: '#ffb874',
  hemiSky: '#a8b4c6',
  hemiGround: '#a17b5a',
  fogColor: '#d8b896',
  fogDensity: 0.0032,
  cloudAmount: 0.55,
  cloudCover: 0.3,
  skylineColor: '#8f8794',
  skylineFar: '#cdb39c',
  hazeColor: '#dfc1a0',
  hazeSun: '#ffc27e',
  hazeDensity: 0.0021,
};

// (Gurugram's morning, set beside Street View and the drive of December 2026: a strong sun under a deep
// blue sky, the road a mid grey in it (about 110 of 255: 110 to 128 there), its shade dark but never
// black, a light blue air over what is far off. The first go at it, that same week, had bleached the
// road and turned the horizon milky, and the user missed the old one's colour: 28 Dec)
const NCR_MORNING = {
  skyTop: '#2a66b4',
  skyMid: '#6e9ed0',
  skyHorizon: '#c2d2e0',
  skyGround: '#cfc6b6',
  cloudColor: '#efeae0',
  cloudShade: '#8496b0',
  fogColor: '#b4c6d8',
  fogDensity: 0.0009,
  // (the sun a good way up: the wide roads lie in it, the towers' shade across them here and there)
  sunDir: [0.68, 0.46, -0.5],
  sunIntensity: 3,
  sunLightColor: '#ffeccf',
  // (more of the sky's fill than the look leaves the other cities, and hardly blue: between towers
  // this tall the road went black in their shade, then navy)
  hemiSky: '#cfd0d2',
  hemiGround: '#a1968a',
  hemiIntensity: 3.95,
  // (what's far off goes a pale blue, a shade darker than the sky behind it, so that no tower on the
  // horizon reads as a cut-out)
  hazeColor: '#a8bed3',
  hazeSun: '#e6dac0',
  hazeDensity: 0.0008,
  mist: 0.0004,
  mistColor: '#cfdbe6',
  skylineColor: '#9db2c8',
  skylineFar: '#b9cad9',
  post: { ...PRESETS.morning.post, saturation: 1.12, contrast: 1.16, bloomStrength: 0.12 },
};

// (the night as the default's, its moonlight and the city's glow lifted: the look takes a third of the
// sky's fill away by day for depth, and at night that left the unlit road black)
// (2.15 until 22 Dec: with the lamps lighting the street, the parts between them sank to black)
const NIGHT = { hemiIntensity: 3 };

// (Park Street's Christmas night, the user's snowy-night reference, 22 Dec: warm lamplight down
// both kerbs, a haze that the lights glow in, the shop windows bright, the wet road full of them;
// the city's glow a warm brown low down, not the default night's cold navy)
const KOLKATA_NIGHT = {
  hemiIntensity: 2.7,
  hemiGround: '#2c2420',
  skyHorizon: '#3a2f2c',
  fogColor: '#1b1716',
  fogDensity: 0.0038,
  windowGlow: 1.8,
  lampGlow: 1.3,
  lampPool: 3.2,
  lampLight: 0.95,
  lampAir: 0.024,
  neon: 1.25,
  skyReflect: '#3a3030',
  glowSize: 0.7,
  grade: { ...PRESETS.night.grade, warm: 0.1, saturation: 1.06 },
  post: { ...PRESETS.night.post, warm: 0.08, exposure: 1.32, bloomStrength: 0.42, threshold: 1.2, saturation: 1.06 },
};

// (Yaowarat's night: the signs light the street themselves, reds, golds and greens over the warm
// shop fronts; the haze low between the houses holds their glow, the sky over it a dull plum)
const BANGKOK_NIGHT = {
  hemiIntensity: 2.75,
  hemiSky: '#6b6a8e',
  hemiGround: '#3a2a22',
  skyTop: '#12101c',
  skyMid: '#261d2c',
  skyHorizon: '#5c3f3e',
  // (few stars show through a city's haze; over 0.1 it is night, World.applyPreset)
  stars: 0.12,
  starShow: 0.035,
  fogColor: '#241b22',
  fogDensity: 0.0034,
  windowGlow: 1.7,
  lampGlow: 1.15,
  lampPool: 2.6,
  lampLight: 0.85,
  lampAir: 0.014,
  neon: 1.35,
  skyReflect: '#3c2f3a',
  glowSize: 0.62,
  grade: { ...PRESETS.night.grade, warm: 0.07, saturation: 1.08 },
  post: { ...PRESETS.night.post, warm: 0.05, exposure: 1.34, bloomStrength: 0.4, threshold: 1.18, saturation: 1.08 },
};

// (and its evening: hot, hazy air, the sun a deep orange down the end of Yaowarat Road, which
// runs west into it, the shaded fronts blue and the first signs lit)
const BANGKOK_EVENING = {
  ...GOLDEN,
  skyTop: '#2a4f8c',
  skyMid: '#7c90bd',
  skyHorizon: '#f7b07c',
  skyGround: '#c4926e',
  sunColor: '#ffb667',
  sunDir: [-0.9, 0.235, -0.367],
  sunIntensity: 3.3,
  sunLightColor: '#ffb06a',
  hemiSky: '#a9b2cd',
  hemiGround: '#a47a5c',
  hemiIntensity: 1.75,
  fogColor: '#dcb698',
  fogDensity: 0.0031,
  cloudColor: '#ffc59c',
  cloudShade: '#79799f',
  cloudAmount: 0.75,
  cloudCover: 0.42,
  windowGlow: 1.0,
  neon: 1.1,
  skylineColor: '#8d8496',
  skylineFar: '#cbaea0',
  hazeColor: '#e2bfa2',
  hazeSun: '#ffbd80',
  hazeDensity: 0.0021,
};

// (Gurugram's lamps: white LEDs on tall masts, a hint of green in them; the rest of the cities burn
// the old warm sodium, World.js)
const LED = [0.94, 0.96, 0.76];

// (Gurugram after dark, set beside a drive round these same roads at night (28 Dec 2026): white lamps
// in pairs down the medians, the asphalt between them a plain dry grey (55 to 125 of 255, no blue in
// it), hedges and trees green in their light, a slate sky with hardly a star; the offices lit floor
// by floor, gurugramNight.js)
const GURUGRAM_NIGHT = {
  hemiIntensity: 3.1,
  hemiSky: '#62676a',
  hemiGround: '#33322b',
  skyTop: '#0b0e13',
  skyMid: '#181b20',
  skyHorizon: '#3b3d40',
  // (the moon, dull through the haze)
  sunColor: '#8f9290',
  sunIntensity: 0.6,
  sunLightColor: '#959a98',
  lampHue: LED,
  cityGlow: [0.06, 0.061, 0.054],
  // (over 0.1 it is night, World.applyPreset)
  stars: 0.12,
  starShow: 0.03,
  // (what is far off melts into the horizon's glow, not into black)
  fogColor: '#2b2e30',
  fogDensity: 0.0034,
  cloudColor: '#2c2e31',
  cloudShade: '#111317',
  windowGlow: 1.6,
  lampGlow: 1.15,
  lampPool: 3,
  lampLight: 1.1,
  lampAir: 0.013,
  neon: 1.25,
  skylineColor: '#1b1d20',
  skylineFar: '#282b2e',
  skyReflect: '#2f3233',
  mistColor: '#282a28',
  hazeSun: '#33363a',
  glowSize: 0.66,
  lightTint: [0.008, 0.012, -0.012],
  shadeTint: [-0.005, 0.004, 0.006],
  grade: { ...PRESETS.night.grade, warm: 0, saturation: 1.04 },
  post: { ...PRESETS.night.post, warm: 0, exposure: 1.3, bloomStrength: 0.36, threshold: 1.2, saturation: 1.07 },
};

export const CITY_PRESETS = {
  bangkok: { sunset: BANGKOK_EVENING, night: BANGKOK_NIGHT },
  bandung: { night: NIGHT },
  gurugram: { morning: NCR_MORNING, sunset: { ...NCR_EVENING, lampHue: LED }, night: GURUGRAM_NIGHT },
  kolkata: { night: KOLKATA_NIGHT },
  delhi: {
    // (the plain's winter morning, as Gurugram's: the avenues' great trees dark green under a deep blue sky)
    morning: NCR_MORNING,
    // (its lamps are warm still: sodium on the main roads, lanterns on the avenues)
    night: { ...GURUGRAM_NIGHT, lampHue: undefined, cityGlow: [0.066, 0.058, 0.046], post: { ...GURUGRAM_NIGHT.post, warm: 0.04 } },
    sunset: {
      ...NCR_EVENING,
      // (Lutyens' sandstone and the old city's red stone glow warmer in it)
      sunLightColor: '#ffb46e',
      hemiGround: '#a8805c',
      fogColor: '#dab993',
    },
  },
  mumbai: {
    night: NIGHT,
    sunset: {
      ...GOLDEN,
      // (Marine Drive looks west over the sea: the sun going down over the water, a pinker west)
      skyTop: '#1f4b94',
      skyMid: '#6a8fc4',
      skyHorizon: '#f7b98c',
      skyGround: '#c7977a',
      sunColor: '#ffc07c',
      sunDir: [-0.88, 0.2, 0.39],
      sunLightColor: '#ffb980',
      hemiSky: '#a2b5d4',
      fogColor: '#d9bca8',
      fogDensity: 0.0028,
      cloudColor: '#ffcfa8',
      cloudShade: '#7a7ea6',
      hazeColor: '#e0c2ac',
    },
  },
  bengaluru: {
    night: NIGHT,
    sunset: {
      ...GOLDEN,
      // (a mild, clean evening under the rain trees: less haze, a softer gold)
      skyHorizon: '#f4ca98',
      sunIntensity: 3.2,
      fogDensity: 0.0027,
      hemiSky: '#a6b9d2',
      hemiGround: '#8f7a5c',
      hazeDensity: 0.0017,
    },
  },
  manali: {
    night: NIGHT,
    sunset: {
      ...GOLDEN,
      // (thin mountain air: a deep blue overhead, a clear gold sun, the haze light and blue)
      skyTop: '#16438f',
      skyMid: '#5a86c6',
      skyHorizon: '#f5c9a2',
      skyGround: '#c4aa98',
      sunColor: '#ffd29a',
      sunIntensity: 3.3,
      // (paler than the plains' gold: on snow a deep gold read as sand dunes, 2026-12-05)
      sunLightColor: '#ffdcbc',
      hemiSky: '#a9bddb',
      hemiGround: '#a7a6ab',
      hemiIntensity: 1.7,
      fogColor: '#c9c4c4',
      fogDensity: 0.0034,
      cloudColor: '#ffdcc0',
      cloudShade: '#7584aa',
      hazeColor: '#d3cfd2',
      hazeSun: '#ffd3a2',
      hazeDensity: 0.002,
      // (no street lamps up there)
      lampPool: 0.6,
      post: { ...GOLDEN.post, warm: 0.05, shafts: 0.4 },
    },
  },
};

/**
 * Which panorama (world/hdri.js) lights and is reflected in each city, by time of day and in the
 * rain (or the snow): open country for the mountains, the sea front for Marine Drive, glass towers
 * for Cyber City's mornings, tree-lined and lamp-lit streets for the towns.
 */
const HDRIS = {
  gurugram: { morning: 'modern_buildings_2', sunset: 'victoria_sunset', night: 'street_lamp', rain: { morning: 'urban_street_02', sunset: 'modern_evening_street', night: 'street_lamp' } },
  delhi: { morning: 'cloud_layers', sunset: 'victoria_sunset', night: 'street_lamp', rain: { morning: 'urban_street_01', sunset: 'modern_evening_street', night: 'street_lamp' } },
  mumbai: { morning: 'furry_clouds', sunset: 'victoria_sunset', night: 'golden_bay', rain: { morning: 'urban_street_02', sunset: 'modern_evening_street', night: 'street_lamp' } },
  bengaluru: { morning: 'urban_street_01', sunset: 'golden_bay', night: 'cobblestone_street_night', rain: { morning: 'urban_street_01', sunset: 'modern_evening_street', night: 'street_lamp' } },
  // (Manali: the user's snow pack, 2026-12-05: a sunlit snowfield under a deep blue sky by day and in the
  // evening, a snowy forest under a white sky while it snows, a lamp-lit square in the snow at night)
  manali: { morning: 'horn_koppe_snow', sunset: 'horn_koppe_snow', night: 'winter_evening', rain: { morning: 'snowy_forest_path_02', sunset: 'snowy_forest_path_02', night: 'winter_evening' } },
  // (Doom City, the Doomsday event's: its storm at every hour, a dark lamp-lit street's light; the
  // user's overcast sky, 2026-12-11, tried and dropped: a bright day's, it washed the green storm grey)
  doom: { morning: 'street_lamp', sunset: 'street_lamp', night: 'street_lamp', rain: { morning: 'street_lamp', sunset: 'street_lamp', night: 'street_lamp' } },
  // (Sky City, World 2: an evening of glass and lit streets, whatever the hour)
  // (the Collision, World 3: the dark lamp-lit street's light again, under the crimson storm)
  rift: { morning: 'street_lamp', sunset: 'street_lamp', night: 'street_lamp', rain: { morning: 'street_lamp', sunset: 'street_lamp', night: 'street_lamp' } },
  sky: { morning: 'modern_evening_street', sunset: 'modern_evening_street', night: 'modern_evening_street', rain: { morning: 'modern_evening_street', sunset: 'modern_evening_street', night: 'modern_evening_street' } },
  // (Bangkok: big wet-season clouds by day, a warm evening, a lamp-lit old street at night)
  bangkok: { morning: 'furry_clouds', sunset: 'victoria_sunset', night: 'cobblestone_street_night', rain: { morning: 'urban_street_02', sunset: 'modern_evening_street', night: 'street_lamp' } },
  bandung: { morning: 'cloud_layers', sunset: 'golden_bay', night: 'cobblestone_street_night', rain: { morning: 'urban_street_02', sunset: 'modern_evening_street', night: 'street_lamp' } },
};

/** The panorama for this city at this time of day, dry or wet. */
export function hdriFor(time, raining, city = 'bandung') {
  const h = HDRIS[city] || HDRIS.gurugram;
  const t = time === 'night' || time === 'morning' ? time : 'sunset';
  return raining ? h.rain[t] : h[t];
}

/** A track's look: its own (Bandung's), else its city's realistic one, as it is at that time of day (the look's `at`). */
export function lookFor(layout, time) {
  if (layout?.env?.look) return layout.env.look;
  const extra = CITY_LOOK[layout?.city];
  return extra ? { ...REAL_LOOK, ...extra, ...extra.at?.[time], post: { ...REAL_LOOK.post, ...extra.post } } : REAL_LOOK;
}

/** A track's own sky for a time of day: its layout's (Bandung's), else its city's, else none. */
export function presetFor(layout, name) {
  return layout?.env?.presets?.[name] || CITY_PRESETS[layout?.city]?.[name] || null;
}
