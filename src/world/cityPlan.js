import * as G from './gurugramPlan.js';
import * as D from './delhiPlan.js';
import { BEHIND as GB } from './gurugramMap.js';
import { BEHIND as DB } from './delhiMap.js';

/**
 * What stands along each lap that is built from the real map with the street kit (gurugram*.js):
 * Gurugram's three (gurugramPlan.js) and Delhi's five (delhiPlan.js), by the track's id. How each
 * list is written is said there, beside it.
 */
const both = (k) => ({ ...G[k], ...D[k] });
export const PLOTS = both('PLOTS');
export const STREETS = both('STREETS');
export const THINGS = both('THINGS');
export const SIGNS = both('SIGNS');
export const SHELTERS = both('SHELTERS');
export const PAINT = both('PAINT');
export const WIRES = both('WIRES');
export const ROADS = both('ROADS');
export const BIG = both('BIG');
/** The town behind the front rows (gurugramMap.js, delhiMap.js). */
export const BEHIND = { ...GB, ...DB };
/** Is this lap one of them? */
export const planned = (layout) => !!STREETS[layout?.id];
