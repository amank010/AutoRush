/**
 * A race, banked: what Game._showResults and _showRewards do to the profile
 * and the daily challenges at the end of a race, in the same order, without
 * the screen. The API runs it to decide what a race pays; the game runs the
 * very same code to show it at once, so the two agree for every honest race.
 *
 * The report is the game's account of the race (readReport checks its shape);
 * what it may claim is held to src/economy/limits.js. Everything else (the
 * place's pay, the streak, the daily challenges, new stars, the cup and the
 * track of the week) is worked out here from the player's own progress.
 */
import { RaceRewards, DIFFICULTY_MULT } from '../progress/RaceRewards.js';
import { STARS_ON, STAR_PAY, starGoals, starsMet, DIFFS } from '../progress/stars.js';
import { STARTER_RACES } from '../progress/starter.js';
import { weekTrack, weekNumber } from '../progress/comeback.js';
import { lapFloorMs, LAP_METRES } from '../progress/ranksData.js';
import { CUP_BONUS, CUP_MIN } from '../race/Cup.js';
import { DOOMSDAY, doomsdayPay } from '../race/doomsday.js';
import { TRACKS } from '../track/layouts/index.js';
import { MAX_RIVALS, MAX_RACE_S, IN_RACE_RATE, LOOSE_MAX_S, LOOSE_IN_RACE, raceLimits, boundTally, capTally } from './limits.js';

export const OUTCOMES = ['finish', 'busted', 'wrecked', 'timeUp'];
/** The most laps a race can be set to (core/settingsData.js offers fewer). */
export const MAX_LAPS = 10;
/** The biggest police fine: Hard's 800 a heat level, at level 6 (one to spare). */
export const MAX_FINE = 800 * 6;
/** A won Doomsday fight pays at most once in this long (ms): a rematch can't be farmed. */
export const BOSS_PAY_GAP_MS = 90_000;
/** A finish quicker than this share of the track's floor (laps × the fastest lap) wasn't a race. */
const FLOOR_SHARE = 0.8;

const trackById = new Map(TRACKS.map((t) => [t.id, t]));
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const whole = (v, max) => {
  const n = Math.floor(Number(v));
  return Number.isSafeInteger(n) && n > 0 ? Math.min(n, max) : 0;
};

/** The most laps a race of `laps` laps on `track` can pay as (RaceRewards' laps: a sprint pays one for every 2 km). */
function payLapsMax(track, laps) {
  const metres = LAP_METRES[track] ?? 6000;
  return Math.max(laps, Math.ceil((metres * laps) / 2000));
}

/**
 * The game's race report, checked and tidied: null if it can't be a race.
 *
 *   { track, laps, payLaps, difficulty, online, starter, first,
 *     outcome: 'finish' | 'busted' | 'wrecked' | 'timeUp', position, seconds, fine,
 *     tally: RaceRewards.tally as { kind: { count, points } },
 *     stats: RaceRewards.stats(position),
 *     cup: { position, points } when the race ended a cup, or null,
 *     boss: { won } on the Doomsday fight, or null }
 */
export function readReport(raw) {
  if (!isObject(raw)) return null;
  const track = trackById.get(raw.track);
  const laps = whole(raw.laps, MAX_LAPS);
  if (!track || !laps || !DIFFS.includes(raw.difficulty) || !OUTCOMES.includes(raw.outcome)) return null;
  const position = whole(raw.position, MAX_RIVALS + 1);
  if (!position) return null;
  const online = raw.online === true;
  if (raw.outcome === 'timeUp' && !online) return null; // (only an online race is called by the clock)
  const seconds = Number(raw.seconds);
  const boss = isObject(raw.boss) && track.id === DOOMSDAY.track && !online ? { won: raw.boss.won === true } : null;
  const cup = isObject(raw.cup) && !online && !boss ? { position: whole(raw.cup.position, CUP_BONUS.length), points: whole(raw.cup.points, Number.MAX_SAFE_INTEGER) } : null;
  return {
    track: track.id,
    event: !!track.event,
    laps,
    payLaps: Math.max(1, whole(raw.payLaps, payLapsMax(track.id, laps)) || laps),
    difficulty: raw.difficulty,
    online,
    starter: raw.starter === true,
    first: raw.first === true,
    outcome: raw.outcome,
    position,
    seconds: Number.isFinite(seconds) ? Math.min(MAX_RACE_S, Math.max(0, seconds)) : 0,
    fine: whole(raw.fine, MAX_FINE),
    tally: isObject(raw.tally) ? raw.tally : {},
    stats: isObject(raw.stats) ? raw.stats : {},
    cup: cup?.position ? cup : null,
    boss,
  };
}

/** The daily challenges' and the stars' race stats, from the bounded tally and what else the report claims, held to the race's length. */
function boundStats(raw, tally, { position, seconds }) {
  const n = (k) => tally[k]?.count || 0;
  const overtake = n('overtake');
  const takedown = whole(raw.takedown, Math.floor(seconds / 2) + 1);
  return {
    overtake,
    nitro: n('nitro'),
    throttleKm: n('throttleKm'),
    lapLeader: n('lapLeader'),
    perfectStart: n('perfectStart'),
    wreck: n('wreck'),
    takedown,
    autos: whole(raw.autos, takedown),
    triple: whole(raw.triple, Math.floor(overtake / 3)),
    driftM: whole(raw.driftM, Math.floor(70 * seconds)),
    finish: 1,
    place: position,
    podium: +(position <= 3),
    win: +(position === 1),
    clean: +(raw.clean === 1 || raw.clean === true),
  };
}

/**
 * Bank one race into `profile` (progress/Profile.js) and `challenges`
 * (progress/Challenges.js); `meta` is the API's own record for the checks
 * below (src/economy/apply.js keeps it with the wallet).
 *
 * ctx: { now (ms), seconds: how long the race took by the API's clock (from
 * its ticket; omitted: the report's own time), loose: the API has no start
 * for it (limits.js LOOSE_*), eventOpen: the Doomsday fight is on }. Returns { ok, sum (as RaceRewards gives it), taken (the fine),
 * streak, chal, stars, flags } or { ok: false, reason }.
 */
export function settleRace({ profile, challenges, meta }, report, ctx = {}) {
  const r = report;
  const now = ctx.now ?? Date.now();
  const seconds = Math.min(ctx.loose ? LOOSE_MAX_S : MAX_RACE_S, Math.max(0, ctx.seconds ?? r.seconds));
  const busted = r.outcome === 'busted';
  const wrecked = r.outcome === 'wrecked';
  const timeUp = r.outcome === 'timeUp';
  const out = busted || wrecked;
  const flags = [];

  // a finish quicker than the track allows wasn't a race
  const floor = lapFloorMs(r.track);
  if (r.outcome === 'finish' && floor && seconds * 1000 < r.laps * floor * FLOOR_SHARE) return { ok: false, reason: 'too_fast' };

  // who the player is decides some of the pay: never the report's word
  const starter = r.starter && !r.online && profile.races < STARTER_RACES;
  const first = r.first && !r.online && profile.races === 0; // (Game: a player's very first race)
  if (r.starter && !starter) flags.push('starter');
  const mult = starter ? 1 : DIFFICULTY_MULT[r.difficulty] ?? 1;
  const bounded = boundTally(r.tally, raceLimits({ laps: r.laps, mult, seconds, gifts: trackById.get(r.track)?.gifts?.gold || 0 }));
  const most = Math.min(IN_RACE_RATE * seconds, ctx.loose ? LOOSE_IN_RACE : Infinity) * mult + Object.keys(bounded.tally).length;
  const { tally, flags: capped } = capTally(bounded.tally, Math.floor(most));
  flags.push(...bounded.flags, ...capped);
  const stats = boundStats(r.stats, tally, { position: r.position, seconds });

  const rr = new RaceRewards({ laps: r.payLaps, difficulty: r.difficulty, starter });
  for (const [kind, t] of Object.entries(tally)) {
    rr.tally.set(kind, { ...t });
    rr.total += t.points;
  }
  rr.scratched = !stats.clean;

  // ---- Game._showResults: the fine, the cup, the best place
  const taken = busted ? profile.fine(r.online || starter ? 0 : r.fine) : 0;
  let cup = null;
  // (an event's track, the Christmas event's Park Street: no cup, Game._showResults)
  if (!r.online && !r.boss && !r.event && !out) {
    meta.cupRaces = (meta.cupRaces || 0) + 1;
    meta.cupLaps = Math.max(meta.cupLaps || 0, r.laps);
    if (r.cup) {
      // a cup is CUP_MIN races or more; its bonus as Cup.bonus works it out, at the most laps raced in it
      const most = Math.round(CUP_BONUS[r.cup.position - 1] * (0.25 + meta.cupLaps * 0.25));
      if (meta.cupRaces < CUP_MIN) flags.push('cup:early');
      else {
        if (r.cup.points > most) flags.push('cup:points');
        cup = { position: r.cup.position, points: Math.min(r.cup.points, most) };
        profile.recordCup(cup.position);
      }
      meta.cupRaces = 0;
      meta.cupLaps = 0;
    }
    profile.recordPlace(r.track, r.position, r.difficulty);
  }

  // ---- Doomsday (Game._showBossResults): his auto for the first win, then coins
  let bossPay = 0;
  let firstWin = false;
  if (r.boss?.won) {
    if (!ctx.eventOpen) flags.push('boss:closed');
    else if (now - (meta.bossAt || 0) < BOSS_PAY_GAP_MS) flags.push('boss:soon');
    else {
      firstWin = profile.award(DOOMSDAY.reward, now);
      bossPay = doomsdayPay(true, firstWin);
      meta.bossAt = now;
    }
  }

  // ---- Game._showRewards
  const streak = profile.recordRace(r.position);
  const chal = busted || wrecked || timeUp ? { done: [], sweep: 0, total: 0, fresh: [] } : challenges.record({ ...stats, cup: cup ? 1 : 0 });
  let stars = null;
  if (STARS_ON && !busted && !wrecked && !timeUp && !r.online && !r.event) {
    const goals = starGoals(r.track, r.laps, r.difficulty);
    const time = floor ? Math.max(r.seconds, (r.laps * floor) / 1000) : r.seconds; // (no quicker than the track allows)
    const met = starsMet(goals, { ...stats, time });
    const fresh = profile.addStars(r.track, met, r.difficulty);
    stars = { goals, met, fresh, diff: r.difficulty, points: fresh * (STAR_PAY[r.difficulty] ?? STAR_PAY.normal) };
  }
  let sum;
  if (r.boss) {
    // (Game._bossSum: a loss pays nothing at all, not even what was earned on the way)
    const base = rr.wreckedOut(null, '');
    sum = { ...base, total: bossPay ? base.total + bossPay : 0, event: true };
  } else if (busted) sum = rr.busted(taken, cup);
  else if (out || timeUp) sum = rr.wreckedOut(cup, timeUp ? 'Out of time — no finishing bonus' : undefined);
  else {
    const owned = TRACKS.filter((t) => profile.ownsTrack(t.id)).map((t) => t.id);
    const week = !r.online && !starter && r.track === weekTrack(owned, weekNumber(now));
    sum = rr.finish(r.position, streak, { challenges: chal, cup, first, stars, week });
  }
  profile.add(sum.total);
  return { ok: true, sum, taken, streak, chal, stars, firstWin, flags };
}
