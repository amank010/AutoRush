/** The weekly leaderboards' rows (migrations/0004_laps.js). */

/** Weeks kept: this one and the three before it. */
export const KEEP_WEEKS = 4;
/** Rows on a board. */
export const BOARD_SIZE = 50;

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

/** A racer's row and place on the board (null: no lap this week). */
export async function place(db, { week, track, who, country = null }) {
  const row = await db.prepare('SELECT who, nick, country, auto, ms, at FROM laps WHERE week = ?1 AND track = ?2 AND who = ?3').bind(week, track, who).first();
  if (!row || (country && row.country !== country)) return null;
  const ahead = country
    ? await db.prepare('SELECT COUNT(*) AS n FROM laps WHERE week = ?1 AND track = ?2 AND country = ?3 AND (ms < ?4 OR (ms = ?4 AND at < ?5))').bind(week, track, country, row.ms, row.at).first()
    : await db.prepare('SELECT COUNT(*) AS n FROM laps WHERE week = ?1 AND track = ?2 AND (ms < ?3 OR (ms = ?3 AND at < ?4))').bind(week, track, row.ms, row.at).first();
  return { ...row, rank: ahead.n + 1 };
}

/** How many racers are on a board. */
export async function count(db, { week, track, country = null }) {
  const row = country
    ? await db.prepare('SELECT COUNT(*) AS n FROM laps WHERE week = ?1 AND track = ?2 AND country = ?3').bind(week, track, country).first()
    : await db.prepare('SELECT COUNT(*) AS n FROM laps WHERE week = ?1 AND track = ?2').bind(week, track).first();
  return row.n;
}

/** Drop weeks older than KEEP_WEEKS. */
export async function prune(db, week) {
  await db.prepare('DELETE FROM laps WHERE week < ?1').bind(week - KEEP_WEEKS + 1).run();
}
