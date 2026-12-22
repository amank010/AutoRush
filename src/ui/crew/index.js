/**
 * Crews: the menu's Crew (our own site and the Android app, where players can
 * sign in; the API must keep wallets for a crew to have anything to count).
 * main.js mounts it once the game is up. The rules are progress/crewRules.js,
 * the server's side api/src/routes/crews.js.
 *
 * One pop-up, a few views: FIND A CREW (search, kinds, this week's top), a
 * crew (its week's goal, who's best at what, everyone's table, its news),
 * making or changing one, joining one (under which name), and MORE (your name
 * here, the invite link, leaving).
 */
import './crew.css';
import { LIVERIES } from '../../vehicles/liveries.js';
import { ABOUT_MAX, CREST_COLORS, CREST_SHAPES, CREW_MAX, JOIN_BY, KINDS, MEMBER_NAME_MAX, NAME_MAX, NAME_MIN, ROLE_LABEL, TAG_MAX, cleanTag, mayRemove, runs, tagFrom, tagOk } from '../../progress/crewRules.js';
import { store } from '../../core/storage.js';
import { wantCrew, wantedCrew } from '../../core/crewLink.js';
import { track } from '../../core/gtag.js';
import { autoSticker } from '../book.js';
import { fmtPts } from '../points.js';
import { countryName } from '../ranks.js';
import { fitPanel, watchPanels } from '../fit.js';
import { crest } from './crest.js';
import { CrewClient } from './CrewClient.js';

const SITE = 'https://autorush.autos';
const isPin = (pin) => /^\d{4}$/.test(pin);
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const icon = (id, cls = '') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const byLivery = new Map(LIVERIES.map((lv) => [lv.id, lv]));
const kindLabel = (id) => KINDS.find((k) => k.id === id)?.label ?? '';
const many = (n, one, more = `${one}s`) => `${fmtPts(n)} ${n === 1 ? one : more}`;
const coins = (n) => `<i class="coin-i"></i>${fmtPts(n)}`;

/** "just now", "12 min ago", "3 h ago", "2 days ago". */
export function ago(at, now = Date.now()) {
  const s = Math.max(0, (now - at) / 1000);
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return many(Math.round(s / 86400), 'day') + ' ago';
}
/** "3d 4h" till the week ends. */
const until = (ms) => {
  const h = Math.max(0, Math.floor(ms / 3600000));
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h ? `${h}h` : 'under 1h';
};

/** What the table can be put in order of: { id, label, of(member, week) }. */
export const SORTS = [
  { id: 'coins', label: 'COINS', of: (m, week) => (week ? m.week.points : m.all.earned) },
  { id: 'races', label: 'RACES', of: (m, week) => (week ? m.week.races : m.all.races) },
  { id: 'wins', label: 'WINS', of: (m, week) => (week ? m.week.wins : m.all.wins) },
  { id: 'autos', label: 'AUTOS', of: (m) => m.autos },
];
/** The members in that order, the same numbers in the same place. [{ m, rank }] */
export function ordered(members, sort, week) {
  const of = SORTS.find((s) => s.id === sort).of;
  const by = [...members].sort((a, b) => of(b, week) - of(a, week) || b.all.earned - a.all.earned || a.name.localeCompare(b.name));
  let rank = 0;
  return by.map((m, i) => {
    if (!i || of(m, week) !== of(by[i - 1], week)) rank = i + 1;
    return { m, rank };
  });
}

/** One line of a crew's news. */
export function newsLine(f) {
  const who = `<b>${esc(f.name)}</b>`;
  switch (f.kind) {
    case 'made':
      return `${who} made the crew`;
    case 'join':
      return `${who} joined`;
    case 'left':
      return `${who} left`;
    case 'out':
      return `${who} was taken out of the crew`;
    case 'role':
      return f.data?.role === 'leader' ? `${who} leads the crew now` : f.data?.role === 'co' ? `${who} is a co-leader now` : `${who} is a member again`;
    case 'auto':
      return `${who} got the <b>${esc(byLivery.get(f.data?.auto)?.name ?? 'new auto')}</b>`;
    case 'races':
      return `${who} has finished <b>${fmtPts(f.data?.n ?? 0)}</b> races`;
    case 'goal':
      return 'The crew made the week’s goal!';
    case 'call':
      return `${who} opened a room for the crew`;
    default:
      return '';
  }
}
const NEWS_ICON = { made: 'flag', join: 'friends', left: 'friends', out: 'friends', role: 'crown', auto: 'auto', races: 'flag', goal: 'crew', call: 'friends' };

export class CrewUI {
  /**
   * service: account/index.js AccountService. game: the running Game.
   * signIn(): open the account box (a player who isn't signed in wants to join).
   */
  constructor({ service, game, signIn }) {
    this.service = service;
    this.game = game;
    this.signIn = signIn;
    this.client = new CrewClient({ api: service.api });
    this.nav = $('navCrew');
    this.view = 'find';
    this.sort = 'coins';
    this.week = true;
    this.tab = 'board';
    this.find = { q: '', kind: '', list: null, ranked: false };
    this.calling = 0; // (RACE TOGETHER: the room being opened is the crew's, from this moment)
    this.ask = 0; // (the last question asked wins)
    this._build();
    this.nav.addEventListener('click', () => this.open());
    service.on('change', () => this._sessionChanged());
    game.onOwnRoom = (room) => this._roomOpened(room);
    if (service.wallet) service.wallet.onCrew = (crew) => this._raced(crew);
    if (game.params?.get('crew')) this._cleanUrl(); // (kept already: core/crewLink.js)
    this._offer();
  }

  /** The menu's Crew shows once the API is known to have crews. */
  _offer() {
    const show = (config) => {
      const on = !!config?.crews;
      this.nav.classList.toggle('hidden', !on);
      $('menu').classList.toggle('has-crew', on);
      $('crewNew').classList.toggle('hidden', !!store('crewSeen') || !!this.client.known);
      if (on) this._atStart();
    };
    if (this.service.config) show(this.service.config);
    else this.service.loadConfig({ timeoutMs: 8000 }).then(show);
  }

  get shown() {
    return !this.el.classList.contains('hidden');
  }

  _cleanUrl() {
    try {
      const url = new URL(location.href);
      url.searchParams.delete('crew');
      history.replaceState(history.state, '', url);
    } catch {
      /* sandboxed */
    }
  }

  /** Once the home is quiet: the crew they came for (a link, or joining before they signed in); else a member's crew is asked for, for the dot. */
  _atStart() {
    if (this.started) return;
    this.started = true;
    const want = wantedCrew();
    if (want) return this._whenQuiet(() => this.open(want));
    if (!this.service.signedIn) return;
    setTimeout(() => {
      if (this.shown) return;
      this.client.mine().then((d) => this._dot(d), () => {});
    }, 2500);
  }

  /** then(), once the home is up with nothing else over it (after a race too, if one is on). */
  _whenQuiet(then) {
    const g = this.game;
    if (g.state === 'menu' && g.booted && g._quiet?.() && !g.guide?.talking && !g.tour?.active) then();
    else setTimeout(() => this._whenQuiet(then), 400);
  }

  _dot(d = this.client.data) {
    const on = !!d?.crew && (d.goal?.pays?.length > 0 || d.calls?.some((c) => c.mid !== d.me?.mid) || d.requests?.length > 0);
    this.nav.classList.toggle('has-dot', on);
  }

  _sessionChanged() {
    if (!this.service.signedIn) {
      this.client.forget();
      this._dot(null);
    }
    // (signed in to join one: back to it)
    if (this.shown) this.open(this.service.signedIn && this.view === 'crew' && this.by ? this.by : {});
  }

  // ---------------------------------------------------------------- the box

  _build() {
    this.el = document.createElement('div');
    this.el.id = 'crewPop';
    this.el.className = 'screen hidden cb-pop';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.setAttribute('aria-label', 'Crew');
    this.el.innerHTML = '<div class="panel cb-panel crew-panel" id="crewPanel"></div>';
    // (beside the other pop-ups: over the home, under a dialog)
    $('ranksPop').after(this.el);
    this.panel = $('crewPanel');
    watchPanels();
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) return this.close();
      const b = e.target.closest('[data-do]');
      if (b && !b.disabled) this._do(b.dataset.do, b.dataset.v, b);
    });
    this.el.addEventListener('input', (e) => this._typed(e.target));
    // (keys typed here never reach the game: Enter would start a race)
    this.el.addEventListener('keydown', (e) => {
      if (!e.target.matches('input, textarea')) return;
      e.stopPropagation();
      if (e.key === 'Escape') e.target.blur();
      if (e.key === 'Enter' && e.target.matches('input')) {
        e.preventDefault();
        this.panel.querySelector('[data-enter]')?.click();
      }
    });
  }

  /** what: { invite } or { id } to look at one. */
  open(what = {}) {
    const g = this.game;
    if (!this.shown) {
      g.audio?.init();
      if (!what.invite) g.audio?.click();
      this.el.classList.remove('hidden');
    }
    store('crewSeen', 1);
    $('crewNew').classList.add('hidden');
    this.note = null;
    g.crewLink = false;
    if (what.invite || what.id) return this._look(what);
    if (this.service.signedIn) return this._mine();
    this._go('find');
    return this._load();
  }

  close() {
    if (!this.shown) return;
    if (this.service.signedIn) wantCrew(null); // (they saw it and went on)
    this.game.audio?.click();
    this.el.classList.add('hidden');
    this.ask++;
  }

  _go(view) {
    this.view = view;
    this.sure = null;
    this.render();
  }

  /** An answer waited for: `then` only if nothing newer was asked meanwhile; a failure is said in the box. */
  async _wait(promise, then, { quiet = false } = {}) {
    const ask = ++this.ask;
    this.busy = !quiet;
    if (!quiet) this.render();
    try {
      const data = await promise;
      if (ask !== this.ask) return null;
      this.busy = false;
      then(data);
      return data;
    } catch (err) {
      if (ask !== this.ask) return null;
      this.busy = false;
      this.note = { bad: true, text: err.message || 'Something went wrong. Try again.' };
      if (err.code === 'no_crew') return this._mine();
      this.failed = err;
      this.render();
      return null;
    }
  }

  /** The player's own crew, or the search if they have none. */
  _mine() {
    this.view = this.client.data?.crew || this.client.known ? 'crew' : 'find';
    this.data = this.client.data?.crew ? this.client.data : null;
    return this._wait(this.client.mine(), (d) => {
      this.data = d;
      this._dot(d);
      if (d.crew) return this._go('crew');
      this._go('find');
      this._load();
    });
  }

  /** Someone else's crew (or one's own, by its link). by: { id } or { invite }. */
  _look(by) {
    this.view = 'crew';
    this.data = null;
    this.by = by;
    this.tab = 'board';
    return this._wait(this.client.one(by), (d) => {
      if (d.me) {
        wantCrew(null);
        this.data = this.client._mine(d);
        return this._go('crew');
      }
      this.data = d;
      this._go('crew');
    }).then((d) => d || !this.failed || wantCrew(null)); // (a dead link isn't tried again)
  }

  /** The list on the search, or the week's top crews. */
  _load({ quiet = false } = {}) {
    const f = this.find;
    return this._wait(
      this.client.list({ q: f.q, kind: f.kind, ranked: f.ranked, week: f.last ? 'last' : 'this' }),
      (d) => {
        f.list = d;
        this.render({ keep: true });
      },
      { quiet: quiet || !!f.list }
    );
  }

  // ---------------------------------------------------------------- what's on it

  render({ keep = false } = {}) {
    const box = this.panel;
    // (what is being typed, and how far down the list is, stay as they were)
    const at = keep && document.activeElement?.closest?.('#crewPanel') ? { id: document.activeElement.id, s: document.activeElement.selectionStart } : null;
    const top = keep ? box.querySelector('.cw-scroll')?.scrollTop : 0;
    const views = { find: () => this._find(), crew: () => this._crew(), form: () => this._form(), join: () => this._join(), more: () => this._more() };
    box.className = `panel cb-panel crew-panel in-${this.view}`;
    box.innerHTML = views[this.view]();
    if (this.note && this.view !== 'crew') box.querySelector('.cw-foot')?.insertAdjacentHTML('beforebegin', this._noteLine());
    fitPanel(box);
    if (top) box.querySelector('.cw-scroll').scrollTop = top;
    if (at?.id && $(at.id)) {
      $(at.id).focus({ preventScroll: true });
      try {
        $(at.id).setSelectionRange(at.s, at.s);
      } catch {
        /* not a text box */
      }
    }
  }

  _noteLine() {
    return this.note ? `<p class="cw-note${this.note.bad ? ' bad' : ''}" role="status">${esc(this.note.text)}</p>` : '';
  }

  _head(title, sub, { left = '', right = '' } = {}) {
    return `<header class="cw-head">${left}<div class="cw-title"><h2 class="ui-title">${title}</h2><p class="cw-sub">${sub}</p></div>${right}<button class="setup-close" data-do="close" data-pad-back aria-label="Close">×</button></header>`;
  }

  // ---- finding one

  _find() {
    const f = this.find;
    const mine = this.client.data?.crew;
    const rows = f.list?.crews;
    let list;
    if (!rows) list = this.failed && this.note ? '<li class="rk-note">Couldn’t load the crews. <button class="chal-go" data-do="retry">RETRY</button></li>' : '<li class="rk-note">Loading…</li>';
    else if (!rows.length) list = `<li class="rk-note">${f.q ? `No crew called “${esc(f.q)}” yet.${mine ? '' : ' <button class="chal-go" data-do="new">MAKE IT</button>'}` : f.ranked ? (f.last ? 'No crew raced last week.' : 'No crew has raced yet this week. Be the first!') : 'No crews here yet. Make the first one!'}</li>`;
    else list = rows.map((c, i) => this._row(c, i)).join('');
    const seg = (on, act, v, text) => `<button class="${on ? 'on' : ''}" data-do="${act}" data-v="${v}" aria-pressed="${on}">${text}</button>`;
    return (
      this._head(mine ? 'CREWS' : 'FIND YOUR CREW', mine ? 'Look around, or see who’s on top this week' : 'Race for your company, your college or your friends') +
      `<div class="rk-scope cw-seg">${seg(!f.ranked, 'ranked', '', `${icon('friends')}FIND A CREW`)}${seg(f.ranked, 'ranked', '1', `${icon('ranks')}TOP CREWS`)}</div>` +
      (f.ranked
        ? `<div class="cw-chips">${seg(!f.last, 'last', '', 'THIS WEEK')}${seg(!!f.last, 'last', '1', 'LAST WEEK')}<span class="cw-hint">${f.list && !f.last ? `Coins won in races · new week in ${until(f.list.resetsIn)}` : 'Coins won in races'}</span></div>`
        : `<label class="cw-search">${icon('search')}<input id="crewQ" type="search" enterkeyhint="search" autocomplete="off" spellcheck="false" maxlength="${NAME_MAX}" placeholder="Your company, college or crew’s name" aria-label="Find a crew by name" value="${esc(f.q)}"></label>
           <div class="cw-chips">${[{ id: '', label: 'All' }, ...KINDS].map((k) => seg(f.kind === k.id, 'kind', k.id, k.label.toUpperCase())).join('')}</div>`) +
      `<ul class="cw-list cw-scroll">${list}</ul>` +
      `<div class="rk-btns cw-foot">${mine ? '<button class="ui-btn ghost" data-do="mine">MY CREW</button>' : '<button class="ui-btn ghost" data-do="close">CLOSE</button><button class="ui-btn" data-do="new">MAKE A CREW</button>'}</div>`
    );
  }

  _row(c, i) {
    const f = this.find;
    const list = f.list;
    const mine = list.mine === c.id;
    const asked = list.asked?.includes(c.id);
    const full = c.size >= c.max;
    const how = mine ? '<em class="cw-you">YOURS</em>' : list.mine ? '' : asked ? '<em>ASKED</em>' : full ? '<em>FULL</em>' : c.joinBy === 'invite' ? `<em>${icon('lock')}INVITE</em>` : `<em class="cw-go">${c.joinBy === 'ask' ? 'ASK' : 'JOIN'}</em>`;
    const sub = `${kindLabel(c.kind)} · ${many(c.size, 'player')}${c.country ? ` · ${esc(countryName(c.country))}` : ''}`;
    return `<li><button class="cw-row${mine ? ' me' : ''}" data-do="look" data-v="${c.id}">${f.ranked ? `<b class="cw-n top${i + 1}">${i + 1}</b>` : ''}${crest(c)}<span class="cw-name"><b>${esc(c.name)}</b><small>${sub}</small></span><span class="cw-val">${c.points || f.ranked ? `<b>${coins(c.points)}</b><small>${many(c.races, 'race')} this week</small>` : ''}</span>${f.ranked ? '' : how}</button></li>`;
  }

  // ---- a crew

  _crew() {
    const d = this.data;
    if (!d?.crew) {
      const known = this.client.known;
      const wait = this.busy ? 'Loading…' : esc(this.note?.text ?? 'Couldn’t load the crew.');
      return this._head(known && !this.by?.id ? esc(known.name) : 'CREW', '', { left: known ? crest(known) : '' }) + `<p class="rk-note cw-wait">${wait}</p><div class="rk-btns cw-foot"><button class="ui-btn ghost" data-do="find">FIND A CREW</button>${this.busy ? '' : '<button class="ui-btn" data-do="again">RETRY</button>'}</div>`;
    }
    const c = d.crew;
    const mine = !!d.me;
    const sub = `${kindLabel(c.kind)} · ${c.size}/${c.max ?? CREW_MAX} players${d.rank ? ` · <b>#${d.rank}</b> this week` : ''}`;
    const right = mine
      ? `<button class="cw-act" data-do="invite">${icon('share')}<span>INVITE</span></button><button class="cw-act" data-do="more" aria-label="Your name, crew settings and leaving">${icon('gear')}${d.requests?.length ? `<i>${d.requests.length}</i>` : ''}</button>`
      : `<button class="cw-act" data-do="report" aria-label="Report this crew">${icon('flag')}<span>REPORT</span></button>`;
    const about = c.about ? `<p class="cw-about">${esc(c.about)}</p>` : '';
    return (
      this._head(esc(c.name), sub, { left: crest(c), right }) +
      about +
      this._noteLine() +
      (mine ? this._calls(d) + this._asking(d) : '') +
      this._goal(d) +
      (mine ? `<div class="rk-scope cw-seg">${[['board', 'ranks', 'PLAYERS'], ['news', 'cal', 'NEWS']].map(([id, ic, t]) => `<button class="${this.tab === id ? 'on' : ''}" data-do="tab" data-v="${id}" aria-pressed="${this.tab === id}">${icon(ic)}${t}</button>`).join('')}</div>` : '') +
      (mine && this.tab === 'news' ? this._news(d) : this._board(d)) +
      `<div class="rk-btns cw-foot">${mine ? `<button class="ui-btn ghost" data-do="find">OTHER CREWS</button>${this.game.mp ? '<button class="ui-btn" data-do="together">RACE TOGETHER<small>Opens a room for the crew</small></button>' : ''}` : this._joinButtons(d)}</div>`
    );
  }

  _joinButtons(d) {
    const c = d.crew;
    const back = `<button class="ui-btn ghost" data-do="find">BACK</button>`;
    if (d.elsewhere) return back + '<p class="cw-hint">You’re in another crew. Leave it first to join this one.</p>';
    if (d.asked) return back + '<button class="ui-btn ghost" data-do="unask">TAKE BACK MY REQUEST</button>';
    if (c.size >= c.max) return back + '<button class="ui-btn" disabled>FULL</button>';
    const invited = !!this.by?.invite;
    if (c.joinBy === 'invite' && !invited) return back + '<p class="cw-hint">By invite only: ask someone in it for the link.</p>';
    return back + `<button class="ui-btn" data-do="join" data-enter>${c.joinBy === 'ask' && !invited ? 'ASK TO JOIN' : 'JOIN'}</button>`;
  }

  _calls(d) {
    return d.calls
      .filter((c) => c.mid !== d.me.mid)
      .slice(0, 2)
      .map((c) => `<div class="cw-call">${icon('friends')}<span><b>${esc(c.name)}</b> has a room open <small>${ago(c.at)}</small></span><button class="chal-go" data-do="enter" data-v="${esc(c.pin)}">JOIN</button></div>`)
      .join('');
  }

  _asking(d) {
    return (d.requests ?? [])
      .slice(0, 3)
      .map((r) => `<div class="cw-call">${icon('friends')}<span><b>${esc(r.name)}</b> asks to join <small>${ago(r.at)}</small></span><button class="chal-go ghost" data-do="decline" data-v="${r.mid}">NO</button><button class="chal-go" data-do="accept" data-v="${r.mid}">LET IN</button></div>`)
      .join('');
  }

  _goal(d) {
    const g = d.goal;
    const f = Math.min(1, g.races / g.target);
    const pay = g.pays?.[0];
    let right;
    let say;
    if (!d.me) {
      right = `<span class="cw-pay">${coins(g.pay)}<small>EACH</small></span>`;
      say = g.done ? 'Goal made!' : `Finish ${g.target} races together this week`;
    } else if (pay != null) {
      right = `<button class="chal-go big" data-do="collect" data-v="${pay}">COLLECT ${coins(g.pay)}</button>`;
      say = pay === d.week ? 'Goal made! Your share is ready' : 'Last week’s share is still yours';
    } else {
      right = `<span class="cw-pay">${g.claimed ? icon('check') : coins(g.pay)}<small>${g.claimed ? 'COLLECTED' : 'EACH'}</small></span>`;
      const left = Math.max(0, g.need - g.mine);
      say = left ? `Finish ${many(left, 'more race')} yourself for a share` : g.claimed ? `New goal in ${until(d.resetsIn)}` : 'You’ve earned a share. Get the crew racing!';
    }
    return `<section class="cw-goal${g.done ? ' done' : ''}"><div><h3>THIS WEEK’S GOAL <b>${fmtPts(g.races)}/${fmtPts(g.target)}</b> races</h3><div class="cw-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${g.target}" aria-valuenow="${Math.min(g.races, g.target)}"><i style="width:${(f * 100).toFixed(1)}%"></i></div><p>${say}</p></div>${right}</section>`;
  }

  /** The three titles: this week's top racer, who has raced the most, who has the most autos. */
  _tops(d) {
    const top = (sort, week) => {
      const [first] = ordered(d.members, sort, week);
      return first && SORTS.find((s) => s.id === sort).of(first.m, week) > 0 ? first.m : null;
    };
    const cards = [
      ['TOP THIS WEEK', top('coins', true), (m) => coins(m.week.points)],
      ['MOST PLAYED', top('races', false), (m) => many(m.all.races, 'race')],
      ['BIGGEST GARAGE', top('autos', false), (m) => many(m.autos, 'auto')],
    ];
    return `<ul class="cw-tops">${cards.map(([t, m, v]) => `<li><small>${t}</small>${m ? `${autoSticker(byLivery.get(m.auto) ?? LIVERIES[0])}<b>${esc(m.name)}</b><span>${v(m)}</span>` : '<b class="none">Nobody yet</b><span>Race to take it</span>'}</li>`).join('')}</ul>`;
  }

  _board(d) {
    if (!d.members.length) return '<p class="rk-note cw-wait">Only its members can see who is in this crew.</p>';
    const seg = (on, act, v, text) => `<button class="${on ? 'on' : ''}" data-do="${act}" data-v="${v}" aria-pressed="${on}">${text}</button>`;
    const now = Date.now();
    const rows = ordered(d.members, this.sort, this.week)
      .map(({ m, rank }) => {
        const lv = byLivery.get(m.auto) ?? LIVERIES[0];
        const may = d.me && !m.me && (d.me.role === 'leader' || mayRemove(d.me.role, m.role));
        const badges = `${m.role !== 'member' ? `<em class="cw-role ${m.role}">${ROLE_LABEL[m.role]}</em>` : ''}${m.champion ? `<em class="cw-champ" title="Last week’s best">${icon('crown')}</em>` : ''}${m.me ? '<em class="cw-you">YOU</em>' : ''}`;
        const cells = SORTS.map((s) => `<span class="cw-c${s.id === this.sort ? ' on' : ''}" data-k="${s.label}">${s.id === 'coins' ? coins(s.of(m, this.week)) : fmtPts(s.of(m, this.week))}</span>`).join('');
        const row = `<li class="cw-m${m.me ? ' me' : ''}"><b class="cw-n top${rank}">${rank}</b>${autoSticker(lv)}<span class="cw-name"><b>${esc(m.name)}</b>${badges}${m.lastAt ? `<small>${m.lastAt > m.joinedAt ? `raced ${ago(m.lastAt, now)}` : `joined ${ago(m.joinedAt, now)}`}</small>` : ''}</span>${cells}${may ? `<button class="cw-more" data-do="who" data-v="${m.mid}" aria-label="${esc(m.name)}: change their part" aria-expanded="${this.who === m.mid}">${icon('more')}</button>` : '<i></i>'}</li>`;
        return row + (may && this.who === m.mid ? `<li class="cw-do">${this._memberActs(d.me.role, m)}</li>` : '');
      })
      .join('');
    return (
      this._tops(d) +
      `<div class="cw-chips cw-sorts">${seg(this.week, 'week', '1', 'THIS WEEK')}${seg(!this.week, 'week', '', 'ALL TIME')}<i></i>${SORTS.map((s) => seg(this.sort === s.id, 'sort', s.id, s.label)).join('')}</div>` +
      `<ul class="cw-list cw-board cw-scroll">${rows}</ul>` +
      // (the same person has another name once you're in: say so, or it looks like somebody else)
      (d.me ? '' : '<p class="cw-hint cw-nicks">These are made-up racing names. Once you join, you see the names players chose.</p>')
    );
  }

  _memberActs(mine, m) {
    const act = (what, text) => `<button class="chal-go${what === 'remove' ? ' warn' : ' ghost'}" data-do="member" data-v="${what}">${this.sure === what ? 'SURE?' : text}</button>`;
    return (mine === 'leader' ? act(m.role === 'co' ? 'member' : 'co', m.role === 'co' ? 'BACK TO MEMBER' : 'MAKE CO-LEADER') + act('lead', 'HAND OVER THE CREW') : '') + (mayRemove(mine, m.role) ? act('remove', 'TAKE OUT') : '');
  }

  _news(d) {
    const now = Date.now();
    return `<ul class="cw-list cw-feed cw-scroll">${d.feed.map((f) => `<li>${icon(NEWS_ICON[f.kind] ?? 'flag')}<span>${newsLine(f)}</span><small>${ago(f.at, now)}</small></li>`).join('') || '<li class="rk-note">Nothing yet.</li>'}</ul>`;
  }

  // ---- joining one: under which name

  _join() {
    const c = this.data.crew;
    const askFirst = c.joinBy === 'ask' && !this.by?.invite;
    return (
      this._head(askFirst ? 'ASK TO JOIN' : 'JOIN THE CREW', esc(c.name), { left: crest(c) }) +
      `<div class="cw-form">${this._nameField(this.typedName ?? this._myName())}
      <p class="cw-hint">Your crew sees your races, wins, coins and autos beside it. Everyone else sees you as <b>${esc(this.game._nick())}</b>.</p></div>` +
      `<div class="rk-btns cw-foot"><button class="ui-btn ghost" data-do="back">BACK</button><button class="ui-btn" data-do="joinNow" data-enter${this.busy ? ' disabled' : ''}>${askFirst ? 'SEND' : 'JOIN'}</button></div>`
    );
  }

  _nameField(value) {
    return `<label class="cw-field"><span>Your name in the crew</span><input id="crewMe" type="text" autocomplete="off" spellcheck="false" enterkeyhint="done" maxlength="${MEMBER_NAME_MAX}" placeholder="${esc(this.game._nick())}" value="${esc(value)}"></label>`;
  }

  /** What the player already goes by online (their pick, or their account's first name). */
  _myName() {
    const lobby = this.game.lobby;
    return (lobby?.accountName || lobby?.defaultName || store('mpName') || this.service.player?.givenName || '').slice(0, MEMBER_NAME_MAX);
  }

  /** The auto picked on the home: the one shown beside the player until their next race for the crew. */
  _myAuto() {
    return LIVERIES[this.game.settings?.livery]?.id;
  }

  // ---- making one, or changing it

  _startForm(crew = null) {
    this.form = crew
      ? { id: crew.id, name: crew.name, tag: crew.tag, about: crew.about, kind: crew.kind, joinBy: crew.joinBy, shape: crew.shape, c1: crew.c1, c2: crew.c2, tagged: true }
      : { name: this.find.q, tag: tagFrom(this.find.q), about: '', kind: this.find.kind || 'company', joinBy: 'open', shape: Math.floor(Math.random() * CREST_SHAPES.length), c1: 0, c2: 2, me: this._myName(), tagged: false };
    this.same = null;
    this.note = null;
    this._go('form');
  }

  _form() {
    const f = this.form;
    const pick = (list, at, act, cls = '') => list.map((x) => `<button type="button" class="${cls}${at === x.id ? ' on' : ''}" data-do="${act}" data-v="${x.id}" aria-pressed="${at === x.id}">${x.label}</button>`).join('');
    const colors = (key) => CREST_COLORS.map((c, i) => `<button type="button" class="cw-col${f[key] === i ? ' on' : ''}" style="--c:${c}" data-do="${key}" data-v="${i}" aria-label="Colour ${i + 1}" aria-pressed="${f[key] === i}"></button>`).join('');
    const same = this.same
      ? `<div class="cw-same"><p>There’s already a crew with that name. Is it yours?</p>${this.same.map((c) => `<button class="cw-row" data-do="look" data-v="${c.id}">${crest(c)}<span class="cw-name"><b>${esc(c.name)}</b><small>${many(c.size, 'player')}</small></span><em class="cw-go">SEE IT</em></button>`).join('')}</div>`
      : '';
    return (
      this._head(f.id ? 'CHANGE THE CREW' : 'MAKE A CREW', f.id ? 'Everyone in it sees the change' : 'Your company, your college, your friends', { left: `<span id="crewCrest">${crest(f)}</span>` }) +
      `<div class="cw-form cw-scroll">${same}
        <div class="cw-two"><label class="cw-field"><span>Crew name</span><input id="crewName" type="text" autocomplete="off" spellcheck="false" maxlength="${NAME_MAX}" placeholder="Bright Pixel Labs" value="${esc(f.name)}"></label>
        <label class="cw-field tag"><span>Badge</span><input id="crewTag" type="text" autocomplete="off" spellcheck="false" autocapitalize="characters" maxlength="${TAG_MAX}" placeholder="BPL" value="${esc(f.tag)}"></label></div>
        <div class="cw-field"><span>What is it?</span><div class="cw-chips">${pick(KINDS, f.kind, 'fkind')}</div></div>
        <div class="cw-field"><span>Who can join?</span><div class="cw-chips">${pick(JOIN_BY, f.joinBy, 'fjoin')}</div></div>
        <div class="cw-two crest"><div class="cw-field"><span>Badge shape</span><div class="cw-chips cw-shapes">${CREST_SHAPES.map((s, i) => `<button type="button" class="${f.shape === i ? 'on' : ''}" data-do="shape" data-v="${i}" aria-label="${s}" aria-pressed="${f.shape === i}">${crest({ ...f, shape: i, tag: '' })}</button>`).join('')}</div></div>
        <div class="cw-field"><span>Colours</span><div class="cw-cols">${colors('c1')}</div><div class="cw-cols">${colors('c2')}</div></div></div>
        <label class="cw-field"><span>About <small>if you like</small></span><input id="crewAbout" type="text" autocomplete="off" maxlength="${ABOUT_MAX}" placeholder="Friday lunch races, 1 pm" value="${esc(f.about)}"></label>
        ${f.id ? '' : this._nameField(f.me)}
        <p class="cw-hint">Everyone can see the crew’s name and badge. Players make crews themselves: one with a company’s name isn’t run by that company.</p>
      </div>` +
      `<div class="rk-btns cw-foot"><button class="ui-btn ghost" data-do="back">BACK</button><button class="ui-btn" data-do="save" data-enter${this.busy ? ' disabled' : ''}>${f.id ? 'SAVE' : this.same ? 'MAKE IT ANYWAY' : 'MAKE THE CREW'}</button></div>`
    );
  }

  /** Something typed: kept without drawing the box again (the keyboard would jump). */
  _typed(el) {
    const f = this.form;
    if (el.id === 'crewQ') {
      this.find.q = el.value.trim();
      clearTimeout(this.typing);
      this.typing = setTimeout(() => this.view === 'find' && this._load({ quiet: true }), 350);
    } else if (el.id === 'crewName') {
      f.name = el.value;
      if (this.same) {
        this.same = null;
        this.panel.querySelector('.cw-same')?.remove();
        this.panel.querySelector('[data-do="save"]').textContent = 'MAKE THE CREW';
      }
      if (!f.tagged) {
        f.tag = tagFrom(f.name);
        $('crewTag').value = f.tag;
      }
    } else if (el.id === 'crewTag') {
      const at = el.selectionStart;
      el.value = f.tag = cleanTag(el.value);
      el.setSelectionRange(at, at);
      f.tagged = !!f.tag;
    } else if (el.id === 'crewAbout') f.about = el.value;
    else if (el.id === 'crewMe') {
      if (this.view === 'form') f.me = el.value;
      else this.typedName = el.value;
    }
    if (el.id === 'crewName' || el.id === 'crewTag') $('crewCrest').innerHTML = crest(f);
  }

  _save() {
    const f = this.form;
    if ([...f.name.trim()].length < NAME_MIN) return this._say(`The name needs ${NAME_MIN} letters or more.`, true);
    if (!tagOk(f.tag)) return this._say('The badge needs 2 to 4 letters or numbers.', true);
    if (f.c1 === f.c2) return this._say('Pick two different colours for the badge.', true);
    const { id, tagged, ...details } = f;
    this.note = null;
    if (id) return this._wait(this.client.edit(details), (d) => this._mineNow(d, 'Saved.'));
    return this._wait(this.client.make({ ...details, auto: this._myAuto(), ...(this.same ? { anyway: true } : {}) }), (d) => {
      track('crew_made', { kind: details.kind });
      this._mineNow(d, 'Your crew is ready. INVITE sends its link to your people.');
    }).then((d) => {
      if (d || this.failed?.code !== 'name_taken') return;
      this.same = this.failed.body?.crews ?? null;
      this.failed = null;
      this.note = null;
      this.render();
    });
  }

  _mineNow(d, text) {
    this.data = d;
    this.tab = 'board';
    this.note = text ? { text } : null;
    wantCrew(null);
    this._dot(d);
    this._go('crew');
  }

  _say(text, bad = false) {
    this.note = { text, bad };
    this.render({ keep: true });
  }

  // ---- more: my name here, the invite link, leaving

  _more() {
    const d = this.data;
    const c = d.crew;
    const lead = runs(d.me.role);
    return (
      this._head('CREW SETTINGS', esc(c.name), { left: crest(c) }) +
      `<div class="cw-form cw-scroll">
        ${this._nameField(this.typedName ?? d.me.name)}
        <div class="cw-line"><p class="cw-hint">Everyone outside the crew sees you as <b>${esc(d.me.nick)}</b>.</p><button class="chal-go" data-do="name" data-enter>SAVE NAME</button></div>
        <label class="cw-field"><span>Invite link</span><input id="crewLink" type="text" readonly value="${esc(this._link(c.invite))}"></label>
        <div class="cw-line"><p class="cw-hint">Anyone with it joins straight away.</p>${lead ? `<button class="chal-go ghost" data-do="newLink">${this.sure === 'newLink' ? 'SURE? THE OLD ONE STOPS' : 'NEW LINK'}</button>` : ''}<button class="chal-go" data-do="invite">SHARE</button></div>
        ${lead ? '<button class="ui-btn ghost cw-wide" data-do="change">CHANGE NAME, BADGE OR WHO CAN JOIN</button>' : ''}
        <button class="ui-btn ghost cw-wide warn" data-do="leave">${this.sure === 'leave' ? `SURE? ${c.size === 1 ? 'THE CREW CLOSES' : 'TAP AGAIN TO LEAVE'}` : 'LEAVE THE CREW'}</button>
      </div><div class="rk-btns cw-foot"><button class="ui-btn ghost" data-do="back">BACK</button></div>`
    );
  }

  _link(code) {
    // (the Android app's pages have an address of their own: its links go to the site)
    const url = new URL('/', /^https?:$/.test(location.protocol) && !location.hostname.startsWith('app.') ? location.origin : SITE);
    url.searchParams.set('crew', code);
    return url.href;
  }

  async _invite() {
    const c = this.data.crew;
    const url = this._link(c.invite);
    const text = `Join ${c.name} on Auto Rush and race with us!`;
    track('share', { method: navigator.share ? 'share' : 'copy', content_type: 'crew' });
    if (navigator.share && matchMedia('(pointer: coarse)').matches) return navigator.share({ title: 'Auto Rush', text, url }).catch(() => {});
    let ok = false;
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      ok = true;
    } catch {
      /* no permission: the link is shown to copy by hand */
    }
    if (ok) return this._say('Invite link copied. Paste it in your office chat!');
    this.typedName = null;
    this.note = { text: 'Copy the link below and send it to your people.' };
    this._go('more');
    $('crewLink')?.select();
  }

  // ---------------------------------------------------------------- taps

  /** A second tap within a few seconds, for what can't be undone. */
  _sure(what) {
    if (this.sure === what) {
      this.sure = null;
      return true;
    }
    this.sure = what;
    clearTimeout(this.sureT);
    this.sureT = setTimeout(() => {
      if (this.sure !== what) return;
      this.sure = null;
      if (this.shown) this.render({ keep: true });
    }, 4000);
    this.render({ keep: true });
    return false;
  }

  _do(what, v, el) {
    if (what !== 'close') this.game.audio?.click();
    const f = this.find;
    const form = this.form;
    if (!['retry', 'again'].includes(what)) this.failed = null;
    if (!['member', 'newLink', 'leave'].includes(what)) this.sure = null;
    switch (what) {
      case 'close':
        return this.close();
      case 'retry':
        this.note = null;
        this.failed = null;
        return this._load();
      case 'again':
        this.note = null;
        return this.by && !this.client.known ? this._look(this.by) : this._mine();
      case 'find':
        this.note = null;
        this.by = null;
        this._go('find');
        return this._load();
      case 'mine':
        this.note = null;
        return this._mine();
      case 'ranked':
        Object.assign(f, { ranked: !!v, list: null });
        return this._load();
      case 'last':
        Object.assign(f, { last: !!v, list: null });
        return this._load();
      case 'kind':
        f.kind = v;
        this.render({ keep: true });
        return this._load({ quiet: true });
      case 'look':
        this.note = null;
        if (v === (this.client.data?.crew?.id ?? this.client.known?.id)) return this._mine();
        return this._look({ id: v });
      case 'new':
        return this.service.signedIn ? this._startForm() : this._needAccount('Sign in to make your crew');
      case 'join':
        if (!this.service.signedIn) return this._needAccount('Sign in to join the crew');
        this.typedName = null;
        return this._go('join');
      case 'joinNow':
        this.note = null;
        return this._wait(this.client.join(this.by, (this.typedName ?? this._myName()).trim(), this._myAuto()), (d) => {
          if (d.asked) {
            this.note = { text: 'Asked! A leader will let you in.' };
            this.data.asked = true;
            return this._go('crew');
          }
          track('join_group', { group_id: 'crew' });
          this._mineNow(d, `You’re in! Your races count for ${d.crew.name} from now on.`);
        });
      case 'unask':
        return this._wait(this.client.unask(this.data.crew.id), () => this._look({ id: this.data.crew.id }));
      case 'back':
        this.note = null;
        this.typedName = null;
        return this._go(this.data?.crew && !(this.view === 'form' && !form?.id) ? 'crew' : 'find');
      case 'tab':
        this.tab = v;
        return this.render();
      case 'sort':
        this.sort = v;
        return this.render();
      case 'week':
        this.week = !!v;
        return this.render();
      case 'who':
        this.who = this.who === v ? null : v;
        return this.render({ keep: true });
      case 'member':
        if ((v === 'remove' || v === 'lead') && !this._sure(v)) return null;
        return this._act(this.client.member(this.who, v), () => (this.who = null));
      case 'accept':
      case 'decline':
        return this._act(this.client.member(v, what));
      case 'more':
        this.typedName = null;
        this.note = null;
        return this._go('more');
      case 'name':
        return this._act(this.client.rename((this.typedName ?? '').trim()), () => (this.note = { text: 'Saved.' }));
      case 'newLink':
        return this._sure(what) && this._act(this.client.edit({ invite: 'new' }), () => (this.note = { text: 'New link made. The old one no longer works.' }));
      case 'change':
        return this._startForm(this.data.crew);
      case 'leave':
        return (
          this._sure(what) &&
          this._wait(this.client.leave(), () => {
            this.data = null;
            this._dot(null);
            f.list = null;
            this._go('find');
            this.note = { text: 'You left the crew.' };
            this._load();
          })
        );
      case 'invite':
        return this._invite();
      case 'report':
        return this.service.signedIn ? this._wait(this.client.report(this.data.crew.id, 'name'), () => this._say('Thanks. We’ll look at this crew.')) : this._needAccount('Sign in to report a crew');
      case 'collect':
        return this._collect(Number(v), el);
      case 'together':
        return this._together();
      case 'enter':
        if (!isPin(v)) return null;
        this.close();
        return this.game.openLobby(v);
      case 'fkind':
        form.kind = v;
        return this.render({ keep: true });
      case 'fjoin':
        form.joinBy = v;
        return this.render({ keep: true });
      case 'shape':
      case 'c1':
      case 'c2':
        form[what] = Number(v);
        return this.render({ keep: true });
      case 'save':
        return this._save();
      default:
        return null;
    }
  }

  /** A change to one's own crew, answered with the crew after it. */
  _act(promise, then = () => {}) {
    this.note = null;
    return this._wait(
      promise,
      (d) => {
        this.data = d;
        this._dot(d);
        then(d);
        if (!d.crew) return this._mine();
        this.render({ keep: true });
      },
      { quiet: true }
    );
  }

  _needAccount(title) {
    // (the crew is waiting when they come back signed in, the page reloaded or not)
    if (this.view === 'crew' && this.by) wantCrew(this.by);
    this.game.notify?.({ icon: 'account', title: title.toUpperCase(), text: 'Free, with your Google account', duration: 4 });
    this.signIn();
  }

  async _collect(week, el) {
    if (el) el.disabled = true;
    const keeps = !!this.service.wallet?.keeps;
    const r = await this._wait(this.client.collect(week, { keeps }), () => {}, { quiet: true });
    if (!r) return;
    if (r.coins) this.game.profile.add(r.coins);
    else if (keeps) await this.service.wallet.begin(); // (the API keeps the coins: they come with the wallet)
    this.game._refreshWallet?.(true);
    this.game.audio?.reward?.();
    track('crew_goal', { coins: r.pay });
    this._act(this.client.mine(), () => (this.note = { text: `+${fmtPts(r.pay)} coins. Nice work, crew!` }));
  }

  /** RACE TOGETHER: a new room, and the crew told its PIN once it's open. */
  _together() {
    this.calling = Date.now();
    this.close();
    this.game.openLobby('', { create: true });
  }

  /** A room of the player's own is open (Game._onRoom). */
  _roomOpened(room) {
    if (!this.calling || room.public || Date.now() - this.calling > 60_000 || !isPin(room.pin)) return;
    this.calling = 0;
    this.client.call(room.pin).then(
      () => this.game.notify?.({ icon: 'friends', title: 'YOUR CREW KNOWS', text: 'This room is on the crew’s page now', duration: 3.5 }),
      () => {}
    );
  }

  /** The API counted a race for the crew (account/WalletSync.js): said once a visit, and when the goal is made. */
  _raced(crew) {
    this.client.data = null; // (what was known is old now)
    const made = crew.done && !this.goalSaid;
    if (made) this.goalSaid = true;
    if (!made && this.racedSaid) return;
    this.racedSaid = true;
    this.game.notify?.({ icon: made ? 'trophy' : 'friends', title: made ? 'CREW GOAL MADE!' : `RACED FOR ${crew.name.toUpperCase()}`, text: made ? 'Your share is in the crew’s page' : `${fmtPts(crew.races)} of ${fmtPts(crew.target)} races this week`, duration: 3.5 });
    if (made) this.nav.classList.add('has-dot');
  }
}

/** service: AccountService. game: the running Game. account: ui/account/'s mount (its dialog). */
export function mountCrewUI(service, game, account) {
  if (!$('navCrew')) return null;
  const ui = new CrewUI({ service, game, signIn: () => account?.dialog.open($('navCrew')) });
  game.crewUI = ui;
  return ui;
}
