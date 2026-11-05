import test from 'node:test';
import assert from 'node:assert/strict';
import { ChaseCamera } from './ChaseCamera.js';

const onScreen = (w, h) => {
  const c = new ChaseCamera({});
  c.setScreen(w, h);
  return c;
};
// how big a metre comes out, one metre from the lens
const pxPerMetre = (w, h, fov) => {
  const c = onScreen(w, h);
  return h / (2 * Math.tan((c.screenFov(fov) * Math.PI) / 360));
};

test('a laptop keeps its framing', () => {
  const c = onScreen(1280, 720);
  assert.equal(c.pull, 1);
  assert.equal(c.tilt, 0);
  assert.ok(Math.abs(c.screenFov(62) - 62) < 1e-9);
});

test('tablets are not phones: same distance, and no zoom either way up beyond what the aspect asks', () => {
  assert.equal(onScreen(820, 1180).pull, 1);
  assert.equal(onScreen(1180, 820).pull, 1);
  assert.ok(Math.abs(onScreen(1180, 820).screenFov(62) - 62) < 1e-9);
});

test('a portrait phone opens up, but not so far that the auto shrinks: it still has the kick of speed and nitro', () => {
  const c = onScreen(360, 800);
  assert.ok(c.pull < 1);
  const rest = c.screenFov(62);
  const fast = c.screenFov(68);
  const boost = c.screenFov(76);
  assert.ok(rest > 62 && rest < fast && fast < boost);
  assert.ok(boost < 96, `${boost} past where it warps`);
  assert.ok(c.tilt > 0, 'aimed lower, to lift the auto clear of the thumb buttons');
  // the same on a tall phone and a short one: the cap decides, not the shape
  assert.ok(Math.abs(onScreen(412, 915).screenFov(62) - rest) < 1e-9);
});

test('a landscape phone zooms in a little, and shows the auto bigger than it would at a laptop framing', () => {
  const c = onScreen(844, 390);
  assert.ok(c.pull < 1);
  assert.equal(c.tilt, 0);
  assert.ok(c.screenFov(62) < 62);
  assert.ok(pxPerMetre(844, 390, 62) > 390 / (2 * Math.tan((62 * Math.PI) / 360)));
});

test('every phone shape, either way up, gets a field of view that makes sense', () => {
  for (const [w, h] of [[320, 568], [360, 640], [390, 844], [430, 932], [568, 320], [640, 360], [844, 390], [932, 430]]) {
    const c = onScreen(w, h);
    const f = c.screenFov(62);
    assert.ok(Number.isFinite(f) && f > 40 && f < 90, `${w}x${h}: ${f}`);
  }
});
