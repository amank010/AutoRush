import { watchPanels } from './fit.js';

/**
 * "Turn off your ad blocker": the box a player gets when the game has the Online screen up
 * but their browser doesn't draw it. Ad blockers hide parts of pages by class, id and
 * attribute names (display:none), and a rule written for other sites can match ours:
 * EasyList's ##.has-ad hid the whole Online screen (a player's email, 22 Dec 2026) and all
 * they saw was the spinning auto, with no word why. Our names keep clear of ad words now
 * (has-foot, data-foot), but a list can add a rule any day: then the player is told what to
 * do in two short lines, not left with an empty screen. A player whose screen shows never
 * sees it.
 *
 * It looks every LOOK_MS while the screen is up (a blocker hides things a moment after the
 * page changes, and a room's view comes after the first one), once a visit to the screen.
 * Its own names are as plain (#screenHelp…): a box a rule could hide would tell no one.
 */

export const LOOK_MS = 1000;

/** el isn't drawn: gone from the page, or display:none on it or on a parent. */
export const notDrawn = (el) => !el || !el.isConnected || el.getClientRects().length === 0;

export class ScreenHelp {
  /**
   * shown(): the game has the screen up; parts(): what of it is drawn when it is (the screen,
   * its panel, the view on); onBack(): to the home screen.
   */
  constructor({ shown, parts, onBack }) {
    this.o = { shown, parts, onBack };
    this.timer = 0;
    this.told = false; // (this visit)

    this.root = document.createElement('dialog');
    this.root.id = 'screenHelp';
    this.root.className = 'city-dialog';
    this.root.setAttribute('aria-labelledby', 'screenHelpTitle');
    this.root.setAttribute('aria-describedby', 'screenHelpText');
    this.root.innerHTML = `
      <div class="panel city-unlock-panel update-panel">
        <h3 class="sheet-title" id="screenHelpTitle">TURN OFF YOUR AD BLOCKER</h3>
        <p class="city-unlock-description" id="screenHelpText">Your ad blocker is hiding this screen.<br />Turn it off for this site, then reload.</p>
        <button class="big-btn small" id="screenHelpReload" type="button">RELOAD</button>
        <button class="btn sec-btn" id="screenHelpBack" type="button" data-pad-back>Back</button>
      </div>`;
    document.body.append(this.root);
    watchPanels(this.root);

    this.root.querySelector('#screenHelpReload').addEventListener('click', () => location.reload());
    this.root.querySelector('#screenHelpBack').addEventListener('click', () => this.root.close());
    // (Back or Esc: the home screen, as the screen's own Back would)
    this.root.addEventListener('close', () => {
      if (this.o.shown()) this.o.onBack();
    });
    // keys typed here never reach the game (Enter would press a button under it)
    this.root.addEventListener('keydown', (e) => e.stopPropagation());
  }

  get isOpen() {
    return this.root.open;
  }

  /** The screen has just come up: look at it while it stays up. */
  watch() {
    this.told = false;
    clearInterval(this.timer);
    this.timer = setInterval(() => this._look(), LOOK_MS);
  }

  _look() {
    if (!this.o.shown()) {
      clearInterval(this.timer);
      this.timer = 0;
      if (this.isOpen) this.root.close(); // (the game moved on: a race, the menu)
      return;
    }
    if (this.told || this.isOpen || !this.o.parts().some(notDrawn)) return;
    this.told = true;
    this.root.showModal();
    this.root.querySelector('#screenHelpReload').focus({ preventScroll: true });
  }
}
