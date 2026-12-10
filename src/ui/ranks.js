import { TRACKS } from '../track/layouts/index.js';
import { LIVERIES } from '../vehicles/liveries.js';
import { fmtTime } from './hud.js';
import { autoSticker } from './book.js';
import { boxTime } from '../progress/comeback.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const byLivery = new Map(LIVERIES.map((lv) => [lv.id, lv]));
let regionNames = null;

/** A country code's name ('IN' → 'India'). */
export function countryName(code) {
  if (!code) return '';
  try {
    regionNames ||= new Intl.DisplayNames(['en'], { type: 'region' });
    return regionNames.of(code) || code;
  } catch {
    return code;
  }
}

/** A racer's country: the drawn flag for the game's countries, its code otherwise. */
const flagOf = (code) => (code === 'IN' || code === 'ID' ? `<i class="flag ${code.toLowerCase()}" title="${esc(countryName(code))}"></i>` : `<em class="cc" title="${esc(countryName(code))}">${esc(code || '··')}</em>`);

/** "3d 4h", "5h 12m", "40m": till the boards start again. */
function untilText(ms) {
  const h = Math.floor(ms / 3600000);
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return h ? `${h}h ${Math.floor((ms % 3600000) / 60000)}m` : boxTime(ms).replace(/:\d\d$/, 'm');
}

/**
 * The Ranks screen (the home's Ranks): this week's best laps on a track,
 * world-wide or in the player's country, their own row pinned under the list
 * when it is further down. tracks(): the tracks to pick from (owned ones);
 * pick(): the one to open on; onRace(id): RACE IT.
 */
export class RanksUI {
  constructor({ ranks, tracks, pick, nick, onRace, audio, store }) {
    this.ranks = ranks;
    this.tracks = tracks;
    this.pick = pick;
    this.nick = nick;
    this.onRace = onRace;
    this.audio = audio;
    this.store = store;
    this.el = $('ranksPop');
    this.track = null;
    this.scope = 'world';
    this.ask = 0; // (a later answer wins: tapping through tracks)
    $('ranksClose').addEventListener('click', () => this.close());
    $('ranksGo').addEventListener('click', () => {
      this.close();
      this.onRace(this.track);
    });
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) return this.close();
      const t = e.target.closest('[data-track]');
      if (t) return this._show(t.dataset.track, this.scope);
      const s = e.target.closest('[data-scope]');
      if (s) return this._show(this.track, s.dataset.scope);
      if (e.target.closest('[data-retry]')) this._show(this.track, this.scope, true);
    });
    $('ranksNew').hidden = !!store('ranksSeen');
  }

  get shown() {
    return !this.el.classList.contains('hidden');
  }

  open() {
    this.audio?.init();
    this.audio?.click();
    this.store('ranksSeen', 1);
    $('ranksNew').hidden = true;
    const ids = this.tracks();
    const want = this.pick();
    $('ranksTracks').innerHTML = ids.map((id) => `<button class="rk-track" data-track="${id}">${esc(TRACKS.find((t) => t.id === id)?.short || id)}</button>`).join('');
    $('ranksYou').textContent = `You race as ${this.nick()}`;
    this.el.classList.remove('hidden');
    this._show(ids.includes(want) ? want : ids[0], this.scope);
  }

  close() {
    if (!this.shown) return;
    this.audio?.click();
    this.el.classList.add('hidden');
  }

  async _show(track, scope, fresh = false) {
    this.track = track;
    this.scope = scope;
    for (const b of $('ranksTracks').children) b.classList.toggle('on', b.dataset.track === track);
    $('ranksTracks').querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    for (const b of $('ranksScope').querySelectorAll('[data-scope]')) b.classList.toggle('on', b.dataset.scope === scope);
    $('ranksGo').querySelector('small').textContent = TRACKS.find((t) => t.id === track)?.short || '';
    const list = $('ranksList');
    list.innerHTML = '<li class="rk-note">Loading…</li>';
    $('ranksMe').innerHTML = '';
    const ask = ++this.ask;
    let data;
    try {
      data = await this.ranks.board(track, scope, { fresh });
    } catch {
      if (ask !== this.ask) return;
      list.innerHTML = '<li class="rk-note">Ranks need an internet connection. <button class="chal-go" data-retry>RETRY</button></li>';
      return;
    }
    if (ask !== this.ask) return;
    const country = $('ranksScope').querySelector('[data-scope="country"]');
    country.innerHTML = data.country ? `${flagOf(data.country)}${esc(countryName(data.country).toUpperCase())}` : 'MY COUNTRY';
    $('ranksSub').textContent = `WEEKLY BEST LAP · NEW WEEK IN ${untilText(data.resetsIn).toUpperCase()}`;
    if (!data.rows.length) {
      list.innerHTML = `<li class="rk-note">${scope === 'country' && !data.country ? 'Can’t tell which country you’re in.' : 'No laps yet this week. Set the first!'}</li>`;
    } else list.innerHTML = data.rows.map((r) => this._row(r)).join('');
    const pinned = data.me && !data.rows.some((r) => r.me);
    $('ranksMe').innerHTML = pinned ? `<ol class="ranks-list">${this._row(data.me)}</ol>` : data.me ? '' : `<p class="rk-hint">Race ${esc(TRACKS.find((t) => t.id === track)?.short || '')} to get on this board</p>`;
    list.querySelector('.me')?.scrollIntoView({ block: 'nearest' });
  }

  _row(r) {
    const lv = byLivery.get(r.auto);
    return `<li class="${r.me ? 'me' : ''}${r.rank <= 3 ? ` top top${r.rank}` : ''}"><b class="rk-n">${r.rank}</b>${flagOf(r.country)}<span class="rk-name">${esc(r.nick)}${r.me ? ' <em>YOU</em>' : ''}</span>${lv ? autoSticker(lv) : '<span class="sticker"></span>'}<span class="rk-time">${fmtTime(r.ms / 1000)}</span></li>`;
  }
}
