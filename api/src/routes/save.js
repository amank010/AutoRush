/** The signed-in player's cloud save. */
import { HttpError, isPlainObject, json, readJson } from '../http.js';
import { requirePlayer } from '../auth/requirePlayer.js';
import { shouldRenew, signSession } from '../auth/session.js';
import * as players from '../db/players.js';
import * as saves from '../db/saves.js';

/** A save's JSON may be this big (a fully upgraded player's is about 1.6 kB). */
export const MAX_SAVE_BYTES = 32 * 1024;
/** Writes closer together than this (per player) are refused with 429. */
export const MIN_WRITE_GAP_MS = 1000;
const PUSH_ID = /^[A-Za-z0-9_-]{8,64}$/;

/** A save as the game receives it (null: none yet). */
export const publicSave = (save) => (save ? { rev: save.rev, data: save.data, pushIds: save.pushIds } : null);

/**
 * GET /api/save  →  { save, token? }
 *
 * `token` comes back only when the session's is old enough to be renewed,
 * so a player who keeps playing stays signed in.
 */
export async function read(request, context) {
  const { db, player, session } = await requirePlayer(request, context);
  const now = Date.now();
  context.waitUntil(players.touch(db, player.id, now)); // (after the answer: it doesn't hold the game up)
  const body = { save: publicSave(await saves.get(db, player.id)) };
  if (shouldRenew(session, now)) body.token = await signSession({ playerId: player.id, gen: player.tokenGen }, context.config.sessionSecret, now);
  return json(body);
}

/**
 * PUT /api/save  { rev, data, pushId }  →  { rev }
 *
 * rev: the revision this device's copy is based on (0 for none). pushId: a
 * random id for this write (the game keeps it until it hears back).
 * 409 { error, save }: another device saved first; merge `save` in and retry.
 * 429: saving too often; wait for Retry-After.
 */
export async function write(request, context) {
  const { db, player } = await requirePlayer(request, context);
  const body = await readJson(request, MAX_SAVE_BYTES + 512);
  if (!isPlainObject(body) || !Number.isSafeInteger(body.rev) || body.rev < 0 || !isPlainObject(body.data) || typeof body.pushId !== 'string' || !PUSH_ID.test(body.pushId)) {
    throw new HttpError(400, 'bad_request', 'A save needs rev, data and pushId.');
  }
  if (new TextEncoder().encode(JSON.stringify(body.data)).byteLength > MAX_SAVE_BYTES) {
    throw new HttpError(413, 'too_large', 'That is too big to save.');
  }

  const result = await saves.put(db, player.id, { baseRev: body.rev, data: body.data, pushId: body.pushId }, { minGapMs: MIN_WRITE_GAP_MS });
  if (result.ok) return json({ rev: result.rev });
  if (result.reason === 'too_soon') {
    throw new HttpError(429, 'too_soon', 'Saving too often.', { headers: { 'retry-after': String(Math.ceil(result.retryAfterMs / 1000)) } });
  }
  return json({ error: { code: 'conflict', message: 'Your progress changed on another device.' }, save: publicSave(result.current) }, { status: 409 });
}
