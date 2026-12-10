import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSettings, renderRatio } from './settingsData.js';

test('invalid saved settings and URL overrides cannot break boot or driving', () => {
  for (const livery of [-1, 0.5, 50, 'x', Infinity]) {
    const s = normalizeSettings({ livery, laps: -3, difficulty: 'impossible', time: 'oops', musicVol: 'NaN', sfxVol: Infinity, rumble: -1, camera: livery }, new URLSearchParams('time=unknown'));
    assert.equal(s.livery, 0);
    assert.equal(s.laps, 3);
    assert.equal(s.difficulty, 'normal');
    assert.equal(s.time, 'sunset');
    assert.equal(s.musicVol, 8);
    assert.equal(s.sfxVol, 8);
    assert.equal(s.rumble, 1);
    assert.equal(s.camera, livery === 0 ? 0 : 1); // (0 is a real choice: Low)
  }
  for (const raw of [null, [], 1, false]) assert.equal(normalizeSettings(raw).livery, 0);
});

test('valid settings and explicit time overrides are preserved', () => {
  const s = normalizeSettings({ livery: 7, laps: 5, difficulty: 'hard', time: 'morning', musicVol: 0, sfxVol: 10, rumble: 0.5, camera: 3 }, new URLSearchParams('time=night'));
  assert.deepEqual([s.livery, s.laps, s.difficulty, s.time, s.musicVol, s.sfxVol, s.rumble, s.camera], [7, 5, 'hard', 'night', 0, 10, 0.5, 3]);
  // older saves have no camera: the new default view
  assert.equal(normalizeSettings({}).camera, 1);
});

test('multiplayer has its own music level: low until the player picks one', () => {
  assert.equal(normalizeSettings({}).musicVolMp, 3);
  assert.equal(normalizeSettings({ musicVolMp: 'x' }).musicVolMp, 3);
  assert.equal(normalizeSettings({ musicVolMp: 7 }).musicVolMp, 7);
  assert.equal(normalizeSettings({ musicVolMp: 0 }).musicVolMp, 0);
  assert.equal(normalizeSettings({ musicVolMp: 99 }).musicVolMp, 10);
  assert.equal(normalizeSettings({ musicVol: 9 }).musicVol, 9); // (the single-player level is its own)
});

test('render scale is finite and bounded for malformed and extreme URLs', () => {
  for (const value of ['NaN', 'Infinity', '-1', '0', '1e999', null]) assert.equal(renderRatio(value, 2, 1.5), 1.5);
  assert.equal(renderRatio('100', 4, 1.5), 3);
  assert.equal(renderRatio('0.01', 2, 1.5), 0.5);
});

test('Settings → Guide: Rani by default, Ustaad when picked, ?host= for tests', () => {
  assert.equal(normalizeSettings({}).host, 'rani');
  assert.equal(normalizeSettings({ host: 'ustaad' }).host, 'ustaad');
  assert.equal(normalizeSettings({ host: 'someone' }).host, 'rani');
  assert.equal(normalizeSettings({}, new URLSearchParams('host=ustaad')).host, 'ustaad');
});
