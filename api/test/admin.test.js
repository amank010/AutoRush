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

// ---------------------------------------------------------------- resetting a player caught editing

const post = (api, body, token = ADMIN) => api.call('POST', '/api/admin/reset', { body, headers: token ? { authorization: `Bearer ${token}` } : {} });
/** A signed-in player whose save says what an edited one would: { api, token, player }. */
async function editedPlayer(env = {}) {
  const api = await startApi({ env: { ADMIN_TOKEN: ADMIN, ...env } });
  const { token, player } = await api.signIn({ sub: 'g-edited', email: 'edited@example.com' });
  const profile = { v: 4, points: 4_866_256_895, earned: 453_470_848, races: 38, wins: 19, owned: ['classic', 'mumbai', 'sunshine', 'pink'], cityPurchases: { delhi: { price: 1, at: 1 } }, trackPurchases: {}, levels: { classic: { topSpeed: 5 } } };
  const put = await api.call('PUT', '/api/save', { token, body: { rev: 0, pushId: 'push-0001', data: { v: 1, profile, name: 'GameHacker' } } });
  assert.equal(put.status, 200);
  return { api, token, player };
}
const savedProfile = (api) => JSON.parse(api.db.sqlite.prepare('SELECT data FROM saves').get().data).profile;
const walletProfile = (api, id) => JSON.parse(api.db.sqlite.prepare('SELECT profile FROM wallets WHERE id = ?').get(`p:${id}`).profile);

test('a reset needs the admin password, a player and what to reset', async () => {
  const { api, token, player } = await editedPlayer();
  assert.equal((await post(api, { player: player.id, what: 'coins' }, null)).status, 401);
  assert.equal((await post(api, { player: player.id, what: 'coins' }, token)).status, 401); // (a player's session is no admin password)
  assert.equal((await post(api, { player: player.id, what: 'everything' })).status, 400);
  assert.equal((await post(api, { what: 'coins' })).status, 400);
  assert.equal((await post(api, { player: 'nobody', what: 'coins' })).status, 404);
  assert.equal(savedProfile(api).points, 4_866_256_895); // (nothing changed)
});

test('Zero coins: coins and earned to 0 in the save and the wallet (made now), what they unlocked kept, the ledger says what there was', async () => {
  const { api, player } = await editedPlayer();
  const r = await post(api, { player: player.id, what: 'coins' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.before, { points: 4_866_256_895, earned: 453_470_848, races: 38 });
  assert.deepEqual(r.body.after, { points: 0, earned: 0, races: 38 });
  for (const p of [savedProfile(api), walletProfile(api, player.id)]) {
    assert.equal(p.points, 0);
    assert.equal(p.earned, 0);
    assert.ok(p.owned.includes('pink'));
    assert.equal(p.levels.classic.topSpeed, 5);
  }
  const op = api.db.sqlite.prepare("SELECT kind, delta, balance, flags FROM wallet_ops WHERE kind = 'admin.reset'").get();
  assert.deepEqual({ ...op }, { kind: 'admin.reset', delta: -4_866_256_895, balance: 0, flags: 'reset:coins' });
  // the admin page shows it
  const top = (await admin(api, '/api/admin/stats')).body.top[0];
  assert.equal(top.id, player.id);
  assert.equal(top.points, 0);
  assert.equal(top.reset, 'coins');
});

test('Reset all: the whole progress back to a new player’s; the online name stays', async () => {
  const { api, player } = await editedPlayer();
  const r = await post(api, { player: player.id, what: 'all' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.after, { points: 0, earned: 0, races: 0 });
  for (const p of [savedProfile(api), walletProfile(api, player.id)]) {
    assert.equal(p.points, 0);
    assert.equal(p.races, 0);
    assert.ok(!p.owned.includes('pink'));
    assert.deepEqual(p.cityPurchases, {});
    assert.ok(!p.levels.classic?.topSpeed);
  }
  assert.equal(JSON.parse(api.db.sqlite.prepare('SELECT data FROM saves').get().data).name, 'GameHacker');
  assert.equal((await admin(api, '/api/admin/stats')).body.top[0].reset, 'all');
});

test('a reset made before wallets are on lasts: the move can’t bring the coins back, nor can the device’s copy once ECONOMY is on', async () => {
  const { api, token, player } = await editedPlayer();
  await post(api, { player: player.id, what: 'all' });
  // the player's device sends its edited copy again, as a game without wallets would
  await new Promise((r) => setTimeout(r, 1100));
  const rev = (await api.call('GET', '/api/save', { token })).body.save.rev;
  await api.call('PUT', '/api/save', { token, body: { rev, pushId: 'push-0002', data: { v: 1, profile: { v: 4, points: 9_999_999, earned: 9_999_999, races: 38, owned: ['classic', 'pink'] }, name: 'GameHacker' } } });
  // wallets on: the wallet is the reset one, whatever the save says
  api.env.ECONOMY = 'on';
  const w = (await api.call('GET', '/api/wallet', { token })).body.wallet;
  assert.equal(w.profile.points, 0);
  assert.ok(!w.profile.owned.includes('pink'));
  assert.equal((await api.call('GET', '/api/save', { token })).body.save.data.profile.points, 0);
  assert.equal(api.db.sqlite.prepare("SELECT COUNT(*) n FROM wallet_ops WHERE kind = 'import'").get().n, 0);
});

test('a reset of a player already on wallets: their wallet set back, and their next op starts from it', async () => {
  const { api, token, player } = await editedPlayer();
  api.env.ECONOMY = 'on';
  assert.equal((await api.call('GET', '/api/wallet', { token })).body.wallet.profile.points, 5_000 + 38 * 6_000); // (the move held it to what 38 races could earn)
  await post(api, { player: player.id, what: 'coins' });
  const w = (await api.call('GET', '/api/wallet', { token })).body.wallet;
  assert.equal(w.profile.points, 0);
  // a purchase it can't afford now is refused
  const day = Math.floor(Date.now() / 86_400_000);
  const buy = await api.call('POST', '/api/wallet/ops', { token, body: { day, ops: [{ id: 'op-buy-0001', kind: 'buy.track', args: { id: 'nh48' } }] } });
  assert.equal(buy.body.results[0].ok, false);
  assert.equal(buy.body.wallet.profile.points, 0);
});

test('a reset leaves the player a notice: with their save and at sign-in, until they close it, on every device', async () => {
  const { api, token, player } = await editedPlayer();
  assert.equal((await api.call('GET', '/api/save', { token })).body.notice, undefined); // (none before)
  await post(api, { player: player.id, what: 'all' });
  const { notice } = (await api.call('GET', '/api/save', { token })).body;
  assert.equal(notice.kind, 'reset');
  assert.equal(notice.what, 'all');
  assert.ok(Number.isSafeInteger(notice.at));
  // another device signing in hears it too
  const signIn = await api.signIn({ sub: 'g-edited', email: 'edited@example.com' });
  assert.deepEqual(signIn.notice, notice);
  // closing an older one leaves it; a bad request changes nothing; closing this one clears it everywhere
  assert.equal((await api.call('POST', '/api/account/notice', { token, body: { at: notice.at - 1 } })).status, 204);
  assert.deepEqual((await api.call('GET', '/api/save', { token })).body.notice, notice);
  assert.equal((await api.call('POST', '/api/account/notice', { token, body: { at: 'soon' } })).status, 400);
  assert.equal((await api.call('POST', '/api/account/notice', { body: { at: notice.at } })).status, 401);
  assert.equal((await api.call('POST', '/api/account/notice', { token, body: { at: notice.at } })).status, 204);
  assert.equal((await api.call('GET', '/api/save', { token })).body.notice, undefined);
  assert.equal((await api.signIn({ sub: 'g-edited', email: 'edited@example.com' })).notice, undefined);
  // a second reset brings a new one
  await post(api, { player: player.id, what: 'coins' });
  assert.equal((await api.call('GET', '/api/save', { token })).body.notice.what, 'coins');
});

test('the notice address is open to the Android app (CORS), like the save', async () => {
  const api = await startApi({ env: { APP_ORIGINS: 'https://localhost' } });
  const r = await api.call('OPTIONS', '/api/account/notice', { headers: { origin: 'https://localhost', 'access-control-request-method': 'POST' } });
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://localhost');
});
