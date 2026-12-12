import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { startApi } from './helpers/worker.js';
import { makePass } from '../src/routes/prizes.js';
import { PRIZES, CLAIM_GRACE_MS, PASS, passPrize } from '../../src/progress/prizes.js';

const KEY = 'prize-key-for-the-tests-0123456789';
const drd = PRIZES.find((p) => p.id === 'drd');
const DURING = drd.from + 3600_000;
const dev = (n) => `device-${String(n).padStart(15, '0')}`; // (22 characters, like src/net/device.js's)
const win = (n, extra = {}) => ({ reward: 'drd', device: dev(n), fight: { ms: 128_000, diff: 'hard' }, ...extra });
const start = (now = DURING, env = {}) => startApi({ env: { PRIZE_KEY: KEY, TEST_NOW: String(now), ...env } });
const claim = (api, body, { token, origin } = {}) => api.call('POST', '/api/prizes', { body, token, headers: origin ? { origin } : {} });
const list = (api, device, { token } = {}) => api.call('GET', `/api/prizes?${new URLSearchParams(device ? { device } : {})}`, { token });

/** The race server's check (server/app/prizes.py), in node: does this pass carry the key's signature? */
function signedWith(key, pass) {
  const m = PASS.exec(pass);
  if (!m) return false;
  const want = createHmac('sha256', key).update(`autorush-prize|${m[1]}|${m[2]}`).digest('base64url');
  return want === m[3];
}

test('the API signs a pass exactly as the race server checks it (server/tests/test_prizes.py)', async () => {
  assert.equal(await makePass(KEY, 'drd', 'AbCdEfGhIjKlMnOp'), 'drd.AbCdEfGhIjKlMnOp.o5Amf6aWuhSyXNWKt-P9ehANW-baKUPBmvI1jFD7pfw');
});

test('a win during the event is recorded once, and its pass is signed with the key', async () => {
  const api = await start();
  const r = await claim(api, win(1));
  assert.equal(r.status, 201);
  assert.equal(r.body.reward, 'drd');
  assert.equal(r.body.kept, false);
  assert.equal(r.body.at, DURING);
  assert.equal(passPrize(r.body.pass), 'drd');
  assert.ok(signedWith(KEY, r.body.pass));
  assert.ok(!signedWith('another-key-0123456789', r.body.pass));
  // the same device again (a game that never heard back): the same win, the same pass, no second row
  const again = await claim(api, win(1));
  assert.equal(again.status, 200);
  assert.equal(again.body.kept, true);
  assert.equal(again.body.pass, r.body.pass);
  const db = api.db.sqlite;
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM prizes').get().n, 1);
  // the device's id is never kept, only a hash of it
  const row = db.prepare('SELECT * FROM prizes').get();
  assert.notEqual(row.device, dev(1));
  assert.ok(!JSON.stringify(row).includes(dev(1)));
  assert.equal(JSON.parse(row.fight).ms, 128_000);
  // the device's wins, with their passes
  const mine = await list(api, dev(1));
  assert.deepEqual(mine.body.prizes, [{ reward: 'drd', pass: r.body.pass, at: DURING }]);
  assert.deepEqual((await list(api, dev(2))).body.prizes, []);
});

test('before the event, and after its grace, nothing new is recorded; a win already kept still answers', async () => {
  const early = await start(drd.from - 1);
  assert.equal((await claim(early, win(1))).status, 403);
  assert.equal((await claim(early, win(1))).body.error.code, 'closed');
  const late = await start(drd.until + CLAIM_GRACE_MS - 1);
  assert.equal((await claim(late, win(2))).status, 201); // (won in the last minute, sent later)
  const after = await start(drd.until + CLAIM_GRACE_MS);
  assert.equal((await claim(after, win(3))).body.error.code, 'closed');
  // (a later game asking again for a win it has: still its pass)
  after.env.TEST_NOW = String(DURING);
  const kept = await claim(after, win(4));
  assert.equal(kept.status, 201);
  after.env.TEST_NOW = String(drd.until + 30 * 86_400_000);
  assert.equal((await claim(after, win(4))).body.pass, kept.body.pass);
});

test('made-up prizes, bad devices and impossible fights are refused; without a key, it is switched off', async () => {
  const api = await start();
  assert.equal((await claim(api, win(1, { reward: 'classic' }))).body.error.code, 'bad_prize');
  assert.equal((await claim(api, win(1, { reward: 'moon' }))).body.error.code, 'bad_prize');
  assert.equal((await claim(api, win(1, { device: 'short' }))).status, 400);
  assert.equal((await claim(api, win(1, { fight: { ms: 900 } }))).body.error.code, 'bad_fight');
  assert.equal((await claim(api, win(1, { fight: null }))).body.error.code, 'bad_fight');
  assert.equal((await list(api, '')).status, 400);
  const off = await startApi({ env: { TEST_NOW: String(DURING) } });
  assert.equal((await claim(off, win(1))).status, 503);
  assert.equal((await claim(off, win(1))).body.error.code, 'not_configured');
  const short = await start(DURING, { PRIZE_KEY: 'too-short' });
  assert.equal((await claim(short, win(1))).status, 503);
});

test('TEST_NOW is honoured only for a request to this machine', async () => {
  const api = await start(DURING);
  // (the live site: its own clock, today, before the event)
  const r = await api.call('POST', '/api/prizes', { body: win(1), host: 'autorush.autos' });
  assert.equal(r.status, Date.now() >= drd.from && Date.now() < drd.until + CLAIM_GRACE_MS ? 201 : 403);
  const t = await api.call('GET', '/api/time', { host: 'autorush.autos' });
  assert.ok(Math.abs(t.body.now - Date.now()) < 5000);
  assert.equal((await api.call('GET', '/api/time')).body.now, DURING);
  assert.equal(t.headers.get('cache-control'), 'no-store');
});

test('a signed-in win follows the account to another device; a guest win joins the account on sign-in', async () => {
  const api = await start();
  const a = await api.signIn({ sub: 'google-a', email: 'a@example.com' });
  const won = await claim(api, win(1), { token: a.token });
  assert.equal(won.status, 201);
  // a new phone, signed in: the account's win, with the same pass
  const other = await list(api, dev(9), { token: a.token });
  assert.deepEqual(other.body.prizes.map((p) => p.pass), [won.body.pass]);
  // the new phone claiming again (its save says it won): the account's win, not a second one
  assert.equal((await claim(api, win(9), { token: a.token })).body.pass, won.body.pass);
  assert.equal(api.db.sqlite.prepare('SELECT COUNT(*) AS n FROM prizes').get().n, 1);
  // a guest wins on their phone, then signs in there: the win is the account's from then on
  const guest = await claim(api, win(5));
  const b = await api.signIn({ sub: 'google-b', email: 'b@example.com' });
  assert.deepEqual((await list(api, dev(5), { token: b.token })).body.prizes.map((p) => p.pass), [guest.body.pass]);
  assert.deepEqual((await list(api, dev(6), { token: b.token })).body.prizes.map((p) => p.pass), [guest.body.pass]);
  // nobody else's
  assert.deepEqual((await list(api, dev(7))).body.prizes, []);
  // the admin page's count
  const admin = await startApi({ env: { PRIZE_KEY: KEY, ADMIN_TOKEN: 'admin-token-long-enough-0123456789' } });
  admin.env.DB = api.env.DB;
  const stats = await admin.call('GET', '/api/admin/stats', { token: 'admin-token-long-enough-0123456789' });
  assert.deepEqual(stats.body.prizes.map((p) => [p.reward, p.wins, p.accounts]), [['drd', 2, 2]]);
});

test('deleting the account unlinks its wins: the winning device keeps its pass, the account is forgotten', async () => {
  const api = await start();
  const a = await api.signIn({ sub: 'google-a', email: 'a@example.com' });
  const won = await claim(api, win(1), { token: a.token });
  assert.equal((await api.call('DELETE', '/api/account', { token: a.token })).status, 204);
  const row = api.db.sqlite.prepare('SELECT player_id FROM prizes').get();
  assert.equal(row.player_id, null);
  assert.deepEqual((await list(api, dev(1))).body.prizes.map((p) => p.pass), [won.body.pass]);
});

test('any page may ask (the portals’ copies and the app): CORS for the prize and time addresses', async () => {
  const api = await start();
  const r = await claim(api, win(1), { origin: 'https://games.crazygames.com' });
  assert.equal(r.status, 201);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  const pre = await api.call('OPTIONS', '/api/prizes', { headers: { origin: 'https://app.autorush.autos', 'access-control-request-method': 'POST' } });
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get('access-control-allow-headers'), /content-type/);
  const t = await api.call('GET', '/api/time', { headers: { origin: 'https://app.autorush.autos' } });
  assert.equal(t.headers.get('access-control-allow-origin'), '*');
});
