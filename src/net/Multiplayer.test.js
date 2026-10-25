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
