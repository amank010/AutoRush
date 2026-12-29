import * as THREE from 'three';
import { CrashBody } from '../vehicles/CrashBody.js';
import { mulberry32 } from '../world/textures.js';
import { GLASS } from '../fx/Debris.js';
import {
  WEAPONS,
  TOUGH,
  AUTO_HP,
  FLIP_DAMAGE,
  RIVAL_GUNS,
  BOT_GUNS,
  ONLINE_PICKUP,
  POLICE_GUNS,
  POLICE_MG,
  POLICE_RIFLE,
  POLICE_PISTOL,
  ROADBLOCK_GRENADES,
  LOB,
  lobAt,
  onlinePoliceGuns,
  hitChance,
  damageOf,
  blastAt,
  cool,
  heatUp,
  ROUND_SPEED,
} from './arsenal.js';
import { UFLAG } from '../race/Police.js';
import { knock } from '../vehicles/Vehicle.js';
import { EASE } from '../progress/ease.js';
import { calmAt, RUN_UP } from '../race/holdFire.js';
import { bang } from '../race/bangs.js';

/**
 * Guns in the race (weapons/arsenal.js has the numbers). Every auto fires the
 * pair of guns on its sides, forward, at whatever is in a narrow cone ahead
 * (aim by steering); pickups give a rifle, a shotgun, grenades or rockets for a
 * few shots. Every vehicle has health: a hit takes some off (less for an
 * upgraded auto's armour, far less for the police), and at none it's wrecked:
 * an auto flips over and lies there burning (a rival is patched up and races
 * on; the player's race is over, or online, back to the start); a police unit
 * spins out, smoking, and drops out of the chase.
 *
 * A CPU rival opens fire on the player whenever the player is in front of it,
 * in its sights (never on another rival), harder the harder the race; the
 * police open fire as soon as a chase is on, from further off and near enough
 * non-stop: their mounted guns forward, and a jeep's officer leaning out of the
 * window with a rifle.
 * Its ARMOUR upgrade keeps an auto going, and the repair kits in the road
 * (RepairPickups, the user's call 2026-12-06) mend some of the damage: repair().
 *
 * Online, each racer's browser shoots for its own auto and tells the room
 * (Multiplayer.gun): the shots, to be seen, and the hits, which the victim's
 * own browser takes off its health (and wrecks it). Friends' police shoot only
 * at their own suspect, in that suspect's browser.
 */

const WRECK_BURN = 4.5; // s a wrecked rival lies burning before it's patched up and races on
export const WRECK_VIEW = 3.4; // s of the player's own wreck on screen before the race ends (online: back to the start)
const TARGET_DY = 3.2; // m: a vehicle this far above or below isn't in the shot (a flyover)
const SHOW_HP = 3.2; // s a vehicle's health shows over it after a hit
const NET_EVERY = 0.1; // s: online, the shots fired are sent this often (in one message)
const NET_HP_EVERY = 0.25; // s: … and the player's own health, when it changes
const MAX_SHOTS = 3; // shots one gun can fire in a single frame (a slow frame)
const HOLES = 28; // bullet holes kept on the player's auto (the oldest go)
const WINDOW_MARGIN = 0.03; // m round a gone rear window in which no bullet hole stays (_inOpening)
const CRACK_HP = 26; // damage landing on the back of an auto, round its rear window, that breaks the window out entirely (_crack)
const HOLE = {}; // (their shared geometry and materials)
const WRECK_CREDIT = 3; // s: online, a friend's health gone this soon after the player hit them is the player's doing
const CEASE = [0.5, 0.85]; // s (game time) the guns on the player keep firing into its wreck before they let up
const PLAYER_CEASE = [0.35, 0.55]; // s (game time) the player's own keep firing into a rival's wreck, in its shot
const GRENADE_SEEN = 0.35; // s (game time): a rival this close to driving onto the player's grenade, and its shot begins
const THROUGH = [2.5, 5.5]; // m: in the wreck's slow-motion shot a round flies on this far out the far side of it
const BOOM_SHAKE = 22; // m: an explosion this close shakes the camera
// online message kinds (the first two numbers of a `gun` message are [time, kind])
export const NET = { fire: 1, hit: 2, hp: 3, proj: 4, boom: 5 };
const W_ID = { mg: 0, rifle: 1, shotgun: 2, grenade: 3, rocket: 4, police: 5, gunner: 6 };
const HIT_FADE = 4; // 1/s: how fast the screen's red edges fade after a hit (half gone in 0.17 s)
// the player's own fire, felt (the user's feedback: shooting didn't feel like it hit anything):
// degrees the camera's view punches in per shot, by weapon (ChaseCamera.punch)
const KICK = { mg: 0.32, rifle: 0.85, shotgun: 2.2, rocket: 2.6, grenade: 0.5, mine: 0.3 };
const FEEL_ROUND = 0.12; // how hard a gun's round on the player is felt at most (flash, shake, shove, buzz): what a rival's was before 6 Dec
const TICK_GAP = 0.05; // s (game) between two hit ticks in the ears (a stream of rounds: one each, near enough)
const MUZZLE_MINE = 1.3; // x the size of the muzzle flashes on the player's own guns
const W_NAME = Object.fromEntries(Object.entries(W_ID).map(([k, v]) => [v, k]));

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _f = new THREE.Vector3();
const _q = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

const clamp = THREE.MathUtils.clamp;
const rand = (a, b) => a + Math.random() * (b - a);

/** Whether `v` is a police unit (the player's own or, online, somebody else's). */
const isPolice = (v) => !!v.police;
// (Dr. D, the Doomsday event's boss, has his own: race/Boss.js)
const toughOf = (v) => v.boss?.tough || TOUGH[v.kind === 'jeep' || v.kind === 'bike' ? v.kind : 'auto'];

export class Combat {
  /**
   * fx: GunFx (muzzle flashes, tracers); meshes: (name, opts) => a weapon's
   * Object3D (rockets, grenades in flight). Tests pass neither.
   */
  constructor(game, { fx = null, meshes = null } = {}) {
    this.game = game;
    this.fx = fx;
    this.meshes = meshes;
    this.feel = null; // (weapons/HitFeel.js: the player's blows, seen and heard; Game gives it one)
    this.projectiles = [];
    this.pool = { rocket: [], grenade: [], mine: [] };
    this.lock = null; // what the player's guns are locked on to (for the HUD's reticle)
    this.netT = 0;
    this.netHpT = 0;
    this.netShots = null;
    this.reset();
  }

  /**
   * Nothing in the air any more, and nobody mended (through the Doomsday portal
   * into the next world: race/Boss.js, Game._riftTo).
   */
  clearFlying() {
    for (const p of this.projectiles) this._dropProjectile(p);
    this.projectiles.length = 0;
    this.fx?.clear();
    this.lock = null;
    this._list = null;
  }

  /** A new race (or back to the menu): everyone mended, no pickups held, nothing in the air. */
  reset() {
    const g = this.game;
    this._clearHoles();
    for (const p of this.projectiles) this._dropProjectile(p);
    this.projectiles.length = 0;
    this.fx?.clear();
    this.feel?.clear();
    for (const v of g.vehicles || []) this.arm(v);
    for (const u of g.police?.pool || []) this.arm(u);
    this.lock = null;
    this._list = null;
    this.t = 0;
    this.netShots = null;
    this.sentHp = AUTO_HP;
    this.hitFlash = 0;
    this.lastHit = -99;
    this.mark = null; // the player's last round (or blast) to land: { v, seq, kill, heavy }, for the HUD's cross
    this.tickT = -9;
    this.ceaseT = 0; // s the guns go on firing into the player's wreck
    this.wrecker = null; // { v, weapon, target }: whoever shot a wreck to pieces (the player, or a rival in its shot), with what
    this.shotAt = new Map(); // online: when the player last hit each friend (their wreck is ours if it follows)
    // the rivals' guns' one rhythm (s of the burst going on, s of the breather), and whose turn it
    // is to spend a picked-up weapon on the player (special), s before the next may (gap)
    this.pack = { burst: 0, rest: 0, special: null, gap: 0 };
  }

  /** Full health and the plain guns. */
  arm(v) {
    const gun = v.model?.gunner;
    if (gun) Object.assign(gun, { want: 0, out: 0, firing: false, cool: 0 });
    if (gun?.throwNow) Object.assign(gun, { throwT: -1, released: false }); // (no grenade half thrown)
    gun?.reset?.(); // (a jeep's officer back in his seat, its windows wound up)
    v.hpMax = toughOf(v).hp;
    v.hp = v.hpMax;
    v.hpShowT = 0;
    v.wrecked = 0; // s left lying burning (0: not wrecked)
    v.mending = false;
    v.pending = 0; // damage the player's rounds on their way to it will do (one that will finish it: WreckCine.follow)
    this._mendPane(v);
    // (sight: s a rival has had the player in its sights; react: s it takes to open fire; lost: s since it lost them)
    v.arms = { weapon: 'mg', ammo: Infinity, cool: 0, heat: 0, hot: false, side: 0, trigger: false, hold: 0, target: null, burst: 0, rest: rand(1, 3), sight: 0, react: 0, lost: 0 };
  }

  get difficulty() {
    // (the Doomsday fight: its own Normal or Hard, race/Boss.js)
    if (this.game.boss) return this.game.boss.difficulty;
    // (online, the bots this browser drives for a Play Online room shoot as a Normal race's rivals do)
    return this.game.net ? 'normal' : this.game.settings?.difficulty || 'normal';
  }

  /**
   * Every vehicle in the line of fire: the race's autos and the police on the
   * road. Made once a frame (update), a list of its own: what walks it can't
   * have it rebuilt under its feet.
   */
  get targets() {
    return this._list || this._refresh();
  }

  _refresh() {
    const g = this.game;
    const list = [];
    for (const v of g.vehicles || []) if (!v.absent && !v.gone) list.push(v);
    for (const u of g.police?.drawn || []) if (!u.absent) list.push(u);
    // (Dr. D's Iron Twins, riding with him: rounds and rockets for him go into them, race/Boss.js)
    for (const t of g.boss?.decoys || []) list.push(t);
    this._list = list;
    return list;
  }

  // ------------------------------------------------------------ per frame
  /** dt: game time (slow motion in a cut scene); after the physics and syncModel. */
  update(dt, realDt = dt) {
    const g = this.game;
    this.t += dt;
    if (!g.player) return;
    this._refresh();
    const racing = g.state === 'race';
    const shot = g.crashes?.wreckCine?.active; // (a wreck's slow-motion shot: the player's own, or a rival's)
    this.lock = null;
    if (racing) this._hurtFx(dt);
    if (racing && !g.crashes?.cine && !shot) {
      this._playerGuns(dt);
      // (online: the Play Online bots this browser drives, g.ai, at the player as rivals are)
      if (!g.net || g.ai?.size) this._rivalGuns(dt);
      this._policeGuns(dt);
      if (!g.net) this._roadblockGrenades(dt);
      if (g.net) this._ghostGuns(dt);
    } else if (this.ceaseT > 0 && (g.state === 'wrecked' || shot)) {
      // just wrecked: whoever had it in their sights fires on into the wreck a moment
      // longer before letting up (the player's own: everybody who was; a rival's, in its
      // shot: the player alone)
      this.ceaseT -= dt;
      this._fireOn(dt, g.state === 'wrecked');
    } else this._holdFire();
    for (const v of this.targets) if (v.arms) this._fire(v, dt);
    this._stepProjectiles(dt);
    this._burn(dt);
    // (the guns, the officers and the rounds in the air keep to game time: in slow motion, slowly)
    for (const v of this.targets) {
      if (v.hpShowT > 0) v.hpShowT -= realDt;
      v.guns?.update(dt);
      const gunner = v.model?.gunner;
      if (!gunner) continue;
      gunner.update(dt); // (a jeep's officer, leaning out or ducking back in)
      // (a roadblock officer's grenade, out of his hand)
      if (gunner.released) {
        gunner.released = false;
        this._lob(v, gunner);
      }
    }
    // (fading away, not straight down: a stream of rounds keeps the edges red, rather than strobing them)
    this.hitFlash *= Math.exp(-realDt * HIT_FADE);
    if (this.hitFlash < 0.004) this.hitFlash = 0;
    this.fx?.update(dt, g.camera);
    this.feel?.update(realDt);
    if (g.net) this._netTick(dt);
  }

  /**
   * Between races, behind a cut scene, after a wreck, at an arrest: nobody's
   * finger on a trigger (an officer leaning out stays out, his rifle quiet).
   * keep: the one still firing into a wreck (_fireOn) is kept in mind.
   */
  _holdFire(keep = false) {
    const g = this.game;
    if (!keep) this.wrecker = null;
    for (const v of g.vehicles) if (v.arms) v.arms.trigger = false;
    for (const u of g.police?.units || []) {
      if (u.arms) u.arms.trigger = false;
      if (u.model?.gunner) u.model.gunner.firing = false;
    }
  }

  /**
   * A moment after a wreck: whoever shot it to pieces still at it (between
   * two bursts or not). all (the player's own): every other trigger as it
   * was too, an officer's rifle still going; else (a rival's, in its shot)
   * nobody else fires: the player's own auto is driving itself meanwhile.
   */
  _fireOn(dt, all) {
    const g = this.game;
    if (!all) this._holdFire(true);
    const w = this.wrecker;
    const u = w?.v;
    if (u?.arms && !u.wrecked && !u.crash && !u.absent) {
      if (w.weapon === 'gunner') {
        const gun = u.model?.gunner;
        if (gun && gun.out > 0.5 && !(gun.throwT >= 0)) gun.firing = true;
      } else if (['mg', 'police', 'rifle', 'shotgun'].includes(w.weapon) && u.arms.weapon === w.weapon) {
        u.arms.trigger = true;
        u.arms.target = w.target || g.player;
      }
    }
    const police = g.police;
    if (!all || !police?.units?.length) return;
    const cfg = police.online ? onlinePoliceGuns(police.level) : POLICE_GUNS[this.difficulty] || POLICE_GUNS.normal;
    for (const u of police.units) {
      const gun = u.model?.gunner;
      if (gun?.firing && !u.wrecked && u.arms) this._gunner(u, gun, dt, cfg);
    }
  }

  // ------------------------------------------------------------ triggers
  /** The stretch without fighting `v` is in or driving into (race/holdFire.js), or null. */
  _quiet(v) {
    return calmAt(this.game.track, v?.proj?.s, RUN_UP);
  }

  /** `o` is in one: nothing fired lands on it. */
  _spared(o) {
    return !!calmAt(this.game.track, o?.proj?.s);
  }

  /** The player's finger: the FIRE button (F, LB, the touch button), and what the guns lock on to. */
  _playerGuns() {
    const g = this.game;
    const p = g.player;
    const a = p.arms;
    if (!a) return;
    let live = !p.crash && !p.wrecked && !g.netMenu && !p.finished && g.state === 'race' && !g.autopilot;
    // (by a temple or under a gate: the trigger does nothing, and says why)
    this.quiet = this._quiet(p);
    if (this.quiet) {
      if (live && g.input?.fire && this.toldQuiet !== this.quiet) {
        this.toldQuiet = this.quiet;
        g.hud?.toast(`HOLD FIRE: ${this.quiet.name.toUpperCase()}`);
      }
      live = false;
    } else this.toldQuiet = null;
    a.trigger = live && !!g.input?.fire;
    const w = WEAPONS[a.weapon];
    a.target = live ? this._aim(p, w.cone ?? 0.25, w.range ?? 80, (o) => !this._spared(o)) : null;
    if (a.weapon === 'grenade' || a.weapon === 'mine') a.target = null; // (thrown back, laid behind: no lock ahead)
    this.lock = a.target;
    // (a rival, or a Play Online bot, with the player's guns on it from behind weaves to spoil the aim)
    if (a.trigger && a.target) g.ai?.get(a.target)?.underFire?.();
    // shooting at the police is an offence of its own (Police.firedOn): a chase, if there wasn't
    // one; in one, opening fire takes it up a level. (Online, somebody else's police too.)
    if (a.trigger && a.target?.police) g.police?.firedOn(a.target);
  }

  /**
   * The CPU rivals. With the player in front of it, in its sights, a rival
   * opens fire (the user's rule): a moment to react, then bursts for as long as
   * the player stays there, quicker, longer and truer the harder the race (the
   * nearest RIVAL_GUNS.shooters with a clear shot: never through another auto).
   * A weapon it picked up it fires as soon as it has the player in its sights,
   * and keeps firing till it's empty (the user's rule, 2026-12-06): the rifle
   * round after round, the shotgun shell after shell close up, rockets one after
   * the other, grenades back at the player right behind it. They never shoot at
   * each other (the user's rule: in single player every gun in the race is
   * turned on the player).
   */
  _rivalGuns(dt) {
    const g = this.game;
    const cfg = RIVAL_GUNS[this.difficulty] || RIVAL_GUNS.normal;
    // (a new player's starter races: the rivals hold their fire, progress/starter.js)
    const calm = (g.race && g.race.time < cfg.calm) || !!g.race?.starter;
    // (a player who keeps losing: longer breathers between bursts and weapon turns, progress/ease.js)
    const slow = 1 + EASE.guns * (g.race?.ease || 0);
    const p = g.player;
    const prey = p && !p.crash && !p.wrecked && !p.finished && !p.absent && !this._spared(p) ? p : null;
    const ready = (this._ready ||= []); // (rivals with the player in their guns' sights, ready to fire)
    const aside = (this._aside ||= []); // (online bots firing on someone else: Play Online)
    ready.length = 0;
    aside.length = 0;
    // (the rival whose turn it is with a picked-up weapon: done once it's empty, out of the race,
    // or has lost the player from its sights a moment; then the others wait RIVAL_GUNS.gap)
    const pack = this.pack;
    pack.gap -= dt;
    const turn = pack.special;
    if (turn && (turn.arms.weapon === 'mg' || turn.crash || turn.wrecked || turn.finished || !g.ai.has(turn) || turn.arms.lost > 0.6 || turn.arms.sight <= 0)) {
      pack.special = null;
      pack.gap = rand(cfg.gap[0], cfg.gap[1]) * slow;
    }
    for (const [v, drv] of g.ai) {
      const a = v.arms;
      if (!a) continue;
      // (Dr. D's own guns: on whoever is in front of him, after a lock-on, race/Boss.js)
      if (v.boss && !calm && !v.crash && !v.wrecked) {
        v.boss.guns(dt, a, prey);
        continue;
      }
      if (calm || v.crash || v.wrecked || v.finished || drv.calm || drv.lesson || v.boss || this._quiet(v)) {
        a.trigger = false;
        a.hold = 0;
        a.burst = 0;
        a.sight = 0;
        continue;
      }
      const w = WEAPONS[a.weapon];
      const special = a.weapon !== 'mg';
      // (a hot-headed driver is a little quicker to it, and slower to let up; a Play
      // Online bot by its character too: a gunner far more, a noob far less)
      const temper = (1.3 - 0.55 * drv.aggression) / (drv.gunMul || 1);
      a.share = 1;
      if (a.weapon === 'grenade' || a.weapon === 'mine') {
        // a grenade goes back at the player, right behind it, a mine down in its way: one after
        // the other while it's there
        const behind = prey && this._behind(v, a.weapon === 'mine' ? 34 : 24) === prey;
        a.target = null;
        if (!behind) {
          a.sight = 0;
          a.trigger = false;
          continue;
        }
        if (a.sight <= 0) a.react = rand(cfg.special[0], cfg.special[1]) * temper;
        a.sight += dt;
        a.trigger = a.sight >= a.react && this._turn(v);
        continue;
      }
      // (a rocket goes at the player anywhere well ahead, led at where it will be: it needn't be locked on)
      const arc = a.weapon === 'rocket' ? WEAPONS.rocket.arc : w.cone ?? 0.25;
      // (a round can't go through another auto, or a police unit, in the way: a rocket flies round)
      const onPlayer = prey && this._aim(v, arc, w.range ?? 80, (o) => o === prey) && (a.weapon === 'rocket' || this._clear(v, prey));
      // Play Online: with the player out of its sights, now and then another racer in
      // them (they go at each other too, most of all at the player); its guns only, and
      // never to finish anyone off (the operator's rule: they don't take each other down)
      const other =
        !onPlayer && g.net && v.netBot && (a.weapon === 'mg' || a.weapon === 'rifle')
          ? this._aim(v, w.cone ?? 0.25, Math.min(55, w.range ?? 80), (o) => o !== prey && !o.police && !o.ghost && o.hp > (o.hpMax || AUTO_HP) * 0.35)
          : null;
      const target = onPlayer ? prey : other;
      if (target) {
        a.hold = 0;
        a.lost = 0;
        const switched = !!a.target && a.target !== target;
        if (a.sight <= 0 || switched) {
          // (just got them in its sights: the first round goes as soon as it has reacted, a
          // weapon it picked up the soonest; someone other than the player takes it longer to bother with)
          const r = special && onPlayer ? cfg.special : cfg.react;
          a.react = rand(r[0], r[1]) * temper * (onPlayer ? 1 : 2.5);
          a.rest = 0;
          a.burst = 0;
          if (switched) a.sight = 0;
        }
        a.sight += dt;
        a.target = target;
        a.trigger = false;
        a.temper = temper;
        if (a.sight < a.react) continue;
        if (!onPlayer) aside.push(v);
        else if (special) {
          // a weapon it picked up: on the player till it's empty, as long as it has them
          // (the shotgun only close enough for it to tell)
          a.trigger = (a.weapon !== 'shotgun' || prey.pos.distanceTo(v.pos) < WEAPONS.shotgun.range * 0.8) && this._turn(v);
        } else ready.push(v);
        continue;
      }
      // the player out of its sights: it holds its fire (it shoots at the player and
      // nobody else). (A moment's grace: weaving out and straight back in buys no fresh reaction.)
      if ((a.lost += dt) > 0.6) a.sight = 0;
      a.burst = 0;
      a.rest = Math.min(a.rest, 0.3);
      a.target = null;
      a.trigger = false;
    }
    const burst = (v) => {
      const a = v.arms;
      const temper = a.temper;
      if (a.burst > 0) {
        a.burst -= dt;
        if (a.burst <= 0) a.rest = rand(cfg.rest[0], cfg.rest[1]) * temper * slow;
      } else if ((a.rest -= dt) <= 0) a.burst = rand(cfg.burst[0], cfg.burst[1]) / temper;
      a.trigger = a.burst > 0;
    };
    for (const v of aside) {
      v.arms.share = 0.5; // (light: a scrap on the way past, not a kill)
      burst(v);
    }
    // the pack's guns keep one rhythm between them (RIVAL_GUNS burst / rest): a burst, then
    // a breather for all of them, as one rival on the player's tail would. Each with its own,
    // a pack of them behind the player took turns and it was under fire all the time (every
    // round now hits as hard as the player's: 6 Dec)
    if (pack.burst > 0) {
      pack.burst -= dt;
      if (pack.burst <= 0) pack.rest = rand(cfg.rest[0], cfg.rest[1]) * slow;
    } else pack.rest -= dt;
    if (!ready.length) return;
    ready.sort((x, y) => x.pos.distanceToSquared(prey.pos) - y.pos.distanceToSquared(prey.pos));
    // (the nearest ready rival opens the next burst as soon as the breather is over; a hot head
    // keeps it going longer)
    if (pack.burst <= 0 && pack.rest <= 0) pack.burst = rand(cfg.burst[0], cfg.burst[1]) / ready[0].arms.temper;
    // the nearest few open up on the player (RIVAL_GUNS.shooters), and with it locked on
    // their rounds land (the user's call); the rest hold their fire till they're among them
    ready.forEach((v, k) => {
      const a = v.arms;
      a.trigger = k < cfg.shooters && pack.burst > 0;
      a.burst = a.trigger ? pack.burst : 0;
    });
  }

  /**
   * Nothing in the way between `v` and `target` that a round would hit first:
   * another auto or a police unit across the line of fire.
   */
  _clear(v, target) {
    const dx = target.pos.x - v.pos.x;
    const dz = target.pos.z - v.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 3) return true;
    const fx = dx / d;
    const fz = dz / d;
    for (const o of this.targets) {
      if (o === v || o === target || o.wrecked || o.absent) continue;
      if (Math.abs(o.pos.y - v.pos.y) > TARGET_DY) continue;
      const ox = o.pos.x - v.pos.x;
      const oz = o.pos.z - v.pos.z;
      const along = ox * fx + oz * fz;
      if (along < 1.5 || along > d - 1.5) continue;
      if (Math.abs(ox * fz - oz * fx) < (o.halfW ?? 0.7) + 0.35) return false;
    }
    return true;
  }

  /**
   * Whether it's `v`'s turn to spend a picked-up weapon on the player: one rival at a
   * time, and the next only RIVAL_GUNS.gap s after the last has done (an action game's
   * enemies take turns; every round hitting as hard as the player's, seven armed rivals
   * at once wrecked it in a minute). Play Online's bots too, since their rounds hit as hard (10 Dec).
   */
  _turn(v) {
    const pack = this.pack;
    if (pack.special === v) return true;
    if (pack.special || pack.gap > 0) return false;
    pack.special = v;
    return true;
  }

  /** x a CPU auto's round: 1 (a single-player rival's hits as hard as anyone's), a Play Online bot's BOT_GUNS (the same, since 10 Dec). */
  _botMul(v) {
    return v.netBot ? BOT_GUNS.damage : 1;
  }

  /**
   * The police after the player: they open fire as soon as a chase is on (the
   * user's rule), and keep firing for as long as they have a shot (the user's
   * rule, 2026-12-06: no breathers). Each unit with the player in front of it
   * fires its mounted guns; a jeep with the player alongside sends an officer out
   * of that window with a rifle (a roadblock's too), a bike's rider his pistol.
   */
  _policeGuns(dt) {
    const g = this.game;
    const police = g.police;
    const p = g.player;
    if (!police?.units?.length) return;
    const armed = police.active && !police.caught && !p.crash && !p.wrecked && !p.finished && !this._spared(p);
    const cfg = police.online ? onlinePoliceGuns(police.level) : POLICE_GUNS[this.difficulty] || POLICE_GUNS.normal;
    const engaged = (this._engaged ||= []); // (units with a shot at the player: [unit, dist, ahead, left])
    engaged.length = 0;
    for (const u of police.units) {
      const a = u.arms;
      if (!a) continue;
      const gun = u.model.gunner;
      const able = armed && u.mode !== 'leave' && !u.wrecked && u.spinT <= 0 && !this._quiet(u);
      a.weapon = 'police';
      a.trigger = false;
      a.target = null;
      // (a roadblock officer in the middle of throwing a grenade: his rifle's down, and
      // he stays out of that window until it's gone: _roadblockGrenades has him)
      if (gun?.throwT >= 0) {
        gun.firing = false;
        continue;
      }
      if (!able) {
        if (gun) gun.want = gun.firing = 0;
        continue;
      }
      // (no breathers: with a shot at the player they keep firing, as the player does, the user's rule)
      const dist = u.pos.distanceTo(p.pos);
      const seen = dist < cfg.range && Math.abs(u.pos.y - p.pos.y) < TARGET_DY && police._sees(u, p);
      // where the player is from the unit: ahead (its guns) or off to one side (the officer)
      const h = u.heading;
      const dx = p.pos.x - u.pos.x;
      const dz = p.pos.z - u.pos.z;
      const ahead = (dx * Math.sin(h) + dz * Math.cos(h)) / Math.max(1, dist);
      const left = dx * Math.cos(h) - dz * Math.sin(h); // (+: on the unit's left, its +x)
      // (its mounted guns: a jeep's, dead ahead; a bike has none)
      const inCone = !!u.guns && seen && ahead > Math.cos(POLICE_MG.cone);
      // a jeep's officer leaning out: anywhere but dead ahead, where the guns have it (forward at a slant, or back);
      // a bike's rider, his pistol raised: wherever his arm reaches from the saddle (rig.inArc)
      const pistol = gun?.weapon === 'pistol';
      let beside = !!gun && seen && dist < (pistol ? POLICE_PISTOL : POLICE_RIFLE).range && (pistol || ahead < 0.975);
      if (beside && pistol) {
        gun.aimAt(p.renderPos, u);
        beside = gun.inArc;
      }
      if (inCone || beside) engaged.push([u, dist, inCone, beside, left]);
      else if (gun) gun.want = gun.firing = 0;
    }
    // the nearest few of them shoot (POLICE_GUNS.shooters), the rest drive: a whole
    // squad firing at once would shoot a chase out in seconds
    engaged.sort((x, y) => x[1] - y[1]);
    engaged.forEach(([u, , inCone, beside, left], k) => {
      const a = u.arms;
      const gun = u.model.gunner;
      if (k >= cfg.shooters) {
        if (gun) gun.want = gun.firing = 0;
        return;
      }
      a.target = inCone ? p : null;
      a.trigger = inCone;
      if (gun) {
        gun.want = beside ? 1 : 0;
        if (beside) {
          if (gun.weapon !== 'pistol') gun.side = left >= 0 ? 0 : 1; // 0: the front passenger's window (left), 1: the rear right one
          gun.aimAt(p.renderPos, u);
          gun.firing = gun.out > 0.92;
        } else gun.firing = false;
        if (gun.firing) this._gunner(u, gun, dt, cfg);
      }
      a.accMul = cfg.acc;
      a.dmgMul = cfg.damage;
    });
  }

  /**
   * Online: everybody else's police, shooting at their own suspect as that racer's
   * browser says (UFLAG fire / gunner / gunnerFire). Seen here, nothing more: the
   * hits are theirs to take, in their own game.
   */
  _ghostGuns(dt) {
    const g = this.game;
    for (const u of g.police?.drawn || []) {
      const gh = u.ghost;
      if (!gh || u.absent || !u.arms) continue;
      const f = gh.flags | 0;
      const suspect = g.net?.byPid.get(gh.pid);
      const gun = u.model.gunner;
      if (gun) {
        gun.want = f & UFLAG.gunner ? 1 : 0;
        gun.side = f & UFLAG.gunnerRight ? 1 : 0;
        if (suspect && gun.want) gun.aimAt(suspect.renderPos, u);
      }
      if (!suspect || suspect.absent) continue;
      const a = u.arms;
      a.cool = Math.max(-0.05, a.cool - dt);
      if (f & UFLAG.fire && a.cool <= 0) {
        a.cool += 1 / POLICE_MG.rate;
        a.side ^= 1;
        this._seen(u, this.muzzle(u, a.side, _q), suspect, 0.6);
        u.guns?.kick(a.side);
      }
      if (gun && f & UFLAG.gunnerFire && gun.out > 0.9 && (gun.cool -= dt) <= 0) {
        gun.cool += 1 / (gun.weapon === 'pistol' ? POLICE_PISTOL : POLICE_RIFLE).rate;
        this._seen(u, gun.muzzle(_q), suspect, 0.32, 'gunner');
        gun.kick = 1;
      }
    }
  }

  /** A round seen fired (somebody else's): its flash, its tracer at `at`'s body, its sound; no hit counted. */
  _seen(v, from, at, flash, weapon = 'police') {
    const hit = Math.random() < 0.5;
    const local = this._bodyPoint(at, from, hit);
    const to = this._worldOf(at, local, new THREE.Vector3());
    const dir = _f.subVectors(to, from).normalize();
    this.fx?.flash(from, dir, flash);
    this.fx?.tracer(from, to, { target: hit ? at : null, local: hit ? local : null, onArrive: (p) => (hit ? this.game.particles?.sparks(p, 3) : this._miss(p)) });
    this._sound(weapon, from);
  }

  /** The officer leaning out of the window with a rifle, or a motorbike's rider with his pistol raised: at the player. */
  _gunner(u, gun, dt, cfg) {
    const W = gun.weapon === 'pistol' ? POLICE_PISTOL : POLICE_RIFLE;
    gun.cool -= dt;
    let n = 0;
    while (gun.cool <= 0 && n++ < MAX_SHOTS) {
      gun.cool += 1 / W.rate;
      const from = gun.muzzle(_q);
      const p = this.game.player;
      this._round(u, from, p, { weapon: 'gunner', damage: W.damage * cfg.damage, acc: cfg.acc * W.acc, range: W.range, flash: gun.weapon === 'pistol' ? 0.26 : 0.32, width: 0.05 });
      gun.kick = 1;
    }
  }

  /**
   * A roadblock's officers throwing grenades at the player (the user's rule): as
   * the player comes up to the block, and as it gets away past it, the nearest of
   * its jeeps (ROADBLOCK_GRENADES.throwers) send an officer out of the window on
   * the player's side to lob one at where the player will be when it comes down,
   * every few seconds. Rushing past them through the gap sets them all off again
   * at once. The grenades are for the player alone (_lob). Online has no roadblocks.
   */
  _roadblockGrenades(dt) {
    const g = this.game;
    const police = g.police;
    const rb = police?.roadblock;
    const p = g.player;
    if (!rb || !p?.proj) return;
    const cfg = ROADBLOCK_GRENADES[this.difficulty] || ROADBLOCK_GRENADES.normal;
    const armed = police.active && !police.caught && !p.crash && !p.wrecked && !p.finished && !p.absent && !this._quiet(p);
    // (through the gap: each of them turns and throws after the player, soon)
    const past = g.track.deltaS(rb.s, p.proj.s) > 0;
    const rushed = past && !rb.passed;
    rb.passed = past;
    const list = (this._throwers ||= []);
    list.length = 0;
    for (const u of rb.units) {
      const gun = u.model?.gunner;
      const a = u.arms;
      if (!gun?.throwNow || !a || !u.inUse || u.mode !== 'block' || u.wrecked || u.spinT > 0) continue;
      if (rushed) a.throwIn = Math.min(a.throwIn ?? 9, rand(0.1, 0.45));
      a.throwIn = (a.throwIn ?? rand(0.3, 1.2)) - dt;
      if (gun.throwT >= 0) {
        // (one on its way: out of that window until it's gone)
        gun.want = 1;
        gun.side = gun.shown;
        list.push([u, -1]);
      } else if (armed) {
        const d = u.pos.distanceTo(p.pos);
        // (the player still well out of reach: no need to lean out yet)
        if (d < cfg.reach + 40 && Math.abs(u.pos.y - p.pos.y) < TARGET_DY) list.push([u, d]);
      }
    }
    list.sort((x, y) => x[1] - y[1]);
    let n = 0;
    for (const [u, d] of list) {
      if (n++ >= cfg.throwers || d < 0) continue;
      const gun = u.model.gunner;
      const a = u.arms;
      // out of the window on the player's side, facing them
      const h = u.heading;
      const left = (p.pos.x - u.pos.x) * Math.cos(h) - (p.pos.z - u.pos.z) * Math.sin(h);
      gun.side = left >= 0 ? 0 : 1;
      gun.want = 1;
      gun.aimAt(p.renderPos, u);
      if (a.throwIn > 0 || gun.out < 0.9 || gun.shown !== gun.side) continue;
      // coming up to the block, it has to reach where they'll be (not yet: look again in a
      // moment); getting away past it, it goes after them anyway while they're near, short or not
      if (!lobAt(gun.hand(_v), (t, o) => this._ahead(t, o), cfg.reach, _w) && !(past && d < cfg.reach)) {
        a.throwIn = 0.2;
        continue;
      }
      gun.firing = false;
      gun.throwNow();
      a.throwIn = rand(cfg.every[0], cfg.every[1]);
      if (!rb.told) {
        rb.told = true;
        g.hud?.toast('GRENADES!', 'cop');
      }
    }
  }

  /**
   * A roadblock officer's grenade, as it leaves his hand: lobbed to come down where
   * the player will be (lobAt), a little off the mark (ROADBLOCK_GRENADES.miss),
   * going off a moment after it lands. It's the player's alone: nobody else sets it
   * off going by, and it hurts nobody else when it goes (_explode).
   */
  _lob(u, gun) {
    const g = this.game;
    const p = g.player;
    // (he's ducked back in, or it's all over: it goes no further than his hand)
    if (!p || g.state !== 'race' || !u.inUse || u.mode !== 'block' || gun.out < 0.5) return;
    const cfg = ROADBLOCK_GRENADES[this.difficulty] || ROADBLOCK_GRENADES.normal;
    const from = gun.hand(new THREE.Vector3());
    const at = new THREE.Vector3();
    let t = lobAt(from, (s, o) => this._ahead(s, o), cfg.reach, at);
    if (!t) {
      // (the player got away out of reach while he wound up: it falls short, after them)
      const dx = at.x - from.x;
      const dz = at.z - from.z;
      const k = Math.min(1, cfg.reach / (Math.hypot(dx, dz) || 1));
      at.x = from.x + dx * k;
      at.z = from.z + dz * k;
      t = clamp(LOB.s0 + Math.hypot(dx, dz) * k / LOB.perS, LOB.min, LOB.max);
    }
    const miss = cfg.miss * Math.sqrt(Math.random());
    const ang = Math.random() * Math.PI * 2;
    at.x += Math.cos(ang) * miss;
    at.z += Math.sin(ang) * miss;
    const vel = new THREE.Vector3((at.x - from.x) / t, (at.y + 0.15 - from.y) / t + 0.5 * 9.81 * t, (at.z - from.z) / t);
    this.projectiles.push({ kind: 'grenade', pos: from, vel, shooter: u, target: null, t: 0, mesh: this._projectileMesh('grenade'), spin: rand(-12, 12), remote: false, only: p, fuse: t + LOB.late, roll: LOB.roll, blast: cfg.blast });
    this._sound('throw', from);
  }

  /**
   * Where the player will be in t seconds, as an officer leads them: on along the
   * road at the speed they're going down it, round its bends, drifting across it
   * as they are (not off into the buildings in a straight line). out gets it.
   */
  _ahead(t, out) {
    const g = this.game;
    const p = g.player;
    const tr = g.track;
    const fr = tr.frameAt(p.proj.s, (this._fa ||= {}));
    const along = p.vx * fr.tx + p.vz * fr.tz;
    const across = p.vx * fr.rx + p.vz * fr.rz;
    const hw = tr.hwAt(tr.indexAt(p.proj.s + along * t));
    const d = clamp(p.proj.d + across * t * 0.5, -hw + 1, hw - 1);
    return tr.pointAt(p.proj.s + along * t, d, out);
  }

  /** The nearest vehicle right behind `v` within `range` metres (a grenade's target). */
  _behind(v, range) {
    const h = v.heading;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    let best = null;
    let bd = range;
    for (const o of this.targets) {
      if (o === v || o.crash || o.wrecked || Math.abs(o.pos.y - v.pos.y) > TARGET_DY) continue;
      const dx = o.pos.x - v.pos.x;
      const dz = o.pos.z - v.pos.z;
      const along = -(dx * fx + dz * fz);
      const lat = Math.abs(dx * fz - dz * fx);
      if (along < 2 || along > bd || lat > 3.5) continue;
      bd = along;
      best = o;
    }
    return best;
  }

  /**
   * What `v`'s guns lock on to: the vehicle nearest the middle of a cone `cone`
   * radians either side of straight ahead, within `range` m, that `ok` allows.
   */
  _aim(v, cone, range, ok = null) {
    const h = v.heading;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    const cosC = Math.cos(cone);
    let best = null;
    let bs = Infinity;
    for (const o of this.targets) {
      if (o === v || o.crash || o.wrecked || o.hp <= 0) continue;
      if (Math.abs(o.pos.y - v.pos.y) > TARGET_DY) continue;
      const dx = o.pos.x - v.pos.x;
      const dz = o.pos.z - v.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > range || d < 0.5) continue;
      const c = (dx * fx + dz * fz) / d;
      if (c < cosC) continue;
      if (ok && !ok(o)) continue;
      const score = Math.acos(Math.min(1, c)) / cone + (d / range) * 0.6;
      if (score < bs) {
        bs = score;
        best = o;
      }
    }
    return best;
  }

  // ------------------------------------------------------------ firing
  /** Pull the trigger on whatever `v` holds, as its rate allows. */
  _fire(v, dt) {
    const a = v.arms;
    a.cool = Math.max(-0.05, a.cool - dt);
    if (a.weapon === 'mg' && !cool(a, dt, a.trigger)) return;
    if (!a.trigger || v.crash || v.wrecked) return;
    if (a.weapon === 'police' && !v.guns) return;
    let n = 0;
    while (a.cool <= 0 && n++ < MAX_SHOTS) {
      const kind = a.weapon;
      const w = kind === 'police' ? { rate: POLICE_MG.rate } : kind === 'boss' ? v.boss?.gunCfg : WEAPONS[kind];
      if (!w) break;
      a.cool += 1 / w.rate;
      if (kind === 'mg') {
        heatUp(a);
        this._mg(v);
      } else if (kind === 'police') this._mg(v, { damage: POLICE_MG.damage * (a.dmgMul ?? 1), acc: a.accMul ?? 0.5, range: 70, weapon: 'police' });
      else if (kind === 'rifle') this._mg(v, { damage: WEAPONS.rifle.damage, acc: WEAPONS.rifle.acc, range: WEAPONS.rifle.range, weapon: 'rifle', both: true });
      else if (kind === 'boss') this._mg(v, { damage: w.damage, acc: w.acc, range: w.range, weapon: 'rifle' });
      else if (kind === 'shotgun') this._shotgun(v);
      else if (kind === 'grenade' || kind === 'rocket') this._launch(v, kind, a.target);
      else if (kind === 'mine') this._lay(v);
      if (v === this.game.player) this._kick(kind);
      if (kind === 'mg' && a.hot) break;
      if (kind !== 'mg' && kind !== 'police' && kind !== 'boss' && --a.ammo <= 0) {
        this._empty(v);
        break;
      }
    }
  }

  /** A special weapon used up: back to the guns. */
  _empty(v) {
    const a = v.arms;
    a.weapon = 'mg';
    a.ammo = Infinity;
    a.cool = Math.max(a.cool, 0.25);
    if (v === this.game.player) this.game.hud?.toast('GUNS', 'gun');
  }

  /** Where one of `v`'s muzzles is in the world now (side 0: its left gun). */
  muzzle(v, side, out) {
    const m = v.guns?.muzzles?.[side];
    const p = v.renderPos;
    const h = v.renderHeading;
    if (!m) return out.set(p.x, p.y + 1, p.z);
    const c = Math.cos(h);
    const s = Math.sin(h);
    return out.set(p.x + m.x * c + m.z * s, p.y + m.y, p.z - m.x * s + m.z * c);
  }

  /** One round from the mounted guns (or a rifle), the two sides by turns. */
  _mg(v, opts = {}) {
    const a = v.arms;
    a.side ^= 1;
    const from = this.muzzle(v, a.side, _q);
    const isRival = !v.isPlayer && !v.police;
    const cfg = RIVAL_GUNS[this.difficulty] || RIVAL_GUNS.normal;
    const w = WEAPONS.mg;
    // (a CPU rival's round hits as hard as the player's, the same gun (the user's rule): its aim
    // is the difficulty's; a Play Online bot's as it always was, BOT_GUNS; the police bring their own)
    const damage = (opts.damage ?? w.damage) * (isRival ? this._botMul(v) * (a.share ?? 1) : 1);
    const acc = (opts.acc ?? w.acc) * (isRival ? cfg.acc : 1);
    const flash = (opts.weapon === 'rifle' ? 0.5 : 0.62) * (v.isPlayer ? MUZZLE_MINE : 1);
    this._round(v, from, a.target, { weapon: opts.weapon || 'mg', damage, acc, range: opts.range ?? w.range, flash });
    v.guns?.kick(a.side);
    if (opts.both) {
      // (the rifle pickup fires from both guns at once: twice the noise, one round's damage each)
      a.side ^= 1;
      const f2 = this.muzzle(v, a.side, new THREE.Vector3());
      this._round(v, f2, a.target, { weapon: 'rifle', damage: damage * 0.5, acc, range: opts.range, flash: 0.45 });
    }
  }

  /**
   * One round from `from` at `target` (or straight ahead): hit or miss by the
   * odds (hitChance), drawn as a tracer that lands where it lands; the hit
   * counts when it gets there.
   */
  _round(v, from, target, { weapon, damage, acc, range, flash = 0.6, width = 0.1 }) {
    const g = this.game;
    const h = v.heading;
    const dir = _f.set(Math.sin(h), 0, Math.cos(h));
    let to;
    let hit = false;
    let local = null;
    if (target) {
      const tp = target.renderPos || target.pos;
      const dist = from.distanceTo(tp);
      // its speed across the line of fire
      const ax = (tp.x - from.x) / Math.max(1, dist);
      const az = (tp.z - from.z) / Math.max(1, dist);
      const cross = (target.vx - v.vx) * -az + (target.vz - v.vz) * ax;
      // (a player who keeps losing: a rival's rounds at them a little wilder, never weaker: progress/ease.js)
      const ease = target === g.player && !v.isPlayer && !v.police ? g.race?.ease || 0 : 0;
      hit = Math.random() < hitChance(acc * (1 - EASE.aim * ease), dist, range, cross);
      local = this._bodyPoint(target, from, hit);
      to = this._worldOf(target, local, new THREE.Vector3());
      dir.subVectors(to, from).normalize();
      if (!hit) {
        // a miss flies on past it, out to the end of the range
        to.addScaledVector(dir, Math.max(0, range - dist) * 0.6 + 4);
        local = null;
      }
    } else {
      // nothing locked: straight down the barrel, a little spread
      dir.x += (Math.random() - 0.5) * 0.03;
      dir.y += (Math.random() - 0.45) * 0.02;
      dir.z += (Math.random() - 0.5) * 0.03;
      dir.normalize();
      to = new THREE.Vector3().copy(from).addScaledVector(dir, range);
      // anything right in the way still gets it (the odds of a stray round)
      const o = this._inLine(v, from, dir, range);
      if (o && Math.random() < 0.55 * acc) {
        target = o.v;
        hit = true;
        local = this._bodyPoint(o.v, from, true);
        to = this._worldOf(o.v, local, new THREE.Vector3());
      }
    }
    const shooter = v;
    const victim = target;
    const fromC = from.clone();
    const dirC = hit ? dir.clone() : null;
    // the player's round that will finish a rival off (what those already on their way
    // to it will do counted first): its slow-motion shot rides in behind it from here
    let owed = 0;
    let last = false;
    if (hit && shooter === g.player && !g.net && this._rival(victim)) {
      owed = this._dmgOf(victim, damage, shooter);
      const left = victim.hp - (victim.pending || 0);
      victim.pending = (victim.pending || 0) + owed;
      last = left > 0 && left - owed <= 0;
    }
    // (the player's own: the flash drawn over the cab that would hide it, the streak a little wider)
    const mine = v === g.player;
    if (flash) this.fx?.flash(from, dir, flash, mine);
    this.fx?.tracer(from, to, {
      target: hit ? victim : null,
      local,
      width: mine ? width * 1.35 : width,
      onArrive: (at) => {
        if (owed) victim.pending = Math.max(0, (victim.pending || 0) - owed);
        if (hit) this._hit(victim, damage, shooter, weapon, at, fromC);
        else this._miss(at);
        // into the wreck a slow-motion shot is of (the round that wrecked it among
        // them): clean through the tin, and on
        const cine = g.crashes?.wreckCine;
        if (!dirC || !victim.wrecked || !cine?.active || cine.s.v !== victim) return 0;
        const on = rand(THROUGH[0], THROUGH[1]);
        this._through(at, dirC, on);
        return on;
      },
    });
    this._sound(weapon, from);
    if (g.net && (shooter === g.player || shooter.netBot)) this._netShot(weapon, to, shooter);
    if (last) g.crashes?.wreckCine?.follow?.(victim, this._roundHandle(fromC, victim, local));
  }

  /** Something in the way of a round fired straight ahead: { v, d } or null. */
  _inLine(v, from, dir, range) {
    let best = null;
    for (const o of this.targets) {
      if (o === v || o.crash || o.wrecked) continue;
      const dx = o.pos.x - from.x;
      const dz = o.pos.z - from.z;
      const along = dx * dir.x + dz * dir.z;
      if (along < 0 || along > range) continue;
      const lat = Math.abs(dx * dir.z - dz * dir.x);
      if (lat > (o.halfW ?? 0.7) + 0.35 || Math.abs(o.pos.y + 0.8 - (from.y + dir.y * along)) > 1.6) continue;
      if (!best || along < best.d) best = { v: o, d: along };
    }
    return best;
  }

  /** A point on the side of `o` facing `from` (its own frame), or near it for a miss. */
  _bodyPoint(o, from, onIt) {
    const p = o.renderPos || o.pos;
    const h = o.renderHeading ?? o.heading;
    const c = Math.cos(h);
    const s = Math.sin(h);
    const dx = from.x - p.x;
    const dz = from.z - p.z;
    // into its frame (+x its left, +z its nose)
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    const hw = (o.halfW ?? 0.7) * 0.92;
    const hl = ((o.circleOffset ?? 0.62) + (o.radius ?? 0.74)) * 0.85;
    const k = Math.max(Math.abs(lx) / hw, Math.abs(lz) / hl, 1e-3);
    const top = (o.bodyTop ?? 1.8) * 0.8;
    const out = new THREE.Vector3(lx / k + rand(-0.25, 0.25) * hw, rand(0.45, top), lz / k + rand(-0.3, 0.3) * hl);
    if (!onIt) {
      // a near miss: over it, or wide of it
      if (Math.random() < 0.5) out.y += rand(0.6, 1.6);
      else out.x += (Math.random() < 0.5 ? -1 : 1) * rand(1.2, 2.6);
    }
    return out;
  }

  _worldOf(o, local, out) {
    const p = o.renderPos || o.pos;
    const h = o.renderHeading ?? o.heading;
    const c = Math.cos(h);
    const s = Math.sin(h);
    return out.set(p.x + local.x * c + local.z * s, p.y + local.y, p.z - local.x * s + local.z * c);
  }

  /** A shotgun shell: a spread of pellets, deadly close, weak far off. */
  _shotgun(v) {
    const w = WEAPONS.shotgun;
    const a = v.arms;
    const target = a.target;
    const from = this.muzzle(v, (a.side ^= 1), _q).clone();
    const isRival = !v.isPlayer && !v.police;
    const cfg = RIVAL_GUNS[this.difficulty] || RIVAL_GUNS.normal;
    const dist = target ? from.distanceTo(target.pos) : w.range;
    const close = clamp(1 - (dist - w.close) / (w.range - w.close), 0.15, 1);
    for (let k = 0; k < w.pellets; k++) {
      const acc = w.acc * (isRival ? cfg.acc : 1) * (dist < w.close ? 1.05 : 0.8);
      this._round(v, from, target, { weapon: k ? 'pellet' : 'shotgun', damage: w.damage * close * (isRival ? this._botMul(v) : 1), acc, range: w.range, flash: k ? 0 : 0.85, width: 0.045 });
    }
    v.guns?.kick(a.side);
  }

  /** A rocket forward (steering a little toward `target`) or a grenade thrown back. */
  _launch(v, kind, target, net = null) {
    const g = this.game;
    const h = v.heading;
    const f = new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
    let pos;
    let vel;
    if (net) {
      pos = new THREE.Vector3(net[0], net[1], net[2]);
      vel = new THREE.Vector3(net[3], net[4], net[5]);
    } else if (kind === 'rocket') {
      pos = this.muzzle(v, (v.arms.side ^= 1), new THREE.Vector3());
      vel = f.clone().multiplyScalar(WEAPONS.rocket.speed).add(new THREE.Vector3(v.vx, 0, v.vz));
      if (target) {
        // at where it will be when the rocket gets there (its way across the shooter's, the flight time)
        const at = this._lead(target, pos, v, _q);
        const d = _v.subVectors(at, pos);
        d.y += 0.6;
        vel.copy(d.normalize().multiplyScalar(WEAPONS.rocket.speed)).add(_w.set(v.vx, 0, v.vz));
      }
      this.fx?.flash(pos, f, 0.9, v === g.player);
    } else {
      // over the shoulder, back down the road
      pos = new THREE.Vector3(v.pos.x, v.pos.y + 1.6, v.pos.z).addScaledVector(f, -1.2);
      vel = new THREE.Vector3(v.vx * 0.55, 4.8, v.vz * 0.55).addScaledVector(f, -7.5);
    }
    const mesh = this._projectileMesh(kind);
    const pr = { kind, pos, vel, shooter: v, target: kind === 'rocket' ? target : null, t: 0, mesh, spin: rand(-12, 12), remote: !!net };
    this.projectiles.push(pr);
    this._sound(kind === 'rocket' ? 'rocketLaunch' : 'throw', pos);
    if (g.net && !net && (v === g.player || v.netBot)) this._send(NET.proj, [W_ID[kind], ...this._r3(pos), ...this._r3(vel)], null, this._as(v));
    // the player's rocket, locked on a rival it will finish: its slow-motion shot rides in behind it
    if (kind === 'rocket' && v === g.player && !net && !g.net && this._rival(target) && target.hp - (target.pending || 0) <= this._dmgOf(target, WEAPONS.rocket.damage, v)) {
      g.crashes?.wreckCine?.follow?.(target, this._projHandle(pr, target));
    }
  }

  /**
   * A mine laid on the road behind `v` (WEAPONS.mine): it sits there, its lamp blinking
   * once it's armed, and goes off under whoever drives over it (_stepProjectiles); a
   * rival's under the player alone (they're all turned on the player, never on each other).
   */
  _lay(v) {
    const g = this.game;
    const W = WEAPONS.mine;
    const h = v.heading;
    const pos = new THREE.Vector3(v.pos.x - Math.sin(h) * W.back, v.pos.y, v.pos.z - Math.cos(h) * W.back);
    const pj = { index: v.proj?.index ?? -1, s: 0, d: 0, y: 0 };
    g.track.project(pos.x, pos.z, pj.index, pj, v.pos.y);
    pos.y = pj.y + 0.01;
    const mesh = this._projectileMesh('mine');
    if (mesh) mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
    const rival = !v.isPlayer && !v.police && !v.remote;
    this.projectiles.push({ kind: 'mine', pos, vel: new THREE.Vector3(), shooter: v, target: null, t: 0, mesh, spin: 0, remote: false, only: rival ? g.player : null, pj });
    this._sound('throw', pos);
  }

  /**
   * Where `target` will be by the time a rocket from `from` gets to it: moved on by
   * its own speed (less the shooter's, which the rocket keeps: `shooter`, or its
   * velocity `vel` once in flight) over the flight time.
   */
  _lead(target, from, shooter, out, vel = null) {
    const tp = target.renderPos || target.pos;
    const speed = vel ? Math.max(20, Math.hypot(vel.x, vel.z)) : WEAPONS.rocket.speed;
    const t = Math.min(1.5, tp.distanceTo(from) / speed);
    const sx = shooter && !vel ? shooter.vx : 0;
    const sz = shooter && !vel ? shooter.vz : 0;
    return out.set(tp.x + ((target.vx || 0) - sx) * t, tp.y, tp.z + ((target.vz || 0) - sz) * t);
  }

  _projectileMesh(kind) {
    if (!this.meshes) return null;
    const m = this.pool[kind].pop() || this.meshes(kind, { scale: kind === 'rocket' ? 1.15 : kind === 'mine' ? 1 : 1.5 });
    if (!m.parent) this.game.scene.add(m);
    m.visible = true;
    return m;
  }

  _dropProjectile(p) {
    if (!p.mesh) return;
    p.mesh.visible = false;
    this.pool[p.kind].push(p.mesh);
    p.mesh = null;
  }

  _stepProjectiles(dt) {
    const g = this.game;
    const tr = g.track;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dt;
      let boom = null;
      if (p.kind === 'rocket') {
        const W = WEAPONS.rocket;
        if (p.target && !p.target.crash && !p.target.wrecked) {
          // steer toward where it's going to be, no harder than its fins allow
          const want = _v.subVectors(this._lead(p.target, p.pos, null, _q, p.vel), p.pos);
          want.y += 0.6;
          const sp = p.vel.length();
          want.normalize();
          const cur = _w.copy(p.vel).divideScalar(sp || 1);
          const ang = Math.acos(clamp(cur.dot(want), -1, 1));
          if (ang > 1e-3) {
            const k = Math.min(1, (W.turn * dt) / ang);
            cur.lerp(want, k).normalize();
            p.vel.copy(cur.multiplyScalar(sp));
          }
        }
        p.pos.addScaledVector(p.vel, dt);
        // a trail of smoke and the motor's flame
        if (Math.random() < Math.min(1, dt * 70)) g.particles?.smokePuff(_v.copy(p.pos).addScaledVector(p.vel, -0.012), _w.set(0, 0, 0), false);
        g.particles?.nitroFlame(p.pos, _f.copy(p.vel).normalize().negate(), _w.set(0, 0, 0));
        if (p.t > W.life) boom = p.pos;
      } else if (p.kind === 'mine') {
        // a mine: lying where it was laid, its lamp blinking once it's armed; past its life, gone
        const W = WEAPONS.mine;
        if (p.t > W.life) {
          this._dropProjectile(p);
          this.projectiles.splice(i, 1);
          continue;
        }
        const lamp = p.mesh?.userData.lamp;
        if (lamp) lamp.visible = p.t > W.arm && (p.t * 2.2) % 1 < 0.35;
        if (p.t > W.arm) {
          for (const o of this.targets) {
            if (o === p.shooter || o.wrecked || o.crash || o.absent || (p.only && o !== p.only)) continue;
            const dy = o.pos.y - p.pos.y;
            if (dy < -0.4 || dy > 0.8) continue;
            const r = (o.radius ?? 0.7) * 0.85;
            const off = o.circleOffset ?? 0.6;
            const fx = Math.sin(o.heading);
            const fz = Math.cos(o.heading);
            for (const ca of [-1, 0, 1]) {
              const dx = o.pos.x + fx * off * ca - p.pos.x;
              const dz = o.pos.z + fz * off * ca - p.pos.z;
              if (dx * dx + dz * dz < r * r) {
                boom = p.pos;
                p.direct = o;
                break;
              }
            }
            if (boom) break;
          }
        }
        if (p.mesh) p.mesh.position.copy(p.pos);
        if (boom) {
          this._dropProjectile(p);
          this.projectiles.splice(i, 1);
          this._explode(p.pos.clone(), 'mine', p.shooter, p.direct, p);
        }
        continue;
      } else {
        // a grenade: thrown, falling, bouncing down the road
        p.vel.y -= 9.81 * dt;
        p.pos.addScaledVector(p.vel, dt);
        if (p.t > (p.fuse ?? WEAPONS.grenade.fuse)) boom = p.pos;
        // the player's, with a rival about to drive onto it that it will finish: its
        // slow-motion shot from here, the camera on it as the rival comes
        if (!p.watched && p.shooter === g.player && !p.remote && !p.only && !g.net) this._watch(p);
      }
      // the road under it, the kerb walls beside it
      const pj = (p.pj ||= { index: 0, s: 0, d: 0, y: 0 });
      tr.project(p.pos.x, p.pos.z, pj.index || -1, pj, p.pos.y);
      // (flying into a stretch without fighting: it burns out in the air, and nothing goes off)
      if (calmAt(tr, pj.s)) {
        g.particles?.smokePuff?.(p.pos, _w.set(0, 0.6, 0), false);
        this._dropProjectile(p);
        this.projectiles.splice(i, 1);
        continue;
      }
      const groundY = pj.y;
      const wall = tr.wallL ? (pj.d < 0 ? tr.wallL : tr.wallR)[pj.index] : tr.hwAt(pj.index) + 4;
      if (p.pos.y < groundY + 0.12) {
        if (p.kind === 'rocket') boom = p.pos;
        else {
          p.pos.y = groundY + 0.12;
          p.vel.y = Math.abs(p.vel.y) * 0.38;
          p.vel.x *= p.roll ?? 0.72;
          p.vel.z *= p.roll ?? 0.72;
          if (Math.abs(p.vel.y) > 1) this._sound('bounce', p.pos);
        }
      }
      if (Math.abs(pj.d) > wall + 0.6) {
        if (p.kind === 'rocket') boom = p.pos;
        else {
          // off the kerb wall: back toward the road
          const n = Math.sign(pj.d);
          const fr = tr.frameAt(pj.s, this._fr || (this._fr = {}));
          const vn = p.vel.x * fr.rx * n + p.vel.z * fr.rz * n;
          if (vn > 0) {
            p.vel.x -= 1.6 * vn * fr.rx * n;
            p.vel.z -= 1.6 * vn * fr.rz * n;
          }
        }
      }
      // touching a vehicle (not the one it came from, at first)
      if (!boom && p.t > (p.kind === 'rocket' ? 0.06 : 0.2)) {
        for (const o of this.targets) {
          if ((o === p.shooter && p.t < 0.6) || o.wrecked || (p.only && o !== p.only)) continue; // (one meant for the player: nobody else sets it off)
          const dx = o.pos.x - p.pos.x;
          const dz = o.pos.z - p.pos.z;
          const dy = p.pos.y - o.pos.y;
          if (dy < -0.3 || dy > (o.bodyTop ?? 1.8) + 0.3) continue;
          const r = (o.circleOffset ?? 0.6) + (o.radius ?? 0.7) * 0.9;
          if (dx * dx + dz * dz < r * r) {
            boom = p.pos;
            p.direct = o;
            break;
          }
        }
      }
      if (p.mesh) {
        p.mesh.position.copy(p.pos);
        if (p.kind === 'rocket') p.mesh.lookAt(_v.copy(p.pos).add(p.vel));
        else p.mesh.rotation.x += p.spin * dt;
      }
      if (boom) {
        this._dropProjectile(p);
        this.projectiles.splice(i, 1);
        // (a friend's rocket online: theirs is the one that counts, our copy just goes off)
        if (!p.remote) this._explode(p.pos.clone(), p.kind, p.shooter, p.direct, p);
        else this._boomFx(p.pos.clone(), p.kind);
      }
    }
  }

  /**
   * A rocket or grenade going off: everyone near it hurt (the one it hit most), and
   * the fireball. pr: the projectile, if it was meant for one vehicle alone (only: a
   * roadblock's grenade, for the player) and hits as hard as its blast says.
   */
  _explode(at, kind, shooter, direct = null, pr = null) {
    const g = this.game;
    const w = WEAPONS[kind];
    this._boomFx(at, kind);
    if (g.net && (shooter === g.player || shooter?.netBot)) this._send(NET.boom, [W_ID[kind], ...this._r3(at)], null, this._as(shooter));
    // (a CPU rival's rocket or grenade hits as hard as the player's (a Play Online bot's as it
    // always did), and only the player: the rivals' guns are all turned on the player, never on each other)
    const rival = !!shooter && !shooter.isPlayer && !shooter.police && !shooter.remote;
    const only = pr?.only || null;
    const scale = only ? pr.blast ?? 1 : rival && shooter.netBot ? BOT_GUNS.blast : 1;
    for (const o of this.targets) {
      if (o.wrecked || (only && o !== only) || (rival && o !== shooter && !o.isPlayer && !o.police && this.game.ai?.has(o))) continue;
      const d = Math.max(0, o.pos.distanceTo(at) - 0.8);
      let dmg = blastAt(w.splash ?? w.damage, w.radius, d);
      if (o === direct) dmg = Math.max(dmg, w.damage);
      dmg *= scale;
      if (dmg <= 0) continue;
      // knocked about by it
      if (!o.remote && !o.crash && !o.fixed) {
        const push = (1 - d / w.radius) * (o.police ? 2.5 : 6);
        const nx = (o.pos.x - at.x) / Math.max(0.5, d + 0.8);
        const nz = (o.pos.z - at.z) / Math.max(0.5, d + 0.8);
        o.vx += nx * push;
        o.vz += nz * push;
        o.upset = Math.max(o.upset || 0, 0.8 * (1 - d / w.radius));
        if (kind === 'mine' && !o.police) {
          // from under it: up off the road, and round by where it went off under it
          knock(o, at.x - o.pos.x, at.z - o.pos.z, nx, nz, push * 1.6);
          if (!o.air && o === direct) {
            o.air = true;
            o.airTime = 0;
            o.vy = Math.max(o.vy || 0, 4.2);
          }
        } else o.yawKick = (o.yawKick || 0) + (Math.random() - 0.5) * 2.4 * (1 - d / w.radius);
      }
      this._hit(o, dmg, shooter, kind, at, at, true);
    }
  }

  _boomFx(at, kind) {
    const g = this.game;
    const big = kind === 'rocket' ? 1.25 : 1.05;
    g.particles?.fireball(at, _v.set(0, 0, 0), big);
    g.particles?.dustCloud(_w.set(at.x, at.y - 0.3, at.z), 16, big);
    g.particles?.sparks(at, 28);
    const near = g.crashes?._near?.(at) || { vol: 1, pan: 0, d: 0 };
    if (near.vol > 0.05) {
      const pp = g.post?.params;
      if (pp) {
        pp.flash = Math.max(pp.flash, 0.22 * near.vol);
        pp.flashColor.setRGB(1, 0.75, 0.45);
      }
    }
    if (near.d < BOOM_SHAKE) g.chase?.addShake(0.7 * (1 - near.d / BOOM_SHAKE));
    if (near.d < 30 && g.state === 'race') g.haptics?.pulse(0.6 * (1 - near.d / 30), 0.5, 220);
    g.audio?.explosion?.(big, near.vol, near.pan);
    if (near.vol > 0.25) g.hud?.comic(bang(g.track, 'blast'), at, g.camera, g.width, g.height, '#ff8a3d');
  }

  // -------------------------------------------------------------- damage
  /** A round (or a blast) landed on `o`. */
  _hit(o, amount, shooter, weapon, at, from, blast = false) {
    const g = this.game;
    if (!o || this._spared(o)) return;
    if (o.wrecked || o.hp <= 0) {
      // (a round into a wreck: sparks off the tin, nothing left to take)
      if (!blast && at) this._ricochet(o, at);
      return;
    }
    // (Dr. D's Iron Ward or his open portal: everything glances off, race/Boss.js; the dome
    // flares, and the first of a run of them says so, so it's seen not to count)
    if (o.boss?.blocks()) {
      if (!blast && at) this._ricochet(o, at);
      o.boss.glance?.();
      if (shooter === g.player && at && this.t - (this.glancedT ?? -9) > 1.5) g.hud?.comic('BLOCKED!', at, g.camera, g.width, g.height, '#9dffc3');
      if (shooter === g.player) this.glancedT = this.t;
      o.hpShowT = SHOW_HP;
      return;
    }
    this._crack(o, at, amount, blast, from);
    const mine = shooter === g.player && o !== g.player;
    if (mine) this._impact(o, at, from, blast, amount, weapon);
    if (!blast) {
      if (!mine) g.particles?.sparks(at, o.police ? 3 : 4);
      const near = g.crashes?._near?.(at);
      if (near?.vol > 0.08) g.audio?.bulletHit?.(o.police ? 'heavy' : 'tin', near.vol, near.pan);
    }
    o.hpShowT = SHOW_HP;
    // the player firing on the police: an offence (Police.firedOn; online, a friend's police
    // too: a case of the player's own)
    if (o.police && shooter === g.player) g.police?.firedOn(o);
    // somebody else's: their browser keeps their health; we pass the hit on
    if (o.remote) {
      if (shooter === g.player || shooter?.netBot) this._netHit(o, amount, weapon, at, shooter);
      return;
    }
    if (o.ghost) return; // (a friend's police: in their browser, not ours)
    let dmg = this._dmgOf(o, amount, shooter);
    // (a Play Online bot's rounds on anyone but the player: a scrap, never the end of them)
    if (shooter?.netBot && o !== g.player) dmg = Math.min(dmg, Math.max(0, o.hp - (o.hpMax || AUTO_HP) * 0.25));
    o.hp = Math.max(0, o.hp - dmg);
    // (one of Dr. D's Iron Twins: broken when its health is gone, nothing wrecked)
    if (o.decoy) {
      if (o.hp <= 0) o.decoy.popTwin(o);
      return;
    }
    if (o.boss && dmg > 0) o.boss.hit(dmg);
    if (o === g.player) this._playerHit(dmg, shooter, at, blast);
    if (o.hp <= 0) this._wreck(o, shooter, at, from, weapon);
  }

  /**
   * The player's grenade `p` in the road: a rival about to drive onto it (in
   * GRENADE_SEEN s) that it will finish? Then its slow-motion shot begins, the
   * camera on the grenade as the rival comes (WreckCine.follow).
   */
  _watch(p) {
    const g = this.game;
    if (g.crashes?.wreckCine?.active) return;
    for (const o of this.targets) {
      if (!this._rival(o)) continue;
      if (this._grenadeContact(p, o) > GRENADE_SEEN) continue;
      if (o.hp - (o.pending || 0) > this._dmgOf(o, WEAPONS.grenade.damage, p.shooter)) continue;
      p.watched = true;
      g.crashes?.wreckCine?.follow?.(o, this._projHandle(p, o));
      return;
    }
  }

  /** What `amount` takes off `o`'s health, fired by `shooter` (its gun upgrade, the player's armour, the police's toughness). */
  _dmgOf(o, amount, shooter) {
    const gun = shooter?.stats?.gun ?? 1;
    const armour = o.stats?.armour ?? 1;
    // (the rival in a lesson to shoot at takes a little more from the player's: race/Lessons.js)
    const lesson = shooter?.isPlayer ? o.lessonTaken || 1 : 1;
    return damageOf(amount, { gun: shooter?.isPlayer ? gun : 1, armour: o.isPlayer ? armour : 1, taken: toughOf(o).taken * lesson });
  }

  /** A CPU rival, up and racing (single player: anything not the player's, a friend's or the police). */
  _rival(o) {
    return !!o && !o.isPlayer && !o.police && !o.remote && !o.ghost && !o.decoy && !o.wrecked && !o.crash && o.hp > 0;
  }

  /**
   * The player's round on its way from `from` to its mark `local` on `target`
   * (it lands as its tracer gets there: ROUND_SPEED): where it is now, which
   * way it's going, game seconds left. A slow-motion shot rides in behind it.
   */
  _roundHandle(from, target, local) {
    const t0 = this.t;
    const mark = new THREE.Vector3();
    const way = new THREE.Vector3();
    const where = () => this._worldOf(target, local, mark);
    const flown = () => (this.t - t0) * ROUND_SPEED;
    return {
      kind: 'round',
      pos: (out) => {
        const d = way.subVectors(where(), from);
        const dist = d.length() || 1;
        return out.copy(from).addScaledVector(d, Math.min(dist + 6, flown()) / dist);
      },
      dir: (out) => out.subVectors(where(), from).normalize(),
      left: () => Math.max(0, (where().distanceTo(from) - flown()) / ROUND_SPEED),
      get gone() {
        return false; // (a round always gets there: left() says when)
      },
    };
  }

  /** The same, for a rocket in flight at `target`, or a grenade `target` is about to drive onto. */
  _projHandle(pr, target) {
    const self = this;
    return {
      kind: pr.kind,
      pos: (out) => out.copy(pr.pos),
      // (a rocket along its flight; a grenade lying in the road: toward the rival coming at it)
      dir: (out) => (pr.kind === 'rocket' ? out.copy(pr.vel) : out.set(target.pos.x - pr.pos.x, 0, target.pos.z - pr.pos.z)).normalize(),
      left: () => {
        if (!self.projectiles.includes(pr)) return 0;
        const tp = target.renderPos || target.pos;
        if (pr.kind === 'rocket') return Math.max(0, tp.distanceTo(pr.pos) - 1.2) / Math.max(10, pr.vel.length());
        return self._grenadeContact(pr, target);
      },
      get gone() {
        return !self.projectiles.includes(pr);
      },
    };
  }

  /**
   * Game seconds till `o` drives onto grenade `pr` (Infinity: it won't, not on
   * the way it's going, or not before the grenade goes off by itself).
   */
  _grenadeContact(pr, o) {
    const rx = pr.pos.x - o.pos.x;
    const rz = pr.pos.z - o.pos.z;
    const wx = o.vx - pr.vel.x;
    const wz = o.vz - pr.vel.z;
    const w = Math.hypot(wx, wz);
    if (w < 2) return Infinity;
    const along = (rx * wx + rz * wz) / w; // (how far it has to go to get level with it)
    const miss = Math.abs(rx * wz - rz * wx) / w; // (and how far to one side it would pass)
    const reach = (o.circleOffset ?? 0.6) + (o.radius ?? 0.7) * 0.9;
    if (along <= 0 || miss > (o.halfW ?? 0.7) + 0.3) return Infinity;
    const t = Math.max(0, along - reach) / w;
    return t < (pr.fuse ?? WEAPONS.grenade.fuse) - pr.t ? t : Infinity;
  }

  /** A round striking a wreck: sparks, and the clank, if anyone's near enough to hear it. */
  _ricochet(o, at) {
    const g = this.game;
    g.particles?.sparks(at, o.police ? 3 : 5);
    const near = g.crashes?._near?.(at);
    if (near?.vol > 0.08) g.audio?.bulletHit?.(o.police ? 'heavy' : 'tin', near.vol, near.pan);
  }

  /**
   * A round gone clean through the player's wreck (its slow-motion shot):
   * out of the far side of the tin, a spit of sparks and glass.
   */
  _through(at, dir, metres) {
    const g = this.game;
    const out = _w.copy(at).addScaledVector(dir, Math.min(1.5, metres));
    g.particles?.sparks(out, 3);
    g.crashes?.debris?.scatter(g.track, 'glass', out, _v.copy(dir).multiplyScalar(9), 3, [GLASS], { spread: 1.6, up: 1.5, size: 0.9, along: 1 });
  }

  /**
   * One of the player's own rounds (or blasts) landing on `o`, alive: what makes
   * a hit feel like one (the user's feedback: shooting didn't, before). A flash
   * where it struck, sized so a hit down the road still reads; a fan of sparks
   * thrown back off the metal; the body shuddering under it (an auto's nose
   * slewed a touch, on its springs); a tick in the ears that climbs as it
   * weakens; and the cross on the screen (this.mark, ui/hud.js). A blast has
   * its own fireball: just the tick and the cross.
   */
  _impact(o, at, from, blast = false, amount = 0, weapon = 'mg') {
    const g = this.game;
    const heavy = !!o.police;
    this.feel?.hit(o, at, from, { dmg: Math.min(o.hp, this._dmgOf(o, amount, g.player)), blast, weapon });
    if (at && !blast) {
      const cam = g.camera?.position;
      const d = cam ? cam.distanceTo(at) : 20;
      const dir = from ? _f.subVectors(at, from) : _f.set(Math.sin(o.heading), 0, Math.cos(o.heading));
      if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
      dir.normalize();
      this.fx?.impact?.(at, 0.32 + d * 0.021, heavy);
      g.particles?.hitSparks?.(at, dir, heavy ? 6 : 8, Math.min(2.4, 0.8 + d / 28));
      if (!o.remote && !o.ghost && !o.crash) {
        o.yawKick = (o.yawKick || 0) + (Math.random() < 0.5 ? -1 : 1) * (heavy ? 0.03 : 0.08);
        if (!heavy) o.suspVel = (o.suspVel || 0) - 0.3;
      }
    }
    if (this.t - this.tickT > TICK_GAP || blast) {
      this.tickT = this.t;
      g.audio?.hitConfirm?.(heavy, o.hpMax ? 1 - Math.max(0, o.hp) / o.hpMax : 0, this.feel?.count() || 1);
    }
    this.mark = { v: o, seq: (this.mark?.seq || 0) + 1, kill: false, heavy };
  }

  /**
   * The player's fire has just wrecked `o`: a red cross and a ring on the
   * screen, a deep thud and a bell whatever the distance, the camera and the
   * pad shaken, and (unless its slow-motion shot is taking over) the action
   * all but stopping for a moment (Game.hitStop).
   */
  _killFx(o, shot = false) {
    const g = this.game;
    this.mark = { v: o, seq: (this.mark?.seq || 0) + 1, kill: true, heavy: !!o.police };
    g.audio?.killConfirm?.(!!o.police);
    this.feel?.kill(o);
    g.chase?.addShake?.(0.3);
    g.haptics?.pulse?.(0.6, 0.85, 240);
    if (!shot) g.hitStop?.();
  }

  /** The player's own shot going off (kind: mg, rifle, shotgun, rocket, grenade): the view punches in, the gun thumps. */
  _kick(kind) {
    const g = this.game;
    g.chase?.punch?.(KICK[kind] ?? 0.4);
    g.audio?.gunThump?.(kind);
  }

  /**
   * The player took a hit, and feels it (the user's call: being shot has to
   * land): the screen's red edge and a shake by how hard, sparks and bits of
   * paint off the tin where it struck, a hole left in the bodywork, the auto
   * knocked a little off its line away from the shot, a clang on top of the
   * ping, the pad's buzz.
   */
  _playerHit(dmg, shooter, at, heavy = false) {
    const g = this.game;
    const v = g.player;
    // how hard it's felt: a round from the guns as a round always was (the user, 6 Dec: when
    // a rival's rounds came to hit as hard as the player's, ten times what they did, each one
    // flashed, shook, shoved and clanged like a crash: "earlier was better"); a blast (heavy),
    // or a friend's round online, by what it took
    const feel = heavy ? dmg : Math.min(dmg, FEEL_ROUND);
    // (by how hard: under fire the rounds come in streams of small ones, now they land)
    this.hitFlash = Math.min(1, this.hitFlash + 0.12 + feel * 0.16);
    this.lastHit = this.t;
    g.rewards?.scratch();
    g.chase?.addShake(Math.min(0.6, 0.06 + feel * 0.07));
    // (a blast, or a friend's heavy round: a wiggle of the view too; a stream of rounds never builds one)
    if (heavy) g.chase?.wiggle?.(Math.min(0.9, 0.25 + feel * 0.04), shooter?.pos ? g._sideOf?.(v, shooter.pos) || 0 : 0);
    // where it came from, flattened (for the sparks' spray and the shove)
    let dx = 0, dz = 0;
    if (at && shooter?.pos) {
      dx = at.x - shooter.pos.x;
      dz = at.z - shooter.pos.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
    }
    if (at) {
      // (streaks of fire thrown back off the tin: lines, not dots)
      g.particles?.hitSparks?.(at, new THREE.Vector3(-dx, 0.4, -dz), 14, 1.2);
      // (a heavy round or a blast: a puff of smoke off the hit; the auto's own smoke comes as its health runs low)
      if (feel >= 3) g.particles?.smokePuff?.(at, new THREE.Vector3(v.vx * 0.5, 0.8, v.vz * 0.5), false);
      this._hole(v, at);
    }
    // the shove: off its line, away from the shot (a round's a tap, a burst a push)
    if (dx || dz) {
      const k = Math.min(1.4, 0.18 + feel * 0.16);
      v.vx += dx * k;
      v.vz += dz * k;
    }
    if (feel >= 1) g.audio?.impact?.('metal', Math.min(8, 2 + feel * 1.5), 0.9, 0);
    if (g.state === 'race' && this.t - (this.buzzT ?? -9) > 0.1) {
      this.buzzT = this.t;
      g.haptics?.pulse(Math.min(0.9, 0.18 + feel * 0.08), 0.35, 80);
    }
    if (this.sentHp - g.player.hp > 0) this._hpDirty = true;
  }

  /**
   * A bullet hole where a round struck the player's auto: a dark hole with a
   * ring of bare metal round it, on the bodywork's nearest face, staying for
   * the race (the oldest go past HOLES).
   */
  _hole(v, at) {
    const ch = v.model?.chassis;
    if (!ch) return;
    const p = ch.worldToLocal(_v.copy(at));
    // the body as a box (half-widths): the hole on the face it is nearest
    const B = { x: 0.69, y0: 0.3, y1: 1.78, z0: -1.46, z1: 0.95 };
    const fx = Math.abs(p.x) / B.x;
    const fz = p.z > 0 ? p.z / B.z1 : p.z / B.z0;
    const fy = (p.y - B.y0) / (B.y1 - B.y0);
    let n;
    if (fx >= fz && fx >= fy) {
      p.x = Math.sign(p.x || 1) * (B.x + 0.004);
      n = [Math.sign(p.x), 0, 0];
    } else if (fz >= fy) {
      p.z = p.z > 0 ? B.z1 + 0.004 : B.z0 - 0.004;
      n = [0, 0, Math.sign(p.z)];
    } else {
      p.y = B.y1 + 0.004;
      n = [0, 1, 0];
    }
    p.y = Math.min(B.y1 + 0.004, Math.max(B.y0 + 0.08, p.y));
    // (an auto of another shape, the tuk-tuk: on its own bodywork, none where it's open)
    if (v.model.skin && !(n = v.model.skin(p, n))) return;
    // (through the opening where the rear window was: nothing there to hole)
    if (this._inOpening(v.model.rearPane, p)) return;
    // (a round's hole: a centimetre or so across, a thin ring of bare metal round it)
    HOLE.geos ||= [new THREE.CircleGeometry(0.0085, 8), new THREE.RingGeometry(0.0085, 0.017, 10)];
    HOLE.mats ||= [new THREE.MeshBasicMaterial({ color: 0x0c0b0d }), new THREE.MeshBasicMaterial({ color: 0x777b82 })];
    const g = new THREE.Group();
    g.add(new THREE.Mesh(HOLE.geos[1], HOLE.mats[1]), new THREE.Mesh(HOLE.geos[0], HOLE.mats[0]));
    g.children[1].position.z = 0.001;
    g.scale.setScalar(0.8 + Math.random() * 0.45);
    g.position.copy(p);
    g.lookAt(p.x + n[0], p.y + n[1], p.z + n[2]);
    ch.add(g);
    (this.holes ||= []).push(g);
    if (this.holes.length > HOLES) this.holes.shift().removeFromParent();
  }

  _clearHoles() {
    for (const h of this.holes || []) h.removeFromParent();
    this.holes = [];
  }

  /**
   * A round or a blast landing on the back of an auto, up by its rear window: the
   * window takes it (the user's call, 2026-12-06): it cracks, its pieces break out
   * one by one, glass spilling off the back, and under fire for long enough it all
   * goes (CRACK_GLSL in autoModel.js draws it). amount: the hit's damage.
   */
  _crack(o, at, amount, blast, from) {
    const pane = o?.model?.rearPane;
    const ch = o?.model?.chassis;
    if (!pane || !ch || !at || pane.level.value >= 1) return;
    const p = ch.worldToLocal(_v.copy(at));
    // (the back of it, the window's height or near: a blast anywhere behind)
    if (p.z > -0.85 || (!blast && (p.y < 0.85 || p.y > 1.6))) return;
    if (blast && from && ch.worldToLocal(_w.copy(from)).z > -0.5) return;
    const was = pane.level.value;
    const now = Math.min(1, was + (amount / CRACK_HP) * (blast ? 1.6 : 1));
    pane.level.value = now;
    if (now >= 1 && was < 1) pane.down = 6;
    else for (const f of pane.falls) if (was <= f && now > f) pane.down++;
    if (pane.down > 0) this._shed(o, pane, from);
  }

  /**
   * Glass off the back of `o` as a piece of its rear window (or all of it) breaks out.
   * Heard only when the whole window goes (the user, 2026-12-06: "i want to hear window
   * shattered sfx only, when the auto window gets shattered fully"): the cracks and the
   * pieces before it are seen, not heard. With it gone, the bullet holes that were in it go too.
   */
  _shed(o, pane, from) {
    const g = this.game;
    const all = pane.down >= 6;
    const n = all ? 16 : 5 * pane.down;
    pane.down = 0;
    const at = o.model.chassis.localToWorld(_q.copy(pane.centre));
    const dir = from ? _v.subVectors(at, from).setY(0).normalize() : _v.set(-Math.sin(o.heading), 0, -Math.cos(o.heading));
    g.crashes?.debris?.scatter(g.track, 'glass', at, _w.set(o.vx * 0.8 + dir.x * 3, 0, o.vz * 0.8 + dir.z * 3), n, [GLASS], { spread: 1.4, up: 1.2, size: all ? 1 : 0.8, along: 1 });
    if (!all) return;
    this._unhole(o, pane);
    const near = o === g.player ? { vol: 1, pan: 0 } : g.crashes?._near?.(at);
    if (near?.vol > 0.05) g.audio?.glass?.('window', near.vol, near.pan);
  }

  /** Whether the point p (the chassis's own space) is in the opening of `pane`, once its glass is gone. */
  _inOpening(pane, p) {
    if (!pane?.rect || pane.level.value < 1) return false;
    const [x0, y0, x1, y1] = pane.rect;
    const m = WINDOW_MARGIN;
    return p.z < -1.2 && p.x > x0 - m && p.x < x1 + m && p.y > y0 - m && p.y < y1 + m;
  }

  /** The bullet holes in a rear window that has just gone: nothing left to hold them. */
  _unhole(o, pane) {
    if (o !== this.game.player || !this.holes?.length) return;
    this.holes = this.holes.filter((h) => {
      if (!this._inOpening(pane, h.position)) return true;
      h.removeFromParent();
      return false;
    });
  }

  /** A whole rear window again (a new race, a rival patched up). */
  _mendPane(v) {
    const pane = v.model?.rearPane;
    if (!pane) return;
    pane.level.value = 0;
    pane.down = 0;
  }

  /**
   * The player's auto badly hurt: smoke from the engine under the seat, grey
   * then black, and below a fifth of its health flames licking out of it.
   */
  _hurtFx(dt) {
    const g = this.game;
    const v = g.player;
    if (!v || v.wrecked || !g.particles) return;
    const share = v.hp / (v.hpMax || AUTO_HP);
    if (share > 0.45) return;
    this.hurtT = (this.hurtT ?? 0) - dt;
    if (this.hurtT > 0) return;
    this.hurtT = share < 0.2 ? 0.05 : 0.11;
    const engine = this._worldOf(v, _w.set(0.15, 0.55, -1.25), _v);
    g.particles.smokePuff(engine, _w.set(v.vx * 0.6, 1.2, v.vz * 0.6), share < 0.25);
    if (share < 0.2) g.particles.flame(engine, 0.55, _w.set(v.vx * 0.6, 0.6, v.vz * 0.6), 0.8);
  }

  /**
   * Out of health. An auto flips and lies there burning: a rival is patched up
   * after a while and races on; the player's race is over (online: back to the
   * start). A police unit spins out, smoking, and drops out of the chase.
   */
  _wreck(o, shooter, at, from, weapon = null) {
    const g = this.game;
    if (shooter && shooter !== o) g.nitroEarn?.takedown(shooter); // (a takedown fills the tank: race/NitroEarn.js)
    o.hp = 0;
    o.wrecked = WRECK_BURN;
    o.arms.trigger = false;
    if (o.police) {
      g.police?.knockedOut(o, shooter);
      g.particles?.fireball(_v.copy(o.pos).add(_w.set(0, 1, 0)), _w.set(o.vx, 0, o.vz), 0.8);
      const near = g.crashes?._near(o.pos);
      // (the player's own doing is heard, however far down the road)
      g.audio?.explosion?.(0.8, Math.max(near?.vol ?? 1, shooter === g.player ? 0.45 : 0), near?.pan ?? 0);
      if (shooter === g.player) {
        g.hud?.toast('POLICE UNIT DOWN!', 'cop');
        g.rewards?.wrecked?.(o, true);
        this._killFx(o);
      }
      return;
    }
    // over it goes, away from the shot
    const dir = Math.atan2(o.pos.x - (from?.x ?? o.pos.x - Math.sin(o.heading)), o.pos.z - (from?.z ?? o.pos.z - Math.cos(o.heading)));
    const striker = { heading: dir };
    const closing = 12 + Math.random() * 4;
    if (g.net) {
      // our own auto, or a Play Online bot this browser drives (nobody else's is
      // wrecked here): the whole room sees it go over
      if (o !== g.player && !o.netBot) return;
      const init = CrashBody.launch(o, striker, closing, mulberry32((Math.random() * 0x7fffffff) | 0));
      g.crashes._start(o, init, { closing });
      const as = this._as(o);
      if (g.mp?.supports('wreck')) g.mp.crash(as || g.mp.me, [Math.round(g.mp.serverNow()), ...CrashBody.pack(init), Math.round(closing * 100) / 100], as);
      if (o === g.player) this._hpDirty = true;
    } else g.crashes._start(o, CrashBody.launch(o, striker, closing, Math.random), { striker: null, closing });
    if (o.crash) o.crash.hold = true;
    g.particles?.fireball(_v.copy(o.pos).add(_w.set(0, 0.9, 0)), _w.set(o.vx, 0, o.vz), 1.2);
    if (o !== g.player) {
      const near = g.crashes?._near?.(o.pos);
      // (the player's own doing is heard, however far down the road)
      const vol = Math.max(near?.vol ?? 0, shooter === g.player ? 0.45 : 0);
      if (vol > 0.04) g.audio?.explosion?.(1, vol, near?.pan ?? 0);
    }
    if (o.netBot) g.botSay?.(o, 'wrecked'); // (a Play Online bot: a word about it, now and then)
    if (o === g.player) {
      this.ceaseT = rand(CEASE[0], CEASE[1]);
      this.wrecker = shooter ? { v: shooter, weapon, target: o } : null; // (still firing a moment: _fireOn)
      g.crashes.crashCam = { pos: g.camera.position.clone(), look: g.chase.look.clone(), out: 0 };
      g.onWrecked?.(shooter);
    } else if (shooter === g.player) {
      g.rewards?.wrecked?.(o);
      g.police?.takedown(); // (as flipping one: the police come for you)
      if (g.crashes?.shotDown?.(o)) {
        // the first of the race: its slow-motion shot, the player's guns going on into it a
        // moment (and nobody else's), the rival's name in the shot's own words
        this.ceaseT = rand(PLAYER_CEASE[0], PLAYER_CEASE[1]);
        this.wrecker = { v: shooter, weapon, target: o };
        this._killFx(o, true);
      } else {
        g.hud?.toast(`${(o.name || 'RIVAL').toUpperCase()} WRECKED!`, 'gun');
        this._killFx(o);
      }
    }
  }

  /**
   * The player's auto went over (rammed by the police, nose first into something
   * at speed, flipped by a friend online: Crashes._start), closing at `closing`
   * m/s: it takes damage too (FLIP_DAMAGE), less with armour. At none it's
   * wrecked where it lies: it stays down, burning, and the race is over (online:
   * back to the start).
   */
  crashed(v, closing, by = null) {
    const g = this.game;
    if (v !== g.player || !v.arms || v.wrecked || v.hp <= 0 || g.state !== 'race') return;
    const F = FLIP_DAMAGE;
    const dmg = damageOf(clamp(F.base + closing * F.perMs, F.min, F.max), { armour: v.stats?.armour ?? 1 });
    v.hp = Math.max(0, v.hp - dmg);
    v.hpShowT = SHOW_HP;
    this.lastHit = this.t;
    this._hpDirty = true;
    if (v.hp > 0) return;
    v.wrecked = WRECK_BURN;
    v.arms.trigger = false;
    this.ceaseT = rand(CEASE[0], CEASE[1]);
    this.wrecker = null; // (no gun did this: whoever was firing fires on as they were)
    if (v.crash) v.crash.hold = true;
    g.particles?.fireball(_v.copy(v.pos).add(_w.set(0, 0.9, 0)), _w.set(v.vx, 0, v.vz), 1.2);
    if (g.crashes && !g.crashes.crashCam) g.crashes.crashCam = { pos: g.camera.position.clone(), look: g.chase.look.clone(), out: 0 };
    g.onWrecked?.(by, 'crash');
  }

  /** Online: a friend shot to pieces by the player (their own browser wrecked them): paid, and the police come. */
  _wreckedFriend(v) {
    const g = this.game;
    this.shotAt.delete(v);
    if (g.state !== 'race' || g.player.finished) return;
    g.rewards?.wrecked?.(v);
    g.police?.takedown();
    g.hud?.toast(`${(v.name || 'FRIEND').toUpperCase()} WRECKED!`, 'gun');
  }

  /** Wrecks burning: fire and black smoke; a rival patched up and back on its wheels once it has burnt out. */
  _burn(dt) {
    const g = this.game;
    const cam = g.camera?.position;
    for (const v of this.targets) {
      if (!v.wrecked) {
        // damaged: smoke from the engine from the first good few hits (it shows the shooting's
        // working), thicker and darker the worse it gets, and flames below a quarter
        if (v.hp < v.hpMax * 0.7 && !v.crash && cam && v.pos.distanceToSquared(cam) < 90 * 90) {
          const k = 1 - v.hp / (v.hpMax * 0.7);
          if (Math.random() < dt * (2.5 + 9 * k)) g.particles?.smokePuff(this._engine(v, _v), _w.set(v.vx, 0, v.vz), k > 0.45);
          if (v.hp < v.hpMax * 0.25 && Math.random() < dt * 20) g.particles?.flame?.(this._engine(v, _v), 0.5);
        }
        continue;
      }
      const lying = v.crash && v.crash.phase !== 'tumble';
      const at = this._engine(v, _v);
      if (cam && at.distanceToSquared(cam) < 120 * 120) {
        // the whole thing alight: the engine bay worst, the cab too, black smoke pouring off
        // (a wreck still flying or tumbling down the road carries its fire with it, trailing smoke)
        const lite = g.lite ? 0.55 : 1;
        const fade = Math.min(1, v.wrecked / 1.2); // (dying down at the end)
        const moving = v.crash ? v.crash.vel : null;
        // (the wreck a slow-motion shot is of, filmed from a few metres: fewer, smaller
        // tongues of flame and more smoke, or the fire is all there is to see)
        const shot = g.crashes?.wreckCine;
        const close = shot?.active && shot.s.v === v;
        const fire = close ? 0.5 : 1;
        const size = close ? 0.62 : 1;
        if (Math.random() < Math.min(1, dt * 55 * lite * fire)) g.particles?.flame?.(at, fade, moving, size);
        if (Math.random() < dt * 30 * lite * fade * fire) g.particles?.flame?.(this._cab(v, _q), 0.7 * fade, moving, size);
        if (Math.random() < dt * 16 * lite * (close ? 1.6 : 1)) g.particles?.smokePuff(_w.copy(at).add(UP), moving ? _f.copy(moving) : _f.set(0, 0, 0), true);
      }
      if (v.police) {
        v.wrecked = Math.max(0, v.wrecked - dt);
        continue;
      }
      if (v === g.player || v.remote || v.boss) continue; // (the race ends / back to the start: Game; a friend's: their game says; Dr. D stays down)
      if (v.mending) {
        // burnt out and being heaved back onto its wheels: once it's on them, mended
        if (!v.crash) this.mend(v);
        continue;
      }
      if (lying || !v.crash) v.wrecked = Math.max(0.001, v.wrecked - dt);
      if (v.wrecked <= 0.001) {
        v.mending = true;
        if (v.crash) v.crash.hold = false;
        else this.mend(v);
      }
    }
  }

  /** Back to full health (a wreck patched up; online, back on the start line). */
  mend(v) {
    v.wrecked = 0;
    v.mending = false;
    v.hp = v.hpMax;
    this._mendPane(v);
    if (v.crash) v.crash.hold = false;
    if (v === this.game.player) this._hpDirty = true;
  }

  /** Has `v` anything a repair kit could mend (RepairPickups)? Up and racing, below full health. */
  hurt(v) {
    // (Dr. D drives through the kits: what's done to him stays done, race/Boss.js)
    return !!v.arms && !v.boss && !v.wrecked && v.hp > 0 && v.hp < (v.hpMax || AUTO_HP) - 0.5;
  }

  /** A repair kit taken (RepairPickups): `amount` of the damage mended, never past full. Returns what it mended. */
  repair(v, amount) {
    if (!this.hurt(v)) return 0;
    const before = v.hp;
    v.hp = Math.min(v.hpMax || AUTO_HP, v.hp + amount);
    v.hpShowT = SHOW_HP;
    if (v === this.game.player) this._hpDirty = true;
    return v.hp - before;
  }

  /** The middle of the cab (a wreck burns there too), in the world. */
  _cab(v, out) {
    if (v.crash) return out.set((Math.random() - 0.5) * 0.8, 0.9, 0.2 + (Math.random() - 0.5) * 0.8).applyQuaternion(v.crash.renderQ).add(v.crash.renderPos);
    const p = v.renderPos;
    return out.set(p.x + (Math.random() - 0.5) * 0.8, p.y + 1.1, p.z + (Math.random() - 0.5) * 0.8);
  }

  /** The engine bay (where the smoke and fire come from), in the world. */
  _engine(v, out) {
    if (v.crash) return out.set(0, 0.55, -0.9).applyQuaternion(v.crash.renderQ).add(v.crash.renderPos);
    const p = v.renderPos;
    const h = v.renderHeading;
    const back = v.police ? (v.kind === 'jeep' ? -1.6 : -0.4) : -1.0;
    return out.set(p.x + Math.sin(h) * back, p.y + (v.kind === 'jeep' ? 1.1 : 0.75), p.z + Math.cos(h) * back);
  }

  // ------------------------------------------------------------- pickups
  /** `v` drove through a pickup (WeaponPickups): a weapon, and its shots. */
  /** mul: x its rounds (by the taker's place in the race, arsenal.itemScale); quiet: no call-out (the caller says it). */
  pickup(v, kind, mul = 1, quiet = false) {
    const g = this.game;
    const a = v.arms;
    if (g.net && ONLINE_PICKUP[kind]) kind = ONLINE_PICKUP[kind]; // (no mines online)
    const w = WEAPONS[kind];
    if (!a || !w?.ammo) return;
    const n = Math.max(1, Math.round(w.ammo * mul));
    if (a.weapon === kind) a.ammo += n;
    else {
      a.weapon = kind;
      a.ammo = n;
    }
    a.cool = Math.min(a.cool, 0.15);
    if (v === g.player && !quiet) g.hud?.toast(`${w.label} ×${a.ammo}`, 'gun');
  }

  _miss(at) {
    // (a stray round off the road: a puff where it lands, if anyone could see it)
    const g = this.game;
    if (Math.random() < 0.3) g.particles?.sparks(at, 1);
  }

  _sound(kind, at) {
    const g = this.game;
    const near = g.crashes?._near?.(at);
    if (!near || near.vol < 0.04) return;
    g.audio?.gunshot?.(kind, near.vol, near.pan);
  }

  // -------------------------------------------------------------- online
  _r3(v) {
    return [Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100, Math.round(v.z * 100) / 100];
  }

  _send(kind, nums, to = null, as = null) {
    const g = this.game;
    if (!g.mp?.supports('guns')) return;
    g.mp.gun([Math.round(g.mp.serverNow()), kind, ...nums], to, as);
  }

  /** Who a message is sent as: null for the player, a Play Online bot's pid for one this browser drives. */
  _as(v) {
    return v && v !== this.game.player && v.netBot ? this.game.crashes?._pidOf?.(v) || null : null;
  }

  /** A round fired by the player (or a bot we drive): counted into the next message (the room sees the tracers from it). */
  _netShot(weapon, to, v = this.game.player) {
    const shots = (this.netShots ||= new Map());
    if (weapon === 'pellet') return;
    let s = shots.get(v);
    if (!s) shots.set(v, (s = { w: 0, n: 0, to: new THREE.Vector3() }));
    s.w = W_ID[weapon] ?? 0;
    s.n++;
    s.to.copy(to);
  }

  /** A hit on a friend's auto: their browser takes it off their health (shooter: the player, or a bot we drive). */
  _netHit(o, amount, weapon, at, shooter = this.game.player) {
    const g = this.game;
    const pid = g.crashes?._pidOf?.(o);
    if (!pid) return;
    const mine = shooter === g.player;
    if (mine) this.shotAt.set(o, this.t);
    const gun = mine ? g.player.stats?.gun ?? 1 : 1;
    this._send(NET.hit, [Math.round(amount * gun * 10) / 10, W_ID[weapon] ?? 0, ...this._r3(at)], pid, mine ? null : this._as(shooter));
  }

  _netTick(dt) {
    const g = this.game;
    if ((this.netT += dt) >= NET_EVERY) {
      this.netT = 0;
      for (const [v, s] of this.netShots || []) if (s.n) this._send(NET.fire, [s.w, Math.min(9, s.n), ...this._r3(s.to)], null, this._as(v));
      this.netShots = null;
    }
    if ((this.netHpT += dt) >= NET_HP_EVERY) {
      if (this._hpDirty) {
        this.netHpT = 0;
        this._hpDirty = false;
        this.sentHp = g.player.hp;
        this._send(NET.hp, [Math.round(g.player.hp * 10) / 10]);
      }
      // (the Play Online bots this browser drives: their health as it changes, hit, wrecked or mended)
      for (const [v] of g.ai || []) {
        if (!v.netBot || v.hp === v.netHp) continue;
        this.netHpT = 0;
        v.netHp = v.hp;
        this._send(NET.hp, [Math.round(v.hp * 10) / 10], null, this._as(v));
      }
    }
  }

  /**
   * Online: a friend's gunfire. pid: who; to: the victim's pid (a hit), if any;
   * d: [time, kind, ...] (NET).
   */
  onNet(pid, to, d) {
    const g = this.game;
    const net = g.net;
    if (!net || !Array.isArray(d) || d.length < 3 || !d.every((x) => typeof x === 'number' && Number.isFinite(x))) return;
    const v = net.byPid.get(pid);
    if (!v || v === g.player || v.gone) return;
    const kind = d[1];
    if (kind === NET.fire) {
      const w = W_NAME[d[2]] || 'mg';
      const n = clamp(Math.round(d[3]), 1, 9);
      const to = new THREE.Vector3(d[4], d[5], d[6]);
      if (to.distanceTo(v.pos) > 300) return;
      for (let k = 0; k < n; k++) {
        const side = (v.arms.side ^= 1);
        const from = this.muzzle(v, side, new THREE.Vector3());
        const aim = to.clone().add(new THREE.Vector3(rand(-0.6, 0.6), rand(-0.3, 0.5), rand(-0.6, 0.6)));
        const dir = _f.subVectors(aim, from).normalize();
        setTimeout(() => {
          if (!this.game.net) return;
          this.fx?.flash(from, dir, 0.6);
          this.fx?.tracer(from, aim, { onArrive: (at) => this._miss(at) });
          this._sound(w, from);
          v.guns?.kick(side);
        }, (k * NET_EVERY * 1000) / n);
      }
    } else if (kind === NET.hit) {
      // a hit on us (only ever sent to its victim), or on a Play Online bot this browser drives
      const p = g.player;
      const bot = to !== g.mp?.me ? net.byPid.get(to) : null;
      if (bot?.netBot) return this._botHit(bot, v, d);
      if (to !== g.mp?.me || p.wrecked || g.state !== 'race' || this._spared(p)) return;
      const amount = clamp(d[2], 0, 80);
      const at = new THREE.Vector3(d[4], d[5], d[6]);
      if (at.distanceTo(p.pos) > 12) at.copy(p.pos).add(_w.set(0, 1, 0));
      const dmg = damageOf(amount, { armour: p.stats?.armour ?? 1 });
      g.particles?.sparks(at, 4);
      g.audio?.bulletHit?.('tin', 1, 0);
      p.hp = Math.max(0, p.hp - dmg);
      p.hpShowT = SHOW_HP;
      this._crack(p, at, amount, false, v.pos);
      this._playerHit(dmg, v, at, true); // (a friend's round, felt as it always was online)
      if (p.hp <= 0) this._wreck(p, v, at, v.pos);
    } else if (kind === NET.hp) {
      const was = v.hp;
      v.hp = clamp(d[2], 0, AUTO_HP);
      v.hpShowT = SHOW_HP;
      // their health gone just after we hit them: shot to pieces by us, a takedown of ours
      // (the police come for us, as for a rival: the user's call)
      if (v.hp <= 0 && was > 0 && this.t - (this.shotAt.get(v) ?? -99) < WRECK_CREDIT) this._wreckedFriend(v);
      // down to nothing: their wreck stays down where it lies (their browser sends the flip)
      if (v.hp <= 0) {
        v.wrecked = WRECK_BURN;
        if (v.crash) v.crash.hold = true;
      } else if (v.wrecked) {
        v.wrecked = 0;
        if (v.crash) v.crash.hold = false;
      }
    } else if (kind === NET.proj) {
      const w = W_NAME[d[2]];
      if ((w !== 'rocket' && w !== 'grenade') || d.length < 9) return;
      this._launch(v, w, null, d.slice(3, 9));
    } else if (kind === NET.boom) {
      const w = W_NAME[d[2]];
      const at = new THREE.Vector3(d[3], d[4], d[5]);
      // their copy of a projectile went off there: drop ours, show it there
      let best = -1;
      let bd = 40;
      this.projectiles.forEach((p, i) => {
        if (p.shooter === v && p.remote && p.pos.distanceTo(at) < bd) {
          bd = p.pos.distanceTo(at);
          best = i;
        }
      });
      if (best >= 0) {
        this._dropProjectile(this.projectiles[best]);
        this.projectiles.splice(best, 1);
      }
      this._boomFx(at, w === 'grenade' ? 'grenade' : 'rocket');
    }
  }

  /** Online: somebody (`from`) hit a Play Online bot this browser drives: off its health, and over if that was the last of it. */
  _botHit(o, from, d) {
    const g = this.game;
    if (o.wrecked || o.crash || o.hp <= 0 || o.gone || !['race', 'finished', 'results', 'busted', 'wrecked'].includes(g.state)) return;
    const amount = clamp(d[2], 0, 80);
    const at = new THREE.Vector3(d[4], d[5], d[6]);
    if (at.distanceTo(o.pos) > 12) at.copy(o.pos).add(_w.set(0, 1, 0));
    const dmg = damageOf(amount, { taken: toughOf(o).taken });
    const near = g.crashes?._near?.(at);
    g.particles?.sparks(at, 4);
    if (near?.vol > 0.08) g.audio?.bulletHit?.('tin', near.vol, near.pan);
    o.hp = Math.max(0, o.hp - dmg);
    o.hpShowT = SHOW_HP;
    // (shot by someone in another browser: this one drives it, so it weaves here, AIDriver.underFire)
    g.ai?.get(o)?.underFire?.();
    if (o.hp <= 0) this._wreck(o, from, at, from.pos);
  }

  // ----------------------------------------------------------------- HUD
  /** For the HUD: the player's health (0..1), what they're firing and how much is left, the guns' heat. */
  get status() {
    const p = this.game.player;
    const a = p?.arms;
    if (!a) return null;
    return {
      hp: p.hp / p.hpMax,
      weapon: a.weapon,
      label: WEAPONS[a.weapon]?.label || 'GUNS',
      ammo: a.ammo,
      heat: a.heat,
      hot: a.hot,
      firing: a.trigger,
      lock: this.lock,
      flash: this.hitFlash,
      quiet: !!this.quiet,
    };
  }
}
