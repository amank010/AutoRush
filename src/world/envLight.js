import { WORLD_FX, ENV_PARS, ENV_AMBIENT, envUniforms } from './materials.js';

export { ENV_PARS, ENV_AMBIENT, envUniforms };

/**
 * Sky lighting ("HDRI lighting", Settings: "Sky lighting (HDRI)"): the painted
 * sky dome (world/sky.js, a half-float render target, so its bright parts stay
 * bright) lights the city the way a real sky does.
 *
 *  - Ambient: every surface (the world's, the people's, the vehicles') takes
 *    the sky's light from the side it faces (sky.js works out a 32 x 16 map of
 *    it every few frames), white-balanced against the time of day's own, so
 *    the shade is blue under a clear sky and rose at sunset, tops are lit and
 *    undersides dark, and nothing is brighter or darker overall.
 *  - Reflections: paint, chrome and glass mirror the sky over a rooftop line
 *    (vehicles); asphalt and stone show a blurred sky the flatter you look, with
 *    a fine grain that sparkles; wet ground mirrors the real sky sharp.
 *  - Glare: the sun off the road, through the shadows; and at night (or in the
 *    rain) the nearest street lamps' long reflections down the road
 *    (World._envLamps).
 *
 * It is a graphics setting, on by default only on a device known to be fast
 * (core/deviceTier.js), in every city in ENV_CITIES (Bandung first; every city
 * since 2026-12-04, each with its own panoramas: world/looks.js). One uniform
 * switches it, so turning it on or off never recompiles a shader.
 */
export const ENV_CITIES = new Set(['gurugram', 'delhi', 'mumbai', 'bengaluru', 'manali', 'bandung', 'kolkata', 'bangkok']); // (Kolkata: Gurugram's panoramas, looks.js hdriFor)

/** 0 off, 1 on: the shaders skip the work when it's 0 (the world's own uniform, materials.js). */
export const ENV = { uEnv: WORLD_FX.uEnv };

/** Whether a city gets them (with the setting on). */
export function envCity(city) {
  return ENV_CITIES.has(city);
}

/** The setting and the city together. */
export function setEnvLight(on) {
  ENV.uEnv.value = on ? 1 : 0;
}

