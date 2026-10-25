import test from 'node:test';
import assert from 'node:assert/strict';
import { Profile, MAX_LEVEL } from './Profile.js';
import { CITIES, TRACKS, cityUnlockPrice } from '../track/layouts/index.js';
import { LIVERIES } from '../vehicles/liveries.js';

function saved(entries = {}) {
  const data = structuredClone(entries);
  const store = (key, value) => {
    if (value === undefined) return structuredClone(data[key] ?? null);
    data[key] = structuredClone(value);
  };
  return { data, store, profile: new Profile(store) };
}

test('new players start in Gurugram and must purchase Delhi', () => {
  const { profile, data } = saved({ settings: { city: 'delhi' } });
  assert.equal(profile.ownsCity('gurugram'), true);
  assert.equal(profile.ownsCity('delhi'), false);
  assert.equal(profile.cityCost('delhi'), 5000);
  assert.deepEqual(data.profile.cities, ['gurugram']);
});

test('insufficient points never change ownership or spend the balance', () => {
  const { profile, data } = saved({ profile: { points: 4999, cities: ['gurugram'] } });
  const before = structuredClone(data);
  assert.equal(profile.unlockCity('delhi'), false);
  assert.equal(profile.points, 4999);
  assert.equal(profile.ownsCity('delhi'), false);
  assert.deepEqual(data, before);
});

test('a city purchase spends once, preserves other progress, and survives reload', () => {
  const { profile, store, data } = saved({ profile: {
    points: 5200, earned: 20000, owned: ['classic', 'pink'], cities: ['gurugram'],
    levels: { classic: { accel: 2 } }, races: 14, cups: 3, dailyStreak: 4,
  } });
  assert.equal(profile.unlockCity('delhi'), true);
  assert.equal(profile.points, 200);
  assert.equal(profile.unlockCity('delhi'), false);
  const reloaded = new Profile(store);
  assert.equal(reloaded.ownsCity('delhi'), true);
  assert.equal(reloaded.points, 200);
  assert.equal(reloaded.owns('pink'), true);
  assert.equal(reloaded.level('classic', 'accel'), 2);
  assert.equal(reloaded.races, 14);
  assert.equal(reloaded.dailyStreak, 4);
  assert.equal(data.profile.earned, 20000);
});

test('unknown cities and the already-free starter city cannot be purchased', () => {
  const { profile } = saved({ profile: { points: 20000, cities: ['gurugram'] } });
  assert.equal(profile.unlockCity('unknown'), false);
  assert.equal(profile.cityCost('unknown'), null);
  assert.equal(profile.unlockCity('gurugram'), false);
  assert.equal(profile.points, 20000);
});

test('old race records and a saved city never grant a paid city', () => {
  const track = TRACKS.find((track) => track.city === 'delhi');
  const id = track.rev > 1 ? `${track.id}@${track.rev}` : track.id;
  const { profile, data } = saved({ profile: { points: 1224, earned: 20000, races: 5 }, settings: { city: 'delhi' }, [`bestLap.${id}`]: 93.2 });
  assert.equal(profile.ownsCity('delhi'), false);
  assert.equal(profile.points, 1224);
  assert.equal(data.profile.v, 3);
});

test('repairing an old automatic grant preserves points, autos, upgrades and records', () => {
  const { profile, data } = saved({
    profile: { v: 2, points: 1224, earned: 20000, races: 14, owned: ['classic', 'blue'], levels: { classic: { accel: 2 } }, cities: ['gurugram', 'delhi'] },
    settings: { city: 'delhi' }, 'bestLap.sansad@2': 70.8,
  });
  assert.equal(profile.ownsCity('delhi'), false);
  assert.equal(profile.points, 1224);
  assert.equal(profile.earned, 20000);
  assert.equal(profile.level('classic', 'accel'), 2);
  assert.equal(profile.races, 14);
  assert.equal(data['bestLap.sansad@2'], 70.8);
  assert.deepEqual(data.profile.cities, ['gurugram']);
});

test('earning or holding more than the price does not automatically unlock Delhi', () => {
  const { profile, store } = saved();
  profile.add(15000);
  assert.equal(profile.ownsCity('delhi'), false);
  assert.equal(new Profile(store).ownsCity('delhi'), false);
  assert.equal(profile.points, 15000);
});

test('a real paid receipt survives later changes to the city price', () => {
  const { profile, store, data } = saved();
  profile.add(6000);
  assert.equal(profile.unlockCity('delhi'), true);
  assert.equal(data.profile.cityPurchases.delhi.price, 5000);
  assert.equal(typeof data.profile.cityPurchases.delhi.at, 'number');
  const city = CITIES.find((city) => city.id === 'delhi');
  const oldPrice = city.unlockPrice;
  city.unlockPrice = 8000;
  try {
    const reloaded = new Profile(store);
    assert.equal(reloaded.ownsCity('delhi'), true);
    assert.equal(reloaded.points, 1000);
    assert.equal(reloaded.unlockCity('delhi'), false);
  } finally { city.unlockPrice = oldPrice; }
});

test('a guest racing a host city does not permanently unlock it on reload', () => {
  const track = TRACKS.find((track) => track.city === 'delhi');
  const id = track.rev > 1 ? `${track.id}@${track.rev}` : track.id;
  const { profile } = saved({ profile: { points: 2000, cities: ['gurugram'], races: 5 }, settings: { city: 'delhi' }, [`bestLap.${id}`]: 93.2 });
  assert.equal(profile.ownsCity('delhi'), false);
});

test('future cities default to locked and support their own configured price', () => {
  const city = { id: 'future-city', name: 'Future City' };
  CITIES.push(city);
  try {
    const { profile } = saved();
    assert.equal(profile.ownsCity(city.id), false);
    assert.equal(profile.cityCost(city.id), 5000);
    city.unlockPrice = 7500;
    assert.equal(profile.cityCost(city.id), 7500);
    city.unlockPrice = 0;
    assert.equal(cityUnlockPrice(city), 5000);
    city.unlockPrice = -100;
    assert.equal(cityUnlockPrice(city), 5000);
  } finally { CITIES.pop(); }
});

test('city unlocks appear as a progress goal and disappear after purchase', () => {
  const levels = { classic: { topSpeed: MAX_LEVEL, accel: MAX_LEVEL, handling: MAX_LEVEL } };
  const { profile } = saved({ profile: { points: 5000, owned: LIVERIES.map((lv) => lv.id), levels, cities: ['gurugram'] } });
  assert.deepEqual(profile.nextGoal('classic'), { kind: 'city', name: 'Delhi', cost: 5000, id: 'delhi' });
  assert.equal(profile.unlockCity('delhi'), true);
  assert.equal(profile.nextGoal('classic'), null);
});

test('malformed balances cannot accidentally unlock a city', () => {
  for (const points of ['broken', -1, Infinity, NaN]) {
    const { profile } = saved({ profile: { points, cities: ['gurugram'] } });
    assert.equal(profile.points, 0);
    assert.equal(profile.unlockCity('delhi'), false);
  }
});
