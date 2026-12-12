/**
 * Event prizes (routes/prizes.js, src/progress/prizes.js): one row per win of
 * an event's auto. A guest's win is kept by a hash of their device's id; a
 * signed-in player's by their account as well, and a guest's wins join their
 * account when they sign in on that device. Deleting the account unlinks its
 * wins (player_id back to NULL); the device's hash stays, so that device's
 * pass still works.
 */
export default {
  id: '0005_prizes',
  statements: [
    `CREATE TABLE prizes (
      id          TEXT    PRIMARY KEY,       -- the win's own id (in its pass)
      reward      TEXT    NOT NULL,          -- the auto won: a livery id ('drd')
      event       TEXT    NOT NULL,          -- its event ('doomsday')
      device      TEXT,                      -- a hash of the winning device's id, never the id
      player_id   TEXT,                      -- the account, when signed in (or linked later)
      won_at      INTEGER NOT NULL,
      country     TEXT    NOT NULL DEFAULT '',
      fight       TEXT    NOT NULL DEFAULT '{}' -- the fight as the game told it (time, difficulty)
    )`,
    'CREATE UNIQUE INDEX prizes_device ON prizes (reward, device)',
    'CREATE INDEX prizes_player ON prizes (player_id, reward)',
  ],
};
