/**
 * Players' reports on each other (routes/reports.js): sent on by the race
 * server, each with what the reported player said lately. Kept 90 days
 * (db/reports.js prunes older ones), for the admin page.
 */
export default {
  id: '0003_reports',
  statements: [
    `CREATE TABLE reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at INTEGER NOT NULL,
      reason TEXT NOT NULL,
      reported_name TEXT NOT NULL,
      reported_dev TEXT,
      reported_bot INTEGER NOT NULL DEFAULT 0,
      reported_left INTEGER NOT NULL DEFAULT 0,
      reporter_name TEXT,
      reporter_dev TEXT,
      public_room INTEGER NOT NULL DEFAULT 0,
      room INTEGER,
      track TEXT,
      reports INTEGER NOT NULL DEFAULT 1,
      action TEXT,
      lines TEXT NOT NULL
    )`,
    'CREATE INDEX reports_created ON reports (created_at)',
  ],
};
