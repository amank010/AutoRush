/** Cup points by finishing position. */
export const CUP_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
/** Rush points for the final cup standing (3-lap races; scaled like the finishing bonus). */
export const CUP_BONUS = [1500, 1000, 700, 400, 300, 200, 150, 100];
/** The fewest races in a cup: a player who owns one or two of the city's tracks races them again. */
export const CUP_MIN = 3;
/** Races in a cup: one for each track the player owns in its city, at least CUP_MIN. */
export const cupLength = (owned) => Math.max(CUP_MIN, owned);

/**
 * The track to offer for the next race. Of the owned tracks (in buying
 * order), the first after `after` (going round) that this cup hasn't raced
 * yet. Once every one has been raced, the one after `after`, so the same
 * track never comes up twice in a row when there is a choice.
 * owned: track ids; raced: track ids raced in this cup; after: the last raced.
 */
export function suggestTrack(owned, raced = [], after = null) {
  if (!owned.length) return null;
  const start = owned.indexOf(after) + 1; // (not owned, or none: start at the first)
  const order = owned.map((_, i) => owned[(start + i) % owned.length]);
  return order.find((id) => !raced.includes(id)) || order[0];
}

/**
 * A city's cup (the Gurugram Cup, the Delhi Cup). Every single-player race
 * belongs to one: a race for each track the player owns there (at least
 * CUP_MIN), on tracks the player picks one by one, against the same seven
 * rivals, with cup points for every finish and a Rush-points bonus for the
 * final standing. Going back to the menu doesn't end it — START carries on
 * with the next race — and only a finished race counts.
 */
export class Cup {
  /** length: races in it; names: the rivals, in the fleet's order; city: its id. */
  constructor(length, names, city = 'gurugram') {
    this.city = city;
    this.size = Math.max(1, Math.floor(length) || CUP_MIN);
    this.names = names;
    this.race = 0; // races finished
    this.laps = 0; // laps raced over the finished races (the bonus scales with them)
    this.raced = []; // the track id of every finished race, in order
    this.points = new Map(); // racer name ('You' for the player) -> cup points
    this.gained = new Map(); // racer name -> points from the latest race
    this.lastOrder = [];
  }

  get length() {
    return this.size;
  }

  get over() {
    return this.race >= this.length;
  }

  /** The track to offer for the next race (owned: the player's tracks of this city, in buying order). */
  suggest(owned, after = this.raced.at(-1) ?? null) {
    return suggestTrack(owned, this.raced, after);
  }

  /** Count a finished race: racer names in finishing order, its laps and its track. */
  record(order, laps, track = null) {
    this.gained = new Map();
    order.forEach((name, i) => {
      const p = CUP_POINTS[i] || 0;
      this.points.set(name, (this.points.get(name) || 0) + p);
      this.gained.set(name, p);
    });
    this.lastOrder = order;
    this.laps += laps;
    this.raced.push(track);
    this.race++;
  }

  /** Best first; a tie goes to whoever finished ahead in the latest race. */
  standings() {
    return [...this.points.keys()]
      .map((name) => ({ name, points: this.points.get(name), gained: this.gained.get(name) || 0 }))
      .sort((a, b) => b.points - a.points || this.lastOrder.indexOf(a.name) - this.lastOrder.indexOf(b.name));
  }

  /** 1-based cup position of a racer. */
  position(name) {
    return this.standings().findIndex((s) => s.name === name) + 1;
  }

  /** The end-of-cup bonus for a final position (before the difficulty multiplier). */
  bonus(position) {
    const avgLaps = this.laps / Math.max(1, this.race);
    return Math.round(CUP_BONUS[Math.min(position, CUP_BONUS.length) - 1] * (0.25 + avgLaps * 0.25));
  }
}
