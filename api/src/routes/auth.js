/** Signing in. */
import { HttpError, json, readJson } from '../http.js';
import { database } from '../db/index.js';
import * as players from '../db/players.js';
import * as saves from '../db/saves.js';
import { InvalidTokenError, keysFor, verifyGoogleIdToken } from '../auth/google.js';
import { signSession } from '../auth/session.js';
import { publicSave, withWallet } from './save.js';
import { playerWallet, credit } from './wallet.js';
import { SIGN_IN_BONUS } from '../config.js';

/**
 * POST /api/auth/google  { credential, bonus }  →  { created, token, player, save, bonus }
 *
 * `credential` is the ID token Google's sign-in button gave the game. The
 * answer carries whether this sign-in made a new account, our own session
 * token, the player (with their Google name and picture for the game to
 * show: those are never stored), their save, or null if they have none yet,
 * and the one-time sign-in bonus: SIGN_IN_BONUS points the first time an
 * account signs in, 0 after that.
 *
 * Only a game that sends `bonus: true` gets the bonus, because only that game
 * knows to add the points. An older copy still open in a tab doesn't, so the
 * bonus stays owed until a sign-in that can take it.
 *
 * ECONOMY shadow or on (config.js): the player's wallet (routes/wallet.js) is
 * made now if it isn't there yet, and the bonus goes into it; on, the save
 * comes with the wallet's coins.
 */
export async function signInWithGoogle(request, { config, url }) {
  const db = await database(config);
  const body = await readJson(request, 8 * 1024);
  if (typeof body?.credential !== 'string' || !body.credential) throw new HttpError(400, 'bad_request', 'No sign-in credential was sent.');

  let google;
  try {
    google = await verifyGoogleIdToken(body.credential, {
      clientIds: [config.googleClientId],
      keys: keysFor({ testJwks: config.testJwks, hostname: url.hostname }),
    });
  } catch (err) {
    if (err instanceof InvalidTokenError) throw new HttpError(401, 'bad_credential', 'Google sign-in could not be checked. Please try again.');
    throw err;
  }

  const now = Date.now();
  const player = await players.upsertFromGoogle(db, google, now);
  const save = await saves.get(db, player.id);
  const bonus = body.bonus === true && (await players.claimSignInBonus(db, player.id, now)) ? SIGN_IN_BONUS : 0;
  // (a wallet, from the save as it stands before this device's progress joins it; the bonus into it)
  let wallet = config.economy !== 'off' ? await playerWallet(db, player, request, now) : null;
  if (wallet && bonus) wallet = await credit(db, wallet, 'signin-bonus', bonus, request, now);
  return json({
    // (a new account: its created_at is this moment; a returning one keeps its own)
    created: player.createdAt === now,
    token: await signSession({ playerId: player.id, gen: player.tokenGen }, config.sessionSecret, now),
    player: {
      id: player.id,
      since: player.createdAt,
      email: player.email,
      name: google.name,
      givenName: google.givenName,
      picture: google.picture,
    },
    save: publicSave(config.economy === 'on' ? withWallet(save, wallet) : save),
    bonus,
    // (the admin reset this account: the game tells the player, as GET /api/save does)
    ...(player.notice ? { notice: player.notice } : {}),
  });
}
