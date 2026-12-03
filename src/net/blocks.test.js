import test from 'node:test';
import assert from 'node:assert/strict';
import { BlockList, Blocking, MAX_BLOCKS } from './blocks.js';
import { deviceId } from './device.js';

/** A localStorage stand-in. */
function memory() {
  const data = new Map();
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k), data };
}

/** A Multiplayer stand-in that records what would be sent. */
function fakeMp(players = ['p1', 'p2', 'p3'], { me = 'p1', features = ['report'] } = {}) {
  const sent = [];
  return {
    sent,
    me,
    inRoom: true,
    room: { pin: '1234', players: players.map((pid) => ({ pid, name: pid.toUpperCase() })) },
    supports: (f) => features.includes(f),
    player(pid) {
      return this.room.players.find((p) => p.pid === pid) || null;
    },
    block: (p, on) => sent.push({ t: 'block', p, on }),
    sendBlocks: (k) => sent.push({ t: 'blocks', k }),
  };
}

test('the block list keeps keys in order, newest last, at most a hundred, across visits', () => {
  const storage = memory();
  const list = new BlockList(storage);
  list.add('aaaaaaaaaaaa', 'Rohit');
  list.add('bbbbbbbbbbbb', 'Priya');
  list.add('aaaaaaaaaaaa', 'Rohit'); // (again: moves to the end)
  assert.deepEqual(new BlockList(storage).keys(), ['bbbbbbbbbbbb', 'aaaaaaaaaaaa']);
  for (let i = 0; i < MAX_BLOCKS + 5; i++) list.add(`k${String(i).padStart(11, '0')}`);
  assert.equal(list.size, MAX_BLOCKS);
  assert.equal(list.keys().at(-1), `k${String(MAX_BLOCKS + 4).padStart(11, '0')}`);
  list.remove(list.keys()[0]);
  assert.equal(new BlockList(storage).size, MAX_BLOCKS - 1);
  list.clear();
  assert.equal(storage.data.has('autorush.blocks'), false);
  // (junk saved: nothing)
  storage.setItem('autorush.blocks', '{"not":"a list"}');
  assert.equal(new BlockList(storage).size, 0);
  assert.equal(new BlockList(null).size, 0);
});

test('blocking someone hides them at once, and keeps the key the server sends back', () => {
  const mp = fakeMp();
  let changes = 0;
  const b = new Blocking(mp, { list: new BlockList(memory()), onChange: () => changes++ });
  b.onWelcome(mp.room);
  b.block('p2');
  assert.ok(b.has('p2'));
  assert.deepEqual(mp.sent, [{ t: 'block', p: 'p2', on: true }]);
  b.onBlocked({ t: 'blocked', pids: ['p2'], p: 'p2', k: 'keyofrohit12', on: true });
  assert.deepEqual(b.list.keys(), ['keyofrohit12']);
  assert.equal(b.list.items[0].name, 'P2');
  assert.ok(changes >= 2);
  // never yourself, and nothing on a server that can't
  b.block('p1');
  assert.ok(!b.has('p1'));
  const old = new Blocking(fakeMp(['p1', 'p2'], { features: [] }), { list: new BlockList(memory()) });
  old.block('p2');
  assert.ok(!old.has('p2'));
});

test('in every room the keys go back, and the server says who they match', () => {
  const mp = fakeMp();
  const list = new BlockList(memory());
  list.add('keyofrohit12', 'Rohit');
  const b = new Blocking(mp, { list });
  b.onWelcome(mp.room);
  assert.deepEqual(mp.sent, [{ t: 'blocks', k: ['keyofrohit12'] }]);
  b.onBlocked({ t: 'blocked', pids: ['p3'] });
  assert.ok(b.has('p3') && !b.has('p2'));
  // another room: its numbers mean nothing until the server says
  mp.room = { pin: '5678', players: [{ pid: 'p1' }, { pid: 'p3' }] };
  b.onWelcome(mp.room);
  assert.ok(!b.has('p3'));
  // no keys at all: nothing to send
  const none = fakeMp();
  new Blocking(none, { list: new BlockList(memory()) }).onWelcome(none.room);
  assert.deepEqual(none.sent, []);
});

test('a block not yet answered when the connection dropped is asked again', () => {
  const mp = fakeMp();
  const b = new Blocking(mp, { list: new BlockList(memory()) });
  b.onWelcome(mp.room);
  b.block('p2');
  mp.sent.length = 0;
  b.onWelcome(mp.room); // (back in the same room)
  assert.deepEqual(mp.sent, [{ t: 'block', p: 'p2', on: true }]);
  assert.ok(b.has('p2'));
});

test('unblocking forgets the key; someone blocked who leaves stays hidden; unblock all forgets everyone', () => {
  const mp = fakeMp();
  const b = new Blocking(mp, { list: new BlockList(memory()) });
  b.onWelcome(mp.room);
  b.block('p2');
  b.onBlocked({ pids: ['p2'], p: 'p2', k: 'keyofrohit12', on: true });
  b.block('p3');
  b.onBlocked({ pids: ['p2', 'p3'], p: 'p3', k: 'keyofpriya12', on: true });
  // P3 leaves the room: the server's list loses them, but what they said stays hidden
  mp.room.players = mp.room.players.filter((p) => p.pid !== 'p3');
  b.onBlocked({ pids: ['p2'] });
  assert.ok(b.has('p3'));
  b.unblock('p2');
  assert.ok(!b.has('p2'));
  b.onBlocked({ pids: [], p: 'p2', k: 'keyofrohit12', on: false });
  assert.deepEqual(b.list.keys(), ['keyofpriya12']);
  b.unblockAll();
  assert.equal(b.list.size, 0);
  assert.ok(!b.has('p3'));
  assert.deepEqual(mp.sent.at(-1), { t: 'blocks', k: [] });
});

test('a device id is made once and kept', () => {
  const storage = memory();
  const id = deviceId(storage);
  assert.match(id, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(deviceId(storage), id);
  assert.notEqual(deviceId(memory()), id);
  storage.setItem('autorush.device', 'not an id');
  assert.notEqual(deviceId(storage), 'not an id');
  assert.match(deviceId(null), /^[A-Za-z0-9_-]{22}$/);
});
