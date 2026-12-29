import * as THREE from 'three';
import { packGeometry } from '../core/packGeometry.js';
import { ON_TOP, createMaterials, RAMP_SOFT, WORLD_FX, setWorldLight, setWallDetail, paintWorld } from './materials.js';
import { roadTexture, curbTexture, laneCount } from './textures.js';
import { LAMPS, VEHICLES } from './roadLight.js';
import { Occupancy } from './occupancy.js';
import { Sky } from './sky.js';
import { PRESETS, RAIN, SNOW } from './palette.js';
import { Rain } from '../fx/Rain.js';
import { Snow } from '../fx/Snow.js';
import { AirDust } from '../fx/AirDust.js';
import { Lightning } from '../fx/Lightning.js';
import { RainCover } from '../fx/RainCover.js';
import { registerMetal, METAL_SPLIT } from '../core/GeoBuilder.js';
import { SignAtlas, registerSigns } from './signs.js';
import { buildRoad, setCross } from '../track/roadMesh.js';
import { buildPropsPhase1, buildPropsPhase2 } from './props.js';
import { buildMetro } from './metro.js';
import { buildTemples } from './temples.js';
import { buildBuildings } from './buildings.js';
import { buildLandmarks } from './landmarks.js';
import { buildDelhi } from './delhi.js';
import { buildMumbai, landFor } from './mumbai.js';
import { buildBengaluru, loadKannada } from './bengaluru.js';
import { buildParkStreet } from './parkStreet.js';
import { buildYaowarat } from './bangkok.js';
import { buildGurugram, markBig } from './gurugram.js';
import { dressGurugram } from './gurugramStreet.js';
import { FlagSet } from './flags.js';
import { buildVegetation } from './vegetation.js';
import { buildGrassTufts } from './grassTufts.js';
import { buildLeafLitter, leafWake } from './leafLitter.js';
import { CityAmbient } from './cityAmbient.js';
import { buildHighway } from './highway.js';
import { buildStreets } from './streets.js';
import { findJunctions, buildJunctions } from './junctions.js';
import { buildDiwali, registerDiwaliSigns } from './diwali.js';
import { buildShortcuts } from './shortcuts.js';
import { loadGeo } from '../track/geoData.js';
import { loadDem } from '../track/demData.js';
import { buildManali } from './manali.js';
import { buildDoomCity, ashGround } from './doomCity.js';
import { buildSkyCity, skyGround } from './skyCity.js';
import { buildRiftWorld, riftGround } from './riftWorld.js';
import { loadHqAssets, loadSnowSurfaces, loadEventSurfaces } from './hqAssets.js';
import { cutVoids } from './voids.js';
import { hdriFor, useHdri, hdriState } from './hdri.js';
import { lookFor, presetFor } from './looks.js';
import { buildHqDressing } from './hqDressing.js';
import { setCrowdStyle } from '../people/Crowd.js';
import { isIndonesia, isThailand } from '../track/cities.js';
import { staleFile } from '../core/updates.js';
import { Clearance } from './clearance.js';
import { Solids } from './solids.js';
import { buildCorridor, clearMedianEnds } from './corridor.js';
import { buildStreetProps, buildBollards, buildFunnels } from './streetProps.js';
import { planned } from './cityPlan.js';
import { loadSight } from './sight.js';
import { setAutoSelfLight, setAutoWipers, setAutoLamps, setAutoSnow, setVehicleLook } from '../vehicles/autoModel.js';

// (the bore's lamps: what lights an auto in the tunnel)
/**
 * What a built world keeps on the World (buildParked, unpark): its track and content, its solids,
 * its grids, and whatever its builders noted on it. PARK_EMPTY: what each starts as with no world,
 * and with every new one (buildTrack): a builder that notes something new adds it here, or the next
 * city finds it there.
 */
const PARK_KEYS = [
  'track', 'trackGrid', 'boreDepth', 'boreHides', 'groundAt', 'carvedAt', 'terrain', '_deepInBore', 'occ', 'clear',
  'animated', 'treeRequests', 'diyas', 'landmarks', 'brandPlacements', 'metroPath', 'glowMaterials', 'chevronMat',
  'people', 'crowds', 'groves', 'crowdCount', 'heroPlaced', 'civicPlaced', 'signals', 'fronts', 'noPier', 'highwayY',
  'highwayFrame', 'env', 'fireSpots', 'doomClock', 'riftThrone', 'riftCalm', 'flags', 'stationBoxes', 'stationNames', 'metroGates', 'courts',
  'gatherings', 'content', 'solids', 'statics', 'sight', 'buildMask', 'turnBoards', 'treeCount', 'shelters', 'seaFront', 'piers',
  'manaliTrees', 'lampSpots', 'hqCounts', 'festivalStats', 'cpPumps', 'bayBoards', 'windowMats', 'pavedY', 'paintRoad',
  'leafTrees', 'leafCount', 'kolFronts', 'kolStreetTrees', 'kolStartTree', 'real', 'laidStreets', 'sellers', 'waters', 'mapWaters',
];
const PARK_EMPTY = { animated: () => [], statics: () => [], people: () => [], crowds: () => [], groves: () => [], _deepInBore: () => false };
const parkEmpty = (k) => (PARK_EMPTY[k] ? PARK_EMPTY[k]() : null);
/**
 * WORLD_FX values a parked world's captured look leaves as they are (World.lookOf): the player's
 * settings and the weather now (sky lighting, the panorama: lookOf sets that world's own), and
 * what a city's own textures are (set from its own sky and shade map instead).
 */
const LOOK_KEEP = new Set(['uEnv', 'uWet', 'uSnow', 'uRoadSnow', 'uEnvHdri', 'uEnvHdriOn', 'uEnvHdriK', 'uEnvHdriRot', 'uSkyTex', 'uEnvIrr', 'uEnvMean', 'uCityAO', 'uCityBox', 'uCrackTex']);

const TUNNEL_LAMPS = new THREE.Color('#fff1d8');
const TUNNEL_FLOOR = new THREE.Color('#5a5650');

// (Bandung's city: optional, a checkout may leave Indonesia's files out: layouts/index.js)
const buildBandung = Object.values(import.meta.glob('./bandung.js', { eager: true }))[0]?.buildBandung || (() => null);

const tick = () => new Promise((r) => requestAnimationFrame(() => r()));
/** FogExp2 has covered 99.6% of a surface at this many 1/density of view depth. */
const FOG_HIDDEN = Math.sqrt(-Math.log(0.004));
/** Shadow casters stay drawn out to here at least: a tower's evening shadow is long. */
const SHADOW_REACH = 450;
const SHADE_ONLY = 2; // the layer of what isn't seen but throws a shadow that is: only the shadow map's camera has it (World's constructor)
const SEND = 40000; // corners a frame, of the buffers sent ahead (sendAhead)
const SEND_TEXELS = 512 * 512; // … and of its pictures, after them
/** Draws a geometry nowhere, so that it is on the graphics card. */
const PICTURES = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'lightMap'];
const sendRig = () => ({ scene: new THREE.Scene(), cam: new THREE.Camera(), rt: new THREE.WebGLRenderTarget(1, 1), mat: new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }) });

/**
 * Owns everything static in the city plus the lighting rig. Shared pieces
 * (materials, sky, lights, sign atlas, ground) are built once by init();
 * the track-specific city goes into its own group via buildTrack(), which
 * disposes the previous track's city first, so races can switch tracks.
 */
export class World {
  /** lite: phones and tablets (smaller shadow map, trees go low-poly sooner). */
  constructor(scene, { lite = false, renderer = null, festival = null } = {}) {
    this.scene = scene;
    this.lite = lite;
    // (a phone's or a tablet's choices, Game: High detail builds the city as a computer's; Sky lighting fetches the panorama)
    this.hiDetail = false;
    this.builtDetail = false;
    this.envOn = false;
    this.festival = festival; // (core/festival.js)
    this.renderer = renderer;
    this.lodNear = lite ? 70 : 120; // metres: trees further away than this are drawn low-poly
    this.statics = []; // static meshes the fog can hide (see _cullFogged)
    this.sight = null; // what of them shows from where on the lap (world/sight.js; ?sight=off: not asked)
    this.sightOn = true;
    const sm = this.renderer?.shadowMap;
    if (sm && !sm.shadeOnly) {
      const render = sm.render;
      sm.shadeOnly = true;
      sm.render = (lights, scene, camera) => {
        camera.layers.mask |= SHADE_ONLY;
        render.call(sm, lights, scene, camera);
        camera.layers.mask &= ~SHADE_ONLY;
      };
    }
    this.cell = -1; // (where the camera is on it: _cullFogged)
    this.track = null;
    this.animated = []; // track objects with update(dt, t, camera)
    this.time = 0;
    this.raining = false;
    this.lightning = 0; // the lightning's flash (0..~1.3), read by the game for PostFX
    this.onThunder = null; // (delaySeconds, strength, { slow, pan, far }) => void
    this.lightningTimer = 6;
    this.content = null;
  }

  /** Shared resources, built once per page load. */
  async init(onProgress = () => {}) {
    const steps = [
      ['Painting textures', () => {
        this.mats = createMaterials({ lite: this.lite });
        registerMetal(this.mats.plain, this.mats.metal); // (the builders' bars and posts: GeoBuilder)
      }],
      ['Lighting the sky', () => this._buildSkyAndLights()],
      ['Printing signboards', () => this._buildSigns()],
      ['Laying the ground', () => this._buildGround()],
    ];
    await this._run(steps, onProgress);
    // materials that outlive a track (never disposed with a city)
    this.shared = new Set();
    for (const m of [...Object.values(this.mats), ...Object.values(this.signMats)]) if (m?.isMaterial) this.shared.add(m);
  }

  /**
   * Each building material its real surface (shown only where the look turns
   * WORLD_FX.uDetail on: every city's high-quality build, world/looks.js):
   * colonial fronts plaster over brick, the Deco ones smooth render, offices
   * and shops board-marked concrete, the glass fronts' frames concrete slabs,
   * stucco a weathered render, Delhi's sandstone and the Fort's Gothic stone a
   * worn render's pores and stains, brick its own; the trims a layered
   * concrete on a Bandung-only copy of the plain material. Everywhere else the
   * plain material (the flyovers, the metro's piers and viaducts, walls, posts)
   * takes a weathered concrete's stains, lightly; Bandung keeps its props plain.
   */
  _wallSurfaces(lib, city) {
    const m = this.mats;
    const w = lib.walls;
    // (2026-12-05, the user: rough concrete on the buildings, plainer than before)
    setWallDetail(m.colonial, w.plaster_brick_pattern, 0.95);
    setWallDetail(m.deco, w.concrete_wall_001, 0.95);
    setWallDetail(m.concrete, w.concrete_wall_004, 1);
    setWallDetail(m.shop, w.concrete_wall_004, 0.85);
    setWallDetail(m.glass, w.concrete_slab_wall_02, 0.8);
    setWallDetail(m.stucco, w.concrete_wall_007, 1);
    setWallDetail(m.sandstone, w.concrete_wall_007, 0.85);
    setWallDetail(m.gothic, w.concrete_wall_007, 0.9);
    setWallDetail(m.brick, w.concrete_layers_02, 0.55);
    // (the flyovers, piers, viaducts, dividers and walls: a rough weathered concrete)
    setWallDetail(m.plain, w.concrete_wall_007, city === 'bandung' ? 0 : 0.72, { tile: 2 });
    // (the posts, rails, poles and bars: painted steel, worn and spotted with rust, the sheet's
    // corrugations all but flat: a pole wants its wear, not its ribs)
    setWallDetail(m.metal, w.corrugated_iron_03, 0.62, { tile: 1.4, relief: 0.35 });
    m.hqPlain ||= paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true }), { paint: 1.1, grime: 1 });
    setWallDetail(m.hqPlain, w.concrete_layers_02, 0.65);
  }

  /**
   * And its ground, mapped by world position: the footpaths by their paving
   * (env.paver): granite slabs as brick pavers, Delhi's sandstone as square-cut
   * slabs, the interlock as chequered tiles, each the painted paving's colour;
   * concrete slabs on Bandung's forecourts (their own material: bandung.js),
   * real asphalt's grain and seams over the road's own (its lines and patches
   * kept), a concrete's grain on the kerbs. The painted pattern is evened out
   * under the real one (flat). Bandung's yard beyond: bandung.js urbanGround.
   */
  _groundSurfaces(lib, paver = 'interlock', smooth = false) {
    const m = this.mats;
    const w = lib.walls;
    if (paver === 'sandstone') setWallDetail(m.paver, w.concrete_tiles_02, 0.7, { tile: 2.2, flat: true });
    else if (paver === 'interlock') setWallDetail(m.paver, w.checkered_pavement_tiles, 0.6, { tile: 1.4, flat: true });
    // (Yaowarat's pressed red tiles: its own pattern kept, a concrete's grain and wear over it)
    else if (paver === 'yaowarat') setWallDetail(m.paver, w.concrete_wall_004, 0.55, { tile: 1.6, relief: 1.2 });
    else setWallDetail(m.paver, w.pavement_03, 0.62, { tile: 1.6, flat: true });
    m.hqCourt ||= paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, map: m.paver.map, vertexColors: m.paver.vertexColors }), { paint: 0.45, grime: 0.3, road: true });
    m.hqCourt.map = m.paver.map;
    setWallDetail(m.hqCourt, w.concrete_tiles_02, 0.7, { tile: 2.2, flat: true });
    // (asphalt photographed with its cracks; a main road kept up, env.road 'smooth', has only the grain)
    for (const r of [m.road, m.roadOld]) setWallDetail(r, smooth ? w.concrete_floor_damaged_01 : w.asphalt_02, smooth ? 0.24 : 0.55, { tile: smooth ? 4.3 : 3 });
    // (the kerbs and the dividers: their concrete through the paint)
    setWallDetail(m.curb, w.concrete_wall_004, 0.75, { tile: 1.2 });
  }

  /**
   * Manali's snow (the user's snow pack, Poly Haven, 2026-12-05): fresh snow's
   * surface (its crust, wind ripples and footprints) on the mountains' ground and
   * on everything built of snow (the banks the ploughs left, the caps on walls,
   * roofs and posts), mapped by world position as the walls' concrete is.
   */
  async _snowSurfaces() {
    const snow = await loadSnowSurfaces(this.renderer);
    if (!snow || !this.content) return;
    const seen = new Set();
    this.content.traverse((o) => {
      if (!o.isMesh) return;
      for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
        if (seen.has(mat)) continue;
        seen.add(mat);
        if (mat.userData.terrain) setWallDetail(mat, snow.snow_01, 0.6, { tile: 3, relief: 1.4 });
        else if (mat.userData.snow) setWallDetail(mat, snow.snow_01, 0.85, { tile: 2.2, relief: 1.8 });
      }
    });
  }

  /**
   * Doom City's surfaces (the user's event pack, 2026-12-11): the road's
   * asphalt cracked into plates, grey setts on the pavements, the ruins'
   * concrete cracked as the road is. (Every other track's build puts the
   * usual ones back: _groundSurfaces.)
   */
  async _eventSurfaces() {
    const ev = await loadEventSurfaces(this.renderer);
    if (ev) this.eventSurf = ev;
    if (!ev || !this.content || !(this.env?.doom || this.env?.rift)) return;
    this._eventSurfacesNow(ev);
  }

  /** The event's surfaces, loaded (ev), on this world's road, pavements and ruins. */
  _eventSurfacesNow(ev) {
    this._eventRoad(ev, this.env);
    const seen = new Set();
    this.content.traverse((o) => {
      if (!o.isMesh) return;
      for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
        if (seen.has(mat) || !mat.userData.ruin) continue;
        seen.add(mat);
        setWallDetail(mat, ev.cracked_concrete, 0.6, { tile: 2.6, relief: 2.2 });
      }
    });
  }

  /** The event's road and pavements (shared materials: set again whenever its world comes back, unpark). */
  _eventRoad(ev, env) {
    const m = this.mats;
    // (the Collision's road: Kaalgarh's setts down it, Sky City's chrome laid over its right half: world/riftWorld.js)
    if (env.rift) for (const r of [m.road, m.roadOld]) setWallDetail(r, ev.cobblestone_floor_04, 0.8, { tile: 1.6, flat: true, relief: 2.4 });
    else for (const r of [m.road, m.roadOld]) setWallDetail(r, ev.cracked_concrete, 0.7, { tile: 3.4, relief: 2.6 });
    setWallDetail(m.paver, ev.cobblestone_floor_04, 0.75, { tile: 1.3, flat: true, relief: 2.4 });
    // (and everything else of plain concrete, the walls, the slabs' rock, the islands, the throne's
    // steps: the same cracked concrete as the ruins, a broken world's; _wallSurfaces puts it back elsewhere)
    setWallDetail(m.plain, ev.cracked_concrete, env.rift ? 0.9 : 0.8, { tile: 2.6, relief: 2.6 });
    setWallDetail(m.curb, ev.cracked_concrete, 0.7, { tile: 1.4, relief: 2 });
  }

  /**
   * What every city shares, set as this track has it (buildTrack, before its builders; and
   * unpark, a Doomsday world built ahead swapped in): the road's width for what's built beside
   * it, the surfaces' detail, the ground, the road's and the kerbs' paint, the pavers, the
   * skyline, the crowds' dress and the signs' atlas.
   */
  _applyShared(track) {
    const env = track.layout.env || {};
    setCross(track.halfWidth); // (this road's width, for everything built beside it)
    METAL_SPLIT.on = !!this.hq; // (posts and rails a draw of their own only where their surface shows)
    if (this.hq) this._wallSurfaces(this.hq, track.layout.city);
    this.snowFx.setCut(null);
    WORLD_FX.uSea.value = 0; // (world/mumbai.js sets it for its sea, world/water.js for a canal or a pond)
    this.mats.ground.color.setRGB(...(env.ground || [1, 1, 1]));
    // (Doom City's ash and grit for the grass: env.groundTex; the grass's own shader paints grass whatever its map)
    if (env.groundTex === 'ash') this.mats.groundAsh ||= ashGround(this.mats);
    // (Sky City's pale paving far below the highways)
    if (env.groundTex === 'sky') this.mats.groundSky ||= skyGround(this.mats);
    // (the Collision's abyss far below the ring)
    if (env.groundTex === 'rift') this.mats.groundRift ||= riftGround(this.mats);
    if (this.ground) this.ground.material = env.groundTex === 'ash' ? this.mats.groundAsh : env.groundTex === 'sky' ? this.mats.groundSky : env.groundTex === 'rift' ? this.mats.groundRift : this.mats.ground;
    // lane markings for this road's width (a wide road gets another lane)
    const roadW = track.halfWidth * 2;
    const laneN = track.layout.lanes || 0; // (a road with its own lane count: Marine Drive's three)
    // (env.medianLine 'none': no yellow line along the median's kerb, Marine Drive's)
    const medianLine = env.medianLine !== 'none';
    // (env.road 'smooth': a main road kept up, Gurugram's)
    const smooth = env.road === 'smooth';
    const width = medianLine ? (laneN ? `${roadW}/${laneN}` : roadW) : `${roadW}/${laneN}/bare`;
    const roadKey = smooth ? `${width}/smooth` : width;
    WORLD_FX.uRoadLanes.value = laneCount(roadW, laneN);
    this.roadTex ||= new Map([[14, this.mats.road.map]]);
    if (!this.roadTex.has(roadKey)) {
      const t = roadTexture({ lanes: true, seed: 1, width: roadW, count: laneN, medianLine, smooth, fine: smooth && !this.lite });
      const t0 = this.mats.road.map;
      t.anisotropy = t0.anisotropy;
      t.colorSpace = t0.colorSpace;
      this.roadTex.set(roadKey, t);
    }
    if (this.mats.road.map !== this.roadTex.get(roadKey)) {
      this.mats.road.map = this.roadTex.get(roadKey);
      this.mats.road.needsUpdate = true;
    }
    // (a street worn bare of every line, zones in style 'worn': Indiranagar's)
    let oldMap = this.mats.tex.roadOld;
    // (a street of smooth black asphalt with no lines on it, zones in style
    // 'clean': Bandung's)
    if (track.layout.zones.some((z) => z.style === 'clean')) {
      if (!this.roadTex.has('clean/bare')) {
        const t = roadTexture({ lanes: false, worn: false, seed: 5, edges: false, width: 12 });
        t.anisotropy = this.mats.roadOld.map.anisotropy;
        t.colorSpace = this.mats.roadOld.map.colorSpace;
        this.roadTex.set('clean/bare', t);
      }
      oldMap = this.roadTex.get('clean/bare');
    } else if (track.layout.zones.some((z) => z.style === 'worn')) {
      if (!this.roadTex.has('worn/bare')) {
        const t = roadTexture({ lanes: false, worn: true, seed: 4, edges: false });
        t.anisotropy = this.mats.roadOld.map.anisotropy;
        t.colorSpace = this.mats.roadOld.map.colorSpace;
        this.roadTex.set('worn/bare', t);
      }
      oldMap = this.roadTex.get('worn/bare');
    } else if (smooth) {
      // (its mouths and openings, no lines on them; or a village's whole lane, patched and dusty: Mahipalpur's)
      const lane = track.layout.zones.some((z) => z.style === 'bazaar'), key = lane ? 'smooth/lane' : 'smooth/bare';
      if (!this.roadTex.has(key)) {
        const t = roadTexture({ lanes: false, worn: lane, seed: 6, edges: false, width: lane ? roadW : 14, smooth: true, fine: !this.lite });
        t.anisotropy = this.mats.roadOld.map.anisotropy;
        t.colorSpace = this.mats.roadOld.map.colorSpace;
        this.roadTex.set(key, t);
      }
      oldMap = this.roadTex.get(key);
    }
    if (this.mats.roadOld.map !== oldMap) {
      this.mats.roadOld.map = oldMap;
      this.mats.roadOld.needsUpdate = true;
    }
    // the kerbs' paint: yellow and black, or (Mumbai) black and white, (Bangkok) red and white
    const kerbTex = env.kerb === 'rw' ? (this.mats.tex.curbRW ||= curbTexture('rw')) : env.kerb === 'bw' ? (this.mats.tex.curbBW ||= curbTexture(true)) : env.kerb === 'grey' ? (this.mats.tex.curbGrey ||= curbTexture('grey')) : this.mats.tex.curb;
    if (this.mats.curb.map !== kerbTex) {
      this.mats.curb.map = kerbTex;
      this.mats.curb.needsUpdate = true;
    }
    this.mats.paver.map = this.mats.tex.pavers[env.paver || 'interlock'];
    if (this.hq) this._groundSurfaces(this.hq, env.paver || 'interlock', env.road === 'smooth');
    // (the Doomsday event's own road and pavements, once loaded: _eventSurfaces)
    if (this.hq && (env.doom || env.rift) && this.eventSurf) this._eventRoad(this.eventSurf, env);
    const city = ['delhi', 'mumbai', 'bengaluru', 'manali', 'bandung', 'doom', 'sky', 'rift', 'kolkata', 'bangkok'].includes(track.layout.city) ? track.layout.city : 'gurugram';
    // (Kolkata, the Christmas event's Park Street: Bengaluru's skyline, low roofs under the trees and the odd tower)
    this.sky.setSkyline(city === 'kolkata' ? 'bengaluru' : city);
    // (the crowds dress for the country: no Indian dress abroad)
    setCrowdStyle(isIndonesia(track.layout.city) ? 'id' : isThailand(track.layout.city) ? 'th' : 'in');
    // (the Doomsday event's three worlds share one atlas, every one's signs in it: a portal's
    // crossing swaps worlds within a frame, no atlas rebuilt then)
    const signs = city === 'doom' || city === 'sky' || city === 'rift' ? 'doomsday' : city;
    if (signs !== this.signCity) this._buildSigns(signs);
  }

  // ------------------------------------------------- the Doomsday event's worlds built ahead

  /**
   * Build a track's world now and put it by, out of the scene, for unpark() to swap in within
   * a frame (the user, 11 Dec, of the portals: "there is some pause or few seconds of stop from
   * one city to another. make this smooth"): Game builds the event's next worlds behind the
   * race's loading screen. The world as it was (none: it's built after these) is left empty.
   */
  async buildParked(track, onProgress = () => {}, prep = null) {
    await this.buildTrack(track, onProgress);
    this.solids?.endCapture();
    // (its light and weather as the crossing will set them (Game._riftSwap: the player's time of
    // day, dry), before its sky is painted and its look captured: built under the menu's rain, a
    // portal showed a wet, fogged world and the crossing turned it dry and clear)
    prep?.();
    const snap = { id: track.layout.id, state: {}, groundShown: !!this.ground?.visible };
    for (const k of PARK_KEYS) snap.state[k] = this[k];
    this.scene.remove(this.content);
    // (seen through Dr. D's portal before it's crossed, PortalView: its own sky, its own map of
    // what shades its streets, and its light and surfaces as its preset left them, put back on
    // the shared lights and materials for the portal's view; and at the crossing, swapped in as
    // they are: nothing repainted then)
    snap.ambient = this.ambient;
    this.ambient = new CityAmbient(this.renderer, { lite: this.lite });
    const sky = (snap.sky = new Sky(new THREE.Group(), { lite: this.lite }));
    sky.renderer = this.renderer;
    sky.irrNeeded = () => WORLD_FX.uEnv.value > 0;
    sky.setSkyline(this.sky.skyline.style);
    sky.applyPreset(this.preset);
    sky._paintDome();
    snap.look = this.captureLook();
    snap.preset = this.preset;
    snap.presetName = this.presetName;
    snap.hdri = null;
    const want = this.preset?.detail && (this.lite ? this.envOn : !!this.hq);
    if (want) {
      const skyMid = new THREE.Color(this.preset.skyMid);
      hdriState(hdriFor(this.presetName, this.raining, track.layout.city), this.sunDir, (0.2126 * skyMid.r + 0.7152 * skyMid.g + 0.0722 * skyMid.b) * 0.8, this.lite).then((h) => (snap.hdri = h));
    }
    for (const k of PARK_KEYS) this[k] = parkEmpty(k);
    (this.parked ||= new Map()).set(snap.id, snap);
    return snap;
  }

  /** A world built ahead, ready to swap in (or null). */
  parkedFor(id) {
    return this.parked?.get(id) || null;
  }

  /**
   * Swap a parked world in for the one up now, at once: the one up now disposed, the parked
   * one's content back in the scene and its state back on the world, the shared materials as
   * it has them, the city's ambient bake, its sky and its weather. Returns its track.
   */
  unpark(id) {
    const snap = this.parked?.get(id);
    if (!snap) return null;
    this.parked.delete(id);
    this.disposeTrack();
    for (const k of PARK_KEYS) this[k] = snap.state[k];
    this.scene.add(this.content);
    // (its own sky and shade map, as the portal showed them: swapped in, not painted again)
    const old = this.sky;
    this.scene.remove(old.mesh, old.skyline.group);
    this._disposeSky(old);
    this.sky = snap.sky;
    this.scene.add(this.sky.mesh, this.sky.skyline.group);
    WORLD_FX.uSkyTex.value = this.sky.dome.texture;
    WORLD_FX.uEnvIrr.value = this.sky.irr.texture;
    WORLD_FX.uEnvMean.value = this.sky.irrMean.texture;
    this.ambient.dispose?.();
    this.ambient = snap.ambient;
    this.ambient.use();
    this._applyShared(this.track);
    this.ground.position.y = -0.1;
    this.ground.visible = !!snap.groundShown;
    this._envLampTick = 2; // (the next frame finds this road's lamps)
    if (this.raining !== undefined && this.snowing !== (this.raining && !!this.env?.snow)) this.setRain(this.raining, true);
    else if (this.presetName) this.applyPreset(this.presetName);
    return this.track;
  }

  /** A sky no longer up (unpark: the next world came with its own) let go of. */
  _disposeSky(sky) {
    for (const rt of [sky.dome, sky.irr, sky.irrMean]) rt.dispose();
    sky.mesh.geometry.dispose();
    sky.mesh.material.dispose();
    sky.domeMat.dispose();
    for (const l of sky.skyline.layers) {
      l.tex?.dispose?.();
      l.mesh?.geometry?.dispose?.();
      l.mesh?.material?.dispose?.();
    }
  }

  // ------------------------------------------------- the light of a world seen through a portal

  /** The materials every city shares whose look a preset or a city's surfaces set (captureLook). */
  _lookMats() {
    const n = Object.keys(this.mats).length + Object.keys(this.signMats || {}).length;
    if (this._lookN !== n) {
      this._lookN = n;
      const list = (this._lookList = []);
      const add = (m) => m?.isMaterial && !list.includes(m) && list.push(m);
      for (const v of Object.values(this.mats)) Array.isArray(v) ? v.forEach(add) : add(v);
      for (const v of Object.values(this.signMats || {})) add(v);
    }
    return this._lookList;
  }

  /**
   * The light and the shared surfaces as they are now: the lights, the shadow's softness and
   * reach, the fog, the world-wide uniforms (WORLD_FX), each shared material's colours, maps,
   * real surface and whether it's drawn, the ground. Dr. D's portal (race/PortalView.js) draws
   * the next world under its own (captured as it was built: buildParked), then puts this
   * one's back. into: an object to fill (reused, nothing allocated after the first time).
   */
  captureLook(into = {}) {
    const st = into;
    const c = (k, v) => (st[k] ||= v.clone()).copy(v);
    c('hemiSky', this.hemi.color);
    c('hemiGround', this.hemi.groundColor);
    st.hemiK = this.hemi.intensity;
    c('sunCol', this.sun.color);
    st.sunK = this.sun.intensity;
    c('sunDir', this.sunDir);
    c('lightDir', this.lightDir);
    st.shadowSoft = this.sun.shadow.radius;
    st.shadowReach = this.sun.shadow.camera.right;
    c('fogCol', this.scene.fog.color);
    st.fogK = this.scene.fog.density;
    st.lampGlow = this.lampGlow;
    st.lampStreak = this.lampStreak;
    st.lampLight = this.lampLight;
    st.lampHue = this.lampHue;
    st.ground = this.ground?.material;
    st.groundShown = !!this.ground?.visible;
    // (the world-wide uniforms: numbers and colours copied, textures by reference)
    const fx = (st.fx ||= {});
    for (const k in WORLD_FX) {
      if (k === 'uBrush') continue;
      const v = WORLD_FX[k].value;
      if (Array.isArray(v)) {
        const a = (fx[k] ||= v.map((x) => x.clone()));
        for (let i = 0; i < v.length; i++) a[i].copy(v[i]);
      } else if (v?.isColor || v?.isVector2 || v?.isVector3 || v?.isVector4) (fx[k] ||= v.clone()).copy(v);
      else fx[k] = v;
    }
    const mats = (st.mats ||= new Map());
    for (const m of this._lookMats()) {
      let r = mats.get(m);
      if (!r) mats.set(m, (r = { color: m.color?.clone() || null, emissive: m.emissive?.clone() || null, det: null }));
      if (r.color) r.color.copy(m.color);
      if (r.emissive) r.emissive.copy(m.emissive);
      r.ei = m.emissiveIntensity;
      r.map = m.map;
      r.opacity = m.opacity;
      r.visible = m.visible;
      r.size = m.size;
      const D = m.userData?.detail;
      if (D) {
        const d = (r.det ||= { mean: D.mean.value.clone(), base: D.base.value.clone() });
        d.nk = D.nk.value;
        d.map = D.map.value;
        d.nrm = D.nrm.value;
        d.mean.copy(D.mean.value);
        d.k = D.k.value;
        d.s = D.s.value;
        d.flat = D.flat.value;
        d.base.copy(D.base.value);
      }
    }
    return st;
  }

  /**
   * Put a captured look back (captureLook). keep: WORLD_FX keys left as they are (the
   * player's settings, the weather of the moment: what a city's capture mustn't undo).
   */
  applyLook(st, keep = null) {
    this.hemi.color.copy(st.hemiSky);
    this.hemi.groundColor.copy(st.hemiGround);
    this.hemi.intensity = st.hemiK;
    this.sun.color.copy(st.sunCol);
    this.sun.intensity = st.sunK;
    this.sunDir.copy(st.sunDir);
    this.lightDir.copy(st.lightDir);
    this.sun.shadow.radius = st.shadowSoft;
    const sc = this.sun.shadow.camera;
    if (sc.right !== st.shadowReach) {
      sc.left = sc.bottom = -st.shadowReach;
      sc.right = sc.top = st.shadowReach;
      sc.updateProjectionMatrix();
    }
    this.scene.fog.color.copy(st.fogCol);
    this.scene.fog.density = st.fogK;
    this.lampGlow = st.lampGlow;
    this.lampStreak = st.lampStreak;
    this.lampLight = st.lampLight;
    this.lampHue = st.lampHue;
    if (this.ground && st.ground) {
      this.ground.material = st.ground;
      this.ground.visible = st.groundShown;
    }
    for (const k in st.fx) {
      if (keep?.has(k)) continue;
      const u = WORLD_FX[k];
      const v = st.fx[k];
      if (Array.isArray(v)) for (let i = 0; i < v.length; i++) u.value[i].copy(v[i]);
      else if (v?.isColor || v?.isVector2 || v?.isVector3 || v?.isVector4) u.value.copy(v);
      else u.value = v;
    }
    for (const [m, r] of st.mats) {
      if (r.color) m.color.copy(r.color);
      if (r.emissive) m.emissive.copy(r.emissive);
      if (r.ei !== undefined) m.emissiveIntensity = r.ei;
      m.map = r.map;
      m.opacity = r.opacity;
      m.visible = r.visible;
      if (r.size !== undefined) m.size = r.size;
      const D = r.det && m.userData?.detail;
      if (D) {
        const d = r.det;
        D.nk.value = d.nk;
        D.map.value = d.map;
        D.nrm.value = d.nrm;
        D.mean.value.copy(d.mean);
        D.k.value = d.k;
        D.s.value = d.s;
        D.flat.value = d.flat;
        D.base.value.copy(d.base);
      }
    }
  }

  /**
   * A parked world's light on the shared lights and materials (PortalView, its pass): its
   * look as captured, its own sky's and shade map's textures, its panorama, its road's lamps
   * near the camera that sees it. The world up now's look first captured into `cur`, to put back.
   */
  lookOf(snap, camera, cur) {
    this.captureLook(cur);
    this.applyLook(snap.look, LOOK_KEEP);
    const sky = snap.sky;
    WORLD_FX.uSkyTex.value = sky.dome.texture;
    WORLD_FX.uEnvIrr.value = sky.irr.texture;
    WORLD_FX.uEnvMean.value = sky.irrMean.texture;
    WORLD_FX.uCityAO.value = snap.ambient.rtMap.texture;
    WORLD_FX.uCityBox.value.copy(snap.ambient.box);
    if (snap.hdri && WORLD_FX.uEnvHdriOn.value > 0) {
      WORLD_FX.uEnvHdri.value = snap.hdri.tex;
      WORLD_FX.uEnvHdriK.value = snap.hdri.k;
      WORLD_FX.uEnvHdriRot.value = snap.hdri.rot;
    }
    // (its road's lamps, those nearest the camera seeing it)
    const spots = this.lampSpots;
    this.lampSpots = snap.state.lampSpots;
    this._envLamps(camera);
    this.lampSpots = spots;
  }

  /**
   * Keep the shadow's frustum on `target` (m, world), snapped to its texels (update). Its height
   * too: Manali's road climbs far over the ground's zero, and there a frustum centred on that zero
   * had the auto by its edge, where the shadows fade out (shadowFilter.js).
   */
  aimSun(target) {
    const sun = this.sun;
    const texel = (sun.shadow.camera.right * 2) / sun.shadow.mapSize.x;
    const z = this.lightDir;
    const x = _lx.set(z.z, 0, -z.x).normalize();
    const y = _ly.crossVectors(z, x);
    const u = Math.round((target.x * x.x + target.z * x.z) / texel) * texel;
    const v = Math.round((target.x * y.x + target.y * y.y + target.z * y.z) / texel) * texel;
    const w = target.x * z.x + target.y * z.y + target.z * z.z;
    const c = _lc.set(0, 0, 0).addScaledVector(x, u).addScaledVector(y, v).addScaledVector(z, w);
    sun.target.position.copy(c);
    sun.position.copy(c).addScaledVector(z, 300);
  }

  /**
   * Shaders compiled and every buffer up on the GPU for each world built ahead (the loading
   * screen's warm-up, Game.loadTrack), so its first frame after a portal draws as any other.
   */
  warmParked(renderer, camera) {
    if (!this.parked?.size) return;
    const rt = (this._warmRt ||= new THREE.WebGLRenderTarget(4, 4));
    const prev = renderer.getRenderTarget();
    for (const snap of this.parked.values()) {
      const content = snap.state.content;
      // (its shared materials as it has them: their shaders as it draws them)
      this._applyShared(snap.state.track);
      const culled = [];
      content.traverse((o) => {
        if (o.frustumCulled) {
          o.frustumCulled = false;
          culled.push(o);
        }
      });
      this.scene.add(content);
      this.scene.add(snap.sky.mesh, snap.sky.skyline.group);
      renderer.compile(this.scene, camera);
      renderer.setRenderTarget(rt);
      renderer.render(this.scene, camera);
      this.scene.remove(content, snap.sky.mesh, snap.sky.skyline.group);
      for (const o of culled) o.frustumCulled = true;
    }
    renderer.setRenderTarget(prev);
    if (this.track) this._applyShared(this.track);
  }

  /** Every world built ahead let go (out of the event; or a rebuild). */
  disposeParked() {
    if (!this.parked?.size) return;
    for (const snap of this.parked.values()) {
      snap.state.content.parent?.remove(snap.state.content);
      this._disposeContent(snap.state.content);
      snap.sky.mesh.parent?.remove(snap.sky.mesh);
      snap.sky.skyline.group.parent?.remove(snap.sky.skyline.group);
      this._disposeSky(snap.sky);
      snap.ambient.dispose?.();
    }
    this.parked.clear();
  }

  /** Build the city around a track, replacing whatever was there. */
  async buildTrack(track, onProgress = () => {}) {
    this.disposeTrack(this.track?.layout.city !== track.layout.city);
    // the real map round the track (streets, metro, parks), fetched on demand
    if (track.geo === undefined) {
      track.geo = await loadGeo(track.layout).catch((e) => {
        console.warn('map data', e);
        // (this version's file for the track is gone: a new version is up, core/updates.js)
        if (staleFile(e)) window.dispatchEvent(new Event('autorush:stale'));
        return null;
      });
    }
    // a mountain track's real ground (track/demData.js), fetched on demand too
    if (track.layout.road === 'mountain' && track.dem === undefined) {
      track.dem = await loadDem(track.layout).catch((e) => {
        console.warn('elevation data', e);
        if (staleFile(e)) window.dispatchEvent(new Event('autorush:stale'));
        return null;
      });
    }
    // the realistic models, wall surfaces and panoramas (world/hqAssets.js; not on phones: the light
    // build keeps its own drawn ones), fetched before the city is built, for every city drawn for
    // realism (world/looks.js)
    // (a phone or a tablet only when its player turned on High detail: Game._applyDetail)
    this.builtDetail = this.hiDetail;
    this.hq = lookFor(track.layout).detail && (!this.lite || this.hiDetail) ? await loadHqAssets(this.renderer) : null;
    // (nothing the last city's builders noted is left for this one's to find: with Gurugram's crowd
    // still there, whichever city was raced after it had nobody in its streets, 28 Dec 2026)
    for (const k of PARK_KEYS) this[k] = parkEmpty(k);
    this.track = track;
    this.trackGrid = null;
    // (a long tunnel's bore: world/manali.js sets these; deep inside it the outside isn't drawn)
    this.boreDepth = null;
    this.boreHides = null;
    // (a mountain track's ground as drawn and as carved, and the terrain itself: world/manali.js
    // sets them; any other track has none, whatever was built before it)
    this.groundAt = null;
    this.carvedAt = null;
    this.terrain = null;
    this._deepInBore = false;
    // (a long lap, Marine Drive's, takes a bigger grid than the usual 1.4 km square)
    const gb = track.layout.gridBounds;
    this.occ = gb ? new Occupancy(gb.minX, gb.minZ, gb.maxX, gb.maxZ) : new Occupancy();
    this.clear = gb ? new Clearance(gb.minX, gb.minZ, gb.maxX, gb.maxZ) : new Clearance(); // what is built overhead, for tall props
    this.animated = [];
    this.treeRequests = [];
    this.diyas = [];
    this.landmarks = [];
    this.brandPlacements = [];
    this.metroPath = null;
    this.glowMaterials = [];
    this.chevronMat = null;
    this.people = []; // [x, z, y] of everyone standing about (no auto may reach them)
    this.crowds = []; // (people/Crowd.js)
    this.groves = []; // (the trees, vegetation.js)
    this.crowdCount = 0;
    this.heroPlaced = []; // (where the big converted buildings and the civic blocks went)
    this.civicPlaced = [];
    this.windowMats = null; // (a city's own lit windows: world/bangkokFronts.js)
    this.paintRoad = null; // (a city's own road paint, laid once its traffic lights stand: world/bangkok.js)
    this.signals = null; // the traffic signals' lamps (streetProps.js)
    // (the building fronts the builders note for the high-quality build's AC units and shutters: hqDressing.js)
    this.fronts = this.hq ? [] : null;
    this.noPier = null;
    this.piers = track.layout.gurugram ? [] : null; // (the metro's columns, for what is hung on them)
    this.highwayY = null;
    this.pavedY = null; // (a city's paving past the footpaths, for the light on it: world/bangkok.js)
    this.highwayFrame = null;
    // the track's own ground, pavement stone and lamps (layout.env)
    this.env = track.layout.env || {};
    // (a city of the event's sets these: none other has them)
    this.fireSpots = null;
    this.doomClock = null;
    this.riftThrone = null; // (the Collision's: world/riftWorld.js)
    this.riftCalm = null;
    // (Bengaluru's signs are lettered in Kannada: its font first, Baloo Tamma 2)
    if (track.layout.city === 'bengaluru') await loadKannada();
    // the shared materials, the ground, the skyline and the signs as this track has them
    this._applyShared(track);
    this.flags = new FlagSet(); // every builder hangs its flags here; one mesh at the end
    this.stationBoxes = []; // (the metro's viaduct stations: see metro.js)
    this.stationNames = []; // (each station on this track, once, and where its name is: see metro.js, delhi.js)
    this.gatherings = []; // (what people stand round, see streetProps.js)
    const content = (this.content = new THREE.Group());
    content.name = 'city:' + track.layout.id;
    this.scene.add(content);
    const add = (o) => o && content.add(o);
    const L = track.layout;
    // whatever the builders put where an auto can drive becomes solid
    // (the road itself, laid first, is not: see solids.js)
    const solids = () => this.solids;
    // (a mountain track: no city round it; the mountains, the snow and the
    // road's own furniture are world/manali.js's)
    const mountain = L.road === 'mountain';
    // (Doom City, the Doomsday event's: a fallen city, its own ruins, no streets, shops or trees: world/doomCity.js)
    const doom = !!L.env?.doom;
    // (Sky City, World 2 of the event's: the future at dusk, all towers and highways: world/skyCity.js)
    const skyC = !!L.env?.skyCity;
    // (the Collision, World 3: the ring hanging in the crimson storm: world/riftWorld.js)
    const riftW = !!L.env?.rift;
    const event = doom || skyC || riftW;
    const steps = [
      ['Laying the roads', () => {
        if (mountain) track.mouth = track.mouthReach = null;
        else findJunctions(track); // (the side streets open the footpaths)
        add(buildRoad(track, this.mats, this.occ));
        clearMedianEnds(track);
        add(this._groundFor(track));
        this.clear.markTrack(track);
        this.solids = track.solids = new Solids(track);
        this.solids.beginCapture('concrete');
      }],
      // (the footbridges over NH-48 first: its lamps keep out from under them)
      ['Paving the expressway', () => (L.gurugram && markBig(this), add(buildHighway(this)))],
      ['Pouring the flyovers', () => add(buildPropsPhase1(this))],
      ['Running the metro', () => (L.metro || L.metroLines) && add(buildMetro(this))],
      ['Blessing the temples', () => (solids().material('stone'), add(buildTemples(this)))],
      ['Raising the landmarks', () => (solids().material('concrete'), add(buildLandmarks(this)))],
      // Delhi's monuments, the protest at Jantar Mantar, the metro entrances
      ...(L.delhi ? [['Visiting the monuments', () => (solids().material('stone'), add(buildDelhi(this)))]] : []),
      // Marine Drive: the sea, its wall, the median, the Art Deco row and Nariman Point
      ...(L.mumbai ? [['Walking the sea face', () => (solids().material('concrete'), add(buildMumbai(this)))]] : []),
      // Indiranagar: the Purple Line and its station, every building, shop and tree from the map
      ...(L.bengaluru ? [['Strolling down 100 Feet Road', () => (solids().material('concrete'), add(buildBengaluru(this)))]] : []),
      // Manali: the mountains from the elevation model, the snow, the deodars, the Atal Tunnel's South Portal
      ...(L.manali ? [['Raising the Pir Panjal', () => (solids().material('concrete'), add(buildManali(this)))]] : []),
      // Bandung: Braga's fronts, Asia-Afrika's landmarks (Gedung Merdeka, the Preanger, the Savoy Homann, the Masjid Raya), the Alun-alun
      ...(L.bandung ? [['Strolling down Braga', () => (solids().material('concrete'), add(buildBandung(this)))]] : []),
      // Park Street, Kolkata (the Christmas event's): every building from the map, the lights, Allen Park's fair
      ...(L.kolkata ? [['Stringing the lights on Park Street', () => (solids().material('concrete'), add(buildParkStreet(this)))]] : []),
      // Gurugram: Cyber City's towers, MG Road's malls and shop rows, NH-48, Mahipalpur's hotels
      // (and Delhi's avenues and bazaars, with the same kit: world/cityPlan.js)
      ...(planned(L) ? [['Raising ' + L.short, () => (solids().material('concrete'), add(buildGurugram(this)))]] : []),
      // Yaowarat, Bangkok: Chinatown's fronts, its sign towers, the canal, the dragon gates and the Odeon Circle
      ...(L.bangkok ? [['Lighting up Yaowarat', () => (solids().material('concrete'), add(buildYaowarat(this)))]] : []),
      ...(doom ? [['Raising Doom City', () => (solids().material('stone'), add(buildDoomCity(this)))]] : []),
      ...(skyC ? [['Raising Sky City', () => (solids().material('concrete'), add(buildSkyCity(this)))]] : []),
      ...(riftW ? [['Tearing the worlds apart', () => (solids().material('stone'), add(buildRiftWorld(this)))]] : []),
      // after everything placed on purpose (it gives way to them), before the city fill
      ...(mountain || event
        ? []
        : [
            ['Mapping the side streets', () => {
              solids().material('concrete');
              add(buildShortcuts(this)); // (first: the map's street there gives way to the lane)
              add(buildStreets(this));
              add(buildJunctions(this));
            }],
            // bins, carts, bus stops, signals, road works: knocked flat by a real hit
            ['Setting out the stalls', () => add(buildStreetProps(this))],
            ['Building ' + L.short, () => (solids().material('concrete'), add(buildBuildings(this)))],
          ]),
      // (lamps and gantries first: the trees are planted clear of them)
      ['Switching on streetlights', () => (solids().material('pole'), add(buildPropsPhase2(this)))],
      // Gurugram's and Delhi's footpaths and medians: hedges, forecourts, railings, signs, whoever walks there (the trees come after)
      ...(planned(L) ? [['Dressing the footpaths', () => (solids().material('metal'), add(dressGurugram(this)))]] : []),
      ...(event
        ? []
        : [
            ['Planting neem trees', () => (solids().material('wood'), add(buildVegetation(this)))],
            ['Letting the grass grow', () => (add(buildGrassTufts(this)), add(buildLeafLitter(this)))],
          ]),
      ['Raising the flags', () => add(this.flags.build(this))],
      ...(this.festival === 'diwali' ? [['Lighting the diyas', () => add(solids().quiet(() => buildDiwali(this)))]] : []),
    ];
    try {
      await this._run(steps, onProgress);
    } finally {
      this.solids?.endCapture();
    }
    // the walls an auto drives between (stopping well short of any crowd),
    // and a solid face where a footpath ends at a ramp or a cutting, with
    // bollards across it
    const faces = buildCorridor(track, this.people);
    this.solids.addSteps(faces);
    // (a city's footpaths end at bollards; a mountain road's paving ends in its own snow heaps: world/manali.js)
    if (track.layout.road !== 'mountain') add(buildBollards(this, faces));
    add(buildFunnels(this));
    // the high-quality build's real things (AC units, shutters, bins, benches, plants: world/hqDressing.js),
    // after the trees and the walls an auto drives between: they stand clear of the trees, out of every
    // auto's reach, and are not solid (a phone, without them, has the same street to hit)
    if (this.hq && !event) add(buildHqDressing(this));
    // (gaps in the road, the Collision's: everything laid across them cut away, open to the abyss)
    if (track.void) cutVoids(this);
    // (Manali's high-quality build: the snow pack's real snow on the slopes, the banks and the caps)
    if (this.hq && track.layout.city === 'manali') await this._snowSurfaces();
    // (Doom City's high-quality build: its road cracked, its pavements setts, its ruins' concrete broken)
    if (this.hq && (doom || riftW)) await this._eventSurfaces();
    this._collectStatics();
    if (this.boreHides) {
      const veg = this.content.getObjectByName('vegetation');
      if (veg) this.boreHides.push(veg);
    }
    this.ambient.build(this);
    // (the weather as this track has it: a set-to-rain race is snow on a snowy track, rain elsewhere)
    if (this.raining !== undefined && this.snowing !== (this.raining && !!this.env?.snow)) this.setRain(this.raining, true);
    else if (this.presetName) this.applyPreset(this.presetName);
    if (this.magicSnow) this.setMagicSnow(false, true); // (Park Street's midnight snow stays on Park Street)
    // (a new city as wet as it stands, not drying or soaking through its first seconds)
    if (!this.raining) WORLD_FX.uWet.value = this.standingWet || 0;
  }

  /**
   * World-space bounds of every mesh in the city that never moves (built
   * with matrixAutoUpdate off), for _cullFogged. Moving things (trains) and
   * anything not fogged (it would show through) are left alone.
   */
  _collectStatics() {
    this.content.updateMatrixWorld(true);
    this.statics = [];
    this.content.traverse((o) => {
      if (!(o.isMesh || o.isLine || o.isPoints) || o.matrixAutoUpdate) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.some((m) => m.fog === false)) return;
      if (!o.boundingSphere && o.isInstancedMesh) o.computeBoundingSphere();
      const local = o.isInstancedMesh ? o.boundingSphere : (o.geometry.boundingSphere || (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere));
      if (!local) return;
      const sph = local.clone().applyMatrix4(o.matrixWorld);
      this.statics.push({ o, c: sph.center, r: sph.radius, see: null });
      if (o.isMesh && !o.isInstancedMesh && o.geometry.userData.built) packGeometry(o.geometry);
    });
    this.sight = null;
    this._unsent = 0;
    this._pictures = null;
    const { statics, track } = this;
    if (this.sightOn && !track.layout.event) loadSight(track, !this.lite ? 'full' : this.builtDetail ? 'high' : 'lite').then((s) => {
      // (another city up by now, or its streets not as the file has them: all of it drawn)
      if (this.statics === statics && s?.attach(statics)) this.sight = s;
    });
  }

  /**
   * The city's buffers go up to the graphics card a few a frame once it stands (what the first frame
   * showed is up already), not each in the frame it first comes round a corner: that one stuttered.
   */
  sendAhead(renderer) {
    if (this._unsent === undefined) return;
    if (this._unsent >= this.statics.length) return this._sendPictures(renderer);
    const sent = (this._sent ||= new WeakSet()), W = (this._sendRig ||= sendRig());
    W.scene.clear();
    for (let n = 0; n < SEND && this._unsent < this.statics.length; this._unsent++) {
      const { o } = this.statics[this._unsent];
      if (!o.isMesh || o.isInstancedMesh || sent.has(o.geometry)) continue;
      sent.add(o.geometry);
      n += o.geometry.attributes.position?.count || 0;
      const m = new THREE.Mesh(o.geometry, W.mat);
      m.frustumCulled = m.matrixAutoUpdate = false;
      W.scene.add(m);
    }
    const prev = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(W.rt);
    renderer.render(W.scene, W.cam);
    renderer.setRenderTarget(prev);
    renderer.shadowMap.autoUpdate = auto;
    W.scene.clear();
  }

  /**
   * Then its pictures (the benches', the stalls', a hoarding's): each went up in the frame it was first
   * drawn in, up to 50 ms of it in Safari, mid-race. One or two a frame, while the lights count down.
   */
  _sendPictures(renderer) {
    if (!this._pictures) {
      const all = new Set();
      this.content.traverse((o) => {
        for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) for (const k of PICTURES) if (m[k]?.isTexture) all.add(m[k]);
      });
      this._pictures = [...all].filter((t) => t.image && !t.isVideoTexture && renderer.properties?.get(t)?.__version !== t.version);
    }
    for (let n = 0; n < SEND_TEXELS && this._pictures.length; ) {
      const t = this._pictures.pop();
      if (renderer.properties?.get(t)?.__version === t.version) continue; // (drawn meanwhile)
      renderer.initTexture(t);
      n += (t.image.width || 256) * (t.image.height || 256);
    }
  }

  /** Can this place on the road (as Track.project has it), at an auto's height, be seen from where the camera is (or might it: true)? */
  roadSeen({ index, s, d }) {
    const t = this.track;
    return !this.sight || this.cell < 0 || d < -t.wallL[index] || d > t.wallR[index] || this.sight.sees(this.cell, s, t.length);
  }

  /** View depth (m) past which the fog has hidden everything. */
  fogCut() {
    return FOG_HIDDEN / this.scene.fog.density;
  }

  /**
   * Don't draw static meshes that are entirely inside the fog. FogExp2 fades
   * by view depth, so a mesh whose nearest point lies deeper than
   * FOG_HIDDEN / density would come out as flat fog colour anyway; skipping
   * it saves its draw calls (about a third of the city on a clear evening,
   * most of it at night or in the rain, when the fog closes in).
   * Nor those behind the fronts along the street, from this stretch of the lap (world/sight.js),
   * but for what throws its shadow where the sun's is drawn now.
   */
  _cullFogged(camera) {
    const cut = this.fogCut();
    const shadowCut = Math.max(cut, SHADOW_REACH);
    const cp = _cp.setFromMatrixPosition(camera.matrixWorld);
    const f = camera.getWorldDirection(_cf);
    const cell = (this.cell = this.sight ? this.sight.cell(this.track, cp) : -1), reach = this.sun.shadow.camera.right, at = this.sun.target.position;
    // (_lx, _ly: the shadow camera's right and up, aimSun just before)
    const shades = (s) => {
      const x = s.c.x - at.x, y = s.c.y - at.y, z = s.c.z - at.z;
      return Math.abs(x * _lx.x + y * _lx.y + z * _lx.z) < reach + s.r && Math.abs(x * _ly.x + y * _ly.y + z * _ly.z) < reach + s.r;
    };
    for (const s of this.statics) {
      const depth = (s.c.x - cp.x) * f.x + (s.c.y - cp.y) * f.y + (s.c.z - cp.z) * f.z - s.r;
      // (a small thing's own cut: userData.cut, past which it would be a few pixels)
      const own = s.o.userData.cut ?? Infinity, seen = depth < Math.min(cut, own) && (cell < 0 || !s.see || s.see[cell] === 1);
      s.o.visible = seen || (s.o.castShadow && depth < Math.min(shadowCut, own) && shades(s));
      s.o.layers.mask = seen ? 1 : SHADE_ONLY;
    }
  }

  /**
   * Free the current city's GPU buffers (shared materials are kept). Moving to another city, the
   * pictures painted for this one alone leave the graphics card too: a sheet of shop fronts is
   * 20 MB on a phone and 90 MB on a computer. Raced again, they are sent again.
   */
  disposeTrack(moving = false) {
    this.solids?.endCapture();
    this.solids = null;
    if (!this.content) return;
    this._disposeContent(this.content, moving);
    this.scene.remove(this.content);
    this.content = null;
    this.animated = [];
    this.statics = [];
  }

  /** A world's meshes let go of: their geometry, and every material not shared between worlds. */
  _disposeContent(content, moving = false) {
    const pics = (m) => Object.values(m).filter((v) => v?.isCanvasTexture);
    const kept = new Set([...this.shared].flatMap(pics)), gone = new Set();
    content.traverse((o) => {
      o.geometry?.dispose();
      for (const g of o.userData.geometries || []) g.dispose();
      if (o.isInstancedMesh) o.dispose(); // (its matrices' buffer)
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) if (!this.shared.has(m)) {
        if (moving) for (const t of pics(m)) if (!kept.has(t)) gone.add(t);
        m.dispose();
      }
    });
    for (const t of gone) t.dispose();
  }

  async _run(steps, onProgress) {
    const timings = [];
    for (let i = 0; i < steps.length; i++) {
      onProgress(i / steps.length, steps[i][0]);
      await tick();
      const t0 = performance.now();
      steps[i][1]();
      timings.push(`${steps[i][0]}: ${Math.round(performance.now() - t0)}ms`);
    }
    if (import.meta.env?.DEV) console.info('[world build]', timings.join(' | '));
    onProgress(1, 'Ready');
  }

  /**
   * The sign atlas holds one city's signs (they never meet on screen, and
   * both at once would be a 4096 x 9000 canvas). Built for Gurugram at
   * boot, rebuilt when a race moves cities (~60 ms): the sign materials
   * keep their programs and just take the new texture.
   */
  _buildSigns(city = 'gurugram') {
    const atlas = new SignAtlas(4096, { scale: this.lite ? 0.5 : 1 });
    registerSigns(atlas, city);
    if (this.festival === 'diwali') registerDiwaliSigns(atlas);
    const tex = atlas.build();
    const old = this.atlas?.texture;
    this.atlas = atlas;
    this.signCity = city;
    if (this.signMats) {
      for (const m of Object.values(this.signMats)) m.map = tex;
      old?.dispose();
      return;
    }
    this.signMats = {
      neon: new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.45, color: new THREE.Color(2, 2, 2) }),
      board: new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1, 1, 1) }),
      toon: new THREE.MeshToonMaterial({ map: tex, gradientMap: RAMP_SOFT }),
      // lit lettering with no board behind it (cut out by alpha)
      cut: new THREE.MeshToonMaterial({ map: tex, gradientMap: RAMP_SOFT, alphaTest: 0.5 }),
    };
    // (a sign lies a centimetre or two off its board: from down the road that is less than the
    // depth buffer can tell apart, and the two flickered)
    for (const m of Object.values(this.signMats)) Object.assign(m, ON_TOP);
  }

  _buildSkyAndLights() {
    const scene = this.scene;
    this.sky = new Sky(scene, { lite: this.lite });
    this.sky.renderer = this.renderer;
    WORLD_FX.uSkyTex.value = this.sky.dome.texture;
    // (the sky lighting's light by direction: worked out only while it's on)
    WORLD_FX.uEnvIrr.value = this.sky.irr.texture;
    WORLD_FX.uEnvMean.value = this.sky.irrMean.texture;
    this.sky.irrNeeded = () => WORLD_FX.uEnv.value > 0;
    this.ambient = new CityAmbient(this.renderer, { lite: this.lite });
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 3);
    sun.castShadow = true;
    // a quarter of the texels on phones: softer shadow edges, a quarter the fill
    const size = this.lite ? 1024 : 2048;
    sun.shadow.mapSize.set(size, size);
    const sc = sun.shadow.camera;
    sc.left = -75;
    sc.right = 75;
    sc.top = 75;
    sc.bottom = -75;
    sc.near = 1;
    sc.far = 700;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.06;
    scene.add(sun);
    scene.add(sun.target);
    this.sun = sun;
    this.sunDir = new THREE.Vector3(-1, 0.3, 0).normalize();
    scene.fog = new THREE.FogExp2(0xffffff, 0.0025);
    // (what keeps the rain and the snow off: the viaducts, flyovers and roofs overhead, fx/RainCover.js)
    this.cover = new RainCover();
    this.rainFx = new Rain(scene, { cover: this.cover.uniforms });
    this.snowFx = new Snow(scene, { cover: this.cover.uniforms });
    this.airFx = new AirDust(scene, { lite: this.lite }); // (dust in the air, and the lamps' light in it)
    // lightning in the rain (fx/Lightning.js): its thunder at the return stroke, the further off the later
    this.bolts = new Lightning(scene);
    this.bolts.onStroke = (s, pan) => {
      const delay = s.cine ? 0.03 : s.kind === 'sheet' ? 1.2 + Math.random() * 1.6 : 0.5 + Math.random() * 1.4;
      this.onThunder?.(delay, Math.min(1, s.strength * (s.kind === 'sheet' ? 0.8 : 1)), { slow: s.cine, pan, far: s.kind === 'sheet' });
    };
  }

  /** Run the renderer's shader warm-up with the lightning drawn too (its first strike mustn't stall). */
  precompile(compile) {
    return this.bolts.precompile(compile);
  }

  _buildGround() {
    const tex = this.mats.tex.ground;
    tex.repeat.set(150, 150);
    const mat = this.mats.ground;
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = 2;
    mat.polygonOffsetUnits = 2;
    // Huge triangles spanning the horizon lose depth precision on some WebGL
    // drivers: the ground can cover nearby asphalt despite sitting below it.
    // 100 m tiles preserve depth ordering without changing the road height.
    const g = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000, 60, 60), mat);
    g.rotation.x = -Math.PI / 2;
    g.position.y = -0.1;
    g.receiveShadow = true;
    g.name = 'ground';
    this.scene.add(g);
    this.ground = g;
  }

  /**
   * The ground for this track's city: the shared plane, or where an
   * underpass sinks the road below ground level, a copy with the cuttings
   * cut out of it.
   */
  _groundFor(track) {
    // (Bandung lowers it under its river: back to its height for every track)
    this.ground.position.y = -0.1;
    // a mountain (Manali): the real ground, world/manali.js's
    if (track.layout.road === 'mountain') {
      this.ground.visible = false;
      return null;
    }
    // a coast (Marine Drive): the land as the map has it, the sea cut out of it
    const land = track.geo?.sea ? landFor(track, this.mats) : null;
    if (land) {
      this.ground.visible = false;
      return land;
    }
    const holes = [];
    const T = track.halfWidth + 0.65; // (the cutting's walls, see roadMesh)
    const fr = {};
    for (const u of track.underpasses || []) {
      const left = [];
      const right = [];
      for (let s = u.s0 - 1; s <= u.s1 + 1; s += 2) {
        track.frameAt(s, fr);
        left.push(new THREE.Vector2(fr.x - fr.rx * T, -(fr.z - fr.rz * T)));
        right.push(new THREE.Vector2(fr.x + fr.rx * T, -(fr.z + fr.rz * T)));
      }
      holes.push(new THREE.Path([...left, ...right.reverse()]));
    }
    this.ground.visible = !holes.length;
    if (!holes.length) return null;
    const H = 3000; // (as the shared plane: 6000 m square, the same texture mapping)
    const shape = new THREE.Shape([new THREE.Vector2(-H, -H), new THREE.Vector2(H, -H), new THREE.Vector2(H, H), new THREE.Vector2(-H, H)]);
    shape.holes = holes;
    const g = new THREE.ShapeGeometry(shape);
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (pos.getX(k) + H) / (2 * H), (pos.getY(k) + H) / (2 * H));
    const m = new THREE.Mesh(g, this.mats.ground);
    m.rotation.x = -Math.PI / 2;
    m.position.y = -0.1;
    m.receiveShadow = true;
    m.name = 'ground:cut';
    return m;
  }

  /**
   * Monsoon on/off: overcast sky, mist, wet roads, falling rain. On a
   * mountain track that has snow (env.snow, Manali's) the same setting is a
   * snowfall instead: a white overcast, the mist close, flakes drifting down,
   * fresh snow settling on everything that faces up (WORLD_FX.uSnow), no
   * lightning.
   */
  setRain(on, instant = false) {
    this.raining = on;
    this.snowing = on && !!this.env?.snow;
    this.rainFx.setRaining(on && !this.snowing, instant);
    if (this.snowing) this.snowFx.setStyle('mountain');
    this.snowFx.setSnowing(this.snowing, instant);
    this.airFx.setRain(on, instant);
    if (instant) {
      WORLD_FX.uWet.value = on && !this.snowing ? 1 : 0;
      WORLD_FX.uSnow.value = this.snowing ? 1 : 0;
    }
    this.lightningTimer = 4 + Math.random() * 6;
    this._aim = null;
    this.boltMisses = 0;
    if (!on || this.snowing) this.bolts.stop();
    this.applyPreset(this.presetName || 'sunset');
  }

  /**
   * Snow on a city that never sees it: Park Street at midnight in the Christmas race
   * (Game._xmasMidnight). The flakes and a light dusting on what faces up, nothing else:
   * the sky, the grip and the weather setting stay as they are.
   */
  setMagicSnow(on, instant = false) {
    this.magicSnow = !!on;
    // (and it lies on the road, building up over the last lap: World.update eases uRoadSnow to it)
    if (instant || !on) WORLD_FX.uRoadSnow.value = 0;
    if (this.snowing) return; // (a mountain's own snowfall has the flakes already)
    this.snowFx.setStyle(this.magicSnow ? 'gentle' : 'mountain'); // (Snow.js: a light fall, no blots at the lens)
    this.snowFx.setSnowing(this.magicSnow, instant);
    if (instant) WORLD_FX.uSnow.value = this.magicSnow ? 0.35 : 0;
  }

  /**
   * Who's out on the street (people/Crowd.js setMood): nobody in the rain, fewer
   * at night than in the morning or the evening, but the sellers at their stalls
   * and the traffic police.
   */
  _streetMood() {
    const mood = { rain: this.raining, night: this.presetName === 'night', nightShare: this.env?.nightCrowd };
    for (const c of this.crowds || []) c.setMood(mood);
  }

  /**
   * Inside a long tunnel's bore (layout.tunnels; Game's tunnelK, 0 outside ..
   * 1 in it): the daylight goes, only the bore's lamps light the autos, a
   * warm white from above. (An underpass in town keeps its daylight.)
   */
  setTunnelLight(k) {
    const p = this.preset;
    if (!p || !this.track?.layout?.tunnels) return;
    if (Math.abs(k - (this._tunnelLight ?? 0)) < 0.002) return;
    this._tunnelLight = k;
    this.hemi.intensity = p.hemiIntensity * (1 - 0.35 * k);
    this.hemi.color.set(p.hemiSky).lerp(TUNNEL_LAMPS, k);
    this.hemi.groundColor.set(p.hemiGround).lerp(TUNNEL_FLOOR, k);
    this.sun.intensity = p.sunIntensity * (1 - 0.96 * k);
    this._unlit = null; // (the lightning's flash goes on from these: _flashLight)
  }

  applyPreset(name) {
    this._tunnelLight = 0;
    // a city's own sky for the time of day (world/looks.js: every city's golden evening, Bandung's
    // its layout's env.presets), the weather over it, and the city's look over all (drawn for
    // realism, no ink: world/looks.js, a layout's own env.look first)
    const layout = this.track?.layout;
    const own = layout ? presetFor(layout, name) : null;
    const base = own ? { ...(PRESETS[name] || PRESETS.sunset), ...own } : PRESETS[name] || PRESETS.sunset;
    let p = this.raining ? { ...base, ...(this.snowing ? SNOW : RAIN)[name] } : base;
    const look = layout ? lookFor(layout, name) : this.env?.look;
    if (look) p = { ...p, ...look, post: { ...p.post, ...look.post }, grade: { ...p.grade, ...look.grade } };
    // (a look's light balance: less of the sky's even fill and more sun, so shade reads as shade)
    if (p.ambientK || p.sunK) p = { ...p, hemiIntensity: p.hemiIntensity * (p.ambientK ?? 1), sunIntensity: p.sunIntensity * (p.sunK ?? 1) };
    this.rainFx.setNight(name === 'night');
    this.snowFx.setNight(name === 'night');
    this.airFx.setLook(p, { night: name === 'night', snow: !!this.env?.snow });
    this.bolts.setLook(this.env?.bolts || name);
    this._unlit = null; // (the lightning's flash goes on from the new sky's lights: _flashLight)
    this.preset = p;
    this.presetName = name;
    this.sky.applyPreset(p);
    this.hemi.color.set(p.hemiSky);
    this.hemi.groundColor.set(p.hemiGround);
    this.hemi.intensity = p.hemiIntensity;
    this.sun.color.set(p.sunLightColor);
    this.sun.intensity = p.sunIntensity;
    this.sunDir.set(...p.sunDir).normalize();
    // keep the shadow-casting light reasonably high even for a low sun
    this.lightDir = this.sunDir.clone();
    this.lightDir.y = Math.max(this.lightDir.y, 0.32);
    this.lightDir.normalize();
    this.scene.fog.color.set(p.fogColor);
    // (a track can see further than a city's haze lets it: Manali's clear mountain air, env.fogScale)
    this.scene.fog.density = p.fogDensity * (this.env?.fogScale ?? 1);
    WORLD_FX.uSkyRefl.value.set(p.skyReflect || p.fogColor);
    WORLD_FX.uSunDirW.value.copy(this.sunDir);
    WORLD_FX.uDaylight.value = p.stars > 0.1 ? 0 : p.lampGlow > 0.5 ? 0.45 : 1;
    this.lampGlow = p.lampGlow ?? 0; // (the sky lighting's lamps in the road: World._envLamps)
    // (dimmer while there's still sun: a dry road's lamp streaks read as wet; a preset's lampStreak)
    this.lampStreak = this.raining ? 1 : p.lampStreak ?? 1;
    // (the lamps' light on the road, the walls and the autos, and the autos' own on the road: roadLight.js)
    this.lampLight = p.lampLight ?? 0;
    this.lampHue = p.lampHue || null; // (what a city's own lamps burn: Gurugram's highways have white LEDs)
    this.vehLight = p.vehLight ?? 0;
    WORLD_FX.uTyres.value = p.tyres ?? 0;
    WORLD_FX.uCityGlow.value.setRGB(...(p.cityGlow || [0, 0, 0]));
    const m = this.mats;
    for (const f of m.facades) f.emissiveIntensity = p.windowGlow;
    // (and a city's own windows, its brightness against the rest its own: world/bangkokFronts.js)
    for (const f of this.windowMats || []) f.emissiveIntensity = p.windowGlow * (f.userData.glowK ?? 1);
    if (p.lampGlow < 0.1) m.lamp.color.setRGB(0.72, 0.72, 0.7); // switched off by day: pale glass
    else m.lamp.color.setRGB(...(p.lampHue || SODIUM.head)).multiplyScalar(2.2 * p.lampGlow);
    // barely there at sunset, a warm pool under every lamp at night
    m.lightPool.color.setRGB(...(p.lampHue || SODIUM.pool)).multiplyScalar(p.lampPool ?? 0.3);
    // (switched off by day they add nothing: not drawn at all, a long lap's pools are a lot of triangles)
    m.lightPool.visible = (p.lampPool ?? 0.3) > 0.001;
    m.emissiveVC.color.setScalar(0.8 + 0.25 * p.neon);
    m.stud.color.setScalar(p.studGlow ?? 0.55);
    this.signMats.neon.color.setScalar(1.3 + 0.6 * p.neon);
    this.signMats.board.color.setScalar(0.85 + 0.2 * p.neon);
    if (this.chevronMat) this.chevronMat.color.setScalar(p.chevronGlow ?? 1.4 + 0.5 * p.neon); // (a preset's own: the Collision's red boards, lit not blown out)
    // lamp glows: off by day (morning), a halo at dusk, bright at night
    for (const gm of this.glowMaterials || []) {
      gm.opacity = p.lampGlow < 0.5 ? p.lampGlow * 0.9 : Math.min(1, 0.45 + 0.35 * p.lampGlow);
      gm.userData.baseSize ??= gm.size;
      gm.size = gm.userData.baseSize * (p.glowSize ?? 1);
    }
    setAutoSelfLight(p.autoSelfLight ?? 0.06);
    // every auto's (and the police's) running lights: on with the street lights
    // (dusk, night, the rain), off on a clear morning
    setAutoLamps(p.lampGlow >= 0.1);
    setAutoWipers(this.raining); // (every auto's wiper going in the rain, and in the snow)
    // (in the hills a little snow lies on every auto's canopy, more while it snows)
    setAutoSnow(this.env?.snow ? (this.snowing ? 1 : 0.55) : 0);
    this._streetMood();
    // daylight realism (morning): smooth shading, softer and longer shadows,
    // neutral asphalt; dusk and night keep the painted look
    setWorldLight(!!p.smoothLight, p.paint ?? 1);
    // (phones and tablets keep the autos' ink outlines in the realistic look too: at a phone's size
    // they are what keeps an auto crisp against the street, 2026-12-05)
    setVehicleLook({ inks: p.inks !== false || this.lite, smooth: !!p.vehicleSmooth });
    // standing water in the gutters and the hollows after rain (a look's `puddles`), and the
    // asphalt's cracks (`cracks`): materials.js, paintWorld's roads
    WORLD_FX.uPuddle.value = p.puddles ?? 0;
    // (a look's `wet`: a road still wet with no rain falling, the Doomsday worlds' mirror of their
    // lights (the user's reference, 12 Dec: "wet, reflective racing asphalt"); update eases to it)
    // (`damp`: a night's dew on it, enough to carry the lamps' and the tail lamps' light, too little to
    // spray or slip: under what the tyres hear as wet. A phone keeps its own cheap streaks but doesn't
    // trace the mirror for it: screenWet)
    this.standingWet = Math.max(p.wet ?? 0, p.damp ?? 0);
    this.mirrored = !this.lite || !!p.wet;
    // (phones: no cracks, two texture reads a road pixel saved: the lite paint's budget, PAINT.lite)
    WORLD_FX.uCracks.value = this.lite ? 0 : p.cracks ?? 0;
    WORLD_FX.uCrackGlow.value.setRGB(...(!this.lite && p.crackGlow ? p.crackGlow : [0, 0, 0]));
    WORLD_FX.uGrimeMul.value = p.grime ?? 1;
    WORLD_FX.uCityAOK.value = p.aoK ?? 1;
    // (the high-quality build: the walls' real surfaces, and a real panorama for what is reflected
    // and the sky's light, the city's own for the time and weather, exposed to this sky's brightness)
    WORLD_FX.uDetail.value = this.hq && p.detail ? 1 : 0;
    this._hdri();
    this.sun.shadow.radius = p.shadowSoft ?? 1;
    const sc = this.sun.shadow.camera;
    // (phones: a shorter reach, the shadow pass is a big share of their frame)
    const reach = p.shadowReach ? (this.lite ? Math.min(p.shadowReach, 85) : p.shadowReach) : 75;
    if (sc.right !== reach) {
      sc.left = sc.bottom = -reach;
      sc.right = sc.top = reach;
      sc.updateProjectionMatrix();
    }
    const asphalt = p.asphalt || [1, 1, 1];
    m.road.color.setRGB(...asphalt);
    m.roadOld.color.setRGB(...asphalt);
    this.onPreset?.(p);
  }

  /**
   * The real sky panorama this city is lit by now (world/hdri.js), or none: on a
   * computer with the high-quality build; on a phone or a tablet only while its
   * player has Sky lighting on (envOn: Game._applyEnv), and its smaller copy, so
   * nothing is fetched unless it's wanted (the user, 2026-12-05).
   */
  _hdri() {
    const p = this.preset;
    if (!p) return;
    const want = p.detail && (this.lite ? this.envOn : !!this.hq);
    const skyMid = new THREE.Color(p.skyMid);
    useHdri(want ? hdriFor(this.presetName, this.raining, this.track?.layout?.city) : null, this.sunDir, (0.2126 * skyMid.r + 0.7152 * skyMid.g + 0.0722 * skyMid.b) * 0.8, this.lite);
  }

  /** Sky lighting on or off for this city (Game._applyEnv): a phone fetches its panorama only now. */
  setEnvOn(on) {
    if (this.envOn === on) return;
    this.envOn = on;
    this._hdri();
  }

  /**
   * Keep the shadow frustum centred on the action, snapped to whole shadow-map
   * texels. The snapping has to happen in the light's own frame: the sun is
   * low and at an angle, so rounding world X/Z does not line up with the
   * shadow map's pixel grid and every shadow edge crawls as the auto moves.
   */
  /**
   * The sky lighting's street lamps in the road (materials.js, paintWorld): the eight
   * nearest the camera, those ahead first, each fading out by 80 m; none by day.
   */
  _envLamps(camera) {
    const L = WORLD_FX.uEnvLamps.value;
    const on = this.lampGlow >= 0.1 && this.lampSpots?.length > 0;
    WORLD_FX.uEnvLampCol.value.setRGB(...(this.lampHue || SODIUM.streak)).multiplyScalar(on ? Math.min(1.3, this.lampGlow) * (this.lampStreak ?? 1) : 0);
    WORLD_FX.uLampLight.value.setRGB(...(this.lampHue || SODIUM.light)).multiplyScalar(on ? this.lampLight ?? 0 : 0);
    if (!on) {
      for (const l of L) l.w = 0; // (the air's glow has none either: PostFX)
      return;
    }
    const S = this.lampSpots;
    const cx = camera.position.x, cz = camera.position.z;
    camera.getWorldDirection(_envFwd);
    const best = (this._envBest ||= []);
    best.length = 0;
    // (one more than are lit: a lamp fades in and out by how near it is to that one, so none ever pops)
    const n = this.lite ? LAMPS.lite : LAMPS.full;
    for (let i = 0; i < S.length; i += 3) {
      const dx = S[i] - cx, dz = S[i + 2] - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 > 6400) continue;
      // (behind the camera counts four times as far: what's ahead is what the road shows)
      const score = d2 * (dx * _envFwd.x + dz * _envFwd.z < 0 ? 4 : 1);
      if (best.length <= n || score < best[best.length - 1][0]) {
        best.push([score, i]);
        best.sort((a, b) => a[0] - b[0]);
        if (best.length > n + 1) best.pop();
      }
    }
    const cut = best.length > n ? Math.sqrt(best[n][0]) : 80;
    for (let k = 0; k < 8; k++) {
      const b = k < n ? best[k] : null;
      if (!b) { L[k].set(0, 0, 0, 0); continue; }
      const i = b[1];
      L[k].set(S[i], S[i + 1], S[i + 2], Math.max(0, Math.min(1, (Math.min(80, cut) - Math.sqrt(b[0])) / 16)));
    }
  }

  /** How wet the picture's mirror of the road is (PostFX wetReflection): none for a phone's damp road. */
  get screenWet() {
    return this.mirrored || this.raining ? WORLD_FX.uWet.value : 0;
  }

  /**
   * The vehicles' lamps on the road (world/roadLight.js). list, nearest the camera first:
   * { x, y, z: between its tail lamps; h: heading; tail: how bright they are, 0..1; head: its
   * headlamps, 0..1 (the player's beam is fx/HeadlightPool's); len: m from tail to nose }.
   */
  setVehicleLights(list) {
    const V = WORLD_FX.uVeh.value;
    const D = WORLD_FX.uVehDir.value;
    const n = this.lite ? VEHICLES.lite : VEHICLES.full;
    const k = this.vehLight ?? 0; // (how much they show in this hour's light)
    for (let i = 0; i < V.length; i++) {
      const o = i < n && k > 0 ? list[i] : null;
      // (fallen leaves lift behind whatever goes past at speed; wet ones stick: world/leafLitter.js)
      leafWake.value[i] = o ? Math.max(0, Math.min(1, (o.v - 5) / 14)) * (this.raining ? 0.25 : 1) : 0;
      if (!o) {
        V[i].w = D[i].z = 0;
        continue;
      }
      V[i].set(o.x, o.y, o.z, o.tail * k);
      D[i].set(Math.sin(o.h), Math.cos(o.h), o.head * k, o.len);
    }
  }

  /** dt: the game's seconds (slowed in a slow-motion shot); realDt: the wall's. */
  update(dt, camera, focus, realDt = dt) {
    this.time += dt;
    WORLD_FX.uClock.value = this.time % 3600;
    const sunIn = this.preset?.stars > 0.1 ? 0.25 : this.preset?.overcast ? 0.15 : 1;
    WORLD_FX.uSunLit.value.copy(this.sun.color).multiplyScalar((this.sun.intensity / 3) * sunIn);
    WORLD_FX.uWind.value += ((this.raining && !this.snowing ? 2.4 : 1) - WORLD_FX.uWind.value) * Math.min(1, dt * 0.6);
    WORLD_FX.uHemiLit.value.copy(this.hemi.color).multiplyScalar(Math.min(1.3, this.hemi.intensity));
    this.sky.update(dt, camera);
    this._envLamps(camera);
    // (the shadow camera's basis, exactly as lookAt() builds it, up = +Y: aimSun)
    this.aimSun(focus || camera.position);
    this._cullFogged(camera);
    // deep in a long tunnel (more than 260 m from either end) nothing outside
    // can be seen: the ground, the trees and the banks aren't drawn
    const deep = !!this.boreDepth && this.boreDepth(camera.position) > 260;
    if (deep !== this._deepInBore) {
      this._deepInBore = deep;
      for (const o of this.boreHides || []) o.visible = !deep;
    }
    for (const a of this.animated) a.update(dt, this.time, camera);
    // weather: roads soak up / dry out gradually, rain eases in and out
    // (snowing: the fresh snow settles slowly, a few seconds to whiten)
    const wet = this.raining && !this.snowing ? 1 : this.snowing ? 0 : this.standingWet || 0;
    WORLD_FX.uWet.value += (wet - WORLD_FX.uWet.value) * Math.min(1, dt * 0.5);
    WORLD_FX.uSnow.value += ((this.snowing ? 1 : this.magicSnow ? 0.35 : 0) - WORLD_FX.uSnow.value) * Math.min(1, dt * 0.25);
    // (Park Street's midnight: the road whitens over about half a minute, the tracks left dark)
    if (this.magicSnow) WORLD_FX.uRoadSnow.value += (1 - WORLD_FX.uRoadSnow.value) * Math.min(1, dt * 0.08);
    if (this.rainFx.amount > 0.01 || this.snowFx.amount > 0.01) this.cover.update(this.renderer, camera, this.content);
    this.rainFx.update(dt, camera, focus);
    this.snowFx.update(dt, camera);
    this.airFx.update(dt, camera, this.renderer?.domElement.height);
    // lightning, in the rain (not the snow): now and then somewhere over the city (a crash's
    // slow-motion shot calls its own down: Crashes, WreckCine; none other meanwhile)
    const lt = this.bolts;
    // (Doom City's storm never stops: green bolts, dry or wet, more often)
    if ((this.raining && !this.snowing) || this.env?.storm) {
      if (this._aim) {
        // (waiting a frame or two on the sky mask: given up after a second, a paused or hidden page)
        if ((this._aim.t -= realDt) <= 0) this._aim = null;
      } else {
        this.lightningTimer -= dt;
        if (this.lightningTimer <= 0) {
          this.lightningTimer = this.env?.storm ? 2.5 + Math.random() * 5 : 8 + Math.random() * 14;
          this._randomBolt(camera);
        }
      }
    }
    lt.update(dt, realDt, camera);
    this.lightning = lt.flash;
    this._flashLight(lt.flash);
  }

  /**
   * A random strike, aimed through the gaps in the skyline the camera has just seen (skyProbe, the
   * Game's: a promise of PostFX.skyMask's mask, or null without one). Nowhere open (a canyon of
   * towers, a tunnel): tried again a second or three on, struck anyway after three misses.
   */
  _randomBolt(camera) {
    const lt = this.bolts;
    const probe = this.skyProbe?.(camera);
    if (!probe) {
      lt.random(camera);
      return;
    }
    const aim = (this._aim = { t: 1 });
    const done = (sky) => {
      if (this._aim !== aim) return;
      this._aim = null;
      if ((!this.raining && !this.env?.storm) || this.snowing || lt.held) return;
      if (lt.random(camera, sky, this.boltMisses >= 3)) this.boltMisses = 0;
      else {
        this.boltMisses++;
        this.lightningTimer = 1.2 + Math.random() * 1.8;
      }
    };
    probe.then(done, () => done(null));
  }

  /**
   * The lightning's light on everything (f 0..~1.3): the sky's lights (the hemisphere's, which
   * every material's ambient is, the sky lighting's too, and the sun's) with the flash's added
   * on, the air (the fog: far streets lit with the clouds), what the wet roads mirror, the sky
   * round the bolt, every raindrop. Put back as they were once it's over (a change of sky or a
   * tunnel's light meanwhile drops the copy: _unlit).
   */
  _flashLight(f) {
    const L = this.bolts.light;
    let u = this._unlit;
    if (f < 0.002) {
      this.sky.setFlash(0, this.bolts.flashDir, this.bolts.cloud, this.bolts.storm);
      this.rainFx.setFlash(0);
      if (!u) return;
      this.hemi.intensity = u.hi;
      this.hemi.color.copy(u.hc);
      this.hemi.groundColor.copy(u.hg);
      this.sun.intensity = u.si;
      this.sun.color.copy(u.sc);
      this.scene.fog.color.copy(u.fog);
      WORLD_FX.uSkyRefl.value.copy(u.refl);
      this._unlit = null;
      return;
    }
    const h = this.hemi, s = this.sun;
    if (!u) {
      u = this._unlit = { hi: h.intensity, hc: h.color.clone(), hg: h.groundColor.clone(), si: s.intensity, sc: s.color.clone(), fog: this.scene.fog.color.clone(), refl: WORLD_FX.uSkyRefl.value.clone() };
      // (the darker the street, the more a flash shows: a night street lit near to day for a moment,
      // a grey morning's only brightened, never washed out)
      const sky = u.hc.r * 0.2126 + u.hc.g * 0.7152 + u.hc.b * 0.0722;
      u.k = THREE.MathUtils.clamp(0.3 / (sky * u.hi + 0.05), 0.3, 1);
    }
    // (the sky round the bolt and the rain in front of it lit nearly as much by day: that's where it is)
    this.sky.setFlash(f * (0.4 + 0.6 * u.k), this.bolts.flashDir, this.bolts.cloud, this.bolts.storm);
    this.rainFx.setFlash(f * (0.5 + 0.5 * u.k));
    f *= u.k;
    h.intensity = 1;
    lit(h.color.copy(u.hc).multiplyScalar(u.hi), L, FLASH.sky * f);
    lit(h.groundColor.copy(u.hg).multiplyScalar(u.hi), L, FLASH.ground * f);
    s.intensity = 1;
    lit(s.color.copy(u.sc).multiplyScalar(u.si), L, FLASH.sun * f);
    lit(this.scene.fog.color.copy(u.fog), L, FLASH.air * f);
    lit(WORLD_FX.uSkyRefl.value.copy(u.refl), L, FLASH.wet * f);
    this.lightning *= u.k; // (the lens's pop too: PostFX)
  }
}

/** How much of the lightning's light each part of the world gets at a full flash (World._flashLight). */
const FLASH = { sky: 1.5, ground: 0.4, sun: 1.1, air: 0.16, wet: 0.9 };
/** c + L × k (colours, linear). */
const lit = (c, L, k) => c.setRGB(c.r + L.r * k, c.g + L.g * k, c.b + L.b * k, THREE.LinearSRGBColorSpace);

const _cp = new THREE.Vector3();
const _cf = new THREE.Vector3();
const _lx = new THREE.Vector3();
const _ly = new THREE.Vector3();
const _lc = new THREE.Vector3();
const _envFwd = new THREE.Vector3();
/** A street lamp's colour where a preset has none of its own (lampHue): the head, its pool on the road, its streak down it, its light on what stands round. */
const SODIUM = { head: [1, 0.8, 0.5], pool: [1, 0.84, 0.6], streak: [1, 0.8, 0.55], light: [1, 0.76, 0.47] };
