import '../../tests/no-glob.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { Stand } = await import('./bangkokShapes.js');

test('a pipe keeps its thickness, and does not twist, round a bend from upright to level', () => {
  const B = { pos: [], nor: [], uv: [], col: [], idx: [], note() {}, get count() { return this.pos.length / 3; } };
  const S = new Stand(10, -4, 0.6, 0.8, 1, () => B), path = [[0, 0, 0]];
  for (let k = 0; k <= 6; k++) path.push([1 - Math.cos((k * Math.PI) / 12), 5 + Math.sin((k * Math.PI) / 12), 0]);
  path.push([6, 6, 0], [6, 6, 3]);
  S.tube('plain', path, 0.1, undefined, 8);
  const P = (i) => B.pos.slice(i * 3, i * 3 + 3), seen = [];
  // every side is a strip of quads from one ring to the next: its two long edges stay a side's width apart
  const side = 2 * 0.1 * Math.sin(Math.PI / 8);
  for (let t = 0; t + 5 < B.idx.length; t += 6) {
    const V = [...new Set(B.idx.slice(t, t + 6))].map(P);
    const w = [];
    for (let a = 0; a < V.length; a++) for (let b = a + 1; b < V.length; b++) w.push(Math.hypot(...V[a].map((v, k) => v - V[b][k])));
    seen.push(Math.min(...w));
  }
  assert.ok(seen.length > 40, `${seen.length} faces`);
  for (const w of seen) assert.ok(w > side * 0.5 && w < side * 2.2, `a face ${w.toFixed(3)} m across, ${side.toFixed(3)} meant`);
});
