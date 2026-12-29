import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import '../../tests/no-glob.mjs';
import { J, Rig, JOINT_COUNT } from './Rig.js';
import { CLIPS, HANG } from './clips.js';

const { PeopleLib } = await import('./People.js');

globalThis.self ??= globalThis; // (what the loader looks for its URL on)
const file = readFileSync(process.env.PEOPLE_GLB || new URL('./models/people.glb', import.meta.url));
const gltf = await new Promise((done, fail) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '', done, fail));

const PARTS = ['skin', 'top', 'bottom', 'hair', 'shoes', 'trim', 'hat', 'eye'];
/** A mesh's area by part (m2), and how much skin its arms have. */
const measure = (mesh) => {
  const g = mesh.geometry, P = g.attributes.position, info = g.attributes._info, jnt = g.attributes._jnt, ix = g.index, k = mesh.scale.x, area = {};
  let arms = 0;
  const at = (i) => [P.getX(i) * k, P.getY(i) * k, P.getZ(i) * k];
  for (let t = 0; t < ix.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((q) => at(ix.getX(t + q)));
    const u = b.map((x, q) => x - a[q]), v = c.map((x, q) => x - a[q]);
    const s = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    const part = PARTS[Math.round(info.getX(ix.getX(t)) * 255)];
    area[part] = (area[part] || 0) + s;
    if (part === 'skin' && [J.L_FORE, J.L_HAND, J.R_FORE, J.R_HAND].includes(jnt.getX(ix.getX(t)))) arms += s;
  }
  return { area, arms };
};
const bodies = {};
gltf.scene.traverse((o) => {
  const m = o.isMesh && /^(.+)_(\d)$/.exec(o.name);
  if (m) (bodies[m[1]] ||= [])[+m[2]] = o;
});

test('everybody has all their clothes on, their hands and their arms, however far off they are seen from', () => {
  assert.equal(Object.keys(bodies).length, 7);
  for (const [key, lods] of Object.entries(bodies)) {
    const near = measure(lods[0]);
    for (const l of [1, 2]) {
      const m = measure(lods[l]), small = { hair: 0.4, eye: 0, skin: 0.35, trim: 0.5 };
      for (const part of Object.keys(near.area)) {
        const share = (m.area[part] || 0) / near.area[part];
        assert.ok(share >= (small[part] ?? 0.6), `${key}, level ${l}: only ${Math.round(share * 100)}% of its ${part}`);
      }
      assert.ok(m.arms > near.arms * 0.3, `${key}, level ${l}: no hands (${m.arms.toFixed(3)} of ${near.arms.toFixed(3)} m2)`);
    }
    // (and the far level is worth having: at most two thirds of the middle one's triangles)
    assert.ok(lods[2].geometry.index.count < lods[1].geometry.index.count * 0.7, `${key}: ${lods[2].geometry.index.count / 3} triangles far off`);
    assert.ok(lods[1].geometry.index.count < 1500 * 3, `${key}: ${lods[1].geometry.index.count / 3} triangles at the middle level`);
  }
});

test('nobody\'s hand or sleeve sinks into their own hips or skirt, standing or walking', () => {
  const ARM = new Set([J.L_FORE, J.L_HAND, J.R_FORE, J.R_HAND]), meta = gltf.parser.json.scenes[0].extras.people;
  for (const [key, [mesh]] of Object.entries(bodies)) {
    const rig = new Rig(meta[key].joints, meta[key].parents), g = mesh.geometry, P = g.attributes.position, jn = g.attributes._jnt, wt = g.attributes._wgt, k = mesh.scale.x, M = new Float32Array(JOINT_COUNT * 12);
    rig.hang = HANG[key];
    assert.ok(rig.hang > 0, `${key}: how far out its arms hang`);
    for (const clip of ['idle', 'walk', 'stroll']) for (const t of [0, 0.3, 0.55, 0.8]) {
      rig.solve(CLIPS[clip].pose(rig, t)).matrices(M, 0);
      // how wide the body is on each side, in 3 cm bands of height and depth; then the arms against that
      const wide = new Map(), arms = [];
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i) * k + mesh.position.x, y = P.getY(i) * k + mesh.position.y, z = P.getZ(i) * k + mesh.position.z;
        let X = 0, Y = 0, Z = 0, W = 0, arm = 0;
        for (let q = 0; q < 4; q++) {
          const w = wt.getComponent(i, q), a = jn.getComponent(i, q) * 12;
          if (!w) continue;
          W += w;
          if (ARM.has(a / 12)) arm += w;
          X += w * (M[a] * x + M[a + 1] * y + M[a + 2] * z + M[a + 3]);
          Y += w * (M[a + 4] * x + M[a + 5] * y + M[a + 6] * z + M[a + 7]);
          Z += w * (M[a + 8] * x + M[a + 9] * y + M[a + 10] * z + M[a + 11]);
        }
        X /= W;
        Y /= W;
        if (Y < 0.6 || Y > 1.1) continue;
        const band = `${Math.sign(X)}:${Math.floor(Y / 0.03)}:${Math.floor((Z / W + 1) / 0.03)}`;
        if (arm > 0.9 * W) arms.push([band, Math.abs(X), Y]);
        else if (arm < 0.2 * W) wide.set(band, Math.max(wide.get(band) || 0, Math.abs(X)));
      }
      assert.ok(arms.length > 50, `${key}: arms beside its hips`);
      const worst = arms.reduce((m, [band, x, y]) => ((wide.get(band) || 0) - x > m[0] ? [(wide.get(band) || 0) - x, y] : m), [0, 0]);
      assert.ok(worst[0] < 0.01, `${key}, ${clip} at ${t}: an arm ${(worst[0] * 100).toFixed(1)} cm into its side, ${worst[1].toFixed(2)} m up`);
    }
  }
});

/** A body as the game has it, in a pose: its corners, each one's part, and its triangles. */
const lib = Object.assign(Object.create(PeopleLib.prototype), { bodies: {} });
for (const [key, meshes] of Object.entries(bodies)) {
  const m = gltf.parser.json.scenes[0].extras.people[key], rig = Object.assign(new Rig(m.joints, m.parents), { hang: HANG[key] });
  lib.bodies[key] = { rig, lods: meshes.map((o) => (o.updateMatrixWorld(true), lib._geometry(o))) };
}
lib._underKurta('woman_kurta');
const posed = (key, l, clip, t) => {
  const { rig, lods } = lib.bodies[key], { position: P, aJoint: jn, aWeight: wt, aInfo: info } = lods[l].attributes, M = new Float32Array(JOINT_COUNT * 12), X = new Float32Array(P.count * 3), part = new Uint8Array(P.count);
  rig.solve(CLIPS[clip].pose(rig, t)).matrices(M, 0);
  for (let i = 0; i < P.count; i++) {
    // (the two strongest joints, as material.js does it)
    const a = jn.getX(i) * 12, b = jn.getY(i) * 12, w = wt.getX(i) / (wt.getX(i) + wt.getY(i)) || 1, x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const on = (o) => M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3];
    for (let r = 0; r < 3; r++) X[i * 3 + r] = on(a + r * 4) * w + on(b + r * 4) * (1 - w);
    part[i] = Math.round(info.getX(i) * 255);
  }
  return { X, part, ix: lods[l].index };
};
const PX = 0.004, WIDE = 420, TALL = 500;
/** What is seen of it from that side, a dot every 4 mm: how near each is (z), and which triangle; `only` some of its parts. */
const seenFrom = ({ X, part, ix }, deg, only = null) => {
  const cos = Math.cos((deg / 180) * Math.PI), sin = Math.sin((deg / 180) * Math.PI), z = new Float32Array(WIDE * TALL).fill(-9), tri = new Int32Array(WIDE * TALL).fill(-1);
  for (let t = 0; t < ix.count; t += 3) {
    const v = [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)];
    if (only && !only.includes(part[v[0]])) continue;
    const [x0, x1, x2] = v.map((i) => (X[i * 3] * cos - X[i * 3 + 2] * sin) / PX + WIDE / 2), [y0, y1, y2] = v.map((i) => X[i * 3 + 1] / PX + 8), [d0, d1, d2] = v.map((i) => X[i * 3] * sin + X[i * 3 + 2] * cos);
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 1e-6) continue;
    for (let b = Math.max(0, Math.ceil(Math.min(y0, y1, y2))); b <= Math.min(TALL - 1, Math.floor(Math.max(y0, y1, y2))); b++) for (let a = Math.max(0, Math.ceil(Math.min(x0, x1, x2))); a <= Math.min(WIDE - 1, Math.floor(Math.max(x0, x1, x2))); a++) {
      const w0 = ((x1 - a) * (y2 - b) - (x2 - a) * (y1 - b)) / area, w1 = ((x2 - a) * (y0 - b) - (x0 - a) * (y2 - b)) / area, w2 = 1 - w0 - w1, near = w0 * d0 + w1 * d1 + w2 * d2;
      if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4 || near <= z[b * WIDE + a]) continue;
      z[b * WIDE + a] = near;
      tri[b * WIDE + a] = t;
    }
  }
  return { z, tri };
};
const SIDES = [0, 30, 330, 180, 150, 210];

test('no thigh comes through a kurta in a stride, near or far', () => {
  for (const l of [0, 1, 2]) for (const [clip, times] of [['walk', [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]], ['idle', [0.1]]]) for (const t of times) {
    const her = posed('woman_kurta', l, clip, t);
    for (const deg of SIDES) {
      const all = seenFrom(her, deg), cloth = seenFrom(her, deg, [1]);
      let through = 0;
      // (seen a little in front of the cloth; further in front it is the slit up her side)
      for (let o = Math.round(0.53 / PX + 8) * WIDE; o < WIDE * TALL; o++) if (all.tri[o] >= 0 && her.part[her.ix.getX(all.tri[o])] === 2 && all.z[o] - cloth.z[o] < 0.035) through++;
      assert.ok(through * PX * PX * 1e4 < 3, `level ${l}, ${clip} at ${t}, from ${deg} degrees: ${(through * PX * PX * 1e4).toFixed(0)} cm2 of trousers through her kurta`);
    }
  }
});

test('no daylight between a sleeve and the arm that comes out of it', () => {
  const ARM = new Set([J.L_ARM, J.L_FORE, J.L_HAND, J.R_ARM, J.R_FORE, J.R_HAND]), CLOTH = [1, 5], R = 6;
  for (const key of Object.keys(bodies)) {
    const joint = lib.bodies[key].lods[0].attributes.aJoint;
    let open = 0, worst = [0, ''];
    for (const [clip, t] of [['idle', 0.05], ['walk', 0.05]]) {
      const them = posed(key, 0, clip, t);
      for (let deg = 0; deg < 360; deg += 45) {
        const { z, tri } = seenFrom(them, deg);
        let n = 0;
        for (let b = Math.round(0.75 / PX); b < TALL - R; b++) for (let a = R; a < WIDE - R; a++) {
          // a spot up to 4 cm wide, with sleeve and arm all round it, that is deeper than either: the street, or the inside of the sleeve
          const o = b * WIDE + a;
          let sides = 0, cloth = 0;
          for (const s of [-1, 1, -WIDE, WIDE]) for (let k = 1; k <= R; k++) {
            const q = o + s * k;
            if (tri[q] < 0 || z[q] - z[o] < 0.02) continue;
            const i = them.ix.getX(tri[q]);
            if (!ARM.has(joint.getX(i))) break;
            sides++;
            if (CLOTH.includes(them.part[i])) cloth++;
            break;
          }
          if (sides === 4 && cloth > 0 && cloth < 4) n++;
        }
        n *= PX * PX * 1e4;
        open += n;
        if (n > worst[0]) worst = [n, `${clip} at ${t} from ${deg} degrees`];
      }
    }
    // (one sees a little way into the kurta's loose cuffs; the others' sleeves are sewn to the arm)
    assert.ok(open < (key === 'woman_kurta' ? 10 : 2.5), `${key}: ${open.toFixed(1)} cm2 open at the sleeves over 16 views, ${worst[0].toFixed(1)} of it ${worst[1]}`);
  }
});
