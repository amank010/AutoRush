import test from 'node:test';
import assert from 'node:assert/strict';
import { starGoals, starsMet, starCount, mergeStars, goalsLine, goalProgress, targetTime, TARGET_LAP, STAR_POINTS, STAR_PAY, DIFFS, diffBits, savedStars, savedPlaces } from './stars.js';
import { CITY_TRACKS as TRACKS } from '../track/layouts/index.js'; // (an event's fight has no stars)
import { Profile } from './Profile.js';
import { RaceRewards } from './RaceRewards.js';
import { mergeProfiles } from '../account/saveData.js';

test('every track: win, wreck 3 autos (fewer in a shorter race), and its own target time, longer with the laps', () => {
  for (const t of TRACKS) {
    const g3 = starGoals(t.id, 3);
    assert.deepEqual(g3.map((g) => g.id), ['win', 'wreck', 'time']);
    assert.deepEqual(starGoals(t.id, 3), g3, `${t.id}: the same every time`);
    assert.deepEqual(starGoals(t.id, 3, 'normal'), g3, 'Normal unless said');
    for (const g of g3) assert.ok(g.text && g.short && g.need > 0, `${t.id}: ${g.id} reads`);
    assert.ok(TARGET_LAP[t.id], `${t.id}: a target time of its own`);
    assert.equal(g3[1].need, 3);
    assert.equal(starGoals(t.id, 1)[1].need, 1, 'one wreck in a one-lap race');
    assert.equal(starGoals(t.id, 5)[1].need, 3, 'never more than three');
    const [t1, t3, t5] = [1, 3, 5].map((n) => targetTime(t.id, n));
    assert.ok(t1 < t3 && t3 < t5 && t1 > 40, `${t.id}: ${t1} ${t3} ${t5}`);
  }
  assert.match(starGoals('cyber', 3)[2].text, /^Finish under \d:\d\d on Normal$/);
});

test('three stars for each difficulty, each set harder than the one before and paying more; each names its difficulty', () => {
  for (const t of TRACKS) {
    const [e, n, h] = DIFFS.map((d) => starGoals(t.id, 3, d));
    assert.deepEqual(e.map((g) => g.id), ['podium', 'wreck', 'time']);
    assert.deepEqual(h.map((g) => g.id), ['win', 'wreck', 'time']);
    assert.ok(e[0].need > n[0].need && n[0].need === h[0].need, 'top 3, then 1st');
    assert.ok(e[1].need < n[1].need && n[1].need < h[1].need, 'more wrecks');
    assert.ok(e[2].need > n[2].need && n[2].need > h[2].need, 'less time');
    for (const [d, gs] of [['Easy', e], ['Normal', n], ['Hard', h]]) for (const g of gs) assert.ok(g.text.endsWith(` on ${d}`), g.text);
  }
  assert.equal(starGoals('cyber', 3, 'normal')[0].short, '1ST · NORMAL');
  assert.equal(starGoals('cyber', 3, 'easy')[0].short, 'TOP 3 · EASY');
  assert.equal(starGoals('cyber', 3, 'bogus')[0].diff, 'normal');
  assert.ok(STAR_PAY.easy < STAR_PAY.normal && STAR_PAY.normal < STAR_PAY.hard && STAR_POINTS === STAR_PAY.normal);
  // Easy's place: 3rd will do, 4th won't
  const top3 = starGoals('cyber', 3, 'easy');
  assert.equal(starsMet(top3, { place: 3, autos: 0, time: 0 }), 1);
  assert.equal(starsMet(top3, { place: 4, autos: 1, time: 0 }), 2);
  assert.equal(goalProgress(top3[0], {}, 3).k, 1);
});

test('a time star is a finish at or under the target; the bars say how far a race got', () => {
  const goals = starGoals('cyber', 3);
  const T = goals[2].need;
  assert.equal(starsMet(goals, { place: 2, autos: 0, time: T }), 4, 'on the target: the time star');
  assert.equal(starsMet(goals, { place: 2, autos: 0, time: T + 1 }), 0, 'a second over: none');
  assert.equal(starsMet(goals, { place: 1, autos: 3, time: 0 }), 3, 'no finish time: no time star');
  assert.deepEqual(goalProgress(goals[1], { autos: 2 }), { k: 2 / 3, text: '2/3' });
  assert.equal(goalProgress(goals[1], null).text, '0/3', 'on the grid');
  assert.equal(goalProgress(goals[0], {}, 1).k, 1);
  assert.equal(goalProgress(goals[0], {}, 8).k, 0);
  assert.equal(goalProgress(goals[0], {}, 2).text, '2ND');
  assert.equal(goalProgress(goals[2], { time: T * 2 }).k, 0.5);
});

test('a race meets the goals it meets; stars stay once earned and pay once; two devices’ stars together', () => {
  const goals = starGoals('cyber', 3);
  const stats = { place: 1, podium: 1, win: 1, autos: 0, time: 9999 };
  assert.equal(starsMet(goals, stats), 1, 'the win alone');
  const all = Object.fromEntries(goals.map((g) => [g.stat, g.need]));
  assert.equal(starsMet(goals, all), 7, 'all three');
  assert.equal(starCount(5), 2);
  // the profile keeps them, pays only the new
  const saved = {};
  const store = (k, v) => (v === undefined ? saved[k] : (saved[k] = structuredClone(v)));
  const pr = new Profile(store);
  assert.equal(pr.addStars('cyber', 1), 1);
  assert.equal(pr.addStars('cyber', 1), 0, 'met again: nothing new');
  assert.equal(pr.addStars('cyber', 6), 2, 'the other two');
  assert.equal(pr.starBits('cyber'), 7);
  assert.equal(pr.addStars('nowhere', 7), 0, 'no such track');
  assert.equal(new Profile(store).starBits('cyber'), 7, 'saved');
  assert.equal(new Profile(store).starTotal(), 3);
  // each difficulty's three apart: Hard's don't count on Normal, the total counts all nine
  assert.equal(pr.starBits('cyber', 'hard'), 0);
  assert.equal(pr.addStars('cyber', 1, 'hard'), 1);
  assert.equal(pr.addStars('cyber', 7, 'easy'), 3);
  assert.deepEqual(DIFFS.map((d) => pr.starBits('cyber', d)), [7, 7, 1]);
  assert.equal(new Profile(store).starTotal(), 7);
  assert.equal(diffBits(new Profile(store).stars.cyber, 'hard'), 1);
  // an older save's three were Normal's (the same goals); best places, by difficulty
  assert.deepEqual(savedStars({ stars: { cyber: 5 } }), { cyber: 5 << 3 });
  assert.deepEqual(savedStars({ stars: { cyber: 5 }, starsV: 2 }), { cyber: 5 });
  assert.deepEqual(new Profile((k) => (k === 'profile' ? { stars: { nh48: 3 } } : undefined)).starBits('nh48', 'normal'), 3);
  assert.deepEqual(savedPlaces({ cyber: 2, nh48: { hard: 1, easy: 0, x: 3 }, bad: 'x' }), { cyber: { normal: 2 }, nh48: { hard: 1 } });
  pr.recordPlace('cyber', 3, 'hard');
  pr.recordPlace('cyber', 5, 'hard');
  pr.recordPlace('cyber', 1, 'easy');
  assert.equal(new Profile(store).bestPlace('cyber', 'hard'), 3);
  assert.equal(new Profile(store).bestPlace('cyber', 'easy'), 1);
  assert.equal(new Profile(store).bestPlace('cyber', 'normal'), null);
  // results: the new stars' points, at their own price
  const rw = new RaceRewards({ laps: 3, difficulty: 'hard' });
  rw.start([], {});
  const sum = rw.finish(4, null, { stars: { fresh: 2, points: 2 * STAR_POINTS, have: 2 } });
  const line = sum.lines.find((l) => l.kind === 'stars');
  assert.ok(line && line.points === 2 * STAR_POINTS && line.label === 'New stars', JSON.stringify(line)); // (the stars themselves: the results' star pills)
  // two devices
  assert.deepEqual(mergeStars({ cyber: 1, nh48: 4 }, { cyber: 2, bad: 600 }), { cyber: 3, nh48: 4 });
  const merged = mergeProfiles(null, { stars: { cyber: 1 << 6 }, starsV: 2 }, { stars: { cyber: 4, nh48: 2 } });
  assert.deepEqual(merged.stars, { cyber: (1 << 6) | (4 << 3), nh48: 2 << 3 }, 'an old save\'s stars are Normal\'s');
  assert.equal(merged.starsV, 2);
  assert.deepEqual(mergeProfiles(null, { places: { cyber: 3 } }, { places: { cyber: { normal: 2, hard: 4 } } }).places, { cyber: { normal: 2, hard: 4 } });
  assert.match(goalsLine(goals, 1), /^★ Finish 1st on Normal, ☆ Wreck 3 autos on Normal, ☆ Finish under /);
});
