import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, clearLocal, collect, hasProgress, mergeChallenges, mergeProfiles, mergeSaves, sameSave, SETUP_KEYS } from './saveData.js';
import { memoryStore, profile } from './testing.js';

// ------------------------------------------------------------ collect / apply

test('a cloud save is the progress, the race setup and the online name: not the sound or vibration', () => {
  const store = memoryStore({
    profile: profile({ points: 120 }),
    challenges: { v: 1, day: 100 },
    settings: { livery: 2, city: 'delhi', track: 'ndls', laps: 5, difficulty: 'hard', time: 'night', camera: 2, sv: 2, lapsPicked: true, diffPicked: true, musicVol: 3, sfxVol: 9, rumble: 0.5 },
    mpName: 'Rapid Rani',
  });
  const data = collect(store);
  assert.equal(data.v, 1);
  assert.equal(data.profile.points, 120);
  assert.deepEqual(data.challenges, { v: 1, day: 100 });
  // (with whether the player chose the laps and the rivals: a new player's starter races
  // are Easy, and that mustn't pass for a choice on the next device)
  assert.deepEqual(data.setup, { livery: 2, city: 'delhi', track: 'ndls', laps: 5, difficulty: 'hard', time: 'night', camera: 2, sv: 2, lapsPicked: true, diffPicked: true });
  assert.deepEqual(Object.keys(data.setup), SETUP_KEYS);
  assert.equal(data.name, 'Rapid Rani');
});

test('a new device collects an empty save', () => {
  assert.deepEqual(collect(memoryStore()), { v: 1, profile: null, challenges: null, setup: null, name: null });
});

test('applying a save keeps this device’s own sound and vibration settings', () => {
  const store = memoryStore({ settings: { livery: 0, city: 'gurugram', musicVol: 3, sfxVol: 9, rumble: 0 } });
  apply(store, { v: 1, profile: profile({ points: 7 }), challenges: null, setup: { livery: 5, city: 'mumbai' }, name: 'Zoom' });
  assert.deepEqual(store('settings'), { musicVol: 3, sfxVol: 9, rumble: 0, livery: 5, city: 'mumbai' });
  assert.equal(store('profile').points, 7);
  assert.equal(store('mpName'), 'Zoom');
});

test('clearing the device leaves a new player (but the sound settings)', () => {
  const store = memoryStore({ profile: profile({ points: 9 }), challenges: { day: 1 }, mpName: 'X', settings: { livery: 3, musicVol: 2 } });
  clearLocal(store);
  assert.equal(store('profile'), null);
  assert.equal(store('challenges'), null);
  assert.equal(store('mpName'), null);
  assert.deepEqual(store('settings'), { musicVol: 2 });
  assert.equal(hasProgress(collect(store)), false);
});

test('progress means a race run, points, or something bought', () => {
  assert.equal(hasProgress(null), false);
  assert.equal(hasProgress({ profile: profile() }), false);
  assert.equal(hasProgress({ profile: profile({ races: 1 }) }), true);
  assert.equal(hasProgress({ profile: profile({ points: 100 }) }), true);
  assert.equal(hasProgress({ profile: profile({ trackPurchases: { nh48: { price: 1500, at: 1 } } }) }), true);
});

test('sameSave compares the whole save', () => {
  const a = collect(memoryStore({ profile: profile({ points: 1 }) }));
  assert.ok(sameSave(a, structuredClone(a)));
  assert.ok(!sameSave(a, { ...a, name: 'x' }));
  assert.ok(sameSave(null, undefined));
});

// ------------------------------------------------------------ merging

test('two devices that both earned points since they last agreed keep both gains', () => {
  const base = profile({ points: 1000, earned: 5000, races: 10, wins: 4 });
  const mine = profile({ points: 1300, earned: 5300, races: 11, wins: 5 }); // this device: +300
  const theirs = profile({ points: 1500, earned: 5500, races: 12, wins: 4 }); // the other: +500
  const out = mergeProfiles(base, mine, theirs);
  assert.equal(out.points, 1800);
  assert.equal(out.earned, 5800);
  assert.equal(out.races, 13);
  assert.equal(out.wins, 5);
});

test('points spent on one device and earned on the other both count', () => {
  const base = profile({ points: 3000 });
  const mine = profile({ points: 500, owned: ['dilli', 'mumbai', 'chennai', 'kolkata'] }); // bought an auto for 2,500
  const theirs = profile({ points: 3400 }); // won 400 elsewhere
  const out = mergeProfiles(base, mine, theirs);
  assert.equal(out.points, 900);
  assert.ok(out.owned.includes('kolkata'));
});

test('points never go below zero', () => {
  const out = mergeProfiles(profile({ points: 2000 }), profile({ points: 0 }), profile({ points: 100 }));
  assert.equal(out.points, 0);
});

test('a guest’s progress joining an account is added to it (no base)', () => {
  const guest = profile({ points: 700, earned: 900, races: 3, owned: ['dilli', 'mumbai', 'chennai', 'jaipur'] });
  const account = profile({ points: 4000, earned: 9000, races: 40, owned: ['dilli', 'mumbai', 'chennai', 'kolkata'] });
  const out = mergeProfiles(null, guest, account);
  assert.equal(out.points, 4700);
  assert.equal(out.earned, 9900);
  assert.equal(out.races, 43);
  assert.deepEqual(out.owned.sort(), ['chennai', 'dilli', 'jaipur', 'kolkata', 'mumbai']);
});

test('autos, cities and tracks owned on either device are kept; upgrades take the higher level', () => {
  const mine = profile({
    cities: ['gurugram', 'delhi'],
    cityPurchases: { delhi: { price: 5000, at: 2 } },
    trackPurchases: { nh48: { price: 1500, at: 3 } },
    levels: { dilli: { topSpeed: 3, accel: 1 } },
  });
  const theirs = profile({
    trackPurchases: { mahipalpur: { price: 2500, at: 4 } },
    levels: { dilli: { topSpeed: 2, accel: 4 }, mumbai: { handling: 2 } },
  });
  const out = mergeProfiles(profile(), mine, theirs);
  assert.deepEqual(out.cities.sort(), ['delhi', 'gurugram']);
  assert.deepEqual(Object.keys(out.cityPurchases), ['delhi']);
  assert.deepEqual(Object.keys(out.trackPurchases).sort(), ['mahipalpur', 'nh48']);
  assert.deepEqual(out.levels.dilli, { topSpeed: 3, accel: 4 });
  assert.deepEqual(out.levels.mumbai, { handling: 2 });
});

test('streaks: the best of either, the later daily claim, the win streak of whoever raced', () => {
  const base = profile({ races: 5, winStreak: 1, bestStreak: 4, dailyDay: 100, dailyStreak: 3 });
  const mine = profile({ races: 6, winStreak: 2, bestStreak: 4, dailyDay: 101, dailyStreak: 4 });
  const theirs = profile({ races: 5, winStreak: 0, bestStreak: 6, dailyDay: 100, dailyStreak: 3 });
  const out = mergeProfiles(base, mine, theirs);
  assert.equal(out.bestStreak, 6);
  assert.equal(out.dailyDay, 101);
  assert.equal(out.dailyStreak, 4);
  assert.equal(out.winStreak, 2);
  // (this device didn't race: the account's win streak stands)
  assert.equal(mergeProfiles(base, profile({ races: 5, winStreak: 9 }), theirs).winStreak, 0);
});

test('fields a newer build added survive a merge', () => {
  const out = mergeProfiles(null, profile({ newThing: 1 }), profile({ otherThing: 2 }));
  assert.equal(out.newThing, 1);
  assert.equal(out.otherThing, 2);
});

test('today’s challenges: progress and payouts from both devices', () => {
  const day = { v: 1, day: 200, ids: ['a', 'b', 'c'], seen: 199 };
  const mine = { ...day, progress: [3, 0, 1], paid: [true, false, false], swept: false, seen: 200 };
  const theirs = { ...day, progress: [1, 2, 0], paid: [false, true, false], swept: false };
  assert.deepEqual(mergeChallenges(mine, theirs), { ...day, progress: [3, 2, 1], paid: [true, true, false], swept: false, seen: 200 });
});

test('challenges from different days: the later day wins whole', () => {
  const old = { v: 1, day: 199, ids: ['x'], progress: [9], paid: [true] };
  const today = { v: 1, day: 200, ids: ['a'], progress: [0], paid: [false] };
  assert.equal(mergeChallenges(old, today), today);
  assert.equal(mergeChallenges(today, old), today);
});

test('the race setup and name: whichever side is preferred', () => {
  const mine = { v: 1, profile: profile(), challenges: null, setup: { city: 'delhi' }, name: 'Mine' };
  const theirs = { v: 1, profile: profile(), challenges: null, setup: { city: 'mumbai' }, name: 'Theirs' };
  assert.equal(mergeSaves(null, mine, theirs, { prefer: 'mine' }).setup.city, 'delhi');
  assert.equal(mergeSaves(null, mine, theirs, { prefer: 'theirs' }).name, 'Theirs');
  // (a side without one takes the other's)
  assert.equal(mergeSaves(null, { ...mine, name: null }, theirs).name, 'Theirs');
});

test('merging with nothing on one side gives the other', () => {
  const save = { v: 1, profile: profile({ points: 5 }), challenges: null, setup: null, name: null };
  assert.equal(mergeSaves(null, save, null), save);
  assert.equal(mergeSaves(null, null, save), save);
});
