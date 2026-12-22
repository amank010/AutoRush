import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { VoiceChat, callsFirst, tuneOpus, splitSdp, joinPart, cleanIce } from './Voice.js';

// ------------------------------------------------- a browser, faked
class Track {
  constructor() {
    this.kind = 'audio';
    this.enabled = true;
    this.readyState = 'live';
  }
  stop() {
    this.readyState = 'ended';
  }
}
class Stream {
  constructor(tracks = []) {
    this.tracks = tracks;
  }
  getTracks() {
    return this.tracks;
  }
  getAudioTracks() {
    return this.tracks;
  }
}
const SDP = (type) => `v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10;useinbandfec=1\r\na=setup:${type === 'offer' ? 'actpass' : 'active'}\r\n` + 'a=x-filler\r\n'.repeat(200);
class PC {
  constructor(cfg) {
    this.cfg = cfg;
    this.signalingState = 'stable';
    this.connectionState = 'new';
    this.tr = [];
    PC.all.push(this);
  }
  _transceiver(track) {
    const pc = this;
    const t = {
      direction: 'recvonly',
      receiver: { track: { kind: 'audio' }, getSynchronizationSources: () => [{ audioLevel: pc.level || 0 }] },
      sender: { track, replaceTrack: async (x) => (t.sender.track = x), getParameters: () => ({ encodings: [{}] }), setParameters: async () => {} },
      setCodecPreferences() {},
    };
    this.tr.push(t);
    return t;
  }
  addTransceiver(track, init) {
    const t = this._transceiver(typeof track === 'string' ? null : track);
    t.direction = init.direction;
    return t;
  }
  getTransceivers() {
    return this.tr;
  }
  getSenders() {
    return this.tr.map((t) => t.sender);
  }
  async createOffer() {
    return { type: 'offer', sdp: SDP('offer') };
  }
  async createAnswer() {
    return { type: 'answer', sdp: SDP('answer') };
  }
  async setLocalDescription(d) {
    this.localDescription = d;
    this.signalingState = d.type === 'offer' ? 'have-local-offer' : 'stable';
    // gathering: a candidate comes a moment later
    setTimeout(() => this.onicecandidate?.({ candidate: { candidate: `candidate:1 1 udp 1 10.0.0.${PC.all.indexOf(this)} 5000 typ host`, sdpMid: '0', sdpMLineIndex: 0 } }), 1);
    this._check();
  }
  async setRemoteDescription(d) {
    this.remoteDescription = d;
    if (d.type === 'offer') {
      this.signalingState = 'have-remote-offer';
      this._transceiver(null);
    } else this.signalingState = 'stable';
    this.ontrack?.({ track: new Track(), streams: [new Stream([new Track()])], receiver: this.tr[0].receiver });
    this._check();
  }
  async addIceCandidate(c) {
    (this.cands ||= []).push(c);
  }
  _check() {
    if (this.localDescription && this.remoteDescription && this.connectionState === 'new') {
      setTimeout(() => this.setState('connected'), 2);
    }
  }
  setState(st) {
    if (this.signalingState === 'closed') return;
    this.connectionState = st;
    this.onconnectionstatechange?.();
  }
  getConfiguration() {
    return this.cfg;
  }
  setConfiguration(c) {
    this.cfg = c;
  }
  close() {
    this.signalingState = 'closed';
    this.closed = true;
  }
}
PC.all = [];

function browser() {
  const el = () => ({ setAttribute() {}, append() {}, play: () => Promise.resolve(), muted: false, volume: 1, srcObject: null, paused: false });
  globalThis.window = Object.assign(new EventTarget(), { RTCPeerConnection: PC, isSecureContext: true });
  window.top = window; // (a page of its own, not inside a portal's frame)
  globalThis.document = Object.assign(new EventTarget(), { hidden: false, body: { append() {} }, createElement: el });
  globalThis.RTCPeerConnection = PC;
  globalThis.MediaStream = Stream;
  globalThis.RTCRtpReceiver = { getCapabilities: () => ({ codecs: [{ mimeType: 'audio/opus' }, { mimeType: 'audio/PCMU' }] }) };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async () => new Stream([new Track()]) } } });
}

/** Players in one room, their setup messages passed between them like the server does. */
function room(pids) {
  browser();
  const players = pids.map((pid) => ({ pid, name: pid, online: true, voice: false, mic: false }));
  const state = { pin: '1234', players };
  const sent = [];
  const chats = new Map();
  for (const pid of pids) {
    const mp = {
      me: pid,
      status: 'online',
      inRoom: true,
      room: state,
      voice(on, mic, ice) {
        const p = players.find((x) => x.pid === pid);
        p.voice = on;
        p.mic = on && mic;
        // (the server answers a join with the STUN/TURN servers, then tells the room)
        if (on && ice) setTimeout(() => chats.get(pid).onIce([{ urls: ['stun:stun.example:3478'] }]), 0);
        setTimeout(() => chats.forEach((v) => v.reconcile(state)), 0);
      },
      rtc(to, d) {
        sent.push({ from: pid, to, d });
        const peer = chats.get(to);
        if (peer?.on && players.find((x) => x.pid === pid).voice) setTimeout(() => peer.onRtc(pid, d), 0);
      },
    };
    const v = new VoiceChat(mp);
    chats.set(pid, v);
    made.push(v);
  }
  return { chats, players, sent, state };
}

// (every test leaves voice: no timers left running)
const made = [];
afterEach(() => {
  for (const v of made.splice(0)) {
    v.leave();
    for (const p of v.peers.values()) clearTimeout(p.nudge);
  }
});

// (in ten short waits, not one long one: a call takes several timers one after the other, and on a
// busy machine one long wait could end before the last of them had run)
const settle = async (ms = 40) => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, ms / 10));
};
/** Wait until `fn()` is true (timers in these fakes run late on a busy machine). */
const until = async (fn, ms = 2000) => {
  const end = Date.now() + ms;
  while (!fn() && Date.now() < end) await settle(10);
};

// ------------------------------------------------------------ tests
test('the lower player number calls: never both at once', () => {
  assert.equal(callsFirst('p1', 'p2'), true);
  assert.equal(callsFirst('p2', 'p1'), false);
  assert.equal(callsFirst('p9', 'p10'), true); // (numbers, not text)
  assert.equal(callsFirst('p10', 'p9'), false);
});

test('Opus is tuned for voice on a phone network, and added when the line is missing', () => {
  const sdp = 'm=audio 9 x 111\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10;useinbandfec=1\r\na=rtpmap:0 PCMU/8000\r\n';
  const tuned = tuneOpus(sdp);
  const line = /a=fmtp:111 (.*)\r\n/.exec(tuned)[1];
  for (const want of ['usedtx=1', 'useinbandfec=1', 'maxaveragebitrate=32000', 'stereo=0', 'minptime=10']) assert.ok(line.split(';').includes(want), want);
  assert.ok(tuned.includes('a=rtpmap:0 PCMU/8000'));
  const bare = tuneOpus('a=rtpmap:109 opus/48000/2\r\n');
  assert.match(bare, /a=fmtp:109 .*usedtx=1/);
  assert.equal(tuneOpus('a=rtpmap:0 PCMU/8000\r\n'), 'a=rtpmap:0 PCMU/8000\r\n');
});

test('a description goes in parts under the server’s limit and comes back whole', () => {
  const sdp = SDP('offer');
  const parts = splitSdp(sdp);
  assert.ok(parts.length > 1);
  for (const p of parts) assert.ok(JSON.stringify({ t: 'rtc', to: 'p12', d: { k: 'offer', s: 2 ** 30, part: 9, of: 9, sdp: p } }).length < 2048);
  const store = {};
  const msgs = parts.map((p, i) => ({ k: 'offer', s: 5, part: i, of: parts.length, sdp: p }));
  // (in any order; a stray part of another offer starts over)
  assert.equal(joinPart(store, { k: 'offer', s: 4, part: 0, of: 3, sdp: 'old' }), null);
  let whole = null;
  for (const m of [...msgs].reverse()) whole = joinPart(store, m) || whole;
  assert.equal(whole, sdp);
  for (const bad of [{ k: 'offer', s: 1, part: 2, of: 2, sdp: '' }, { k: 'offer', s: 1, part: 0, of: 99, sdp: '' }, { k: 'offer', s: 1, part: 0, of: 1, sdp: 5 }]) assert.equal(joinPart({}, bad), null);
});

test('only well-formed STUN/TURN servers are used', () => {
  assert.equal(cleanIce(null), null);
  assert.equal(cleanIce([{ urls: 'http://evil' }]), null);
  assert.deepEqual(cleanIce([{ urls: ['stun:a:3478', 'javascript:x'] }, { urls: 'turns:b:443?transport=tcp', username: 'u', credential: 'c' }, 'x']), [
    { urls: ['stun:a:3478'] },
    { urls: ['turns:b:443?transport=tcp'], username: 'u', credential: 'c' },
  ]);
});

test('two players in voice connect: the lower number offers, the other answers, both hear each other', async () => {
  PC.all = [];
  const { chats, sent } = room(['p1', 'p2']);
  await chats.get('p2').join();
  await chats.get('p1').join();
  // (candidates are sent in batches, a moment after each description)
  await until(() => ['p1', 'p2'].every((pid) => sent.some((m) => m.d.k === 'ice' && m.from === pid)) && [...chats.values()].every((v) => [...v.peers.values()].every((p) => p.state === 'connected')));
  const offers = sent.filter((m) => m.d.k === 'offer');
  const answers = sent.filter((m) => m.d.k === 'answer');
  assert.ok(offers.length >= 2 && offers.every((m) => m.from === 'p1' && m.to === 'p2'), 'p1 offers, in parts');
  assert.ok(answers.length >= 1 && answers.every((m) => m.from === 'p2'));
  assert.ok(sent.some((m) => m.d.k === 'ice' && m.from === 'p1') && sent.some((m) => m.d.k === 'ice' && m.from === 'p2'), 'candidates both ways');
  for (const [pid, v] of chats) {
    const other = pid === 'p1' ? 'p2' : 'p1';
    assert.equal(v.peerState(other), 'connected', pid);
    assert.ok(v.peers.get(other).audio?.srcObject, `${pid} plays the friend’s voice`);
  }
  // the tuned description is what went out
  const pc1 = PC.all.find((pc) => pc.localDescription?.type === 'offer');
  assert.match(pc1.localDescription.sdp, /usedtx=1/);
  // every setup message fits the server's limit
  for (const m of sent) assert.ok(JSON.stringify({ t: 'rtc', to: m.to, d: m.d }).length < 2048);
});

test('a friend who leaves voice is dropped, and muting is only told to the room', async () => {
  PC.all = [];
  const { chats, players } = room(['p1', 'p2', 'p3']);
  for (const v of chats.values()) await v.join();
  await settle();
  assert.equal(chats.get('p2').counts().connected, 2);
  const before = PC.all.length;
  chats.get('p2').setMuted(true);
  await settle(300);
  assert.equal(players[1].mic, false);
  assert.equal(chats.get('p2').track.enabled, false);
  assert.equal(PC.all.length, before, 'muting needs no new connection');
  chats.get('p3').leave();
  await settle();
  assert.equal(chats.get('p1').peers.has('p3'), false);
  assert.equal(chats.get('p2').peers.has('p3'), false);
  assert.equal(chats.get('p3').track, null, 'the mic is switched off');
});

test('an offer from a player we should be calling is ignored (no glare)', async () => {
  PC.all = [];
  const { chats } = room(['p1', 'p2']);
  const v1 = chats.get('p1');
  await v1.join();
  v1.onRtc('p2', { k: 'offer', s: 77, part: 0, of: 1, sdp: SDP('offer') });
  await settle(10);
  assert.ok(!PC.all.some((pc) => pc.remoteDescription?.type === 'offer'));
});

test('a connection that fails is called again, sooner and then less often, asking for fresh servers', async () => {
  PC.all = [];
  const { chats, sent } = room(['p1', 'p2']);
  for (const v of chats.values()) await v.join();
  await settle();
  const v1 = chats.get('p1');
  const firstPc = v1.peers.get('p2').pc;
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    firstPc.setState('failed');
    assert.ok(firstPc.closed, 'the dead connection is closed');
    assert.notEqual(v1.peerState('p2'), 'connected'); // (trying again: shown as connecting)
    const offersBefore = sent.filter((m) => m.d.k === 'offer' && m.d.part === 0).length;
    mock.timers.tick(1000);
    assert.equal(sent.filter((m) => m.d.k === 'offer' && m.d.part === 0).length, offersBefore, 'not at once');
    mock.timers.tick(2000);
  } finally {
    mock.timers.reset();
  }
  await settle();
  assert.equal(v1.peerState('p2'), 'connected');
  assert.notEqual(v1.peers.get('p2').pc, firstPc);
  assert.ok(firstPc.closed);
});

test('the answering side whose connection dropped asks the caller to call again', async () => {
  PC.all = [];
  const { chats, sent } = room(['p1', 'p2']);
  for (const v of chats.values()) await v.join();
  await settle();
  const v2 = chats.get('p2');
  const s = v2.peers.get('p1').s;
  v2.peers.get('p1').pc.setState('failed');
  await settle();
  assert.ok(sent.some((m) => m.from === 'p2' && m.d.k === 'retry' && m.d.s === s));
  await settle(50);
  assert.equal(v2.peerState('p1'), 'connected');
  assert.notEqual(v2.peers.get('p1').s, s, 'on a new call');
});

test('who is talking comes from the audio levels; a muted friend never lights up', async () => {
  PC.all = [];
  const { chats } = room(['p1', 'p2']);
  for (const v of chats.values()) await v.join();
  await settle();
  const v1 = chats.get('p1');
  const pc = v1.peers.get('p2').pc;
  pc.level = 0.4;
  v1._tick();
  assert.ok(v1.talking.has('p2'));
  v1.muteFriend('p2', true);
  assert.equal(v1.peers.get('p2').audio.muted, true);
  v1.peers.get('p2').speakingUntil = 0;
  v1._tick();
  assert.ok(!v1.talking.has('p2'));
  for (const v of chats.values()) v.leave();
});

test('without a mic it still joins to listen', async () => {
  PC.all = [];
  const { chats, players } = room(['p1', 'p2']);
  navigator.mediaDevices.getUserMedia = async () => {
    throw Object.assign(new Error('no'), { name: 'NotAllowedError' });
  };
  const v1 = chats.get('p1');
  await v1.join();
  assert.equal(v1.on, true);
  assert.equal(v1.listenOnly, true);
  assert.equal(v1.micError, 'blocked');
  assert.deepEqual([players[0].voice, players[0].mic], [true, false]);
  v1.leave();
  // inside a game portal's frame the portal blocks it: nothing for the player to allow
  window.top = {};
  await v1.join();
  assert.equal(v1.micError, 'framed');
  v1.leave();
});

test('the mic goes quiet while the game is in the background, and comes back with it', async () => {
  PC.all = [];
  const { chats, players } = room(['p1', 'p2']);
  const v1 = chats.get('p1');
  await v1.join();
  const away = (hidden) => {
    document.hidden = hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  };
  assert.equal(v1.micLive, true);
  away(true);
  assert.deepEqual([v1.micLive, v1.track.enabled, players[0].mic, players[0].voice], [false, false, false, true]);
  away(false);
  assert.deepEqual([v1.micLive, v1.track.enabled, players[0].mic], [true, true, true]);
  // muted before going: still muted on coming back
  v1.setMuted(true);
  away(true);
  away(false);
  assert.equal(v1.micLive, false);
  assert.equal(v1.track.enabled, false);
});
