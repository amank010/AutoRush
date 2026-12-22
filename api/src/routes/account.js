/** The player's account itself. */
import { HttpError, isPlainObject, noContent, readJson } from '../http.js';
import { requirePlayer } from '../auth/requirePlayer.js';
import * as players from '../db/players.js';
import * as prizes from '../db/prizes.js';
import * as crews from '../db/crews.js';

/**
 * DELETE /api/account  →  204
 *
 * Deletes the account and its save for good, and unlinks any event autos it
 * won (db/prizes.js unlink: the winning device keeps its pass). It leaves its crew first
 * (db/crews.js forget: the crew gets a new leader if it led it). Every device's session token
 * stops working at once (the player row it names is gone). Signing in with
 * the same Google account later starts a new, empty account.
 */
export async function remove(request, context) {
  const { db, player } = await requirePlayer(request, context);
  await crews.forget(db, player.id);
  await players.remove(db, player.id);
  await prizes.unlink(db, player.id);
  return noContent();
}

/**
 * POST /api/account/notice  { at }  →  204
 *
 * The player closed the notice made at `at` (GET /api/save's `notice`): it
 * isn't shown again. A newer one stays.
 */
export async function noticeSeen(request, context) {
  const { db, player } = await requirePlayer(request, context);
  const body = await readJson(request, 256);
  if (!isPlainObject(body) || !Number.isSafeInteger(body.at)) throw new HttpError(400, 'bad_request', 'Which notice? Send its at.');
  await players.clearNotice(db, player.id, body.at);
  return noContent();
}
