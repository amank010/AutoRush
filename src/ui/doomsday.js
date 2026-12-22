import { DOOMSDAY, doomsdayPhase, doomsdayOpen, fightOpen, clockHeard, doomsdayShown, doomsdayCountdown, doomsdayDaysLeft, eventNow, syncEventClock } from '../race/doomsday.js';
import './doomsday.css';
import AUTO_PIC from '../race/doom/drd-auto.webp';

// the sheet's line icons (stroke: currentColor)
const svg = (body, vb = '0 0 24 24') => `<svg class="dm-ico" viewBox="${vb}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICON = {
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  chase: svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4"/>'),
  drain: svg('<path d="M12 20.5s-8-4.6-8-11a4.5 4.5 0 0 1 8-2.8 4.5 4.5 0 0 1 8 2.8c0 6.4-8 11-8 11z"/><path d="M12.5 7l-2 4h3l-2 4.5"/>'),
  win: svg('<path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v4M8 21h8M9.5 18h5"/>'),
  laurel: '<svg class="dm-laurel" viewBox="0 0 60 32" aria-hidden="true" fill="currentColor"><g><path d="M17 30C8 27 3 18 5 5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><ellipse cx="2.3" cy="7.6" rx="3.1" ry="1.25" transform="rotate(60 2.3 7.6)"/><ellipse cx="7.1" cy="6.7" rx="2.8" ry="1.15" transform="rotate(-62 7.1 6.7)"/><ellipse cx="1.7" cy="12.6" rx="3.1" ry="1.25" transform="rotate(42 1.7 12.6)"/><ellipse cx="6.5" cy="11.7" rx="2.8" ry="1.15" transform="rotate(-48 6.5 11.7)"/><ellipse cx="2.5" cy="17.6" rx="3.1" ry="1.25" transform="rotate(25 2.5 17.6)"/><ellipse cx="7.3" cy="16.7" rx="2.8" ry="1.15" transform="rotate(-35 7.3 16.7)"/><ellipse cx="5.0" cy="22.6" rx="3.1" ry="1.25" transform="rotate(10 5.0 22.6)"/><ellipse cx="9.8" cy="21.7" rx="2.8" ry="1.15" transform="rotate(-22 9.8 21.7)"/><ellipse cx="9.0" cy="26.6" rx="3.1" ry="1.25" transform="rotate(-5 9.0 26.6)"/><ellipse cx="13.8" cy="25.7" rx="2.8" ry="1.15" transform="rotate(-10 13.8 25.7)"/></g><g transform="translate(60 0) scale(-1 1)"><path d="M17 30C8 27 3 18 5 5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><ellipse cx="2.3" cy="7.6" rx="3.1" ry="1.25" transform="rotate(60 2.3 7.6)"/><ellipse cx="7.1" cy="6.7" rx="2.8" ry="1.15" transform="rotate(-62 7.1 6.7)"/><ellipse cx="1.7" cy="12.6" rx="3.1" ry="1.25" transform="rotate(42 1.7 12.6)"/><ellipse cx="6.5" cy="11.7" rx="2.8" ry="1.15" transform="rotate(-48 6.5 11.7)"/><ellipse cx="2.5" cy="17.6" rx="3.1" ry="1.25" transform="rotate(25 2.5 17.6)"/><ellipse cx="7.3" cy="16.7" rx="2.8" ry="1.15" transform="rotate(-35 7.3 16.7)"/><ellipse cx="5.0" cy="22.6" rx="3.1" ry="1.25" transform="rotate(10 5.0 22.6)"/><ellipse cx="9.8" cy="21.7" rx="2.8" ry="1.15" transform="rotate(-22 9.8 21.7)"/><ellipse cx="9.0" cy="26.6" rx="3.1" ry="1.25" transform="rotate(-5 9.0 26.6)"/><ellipse cx="13.8" cy="25.7" rx="2.8" ry="1.15" transform="rotate(-10 13.8 25.7)"/></g></svg>',
  play: '<svg class="dm-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor"/></svg>',
};

/** The fight's three worlds, as the HUD and the results name them. */
export const WORLD_NAMES = { 1: 'DOOM CITY', 2: 'SKY CITY', 3: 'THE COLLISION' };

/**
 * The Doomsday event's screens (race/doomsday.js): its card on the home
 * (on the left under the side menu, below Settings: the user, 13 Dec; on an
 * upright phone, whose menu is the tab bar, beside the auto), the sheet it
 * opens (what it is, the prize, FIGHT), and in the race the boss's
 * health bar and the clock over the HUD (race/Boss.js). Gone with the event.
 */
export class DoomsdayUI {
  constructor(game) {
    this.game = game;
    const fmt = (n) => n.toLocaleString('en-IN');
    // the home card
    const card = (this.card = document.createElement('button'));
    card.className = 'doom-card hidden';
    card.id = 'doomCard';
    card.innerHTML =
      '<span class="dc-kicker"><i class="dc-ev">EVENT · </i><b class="dc-days"></b></span>' +
      '<span class="dc-title">DOOMSDAY</span>' +
      '<span class="dc-sub">Wreck Dr. D · win his auto</span>';
    this._place('wide');
    card.addEventListener('click', () => this.open());
    this.homeFit = { layout: '', scale: 1 };
    document.getElementById('menu')?.addEventListener('homefit', (e) => {
      this.homeFit = e.detail;
      this._fit(e.detail.layout, e.detail.scale);
    });
    // the sheet
    const sheet = (this.sheet = document.createElement('div'));
    sheet.id = 'doomSheet';
    sheet.className = 'screen doom-sheet hidden';
    // (the user's reference card, 12 Dec: tag and countdown, DEFEAT DR. D., his auto big, the
    // reward, three steps, FIGHT; his worlds kept a surprise. 13 Dec: the steps without their
    // small lines, the arrows centred between them; Hard only, but the word not on the card:
    // the race's banner says it, and how-to-play)
    sheet.innerHTML = `
      <div class="panel doom-panel" role="dialog" aria-labelledby="doomTitle">
        <div class="dm-head">
          <span class="dm-tag">LIMITED-TIME BOSS EVENT</span>
          <span class="dm-when">${ICON.clock}<b class="dc-days"></b></span>
        </div>
        <h2 id="doomTitle"><i class="dm-slash" aria-hidden="true"></i>DEFEAT <em>DR.&nbsp;D.</em><i class="dm-slash" aria-hidden="true"></i></h2>
        <p class="doom-lede"></p>
        <div class="dm-auto"><img src="${AUTO_PIC}" alt="Dr. D's armoured auto" draggable="false"></div>
        <div class="doom-prize">
          <span class="dm-tag dp-tag"></span>
          <b class="dp-name"></b>
          <small class="dp-more"></small>
          <span class="dp-badge">${ICON.laurel}<b class="dp-badge-word"></b><small class="dp-badge-sub"></small></span>
        </div>
        <ol class="dm-steps">
          <li>${ICON.chase}<b>CHASE<br>THE BOSS</b></li>
          <li class="dm-arr" aria-hidden="true"></li>
          <li>${ICON.drain}<b>DRAIN HIS<br>HEALTH</b></li>
          <li class="dm-arr" aria-hidden="true"></li>
          <li>${ICON.win}<b class="dm-step3">WIN<br>THE AUTO</b></li>
        </ol>
        <div class="doom-row">
          <button class="btn sec-btn" id="doomBack">BACK</button>
          <button class="big-btn go doom-go" id="doomGo"><span>FIGHT DR. D</span><small>Any auto · free to enter</small>${ICON.play}</button>
        </div>
      </div>`;
    document.body.append(sheet);
    sheet.querySelector('#doomBack').addEventListener('click', () => this.close());
    sheet.querySelector('#doomGo').addEventListener('click', () => game.startDoomsday());
    sheet.addEventListener('click', (e) => e.target === sheet && this.close());
    // the reward: his auto the first time, coins a rematch once it's won (open: _showPrize)
    this._prizeText = (owned) =>
      owned
        ? { tag: 'REMATCH REWARD', name: `${fmt(DOOMSDAY.pay.rematch)} COINS A WIN`, more: 'Every win till the event ends', badge: 'OWNED', sub: 'IN GARAGE', step: 'WIN<br>COINS', lede: 'His auto is already yours. <b>Beat him again</b> for coins before the event ends.' }
        : { tag: 'BOSS REWARD', name: 'DR. D\'S ARMOURED AUTO', more: `+ ${fmt(DOOMSDAY.pay.win)} coins`, badge: 'EXCLUSIVE', sub: DOOMSDAY.dates.span.toUpperCase(), step: 'WIN<br>THE AUTO', lede: 'Take down the city\'s <b>armoured boss</b>. <b>Claim his auto</b> as your prize.' };
    // in the race: his health, the clock, what he's doing
    const hud = (this.hudEl = document.createElement('div'));
    hud.className = 'boss-hud hidden';
    hud.innerHTML =
      '<div class="bh-row"><span class="bh-name">DR. D <small class="bh-world">DOOM CITY</small></span><span class="bh-clock">3:00</span></div>' +
      '<div class="bh-bar"><i class="bh-fill"></i><b class="bh-notch" title="The portal to Sky City"></b><b class="bh-notch n2" title="The portal to the Collision"></b></div>' +
      '<div class="bh-power"></div>';
    document.getElementById('hud')?.append(hud);
    // (the race's banners, call-outs and 3-2-1 step down past it, as past the race info)
    const h = game.hud;
    if (h?.stackParts) {
      h.stackParts.unshift({ el: hud, fixed: true, pad: [0, 6], shift: 0 });
      h.popAvoid?.push(hud);
    }
    // the Doom Dart: coming, then stuck on the roof with its fuse burning, under the auto, and
    // what shakes it off lit on the buttons themselves (the user, 12 Dec: what was that attack?)
    const dart = (this.dartEl = document.createElement('div'));
    dart.className = 'dart-warn hidden';
    dart.innerHTML = '<b class="dw-icon" aria-hidden="true">!</b><span class="dw-word">DOOM DART</span><span class="dw-how">DRIFT or N<sub>2</sub>O</span><i class="dw-fuse"><i></i></i>';
    document.getElementById('hud')?.append(dart);
    this.dartFuse = dart.querySelector('.dw-fuse i');
    this.dartWord = dart.querySelector('.dw-word');
    this.fill = hud.querySelector('.bh-fill');
    this.clock = hud.querySelector('.bh-clock');
    this.power = hud.querySelector('.bh-power');
    this.worldEl = hud.querySelector('.bh-world');
    this.shown = { sec: -1, pct: -1, power: null, world: 0 };
    // the date by the server's clock (race/doomsday.js eventNow), then the card and the sheet
    // kept to it: the countdown ticking down, open by itself when the day comes, gone after
    this.clockReady = syncEventClock().then(() => {
      this._atEdge(); // (the server's day known: an edge in the next seconds, on the dot)
      return this.game.state === 'menu' && this.refresh();
    });
    this.phase = doomsdayPhase();
    setInterval(() => {
      if (this.game.state === 'menu' || this.isOpen || doomsdayPhase() !== this.phase) this.refresh();
      this._atEdge();
    }, 15000);
    this._atEdge();
    // through a portal: the last frame before it held on the screen and pushed in while the
    // next world builds under it (Game._riftTo; the user, 11 Dec: no green flood over the
    // screen, the portal joins one city to the next)
    const cross = (this.crossEl = document.createElement('div'));
    cross.className = 'doom-cross hidden';
    cross.innerHTML = '<canvas></canvas><i></i>';
    document.getElementById('hud')?.before(cross);
  }

  /**
   * An upright phone's card, while the sound prompt is up (until the first tap or key):
   * under the prompt's real foot (a mouse's prompt wraps to two lines on a narrow window),
   * or out of sight till the prompt goes if that would put it on the auto's plate (390 x 664,
   * 320 x 568: it sat under the plate's buttons). Without the prompt it has the room.
   */
  _fit(layout, s) {
    const c = this.card;
    this._place(layout);
    c.classList.remove('away');
    c.style.translate = '';
    if (layout !== 'tall' || c.classList.contains('hidden')) return;
    const hint = document.getElementById('soundHint');
    const plate = document.getElementById('autoCard')?.getBoundingClientRect();
    if (!plate?.height || !hint || hint.classList.contains('hidden') || !hint.offsetWidth) return;
    const h = hint.getBoundingClientRect();
    const box = c.getBoundingClientRect();
    const down = h.left < box.right && h.right > box.left ? Math.max(0, h.bottom + 6 - box.top) : 0;
    if (box.bottom + down > plate.top - 6) c.classList.add('away');
    else if (down) c.style.translate = `0 ${(down / (s || 1)).toFixed(1)}px`;
  }

  /**
   * Where the home card goes: last in the side menu, under Settings and as wide as it (wide,
   * short: the user, 13 Dec), or on the stage beside the auto (tall: the menu is the tab bar).
   */
  _place(layout) {
    const at = layout === 'tall' ? document.querySelector('#menu .home-stage') : document.getElementById('homeNav');
    if (at && this.card.parentNode !== at) at.append(this.card);
  }

  /** Hold this frame (`src`, the game's canvas, just drawn) on the screen and push in on it. style: the portal's ('stone' | 'chrome'). */
  cross(src, style = 'stone') {
    const el = this.crossEl;
    const c = el.firstChild;
    clearTimeout(this._crossT);
    try {
      c.width = src.width;
      c.height = src.height;
      c.getContext('2d').drawImage(src, 0, 0);
    } catch {
      /* (a canvas that can't be read: the push-in over nothing, still no flood) */
    }
    el.className = `doom-cross ${style}`;
    void el.offsetWidth;
    el.classList.add('push');
  }

  /** Let go of the held frame onto the live view under it. */
  crossed() {
    const el = this.crossEl;
    if (el.classList.contains('hidden')) return;
    el.classList.add('out');
    clearTimeout(this._crossT);
    this._crossT = setTimeout(() => (el.className = 'doom-cross hidden'), 520);
  }

  /** The sheet's reward, lede and last step: his auto, or a rematch's coins once it's won. */
  _showPrize(owned) {
    const t = this._prizeText(!!owned);
    const q = (sel) => this.sheet.querySelector(sel);
    q('.doom-lede').innerHTML = t.lede;
    q('.dp-tag').textContent = t.tag;
    q('.dp-name').textContent = t.name;
    q('.dp-more').textContent = t.more;
    q('.dp-badge-word').textContent = t.badge;
    q('.dp-badge-sub').textContent = t.sub;
    q('.dm-step3').innerHTML = t.step;
    q('.doom-prize').classList.toggle('owned', !!owned);
  }

  /** Whether FIGHT works now (race/doomsday.js fightOpen: the 17th to the 22nd by a server's clock; the dev server, always). */
  get canFight() {
    return fightOpen(eventNow(), this.game.params);
  }

  /** Ask a server the time again (offline at the start: FIGHT waits for one). */
  resync() {
    this.clockReady = syncEventClock().then(() => this.game.state === 'menu' && this.refresh());
    return this.clockReady;
  }

  /** The home card: on while the event is coming or on (single player); the sheet's FIGHT, open or still shut. */
  refresh() {
    const g = this.game;
    const now = eventNow();
    const phase = (this.phase = doomsdayPhase(now));
    const on = doomsdayShown(now, g.params) && !g.net;
    this.card.classList.toggle('hidden', !on);
    if (!on) {
      this.close();
      return;
    }
    const soon = phase === 'soon';
    const live = doomsdayOpen(now, g.params);
    const open = fightOpen(now, g.params);
    // (on, but no server has told the time yet: offline, and the phone's own clock isn't trusted)
    const offline = live && !open;
    const days = doomsdayDaysLeft(now);
    const text = soon ? `OPENS IN ${doomsdayCountdown(now)}` : days <= 1 ? 'LAST DAY' : `${days} DAYS LEFT`;
    for (const el of document.querySelectorAll('.dc-days')) el.textContent = text;
    const owned = g.profile?.owns(DOOMSDAY.reward);
    this.card.querySelector('.dc-sub').textContent = soon ? `From ${DOOMSDAY.dates.opens} · win his auto` : owned ? 'Rematch Dr. D' : 'Wreck Dr. D · win his auto';
    this.card.classList.toggle('won', !!owned);
    this.card.classList.toggle('soon', soon);
    // FIGHT: shut till the day, saying when (on the dev server open, saying players wait)
    const go = this.sheet.querySelector('#doomGo');
    go.disabled = !open;
    go.classList.toggle('shut', !open);
    go.querySelector('span').textContent = open ? 'FIGHT DR. D' : offline ? 'GO ONLINE' : `OPENS ${DOOMSDAY.dates.opens.toUpperCase()}`;
    go.querySelector('small').textContent = offline ? 'Connect to the internet to fight' : !open ? `In ${doomsdayCountdown(now).toLowerCase()} · free to enter` : soon ? `Localhost test · players wait till ${DOOMSDAY.dates.opens}` : 'Any auto · free to enter';
    this._fit(this.homeFit.layout, this.homeFit.scale);
  }

  open() {
    const g = this.game;
    if (g.state !== 'menu' || !doomsdayShown(eventNow(), g.params)) return;
    g.audio?.init();
    g.audio?.click();
    this.refresh();
    this._showPrize(g.profile?.owns(DOOMSDAY.reward));
    this.sheet.classList.remove('hidden');
    // (the keys' focus off the home behind it: on FIGHT when it's open, else on nothing)
    const go = this.sheet.querySelector('#doomGo');
    if (go && !go.disabled) go.focus({ preventScroll: true });
    else document.activeElement?.blur?.();
    if (!clockHeard() && doomsdayOpen(eventNow(), g.params)) this.resync();
  }

  close() {
    this.sheet.classList.add('hidden');
  }

  get isOpen() {
    return !this.sheet.classList.contains('hidden');
  }

  /** On the dot when it opens and when it ends, not up to 15 s after (the Christmas card takes its place then: ui/christmas.js). */
  _atEdge() {
    const now = eventNow();
    const next = [DOOMSDAY.opens, DOOMSDAY.ends].find((t) => t > now);
    if (next == null || next - now > 16000 || this.edgeT) return;
    this.edgeT = setTimeout(() => {
      this.edgeT = 0;
      this.refresh();
    }, next - now + 30);
  }

  /** Enter on the open sheet: its own FIGHT DR. D, when that's open (never the home's race behind it). */
  go() {
    const b = this.sheet.querySelector('#doomGo');
    if (b && !b.disabled) b.click();
  }

  /** The race HUD for the fight, on or off (the laps and the place hidden meanwhile: doomsday.css). */
  hudOn(on) {
    this.hudEl.classList.toggle('hidden', !on);
    document.getElementById('hud')?.classList.toggle('boss-race', on);
    this.shown = { sec: -1, pct: -1, power: null, world: 0 };
    this._dart(null);
    this.shown.dart = false;
    this.game.hud?.restack?.();
  }

  /** Each frame of the fight: b, the race's { clock }; boss, race/Boss.js. */
  update(b, boss) {
    if (!b || !boss) return;
    const sec = Math.ceil(b.clock);
    if (sec !== this.shown.sec) {
      this.shown.sec = sec;
      this.clock.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      this.clock.classList.toggle('low', b.clock <= 30);
    }
    const pct = Math.round((1 - boss.damage) * 1000) / 10;
    if (pct !== this.shown.pct) {
      this.shown.pct = pct;
      this.fill.style.width = `${pct}%`;
    }
    if (boss.world !== this.shown.world) {
      this.shown.world = boss.world;
      this.worldEl.textContent = WORLD_NAMES[boss.world] || WORLD_NAMES[1];
      this.hudEl.classList.toggle('world2', boss.world === 2);
      this.hudEl.classList.toggle('world3', boss.world === 3);
    }
    const power = boss.gate
      ? 'PORTAL!'
      : boss.fall
        ? 'SKY FALL!'
        : boss.twins
        ? 'IRON TWINS'
        : boss.strike
          ? 'RIFT STRIKE!'
          : boss.turn
            ? 'IRON TURN!'
            : boss.ward
              ? boss.ward.phase === 'up'
                ? 'IRON WARD'
                : 'IRON WARD…'
              : boss.bolts && !boss.bolts.fired
                ? 'HEX BOLTS!'
                : boss.rift
                  ? 'RIFT STEP'
                  : boss.aim?.on && boss.aim.lock < 0.8
                    ? 'LOCKED ON!'
                    : '';
    if (power !== this.shown.power) {
      this.shown.power = power;
      this.power.textContent = power;
      this.power.classList.toggle('on', !!power);
      this.hudEl.classList.toggle('warded', !!boss.ward); // (from its first flicker: it turns rounds away from then, Boss.blocks)
    }
    this._dart(boss.dartWarn);
  }

  /** The Doom Dart's warning (Boss.dartWarn): off, coming, or stuck with its fuse. */
  _dart(w) {
    const on = !!w;
    if (on !== this.shown.dart) {
      this.shown.dart = on;
      this.dartEl.classList.toggle('hidden', !on);
      document.body.classList.toggle('dart-on', on);
    }
    if (!on) return;
    const word = w.stuck ? 'DART ON YOUR ROOF' : 'DOOM DART INCOMING';
    if (word !== this.shown.dartWord) {
      this.shown.dartWord = word;
      this.dartWord.textContent = word;
      this.dartEl.classList.toggle('stuck', w.stuck);
    }
    this.dartFuse.style.width = `${(w.left * 100).toFixed(1)}%`;
  }

}
