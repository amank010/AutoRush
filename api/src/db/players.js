/** The players table: one row per Google account that has signed in. */

const HOUR = 3_600_000;
const COLUMNS = 'id, google_sub, email, token_gen, created_at, last_seen';

const fromRow = (row) =>
  row && {
    id: row.id,
    googleSub: row.google_sub,
    email: row.email,
    tokenGen: row.token_gen,
    createdAt: row.created_at,
    lastSeen: row.last_seen,
  };

export async function byId(db, id) {
  return fromRow(await db.prepare(`SELECT ${COLUMNS} FROM players WHERE id = ?1`).bind(id).first());
}

/**
 * The player for a Google account, created on their first sign-in. Their
 * email is refreshed each time (people change it), and so is last_seen.
 */
export async function upsertFromGoogle(db, { sub, email }, now = Date.now()) {
  const row = await db
    .prepare(
      `INSERT INTO players (id, google_sub, email, created_at, last_seen) VALUES (?1, ?2, ?3, ?4, ?4)
       ON CONFLICT (google_sub) DO UPDATE SET email = excluded.email, last_seen = excluded.last_seen
       RETURNING ${COLUMNS}`
    )
    .bind(crypto.randomUUID(), sub, email ?? null, now)
    .first();
  return fromRow(row);
}

/**
 * Pay the one-time sign-in bonus: true the first time for each player, false
 * ever after. One statement, so two sign-ins at the same moment can't both
 * get it.
 */
export async function claimSignInBonus(db, id, now = Date.now()) {
  const { meta } = await db.prepare('UPDATE players SET bonus_at = ?2 WHERE id = ?1 AND bonus_at IS NULL').bind(id, now).run();
  return meta?.changes === 1;
}

/** Note a visit. Writes at most once an hour per player (D1 counts every row written). */
export async function touch(db, id, now = Date.now()) {
  await db.prepare('UPDATE players SET last_seen = ?2 WHERE id = ?1 AND last_seen < ?3').bind(id, now, now - HOUR).run();
}

/** Delete the player and everything saved for them, in one transaction. */
export async function remove(db, id) {
  await db.batch([db.prepare('DELETE FROM saves WHERE player_id = ?1').bind(id), db.prepare('DELETE FROM players WHERE id = ?1').bind(id)]);
}
