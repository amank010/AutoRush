/**
 * The leaderboards' ladders (db/laps.js ladder): how many racers a board has
 * and the lap time at every 50th place, so finding one racer's place doesn't
 * read the whole board (D1 bills every row read). One row a board: a track's
 * in a week, the world's (country '') or one country's.
 */
export default {
  id: '0009_lap_ladders',
  statements: [
    `CREATE TABLE lap_ladders (
      week     INTEGER NOT NULL,
      track    TEXT    NOT NULL,
      country  TEXT    NOT NULL,
      n        INTEGER NOT NULL,   -- racers on the board
      rungs    TEXT    NOT NULL,   -- JSON [[ms, how many are quicker], …]
      at       INTEGER NOT NULL,   -- when it was made
      PRIMARY KEY (week, track, country)
    ) WITHOUT ROWID`,
  ],
};
