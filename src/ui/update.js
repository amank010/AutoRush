const $ = (id) => document.getElementById(id);
const DONE_KEY = 'autorush.updated'; // (sessionStorage: what the restart was for, said once after it)
export const SITE_SECS = 10; // a new version of the game: the countdown to the restart
const READ_MS = 1500; // a restart nobody was counting down to: the box up this long first
const SERVER_LIVES_MS = 6 * 60_000; // the most an old race server lives on after its word (Render: 300 s delay)

/**
 * What to do about an update, by what the player is doing (pure).
 * kind: 'site' (a new version of the game is up) or 'server' (the race server
 * is being replaced: its word, `msg`: { in } a countdown in seconds,
 * { race: true } after the race on in the room, { now: true } now);
 * racing: a race on screen. Returns { show: 'note' } (a banner; the countdown
 * comes when the race is over), { show: 'count', secs } or { show: 'now' }.
 */
export function updatePlan(kind, msg = {}, racing = false) {
  if (msg.now) return { show: 'now' };
  if (kind === 'server') {
    if (msg.race) return { show: 'note' };
    const secs = Number.isFinite(msg.in) ? Math.round(msg.in) : SITE_SECS;
    return { show: 'count', secs: Math.max(1, Math.min(60, secs)) };
  }
  return racing ? { show: 'note' } : { show: 'count', secs: SITE_SECS };
}

const WORDS = {
  site: {
    note: ['NEW UPDATE READY', 'The game restarts with it after this race'],
    text: 'A new version of Auto Rush is here. The game restarts with it.',
    banner: 'The game restarts with the new version in',
  },
  server: {
    note: ['NEW UPDATE INCOMING', 'The race server restarts after this race — finish it!'],
    text: 'The race server is restarting with a new version. The game restarts with it.',
    banner: 'The race server restarts in',
  },
};

/**
 * "New update incoming": the box in front of the player before the game
 * restarts into a new version, never a sudden drop. A new version of the game
 * (core/updates.js) waits for the race on screen to end; the race server
 * being replaced (Multiplayer 'update', server/app/main.py _drain) lets the
 * room's race finish if it has the time. Then a countdown, RESTART NOW, and a
 * reload; afterwards a banner says it's the new version.
 *
 * In a race the countdown is the race banner instead (held up until the race
 * ends: the HUD already fits it around everything at every screen size, and the
 * keys still drive); the box comes when the race is over, or at the restart.
 */
export class UpdateUI {
  /**
   * o: racing() → a race on screen; notify(note): a banner; hold(note) a banner
   * that stays up, holdText(text) its line, release() it; leaveRoom(): out of
   * the room (a server update).
   */
  constructor(o) {
    this.o = o;
    this.root = $('updateDialog');
    this.kind = null; // what the restart is for ('server' over 'site': the room goes with it)
    this.pending = null; // waiting for the race on screen to end
    this.noted = false;
    this.counting = false;
    this.banner = false; // (the countdown in the race banner, not the box)
    this.serverAt = 0; // performance.now() of the race server's last word about an update
    this.left = 0;
    this.timer = 0;
    $('updateNow').addEventListener('click', () => this.restart());
    // (Enter / Space work its button, never the game's shortcuts; Esc doesn't wave it away)
    this.root.addEventListener('keydown', (e) => e.stopPropagation());
    this.root.addEventListener('cancel', (e) => e.preventDefault());
    // (a browser may close it on Esc all the same: the countdown stays in front)
    this.root.addEventListener('close', () => {
      if (!this.isOpen && (this.restarting || (this.counting && !this.banner))) this._show();
    });
  }

  get isOpen() {
    return this.root.open;
  }

  /** The box in front of everything: no key reaches the game (Game.onAction). */
  get blocking() {
    return this.isOpen;
  }

  /** The race server said lately it is being replaced (so a room lost now is that). */
  get serverUpdating() {
    return this.serverAt > 0 && performance.now() - this.serverAt < SERVER_LIVES_MS;
  }

  /** The race server's word (Multiplayer 'update'). */
  server(msg) {
    this.serverAt = performance.now();
    this._apply('server', msg || {});
  }

  /** A new version of the game is up. */
  site() {
    this._apply('site', {});
  }

  _apply(kind, msg) {
    if (kind === 'server' || !this.kind) this.kind = kind;
    const plan = updatePlan(kind, msg, this.o.racing());
    if (plan.show === 'now') return this.restart();
    if (plan.show === 'note') {
      this.pending = this.pending === 'server' ? 'server' : kind;
      if (!this.noted && !this.counting) {
        this.noted = true;
        const [title, text] = WORDS[kind].note;
        this.o.notify({ icon: 'update', title, text, duration: 6 });
      }
      return;
    }
    this.count(plan.secs);
  }

  /** The race on screen is over (results, or back to a menu): an update waiting for it counts down now. */
  raceOver() {
    // (a countdown that began in the race: the box in front of the player now)
    if (this.banner && !this.o.racing()) this._show();
    if (!this.pending || this.counting) return;
    const kind = this.pending;
    this.pending = null;
    // (a server update: the server sends its own countdown when the room's race is over)
    if (kind === 'site') this.count(SITE_SECS);
  }

  count(secs) {
    if (this.restarting) return;
    this.pending = null;
    // (counting already: the sooner of the two)
    this.left = this.counting ? Math.min(this.left, secs) : secs;
    this.counting = true;
    $('updateText').textContent = WORDS[this.kind || 'site'].text;
    if (this.o.racing()) this._toBanner();
    else this._show();
    this._tick();
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      this.left -= 1;
      this._tick();
      if (this.left <= 0) this.restart();
    }, 1000);
  }

  _toBanner() {
    if (this.banner || this.isOpen) return;
    this.banner = true;
    this.o.hold({ icon: 'update', title: 'NEW UPDATE INCOMING!', text: this._bannerText() });
  }

  _bannerText() {
    return `${WORDS[this.kind || 'site'].banner} ${Math.max(0, this.left)}s`;
  }

  /** The box, in front of everything (the race banner gives way to it). */
  _show() {
    if (this.banner) {
      this.banner = false;
      this.o.release();
    }
    if (this.isOpen) return;
    this.root.showModal();
    $('updateNow').focus({ preventScroll: true });
  }

  _tick() {
    $('updateCount').textContent = String(Math.max(0, this.left));
    if (this.banner) this.o.holdText(this._bannerText());
  }

  /** Into the new version now: said once after the restart (welcomeBack). */
  restart() {
    if (this.restarting) return;
    this.restarting = true;
    clearInterval(this.timer);
    const sudden = !this.isOpen; // (nobody was looking at a countdown: a moment to read it)
    $('updateTitle').textContent = 'UPDATING…';
    $('updateText').textContent = 'Loading the new version…';
    this.root.classList.add('restarting');
    this._show();
    try {
      sessionStorage.setItem(DONE_KEY, this.kind || 'site');
    } catch {
      /* storage blocked: no word after the restart */
    }
    if (this.kind === 'server') {
      // (its room went with the old server: no coming back into it)
      this.o.leaveRoom?.();
      const url = new URL(location.href);
      url.searchParams.delete('room');
      if (url.href !== location.href) history.replaceState(history.state, '', url);
    }
    // (a new version of the game, in a room: the reload keeps ?room= and takes the seat back)
    setTimeout(() => location.reload(), sudden ? READ_MS : 350);
  }

  /** After a restart for an update: a banner, once. */
  static welcomeBack(notify) {
    let kind = null;
    try {
      kind = sessionStorage.getItem(DONE_KEY);
      sessionStorage.removeItem(DONE_KEY);
    } catch {
      return;
    }
    if (!kind) return;
    notify({
      icon: 'update',
      title: 'UPDATED!',
      text: kind === 'server' ? 'You’re on the new version — rooms closed for it, so make a new one for your friends' : 'You’re on the new version of Auto Rush',
      duration: 4.5,
    });
  }
}
