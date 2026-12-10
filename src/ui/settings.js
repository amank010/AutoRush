import { VOL_STEPS } from '../core/audio.js';
import { fitPanel } from './fit.js';
import { TALK_LANGS, LANG_NAMES } from '../progress/talkLang.js';
import { guideName } from './guideLines.js';

const $ = (id) => document.getElementById(id);
const TABS = ['keys', 'pad', 'touch'];
// Settings → Touch: one line on each way to drive
const DRIVE_NOTE = {
  arrows: '◀ ▶ steer. GAS and BRAKE on the right.',
  auto: 'It speeds up by itself. DRIFT with no steering brakes.',
  tilt: 'Lean the phone to steer; it speeds up by itself. Hold it your way, then Calibrate.',
};
// phones (either way up): one page at a time, the sound and the camera the first of them (styles.css has the same query)
const PAGED = '(max-width: 760px), (max-height: 520px)';

/**
 * The settings screen (home screen gear, and the pause menu): music and
 * effects volume, and how to drive with a keyboard, a controller or a
 * touchscreen. It opens on the tab for whatever the player is using.
 */
export class SettingsUI {
  /**
   * audio: the AudioEngine. pads: Input's Gamepads. haptics: the rumble.
   * camera: the ChaseCamera (its mode is the view chosen).
   * onVolume(kind, step) / onRumble(scale) / onCamera(mode) / onEnv(on): a
   * setting changed (to be saved). env(): the sky reflections' state
   * ({ on, device: core/deviceTier.js's verdict, here: whether this city has them yet, phone }).
   * detail(): a phone's or a tablet's High detail ({ on, available: only there }); onDetail(on).
   * touch(): Settings → Touch ({ drive, alpha, size, lefty, sens, tilt: the sensor's state });
   * onTouch(patch): one of them changed; askTilt(): a tap on Tilt (iPhones: permission first);
   * onCalibrate(): the way the phone is held now is level.
   */
  constructor({ audio, pads, haptics, camera, onVolume, onRumble, onCamera, env, onEnv, fps, onFps, blur, onBlur, detail, onDetail, touch, onTouch, askTilt, onCalibrate, reminders, talk, onTalk, host, onHost }) {
    this.host = host; // () => 'rani' | 'ustaad'; onHost(v): Settings → Guide
    this.onHost = onHost;
    this.talk = talk; // () => { setting: 'auto' | a language, lang: what that comes to }; onTalk(setting)
    this.onTalk = onTalk;
    this.reminders = reminders; // (app/reminders.js: the Android app's, or none)
    this.audio = audio;
    this.pads = pads;
    this.haptics = haptics;
    this.camera = camera;
    this.onVolume = onVolume;
    this.onRumble = onRumble;
    this.onCamera = onCamera;
    this.env = env;
    this.onEnv = onEnv;
    this.fps = fps; // () => whether the frame rate is shown; onFps(on)
    this.onFps = onFps;
    this.blur = blur; // () => whether motion blur is on; onBlur(on)
    this.onBlur = onBlur;
    this.detail = detail;
    this.onDetail = onDetail;
    this.touch = touch;
    this.onTouch = onTouch;
    this.root = $('settings');
    this.returnFocus = null;
    this.tab = 'keys'; // the controls shown: a page of their own on phones, else beside the sound and the camera
    this.general = true; // phones: on the sound and camera page
    this.paged = matchMedia(PAGED);
    this.paged.addEventListener?.('change', () => this._tabs()); // (a phone turned, a window resized)

    for (const row of this.root.querySelectorAll('.vol')) {
      const kind = row.dataset.vol;
      const bar = row.querySelector('.vol-bar');
      for (let i = 0; i < VOL_STEPS; i++) {
        const seg = document.createElement('i');
        seg.style.setProperty('--k', i); // rises like a volume staircase
        bar.append(seg);
      }
      row.querySelectorAll('.vol-btn').forEach((b) =>
        b.addEventListener('click', () => this._setVolume(kind, this.audio.volume[kind] + +b.dataset.delta))
      );
      // tap or click along the bar to jump to a level
      bar.addEventListener('pointerdown', (e) => {
        const r = bar.getBoundingClientRect();
        this._setVolume(kind, Math.ceil(((e.clientX - r.left) / r.width) * VOL_STEPS));
      });
    }
    this.root.querySelectorAll('.set-tabs button').forEach((b) => b.addEventListener('click', () => this.showTab(b.dataset.tab)));
    $('rumbleSeg').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.haptics.scale = +b.dataset.v;
      if (!this.haptics.scale) this.haptics.stop();
      this.haptics.pulse(0.6, 0.8, 260); // feel the new strength (nothing at Off)
      this.onRumble?.(this.haptics.scale);
      this.refresh();
    });
    $('camSeg').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.audio.click();
      this.onCamera?.(+b.dataset.v);
      this.refresh();
    });
    if (this.reminders?.available) {
      $('remindOpt')?.classList.remove('hidden');
      $('remindNote')?.classList.remove('hidden');
      $('remindSeg')?.addEventListener('click', async (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        this.audio.click();
        await this.reminders.set(b.dataset.v === '1');
        this.refresh();
      });
    }
    // Guide: Rani (and Ustaad on his own lines), or Ustaad in every place
    $('hostSeg')?.querySelectorAll('button').forEach((b) =>
      b.addEventListener('click', () => {
        if (!this.host) return;
        this.audio.click();
        this.onHost?.(b.dataset.v);
        this.refresh();
      }),
    );
    // Language: ‹ › step through Auto and the languages (progress/talkLang.js)
    $('talkSeg')?.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !this.talk) return;
      this.audio.click();
      const all = ['auto', ...TALK_LANGS];
      const at = Math.max(0, all.indexOf(this.talk().setting));
      this.onTalk?.(all[(at + +b.dataset.d + all.length) % all.length]);
      this.refresh();
    });
    $('fpsSeg')?.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.audio.click();
      this.onFps?.(b.dataset.v === '1');
      this.refresh();
    });
    $('blurSeg')?.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.audio.click();
      this.onBlur?.(b.dataset.v === '1');
      this.refresh();
    });
    $('envSeg').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.audio.click();
      this.onEnv?.(b.dataset.v === '1');
      this.refresh();
    });
    $('detailSeg')?.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.audio.click();
      this.onDetail?.(b.dataset.v === '1');
      this.refresh();
    });
    // Settings → Touch: each row a seg of choices
    const touchSeg = (id, key, read) => $(id)?.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.audio.click();
      const v = read(b.dataset.v);
      if (key === 'drive' && v === 'tilt') askTilt?.().then(() => this.refresh());
      this.onTouch?.({ [key]: v });
      this.refresh();
    });
    touchSeg('driveSeg', 'drive', (v) => v);
    touchSeg('tiltSeg', 'tiltSens', Number);
    touchSeg('tsizeSeg', 'touchSize', (v) => v);
    touchSeg('talphaSeg', 'touchAlpha', Number);
    touchSeg('leftySeg', 'lefty', (v) => v === '1');
    $('tiltCal')?.addEventListener('click', (e) => {
      this.audio.click();
      onCalibrate?.();
      const b = e.currentTarget;
      b.textContent = 'Level ✓';
      clearTimeout(this._calT);
      this._calT = setTimeout(() => { b.textContent = 'Calibrate'; }, 1400);
    });
    $('setDone').addEventListener('click', () => this.close());
    // clicking the dimmed backdrop closes it too
    this.root.addEventListener('pointerdown', (e) => e.target === this.root && this.close());
    this.root.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        this.close();
      } else if (e.key === 'Tab') {
        const buttons = [...this.root.querySelectorAll('button:not(:disabled)')].filter(b => b.checkVisibility());
        const first = buttons[0];
        const last = buttons.at(-1);
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    });
  }

  get isOpen() {
    return !this.root.classList.contains('hidden');
  }

  open(opener = document.activeElement) {
    if (this.isOpen) return;
    this.returnFocus = opener;
    this.background = [...document.querySelectorAll('body > .screen, body > #hud, body > #chat, body > #chatScrim')].filter(el => el !== this.root);
    this.previousInert = this.background.map(el => el.inert);
    this.background.forEach(el => { el.inert = true; });
    this.root.classList.remove('hidden');
    const touch = document.body.classList.contains('touch');
    this.showTab(this.pads.count ? 'pad' : touch ? 'touch' : 'keys');
    this.showTab('general'); // (phones open on the sound; elsewhere it's beside the controls)
    this.refresh();
    this.root.querySelector('button')?.focus({ preventScroll: true });
  }

  close() {
    if (!this.isOpen) return;
    this.root.classList.add('hidden');
    this.background?.forEach((el, i) => { el.inert = this.previousInert[i]; });
    // back to where the controller (or keyboard) was
    if (this.returnFocus?.isConnected) this.returnFocus.focus({ preventScroll: true });
    this.returnFocus = null;
  }

  /** tab: 'keys' | 'pad' | 'touch', or 'general' (phones: the sound and the camera). */
  showTab(tab) {
    this.general = tab === 'general';
    if (!this.general) this.tab = tab;
    this._tabs();
  }

  _tabs() {
    if (this.tab === 'pad') this.padStatus(); // (its words first: they're part of the page's height)
    const on = this.paged.matches && this.general ? 'general' : this.tab;
    this.root.dataset.page = on === 'general' ? 'general' : 'controls';
    this.root.querySelectorAll('.set-tabs button').forEach((b) => {
      b.classList.toggle('on', b.dataset.tab === on);
      b.setAttribute('aria-selected', String(b.dataset.tab === on));
    });
    this.root.querySelectorAll('.set-tab').forEach((t) => t.classList.toggle('hidden', t.dataset.tab !== this.tab));
    if (this.isOpen) fitPanel(this.root.querySelector('.set-panel')); // (before it's painted: no jump as the page changes)
  }

  /** LB / RB: the tab to the left or right. */
  cycleTab(dir) {
    const tabs = this.paged.matches ? ['general', ...TABS] : TABS;
    const at = tabs.indexOf(this.paged.matches && this.general ? 'general' : this.tab);
    this.showTab(tabs[(at + dir + tabs.length) % tabs.length]);
  }

  /** Whether a controller is connected, on the Controller tab. */
  padStatus() {
    const el = $('padStatus');
    if (!el) return;
    const n = this.pads.count;
    el.classList.toggle('on', n > 0);
    const name = this.pads.name.replace(/\s*\(.*$/, '') || 'controller';
    el.textContent = !this.pads.supported
      ? 'This browser can’t use controllers.'
      : !n
        ? 'No controller yet: connect one and press any button.'
        : this.haptics.supported
          ? `Connected: ${name} · vibration ready`
          : `Connected: ${name} · this browser can’t make it vibrate (Chrome and Edge can)`;
  }

  refresh() {
    $('rumbleSeg').querySelectorAll('button').forEach((b) => {
      const on = +b.dataset.v === this.haptics.scale;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    $('camSeg').querySelectorAll('button').forEach((b) => {
      const on = +b.dataset.v === this.camera?.mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    $('remindSeg')?.querySelectorAll('button').forEach((b) => {
      const on = (b.dataset.v === '1') === !!this.reminders?.on;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    const host = this.host?.() || 'rani';
    $('hostSeg')?.querySelectorAll('button').forEach((b) => {
      const on = b.dataset.v === host;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    const talk = this.talk?.();
    // (Ustaad's button by his name in the guides' language: Raka in Bahasa, guideLines.js)
    const his = $('hostSeg')?.querySelector('[data-v="ustaad"]');
    if (his && talk) his.textContent = guideName('ustaad', talk.lang);
    if (talk && $('talkName')) $('talkName').textContent = talk.setting === 'auto' ? `Auto · ${LANG_NAMES[talk.lang]}` : LANG_NAMES[talk.setting];
    const fps = this.fps?.();
    $('fpsSeg')?.querySelectorAll('button').forEach((b) => {
      const on = (b.dataset.v === '1') === !!fps;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    const blur = this.blur?.();
    $('blurSeg')?.querySelectorAll('button').forEach((b) => {
      const on = (b.dataset.v === '1') === (blur !== false);
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    const env = this.env?.();
    if (env) {
      for (const el of this.root.querySelectorAll('.env-opt, #envNote')) el.classList.toggle('hidden', env.available === false);
      $('envSeg').querySelectorAll('button').forEach((b) => {
        const on = (b.dataset.v === '1') === env.on;
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', String(on));
      });
      const d = env.device;
      const known = d.tier === 'unknown' ? 'This device doesn’t say its graphics chip: off to start with.' : `This device${d.gpu ? ` (${d.gpu})` : ''}: ${d.tier === 'high' ? 'on' : 'off'} to start with.`;
      // (phones and tablets: off to start with, whatever the chip, so nothing extra loads unless it's asked
      // for; one short line, with High detail's row under it the panel has no room for more)
      $('envNote').textContent = env.phone
        ? 'Real-sky light and reflections; a small download.'
        : `Real-sky light and reflections.${env.here || !env.on ? '' : ' Not in this city yet.'} ${known}`;
    }
    const t = this.touch?.();
    if (t) {
      const mark = (id, v) => $(id)?.querySelectorAll('button').forEach((b) => {
        const on = b.dataset.v === String(v);
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', String(on));
      });
      const tilt = t.tilt !== 'no';
      $('driveSeg')?.querySelector('[data-v="tilt"]')?.classList.toggle('hidden', !tilt);
      const drive = t.drive === 'tilt' && !tilt ? 'auto' : t.drive;
      mark('driveSeg', drive);
      mark('tiltSeg', t.sens);
      mark('tsizeSeg', t.size);
      mark('talphaSeg', t.alpha);
      mark('leftySeg', t.lefty ? 1 : 0);
      this.root.querySelector('.tilt-opt')?.classList.toggle('hidden', drive !== 'tilt');
      const note = $('driveNote');
      if (note) note.textContent = DRIVE_NOTE[drive] || '';
    }
    const detail = this.detail?.();
    for (const el of this.root.querySelectorAll('.detail-opt, #detailNote')) el.classList.toggle('hidden', !detail?.available);
    $('detailSeg')?.querySelectorAll('button').forEach((b) => {
      const on = (b.dataset.v === '1') === !!detail?.on;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    for (const row of this.root.querySelectorAll('.vol')) {
      const step = this.audio.volume[row.dataset.vol];
      row.querySelectorAll('.vol-bar i').forEach((seg, i) => seg.classList.toggle('on', i < step));
      const muted = this.audio.muted;
      row.querySelector('.vol-num').textContent = muted ? 'MUTED' : `${step * 10}%`;
      row.classList.toggle('muted', muted);
      // dimmed, not disabled: a disabled button would drop the controller's focus
      row.querySelector('[data-delta="-1"]').classList.toggle('dim', step <= 0);
      row.querySelector('[data-delta="1"]').classList.toggle('dim', step >= VOL_STEPS);
    }
  }

  _setVolume(kind, step) {
    const a = this.audio;
    a.init();
    a.setVolume(kind, step);
    if (a.muted && a.volume[kind] > 0) a.setMuted(false); // turning it up means "I want sound"
    if (kind === 'sfx') a.click(); // hear the new level
    this.onVolume?.(kind, a.volume[kind]);
    this.refresh();
  }
}
