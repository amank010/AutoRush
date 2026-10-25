import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioEngine } from './audio.js';

test('restoring saved volume preserves mute; an explicit volume change unmutes', () => {
  const saved = new Map([['autorush.muted', '1']]);
  globalThis.localStorage = { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v) };
  const audio = new AudioEngine();
  assert.equal(audio.muted, true);
  audio.setVolume('music', 8, { unmute: false });
  audio.setVolume('sfx', 10, { unmute: false });
  assert.equal(audio.muted, true);
  assert.equal(saved.get('autorush.muted'), '1');
  audio.setVolume('music', 9);
  assert.equal(audio.muted, false);
  assert.equal(saved.get('autorush.muted'), '0');
});
