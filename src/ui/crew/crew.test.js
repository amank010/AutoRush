import test from 'node:test';
import assert from 'node:assert/strict';
import { CrewClient } from './CrewClient.js';
import { CREST_COLORS, GOAL_LEAST, GOAL_MOST, crestOk, goalTarget, mayRemove, runs, tagOk } from '../../progress/crewRules.js';

const box = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};

test('a goal’s coins are added on this device once, whatever is lost on the way', async () => {
  const storage = box();
  let paid = false;
  let drop = true;
  const api = {
    async post() {
      const again = paid;
      paid = true;
      if (drop) {
        drop = false;
        throw new Error('offline'); // (paid, and the answer never came)
      }
      return { coins: 2000, again };
    },
  };
  const client = new CrewClient({ api, storage });
  await assert.rejects(client.collect(10));
  assert.equal((await client.collect(10)).coins, 2000, 'asked for here before: its coins still have to be added');
  assert.equal((await client.collect(10)).coins, 0);
  // another device of the same player: the coins come to it with the cloud save
  assert.equal((await new CrewClient({ api, storage: box() }).collect(10)).coins, 0);
  // where the API keeps the coins, the device never adds them itself
  paid = false;
  assert.deepEqual(await new CrewClient({ api, storage: box() }).collect(11, { keeps: true }), { week: 11, coins: 0, pay: 2000 });
});

test('the device remembers the player’s crew, and forgets it when they leave or sign out', async () => {
  const storage = box();
  const crew = { id: 'a', name: 'Bright Pixel Labs', tag: 'BPL', shape: 1, c1: 0, c2: 2, invite: 'SECRET22' };
  const client = new CrewClient({ api: { get: async () => ({ crew }), post: async () => null }, storage });
  await client.mine();
  assert.equal(client.known.name, 'Bright Pixel Labs');
  assert.equal('invite' in client.known, false);
  await client.leave();
  assert.equal(client.known, null);
  await client.mine();
  client.forget();
  assert.equal(client.known, null);
});

test('the rules: who may do what, the goal, the crest', () => {
  assert.deepEqual([runs('leader'), runs('co'), runs('member')], [true, true, false]);
  assert.deepEqual([mayRemove('leader', 'co'), mayRemove('co', 'co'), mayRemove('co', 'member'), mayRemove('co', 'leader'), mayRemove('member', 'member')], [true, false, true, false, false]);
  assert.deepEqual([goalTarget(1), goalTarget(3), goalTarget(12), goalTarget(100)], [GOAL_LEAST, GOAL_LEAST, 60, GOAL_MOST]);
  assert.equal(crestOk({ shape: 0, c1: 0, c2: CREST_COLORS.length }), false);
  assert.equal(crestOk({ shape: 0, c1: 1, c2: 1 }), false);
  assert.deepEqual([tagOk('BPL'), tagOk('b'), tagOk('TOOLONG'), tagOk('A-B')], [true, false, false, false]);
});
