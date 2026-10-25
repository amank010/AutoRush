import test from 'node:test';
import assert from 'node:assert/strict';
import { Jukebox, SONGS, credit } from './music.js';

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.window = new EventTarget();
  globalThis.Audio = class extends EventTarget {
    paused = true;
    plays = 0;
    play() { this.plays++; this.paused = false; return this.blocked ? Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' })) : Promise.resolve(); }
    pause() { this.paused = true; }
  };
  return new Jukebox({ currentTime: 0, createGain: () => ({ gain: { value: 0, setTargetAtTime() {} } }), createMediaElementSource: () => ({ connect() {} }) });
}

test('all soundtrack tracks rotate without immediate repeats and hold while hidden', t => {
  const j = setup(t);
  j.prime();
  j.play();
  assert.equal(j.el.paused, false);
  const heard = new Set([j.song]);
  for (let i = 0; i < 40; i++) {
    const old = j.song;
    j.el.dispatchEvent(new Event('ended'));
    t.mock.timers.tick(121);
    assert.notEqual(j.song, old);
    heard.add(j.song);
  }
  assert.equal(heard.size, SONGS.length);
  j.hold(true); assert.equal(j.el.paused, true);
  j.hold(false); assert.equal(j.el.paused, false);
  j.stop(); t.mock.timers.tick(201); assert.equal(j.el.paused, true);
  assert.equal(credit(null), null);
  assert.ok(credit(SONGS[0]).includes(SONGS[0].artist));
});

test('autoplay rejection retries on a gesture; failed files do not retry forever', async t => {
  const j = setup(t);
  j.el.blocked = true;
  j.play();
  await Promise.resolve();
  assert.ok(j.retry);
  j.el.blocked = false;
  window.dispatchEvent(new Event('click'));
  assert.equal(j.retry, null);
  for (let i = 0; i < SONGS.length; i++) { j.el.dispatchEvent(new Event('error')); t.mock.timers.tick(121); }
  const plays = j.el.plays;
  j.el.dispatchEvent(new Event('error')); t.mock.timers.tick(1000);
  assert.equal(j.el.plays, plays);
});
