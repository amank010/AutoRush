import * as THREE from 'three';

// The light bar's two colours, as lit (over 1: they feed the bloom) and dark.
const LIT_RED = new THREE.Color(1, 0.06, 0.05).multiplyScalar(4.2);
const LIT_BLUE = new THREE.Color(0.1, 0.32, 1).multiplyScalar(4.6);
export const DIM_RED = new THREE.Color('#5a1414');
export const DIM_BLUE = new THREE.Color('#142650');
// what the windows reflect (the sky just now: setPoliceSky)
export const skyUniform = { value: new THREE.Color(0.62, 0.76, 0.88) };

/** The sky colour, as the world's light changes. */
export function setPoliceSky(color) {
  skyUniform.value.copy(color);
}

/**
 * The light bar's pattern: red flashes twice, then blue twice, about twice
 * a second. t: seconds. Returns [red, blue], each 0..1.
 */
export function flashPattern(t) {
  const u = ((t * 1.9) % 1 + 1) % 1;
  const on = (a, b) => (u >= a && u < b ? 1 : 0);
  return [Math.max(on(0, 0.11), on(0.18, 0.29)), Math.max(on(0.5, 0.61), on(0.68, 0.79))];
}

/**
 * Flash a unit's light bar (policeModel.js built it). on: the siren is
 * going; t: seconds; night: 0..1, how far the flashes light the road.
 */
export function flashLights(model, on, t, night) {
  const { redMat, blueMat, glows, blueOnly, redOnly } = model.bar;
  const [r, b] = on ? flashPattern(t) : [0, 0];
  // (an all-blue bar, Indonesia's: its first half flashes blue where another's flashes red)
  redMat.color.copy(r ? (blueOnly ? LIT_BLUE : LIT_RED) : blueOnly ? DIM_BLUE : DIM_RED);
  // (and an all-red one, Thailand's: its second half red)
  blueMat.color.copy(b ? (redOnly ? LIT_RED : LIT_BLUE) : redOnly ? DIM_RED : DIM_BLUE);
  if (glows.length) {
    glows[0].material.opacity = r * 0.95;
    glows[1].material.opacity = b * 0.95;
  }
  // the flash falling on the body round the bar, far stronger in the dark
  if (model.flash) {
    if (blueOnly) model.flash.value.setRGB(0, (r + b) * 0.22, (r + b) * 1.25).multiplyScalar(0.16 + night * 0.9);
    else if (redOnly) model.flash.value.setRGB((r + b) * 1.1, (r + b) * 0.06, (r + b) * 0.04).multiplyScalar(0.16 + night * 0.9);
    else model.flash.value.setRGB(r * 1.1, (r * 0.05 + b * 0.22), b * 1.25).multiplyScalar(0.16 + night * 0.9);
  }
  const pool = model.pool;
  if (!pool) return;
  pool.visible = on && night > 0.02 && (r > 0 || b > 0);
  if (pool.visible) {
    if (blueOnly) pool.material.color.setRGB(0.12, 0.3, 1).multiplyScalar(night * 1.6);
    else if (redOnly) pool.material.color.setRGB(1, 0.12, 0.08).multiplyScalar(night * 1.6);
    else pool.material.color.setRGB(r ? 1 : 0.12, r ? 0.12 : 0.3, r ? 0.08 : 1).multiplyScalar(night * 1.6);
  }
}

const INK_FAR = 35;
const SHADOW_FAR = 60;

/** Outlines, shadow casting and lamp halos by distance from the camera (as setAutoDetail). */
export function setPoliceDetail(model, dist) {
  const d = model.detail;
  const level = dist > SHADOW_FAR ? 2 : dist > INK_FAR ? 1 : 0;
  if (level === d.level) return;
  d.level = level;
  for (const m of d.inks) m.visible = level < 1 && !d.atLens;
  for (const m of d.casters) m.castShadow = level < 2;
  for (const g of d.halos) g.visible = level < 2;
}
