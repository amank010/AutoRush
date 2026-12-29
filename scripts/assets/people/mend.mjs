// What the simplifier got wrong, put right. build.mjs runs it on what it has just made; by hand, on a file
// it has not been over yet: INFILE=unmended.glb node scripts/assets/people/mend.mjs
// (once only: forearms and linings would be laid over themselves, so a mended file is refused).
// Body by body:
//   - about a tenth of every body's triangles were wound the wrong way round. Cloth and skin are drawn from both
//     sides, the light turned about on whatever shows its back: those came out in jagged dark patches, on bare
//     arms and hands most of all. (Arms get smooth normals of their own too: the scan's ran every way.)
//   - whole garments went missing in the far level: past 60 m (34 on a phone) men in shirts, women in
//     kurtas and the police were a head, two hands and a pair of shoes. That level is made here from the
//     middle one, its corners gathered into cells: coarser that way nothing can go missing.
//   - in the middle one the women had no hands or forearms, the lehenga's blouse no sleeves, the sari a hole at its neck:
//     those come from the near level, gathered the same way.
//   - bare skin came through the kurta at the points of the shoulders, and through the blouses' sleeves;
//     between the kurta's sleeve and her hand there was a gap; slots at the back of the neck showed an empty body.
//   - small triangles were missing from collars and pockets; arms began below the sleeves they come out of, with the
//     street in between; hems, cuffs and collars ended in tatters; the blouse's back was a hole; the insides of
//     hems and a man's chest came through the cloth over them.
// (src/people/People.test.js looks for daylight at the sleeves and for legs coming through a kurta.)
import { statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { dequantize, prune, quantize, reorder } from '@gltf-transform/functions';
import { JOINTS, PART } from './bodies.js';

const { SKIN, TOP, BOTTOM, TRIM } = PART;
const J = Object.fromEntries(JOINTS.map((n, i) => [n, i]));
const HANDS = new Set([J.LeftHand, J.RightHand]);
const ARMS = new Set([J.LeftArm, J.LeftForeArm, J.LeftHand, J.RightArm, J.RightForeArm, J.RightHand]);
// a corner: { p, n, uv, j, w, i } (i: part, shade, front of the face, how far up a long garment)
const KEYS = { p: ['POSITION', 'VEC3'], n: ['NORMAL', 'VEC3'], uv: ['TEXCOORD_0', 'VEC2'], j: ['_JNT', 'VEC4'], w: ['_WGT', 'VEC4'], i: ['_INFO', 'VEC4'] };

const read = (prim) => {
  const at = Object.fromEntries(Object.entries(KEYS).map(([k, [name]]) => [k, prim.getAttribute(name)]));
  const V = Array.from({ length: at.p.getCount() }, (_, i) => Object.fromEntries(Object.keys(KEYS).map((k) => [k, at[k].getElement(i, [])])));
  for (const v of V) v.part = Math.round(v.i[0] * 255);
  const ix = prim.getIndices(), T = [];
  for (let t = 0; t < ix.getCount(); t += 3) T.push([0, 1, 2].map((k) => V[ix.getScalar(t + k)]));
  return T;
};

const sub = (a, b) => a.map((x, q) => x - b[q]);
const dot = (a, b) => a.reduce((s, x, q) => s + x * b[q], 0);
const unit = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((x) => x / l);
};
const flat = ([a, b, c]) => {
  const u = sub(b.p, a.p), v = sub(c.p, a.p);
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
};
/**
 * Every triangle wound the way its corners' normals point, and a corner whose normal goes right against the
 * other two's turned with them: drawn from both sides, either way out then takes the light the same.
 */
function faced(T) {
  return T.map((tri) => {
    const f = unit(flat(tri)), on = tri.map((k) => dot(k.n, f)), way = on[0] + on[1] + on[2] < 0 ? -1 : 1;
    const out = tri.map((k, i) => (on[i] * way < -0.35 ? { ...k, n: k.n.map((x) => -x) } : k));
    return way < 0 ? [out[0], out[2], out[1]] : out;
  });
}

/**
 * The arms lit as the round, smooth things they are: each corner's normal from the triangles that meet
 * there, turned out from the bone and evened out with its neighbours'. parts: whose (skin, and sleeves:
 * the kurta's are the Thai blouse's bare arms, People.js).
 */
function rounded(T, joints, parts) {
  const bone = { [J.LeftArm]: J.LeftForeArm, [J.LeftForeArm]: J.LeftHand, [J.RightArm]: J.RightForeArm, [J.RightForeArm]: J.RightHand };
  /** Straight out from the bone at p (a hand has none to go by). */
  const out = (v) => {
    const a = joints[v.j[0]], b = joints[bone[v.j[0]]];
    if (!b) return null;
    const d = sub(b, a), r = sub(v.p, a), t = dot(r, d) / dot(d, d);
    return unit(r.map((x, q) => x - d[q] * t));
  };
  const key = (v) => v.p.map((x) => Math.round(x * 5000)).join(), at = new Map();
  const mine = (tri) => tri.every((v) => ARMS.has(v.j[0]) && parts.includes(v.part));
  for (const tri of T) {
    if (!mine(tri)) continue;
    let f = flat(tri);
    const o = out(tri[0]), way = o ? dot(f, o) : 0, by = Math.abs(way) > 0.2 * Math.hypot(...f) ? way : dot(f, tri.reduce((s, v) => s.map((x, q) => x + v.n[q]), [0, 0, 0]));
    if (by < 0) f = f.map((x) => -x);
    const ks = tri.map(key);
    for (const [i, v] of tri.entries()) {
      if (!at.has(ks[i])) at.set(ks[i], { n: [0, 0, 0], o: out(v), by: new Set() });
      const c = at.get(ks[i]);
      c.n = c.n.map((x, q) => x + f[q]);
      ks.forEach((k) => c.by.add(k));
    }
  }
  for (const c of at.values()) c.n = unit(c.n);
  for (let pass = 0; pass < 2; pass++) {
    const next = [...at.values()].map((c) => unit([...c.by].reduce((s, k) => s.map((x, q) => x + at.get(k).n[q]), c.n.map((x) => x * 2))));
    [...at.values()].forEach((c, i) => (c.n = next[i]));
  }
  for (const c of at.values()) if (c.o) c.n = unit(c.n.map((x, q) => x * 0.45 + c.o[q] * 0.55));
  return T.map((tri) => (mine(tri) ? tri.map((v) => ({ ...v, n: at.get(key(v)).n })) : tri));
}

/**
 * One soft light over a dress from the waist up: her neck and shoulders are the old cloth with new laid over
 * its ragged edges, and lit each by their own normals the layers showed as a patchwork. Each corner takes the
 * mean way out (from the bones), and the mean shade, of the cloth within r of it.
 */
function evened(T, joints, part, y0 = 1.0, r = 0.05) {
  const B = [['Hips', 'Neck'], ['Neck', 'LeftArm'], ['Neck', 'RightArm'], ['LeftArm', 'LeftForeArm'], ['RightArm', 'RightForeArm']].map(([a, b]) => [joints[J[a]], joints[J[b]]]);
  const out = (p) => B.map(([a, b]) => {
    const d = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), d) / dot(d, d)));
    return sub(p, a.map((x, q) => x + d[q] * t));
  }).reduce((m, v) => (Math.hypot(...v) < Math.hypot(...m) ? v : m));
  const mine = (tri) => tri.every((v) => v.part === part && v.p[1] > y0), at = new Map(), key = (v) => v.p.map((x) => Math.round(x * 5000)).join();
  for (const tri of T) {
    if (!mine(tri)) continue;
    let f = flat(tri);
    if (dot(f, out(tri[0].p)) < 0) f = f.map((x) => -x);
    for (const v of tri) {
      const k = key(v), c = at.get(k) || at.set(k, { p: v.p, n: [0, 0, 0], a: v.i[1] }).get(k);
      c.n = c.n.map((x, q) => x + f[q]);
    }
  }
  const C = [...at.values()];
  for (const c of C) {
    let n = [0, 0, 0], a = 0, w = 0;
    for (const o of C) {
      const d2 = (o.p[0] - c.p[0]) ** 2 + (o.p[1] - c.p[1]) ** 2 + (o.p[2] - c.p[2]) ** 2;
      if (d2 > r * r) continue;
      const k = 1 - d2 / (r * r);
      n = n.map((x, q) => x + o.n[q] * k);
      a += o.a * k;
      w += k;
    }
    c.to = { n: unit(n), a: a / w };
  }
  return T.map((tri) => (mine(tri) ? tri.map((v) => {
    const { n, a } = at.get(key(v)).to;
    return { ...v, n, i: [v.i[0], a, v.i[2], v.i[3]] };
  }) : tri));
}

/** Those of one part cut along f = 0, straight whatever way they run: past it (f < 0) each corner goes through turn. */
function cutPart(T, part, f, turn) {
  const out = [];
  const mix = (a, b, t) => {
    const near = t < 0.5 ? a : b, o = { ...near };
    for (const k of ['p', 'n', 'uv', 'i']) o[k] = a[k].map((x, q) => x + (b[k][q] - x) * t);
    return o;
  };
  const fan = (P) => {
    for (let k = 1; k + 1 < P.length; k++) out.push([P[0], P[k], P[k + 1]]);
  };
  for (const tri of T) {
    if (tri.some((v) => v.part !== part)) {
      out.push(tri);
      continue;
    }
    const d = tri.map(f), keep = [], past = [];
    for (let k = 0; k < 3; k++) {
      const a = tri[k], b = tri[(k + 1) % 3], da = d[k], db = d[(k + 1) % 3];
      (da >= 0 ? keep : past).push(a);
      if (da >= 0 !== db >= 0) {
        const m = mix(a, b, da / (da - db));
        keep.push(m);
        past.push(m);
      }
    }
    fan(keep);
    fan(past.map(turn));
  }
  return out;
}
const as = (part) => (v) => ({ ...v, part, i: [part, Math.max(0.85, v.i[1]), 0, 1] });

/** The triangles with their corners gathered into cells cell(part) m across, each part's on their own. */
function gathered(T, cell) {
  const cells = new Map(), at = (v) => {
    const c = cell(v.part), key = [v.part, ...v.p.map((x) => Math.floor(x / c))].join();
    if (!cells.has(key)) cells.set(key, { of: new Set() });
    cells.get(key).of.add(v);
    return cells.get(key);
  };
  const out = [], seen = new Set();
  let ids = 0;
  for (const tri of T) {
    const c = tri.map(at);
    for (const o of c) o.id ??= ids++;
    if (c[0] === c[1] || c[1] === c[2] || c[0] === c[2]) continue;
    const key = c.map((o) => o.id).sort((a, b) => a - b).join();
    if (!seen.has(key)) out.push(c);
    seen.add(key);
  }
  for (const o of cells.values()) {
    const of = [...o.of], mean = (k) => [0, 1, 2].map((q) => of.reduce((s, v) => s + v[k][q], 0) / of.length);
    const p = mean('p'), n = mean('n'), l = Math.hypot(...n), far = (v) => Math.hypot(...v.p.map((x, q) => x - p[q]));
    // (whose joints, face and folds: the corner's nearest the middle of them; and where thin cloth
    // is gathered from both its sides, its normal too: no one way is out)
    const near = of.reduce((m, v) => (far(v) < far(m) ? v : m));
    o.v = { ...near, p, n: l > 0.25 ? n.map((x) => x / l) : near.n };
  }
  return out.map((c) => c.map((o) => o.v));
}
const partOf = (T, ...parts) => T.filter((tri) => parts.includes(tri[0].part));
const but = (T, ...parts) => T.filter((tri) => !parts.includes(tri[0].part));
const isHand = (tri) => tri.every((v) => v.part === SKIN && HANDS.has(v.j[0]));
const isArm = (tri) => tri.every((v) => v.part === SKIN && ARMS.has(v.j[0]));

/** A round neck, higher behind: how high the kurta goes on her at (x, z). (People.js cuts the blouse to it too.) */
const neckline = (x, z) => 1.292 - z * 0.42 - Math.abs(x) * 0.12;

/** How far down the arm (0 at the shoulder, 1 at the wrist) a corner is. */
const downArm = (joints) => {
  const A = [[J.LeftArm, J.LeftHand], [J.RightArm, J.RightHand]].map(([a, b]) => {
    const d = joints[b].map((x, q) => x - joints[a][q]);
    return { a: joints[a], d, l: d.reduce((s, x) => s + x * x, 0) };
  });
  return (v) => {
    const { a, d, l } = A[v.p[0] > 0 ? 0 : 1];
    return v.p.reduce((s, x, q) => s + (x - a[q]) * d[q], 0) / l;
  };
};
/**
 * A lining to the top of her dress, just inside it all round from the waist to the neck, of the same
 * cloth: wherever the garment has a slot or a hole you see cloth, not into an empty body. over(y, z): where
 * it is worn over her skin (the back of a blouse that was cut away in tatters); elsewhere it is under it.
 */
function lining(T, part, y0, rows, N, over = () => false) {
  const body = T.filter((tri) => [SKIN, TOP, TRIM].includes(tri[0].part) && !tri.some((v) => ARMS.has(v.j[0]))), torso = body.flat().filter((v) => v.p[1] > y0 - 0.04 && v.p[1] < 1.36);
  // (its middle, up the back)
  const mid = (y) => {
    const z = torso.filter((v) => Math.abs(v.p[1] - y) < 0.03 && v.part !== SKIN).map((v) => v.p[2]);
    return z.length ? (Math.min(...z) + Math.max(...z)) / 2 : 0;
  };
  // how far out from her middle, at that height, what she wears, what goes over a blouse, and her skin are that way
  const outTo = (y, z0, a) => {
    const s = Math.sin(a), c = Math.cos(a), hit = { cloth: Infinity, sash: Infinity, skin: -Infinity };
    for (const tri of body) {
      const cut = [];
      for (let q = 0; q < 3; q++) {
        const A = tri[q].p, B = tri[(q + 1) % 3].p, f = (y - A[1]) / (B[1] - A[1]);
        if (A[1] < y !== B[1] < y) cut.push([A[0] + (B[0] - A[0]) * f, A[2] + (B[2] - A[2]) * f - z0]);
      }
      if (cut.length < 2) continue;
      const [[x, z], [X, Z]] = cut, u = (z * s - x * c) / ((X - x) * c - (Z - z) * s), R = (x + (X - x) * u) * s + (z + (Z - z) * u) * c;
      if (!(u >= 0 && u <= 1 && R > 0.02)) continue;
      if (tri[0].part === SKIN) hit.skin = Math.max(hit.skin, R);
      else hit.cloth = Math.min(hit.cloth, R);
      if (tri[0].part === TOP) hit.sash = Math.min(hit.sash, R);
    }
    return hit;
  };
  const step = (Math.PI * 2) / N, P = [];
  for (let r = 0; r <= rows; r++) {
    const row = Array.from({ length: N }, (_, i) => {
      const a = i * step, s = Math.sin(a), c = Math.cos(a);
      let y = y0 + ((1.26 - y0) * r) / rows, z0 = mid(Math.min(y, 1.2));
      // (its top edge follows the neckline)
      if (r === rows) for (let pass = 0; pass < 3; pass++) {
        const { cloth, skin } = outTo(y, z0, a), R = Math.min(cloth, skin > 0 ? skin : Infinity);
        y = Math.min(1.3, neckline(s * (R < 1 ? R : 0.1), z0 + c * (R < 1 ? R : 0.1)) - 0.004);
      }
      // the nearest cloth between it and its neighbours: flat from one to the next, it mustn't come through it
      const near = [];
      for (const dy of [-0.016, 0, 0.016]) for (const da of [-0.5, -0.25, 0, 0.25, 0.5]) near.push(outTo(y + dy, z0, a + da * step));
      const cloth = Math.min(...near.map((o) => o.cloth)), sash = Math.min(...near.map((o) => o.sash)), skin = near.map((o) => o.skin).filter((x) => x > 0), on = over(y, c);
      const least = on && skin.length ? Math.min(Math.max(...skin) + 0.003, sash - 0.004) : 0, R = Math.min(cloth - 0.003, on || !skin.length ? Infinity : Math.min(...skin) - 0.004);
      return { y, z0, s, c, R: R < 1 ? Math.max(R, least) : least || null, least };
    });
    // (nothing at all that way: as far as either side of it)
    const known = row.map((o, i) => [i, o.R]).filter(([, R]) => R);
    for (const [i, o] of row.entries()) if (!o.R) {
      const by = known.map(([k, R]) => [Math.min((k - i + N) % N, (i - k + N) % N), R]).sort((x, z) => x[0] - z[0]).slice(0, 2);
      o.R = by.length ? by.reduce((m, [d, R]) => m + R / d, 0) / by.reduce((m, [d]) => m + 1 / d, 0) : 0.09;
    }
    P.push(row);
  }
  // evened out between its neighbours (never further out than they were), and only just in from the cloth: a slot
  // must not look into the dark. (Where it does come through it can't be told from the dress: evened, below.)
  const at = P.map((row, r) => row.map((o, i) => {
    const n = [row[(i + 1) % N], row[(i + N - 1) % N], P[r + 1]?.[i], P[r - 1]?.[i]].filter(Boolean).map((q) => q.R);
    const R = Math.max(o.least, Math.min(o.R, (o.R + n.reduce((x, y) => x + y, 0)) / (n.length + 1))), p = [o.s * R, o.y, o.z0 + o.c * R];
    const near = torso.reduce((m, v) => {
      const d = Math.hypot(...v.p.map((x, q) => x - p[q]));
      return d < m[0] ? [d, v] : m;
    }, [Infinity, null])[1];
    return { p, n: [o.s, 0, o.c], uv: [0, 0], j: near.j, w: near.w, i: [part, 0.92, 0, 1], part };
  }));
  const out = [];
  for (let r = 0; r < rows; r++) for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    out.push([at[r][i], at[r][j], at[r + 1][j]], [at[r][i], at[r + 1][j], at[r + 1][i]]);
  }
  return out;
}
/** The bit of each forearm between where a three-quarter sleeve ends and where the hand's own skin begins: nothing was there. */
function forearms(joints, from = 0.5, to = 0.82, N = 8) {
  const out = [];
  for (const [e, h] of [[J.LeftForeArm, J.LeftHand], [J.RightForeArm, J.RightHand]]) {
    const a = joints[e], d = joints[h].map((x, q) => x - a[q]), l = Math.hypot(...d), z = d.map((x) => x / l);
    const x = [z[2], 0, -z[0]], k = Math.hypot(...x) || 1, u = x.map((c) => c / k), v = [z[1] * u[2] - z[2] * u[1], z[2] * u[0] - z[0] * u[2], z[0] * u[1] - z[1] * u[0]];
    const ring = (t, r) => Array.from({ length: N }, (_, i) => {
      const c = Math.cos((i / N) * Math.PI * 2), s = Math.sin((i / N) * Math.PI * 2), n = u.map((q, m) => q * c + v[m] * s);
      return { p: a.map((q, m) => q + d[m] * t + n[m] * r), n, uv: [0, 0], j: [e, 0, 0, 0], w: [1, 0, 0, 0], i: [0, 0.95, 0, 1], part: SKIN };
    });
    const A = ring(from, 0.0205), B = ring(to, 0.0225);
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      out.push([A[i], A[j], B[j]], [A[i], B[j], B[i]]);
    }
  }
  return out;
}
/** Hands whose own skin begins raggedly at the wrist, no wider there than the forearm they come out of. */
function wrists(T, joints) {
  const t = downArm(joints);
  return T.map((tri) => tri.map((v) => {
    const f = v.part === SKIN && ARMS.has(v.j[0]) ? t(v) : 1;
    if (f > 0.96) return v;
    const [a, b] = (v.p[0] > 0 ? [J.LeftForeArm, J.LeftHand] : [J.RightForeArm, J.RightHand]).map((j) => joints[j]), d = sub(b, a), u = dot(sub(v.p, a), d) / dot(d, d);
    const on = a.map((x, q) => x + d[q] * u), r = Math.hypot(...sub(v.p, on)), most = 0.02 + Math.max(0, f - 0.82) * 0.1;
    return r > most ? { ...v, p: v.p.map((x, q) => on[q] + ((x - on[q]) * most) / r) } : v;
  }));
}
/** How far down the arm that part's sleeves go: as far as their raggedest corner. (Short of it, the tips hung down over a bare arm like torn cloth.) */
function hem(T, part, joints) {
  const t = downArm(joints), ends = T.flat().filter((v) => v.part === part && ARMS.has(v.j[0])).map(t).sort((a, b) => a - b);
  return ends[Math.floor(ends.length * 0.98)] + 0.004;
}
/** What of their arms lies in the sleeves of that part is sleeve too. */
function sleeved(T, part, joints) {
  const t = downArm(joints), end = hem(T, part, joints);
  return cutPart(T, SKIN, (v) => (ARMS.has(v.j[0]) ? t(v) - end : 1), as(part));
}

/**
 * A hem to each sleeve of that part: a band w down the arm to where it ends, as far out all round as the cloth it
 * goes round, as a cuff is folded back and stitched. What's ragged or notched about the edge itself is under it.
 */
function hems(T, part, joints, w, N) {
  const t = downArm(joints), end = hem(T, part, joints), out = [];
  for (const [a, e, h] of [[J.LeftArm, J.LeftForeArm, J.LeftHand], [J.RightArm, J.RightForeArm, J.RightHand]]) {
    const [A, B] = end > 0.6 ? [joints[e], joints[h]] : [joints[a], joints[e]], side = Math.sign(joints[h][0]), d = unit(sub(B, A));
    const x = unit([d[2], 0, -d[0]]), y = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]];
    // (where on the bone they are that far down the arm: it runs evenly along it)
    const t0 = t({ p: A }), k = (t({ p: A.map((c, q) => c + d[q] * 0.1) }) - t0) / 0.1, at = (f) => A.map((c, q) => c + (d[q] * (f - t0)) / k);
    // the cloth there, corners and points along its edges: which way round the bone, how far from it
    const near = [];
    for (const tri of T) {
      if (tri.some((v) => v.part !== part || !ARMS.has(v.j[0]) || v.p[0] * side < 0)) continue;
      for (let q = 0; q < 3; q++) for (const f of [0, 0.25, 0.5, 0.75]) {
        const p = tri[q].p.map((c, n) => c + (tri[(q + 1) % 3].p[n] - c) * f), s = t({ p });
        if (s < end - w || s > end + 0.02) continue;
        const r = sub(p, at(s)), X = dot(r, x), Y = dot(r, y);
        near.push({ a: Math.atan2(Y, X), r: Math.hypot(X, Y), v: tri[q] });
      }
    }
    if (near.length < 8) continue;
    const turn = (u, v) => Math.abs(Math.atan2(Math.sin(u - v), Math.cos(u - v)));
    let R = Array.from({ length: N }, (_, i) => near.filter((o) => turn(o.a, (i / N) * 2 * Math.PI) < Math.PI / N + 0.12).reduce((m, o) => Math.max(m, o.r), 0));
    const mean = R.reduce((s, r) => s + r, 0) / R.filter(Boolean).length;
    R = R.map((r) => r || mean);
    R = R.map((r, i) => Math.max(r, (R[(i + 1) % N] + R[(i + N - 1) % N]) / 2) + 0.001);
    const ring = (f, more) => R.map((r, i) => {
      const u = (i / N) * 2 * Math.PI, n = x.map((c, q) => c * Math.cos(u) + y[q] * Math.sin(u)), v = near.reduce((m, o) => (turn(o.a, u) < turn(m.a, u) ? o : m)).v;
      return { p: at(f).map((c, q) => c + n[q] * (r + more)), n, uv: [0, 0], j: v.j, w: v.w, i: [part, 0.95, 0, 1], part };
    });
    const P = ring(end - w, -0.0015), Q = ring(end + 0.004, 0);
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      out.push([P[i], P[j], Q[j]], [P[i], Q[j], Q[i]]);
    }
  }
  return out;
}

/** A collar round the back of a man's neck, w high, as far out as his shirt's own is there: that ended in tatters. */
function collar(T, joints, w = 0.03, N = 14) {
  const n = joints[J.Neck], P = [], turn = (u, v) => Math.abs(Math.atan2(Math.sin(u - v), Math.cos(u - v)));
  for (const tri of T) {
    if (tri.some((v) => v.part !== TOP || ARMS.has(v.j[0]))) continue;
    for (let q = 0; q < 3; q++) for (const f of [0, 0.25, 0.5, 0.75]) {
      const p = tri[q].p.map((c, i) => c + (tri[(q + 1) % 3].p[i] - c) * f), x = p[0] - n[0], z = p[2] - n[2], r = Math.hypot(x, z);
      if (r < 0.095 && p[1] > n[1] - 0.05) P.push({ a: Math.atan2(x, -z), r, y: p[1], v: tri[q] });
    }
  }
  // (from beside one ear round behind him to the other: a = 0 straight behind)
  const at = Array.from({ length: N + 1 }, (_, i) => (i / N - 0.5) * 3.7), by = (a, more) => P.filter((o) => turn(o.a, a) < 0.2 && more(o));
  const top = at.map((a) => Math.max(-Infinity, ...by(a, () => true).map((o) => o.y)));
  if (top.some((y) => y === -Infinity)) return [];
  const Y = top.map((_, i) => {
    const near = top.slice(Math.max(0, i - 3), i + 4);
    return near.reduce((s, y) => s + y, 0) / near.length;
  });
  const row = (down) => at.map((a, i) => {
    const y = Y[i] - down, r = Math.max(0, ...by(a, (o) => Math.abs(o.y - y) < 0.012).map((o) => o.r)) || Math.max(...by(a, () => true).map((o) => o.r)), v = by(a, () => true).reduce((m, o) => (Math.abs(o.y - y) < Math.abs(m.y - y) ? o : m)).v;
    return { a, y, r: r + 0.0015, v };
  });
  // (evened out along it, never in through the shirt's own)
  const even = (R) => R.map((o, i) => ({ ...o, r: Math.max(o.r, ((R[i - 1] || o).r + (R[i + 1] || o).r) / 2) }));
  const ring = (R) => even(even(R)).map(({ a, y, r, v }) => ({ p: [n[0] + Math.sin(a) * r, y, n[2] - Math.cos(a) * r], n: [Math.sin(a), 0, -Math.cos(a)], uv: [0, 0], j: v.j, w: v.w, i: [TOP, 0.95, 0, 1], part: TOP }));
  // (folded over: a little wider below, tapering to nothing where its ends lie on the shirt's own)
  const B0 = row(0), A = ring(row(w).map((o, i) => ({ ...o, r: Math.min(o.r, B0[i].r + 0.013 * Math.min(1, Math.min(i, N - i) / 3)) }))), B = ring(B0), out = [];
  for (let i = 0; i < N; i++) out.push([A[i], A[i + 1], B[i + 1]], [A[i], B[i + 1], B[i]]);
  return out;
}

const place = (v) => v.p.map((x) => Math.round(x * 2500)).join(); // (corners within 0.4 mm are the same one)
/** Where several of a part's triangles meet, one normal for them all: pushed out along their own, they'd come apart there. */
function atOne(T, part) {
  const at = new Map();
  for (const v of T.flat()) if (v.part === part) at.set(place(v), (at.get(place(v)) || [0, 0, 0]).map((x, q) => x + v.n[q]));
  return T.map((tri) => tri.map((v) => (v.part === part ? { ...v, n: unit(at.get(place(v))) } : v)));
}
/** Without the crumbs of a part between heights y0 and y1: pieces joined to nothing else of it and smaller than least (m2), left over from what was simplified away. */
function noCrumbs(T, part, y0, y1, least) {
  const of = T.filter((tri) => tri.every((v) => v.part === part)), at = new Map(), drop = new Set(), seen = new Set();
  for (const tri of of) for (const v of tri) at.set(place(v), [...(at.get(place(v)) || []), tri]);
  for (const first of of) {
    if (seen.has(first)) continue;
    const piece = [first];
    seen.add(first);
    for (const tri of piece) for (const v of tri) for (const o of at.get(place(v))) if (!seen.has(o)) piece.push(o), seen.add(o);
    const area = piece.reduce((s, tri) => s + Math.hypot(...flat(tri)) / 2, 0);
    if (area < least && piece.every((tri) => tri.every((v) => v.p[1] > y0 && v.p[1] < y1))) piece.forEach((tri) => drop.add(tri));
  }
  return T.filter((tri) => !drop.has(tri));
}
/** The open edges of a part's cloth where on(corner): { a, b, m: its middle, o: the way out from the cloth }. */
function openEdges(T, part, on) {
  const E = new Map();
  for (const tri of T) {
    if (!tri.every((v) => v.part === part)) continue;
    for (let q = 0; q < 3; q++) {
      const a = tri[q], b = tri[(q + 1) % 3], k = [place(a), place(b)].sort().join('|');
      if (place(a) === place(b)) continue;
      if (E.has(k)) E.get(k).n++;
      else E.set(k, { a, b, c: tri[(q + 2) % 3], n: 1 });
    }
  }
  return [...E.values()].filter((e) => e.n === 1 && on(e.a) && on(e.b)).map((e) => {
    const d = unit(sub(e.b.p, e.a.p)), m = e.a.p.map((x, q) => (x + e.b.p[q]) / 2), r = sub(m, e.c.p), t = dot(r, d);
    return { ...e, m, o: unit(r.map((x, q) => x - d[q] * t)) };
  });
}
/** The holes of three or four sides in a part's cloth, less than most round: triangles the simplifier lost, one by one. */
function filled(T, part, most = 0.12) {
  const near = new Map(), have = new Set(T.map((tri) => tri.map(place).sort().join('|'))), out = [], open = new Set();
  for (const e of openEdges(T, part, () => true)) for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) {
    if (!near.has(place(a))) near.set(place(a), new Map());
    near.get(place(a)).set(place(b), b);
    open.add([place(a), place(b)].join('|'));
  }
  const add = (...v) => {
    const k = v.map(place).sort().join('|');
    if (new Set(v.map(place)).size < 3 || have.has(k)) return;
    have.add(k);
    out.push(v);
  }, long = (...v) => v.reduce((s, x, i) => s + Math.hypot(...sub(x.p, v[(i + 1) % v.length].p)), 0);
  for (const [ka, by] of near) for (const [kb, b] of by) for (const [kc, c] of near.get(kb)) {
    if (kc === ka) continue;
    const a = near.get(kb).get(ka);
    if (open.has(`${kc}|${ka}`)) {
      if (long(a, b, c) < most) add(a, b, c);
      continue;
    }
    // (four sides: cut across the shorter way)
    for (const [kd, d] of near.get(kc)) {
      if (kd === kb || kd === ka || !open.has(`${kd}|${ka}`) || long(a, b, c, d) >= most || open.has(`${kb}|${kd}`)) continue;
      if ([a, b, c, d].some((v, i, q) => place(v) === place(q[(i + 1) % 4]))) continue;
      const k = [ka, kb, kc, kd].sort().join('/');
      if (have.has(k)) continue;
      have.add(k);
      if (Math.hypot(...sub(a.p, c.p)) < Math.hypot(...sub(b.p, d.p))) add(a, b, c), add(a, c, d);
      else add(a, b, d), add(b, c, d);
    }
  }
  return [...T, ...out];
}
/**
 * A seam across a gap: from each open edge of a part's cloth (where on) to the nearest of the far(corners)
 * that lies the way out from it, within reach, and between one edge's and the next one's. to: the part the
 * seam is of, if not the cloth's own; sink: how far under those corners it goes; ahead: how straight out they
 * must lie (the cosine). (A yoke laid over a neckline without reaching it everywhere; an arm that began below
 * the sleeve it comes out of; a hem with notches in it.)
 */
function seam(T, part, { on, far, reach, to = part, sink = 0, ahead = -0.25 }) {
  const out = [], tip = new Map(), F = [...new Map(T.flat().filter(far).map((v) => [place(v), { ...v, p: v.p.map((x, q) => x - v.n[q] * sink) }])).values()];
  const of = (v) => (v.part === to ? v : { ...v, part: to, i: [to, Math.max(0.85, v.i[1]), 0, 1] });
  for (const e of openEdges(T, part, on)) {
    let to = null, d = reach;
    const ka = place(e.a), kb = place(e.b);
    for (const v of F) {
      const r = sub(v.p, e.m), l = Math.hypot(...r);
      if (l < d && dot(r, e.o) > ahead * l && place(v) !== ka && place(v) !== kb) [to, d] = [v, l];
    }
    if (!to) continue;
    out.push([e.a, e.b, to].map(of));
    for (const v of [e.a, e.b]) {
      const was = tip.get(place(v));
      if (was && was !== to) out.push([v, was, to].map(of));
      tip.set(place(v), to);
    }
  }
  return out;
}
/** A sleeve worn under other cloth, and the arm in it, drawn in to k of its width, easing out again below the hem: two layers as wide as each other come through one another. */
function tucked(T, part, joints, k) {
  const bones = [[J.LeftArm, J.LeftForeArm], [J.RightArm, J.RightForeArm]].map(([a, b]) => [joints[a], joints[b]]), along = downArm(joints);
  const hem = Math.max(...T.flat().filter((v) => v.part === part && ARMS.has(v.j[0])).map(along));
  return T.map((tri) => tri.map((v) => {
    // (what there is of it round her body, a centimetre in)
    if (v.part === part && !ARMS.has(v.j[0])) return { ...v, p: [v.p[0] * 0.92, v.p[1], v.p[2] * 0.92 - 0.0016] };
    const f = v.part === part || v.part === SKIN ? Math.min(1, Math.max(0, along(v) - hem) / 0.14) : 1;
    if (!ARMS.has(v.j[0]) || f === 1) return v;
    const [a, b] = bones[v.p[0] > 0 ? 0 : 1], d = sub(b, a), t = Math.max(0, dot(sub(v.p, a), d) / dot(d, d)), on = a.map((x, q) => x + d[q] * t);
    return { ...v, p: v.p.map((x, q) => on[q] + (x - on[q]) * (k + (1 - k) * f)) };
  }));
}

/** The lowest of a man's bare chest, which his shirt covers, sunk under it: its corners came through beside the buttons. */
function covered(T, by = 0.02, over = 0.06) {
  const chest = (v) => v.part === SKIN && !ARMS.has(v.j[0]) && v.p[2] > 0 && Math.abs(v.p[0]) < 0.1, y0 = Math.min(...T.flat().filter(chest).map((v) => v.p[1]));
  return T.map((tri) => tri.map((v) => (chest(v) && v.p[1] < y0 + over ? { ...v, p: [v.p[0], v.p[1], v.p[2] - (by * (y0 + over - v.p[1])) / over] } : v)));
}
/** The inside of a trouser leg's hem, turned up in there, held in from the cloth it lies on: laid one on the other they came through in dark flecks, like mud. */
function turnedUp(T, joints, below = 0.35, by = 0.012) {
  const legs = [[J.LeftLeg, J.LeftFoot], [J.RightLeg, J.RightFoot]].map(([a, b]) => [joints[a], joints[b]]);
  const out = (v) => {
    const [a, b] = legs[v.p[0] > 0 ? 0 : 1], f = (a[1] - v.p[1]) / (a[1] - b[1]);
    return [v.p[0] - a[0] - (b[0] - a[0]) * f, 0, v.p[2] - a[2] - (b[2] - a[2]) * f];
  };
  const low = T.filter((tri) => tri.every((v) => v.part === BOTTOM && v.p[1] < below)), inside = (tri) => tri.reduce((s, v) => s + dot(unit(out(v)), v.n), 0) < 0;
  const over = new Set(low.filter((tri) => !inside(tri)).flat().map(place)), under = new Set(low.filter(inside).flat().map(place).filter((k) => !over.has(k)));
  return T.map((tri) => tri.map((v) => {
    if (v.part !== BOTTOM || !under.has(place(v))) return v;
    const o = out(v), r = Math.hypot(...o), k = Math.max(r - by, r * 0.4) / r;
    return { ...v, p: v.p.map((x, q) => x - o[q] * (1 - k)) };
  }));
}

/** Mend a document of people in place. */
export function mend(doc) {
  const scene = doc.getRoot().listScenes()[0], { people: meta, mended } = scene.getExtras();
  if (mended) throw new Error('mended already: give it the file build.mjs made (INFILE=…)');
  scene.setExtras({ ...scene.getExtras(), mended: true });
  // (quantized, a mesh is stored to its own scale: back to metres)
  for (const node of doc.getRoot().listNodes()) {
    const at = node.getMesh()?.listPrimitives()[0].getAttribute('POSITION'), t = node.getTranslation(), k = node.getScale();
    if (!at) continue;
    for (let i = 0; i < at.getCount(); i++) at.setElement(i, at.getElement(i, []).map((x, q) => x * k[q] + t[q]));
    node.setTranslation([0, 0, 0]).setScale([1, 1, 1]);
  }
  const prims = Object.fromEntries(doc.getRoot().listMeshes().map((m) => [m.getName(), m.listPrimitives()[0]]));
  const buffer = doc.getRoot().listBuffers()[0], report = [];
  for (const [key, { joints }] of Object.entries(meta)) {
    let [near, mid] = [0, 1].map((l) => read(prims[`${key}_${l}`]));
    for (const part of [TOP, BOTTOM, TRIM]) near = filled(near, part);
    if (key === 'woman_kurta') {
      [near, mid] = [near, mid].map((T) => {
        const t = downArm(joints);
        // (a finger's breadth off her, over the ragged edge of the cloth that was there; down on her skin along its
        // own top edge, or there's a dark slot behind her neck. Out past the neck all her skin is cloth)
        const top = (v) => (ARMS.has(v.j[0]) ? t(v) - 0.76 : Math.min(v.p[1] - neckline(v.p[0], v.p[2]), 0.085 - Math.abs(v.p[0])));
        const off = (v) => {
          const k = 0.002 + 0.009 * Math.max(0, Math.min(1, (0.11 - Math.abs(v.p[0])) / 0.04)) * Math.min(1, Math.max(0, -top(v)) / 0.03) * !ARMS.has(v.j[0]);
          return { ...as(TOP)(v), yoke: true, p: v.p.map((x, q) => x + v.n[q] * k) };
        };
        const cut = cutPart(atOne(noCrumbs(T, SKIN, 1.1, 1.3, 0.0012), SKIN), SKIN, top, off);
        // (it lies over the neckline that was there without reaching it everywhere, across her back above all)
        return [...wrists(cut, joints), ...seam(cut, TOP, { on: (v) => !v.yoke && v.p[1] > 1.1 && !ARMS.has(v.j[0]), far: (v) => v.yoke, reach: 0.05 }), ...forearms(joints)];
      });
    }
    if (key === 'woman_lehenga') {
      // (the blouse's tail is in her skirt, and the underskirt under the overskirt: their corners came through)
      const inside = (v, k) => ({ ...v, p: [v.p[0] * k, v.p[1], 0.02 + (v.p[2] - 0.02) * k] });
      [near, mid] = [near, mid].map((T) => T.map((tri) => tri.map((v) => (v.part === TRIM && v.p[1] < 1 ? inside(v, 0.88) : v.part === BOTTOM && v.p[1] > 0.4 ? inside(v, v.p[1] > 0.94 ? 0.93 : 0.985) : v))));
    }
    if (['man_kurta', 'man_shirt', 'teen', 'police'].includes(key)) near = [...covered(turnedUp(near, joints)), ...collar(near, joints)];
    const line = { woman_kurta: TOP, woman_lehenga: TRIM }[key];
    // (the blouse's back is whole up to a straight edge between her shoulders)
    if (line) near = [...near, ...lining(near, line, 1.02, 7, 18, line === TRIM ? (y, back) => back < -0.3 && y < 1.235 : undefined)];
    if (key === 'man_shirt') {
      // (his trousers have a slot at the pocket, under the belt)
      const pocket = (v) => v.part === BOTTOM && v.p[1] > 0.9 && v.p[1] < 0.97 && Math.abs(v.p[0]) > 0.08;
      near = [...near, ...seam(near, BOTTOM, { on: pocket, far: pocket, reach: 0.05, ahead: 0.3 })];
    }
    if (key !== 'woman_kurta') {
      // (arms began below the sleeves they come out of, the lehenga's and the police's a hand's breadth, with daylight in between:
      // sewn to them, and all there is of the arm above the hem is sleeve, so that it ends on a clean line)
      const blouse = key === 'woman_lehenga' || key === 'saree', sleeve = blouse ? TRIM : TOP, t = downArm(joints);
      const joined = (T0) => {
        const end = hem(T0, sleeve, joints), wrist = end > 0.8, arm = (part) => (v) => v.part === part && ARMS.has(v.j[0]) && t(v) > end - 0.2 && t(v) < end + (wrist ? 0.1 : 0.2);
        const T = [...T0, ...seam(T0, sleeve, { on: arm(sleeve), far: arm(sleeve), reach: 0.05, ahead: 0.3 })], reach = wrist ? 0.05 : 0.09;
        return [...T, ...seam(T, SKIN, { on: arm(SKIN), far: arm(sleeve), reach }), ...seam(T, sleeve, { on: arm(sleeve), far: arm(SKIN), reach, to: SKIN })];
      };
      // (under a sari the points of her shoulders are its cloth too: with her arms down they came through it)
      const shoulders = (T) => (key === 'saree' ? cutPart(T, SKIN, (v) => (ARMS.has(v.j[0]) || v.p[1] < 1.1 ? 1 : 0.095 - Math.abs(v.p[0])), as(TOP)) : T);
      near = sleeved(shoulders(joined(near)), sleeve, joints);
      if (key === 'saree') {
        near = tucked(near, TRIM, joints, 0.86);
        // (what's under the sari was cut away in tatters: with her arm up they showed at the armpit)
        const under = (v) => v.p[1] > 1.1 && v.p[1] < 1.285 && Math.abs(v.p[0]) > 0.1 && t(v) < 0.2;
        near = [...near, ...seam(near, TRIM, { on: under, far: (v) => v.part === TOP && v.p[1] > 1.05 && v.p[1] < 1.285, reach: 0.08, sink: 0.012 })];
      }
      // (the blouse from the near level, and the sari's one big cloth, a little finer than it was)
      const cloth = key === 'saree' ? [TOP, TRIM] : [TRIM];
      if (blouse) mid = [...but(mid, ...cloth), ...gathered(partOf(near, ...cloth), (p) => (p === TOP ? 0.055 : 0.032))];
      mid = sleeved(shoulders(joined(mid)), sleeve, joints);
      if (!blouse) [near, mid] = [[...near, ...hems(near, sleeve, joints, 0.07, 14)], [...mid, ...hems(mid, sleeve, joints, 0.07, 7)]];
    }
    if (line === TOP) mid = [...mid, ...lining(mid, line, 1.02, 4, 12)];
    if (!mid.some(isHand)) mid = [...mid.filter((tri) => !isArm(tri)), ...gathered(near.filter(isArm), () => 0.028)];
    let far = gathered(mid, (part) => (part === SKIN ? 0.05 : part === TRIM ? 0.045 : 0.07));
    // (her blouse, or the top of the kurta)
    const top = { woman_kurta: TOP, woman_lehenga: TRIM, saree: TRIM }[key];
    [near, mid, far] = [near, mid, far].map((T) => {
      const lit = rounded(T, joints, [SKIN, TOP, TRIM]);
      return faced(top ? evened(lit, joints, top) : lit);
    });
    [near, mid, far].forEach((T, l) => write(doc, buffer, prims[`${key}_${l}`], T));
    report.push(`${key}: ${[near, mid, far].map((T) => T.length).join(' / ')} triangles`);
  }
  return report;
}
function write(doc, buffer, prim, T) {
  // (corners that are the same one again, once)
  const ids = new Map(), V = [], ix = [];
  for (const tri of T) for (const v of tri) {
    const k = v.p.map((x) => Math.round(x * 1e5)).join() + '|' + v.n.map((x) => Math.round(x * 50)).join() + '|' + v.part;
    if (!ids.has(k)) ids.set(k, V.push(v) - 1);
    ix.push(ids.get(k));
  }
  const acc = (type, arr, norm = false) => doc.createAccessor().setType(type).setArray(arr).setNormalized(norm).setBuffer(buffer);
  const set = (k, arr, norm) => prim.setAttribute(KEYS[k][0], acc(KEYS[k][1], arr, norm));
  prim.setIndices(acc('SCALAR', new Uint16Array(ix)));
  for (const k of ['p', 'n', 'uv']) set(k, new Float32Array(V.flatMap((v) => v[k])));
  set('j', new Uint8Array(V.flatMap((v) => v.j)));
  set('w', new Uint8Array(V.flatMap((v) => {
    const w = v.w.map((x) => Math.round(x * 255));
    w[0] += 255 - w.reduce((s, x) => s + x, 0);
    return w;
  })), true);
  set('i', new Uint8Array(V.flatMap((v) => [v.part, Math.round(v.i[1] * 255), Math.round(v.i[2] * 255), Math.round(v.i[3] * 255)])), true);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const file = resolve(dirname(fileURLToPath(import.meta.url)), '../../../src/people/models/people.glb');
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const doc = await io.read(process.env.INFILE || file);
  await doc.transform(dequantize({ pattern: /^(POSITION|NORMAL|TEXCOORD_0)$/ }));
  console.log(mend(doc).join('\n'));
  await doc.transform(
    prune({ keepAttributes: true, keepExtras: true }),
    quantize({ quantizePosition: 12, quantizeNormal: 8, quantizeTexcoord: 12, pattern: /^(POSITION|NORMAL|TEXCOORD_0)$/ }),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
  );
  const out = process.env.OUTFILE || file;
  await io.write(out, doc);
  console.log('wrote', out, `${(statSync(out).size / 1024).toFixed(0)} KB`);
}
