/**
 * Checking a "Sign in with Google" ID token: a JSON Web Token that Google
 * signs with RS256 and hands to the game's sign-in button.
 * https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
 *
 * Nothing here trusts what the token says until its signature checks out
 * against Google's published keys.
 */
import { decode, decodeJson } from '../lib/base64url.js';

const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const RS256 = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
/** Seconds of clock difference allowed between Google and Cloudflare. */
const CLOCK_SKEW = 60;
/** Google's keys are fetched again at most this often for an unknown key id. */
const REFETCH_GAP_MS = 60_000;
const MAX_TOKEN_LENGTH = 4096;

/** A token that is not a valid Google ID token for this game. `reason` is for logs and tests. */
export class InvalidTokenError extends Error {
  constructor(reason) {
    super(`invalid Google ID token: ${reason}`);
    this.name = 'InvalidTokenError';
    this.reason = reason;
  }
}

/**
 * The player's Google identity from a verified ID token:
 * { sub, email, emailVerified, name, givenName, picture }.
 *
 * clientIds: the OAuth client ids the token may be for (its `aud`).
 * keys: a function giving a Map of key id → CryptoKey, called again with
 * { refresh: true } when the token names a key it doesn't have (Google
 * rotates them). Defaults to Google's published keys.
 */
export async function verifyGoogleIdToken(token, { clientIds, keys = googleKeys, now = Date.now() }) {
  if (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) throw new InvalidTokenError('malformed');
  const parts = token.split('.');
  if (parts.length !== 3) throw new InvalidTokenError('malformed');
  const [headerPart, payloadPart, signaturePart] = parts;
  let header;
  let payload;
  let signature;
  try {
    header = decodeJson(headerPart);
    payload = decodeJson(payloadPart);
    signature = decode(signaturePart);
  } catch {
    throw new InvalidTokenError('malformed');
  }
  if (header?.alg !== 'RS256' || typeof header.kid !== 'string') throw new InvalidTokenError('algorithm');

  const key = (await keys()).get(header.kid) ?? (await keys({ refresh: true })).get(header.kid);
  if (!key) throw new InvalidTokenError('unknown key');
  const signed = new TextEncoder().encode(`${headerPart}.${payloadPart}`);
  if (!(await crypto.subtle.verify(RS256, key, signature, signed))) throw new InvalidTokenError('signature');

  const t = Math.floor(now / 1000);
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!ISSUERS.has(payload.iss)) throw new InvalidTokenError('issuer');
  if (!audiences.some((aud) => clientIds.includes(aud))) throw new InvalidTokenError('audience');
  if (!(Number(payload.exp) > t - CLOCK_SKEW)) throw new InvalidTokenError('expired');
  if (payload.iat !== undefined && Number(payload.iat) > t + CLOCK_SKEW) throw new InvalidTokenError('issued in the future');
  if (payload.nbf !== undefined && Number(payload.nbf) > t + CLOCK_SKEW) throw new InvalidTokenError('not yet valid');
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 255) throw new InvalidTokenError('subject');

  return {
    sub: payload.sub,
    email: text(payload.email, 320),
    emailVerified: payload.email_verified === true,
    name: text(payload.name, 120),
    givenName: text(payload.given_name, 60),
    picture: httpsUrl(payload.picture),
  };
}

const text = (value, max) => (typeof value === 'string' && value ? value.slice(0, max) : null);

function httpsUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- keys

let cached = null; // { keys: Map, until: ms, fetchedAt: ms }
let inFlight = null;

/** Google's current signing keys, cached as long as Google says they may be. */
export function googleKeys({ refresh = false } = {}) {
  const now = Date.now();
  const fresh = cached && now < cached.until;
  const mayRefetch = !cached || now - cached.fetchedAt > REFETCH_GAP_MS;
  if (fresh && !(refresh && mayRefetch)) return Promise.resolve(cached.keys);
  inFlight ??= fetchGoogleKeys()
    .then((result) => (cached = result).keys)
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

async function fetchGoogleKeys() {
  const response = await fetch(CERTS_URL);
  if (!response.ok) throw new Error(`Google's keys answered ${response.status}`);
  const maxAge = Number(/max-age=(\d+)/.exec(response.headers.get('cache-control') || '')?.[1]) || 3600;
  const keys = await importJwks(await response.json());
  const now = Date.now();
  return { keys, fetchedAt: now, until: now + Math.min(maxAge, 6 * 3600) * 1000 };
}

/** A JSON Web Key Set ({ keys: [...] }) as a Map of key id → CryptoKey for RS256. */
export async function importJwks(jwks) {
  const set = typeof jwks === 'string' ? JSON.parse(jwks) : jwks;
  const keys = new Map();
  for (const jwk of set?.keys ?? []) {
    if (jwk.kty !== 'RSA' || typeof jwk.kid !== 'string') continue;
    const { kid, kty, n, e } = jwk;
    keys.set(kid, await crypto.subtle.importKey('jwk', { kty, n, e, alg: 'RS256', ext: true }, RS256, false, ['verify']));
  }
  return keys;
}

const testKeyCache = new Map(); // TEST_JWKS text → Promise<Map>

/**
 * Which keys to check a sign-in against: Google's, except in local tests,
 * where TEST_JWKS stands in for them. Those are only ever honoured for a
 * request to this machine, so a stray TEST_JWKS on the live site could never
 * let a made-up token in.
 */
export function keysFor({ testJwks, hostname }) {
  if (!testJwks || !isLocalHost(hostname)) return googleKeys;
  if (!testKeyCache.has(testJwks)) testKeyCache.set(testJwks, importJwks(testJwks));
  return () => testKeyCache.get(testJwks);
}

export const isLocalHost = (hostname) => hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
