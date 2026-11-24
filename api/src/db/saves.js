/**
 * The saves table: each player's progress as one JSON document.
 *
 * Writes are checked against the revision the device last saw (optimistic
 * concurrency): if another device saved in between, the write is refused
 * and the device merges the newer copy into its own before trying again.
 */

/** How many recent write ids a save remembers (see migrations/0001). */
export const KEEP_PUSH_IDS = 8;

const fromRow = (row) =>
  row && {
    rev: row.rev,
    data: JSON.parse(row.data),
    pushIds: JSON.parse(row.push_ids),
    updatedAt: row.updated_at,
  };

/** The player's save, or null if they have never saved. */
export async function get(db, playerId) {
  return fromRow(await db.prepare('SELECT rev, data, push_ids, updated_at FROM saves WHERE player_id = ?1').bind(playerId).first());
}

/**
 * Save `data` over revision `baseRev` (0: the player has no save yet).
 *
 * Returns { ok: true, rev } with the new revision; or { ok: false, reason }:
 *   'conflict'  the save is no longer at baseRev (`current` is what it is now);
 *   'too_soon'  the last write was under minGapMs ago (`retryAfterMs`), which
 *               keeps a stuck client from using up the database's daily writes.
 */
export async function put(db, playerId, { baseRev, data, pushId }, { now = Date.now(), minGapMs = 0 } = {}) {
  const current = await get(db, playerId);
  const text = JSON.stringify(data);
  if (!current) {
    if (baseRev !== 0) return { ok: false, reason: 'conflict', current: null };
    const created = await db
      .prepare(
        `INSERT INTO saves (player_id, rev, data, push_ids, updated_at) VALUES (?1, 1, ?2, ?3, ?4)
         ON CONFLICT (player_id) DO NOTHING RETURNING rev`
      )
      .bind(playerId, text, JSON.stringify([pushId]), now)
      .first();
    if (created) return { ok: true, rev: created.rev };
    return { ok: false, reason: 'conflict', current: await get(db, playerId) }; // (another device's first save won)
  }
  if (current.rev !== baseRev) return { ok: false, reason: 'conflict', current };
  const since = now - current.updatedAt;
  if (since >= 0 && since < minGapMs) return { ok: false, reason: 'too_soon', retryAfterMs: minGapMs - since };
  const pushIds = [...current.pushIds, pushId].slice(-KEEP_PUSH_IDS);
  const result = await db
    .prepare('UPDATE saves SET rev = rev + 1, data = ?3, push_ids = ?4, updated_at = ?5 WHERE player_id = ?1 AND rev = ?2')
    .bind(playerId, baseRev, text, JSON.stringify(pushIds), now)
    .run();
  if (result.meta.changes !== 1) return { ok: false, reason: 'conflict', current: await get(db, playerId) };
  return { ok: true, rev: baseRev + 1 };
}
