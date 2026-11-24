import test from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/worker.js';
import { createD1 } from './helpers/d1.js';
import { migrate } from '../src/db/migrate.js';
import { istMidnight, overview } from '../src/db/stats.js';

const ADMIN = 'an-admin-password-that-is-long-enough-123';
const DAY = 86_400_000;
const admin = (api, path, token = ADMIN) => api.call('GET', path, { headers: token ? { authorization: `Bearer ${token}` } : {} });

// ---------------------------------------------------------------- the addresses

test('without an ADMIN_TOKEN (or a short one) the admin addresses don’t exist', async () => {
  for (const env of [{}, { ADMIN_TOKEN: 'short' }]) {
    const api = await startApi({ env });
    assert.equal((await api.call('GET', '/api/admin')).status, 404);
    assert.equal((await admin(api, '/api/admin/stats', 'short')).status, 404);
  }
});

test('the admin page: no data in it, never cached, indexed or framed', async () => {
  const api = await startApi({ env: { ADMIN_TOKEN: ADMIN } });
  await api.signIn({ sub: 'g-1', email: 'someone@example.com' });
  const { default: worker } = await import('../src/index.js');
  const res = await worker.fetch(new Request('http://127.0.0.1/api/admin'), api.env, {});
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(res.headers.get('x-robots-tag'), /noindex/);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  const html = await res.text();
  assert.ok(html.includes('/api/admin/stats'));
  assert.ok(!html.includes('someone@example.com'));
});

test('the stats need the admin password', async () => {
  const api = await startApi({ env: { ADMIN_TOKEN: ADMIN } });
  const none = await admin(api, '/api/admin/stats', null);
  assert.equal(none.status, 401);
  assert.equal(none.body.error.code, 'bad_admin_token');
  assert.equal((await admin(api, '/api/admin/stats', ADMIN + 'x')).status, 401);
  // (a player's session token is no admin password)
  const { token } = await api.signIn();
  assert.equal((await admin(api, '/api/admin/stats', token)).status, 401);
  const ok = await admin(api, '/api/admin/stats');
  assert.equal(ok.status, 200);
  assert.equal(ok.body.totals.players, 1);
  assert.equal(ok.headers.get('cache-control'), 'no-store');
});

test('a sign-in says whether it made a new account', async () => {
  const api = await startApi();
  assert.equal((await api.signIn({ sub: 'g-new' })).created, true);
  assert.equal((await api.signIn({ sub: 'g-new' })).created, false);
  assert.equal((await api.signIn({ sub: 'g-other' })).created, true);
});

// ---------------------------------------------------------------- the numbers

/** A database with these players: [{ email, created, seen, data? }] (times in ms). */
async function seeded(players) {
  const db = createD1();
  await migrate(db);
  players.forEach((p, i) => {
    db.sqlite.prepare('INSERT INTO players (id, google_sub, email, created_at, last_seen) VALUES (?, ?, ?, ?, ?)').run(`p${i}`, `g${i}`, p.email, p.created, p.seen ?? p.created);
    if (p.data) db.sqlite.prepare('INSERT INTO saves (player_id, rev, data, updated_at) VALUES (?, 1, ?, ?)').run(`p${i}`, JSON.stringify(p.data), p.created);
  });
  return db;
}

test('India’s calendar day: midnight there is 18:30 the day before in UTC', () => {
  const now = Date.parse('2026-11-25T02:00:00+05:30');
  assert.equal(new Date(istMidnight(now)).toISOString(), '2026-11-24T18:30:00.000Z');
});

test('totals: everyone, new today and this week, and who played today and this week (India’s days)', async () => {
  const now = Date.parse('2026-11-25T02:00:00+05:30');
  const at = (iso) => Date.parse(iso);
  const db = await seeded([
    { email: 'a@x.in', created: at('2026-11-25T00:30:00+05:30') }, // just after midnight in India: today
    { email: 'b@x.in', created: at('2026-11-24T23:30:00+05:30'), seen: at('2026-11-25T01:00:00+05:30') }, // yesterday, played today
    { email: 'c@x.in', created: at('2026-11-19T12:00:00+05:30') }, // 6 days ago: this week
    { email: 'd@x.in', created: at('2026-11-18T12:00:00+05:30') }, // 7 days ago: not
  ]);
  const o = await overview(db, now);
  assert.equal(o.today, '2026-11-25');
  assert.deepEqual(o.totals, { players: 4, newToday: 1, newWeek: 3, activeToday: 2, activeWeek: 3 });
});

test('sign-ups per day: 30 days, oldest first, the empty ones as 0, each on its India date', async () => {
  const now = Date.parse('2026-11-25T02:00:00+05:30');
  const db = await seeded([
    { email: 'a@x.in', created: Date.parse('2026-11-25T00:30:00+05:30') },
    { email: 'b@x.in', created: Date.parse('2026-11-24T23:30:00+05:30') },
    { email: 'c@x.in', created: Date.parse('2026-11-24T08:00:00+05:30') },
    { email: 'old@x.in', created: Date.parse('2026-09-01T08:00:00+05:30') }, // (before the 30 days)
  ]);
  const { daily } = await overview(db, now);
  assert.equal(daily.length, 30);
  assert.deepEqual(daily.at(-1), { day: '2026-11-25', signups: 1 });
  assert.deepEqual(daily.at(-2), { day: '2026-11-24', signups: 2 });
  assert.equal(daily[0].day, '2026-10-27');
  assert.equal(daily.reduce((sum, d) => sum + d.signups, 0), 3);
});

test('the newest players first, and the top players by points earned', async () => {
  const now = Date.parse('2026-11-25T02:00:00+05:30');
  const save = (points, earned, name) => ({ v: 1, name, profile: { points, earned, races: 3, wins: 1 } });
  const db = await seeded([
    { email: 'early@x.in', created: now - 3 * DAY, data: save(100, 9000, 'Old Hand') },
    { email: 'mid@x.in', created: now - 2 * DAY, data: save(5000, 5000, null) },
    { email: 'new@x.in', created: now - DAY }, // (no save yet)
  ]);
  const o = await overview(db, now);
  assert.deepEqual(o.latest.map((p) => p.email), ['new@x.in', 'mid@x.in', 'early@x.in']);
  assert.equal(o.latest[0].points, null);
  assert.equal(o.latest[2].name, 'Old Hand');
  assert.deepEqual(o.top.map((p) => [p.email, p.earned, p.points]), [['early@x.in', 9000, 100], ['mid@x.in', 5000, 5000]]);
});

test('an empty database is all zeros', async () => {
  const o = await overview(await seeded([]), Date.now());
  assert.deepEqual(o.totals, { players: 0, newToday: 0, newWeek: 0, activeToday: 0, activeWeek: 0 });
  assert.equal(o.daily.length, 30);
  assert.deepEqual(o.latest, []);
  assert.deepEqual(o.top, []);
});
