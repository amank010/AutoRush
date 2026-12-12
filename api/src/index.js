/**
 * The Auto Rush API: a Cloudflare Worker that answers /api/* on
 * autorush.autos (Google sign-in and cloud saves). Every other address is the
 * game and the site's pages, served as static assets.
 *
 *   GET    /api/health       the Worker is up
 *   GET    /api/config       whether sign-in is on, and the Google client id
 *   POST   /api/auth/google  sign in with a Google ID token
 *   GET    /api/save         the player's save
 *   PUT    /api/save         save, if nothing newer was saved meanwhile
 *   DELETE /api/account      delete the account and its save
 *   GET    /api/admin        the admin page (its password: ADMIN_TOKEN)
 *   GET    /api/admin/stats  its numbers and lists (players' reports too)
 *   POST   /api/reports      a player's report, from the race server (REPORTS_KEY)
 *   GET    /api/laps         a weekly leaderboard (any page may ask: CORS *)
 *   GET    /api/where        the player's country and state (any page may ask: CORS *)
 *   POST   /api/laps         a lap for this week's leaderboards
 *   POST   /api/prizes       an event's auto won: recorded, and its pass (any page may ask: CORS *)
 *   GET    /api/prizes       the event autos this device or account has won, with their passes
 *   GET    /api/time         the API's clock (the event's, for a copy of the game without one)
 *
 * The Android app's pages come from another address (config.js APP_ORIGIN),
 * so the game's own addresses answer it with CORS headers; the admin ones and
 * the race server's never do.
 *
 * api/README.md has the setup, local development and the data model.
 */
import { Router } from './router.js';
import { errorResponse } from './http.js';
import { readConfig } from './config.js';
import * as meta from './routes/meta.js';
import * as auth from './routes/auth.js';
import * as save from './routes/save.js';
import * as account from './routes/account.js';
import * as admin from './routes/admin.js';
import * as reports from './routes/reports.js';
import * as laps from './routes/laps.js';
import * as prizes from './routes/prizes.js';

const router = new Router()
  .on('GET', '/api/health', meta.health)
  .on('GET', '/api/config', meta.config)
  .on('GET', '/api/where', meta.where)
  .on('POST', '/api/auth/google', auth.signInWithGoogle)
  .on('GET', '/api/save', save.read)
  .on('PUT', '/api/save', save.write)
  .on('DELETE', '/api/account', account.remove)
  .on('GET', '/api/admin', admin.page)
  .on('GET', '/api/admin/stats', admin.stats)
  .on('POST', '/api/reports', reports.create)
  .on('GET', '/api/laps', laps.get)
  .on('POST', '/api/laps', laps.post)
  .on('POST', '/api/prizes', prizes.claim)
  .on('GET', '/api/prizes', prizes.list)
  .on('GET', '/api/time', prizes.time);

/** What the Android app calls (from APP_ORIGIN): the game's addresses only. */
const APP_PATHS = new Set(['/api/health', '/api/config', '/api/auth/google', '/api/save', '/api/account']);

/** Addresses any page may call (the portals' copies of the game too): public data, no cookies. */
const OPEN_PATHS = new Set(['/api/laps', '/api/where', '/api/prizes', '/api/time']);

/** CORS for an allowed page address calling the game's addresses, or null. */
function corsFor(request, url, config) {
  const origin = request.headers.get('origin');
  if (origin && OPEN_PATHS.has(url.pathname)) {
    return {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST',
      'access-control-allow-headers': 'authorization, content-type, accept',
      'access-control-expose-headers': 'retry-after',
      'access-control-max-age': '600',
    };
  }
  if (!origin || !APP_PATHS.has(url.pathname) || !config.appOrigins.includes(origin)) return null;
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, PUT, DELETE',
    'access-control-allow-headers': 'authorization, content-type, accept',
    'access-control-expose-headers': 'retry-after', // (a 429's wait: account/api.js reads it)
    'access-control-max-age': '600',
  };
}

function withHeaders(response, extra) {
  const out = new Response(response.body, response);
  for (const [k, v] of Object.entries(extra)) out.headers.set(k, v);
  out.headers.append('vary', 'Origin');
  return out;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // (wrangler.jsonc sends only /api/* here first; anything else reaching the
    // Worker is an address with no file behind it: the static assets answer)
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
    }
    const context = {
      url,
      config: readConfig(env),
      waitUntil: (promise) => (ctx?.waitUntil ? ctx.waitUntil(promise) : promise),
    };
    const cors = corsFor(request, url, context.config);
    // (the app's browser asks first, before a request with a token or a JSON body)
    if (request.method === 'OPTIONS' && cors) return withHeaders(new Response(null, { status: 204 }), cors);
    let response;
    try {
      response = await router.handle(request, context);
    } catch (err) {
      response = errorResponse(err);
    }
    return cors ? withHeaders(response, cors) : response;
  },
};
