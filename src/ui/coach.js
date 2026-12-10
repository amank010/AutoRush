/**
 * The controls card over a new player's very first race (progress/starter.js):
 * how to drive with whatever they're holding (keys, a touch screen, a
 * controller) and the two rules that matter most, while the grid waits a few
 * seconds longer than usual (Game: COACH_LEAD). On a touch screen the steering
 * arrows and the pedals it names glow meanwhile (styles.css: coach-steer).
 * Gone a moment after the lights go green; never seen again once the player
 * has a race behind them.
 */

/** [keys, what they do] per input: a chip, and a word or two (on a touch screen, what's on its buttons). */
export const COACH_KEYS = {
  keys: [['↑ ↓', 'Gas · brake'], ['← →', 'Steer'], ['SPACE', 'Nitro'], ['SHIFT', 'Drift'], ['F', 'Fire']],
  touch: [['◀ ▶', 'Steer'], ['GAS · BRAKE', 'Go · stop'], ['N₂O', 'Nitro'], ['DRIFT', 'Drift'], ['FIRE', 'Fire']],
  // (Settings → Touch: Auto-gas and Tilt, core/touchDrive.js)
  auto: [['◀ ▶', 'Steer'], ['AUTO', 'Gas is on'], ['DRIFT', 'Drift · brake'], ['N₂O', 'Nitro'], ['FIRE', 'Fire']],
  tilt: [['LEAN', 'Steer'], ['AUTO', 'Gas is on'], ['DRIFT', 'Drift · brake'], ['N₂O', 'Nitro'], ['FIRE', 'Fire']],
  pad: [['L-STICK', 'Steer'], ['RT · LT', 'Gas · brake'], ['X', 'Nitro'], ['RB', 'Drift'], ['LB', 'Fire']],
};
const TITLE = 'HOW TO DRIVE';
// a traffic light, and the finish flag (the sprite's)
const LIGHT = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7.5" y="2.5" width="9" height="19" rx="3"/><circle class="red" cx="12" cy="7.5" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="12" cy="16.5" r="2.2"/></svg>';
const FLAG = '<svg aria-hidden="true"><use href="#i-flag"/></svg>';
export const COACH_OUT = 1; // s the card stays up after the lights go green (1.6 until 10 Dec: "lasts very long")

const $ = (id) => document.getElementById(id);

export class CoachUI {
  /** onGone(): the card has gone (the race's banners waited for it: Game.coachHold). */
  constructor({ onGone = null } = {}) {
    this.el = $('coach');
    this.kind = null;
    this.timer = 0;
    this.onGone = onGone;
  }

  /** Up, for `kind` ('keys' | 'touch' | 'pad'). */
  show(kind = 'keys') {
    if (!this.el) return;
    clearTimeout(this.timer);
    const k = COACH_KEYS[kind] ? kind : 'keys';
    if (k !== this.kind) {
      this.kind = k;
      const chips = COACH_KEYS[k].map(([key, what]) => `<li><b>${key}</b><span>${what}</span></li>`).join('');
      this.el.innerHTML =
        `<div class="coach-title">${TITLE}</div><ul class="coach-keys">${chips}</ul>` +
        `<div class="coach-rules"><span>${LIGHT}Run a red light: the police come for you</span><span>${FLAG}Finish to bank your coins</span></div>`;
    }
    this.el.classList.remove('hidden', 'out');
    document.body.classList.toggle('coach-steer', ['touch', 'auto', 'tilt'].includes(k));
  }

  /**
   * A phone with a tilt sensor, before its first race: arrows or tilt?
   * onPick('arrows' | 'tilt') from the tap (an iPhone asks for the sensor then).
   */
  ask(onPick) {
    if (!this.el) return;
    clearTimeout(this.timer);
    this.kind = 'ask';
    this.el.innerHTML =
      `<div class="coach-title">HOW DO YOU WANT TO DRIVE?</div><div class="coach-pick">` +
      `<button type="button" data-v="arrows"><span class="cp-ic">◀ ▶</span><b>ARROWS</b><small>GAS and BRAKE too</small></button>` +
      `<button type="button" data-v="tilt"><svg aria-hidden="true"><use href="#i-phone"/></svg><b>TILT</b><small>Lean the phone</small></button>` +
      `</div><div class="coach-rules"><span>Change it any time in Settings</span></div>`;
    this.el.classList.remove('hidden', 'out');
    this.el.classList.add('asking');
    this.el.querySelectorAll('.coach-pick button').forEach((b) =>
      b.addEventListener('click', (e) => {
        e.preventDefault();
        if (!this.el.classList.contains('asking')) return;
        this.el.classList.remove('asking');
        onPick(b.dataset.v);
      })
    );
  }

  /** The lights are green: gone after a moment (the player's driving now). */
  leaveSoon(delay = COACH_OUT) {
    if (!this.el || this.el.classList.contains('hidden')) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.hide(true), delay * 1000);
  }

  /** fade: slip away rather than vanish. */
  hide(fade = false) {
    if (!this.el) return;
    clearTimeout(this.timer);
    document.body.classList.remove('coach-steer');
    this.el.classList.remove('asking');
    this.onGone?.();
    if (!fade) {
      this.el.classList.add('hidden');
      return;
    }
    this.el.classList.add('out');
    this.timer = setTimeout(() => this.el.classList.add('hidden'), 400);
  }

  get shown() {
    return !!this.el && !this.el.classList.contains('hidden') && !this.el.classList.contains('out');
  }
}
