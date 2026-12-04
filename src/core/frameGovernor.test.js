import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FrameGovernor, startRatio, steadyMean, WINDOW } from './frameGovernor.js';

/** A fake game: a resolution between floor and max, and a GPU whose frame time is cost(ratio) ms. */
function phone({ ratio = 1.6, max = 2, floor = 1, cost = (r) => 10 * r * r, cpu = 0 } = {}) {
  const g = { ratio, max, floor, log: [] };
  const undo = [];
  g.ops = {
    lighter() {
      if (g.ratio <= g.floor + 0.01) return false;
      undo.push(g.ratio);
      g.ratio = Math.max(g.floor, g.ratio * 0.85);
      g.log.push('down');
      return true;
    },
    heavier() {
      if (g.ratio >= g.max - 0.01) return false;
      undo.push(g.ratio);
      g.ratio = Math.min(g.max, g.ratio * 1.1);
      g.log.push('up');
      return true;
    },
    undo() {
      if (!undo.length) return false;
      g.ratio = undo.pop();
      g.log.push('undo');
      return true;
    },
  };
  // a frame's interval on a 60 Hz screen: the work, rounded up to the next vsync (or to 30's slot)
  g.frame = (gov) => {
    const work = Math.max(cost(g.ratio), cpu);
    const slot = 1000 / gov.fps;
    return Math.max(slot, Math.ceil(work / (1000 / 60)) * (1000 / 60)) / 1000;
  };
  return g;
}

/** Race for `secs` seconds. */
function race(gov, g, secs) {
  let t = 0;
  while (t < secs) {
    const raw = g.frame(gov);
    gov.sample(raw, true, g.ops);
    t += raw;
  }
}

describe('frame governor (phones: an even frame rate, resolution by the GPU)', () => {
  it('skips the extra frames of a 120 Hz screen: 60 drawn a second', () => {
    const gov = new FrameGovernor();
    let drawn = 0;
    for (let i = 0; i < 120; i++) if (!gov.skip(i * (1000 / 120))) drawn++;
    assert.equal(drawn, 60);
  });

  it('draws every frame of a 60 Hz screen, early or late by a little', () => {
    const gov = new FrameGovernor();
    let drawn = 0;
    for (let i = 0; i < 60; i++) if (!gov.skip(i * (1000 / 60) + (i % 2 ? 1.2 : -1.2))) drawn++;
    assert.equal(drawn, 60);
  });

  it('a 90 Hz screen gets an even 45', () => {
    const gov = new FrameGovernor();
    let drawn = 0;
    for (let i = 0; i < 90; i++) if (!gov.skip(i * (1000 / 90))) drawn++;
    assert.equal(drawn, 45);
  });

  it('sharp first: a phone that misses 60 is held to an even 30 at its full resolution, no pixels taken', () => {
    const gov = new FrameGovernor();
    const g = phone({ ratio: 2, floor: 1.5, cost: (r) => 7 * r * r }); // 28 ms at 2x: on time for 30
    race(gov, g, 40);
    assert.ok(gov.locked);
    assert.equal(gov.fps, 30);
    assert.equal(g.ratio, 2, 'sharpness kept');
    assert.ok(!g.log.includes('down'), g.log.join());
  });

  it('a phone held back by its CPU keeps its resolution and is held to an even 30', () => {
    const gov = new FrameGovernor();
    const g = phone({ ratio: 2, floor: 1.5, cost: () => 8, cpu: 26 }); // 26 ms whatever the pixels
    race(gov, g, 20);
    assert.equal(g.ratio, 2);
    assert.ok(gov.locked);
    assert.equal(gov.fps, 30);
  });

  it('too slow even for 30: pixels go, a step at a time, never below the floor', () => {
    const gov = new FrameGovernor();
    const g = phone({ ratio: 2, floor: 1.5, cost: (r) => 11 * r * r }); // 44 ms at 2x, 25 ms at 1.5x
    race(gov, g, 40);
    assert.ok(gov.locked);
    assert.ok(g.ratio < 2 && g.ratio >= 1.5, `ratio ${g.ratio}`);
    assert.ok(g.frame(gov) <= 1 / 30 + 1e-6, `on time for 30 at ${g.ratio}`);
  });

  it('a very slow phone (5 fps) goes no lower than the floor', () => {
    const gov = new FrameGovernor();
    const g = phone({ ratio: 2, floor: 1.5, cost: (r) => 80 * r * r });
    race(gov, g, 40);
    assert.equal(g.ratio, 1.5);
    assert.ok(gov.locked);
  });

  it('a fast phone stays at its full resolution and at 60', () => {
    const gov = new FrameGovernor();
    const g = phone({ ratio: 2, max: 2, floor: 1.5, cost: (r) => 3 * r * r });
    race(gov, g, 60);
    assert.equal(g.ratio, 2);
    assert.ok(!gov.locked);
    assert.equal(g.log.length, 0);
  });

  it('one that settled lower last time climbs back while there is time to spare', () => {
    const gov = new FrameGovernor();
    const g = phone({ ratio: 1.5, max: 2, floor: 1.5, cost: (r) => 3 * r * r });
    race(gov, g, 80);
    assert.ok(g.ratio >= 1.99, `ratio ${g.ratio}`);
    assert.ok(!gov.locked);
  });

  it('a step up that costs the frame rate is undone, and is the ceiling', () => {
    const gov = new FrameGovernor();
    // on time up to ~1.75x, late above
    const g = phone({ ratio: 1.5, max: 2, floor: 1.5, cost: (r) => (r > 1.75 ? 22 : 15) });
    race(gov, g, 80);
    assert.ok(g.ratio > 1.5 && g.ratio <= 1.75, `ratio ${g.ratio}`);
    assert.equal(g.log.filter((x) => x === 'undo').length, 1);
    assert.equal(g.log.at(-1), 'undo', 'no climbing past the ceiling once found');
  });

  it('a hitch (one long frame) is not a slow phone', () => {
    const gov = new FrameGovernor();
    const g = phone({ ratio: 1.6, cost: () => 12 });
    gov.sample(0.27, true, g.ops); // the countdown's start
    race(gov, g, 10);
    assert.ok(!g.log.includes('down'), g.log.join());
  });

  it('judges racing only: a menu says nothing, and its frames are not counted', () => {
    const gov = new FrameGovernor();
    const g = phone({ ratio: 2, cost: () => 40 });
    for (let i = 0; i < 1000; i++) gov.sample(0.04, false, g.ops);
    assert.equal(g.ratio, 2);
    assert.equal(gov.sum, 0);
    // (one window of racing is WINDOW s)
    let t = 0;
    while (t < WINDOW - 0.05) { gov.sample(0.04, true, g.ops); t += 0.04; }
    assert.equal(g.log.length, 0);
  });

  it('a hitch is left out of the mean; a slow frame rate is not', () => {
    const smooth = Array(100).fill(1 / 60);
    assert.ok(Math.abs(steadyMean([...smooth, 0.27]) - 1 / 60) < 1e-9);
    assert.ok(Math.abs(steadyMean(Array(8).fill(0.25)) - 0.25) < 1e-9);
    // a ragged 40-odd: 16 and 33 ms frames, both counted
    const ragged = Array.from({ length: 80 }, (_, i) => (i % 2 ? 1 / 60 : 1 / 30));
    assert.ok(Math.abs(steadyMean(ragged) - 0.025) < 1e-9);
  });

  it('starts where the phone settled last time, else at its full resolution', () => {
    assert.equal(startRatio({ max: 2, floor: 1.5 }), 2);
    assert.equal(startRatio({ max: 2, floor: 1.5, saved: 1.7 }), 1.7);
    assert.equal(startRatio({ max: 2, floor: 1.5, saved: 1.13 }), 1.5, 'never under the floor');
    assert.equal(startRatio({ max: 2, floor: 1.5, saved: 5 }), 2);
    assert.equal(startRatio({ max: 1.5, floor: 1 }), 1.5);
  });
});
