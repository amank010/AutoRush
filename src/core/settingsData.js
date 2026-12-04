import { LIVERIES } from '../vehicles/liveries.js';
import { CAMERA_MODES, CAMERA_DEFAULT } from './ChaseCamera.js';

const pick = (value, choices, fallback) => choices.includes(value) ? value : fallback;
const volume = value => Number.isFinite(value) ? Math.max(0, Math.min(10, Math.round(value))) : 8;
/** The music's level in multiplayer, until the player sets one: low, so friends in voice chat come through (30%: the user's call). */
export const MP_MUSIC_DEFAULT = 3;
/**
 * The saved settings' version: 2 since the starter races (progress/starter.js),
 * when lapsPicked / diffPicked came in: the player chose the laps / the
 * rivals in the race setup themselves.
 */
export const SETTINGS_VERSION = 2;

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
    time: pick(params.get('time'), ['morning', 'sunset', 'night'], pick(s.time, ['morning', 'sunset', 'night'], 'sunset')),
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
  };
}

export function renderRatio(value, deviceRatio, cap) {
  const requested = Number(value);
  const limit = value && Number.isFinite(requested) && requested > 0 ? Math.max(0.5, Math.min(3, requested)) : cap;
  return Math.min(deviceRatio || 1, limit);
}
