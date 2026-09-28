import { CYBER_CITY } from './cyber.js';
import { NH48 } from './nh48.js';
import { MAHIPALPUR } from './mahipalpur.js';

/** Every race track. A race picks one at random (see Game.pickTrack). */
export const TRACKS = [CYBER_CITY, NH48, MAHIPALPUR];

export const trackIndex = (id) => Math.max(0, TRACKS.findIndex((t) => t.id === id));
