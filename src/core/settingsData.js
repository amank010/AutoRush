import { LIVERIES } from '../vehicles/liveries.js';
import { CAMERA_MODES, CAMERA_DEFAULT } from './ChaseCamera.js';
import { TALK_LANGS } from '../progress/talkLang.js';
import { EASE_MAX } from '../progress/ease.js';

const pick = (value, choices, fallback) => choices.includes(value) ? value : fallback;
const HOURS = ['morning', 'sunset', 'night'];
const volume = value => Number.isFinite(value) ? Math.max(0, Math.min(10, Math.round(value))) : 8;
/** The music's level in multiplayer, until the player sets one: low, so friends in voice chat come through (30%: the user's call). */
export const MP_MUSIC_DEFAULT = 3;
/**
 * The saved settings' version: 2 since the starter races (progress/starter.js),
 * when lapsPicked / diffPicked came in: the player chose the laps / the
 * rivals in the race setup themselves.
 */
export const SETTINGS_VERSION = 2;
/** Settings → Touch: the ways to drive on a touch screen, and the buttons' opacities. */
export const DRIVES = ['arrows', 'auto', 'tilt'];
export const TOUCH_ALPHAS = [0.25, 0.4, 0.6, 0.8];

/** Saved settings and debug URLs are data, and may come from older builds. */
export function normalizeSettings(raw, params = new URLSearchParams()) {
  const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  // (a save from before the starter races says nothing of who chose: anything but the
  // defaults, the player did)
  const legacy = s.sv !== SETTINGS_VERSION;
  return {
    sv: SETTINGS_VERSION,
    city: typeof s.city === 'string' ? s.city : 'gurugram',
    track: typeof s.track === 'string' ? s.track : undefined,
    livery: Number.isInteger(s.livery) && s.livery >= 0 && s.livery < LIVERIES.length ? s.livery : 0,
    laps: pick(s.laps, [1, 3, 5], 3),
    difficulty: pick(s.difficulty, ['easy', 'normal', 'hard'], 'normal'),
    lapsPicked: s.lapsPicked === true || (legacy && [1, 5].includes(s.laps)),
    diffPicked: s.diffPicked === true || (legacy && ['easy', 'hard'].includes(s.difficulty)),
    // the "FULL ACTION!" banner has been shown (the starter route is over: progress/starter.js)
    fullActionSeen: s.fullActionSeen === true,
    // notches of help for a player who keeps losing on Easy or Normal (progress/ease.js)
    ease: Number.isInteger(s.ease) ? Math.max(0, Math.min(EASE_MAX, s.ease)) : 0,
    time: pick(params.get('time'), HOURS, pick(s.time, HOURS, 'sunset')),
    // the hour picked on a track with one of its own to start with (layout env.firstTime: Yaowarat's
    // night), by track: it leaves the other tracks' hour alone, and theirs leaves it (Game._hour)
    hours: Object.fromEntries(Object.entries(s.hours && typeof s.hours === 'object' ? s.hours : {}).filter(([k, v]) => /^\w{2,24}$/.test(k) && HOURS.includes(v)).slice(0, 40)),
    musicVol: volume(s.musicVol),
    musicVolMp: Number.isFinite(s.musicVolMp) ? volume(s.musicVolMp) : MP_MUSIC_DEFAULT,
    sfxVol: volume(s.sfxVol),
    rumble: pick(s.rumble, [0, 0.5, 1], 1),
    camera: Number.isInteger(s.camera) && s.camera >= 0 && s.camera < CAMERA_MODES.length ? s.camera : CAMERA_DEFAULT,
    // sky reflections (world/envLight.js): true / false once the player picks; null = this
    // device's default (core/deviceTier.js). ?sky=on|off overrides it (testing)
    sky: { on: true, off: false }[params.get('sky')] ?? (typeof s.sky === 'boolean' ? s.sky : null),
    // Settings → Show frame rate (a readout over the race, for testing on a phone)
    fps: s.fps === true,
    // Settings → Motion blur (on unless the player turned it off; ?blur=off for tests)
    blur: { on: true, off: false }[params.get('blur')] ?? s.blur !== false,
    // Settings → High detail (phones and tablets: a computer's city, off unless the player turns it on; ?detail=on for tests)
    hiDetail: { on: true, off: false }[params.get('detail')] ?? s.hiDetail === true,
    // Settings → Touch (ui/touch.css, core/tilt.js): how a touch screen drives. arrows: ◀ ▶ and
    // GAS / BRAKE; auto: ◀ ▶, the auto speeds up by itself; tilt: lean the phone, auto-gas.
    // ?drive= for tests
    drive: pick(params.get('drive'), DRIVES, pick(s.drive, DRIVES, 'arrows')),
    // the first race asked arrows or tilt (phones with a tilt sensor only)
    drivePicked: s.drivePicked === true,
    touchAlpha: pick(s.touchAlpha, TOUCH_ALPHAS, 0.4), // the buttons' opacity until pressed
    touchSize: pick(s.touchSize, ['s', 'm', 'l'], 'm'),
    lefty: s.lefty === true, // the steering on the right, the pedals on the left
    // Settings → Language: what Rani and Ustaad talk in; 'auto': the player's state's
    // (progress/talkLang.js). ?talk= for tests
    talk: pick(params.get('talk'), ['auto', ...TALK_LANGS], pick(s.talk, ['auto', ...TALK_LANGS], 'auto')),
    // Settings → Guide: 'rani' (Rani, and Ustaad on his own lines) or 'ustaad' (Ustaad in
    // every place Rani would be: ui/guide.js, ui/tour.js). ?host= for tests
    host: pick(params.get('host'), ['rani', 'ustaad'], pick(s.host, ['rani', 'ustaad'], 'rani')),
    tiltSens: pick(s.tiltSens, [1, 2, 3], 2), // Low / Mid / High
    tiltZero: Number.isFinite(s.tiltZero) ? Math.max(-60, Math.min(60, s.tiltZero)) : 0, // Calibrate: the level roll, degrees
  };
}

export function renderRatio(value, deviceRatio, cap) {
  const requested = Number(value);
  const limit = value && Number.isFinite(requested) && requested > 0 ? Math.max(0.5, Math.min(3, requested)) : cap;
  return Math.min(deviceRatio || 1, limit);
}
