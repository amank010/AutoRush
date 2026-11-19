/**
 * In-game soundtrack: four Creative Commons tracks (CC BY 3.0, credits in
 * public/music/CREDITS.txt), streamed from public/music/ and shuffled.
 *
 * The masters are mixed loud (about -10 LUFS), roughly 9 dB above the
 * synthesised music this replaced. `gain` brings each song's loud sections
 * (95th-percentile short-term loudness, ITU BS.1770) down to -17.6 LUFS, where
 * the old tracks sat, so even a dubstep drop never rises over the engines.
 */
export const SONGS = [
  { title: 'Cyberpunk', artist: 'Alex Productions', file: 'music/alex-productions-cyberpunk.m4a', gain: 0.286 },
  { title: 'Sound Architect', artist: 'Glitch', file: 'music/glitch-sound-architect.m4a', gain: 0.356 },
  { title: 'Neon Underworld', artist: 'Punch Deck', file: 'music/punch-deck-neon-underworld.m4a', gain: 0.374 },
  { title: 'Racing Sport Gaming', artist: 'Alex Productions', file: 'music/alex-productions-racing-sport-gaming.m4a', gain: 0.305 },
];

/** "Cyberpunk — Alex Productions" */
export const credit = (song) => (song ? `${song.title} — ${song.artist}` : null);

const noop = () => {};

/**
 * Plays the songs one after another in random order through the Web Audio
 * graph (so mute, the slow-motion muffle and ad-break silence apply to it).
 *
 * One <audio> element plays every song: iOS only lets an element start by
 * itself once it has played inside a tap (see prime()). Streaming it rather
 * than decoding whole songs keeps ~60 MB of PCM per song out of memory.
 */
export class Jukebox {
  constructor(ctx) {
    this.ctx = ctx;
    this.el = new Audio();
    this.el.preload = 'auto';
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    ctx.createMediaElementSource(this.el).connect(this.out);
    this.song = null; // the song being heard (or paused)
    this.loaded = null; // the song in the element, once its src is set
    this.queued = null; // loaded by prime(), not heard yet
    this.want = false; // should be audible
    this.hidden = false; // tab hidden / ad break
    this.onSong = null; // a song started by itself (the last one ended)
    this.fails = 0;
    this.el.addEventListener('ended', () => {
      if (this.want) this._advance();
    });
    // a file that won't load: move on, but give up once every song has failed
    this.el.addEventListener('error', () => {
      if (this.want && ++this.fails < SONGS.length) this._advance();
    });
    this.el.addEventListener('playing', () => (this.fails = 0));
  }

  /**
   * Call from inside a user gesture. iOS Safari refuses play() outside one
   * until the element has played inside one; music starts later, from the
   * audio context's statechange, so the element is played and paused here.
   * Harmless to repeat (a pointerdown on a touch screen isn't a gesture yet).
   */
  prime() {
    if (this.want) return;
    if (!this.loaded) this._load((this.queued = this.pick()));
    this.el.play().catch(noop);
    this.el.pause();
  }

  /** A random song, never the one just heard (or the one prime() loaded). */
  pick() {
    const q = this.queued;
    this.queued = null;
    if (q) return q;
    const pool = SONGS.filter((s) => s !== this.song);
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /** Play `song` from its start, or carry on with the current one. */
  play(song = this.song || this.pick()) {
    clearTimeout(this.timer);
    this.want = true;
    this.song = song;
    if (song === this.loaded) {
      this._resume();
      return;
    }
    const go = () => {
      this._load(song);
      this._resume();
    };
    // fade out whatever is playing before cutting to the next song
    if (this.el.paused) go();
    else {
      this._fade(0, 0.025);
      this.timer = setTimeout(go, 120);
    }
  }

  stop() {
    clearTimeout(this.timer);
    this.want = false;
    this._fade(0, 0.04);
    this.timer = setTimeout(() => this.el.pause(), 200);
  }

  /** Tab hidden or an ad playing: the context is suspended, so pause too. */
  hold(hidden) {
    this.hidden = hidden;
    if (hidden) this.el.pause();
    else if (this.want && this.song === this.loaded) this._resume();
  }

  _advance() {
    const song = this.pick();
    this.play(song);
    this.onSong?.(song);
  }

  _load(song) {
    this.loaded = song;
    this.el.src = song.file; // also rewinds to 0
  }

  _resume() {
    // a load that failed while nothing was playing (prime) gets another go,
    // so that this time the error handler moves on to the next song
    if (this.el.error) this._load(this.song);
    if (!this.hidden) this.el.play().catch((e) => e.name === 'NotAllowedError' && this._retryOnGesture());
    this._fade(this.song.gain, 0.08);
  }

  /** Autoplay refused anyway (prime() didn't take): try again on the next tap or key. */
  _retryOnGesture() {
    if (this.retry) return;
    const events = ['pointerup', 'touchend', 'keydown', 'click'];
    this.retry = () => {
      for (const e of events) window.removeEventListener(e, this.retry, true);
      this.retry = null;
      if (this.want && !this.hidden) this._resume();
    };
    for (const e of events) window.addEventListener(e, this.retry, true);
  }

  _fade(v, tc) {
    this.out.gain.setTargetAtTime(v, this.ctx.currentTime, tc);
  }
}
