import test from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/worker.js';
import { KEEP_PUSH_IDS } from '../src/db/saves.js';
import { MAX_SAVE_BYTES } from '../src/routes/save.js';
import { SIGN_IN_BONUS } from '../src/config.js';

const pid = (n = 0) => `push-${String(n).padStart(4, '0')}-abcdef`;
const DATA = { v: 1, profile: { points: 500, owned: ['dilli'] } };

/** A signed-in player and a way to save for them. */
async function signedIn(api, claims) {
  const { token, player } = await api.signIn(claims);
  const put = (rev, data, pushId = pid(rev)) => api.call('PUT', '/api/save', { token, body: { rev, data, pushId } });
  const get = () => api.call('GET', '/api/save', { token });
  return { token, player, put, get };
}

// ---------------------------------------------------------------- the API itself

test('GET /api/health answers without touching the database', async () => {
  const api = await startApi({ env: { DB: undefined } });
  const res = await api.call('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true });
});

test('GET /api/config says whether sign-in is on, with the Google client id', async () => {
  const api = await startApi();
  const on = await api.call('GET', '/api/config');
  assert.deepEqual(on.body, { signIn: true, googleClientId: 'test-client.apps.googleusercontent.com', signInBonus: SIGN_IN_BONUS });
  assert.match(on.headers.get('cache-control'), /max-age/);
  for (const missing of [{ DB: undefined }, { GOOGLE_CLIENT_ID: '' }, { SESSION_SECRET: 'too-short' }]) {
    const off = await (await startApi({ env: missing })).call('GET', '/api/config');
    assert.deepEqual(off.body, { signIn: false, googleClientId: null, signInBonus: 0 }, JSON.stringify(missing));
  }
});

test('GET /api/where says the country and state Cloudflare puts the player in, to any page, keeping nothing', async () => {
  const api = await startApi({ env: { DB: undefined } });
  const tn = await api.call('GET', '/api/where', { headers: { 'cf-ipcountry': 'in', 'cf-region-code': 'TN', origin: 'https://www.crazygames.com' } });
  assert.equal(tn.status, 200);
  assert.deepEqual(tn.body, { country: 'IN', region: 'TN' });
  assert.equal(tn.headers.get('access-control-allow-origin'), '*');
  assert.match(tn.headers.get('cache-control'), /private/);
  // (nothing known, or nonsense: nulls)
  const none = await api.call('GET', '/api/where', { headers: { 'cf-region-code': '<script>' } });
  assert.deepEqual(none.body, { country: null, region: null });
});

test('until it is set up, every account address answers 503 not_configured', async () => {
  const api = await startApi({ env: { SESSION_SECRET: '' } });
  for (const [method, path] of [['POST', '/api/auth/google'], ['GET', '/api/save'], ['PUT', '/api/save'], ['DELETE', '/api/account']]) {
    const res = await api.call(method, path, { body: method === 'POST' || method === 'PUT' ? {} : undefined });
    assert.equal(res.status, 503, `${method} ${path}`);
    assert.equal(res.body.error.code, 'not_configured');
  }
});

test('unknown addresses and methods get JSON errors', async () => {
  const api = await startApi();
  const missing = await api.call('GET', '/api/nope');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'not_found');
  const wrong = await api.call('POST', '/api/save', { body: {} });
  assert.equal(wrong.status, 405);
  assert.equal(wrong.headers.get('allow'), 'GET, PUT');
});

test('anything outside /api/ is handed to the static assets', async () => {
  const api = await startApi();
  api.env.ASSETS = { fetch: async (req) => new Response(`asset ${new URL(req.url).pathname}`) };
  const { default: worker } = await import('../src/index.js');
  const res = await worker.fetch(new Request('http://127.0.0.1/about.html'), api.env, {});
  assert.equal(await res.text(), 'asset /about.html');
});

test('answers are never cached and say what they are', async () => {
  const api = await startApi();
  const { token } = await api.signIn();
  const res = await api.call('GET', '/api/save', { token });
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

// ---------------------------------------------------------------- signing in

test('the first sign-in creates the player; the next one finds them again', async () => {
  const api = await startApi();
  const first = await api.signIn({ sub: 'g-1', email: 'old@example.com' });
  assert.ok(first.token);
  assert.match(first.player.id, /^[0-9a-f-]{36}$/);
  assert.equal(first.player.email, 'old@example.com');
  assert.equal(first.player.name, 'Test Racer');
  assert.equal(first.player.givenName, 'Test');
  assert.equal(first.save, null);
  const again = await api.signIn({ sub: 'g-1', email: 'new@example.com' });
  assert.equal(again.player.id, first.player.id);
  assert.equal(again.player.since, first.player.since);
  assert.equal(again.player.email, 'new@example.com'); // (people change their email)
  assert.equal(api.db.sqlite.prepare('SELECT COUNT(*) AS n FROM players').get().n, 1);
});

test('only the Google id and email are stored, never the name or picture', async () => {
  const api = await startApi();
  await api.signIn({ sub: 'g-1', name: 'Real Name', picture: 'https://lh3.googleusercontent.com/me' });
  const row = api.db.sqlite.prepare('SELECT * FROM players').get();
  assert.deepEqual(Object.keys(row).sort(), ['bonus_at', 'created_at', 'email', 'google_sub', 'id', 'last_seen', 'notice', 'token_gen']); // (notice: what the admin did, never who: migrations/0007)
  assert.ok(!JSON.stringify(row).includes('Real Name'));
});

test('two Google accounts are two players', async () => {
  const api = await startApi();
  const a = await api.signIn({ sub: 'g-a' });
  const b = await api.signIn({ sub: 'g-b' });
  assert.notEqual(a.player.id, b.player.id);
});

test('the sign-in bonus is paid once per account, and only to a game that asks for it', async () => {
  const api = await startApi();
  const signIn = async (sub, extra = {}) => {
    const res = await api.call('POST', '/api/auth/google', { body: { credential: await api.idToken({ sub }), ...extra } });
    assert.equal(res.status, 200);
    return res.body;
  };
  assert.equal(SIGN_IN_BONUS, 500);
  // an older copy of the game doesn't ask (it couldn't add the points): it stays owed
  assert.equal((await signIn('g-bonus')).bonus, 0);
  assert.equal((await signIn('g-bonus', { bonus: 'yes' })).bonus, 0);
  const first = await signIn('g-bonus', { bonus: true });
  assert.equal(first.bonus, SIGN_IN_BONUS);
  assert.equal(first.created, false); // (paid to an account made before, on its next sign-in)
  // never again for that account, on this device or any other
  assert.equal((await signIn('g-bonus', { bonus: true })).bonus, 0);
  // a new account gets its own on its first sign-in
  const other = await signIn('g-bonus-2', { bonus: true });
  assert.equal(other.created, true);
  assert.equal(other.bonus, SIGN_IN_BONUS);
  const paid = api.db.sqlite.prepare('SELECT COUNT(*) AS n FROM players WHERE bonus_at IS NOT NULL').get().n;
  assert.equal(paid, 2);
});

test('two sign-ins to one account at the same moment: only one gets the bonus', async () => {
  const api = await startApi();
  await api.signIn({ sub: 'g-race' }); // (the account exists; the bonus isn't paid yet)
  const tokens = await Promise.all([api.idToken({ sub: 'g-race' }), api.idToken({ sub: 'g-race' }), api.idToken({ sub: 'g-race' })]);
  const answers = await Promise.all(tokens.map((credential) => api.call('POST', '/api/auth/google', { body: { credential, bonus: true } })));
  assert.deepEqual(answers.map((res) => res.status), [200, 200, 200]);
  assert.deepEqual(answers.map((res) => res.body.bonus).sort((a, b) => a - b), [0, 0, SIGN_IN_BONUS]);
});

test('a bad credential is refused with 401 bad_credential', async () => {
  const api = await startApi();
  for (const credential of ['nonsense', await api.idToken({ aud: 'someone-else' }), await api.idToken({ exp: 1 })]) {
    const res = await api.call('POST', '/api/auth/google', { body: { credential } });
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, 'bad_credential');
  }
});

test('the test keys are not trusted for a request to the live site', async () => {
  const api = await startApi();
  // (on autorush.autos it would have to be one of Google's real keys: none of ours passes)
  const realKeys = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ keys: [] }), { headers: { 'cache-control': 'max-age=60' } });
  try {
    const res = await api.call('POST', '/api/auth/google', { host: 'autorush.autos', body: { credential: await api.idToken() } });
    assert.equal(res.status, 401);
  } finally {
    globalThis.fetch = realKeys;
  }
});

test('a sign-in body must be JSON with a credential', async () => {
  const api = await startApi();
  assert.equal((await api.call('POST', '/api/auth/google', { body: {} })).status, 400);
  assert.equal((await api.call('POST', '/api/auth/google', { body: 'not json', headers: { 'content-type': 'application/json' } })).status, 400);
  assert.equal((await api.call('POST', '/api/auth/google', { body: 'x', headers: { 'content-type': 'text/plain' } })).status, 415);
});

// ---------------------------------------------------------------- the save

test('the save is private: no token, a bad token or another secret all get 401 signed_out', async () => {
  const api = await startApi();
  const { token } = await api.signIn();
  assert.equal((await api.call('GET', '/api/save')).status, 401);
  assert.equal((await api.call('GET', '/api/save', { token: token.slice(0, -2) + 'xx' })).status, 401);
  const otherSecret = await startApi({ env: { SESSION_SECRET: 'another-secret-that-is-also-long-enough-0000' } });
  const res = await otherSecret.call('GET', '/api/save', { token });
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, 'signed_out');
});

test('the first save is written over revision 0 and read back exactly', async () => {
  const api = await startApi();
  const me = await signedIn(api);
  assert.deepEqual((await me.get()).body, { save: null });
  const put = await me.put(0, DATA, pid(1));
  assert.equal(put.status, 200);
  assert.deepEqual(put.body, { rev: 1 });
  assert.deepEqual((await me.get()).body.save, { rev: 1, data: DATA, pushIds: [pid(1)] });
});

test('a save over an old revision is refused with the newer save, to merge', async () => {
  const api = await startApi();
  const me = await signedIn(api);
  await me.put(0, DATA);
  api.db.sqlite.exec('UPDATE saves SET updated_at = 0'); // (as if a while had passed)
  const stale = await me.put(0, { v: 1, other: true });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error.code, 'conflict');
  assert.deepEqual(stale.body.save, { rev: 1, data: DATA, pushIds: [pid(0)] });
  // merging and saving over revision 1 works
  assert.deepEqual((await me.put(1, { v: 1, merged: true })).body, { rev: 2 });
});

test('two devices saving their first copy at once: one wins, the other must merge', async () => {
  const api = await startApi();
  const me = await signedIn(api);
  const [a, b] = await Promise.all([me.put(0, { v: 1, a: 1 }, pid(1)), me.put(0, { v: 1, b: 1 }, pid(2))]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
});

test('saving more than once a second is refused with 429 and Retry-After', async () => {
  const api = await startApi();
  const me = await signedIn(api);
  await me.put(0, DATA);
  const quick = await me.put(1, DATA);
  assert.equal(quick.status, 429);
  assert.equal(quick.body.error.code, 'too_soon');
  assert.equal(quick.headers.get('retry-after'), '1');
});

test(`a save remembers its last ${KEEP_PUSH_IDS} write ids`, async () => {
  const api = await startApi();
  const me = await signedIn(api);
  for (let rev = 0; rev < KEEP_PUSH_IDS + 3; rev++) {
    api.db.sqlite.exec('UPDATE saves SET updated_at = 0');
    assert.equal((await me.put(rev, { v: 1, n: rev }, pid(rev))).status, 200);
  }
  const { pushIds } = (await me.get()).body.save;
  assert.equal(pushIds.length, KEEP_PUSH_IDS);
  assert.equal(pushIds.at(-1), pid(KEEP_PUSH_IDS + 2));
});

test('bad saves are refused: missing fields, wrong types, odd write ids, too big', async () => {
  const api = await startApi();
  const { token } = await signedIn(api);
  const put = (body) => api.call('PUT', '/api/save', { token, body });
  for (const body of [{}, { rev: -1, data: {}, pushId: pid() }, { rev: 0, data: [], pushId: pid() }, { rev: 0, data: {}, pushId: 'x' }, { rev: 1.5, data: {}, pushId: pid() }, { rev: 0, data: {}, pushId: 'has spaces in it' }]) {
    assert.equal((await put(body)).status, 400, JSON.stringify(body));
  }
  const big = await put({ rev: 0, data: { blob: 'x'.repeat(MAX_SAVE_BYTES) }, pushId: pid() });
  assert.equal(big.status, 413);
});

test('reading the save notes the visit, at most once an hour', async () => {
  const api = await startApi();
  const me = await signedIn(api);
  api.db.sqlite.exec('UPDATE players SET last_seen = 0');
  await me.get();
  await api.settle();
  const seen = api.db.sqlite.prepare('SELECT last_seen FROM players').get().last_seen;
  assert.ok(seen > Date.now() - 60_000);
  await me.get();
  await api.settle();
  assert.equal(api.db.sqlite.prepare('SELECT last_seen FROM players').get().last_seen, seen);
});

test('an old session token is swapped for a fresh one when the save is read', async () => {
  const api = await startApi();
  const me = await signedIn(api);
  assert.equal((await me.get()).body.token, undefined);
  const { signSession } = await import('../src/auth/session.js');
  const old = await signSession({ playerId: me.player.id, gen: 0 }, api.env.SESSION_SECRET, Date.now() - 30 * 86_400_000);
  const renewed = await api.call('GET', '/api/save', { token: old });
  assert.equal(renewed.status, 200);
  assert.ok(renewed.body.token);
  assert.equal((await api.call('GET', '/api/save', { token: renewed.body.token })).status, 200);
});

// ---------------------------------------------------------------- deleting the account

test('deleting the account removes the player and their save, and signs every device out', async () => {
  const api = await startApi();
  const me = await signedIn(api, { sub: 'g-del' });
  await me.put(0, DATA);
  const phone = await api.signIn({ sub: 'g-del' }); // (the same account on a second device)
  const res = await api.call('DELETE', '/api/account', { token: me.token });
  assert.equal(res.status, 204);
  assert.equal(api.db.sqlite.prepare('SELECT COUNT(*) AS n FROM players').get().n, 0);
  assert.equal(api.db.sqlite.prepare('SELECT COUNT(*) AS n FROM saves').get().n, 0);
  assert.equal((await me.get()).status, 401);
  assert.equal((await api.call('GET', '/api/save', { token: phone.token })).status, 401);
  // signing in again starts a new, empty account (its bonus too: nothing of the old one is kept)
  const fresh = await api.signIn({ sub: 'g-del' });
  assert.notEqual(fresh.player.id, me.player.id);
  assert.equal(fresh.save, null);
  assert.equal(fresh.created, true);
});

test('raising the token generation signs every device out', async () => {
  const api = await startApi();
  const me = await signedIn(api);
  api.db.sqlite.exec('UPDATE players SET token_gen = token_gen + 1');
  assert.equal((await me.get()).status, 401);
  const again = await api.signIn();
  assert.equal((await api.call('GET', '/api/save', { token: again.token })).status, 200);
});
