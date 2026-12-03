/**
 * Players' reports (table `reports`, migration 0003): one row each, as the
 * race server sent it (server/app/moderation.py), the reported player's
 * latest lines kept as JSON. Nothing in a report is trusted to be well
 * formed: every field is checked and cut to size here.
 */

const DAY = 86_400_000;
/** How long a report is kept (the privacy page says 90 days). */
export const KEEP_DAYS = 90;
export const REASONS = ['abuse', 'sexual', 'spam', 'name', 'other'];
const MAX_LINES = 10;

const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');
const int = (value) => (Number.isSafeInteger(value) ? value : null);

/** A report as the race server sent it, cleaned up for the table (null if it isn't one). */
export function cleanReport(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const reported = body.reported && typeof body.reported === 'object' ? body.reported : null;
  const reporter = body.reporter && typeof body.reporter === 'object' ? body.reporter : {};
  if (!reported || typeof reported.name !== 'string' || !reported.name) return null;
  const lines = (Array.isArray(body.lines) ? body.lines : []).slice(-MAX_LINES).flatMap((line) => {
    if (!line || typeof line !== 'object') return [];
    const out = { k: line.k === 't' || line.k === 'q' || line.k === 'e' ? line.k : 't', ago: int(line.ago) ?? 0 };
    if (out.k === 't') {
      out.x = text(line.x, 240);
      if (typeof line.said === 'string' && line.said !== line.x) out.said = text(line.said, 240);
    } else out.i = int(line.i) ?? 0;
    return [out];
  });
  return {
    reason: REASONS.includes(body.reason) ? body.reason : 'other',
    reportedName: text(reported.name, 40),
    reportedDev: text(reported.dev, 24),
    reportedBot: reported.bot === true ? 1 : 0,
    reportedLeft: reported.left === true ? 1 : 0,
    reporterName: text(reporter.name, 40),
    reporterDev: text(reporter.dev, 24),
    publicRoom: body.public === true ? 1 : 0,
    room: int(body.room),
    track: text(body.track, 24),
    reports: Math.max(1, Math.min(99, int(body.reports) ?? 1)),
    action: text(body.action, 120),
    lines,
  };
}

/** Keep one (cleaned by cleanReport). Returns its id. */
export async function addReport(db, r, now = Date.now()) {
  const row = await db
    .prepare(
      `INSERT INTO reports (created_at, reason, reported_name, reported_dev, reported_bot, reported_left, reporter_name, reporter_dev, public_room, room, track, reports, action, lines)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14) RETURNING id`
    )
    .bind(now, r.reason, r.reportedName, r.reportedDev, r.reportedBot, r.reportedLeft, r.reporterName, r.reporterDev, r.publicRoom, r.room, r.track, r.reports, r.action, JSON.stringify(r.lines))
    .first();
  return row?.id ?? null;
}

/** Forget reports older than KEEP_DAYS. Returns how many went. */
export async function pruneReports(db, now = Date.now()) {
  const res = await db.prepare('DELETE FROM reports WHERE created_at < ?1').bind(now - KEEP_DAYS * DAY).run();
  return res.meta?.changes ?? 0;
}

/** The newest reports for the admin page, and how many came in the last 7 days. */
export async function latestReports(db, now = Date.now(), limit = 100) {
  const [rows, week] = await db.batch([
    db
      .prepare(
        `SELECT id, created_at AS at, reason, reported_name AS reportedName, reported_dev AS reportedDev, reported_bot AS bot, reported_left AS gone,
                reporter_name AS reporterName, reporter_dev AS reporterDev, public_room AS public, room, track, reports, action, lines
         FROM reports ORDER BY created_at DESC, id DESC LIMIT ?1`
      )
      .bind(limit),
    db.prepare('SELECT COUNT(*) AS n FROM reports WHERE created_at >= ?1').bind(now - 7 * DAY),
  ]);
  return {
    week: week.results[0]?.n ?? 0,
    list: rows.results.map((row) => ({ ...row, bot: !!row.bot, gone: !!row.gone, public: !!row.public, lines: parseLines(row.lines) })),
  };
}

function parseLines(json) {
  try {
    const lines = JSON.parse(json);
    return Array.isArray(lines) ? lines : [];
  } catch {
    return [];
  }
}
