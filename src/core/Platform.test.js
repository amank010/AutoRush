import test from 'node:test';
import assert from 'node:assert/strict';
import { CG } from './crazygames.js';

function setup(t, environment = 'crazygames') {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const local = new Map(), cloud = new Map(), calls = [];
  globalThis.localStorage = { getItem: k => local.get(k) ?? null, setItem: (k, v) => local.set(k, v) };
  globalThis.location = { hostname: 'localhost' };
  globalThis.document = { getElementById: () => null };
  const sdk = {
    environment, init: async () => {},
    data: { getItem: k => cloud.get(k) ?? null, setItem: (k, v) => cloud.set(k, v) },
    game: new Proxy({}, { get: (_, key) => (...args) => calls.push([key, ...args]) }),
    ad: { requestAd: (type, handlers) => { sdk.ad.type = type; sdk.ad.handlers = handlers; } },
    user: { isUserAccountAvailable: true, getUser: async () => ({ username: 'Test Racer' }) },
  };
  globalThis.window = { CrazyGames: { SDK: sdk } };
  Object.assign(CG, { ready: true, environment, _noAds: false, _saveViaSdk: undefined,
    _playing: false, _want: false, _gameplayTimer: 0, _gameplayAt: undefined });
  return { sdk, local, cloud, calls };
}

test('cloud storage and fallback keep one save provider for a session', t => {
  const { sdk, local, cloud } = setup(t);
  CG.setItem('profile', 'cloud-save');
  assert.equal(CG.getItem('profile'), 'cloud-save');
  assert.equal(cloud.get('profile'), 'cloud-save');
  CG._saveViaSdk = undefined; CG.ready = false;
  CG.setItem('profile', 'offline-save');
  CG.ready = true;
  assert.equal(CG.getItem('profile'), 'offline-save');
  assert.equal(local.get('profile'), 'offline-save');
  CG._saveViaSdk = undefined;
  sdk.data.getItem = () => { throw new Error('blocked'); };
  const warn = t.mock.method(console, 'warn', () => {});
  assert.equal(CG.getItem('profile'), 'offline-save');
  assert.equal(warn.mock.callCount(), 1);
});

test('blocked storage and missing SDK never prevent offline play', t => {
  setup(t, 'disabled');
  window.CrazyGames = undefined;
  localStorage.getItem = localStorage.setItem = () => { throw new Error('denied'); };
  assert.equal(CG.getItem('x'), null);
  assert.doesNotThrow(() => CG.setItem('x', 'y'));
  assert.doesNotThrow(() => { CG.loadingStart(); CG.loadingStop(); CG.happytime(); CG.updateRoom('1234', true, {}); CG.leftRoom(); });
});

test('rewarded ads pay only after completion and callbacks settle once', async t => {
  const { sdk } = setup(t);
  let started = 0, ended = 0;
  const promise = CG.rewardedAd({ onStart: () => started++, onEnd: () => ended++ });
  assert.equal(sdk.ad.type, 'rewarded');
  sdk.ad.handlers.adStarted();
  sdk.ad.handlers.adFinished();
  sdk.ad.handlers.adError({ code: 'unfilled' });
  t.mock.timers.tick(61000);
  assert.deepEqual(await promise, { ok: true, code: undefined });
  assert.equal(started, 1); assert.equal(ended, 1);
});

test('unavailable and timed-out ads restore play without rewards', async t => {
  const { sdk } = setup(t);
  let ended = 0;
  let promise = CG.rewardedAd({ onEnd: () => ended++ });
  t.mock.timers.tick(60001);
  assert.deepEqual(await promise, { ok: false, code: 'timeout' });
  assert.equal(ended, 1);
  promise = CG.midgameAd({ onEnd: () => ended++ });
  sdk.ad.handlers.adError({ code: 'adsDisabledBasicLaunch' });
  assert.equal(await promise, false);
  assert.equal(CG.canOfferRewarded, false);
  assert.deepEqual(await CG.rewardedAd(), { ok: false, code: 'unavailable' });
  assert.equal(ended, 2);
});

test('gameplay events coalesce rapid pause changes and room invitations carry the PIN', async t => {
  const { calls } = setup(t);
  CG.gameplayStart(); CG.gameplayStop(); CG.gameplayStart();
  t.mock.timers.tick(1200);
  assert.deepEqual(calls, [['gameplayStart']]);
  CG.gameplayStop(); t.mock.timers.tick(1200);
  assert.deepEqual(calls.at(-1), ['gameplayStop']);
  CG.updateRoom('1234', true, { room: '1234' });
  assert.deepEqual(calls.at(-1), ['showInviteButton', { room: '1234' }]);
  CG.leftRoom();
  assert.deepEqual(calls.at(-1), ['leftRoom']);
  assert.equal(await CG.username(), 'Test Racer');
});
