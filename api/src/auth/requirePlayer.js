import { HttpError } from '../http.js';
import { database } from '../db/index.js';
import * as players from '../db/players.js';
import { verifySession } from './session.js';

const signedOut = () => new HttpError(401, 'signed_out', 'Sign in again to keep saving to your account.');

/**
 * The signed-in player making this request, from its `Authorization: Bearer`
 * session token: { db, player, session }. Throws 401 for a missing, invalid
 * or expired token, and for a deleted account or one signed out everywhere.
 */
export async function requirePlayer(request, { config }) {
  const db = await database(config);
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') || '')?.[1];
  if (!token) throw signedOut();
  const session = await verifySession(token, config.sessionSecret);
  if (!session) throw signedOut();
  const player = await players.byId(db, session.playerId);
  if (!player || player.tokenGen !== session.gen) throw signedOut();
  return { db, player, session };
}
