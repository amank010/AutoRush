import * as THREE from 'three';
import { PoliceUnit } from '../vehicles/PoliceUnit.js';
import { PoliceDriver, BACK_FAR } from '../vehicles/PoliceDriver.js';
import { setPoliceDetail, setPoliceSky } from '../vehicles/policeLights.js';
import { PHYS } from '../vehicles/Vehicle.js';
import { LAMP, GRACE_S } from '../world/signals.js';
import { SLAM_SPEED, SLAM_HEAD } from '../world/solids.js';
import { wrapAngle } from '../track/Track.js';
import { ROADSIDE } from '../world/corridor.js';
import { RemoteDriver } from '../net/RemoteDriver.js';
import { EASE } from '../progress/ease.js';
import { personaOf } from '../net/personas.js';
import { calmAt } from './holdFire.js';

/**
 * Police chases (single player, and online: see ONLINE_UNITS). Heat builds with what the
 * player does: running a red light or flipping a rival brings the police
 * at once, smashing up the street and ramming rivals add up until they
 * come. Jeeps and bikes come up from behind (and, once the heat is up, pull
 * out of side streets ahead and set up roadblocks) and try to stop the
 * player: they shunt, swipe and cut in and brake. Stay out of their sight
 * for a few seconds to get away (points for that); slow to a stop with
 * police on you for BUST_TIME seconds and you're caught: the race is over,
 * last place, and a fine (Game.onBusted).
 *
 * POLICE, by the race's difficulty: units: most chasing at once; heat: the
 * highest heat level; speed: their top speed, x the player's auto's
 * (catchUp: extra while far behind); corner: their cornering, x the racing
 * line's corner speeds; ram: how hard they shove and brake-check (0..1);
 * sight: metres they see the player from; blockFloor: m/s a unit braking in
 * front of the player slows to, no less (it takes a real jam, not just a
 * brake-check, to stop them); escape: seconds out of sight to
 * get away; alert: seconds the police know where the player is after an
 * offence (the call has gone out: no slipping away before the first unit
 * even turns up); heatUp: seconds on the player's tail for a level more
 * heat (backup arrives: a long chase gets dangerous); roadblock: the heat
 * level roadblocks start at (0: never), and gap: the way through one (m);
 * heatMul: how fast smashing and ramming add up; fine: points fined per heat
 * level; bustNear: metres from the player's auto a unit counts as boxing it
 * in; order: which kind of unit comes next; tuned: heat levels a chase starts
 * above the first, per unit of how much quicker than stock the player's auto
 * is (see Police._start: one unit alone never holds on to a tuned auto).
 */
/**
 * How the squad works together and how hard it hits, by difficulty (SQUAD[d]):
 * cutFrom: units in the chase before one goes round in front of the player to
 * block (and cutLevel: from which heat level); flanks: how many come up alongside;
 * ahead / aheadLevel: the chance a backup unit waits in a side street ahead to pull
 * out in front, from that heat level; boxTold: say so when the box is complete.
 * Hits (a unit driving into the player, m/s of closing speed): upset, how much a
 * shove unsettles the auto (0..1); spinAt: this hard spins it round; flipAt: this
 * hard from behind, with the player doing flipMin or more, flips it over (from heat
 * flipLevel, flipCool s apart); charge: per second, the chance a unit behind makes a
 * flat-out run at the player's back to do it; grace: s after the auto lands back on
 * its wheels before an arrest can start counting.
 */
export const SQUAD = {
  easy: { cutFrom: 99, cutLevel: 99, flanks: 1, ahead: 0, aheadLevel: 99, upset: 0.45, spinAt: 12, flipAt: 14, flipMin: 24, flipLevel: 2, flipCool: 45, charge: 0.015, grace: 2.5 },
  normal: { cutFrom: 3, cutLevel: 2, flanks: 2, ahead: 0.35, aheadLevel: 2, upset: 0.75, spinAt: 9.5, flipAt: 11, flipMin: 21, flipLevel: 2, flipCool: 25, charge: 0.05, grace: 1.5 },
  hard: { cutFrom: 2, cutLevel: 1, flanks: 2, ahead: 0.5, aheadLevel: 1, upset: 1, spinAt: 8, flipAt: 9.5, flipMin: 19, flipLevel: 1, flipCool: 14, charge: 0.1, grace: 1 },
};

export const POLICE = {
  easy: { units: 2, heat: 2, speed: 1.12, catchUp: 0.12, corner: 0.88, ram: 0.45, sight: 42, blockFloor: 20, escape: 3.5, alert: 4, heatUp: 45, roadblock: 0, gap: 4, heatMul: 0.7, fine: 300, bustNear: 5.5, order: ['bike', 'jeep'], tuned: 0 },
  normal: { units: 4, heat: 4, speed: 1.22, catchUp: 0.15, corner: 0.93, ram: 0.75, sight: 48, blockFloor: 15, escape: 4.5, alert: 5, heatUp: 30, roadblock: 3, gap: 3.4, heatMul: 1, fine: 500, bustNear: 6, order: ['jeep', 'bike', 'jeep', 'bike'], tuned: 3 },
  hard: { units: 5, heat: 5, speed: 1.32, catchUp: 0.18, corner: 0.98, ram: 1, sight: 55, blockFloor: 11, escape: 5.5, alert: 6, heatUp: 20, roadblock: 2, gap: 2.8, heatMul: 1.3, fine: 800, bustNear: 6.5, order: ['jeep', 'bike', 'jeep', 'jeep', 'bike'], tuned: 6 },
};
/**
 * What the units dare at each heat level (index 0: no chase). lead: how far
 * they aim ahead of where the player is (1: all the way); the rest are how
 * often per second a unit tries it: drift: slide through a corner (a corner
 * comes and goes fast: x8); swipe: swing its tail in, alongside (x3); nitro;
 * wheelie: a bike's; slide: thrown sideways across the road in front. All on
 * their wheels: real drivers driving hard, no jumps or flips.
 */
export const TACTICS = [
  { lead: 0, drift: 0, swipe: 0, nitro: 0, wheelie: 0, slide: 0 },
  { lead: 0.45, drift: 0.3, swipe: 0, nitro: 0, wheelie: 0.05, slide: 0 },
  { lead: 0.7, drift: 0.7, swipe: 0.5, nitro: 0.06, wheelie: 0.12, slide: 0.03 },
  { lead: 0.9, drift: 1, swipe: 1, nitro: 0.12, wheelie: 0.2, slide: 0.08 },
  { lead: 1, drift: 1, swipe: 1, nitro: 0.2, wheelie: 0.25, slide: 0.12 },
  { lead: 1.1, drift: 1, swipe: 1, nitro: 0.3, wheelie: 0.3, slide: 0.16 },
];
/**
 * Online races (multiplayer). There's no difficulty to go by: every racer's case
 * can climb through all five heat levels, and the police get more aggressive
 * level by level (onlinePolice). Fewer units on a low case, never more than two
 * jeeps and two bikes on anyone (ONLINE_UNITS[level]), and no roadblocks: one
 * would stop everybody, not just the racer it's for. Each racer's own browser
 * runs the police after them, as it drives their auto, and sends the units to
 * the others, who see them (lights, sirens, solid to drive into) and leave them
 * be, unless they drive into one in a chase: that's a case of their own
 * (Police._stream, onNet). Caught, a racer goes back to the start of the race.
 */
export const ONLINE_UNITS = [[], ['jeep'], ['jeep', 'bike'], ['jeep', 'bike', 'jeep'], ['jeep', 'bike', 'jeep'], ['jeep', 'bike', 'jeep', 'bike']];
const ONLINE_MAX = { jeep: 2, bike: 2 }; // (of each, after any one racer: ONLINE_UNITS at its biggest)
// Play Online: a bot's case has at most this many units (from the pool the player's own
// chase can't need), and one browser runs at most this many bots' cases at once
const BOT_UNITS = 2;
const BOT_CASES = 2;
const BOT_CASE_MAX = 40; // s: a bot's case not over by then, it got away (nobody's chased for ever)

/**
 * The police online at heat `level` (1..5): { cfg, squad } as POLICE and SQUAD
 * have them. Level 1 is single player's Easy, level 5 its Hard, the levels
 * between in even steps (3 is about Normal): faster, sharper, harder hits,
 * longer to shake off. A unit goes round in front to block from level 3, flips
 * an auto from level 4, waits in a side street ahead from level 4.
 */
export function onlinePolice(level) {
  const lv = Math.min(5, Math.max(1, Math.round(level) || 1));
  const k = (lv - 1) / 4;
  const mix = (a, b) => {
    const out = {};
    for (const key of Object.keys(b)) out[key] = typeof b[key] === 'number' ? a[key] + (b[key] - a[key]) * k : b[key];
    return out;
  };
  const cfg = { ...mix(POLICE.easy, POLICE.hard), units: ONLINE_UNITS[lv].length, heat: 5, heatUp: 30, roadblock: 0, heatMul: 1, fine: 0, order: ONLINE_UNITS[5], tuned: 0 };
  const squad = { ...mix(SQUAD.easy, SQUAD.hard), cutFrom: lv >= 3 ? 3 : 99, cutLevel: 3, flanks: lv >= 3 ? 2 : 1, aheadLevel: 4, flipLevel: 4 };
  return { cfg, squad };
}

// online: the units sent to the room (_stream), and everybody else's (onNet)
const SEND_EVERY = 100; // ms: the units' poses, ~10 a second
const UNIT_FIELDS = 11; // a unit: id, look (1: a bike, 2: a navy jeep), x, y, z, heading, vx, vz, yaw rate, steer, flags
const SEND_MAX = 6; // units in one message (the server takes no more)
// (fire: its mounted guns going; gunner: its officer out of a window, gunnerRight: the rear right one, gunnerFire: his rifle going)
export const UFLAG = { throttle: 1, brake: 2, nitro: 4, drift: 8, siren: 32, wheelie: 64, stoppie: 128, spin: 256, fire: 512, gunner: 1024, gunnerRight: 2048, gunnerFire: 4096 };
const CAUGHT = 8; // (in a message's state, with the heat level: the racer has just been caught)
const NEAR_IN = 320; // m: a racer this near the units (or the auto they're after) is sent them …
const NEAR_OUT = 420; // … until they're this far off again
const CLOSE = 160; // m: one further off than this gets every other message (they're small on that screen)
const GHOST_STALE = 3000; // ms without word of a unit: it has gone
const GHOST_SHOWN = 450; // m: everybody else's police further off than this aren't drawn (no model spent on them)

/**
 * Heat each offence adds; a whole level brings the police. Already in a chase,
 * breaking the law again (a red light jumped, a rival taken down, opening fire on
 * them) takes the case straight up a level, as far as the top one (the user's
 * rule): Police._levelUp.
 */
export const HEAT = {
  redLight: 1, // (these three always start a chase)
  takedown: 1,
  obstruct: 1, // online: driving into somebody else's police in their chase
  again: 0.75, // (in one: up a level, and never less heat than this, however near the next level it was)
  redAgain: 0.25, // a red jumped in a chase within RED_LEVEL_EVERY s of the last that took it up a level
  obstructAgain: 0.5,
  ram: 0.25, // a hard shunt into a rival
  hitPolice: 0.35, // ramming a police unit
  shoot: 1, // firing on the police (always starts a chase; they shoot in every chase anyway)
  shootAgain: 0.3, // … and keeping on firing at them, in one (no more than every SHOT_EVERY s)
  knockOut: 0.6, // shooting a unit out of the chase
  spinPolice: 0.6, // … hard enough to spin it out
  smash: { signal: 0.6, hoarding: 0.5, lamp: 0.35, cart: 0.35, other: 0.15 },
};
export const BUST_TIME = 3; // s stopped with police on you: caught
/**
 * The light ahead turning against the player as it comes up to it (the user's
 * call: more reds): a green that would have stayed green turns amber, a red that
 * would have gone green stays red. The chance each time, by difficulty, and when
 * (at: s from the stop line, at the player's speed). Amber lasts 2.5 s, so there's
 * time to stop; one still going when it turns red, and on over the line, has jumped it.
 */
const LURE = { easy: 0.45, normal: 0.65, hard: 0.8, at: [2.8, 5] };
/**
 * Lights a km that LURE's chances are for (Cyber City has 0.8): on a road with
 * more, each light is lured less, and the rest mostly meet the player green (a
 * green wave, as a city's main roads have), so a race anywhere has about as many
 * red lights a km (the user, 2026-12-06: Marine Drive, 13 lights a lap to Cyber
 * City's 2, had the police on them the whole race). signalOdds().
 */
export const LURE_PER_KM = 1;
/**
 * For a lap of `length` m with `lights` lights, the chance a light is turned against
 * the player as it comes up (lure: base, less on a street of lights) and the chance
 * one it isn't is green for it when it gets there (wave: 0 up to LURE_PER_KM a km).
 */
export function signalOdds(base, lights, length) {
  const perKm = lights / Math.max(0.5, length / 1000);
  const k = Math.min(1, LURE_PER_KM / Math.max(1e-6, perKm));
  return { lure: base * k, wave: 1 - k };
}
/**
 * In a chase, a red light jumped takes the case up a level (the user's rule) no
 * more than once in this many s, by difficulty; one sooner after the last adds
 * HEAT.redAgain. On a street of lights, one after another took the case to its
 * top level in a minute and it never ended (the user, 2026-12-06, on Marine Drive).
 */
export const RED_LEVEL_EVERY = { easy: 60, normal: 40, hard: 25 };
/** The tables a balance sim may change live (main.js window.__tune, debug builds only). */
export const POLICE_TUNE = { SQUAD, HEAT, RED_LEVEL_EVERY, LURE };
const SHOT_EVERY = 1.5; // s: firing on them goes on counting as an offence, this often
const OPEN_FIRE = 5; // s without a shot at them: firing again is opening fire again (a level up, in a chase)
const CAUSE = { 'RED LIGHT JUMPED!': 'red_light', 'TAKEDOWN!': 'takedown', 'RAMMED THE POLICE!': 'obstruct' }; // (for the analytics)
const STOPPED = 3; // m/s: as good as stopped
const BOX_FROM = 7; // m/s: slower than this the units close in round the player (until 9 again)
const HEAT_FADE = 0.035; // heat lost a second while nobody is chasing
const RAM_SPEED = 8; // m/s: a shunt into a rival this hard is an offence
const MIN_SHOVE = 1.5; // m/s: a unit touching the player softer than this just rubs
const RED_GRACE = 0.5; // s: a light that has only just gone red doesn't count yet (no stopping in time)
const ROLES = ['ram', 'flank', 'cut', 'flank', 'ram'];
const LEN = { jeep: 2.15, bike: 1.1 }; // half lengths
// a roadblock (planRoadblock): a parked jeep's half length and half width at bumper height
// (policeModel.js: the nose's bumper, the spare wheel on the tail door, the steps between the
// wheels); the angles it can stand at to the road (broadside in a shallow V, or angled in, on a
// road too narrow for that); m across between two side by side (staggered along the road, they
// may overlap a little); m kept off a wall; m of room left at a wall that's narrower than an auto
// (1.55 m), so no way through; m either way along the road the jeeps take turns at
const JEEP_HALF = { len: 2.23, wide: 1.0 };
const BLOCK_ANGLES = [Math.PI / 2 - 0.22, 0.45, 0.3];
const BLOCK_SPACING = 2 * LEN.jeep;
const BLOCK_WALL = 0.05;
const BLOCK_SLIVER = 0.8;
const BLOCK_STAGGER = 0.8;
const BLOCK_REACH = BLOCK_STAGGER + JEEP_HALF.len + 0.5; // m along the road a roadblock's jeeps take up, from its middle

/** How far a parked jeep at angle a to the road reaches across it from its middle (m). */
export const jeepAcross = (a) => JEEP_HALF.len * Math.abs(Math.sin(a)) + JEEP_HALF.wide * Math.abs(Math.cos(a));

/**
 * Where a roadblock's jeeps stand across a road whose walls are L to the left
 * and R to the right of its centre line (m, less what a jeep keeps off them):
 * up to n jeeps, two at least, with one gap `gap` wide or more between them.
 * They're packed in from the walls, so none can stand past one; the room left
 * over goes first to a sliver at each wall too narrow for an auto, the rest to
 * the gap. Each side of the gap gets one jeep at least (rnd picks how many).
 * Returns { jeeps: [{ c, side }], angle, gc, gw } (c: a jeep's middle across the
 * road; side: -1 left of the gap, +1 right; angle: to the road; gc, gw: the
 * gap's middle and width), or null if there's no room for two.
 */
export function planRoadblock(L, R, n, gap, rnd = Math.random) {
  for (const angle of BLOCK_ANGLES) {
    const half = jeepAcross(angle);
    for (let m = n; m >= 2; m--) {
      const spare = L + R - (4 * half + (m - 2) * BLOCK_SPACING) - gap;
      if (spare < 0) continue;
      const k = 1 + Math.floor(rnd() * (m - 1)); // (jeeps left of the gap)
      const slivers = Math.min(spare, 2 * BLOCK_SLIVER);
      const sl = Math.min(BLOCK_SLIVER, slivers * (0.2 + 0.6 * rnd()));
      const sr = Math.min(BLOCK_SLIVER, slivers - sl);
      const jeeps = [];
      for (let j = 0; j < k; j++) jeeps.push({ c: -L + sl + half + j * BLOCK_SPACING, side: -1 });
      for (let j = 0; j < m - k; j++) jeeps.push({ c: R - sr - half - j * BLOCK_SPACING, side: 1 });
      const g0 = -L + sl + 2 * half + (k - 1) * BLOCK_SPACING;
      const g1 = R - sr - 2 * half - (m - k - 1) * BLOCK_SPACING;
      return { jeeps, angle, gc: (g0 + g1) / 2, gw: g1 - g0 };
    }
  }
  return null;
}
const CONE_BITS = [new THREE.Color('#f0661c'), new THREE.Color('#f1eee6')];
const HALF_AUTO = 1.45;
const HOLD_MAX = 9; // s a rolling block may hold the player at a crawl: either it stops them or they get to run
const HEM_ROOM = 1.6; // m: less room than this between the auto and a unit (or a wall) and that side is closed
const HEM_CRAWL = 3; // m/s: the most a boxed-in auto can get up to
const PLACING_REACH = 8; // m: a unit lining up, backing into its place or standing in it (on a bend: further in a line) counts as on the player this much further out
const TURN_SPEED = 4; // m/s back round the lap the other way …
const TURN_AFTER = 0.6; // … for this long (s): the chase turns round with the player

/**
 * How much quicker than a stock auto the player's flat out (1: stock). A chase is
 * measured in seconds, so whatever is a distance grows with it: on a tuned auto
 * 55 m goes by in less time, and a burst of nitro would be out of sight in no time.
 */
export const paceOf = (p) => p.stats.topSpeed;

/** Was vehicle a driving into b, rather than b into a? (whichever was moving into the other faster) */
function struck(a, b) {
  const n = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z) || 1;
  const nx = (b.pos.x - a.pos.x) / n;
  const nz = (b.pos.z - a.pos.z) / n;
  return a.vx * nx + a.vz * nz > -(b.vx * nx + b.vz * nz);
}

export class Police {
  /**
   * build(kind, seed): makes a unit's model (policeModel.js; tests pass
   * stand-ins). cones: the roadblocks' traffic cones (buildPoliceCones).
   * report(event, params): for the analytics (core/gtag.js).
   */
  constructor(game, { build, cones = null, report = null, main = null, suspect = null, as = null, onBust = null, style = 'in' }) {
    this.game = game;
    this.cones = cones;
    this.report = report;
    // Play Online: a bot's own case (botOffence), run by the browser driving the
    // bot: the same chase, after `suspect`, on units from the main pool, quietly
    // (no siren pill, no toasts), its units sent to the room as the bot's (`as`);
    // caught, onBust(bot). `chases`: the main instance's list of them, bot -> case
    this.main = main;
    this.suspectV = suspect;
    this.as = as;
    this.onBust = onBust;
    this.chases = new Map();
    if (cones) game.scene.add(cones.mesh);
    if (main) {
      this.pool = main.pool;
      this.ghostRoom = main.ghostRoom;
    } else {
      // every unit is built up front (no hitch when one is needed), hidden until then
      // (online, ONLINE_MAX of each are kept for the player's own chase, the rest
      // show everybody else's police nearest them: ghostRoom)
      const kinds = game.lite ? ['jeep', 'jeep', 'jeep', 'jeep', 'bike', 'bike', 'bike', 'bike'] : ['jeep', 'jeep', 'jeep', 'jeep', 'jeep', 'jeep', 'jeep', 'bike', 'bike', 'bike', 'bike', 'bike'];
      this.build = build;
      this.style = style;
      this.pool = kinds.map((kind, i) => {
        const model = build(kind, i);
        game.scene.add(model.root);
        return new PoliceUnit({ track: game.track, model, seed: i });
      });
      const count = (kind) => kinds.filter((k) => k === kind).length;
      this.ghostRoom = { jeep: count('jeep') - ONLINE_MAX.jeep, bike: count('bike') - ONLINE_MAX.bike };
    }
    this.units = []; // in use (the player's own chase)
    this.drivers = new Map();
    this.ghosts = new Map(); // online: everybody else's units, by `${pid}:${id}` (onNet)
    this.ghostT = 0;
    this.rnd = Math.random;
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this._vel = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._back = new THREE.Vector3();
    this._fr = {};
    this._pj = { index: 0, s: 0, d: 0, y: 0 };
    this._frustum = new THREE.Frustum();
    this._m = new THREE.Matrix4();
    this.reset();
  }

  /**
   * The police of another country: every unit's model built again in that
   * style ('in' India's jeeps and bikes, 'id' Indonesia's saloons and traffic
   * bikes), the old ones taken out of the scene. Between races only.
   */
  restyle(style) {
    if (this.main || !this.build || style === this.style) return;
    this.style = style;
    const scene = this.game.scene;
    this.pool.forEach((u, i) => {
      const old = u.model;
      const model = this.build(u.kind, i, style);
      model.root.visible = false;
      scene.remove(old.root);
      scene.add(model.root);
      u.model = model;
      u.guns = model.guns || null;
    });
  }

  /** Who this chase is after: the player, or (a bot's case) that bot. */
  get suspect() {
    return this.suspectV || this.game.player;
  }

  /** A new race (or back to the menu): no police, no heat. */
  reset() {
    this._dropBotChases();
    this._dropGhosts();
    const g = this.game;
    // online: only with a server that passes the units round the room (and then
    // every racer's build has them: the server keeps older builds out)
    this.online = !!g.net && !!g.mp?.supports?.('police');
    // (?police=off: testing; none in an event's race, the Doomsday boss fight's: race/doomsday.js)
    this.enabled = (this.online || !g.net) && g.params?.get('police') !== 'off' && g.track?.layout?.event !== 'doomsday'; // (Park Street, the Christmas event's, has its police)
    this._fresh();
    this.traffic = this.main ? this.main.traffic : g.vehicles ? [...g.vehicles] : [];
    if (!this.main) g.audio?.stopSirens?.();
  }

  // ------------------------------------------------- Play Online: the bots' cases
  /**
   * A bot this browser drives broke the law (kind: 'red', a red light it ran,
   * or 'takedown', it flipped somebody): the police come after it as they would
   * after anyone online, a case of its own (a second, quiet Police after it).
   */
  botOffence(bot, kind) {
    const g = this.game;
    if (this.main || !this.online || !this.enabled || !g.net || !bot?.netBot || bot.finished || bot.gone) return;
    let c = this.chases.get(bot);
    if (!c) {
      if (this.chases.size >= BOT_CASES) return; // (no more than that at once on this browser)
      const pid = g.crashes?._pidOf?.(bot);
      if (!pid) return;
      c = new Police(g, { main: this, suspect: bot, as: pid, onBust: (v) => g.botBusted?.(v) });
      this.chases.set(bot, c);
    }
    if (kind === 'red') c.redLight();
    else c.takedown();
  }

  /** The bot's case is closed (caught, or the race is over for it): its units go. */
  dropBotChase(bot) {
    const c = this.chases.get(bot);
    if (!c) return;
    c.dispose();
    this.chases.delete(bot);
  }

  _dropBotChases() {
    for (const c of this.chases.values()) c.dispose();
    this.chases.clear();
  }

  /** (a bot's case) Its units released, the room told they've gone. */
  dispose() {
    if (this.online && this.streaming && this.game.net) this._sendCops([]);
    this.streaming = false;
    for (const u of [...this.units]) this._release(u);
    if (this.suspectV) this.suspectV.policeHeld = false;
  }

  /** Each case going on, after its bot: one no longer this browser's, or over, goes. */
  _botChases(dt, realDt) {
    if (!this.chases.size) return;
    for (const [v, c] of [...this.chases]) {
      if (!v.netBot || v.gone || v.finished || (!c.active && !c.units.length)) {
        c.dispose();
        this.chases.delete(v);
        continue;
      }
      c.update(dt, realDt);
    }
  }

  /**
   * A red light run by a bot this browser drives (they don't stop for them): the
   * police make a case of it as often as its character says (personas.js red).
   */
  _botSignals() {
    const g = this.game;
    const sig = g.world?.signals;
    if (!this.online || !sig?.lights.length || !g.ai?.size || g.state === 'countdown') return;
    const tr = g.track;
    for (const v of g.ai.keys()) {
      if (!v.netBot || v.finished || v.crash || v.sc) {
        v.redPrevS = null;
        continue;
      }
      const prev = v.redPrevS;
      v.redPrevS = v.proj.s;
      if (prev == null || v.speed < 2) continue;
      for (let k = 0; k < sig.lights.length; k++) {
        const l = sig.lights[k];
        const before = tr.deltaS(prev, l.s);
        const after = tr.deltaS(v.proj.s, l.s);
        if (before > 0 && after <= 0 && before < 30 && sig.state(k) === LAMP.red && sig.since[k] > RED_GRACE && !(v.lapsDone === 0 && l.lead < GRACE_S)) {
          if (this.rnd() < (personaOf(v.persona).red ?? 0.15)) this.botOffence(v, 'red');
        }
      }
    }
  }

  /**
   * Online, after an arrest (Game._backToStart): the units after the player go and
   * the case is closed, a clean sheet from the start line. Everybody else's police stay.
   */
  afterBust() {
    this._fresh();
    this.game.policeHud?.set(null);
  }

  /** No chase, no heat, none of the player's own units on the road. */
  _fresh() {
    for (const u of [...this.units]) this._release(u);
    const g = this.game;
    if (this.online) ({ cfg: this.cfg, squad: this.squad } = onlinePolice(1));
    else {
      this.cfg = POLICE[g.settings?.difficulty] || POLICE.normal;
      this.squad = SQUAD[g.settings?.difficulty] || SQUAD.normal;
    }
    this.sendAt = 0;
    this.streaming = false; // (units sent lately: when they're gone the room is told)
    this.toward = new Set(); // (the racers near enough to be sent them)
    this.sent = new Map(); // (each unit's last heading sent: its turn rate)
    this.lastFlip = -99; // (when a unit last flipped the player)
    this.grace = 0; // s before an arrest may start counting (just back on its wheels)
    this.boxTold = false;
    this.dir = 1; // which way round the lap the chase is going: the player's way (-1: they turned round)
    this.turnT = 0;
    this.turnTold = false;
    this.hemmed = false; // the player's auto is boxed in (Police._hemmed)
    this.slotT = 0;
    this.heat = 0;
    this.level = 0;
    this.active = false;
    this.caught = false;
    this.seen = false; // a unit has the player in sight
    this.alert = 0; // s the police still know where the player is anyway
    this.boxing = false;
    this.evade = 0;
    this.bust = 0;
    this.spawnT = 0;
    this.sightT = 0;
    this.formT = 0;
    this.waveOn = false;
    this.waveT = 4;
    this.heldT = 0; // s the player has been held at a crawl
    this.awayT = 3; // s until the squad changes who runs the other side of a two-way road
    this._clearRoadblock();
    this.roadblockT = 0;
    this.t = 0;
    this.prevS = null;
    this.lastRed = -99;
    this.redLevelT = -99; // (when a red last took the case up a level: RED_LEVEL_EVERY)
    this.lastShot = -99; // (when the player last fired on them: opening fire again, see firedOn)
    this.cooldown = new Map(); // offences that mustn't count twice in a moment
    this.lastSeen = { s: 0, d: 0 };
    this.cue = null; // the signal ahead the HUD warns about
    if (g.vehicles) this._roster();
  }

  /** Every unit drawn for a moment (as Debris.precompile: their shaders compile behind the loading screen). */
  precompile(compile) {
    const roots = this.pool.map((u) => u.model.root);
    if (this.cones) roots.push(this.cones.mesh);
    // (their painted textures uploaded now, too: no hitch when the first one turns up)
    for (const u of this.pool) {
      for (const t of [u.model.map, u.model.bar.redMat.map]) if (t) this.game.renderer?.initTexture(t);
    }
    const was = roots.map((r) => r.visible);
    // (nor left out for being out of the picture: their shadows' shaders are built as they're drawn)
    const culled = [];
    for (const r of roots) {
      r.visible = true;
      r.traverse((o) => {
        if (!o.isMesh || !o.frustumCulled) return;
        o.frustumCulled = false;
        culled.push(o);
      });
    }
    const out = compile();
    roots.forEach((r, i) => (r.visible = was[i]));
    for (const o of culled) o.frustumCulled = true;
    return out;
  }

  /**
   * Everything on the road: the race's autos and the police in use, the player's
   * own and (online) everybody else's drawn here (for collisions, steering round).
   */
  _roster() {
    if (this.main) return this.main._roster(); // (a bot's case: one road, the main instance's list)
    this.traffic = [...this.game.vehicles, ...this.local];
    for (const gh of this.ghosts.values()) if (gh.u) this.traffic.push(gh.u);
  }

  /** The units this browser moves: the player's own, and those of the bots' cases it runs. */
  get local() {
    if (!this.chases.size) return this.units;
    const out = [...this.units];
    for (const c of this.chases.values()) out.push(...c.units);
    return out;
  }

  /** The units on screen: the player's own, the bots' cases', and (online) everybody else's near enough. */
  get drawn() {
    if (!this.ghosts.size && !this.chases.size) return this.units;
    const out = this.local === this.units ? [...this.units] : this.local;
    for (const gh of this.ghosts.values()) if (gh.u) out.push(gh.u);
    return out;
  }

  /** For the minimap: every unit with its lights on, near or far (anything with `pos` and `siren`). */
  get onMap() {
    if (!this.ghosts.size && !this.chases.size) return this.units;
    const out = this.local === this.units ? [...this.units] : this.local;
    for (const gh of this.ghosts.values()) out.push(gh.u && !gh.u.absent ? gh.u : gh);
    return out;
  }

  // ------------------------------------------------------------- offences
  /** The player ran a red light: a chase, or in one, the case up a level (the user's rule). */
  redLight() {
    if (this.t - this.lastRed < 2) return; // (both heads of one junction)
    this.lastRed = this.t;
    if (!this.active) {
      this.redLevelT = this.t;
      return this._offence(HEAT.redLight, 'RED LIGHT JUMPED!', true);
    }
    // (a level at most every RED_LEVEL_EVERY s: a street of lights is no reason for the top level)
    const every = this.online ? RED_LEVEL_EVERY.normal : RED_LEVEL_EVERY[this.game.settings?.difficulty] ?? RED_LEVEL_EVERY.normal;
    if (this.t - this.redLevelT >= every) {
      this.redLevelT = this.t;
      this._levelUp('RED LIGHT JUMPED!');
    } else this._offence(HEAT.redAgain * this.cfg.heatMul, 'RED LIGHT JUMPED!');
  }

  /**
   * The player took a rival down, any way at all (flipped it, shot it to pieces,
   * blew it up; online, flipped a friend). Not in a chase: one starts. In one:
   * the case goes up a level (the user's rule).
   */
  takedown() {
    if (this.active) this._levelUp('TAKEDOWN!');
    else this._offence(HEAT.takedown, 'TAKEDOWN!', true);
  }

  /**
   * In a chase, the law broken again: the case goes up a whole level, whatever heat
   * it had built to, as far as the top level (the user's rule).
   */
  _levelUp(why) {
    this._offence(Math.max(HEAT.again, Math.floor(this.heat) + 1 - this.heat), why, true);
  }

  /**
   * Online: the player drove into somebody else's police (u, one of their units).
   * In the middle of a chase (its lights on) that's getting in the way of it: a
   * case of the player's own, at once. One only pulling over is no more than
   * bumping into one's own.
   */
  obstruct(u) {
    if (u.siren) this._offence(this.active ? HEAT.obstructAgain : HEAT.obstruct, 'RAMMED THE POLICE!', true);
    else this._offence(HEAT.hitPolice * this.cfg.heatMul);
  }

  /**
   * The player fired on a police unit (u: one of theirs or, online, somebody
   * else's): an offence, a chase at once if there wasn't one. In one, opening
   * fire on them (after OPEN_FIRE s without a shot at them) takes the case up a
   * level (the user's rule); keeping on firing builds the heat as it goes. (They
   * shoot in any chase, whoever fired first: weapons/Combat.js, the user's rule.)
   */
  firedOn(u) {
    const g = this.game;
    if (!this.enabled || this.caught || g.state !== 'race' || g.player?.finished || !(this.units.includes(u) || u?.ghost)) return;
    const opening = this.t - this.lastShot > OPEN_FIRE;
    this.lastShot = this.t;
    if (this.active && opening) {
      this.cooldown.set('shot', this.t);
      return this._levelUp('SHOTS FIRED AT POLICE!');
    }
    if (this._cooling('shot', SHOT_EVERY)) return;
    this._offence(this.active ? HEAT.shootAgain : HEAT.shoot, this.active ? null : 'SHOTS FIRED AT POLICE!', true);
  }

  /**
   * A unit shot to pieces (weapons/Combat.js): it spins out and sits there
   * smoking, out of the chase (it drives off once it has burnt out). The rest
   * come on harder.
   */
  knockedOut(u) {
    if (!this.units.includes(u)) return;
    u.spinOut(18, Math.random() < 0.5 ? -1 : 1);
    u.siren = false;
    u.mode = 'leave';
    u.parked = u.fixed = false;
    this.sent?.delete(u);
    this._offence(HEAT.knockOut * this.cfg.heatMul);
  }

  /** The player knocked down a prop (world/solids.js breakable). */
  smash(br) {
    if (br.mat === 'plant') return; // (a hedge on a median: nobody is chased over a shrub)
    this._offence((HEAT.smash[br.kind] ?? HEAT.smash.other) * this.cfg.heatMul);
  }

  /** The player and rival `o` came together (imp: closing speed, m/s): a shunt, if the player did the shunting. */
  ram(o, imp) {
    if (imp < RAM_SPEED || !struck(this.game.player, o) || this._cooling(o, 1.2)) return;
    this._offence(HEAT.ram * this.cfg.heatMul);
  }

  _cooling(key, secs) {
    const last = this.cooldown.get(key);
    if (last !== undefined && this.t - last < secs) return true;
    this.cooldown.set(key, this.t);
    return false;
  }

  /** trigger: starts a chase whatever the heat was (a red light, a takedown). */
  _offence(amount, why = null, trigger = false) {
    const g = this.game;
    if (!this.enabled || this.caught || !['race', 'finished', 'results'].includes(g.state) || this.suspect?.finished) return;
    if (!this.main && g.state !== 'race') return;
    const top = this.cfg.heat + 0.5;
    // (a player who keeps losing: each offence a little less heat, progress/ease.js; single player)
    if (!this.online) amount *= 1 - EASE.heat * (g.race?.ease || 0);
    this.heat = Math.min(top, trigger ? Math.max(1, this.heat + amount) : this.heat + amount);
    if (why && !this.main) g.hud.toast(why, 'cop');
    if (this.active) this.alert = Math.max(this.alert, this.cfg.alert * 0.6);
    if (!this.active) {
      if (this.heat >= 1) this._start(why);
    } else this._heatLevel();
  }

  /** s out of sight to get away: a player who keeps losing a little sooner (progress/ease.js; single player). */
  _escapeS() {
    return this.cfg.escape * (this.online ? 1 : 1 - EASE.escape * (this.game.race?.ease || 0));
  }

  /** Into the next heat level, if the heat has got there: more units come. */
  _heatLevel() {
    const g = this.game;
    const lv = Math.min(this.cfg.heat, Math.floor(this.heat));
    if (lv <= this.level) return;
    this.level = lv;
    this._tune();
    this.spawnT = Math.min(this.spawnT, 0.6);
    if (this.main) return;
    g.policeHud.levelUp(lv);
    g.audio.sirenBlip(0.7);
  }

  /** why: the offence that started it (already toasted), if any. */
  _start(why) {
    const g = this.game;
    this.active = true;
    // (on a tuned auto, one burst of nitro would leave a lone unit standing: backup from the start)
    this.heat = Math.max(this.heat, Math.round(1 + (paceOf(this.suspect) - 1) * this.cfg.tuned));
    this.level = Math.max(1, Math.min(this.cfg.heat, Math.floor(this.heat)));
    this._tune();
    this.evade = 0;
    this.bust = 0;
    this.boxTold = false;
    this.dir = this._along(this.suspect) < -TURN_SPEED ? -1 : 1;
    this.turnT = 0;
    this.turnTold = false;
    this.alert = this.cfg.alert;
    this.spawnT = 0; // the first unit comes straight away
    this.roadblockT = 12;
    this.caseT = 0;
    // units still pulling over from the last chase turn back round, the nearest first
    const p = this.suspect;
    const left = this.units.filter((u) => u.mode === 'leave').sort((a, b) => a.pos.distanceToSquared(p.pos) - b.pos.distanceToSquared(p.pos));
    for (const u of left.slice(0, Math.min(this.level, this.cfg.units))) {
      u.mode = 'pursue';
      u.siren = true;
    }
    if (this.main) return;
    this._report('police_chase', { cause: CAUSE[why] || 'heat' });
    g.policeHud.start(this.level, why);
    g.audio.sirenBlip(1);
    g.haptics?.pulse(0.3, 0.5, 160);
  }

  _report(event, params) {
    this.report?.(event, { level: this.level, difficulty: this.online ? 'online' : this.game.settings.difficulty, ...params });
  }

  /** Online: the police as hard as this level of the case (onlinePolice). */
  _tune() {
    if (!this.online) return;
    const { cfg, squad } = onlinePolice(this.level);
    Object.assign(this.cfg, cfg); // (the drivers hold on to this one)
    this.squad = squad;
    for (const u of this.units) u.gripMul = cfg.corner * (u.kind === 'bike' ? 1.05 : 1);
  }

  // ------------------------------------------------------------- per frame
  /** The units' physics (inside the race's fixed step). */
  physics(dt) {
    for (const u of this.local) if (!u.parked) u.step(dt);
  }

  /** After the physics: police in the race's collisions (hits: as collideVehicles reports them). */
  checkHits(hits) {
    if (this.main) return this._botHits(hits);
    for (const c of this.chases.values()) c.checkHits(hits);
    const p = this.game.player;
    for (const h of hits) {
      const u = h.a.police ? h.a : h.b.police ? h.b : null;
      if (!u) continue;
      const o = u === h.a ? h.b : h.a;
      if (o.police) continue;
      // somebody else's police (online), or a bot's case this browser runs: nothing to
      // do with this player, unless they drove into one (its own browser spins it out, or not)
      if (u.ghost || this._botUnit(u)) {
        if (o === p && !p.crash && h.imp >= 6 && struck(p, u) && !this._cooling(u.ghost.key, 1.5)) this.obstruct(u);
        continue;
      }
      if (o === p) this.drivers.get(u)?.touched(); // (it peels off, then comes again)
      if (!struck(o, u)) {
        if (o === p && !p.crash) this._shoved(u, h.imp);
        continue;
      }
      const n = Math.hypot(u.pos.x - o.pos.x, u.pos.z - o.pos.z) || 1;
      const nx = (u.pos.x - o.pos.x) / n;
      const nz = (u.pos.z - o.pos.z) / n;
      // nose first into a parked jeep, flat out: over the auto goes, as into a pier
      if (o === p && u.parked && h.imp >= SLAM_SPEED && Math.sin(p.heading) * nx + Math.cos(p.heading) * nz > SLAM_HEAD && h.imp > p.slam) {
        p.slam = h.imp;
        p.slamN.set(-nx, -nz);
      }
      // hit on its right (from the -x side) it slews one way, on its left the other
      const dir = Math.sign(nx * Math.cos(u.heading) - nz * Math.sin(u.heading)) || 1;
      if (h.imp >= u.type.spinAt * (o === p ? 1 : 1.3) && !u.parked && u.spinOut(h.imp, dir)) {
        this.game.particles.dustCloud(u.pos, 10, 0.7);
        if (o === p) this._offence(HEAT.spinPolice * this.cfg.heatMul);
      } else if (o === p && h.imp >= 6 && !this._cooling(u, 1)) this._offence(HEAT.hitPolice * this.cfg.heatMul);
    }
  }

  /**
   * A unit drove into the player: the crunch costs speed, and a shove on
   * one end of the auto knocks its nose off line (it steers back on). The
   * collision alone would only speed up an auto shunted from behind.
   */
  /** One of the bots' cases' units (not the player's own, nor anybody else's): */
  _botUnit(u) {
    if (!this.chases.size) return false;
    for (const c of this.chases.values()) if (c.units.includes(u)) return true;
    return false;
  }

  /** (a bot's case) Its units driving into the bot: shoved about as the player would be. */
  _botHits(hits) {
    const p = this.suspect;
    if (!this.active || p.crash) return;
    for (const h of hits) {
      const u = this.units.includes(h.a) ? h.a : this.units.includes(h.b) ? h.b : null;
      if (!u || (u === h.a ? h.b : h.a) !== p) continue;
      if (!struck(p, u)) this._shoved(u, h.imp);
    }
  }

  _shoved(u, imp) {
    if (imp < MIN_SHOVE || this._cooling(`shove${u.seed}`, 0.4)) return;
    const g = this.game;
    const p = this.suspect;
    const sq = this.squad;
    const k = this.cfg.ram * Math.min(1, imp / 5);
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    const dx = u.pos.x - p.pos.x;
    const dz = u.pos.z - p.pos.z;
    const along = THREE.MathUtils.clamp((dx * fx + dz * fz) / 2, -1, 1);
    const side = Math.sign(-dx * fz + dz * fx) || 1; // which side of the auto it is on
    // flat out into the back of a fast auto: over it goes (as the player's own takedowns)
    const rear = along < -0.45 && Math.abs(wrapAngle(u.heading - p.heading)) < 0.9;
    if (rear && imp >= sq.flipAt && p.speed + imp * 0.6 >= sq.flipMin && this.level >= sq.flipLevel && this.t - this.lastFlip > sq.flipCool && g.crashes?.flipBy(p, u, imp)) {
      this.lastFlip = this.t;
      this._report('police_flip', { imp: Math.round(imp) });
      return;
    }
    p.heading = wrapAngle(p.heading + along * side * (0.05 + 0.11 * k));
    const keep = 1 - 0.13 * k;
    p.vx *= keep;
    p.vz *= keep;
    // the hit unsettles it (the tyres hold less for a moment); a hard one spins it round
    p.upset = Math.max(p.upset, sq.upset * (0.35 + 0.65 * Math.min(1, imp / sq.spinAt)));
    if (imp >= sq.spinAt && !this._cooling('spin', 2.5)) {
      // (struck near one end, the auto pivots about the other: the tail kicks out the far way)
      const turn = (along >= 0 ? -1 : 1) * side;
      p.yawKick += turn * Math.min(3.4, 1.6 + (imp - sq.spinAt) * 0.25);
      p.upset = 1;
      if (this.main) return; // (a bot's: nothing on the player's screen about it)
      g.hud.toast('SPUN OUT!', 'cop');
      g.chase?.addShake(0.6);
    }
  }

  /** dt: game time; realDt: wall clock. */
  update(dt, realDt = dt) {
    const g = this.game;
    const p = this.suspect;
    if (!p || !this.enabled) return;
    this.t += dt;
    const racing = (this.main ? ['race', 'finished', 'results'].includes(g.state) : g.state === 'race') && !p.finished;
    if (racing && !this.main) this._signals(p);
    if (!this.main) this._botSignals();
    else this.traffic = this.main.traffic; // (a bot's case: the one road everyone is on)
    this.prevS = p.proj.s;
    if (!this.active && this.heat > 0 && racing) this.heat = Math.max(0, this.heat - HEAT_FADE * dt);
    // the race is over for them (the finish line): the chase is off
    if (this.active && p.finished) this._end();

    if (this.active && racing) {
      // (once a visit: what to do about it; not behind a takedown's cut scene)
      if (!this.told && !this.main && !g.crashes.cine && !g.crashes.wreckCine?.active) {
        this.told = true;
        g.notify({ icon: 'siren', cls: 'cop', title: 'POLICE CHASE!', text: 'They shoot on sight — keep moving; stop and you’re caught', duration: 4.5 });
      }
      this._spawning(dt, p);
      if ((this.sightT -= dt) <= 0) {
        this.sightT = 0.1;
        this.seen = this.units.some((u) => this._sees(u, p));
      }
      this.alert = Math.max(0, this.alert - dt);
      // (going the wrong way round the lap, against everything coming, nobody misses
      // them: no getting out of sight that way)
      const known = this.seen || this.alert > 0 || this.dir < 0;
      if (known) {
        this.lastSeen.s = p.proj.s;
        this.lastSeen.d = p.proj.d;
        // the longer they're on the player's tail, the more of them
        this.heat = Math.min(this.cfg.heat + 0.5, this.heat + dt / this.cfg.heatUp);
        this._heatLevel();
      }
      this._direction(dt, p);
      this._modes(p, known, dt);
      // stopped, with police on top of you: caught (an auto tumbling over isn't
      // stopped yet: it gets its three seconds back on its wheels). Boxed in, it's
      // the same, foot down or not: pushing against a jeep gets the auto nowhere
      // (a unit lining up in front of them, or backing into its place, is still on them)
      const r2 = this.cfg.bustNear * this.cfg.bustNear;
      const placing2 = (this.cfg.bustNear + PLACING_REACH) ** 2;
      const near = this.units.some((u) => u.mode !== 'leave' && u.spinT <= 0 && u.pos.distanceToSquared(p.pos) < (u.mode === 'box' && this.drivers.get(u)?.placing ? placing2 : r2));
      this.hemmed = near && !p.crash && p.speedAbs < BOX_FROM && this._hemmed(p);
      // (a bot with them on top of it doesn't wriggle out by magic: AIDriver keeps from its rescue)
      if (this.main) p.policeHeld = near;
      // (wedged in: it can creep and steer, no more. Round bodies slide off one another,
      // so an auto at full throttle would squeeze round the corner of a jeep that's only
      // a little off its line before the arrest could count)
      if (this.hemmed && p.speedAbs > HEM_CRAWL) {
        const k = HEM_CRAWL / p.speedAbs;
        p.vx *= k;
        p.vz *= k;
      }
      // (and just back on its wheels after a flip it gets a moment to get going)
      if (p.crash) this.grace = this.squad.grace;
      else if (this.grace > 0) this.grace -= dt;
      else if ((p.speedAbs < STOPPED && near) || this.hemmed) this.bust += dt;
      else this.bust = Math.max(0, this.bust - dt * 1.5);
      // out of sight long enough: away
      if (known) this.evade = Math.max(0, this.evade - dt * 2);
      else this.evade += dt;
      if (this.bust >= BUST_TIME) this._caught();
      else if (this.evade >= this._escapeS()) this._escaped();
    }

    // ---- drive the units, keep the ones in use on hand, let the others go
    if (this.units.length) {
      const cruise = PHYS.topSpeed * p.stats.topSpeed; // (the player's auto, flat out)
      if (this.active && (this.formT -= dt) <= 0) {
        this.formT = 0.7;
        this._formation(p);
      }
      if (this.active) this._sides(dt);
      const tactic = TACTICS[Math.min(this.level, TACTICS.length - 1)];
      // they come in waves: all together for a few seconds, then a breather to
      // regroup (the player's chance to break away; the units' to run at them again)
      if ((this.waveT -= dt) <= 0) {
        this.waveOn = !this.waveOn;
        this.waveT = this.waveOn ? 3 + this.rnd() * 2.5 : 5 + this.rnd() * 4 - this.level * 0.4;
      }
      // (nobody crawls behind a block for minutes: past a point they let go, and come again)
      const crawl = this.active && !this.boxing && p.speedAbs < this.cfg.blockFloor + 4;
      this.heldT = crawl ? this.heldT + dt : Math.max(0, this.heldT - dt * 2);
      if (this.heldT > HOLD_MAX) {
        this.heldT = 0;
        this.waveOn = false;
        this.waveT = Math.max(this.waveT, 5);
      }
      const sq = this.squad;
      // (a run at the player's back, hard enough to flip them: when they're going fast, now and then)
      const charge = this.active && this.level >= sq.flipLevel && this.t - this.lastFlip > sq.flipCool && p.speed > sq.flipMin && !p.crash && !p.sc ? sq.charge : 0;
      const ctx = { player: p, top: cruise * this.cfg.speed * (1 + 0.02 * Math.max(0, this.level - 1)), cruise, pace: paceOf(p), others: this.traffic, lastSeen: this.lastSeen, squeeze: this.waveOn && this._squeeze(p), regroup: !this.waveOn, tactic, charge, flipAt: sq.flipAt, dir: this.dir, hemmed: this.hemmed };
      for (const u of this.units) {
        if (u.wrecked) {
          // (shot out: nobody at the wheel, it just stands there burning)
          Object.assign(u.controls, { throttle: 0, brake: 1, steer: 0, nitro: false, drift: false });
          continue;
        }
        this.drivers.get(u)?.update(dt, ctx);
      }
      this._tidy(realDt);
    }
    if (this.main) {
      // (a bot's case: long enough, and it got away; the main instance draws its units
      // and sounds their sirens)
      if (this.active && (this.caseT = (this.caseT || 0) + dt) > BOT_CASE_MAX) this._escaped();
      if (this.online) this._stream();
      return;
    }
    this._botChases(dt, realDt);
    this._effects(dt, this.game.player);
    this._hud(p);
    if (this.online) this._stream();
  }

  /**
   * On a two-way road up to half the squad runs the other carriageway alongside the
   * player, in turns: never all of them, never a unit on its own, so there's
   * always someone on the player's side of the median and someone across it.
   */
  _sides(dt) {
    const list = this.units.filter((u) => u.mode === 'pursue' && !u.parked);
    const newTurn = (this.awayT -= dt) <= 0;
    // (long enough to be worth it: getting to a gap in the median and over takes about 8 s)
    if (newTurn) this.awayT = 15 + this.rnd() * 9;
    const n = list.length >> 1;
    const away = newTurn ? 0 : list.filter((u) => this.drivers.get(u).away).length;
    // (half of whoever is in the chase now: one that joins mid-turn doesn't wait for the next)
    if (!newTurn && away === n) return;
    // (a shuffle: whoever sat it out last time is as likely as any)
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(this.rnd() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    // (those already over there stay, if the numbers allow it)
    if (!newTurn) list.sort((a, b) => this.drivers.get(b).away - this.drivers.get(a).away);
    list.forEach((u, k) => (this.drivers.get(u).away = k < n));
  }

  /**
   * Who does what, by where they are, as a squad: whoever is ahead of the
   * player blocks; once the heat is up the nearest behind goes round to join
   * it; bikes take the flanks, one each side where it can; the rest shunt.
   */
  _formation(p) {
    const tr = this.game.track;
    const sq = this.squad;
    const list = this.units.filter((u) => u.mode === 'pursue' && !u.parked).map((u) => ({ u, gap: this.dir * tr.deltaS(u.proj.s, p.proj.s) })).sort((a, b) => a.gap - b.gap);
    let flanks = 0;
    // (one in front blocks: whoever is there already, or, with enough of them, one goes round)
    let cutting = list.some((e) => e.gap < -1.5);
    const sendRound = list.length >= sq.cutFrom && this.level >= sq.cutLevel;
    list.forEach(({ u, gap }, k) => {
      const drv = this.drivers.get(u);
      const rearmost = k === list.length - 1 && list.length >= 2;
      if (gap < -1.5) drv.role = 'cut';
      else if (!cutting && sendRound && u.kind === 'jeep' && !rearmost) {
        drv.role = 'cut';
        cutting = true;
      } else if (!rearmost && flanks < sq.flanks && (u.kind === 'bike' || gap < 14)) {
        drv.role = 'flank';
        // (the side it is already on, unless a squad mate has that one)
        const mine = Math.sign(u.proj.d - p.proj.d) || 1;
        drv.side = flanks === 1 ? -this._flankSide : mine;
        this._flankSide = drv.side;
        flanks++;
      } else drv.role = 'ram'; // (and there's always one on their tail)
    });
    // the box is complete (in front, beside, behind, all close): say so, once a chase
    if (!this.boxTold && list.length >= 3 && list.length >= sq.cutFrom) {
      const close = (e) => Math.abs(e.gap) < 16;
      const role = (r) => list.some((e) => this.drivers.get(e.u).role === r && close(e));
      if (role('cut') && role('flank') && role('ram')) {
        this.boxTold = true;
        this.game.hud.toast('BOXED IN!', 'cop');
      }
    }
  }

  /** Two or more units right on the player: they work together to stop them (a rolling block). */
  _squeeze(p) {
    if (!this.active) return false;
    const tr = this.game.track;
    let n = 0;
    for (const u of this.units) if (u.mode === 'pursue' && u.spinT <= 0 && Math.abs(tr.deltaS(u.proj.s, p.proj.s)) < 14) n++;
    return n >= 2;
  }

  /**
   * Did the player cross a stop line on red? Also: the signal ahead, for the HUD;
   * and a green one ahead turning against the player as it comes up to it, now and
   * then (the user's call: more red lights), with an amber's warning to stop in.
   */
  _signals(p) {
    const sig = this.game.world.signals;
    this.cue = null;
    if (!sig?.lights.length || this.prevS === null) return;
    const tr = this.game.track;
    // (fewer each on a street of lights, and the rest a green wave: LURE_PER_KM)
    const { lure, wave } = signalOdds(this.online ? LURE.normal : LURE[this.game.settings?.difficulty] ?? LURE.normal, sig.lights.length, tr.length);
    let nearest = 141;
    for (let k = 0; k < sig.lights.length; k++) {
      const l = sig.lights[k];
      const before = tr.deltaS(this.prevS, l.s);
      const after = tr.deltaS(p.proj.s, l.s);
      // (once each time round: decided as the player comes within LURE.at of it, forgotten once by)
      if (after <= 0 || after > 220) l.lured = false;
      else if (!l.lured && p.speed > 8 && !p.sc && after / p.speed < LURE.at[1] && !(p.lapsDone === 0 && l.lead < GRACE_S)) {
        l.lured = true;
        const eta = after / p.speed;
        if (eta > LURE.at[0] && this.rnd() < lure) {
          if (sig.greenLeft(k) > eta) sig.turnAmber(k);
          else {
            const red = sig.redLeft(k);
            if (red > 0 && red < eta + 0.5) sig.holdRed(k);
          }
        } else if (wave > 0 && this.rnd() < wave) sig.greenFor(k, eta + 1.5);
      }
      const state = sig.state(k);
      // (through a lane, round a signal, or tumbling: no offence)
      if (before > 0 && after <= 0 && before < 30 && state === LAMP.red && sig.since[k] > RED_GRACE && p.speed > 2 && !p.sc && !p.crash) this.redLight();
      if (after > 0 && after < nearest && (state === LAMP.red || state === LAMP.amber)) {
        nearest = after;
        this.cue = state;
      }
    }
  }

  _spawning(dt, p) {
    const lite = this.game.lite;
    // (online: the level's squad, whatever the screen: see ONLINE_UNITS)
    const want = this.online ? ONLINE_UNITS[this.level].length : Math.min(this.level, this.cfg.units, lite ? 3 : 5);
    const list = this.units.filter((u) => u.mode !== 'leave' && u.mode !== 'block');
    const chasers = list.length;
    if (chasers < want && (this.spawnT -= dt) <= 0) {
      const kind = this.online ? this._nextKind(list) : this.cfg.order[chasers] || 'jeep';
      // (online, at most two of a kind on the road for this player: one still
      // pulling over from an earlier chase turns back rather than another coming)
      if (this.online && this._turnBack(kind)) return;
      // once the heat is up, some pull out of a side street ahead to cut the player off
      const sq = this.squad;
      const u = (chasers >= 1 && this.dir > 0 && this.level >= sq.aheadLevel && this.rnd() < sq.ahead && this._spawnAhead(kind, p)) || this._spawnBehind(kind, p);
      this.spawnT = u ? (2.5 + this.rnd() * 2) * (1.15 - 0.1 * this.level) : 0.5; // (the hotter, the sooner backup comes)
      if (u && u.mode !== 'wait') {
        const drv = this.drivers.get(u);
        drv.role = ROLES[chasers % ROLES.length];
        drv.side = chasers % 2 ? 1 : -1; // (the flankers take a side each)
      }
    }
    // (roadblocks go up ahead the usual way round: not for a player going back the other way)
    if (this.cfg.roadblock && this.level >= this.cfg.roadblock && !this.roadblock && this.dir > 0 && (this.roadblockT -= dt) <= 0) {
      this.roadblockT = this._roadblock(p) ? 36 - this.level * 4 : 3;
    }
  }

  /** Into the chase from out of sight behind the player, up to their speed. */
  _spawnBehind(kind, p) {
    const tr = this.game.track;
    this._viewFrustum();
    // (close enough that they have the player in sight, behind the camera; with
    // the player out of sight backup doesn't magically have them in its sights)
    const lost = !this.seen && this.alert <= 0;
    for (const k of lost ? [1.3, 1.5, 1.7, 2] : [0.85, 1, 0.7, 1.15]) {
      const back = Math.max(45, this.cfg.sight * paceOf(p) * k);
      const s = tr.wrapS(p.proj.s - this.dir * back); // (behind them, whichever way round they're going)
      const d = (this.rnd() - 0.5) * 2 * (tr.hwAt(tr.indexAt(s)) - 2);
      const at = tr.pointAt(s, d, this._v);
      if (this._blocked(at, 8) || this._inView(at, 170)) continue;
      return this._place(kind, s, d, Math.max(0, p.speed) * 0.95, this.dir);
    }
    return null;
  }

  /** Waiting at the mouth of a side street a little way ahead (it pulls out as the player comes). */
  _spawnAhead(kind, p) {
    const tr = this.game.track;
    const list = (tr.junctions || []).filter((j) => {
      const a = tr.deltaS(p.proj.s, j.s);
      return a > 150 && a < 250;
    });
    if (!list.length) return null;
    const j = list[Math.floor(this.rnd() * list.length)];
    const d = j.side * (tr.hwAt(tr.indexAt(j.s)) - 1.3);
    const at = tr.pointAt(j.s, d, this._v);
    if (this._blocked(at, 8)) return null;
    const u = this._place(kind, j.s, d, 0);
    if (!u) return null;
    u.parked = u.fixed = true;
    u.mode = 'wait';
    u.heading = wrapAngle(u.heading + j.side * 0.35); // (nosing out towards the middle of the road)
    u.snapRender();
    this.drivers.get(u).role = 'cut';
    return u;
  }

  /**
   * Jeeps parked across the road some way ahead, round a bend or past the fog
   * if possible, with one gap (cfg.gap wide, or a little more) to get through.
   * Every jeep stands on the road, between its walls (planRoadblock). Returns
   * true if one went up.
   */
  _roadblock(p) {
    const g = this.game;
    const tr = g.track;
    this._viewFrustum();
    const free = this.pool.filter((u) => !u.inUse && u.kind === 'jeep').length;
    if (free < 2) return false;
    for (let ahead = 300; ahead <= 440; ahead += 20) {
      const s = tr.wrapS(p.proj.s + ahead);
      if (!this._roadblockSpot(s) || this._inView(tr.pointAt(s, 0, this._v), 200)) continue;
      const plan = this._planRoadblock(s, free);
      if (plan && this._putRoadblock(s, plan)) return true;
    }
    return false;
  }

  /** Where a roadblock's jeeps would stand at s (planRoadblock): as many as the road has room for, up to `free`. */
  _planRoadblock(s, free = 3) {
    const g = this.game;
    const { L, R } = this._blockEdges(s);
    return planRoadblock(L, R, Math.min(g.lite ? 2 : 3, free), this.cfg.gap + (g.lite ? 0.4 : 0), this.rnd);
  }

  /**
   * How far the road's walls are either side of the centre line round s (m),
   * less what a parked jeep keeps off them: the race road's own kerbs (not over
   * a median to the far carriageway), and the parapets on a flyover's deck.
   */
  _blockEdges(s) {
    const tr = this.game.track;
    let L = Infinity;
    let R = Infinity;
    // (from one end of the jeeps' footprint along the road to the other; the
    // kerbs where they are here: a street of its own widths, layout.sections)
    for (let ds = -BLOCK_REACH; ds <= BLOCK_REACH; ds += tr.ds / 2) {
      const i = tr.indexAt(s + ds);
      const kerb = tr.hwAt(i) + ROADSIDE;
      L = Math.min(L, kerb, tr.wallL ? tr.wallL[i] : kerb);
      R = Math.min(R, kerb, tr.wallR ? tr.wallR[i] : kerb);
    }
    return { L: L - BLOCK_WALL, R: R - BLOCK_WALL };
  }

  /** Park a plan's jeeps across the road at s. Returns whether the roadblock went up. */
  _putRoadblock(s, plan) {
    const tr = this.game.track;
    const units = [];
    for (const j of plan.jeeps) {
      const u = this._place('jeep', s + (units.length % 2 ? BLOCK_STAGGER : -BLOCK_STAGGER), j.c, 0);
      if (!u) break;
      u.parked = u.fixed = true;
      u.mode = 'block';
      u.heading = wrapAngle(u.heading + j.side * plan.angle); // (broadside, in a shallow V: angled in on a narrow road)
      u.snapRender();
      units.push(u);
    }
    if (units.length < plan.jeeps.length) {
      for (const u of units) this._release(u);
      return false;
    }
    this.roadblock = { s, units, t: 0, warned: false };
    tr.blockade = { s, d: plan.gc }; // (rivals and the other units make for the gap: see AIDriver)
    this._setCones(s, plan.gc, plan.gw);
    return true;
  }

  /** Straight enough, at street level, clear of side streets, lanes and signals. */
  _roadblockSpot(s) {
    const tr = this.game.track;
    if (tr.isClosed?.(s - 30) || tr.isClosed?.(s + 30)) return false;
    if (calmAt(tr, s, 45, 45)) return false; // (none by a temple or under a gate: holdFire.js)
    for (let ds = -25; ds <= 25; ds += 5) {
      const i = tr.indexAt(s + ds);
      const hw = tr.hwAt(i);
      if (Math.abs(tr.curv[i]) > 1 / 180 || tr.mouth?.[i] || tr.roofed?.[i]) return false;
      if ((tr.openL?.[i] || 0) > hw + 0.1 || (tr.openR?.[i] || 0) > hw + 0.1) return false;
    }
    const sig = this.game.world.signals;
    return !sig?.lights.some((l) => Math.abs(tr.deltaS(l.s, s)) < 40);
  }

  /** dir: -1 facing back round the lap (after a player going that way). */
  _place(kind, s, d, speed, dir = 1) {
    const g = this.game;
    // (online only that kind, and never past two of them: the rest of the pool shows everybody else's)
    let u = this.online
      ? this.units.filter((x) => x.kind === kind).length < ONLINE_MAX[kind] && this.pool.find((x) => !x.inUse && x.kind === kind)
      : this.pool.find((x) => !x.inUse && x.kind === kind) || this.pool.find((x) => !x.inUse);
    // (a bot's case: only units the player's own chase could never need, BOT_UNITS at most)
    if (u && this.main) {
      const free = this.pool.filter((x) => !x.inUse && x.kind === kind).length;
      const keep = ONLINE_MAX[kind] - this.main.units.filter((x) => x.kind === kind).length;
      if (this.units.length >= BOT_UNITS || free <= keep) u = null;
    }
    if (!u) return null;
    const tr = g.track;
    // (never past a sprint's barricades, on the closed road: a unit from there couldn't come)
    if (tr.isClosed?.(s)) return null;
    u.track = tr;
    u.reset();
    u.remote = false;
    u.ghost = null;
    u.tuneTo(this.suspect?.stats);
    u.place(s, d);
    if (dir < 0) this._turnRound(u);
    const fr = tr.frameAt(s, this._fr);
    u.vx = fr.tx * speed * dir;
    u.vz = fr.tz * speed * dir;
    u.speed = speed;
    u.inUse = true;
    u.siren = true;
    u.mode = 'pursue';
    u.model.root.visible = true;
    g.combat?.arm(u); // (full health, its guns cold)
    this.drivers.set(u, new PoliceDriver(u, tr, g.racing, this.cfg, this.rnd));
    this.units.push(u);
    this._roster();
    return u;
  }

  /** Faces it the other way down the road (where it is, no speed changed). */
  _turnRound(u) {
    u.heading = wrapAngle(u.heading + Math.PI);
    u.snapRender();
  }

  /**
   * Online: the next unit the level's squad is short of (ONLINE_UNITS: two
   * jeeps and two bikes at most), given the units chasing now.
   */
  _nextKind(list) {
    const out = { jeep: 0, bike: 0 };
    for (const u of list) out[u.kind]++;
    const need = { jeep: 0, bike: 0 };
    for (const kind of ONLINE_UNITS[this.level]) if (++need[kind] > out[kind]) return kind;
    return ONLINE_UNITS[this.level][0] || 'jeep';
  }

  /**
   * Online, two of that kind already on the road for this player (one of them
   * still pulling over from an earlier chase): it turns back into this one.
   * Returns whether one did.
   */
  _turnBack(kind) {
    if (this.units.filter((x) => x.kind === kind).length < ONLINE_MAX[kind]) return false;
    const u = this.units.find((x) => x.kind === kind && x.mode === 'leave');
    if (!u) return false;
    u.mode = 'pursue';
    u.siren = true;
    u.parked = u.fixed = false;
    this.spawnT = 1;
    return true;
  }

  _release(u) {
    this._liftSkid(u);
    this.sent?.delete(u);
    u.inUse = false;
    u.siren = false;
    u.mode = 'idle';
    u.parked = u.fixed = false;
    u.model.root.visible = false;
    this.drivers.delete(u);
    const k = this.units.indexOf(u);
    if (k >= 0) this.units.splice(k, 1);
    this._roster();
  }

  /** Its tyres off the road for good: the next tyre mark doesn't join up with this one. */
  _liftSkid(u) {
    if (!u.skidding) return;
    for (const key of u.skidKeys || []) this.game.skids?.lift(key);
    u.skidding = false;
  }

  /** Anything (auto or unit) within r of a spot? */
  _blocked(at, r) {
    const r2 = r * r;
    return this.traffic.some((v) => !v.absent && v.pos.distanceToSquared(at) < r2);
  }

  _viewFrustum() {
    const cam = this.game.camera;
    cam.updateMatrixWorld();
    this._frustum.setFromProjectionMatrix(this._m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  }

  /** Would a unit popping up at `at` be seen (in front of the camera, nearer than range)? */
  _inView(at, range) {
    const cam = this.game.camera.position;
    if (at.distanceToSquared(cam) > range * range) return false;
    return this._frustum.containsPoint(this._w.set(at.x, at.y + 1, at.z));
  }

  /**
   * Can unit u see the player? Near enough, round the lap the right way,
   * at their level (not up on a flyover over them), and with nothing but
   * street between them: a straight line that leaves the street's walls
   * cuts across a corner, through the buildings. A lane off the road (a
   * shortcut) hides the player but for a unit right on them.
   */
  _sees(u, p) {
    if (u.mode === 'leave' || u.spinT > 0.6) return false;
    const range = u.parked ? 60 : this.cfg.sight * paceOf(p);
    const d3 = u.pos.distanceTo(p.pos);
    if (d3 > range || Math.abs(u.pos.y - p.pos.y) > 4.5) return false;
    if (p.sc) return d3 < 22;
    const tr = this.game.track;
    const gap = tr.deltaS(u.proj.s, p.proj.s);
    if (Math.abs(gap) > range * 1.4) return false;
    for (const f of [0.25, 0.5, 0.75]) {
      const x = u.pos.x + (p.pos.x - u.pos.x) * f;
      const z = u.pos.z + (p.pos.z - u.pos.z) * f;
      tr.project(x, z, tr.indexAt(u.proj.s + gap * f), this._pj);
      const i = this._pj.index;
      const wall = tr.wallL ? (this._pj.d < 0 ? tr.wallL : tr.wallR)[i] : tr.hwAt(i) + 4.5;
      if (Math.abs(this._pj.d) > wall + 2) return false;
    }
    return true;
  }

  /** How fast the player is going round the lap (m/s, - back the other way). */
  _along(p) {
    const tr = this.game.track;
    const i = p.proj.index;
    return p.vx * tr.tx[i] + p.vz * tr.tz[i];
  }

  /**
   * The player turned round and is going back the other way round the lap (or
   * came back the right way again): the chase turns with them. Units turn round
   * on the road (PoliceDriver), backup comes from behind them that way, and a
   * unit left far off pops back in behind them: nobody gets away by turning round.
   */
  _direction(dt, p) {
    this.turnT = this._along(p) * this.dir < -TURN_SPEED ? this.turnT + dt : 0;
    if (this.turnT < TURN_AFTER) return;
    this.dir = -this.dir;
    this.turnT = 0;
    this.formT = 0; // (who does what, again: the one in front is now behind)
    // (they saw them turn round: the units turn too, and the call goes out; going the
    // wrong way the player stays known, see update)
    this.alert = Math.max(this.alert, this.cfg.alert);
    if (this.dir < 0 && !this.turnTold) {
      this.turnTold = true;
      this.game.hud.toast('THEY TURN ROUND TOO!', 'cop');
    }
  }

  /**
   * Boxed in: three of the four sides of the player's auto (in front, behind and
   * either side) closed off, the way it's pushing (in front, or behind it in
   * reverse) among them, two of them by units right up against it, the others by
   * more units, rivals or the street's walls. With nowhere to go the throttle
   * gets them nowhere: the arrest counts as if they'd stopped.
   */
  _hemmed(p) {
    const tr = this.game.track;
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    const closed = [0, 0, 0, 0]; // front, back, one side, the other (1: closed, 2: by a unit)
    // (o: half length and half width, turned ao from the auto; the room between them along
    // the line between their centres, and which side of the auto that is: in front within
    // 45° of its nose, behind past 135°, so an auto knocked a little askew is just as boxed)
    const near = (x, z, len, w, ao, unit) => {
      const dx = x - p.pos.x;
      const dz = z - p.pos.z;
      const dist = Math.hypot(dx, dz) || 1e-3;
      const f = (dx * fx + dz * fz) / dist;
      const l = (dx * fz - dz * fx) / dist;
      const mine = Math.abs(f) * HALF_AUTO + Math.abs(l) * p.halfW;
      const c = Math.abs(f * Math.cos(ao) + l * Math.sin(ao));
      const theirs = c * len + Math.sqrt(Math.max(0, 1 - c * c)) * w;
      if (dist - mine - theirs > HEM_ROOM) return;
      const k = f > 0.7071 ? 0 : f < -0.7071 ? 1 : l > 0 ? 2 : 3;
      closed[k] = Math.max(closed[k], unit ? 2 : 1);
    };
    for (const o of this.traffic) {
      if (o === p || o.absent || Math.abs(o.pos.y - p.pos.y) > 2) continue;
      if (o.police && (o.mode === 'leave' || o.spinT > 0)) continue;
      if (Math.abs(o.pos.x - p.pos.x) > 9 || Math.abs(o.pos.z - p.pos.z) > 9) continue;
      // (somebody else's police in the way are in the way, like a rival: not boxing them in)
      near(o.pos.x, o.pos.z, o.police ? LEN[o.kind] : HALF_AUTO, o.halfW, o.heading - p.heading, !!o.police && !o.ghost);
    }
    // the street's walls, either side, a little way up and down
    if (tr.wallL) {
      const i = p.proj.index;
      for (const d of [-tr.wallL[i], tr.wallR[i]]) {
        for (const ds of [-2, 0, 2]) {
          const at = tr.pointAt(p.proj.s + ds, d, this._tmp);
          near(at.x, at.z, 0, 0, 0, false);
        }
      }
    }
    let shut = 0;
    let byUnits = 0;
    for (const k of closed) {
      if (k) shut++;
      if (k === 2) byUnits++;
    }
    return !!closed[p.speed < -0.5 ? 1 : 0] && shut >= 3 && byUnits >= 2;
  }

  /** Each unit's mode: chase, close in round a stopped player, or search (known: where they are). */
  _modes(p, known, dt = 0) {
    const tr = this.game.track;
    this.boxing = p.speedAbs < (this.boxing ? 9 : BOX_FROM) || !!p.crash;
    let regroup = false;
    for (const u of this.units) {
      const gap = this.dir * tr.deltaS(u.proj.s, p.proj.s);
      if (u.mode === 'wait') {
        // the player is nearly level with the side street: out it comes (the hotter
        // the chase, the later it leaves it: right in front of them)
        if (gap > -Math.max(30, Math.max(0, p.speed) * (this.level >= 3 ? 1.5 : 2.3))) {
          u.parked = u.fixed = false;
          u.mode = 'pursue';
        }
        continue;
      }
      if (u.mode === 'leave' || u.mode === 'block') continue;
      // (behind them, from 35 m; one that pulled up beyond them, from as far as it will
      // back up: otherwise it waits up the road for a player who has stopped, for ever)
      const mode = this.boxing && gap < 35 && gap > -(BACK_FAR + 6) ? 'box' : known ? 'pursue' : 'search';
      if (mode === 'box' && u.mode !== 'box') regroup = true;
      u.mode = mode;
    }
    // (and again now and then while they close in: one that has got over the median, or round a rival, gets a place)
    this.slotT -= dt;
    if (regroup || (this.boxing && this.slotT <= 0)) {
      this.slotT = 1;
      this._slots(p);
    }
  }

  /**
   * Places round a stopped player for the units closing in: in front (the place
   * that stops them), behind, and either side (not a side the wall already closes
   * off). Shared out so the box is as full as it can be (in front matters most,
   * then behind), and then so the units have the least way to go: one past a place
   * backs into it (slowly, the further the costlier; up to BACK_FAR), one over the
   * median can't get there (it gets one once it's over), a jeep holds the front
   * better than a bike. Whoever is left over queues on its own side of the player.
   */
  _slots(p) {
    const tr = this.game.track;
    const dir = this.dir;
    const lanes = this.game.racing?.lanes;
    const pd = p.proj.d;
    const pFar = lanes ? lanes.isFar(p.proj.index, pd) : false;
    const lim = tr.hwAt(p.proj.index) + 3;
    const box = this.units.filter((u) => u.mode === 'box').slice(0, 6);
    const places = [
      { k: 'front', worth: 1000 },
      { k: 'back', worth: 600 },
      { k: 1, worth: 400 },
      { k: -1, worth: 400 },
    ];
    const placeFor = (u, k) => {
      const len = LEN[u.kind] + HALF_AUTO + 0.5;
      if (k === 'front') return { ds: len, dd: 0 };
      if (k === 'back') return { ds: -len, dd: 0 };
      const dd = k * (u.halfW + 0.7 + 0.6);
      return Math.abs(pd + dd) < lim ? { ds: 0.4, dd } : null;
    };
    const cost = (u, k, at) => {
      const ahead = dir * tr.deltaS(p.proj.s, u.proj.s); // (where it is from the player, along the road)
      if (ahead > at.ds + BACK_FAR) return Infinity; // (further past it than it will back up)
      if (lanes && lanes.isFar(u.proj.index, u.proj.d) !== pFar) return Infinity;
      let c = Math.abs(at.ds - ahead) + Math.abs(at.dd - (u.proj.d - pd)) * 1.5;
      if (ahead > at.ds + 1.5) c += 20 + (ahead - at.ds) * 2; // (backing into it is slow)
      if (k === 'front' && ahead < -8) c += 300; // (a long way back: round the player is a long way)
      if (k === 'front' && u.kind === 'bike') c += 6;
      return c;
    };
    // (every way of sharing four places among at most six units: a few hundred, a second)
    const gain = places.map((pl) => box.map((u) => {
      const at = placeFor(u, pl.k);
      const c = at ? cost(u, pl.k, at) : Infinity;
      return c < Infinity ? { at, v: pl.worth - c } : null;
    }));
    let best = { v: 0, pick: places.map(() => -1) };
    const pick = places.map(() => -1);
    const used = new Set();
    const search = (j, v) => {
      if (j === places.length) {
        if (v > best.v) best = { v, pick: [...pick] };
        return;
      }
      pick[j] = -1;
      search(j + 1, v); // (left empty)
      box.forEach((u, n) => {
        const g = gain[j][n];
        if (!g || g.v <= 0 || used.has(n)) return;
        used.add(n);
        pick[j] = n;
        search(j + 1, v + g.v);
        used.delete(n);
        pick[j] = -1;
      });
    };
    search(0, 0);
    const placed = new Set();
    best.pick.forEach((n, j) => {
      if (n < 0) return;
      this.drivers.get(box[n]).slot = gain[j][n].at;
      placed.add(box[n]);
    });
    // (the rest queue up behind, or, one already in front of the player, in front:
    // never at the far end of the box from where it is, a place it may not get to)
    let back = 0;
    let front = 0;
    for (const u of this.units) {
      if (u.mode !== 'box' || placed.has(u)) continue;
      const gap = (LEN[u.kind] + HALF_AUTO + 0.5) * 2 + 1;
      const ahead = dir * tr.deltaS(p.proj.s, u.proj.s) > 2;
      this.drivers.get(u).slot = ahead ? { ds: gap + 5 * front++, dd: 0 } : { ds: -gap - 5 * back++, dd: 0 };
    }
  }

  /** Caught: hand over to the game (the race ends there; online, it's back to the start). */
  _caught() {
    const g = this.game;
    this.caught = true;
    this.active = false;
    this.bust = BUST_TIME;
    for (const u of this.units) if (u.mode !== 'leave' && !u.parked) u.mode = 'box';
    this._slots(this.suspect);
    if (this.main) {
      // (a bot's case: the room sees its units go and the bot back on the start line)
      if (this.online) {
        this._sendCops([]);
        this.streaming = false;
      }
      this.onBust?.(this.suspect);
      return;
    }
    this._report('police_busted');
    // online: the units vanish from everybody else's road at once (the arrest is
    // this player's to watch), and they're told why the auto is off to the start
    if (this.online) {
      this._sendCops([]);
      this.streaming = false;
    }
    g.onBusted(Math.round(this.cfg.fine * Math.max(1, this.level)), this.level);
  }

  // ------------------------------------------------- online: the room's police
  /**
   * The units after this player, to the others: ~10 times a second while there
   * are any, to the racers near enough to see them (NEAR_IN), and once more to
   * everybody when they've all gone, so nobody is left looking at them.
   */
  _stream() {
    const mp = this.game.mp;
    if (!mp) return;
    const now = mp.serverNow();
    if (now < this.sendAt) return;
    this.sendAt = Math.max((this.sendAt || now) + SEND_EVERY, now); // (on the beat, whatever the frame rate)
    const list = this.caught ? [] : this.units;
    if (!list.length) {
      if (this.streaming) this._sendCops([]);
      this.streaming = false;
      return;
    }
    this.streaming = true;
    this.beat = !this.beat;
    const to = this._audience(list, !this.beat);
    if (to.length) this._sendCops(list.slice(0, SEND_MAX), to);
  }

  /** [server time, state (heat level, + CAUGHT), each unit's numbers] (to: these racers, or everybody). */
  _sendCops(list, to = null) {
    const g = this.game;
    const now = g.mp.serverNow();
    const at = Math.round(now - (g.acc || 0) * 1000); // (the last physics step's poses)
    const d = [at, this.level + (this.caught ? CAUGHT : 0)];
    for (const u of list) d.push(...this._record(u, at));
    g.mp.cops(d, to, this.as);
  }

  /** One unit, as UNIT_FIELDS says (and RemoteDriver wants it at the other end). */
  _record(u, at) {
    const r = (x, k) => Math.round(x * k) / k;
    const last = this.sent.get(u);
    const dts = last ? (at - last.t) / 1000 : 0;
    const yaw = dts > 0.001 && dts < 1 ? wrapAngle(u.heading - last.h) / dts : 0;
    this.sent.set(u, { t: at, h: u.heading });
    const c = u.controls;
    const gun = u.model.gunner; // (the officer at the window: friends see him lean out and shoot too)
    const flags =
      (c.throttle > 0 ? UFLAG.throttle : 0) | (c.brake > 0 ? UFLAG.brake : 0) | (u.nitroActive ? UFLAG.nitro : 0) | (u.driftAmt > 0.5 ? UFLAG.drift : 0) |
      (u.siren ? UFLAG.siren : 0) | (u.wantWheelie ? UFLAG.wheelie : 0) | (u.wantStoppie ? UFLAG.stoppie : 0) | (u.spinT > 0 ? UFLAG.spin : 0) |
      (u.arms?.trigger ? UFLAG.fire : 0) | (gun?.want ? UFLAG.gunner : 0) | (gun?.side ? UFLAG.gunnerRight : 0) | (gun?.firing ? UFLAG.gunnerFire : 0);
    const look = (u.kind === 'bike' ? 1 : 0) + (u.kind === 'jeep' && u.seed % 2 ? 2 : 0); // (policeModel: an odd seed is a navy jeep)
    return [u.seed, look, r(u.pos.x, 100), r(u.pos.y, 10), r(u.pos.z, 100), r(u.heading, 1000), r(u.vx, 10), r(u.vz, 10), r(yaw, 100), r(u.steerSmooth, 100), flags];
  }

  /** The racers near enough to the units (or to this player) to be sent them (closeOnly: just the CLOSE ones). */
  _audience(list, closeOnly = false) {
    const g = this.game;
    const out = [];
    const flat = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
    const who = this.suspect;
    for (const [pid, v] of g.net.byPid) {
      // (a bot's case: not to the bot, nor the player here: this browser has them)
      if (v === g.player || v === who || v.netBot) continue;
      const r = (this.toward.has(pid) ? NEAR_OUT : NEAR_IN) ** 2;
      const d2 = v.gone || v.absent ? Infinity : Math.min(flat(v.pos, who.pos), ...list.map((u) => flat(v.pos, u.pos)));
      if (d2 < r) {
        this.toward.add(pid);
        if (!closeOnly || d2 < CLOSE * CLOSE) out.push(pid);
      } else this.toward.delete(pid);
    }
    return out;
  }

  /**
   * Somebody else's police (racer `pid`'s browser runs their chase): d as
   * _sendCops makes it. Each unit is drawn as they have it (RemoteDriver, as a
   * friend's auto is), a unit no longer listed has gone, and a racer just caught
   * takes all theirs with them.
   */
  onNet(pid, d) {
    const g = this.game;
    if (!this.online || !g.net || !Array.isArray(d) || d.length < 2 || d.length > 2 + SEND_MAX * UNIT_FIELDS || (d.length - 2) % UNIT_FIELDS) return;
    for (const x of d) if (typeof x !== 'number' || !Number.isFinite(x)) return;
    const racer = g.net.byPid.get(pid);
    if (!racer || racer === g.player) return;
    const now = g.mp.serverNow();
    const live = new Set();
    for (let k = 2; k < d.length; k += UNIT_FIELDS) {
      const key = `${pid}:${d[k] | 0}`;
      if (live.has(key)) continue;
      live.add(key);
      let gh = this.ghosts.get(key);
      if (!gh) {
        const look = d[k + 1] | 0;
        gh = { key, pid, kind: look & 1 ? 'bike' : 'jeep', navy: !!(look & 2), u: null, drv: null, pos: { x: 0, z: 0 }, siren: false, flags: 0, pose: null, heard: 0 };
        this.ghosts.set(key, gh);
      }
      const [x, y, z, h, vx, vz, yaw, steer, flags] = d.slice(k + 2, k + UNIT_FIELDS);
      // (as a friend's pose: RemoteDriver.POSE; forward speed from the velocity and the nose)
      gh.pose = [d[0], x, y, z, h, vx, vz, vx * Math.sin(h) + vz * Math.cos(h), yaw, steer, 0, flags & 15, 0, 0];
      gh.pos.x = x;
      gh.pos.z = z;
      gh.flags = flags | 0;
      gh.siren = !!(gh.flags & UFLAG.siren);
      gh.heard = now;
      if (gh.drv) gh.drv.push(gh.pose, now);
    }
    for (const gh of [...this.ghosts.values()]) if (gh.pid === pid && !live.has(gh.key)) this._dropGhost(gh);
    if (d[1] & CAUGHT && g.state !== 'results') {
      g.notify?.({ icon: 'siren', cls: 'cop', title: `${(racer.name || 'A racer').toUpperCase()} BUSTED!`, text: 'Caught by the police — back to the start', duration: 2.6 });
    }
    this._ghostSlots();
  }

  /** Per frame, before the physics (dt: game time, now: the server clock): everybody else's units move. */
  driveGhosts(dt, now) {
    if (!this.ghosts.size) return;
    for (const gh of [...this.ghosts.values()]) {
      if (now - gh.heard > GHOST_STALE) {
        this._dropGhost(gh);
        continue;
      }
      if (!gh.drv) continue;
      gh.drv.update(dt, now);
      this._look(gh);
    }
    if ((this.ghostT -= dt) <= 0) {
      this.ghostT = 0.5;
      this._ghostSlots();
    }
  }

  /** Lights and siren, a bike's wheelie or its fall, as its own browser has them. */
  _look(gh) {
    const u = gh.u;
    const f = gh.flags;
    u.siren = !!(f & UFLAG.siren);
    u.spinT = f & UFLAG.spin ? 1 : 0;
    u.wantWheelie = f & UFLAG.wheelie ? 1 : 0;
    u.wantStoppie = f & UFLAG.stoppie ? 1 : 0;
  }

  /**
   * Which of everybody else's units get a model (and a place in the
   * collisions): the nearest to this player, as many as the pool has to spare
   * after the player's own (ghostRoom), none beyond GHOST_SHOWN.
   */
  _ghostSlots() {
    const p = this.game.player;
    if (!p) return;
    const room = { ...this.ghostRoom };
    const want = new Set();
    const far = (gh) => (gh.pos.x - p.pos.x) ** 2 + (gh.pos.z - p.pos.z) ** 2;
    for (const gh of [...this.ghosts.values()].sort((a, b) => far(a) - far(b))) {
      if (far(gh) > GHOST_SHOWN * GHOST_SHOWN || room[gh.kind] <= 0) continue;
      room[gh.kind]--;
      want.add(gh);
    }
    for (const gh of this.ghosts.values()) if (gh.u && !want.has(gh)) this._ghostOff(gh);
    for (const gh of want) if (!gh.u) this._ghostOn(gh);
  }

  _ghostOn(gh) {
    const g = this.game;
    const free = this.pool.filter((x) => !x.inUse && x.kind === gh.kind);
    const u = free.find((x) => x.kind === 'bike' || x.seed % 2 === (gh.navy ? 1 : 0)) || free[0];
    if (!u) return;
    u.track = g.track;
    u.reset();
    u.inUse = true;
    u.ghost = gh;
    u.remote = true; // (moved by the poses; in the collisions, it shoves and isn't shoved)
    u.mode = 'ghost';
    u.model.root.visible = true;
    gh.u = u;
    gh.drv = new RemoteDriver(u, g.track);
    if (gh.pose) {
      // (put where its pose has it straight away, not at the next frame: nothing finds it anywhere else first)
      const now = g.mp.serverNow();
      gh.drv.push(gh.pose, now);
      gh.drv.update(0, now);
    }
    this._look(gh);
    this._roster();
  }

  _ghostOff(gh) {
    const u = gh.u;
    if (!u) return;
    this._liftSkid(u);
    u.inUse = false;
    u.ghost = null;
    u.remote = false;
    u.siren = false;
    u.absent = false;
    u.mode = 'idle';
    u.model.root.visible = false;
    gh.u = gh.drv = null;
    this._roster();
  }

  _dropGhost(gh) {
    this._ghostOff(gh);
    this.ghosts.delete(gh.key);
  }

  /** Racer `pid`'s police (they've left the race), or everybody's. */
  dropGhosts(pid = null) {
    for (const gh of [...this.ghosts.values()]) if (pid === null || gh.pid === pid) this._dropGhost(gh);
  }

  _dropGhosts() {
    this.dropGhosts();
  }

  /** Away: points for it, and the police give up. */
  _escaped() {
    const g = this.game;
    const level = this.level;
    if (this.main) {
      this._end();
      this.heat = 0;
      return;
    }
    this._report('police_escape');
    // (said once: the call-out, with what it paid, ESCAPED! +300; no points chip saying it again, nor a GOT AWAY! after it)
    const points = g.rewards?.escape(level) ?? 0;
    g.policeHud.escaped(points);
    g.audio.escaped();
    g.haptics?.pulse(0.2, 0.5, 220);
    this._end();
    this.heat = 0;
  }

  /** The chase is over (escaped, or the race is): the units pull over and go. */
  _end() {
    this.active = false;
    this.level = 0;
    this.evade = 0;
    this.bust = 0;
    this.boxing = false;
    for (const u of this.units) {
      u.mode = 'leave';
      u.siren = false;
      u.parked = u.fixed = false;
    }
    this._clearRoadblock();
    if (!this.main) this.game.policeHud.end();
  }

  _clearRoadblock() {
    this.roadblock = null;
    if (this.main) return; // (a bot's case puts up none: the road's blockade is the player's chase's)
    if (this.game.track) this.game.track.blockade = null;
    this.cones?.clear();
    this.coneList = [];
  }

  /** Orange cones funnelling up to the gap: they show the way through from a long way off. */
  _setCones(s, gc, gap) {
    const cones = this.cones;
    if (!cones) return;
    const tr = this.game.track;
    this.coneList = [];
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const at = tr.pointAt(s - 2 - k * 2.6, gc + side * (gap / 2 + 0.1 + k * 0.45));
        this.coneList.push({ i: this.coneList.length, x: at.x, y: at.y, z: at.z });
      }
    }
    cones.place(this.coneList);
  }

  /** Whatever runs over a cone sends it flying. */
  _hitCones() {
    const list = this.coneList;
    if (!list?.length) return;
    const g = this.game;
    for (const c of list) {
      if (c.down) continue;
      for (const v of this.traffic) {
        if (v.absent || v.parked) continue;
        const dx = v.pos.x - c.x;
        const dz = v.pos.z - c.z;
        const r = v.circleOffset + v.radius;
        if (dx * dx + dz * dz > r * r || Math.abs(v.pos.y - c.y) > 2) continue;
        c.down = true;
        this.cones.hide(c.i);
        const at = this._v.set(c.x, c.y + 0.3, c.z);
        g.crashes.debris?.scatter(g.track, 'panel', at, this._w.set(v.vx, 0, v.vz), 4, CONE_BITS, { spread: 2, up: 3.5, size: 1.1 });
        const near = g.crashes._near(at);
        if (near.vol > 0.05) g.audio.smash('plastic', v.speedAbs, near.vol * 0.6, near.pan, false);
        break;
      }
    }
  }

  /** Units done with (gone out of sight, or left far behind) go back in the pool. */
  _tidy(dt) {
    const g = this.game;
    const tr = g.track;
    const p = this.suspect;
    const cam = g.camera.position;
    this._viewFrustum();
    const rb = this.roadblock;
    if (rb) {
      // coming up on it: say so while there's still time to pick a line
      if (!rb.warned && g.state === 'race' && tr.deltaS(p.proj.s, rb.s) < 170) {
        rb.warned = true;
        g.hud.toast('ROADBLOCK AHEAD!', 'cop');
        g.audio.sirenBlip(0.5);
      }
      this._hitCones();
      // the player is through (or it's been up a while): it packs up
      rb.t += dt;
      if (tr.deltaS(rb.s, p.proj.s) > 70 || rb.t > 45) {
        for (const u of rb.units) if (u.inUse) Object.assign(u, { mode: 'leave', parked: false, fixed: false, siren: false });
        this._clearRoadblock();
      }
    }
    for (const u of [...this.units]) {
      if (u.mode === 'leave') {
        if (!u.wrecked && !this._inView(u.pos, 140)) this._release(u); // (nobody sees it go)
        else if (u.wrecked && u.pos.distanceTo(cam) > 320) this._release(u); // (left far behind, still smoking)
        continue;
      }
      if (!this.active || u.parked) continue;
      // a chaser left far behind (or gone far past) pops back in behind the player, unseen
      // (behind them the way they're going: round the lap, or back the other way)
      const gap = this.dir * tr.deltaS(u.proj.s, p.proj.s);
      if ((gap > 260 || gap < -220) && !this._inView(u.pos, 200) && u.pos.distanceTo(cam) > 120) {
        const back = 120 + this.rnd() * 20;
        const s = tr.wrapS(p.proj.s - this.dir * back);
        const d = (this.rnd() - 0.5) * 2 * (tr.hwAt(tr.indexAt(s)) - 2);
        if (this._blocked(tr.pointAt(s, d, this._v), 8)) continue;
        u.place(s, d);
        if (this.dir < 0) this._turnRound(u);
        const fr = tr.frameAt(s, this._fr);
        const v = Math.max(0, p.speed) * 0.95 * this.dir;
        u.vx = fr.tx * v;
        u.vz = fr.tz * v;
      }
    }
  }

  /** Lights, sirens, sparks and smoke; the units' per-frame impacts cleared. */
  _effects(dt, p) {
    const g = this.game;
    const cam = g.camera.position;
    const night = THREE.MathUtils.clamp((g.world.preset?.beam ?? 0) / 4.5, 0, 1);
    const sirens = [];
    if (g.world.hemi) setPoliceSky(g.world.hemi.color);
    for (const u of this.drawn) {
      if (u.absent) continue; // (somebody else's gone quiet: hidden, see Game)
      u.syncModel(dt, this.t, night);
      setPoliceDetail(u.model, u.model.root.position.distanceTo(cam));
      if (u.siren) sirens.push(u);
      const close = u.pos.distanceToSquared(cam) < 80 * 80;
      if (close) this._stuntFx(u, dt, p);
      else this._liftSkid(u);
      // a spin-out smokes its tyres; scraping a wall throws sparks
      if (u.spinT > 0 && Math.random() < dt * 30) g.particles.smokePuff(u.localToWorld(this._v.set(0, 0.3, -1), this._w), new THREE.Vector3(u.vx, 0, u.vz), false);
      if (u.wallTimer > 0 && u.speedAbs > 6 && Math.random() < 0.6) g.particles.sparks(this._v.copy(u.pos).setY(u.pos.y + 0.4), 2);
      const imp = Math.max(u.solidImpact, u.wallImpact);
      if (imp > 3) {
        const near = g.crashes._near(u.pos);
        if (near.vol > 0.05) g.audio.impact(u.solidImpact >= u.wallImpact ? u.solidMat : 'concrete', imp, near.vol, near.pan);
      }
      if (u.slam) u.spinOut(u.slam); // nose first into a pier: round it goes
      u.wallImpact = u.hitImpact = u.solidImpact = u.kerbHit = u.landImpact = u.slam = 0;
    }
    // the two nearest sirens, panned, falling in pitch as they pass (doppler)
    const right = this._w.setFromMatrixColumn(g.camera.matrixWorld, 0);
    sirens.sort((a, b) => a.pos.distanceToSquared(cam) - b.pos.distanceToSquared(cam));
    const quiet = g.state === 'results' ? 0 : 1; // (the lights keep flashing behind the results, in silence)
    for (let k = 0; k < 2; k++) {
      const u = sirens[k];
      if (!u) {
        g.audio.setSiren(k, 0);
        continue;
      }
      const dx = cam.x - u.pos.x;
      const dz = cam.z - u.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      const closing = ((u.vx - p.vx) * dx + (u.vz - p.vz) * dz) / d;
      g.audio.setSiren(k, Math.max(0, 1 - d / 170) ** 1.4 * quiet, -(dx * right.x + dz * right.z) / d, THREE.MathUtils.clamp(343 / (343 - closing), 0.86, 1.16), u.kind);
    }
  }

  /** Flames, smoke, skid marks, sparks: only for what's near enough to see. */
  _stuntFx(u, dt, p) {
    const g = this.game;
    const P = g.particles;
    const vel = this._vel.set(u.vx, 0, u.vz);
    const tmp = this._tmp;
    if (u.nitroActive && u.model.exhaustPos) {
      u.localToWorld(u.model.exhaustPos, tmp);
      P.nitroFlame?.(tmp, this._back.set(-Math.sin(u.heading), 0.05, -Math.cos(u.heading)), vel);
    }
    // tyres letting go: a chirp, smoke and tyre marks (as the autos', see Game)
    const sliding = u.driftAmt > 0.3 && Math.abs(u.driftAngle) > 0.12;
    if (sliding && !u.squealing) {
      const near = g.crashes._near(u.pos);
      if (near.vol > 0.12) g.audio.driftChirp?.(true, near.vol * 0.8);
    }
    u.squealing = sliding;
    g._driftFx?.(u, dt, vel, tmp);
    // a bike's peg on the road, sparking
    if (u.kind === 'bike' && Math.abs(u.lean) > 0.72 && Math.random() < dt * 40) P.sparks(tmp.copy(u.pos).setY(u.pos.y + 0.1), 2);
  }

  /** The siren pill (and the signal warning by the speed). */
  _hud(p) {
    const g = this.game;
    const hud = g.policeHud;
    g.hud.signalCue(g.state === 'race' ? this.cue : null);
    if (!this.enabled || g.state !== 'race') return hud.set(null);
    if (this.active) {
      if (this.bust > 0.05) hud.set('bust', this.level, this.cfg.heat, this.bust / BUST_TIME, BUST_TIME - this.bust);
      else if (!this.seen && this.alert <= 0) hud.set('evade', this.level, this.cfg.heat, this.evade / this._escapeS(), this._escapeS() - this.evade);
      else hud.set('pursuit', this.level, this.cfg.heat, 0, 0);
    } else if (this.heat >= 0.3 && !this.caught) hud.set('warn', 0, this.cfg.heat, Math.min(1, this.heat), 0);
    else hud.set(null);
  }
}
