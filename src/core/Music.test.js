import test from 'node:test';
import assert from 'node:assert/strict';
import { Jukebox, SONGS, MENU_SONG, credit, HUSH } from './music.js';

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.window = new EventTarget();
  globalThis.Audio = class extends EventTarget {
    paused = true;
    plays = 0;
    currentTime = 0;
    duration = NaN;
    play() { this.plays++; this.paused = false; return this.blocked ? Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' })) : Promise.resolve(); }
    pause() { this.paused = true; }
  };
  return new Jukebox({ currentTime: 0, createGain: () => ({ gain: { value: 0, setTargetAtTime() {} } }), createMediaElementSource: () => ({ connect() {} }) });
}

test('every song is a file with a gain and a licence; the menu song is not a race song', () => {
  for (const s of [...SONGS, MENU_SONG]) {
    assert.match(s.file, /^music\/[a-z0-9-]+\.m4a$/);
    assert.ok(s.gain > 0.1 && s.gain < 0.6, s.title);
    assert.match(s.licence, /^CC BY/);
  }
  assert.ok(!SONGS.includes(MENU_SONG));
  assert.ok(SONGS.length >= 3);
});

test('race songs: each round plays every song once in a random order (none first for being new), never the same twice in a row', t => {
  const j = setup(t);
  j.prime();
  j.play(j.pick('race'));
  assert.equal(j.el.paused, false);
  const heard = [j.song];
  for (let i = 0; i < 40; i++) {
    const old = j.song;
    j.el.dispatchEvent(new Event('ended'));
    t.mock.timers.tick(121);
    assert.notEqual(j.song, old);
    heard.push(j.song);
  }
  const per = SONGS.length;
  for (let r = 0; r + per <= heard.length; r += per) {
    assert.equal(new Set(heard.slice(r, r + per)).size, per, `round ${r / per}: every song once`);
  }
  // (the order isn't fixed: over many rounds every song opens a round now and then, the older ones too)
  const firsts = new Set();
  j.lastRace = null; // (the song just heard never opens the next round: leave that rule out of this count)
  for (let k = 0; k < 400; k++) firsts.add(j._round()[0]);
  assert.equal(firsts.size, SONGS.length);
  j.hold(true); assert.equal(j.el.paused, true);
  j.hold(false); assert.equal(j.el.paused, false);
  j.stop(); t.mock.timers.tick(201); assert.equal(j.el.paused, true);
  assert.equal(credit(null), null);
  assert.ok(credit(SONGS[0]).includes(SONGS[0].artist));
});

test('next(): on to the next race song, in the round; nothing for the menu song or when stopped', t => {
  const j = setup(t);
  j.play(j.pick('menu'));
  assert.equal(j.next(), null);
  assert.equal(j.song, MENU_SONG);
  j.play(j.pick('race'));
  t.mock.timers.tick(121);
  const first = j.song;
  const second = j.next();
  t.mock.timers.tick(121);
  assert.ok(second && second !== first);
  assert.equal(j.song, second);
  assert.equal(j.loaded, second);
  assert.equal(j.el.src, second.file);
  j.stop();
  assert.equal(j.next(), null);
});

test('the menu song loops, and comes back where it was left after a race', t => {
  const j = setup(t);
  j.prime(); // (the first tap: a moment of silence goes in, no song fetched yet)
  assert.equal(j.loaded, null);
  assert.equal(j.el.src, HUSH);
  assert.match(HUSH, /^data:audio\/wav;base64,UklGR/);
  assert.ok(HUSH.length < 800, 'a few hundred bytes');
  j.play(j.pick('menu'));
  assert.equal(j.loaded, MENU_SONG);
  assert.equal(j.el.loop, true);
  j.el.currentTime = 42.5;
  j.play(j.pick('race'));
  t.mock.timers.tick(121);
  assert.equal(j.el.loop, false);
  assert.ok(!j.song.loop);
  j.el.currentTime = 80; // (the race song's own place: not kept)
  j.play(j.pick('menu'));
  t.mock.timers.tick(121);
  assert.equal(j.el.src, MENU_SONG.file);
  j.el.currentTime = 0;
  j.el.duration = 227.6;
  j.el.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(j.el.currentTime, 42.5);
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
