/**
 * What one race can honestly earn, award by award: the most the API pays a
 * race report, whatever the game says happened in the race. Built from
 * RaceRewards' own numbers, with room to spare, so an honest race is never
 * cut: only a report no real race could make is.
 *
 * A race runs in the player's browser, so its events (overtakes, drifts,
 * escapes) are the game's word. The API can't see them; it can make sure no
 * report pays more than a race of that length could, and that each race is
 * paid once (a ticket from its start: src/economy/settle.js, api/).
 */
import { REWARD } from '../progress/RaceRewards.js';
import { CHAIN } from '../race/StuntChain.js';

/** The most other autos in a race (an online room of 12; single player has 7 rivals). */
export const MAX_RIVALS = 11;
/** m/s: quicker than any auto, nitro included (its top is 64: progress/ranksData.js's floor speed). */
export const MAX_SPEED = 70;
/** The longest race the API pays for, in seconds (a 9-lap Manali race on Easy is well under). */
export const MAX_RACE_S = 1800;
/**
 * Coins a second of racing can earn on the way, all awards together (before
 * the difficulty multiplier). Honest races earn about 10 (2026-12-10's
 * measured 3-lap races) and a police-heavy Hard one about 22: room to spare.
 */
export const IN_RACE_RATE = 40;
/**
 * A race the API has no start for (offline, or its ticket was lost): it can't
 * tell how long it took, so it believes at most this long (s) and pays at
 * most this much on the way (× the multiplier).
 */
export const LOOSE_MAX_S = 600;
export const LOOSE_IN_RACE = 5000;
/** The highest police heat level (Police.js: 5 on Hard and online), with one to spare. */
const HEAT_MAX = 6;
/** The longest chain of overtakes inside the combo window (one pass of every rival), with room. */
const COMBO_MAX = MAX_RIVALS + 1;

/** The awards a race tally may hold (RaceRewards._award kinds and the canister count). */
export const RACE_KINDS = ['overtake', 'throttleKm', 'drift', 'air', 'perfectStart', 'bestLap', 'lapLeader', 'escape', 'wreck', 'copDown', 'nitro', 'gift', 'sack', 'chain'];

/**
 * The limits for one race. laps: the race's laps; mult: its difficulty
 * multiplier (RaceRewards.mult); seconds: how long it lasted; gifts: the gold
 * gifts on a lap of its track (layout.gifts.gold; 0 on every other). Each kind:
 * { count: the most times it can happen, points(n): the most n of them pay }.
 * Points are after the multiplier and rounded per award, as RaceRewards
 * keeps them: hence the + n.
 */
export function raceLimits({ laps, mult, seconds, gifts = 0 }) {
  const t = Math.max(0, Math.min(MAX_RACE_S, seconds));
  const lapsN = Math.max(1, Math.floor(laps) || 1);
  const each = (pts) => (n) => n * pts * mult + n;
  return {
    // each rival pays once a lap; a chained pass pays a combo on top
    overtake: {
      count: MAX_RIVALS * lapsN,
      points: (n) => {
        let sum = 0;
        for (let i = 1; i <= n; i++) sum += REWARD.overtake + REWARD.combo * (Math.min(i, COMBO_MAX) - 1);
        return sum * mult + n;
      },
    },
    throttleKm: { count: Math.floor((MAX_SPEED * t) / 1000) + 1, points: each(REWARD.throttleKm) },
    drift: { count: Math.floor(t / 0.5) + 1, points: each(150) }, // (RaceRewards' DRIFT_CAP a drift)
    air: { count: Math.floor(t / 0.55) + 1, points: (n) => (n * REWARD.air + REWARD.airPerSec * t) * mult + n },
    perfectStart: { count: 1, points: each(REWARD.perfectStart) },
    bestLap: { count: lapsN, points: each(REWARD.bestLap) },
    lapLeader: { count: lapsN, points: each(REWARD.lapLeader) },
    escape: { count: Math.floor(t / 10) + 1, points: each(REWARD.escape * (1 + HEAT_MAX)) },
    wreck: { count: Math.floor(t / 3) + 1, points: each(REWARD.wreck) },
    copDown: { count: Math.floor(t / 3) + 1, points: each(REWARD.copDown) },
    // (a chain ends CHAIN.window s after its last link, or at the finish)
    chain: { count: Math.floor(t / CHAIN.window) + 1, points: each(CHAIN.cap) },
    nitro: { count: Math.floor(t) + 1, points: () => 0 }, // (a canister pays nothing: the user's call)
    // (the Christmas event's Park Street only: `gifts` gold gifts a lap, layout.gifts.gold; the
    // sack once, on the last lap. Anywhere else none: a report claiming one is cut to nothing)
    gift: { count: gifts * lapsN, points: each(REWARD.gift) },
    sack: { count: gifts ? 1 : 0, points: each(REWARD.sack) },
  };
}

const whole = (v) => {
  const n = Math.floor(Number(v));
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
};

/**
 * A race's tally ({ kind: { count, points } }, RaceRewards.tally) held to the
 * limits. Returns { tally, flags }: flags name what was cut or dropped
 * (nothing, for an honest race).
 */
export function boundTally(raw, limits) {
  const tally = {};
  const flags = [];
  const given = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  for (const [kind, t] of Object.entries(given)) {
    const lim = Object.hasOwn(limits, kind) ? limits[kind] : null;
    if (!lim) {
      flags.push(`unknown:${String(kind).slice(0, 20)}`);
      continue;
    }
    let count = whole(t?.count);
    let points = whole(t?.points);
    if (count > lim.count) {
      flags.push(`${kind}:count`);
      count = lim.count;
    }
    const most = count ? Math.floor(lim.points(count)) : 0; // (nothing happened: nothing to pay)
    if (points > most) {
      flags.push(`${kind}:points`);
      points = most;
    }
    if (count || points) tally[kind] = { count, points };
  }
  return { tally, flags };
}

/**
 * Held to `most` coins all together (IN_RACE_RATE, LOOSE_IN_RACE): if the
 * tally comes to more, every award is cut by the same share. Returns
 * { tally, flags }.
 */
export function capTally(tally, most) {
  const total = Object.values(tally).reduce((s, t) => s + t.points, 0);
  if (total <= most) return { tally, flags: [] };
  const share = Math.max(0, most) / total;
  return { tally: Object.fromEntries(Object.entries(tally).map(([k, t]) => [k, { count: t.count, points: Math.floor(t.points * share) }])), flags: ['race:total'] };
}
