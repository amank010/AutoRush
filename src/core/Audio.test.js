import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AudioEngine, IMPACTS, METAL_HITS, GLASS, MAX_IMPACTS, THUNDER, wrapLoop } from './audio.js';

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

/** A fake context with oscillators and filters too: which tones were made, and every recorded take played. */
function fullAudio() {
  const plays = [];
  const tones = [];
  const param = (v = 0) => ({ value: v, setValueAtTime(x) { this.value = x; return this; }, linearRampToValueAtTime() { return this; }, exponentialRampToValueAtTime() { return this; }, setTargetAtTime() { return this; }, cancelScheduledValues() { return this; } });
  const node = () => ({ gain: param(1), pan: param(0), frequency: param(0), Q: param(1), connect: (n) => n || node(), start() {}, stop() {} });
  const ctx = {
    state: 'running',
    currentTime: 1,
    sampleRate: 44100,
    createGain: node,
    createStereoPanner: node,
    createBiquadFilter: node,
    createConvolver: node,
    createBuffer: (ch, len) => ({ getChannelData: () => new Float32Array(len) }),
    createOscillator: () => {
      const o = node();
      tones.push(o);
      return o;
    },
    createBufferSource: () => ({ ...node(), playbackRate: param(1), start: (t, t0, len) => plays.push([t0, len]) }),
  };
  const audio = new AudioEngine();
  Object.assign(audio, { ctx, ready: true, warp: 1, sfx: node(), spaceIn: node(), cine: node(), music: node(), noiseBuf: {}, pinkBuf: {}, samples: { impacts: {}, glass: {} } });
  return { audio, plays, tones };
}

test('an auto’s rear window going: one of the two fullest shatters, with a body under it; a crash flipping an auto, no glass', () => {
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  const { audio, plays, tones } = fullAudio();
  const isGlass = ([t0, len]) => Object.values(GLASS).some((list) => list.some(([s, l]) => s === t0 && l === len));
  audio.glass('window', 1);
  const take = plays.find(isGlass);
  assert.ok(GLASS['glass-window'].some(([s, l]) => s === take[0] && l === take[1]), 'a window take');
  assert.ok(GLASS['glass-window'].length === 2 && GLASS['glass-window'].every(([s]) => GLASS['glass-shatter'].some(([t]) => t === s)));
  assert.ok(tones.some((o) => o.frequency.value > 90 && o.frequency.value < 160), 'the knock of the pane going');
  plays.length = 0;
  audio.ctx.currentTime += 5;
  audio.crash(14, 1, 0);
  assert.equal(plays.filter(isGlass).length, 0, 'no window heard in a crash');
});

test('a landing off a real height booms deep and long; a hop does not', () => {
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  const deep = (k) => {
    const { audio, tones } = fullAudio();
    audio.land(k);
    return tones.filter((o) => o.frequency.value < 53.6).length; // (the ordinary thump is 54-66 Hz; the boom 47-53)
  };
  assert.equal(deep(0.25), 0, 'a hop');
  assert.ok(deep(1) > 0, 'off a flyover’s deck');
});

test('the new sounds go off without a hitch: backfires, nitro’s hiss and hit, a pass, a take-off, the finish', () => {
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  const { audio, tones } = fullAudio();
  audio.samples['nitro-loop'] = {};
  audio.backfire(1, 0.8, -0.3);
  audio.nitroHiss(0.2);
  audio.nitroKick(1, 0);
  audio.nitroBurst();
  audio.passBy(0.7, 0.5);
  audio.takeoff(0.6);
  audio.finishBoom();
  audio.musicDown();
  assert.ok(tones.length > 8);
  // too far off to hear: nothing made
  const { audio: far, tones: none } = fullAudio();
  far.backfire(1, 0.01);
  far.nitroKick(0.01);
  assert.equal(none.length, 0);
});

test('the recorded rain loops without a seam, whatever silence the decoder left at its ends', () => {
  const rate = 1000;
  const n = 6000;
  const chans = [new Float32Array(n), new Float32Array(n)];
  // (40 samples of codec priming at the start, 30 of padding at the end, noise between)
  for (const d of chans) for (let i = 40; i < n - 30; i++) d[i] = Math.sin(i * 0.37) * 0.5 + Math.sin(i * 0.011) * 0.3;
  const orig = chans.map((d) => d.slice());
  const { from, to } = wrapLoop({ numberOfChannels: 2, length: n, sampleRate: rate, getChannelData: (c) => chans[c] }, 1.5);
  assert.equal(from, 40);
  assert.equal(to, n - 30 - 1500);
  for (let c = 0; c < 2; c++) {
    const d = chans[c];
    // wrapping from to-1 back to from carries straight on from the original tail...
    assert.ok(Math.abs(d[from] - orig[c][to]) < 0.01);
    // ...and by the crossfade's end it's the start as it was
    assert.ok(Math.abs(d[from + 1499] - orig[c][from + 1499]) < 0.02);
    assert.equal(d[to - 1], orig[c][to - 1]);
  }
});

test('thunder: a recorded roll, a different one each time; a slow-motion shot’s a sharp one, slowed, on its own bus, a boom under it', () => {
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  const { audio, plays, tones } = fullAudio();
  Object.assign(audio, { ambient: audio.sfx, brownBuf: { duration: 2 }, loopFrom: 0.05 });
  audio.thunder(0.5, 1);
  assert.ok(plays.length === 2 && tones.length === 0, 'no recording yet: the synthesised crack and rumble');
  tones.length = 0;
  plays.length = 0;
  audio.samples.thunder = {};
  const takes = [];
  for (let i = 0; i < 8; i++) {
    audio.thunder(0.5, 0.8, { pan: 0.4 });
    takes.push(THUNDER.findIndex(([s]) => s === plays.at(-1)[0]));
  }
  assert.ok(takes.every((k) => k >= 0), 'a roll from the sprite');
  assert.ok(takes.every((k, i) => !i || k !== takes[i - 1]), 'never the same twice running');
  assert.equal(tones.length, 0);
  audio.thunder(0.03, 1, { slow: true });
  const k = THUNDER.findIndex(([s]) => s === plays.at(-1)[0]);
  assert.ok(k === 1 || k === 4, 'a sharp one');
  assert.ok(tones.length === 1 && tones[0].frequency.value === 62, 'the boom');
});
