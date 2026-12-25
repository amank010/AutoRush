/**
 * D1 bills every row a query looks at (5 million a day on the Free plan, used
 * up on 25 Dec 2026): what the game asks for must not read whole tables.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './helpers/d1.js';
import { migrate } from '../src/db/migrate.js';
import * as laps from '../src/db/laps.js';
import * as prizes from '../src/db/prizes.js';
import * as wallets from '../src/db/wallets.js';

/** A database that notes each query's plan: [{ sql, plan: ['SEARCH laps USING …', …] }]. */
async function planned() {
  const db = createD1();
  await migrate(db);
  const seen = [];
  const spy = {
    ...db,
    prepare(sql) {
      seen.push({ sql, plan: db.sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((r) => r.detail) });
      return db.prepare(sql);
    },
  };
  return { db, spy, seen };
}

test('prizes: a device’s wins and an account’s are found by index, never by reading every win', async () => {
  const { db, spy, seen } = await planned();
  const win = (id, reward, device, playerId, wonAt) => prizes.add(db, { id, reward, event: 'christmas', device, playerId, wonAt });
  await win('a', 'taara', 'dev1', null, 5);
  await win('b', 'taara', 'dev2', 'ann', 3);
  await win('c', 'drd', 'dev1', null, 4);
  await win('d', 'barasingha', 'dev3', null, 1);

  // a win on this device or by this account, the earlier first; neither: null
  assert.equal((await prizes.find(spy, { reward: 'taara', device: 'dev1', playerId: 'ann' })).id, 'b');
  assert.equal((await prizes.find(spy, { reward: 'taara', device: 'dev1' })).id, 'a');
  assert.equal(await prizes.find(spy, { reward: 'taara', device: 'dev3' }), null);
  // signed in on dev1: its guest wins join the account (nobody else's do), then each prize's earliest
  await prizes.adopt(spy, 'dev1', 'ann');
  assert.deepEqual(db.sqlite.prepare('SELECT id, player_id AS p FROM prizes ORDER BY id').all().map((r) => [r.id, r.p]), [['a', 'ann'], ['b', 'ann'], ['c', 'ann'], ['d', null]]);
  assert.deepEqual((await prizes.mine(spy, { device: 'dev1', playerId: 'ann' })).map((p) => p.id), ['b', 'c']);
  assert.deepEqual((await prizes.mine(spy, { device: 'dev3' })).map((p) => p.id), ['d']);

  for (const { sql, plan } of seen) {
    for (const step of plan.filter((d) => /\bprizes\b/.test(d))) {
      // (every step names both columns of the device's index, or a known account)
      assert.match(step, /^SEARCH prizes USING INDEX (prizes_device \(reward=\? AND device=\?\)|prizes_player \(player_id=\?( AND reward=\?)?\))$/, sql);
    }
  }
  assert.ok(!seen.some(({ sql, plan }) => /^UPDATE/.test(sql) && plan.some((d) => d.includes('prizes_player'))), 'adopt must not go through every guest’s win');
});

const WEEK = 100;
const NOW = 1_800_000_000_000;
/** `n` racers on cyber, 10 ms apart from 60 s, every 5th in Indonesia; some share a time. */
function fill(db, n) {
  const add = db.sqlite.prepare("INSERT INTO laps (week, track, who, nick, country, auto, ms, at) VALUES (?, 'cyber', ?, 'n', ?, 'classic', ?, ?)");
  for (let i = 0; i < n; i++) add.run(WEEK, `d:${i}`, i % 5 ? 'IN' : 'ID', 60_000 + Math.floor(i / 3) * 30, i);
}

test('a racer’s place on a big board is right, and found without counting the whole board', async () => {
  const { db, spy, seen } = await planned();
  fill(db, 1000);
  const place = (country, i, now = NOW) => laps.standing(spy, { week: WEEK, track: 'cyber', who: `d:${i}`, country, now });
  // (the first one makes the ladder; every place on it is the true one, equal laps too: by who got there first)
  for (const i of [0, 1, 49, 50, 51, 150, 151, 152, 500, 998, 999]) {
    const { me, total } = await place(null, i);
    assert.deepEqual([me.rank, total], [i + 1, 1000]);
  }
  assert.deepEqual([(await place('ID', 500)).me.rank, (await place('ID', 500)).total], [101, 200]);
  assert.deepEqual(await place('ID', 501), { me: null, total: 200 }); // (an Indian racer isn't on Indonesia's board)
  assert.deepEqual(await place(null, 5000), { me: null, total: 1000 });
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM lap_ladders').get().n, 2);
  // the whole board was read once for the world and once for Indonesia, though many asked
  const whole = seen.filter(({ sql }) => /^SELECT ms FROM laps/.test(sql));
  assert.equal(whole.length, 2);
  // and each place counts only between a rung and the racer's own time
  const counts = seen.filter(({ sql }) => /^SELECT COUNT/.test(sql));
  assert.ok(counts.length > 10);
  for (const { sql, plan } of counts) assert.match(plan.join(), /ms>\? AND ms<\?/, sql);
});

test('a big board’s ladder is made again once it is old; a small board is always counted', async () => {
  const { db, spy } = await planned();
  fill(db, 300);
  const who = 'd:299';
  const at = (now) => laps.standing(spy, { week: WEEK, track: 'cyber', who, now });
  assert.deepEqual([(await at(NOW)).me.rank, (await at(NOW)).total], [300, 300]);
  // ten new racers, quicker than everyone: known to the ladder when it is next made
  const add = db.sqlite.prepare("INSERT INTO laps (week, track, who, nick, ms, at) VALUES (?, 'cyber', ?, 'n', 50000, 1)");
  for (let i = 0; i < 10; i++) add.run(WEEK, `d:new${i}`);
  assert.equal((await at(NOW + 300 * laps.LADDER_MS - 1)).total, 300);
  const fresh = await at(NOW + 300 * laps.LADDER_MS);
  assert.deepEqual([fresh.me.rank, fresh.total], [310, 310]);

  const small = await planned();
  fill(small.db, 60);
  const last = () => laps.standing(small.spy, { week: WEEK, track: 'cyber', who: 'd:59', now: NOW });
  assert.deepEqual([(await last()).me.rank, (await last()).total], [60, 60]);
  small.db.sqlite.exec(`INSERT INTO laps (week, track, who, nick, ms, at) VALUES (${WEEK}, 'cyber', 'd:new', 'n', 50000, 1)`);
  assert.deepEqual([(await last()).me.rank, (await last()).total], [61, 61]);
  assert.equal(small.db.sqlite.prepare('SELECT COUNT(*) AS n FROM lap_ladders').get().n, 0);
  // old weeks' ladders go with their laps
  await laps.prune(db, WEEK + laps.KEEP_WEEKS);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM lap_ladders').get().n, 0);
});

test('the ledger’s old ops are cleared from the oldest, a bounded number at a time', async () => {
  const { db, spy, seen } = await planned();
  const add = db.sqlite.prepare("INSERT INTO wallet_ops (wallet_id, op_id, kind, delta, balance, result, at) VALUES ('g:x', ?, 'nick', 0, 0, '{}', ?)");
  const old = NOW - (wallets.KEEP_OPS_DAYS + 1) * 86_400_000;
  const extra = 5;
  for (let i = 0; i < wallets.PRUNE_ROWS + extra; i++) add.run(`old${i}`, old);
  for (let i = 0; i < 20; i++) add.run(`new${i}`, NOW - 1000);
  const left = () => db.sqlite.prepare("SELECT SUM(op_id LIKE 'old%') AS old, SUM(op_id LIKE 'new%') AS new FROM wallet_ops").get();
  await wallets.prune(spy, NOW);
  assert.deepEqual({ ...left() }, { old: extra, new: 20 });
  await wallets.prune(spy, NOW);
  assert.deepEqual({ ...left() }, { old: 0, new: 20 });
  await wallets.prune(spy, NOW);
  assert.deepEqual({ ...left() }, { old: 0, new: 20 });
  // (the rows to clear are picked by rowid, a LIMIT of them; the table itself is never scanned for them)
  const steps = seen.at(-1).plan;
  assert.ok(steps.some((d) => /^SEARCH wallet_ops USING INTEGER PRIMARY KEY/.test(d)), steps.join('; '));
});
