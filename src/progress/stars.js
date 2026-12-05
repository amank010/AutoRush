/**
 * Three-star goals (the user's pick, 2026-12-06): every track has three goals of
 * its own, the same every time it's raced, and a star for each one met. A star
 * once earned stays (Profile.stars), and pays STAR_POINTS the first time.
 *
 *  1. the podium: finish in the top 3;
 *  2. a skill, the track's own (overtakes, drifting, shooting rivals to pieces,
 *     nitro cans), as many as the race's laps call for (`per` a lap);
 *  3. a harder one, the track's own: win, finish with half the auto's health or
 *     more, or lead a lap.
 *
 * Counted from what the race already keeps (RaceRewards.stats), plus the auto's
 * health at the line (healthPct). Single player: online races have no stars.
 */
export const STAR_POINTS = 100;
/**
 * Off for now (the user, 2026-12-06: "remove the current top 3 star thing, I will decide
 * later, with new UI/UX"): no goals shown at the start, none met, kept or paid. The goals
 * and their counting stay here, tested, for when the new design comes.
 */
export const STARS_ON = false;

const PODIUM = { id: 'podium', stat: 'podium', need: () => 1, text: () => 'Finish in the top 3', short: () => 'TOP 3' };
const SKILL = [
  { id: 'overtake', stat: 'overtake', need: (laps) => 3 * laps, text: (n) => `Overtake ${n} times`, short: (n) => `OVERTAKE ${n}` },
  { id: 'drift', stat: 'driftM', need: (laps) => 120 * laps, text: (n) => `Drift ${n} m`, short: (n) => `DRIFT ${n} M` },
  { id: 'wreck', stat: 'wreck', need: (laps) => Math.max(1, Math.round(laps * 0.6)), text: (n) => `Shoot ${n} rival${n > 1 ? 's' : ''} to pieces`, short: (n) => `WRECK ${n}` },
  { id: 'nitro', stat: 'nitro', need: (laps) => 2 * laps, text: (n) => `Take ${n} nitro cans`, short: (n) => `${n} N₂O CANS` },
];
const MASTER = [
  { id: 'win', stat: 'win', need: () => 1, text: () => 'Win the race', short: () => 'WIN' },
  { id: 'health', stat: 'healthPct', need: () => 50, text: () => 'Finish with half your health or more', short: () => '50% HEALTH' },
  { id: 'lead', stat: 'lapLeader', need: () => 1, text: () => 'Lead the race at the end of a lap', short: () => 'LEAD A LAP' },
];

/** A track id's own number (the same in every browser, every day). */
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The three goals for a race on `trackId` of `laps` laps: [{ id, stat, need, text }]. */
export function starGoals(trackId, laps = 3) {
  const h = hash(String(trackId));
  const pick = (g) => {
    const need = g.need(laps);
    return { id: g.id, stat: g.stat, need, text: g.text(need), short: g.short(need) };
  };
  return [pick(PODIUM), pick(SKILL[h % SKILL.length]), pick(MASTER[(h >>> 8) % MASTER.length])];
}

/** Which of `goals` the race met (stats: RaceRewards.stats(position) + healthPct): bits, goal i as 1 << i. */
export function starsMet(goals, stats) {
  let bits = 0;
  goals.forEach((g, i) => {
    if ((stats?.[g.stat] || 0) >= g.need) bits |= 1 << i;
  });
  return bits;
}

/** How many stars in `bits` (0..3). */
export function starCount(bits) {
  return ((bits & 1) + ((bits >> 1) & 1) + ((bits >> 2) & 1)) | 0;
}

/** Two saves' stars together (account/saveData.js): every star earned on either. */
export function mergeStars(a, b) {
  const out = {};
  for (const src of [a, b]) {
    if (!src || typeof src !== 'object' || Array.isArray(src)) continue;
    for (const [id, bits] of Object.entries(src)) {
      const n = Number(bits);
      if (Number.isInteger(n) && n > 0 && n < 8) out[id] = (out[id] || 0) | n;
    }
  }
  return out;
}

/** The goals as one line for the race's start (★ met before, ☆ still to get). */
export function goalsLine(goals, bits = 0) {
  return goals.map((g, i) => `${bits & (1 << i) ? '★' : '☆'} ${g.short}`).join('   ');
}
