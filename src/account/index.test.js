import test from 'node:test';
import assert from 'node:assert/strict';
import { AccountService, bonusPoints } from './index.js';
import { PUSH_DELAY_MS } from './CloudSave.js';
import { FakeAccountServer, manualTimers, memoryStorage, memoryStore, profile } from './testing.js';

const PLAYER = { id: 'player-1', since: 1, email: 'racer@example.com', name: 'Asha Rao', givenName: 'Asha', picture: null };

/**
 * A device running the game: an AccountService on `server`, whose sign-in
 * answers are POST /api/auth/google's with `extra` on top (a bonus of 500
 * unless it says otherwise), on top of `storage` (shared to play the same
 * device after a restart). onPost(): runs as the sign-in answer leaves.
 */
function device(server, { saves = {}, storage = memoryStorage(), store = memoryStore(saves), extra = { bonus: 500 }, onPost = () => {} } = {}) {
  const service = new AccountService({ store, onStore: store.onStore, storage });
  const timers = manualTimers();
  const posts = [];
  const api = {
    ...server.api,
    post: async (path, body) => {
      posts.push({ path, body });
      const answer = { created: !server.save, token: 'session-token', player: PLAYER, save: server.save && structuredClone(server.save), ...extra };
      onPost();
      return answer;
    },
  };
  service.api = api;
  service.cloud.api = api;
  service.cloud.timers = timers;
  let merged = 0;
  service.onMerged = () => merged++;
  return {
    service,
    store,
    storage,
    posts,
    merged: () => merged,
    points: () => store('profile')?.points ?? 0,
    settle: () => timers.tick(PUSH_DELAY_MS),
  };
}

const serverPoints = (server) => server.save?.data.profile?.points ?? 0;
const accountSave = (points) => ({ rev: 4, data: { v: 1, profile: profile({ points, earned: points, races: 20 }), challenges: null, setup: null, name: null }, pushIds: [] });

test('the first sign-in adds the bonus to this device’s progress, and it goes up with the first save', async () => {
  const server = new FakeAccountServer();
  const phone = device(server, { saves: { profile: profile({ points: 640, earned: 640, races: 2 }) } });
  const { changed, created, bonus } = await phone.service.signInWithGoogle('google-id-token');
  // (the game asks for it: an older copy, which can't add it, doesn't)
  assert.deepEqual(phone.posts, [{ path: '/api/auth/google', body: { credential: 'google-id-token', bonus: true } }]);
  assert.deepEqual({ changed, created, bonus }, { changed: false, created: true, bonus: 500 });
  assert.equal(phone.points(), 1140);
  assert.equal(phone.store('profile').earned, 1140);
  assert.equal(phone.store('profile').races, 2); // (nothing else in the progress moves)
  assert.equal(phone.merged(), 1); // (the running game reads the new total in)
  // one save, with the bonus in it: nothing left waiting, so signing out at once just works
  assert.equal(server.puts, 1);
  assert.equal(serverPoints(server), 1140);
  assert.equal(phone.service.cloud.unsaved, false);
});

test('a bonus on an account that already has progress: added to what came down', async () => {
  const server = new FakeAccountServer();
  server.save = accountSave(3000);
  const laptop = device(server);
  const { changed, bonus } = await laptop.service.signInWithGoogle('google-id-token');
  assert.equal(changed, true); // (the account's progress came down: the game restarts with it)
  assert.equal(bonus, 500);
  assert.equal(laptop.points(), 3500);
  assert.equal(serverPoints(server), 3500);
  assert.equal(laptop.service.cloud.unsaved, false);
});

test('a bonus whose save couldn’t go up is kept, and goes up after the game restarts', async () => {
  const server = new FakeAccountServer();
  server.save = accountSave(3000);
  const storage = memoryStorage();
  const store = memoryStore();
  // (the connection drops just after the sign-in's answer)
  const before = device(server, { storage, store, onPost: () => (server.offline = true) });
  await before.service.signInWithGoogle('google-id-token');
  assert.equal(before.points(), 3500);
  assert.equal(serverPoints(server), 3000);
  // the same device after the restart, back online: the bonus goes up
  server.offline = false;
  const after = device(server, { storage, store });
  await after.service.start();
  assert.equal(after.points(), 3500);
  await after.settle();
  assert.equal(serverPoints(server), 3500);
});

test('another device saving just as the bonus goes up: both are kept', async () => {
  const server = new FakeAccountServer();
  server.save = accountSave(3000);
  // (the phone wins 200 between the sign-in's answer and the laptop's first save)
  const raced = () => (server.save = { ...server.save, rev: server.save.rev + 1, data: { ...server.save.data, profile: profile({ points: 3200 }) } });
  const laptop = device(server, { onPost: raced });
  await laptop.service.signInWithGoogle('google-id-token');
  assert.equal(serverPoints(server), 3700);
  assert.equal(laptop.points(), 3700);
});

test('no bonus (paid before, or an API from before it), or anything odd in its place: nothing added', async () => {
  for (const extra of [{ bonus: 0 }, {}, { bonus: null }, { bonus: -500 }, { bonus: 2.5 }, { bonus: '500' }, { bonus: 1e9 }, { bonus: Number.NaN }]) {
    const odd = JSON.stringify(extra);
    const server = new FakeAccountServer();
    const phone = device(server, { saves: { profile: profile({ points: 640 }) }, extra });
    const { bonus } = await phone.service.signInWithGoogle('google-id-token');
    assert.equal(bonus, 0, odd);
    assert.equal(phone.points(), 640, odd);
    assert.equal(phone.merged(), 0, odd);
  }
});

test('a player with no progress saved yet gets the bonus as their first points', async () => {
  const server = new FakeAccountServer();
  const phone = device(server);
  const { bonus } = await phone.service.signInWithGoogle('google-id-token');
  assert.equal(bonus, 500);
  assert.deepEqual(phone.store('profile'), { points: 500, earned: 500 });
  assert.equal(serverPoints(server), 500);
});

test('the bonus on offer comes from /api/config, only while sign-in is on', () => {
  const service = new AccountService({ store: memoryStore(), storage: memoryStorage() });
  assert.equal(service.bonusOffer, 0); // (not heard yet)
  service.config = { signIn: true, googleClientId: 'x', signInBonus: 500 };
  assert.equal(service.bonusOffer, 500);
  service.config = { signIn: true, googleClientId: 'x' }; // (an API from before the bonus)
  assert.equal(service.bonusOffer, 0);
  service.config = { signIn: false, googleClientId: null, signInBonus: 500 };
  assert.equal(service.bonusOffer, 0);
  assert.equal(bonusPoints(250), 250);
  assert.equal(bonusPoints(100_001), 0);
});
