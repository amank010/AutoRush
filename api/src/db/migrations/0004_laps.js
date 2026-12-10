/**
 * The weekly leaderboards (routes/laps.js): each racer's best lap on each
 * track, a week at a time (weeks turn on Monday midnight in India). who:
 * 'p:<player id>' signed in, 'd:<device id>' a guest. Weeks older than a few
 * are pruned (db/laps.js).
 */
export default {
  id: '0004_laps',
  statements: [
    `CREATE TABLE laps (
      week INTEGER NOT NULL,
      track TEXT NOT NULL,
      who TEXT NOT NULL,
      nick TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT '',
      auto TEXT NOT NULL DEFAULT '',
      ms INTEGER NOT NULL,
      at INTEGER NOT NULL,
      PRIMARY KEY (week, track, who)
    )`,
    'CREATE INDEX laps_board ON laps (week, track, ms)',
    'CREATE INDEX laps_country ON laps (week, track, country, ms)',
  ],
};
