import { LIVERIES } from '../vehicles/liveries.js';
import { CAMERA_MODES, CAMERA_DEFAULT } from './ChaseCamera.js';

const pick = (value, choices, fallback) => choices.includes(value) ? value : fallback;
const volume = value => Number.isFinite(value) ? Math.max(0, Math.min(10, Math.round(value))) : 8;
/** The music's level in multiplayer, until the player sets one: low, so friends in voice chat come through (30%: the user's call). */
export const MP_MUSIC_DEFAULT = 3;

/** Saved settings and debug URLs are data, and may come from older builds. */
export function normalizeSettings(raw, params = new URLSearchParams()) {
  const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    city: typeof s.city === 'string' ? s.city : 'gurugram',
    track: typeof s.track === 'string' ? s.track : undefined,
    livery: Number.isInteger(s.livery) && s.livery >= 0 && s.livery < LIVERIES.length ? s.livery : 0,
    laps: pick(s.laps, [1, 3, 5], 3),
    difficulty: pick(s.difficulty, ['easy', 'normal', 'hard'], 'normal'),
    time: pick(params.get('time'), ['morning', 'sunset', 'night'], pick(s.time, ['morning', 'sunset', 'night'], 'sunset')),
    musicVol: volume(s.musicVol),
    musicVolMp: Number.isFinite(s.musicVolMp) ? volume(s.musicVolMp) : MP_MUSIC_DEFAULT,
    sfxVol: volume(s.sfxVol),
    rumble: pick(s.rumble, [0, 0.5, 1], 1),
    camera: Number.isInteger(s.camera) && s.camera >= 0 && s.camera < CAMERA_MODES.length ? s.camera : CAMERA_DEFAULT,
  };
}

export function renderRatio(value, deviceRatio, cap) {
  const requested = Number(value);
  const limit = value && Number.isFinite(requested) && requested > 0 ? Math.max(0.5, Math.min(3, requested)) : cap;
  return Math.min(deviceRatio || 1, limit);
}
