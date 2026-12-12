/** The admin page: who has signed up and who plays (for the game's developer). */
import { json } from '../http.js';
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
