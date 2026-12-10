import { CITIES, TRACKS, cityLadder, COUNTRIES, SOON_COUNTRIES, countryOf, countryCities } from '../track/layouts/index.js';
import { fmtPts } from './points.js';
import { centreIn } from './tracks.js';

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
    // the cities: stops on the route, a country's at a time (the country tabs above them)
    const tabs = document.querySelector('#menu [data-opt="city"]');
    this.stops = tabs;
    tabs.replaceChildren(...CITIES.map((city) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'stop';
      button.dataset.v = city.id;
      button.dataset.country = city.country || 'in';
      const th = document.createElement('span');
      th.className = 'th';
      th.style.backgroundImage = `url(img/cities/${city.id}.jpg)`;
      const name = document.createElement('span');
      name.textContent = city.name;
      const tag = document.createElement('small');
      button.append(th, name, tag);
      this.buttons.set(city.id, button);
      return button;
    }));
    this.country = null;
    this.countryTabs = $('countryTabs');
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

  /**
   * The country tabs (a tab a country with cities, then "more soon"), the one
   * showing picked: its cities are the stops. home: the player's own country
   * (marked HOME). onCountry(id): a tab tapped.
   */
  renderCountries(country, { home, onCountry } = {}) {
    if (onCountry) this.onCountry = onCountry;
    this.country = country;
    const el = this.countryTabs;
    if (!el) return;
    if (!el.childElementCount) {
      // (the player's own country first: India for a player in India, Indonesia for one there)
      const order = [...COUNTRIES].sort((a, b) => (b.id === home) - (a.id === home));
      el.replaceChildren(...order.map((k) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ctab';
        b.dataset.v = k.id;
        b.innerHTML = `<i class="flag ${k.id}" aria-hidden="true"></i><span></span><em class="home-tag" hidden>HOME</em>`;
        b.querySelector('span').textContent = k.name.toUpperCase();
        b.addEventListener('click', () => this.onCountry?.(k.id));
        return b;
      }));
      if (SOON_COUNTRIES.length) {
        const soon = document.createElement('span');
        soon.className = 'ctab soon';
        soon.title = `Coming: ${SOON_COUNTRIES.join(', ')}`;
        soon.innerHTML = '<svg aria-hidden="true"><use href="#i-globe" /></svg>MORE SOON';
        el.append(soon);
      }
    }
    for (const b of el.querySelectorAll('button.ctab')) {
      const on = b.dataset.v === country;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
      b.querySelector('.home-tag').hidden = b.dataset.v !== home;
    }
    for (const [id, b] of this.buttons) b.classList.toggle('away', countryOf(id) !== country);
  }

  refresh(selected) {
    for (const city of CITIES) {
      const button = this.buttons.get(city.id);
      const owned = this.profile.ownsCity(city.id);
      const cost = this.profile.cityCost(city.id);
      button.classList.toggle('city-locked', !owned);
      button.classList.toggle('city-ready', !owned && this.profile.points >= cost);
      const tag = button.querySelector('small');
      const free = owned && countryCities(countryOf(city.id))[0]?.id === city.id;
      tag.className = free ? 'free' : '';
      tag.innerHTML = owned ? (free ? 'FREE' : '') : `<svg aria-hidden="true"><use href="#i-lock" /></svg>${fmtPts(cost)}`;
      tag.hidden = owned && !free;
      button.setAttribute('aria-label', owned ? city.name : `${city.name}, locked: ${fmtPts(cost)} coins`);
      button.title = owned ? city.name : `${city.name} · ${fmtPts(cost)} coins`;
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
    // (a new city picked: its stop to the middle of the row, the ones either side of it showing)
    if (selected && selected !== this.revealed) {
      this.revealed = selected;
      const b = this.buttons.get(selected);
      requestAnimationFrame(() => centreIn(b?.parentElement, b));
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
    $('cityUnlockTitle').textContent = name.toUpperCase();
    const more = cityLadder(id).length - 1;
    $('cityUnlockDescription').textContent = `${first?.short || 'Its first track'} comes with it${more > 0 ? `, then ${more} more to buy` : ''}.`;
    $('cityUnlockKind').textContent = 'City';
    $('cityUnlockPrice').textContent = fmtPts(cost);
    $('cityUnlockBalance').textContent = fmtPts(this.profile.points);
    $('cityUnlockNote').textContent = needed ? `${fmtPts(needed)} more coins to go` : '';
    $('cityUnlockBuy').disabled = needed > 0;
    $('cityUnlockBuy').textContent = `BUY · ${fmtPts(cost)}`;
  }

  _renderTrack() {
    const { id } = this.item;
    const t = trackById.get(id);
    const city = CITIES.find((c) => c.id === t.city);
    const cost = this.profile.trackCost(id);
    const blocker = this.profile.trackBlocker(id);
    const needed = Math.max(0, cost - this.profile.points);
    const cityLocked = !this.profile.ownsCity(t.city);
    $('cityUnlockTitle').textContent = t.short.toUpperCase();
    $('cityUnlockDescription').textContent = `${titleCase(t.name)}, ${city.name}.`;
    $('cityUnlockKind').textContent = 'Track';
    $('cityUnlockPrice').textContent = fmtPts(cost);
    $('cityUnlockBalance').textContent = fmtPts(this.profile.points);
    const buy = $('cityUnlockBuy');
    if (cityLocked) {
      $('cityUnlockNote').textContent = `Buy ${city.name} first`;
      buy.disabled = true;
      buy.textContent = 'LOCKED';
    } else if (blocker) {
      // one by one: this one waits for the next in line
      const first = trackById.get(blocker);
      $('cityUnlockNote').textContent = `One at a time: ${first.short} first (${fmtPts(this.profile.trackCost(blocker))})`;
      buy.disabled = false;
      buy.textContent = `SEE ${first.short.toUpperCase()}`;
    } else {
      $('cityUnlockNote').textContent = needed ? `${fmtPts(needed)} more coins to go` : '';
      buy.disabled = needed > 0;
      buy.textContent = `BUY · ${fmtPts(cost)}`;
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
