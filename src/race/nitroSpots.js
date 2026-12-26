import { farCarriageway, FAR } from '../world/corridor.js';
import { PICKUPS, REPAIR } from '../weapons/arsenal.js';
import { calmAt } from './holdFire.js';

/**
 * Where the pickups lie round a lap. All worked out from the track alone, so
 * every browser in an online race lays the same ones.
 *
 * Stations (the user's call, 22 Nov 2026): a nitro canister and a weapon side by
 * side across the race road, too far apart to take both, so a driver has to
 * choose (the rivals choose too: AIDriver._seekPickup). One every STATION_EVERY
 * metres, on straights and gentle bends, never on the grid, the canister on
 * alternate sides. On a two-way road, a canister on the other carriageway too,
 * just past an opening in the median (something worth going over for), but
 * never within NITRO_GAP of another canister: the cans are few and far apart.
 */
export const STATION_EVERY = 420; // m between one station and the next
export const NITRO_GAP = 200; // m: no far-side canister nearer than this to any other canister (about halfway between two stations)
const SIDE = 3.2; // m either side of the middle: a pair 6.4 m apart (a can takes 1.7 m of reach, a weapon 1.8)

/** [{ s, nitro, weapon, kind }]: each station's place round the lap, where its canister and weapon lie across the road, and which weapon. */
export function stations(track) {
  const out = [];
  // (a short lap with tight corners can ask for them closer: layout.nitroEvery, against the usual 125)
  const every = (STATION_EVERY * (track.layout.nitroEvery ?? 125)) / 125;
  const off = Math.max(2, Math.min(SIDE, track.halfWidth - 1.8));
  // (a track of its own may lay its own round: Doom City's chase, all ahead of you, the weapons that fire ahead)
  const kinds = track.layout.pickups ?? PICKUPS;
  let k = 0;
  // (each leg of the race: the lap; a sprint's up to its finish line, none past it
  // nor in its hidden end; a shuttle's way up and way back, each its own, never
  // in a turning bay: only the autos going that way see and take them)
  for (const [a, b] of track.legs) {
    for (let s = a + 150; s < b - 80; s += 10) {
      let gentle = !calmAt(track, s, 15, 15); // (none by a temple or under a gate: race/holdFire.js)
      for (let t = -16; t <= 16; t += 4) if (Math.abs(track.curv[track.indexAt(s + t)]) > 1 / 120) gentle = false;
      if (!gentle) continue;
      const side = k % 2 ? 1 : -1; // (the canister's side: they take turns)
      out.push({ s, nitro: side * off, weapon: -side * off, kind: kinds[k % kinds.length] });
      k++;
      s += every - 10;
    }
  }
  return out;
}

/**
 * Where the repair kits lie, [s, d]: in the middle of the race road halfway between
 * two stations, one gap in every REPAIR.every (from the first, so the first comes
 * early in a lap), on a straight or a gentle bend (looked for either way from the
 * halfway mark), never past the leg's last station. Worked out from the track alone.
 */
export function repairSpots(track) {
  const st = stations(track);
  const out = [];
  const gentle = (s) => {
    if (calmAt(track, s, 15, 15)) return false;
    for (let t = -16; t <= 16; t += 4) if (Math.abs(track.curv[track.indexAt(s + t)]) > 1 / 120) return false;
    return true;
  };
  for (let k = 0; k + 1 < st.length; k += REPAIR.every) {
    const a = st[k].s;
    const b = st[k + 1].s;
    // (both in one leg of the race: never across a shuttle's turning bay or a sprint's finish)
    if (!track.legs.some(([x, y]) => a >= x && b <= y)) continue;
    const mid = (a + b) / 2;
    const room = (b - a) / 2 - 40; // (well clear of either station)
    for (let o = 0; o <= room; o += 10) {
      const s = [mid + o, mid - o].find(gentle);
      if (s !== undefined) {
        out.push([s, 0]);
        break;
      }
    }
  }
  return out;
}

/** Nitro canister spots, [s, d]: the layout's hand-placed list or the stations', and the far side's. */
export function spotsFor(track) {
  const road = track.layout.nitroSpots || stations(track).map((st) => [st.s, st.nitro]);
  const taken = road.map(([s]) => s);
  const far = farSpots(track).filter(([s]) => {
    if (taken.some((o) => Math.abs(track.deltaS(o, s)) < NITRO_GAP)) return false;
    taken.push(s);
    return true;
  });
  return [...road, ...far];
}

const PAST_OPENING = 45; // m past an opening: just where a driver going over through it comes out
const FAR_PATTERN = [0, 0.4, -0.4, 0.2]; // (across the far carriageway: one can past each opening)

/**
 * The canisters on the other carriageway of a divided road: just past each
 * opening in its median, so you see the way over and the reason for it
 * together (track.openings). Nowhere else: a can goes only where the asphalt
 * plainly leads, and NH-48's expressway has a kerb, a footpath and a strip of
 * grass between it and the race road, with no gap in them. (spotsFor keeps
 * only those well clear of every other canister.)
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
    spots.push([i * ds, c + FAR_PATTERN[k % FAR_PATTERN.length] * hw]);
    k++;
  }
  return spots;
}
