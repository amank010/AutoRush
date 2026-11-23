import { LIVERIES } from '../vehicles/liveries.js';
import { TRACKS, CITIES } from '../track/layouts/index.js';
import { Multiplayer, MpError } from '../net/Multiplayer.js';
import { colorFor } from '../net/chatlog.js';

const $ = (id) => document.getElementById(id);
const LIVERY = new Map(LIVERIES.map((lv) => [lv.id, lv]));
/** A name to start from, so nobody has to type one before playing. */
const FUN_NAMES = ['Auto Raja', 'Turbo Tiwari', 'Rapid Rani', 'Nitro Nair', 'Dhoom Dhillon', 'Jugaad Jha', 'Bullet Bansal', 'Speedy Sethi', 'Tez Tara', 'Pom Pom Pinky'];
const WAKE_HINT_AFTER = 2500; // ms: a sleeping free-tier server takes a while
const PO_SIZES = [2, 3, 4, 5, 6, 7, 8]; // Play Online: how many racers a player can ask for
const PO_SIZE = 3; // (to start with; then the player's last pick)
const PO_FULL_S = 2.5; // the server's PUBLIC_FULL_MS: every seat taken, then the race
const JUST_IN_MS = 2600; // a racer who has just sat down is marked as new this long
/**
 * A city or track button of the room's settings: its name, then a lock shown
 * while the host doesn't own it. (A real element: on touch screens a button's
 * ::after is its bigger tap area, so a lock drawn there floats over the row.)
 */
function optionButton(value, name) {
  const button = document.createElement('button');
  button.dataset.v = value;
  button.dataset.name = name;
  const lock = document.createElement('i');
  lock.className = 'lock-mark';
  lock.setAttribute('aria-hidden', 'true');
  lock.textContent = '🔒';
  button.append(name, lock);
  return button;
}
export const MAX_NAME = 20; // CrazyGames usernames are up to 20 characters

/**
 * The multiplayer screens. First: your name, then PLAY ONLINE (how many
 * racers, FIND RACE: strangers searching for the same, the server filling the
 * seats), or CREATE A ROOM / a friend's PIN. Then the room: the PIN to share,
 * who is in, your auto, the host's race settings and, for the host, START;
 * or for Play Online, the seats filling and when the race starts.
 *
 * Everything shown here is re-rendered from mp.room, the server's copy of
 * the room, whenever it changes.
 */
export class LobbyUI {
  /**
   * opts: store (save function), audio, livery() -> current livery id,
   * onCycleAuto(dir), onBack(), link(pin) -> share URL, onJoined(resumed);
   * voice (VoiceChat: who is in voice, talking or muted here), onMute(pid);
   * ownsCity(id) / onLockedCity(id), ownsTrack(id) / onLockedTrack(id): a
   * host picks only cities and tracks they own (friends race them anyway).
   */
  constructor(mp, opts) {
    this.mp = mp;
    this.o = opts;
    this.root = $('lobby');
    this.name = $('mpName');
    this.pin = $('mpPin');
    document.querySelector('#mpCityOpt .seg').replaceChildren(...CITIES.map((city) => optionButton(city.id, city.name)));
    this.name.value = opts.store('mpName') || FUN_NAMES[Math.floor(Math.random() * FUN_NAMES.length)];
    const size = Number(opts.store('poSize'));
    this.poSize = PO_SIZES.includes(size) ? size : PO_SIZE;
    this.seenAt = new Map(); // pid -> when this screen first saw them in the room (JUST IN)
    this._bind();
    this._sizeButtons();
    window.addEventListener('resize', () => this.fitHead());
    // (Play Online: the seat list's clock ticks on its own, the list itself only changes with the room)
    setInterval(() => this._tickClock(), 250);
  }

  /**
   * The top row (Back / Leave, the title, CHAT) on one line: when it doesn't
   * fit, CHAT becomes just its icon, then Leave too, then the small line
   * over the title goes. Measured, not guessed from the screen size, so it
   * holds at any zoom, font and language.
   */
  fitHead() {
    const head = this.root.querySelector('.lobby-head');
    if (!head || !this.visible) return;
    const levels = ['tight', 'tighter', 'tightest'];
    head.classList.remove(...levels);
    const fits = () => {
      const kids = [...head.children].filter((el) => el.offsetParent && !/absolute|fixed/.test(getComputedStyle(el).position));
      const gap = parseFloat(getComputedStyle(head).columnGap) || 0;
      const need = kids.reduce((sum, el) => sum + el.getBoundingClientRect().width, 0) + gap * Math.max(0, kids.length - 1);
      return need <= head.clientWidth + 0.5;
    };
    for (const level of levels) {
      if (fits()) break;
      head.classList.add(level);
    }
  }

  get visible() {
    return !this.root.classList.contains('hidden');
  }

  show(on) {
    this.root.classList.toggle('hidden', !on);
    if (on) this.render();
  }

  /**
   * On CrazyGames the player's username is their name in rooms (so friends
   * recognise them); the field shows it and can't be edited.
   */
  setAccountName(username) {
    this.accountName = username;
    this.name.value = username;
    this.name.readOnly = true;
    this.name.title = 'Your CrazyGames username';
    $('mpNameLabel').textContent = 'Your CrazyGames name';
  }

  /**
   * Open on the first screen. With a PIN (from an invite link) it is filled
   * in, and if we already know the player's name it joins straight away.
   * create: open a new room straight away (CrazyGames instant multiplayer).
   */
  openEntry(pin = '', { create = false } = {}) {
    this.show(true);
    this._msg('');
    if (create && !pin) {
      this._create();
      return;
    }
    if (!pin) return;
    this.pin.value = pin;
    // straight in if we know who this is (or they are reloading into their seat)
    if (this.accountName || this.o.store('mpName') || Multiplayer.savedSeat(pin)) this._join();
    else {
      this._msg('Pick a name, then JOIN');
      this.name.focus();
      this.name.select();
    }
  }

  _bind() {
    $('lobbyBack').addEventListener('click', () => {
      this.o.audio.click();
      // (Play Online: out of the search, back to this screen to pick again or play with friends)
      if (this.mp.isPublic) {
        this.mp.leave();
        this._msg('');
        this.render();
        return;
      }
      this.o.onBack();
    });
    $('poSize').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.poSize = +b.dataset.v;
      this.o.store('poSize', String(this.poSize));
      this.o.audio.click();
      this._sizeButtons();
    });
    $('poFind').addEventListener('click', () => this._find());
    $('mpCreate').addEventListener('click', () => this._create());
    $('mpJoinForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this._join();
    });
    this.pin.addEventListener('input', () => {
      const digits = this.pin.value.replace(/\D/g, '').slice(0, 4);
      if (digits !== this.pin.value) this.pin.value = digits;
      if (digits.length === 4) this._join(); // like typing a code in a lift
    });
    this.name.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.name.blur();
    });
    $('mpPrevAuto').addEventListener('click', () => this.o.onCycleAuto(-1));
    $('mpNextAuto').addEventListener('click', () => this.o.onCycleAuto(1));
    $('mpStart').addEventListener('click', () => {
      const st = this.mp.room?.settings || {};
      const city = st.city || 'gurugram';
      if (this.o.ownsCity && !this.o.ownsCity(city)) return this.o.onLockedCity(city);
      if (this._trackLocked(st.track)) return this.o.onLockedTrack(st.track);
      this.o.audio.click();
      // a server from before tracks were bought picks Random from all of the
      // city's: pick one of the host's own here instead
      if ((st.track || 'random') === 'random' && !this.mp.supports('tracks') && this.o.ownsTrack) {
        const offered = this._offered(city);
        const mine = offered.filter((id) => this.o.ownsTrack(id));
        if (mine.length && mine.length < offered.length) {
          const pick = mine[Math.floor(Math.random() * mine.length)];
          this.mp.room.settings.track = pick;
          this.mp.setSettings({ track: pick });
        }
      }
      this.mp.start();
    });
    $('roomOpts').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      const seg = b?.closest('.seg');
      if (!b || !seg || !this.mp.isHost || this.mp.room.phase !== 'lobby') return;
      const key = seg.dataset.mp;
      const value = key === 'laps' ? +b.dataset.v : b.dataset.v;
      if (key === 'city' && this.o.ownsCity && !this.o.ownsCity(value)) return this.o.onLockedCity(value);
      if (key === 'track' && this._trackLocked(value)) return this.o.onLockedTrack(value, b);
      const st = this.mp.room.settings;
      st[key] = value; // show it now; the server echoes it to everyone
      // (another city: the server goes back to a random track of it, or its only one)
      if (key === 'city' && !TRACKS.some((t) => t.id === st.track && t.city === value)) {
        const offered = this._offered(value);
        st.track = offered.length === 1 ? offered[0] : 'random';
      }
      this.mp.setSettings({ [key]: value });
      this.o.audio.click();
      this.render();
    });
    $('roomPlayers').addEventListener('click', (e) => {
      const b = e.target.closest('.kick');
      if (b) this.mp.kick(b.dataset.pid);
      const m = e.target.closest('.pl-mute');
      if (m) this.o.onMute?.(m.dataset.pid);
    });
    $('mpCopy').addEventListener('click', () => this._copy());
    const share = $('mpShare');
    share.classList.toggle('hidden', !navigator.share);
    share.addEventListener('click', () => {
      const pin = this.mp.room?.pin;
      if (!pin) return;
      navigator.share({ title: 'Auto Rush', text: `Race me in Auto Rush! Room PIN ${pin}`, url: this.o.link(pin) }).catch(() => {});
    });
  }

  /**
   * Play Online: the clock over the seats (on the server's clock): until the
   * race starts once they are all taken, or while they fill, until about when
   * they will be.
   */
  _tickClock() {
    const room = this.mp.room;
    if (!room?.public || !this.visible) return;
    const now = this.mp.serverNow();
    const n = room.players.length;
    let label;
    let sub;
    let secs = null;
    if (room.phase !== 'lobby') {
      label = 'RACE ON';
      sub = 'You’ll be on the grid for the next one';
    } else if (room.startAt) {
      label = 'GET READY';
      sub = `${n} racers · the race is on`;
      secs = (room.startAt - now) / 1000;
    } else {
      label = room.race ? 'NEXT RACE' : 'FINDING RACERS';
      sub = `${n} of ${room.max} racers`;
      secs = (room.deadline - now) / 1000 + PO_FULL_S;
    }
    const text = secs == null ? '' : `0:${String(Math.max(0, Math.min(59, Math.ceil(secs)))).padStart(2, '0')}`;
    if ($('poWaitLabel').textContent !== label) $('poWaitLabel').textContent = label;
    if ($('poWaitSub').textContent !== sub) $('poWaitSub').textContent = sub;
    if ($('poClock').textContent !== text) $('poClock').textContent = text;
    $('poWait').classList.toggle('ready', !!room.startAt);
  }

  /** A track (not Random) this player doesn't own: they can't host it. */
  _trackLocked(id) {
    return !!id && id !== 'random' && !!this.o.ownsTrack && !this.o.ownsTrack(id);
  }

  /** The tracks of a city this server can race (a track newer than the server waits: layout.needs). */
  _offered(city) {
    return TRACKS.filter((t) => t.city === city && (!t.needs || this.mp.supports(t.needs))).map((t) => t.id);
  }

  // ------------------------------------------------------------ entering
  _playerName() {
    if (this.accountName) return this.accountName;
    const name = this.name.value.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
    if (!name) return null;
    this.name.value = name;
    this.o.store('mpName', name);
    return name;
  }

  async _create() {
    if (this.busy) return;
    const name = this._playerName();
    if (!name) return this._needName();
    this.o.audio.click();
    await this._connect(() => this.mp.create(name, this.o.livery()), 'Creating a room…');
  }

  /** Play Online: a race of this.poSize racers with whoever is searching for the same. */
  async _find() {
    if (this.busy) return;
    const name = this._playerName();
    if (!name) return this._needName();
    this.o.audio.click();
    this.o.onFind?.(this.poSize);
    await this._connect(() => this.mp.find(this.poSize, name, this.o.livery()), 'Finding a race…');
  }

  _sizeButtons() {
    for (const b of $('poSize').querySelectorAll('button')) {
      const on = +b.dataset.v === this.poSize;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
  }

  async _join() {
    if (this.busy) return;
    const pin = this.pin.value.replace(/\D/g, '');
    if (pin.length !== 4) {
      this._msg('The PIN has 4 digits', 'err');
      this.pin.focus();
      return;
    }
    // back in the room this tab was in before a reload? take the same seat
    const seat = Multiplayer.savedSeat(pin);
    const name = this._playerName();
    if (!name && !seat) return this._needName();
    this.o.audio.click();
    this.pin.blur(); // phones: put the keyboard away
    await this._connect(async () => {
      if (seat) {
        try {
          const w = await this.mp.resume(seat);
          this.resumed = true;
          return w;
        } catch {
          /* the seat has gone: join as someone new */
        }
      }
      if (!name) throw new MpError('name', 'Type your name first');
      return this.mp.join(pin, name, this.o.livery());
    }, `Joining room ${pin}…`);
  }

  _needName() {
    this._msg('Type your name first', 'err');
    this.name.focus();
  }

  async _connect(fn, text) {
    this.busy = true;
    this.resumed = false;
    this.root.classList.add('busy');
    this._msg(text);
    const slow = setTimeout(() => this._msg('Waking up the race server… the first time can take up to a minute'), WAKE_HINT_AFTER);
    try {
      await fn();
      this._msg('');
      this.o.onJoined?.(this.resumed);
    } catch (err) {
      this._msg(err.message, 'err');
      if (err.code === 'not_found') this.pin.select();
    } finally {
      clearTimeout(slow);
      this.busy = false;
      this.root.classList.remove('busy');
      this.render();
    }
  }

  /** A message on the first screen (e.g. an invite that leads nowhere). */
  notice(text, cls = '') {
    this._msg(text, cls);
  }

  _msg(text, cls = '') {
    const el = $('mpMsg');
    el.textContent = text;
    el.className = 'lobby-msg ' + cls;
  }

  /** A short message in the room (a refused request, a copied link). */
  flash(text, cls = 'warn') {
    this.flashText = { text, cls, until: performance.now() + 3000 };
    this.render();
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => this.render(), 3100);
  }

  async _copy() {
    const pin = this.mp.room?.pin;
    if (!pin) return;
    const link = this.o.link(pin);
    let ok = false;
    try {
      await navigator.clipboard.writeText(link);
      ok = true;
    } catch {
      // older browsers, or no permission: the old way
      const t = document.createElement('textarea');
      t.value = link;
      t.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(t);
      t.select();
      try {
        ok = document.execCommand('copy');
      } catch {
        /* nothing more to try */
      }
      t.remove();
    }
    const b = $('mpCopy');
    b.textContent = ok ? 'COPIED!' : `PIN ${pin}`;
    clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => (b.textContent = 'COPY LINK'), 1800);
    this.o.audio.click();
  }

  // -------------------------------------------------------------- render
  render() {
    const room = this.mp.room;
    const pub = !!room?.public;
    this.root.classList.toggle('in-room', !!room);
    this.root.classList.toggle('po-room', pub);
    $('lobbyEntry').classList.toggle('hidden', !!room);
    $('lobbyRoom').classList.toggle('hidden', !room);
    // (Play Online before its first race: CANCEL the search; after one, LEAVE the group)
    const cancel = pub && !room.race;
    $('lobbyBackWord').textContent = !room ? ' Back' : cancel ? ' Cancel' : ' Leave';
    $('lobbyBack').setAttribute('aria-label', !room ? 'Back to the menu' : cancel ? 'Stop searching' : 'Leave the room');
    $('lobbyKicker').textContent = !room ? 'PLAY ONLINE · WITH FRIENDS' : pub ? `PLAY ONLINE · ${room.max} RACERS` : 'PLAY WITH FRIENDS';
    $('lobbyTitle').textContent = pub ? 'PLAY ONLINE' : 'MULTIPLAYER';
    if (room) this._renderRoom(room);
    this.fitHead();
  }

  _renderRoom(room) {
    const mp = this.mp;
    const host = room.host === mp.me;
    const pub = !!room.public;
    $('roomPin').textContent = pub ? '' : room.pin;
    $('roomCount').textContent = `${room.players.length}/${room.max}`;
    // Play Online: no PIN to share, no settings, nobody to start it: the seats and the clock
    $('poWait').classList.toggle('hidden', !pub);
    this.root.querySelector('.pin-card').classList.toggle('hidden', pub);
    $('roomOpts').classList.toggle('hidden', pub);
    const now = performance.now();
    for (const p of room.players) if (!this.seenAt.has(p.pid)) this.seenAt.set(p.pid, this.known?.pin === room.pin ? now : 0);
    for (const pid of this.seenAt.keys()) if (!room.players.some((p) => p.pid === pid)) this.seenAt.delete(pid);

    const list = $('roomPlayers');
    list.classList.toggle('many', room.players.length > 4); // two columns
    // only someone who just walked in gets the entrance animation
    const known = this.known?.pin === room.pin ? this.known.pids : null;
    this.known = { pin: room.pin, pids: new Set(room.players.map((p) => p.pid)) };
    list.replaceChildren(
      ...room.players.map((p) => {
        const li = document.createElement('li');
        li.className = (p.pid === mp.me ? 'me ' : '') + (p.online ? '' : 'off ') + (known && !known.has(p.pid) ? 'new' : '');
        const lv = LIVERY.get(p.livery) || LIVERIES[0];
        const sw = document.createElement('span');
        sw.className = 'swatch';
        sw.style.background = lv.body;
        const name = document.createElement('span');
        name.className = 'pl-name';
        name.textContent = p.name;
        // (the same colour as their name in the chat)
        if (mp.supports('chat')) name.style.color = colorFor(p.color, p.pid);
        li.append(sw, name);
        const tag = (text, cls = '') => {
          const t = document.createElement('em');
          t.className = 'pl-tag ' + cls;
          t.textContent = text;
          li.append(t);
        };
        if (p.pid === room.host) tag('HOST');
        if (p.pid === mp.me) tag('YOU', 'you');
        if (!p.online) tag('OFFLINE', 'off');
        else if (room.phase !== 'lobby' && p.inRace) tag('RACING', 'racing');
        else if (pub && p.pid !== mp.me && now - (this.seenAt.get(p.pid) || 0) < JUST_IN_MS) tag('JUST IN', 'joined');
        const voice = this.o.voice;
        const muted = p.pid !== mp.me && !!voice?.mutedPids.has(p.pid);
        // (everything after the name and its tags sits at the row's right end)
        const right = document.createElement('span');
        right.className = 'pl-right';
        li.append(right);
        // in voice: a mic (crossed out when they muted it), lit while they talk
        if (p.voice && mp.supports('voice')) {
          const v = document.createElement('i');
          v.className = 'pl-voice' + (p.mic ? '' : ' off') + (muted ? ' hushed' : '') + (voice?.talking.has(p.pid) ? ' talk' : '');
          v.dataset.talk = p.pid;
          v.title = p.mic ? 'In voice chat' : 'In voice chat, mic muted';
          v.innerHTML = `<svg><use href="#${p.mic ? 'i-mic' : 'i-mic-off'}" /></svg>`;
          right.append(v);
        }
        const auto = document.createElement('small');
        auto.className = 'pl-auto';
        auto.textContent = lv.name;
        right.append(auto);
        // anyone else: mute them here (their chat and their voice), just for this player
        if (p.pid !== mp.me && mp.supports('chat')) {
          const m = document.createElement('button');
          m.className = 'pl-mute' + (muted ? ' on' : '');
          m.dataset.pid = p.pid;
          m.setAttribute('aria-pressed', String(muted));
          m.setAttribute('aria-label', `${muted ? 'Unmute' : 'Mute'} ${p.name}`);
          m.title = muted ? `Unmute ${p.name}` : `Mute ${p.name} (chat and voice, only for you)`;
          m.innerHTML = `<svg><use href="#${muted ? 'i-sound-off' : 'i-sound'}" /></svg>`;
          right.append(m);
          if (muted) li.classList.add('muted');
        }
        if (host && p.pid !== mp.me) {
          const k = document.createElement('button');
          k.className = 'kick';
          k.dataset.pid = p.pid;
          k.textContent = '✕';
          k.setAttribute('aria-label', `Remove ${p.name}`);
          right.append(k);
        }
        return li;
      }),
      // (Play Online: the seats still free, waiting for whoever comes)
      ...(pub
        ? Array.from({ length: Math.max(0, room.max - room.players.length) }, () => {
            const li = document.createElement('li');
            li.className = 'seat-free';
            li.innerHTML = '<span class="swatch"></span><span class="pl-name">searching<i>.</i><i>.</i><i>.</i></span>';
            return li;
          })
        : [])
    );
    list.classList.toggle('many', room.max > 4 && (room.players.length > 4 || pub));
    if (pub) {
      clearTimeout(this.justInTimer);
      const fresh = room.players.some((p) => p.pid !== mp.me && now - (this.seenAt.get(p.pid) || 0) < JUST_IN_MS);
      if (fresh) this.justInTimer = setTimeout(() => this.visible && this.render(), JUST_IN_MS + 50);
    }

    $('mpAuto').textContent = (LIVERY.get(this.o.livery()) || LIVERIES[0]).name;

    // a server from before Delhi has no city setting: Gurugram's tracks only
    const cities = mp.supports('cities');
    $('mpCityOpt').classList.toggle('hidden', !cities);
    // (a city newer than the server is offered once the server lists it: data-needs)
    for (const b of $('mpCityOpt').querySelectorAll('button[data-needs]')) b.classList.toggle('hidden', !mp.supports(b.dataset.needs));
    // (morning came with the same server update as the cities)
    document.querySelector('#roomOpts .mp-morning').classList.toggle('hidden', !cities);
    const city = (cities && room.settings.city) || 'gurugram';
    const seg = $('mpTrackSeg');
    if (seg.dataset.city !== city) {
      seg.dataset.city = city;
      // (a track newer than the server is offered once the server lists it: layout.needs)
      const tracks = this._offered(city).map((id) => TRACKS.find((t) => t.id === id));
      // (a city of one track, Mumbai's: no Random, there's nothing to pick from)
      seg.replaceChildren(...(tracks.length > 1 ? [optionButton('random', 'Random')] : []), ...tracks.map((t) => optionButton(t.id, t.tag || t.short)));
    }
    const canEdit = host && room.phase === 'lobby';
    for (const seg of $('roomOpts').querySelectorAll('.seg')) {
      const v = String(room.settings[seg.dataset.mp]);
      seg.classList.toggle('locked', !canEdit);
      for (const b of seg.querySelectorAll('button')) {
        b.classList.toggle('on', b.dataset.v === v);
        if (seg.dataset.mp === 'city') {
          const locked = this.o.ownsCity && !this.o.ownsCity(b.dataset.v);
          b.classList.toggle('city-locked', !!locked);
          b.title = locked ? 'Unlock this city to host races here' : '';
          b.setAttribute('aria-label', `${b.dataset.name || b.textContent.trim()}${locked ? ', locked for hosting' : ''}`);
        } else if (seg.dataset.mp === 'track') {
          // (as with cities: the host races only tracks they own; friends race them anyway)
          const locked = this._trackLocked(b.dataset.v);
          b.classList.toggle('track-locked', locked);
          b.title = locked ? 'Unlock this track to host races on it' : b.dataset.v === 'random' ? (host ? 'A random track of the ones you own' : 'A random track of the host’s') : '';
          b.setAttribute('aria-label', `${b.dataset.name || b.textContent.trim()}${locked ? ', locked for hosting' : ''}`);
        }
      }
    }

    const online = room.players.filter((p) => p.online).length;
    const start = $('mpStart');
    let msg = '';
    let cls = '';
    if (pub) {
      start.classList.add('hidden');
      msg = room.phase !== 'lobby' ? 'Race in progress — you’ll be on the grid for the next one' : '';
      this._tickClock();
    } else if (room.phase !== 'lobby') {
      const racing = room.players.filter((p) => p.inRace).length;
      start.classList.add('hidden');
      msg = `Race in progress (${racing} racing) — you’ll be on the grid for the next one`;
    } else if (host) {
      start.classList.remove('hidden');
      const cityLocked = this.o.ownsCity && !this.o.ownsCity(city);
      const trackLocked = !cityLocked && this._trackLocked(room.settings.track);
      start.disabled = !cityLocked && !trackLocked && online < 2;
      start.innerHTML = online < 2 ? 'WAITING FOR FRIENDS…' : 'START RACE <span class="hi">चलो!</span>';
      if (cityLocked) start.textContent = `UNLOCK ${CITIES.find((item) => item.id === city)?.name.toUpperCase() || city.toUpperCase()}`;
      else if (trackLocked) start.textContent = `UNLOCK ${(TRACKS.find((t) => t.id === room.settings.track)?.short || room.settings.track).toUpperCase()}`;
      msg = cityLocked ? 'Unlock this city to host here, or choose Gurugram'
        : trackLocked ? 'Unlock this track to host it, or pick one of yours'
        : online < 2 ? 'Share the PIN — friends join on their own phone or computer' : `${online} racers ready — start when everyone’s in`;
    } else {
      start.classList.add('hidden');
      msg = `Waiting for ${mp.player(room.host)?.name || 'the host'} to start the race…`;
    }
    if (mp.status === 'reconnecting') {
      msg = 'Connection lost — reconnecting…';
      cls = 'warn';
    } else if (this.flashText && performance.now() < this.flashText.until) {
      msg = this.flashText.text;
      cls = this.flashText.cls;
    }
    const el = $('roomMsg');
    el.textContent = msg;
    el.className = 'lobby-msg ' + cls;
  }
}
