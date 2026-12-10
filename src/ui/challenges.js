import { fmtPts } from './points.js';

const TIER = ['easy', 'medium', 'hard'];

/**
 * Daily challenge rows (Challenges.rows()) as list items: a tick or the
 * tier's target, the text, progress and reward, and a progress bar.
 * fresh: indexes completed by the race just finished (they flash).
 * The texts come from the challenge pool, never from a player.
 */
export function chalRows(rows, { fresh = [], bars = true, go = false } = {}) {
  return rows
    .map(
      (c, i) =>
        `<li class="chal-row ${TIER[c.tier]}${c.done ? ' done' : ''}${fresh.includes(i) ? ' fresh' : ''}${go ? ' has-go' : ''}" style="--p:${(c.progress / c.goal).toFixed(3)};--i:${i}">` +
        `<span class="chal-ic"><svg><use href="#i-${c.done ? 'check' : 'target'}"/></svg></span>` +
        `<span class="chal-text">${c.text}</span>` +
        (bars ? `<span class="chal-prog">${c.progress}/${c.goal}</span>` : '') +
        `<span class="chal-pts"><svg class="coin"><use href="#i-coin"/></svg>${fmtPts(c.reward)}</span>` +
        // (missions: GO starts a race, where any of them can be done)
        (go ? (c.done ? '<span class="chal-go done">DONE</span>' : `<button class="chal-go" data-go="${i}">GO</button>`) : '') +
        (bars ? '<span class="chal-bar"><i></i></span>' : '') +
        '</li>'
    )
    .join('');
}

/** Three pips, one per challenge, filled when done. */
export function chalDots(rows) {
  return rows.map((c) => `<i class="${c.done ? 'on' : ''}"></i>`).join('');
}

/**
 * "What the points are for": the next auto to unlock (or upgrade to buy),
 * the balance against its price, and a bar. update() moves the balance on
 * its own, so the results screen can count it up.
 */
export class GoalBar {
  /**
   * eta: a line under the bar for how far off the goal is (the results: goalEta).
   * onGo(goal): a button to it once it's ready (the home's: UPGRADE NOW, UNLOCK, BUY).
   */
  constructor(el, { eta = false, onGo = null } = {}) {
    this.el = el;
    el.innerHTML =
      '<div class="goal-top"><span class="goal-kicker"></span><span class="goal-name"></span>' +
      '<span class="goal-num"><svg class="coin"><use href="#i-coin"/></svg><b></b><small></small></span></div>' +
      '<div class="goal-bar"><i></i></div>' +
      (eta ? '<div class="goal-eta" hidden></div>' : '') +
      (onGo ? '<button type="button" class="goal-go"></button>' : '');
    this.go = el.querySelector('.goal-go');
    this.go?.addEventListener('click', () => this.goal && onGo(this.goal));
    this.kicker = el.querySelector('.goal-kicker');
    this.name = el.querySelector('.goal-name');
    this.bal = el.querySelector('.goal-num b');
    this.cost = el.querySelector('.goal-num small');
    this.fill = el.querySelector('.goal-bar i');
    this.etaEl = el.querySelector('.goal-eta');
    this.goal = null;
  }

  /** The line under the bar ('' hides it). wait: its place kept, the words not shown yet. */
  eta(text, { wait = false } = {}) {
    if (!this.etaEl) return;
    this.etaEl.textContent = text || '';
    this.etaEl.hidden = !text;
    this.etaEl.classList.toggle('wait', wait);
  }

  /** goal: Profile.nextGoal() (null once everything is bought). */
  set(goal, balance) {
    this.goal = goal;
    this.el.classList.toggle('none', !goal);
    this.name.textContent = goal ? goal.name : '';
    this.cost.textContent = goal ? ` / ${fmtPts(goal.cost)}` : '';
    this.update(balance);
  }

  update(balance) {
    const g = this.goal;
    this.bal.textContent = fmtPts(balance);
    if (!g) {
      this.kicker.textContent = 'BALANCE';
      return;
    }
    const ready = balance >= g.cost;
    this.fill.style.width = `${(Math.min(1, balance / g.cost) * 100).toFixed(1)}%`;
    this.el.classList.toggle('ready', ready);
    const unlock = g.kind === 'auto' || g.kind === 'city' || g.kind === 'track';
    const next = { city: 'NEXT CITY', track: 'NEXT TRACK', auto: 'NEXT AUTO' }[g.kind] || 'NEXT UPGRADE';
    this.kicker.textContent = ready ? (unlock ? 'READY TO UNLOCK' : 'UPGRADE READY') : next;
    if (this.go) this.go.textContent = { upgrade: 'UPGRADE NOW', track: 'BUY NOW' }[g.kind] || 'UNLOCK NOW';
  }
}
