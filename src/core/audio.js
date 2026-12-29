import { Jukebox, credit } from './music.js';

const MASTER = 0.8;
// music bus levels; the menu was always the quieter mix, with no engines to sit under
const MUSIC_RACE = 1.0;
const MUSIC_MENU = 0.42;

/** The settings' volume steps run 0..VOL_STEPS; VOL_DEFAULT is the mix as designed. */
export const VOL_STEPS = 10;
const TALK_DUCK = 0.55; // the world's level while a friend talks in voice chat
export const VOL_DEFAULT = 8;
/** Square law: each step sounds about as big as the last. 10 is ~+4 dB, 1 is -36 dB. */
const volGain = (step) => (step / VOL_DEFAULT) ** 2;

/**
 * Recorded impacts, all in one sprite (public/sfx/impacts.wav, see
 * CREDITS.txt): [start, length] in seconds of each variant, by material
 * and how hard: soft knocks, hard hits, something giving way (break) and
 * a knocked-down post landing (fall).
 */
export const IMPACTS = {
  'metal-soft': [[0,  0.3498],  [0.3898,  0.2489],  [0.6787,  0.2329]],
  'metal-hard': [[0.9516,  0.1648],  [1.1563,  0.3564],  [1.5527,  0.1144],  [1.7071,  0.204]],
  'metal-break': [[1.9512,  0.4899],  [2.4811,  0.2977],  [2.8188,  0.284]],
  'metal-fall': [[3.1428,  0.2317],  [3.4146,  0.2649],  [3.7195,  0.3231]],
  'concrete-soft': [[4.0825,  0.2971],  [4.4196,  0.2882],  [4.7478,  0.3576]],
  'concrete-hard': [[5.1454,  0.55],  [5.7355,  0.4958],  [6.2712,  0.4288]],
  'concrete-break': [[6.74,  0.5231],  [7.3031,  0.4381]],
  'wood-soft': [[7.7812,  0.1602],  [7.9815,  0.3298],  [8.3512,  0.3298]],
  'wood-hard': [[8.721,  0.3102],  [9.0712,  0.3102],  [9.4214,  0.3102]],
  'wood-break': [[9.7715,  0.1554],  [9.9669,  0.2842],  [10.2912,  0.2428]],
  'glass-soft': [[10.574,  0.2075],  [10.8215,  0.45],  [11.3115,  0.2383]],
  'glass-break': [[11.5898,  0.5212],  [12.1511,  0.6238],  [12.8149,  0.6166],  [13.4715,  0.766]],
  'plastic-soft': [[14.2775,  0.1379],  [14.4553,  0.1146],  [14.6099,  0.1379]],
  'plastic-hard': [[14.7878,  0.45],  [15.2778,  0.45],  [15.7678,  0.45]],
  'plastic-break': [[16.2579,  0.4068],  [16.7046,  0.393]],
};
/**
 * Crisp metal hits, at full bandwidth (public/sfx/metal-hits.wav): each kind
 * of steel beside the road its own sound. pole: a lamp post, a signal or a
 * gantry leg, a hard strike and the steel ringing on; barricade: hollow pipe
 * and mesh, a clatter that rattles after it; sheet: a road sign's ping, a
 * hoarding's wobble; frame: a rack or a bus stop's frame, a short dry clank.
 */
export const METAL_HITS = {
  'pole-soft': [[0, 0.2444],  [0.2744, 0.1223],  [0.4267, 0.1107]],
  'pole-hard': [[0.5675, 0.75],  [1.3475, 0.75],  [2.1275, 0.4623]],
  'pole-break': [[2.6198, 0.4987],  [3.1485, 0.3149]],
  'barricade-soft': [[3.4933, 0.45],  [3.9733, 0.45],  [4.4533, 0.4037]],
  'barricade-hard': [[4.8871, 0.6398],  [5.5568, 0.6325],  [6.2193, 0.6122]],
  'sheet-soft': [[6.8615, 0.4],  [7.2915, 0.4],  [7.7215, 0.4],  [8.1515, 0.4]],
  'sheet-hard': [[8.5815, 0.55],  [9.1615, 0.55],  [9.7415, 0.503],  [10.2746, 0.55]],
  'sheet-break': [[10.8546, 0.3637],  [11.2482, 0.5572]],
  'frame-soft': [[11.8354, 0.2854],  [12.1508, 0.2489],  [12.4298, 0.2315],  [12.6913, 0.35]],
  'frame-hard': [[13.0713, 0.2041],  [13.3053, 0.131],  [13.4663, 0.2511],  [13.7474, 0.1066]],
};
/**
 * Window glass, crisp, at full bandwidth (public/sfx/glass.wav, see CREDITS.txt; the user,
 * 2026-12-06: "crisp and good like the other sfx"; the old glass knock was a dull 22 kHz
 * thud). soft: a round or a knock cracking a pane; break: a piece of it breaking out;
 * shatter: the whole window going, its pieces raining onto the road after it. Until the
 * file has arrived, impacts.wav's glass stands in (_sprite).
 */
export const GLASS = {
  'glass-soft': [[0, 0.1619],  [0.2119, 0.2245],  [0.4864, 0.26]],
  'glass-break': [[0.7964, 0.3404],  [1.1868, 0.3884],  [1.6251, 0.4666]],
  'glass-shatter': [[2.1417, 1.0315],  [3.2232, 0.6987],  [3.9719, 0.6067]],
  // (an auto's own rear window going: the two fullest takes, falling glass after each)
  'glass-window': [[2.1417, 1.0315],  [3.9719, 0.6067]],
};
/** glass(kind): how loud each kind plays (x the hearer's vol). */
const GLASS_GAIN = { crack: 0.5, break: 0.62, shatter: 0.78, window: 0.85 };
const LAND_DEEP = 0.4; // land(strength) past which the deep boom comes in (strength 1: ~6 m/s into the road)
export const MAX_IMPACTS = 10; // voices at once (a run through a row of chevrons)
/**
 * Gunfire, recorded (public/sfx/guns.wav, see CREDITS.txt): [start, length]
 * of each take. mg: the mounted guns, near; mgFar: the same heard from down
 * the road; police: the police units' guns; rifle, gunner (the officer's,
 * further off), shotgun, shotgunFar; boom: a grenade or rocket going off.
 */
export const GUNS = {
  mg: [[0.0, 0.34], [0.38, 0.34], [0.76, 0.34], [1.14, 0.34], [1.52, 0.34]],
  mgFar: [[1.9, 0.42], [2.36, 0.42], [2.82, 0.42], [3.28, 0.42], [3.74, 0.42]],
  police: [[4.2, 0.34], [4.58, 0.34], [4.96, 0.34]],
  rifle: [[5.34, 0.5], [5.88, 0.5]],
  gunner: [[6.42, 0.5], [6.96, 0.5]],
  shotgun: [[7.5, 0.75], [8.29, 0.75]],
  shotgunFar: [[9.08, 0.75], [9.87, 0.75]],
  boom: [[10.66, 2.6]],
};
const MAX_GUNS = 9; // gunshots sounding at once (the quietest wait)

/**
 * The Doomsday event's recorded sounds (public/sfx/doom.wav, see CREDITS.txt; fetched when the
 * fight starts): [start, length]. bolt: a Hex Bolt hitting (an electric hit, a blast under it, a
 * thump on the strike); tele: crossing a portal, a swell; blink: a rift ring opening, he goes
 * through; gate: a portal opening across the road, a rumble.
 */
export const DOOM = { bolt: [0, 1.5], tele: [1.58, 1.7439], blink: [3.4039, 0.4471], gate: [3.931, 2.6] };

/**
 * The weather, recorded (the user's RainSFX.mp3, 2026-12-10, see sfx/CREDITS.txt): rain-loop.m4a,
 * three thunder-free stretches of it joined into one loop; thunder.m4a, five of its thunder rolls
 * (the hiss of the rain under them turned down: the loop has it), [start, length] in seconds.
 * 1: a sharp clap, 4: a close crack (a slow-motion shot's), 3: a long heavy roll.
 */
export const THUNDER = [[0.35, 11.3], [12.0, 6.2], [18.55, 7.0], [25.9, 12.3], [38.55, 5.2]];
const RAIN_GAIN = 0.75; // the recording as loud as the synthesised bed it replaced (K-weighted, +0.5 dB)
const RAIN_WRAP = 1.5; // s of its end crossfaded into its start once decoded (no codec padding can open a gap)
const THUNDER_GAIN = 0.85; // a full-strength roll about as loud as the old synthesised one at its peak
/** Recorded sounds fetched as soon as sound is allowed: drifts, nitro, coins, crashes. */
const FIRST_SAMPLES = ['tyre-loop', 'nitro-loop', 'coins', 'coins-big', 'impacts'];
/** And these at a race's green light (AudioEngine.loadMore): gunfire, metal, glass. */
const LATER_SAMPLES = ['metal-hits', 'guns', 'glass'];

/**
 * Auto-rickshaw engines, horn and city ambience are synthesised. Recorded
 * tyre, nitro, coin and impact effects augment them (public/sfx/CREDITS.txt):
 * every knock sounds like what was hit (metal, concrete, wood, glass,
 * plastic, another auto's body), louder and heavier the harder it was.
 * Creative Commons songs are streamed by the Jukebox: a round of race songs
 * (the newest first), and one looped song outside races.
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
    // friends talking in voice chat: the world dips under their voices (talkDuck)
    this.talkGain = ctx.createGain();
    this.world.connect(this.duck).connect(this.talkGain).connect(this.master);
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

    // a little street around the one-shots (facades a few metres away), so
    // a knock or a coin sounds like it happened somewhere
    this._space();

    // continuous layers (all start silent)
    this.scrape = this._scrapeVoice();
    // recorded sounds: the drift squeal, the nitro flame, coins (see _loadSamples)
    this._loadSamples();
    // in an underpass the engines boom off the walls (see setTunnel)
    this.tunnelSend = ctx.createGain();
    this.tunnelSend.gain.value = 0;
    this.engines.connect(this.tunnelSend).connect(this.spaceIn);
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
  setVolume(kind, step, { unmute = true } = {}) {
    this.volume[kind] = Math.max(0, Math.min(VOL_STEPS, Math.round(step)));
    if (unmute && this.muted && step > 0) this.setMuted(false);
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
  /**
   * speed (m/s), throttle 0..1, nitro bool, revOnly = countdown revving,
   * airborne: off the ground (a jump), the wheels spin free and the engine
   * revs out on the throttle, bogging back down as the tyres bite again;
   * engine: which one it has (ENGINES)
   */
  updatePlayer(dt, speed, throttle, nitro, revOnly = false, airborne = false, engine = 'single') {
    if (!this.ready) return;
    this.player.as(engine);
    // (a gear more for nitro's top end)
    const tops = [8, 15, 23, 32, 50, 82];
    let g = this.gear;
    if (speed > tops[g] * 0.97 && g < tops.length - 1) g++;
    if (g > 0 && speed < tops[g - 1] * 0.72) g--;
    this.gear = g;
    const lo = g === 0 ? 0 : tops[g - 1] * 0.62;
    let target = Math.max(0.1, Math.min(1, (speed - lo) / (tops[g] - lo)));
    if (revOnly) target = throttle ? 0.55 + Math.sin(performance.now() * 0.02) * 0.05 : 0.1;
    else if (airborne && throttle) target = Math.max(target, 0.97);
    if (!throttle && !revOnly) target *= 0.85;
    this.rpm += (target - this.rpm) * Math.min(1, dt * (throttle ? 7 : 3));
    this.player.set(this.rpm + (nitro ? 0.12 : 0), throttle || nitro ? 1 : 0.25, 1);
    // a soft air rush that only comes in at speed (a quiet pink-noise bed,
    // pitched up as the auto goes faster)
    const air = Math.max(0, (speed - 12) / 34);
    // (louder towards the top speed, and with the roar of another's slipstream: 2026-12-06)
    this.windNoise.gain.gain.setTargetAtTime(Math.min(0.11, air * air * 0.085 + (this.draft || 0) * 0.04), this.now, 0.25);
    this.windNoise.filter.frequency.setTargetAtTime(450 + speed * 14, this.now, 0.3);
  }

  updateAI(slot, rpm, load, volume, pan, engine = 'single') {
    if (!this.ready) return;
    this.aiVoices[slot].as(engine);
    this.aiVoices[slot].set(rpm, load, volume, pan);
  }

  /** The nitro flame roaring while it burns (a recorded loop, opened up and faded in). */
  setNitro(on) {
    const f = this.flame;
    if (!this.ready || !f || f.on === on) return;
    f.on = on;
    const t = this.now;
    f.g.gain.setTargetAtTime(on ? 1.05 : 0, t, on ? 0.05 : 0.2);
    f.f.frequency.setTargetAtTime(on ? 7000 : 900, t, on ? 0.08 : 0.25);
  }

  /** Metal grinding along a wall: a bright rasp over a low grind, juddering. */
  _scrapeVoice() {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0;
    const am = ctx.createGain();
    am.gain.value = 0.65;
    const lfo = ctx.createOscillator();
    lfo.type = 'sawtooth';
    lfo.frequency.value = 19;
    const depth = ctx.createGain();
    depth.gain.value = 0.35;
    lfo.connect(depth).connect(am.gain);
    const hi = this._loopSource(this.noiseBuf);
    const fh = ctx.createBiquadFilter();
    fh.type = 'bandpass';
    fh.frequency.value = 3000;
    fh.Q.value = 2.2;
    const lo = this._loopSource(this.pinkBuf);
    const fl = ctx.createBiquadFilter();
    fl.type = 'bandpass';
    fl.frequency.value = 850;
    fl.Q.value = 1.4;
    const gl = ctx.createGain();
    gl.gain.value = 0.8;
    hi.connect(fh).connect(am);
    lo.connect(fl).connect(gl).connect(am);
    am.connect(out).connect(this.sfx);
    hi.start();
    lo.start();
    lfo.start();
    return { out, lfo };
  }

  /** 0..1: how far into an underpass the camera is (the engines echo off its walls). */
  setTunnel(k) {
    if (!this.ready || Math.abs(k - (this.tunnelK ?? 0)) < 0.01) return;
    this.tunnelK = k;
    this.tunnelSend.gain.setTargetAtTime(k * 1.4, this.now, 0.08);
  }

  setScrape(level) {
    if (!this.ready) return;
    const t = this.now;
    this.scrape.out.gain.setTargetAtTime(Math.min(0.5, level), t, 0.03);
    if (level > 0.01) this.scrape.lfo.frequency.setTargetAtTime(13 + level * 30 + Math.random() * 6, t, 0.08);
  }

  /**
   * The recorded sounds in public/sfx (see sfx/CREDITS.txt): the tyre
   * squeal loop for drifts, the nitro flame, coins for points and the crash
   * sprite, fetched once sound is allowed; gunfire, metal and glass
   * (LATER_SAMPLES) at a race's green light (loadMore).
   * Until they arrive (or if they can't) those sounds stay quiet or fall
   * back on the crash sprite.
   */
  _loadSamples() {
    this.samples = {};
    this.samplesReady = this._fetchSamples(FIRST_SAMPLES).then(() => {
      this.firstDone = true;
      if (this.samples['tyre-loop']) this.squeal = this._loopVoice(this.samples['tyre-loop']);
      if (this.samples['nitro-loop']) this.flame = this._loopVoice(this.samples['nitro-loop']);
      if (this.wantMore) this.loadMore();
    });
  }

  /**
   * The rest of the recorded sounds (LATER_SAMPLES): 2.8 MB of WAV a new
   * player's race 1 doesn't need before its lights (its rivals hold their
   * fire), kept out of the first download (CrazyGames counts it; a slow
   * phone waits on it). The game calls this at the green light (the rivals
   * hold their fire a few seconds more: RIVAL_GUNS.calm; not on the home, which
   * a first visit passes through on its way to race 1); before sound is
   * allowed it just remembers to.
   */
  loadMore() {
    this.wantMore = true;
    // (before sound is allowed, or with the first batch still on its way: _loadSamples comes back here)
    if (!this.firstDone || this.moreReady) return;
    this.moreReady = this._fetchSamples(LATER_SAMPLES);
  }

  _fetchSamples(names) {
    return Promise.all(
      names.map(async (n) => {
        try {
          const res = await fetch(`sfx/${n}.wav`);
          if (!res.ok) throw new Error(res.status);
          this.samples[n] = await this.ctx.decodeAudioData(await res.arrayBuffer());
        } catch (e) {
          console.warn('sound', n, e);
        }
      })
    );
  }

  /** A recorded loop, running silently from a random point: gain and filter to play it. */
  _loopVoice(buf) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 8000;
    f.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(this.sfx);
    src.start(0, Math.random() * buf.duration);
    return { src, f, g, level: 0, on: false };
  }

  /** One recorded sound, now (or `at` seconds on): gain, playback rate, pan, how much street reverb. */
  _play(buf, { gain = 1, rate = 1, pan = 0, wet = 0.15, at = 0 } = {}) {
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * this.warp;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(this._out(pan, wet));
    src.start(this.now + at);
    return { src, g };
  }

  /**
   * The tyres sliding: the recorded skid loop, as loud as the slide is hard,
   * a little higher the faster it goes. level 0..1; speed in m/s.
   */
  setSqueal(level, speed = 20) {
    const s = this.squeal;
    if (!this.ready || !s || (level < 0.01 && s.level < 0.01)) return;
    const t = this.now;
    s.g.gain.setTargetAtTime(Math.min(1, level) * 0.5, t, level > s.level ? 0.03 : 0.09);
    s.level = level;
    s.src.playbackRate.setTargetAtTime((0.92 + Math.min(1, speed / 32) * 0.12 + level * 0.04) * this.warp, t, 0.12);
    s.f.frequency.setTargetAtTime(5000 + level * 5000, t, 0.1);
  }

  /**
   * The tyres letting go (start: the screech bites in, bending up into
   * pitch) or gripping again (the screech dying, bending down), cut from
   * the same skid loop so they match it.
   */
  driftChirp(start = true, k = 1) {
    const buf = this.samples?.['tyre-loop'];
    if (!this.live || !buf) return;
    const t = this.now;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    src.connect(g).connect(this._out(0, 0.12));
    const w = this.warp;
    if (start) {
      src.playbackRate.setValueAtTime(1.22 * w, t);
      src.playbackRate.exponentialRampToValueAtTime(1.0 * w, t + 0.22);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.6 * k, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.42);
    } else {
      src.playbackRate.setValueAtTime(1.0 * w, t);
      src.playbackRate.exponentialRampToValueAtTime(0.78 * w, t + 0.3);
      g.gain.setValueAtTime(0.3 * k, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.32);
    }
    src.start(t, Math.random() * (buf.duration - 0.5));
    src.stop(t + 0.5);
  }

  silenceEngines() {
    if (!this.ready) return;
    this.player.set(0.1, 0, 0);
    for (const v of this.aiVoices) v.set(0.1, 0, 0, 0);
    this.setNitro(false);
    this.setScrape(0);
    this.setSqueal(0);
    this.setTunnel(0);
    this.windNoise.gain.gain.setTargetAtTime(0, this.now, 0.1);
    this.stopSirens();
  }

  // ---------------------------------------------------------------- police
  /**
   * A police siren, as the real ones are: an electronic tone through a horn
   * speaker (a sawtooth and a square, clipped and band-passed), swept up
   * and down by a slow "wail" (the jeeps) or a fast "yelp" (the bikes).
   */
  _sirenVoice() {
    const ctx = this.ctx;
    const saw = ctx.createOscillator();
    saw.type = 'sawtooth';
    const sq = ctx.createOscillator();
    sq.type = 'square';
    sq.detune.value = 9;
    const sweep = ctx.createOscillator();
    sweep.type = 'triangle';
    const depth = ctx.createGain();
    sweep.connect(depth);
    depth.connect(saw.frequency);
    depth.connect(sq.frequency);
    const mix = ctx.createGain();
    mix.gain.value = 0.55;
    const sqMix = ctx.createGain();
    sqMix.gain.value = 0.3;
    const horn = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) curve[i] = Math.tanh(((i / 255) * 2 - 1) * 2.2);
    horn.curve = curve;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1350;
    band.Q.value = 0.65;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 380;
    const g = ctx.createGain();
    g.gain.value = 0;
    const pan = ctx.createStereoPanner();
    saw.connect(mix).connect(horn);
    sq.connect(sqMix).connect(horn);
    horn.connect(band).connect(hp).connect(g).connect(pan).connect(this.sfx);
    const send = ctx.createGain();
    send.gain.value = 0.25; // (off the facades)
    g.connect(send).connect(this.spaceIn);
    for (const o of [saw, sq, sweep]) o.start();
    const v = { saw, sq, sweep, depth, g, pan, kind: null, level: 0 };
    this._sirenKind(v, 'jeep');
    return v;
  }

  _sirenKind(v, kind) {
    if (v.kind === kind) return;
    v.kind = kind;
    const t = this.now;
    const yelp = kind === 'bike';
    v.sweep.frequency.setTargetAtTime(yelp ? 3.3 : 0.24, t, 0.05);
    v.depth.gain.setTargetAtTime(yelp ? 360 : 430, t, 0.05);
    for (const o of [v.saw, v.sq]) o.frequency.setTargetAtTime(yelp ? 1080 : 1020, t, 0.05);
  }

  /**
   * One of the two nearest police units' sirens: slot 0 / 1; level 0..1
   * (0: silent); pan -1..1; rate: doppler pitch (above 1 coming closer);
   * kind: 'jeep' (wail) | 'bike' (yelp).
   */
  setSiren(slot, level, pan = 0, rate = 1, kind = 'jeep') {
    if (!this.ready) return;
    const v = (this.sirens ||= [])[slot];
    if (level < 0.01 && (!v || v.level < 0.01)) return; // (quiet, and staying quiet)
    const s = v || (this.sirens[slot] = this._sirenVoice());
    const t = this.now;
    if (level > 0.01) this._sirenKind(s, kind);
    s.g.gain.setTargetAtTime(Math.min(1, level) * 0.2, t, level > s.level ? 0.05 : 0.15);
    s.level = level;
    s.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)) * 0.85, t, 0.08);
    const cents = 1200 * Math.log2(rate * this.warp);
    for (const o of [s.saw, s.sq]) o.detune.setTargetAtTime(cents + (o === s.sq ? 9 : 0), t, 0.1);
  }

  stopSirens() {
    for (const v of this.sirens || []) {
      v.g.gain.setTargetAtTime(0, this.now, 0.12);
      v.level = 0;
    }
  }

  /** "Whoop whoop": a unit lighting up (a chase starts, the heat goes up). */
  sirenBlip(vol = 1) {
    if (!this.live) return;
    const ctx = this.ctx;
    const t = this.now;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    for (const k of [0, 0.32]) {
      o.frequency.setValueAtTime(520, t + k);
      o.frequency.exponentialRampToValueAtTime(1500, t + k + 0.2);
      o.frequency.exponentialRampToValueAtTime(700, t + k + 0.3);
    }
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1300;
    band.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32 * vol, t + 0.03);
    g.gain.setValueAtTime(0.32 * vol, t + 0.56);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.66);
    o.connect(band).connect(g).connect(this._out(0, 0.3));
    o.start(t);
    o.stop(t + 0.7);
  }

  /** Caught: the siren winds down over a clank of the cuffs and a heavy low hit. */
  busted() {
    if (!this.live) return;
    const ctx = this.ctx;
    const t = this.now;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(1350, t);
    o.frequency.exponentialRampToValueAtTime(260, t + 1.1);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1100;
    band.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
    o.connect(band).connect(g).connect(this.cine);
    o.start(t);
    o.stop(t + 1.2);
    this._tone(55, 'sine', t, 1.2, 0.8, this.cine, 30);
    this._noiseBurst(t, 0.4, 0.35, 'lowpass', 900, 0.8, this.cine);
    this._sprite('metal-hard', 0.9, 1.25, 0, 0.3);
    this._clink(t + 0.18, 1.6, 0.5, this.cine);
  }

  /** Got away: the tension lets go in a rising rush and a bright chime. */
  escaped() {
    if (!this.live) return;
    this.whoosh();
    const t = this.now + 0.12;
    for (const [k, f] of [[0, 784], [0.09, 1047], [0.18, 1319]]) this._tone(f, 'triangle', t + k, 0.5, 0.16, this.cine);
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

  /** Nitro lit all at once (an online perfect start): its full hit. */
  nitroBurst() {
    this.nitroKick(1, 0);
  }

  /**
   * A backfire: fuel lighting in the exhaust, a hard crack and the boom of it in the pipe,
   * then a crackle (vehicles/nitroIgnite.js: nitro's pops one by one, and the throttle
   * lifting at speed). k: how big (0.5..1.5); vol/pan place it in the world.
   */
  backfire(k = 1, vol = 1, pan = 0) {
    if (!this.live || vol < 0.03) return;
    const t = this.now + Math.random() * 0.004;
    const g = vol * Math.min(1.5, k);
    const out = this._out(pan, 0.28);
    const c = this._noiseBurst(t, 0.05 + 0.03 * k, 0.5 * g, 'bandpass', 1300 * (0.85 + Math.random() * 0.3), 0.8, out);
    c.f.frequency.exponentialRampToValueAtTime(360, t + 0.08);
    this._tone(150 * (0.88 + Math.random() * 0.24), 'sine', t, 0.11 + 0.06 * k, 0.48 * g, out, 46);
    const grains = 3 + Math.round(3 * k);
    for (let i = 0; i < grains; i++) {
      this._noiseBurst(t + 0.025 + Math.random() * 0.13, 0.01 + Math.random() * 0.018, (0.05 + 0.11 * Math.random()) * g, 'bandpass', 2200 + Math.random() * 3200, 2.5, out);
    }
  }

  /** The gas going in before a clean hit (nitroIgnite.js 'clean'): a hiss rising for `dur` s. */
  nitroHiss(dur = 0.2, vol = 1, pan = 0) {
    if (!this.live || vol < 0.03) return;
    const t = this.now;
    const n = this._noiseBurst(t, dur + 0.08, 0.3 * vol, 'bandpass', 2300, 1.3, this._out(pan, 0.1));
    n.g.gain.cancelScheduledValues(t);
    n.g.gain.setValueAtTime(0.002, t);
    n.g.gain.exponentialRampToValueAtTime(0.3 * vol, t + dur * 0.85);
    n.g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.06);
    n.f.frequency.exponentialRampToValueAtTime(4300, t + dur);
  }

  /**
   * Nitro's full hit (the clip: a bang, the flame, and the engine's note dropping into a
   * deeper roar): a big backfire, a sub drop felt as much as heard, the flame's roar
   * bursting in high and settling, and a rush of air.
   */
  nitroKick(vol = 1, pan = 0) {
    if (!this.live || vol < 0.03) return;
    const t = this.now;
    this.backfire(1.5, vol, pan);
    const out = this._out(pan, 0.3);
    this._tone(74, 'sine', t, 0.65, 0.6 * vol, out, 30);
    const buf = this.samples?.['nitro-loop'];
    if (buf) {
      const { src, g } = this._play(buf, { gain: 0, rate: 1.6, pan, wet: 0.2 });
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1.1 * vol, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      src.playbackRate.setValueAtTime(1.6 * this.warp, t);
      src.playbackRate.exponentialRampToValueAtTime(0.95 * this.warp, t + 0.5);
      src.stop(t + 1);
    }
    const w = this._noiseBurst(t, 0.55, 0.2 * vol, 'bandpass', 520, 0.9, out);
    w.f.frequency.exponentialRampToValueAtTime(2800, t + 0.45);
  }

  /**
   * Something going past close and fast (another auto overtaken or overtaking, the auto
   * past the lens at the race's end): a rush of air sweeping down in pitch as it goes by.
   * k: how fast and near (0..1); pan: the side it passes on.
   */
  passBy(k = 1, pan = 0) {
    if (!this.live || k < 0.05) return;
    const ctx = this.ctx;
    const t = this.now;
    const src = ctx.createBufferSource();
    src.buffer = this.pinkBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.1;
    f.frequency.setValueAtTime(1900, t);
    f.frequency.exponentialRampToValueAtTime(480, t + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.42 * Math.min(1, k), t + 0.16);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
    const sp = ctx.createStereoPanner();
    sp.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t);
    sp.pan.linearRampToValueAtTime(Math.max(-1, Math.min(1, pan * 0.3)), t + 0.5);
    src.connect(f).connect(g).connect(sp).connect(this.sfx);
    src.start(t, Math.random());
    src.stop(t + 0.7);
  }

  /** The race's song dipped under a big moment (a heavy landing, the auto drifting in at the end), then back. */
  _duckMusic(depth, hold = 0.2, back = 0.35) {
    if (!this.musicOn || this.musicMode !== 'race') return;
    const t = this.now;
    const g = this.music.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(MUSIC_RACE * (1 - depth), t, 0.02);
    g.setTargetAtTime(MUSIC_RACE, t + hold, back);
  }

  /** An N₂O canister: gas rushing into the tank, the can's hollow knock, two clinks. */
  pickup() {
    if (!this.live) return;
    const t = this.now;
    const out = this._out(0, 0.25);
    const n = this._noiseBurst(t, 0.34, 0.3, 'bandpass', 1100, 1.4, out);
    n.f.frequency.exponentialRampToValueAtTime(6200, t + 0.3);
    this._tone(480 * (0.95 + Math.random() * 0.1), 'sine', t, 0.12, 0.16, out, 880);
    this._clink(t + 0.06, 1.25, 0.075, out);
    this._clink(t + 0.14, 1.68, 0.065, out);
  }

  /**
   * A gift opened on Park Street (the Christmas event, race/gifts.js): a shake of sleigh
   * bells, a dozen small pellet bells each a little off the others in pitch and time,
   * shaken twice, with the jingle's hiss over them. Made here, no recording.
   */
  jingle() {
    if (!this.live) return;
    const t = this.now;
    const out = this._out(0, 0.3);
    for (const [at, n, v] of [[0, 9, 0.05], [0.16, 7, 0.04]]) {
      this._noiseBurst(t + at, 0.16, v * 1.6, 'highpass', 6500, 0.8, out);
      for (let i = 0; i < n; i++) {
        const k = t + at + Math.random() * 0.09;
        const f = 2900 + Math.random() * 1700;
        this._tone(f, 'sine', k, 0.1 + Math.random() * 0.08, v, out);
        this._tone(f * 2.37, 'sine', k, 0.05, v * 0.4, out);
      }
    }
  }

  /**
   * Church bells (midnight on Park Street: twelve strikes; Santa's sack: two). A big bell's
   * partials, not whole-number multiples (hum, prime, tierce, quint, nominal), its long
   * ring dying away, each strike `gap` s after the last, from a little way off.
   */
  churchBells(n = 12, vol = 1, gap = 0.62) {
    if (!this.live) return;
    const t0 = this.now + 0.05;
    const out = this._out(0, 0.55);
    const base = 196; // (G3: a big tower bell)
    for (let i = 0; i < n; i++) {
      const t = t0 + i * gap;
      const v = 0.11 * vol;
      for (const [m, a, d] of [[0.5, 0.55, 3.2], [1, 0.8, 2.4], [1.19, 0.45, 1.8], [1.5, 0.3, 1.4], [2, 0.5, 1.2], [2.51, 0.22, 0.8], [3.01, 0.14, 0.5]]) {
        this._tone(base * m * (1 + (Math.random() - 0.5) * 0.002), 'sine', t, d, v * a, out);
      }
      this._noiseBurst(t, 0.03, v * 0.8, 'bandpass', 2400, 2, out); // (the clapper)
    }
  }

  /**
   * A rooster, crowing at midnight (the Christmas race's joke): four calls, the last long,
   * a buzzy voice through two formants, the pitch climbing and falling.
   */
  rooster() {
    if (!this.live) return;
    const ctx = this.ctx;
    const t0 = this.now + 0.05;
    const out = this._out(0.35, 0.4);
    const voice = ctx.createGain();
    voice.gain.value = 0;
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.value = 1300;
    f1.Q.value = 3;
    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.value = 2700;
    f2.Q.value = 4;
    const mix = ctx.createGain();
    mix.gain.value = 1.4;
    f1.connect(mix);
    f2.connect(mix);
    mix.connect(out);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const vib = ctx.createOscillator();
    vib.frequency.value = 28;
    const vg = ctx.createGain();
    vg.gain.value = 18;
    vib.connect(vg).connect(o.frequency);
    o.connect(voice);
    voice.connect(f1);
    voice.connect(f2);
    // (cock - a - doodle - doooo: start, length, the pitch from and to)
    const calls = [[0, 0.16, 520, 640], [0.2, 0.12, 600, 680], [0.36, 0.2, 640, 760], [0.62, 0.62, 760, 520]];
    o.frequency.setValueAtTime(calls[0][2], t0);
    for (const [at, len, from, to] of calls) {
      const t = t0 + at;
      o.frequency.setValueAtTime(from, t);
      o.frequency.linearRampToValueAtTime((from + to) / 2 + 60, t + len * 0.4);
      o.frequency.linearRampToValueAtTime(to, t + len);
      voice.gain.setValueAtTime(0, t);
      voice.gain.linearRampToValueAtTime(0.09, t + 0.02);
      voice.gain.setValueAtTime(0.09, t + len - 0.04);
      voice.gain.linearRampToValueAtTime(0, t + len);
    }
    const end = t0 + 1.3;
    o.start(t0);
    vib.start(t0);
    o.stop(end);
    vib.stop(end);
  }

  /**
   * A knock: an auto's tin body against another (wall: against concrete).
   * Layers, each a little different every time so a run of bumps never
   * sounds like one sample: a low thump dropping in pitch, a crunch that
   * darkens as it dies, panels rattling just after, and on a hard one the
   * metal rings for a moment.
   */
  hit(strength = 5, wall = false) {
    if (!this.live) return;
    const t = this.now + Math.random() * 0.004;
    const v = Math.min(1, strength / 12);
    const j = () => 0.9 + Math.random() * 0.2;
    const out = this._out(0, 0.22);
    this._tone((wall ? 70 : 94) * j(), 'sine', t, 0.15 + v * 0.12, 0.32 + 0.5 * v, out, 36);
    const c = this._noiseBurst(t, 0.07 + v * 0.14, 0.24 + 0.55 * v, 'bandpass', (wall ? 650 : 1250) * j(), 0.9, out);
    c.f.frequency.exponentialRampToValueAtTime(240, t + 0.16 + v * 0.12);
    const grains = 2 + Math.round(v * 5);
    for (let i = 0; i < grains; i++) {
      this._noiseBurst(t + 0.02 + Math.random() * (0.05 + v * 0.12), 0.02 + Math.random() * 0.03, (0.05 + 0.16 * v) * (0.4 + Math.random() * 0.6), 'bandpass', 1700 + Math.random() * 2800, 3, out);
    }
    if (!wall || v > 0.45) {
      for (const f of [233, 409, 677]) this._tone(f * j() * (wall ? 0.8 : 1), 'triangle', t + 0.004, 0.07 + v * 0.2, 0.02 + (0.03 + 0.06 * v) * Math.random(), out);
    }
    if (wall) this._noiseBurst(t, 0.16 + v * 0.12, 0.04 + 0.12 * v, 'highpass', 2600, 0.6, out);
    // (a hard one goes through you: the drift clip's side-swipe was nearly all under 150 Hz)
    if (v > 0.4) this._tone(54 * j(), 'sine', t, 0.32 + 0.3 * v, 0.2 + 0.55 * (v - 0.4), out, 27);
  }

  /**
   * Something hit, sounding like what it is made of ('pole', 'barricade',
   * 'sheet', 'frame' or 'metal', 'concrete', 'stone', 'wood', 'glass',
   * 'plastic', or 'body': another auto's tin body). strength: how fast it was hit (m/s); harder is louder and picks
   * the heavy recordings. vol / pan place it in the world. fall: a
   * knocked-down prop landing. Until the recordings arrive, the synthesised
   * knock stands in.
   */
  impact(mat, strength = 5, vol = 1, pan = 0, fall = false) {
    if (!this.live || vol < 0.02) return;
    // two autos' tin bodies coming together: the crunch, not a recording of something else
    if (mat === 'body') return this.hit(strength * vol);
    const k = Math.min(1, strength / 14);
    if (!this.samples?.impacts) {
      this.hit(strength * vol, true);
      return;
    }
    const steel = METAL_HITS[mat + '-soft'] ? mat : mat === 'metal' ? 'frame' : null;
    const M = steel ? 'metal' : mat === 'stone' ? 'concrete' : IMPACTS[mat + '-soft'] ? mat : 'concrete';
    const hard = k > 0.42;
    const strike = steel ? `${steel}-${hard ? 'hard' : 'soft'}` : M + (hard && IMPACTS[M + '-hard'] ? '-hard' : '-soft');
    const key = fall && IMPACTS[M + '-fall'] ? M + '-fall' : strike;
    const gain = vol * (0.22 + 0.78 * k) * (fall ? 0.7 : 1);
    // (the harder it is hit, the deeper it rings)
    this._sprite(key, gain, (0.96 + Math.random() * 0.14) * (1.04 - 0.1 * k), pan);
    // whatever it hit, the auto's own tin body takes it too
    if (!steel && !fall && k > 0.3) this._sprite('frame-hard', gain * 0.45 * (k - 0.2), 0.95 + Math.random() * 0.1, pan);
  }

  /**
   * A prop giving way: a lamp post folding, glass shattering, a cart's
   * planks splitting, a bin bursting. lamp: it was lit, and shorts out.
   */
  smash(mat, strength = 10, vol = 1, pan = 0, lamp = false) {
    if (!this.live || vol < 0.02) return;
    const k = Math.min(1, strength / 16);
    // (a hedge: twigs and leaves, no knock)
    if (mat === 'plant') {
      const out = this._out(pan, 0.12);
      for (const [at, f, g] of [[0, 2600, 0.3], [0.05, 4200, 0.2], [0.11, 1700, 0.16]]) this._noiseBurst(this.now + at, 0.13 + Math.random() * 0.06, g * vol * (0.5 + 0.5 * k), 'bandpass', f * (0.9 + Math.random() * 0.2), 0.7, out);
      return;
    }
    if (!this.samples?.impacts) {
      this.hit(strength * vol, true);
      return;
    }
    // (a pane of glass beside the road giving way: the whole of it, shattering)
    const key = mat === 'glass' ? 'glass-shatter' : METAL_HITS[mat + '-break'] || IMPACTS[mat + '-break'] ? mat + '-break' : mat === 'stone' ? 'concrete-break' : 'metal-break';
    this._sprite(key, vol * (0.55 + 0.45 * k), 0.94 + Math.random() * 0.12, pan, 0.22);
    this.impact(mat, strength * 0.8, vol * 0.8, pan);
    if (lamp) this._fizz(vol, pan);
  }

  /**
   * Window glass (GLASS): 'crack' (a round cracking a pane), 'break' (a piece of it breaking
   * out) or 'shatter' (all of it going). vol/pan place it in the world.
   */
  glass(kind = 'break', vol = 1, pan = 0) {
    if (!this.live || vol < 0.02) return;
    const key = kind === 'crack' ? 'glass-soft' : kind === 'shatter' ? 'glass-shatter' : kind === 'window' ? 'glass-window' : 'glass-break';
    this._sprite(key, vol * (GLASS_GAIN[kind] ?? GLASS_GAIN.break), (kind === 'window' ? 0.9 : 0.95) + Math.random() * 0.12, pan, kind === 'shatter' || kind === 'window' ? 0.22 : 0.14);
    if (kind !== 'window') return;
    // (an auto's rear window going all at once, the only time it's heard (the user, 2026-12-06):
    // the recordings are all sparkle, 6-7 kHz and nothing under 300 Hz, so the pane giving way
    // gets a body under it: the knock of the round that does it, the crunch of the pane)
    const t = this.now;
    const out = this._out(pan, 0.2);
    this._tone(125 * (0.9 + Math.random() * 0.2), 'sine', t, 0.16, 0.34 * vol, out, 58);
    const c = this._noiseBurst(t, 0.16, 0.3 * vol, 'bandpass', 1900, 0.8, out);
    c.f.frequency.exponentialRampToValueAtTime(700, t + 0.15);
  }

  /** Over a kerb: a rubbery thump through the tyres (k 0..1: how hard). */
  kerb(k = 0.5) {
    if (!this.live) return;
    const t = this.now;
    const out = this._out(0, 0.1);
    this._tone(78 * (0.9 + Math.random() * 0.2), 'sine', t, 0.12 + 0.06 * k, 0.18 + 0.32 * k, out, 42);
    this._noiseBurst(t, 0.06 + 0.04 * k, 0.08 + 0.16 * k, 'lowpass', 520, 0.7, out);
    if (this.samples?.impacts) this._sprite('plastic-soft', 0.15 + 0.25 * k, 0.75, 0, 0.05);
  }

  /** A street lamp shorting out as it goes dark: crackles, and the hum dying. */
  _fizz(vol, pan) {
    const t = this.now;
    const out = this._out(pan, 0.2);
    for (let i = 0; i < 10; i++) this._noiseBurst(t + Math.random() * 0.4, 0.012 + Math.random() * 0.03, (0.06 + Math.random() * 0.08) * vol, 'highpass', 3200 + Math.random() * 3500, 0.8, out);
    this._tone(110, 'sawtooth', t, 0.45, 0.05 * vol, out, 55);
  }

  /**
   * A shot (weapons/Combat.js): kind mg, rifle, shotgun, police, gunner,
   * rocketLaunch, throw, bounce (a pellet is the shotgun's own); vol 0..1
   * by distance (far off, the distant recording); pan -1..1.
   */
  gunshot(kind, vol = 1, pan = 0) {
    if (!this.live || vol < 0.03 || kind === 'pellet') return;
    const buf = this.samples?.guns;
    if (kind === 'bounce' || kind === 'throw') {
      // a grenade clattering down the road (the pin and the lever, thrown)
      if (this.samples?.impacts) this._sprite('metal-soft', vol * (kind === 'throw' ? 0.22 : 0.4), kind === 'throw' ? 1.7 : 1.25 + Math.random() * 0.2, pan, 0.1);
      return;
    }
    if (!buf) return;
    const far = vol < 0.42;
    let key = kind === 'mg' ? (far ? 'mgFar' : 'mg') : kind === 'shotgun' || kind === 'rocketLaunch' ? (far ? 'shotgunFar' : 'shotgun') : GUNS[kind] ? kind : 'mg';
    let rate = 0.94 + Math.random() * 0.12;
    let gain = { mg: 0.5, mgFar: 0.75, police: 0.55, rifle: 0.6, gunner: 0.6, shotgun: 0.75, shotgunFar: 0.9 }[key] * (far ? Math.min(1, vol * 2.2) : vol);
    // a rocket going: the shotgun's blast, deep and slowed, under the motor's roar (the nitro flame)
    if (kind === 'rocketLaunch') {
      rate *= 0.55;
      gain *= 1.1;
      if (this.samples['nitro-loop']) this._play(this.samples['nitro-loop'], { gain: 0.5 * vol, rate: 0.8, pan, wet: 0.2 }).src.stop(this.now + 0.7);
    }
    this._gunVoice(buf, GUNS[key], key, gain, rate, pan, far ? 0.3 : 0.14);
  }

  /** A round striking a vehicle: a tinny clank off an auto, a heavier one off a police jeep. */
  bulletHit(kind = 'tin', vol = 1, pan = 0) {
    if (!this.live || vol < 0.05) return;
    this._sprite(kind === 'heavy' ? 'frame-hard' : 'sheet-soft', vol * (kind === 'heavy' ? 0.45 : 0.38), 1.15 + Math.random() * 0.25, pan, 0.08);
  }

  /**
   * The player's own round landing (weapons/Combat._impact): a crisp tick,
   * heard whatever the distance (the ear's hit marker). k 0..1: how worn down
   * the target already is: the tick climbs as it weakens. heavy: off a police
   * unit's armour (lower, with a hard clank under it). run: how many in a row
   * (weapons/HitFeel.js): a semitone up every other hit, half an octave at most.
   */
  hitConfirm(heavy = false, k = 0, run = 1) {
    if (!this.live) return;
    const t = this.now;
    const f = (heavy ? 1400 : 1900) * (1 + 0.2 * Math.max(0, Math.min(1, k))) * 2 ** (Math.min(7, Math.floor((run - 1) / 2)) / 12) * (0.985 + Math.random() * 0.03);
    this._tone(f, 'triangle', t, 0.05, heavy ? 0.07 : 0.085, this.sfx, f * 0.82);
    this._noiseBurst(t, 0.025, heavy ? 0.06 : 0.05, 'highpass', 4200, 0.7);
    if (heavy) this._tone(420, 'square', t, 0.05, 0.03, this.sfx, 300);
  }

  /**
   * A heavy blow of the player's landing (weapons/HitFeel.js): three layers, a low punch, tin giving way
   * in the middle, a crack on top. size 0..1; heavy: a police unit (lower, more plate); run: how many hits
   * in a row, each a little higher.
   */
  crunch(size = 1, heavy = false, run = 1) {
    if (!this.live) return;
    const t = this.now;
    if (t - (this._crunchT ?? -1) < 0.09) return;
    this._crunchT = t;
    const up = 2 ** (Math.min(6, run - 1) / 14);
    this._tone((heavy ? 88 : 104) * up, 'sine', t, 0.13 + 0.09 * size, 0.24 + 0.3 * size, this.sfx, 40);
    this._noiseBurst(t, 0.05 + 0.05 * size, 0.1 + 0.14 * size, 'bandpass', (heavy ? 620 : 900) * up, 1.1);
    this._noiseBurst(t + 0.004, 0.02, 0.05 + 0.06 * size, 'highpass', 3600, 0.7);
    this._sprite(heavy ? 'frame-hard' : 'sheet-soft', 0.22 + 0.2 * size, (heavy ? 0.78 : 0.88) * up, 0, 0.1);
  }

  /** The player's fire has just wrecked something: a deep thud and a bright two-note bell. heavy: a police unit. */
  killConfirm(heavy = false) {
    if (!this.live) return;
    const t = this.now;
    this._tone(70, 'sine', t, 0.32, 0.5, this.sfx, 38);
    this._noiseBurst(t, 0.12, 0.22, 'lowpass', 700, 0.8);
    this._tone(heavy ? 990 : 1320, 'triangle', t + 0.03, 0.22, 0.12);
    this._tone(heavy ? 1320 : 1760, 'triangle', t + 0.1, 0.3, 0.1);
  }

  /**
   * The player's own gun going off, felt as well as heard: a short low thump
   * under the recording (kind: the weapon; a shotgun or a rocket thumps hardest).
   */
  gunThump(kind = 'mg') {
    if (!this.live) return;
    const t = this.now;
    if (t - (this._thumpT ?? -1) < 0.06) return;
    this._thumpT = t;
    const big = kind === 'shotgun' || kind === 'rocket' ? 1 : kind === 'rifle' ? 0.6 : kind === 'grenade' ? 0.2 : 0.3;
    this._tone(78 - 18 * big, 'sine', t, 0.06 + 0.1 * big, 0.12 + 0.3 * big, this.sfx, 42);
    this._noiseBurst(t, 0.03 + 0.04 * big, 0.04 + 0.1 * big, 'lowpass', 1400, 0.7);
  }

  /** A grenade or a rocket going off (size ~1), heard from the camera: the recording, muffled with distance. */
  explosion(size = 1, vol = 1, pan = 0) {
    if (!this.live || vol < 0.02) return;
    const buf = this.samples?.guns;
    if (!buf) {
      this.crash(14 * size, vol, pan);
      return;
    }
    const [t0, len] = GUNS.boom[0];
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (0.92 + Math.random() * 0.1) * this.warp / Math.sqrt(size);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900 + 15000 * vol * vol; // (far off, the crack is gone: just the rumble)
    const g = this.ctx.createGain();
    g.gain.value = Math.min(1.5, (0.35 + 0.95 * vol) * size);
    src.connect(f).connect(g).connect(this._out(pan, 0.35));
    src.start(this.now, t0, len);
  }

  /** One take of a gunshot from the sprite (not the one played last), keeping to MAX_GUNS at once. */
  _gunVoice(buf, list, key, gain, rate, pan, wet) {
    if (!list || gain < 0.01) return;
    const t = this.now;
    this._gunVoices = (this._gunVoices || []).filter((v) => v.end > t);
    if (this._gunVoices.length >= MAX_GUNS) {
      // full: this one only if it's louder than the quietest still sounding
      let q = 0;
      for (let k = 1; k < this._gunVoices.length; k++) if (this._gunVoices[k].gain < this._gunVoices[q].gain) q = k;
      if (this._gunVoices[q].gain >= gain) return;
      try {
        this._gunVoices[q].src.stop();
      } catch {}
      this._gunVoices.splice(q, 1);
    }
    const last = (this._lastGun ||= {});
    let i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === last[key]) i = (i + 1) % list.length;
    last[key] = i;
    const [t0, len] = list[i];
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * this.warp;
    const g = this.ctx.createGain();
    g.gain.value = Math.min(1.3, gain);
    src.connect(g).connect(this._out(pan, wet));
    src.start(t, t0, len);
    this._gunVoices.push({ src, gain, end: t + len / (rate * this.warp) });
  }

  /** One variant (not the last one played) of a recorded impact from the sprite. */
  _sprite(key, gain = 1, rate = 1, pan = 0, wet = 0.15) {
    let list = IMPACTS[key];
    let buf = this.samples?.impacts;
    if (GLASS[key]) {
      // (until that file has arrived, the old glass stands in: a shatter, its break)
      if (this.samples?.glass) {
        list = GLASS[key];
        buf = this.samples.glass;
      } else list = IMPACTS[key === 'glass-shatter' || key === 'glass-window' ? 'glass-break' : key];
    } else if (METAL_HITS[key]) {
      // (until that file has arrived, the old metal knock stands in)
      if (this.samples?.['metal-hits']) {
        list = METAL_HITS[key];
        buf = this.samples['metal-hits'];
      } else list = IMPACTS[key.endsWith('-soft') ? 'metal-soft' : 'metal-hard'];
    }
    if (!list || !buf || gain < 0.01) return;
    const t = this.now;
    // never a pile-up: a run through a row of chevron boards is a dozen hits
    this._voices = (this._voices || []).filter((end) => end > t);
    if (this._voices.length >= MAX_IMPACTS) return;
    const last = (this._lastHit ||= {});
    let i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === last[key]) i = (i + 1) % list.length;
    last[key] = i;
    const [t0, len] = list[i];
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * this.warp;
    const g = this.ctx.createGain();
    g.gain.value = Math.min(1.4, gain);
    src.connect(g).connect(this._out(pan, wet));
    src.start(t, t0, len);
    this._voices.push(t + len / (rate * this.warp));
  }

  /**
   * Back on the road after a jump: the tyres thump down, the springs bottom
   * out with a short "boing", and the tin body rattles. strength 0..1.
   */
  land(strength = 0.5) {
    if (!this.live) return;
    const t = this.now;
    const k = Math.max(0.15, Math.min(1, strength));
    const out = this._out(0, 0.2);
    this._tone(60 * (0.9 + Math.random() * 0.2), 'sine', t, 0.22 + 0.16 * k, 0.4 + 0.45 * k, out, 32);
    this._noiseBurst(t, 0.1 + 0.12 * k, 0.25 + 0.4 * k, 'lowpass', 480, 0.8, out);
    this._tone(155, 'triangle', t + 0.02, 0.24, 0.03 + 0.07 * k, out, 92);
    const grains = 3 + Math.round(4 * k);
    for (let i = 0; i < grains; i++) {
      this._noiseBurst(t + 0.03 + Math.random() * 0.15, 0.02 + Math.random() * 0.03, (0.04 + 0.12 * k) * (0.4 + Math.random() * 0.6), 'bandpass', 1900 + Math.random() * 2600, 3, out);
    }
    // off a real height, a deep boom with a long tail under it (the user's clip, 2026-12-06:
    // its landings were a sub-bass hit, 40-90 Hz, ringing on for a second), the song dipping for it
    if (k > LAND_DEEP) {
      const d = (k - LAND_DEEP) / (1 - LAND_DEEP);
      const deep = this._out(0, 0.4);
      this._tone(50 * (0.94 + Math.random() * 0.12), 'sine', t, 0.7 + 0.6 * d, 0.38 + 0.5 * d, deep, 23);
      this._noiseBurst(t, 0.45 + 0.35 * d, 0.22 + 0.32 * d, 'lowpass', 170, 0.7, deep);
      this._duckMusic(0.25 + 0.35 * d, 0.15 + 0.2 * d);
    }
  }

  /**
   * Off the ground over a crest at speed (the clip: a deep "whoomp" as the car goes over
   * the drop): the springs letting go with a hollow clunk, a low swell of air. k 0..1: how big a jump.
   */
  takeoff(k = 0.5) {
    if (!this.live) return;
    const ctx = this.ctx;
    const t = this.now;
    const out = this._out(0, 0.3);
    this._tone(112, 'triangle', t, 0.12, 0.05 + 0.07 * k, out, 72);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(64, t);
    o.frequency.exponentialRampToValueAtTime(34, t + 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.22 + 0.3 * k, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.8);
    const w = this._noiseBurst(t, 0.6, 0.08 + 0.1 * k, 'lowpass', 300, 0.7, out);
    w.f.frequency.exponentialRampToValueAtTime(1300, t + 0.5);
  }

  /**
   * The race's end (race/FinishCine.js, after the user's clip): the auto slid to a stop in
   * front of the camera, a deep boom with a shimmer over it, and a low hum held after it.
   */
  finishBoom() {
    if (!this.live) return;
    const t = this.now;
    const verb = this._verb();
    this._tone(56, 'sine', t, 1.4, 0.75, this.cine, 26);
    this._noiseBurst(t, 0.5, 0.3, 'lowpass', 380, 0.7, verb);
    for (const [f, d] of [[1568, 0.9], [2093, 0.8], [3136, 0.6]]) this._tone(f, 'triangle', t + 0.02, d, 0.035, verb);
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 41;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t + 0.2);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.8);
    g.gain.exponentialRampToValueAtTime(0.001, t + 3.6);
    o.connect(g).connect(this.cine);
    o.start(t + 0.2);
    o.stop(t + 3.7);
  }

  /** The race's song sinking away under the auto's finishing slide (it stops for the results). */
  musicDown(to = 0.35, over = 0.6) {
    if (!this.musicOn) return;
    const t = this.now;
    this.music.gain.cancelScheduledValues(t);
    this.music.gain.setTargetAtTime(MUSIC_RACE * to, t, over / 3);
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
  /**
   * A struck coin: a tick of contact, then a few inharmonic partials (a
   * small metal disc's modes) ringing down, the high ones fastest.
   */
  _clink(t, pitch, vol, bus = this.sfx) {
    const base = 1650 * pitch * (0.97 + Math.random() * 0.06);
    const ny = this.ctx.sampleRate * 0.36;
    this._noiseBurst(t, 0.012, vol * 1.5, 'highpass', 4800, 0.7, bus);
    for (const [m, a, d] of [[1, 1, 0.34], [2.76, 0.5, 0.18], [5.4, 0.28, 0.09], [8.93, 0.14, 0.05]]) {
      if (base * m < ny) this._tone(base * m, 'sine', t, d, vol * a, bus);
    }
  }

  /** Points earned mid-race: a handful of real coins (a bigger jingle for big ones). */
  reward(big = false) {
    if (!this.live) return;
    const buf = this.samples?.[big ? 'coins-big' : 'coins'];
    if (buf) this._play(buf, { gain: big ? 0.75 : 0.65, rate: 0.96 + Math.random() * 0.1, wet: 0.18 });
  }

  /** A shower of coins (daily bonus, points landing in the wallet). */
  coins(n = 7) {
    if (!this.live) return;
    const big = this.samples?.['coins-big'];
    const small = this.samples?.coins;
    if (!big || !small) return;
    this._play(big, { gain: 0.6, rate: 0.95 + Math.random() * 0.08, wet: 0.2 });
    for (let i = 1; i < Math.min(n, 6); i += 2) this._play(small, { gain: 0.35, rate: 0.92 + Math.random() * 0.2, pan: (Math.random() - 0.5) * 0.6, wet: 0.2, at: i * 0.07 });
  }

  /** One tick of a number counting up. */
  tick() {
    if (!this.live) return;
    this._tone(2400, 'square', this.now, 0.025, 0.035);
  }

  /** The stunt chain grew to n links: a bright note, up the scale with it. */
  chainUp(n) {
    if (!this.live) return;
    const t = this.now;
    const up = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][Math.min(n - 2, 10)];
    const f = 587 * 2 ** (up / 12);
    this._tone(f, 'triangle', t, 0.16, 0.13);
    this._tone(f * 2, 'sine', t + 0.03, 0.14, 0.05);
  }

  /** … and it was lost: two notes falling. */
  chainLost() {
    if (!this.live) return;
    const t = this.now;
    this._tone(392, 'square', t, 0.12, 0.05, this.sfx, 330);
    this._tone(262, 'square', t + 0.11, 0.26, 0.06, this.sfx, 175);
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
    // (the synthesised rain's droplet ticks: the recorded rain has its own)
    if (this.rainBed && !this.rainLoop && this.rainLevel > 0.05 && Math.random() < dt * 26 * this.rainLevel) {
      this._tone(2600 + Math.random() * 2600, 'sine', this.now + Math.random() * 0.02, 0.018, 0.012 * this.rainLevel, this.ambient);
    }
  }

  // ------------------------------------------------------------------ music
  /**
   * 'menu': the menu song (looped), kept going while the player moves between
   * the menu and the garage, and picking up where it was after a race.
   * 'race': the next race song for every race, or with reshuffle = false the
   * same one carrying on (after a pause); the next follows when one ends.
   * Returns the credit for "now playing".
   */
  startMusic(mode = 'race', reshuffle = true) {
    if (!this.ready) return null;
    const jb = this.jukebox;
    const fresh = mode === 'race' ? reshuffle || !jb.song || jb.song.loop : !(this.musicOn && this.musicMode === mode);
    this.musicOn = true;
    this.musicMode = mode;
    this.music.gain.setTargetAtTime(mode === 'menu' ? MUSIC_MENU : MUSIC_RACE, this.now, 0.3);
    jb.play(fresh ? jb.pick(mode) : undefined);
    return credit(jb.song);
  }

  /** The race's "next song" (♪ button, Q, D-pad down): the new song's credit, or null when no race music is on. */
  nextSong() {
    if (!this.ready || !this.musicOn || this.musicMode !== 'race') return null;
    return credit(this.jukebox.next());
  }

  stopMusic() {
    this.musicOn = false;
    this.jukebox?.stop();
  }

  /** "Cyberpunk — jiglr": the song playing, or paused, or last heard. */
  get songCredit() {
    return credit(this.jukebox?.song);
  }

  /** That song's licence ("CC BY 3.0"), for the pause screen's credit. */
  get songLicence() {
    return this.jukebox?.song?.licence || null;
  }

  // ---------------------------------------------------------------- crashes
  /**
   * An auto flipped by a hit: a crunch of panels, a metal clank and a low boom (no
   * glass: an auto's window is heard only when it goes, Combat._shed). strength ~
   * closing speed (m/s); vol/pan place it in the world.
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

  /** The street the one-shots happen in: a short, dark reverb (built once). */
  _space() {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * 0.8);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        lp += (Math.random() * 2 - 1 - lp) * 0.35; // (darker than white noise)
        d[i] = lp * Math.pow(1 - i / len, 2.6) * 0.5;
      }
      // the first few echoes off the facades either side
      for (const [ms, a] of [[9, 0.5], [17, 0.38], [29, 0.3], [43, 0.22], [61, 0.15]]) {
        d[Math.floor(((ms + (ch ? 3 : 0)) * ctx.sampleRate) / 1000)] += a * (Math.random() < 0.5 ? -1 : 1);
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    this.spaceIn = ctx.createGain();
    const back = ctx.createGain();
    back.gain.value = 0.55;
    this.spaceIn.connect(conv).connect(back).connect(this.sfx);
  }

  /** An output for one sound: panned into the effects bus, `wet` of it into the street. */
  _out(pan = 0, wet = 0.2) {
    const g = this.ctx.createGain();
    g.connect(this._panned(pan, this.sfx));
    if (wet > 0) {
      const s = this.ctx.createGain();
      s.gain.value = wet;
      g.connect(s).connect(this.spaceIn);
    }
    return g;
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
    // (the rain slowed with it: a deeper, heavier wash)
    this.rainLoop?.src.playbackRate.setTargetAtTime(1 - amount * 0.3, t, 0.05);
  }

  /**
   * Voice chat: while a friend talks, music, engines and the city dip so
   * their voice is clear (quickly down, slowly back up between sentences).
   */
  talkDuck(on) {
    if (!this.ready || on === !!this.talking) return;
    this.talking = on;
    this.talkGain.gain.setTargetAtTime(on ? TALK_DUCK : 1, this.now, on ? 0.06 : 0.35);
  }

  // ------------------------------------------------------------ weather
  /**
   * Rain on the road and canopy: the recorded loop (fetched the first time it rains), or if it
   * can't be had, the old synthesised bed (pink noise plus droplet ticks).
   */
  setRain(level) {
    if (!this.ready) return;
    this.rainLevel = level;
    if (level > 0) this._loadWeather();
    if (this.rainLoop) {
      this.rainLoop.g.gain.setTargetAtTime(level * RAIN_GAIN, this.now, 0.6);
      return;
    }
    if (!this.rainFailed) return; // (still on its way: it fades in when it gets here)
    if (!this.rainBed) {
      this.rainBed = this._loopNoise('bandpass', 2200, 0.4, this.ambient, this.pinkBuf);
      this.rainLow = this._loopNoise('lowpass', 420, 0.5, this.ambient, this.brownBuf);
    }
    this.rainBed.gain.gain.setTargetAtTime(level * 0.3, this.now, 0.4);
    this.rainLow.gain.gain.setTargetAtTime(level * 0.4, this.now, 0.4);
  }

  /**
   * Snowfall (a mountain track set to rain): near silent, so what you hear is
   * the wind off the mountain, a low hollow rush that gusts and dies away.
   */
  setSnow(level) {
    if (!this.ready) return;
    if (!this.snowWind) {
      this.snowWind = this._loopNoise('bandpass', 360, 0.9, this.ambient, this.brownBuf);
      // the gusts: a slow wobble in its pitch and its level
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.09;
      const pitch = this.ctx.createGain();
      pitch.gain.value = 140;
      lfo.connect(pitch).connect(this.snowWind.filter.frequency);
      const swell = this.ctx.createGain();
      swell.gain.value = 0.35;
      const level0 = this.ctx.createGain();
      level0.gain.value = 0;
      this.snowWind.gain.disconnect();
      this.snowWind.gain.connect(level0).connect(this.ambient);
      lfo.connect(swell).connect(level0.gain);
      lfo.start();
      this.snowLevel = level0;
    }
    this.snowWind.gain.gain.setTargetAtTime(level * 0.26, this.now, 0.8);
    this.snowLevel.gain.setTargetAtTime(level ? 0.7 : 0, this.now, 0.8);
  }

  /**
   * The recorded rain and thunder (only fetched once it rains: most races are dry). The loop's
   * end is crossfaded into its start here, in the decoded samples, so it wraps without a seam
   * whatever padding the decoder left at either end.
   */
  _loadWeather() {
    if (this.weatherAsked) return;
    this.weatherAsked = true;
    const get = async (name) => {
      const res = await fetch(`sfx/${name}.m4a`);
      if (!res.ok) throw new Error(res.status);
      return this.ctx.decodeAudioData(await res.arrayBuffer());
    };
    get('rain-loop')
      .then((buf) => {
        const { from, to } = wrapLoop(buf, RAIN_WRAP);
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.loopStart = from / buf.sampleRate;
        src.loopEnd = to / buf.sampleRate;
        const g = this.ctx.createGain();
        g.gain.value = 0;
        src.connect(g).connect(this.ambient);
        src.start(0, (from + Math.random() * (to - from)) / buf.sampleRate);
        this.rainLoop = { src, g };
        this.setRain(this.rainLevel || 0);
      })
      .catch((e) => {
        console.warn('sound', 'rain-loop', e);
        this.rainFailed = true;
        this.setRain(this.rainLevel || 0);
      });
    get('thunder')
      .then((buf) => (this.samples.thunder = buf))
      .catch((e) => console.warn('sound', 'thunder', e));
  }

  /**
   * Dr. D's powers (race/Boss.js), made here like the other effects: no
   * samples, no voice. Iron Ward going up rings like struck plate; the Hex
   * Bolts' warning whines up to the strike, a crack with a zap falling off it;
   * Rift Step, and his exit at TIME UP, a deep swell under a falling whoosh.
   */
  bossWard() {
    if (!this.live) return;
    const t = this.now;
    for (const [f, v] of [[196, 0.16], [293.7, 0.12], [415, 0.08]]) this._tone(f, 'triangle', t, 1.4, v, this.sfx, f * 0.985);
    this._noiseBurst(t, 0.25, 0.22, 'bandpass', 2600, 4);
  }

  bossCharge(dur = 1.1) {
    if (!this.live) return;
    const t = this.now;
    const { g } = this._tone(180, 'sawtooth', t, dur, 0.05, this.sfx, 1400);
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + dur * 0.95);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur + 0.04);
  }

  /** The bolts let go off his tail (their hit is bossBoltHit): a crack and a zap, lighter than the hit. */
  bossBolt() {
    if (!this.live) return;
    const t = this.now;
    this._noiseBurst(t, 0.25, 0.4, 'highpass', 2200, 0.7);
    this._tone(1600, 'square', t, 0.3, 0.035, this.sfx, 120);
    this._doom('blink', 0.45, 1.5, 0.15);
  }

  /**
   * A Hex Bolt into the player (the user, 11 Dec: its hit "not good, change to better, and
   * have some impact too"): the recorded electric hit with the blast under it, and a sub drop
   * felt more than heard; the old synthesised crack until the file has arrived.
   */
  bossBoltHit() {
    if (!this.live) return;
    const t = this.now;
    if (!this._doom('bolt', 1.15, 1, 0.22)) {
      this._noiseBurst(t, 0.35, 0.7, 'highpass', 1800, 0.7);
      this._noiseBurst(t, 0.6, 0.5, 'lowpass', 420, 1);
    }
    this._tone(72, 'sine', t, 0.5, 0.45, this.sfx, 30);
  }

  /** A rift ring opening (Rift Step, Rift Strike): the recorded blink over a deep swell. */
  bossRift() {
    if (!this.live) return;
    const t = this.now;
    this._doom('blink', 0.8, 0.85, 0.3);
    this._tone(55, 'sine', t, 1.3, 0.3, this.sfx, 38);
    this._noiseBurst(t, 0.8, 0.22, 'bandpass', 900, 1.2).f.frequency.exponentialRampToValueAtTime(180, t + 0.8);
  }

  /** A portal opening across the road (and his exit at TIME UP): its rumble, a low drone under it. */
  bossPortal() {
    if (!this.live) return;
    const t = this.now;
    if (!this._doom('gate', 0.9, 1, 0.35)) this.bossRift();
    this._tone(55, 'sine', t, 1.6, 0.25, this.sfx, 41);
    this._tone(73.4, 'sawtooth', t, 2.2, 0.04, this.sfx, 49);
  }

  /** Through a portal: the swell, the world changing round the auto. */
  bossCross() {
    if (!this.live) return;
    const t = this.now;
    if (!this._doom('tele', 1, 1, 0.3)) this.bossRift();
    this._tone(98, 'sine', t, 0.9, 0.25, this.sfx, 46);
  }

  /**
   * His throne breaking (race/ThroneCine.js, won): stone splitting, the recorded blast slowed to
   * a groan under it, a sub drop. k: 0..1, the crack's first run (0.7) or the back coming down (1).
   */
  throneBreak(k = 1) {
    if (!this.live) return;
    const t = this.now;
    this.impact('stone', 14 * k, 1, 0, true);
    if (!this._doom('bolt', 0.9 * k, 0.55, 0.4)) this._noiseBurst(t, 0.9, 0.6 * k, 'lowpass', 300, 1.4);
    this._tone(46, 'sine', t, 1.6, 0.4 * k, this.sfx, 28);
  }

  /** His throne his again (race/ThroneCine.js, lost): the portal's rumble slowed, a drone rising under it. */
  throneRise() {
    if (!this.live) return;
    const t = this.now;
    this._doom('gate', 1, 0.7, 0.45);
    this._tone(41, 'sawtooth', t, 3.2, 0.06, this.sfx, 82);
    this._tone(55, 'sine', t, 3.2, 0.35, this.sfx, 110);
  }

  /** The event's recorded sounds, fetched once (Game._beginBoss; or at their first use). */
  loadDoom() {
    if (this.doomAsked || !this.ctx) return;
    this.doomAsked = true;
    fetch('sfx/doom.wav')
      .then((res) => {
        if (!res.ok) throw new Error(res.status);
        return res.arrayBuffer();
      })
      .then((ab) => this.ctx.decodeAudioData(ab))
      .then((buf) => ((this.samples ||= {}).doom = buf))
      .catch((e) => console.warn('sound', 'doom', e));
  }

  /** One of the event's recorded sounds (DOOM): false while the file is still on its way. */
  _doom(key, gain = 1, rate = 1, wet = 0.2, pan = 0) {
    const buf = this.samples?.doom;
    if (!buf) {
      this.loadDoom();
      return false;
    }
    const [t0, len] = DOOM[key];
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * this.warp;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(this._out(pan, wet));
    src.start(this.now, t0, len);
    return true;
  }

  /** Dr. D's guns locking on (race/Boss.js): three quick rising beeps over `dur` s. */
  bossLock(dur = 0.8) {
    if (!this.live) return;
    const t = this.now;
    for (let k = 0; k < 3; k++) this._tone(1320 + k * 220, 'square', t + (k * dur) / 3, 0.07, 0.035, this.sfx, 1320 + k * 220);
  }

  /** One of the Iron Twins shattering: a glassy crack and a falling chime. */
  bossTwinPop() {
    if (!this.live) return;
    const t = this.now;
    this._noiseBurst(t, 0.3, 0.5, 'highpass', 3200, 0.8);
    this._tone(1240, 'triangle', t, 0.5, 0.08, this.sfx, 310);
    this._tone(620, 'sine', t, 0.6, 0.1, this.sfx, 150);
  }

  /** Siphon forming (race/Boss.js): a hum drawn down under a sucking hiss, `dur` s. */
  bossSiphon(dur = 1) {
    if (!this.live) return;
    const t = this.now;
    this._tone(330, 'sine', t, dur + 0.6, 0.07, this.sfx, 110);
    this._tone(495, 'triangle', t, dur + 0.4, 0.025, this.sfx, 160);
    this._noiseBurst(t, dur + 0.5, 0.16, 'bandpass', 2400, 3).f.frequency.exponentialRampToValueAtTime(500, t + dur + 0.5);
  }

  /** Shock Armour up: one crackle of its lightning (now and then while it lasts). */
  bossCrackle() {
    if (!this.live) return;
    const t = this.now;
    this._noiseBurst(t, 0.06 + Math.random() * 0.06, 0.12, 'highpass', 3000 + Math.random() * 2000, 0.6);
  }

  /** The Doom Dart let go off his roof: a hiss rising, a pop. */
  bossDart() {
    if (!this.live) return;
    const t = this.now;
    this._noiseBurst(t, 0.7, 0.2, 'bandpass', 900, 2).f.frequency.exponentialRampToValueAtTime(4200, t + 0.7);
    this._tone(220, 'square', t, 0.08, 0.04, this.sfx, 140);
  }

  /** The dart on the auto: one beep, higher as its fuse runs down (k 0..1). */
  bossDartBeep(k = 0) {
    if (!this.live) return;
    const f = 1500 + 900 * k;
    this._tone(f, 'square', this.now, 0.06, 0.04, this.sfx, f);
  }

  /**
   * Thunder `delay` s from now, strength 0..1. pan: where the bolt was (-1 left .. 1 right); far:
   * only the clouds lit (a duller, quieter roll); slow: a slow-motion shot's bolt, right overhead:
   * a crack slowed down to a deep boom and a long roll, on the shot's own bus (not muffled with
   * the world), a sub-bass drop under it. The recorded rolls (thunder.m4a), the synthesised
   * crack and rumble until they've arrived.
   */
  thunder(delay = 1, strength = 1, { slow = false, pan = 0, far = false } = {}) {
    if (!this.live) return;
    const buf = this.samples?.thunder;
    if (!buf) return this._synthThunder(delay, strength);
    const ctx = this.ctx;
    const t = this.now + delay;
    // (a different roll from the last; a slow-motion shot's one of the sharp ones)
    const pool = slow ? [1, 4] : [0, 1, 2, 3, 4];
    let i = pool[Math.floor(Math.random() * pool.length)];
    if (i === this.lastThunder) i = pool[(pool.indexOf(i) + 1) % pool.length];
    this.lastThunder = i;
    const [at, len] = THUNDER[i];
    const rate = slow ? 0.62 : 0.9 + Math.random() * 0.18;
    const dur = Math.min(len / rate, slow ? 8.5 : len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = far ? 700 : slow ? 7000 : 1800 + 3400 * strength;
    const g = ctx.createGain();
    const v = THUNDER_GAIN * strength * (slow ? 0.6 : far ? 0.7 : 1);
    g.gain.setValueAtTime(v, t);
    g.gain.setValueAtTime(v, t + dur - 1.5);
    g.gain.linearRampToValueAtTime(0, t + dur);
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-0.7, Math.min(0.7, pan * 0.7));
    src.connect(f).connect(g).connect(p).connect(slow ? this.cine : this.ambient);
    src.start(t, at, dur * rate);
    if (!slow) return;
    // the boom under it: a sub-bass drop
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(62, t);
    o.frequency.exponentialRampToValueAtTime(27, t + 1.8);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.55, t + 0.03);
    og.gain.exponentialRampToValueAtTime(0.001, t + 2.4);
    o.connect(og).connect(this.cine);
    o.start(t);
    o.stop(t + 2.5);
  }

  /** The old thunder, synthesised (until the recorded rolls have arrived): a crack, then a long low rumble. */
  _synthThunder(delay = 1, strength = 1) {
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

/**
 * Make a decoded recording loop seamlessly (in place): the first `wrap` seconds after any
 * silence the decoder put at its start become a crossfade from its last `wrap` seconds into
 * them (equal power: the two are uncorrelated noise), and the loop runs [from, to): from the
 * crossfade's start to where its tail began. Returns { from, to } in samples.
 */
export function wrapLoop(buf, wrap) {
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  const n = buf.length;
  const loud = (i) => chans.some((d) => Math.abs(d[i]) > 1e-4);
  let from = 0;
  while (from < n && !loud(from)) from++;
  let end = n;
  while (end > from && !loud(end - 1)) end--;
  const F = Math.min(Math.floor(wrap * buf.sampleRate), Math.floor((end - from) / 3));
  const to = end - F;
  for (const d of chans) {
    for (let i = 0; i < F; i++) {
      const a = (i + 0.5) / F;
      d[from + i] = d[from + i] * Math.sqrt(a) + d[to + i] * Math.sqrt(1 - a);
    }
  }
  return { from, to };
}

/**
 * How an auto's engine sounds. single: the one-cylinder thump of India's and Indonesia's autos.
 * triple: the little three-cylinder car engine in a Bangkok tuk-tuk, three beats to the single's
 * one: a higher, raspier note through a short pipe, one beat in three a shade louder (its burble).
 * f0 + rpm * f1: the note, Hz; mid, sub: its other two voices, x it; beat, depth: the putt-putt,
 * x it and how deep; lp0 + rpm * lp1 + load * lpLoad: how far the low-pass opens; q: its edge;
 * rattle: the tin's; vol: evens them out (measured, A-weighted: the triple 2.7 dB over the single without it).
 */
export const ENGINES = {
  single: { f0: 24, f1: 70, mid: 1.5, sub: 0.5, beat: 0.5, depth: 0.4, lp0: 260, lp1: 1500, lpLoad: 500, q: 3, rattle: 0.1, vol: 1 },
  triple: { f0: 30, f1: 132, mid: 2, sub: 1 / 3, beat: 1 / 3, depth: 0.24, lp0: 380, lp1: 2100, lpLoad: 900, q: 1.6, rattle: 0.06, vol: 0.74 },
};

/** One synthesized auto engine (ENGINES). */
export class EngineVoice {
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
    this.E = ENGINES.single;
  }

  /** Which engine it is from here on (a key of ENGINES). */
  as(kind) {
    const E = ENGINES[kind] || ENGINES.single;
    if (this.E === E) return;
    this.E = E;
    const t = this.ctx.currentTime;
    this.filter.Q.setTargetAtTime(E.q, t, 0.05);
    this.lfoDepth.gain.setTargetAtTime(E.depth, t, 0.05);
    this.am.gain.setTargetAtTime(1 - E.depth, t, 0.05);
  }

  set(rpm, load, volume = 1, pan = 0) {
    const t = this.ctx.currentTime;
    const E = this.E;
    const f = (E.f0 + rpm * E.f1) * this.audio.warp;
    this.osc.frequency.setTargetAtTime(f, t, 0.03);
    this.osc2.frequency.setTargetAtTime(f * E.mid, t, 0.03);
    this.sub.frequency.setTargetAtTime(f * E.sub, t, 0.03);
    this.lfo.frequency.setTargetAtTime(f * E.beat, t, 0.03);
    this.filter.frequency.setTargetAtTime(E.lp0 + rpm * E.lp1 + load * E.lpLoad, t, 0.05);
    this.noiseG.gain.setTargetAtTime(0.03 + rpm * E.rattle * load, t, 0.05);
    this.out.gain.setTargetAtTime(this.baseVol * E.vol * volume * (0.3 + 0.7 * load) * 0.5, t, 0.06);
    if (this.pan) this.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.05);
  }
}
