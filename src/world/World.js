import * as THREE from 'three';
import { createMaterials, RAMP_SOFT, WORLD_FX } from './materials.js';
import { Occupancy } from './occupancy.js';
import { Sky } from './sky.js';
import { PRESETS, RAIN } from './palette.js';
import { Rain } from '../fx/Rain.js';
import { SignAtlas, registerSigns } from './signs.js';
import { buildRoad } from '../track/roadMesh.js';
import { buildPropsPhase1, buildPropsPhase2 } from './props.js';
import { buildMetro } from './metro.js';
import { buildTemples } from './temples.js';
import { buildBuildings } from './buildings.js';
import { buildLandmarks } from './landmarks.js';
import { buildVegetation } from './vegetation.js';
import { buildHighway } from './highway.js';
import { Clearance } from './clearance.js';
import { setAutoSelfLight } from '../vehicles/autoModel.js';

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
  constructor(scene, { lite = false } = {}) {
    this.scene = scene;
    this.lite = lite;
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
      ['Painting textures', () => (this.mats = createMaterials())],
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
    this.track = track;
    this.occ = new Occupancy();
    this.clear = new Clearance(); // what is built overhead, for tall props
    this.animated = [];
    this.treeRequests = [];
    this.diyas = [];
    this.landmarks = [];
    this.brandPlacements = [];
    this.metroPath = null;
    this.glowMaterials = [];
    this.chevronMat = null;
    this.noPier = null;
    this.highwayY = null;
    const content = (this.content = new THREE.Group());
    content.name = 'city:' + track.layout.id;
    this.scene.add(content);
    const add = (o) => o && content.add(o);
    const L = track.layout;
    const steps = [
      ['Laying the roads', () => {
        add(buildRoad(track, this.mats, this.occ));
        this.clear.markTrack(track);
      }],
      ['Paving the expressway', () => add(buildHighway(this))],
      ['Pouring the flyovers', () => add(buildPropsPhase1(this))],
      ['Running the metro', () => L.metro && add(buildMetro(this))],
      ['Blessing the temples', () => add(buildTemples(this))],
      ['Raising the landmarks', () => add(buildLandmarks(this))],
      ['Building ' + L.short, () => add(buildBuildings(this))],
      ['Planting neem trees', () => add(buildVegetation(this))],
      ['Switching on streetlights', () => add(buildPropsPhase2(this))],
    ];
    await this._run(steps, onProgress);
    this._collectStatics();
    if (this.presetName) this.applyPreset(this.presetName);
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
    if (!this.content) return;
    this.content.traverse((o) => {
      o.geometry?.dispose();
      for (const g of o.userData.geometries || []) g.dispose();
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

  _buildSigns() {
    const atlas = (this.atlas = new SignAtlas(4096, { scale: this.lite ? 0.5 : 1 }));
    registerSigns(atlas);
    const tex = atlas.build();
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
    this.sky = new Sky(scene);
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
  }

  _buildGround() {
    const tex = this.mats.tex.ground;
    tex.repeat.set(150, 150);
    const mat = this.mats.ground;
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = 2;
    mat.polygonOffsetUnits = 2;
    const g = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), mat);
    g.rotation.x = -Math.PI / 2;
    g.position.y = -0.1;
    g.receiveShadow = true;
    g.name = 'ground';
    this.scene.add(g);
  }

  /** Monsoon on/off: overcast sky, mist, wet roads, falling rain. */
  setRain(on, instant = false) {
    this.raining = on;
    this.rainFx.setRaining(on, instant);
    if (instant) WORLD_FX.uWet.value = on ? 1 : 0;
    this.lightningTimer = 4 + Math.random() * 6;
    this.applyPreset(this.presetName || 'sunset');
  }

  applyPreset(name) {
    const base = PRESETS[name] || PRESETS.sunset;
    const p = this.raining ? { ...base, ...RAIN[name] } : base;
    this.rainFx.setNight(name === 'night');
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
    this.scene.fog.density = p.fogDensity;
    WORLD_FX.uSkyRefl.value.set(p.skyReflect || p.fogColor);
    const m = this.mats;
    for (const f of m.facades) f.emissiveIntensity = p.windowGlow;
    m.lamp.color.setRGB(1, 0.8, 0.5).multiplyScalar(2.2 * p.lampGlow);
    // barely there at sunset, a warm pool under every lamp at night
    m.lightPool.color.setRGB(1, 0.84, 0.6).multiplyScalar(p.lampPool ?? 0.3);
    m.emissiveVC.color.setScalar(0.8 + 0.25 * p.neon);
    this.signMats.neon.color.setScalar(1.3 + 0.6 * p.neon);
    this.signMats.board.color.setScalar(0.85 + 0.2 * p.neon);
    if (this.chevronMat) this.chevronMat.color.setScalar(1.4 + 0.5 * p.neon);
    for (const gm of this.glowMaterials || []) gm.opacity = Math.min(1, 0.45 + 0.35 * p.lampGlow);
    setAutoSelfLight(p.autoSelfLight ?? 0.06);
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
    for (const a of this.animated) a.update(dt, this.time, camera);
    // weather: roads soak up / dry out gradually, rain eases in and out
    const wet = this.raining ? 1 : 0;
    WORLD_FX.uWet.value += (wet - WORLD_FX.uWet.value) * Math.min(1, dt * 0.5);
    this.rainFx.update(dt, camera, focus);
    this.lightning = Math.max(0, this.lightning - dt * 3.2);
    if (this.raining) {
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
