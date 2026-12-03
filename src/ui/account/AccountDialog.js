import { renderGoogleButton } from '../../account/googleIdentity.js';
import { fmtPts } from '../points.js';
import { renderAvatar } from './avatar.js';
import { watchPanels } from '../fit.js';

/** What the game shows after it restarts for an account change (sessionStorage). */
export const NOTE_KEY = 'autorush.accountNote';

const TITLES = {
  signIn: 'SAVE YOUR PROGRESS',
  profile: 'YOUR ACCOUNT',
  confirmDelete: 'DELETE ACCOUNT?',
  unsaved: 'NOT SAVED YET',
};

const SYNC_TEXT = {
  saving: 'Saving to your account…',
  offline: 'Offline: saved on this device, and it goes to your account when you’re back online.',
  error: 'Couldn’t save to your account just now. It will try again.',
};

const $ = (root, sel) => root.querySelector(sel);
/** After the box opens by itself, a tap meant for the home screen can't close it at once. */
export const AUTO_GUARD_MS = 700;
const plural = (n, word) => (n === 1 ? word : `${word}s`);

/**
 * The account dialog (a modal <dialog>, like the city unlock box):
 *  - signed out: what this device's progress holds, the sign-in bonus, and
 *    Google's own sign-in button (opened from the top-right button, or now
 *    and then by itself: prompt.js);
 *  - signed in: who, whether progress is saved, what's in the account,
 *    sign out, and a section to delete the account (asked twice).
 */
export class AccountDialog {
  /**
   * service: account/index.js AccountService.
   * summary(): the progress to show { points, autos: [n, of], tracks: [n, of], wins }.
   * click(): the menu's button sound.
   * onSignedIn({ created, bonus }): a sign-in went through (for Analytics);
   * bonus: the sign-in bonus it brought, already in the progress.
   */
  constructor({ service, summary, click = () => {}, onSignedIn = () => {} }) {
    this.service = service;
    this.summary = summary;
    this.click = click;
    this.onSignedIn = onSignedIn;
    this.view = null;
    this.busy = false;
    this.opener = null;
    this.auto = false; // (opened by itself: the sign-in reminder)
    this.guardUntil = 0;

    this.root = document.createElement('dialog');
    this.root.id = 'account';
    this.root.className = 'city-dialog account-dialog';
    this.root.setAttribute('aria-labelledby', 'acctTitle');
    this.root.innerHTML = `
      <div class="panel city-unlock-panel acct-panel">
        <div class="setup-header">
          <h3 class="sheet-title" id="acctTitle"></h3>
          <span class="acct-bonus" id="acctBonus" hidden></span>
          <button class="setup-close" id="acctClose" type="button" aria-label="Close">×</button>
        </div>
        <div class="acct-body" id="acctBody"></div>
      </div>`;
    document.body.append(this.root);
    watchPanels(this.root);
    this.body = $(this.root, '#acctBody');

    $(this.root, '#acctClose').addEventListener('click', () => !this._guarded() && this.close());
    // the backdrop closes it too; Esc does by itself (unless something is under way)
    this.root.addEventListener('click', (e) => e.target === this.root && !this._guarded() && this.close());
    this.root.addEventListener('cancel', (e) => {
      if (this.busy) e.preventDefault();
    });
    this.root.addEventListener('close', () => this._closed());
    // keys typed here never reach the game (Enter would start a race)
    this.root.addEventListener('keydown', (e) => e.stopPropagation());
    this.body.addEventListener('click', (e) => this._onClick(e));

    service.on('status', () => this.view === 'profile' && this._renderSync());
  }

  get isOpen() {
    return this.root.open;
  }

  /**
   * Open it (false if it already is). auto: it came by itself, the sign-in
   * reminder (prompt.js): no button sound, and for a moment taps can't close
   * it, since they were meant for the screen it opened over. onClose(): once
   * it has closed, however it was closed.
   */
  open(opener = document.activeElement, { auto = false, onClose = null } = {}) {
    if (this.isOpen) return false;
    this.auto = auto;
    this.onClose = onClose;
    this.guardUntil = auto ? performance.now() + AUTO_GUARD_MS : 0;
    this.opener = opener;
    this.opener?.setAttribute?.('aria-expanded', 'true');
    if (!auto) this.click();
    this.root.showModal();
    this.show(this.service.signedIn ? 'profile' : 'signIn');
    // (the saved time reads "just now", "5 min ago"…: kept current while it's open)
    this.ticker = setInterval(() => this.view === 'profile' && this._renderSync(), 30_000);
    return true;
  }

  close() {
    if (!this.isOpen || this.busy) return;
    this.root.close();
  }

  _guarded() {
    return performance.now() < this.guardUntil;
  }

  _closed() {
    clearInterval(this.ticker);
    this.auto = false;
    this.guardUntil = 0;
    this.opener?.setAttribute?.('aria-expanded', 'false');
    if (this.opener?.isConnected) this.opener.focus({ preventScroll: true });
    this.opener = null;
    this.view = null;
    const then = this.onClose;
    this.onClose = null;
    then?.();
  }

  // ---------------------------------------------------------------- views

  show(view, data = {}) {
    this.view = view;
    if (TITLES[view]) $(this.root, '#acctTitle').textContent = TITLES[view];
    this[`_${view}`](data);
    this._renderBonus();
  }

  /** Signed out: what this device holds, what signing in does with it, Google's button. */
  _signIn({ message = '' } = {}) {
    const s = this.summary();
    this.body.innerHTML = `
      <div class="acct-stats acct-have" role="group" aria-label="Your progress on this device">
        <div><b>${fmtPts(s.points)}</b><small>${plural(s.points, 'point')}</small></div>
        <div><b>${s.autos[0]}</b><small>${plural(s.autos[0], 'auto')}</small></div>
        <div><b>${s.tracks[0]}</b><small>${plural(s.tracks[0], 'track')}</small></div>
      </div>
      <p class="city-unlock-description acct-pitch" id="acctPitch"></p>
      <div class="acct-go">
        <div class="acct-google" id="acctGoogle"><span class="acct-wait">Loading Google sign-in…</span></div>
        <button class="btn sec-btn" id="acctLater" type="button" data-pad-back>Not now</button>
      </div>
      <p class="city-unlock-note acct-msg" id="acctMsg" role="status"></p>
      <p class="acct-fine">We keep your Google account ID and email with your progress, and nothing else. You can delete it at any time. <a href="privacy.html#accounts" target="_blank" rel="noopener">Privacy</a></p>`;
    this._message(message);
    $(this.body, '#acctLater').focus({ preventScroll: true });
    this._showGoogleButton();
  }

  /**
   * The sign-in bonus on offer (/api/config): the badge by the title and the
   * line under the progress. Signed-out view only.
   */
  _renderBonus() {
    const bonus = this.view === 'signIn' ? this.service.bonusOffer : 0;
    const badge = $(this.root, '#acctBonus');
    badge.hidden = !bonus;
    badge.textContent = bonus ? `+${fmtPts(bonus)} PTS` : '';
    const pitch = $(this.body, '#acctPitch');
    if (pitch) {
      pitch.textContent = bonus
        ? `Sign in once: keep them on any phone or laptop, and get ${fmtPts(bonus)} bonus points.`
        : 'Sign in once to keep them on any phone or laptop.';
    }
  }

  async _showGoogleButton() {
    const slot = $(this.body, '#acctGoogle');
    try {
      const config = await this.service.loadConfig();
      if (!config.signIn || !config.googleClientId) throw new Error('Sign-in isn’t switched on yet. Please try again later.');
      if (this.view !== 'signIn' || !slot.isConnected) return;
      this._renderBonus(); // (the bonus is known now, if it wasn't when the box opened)
      await renderGoogleButton(slot, {
        clientId: config.googleClientId,
        width: slot.clientWidth || 280,
        callback: (credential) => this._signInWith(credential),
      });
    } catch (err) {
      if (!slot.isConnected) return;
      slot.replaceChildren();
      this._message(err.message);
    }
  }

  async _signInWith(credential) {
    if (this.busy) return;
    this.guardUntil = 0; // (they're using the box: their next taps are meant for it)
    this._busy('Signing in…');
    try {
      const { changed, created, bonus } = await this.service.signInWithGoogle(credential);
      this.onSignedIn({ created, bonus });
      if (changed) {
        // this device's progress changed: the game restarts with it (a moment
        // later, so the sign-in's Analytics event gets out first)
        this._busy('Loading your progress…');
        setTimeout(() => restart(bonus ? `signed-in:${bonus}` : 'signed-in'), 300);
        return;
      }
      this.busy = false;
      this.show('profile', { welcome: true, bonus });
    } catch (err) {
      this.busy = false;
      this.show('signIn', { message: problem(err, 'sign in') });
    }
  }

  _profile({ welcome = false, bonus = 0 } = {}) {
    const player = this.service.player;
    const s = this.summary();
    const since = player?.since ? new Date(player.since).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    this.body.innerHTML = `
      <div class="acct-who">
        <span class="acct-avatar" aria-hidden="true"></span>
        <div class="acct-id"><b class="acct-name"></b><span class="acct-email"></span></div>
      </div>
      ${bonus ? `<p class="acct-bonus-note">+${fmtPts(bonus)} bonus points added</p>` : ''}
      <p class="acct-sync" id="acctSync" role="status"></p>
      <div class="acct-stats">
        <div><b>${fmtPts(s.points)}</b><small>points</small></div>
        <div><b>${s.autos[0]}/${s.autos[1]}</b><small>autos</small></div>
        <div><b>${s.tracks[0]}/${s.tracks[1]}</b><small>tracks</small></div>
        <div><b>${fmtPts(s.wins)}</b><small>wins</small></div>
      </div>
      ${since ? `<p class="acct-fine acct-since">Player since ${since}${welcome ? ' · your progress now saves to your account' : ''}</p>` : ''}
      <div class="acct-row">
        <button class="btn sec-btn" id="acctSignOut" type="button">Sign out</button>
        <button class="big-btn small" id="acctDone" type="button" data-pad-back>DONE</button>
      </div>
      <section class="acct-danger" aria-labelledby="acctDangerHead">
        <div class="set-head" id="acctDangerHead">DELETE ACCOUNT</div>
        <p class="acct-fine">Deletes your account and everything saved in it, on every device. This can’t be undone.</p>
        <button class="btn sec-btn acct-delete" id="acctDelete" type="button">Delete account…</button>
      </section>`;
    renderAvatar($(this.body, '.acct-avatar'), player);
    $(this.body, '.acct-name').textContent = player?.name || player?.givenName || 'Racer';
    $(this.body, '.acct-email').textContent = player?.email || '';
    this._renderSync();
    $(this.body, '#acctDone').focus({ preventScroll: true });
  }

  _renderSync() {
    const line = $(this.body, '#acctSync');
    if (!line) return;
    const status = this.service.cloud.status;
    const savedAt = this.service.cloud.state.savedAt;
    line.dataset.status = status;
    line.textContent = status === 'synced' ? `Saved to your account${savedAt ? ` · ${ago(savedAt)}` : ''}` : SYNC_TEXT[status] || '';
  }

  _confirmDelete({ message = '' } = {}) {
    const s = this.summary();
    this.body.innerHTML = `
      <p class="city-unlock-description"><b>This can’t be undone.</b> Your account and everything saved in it are deleted for good, on every device, including this one:</p>
      <ul class="acct-loss">
        <li>${fmtPts(s.points)} points</li>
        <li>${s.autos[0]} auto${s.autos[0] === 1 ? '' : 's'} and their upgrades</li>
        <li>${s.tracks[0]} track${s.tracks[0] === 1 ? '' : 's'}, your streaks and wins</li>
      </ul>
      <p class="city-unlock-note acct-msg" id="acctMsg" role="status"></p>
      <div class="acct-row">
        <button class="btn sec-btn" id="acctKeep" type="button" data-pad-back>Keep my account</button>
        <button class="btn sec-btn acct-delete" id="acctDeleteYes" type="button">Delete forever</button>
      </div>`;
    this._message(message);
    $(this.body, '#acctKeep').focus({ preventScroll: true });
  }

  _unsaved() {
    this.body.innerHTML = `
      <p class="city-unlock-description">Some progress on this device isn’t in your account yet: it looks like you’re offline. Signing out now loses it from this device.</p>
      <div class="acct-row">
        <button class="big-btn small" id="acctStay" type="button" data-pad-back>Stay signed in</button>
        <button class="btn sec-btn acct-delete" id="acctSignOutAnyway" type="button">Sign out anyway</button>
      </div>`;
    $(this.body, '#acctStay').focus({ preventScroll: true });
  }

  _busy(text) {
    this.busy = true;
    this.body.innerHTML = `<div class="acct-busy"><span class="acct-spinner" aria-hidden="true"></span><p role="status"></p></div>`;
    $(this.body, '.acct-busy p').textContent = text;
  }

  _message(text) {
    const el = $(this.body, '#acctMsg');
    if (el) el.textContent = text || '';
  }

  // ---------------------------------------------------------------- actions

  async _onClick(e) {
    const button = e.target.closest('button');
    if (!button || this.busy || this._guarded()) return;
    switch (button.id) {
      case 'acctLater':
      case 'acctDone':
        return this.close();
      case 'acctDelete':
        this.click();
        return this.show('confirmDelete');
      case 'acctKeep':
      case 'acctStay':
        this.click();
        return this.show('profile');
      case 'acctSignOut':
        return this._signOut(false);
      case 'acctSignOutAnyway':
        return this._signOut(true);
      case 'acctDeleteYes':
        return this._delete();
    }
  }

  async _signOut(force) {
    this._busy('Saving your progress…');
    const result = await this.service.signOut({ force });
    if (result.unsaved) {
      this.busy = false;
      return this.show('unsaved');
    }
    this._busy('Signing out…');
    restart('signed-out');
  }

  async _delete() {
    this._busy('Deleting your account…');
    try {
      await this.service.deleteAccount();
      restart('deleted');
    } catch (err) {
      this.busy = false;
      this.show('confirmDelete', { message: problem(err, 'delete it') });
    }
  }
}

/** Restart the game into its new progress, saying why once it's back ('signed-in:500': with a bonus). */
function restart(note) {
  try {
    sessionStorage.setItem(NOTE_KEY, note);
  } catch {
    /* no session storage: it restarts without the note */
  }
  location.reload();
}

/** What went wrong, for the player. */
function problem(err, doing) {
  switch (err?.code) {
    case 'network':
    case 'timeout':
    case 'unavailable':
      return `Couldn’t reach the save server to ${doing}. Check your connection and try again.`;
    case 'bad_credential':
      return 'Google sign-in couldn’t be checked. Please try again.';
    case 'not_configured':
      return 'Sign-in isn’t switched on yet. Please try again later.';
    case 'signed_out':
      return 'You were signed out. Sign in again first.';
    default:
      return `Something went wrong, so we couldn’t ${doing}. Please try again.`;
  }
}

/** "just now", "5 min ago", "2 h ago", or the date. */
function ago(at) {
  const s = (Date.now() - at) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
