/** The player's account itself. */
import { noContent } from '../http.js';
import { requirePlayer } from '../auth/requirePlayer.js';
import * as players from '../db/players.js';
import * as prizes from '../db/prizes.js';

/**
 * DELETE /api/account  →  204
 *
 * Deletes the account and its save for good, and unlinks any event autos it
 * won (db/prizes.js unlink: the winning device keeps its pass). Every device's session token
 * stops working at once (the player row it names is gone). Signing in with
 * the same Google account later starts a new, empty account.
 */
export async function remove(request, context) {
  const { db, player } = await requirePlayer(request, context);
  await players.remove(db, player.id);
  await prizes.unlink(db, player.id);
  return noContent();
}
