import test from 'node:test';
import assert from 'node:assert/strict';
import { Profile, dayNumber } from '../progress/Profile.js';
import { Challenges } from '../progress/Challenges.js';
import { RaceRewards } from '../progress/RaceRewards.js';
import { STAR_PAY, starGoals, starsMet } from '../progress/stars.js';
import { weekTrack, weekNumber } from '../progress/comeback.js';
import { TRACKS } from '../track/layouts/index.js';
import { applyOp, openWallet } from './apply.js';
import { readReport } from './settle.js';
import { raceLimits, boundTally } from './limits.js';

const NOW = Date.UTC(2026, 11, 14, 12);
const TODAY = 20801;
const ctx = (extra = {}) => ({ now: NOW, today: TODAY, ...extra });

/** A wallet with `coins` and `races` already (through the rules: a bonus op, then races counted). */
function wallet({ coins = 0, races = 5 } = {}) {
  const w = openWallet(null, { today: TODAY });
  w.profile.races = races;
  w.profile.save();
  let state = w.state();
  if (coins) state = applyOp(state, { kind: 'bonus' }, ctx({ api: true, bonus: coins })).state;
  return state;
}

/** One honest race, as the game plays it: a live RaceRewards with its awards. */
function playRace({ laps = 3, difficulty = 'normal' } = {}) {
  const rr = new RaceRewards({ laps, difficulty });
  rr.player = { finished: false }; // (RaceRewards.start gives it the player's auto)
  rr._award('overtake', 50, 'OVERTAKE');
  rr._award('overtake', 75, 'DOUBLE OVERTAKE');
  rr._award('overtake', 50, 'OVERTAKE');
  rr._award('drift', 60, 'DRIFT');
  rr._award('throttleKm', 100, '1 KM');
  rr.air(1.2);
  rr.bestLap();
  rr.lapLeader();
  rr.lapLeader();
  rr.escape(2);
  rr.wrecked({}, false);
  rr.nitro();
  return rr;
}

/**
 * What Game._showResults and _showRewards bank for that race today, on a copy
 * of the same profile (the game's own steps, with its own RaceRewards).
 */
function gameBanks(state, rr, { track, laps, difficulty, position, seconds }) {
  const data = structuredClone({ profile: state.profile, challenges: state.challenges });
  const store = (k, v) => (v === undefined ? structuredClone(data[k] ?? null) : ((data[k] = structuredClone(v)), v));
  const pr = new Profile(store);
  const chals = new Challenges(store, () => TODAY);
  pr.recordPlace(track, position, difficulty);
  const streak = pr.recordRace(position);
  const chal = chals.record({ ...rr.stats(position), cup: 0 });
  const goals = starGoals(track, laps, difficulty);
  const fresh = pr.addStars(track, starsMet(goals, { ...rr.stats(position), time: seconds }), difficulty);
  const stars = { fresh, points: fresh * STAR_PAY[difficulty] };
  const owned = TRACKS.filter((t) => pr.ownsTrack(t.id)).map((t) => t.id);
  const sum = rr.finish(position, streak, { challenges: chal, cup: null, first: false, stars, week: track === weekTrack(owned, weekNumber(NOW)) });
  pr.add(sum.total);
  return { total: sum.total, points: pr.points, profile: data.profile };
}

const reportOf = (rr, { track = 'cyber', laps = 3, difficulty = 'normal', position = 2, seconds = 240, ...extra } = {}) => ({
  track,
  laps,
  payLaps: laps,
  difficulty,
  outcome: 'finish',
  position,
  seconds,
  tally: Object.fromEntries(rr.tally),
  stats: rr.stats(position),
  ...extra,
});

test('an honest race pays exactly what the game pays, nothing cut', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    for (const position of [1, 4, 8]) {
      const state = wallet({ coins: 1000 });
      const rr = playRace({ difficulty });
      const want = gameBanks(state, rr, { track: 'cyber', laps: 3, difficulty, position, seconds: 240 });
      const got = applyOp(state, { kind: 'race', args: { report: reportOf(playRace({ difficulty }), { difficulty, position }) } }, ctx({ raceSeconds: 250 }));
      assert.equal(got.result.ok, true);
      assert.deepEqual(got.result.flags, [], `${difficulty} P${position}: nothing flagged`);
      assert.equal(got.result.sum.total, want.total, `${difficulty} P${position}: the same total`);
      assert.equal(got.balance, want.points);
      assert.equal(got.delta, want.total);
      assert.deepEqual(got.state.profile.stars, want.profile.stars);
      assert.equal(got.state.profile.races, want.profile.races);
    }
  }
});

test('a made-up race is cut to what a race that long could earn', () => {
  const state = wallet();
  const report = {
    ...reportOf(playRace(), { seconds: 240 }),
    tally: { overtake: { count: 9999, points: 9_999_999 }, drift: { count: 3, points: 500_000 }, cash: { count: 1, points: 1e9 }, nitro: { count: 2, points: 900 } },
  };
  const { result, balance } = applyOp(state, { kind: 'race', args: { report } }, ctx({ raceSeconds: 240 }));
  assert.equal(result.ok, true);
  assert.ok(result.flags.includes('overtake:count'));
  assert.ok(result.flags.includes('overtake:points'));
  assert.ok(result.flags.includes('drift:points'));
  assert.ok(result.flags.includes('unknown:cash'));
  assert.ok(result.flags.includes('nitro:points'));
  // the best a 3-lap race can do: every rival passed every lap, chained (MAX_RIVALS 11 × 3), plus three capped drifts
  const lim = raceLimits({ laps: 3, mult: 1, seconds: 240 });
  const most = Math.floor(lim.overtake.points(lim.overtake.count)) + Math.floor(lim.drift.points(3));
  assert.ok(result.sum.total < most + 5000, `paid ${result.sum.total}`);
  assert.ok(balance < 20_000);
});

test("the API's clock, not the report's, decides how much a race could earn", () => {
  const { tally, flags } = boundTally({ throttleKm: { count: 50, points: 5000 } }, raceLimits({ laps: 3, mult: 1, seconds: 60 }));
  assert.deepEqual(flags, ['throttleKm:count', 'throttleKm:points']);
  assert.equal(tally.throttleKm.count, 5); // (70 m/s for 60 s: 4.2 km, + 1)
});

test('a finish quicker than the track allows is not paid', () => {
  const state = wallet();
  const { result, delta, state: after } = applyOp(state, { kind: 'race', args: { report: reportOf(playRace()) } }, ctx({ raceSeconds: 20 }));
  assert.deepEqual(result, { ok: false, reason: 'too_fast' });
  assert.equal(delta, 0);
  assert.equal(after.profile.races, state.profile.races);
});

test("a starter race's full pay is only for a new player", () => {
  const veteran = applyOp(wallet({ races: 9 }), { kind: 'race', args: { report: reportOf(playRace({ difficulty: 'easy' }), { difficulty: 'easy', starter: true }) } }, ctx());
  assert.ok(veteran.result.flags.includes('starter'));
  assert.equal(veteran.result.sum.mult, 0.8);
  const fresh = applyOp(wallet({ races: 0 }), { kind: 'race', args: { report: reportOf(playRace({ difficulty: 'easy' }), { difficulty: 'easy', starter: true, first: true }) } }, ctx());
  assert.deepEqual(fresh.result.flags, []);
  assert.equal(fresh.result.sum.mult, 1);
  assert.ok(fresh.result.sum.lines.some((l) => l.kind === 'firstRace'));
});

test('busted: the fine comes off, the race pays nothing', () => {
  const state = wallet({ coins: 2000 });
  const { result, balance } = applyOp(state, { kind: 'race', args: { report: { ...reportOf(playRace()), outcome: 'busted', position: 8, fine: 500 } } }, ctx());
  assert.equal(result.taken, 500);
  assert.equal(result.sum.total, 0);
  assert.equal(balance, 1500);
});

test('a cup bonus needs a cup of races, and pays no more than its place could', () => {
  let state = wallet();
  const race = (cup) => applyOp(state, { kind: 'race', args: { report: reportOf(playRace(), { position: 1, cup }) } }, ctx());
  const early = race({ position: 1, points: 1500 });
  assert.ok(early.result.flags.includes('cup:early'));
  assert.ok(!early.result.sum.lines.some((l) => l.kind === 'cup'));
  state = early.state;
  state = race(null).state;
  state = race(null).state;
  const done = race({ position: 1, points: 99_999 });
  assert.ok(done.result.flags.includes('cup:points'));
  const line = done.result.sum.lines.find((l) => l.kind === 'cup');
  assert.equal(line.points, 1500); // (CUP_BONUS[0] at 3 laps)
  assert.equal(done.state.profile.cups, 1);
});

test('buying: the price comes from the rules, and never on credit', () => {
  const poor = applyOp(wallet({ coins: 100 }), { kind: 'buy.track', args: { id: 'nh48' } }, ctx());
  assert.equal(poor.result.ok, false);
  assert.equal(poor.delta, 0);
  const rich = applyOp(wallet({ coins: 1000 }), { kind: 'buy.track', args: { id: 'nh48' } }, ctx());
  assert.equal(rich.result.ok, true);
  assert.equal(rich.delta, -750);
  assert.ok(rich.state.profile.trackPurchases.nh48);
  const twice = applyOp(rich.state, { kind: 'buy.track', args: { id: 'nh48' } }, ctx());
  assert.equal(twice.result.ok, false);
});

test("a request can't use the API's own ops", () => {
  const r = applyOp(wallet(), { kind: 'bonus' }, ctx({ bonus: 1e6 }));
  assert.deepEqual(r.result, { ok: false, reason: 'unknown_op' });
  assert.equal(r.delta, 0);
});

test('the free box: the game can tell what it holds, as the API will roll it', () => {
  const state = { ...wallet(), meta: { boxSeed: 12345 } };
  const a = applyOp(state, { kind: 'box' }, ctx());
  const b = applyOp(state, { kind: 'box' }, ctx());
  assert.equal(a.result.ok, true);
  assert.deepEqual(a.result, b.result);
  assert.equal(a.delta, b.delta);
  assert.notEqual(a.state.meta.boxSeed, 12345);
  assert.equal(applyOp(a.state, { kind: 'box' }, ctx()).result.ok, false, 'not again within four hours');
});

test('the daily gift: once on a day', () => {
  const a = applyOp(wallet(), { kind: 'daily' }, ctx());
  assert.equal(a.result.ok, true);
  assert.equal(a.delta, 200);
  assert.equal(applyOp(a.state, { kind: 'daily' }, ctx()).result.ok, false);
  assert.equal(applyOp(a.state, { kind: 'daily' }, ctx({ today: TODAY + 1 })).result.ok, true);
});

test("a report that isn't a race is refused", () => {
  for (const report of [null, {}, { ...reportOf(playRace()), track: 'nowhere' }, { ...reportOf(playRace()), outcome: 'timeUp' }, { ...reportOf(playRace()), position: 0 }]) {
    assert.equal(readReport(report), null);
  }
});

test("the challenges' day is the one they're told, not this computer's", () => {
  const data = {};
  const store = (k, v) => (v === undefined ? data[k] ?? null : (data[k] = v));
  const c = new Challenges(store, () => dayNumber() + 3);
  assert.equal(c.day, dayNumber() + 3);
});
