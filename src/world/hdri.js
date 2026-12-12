import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { WORLD_FX } from './materials.js';

/**
 * Real panoramas (the user's GraphicUpgrade HDRIs, Poly Haven, CC0, cut to
 * 1024 x 512 Radiance files) as what every city's high-quality build reflects
 * and is lit by (materials.js envDome, sky.js's sky light). Which one where
 * (world/looks.js hdriFor): open country for Manali, the sea front for Marine
 * Drive, glass towers for Cyber City's mornings, tree-lined and lamp-lit
 * streets for the towns; Bandung's the user's picks (golden_bay for the
 * evening, a sky of layered cumulus for the morning, a cobbled street under
 * its lamps for the night, overcast streets for the rain). The painted sky
 * stays what is seen overhead (the panoramas have other places in them).
 *
 * Each is turned so its sun is where ours is, and exposed so its sky is as
 * bright as ours (the light's colour and direction are the panorama's).
 */
// (named one by one: a glob ships every file it matches)
const URLS = import.meta.glob('./models/hq/hdri_{golden_bay,modern_evening_street,cloud_layers,cobblestone_street_night,street_lamp,urban_street_01,urban_street_02,modern_buildings_2,victoria_sunset,furry_clouds,horn_koppe_snow,winter_evening,snowy_forest_path_02}.hdr', { query: '?url', import: 'default', eager: true });
// (phones and tablets with Sky lighting on: each at 512 x 256, a quarter of the bytes; reflections and
// the sky's light are soft anyway)
const SMALL = import.meta.glob('./models/hq/hdri_{golden_bay,modern_evening_street,cloud_layers,cobblestone_street_night,street_lamp,urban_street_01,urban_street_02,modern_buildings_2,victoria_sunset,furry_clouds,horn_koppe_snow,winter_evening,snowy_forest_path_02}_s.hdr', { query: '?url', import: 'default', eager: true });
const url = (name, small) => (small ? SMALL[`./models/hq/hdri_${name}_s.hdr`] : null) || URLS[`./models/hq/hdri_${name}.hdr`];

export { hdriFor } from './looks.js';

const cache = new Map();
/** The panorama (small: its phone copy), and where its sun is (its u, 0..1, or null) and how bright its sky is. */
export function loadHdri(name, small = false) {
  const u = url(name, small);
  if (!u) return Promise.resolve(null);
  const key = small ? name + '_s' : name;
  if (!cache.has(key)) {
    cache.set(
      key,
      new HDRLoader().loadAsync(u).then((tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.minFilter = tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        return { tex, ...measure(tex) };
      }).catch((e) => {
        console.warn('HDRI did not load', name, e);
        cache.delete(key);
        return null;
      })
    );
  }
  return cache.get(key);
}

/**
 * Its sun (the brightest point above the horizon, if it stands out: a lit day)
 * and its sky's typical brightness (the median above the horizon).
 */
function measure(tex) {
  const { data, width: W, height: H } = tex.image;
  const half = data instanceof Uint16Array;
  const val = (i) => (half ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i]);
  const stride = data.length / (W * H); // (RGB or RGBA)
  let best = 0, bu = null;
  const sky = [], ground = [];
  // (flipY: the image's first row is the zenith, row H / 2 the horizon)
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * stride;
      const l = 0.2126 * val(i) + 0.7152 * val(i + 1) + 0.0722 * val(i + 2);
      if (y >= H / 2) {
        ground.push(l);
        continue;
      }
      sky.push(l);
      if (l > best) {
        best = l;
        bu = (x + 0.5) / W;
      }
    }
  }
  const mid = (a) => (a.sort((p, q) => p - q), a[Math.floor(a.length / 2)] || 1);
  const median = mid(sky);
  // (a sun is many times its sky: a cloudy day's or a night's brightest is a lamp, a patch of cloud)
  // (exposed by the brighter half: a blue-hour harbour's lamp-lit ground is brighter than its
  // sky, and exposing that sky up to ours made the ground glow white in the autos' paint)
  return { sunU: best > median * 40 ? bu : null, median: Math.max(median, mid(ground)), skyMedian: median };
}

/**
 * What useHdri would set for this panorama, without setting it (a Doomsday world seen through a
 * portal before it's up, World.lookOf): { tex, k, rot }, or null.
 */
export function hdriState(name, sunDir, skyLum, small = false) {
  if (!name) return Promise.resolve(null);
  return loadHdri(name, small).then((h) => {
    if (!h) return null;
    const ours = Math.atan2(sunDir.x, sunDir.z) / (Math.PI * 2) + 0.5;
    return { tex: h.tex, k: Math.min(8, Math.max(0.02, skyLum / Math.max(h.median, 1e-4))), rot: h.sunU === null ? 0 : h.sunU - ours };
  });
}

let wanted = null;
/**
 * Light the world with this panorama (or none: null): turned so its sun is at
 * our sun's bearing (sunDir), exposed so its sky is skyLum bright.
 */
export function useHdri(name, sunDir, skyLum, small = false) {
  wanted = name;
  if (!name) {
    WORLD_FX.uEnvHdriOn.value = 0;
    return;
  }
  loadHdri(name, small).then((h) => {
    if (!h || wanted !== name) return;
    WORLD_FX.uEnvHdri.value = h.tex;
    WORLD_FX.uEnvHdriK.value = Math.min(8, Math.max(0.02, skyLum / Math.max(h.median, 1e-4)));
    // (our sun's bearing as envDome reads a direction: atan(x, z) / 2pi + 0.5)
    const ours = Math.atan2(sunDir.x, sunDir.z) / (Math.PI * 2) + 0.5;
    WORLD_FX.uEnvHdriRot.value = h.sunU === null ? 0 : h.sunU - ours;
    WORLD_FX.uEnvHdriOn.value = 1;
  });
}
