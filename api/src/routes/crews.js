/**
 * Crews: players' groups (src/progress/crewRules.js; the game's screen is
 * src/ui/crew/). Making or joining one needs an account; anyone may look.
 * Only while the API keeps wallets (ECONOMY 'shadow' or 'on'): what a crew
 * counts comes from the races settled there (routes/wallet.js → db/crews.js
 * raced), never from anything the game says here.
 *
 *   GET  /api/crews?q=&kind=&week=this|last&ranked=1  →  { crews, week, resetsIn, mine, asked }
 *   GET  /api/crew?id=…|invite=…   →  one crew; neither: the player's own ({ crew: null } without one)
 *   POST /api/crew         { name, tag, about, kind, joinBy, shape, c1, c2, me, auto?, anyway? }  →  201, the crew
 *        409 name_taken: crews of that name exist ({ crews }); anyway: true makes it all the same
 *   POST /api/crew/edit    { name, … }  or  { invite: 'new' }   (leader and co-leaders)
 *   POST /api/crew/join    { id | invite, me, auto? }  →  the crew, joined, or { asked: true }
 *        me: their name in it; auto: the one they drive now (shown if they own it, until their next race)
 *   POST /api/crew/leave   { id? }   (id: a request to join, taken back)
 *   POST /api/crew/me      { name }
 *   POST /api/crew/member  { mid, do: 'accept'|'decline'|'co'|'member'|'lead'|'remove' }
 *   POST /api/crew/goal    { week }  →  { coins, again }   the week's goal, paid into the wallet once
 *   POST /api/crew/call    { pin }   a room open for the crew
 *   POST /api/crew/report  { id, reason }
 *
 * Who sees what: members see each other under the names they gave the crew;
 * everyone else sees the made-up ones. A crew by invite only shows no
 * members to outsiders. Account ids never go out (a member is their `mid`).
 */
import { HttpError, isPlainObject, json, noContent, readJson } from '../http.js';
import { database } from '../db/index.js';
import { requirePlayer } from '../auth/requirePlayer.js';
import * as crews from '../db/crews.js';
import * as wallets from '../db/wallets.js';
import { credit, nowOf, playerWallet, wholeGame } from './wallet.js';
import { hasBad, hasContact, keyOf, tidy } from '../text.js';
import { weekNumber, msToNextWeek } from '../../../src/progress/comeback.js';
import { ABOUT_MAX, CALL_MS, CREW_MAX, GOAL_MINE, GOAL_PAY, INVITE, JOIN_BY, KINDS, MEMBER_NAME_MAX, NAME_MAX, NAME_MIN, cleanTag, crestOk, goalTarget, mayRemove, runs, tagOk } from '../../../src/progress/crewRules.js';

/** Crews one player may make in a day. */
export const MADE_PER_DAY = 3;
const DAY = 86_400_000;
const PIN = /^\d{4,6}$/;
const REASONS = ['name', 'abuse', 'other'];
const ID = /^[a-z0-9]{10}$/;

function enabled(config) {
  if (config.economy === 'off') throw new HttpError(404, 'not_found', 'There is no such API address.');
}

/** `n` letters from `alphabet` (32 or 36 of them, no lookalikes in the invite's), from the system's dice. */
function code(alphabet, n) {
  const bytes = crypto.getRandomValues(new Uint8Array(n * 2));
  let out = '';
  for (let i = 0; i < n; i++) out += alphabet[((bytes[i * 2] << 8) | bytes[i * 2 + 1]) % alphabet.length];
  return out;
}
const newId = () => code('abcdefghijklmnopqrstuvwxyz0123456789', 10);
const newInvite = () => code('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 8);

const countryOf = (request) => {
  const c = String(request.cf?.country || request.headers.get('cf-ipcountry') || '').toUpperCase();
  return /^[A-Z]{2}$/.test(c) && c !== 'XX' && c !== 'T1' ? c : '';
};

/** The signed-in player, or null (looking needs no account). */
async function lookerOf(request, context) {
  if (!/^Bearer\s/i.test(request.headers.get('authorization') || '')) return null;
  try {
    return (await requirePlayer(request, context)).player;
  } catch {
    return null;
  }
}

/** The player asking, with the crew they are in: { db, player, me, now, week }. need: only those in a crew; run: only those who run it. */
async function caller(request, context, { need = false, run = false } = {}) {
  enabled(context.config);
  const { db, player } = await requirePlayer(request, context);
  const me = await crews.memberOf(db, player.id);
  if ((need || run) && !me) throw new HttpError(409, 'no_crew', 'You’re not in a crew.');
  if (run && !runs(me.role)) throw new HttpError(403, 'not_leader', 'Only the crew’s leaders can do that.');
  const now = nowOf(context);
  return { db, player, me, now, week: weekNumber(now) };
}

/** A name the player typed for themselves ('' if none): tidied, no abuse, no address or number. */
function personName(raw) {
  const name = tidy(raw, MEMBER_NAME_MAX);
  if (name && (hasBad(name) || hasContact(name))) throw new HttpError(400, 'bad_name', 'Please pick another name for yourself.');
  return name;
}

/** The crew's details as typed, checked. */
function details(body) {
  const name = tidy(body.name, NAME_MAX);
  const key = keyOf(name);
  if ([...name].length < NAME_MIN || key.length < 2) throw new HttpError(400, 'bad_crew_name', `A crew’s name needs ${NAME_MIN} letters or more.`);
  if (hasBad(name) || hasContact(name)) throw new HttpError(400, 'bad_crew_name', 'Please pick another name for the crew.');
  // (nobody passes for the game itself)
  if (/autorush|officialauto/.test(key)) throw new HttpError(400, 'bad_crew_name', 'That name is the game’s own. Please pick another.');
  const tag = cleanTag(body.tag);
  if (!tagOk(tag) || hasBad(tag)) throw new HttpError(400, 'bad_tag', 'The badge needs 2 to 4 letters or numbers.');
  const about = tidy(body.about ?? '', ABOUT_MAX);
  if (about && (hasBad(about) || hasContact(about))) throw new HttpError(400, 'bad_about', 'No links, phone numbers or rude words in the about line, please.');
  if (!KINDS.some((k) => k.id === body.kind) || !JOIN_BY.some((j) => j.id === body.joinBy)) throw new HttpError(400, 'bad_request', 'What kind of crew, and who can join?');
  const crest = { shape: body.shape, c1: body.c1, c2: body.c2 };
  if (!crestOk(crest)) throw new HttpError(400, 'bad_request', 'The badge needs a shape and two different colours.');
  return { name, key, tag, about, kind: body.kind, joinBy: body.joinBy, ...crest };
}

const bodyOf = async (request, max = 2048) => {
  const body = await readJson(request, max);
  if (!isPlainObject(body)) throw new HttpError(400, 'bad_request', 'Send an object.');
  return body;
};

// ------------------------------------------------------------------ what goes out

/** A crew on a list, or its card to an outsider. */
const card = (c) => ({
  id: c.id,
  name: c.name,
  tag: c.tag,
  about: c.about,
  kind: c.kind,
  joinBy: c.joinBy,
  shape: c.shape,
  c1: c.c1,
  c2: c.c2,
  country: c.country,
  size: c.size,
  max: CREW_MAX,
  createdAt: c.createdAt,
  ...(c.points != null ? { points: c.points, races: c.races, wins: c.wins } : {}),
});

/** A crew as `player` (or an outsider: me null) sees it. */
async function view(db, crew, { player, me, now, week }) {
  const inside = me?.crewId === crew.id;
  const open = inside || crew.joinBy !== 'invite';
  const [total, people, before] = await Promise.all([crews.weekOf(db, crew.id, week), open ? crews.members(db, crew.id, week) : [], inside ? crews.weekOf(db, crew.id, week - 1) : null]);
  // (made: what it took then, not what it would take now that more have joined)
  const target = total.goalAt ? Math.min(goalTarget(crew.size), total.races) : goalTarget(crew.size);
  const champion = people.reduce((top, m) => (m.lastPoints > (top?.lastPoints ?? 0) ? m : top), null);
  const names = new Map(people.map((m) => [m.mid, inside ? m.name || m.nick : m.nick]));
  const out = {
    week,
    resetsIn: msToNextWeek(now),
    crew: { ...card(crew), points: total.points, races: total.races, wins: total.wins },
    rank: await crews.rankOf(db, crew.id, week, total.points),
    members: people.map((m) => ({
      mid: m.mid,
      name: names.get(m.mid),
      role: m.role,
      auto: m.auto,
      week: { points: m.weekPoints, races: m.weekRaces, wins: m.weekWins },
      all: { earned: m.allEarned, races: m.allRaces, wins: m.allWins },
      autos: m.autos,
      ...(m === champion ? { champion: true } : {}),
      ...(inside ? { lastAt: m.lastAt, joinedAt: m.joinedAt } : {}),
      ...(player && m.playerId === player.id ? { me: true } : {}),
    })),
    me: null,
    goal: { races: total.races, target, need: GOAL_MINE, pay: GOAL_PAY, done: !!total.goalAt },
  };
  if (!inside) return out;
  out.crew.invite = crew.invite;
  out.me = { mid: me.mid, role: me.role, name: me.name, nick: me.nick };
  const [mine, last, paid, feed, asking] = await Promise.all([
    crews.playerWeek(db, crew.id, player.id, week),
    crews.playerWeek(db, crew.id, player.id, week - 1),
    wallets.applied(db, `p:${player.id}`, [goalOp(week), goalOp(week - 1)]),
    crews.feed(db, crew.id),
    runs(me.role) ? crews.requests(db, crew.id) : [],
  ]);
  out.goal.mine = mine.races;
  // (this week's, and last week's for whoever didn't open the game in time)
  out.goal.pays = [
    ...(before.goalAt && last.races >= GOAL_MINE && !paid.has(goalOp(week - 1)) ? [week - 1] : []),
    ...(total.goalAt && mine.races >= GOAL_MINE && !paid.has(goalOp(week)) ? [week] : []),
  ];
  out.goal.claimed = paid.has(goalOp(week));
  const line = (f) => ({ at: f.at, kind: f.kind, name: names.get(f.mid) ?? f.nick, ...(f.mid ? { mid: f.mid } : {}), ...(f.kind === 'call' ? {} : { data: f.data }) });
  out.feed = feed.map(line);
  // rooms open for the crew: each member's last, while it is fresh
  const seen = new Set();
  out.calls = feed
    .filter((f) => f.kind === 'call' && f.mid && now - f.at < CALL_MS && !seen.has(f.mid) && seen.add(f.mid))
    .map((f) => ({ name: names.get(f.mid) ?? f.nick, mid: f.mid, pin: f.data.pin, at: f.at }));
  if (runs(me.role)) out.requests = asking.map((r) => ({ mid: r.mid, name: r.name || r.nick, at: r.at }));
  return out;
}

const goalOp = (week) => `crew-goal-${week}`;

/** The player's crew after a change, as GET /api/crew gives it. */
async function mine(db, player, now, week, init) {
  const me = await crews.memberOf(db, player.id);
  const crew = me && (await crews.byId(db, me.crewId));
  return json(crew ? await view(db, crew, { player, me, now, week }) : { crew: null, week }, init);
}

// ------------------------------------------------------------------ the addresses

/** GET /api/crews */
export async function list(request, context) {
  enabled(context.config);
  const db = await database(context.config);
  const q = context.url.searchParams;
  const now = nowOf(context);
  const week = weekNumber(now) - (q.get('week') === 'last' ? 1 : 0);
  const typed = tidy(q.get('q') || '', NAME_MAX);
  const kind = KINDS.some((k) => k.id === q.get('kind')) ? q.get('kind') : null;
  const ranked = q.get('ranked') === '1';
  const key = keyOf(typed);
  // (one letter finds everything: a search starts at two)
  const rows = typed && key.length < 2 ? [] : await crews.list(db, { week, key, tag: cleanTag(typed), kind, ranked, limit: ranked ? 50 : 30 });
  const player = await lookerOf(request, context);
  const me = player && (await crews.memberOf(db, player.id));
  return json({ week, resetsIn: msToNextWeek(now), crews: rows.map(card), mine: me?.crewId ?? null, asked: player && !me ? await crews.askedBy(db, player.id) : [] });
}

/** GET /api/crew */
export async function read(request, context) {
  enabled(context.config);
  const db = await database(context.config);
  const q = context.url.searchParams;
  const player = await lookerOf(request, context);
  const me = player && (await crews.memberOf(db, player.id));
  const now = nowOf(context);
  const week = weekNumber(now);
  const invite = q.get('invite')?.toUpperCase();
  const id = q.get('id');
  if (!invite && !id && !player) throw new HttpError(401, 'signed_out', 'Sign in to have a crew.');
  let crew = null;
  if (invite) crew = INVITE.test(invite) ? await crews.byInvite(db, invite) : null;
  else if (id) crew = ID.test(id) ? await crews.byId(db, id) : null;
  else crew = me ? await crews.byId(db, me.crewId) : null;
  if (!crew) {
    if (invite || id) throw new HttpError(404, 'no_such_crew', invite ? 'That invite link doesn’t work any more. Ask for a new one.' : 'That crew isn’t there any more.');
    return json({ crew: null, week, resetsIn: msToNextWeek(now) });
  }
  const out = await view(db, crew, { player, me, now, week });
  if (player && !me) out.asked = (await crews.askedBy(db, player.id)).includes(crew.id);
  if (me && me.crewId !== crew.id) out.elsewhere = true; // (they're in another crew: leave that one first)
  return json(out);
}

/** POST /api/crew */
export async function create(request, context) {
  const { db, player, me, now, week } = await caller(request, context);
  const body = await bodyOf(request);
  if (me) throw new HttpError(409, 'in_crew', 'You’re in a crew already. Leave it to make one.');
  const crew = details(body);
  const name = personName(body.me);
  if (body.anyway !== true) {
    const same = await crews.byKey(db, crew.key);
    if (same.length) return json({ error: { code: 'name_taken', message: 'There’s already a crew with that name.' }, crews: same.map(card) }, { status: 409 });
  }
  if ((await crews.madeSince(db, player.id, now - DAY)) >= MADE_PER_DAY) throw new HttpError(429, 'too_many', 'That’s enough new crews for today. Try again tomorrow.', { headers: { 'retry-after': '3600' } });
  const who = { playerId: player.id, name, ...wholeGame(await playerWallet(db, player, request, now), player, body.auto) };
  if (!(await crews.create(db, { ...crew, id: newId(), invite: newInvite(), country: countryOf(request) }, who, now))) throw new HttpError(409, 'in_crew', 'You’re in a crew already.');
  if (Math.random() < 0.05) context.waitUntil(crews.prune(db, week, now));
  return mine(db, player, now, week, { status: 201 });
}

/** POST /api/crew/edit */
export async function edit(request, context) {
  const { db, player, me, now, week } = await caller(request, context, { run: true });
  const body = await bodyOf(request);
  if (body.invite === 'new') await crews.setInvite(db, me.crewId, newInvite());
  else await crews.edit(db, me.crewId, details(body));
  return mine(db, player, now, week);
}

/** POST /api/crew/join */
export async function join(request, context) {
  const { db, player, me, now, week } = await caller(request, context);
  const body = await bodyOf(request);
  const invited = typeof body.invite === 'string';
  const crew = invited ? INVITE.test(body.invite.toUpperCase()) && (await crews.byInvite(db, body.invite.toUpperCase())) : typeof body.id === 'string' && ID.test(body.id) && (await crews.byId(db, body.id));
  if (!crew) throw new HttpError(404, 'no_such_crew', invited ? 'That invite link doesn’t work any more. Ask for a new one.' : 'That crew isn’t there any more.');
  if (me) {
    if (me.crewId === crew.id) return mine(db, player, now, week);
    throw new HttpError(409, 'in_crew', 'You’re in a crew already. Leave it to join another.');
  }
  if (!invited && crew.joinBy === 'invite') throw new HttpError(403, 'invite_only', 'This crew takes people by its invite link only.');
  if (await crews.wasRemoved(db, crew.id, player.id, now)) throw new HttpError(403, 'removed', 'You were taken out of this crew. You can try again in a week.');
  if (crew.size >= CREW_MAX) throw new HttpError(409, 'crew_full', 'This crew is full.');
  const who = { playerId: player.id, name: personName(body.me), ...wholeGame(await playerWallet(db, player, request, now), player, body.auto) };
  if (!invited && crew.joinBy === 'ask') {
    if (!(await crews.ask(db, crew.id, who, now))) throw new HttpError(429, 'too_many', 'You’ve asked enough crews for now. Wait for an answer.');
    return json({ asked: true, id: crew.id });
  }
  if (!(await crews.join(db, crew.id, who, now))) throw new HttpError(409, 'crew_full', 'This crew is full.');
  return mine(db, player, now, week);
}

/** POST /api/crew/leave */
export async function leave(request, context) {
  const { db, player, me, now } = await caller(request, context);
  const body = await bodyOf(request);
  if (typeof body.id === 'string') await crews.dropRequest(db, body.id, player.id);
  else if (me) await crews.leave(db, me, now);
  return noContent();
}

/** POST /api/crew/me */
export async function rename(request, context) {
  const { db, player, now, week } = await caller(request, context, { need: true });
  await crews.setName(db, player.id, personName((await bodyOf(request)).name));
  return mine(db, player, now, week);
}

/** POST /api/crew/member */
export async function member(request, context) {
  const { db, player, me, now, week } = await caller(request, context, { run: true });
  const body = await bodyOf(request);
  const mid = typeof body.mid === 'string' ? body.mid.slice(0, 64) : '';
  if (body.do === 'accept' || body.do === 'decline') {
    const asked = await crews.requestBy(db, me.crewId, mid);
    if (asked && body.do === 'decline') await crews.dropRequest(db, me.crewId, asked.playerId);
    else if (asked) {
      if (await crews.memberOf(db, asked.playerId)) await crews.dropRequest(db, me.crewId, asked.playerId); // (they found another crew meanwhile)
      else {
        const who = { playerId: asked.playerId, name: asked.name, ...wholeGame(await wallets.get(db, `p:${asked.playerId}`), { id: asked.playerId }) };
        if (!(await crews.join(db, me.crewId, who, now))) throw new HttpError(409, 'crew_full', 'The crew is full.');
      }
    }
    return mine(db, player, now, week);
  }
  const them = await crews.memberBy(db, me.crewId, mid);
  if (!them) throw new HttpError(404, 'no_member', 'They’re not in the crew any more.');
  if (them.playerId === player.id) throw new HttpError(400, 'bad_request', 'That’s you.');
  if (body.do === 'remove') {
    if (!mayRemove(me.role, them.role)) throw new HttpError(403, 'not_leader', 'Only the leader can do that.');
    await crews.leave(db, them, now, { removed: true });
  } else if (['co', 'member', 'lead'].includes(body.do)) {
    if (me.role !== 'leader') throw new HttpError(403, 'not_leader', 'Only the leader can do that.');
    if (body.do === 'lead') await crews.handOver(db, me, them, now);
    else if (them.role !== body.do) await crews.setRole(db, them, body.do, now);
  } else throw new HttpError(400, 'bad_request', 'Do what?');
  return mine(db, player, now, week);
}

/** POST /api/crew/goal: the coins for a week's goal, into the player's wallet, once a week whichever crew they are in. */
export async function goal(request, context) {
  const { db, player, me, now, week } = await caller(request, context, { need: true });
  const { week: asked } = await bodyOf(request, 256);
  if (asked !== week && asked !== week - 1) throw new HttpError(400, 'bad_request', 'Which week?');
  const [crewWeek, myWeek] = await Promise.all([crews.weekOf(db, me.crewId, asked), crews.playerWeek(db, me.crewId, player.id, asked)]);
  if (!crewWeek.goalAt) throw new HttpError(409, 'no_goal', 'The crew hasn’t made that goal.');
  if (myWeek.races < GOAL_MINE) throw new HttpError(409, 'no_goal', `Finish ${GOAL_MINE} races in the week for a share.`);
  const wallet = await playerWallet(db, player, request, now);
  const again = (await wallets.applied(db, wallet.id, [goalOp(asked)])).size > 0;
  if (!again) await credit(db, wallet, goalOp(asked), GOAL_PAY, request, now);
  return json({ coins: GOAL_PAY, week: asked, again });
}

/** POST /api/crew/call */
export async function call(request, context) {
  const { db, player, me, now, week } = await caller(request, context, { need: true });
  const { pin } = await bodyOf(request, 256);
  if (typeof pin !== 'string' || !PIN.test(pin)) throw new HttpError(400, 'bad_request', 'Which room?');
  await crews.call(db, me, pin, now);
  return mine(db, player, now, week);
}

/** POST /api/crew/report */
export async function report(request, context) {
  const { db, player, now } = await caller(request, context);
  const body = await bodyOf(request, 512);
  const crew = typeof body.id === 'string' && ID.test(body.id) ? await crews.byId(db, body.id) : null;
  if (!crew) throw new HttpError(404, 'no_such_crew', 'That crew isn’t there any more.');
  await crews.report(db, crew.id, player.id, REASONS.includes(body.reason) ? body.reason : 'other', now);
  return noContent();
}
