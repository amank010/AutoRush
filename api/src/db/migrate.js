/**
 * Keeping the database's tables up to date.
 *
 * The Worker applies any migration the database hasn't had yet before its
 * first query, once per running instance, so a deploy that adds one needs no
 * manual `wrangler d1 migrations` step. Each migration runs as one batch (a
 * transaction) together with its row in schema_migrations, so it either
 * applies completely or not at all.
 */
import { MIGRATIONS } from './migrations/index.js';

const checked = new WeakMap(); // database binding → Promise (once per instance)

/** Resolves once `db` has every migration. A failure is retried on the next request. */
export function ensureSchema(db, migrations = MIGRATIONS) {
  if (!checked.has(db)) {
    checked.set(
      db,
      migrate(db, migrations).catch((err) => {
        checked.delete(db);
        throw err;
      })
    );
  }
  return checked.get(db);
}

/** Apply the migrations `db` doesn't have yet. Returns the ids applied now. */
export async function migrate(db, migrations = MIGRATIONS) {
  await db.prepare('CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)').run();
  const { results } = await db.prepare('SELECT id FROM schema_migrations').all();
  const done = new Set(results.map((row) => row.id));
  const applied = [];
  for (const migration of migrations) {
    if (done.has(migration.id)) continue;
    try {
      await db.batch([
        ...migration.statements.map((sql) => db.prepare(sql)),
        db.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?1, ?2)').bind(migration.id, Date.now()),
      ]);
      applied.push(migration.id);
    } catch (err) {
      // another instance of the Worker may have applied it at the same moment
      const now = await db.prepare('SELECT 1 AS ok FROM schema_migrations WHERE id = ?1').bind(migration.id).first();
      if (!now) throw err;
    }
  }
  return applied;
}
