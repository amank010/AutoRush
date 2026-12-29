import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FrameClock } from './frameClock.js';

const run = (c, raws) => raws.map((r) => c.step(r));
const sum = (a) => a.reduce((x, y) => x + y, 0);

test('a 120 Hz screen whose browser rounds the time to whole milliseconds (Safari): every step the same, no time lost', () => {
  const c = new FrameClock();
  const raws = [];
  for (let i = 1; i <= 1200; i++) raws.push((Math.round((i * 1000) / 120) - Math.round(((i - 1) * 1000) / 120)) / 1000);
  const out = run(c, raws);
  const late = out.slice(200);
  const spread = Math.max(...late) - Math.min(...late);
  assert.ok(spread < 0.0002, `steps within ${(spread * 1000).toFixed(3)} ms of each other (they were 1 ms apart)`);
  assert.ok(Math.abs(sum(out) - sum(raws)) < 0.002, 'the race runs on time');
  assert.ok(Math.abs(c.hz - 120) < 2, `${c.hz} Hz`);
});

test('a frame that took two refreshes moves everything by two; a hitch by what it took', () => {
  const c = new FrameClock();
  run(c, Array(120).fill(1 / 120));
  assert.ok(Math.abs(c.step(0.0171) - 2 / 120) < 0.0004);
  assert.ok(Math.abs(c.step(0.21) - 0.21) < 0.002);
  assert.equal(new FrameClock().step(0.016), 0.016, 'before it knows the screen: as it comes');
});

test('the screen’s rate is learnt though a third of its frames are missed, and is not lost by a slow spell', () => {
  const c = new FrameClock();
  run(c, Array.from({ length: 300 }, (_, i) => (i % 3 ? 1 / 120 : 2 / 120)));
  assert.ok(Math.abs(c.hz - 120) < 1, `${c.hz}`);
  run(c, Array(300).fill(1 / 60));
  assert.ok(Math.abs(c.hz - 120) < 1, `${c.hz}`);
  const s = new FrameClock();
  run(s, Array(300).fill(1 / 60));
  assert.equal(Math.round(s.hz), 60);
});
