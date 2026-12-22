/** Addresses about the API itself. */
import { json } from '../http.js';
import { SIGN_IN_BONUS } from '../config.js';

/** GET /api/health: the Worker is up (for uptime checks; touches nothing). */
export function health() {
  return json({ ok: true });
}

/**
 * GET /api/config: what the game needs before it shows a sign-in button.
 * `signIn` is false until the one-time setup is done (config.js);
 * `signInBonus` is the points a first sign-in brings (0 while it's off);
 * `economy`, once ECONOMY is 'shadow' or 'on', says so (routes/wallet.js), and
 * `crews` that there are crews (routes/crews.js).
 */
export function config(request, { config }) {
  const body = { signIn: config.ready, googleClientId: config.ready ? config.googleClientId : null, signInBonus: config.ready ? SIGN_IN_BONUS : 0 };
  // who keeps the coins (config.js ECONOMY): only said once it isn't the game alone
  // (and with wallets come crews: routes/crews.js)
  if (config.ready && config.economy !== 'off') Object.assign(body, { economy: config.economy, crews: true });
  return json(
    body,
    // (the same for everyone: a browser may keep it for a few minutes)
    { headers: { 'cache-control': 'public, max-age=300' } }
  );
}

/**
 * GET /api/where: the country, and the state or province (an Indian state's code:
 * TN, KA…), Cloudflare places the player in, so Rani and Ustaad can talk in the
 * language of the place (src/progress/talkLang.js). Nothing is kept or logged.
 * Any page may ask (the portals' copies of the game too).
 */
export function where(request) {
  const cf = request.cf || {};
  const code = (v, n) => {
    const s = String(v || '').toUpperCase();
    return /^[A-Z0-9]+$/.test(s) && s.length <= n ? s : null;
  };
  return json(
    { country: code(cf.country || request.headers.get('cf-ipcountry'), 2), region: code(cf.regionCode || request.headers.get('cf-region-code'), 3) },
    // (this player's own: a browser may keep it an hour, nothing in between may)
    { headers: { 'cache-control': 'private, max-age=3600' } }
  );
}
