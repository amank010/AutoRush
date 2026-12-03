import test from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/worker.js';
import { KEEP_DAYS, cleanReport, latestReports, pruneReports } from '../src/db/reports.js';
import { APP_ORIGIN } from '../src/config.js';

const KEY = 'a-reports-key-long-enough';
const ADMIN = 'an-admin-password-that-is-long-enough-123';
const DAY = 86_400_000;

/** A report as the race server sends it (server/app/moderation.py _report_record). */
const REPORT = {
  at: 1_790_000_000_000,
  room: 12,
  public: true,
  phase: 'racing',
  track: 'cyber',
  reason: 'abuse',
  reporter: { name: 'Aman', dev: 'aaaaaaaaaa' },
  reported: { name: 'Rohit', dev: 'bbbbbbbbbb', bot: false, left: false },
  lines: [
    { k: 't', ago: 12, x: 'you *******', said: 'you b3nch0d' },
    { k: 'q', ago: 8, i: 1 },
  ],
  reports: 2,
  action: 'chat off',
};

const send = (api, body = REPORT, key = KEY) => api.call('POST', '/api/reports', { body, headers: key ? { authorization: `Bearer ${key}` } : {} });

test('without a REPORTS_KEY (or a short one) the reports address doesn’t exist', async () => {
  for (const env of [{}, { REPORTS_KEY: 'short' }]) {
    const api = await startApi({ env });
    assert.equal((await send(api, REPORT, 'short')).status, 404);
  }
});

test('a report needs the race server’s key', async () => {
  const api = await startApi({ env: { REPORTS_KEY: KEY } });
  assert.equal((await send(api, REPORT, null)).status, 401);
  assert.equal((await send(api, REPORT, KEY + 'x')).status, 401);
  // (a player's session token is not it either)
  const { token } = await api.signIn();
  assert.equal((await send(api, REPORT, token)).status, 401);
  const ok = await send(api);
  assert.equal(ok.status, 201);
  assert.ok(Number.isInteger(ok.body.id));
});

test('reports show on the admin page, newest first, with what was said', async () => {
  const api = await startApi({ env: { REPORTS_KEY: KEY, ADMIN_TOKEN: ADMIN } });
  await send(api);
  await send(api, { ...REPORT, reason: 'name', reported: { name: 'Bad Name', dev: 'cccccccccc', bot: true, left: true }, lines: [] });
  await api.settle();
  const res = await api.call('GET', '/api/admin/stats', { headers: { authorization: `Bearer ${ADMIN}` } });
  assert.equal(res.status, 200);
  const { week, list } = res.body.reports;
  assert.equal(week, 2);
  assert.deepEqual(
    list.map((r) => [r.reason, r.reportedName, r.bot, r.gone]),
    [
      ['name', 'Bad Name', true, true],
      ['abuse', 'Rohit', false, false],
    ]
  );
  const rohit = list[1];
  assert.equal(rohit.reporterName, 'Aman');
  assert.equal(rohit.public, true);
  assert.equal(rohit.reports, 2);
  assert.equal(rohit.action, 'chat off');
  assert.deepEqual(rohit.lines, REPORT.lines);
});

test('anything that isn’t a report is refused, and every field is cut to size', async () => {
  const api = await startApi({ env: { REPORTS_KEY: KEY } });
  for (const bad of [[], 'x', { reason: 'abuse' }, { reported: { name: '' } }]) assert.equal((await send(api, bad)).status, 400, JSON.stringify(bad));
  assert.equal((await send(api, { ...REPORT, lines: [{ k: 't', x: 'x'.repeat(40_000) }] })).status, 413);
  const clean = cleanReport({
    reason: '<script>',
    reported: { name: 'N'.repeat(100), dev: 'd'.repeat(100) },
    lines: Array.from({ length: 30 }, (_, i) => ({ k: i % 2 ? 'e' : 'html', ago: i, x: 'y'.repeat(500), i: 'nope' })),
    reports: 1e9,
  });
  assert.equal(clean.reason, 'other');
  assert.equal(clean.reportedName.length, 40);
  assert.equal(clean.reportedDev.length, 24);
  assert.equal(clean.lines.length, 10);
  assert.ok(clean.lines.every((l) => (l.k === 't' ? l.x.length === 240 : l.i === 0)));
  assert.equal(clean.reports, 99);
});

test('reports are kept for 90 days', async () => {
  const api = await startApi({ env: { REPORTS_KEY: KEY } });
  await send(api);
  const now = Date.now();
  api.db.sqlite.prepare('UPDATE reports SET created_at = ?').run(now - (KEEP_DAYS + 1) * DAY);
  await send(api); // (a new one comes in: the old one goes)
  await api.settle();
  const { list } = await latestReports(api.db, now);
  assert.equal(list.length, 1);
  assert.equal(await pruneReports(api.db, now + (KEEP_DAYS + 1) * DAY), 1);
});

// ------------------------------------------------------------------ the app (CORS)

test('the Android app may call the game’s addresses from its own address', async () => {
  const api = await startApi();
  const pre = await api.call('OPTIONS', '/api/save', { headers: { origin: APP_ORIGIN, 'access-control-request-method': 'PUT', 'access-control-request-headers': 'authorization, content-type' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), APP_ORIGIN);
  assert.match(pre.headers.get('access-control-allow-methods'), /PUT/);
  assert.match(pre.headers.get('access-control-allow-headers'), /authorization/);
  assert.match(pre.headers.get('vary'), /Origin/);
  for (const path of ['/api/config', '/api/health']) {
    const res = await api.call('GET', path, { headers: { origin: APP_ORIGIN } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), APP_ORIGIN, path);
  }
  // a sign-in from the app, and its errors too, carry the header (or the app can't read them)
  const credential = await api.idToken({ sub: 'g-app' });
  const signIn = await api.call('POST', '/api/auth/google', { body: { credential }, headers: { origin: APP_ORIGIN } });
  assert.equal(signIn.status, 200);
  assert.equal(signIn.headers.get('access-control-allow-origin'), APP_ORIGIN);
  const denied = await api.call('GET', '/api/save', { headers: { origin: APP_ORIGIN } });
  assert.equal(denied.status, 401);
  assert.equal(denied.headers.get('access-control-allow-origin'), APP_ORIGIN);
  assert.equal(denied.headers.get('access-control-expose-headers'), 'retry-after');
});

test('no other site gets CORS, and the admin and race-server addresses never do', async () => {
  const api = await startApi({ env: { ADMIN_TOKEN: ADMIN, REPORTS_KEY: KEY } });
  const other = await api.call('GET', '/api/config', { headers: { origin: 'https://evil.example' } });
  assert.equal(other.status, 200);
  assert.equal(other.headers.get('access-control-allow-origin'), null);
  assert.equal((await api.call('OPTIONS', '/api/save', { headers: { origin: 'https://evil.example' } })).status, 405);
  for (const [method, path] of [['GET', '/api/admin/stats'], ['OPTIONS', '/api/admin/stats'], ['POST', '/api/reports'], ['OPTIONS', '/api/reports']]) {
    const res = await api.call(method, path, { headers: { origin: APP_ORIGIN } });
    assert.equal(res.headers.get('access-control-allow-origin'), null, `${method} ${path}`);
  }
  // (the setting can name other origins, e.g. a test build's)
  const custom = await startApi({ env: { APP_ORIGINS: 'https://one.example, https://two.example/' } });
  assert.equal((await custom.call('GET', '/api/config', { headers: { origin: 'https://two.example' } })).headers.get('access-control-allow-origin'), 'https://two.example');
  assert.equal((await custom.call('GET', '/api/config', { headers: { origin: APP_ORIGIN } })).headers.get('access-control-allow-origin'), null);
});
