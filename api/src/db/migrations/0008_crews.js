/**
 * Crews (routes/crews.js, src/progress/crewRules.js): players' groups. A
 * player is in one crew at most. What a crew counts comes from races the API
 * settled itself (routes/wallet.js calls db/crews.js raced after each).
 */
export default {
  id: '0008_crews',
  statements: [
    `CREATE TABLE crews (
      id          TEXT    PRIMARY KEY,
      name        TEXT    NOT NULL,
      name_key    TEXT    NOT NULL,                -- what a search looks through (text.js keyOf)
      tag         TEXT    NOT NULL,                -- on its crest: 2 to 4 capitals or digits
      about       TEXT    NOT NULL DEFAULT '',
      kind        TEXT    NOT NULL,                -- crewRules.js KINDS
      join_by     TEXT    NOT NULL,                -- crewRules.js JOIN_BY
      shape       INTEGER NOT NULL,                -- the crest: crewRules.js CREST_SHAPES and CREST_COLORS
      c1          INTEGER NOT NULL,
      c2          INTEGER NOT NULL,
      country     TEXT    NOT NULL DEFAULT '',     -- where it was made
      invite      TEXT    NOT NULL UNIQUE,         -- the code in its invite link: lets anyone straight in
      size        INTEGER NOT NULL DEFAULT 0,      -- its members, counted again at every change
      made_by     TEXT,                            -- players.id
      created_at  INTEGER NOT NULL,
      closed_at   INTEGER                          -- everyone left, or the admin closed it
    )`,
    'CREATE INDEX crews_name ON crews (name_key)',
    `CREATE TABLE crew_members (
      player_id   TEXT    PRIMARY KEY,             -- one crew each
      mid         TEXT    NOT NULL UNIQUE,         -- what the game calls them (account ids never go out)
      crew_id     TEXT    NOT NULL,
      role        TEXT    NOT NULL,                -- crewRules.js ROLES
      name        TEXT    NOT NULL DEFAULT '',     -- what they call themselves here (only the crew sees it)
      nick        TEXT    NOT NULL,                -- their made-up name (src/progress/nick.js): what others see
      auto        TEXT    NOT NULL DEFAULT 'classic',
      races       INTEGER NOT NULL DEFAULT 0,      -- finished since they joined
      wins        INTEGER NOT NULL DEFAULT 0,
      points      INTEGER NOT NULL DEFAULT 0,      -- coins raced for since they joined
      all_races   INTEGER NOT NULL DEFAULT 0,      -- their whole game, from their wallet
      all_wins    INTEGER NOT NULL DEFAULT 0,
      all_earned  INTEGER NOT NULL DEFAULT 0,
      autos       INTEGER NOT NULL DEFAULT 0,
      joined_at   INTEGER NOT NULL,
      last_at     INTEGER NOT NULL                 -- their last race (or joining)
    )`,
    'CREATE INDEX crew_members_crew ON crew_members (crew_id)',
    `CREATE TABLE crew_weeks (
      week     INTEGER NOT NULL,                   -- src/progress/comeback.js weekNumber
      crew_id  TEXT    NOT NULL,
      points   INTEGER NOT NULL DEFAULT 0,
      races    INTEGER NOT NULL DEFAULT 0,
      wins     INTEGER NOT NULL DEFAULT 0,
      goal_at  INTEGER,                            -- when the week's goal was made
      PRIMARY KEY (week, crew_id)
    )`,
    'CREATE INDEX crew_weeks_points ON crew_weeks (week, points)',
    `CREATE TABLE crew_player_weeks (
      week       INTEGER NOT NULL,
      crew_id    TEXT    NOT NULL,
      player_id  TEXT    NOT NULL,
      points     INTEGER NOT NULL DEFAULT 0,
      races      INTEGER NOT NULL DEFAULT 0,
      wins       INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (week, crew_id, player_id)
    )`,
    `CREATE TABLE crew_requests (
      crew_id    TEXT    NOT NULL,
      player_id  TEXT    NOT NULL,
      mid        TEXT    NOT NULL,
      name       TEXT    NOT NULL DEFAULT '',
      nick       TEXT    NOT NULL,
      at         INTEGER NOT NULL,
      PRIMARY KEY (crew_id, player_id)
    )`,
    `CREATE TABLE crew_removed (
      crew_id    TEXT    NOT NULL,                 -- taken out by a leader: not back in by themselves for a while
      player_id  TEXT    NOT NULL,
      at         INTEGER NOT NULL,
      PRIMARY KEY (crew_id, player_id)
    )`,
    `CREATE TABLE crew_feed (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      crew_id    TEXT    NOT NULL,
      at         INTEGER NOT NULL,
      kind       TEXT    NOT NULL,                 -- db/crews.js FEED_KINDS
      player_id  TEXT,                             -- who it is about
      nick       TEXT    NOT NULL DEFAULT '',      -- their made-up name (shown once they've left)
      data       TEXT    NOT NULL DEFAULT '{}'
    )`,
    'CREATE INDEX crew_feed_crew ON crew_feed (crew_id, id)',
    `CREATE TABLE crew_reports (
      crew_id    TEXT    NOT NULL,
      player_id  TEXT    NOT NULL,                 -- each player's report of a crew counts once
      reason     TEXT    NOT NULL,
      at         INTEGER NOT NULL,
      PRIMARY KEY (crew_id, player_id)
    )`,
  ],
};
