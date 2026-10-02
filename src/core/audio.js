import { Jukebox, credit } from './music.js';

const MASTER = 0.8;
// music bus levels; the menu was always the quieter mix, with no engines to sit under
const MUSIC_RACE = 1.0;
const MUSIC_MENU = 0.42;

/** The settings' volume steps run 0..VOL_STEPS; VOL_DEFAULT is the mix as designed. */
export const VOL_STEPS = 10;
export const VOL_DEFAULT = 8;
/** Square law: each step sounds about as big as the last. 10 is ~+4 dB, 1 is -36 dB. */
const volGain = (step) => (step / VOL_DEFAULT) ** 2;

/**
 * Procedural audio: auto-rickshaw engines, horn, nitro, impacts, UI sounds and
 * city ambience are all synthesised (no sample files). Only the music is
 * recorded: three CC BY songs, streamed and shuffled by the Jukebox.
 *
 * Browsers only let a page make sound after the visitor has interacted with
 * it, so the context is resumed on the very first click / tap / key press
 * anywhere (see unlock()). Creating an AudioContext is itself slow (100 ms,
 * and whole seconds while macOS wakes Bluetooth headphones), so it is never
 * created during loading: either the first gesture or the game's idle time
 * after loading (init()) does it.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.platformMuted = false;
    this.ready = false;
    this.onUnlock = null; // called once when sound is actually running
    this.onSong = null; // a new song started by itself (the last one ended)
    this.volume = { music: VOL_DEFAULT, sfx: VOL_DEFAULT }; // settings steps
    try {
      this.muted = localStorage.getItem('autorush.muted') === '1';
    } catch {
      /* storage unavailable */
    }
  }

  /** True once the context is running (i.e. sound can actually be heard). */
  /** No sound: the player's mute (M), or the platform's (CrazyGames settings). */
  get silent() {
    return this.muted || this.platformMuted;
  }

  /** The portal asks the game to be quiet (not remembered: it's their setting). */
  setPlatformMuted(m) {
    this.platformMuted = m;
    if (this.master) this.master.gain.setTargetAtTime(this.silent ? 0 : MASTER, this.ctx.currentTime, 0.05);
  }

  get live() {
    return this.ready && this.ctx.state === 'running';
  }

  /**
   * Switch sound on at the first user gesture (creating the context then if
   * the game has not yet). Cheap: safe to call before the game has loaded.
   */
  unlock() {
    const events = ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click'];
    const tryResume = () => {
      this.init();
      this.jukebox?.prime(); // iOS: the music element may only start inside a gesture
      if (!this.ctx || this.ctx.state === 'running') {
        for (const e of events) window.removeEventListener(e, tryResume, true);
      } else this.ctx.resume().catch(() => {});
    };
    for (const e of events) window.addEventListener(e, tryResume, true);
  }

  /** Pause all sound while the tab is hidden. */
  setHidden(hidden) {
    if (!this.ctx || !this._started) return;
    this.jukebox.hold(hidden);
    if (hidden) this.ctx.suspend().catch(() => {});
    else this.ctx.resume().catch(() => {});
  }

  /** First time the context runs: build the graph, fade in, tell the game. */
  _onRunning() {
    if (this._started || this.ctx.state !== 'running') return;
    this._started = true;
    this._build();
    this.master.gain.cancelScheduledValues(this.now);
    this.master.gain.setValueAtTime(0, this.now);
    this.master.gain.setTargetAtTime(this.silent ? 0 : MASTER, this.now, 0.15);
    this.onUnlock?.();
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.jukebox = new Jukebox(ctx);
    this.jukebox.onSong = (song) => this.onSong?.(credit(song));
    ctx.addEventListener('statechange', () => this._onRunning());
    queueMicrotask(() => this._onRunning());
  }

  /** The mixer, noise beds and engine voices (built once sound is allowed). */
  _build() {
    const ctx = this.ctx;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 4;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.comp).connect(ctx.destination);
    // everything heard in the world goes through one low-pass, wide open
    // except in a slow-motion crash (see slowMo); the cinematic hits skip it
    this.world = ctx.createGain();
    this.duck = ctx.createBiquadFilter();
    this.duck.type = 'lowpass';
    this.duck.frequency.value = ctx.sampleRate / 2;
    this.duck.Q.value = 0;
    this.world.connect(this.duck).connect(this.master);
    // the player's volume settings: music, and everything else
    this.musicVol = ctx.createGain();
    this.musicVol.connect(this.world);
    this.fxVol = ctx.createGain();
    this.fxVol.connect(this.world);
    this.cineVol = ctx.createGain();
    this.cineVol.connect(this.master);
    this.cine = ctx.createGain();
    this.cine.gain.value = 0.9;
    this.cine.connect(this.cineVol);
    this.warp = 1; // engine pitch in slow motion
    this.sfx = this._bus(0.9);
    this.engines = this._bus(0.55);
    this.music = this._bus(0, this.musicVol); // faded up by startMusic
    this.jukebox.out.connect(this.music);
    this.ambient = this._bus(0.35);
    for (const g of [this.musicVol, this.fxVol, this.cineVol]) g.gain.value = 0;
    this._applyVolume();

    // white noise for short percussive bursts, pink / brown for the
    // continuous beds (white noise loops read as hiss)
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    this.pinkBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    this.brownBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.noiseBuf.getChannelData(0);
    const pk = this.pinkBuf.getChannelData(0);
    const br = this.brownBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const x = Math.random() * 2 - 1;
      w[i] = x;
      // Paul Kellet's pink filter
      b0 = 0.99886 * b0 + x * 0.0555179;
      b1 = 0.99332 * b1 + x * 0.0750759;
      b2 = 0.969 * b2 + x * 0.153852;
      b3 = 0.8665 * b3 + x * 0.3104856;
      b4 = 0.55 * b4 + x * 0.5329522;
      b5 = -0.7616 * b5 - x * 0.016898;
      pk[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11;
      b6 = x * 0.115926;
      last = (last + 0.02 * x) / 1.02;
      br[i] = last * 3.5;
    }
    // loop seamlessly: crossfade the tail of the beds into their first
    // `fade` samples, and loop back to just after them (see _loopSource)
    const fade = Math.floor(ctx.sampleRate * 0.05);
    for (const d of [pk, br]) {
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        d[len - fade + i] = d[len - fade + i] * (1 - t) + d[i] * t;
      }
    }
    this.loopFrom = fade / ctx.sampleRate;

    this.player = new EngineVoice(this, 1.0, false);
    this.aiVoices = [new EngineVoice(this, 0.5, true), new EngineVoice(this, 0.5, true)];
    this.gear = 0;
    this.rpm = 0.1;

    // continuous layers (all start silent)
    this.nitroHiss = this._loopNoise('bandpass', 1800, 0.7, this.sfx, this.pinkBuf);
    this.scrapeNoise = this._loopNoise('bandpass', 3200, 2.5, this.sfx);
    this.cityHum = this._loopNoise('lowpass', 320, 0.6, this.ambient, this.brownBuf);
    this.windNoise = this._loopNoise('bandpass', 600, 0.6, this.sfx, this.pinkBuf);
    this.musicOn = false;
    this.ready = true;
  }

  _bus(v, out = this.fxVol) {
    const g = this.ctx.createGain();
    g.gain.value = v;
    g.connect(out);
    return g;
  }

  /** A looping noise source; the crossfaded beds wrap back past their fade-in. */
  _loopSource(buffer) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    if (buffer !== this.noiseBuf) {
      src.loopStart = this.loopFrom;
      src.loopEnd = buffer.duration;
    }
    return src;
  }

  _loopNoise(type, freq, q, bus, buffer = this.noiseBuf) {
    const ctx = this.ctx;
    const src = this._loopSource(buffer);
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(bus);
    src.start();
    return { src, filter: f, gain: g };
  }

  /** kind: 'music' | 'sfx'; step: 0..VOL_STEPS. Turning a volume up unmutes. */
  setVolume(kind, step) {
    this.volume[kind] = Math.max(0, Math.min(VOL_STEPS, Math.round(step)));
    if (this.muted && step > 0) this.setMuted(false);
    this._applyVolume();
  }

  _applyVolume() {
    if (!this.musicVol) return;
    const t = this.ctx.currentTime;
    this.musicVol.gain.setTargetAtTime(volGain(this.volume.music), t, 0.03);
    this.fxVol.gain.setTargetAtTime(volGain(this.volume.sfx), t, 0.03);
    this.cineVol.gain.setTargetAtTime(volGain(this.volume.sfx), t, 0.03);
  }

  setMuted(m) {
    this.muted = m;
    try {
      localStorage.setItem('autorush.muted', m ? '1' : '0');
    } catch {
      /* ignore */
    }
    if (this.master) this.master.gain.setTargetAtTime(this.silent ? 0 : MASTER, this.ctx.currentTime, 0.05);
  }

  get now() {
    return this.ctx.currentTime;
  }

  // ---------------------------------------------------------------- engine
  /** speed (m/s), throttle 0..1, nitro bool, revOnly = countdown revving */
  updatePlayer(dt, speed, throttle, nitro, revOnly = false) {
    if (!this.ready) return;
    const tops = [8, 15, 23, 32, 60];
    let g = this.gear;
    if (speed > tops[g] * 0.97 && g < tops.length - 1) g++;
    if (g > 0 && speed < tops[g - 1] * 0.72) g--;
    this.gear = g;
    const lo = g === 0 ? 0 : tops[g - 1] * 0.62;
    let target = Math.max(0.1, Math.min(1, (speed - lo) / (tops[g] - lo)));
    if (revOnly) target = throttle ? 0.55 + Math.sin(performance.now() * 0.02) * 0.05 : 0.1;
    if (!throttle && !revOnly) target *= 0.85;
    this.rpm += (target - this.rpm) * Math.min(1, dt * (throttle ? 7 : 3));
    this.player.set(this.rpm + (nitro ? 0.12 : 0), throttle || nitro ? 1 : 0.25, 1);
    // a soft air rush that only comes in at speed (a quiet pink-noise bed,
    // pitched up as the auto goes faster)
    const air = Math.max(0, (speed - 12) / 34);
    this.windNoise.gain.gain.setTargetAtTime(Math.min(0.07, air * air * 0.07), this.now, 0.25);
    this.windNoise.filter.frequency.setTargetAtTime(450 + speed * 14, this.now, 0.3);
  }

  updateAI(slot, rpm, load, volume, pan) {
    if (!this.ready) return;
    this.aiVoices[slot].set(rpm, load, volume, pan);
  }

  setNitro(on) {
    if (!this.ready) return;
    this.nitroHiss.gain.gain.setTargetAtTime(on ? 0.22 : 0, this.now, on ? 0.06 : 0.2);
  }

  setScrape(level) {
    if (!this.ready) return;
    this.scrapeNoise.gain.gain.setTargetAtTime(Math.min(0.5, level), this.now, 0.03);
  }

  silenceEngines() {
    if (!this.ready) return;
    this.player.set(0.1, 0, 0);
    for (const v of this.aiVoices) v.set(0.1, 0, 0, 0);
    this.setNitro(false);
    this.setScrape(0);
    this.windNoise.gain.gain.setTargetAtTime(0, this.now, 0.1);
  }

  // --------------------------------------------------------------- one-shots
  _tone(freq, type, t0, dur, vol, bus = this.sfx, freqEnd = null) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    o.connect(g).connect(bus);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
    return { o, g };
  }

  _noiseBurst(t0, dur, vol, type, freq, q = 1, bus = this.sfx) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    src.connect(f).connect(g).connect(bus);
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.05);
    return { src, f, g };
  }

  /** The classic nasal two-tone auto horn: "paa-paa!" */
  horn(volume = 1, pan = 0, pitch = 1) {
    if (!this.live) return;
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0.28 * volume;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1400 * pitch;
    bp.Q.value = 1.2;
    bp.connect(out).connect(p).connect(this.sfx);
    const t = this.now;
    for (const [start, dur] of [[0, 0.16], [0.24, 0.2]]) {
      for (const f of [440 * pitch, 556 * pitch]) {
        const o = ctx.createOscillator();
        o.type = 'square';
        o.frequency.value = f;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t + start);
        g.gain.linearRampToValueAtTime(0.5, t + start + 0.015);
        g.gain.setValueAtTime(0.5, t + start + dur - 0.03);
        g.gain.linearRampToValueAtTime(0, t + start + dur);
        o.connect(g).connect(bp);
        o.start(t + start);
        o.stop(t + start + dur + 0.02);
      }
    }
  }

  nitroBurst() {
    if (!this.live) return;
    const t = this.now;
    const n = this._noiseBurst(t, 0.7, 0.5, 'bandpass', 500, 1.5);
    n.f.frequency.exponentialRampToValueAtTime(4000, t + 0.5);
    this._tone(90, 'sine', t, 0.5, 0.5, this.sfx, 45);
  }

  pickup() {
    if (!this.live) return;
    const t = this.now;
    [880, 1175, 1568, 2093].forEach((f, i) => this._tone(f, 'triangle', t + i * 0.055, 0.22, 0.22));
  }

  hit(strength = 5) {
    if (!this.live) return;
    const t = this.now;
    const v = Math.min(1, strength / 12);
    this._noiseBurst(t, 0.25, 0.6 * v + 0.1, 'lowpass', 900, 0.7);
    this._tone(110, 'sine', t, 0.3, 0.6 * v + 0.1, this.sfx, 50);
    this._noiseBurst(t, 0.12, 0.25 * v, 'highpass', 3500, 0.7);
  }

  beep(go = false) {
    if (!this.live) return;
    const t = this.now;
    this._tone(go ? 1320 : 660, 'square', t, go ? 0.6 : 0.18, 0.18);
    this._tone(go ? 1320 : 660, 'sine', t, go ? 0.6 : 0.18, 0.2);
  }

  lap() {
    if (!this.live) return;
    const t = this.now;
    [784, 1047].forEach((f, i) => this._tone(f, 'triangle', t + i * 0.12, 0.35, 0.25));
  }

  fanfare(win) {
    if (!this.live) return;
    const t = this.now;
    const notes = win ? [523, 659, 784, 1047, 784, 1047] : [523, 622, 784, 698];
    notes.forEach((f, i) => {
      this._tone(f, 'square', t + i * 0.13, 0.3, 0.12);
      this._tone(f / 2, 'triangle', t + i * 0.13, 0.3, 0.18);
    });
  }

  click() {
    if (!this.live) return;
    this._tone(1200, 'triangle', this.now, 0.06, 0.12);
  }

  // ---------------------------------------------------------------- rewards
  /** Points earned mid-race: a bright "ting-ting", with a third note for big ones. */
  reward(big = false) {
    if (!this.live) return;
    const t = this.now;
    const f = big ? 1320 : 1175;
    this._tone(f, 'triangle', t, 0.12, 0.13);
    this._tone(f * 1.5, 'triangle', t + 0.07, 0.22, 0.13);
    if (big) this._tone(f * 2, 'sine', t + 0.14, 0.32, 0.1);
  }

  /** A shower of coins (daily bonus, points landing in the wallet). */
  coins(n = 7) {
    if (!this.live) return;
    const t = this.now;
    for (let i = 0; i < n; i++) {
      const at = t + i * 0.055 + Math.random() * 0.02;
      const f = 1900 + Math.random() * 900;
      this._tone(f, 'triangle', at, 0.09, 0.08);
      this._tone(f * 1.34, 'sine', at + 0.03, 0.14, 0.06);
    }
  }

  /** One tick of a number counting up. */
  tick() {
    if (!this.live) return;
    this._tone(2400, 'square', this.now, 0.025, 0.035);
  }

  /** Bought an upgrade: a wrench clank, a rising rev and a bright arpeggio. */
  upgrade() {
    if (!this.live) return;
    const t = this.now;
    this._noiseBurst(t, 0.08, 0.35, 'bandpass', 3200, 3);
    this._tone(180, 'sawtooth', t + 0.04, 0.4, 0.1, this.sfx, 720);
    const n = this._noiseBurst(t + 0.05, 0.45, 0.18, 'bandpass', 600, 1.2);
    n.f.frequency.exponentialRampToValueAtTime(3500, t + 0.45);
    [523, 659, 784, 1047, 1319].forEach((f, i) => this._tone(f, 'triangle', t + 0.2 + i * 0.065, 0.3, 0.16));
  }

  /**
   * A new auto in the garage: a short fanfare with sparkle on top. (Not
   * called unlock(): that name is the first-gesture sound switch above, and a
   * second method of the same name silently replaced it.)
   */
  unlockFanfare() {
    if (!this.live) return;
    const t = this.now;
    [392, 523, 659, 784, 1047].forEach((f, i) => {
      this._tone(f, 'square', t + i * 0.09, 0.28, 0.09);
      this._tone(f / 2, 'triangle', t + i * 0.09, 0.3, 0.16);
    });
    for (let i = 0; i < 6; i++) this._tone(2600 + Math.random() * 1800, 'sine', t + 0.45 + i * 0.05, 0.2, 0.05);
  }

  /** Not enough points. */
  denied() {
    if (!this.live) return;
    const t = this.now;
    this._tone(170, 'square', t, 0.1, 0.1);
    this._tone(125, 'square', t + 0.12, 0.18, 0.1);
  }

  /** A pop-up appearing. */
  popup() {
    if (!this.live) return;
    const t = this.now;
    this._tone(420, 'sine', t, 0.18, 0.22, this.sfx, 900);
    this._tone(900, 'triangle', t + 0.12, 0.25, 0.12);
    this._tone(1350, 'triangle', t + 0.2, 0.3, 0.08);
  }

  /**
   * Called every frame: city hum and rain patter. Horns only ever come from
   * autos that actually honk (Game spatialises them), never from a timer.
   */
  ambience(dt, active) {
    if (!this.live) return;
    this.cityHum.gain.gain.setTargetAtTime(active ? 0.22 : 0.14, this.now, 1.2);
    if (this.rainLevel > 0.05 && Math.random() < dt * 26 * this.rainLevel) {
      this._tone(2600 + Math.random() * 2600, 'sine', this.now + Math.random() * 0.02, 0.018, 0.012 * this.rainLevel, this.ambient);
    }
  }

  // ------------------------------------------------------------------ music
  /**
   * 'menu': a random song, kept going while the player moves between the
   * menu and the garage. 'race': a fresh random song for every race, or with
   * reshuffle = false the same one carrying on (after a pause). Either way the
   * next song follows when one ends. Returns the credit for "now playing".
   */
  startMusic(mode = 'race', reshuffle = true) {
    if (!this.ready) return null;
    const jb = this.jukebox;
    const fresh = mode === 'race' ? reshuffle || !jb.song : !(this.musicOn && this.musicMode === mode);
    this.musicOn = true;
    this.musicMode = mode;
    this.music.gain.setTargetAtTime(mode === 'menu' ? MUSIC_MENU : MUSIC_RACE, this.now, 0.3);
    jb.play(fresh ? jb.pick() : undefined);
    return credit(jb.song);
  }

  stopMusic() {
    this.musicOn = false;
    this.jukebox?.stop();
  }

  /** "Cyberpunk — Alex Productions": the song playing, or paused, or last heard. */
  get songCredit() {
    return credit(this.jukebox?.song);
  }

  // ---------------------------------------------------------------- crashes
  /**
   * An auto flipped by a hit: a crunch of panels, a metal clank, glass and a
   * low boom. strength ~ closing speed (m/s); vol/pan place it in the world.
   */
  crash(strength = 10, vol = 1, pan = 0) {
    if (!this.live || vol < 0.02) return;
    const t = this.now;
    const k = Math.min(1, strength / 14) * vol;
    const out = this._panned(pan, this.sfx);
    this._noiseBurst(t, 0.5, 0.9 * k + 0.15 * vol, 'lowpass', 1300, 0.8, out);
    this._noiseBurst(t + 0.01, 0.22, 0.5 * k, 'bandpass', 2400, 1.4, out);
    this._tone(95, 'sine', t, 0.7, 0.9 * k, out, 38);
    // clank: a few inharmonic metal partials
    for (const [f, d] of [[187, 0.5], [311, 0.42], [523, 0.35], [847, 0.28], [1290, 0.2]]) this._tone(f * (0.95 + Math.random() * 0.1), 'triangle', t + 0.005, d, 0.16 * k, out);
    this._glass(t + 0.03, 0.55 * k, out);
  }

  /** The tumbling wreck landing again (smaller crunch, no glass). */
  thud(strength = 5, vol = 1, pan = 0) {
    if (!this.live || vol < 0.03) return;
    const t = this.now;
    const k = Math.min(1, strength / 9) * vol;
    const out = this._panned(pan, this.sfx);
    this._noiseBurst(t, 0.3, 0.55 * k, 'lowpass', 700, 0.8, out);
    this._tone(70, 'sine', t, 0.35, 0.6 * k, out, 40);
    this._tone(260 + Math.random() * 120, 'triangle', t, 0.18, 0.08 * k, out);
  }

  _glass(t0, vol, bus) {
    for (let i = 0; i < 14; i++) {
      const at = t0 + Math.random() * 0.45 * (i / 14);
      this._tone(2800 + Math.random() * 4200, 'sine', at, 0.06 + Math.random() * 0.12, vol * (0.06 + Math.random() * 0.08), bus);
    }
    this._noiseBurst(t0, 0.35, vol * 0.35, 'highpass', 5200, 0.7, bus);
  }

  _panned(pan, bus) {
    if (!pan) return bus;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(bus);
    return p;
  }

  /** A big hall reverb for the slow-motion hits (built the first time). */
  _verb() {
    if (this.verbIn) return this.verbIn;
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * 2.6);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    this.verbIn = ctx.createGain();
    this.verbIn.gain.value = 0.6;
    this.verbIn.connect(conv).connect(this.cine);
    return this.verbIn;
  }

  /** The first big crash of a race: a cinematic "braam" and sub drop. */
  cineHit() {
    if (!this.live) return;
    const ctx = this.ctx;
    const t = this.now;
    const verb = this._verb();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2400, t);
    lp.frequency.exponentialRampToValueAtTime(220, t + 2.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.8);
    lp.connect(g);
    g.connect(this.cine);
    g.connect(verb);
    for (const f of [55, 55.6, 82.4, 110.3, 164.8]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.94, t + 2.6);
      o.connect(lp);
      o.start(t);
      o.stop(t + 2.9);
    }
    this._tone(62, 'sine', t, 1.8, 0.9, this.cine, 26);
    this._noiseBurst(t, 1.2, 0.35, 'lowpass', 500, 0.7, verb);
    this._glass(t + 0.05, 0.5, verb);
  }

  /** "Dhak… dhak": a slowed heartbeat under the slow motion. */
  heartbeat() {
    if (!this.live) return;
    const t = this.now;
    this._tone(58, 'sine', t, 0.28, 0.55, this.cine, 34);
    this._tone(52, 'sine', t + 0.24, 0.32, 0.4, this.cine, 30);
  }

  /** Time snapping back to normal speed. */
  whoosh() {
    if (!this.live) return;
    const ctx = this.ctx;
    const t = this.now;
    const src = ctx.createBufferSource();
    src.buffer = this.pinkBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.6;
    f.frequency.setValueAtTime(260, t);
    f.frequency.exponentialRampToValueAtTime(3800, t + 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.9, t + 0.55);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
    src.connect(f).connect(g).connect(this.cine);
    src.start(t, Math.random());
    src.stop(t + 1);
  }

  /**
   * Slow motion: muffle the world (music, engines, ambience) and pitch the
   * engines down; amount 0 = normal, 1 = full slow motion.
   */
  slowMo(amount) {
    const was = this.slow ?? 0;
    if (!this.ready || amount === was || (amount > 0 && amount < 1 && Math.abs(amount - was) < 0.01)) return;
    this.slow = amount;
    const t = this.now;
    const ny = this.ctx.sampleRate / 2;
    const f = amount > 0.001 ? Math.min(ny, 650 * Math.pow(ny / 650, 1 - amount)) : ny;
    this.duck.frequency.setTargetAtTime(f, t, 0.05);
    this.world.gain.setTargetAtTime(1 - amount * 0.35, t, 0.05);
    this.warp = 1 - amount * 0.45;
  }

  // ------------------------------------------------------------ weather
  /** Rain on the road and canopy: a soft pink-noise bed plus droplet ticks. */
  setRain(level) {
    if (!this.ready) return;
    if (!this.rainBed) {
      this.rainBed = this._loopNoise('bandpass', 2200, 0.4, this.ambient, this.pinkBuf);
      this.rainLow = this._loopNoise('lowpass', 420, 0.5, this.ambient, this.brownBuf);
    }
    this.rainLevel = level;
    this.rainBed.gain.gain.setTargetAtTime(level * 0.3, this.now, 0.4);
    this.rainLow.gain.gain.setTargetAtTime(level * 0.4, this.now, 0.4);
  }

  /** Thunder: a crack, then a long low rumble. */
  thunder(delay = 1, strength = 1) {
    if (!this.live) return;
    const t = this.now + delay;
    this._noiseBurst(t, 0.35, 0.35 * strength, 'lowpass', 2600, 0.6, this.ambient);
    const src = this._loopSource(this.brownBuf);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 160;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(1.6 * strength, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.4 * strength, t + 1.2);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 4.5);
    src.connect(f).connect(g).connect(this.ambient);
    src.start(t, Math.random());
    src.stop(t + 4.6);
  }
}

/** One synthesized single-cylinder auto engine. */
class EngineVoice {
  constructor(audio, vol, panned) {
    const ctx = audio.ctx;
    this.ctx = ctx;
    this.audio = audio;
    this.baseVol = vol;
    this.osc = ctx.createOscillator();
    this.osc.type = 'sawtooth';
    this.osc2 = ctx.createOscillator();
    this.osc2.type = 'square';
    this.sub = ctx.createOscillator();
    this.sub.type = 'sine';
    const mix = ctx.createGain();
    mix.gain.value = 0.5;
    const g2 = ctx.createGain();
    g2.gain.value = 0.35;
    const gs = ctx.createGain();
    gs.gain.value = 0.6;
    this.osc.connect(mix);
    this.osc2.connect(g2).connect(mix);
    this.sub.connect(gs).connect(mix);
    // soft clipping for grit
    this.shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 2.5);
    }
    this.shaper.curve = curve;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = 3;
    // "putt-putt": amplitude modulation at half the firing rate
    this.am = ctx.createGain();
    this.am.gain.value = 0.6;
    this.lfo = ctx.createOscillator();
    this.lfo.type = 'square';
    this.lfoDepth = ctx.createGain();
    this.lfoDepth.gain.value = 0.4;
    this.lfo.connect(this.lfoDepth).connect(this.am.gain);
    // mechanical rattle, shaped by the same low-pass as the exhaust note so
    // it never turns into a separate hiss
    const noise = audio._loopSource(audio.pinkBuf);
    this.noiseF = ctx.createBiquadFilter();
    this.noiseF.type = 'bandpass';
    this.noiseF.frequency.value = 900;
    this.noiseF.Q.value = 1.2;
    this.noiseG = ctx.createGain();
    this.noiseG.gain.value = 0;
    noise.connect(this.noiseF).connect(this.noiseG).connect(this.filter);
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    mix.connect(this.shaper).connect(this.filter).connect(this.am).connect(this.out);
    if (panned) {
      this.pan = ctx.createStereoPanner();
      this.out.connect(this.pan).connect(audio.engines);
    } else this.out.connect(audio.engines);
    const t = ctx.currentTime;
    for (const o of [this.osc, this.osc2, this.sub, this.lfo]) o.start(t);
    noise.start(t);
  }

  set(rpm, load, volume = 1, pan = 0) {
    const t = this.ctx.currentTime;
    const f = (24 + rpm * 70) * this.audio.warp;
    this.osc.frequency.setTargetAtTime(f, t, 0.03);
    this.osc2.frequency.setTargetAtTime(f * 1.5, t, 0.03);
    this.sub.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    this.lfo.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    this.filter.frequency.setTargetAtTime(260 + rpm * 1500 + load * 500, t, 0.05);
    this.noiseG.gain.setTargetAtTime(0.03 + rpm * 0.1 * load, t, 0.05);
    this.out.gain.setTargetAtTime(this.baseVol * volume * (0.3 + 0.7 * load) * 0.5, t, 0.06);
    if (this.pan) this.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.05);
  }
}
