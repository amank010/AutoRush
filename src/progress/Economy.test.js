import test from 'node:test';
import assert from 'node:assert/strict';
import { Profile, STATS, MAX_LEVEL, DAILY } from './Profile.js';
import { LIVERIES } from '../vehicles/liveries.js';
import { Challenges, challengesFor, msToReset } from './Challenges.js';
import { RaceRewards } from './RaceRewards.js';

function memory(profile) {
  const data = { profile };
  const store = (key, value) => value === undefined ? structuredClone(data[key]) : (data[key] = structuredClone(value));
  return { store, data, profile: new Profile(store) };
}

test('every auto unlock and every upgrade spends once, caps at five, and survives reload', () => {
  const { profile: p, store } = memory();
  p.add(1_000_000);
  for (const lv of LIVERIES) {
    const before = p.points;
    if (!p.owns(lv.id)) {
      assert.equal(p.unlock(lv.id), true);
      assert.equal(p.points, before - lv.price);
    }
    assert.equal(p.unlock(lv.id), false);
    for (const { key } of STATS) {
      let previous = p.statAt(lv.id, key);
      for (let n = 1; n <= MAX_LEVEL; n++) {
        const cost = p.upgradeCost(lv.id, key);
        const balance = p.points;
        assert.equal(p.upgrade(lv.id, key), true);
        assert.equal(p.points, balance - cost);
        assert.equal(p.level(lv.id, key), n);
        assert.ok(p.statAt(lv.id, key) > previous);
        previous = p.statAt(lv.id, key);
      }
      assert.equal(p.upgrade(lv.id, key), false);
      assert.equal(p.upgradeCost(lv.id, key), null);
      assert.equal(new Profile(store).statAt(lv.id, key), lv.maxStats[key]);
    }
  }
});

test('invalid rewards and upgrade keys cannot poison the wallet', () => {
  const { profile: p } = memory();
  p.add(500);
  for (const amount of [NaN, Infinity, -Infinity, undefined, 'broken', -20]) p.add(amount);
  assert.equal(p.points, 500);
  assert.equal(p.earned, 500);
  for (const key of ['bogus', 'growth', '__proto__']) {
    assert.equal(p.upgradeCost('classic', key), null);
    assert.equal(p.upgrade('classic', key), false);
  }
  assert.equal(p.points, 500);
});

test('malformed saved collections and upgrade levels recover without breaking driving', () => {
  for (const owned of [{}, 7, true, null]) {
    const { profile: p } = memory({ owned, levels: { classic: { topSpeed: 'NaN', accel: -10, handling: 999 } }, earned: 'oops', dailyStreak: -1 });
    assert.equal(p.owns('classic'), true);
    for (const { key } of STATS) {
      assert.ok(Number.isFinite(p.statAt('classic', key)));
      assert.ok(p.level('classic', key) >= 0 && p.level('classic', key) <= MAX_LEVEL);
    }
    assert.ok(Number.isFinite(p.earned));
  }
});

test('daily bonuses cannot be claimed twice, grow through day seven, and reset after a gap', () => {
  const { profile: p, store } = memory();
  for (let i = 0; i < 9; i++) {
    const day = 21000 + i;
    assert.equal(p.claimDaily(day).points, DAILY[Math.min(i, DAILY.length - 1)]);
    assert.equal(new Profile(store).claimDaily(day), null);
  }
  assert.deepEqual(p.dailyOffer(21010), { day: 1, points: 100 });
});

test('win streaks pay every third win and a loss resets the run', () => {
  const { profile: p } = memory();
  for (let i = 1; i <= 6; i++) assert.equal(p.recordRace(1).streakBonus, i % 3 === 0);
  assert.equal(p.recordRace(2).streak, 0);
  assert.equal(p.bestStreak, 6);
  assert.equal(p.wins, 6);
  assert.equal(p.races, 7);
});

test('daily challenges are deterministic, varied and pay the sweep only once', () => {
  for (let d = 20750; d < 20810; d++) {
    const a = challengesFor(d);
    assert.equal(new Set(a.map(c => c.id)).size, 3);
    assert.deepEqual(a, challengesFor(d));
    assert.ok(a.every(c => !challengesFor(d - 1).some(p => p.id === c.id)));
  }
  const { store } = memory();
  const c = new Challenges(store);
  const stats = Object.fromEntries(c.list.map(r => [r.stat, r.goal]));
  assert.equal(c.wouldComplete(stats).length, 3);
  assert.equal(c.doneCount, 0);
  assert.equal(c.record(stats).total, 1850);
  assert.equal(new Challenges(store).record(stats).total, 0);
  assert.equal(msToReset(new Date(2026, 9, 25, 23, 59, 30)), 30_000);
});

function rewards(options = {}) {
  const player = { progress: 0, lapsDone: 0, speedAbs: 20, finished: false, driftAmt: 0, driftAngle: 0 };
  const rivals = [1, 2, 3].map(progress => ({ progress }));
  const r = new RaceRewards({ laps: 3, difficulty: 'normal', ...options });
  r.start([player, ...rivals], player);
  return { r, player, rivals };
}

test('overtakes chain and cannot be farmed repeatedly on the same lap', () => {
  const { r, player, rivals } = rewards();
  player.progress = 4;
  r.update(1 / 60, true, false);
  assert.equal(r.total, 50 + 75 + 100);
  assert.equal(r.stats().triple, 1);
  player.progress = 0;
  r.update(1 / 60, true, false);
  player.progress = 4;
  r.update(1 / 60, true, false);
  assert.equal(r.total, 225);
  rivals[0].gone = true;
  player.lapsDone = 1;
  player.progress = 0;
  r.update(4, false, false);
  player.progress = 4;
  r.update(1 / 60, true, false);
  assert.equal(r.tally.get('overtake').count, 5);
});

test('full throttle pays only continuous driving, ignoring teleports and braking', () => {
  const { r, player } = rewards();
  r.rivals = [];
  for (let i = 0; i < 1000; i++) { player.progress++; r.update(0.04, true, false); }
  assert.equal(r.total, 100);
  player.progress += 1000;
  r.update(0.04, true, false);
  assert.equal(r.total, 100);
  player.progress += 100;
  r.update(0.4, false, true);
  assert.equal(r.throttleFrac, 0);
});

test('drifts pay at the finish line and are lost after hitting a wall', () => {
  const { r, player } = rewards();
  r.rivals = [];
  player.driftAmt = 1;
  player.driftAngle = 0.4;
  for (let i = 0; i < 60; i++) { player.progress++; r.update(0.05, true, false); }
  player.finished = true;
  r.update(0.05, true, false);
  assert.equal(r.stats(1).driftM, 60);
  assert.equal(r.finish(1).lines.find(l => l.kind === 'drift')?.points, 30);
  const hit = rewards();
  hit.r.driftDist = 50;
  hit.player.driftWall = true;
  hit.r.update(0.05, true, false);
  assert.equal(hit.r.driftTotal, 0);
});

test('race payouts apply laps and difficulty while challenge payouts remain unscaled', () => {
  const { r } = rewards({ laps: 1, difficulty: 'hard' });
  r.perfectStart();
  r.nitro();
  r.bestLap();
  r.lapLeader();
  r.air(1);
  r.takedown();
  const sum = r.finish(1, { streakBonus: true, streak: 3 }, { challenges: { total: 200, done: [{}] }, cup: { position: 1, points: 750 } });
  assert.equal(sum.total, sum.lines.reduce((s, l) => s + l.points, 0));
  assert.equal(sum.lines.find(l => l.kind === 'place').points, 375);
  assert.equal(sum.lines.find(l => l.kind === 'challenge').points, 200);
  assert.equal(r.stats(1).takedown, 1);
  // a canister counts for the daily challenge, but pays nothing (the user's call)
  assert.equal(r.stats(1).nitro, 1);
  assert.ok(!sum.lines.some(l => l.kind === 'nitro'), 'no N₂O line on the results');
});

test("a new player's starter races pay in full on Easy, and finishing the very first pays its bonus once", () => {
  // Easy is x0.8 as ever, but not in a starter race (progress/starter.js)
  const easy = rewards({ laps: 1, difficulty: 'easy' }).r.finish(1);
  const starter = rewards({ laps: 1, difficulty: 'easy', starter: true }).r.finish(1);
  assert.equal(easy.lines.find(l => l.kind === 'place').points, 200);
  assert.equal(starter.lines.find(l => l.kind === 'place').points, 250);
  assert.equal(starter.starter, true);
  assert.equal(easy.starter, false);
  // the first race: its bonus, itemised on the results
  const first = rewards({ laps: 1, difficulty: 'easy', starter: true }).r.finish(1, null, { first: true });
  assert.equal(first.lines.find(l => l.kind === 'firstRace')?.points, 300);
  assert.equal(first.total, first.lines.reduce((s, l) => s + l.points, 0));
  assert.ok(!starter.lines.some(l => l.kind === 'firstRace'), 'only the first race pays it');
  // caught or wrecked, it isn't a finish: no bonus (busted()/wreckedOut() don't take it)
  const caught = rewards({ laps: 1, difficulty: 'easy', starter: true }).r.busted(0);
  assert.ok(!caught.lines.some(l => l.kind === 'firstRace'));
  assert.equal(caught.starter, true);
});

test("tomorrow's daily bonus is known once today's is claimed", () => {
  const { profile: p } = memory();
  assert.equal(p.tomorrowOffer(21000), null); // (today's not claimed: tomorrow's depends on it)
  p.claimDaily(21000);
  assert.deepEqual(p.tomorrowOffer(21000), { day: 2, points: DAILY[1] });
  p.claimDaily(21001);
  assert.deepEqual(p.tomorrowOffer(21001), { day: 3, points: DAILY[2] });
  assert.equal(p.tomorrowOffer(21002), null); // (a new day, not yet claimed)
  for (let d = 21002; d < 21012; d++) p.claimDaily(d);
  assert.deepEqual(p.tomorrowOffer(21011), { day: 13, points: DAILY.at(-1) }); // (the top of the ladder from day 7 on)
});
