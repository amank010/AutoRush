import test from 'node:test';
import assert from 'node:assert/strict';
import { Multiplayer } from './Multiplayer.js';

function client() {
  globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  globalThis.sessionStorage = { setItem() {}, removeItem() {} };
  return new Multiplayer('ws://localhost/ws');
}

test('malformed server envelopes do not crash message handling', () => {
  const mp = client();
  for (const data of ['null', '[]', 'false', '12', '"text"', '{', '{}']) assert.doesNotThrow(() => mp._message(data));
});

test('clock sync rejects non-finite and malformed server timestamps', () => {
  const mp = client();
  const now = performance.now();
  for (const s of [Infinity, NaN, null, '123', undefined]) mp._pong({ c: now - 1, s });
  assert.equal(mp.samples.length, 0);
  assert.equal(mp.offset, 0);
  mp._pong({ c: performance.now() - 5, s: 10000 });
  assert.equal(mp.samples.length, 1);
  assert.ok(Number.isFinite(mp.offset));
});

test('a seat taken by another connection exits the stale room', () => {
  const mp = client();
  const ws = { close() {} };
  mp.ws = ws;
  mp.room = { pin: '1234', players: [] };
  mp.me = 'old'; mp.token = 'old-token';
  let lost = false;
  mp.on('lost', () => { lost = true; });
  mp._closed(ws, 4000);
  assert.equal(mp.room, null);
  assert.equal(mp.status, 'offline');
  assert.equal(lost, true);
});

test('congested pose updates are dropped but control messages remain sendable', () => {
  const mp = client();
  globalThis.WebSocket = { OPEN: 1 };
  const sent = [];
  mp.ws = { readyState: 1, bufferedAmount: 40000, send: s => sent.push(JSON.parse(s)) };
  mp.sendState([1, 2, 3]);
  mp.horn();
  assert.deepEqual(sent, [{ t: 'horn' }]);
  mp.ws.bufferedAmount = 0;
  mp.sendState([1, 2, 3]);
  assert.equal(sent[1].t, 's');
});

test('Play Online: on to the next race only on a live connection with nothing else on its way; its answer is the new room’s welcome', async () => {
  const mp = client();
  globalThis.WebSocket = { OPEN: 1 };
  const sent = [];
  mp.ws = { readyState: 1, bufferedAmount: 0, send: (s) => sent.push(JSON.parse(s)) };
  mp.room = { pin: 'Q1', public: true, players: [] };
  mp.status = 'reconnecting';
  await assert.rejects(mp.next(), { code: 'busy' });
  mp.status = 'online';
  mp.pending = { resolve() {}, reject() {} }; // (a resume on its way)
  await assert.rejects(mp.next(), { code: 'busy' });
  mp.pending = null;
  const going = mp.next();
  assert.equal(mp.moving, true);
  assert.deepEqual(sent.at(-1), { t: 'next' });
  mp._message(JSON.stringify({ t: 'welcome', pid: 'p3', token: 't', room: { pin: 'Q9', public: true, players: [] }, features: ['next'] }));
  const w = await going;
  assert.equal(w.room.pin, 'Q9');
  assert.equal(mp.room.pin, 'Q9');
  assert.equal(mp.moving, false);
});

test('a request that runs out of time never takes a newer request’s place', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const mp = client();
  globalThis.WebSocket = { OPEN: 1 };
  mp.ws = { readyState: 1, send() {} };
  const first = mp._request({ t: 'next' });
  first.catch(() => {});
  const newer = { resolve() {}, reject() {} };
  mp.pending = newer; // (the connection dropped: a resume took over)
  t.mock.timers.tick(10_001);
  await assert.rejects(first, { code: 'timeout' });
  assert.equal(mp.pending, newer);
});

test('asked for the next race from inside the welcome of a resume (back from a dropped connection), it goes right after that welcome', async () => {
  const mp = client();
  globalThis.WebSocket = { OPEN: 1 };
  const sent = [];
  mp.ws = { readyState: 1, bufferedAmount: 0, send: (s) => sent.push(JSON.parse(s)) };
  mp.room = { pin: 'Q1', public: true, players: [] };
  mp.status = 'reconnecting';
  const resumed = mp._request({ t: 'resume' });
  let going = null;
  // (what Game does: back online and out of the race, the Play Online screen asks for the next race)
  mp.on('status', (st) => {
    if (st === 'online') going = mp.next();
  });
  mp._message(JSON.stringify({ t: 'welcome', pid: 'p1', token: 't', room: { pin: 'Q1', public: true, phase: 'racing', players: [] }, features: ['next'] }));
  assert.equal((await resumed).room.pin, 'Q1');
  await null;
  assert.deepEqual(sent.map((m) => m.t), ['resume', 'next']);
  mp._message(JSON.stringify({ t: 'welcome', pid: 'p4', token: 'u', room: { pin: 'Q5', public: true, phase: 'lobby', players: [] }, features: ['next'] }));
  assert.equal((await going).room.pin, 'Q5');
});

test("an event's auto goes online with its winner's pass, and only then (server/app/prizes.py)", async () => {
  const mp = client();
  globalThis.WebSocket = { OPEN: 1 };
  const sent = [];
  mp.ws = { readyState: 1, bufferedAmount: 0, send: (s) => sent.push(JSON.parse(s)) };
  mp.setLivery('pink');
  assert.equal(sent.at(-1).pass, undefined);
  mp.setLivery('drd');
  assert.equal(sent.at(-1).pass, undefined, 'no pass known: none sent');
  mp.passFor = (id) => (id === 'drd' ? 'drd.AbCdEfGhIjKlMnOp.o5Amf6aWuhSyXNWKt-P9ehANW-baKUPBmvI1jFD7pfw' : null);
  mp.setLivery('drd');
  assert.deepEqual(sent.at(-1), { t: 'livery', livery: 'drd', pass: 'drd.AbCdEfGhIjKlMnOp.o5Amf6aWuhSyXNWKt-P9ehANW-baKUPBmvI1jFD7pfw' });
  mp.setLivery('classic');
  assert.deepEqual(sent.at(-1), { t: 'livery', livery: 'classic' });
  // create / join / find carry it the same way
  const asked = [];
  mp._open = async () => {};
  mp._request = async (msg) => asked.push(msg);
  await mp.create('Aman', 'drd');
  await mp.join('1234', 'Aman', 'drd');
  await mp.find('Aman', 'drd');
  assert.deepEqual(asked.map((m) => [m.t, m.livery, !!m.pass]), [['create', 'drd', true], ['join', 'drd', true], ['find', 'drd', true]]);
});

test('a page that stood still (a city being built) reads what came meanwhile before giving its connection up; one gone silent is given up', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const mp = client();
  globalThis.WebSocket = { OPEN: 1 };
  const sent = [];
  const ws = { readyState: 1, send: (s) => sent.push(JSON.parse(s)), close() {} };
  mp.ws = ws;
  mp._opened();
  const beat = (ms = 2000) => {
    now += ms;
    t.mock.timers.tick(2000);
  };
  const pong = () => mp._pong({ c: now, s: now });
  beat();
  pong();
  // 13 s with nothing running on the page: the timer comes round before the messages do
  beat(13_000);
  assert.equal(mp.ws, ws, 'the socket, and the unread lights in it, kept');
  assert.equal(sent.at(-1).t, 'ping');
  pong();
  beat();
  assert.equal(mp.ws, ws);
  // the page runs on, and nothing comes: gone
  for (let i = 0; i < 3; i++) beat();
  assert.equal(mp.ws, null);
  clearInterval(mp.pingTimer);
});

test('a reconnect says which race it was last told to get ready for, counted afresh in another room', async () => {
  const mp = client();
  const welcome = (pin) => mp._message(JSON.stringify({ t: 'welcome', pid: 'p2', token: 'tok', room: { pin, players: [] }, features: [] }));
  welcome('1234');
  mp._message(JSON.stringify({ t: 'prepare', race: 3 }));
  assert.equal(mp.prepared, 3);
  welcome('1234'); // (back in the same seat)
  assert.equal(mp.prepared, 3);
  const asked = [];
  mp._open = async () => {};
  mp._request = async (m) => asked.push(m);
  await mp._reconnect();
  assert.equal(asked[0].t, 'resume');
  assert.equal(asked[0].race, 3);
  welcome('Q9');
  assert.equal(mp.prepared, 0);
});
