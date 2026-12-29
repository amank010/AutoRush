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
    armL: { up: [0.14 + rig.hang, -1, 0.02], fore: [0.06 + rig.hang, -1, 0.2] },
    armR: { up: [-0.14 - rig.hang, -1, 0.02], fore: [-0.06 - rig.hang, -1, 0.2] },
  };
};
const shoulderY = (rig) => rig.shoulderY;
/** How far out each body's arms hang (Rig.hang), so that no hand sinks into a hip or a skirt (People.test.js measures it). */
export const HANG = { man_kurta: 0.1, man_shirt: 0.06, teen: 0.07, saree: 0.14, woman_kurta: 0.12, woman_lehenga: 0.17, police: 0.07 };

/** What a walker covers in one loop of the walk (m): two steps that suit their own legs, a short woman's shorter than a tall man's. */
export const walkStep = (rig) => 1.45 * (rig.legLen[0] + rig.legLen[1]);
/** How high a street stall's stool is. */
export const STOOL_Y = 0.44;
/** On a seat at STOOL_Y, the feet flat before it. lean: how far forward from the hips. */
const seated = (rig, t, lean) => {
  const R = rig.rest, w = Math.abs(R[J.L_UP].x), sway = sin(t * TAU);
  return {
    hip: [R[J.HIPS].x, STOOL_Y + 0.115, R[J.HIPS].z - 0.05],
    spine: [lean + 0.008 * sin(t * TAU * 2), 0.02 * sway, 0],
    legL: { foot: [w + 0.05, R[J.L_FOOT].y, 0.36], pole: [0.16, 0.6, 1] },
    legR: { foot: [-w - 0.06, R[J.R_FOOT].y, 0.32], pole: [-0.16, 0.6, 1] },
  };
};
/** Half the width of the about-turn a walker makes at each end of their stretch (m). */
export const WALK_TURN = 0.2;

const ease = (u) => {
  const k = Math.max(0, Math.min(1, u));
  return k * k * (3 - 2 * k);
};
// (the share of the loop a foot is on the ground: a whole number of the texture's frames, so that
// it lands and leaves on one, and never slides in between)
const DOWN = 7 / 12;

/**
 * A walk, as people walk: the heel comes down first, the foot rolls over and leaves off its toes;
 * the body is lowest with the feet apart and rises over the standing leg; each arm hangs from its
 * shoulder and swings with the other side's leg, the elbow giving a little more on the way
 * forward. Never a hand put at a height: that folds the elbow, and the hands go up and down.
 * swing: how far the arms go, of a brisk walk's.
 */
function stride(rig, t, swing = 1) {
  const R = rig.rest, STEP = walkStep(rig);
  // a foot, q after its heel came down
  const leg = (foot, toe, side, q) => {
    const F = R[foot], ball = R[toe].z - F.z + 0.02, heel = -0.045;
    // how far its toes point down: up at first, flat, then the heel lifts; off the ground, up again
    let p = q < 0.1 ? -0.28 * (1 - ease(q / 0.1)) : q < 0.33 ? 0 : 0.72 * ((q - 0.33) / (DOWN - 0.33)) ** 1.6;
    // (the ankle, turned about the heel or the ball of the foot on the ground)
    const roll = (a) => {
      const at = a > 0 ? ball : heel;
      return [at * (1 - cos(a)) + F.y * sin(a), F.y * (cos(a) - 1) + at * sin(a)];
    };
    let z, y;
    if (q <= DOWN) {
      const [dz, dy] = roll(p);
      z = STEP * (0.27 - q) + dz;
      y = dy;
    } else {
      const u = (q - DOWN) / (1 - DOWN), a = roll(0.72), b = roll(-0.28);
      const z0 = STEP * (0.27 - DOWN) + a[0], z1 = STEP * 0.27 + b[0], v = -0.18 * STEP;
      p = 0.72 * (1 - ease(u / 0.62)) - 0.28 * ease((u - 0.5) / 0.5);
      z = z0 + (z1 - z0) * ease(u) + v * (u * u * u - u * u);
      y = a[1] + (b[1] - a[1]) * ease(u) + 0.05 * sin(Math.PI * u ** 0.8);
    }
    return { foot: [F.x * 0.6, F.y + y, F.z + z], pole: [side * 0.08, 0, 1], turn: [p, side * 0.07, 0], toe: q <= DOWN ? Math.max(0, p) * 0.8 : Math.max(0, p) * 0.4 };
  };
  // an arm, k from furthest back (-1) to furthest ahead (1), its forearm a moment behind
  const arm = (side, k, late) => {
    const a = 0.02 + 0.32 * swing * k, b = a + 0.12 + (0.12 + 0.16 * late) * swing;
    return { up: [side * (0.13 + rig.hang), -cos(a), sin(a)], fore: [side * (0.05 + rig.hang - 0.07 * late), -cos(b), sin(b)] };
  };
  const c = cos((t - 0.02) * TAU), late = cos((t - 0.08) * TAU); // 1: the left foot ahead, and the right arm
  const over = sin((t - 0.02) * TAU); // 1: over the left leg
  // (as high as these legs allow: all but straight as the heel comes down, a little give in the knee over it)
  const H = R[J.HIPS], l = rig.legLen[0] + rig.legLen[1], up = R[J.L_FOOT].y + H.y - R[J.L_UP].y;
  const low = up + 0.01 + Math.sqrt((0.994 * l) ** 2 - (0.212 * STEP) ** 2), high = up + 0.995 * l;
  return {
    hip: [H.x + 0.016 * over, (low + high) / 2 - ((high - low) / 2) * cos((t - 0.02) * TAU * 2), H.z],
    hipRot: [0, -0.08 * c, 0.035 * over],
    spine: [0.035, 0.08 * c + 0.07 * swing * c, -0.03 * over],
    neck: [-0.02, -0.07 * swing * c, -0.005 * over],
    legL: leg(J.L_FOOT, J.L_TOE, 1, t % 1),
    legR: leg(J.R_FOOT, J.R_TOE, -1, (t + 0.5) % 1),
    armL: arm(1, -c, -late),
    armR: arm(-1, c, late),
  };
}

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
  // Along the footpath, two steps to a loop, walkStep metres of ground: the crowd's shader moves
  // whoever walks at that pace (material.js), so that a foot on the ground stays where it is
  walk: { speed: 0.96, pose: (rig, t) => stride(rig, t) },
  // in no hurry: slower, the arms hardly swinging
  stroll: { speed: 0.8, pose: (rig, t) => stride(rig, t, 0.55) },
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
  // waiting on a bench: hands on the knees, a look up the road and back
  seat: {
    speed: 0.1,
    pose(rig, t) {
      const w = Math.abs(rig.rest[J.L_UP].x);
      return {
        ...seated(rig, t, 0.07),
        neck: [0.03, 0.34 * sin(t * TAU), 0.02 * sin(t * TAU)],
        armL: { hand: [w + 0.02, 0.67, 0.2], pole: [1, -0.5, -0.8] },
        armR: { hand: [-w - 0.03, 0.67, 0.18], pole: [-1, -0.5, -0.8] },
      };
    },
  },
  // a glass of chai on a stool: from the knee up for a sip, and down again
  chai: {
    speed: 0.16,
    pose(rig, t) {
      const R = rig.rest, w = Math.abs(R[J.L_UP].x), up = ease(Math.max(0, sin(t * TAU)) ** 0.8 * 1.15), top = R[J.HEAD].y + STOOL_Y + 0.115 - R[J.HIPS].y - 0.07;
      return {
        ...seated(rig, t, 0.1),
        neck: [0.08 - up * 0.12, -0.16 * (1 - up) + 0.02 * sin(t * TAU), 0],
        armL: { hand: [w + 0.02, 0.67, 0.2], pole: [1, -0.5, -0.8] },
        armR: { hand: [-w - 0.02 + up * (w - 0.06), 0.72 + up * (top - 0.72), 0.24 - up * 0.02], pole: [-1, -0.6, -0.6] },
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
