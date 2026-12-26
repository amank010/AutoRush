/**
 * The stretches of a track where nobody fights: layout.holdFire, [{ name, from, to }]
 * (each end [mark, m past it]). By Bangkok's temples and under its gates (the user's
 * pick, 26 Dec 2026): no gun fires there and nothing fired from outside lands
 * (weapons/Combat.js), no can, weapon or repair kit stands there (nitroSpots.js), the
 * police park no roadblock there (Police.js) and no wreck gets its slow-motion shot
 * (Crashes.js, WreckCine.js). Racing, drifting and being chased go on as anywhere.
 */
export const RUN_UP = 25; // m before one: the guns go quiet already there (what they fired would carry into it)

const NONE = [];
const KNOWN = new WeakMap();

/** The track's stretches, [{ name, s0, s1 }] in metres along the lap (worked out once; none on most tracks). */
export function calmStretches(track) {
  const list = track?.layout?.holdFire;
  if (!list?.length || !track.cpS) return NONE;
  let r = KNOWN.get(track);
  if (!r) KNOWN.set(track, (r = list.map((z) => ({ name: z.name, s0: track.cpS[z.from[0]] + z.from[1], s1: track.cpS[z.to[0]] + z.to[1] }))));
  return r;
}

/** The stretch s is in (or within `before` m of driving into, or `after` m of having left), or null. */
export function calmAt(track, s, before = 0, after = 0) {
  const list = calmStretches(track);
  if (!list.length || s === undefined) return null;
  for (const z of list) if (track.inRange(s, z.s0 - before, z.s1 + after)) return z;
  return null;
}
