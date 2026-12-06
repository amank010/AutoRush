/**
 * How a burn of nitro lights (the user, 2026-12-06, from a clip of a street racer:
 * "it comes out with impact one by one and then fully nitro ... some times bit by bit
 * and sometime full clean"). In the clip, and in real cars, that is two things:
 * backfire pops (fuel lighting in the exhaust: a bang and a gout of flame, one by one)
 * and then the nitrous "hit", when the whole shot goes in at once. Real nitrous kits
 * come staged (in steps) or single-stage (all at once); each burn here picks one:
 *
 *  - clean: the gas hisses in, then one hit: the bang, the flame, the full shove.
 *  - double, staged: two or three pops a beat apart, each its own shove, then the hit.
 *  - crackle: a quick run of small pops, then the hit.
 *
 * pops: s after the press of each pop; kick: s of the hit (full thrust from then on);
 * hiss: a hiss leads in. weight: how often it's picked.
 */
export const IGNITIONS = {
  clean: { weight: 0.38, pops: [], kick: 0.2, hiss: true },
  double: { weight: 0.22, pops: [0, 0.2], kick: 0.38 },
  staged: { weight: 0.25, pops: [0, 0.16, 0.31], kick: 0.47 },
  crackle: { weight: 0.15, pops: [0, 0.07, 0.13, 0.2, 0.28], kick: 0.42 },
};

/**
 * The shove before the hit, as a share of nitro's full thrust: `base` between pops,
 * `pop` for `popLen` s at each pop. The tank drains by the same share (Vehicle.step),
 * so every kind gives the same nitro in the end: a staged one only hands it over in steps.
 */
export const IGNITE = { base: 0.45, pop: 1, popLen: 0.07 };

const NAMES = Object.keys(IGNITIONS);

/** One of IGNITIONS by weight (r: a random number 0..1). */
export function pickIgnition(r = Math.random()) {
  let acc = 0;
  for (const n of NAMES) {
    acc += IGNITIONS[n].weight;
    if (r < acc) return n;
  }
  return NAMES[NAMES.length - 1];
}

/** The share (0..1) of nitro's thrust `t` s into a burn lit as `name`: 1 from the hit on. */
export function ignitionGate(name, t) {
  const I = IGNITIONS[name];
  if (!I || t >= I.kick) return 1;
  for (const p of I.pops) if (t >= p && t < p + IGNITE.popLen) return IGNITE.pop;
  return IGNITE.base;
}

/**
 * What goes off between t0 (not included) and t1 (included) of a burn lit as `name`
 * (t0 < 0 takes in a pop at 0): pops ({ kind: 'pop', i, of }) and the hit ({ kind: 'kick' }),
 * in order. A frame's worth at a time: the game draws and sounds each one.
 */
export function ignitionEvents(name, t0, t1) {
  const I = IGNITIONS[name];
  const out = [];
  if (!I) return out;
  I.pops.forEach((p, i) => {
    if (p > t0 && p <= t1) out.push({ kind: 'pop', i, of: I.pops.length, at: p });
  });
  if (I.kick > t0 && I.kick <= t1) out.push({ kind: 'kick', at: I.kick });
  return out;
}

/**
 * Backfires off the throttle (the clip's opening seconds: a car lifting off at speed
 * cracks and spits flame): how many pops when the throttle lifts at `share` of the top
 * speed (r1, r2: random numbers), and the gaps between them. None below LIFT.from.
 */
export const LIFT = { from: 0.62, odds: 0.55, most: 3, gap: [0.07, 0.19] };

export function liftPops(share, r1 = Math.random(), r2 = Math.random()) {
  if (share < LIFT.from || r1 > LIFT.odds) return [];
  const n = 1 + Math.floor(r2 * LIFT.most);
  const out = [];
  let t = 0.03;
  for (let i = 0; i < n; i++) {
    out.push(t);
    t += LIFT.gap[0] + ((r2 * 7.31 + i * 0.618) % 1) * (LIFT.gap[1] - LIFT.gap[0]);
  }
  return out;
}
