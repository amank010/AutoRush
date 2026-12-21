import test from 'node:test';
import assert from 'node:assert/strict';
import { easeFor, easeAfter, EASE, EASE_MAX } from './ease.js';
import { normalizeSettings } from '../core/settingsData.js';

test('a loss makes the next race a notch gentler, up to the most there is', () => {
  assert.equal(easeAfter(0, { outcome: 'wrecked' }), 1);
  assert.equal(easeAfter(1, { outcome: 'busted' }), 2);
  assert.equal(easeAfter(0, { outcome: 'finished', pos: 8, field: 8 }), 1, 'last');
  assert.equal(easeAfter(0, { outcome: 'finished', pos: 7, field: 8 }), 1, 'last but one');
  assert.equal(easeAfter(EASE_MAX, { outcome: 'wrecked' }), EASE_MAX, 'never past the top');
});

test('a podium takes a notch off, a win all of them; the middle of the field changes nothing', () => {
  assert.equal(easeAfter(3, { outcome: 'finished', pos: 1, field: 8 }), 0);
  assert.equal(easeAfter(2, { outcome: 'finished', pos: 3, field: 8 }), 1);
  assert.equal(easeAfter(0, { outcome: 'finished', pos: 2, field: 8 }), 0, 'never below none');
  for (const pos of [4, 5, 6]) assert.equal(easeAfter(2, { outcome: 'finished', pos, field: 8 }), 2, `${pos}th`);
});

test('giving up counts as a loss only out of the top three and after the first seconds', () => {
  for (const outcome of ['quit', 'restart', 'closed']) {
    assert.equal(easeAfter(0, { outcome, pos: 6, secs: 90 }), 1, `${outcome} 6th`);
    assert.equal(easeAfter(0, { outcome, pos: 2, secs: 90 }), 0, `${outcome} in 2nd: not a loss`);
    assert.equal(easeAfter(0, { outcome, pos: 8, secs: 5 }), 0, `${outcome} straight away: a mis-tap`);
  }
});

test('only Easy and Normal single player get the help; Hard, online and events never', () => {
  assert.equal(easeFor(2, 'normal'), 2);
  assert.equal(easeFor(2, 'easy'), 2);
  assert.equal(easeFor(2, 'hard'), 0, 'Hard stays as it is (the user, 14 Dec)');
  assert.equal(easeFor(2, 'normal', { online: true }), 0);
  assert.equal(easeFor(2, 'normal', { event: true }), 0);
  assert.equal(easeFor(2, 'normal', { off: true }), 0, '?ease=off');
  assert.equal(easeFor(9, 'normal'), EASE_MAX);
  assert.equal(easeFor(undefined, 'normal'), 0);
});

test('the level is kept in the settings, whatever an old or broken save says', () => {
  assert.equal(normalizeSettings({}).ease, 0);
  assert.equal(normalizeSettings({ ease: 2 }).ease, 2);
  assert.equal(normalizeSettings({ ease: 99 }).ease, EASE_MAX);
  assert.equal(normalizeSettings({ ease: -1 }).ease, 0);
  assert.equal(normalizeSettings({ ease: 'x' }).ease, 0);
});

test('each notch is gentle: a few % of pace, never the whole catch-up gone before the top', () => {
  assert.ok(EASE.pace * EASE_MAX <= 0.1);
  assert.ok(EASE.catchUp * EASE_MAX < 1);
  for (const k of ['aim', 'heat', 'escape']) assert.ok(EASE[k] * EASE_MAX < 0.6, k);
});
