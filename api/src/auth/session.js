/**
 * The token a signed-in game keeps: a JSON Web Token signed with HS256 by
 * SESSION_SECRET, naming the player and their token generation.
 *
 * Nothing about it is stored on our side. It stops working when it expires,
 * when the player's account is deleted, or when their token generation is
 * raised (players.token_gen: "sign out everywhere").
 */
import { decode, decodeJson, encode, encodeJson } from '../lib/base64url.js';

/** How long a token lasts without the game coming back. */
export const SESSION_DAYS = 180;
/** A token older than this is swapped for a fresh one on the player's next visit. */
export const RENEW_AFTER_DAYS = 7;
const DAY = 86_400;
const HMAC = { name: 'HMAC', hash: 'SHA-256' };
const encoder = new TextEncoder();
const keys = new Map(); // secret → Promise<CryptoKey>

function hmacKey(secret) {
  if (!keys.has(secret)) keys.set(secret, crypto.subtle.importKey('raw', encoder.encode(secret), HMAC, false, ['sign', 'verify']));
  return keys.get(secret);
}

/** A new session token for this player. */
export async function signSession({ playerId, gen }, secret, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  const body = `${encodeJson({ alg: 'HS256', typ: 'JWT' })}.${encodeJson({ sub: playerId, gen, iat, exp: iat + SESSION_DAYS * DAY })}`;
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(body));
  return `${body}.${encode(signature)}`;
}

/** { playerId, gen, iat } from a valid, unexpired token; null for anything else. */
export async function verifySession(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || token.length > 1024) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    if (decodeJson(parts[0]).alg !== 'HS256') return null;
    const valid = await crypto.subtle.verify('HMAC', await hmacKey(secret), decode(parts[2]), encoder.encode(`${parts[0]}.${parts[1]}`));
    if (!valid) return null;
    const payload = decodeJson(parts[1]);
    const t = Math.floor(now / 1000);
    if (typeof payload.sub !== 'string' || !Number.isSafeInteger(payload.gen) || !Number.isSafeInteger(payload.iat)) return null;
    if (!(payload.exp > t)) return null;
    return { playerId: payload.sub, gen: payload.gen, iat: payload.iat };
  } catch {
    return null;
  }
}

/** Whether this session's token is old enough to hand out a fresh one. */
export const shouldRenew = (session, now = Date.now()) => Math.floor(now / 1000) - session.iat > RENEW_AFTER_DAYS * DAY;
