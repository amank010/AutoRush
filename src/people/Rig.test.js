import test from 'node:test';
import assert from 'node:assert/strict';
import { Rig, J, JOINT_COUNT } from './Rig.js';
import { CLIPS, CLIP_NAMES, CLIP_FRAMES, walkStep } from './clips.js';

// a person standing in a T, measured roughly (the same joints the real bodies have)
const JOINTS = [
  [0, 0.95, 0], [0, 1.05, 0], [0, 1.18, 0], [0, 1.32, 0], [0, 1.48, 0], [0, 1.58, 0.01],
  [0.07, 1.42, 0], [0.17, 1.42, 0], [0.45, 1.42, 0], [0.7, 1.42, 0],
  [-0.07, 1.42, 0], [-0.17, 1.42, 0], [-0.45, 1.42, 0], [-0.7, 1.42, 0],
  [0.09, 0.9, 0], [0.09, 0.5, 0.01], [0.09, 0.08, 0], [0.09, 0.02, 0.15],
  [-0.09, 0.9, 0], [-0.09, 0.5, 0.01], [-0.09, 0.08, 0], [-0.09, 0.02, 0.15],
];
const PARENTS = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20];
const rig = () => new Rig(JOINTS, PARENTS);
const close = (a, b, eps, msg) => assert.ok(Math.abs(a - b) < eps, `${msg || ''} ${a} vs ${b}`);

test('a pose: a hand reaches where it is told, the bones keep their lengths, the feet stay planted', () => {
  const r = rig();
  const target = [0.3, 1.1, 0.35];
  r.solve({ armL: { hand: target, pole: [1, -1, 0] } });
  const h = r.P[J.L_HAND];
  close(h.x, target[0], 0.002, 'x');
  close(h.y, target[1], 0.002, 'y');
  close(h.z, target[2], 0.002, 'z');
  close(r.P[J.L_ARM].distanceTo(r.P[J.L_FORE]), r.armLen[0], 1e-4, 'upper arm');
  close(r.P[J.L_FORE].distanceTo(r.P[J.L_HAND]), r.armLen[1], 1e-4, 'forearm');
  // (the elbow goes the way it was told)
  assert.ok(r.P[J.L_FORE].x > (r.P[J.L_ARM].x + h.x) / 2, 'elbow out');
  close(r.P[J.L_FOOT].y, JOINTS[J.L_FOOT][1], 1e-3, 'foot stays on the ground');
});

test('out of reach, an arm goes straight towards it and stops, it never tears off', () => {
  const r = rig();
  r.solve({ armR: { hand: [-3, 1.42, 0], pole: [0, -1, 0] } });
  close(r.P[J.R_ARM].distanceTo(r.P[J.R_FORE]), r.armLen[0], 1e-4);
  close(r.P[J.R_FORE].distanceTo(r.P[J.R_HAND]), r.armLen[1], 1e-4);
  assert.ok(r.P[J.R_HAND].x < -0.6);
});

test('skin matrices carry each joint from where it rests to where it was posed', () => {
  const r = rig();
  r.solve({ hip: [0.1, 0.8, 0.05], spine: [0.3, 0, 0], armL: { hand: [0.2, 1.0, 0.3] }, legR: { foot: [-0.15, 0.1, 0.3], pole: [0, 0.4, 1] } });
  const m = r.matrices();
  assert.equal(m.length, JOINT_COUNT * 12);
  for (let j = 0; j < JOINT_COUNT; j++) {
    const k = j * 12;
    const [x, y, z] = JOINTS[j];
    close(m[k] * x + m[k + 1] * y + m[k + 2] * z + m[k + 3], r.P[j].x, 1e-3, `joint ${j} x`);
    close(m[k + 4] * x + m[k + 5] * y + m[k + 6] * z + m[k + 7], r.P[j].y, 1e-3, `joint ${j} y`);
    close(m[k + 8] * x + m[k + 9] * y + m[k + 10] * z + m[k + 11], r.P[j].z, 1e-3, `joint ${j} z`);
  }
});

test('every clip is a sound pose all the way round, and loops without a jump', () => {
  const r = rig();
  for (const name of CLIP_NAMES) {
    for (let t = 0; t < 1; t += 1 / 12) {
      const m = r.solve(CLIPS[name].pose(r, t)).matrices();
      assert.ok(m.every(Number.isFinite), `${name} at ${t}`);
    }
    const a = r.solve(CLIPS[name].pose(r, 0)).matrices().slice();
    const b = r.solve(CLIPS[name].pose(r, 0.9999)).matrices();
    for (let i = 0; i < a.length; i++) close(a[i], b[i], 0.02, `${name} loops`);
  }
});

test('a walker swings each arm from the shoulder with the other leg, elbows all but straight, and no foot slides', () => {
  const r = rig();
  const { L_ARM, L_FORE, L_HAND, R_HAND, L_FOOT, R_FOOT, L_UP, L_LEG, L_TOE } = J;
  const at = (t) => {
    r.solve(CLIPS.walk.pose(r, t));
    return r.P.map((p) => p.clone());
  };
  const bend = (a, b, c) => Math.PI - a.clone().sub(b).angleTo(c.clone().sub(b));
  const ys = [], elbows = [], knees = [];
  for (let k = 0; k < 48; k++) {
    const P = at(k / 48);
    ys.push(P[L_HAND].y);
    elbows.push(bend(P[L_ARM], P[L_FORE], P[L_HAND]));
    knees.push(bend(P[L_UP], P[L_LEG], P[L_FOOT]));
    // (hands by the thighs, not held out from the body; feet never through the ground)
    assert.ok(P[L_HAND].x > 0.12 && P[L_HAND].x < 0.3, `hand ${P[L_HAND].x} out at ${k}`);
    assert.ok(P[L_TOE].y > JOINTS[L_TOE][1] - 0.012 && P[L_FOOT].y > JOINTS[L_FOOT][1] - 0.002, `foot under the ground at ${k}`);
  }
  assert.ok(Math.max(...elbows) < 0.6, `elbows fold to ${Math.max(...elbows)} rad`);
  assert.ok(Math.max(...ys) - Math.min(...ys) < 0.09, `the hands go up and down by ${Math.max(...ys) - Math.min(...ys)}`);
  assert.ok(Math.max(...knees) > 0.8 && Math.min(...knees) < 0.35, 'the knee bends to swing through, and is all but straight to stand');
  // the left foot ahead: the right hand ahead too, and the other way half a loop on
  const a = at(0.02), b = at(0.52);
  assert.ok(a[L_FOOT].z > a[R_FOOT].z + 0.3 && a[R_HAND].z > a[L_HAND].z + 0.25, 'left foot, right hand');
  assert.ok(b[R_FOOT].z > b[L_FOOT].z + 0.3 && b[L_HAND].z > b[R_HAND].z + 0.25, 'right foot, left hand');
  // and flat on the ground, a foot goes back exactly as fast as the walker goes on, frame by frame of the texture
  for (let f = 1; f < 4; f++) close(at(f / CLIP_FRAMES)[L_FOOT].z - at((f + 1) / CLIP_FRAMES)[L_FOOT].z, walkStep(r) / CLIP_FRAMES, 0.004, `foot slides at frame ${f}`);
});
