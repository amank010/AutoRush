import { defineConfig, devices } from '@playwright/test';

const python = process.env.TEST_PYTHON || (process.platform === 'win32' ? 'server/.venv/Scripts/python.exe' : 'server/.venv/bin/python');

export default defineConfig({
  testDir: './tests/browser',
  timeout: 180_000,
  expect: { timeout: 15_000 },
  workers: 1, // each scene builds a whole 3D city; avoid GPU/memory contention
  fullyParallel: false,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:4175',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'npx vite build --outDir dist-test && npx vite preview --outDir dist-test --host 127.0.0.1 --port 4175 --strictPort',
      url: 'http://127.0.0.1:4175',
      // tests drive window.__game; /api goes to the test accounts API below
      env: { VITE_MP_URL: 'ws://127.0.0.1:8765/ws', VITE_DEBUG: '1', AUTORUSH_API: 'http://127.0.0.1:8788' },
      reuseExistingServer: false,
    },
    {
      command: `${python} -m uvicorn app.main:app --app-dir server --host 127.0.0.1 --port 8765`,
      url: 'http://127.0.0.1:8765/health',
      // (ADMIN_TOKEN: tests read the operator's view, e.g. players' reports: moderation.spec.js)
      // (PRIZE_KEY: the same as the test API's, scripts/api.mjs: Dr. D's auto online, prizes.spec.js)
      env: { PROXY_HOPS: '0', ADMIN_TOKEN: 'browser-tests-admin-token', PRIZE_KEY: 'browser-tests-prize-key-0123456789' },
      reuseExistingServer: false,
    },
    {
      // the accounts API (api/) in Cloudflare's local runtime: a fresh database,
      // and a key that stands in for Google's (tests/browser/account.spec.js)
      command: 'node scripts/api.mjs --test --port 8788',
      url: 'http://127.0.0.1:8788/api/health',
      reuseExistingServer: false,
    },
  ],
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
    { name: 'tablet', use: { ...devices['iPad (gen 7)'], defaultBrowserType: 'webkit' } },
  ],
});
