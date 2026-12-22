/**
 * Voice chat with friends in the room.
 *
 * Every two players in voice talk over their own WebRTC connection (a mesh:
 * at most 7 per browser: the server keeps voice to eight at a time, in a room
 * of up to 12), so the sound goes straight from
 * one player's browser to the other's. It never passes through the race
 * server, which costs nothing per minute of talk and adds no delay: the
 * server only passes each pair's few setup messages (`rtc`: an offer, an
 * answer and the network addresses to try), see server/app/rooms.py.
 *
 * Who calls whom is fixed, so two browsers never call each other at once:
 * the player with the lower number (p1 < p2) sends the offer. A connection
 * that drops (a phone moving from Wi-Fi to 4G) is rebuilt by that player,
 * sooner and then less often. The server hands out the STUN/TURN servers
 * (server/app/ice.py): with a TURN relay set up there, pairs on networks
 * that allow no direct path still connect, through the relay.
 *
 * The sound: Opus, mono, up to 32 kbit/s, silence suppression (DTX: next to
 * nothing is sent while nobody talks) and forward error correction (a lost
 * packet is patched from the next one). The browser cancels echo (the game
 * playing through the speakers), suppresses noise and levels the voice.
 * Friends are played through plain <audio> elements: the browser's lowest
 * delay path. Who is talking comes from the RTP audio levels, no extra
 * processing.
 *
 * Joining is the player's choice (a tap: the browser asks for the mic). A
 * player who refuses the mic, or whose site doesn't allow one (some game
 * portals), still hears everyone: listen only.
 */

export const ICE_DEFAULT = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
const PART = 1400; // characters of description per setup message (the server takes up to 2 KB a message)
const CAND_BATCH_MS = 50; // network candidates found close together go in one message
const CONNECT_WITHIN = 15000; // ms an attempt has to connect before it is tried again
const DISCONNECT_GRACE = 5000; // ms a connection may stay 'disconnected' (a network blip) before it is rebuilt
const RETRY_FIRST = 1500; // ms, doubling after each failure…
const RETRY_MAX = 30000; // …up to this
const NUDGE_AFTER = 7000; // ms without the expected offer before asking for one
const ICE_WAIT = 1500; // ms an answer waits for this player's STUN/TURN servers to arrive
const STATE_DEBOUNCE = 250; // ms: quick mute/unmute taps are sent as one
const TICK_MS = 120; // who is talking, checked this often
const SPEAK_LEVEL = 0.03; // RTP audio level (0..1) above which a friend is talking
const SPEAK_SELF = 0.018; // RMS of the player's own mic above which they are
const SPEAK_HOLD = 450; // ms the talking light stays on after the voice drops
const MIC = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
const OPUS = { minptime: 10, useinbandfec: 1, usedtx: 1, maxaveragebitrate: 32000, stereo: 0, 'sprop-stereo': 0 };

/** Can this browser do voice chat at all (hear friends)? */
export function voiceSupported() {
  return typeof window !== 'undefined' && typeof window.RTCPeerConnection === 'function';
}

/** …and send its own voice (a mic API, which needs https). */
export function micSupported() {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && window.isSecureContext !== false;
}

/** The player number of a pid ("p12" -> 12). */
const rank = (pid) => parseInt(String(pid).slice(1), 10) || 0;

/** Does `me` send the offer to `them`? (the lower number calls) */
export function callsFirst(me, them) {
  return rank(me) < rank(them);
}

/**
 * The Opus line of a description tuned for voice over a phone network
 * (see OPUS). Each side states what it wants to receive, so both tune
 * their own descriptions.
 */
export function tuneOpus(sdp) {
  const m = /a=rtpmap:(\d+) opus\/48000(?:\/2)?/i.exec(sdp);
  if (!m) return sdp;
  const pt = m[1];
  const fmtp = new RegExp(`a=fmtp:${pt} ([^\\r\\n]*)`);
  const merge = (params) => {
    const out = new Map();
    for (const kv of params.split(';')) {
      const [k, v] = kv.split('=').map((s) => s?.trim());
      if (k) out.set(k, v ?? '');
    }
    for (const [k, v] of Object.entries(OPUS)) out.set(k, String(v));
    return [...out].map(([k, v]) => (v === '' ? k : `${k}=${v}`)).join(';');
  };
  if (fmtp.test(sdp)) return sdp.replace(fmtp, (all, params) => `a=fmtp:${pt} ${merge(params)}`);
  return sdp.replace(m[0], `${m[0]}\r\na=fmtp:${pt} ${merge('')}`);
}

/** A description cut into parts small enough for one setup message each. */
export function splitSdp(sdp) {
  const text = sdp.replace(/\r\n/g, '\n'); // (put back on arrival: saves a byte a line)
  const parts = [];
  for (let i = 0; i < text.length; i += PART) parts.push(text.slice(i, i + PART));
  return parts.length ? parts : [''];
}

/** Collects a description's parts as they arrive; the whole of it once all are in. */
export function joinPart(store, d) {
  if (!Number.isInteger(d.part) || !Number.isInteger(d.of) || d.of < 1 || d.of > 20 || d.part < 0 || d.part >= d.of || typeof d.sdp !== 'string') return null;
  if (!store.parts || store.parts.s !== d.s || store.parts.k !== d.k || store.parts.of !== d.of) store.parts = { s: d.s, k: d.k, of: d.of, got: new Array(d.of) };
  store.parts.got[d.part] = d.sdp;
  if (store.parts.got.filter((x) => x != null).length < d.of) return null;
  const sdp = store.parts.got.join('').replace(/\r?\n/g, '\r\n');
  store.parts = null;
  return sdp;
}

/** The ICE servers the race server sent, checked (anything odd: the default). */
export function cleanIce(servers) {
  if (!Array.isArray(servers)) return null;
  const out = [];
  for (const s of servers.slice(0, 6)) {
    if (!s || typeof s !== 'object') continue;
    const urls = (Array.isArray(s.urls) ? s.urls : [s.urls]).filter((u) => typeof u === 'string' && /^(stuns?|turns?):/.test(u)).slice(0, 4);
    if (!urls.length) continue;
    const entry = { urls };
    if (typeof s.username === 'string') entry.username = s.username;
    if (typeof s.credential === 'string') entry.credential = s.credential;
    out.push(entry);
  }
  return out.length ? out : null;
}

const newSession = () => 1 + Math.floor(Math.random() * 2 ** 30);

class Peer {
  constructor(pid) {
    this.pid = pid;
    this.pc = null;
    this.s = 0; // the session (offer) this connection belongs to
    this.offerer = false;
    this.state = 'idle'; // idle | connecting | connected | failed
    this.attempts = 0;
    this.timer = 0; // connect timeout / next retry
    this.nudge = 0;
    this.lostTimer = 0;
    this.parts = null;
    this.queued = []; // candidates that came before the description they belong to
    this.outCands = [];
    this.candTimer = 0;
    this.described = false; // our offer/answer has gone out (candidates follow it)
    this.audio = null;
    this.receiver = null;
    this.online = true;
    this.speakingUntil = 0;
    this.everConnected = false;
  }
}

export class VoiceChat {
  /**
   * mp: the Multiplayer connection. opts.onChange(what): something on screen
   * should change ('state', 'peers', 'talk', 'blocked', 'mic'). opts.audioCtx():
   * the game's AudioContext (for the own-mic level), or null.
   */
  constructor(mp, { onChange, audioCtx } = {}) {
    this.mp = mp;
    this.onChange = onChange || (() => {});
    this.audioCtx = audioCtx || (() => null);
    this.on = false;
    this.joining = false;
    this.wantMic = true; // the player's mute button (true: unmuted)
    this.stream = null;
    this.track = null;
    this.micError = ''; // why there is no mic ('' when there is, or before trying)
    this.peers = new Map();
    this.iceServers = null;
    this.iceWaiters = [];
    this.mutedPids = new Set(); // friends this player has muted (their voice and their chat)
    this.hushedBy = null; // (pid) => true for a player this player has blocked (net/blocks.js): silent too
    this.volume = 1;
    this.blocked = false; // the browser holds playback back until the next tap
    this.talking = new Set(); // pids talking now (this player's own pid too)
    this.pool = []; // <audio> elements unlocked by the tap that joined (Safari)
    this.sinks = null;
    this.stateTimer = 0;
    this.tickTimer = 0;
    if (typeof document !== 'undefined') {
      // Off to another app: the mic goes quiet (friends shouldn't hear the
      // room you are in now), and comes back with the game. A mic the system
      // took away meanwhile is asked for again.
      document.addEventListener('visibilitychange', () => {
        if (!this.on) return;
        if (document.hidden) {
          if (!this.micLive) return;
          this.away = true;
          this.track.enabled = false;
          this._sendState(true);
          this.onChange('mic');
          return;
        }
        if (this.away) {
          this.away = false;
          if (this.track) this.track.enabled = this.wantMic;
          this._sendState(true);
          this.onChange('mic');
        }
        if (!this.track && this.micError === 'stopped') this._regainMic();
      });
      // a page put away (closed, reloaded, frozen in the back/forward cache) is out of voice
      window.addEventListener('pagehide', () => this.on && this.leave());
    }
  }

  get supported() {
    return voiceSupported();
  }

  /** Talking into the room right now (in voice, a mic, not muted, the game in front). */
  get micLive() {
    return this.on && !!this.track && this.wantMic && !this.away;
  }

  /** In voice without a mic: hears everyone, can't talk. */
  get listenOnly() {
    return this.on && !this.track;
  }

  /** Friends connected (and how many are in voice). */
  counts() {
    let connected = 0;
    for (const p of this.peers.values()) if (p.state === 'connected') connected++;
    return { connected, peers: this.peers.size };
  }

  peerState(pid) {
    return this.peers.get(pid)?.state || '';
  }

  // ------------------------------------------------------------ the player
  /** Into voice: asks for the mic (call it from a tap or a key). */
  async join() {
    if (this.on || this.joining || !this.supported || !this.mp.inRoom) return;
    this.joining = true;
    this.wantMic = true; // (joining means talking: a mute from last time doesn't carry over)
    this._prime(); // (inside the tap: lets the friends' <audio> play later, Safari)
    this.micError = '';
    let stream = null;
    if (micSupported()) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: MIC, video: false });
      } catch (err) {
        // (inside a game portal's frame the portal, not the player, decides: nothing to allow)
        const framed = (() => {
          try {
            return window.top !== window;
          } catch {
            return true;
          }
        })();
        this.micError = err?.name === 'NotAllowedError' || err?.name === 'SecurityError' ? (framed ? 'framed' : 'blocked') : err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError' ? 'none' : 'busy';
      }
    } else this.micError = 'unsupported';
    this.joining = false;
    if (!this.mp.inRoom) {
      stream?.getTracks().forEach((t) => t.stop());
      return;
    }
    this._useStream(stream);
    this.on = true;
    this._sendState(true, true);
    this.tickTimer = setInterval(() => this._tick(), TICK_MS);
    this.onChange('state');
    this.reconcile(this.mp.room);
  }

  /** Out of voice: every connection closed, the mic switched off. */
  leave() {
    if (!this.on && !this.joining) return;
    this.on = false;
    this.away = false;
    for (const pid of [...this.peers.keys()]) this._drop(pid);
    this._useStream(null);
    clearInterval(this.tickTimer);
    this.tickTimer = 0;
    this.talking.clear();
    this.iceServers = null;
    this.blocked = false;
    this._sendState(true);
    this.onChange('state');
  }

  setMuted(muted) {
    this.wantMic = !muted;
    if (this.track) this.track.enabled = this.wantMic && !this.away;
    this._sendState();
    this.onChange('mic');
  }

  /** The mic button: unmute/mute; out of voice, join; no mic yet, ask again. */
  async toggleMic() {
    if (!this.on) return this.join();
    if (!this.track) {
      if (micSupported() && this.micError !== 'unsupported') await this._regainMic();
      return;
    }
    this.setMuted(this.wantMic);
  }

  /** Mute a friend here (their voice, and their chat in the UI): only for this player. */
  muteFriend(pid, muted) {
    if (muted) this.mutedPids.add(pid);
    else this.mutedPids.delete(pid);
    const p = this.peers.get(pid);
    if (p?.audio) p.audio.muted = this._hushed(pid);
    this.onChange('peers');
  }

  /** Whether a friend's voice is silent here: muted, or blocked. */
  _hushed(pid) {
    return this.mutedPids.has(pid) || !!this.hushedBy?.(pid);
  }

  /** Someone was blocked or unblocked: every voice heard (or not) again by that. */
  rehush() {
    for (const p of this.peers.values()) if (p.audio) p.audio.muted = this._hushed(p.pid);
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    for (const p of this.peers.values()) if (p.audio) p.audio.volume = this.volume;
  }

  /** The browser wanted a tap before playing friends' voices: this is it. */
  unblock() {
    if (!this.blocked) return;
    this.blocked = false;
    for (const p of this.peers.values()) p.audio?.play().catch(() => (this.blocked = true));
    this.onChange('blocked');
  }

  // -------------------------------------------------------- from the room
  /** The room changed: connect to friends who joined voice, drop those who left. */
  reconcile(room) {
    if (!room) {
      if (this.on || this.joining) this.leave();
      return;
    }
    if (!this.on) return;
    const me = this.mp.me;
    const want = new Map();
    for (const p of room.players) if (p.pid !== me && p.voice) want.set(p.pid, p);
    for (const pid of [...this.peers.keys()]) if (!want.has(pid)) this._drop(pid);
    for (const [pid, info] of want) {
      let peer = this.peers.get(pid);
      if (!peer) {
        peer = new Peer(pid);
        this.peers.set(pid, peer);
      }
      peer.online = info.online;
      if (peer.state === 'idle' || (peer.state === 'failed' && !peer.timer)) this._start(peer);
    }
    // the server's copy of this player's voice state differs (a message lost
    // in a reconnect, or one it held back): say it again
    const mine = room.players.find((p) => p.pid === me);
    if (mine && (mine.voice !== this.on || !!mine.mic !== this.micLive) && !this.stateTimer) this._sendState(false, false, 900);
    this.onChange('peers');
  }

  /** The race server's connection is back (or went). */
  onStatus(status) {
    if (!this.on || status !== 'online') return;
    for (const peer of this.peers.values()) if (peer.state === 'failed' || peer.state === 'idle') this._start(peer, true);
  }

  /** STUN/TURN servers for this room, from the race server. */
  onIce(servers) {
    const ice = cleanIce(servers);
    if (!ice) return;
    this.iceServers = ice;
    for (const w of this.iceWaiters.splice(0)) w();
    for (const p of this.peers.values()) {
      try {
        p.pc?.setConfiguration({ ...p.pc.getConfiguration(), iceServers: ice });
      } catch {
        /* an older browser: the next connection uses them */
      }
    }
  }

  /** A setup message from friend `pid` (relayed by the server). */
  onRtc(pid, d) {
    if (!this.on || !d || typeof d !== 'object' || typeof pid !== 'string' || pid === this.mp.me) return;
    let peer = this.peers.get(pid);
    if (!peer) {
      // (their offer beat the room update saying they joined voice)
      if (d.k !== 'offer') return;
      peer = new Peer(pid);
      this.peers.set(pid, peer);
    }
    const s = d.s;
    if (!Number.isInteger(s)) return;
    switch (d.k) {
      case 'offer': {
        if (callsFirst(this.mp.me, pid)) return; // (we call them, never the other way round)
        const sdp = joinPart(peer, d);
        if (sdp) this._answer(peer, s, sdp);
        break;
      }
      case 'answer': {
        if (!peer.offerer || s !== peer.s || !peer.pc) return;
        const sdp = joinPart(peer, d);
        if (sdp) this._accept(peer, s, sdp);
        break;
      }
      case 'ice': {
        if (!Array.isArray(d.c)) return;
        for (const c of d.c.slice(0, 30)) {
          if (!c || typeof c.candidate !== 'string') continue;
          const cand = { candidate: c.candidate.slice(0, 600), sdpMid: typeof c.sdpMid === 'string' ? c.sdpMid : null, sdpMLineIndex: Number.isInteger(c.sdpMLineIndex) ? c.sdpMLineIndex : null };
          if (s === peer.s && peer.pc?.remoteDescription) peer.pc.addIceCandidate(cand).catch(() => {});
          else peer.queued.push({ s, cand });
        }
        if (peer.queued.length > 60) peer.queued.splice(0, peer.queued.length - 60);
        break;
      }
      case 'retry':
        // the answering side lost the connection (or never got an offer): call
        // again, at once the first few times, then at the back-off's pace
        if (peer.offerer || callsFirst(this.mp.me, pid)) {
          if (peer.state !== 'connected' || s === peer.s) this._start(peer, peer.attempts < 3);
        }
        break;
    }
  }

  // ----------------------------------------------------------- connecting
  _start(peer, now = false) {
    clearTimeout(peer.timer);
    peer.timer = 0;
    if (!this.on) return;
    if (callsFirst(this.mp.me, peer.pid)) {
      const wait = now || !peer.attempts ? 0 : Math.min(RETRY_MAX, RETRY_FIRST * 2 ** (peer.attempts - 1)) * (0.8 + Math.random() * 0.4);
      peer.state = peer.state === 'connected' ? 'connected' : 'connecting';
      peer.timer = setTimeout(() => {
        peer.timer = 0;
        if (!this.peers.has(peer.pid) || !this.on) return;
        // (the server can't pass messages now: wait for it, see onStatus)
        if (this.mp.status !== 'online' || !peer.online) {
          peer.state = 'failed';
          this.onChange('peers');
          return;
        }
        this._offer(peer);
      }, wait);
    } else {
      // they call us: if no offer comes, ask for one
      peer.state = peer.state === 'connected' ? 'connected' : 'connecting';
      clearTimeout(peer.nudge);
      peer.nudge = setTimeout(() => {
        peer.nudge = 0;
        if (this.on && this.peers.get(peer.pid) === peer && peer.state !== 'connected') this._signal(peer, { k: 'retry', s: peer.s || 0 });
      }, NUDGE_AFTER + Math.random() * 1000);
    }
  }

  _newPc(peer) {
    this._closePc(peer);
    const pc = new RTCPeerConnection({ iceServers: this.iceServers || ICE_DEFAULT, bundlePolicy: 'max-bundle', rtcpMuxPolicy: 'require' });
    peer.pc = pc;
    peer.described = false;
    peer.outCands = [];
    pc.onicecandidate = (e) => {
      if (peer.pc !== pc || !e.candidate || !e.candidate.candidate) return;
      peer.outCands.push(e.candidate.toJSON ? e.candidate.toJSON() : { candidate: e.candidate.candidate, sdpMid: e.candidate.sdpMid, sdpMLineIndex: e.candidate.sdpMLineIndex });
      if (peer.described && !peer.candTimer) peer.candTimer = setTimeout(() => this._flushCands(peer), CAND_BATCH_MS);
    };
    pc.ontrack = (e) => {
      if (peer.pc !== pc) return;
      peer.receiver = e.receiver;
      this._play(peer, e.track, e.streams?.[0]);
    };
    const watch = () => this._pcState(peer, pc);
    pc.onconnectionstatechange = watch;
    pc.oniceconnectionstatechange = watch;
    return pc;
  }

  async _offer(peer) {
    peer.offerer = true;
    const s = (peer.s = newSession());
    peer.attempts++;
    // a repeat attempt asks for fresh servers too (new TURN credentials, a changed network)
    if (peer.attempts > 1) this._sendState(true, true);
    try {
      const pc = this._newPc(peer);
      const tr = pc.addTransceiver(this.track || 'audio', { direction: 'sendrecv', streams: this.stream ? [this.stream] : [] });
      this._preferOpus(tr);
      peer.state = 'connecting';
      const offer = await pc.createOffer();
      if (peer.s !== s || peer.pc !== pc) return;
      await this._setLocal(pc, offer);
      if (peer.s !== s || peer.pc !== pc) return;
      this._describe(peer, 'offer', pc.localDescription.sdp);
      this._tuneSender(tr.sender);
      this._timeout(peer);
    } catch (err) {
      if (peer.s === s) this._failed(peer, err); // (a newer attempt has taken over: nothing to do)
    }
  }

  async _answer(peer, s, sdp) {
    this._closePc(peer);
    peer.offerer = false;
    peer.s = s;
    clearTimeout(peer.nudge);
    peer.nudge = 0;
    peer.state = 'connecting';
    try {
      if (!this.iceServers) await this._iceReady(ICE_WAIT);
      if (peer.s !== s || !this.on) return;
      const pc = this._newPc(peer);
      await pc.setRemoteDescription({ type: 'offer', sdp });
      if (peer.s !== s || peer.pc !== pc) return;
      const tr = pc.getTransceivers().find((t) => t.receiver?.track?.kind === 'audio') || pc.getTransceivers()[0];
      if (tr) {
        tr.direction = 'sendrecv';
        if (this.track) await tr.sender.replaceTrack(this.track);
        if (this.stream) tr.sender.setStreams?.(this.stream);
        this._preferOpus(tr);
      }
      if (peer.s !== s || peer.pc !== pc) return;
      this._applyQueued(peer);
      const answer = await pc.createAnswer();
      if (peer.s !== s || peer.pc !== pc) return;
      await this._setLocal(pc, answer);
      if (peer.s !== s || peer.pc !== pc) return;
      this._describe(peer, 'answer', pc.localDescription.sdp);
      if (tr) this._tuneSender(tr.sender);
      this._timeout(peer);
    } catch (err) {
      if (peer.s === s) this._failed(peer, err);
    }
  }

  async _accept(peer, s, sdp) {
    const pc = peer.pc;
    if (pc.signalingState !== 'have-local-offer') return;
    try {
      await pc.setRemoteDescription({ type: 'answer', sdp });
      if (peer.s === s && peer.pc === pc) this._applyQueued(peer);
    } catch (err) {
      if (peer.s === s && peer.pc === pc) this._failed(peer, err);
    }
  }

  /** Our description with Opus tuned for voice; as the browser made it if it won't take that. */
  async _setLocal(pc, desc) {
    try {
      await pc.setLocalDescription({ type: desc.type, sdp: tuneOpus(desc.sdp) });
    } catch (err) {
      if (pc.signalingState === 'closed') throw err;
      await pc.setLocalDescription(desc);
    }
  }

  /** Send our offer or answer (in parts), then the candidates gathered so far. */
  _describe(peer, k, sdp) {
    const parts = splitSdp(sdp);
    parts.forEach((part, i) => this._signal(peer, { k, s: peer.s, part: i, of: parts.length, sdp: part }));
    peer.described = true;
    this._flushCands(peer);
  }

  _flushCands(peer) {
    clearTimeout(peer.candTimer);
    peer.candTimer = 0;
    if (!peer.outCands.length || !peer.pc) return;
    // (several per message, each message well under the server's limit)
    let batch = [];
    let size = 0;
    for (const c of peer.outCands.splice(0)) {
      const n = JSON.stringify(c).length;
      if (batch.length && size + n > 1500) {
        this._signal(peer, { k: 'ice', s: peer.s, c: batch });
        batch = [];
        size = 0;
      }
      batch.push(c);
      size += n;
    }
    if (batch.length) this._signal(peer, { k: 'ice', s: peer.s, c: batch });
  }

  _applyQueued(peer) {
    const pc = peer.pc;
    const keep = [];
    for (const q of peer.queued) {
      if (q.s === peer.s) pc.addIceCandidate(q.cand).catch(() => {});
      else if (q.s > 0 && !peer.offerer) keep.push(q); // (for an offer still arriving)
    }
    peer.queued = keep.slice(-30);
  }

  _signal(peer, d) {
    this.mp.rtc(peer.pid, d);
  }

  _timeout(peer) {
    clearTimeout(peer.timer);
    const s = peer.s;
    peer.timer = setTimeout(() => {
      peer.timer = 0;
      if (peer.s === s && peer.state !== 'connected') this._failed(peer, 'timeout');
    }, CONNECT_WITHIN);
  }

  _pcState(peer, pc) {
    if (peer.pc !== pc) return;
    const st = pc.connectionState || pc.iceConnectionState;
    if (st === 'connected' || st === 'completed') {
      clearTimeout(peer.timer);
      clearTimeout(peer.lostTimer);
      peer.timer = peer.lostTimer = 0;
      if (peer.state !== 'connected') {
        peer.state = 'connected';
        peer.attempts = 0;
        peer.everConnected = true;
        this.onChange('peers');
      }
    } else if (st === 'failed') this._failed(peer, 'failed');
    else if (st === 'disconnected' && !peer.lostTimer) {
      // often a blip that heals itself; if not, rebuild
      peer.lostTimer = setTimeout(() => {
        peer.lostTimer = 0;
        const now = peer.pc === pc ? pc.connectionState || pc.iceConnectionState : '';
        if (now === 'disconnected' || now === 'failed') this._failed(peer, 'lost');
      }, DISCONNECT_GRACE);
    }
  }

  _failed(peer, why) {
    if (!this.on || this.peers.get(peer.pid) !== peer) return;
    if (why instanceof Error && typeof console !== 'undefined') console.warn('voice:', why.message);
    clearTimeout(peer.timer);
    clearTimeout(peer.lostTimer);
    peer.timer = peer.lostTimer = 0;
    const s = peer.s;
    this._closePc(peer);
    peer.state = 'failed';
    this.onChange('peers');
    if (callsFirst(this.mp.me, peer.pid)) this._start(peer);
    else {
      // tell the caller, then wait for its next offer (and ask again if none comes)
      this._signal(peer, { k: 'retry', s });
      this._start(peer);
    }
  }

  _closePc(peer) {
    clearTimeout(peer.candTimer);
    peer.candTimer = 0;
    const pc = peer.pc;
    peer.pc = null;
    peer.receiver = null;
    peer.parts = null;
    peer.outCands = [];
    peer.described = false;
    if (!pc) return;
    pc.onicecandidate = pc.ontrack = pc.onconnectionstatechange = pc.oniceconnectionstatechange = null;
    try {
      pc.close();
    } catch {
      /* already closed */
    }
  }

  _drop(pid) {
    const peer = this.peers.get(pid);
    if (!peer) return;
    clearTimeout(peer.timer);
    clearTimeout(peer.nudge);
    clearTimeout(peer.lostTimer);
    this._closePc(peer);
    if (peer.audio) {
      peer.audio.srcObject = null;
      this.pool.push(peer.audio);
      peer.audio = null;
    }
    this.peers.delete(pid);
    this.talking.delete(pid);
  }

  _iceReady(ms) {
    if (this.iceServers) return Promise.resolve();
    return new Promise((resolve) => {
      const t = setTimeout(resolve, ms);
      this.iceWaiters.push(() => {
        clearTimeout(t);
        resolve();
      });
    });
  }

  /** Opus first (and alone): every browser has it, and the description is smaller. */
  _preferOpus(tr) {
    try {
      const caps = RTCRtpReceiver.getCapabilities?.('audio');
      const opus = caps?.codecs.filter((c) => /opus/i.test(c.mimeType));
      if (opus?.length && tr.setCodecPreferences) tr.setCodecPreferences(opus);
    } catch {
      /* the browser's own order then */
    }
  }

  _tuneSender(sender) {
    try {
      const p = sender.getParameters();
      if (!p.encodings?.length) return;
      p.encodings[0].maxBitrate = OPUS.maxaveragebitrate;
      p.encodings[0].priority = 'high';
      p.encodings[0].networkPriority = 'high';
      sender.setParameters(p).catch(() => {});
    } catch {
      /* defaults are fine */
    }
  }

  // ----------------------------------------------------------------- sound
  /** Inside the tap that joins: audio elements Safari will let play later. */
  _prime() {
    if (!this.sinks) {
      this.sinks = document.createElement('div');
      this.sinks.className = 'voice-sinks';
      this.sinks.hidden = true;
      document.body.append(this.sinks);
    }
    while (this.pool.length + this.peers.size < 7) {
      const el = document.createElement('audio');
      el.autoplay = true;
      el.setAttribute('playsinline', '');
      this.sinks.append(el);
      try {
        el.srcObject = new MediaStream();
        el.play().catch(() => {});
      } catch {
        /* nothing to unlock here */
      }
      this.pool.push(el);
    }
  }

  _play(peer, track, stream) {
    let el = peer.audio;
    if (!el) {
      el = this.pool.pop();
      if (!el) {
        el = document.createElement('audio');
        el.autoplay = true;
        el.setAttribute('playsinline', '');
        (this.sinks || document.body).append(el);
      }
      peer.audio = el;
    }
    el.srcObject = stream || new MediaStream([track]);
    el.muted = this._hushed(peer.pid);
    el.volume = this.volume;
    el.play()
      .then(() => {
        if (this.blocked && ![...this.peers.values()].some((p) => p.audio?.paused)) {
          this.blocked = false;
          this.onChange('blocked');
        }
      })
      .catch((err) => {
        if (err?.name === 'NotAllowedError' && !this.blocked) {
          this.blocked = true;
          this.onChange('blocked');
        }
      });
  }

  _useStream(stream) {
    if (this.stream && this.stream !== stream) this.stream.getTracks().forEach((t) => t.stop());
    this._meterOff();
    this.stream = stream;
    this.track = stream?.getAudioTracks()[0] || null;
    if (!this.track) return;
    this.track.enabled = this.wantMic && !this.away;
    this.track.onended = () => {
      // the system took the mic (a phone call, another app): listen only until it is back
      if (!this.on || this.track?.readyState !== 'ended') return;
      this.track = null;
      this.micError = 'stopped';
      for (const p of this.peers.values()) this._senders(p).forEach((s) => s.replaceTrack(null).catch(() => {}));
      this._sendState();
      this.onChange('mic');
    };
    this._meterOn();
  }

  async _regainMic() {
    if (!micSupported() || this.regaining) return;
    this.regaining = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: MIC, video: false });
      if (!this.on) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.micError = '';
      this._useStream(stream);
      for (const p of this.peers.values()) {
        for (const s of this._senders(p)) {
          s.replaceTrack(this.track).catch(() => {});
          s.setStreams?.(stream);
        }
      }
      this._sendState();
    } catch (err) {
      this.micError = err?.name === 'NotAllowedError' ? 'blocked' : 'busy';
    } finally {
      this.regaining = false;
      this.onChange('mic');
    }
  }

  _senders(peer) {
    return peer.pc ? peer.pc.getSenders().filter((s) => !s.track || s.track.kind === 'audio') : [];
  }

  _meterOn() {
    const ctx = this.audioCtx();
    if (!ctx || !this.stream) return;
    try {
      this.meterSrc = ctx.createMediaStreamSource(this.stream);
      this.meter = ctx.createAnalyser();
      this.meter.fftSize = 512;
      this.meterBuf = new Float32Array(this.meter.fftSize);
      this.meterSrc.connect(this.meter);
    } catch {
      this.meter = null; // (no light for the player's own voice; everything else works)
    }
  }

  _meterOff() {
    try {
      this.meterSrc?.disconnect();
    } catch {
      /* gone */
    }
    this.meterSrc = this.meter = null;
  }

  /** Who is talking (a few times a second). */
  _tick() {
    const now = performance.now();
    const before = [...this.talking].join();
    this.talking.clear();
    for (const peer of this.peers.values()) {
      const src = peer.receiver?.getSynchronizationSources?.()[0];
      if (src && src.audioLevel > SPEAK_LEVEL && !this._hushed(peer.pid)) peer.speakingUntil = now + SPEAK_HOLD;
      if (peer.state === 'connected' && now < peer.speakingUntil) this.talking.add(peer.pid);
    }
    if (this.meter && this.micLive) {
      this.meter.getFloatTimeDomainData(this.meterBuf);
      let sum = 0;
      for (const x of this.meterBuf) sum += x * x;
      if (Math.sqrt(sum / this.meterBuf.length) > SPEAK_SELF) this.selfUntil = now + SPEAK_HOLD;
    }
    if (this.micLive && now < (this.selfUntil || 0)) this.talking.add(this.mp.me);
    if ([...this.talking].join() !== before) this.onChange('talk');
  }

  /** Tell the room (debounced unless `now`); `ice`: ask for the STUN/TURN servers too. */
  _sendState(now = false, ice = false, delay = STATE_DEBOUNCE) {
    clearTimeout(this.stateTimer);
    const send = () => {
      this.stateTimer = 0;
      this.mp.voice(this.on, this.micLive, ice);
    };
    if (now) send();
    else this.stateTimer = setTimeout(send, delay);
  }
}
