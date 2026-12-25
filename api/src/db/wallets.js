/**
 * The wallets tables (migrations/0006): read a wallet, start a race, and
 * write a change to a wallet together with the ops that made it, as one
 * transaction, only if nobody changed the wallet meanwhile (its rev).
 */

/** Ops older than this leave the ledger (a retry comes within minutes; the admin page looks back a week). */
export const KEEP_OPS_DAYS = 60;
const DAY = 86_400_000;

const parse = (text, fallback) => {
  try {
    return JSON.parse(text) ?? fallback;
  } catch {
    return fallback;
  }
};
const coinsOf = (state) => (Number.isSafeInteger(state?.profile?.points) ? state.profile.points : 0);

const fromRow = (row) =>
  row && {
    id: row.id,
    rev: row.rev,
    flagged: row.flagged,
    mergedInto: row.merged_into ?? null,
    state: { profile: parse(row.profile, null), challenges: parse(row.challenges, null), meta: parse(row.meta, {}) },
  };

/** The wallet, or null. */
export async function get(db, id) {
  return fromRow(await db.prepare('SELECT id, rev, profile, challenges, meta, flagged, merged_into FROM wallets WHERE id = ?1').bind(id).first());
}

/** A new wallet holding `state`, with the op that made it (its import). False if it was there already. */
export async function create(db, id, state, op, now) {
  const [made] = await db.batch([
    db
      .prepare('INSERT INTO wallets (id, rev, profile, challenges, meta, coins, created_at, updated_at) VALUES (?1, 1, ?2, ?3, ?4, ?5, ?6, ?6) ON CONFLICT (id) DO NOTHING')
      .bind(id, JSON.stringify(state.profile), JSON.stringify(state.challenges ?? {}), JSON.stringify(state.meta ?? {}), coinsOf(state), now),
    opRow(db, id, op, now, 1),
  ]);
  return made.meta.changes > 0;
}

/** The ledger row for `op`, written only if the wallet is at revision `rev` (it was this change that got it there). */
function opRow(db, walletId, op, now, rev) {
  return db
    .prepare(
      `INSERT INTO wallet_ops (wallet_id, op_id, kind, delta, balance, result, flags, at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE (SELECT rev FROM wallets WHERE id = ?1) = ?9
       ON CONFLICT (wallet_id, op_id) DO NOTHING`
    )
    .bind(walletId, op.id, op.kind, op.delta, op.balance, JSON.stringify(op.result ?? {}), (op.flags ?? []).join(' '), now, rev);
}

/** Of these op ids, the ones the wallet has applied already: Map(id → their answer). */
export async function applied(db, walletId, ids) {
  if (!ids.length) return new Map();
  const marks = ids.map((_, i) => `?${i + 2}`).join(', '); // (placeholders only: the ids are bound)
  const { results } = await db.prepare(`SELECT op_id, result FROM wallet_ops WHERE wallet_id = ?1 AND op_id IN (${marks})`).bind(walletId, ...ids).all();
  return new Map(results.map((r) => [r.op_id, parse(r.result, {})]));
}

/**
 * Write the wallet's new state and the ops that made it, if it is still at
 * revision `rev`. extra: more statements for the same transaction (a race
 * ticket used up, a guest's wallet joined). unlessMerged: a guest's wallet
 * id; the write happens only if that wallet hasn't joined an account yet.
 * False if another request changed the wallet first: read it again and redo.
 */
export async function commit(db, { id, rev, state, ops, flagged = 0, extra = [], unlessMerged = null, now }) {
  const guard = unlessMerged ? ' AND NOT EXISTS (SELECT 1 FROM wallets WHERE id = ?9 AND merged_into IS NOT NULL)' : '';
  const update = db
    .prepare(`UPDATE wallets SET rev = rev + 1, profile = ?3, challenges = ?4, meta = ?5, coins = ?6, flagged = flagged + ?7, updated_at = ?8 WHERE id = ?1 AND rev = ?2${guard}`)
    .bind(id, rev, JSON.stringify(state.profile), JSON.stringify(state.challenges ?? {}), JSON.stringify(state.meta ?? {}), coinsOf(state), flagged, now, ...(unlessMerged ? [unlessMerged] : []));
  const [done] = await db.batch([update, ...ops.map((op) => opRow(db, id, op, now, rev + 1)), ...extra]);
  return done.meta.changes > 0;
}

/** Mark a guest's wallet as joined to `into`, if this wallet's write (revision `rev`) went through. A statement for commit's `extra`. */
export function markMerged(db, guestId, into, intoRev) {
  return db.prepare('UPDATE wallets SET merged_into = ?2 WHERE id = ?1 AND merged_into IS NULL AND (SELECT rev FROM wallets WHERE id = ?2) = ?3').bind(guestId, into, intoRev);
}

// ------------------------------------------------------------------ races

/** A race starting: its ticket (one race at a time: it replaces any ticket not used yet). */
export async function startRace(db, walletId, track, now) {
  const id = crypto.randomUUID();
  await db
    .prepare('INSERT INTO race_tickets (wallet_id, id, track, issued_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (wallet_id) DO UPDATE SET id = ?2, track = ?3, issued_at = ?4')
    .bind(walletId, id, track, now)
    .run();
  return id;
}

/** The wallet's race under way: { id, track, issuedAt } or null. */
export async function ticketOf(db, walletId) {
  const row = await db.prepare('SELECT id, track, issued_at FROM race_tickets WHERE wallet_id = ?1').bind(walletId).first();
  return row && { id: row.id, track: row.track, issuedAt: row.issued_at };
}

/** Use up a race's ticket (a statement for commit's `extra`: only if that race is the one paid). */
export function useTicket(db, walletId, id) {
  return db.prepare('DELETE FROM race_tickets WHERE wallet_id = ?1 AND id = ?2').bind(walletId, id);
}

/** Ops looked at in one go of prune, from the oldest. */
export const PRUNE_ROWS = 1000;

/**
 * Forget ops older than KEEP_OPS_DAYS. Rows are in the order they were written
 * (rowid), so the oldest PRUNE_ROWS are looked at and no index on `at` is
 * needed: it would be one more row written for every op (migrations/0010).
 */
export async function prune(db, now) {
  await db
    .prepare('DELETE FROM wallet_ops WHERE rowid IN (SELECT rowid FROM wallet_ops ORDER BY rowid LIMIT ?2) AND at < ?1')
    .bind(now - KEEP_OPS_DAYS * DAY, PRUNE_ROWS)
    .run();
}
