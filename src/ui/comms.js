import { PHRASES, EMOJI, chatText, colorFor } from '../net/chatlog.js';

const $ = (id) => document.getElementById(id);
const FEED_KEEP = 4; // lines in the race's chat feed…
const FEED_KEEP_SMALL = 2; // …on a phone or a small window (the middle of the screen stays clear)
const SMALL_QUERY = '(max-width: 899px), (max-height: 559px)';
const FEED_TIME = 7000; // ms each line stays
const PREVIEW_TIME = 3500; // ms the phone's CHAT pill shows a new message
/** Wide enough for the chat to sit beside the room (must match styles.css). */
export const DOCK_QUERY = '(min-width: 1000px) and (min-height: 560px)';

/**
 * A tap that works while another finger holds a pedal. Phones send a click
 * only for a lone finger, so the press is read from pointer events (one per
 * finger, as the pedals are), and the click a browser may add after it is
 * skipped; a click on its own (the keyboard, a mouse) still counts.
 * sel: buttons inside root (delegated), or none for root itself.
 */
let lastTap = null; // where and when onTap last acted
if (typeof document !== 'undefined') {
  // The click a browser sends after a tap goes to whatever is under the
  // finger by then: a tap that closed the chat would open it again through
  // the CHAT pill beneath. Clicks at a handled tap's spot, just after it, are dropped.
  document.addEventListener(
    'click',
    (e) => {
      if (!lastTap || e.detail === 0 || performance.now() - lastTap.at > 600) return; // (detail 0: the keyboard)
      if (Math.abs(e.clientX - lastTap.x) > 40 || Math.abs(e.clientY - lastTap.y) > 40) return;
      e.preventDefault();
      e.stopPropagation();
    },
    true
  );
}

export function onTap(root, sel, fn) {
  const downs = new Map(); // pointerId -> the button it went down on
  const target = (e) => (sel ? e.target.closest?.(sel) : root);
  root.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const t = target(e);
    if (t && root.contains(t)) downs.set(e.pointerId, t);
  });
  root.addEventListener('pointerup', (e) => {
    const t = downs.get(e.pointerId);
    downs.delete(e.pointerId);
    if (!t || t.disabled) return;
    const r = t.getBoundingClientRect();
    if (e.clientX < r.left - 12 || e.clientX > r.right + 12 || e.clientY < r.top - 12 || e.clientY > r.bottom + 12) return; // (slid off it)
    t.tappedAt = performance.now();
    lastTap = { x: e.clientX, y: e.clientY, at: t.tappedAt };
    fn(t, e);
  });
  root.addEventListener('pointercancel', (e) => downs.delete(e.pointerId));
  root.addEventListener('click', (e) => {
    const t = target(e);
    if (!t || !root.contains(t) || t.disabled || performance.now() - (t.tappedAt || -1e9) < 700) return;
    fn(t, e);
  });
}

const MIC_NOTES = {
  blocked: 'Mic blocked: you can hear everyone. Allow the microphone for this site to talk.',
  none: 'No microphone found: you can hear everyone.',
  busy: 'Another app is using the microphone: you can hear everyone.',
  unsupported: 'No microphone on this page: you can hear everyone.',
  framed: 'This page can’t use a microphone here: you can hear everyone.',
  stopped: 'Your device paused the mic: tap MIC to turn it back on.',
};

/**
 * Chat and voice on screen, in a room: the chat panel (docked beside the
 * room on wide screens; a sheet on phones and on the results; a drop-down
 * under the HUD's chat button in a race), the race's chat feed and the
 * speech bubbles over friends' autos, the unread counts, and the voice
 * buttons (JOIN VOICE / MIC / LEAVE in the room, MIC in the race).
 *
 * mode: 'off' (no room), 'lobby', 'race', 'results', 'away' (garage…).
 */
export class CommsUI {
  /**
   * mp, chat (ChatLog), voice (VoiceChat), hud, audio; autoOf(pid): that
   * player's auto in the race (for the bubble), or null; lobby: the LobbyUI
   * (re-rendered when a mute changes); flash(text): a short note in the room;
   * blocking (net/blocks.js): whose messages are hidden; onPlayer(pid, who):
   * a message of another player's was tapped (the Block / Report menu).
   */
  constructor({ mp, chat, voice, hud, audio, lobby, autoOf, flash, blocking = null, onPlayer = null }) {
    this.mp = mp;
    this.chat = chat;
    this.voice = voice;
    this.blocking = blocking;
    this.onPlayer = onPlayer;
    this.chatOff = false; // (other racers reported this player: typed chat is off, quick chat still goes)
    this.hud = hud;
    this.audio = audio;
    this.lobby = lobby;
    this.autoOf = autoOf;
    this.flash = flash || (() => {});
    this.mode = 'off';
    this.open = false;
    this.typing = false;
    this.allowed = true; // (the portal may switch chat off: setAllowed)
    this.root = $('chat');
    this.log = $('chatLog');
    this.input = $('chatInput');
    this.feed = $('chatFeed');
    this.dock = matchMedia(DOCK_QUERY);
    this.dock.addEventListener?.('change', () => this.layout());
    this._build();
    this._bind();
    setInterval(() => this._expire(), 1000);
  }

  get chatOn() {
    return this.allowed && !!this.mp.inRoom && this.mp.supports('chat');
  }

  get voiceOn() {
    // (Play Online: no voice between strangers; typed chat goes through the server's filter)
    return this.allowed && !!this.mp.inRoom && !this.strangers && this.mp.supports('voice') && this.voice.supported;
  }

  /** Play Online: strangers in the room (no voice chat between them). */
  get strangers() {
    return !!this.mp.room?.public;
  }

  /**
   * The portal can switch chat off (CrazyGames' disableChat: a younger player,
   * or the player's own setting there). Then there's no chat of any kind:
   * no messages typed, tapped or shown (nor bubbles over friends' autos), and
   * no voice; whatever was on screen goes.
   */
  setAllowed(on) {
    on = !!on;
    if (on === this.allowed) return;
    this.allowed = on;
    if (!on) {
      this.open = false;
      this.typing = false;
      this.input.value = '';
      if (this.voice.on || this.voice.joining) this.voice.leave();
      this.log.replaceChildren();
      this.feed.replaceChildren();
    }
    this.layout();
    this.renderVoice();
    if (on) this.renderLog();
  }

  get docked() {
    return this.chatOn && this.mode === 'lobby' && this.dock.matches;
  }

  /** The chat log can be read right now (docked, or open). */
  get visible() {
    return this.docked || (this.open && this.chatOn && this.mode !== 'off' && this.mode !== 'away');
  }

  // ---------------------------------------------------------------- setup
  _build() {
    const btn = (cls, text, i, label) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = cls;
      b.dataset.i = i;
      b.textContent = text;
      if (label) b.setAttribute('aria-label', label);
      return b;
    };
    $('chatQuick').replaceChildren(...PHRASES.map((p, i) => btn('chat-q', p, i)));
    $('chatEmoji').replaceChildren(...EMOJI.map((e, i) => btn('chat-e', e, i, `Send ${e}`)));
  }

  _bind() {
    // (everything a racer taps mid-race works with a thumb still on the gas: onTap)
    onTap($('chatQuick'), '.chat-q', (b) => this.send('q', +b.dataset.i));
    onTap($('chatEmoji'), '.chat-e', (b) => this.send('e', +b.dataset.i));
    onTap($('chatSend'), null, () => $('chatForm').requestSubmit());
    $('chatForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.input.value.replace(/\s+/g, ' ').trim();
      if (!text) return;
      this.input.value = '';
      this.send('t', text);
    });
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation(); // (nothing typed here drives, honks or pauses)
      if (e.key === 'Escape') {
        e.preventDefault();
        if (this.docked) this.input.blur();
        else this.close();
      }
    });
    onTap($('chatKbd'), null, () => this._type());
    onTap($('chatClose'), null, () => this.close());
    $('chatScrim').addEventListener('click', () => this.close());
    $('chatPill').addEventListener('click', () => this.toggle());
    $('chatPeek').addEventListener('click', () => this.openChat());
    // (and give the focus back: a focused button would take Space, the nitro, for a press)
    onTap($('hudChat'), null, (b) => {
      this.toggle();
      if (!this.open) b.blur();
    });
    $('mpChatBtn').addEventListener('click', () => this.toggle());
    // a failed message of ours: tap to send it again
    this.log.addEventListener('click', (e) => {
      // someone else's: the menu to block or report them
      const theirs = e.target.closest('.chat-line[data-pid]');
      if (theirs && this.onPlayer) {
        const item = this.chat.items.find((it) => it.n === +theirs.dataset.n);
        this.onPlayer(theirs.dataset.pid, { name: item?.name, color: item?.co });
        return;
      }
      const li = e.target.closest('.chat-line.failed');
      const item = li && this.chat.items.find((it) => it.c === +li.dataset.c && it.mine);
      const msg = item && this.chat.retry(item);
      if (msg) {
        this.mp.chat(msg);
        this.renderLog();
      }
    });
    // voice
    $('voiceJoin').addEventListener('click', () => this._joinVoice());
    $('voiceMic').addEventListener('click', () => this.voice.toggleMic());
    $('voiceLeave').addEventListener('click', () => {
      this.audio.click();
      this.voice.leave();
    });
    onTap($('hudMic'), null, (b) => {
      b.blur();
      return this.voice.on ? this.voice.toggleMic() : this._joinVoice();
    });
    $('voiceNote').addEventListener('click', () => this.voice.unblock());
    // a phone's keyboard covers the bottom of the screen: the sheet sits above it
    const vv = window.visualViewport;
    if (vv) {
      const kb = () => {
        const cover = Math.max(0, innerHeight - vv.height - vv.offsetTop);
        document.documentElement.style.setProperty('--kb', `${Math.round(cover)}px`);
      };
      vv.addEventListener('resize', kb);
      vv.addEventListener('scroll', kb);
    }
    // the browser held friends' voices back until a tap: any tap
    const unblock = () => this.voice.blocked && this.voice.unblock();
    window.addEventListener('pointerdown', unblock, true);
    window.addEventListener('keydown', unblock, true);
  }

  async _joinVoice() {
    this.audio.click();
    await this.voice.join();
    this.renderVoice();
    if (this.voice.on && this.mode === 'race') this.hud.toast(this.voice.micLive ? 'VOICE ON' : 'LISTENING');
  }

  // ---------------------------------------------------------------- state
  /** What is on screen (whether there is a room yet is checked when drawing: see layout). */
  setMode(mode) {
    if (mode !== this.mode && this.open && (mode === 'race' || this.mode === 'race' || mode === 'off')) this.open = false;
    this.mode = mode;
    if (mode !== 'race') this.feed.replaceChildren();
    this.layout();
    this.renderVoice();
  }

  /** Show what belongs on screen for the mode, the screen's size and the server. */
  layout() {
    const on = this.chatOn;
    const docked = this.docked;
    const kind = docked ? 'dock' : this.mode === 'race' ? 'pop' : 'sheet';
    const show = on && (docked || (this.open && this.mode !== 'off' && this.mode !== 'away'));
    const r = this.root;
    if (!show && r.contains(document.activeElement)) document.activeElement.blur();
    r.classList.toggle('hidden', !show);
    for (const k of ['dock', 'pop', 'sheet']) r.classList.toggle(`as-${k}`, kind === k); // (not .sheet: the race setup's class)
    r.classList.toggle('typing', this.typing || !document.body.classList.contains('touch') || kind !== 'pop');
    $('chatClose').classList.toggle('hidden', kind === 'dock');
    // (a sheet sits over a dimmed, softly blurred screen; a tap on it closes the chat)
    $('chatScrim').classList.toggle('hidden', !(show && kind === 'sheet'));
    document.body.classList.toggle('chat-docked', docked);
    document.body.classList.toggle('chat-open', show && kind !== 'dock');
    const pill = $('chatPill');
    const pillWas = pill.classList.contains('hidden');
    pill.classList.toggle('hidden', !on || this.mode !== 'lobby' || docked);
    if (pillWas !== pill.classList.contains('hidden')) this.lobby?.fitHead?.(); // (the room's top row: icons when it is tight)
    if (show || this.mode !== 'lobby' || docked) this._unpeek();
    $('hudChat').classList.toggle('hidden', !on || this.mode !== 'race');
    $('hudChat').classList.toggle('on', show && kind === 'pop');
    $('mpChatBtn').classList.toggle('hidden', !on);
    this.feed.classList.toggle('hidden', !on || this.mode !== 'race' || (show && kind === 'pop'));
    if (show) this._read();
    this._badges();
  }

  toggle() {
    if (this.open || this.docked) this.close();
    else this.openChat();
  }

  /** Open the chat; type: straight into the text box (a key, not a tap). */
  openChat({ type = false } = {}) {
    if (!this.chatOn || this.mode === 'off' || this.mode === 'away') return;
    this.audio.click();
    if (this.docked) {
      this.input.focus({ preventScroll: true });
      return;
    }
    this.open = true;
    this.typing = type;
    this.layout();
    this.renderLog();
    if (type || !document.body.classList.contains('touch')) this.input.focus({ preventScroll: true });
  }

  close() {
    if (this.docked) return;
    if (!this.open) return;
    this.open = false;
    this.typing = false;
    this.layout();
  }

  /** A phone in a race: show the text box (its keyboard comes up). */
  _type() {
    this.typing = true;
    this.root.classList.add('typing');
    this.input.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------- messages
  send(kind, value) {
    if (!this.chatOn) return;
    const { item, msg } = this.chat.send(kind, value, this.mp.me);
    this.mp.chat(msg); // (with the connection down it goes on reconnecting: see onWelcome)
    this._added(item);
    // In a race the box stays open, to read the replies, but lets go of the
    // keys and the screen: the arrows drive again (T or Enter types the next
    // one), a phone's keyboard goes down, and no button keeps the focus (it
    // would take Space, the nitro, for a press).
    if (this.mode === 'race' && this.root.contains(document.activeElement)) document.activeElement.blur();
  }

  /** The server's `chat` message. */
  onChat(m) {
    if (!this.allowed) return; // (chat switched off: nothing said is shown)
    const item = this.chat.receive(m, this.mp.me);
    if (item) this._added(item);
    else this.renderLog(); // (a receipt for ours: "sending" goes)
  }

  /** In a room (again): the room's recent chat, and ours that never got through. */
  onWelcome(m) {
    const fresh = this.chat.pin !== m.room?.pin;
    if (fresh) {
      this.chat.reset(m.room?.pin);
      this.voice.mutedPids.clear(); // (player numbers are the room's own)
    }
    if (!this.allowed) return; // (chat switched off: none of what was said comes in)
    const { added, resend } = this.chat.history(m.chat, this.mp.me);
    for (const msg of resend) this.mp.chat(msg);
    if (!fresh && !this.visible) this.chat.unread += added.filter((it) => !it.mine && !this._muted(it.pid)).length;
    this.pruneGone(m.room); // (an older server sends everything said, by whoever has gone too)
    this.renderLog();
    this.layout();
  }

  /**
   * Play Online: what someone said goes with them when they leave the room (the
   * next race is with whoever is still in it: the user's rule). A friends' room
   * keeps all of it, as before.
   */
  pruneGone(room = this.mp.room) {
    if (!room?.public || this.chat.pin !== room.pin) return;
    const here = new Set(room.players.map((p) => p.pid));
    if (!this.chat.prune((it) => it.mine || here.has(it.pid))) return;
    this.renderLog();
    this._badges();
  }

  /** The server turned one of ours down. */
  onRefused(c, why) {
    if (why === 'off') this.onChatOff();
    const item = this.chat.refused(c, why);
    if (!item) return;
    this.renderLog();
    if (why === 'slow') this._note('Slow down: too many messages at once');
  }

  /**
   * Other racers reported this player, and the server switched their typed
   * chat off (server/app/moderation.py): the text box says so; quick chat
   * and emoji still go.
   */
  onChatOff() {
    if (this.chatOff) return;
    this.chatOff = true;
    this._renderInput();
    this._note('Your chat is off: other racers reported it');
  }

  _renderInput() {
    this.input.disabled = this.chatOff;
    this.input.placeholder = this.chatOff ? 'Chat is off: other racers reported it' : 'Type a message…';
    if (this.chatOff) this.input.value = '';
    $('chatSend').disabled = this.chatOff;
    $('chatKbd').disabled = this.chatOff;
  }

  /** Someone was blocked or unblocked: their messages go from (or come back to) the screen. */
  onBlocks() {
    this.renderLog();
    this._badges();
    this.voice.rehush?.();
  }

  /** Out of the room: nothing said there stays on screen. */
  reset() {
    this.chat.reset(null);
    this.open = false;
    this.typing = false;
    this.input.value = '';
    if (this.chatOff) {
      // (a new seat, a new start: the server's switch was for that seat)
      this.chatOff = false;
      this._renderInput();
    }
    this.log.replaceChildren();
    this.feed.replaceChildren();
    this.layout();
    this.renderVoice();
  }

  _muted(pid) {
    return !!pid && pid !== this.mp.me && (this.voice.mutedPids.has(pid) || !!this.blocking?.has(pid));
  }

  _added(item) {
    this.renderLog();
    if (this._muted(item.pid)) return;
    // (in a race the feed shows it: seen; elsewhere it waits as unread)
    if (!item.mine && !this.visible && this.mode !== 'race') {
      this.chat.unread++;
      this._badges();
    }
    if (this.mode === 'race') {
      this._feedLine(item);
      if (!item.mine) {
        const v = this.autoOf(item.pid);
        if (v) this.hud.say(v, chatText(item), item.kind === 'e');
      }
    } else if (this.mode === 'lobby' && !this.docked && !this.open && !item.mine) this._preview(item);
  }

  _read() {
    if (!this.chat.unread) return;
    this.chat.unread = 0;
    this._badges();
  }

  _badges() {
    const n = this.chat.unread;
    const text = n > 9 ? '9+' : String(n);
    for (const id of ['chatPillBadge', 'hudChatBadge', 'mpChatBadge']) {
      const b = $(id);
      b.textContent = text;
      b.classList.toggle('hidden', !n);
    }
  }

  /** Phones in the room: a new message shows for a moment in a bubble by the CHAT pill. */
  _preview(item) {
    const peek = $('chatPeek');
    const pill = $('chatPill').getBoundingClientRect();
    if (!pill.width) return;
    const who = document.createElement('b');
    who.textContent = item.name;
    peek.replaceChildren(who, document.createTextNode(chatText(item)));
    // (upright: above the pill, over the auto; sideways: under it)
    const upright = innerWidth / innerHeight <= 0.8;
    peek.style.right = `${Math.max(8, Math.round(innerWidth - pill.right))}px`;
    peek.style.top = upright ? '' : `${Math.round(pill.bottom + 9)}px`;
    peek.style.bottom = upright ? `${Math.round(innerHeight - pill.top + 10)}px` : '';
    peek.classList.remove('hidden');
    clearTimeout(this.previewTimer);
    this.previewTimer = setTimeout(() => peek.classList.add('hidden'), PREVIEW_TIME);
  }

  _unpeek() {
    clearTimeout(this.previewTimer);
    $('chatPeek').classList.add('hidden');
  }

  _expire() {
    if (!this.chatOn || this.mp.status !== 'online') return;
    if (this.chat.expire().length) this.renderLog();
  }

  _line(item, { feed = false } = {}) {
    const li = document.createElement('li');
    li.className = `chat-line ${item.mine ? 'mine' : ''} ${item.state} k-${item.kind}`;
    if (item.c) li.dataset.c = item.c;
    // (someone else's, in the chat panel: a tap opens the menu to block or report them)
    if (!feed && !item.mine && item.pid && item.n && this.onPlayer && this.mp.supports('report')) {
      li.dataset.pid = item.pid;
      li.dataset.n = item.n;
      li.title = 'Tap to block or report';
    }
    const who = document.createElement('b');
    who.className = 'chat-who';
    who.textContent = item.mine ? 'You' : item.name;
    // (each player's own colour; a message from someone who has left keeps the one it came with)
    const now = this.mp.player(item.pid);
    who.style.setProperty('--c', colorFor(now?.color ?? item.co, item.pid));
    const text = document.createElement('span');
    text.className = 'chat-text';
    text.textContent = chatText(item);
    li.append(who, text);
    if (!feed && item.mine && item.state !== 'sent') {
      const st = document.createElement('small');
      st.className = 'chat-state';
      st.textContent = item.state === 'failed' ? `${item.why || 'Not sent'} · tap to retry` : 'sending…';
      li.append(st);
    }
    return li;
  }

  renderLog() {
    const atEnd = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 40;
    const items = this.chat.items.filter((it) => !this._muted(it.pid) && chatText(it));
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'chat-empty';
      li.textContent = this.voiceOn ? 'Say hi! Tap a quick message, or join voice to talk.' : 'Say hi! Tap a quick message or type one.';
      this.log.replaceChildren(li);
    } else this.log.replaceChildren(...items.map((it) => this._line(it)));
    if (atEnd || items.at(-1)?.mine) this.log.scrollTop = this.log.scrollHeight;
  }

  _feedLine(item) {
    const li = this._line(item, { feed: true });
    this.feed.append(li);
    const keep = matchMedia(SMALL_QUERY).matches ? FEED_KEEP_SMALL : FEED_KEEP;
    while (this.feed.children.length > keep) this.feed.firstElementChild.remove();
    setTimeout(() => {
      li.classList.add('out');
      setTimeout(() => {
        li.remove();
        this.hud.restack();
      }, 400);
    }, FEED_TIME);
    this.hud.restack();
  }

  _note(text) {
    if (this.mode === 'race') this.hud.toast(text.toUpperCase());
    else this.flash(text);
  }

  /** A short word: a toast in a race, the room's line elsewhere (e.g. "Rohit is blocked"). */
  note(text) {
    this._note(text);
  }

  // ---------------------------------------------------------------- voice
  /** The voice buttons and notes (call when voice or the room changes). */
  renderVoice() {
    const v = this.voice;
    const ok = this.voiceOn;
    $('voiceCtl').classList.toggle('hidden', !ok);
    $('voiceJoin').classList.toggle('hidden', v.on);
    $('voiceJoin').disabled = v.joining;
    $('voiceJoin').querySelector('span').textContent = v.joining ? 'JOINING…' : 'JOIN VOICE';
    $('voiceMic').classList.toggle('hidden', !v.on);
    $('voiceLeave').classList.toggle('hidden', !v.on);
    const mic = $('voiceMic');
    mic.classList.toggle('muted', v.on && !v.micLive);
    mic.setAttribute('aria-pressed', String(v.micLive));
    $('voiceMicText').textContent = v.listenOnly ? 'NO MIC' : v.micLive ? 'MIC ON' : 'MUTED';
    mic.setAttribute('aria-label', v.listenOnly ? 'No microphone: tap to try again' : v.micLive ? 'Mute your microphone' : 'Unmute your microphone');
    // the note under the racers
    let note = '';
    let cls = '';
    if (ok && v.on) {
      if (v.blocked) {
        note = 'Tap here to hear your friends';
        cls = 'warn tap';
      } else if (v.listenOnly) {
        note = MIC_NOTES[v.micError] || MIC_NOTES.none;
        cls = 'warn';
      } else if (!v.peers.size) note = 'Voice is on. Friends who tap JOIN VOICE will hear you.';
      else {
        const { connected, peers } = v.counts();
        if (connected < peers) note = `Connecting voice… (${connected}/${peers})`;
      }
    }
    const el = $('voiceNote');
    el.textContent = note;
    el.className = `voice-note ${cls}` + (note ? '' : ' hidden');
    // the race's mic button
    const hm = $('hudMic');
    hm.classList.toggle('hidden', !ok || this.mode !== 'race');
    // (no mic button, as in Play Online: the chat button takes its place, next to pause)
    $('hudChat').classList.toggle('solo', !ok);
    hm.classList.toggle('live', v.micLive);
    hm.classList.toggle('muted', v.on && !!v.track && !v.wantMic);
    hm.classList.toggle('ear', v.listenOnly);
    hm.classList.toggle('off', !v.on);
    hm.setAttribute('aria-label', !v.on ? 'Join voice chat' : v.listenOnly ? 'Listening only (no microphone)' : v.micLive ? 'Mute your microphone' : 'Unmute your microphone');
    this.talk();
  }

  /** Who is talking: the racers list, the friends' name tags, the mic button. */
  talk() {
    const t = this.voice.talking;
    for (const el of document.querySelectorAll('[data-talk]')) el.classList.toggle('talk', t.has(el.dataset.talk));
    $('hudMic').classList.toggle('talk', t.has(this.mp.me));
    let friends = false;
    for (const pid of t) {
      if (pid === this.mp.me) continue;
      friends = true;
    }
    this.hud.talking?.((pid) => t.has(pid));
    // friends' voices sit over the game: music and engines dip while they talk
    this.audio.talkDuck?.(friends);
  }
}
