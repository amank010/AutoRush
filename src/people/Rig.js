import * as THREE from 'three';

/** The joints every body shares (scripts/assets/people/bodies.js). */
export const J = {
  HIPS: 0, SPINE: 1, SPINE1: 2, SPINE2: 3, NECK: 4, HEAD: 5,
  L_SH: 6, L_ARM: 7, L_FORE: 8, L_HAND: 9,
  R_SH: 10, R_ARM: 11, R_FORE: 12, R_HAND: 13,
  L_UP: 14, L_LEG: 15, L_FOOT: 16, L_TOE: 17,
  R_UP: 18, R_LEG: 19, R_FOOT: 20, R_TOE: 21,
};
export const JOINT_COUNT = 22;

const V = () => new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _a = V();
const _b = V();
const _c = V();
const _d = V();
const fromEuler = (out, r) => (r ? out.setFromEuler(_e.set(r[0], r[1], r[2])) : out.identity());

/**
 * A body's skeleton, posed by where things should be: where its hips are, how
 * its back bends, which way each arm and leg points or where each hand and foot
 * must reach. People come from different sources, some standing in a T, some
 * in an A, so nothing here depends on a rest pose's joint angles: each bone is
 * turned from the direction it rests in to the direction asked for.
 *
 * pose: {
 *   hip: [x, y, z] where the hips are (default: at rest), hipRot: [x, y, z],
 *   spine: [x, y, z] the whole back's bend, neck: [x, y, z] neck and head's,
 *   armL, armR: { hand: [x, y, z] reach there, pole: [x, y, z] elbow that way }
 *            or { up: [x, y, z] upper arm's direction, fore: [x, y, z] forearm's },
 *   legL, legR: { foot: [x, y, z], pole: [x, y, z] knee that way, turn: [x, y, z] the foot's own turn,
 *                 toe: how far its toes stay bent back up as the heel lifts (rad) }
 * } all in the body's own frame, y up, facing +z; its left is +x.
 */
export class Rig {
  constructor(joints, parents) {
    this.parents = parents;
    this.rest = joints.map((j) => new THREE.Vector3(j[0], j[1], j[2]));
    this.P = joints.map(V);
    this.Q = joints.map(() => new THREE.Quaternion());
    this.m = new Float32Array(JOINT_COUNT * 12);
    this.height = 0;
    for (const r of this.rest) this.height = Math.max(this.height, r.y);
    const R = this.rest;
    const len = (a, b) => R[a].distanceTo(R[b]);
    this.armLen = [len(J.L_ARM, J.L_FORE), len(J.L_FORE, J.L_HAND)];
    this.legLen = [len(J.L_UP, J.L_LEG), len(J.L_LEG, J.L_FOOT)];
    this.hipY = R[J.HIPS].y;
    this.ankle = [R[J.L_FOOT].clone(), R[J.R_FOOT].clone()];
    this.shoulderY = (R[J.L_ARM].y + R[J.R_ARM].y) / 2;
    /** How much further out than a slim body's its arms hang (a slope: metres out for each metre down), to clear its own hips and skirts. */
    this.hang = 0;
  }

  /** Bone a -> b turned to point along dir (a unit vector) from where a now is: sets b's position and a's turn. */
  _aim(a, b, dir) {
    const R = this.rest;
    _a.subVectors(R[b], R[a]);
    const l = _a.length();
    this.Q[a].setFromUnitVectors(_a.divideScalar(l), dir);
    this.P[b].copy(this.P[a]).addScaledVector(dir, l);
  }

  /** Where the middle joint goes for a two-bone reach from root to target (the bend towards pole); sets the two directions. */
  _reach(root, target, l1, l2, pole, d1, d2) {
    _a.subVectors(target, root);
    const dist = Math.min(_a.length(), (l1 + l2) * 0.999);
    _a.normalize();
    // (no closer than the bones can fold)
    const dd = Math.max(dist, Math.abs(l1 - l2) + 0.01);
    const x = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd);
    const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    _b.copy(pole).addScaledVector(_a, -pole.dot(_a));
    if (_b.lengthSq() < 1e-8) _b.set(0, 0, 1).addScaledVector(_a, -_a.z);
    _b.normalize();
    _c.copy(root).addScaledVector(_a, x).addScaledVector(_b, h);
    d1.subVectors(_c, root).normalize();
    d2.copy(target).sub(_c).normalize();
  }

  /** Fill this.P and this.Q for a pose. */
  solve(pose) {
    const { P, Q, rest: R, parents: PA } = this;
    P[J.HIPS].copy(R[J.HIPS]);
    if (pose.hip) P[J.HIPS].set(pose.hip[0], pose.hip[1], pose.hip[2]);
    fromEuler(Q[J.HIPS], pose.hipRot);
    // the back: the bend shared between its three joints, the neck's over two
    const chain = (j, step) => {
      const p = PA[j];
      _a.subVectors(R[j], R[p]).applyQuaternion(Q[p]);
      P[j].copy(P[p]).add(_a);
      Q[j].copy(Q[p]);
      if (step) Q[j].multiply(step);
    };
    const s = new THREE.Quaternion();
    if (pose.spine) fromEuler(s, [pose.spine[0] / 3, pose.spine[1] / 3, pose.spine[2] / 3]);
    for (const j of [J.SPINE, J.SPINE1, J.SPINE2]) chain(j, s);
    s.identity();
    if (pose.neck) fromEuler(s, [pose.neck[0] / 2, pose.neck[1] / 2, pose.neck[2] / 2]);
    for (const j of [J.NECK, J.HEAD]) chain(j, s);
    const d1 = V();
    const d2 = V();
    const pole = V();
    const target = V();
    // arms
    for (const [sh, arm, fore, hand, spec, side] of [[J.L_SH, J.L_ARM, J.L_FORE, J.L_HAND, pose.armL, 1], [J.R_SH, J.R_ARM, J.R_FORE, J.R_HAND, pose.armR, -1]]) {
      chain(sh);
      chain(arm);
      if (spec?.hand) {
        target.set(spec.hand[0], spec.hand[1], spec.hand[2]);
        pole.set(...(spec.pole || [side * 0.6, -1, -0.3]));
        this._reach(P[arm], target, this.armLen[0], this.armLen[1], pole, d1, d2);
      } else {
        d1.set(...(spec?.up || [side * 0.14, -1, 0.02])).normalize();
        d2.set(...(spec?.fore || [side * 0.06, -1, 0.2])).normalize();
      }
      this._aim(arm, fore, d1);
      this._aim(fore, hand, d2);
      Q[hand].copy(Q[fore]);
    }
    // legs (at rest, the feet stay planted where they stood)
    for (const [up, leg, foot, toe, spec, i, side] of [[J.L_UP, J.L_LEG, J.L_FOOT, J.L_TOE, pose.legL, 0, 1], [J.R_UP, J.R_LEG, J.R_FOOT, J.R_TOE, pose.legR, 1, -1]]) {
      chain(up);
      if (spec?.foot) target.set(spec.foot[0], spec.foot[1], spec.foot[2]);
      else target.copy(this.ankle[i]);
      pole.set(...(spec?.pole || [side * 0.08, 0, 1]));
      this._reach(P[up], target, this.legLen[0], this.legLen[1], pole, d1, d2);
      this._aim(up, leg, d1);
      this._aim(leg, foot, d2);
      fromEuler(Q[foot], spec?.turn);
      _d.subVectors(R[toe], R[foot]).applyQuaternion(Q[foot]);
      P[toe].copy(P[foot]).add(_d);
      Q[toe].copy(Q[foot]);
      if (spec?.toe) Q[toe].multiply(_q.setFromEuler(_e.set(-spec.toe, 0, 0)));
    }
    return this;
  }

  /** The solved pose as skin matrices (three rows of four, per joint). out: where to write, at out[at]. */
  matrices(out = this.m, at = 0) {
    const { P, Q, rest: R } = this;
    for (let j = 0; j < JOINT_COUNT; j++) {
      _q.copy(Q[j]);
      const { x, y, z, w } = _q;
      const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
      const m00 = 1 - 2 * (yy + zz), m01 = 2 * (xy - wz), m02 = 2 * (xz + wy);
      const m10 = 2 * (xy + wz), m11 = 1 - 2 * (xx + zz), m12 = 2 * (yz - wx);
      const m20 = 2 * (xz - wy), m21 = 2 * (yz + wx), m22 = 1 - 2 * (xx + yy);
      const r = R[j];
      const p = P[j];
      const k = at + j * 12;
      out[k] = m00; out[k + 1] = m01; out[k + 2] = m02; out[k + 3] = p.x - (m00 * r.x + m01 * r.y + m02 * r.z);
      out[k + 4] = m10; out[k + 5] = m11; out[k + 6] = m12; out[k + 7] = p.y - (m10 * r.x + m11 * r.y + m12 * r.z);
      out[k + 8] = m20; out[k + 9] = m21; out[k + 10] = m22; out[k + 11] = p.z - (m20 * r.x + m21 * r.y + m22 * r.z);
    }
    return out;
  }
}
