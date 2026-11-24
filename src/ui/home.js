/** One layout for the wallet, logo, showroom, notices and primary controls. */
export class HomeLayout {
  constructor() {
    this.menu = document.getElementById('menu');
    this.panel = this.menu.querySelector('.home-sidebar');
    this.content = this.menu.querySelector('.home-content');
    this.dock = this.menu.querySelector('.home-dock');
    this.header = this.menu.querySelector('.home-top');
    this.notice = document.getElementById('notify');
    this.wallet = this.menu.querySelector('.wallet-bar');
    this.sound = document.getElementById('soundHint');
    document.body.append(this.sound);
    this.frame = 0;
    this.schedule = () => {
      if (this.frame) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.fit();
      });
    };
    this.observer = new ResizeObserver(this.schedule);
    for (const el of [this.menu, this.content, this.panel, this.dock, this.header, this.notice, this.wallet, this.sound]) this.observer.observe(el);
    this.noticeObserver = new MutationObserver(this.schedule);
    this.noticeObserver.observe(this.notice, { attributes: true, attributeFilter: ['class'] });
    window.visualViewport?.addEventListener('resize', this.schedule);
    document.fonts.ready.then(this.schedule);
    this.schedule();
  }

  positionNotice(x, y, width) {
    this.notice.style.setProperty('--home-note-width', `${width}px`);
    this.notice.style.setProperty('--home-note-x', `${x}px`);
    this.notice.style.setProperty('--home-note-y', `${y}px`);
  }

  fit() {
    if (!this.menu.clientHeight || !this.dock.offsetHeight) return;
    const style = getComputedStyle(this.panel);
    const edge = {
      top: parseFloat(style.paddingTop), bottom: parseFloat(style.paddingBottom),
      left: parseFloat(style.paddingLeft), right: parseFloat(style.paddingRight),
    };
    const width = this.menu.clientWidth;
    const height = this.menu.clientHeight;
    const noteWidth = Math.min(420, width - 24);
    this.notice.style.setProperty('--home-note-width', `${noteWidth}px`);
    const portrait = style.getPropertyValue('--home-portrait').trim() === '1';
    this.menu.dataset.homeLayout = portrait ? 'portrait' : 'landscape';
    if (portrait) {
      this.fitPortrait(edge, width, height, noteWidth);
    } else {
      this.fitLandscape(edge, width, height, noteWidth, style);
    }
  }

  fitPortrait(edge, width, height, noteWidth) {
    const usableWidth = width - edge.left - edge.right;
    const headerTop = Math.max(edge.top, this.wallet.getBoundingClientRect().bottom + 18);
    this.header.style.top = `${headerTop}px`;
    this.header.style.left = `${edge.left + Math.max(0, (usableWidth - this.header.offsetWidth) / 2)}px`;
    const logo = this.header.querySelector('.logo').getBoundingClientRect();
    const headerBottom = Math.max(this.header.getBoundingClientRect().bottom, logo.bottom);
    const menuStyle = getComputedStyle(this.menu);
    const noteSlot = parseFloat(menuStyle.getPropertyValue('--home-note-slot'));
    const soundSlot = parseFloat(menuStyle.getPropertyValue('--home-sound-slot'));
    this.sound.style.top = `${headerBottom + 10}px`;
    // These lanes stay reserved whether the overlays are visible or dismissed.
    const previewTop = headerBottom + soundSlot;
    const preview = Math.min(170, Math.max(32, height * 0.18 - 72));
    const available = Math.max(1, height - previewTop - preview - noteSlot - 16 - edge.bottom - 12);
    const scale = Math.min(1, available / this.dock.offsetHeight);
    this.dock.style.transform = `scale(${scale})`;
    this.dock.style.left = `${edge.left + Math.max(0, (usableWidth - this.dock.offsetWidth * scale) / 2)}px`;
    this.dock.style.bottom = `${edge.bottom + 6}px`;
    this.panel.style.width = '100%';
    // Mobile notices belong directly above the auto card, below its preview.
    const dockTop = this.dock.getBoundingClientRect().top;
    this.positionNotice(width / 2, dockTop - this.notice.offsetHeight - 10, noteWidth);
    this.menu.style.setProperty('--home-preview-top', `${previewTop + 12}px`);
    this.menu.style.setProperty('--home-preview-bottom', `${dockTop - noteSlot - 20}px`);
  }

  fitLandscape(edge, width, height, noteWidth, style) {
    for (const property of ['transform', 'left', 'bottom']) this.dock.style.removeProperty(property);
    for (const property of ['top', 'left']) this.header.style.removeProperty(property);
    for (const property of ['top', 'left', 'transform']) this.sound.style.removeProperty(property);
    const compact = height <= 520;
    const noteSlot = parseFloat(getComputedStyle(this.menu).getPropertyValue('--home-note-slot'));
    const noteLeft = (width - noteWidth) / 2;
    const noteRight = (width + noteWidth) / 2;
    const wallet = this.wallet.getBoundingClientRect();
    // The sound hint shares the top row with the wallet, centred. A wide
    // wallet (big numbers, the signed-in player's name) can reach under it:
    // then it goes just below the wallet, lined up with its right end (over
    // the 3D scene, clear of the menu's column), and the notices below it.
    const hint = this.sound.getBoundingClientRect();
    let hintBox = null;
    if (hint.width && hint.left < wallet.right && hint.right > wallet.left && hint.top < wallet.bottom && hint.bottom > wallet.top) {
      const left = Math.max(edge.left, wallet.right - hint.width);
      const top = wallet.bottom + 8;
      this.sound.style.left = `${left}px`;
      this.sound.style.top = `${top}px`;
      this.sound.style.transform = 'none';
      hintBox = { left, right: left + hint.width, bottom: top + hint.height };
    }
    const intersectsWallet = noteLeft < wallet.right && noteRight > wallet.left;
    const intersectsHint = hintBox && noteLeft < hintBox.right && noteRight > hintBox.left;
    const noteTop = Math.max(compact ? 10 : 64, intersectsWallet ? wallet.bottom + 12 : 0, intersectsHint ? hintBox.bottom + 10 : 0);
    let top = Math.max(edge.top, compact ? wallet.bottom + 10 : 0);
    // Reserve the same top lane on medium desktop frames even between notices,
    // so the logo and buttons never jump as notifications arrive and expire.
    const crossesMenu = noteLeft < edge.left + this.content.offsetWidth;
    if (crossesMenu) top = Math.max(top, noteTop + noteSlot + 12);
    const availableHeight = Math.max(1, height - top - edge.bottom - 8);
    const availableWidth = Math.max(1, width - edge.left - edge.right);
    const scale = Math.min(1, availableHeight / this.content.offsetHeight, availableWidth / this.content.offsetWidth);
    this.content.style.setProperty('--home-scale', scale);
    this.content.style.left = `${edge.left}px`;
    const align = parseFloat(style.getPropertyValue('--home-align')) || 0;
    this.content.style.top = `${top + Math.max(0, (availableHeight - this.content.offsetHeight * scale) * align)}px`;
    this.panel.style.width = `${Math.ceil(edge.left + this.content.offsetWidth * scale + edge.right)}px`;
    const y = compact ? this.dock.getBoundingClientRect().top - this.notice.offsetHeight - 10 : noteTop;
    this.positionNotice(width / 2, y, noteWidth);
  }
}
