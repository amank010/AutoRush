import test from 'node:test';
import assert from 'node:assert/strict';
import { starterSetup, isStarterRace, isFullActionRace, STARTER_RACES } from './starter.js';
import { normalizeSettings } from '../core/settingsData.js';

const fresh = () => normalizeSettings({});

test("a new player's first race is one lap on Easy, the second three laps on Easy, then Normal by itself", () => {
  const s = fresh();
  assert.deepEqual(starterSetup(s, 0), { laps: 1, difficulty: 'easy' });
  assert.deepEqual(starterSetup(s, 1), { laps: 3, difficulty: 'easy' });
  assert.deepEqual(starterSetup(s, 2), { laps: 3, difficulty: 'normal' });
  assert.deepEqual(starterSetup(s, 40), { laps: 3, difficulty: 'normal' });
  assert.equal(STARTER_RACES, 2);
  assert.deepEqual([0, 1, 2, 3].map((n) => isStarterRace(s, n)), [true, true, false, false]);
  // (the banner as the game goes to Normal: the race after the starter races, once)
  assert.deepEqual([0, 1, 2, 3].map((n) => isFullActionRace(s, n)), [false, false, true, false]);
});

test('what the player picks in the race setup is theirs: the starter leaves it be', () => {
  const s = { ...fresh(), laps: 5, lapsPicked: true, difficulty: 'hard', diffPicked: true };
  assert.deepEqual(starterSetup(s, 0), { laps: 5, difficulty: 'hard' });
  assert.equal(isStarterRace(s, 0), false); // (Hard, by their choice: the rivals shoot)
  assert.equal(isFullActionRace(s, 2), false);
  // picking Easy themselves keeps Easy after the starter races too
  const easy = { ...fresh(), difficulty: 'easy', diffPicked: true };
  assert.deepEqual(starterSetup(easy, 5), { laps: 3, difficulty: 'easy' });
  // laps picked, rivals not: only the rivals follow the starter
  assert.deepEqual(starterSetup({ ...fresh(), laps: 1, lapsPicked: true }, 3), { laps: 1, difficulty: 'normal' });
});

test("saved settings say whether the player chose: a save from before the starter races counts anything but the defaults as chosen", () => {
  // before: no sv, no flags
  assert.equal(normalizeSettings({ difficulty: 'hard' }).diffPicked, true);
  assert.equal(normalizeSettings({ difficulty: 'easy' }).diffPicked, true);
  assert.equal(normalizeSettings({ difficulty: 'normal' }).diffPicked, false);
  assert.equal(normalizeSettings({ laps: 5 }).lapsPicked, true);
  assert.equal(normalizeSettings({ laps: 1 }).lapsPicked, true);
  assert.equal(normalizeSettings({ laps: 3 }).lapsPicked, false);
  // since: the flags alone (the starter's own Easy and one lap aren't a choice)
  assert.equal(normalizeSettings({ sv: 2, difficulty: 'easy', laps: 1 }).diffPicked, false);
  assert.equal(normalizeSettings({ sv: 2, difficulty: 'easy', laps: 1 }).lapsPicked, false);
  assert.equal(normalizeSettings({ sv: 2, difficulty: 'easy', diffPicked: true }).diffPicked, true);
  assert.equal(normalizeSettings({ sv: 2, laps: 1, lapsPicked: true }).lapsPicked, true);
  // (and the version always goes out with what's saved)
  assert.equal(normalizeSettings({}).sv, 2);
  for (const junk of [null, [], 'x']) assert.deepEqual([normalizeSettings(junk).lapsPicked, normalizeSettings(junk).diffPicked], [false, false]);
  assert.deepEqual([normalizeSettings({ sv: 2, diffPicked: 'yes' }).diffPicked], [false]);
});
