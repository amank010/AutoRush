/**
 * Wallets (src/economy/, routes/wallet.js): each player's coins and what they
 * own, kept here as the truth. The game only shows them, and asks for every
 * change as an op ("buy track nh48", "a race finished like this") that the API
 * applies by the game's own rules.
 *
 * A wallet's id is 'p:' + a players.id (signed in) or 'g:' + a guest's id (a
 * device that never signed in, holding a guest token). A guest's wallet joins
 * an account when they sign in (merged_into), as a guest's save does.
 *
 * wallet_ops is the ledger: every op applied, by the game's own id for it, so
 * a retry gets the same answer and is never applied twice. race_tickets holds
 * the one race each wallet has under way, from its start: the API's own clock
 * for how long it took, and each race paid once.
 */
export default {
  id: '0006_wallets',
  statements: [
    `CREATE TABLE wallets (
      id           TEXT    PRIMARY KEY,            -- 'p:<players.id>' or 'g:<guest id>'
      rev          INTEGER NOT NULL,               -- +1 for every change
      profile      TEXT    NOT NULL,               -- src/progress/Profile.js's save
      challenges   TEXT    NOT NULL,               -- src/progress/Challenges.js's save
      meta         TEXT    NOT NULL DEFAULT '{}',  -- what the checks remember (src/economy/apply.js)
      coins        INTEGER NOT NULL DEFAULT 0,     -- profile.points (for the admin page)
      flagged      INTEGER NOT NULL DEFAULT 0,     -- races the limits cut, in all
      merged_into  TEXT,                           -- a guest's wallet that joined an account
      created_at   INTEGER NOT NULL,
      updated_at   INTEGER NOT NULL
    )`,
    `CREATE TABLE wallet_ops (
      wallet_id  TEXT    NOT NULL,
      op_id      TEXT    NOT NULL,                 -- the game's id for this op
      kind       TEXT    NOT NULL,
      delta      INTEGER NOT NULL,                 -- coins it changed by
      balance    INTEGER NOT NULL,                 -- coins after it
      result     TEXT    NOT NULL,                 -- its answer, given again to a retry
      flags      TEXT    NOT NULL DEFAULT '',      -- what the limits cut, and any drift from the game's own count
      at         INTEGER NOT NULL,
      PRIMARY KEY (wallet_id, op_id)
    )`,
    'CREATE INDEX wallet_ops_at ON wallet_ops (at)',
    `CREATE TABLE race_tickets (
      wallet_id  TEXT    PRIMARY KEY,              -- one race at a time: a new start replaces the last
      id         TEXT    NOT NULL,
      track      TEXT    NOT NULL,
      issued_at  INTEGER NOT NULL
    )`,
  ],
};
