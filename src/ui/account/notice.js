import { watchPanels } from '../fit.js';

/**
 * The box a player gets after the admin reset their progress for cheating
 * (the admin page's Zero coins / Reset all, api/src/routes/wallet.js
 * resetPlayer). It comes up on the home screen the next time the game starts
 * (or right after they sign in), before anything else there: Rani's hello
 * waits for it (Game._quiet: an open dialog), and so do the "new update"
 * card and the banners (Game._maybeNews: newsWaits). It only goes away with
 * OK (or Esc), and then never comes again on any device
 * (AccountService.noticeSeen). Never over a race, the settings or another
 * box: it waits for the home screen.
 */

/** What was reset, in the box's second line. */
export const NOTICE_WHAT = {
  coins: 'So your coins have been reset to 0. Your autos, tracks and upgrades stay.',
  all: 'So your coins, autos, tracks and upgrades have been reset: you start again like a new player.',
};

/** After it opens, a tap or key meant for the screen underneath can't close it at once. */
export const NOTICE_GUARD_MS = 900;
/** How often it looks for its moment while something else has the screen. */
const WAIT_MS = 1000;

const $ = (root, sel) => root.querySelector(sel);

export class ResetNotice {
  /** service: account/index.js AccountService. game: the running Game. */
  constructor({ service, game }) {
    this.service = service;
    this.game = game;
    this.timer = 0;
    this.guardUntil = 0;
    this.waiting = []; // (what waits for it to close: the "new update" card)

    this.root = document.createElement('dialog');
    this.root.id = 'accountNotice';
    this.root.className = 'city-dialog account-dialog notice-dialog';
    this.root.setAttribute('aria-labelledby', 'noticeTitle');
    this.root.setAttribute('aria-describedby', 'noticeWhy');
    this.root.innerHTML = `
      <div class="panel city-unlock-panel acct-panel">
        <div class="setup-header">
          <h3 class="sheet-title" id="noticeTitle">ACCOUNT RESET</h3>
        </div>
        <div class="acct-body">
          <p class="city-unlock-description" id="noticeWhy"><b>Your account was found cheating:</b> it had coins that weren’t won in races (the game’s saved data was edited).</p>
          <p class="city-unlock-description notice-what" id="noticeWhat"></p>
          <p class="city-unlock-description">Race fair, and everything you earn from now on is yours to keep.</p>
          <div class="acct-row notice-row">
            <button class="big-btn small" id="noticeOk" type="button" data-pad-back>OK</button>
          </div>
          <p class="acct-fine">Think this is a mistake? Tell us on the <a href="contact.html" target="_blank" rel="noopener">contact page</a>.</p>
        </div>
      </div>`;
    document.body.append(this.root);
    watchPanels(this.root);

    $(this.root, '#noticeOk').addEventListener('click', () => !this._guarded() && this.root.close());
    // (never the backdrop: it's there to be read. Esc closes it, once it has been up a moment)
    this.root.addEventListener('cancel', (e) => this._guarded() && e.preventDefault());
    this.root.addEventListener('close', () => this._closed());
    // keys typed here never reach the game (Enter would start a race)
    this.root.addEventListener('keydown', (e) => e.stopPropagation());

    service.on('notice', () => this.maybeShow());
    game.newsWaits = (then) => this.hold(then);
    this.maybeShow();
  }

  get isOpen() {
    return this.root.open;
  }

  /** Up now if there's a notice and the home screen is free; else it looks again in a moment. True if it opened. */
  maybeShow() {
    clearTimeout(this.timer);
    this.timer = 0;
    const notice = this.service.notice;
    if (!notice || this.isOpen) return false;
    if (this._busy()) {
      this.timer = setTimeout(() => this.maybeShow(), WAIT_MS);
      return false;
    }
    $(this.root, '#noticeWhat').textContent = NOTICE_WHAT[notice.what] ?? NOTICE_WHAT.all;
    this.root.showModal();
    this.guardUntil = performance.now() + NOTICE_GUARD_MS;
    $(this.root, '#noticeOk').focus({ preventScroll: true });
    return true;
  }

  /**
   * Game._maybeNews, before the "new update" card: true if the notice is up
   * or about to be, and then() runs once it has closed; false if nothing
   * waits, and then() isn't called.
   */
  hold(then) {
    if (!this.service.notice && !this.isOpen) return false;
    this.waiting.push(then);
    return true;
  }

  /** Something else has the screen, or the player isn't looking. */
  _busy() {
    const g = this.game;
    if (document.hidden) return true;
    if (g.state !== 'menu') return true; // (never over a race or the lobby: the home screen)
    if (g.settingsUI?.isOpen || document.querySelector('dialog[open]')) return true; // (the account box after a sign-in, say)
    return !!(g.tour?.active || g.guide?.talking); // (Rani already speaking: when she's done)
  }

  _guarded() {
    return performance.now() < this.guardUntil;
  }

  _closed() {
    this.guardUntil = 0;
    this.service.noticeSeen();
    const waiting = this.waiting;
    this.waiting = [];
    for (const then of waiting) then();
  }
}
