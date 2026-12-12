import test from 'node:test';
import assert from 'node:assert/strict';
import { PrizeClient } from './prizes.js';
import { Profile } from '../progress/Profile.js';
import { PRIZES, savedPrizes, mergePrizes, passPrize, claimOpen, CLAIM_GRACE_MS } from '../progress/prizes.js';
import { LIVERIES, liveryOffered } from '../vehicles/liveries.js';
import { DOOMSDAY } from '../race/doomsday.js';

const PASS = 'drd.AbCdEfGhIjKlMnOp.o5Amf6aWuhSyXNWKt-P9ehANW-baKUPBmvI1jFD7pfw';
const DEVICE = 'device-000000000000001';

function saved(entries = {}) {
  const data = structuredClone(entries);
  const store = (key, value) => {
    if (value === undefined) return structuredClone(data[key] ?? null);
    data[key] = structuredClone(value);
  };
  return { data, store, profile: new Profile(store) };
}

/** A pretend API: answers by path, records each call. */
function api(answers) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null, auth: init.headers.authorization || null });
    const a = typeof answers === 'function' ? answers(url, init) : answers;
    if (a instanceof Error) throw a;
    return { ok: a.status < 400, status: a.status, headers: new Map([['content-type', 'application/json']]), json: async () => a.body };
  };
  return { calls, fetchImpl };
}

test('every prize is an auto that is never sold and is offered only to its winners; Dr. D wins only during Doomsday', () => {
  for (const prize of PRIZES) {
    const lv = LIVERIES.find((l) => l.id === prize.id);
    assert.ok(lv?.reward, `${prize.id} is a prize livery`);
    assert.equal(liveryOffered(lv), false);
    assert.equal(liveryOffered(lv, () => true), true);
  }
  const drd = PRIZES.find((p) => p.id === 'drd');
  assert.equal(drd.event, DOOMSDAY.id);
  assert.equal(drd.from, DOOMSDAY.opens);
  assert.equal(drd.until, DOOMSDAY.ends);
  assert.equal(claimOpen(drd, drd.from - 1), false);
  assert.equal(claimOpen(drd, drd.until + CLAIM_GRACE_MS - 1), true);
  assert.equal(claimOpen(drd, drd.until + CLAIM_GRACE_MS), false);
  assert.equal(passPrize(PASS), 'drd');
  assert.equal(passPrize('drd'), null);
});

test('a won prize waits in the save for its pass; buying it never works; the pass makes it drivable online', () => {
  const { profile, data } = saved();
  assert.equal(profile.owns('drd'), false);
  profile.points = 1e9;
  assert.equal(profile.unlock('drd'), false, 'never for sale');
  assert.equal(profile.passFor('drd'), null);
  assert.equal(profile.award('drd', 1000), true);
  assert.equal(profile.award('drd'), false, 'once');
  profile.prizeFight('drd', { ms: 128_400.4, diff: 'hard' });
  assert.deepEqual(data.profile.prizes.drd, { at: 1000, pass: null, fight: { ms: 128_400, diff: 'hard' } });
  assert.equal(profile.passFor('drd'), null);
  assert.equal(profile.setPass('drd', 'not-a-pass'), false);
  assert.equal(profile.setPass('classic', PASS), false);
  assert.equal(profile.setPass('drd', PASS, 2000), true);
  assert.equal(profile.passFor('drd'), PASS);
  assert.deepEqual(data.profile.prizes.drd, { at: 2000, pass: PASS });
  // read back as saved
  assert.equal(new Profile(saved(data).store).passFor('drd'), PASS);
  // a save that says it owns a prize, with a forged pass shape, keeps the auto (offline) but no pass
  const forged = saved({ profile: { v: 4, owned: ['classic', 'drd'], prizes: { drd: { at: 5, pass: 'drd.x.y' }, moon: { at: 1 } } } });
  assert.equal(forged.profile.owns('drd'), true);
  assert.equal(forged.profile.passFor('drd'), null);
  assert.deepEqual(Object.keys(forged.profile.prizes), ['drd']);
});

test('a pass from the account (another device’s win) brings the auto with it', () => {
  const { profile } = saved();
  assert.equal(profile.setPass('drd', PASS, 3000), true);
  assert.equal(profile.owns('drd'), true);
  assert.equal(profile.autoCount().total, LIVERIES.filter((lv) => liveryOffered(lv, (id) => profile.owns(id))).length);
});

test('two devices’ prizes merge: won on either, the pass from whichever has it, the earlier win', () => {
  assert.deepEqual(mergePrizes({ drd: { at: 50, pass: null, fight: { ms: 100_000, diff: 'hard' } } }, { drd: { at: 40, pass: PASS } }), { drd: { at: 40, pass: PASS } });
  assert.deepEqual(mergePrizes(null, { drd: { at: 40, pass: PASS } }), { drd: { at: 40, pass: PASS } });
  assert.deepEqual(mergePrizes({ drd: { at: 40, pass: PASS } }, {}), { drd: { at: 40, pass: PASS } });
  assert.deepEqual(savedPrizes({ drd: { at: -1, pass: 7 }, xmas: {} }), { drd: { at: 0, pass: null } });
});

test('the client: a win is sent once and its pass kept; offline it waits, and the next sync sends it', async () => {
  const { profile } = saved();
  profile.award('drd', 1000);
  let up = false;
  const net = api(() => (up ? { status: 201, body: { reward: 'drd', pass: PASS, at: 1500 } } : new Error('offline')));
  const client = new PrizeClient({ profile, who: () => ({ device: DEVICE, token: null }), base: 'https://autorush.autos', fetchImpl: net.fetchImpl });
  assert.equal(await client.claim('drd', { ms: 99_000, diff: 'hard' }), null);
  assert.equal(profile.passFor('drd'), null);
  assert.deepEqual(profile.prizes.drd.fight, { ms: 99_000, diff: 'hard' });
  up = true;
  await client.sync();
  assert.equal(profile.passFor('drd'), PASS);
  const sent = net.calls.filter((c) => c.method === 'POST');
  assert.equal(sent.length, 2);
  assert.equal(sent[1].url, 'https://autorush.autos/api/prizes');
  assert.deepEqual(sent[1].body, { reward: 'drd', device: DEVICE, fight: { ms: 99_000, diff: 'hard' } });
  // nothing more to send, and a guest asks for nothing else
  const before = net.calls.length;
  await client.sync();
  assert.equal(net.calls.length, before);
  // a prize not won is never claimed
  const other = saved();
  assert.equal(await new PrizeClient({ profile: other.profile, who: () => ({ device: DEVICE }), fetchImpl: net.fetchImpl }).claim('drd', { ms: 1 }), null);
});

test('the client, signed in: the account’s wins from its other devices come into this save', async () => {
  const { profile } = saved();
  const net = api((url) => (url.includes('/api/prizes?') ? { status: 200, body: { prizes: [{ reward: 'drd', pass: PASS, at: 7 }, { reward: 'moon', pass: 'x' }] } } : { status: 500, body: {} }));
  const client = new PrizeClient({ profile, who: () => ({ device: DEVICE, token: 'session-token' }), base: '', fetchImpl: net.fetchImpl });
  await client.sync();
  assert.equal(profile.owns('drd'), true);
  assert.equal(profile.passFor('drd'), PASS);
  assert.equal(net.calls[0].auth, 'Bearer session-token');
  assert.equal(net.calls[0].url, `/api/prizes?device=${DEVICE}`);
  // (an API that refuses, or says nothing useful: nothing changes, nothing throws)
  const bad = saved();
  await new PrizeClient({ profile: bad.profile, who: () => ({ device: DEVICE, token: 't' }), fetchImpl: api({ status: 503, body: { error: { code: 'not_configured' } } }).fetchImpl }).sync();
  assert.equal(bad.profile.owns('drd'), false);
});
