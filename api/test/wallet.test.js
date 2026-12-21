import test from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/worker.js';
import { localDay, importState, IMPORT_PER_RACE, LOOSE_PER_DAY } from '../src/routes/wallet.js';
import { makePass } from '../src/routes/prizes.js';

const T0 = Date.UTC(2026, 11, 14, 6, 30); // (12:00 in India)
const DAY = localDay(new Request('http://x'), T0);
const KEY = 'prize-key-for-the-tests-0123456789';

const start = (economy = 'on', env = {}) => startApi({ env: { ECONOMY: economy, TEST_NOW: String(T0), PRIZE_KEY: KEY, ...env } });
let opN = 0;
const op = (kind, args = {}, extra = {}) => ({ id: `op-${String(++opN).padStart(6, '0')}`, kind, args, ...extra });
const send = (api, token, ops, day = DAY) => api.call('POST', '/api/wallet/ops', { token, body: { day, ops } });
const later = (api, ms) => (api.env.TEST_NOW = String(Number(api.env.TEST_NOW) + ms));

/** A device's progress as the game keeps it (progress/Profile.js's save). */
const progress = (extra = {}) => ({ v: 4, points: 3000, earned: 9000, races: 12, owned: ['classic', 'mumbai', 'sunshine'], cityPurchases: {}, trackPurchases: {}, ...extra });

/** One honest 3-lap race's report, as the game will send it (src/economy/settle.js readReport). */
const report = (extra = {}) => ({
  track: 'cyber',
  laps: 3,
  payLaps: 3,
  difficulty: 'normal',
  outcome: 'finish',
  position: 2,
  seconds: 230,
  tally: { overtake: { count: 4, points: 250 }, drift: { count: 2, points: 120 }, throttleKm: { count: 1, points: 100 }, lapLeader: { count: 1, points: 50 } },
  stats: { overtake: 4, throttleKm: 1, lapLeader: 1, driftM: 160, clean: 1 },
  ...extra,
});

async function guest(api, body = { profile: progress() }) {
  const r = await api.call('POST', '/api/wallet/guest', { body });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}

test('ECONOMY off (the default): no wallet addresses, and the config says nothing new', async () => {
  const api = await startApi();
  for (const [method, path] of [['GET', '/api/wallet'], ['POST', '/api/wallet/guest'], ['POST', '/api/wallet/ops'], ['POST', '/api/wallet/race'], ['POST', '/api/wallet/join']]) {
    assert.equal((await api.call(method, path, { body: method === 'POST' ? {} : undefined })).status, 404, path);
  }
  assert.equal('economy' in (await api.call('GET', '/api/config')).body, false);
  assert.equal((await (await start('shadow')).call('GET', '/api/config')).body.economy, 'shadow');
});

test("a guest's wallet starts from the device's progress, its coins held to what its races could earn", async () => {
  const api = await start();
  const fair = await guest(api);
  assert.equal(fair.wallet.profile.points, 3000);
  assert.equal(fair.wallet.profile.races, 12);
  const edited = await guest(api, { profile: progress({ points: 9_999_999, races: 3 }) });
  assert.equal(edited.wallet.profile.points, 5000 + 3 * IMPORT_PER_RACE);
  const flags = api.db.sqlite.prepare("SELECT flags FROM wallet_ops WHERE kind = 'import' AND balance = ?").get(5000 + 3 * IMPORT_PER_RACE).flags;
  assert.match(flags, /import:coins:9999999/);
  // (the same token reads it back)
  const again = await api.call('GET', '/api/wallet', { token: edited.token });
  assert.equal(again.body.wallet.profile.points, 23_000);
});

test('the move keeps every honest balance whole, and holds an edited one to what its races could earn', () => {
  // the admin page's top players on 21 Dec 2026 (earned, coins now, races): no names
  const honest = [
    [1_468_148, 979_308, 774],
    [1_395_930, 827_890, 698],
    [1_355_335, 506_428, 608],
    [1_186_885, 658_845, 309],
    [1_072_776, 441_951, 502],
    [1_039_259, 458_458, 265],
    [871_030, 181_010, 220],
    [831_477, 348_556, 387],
    [821_713, 230_334, 321],
    [783_800, 389_430, 477],
    [745_487, 440_257, 302],
  ];
  for (const [earned, points, races] of honest) {
    const { state, flags } = importState(progress({ earned, points, races }), null, DAY);
    assert.equal(state.profile.points, points, `${points} coins after ${races} races`);
    assert.deepEqual(flags, []);
  }
  // more coins than ever earned, or earnings no race pays: held to what an honest player with as many races could have
  const edited = [
    [453_470_848, 4_866_256_895, 38, 5_000 + 38 * IMPORT_PER_RACE],
    [100_011_810, 676_500, 6, 5_000 + 6 * IMPORT_PER_RACE],
    [10_059_139, 99_819_969, 30, 5_000 + 30 * IMPORT_PER_RACE],
    [1_039_906, 572_296, 12, 5_000 + 12 * IMPORT_PER_RACE],
    [933_624, 21_000_000_313_474, 370, 933_624 + 50_000], // (never more than it ever earned)
  ];
  for (const [earned, points, races, kept] of edited) {
    const { state, flags } = importState(progress({ earned, points, races }), null, DAY);
    assert.equal(state.profile.points, kept, `${points} coins after ${races} races`);
    assert.deepEqual(flags, [`import:coins:${points}`]);
  }
});

test('after the move, a new guest starts empty, whatever the device says', async () => {
  const api = await start('on', { ECONOMY_IMPORT_UNTIL: String(T0 - 1) });
  const g = await guest(api, { profile: progress({ points: 50_000 }) });
  assert.equal(g.wallet.profile.points, 0);
  assert.equal(g.wallet.profile.races, 0);
});

test('buying: the price is the rules\', a retry is answered once, and an amount from the game is never taken', async () => {
  const api = await start();
  const { token } = await guest(api, { profile: progress({ points: 1000 }) });
  const buy = op('buy.track', { id: 'nh48' });
  const r = await send(api, token, [buy]);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.results[0], { id: buy.id, ok: true, delta: -750, balance: 250 });
  assert.equal(r.body.wallet.profile.points, 250);
  assert.ok(r.body.wallet.profile.trackPurchases.nh48);
  // the game never heard back and sends it again: the same answer, not a second purchase
  const retry = await send(api, token, [buy]);
  assert.equal(retry.body.results[0].again, true);
  assert.equal(retry.body.wallet.profile.points, 250);
  // what a player could send from DevTools changes nothing
  const forged = await send(api, token, [op('bonus', {}, {}), op('buy.city', { id: 'delhi' }), op('add', { points: 1e6 })]);
  assert.deepEqual(forged.body.results.map((x) => x.ok), [false, false, false]);
  assert.equal(forged.body.wallet.profile.points, 250);
  assert.equal(api.db.sqlite.prepare("SELECT coins FROM wallets WHERE id LIKE 'g:%' AND coins = 250").get().coins, 250);
});

test('a race pays by the rules, once, and only as much as the time it took allows', async () => {
  const api = await start();
  const { token } = await guest(api, { profile: progress({ points: 0 }) });
  const t = await api.call('POST', '/api/wallet/race', { token, body: { track: 'cyber' } });
  assert.equal(t.status, 200);
  later(api, 240_000);
  const fin = op('race', { ticket: t.body.ticket, report: report() });
  const r = await send(api, token, [fin]);
  assert.equal(r.body.results[0].ok, true);
  const paid = r.body.results[0].total;
  assert.ok(paid >= 700 + 520, `paid ${paid}`); // (2nd place 700, the awards 520, no-scratch and any challenge on top)
  assert.equal(r.body.wallet.profile.points, paid);
  assert.equal(r.body.wallet.profile.races, 13);
  assert.equal(api.db.sqlite.prepare("SELECT flags FROM wallet_ops WHERE op_id = ?").get(fin.id).flags, '');
  // the same ticket again (a copied request, a new op id): no ticket now, so a loose race with its limits
  const copy = await send(api, token, [op('race', { ticket: t.body.ticket, report: report({ tally: { overtake: { count: 999, points: 999_999 } } }) })]);
  assert.ok(copy.body.results[0].total < 6000, `a made-up race paid ${copy.body.results[0].total}`);
  const flags = api.db.sqlite.prepare("SELECT flags FROM wallet_ops WHERE kind = 'race' ORDER BY rowid DESC LIMIT 1").get().flags;
  assert.match(flags, /overtake:count/);
});

test('a race finished quicker than the track allows pays nothing', async () => {
  const api = await start();
  const { token } = await guest(api);
  const t = await api.call('POST', '/api/wallet/race', { token, body: { track: 'cyber' } });
  later(api, 30_000); // (three laps of Cyber City can't be done in 30 s)
  const r = await send(api, token, [op('race', { ticket: t.body.ticket, report: report() })]);
  assert.deepEqual([r.body.results[0].ok, r.body.results[0].reason, r.body.results[0].delta], [false, 'too_fast', 0]);
});

test('races with no start: a few a day, each held to the loose limits', async () => {
  const api = await start();
  const { token } = await guest(api, { profile: progress({ points: 0 }) });
  const ops = Array.from({ length: LOOSE_PER_DAY + 2 }, () => op('race', { report: report({ seconds: 1800 }) }));
  const r = await send(api, token, ops);
  const ok = r.body.results.filter((x) => x.ok);
  assert.equal(ok.length, LOOSE_PER_DAY);
  assert.deepEqual(r.body.results.slice(-2).map((x) => x.reason), ['no_ticket', 'no_ticket']);
});

test('the daily gift: once a day, and a clock put forward or back changes nothing', async () => {
  const api = await start();
  const { token } = await guest(api, { profile: progress({ points: 0 }) });
  const a = await send(api, token, [op('daily')]);
  assert.equal(a.body.results[0].delta, 200);
  assert.equal((await send(api, token, [op('daily')], DAY + 5)).body.results[0].ok, false, 'five days ahead: taken as today');
  assert.equal((await send(api, token, [op('daily')], DAY - 1)).body.results[0].ok, false, 'a day back: still today');
  later(api, 86_400_000);
  assert.equal((await send(api, token, [op('daily')], DAY + 1)).body.results[0].ok, true, 'tomorrow');
});

test('the free box: what the game is told it holds is what the API rolls', async () => {
  const api = await start();
  const { token, wallet } = await guest(api, { profile: progress({ points: 0 }) });
  assert.ok(Number.isSafeInteger(wallet.box));
  const r = await send(api, token, [op('box')]);
  assert.equal(r.body.results[0].ok, true);
  assert.notEqual(r.body.wallet.box, wallet.box);
  assert.equal((await send(api, token, [op('box')])).body.results[0].ok, false, 'one every four hours');
});

test('an event pass is taken only if the API signed it', async () => {
  const api = await start();
  const { token } = await guest(api);
  const fake = 'drd.AbCdEfGhIjKlMnOp.' + 'x'.repeat(43);
  assert.equal((await send(api, token, [op('pass', { id: 'drd', pass: fake, at: T0 })])).body.results[0].ok, false);
  const real = await makePass(KEY, 'drd', 'AbCdEfGhIjKlMnOp');
  const r = await send(api, token, [op('pass', { id: 'drd', pass: real, at: T0 })]);
  assert.equal(r.body.results[0].ok, true);
  assert.ok(r.body.wallet.profile.owned.includes('drd'));
});

test("a signed-in player's wallet comes from their cloud save; a guest's joins it once", async () => {
  const api = await start('off'); // (the save made before wallets were kept)
  const { token } = await api.signIn({ sub: 'g-wallet' });
  await api.call('PUT', '/api/save', { token, body: { rev: 0, pushId: 'push-0001', data: { v: 1, profile: progress({ points: 4000, races: 20 }) } } });
  api.env.ECONOMY = 'on';
  const mine = await api.call('GET', '/api/wallet', { token });
  assert.equal(mine.body.wallet.profile.points, 4000);
  const g = await guest(api, { profile: progress({ points: 1500, races: 3, owned: ['classic', 'mumbai', 'sunshine', 'pink'] }) });
  const j = await api.call('POST', '/api/wallet/join', { token, body: { guest: g.token } });
  assert.equal(j.body.joined, true);
  assert.equal(j.body.wallet.profile.points, 5500);
  assert.equal(j.body.wallet.profile.races, 23);
  assert.ok(j.body.wallet.profile.owned.includes('pink'));
  // once only: the guest's token now points at the account
  assert.equal((await api.call('POST', '/api/wallet/join', { token, body: { guest: g.token } })).body.joined, false);
  assert.equal((await api.call('GET', '/api/wallet', { token: g.token })).status, 409);
  // a guest token is never a session, nor a session a guest's
  assert.equal((await api.call('GET', '/api/save', { token: g.token })).status, 401);
  assert.equal((await api.call('POST', '/api/wallet/join', { token: g.token, body: { guest: g.token } })).status, 403); // (joining is for an account)
});

test('ECONOMY on: a cloud save no longer carries coins; it is given the wallet\'s', async () => {
  const api = await start('off');
  const { token } = await api.signIn({ sub: 'g-save' });
  await api.call('PUT', '/api/save', { token, body: { rev: 0, pushId: 'push-0001', data: { v: 1, profile: progress({ points: 2000 }), name: 'Aman' } } });
  api.env.ECONOMY = 'on';
  assert.equal((await api.call('GET', '/api/wallet', { token })).body.wallet.profile.points, 2000); // (made from that save)
  await new Promise((r) => setTimeout(r, 1100)); // (saves.js: one save a second, by the real clock)
  // DevTools: the device's save says 9,999,999
  const put = await api.call('PUT', '/api/save', { token, body: { rev: 1, pushId: 'push-0002', data: { v: 1, profile: progress({ points: 9_999_999 }), name: 'Aman' } } });
  assert.equal(put.status, 200);
  const stored = JSON.parse(api.db.sqlite.prepare('SELECT data FROM saves').get().data);
  assert.equal(stored.profile, undefined);
  assert.equal(stored.name, 'Aman');
  const read = await api.call('GET', '/api/save', { token });
  assert.equal(read.body.save.data.profile.points, 2000);
  assert.equal((await api.call('GET', '/api/wallet', { token })).body.wallet.profile.points, 2000);
});

test('ECONOMY on, a signed-in player with no wallet yet: reading the save makes none, and the first save is kept whole and makes it', async () => {
  const api = await start('off');
  const { token } = await api.signIn({ sub: 'g-first' });
  await api.call('PUT', '/api/save', { token, body: { rev: 0, pushId: 'push-0001', data: { v: 1, profile: progress({ points: 2000 }), name: 'Aman' } } });
  api.env.ECONOMY = 'on';
  // the game starts: its cloud copy comes down as it was (no wallet from it yet)
  const read = await api.call('GET', '/api/save', { token });
  assert.equal(read.body.save.data.profile.points, 2000);
  assert.equal(api.db.sqlite.prepare('SELECT COUNT(*) n FROM wallets').get().n, 0);
  // then sends what it played offline since: none of it lost
  await new Promise((r) => setTimeout(r, 1100));
  const put = await api.call('PUT', '/api/save', { token, body: { rev: 1, pushId: 'push-0002', data: { v: 1, profile: progress({ points: 2600, races: 13 }), name: 'Aman' } } });
  assert.equal(put.status, 200);
  const w = (await api.call('GET', '/api/wallet', { token })).body.wallet;
  assert.equal(w.profile.points, 2600);
  assert.equal(w.profile.races, 13);
  // from then on a save's coins are the wallet's
  await new Promise((r) => setTimeout(r, 1100));
  await api.call('PUT', '/api/save', { token, body: { rev: 2, pushId: 'push-0003', data: { v: 1, profile: progress({ points: 9_999_999 }), name: 'Aman' } } });
  assert.equal((await api.call('GET', '/api/wallet', { token })).body.wallet.profile.points, 2600);
  assert.equal((await api.call('GET', '/api/save', { token })).body.save.data.profile.points, 2600);
});

test('deleting the account deletes its wallet, its ledger and the guest wallets that joined it', async () => {
  const api = await start();
  const { token } = await api.signIn({ sub: 'g-gone' });
  await api.call('GET', '/api/wallet', { token });
  const g = await guest(api);
  await api.call('POST', '/api/wallet/join', { token, body: { guest: g.token } });
  await send(api, token, [op('daily')]);
  assert.equal((await api.call('DELETE', '/api/account', { token })).status, 204);
  const left = (t) => api.db.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
  assert.equal(left('wallets'), 0);
  assert.equal(left('wallet_ops'), 0);
});

test('ECONOMY on: the sign-in bonus is paid into the wallet by the API, once', async () => {
  const api = await start();
  const first = await api.call('POST', '/api/auth/google', { body: { credential: await api.idToken({ sub: 'g-bonus-w' }), bonus: true } });
  assert.equal(first.body.bonus, 500);
  assert.equal(first.body.save, null); // (a new account: no save yet; the wallet is what holds the bonus)
  const w = await api.call('GET', '/api/wallet', { token: first.body.token });
  assert.equal(w.body.wallet.profile.points, 500);
  const again = await api.call('POST', '/api/auth/google', { body: { credential: await api.idToken({ sub: 'g-bonus-w' }), bonus: true } });
  assert.equal(again.body.bonus, 0);
  assert.equal((await api.call('GET', '/api/wallet', { token: again.body.token })).body.wallet.profile.points, 500);
});
