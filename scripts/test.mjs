import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

function tests(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? tests(path) : entry.name.endsWith('.test.js') ? [path] : [];
  });
}

// `npm test` runs every suite; `npm test -- src/vehicles/Lanes.test.js` (any
// .test.js paths) runs just those, with the same guards. Other arguments
// (--test-name-pattern=…) go to node as they are.
const args = process.argv.slice(2);
const files = args.filter((a) => a.endsWith('.test.js'));
const flags = args.filter((a) => !a.endsWith('.test.js'));

// Guards for the computer the tests run on (2026-12-06: one failing check printed
// a whole track and ran a 36 GB Mac out of memory):
// - every test file's process gets tests/safe-assert.mjs, which keeps a failure's
//   message to a few lines, and a heap of at most HEAP_MB: a runaway test dies on
//   its own ("heap out of memory") instead of swapping the machine to a halt;
// - at most CONCURRENCY files at once, and no single test longer than TIMEOUT.
const HEAP_MB = 2048;
const CONCURRENCY = 6;
const TIMEOUT = 300_000;
const preload = pathToFileURL(join(import.meta.dirname, '..', 'tests', 'safe-assert.mjs')).href;
const env = { ...process.env, NODE_OPTIONS: [process.env.NODE_OPTIONS, `--max-old-space-size=${HEAP_MB}`, `--import=${preload}`].filter(Boolean).join(' ') };

// Explicit paths work in Windows shells too, and newly added suites are
// included automatically instead of relying on a hand-maintained glob list.
// src/ is the game; api/ is the accounts API (a Cloudflare Worker).
const run = files.length ? files : [...tests('src'), ...tests('api')];
const result = spawnSync(process.execPath, ['--test', `--test-concurrency=${CONCURRENCY}`, `--test-timeout=${TIMEOUT}`, ...flags, ...run], { stdio: 'inherit', env });
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
