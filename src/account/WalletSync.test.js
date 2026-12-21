/**
 * The game's wallet sync against the real API (api/, in this process): the
 * game's own Profile and Challenges on a device, their ops going up, and the
 * device's progress after the API's answers.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../api/src/index.js';
import { startApi } from '../../api/test/helpers/worker.js';
import { ApiClient } from './api.js';
import { WalletSync, sameProgress } from './WalletSync.js';
import { memoryStorage, memoryStore } from './testing.js';
import { Profile } from '../progress/Profile.js';
import { Challenges } from '../progress/Challenges.js';
import { RaceRewards } from '../progress/RaceRewards.js';
import { STAR_PAY, starGoals, starsMet } from '../progress/stars.js';
import { weekTrack, weekNumber } from '../progress/comeback.js';
import { TRACKS, trackPrice } from '../track/layouts/index.js';
import { boxSeed } from '../economy/dice.js';
import { RACE_KINDS } from '../economy/limits.js';

/** The API, its clock at the real one (the device's days and the API's agree). */
const start = (economy) => startApi({ env: { ECONOMY: economy, TEST_NOW: String(Date.now()) } });
const later = (api, ms) => (api.env.TEST_NOW = String(Number(api.env.TEST_NOW) + ms));

/** fetch() into the Worker, as the game's own site does. */
const bridge = (api) => async (url, init) => worker.fetch(new Request(`http://127.0.0.1${url}`, { method: init.method, headers: init.headers, body: init.body }), api.env, { waitUntil() {} });

/** fetch() with no connection. */
const offline = async () => {
  throw new TypeError('Failed to fetch');
};

/** A device's progress as the game keeps it. */
const progress = (extra = {}) => ({ v: 4, points: 3000, earned: 9000, races: 12, owned: ['classic', 'mumbai', 'sunshine'], cityPurchases: {}, trackPurchases: {}, ...extra });

/**
 * A device: the game's store and localStorage, its Profile and Challenges,
 * and a WalletSync listening. net.fetch can be swapped (offline).
 */
function device(api, { saves = { profile: progress() }, storage = memoryStorage(), store = memoryStore(saves), session = { token: null, player: null } } = {}) {
  const net = { fetch: bridge(api) };
  const fetchImpl = (...a) => net.fetch(...a);
  const who = { get signedIn() { return !!session.token; }, get player() { return session.player; }, get token() { return session.token; } };
  // (the game's boot: its Profile and today's challenges, read and kept)
  new Profile(store).save();
  new Challenges(store);
  const changes = { n: 0 };
  const modes = [];
  const sync = new WalletSync({
    api: new ApiClient({ session: who, fetchImpl }),
    session: who,
    store,
    storage,
    fetchImpl,
    onChanged: () => changes.n++,
    onMode: (m) => modes.push(m),
    timers: { setTimeout: () => 0, clearTimeout() {} }, // (sent by hand: push())
  });
  sync.listen();
  return {
    sync,
    store,
    storage,
    session,
    net,
    changes,
    modes,
    profile: () => new Profile(store),
    challenges: () => new Challenges(store),
    points: () => store('profile')?.points ?? 0,
    done: () => sync.stop(),
  };
}

/** The API's copy of a device's wallet. */
async function walletOn(api, d) {
  const token = d.sync.state.owner === 'g' ? d.sync.state.guest : d.session.token;
  return (await api.call('GET', '/api/wallet', { token })).body.wallet;
}

const flagsOf = (api) => api.db.sqlite.prepare("SELECT kind, flags FROM wallet_ops WHERE flags NOT IN ('', '[]')").all();

/**
 * One race as the game plays it (Game._startGrid, then _showResults and
 * _showRewards' steps on the device's own Profile and Challenges), its
 * report going up with its ticket. Returns the coins it banked.
 */
async function race(api, d, { track = 'cyber', laps = 3, difficulty = 'normal', position = 2, seconds = 240 } = {}) {
  const pr = d.profile();
  const chals = d.challenges();
  pr.raceStart(track);
  later(api, seconds * 1000);
  const rr = new RaceRewards({ laps, difficulty });
  rr.player = { finished: false };
  rr._award('overtake', 50, 'OVERTAKE');
  rr._award('drift', 60, 'DRIFT');
  rr._award('throttleKm', 100, '1 KM');
  rr.lapLeader();
  pr.recordPlace(track, position, difficulty);
  const streak = pr.recordRace(position);
  const chal = chals.record({ ...rr.stats(position), cup: 0 });
  const fresh = pr.addStars(track, starsMet(starGoals(track, laps, difficulty), { ...rr.stats(position), time: seconds }), difficulty);
  const owned = TRACKS.filter((t) => pr.ownsTrack(t.id)).map((t) => t.id);
  const sum = rr.finish(position, streak, { challenges: chal, cup: null, first: false, stars: { fresh, points: fresh * STAR_PAY[difficulty] }, week: track === weekTrack(owned, weekNumber(Date.now())) });
  pr.add(sum.total);
  // (the tally as Game._raceReport sends it: the race's own kinds, not the finish's)
  pr.raceDone({ track, laps, payLaps: laps, difficulty, online: false, starter: false, first: false, outcome: 'finish', position, seconds, fine: 0, tally: Object.fromEntries([...rr.tally].filter(([k]) => RACE_KINDS.includes(k))), stats: rr.stats(position), cup: null, boss: null });
  await d.sync.push();
  return sum.total;
}

test('ECONOMY off: nothing is made, nothing is sent, the game keeps its own progress', async () => {
  const api = await start('off');
  const d = device(api);
  await d.sync.configured('off');
  d.profile().unlockTrack('nh48');
  assert.equal(d.sync.known, false);
  assert.equal(d.sync.pending, false);
  assert.equal((await api.call('GET', '/api/wallet')).status, 404);
  d.done();
});

test('shadow: a guest wallet from the device’s progress; buying goes up; the device is never written', async () => {
  const api = await start('shadow');
  const d = device(api);
  await d.sync.configured('shadow');
  assert.equal(d.sync.state.owner, 'g');
  assert.equal(d.modes.at(-1), 'shadow');
  assert.equal((await walletOn(api, d)).profile.points, 3000);

  const pr = d.profile();
  const id = 'nh48';
  const price = trackPrice(id);
  assert.equal(pr.unlockTrack(id), true);
  pr.upgrade('classic', 'topSpeed');
  assert.equal(d.sync.pending, true);
  await d.sync.push();
  assert.equal(d.sync.pending, false);
  const w = await walletOn(api, d);
  assert.equal(w.profile.points, d.points()); // (the same rules, the same coins)
  assert.ok(w.profile.trackPurchases[id]);
  assert.ok(d.points() <= 3000 - price);
  assert.deepEqual(flagsOf(api), []); // (no drift)
  assert.equal(d.changes.n, 0);
  d.done();
});

test('on: an honest race pays on the API what the game paid, and nothing on the device moves', async () => {
  const api = await start('on');
  const d = device(api);
  await d.sync.configured('on');
  const before = d.points();
  const total = await race(api, d);
  assert.ok(total > 0);
  assert.equal(d.points(), before + total);
  const w = await walletOn(api, d);
  assert.equal(w.profile.points, before + total);
  assert.ok(sameProgress({ profile: d.store('profile'), challenges: d.store('challenges') }, w));
  assert.equal(d.changes.n, 0); // (the game never re-reads: what the player sees holds still)
  assert.deepEqual(flagsOf(api), []);
  const op = api.db.sqlite.prepare("SELECT result FROM wallet_ops WHERE kind = 'race'").get();
  assert.doesNotMatch(op.result, /loose/); // (it had its ticket)
  d.done();
});

test('on: coins edited on the device are put back by the API’s answer', async () => {
  const api = await start('on');
  const d = device(api);
  await d.sync.configured('on');
  // DevTools: localStorage profile.points = 9,999,999, then a purchase
  d.store('profile', { ...d.store('profile'), points: 9_999_999 });
  const pr = d.profile();
  pr.unlockTrack('nh48');
  await d.sync.push();
  const w = await walletOn(api, d);
  assert.equal(d.points(), w.profile.points);
  assert.ok(d.points() < 3000);
  assert.equal(d.changes.n, 1); // (the game re-reads its progress)
  d.done();
});

test('on: an ad blocker or no connection loses nothing; it all goes at the next start', async () => {
  const api = await start('on');
  const storage = memoryStorage();
  const store = memoryStore({ profile: progress() });
  const a = device(api, { storage, store });
  await a.sync.configured('on');
  a.net.fetch = offline;
  const total = await race(api, a);
  a.profile().upgrade('classic', 'topSpeed');
  await a.sync.push();
  assert.equal(a.sync.state.outbox.length, 2);
  assert.equal((await walletOn(api, a)).profile.points, 3000);
  a.done();

  // the next visit, online again: the outbox goes up first (the race without its ticket: a loose one)
  const b = device(api, { storage, store });
  await b.sync.begin();
  assert.equal(b.sync.pending, false);
  const w = await walletOn(api, b);
  assert.equal(w.profile.points, b.points());
  assert.ok(w.profile.races === 13);
  assert.ok(total > 0);
  assert.equal(b.changes.n, 0);
  b.done();
});

test('the free box: the device rolls what the API will', async () => {
  const api = await start('on');
  const d = device(api, { saves: { profile: progress({ boxAt: 0 }) } });
  await d.sync.configured('on');
  assert.ok(Number.isSafeInteger(boxSeed()));
  const got = d.profile().openBox();
  assert.ok(got);
  await d.sync.push();
  assert.equal(d.changes.n, 0); // (the same coins came out on both)
  assert.equal((await walletOn(api, d)).profile.points, d.points());
  d.done();
});

test('the API turned wallets off: the device forgets its wallet and plays on as before', async () => {
  const api = await start('on');
  const d = device(api);
  await d.sync.configured('on');
  api.env.ECONOMY = 'off';
  const pts = d.points();
  d.profile().upgrade('classic', 'topSpeed');
  await d.sync.push();
  assert.equal(d.sync.known, false);
  assert.equal(d.modes.at(-1), null);
  assert.ok(d.points() < pts); // (the upgrade stays, as the game made it)
  d.done();
});

test('signing in: the guest wallet’s ops go first, then it joins the account', async () => {
  const api = await start('on');
  const session = { token: null, player: null };
  const d = device(api, { session });
  await d.sync.configured('on');
  d.profile().upgrade('classic', 'topSpeed');
  const pts = d.points();
  const { token, player } = await api.signIn({ sub: 'google-1', email: 'a@example.com' });
  Object.assign(session, { token, player });
  const { changed } = await d.sync.signedIn();
  assert.equal(d.sync.state.owner, `p:${player.id}`);
  assert.equal(d.sync.pending, false);
  const w = await walletOn(api, d);
  // (a new account: everything it has is what this device played as a guest, the upgrade included)
  assert.equal(w.profile.points, pts);
  assert.equal(w.profile.levels.classic.topSpeed, 1);
  assert.equal(changed, false); // (the same progress: the game needn't re-read it)
  // and what's done from now on goes into the account
  d.profile().unlockTrack('nh48');
  await d.sync.push();
  assert.equal((await walletOn(api, d)).profile.points, d.points());
  assert.ok((await walletOn(api, d)).profile.trackPurchases.nh48);
  d.done();
});

test('signing out forgets the wallet on this device', async () => {
  const api = await start('on');
  const d = device(api);
  await d.sync.configured('on');
  assert.equal(d.sync.reset(), 'on');
  assert.equal(d.sync.known, false);
  assert.equal(boxSeed(), null);
  d.done();
});

test('signing in on a device that has no wallet yet: what was played here still joins the account', async () => {
  const api = await start('on');
  const session = { token: null, player: null };
  const d = device(api, { session, saves: { profile: progress({ points: 2400, races: 6 }) } });
  // (the wallet hasn't been made: /api/config not answered yet, or the first visit since wallets went on)
  assert.equal(d.sync.known, false);
  const { token, player } = await api.signIn({ sub: 'google-2', email: 'b@example.com' });
  Object.assign(session, { token, player });
  await d.sync.signedIn({ economy: 'on' });
  assert.equal(d.sync.state.owner, `p:${player.id}`);
  const w = await walletOn(api, d);
  assert.equal(w.profile.points, 2400);
  assert.equal(w.profile.races, 6);
  assert.equal(d.points(), 2400); // (nothing lost on the device)
  d.done();
});

test('signing in while the guest wallet is still being made: it is made, then joins', async () => {
  const api = await start('on');
  const session = { token: null, player: null };
  const d = device(api, { session, saves: { profile: progress({ points: 1800, races: 4 }) } });
  d.net.fetch = offline;
  await d.sync.configured('on'); // (its answer never came)
  assert.equal(d.sync.state.owner, 'g');
  assert.equal(d.sync.state.guest, null);
  d.profile().upgrade('classic', 'topSpeed');
  const pts = d.points();
  d.net.fetch = bridge(api);
  const { token, player } = await api.signIn({ sub: 'google-3', email: 'c@example.com' });
  Object.assign(session, { token, player });
  await d.sync.signedIn();
  assert.equal(d.sync.state.owner, `p:${player.id}`);
  const w = await walletOn(api, d);
  assert.equal(w.profile.points, pts);
  assert.equal(w.profile.levels.classic.topSpeed, 1); // (the upgrade made meanwhile, once: it's in what the wallet was made from)
  assert.equal(d.changes.n, 0);
  d.done();
});

test('another player’s wallet left on this device is not carried into a new sign-in', async () => {
  const api = await start('on');
  const session = { token: null, player: null };
  const d = device(api, { session });
  const first = await api.signIn({ sub: 'google-4', email: 'd@example.com' });
  Object.assign(session, first);
  await d.sync.configured('on');
  assert.equal(d.sync.state.owner, `p:${first.player.id}`);
  // their session ends here; someone else signs in on this device
  const second = await api.signIn({ sub: 'google-5', email: 'e@example.com' });
  Object.assign(session, second);
  await d.sync.signedIn({ economy: 'on' });
  assert.equal(d.sync.state.owner, `p:${second.player.id}`);
  assert.equal((await walletOn(api, d)).profile.points, 0); // (a new account: none of the first player's coins)
  d.done();
});

/** POST /api/auth/google as the game sends it (asking for the bonus): { token, player, bonus }. */
async function signInWithBonus(api, claims) {
  const r = await api.call('POST', '/api/auth/google', { body: { credential: await api.idToken(claims), bonus: true } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
}

test('a first sign-in with the bonus: the API pays it, the game takes it in place (no restart, as without wallets)', async () => {
  const api = await start('on');
  const session = { token: null, player: null };
  const d = device(api, { session, saves: { profile: progress({ points: 640, earned: 640, races: 2 }) } });
  await d.sync.configured('on');
  const { token, player, bonus } = await signInWithBonus(api, { sub: 'google-6', email: 'f@example.com' });
  assert.equal(bonus, 500);
  Object.assign(session, { token, player });
  const { changed } = await d.sync.signedIn({ bonus });
  assert.equal(changed, false);
  assert.equal(d.points(), 1140);
  assert.equal(d.store('profile').earned, 1140);
  assert.equal(d.changes.n, 1); // (re-read in place)
  assert.equal((await walletOn(api, d)).profile.points, 1140);
  d.done();
});

test('signing in to an account with progress of its own: the device changes (the game restarts with it, as without wallets)', async () => {
  const api = await start('on');
  // the account played on another device first
  const other = device(api, { session: { token: null, player: null } });
  await other.sync.configured('on');
  const first = await api.signIn({ sub: 'google-7', email: 'g@example.com' });
  Object.assign(other.session, first);
  await other.sync.signedIn();
  other.profile().unlockTrack('nh48');
  await other.sync.push();
  other.done();
  // this device, as a guest, signs in to it
  const session = { token: null, player: null };
  const d = device(api, { session, saves: { profile: progress({ points: 900, races: 1 }) } });
  await d.sync.configured('on');
  const again = await api.signIn({ sub: 'google-7', email: 'g@example.com' });
  Object.assign(session, again);
  const { changed } = await d.sync.signedIn();
  assert.equal(changed, true);
  assert.ok(d.store('profile').trackPurchases.nh48); // (the other device's purchase is here now)
  d.done();
});
