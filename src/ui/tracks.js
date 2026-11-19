import { TRACKS, cityLadder } from '../track/layouts/index.js';
import { fmtPts } from './points.js';

const byId = new Map(TRACKS.map((t) => [t.id, t]));
/** A track's name on its button: the short tag where there is one (as in the lobby). */
export const trackLabel = (id) => byId.get(id)?.tag || byId.get(id)?.short || id;

/**
 * The home screen's track row: every track of the city, in buying order.
 * An owned one is picked for the next race; a locked one opens the unlock
 * box. Only the next one in line shows its price (tracks are bought one by
 * one); the ones after it show just the lock.
 */
export class TrackRowUI {
  /** onPick(id): an owned track tapped; onLocked(id, button): a locked one. */
  constructor({ profile, root, onPick, onLocked }) {
    this.profile = profile;
    this.root = root;
    this.city = null;
    this.selected = null;
    this.buttons = new Map();
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !root.contains(b)) return;
      const id = b.dataset.v;
      if (this.profile.ownsTrack(id)) onPick(id);
      else onLocked(id, b);
    });
  }

  /** Show a city's tracks (rebuilt when the city changes) with `selected` picked. */
  render(city, selected = this.selected) {
    if (city !== this.city) {
      this.city = city;
      this.buttons.clear();
      const ids = cityLadder(city);
      this.root.replaceChildren(...ids.map((id) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.v = id;
        const name = document.createElement('span');
        name.className = 'tr-name';
        name.textContent = trackLabel(id);
        const lock = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        lock.setAttribute('aria-hidden', 'true');
        lock.classList.add('tr-lock');
        lock.innerHTML = '<use href="#i-lock" />';
        const price = document.createElement('span');
        price.className = 'tr-price';
        b.append(name, lock, price);
        this.buttons.set(id, b);
        return b;
      }));
      // five (Delhi) wrap as three and two, like the lobby's
      this.root.classList.toggle('many', ids.length > 4);
    }
    this.selected = selected;
    this.refresh();
  }

  /** Locks, prices and the pick (after a purchase, or the wallet changing). */
  refresh() {
    const pr = this.profile;
    const next = pr.nextTrack(this.city);
    for (const [id, b] of this.buttons) {
      const t = byId.get(id);
      const owned = pr.ownsTrack(id);
      const cost = pr.trackCost(id);
      const isNext = !owned && id === next;
      const on = owned && id === this.selected;
      b.classList.toggle('on', on);
      b.classList.toggle('track-locked', !owned);
      b.classList.toggle('track-next', isNext);
      b.classList.toggle('track-ready', isNext && pr.points >= cost);
      b.querySelector('.tr-lock').classList.toggle('hidden', owned);
      const price = b.querySelector('.tr-price');
      price.innerHTML = isNext ? `<svg class="coin" aria-hidden="true"><use href="#i-coin" /></svg>${fmtPts(cost)}` : '';
      price.classList.toggle('hidden', !isNext);
      if (owned) {
        b.setAttribute('aria-pressed', String(on));
        b.removeAttribute('aria-haspopup');
        b.setAttribute('aria-label', t.short);
        b.title = t.name;
      } else {
        b.removeAttribute('aria-pressed');
        b.setAttribute('aria-haspopup', 'dialog');
        const why = isNext ? `unlock for ${fmtPts(cost)} Rush points` : `unlock ${byId.get(next)?.short || 'the one before'} first`;
        b.setAttribute('aria-label', `${t.short}, locked: ${why}`);
        b.title = isNext ? `Unlock ${t.short} · ${fmtPts(cost)} points` : `Unlock ${byId.get(next)?.short} first`;
      }
    }
  }
}
