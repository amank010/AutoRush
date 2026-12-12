import { LIVERIES, liveryOffered } from '../vehicles/liveries.js';
import { fmtPts } from './points.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * An auto from the side as a small sticker in a livery's colours: canopy,
 * open cabin, body with its stripe, two wheels. Locked autos are drawn dark.
 */
export function autoSticker(lv, locked = false) {
  const c = locked
    ? { roof: '#3a2c5c', body: '#30244e', stripe: '#3a2c5c', seat: '#251a40', rim: '#4a3c6c' }
    : { roof: lv.roof, body: lv.body, stripe: lv.stripe, seat: lv.seat, rim: lv.rim || '#cfd3da' };
  return `<svg class="sticker" viewBox="0 0 64 40" aria-hidden="true">
<path d="M10 19V11c0-3.4 2.4-5.6 6-5.6h25c3.6 0 6.2 1.7 7.6 4.6L52 18z" fill="${c.roof}"/>
<path d="M14 18.5v-7.6c0-1.3.9-2 2.1-2H28v10.1z" fill="#1a1130"/>
<path d="M31 18.5V8.9h10c1.6 0 2.8.7 3.6 2.1l3.8 7.5z" fill="#9fd4ff" opacity=".75"/>
<path d="M15.5 18.5v-5.2c0-1 .7-1.6 1.6-1.6h7.4c1 0 1.6.6 1.6 1.6v5.2z" fill="${c.seat}"/>
<path d="M6 30v-8.2C6 19.6 7.6 18 9.8 18h40.6c3.1 0 5.4 1.4 6.8 3.9l2.3 4.4c.6 1.1.5 2.3-.1 3.7z" fill="${c.body}"/>
<path d="M6.3 23.6h53.2l.7 1.5H6.3z" fill="${c.stripe}"/>
<circle cx="16.5" cy="31" r="5.6" fill="#140d24"/><circle cx="16.5" cy="31" r="2.2" fill="${c.rim}"/>
<circle cx="51" cy="31" r="5.6" fill="#140d24"/><circle cx="51" cy="31" r="2.2" fill="${c.rim}"/>
</svg>`;
}

/**
 * The auto collection book (Profile.BOOK): every auto this build offers, in
 * colour once owned, and the coins for owning 3, 5, 7 and all of them.
 * onClaim(step, button): a step's coins were just paid. onPick(index): show
 * that auto on the home.
 */
export class BookUI {
  constructor({ profile, onClaim, onPick, audio }) {
    this.profile = profile;
    this.onClaim = onClaim;
    this.onPick = onPick;
    this.audio = audio;
    this.el = $('bookPop');
    $('bookBtn').addEventListener('click', () => this.open());
    $('bookClose').addEventListener('click', () => this.close());
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) return this.close();
      const claim = e.target.closest('[data-claim]');
      if (claim) return this._claim(+claim.dataset.claim, claim);
      const auto = e.target.closest('[data-auto]');
      if (auto) {
        this.close();
        this.onPick(+auto.dataset.auto);
      }
    });
  }

  get shown() {
    return !this.el.classList.contains('hidden');
  }

  open() {
    this.audio?.init();
    this.audio?.click();
    this.render();
    this.el.classList.remove('hidden');
  }

  close() {
    if (!this.shown) return;
    this.audio?.click();
    this.el.classList.add('hidden');
  }

  /** The book button on the home's auto plate: autos owned, a dot when a step can be claimed. */
  refresh() {
    const { owned, total } = this.profile.autoCount();
    $('bookN').textContent = `${owned}/${total}`;
    $('bookBtn').classList.toggle('has-dot', this.profile.bookReady() > 0);
    $('bookBtn').setAttribute('aria-label', `Auto collection: ${owned} of ${total} autos`);
    if (this.shown) this.render();
  }

  render() {
    const pr = this.profile;
    const { owned, total } = pr.autoCount();
    $('bookTitle').textContent = `${owned} / ${total} AUTOS`;
    $('bookAutos').innerHTML = LIVERIES.map((lv, i) => {
      if (!liveryOffered(lv, (id) => pr.owns(id))) return '';
      const has = pr.owns(lv.id);
      const tag = has ? '<small class="own">OWNED</small>' : `<small><svg><use href="#i-lock"/></svg>${fmtPts(lv.price)}</small>`;
      return `<li><button class="book-auto${has ? '' : ' locked'}" data-auto="${i}">${autoSticker(lv, !has)}<b>${esc(lv.name)}</b>${tag}</button></li>`;
    }).join('');
    let claimId = false;
    $('bookSteps').innerHTML = pr.bookSteps().map((s) => {
      const cls = s.paid ? 'paid' : s.ready ? 'ready' : '';
      let end;
      if (s.paid) end = '<svg class="bk-ok"><use href="#i-check"/></svg>';
      else if (s.ready) {
        end = `<button class="chal-go" data-claim="${s.i}"${claimId ? '' : ' id="bookClaim"'}>CLAIM</button>`;
        claimId = true;
      } else end = `<em>${s.autos - owned} MORE</em>`;
      return `<li class="${cls}"><b>${s.all ? 'ALL' : s.autos}</b><span>AUTOS</span><i class="coin-i"></i><strong>${fmtPts(s.coins)}</strong>${end}</li>`;
    }).join('');
  }

  _claim(i, btn) {
    const rect = btn.getBoundingClientRect();
    const step = this.profile.claimBook(i);
    if (!step) return;
    this.render();
    this.onClaim(step, rect);
  }
}
