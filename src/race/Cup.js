/** Cup points by finishing position. */
export const CUP_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
/** Rush points for the final cup standing (3-lap races; scaled like the finishing bonus). */
export const CUP_BONUS = [1500, 1000, 700, 400, 300, 200, 150, 100];

/**
 * A city's cup (the Gurugram Cup, the Delhi Cup). Every single-player race
 * belongs to one: a race on each of the city's tracks in a shuffled order,
 * against the same seven rivals,
 * with cup points for every finish and a Rush-points bonus for the final
 * standing. Going back to the menu doesn't end it — START carries on with
 * the next race — and only a finished race counts.
 */
export class Cup {
  /** tracks: track index per race; names: the rivals, in the fleet's order; city: its id. */
  constructor(tracks, names, city = 'gurugram') {
    this.city = city;
    this.tracks = tracks;
    this.names = names;
    this.race = 0; // races finished
    this.laps = 0; // laps raced over the finished races (the bonus scales with them)
    this.points = new Map(); // racer name ('You' for the player) -> cup points
    this.gained = new Map(); // racer name -> points from the latest race
    this.lastOrder = [];
  }

  get length() {
    return this.tracks.length;
  }

  get over() {
    return this.race >= this.length;
  }

  /** The track of the next race to run. */
  get nextTrack() {
    return this.tracks[Math.min(this.race, this.length - 1)];
  }

  /** Count a finished race: racer names in finishing order. */
  record(order, laps) {
    this.gained = new Map();
    order.forEach((name, i) => {
      const p = CUP_POINTS[i] || 0;
      this.points.set(name, (this.points.get(name) || 0) + p);
      this.gained.set(name, p);
    });
    this.lastOrder = order;
    this.laps += laps;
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
