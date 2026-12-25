import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureSchema, migrate } from '../src/db/migrate.js';
import { MIGRATIONS } from '../src/db/migrations/index.js';
import { createD1 } from './helpers/d1.js';

const tables = (db) => db.sqlite.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name").all().map((r) => r.name);

test('a new database gets every table, and the migrations are recorded', async () => {
  const db = createD1();
  assert.deepEqual(await migrate(db), MIGRATIONS.map((m) => m.id));
  assert.deepEqual(tables(db), ['crew_feed', 'crew_members', 'crew_player_weeks', 'crew_removed', 'crew_reports', 'crew_requests', 'crew_weeks', 'crews', 'lap_ladders', 'laps', 'players', 'prizes', 'race_tickets', 'reports', 'saves', 'schema_migrations', 'sqlite_sequence', 'wallet_ops', 'wallets']);
});

test('the sign-in bonus column comes with 0002, empty for every player who had signed in before it', async () => {
  const db = createD1();
  await migrate(db, MIGRATIONS.slice(0, 1));
  db.sqlite.exec("INSERT INTO players (id, google_sub, created_at, last_seen) VALUES ('early', 's', 1, 1)");
  assert.deepEqual(await migrate(db, MIGRATIONS.slice(0, 2)), ['0002_signin_bonus']);
  assert.equal(db.sqlite.prepare("SELECT bonus_at FROM players WHERE id = 'early'").get().bonus_at, null);
});

test('players’ reports come with 0003, on top of a database that has players already', async () => {
  const db = createD1();
  await migrate(db, MIGRATIONS.slice(0, 2));
  db.sqlite.exec("INSERT INTO players (id, google_sub, created_at, last_seen) VALUES ('early', 's', 1, 1)");
  assert.deepEqual(await migrate(db, MIGRATIONS.slice(0, 3)), ['0003_reports']);
  assert.ok(tables(db).includes('reports'));
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM players').get().n, 1);
});

test('the weekly leaderboards come with 0004, on top of a live database', async () => {
  const db = createD1();
  await migrate(db, MIGRATIONS.slice(0, 3));
  db.sqlite.exec("INSERT INTO players (id, google_sub, created_at, last_seen) VALUES ('early', 's', 1, 1)");
  assert.deepEqual(await migrate(db, MIGRATIONS.slice(0, 4)), ['0004_laps']);
  assert.ok(tables(db).includes('laps'));
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM players').get().n, 1);
});

test('event prizes come with 0005, on top of a live database (players, saves and laps kept)', async () => {
  const db = createD1();
  await migrate(db, MIGRATIONS.slice(0, 4));
  db.sqlite.exec("INSERT INTO players (id, google_sub, created_at, last_seen) VALUES ('early', 's', 1, 1)");
  db.sqlite.exec("INSERT INTO laps (week, track, who, nick, ms, at) VALUES (1, 'cyber', 'd:x', 'n', 70000, 1)");
  assert.deepEqual(await migrate(db, MIGRATIONS.slice(0, 5)), ['0005_prizes']);
  assert.ok(tables(db).includes('prizes'));
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM players').get().n, 1);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM laps').get().n, 1);
  // (one win of a prize per device)
  db.sqlite.exec("INSERT INTO prizes (id, reward, event, device, won_at) VALUES ('a', 'drd', 'doomsday', 'dev1', 1)");
  assert.throws(() => db.sqlite.exec("INSERT INTO prizes (id, reward, event, device, won_at) VALUES ('b', 'drd', 'doomsday', 'dev1', 2)"));
});

test('wallets come with 0006, on top of a live database (players, saves and prizes kept)', async () => {
  const db = createD1();
  await migrate(db, MIGRATIONS.slice(0, 5));
  db.sqlite.exec("INSERT INTO players (id, google_sub, created_at, last_seen) VALUES ('early', 's', 1, 1)");
  db.sqlite.exec("INSERT INTO prizes (id, reward, event, device, won_at) VALUES ('a', 'drd', 'doomsday', 'dev1', 1)");
  assert.deepEqual(await migrate(db, MIGRATIONS.slice(0, 6)), ['0006_wallets']);
  for (const t of ['wallets', 'wallet_ops', 'race_tickets']) assert.ok(tables(db).includes(t), t);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM players').get().n, 1);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM prizes').get().n, 1);
  // (an op is kept once per wallet: a retry can't apply it twice)
  db.sqlite.exec("INSERT INTO wallet_ops (wallet_id, op_id, kind, delta, balance, result, at) VALUES ('p:early', 'op1', 'daily', 200, 200, '{}', 1)");
  assert.throws(() => db.sqlite.exec("INSERT INTO wallet_ops (wallet_id, op_id, kind, delta, balance, result, at) VALUES ('p:early', 'op1', 'daily', 200, 400, '{}', 2)"));
});

test('notices come with 0007, on top of a live database (its players kept, none with a notice)', async () => {
  const db = createD1();
  await migrate(db, MIGRATIONS.slice(0, 6));
  db.sqlite.exec("INSERT INTO players (id, google_sub, created_at, last_seen) VALUES ('early', 's', 1, 1)");
  assert.deepEqual(await migrate(db, MIGRATIONS.slice(0, 7)), ['0007_notices']);
  assert.deepEqual({ ...db.sqlite.prepare('SELECT id, notice FROM players').get() }, { id: 'early', notice: null });
});

test('migrating again changes nothing', async () => {
  const db = createD1();
  await migrate(db);
  assert.deepEqual(await migrate(db), []);
});

test('a new migration is applied on top of the old ones', async () => {
  const db = createD1();
  await migrate(db);
  const extra = { id: '9999_test', statements: ['CREATE TABLE extra (x INTEGER)'] };
  assert.deepEqual(await migrate(db, [...MIGRATIONS, extra]), ['9999_test']);
  assert.ok(tables(db).includes('extra'));
});

test('a migration that fails leaves nothing half done, and is tried again', async () => {
  const db = createD1();
  const broken = { id: '0001_broken', statements: ['CREATE TABLE half (x INTEGER)', 'THIS IS NOT SQL'] };
  await assert.rejects(ensureSchema(db, [broken]));
  assert.ok(!tables(db).includes('half'));
  // (the failure isn't remembered: the next request tries again)
  await assert.rejects(ensureSchema(db, [broken]));
});

test('deleting a player deletes their save (foreign key)', async () => {
  const db = createD1();
  await migrate(db);
  db.sqlite.exec("INSERT INTO players (id, google_sub, created_at, last_seen) VALUES ('p', 's', 1, 1)");
  db.sqlite.exec("INSERT INTO saves (player_id, rev, data, updated_at) VALUES ('p', 1, '{}', 1)");
  db.sqlite.exec("DELETE FROM players WHERE id = 'p'");
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM saves').get().n, 0);
});

test('crews come with 0008, on top of a live database (players and wallets kept)', async () => {
  const db = createD1();
  await migrate(db, MIGRATIONS.slice(0, 7));
  db.sqlite.exec("INSERT INTO players (id, google_sub, created_at, last_seen) VALUES ('early', 's', 1, 1)");
  db.sqlite.exec("INSERT INTO wallets (id, rev, profile, challenges, created_at, updated_at) VALUES ('p:early', 1, '{}', '{}', 1, 1)");
  assert.deepEqual(await migrate(db, MIGRATIONS.slice(0, 8)), ['0008_crews']);
  assert.ok(tables(db).includes('crews'));
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM players').get().n, 1);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM wallets').get().n, 1);
});

test('the leaderboards’ ladders come with 0009, on top of a live database (laps kept)', async () => {
  const db = createD1();
  await migrate(db, MIGRATIONS.slice(0, 8));
  db.sqlite.exec("INSERT INTO laps (week, track, who, nick, ms, at) VALUES (1, 'cyber', 'd:x', 'n', 70000, 1)");
  assert.deepEqual(await migrate(db, MIGRATIONS.slice(0, 9)), ['0009_lap_ladders']);
  assert.ok(tables(db).includes('lap_ladders'));
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM laps').get().n, 1);
});

test('0010 drops the ledger’s index on `at`; the ledger stays', async () => {
  const db = createD1();
  await migrate(db, MIGRATIONS.slice(0, 9));
  db.sqlite.exec("INSERT INTO wallet_ops (wallet_id, op_id, kind, delta, balance, result, at) VALUES ('g:x', 'op', 'nick', 0, 0, '{}', 1)");
  assert.deepEqual(await migrate(db, MIGRATIONS.slice(0, 10)), ['0010_ledger_index']);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM sqlite_schema WHERE name = 'wallet_ops_at'").get().n, 0);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM wallet_ops').get().n, 1);
});
