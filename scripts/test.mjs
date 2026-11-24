import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

function tests(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? tests(path) : entry.name.endsWith('.test.js') ? [path] : [];
  });
}

// Explicit paths work in Windows shells too, and newly added suites are
// included automatically instead of relying on a hand-maintained glob list.
// src/ is the game; api/ is the accounts API (a Cloudflare Worker).
const result = spawnSync(process.execPath, ['--test', ...process.argv.slice(2), ...tests('src'), ...tests('api')], { stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
