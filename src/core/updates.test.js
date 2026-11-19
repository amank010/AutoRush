import test from 'node:test';
import assert from 'node:assert/strict';
import { isNewer, staleFile, watchVersion, BUILD } from './updates.js';
import { updatePlan, SITE_SECS } from '../ui/update.js';

test('another build is new; the same build, garbage or nothing is not', () => {
  assert.equal(isNewer({ build: 'b2' }, 'b1'), true);
  assert.equal(isNewer({ build: 'b1' }, 'b1'), false);
  for (const v of [null, undefined, {}, { build: '' }, { build: 7 }, 'b2', []]) assert.equal(isNewer(v, 'b1'), false, JSON.stringify(v));
  assert.equal(BUILD, 'dev', 'outside a build');
});

test('a file of this version gone from the site is told apart from other errors', () => {
  assert.equal(staleFile(new TypeError('Failed to fetch dynamically imported module: https://autorush.autos/assets/cp-Ch9TYUmz.js')), true); // Chrome
  assert.equal(staleFile(new TypeError('error loading dynamically imported module')), true); // Firefox
  assert.equal(staleFile(new TypeError('Importing a module script failed.')), true); // Safari
  assert.equal(staleFile(new Error('Unable to preload CSS for /assets/index.css')), true); // Vite
  assert.equal(staleFile(new TypeError("Cannot read properties of undefined (reading 'roads')")), false);
  assert.equal(staleFile(null), false);
});

test('what the player sees: in a race a banner and the countdown after it; otherwise the countdown at once', () => {
  assert.deepEqual(updatePlan('site', {}, false), { show: 'count', secs: SITE_SECS });
  assert.deepEqual(updatePlan('site', {}, true), { show: 'note' });
  // the race server being replaced: its own countdown, wherever the player is
  assert.deepEqual(updatePlan('server', { in: 15 }, false), { show: 'count', secs: 15 });
  assert.deepEqual(updatePlan('server', { in: 20 }, true), { show: 'count', secs: 20 });
  assert.deepEqual(updatePlan('server', { race: true, in: 290 }, true), { show: 'note' });
  assert.deepEqual(updatePlan('server', { now: true }, true), { show: 'now' });
  // (nonsense from the wire stays sane)
  assert.deepEqual(updatePlan('server', { in: 'soon' }, false), { show: 'count', secs: SITE_SECS });
  assert.deepEqual(updatePlan('server', { in: -5 }, false), { show: 'count', secs: 1 });
  assert.deepEqual(updatePlan('server', { in: 1e9 }, false), { show: 'count', secs: 60 });
});

test('the game looks for a new version and says so once; a gone file of this version says so too', async () => {
  const listeners = new EventTarget();
  globalThis.window = listeners;
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  globalThis.__ADS__ = false; // (the build sets it: not our own site here, so no looking unless forced)
  try {
    let live = { build: 'dev' };
    let found = 0;
    const fetcher = async () => ({ ok: true, json: async () => live });
    let stop = watchVersion(() => found++, { force: true, fetcher });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(found, 0, 'the same build: nothing');
    stop();
    live = { build: 'next' };
    stop = watchVersion(() => found++, { force: true, fetcher });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(found, 1, 'a new build: once');
    listeners.dispatchEvent(new Event('autorush:stale'));
    assert.equal(found, 1, 'and only once');
    stop();
    // a track's file of this version gone (World dispatches it)
    stop = watchVersion(() => found++, { fetcher: async () => ({ ok: false }) });
    listeners.dispatchEvent(new Event('autorush:stale'));
    assert.equal(found, 2);
    stop();
    // offline: nothing, no error
    stop = watchVersion(() => found++, { force: true, fetcher: async () => { throw new TypeError('offline'); } });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(found, 2);
    stop();
  } finally {
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.__ADS__;
  }
});
