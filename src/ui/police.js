const $ = (id) => document.getElementById(id);
const HEAT_WORD = { 2: 'THEY DRIFT NOW', 3: 'BACKUP COMING', 4: 'ALL UNITS', 5: 'EVERYTHING THEY HAVE' };
const LABEL = { warn: 'HEAT RISING', pursuit: 'PURSUIT', evade: 'EVADING', bust: 'BUSTED' };

/**
 * The siren pill at the top of the race HUD (race/Police.js drives it):
 * the light bar flashing either side of POLICE, the heat level as lamps,
 * and under them what is going on: PURSUIT; EVADING, a blue bar filling up
 * to the escape; BUSTED, a red one filling up to the arrest; or, before any
 * chase, the heat a player's driving has built up (HEAT RISING). While a
 * chase is on the body gets `chase` (the screen's edges pulse red and blue)
 * and `busting` while the arrest bar fills; `pol-up` while the pill shows at
 * all (banners drop below it).
 */
export class PoliceHUD {
  constructor(hud) {
    this.hud = hud; // (its centre pop and toast)
    this.el = { root: $('police'), word: $('polWord'), heat: $('polHeat'), state: $('polState'), fill: $('polFill'), time: $('polTime') };
    this.last = {};
  }

  /**
   * Per frame. state: null (hidden) | 'warn' | 'pursuit' | 'evade' | 'bust';
   * level / max: heat lamps lit / shown; fill: 0..1 of the bar; left: s to go.
   */
  set(state, level = 0, max = 0, fill = 0, left = 0) {
    const el = this.el;
    const last = this.last;
    if (state !== last.state) {
      last.state = state;
      el.root.className = state ? `police ${state}${state === 'warn' ? '' : ' on'}` : 'police hidden';
      document.body.classList.toggle('pol-up', !!state); // (banners make way)
      document.body.classList.toggle('chase', !!state && state !== 'warn');
      document.body.classList.toggle('busting', state === 'bust');
      el.word.textContent = state === 'warn' ? 'HEAT' : 'POLICE';
      el.state.textContent = LABEL[state] || '';
      this.hud.restack?.(); // (what sits under the pill makes room for it)
    }
    if (!state) return;
    if (level !== last.level || max !== last.max) {
      last.level = level;
      last.max = max;
      el.heat.innerHTML = Array.from({ length: max }, (_, k) => `<i class="${k < level ? 'on' : ''}"></i>`).join('');
    }
    const f = Math.round(Math.min(1, Math.max(0, fill)) * 100);
    if (f !== last.fill) {
      last.fill = f;
      el.fill.style.width = `${f}%`;
    }
    const t = state === 'evade' || state === 'bust' ? Math.max(0, left).toFixed(1) : '';
    if (t !== last.time) {
      last.time = t;
      el.time.textContent = t;
    }
  }

  /** A chase starts (why: what the toast already said, if anything). */
  start(level, why) {
    if (!why) this.hud.toast('POLICE CHASE!', 'cop');
    this.set('pursuit', level, this.last.max || level);
    this._bump();
  }

  levelUp(level) {
    this.hud.toast(`HEAT ${level}!${HEAT_WORD[level] ? ` ${HEAT_WORD[level]}` : ''}`, 'cop');
    this.last.level = -1; // (relit next frame)
    this._bump();
  }

  /**
   * Got away: a call-out the size of the others (the user, 2026-12-06: the big centre pop covered
   * the road), with the points it paid (the points ticker counts them without a chip of its own).
   */
  escaped(points = 0) {
    this.hud.toast(points > 0 ? `ESCAPED! +${points.toLocaleString('en-IN')}` : 'ESCAPED!', 'cop escaped');
  }

  busted() {
    this.hud.countdown('BUSTED!', false, 'busted');
  }

  end() {
    this.set(null);
  }

  _bump() {
    const r = this.el.root;
    r.classList.remove('bump');
    void r.offsetWidth;
    r.classList.add('bump');
  }
}
