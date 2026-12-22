/**
 * The soundtrack: Creative Commons songs (credits in public/music/CREDITS.txt),
 * streamed from public/music/. Races play SONGS; outside a race (the home
 * screen, the garage, a room's lobby) MENU_SONG plays on a loop.
 *
 * The masters are mixed loud (about -8 to -10 LUFS), far above the
 * synthesised music the first soundtrack replaced. `gain` brings each song's
 * loud sections (95th-percentile short-term loudness, ITU BS.1770) down to
 * -17.6 LUFS, where the old tracks sat, so even a dubstep drop never rises
 * over the engines. Measure a new song the same way before adding it.
 */
export const SONGS = [
  // (every race song is equal: each round plays them all in a fresh random order, Jukebox._round)
  { title: 'Meta Demon Disorder', artist: 'Hozgram', file: 'music/hozgram-meta-demon-disorder.m4a', gain: 0.272, licence: 'CC BY 3.0' },
  { title: 'Lord Of The Riffs', artist: 'Alexander Nakarada', file: 'music/alexander-nakarada-lord-of-the-riffs.m4a', gain: 0.378, licence: 'CC BY 4.0' },
  { title: 'Cyberpunk', artist: 'jiglr', file: 'music/jiglr-cyberpunk.m4a', gain: 0.308, licence: 'CC BY-SA 3.0' },
  { title: 'Sound Architect', artist: 'Glitch', file: 'music/glitch-sound-architect.m4a', gain: 0.356, licence: 'CC BY 3.0' },
  { title: 'Neon Underworld', artist: 'Punch Deck', file: 'music/punch-deck-neon-underworld.m4a', gain: 0.374, licence: 'CC BY 3.0' },
];

/**
 * Jingle Rush's carols (the Christmas event, race/christmas.js): the old carols played as
 * racing metal, Alexander Nakarada's (creatorchords.com, CC BY 4.0; the user wanted
 * "aggressive racing music" for the event, 22 Dec, in place of Kevin MacLeod's gentle ones).
 * Each one loud within 20 s of its start. Park Street plays only these; while the event is
 * on, every other race has them in its round too (Jukebox.setFestive). Gains measured as
 * above (95th-percentile short-term loudness to -17.6 LUFS).
 */
export const XMAS_SONGS = [
  { title: 'Carol of the Bells (Metal Version)', artist: 'Alexander Nakarada', file: 'music/alexander-nakarada-carol-of-the-bells-metal.m4a', gain: 0.482, licence: 'CC BY 4.0' },
  { title: 'Jingle Bells', artist: 'Alexander Nakarada', file: 'music/alexander-nakarada-jingle-bells.m4a', gain: 0.343, licence: 'CC BY 4.0' },
  { title: 'God Rest Ye Merry Metalmen', artist: 'Alexander Nakarada', file: 'music/alexander-nakarada-god-rest-ye-merry-metalmen.m4a', gain: 0.338, licence: 'CC BY 4.0' },
  { title: 'We Wish You a Merry Christmas', artist: 'Alexander Nakarada', file: 'music/alexander-nakarada-we-wish-you-a-merry-christmas.m4a', gain: 0.371, licence: 'CC BY 4.0' },
  { title: 'Deck the Halls', artist: 'Alexander Nakarada', file: 'music/alexander-nakarada-deck-the-halls.m4a', gain: 0.356, licence: 'CC BY 4.0' },
  { title: 'Twelve Days of Christmas', artist: 'Alexander Nakarada', file: 'music/alexander-nakarada-twelve-days-of-christmas.m4a', gain: 0.347, licence: 'CC BY 4.0' },
];

/** Outside a race: one song, looped, carrying on where it was after each race. */
export const MENU_SONG = {
  title: 'Overlove (feat. Tellingbass)',
  artist: 'John Tasoulas',
  file: 'music/john-tasoulas-overlove.m4a',
  gain: 0.328,
  licence: 'CC BY 3.0',
  loop: true,
};

/** "Cyberpunk — jiglr" */
export const credit = (song) => (song ? `${song.title} — ${song.artist}` : null);

const noop = () => {};

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Plays the songs through the Web Audio graph (so mute, the slow-motion
 * muffle and ad-break silence apply to it).
 *
 * One <audio> element plays every song: iOS only lets an element start by
 * itself once it has played inside a tap (see prime()). Streaming it rather
 * than decoding whole songs keeps ~60 MB of PCM per song out of memory.
 */
/** A twentieth of a second of silence (8 kHz, 8-bit WAV): what prime() plays when no song is in yet. */
export const HUSH = (() => {
  const n = 400;
  const b = new Uint8Array(44 + n);
  const v = new DataView(b.buffer);
  const str = (o, t) => [...t].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  str(36, 'data');
  v.setUint32(40, n, true);
  b.fill(128, 44);
  return 'data:audio/wav;base64,' + btoa(String.fromCharCode(...b));
})();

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
    this.want = false; // should be audible
    this.hidden = false; // tab hidden / ad break
    this.onSong = null; // a race song started by itself (the last one ended)
    this.fails = 0;
    this.bag = []; // what is left of this round of race songs
    this.festive = null; // (Christmas: 'only' the carols, Park Street; 'mix' them in, the event's other races: setFestive)
    this.lastRace = null; // (so a new round never opens with the song just heard)
    this.at = new Map(); // song -> s: where a looped song was left
    this.el.addEventListener('ended', () => {
      if (this.want) this._advance();
    });
    // a file that won't load: move on, but give up once every song has failed
    this.el.addEventListener('error', () => {
      if (this.want && ++this.fails < this._list().length) this._advance();
    });
    this.el.addEventListener('playing', () => (this.fails = 0));
  }

  /**
   * Call from inside a user gesture. iOS Safari refuses play() outside one
   * until the element has played inside one; music starts later, from the
   * audio context's statechange, so the element is played and paused here
   * (with the menu song in it: the first tap is nearly always on the home
   * screen). Harmless to repeat (a pointerdown on a touch screen isn't a
   * gesture yet).
   */
  prime() {
    if (this.want) return;
    // (nothing in it yet: a moment of silence, not the menu song. A new player's first tap is
    // nearly always on race 1, and the menu song (2.7 MB) was then fetched for nothing in the
    // first download; any source unlocks the element, and play() loads the song it's given)
    if (!this.loaded && !this.el.src) this.el.src = HUSH;
    this.el.play().catch(noop);
    this.el.pause();
  }

  /** The song for a 'menu' (always MENU_SONG) or the next race song in the round. */
  pick(mode = 'race') {
    if (mode === 'menu') return MENU_SONG;
    if (!this.bag.length) this.bag = this._round();
    return this.bag.shift();
  }

  /**
   * One round of race songs: every song once, in a random order, none put
   * first for being new (the user's call, 4 Dec 2026). No song comes twice in
   * a row, across rounds either.
   */
  _round() {
    const round = shuffle([...this._list()]);
    if (round[0] === this.lastRace && round.length > 1) [round[0], round[1]] = [round[1], round[0]];
    return round;
  }

  /** The race songs to deal from: the soundtrack, the carols, or both (setFestive). */
  _list() {
    return this.festive === 'only' ? XMAS_SONGS : this.festive === 'mix' ? [...SONGS, ...XMAS_SONGS] : SONGS;
  }

  /** Christmas on or off for the races to come: null, 'mix' or 'only'. A change deals a fresh round. */
  setFestive(mode = null) {
    if (mode === this.festive) return;
    this.festive = mode;
    this.bag = [];
  }

  /** The player's "next song" in a race: fades across to the next one. */
  next() {
    if (!this.want || !this.song || this.song.loop) return null;
    const song = this.pick('race');
    this.play(song);
    return song;
  }

  /** Play `song` from its start (a looped one from where it was left), or carry on with the current one. */
  play(song = this.song || this.pick()) {
    clearTimeout(this.timer);
    this.want = true;
    this.song = song;
    if (!song.loop) this.lastRace = song;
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
    // (a looped song only "ends" when its file fails: try it again)
    const song = this.song?.loop ? this.song : this.pick('race');
    this.play(song);
    if (!song.loop) this.onSong?.(song);
  }

  _load(song) {
    // the menu song picks up where it was when the player comes back from a race
    const was = this.loaded;
    if (was?.loop && this.el.currentTime > 0) this.at.set(was, this.el.currentTime);
    this.loaded = song;
    this.el.loop = !!song.loop;
    this.el.src = song.file; // also rewinds to 0
    const t = song.loop && this.at.get(song);
    if (t) {
      this.el.addEventListener(
        'loadedmetadata',
        () => {
          if (this.loaded === song && t < this.el.duration - 1) this.el.currentTime = t;
        },
        { once: true }
      );
    }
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
