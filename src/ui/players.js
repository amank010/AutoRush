import { colorFor } from '../net/chatlog.js';
import { watchPanels } from './fit.js';

/** Why a player is reported (the server's moderation.REASONS, in the same words for the operator). */
export const REASONS = [
  ['abuse', 'Abuse, hate or threats'],
  ['sexual', 'Sexual content'],
  ['spam', 'Spam or ads'],
  ['name', 'Offensive name'],
  ['other', 'Something else'],
];
const ANSWER_MS = 6000; // the server's answer to a report, at most this long

/**
 * The menu for another racer, from the ⋯ on their row in the racers list or
 * a tap on one of their chat messages (the user's pick): BLOCK (or UNBLOCK)
 * and REPORT. A modal <dialog>, like the city unlock box.
 *
 * Block hides their chat, emoji, bubbles and voice for this player, here and
 * in later rooms (net/blocks.js); they aren't told. Report asks why, sends
 * it (the server adds what they said lately: server/app/moderation.py),
 * and blocks them too unless the player unticks it.
 */
export class PlayerMenu {
  /**
   * mp: Multiplayer. blocking: net/blocks.js Blocking. click(): the menu's
   * button sound. onReport(reason): a report went through (for Analytics).
   * note(text): a short word after a block (the room's line, or a toast in a race).
   */
  constructor({ mp, blocking, click = () => {}, onReport = () => {}, note = () => {} }) {
    this.mp = mp;
    this.blocking = blocking;
    this.click = click;
    this.onReport = onReport;
    this.note = note;
    this.who = null; // { pid, name, color }
    this.view = null;
    this.reason = null;
    this.alsoBlock = true;
    this.waiting = null; // a report on its way: { pid, timer }

    this.root = document.createElement('dialog');
    this.root.id = 'playerMenu';
    this.root.className = 'city-dialog player-menu';
    this.root.setAttribute('aria-labelledby', 'pmTitle');
    this.root.innerHTML = `
      <div class="panel city-unlock-panel pm-panel">
        <div class="setup-header">
          <h3 class="sheet-title pm-title" id="pmTitle"></h3>
          <button class="setup-close" id="pmClose" type="button" aria-label="Close">×</button>
        </div>
        <div class="pm-body" id="pmBody"></div>
      </div>`;
    document.body.append(this.root);
    watchPanels(this.root);
    this.body = this.root.querySelector('#pmBody');
    this.root.querySelector('#pmClose').addEventListener('click', () => this.close());
    this.root.addEventListener('click', (e) => e.target === this.root && this.close());
    this.root.addEventListener('close', () => this._closed());
    // keys pressed here never reach the game (Enter would start a race, arrows steer)
    this.root.addEventListener('keydown', (e) => e.stopPropagation());
    this.body.addEventListener('click', (e) => this._onClick(e));
  }

  get isOpen() {
    return this.root.open;
  }

  /**
   * Open it for a player: pid, and the name and colour to show (from their
   * row, or from a message of theirs if they have left since).
   */
  open(pid, { name, color } = {}) {
    if (!pid || pid === this.mp.me || this.isOpen) return false;
    const p = this.mp.player(pid);
    this.who = { pid, name: p?.name || name || 'Racer', color: colorFor(p?.color ?? color, pid) };
    this.reason = null;
    this.alsoBlock = !this.blocking.has(pid);
    this.click();
    this.root.showModal();
    this._show('menu');
    return true;
  }

  close() {
    if (this.isOpen) this.root.close();
  }

  _closed() {
    this.view = null;
    this.who = null;
  }

  /** The server's answer to a report. */
  onReported(m) {
    if (!this.waiting || m?.p !== this.waiting.pid) return;
    clearTimeout(this.waiting.timer);
    const { reason } = this.waiting;
    this.waiting = null;
    if (m.ok === false) return this._failed(m.why === 'slow' ? 'Too many reports at once: try again in a minute.' : 'That report didn’t go through. Try again.');
    this.onReport(reason);
    if (this.isOpen && this.view === 'sending') this._show('sent');
  }

  // ---------------------------------------------------------------- views

  _show(view) {
    this.view = view;
    const title = this.root.querySelector('#pmTitle');
    title.textContent = view === 'report' || view === 'sending' ? `REPORT ${this.who.name}` : view === 'sent' ? 'REPORT SENT' : this.who.name;
    title.style.setProperty('--c', this.who.color);
    title.classList.toggle('pm-name', view === 'menu');
    this[`_${view}`]();
  }

  _menu() {
    const blocked = this.blocking.has(this.who.pid);
    const here = !!this.mp.player(this.who.pid);
    this.body.innerHTML = `
      <p class="city-unlock-description pm-sub"></p>
      <div class="pm-actions">
        <button class="btn sec-btn pm-block" id="pmBlock" type="button"><svg aria-hidden="true"><use href="#i-block" /></svg><span>${blocked ? 'UNBLOCK' : 'BLOCK'}</span></button>
        <button class="btn sec-btn pm-report" id="pmReport" type="button"><svg aria-hidden="true"><use href="#i-flag" /></svg><span>REPORT</span></button>
      </div>
      <p class="pm-fine"></p>
      <button class="btn sec-btn pm-cancel" id="pmCancel" type="button" data-pad-back>Cancel</button>`;
    this.body.querySelector('.pm-sub').textContent = blocked
      ? `You’ve blocked ${this.who.name}: you don’t see their chat or hear their voice.`
      : here
        ? 'In your room.'
        : 'Has left the room.';
    this.body.querySelector('.pm-fine').textContent = blocked
      ? 'Unblock to see their chat and hear them again.'
      : 'Block hides their chat, emoji and voice for you, here and in later races. They aren’t told.';
    this.body.querySelector('#pmCancel').focus({ preventScroll: true });
  }

  _report() {
    this.body.innerHTML = `
      <p class="city-unlock-description">What did they do?</p>
      <div class="pm-reasons" role="radiogroup" aria-label="Why you are reporting them">
        ${REASONS.map(([id, text]) => `<button class="pm-reason" type="button" role="radio" aria-checked="false" data-why="${id}"><i aria-hidden="true"></i><span>${text}</span></button>`).join('')}
      </div>
      <button class="pm-also" id="pmAlso" type="button" role="checkbox" aria-checked="true"><i aria-hidden="true"></i><span></span></button>
      <p class="city-unlock-note pm-msg" id="pmMsg" role="status"></p>
      <div class="pm-row">
        <button class="btn sec-btn" id="pmBack" type="button" data-pad-back>Back</button>
        <button class="big-btn small" id="pmSend" type="button" disabled>SEND</button>
      </div>
      <p class="pm-fine">What they said lately in this room goes with your report. We check every one.</p>`;
    const also = this.body.querySelector('#pmAlso');
    also.querySelector('span').textContent = `Also block ${this.who.name}`;
    also.hidden = this.blocking.has(this.who.pid);
    this._renderReport();
    this.body.querySelector('.pm-reason').focus({ preventScroll: true });
  }

  _renderReport() {
    for (const b of this.body.querySelectorAll('.pm-reason')) b.setAttribute('aria-checked', String(b.dataset.why === this.reason));
    this.body.querySelector('#pmAlso')?.setAttribute('aria-checked', String(this.alsoBlock));
    const send = this.body.querySelector('#pmSend');
    if (send) send.disabled = !this.reason;
  }

  _sending() {
    for (const b of this.body.querySelectorAll('button')) b.disabled = true;
    this.body.querySelector('#pmMsg').textContent = 'Sending…';
  }

  _sent() {
    const blocked = this.blocking.has(this.who.pid);
    this.body.innerHTML = `
      <p class="city-unlock-description">Thanks. We check every report. Players who break the rules lose their chat, and can be kept out of online races.</p>
      <p class="city-unlock-note pm-msg"></p>
      <div class="pm-row"><button class="big-btn small" id="pmDone" type="button" data-pad-back>DONE</button></div>`;
    this.body.querySelector('.pm-msg').textContent = blocked ? `${this.who.name} is blocked for you.` : '';
    this.body.querySelector('#pmDone').focus({ preventScroll: true });
  }

  _failed(text) {
    if (!this.isOpen || this.view !== 'sending') return;
    this.view = 'report';
    for (const b of this.body.querySelectorAll('button')) b.disabled = false;
    this._renderReport();
    this.body.querySelector('#pmMsg').textContent = text;
  }

  // -------------------------------------------------------------- actions

  _onClick(e) {
    const b = e.target.closest('button');
    if (!b || b.disabled || !this.who) return;
    if (b.classList.contains('pm-reason')) {
      this.reason = b.dataset.why;
      this.click();
      return this._renderReport();
    }
    switch (b.id) {
      case 'pmBlock':
        return this._toggleBlock();
      case 'pmReport':
        this.click();
        return this._show('report');
      case 'pmAlso':
        this.alsoBlock = !this.alsoBlock;
        return this._renderReport();
      case 'pmBack':
        this.click();
        return this._show('menu');
      case 'pmSend':
        return this._send();
      case 'pmCancel':
      case 'pmDone':
        return this.close();
    }
  }

  _toggleBlock() {
    const { pid, name } = this.who;
    const blocked = this.blocking.has(pid);
    this.click();
    if (blocked) this.blocking.unblock(pid);
    else this.blocking.block(pid);
    this.close();
    this.note(blocked ? `${name} is unblocked` : `${name} is blocked`);
  }

  _send() {
    const { pid } = this.who;
    if (!this.reason || this.waiting) return;
    this.click();
    if (!this.mp.report(pid, this.reason)) {
      this._show('report');
      this.body.querySelector('#pmMsg').textContent = 'Not connected to the race server: try again in a moment.';
      return;
    }
    if (this.alsoBlock && !this.blocking.has(pid)) this.blocking.block(pid);
    this.waiting = { pid, reason: this.reason, timer: setTimeout(() => this._noAnswer(), ANSWER_MS) };
    this.view = 'sending';
    this._sending();
  }

  _noAnswer() {
    this.waiting = null;
    this._failed('No answer from the race server. Check your connection and try again.');
  }
}
