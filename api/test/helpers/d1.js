/**
 * A stand-in for a Cloudflare D1 database, on Node's built-in SQLite: the
 * same calls the API makes (prepare → bind → first/all/run, and batch as one
 * transaction), with D1's habit of refusing `undefined` values.
 */
import { DatabaseSync } from 'node:sqlite';

export function createD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON'); // (D1 enforces foreign keys too)
  return {
    sqlite, // (for tests that look straight at the tables)
    prepare: (sql) => statement(sqlite, sql, []),
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map((s) => s.runNow());
        sqlite.exec('COMMIT');
        return results;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

function statement(sqlite, sql, params) {
  const plain = (row) => (row ? { ...row } : row);
  return {
    bind(...values) {
      if (values.some((v) => v === undefined)) throw new TypeError('D1_TYPE_ERROR: Type "undefined" not supported');
      return statement(sqlite, sql, values);
    },
    async first(column) {
      const row = sqlite.prepare(sql).get(...params);
      if (row === undefined) return null;
      return column ? row[column] : plain(row);
    },
    async all() {
      return { success: true, results: sqlite.prepare(sql).all(...params).map(plain), meta: {} };
    },
    async run() {
      return this.runNow();
    },
    runNow() {
      const prepared = sqlite.prepare(sql);
      // (reads, and writes with RETURNING, give rows: in a batch too, as D1's do)
      if (/^\s*(select|with)\b/i.test(sql) || /\breturning\b/i.test(sql)) {
        const results = prepared.all(...params).map(plain);
        return { success: true, results, meta: { changes: results.length } };
      }
      const info = prepared.run(...params);
      return { success: true, results: [], meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
    },
  };
}
