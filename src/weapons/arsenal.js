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
 * whoever is chasing) and rockets (forward, homing a little). Nothing in the
 * road mends an auto (the user's rule): its ARMOUR upgrade is what keeps it
 * going.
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
 */
export const WEAPONS = {
  mg: { label: 'GUNS', kind: 'hitscan', rate: 10, damage: 2.2, range: 45, cone: 0.2, acc: 0.9, heat: 0.034 },
  rifle: { label: 'RIFLE', kind: 'hitscan', rate: 7, damage: 5, range: 70, cone: 0.14, acc: 0.95, ammo: 30 },
  shotgun: { label: 'SHOTGUN', kind: 'pellets', rate: 1.25, damage: 4, pellets: 8, range: 25, close: 10, cone: 0.32, acc: 0.85, ammo: 8 },
  grenade: { label: 'GRENADE', kind: 'lob', rate: 1, damage: 45, radius: 7, fuse: 1.5, ammo: 3 },
  rocket: { label: 'ROCKET', kind: 'missile', rate: 0.8, damage: 55, splash: 30, radius: 4.5, speed: 80, turn: 1.6, life: 3, range: 60, cone: 0.4, arc: 0.75, ammo: 2 },
};
/**
 * m/s a round flies at, its tracer drawn with it (a real one is faster: this
 * reads on screen), and the hit landing when it gets there (GunFx, Combat).
 */
export const ROUND_SPEED = 330;
/** The pickups laid along the road (WeaponPickups), in the order they come round. */
export const PICKUPS = ['rifle', 'grenade', 'shotgun', 'rocket', 'rifle', 'shotgun'];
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
  jeep: { hp: 500, taken: 0.35 },
  bike: { hp: 320, taken: 0.35 },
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
 * fire (the user's rule), for as long as you stay in its sights:
 *  react: s from the player coming into its sights to its first shot;
 *  burst / rest: s firing, and between bursts;
 *  acc: its aim (x a weapon's acc): with the player locked on, a round hits (the
 *    user's call: no tracers flying past from right behind), less often far off or
 *    across a fast-crossing target (hitChance);
 *  damage: x every round's (the guns', a rifle's, a shotgun's pellets): small, as
 *    nearly every one lands;
 *  shooters: how many rivals' worth of fire the player takes: all with it in their
 *    sights fire, and hit, but the damage is shared out among them (a pack behind a
 *    leader would otherwise be a wall of lead nobody could drive through);
 *  blast: x a rocket's or a grenade's;
 *  special: how readily it spends a pickup (a rocket, the shotgun) on the player;
 *  calm: s after the start before anyone fires (none: the user's call, they fire from the green light).
 * A driver's own aggression (AIDriver) makes it a little quicker or slower than this.
 * They shoot at the player and nobody else (the user's rule: the race's guns are
 * all turned on you, not on each other).
 */
export const RIVAL_GUNS = {
  easy: { react: [0.9, 1.5], burst: [0.4, 0.8], rest: [2.4, 3.8], shooters: 1, acc: 0.88, damage: 0.042, blast: 0.13, special: 0.25, calm: 0 },
  normal: { react: [0.45, 0.8], burst: [0.7, 1.2], rest: [1.5, 2.5], shooters: 1, acc: 0.95, damage: 0.048, blast: 0.15, special: 0.45, calm: 0 },
  hard: { react: [0.2, 0.4], burst: [1, 1.7], rest: [0.9, 1.5], shooters: 2, acc: 1, damage: 0.061, blast: 0.16, special: 0.75, calm: 0 },
};

/**
 * The police's guns: they open fire as soon as a chase is on, from further off
 * than an auto's guns reach, and keep firing near enough non-stop (the user's
 * rules). Their mounted guns fire forward like the autos'; a jeep's officer
 * also leans out of a window with a rifle at a player alongside.
 * burst / rest: seconds firing and between bursts (the breathers short);
 * acc: aim at point-blank range (with the player in their sights a round lands:
 * the user's call); damage: x every round's (small, as nearly every one lands,
 * and they keep firing); range: metres; shooters: how many units fire at once
 * (the nearest with a shot: the rest of the squad drives).
 */
export const POLICE_GUNS = {
  easy: { burst: [1.6, 2.6], rest: [0.9, 1.5], acc: 0.8, damage: 0.028, range: 55, shooters: 1 },
  normal: { burst: [2.5, 4], rest: [0.4, 0.8], acc: 0.9, damage: 0.038, range: 62, shooters: 2 },
  hard: { burst: [3, 5], rest: [0.3, 0.6], acc: 0.95, damage: 0.1, range: 70, shooters: 2 },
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
  easy: { every: [2.8, 3.6], throwers: 1, reach: 34, blast: 0.06, miss: 3.5 },
  normal: { every: [2.2, 3], throwers: 1, reach: 40, blast: 0.08, miss: 3 },
  hard: { every: [1.5, 2.2], throwers: 2, reach: 44, blast: 0.13, miss: 2.4 },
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
