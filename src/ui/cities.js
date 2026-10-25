import { CITIES } from '../track/layouts/index.js';
import { fmtPts } from './points.js';

const $ = (id) => document.getElementById(id);

/** City ownership is permanent; browsing a locked city never spends points. */
export class CityUnlockUI {
  constructor({ profile, audio, onUnlock }) {
    this.profile = profile;
    this.audio = audio;
    this.onUnlock = onUnlock;
    this.root = $('cityUnlock');
    this.buttons = new Map();
    const tabs = document.querySelector('#menu [data-opt="city"]');
    tabs.replaceChildren(...CITIES.map((city) => {
      const button = document.createElement('button');
      button.dataset.v = city.id;
      const name = document.createElement('span');
      name.textContent = city.name;
      const lock = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      lock.setAttribute('aria-hidden', 'true');
      lock.innerHTML = '<use href="#i-lock" />';
      button.append(name, lock);
      this.buttons.set(city.id, button);
      return button;
    }));
    tabs.classList.toggle('many', CITIES.length > 3);
    for (const id of ['cityUnlockClose', 'cityUnlockBack']) $(id).addEventListener('click', () => this.close());
    $('cityUnlockBuy').addEventListener('click', () => this.buy());
    this.root.addEventListener('click', (e) => { if (e.target === this.root) this.close(); });
    this.root.addEventListener('keydown', (e) => {
      e.stopPropagation(); // Enter/Space operate dialog buttons, never Start Race.
      if (e.code === 'KeyP') { e.preventDefault(); this.close(); }
    });
    this.root.addEventListener('close', () => {
      if (this.root.open) return; // An older close event may follow an immediate reopen.
      this.buttons.get(this.city?.id)?.setAttribute('aria-expanded', 'false');
      this.city = null;
    });
    this.refresh();
  }

  get isOpen() { return this.root.open; }

  refresh(selected) {
    for (const city of CITIES) {
      const button = this.buttons.get(city.id);
      const owned = this.profile.ownsCity(city.id);
      const cost = this.profile.cityCost(city.id);
      button.classList.toggle('city-locked', !owned);
      button.classList.toggle('city-ready', !owned && this.profile.points >= cost);
      button.querySelector('svg').classList.toggle('hidden', owned);
      button.setAttribute('aria-label', owned ? city.name : `${city.name}, locked. Unlock for ${fmtPts(cost)} Rush points`);
      button.title = owned ? city.name : `Unlock ${city.name} · ${fmtPts(cost)} points`;
      if (!owned) {
        button.setAttribute('aria-haspopup', 'dialog');
        button.setAttribute('aria-expanded', String(this.isOpen && this.city?.id === city.id));
      } else {
        button.removeAttribute('aria-haspopup');
        button.removeAttribute('aria-expanded');
      }
      if (selected) {
        button.classList.toggle('on', selected === city.id);
        button.setAttribute('aria-pressed', String(selected === city.id));
      }
    }
    if (this.city) this.render();
  }

  open(id) {
    const city = CITIES.find((city) => city.id === id);
    if (!city || this.profile.ownsCity(id) || this.isOpen) return;
    this.city = city;
    this.audio.init();
    this.audio.click();
    this.render();
    this.buttons.get(id)?.setAttribute('aria-expanded', 'true');
    this.root.showModal();
    ($('cityUnlockBuy').disabled ? $('cityUnlockBack') : $('cityUnlockBuy')).focus();
  }

  render() {
    const { id, name } = this.city;
    const cost = this.profile.cityCost(id);
    const needed = Math.max(0, cost - this.profile.points);
    $('cityUnlockTitle').textContent = `UNLOCK ${name.toUpperCase()}`;
    $('cityUnlockDescription').textContent = `Unlock every ${name} track and its Grand Prix. Yours to race whenever you want.`;
    $('cityUnlockPrice').textContent = fmtPts(cost);
    $('cityUnlockBalance').textContent = fmtPts(this.profile.points);
    $('cityUnlockNote').textContent = needed ? `Earn ${fmtPts(needed)} more points from races and challenges.` : 'One purchase. Every track in this city.';
    $('cityUnlockBuy').disabled = needed > 0;
    $('cityUnlockBuy').textContent = `UNLOCK · ${fmtPts(cost)}`;
  }

  buy() {
    if (!this.city) return;
    const id = this.city.id;
    if (!this.profile.unlockCity(id)) {
      this.audio.denied();
      this.render();
      return;
    }
    this.close();
    this.audio.unlockFanfare();
    this.refresh();
    this.onUnlock(id);
  }

  close() {
    if (!this.isOpen) return;
    this.buttons.get(this.city?.id)?.setAttribute('aria-expanded', 'false');
    this.city = null;
    this.root.close();
  }
}
