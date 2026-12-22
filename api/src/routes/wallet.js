/**
 * The player's wallet (src/economy/): their coins and everything they own,
 * kept here as the truth. The game never says how many coins there are: it
 * asks for each change as an op ("buy track nh48", "a race finished like
 * this", "open the free box") and the API applies it by the game's own rules
 * (src/economy/apply.js), on its own copy. Only while ECONOMY (config.js) is
 * 'shadow' or 'on': 'off', these addresses don't exist.
 *
 *   POST /api/wallet/guest  { profile?, challenges? }  →  201 { token, wallet }
 *        A device that never signed in gets a wallet of its own and the token
 *        for it, starting from the progress already on the device (the
 *        one-time move: up to ECONOMY_IMPORT_UNTIL, its coins held to what that
 *        many races could have earned).
 *   GET  /api/wallet  →  { wallet }
 *        Signed in, the first time: made from the account's cloud save.
 *   POST /api/wallet/race  { track }  →  { ticket }
 *        A race starting. Its ticket goes back with the race's op: the API's
 *        own clock for how long the race took, and the race paid once.
 *   POST /api/wallet/ops  { day, ops: [{ id, kind, args, day?, expect? }] }  →  { wallet, results, crew? }
 *        The ops in order, each once: an op id seen before gets its first
 *        answer again (`again`). day: the game's calendar day (Profile's
 *        dayNumber), the op's own or else the request's; expect: { coins }
 *        the game counted after it (a difference is noted in the ledger as drift).
 *   POST /api/wallet/join  { guest }  →  { wallet, joined }
 *        Signed in: this device's guest wallet joins the account, as a guest's
 *        progress joins it today (account/saveData.js mergeSaves).
 *
 * wallet: { rev, mode, profile, challenges, box } (box: the free box's seed, so the
 * game can show what the box holds as the API will roll it).
 * Authorization: Bearer <a session token> (signed in) or <a guest token>.
 * 409 merged: a guest token whose wallet joined an account (sign in).
 */
import { HttpError, isPlainObject, json, readJson } from '../http.js';
import { database } from '../db/index.js';
import { verifySession } from '../auth/session.js';
import { signGuest, verifyGuest } from '../auth/guest.js';
import { isLocalHost } from '../auth/google.js';
import * as players from '../db/players.js';
import * as saves from '../db/saves.js';
import * as wallets from '../db/wallets.js';
import * as crews from '../db/crews.js';
import { makePass } from './prizes.js';
import { applyOp, openWallet, newSeed } from '../../../src/economy/apply.js';
import { mergeSaves } from '../../../src/account/saveData.js';
import { CUP_MIN } from '../../../src/race/Cup.js';
import { DOOMSDAY } from '../../../src/race/doomsday.js';
import { prizeById, claimOpen, PASS } from '../../../src/progress/prizes.js';
import { TRACKS } from '../../../src/track/layouts/index.js';
import { LIVERIES } from '../../../src/vehicles/liveries.js';
import { goalTarget, RACE_POINTS_CAP } from '../../../src/progress/crewRules.js';
import { isNick, makeNick } from '../../../src/progress/nick.js';
import { weekNumber } from '../../../src/progress/comeback.js';

/** The most ops one request may carry (a game catching up after a while offline sends them in turns). */
export const MAX_OPS = 20;
/** A request's body: twenty race reports fit easily. */
const MAX_BODY = 96 * 1024;
const OP_ID = /^[A-Za-z0-9_-]{8,64}$/;
/** Races paid without a ticket (the start never reached the API: offline, or a dropped request), a day. */
export const LOOSE_PER_DAY = 10;
/**
 * The most coins a device's progress brings into its new wallet (importState): what its races
 * could have paid (IMPORT_PER_RACE each, about a long Hard race with everything; on 21 Dec the
 * top honest players held 700-2,100 coins a race, having spent the rest), never more than it ever
 * earned (spending takes from the coins, never from `earned`; IMPORT_EARNED_SLACK for a save from
 * before the game counted it, 26 Oct), and IMPORT_MAX_COINS at most (far above any honest
 * balance: the top one was 979,308 on 21 Dec).
 */
export const IMPORT_MAX_COINS = 5_000_000;
export const IMPORT_PER_RACE = 6_000;
export const IMPORT_EARNED_SLACK = 50_000;
const IMPORT_BASE = 5_000; // (gifts, boxes and the book, before any race)
const TIMEZONE = 'Asia/Kolkata'; // (where most players are: when Cloudflare can't tell)
const trackIds = new Set(TRACKS.map((t) => t.id));

function enabled(config) {
  if (config.economy === 'off') throw new HttpError(404, 'not_found', 'There is no such API address.');
}

/** Now, by the API's clock (TEST_NOW stands in for it only for a request to this machine: local tests). */
export const nowOf = ({ config, url }) => (config.testNow != null && isLocalHost(url.hostname) ? config.testNow : Date.now());

/** The player's calendar day as a day number (Profile's dayNumber), in the time zone Cloudflare places them in. */
export function localDay(request, now) {
  let tz = String(request.cf?.timezone || TIMEZONE);
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    tz = TIMEZONE;
    parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  }
  const [y, m, d] = parts.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

/**
 * The day the wallet's ops count on: the game's, if it is within a day of
 * where Cloudflare places the player (time zones, a clock a little out), else
 * that; and never before a day the wallet has counted on already (a clock put
 * back can't bring back a daily gift or today's challenges).
 */
function dayFor(request, now, state, given) {
  const near = localDay(request, now);
  const day = Number.isSafeInteger(given) && Math.abs(given - near) <= 1 ? given : near;
  const seen = [state.meta?.day, state.challenges?.day, state.profile?.dailyDay].filter(Number.isSafeInteger);
  return Math.max(day, ...seen);
}

/** Who owns the wallet this request is about: { id, player? }. */
async function ownerOf(request, { config }, db) {
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') || '')?.[1];
  if (token) {
    const session = await verifySession(token, config.sessionSecret);
    if (session) {
      const player = await players.byId(db, session.playerId);
      if (player && player.tokenGen === session.gen) return { id: `p:${player.id}`, player };
    } else {
      const guest = await verifyGuest(token, config.sessionSecret);
      if (guest) return { id: `g:${guest}` };
    }
  }
  throw new HttpError(401, 'no_wallet', 'Sign in again, or start again as a guest.');
}

/**
 * A wallet's state from progress made before the API kept it (a device's, or
 * an account's cloud save): tidied by the game's own rules, its coins held to
 * what that many races could have earned. { state, flags }
 */
export function importState(profile, challenges, today) {
  const w = openWallet({ profile: isPlainObject(profile) ? profile : null, challenges: isPlainObject(challenges) ? challenges : null }, { today });
  const flags = [];
  const most = Math.min(IMPORT_MAX_COINS, IMPORT_BASE + w.profile.races * IMPORT_PER_RACE, w.profile.earned + IMPORT_EARNED_SLACK);
  if (w.profile.points > most) {
    flags.push(`import:coins:${w.profile.points}`);
    w.profile.points = most;
    w.profile.save();
  }
  // (the free box's dice; a cup under way when the move came: its bonus still pays)
  Object.assign(w.meta, { boxSeed: newSeed(), cupRaces: CUP_MIN, day: today });
  return { state: w.state(), flags };
}

const importOp = (state, flags) => ({ id: 'import', kind: 'import', delta: state.profile.points, balance: state.profile.points, result: {}, flags });

/** The owner's wallet; a signed-in player's is made from their cloud save the first time. */
async function walletOf(db, owner, request, now) {
  let wallet = await wallets.get(db, owner.id);
  if (!wallet && owner.player) {
    const save = await saves.get(db, owner.player.id);
    const { state, flags } = importState(save?.data?.profile, save?.data?.challenges, localDay(request, now));
    await wallets.create(db, owner.id, state, importOp(state, flags), now);
    wallet = await wallets.get(db, owner.id);
  }
  if (!wallet) throw new HttpError(401, 'no_wallet', 'Start again as a guest.');
  if (wallet.mergedInto) throw new HttpError(409, 'merged', 'This progress is in your account now: sign in.');
  return wallet;
}

/**
 * A signed-in player's wallet, made from their cloud save as it stands if
 * they have none yet: what routes/save.js calls before a save stops carrying
 * the coins (ECONOMY on), so nothing in it is lost.
 */
export const playerWallet = (db, player, request, now = Date.now()) => walletOf(db, { id: `p:${player.id}`, player }, request, now);

const liveryIds = LIVERIES.map((lv) => lv.id);
/** The autos a profile owns, by id (the free ones, prizes won and bought ones). */
const autosOf = (profile) => liveryIds.filter((id) => profile?.owned?.includes?.(id));

/** A player's whole game as their crew shows it (db/crews.js), from their wallet: { nick, auto, races, wins, earned, autos }. auto: the one they last raced, if they own it. */
export function wholeGame(wallet, player, auto = 'classic') {
  const p = wallet?.state?.profile;
  const n = (k) => (Number.isSafeInteger(p?.[k]) && p[k] > 0 ? p[k] : 0);
  const autos = autosOf(p);
  return { nick: isNick(p?.nick) ? p.nick : makeNick(player.id), auto: autos.includes(auto) ? auto : 'classic', races: n('races'), wins: n('wins'), earned: n('earned'), autos: autos.length };
}

/**
 * What the ops just written to a player's wallet mean for their crew: the
 * races settled (coins raced for, held to RACE_POINTS_CAP each; only a race
 * finished counts as one) and the autos got. Never spoils the wallet's own
 * answer. Returns the crew's week after a race ({ name, races, target, done }), else null.
 */
async function tellCrew(db, player, { before, state, raced, now }) {
  const had = new Set(autosOf(before.profile));
  const got = autosOf(state.profile).filter((id) => !had.has(id));
  if (!raced.length && !got.length) return null;
  try {
    const finished = raced.filter((r) => r.finish);
    const done = { settled: raced.length, races: finished.length, wins: finished.filter((r) => r.win).length, points: raced.reduce((n, r) => n + r.points, 0) };
    const auto = raced.at(-1)?.auto;
    const whole = wholeGame({ state }, player, auto);
    if (whole.auto !== auto) whole.auto = null; // (not told, or not theirs: the last one stays)
    const after = await crews.raced(db, player.id, { done, whole, got, week: weekNumber(now), now });
    const crew = after && done.races ? await crews.byId(db, after.crewId) : null;
    return crew && { name: crew.name, races: after.week.races, target: goalTarget(crew.size), done: !!after.week.goalAt };
  } catch (err) {
    console.error('[api] a race for the crew:', err);
    return null;
  }
}

/** What the admin page reads of a profile: its coins, all it ever earned, its races (a number each; 0 if not one). */
const tally = (profile) => Object.fromEntries(['points', 'earned', 'races'].map((k) => [k, Number.isSafeInteger(profile?.[k]) ? profile[k] : 0]));

/**
 * The admin's reset (routes/admin.js) of a signed-in player caught editing their progress:
 * 'coins' sets their coins and all they ever earned to 0 (what they unlocked stays), 'all' puts
 * their whole progress back to a new player's. Done to their wallet (made now if they have none
 * yet, so the move to wallets can't bring the old coins back) and to their cloud save. Where the
 * game still keeps its own coins (ECONOMY off or shadow) the player's device can add its copy
 * back to the save; the wallet keeps the reset, and it is the truth once ECONOMY is on.
 * The ledger keeps an 'admin.reset' op with what there was. Returns { before, after }.
 */
export async function resetPlayer(db, player, what, request, now = Date.now()) {
  const today = localDay(request, now);
  const id = `p:${player.id}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const wallet = await wallets.get(db, id);
    const save = await saves.get(db, player.id);
    const was = wallet?.state ?? { profile: save?.data?.profile ?? null, challenges: save?.data?.challenges ?? null, meta: {} };
    const before = tally(was.profile);
    const w = openWallet(what === 'all' ? null : was, { today });
    w.profile.points = 0;
    w.profile.earned = 0;
    w.profile.save();
    w.challenges.save();
    if (what === 'all' || !Number.isSafeInteger(w.meta.boxSeed)) Object.assign(w.meta, { boxSeed: newSeed(), cupRaces: 0, day: today });
    w.meta.reset = { at: now, what, points: before.points };
    const state = w.state();
    const op = { id: `admin-reset-${now}`, kind: 'admin.reset', delta: -before.points, balance: 0, result: { what, before }, flags: [`reset:${what}`] };
    const done = wallet ? await wallets.commit(db, { id, rev: wallet.rev, state, ops: [op], flagged: 1, now }) : await wallets.create(db, id, state, op, now);
    if (!done) continue; // (the player's game changed it meanwhile: again, from what it is now)
    // the cloud save too: a game without wallets reads it (its next save meets it as another device's)
    for (let s = save, tries = 0; s && tries < 4; tries++) {
      const data = { ...s.data, profile: state.profile, challenges: state.challenges };
      const put = await saves.put(db, player.id, { baseRev: s.rev, data, pushId: `admin-reset-${now}-${tries}` }, { now });
      if (put.ok || put.reason !== 'conflict') break;
      s = put.current;
    }
    // (and the game says so the next time it starts: routes/save.js, routes/account.js)
    await players.setNotice(db, player.id, { kind: 'reset', what, at: now });
    return { before, after: tally(state.profile) };
  }
  throw new HttpError(409, 'busy', 'That player’s progress kept changing. Try again.');
}

/**
 * Coins the API gives by itself (API_OPS: the sign-in bonus), into a wallet,
 * once for `opId`. Returns the wallet after it.
 */
export async function credit(db, wallet, opId, coins, request, now = Date.now()) {
  for (let attempt = 0; attempt < 4; attempt++) {
    if ((await wallets.applied(db, wallet.id, [opId])).size) return wallet;
    const out = applyOp(wallet.state, { kind: 'bonus' }, { now, today: dayFor(request, now, wallet.state, null), api: true, bonus: coins });
    const row = { id: opId, kind: 'bonus', delta: out.delta, balance: out.balance, result: answer('bonus', out.result), flags: [] };
    if (await wallets.commit(db, { id: wallet.id, rev: wallet.rev, state: out.state, ops: [row], now })) return { ...wallet, rev: wallet.rev + 1, state: out.state };
    wallet = await wallets.get(db, wallet.id);
  }
  throw new HttpError(409, 'busy', 'Your progress is changing on another device. Try again.');
}

/** A wallet as the game receives it; mode: ECONOMY ('shadow' or 'on'), so a game with a wallet needn't ask /api/config. */
const walletOut = ({ rev, state }, mode) => ({ rev, mode, profile: state.profile, challenges: state.challenges, box: state.meta?.boxSeed ?? null });

/** The prize passes among these ops that the API itself signed (PRIZE_KEY). */
async function genuinePasses(list, config) {
  const ok = new Set();
  if (config.prizeKey.length < 16) return ok;
  for (const op of list) {
    const pass = op.kind === 'pass' && typeof op.args?.pass === 'string' ? op.args.pass : null;
    const m = pass && PASS.exec(pass);
    if (m && (await makePass(config.prizeKey, m[1], m[2])) === pass) ok.add(pass);
  }
  return ok;
}

/** What an op's answer keeps (the ledger holds it, for a retry): small. */
function answer(kind, r) {
  const out = { ok: r.ok !== false };
  if (r.reason) out.reason = r.reason;
  if (r.got) out.got = r.got;
  if (kind === 'race' && r.ok !== false) Object.assign(out, { total: r.sum?.total ?? 0, taken: r.taken ?? 0, firstWin: !!r.firstWin });
  return out;
}

/** POST /api/wallet/guest */
export async function guest(request, context) {
  enabled(context.config);
  const db = await database(context.config);
  const body = await readJson(request, MAX_BODY);
  const now = nowOf(context);
  const importing = context.config.importUntil == null || now < context.config.importUntil;
  const { state, flags } = importState(importing ? body?.profile : null, importing ? body?.challenges : null, localDay(request, now));
  const id = crypto.randomUUID();
  await wallets.create(db, `g:${id}`, state, importOp(state, flags), now);
  return json({ token: await signGuest(id, context.config.sessionSecret, now), wallet: walletOut({ rev: 1, state }, context.config.economy) }, { status: 201 });
}

/** GET /api/wallet */
export async function read(request, context) {
  enabled(context.config);
  const db = await database(context.config);
  const owner = await ownerOf(request, context, db);
  return json({ wallet: walletOut(await walletOf(db, owner, request, nowOf(context)), context.config.economy) });
}

/** POST /api/wallet/race */
export async function race(request, context) {
  enabled(context.config);
  const db = await database(context.config);
  const owner = await ownerOf(request, context, db);
  const body = await readJson(request, 1024);
  if (!isPlainObject(body) || !trackIds.has(body.track)) throw new HttpError(400, 'bad_track', 'Which track?');
  const wallet = await walletOf(db, owner, request, nowOf(context));
  return json({ ticket: await wallets.startRace(db, wallet.id, body.track, nowOf(context)) });
}

/** POST /api/wallet/ops */
export async function ops(request, context) {
  enabled(context.config);
  const db = await database(context.config);
  const owner = await ownerOf(request, context, db);
  const body = await readJson(request, MAX_BODY);
  if (!isPlainObject(body) || !Array.isArray(body.ops) || body.ops.length > MAX_OPS) throw new HttpError(400, 'bad_request', `Send up to ${MAX_OPS} ops.`);
  const list = [];
  const ids = new Set();
  for (const op of body.ops) {
    if (!isPlainObject(op) || typeof op.id !== 'string' || !OP_ID.test(op.id) || typeof op.kind !== 'string') throw new HttpError(400, 'bad_request', 'Each op needs an id and a kind.');
    if (!ids.has(op.id)) list.push(op); // (the same op twice in one go counts once)
    ids.add(op.id);
  }
  const now = nowOf(context);
  const passes = await genuinePasses(list, context.config);
  const eventOpen = claimOpen(prizeById(DOOMSDAY.reward), now);

  for (let attempt = 0; attempt < 4; attempt++) {
    const wallet = await walletOf(db, owner, request, now);
    const done = await wallets.applied(db, wallet.id, list.map((op) => op.id));
    const ticket = list.some((op) => op.kind === 'race' && !done.has(op.id)) ? await wallets.ticketOf(db, wallet.id) : null;
    let state = wallet.state;
    const rows = [];
    const results = [];
    const extra = [];
    const raced = []; // (for their crew: tellCrew)
    let flagged = 0;
    for (const op of list) {
      if (done.has(op.id)) {
        results.push({ id: op.id, ...done.get(op.id), again: true });
        continue;
      }
      // (each op on its own day: a game catching up sends ops from before midnight too)
      const today = dayFor(request, now, state, Number.isSafeInteger(op.day) ? op.day : body.day);
      state = { ...state, meta: { ...state.meta, day: today } };
      const ctx = { now, today, eventOpen, passOk: (pass) => passes.has(pass) };
      let refused = null;
      if (op.kind === 'race') {
        if (ticket && !extra.length && op.args?.ticket === ticket.id && op.args?.report?.track === ticket.track) {
          ctx.raceSeconds = (now - ticket.issuedAt) / 1000;
          extra.push(wallets.useTicket(db, wallet.id, ticket.id));
        } else {
          // no ticket for it (its start never reached us): the report's own time, a few races a day
          const loose = state.meta.loose?.day === today ? state.meta.loose.n : 0;
          if (loose >= LOOSE_PER_DAY) refused = 'no_ticket';
          else state = { ...state, meta: { ...state.meta, loose: { day: today, n: loose + 1 } } };
          ctx.loose = true;
        }
      }
      const out = refused ? { state, result: { ok: false, reason: refused }, delta: 0, balance: state.profile?.points ?? 0 } : applyOp(state, { kind: op.kind, args: op.args }, ctx);
      state = out.state;
      const flags = [...(out.result.flags ?? [])];
      if (flags.length) flagged++;
      if (isPlainObject(op.expect) && Number.isSafeInteger(op.expect.coins) && op.expect.coins !== out.balance) flags.push(`drift:${op.expect.coins - out.balance}`);
      const result = { ...answer(op.kind, out.result), delta: out.delta, balance: out.balance };
      if (op.kind === 'race' && result.ok) {
        const { outcome, position, auto } = op.args.report;
        raced.push({ finish: outcome === 'finish', win: outcome === 'finish' && position === 1, points: Math.max(0, Math.min(RACE_POINTS_CAP, result.total)), auto });
      }
      rows.push({ id: op.id, kind: op.kind, delta: out.delta, balance: out.balance, result, flags });
      results.push({ id: op.id, ...result });
    }
    if (!rows.length) return json({ wallet: walletOut(wallet, context.config.economy), results });
    if (await wallets.commit(db, { id: wallet.id, rev: wallet.rev, state, ops: rows, flagged, extra, now })) {
      if (Math.random() < 0.01) context.waitUntil(wallets.prune(db, now)); // (now and then: the ledger's old rows)
      const crew = owner.player ? await tellCrew(db, owner.player, { before: wallet.state, state, raced, now }) : null;
      return json({ wallet: walletOut({ rev: wallet.rev + 1, state }, context.config.economy), results, ...(crew ? { crew } : {}) });
    }
    // (another request changed the wallet first: read it again, and apply on top of that)
  }
  throw new HttpError(409, 'busy', 'Your progress is changing on another device. Try again.');
}

/** POST /api/wallet/join */
export async function join(request, context) {
  enabled(context.config);
  const db = await database(context.config);
  const owner = await ownerOf(request, context, db);
  if (!owner.player) throw new HttpError(403, 'sign_in', 'Sign in first.');
  const body = await readJson(request, 2048);
  const guestId = await verifyGuest(body?.guest, context.config.sessionSecret);
  if (!guestId) throw new HttpError(400, 'bad_guest', 'That guest token is not one of ours.');
  const now = nowOf(context);
  for (let attempt = 0; attempt < 4; attempt++) {
    const account = await walletOf(db, owner, request, now);
    const g = await wallets.get(db, `g:${guestId}`);
    if (!g || g.mergedInto) return json({ wallet: walletOut(account, context.config.economy), joined: false });
    // (no copy both grew from: what each earned is added up, everything either owns is kept)
    const merged = mergeSaves(null, { profile: g.state.profile, challenges: g.state.challenges }, { profile: account.state.profile, challenges: account.state.challenges }, { prefer: 'theirs' });
    const today = dayFor(request, now, account.state, null);
    const state = openWallet({ profile: merged.profile, challenges: merged.challenges, meta: account.state.meta }, { today }).state();
    const balance = state.profile.points;
    const op = { id: `join-${guestId}`, kind: 'join', delta: balance - (account.state.profile?.points ?? 0), balance, result: { ok: true }, flags: [] };
    const ok = await wallets.commit(db, { id: account.id, rev: account.rev, state, ops: [op], extra: [wallets.markMerged(db, g.id, account.id, account.rev + 1)], unlessMerged: g.id, now });
    if (ok) return json({ wallet: walletOut({ rev: account.rev + 1, state }, context.config.economy), joined: true });
  }
  throw new HttpError(409, 'busy', 'Your progress is changing on another device. Try again.');
}
