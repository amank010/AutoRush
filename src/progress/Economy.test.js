import test from 'node:test';
import assert from 'node:assert/strict';
import { Profile, STATS, MAX_LEVEL, GIFTS, AUTO_GIFT_COINS, BOX_EVERY, BOX_COINS, BOOK } from './Profile.js';
import { mergeProfiles } from '../account/saveData.js';
import { LIVERIES, liveryOffered } from '../vehicles/liveries.js';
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
    if (!p.owns(lv.id) && lv.reward) {
      // (an event's prize, Dr. D's auto: never sold, only won, and then upgraded as any other)
      assert.equal(p.unlock(lv.id), false);
      assert.equal(p.award(lv.id), true);
      assert.equal(p.award(lv.id), false);
      assert.equal(p.points, before);
    } else if (!p.owns(lv.id)) {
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

test('the gift calendar: once a day, round seven days, a missed day waits; an N₂O start and an auto', () => {
  const { profile: p, store } = memory();
  const got = [];
  for (let i = 0; i < 7; i++) {
    const day = 21000 + i * 2; // (every other day: a missed day never drops it back)
    const g = p.claimDaily(day);
    got.push(g.kind === 'coins' ? g.points : g.kind);
    assert.equal(new Profile(store).claimDaily(day), null, 'not twice in a day');
  }
  assert.deepEqual(got, [200, 500, 600, 800, 'n2o', 1200, 'auto']);
  assert.equal(p.n2oStarts, 1);
  assert.equal(p.takeN2oStart(), true);
  assert.equal(p.takeN2oStart(), false);
  // day 7 gave the cheapest auto not owned; round again to day 1
  const pr = new Profile(store);
  assert.ok([...pr.owned].length >= 2, 'the gift auto is owned');
  assert.deepEqual(pr.dailyOffer(21020), { day: 1, kind: 'coins', points: 200 });
  assert.equal(pr.giftDay(21020), 1);
  pr.claimDaily(21020);
  assert.equal(pr.giftDay(21020), 1, 'today: the one just claimed');
  assert.equal(pr.giftDay(21021), 2);
  // every auto owned: coins instead
  for (const id of ['pink', 'electric', 'raja', 'neon', 'tiger', 'oranye', 'tuktuk']) pr.owned.add(id);
  const g7 = pr.giftOn(7);
  if (g7.kind === 'coins') assert.equal(g7.points, AUTO_GIFT_COINS);
  assert.equal(GIFTS.length, 7);
});

test('an old save carries on from its daily streak', () => {
  const { store } = memory();
  store('profile', { v: 4, points: 0, dailyDay: 20000, dailyStreak: 10 });
  assert.equal(new Profile(store).giftN, 3);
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
  assert.equal(sum.lines.find(l => l.kind === 'place').points, 900); // (1 lap, 1st: 600, x1.5 on Hard)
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
  assert.equal(easy.lines.find(l => l.kind === 'place').points, 480);
  assert.equal(starter.lines.find(l => l.kind === 'place').points, 600);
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

test("tomorrow's gift is known once today's is claimed", () => {
  const { profile: p } = memory();
  assert.equal(p.tomorrowOffer(21000), null); // (today's not claimed yet)
  p.claimDaily(21000);
  assert.deepEqual(p.tomorrowOffer(21000), { day: 2, kind: 'coins', points: 500 });
  p.claimDaily(21001);
  assert.deepEqual(p.tomorrowOffer(21001), { day: 3, kind: 'coins', points: 600 });
  assert.equal(p.tomorrowOffer(21002), null); // (a new day, not yet claimed)
});

test('the free box opens once every four hours, pays coins or an N₂O start, and survives reload', () => {
  const { profile: p, store } = memory();
  const t0 = 1_800_000_000_000;
  assert.equal(p.boxLeft(t0), 0); // the first one waits from the start
  const first = p.openBox(t0, () => 0.5);
  assert.equal(first.kind, 'coins');
  assert.ok(BOX_COINS.includes(first.points));
  assert.equal(p.points, first.points);
  assert.equal(p.openBox(t0 + 1000), null);
  assert.equal(p.boxLeft(t0 + 3600_000), BOX_EVERY - 3600_000);
  assert.equal(new Profile(store).boxLeft(t0 + BOX_EVERY - 1), 1);
  const n2o = p.openBox(t0 + BOX_EVERY, () => 0);
  assert.deepEqual(n2o, { kind: 'n2o', points: 0 });
  assert.equal(p.n2oStarts, 1);
  // the clock put back: the wait starts again rather than freezing
  assert.equal(p.boxLeft(t0), BOX_EVERY);
  assert.equal(p.openBox(t0 + BOX_EVERY - 1), null);
  // every coin amount can come out
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const draws = [0.9, (i % 10) / 10 + 0.01]; // (not an N₂O start, then the amount)
    seen.add(p.openBox(t0 + BOX_EVERY * (2 + i), () => draws.shift()).points);
  }
  for (const c of BOX_COINS) assert.ok(seen.has(c), `box can pay ${c}`);
});

test('the collection book pays each step once, as autos are owned', () => {
  const { profile: p, store } = memory();
  const { owned, total } = p.autoCount();
  assert.equal(owned, LIVERIES.filter((lv) => !lv.price && !lv.reward && liveryOffered(lv)).length); // the free autos: India's three
  assert.ok(owned >= 3 && owned < 5);
  const steps = p.bookSteps();
  assert.equal(steps.length, BOOK.length);
  assert.equal(steps.at(-1).autos, total);
  assert.equal(p.bookReady(), 1);
  assert.equal(p.claimBook(0).coins, BOOK[0].coins);
  assert.equal(p.points, BOOK[0].coins);
  assert.equal(p.claimBook(0), null);
  assert.equal(p.claimBook(1), null); // 5 autos not owned yet
  p.add(1_000_000);
  for (const lv of LIVERIES) p.unlock(lv.id);
  assert.equal(p.bookReady(), BOOK.length - 1);
  const before = p.points;
  for (let i = 1; i < BOOK.length; i++) assert.ok(p.claimBook(i));
  assert.equal(p.points, before + BOOK.slice(1).reduce((n, b) => n + b.coins, 0));
  assert.equal(new Profile(store).bookReady(), 0);
});

test('two devices: the free box is not opened twice and book steps paid on either stay paid', () => {
  const out = mergeProfiles(null, { boxAt: 500, bookPaid: 1, points: 0 }, { boxAt: 900, bookPaid: 4, points: 0 });
  assert.equal(out.boxAt, 900);
  assert.equal(out.bookPaid, 5);
});
