import { farCarriageway, FAR } from '../world/corridor.js';

/**
 * Nitro canister spots for a track: [s, d] the layout's hand-placed list or one
 * generated along its straights (never on the grid or a tight bend), and on any
 * two-way road, more on its other carriageway: something worth going over for.
 * All worked out from the track alone, so every browser in an online race lays
 * the same ones.
 */
export function spotsFor(track) {
  return [...(track.layout.nitroSpots || roadSpots(track)), ...farSpots(track)];
}

function roadSpots(track) {
  const spots = [];
  const pattern = [[-3.5, 3.5], [0], [3.2], [-3.2], [0]];
  let k = 0;
  // one group roughly every 125 m (the hand-placed Cyber City lap has the
  // same density), on straights or gentle bends only; a short lap with tight
  // corners can ask for them closer (layout.nitroEvery) to keep the same
  // cans to the kilometre as the others
  const every = track.layout.nitroEvery ?? 125;
  for (let s = 80; s < track.length - 60; s += 10) {
    let gentle = true;
    for (let t = -16; t <= 16; t += 4) if (Math.abs(track.curv[track.indexAt(s + t)]) > 1 / 120) gentle = false;
    if (!gentle) continue;
    for (const d of pattern[k % pattern.length]) spots.push([s, d]);
    k++;
    s += every - 10;
  }
  return spots;
}

const PAST_OPENING = 45; // m past an opening: just where a driver going over through it comes out
const FAR_PATTERN = [[-0.45, 0.45], [0], [-0.5, 0, 0.5], [0.4]];

/**
 * The canisters on the other carriageway of a divided road: just past each
 * opening in its median, so you see the way over and the reason for it
 * together (track.openings). Nowhere else: a can goes only where the asphalt
 * plainly leads, and NH-48's expressway has a kerb, a footpath and a strip of
 * grass between it and the race road, with no gap in them.
 */
export function farSpots(track) {
  const spots = [];
  const ds = track.ds;
  let k = 0;
  for (const { s, n } of track.openings || []) {
    const i = track.indexAt(s + n * ds + PAST_OPENING);
    if (!farCarriageway(track, i)) continue;
    const c = FAR.c;
    const hw = FAR.hw;
    // (the far side's own kerb within reach here, and just on from here)
    if ([0, 20].some((on) => track.wallR[(i + Math.round(on / ds)) % track.N] < c + hw - 0.5)) continue;
    for (const o of FAR_PATTERN[k % FAR_PATTERN.length]) spots.push([i * ds, c + o * hw]);
    k++;
  }
  return spots;
}
