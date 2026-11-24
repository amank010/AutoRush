import test from 'node:test';
import assert from 'node:assert/strict';
import { ChatLog, chatText, PHRASES, EMOJI, CHAT_MAX } from './chatlog.js';

const echo = (msg, n, extra = {}) => ({ t: 'chat', n, p: 'p1', name: 'Aman', lv: 'classic', k: msg.k, ...(msg.k === 't' ? { x: msg.x } : { i: msg.i }), c: msg.c, ...extra });

test('a sent message shows at once, and its echo from the server is its receipt', () => {
  const log = new ChatLog();
  const { item, msg } = log.send('t', '  wait   for me ', 'p1');
  assert.equal(item.state, 'sending');
  assert.deepEqual(msg, { t: 'chat', k: 't', x: 'wait for me', c: item.c });
  assert.equal(log.items.length, 1);
  // (the server cleaned it: its copy is the one shown)
  assert.equal(log.receive(echo(msg, 1, { x: 'wait for me!' }), 'p1'), null);
  assert.equal(item.state, 'sent');
  assert.equal(item.n, 1);
  assert.equal(chatText(item), 'wait for me!');
  assert.equal(log.items.length, 1);
  assert.equal(log.pending.size, 0);
});

test('friends’ messages are added once, phrases and emoji by number', () => {
  const log = new ChatLog();
  const a = log.receive({ n: 1, p: 'p2', name: 'Raj', lv: 'neon', k: 'q', i: 1 }, 'p1');
  const b = log.receive({ n: 2, p: 'p2', name: 'Raj', lv: 'neon', k: 'e', i: 0 }, 'p1');
  assert.equal(chatText(a), PHRASES[1]);
  assert.equal(chatText(b), EMOJI[0]);
  assert.equal(log.receive({ n: 2, p: 'p2', k: 'e', i: 0 }, 'p1'), null); // (a repeat)
  // a phrase newer than this build, or junk: not shown
  for (const m of [{ n: 3, p: 'p2', k: 'q', i: 999 }, { n: 4, p: 'p2', k: 'q', i: '1' }, { n: 5, p: 'p2', k: 'x' }, { n: 6, p: 'p2', k: 't', x: 5 }, { n: 0, p: 'p2', k: 'e', i: 0 }, null, 'gg']) {
    assert.equal(log.receive(m, 'p1'), null);
  }
  assert.equal(log.items.length, 2);
});

test('after a dropped connection the history confirms what got through and the rest is sent again', () => {
  const log = new ChatLog();
  const first = log.send('q', 0, 'p1');
  const second = log.send('t', 'lost in the tunnel', 'p1');
  // the server got the first one (its echo was lost with the connection), never the second
  const history = [{ n: 7, p: 'p2', name: 'Raj', k: 'e', i: 2 }, echo(first.msg, 8)];
  const { added, resend } = log.history(history, 'p1');
  assert.equal(first.item.state, 'sent');
  assert.equal(added.length, 1);
  assert.deepEqual(resend, [second.msg]);
  assert.equal(second.item.state, 'sending');
  // and when its echo comes, it is confirmed with the same number
  log.receive(echo(second.msg, 9), 'p1');
  assert.equal(second.item.state, 'sent');
  // the same history again (another reconnect) adds nothing
  assert.deepEqual(log.history(history, 'p1'), { added: [], resend: [] });
});

test('a refused message: too fast is kept to retry, empty is dropped', () => {
  const log = new ChatLog();
  const slow = log.send('e', 1, 'p1');
  const empty = log.send('t', 'x', 'p1');
  log.refused(slow.item.c, 'slow');
  log.refused(empty.item.c, 'empty');
  assert.equal(slow.item.state, 'failed');
  assert.match(slow.item.why, /fast/i);
  assert.ok(!log.items.includes(empty.item));
  const again = log.retry(slow.item);
  assert.deepEqual(again, slow.msg);
  assert.equal(slow.item.state, 'sending');
  assert.equal(log.retry({ mine: false, state: 'failed' }), null);
});

test('a message never confirmed on a live connection is marked as not sent', () => {
  const log = new ChatLog();
  const { item } = log.send('q', 2, 'p1', 1000);
  assert.deepEqual(log.expire(3000), []);
  assert.deepEqual(log.expire(8000), [item]);
  assert.equal(item.state, 'failed');
});

test('typed text is capped, and the log keeps the last 80', () => {
  const log = new ChatLog();
  const { msg } = log.send('t', 'x'.repeat(500), 'p1');
  assert.equal(msg.x.length, CHAT_MAX);
  for (let n = 1; n <= 100; n++) log.receive({ n, p: 'p2', name: 'Raj', k: 'e', i: 0 }, 'p1');
  assert.equal(log.items.length, 80);
  assert.equal(log.items.at(-1).n, 100);
  // a new room: nothing said there yet
  log.reset('4321');
  assert.deepEqual([log.items.length, log.pending.size, log.unread, log.pin], [0, 0, 0, '4321']);
});

test('Play Online: what someone said goes when they leave, and a history sent again doesn’t bring it back', () => {
  const log = new ChatLog();
  log.reset('Q7');
  log.receive({ n: 1, p: 'p2', name: 'Tez Tara', k: 'e', i: 0 }, 'p1');
  log.receive({ n: 2, p: 'p3', name: 'Rohit', k: 'q', i: 0 }, 'p1');
  log.receive({ n: 3, p: 'p2', name: 'Tez Tara', k: 'e', i: 0 }, 'p1');
  const { item: mine } = log.send('q', 6, 'p1');
  log.unread = 3;
  const here = new Set(['p1', 'p3']);
  assert.equal(log.prune((it) => it.mine || here.has(it.pid)), true);
  assert.deepEqual(log.items.map((it) => it.name), ['Rohit', 'You']);
  assert.ok(log.items.includes(mine) && log.pending.has(mine.c)); // (ours, still on its way)
  assert.equal(log.unread, 1); // (no more unread than is left to read)
  assert.equal(log.prune(() => true), false);
  // a welcome's history again (an older server sends all of it): nothing comes back
  const { added } = log.history([{ n: 1, p: 'p2', name: 'Tez Tara', k: 'e', i: 0 }, { n: 4, p: 'p3', name: 'Rohit', k: 'e', i: 2 }], 'p1');
  assert.deepEqual(added.map((it) => it.n), [4]);
});
