import { firstName, renderAvatar } from './avatar.js';

const USER_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4.2" fill="currentColor"/><path d="M3.8 20.6c.7-4.3 4-6.9 8.2-6.9s7.5 2.6 8.2 6.9z" fill="currentColor"/></svg>';

/**
 * The account button in the home screen's top right corner, after the
 * settings gear: SIGN IN, or the player's picture and first name. (Upright
 * phones have room for the picture only.)
 */
export class AccountButton {
  /** bar: the wallet bar it joins. onOpen(button): open the account dialog. */
  constructor({ bar, onOpen }) {
    this.el = document.createElement('button');
    this.el.type = 'button';
    this.el.id = 'accountBtn';
    this.el.className = 'chip acct-chip hidden';
    this.el.setAttribute('aria-haspopup', 'dialog');
    this.el.setAttribute('aria-controls', 'account');
    this.el.innerHTML = '<span class="acct-face" aria-hidden="true"></span><span class="acct-label"></span>';
    this.face = this.el.querySelector('.acct-face');
    this.label = this.el.querySelector('.acct-label');
    this.el.addEventListener('click', () => onOpen(this.el));
    bar.append(this.el);
    this.shown = null;
  }

  /** available: offer it at all. player: who is signed in (null: nobody). */
  render({ available, player }) {
    this.el.classList.toggle('hidden', !available);
    this.el.classList.toggle('signed-in', !!player);
    const key = player ? `${player.id}|${player.picture}|${player.givenName}` : 'out';
    if (key === this.shown) return;
    this.shown = key;
    if (player) {
      renderAvatar(this.face, player);
      this.label.textContent = firstName(player);
      this.el.setAttribute('aria-label', `Account: signed in as ${firstName(player)}`);
      this.el.title = 'Your account';
    } else {
      this.face.classList.remove('initial');
      this.face.innerHTML = USER_ICON;
      this.label.textContent = 'SIGN IN';
      this.el.setAttribute('aria-label', 'Sign in to save your progress');
      this.el.title = 'Sign in to save your progress';
    }
  }
}
