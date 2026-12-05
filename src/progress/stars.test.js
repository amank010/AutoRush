import test from 'node:test';
import assert from 'node:assert/strict';
import { starGoals, starsMet, starCount, mergeStars, goalsLine, STAR_POINTS } from './stars.js';
import { TRACKS } from '../track/layouts/index.js';
import { Profile } from './Profile.js';
import { RaceRewards } from './RaceRewards.js';
import { mergeProfiles } from '../account/saveData.js';

test('every track has three goals of its own, the same every time: the podium, a skill, a harder one, scaled by the laps', () => {
  const seen = new Set();
  for (const t of TRACKS) {
    const g3 = starGoals(t.id, 3);
    assert.equal(g3.length, 3);
    assert.equal(g3[0].id, 'podium');
    assert.deepEqual(starGoals(t.id, 3), g3, `${t.id}: the same every time`);
    for (const g of g3) assert.ok(g.text && g.short && g.need > 0, `${t.id}: ${g.id} reads`);
    seen.add(g3[1].id).add(g3[2].id);
    // (counts go with the laps; a 1-lap race asks fewer overtakes than a 5-lap one)
    const g1 = starGoals(t.id, 1);
    const g5 = starGoals(t.id, 5);
    assert.ok(g1[1].need <= g3[1].need && g3[1].need <= g5[1].need);
  }
  assert.ok(seen.size >= 4, `the tracks don't all ask the same (${[...seen].join(', ')})`);
});

test('a race meets the goals it meets; stars stay once earned and pay once; two devices’ stars together', () => {
  const goals = starGoals('cyber', 3);
  const stats = { podium: 1, win: 0, overtake: 0, driftM: 0, wreck: 0, nitro: 0, lapLeader: 0, healthPct: 20 };
  assert.equal(starsMet(goals, stats), 1, 'the podium alone');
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
  // results: the new stars' points, at their own price
  const rw = new RaceRewards({ laps: 3, difficulty: 'hard' });
  rw.start([], {});
  const sum = rw.finish(4, null, { stars: { fresh: 2, points: 2 * STAR_POINTS, have: 2 } });
  const line = sum.lines.find((l) => l.kind === 'stars');
  assert.ok(line && line.points === 2 * STAR_POINTS && /★★☆/.test(line.label), JSON.stringify(line));
  // two devices
  assert.deepEqual(mergeStars({ cyber: 1, nh48: 4 }, { cyber: 2, bad: 9 }), { cyber: 3, nh48: 4 });
  const merged = mergeProfiles(null, { stars: { cyber: 1 } }, { stars: { cyber: 4, nh48: 2 } });
  assert.deepEqual(merged.stars, { cyber: 5, nh48: 2 });
  assert.match(goalsLine(goals, 1), /^★ TOP 3 {3}☆ /);
});
