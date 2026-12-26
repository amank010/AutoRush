import test from 'node:test';
import assert from 'node:assert/strict';
import { Profile, MAX_LEVEL } from './Profile.js';
import { CITIES, TRACKS, cityUnlockPrice } from '../track/layouts/index.js';
import { LIVERIES } from '../vehicles/liveries.js';

// (Bandung and Bangkok only where the build has them: track/cities.js)
const has = (city) => CITIES.some((c) => c.id === city);
// (the first city of each country is free, and its first track comes with it: Bandung's, Bangkok's)
const FREE = ['cyber', ...(has('bandung') ? ['asiaafrika'] : []), ...(has('bangkok') ? ['yaowarat'] : [])];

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
  assert.equal(profile.cityCost('delhi'), 12000);
  assert.deepEqual(data.profile.cities, ['gurugram']);
});

test("the first city of every country is free: Indonesia's Bandung too", () => {
  const { profile } = saved();
  for (const country of new Set(CITIES.map((c) => c.country || 'in'))) {
    const [first, ...rest] = CITIES.filter((c) => (c.country || 'in') === country);
    assert.equal(profile.ownsCity(first.id), true, first.id);
    assert.equal(profile.cityCost(first.id), 0, first.id);
    for (const c of rest) assert.ok(profile.cityCost(c.id) > 0 && !profile.ownsCity(c.id), c.id);
  }
});

test('insufficient points never change ownership or spend the balance', () => {
  const { profile, data } = saved({ profile: { points: 9999, cities: ['gurugram'] } });
  const before = structuredClone(data);
  assert.equal(profile.unlockCity('delhi'), false);
  assert.equal(profile.points, 9999);
  assert.equal(profile.ownsCity('delhi'), false);
  assert.deepEqual(data, before);
});

test('a city purchase spends once, preserves other progress, and survives reload', () => {
  const { profile, store, data } = saved({ profile: {
    points: 12200, earned: 20000, owned: ['classic', 'pink'], cities: ['gurugram'],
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
  assert.equal(data.profile.v, 4);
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
  profile.add(25000);
  assert.equal(profile.ownsCity('delhi'), false);
  assert.equal(new Profile(store).ownsCity('delhi'), false);
  assert.equal(profile.points, 25000);
});

test('a real paid receipt survives later changes to the city price', () => {
  const { profile, store, data } = saved();
  profile.add(13000);
  assert.equal(profile.unlockCity('delhi'), true);
  assert.equal(data.profile.cityPurchases.delhi.price, 12000);
  assert.equal(typeof data.profile.cityPurchases.delhi.at, 'number');
  const city = CITIES.find((city) => city.id === 'delhi');
  const oldPrice = city.unlockPrice;
  city.unlockPrice = 16000;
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
    assert.equal(profile.cityCost(city.id), 12000);
    city.unlockPrice = 7500;
    assert.equal(profile.cityCost(city.id), 7500);
    city.unlockPrice = 0;
    assert.equal(cityUnlockPrice(city), 12000);
    city.unlockPrice = -100;
    assert.equal(cityUnlockPrice(city), 12000);
  } finally { CITIES.pop(); }
});

test('city and track unlocks appear as progress goals, cheapest first, and disappear after purchase', () => {
  // (every upgrade maxed, the guns and armour too: only the unlocks are left to go for)
  const levels = { classic: { topSpeed: MAX_LEVEL, accel: MAX_LEVEL, handling: MAX_LEVEL, gun: MAX_LEVEL, armour: MAX_LEVEL } };
  const { profile } = saved({ profile: { v: 4, points: 200000, owned: LIVERIES.map((lv) => lv.id), levels, cities: ['gurugram'] } });
  const goals = [];
  for (let goal = profile.nextGoal('classic'); goal; goal = profile.nextGoal('classic')) {
    goals.push(`${goal.kind}:${goal.id}:${goal.cost}`);
    assert.equal(goal.kind === 'city' ? profile.unlockCity(goal.id) : profile.unlockTrack(goal.id), true, goal.id);
  }
  assert.deepEqual(goals, [
    'track:nh48:750', 'track:mahipalpur:1500', 'track:cp:4800', 'track:kartavya:6000', 'track:redfort:7200', 'track:cpc:8400',
    'city:mumbai:14400', 'city:bengaluru:48000', 'city:manali:84000',
  ].toSpliced(2, 0, 'city:delhi:12000'));
  assert.equal(profile.points, 200000 - 187050);
});

test('malformed balances cannot accidentally unlock a city', () => {
  for (const points of ['broken', -1, Infinity, NaN]) {
    const { profile } = saved({ profile: { points, cities: ['gurugram'] } });
    assert.equal(profile.points, 0);
    assert.equal(profile.unlockCity('delhi'), false);
  }
});

// ---------------------------------------------------- tracks, one by one

const GURUGRAM = ['cyber', 'nh48', 'mahipalpur'];
const DELHI = ['sansad', 'cp', 'kartavya', 'redfort', 'cpc'];

test('a new player owns one Gurugram track; the next is for sale and the one after waits for it', () => {
  const { profile } = saved();
  assert.deepEqual(profile.ownedTracks('gurugram'), ['cyber']);
  assert.deepEqual(profile.allOwnedTracks(), FREE);
  assert.equal(profile.ownsTrack('cyber'), true);
  assert.equal(profile.nextTrack('gurugram'), 'nh48');
  assert.equal(profile.trackCost('nh48'), 750);
  assert.equal(profile.trackCost('mahipalpur'), 1500);
  assert.equal(profile.trackBlocker('nh48'), null);
  assert.equal(profile.trackBlocker('mahipalpur'), 'nh48');
  assert.equal(profile.nextTrack('delhi'), null); // (Delhi itself is locked)
  for (const id of DELHI) assert.equal(profile.ownsTrack(id), false);
});

test('tracks are bought one by one: never out of order, never twice, never without the points', () => {
  const { profile, store, data } = saved();
  profile.add(749);
  assert.equal(profile.unlockTrack('nh48'), false);
  assert.equal(profile.points, 749);
  profile.add(10000);
  assert.equal(profile.unlockTrack('mahipalpur'), false); // NH-48 first
  assert.equal(profile.points, 10749);
  assert.equal(profile.unlockTrack('nh48'), true);
  assert.equal(profile.points, 9999);
  assert.equal(profile.unlockTrack('nh48'), false);
  assert.equal(profile.unlockTrack('cyber'), false);
  assert.equal(profile.unlockTrack('atlantis'), false);
  assert.equal(profile.points, 9999);
  assert.deepEqual(data.profile.trackPurchases.nh48.price, 750);
  assert.equal(typeof data.profile.trackPurchases.nh48.at, 'number');
  assert.equal(profile.unlockTrack('mahipalpur'), true);
  assert.equal(profile.points, 8499);
  assert.equal(profile.nextTrack('gurugram'), null);
  const reloaded = new Profile(store);
  assert.deepEqual(reloaded.ownedTracks('gurugram'), GURUGRAM);
  assert.equal(reloaded.points, 8499);
});

test('unlocking Delhi gives only its first track; the rest are bought in order', () => {
  const { profile } = saved();
  profile.add(12000 + 4800);
  assert.equal(profile.unlockTrack('cp'), false); // (Delhi first)
  assert.equal(profile.unlockCity('delhi'), true);
  assert.deepEqual(profile.ownedTracks('delhi'), ['sansad']);
  assert.equal(profile.nextTrack('delhi'), 'cp');
  assert.equal(profile.unlockTrack('kartavya'), false);
  assert.equal(profile.unlockTrack('cp'), true);
  assert.equal(profile.points, 0);
  assert.deepEqual(profile.ownedTracks('delhi'), ['sansad', 'cp']);
  assert.deepEqual(profile.allOwnedTracks(), ['cyber', 'sansad', 'cp', ...FREE.slice(1)]);
});

test('a player who bought Delhi before tracks were sold one by one keeps every Delhi track', () => {
  const at = Date.UTC(2026, 9, 20);
  const { profile, store, data } = saved({ profile: { v: 3, points: 800, cities: ['gurugram', 'delhi'], cityPurchases: { delhi: { price: 5000, at } }, races: 40 } });
  assert.deepEqual(profile.ownedTracks('delhi'), DELHI);
  // (Gurugram's were free, so nothing was promised: those are bought like everyone else's)
  assert.deepEqual(profile.ownedTracks('gurugram'), ['cyber']);
  assert.equal(profile.points, 800);
  assert.equal(data.profile.v, 4);
  for (const id of DELHI.slice(1)) assert.equal(data.profile.trackPurchases[id].price, 0);
  assert.deepEqual(new Profile(store).ownedTracks('delhi'), DELHI);
  assert.equal(data.profile.cityPurchases.delhi.at, at);
});

test('an old save without Delhi gets no tracks for free, and Delhi bought after the update gives one', () => {
  const { profile } = saved({ profile: { v: 3, points: 13000, cities: ['gurugram'], cityPurchases: {} } });
  assert.deepEqual(profile.allOwnedTracks(), FREE);
  assert.equal(profile.unlockCity('delhi'), true);
  assert.deepEqual(profile.ownedTracks('delhi'), ['sansad']);
  // a save from this version that bought Delhi: reloading never hands out the rest
  const { profile: later } = saved({ profile: { v: 4, points: 0, cities: ['gurugram', 'delhi'], cityPurchases: { delhi: { price: 5000, at: 99 } }, trackPurchases: {} } });
  assert.deepEqual(later.ownedTracks('delhi'), ['sansad']);
});

test('malformed or forged track receipts never grant a track', () => {
  for (const trackPurchases of [[], 'nh48', 7, null, { nh48: true }, { nh48: { price: -1, at: 5 } }, { nh48: { price: 1500 } }, { nh48: { price: 'x', at: 5 } }, { atlantis: { price: 1, at: 5 } }]) {
    const { profile } = saved({ profile: { v: 4, points: 100, trackPurchases } });
    assert.deepEqual(profile.allOwnedTracks(), FREE, JSON.stringify(trackPurchases));
  }
  // a receipt for a track of a city the player doesn't own: no track either
  const { profile } = saved({ profile: { v: 4, trackPurchases: { cp: { price: 2000, at: 5 } } } });
  assert.equal(profile.ownsTrack('cp'), false);
  assert.equal(profile.ownsTrack('sansad'), false);
});

test('a bought track stays bought when its price changes later', async () => {
  const { TRACK_PRICES } = await import('../track/layouts/index.js');
  const { profile, store } = saved();
  profile.add(1500);
  assert.equal(profile.unlockTrack('nh48'), true);
  const old = TRACK_PRICES.nh48;
  TRACK_PRICES.nh48 = 9000;
  try {
    const reloaded = new Profile(store);
    assert.equal(reloaded.ownsTrack('nh48'), true);
    assert.equal(reloaded.nextTrack('gurugram'), 'mahipalpur');
  } finally { TRACK_PRICES.nh48 = old; }
});

test('the next track is offered once it is affordable', () => {
  const { profile } = saved();
  assert.equal(profile.affordableTrack('gurugram'), null);
  profile.add(750);
  assert.deepEqual(profile.affordableTrack('gurugram'), { id: 'nh48', name: 'NH-48', price: 750 });
  assert.equal(profile.affordableTrack('delhi'), null);
  profile.unlockTrack('nh48');
  assert.equal(profile.affordableTrack('gurugram'), null);
});

test('every city has a free first track and every other track has a price', () => {
  for (const city of CITIES) {
    const ids = TRACKS.filter((t) => t.city === city.id).map((t) => t.id);
    const { profile } = saved();
    assert.equal(profile.trackCost(ids[0]), 0, city.id);
    for (const id of ids.slice(1)) assert.ok(profile.trackCost(id) > 0, id);
  }
});

test('a player who raced before this update is flagged once, to be told why tracks are locked', () => {
  const { profile, store } = saved({ profile: { v: 3, points: 3000, races: 12, cities: ['gurugram'] } });
  assert.equal(profile.olderSave, true);
  assert.equal(new Profile(store).olderSave, false); // (saved as the new version)
  assert.equal(saved({ profile: { v: 3, races: 0 } }).profile.olderSave, false);
  assert.equal(saved().profile.olderSave, false);
});
