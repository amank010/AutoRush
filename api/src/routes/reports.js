/** Players' reports, sent on by the race server (server/app/moderation.py). */
import { HttpError, json, readJson } from '../http.js';
import { sameSecret } from '../auth/requireAdmin.js';
import { database } from '../db/index.js';
import { addReport, cleanReport, pruneReports } from '../db/reports.js';

/** A REPORTS_KEY shorter than this leaves the address switched off (404). */
export const MIN_REPORTS_KEY = 16;

/**
 * POST /api/reports (Authorization: Bearer REPORTS_KEY), from the race server
 * only: one report → 201 { id }. Reports older than 90 days go as new ones
 * come in. Never called by the game itself.
 */
export async function create(request, { config, waitUntil }) {
  if (config.reportsKey.length < MIN_REPORTS_KEY) throw new HttpError(404, 'not_found', 'There is no such API address.');
  const given = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') || '')?.[1] ?? '';
  if (!(await sameSecret(given, config.reportsKey))) throw new HttpError(401, 'bad_reports_key', 'That key isn’t right.');
  const report = cleanReport(await readJson(request, 32 * 1024));
  if (!report) throw new HttpError(400, 'bad_request', 'That is not a report.');
  const db = await database(config);
  const now = Date.now();
  const id = await addReport(db, report, now);
  waitUntil(pruneReports(db, now).catch((err) => console.error('[api] pruning reports:', err)));
  return json({ id }, { status: 201 });
}
