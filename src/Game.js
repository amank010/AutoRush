import * as THREE from 'three';
import { Track } from './track/Track.js';
import { TRACKS, trackIndex } from './track/layouts/index.js';
import { World } from './world/World.js';
import { PostFX } from './fx/PostFX.js';
import { Particles } from './fx/Particles.js';
import { SpeedRing } from './fx/SpeedRing.js';
import { buildAuto, loadAutoModel } from './vehicles/autoModel.js';
import { LIVERIES, CPU_NAMES } from './vehicles/liveries.js';
import { Vehicle, PHYS, collideVehicles } from './vehicles/Vehicle.js';
import { AIDriver, RacingData } from './vehicles/AIDriver.js';
import { NitroPickups } from './race/Pickups.js';
import { Input } from './core/input.js';
import { ChaseCamera } from './core/ChaseCamera.js';
import { AudioEngine } from './core/audio.js';
import { CG } from './core/crazygames.js';
import { HUD, fmtTime, ordinal } from './ui/hud.js';
import { mulberry32 } from './world/textures.js';
import { WORLD_FX } from './world/materials.js';

const ICONS = {
  rain: '<svg viewBox="0 0 24 24"><path class="cloud" d="M7 15.5h10.2a4 4 0 0 0 .4-8 5.6 5.6 0 0 0-10.8 1.2A3.4 3.4 0 0 0 7 15.5z"/><path d="M8.5 18l-1 2.8M12.5 18l-1 2.8M16.5 18l-1 2.8"/></svg>',
  music: '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle class="fill" cx="6.5" cy="18" r="2.6"/><circle class="fill" cx="17.5" cy="16" r="2.6"/></svg>',
  road: '<svg viewBox="0 0 24 24"><path d="M9 3 6 21M15 3l3 18"/><path d="M12 5v3M12 11v3M12 17v3"/></svg>',
};
const RAIN_CHANCE = 0.35;
const HORN_RANGE = 45; // metres: rivals further away than this are never heard honking

const $ = (id) => document.getElementById(id);
const STEP = 1 / 120;
const GRID_SLOT_PLAYER = 5; // start 6th: plenty to overtake

async function loadFonts() {
  const specs = ['700 40px "Teko"', '600 40px "Teko"', '400 40px "Bangers"', '700 40px "Baloo 2"', '800 40px "Baloo 2"'];
  const timeout = new Promise((r) => setTimeout(r, 4000));
  await Promise.race([Promise.all(specs.map((s) => document.fonts.load(s, 'AaZz09 हिन्दी').catch(() => null))), timeout]);
}

/**
 * Tiny save wrapper that never throws. store(k) reads, store(k, v) writes.
 * Goes through the CrazyGames data module, which syncs to the player's account
 * when they are logged in and falls back to localStorage when they are not.
 */
function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(CG.getItem('autorush.' + key));
    CG.setItem('autorush.' + key, JSON.stringify(value));
  } catch {
    return null;
  }
  return value;
}

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.params = new URLSearchParams(location.search);
    this.state = 'loading';
    this.paused = false;
    this.acc = 0;
    this.time = 0;
    this.autopilot = null;
    // weather is rolled once per visit: sometimes Gurugram gets a monsoon shower
    const w = this.params.get('weather');
    this.startRain = w ? w === 'rain' : Math.random() < RAIN_CHANCE;
    this.notes = [];
    // Audio exists from the start so the first click/key anywhere (even on the
    // loading screen) switches sound on.
    this.audio = new AudioEngine();
    this.audio.onUnlock = () => this._onSoundOn();
    this.audio.unlock();
  }

  _onSoundOn() {
    $('soundHint').classList.add('hidden');
    if (this.state === 'menu') this.audio.startMusic('menu');
    else if ((this.state === 'race' || this.state === 'countdown') && !this.paused) this.audio.startMusic('race', false);
    this.audio.setRain(this.world?.raining ? 1 : 0);
  }

  async init() {
    CG.loadingStart();
    const autoModel = loadAutoModel(); // downloads while the city is built
    await loadFonts();
    const renderer = (this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
    }));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, +(this.params.get('dpr') || 1.5));
    this.pixelRatio = this.maxPixelRatio;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.3, 2000);
    this.post = new PostFX(renderer);

    this.world = new World(this.scene);
    const loadFill = $('loadFill');
    const loadText = $('loadText');
    const progress = (from, to) => (p, label) => {
      loadFill.style.width = `${Math.round((from + p * (to - from)) * 100)}%`;
      loadText.textContent = label + '…';
    };
    await this.world.init(progress(0, 0.25));
    // the garage shows the track raced last (a race then picks one at random)
    const saved = store('settings') || {};
    const forced = this.params.get('track');
    this.trackIdx = trackIndex(forced || saved.track || TRACKS[0].id);
    this.track = new Track(TRACKS[this.trackIdx]);
    await this.world.buildTrack(this.track, progress(0.25, 0.9));

    // ---- settings
    this.settings = {
      livery: Math.min(LIVERIES.length - 1, saved.livery ?? 0),
      laps: saved.laps ?? 3,
      difficulty: saved.difficulty ?? 'normal',
      time: this.params.get('time') || saved.time || 'sunset',
      weather: this.startRain ? 'rain' : 'clear',
    };
    this.post.noiseTexture = WORLD_FX.uBrush.value;
    this.world.applyPreset(this.settings.time);
    this.world.setRain(this.settings.weather === 'rain', true);
    PHYS.surfaceGrip = this.world.raining ? PHYS.wetGrip : 1;
    this.world.onThunder = (delay, strength) => this.audio.thunder(delay, strength);
    this.audio.setRain(this.world.raining ? 1 : 0);

    // ---- vehicles and race systems
    loadText.textContent = 'Starting the autos…';
    await autoModel;
    await new Promise((r) => requestAnimationFrame(r));
    this.racing = new RacingData(this.track);
    const glowTexture = this.world.mats.tex.glow;
    const shadowMaterial = this.world.mats.shadowBlob;
    this.vehicles = LIVERIES.map((lv, i) => {
      const model = buildAuto(lv, { glowTexture, shadowMaterial, passengers: [0, 1, 2, 0, 1, 2, 1, 0][i], seed: i, cap: i % 3 === 1 });
      this.scene.add(model.root);
      return new Vehicle({ track: this.track, model, livery: lv, name: lv.name });
    });
    this.particles = new Particles(this.scene);
    this.pickups = new NitroPickups(this.scene, this.track, glowTexture);
    this.speedRing = new SpeedRing();
    this.chase = new ChaseCamera(this.camera);
    this.input = new Input();
    this.input.onAction = (a) => this.onAction(a);
    this.hud = new HUD(this.track);
    this.ai = new Map();

    // player's headlight beam
    this.headlight = new THREE.SpotLight(0xfff0d0, 60, 45, 0.55, 0.6, 1.2);
    this.headTarget = new THREE.Object3D();

    this._bindUI();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (this.state === 'race' || this.state === 'countdown')) this.togglePause(true);
      this.audio.setHidden(document.hidden);
    });
    this.resize();
    loadFill.style.width = '100%';
    this.enterMenu();
    if (this.params.get('view')) $('menu').classList.add('hidden'); // clean debug shots
    // warm up shaders so the first race frame doesn't hitch
    this.renderer.compile(this.scene, this.camera);
    $('loading').classList.add('hidden');
    CG.loadingStop();
    if (this.world.raining) this._rainNote('MONSOON SHOWER!', 'It’s raining in Gurugram — roads are slippery');
    this.last = performance.now();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ------------------------------------------------------------------ UI
  _bindUI() {
    const s = this.settings;
    const refreshSeg = () => {
      document.querySelectorAll('.seg').forEach((seg) => {
        const key = seg.dataset.opt;
        seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', String(s[key]) === b.dataset.v));
      });
    };
    document.querySelectorAll('.seg').forEach((seg) => {
      seg.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const key = seg.dataset.opt;
        s[key] = key === 'laps' ? +b.dataset.v : b.dataset.v;
        if (key === 'time') this.world.applyPreset(s.time);
        if (key === 'weather') this.setWeather(s.weather === 'rain');
        refreshSeg();
        this._saveSettings();
        this._bestText();
        this.audio.init();
        this.audio.click();
      });
    });
    refreshSeg();
    $('prevAuto').addEventListener('click', () => this.cycleLivery(-1));
    $('nextAuto').addEventListener('click', () => this.cycleLivery(1));
    $('startBtn').addEventListener('click', () => this.startRace());
    $('pauseBtn').addEventListener('click', () => this.togglePause());
    $('resumeBtn').addEventListener('click', () => this.togglePause(false));
    $('restartBtn').addEventListener('click', () => this.startRace());
    $('quitBtn').addEventListener('click', () => this.enterMenu());
    $('againBtn').addEventListener('click', () => this.startRace());
    $('menuBtn').addEventListener('click', () => this.enterMenu());
  }

  _saveSettings() {
    // weather is not remembered: it is rolled fresh on every visit
    const { weather, ...keep } = this.settings;
    store('settings', { ...keep, track: TRACKS[this.trackIdx].id });
  }

  // --------------------------------------------------------------- tracks
  /**
   * Which track the next race uses: a shuffled bag of every track, so all
   * of them come round before any repeats, and never the same one twice in
   * a row. ?track=<id> pins one (testing).
   */
  pickTrack() {
    const forced = this.params.get('track');
    if (forced) return trackIndex(forced);
    if (!this.trackBag?.length) {
      const bag = TRACKS.map((_, i) => i);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      if (bag[0] === this.lastRaceTrack && bag.length > 1) [bag[0], bag[1]] = [bag[1], bag[0]];
      this.trackBag = bag;
    }
    return this.trackBag.shift();
  }

  /** Rebuild the city around another track (no-op if it is already built). */
  async loadTrack(idx) {
    if (idx === this.trackIdx && this.track) return;
    const layout = TRACKS[idx];
    const el = $('loading');
    const loadFill = $('loadFill');
    const loadText = $('loadText');
    el.classList.remove('hidden');
    this.state = 'loading'; // nothing simulates while the city is rebuilt
    loadFill.style.width = '0%';
    loadText.textContent = `Heading to ${layout.short}…`;
    await new Promise((r) => requestAnimationFrame(() => r()));
    this.trackIdx = idx;
    this.track = new Track(layout);
    await this.world.buildTrack(this.track, (p) => (loadFill.style.width = `${Math.round(p * 100)}%`));
    this.racing = new RacingData(this.track);
    for (const v of this.vehicles) v.track = this.track;
    this.pickups.setTrack(this.track);
    this.hud.setTrack(this.track);
    this._saveSettings();
    this.renderer.compile(this.scene, this.camera);
    el.classList.add('hidden');
  }

  _bestKey(kind) {
    const id = TRACKS[this.trackIdx].id;
    return kind === 'lap' ? `bestLap.${id}` : `bestRace.${id}.${this.settings.laps}`;
  }

  /** Best lap on the current track (the Cyber City record predates tracks). */
  _bestLap() {
    return store(this._bestKey('lap')) ?? (TRACKS[this.trackIdx].id === 'cyber' ? store('bestLap') : null);
  }

  setWeather(rain) {
    this.settings.weather = rain ? 'rain' : 'clear';
    this.world.setRain(rain);
    PHYS.surfaceGrip = rain ? PHYS.wetGrip : 1;
    this.audio.setRain(rain ? 1 : 0);
    if (rain) this._rainNote('MONSOON MODE', 'Rain on — wet roads, brake early');
  }

  _rainNote(title, text) {
    this.notify({ icon: 'rain', cls: 'rain', title, text });
  }

  /** Queue a small game notification banner (weather, now playing…). */
  notify(note) {
    this.notes.push({ duration: 3.2, ...note });
    if (!this.noteTimer) this._nextNote();
  }

  /** Drop queued banners (stale menu notices must not delay race news). */
  clearNotes() {
    this.notes.length = 0;
    clearTimeout(this.noteTimer);
    this.noteTimer = 0;
    $('notify').classList.remove('show');
  }

  _nextNote() {
    const el = $('notify');
    const n = this.notes.shift();
    if (!n) {
      el.classList.remove('show');
      this.noteTimer = 0;
      return;
    }
    $('notifyIcon').innerHTML = ICONS[n.icon] || '';
    $('notifyTitle').textContent = n.title;
    $('notifyText').textContent = n.text;
    el.className = 'notify show ' + (n.cls || '');
    this.noteTimer = setTimeout(() => {
      el.classList.remove('show');
      this.noteTimer = setTimeout(() => this._nextNote(), 350);
    }, n.duration * 1000);
  }

  _bestText() {
    // records per track, for the tracks raced so far
    const bests = TRACKS.map((t) => [t.short, store(`bestLap.${t.id}`) ?? (t.id === 'cyber' ? store('bestLap') : null)]).filter(([, b]) => b);
    const tips = [
      'Collect N₂O canisters on the road for nitro!',
      'Tip: press ↑ when the countdown shows 1 for a PERFECT START',
      'Tip: lift off before the IFFCO Chowk hairpin — autos tip over!',
      'Tip: the flyover straight is the best place to burn nitro',
      'Tip: press H to honk — every auto driver does',
      'Every race is on a random track: Cyber City, NH-48 or Mahipalpur',
      'Tip: brake before the NH-48 U-turn flyovers, they are tight',
    ];
    const tip = tips[Math.floor(Math.random() * tips.length)];
    $('bestLap').textContent = bests.length ? 'BEST LAPS  ' + bests.map(([n, b]) => `${n} ${fmtTime(b)}`).join('  •  ') : tip;
  }

  _showLivery() {
    const lv = LIVERIES[this.settings.livery];
    $('autoName').textContent = lv.name;
    $('autoTag').textContent = lv.tagline;
    const bar = (label, v) => `<span>${label}</span><div class="stat-bar"><i style="width:${Math.round(((v - 0.85) / 0.3) * 100)}%"></i></div>`;
    $('autoStats').innerHTML = bar('SPEED', lv.stats.topSpeed) + bar('ACCEL', lv.stats.accel) + bar('GRIP', lv.stats.handling);
  }

  cycleLivery(dir) {
    const n = LIVERIES.length;
    this.settings.livery = (this.settings.livery + dir + n) % n;
    this._saveSettings();
    this._showLivery();
    this._arrangeShowroom();
    this.audio.init();
    this.audio.horn(0.6);
  }

  // --------------------------------------------------------------- states
  enterMenu() {
    CG.gameplayStop();
    this.state = 'menu';
    this.paused = false;
    this.autopilot = null;
    ['pause', 'results'].forEach((id) => $(id).classList.add('hidden'));
    $('menu').classList.remove('hidden');
    this.hud.show(false);
    this.audio.startMusic('menu');
    this.audio.silenceEngines();
    $('soundHint').classList.toggle('hidden', this.audio.live || !this.audio.ctx);
    this.particles.clear();
    this.speedRing.mesh.visible = false;
    this._showLivery();
    this._bestText();
    this._arrangeShowroom();
    this.post.params.speedBlur = 0;
    this.post.params.speedLines = 0;
    this.post.params.aberration = 0;
  }

  _arrangeShowroom() {
    const sel = this.settings.livery;
    let slot = 0;
    this.vehicles.forEach((v, i) => {
      v.reset();
      v.controls.throttle = v.controls.brake = v.controls.steer = 0;
      v.controls.nitro = false;
      v.model.root.visible = true;
      if (i === sel) {
        v.place(9, 0);
        v.model.chassis.add(this.headlight, this.headTarget);
        this.headlight.position.copy(v.model.lensPos);
        this.headTarget.position.set(0, -1.5, 14);
        this.headlight.target = this.headTarget;
      } else {
        const row = Math.floor(slot / 2);
        const side = slot % 2 ? 1 : -1;
        v.place(this.track.length - 6 - row * 8 - (slot % 2) * 2.5, side * 2.8);
        slot++;
      }
      v.syncModel(0.016);
    });
    this.showroomAngle = 2.2;
  }

  /**
   * Race button. Every race after the first gets a midgame ad break first —
   * the natural transition the SDK docs ask for. The ad itself is a no-op off
   * the CrazyGames platform, and a missing ad never blocks the race.
   */
  async startRace() {
    if (this.adPending) return;
    this.audio.init();
    this.audio.click();
    this.adPending = true; // also guards against double clicks while a track loads
    if (this.racesPlayed) {
      CG.gameplayStop();
      await CG.midgameAd({
        onStart: () => this.audio.setHidden(true),
        onEnd: () => this.audio.setHidden(document.hidden),
      });
    }
    // every race is on a random track (restart keeps the current one)
    const idx = this.state === 'menu' || this.state === 'results' ? this.pickTrack() : this.trackIdx;
    ['menu', 'pause', 'results'].forEach((id) => $(id).classList.add('hidden'));
    await this.loadTrack(idx);
    this.lastRaceTrack = idx;
    this.adPending = false;
    this._beginRace();
  }

  _beginRace() {
    ['menu', 'pause', 'results'].forEach((id) => $(id).classList.add('hidden'));
    const rnd = mulberry32((Date.now() & 0xffff) + 7);
    const s = this.settings;
    this.player = this.vehicles[s.livery];
    const names = [...CPU_NAMES].sort(() => rnd() - 0.5);
    const others = this.vehicles.filter((v) => v !== this.player).sort(() => rnd() - 0.5);
    this.ai = new Map();
    others.forEach((v, i) => {
      v.name = names[i];
      v.isPlayer = false;
      this.ai.set(v, new AIDriver(v, this.track, this.racing, rnd, s.difficulty));
    });
    this.autopilot = null;
    this.player.name = 'You';
    this.player.isPlayer = true;
    this.player.skill = 1;
    this.player.gripMul = 1;
    // grid: player 6th, CPUs fill the rest
    const order = [...others];
    order.splice(GRID_SLOT_PLAYER, 0, this.player);
    order.forEach((v, k) => {
      v.reset();
      const row = Math.floor(k / 2);
      const side = k % 2 ? 1 : -1;
      v.place(this.track.length - 8 - row * 7.5 - (k % 2) * 2.5, side * 2.7);
      v.frozen = true;
      v.syncModel(0.016);
    });
    // player extras
    this.speedRing.attach(this.player.model.root);
    this.player.model.chassis.add(this.headlight, this.headTarget);
    this.headlight.position.copy(this.player.model.lensPos);
    this.headTarget.position.set(0, -1.5, 14);
    this.headlight.target = this.headTarget;

    this.pickups.reset();
    this.particles.clear();
    this.laps = s.laps;
    this.race = { time: 0, countdown: 3.9, standings: order.slice(), perfectWindow: false, jumpedStart: false };
    this.state = 'countdown';
    this.paused = false;
    this.racesPlayed = (this.racesPlayed || 0) + 1;
    CG.gameplayStart();
    this.lastCount = 4;
    this.finishTimer = 0;
    this.finishOrbit = 0;
    this.hud.setupRace(this.vehicles, this.player, this.laps);
    this.hud.show(true);
    this.chase.snap(this.player);
    this.introT = 0;
    const song = this.audio.startMusic('race');
    const layout = TRACKS[this.trackIdx];
    this.clearNotes();
    this.notify({ icon: 'road', title: layout.name, text: layout.tagline, duration: 3.4 });
    if (this.world.raining) this._rainNote('RAIN RACE!', 'Wet roads — less grip, brake early');
    if (song) this.notify({ icon: 'music', title: 'NOW PLAYING', text: song, duration: 2.8 });
  }

  togglePause(force) {
    if (this.state !== 'race' && this.state !== 'countdown') return;
    const next = force ?? !this.paused;
    if (next === this.paused) return;
    this.paused = next;
    $('pause').classList.toggle('hidden', !this.paused);
    if (this.paused) {
      CG.gameplayStop();
      this.audio.silenceEngines();
      this.audio.stopMusic();
    } else {
      CG.gameplayStart();
      this.audio.startMusic('race', false);
      this.last = performance.now();
    }
  }

  onAction(a) {
    if (a === 'mute') {
      this.audio.init();
      this.audio.setMuted(!this.audio.muted);
      if (this.state === 'race') this.hud.toast(this.audio.muted ? 'SOUND OFF' : 'SOUND ON');
      return;
    }
    if (this.state === 'menu') {
      if (a === 'enter') this.startRace();
      return;
    }
    if (a === 'pause') {
      if (this.state === 'results') this.enterMenu();
      else this.togglePause();
      return;
    }
    if (this.paused) return;
    if (a === 'horn' && this.player) {
      this.audio.init();
      this.audio.horn(1);
      if (this.state === 'race' || this.state === 'countdown') {
        const at = this.player.pos.clone().add(new THREE.Vector3(0, 2.4, 0));
        this.hud.comic('PAA PAA!', at, this.camera, this.width, this.height);
      }
    } else if (a === 'camera') {
      const name = this.chase.cycle();
      this.hud.toast(name.toUpperCase() + ' CAM');
    } else if (a === 'reset' && this.state === 'race') {
      this.player.rescue();
      this.chase.snap(this.player);
    } else if (a === 'enter' && this.state === 'results') {
      this.startRace();
    }
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post.setSize(w, h, this.pixelRatio);
    this.particles?.setViewport(h * this.pixelRatio, this.camera.fov);
  }

  // ----------------------------------------------------------------- loop
  frame() {
    const now = performance.now();
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this._adaptQuality(dt);
    if (!this.paused) this.update(dt);
    this.post.params.wet = WORLD_FX.uWet.value;
    this.post.params.lightning = this.world.lightning;
    this.post.render(this.scene, this.camera, dt);
  }

  /** Step the resolution down if the GPU can't keep up. */
  _adaptQuality(dt) {
    this.ft = (this.ft ?? 0.016) * 0.97 + dt * 0.03;
    this.qTimer = (this.qTimer ?? 0) + dt;
    if (this.qTimer > 3 && this.ft > 0.022 && this.pixelRatio > 1) {
      this.pixelRatio = Math.max(1, this.pixelRatio - 0.25);
      this.qTimer = 0;
      this.resize();
    }
  }

  update(dt) {
    this.time += dt;
    if (this.params.get('view')) {
      const focus = this.debugCamera(this.time);
      this.world.update(dt, this.camera, focus);
      this.vehicles.forEach((v) => v.syncModel(dt));
      return;
    }
    if (this.state === 'loading') return;
    if (this.state === 'menu') this.updateMenu(dt);
    else this.updateRace(dt);
    this.audio.ambience(dt, this.state === 'race');
  }

  updateMenu(dt) {
    const v = this.vehicles[this.settings.livery];
    this.showroomAngle += dt * 0.18;
    const a = v.heading + this.showroomAngle;
    const cam = this.camera;
    cam.position.set(v.pos.x + Math.sin(a) * 6.2, v.pos.y + 1.7, v.pos.z + Math.cos(a) * 6.2);
    // aim a little left of the auto so it sits right of the menu panel
    const fx = v.pos.x - cam.position.x;
    const fz = v.pos.z - cam.position.z;
    const len = Math.hypot(fx, fz) || 1;
    const rx = -fz / len;
    const rz = fx / len;
    cam.lookAt(v.pos.x - rx * 1.6, v.pos.y + 1.0, v.pos.z - rz * 1.6);
    if (cam.fov !== 50) {
      cam.fov = 50;
      cam.updateProjectionMatrix();
    }
    for (const veh of this.vehicles) veh.syncModel(dt);
    this.world.update(dt, cam, v.pos);
    this.pickups.update(dt, [], this.time, this.camera);
    if (Math.random() < dt * 6) this.particles.exhaust(v.localToWorld(v.model.exhaustPos, new THREE.Vector3()), new THREE.Vector3());
    this.particles.update(dt);
  }

  updateRace(dt) {
    const race = this.race;
    const p = this.player;
    const input = this.input;

    // ---- countdown
    if (this.state === 'countdown') {
      race.countdown -= dt;
      const n = Math.ceil(race.countdown - 0.9);
      if (n !== this.lastCount && n >= 1 && n <= 3) {
        this.lastCount = n;
        this.hud.countdown(String(n));
        this.audio.beep(false);
        if (n === 1) race.perfectWindow = true;
      }
      if (input.throttle && !race.perfectWindow) race.jumpedStart = true;
      if (race.countdown <= 0.9) {
        this.state = 'race';
        this.hud.countdown('चलो!', true);
        this.audio.beep(true);
        for (const v of this.vehicles) {
          v.frozen = false;
          v.lapStart = 0;
        }
        if (input.throttle && race.perfectWindow && !race.jumpedStart) {
          p.nitro = Math.min(1, p.nitro + 0.35);
          p.vx += Math.sin(p.heading) * 6;
          p.vz += Math.cos(p.heading) * 6;
          this.hud.toast('PERFECT START!', 'nitro');
          this.audio.nitroBurst();
        }
      }
    } else {
      race.time += dt;
    }

    // ---- controls
    if (!this.autopilot) {
      const wasNitro = p.nitroActive;
      p.controls.throttle = input.throttle;
      p.controls.brake = input.brake;
      p.controls.steer = input.steer;
      p.controls.nitro = input.nitro;
      if (!wasNitro && input.nitro && p.nitro > 0.05 && this.state === 'race') this.audio.nitroBurst();
    }
    const onHorn = (v) => {
      const dx = v.pos.x - this.camera.position.x;
      const dz = v.pos.z - this.camera.position.z;
      const d = Math.hypot(dx, dz);
      // horns carry a street or so, then fade out completely
      if (d > HORN_RANGE) return;
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
      const pan = (dx * right.x + dz * right.z) / Math.max(d, 1);
      this.audio.horn((1 - d / HORN_RANGE) ** 1.5, pan, 0.9 + Math.random() * 0.25);
      if (d < 30) {
        const words = ['HATO!', 'SIDE DO!', 'POM POM!', 'PAA PAA!', 'OYE!'];
        const at = v.pos.clone().add(new THREE.Vector3(0, 2.4, 0));
        this.hud.comic(words[Math.floor(Math.random() * words.length)], at, this.camera, this.width, this.height, v.livery.trim);
      }
    };
    for (const ai of this.ai.values()) ai.update(dt, this.vehicles, p, onHorn);
    if (this.autopilot) this.autopilot.update(dt, this.vehicles, null);

    // ---- physics (fixed step)
    this.acc += dt;
    let steps = 0;
    const hits = [];
    while (this.acc >= STEP && steps < 8) {
      for (const v of this.vehicles) v.step(STEP);
      collideVehicles(this.vehicles, (a, b, imp, at) => hits.push({ a, b, imp, at: at.clone() }));
      this.acc -= STEP;
      steps++;
    }
    if (steps >= 8) this.acc = 0; // don't try to catch up after a long stall

    // ---- laps & finishing
    const L = this.track.length;
    for (const v of this.vehicles) {
      const done = Math.max(0, Math.floor(v.progress / L));
      while (done > v.lapsDone && !v.finished) {
        v.lapsDone++;
        const lapTime = race.time - v.lapStart;
        v.lapStart = race.time;
        v.lapTimes.push(lapTime);
        v.bestLap = Math.min(v.bestLap, lapTime);
        if (v.lapsDone >= this.laps) {
          v.finished = true;
          v.finishTime = race.time;
        }
        if (v === p) this._onPlayerLap(lapTime);
      }
    }
    race.standings = [...this.vehicles].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });

    // ---- pickups
    for (const ev of this.pickups.update(dt, this.vehicles, this.time, this.camera)) {
      if (ev.vehicle === p) {
        this.audio.pickup();
        this.hud.toast('+ N₂O', 'nitro');
        this.post.params.flash = 0.2;
        this.particles.burst(ev.pos, new THREE.Color(0.3, 1.6, 2.2), 36);
      } else this.particles.burst(ev.pos, new THREE.Color(0.3, 1.4, 2.0), 14);
    }

    // ---- impacts
    for (const h of hits) {
      if (h.imp < 2) continue;
      this.particles.sparks(h.at, Math.min(14, Math.round(h.imp)));
      if (h.a === p || h.b === p) {
        this.audio.hit(h.imp);
        this.chase.addShake(Math.min(0.8, h.imp * 0.06));
      }
    }
    if (p.wallImpact > 3) {
      this.audio.hit(p.wallImpact * 0.8);
      this.chase.addShake(Math.min(0.9, p.wallImpact * 0.07));
    }
    this.audio.setScrape(p.wallTimer > 0 && Math.abs(p.speed) > 3 ? 0.15 + Math.min(0.35, Math.abs(p.speed) * 0.012) : 0);
    const fr = {};
    for (const v of this.vehicles) {
      if (v.wallTimer > 0 && Math.abs(v.speed) > 6 && Math.random() < 0.7) {
        const side = Math.sign(v.proj.d);
        this.track.frameAt(v.proj.s, fr);
        this.particles.sparks(new THREE.Vector3(v.pos.x + fr.rx * side * 0.75, v.pos.y + 0.35, v.pos.z + fr.rz * side * 0.75), 2);
      }
      v.wallImpact = 0;
      v.hitImpact = 0;
    }

    // ---- per-vehicle visuals & particles
    const camPos = this.camera.position;
    const tmp = new THREE.Vector3();
    const vel = new THREE.Vector3();
    for (const v of this.vehicles) {
      v.syncModel(dt);
      if (v.pos.distanceToSquared(camPos) > 70 * 70) continue;
      vel.set(v.vx, 0, v.vz);
      if (Math.random() < dt * (v === p ? (v.controls.throttle ? 12 : 4) : 3)) {
        v.localToWorld(v.model.exhaustPos, tmp);
        this.particles.exhaust(tmp, vel, v.controls.throttle && Math.abs(v.speed) < 12);
      }
      if (v.nitroActive) {
        v.localToWorld(v.model.exhaustPos, tmp);
        const back = new THREE.Vector3(-Math.sin(v.heading), 0.05, -Math.cos(v.heading));
        this.particles.nitroFlame(tmp, back, vel);
      }
      if (WORLD_FX.uWet.value > 0.4 && Math.abs(v.speed) > 7 && Math.random() < dt * 40) {
        const side = Math.random() < 0.5 ? -1 : 1;
        v.localToWorld(tmp.set(0.52 * side, 0.12, -1.05), tmp);
        this.particles.spray(tmp, vel);
      }
      if (Math.abs(v.slip) > 0.15 && Math.abs(v.speed) > 10 && Math.random() < 0.6) {
        v.localToWorld(new THREE.Vector3(0.55 * Math.sign(v.slip), 0.1, -0.9), tmp);
        this.particles.dust(tmp, vel);
      }
    }
    this.particles.update(dt);

    // ---- camera
    const speedRatio = THREE.MathUtils.clamp(Math.abs(p.speed) / PHYS.topSpeed, 0, 1.5);
    if (this.state === 'countdown') {
      // sweep in from beside the grid to the chase view
      this.introT += dt / 3.0;
      const t = THREE.MathUtils.smootherstep(Math.min(1, this.introT), 0, 1);
      this.chase.update(dt, p, 0, false);
      const f = new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading));
      const r = new THREE.Vector3(-f.z, 0, f.x);
      const start = p.pos.clone().addScaledVector(f, 9).addScaledVector(r, -3.5).add(new THREE.Vector3(0, 1.3, 0));
      const chasePos = this.camera.position.clone();
      this.camera.position.lerpVectors(start, chasePos, t);
      const look = p.pos.clone().add(new THREE.Vector3(0, 1.1, 0)).lerp(this.chase.look, t);
      this.camera.lookAt(look);
    } else if (this.state === 'finished' || this.state === 'results') {
      this.finishOrbit += dt * 0.35;
      const a = p.heading + Math.PI * 0.75 + this.finishOrbit;
      this.camera.position.set(p.pos.x + Math.sin(a) * 7, p.pos.y + 2.4, p.pos.z + Math.cos(a) * 7);
      this.camera.lookAt(p.pos.x, p.pos.y + 1.0, p.pos.z);
    } else {
      this.chase.update(dt, p, speedRatio, p.nitroActive);
    }
    this.particles.setViewport(this.height * this.pixelRatio, this.camera.fov);
    // never let a rival's auto fill the lens when the camera passes through it
    for (const v of this.vehicles) {
      if (v === p) continue;
      const c = this.camera.position;
      const dx = v.pos.x - c.x;
      const dy = v.pos.y + 0.9 - c.y;
      const dz = v.pos.z - c.z;
      v.model.root.visible = dx * dx + dy * dy + dz * dz > 2.7 * 2.7;
    }

    // ---- post effects
    const pp = this.post.params;
    const racing = this.state === 'race';
    const boost = racing && p.nitroActive ? 1 : 0;
    pp.speedBlur += (boost * 0.1 + (racing ? Math.max(0, speedRatio - 0.7) * 0.05 : 0) - pp.speedBlur) * Math.min(1, dt * 5);
    pp.speedLines += (boost * 0.9 - pp.speedLines) * Math.min(1, dt * 6);
    pp.aberration = pp.speedBlur * 0.08;
    pp.flash = Math.max(0, pp.flash - dt * 1.6);
    this.speedRing.update(dt, Math.abs(p.speed) / (PHYS.nitroTop * 0.92), p.nitroActive);
    this.speedRing.mesh.visible = this.state === 'race' || this.state === 'countdown';

    // ---- audio
    this.audio.updatePlayer(dt, Math.abs(p.speed), p.controls.throttle, p.nitroActive, this.state === 'countdown');
    this.audio.setNitro(p.nitroActive);
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    this.vehicles
      .filter((v) => v !== p)
      .map((v) => ({ v, d: v.pos.distanceTo(camPos) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 2)
      .forEach(({ v, d }, k) => {
        const dir = tmp.subVectors(v.pos, camPos).normalize();
        const rpm = 0.2 + Math.min(0.8, Math.abs(v.speed) / 34);
        this.audio.updateAI(k, rpm, v.controls.throttle ? 1 : 0.3, Math.max(0, 1 - d / 45), dir.dot(right));
      });

    // ---- world + HUD
    this.world.update(dt, this.camera, p.pos);
    if (this.state !== 'results') {
      this.hud.update(dt, { race, camera: this.camera, input, width: this.width, height: this.height, standings: race.standings });
    }

    // ---- finish handling
    if (this.state === 'race' && p.finished) {
      this.state = 'finished';
      this.finishTimer = 0;
      const pos = race.standings.indexOf(p) + 1;
      this.hud.countdown(pos === 1 ? 'WINNER!' : `${pos}${ordinal(pos).toUpperCase()}!`, pos === 1);
      this.audio.fanfare(pos <= 3);
      // hand the wheel to an autopilot for the cool-down lap
      this.autopilot = new AIDriver(p, this.track, this.racing, Math.random, 'easy');
      this._saveBests();
    }
    if (this.state === 'finished') {
      this.finishTimer += dt;
      if (this.finishTimer > 3) this._showResults();
    }
  }

  _onPlayerLap(lapTime) {
    const p = this.player;
    this.audio.lap();
    const best = this._bestLap();
    let msg = `LAP ${fmtTime(lapTime)}`;
    if (!best || lapTime < best) {
      store(this._bestKey('lap'), lapTime);
      msg = `NEW BEST LAP ${fmtTime(lapTime)}`;
      if (best) CG.happytime(); // only once there was a time to beat
    }
    if (p.lapsDone === this.laps - 1) msg = 'FINAL LAP!';
    if (p.lapsDone < this.laps) this.hud.toast(msg);
  }

  _saveBests() {
    const key = this._bestKey('race');
    const prev = store(key);
    if (!prev || this.player.finishTime < prev) store(key, this.player.finishTime);
  }

  _showResults() {
    if (this.state === 'results') return;
    CG.gameplayStop();
    this.state = 'results';
    this.hud.show(false);
    const race = this.race;
    const L = this.track.length;
    // estimate finish times for CPUs still racing
    const rows = race.standings.map((v) => {
      let t = v.finishTime;
      if (!v.finished) {
        const avg = Math.max(8, v.progress / Math.max(1, race.time));
        t = race.time + (this.laps * L - v.progress) / avg;
      }
      return { v, t };
    });
    rows.sort((a, b) => a.t - b.t);
    const pos = rows.findIndex((r) => r.v === this.player) + 1;
    if (pos === 1) CG.happytime(); // confetti on the CrazyGames page
    $('resultTitle').textContent = pos === 1 ? 'WINNER!' : `${pos}${ordinal(pos).toUpperCase()} PLACE`;
    $('resultSub').textContent = pos === 1 ? 'Gurugram ka asli Auto Raja!' : pos <= 3 ? 'Podium finish — shabaash!' : 'Traffic was brutal. Try again!';
    const table = $('resultsTable');
    table.innerHTML =
      '<tr style="opacity:.7;font-size:18px"><td></td><td>RACER</td><td>BEST LAP</td><td>TIME</td></tr>' +
      rows
        .map(
          ({ v, t }, i) =>
            `<tr class="${v === this.player ? 'me' : ''}"><td>${i + 1}</td><td><span class="swatch" style="background:${v.livery.body}"></span>${v === this.player ? 'You' : v.name}<small style="opacity:.6"> · ${v.livery.name}</small></td><td>${fmtTime(v.bestLap)}</td><td>${fmtTime(t)}</td></tr>`
        )
        .join('');
    $('results').classList.remove('hidden');
    this.audio.stopMusic();
  }

  // ------------------------------------------------------------ debug
  /** Debug hook: let the AI drive the player's auto (used for play-testing). */
  debugAutopilot(difficulty = 'hard') {
    if (this.player) this.autopilot = new AIDriver(this.player, this.track, this.racing, Math.random, difficulty);
  }

  /** Debug hook: override URL params at runtime, e.g. __game.setView({ s: 300 }) */
  setView(v) {
    for (const [k, val] of Object.entries(v)) this.params.set(k, String(val));
  }

  debugCamera(t) {
    const p = this.params;
    const view = p.get('view') || 'track';
    const cam = this.camera;
    if (view === 'auto') {
      const a = this.vehicles[+(p.get('i') || 0)];
      const ang = +(p.get('ang') || 2.4) + (p.get('spin') ? t * 0.5 : 0);
      const dist = +(p.get('dist') || 5);
      cam.position.set(a.pos.x + Math.sin(a.heading + ang) * dist, a.pos.y + +(p.get('h') || 1.8), a.pos.z + Math.cos(a.heading + ang) * dist);
      cam.lookAt(a.pos.x, a.pos.y + 0.9, a.pos.z);
      return a.pos;
    }
    if (view === 'free') {
      cam.position.set(+p.get('x'), +p.get('y'), +p.get('z'));
      cam.lookAt(+p.get('tx'), +p.get('ty'), +p.get('tz'));
      return cam.position;
    }
    if (view === 'top') {
      cam.position.set(+(p.get('x') || 0), +(p.get('h') || 900), +(p.get('z') || 150));
      cam.lookAt(+(p.get('x') || 0), 0, +(p.get('z') || 150) - 1);
      return cam.position;
    }
    const s = +(p.get('s') || this.track.length - 30);
    const d = +(p.get('d') || 0);
    const h = +(p.get('h') || 3.2);
    const look = +(p.get('look') || 25);
    const fr = this.track.frameAt(s);
    cam.position.set(fr.x + fr.rx * d, fr.y + h, fr.z + fr.rz * d);
    const fl = this.track.frameAt(s + look);
    cam.lookAt(fl.x + fl.rx * d, fl.y + h * 0.45, fl.z + fl.rz * d);
    return cam.position;
  }
}
