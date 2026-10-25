import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../server/', import.meta.url));
const python = process.env.AUTORUSH_PYTHON || resolve(dir, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
const testing = process.argv.includes('--test');
const child = spawn(python, testing ? ['-m', 'pytest'] : ['-m', 'uvicorn', 'app.main:app', '--reload', '--port', '8000'], { cwd: dir, stdio: 'inherit' });
child.on('error', err => {
  console.error(`${err.message}\nCreate server/.venv and install server/requirements-dev.txt; see server/README.md.`);
  process.exitCode = 1;
});
child.on('exit', code => { process.exitCode = code ?? 1; });
