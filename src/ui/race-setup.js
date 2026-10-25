/** Optional race settings, with focus kept inside the dialog while it is open. */
export class RaceSetupUI {
  constructor({ audio, onClose }) {
    this.audio = audio;
    this.onClose = onClose;
    this.root = document.getElementById('setup');
    this.opener = document.getElementById('setupBtn');
    this.returnFocus = null;
    this.background = [...document.querySelectorAll('#menu > .home-sidebar, #menu > .wallet-bar, #menu > .chal-card')];
    this.opener.addEventListener('click', () => this.open());
    for (const id of ['setupClose', 'setupDone']) {
      document.getElementById(id).addEventListener('click', () => this.close());
    }
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
    this.root.addEventListener('keydown', (e) => {
      // Native button Enter/Space must not reach the game's driving shortcuts.
      e.stopPropagation();
      if (e.key === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        this.close();
      } else if (e.key === 'Tab') {
        const buttons = [...this.root.querySelectorAll('button:not(:disabled)')].filter((b) => b.checkVisibility());
        const first = buttons[0];
        const last = buttons.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });
  }

  get isOpen() {
    return !this.root.classList.contains('hidden');
  }

  open() {
    if (this.isOpen) return;
    this.audio.init();
    this.audio.click();
    // Safari does not focus buttons on pointer clicks.
    this.returnFocus = this.opener;
    this.previousInert = this.background.map((el) => el.inert);
    this.background.forEach((el) => { el.inert = true; });
    this.root.classList.remove('hidden');
    this.opener.setAttribute('aria-expanded', 'true');
    const selected = this.root.querySelector('.seg[data-opt="laps"] button.on') || this.root.querySelector('.seg[data-opt="laps"] button');
    selected.focus({ preventScroll: true });
  }

  close() {
    if (!this.isOpen) return;
    this.audio.click();
    this.root.classList.add('hidden');
    this.opener.setAttribute('aria-expanded', 'false');
    this.background.forEach((el, i) => { el.inert = this.previousInert[i]; });
    this.onClose?.();
    if (this.returnFocus?.isConnected) this.returnFocus.focus({ preventScroll: true });
    this.returnFocus = null;
  }
}
