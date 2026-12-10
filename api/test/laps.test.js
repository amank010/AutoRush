import test from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/worker.js';
import { makeNick } from '../../src/progress/nick.js';
import { lapFloorMs } from '../../src/progress/ranksData.js';
import { KEEP_WEEKS, prune } from '../src/db/laps.js';
import { weekNumber } from '../../src/progress/comeback.js';

const dev = (n) => `device-${String(n).padStart(15, '0')}`; // (22 characters, like src/net/device.js's)
const lap = (n, ms, extra = {}) => ({ track: 'cyber', ms, auto: 'classic', nick: makeNick(dev(n)), device: dev(n), ...extra });
const send = (api, body, { country = 'IN', token, origin } = {}) =>
  api.call('POST', '/api/laps', { body, token, headers: { 'cf-ipcountry': country, ...(origin ? { origin } : {}) } });
const board = (api, query, { country = 'IN', token, origin } = {}) =>
  api.call('GET', `/api/laps?${new URLSearchParams(query)}`, { token, headers: { 'cf-ipcountry': country, ...(origin ? { origin } : {}) } });

test('a lap goes on the board; only a racer’s best stays; ranks by time', async () => {
  const api = await startApi();
  let r = await send(api, lap(1, 70_000));
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.kept, r.body.best, r.body.rank, r.body.total], [true, 70_000, 1, 1]);
  assert.equal((await send(api, lap(2, 65_000), { country: 'ID' })).body.rank, 1);
  // (a slower lap from the same racer doesn't replace the best; a faster one does)
  const db = api.db.sqlite;
  db.exec('UPDATE laps SET at = at - 10000'); // (past the post gap)
  r = await send(api, lap(1, 80_000));
  assert.deepEqual([r.body.kept, r.body.best, r.body.rank], [false, 70_000, 2]);
  db.exec('UPDATE laps SET at = at - 10000');
  r = await send(api, lap(1, 60_000));
  assert.deepEqual([r.body.kept, r.body.best, r.body.rank], [true, 60_000, 1]);

  const world = await board(api, { track: 'cyber', device: dev(2) });
  assert.equal(world.status, 200);
  assert.equal(world.body.total, 2);
  assert.deepEqual(world.body.rows.map((row) => [row.rank, row.ms, !!row.me]), [[1, 60_000, false], [2, 65_000, true]]);
  assert.equal(world.body.me.rank, 2);
  assert.ok(world.body.resetsIn > 0 && world.body.resetsIn <= 7 * 86_400_000);
  // (no device ids or account ids ever go out)
  assert.ok(!JSON.stringify(world.body).includes('device-'));
  // your country's board: only its racers, ranked among themselves
  const india = await board(api, { track: 'cyber', scope: 'country', device: dev(2) });
  assert.equal(india.body.country, 'IN');
  assert.deepEqual(india.body.rows.map((row) => row.ms), [60_000]);
  assert.equal(india.body.me, null);
  const indonesia = await board(api, { track: 'cyber', scope: 'country', device: dev(2) }, { country: 'ID' });
  assert.equal(indonesia.body.me.rank, 1);
});

test('impossible laps, unknown tracks, made-up names that aren’t ours and floods are refused', async () => {
  const api = await startApi();
  const floor = lapFloorMs('cyber');
  assert.equal((await send(api, lap(1, floor - 1))).body.error.code, 'bad_time');
  assert.equal((await send(api, lap(1, 70_000.5))).body.error.code, 'bad_time');
  assert.equal((await send(api, lap(1, 70_000, { track: 'moon' }))).body.error.code, 'bad_track');
  assert.equal((await send(api, lap(1, 70_000, { nick: 'Aman Kumar' }))).body.error.code, 'bad_name');
  assert.equal((await send(api, lap(1, 70_000, { device: 'short' }))).status, 400);
  assert.equal((await send(api, lap(1, 70_000, { auto: '<script>' }))).status, 400);
  assert.equal((await send(api, lap(1, floor))).status, 200);
  const again = await send(api, lap(1, floor + 5));
  assert.equal(again.status, 429);
  assert.ok(Number(again.headers.get('retry-after')) >= 1);
  assert.equal((await board(api, { track: 'moon' })).status, 400);
});

test('signed in, a racer’s laps follow their account, not the device', async () => {
  const api = await startApi();
  const { token } = await api.signIn();
  assert.equal((await send(api, lap(1, 70_000), { token })).status, 200);
  // (the same account on another device: the same row)
  const other = await board(api, { track: 'cyber', device: dev(9) }, { token });
  assert.equal(other.body.me.ms, 70_000);
  // (signed out, that device sees itself as a guest with no lap)
  assert.equal((await board(api, { track: 'cyber', device: dev(9) })).body.me, null);
  // (a token that no longer works: posted as the guest it now is)
  assert.equal((await send(api, lap(3, 71_000), { token: 'nonsense' })).status, 200);
  assert.equal((await board(api, { track: 'cyber', device: dev(3) })).body.me.ms, 71_000);
});

test('any page may read and post laps (the portals’ copies of the game)', async () => {
  const api = await startApi();
  const origin = 'https://games.crazygames.com';
  const r = await board(api, { track: 'cyber' }, { origin });
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  const pre = await api.call('OPTIONS', '/api/laps', { headers: { origin, 'access-control-request-method': 'POST' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), '*');
  // (but the save stays the app's only)
  const save = await api.call('OPTIONS', '/api/save', { headers: { origin } });
  assert.equal(save.headers.get('access-control-allow-origin'), null);
});

test('old weeks are pruned', async () => {
  const api = await startApi();
  await send(api, lap(1, 70_000));
  const week = weekNumber();
  api.db.sqlite.exec(`INSERT INTO laps (week, track, who, nick, country, auto, ms, at) VALUES (${week - KEEP_WEEKS}, 'cyber', 'd:x', 'TurboAuto11', 'IN', 'classic', 60000, 1)`);
  await prune(api.db, week);
  assert.deepEqual(api.db.sqlite.prepare('SELECT week FROM laps').all().map((r) => r.week), [week]);
});
