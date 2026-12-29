import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HitFeel } from './HitFeel.js';

/** An auto of one box on its chassis, 9 m off the camera. */
function auto(z = 9) {
  const chassis = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 2), new THREE.MeshBasicMaterial());
  chassis.add(body);
  return { pos: new THREE.Vector3(0, 0, z), hp: 100, hpMax: 100, model: { chassis, detail: { casters: [body] } } };
}
function rig() {
  const log = { stops: [], sweeps: 0, crunches: [], sparks: 0 };
  const g = {
    camera: { position: new THREE.Vector3(0, 2, 0) },
    player: auto(4),
    hitStop: (t, low) => log.stops.push([t, low]),
    combat: { fx: { sweep: () => log.sweeps++ } },
    particles: { hitSparks: () => log.sparks++ },
    audio: { crunch: (...a) => log.crunches.push(a) },
  };
  return { g, log, feel: new HitFeel(g) };
}
const AT = new THREE.Vector3(0, 1, 8), FROM = new THREE.Vector3(0, 1, 4);
const lit = (o) => o.model.chassis.getObjectByName('hit-flash')?.material.opacity || 0;

test('what the player hits blinks white and is squashed, then is just as it was', () => {
  const { feel } = rig(), o = auto();
  feel.hit(o, AT, FROM, { dmg: 20, weapon: 'shotgun' });
  feel.update(1 / 60);
  assert.ok(lit(o) > 0.95, `white at once (${lit(o)})`);
  let low = 1, high = 1;
  for (let i = 0; i < 60; i++) {
    feel.update(1 / 60);
    low = Math.min(low, o.model.chassis.scale.y);
    high = Math.max(high, o.model.chassis.scale.y);
  }
  assert.ok(low < 0.965 && low > 0.9, `down on its springs (${low.toFixed(3)})`);
  assert.ok(high < 1.045, `and hardly past where it was (${high.toFixed(3)})`);
  assert.equal(o.model.chassis.scale.y, 1);
  assert.equal(o.model.chassis.children.length, 1);
  assert.equal(feel.on.size, 0);
});

test('a stream of rounds never strobes: under three full blinks a second, a faint glow in between', () => {
  const { feel, log } = rig(), o = auto();
  let blinks = 0, was = 0;
  for (let i = 0; i < 120; i++) {
    if (i % 6 === 0) feel.hit(o, AT, FROM, { dmg: 1.9, weapon: 'mg' });
    feel.update(1 / 60);
    const w = lit(o);
    if (w > 0.5 && was <= 0.5) blinks++;
    was = w;
  }
  assert.ok(blinks >= 3 && blinks <= 6, `${blinks} blinks in 2 s`);
  assert.equal(log.stops.length, 0); // (nor does the action ever stop for the plain guns)
  assert.equal(log.sweeps, 0);
});

test('a heavy blow slows the action for a tenth of a second, at most every so often; its pellets are one blow', () => {
  const { feel, log } = rig(), o = auto();
  for (let k = 0; k < 8; k++) feel.hit(o, AT, FROM, { dmg: 6, weapon: k ? 'pellet' : 'shotgun' });
  assert.equal(log.stops.length, 1);
  // (a dip of a tenth of a second or so that never comes near stopping: frames with nothing moving were felt as lag)
  assert.ok(log.stops[0][0] >= 0.08 && log.stops[0][0] <= 0.15 && log.stops[0][1] >= 0.6, `${log.stops[0]}`);
  assert.equal(log.sweeps, 1);
  feel.update(0.3);
  feel.hit(o, AT, FROM, { dmg: 50, blast: true });
  assert.equal(log.stops.length, 1);
  assert.equal(log.sweeps, 2);
  feel.update(0.9);
  feel.ram(o, 10, AT);
  assert.equal(log.stops.length, 2);
});

test('a brush is no blow; a hard ram squashes both', () => {
  const { g, feel, log } = rig(), o = auto();
  feel.ram(o, 3, AT);
  assert.equal(feel.on.size + log.sweeps, 0);
  feel.ram(o, 11, AT);
  feel.update(1 / 60);
  feel.update(1 / 60);
  assert.ok(o.model.chassis.scale.y < 0.99 && g.player.model.chassis.scale.y < 1);
  assert.ok(lit(o) > 0.5 && lit(g.player) === 0);
});

test('hits in a row are counted, and what they took adds up, till there is a pause', () => {
  const { feel } = rig(), o = auto();
  for (let i = 1; i <= 5; i++) {
    feel.hit(o, AT, FROM, { dmg: 2 });
    assert.equal(feel.count(), i);
    feel.update(0.1);
  }
  assert.equal(o.tally.n, 10);
  feel.update(1.5);
  feel.hit(o, AT, FROM, { dmg: 3 });
  assert.equal(feel.count(), 1);
  assert.equal(o.tally.n, 3);
});

test('right at the lens nothing blinks (it would fill the screen), and one without a body is no trouble', () => {
  const { feel } = rig(), o = auto(1);
  feel.hit(o, AT, FROM, { dmg: 20, weapon: 'shotgun' });
  feel.update(1 / 60);
  assert.equal(lit(o), 0);
  const bare = { pos: new THREE.Vector3(), hp: 10 };
  feel.hit(bare, AT, FROM, { dmg: 5 });
  feel.kill(bare);
  feel.update(1 / 60);
});
