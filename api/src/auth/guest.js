/**
 * The token a guest's game keeps for its wallet (routes/wallet.js): a JSON
 * Web Token signed with HS256 by SESSION_SECRET, as a session's is, but marked
 * typ 'guest' and naming a guest's id instead of an account. A session token
 * is never taken as a guest's, nor a guest's as a session (it has no token
 * generation: auth/session.js refuses it).
 *
 * It lasts as long as the device keeps it: losing it is losing the progress
 * on that device, as clearing the browser's storage is today.
 */
import { decode, decodeJson, encode, encodeJson } from '../lib/base64url.js';

const YEARS = 10;
const HMAC = { name: 'HMAC', hash: 'SHA-256' };
const encoder = new TextEncoder();
const keys = new Map(); // secret → Promise<CryptoKey>
const GUEST_ID = /^[A-Za-z0-9-]{36}$/;

function hmacKey(secret) {
  if (!keys.has(secret)) keys.set(secret, crypto.subtle.importKey('raw', encoder.encode(secret), HMAC, false, ['sign', 'verify']));
  return keys.get(secret);
}

/** A new guest token for guest `id` (crypto.randomUUID()). */
export async function signGuest(id, secret, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  const body = `${encodeJson({ alg: 'HS256', typ: 'JWT' })}.${encodeJson({ sub: id, typ: 'guest', iat, exp: iat + YEARS * 365 * 86_400 })}`;
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(body));
  return `${body}.${encode(signature)}`;
}

/** The guest's id from a valid guest token; null for anything else (a session's token included). */
export async function verifyGuest(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || token.length > 1024) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    if (decodeJson(parts[0]).alg !== 'HS256') return null;
    const valid = await crypto.subtle.verify('HMAC', await hmacKey(secret), decode(parts[2]), encoder.encode(`${parts[0]}.${parts[1]}`));
    if (!valid) return null;
    const payload = decodeJson(parts[1]);
    if (payload.typ !== 'guest' || typeof payload.sub !== 'string' || !GUEST_ID.test(payload.sub)) return null;
    if (!(payload.exp > Math.floor(now / 1000))) return null;
    return payload.sub;
  } catch {
    return null;
  }
}
