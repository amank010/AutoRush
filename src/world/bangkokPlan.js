import { CROSS } from '../track/roadMesh.js';
import { mulberry32 } from './textures.js';

/**
 * What stands along each side of the lap, stretch by stretch (the track yaowarat): metres along
 * the lap, what it is, its floors, and what is known of it. From the map's outlines
 * (OpenStreetMap), the satellite view and the street itself (December 2026): where a row of
 * shophouses really runs on past what the map has drawn it is filled in; where the real street is
 * open (the canal's walks, the station's market court, the building sites, the temple) it stays
 * open.
 *
 * Kinds: 'neon' the lit stretch's mixed shophouses; 'old' the stucco rows past Ratchawong;
 * 'tidy' the restored rows; 'low' the two-storey houses under the trees; 'trade' the hardware
 * and electronics shops of Charoen Krung; 'block' plain modern blocks. The rest are built one by
 * one on their own outlines (bangkokMarks.js, by kind) or left open.
 * A street's or a lane's mouth cuts whatever row it is in (the map's, see layFronts).
 * Known (the last item): design, wall, frame (the windows), shop; deep: stands back from the
 * footpath as far as the map says.
 */
export const FRONTAGE = {
  // the driver's left
  L: [
    [3278, 3335, 'neon', [5, 8]],
    [0, 130, 'neon', [4, 7]],
    [130, 313, 'neon', [4, 6]],
    [313, 530, 'neon', [4, 7]],
    [530, 711, 'old', [3, 5]],
    [711, 876, 'tidy', [2, 3]],
    [876, 1009, 'old', [3, 5]],
    [1009, 1046, 'canal'],
    [1046, 1088, 'block', [6, 7]],
    [1101, 1164, 'mall'],
    [1178, 1227, 'block', [4, 6]],
    [1227, 1271, 'blades'],
    [1271, 1299, 'roundCorner'],
    [1320, 1373, 'honey'],
    [1373, 1400, 'canal'],
    [1400, 1422, 'old', [5, 5], { design: 'band', wall: '#dccfae' }],
    [1422, 1622, 'low', [2, 3]],
    [1627, 1659, 'sab'],
    [1659, 1868, 'trade', [4, 5]],
    [1868, 1897, 'gridOffice'],
    [1897, 1938, 'bandOffice'],
    [1947, 2067, 'trade', [4, 5]],
    [2070, 2088, 'whiteCorner'],
    [2088, 2096, 'old', [3, 3], { design: 'balcony' }],
    [2096, 2118, 'watGate'],
    [2118, 2131, 'trade', [6, 6], { design: 'crate', wall: '#c9c0ac' }],
    [2131, 2143, 'trade', [5, 5], { design: 'crate', wall: '#4f9a5c' }],
    [2143, 2284, 'old', [3, 4]],
    [2290, 2305, 'billCorner'],
    [2305, 2331, 'guild'],
    [2331, 2349, 'block', [5, 5], { design: 'band', wall: '#d6d3c8' }],
    [2349, 2396, 'hotelCourt'],
    [2396, 2434, 'block', [5, 6]],
    [2434, 2535, 'trade', [4, 5]],
    [2550, 2594, 'plaza'],
    [2594, 2632, 'rotunda'],
    [2632, 2667, 'low', [2, 2]],
    [2667, 2690, 'trade', [2, 3], { shop: 'shut' }],
    [2690, 2706, 'trade', [6, 6], { design: 'fins', wall: '#cfc3ab', shop: 'eat' }],
    [2706, 2764, 'trade', [4, 6]],
    [2766, 2778, 'low', [2, 2]],
    [2778, 2852, 'temple'],
    [2853, 2879, 'low', [2, 2], { design: 'timber' }],
    [2880, 2892, 'tanTower'],
    [2897, 2979, 'trade', [3, 5]],
    [2979, 3022, 'trade', [3, 4]],
    [3024, 3076, 'hospital'],
    [3078, 3120, 'shrine'],
    [3120, 3176, 'block', [5, 6], { design: 'balcony' }],
    [3178, 3244, 'empire'],
    [3244, 3278, 'low', [2, 3]],
  ],
  // the driver's right
  R: [
    [3278, 3335, 'neon', [4, 6]],
    [0, 66, 'neon', [4, 6]],
    [66, 131, 'neon', [4, 6]],
    [131, 166, 'royal'],
    [166, 314, 'neon', [4, 6]],
    [314, 535, 'neon', [4, 7]],
    [535, 588, 'china'],
    [588, 712, 'old', [4, 5]],
    [712, 872, 'old', [4, 4]],
    [872, 1000, 'tidy', [3, 3]],
    [1000, 1013, 'old', [3, 3]],
    [1013, 1043, 'canal'],
    [1043, 1086, 'parkSouth'],
    [1104, 1136, 'parkWest'],
    [1136, 1157, 'block', [5, 5], { deep: true, design: 'ribbon', wall: '#eceae2' }],
    [1157, 1169, 'poster'],
    [1169, 1203, 'zigzag'],
    [1203, 1216, 'block', [4, 5], { deep: true }],
    [1220, 1234, 'block', [4, 4], { deep: true }],
    [1235, 1262, 'block', [4, 4], { deep: true, design: 'stucco', wall: '#dccfb4' }],
    [1262, 1299, 'works'],
    [1319, 1356, 'works'],
    [1356, 1399, 'canal'],
    [1399, 1412, 'old', [4, 4], { design: 'band', wall: '#ddd2b8' }],
    [1412, 1622, 'trade', [3, 4]],
    [1622, 1774, 'trade', [3, 4]],
    [1774, 1836, 'trade', [3, 4]],
    [1836, 1864, 'old', [4, 4]],
    [1864, 1948, 'trade', [3, 4]],
    [1948, 2070, 'trade', [4, 5]],
    [2070, 2084, 'low', [2, 2], { design: 'stucco', wall: '#a8463c', shop: 'eat' }],
    [2084, 2140, 'trade', [4, 5]],
    [2140, 2172, 'low', [2, 3]],
    [2172, 2204, 'stationA'],
    [2204, 2226, 'stationHall'],
    [2226, 2260, 'forecourt'],
    [2260, 2284, 'stationB'],
    [2290, 2331, 'block', [4, 4]],
    [2331, 2413, 'trade', [3, 4]],
    [2413, 2538, 'old', [3, 4]],
    [2552, 2662, 'site'],
    [2667, 2799, 'trade', [4, 6]],
    [2801, 2895, 'median'],
    [2895, 2982, 'circle'],
    [2982, 3066, 'median'],
    [3074, 3160, 'block', [4, 6]],
    [3160, 3209, 'block', [5, 6], { design: 'clad', wall: '#e8e8e4' }],
    [3209, 3274, 'site'],
  ],
};

/** Kinds that are rows of shophouses, laid out bay by bay along the footpath (bangkokFronts.js). */
export const ROWS = new Set(['neon', 'old', 'tidy', 'low', 'trade', 'block']);
/** Kinds with nothing at the footpath's edge: the paving runs on into the open. */
const OPEN = new Set(['canal', 'forecourt', 'plaza', 'median', 'circle', 'guild', 'shrine', 'temple', 'works', 'site']);
/** Buildings that stand well back from the footpath, or have a court before them: the row beside them shows its side. */
const SETBACK = new Set(['mall', 'hotelCourt', 'hospital', 'royal', 'zigzag', 'forecourt', 'poster']);
const BAY = 4.0; // m: a Bangkok shophouse's front

/**
 * The lap's fronts: ctx.front[side][i], how far out from the centre line the buildings' faces
 * stand at sample i (0: open there), and the list of buildings along each side,
 * { side, kind, s0, s1, floors, f, depth, end0, end1, seed, name }: from s0 to s1 (metres along
 * the lap), their face f metres out; end0 / end1: that end stands on a street's mouth and shows.
 */
export function layFronts(ctx) {
  const { track, geo } = ctx;
  const N = track.N, L = track.length, ds = track.ds;
  const walkEnd = (i) => Math.abs(track.warpD(i, CROSS.walkEnd));
  const hit = rays(track, geo);
  const front = (ctx.front = { L: new Float32Array(N), R: new Float32Array(N) });
  const out = [];
  for (const side of ['L', 'R']) {
    const sg = side === 'L' ? -1 : 1;
    const H = hit[side];
    // the mouths on this side: [from, to] (a street's own width and its footpaths; a lane's walls)
    const cuts = mouths(ctx, sg);
    for (const [a, b, kind, floors, known] of FRONTAGE[side]) {
      // what the mouths leave of it
      let parts = [[a, b, false, false]];
      for (const [c, d, lane] of cuts) {
        // (a lane cuts a row of houses and opens a bridge's rail; a building or a court of its own keeps its whole stretch)
        if (lane && !ROWS.has(kind) && kind !== 'canal') continue;
        parts = parts.flatMap(([p, q, ep, eq]) => {
          if (d <= p || c >= q) return [[p, q, ep, eq]];
          const o = [];
          if (c - p > 2.2) o.push([p, c, ep, true]);
          if (q - d > 2.2) o.push([d, q, true, eq]);
          return o;
        });
      }
      for (const [p, q, e0, e1] of parts) {
        const base = { side, sg, kind, s0: p, s1: q, end0: e0, end1: e1, known: known || null };
        if (!ROWS.has(kind)) {
          let f = 0;
          for (let i = Math.floor(p / ds); i <= Math.floor(q / ds); i++) f = Math.max(f, walkEnd(i % N));
          f += 0.3;
          // (the paving goes right up to what the map has standing there)
          if (!OPEN.has(kind)) for (let i = Math.floor(p / ds); i < Math.floor(q / ds); i++) {
            const j = i % N;
            front[side][j] = H.k[j] >= 0 && H.d[j] < walkEnd(j) + 16 ? Math.max(H.d[j], walkEnd(j)) : f;
          }
          out.push({ ...base, f, floors: floors?.[0] || 0, seed: Math.round(p) });
          continue;
        }
        // the row's buildings: where the map draws them, their own ends; between, shophouses
        for (const [u, v, k] of pieces(H, p / ds, q / ds, walkEnd)) {
          const rnd = mulberry32(Math.round(u * 7 + v) + (sg > 0 ? 50000 : 0));
          const bd = k >= 0 ? geo.buildings[k] : null;
          let we = 0;
          for (let i = u; i <= v; i++) we = Math.max(we, walkEnd(i % N));
          // (how far back from the footpath the map has it: up to 2 m of extra paving is kept)
          const d = k >= 0 ? median(H.d.slice(u, v + 1)) - we : 0.2;
          const f = we + Math.min(known?.deep ? 9 : 1.8, Math.max(0.12, d));
          const levels = bd?.levels > 0 ? Math.min(12, bd.levels) : 0;
          // (a long outline is several terraces: cut at whole bays, 3 to 7 at a time)
          const len = (v - u) * ds;
          let n = Math.max(1, Math.round(len / BAY));
          let s = u * ds;
          const w = len / n;
          while (n > 0) {
            let take = n <= 8 ? n : 3 + Math.floor(rnd() * 5);
            if (n - take < 3) take = n;
            if (kind === 'neon' && take > 5) take = 3 + Math.floor(rnd() * 2);
            n -= take;
            const s1 = s + take * w;
            const fl = levels || floors[0] + Math.floor(rnd() * (floors[1] - floors[0] + 0.999));
            const deep = share(track, s, s1, sg, f, k >= 0 ? Math.min(24, Math.max(9, H.back[k] - f)) : 12 + rnd() * 4);
            out.push({ ...base, s0: s, s1, end0: base.end0 && s < p + 0.6, end1: base.end1 && s1 > q - 0.6, bays: take, f, floors: fl, depth: deep, seed: Math.floor(rnd() * 1e6), name: bd?.name || null, mapped: k });
            for (let i = Math.floor(s / ds); i < Math.ceil(s1 / ds); i++) front[side][i % N] = f;
            s = s1;
          }
        }
      }
    }
  }
  // (a row's end beside open ground, the canal's walks, a building site, the station's court, shows
  // its side: windows in it, not a bare party wall)
  for (const l of out) if (ROWS.has(l.kind)) for (const o of out) if (o.side === l.side && (OPEN.has(o.kind) || SETBACK.has(o.kind))) {
    const m = (a, b) => Math.abs(((((a - b) % L) + L * 1.5) % L) - L / 2) < 1.8;
    if (m(l.s0, o.s1)) l.open0 = true;
    if (m(l.s1, o.s0)) l.open1 = true;
  }
  ctx.taken = hit.taken;
  ctx.hits = hit;
  ctx.lots = out.map((o) => ({ ...o, s0: wrap(o.s0, L), s1: wrap(o.s1, L), len: o.s1 - o.s0 }));
  return ctx.lots;
}
const wrap = (s, L) => ((s % L) + L) % L;
/** How deep a lot may be (m) and still leave the lap's other leg behind it the same: no house comes out through the back row's front. */
function share(track, s0, s1, sg, f, depth) {
  const N = track.N, ds = track.ds;
  // (how much room is left at d metres back, to the footpath of whatever other stretch of the lap is there)
  const room = (i, d) => {
    const x = track.x[i] - track.tz[i] * sg * (f + d), z = track.z[i] + track.tx[i] * sg * (f + d);
    let best = Infinity, bj = 0;
    for (let j = 0; j < N; j += 4) {
      const along = Math.abs(j - i);
      if (Math.min(along, N - along) * ds < 60) continue;
      const q = (track.x[j] - x) ** 2 + (track.z[j] - z) ** 2;
      if (q < best) [best, bj] = [q, j];
    }
    return Math.sqrt(best) - Math.abs(track.warpD(bj, CROSS.walkEnd)) - 0.4;
  };
  let ok = depth;
  for (const s of [s0 + 0.5, s1 - 0.5]) {
    const i = Math.round(s / ds) % N;
    if (room(i, ok) >= ok) continue;
    let a = 2, b = ok;
    for (let k = 0; k < 6; k++) {
      const m = (a + b) / 2;
      if (room(i, m) >= m) a = m;
      else b = m;
    }
    ok = Math.max(3, a);
  }
  return ok;
}
const median = (A) => {
  const b = Array.from(A).filter((v) => v > 0).sort((x, y) => x - y);
  return b.length ? b[b.length >> 1] : 0;
};

/** One row [a, b) (samples) into its pieces: [from, to, building index or -1]. */
function pieces(H, a, b, walkEnd) {
  const N = H.d.length;
  const A = Math.round(a), B = Math.round(b);
  const run = [];
  for (let i = A; i < B; i++) {
    const j = i % N;
    const k = H.k[j] >= 0 && H.d[j] < walkEnd(j) + 14 ? H.k[j] : -1;
    const last = run[run.length - 1];
    if (last && last[2] === k) last[1] = i + 1;
    else run.push([i, i + 1, k]);
  }
  // (slivers under 5 m: a gap between two outlines, a corner poking past: given to a neighbour)
  for (let again = true; again && run.length > 1; ) {
    again = false;
    for (let q = 0; q < run.length; q++) {
      if (run[q][1] - run[q][0] >= 6) continue;
      const p = run[q - 1], n = run[q + 1];
      if (p && (!n || p[1] - p[0] >= n[1] - n[0])) p[1] = run[q][1];
      else n[0] = run[q][0];
      run.splice(q, 1);
      again = true;
      break;
    }
    for (let q = 1; q < run.length; q++) if (run[q][2] === run[q - 1][2]) {
      run[q - 1][1] = run[q][1];
      run.splice(q--, 1);
    }
  }
  return run;
}

/** From every sample, square out to each side: how far the nearest mapped building's face is, which one, and each one's back. */
function rays(track, geo) {
  const N = track.N;
  const CELL = 12;
  const grid = new Map();
  const B = geo.buildings || [];
  B.forEach((b, k) => {
    if (b.kind === 'roof') return;
    const P = b.pts;
    for (let e = 0; e < P.length; e += 2) {
      const ax = P[e], az = P[e + 1], bx = P[(e + 2) % P.length], bz = P[(e + 3) % P.length];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 6));
      const seen = new Set();
      for (let t = 0; t <= n; t++) {
        const cx = Math.floor((ax + ((bx - ax) * t) / n) / CELL), cz = Math.floor((az + ((bz - az) * t) / n) / CELL);
        for (let x = cx - 1; x <= cx + 1; x++) for (let z = cz - 1; z <= cz + 1; z++) {
          const id = x + ',' + z;
          if (seen.has(id)) continue;
          seen.add(id);
          if (!grid.has(id)) grid.set(id, []);
          grid.get(id).push([k, ax, az, bx, bz]);
        }
      }
    }
  });
  const res = { taken: new Set() };
  for (const [side, sg] of [['L', -1], ['R', 1]]) {
    const d = new Float32Array(N), ks = new Int32Array(N).fill(-1), back = {};
    for (let i = 0; i < N; i++) {
      const ox = track.x[i], oz = track.z[i];
      const dx = -track.tz[i] * sg, dz = track.tx[i] * sg;
      let best = 40, bk = -1;
      for (let q = 0; q <= 40; q += CELL) {
        for (const [k, ax, az, bx, bz] of grid.get(Math.floor((ox + dx * q) / CELL) + ',' + Math.floor((oz + dz * q) / CELL)) || []) {
          const ex = bx - ax, ez = bz - az;
          const den = dx * ez - dz * ex;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((ax - ox) * ez - (az - oz) * ex) / den;
          const u = ((ax - ox) * dz - (az - oz) * dx) / den;
          if (t > 0 && t < best && u >= 0 && u <= 1) [best, bk] = [t, k];
        }
        if (bk >= 0 && best < q) break;
      }
      d[i] = best;
      ks[i] = bk;
      if (bk >= 0 && best < 24) {
        res.taken.add(bk);
        if (back[bk] === undefined) {
          let far = 0;
          const P = B[bk].pts;
          for (let e = 0; e < P.length; e += 2) far = Math.max(far, (P[e] - ox) * dx + (P[e + 1] - oz) * dz);
          back[bk] = far;
        }
      }
    }
    res[side] = { d, k: ks, back };
  }
  return res;
}

/**
 * Where the rows stop for a street or a lane on this side: [from, to] in metres along the lap. A
 * street's: its carriageway and a footpath each side; a walked lane's (the sois): its walls.
 */
function mouths(ctx, sg) {
  const { track, geo } = ctx;
  const cuts = [];
  for (const j of track.junctions || []) {
    if (j.side !== sg) continue;
    const half = j.span - 2.5 + (j.cls >= 4 ? 1.1 : 2.2);
    cuts.push([j.s - half, j.s + half]);
  }
  ctx.lanes ||= [];
  const near = {};
  for (const a of geo.alleys || []) {
    const P = a.pts;
    let was = null;
    for (let k = 0; k + 3 < P.length; k += 2) {
      const ax = P[k], az = P[k + 1], bx = P[k + 2], bz = P[k + 3];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
      for (let t = 0; t <= n; t++) {
        const x = ax + ((bx - ax) * t) / n, z = az + ((bz - az) * t) / n;
        const q = ctx.world.trackGrid.nearest(x, z, near);
        if (!q || Math.sign(q.d) !== sg) {
          was = null;
          continue;
        }
        const lim = Math.abs(track.warpD(q.i, CROSS.walkEnd)) + 1;
        const ins = Math.abs(q.d) < lim;
        if (was !== null && was !== ins) {
          const s = q.i * track.ds;
          // (not a lane running along the footpath, nor one already in a street's mouth)
          const ul = Math.hypot(bx - ax, bz - az) || 1;
          const along = Math.abs(((bx - ax) * track.tx[q.i] + (bz - az) * track.tz[q.i]) / ul);
          if (along < 0.75 && !cuts.some(([c, d]) => s > c - 3 && s < d + 3)) {
            cuts.push([s - 1.9, s + 1.9, true]);
            const into = ins ? [ax - bx, az - bz] : [bx - ax, bz - az];
            ctx.lanes.push({ s, sg, name: a.name, x, z, ux: into[0] / ul, uz: into[1] / ul, pts: P });
          }
        }
        was = ins;
      }
    }
  }
  return cuts;
}
