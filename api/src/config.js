import { HttpError } from './http.js';

/** A session secret shorter than this is treated as not set. */
export const MIN_SECRET_LENGTH = 32;

/**
 * The API's settings, read from the Worker's environment:
 *
 *   DB                the D1 database (wrangler.jsonc "d1_databases").
 *   GOOGLE_CLIENT_ID  the Google OAuth client the game's sign-in button
 *                     belongs to (wrangler.jsonc "vars"; public, it ships in
 *                     the page). Google's ID tokens must be issued for it.
 *   SESSION_SECRET    a secret (Cloudflare dashboard or `wrangler secret put`)
 *                     that signs the session tokens players keep.
 *   TEST_JWKS         local tests only (scripts/api.mjs --test): keys that
 *                     stand in for Google's, honoured only for requests made
 *                     to this machine (auth/google.js).
 *
 * Until all three of the first are there, `ready` is false: the game hides
 * its sign-in button and every account address answers 503. So the site can
 * be deployed before the one-time setup in api/README.md is done.
 */
export function readConfig(env) {
  const googleClientId = String(env.GOOGLE_CLIENT_ID ?? '').trim();
  const sessionSecret = String(env.SESSION_SECRET ?? '');
  const missing = [];
  if (!env.DB) missing.push('DB');
  if (!googleClientId) missing.push('GOOGLE_CLIENT_ID');
  if (sessionSecret.length < MIN_SECRET_LENGTH) missing.push('SESSION_SECRET');
  return {
    db: env.DB ?? null,
    googleClientId,
    sessionSecret,
    testJwks: env.TEST_JWKS ? String(env.TEST_JWKS) : null,
    missing,
    ready: missing.length === 0,
  };
}

/** Throws the "not set up yet" answer unless the API is fully configured. */
export function assertReady(config) {
  if (!config.ready) {
    throw new HttpError(503, 'not_configured', 'Sign-in is not switched on yet.');
  }
}
