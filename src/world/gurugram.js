import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { TrackGrid } from './streets.js';
import { Occupancy } from './occupancy.js';
import { mulberry32 } from './textures.js';
import { lapReach } from './bangkokKit.js';
import { gurugramMaterials } from './gurugramMats.js';
import { PLOTS } from './cityPlan.js';
import { TOWERS } from './gurugramTowers.js';
import { SHOPS } from './gurugramShops.js';
import { BLOCKS } from './delhiBlocks.js';
import { plot, ownRooms } from './gurugramKit.js';
import { bigPieces, markBig } from './gurugramBig.js';
import { raiseBack } from './gurugramBack.js';
import { raiseGali } from './gurugramGali.js';
import { raiseMetro } from './delhiMetro.js';
import { leafMaterial } from './gurugramStreet.js';
import { reserveRoads } from './gurugramRoads.js';
import { Crowd } from '../people/Crowd.js';

/**
 * Gurugram (the tracks cyber, nh48 and mahipalpur): Cyber City, MG Road, IFFCO Chowk, NH-48 and
 * Mahipalpur as they are, their surroundings built from the real map (OpenStreetMap), Street
 * View, photographs and a drive of the lap (looked at, never used as textures), December 2026.
 * The laps themselves (their shape, widths, medians and shortcuts) are as they always were.
 * Delhi's five laps are built with the same kit (cityPlan.js), round their landmarks (delhi.js).
 */
export { markBig };
export function buildGurugram(world) {
  const { track } = world;
  // (one lot of builders and one crowd for the buildings, the street's furniture and whoever is about,
  // streetProps' people too: made into meshes once, by dressGurugram. Two of each cost a phone a
  // hundred draw calls. Its chunks are larger: fewer to draw, a little more of each out of sight)
  const cb = new ChunkedBuilder(world.lite ? 320 : 240);
  world.trackGrid ||= new TrackGrid(track);
  {
    const o = world.occ;
    world.buildMask = new Occupancy(o.minX, o.minZ, o.minX + o.w * o.cell, o.minZ + o.h * o.cell, 1);
  }
  world.treeRequests ||= [];
  const ctx = { world, track, geo: track.geo, cb, lite: world.lite, hq: world.hq, rnd: mulberry32(1220), mats: {}, far: lapReach(track), built: [], crowd: new Crowd({ lite: world.lite, seed: 5521 + track.N }) };
  gurugramMaterials(ctx);
  leafMaterial(ctx);
  const quiet = (fn) => (world.solids ? world.solids.quiet(fn) : fn());
  reserveRoads(ctx);
  quiet(() => bigPieces(ctx));
  quiet(() => raiseMetro(ctx));
  raise(ctx);
  quiet(() => raiseGali(ctx));
  quiet(() => bigPieces(ctx, true));
  quiet(() => raiseBack(ctx));
  world.real = ctx;
}

const KINDS = { ...TOWERS, ...SHOPS, ...BLOCKS };
/** The buildings, in the plan's order (what stands by the road first: the rest gives way). */
function raise(ctx) {
  const list = PLOTS[ctx.track.layout.id] || [];
  const run = () => list.forEach(([s, side, kind, o = {}, how = {}], k) => {
    const T = KINDS[kind];
    if (!T) return;
    const { build, court, crowd, ...spec } = T;
    const st = plot(ctx, { ...spec, ...o, s, side, seed: k + 3, name: kind });
    if (!st) return;
    Object.assign(st, { kind, court, crowd });
    ctx.built.push(st);
    build(st, how);
    ownRooms(st);
  });
  if (ctx.world.solids) ctx.world.solids.quiet(run);
  else run();
}
