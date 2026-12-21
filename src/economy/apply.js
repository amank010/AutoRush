/**
 * Every change to a player's coins and what they own, as one named action:
 * an "op". Ops are the only way a wallet changes. The API applies them to the
 * wallet it keeps (it decides); the game applies the same ops to its own copy
 * the moment the player acts (it predicts), then takes the API's copy as the
 * truth. Both run this file over progress/Profile.js and Challenges.js, so
 * prices and payouts can never differ between them.
 *
 * An op never carries an amount: { kind, args } names what the player did
 * ("buy track nh48", "a race finished like this"), and the rules work out
 * what it costs or pays.
 *
 * A wallet's state is three plain objects, as saved:
 *   profile:    Profile's save (coins, autos, cities, tracks, upgrades…)
 *   challenges: Challenges' save (today's daily challenges)
 *   meta:       what the checks remember (the free box's seed, the cup's
 *               races so far, the last paid Doomsday win)
 */
import { Profile } from '../progress/Profile.js';
import { Challenges } from '../progress/Challenges.js';
import { isNick } from '../progress/nick.js';
import { PASS } from '../progress/prizes.js';
import { readReport, settleRace } from './settle.js';
import { roll } from './dice.js';
import { quietly } from './bus.js';

/** What a game may ask for. */
export const PLAYER_OPS = ['buy.auto', 'buy.city', 'buy.track', 'upgrade', 'daily', 'box', 'book', 'n2o', 'nick', 'seen', 'pass', 'prizeFight', 'race'];
/** What only the API does by itself (never taken from a request). */
export const API_OPS = ['bonus'];

const clone = (v) => (v == null ? null : structuredClone(v));
const str = (v) => (typeof v === 'string' ? v.slice(0, 64) : '');

/**
 * The wallet's state as live objects. today: the player's calendar day
 * (Profile.dayNumber). Returns { profile, challenges, meta, state() }:
 * state() gives the plain objects back after changes.
 */
export function openWallet(state, { today }) {
  return quietly(() => openQuietly(state, today));
}

function openQuietly(state, today) {
  const saved = { profile: clone(state?.profile), challenges: clone(state?.challenges) };
  const store = (key, value) => {
    if (value === undefined) return clone(saved[key] ?? null);
    saved[key] = clone(value);
    return value;
  };
  const profile = new Profile(store); // (tidies the save as the game does on load)
  const challenges = new Challenges(store, () => today);
  const meta = clone(state?.meta) || {};
  return { profile, challenges, meta, state: () => ({ profile: clone(saved.profile), challenges: clone(saved.challenges), meta: clone(meta) }) };
}

/** A fresh seed for the free box (any 32-bit number). */
export const newSeed = () => (Math.random() * 2 ** 32) >>> 0;

/** The free box's dice: from the wallet's seed, moving it on with every roll (so the game can tell what its box holds, as the API will: dice.js). */
const boxDice = (meta) => () => roll(meta);

/**
 * Apply one op. ctx: { now (ms), today (the player's day number),
 * raceSeconds (how long the race took by the API's clock, if it knows),
 * loose (a race the API has no start for: src/economy/limits.js),
 * eventOpen (the Doomsday fight is on), passOk(pass) (a prize pass is
 * genuine), api (true: API_OPS allowed), bonus (coins the bonus op adds) }.
 *
 * Returns { state, result, delta, balance }: the state after it, the op's
 * answer ({ ok, … }), the coins it changed by and the coins after it. An op
 * that can't happen (too few coins, already claimed) answers ok: false and
 * changes nothing.
 */
export function applyOp(state, op, ctx) {
  return quietly(() => {
    const w = openWallet(state, ctx);
    const before = w.profile.points;
    const result = run(w, op, ctx);
    return { state: w.state(), result, delta: w.profile.points - before, balance: w.profile.points };
  });
}

function run({ profile, challenges, meta }, op, ctx) {
  const kind = op?.kind;
  const a = op?.args && typeof op.args === 'object' ? op.args : {};
  if (!PLAYER_OPS.includes(kind) && !(ctx.api && API_OPS.includes(kind))) return { ok: false, reason: 'unknown_op' };
  switch (kind) {
    case 'buy.auto':
      return { ok: profile.unlock(str(a.id)) };
    case 'buy.city':
      return { ok: profile.unlockCity(str(a.id)) };
    case 'buy.track':
      return { ok: profile.unlockTrack(str(a.id)) };
    case 'upgrade':
      return { ok: profile.upgrade(str(a.auto), str(a.key)) };
    case 'daily': {
      const got = profile.claimDaily(ctx.today);
      return got ? { ok: true, got } : { ok: false };
    }
    case 'box': {
      if (!Number.isSafeInteger(meta.boxSeed)) meta.boxSeed = newSeed();
      const got = profile.openBox(ctx.now, boxDice(meta));
      return got ? { ok: true, got } : { ok: false };
    }
    case 'book': {
      const step = profile.claimBook(Math.floor(Number(a.i)));
      return step ? { ok: true, got: step } : { ok: false };
    }
    case 'n2o':
      return { ok: profile.takeN2oStart() };
    case 'nick': {
      // (made once from the device's id: Game._nick; never changed after)
      if (profile.nick || !isNick(a.nick)) return { ok: false };
      profile.nick = a.nick;
      profile.save();
      return { ok: true };
    }
    case 'seen':
      challenges.markSeen();
      return { ok: true };
    case 'pass': {
      // an event prize's pass (net/prizes.js): only one the API itself signed
      const pass = typeof a.pass === 'string' ? a.pass.slice(0, 200) : '';
      if (!PASS.test(pass) || !ctx.passOk?.(pass)) return { ok: false };
      return { ok: profile.setPass(str(a.id), pass, Number(a.at)) };
    }
    case 'prizeFight':
      profile.prizeFight(str(a.id), { ms: Number(a.ms), diff: str(a.diff) });
      return { ok: true };
    case 'race': {
      const report = readReport(a.report);
      if (!report) return { ok: false, reason: 'bad_report' };
      return settleRace({ profile, challenges, meta }, report, { now: ctx.now, seconds: ctx.raceSeconds, loose: ctx.loose, eventOpen: ctx.eventOpen });
    }
    case 'bonus': {
      const n = Math.floor(Number(ctx.bonus));
      if (!(n > 0)) return { ok: false };
      profile.add(n);
      return { ok: true, got: { points: n } };
    }
  }
  return { ok: false, reason: 'unknown_op' };
}
