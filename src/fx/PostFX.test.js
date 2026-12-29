import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const glsl = readFileSync(new URL('./PostFX.js', import.meta.url), 'utf8');

test('shade in a crease never goes past black, however much of it a look asks for', () => {
  // the shader's own two lines, run here: at 1.35 (looks.js) they used to turn the deepest creases inside out
  const lines = /float shade = [^\n]+\n\s*if \(shade < [^\n]+/.exec(glsl)?.[0];
  assert.ok(lines, 'the lines that shade a crease are still in the lens pass');
  const shade = new Function('aoAmount', 'ao', `const { exp } = Math; ${lines.replace('float', 'let')} return shade;`);
  for (const amount of [0, 0.75, 1, 1.35, 2]) {
    assert.equal(shade(amount, 1), 1, 'an open wall is not shaded');
    let last = 1;
    for (let ao = 1; ao >= 0; ao -= 0.01) {
      const s = shade(amount, ao);
      assert.ok(s >= 0.12 && s <= last + 1e-9, `${amount} of it where ${ao.toFixed(2)} of the light gets in: ${s.toFixed(3)}, after ${last.toFixed(3)}`);
      assert.ok(last - s < 0.03, `no step in it at ${ao.toFixed(2)}`);
      last = s;
    }
  }
});
