/**
 * The crews tables (migrations/0008): who is in which crew, what each crew
 * has raced this week, and its news. Every change that touches more than one
 * row goes as one batch (a transaction), and the crew's size is counted
 * again in it, so two people joining at once can't put it out.
 */
import { CREW_MAX, GOAL_EACH, GOAL_LEAST, GOAL_MOST, RACE_MARKS } from '../../../src/progress/crewRules.js';

/** What a crew's news can say: someone made it, came, left, was given a part, got an auto, raced a round number of races; the crew made its goal; a room is open. */
export const FEED_KINDS = ['made', 'join', 'left', 'out', 'role', 'auto', 'races', 'goal', 'call'];
/** News kept for each crew. */
export const FEED_KEEP = 60;
/** Weeks of races kept: this one and the four before it. */
export const KEEP_WEEKS = 5;
/** A player a leader took out can't come back by themselves for this long. */
export const REMOVED_MS = 7 * 86_400_000;
/** Requests to join a player may have waiting. */
export const MAX_ASKED = 5;

const parse = (text) => {
  try {
    return JSON.parse(text) ?? {};
  } catch {
    return {};
  }
};

const CREW = 'c.id, c.name, c.tag, c.about, c.kind, c.join_by AS joinBy, c.shape, c.c1, c.c2, c.country, c.invite, c.size, c.created_at AS createdAt';
const OPEN = 'c.closed_at IS NULL';

// ------------------------------------------------------------------ reading

export const byId = (db, id) => db.prepare(`SELECT ${CREW} FROM crews c WHERE c.id = ?1 AND ${OPEN}`).bind(id).first();
export const byInvite = (db, code) => db.prepare(`SELECT ${CREW} FROM crews c WHERE c.invite = ?1 AND ${OPEN}`).bind(code).first();
/** Open crews with this very name (text.js keyOf), the biggest first. */
export async function byKey(db, key) {
  const { results } = await db.prepare(`SELECT ${CREW} FROM crews c WHERE c.name_key = ?1 AND ${OPEN} ORDER BY c.size DESC, c.created_at LIMIT 3`).bind(key).all();
  return results;
}

/** The player's place in their crew, or null: { crewId, mid, role, name, nick, … }. */
export async function memberOf(db, playerId) {
  return db.prepare('SELECT player_id AS playerId, mid, crew_id AS crewId, role, name, nick, auto, joined_at AS joinedAt FROM crew_members WHERE player_id = ?1').bind(playerId).first();
}
/** A member of `crewId` by what the game calls them. */
export async function memberBy(db, crewId, mid) {
  return db.prepare('SELECT player_id AS playerId, mid, crew_id AS crewId, role, name, nick FROM crew_members WHERE crew_id = ?1 AND mid = ?2').bind(crewId, mid).first();
}

/**
 * Crews to look through, with what they raced in `week`: the most points
 * first, then the biggest. key: part of a name; tag: a whole tag; kind; ranked:
 * only crews that raced that week.
 */
export async function list(db, { week, key = '', tag = '', kind = null, ranked = false, limit = 30 }) {
  const args = [week, limit];
  const where = [OPEN];
  if (key || tag) {
    args.push(key.replace(/[\\%_]/g, '\\$&'), tag);
    where.push(`((?3 <> '' AND c.name_key LIKE '%' || ?3 || '%' ESCAPE '\\') OR (?4 <> '' AND c.tag = ?4))`);
  }
  if (kind) {
    args.push(kind);
    where.push(`c.kind = ?${args.length}`);
  }
  if (ranked) where.push('w.points > 0');
  const { results } = await db
    .prepare(
      `SELECT ${CREW}, COALESCE(w.points, 0) AS points, COALESCE(w.races, 0) AS races, COALESCE(w.wins, 0) AS wins
       FROM crews c ${ranked ? 'JOIN' : 'LEFT JOIN'} crew_weeks w ON w.week = ?1 AND w.crew_id = c.id
       WHERE ${where.join(' AND ')} ORDER BY points DESC, c.size DESC, c.created_at LIMIT ?2`
    )
    .bind(...args)
    .all();
  return results;
}

/** What a crew raced in a week: { points, races, wins, goalAt }. */
export async function weekOf(db, crewId, week) {
  const row = await db.prepare('SELECT points, races, wins, goal_at AS goalAt FROM crew_weeks WHERE week = ?1 AND crew_id = ?2').bind(week, crewId).first();
  return row ?? { points: 0, races: 0, wins: 0, goalAt: null };
}

/** A crew's place among the crews that raced this week, or null if it hasn't. */
export async function rankOf(db, crewId, week, points) {
  if (!points) return null;
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM crew_weeks w JOIN crews c ON c.id = w.crew_id WHERE w.week = ?1 AND w.points > ?2 AND w.crew_id <> ?3 AND ${OPEN}`)
    .bind(week, points, crewId)
    .first();
  return row.n + 1;
}

/** Everyone in a crew, with what each raced for it this week and last. */
export async function members(db, crewId, week) {
  const { results } = await db
    .prepare(
      `SELECT m.player_id AS playerId, m.mid, m.role, m.name, m.nick, m.auto, m.races, m.wins, m.points, m.all_races AS allRaces, m.all_wins AS allWins,
              m.all_earned AS allEarned, m.autos, m.joined_at AS joinedAt, m.last_at AS lastAt,
              COALESCE(w.points, 0) AS weekPoints, COALESCE(w.races, 0) AS weekRaces, COALESCE(w.wins, 0) AS weekWins, COALESCE(l.points, 0) AS lastPoints
       FROM crew_members m
       LEFT JOIN crew_player_weeks w ON w.week = ?2 AND w.crew_id = m.crew_id AND w.player_id = m.player_id
       LEFT JOIN crew_player_weeks l ON l.week = ?2 - 1 AND l.crew_id = m.crew_id AND l.player_id = m.player_id
       WHERE m.crew_id = ?1 ORDER BY weekPoints DESC, m.all_earned DESC, m.joined_at`
    )
    .bind(crewId, week)
    .all();
  return results;
}

/** One player's week in a crew: { points, races, wins }. */
export async function playerWeek(db, crewId, playerId, week) {
  const row = await db.prepare('SELECT points, races, wins FROM crew_player_weeks WHERE week = ?1 AND crew_id = ?2 AND player_id = ?3').bind(week, crewId, playerId).first();
  return row ?? { points: 0, races: 0, wins: 0 };
}

/** The crew's latest news, newest first: { at, kind, mid (while they're in it), nick, data }. */
export async function feed(db, crewId, limit = 30) {
  const { results } = await db
    .prepare(
      `SELECT f.id, f.at, f.kind, f.nick, f.data, m.mid FROM crew_feed f LEFT JOIN crew_members m ON m.player_id = f.player_id AND m.crew_id = f.crew_id
       WHERE f.crew_id = ?1 ORDER BY f.id DESC LIMIT ?2`
    )
    .bind(crewId, limit)
    .all();
  return results.map((r) => ({ ...r, data: parse(r.data) }));
}

/** The players waiting to be let in, oldest first. */
export async function requests(db, crewId) {
  const { results } = await db.prepare('SELECT mid, name, nick, at FROM crew_requests WHERE crew_id = ?1 ORDER BY at LIMIT 50').bind(crewId).all();
  return results;
}
export const requestBy = (db, crewId, mid) => db.prepare('SELECT player_id AS playerId, mid, name, nick, at FROM crew_requests WHERE crew_id = ?1 AND mid = ?2').bind(crewId, mid).first();
/** The crews a player has asked to join. */
export async function askedBy(db, playerId) {
  const { results } = await db.prepare('SELECT crew_id AS id FROM crew_requests WHERE player_id = ?1').bind(playerId).all();
  return results.map((r) => r.id);
}

/** Whether a leader took this player out of the crew within REMOVED_MS. */
export async function wasRemoved(db, crewId, playerId, now) {
  const row = await db.prepare('SELECT at FROM crew_removed WHERE crew_id = ?1 AND player_id = ?2').bind(crewId, playerId).first();
  return !!row && now - row.at < REMOVED_MS;
}

/** How many crews a player has made since `since` (closed ones too). */
export async function madeSince(db, playerId, since) {
  return (await db.prepare('SELECT COUNT(*) AS n FROM crews WHERE made_by = ?1 AND created_at > ?2').bind(playerId, since).first()).n;
}

// ------------------------------------------------------------------ writing

const news = (db, crewId, { kind, playerId = null, nick = '', data = {} }, now) =>
  db.prepare('INSERT INTO crew_feed (crew_id, at, kind, player_id, nick, data) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(crewId, now, kind, playerId, nick, JSON.stringify(data));
const trimNews = (db, crewId) =>
  db.prepare('DELETE FROM crew_feed WHERE crew_id = ?1 AND id <= (SELECT id FROM crew_feed WHERE crew_id = ?1 ORDER BY id DESC LIMIT 1 OFFSET ?2)').bind(crewId, FEED_KEEP);
/** Its members counted again; closed once there are none. */
const recount = (db, crewId, now) =>
  db
    .prepare(
      `UPDATE crews SET size = (SELECT COUNT(*) FROM crew_members WHERE crew_id = ?1),
              closed_at = CASE WHEN EXISTS (SELECT 1 FROM crew_members WHERE crew_id = ?1) THEN closed_at ELSE COALESCE(closed_at, ?2) END WHERE id = ?1`
    )
    .bind(crewId, now);
/** A crew whose leader has gone: the co-leader who has been there longest leads it, or else the member who has. */
const nextLeader = (db, crewId) =>
  db
    .prepare(
      `UPDATE crew_members SET role = 'leader'
       WHERE player_id = (SELECT player_id FROM crew_members WHERE crew_id = ?1 ORDER BY CASE role WHEN 'co' THEN 0 ELSE 1 END, joined_at, player_id LIMIT 1)
         AND NOT EXISTS (SELECT 1 FROM crew_members WHERE crew_id = ?1 AND role = 'leader')`
    )
    .bind(crewId);

/** who: { playerId, name, nick, auto, races, wins, earned, autos } (their whole game, from their wallet). */
const addMember = (db, crewId, role, who, now) =>
  db
    .prepare(
      `INSERT INTO crew_members (player_id, mid, crew_id, role, name, nick, auto, all_races, all_wins, all_earned, autos, joined_at, last_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12
       WHERE (SELECT COUNT(*) FROM crew_members WHERE crew_id = ?3) < ?13 AND EXISTS (SELECT 1 FROM crews WHERE id = ?3 AND closed_at IS NULL)
       ON CONFLICT (player_id) DO NOTHING`
    )
    .bind(who.playerId, crypto.randomUUID(), crewId, role, who.name, who.nick, who.auto, who.races, who.wins, who.earned, who.autos, now, CREW_MAX);

/** A new crew with `who` leading it. False if they are in one already. */
export async function create(db, crew, who, now) {
  const done = await db.batch([
    db
      .prepare(
        `INSERT INTO crews (id, name, name_key, tag, about, kind, join_by, shape, c1, c2, country, invite, size, made_by, created_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 1, ?13, ?14 WHERE NOT EXISTS (SELECT 1 FROM crew_members WHERE player_id = ?13)`
      )
      .bind(crew.id, crew.name, crew.key, crew.tag, crew.about, crew.kind, crew.joinBy, crew.shape, crew.c1, crew.c2, crew.country, crew.invite, who.playerId, now),
    addMember(db, crew.id, 'leader', who, now),
    db.prepare('DELETE FROM crew_requests WHERE player_id = ?1').bind(who.playerId),
    news(db, crew.id, { kind: 'made', playerId: who.playerId, nick: who.nick }, now),
  ]);
  return done[0].meta.changes > 0;
}

/** Into a crew. False if it is full or closed, or they are in one already. */
export async function join(db, crewId, who, now) {
  const [added] = await db.batch([addMember(db, crewId, 'member', who, now), recount(db, crewId, now)]);
  if (!added.meta.changes) return false;
  await db.batch([
    db.prepare('DELETE FROM crew_requests WHERE player_id = ?1').bind(who.playerId),
    db.prepare('DELETE FROM crew_removed WHERE crew_id = ?1 AND player_id = ?2').bind(crewId, who.playerId),
    news(db, crewId, { kind: 'join', playerId: who.playerId, nick: who.nick }, now),
    trimNews(db, crewId),
  ]);
  return true;
}

/** Ask to join: one request a crew, MAX_ASKED in all. False if they have too many waiting. */
export async function ask(db, crewId, who, now) {
  const { meta } = await db
    .prepare(
      `INSERT INTO crew_requests (crew_id, player_id, mid, name, nick, at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE (SELECT COUNT(*) FROM crew_requests WHERE player_id = ?2 AND crew_id <> ?1) < ?7
       ON CONFLICT (crew_id, player_id) DO UPDATE SET name = ?4`
    )
    .bind(crewId, who.playerId, crypto.randomUUID(), who.name, who.nick, now, MAX_ASKED)
    .run();
  return meta.changes > 0;
}
export const dropRequest = (db, crewId, playerId) => db.prepare('DELETE FROM crew_requests WHERE crew_id = ?1 AND player_id = ?2').bind(crewId, playerId).run();

/** Out of the crew: by themselves, or taken out by a leader (removed). The crew gets a new leader if it needs one, and closes if it is empty. */
export async function leave(db, member, now, { removed = false } = {}) {
  const { crewId, playerId, nick } = member;
  await db.batch([
    db.prepare('DELETE FROM crew_members WHERE player_id = ?1 AND crew_id = ?2').bind(playerId, crewId),
    nextLeader(db, crewId),
    recount(db, crewId, now),
    news(db, crewId, { kind: removed ? 'out' : 'left', nick }, now),
    trimNews(db, crewId),
    ...(removed ? [db.prepare('INSERT INTO crew_removed (crew_id, player_id, at) VALUES (?1, ?2, ?3) ON CONFLICT (crew_id, player_id) DO UPDATE SET at = ?3').bind(crewId, playerId, now)] : []),
  ]);
}

/** A member's part changed (a co-leader made or unmade). */
export async function setRole(db, member, role, now) {
  await db.batch([
    db.prepare("UPDATE crew_members SET role = ?3 WHERE player_id = ?1 AND crew_id = ?2 AND role <> 'leader'").bind(member.playerId, member.crewId, role),
    news(db, member.crewId, { kind: 'role', playerId: member.playerId, nick: member.nick, data: { role } }, now),
    trimNews(db, member.crewId),
  ]);
}
/** The crew handed to another member; its old leader stays as a co-leader. */
export async function handOver(db, from, to, now) {
  await db.batch([
    db.prepare("UPDATE crew_members SET role = 'co' WHERE player_id = ?1 AND crew_id = ?2 AND role = 'leader'").bind(from.playerId, from.crewId),
    db.prepare("UPDATE crew_members SET role = 'leader' WHERE player_id = ?1 AND crew_id = ?2 AND NOT EXISTS (SELECT 1 FROM crew_members WHERE crew_id = ?2 AND role = 'leader')").bind(to.playerId, from.crewId),
    nextLeader(db, from.crewId), // (they left at that very moment: never a crew with no leader)
    news(db, from.crewId, { kind: 'role', playerId: to.playerId, nick: to.nick, data: { role: 'leader' } }, now),
    trimNews(db, from.crewId),
  ]);
}
export const setName = (db, playerId, name) => db.prepare('UPDATE crew_members SET name = ?2 WHERE player_id = ?1').bind(playerId, name).run();

/** Its details changed by whoever runs it. */
export const edit = (db, id, { name, key, tag, about, kind, joinBy, shape, c1, c2 }) =>
  db
    .prepare('UPDATE crews SET name = ?2, name_key = ?3, tag = ?4, about = ?5, kind = ?6, join_by = ?7, shape = ?8, c1 = ?9, c2 = ?10 WHERE id = ?1')
    .bind(id, name, key, tag, about, kind, joinBy, shape, c1, c2)
    .run();
/** A new invite code: the old link stops working. */
export const setInvite = (db, id, invite) => db.prepare('UPDATE crews SET invite = ?2 WHERE id = ?1').bind(id, invite).run();

/** A room open for the crew ({ pin }). False if they called it less than `gap` ms ago. */
export async function call(db, member, pin, now, gap = 20_000) {
  const last = await db.prepare("SELECT at FROM crew_feed WHERE crew_id = ?1 AND kind = 'call' AND player_id = ?2 ORDER BY id DESC LIMIT 1").bind(member.crewId, member.playerId).first();
  if (last && now - last.at < gap) return false;
  await db.batch([news(db, member.crewId, { kind: 'call', playerId: member.playerId, nick: member.nick, data: { pin } }, now), trimNews(db, member.crewId)]);
  return true;
}

export const report = (db, crewId, playerId, reason, now) =>
  db.prepare('INSERT INTO crew_reports (crew_id, player_id, reason, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (crew_id, player_id) DO UPDATE SET reason = ?3, at = ?4').bind(crewId, playerId, reason, now).run();

// ------------------------------------------------------------------ races

/**
 * A crew member's wallet took in something they did (routes/wallet.js ops):
 * races settled, autos got. Adds it to them, their week and their crew's
 * week, makes the crew's goal when it is met, and tells the crew's news.
 *
 *   done: { points, races, wins } from the races just settled
 *   now their whole game: { nick, auto, races, wins, earned, autos }
 *   got: the ids of autos they didn't own before
 *
 * Returns null for a player in no crew, else { crewId, week: the crew's week after it }.
 */
export async function raced(db, playerId, { done, whole, got = [], week, now }) {
  const m = await memberOf(db, playerId);
  if (!m) return null;
  const { crewId } = m;
  const stmts = [
    db
      .prepare(
        `UPDATE crew_members SET races = races + ?2, wins = wins + ?3, points = points + ?4, nick = ?5, auto = ?6, all_races = ?7, all_wins = ?8, all_earned = ?9, autos = ?10,
                last_at = CASE WHEN ?2 > 0 THEN ?11 ELSE last_at END WHERE player_id = ?1`
      )
      .bind(playerId, done.races, done.wins, done.points, whole.nick, whole.auto ?? m.auto, whole.races, whole.wins, whole.earned, whole.autos, now),
  ];
  const counted = done.races > 0 || done.points > 0;
  if (counted) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO crew_player_weeks (week, crew_id, player_id, points, races, wins) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
           ON CONFLICT (week, crew_id, player_id) DO UPDATE SET points = points + ?4, races = races + ?5, wins = wins + ?6`
        )
        .bind(week, crewId, playerId, done.points, done.races, done.wins),
      db
        .prepare(
          `INSERT INTO crew_weeks (week, crew_id, points, races, wins) VALUES (?1, ?2, ?3, ?4, ?5)
           ON CONFLICT (week, crew_id) DO UPDATE SET points = points + ?3, races = races + ?4, wins = wins + ?5`
        )
        .bind(week, crewId, done.points, done.races, done.wins)
    );
  }
  for (const auto of got.slice(0, 3)) stmts.push(news(db, crewId, { kind: 'auto', playerId, nick: whole.nick, data: { auto } }, now));
  const mark = RACE_MARKS.findLast((n) => whole.races >= n && whole.races - done.settled < n);
  if (mark && done.settled) stmts.push(news(db, crewId, { kind: 'races', playerId, nick: whole.nick, data: { n: mark } }, now));
  if (got.length || mark) stmts.push(trimNews(db, crewId));
  await db.batch(stmts);
  if (counted) {
    // the goal, the moment it is made: kept, so someone joining later can't push it out of reach again
    const { meta } = await db
      .prepare(
        `UPDATE crew_weeks SET goal_at = ?3 WHERE week = ?1 AND crew_id = ?2 AND goal_at IS NULL
           AND races >= MIN(?6, MAX(?5, ?4 * (SELECT size FROM crews WHERE id = ?2)))`
      )
      .bind(week, crewId, now, GOAL_EACH, GOAL_LEAST, GOAL_MOST)
      .run();
    if (meta.changes > 0) await db.batch([news(db, crewId, { kind: 'goal' }, now), trimNews(db, crewId)]);
  }
  return { crewId, week: await weekOf(db, crewId, week) };
}

// ------------------------------------------------------------------ housekeeping

/** A deleted account: out of its crew, and everything that names it gone. */
export async function forget(db, playerId, now = Date.now()) {
  const m = await memberOf(db, playerId);
  if (m) await leave(db, m, now);
  await db.batch([
    ...['crew_player_weeks', 'crew_requests', 'crew_removed', 'crew_reports', 'crew_feed'].map((t) => db.prepare(`DELETE FROM ${t} WHERE player_id = ?1`).bind(playerId)),
    // (the line saying they left names no account, only their made-up name: it goes too)
    ...(m ? [db.prepare("DELETE FROM crew_feed WHERE crew_id = ?1 AND kind = 'left' AND nick = ?2").bind(m.crewId, m.nick)] : []),
    db.prepare('UPDATE crews SET made_by = NULL WHERE made_by = ?1').bind(playerId),
  ]);
}

/** Weeks past KEEP_WEEKS, and crews closed over a month ago with everything of theirs. */
export async function prune(db, week, now) {
  const gone = 'SELECT id FROM crews WHERE closed_at < ?1';
  const month = now - 30 * 86_400_000;
  await db.batch([
    db.prepare('DELETE FROM crew_player_weeks WHERE week <= ?1').bind(week - KEEP_WEEKS),
    db.prepare('DELETE FROM crew_weeks WHERE week <= ?1').bind(week - KEEP_WEEKS),
    ...['crew_feed', 'crew_requests', 'crew_removed', 'crew_reports'].map((t) => db.prepare(`DELETE FROM ${t} WHERE crew_id IN (${gone})`).bind(month)),
    db.prepare('DELETE FROM crews WHERE closed_at < ?1').bind(month),
  ]);
}

// ------------------------------------------------------------------ the admin page

/** The admin page's crews: how many, the ones players reported, and the biggest. */
export async function forAdmin(db, week) {
  const row = `SELECT ${CREW}, (SELECT COUNT(*) FROM crew_reports r WHERE r.crew_id = c.id) AS reports,
                      (SELECT GROUP_CONCAT(DISTINCT r.reason) FROM crew_reports r WHERE r.crew_id = c.id) AS reasons,
                      COALESCE((SELECT points FROM crew_weeks w WHERE w.week = ?1 AND w.crew_id = c.id), 0) AS points
               FROM crews c WHERE ${OPEN}`;
  const [n, reported, biggest] = await db.batch([
    db.prepare(`SELECT COUNT(*) AS crews, COALESCE(SUM(size), 0) AS members FROM crews c WHERE ${OPEN}`),
    db.prepare(`${row} AND EXISTS (SELECT 1 FROM crew_reports r WHERE r.crew_id = c.id) ORDER BY reports DESC LIMIT 30`).bind(week),
    db.prepare(`${row} ORDER BY c.size DESC, points DESC LIMIT 30`).bind(week),
  ]);
  const out = ({ invite, ...c }) => c; // (its invite code is its members' own)
  return { ...n.results[0], reported: reported.results.map(out), biggest: biggest.results.map(out) };
}

/** The admin closes a crew: its members are out, and nobody finds it any more. */
export async function close(db, id, now) {
  const [closed] = await db.batch([
    db.prepare('UPDATE crews SET closed_at = ?2, size = 0 WHERE id = ?1 AND closed_at IS NULL').bind(id, now),
    db.prepare('DELETE FROM crew_members WHERE crew_id = ?1').bind(id),
    db.prepare('DELETE FROM crew_requests WHERE crew_id = ?1').bind(id),
  ]);
  return closed.meta.changes > 0;
}
/** The admin keeps the crew but not its name (a company that wants its name back, a rude one): "Crew TM", no about line, its reports settled. */
export async function rename(db, id, name, key) {
  const [done] = await db.batch([
    db.prepare("UPDATE crews SET name = ?2, name_key = ?3, about = '' WHERE id = ?1 AND closed_at IS NULL").bind(id, name, key),
    db.prepare('DELETE FROM crew_reports WHERE crew_id = ?1').bind(id),
  ]);
  return done.meta.changes > 0;
}
