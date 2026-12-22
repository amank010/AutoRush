/**
 * The accounts API (api/, a Cloudflare Worker) on this machine, through
 * `wrangler dev`. The game's dev server (npm run dev) sends /api to it.
 *
 *   npm run api                  http://127.0.0.1:8787, keeping its database
 *                                in .wrangler/api-state between runs
 *   node scripts/api.mjs --test  for the browser tests: port 8788, a fresh
 *                                database each run, and a signing key that
 *                                stands in for Google's (written to
 *                                .wrangler/api-test/google-test-key.json for
 *                                the tests to sign their tokens with)
 *
 *   ECONOMY=on (shadow, off)     either way, with wallets kept, and crews with
 *                                them. Not given: npm run api does as the live
 *                                site does (wrangler.jsonc), --test has none.
 *                                API_TEST_NOW=real with --test: the real
 *                                clock, not one fixed in Doomsday
 *
 * The compatibility date and GOOGLE_CLIENT_ID come from the live config
 * (wrangler.jsonc). SESSION_SECRET comes from api/.dev.vars, which this
 * makes (with a random secret) the first time.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTestKeys, TEST_CLIENT_ID } from '../api/test/helpers/google.js';
import { PRIZES } from '../src/progress/prizes.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const testing = process.argv.includes('--test');
const port = Number(process.argv[process.argv.indexOf('--port') + 1]) || (testing ? 8788 : 8787);
const live = parseJsonc(readFileSync(join(root, 'wrangler.jsonc'), 'utf8'));
const state = join(root, '.wrangler', testing ? 'api-test' : 'api-state');

const args = ['dev', '--config', join(root, 'api/wrangler.local.jsonc'), '--ip', '127.0.0.1', '--port', String(port), '--persist-to', state, '--compatibility-date', live.compatibility_date, '--show-interactive-dev-session=false'];
if (testing) {
  rmSync(state, { recursive: true, force: true });
  mkdirSync(state, { recursive: true });
  const keys = await createTestKeys();
  const adminToken = randomBytes(24).toString('hex');
  writeFileSync(join(state, 'google-test-key.json'), JSON.stringify({ clientId: TEST_CLIENT_ID, privateJwk: keys.privateJwk, adminToken }));
  // (PRIZE_KEY: the test race server's too, playwright.config.js; TEST_NOW: an hour into Doomsday,
  // so a test's win is recorded whatever today's date: tests/browser/prizes.spec.js)
  const vars = { GOOGLE_CLIENT_ID: TEST_CLIENT_ID, SESSION_SECRET: randomBytes(32).toString('hex'), TEST_JWKS: keys.jwks, ADMIN_TOKEN: adminToken, PRIZE_KEY: 'browser-tests-prize-key-0123456789', TEST_NOW: String(PRIZES[0].from + 3600_000) };
  // (API_TEST_NOW=real: the real clock, as a race's day needs to be the browser's when the API keeps the coins)
  if (process.env.API_TEST_NOW === 'real') delete vars.TEST_NOW;
  for (const [name, value] of Object.entries(vars)) args.push('--var', `${name}:${value}`);
} else {
  const devVars = join(root, 'api/.dev.vars');
  if (!existsSync(devVars)) {
    writeFileSync(devVars, `# Local secrets for npm run api (never committed)\nSESSION_SECRET=${randomBytes(32).toString('hex')}\n`);
    console.log('Made api/.dev.vars with a random SESSION_SECRET.');
  }
  if (!/^PRIZE_KEY=/m.test(readFileSync(devVars, 'utf8'))) {
    writeFileSync(devVars, `${readFileSync(devVars, 'utf8').replace(/\n?$/, '\n')}PRIZE_KEY=${randomBytes(24).toString('hex')}\n`);
    console.log('Added a random PRIZE_KEY to api/.dev.vars (event autos; a local race server needs the same one to seat them).');
  }
  if (!/^ADMIN_TOKEN=/m.test(readFileSync(devVars, 'utf8'))) {
    writeFileSync(devVars, `${readFileSync(devVars, 'utf8').replace(/\n?$/, '\n')}ADMIN_TOKEN=${randomBytes(24).toString('hex')}\n`);
    console.log('Added a random ADMIN_TOKEN to api/.dev.vars (the local admin page’s password).');
  }
  console.log(`Admin page: http://127.0.0.1:${port}/api/admin (password: ADMIN_TOKEN in api/.dev.vars)`);
  if (live.vars?.GOOGLE_CLIENT_ID) args.push('--var', `GOOGLE_CLIENT_ID:${live.vars.GOOGLE_CLIENT_ID}`);
  else console.log('GOOGLE_CLIENT_ID is empty in wrangler.jsonc: the API runs, but sign-in stays off (api/README.md).');
}

// ECONOMY=shadow|on: wallets kept by this API (api/README.md, "Wallets"), and the menu's Crew with
// them; not given, it is the live site's own (the tests: off unless they ask)
const economy = process.env.ECONOMY || (testing ? '' : live.vars?.ECONOMY || '');
if (economy) args.push('--var', `ECONOMY:${economy}`);
if (!testing) console.log(`Wallets and crews: ${economy && economy !== 'off' ? economy : 'off'}.`);

const wrangler = join(root, 'node_modules/wrangler/bin/wrangler.js');
const child = spawn(process.execPath, [wrangler, ...args], { cwd: join(root, 'api'), stdio: 'inherit' });
child.on('error', (err) => {
  console.error(`${err.message}\nRun npm install first (wrangler is a dev dependency).`);
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));

/** JSON with // and /* comments (wrangler.jsonc), comments taken out; strings left alone. */
function parseJsonc(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      const end = stringEnd(text, i);
      out += text.slice(i, end);
      i = end - 1;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2) + 1;
    } else {
      out += c;
    }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

function stringEnd(text, start) {
  for (let i = start + 1; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '"') return i + 1;
  }
  return text.length;
}
