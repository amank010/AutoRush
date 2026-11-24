import { dayNumber } from '../../progress/Profile.js';

/**
 * The sign-in reminder: the account box opens by itself, showing what the
 * player would keep and the sign-in bonus, for a player who isn't signed in.
 * It has two moments:
 *
 *  - A player back for another visit (they raced on an earlier one): on the
 *    home screen at the start, after the daily bonus, just before the "new
 *    update" card, which waits for the box to be closed (Game._maybeNews).
 *  - A new player: on the results screen of a single-player race they just
 *    finished, in the upgrade pop-up's place (Game._offerUpgrade). Never
 *    after an online race (the room's clock keeps running), nor after being
 *    busted or wrecked.
 *
 * Either way, at most once a day and PROMPT_LIMIT times in all, and never
 * once signed in: every other race gets the upgrade pop-up as before. It
 * never opens over another pop-up or dialog, and only ever at those moments,
 * never on a timer of its own that could land under a tap meant for
 * something else. Tests that ask for no pop-ups (?nodaily=1, ?view=…) get
 * none, unless they also ask for this one (?prompt=1, results only).
 */
export const PROMPT_KEY = 'autorush.signInPrompt';
export const PROMPT_LIMIT = 5;
/** The longest the home screen's box waits to hear whether sign-in is on, before the card goes on without it. */
export const CONFIG_WAIT_MS = 3000;

/** What was saved, as { shown, day }: how many times so far, and the last day (dayNumber). */
export function readPrompt(saved) {
  const shown = Number.isSafeInteger(saved?.shown) && saved.shown > 0 ? saved.shown : 0;
  const day = Number.isSafeInteger(saved?.day) ? saved.day : null;
  return { shown, day };
}

/**
 * Whether to open it now. saved: readPrompt's input. available: sign-in is
 * switched on. busy: something else has the screen.
 */
export function promptDue({ saved, today, signedIn, available, busy }) {
  if (!available || signedIn || busy) return false;
  const { shown, day } = readPrompt(saved);
  return shown < PROMPT_LIMIT && day !== today;
}

export class SignInPrompt {
  /**
   * open({ onClose }): opens the account box as the reminder (false if it
   * couldn't); onClose() once it has closed.
   * report(name, params): an Analytics event.
   */
  constructor({ game, service, open, report = () => {}, storage = browserStorage(), today = () => dayNumber() }) {
    this.game = game;
    this.service = service;
    this.open = open;
    this.report = report;
    this.storage = storage;
    this.today = today;
    // (back for another visit: raced before this one began)
    this.returning = (game.profile?.races ?? 0) > 0;
    game.signInPrompt = () => this.offer('results');
    game.beforeNews = (then) => this.beforeNews(then);
  }

  /**
   * The home screen at the start, just before the "new update" card: a
   * returning player gets the box first. True if it takes over, and then()
   * (the card) runs once the box has closed, or straight away if in the end
   * it doesn't come; false if nothing waits, and then() isn't called.
   */
  beforeNews(then) {
    if (!this.returning || this.service.signedIn) return false;
    if (this.service.config) return this.offer('home', then);
    // (whether sign-in is on is still on its way: wait a moment for it, then the card regardless)
    let settled = false;
    const go = () => {
      if (settled) return;
      settled = true;
      stop();
      clearTimeout(timer);
      if (!this.offer('home', then)) then();
    };
    const stop = this.service.on('change', go);
    const timer = setTimeout(go, CONFIG_WAIT_MS);
    return true;
  }

  /** Open the reminder if it's due. where: 'home' or 'results'. True if it opened. */
  offer(where, onClose = null) {
    const saved = this._read();
    const today = this.today();
    const due = promptDue({ saved, today, signedIn: this.service.signedIn, available: this.service.available, busy: this.busy(where) });
    if (!due || !this.open({ onClose })) return false;
    const shown = readPrompt(saved).shown + 1;
    this._write({ shown, day: today });
    this.report('signin_prompt', { prompt_count: shown, prompt_place: where });
    return true;
  }

  /** Something else has the screen, or the player isn't looking. */
  busy(where) {
    const g = this.game;
    if (document.hidden) return true;
    if (where === 'results' ? g.state !== 'results' || g.net : g.state !== 'menu') return true;
    // (tests that ask for no pop-ups get none, unless they ask for this one: ?prompt=1)
    if (g.params?.get('prompt') !== '1' && (g.params?.get('view') || g.params?.get('nodaily'))) return true;
    if (g.pendingRoom || g.instantRoom) return true; // (on the way into a friend's room)
    if (g.settingsUI?.isOpen || document.querySelector('dialog[open]')) return true;
    return ['upPop', 'chalPop', 'daily'].some((id) => {
      const el = document.getElementById(id);
      return !!el && !el.classList.contains('hidden');
    });
  }

  _read() {
    try {
      return JSON.parse(this.storage?.getItem(PROMPT_KEY) ?? 'null');
    } catch {
      return null;
    }
  }

  _write(state) {
    try {
      this.storage?.setItem(PROMPT_KEY, JSON.stringify(state));
    } catch {
      /* storage blocked: it may ask again tomorrow, as it would anyway */
    }
  }
}

function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
