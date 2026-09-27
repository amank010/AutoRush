/**
 * In-game soundtrack: three original tracks, synthesised live with Web Audio
 * (no recordings, so nothing to license). Each track is a 4-bar, 16-step
 * pattern loop; the AudioEngine's scheduler calls track.play() one step ahead.
 */

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Drum + synth voices shared by every track, routed to the music bus. */
export class Kit {
  constructor(audio) {
    this.a = audio;
    const ctx = audio.ctx;
    this.ctx = ctx;
    this.out = audio.music;
    // a small hall: generated impulse response, sent from pads/leads
    this.verb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 2.2);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    this.verb.buffer = ir;
    this.send = ctx.createGain();
    this.send.gain.value = 0.35;
    this.send.connect(this.verb).connect(this.out);
  }

  _env(g, t, vol, a, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.exponentialRampToValueAtTime(0.0008, t + a + d);
  }

  _osc(type, f, t, dur) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  _noise(t, dur) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.a.noiseBuf;
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.05);
    return s;
  }

  _filter(type, f, q = 1) {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }

  _gain(v = 1) {
    const g = this.ctx.createGain();
    g.gain.value = v;
    return g;
  }

  // ------------------------------------------------------------- drums
  kick(t, vol = 0.8) {
    const o = this._osc('sine', 150, t, 0.35);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    const g = this._gain();
    this._env(g, t, vol, 0.004, 0.32);
    o.connect(g).connect(this.out);
  }

  snare(t, vol = 0.4) {
    const n = this._noise(t, 0.2);
    const f = this._filter('bandpass', 1900, 0.8);
    const g = this._gain();
    this._env(g, t, vol, 0.002, 0.18);
    n.connect(f).connect(g).connect(this.out);
    g.connect(this.send);
    const o = this._osc('triangle', 190, t, 0.1);
    const go = this._gain();
    this._env(go, t, vol * 0.6, 0.002, 0.08);
    o.connect(go).connect(this.out);
  }

  clap(t, vol = 0.35) {
    const f = this._filter('bandpass', 1300, 1.2);
    const g = this._gain(0);
    for (const dt of [0, 0.012, 0.026]) {
      g.gain.setValueAtTime(vol, t + dt);
      g.gain.exponentialRampToValueAtTime(0.02, t + dt + 0.01);
    }
    g.gain.setValueAtTime(vol * 0.8, t + 0.036);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.2);
    this._noise(t, 0.22).connect(f).connect(g).connect(this.out);
    g.connect(this.send);
  }

  hat(t, vol = 0.1, open = false) {
    const g = this._gain();
    this._env(g, t, vol, 0.001, open ? 0.16 : 0.035);
    this._noise(t, open ? 0.2 : 0.06).connect(this._filter('highpass', 7200, 0.7)).connect(g).connect(this.out);
  }

  shaker(t, vol = 0.07) {
    const g = this._gain();
    this._env(g, t, vol, 0.012, 0.05);
    this._noise(t, 0.08).connect(this._filter('bandpass', 5200, 1.5)).connect(g).connect(this.out);
  }

  /** Dhol: bass "dha" and slapped treble "na". */
  dha(t, vol = 0.55) {
    const o = this._osc('sine', 95, t, 0.3);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.28);
    const g = this._gain();
    this._env(g, t, vol, 0.005, 0.28);
    o.connect(g).connect(this.out);
  }

  na(t, vol = 0.3) {
    const g = this._gain();
    this._env(g, t, vol, 0.002, 0.11);
    this._noise(t, 0.14).connect(this._filter('bandpass', 1800, 2)).connect(g).connect(this.out);
  }

  /** Tabla: bayan "ge" with its pitch bend, dayan "na" / "tin" rings. */
  ge(t, vol = 0.5) {
    const o = this._osc('sine', 88, t, 0.45);
    o.frequency.linearRampToValueAtTime(128, t + 0.12);
    o.frequency.exponentialRampToValueAtTime(96, t + 0.4);
    const g = this._gain();
    this._env(g, t, vol, 0.004, 0.4);
    o.connect(g).connect(this.out);
  }

  tin(t, vol = 0.18, pitch = 880) {
    const o = this._osc('sine', pitch, t, 0.3);
    const o2 = this._osc('sine', pitch * 2.02, t, 0.2);
    const g = this._gain();
    this._env(g, t, vol, 0.002, 0.26);
    o.connect(g);
    o2.connect(this._gain(0.35)).connect(g);
    g.connect(this.out);
    const n = this._gain();
    this._env(n, t, vol * 0.7, 0.001, 0.03);
    this._noise(t, 0.05).connect(this._filter('bandpass', 3200, 2)).connect(n).connect(this.out);
  }

  // ------------------------------------------------------------ synths
  bass(t, midi, dur, vol = 0.22, type = 'sawtooth', cutoff = 700) {
    const o = this._osc(type, mtof(midi), t, dur);
    o.detune.value = 4;
    const f = this._filter('lowpass', cutoff * 2.2, 4);
    f.frequency.setValueAtTime(cutoff * 2.2, t);
    f.frequency.exponentialRampToValueAtTime(cutoff * 0.5, t + dur * 0.8);
    const g = this._gain();
    this._env(g, t, vol, 0.006, dur);
    o.connect(f).connect(g).connect(this.out);
  }

  pad(t, midis, dur, vol = 0.05, cutoff = 1400) {
    const f = this._filter('lowpass', cutoff, 0.7);
    const g = this._gain(0.0001);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.35);
    g.gain.setValueAtTime(vol, t + dur * 0.75);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    for (const m of midis) {
      for (const det of [-9, 8]) {
        const o = this._osc('sawtooth', mtof(m), t, dur);
        o.detune.value = det;
        o.connect(f);
      }
    }
    f.connect(g).connect(this.out);
    g.connect(this.send);
  }

  pluck(t, midi, dur, vol = 0.08, type = 'square', bright = 3200) {
    const o = this._osc(type, mtof(midi), t, dur);
    const f = this._filter('lowpass', bright, 3);
    f.frequency.setValueAtTime(bright, t);
    f.frequency.exponentialRampToValueAtTime(320, t + dur);
    const g = this._gain();
    this._env(g, t, vol, 0.003, dur);
    o.connect(f).connect(g).connect(this.out);
    g.connect(this.send);
  }

  /** Singing lead with delayed vibrato; `bend` slides in from below (meend). */
  lead(t, midi, dur, vol = 0.06, type = 'square', bend = 0) {
    const f0 = mtof(midi);
    const o = this._osc(type, bend ? mtof(midi - bend) : f0, t, dur);
    if (bend) o.frequency.exponentialRampToValueAtTime(f0, t + Math.min(0.12, dur * 0.4));
    const lfo = this._osc('sine', 5.5, t, dur);
    const depth = this._gain(0);
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(f0 * 0.012, t + dur * 0.6);
    lfo.connect(depth).connect(o.frequency);
    const f = this._filter('bandpass', f0 * 2.2, 0.9);
    const g = this._gain(0.0001);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.03);
    g.gain.setValueAtTime(vol, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(f).connect(g).connect(this.out);
    g.connect(this.send);
  }
}

// ---------------------------------------------------------------------------
// Tracks. play(kit, step 0..63, time, menu) schedules one 16th note.
// ---------------------------------------------------------------------------

/** 1. Dhol + bass in raag Bhairav with a shehnai-style lead. */
const DHOL_EXPRESS = {
  name: 'Dilli Dhol Express',
  bpm: 112,
  play(k, step, t, menu) {
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const sd = (60 / this.bpm) / 4;
    if ([0, 6, 10].includes(s) || (bar === 3 && s === 14)) k.dha(t, menu ? 0.4 : 0.55);
    if ([4, 12].includes(s)) k.na(t, menu ? 0.2 : 0.32);
    if (!menu && [4, 12].includes(s)) k.clap(t, 0.16);
    if (!menu && s % 2 === 1) k.hat(t, 0.07);
    if ([3, 7, 11, 15].includes(s) && bar % 2) k.tin(t, 0.08, 520);
    const scale = [0, 1, 4, 5, 7, 8, 11];
    const pattern = [0, -1, 0, 2, -1, 3, 4, -1, 0, -1, 5, 4, 3, -1, 2, 1];
    const root = [48, 48, 53, 46][bar];
    const n = pattern[s];
    if (n >= 0) k.bass(t, root + scale[n % 7] - 12, sd * 1.6, menu ? 0.15 : 0.2, 'sawtooth', 600);
    if (s === 0 && !menu) k.pad(t, [root, root + 4, root + 7].map((m) => m + 12), sd * 16, 0.03, 1100);
    if (bar % 2 === 1 && [0, 3, 6, 8, 11, 14].includes(s)) {
      const lead = [7, 8, 11, 12, 11, 8][[0, 3, 6, 8, 11, 14].indexOf(s)];
      k.lead(t, 60 + lead + 12, sd * 2.4, menu ? 0.07 : 0.055, menu ? 'triangle' : 'square', s === 0 ? 2 : 0);
    }
  },
};

/** 2. Synthwave for the glass towers: four-on-the-floor, pumping bass, arps. */
const CYBER_NIGHTS = {
  name: 'Cyber City Nights',
  bpm: 118,
  play(k, step, t) {
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const sd = (60 / this.bpm) / 4;
    // Am - F - C - G
    const chords = [
      [57, 60, 64],
      [53, 57, 60],
      [48, 52, 55],
      [55, 59, 62],
    ];
    const ch = chords[bar];
    if (s % 4 === 0) k.kick(t, 0.75);
    if (s === 4 || s === 12) {
      k.snare(t, 0.3);
      k.clap(t, 0.18);
    }
    k.hat(t, s % 4 === 2 ? 0.09 : 0.045, s % 4 === 2);
    // offbeat octave bass
    if (s % 2 === 1) k.bass(t, ch[0] - 24 + (s % 4 === 3 ? 12 : 0), sd * 0.9, 0.2, 'sawtooth', 900);
    if (s === 0) k.pad(t, ch.map((m) => m + 12), sd * 16, 0.045, 1600);
    // 16th-note arpeggio in bars 2 and 4, a hook in bars 1 and 3
    if (bar % 2 === 1) {
      const arp = [0, 1, 2, 1];
      k.pluck(t, ch[arp[s % 4]] + 12 + (s >= 8 ? 12 : 0), sd * 0.9, 0.05, 'sawtooth', 4200);
    } else {
      const hook = { 0: 76, 3: 74, 6: 72, 8: 71, 10: 72, 14: 67 };
      if (hook[s]) k.lead(t, hook[s] - (bar === 2 ? 5 : 0), sd * 2.6, 0.045, 'sawtooth');
    }
  },
};

/** 3. Rainy-season tabla groove with a sitar-like pluck and harmonium. */
const MONSOON_TABLA = {
  name: 'Monsoon Tabla Groove',
  bpm: 96,
  play(k, step, t) {
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const sd = (60 / this.bpm) / 4;
    // teentaal-flavoured bol pattern: dha dhin dhin dha | dha dhin dhin dha | na tin tin na | te te dhin dha
    if ([0, 6, 10].includes(s)) k.ge(t, 0.5);
    if ([2, 4, 8, 14].includes(s)) k.tin(t, 0.14, 820);
    if ([3, 7, 11, 13].includes(s)) k.tin(t, 0.09, 1040);
    if (s % 2 === 1) k.shaker(t, 0.05);
    if (s === 12) k.kick(t, 0.4);
    // D dorian bass walking with the tabla
    const bassNotes = [38, -1, -1, 38, -1, -1, 45, -1, 43, -1, -1, 41, -1, 40, -1, -1];
    const off = [0, 0, -2, 3][bar];
    if (bassNotes[s] > 0) k.bass(t, bassNotes[s] + off, sd * 2.2, 0.2, 'triangle', 500);
    // harmonium drone
    if (s === 0) k.pad(t, [62 + off, 69 + off, 74 + off], sd * 16, 0.035, 1200);
    // sitar phrase with meend, answered on alternate bars
    const phraseA = { 0: 74, 2: 76, 3: 77, 6: 76, 8: 74, 11: 72, 12: 74 };
    const phraseB = { 0: 81, 3: 79, 4: 77, 6: 76, 10: 74, 12: 72, 14: 69 };
    const ph = bar % 2 ? phraseB : phraseA;
    if (ph[s]) {
      k.pluck(t, ph[s] + off, sd * 3, 0.07, 'sawtooth', 5200);
      if (s === 0) k.lead(t, ph[s] + off, sd * 4, 0.025, 'sawtooth', 2);
    }
  },
};

export const TRACKS = [DHOL_EXPRESS, CYBER_NIGHTS, MONSOON_TABLA];
