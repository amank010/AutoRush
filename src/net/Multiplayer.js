/**
 * Online races with friends: the connection to the Auto Rush race server
 * (server/ in this repo), a copy of its clock, and the room the player is in.
 *
 * Every browser drives its own auto and streams its pose; the server keeps
 * the room, the grid, the moment the lights go green and the results. The
 * other half of the protocol is server/app/rooms.py.
 *
 * Events (mp.on(name, fn)): status, room, prepare, go, state, horn, crash,
 * cops (a friend's police units), finish, results, left, kicked, lost,
 * error; bots (Play Online: the racers this browser drives for the room,
 * { race, own: [{ pid, skill }] }); and for chat and voice: welcome
 * (with the room's recent chat), chat, chatno (one of ours refused), rtc
 * (a friend's voice setup message), ice (STUN/TURN servers for voice);
 * and for blocking and reporting (server/app/moderation.py): blocked (who
 * here this player has blocked, maybe with a key to keep), reported (the
 * answer to a report), chatoff (other racers' reports switched this
 * player's typed chat off).
 */

import { deviceId } from './device.js';
import { HIDDEN_CITIES } from '../track/cities.js';

export const PROTOCOL = 1;
/** What this build can race beyond the original game (the server keeps old builds out of Delhi). */
// what this build can race: Delhi, and the roads as rebuilt in October 2026
// (roads2: wider roads, underpasses, jumps; roads3: footpaths you can
// drive up onto, solid scenery), the real CP (cpc), police chases online
// (police); the server keeps older builds apart
// (guns: autos and police shoot; a build without them can't race one with them, see the server's BUILD_CAPS)
// (lean: poses come packed together, `S`, fewer of them from autos far off; it doesn't change the race)
// (a city this build leaves out, track/cities.js HIDDEN_CITIES: not offered, so the server never races it here)
const CAPS = ['delhi', 'roads2', 'roads3', 'cpc', 'police', 'mumbai', 'guns', 'lean', 'bengaluru', 'manali', 'bandung', 'bangkok', 'parkstreet', 'room12'].filter((c) => !HIDDEN_CITIES.includes(c));

const CONNECT_TIMEOUT = 25000; // a free-tier server can take a while to wake up
const REQUEST_TIMEOUT = 10000;
const PING_EVERY = 2000;
const DEAD_AFTER = 7000; // no pong for this long: the connection is gone
const RESUME_FOR = 110000; // the server keeps a dropped seat for 2 minutes
const SEAT_KEY = 'autorush.mpSeat';
/** The server's close code for "closed for a new version": reload, don't try to get back in (server/app/rooms.py). */
export const UPDATE_CLOSE = 4012;

/** WebSocket URL of the race server, or null when this build has none. */
export function serverUrl() {
  const base = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
  const env = import.meta.env.VITE_MP_URL;
  if (env) return env.startsWith('/') ? base + env : env;
  // `npm run dev` proxies /ws to a local server (vite.config.js)
  return import.meta.env.DEV ? base + '/ws' : null;
}

export class MpError extends Error {
  constructor(code, message) {
    super(message || MESSAGES[code] || code);
    this.code = code;
  }
}

const MESSAGES = {
  unreachable: 'Can’t reach the race server. Check your connection and try again.',
  timeout: 'The race server didn’t answer. Try again.',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Multiplayer {
  constructor(url) {
    this.url = url;
    this.ws = null;
    this.status = 'offline'; // offline | connecting | online | reconnecting
    this.room = null;
    this.me = null;
    this.token = null;
    this.offset = 0; // server clock - performance.now()
    this.rtt = 0;
    this.samples = [];
    this.prepared = 0; // the last race of this room we were told to get ready for (a reconnect says it: see _reconnect)
    this.handlers = {};
    this.pending = null;
    this.features = new Set(); // what this server can do beyond the basics (from its welcome)
    this.voiceState = { on: false, mic: false }; // ours, as last told to the server (and again on reconnecting)
    // the track ids this player owns (Game sets it from the profile): a host's
    // Random race is one of them
    this.ownedTracks = () => [];
    // Leaving the page (a reload, a link, closing the tab) must drop the
    // socket: otherwise a page frozen in the back/forward cache keeps it
    // open and looks online. The server keeps the seat, so a reload or
    // Back takes it again.
    window.addEventListener('pagehide', () => {
      if (!this.room) return;
      // (Play Online: a page that goes never comes back to its seat, not even
      // a reload, so it says it is leaving: the race hears of it at once)
      if (this.room.public) this._send({ t: 'leave' });
      this._shut();
    });
    window.addEventListener('pageshow', (e) => {
      if (e.persisted && this.room && !this.ws) this._reconnect();
    });
    // back from another app (phones freeze background tabs): check at once
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || !this.room || this.reconnecting) return;
      if (!this.ws) this._reconnect();
      else if (performance.now() - this.lastPong > DEAD_AFTER) this._closed(this.ws);
      else this._ping();
    });
  }

  on(name, fn) {
    this.handlers[name] = fn;
    return this;
  }

  _emit(name, ...args) {
    this.handlers[name]?.(...args);
  }

  get inRoom() {
    return !!this.room;
  }

  get isHost() {
    return !!this.room && this.room.host === this.me;
  }

  /** In a Play Online room (strangers, found by searching): no host, no PIN to share. */
  get isPublic() {
    return !!this.room?.public;
  }

  player(pid) {
    return this.room?.players.find((p) => p.pid === pid) || null;
  }

  /** The server's clock (ms), as well as this browser can tell. */
  serverNow() {
    return performance.now() + this.offset;
  }

  // ------------------------------------------------------------ requests
  /**
   * An event's prize auto goes with its winner's pass (net/prizes.js): the race server seats
   * nobody in one without it. passFor(livery id) → the pass or null (Game sets it).
   */
  _pass(livery) {
    const pass = this.passFor?.(livery);
    return pass ? { pass } : {};
  }

  async create(name, livery) {
    await this._open();
    return this._request({ t: 'create', name, livery, ...this._pass(livery), v: PROTOCOL, caps: CAPS, tracks: this.ownedTracks(), dev: deviceId() });
  }

  async join(pin, name, livery) {
    await this._open();
    return this._request({ t: 'join', pin, name, livery, ...this._pass(livery), v: PROTOCOL, caps: CAPS, tracks: this.ownedTracks(), dev: deviceId() });
  }

  /**
   * Play Online: a seat in the race everyone searching goes into, up to eight
   * people, on that room's clock (10 s at most; the server may later move us,
   * with a fresh `welcome`, into another room waiting at the same time). (`wait`
   * and `size` for the servers from when players chose them.) A server from
   * before Play Online answers that we aren't in a room: 'no_public'.
   */
  async find(name, livery) {
    await this._open();
    try {
      return await this._request({ t: 'find', wait: 10, size: 8, name, livery, ...this._pass(livery), v: PROTOCOL, caps: CAPS, tracks: this.ownedTracks(), dev: deviceId() });
    } catch (err) {
      if (err.code === 'no_room') throw new MpError('no_public', 'Play Online isn’t on the race server yet — race friends with a PIN meanwhile');
      throw err;
    }
  }

  /**
   * Play Online, over the line while others race on: a seat in the next race
   * now (the room waiting for its race, or a new one), not once they are all
   * over the line. The answer is that room's welcome, as for find; a room
   * already between races is the next race, and answers with its welcome again.
   * `moving` while it is on its way (the Play Online screen says so).
   */
  async next() {
    // (asked from inside a welcome, as by a page back from a dropped connection
    // whose race went on without it: that request is done once the welcome has
    // been read, a moment later)
    if (this.pending) await null;
    // (only on a live connection with nothing else on its way: a reconnect's resume is never crossed)
    if (this.pending || this.status !== 'online' || this.ws?.readyState !== WebSocket.OPEN) throw new MpError('busy', 'Not now');
    this.moving = true;
    try {
      return await this._request({ t: 'next' });
    } finally {
      this.moving = false;
    }
  }

  /** Take back a seat kept from before a page reload (see savedSeat). */
  async resume(seat) {
    await this._open();
    return this._request({ t: 'resume', pin: seat.pin, pid: seat.pid, token: seat.token, v: PROTOCOL, caps: CAPS, tracks: this.ownedTracks(), ...this._voiceResume() });
  }

  /** (a reloaded page is out of voice; one back from a dropped connection may still be in it) */
  _voiceResume() {
    return { voice: this.voiceState.on, mic: this.voiceState.mic };
  }

  /** The seat this tab held in room `pin` before a reload, if any. */
  static savedSeat(pin) {
    try {
      const s = JSON.parse(sessionStorage.getItem(SEAT_KEY));
      return s && s.pin === pin ? s : null;
    } catch {
      return null;
    }
  }

  leave() {
    if (this.room) this._send({ t: 'leave' });
    this._shut(); // the close goes out after the "leave" above
    this._dropRoom();
    this._setStatus('offline');
  }

  setLivery(livery) {
    this._send({ t: 'livery', livery, ...this._pass(livery) });
  }

  setSettings(patch) {
    this._send({ t: 'settings', ...patch });
  }

  /**
   * The tracks this player owns changed (one bought): the server picks a
   * Random track from the host's own. Sent while in a room; joining and
   * resuming send them anyway.
   */
  setTracks() {
    if (this.room && this.supports('tracks')) this._send({ t: 'owned', tracks: this.ownedTracks() });
  }

  start() {
    this._send({ t: 'start' });
  }

  loaded(race) {
    this._send({ t: 'loaded', race });
  }

  /**
   * One pose of the local auto, and (bots: [[pid, pose], …]) of the autos this
   * browser drives for the room (dropped when the connection is congested).
   */
  sendState(d, bots = null) {
    if (this.ws?.bufferedAmount > 32768) return;
    this._send(bots?.length ? { t: 's', d, b: bots } : { t: 's', d });
  }

  /** as: a bot we drive (its pid), for whose horn, crash, gunfire or finish this is. */
  horn(as = null) {
    this._send(as ? { t: 'horn', as } : { t: 'horn' });
  }

  /** Does the server relay `name` (e.g. 'crash')? Older servers answer unknown messages with an error. */
  supports(name) {
    return this.features.has(name);
  }

  /** A chat message (see chatlog.js); false when this server has no chat. */
  chat(msg) {
    if (!this.supports('chat') || this.ws?.readyState !== WebSocket.OPEN) return false;
    this._send(msg);
    return true;
  }

  /** Into or out of voice chat, the mic on or off; `ice`: send the STUN/TURN servers too. */
  voice(on, mic, ice = false) {
    this.voiceState = { on: !!on, mic: !!on && !!mic };
    if (this.supports('voice')) this._send({ t: 'voice', on: !!on, mic: !!on && !!mic, ...(ice ? { ice: true } : {}) });
  }

  /** A voice setup message for friend `pid` (the server passes it to them alone). */
  rtc(pid, d) {
    if (this.supports('voice')) this._send({ t: 'rtc', to: pid, d });
  }

  /** We flipped `pid`'s auto: d = [server time, …CrashBody.pack, closing speed]. */
  crash(pid, d, as = null) {
    if (this.supports('crash')) this._send(as ? { t: 'crash', p: pid, d, as } : { t: 'crash', p: pid, d });
  }

  /**
   * The police after us, for the others to see (race/Police.js: [server time,
   * state, …each unit]); `to`: just these racers (the ones near enough), or
   * null for everyone. Dropped when the connection is congested, as poses are,
   * unless it says the chase is over (no units in it).
   */
  cops(d, to = null, as = null) {
    if (!this.supports('police')) return;
    if (d.length > 2 && this.ws?.bufferedAmount > 32768) return;
    const msg = to ? { t: 'cops', d, to } : { t: 'cops', d };
    if (as) msg.as = as; // (a Play Online bot's police, run by this browser)
    this._send(msg);
  }

  /**
   * Gunfire (weapons/Combat.js): d [time, kind, ...numbers]; to: a victim's pid
   * (a hit goes to them alone). Only to a server that passes it on ('guns').
   */
  gun(d, to = null, as = null) {
    if (!this.supports('guns')) return;
    const msg = to ? { t: 'gun', d, to } : { t: 'gun', d };
    if (as) msg.as = as;
    this._send(msg);
  }

  finish(race, time, best, as = null) {
    const msg = { t: 'finish', race, time, best: isFinite(best) ? best : null };
    if (as) msg.as = as;
    this._send(msg);
  }

  retire() {
    this._send({ t: 'retire' });
  }

  kick(pid) {
    this._send({ t: 'kick', pid });
  }

  /** Block (on) or unblock someone here, for this player only; the server answers `blocked`. */
  block(pid, on = true) {
    if (this.supports('report')) this._send({ t: 'block', p: pid, on: !!on });
  }

  /** This player's block keys (after every welcome): the server answers who here they match. */
  sendBlocks(keys) {
    if (this.supports('report')) this._send({ t: 'blocks', k: keys });
  }

  /** Report someone here (or who has just left) to the operator; reason: abuse | sexual | spam | name | other. */
  report(pid, reason) {
    if (!this.supports('report') || this.ws?.readyState !== WebSocket.OPEN) return false;
    this._send({ t: 'report', p: pid, r: reason });
    return true;
  }

  // ---------------------------------------------------------- connection
  _setStatus(s) {
    if (this.status === s) return;
    this.status = s;
    this._emit('status', s);
  }

  _send(msg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  _open() {
    if (this.ws && this._openPromise) return this._openPromise;
    this._setStatus(this.room ? 'reconnecting' : 'connecting');
    let ws;
    try {
      ws = new WebSocket(this.url);
    } catch {
      return Promise.reject(new MpError('unreachable'));
    }
    this.ws = ws;
    this._openPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new MpError('unreachable'));
        this._closed(ws);
      }, CONNECT_TIMEOUT);
      ws.onopen = () => {
        clearTimeout(timer);
        this._opened();
        resolve();
      };
      ws.onclose = (e) => {
        clearTimeout(timer);
        reject(new MpError('unreachable'));
        this._closed(ws, e.code);
      };
      ws.onmessage = (e) => this._message(e.data);
    });
    return this._openPromise;
  }

  _opened() {
    this.lastPong = performance.now();
    this.samples = [];
    // a quick burst to learn the clock, then a steady heartbeat
    for (let i = 0; i < 5; i++) setTimeout(() => this._ping(), i * 150);
    clearInterval(this.pingTimer);
    let beat = performance.now();
    this.pingTimer = setInterval(() => {
      const now = performance.now();
      // (the page itself stood still, a slow graphics card on a new city: what came
      // meanwhile, the lights too, is only unread. One more beat before giving up)
      const stalled = now - beat > PING_EVERY * 2;
      beat = now;
      if (!stalled && now - this.lastPong > DEAD_AFTER) {
        this._closed(this.ws); // don't wait for TCP to notice
        return;
      }
      this._ping();
    }, PING_EVERY);
  }

  _ping() {
    this._send({ t: 'ping', c: performance.now() });
  }

  _pong(m) {
    if (!Number.isFinite(m.c) || !Number.isFinite(m.s)) return;
    const now = performance.now();
    this.lastPong = now;
    const rtt = now - m.c;
    if (!(rtt >= 0 && rtt < 5000)) return;
    this.samples.push({ rtt, offset: m.s + rtt / 2 - now });
    if (this.samples.length > 12) this.samples.shift();
    // the quickest round trip had the least time to be delayed one way only
    const best = this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a));
    this.offset = best.offset;
    this.rtt = best.rtt;
  }

  /** A socket closed (or was given up on): try to get the seat back. */
  _closed(ws, code) {
    if (!ws || ws !== this.ws) return;
    this._shut();
    this.pending?.reject(new MpError('unreachable'));
    this.pending = null;
    // a new version of the server is taking over: the room has gone with the
    // old one; the game says so and restarts (ui/update.js), no reconnecting
    if (code === UPDATE_CLOSE) {
      this._setStatus('offline');
      this._dropRoom();
      this._emit('update', { now: true });
      return;
    }
    // 4000: this seat was taken over by a newer connection; 4001: kicked
    if (this.room && code !== 4000 && code !== 4001) this._reconnect();
    else {
      this._setStatus('offline');
      if (this.room) {
        this._dropRoom();
        this._emit(code === 4001 ? 'kicked' : 'lost', true);
      }
    }
  }

  async _reconnect() {
    if (this.reconnecting) return;
    this.reconnecting = true;
    const until = performance.now() + RESUME_FOR;
    let delay = 400;
    let gone = false;
    while (this.room && performance.now() < until) {
      try {
        await this._open();
        // (race: the server says again what was said while we were cut off, the race to get ready for and its lights)
        await this._request({ t: 'resume', pin: this.room.pin, pid: this.me, token: this.token, race: this.prepared, v: PROTOCOL, caps: CAPS, tracks: this.ownedTracks(), ...this._voiceResume() });
        this.reconnecting = false;
        return;
      } catch (err) {
        if (err.code === 'gone' || err.code === 'version') {
          gone = true;
          break;
        }
        await sleep(delay);
        delay = Math.min(delay * 2, 3000);
      }
    }
    this.reconnecting = false;
    if (!this.room) return; // left meanwhile
    this._shut();
    this._dropRoom();
    this._setStatus('offline');
    this._emit('lost', gone);
  }

  /** Forget the socket: no more events from it, and close it. */
  _shut() {
    const ws = this.ws;
    this.ws = null;
    this._openPromise = null;
    clearInterval(this.pingTimer);
    if (!ws) return;
    ws.onopen = ws.onclose = ws.onmessage = null;
    try {
      ws.close(1000);
    } catch {
      /* already closed */
    }
  }

  /** Send a create/join/resume and wait for the welcome (or the refusal). */
  _request(msg) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending === mine) this.pending = null; // (not a newer request's)
        reject(new MpError('timeout'));
      }, REQUEST_TIMEOUT);
      const mine = (this.pending = {
        resolve: (m) => {
          clearTimeout(timer);
          resolve(m);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      this._send(msg);
    });
  }

  _message(data) {
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    if (!m || typeof m !== 'object' || Array.isArray(m)) return;
    switch (m.t) {
      case 's':
        this._emit('state', m.p, m.d);
        break;
      case 'S':
        // (lean: several autos' poses in one message)
        if (Array.isArray(m.b)) for (const e of m.b) if (Array.isArray(e) && typeof e[0] === 'string') this._emit('state', e[0], e[1]);
        break;
      case 'bots':
        this._emit('bots', m);
        break;
      case 'pong':
        this._pong(m);
        break;
      case 'welcome':
        if (m.room?.pin !== this.room?.pin) this.prepared = 0; // (another room: its races count from 1)
        this.me = m.pid;
        this.token = m.token;
        this.features = new Set(Array.isArray(m.features) ? m.features : []);
        this._setRoom(m.room);
        this._saveSeat();
        this._emit('welcome', m); // (the room's recent chat: before 'online', so a resend goes after it)
        this._setStatus('online');
        this.pending?.resolve(m);
        this.pending = null;
        break;
      case 'chat':
        this._emit('chat', m);
        break;
      case 'chatno':
        this._emit('chatno', m.c, m.why);
        break;
      case 'rtc':
        this._emit('rtc', m.p, m.d);
        break;
      case 'ice':
        this._emit('ice', m.servers);
        break;
      case 'blocked':
        this._emit('blocked', m);
        break;
      case 'reported':
        this._emit('reported', m);
        break;
      case 'chatoff':
        this._emit('chatoff');
        break;
      case 'room':
        this._setRoom(m.room);
        break;
      case 'err':
        if (this.pending) {
          this.pending.reject(new MpError(m.code, m.msg));
          this.pending = null;
        } else this._emit('error', new MpError(m.code, m.msg));
        break;
      case 'prepare':
        this.prepared = m.race;
        this._emit('prepare', m);
        break;
      case 'go':
        this._emit('go', m);
        break;
      case 'horn':
        this._emit('horn', m.p);
        break;
      case 'crash':
        this._emit('crash', m.p, m.by, m.d);
        break;
      case 'cops':
        this._emit('cops', m.p, m.d);
        break;
      case 'gun':
        this._emit('gun', m.p, m.to ?? null, m.d);
        break;
      case 'fin':
        this._emit('finish', m);
        break;
      case 'results':
        this._emit('results', m);
        break;
      case 'left':
        this._emit('left', m.p, m.reason);
        break;
      case 'kicked':
        this._dropRoom();
        this._emit('kicked');
        break;
      case 'update':
        // (the server is being replaced by a new version: { in } s, { race } after it, { now })
        this._emit('update', m);
        break;
    }
  }

  _setRoom(room) {
    this.room = room;
    this._emit('room', room);
  }

  _dropRoom() {
    if (!this.room) return;
    this.room = null;
    this.prepared = 0;
    this.me = this.token = null;
    this.voiceState = { on: false, mic: false };
    try {
      sessionStorage.removeItem(SEAT_KEY);
    } catch {
      /* storage unavailable */
    }
    this._emit('room', null);
  }

  _saveSeat() {
    try {
      sessionStorage.setItem(SEAT_KEY, JSON.stringify({ pin: this.room.pin, pid: this.me, token: this.token }));
    } catch {
      /* storage unavailable: a reload just joins as someone new */
    }
  }
}
