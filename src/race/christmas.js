/**
 * Jingle Rush: the Christmas event (the user's picks, 21 Dec 2026, from the proposal
 * claude.ai/artifact/T35ZYZPDQjLHorUNRSTvEr). On the home from the end of Doomsday (00:00 on
 * 23 Dec, India's time) counting down; open from 00:00 on 24 Dec to the end of 3 Jan; then gone
 * by itself, Park Street with it until next Christmas (the user's pick: "put it away").
 *
 *  - Park Street, Kolkata, at night (track/layouts/parkStreet.js, world/parkStreet.js): a real
 *    2.86 km lap under its Christmas lights, off the home's city list as Doom City is.
 *  - Gifts where the cans, weapons and repair kits stand (race/gifts.js): blue nitro, red a
 *    weapon, green a repair, gold points at every second station; Santa's sack on the last lap.
 *  - Midnight: when the leader starts the last lap the clock strikes twelve, bells ring, a
 *    rooster crows and it snows till the flag.
 *  - Three autos to win and keep (vehicles/xmasKits.js), each for a goal (xmasGoals below):
 *    Barasingha for two finishes there, Taara for gifts opened on three days, Christmas Baba
 *    for a win on Normal or above. Kept for good, online too with the API's pass
 *    (progress/prizes.js, the race server's PRIZE_LIVERIES).
 *
 * The clock is core/eventClock.js's (the server's). To take the event out for good: this file,
 * ui/christmas.js (and .css), track/layouts/parkStreet.js, world/parkStreet.js, race/gifts.js
 * and their hooks (grep "christmas", "gifts", "xmas"); keep the three liveries, xmasKits.js and
 * their prize rows: the won autos stay.
 */
import { eventNow, clockHeard, istDay } from '../core/eventClock.js';

const DAY = 86_400_000;

export const CHRISTMAS = {
  id: 'christmas',
  name: 'JINGLE RUSH',
  track: 'parkstreet',
  // (midnight in India: shown from Doomsday's end with a countdown, open on the 24th, the 3rd its last day)
  shows: Date.UTC(2026, 11, 22, 18, 30), // 00:00 IST, 23 Dec
  opens: Date.UTC(2026, 11, 23, 18, 30), // 00:00 IST, 24 Dec
  ends: Date.UTC(2027, 0, 3, 18, 30), // 00:00 IST, 4 Jan: the 3rd its last day
  dates: { opens: '24 Dec', span: '24 Dec – 3 Jan' },
  // laps: three unless the player's setup asks for more (the proposal)
  minLaps: 3,
  // the three prizes, in the order the sheet lists them
  autos: [
    { id: 'barasingha', name: 'Barasingha', goal: { kind: 'finishes', need: 2 }, text: 'Finish 2 races on Park Street' },
    { id: 'taara', name: 'Taara', goal: { kind: 'giftDays', need: 3 }, text: 'Open gifts on 3 different days' },
    { id: 'christmas-baba', name: 'Christmas Baba', goal: { kind: 'win', diffs: ['normal', 'hard'] }, text: 'Win on Park Street, Normal or above' },
  ],
};

/** The game on the dev server (npm run dev): the event open whatever the date, to try it. */
const DEV = !!import.meta.env?.DEV;

/** Where the event is at `now`: 'before' (not on the home yet), 'soon' (counting down), 'live', or 'over'. */
export function christmasPhase(now = eventNow()) {
  return now < CHRISTMAS.shows ? 'before' : now < CHRISTMAS.opens ? 'soon' : now < CHRISTMAS.ends ? 'live' : 'over';
}

/**
 * Whether its race can start: live, and on every build players get by a server's clock heard
 * this visit (a phone's clock set forward opens nothing). The dev server: always, unless
 * `?event=soon` asks for the countdown as players see it.
 */
export function christmasOpen(now = eventNow(), params = null, dev = DEV, sure = clockHeard()) {
  if (dev && params?.get?.('event') !== 'soon') return true;
  return christmasPhase(now) === 'live' && sure;
}

/** Whether the home shows its card: counting down or live (the dev server: any time, with `?event=christmas`). */
export function christmasShown(now = eventNow(), params = null, dev = DEV) {
  const ph = christmasPhase(now);
  return ph === 'soon' || ph === 'live' || (dev && params?.get?.('event') === 'christmas');
}

/** Till it opens, short and rounded up to the minute: '1D 4H', '11H 20M', '20M'. */
export function christmasCountdown(now = eventNow()) {
  const min = Math.max(0, Math.ceil((CHRISTMAS.opens - now) / 60000));
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  return d ? `${d}D ${h}H` : h ? `${h}H ${min % 60}M` : `${min}M`;
}

/** Days left, rounded up (the card's "days left"). */
export const christmasDaysLeft = (now = eventNow()) => Math.max(0, Math.ceil((CHRISTMAS.ends - now) / DAY));

/** The race's laps: three, or more if the player's setup has more. */
export const christmasLaps = (setLaps) => Math.max(CHRISTMAS.minLaps, Math.floor(setLaps) || CHRISTMAS.minLaps);

/**
 * The three laps of a three-lap race named after Dickens' three spirits (1843: public domain),
 * the last at midnight; a longer race's in-between laps keep their numbers. Lap n of `laps`
 * (1-based) → its name, or null.
 */
export function lapName(n, laps) {
  if (laps < 3) return null;
  if (n === 1) return 'CHRISTMAS PAST';
  if (n === laps) return 'CHRISTMAS YET TO COME';
  if (n === 2 && laps === 3) return 'CHRISTMAS PRESENT';
  return null;
}

// ------------------------------------------------------------- the goals (the three autos)

/** A save's event progress, checked: { finishes, days: ['YYYY-MM-DD'…], won: { id: true } }. */
export function cleanGoals(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const finishes = Number.isSafeInteger(o.finishes) && o.finishes > 0 ? Math.min(o.finishes, 9999) : 0;
  const days = Array.isArray(o.days) ? [...new Set(o.days.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort().slice(-40) : [];
  const won = {};
  for (const a of CHRISTMAS.autos) if (o.won?.[a.id]) won[a.id] = true;
  return { finishes, days, won };
}

/** An auto's progress: { have, need, done } (a win's: 0 or 1 of 1). */
export function goalProgress(auto, goals) {
  const g = auto.goal;
  if (g.kind === 'finishes') return { have: Math.min(goals.finishes, g.need), need: g.need, done: goals.finishes >= g.need };
  if (g.kind === 'giftDays') return { have: Math.min(goals.days.length, g.need), need: g.need, done: goals.days.length >= g.need };
  const won = !!goals.won[auto.id];
  return { have: won ? 1 : 0, need: 1, done: won };
}

/**
 * A gift opened on Park Street at `now`: the day counts towards Taara (India's day). Returns
 * the new goals and whether the day was new.
 */
export function recordGift(goals, now = eventNow()) {
  const day = istDay(now);
  if (goals.days.includes(day)) return { goals, fresh: false };
  return { goals: { ...goals, days: [...goals.days, day].sort() }, fresh: true };
}

/**
 * A race on Park Street ended: finished (any place) counts towards Barasingha; first on
 * Normal or Hard wins Christmas Baba. Returns the new goals and the ids of autos whose goal
 * this race completed (each once: `won` remembers).
 */
export function recordRace(goals, { finished, position, difficulty }) {
  const next = { ...goals, won: { ...goals.won } };
  if (finished) next.finishes = goals.finishes + 1;
  if (finished && position === 1 && CHRISTMAS.autos[2].goal.diffs.includes(difficulty)) next.won['christmas-baba'] = true;
  return { goals: next, done: newlyDone(goals, next) };
}

/** The autos whose goal is met in `after` but wasn't in `before`. */
export function newlyDone(before, after) {
  return CHRISTMAS.autos.filter((a) => !goalProgress(a, before).done && goalProgress(a, after).done).map((a) => a.id);
}

/** The ids of the autos whose goal `goals` has met. */
export const goalsMet = (goals) => CHRISTMAS.autos.filter((a) => goalProgress(a, goals).done).map((a) => a.id);

// ------------------------------------------------------------- gifts and the sack

/**
 * What the gold gifts and the sack pay, before the difficulty's multiplier (RaceRewards'
 * REWARD gift and sack): fixed, so a race report carries how many were opened, never an
 * amount (the server's rules: economy/limits.js caps the counts).
 */
export const GIFT_PAY = { gift: 150, sack: 500 };

/** Where Santa's sack stands: the player's last lap only, this far round from the start (m): just round the turn at Allen Park. */
export const SACK_AT = 'allen';
