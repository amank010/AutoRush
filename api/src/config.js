import { HttpError } from './http.js';

/**
 * Points an account gets once, the first time it signs in from a copy of the
 * game that can add them (routes/auth.js). The game shows the amount it reads
 * from /api/config.
 */
export const SIGN_IN_BONUS = 500;

/**
 * Where the Android app's pages come from (its capacitor.config.json
 * server.hostname, over https): the app calls the API at
 * https://autorush.autos/api/…, which is another address, so the browser
 * inside it needs the API's CORS answer (index.js).
 */
export const APP_ORIGIN = 'https://app.autorush.autos';

/** Who keeps the coins: config.js ECONOMY below. */
export const ECONOMY_MODES = ['off', 'shadow', 'on'];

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
 *   ADMIN_TOKEN       a secret: the password of the admin page (/api/admin).
 *                     Without one (or a short one) the admin addresses don't
 *                     exist (404).
 *   REPORTS_KEY       a secret shared with the race server (its REPORTS_KEY):
 *                     the race server sends players' reports to /api/reports
 *                     with it. Without one (or a short one) that address
 *                     doesn't exist (404).
 *   PRIZE_KEY         a secret shared with the race server (its PRIZE_KEY):
 *                     signs the passes that let an event's winners drive its
 *                     auto online (routes/prizes.js). Without one (or a short
 *                     one) /api/prizes answers 503 and the game asks again later.
 *   TEST_NOW          local tests only: the time (ms) the prize addresses take
 *                     as now, honoured only for requests made to this machine.
 *   ECONOMY           optional: who keeps the coins (routes/wallet.js, src/economy/).
 *                     'off' (the default): the game, as before, and the wallet
 *                     addresses don't exist. 'shadow': the game still does,
 *                     and also tells the API every op, which keeps its own
 *                     wallet beside it and notes where the two differ.
 *                     'on': the API's wallet is the truth; cloud saves no
 *                     longer carry the coins or what is owned.
 *   ECONOMY_IMPORT_UNTIL optional: a time (ms) after which a guest's new wallet
 *                     starts empty instead of from the progress on their
 *                     device (the one-time move of guests' progress).
 *   APP_ORIGINS       optional: the pages allowed to call the API from another
 *                     address (CORS), comma-separated. Default: the Android
 *                     app's, https://app.autorush.autos (APP_ORIGIN).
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
    adminToken: String(env.ADMIN_TOKEN ?? ''),
    reportsKey: String(env.REPORTS_KEY ?? ''),
    prizeKey: String(env.PRIZE_KEY ?? ''),
    testNow: env.TEST_NOW != null && Number.isFinite(Number(env.TEST_NOW)) ? Number(env.TEST_NOW) : null,
    appOrigins: env.APP_ORIGINS ? String(env.APP_ORIGINS).split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean) : [APP_ORIGIN],
    testJwks: env.TEST_JWKS ? String(env.TEST_JWKS) : null,
    economy: ECONOMY_MODES.includes(String(env.ECONOMY ?? '').trim()) ? String(env.ECONOMY).trim() : 'off',
    importUntil: env.ECONOMY_IMPORT_UNTIL != null && Number.isFinite(Number(env.ECONOMY_IMPORT_UNTIL)) ? Number(env.ECONOMY_IMPORT_UNTIL) : null,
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
