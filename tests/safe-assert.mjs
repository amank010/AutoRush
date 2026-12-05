/**
 * Loaded before every unit test (scripts/test.mjs puts it in NODE_OPTIONS, so each
 * test file's own process has it): a failing check on a game object must never
 * print the whole game.
 *
 * node:assert describes both sides of a failed equal / deepEqual in full, 1000
 * levels deep with no limit on arrays, and ignores any short form a class gives
 * itself (customInspect: false). A pickup links to the AIDriver going for it, that
 * to the Track and its typed arrays; a THREE object to the whole scene. On
 * 2026-12-06 one failing check in Lanes.test.js grew to gigabytes and ran the Mac
 * out of memory (macOS's force-quit warning, VS Code shown at 400 GB).
 *
 * The checks here pass and fail exactly as node's do (Object.is, isDeepStrictEqual);
 * only what a failure says is cut down: a few levels, a few items. Plain values
 * (numbers, strings, booleans, null) go to node's own check, its message and diff as ever.
 */
import assert from 'node:assert';
import { inspect, isDeepStrictEqual } from 'node:util';

const SHOWN = { depth: 2, maxArrayLength: 12, maxStringLength: 200, breakLength: 120, compact: 3 };
const LONGEST = 1500; // characters of each side, at most

function short(v) {
  let s;
  try {
    s = inspect(v, SHOWN);
  } catch {
    s = Object.prototype.toString.call(v);
  }
  return s.length > LONGEST ? `${s.slice(0, LONGEST)} …` : s;
}

const isObject = (v) => v !== null && (typeof v === 'object' || typeof v === 'function');

/** obj[name] made safe: pass(a, b) is the check; op names it in the message. */
function guard(obj, name, pass, op) {
  const own = obj[name];
  if (typeof own !== 'function' || own.safe) return;
  const safe = function (actual, expected, message) {
    if (!isObject(actual) && !isObject(expected)) return own.call(obj, actual, expected, message);
    if (pass(actual, expected)) return;
    if (message instanceof Error) throw message;
    const what = `${short(actual)}\n\n${op}\n\n${short(expected)}`;
    throw new assert.AssertionError({
      message: message ? `${message}\n\n${what}` : `Expected values to be ${op}:\n\n${what}`,
      actual: short(actual),
      expected: short(expected),
      operator: op,
      stackStartFn: safe,
    });
  };
  safe.safe = true;
  obj[name] = safe;
}

const same = (a, b) => Object.is(a, b);
const deep = (a, b) => isDeepStrictEqual(a, b);
for (const obj of [assert, assert.strict]) {
  guard(obj, 'strictEqual', same, 'strictEqual');
  guard(obj, 'notStrictEqual', (a, b) => !same(a, b), 'notStrictEqual');
  guard(obj, 'deepStrictEqual', deep, 'deepStrictEqual');
  guard(obj, 'notDeepStrictEqual', (a, b) => !deep(a, b), 'notDeepStrictEqual');
}
// (node:assert/strict: equal and deepEqual are the strict ones)
guard(assert.strict, 'equal', same, 'strictEqual');
guard(assert.strict, 'notEqual', (a, b) => !same(a, b), 'notStrictEqual');
guard(assert.strict, 'deepEqual', deep, 'deepStrictEqual');
guard(assert.strict, 'notDeepEqual', (a, b) => !deep(a, b), 'notDeepStrictEqual');
