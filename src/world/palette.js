// Time-of-day presets. Colours follow the design references: a warm painted
// sunset (desert refs) and a neon purple/blue night (city refs); morning is
// the clear North Indian winter morning: deep blue overhead, a warm haze on
// the horizon, a low sun in the east, fair-weather cumulus.
export const PRESETS = {
  morning: {
    label: 'Morning',
    skyTop: '#2f71c8',
    skyMid: '#78abe2',
    skyHorizon: '#ece6dc',
    skyGround: '#d4ccbe',
    sunColor: '#fff7ea',
    sunDir: [0.74, 0.36, -0.52], // low in the east (+X), climbing: long soft shadows
    sunIntensity: 3.55,
    sunLightColor: '#fff3e2', // barely warm: a clear morning's sun is close to white
    hemiSky: '#b7cbe6', // a pale blue fill: shadows go cool, asphalt stays grey
    hemiGround: '#9c9080',
    hemiIntensity: 1.42,
    fogColor: '#dfe3e6',
    fogDensity: 0.0012, // (a light one: the camera's own haze does most of the air)
    cloudColor: '#fff9ee',
    cloudShade: '#8ea1bd',
    cloudAmount: 0.9,
    cloudCover: 0.5,
    cumulus: 1,
    stars: 0.0,
    windowGlow: 0.1, // daylight: the glass reflects, it doesn't glow
    lampGlow: 0.0, // street lights off
    lampPool: 0,
    neon: 0.35,
    exposure: 1.0,
    autoSelfLight: 0.02,
    skylineColor: '#9fb0c2',
    skylineFar: '#c8d2da',
    skyReflect: '#b6d0ea',
    grade: { saturation: 1.06, contrast: 1.05, warm: 0.02 },
    // daylight realism
    smoothLight: true, // smooth shading instead of painted bands
    paint: 0.42, // less of the brush grain and hue strokes
    shadowSoft: 2.6, // PCF radius (texels): softer edges
    shadowReach: 105, // metres each way: shadows further out
    asphalt: [1.84, 1.76, 1.26], // the painted purple-blue tarmac reads as grey by day
    post: { outlineStrength: 0.22, vignette: 0.16, saturation: 1.04, contrast: 1.1, warm: 0, exposure: 0.98, bloomStrength: 0.18, threshold: 1.7, dof: 0.6, ao: 0.85, shafts: 0.3 },
    hazeColor: '#e2e6ea',
    hazeSun: '#fbf3e6',
    hazeDensity: 0.0018,
    headlight: { intensity: 0 }, // broad daylight
    // (2026-12-22, roadLight.js: only the brake lights tell on the road by day; a thin mist lies in
    // the streets, burning off gold towards the sun)
    vehLight: 0.12,
    mist: 0.0016,
    mistTop: 5,
    mistColor: '#e3e7ea',
    lightTint: [0.01, 0.005, -0.008],
    shadeTint: [-0.004, 0.0, 0.008],
  },
  sunset: {
    label: 'Sunset',
    // magenta overhead -> orange -> warm yellow on the horizon
    skyTop: '#9c1f6e',
    skyMid: '#f06a3a',
    skyHorizon: '#ffc978',
    skyGround: '#f3a36f',
    sunColor: '#ffd98f',
    sunDir: [-0.82, 0.14, 0.26], // low sun in the west (-X)
    sunIntensity: 3.0,
    sunLightColor: '#ffc88a',
    hemiSky: '#c89ad8',
    hemiGround: '#c48a6c',
    hemiIntensity: 1.45,
    fogColor: '#f2a57a',
    fogDensity: 0.0026,
    cloudColor: '#ffc27a',
    cloudShade: '#b0406f',
    cloudAmount: 0.85,
    cloudCover: 0.5,
    stars: 0.0,
    windowGlow: 0.9,
    lampGlow: 1.0,
    lampPool: 0.3, // street light on the road: dst * (1 + lampPool * falloff)
    neon: 1.0,
    exposure: 1.0,
    autoSelfLight: 0.06,
    skylineColor: '#b76a7c',
    skylineFar: '#e5957e',
    skyReflect: '#f7a879',
    grade: { saturation: 1.12, contrast: 1.06, warm: 0.05 },
    particleLight: 0.78, // smoke and dust (unlit sprites) in the low light
    studGlow: 1.4,
    beam: 0.6,
    post: { dof: 0.6, ao: 0.7, shafts: 0.5 },
    hazeColor: '#f2a57a',
    hazeSun: '#ffcf8e',
    hazeDensity: 0.0016,
    lampLight: 0.3,
    vehLight: 0.5,
    lampAir: 0.012,
    mist: 0.0016,
    mistTop: 6,
    lightTint: [0.018, 0.006, -0.014],
    shadeTint: [-0.008, 0.002, 0.014],
  },
  night: {
    // a city night (after the Forza reference): a dark navy sky with a warm
    // glow of light pollution low down, a dim moon, street lamps lighting
    // pools on the road, windows and the odd neon sign — not a neon haze
    label: 'Night',
    skyTop: '#04060d',
    skyMid: '#0b1222',
    skyHorizon: '#2c2a34',
    skyGround: '#121218',
    sunColor: '#aebbd8',
    sunDir: [0.45, 0.55, -0.7], // moon
    sunIntensity: 0.72,
    sunLightColor: '#8193bf',
    hemiSky: '#34466f',
    hemiGround: '#221f2a',
    hemiIntensity: 1.45, // moonlight and the city's glow: unlit asphalt reads dark grey, not black
    fogColor: '#10131b',
    fogDensity: 0.0031,
    cloudColor: '#1c2030',
    cloudShade: '#08090e',
    cloudAmount: 0.4,
    stars: 0.45,
    windowGlow: 1.35,
    lampGlow: 1.0,
    lampPool: 3.6, // (10 until the lamps lit things themselves, lampLight: this is the far ones' pools)
    studGlow: 3.2, // road studs shine back at the headlights
    beam: 4.5, // the player's headlight on the road ahead (fx/HeadlightPool)
    neon: 1.1,
    exposure: 1.0,
    autoSelfLight: 0.14,
    skylineColor: '#0d1018',
    skylineFar: '#11131d',
    skyReflect: '#232836',
    grade: { saturation: 1.0, contrast: 1.1, warm: 0.0 },
    smoothLight: true,
    paint: 0.55,
    shadowSoft: 2,
    asphalt: [1.4, 1.4, 1.32], // a touch lighter: the road reads under the lamps
    glowSize: 0.55, // lamp halos: small and tight (they were big soft blobs)
    particleLight: 0.3, // smoke and dust: lit by lamps and headlights, not glowing
    headlight: { intensity: 24, distance: 75, angle: 0.7, penumbra: 1, decay: 1.1 },
    // (2026-12-22, the user's NFS references: the lamps light the walls, the trees and the autos, not
    // only the road under them, and glow in the night's haze; tail lamps run red down the road;
    // the mist takes the city's sodium glow, so the far road is a haze, not a black hole)
    lampLight: 1.15,
    cityGlow: [0.05, 0.047, 0.055],
    vehLight: 1,
    damp: 0.36,
    lampAir: 0.03,
    mist: 0.0034,
    mistTop: 9,
    mistColor: '#2b2724',
    hazeSun: '#34343a', // (the moon's side of the mist)
    lightTint: [0.02, 0.008, -0.014],
    shadeTint: [-0.01, 0.004, 0.018],
    post: { outlineStrength: 0.3, vignette: 0.24, saturation: 1.0, contrast: 1.08, warm: 0.0, exposure: 1.2, bloomStrength: 0.3, threshold: 1.35, dof: 0.6, ao: 0.55, shafts: 0 },
  },
};

// Monsoon overrides, layered over the time-of-day preset when it rains:
// overcast grey-blue sky, thick mist, dimmed sun, lights on.
export const RAIN = {
  morning: {
    skyTop: '#6f7a8c',
    skyMid: '#a3abb7',
    skyHorizon: '#d2d4d4',
    skyGround: '#a7a9ab',
    sunColor: '#f4f1ea',
    sunIntensity: 1.4,
    sunLightColor: '#eef0f2',
    hemiSky: '#c3cad6',
    hemiGround: '#7d7a78',
    hemiIntensity: 1.5,
    fogColor: '#b9bec5',
    fogDensity: 0.006,
    cloudColor: '#d8dbe0',
    cloudShade: '#6a7282',
    skylineColor: '#8d97a3',
    skylineFar: '#aeb5be',
    skyReflect: '#b7bec8',
    windowGlow: 0.5,
    lampGlow: 0.6,
    lampPool: 1.5,
    overcast: 1,
    cumulus: 0,
    particleLight: 0.8,
  },
  sunset: {
    skyTop: '#4a4a66',
    skyMid: '#8a7f92',
    skyHorizon: '#c7a99d',
    skyGround: '#9a8a8a',
    sunColor: '#ffd7a8',
    sunIntensity: 1.25,
    sunLightColor: '#ffd2b0',
    hemiSky: '#a9a8c4',
    hemiGround: '#6f6a74',
    hemiIntensity: 1.55,
    fogColor: '#a79ea6',
    fogDensity: 0.0062,
    cloudColor: '#b8adb6',
    cloudShade: '#4f4b62',
    skylineColor: '#6f6878',
    skylineFar: '#948a96',
    skyReflect: '#9a93a4',
    windowGlow: 1.3,
    lampGlow: 1.4,
    lampPool: 3,
    overcast: 1,
    particleLight: 0.6,
  },
  night: {
    skyTop: '#05060a',
    skyMid: '#10131c',
    skyHorizon: '#26262e',
    skyGround: '#15151b',
    sunIntensity: 0.4,
    hemiSky: '#30406a',
    hemiGround: '#17151d',
    fogColor: '#171a22',
    fogDensity: 0.0056,
    cloudColor: '#262a36',
    cloudShade: '#0b0c12',
    stars: 0.0,
    skylineColor: '#13151d',
    skylineFar: '#1c1f29',
    skyReflect: '#2d3240',
    overcast: 1,
  },
};

// Snowfall overrides (a mountain track, env.snow, set to rain): a low white
// overcast, flat bright light off the snow everywhere, the mist white and
// close (a mountain track scales its haze: env.fogScale), the sun a pale disc.
export const SNOW = {
  morning: {
    skyTop: '#8f99a7',
    skyMid: '#bec5ce',
    skyHorizon: '#e4e7eb',
    skyGround: '#d4d8dd',
    sunColor: '#f6f4ee',
    sunIntensity: 1.15,
    sunLightColor: '#eef1f5',
    hemiSky: '#dfe5ee',
    hemiGround: '#b4b8be',
    hemiIntensity: 1.75,
    fogColor: '#d9dee5',
    fogDensity: 0.0062,
    cloudColor: '#e6e9ee',
    cloudShade: '#8a93a2',
    skyReflect: '#cfd6df',
    windowGlow: 0.45,
    lampGlow: 0.5,
    lampPool: 1.2,
    overcast: 1,
    cumulus: 0,
    particleLight: 0.9,
    hazeColor: '#dde2e8',
  },
  sunset: {
    skyTop: '#5f5d73',
    skyMid: '#a49aa8',
    skyHorizon: '#d6c6c2',
    skyGround: '#b6aaab',
    sunColor: '#ffe2c4',
    sunIntensity: 1.0,
    sunLightColor: '#f6dcc8',
    hemiSky: '#c9c3d2',
    hemiGround: '#8e8690',
    hemiIntensity: 1.65,
    fogColor: '#c5bcc2',
    fogDensity: 0.0066,
    cloudColor: '#cbc2ca',
    cloudShade: '#5f5a72',
    skyReflect: '#b7aeb9',
    windowGlow: 1.2,
    lampGlow: 1.3,
    lampPool: 2.4,
    overcast: 1,
    particleLight: 0.75,
    hazeColor: '#c9c0c6',
  },
  night: {
    skyTop: '#0b0d14',
    skyMid: '#1a1e2a',
    skyHorizon: '#33363f',
    skyGround: '#22242c',
    sunIntensity: 0.45,
    hemiSky: '#3d4a6c',
    hemiGround: '#20222b',
    hemiIntensity: 1.6,
    fogColor: '#262a35',
    fogDensity: 0.0058,
    cloudColor: '#2e3240',
    cloudShade: '#101218',
    stars: 0.0,
    skyReflect: '#353a48',
    overcast: 1,
  },
};
