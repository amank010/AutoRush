import { CHRISTMAS, christmasPhase, christmasOpen, christmasShown, christmasCountdown, christmasDaysLeft, christmasLaps, cleanGoals, goalProgress } from '../race/christmas.js';
import { clockHeard, eventNow, syncEventClock } from '../core/eventClock.js';
import { store } from '../core/storage.js';
import { LIVERIES } from '../vehicles/liveries.js';
import { fitStageCard, watchStageCard } from './stageCard.js';
import './christmas.css';
import PIC_DEER from '../race/xmas/barasingha.webp';
import PIC_STAR from '../race/xmas/taara.webp';
import PIC_SANTA from '../race/xmas/christmas-baba.webp';

const PICS = { barasingha: PIC_DEER, taara: PIC_STAR, 'christmas-baba': PIC_SANTA };
const play = '<svg class="xs-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor"/></svg>';
const tick = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// the four papers, as the road has them (race/gifts.js GIFT_LOOK)
const PAPERS = [
  ['nitro', 'N₂O'],
  ['weapon', 'Weapon'],
  ['repair', 'Plum cake'],
  ['gold', 'Coins'],
];

/** The save key of the event's goals (race/christmas.js cleanGoals). */
export const GOALS_KEY = 'xmasGoals';
export const loadGoals = () => cleanGoals(store(GOALS_KEY));
export const saveGoals = (g) => store(GOALS_KEY, g);

/**
 * Jingle Rush's screens (race/christmas.js): its card on the home, in the
 * Doomsday card's place (one event at a time: Doomsday's is gone the night
 * this one's countdown starts), and the sheet it opens: what the race is, the
 * gifts' colours, the three autos and how far along each one's goal is, and
 * RACE PARK STREET. Gone with the event.
 */
export class ChristmasUI {
  constructor(game) {
    this.game = game;
    const card = (this.card = document.createElement('button'));
    card.className = 'xmas-card hidden';
    card.id = 'xmasCard';
    card.innerHTML =
      '<i class="xc-lights" aria-hidden="true"></i>' +
      '<span class="xc-kicker"><i class="xc-ev">EVENT · </i><b class="xc-days"></b></span>' +
      `<span class="xc-title">${CHRISTMAS.name}</span>` +
      '<span class="xc-sub">Park Street · win 3 autos</span>';
    card.addEventListener('click', () => this.open());
    this.homeFit = { layout: '', scale: 1 };
    document.getElementById('menu')?.addEventListener('homefit', (e) => {
      this.homeFit = e.detail;
      this._fit(e.detail.layout, e.detail.scale);
    });
    watchStageCard(card, () => this._fit(this.homeFit.layout, this.homeFit.scale));
    this._place('wide');
    const sheet = (this.sheet = document.createElement('div'));
    sheet.id = 'xmasSheet';
    sheet.className = 'screen xmas-sheet hidden';
    sheet.innerHTML = `
      <div class="panel xmas-panel" role="dialog" aria-labelledby="xmasTitle">
        <i class="xs-lights" aria-hidden="true"></i>
        <div class="xs-head">
          <span class="xs-tag">CHRISTMAS EVENT · ${CHRISTMAS.dates.span.toUpperCase()}</span>
          <b class="xc-days xs-when"></b>
        </div>
        <h2 id="xmasTitle">${CHRISTMAS.name}</h2>
        <p class="xs-lede">Park Street, Kolkata, at night under the lights. <b>Every pickup is a gift</b>: the colour tells you what kind, what's inside is a surprise. At midnight it snows.</p>
        <ul class="xs-papers">${PAPERS.map(([k, w]) => `<li><i class="xs-paper ${k}"></i>${w}</li>`).join('')}</ul>
        <ol class="xs-autos">${CHRISTMAS.autos
          .map(
            (a) => `<li data-id="${a.id}">
              <img src="${PICS[a.id]}" alt="${a.name}" draggable="false">
              <b class="xa-name">${a.name.toUpperCase()}</b>
              <small class="xa-goal">${a.text}</small>
              <span class="xa-bar"><i></i></span>
              <span class="xa-have"></span>
              <button type="button" class="xa-drive hidden"></button>
            </li>`
          )
          .join('')}</ol>
        <div class="xs-row">
          <button class="btn sec-btn" id="xmasBack">BACK</button>
          <button class="big-btn go xmas-go" id="xmasGo"><span>RACE PARK STREET</span><small></small>${play}</button>
        </div>
      </div>`;
    document.body.append(sheet);
    sheet.querySelector('#xmasBack').addEventListener('click', () => this.close());
    // a won auto: tap it (or its DRIVE) and it's the one to race in
    sheet.querySelector('.xs-autos').addEventListener('click', (e) => {
      const li = e.target.closest('li[data-id]');
      if (li?.classList.contains('won')) this.drive(li.dataset.id);
    });
    sheet.querySelector('#xmasGo').addEventListener('click', () => game.startChristmas());
    sheet.addEventListener('click', (e) => e.target === sheet && this.close());
    // the date by a server's clock (core/eventClock.js), then the card kept to it
    this.clockReady = syncEventClock().then(() => {
      this._atEdge(); // (the server's day known: an edge in the next seconds, on the dot)
      return this.game.state === 'menu' && this.refresh();
    });
    this.phase = christmasPhase();
    setInterval(() => {
      if (this.game.state === 'menu' || this.isOpen || christmasPhase() !== this.phase) this.refresh();
      this._atEdge();
    }, 15000);
    this._atEdge();
  }

  /**
   * On the dot at each of its edges, not up to 15 s after: the card up the moment Doomsday's goes
   * (00:00 IST, 23 Dec, the same instant: the user, 22 Dec), RACE open at midnight on the 24th.
   */
  _atEdge() {
    const now = eventNow();
    const next = [CHRISTMAS.shows, CHRISTMAS.opens, CHRISTMAS.ends].find((t) => t > now);
    if (next == null || next - now > 16000 || this.edgeT) return;
    this.edgeT = setTimeout(() => {
      this.edgeT = 0;
      this.refresh();
    }, next - now + 30);
  }

  /** Enter on the open sheet: its own RACE PARK STREET, when that's open (never the home's race behind it). */
  go() {
    const b = this.sheet.querySelector('#xmasGo');
    if (b && !b.disabled) b.click();
  }

  /** In its place for this layout, clear of the sound prompt and the auto's row on an upright phone (ui/stageCard.js). */
  _fit(layout, s) {
    this._place(layout);
    fitStageCard(this.card, layout, s);
  }

  /** In the side menu under Settings (wide, short), or on the stage beside the auto (tall), as Doomsday's was. */
  _place(layout) {
    const at = layout === 'tall' ? document.querySelector('#menu .home-stage') : document.getElementById('homeNav');
    if (at && this.card.parentNode !== at) at.append(this.card);
  }

  /** Whether RACE works now (christmasOpen: 24 Dec to 3 Jan by a server's clock; the dev server, always). */
  get canRace() {
    return christmasOpen(eventNow(), this.game.params);
  }

  resync() {
    this.clockReady = syncEventClock().then(() => this.game.state === 'menu' && this.refresh());
    return this.clockReady;
  }

  /** The home card (single player, while the event is coming or on) and the sheet's button. */
  refresh() {
    const g = this.game;
    const now = eventNow();
    const phase = (this.phase = christmasPhase(now));
    const on = christmasShown(now, g.params) && !g.net;
    this.card.classList.toggle('hidden', !on);
    if (!on) {
      this.close();
      return;
    }
    const soon = phase === 'soon' && !this.canRace;
    const open = this.canRace;
    const offline = phase === 'live' && !open;
    const days = christmasDaysLeft(now);
    const text = phase === 'soon' ? `OPENS IN ${christmasCountdown(now)}` : days <= 1 ? 'LAST DAY' : `${days} DAYS LEFT`;
    for (const el of document.querySelectorAll('.xc-days')) el.textContent = text;
    const goals = loadGoals();
    const owned = CHRISTMAS.autos.filter((a) => g.profile?.owns(a.id)).length;
    this.card.querySelector('.xc-sub').textContent = soon ? `From ${CHRISTMAS.dates.opens} · Park Street` : owned >= 3 ? 'Park Street · all 3 autos won' : owned ? `Park Street · ${owned}/3 autos won` : 'Park Street · win 3 autos';
    this.card.classList.toggle('soon', soon);
    // each auto: its goal's bar, or (won) DRIVE, or DRIVING when it's the auto picked
    const picked = LIVERIES[g.settings?.livery]?.id;
    let driving = null;
    for (const a of CHRISTMAS.autos) {
      const li = this.sheet.querySelector(`[data-id="${a.id}"]`);
      const pr = goalProgress(a, goals);
      const won = !!g.profile?.owns(a.id);
      const on = won && picked === a.id;
      if (on) driving = a;
      li.classList.toggle('won', won);
      li.classList.toggle('driving', on);
      li.querySelector('.xa-bar i').style.width = `${Math.round(((won ? 1 : pr.have / pr.need) || 0) * 100)}%`;
      const have = li.querySelector('.xa-have');
      have.classList.toggle('hidden', won);
      have.innerHTML = a.goal.kind === 'win' ? 'NOT YET' : `${pr.have} / ${pr.need}`;
      const drive = li.querySelector('.xa-drive');
      drive.classList.toggle('hidden', !won);
      drive.innerHTML = on ? `${tick} DRIVING` : 'DRIVE';
      drive.setAttribute('aria-pressed', String(on));
      drive.setAttribute('aria-label', on ? `Driving ${a.name}` : `Drive ${a.name}`);
    }
    const go = this.sheet.querySelector('#xmasGo');
    go.disabled = !open;
    go.classList.toggle('shut', !open);
    const laps = christmasLaps(g.settings?.laps);
    go.querySelector('span').textContent = open ? 'RACE PARK STREET' : offline ? 'GO ONLINE' : `OPENS ${CHRISTMAS.dates.opens.toUpperCase()}`;
    go.querySelector('small').textContent = offline
      ? 'Connect to the internet to race'
      : !open
        ? `In ${christmasCountdown(now).toLowerCase()} · free to enter`
        : phase !== 'live'
          ? `Localhost test · players wait till ${CHRISTMAS.dates.opens}`
          : `${laps} laps · ${driving ? `in ${driving.name}` : 'any auto'} · free to enter`;
    this._fit(this.homeFit.layout, this.homeFit.scale);
  }

  /** A won auto picked on the card: the home's auto (Game.pickLivery), so it's the one RACE takes. */
  drive(id) {
    const g = this.game;
    const i = LIVERIES.findIndex((lv) => lv.id === id);
    if (i < 0 || !g.profile?.owns(id)) return;
    g.audio?.init();
    if (g.settings.livery === i) g.audio?.click();
    else {
      g.pickLivery(i);
      g.audio?.horn?.(0.6);
    }
    this.refresh();
  }

  open() {
    const g = this.game;
    if (g.state !== 'menu' || !christmasShown(eventNow(), g.params)) return;
    g.audio?.init();
    g.audio?.click();
    g._xmasCatchUp?.(); // (a goal met in a race left early: its auto now)
    this.refresh();
    this.sheet.classList.remove('hidden');
    this._focusGo();
    if (!clockHeard() && christmasPhase() === 'live') this.resync();
  }

  /** The keys' focus off the home behind the sheet: on RACE when it's open, else on nothing (Enter then does nothing, Esc closes). */
  _focusGo() {
    const b = this.sheet.querySelector('#xmasGo');
    if (b && !b.disabled) b.focus({ preventScroll: true });
    else document.activeElement?.blur?.();
  }

  close() {
    this.sheet.classList.add('hidden');
  }

  get isOpen() {
    return !this.sheet.classList.contains('hidden');
  }
}
