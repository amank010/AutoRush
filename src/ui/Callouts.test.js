import test from 'node:test';
import assert from 'node:assert/strict';
import { Callouts, CALLOUT } from './callouts.js';
import { stackColumn } from './stack.js';

function rig() {
  const log = [];
  const c = new Callouts({ show: (it) => log.push(['show', it.text]), out: (it) => log.push(['out', it.text]) });
  return { c, log, shown: () => log.filter((e) => e[0] === 'show').map((e) => e[1]) };
}

/** Run the queue frame by frame from t0 to t1 (60 fps). */
function run(c, t0, t1, blocked = () => false) {
  for (let t = t0; t <= t1 + 1e-9; t += 1 / 60) c.update(t, blocked(t));
}

test('a call-out on its own plays out in full', () => {
  const { c, shown } = rig();
  c.push('+ N₂O', 'nitro', 0);
  run(c, 0, 3);
  assert.deepEqual(shown(), ['+ N₂O']);
  assert.equal(c.busy, false, 'done after its animation');
});

test('call-outs that come together are shown one after another, not on top of each other', () => {
  const { c, log, shown } = rig();
  c.push('RED LIGHT JUMPED!', 'cop', 0);
  c.update(0);
  c.push('HEAT 2! THEY DRIFT NOW', 'cop', 0.1);
  c.push('+ N₂O', 'nitro', 0.2);
  run(c, 0, 4);
  assert.deepEqual(shown(), ['RED LIGHT JUMPED!', 'HEAT 2! THEY DRIFT NOW', '+ N₂O']);
  // each gave way with a fade before the next came on, and no sooner than MIN_SHOW
  const times = [];
  const c2 = new Callouts({ show: () => times.push(t), out: () => {} });
  let t = 0;
  c2.push('a', '', 0);
  c2.push('b', '', 0);
  c2.push('c', '', 0);
  for (; t < 4; t += 1 / 60) c2.update(t);
  assert.equal(times.length, 3);
  for (let i = 1; i < times.length; i++) {
    const gap = times[i] - times[i - 1];
    assert.ok(gap >= CALLOUT.MIN_SHOW + CALLOUT.FADE - 0.02, `gap ${gap}`);
    assert.ok(gap < 1.1, `quickly, one after the other (gap ${gap.toFixed(2)} s)`);
  }
  assert.deepEqual(log.filter((e) => e[0] === 'out').map((e) => e[1]), ['RED LIGHT JUMPED!', 'HEAT 2! THEY DRIFT NOW']);
});

test('the same words never queue twice, old news is dropped, and the queue stays short', () => {
  const { c, shown } = rig();
  c.push('LAP 1:06.52', '', 0);
  c.update(0);
  c.push('LAP 1:06.52', '', 0.1); // (said just now)
  run(c, 0, 3);
  assert.deepEqual(shown(), ['LAP 1:06.52']);

  const r2 = rig();
  for (const w of ['a', 'b', 'c', 'd', 'e']) r2.c.push(w, '', 0);
  r2.c.push('c', '', 0); // (already waiting: not twice)
  run(r2.c, 0, 6);
  assert.equal(r2.shown().length, CALLOUT.MAX, 'only the latest few');
  assert.ok(!r2.shown().includes('a'), 'the oldest went');
  assert.equal(new Set(r2.shown()).size, r2.shown().length);

  const r3 = rig();
  r3.c.push('first', '', 0);
  r3.c.push('stale', '', 0);
  run(r3.c, 0, 5, (t) => t > 0.05 && t < CALLOUT.STALE + 0.3); // (a long pop in the way)
  assert.deepEqual(r3.shown(), ['first'], 'waited too long: dropped');
});

test('call-outs wait while a centre pop (चलो!, ESCAPED!) is playing', () => {
  const { c, shown } = rig();
  c.push('PERFECT START!', 'nitro', 0);
  c.update(0, true);
  assert.deepEqual(shown(), []);
  run(c, 0, 0.88, () => true);
  assert.deepEqual(shown(), []);
  run(c, 0.9, 1.2, () => false);
  assert.deepEqual(shown(), ['PERFECT START!']);
});

test('stacking: nothing moves when nothing is in the way', () => {
  const boxes = [
    { x0: 400, x1: 870, y0: 18, h: 60 }, // banner
    { x0: 560, x1: 720, y0: 90, h: 50 }, // ticker
    { x0: 440, x1: 840, y0: 150, h: 60 }, // call-out
  ];
  assert.deepEqual(stackColumn(boxes), [0, 0, 0]);
});

test('stacking: a two-line banner pushes the ticker down, and the call-out under that', () => {
  // (desktop 1280x720, measured: banner 18-99, ticker at 74, call-out at 143)
  const boxes = [
    { x0: 24, x1: 210, y0: 16, h: 87, fixed: true }, // race info, top left: beside, not above
    { x0: 409, x1: 871, y0: 18, h: 81 },
    { x0: 567, x1: 714, y0: 74, h: 70 },
    { x0: 442, x1: 838, y0: 143, h: 61 },
  ];
  const s = stackColumn(boxes, { gap: 6 });
  assert.equal(s[0], 0);
  assert.equal(s[1], 0, 'the banner keeps its place');
  assert.equal(74 + s[2], 18 + 81 + 6, 'the ticker drops just below the banner');
  assert.equal(143 + s[3], 74 + s[2] + 70 + 6, 'and the call-out just below the ticker');
});

test('stacking: on an upright phone the ticker clears the race info', () => {
  const boxes = [
    { x0: 14, x1: 150, y0: 8, h: 62, fixed: true }, // race info
    { x0: 274, x1: 378, y0: 54, h: 104, fixed: true }, // minimap
    { x0: 134, x1: 255, y0: 56, h: 60 }, // ticker: its left end runs under the race info
  ];
  const s = stackColumn(boxes, { gap: 6 });
  assert.equal(56 + s[2], 8 + 62 + 6);
});

test('stacking: the siren pill stays put and the banner comes in under it; nothing is shoved off screen', () => {
  const pill = { x0: 560, x1: 720, y0: 12, h: 70, fixed: true };
  const banner = { x0: 409, x1: 871, y0: 18, h: 81 };
  const s = stackColumn([pill, banner], { gap: 8 });
  assert.equal(s[0], 0);
  assert.equal(18 + s[1], 12 + 70 + 8);
  const low = stackColumn([{ x0: 0, x1: 100, y0: 0, h: 380, fixed: true }, { x0: 0, x1: 100, y0: 300, h: 60 }], { bottom: 400 });
  assert.equal(300 + low[1] + 60, 400, 'held at the bottom edge');
});

test('stacking: a banner that reaches down onto the big number in the middle goes below it, whatever is lower', () => {
  // (a short phone on its side: the banner at the top, the 2 popping in just under it)
  const pop = { x0: 230, x1: 340, y0: 53, h: 139, fixed: true, over: true };
  const banner = { x0: 156, x1: 424, y0: 6, h: 90 };
  const [, shift] = stackColumn([pop, banner], { gap: 6, bottom: 312 });
  assert.equal(shift, 53 + 139 + 6 - 6, 'just below the number');
  // (anything else fixed that merely starts lower down still doesn't push it: it's the one in the way)
  const [, still] = stackColumn([{ ...pop, over: false }, banner], { gap: 6, bottom: 312 });
  assert.equal(still, 0);
  // (and clear of it, nothing moves)
  assert.deepEqual(stackColumn([pop, { ...banner, h: 40 }], { gap: 6 }), [0, 0]);
});

test('stacking: a wide call-out that may not go onto the buttons takes its place first, and the banner goes under it', () => {
  // (a short window: the pill, a banner, and a call-out as wide as the screen,
  // whose floor is the top of the corner buttons; the banner isn't over them)
  const pill = { x0: 220, x1: 500, y0: 12, h: 70, fixed: true };
  const banner = { x0: 185, x1: 515, y0: 96, h: 80 };
  const callout = { x0: 90, x1: 610, y0: 112, h: 70, floor: 230 };
  const s = stackColumn([pill, banner, callout], { gap: 6, bottom: 552 });
  const b = [96 + s[1], 96 + s[1] + 80];
  const c = [112 + s[2], 112 + s[2] + 70];
  assert.ok(c[1] <= 230, 'the call-out stays off the buttons');
  assert.ok(b[1] <= c[0] || c[1] <= b[0], 'and off the banner');
  assert.ok(b[0] >= 82, 'and the banner off the pill');
  // (with room for both in the usual order, nothing changes: the banner keeps its place)
  const easy = stackColumn([pill, banner, { ...callout, floor: 444 }], { gap: 6, bottom: 552 });
  assert.equal(easy[1], 0);
  assert.equal(112 + easy[2], 96 + 80 + 6);
});
