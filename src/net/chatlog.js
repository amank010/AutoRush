/**
 * The room's chat as this browser knows it: what was said (in the server's
 * order), what this player has sent that hasn't been confirmed yet, and
 * the quick-chat phrases and emoji.
 *
 * Quick chat goes over the wire as a number, never as text, so nobody can
 * be abusive with it, and a phrase can be reworded here without touching
 * the server. Append only: a number keeps its meaning for older builds.
 * Typed messages are cleaned and filtered by the server
 * (server/app/chatfilter.py); the copy shown is the server's.
 *
 * Every message comes back to its sender too: that echo is its receipt.
 * One sent while the connection was down (or whose receipt was lost with
 * it) is matched against the history the server sends on reconnecting, and
 * sent again only if it never arrived.
 */

export const PHRASES = ['GG', 'Nice drift!', 'Wait for me!', 'Let’s go!', 'Rematch?', 'Ready!', 'Sorry!', 'Catch me!'];
export const EMOJI = ['😂', '🔥', '👍', '😮', '😎', '🙏', '👏', '🏁'];
export const CHAT_MAX = 120; // characters (the server cuts longer ones)
/**
 * One colour per player in a room (max 12), from the game's palette, for
 * names in the chat and the racers list. The server gives each player a
 * slot no one else in the room has; the order puts the most different
 * colours first, so two or three friends never look alike.
 */
export const NAME_COLORS = ['#ffd23f', '#4fc3ff', '#ff6fa8', '#8ee05a', '#b98cff', '#ff9a3d', '#2fe0c8', '#ff6161', '#f2f0e6', '#c9a27a', '#8fa6ff', '#d8f04a'];

/** A player's colour: their slot from the server, or (an older server) one from their number. */
export function colorFor(slot, pid) {
  const i = Number.isInteger(slot) ? slot : (parseInt(String(pid || '').slice(1), 10) || 1) - 1;
  return NAME_COLORS[((i % NAME_COLORS.length) + NAME_COLORS.length) % NAME_COLORS.length];
}
const KEEP = 80; // messages kept on screen
const RECEIPT_WAIT = 6000; // ms: a sent message still unconfirmed after this (while online) is marked as failed

export class ChatLog {
  constructor() {
    this.reset(null);
  }

  /** A new room (or none): nothing said yet. */
  reset(pin) {
    this.pin = pin;
    this.items = []; // oldest first
    this.byN = new Map(); // the room's message number -> item
    this.pending = new Map(); // our number for a message we sent -> item, until its receipt
    this.nextC = 1 + Math.floor(Math.random() * 1e6) * 100; // (unlikely to meet a reloaded page's numbers)
    this.unread = 0;
  }

  /**
   * A message we are sending: shown at once (as sending), with the wire
   * message to send. kind: 't' (typed: text), 'q' (phrase id), 'e' (emoji id).
   */
  send(kind, value, me, now = performance.now()) {
    const c = this.nextC++;
    const item = { n: 0, c, pid: me, name: 'You', kind, mine: true, state: 'sending', at: now };
    if (kind === 't') item.text = String(value).replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
    else item.i = value;
    const msg = kind === 't' ? { t: 'chat', k: 't', x: item.text, c } : { t: 'chat', k: kind, i: value, c };
    item.msg = msg;
    this.pending.set(c, item);
    this._add(item);
    return { item, msg };
  }

  /**
   * A message from the server (`chat`). Returns the item if it is new to the
   * screen, or null (a receipt for ours, a repeat, a phrase this build
   * doesn't know).
   */
  receive(m, me) {
    if (!m || typeof m !== 'object' || !Number.isInteger(m.n) || m.n <= 0) return null;
    if (this.byN.has(m.n)) return null;
    const mine = m.p === me;
    const ours = mine && Number.isInteger(m.c) ? this.pending.get(m.c) : null;
    if (ours) {
      // the receipt: now it has its place in the room's order, and the server's copy of the text
      this.pending.delete(m.c);
      ours.n = m.n;
      ours.state = 'sent';
      if (m.k === 't' && typeof m.x === 'string') ours.text = m.x;
      this.byN.set(m.n, ours);
      return null;
    }
    const item = { n: m.n, pid: typeof m.p === 'string' ? m.p : '', name: typeof m.name === 'string' ? m.name : 'Racer', lv: m.lv, co: Number.isInteger(m.co) ? m.co : null, kind: m.k, mine, state: 'sent', at: performance.now() };
    if (m.k === 't') {
      if (typeof m.x !== 'string' || !m.x) return null;
      item.text = m.x.slice(0, CHAT_MAX * 2);
    } else if (m.k === 'q' || m.k === 'e') {
      if (!Number.isInteger(m.i) || !(m.k === 'q' ? PHRASES : EMOJI)[m.i]) return null; // (newer than this build)
      item.i = m.i;
    } else return null;
    if (mine) item.name = 'You';
    this.byN.set(m.n, item);
    this._add(item);
    return item;
  }

  /**
   * The room's recent messages, sent with every welcome (joining, or back
   * after a dropped connection). Returns { added, resend }: new items to
   * show, and wire messages of ours that never reached the server.
   */
  history(list, me) {
    const added = [];
    if (Array.isArray(list)) {
      for (const m of list) {
        const item = this.receive(m, me);
        if (item) added.push(item);
      }
    }
    const resend = [];
    for (const item of this.pending.values()) {
      item.state = 'sending';
      item.at = performance.now();
      resend.push(item.msg);
    }
    return { added, resend };
  }

  /** The server turned one of ours down: 'slow' (too many at once) or 'empty'. */
  refused(c, why) {
    const item = this.pending.get(c);
    if (!item) return null;
    this.pending.delete(c);
    if (why === 'empty') {
      this.items = this.items.filter((it) => it !== item);
      return item;
    }
    item.state = 'failed';
    item.why = why === 'slow' ? 'Too fast: wait a moment' : 'Not sent';
    return item;
  }

  /**
   * Keep only what keep(item) says to (Play Online: what the people still in
   * the room said; whoever left took their words with them). The room's
   * numbers for what went stay known, so the same message coming back in a
   * history isn't shown again. Returns whether anything went.
   */
  prune(keep) {
    const before = this.items.length;
    this.items = this.items.filter((it) => keep(it));
    if (this.items.length === before) return false;
    this.unread = Math.min(this.unread, this.items.filter((it) => !it.mine).length);
    return true;
  }

  /** Ours still waiting for a receipt long after being sent on a live connection: failed. */
  expire(now = performance.now()) {
    const out = [];
    for (const [c, item] of this.pending) {
      if (item.state === 'sending' && now - item.at > RECEIPT_WAIT) {
        item.state = 'failed';
        item.why = 'Not sent';
        out.push(item);
        this.pending.delete(c);
      }
    }
    return out;
  }

  /** A failed message of ours, tapped to try again: the wire message to send. */
  retry(item, now = performance.now()) {
    if (!item?.mine || item.state !== 'failed') return null;
    item.state = 'sending';
    item.at = now;
    item.why = '';
    this.pending.set(item.c, item);
    return item.msg;
  }

  _add(item) {
    this.items.push(item);
    if (this.items.length > KEEP) {
      const gone = this.items.splice(0, this.items.length - KEEP);
      for (const it of gone) if (it.n) this.byN.delete(it.n);
    }
  }
}

/** What a message says on screen ('' if nothing). */
export function chatText(item) {
  if (!item) return '';
  if (item.kind === 't') return item.text || '';
  if (item.kind === 'q') return PHRASES[item.i] || '';
  if (item.kind === 'e') return EMOJI[item.i] || '';
  return '';
}
