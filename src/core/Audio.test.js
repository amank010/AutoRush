import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AudioEngine, IMPACTS, METAL_HITS, GLASS, MAX_IMPACTS } from './audio.js';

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

/**
 * A stand-in AudioContext that records every recorded-sample playback:
 * enough for the impact sounds' choices (no synthesis is checked here).
 */
function fakeAudio() {
  const plays = [];
  const node = () => ({ gain: { value: 1 }, pan: { value: 0 }, connect: (n) => n });
  const ctx = {
    state: 'running',
    currentTime: 1,
    sampleRate: 44100,
    createGain: node,
    createStereoPanner: node,
    createBufferSource: () => ({ ...node(), playbackRate: { value: 1 }, start: (t, t0, len) => plays.push([t0, len]) }),
  };
  const audio = new AudioEngine();
  Object.assign(audio, { ctx, ready: true, warp: 1, sfx: node(), spaceIn: node(), samples: { impacts: {} } });
  const keyOf = ([t0]) => Object.entries(IMPACTS).find(([, list]) => list.some(([s]) => s === t0))?.[0];
  return { audio, plays, keyOf };
}

test('a knock sounds like what was hit, heavier the harder it was, never the same take twice running', () => {
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  const { audio, plays, keyOf } = fakeAudio();
  const last = () => keyOf(plays.at(-1));
  audio.impact('glass', 3);
  assert.equal(last(), 'glass-soft');
  audio.impact('metal', 12);
  assert.equal(keyOf(plays[1]), 'metal-hard');
  audio.impact('stone', 3);
  assert.equal(last(), 'concrete-soft');
  audio.impact('metal', 5, 1, 0, true); // a knocked-down post landing
  assert.equal(last(), 'metal-fall');
  plays.length = 0;
  audio.smash('glass', 12); // a bus shelter's glass going
  assert.equal(keyOf(plays[0]), 'glass-break');
  // the same hit over and over: a different take each time
  plays.length = 0;
  for (let i = 0; i < 12; i++) {
    audio.ctx.currentTime += 1; // (each long over before the next)
    audio.impact('wood', 12);
  }
  const takes = plays.filter((p) => keyOf(p) === 'wood-hard').map(([t0]) => t0);
  assert.equal(takes.length, 12);
  for (let i = 1; i < takes.length; i++) assert.notEqual(takes[i], takes[i - 1]);
  // a dozen hits at once (a row of chevron boards) never piles up past the cap
  plays.length = 0;
  audio.ctx.currentTime += 5; // (the wood has died away)
  for (let i = 0; i < 20; i++) audio.impact('metal', 4);
  assert.equal(plays.length, MAX_IMPACTS);
});

test('each kind of steel beside the road has its own crisp hits; two autos are the old crunch', () => {
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  const { audio, plays } = fakeAudio();
  audio.samples['metal-hits'] = {};
  const of = ([t0]) => Object.entries(METAL_HITS).find(([, list]) => list.some(([s]) => s === t0))?.[0];
  for (const kind of ['pole', 'barricade', 'sheet', 'frame']) {
    plays.length = 0;
    audio.ctx.currentTime += 5;
    audio.impact(kind, 3);
    assert.equal(of(plays[0]), kind + '-soft');
    audio.ctx.currentTime += 5;
    audio.impact(kind, 12);
    assert.equal(of(plays[1]), kind + '-hard');
  }
  plays.length = 0;
  audio.ctx.currentTime += 5;
  audio.smash('pole', 12);
  assert.equal(of(plays[0]), 'pole-break');
  // (a concrete pier: its own sound, and the auto's tin body on top, crisp too)
  plays.length = 0;
  audio.ctx.currentTime += 5;
  audio.impact('concrete', 12);
  assert.equal(of(plays[1]), 'frame-hard');
  // tin on tin isn't a sample at all: the same crunch as before the recordings came
  plays.length = 0;
  let crunch = 0;
  audio.hit = () => crunch++;
  audio.impact('body', 8);
  assert.equal(crunch, 1);
  assert.equal(plays.length, 0);
});

test('window glass is the crisp set once it has arrived: a crack, a piece breaking out, the whole pane shattering', () => {
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  const { audio, plays } = fakeAudio();
  audio.samples.glass = {};
  const of = ([t0]) => Object.entries(GLASS).find(([, list]) => list.some(([s]) => s === t0))?.[0];
  for (const [kind, key] of [['crack', 'glass-soft'], ['break', 'glass-break'], ['shatter', 'glass-shatter']]) {
    plays.length = 0;
    audio.ctx.currentTime += 5;
    audio.glass(kind, 1);
    assert.equal(of(plays[0]), key, kind);
  }
  // a glass prop knocked, or giving way: crisp too
  plays.length = 0;
  audio.ctx.currentTime += 5;
  audio.impact('glass', 3);
  assert.equal(of(plays[0]), 'glass-soft');
  plays.length = 0;
  audio.ctx.currentTime += 5;
  audio.smash('glass', 12);
  assert.equal(of(plays[0]), 'glass-shatter');
  // the file at full bandwidth, every take inside it
  const wav = readFileSync(new URL('../../public/sfx/glass.wav', import.meta.url));
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(24), 44100);
  const end = wav.readUInt32LE(40) / (44100 * 2);
  for (const [key, list] of Object.entries(GLASS)) {
    assert.ok(list.length >= 2, key + ': a choice of takes');
    for (const [t0, len] of list) assert.ok(t0 >= 0 && len > 0.1 && t0 + len <= end + 1e-3, key);
  }
});

test('every recorded impact lies inside the sprite file, and every material has its sets', () => {
  const wav = readFileSync(new URL('../../public/sfx/impacts.wav', import.meta.url));
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  const rate = wav.readUInt32LE(24);
  const bytes = wav.readUInt32LE(40);
  const seconds = bytes / (rate * 2);
  for (const [key, list] of Object.entries(IMPACTS)) {
    assert.ok(list.length >= 2, key + ': a choice of takes');
    for (const [t0, len] of list) assert.ok(t0 >= 0 && len > 0.05 && t0 + len <= seconds + 1e-3, key);
  }
  for (const m of ['metal', 'concrete', 'wood', 'glass', 'plastic']) {
    for (const set of ['soft', 'break']) assert.ok(IMPACTS[`${m}-${set}`], `${m}-${set}`);
  }
  // the metal hits, at full bandwidth
  const crisp = readFileSync(new URL('../../public/sfx/metal-hits.wav', import.meta.url));
  assert.equal(crisp.toString('ascii', 0, 4), 'RIFF');
  assert.equal(crisp.readUInt32LE(24), 44100);
  const end = crisp.readUInt32LE(40) / (44100 * 2);
  for (const [key, list] of Object.entries(METAL_HITS)) {
    assert.ok(list.length >= 2, key + ': a choice of takes');
    for (const [t0, len] of list) assert.ok(t0 >= 0 && len > 0.05 && t0 + len <= end + 1e-3, key);
  }
  for (const m of ['pole', 'barricade', 'sheet', 'frame']) for (const set of ['soft', 'hard']) assert.ok(METAL_HITS[`${m}-${set}`], `${m}-${set}`);
});
