/** The weekly leaderboards' rows (migrations/0004_laps.js). */

/** Weeks kept: this one and the three before it. */
export const KEEP_WEEKS = 4;
/** Rows on a board. */
export const BOARD_SIZE = 50;
/** A board of this many racers keeps its ladder (ladder() below), with a rung every RUNG of them, for LADDER_MS a racer: 1,000 racers, an hour. */
export const LADDER_FROM = 200;
const RUNG = 50;
export const LADDER_MS = 3600;

/**
 * Keep a lap if it is the racer's best on this track this week. Returns
 * { kept, best } (best: their best this week, after this one), or
 * { tooSoon: ms } when their last lap came in under minGapMs ago.
 */
export async function post(db, { week, track, who, nick, country, auto, ms, at }, { minGapMs = 0 } = {}) {
  const was = await db.prepare('SELECT ms, at FROM laps WHERE week = ?1 AND track = ?2 AND who = ?3').bind(week, track, who).first();
  if (was && at - was.at >= 0 && at - was.at < minGapMs) return { tooSoon: minGapMs - (at - was.at) };
  if (was && was.ms <= ms) {
    await db.prepare('UPDATE laps SET at = ?4, nick = ?5 WHERE week = ?1 AND track = ?2 AND who = ?3').bind(week, track, who, at, nick).run();
    return { kept: false, best: was.ms };
  }
  await db
    .prepare(
      `INSERT INTO laps (week, track, who, nick, country, auto, ms, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
       ON CONFLICT (week, track, who) DO UPDATE SET nick = ?4, country = ?5, auto = ?6, ms = ?7, at = ?8`
    )
    .bind(week, track, who, nick, country, auto, ms, at)
    .run();
  return { kept: true, best: ms };
}

/** The board: the quickest BOARD_SIZE, by lap then by who got it first. country: that country's only. */
export async function board(db, { week, track, country = null, limit = BOARD_SIZE }) {
  const { results } = country
    ? await db.prepare('SELECT who, nick, country, auto, ms FROM laps WHERE week = ?1 AND track = ?2 AND country = ?3 ORDER BY ms, at LIMIT ?4').bind(week, track, country, limit).all()
    : await db.prepare('SELECT who, nick, country, auto, ms FROM laps WHERE week = ?1 AND track = ?2 ORDER BY ms, at LIMIT ?3').bind(week, track, limit).all();
  return results;
}

/**
 * How big a board is, and rungs to count a place from: { n, rungs: [[ms, how
 * many are quicker], …] }, one every RUNG racers.
 *
 * Counting a board reads every row on it, and D1 bills every row (5 million a
 * day on the Free plan: on 25 Dec 2026 these counts helped use them all up by
 * evening). So a big board's ladder is kept (migrations/0009) and made again
 * only once it is n × LADDER_MS old: whatever its size and however many ask,
 * a board is counted through for about 24,000 rows a day. A small board is
 * counted each time.
 */
async function ladder(db, { week, track, country, now }) {
  const place = country ?? ''; // ('': the world's)
  const kept = await db.prepare('SELECT n, rungs, at FROM lap_ladders WHERE week = ?1 AND track = ?2 AND country = ?3').bind(week, track, place).first();
  if (kept && now >= kept.at && now - kept.at < kept.n * LADDER_MS) return { n: kept.n, rungs: JSON.parse(kept.rungs) };
  const { results } = country
    ? await db.prepare('SELECT ms FROM laps WHERE week = ?1 AND track = ?2 AND country = ?3 ORDER BY ms').bind(week, track, country).all()
    : await db.prepare('SELECT ms FROM laps WHERE week = ?1 AND track = ?2 ORDER BY ms').bind(week, track).all();
  const n = results.length;
  const rungs = [];
  let first = 0; // (the first racer with this very time: equal laps share a rung)
  for (let i = 1; i < n; i++) {
    if (results[i].ms !== results[i - 1].ms) first = i;
    if (i % RUNG === 0) rungs.push([results[i].ms, first]);
  }
  if (n >= LADDER_FROM) {
    await db
      .prepare('INSERT INTO lap_ladders (week, track, country, n, rungs, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (week, track, country) DO UPDATE SET n = ?4, rungs = ?5, at = ?6')
      .bind(week, track, place, n, JSON.stringify(rungs), now)
      .run();
  }
  return { n, rungs };
}

/**
 * Where a racer stands: { me, total }. me: their row and its rank (null: no lap
 * on this board this week); total: how many are on it. On a big board the
 * total, and a rank past the first RUNG or so, can be a few laps behind (ladder).
 */
export async function standing(db, { week, track, who, country = null, now = Date.now() }) {
  const { n, rungs } = await ladder(db, { week, track, country, now });
  const row = who ? await db.prepare('SELECT who, nick, country, auto, ms, at FROM laps WHERE week = ?1 AND track = ?2 AND who = ?3').bind(week, track, who).first() : null;
  if (!row || (country && row.country !== country)) return { me: null, total: n };
  const [from, quicker] = rungs.findLast(([ms]) => ms <= row.ms) ?? [0, 0];
  const ahead = country
    ? await db.prepare('SELECT COUNT(*) AS n FROM laps WHERE week = ?1 AND track = ?2 AND country = ?3 AND ms BETWEEN ?4 AND ?5 AND (ms < ?5 OR at < ?6)').bind(week, track, country, from, row.ms, row.at).first()
    : await db.prepare('SELECT COUNT(*) AS n FROM laps WHERE week = ?1 AND track = ?2 AND ms BETWEEN ?3 AND ?4 AND (ms < ?4 OR at < ?5)').bind(week, track, from, row.ms, row.at).first();
  const rank = quicker + ahead.n + 1;
  return { me: { ...row, rank }, total: Math.max(n, rank) };
}

/** Drop weeks older than KEEP_WEEKS. */
export async function prune(db, week) {
  const oldest = week - KEEP_WEEKS + 1;
  await db.batch([db.prepare('DELETE FROM laps WHERE week < ?1').bind(oldest), db.prepare('DELETE FROM lap_ladders WHERE week < ?1').bind(oldest)]);
}
