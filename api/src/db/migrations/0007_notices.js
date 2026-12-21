/**
 * A notice for the player, shown by the game the next time it starts and
 * cleared when they close it (routes/account.js): so far only the admin's
 * reset of a player caught editing their progress (routes/wallet.js
 * resetPlayer). JSON { kind, what, at }, or NULL.
 */
export default {
  id: '0007_notices',
  statements: ['ALTER TABLE players ADD COLUMN notice TEXT'],
};
