/**
 * The admin page's numbers: who has signed up, and who plays. Days are
 * India's (the players' calendar), times milliseconds since 1970.
 */

const DAY = 86_400_000;
const IST = 330 * 60_000; // India is UTC+5:30, all year

/** Midnight in India of the day `now` falls in (ms since 1970). */
export const istMidnight = (now) => Math.floor((now + IST) / DAY) * DAY - IST;

/** An India day number (days since 1 Jan 1970 there) as YYYY-MM-DD. */
const dayLabel = (n) => new Date(n * DAY).toISOString().slice(0, 10);

/**
 * {
 *   today: 'YYYY-MM-DD',
 *   totals: { players, newToday, newWeek, activeToday, activeWeek },
 *   daily: [{ day, signups }] for the last `days` days, oldest first, no gaps,
 *   latest: the newest sign-ups, top: the most points ever earned (each
 *   with its player id, and `reset`: 'coins' or 'all' if the admin reset them),
 * }
 * "Week" is today and the six days before it. A player is active on a day
 * they opened the game signed in (last_seen moves at most once an hour).
 */
/**
 * A number from the player's progress: their wallet's where they have one (routes/wallet.js:
 * with ECONOMY on a save no longer carries it; a reset player's is 0 there), else their save's.
 * (key: one of a few fixed names, never a player's input)
 */
const WALLET_OR_SAVE = (key) => `COALESCE(json_extract(w.profile, '$.${key}'), json_extract(s.data, '$.profile.${key}'))`;

export async function overview(db, now = Date.now(), { days = 30, latest = 25, top = 20 } = {}) {
  const today = istMidnight(now);
  const week = today - 6 * DAY;
  const since = today - (days - 1) * DAY;
  const [totals, perDay, newest, best] = await db.batch([
    db
      .prepare(
        `SELECT COUNT(*) AS players,
                COALESCE(SUM(created_at >= ?1), 0) AS newToday,
                COALESCE(SUM(created_at >= ?2), 0) AS newWeek,
                COALESCE(SUM(last_seen >= ?1), 0) AS activeToday,
                COALESCE(SUM(last_seen >= ?2), 0) AS activeWeek
         FROM players`
      )
      .bind(today, week),
    // (CAST: a bound number may arrive as a REAL, and the day must be a whole one)
    db.prepare(`SELECT CAST((created_at + ?2) / ?3 AS INTEGER) AS day, COUNT(*) AS n FROM players WHERE created_at >= ?1 GROUP BY day`).bind(since, IST, DAY),
    db
      .prepare(
        `SELECT p.id, p.email, p.created_at AS joined, p.last_seen AS lastSeen,
                json_extract(s.data, '$.name') AS name,
                ${WALLET_OR_SAVE('points')} AS points,
                ${WALLET_OR_SAVE('earned')} AS earned,
                ${WALLET_OR_SAVE('races')} AS races,
                json_extract(w.meta, '$.reset.what') AS reset
         FROM players p LEFT JOIN saves s ON s.player_id = p.id LEFT JOIN wallets w ON w.id = 'p:' || p.id
         ORDER BY p.created_at DESC LIMIT ?1`
      )
      .bind(latest),
    db
      .prepare(
        `SELECT p.id, p.email,
                json_extract(s.data, '$.name') AS name,
                ${WALLET_OR_SAVE('points')} AS points,
                ${WALLET_OR_SAVE('earned')} AS earned,
                ${WALLET_OR_SAVE('races')} AS races,
                ${WALLET_OR_SAVE('wins')} AS wins,
                json_extract(w.meta, '$.reset.what') AS reset
         FROM saves s JOIN players p ON p.id = s.player_id LEFT JOIN wallets w ON w.id = 'p:' || p.id
         ORDER BY earned DESC LIMIT ?1`
      )
      .bind(top),
  ]);

  const counts = new Map(perDay.results.map((row) => [Number(row.day), Number(row.n)]));
  const first = Math.round((since + IST) / DAY);
  const daily = Array.from({ length: days }, (_, i) => ({ day: dayLabel(first + i), signups: counts.get(first + i) ?? 0 }));
  const t = totals.results[0];
  return {
    today: dayLabel(Math.round((today + IST) / DAY)),
    totals: { players: t.players, newToday: t.newToday, newWeek: t.newWeek, activeToday: t.activeToday, activeWeek: t.activeWeek },
    daily,
    latest: newest.results,
    top: best.results,
  };
}
