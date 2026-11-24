import test from 'node:test';
import assert from 'node:assert/strict';
import { CloudSave, PUSH_DELAY_MS, RETRY_MS } from './CloudSave.js';
import { FakeAccountServer, manualTimers, memoryStorage, memoryStore, profile } from './testing.js';

const PLAYER = 'player-1';

/** A device running the game, signed in to the account on `server`. */
function device(server, saves = {}) {
  const store = memoryStore(saves);
  const timers = manualTimers();
  const events = { merged: 0, signedOut: 0, statuses: [] };
  const device = { store, timers, events, signedIn: true };
  device.cloud = new CloudSave({
    api: server.api,
    store,
    storage: memoryStorage(),
    timers,
    canSync: () => device.signedIn,
    onMerged: () => events.merged++,
    onSignedOut: () => {
      events.signedOut++;
      device.signedIn = false;
    },
    onStatus: (s) => events.statuses.push(s),
  });
  store.onStore((key) => device.cloud.noteWrite(key));
  /** Win `points` in a race, the way the game saves it. */
  device.race = (points) => {
    const p = store('profile') ?? profile();
    store('profile', { ...p, points: p.points + points, earned: p.earned + points, races: p.races + 1 });
  };
  device.points = () => store('profile')?.points ?? 0;
  /** Let a scheduled save go up. */
  device.settle = () => timers.tick(PUSH_DELAY_MS);
  return device;
}

const serverPoints = (server) => server.save?.data.profile?.points ?? 0;

// ---------------------------------------------------------------- signing in

test('signing in to a new account makes this device’s progress its first save', async () => {
  const server = new FakeAccountServer();
  const phone = device(server, { profile: profile({ points: 900, races: 4 }) });
  const { changed } = await phone.cloud.link(PLAYER, null);
  assert.equal(changed, false);
  assert.equal(server.save.rev, 1);
  assert.equal(serverPoints(server), 900);
  assert.equal(phone.cloud.unsaved, false);
});

test('signing in on a new device brings the account’s progress down', async () => {
  const server = new FakeAccountServer();
  server.save = { rev: 7, data: { v: 1, profile: profile({ points: 4000, races: 30 }), challenges: null, setup: { city: 'delhi' }, name: 'Rani' }, pushIds: [] };
  const laptop = device(server, { profile: profile(), settings: { musicVol: 2 } });
  const { changed } = await laptop.cloud.link(PLAYER, structuredClone(server.save));
  assert.equal(changed, true);
  assert.equal(laptop.events.merged, 1); // (the running game re-reads its saves at once)
  assert.equal(laptop.points(), 4000);
  assert.deepEqual(laptop.store('settings'), { musicVol: 2, city: 'delhi' });
  assert.equal(laptop.store('mpName'), 'Rani');
  assert.equal(server.puts, 0); // (nothing new to send)
});

test('a guest who played, signing in to an account with progress, keeps both (added together)', async () => {
  const server = new FakeAccountServer();
  server.save = { rev: 3, data: { v: 1, profile: profile({ points: 4000, races: 30, owned: ['dilli', 'mumbai', 'chennai', 'kolkata'] }), challenges: null, setup: { city: 'delhi' }, name: null }, pushIds: [] };
  const guest = device(server, { profile: profile({ points: 600, races: 2, owned: ['dilli', 'mumbai', 'chennai', 'jaipur'] }), settings: { city: 'gurugram' } });
  const { changed } = await guest.cloud.link(PLAYER, structuredClone(server.save));
  assert.equal(changed, true);
  assert.equal(guest.points(), 4600);
  assert.ok(guest.store('profile').owned.includes('jaipur') && guest.store('profile').owned.includes('kolkata'));
  assert.equal(guest.store('settings').city, 'delhi'); // (the account's race setup)
  assert.equal(serverPoints(server), 4600);
  assert.equal(server.save.rev, 4);
});

test('progress left by a different account is not carried into this one', async () => {
  const server = new FakeAccountServer();
  const shared = device(server, { profile: profile({ points: 5000, races: 50 }) });
  await shared.cloud.link('someone-else', null); // (their progress went to their own account)
  const mine = new FakeAccountServer();
  mine.save = { rev: 1, data: { v: 1, profile: profile({ points: 10, races: 1 }), challenges: null, setup: null, name: null }, pushIds: [] };
  shared.cloud.api = mine.api;
  await shared.cloud.link(PLAYER, structuredClone(mine.save));
  assert.equal(shared.points(), 10);
  assert.equal(serverPoints(mine), 10);
});

// ---------------------------------------------------------------- saving

test('a race’s writes go up together, a moment later', async () => {
  const server = new FakeAccountServer();
  const phone = device(server, { profile: profile() });
  await phone.cloud.link(PLAYER, null);
  const before = server.puts;
  phone.race(100);
  phone.store('challenges', { v: 1, day: 5 });
  phone.store('settings', { livery: 1 });
  assert.equal(server.puts, before); // (not straight away)
  await phone.settle();
  assert.equal(server.puts, before + 1);
  assert.equal(serverPoints(server), 100);
  assert.deepEqual(server.save.data.challenges, { v: 1, day: 5 });
});

test('writes that change nothing in the account (only this device’s sound) send nothing', async () => {
  const server = new FakeAccountServer();
  const phone = device(server, { profile: profile(), settings: { livery: 0, musicVol: 5 } });
  await phone.cloud.link(PLAYER, null);
  const before = server.puts;
  phone.store('settings', { livery: 0, musicVol: 9 });
  phone.store('news', { seen: true }); // (not progress at all)
  await phone.settle();
  assert.equal(server.puts, before);
});

test('two devices playing in turns: every race counts once', async () => {
  const server = new FakeAccountServer();
  const phone = device(server, { profile: profile({ points: 1000, races: 1 }) });
  await phone.cloud.link(PLAYER, null);
  const laptop = device(server, { profile: profile() });
  await laptop.cloud.link(PLAYER, structuredClone(server.save));
  assert.equal(laptop.points(), 1000);

  laptop.race(500);
  await laptop.settle(); // account: 1500
  phone.race(300); // (the phone still thinks the account has 1000)
  await phone.settle(); // refused (409), merged: 1000 + 500 + 300
  assert.equal(phone.points(), 1800);
  assert.equal(phone.events.merged, 1); // (the game re-reads its saves)
  assert.equal(serverPoints(server), 1800);
  laptop.race(200);
  await laptop.settle();
  assert.equal(laptop.points(), 2000);
  assert.equal(serverPoints(server), 2000);
});

test('a save sent as the tab closed, that landed unheard, is not counted twice', async () => {
  const server = new FakeAccountServer();
  const phone = device(server, { profile: profile({ points: 1000, races: 1 }) });
  await phone.cloud.link(PLAYER, null);
  phone.race(250);
  server.loseAnswers = true;
  await phone.settle(); // (landed on the server; the phone never heard)
  server.loseAnswers = false;
  assert.equal(serverPoints(server), 1250);
  // another device saves on top before the phone comes back
  const laptop = device(server, { profile: profile() });
  await laptop.cloud.link(PLAYER, structuredClone(server.save));
  laptop.race(100);
  await laptop.settle();
  // the phone starts again: its unheard save is found among the recent ones
  await phone.cloud.boot({ timeoutMs: 1000 });
  assert.equal(phone.points(), 1350);
  assert.equal(serverPoints(server), 1350);
});

test('a save that never got there is sent again, not lost', async () => {
  const server = new FakeAccountServer();
  const phone = device(server, { profile: profile({ points: 1000, races: 1 }) });
  await phone.cloud.link(PLAYER, null);
  phone.race(250);
  server.offline = true;
  await phone.settle();
  assert.equal(phone.events.statuses.at(-1), 'offline');
  assert.equal(phone.cloud.unsaved, true);
  server.offline = false;
  await phone.timers.tick(RETRY_MS[0]);
  assert.equal(serverPoints(server), 1250);
  assert.equal(phone.cloud.unsaved, false);
  assert.equal(phone.events.statuses.at(-1), 'synced');
});

test('offline play, then the game starts again online: the account gets it', async () => {
  const server = new FakeAccountServer();
  const phone = device(server, { profile: profile({ points: 100, races: 1 }) });
  await phone.cloud.link(PLAYER, null);
  server.offline = true;
  phone.race(50);
  await phone.settle();
  server.offline = false;
  await phone.cloud.boot({ timeoutMs: 1000 });
  await phone.timers.tick(0);
  assert.equal(serverPoints(server), 150);
});

test('if the account says the session is over, saving stops and the game is told', async () => {
  const server = new FakeAccountServer();
  const phone = device(server, { profile: profile() });
  await phone.cloud.link(PLAYER, null);
  server.signedOut = true;
  phone.race(10);
  await phone.settle();
  assert.equal(phone.events.signedOut, 1);
  const puts = server.puts;
  phone.race(10);
  await phone.settle();
  assert.equal(server.puts, puts); // (no more tries without a session)
  assert.equal(phone.points(), 20); // (and the progress stays on the device)
});

test('saving too often waits as long as the API asks', async () => {
  const server = new FakeAccountServer();
  const phone = device(server, { profile: profile() });
  await phone.cloud.link(PLAYER, null);
  const { ApiError } = await import('./api.js');
  const put = server.api.put;
  let refused = 0;
  phone.cloud.api = {
    get: server.api.get,
    put: async (...args) => {
      if (refused++ === 0) throw new ApiError(429, 'too_soon', 'wait', { retryAfterMs: 1000 });
      return put(...args);
    },
  };
  phone.race(40);
  await phone.settle();
  assert.equal(serverPoints(server), 0);
  await phone.timers.tick(1000);
  assert.equal(serverPoints(server), 40);
});

test('at the start, an account changed elsewhere comes down before the game reads it', async () => {
  const server = new FakeAccountServer();
  const phone = device(server, { profile: profile({ points: 100, races: 1 }) });
  await phone.cloud.link(PLAYER, null);
  const laptop = device(server, { profile: profile() });
  await laptop.cloud.link(PLAYER, structuredClone(server.save));
  laptop.race(900);
  await laptop.settle();
  await phone.cloud.boot({ timeoutMs: 1000 });
  assert.equal(phone.points(), 1000);
  assert.equal(phone.events.merged, 0); // (at the start the game hasn't read its saves yet)
});

test('a device that lost its saves (still signed in) gets the account’s back, and never sends the empty one up', async () => {
  const server = new FakeAccountServer();
  const phone = device(server, { profile: profile({ points: 12340, races: 60 }) });
  await phone.cloud.link(PLAYER, null);
  // the saves go (site data cleared), the sign-in record stays
  for (const key of Object.keys(phone.store.data)) delete phone.store.data[key];
  await phone.cloud.boot({ timeoutMs: 1000 });
  assert.equal(phone.points(), 12340);
  assert.equal(serverPoints(server), 12340);
  // and while playing: the game starts a new profile, then saves it
  for (const key of Object.keys(phone.store.data)) delete phone.store.data[key];
  phone.store('profile', profile());
  await phone.settle();
  assert.equal(serverPoints(server), 12340);
  assert.equal(phone.points(), 12340);
  assert.equal(phone.events.merged, 1); // (the game re-reads its saves)
});

test('at the start, the game’s saves are not read until they may be (the CrazyGames SDK picks where they live)', async () => {
  const server = new FakeAccountServer();
  const phone = device(server, { profile: profile({ points: 7, races: 1 }), mpName: 'Road Raja' });
  await phone.cloud.link(PLAYER, null);
  const reads = [];
  const store = phone.store;
  phone.cloud.store = (key, value) => {
    if (value === undefined) reads.push(key);
    return store(key, value);
  };
  let ready;
  const savesReady = new Promise((resolve) => (ready = resolve));
  const booting = phone.cloud.boot({ timeoutMs: 1000, savesReady });
  for (let i = 0; i < 20; i++) await Promise.resolve(); // (the account's answer has arrived by now)
  assert.deepEqual(reads, []);
  ready();
  await booting;
  assert.ok(reads.length > 0);
  assert.equal(phone.store('mpName'), 'Road Raja');
});

test('the online name goes to the account and comes back on a new device', async () => {
  const server = new FakeAccountServer();
  const phone = device(server, { profile: profile({ races: 1 }) });
  await phone.cloud.link(PLAYER, null);
  phone.store('mpName', 'Road Raja');
  await phone.settle();
  assert.equal(server.save.data.name, 'Road Raja');
  const laptop = device(server, {});
  await laptop.cloud.link(PLAYER, structuredClone(server.save));
  assert.equal(laptop.store('mpName'), 'Road Raja');
});

test('reset forgets the account on this device', async () => {
  const server = new FakeAccountServer();
  const phone = device(server, { profile: profile({ points: 5 }) });
  await phone.cloud.link(PLAYER, null);
  phone.cloud.reset();
  assert.equal(phone.cloud.state.pid, null);
  assert.equal(phone.cloud.unsaved, false);
  phone.race(10);
  await phone.settle();
  assert.equal(serverPoints(server), 5);
});
