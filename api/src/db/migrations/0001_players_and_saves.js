/**
 * Players and their cloud saves.
 *
 * Times are milliseconds since 1970 (UTC). A migration is never edited once
 * it has shipped: later changes go in a new file, added to ./index.js.
 */
export default {
  id: '0001_players_and_saves',
  statements: [
    // One row per Google account that has signed in.
    `CREATE TABLE players (
      id          TEXT    PRIMARY KEY,         -- our own id (a UUID), the only one the game sees
      google_sub  TEXT    NOT NULL UNIQUE,     -- Google's permanent account id (the token's "sub")
      email       TEXT,                        -- only to find a player who writes in for help
      token_gen   INTEGER NOT NULL DEFAULT 0,  -- raised to sign the player out on every device
      created_at  INTEGER NOT NULL,
      last_seen   INTEGER NOT NULL             -- updated at most once an hour
    )`,
    // The player's progress: one JSON document each (src/account/saveData.js
    // describes it). rev counts the writes, so a device holding an older copy
    // can't overwrite a newer one; push_ids holds the last few writes' ids, so
    // a device that never heard back about a write can tell whether it landed.
    `CREATE TABLE saves (
      player_id   TEXT    PRIMARY KEY REFERENCES players (id) ON DELETE CASCADE,
      rev         INTEGER NOT NULL,
      data        TEXT    NOT NULL,
      push_ids    TEXT    NOT NULL DEFAULT '[]',
      updated_at  INTEGER NOT NULL
    )`,
  ],
};
