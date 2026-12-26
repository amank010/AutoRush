/**
 * Three-star goals for each difficulty (the user, 10 Dec 2026: "for easy race setup let different
 * stars, normal different, hard different, with different increasing level of gaining stars too.
 * and so write on track like 1st - normal"): three stars a track on Easy, three on Normal, three on
 * Hard, nine in all, each set harder than the one before and paying more (STAR_PAY). The Normal
 * set is the 9 Dec one (the user: "being a winner could earn a star, wrecking 3 autos can be
 * another star"; the third, theirs to pick: a time):
 *
 *  Easy:   finish in the top 3; wreck 1 auto;  finish under the target time + 15%;
 *  Normal: win;                 wreck 3 autos; finish under the target time;
 *  Hard:   win;                 wreck 5 autos; finish under the target time - 4%.
 *
 * (fewer wrecks in a shorter race: STAR_SETS.) Bits per track (Profile.stars): difficulty d's goal i
 * as 1 << (3 d + i), d in DIFFS order. Counted from what the race keeps (RaceRewards.stats) and the
 * finishing time. Single player: online races have no stars.
 */
export const DIFFS = ['easy', 'normal', 'hard'];
export const DIFF_NAME = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };
/** Coins a new star pays, by difficulty. */
export const STAR_PAY = { easy: 50, normal: 100, hard: 200 };
/** (Normal's: what a star paid before there were three sets) */
export const STAR_POINTS = STAR_PAY.normal;
/**
 * On since 2026-12-09 (the user's pick: "Stars on every track"): the goals show at the start,
 * the track cards on the home show the stars earned, and new ones pay STAR_PAY each.
 */
export const STARS_ON = true;

/**
 * Each track's target, s: [the first lap (from the grid), every lap after it]: the player's
 * autopilot on Hard in a stock auto, police off, Normal rivals in the way (two runs, 9 Dec
 * 2026), and TARGET_SLACK more: about what a steady, clean drive does in a stock auto, and
 * easier with every upgrade.
 */
export const TARGET_LAP = {
  cyber: [83.4, 79.2],
  nh48: [79.6, 78.0],
  mahipalpur: [76.6, 72.9],
  sansad: [78.8, 75.4],
  cp: [81.6, 78.0],
  kartavya: [81.4, 84.6],
  redfort: [81.6, 83.5],
  cpc: [67.4, 63.5],
  marine: [142.8, 137.6],
  indiranagar: [121.8, 119.6],
  atal: [181.2, 177.7],
  asiaafrika: [100.5, 98.1],
  yaowarat: [108.0, 107.5], // (27 Dec 2026)
};
export const TARGET_SLACK = 1.07;
const FALLBACK_LAP = 80; // s: a track not in the table

/** The target time, s (whole seconds), for `laps` laps of a track. */
export function targetTime(trackId, laps = 3) {
  const [first, next] = TARGET_LAP[trackId] || [FALLBACK_LAP, FALLBACK_LAP];
  return Math.ceil((first + Math.max(0, laps - 1) * next) * TARGET_SLACK);
}

/** m:ss */
export function clock(s) {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

const ORD = { 1: 'ST', 2: 'ND', 3: 'RD' };
/**
 * Each difficulty's three: the place to finish in (or better), the autos to wreck (by the race's
 * laps), and the target time's share (TARGET_LAP x TARGET_SLACK).
 */
export const STAR_SETS = {
  easy: { place: 3, wreck: () => 1, time: 1.15 },
  normal: { place: 1, wreck: (laps) => Math.max(1, Math.min(3, laps)), time: 1 },
  hard: { place: 1, wreck: (laps) => Math.max(2, Math.min(5, laps * 2)), time: 0.96 },
};
const diffOf = (d) => (STAR_SETS[d] ? d : 'normal');

/**
 * The three goals for a race on `trackId` of `laps` laps on `difficulty`: [{ id, stat, need,
 * under, text, short, diff }], each one naming its difficulty ("1st on Normal").
 */
export function starGoals(trackId, laps = 3, difficulty = 'normal') {
  const d = diffOf(difficulty);
  const S = STAR_SETS[d];
  const on = DIFF_NAME[d];
  const up = on.toUpperCase();
  const place = S.place;
  const wreck = S.wreck(laps);
  const time = Math.ceil(targetTime(trackId, laps) * S.time);
  // (line: the words without the difficulty, where it's said once over the three: the race's star card)
  return [
    place === 1
      ? { id: 'win', stat: 'place', need: 1, under: true, line: 'Finish 1st', short: `1ST · ${up}` }
      : { id: 'podium', stat: 'place', need: place, under: true, line: `Finish in the top ${place}`, short: `TOP ${place} · ${up}` },
    { id: 'wreck', stat: 'autos', need: wreck, under: false, line: `Wreck ${wreck} auto${wreck > 1 ? 's' : ''}`, short: `WRECK ${wreck}` },
    { id: 'time', stat: 'time', need: time, under: true, line: `Finish under ${clock(time)}`, short: `UNDER ${clock(time)}` },
  ].map((g) => ({ ...g, text: `${g.line} on ${on}`, diff: d }));
}

/** Whether one goal is met by `stats` (a place or a time: a finish, at or under it). */
export function goalMet(g, stats) {
  const v = stats?.[g.stat] || 0;
  return g.under ? v > 0 && v <= g.need : v >= g.need;
}

/** Which of `goals` the race met (stats: RaceRewards.stats(position) + time): bits, goal i as 1 << i. */
export function starsMet(goals, stats) {
  let bits = 0;
  goals.forEach((g, i) => {
    if (goalMet(g, stats)) bits |= 1 << i;
  });
  return bits;
}

/**
 * How far along a goal is, for its bar (0..1) and the few words beside it: wrecks so far of
 * the three; the place for a win (8th: none of it, 1st: all); a time against the target.
 * stats null (the start of a race): nothing yet.
 */
export function goalProgress(g, stats, place = 0, field = 8) {
  if (!stats) return { k: 0, text: g.id === 'time' ? clock(g.need) : g.id === 'wreck' ? `0/${g.need}` : '' };
  // (a place: 8th none of it, the place asked for all of it)
  if (g.stat === 'place') return { k: place ? Math.min(1, Math.max(0, (field - place) / Math.max(1, field - g.need))) : 0, text: place ? `${place}${ORD[place] || 'TH'}` : '' };
  if (g.id === 'time') {
    const t = stats.time || 0;
    return { k: t ? Math.min(1, g.need / t) : 0, text: t ? clock(t) : clock(g.need) };
  }
  const n = stats[g.stat] || 0;
  return { k: Math.min(1, n / g.need), text: `${Math.min(n, g.need)}/${g.need}` };
}

/** How many stars in `bits` (any of the nine). */
export function starCount(bits) {
  let n = 0;
  for (let b = bits & 511; b; b &= b - 1) n++;
  return n;
}

/** One difficulty's three (bits 0..7, goal i as 1 << i) out of a track's nine. */
export function diffBits(bits, difficulty) {
  return (bits >> (3 * DIFFS.indexOf(diffOf(difficulty)))) & 7;
}

/** A difficulty's three (goal i as 1 << i) placed among a track's nine. */
export function toDiffBits(bits, difficulty) {
  return (bits & 7) << (3 * DIFFS.indexOf(diffOf(difficulty)));
}

/** Two saves' stars together (account/saveData.js): every star earned on either. */
export function mergeStars(a, b) {
  const out = {};
  for (const src of [a, b]) {
    if (!src || typeof src !== 'object' || Array.isArray(src)) continue;
    for (const [id, bits] of Object.entries(src)) {
      const n = Number(bits);
      if (Number.isInteger(n) && n > 0 && n < 512) out[id] = (out[id] || 0) | n;
    }
  }
  return out;
}

/** The save format of Profile.stars: 2, nine a track (before it, three, the Normal set's). */
export const STARS_V = 2;

/** A save's stars as nine a track: an older save's three are the Normal ones (the same goals). */
export function savedStars(save) {
  const raw = mergeStars(save?.stars, null);
  if (save?.starsV === STARS_V) return raw;
  return Object.fromEntries(Object.entries(raw).map(([id, b]) => [id, toDiffBits(b, 'normal')]));
}

/**
 * Best places (Profile.places), by track and difficulty: { cyber: { normal: 1, hard: 3 } } (a place saved before
 * there were three, a number, was on Normal).
 */
export function savedPlaces(raw) {
  const ok = (n) => Number.isInteger(n) && n >= 1 && n <= 99;
  const out = {};
  for (const [id, v] of Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})) {
    if (ok(v)) out[id] = { normal: v };
    else if (v && typeof v === 'object') {
      const p = {};
      for (const d of DIFFS) if (ok(v[d])) p[d] = v[d];
      if (Object.keys(p).length) out[id] = p;
    }
  }
  return out;
}

/** The goals as one line (★ met before, ☆ still to get): the screen readers' version of the start card. */
export function goalsLine(goals, bits = 0) {
  return goals.map((g, i) => `${bits & (1 << i) ? '★' : '☆'} ${g.text}`).join(', ');
}
