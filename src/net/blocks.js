/**
 * Blocking other players, on this browser's side (the server's is
 * server/app/moderation.py): a blocked player's chat, emoji, speech bubbles
 * and voice are hidden for this player, in the room and whenever they meet
 * again. They are not told.
 *
 * The race server answers a block with a key, which only it can match to a
 * player (it is made from both devices' ids). BlockList keeps the keys here;
 * Blocking hands them back after every welcome and keeps the set of players
 * in the room the server says they match.
 */

const KEY = 'autorush.blocks';
export const MAX_BLOCKS = 100; // (the server's limit too: one message of keys stays under 2 KB)

/** The keys of everyone this browser has blocked, oldest first: [{ k, name, at }]. */
export class BlockList {
  constructor(storage = localStore()) {
    this.storage = storage;
    this.items = this._read();
  }

  get size() {
    return this.items.length;
  }

  keys() {
    return this.items.map((it) => it.k);
  }

  /** A key the server gave for a block (again: it moves to the end, the newest). */
  add(k, name = '') {
    if (typeof k !== 'string' || !k) return;
    this.items = this.items.filter((it) => it.k !== k);
    this.items.push({ k, name: String(name).slice(0, 20), at: Date.now() });
    if (this.items.length > MAX_BLOCKS) this.items = this.items.slice(-MAX_BLOCKS);
    this._write();
  }

  remove(k) {
    const before = this.items.length;
    this.items = this.items.filter((it) => it.k !== k);
    if (this.items.length !== before) this._write();
  }

  clear() {
    this.items = [];
    this._write();
  }

  _read() {
    try {
      const list = JSON.parse(this.storage?.getItem(KEY) ?? '[]');
      return Array.isArray(list) ? list.filter((it) => it && typeof it.k === 'string' && it.k).slice(-MAX_BLOCKS) : [];
    } catch {
      return [];
    }
  }

  _write() {
    try {
      if (this.items.length) this.storage?.setItem(KEY, JSON.stringify(this.items));
      else this.storage?.removeItem(KEY);
    } catch {
      /* storage refused: blocks last for this visit */
    }
  }
}

/**
 * Who is blocked in the room right now. mp: Multiplayer. onChange(): the
 * set changed (the chat, the racers list and voice re-read it).
 */
export class Blocking {
  constructor(mp, { list = new BlockList(), onChange = () => {} } = {}) {
    this.mp = mp;
    this.list = list;
    this.onChange = onChange;
    this.pids = new Set(); // players here who are blocked (the room's own numbers)
    this.asked = new Set(); // blocked here, the server's answer (and key) still to come
    this.pin = null;
  }

  get on() {
    return !!this.mp.inRoom && this.mp.supports('report');
  }

  has(pid) {
    return !!pid && this.pids.has(pid);
  }

  /** In a room (again): the keys go back; a block not yet answered goes again. */
  onWelcome(room) {
    if (room?.pin !== this.pin) {
      // (another room: its numbers are its own, so nothing here is known until the server says)
      this.pin = room?.pin ?? null;
      this.pids.clear();
      this.asked.clear();
      this.onChange();
    }
    if (!this.mp.supports('report')) return;
    if (this.list.size) this.mp.sendBlocks(this.list.keys());
    for (const pid of this.asked) if (this.mp.player(pid)) this.mp.block(pid, true);
  }

  /** Out of the room. */
  reset() {
    this.pin = null;
    this.asked.clear();
    if (!this.pids.size) return;
    this.pids.clear();
    this.onChange();
  }

  /** Block someone here (hidden at once; the key is kept when the server answers). */
  block(pid) {
    if (!this.on || !pid || pid === this.mp.me) return;
    this.pids.add(pid);
    this.asked.add(pid);
    this.mp.block(pid, true);
    this.onChange();
  }

  unblock(pid) {
    if (!pid) return;
    this.pids.delete(pid);
    this.asked.delete(pid);
    if (this.on) this.mp.block(pid, false);
    this.onChange();
  }

  /** Forget every block (the lobby's "Unblock all"). */
  unblockAll() {
    this.list.clear();
    this.asked.clear();
    if (this.on) this.mp.sendBlocks([]);
    this.pids.clear();
    this.onChange();
  }

  /** The server's `blocked`: who here is blocked now, and maybe a key to keep or forget. */
  onBlocked(m) {
    if (!m || !Array.isArray(m.pids)) return;
    if (typeof m.k === 'string') {
      if (m.on === false) this.list.remove(m.k);
      else this.list.add(m.k, this.mp.player(m.p)?.name || '');
      this.asked.delete(m.p);
    }
    // (someone blocked who has left the room stays hidden: what they said is still in the chat)
    const gone = [...this.pids].filter((pid) => !this.mp.player(pid));
    this.pids = new Set([...m.pids.filter((pid) => typeof pid === 'string'), ...gone, ...this.asked]);
    if (m.on === true && typeof m.p === 'string') this.pids.add(m.p);
    this.onChange();
  }
}

function localStore() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
