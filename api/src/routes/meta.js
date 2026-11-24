/** Addresses about the API itself. */
import { json } from '../http.js';

/** GET /api/health: the Worker is up (for uptime checks; touches nothing). */
export function health() {
  return json({ ok: true });
}

/**
 * GET /api/config: what the game needs before it shows a sign-in button.
 * `signIn` is false until the one-time setup is done (config.js).
 */
export function config(request, { config }) {
  return json(
    { signIn: config.ready, googleClientId: config.ready ? config.googleClientId : null },
    // (the same for everyone: a browser may keep it for a few minutes)
    { headers: { 'cache-control': 'public, max-age=300' } }
  );
}
