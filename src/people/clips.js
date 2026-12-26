import { J } from './Rig.js';

const TAU = Math.PI * 2;
const sin = Math.sin;
const cos = Math.cos;

/**
 * What people do, as poses over one loop of time t (0..1). Each returns a pose
 * for Rig.solve, measured off the body it is given so that it suits a tall man
 * and a short woman alike. Everything loops: first frame = last.
 */

// a small shift of weight from foot to foot, and breathing
const stand = (rig, t, amt = 1) => {
  const R = rig.rest[J.HIPS];
  const sway = sin(t * TAU);
  return {
    hip: [R.x + sway * 0.014 * amt, R.y - 0.004 + Math.abs(sway) * 0.004, R.z],
    hipRot: [0, 0, -sway * 0.018 * amt],
    spine: [0.02 + sin(t * TAU * 2) * 0.008, sway * 0.03 * amt, sway * 0.02 * amt],
    neck: [0.02, sin(t * TAU + 1) * 0.14 * amt, 0],
  };
};
const shoulderY = (rig) => rig.shoulderY;

/** What a walker covers in one loop of the walk (m), and how high a street stall's stool is. */
export const WALK_STEP = 1;
export const STOOL_Y = 0.44;

/** Clip name -> { frames over a loop, cycles a second, pose(rig, t) }. */
export const CLIPS = {
  idle: { speed: 0.22, pose: (rig, t) => stand(rig, t) },
  // shifting from foot to foot, arms folded
  folded: {
    speed: 0.18,
    pose(rig, t) {
      const y = shoulderY(rig) - 0.2;
      return { ...stand(rig, t, 0.6), armL: { hand: [-0.12, y, 0.19], pole: [1, -0.6, 0.1] }, armR: { hand: [0.12, y - 0.03, 0.2], pole: [-1, -0.6, 0.1] } };
    },
  },
  // a fist punched at the sky, again and again
  cheer: {
    speed: 1.05,
    pose(rig, t) {
      const pump = 0.5 + 0.5 * sin(t * TAU);
      const R = rig.rest[J.HIPS];
      const y = shoulderY(rig);
      const bounce = (1 - pump) * 0.022;
      return {
        hip: [R.x, R.y - 0.012 - bounce, R.z],
        spine: [-0.02, -0.05, -0.05],
        neck: [-0.1, 0.05, 0],
        armR: { hand: [-0.2, y + 0.3 + pump * 0.3, 0.06 + pump * 0.05], pole: [-1, -0.3, -0.25] },
      };
    },
  },
  // both arms up
  shout: {
    speed: 0.8,
    pose(rig, t) {
      const pump = 0.5 + 0.5 * sin(t * TAU);
      const R = rig.rest[J.HIPS];
      const y = shoulderY(rig);
      return {
        hip: [R.x, R.y - 0.012 - (1 - pump) * 0.018, R.z],
        spine: [-0.04, 0, 0],
        neck: [-0.14, 0, 0],
        armR: { hand: [-0.26, y + 0.28 + pump * 0.26, 0.08], pole: [-1, -0.2, -0.3] },
        armL: { hand: [0.26, y + 0.28 + (1 - pump) * 0.26, 0.08], pole: [1, -0.2, -0.3] },
      };
    },
  },
  clap: {
    speed: 0.62,
    pose(rig, t) {
      const y = shoulderY(rig) - 0.26;
      const gap = 0.022 + Math.abs(sin(t * TAU * 2)) * 0.1;
      return {
        ...stand(rig, t, 0.4),
        armL: { hand: [gap, y, 0.31], pole: [1, -0.8, -0.2] },
        armR: { hand: [-gap, y, 0.31], pole: [-1, -0.8, -0.2] },
      };
    },
  },
  wave: {
    speed: 0.75,
    pose(rig, t) {
      const y = shoulderY(rig);
      const sw = sin(t * TAU);
      return {
        ...stand(rig, t, 0.5),
        neck: [-0.04, 0, 0],
        armR: { up: [-0.72, 0.5, 0.2], fore: [-0.2 + sw * 0.55, 1, 0.12] },
        spine: [0, -0.04, -0.05],
      };
      void y;
    },
  },
  talk: {
    speed: 0.4,
    pose(rig, t) {
      const y = shoulderY(rig) - 0.2;
      const a = sin(t * TAU);
      const b = sin(t * TAU * 2 + 0.7);
      return {
        ...stand(rig, t, 0.6),
        neck: [0.03, a * 0.3, b * 0.05],
        armR: { hand: [-0.26 - a * 0.05, y + b * 0.05, 0.26 + a * 0.05], pole: [-1, -1, -0.4] },
      };
    },
  },
  // one hand up on a placard's stick or a flag's pole (it stands at x 0.27, see delhi.js)
  hold: {
    speed: 0.2,
    pose(rig, t) {
      return { ...stand(rig, t, 0.45), armL: { hand: [0.27, 1.8, 0.02], pole: [1, -0.5, -0.5] } };
    },
  },
  // sitting cross-legged on the ground
  sit: {
    speed: 0.17,
    pose(rig, t) {
      const y = 0.17;
      const sway = sin(t * TAU);
      const R = rig.rest;
      const w = Math.abs(R[J.L_UP].x);
      return {
        hip: [R[J.HIPS].x, y, R[J.HIPS].z - 0.04],
        spine: [0.06, sway * 0.03, sway * 0.018],
        neck: [0, sin(t * TAU + 0.8) * 0.16, 0],
        legL: { foot: [-w - 0.04, 0.075, 0.27], pole: [1, 0.5, 0.2], turn: [0, -1.25, 0.5] },
        legR: { foot: [w + 0.06, 0.075, 0.18], pole: [-1, 0.5, 0.2], turn: [0, 1.25, -0.5] },
        armL: { hand: [w + 0.14, 0.28, 0.27], pole: [0.7, -0.7, -0.2] },
        armR: { hand: [-w - 0.14, 0.28, 0.27], pole: [-0.7, -0.7, -0.2] },
      };
    },
  },
  // a constable on duty: feet apart, hands behind the back
  atEase: {
    speed: 0.14,
    pose(rig, t) {
      const R = rig.rest;
      const S = stand(rig, t, 0.35);
      const y = R[J.HIPS].y - 0.02;
      return {
        ...S,
        spine: [-0.02, S.spine[1], S.spine[2]],
        armL: { hand: [0.05, y, -0.2], pole: [1, -0.2, -0.3] },
        armR: { hand: [-0.05, y, -0.21], pole: [-1, -0.2, -0.3] },
        legL: { foot: [R[J.L_FOOT].x + 0.05, R[J.L_FOOT].y, R[J.L_FOOT].z] },
        legR: { foot: [R[J.R_FOOT].x - 0.05, R[J.R_FOOT].y, R[J.R_FOOT].z] },
      };
    },
  },
  // waiting about on the phone
  phone: {
    speed: 0.16,
    pose(rig, t) {
      const R = rig.rest[J.HEAD];
      return { ...stand(rig, t, 0.5), neck: [0.05, 0.1, -0.06], armR: { hand: [-0.1, R.y + 0.02, R.z + 0.04], pole: [-1, -0.5, -0.3] } };
    },
  },
  // Eating from a plate: one hand holds it, the other goes back and forth (the panipuri cart)
  eat: {
    speed: 0.4,
    pose(rig, t) {
      const y = shoulderY(rig) - 0.28;
      const R = rig.rest[J.HEAD];
      const up = Math.max(0, sin(t * TAU));
      return {
        ...stand(rig, t, 0.3),
        neck: [0.18 - up * 0.1, 0, 0],
        armL: { hand: [0.06, y, 0.3], pole: [1, -0.8, -0.2] },
        armR: { hand: [-0.04 - (1 - up) * 0.02, y + up * (R.y - 0.05 - y), 0.3 - up * 0.13 + (R.z - R.z)], pole: [-1, -0.6, -0.3] },
      };
    },
  },
  // Along the footpath, two steps to a loop, WALK_STEP metres of ground: the crowd's shader moves
  // whoever walks at that pace (material.js), so that a foot on the ground stays where it is
  walk: {
    speed: 1.12,
    pose(rig, t) {
      const R = rig.rest, A = WALK_STEP * 0.3, D = 0.6;
      const step = (k) => {
        const q = (t + k) % 1;
        // (down on the heel, its toes still up, flat, then up off the toes)
        if (q < D) return [A - (2 * A * q) / D, 0, q < 0.12 ? (q - 0.12) * 2.42 : q > 0.42 ? (q - 0.42) * 3.6 : 0];
        const u = (q - D) / (1 - D);
        return [-A + 2 * A * (u * u * (3 - 2 * u)), 0.085 * sin(u * Math.PI), 0.65 * (1 - u) - 0.29 * u];
      };
      const [zl, yl, tl] = step(0), [zr, yr, tr] = step(0.5);
      const bob = 0.012 * cos(t * TAU * 2);
      const sw = sin((t + 0.08) * TAU), hy = R[J.HIPS].y - 0.03;
      const L = R[J.L_FOOT], Q = R[J.R_FOOT];
      return {
        hip: [R[J.HIPS].x + 0.012 * sin(t * TAU), R[J.HIPS].y - 0.028 + bob, R[J.HIPS].z],
        hipRot: [0, -0.07 * sw, 0],
        spine: [0.05, 0.12 * sw, 0],
        neck: [-0.02, -0.05 * sw, 0],
        legL: { foot: [L.x * 0.62, L.y + yl, L.z + zl], pole: [0.1, 0, 1], turn: [tl * 0.6, 0, 0] },
        legR: { foot: [Q.x * 0.62, Q.y + yr, Q.z + zr], pole: [-0.1, 0, 1], turn: [tr * 0.6, 0, 0] },
        armL: { hand: [0.25, hy + 0.06 + Math.abs(sw) * 0.03, 0.05 - 0.21 * sw], pole: [0.7, -0.2, -1] },
        armR: { hand: [-0.25, hy + 0.06 + Math.abs(sw) * 0.03, 0.05 + 0.21 * sw], pole: [-0.7, -0.2, -1] },
      };
    },
  },
  // At a street stall's table on a low stool (its seat at STOOL_Y), a bowl in front: up to the mouth and down again
  stool: {
    speed: 0.32,
    pose(rig, t) {
      const R = rig.rest, w = Math.abs(R[J.L_UP].x), H = R[J.HEAD];
      const up = Math.max(0, sin(t * TAU)) ** 1.4;
      const hip = STOOL_Y + 0.115, dy = hip - R[J.HIPS].y;
      return {
        hip: [R[J.HIPS].x, hip, R[J.HIPS].z - 0.05],
        spine: [0.2 + 0.05 * (1 - up), 0.02 * sin(t * TAU * 2), 0],
        neck: [0.12 - up * 0.08, 0.05 * sin(t * TAU), 0],
        legL: { foot: [w + 0.07, R[J.L_FOOT].y, 0.36], pole: [0.22, 0.6, 1] },
        legR: { foot: [-w - 0.09, R[J.R_FOOT].y, 0.3], pole: [-0.22, 0.6, 1] },
        armL: { hand: [0.12, 0.79, 0.3], pole: [1, -0.6, -0.5] },
        armR: { hand: [-0.1 + up * 0.04, 0.8 + up * (H.y + dy - 0.87), 0.31 - up * 0.06], pole: [-1, -0.5, -0.5] },
      };
    },
  },
  // Behind a stall's counter: one hand steadies, the other stirs, ladles, turns what is on the fire
  cook: {
    speed: 0.7,
    pose(rig, t) {
      const y = 1.04, a = t * TAU;
      return {
        ...stand(rig, t, 0.5),
        spine: [0.12, 0.05 * sin(a), 0],
        neck: [0.2, 0.05 * sin(a), 0],
        armL: { hand: [0.2, y, 0.27], pole: [1, -0.8, -0.4] },
        armR: { hand: [-0.13 + 0.07 * cos(a), y + 0.05 + 0.03 * sin(a * 2), 0.3 + 0.06 * sin(a)], pole: [-1, -0.7, -0.4] },
      };
    },
  },
};

export const CLIP_NAMES = Object.keys(CLIPS);
export const CLIP_FRAMES = 12;
