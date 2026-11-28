import { CITIES, TRACKS, cityLadder } from '../track/layouts/index.js';
import { fmtPts } from './points.js';

const $ = (id) => document.getElementById(id);
const trackById = new Map(TRACKS.map((t) => [t.id, t]));
/** A layout's name (in capitals for signs) for a sentence: "NH-48 EXPRESSWAY" -> "NH-48 Expressway". */
const titleCase = (name) => name.split(' ').map((w) => (/\d/.test(w) || w.length < 2 ? w : w[0] + w.slice(1).toLowerCase())).join(' ');

/**
 * The city switch, and the unlock box for a locked city or track. Ownership
 * is permanent; browsing a locked one never spends points. Tracks are bought
 * one by one in their city's order: the box for one further down the line
 * says which comes first, and takes the player to it.
 */
export class CityUnlockUI {
  /** onUnlock(cityId) / onTrackUnlock(trackId): after a purchase. */
  constructor({ profile, audio, onUnlock, onTrackUnlock }) {
    this.profile = profile;
    this.audio = audio;
    this.onUnlock = onUnlock;
    this.onTrackUnlock = onTrackUnlock;
    this.root = $('cityUnlock');
    this.buttons = new Map();
    this.item = null; // { kind: 'city' | 'track', id } while the box is open
    this.opener = null; // the button that opened it (its aria-expanded)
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
    // (four or five cities still in one row, their names a little smaller, five's smaller still; past five, two rows)
    tabs.classList.toggle('four', CITIES.length === 4 || CITIES.length === 5);
    tabs.classList.toggle('five', CITIES.length === 5);
    tabs.classList.toggle('many', CITIES.length > 5);
    for (const id of ['cityUnlockClose', 'cityUnlockBack']) $(id).addEventListener('click', () => this.close());
    $('cityUnlockBuy').addEventListener('click', () => this.buy());
    this.root.addEventListener('click', (e) => { if (e.target === this.root) this.close(); });
    this.root.addEventListener('keydown', (e) => {
      e.stopPropagation(); // Enter/Space operate dialog buttons, never Start Race.
      if (e.code === 'KeyP') { e.preventDefault(); this.close(); }
    });
    this.root.addEventListener('close', () => {
      if (this.root.open) return; // An older close event may follow an immediate reopen.
      this._collapse();
      this.item = null;
    });
    this.refresh();
  }

  get isOpen() { return this.root.open; }

  /** The city that is open, for code that only knows cities. */
  get city() {
    return this.item?.kind === 'city' ? CITIES.find((c) => c.id === this.item.id) : null;
  }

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
    if (this.item) this.render();
  }

  /** The box for a locked city. */
  open(id) {
    const city = CITIES.find((city) => city.id === id);
    if (!city || this.profile.ownsCity(id) || this.isOpen) return;
    this._show({ kind: 'city', id }, this.buttons.get(id));
  }

  /** The box for a locked track (opener: the button tapped, if any). */
  openTrack(id, opener = null) {
    if (!trackById.has(id) || this.profile.ownsTrack(id)) return;
    if (this.isOpen) {
      // (from the box itself: the track to buy first)
      this.item = { kind: 'track', id };
      this.render();
      this._focusAction();
      return;
    }
    this._show({ kind: 'track', id }, opener);
  }

  _show(item, opener) {
    this.item = item;
    this.opener = opener || null;
    this.audio.init();
    this.audio.click();
    this.render();
    this.opener?.setAttribute('aria-expanded', 'true');
    this.root.showModal();
    this._focusAction();
  }

  _focusAction() {
    ($('cityUnlockBuy').disabled ? $('cityUnlockBack') : $('cityUnlockBuy')).focus();
  }

  render() {
    if (this.item?.kind === 'track') return this._renderTrack();
    const { id, name } = this.city;
    const cost = this.profile.cityCost(id);
    const needed = Math.max(0, cost - this.profile.points);
    const first = trackById.get(cityLadder(id)[0]);
    $('cityUnlockTitle').textContent = `UNLOCK ${name.toUpperCase()}`;
    const more = cityLadder(id).length - 1;
    $('cityUnlockDescription').textContent = `Unlock ${name} and its Grand Prix. ${first?.short || 'Its first track'} comes with it${more > 0 ? `; the other ${more} track${more === 1 ? '' : 's'} there unlock one by one with points` : ''}.`;
    $('cityUnlockKind').textContent = 'City unlock';
    $('cityUnlockPrice').textContent = fmtPts(cost);
    $('cityUnlockBalance').textContent = fmtPts(this.profile.points);
    $('cityUnlockNote').textContent = needed ? `Earn ${fmtPts(needed)} more points from races and challenges.` : `One purchase: ${name} is yours, starting with ${first?.short || 'its first track'}.`;
    $('cityUnlockBuy').disabled = needed > 0;
    $('cityUnlockBuy').textContent = `UNLOCK · ${fmtPts(cost)}`;
  }

  _renderTrack() {
    const { id } = this.item;
    const t = trackById.get(id);
    const city = CITIES.find((c) => c.id === t.city);
    const cost = this.profile.trackCost(id);
    const blocker = this.profile.trackBlocker(id);
    const needed = Math.max(0, cost - this.profile.points);
    const cityLocked = !this.profile.ownsCity(t.city);
    $('cityUnlockTitle').textContent = `UNLOCK ${t.short.toUpperCase()}`;
    $('cityUnlockDescription').textContent = `${titleCase(t.name)}, ${city.name}. Race it whenever you like, and pick it when you host friends online.`;
    $('cityUnlockKind').textContent = 'Track unlock';
    $('cityUnlockPrice').textContent = fmtPts(cost);
    $('cityUnlockBalance').textContent = fmtPts(this.profile.points);
    const buy = $('cityUnlockBuy');
    if (cityLocked) {
      $('cityUnlockNote').textContent = `Unlock ${city.name} first.`;
      buy.disabled = true;
      buy.textContent = 'LOCKED';
    } else if (blocker) {
      // one by one: this one waits for the next in line
      const first = trackById.get(blocker);
      $('cityUnlockNote').textContent = `Tracks unlock one by one: ${first.short} comes first (${fmtPts(this.profile.trackCost(blocker))} points).`;
      buy.disabled = false;
      buy.textContent = `SEE ${first.short.toUpperCase()}`;
    } else {
      $('cityUnlockNote').textContent = needed ? `Earn ${fmtPts(needed)} more points from races and challenges.` : 'One purchase. Yours to race, and to host online.';
      buy.disabled = needed > 0;
      buy.textContent = `UNLOCK · ${fmtPts(cost)}`;
    }
  }

  buy() {
    const item = this.item;
    if (!item) return;
    if (item.kind === 'track') {
      const blocker = this.profile.trackBlocker(item.id);
      if (blocker) {
        this.audio.click();
        this.openTrack(blocker); // (the box now shows the one to buy first)
        return;
      }
      if (!this.profile.unlockTrack(item.id)) {
        this.audio.denied();
        this.render();
        return;
      }
      this.close();
      this.audio.unlockFanfare();
      this.refresh();
      this.onTrackUnlock?.(item.id);
      return;
    }
    if (!this.profile.unlockCity(item.id)) {
      this.audio.denied();
      this.render();
      return;
    }
    this.close();
    this.audio.unlockFanfare();
    this.refresh();
    this.onUnlock(item.id);
  }

  _collapse() {
    if (this.item?.kind === 'city') this.buttons.get(this.item.id)?.setAttribute('aria-expanded', 'false');
    this.opener?.setAttribute('aria-expanded', 'false');
    this.opener = null;
  }

  close() {
    if (!this.isOpen) return;
    this._collapse();
    this.item = null;
    this.root.close();
  }
}
