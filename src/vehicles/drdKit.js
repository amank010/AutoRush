import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Dr. D's auto (a livery with kit: 'drd', the Doomsday event's boss and its
 * prize, race/doomsday.js), after the user's look references
 * (Racing Game/DoomsDay/BossAuto.png, City.png, 3Cities*.png): our auto under
 * riveted gunmetal armour, built on the same chassis (its frame: metres, +z
 * forward, +x the auto's left, y up). Our own design: no borrowed mask or crest.
 *
 *  - armour bolted over the rear tub's sides in two layers, each plate cut at
 *    its corners and bevelled (it catches the light along its edges), louvres in
 *    the raised one, rivets round both; a plate along each sill with a gold edge
 *    (the paint adds the rust and the gold waist band: autoModel.js uKit 2);
 *  - a chevron plate down the cowl's face with gold ribs, and a gold diamond
 *    with a green gem in it;
 *  - two slanted green eyes over the head lamps, glowing (a material of their
 *    own, always lit);
 *  - two rams ahead of the cowl, either side of the front wheel (clear of it
 *    at full lock), wedges of plate with spikes, braced back to the cowl; spikes
 *    along the front mudguard's crown (they steer with it);
 *  - an iron roll cage hugging the canopy (13 Dec: it floated): three hoops
 *    down to its edges on brackets, rails along its top on posts and along
 *    each side;
 *  - side pipes, one down each sill (the user, 11 Dec: "two exhausts on dr d
 *    auto, from two sides"), out past the rear wheels, flared, a heat shield
 *    over each; a green pilot flame at their tips, a jet on boost (Game);
 *  - Dr. D in armour (13 Dec: "improve the face"; the driver under it has no face
 *    or bare skin: autoModel addPerson `armour`): a sculpted helm whose face is two
 *    planes meeting in a ridge, slanted green eye slits under heavy brows, a gold
 *    strip down the ridge, a crest and a neck guard, a gold crown; a stepped
 *    gorget, layered pauldrons and a breastplate, all fitted to the driver's own
 *    frame (kitArgs.driver);
 *  - a torn green cape from the canopy's back edge, streaming out behind with
 *    the speed (animateCape: a cloth sheet moved on the CPU, 13 x 9 points).
 *
 * h: the model's helpers ({ tag, outline, screenZ, slots, meta, pivots, regions, atlas }).
 */
export function buildDrdKit(h) {
  const { tag, outline, slots, meta } = h;
  const O = new THREE.Vector3();
  const body = []; // painted, inked
  const fine = []; // painted, too thin to ink (rivets, ribs, spikes)
  const eyes = []; // glowing green
  const front = []; // on the front assembly (steers with the wheel)

  // ---- surface finder on the cowl's face (a ray along -z)
  const hitMesh = new THREE.Mesh(mergeGeometries([slots.body, slots.mask].map((g) => g.clone()), false), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  hitMesh.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const surfaceZ = (x, y, fallback) => {
    ray.set(new THREE.Vector3(x, y, 3), new THREE.Vector3(0, 0, -1));
    const hit = ray.intersectObject(hitMesh)[0];
    return hit ? hit.point.z : fallback;
  };

  const box = (w, hh, d, x, y, z, slot, rx = 0, ry = 0, rz = 0) => {
    const g = new THREE.BoxGeometry(w, hh, d);
    if (rz) g.rotateZ(rz);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    return tag(g.translate(x, y, z), slot, O);
  };
  const cone = (r, len, x, y, z, dir, slot = 'chrome', seg = 6) => {
    const g = new THREE.ConeGeometry(r, len, seg);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
    return tag(g.translate(x, y, z), slot, O);
  };

  // ---- armour plates on the sides: the rear tub (above the wheel's bulge), the sills
  const plate = (sx, z0, z1, y0, y1, x, rivetRows) => {
    const t = 0.016;
    const zc = (z0 + z1) / 2, yc = (y0 + y1) / 2;
    body.push(box(t, y1 - y0, z1 - z0, sx * (x + t / 2), yc, zc, 'body'));
    // a gold edge round it, standing a little proud
    const e = 0.022;
    for (const yy of [y0 + e / 2, y1 - e / 2]) fine.push(box(t + 0.008, e, z1 - z0, sx * (x + t / 2 + 0.002), yy, zc, 'trim'));
    for (const zz of [z0 + e / 2, z1 - e / 2]) fine.push(box(t + 0.008, y1 - y0 - 2 * e, e, sx * (x + t / 2 + 0.002), yc, zz, 'trim'));
    // rivets inside the edge
    for (const yy of rivetRows(y0 + 0.045, y1 - 0.045)) {
      for (let z = z0 + 0.05; z <= z1 - 0.049; z += 0.075) fine.push(box(0.012, 0.016, 0.016, sx * (x + t + 0.004), yy, z, 'chrome'));
    }
  };
  /**
   * A plate of armour standing off a side: pts its outline [z, y] (corners cut where wanted),
   * extruded `t` thick outward from x0 on side sx, its edges bevelled (they catch the light).
   * Returns the x of its face.
   */
  const slab = (sx, pts, x0, t, bev, slot = 'body', out = body) => {
    // (the outline drawn so the extrusion runs outward: on +x along -z, on -x along +z)
    const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(sx > 0 ? -z : z, y)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: t, steps: 1, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 1, curveSegments: 1 });
    g.rotateY((sx * Math.PI) / 2).translate(sx * (x0 + bev), 0, 0);
    out.push(tag(g, slot, O));
    return x0 + t + 2 * bev;
  };
  for (const sx of [-1, 1]) {
    // the rear tub: a big plate, its front corners cut back over the wheel, and a raised one on it
    const face = slab(sx, [[-1.45, 0.665], [-0.88, 0.665], [-0.77, 0.745], [-0.77, 0.932], [-0.805, 0.968], [-1.41, 0.968], [-1.45, 0.93]], 0.592, 0.012, 0.006);
    const face2 = slab(sx, [[-1.33, 0.71], [-0.96, 0.71], [-0.885, 0.765], [-0.885, 0.9], [-0.915, 0.928], [-1.33, 0.928]], face, 0.008, 0.005);
    // louvres in the raised plate: slanted slots, dark inside
    for (let k = 0; k < 4; k++) fine.push(box(0.008, 0.15, 0.024, sx * (face2 + 0.002), 0.82, -1.25 + k * 0.075, 'dark', 0.38));
    // rivets round the big plate, outside the raised one
    for (let z = -1.42; z <= -0.84; z += 0.072) for (const y of [0.688, 0.948]) fine.push(box(0.014, 0.017, 0.017, sx * (face + 0.004), y, z, 'chrome'));
    for (const y of [0.74, 0.8, 0.86]) fine.push(box(0.014, 0.017, 0.017, sx * (face + 0.004), y, -1.4, 'chrome'));
    for (const y of [0.79, 0.85, 0.91]) fine.push(box(0.014, 0.017, 0.017, sx * (face + 0.004), y, -0.81, 'chrome'));
    // the sill under the open sides, one long plate
    plate(sx, -0.74, 0.52, 0.215, 0.37, 0.598, (a, b) => [(a + b) / 2]);
  }

  // ---- the cowl's face: a chevron plate with gold ribs, a diamond with a green gem
  {
    const ys = [];
    for (let y = 0.34; y <= 0.97 + 1e-6; y += 0.03) ys.push(y);
    for (const sx of [-1, 1]) {
      // each half: a strip of quads from the middle out, following the cowl, its outer edge
      // rising with the chevron
      const pos = [];
      const idx = [];
      ys.forEach((y, k) => {
        const half = 0.12 + 0.3 * Math.min(1, (y - 0.34) / 0.45);
        for (const x of [0, sx * half]) {
          const z = surfaceZ(x * 0.98, y, 0.93) + 0.012;
          pos.push(x, y, z);
        }
        if (k) {
          const a = 2 * (k - 1), b = 2 * k;
          if (sx > 0) idx.push(a, a + 1, b, a + 1, b + 1, b);
          else idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      body.push(tag(g, 'dark', O));
      // a gold rib up the chevron's outer edge
      const edge = ys.map((y) => {
        const x = sx * (0.12 + 0.3 * Math.min(1, (y - 0.34) / 0.45));
        return new THREE.Vector3(x, y, surfaceZ(x * 0.98, y, 0.93) + 0.018);
      });
      fine.push(tag(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 24, 0.011, 6), 'trim', O));
    }
    // the diamond and its gem, low on the face
    const zD = surfaceZ(0, 0.52, 0.94);
    fine.push(box(0.11, 0.11, 0.022, 0, 0.52, zD + 0.02, 'trim', 0, 0, Math.PI / 4));
    eyes.push(new THREE.BoxGeometry(0.05, 0.05, 0.02).rotateZ(Math.PI / 4).translate(0, 0.52, zD + 0.034));
  }

  // ---- the eyes: slanted bars over the head lamps (the inner ends lower: a scowl)
  const lights = {};
  for (const [k, b, sx] of [['headL', meta.headL, 1], ['headR', meta.headR, -1]]) {
    const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2 + 0.01;
    const z = Math.max(surfaceZ(cx, cy, b.max[2]), b.max[2]) + 0.012;
    const tilt = sx * 0.32; // (outer end up)
    // a steel brow over each, and the eye in a dark socket
    body.push(box(0.2, 0.05, 0.035, cx, cy + 0.055, z + 0.006, 'body', 0, 0, tilt));
    body.push(box(0.19, 0.05, 0.02, cx, cy, z - 0.002, 'dark', 0, 0, tilt));
    eyes.push(new THREE.BoxGeometry(0.16, 0.026, 0.012).rotateZ(tilt).translate(cx, cy, z + 0.01));
    lights[k] = new THREE.Vector3(cx, cy, z + 0.02);
  }

  // ---- the rams: a wedge of plate either side of the front wheel (clear of it and its mudguard
  // at full lock), braced back to the cowl's lower corners, spikes out of their faces
  for (const sx of [-1, 1]) {
    // its side outline (z forward, y up): a sloped nose, cut corners; 13 cm wide, toed in a little
    const sh = new THREE.Shape([[0.84, 0.27], [1.12, 0.25], [1.2, 0.3], [1.2, 0.41], [1.1, 0.49], [0.84, 0.5]].map(([z, y]) => new THREE.Vector2(z, y)));
    const w = 0.12;
    const g = new THREE.ExtrudeGeometry(sh, { depth: w, steps: 1, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 1 });
    // (the shape's x is z, its y is y, its depth across: turned so depth runs along x)
    g.rotateY(-Math.PI / 2);
    // (now its depth runs along -x from 0, and its z is the shape's x: shifted to its side)
    g.translate(sx > 0 ? 0.46 : -0.34, 0, 0);
    const toe = new THREE.Matrix4().makeTranslation(sx * 0.4, 0, 0.84).multiply(new THREE.Matrix4().makeRotationY(-sx * 0.04)).multiply(new THREE.Matrix4().makeTranslation(-sx * 0.4, 0, -0.84));
    g.applyMatrix4(toe);
    body.push(tag(g, 'body', O));
    // a gold edge along its top, a dark band where it meets the brace
    const top = new THREE.Vector3(sx * 0.4, 0.505, 0.96).applyMatrix4(toe);
    fine.push(tag(new THREE.BoxGeometry(w + 0.012, 0.014, 0.25).applyMatrix4(new THREE.Matrix4().makeRotationY(-sx * 0.04)).translate(top.x, top.y, top.z), 'trim', O));
    // spikes: three out of its nose, two out of its outer side
    for (const [y, z] of [[0.3, 1.19], [0.36, 1.2], [0.42, 1.18]]) {
      const at = new THREE.Vector3(sx * 0.4, y, z).applyMatrix4(toe);
      fine.push(cone(0.024, 0.11, at.x, at.y, at.z, new THREE.Vector3(sx * 0.05, 0.05, 1), 'chrome', 5));
    }
    for (const z of [0.95, 1.06]) {
      const at = new THREE.Vector3(sx * 0.465, 0.38, z).applyMatrix4(toe);
      fine.push(cone(0.02, 0.08, at.x, at.y, at.z, new THREE.Vector3(sx, 0.15, 0.35), 'chrome', 5));
    }
    // rivets down its outer face
    for (const z of [0.9, 1.0, 1.1]) for (const y of [0.3, 0.46]) {
      const at = new THREE.Vector3(sx * 0.468, y, z).applyMatrix4(toe);
      fine.push(box(0.012, 0.016, 0.016, at.x, at.y, at.z, 'chrome', 0, -sx * 0.04));
    }
    // the brace: a square tube from the ram's back up into the cowl's lower corner
    const a = new THREE.Vector3(sx * 0.42, 0.4, 0.86).applyMatrix4(toe);
    const b = new THREE.Vector3(sx * 0.42, 0.42, 0.76);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const len = a.distanceTo(b);
    const bg = new THREE.BoxGeometry(0.05, 0.05, len + 0.04);
    bg.lookAt(b.clone().sub(a));
    body.push(tag(bg.translate(mid.x, mid.y, mid.z), 'dark', O));
  }

  // ---- spikes along the front mudguard's crown (front group frame: about the pivot)
  {
    const fp = h.pivots.front;
    for (const [dz, dy] of [[0.06, 0.29], [0.16, 0.25], [-0.04, 0.3]]) {
      const g = new THREE.ConeGeometry(0.018, 0.07, 6);
      g.translate(0, 0.035, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0.5).normalize()));
      // (the front group's geometry is in its own frame: the chassis point minus the pivot)
      const pg = g.translate(0, dy, dz);
      front.push(tag(pg, 'chrome', fp));
    }
  }

  // ---- the roll cage, hugging the canopy (13 Dec: it floated over it): three hoops following its
  // curve down to its edges, bolted on brackets there; rails along its top on short posts, and one
  // down each side joining the hoops' feet
  {
    const roofMesh = new THREE.Mesh(slots.roof.clone(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    roofMesh.updateMatrixWorld(true);
    const R = 0.024;
    // the canopy's outside at z, `ang` round from straight up (+ towards +x), stood off by `off`
    const canopyAt = (z, ang, off) => {
      const d = new THREE.Vector3(Math.sin(ang), Math.cos(ang), 0);
      const c = new THREE.Vector3(0, 1.32, z);
      ray.set(c.clone().addScaledVector(d, 2.5), d.clone().negate());
      const hit = ray.intersectObject(roofMesh)[0];
      return hit ? hit.point.addScaledVector(d, off) : null;
    };
    const feet = { 1: [], '-1': [] };
    for (const z of [0.4, -0.42, -1.22]) {
      const pts = [];
      let lo = null, hi = null;
      for (let k = -24; k <= 24; k++) {
        const p = canopyAt(z, (k / 24) * 1.5, R + 0.012);
        if (!p) continue;
        pts.push(p);
      }
      if (pts.length < 6) continue;
      // (only the canopy's own curve: down to where its sides stop)
      body.push(tag(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, R, 7), 'dark', O));
      lo = pts[0];
      hi = pts[pts.length - 1];
      for (const [p, sx] of [[hi, 1], [lo, -1]]) {
        // a bracket where it meets the canopy's edge: a plate with two bolts
        fine.push(box(0.03, 0.07, 0.07, p.x, p.y + 0.01, p.z, 'body'));
        for (const dz of [-0.022, 0.022]) fine.push(box(0.036, 0.014, 0.014, p.x, p.y - 0.008, p.z + dz, 'chrome'));
        feet[sx].push(p);
      }
    }
    // the side rails, joining the feet
    for (const sx of [1, -1]) {
      const f = feet[sx];
      for (let k = 1; k < f.length; k++) {
        const a = f[k - 1], b = f[k];
        const mid = a.clone().add(b).multiplyScalar(0.5);
        const c = new THREE.CylinderGeometry(R * 0.85, R * 0.85, a.distanceTo(b), 7, 1, true);
        c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
        body.push(tag(c.translate(mid.x, mid.y, mid.z), 'dark', O));
      }
    }
    // the top rails, a little over the canopy, on posts
    for (const sx of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const z = 0.4 - i * 0.162;
        ray.set(new THREE.Vector3(sx * 0.42, 3, z), new THREE.Vector3(0, -1, 0));
        const hit = ray.intersectObject(roofMesh)[0];
        if (hit) pts.push(new THREE.Vector3(sx * 0.42, hit.point.y + 0.06, z));
      }
      if (pts.length < 2) continue;
      body.push(tag(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, R, 7), 'dark', O));
      for (const p of [pts[2], pts[pts.length - 3]].filter(Boolean)) fine.push(tag(new THREE.CylinderGeometry(0.012, 0.016, 0.06, 6).translate(p.x, p.y - 0.03, p.z), 'dark', O));
      for (const p of pts.filter((_, i) => i % 5 === 0)) fine.push(box(0.05, 0.03, 0.05, p.x, p.y + 0.004, p.z, 'trim'));
    }
    roofMesh.geometry.dispose();
    roofMesh.material.dispose();
  }

  // ---- side pipes, one down each sill, out past the rear wheels (the user, 11 Dec)
  const exhausts = [];
  for (const sx of [1, -1]) {
    const pts = [
      new THREE.Vector3(sx * 0.56, 0.25, 0.22),
      new THREE.Vector3(sx * 0.67, 0.27, -0.05),
      new THREE.Vector3(sx * 0.7, 0.29, -0.7),
      new THREE.Vector3(sx * 0.69, 0.33, -1.42),
      new THREE.Vector3(sx * 0.64, 0.37, -1.66),
    ];
    const c = new THREE.CatmullRomCurve3(pts);
    body.push(tag(new THREE.TubeGeometry(c, 28, 0.038, 12), 'dark', O));
    // a heat shield over the pipe along the sill: a slotted plate with a gold lip
    body.push(box(0.012, 0.07, 0.62, sx * 0.745, 0.31, -0.62, 'body', 0, 0, -sx * 0.18));
    for (let z = -0.84; z <= -0.4; z += 0.11) fine.push(box(0.014, 0.012, 0.06, sx * 0.752, 0.31, z, 'dark', 0, 0, -sx * 0.18));
    fine.push(box(0.014, 0.012, 0.62, sx * 0.737, 0.35, -0.62, 'trim', 0, 0, -sx * 0.18));
    // pipe clamps
    for (const [z, y] of [[-0.25, 0.28], [-1.15, 0.32]]) fine.push(tag(new THREE.TorusGeometry(0.042, 0.009, 6, 14).translate(sx * 0.69, y, z), 'chrome', O));
    // the flared tip, angled out and up a little, black inside
    const tipAt = new THREE.Vector3(sx * 0.65, 0.375, -1.72);
    const tip = new THREE.CylinderGeometry(0.066, 0.042, 0.13, 14, 1, true).rotateX(Math.PI / 2 - 0.12).rotateY(sx * 0.12).translate(tipAt.x, tipAt.y, tipAt.z);
    body.push(tag(tip, 'chrome', O));
    fine.push(tag(new THREE.CircleGeometry(0.058, 14).rotateY(Math.PI).translate(tipAt.x, tipAt.y + 0.004, tipAt.z + 0.03), 'dark', O));
    exhausts.push(new THREE.Vector3(tipAt.x, tipAt.y, tipAt.z - 0.08));
  }
  const exhaust = exhausts[0];

  // ---- Dr. D in his armour, fitted to the driver's frame (the body: hips, leant forward; the head
  // kept upright). His helm's face is two planes meeting in a ridge, never a round ball or a
  // flat plate (13 Dec: the old helm sat behind his head, and his face showed through it)
  {
    const { body: torso, head: H } = h.driver;
    const C = H.clone().add(new THREE.Vector3(0, 0.008, -0.004));
    const shell = helmShell().translate(C.x, C.y, C.z);
    body.push(tag(shell.clone(), 'body', O));
    const helm = new THREE.Mesh(shell, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    helm.updateMatrixWorld(true);
    // a point on the helm's face, seen from straight ahead: where, and which way it faces
    const onFace = (x, y) => {
      ray.set(new THREE.Vector3(C.x + x, C.y + y, C.z + 1), new THREE.Vector3(0, 0, -1));
      const hit = ray.intersectObject(helm)[0];
      return hit ? { p: hit.point, n: hit.face.normal.clone().normalize() } : { p: new THREE.Vector3(C.x + x, C.y + y, C.z + 0.11), n: new THREE.Vector3(0, 0, 1) };
    };
    // a box laid on the face at f: across it, slanted by `tilt`, raised `up` along it, `out` off it
    const onto = (geo, f, tilt, out = 0, up = 0) => {
      const n = f.n;
      const xa = new THREE.Vector3(0, 1, 0).cross(n).normalize();
      const ya = n.clone().cross(xa);
      const m = new THREE.Matrix4().makeBasis(xa, ya, n).multiply(new THREE.Matrix4().makeRotationZ(tilt));
      m.setPosition(f.p.clone().addScaledVector(n, out).addScaledVector(ya, up));
      return geo.applyMatrix4(m);
    };
    for (const sx of [1, -1]) {
      // the eyes: slanted slits, the inner ends lower (a scowl), green inside a dark socket
      const e = onFace(sx * 0.041, 0.012);
      const tilt = sx * 0.3;
      fine.push(tag(onto(new THREE.BoxGeometry(0.058, 0.022, 0.012), e, tilt, 0.001), 'dark', O));
      eyes.push(onto(new THREE.BoxGeometry(0.046, 0.009, 0.006), e, tilt, 0.006));
      // a heavy brow over each, jutting
      fine.push(tag(onto(new THREE.BoxGeometry(0.066, 0.012, 0.016), onFace(sx * 0.041, 0.033), sx * 0.24, 0.005), 'dark', O));
      // breathing slots low on each cheek, slanted down and out
      for (let k = 0; k < 3; k++) fine.push(tag(onto(new THREE.BoxGeometry(0.03, 0.006, 0.01), onFace(sx * (0.032 + k * 0.004), -0.04 - k * 0.016), -sx * 0.35, 0.001), 'dark', O));
    }
    // a gold strip down the ridge, from the crest to the chin
    const ridge = [];
    for (let y = 0.125; y >= -0.095; y -= 0.022) ridge.push(onFace(0, y).p.add(new THREE.Vector3(0, 0, 0.004)));
    fine.push(tag(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ridge), 20, 0.0065, 6), 'trim', O));
    // the crown: a gold band round the helm, five points rising off it, a green gem in the front one
    {
      const ring = [];
      const y0 = C.y + 0.05, y1 = C.y + 0.078;
      for (let k = 0; k < 40; k++) {
        const a = (k / 40) * Math.PI * 2;
        const d = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
        ray.set(new THREE.Vector3(C.x, (y0 + y1) / 2, C.z).addScaledVector(d, 0.4), d.clone().negate());
        const hit = ray.intersectObject(helm)[0];
        ring.push({ a, d, r: hit ? hit.point.clone().sub(new THREE.Vector3(C.x, hit.point.y, C.z)).length() : 0.12 });
      }
      const pos = [];
      const P = (k, dr, y) => {
        const q = ring[k % 40];
        return [C.x + q.d.x * (q.r + dr), y, C.z + q.d.z * (q.r + dr)];
      };
      for (let k = 0; k < 40; k++) {
        const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
        // its outside, its top, its underside
        quad(P(k, 0.007, y0), P(k + 1, 0.007, y0), P(k + 1, 0.007, y1), P(k, 0.007, y1));
        quad(P(k, 0.007, y1), P(k + 1, 0.007, y1), P(k + 1, -0.002, y1), P(k, -0.002, y1));
        quad(P(k, -0.002, y0), P(k + 1, -0.002, y0), P(k + 1, 0.007, y0), P(k, 0.007, y0));
      }
      const band = new THREE.BufferGeometry();
      band.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      band.computeVertexNormals();
      fine.push(tag(band, 'trim', O));
      for (const [deg, tall, wide] of [[0, 0.07, 0.05], [62, 0.048, 0.044], [-62, 0.048, 0.044], [130, 0.042, 0.04], [-130, 0.042, 0.04]]) {
        const k = Math.round(((deg / 360) * 40 + 40) % 40);
        const q = ring[k];
        const sh = new THREE.Shape([new THREE.Vector2(-wide / 2, 0), new THREE.Vector2(wide / 2, 0), new THREE.Vector2(wide * 0.12, tall * 0.62), new THREE.Vector2(0, tall), new THREE.Vector2(-wide * 0.12, tall * 0.62)]);
        const g = new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: false, curveSegments: 1 });
        // (leaning out a little, as a crown's points do)
        g.translate(0, 0, -0.003).rotateX(0.2).rotateY(q.a);
        g.translate(C.x + q.d.x * (q.r + 0.004), y1 - 0.004, C.z + q.d.z * (q.r + 0.004));
        fine.push(tag(g, 'trim', O));
        if (!deg) {
          const gem = new THREE.Vector3(C.x + q.d.x * (q.r + 0.014), y1 + 0.022, C.z + q.d.z * (q.r + 0.014));
          eyes.push(new THREE.OctahedronGeometry(0.011).scale(0.8, 1.2, 0.5).rotateX(0.2).translate(gem.x, gem.y, gem.z));
        }
      }
    }
    // the gorget round his neck and over his shoulders, in stepped plates, a gold lip at its foot
    const onBody = (g) => g.applyMatrix4(torso);
    const gorget = [[0.168, 0.43], [0.165, 0.443], [0.138, 0.466], [0.142, 0.474], [0.11, 0.497], [0.113, 0.505], [0.083, 0.528], [0.073, 0.552]];
    body.push(tag(onBody(new THREE.LatheGeometry(gorget.map(([r, y]) => new THREE.Vector2(r, y)), 28).scale(1.12, 1, 0.9)), 'body', O));
    fine.push(tag(onBody(new THREE.LatheGeometry([[0.17, 0.424], [0.174, 0.433], [0.167, 0.44]].map(([r, y]) => new THREE.Vector2(r, y)), 28).scale(1.12, 1, 0.9)), 'trim', O));
    // pauldrons: three plates stepped down each shoulder, the top one gold-rimmed
    for (const sx of [1, -1]) {
      for (let k = 2; k >= 0; k--) {
        const s = 1 + k * 0.1;
        const dome = new THREE.SphereGeometry(1, 18, 7, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.078 * s, 0.056, 0.088 * s).translate(0, -k * 0.02, 0);
        dome.rotateZ(-sx * 0.6).translate(sx * 0.188, 0.415, -0.004);
        (k ? fine : body).push(tag(onBody(dome), 'body', O));
      }
      const rim = new THREE.TorusGeometry(1, 0.075, 5, 24).rotateX(Math.PI / 2).scale(0.079, 0.056, 0.089).rotateZ(-sx * 0.6).translate(sx * 0.188, 0.415, -0.004);
      fine.push(tag(onBody(rim), 'trim', O));
    }
    // the breastplate: the front of his chest, a ridge down its middle, gold along it
    {
      const g = new THREE.CylinderGeometry(0.163, 0.152, 0.27, 22, 4, true, -Math.PI * 0.47, Math.PI * 0.94);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        p.setXYZ(i, x * 1.17, y, z * 0.9 + 0.014 * Math.max(0, 1 - Math.abs(x) / 0.07) + 0.01 * (1 - (y / 0.135) ** 2));
      }
      g.computeVertexNormals();
      body.push(tag(onBody(g.translate(0, 0.31, 0)), 'body', O));
      // (its middle's depth at a height: the radius there, squashed, the ridge and the bulge)
      const front = (y) => (0.152 + (0.011 * (y - 0.175)) / 0.27) * 0.9 + 0.014 + 0.01 * (1 - ((y - 0.31) / 0.135) ** 2);
      const strip = [0.185, 0.25, 0.31, 0.37, 0.43].map((y) => new THREE.Vector3(0, y, front(y) + 0.004).applyMatrix4(torso));
      fine.push(tag(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strip), 10, 0.007, 6), 'trim', O));
    }
    shell.dispose();
  }

  const geo = mergeGeometries(body.map((g) => clean(g)), false);
  const empty = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([], 2));
    return g;
  };
  const kit = {
    geo,
    fineGeo: mergeGeometries(fine.map((g) => clean(g)), false),
    ink: outline(geo),
    head: empty(),
    window: empty(),
    decalGeo: empty(),
    bandGeo: empty(),
    frontGeo: mergeGeometries(front.map((g) => clean(g)), false),
    // (the plain wheels: autoModel's own, kitArgs.wheels)
    wheelR: h.wheels.R,
    wheelF: h.wheels.F,
    lights,
    eyes: mergeGeometries(eyes.map((g) => clean(g.index ? g.toNonIndexed() : g, true)), false),
    eyeColor: 0x22ff5c,
    exhaust,
    exhausts,
    pipeFlame: [0.3, 1.9, 0.55], // (his pilot flames' colour, lit: Game)
    cape: capeGeometry(tag),
  };
  hitMesh.geometry.dispose();
  hitMesh.material.dispose();
  return kit;
}

// ---------------------------------------------------------------------------
// the helm

/**
 * Dr. D's helm, about its centre (+z forward): a shell over the head, open underneath, its face
 * two planes meeting in a ridge down the middle, the jaw forward and narrowing to the chin, a
 * crest along the top, the back flaring into a neck guard. Smooth-shaded (one shell, no seam).
 */
function helmShell() {
  const R = [0.112, 0.128, 0.122];
  let g = new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.79);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-5);
  const ss = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i) * R[0], y = p.getY(i) * R[1], z = p.getZ(i) * R[2];
    const front = ss(0.0, 0.07, z);
    // the face: two planes in a ridge (a blunt prow)
    z -= 0.36 * Math.abs(x) * front;
    // the jaw: forward a little, narrowing to the chin
    const low = ss(-0.02, -0.1, y);
    z += 0.018 * low * front;
    x *= 1 - 0.16 * low * front;
    // a crest along the top
    y += 0.016 * Math.exp(-((x / 0.022) ** 2)) * ss(0.04, 0.12, y);
    // the neck guard: the back flares out at the bottom
    const back = ss(0.0, -0.08, z) * ss(-0.03, -0.1, y);
    x *= 1 + 0.22 * back;
    z *= 1 + 0.3 * back;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------
// the cape

const CU = 13; // points across
const CV = 9; // points down its length
const CAPE_W = 0.82; // m across at the top
const CAPE_L = 1.15; // m long
const CAPE_Y = 1.83; // its top edge: across the canopy's top, near its back
const CAPE_Z = -1.26;

/** The cape's sheet, its top edge along the canopy's back (y 1.76, z -1.3), hanging; torn along its hem. */
function capeGeometry(tag) {
  const pos = [];
  const hem = [];
  for (let v = 0; v < CV; v++) {
    for (let u = 0; u < CU; u++) {
      const s = u / (CU - 1) - 0.5;
      const t = v / (CV - 1);
      // (wider towards the hem)
      const w = CAPE_W * (1 + 0.14 * t);
      pos.push(s * w, CAPE_Y - t * CAPE_L, CAPE_Z - 0.2 - t * 0.3);
    }
  }
  // the torn hem: the last row's points pulled up unevenly
  for (let u = 0; u < CU; u++) hem.push(0.04 + 0.16 * Math.abs(Math.sin(u * 2.7 + 0.6)) * (u % 3 === 1 ? 1.3 : 0.7));
  const idx = [];
  for (let v = 0; v < CV - 1; v++) {
    for (let u = 0; u < CU - 1; u++) {
      // (a few slits torn up into it)
      if (v >= CV - 3 && (u === 3 || u === 8)) continue;
      const a = v * CU + u, b = a + 1, c = a + CU, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  tag(g, 'roof', new THREE.Vector3());
  return { geo: g, hem, rest: Float32Array.from(pos) };
}

/**
 * Move the cape (built by buildAuto from kit.cape: { mesh, hem, rest }) for
 * this frame: t the clock (s), speed (m/s), the auto's turn rate (rad/s; it
 * swings out on the outside of a bend). At rest it hangs down the back; with
 * speed it lifts and streams out behind, rippling; its torn hem flutters.
 */
export function animateCape(cape, t, speed, turn = 0) {
  const p = cape.mesh.geometry.attributes.position;
  const a = p.array;
  const lift = THREE.MathUtils.smoothstep(Math.abs(speed), 2, 22); // 0 hanging .. 1 streaming
  const flap = 0.35 + 0.65 * lift;
  for (let v = 0; v < CV; v++) {
    const t01 = v / (CV - 1);
    const len = t01 * CAPE_L;
    // the angle down from the top edge: hanging down the back (clear of it) .. nearly level,
    // behind (streaming)
    const ang = THREE.MathUtils.lerp(0.3, 1.3, lift) * (0.65 + 0.35 * t01);
    for (let u = 0; u < CU; u++) {
      const k = (v * CU + u) * 3;
      const s = u / (CU - 1) - 0.5;
      const wave = Math.sin(t * (6 + 9 * lift) - len * 5.5 + s * 2.2) * 0.09 * t01 * flap;
      const wave2 = Math.sin(t * 13.0 - len * 9 + s * 5) * 0.035 * t01 * t01 * flap;
      const hem = v === CV - 1 ? cape.hem[u] : 0;
      const r = len - hem;
      const back = Math.sin(ang) * r;
      const down = Math.cos(ang) * r;
      a[k] = cape.rest[k] * (1 + 0.15 * lift * t01) - turn * 0.25 * r * lift + wave2 * 0.6;
      // (the first 20 cm lie back over the canopy's top and round its edge)
      const over = 0.2 * Math.min(1, r / 0.2);
      a[k + 1] = CAPE_Y - down + wave + 0.02;
      a[k + 2] = CAPE_Z - over - back + wave2;
    }
  }
  p.needsUpdate = true;
  cape.mesh.geometry.computeVertexNormals();
}

/** Keep the attributes the paint material reads (and flatten indices); `plain`: position + normal only. */
function clean(g, plain = false) {
  const ng = g.index ? g.toNonIndexed() : g;
  const keep = plain ? ['position', 'normal'] : ['position', 'normal', 'aSlot', 'aPos'];
  for (const k of Object.keys(ng.attributes)) if (!keep.includes(k)) ng.deleteAttribute(k);
  if (!ng.attributes.normal) ng.computeVertexNormals();
  return ng;
}
