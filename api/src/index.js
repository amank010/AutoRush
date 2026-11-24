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
 *   GET    /api/admin/stats  its numbers and lists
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

const router = new Router()
  .on('GET', '/api/health', meta.health)
  .on('GET', '/api/config', meta.config)
  .on('POST', '/api/auth/google', auth.signInWithGoogle)
  .on('GET', '/api/save', save.read)
  .on('PUT', '/api/save', save.write)
  .on('DELETE', '/api/account', account.remove)
  .on('GET', '/api/admin', admin.page)
  .on('GET', '/api/admin/stats', admin.stats);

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
    try {
      return await router.handle(request, context);
    } catch (err) {
      return errorResponse(err);
    }
  },
};
