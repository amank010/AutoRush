/**
 * Play Online: who each bot is at the wheel. The server picks one for every bot
 * (server/app/bots.py PERSONAS) and tells the browser that drives it (`bots`);
 * this turns it into how the single-player AI races it (AIDriver.applyPersona),
 * what its auto has been upgraded to, how it fires (Combat), when it goes for a
 * takedown, and how often the police notice it at a red light.
 *
 * The operator's list: one fully upgraded, a noob, one who hits too much, one
 * after every nitro, one who mostly fires, a plain one, one who hits, plus a
 * drifter and a reckless one. They go at each other too, but most of all at the
 * people racing them; they never take each other down.
 *
 * Fields: skill (AIDriver difficulty), tuned (0..1 of the way to fully upgraded),
 * rival (RIVAL overrides; seek and flee merge), aggression and drift ([lo, hi]:
 * AIDriver.aggression and driftSkill), guns (how readily and how long it fires,
 * x a rival's), weapons (a weapon is what it goes for in the road), nitro (it
 * burns its nitro whenever it can, and goes for every can), charge (per second,
 * the chance of a run at a person's back hard enough to flip them, when lined
 * up), mistakes (a noob's: off the throttle, a wobble), red (the chance the
 * police make a case of a red light it runs), chatty (how often it says
 * something: Game.botSay).
 */
import { UPGRADES, COMBAT_MAX } from '../progress/Profile.js';

export const PERSONAS = {
  pro: { chatty: 1.1, skill: 'hard', tuned: 1, rival: { drift: 1, driftGain: 0.065, pass: 1, defend: 0.9, bump: 0.3, push: 0.3 }, aggression: [0.55, 0.8], drift: [0.75, 1], guns: 1.15, charge: 0.05, red: 0.15 },
  noob: {
    chatty: 0.7,
    skill: 'easy',
    tuned: 0,
    // (a beginner: no hunting anyone down, nor guarding its line: AIDriver RIVAL hunt / guard)
    rival: { drift: 0.15, push: 0, bump: 0, shove: 0.2, pass: 0.15, defend: 0.05, payback: 0.1, reclaim: 0.15, seek: { look: 0.15, reach: 30, side: 2, want: 5, far: false, grab: 4 }, flee: { near: 0, react: [2, 3], keep: 0 }, hunt: null, guard: null },
    aggression: [0.1, 0.3],
    drift: [0, 0.2],
    guns: 0.45,
    mistakes: true,
    charge: 0,
    red: 0.1,
  },
  bully: { chatty: 1.5, skill: 'normal', tuned: 0.4, rival: { push: 0.95, shove: 1, bump: 1, payback: 1, reclaim: 1, cool: [2, 4.5] }, aggression: [0.9, 1], drift: [0.2, 0.6], guns: 0.9, charge: 0.14, red: 0.35 },
  nitro: { chatty: 1, skill: 'normal', tuned: 0.3, rival: { seek: { look: 1, reach: 160, side: 10, want: 14, far: true, grab: 14 }, flee: { near: 120, react: [0.1, 0.3], keep: 0 } }, aggression: [0.5, 0.8], drift: [0.3, 0.7], guns: 0.7, nitro: true, charge: 0.02, red: 0.2 },
  gunner: { chatty: 0.8, skill: 'normal', tuned: 0.3, rival: { push: 0.1, bump: 0.1, seek: { look: 1, reach: 140, side: 8, want: 13, far: true, grab: 12 } }, aggression: [0.6, 0.9], drift: [0.2, 0.5], guns: 2, weapons: true, charge: 0, red: 0.15 },
  simple: { chatty: 0.8, skill: 'normal', tuned: 0.2, rival: {}, aggression: [0.35, 0.6], drift: [0.3, 0.6], guns: 0.8, charge: 0.01, red: 0.1 },
  hitter: { chatty: 1.2, skill: 'normal', tuned: 0.5, rival: { push: 0.6, shove: 0.85, bump: 0.7, payback: 1, cool: [3.5, 7] }, aggression: [0.75, 0.95], drift: [0.3, 0.7], guns: 1, charge: 0.08, red: 0.25 },
  drifter: { chatty: 1, skill: 'normal', tuned: 0.4, rival: { drift: 1, driftGain: 0.09 }, aggression: [0.4, 0.7], drift: [0.95, 1], guns: 0.8, charge: 0.02, red: 0.15 },
  reckless: { chatty: 1.4, skill: 'hard', tuned: 0.6, rival: { push: 0.5, bump: 0.6, pass: 1 }, aggression: [0.8, 1], drift: [0.5, 0.9], guns: 1.2, charge: 0.09, red: 0.9 },
};

/** The persona by name (a name this build doesn't know: the plain one). */
export function personaOf(name) {
  return PERSONAS[name] || PERSONAS.simple;
}

/**
 * An auto's stats `tuned` of the way (0..1) from stock to fully upgraded, every
 * upgrade the garage has (as Profile.statAt does for the player's own levels).
 */
export function tunedStats(livery, tuned) {
  const out = {};
  for (const { key } of UPGRADES) {
    const base = livery.stats[key] ?? 1;
    const top = livery.maxStats?.[key] ?? COMBAT_MAX[key] ?? base;
    out[key] = base + (top - base) * tuned;
  }
  return out;
}
