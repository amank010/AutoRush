/**
 * The results screen's lines about what's next (pure text, no page needed:
 * goals.test.js): how far off the next unlock is, and what tomorrow brings.
 * Both are there to bring a player back: one more race now, and tomorrow.
 */

const fmt = (n) => Math.round(n).toLocaleString('en-IN'); // (as ui/points.js fmtPts)

/**
 * How far off `goal` (Profile.nextGoal) is at `balance`, in races like the
 * one that just paid `perRace`: '' once it's affordable, or when that can't
 * be said (the race paid nothing, or it's more than a few dozen races off).
 */
export function goalEta(goal, balance, perRace) {
  if (!goal || balance >= goal.cost || !(perRace > 0)) return '';
  const n = Math.ceil((goal.cost - balance) / perRace);
  if (n > 30) return '';
  return n === 1 ? 'One more race like this one' : `About ${n} more races like this one`;
}

/**
 * The line about tomorrow: the daily bonus waiting then (its amount once
 * today's is claimed: Profile.tomorrowOffer, else it can't be said yet) and
 * the day's new challenges.
 */
export function tomorrowText(offer) {
  if (!offer) return 'Tomorrow: a new gift · 3 new missions';
  const what = offer.kind === 'auto' ? 'a free auto' : offer.kind === 'n2o' ? 'an N₂O start' : `+${fmt(offer.points)}`;
  return `Tomorrow: day ${offer.day} gift, ${what}`;
}
