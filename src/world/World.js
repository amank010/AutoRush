import * as THREE from 'three';
import { createMaterials, RAMP_SOFT, WORLD_FX, setWorldLight } from './materials.js';
import { roadTexture, curbTexture } from './textures.js';
import { Occupancy } from './occupancy.js';
import { Sky } from './sky.js';
import { PRESETS, RAIN, SNOW } from './palette.js';
import { Rain } from '../fx/Rain.js';
import { Snow } from '../fx/Snow.js';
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
import { FlagSet } from './flags.js';
import { buildVegetation } from './vegetation.js';
import { buildGrassTufts } from './grassTufts.js';
import { CityAmbient } from './cityAmbient.js';
import { buildHighway } from './highway.js';
import { buildStreets } from './streets.js';
import { findJunctions, buildJunctions } from './junctions.js';
import { buildDiwali, registerDiwaliSigns } from './diwali.js';
import { buildShortcuts } from './shortcuts.js';
import { loadGeo } from '../track/geoData.js';
import { loadDem } from '../track/demData.js';
import { buildManali } from './manali.js';
import { staleFile } from '../core/updates.js';
import { Clearance } from './clearance.js';
import { Solids } from './solids.js';
import { buildCorridor, clearMedianEnds } from './corridor.js';
import { buildStreetProps, buildBollards, buildFunnels } from './streetProps.js';
import { setAutoSelfLight, setAutoWipers, setAutoLamps, setAutoSnow } from '../vehicles/autoModel.js';

// (the bore's lamps: what lights an auto in the tunnel)
const TUNNEL_LAMPS = new THREE.Color('#fff1d8');
const TUNNEL_FLOOR = new THREE.Color('#5a5650');

const tick = () => new Promise((r) => requestAnimationFrame(() => r()));
/** FogExp2 has covered 99.6% of a surface at this many 1/density of view depth. */
const FOG_HIDDEN = Math.sqrt(-Math.log(0.004));
/** Shadow casters stay drawn out to here at least: a tower's evening shadow is long. */
const SHADOW_REACH = 450;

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
    this.festival = festival; // (core/festival.js)
    this.renderer = renderer;
    this.lodNear = lite ? 70 : 120; // metres: trees further away than this are drawn low-poly
    this.statics = []; // static meshes the fog can hide (see _cullFogged)
    this.track = null;
    this.animated = []; // track objects with update(dt, t, camera)
    this.time = 0;
    this.raining = false;
    this.lightning = 0; // 0..1 flash level, read by the game for PostFX
    this.onThunder = null; // (delaySeconds, strength) => void
    this.lightningTimer = 6;
    this.content = null;
  }

  /** Shared resources, built once per page load. */
  async init(onProgress = () => {}) {
    const steps = [
      ['Painting textures', () => (this.mats = createMaterials({ lite: this.lite }))],
      ['Lighting the sky', () => this._buildSkyAndLights()],
      ['Printing signboards', () => this._buildSigns()],
      ['Laying the ground', () => this._buildGround()],
    ];
    await this._run(steps, onProgress);
    // materials that outlive a track (never disposed with a city)
    this.shared = new Set();
    for (const m of [...Object.values(this.mats), ...Object.values(this.signMats)]) if (m?.isMaterial) this.shared.add(m);
  }

  /** Build the city around a track, replacing whatever was there. */
  async buildTrack(track, onProgress = () => {}) {
    this.disposeTrack();
    setCross(track.halfWidth); // (this road's width, for everything built beside it)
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
    this.snowFx.setCut(null);
    WORLD_FX.uSea.value = 0; // (world/mumbai.js sets it for its sea)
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
    this.people = []; // [x, z] of everyone standing about (no auto may reach them)
    this.crowds = []; // (people/Crowd.js)
    this.groves = []; // (the trees, vegetation.js)
    this.crowdCount = 0;
    this.heroPlaced = []; // (where the big converted buildings and the civic blocks went)
    this.civicPlaced = [];
    this.signals = null; // the traffic signals' lamps (streetProps.js)
    this.noPier = null;
    this.highwayY = null;
    this.highwayFrame = null;
    // the track's own ground, pavement stone and lamps (layout.env)
    const env = (this.env = track.layout.env || {});
    this.mats.ground.color.setRGB(...(env.ground || [1, 1, 1]));
    // lane markings for this road's width (a wide road gets another lane)
    const roadW = track.halfWidth * 2;
    const laneN = track.layout.lanes || 0; // (a road with its own lane count: Marine Drive's three)
    // (env.medianLine 'none': no yellow line along the median's kerb, Marine Drive's)
    const medianLine = env.medianLine !== 'none';
    const roadKey = medianLine ? (laneN ? `${roadW}/${laneN}` : roadW) : `${roadW}/${laneN}/bare`;
    this.roadTex ||= new Map([[14, this.mats.road.map]]);
    if (!this.roadTex.has(roadKey)) {
      const t = roadTexture({ lanes: true, seed: 1, width: roadW, count: laneN, medianLine });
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
    if (track.layout.zones.some((z) => z.style === 'worn')) {
      if (!this.roadTex.has('worn/bare')) {
        const t = roadTexture({ lanes: false, worn: true, seed: 4, edges: false });
        t.anisotropy = this.mats.roadOld.map.anisotropy;
        t.colorSpace = this.mats.roadOld.map.colorSpace;
        this.roadTex.set('worn/bare', t);
      }
      oldMap = this.roadTex.get('worn/bare');
    }
    if (this.mats.roadOld.map !== oldMap) {
      this.mats.roadOld.map = oldMap;
      this.mats.roadOld.needsUpdate = true;
    }
    // the kerbs' paint: yellow and black, or (Mumbai) black and white
    const kerbTex = env.kerb === 'bw' ? (this.mats.tex.curbBW ||= curbTexture(true)) : env.kerb === 'grey' ? (this.mats.tex.curbGrey ||= curbTexture('grey')) : this.mats.tex.curb;
    if (this.mats.curb.map !== kerbTex) {
      this.mats.curb.map = kerbTex;
      this.mats.curb.needsUpdate = true;
    }
    this.mats.paver.map = this.mats.tex.pavers[env.paver || 'interlock'];
    const city = ['delhi', 'mumbai', 'bengaluru', 'manali'].includes(track.layout.city) ? track.layout.city : 'gurugram';
    this.sky.setSkyline(city);
    // (Bengaluru's signs are lettered in Kannada: its font first, Baloo Tamma 2)
    if (city === 'bengaluru') await loadKannada();
    if (city !== this.signCity) this._buildSigns(city);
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
      ['Paving the expressway', () => add(buildHighway(this))],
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
      // after everything placed on purpose (it gives way to them), before the city fill
      ...(mountain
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
      ['Planting neem trees', () => (solids().material('wood'), add(buildVegetation(this)))],
      ['Letting the grass grow', () => add(buildGrassTufts(this))],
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
    this._collectStatics();
    if (this.boreHides) {
      const veg = this.content.getObjectByName('vegetation');
      if (veg) this.boreHides.push(veg);
    }
    this.ambient.build(this);
    // (the weather as this track has it: a set-to-rain race is snow on a snowy track, rain elsewhere)
    if (this.raining !== undefined && this.snowing !== (this.raining && !!this.env?.snow)) this.setRain(this.raining, true);
    else if (this.presetName) this.applyPreset(this.presetName);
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
      this.statics.push({ o, c: sph.center, r: sph.radius });
    });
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
   */
  _cullFogged(camera) {
    const cut = this.fogCut();
    const shadowCut = Math.max(cut, SHADOW_REACH);
    const cp = _cp.setFromMatrixPosition(camera.matrixWorld);
    const f = camera.getWorldDirection(_cf);
    for (const s of this.statics) {
      const depth = (s.c.x - cp.x) * f.x + (s.c.y - cp.y) * f.y + (s.c.z - cp.z) * f.z - s.r;
      s.o.visible = depth < (s.o.castShadow ? shadowCut : cut);
    }
  }

  /** Free the current city's GPU buffers (shared materials are kept). */
  disposeTrack() {
    this.solids?.endCapture();
    this.solids = null;
    if (!this.content) return;
    this.content.traverse((o) => {
      o.geometry?.dispose();
      for (const g of o.userData.geometries || []) g.dispose();
      if (o.isInstancedMesh) o.dispose(); // (its matrices' buffer)
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) if (!this.shared.has(m)) m.dispose();
    });
    this.scene.remove(this.content);
    this.content = null;
    this.animated = [];
    this.statics = [];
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
  }

  _buildSkyAndLights() {
    const scene = this.scene;
    this.sky = new Sky(scene, { lite: this.lite });
    this.sky.renderer = this.renderer;
    WORLD_FX.uSkyTex.value = this.sky.dome.texture;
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
    this.rainFx = new Rain(scene);
    this.snowFx = new Snow(scene);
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
    this.snowFx.setSnowing(this.snowing, instant);
    if (instant) {
      WORLD_FX.uWet.value = on && !this.snowing ? 1 : 0;
      WORLD_FX.uSnow.value = this.snowing ? 1 : 0;
    }
    this.lightningTimer = 4 + Math.random() * 6;
    this.applyPreset(this.presetName || 'sunset');
  }

  /**
   * Who's out on the street (people/Crowd.js setMood): nobody in the rain, fewer
   * at night than in the morning or the evening, but the sellers at their stalls
   * and the traffic police.
   */
  _streetMood() {
    const mood = { rain: this.raining, night: this.presetName === 'night' };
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
  }

  applyPreset(name) {
    this._tunnelLight = 0;
    const base = PRESETS[name] || PRESETS.sunset;
    const p = this.raining ? { ...base, ...(this.snowing ? SNOW : RAIN)[name] } : base;
    this.rainFx.setNight(name === 'night');
    this.snowFx.setNight(name === 'night');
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
    const m = this.mats;
    for (const f of m.facades) f.emissiveIntensity = p.windowGlow;
    if (p.lampGlow < 0.1) m.lamp.color.setRGB(0.72, 0.72, 0.7); // switched off by day: pale glass
    else m.lamp.color.setRGB(1, 0.8, 0.5).multiplyScalar(2.2 * p.lampGlow);
    // barely there at sunset, a warm pool under every lamp at night
    m.lightPool.color.setRGB(1, 0.84, 0.6).multiplyScalar(p.lampPool ?? 0.3);
    // (switched off by day they add nothing: not drawn at all, a long lap's pools are a lot of triangles)
    m.lightPool.visible = (p.lampPool ?? 0.3) > 0.001;
    m.emissiveVC.color.setScalar(0.8 + 0.25 * p.neon);
    m.stud.color.setScalar(p.studGlow ?? 0.55);
    this.signMats.neon.color.setScalar(1.3 + 0.6 * p.neon);
    this.signMats.board.color.setScalar(0.85 + 0.2 * p.neon);
    if (this.chevronMat) this.chevronMat.color.setScalar(1.4 + 0.5 * p.neon);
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
   * Keep the shadow frustum centred on the action, snapped to whole shadow-map
   * texels. The snapping has to happen in the light's own frame: the sun is
   * low and at an angle, so rounding world X/Z does not line up with the
   * shadow map's pixel grid and every shadow edge crawls as the auto moves.
   */
  update(dt, camera, focus) {
    this.time += dt;
    this.sky.update(dt, camera);
    const sun = this.sun;
    const target = focus || camera.position;
    const texel = (sun.shadow.camera.right * 2) / sun.shadow.mapSize.x;
    // the shadow camera's basis, exactly as lookAt() builds it (up = +Y)
    const z = this.lightDir;
    const x = _lx.set(z.z, 0, -z.x).normalize();
    const y = _ly.crossVectors(z, x);
    const u = Math.round((target.x * x.x + target.z * x.z) / texel) * texel;
    const v = Math.round((target.x * y.x + target.z * y.z) / texel) * texel;
    const w = target.x * z.x + target.z * z.z;
    const c = _lc.set(0, 0, 0).addScaledVector(x, u).addScaledVector(y, v).addScaledVector(z, w);
    sun.target.position.copy(c);
    sun.position.copy(c).addScaledVector(z, 300);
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
    const wet = this.raining && !this.snowing ? 1 : 0;
    WORLD_FX.uWet.value += (wet - WORLD_FX.uWet.value) * Math.min(1, dt * 0.5);
    WORLD_FX.uSnow.value += ((this.snowing ? 1 : 0) - WORLD_FX.uSnow.value) * Math.min(1, dt * 0.25);
    this.rainFx.update(dt, camera, focus);
    this.snowFx.update(dt, camera);
    this.lightning = Math.max(0, this.lightning - dt * 3.2);
    if (this.raining && !this.snowing) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 9 + Math.random() * 16;
        const strength = 0.5 + Math.random() * 0.5;
        this.lightning = strength;
        // a second flicker a moment later
        setTimeout(() => (this.lightning = Math.max(this.lightning, strength * 0.7)), 140 + Math.random() * 120);
        this.onThunder?.(0.6 + Math.random() * 1.8, strength);
      }
    }
  }
}

const _cp = new THREE.Vector3();
const _cf = new THREE.Vector3();
const _lx = new THREE.Vector3();
const _ly = new THREE.Vector3();
const _lc = new THREE.Vector3();
