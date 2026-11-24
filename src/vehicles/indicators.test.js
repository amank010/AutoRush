import test from 'node:test';
import assert from 'node:assert/strict';
import { Track, wrapAngle } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { findTurns, turnsOf, Indicators, FLASH_HZ, SIGNAL, TURN, flashLevel } from './indicators.js';
import { Vehicle } from './Vehicle.js';
import { AIDriver, RacingData } from './AIDriver.js';
import { LIVERIES } from './liveries.js';
import { mulberry32 } from '../world/textures.js';

const tracks = new Map();
const trackOf = (id) => {
  if (!tracks.has(id)) tracks.set(id, new Track(TRACKS.find((t) => t.id === id)));
  return tracks.get(id);
};
const DEG = Math.PI / 180;

test('turns: every track has its junctions and U-turns, and they are real ones', () => {
  for (const layout of TRACKS) {
    const tr = trackOf(layout.id);
    const { list, at } = findTurns(tr);
    assert.ok(list.length >= 2, `${layout.id}: ${list.length} turns`);
    list.forEach((t, n) => {
      assert.ok(Math.abs(t.angle) >= TURN.angle, `${layout.id} turn ${n}: ${(t.angle / DEG).toFixed(0)}°`);
      assert.equal(t.side, Math.sign(t.angle));
      // somewhere in it, tighter than a junction's radius
      let k = 0;
      for (let s = t.s0; s < t.s0 + t.len; s += tr.ds) k = Math.max(k, Math.abs(tr.curv[tr.indexAt(s)]));
      assert.ok(k >= 1 / TURN.radius, `${layout.id} turn ${n} is a gentle bend (r ${(1 / k).toFixed(0)} m)`);
      // the middle of the bend is that turn's (the stretch either side may go to a neighbour)
      assert.equal(at[tr.indexAt(t.s0 + t.len / 2)], n, `${layout.id} turn ${n}`);
    });
  }
  // Marine Drive: one U-turn, through the G Road median (a right, on the left-hand side of the road)
  const marine = findTurns(trackOf('marine')).list;
  const uTurns = marine.filter((t) => Math.abs(t.angle) > 150 * DEG);
  assert.equal(uTurns.length, 1);
  assert.equal(uTurns[0].side, -1);
  assert.ok(marine.some((t) => t.side === 1), 'the left at Kilachand Chowk');
  // NH-48: the two U-turn flyovers, nothing else (the expressway's bends are wide)
  const nh48 = findTurns(trackOf('nh48')).list;
  assert.deepEqual(nh48.map((t) => [t.side, Math.abs(t.angle) > 170 * DEG]), [[-1, true], [-1, true]]);
});

test('turns: a wide bend is not one, however far round it goes', () => {
  // the circle round India Gate is a ring road: its corners (r ~50 m) are no turns
  const tr = trackOf('kartavya');
  const { list } = turnsOf(tr);
  for (const t of list) {
    let k = 0;
    for (let s = t.s0; s < t.s0 + t.len; s += tr.ds) k = Math.max(k, Math.abs(tr.curv[tr.indexAt(s)]));
    assert.ok(1 / k < TURN.radius);
  }
  // and turnsOf works a track out once
  assert.equal(turnsOf(tr), turnsOf(tr));
});

/**
 * Drive the centre line through a stretch of road at `speed`, the nose
 * along the road (plus `wobble(t)`), steering `steer(s, t)`; returns each
 * frame's flashers.
 */
function drive(tr, from, to, { speed = 12, steer = () => 0, wobble = () => 0, dt = 1 / 60 } = {}) {
  const v = { track: tr, proj: { s: from }, heading: 0, speed, steerSmooth: 0, crash: null, frozen: false };
  const sig = new Indicators();
  const out = [];
  let s = from;
  for (let t = 0; s < to; t += dt) {
    s += speed * dt;
    v.proj.s = tr.wrapS(s);
    v.heading = wrapAngle(tr.frameAt(s).heading + wobble(t));
    v.steerSmooth = steer(s, t);
    sig.update(dt, v);
    out.push({ s, t, left: sig.left, right: sig.right, turned: wrapAngle(tr.frameAt(s).heading - tr.frameAt(from).heading) });
  }
  return out;
}

const inBend = (t) => (s) => s >= t.s0 && s <= t.s0 + t.len;

test('indicator: on once the auto has made half the turn, on the turn side, off after it', () => {
  const tr = trackOf('marine');
  const { list } = turnsOf(tr);
  for (const turn of [list.find((t) => Math.abs(t.angle) > 150 * DEG), list.find((t) => t.side === 1)]) {
    const into = inBend(turn);
    // steering into it (steer +1 is right)
    const frames = drive(tr, turn.s0 - 40, turn.s0 + turn.len + 60, { steer: (s) => (into(s) ? -turn.side * 0.8 : 0) });
    const on = (f) => (turn.side > 0 ? f.left : f.right);
    const off = (f) => (turn.side > 0 ? f.right : f.left);
    const first = frames.findIndex((f) => on(f) !== -1);
    assert.ok(first > 0, 'it came on');
    // not before half the turn was made (the road's heading, which the auto keeps to here)
    assert.ok((frames[first].turned * turn.side) / Math.abs(turn.angle) >= SIGNAL.half - 0.02, `on at ${(frames[first].turned / DEG).toFixed(0)}° of ${(turn.angle / DEG).toFixed(0)}°`);
    // a flasher starts with a flash: it glows up at once
    assert.ok(on(frames[first + 1]) > 0);
    assert.ok(frames.slice(first, first + 8).some((f) => on(f) > 0.95), 'fully lit within a tenth of a second or so');
    assert.ok(frames.every((f) => off(f) === -1), 'the other side never flashes');
    // it flashes: lit, dark, lit…
    const run = frames.slice(first).filter((f) => on(f) !== -1);
    assert.ok(run.some((f) => on(f) === 0) && run.filter((f) => on(f) > 0.95).length > 10);
    // two flashes at least, and off again before the stretch after the turn is done
    const lastOn = frames.findLastIndex((f) => on(f) !== -1);
    assert.ok(frames[lastOn].t - frames[first].t >= SIGNAL.minOn - 0.05);
    assert.ok(lastOn < frames.length - 1, 'it went off');
    assert.equal(frames.slice(lastOn + 1).every((f) => on(f) === -1), true);
  }
});

test('indicator: not without steering into the turn, and never for a wiggle on a straight', () => {
  const tr = trackOf('marine');
  const { list } = turnsOf(tr);
  const turn = list.find((t) => t.side === 1);
  // round the turn without a hand on the bars (a slide, a shove): no indicator
  const idle = drive(tr, turn.s0 - 40, turn.s0 + turn.len + 40);
  assert.ok(idle.every((f) => f.left === -1 && f.right === -1));
  // steering the wrong way through it: none either
  const wrong = drive(tr, turn.s0 - 40, turn.s0 + turn.len + 40, { steer: () => turn.side });
  assert.ok(wrong.every((f) => f.left === -1 && f.right === -1));
  // left, right, left on the Queen's Necklace (a long sweep, no turn): nothing
  const { at } = turnsOf(tr);
  const clear = (a) => {
    for (let s = a; s <= a + 300; s += 2) if (at[tr.indexAt(s)] !== -1) return false;
    return true;
  };
  let s0 = 0;
  while (!clear(s0)) s0 += 10;
  const wiggle = drive(tr, s0, s0 + 300, { steer: (s, t) => (Math.sin(t * 4) > 0 ? 1 : -1), wobble: (t) => Math.sin(t * 4) * 0.5 });
  assert.ok(wiggle.every((f) => f.left === -1 && f.right === -1));
});

test('hazards: both sides flash together, once a second, fading up and down', () => {
  const sig = new Indicators();
  const v = { track: null, proj: { s: 0 }, heading: 0, speed: 0, steerSmooth: 0, crash: null, frozen: false };
  const dt = 1 / 60;
  let flashes = 0;
  let lit = false;
  let steps = 0;
  let prev = null;
  for (let i = 0; i < 600; i++) {
    sig.update(dt, v, true);
    assert.equal(sig.left, sig.right);
    assert.ok(sig.left >= 0 && sig.left <= 1);
    if (!lit && sig.left > 0.5) flashes++;
    lit = sig.left > 0.5;
    // no jump from dark to fully lit or back: it glows up and fades away
    if (prev !== null) steps = Math.max(steps, Math.abs(sig.left - prev));
    prev = sig.left;
  }
  // 10 s: FLASH_HZ flashes a second
  assert.ok(Math.abs(flashes - 10 * FLASH_HZ) <= 1, `${flashes} flashes`);
  assert.ok(steps < 0.5, `a jump of ${steps.toFixed(2)} in one frame`);
  // dark for a good part of each cycle, fully lit for another
  assert.equal(flashLevel(0.8), 0);
  assert.equal(flashLevel(0.3), 1);
  // parked no longer: they stop
  sig.update(dt, v, false);
  assert.equal(sig.left, -1);
  assert.equal(sig.right, -1);
});

test('indicators on a real lap: a rival signals at the turns it takes, the right way, and only there', () => {
  for (const id of ['marine', 'cp', 'nh48', 'redfort']) {
    const tr = trackOf(id);
    const { list, at } = turnsOf(tr);
    const v = new Vehicle({ track: tr, model: {}, livery: LIVERIES[0] });
    v.syncModel = () => {};
    v.place(-25.5, 2.7);
    const ai = new AIDriver(v, tr, new RacingData(tr), mulberry32(7), 'normal');
    const seen = new Set();
    const dt = 1 / 60;
    let was = 0;
    for (let t = 0; t < 400 && v.progress < tr.length; t += dt) {
      ai.update(dt, [v], null);
      v.step(dt / 2);
      v.step(dt / 2);
      v.signals.update(dt, v);
      const side = v.signals.left !== -1 ? 1 : v.signals.right !== -1 ? -1 : 0;
      const here = at[tr.indexAt(v.proj.s)];
      if (side && !was) {
        // it comes on in the turn it is for, half way round it at least, that turn's way
        const k = v.signals.for;
        assert.equal(here, k, `${id}: came on at s ${v.proj.s.toFixed(0)}, off its turn`);
        assert.ok(tr.deltaS(list[k].s0, v.proj.s) > 0, `${id}: came on at s ${v.proj.s.toFixed(0)}, before the turn`);
        assert.equal(side, list[k].side);
        seen.add(k);
      }
      // never on through a turn the other way
      if (side && here >= 0) assert.ok(list[here].side === side, `${id}: indicating ${side > 0 ? 'left' : 'right'} through a ${side > 0 ? 'right' : 'left'} turn at s ${v.proj.s.toFixed(0)}`);
      was = side;
    }
    assert.ok(v.progress >= tr.length, `${id}: the lap`);
    assert.ok(seen.size >= Math.ceil(list.length * 0.75), `${id}: signalled ${seen.size} of ${list.length} turns`);
  }
});
