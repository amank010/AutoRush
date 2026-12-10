/**
 * Weapons: what each one does, how tough each vehicle is, and how well the
 * CPU drivers and the police shoot (by difficulty). Pure data and arithmetic,
 * so the balance can be tested without a browser (Combat.js does the rest).
 *
 * Every auto carries a pair of mounted machine guns, one on each side of the
 * cab, pointing forward: you aim them by steering (they lock on to whatever is
 * in a narrow cone ahead). They never run out, but run hot: hold the trigger
 * too long and they overheat for a moment. The pickups on the road (like the
 * nitro canisters) give a special weapon with a few shots in it, fired with the
 * same button instead of the guns until it is empty: a rifle (long range,
 * accurate), a shotgun (close range, big hits), grenades (thrown behind, at
 * whoever is chasing) and rockets (forward, homing a little). Its ARMOUR
 * upgrade keeps an auto going, and the repair kits in the road (REPAIR) mend
 * some of the damage.
 *
 * kind: hitscan (a stream of rounds), pellets (one shell, many pellets),
 * lob (thrown back, bounces, goes off on a fuse or on touching a vehicle),
 * missile (flies forward, steers a little toward its target).
 * rate: shots a second; damage: each round's (or pellet's, or at the centre of
 * a blast); range: metres it can hit at; cone: half-angle (radians) ahead that
 * it locks on to a target in; acc: the chance a round hits at point-blank
 * range for the player (falling off with distance, see hitChance); ammo: shots
 * a pickup gives; heat: what a round adds to the guns' heat (1: overheated);
 * arc: how far off its nose a CPU rival will loose a rocket at the player, led
 * at where the player will be (it needn't have it locked on).
 *
 * A round does the same damage whoever fires it (the user's rule, 2026-12-06: a
 * rival's guns hurt a stock auto exactly as much as the player's hurt a rival's;
 * before that a rival's round did a twentieth of the player's and the rivals'
 * health melted while the player's hardly moved). What changes with the
 * difficulty is how well the rivals shoot (RIVAL_GUNS), never how hard a round
 * hits; the player's GUNS and ARMOUR upgrades are the only edge.
 */
export const WEAPONS = {
  mg: { label: 'GUNS', kind: 'hitscan', rate: 10, damage: 1.2, range: 45, cone: 0.2, acc: 0.9, heat: 0.034 },
  rifle: { label: 'RIFLE', kind: 'hitscan', rate: 7, damage: 1.2, range: 70, cone: 0.14, acc: 0.95, ammo: 20 },
  shotgun: { label: 'SHOTGUN', kind: 'pellets', rate: 1.25, damage: 1, pellets: 8, range: 25, close: 10, cone: 0.32, acc: 0.85, ammo: 5 },
  grenade: { label: 'GRENADE', kind: 'lob', rate: 1, damage: 22, radius: 7, fuse: 1.5, ammo: 3 },
  rocket: { label: 'ROCKET', kind: 'missile', rate: 0.8, damage: 22, splash: 12, radius: 4.5, speed: 80, turn: 1.6, life: 3, range: 60, cone: 0.4, arc: 0.75, ammo: 1 },
  // laid on the road behind (the user's pick, 2026-12-06): armed after `arm` s, it goes off
  // under whoever drives over it (a rival's, only under the player), throwing them up and round;
  // gone by itself after `life` s. back: m behind the auto it's dropped.
  mine: { label: 'MINES', kind: 'mine', rate: 1.4, damage: 24, splash: 12, radius: 4.5, arm: 0.6, life: 30, back: 1.9, ammo: 3 },
};
/**
 * m/s a round flies at, its tracer drawn with it (a real one is faster: this
 * reads on screen), and the hit landing when it gets there (GunFx, Combat).
 */
export const ROUND_SPEED = 330;
/**
 * What a pickup gives by where its taker is in the race (the user's pick, 2026-12-06:
 * as in kart and combat racers, the back of the field gets the strong stuff, the
 * leader the basics): x a can's nitro, x a weapon's rounds, x a defensive one's
 * (grenades, mines, thrown or laid behind), from the leader's (0) to last place's
 * (1). Single player: online every racer gets the same.
 */
export const ITEM_SCALE = { nitro: [0.7, 1.6], attack: [0.6, 1.6], defend: [1, 1.3] };
/** x for one at `f` (0 the leader … 1 last) of `kind` ('nitro' or a weapon). */
export function itemScale(kind, f) {
  const r = kind === 'nitro' ? ITEM_SCALE.nitro : kind === 'grenade' || kind === 'mine' ? ITEM_SCALE.defend : ITEM_SCALE.attack;
  const t = Math.min(1, Math.max(0, f));
  return r[0] + (r[1] - r[0]) * t;
}

/**
 * Repair kits in the road (RepairPickups; the user's call, 2026-12-06, after a 3-lap
 * race on Marine Drive wrecked even a fully upgraded auto: one pool of health for a
 * whole race, with nothing to win any back, made every long race a war of attrition).
 * A spanner over a green cross in the middle of the road, between two stations, so it's
 * a choice of its own: hp, what one gives back (no more than full); every: one between
 * every this many stations (nitroSpots.repairSpots); reach: m across it's taken from;
 * respawn: s before it's back. Only an auto that's been hurt takes one (the rest drive
 * through it); a rival goes for one below `seek` of its health, the autopilot below
 * `pilot` (AIDriver._seekRepair). Single player only: online, health is the room's.
 */
export const REPAIR = { hp: 35, every: 3, reach: 1.6, respawn: 15, seek: 0.4, pilot: 0.7 };

/** The pickups laid along the road (WeaponPickups), in the order they come round. */
// (the mine second, 6 Dec: last of six, most tracks, with four or five stations a lap, never had one)
export const PICKUPS = ['rifle', 'mine', 'shotgun', 'rocket', 'grenade', 'rifle'];
/** Online, a mine's station holds the shotgun it held before (a mine isn't sent to the room's other browsers). */
export const ONLINE_PICKUP = { mine: 'shotgun' };
export const HEAT_COOL = 0.45; // heat lost a second (the guns cooling)
export const HEAT_RESUME = 0.35; // an overheated pair fires again once down to this

/**
 * How much punishment each kind of vehicle takes. hp: full health; taken: the
 * share of a hit's damage that counts. The police are built like tanks: the
 * most health and a fraction of the damage (the user's rule: "the police
 * vehicles should have the highest health with minimal damage on firing").
 */
export const TOUGH = {
  auto: { hp: 100, taken: 1 },
  // (cut with the guns' damage on 6 Dec, so taking a unit down takes the player as long as before)
  jeep: { hp: 270, taken: 0.35 },
  bike: { hp: 175, taken: 0.35 },
};
export const AUTO_HP = TOUGH.auto.hp;

/**
 * The player's auto going over costs health too, however it happened (the
 * user's call): rammed over by the police, nose first into something solid at
 * speed, flipped by a friend online. base + perMs x the closing speed (m/s),
 * between min and max, before the armour: about 16 at city speed, 28 flat out.
 */
export const FLIP_DAMAGE = { base: 6, perMs: 0.8, min: 10, max: 28 };

/**
 * The CPU rivals' shooting, by difficulty. Get in front of a rival and it opens
 * fire (the user's rule), for as long as you stay in its sights. Their rounds do
 * what the player's do (WEAPONS: the same gun, the same damage); the difficulty
 * is how good a shot they are:
 *  react: s from the player coming into its sights to its first shot;
 *  burst / rest: s the pack's guns fire, and the breather after, the pack as one
 *    (Combat._rivalGuns: rival after rival in turn would have the player under
 *    fire all the time, as every round now hits as hard as the player's);
 *  acc: its aim (x a weapon's acc): with the player locked on, a round hits (the
 *    user's call: no tracers flying past from right behind), less often far off or
 *    across a fast-crossing target (hitChance);
 *  shooters: how many of them fire their guns on the player at once (the nearest
 *    with a clear shot: one can't fire through another auto); the rest hold their
 *    fire till they're among the nearest (a whole pack at once would be a wall of
 *    lead nobody could drive through);
 *  special: s it takes to loose a weapon it picked up on the player once it has
 *    them in its sights: then it keeps firing it, round after round, till it's
 *    empty or the player gets out of its sights (the user's rule, 2026-12-06);
 *  gap: s after one rival has spent a picked-up weapon on the player (or lost
 *    it from its sights) before another may start on it with one: one at a
 *    time, as an action game's enemies take turns (with every round as hard as
 *    the player's, seven armed rivals all at once wrecked the player in a minute);
 *  calm: s after the start before anyone fires (none: the user's call, they fire from the green light).
 * A driver's own aggression (AIDriver) makes it a little quicker or slower than this.
 * They shoot at the player and nobody else (the user's rule: the race's guns are
 * all turned on you, not on each other).
 */
export const RIVAL_GUNS = {
  easy: { react: [0.8, 1.3], burst: [0.3, 0.5], rest: [14, 18], shooters: 1, acc: 0.88, special: [0.6, 1], gap: [20, 26], calm: 0 },
  normal: { react: [0.35, 0.6], burst: [0.5, 0.8], rest: [9, 12], shooters: 1, acc: 0.95, special: [0.15, 0.3], gap: [13, 18], calm: 0 },
  hard: { react: [0.15, 0.3], burst: [0.6, 1], rest: [3, 4.5], shooters: 2, acc: 1, special: [0.05, 0.12], gap: [4, 6], calm: 0 },
};
/**
 * Play Online's bots (net/personas.js), which pass for people: x every round's
 * damage (and x a rocket's or a grenade's blast). Since 10 Dec 2026 a person's
 * and a single-player rival's, 1 (the user's ask: the new rivals online too, the
 * guns made even both ways as on 6 Dec); before, 0.088 and 0.34, the old Normal
 * rival's against the new damage table. Their picked-up weapons take turns as
 * the rivals' do (Combat._turn).
 */
export const BOT_GUNS = { damage: 1, blast: 1 };

/**
 * The police's guns: they open fire as soon as a chase is on, from further off
 * than an auto's guns reach, and keep firing for as long as they have a shot (the
 * user's rules, 2026-12-06: "just like I keep firing, they should too": no
 * breathers between bursts). Their mounted guns fire forward like the autos'; a
 * jeep's officer also leans out of a window with a rifle at a player alongside,
 * a motorbike's rider raises a pistol.
 * acc: aim at point-blank range (with the player in their sights a round lands:
 * the user's call); damage: x every round's (small, as nearly every one lands,
 * and they never stop); range: metres; shooters: how many units fire at once
 * (the nearest with a shot: the rest of the squad drives).
 */
export const POLICE_GUNS = {
  easy: { acc: 0.8, damage: 0.018, range: 55, shooters: 2 },
  normal: { acc: 0.9, damage: 0.025, range: 62, shooters: 3 },
  hard: { acc: 0.95, damage: 0.1, range: 70, shooters: 3 },
};
/**
 * A roadblock's grenades (the user's rule): its officers lean out of their
 * jeeps and lob grenades at the player, and only the player, as it comes up to
 * the block and as it gets away past it. every: s between one officer's
 * throws; throwers: how many throw at once (the nearest); reach: m out they can
 * land one; blast: x a grenade's damage (WEAPONS.grenade), the player's alone
 * (a rival or a unit beside it feels nothing); miss: m off the mark one may land.
 * Easy has no roadblocks (POLICE.easy.roadblock), nor does online.
 */
export const ROADBLOCK_GRENADES = {
  // (blast raised on 6 Dec as the grenade's own damage came down, 45 to 22: the same hurt as before)
  easy: { every: [2.8, 3.6], throwers: 1, reach: 34, blast: 0.123, miss: 3.5 },
  normal: { every: [2.2, 3], throwers: 1, reach: 40, blast: 0.164, miss: 3 },
  hard: { every: [1.5, 2.2], throwers: 2, reach: 44, blast: 0.266, miss: 2.4 },
};
/**
 * How a grenade is lobbed: its flight is s0 + metres / perS long, between min and
 * max s, and no faster than speed m/s across the ground; it goes off late s after
 * coming down, and thuds down rather than skidding on (roll: what it keeps of its
 * speed at a bounce; a grenade thrown back over the shoulder keeps more, 0.72).
 */
export const LOB = { s0: 0.5, perS: 30, min: 0.65, max: 1.8, late: 0.06, speed: 31, roll: 0.35 };

/**
 * Where a grenade lobbed from `from` comes down on a target, and how long it's in the
 * air (longer throws go higher: a lob, never a line drive). where(t, out): where the
 * target will be in t s (Combat: on along the road, round its bends). out gets the
 * spot; returns the flight time, or 0 if it's further than `reach` or the throw would
 * have to be harder than LOB.speed (a fast auto getting away outruns it).
 */
export function lobAt(from, where, reach, out) {
  // its flight takes s0 + how far it goes / perS, to where the target is by then: the t
  // where that comes out even (g falls as t grows, while the target is slower than perS)
  const g = (t) => LOB.s0 + Math.hypot(where(t, out).x - from.x, out.z - from.z) / LOB.perS - t;
  let lo = LOB.min;
  let hi = LOB.max;
  let t = lo;
  if (g(hi) >= 0) t = hi;
  else if (g(lo) > 0) {
    for (let k = 0; k < 24; k++) {
      t = (lo + hi) / 2;
      if (g(t) > 0) lo = t;
      else hi = t;
    }
  }
  where(t, out);
  const d = Math.hypot(out.x - from.x, out.z - from.z);
  return d <= reach && d / t <= LOB.speed ? t : 0;
}

export const POLICE_MG = { rate: 6, damage: 1.6, cone: 0.28 };
/** A jeep officer's rifle, out of the window; acc: x the difficulty's aim. */
export const POLICE_RIFLE = { rate: 4.5, damage: 1.8, range: 42, acc: 0.9 };
/** A motorbike rider's pistol, his hand raised off the bars (a bike has no mounted guns). */
export const POLICE_PISTOL = { rate: 3, damage: 2.4, range: 40, acc: 0.85 };

/**
 * Online: no difficulty. Rival-free, so only the police shoot, by the level
 * of the case (1..5: easy to hard, as Police.onlinePolice does the rest).
 */
export function onlinePoliceGuns(level) {
  const k = (Math.min(5, Math.max(1, Math.round(level) || 1)) - 1) / 4;
  const a = POLICE_GUNS.easy;
  const b = POLICE_GUNS.hard;
  const mix = (x, y) => (Array.isArray(x) ? x.map((v, i) => v + (y[i] - v) * k) : x + (y - x) * k);
  return Object.fromEntries(Object.keys(a).map((key) => [key, mix(a[key], b[key])]));
}

/**
 * The chance one round hits: acc at point-blank range, half that at the weapon's
 * full range, less again the faster the target crosses the line of fire
 * (cross: its sideways speed, m/s, across the shooter's aim).
 */
export function hitChance(acc, dist, range, cross = 0) {
  if (dist > range) return 0;
  const far = 1 - 0.5 * (dist / range);
  const blur = 1 / (1 + Math.max(0, Math.abs(cross) - 4) * 0.025);
  return Math.max(0, Math.min(1, acc * far * blur));
}

/**
 * What a hit takes off the victim's health: the round's damage x the shooter's
 * gun upgrade, over the victim's armour upgrade, x how much its kind of vehicle
 * feels it.
 */
export function damageOf(base, { gun = 1, armour = 1, taken = 1 } = {}) {
  return (base * gun * taken) / Math.max(0.5, armour);
}

/** A blast's damage at `dist` metres from its centre: full at the middle, a quarter at the edge, none past it. */
export function blastAt(damage, radius, dist) {
  if (dist >= radius) return 0;
  return damage * (1 - 0.75 * (dist / radius));
}

/**
 * The guns heating up and cooling down. arms: { heat, hot }; fired: rounds
 * this frame. Returns whether they may fire (not overheated).
 */
export function cool(arms, dt, firing) {
  if (!firing || arms.hot) arms.heat = Math.max(0, arms.heat - HEAT_COOL * dt * (arms.hot ? 1.25 : 1));
  if (arms.hot && arms.heat <= HEAT_RESUME) arms.hot = false;
  return !arms.hot;
}

export function heatUp(arms, rounds = 1) {
  arms.heat = Math.min(1, arms.heat + WEAPONS.mg.heat * rounds);
  if (arms.heat >= 1) arms.hot = true;
}
