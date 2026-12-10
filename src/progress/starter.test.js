import test from 'node:test';
import assert from 'node:assert/strict';
import { starterSetup, isStarterRace, isFullActionRace, onRoute, nextOnRoute, ROUTE, ROUTE_GOAL, ROUTE_RACES } from './starter.js';
import { normalizeSettings } from '../core/settingsData.js';
import { trackPrice } from '../track/layouts/index.js';
import { placePay, REWARD } from './RaceRewards.js';

const fresh = () => normalizeSettings({});

test("the route: Cyber City one lap on Easy, NH-48 three laps on Easy, Normal once Mahipalpur is bought", () => {
  const s = fresh();
  assert.deepEqual(ROUTE, ['cyber', 'nh48', 'mahipalpur']);
  assert.deepEqual(starterSetup(s, 0), { laps: 1, difficulty: 'easy' });
  assert.deepEqual(starterSetup(s, 1, { track: 'cyber' }), { laps: 1, difficulty: 'easy' }, 'Cyber City again while short of coins: still one lap');
  assert.deepEqual(starterSetup(s, 1, { track: 'nh48' }), { laps: 3, difficulty: 'easy' });
  assert.deepEqual(starterSetup(s, 3, { track: 'nh48' }), { laps: 3, difficulty: 'easy' });
  assert.deepEqual(starterSetup(s, 3, { track: 'mahipalpur', ownsGoal: true }), { laps: 3, difficulty: 'normal' });
  assert.deepEqual(starterSetup(s, 3, { track: 'cyber', ownsGoal: true }), { laps: 3, difficulty: 'normal' }, 'off the route Cyber City is three laps');
  assert.deepEqual(starterSetup(s, 40), { laps: 3, difficulty: 'normal' });
  // the route ends after ROUTE_RACES races even without Mahipalpur
  assert.deepEqual([0, ROUTE_RACES - 1, ROUTE_RACES].map((n) => isStarterRace(s, n)), [true, true, false]);
  assert.deepEqual([1, 2, 5].map((n) => isStarterRace(s, n, true)), [false, false, false]);
  assert.equal(onRoute(2, false), true);
  assert.equal(onRoute(2, true), false);
});

test('FULL ACTION is announced once, on the first race off the route', () => {
  const s = fresh();
  assert.equal(isFullActionRace(s, 0), false);
  assert.equal(isFullActionRace(s, 2), false, 'still on the route');
  assert.equal(isFullActionRace(s, 2, true), true, 'Mahipalpur bought');
  assert.equal(isFullActionRace(s, ROUTE_RACES), true, 'out of route races');
  assert.equal(isFullActionRace({ ...s, fullActionSeen: true }, 2, true), false, 'only once');
  assert.equal(isFullActionRace(s, 40, true), false, 'a long-time player never sees it');
});

test('race 1 on the podium buys NH-48, and the route asks for its stops in order', () => {
  // (the first race: its place, the first-race bonus; NH-48 at 750)
  assert.equal(trackPrice('nh48'), 750);
  assert.equal(trackPrice('mahipalpur'), 1500);
  const firstRace = (pos) => placePay(pos, 1) + REWARD.firstRace;
  for (const pos of [1, 2, 3]) assert.ok(firstRace(pos) >= trackPrice('nh48'), `place ${pos}`);
  // every place pays, each a little less than the one above
  for (const laps of [1, 2, 3, 4, 5]) for (let p = 2; p <= 8; p++) assert.ok(placePay(p, laps) < placePay(p - 1, laps) && placePay(p, laps) > 0);
  const owned = new Set(['cyber']);
  assert.deepEqual(nextOnRoute((id) => owned.has(id)), { id: 'nh48', index: 1 });
  owned.add('nh48');
  assert.deepEqual(nextOnRoute((id) => owned.has(id)), { id: ROUTE_GOAL, index: 2 });
  owned.add('mahipalpur');
  assert.equal(nextOnRoute((id) => owned.has(id)), null);
});

test('what the player picks in the race setup is theirs: the starter leaves it be', () => {
  const s = { ...fresh(), laps: 5, lapsPicked: true, difficulty: 'hard', diffPicked: true };
  assert.deepEqual(starterSetup(s, 0), { laps: 5, difficulty: 'hard' });
  assert.equal(isStarterRace(s, 0), false); // (Hard, by their choice: the rivals shoot)
  assert.equal(isFullActionRace(s, 2, true), false);
  // picking Easy themselves keeps Easy after the starter races too
  const easy = { ...fresh(), difficulty: 'easy', diffPicked: true };
  assert.deepEqual(starterSetup(easy, 5, { ownsGoal: true }), { laps: 3, difficulty: 'easy' });
  // laps picked, rivals not: only the rivals follow the starter
  assert.deepEqual(starterSetup({ ...fresh(), laps: 1, lapsPicked: true }, 3, { ownsGoal: true }), { laps: 1, difficulty: 'normal' });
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
