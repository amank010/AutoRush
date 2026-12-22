/**
 * Working the menus with a controller. The D-pad or stick moves a focus ring
 * to the nearest button in that direction, on whichever screen is on top; A
 * presses the focused button (the first A just shows the ring on the
 * screen's main button). Buttons opt in to the shoulder buttons and B with data attributes:
 *   data-pad-back  B presses it (Back, Resume, Later…)
 *   data-pad-prev / data-pad-next  LB / RB press it (the auto arrows)
 */

/** Screens and pop-ups, topmost first, each with the button A defaults to. */
const LAYERS = [
  ['updateDialog', ['updateNow']], // ("new update incoming": in front of everything)
  ['screenHelp', ['screenHelpReload', 'screenHelpBack']], // (an ad blocker hid the Online screen: ui/screenHelp.js)
  ['cityUnlock', ['cityUnlockBuy', 'cityUnlockBack']],
  ['accountNotice', ['noticeOk']], // (after the admin reset a player's progress: ui/account/notice.js)
  ['account', ['acctDone', 'acctKeep', 'acctStay', 'acctLater']], // (ui/account/: our own site only)
  ['playerMenu', ['pmDone', 'pmCancel', 'pmBack']], // (block / report another racer: ui/players.js)
  ['chatRules', ['rulesAgree']], // (the Android app's chat rules, the first time online: src/app/chatRules.js)
  ['settings', ['setDone']],
  ['upPop', ['upPopGo']],
  ['daily', ['dailyClaim']],
  ['chalPop', ['chalPopClose']],
  ['bookPop', ['bookClaim', 'bookClose']],
  ['ranksPop', ['ranksGo', 'ranksClose']],
  ['crewPop', []], // (its first button: ui/crew/)
  ['pause', ['resumeBtn']],
  ['chat', ['chatClose']], // (as a sheet over a screen; docked beside the room it is part of the room)
  ['results', ['againBtn', 'mpRoomBtn']],
  ['garage', ['garRace', 'garBack']],
  ['lobby', ['mpStart', 'mpCreate', 'lobbyBack']],
  ['setup', ['setupDone']],
  ['menu', ['startBtn', 'unlockBtn']],
];
const FOCUSABLE = 'button, a[href]';

const shown = (el) =>
  el.checkVisibility ? el.checkVisibility({ checkVisibilityCSS: true }) : el.getClientRects().length > 0;

export class PadNav {
  /** The screen or pop-up on top, or null (racing). */
  layer() {
    for (const [id, home] of LAYERS) {
      const el = document.getElementById(id);
      if (el && shown(el) && !el.classList.contains('as-dock') && !el.classList.contains('as-pop')) return { el, home };
    }
    return null;
  }

  /** Move the focus ring: dir is 'up' | 'down' | 'left' | 'right'. */
  move(dir) {
    const layer = this.layer();
    if (!layer) return;
    const cur = this._current(layer);
    if (!cur) return this._focus(this._home(layer));
    const a = cur.getBoundingClientRect();
    const ax = (a.left + a.right) / 2;
    const ay = (a.top + a.bottom) / 2;
    let best = null;
    let bestScore = Infinity;
    for (const el of this._targets(layer)) {
      if (el === cur) continue;
      const b = el.getBoundingClientRect();
      const bx = (b.left + b.right) / 2;
      const by = (b.top + b.bottom) / 2;
      // distance along the direction (gap between the edges), and how far
      // off to the side it is (0 when the two overlap on that axis)
      let along;
      let side;
      if (dir === 'left' || dir === 'right') {
        if (dir === 'right' ? bx <= ax + 1 : bx >= ax - 1) continue;
        along = Math.max(0, dir === 'right' ? b.left - a.right : a.left - b.right);
        side = Math.max(0, b.top - a.bottom, a.top - b.bottom);
      } else {
        if (dir === 'down' ? by <= ay + 1 : by >= ay - 1) continue;
        along = Math.max(0, dir === 'down' ? b.top - a.bottom : a.top - b.bottom);
        side = Math.max(0, b.left - a.right, a.left - b.right);
      }
      const score = along + side * 2.5 + Math.hypot(bx - ax, by - ay) * 0.05;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    if (best) this._focus(best);
  }

  /**
   * A: press the focused button. With nothing focused yet, the first press
   * only shows the ring on the screen's main button: the first press is also
   * what wakes a controller up (browsers hide it until then), and it must not
   * start a race before the player has picked an auto. False if no menu is up.
   */
  press() {
    const layer = this.layer();
    if (!layer) return false;
    const cur = this._current(layer);
    if (cur && document.body.classList.contains('pad-nav')) cur.click();
    else this._focus(cur || this._home(layer));
    return true;
  }

  /** Right stick: scroll the top screen's scrolling panel (amount: screens). */
  scroll(amount) {
    const layer = this.layer();
    if (!layer) return;
    for (const el of [layer.el, ...layer.el.querySelectorAll('.panel')]) {
      if (el.scrollHeight > el.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(el).overflowY)) {
        el.scrollTop += amount * el.clientHeight;
        return;
      }
    }
  }

  /** B / LB / RB: press the top screen's button marked data-pad-<what>. */
  pressMarked(what) {
    const layer = this.layer();
    const el = layer && [...layer.el.querySelectorAll(`[data-pad-${what}]`)].find(shown);
    if (!el) return false;
    el.click();
    return true;
  }

  _targets(layer) {
    return [...layer.el.querySelectorAll(FOCUSABLE)].filter((el) => !el.disabled && shown(el));
  }

  _current(layer) {
    const a = document.activeElement;
    return a && a !== document.body && layer.el.contains(a) && shown(a) ? a : null;
  }

  _home(layer) {
    for (const id of layer.home) {
      const el = document.getElementById(id);
      if (el && layer.el.contains(el) && shown(el)) return el;
    }
    return this._targets(layer)[0] || null;
  }

  _focus(el) {
    if (!el) return;
    document.body.classList.add('pad-nav');
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}
