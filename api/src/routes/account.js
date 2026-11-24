/** The player's account itself. */
import { noContent } from '../http.js';
import { requirePlayer } from '../auth/requirePlayer.js';
import * as players from '../db/players.js';

/**
 * DELETE /api/account  →  204
 *
 * Deletes the account and its save for good. Every device's session token
 * stops working at once (the player row it names is gone). Signing in with
 * the same Google account later starts a new, empty account.
 */
export async function remove(request, context) {
  const { db, player } = await requirePlayer(request, context);
  await players.remove(db, player.id);
  return noContent();
}
