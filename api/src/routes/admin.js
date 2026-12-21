/** The admin page: who has signed up and who plays (for the game's developer). */
import { HttpError, isPlainObject, json, readJson } from '../http.js';
import * as players from '../db/players.js';
import { resetPlayer } from './wallet.js';
import { assertAdminOn, requireAdmin } from '../auth/requireAdmin.js';
import { database } from '../db/index.js';
import { overview } from '../db/stats.js';
import { latestReports } from '../db/reports.js';
import { counts as prizeCounts } from '../db/prizes.js';
import { ADMIN_PAGE } from '../admin/page.js';

const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  // (never in a search engine, a frame, or another site's referrer logs)
  'x-robots-tag': 'noindex, nofollow',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

/** GET /api/admin: the page (it holds no data until the password is given). */
export function page(request, { config }) {
  assertAdminOn(config);
  return new Response(ADMIN_PAGE, { headers: PAGE_HEADERS });
}

/** GET /api/admin/stats (Authorization: Bearer ADMIN_TOKEN): the numbers and lists the page shows, players' reports too. */
export async function stats(request, context) {
  await requireAdmin(request, context);
  const db = await database(context.config);
  const [numbers, reports, prizes] = await Promise.all([overview(db), latestReports(db), prizeCounts(db)]);
  return json({ ...numbers, reports, prizes, at: Date.now() }, { headers: { 'x-robots-tag': 'noindex' } });
}

/** What a reset can take: the coins (and all ever earned), or the whole progress. */
export const RESETS = ['coins', 'all'];

/**
 * POST /api/admin/reset { player, what: 'coins' | 'all' } (Authorization: Bearer ADMIN_TOKEN):
 * a signed-in player caught editing their progress set back (routes/wallet.js resetPlayer).
 * → { ok, before, after } ({ points, earned, races }).
 */
export async function reset(request, context) {
  await requireAdmin(request, context);
  const body = await readJson(request, 1024);
  if (!isPlainObject(body) || typeof body.player !== 'string' || !RESETS.includes(body.what)) {
    throw new HttpError(400, 'bad_request', 'A reset needs a player and what to reset (coins or all).');
  }
  const db = await database(context.config);
  const player = await players.byId(db, body.player);
  if (!player) throw new HttpError(404, 'no_player', 'There is no such player.');
  const { before, after } = await resetPlayer(db, player, body.what, request);
  return json({ ok: true, what: body.what, before, after }, { headers: { 'x-robots-tag': 'noindex' } });
}
