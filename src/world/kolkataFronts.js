import * as THREE from 'three';

/**
 * Kolkata's buildings (Park Street's track, world/parkStreet.js), built on the map's real
 * outlines by Bandung's placement (world/bandung.js buildFronts, its style.build hook) but
 * in Kolkata's own architecture, from photos of the lap (Wikimedia Commons, 2026-12-21):
 *
 *  - the mansions (Park Street, the older blocks on Chowringhee and Camac Street): four to
 *    seven storeys of limewashed plaster, white, cream, butter or ochre (now and then red
 *    brick with white trim, as the Kanak Building by the Maidan), an arcade along the
 *    footpath (square piers, a deep beam the shops' boards are fixed to, the shopfronts set
 *    back in its shade), a verandah's lattice railing over it, tall windows with green
 *    louvred shutters (the colonial facade), small balconies, a band at every floor, a heavy
 *    cornice and a balustrade, AC units in the windows and cables slung along the front; at
 *    a junction corner, a round turret with a dome (Queens Mansions has two);
 *  - the towers (Camac Street, Shakespeare Sarani, Chowringhee's south end; anything the map
 *    gives eight floors or more): a glass lobby under a concrete canopy, then glass or
 *    concrete to the map's height, Tata Centre's deep fins;
 *  - the Asiatic Society's old building on the corner of Park Street: two tall storeys, a
 *    colonnade, a balustrade;
 *  - the houses down the lanes behind (what a corner looks straight on at): three or four
 *    storeys of the same limewash in the colours the old paras are washed in (butter, salmon,
 *    pale green, sky blue), the green shutters, no arcade; never Bandung's concrete shophouse
 *    (the user, 22 Dec: the view past a corner looked generic).
 *
 * Every front is recorded (world.kolFronts) for the Christmas lights hung on them.
 */

const C = (h) => new THREE.Color(h);
const pick = (arr, rnd) => arr[Math.floor(rnd() * arr.length)];
// limewash: white, cream, butter, pale ochre, faded pink, stone
const MANSION = ['#f3efe6', '#efe6cf', '#ece0bd', '#e6d3a3', '#f5f2eb', '#e8d4c8', '#e4dccb', '#efe9da'].map(C);
// the lanes' houses: the old paras' washes, a little faded
const HOUSE = ['#e9d9a6', '#e6c4ae', '#cfdabd', '#c8d5da', '#ebdfc4', '#dcc59d', '#e3cfc4', '#efe6d0'].map(C);
const BRICK_RED = C('#a9483b');
const TOWER = ['#d9d5cc', '#cfc9bd', '#e2ddd2', '#c9bba6', '#bfc3c4'].map(C);
const GLASS = ['#a9bcc6', '#b3bdb6', '#c2bba8', '#9fb0bb'].map(C);
const SHUTTER = C('#2f5a3e');
const DOME = C('#e9e4d8');
const IRON = C('#1f2124');

export const KOL_GROUND = 4.8; // the arcade's storey
export const KOL_STOREY = 3.6;

/** What a building is: 'classical', 'tower', 'mansion', or 'house' (a lane's, behind the lap). */
function kindOf(b, floors, dress, rnd) {
  const name = b?.name || '';
  if (/Asiatic Society/i.test(name)) return 'classical';
  if (/Tata Centre|Park Center|Patton/i.test(name)) return 'tower';
  if (/Mansion/i.test(name)) return 'mansion';
  if (floors >= 8) return 'tower';
  if (dress === 'braga') return 'mansion';
  if (dress === 'office') return floors >= 6 && rnd() < 0.7 ? 'tower' : 'mansion';
  return 'house';
}

/** Floors for a building the map gives no levels (Kolkata's are taller than Bandung's). */
export function kolkataFloors(dress, area, dist, rnd) {
  if (dress === 'braga') return 4 + Math.floor(rnd() * 3); // (Park Street: four to six)
  if (dress === 'office') return area > 1200 ? 6 + Math.floor(rnd() * 5) : 4 + Math.floor(rnd() * 3);
  if (dist > 120) return 2 + Math.floor(rnd() * 3);
  return 3 + Math.floor(rnd() * 2);
}

/**
 * style.build: one Kolkata building, every one (true): Kolkata never borrows Bandung's shophouse.
 * K: bandung.js's kit (edgesOf, facesRoad, facesStreet, plainWall, wallQuad, roof, fascia).
 */
export function kolkataBuild(ctx, P, sh, floors, dress, near, b, K) {
  const { rnd } = ctx;
  const kind = kindOf(b, floors, dress, rnd);
  if (!kind) return false;
  const name = b?.name || '';
  const red = kind === 'mansion' && dress === 'office' && rnd() < 0.3;
  const wall = kind === 'tower' ? pick(TOWER, rnd) : red ? BRICK_RED.clone() : /Queens/.test(name) ? C('#efe8d6') : pick(kind === 'house' ? HOUSE : MANSION, rnd);
  const trimBase = red ? C('#f1ede4') : wall.clone().lerp(C('#ffffff'), 0.55);
  const G = kind === 'classical' ? 6.2 : KOL_GROUND;
  const STOREY = kind === 'classical' ? 6 : KOL_STOREY;
  const H = kind === 'classical' ? 12.4 : G + (floors - 1) * STOREY;
  const st = {
    kind,
    dress,
    wall,
    trim: trimBase,
    deep: wall.clone().multiplyScalar(0.68),
    key: kind === 'tower' ? (/Tata/.test(name) || rnd() < 0.45 ? 'concrete' : 'glass') : red ? 'brick' : 'colonial',
    jit: (rnd() - 0.5) * 0.06,
    G,
    STOREY,
    floors,
    fins: /Tata Centre/.test(name) || (kind === 'tower' && rnd() < 0.3),
    arcade: kind === 'mansion' && (dress === 'braga' || rnd() < 0.5),
    turret: kind === 'mansion' && floors >= 4 && (/Queens/.test(name) || rnd() < 0.55),
    twin: /Queens/.test(name),
    shop: Math.floor(rnd() * ctx.style.shops),
    glassTint: pick(GLASS, rnd),
  };
  if (st.key === 'glass') st.wall = st.glassTint;
  const edges = K.edgesOf(P);
  const road = edges.map((e) => {
    const [ax, az, bx, bz, nx, nz, L] = e;
    const r = near ? K.facesRoad(ctx, ax, az, bx, bz, nx, nz, L) : null;
    return r && L > 3 ? r : near && L > 4 && K.facesStreet(ctx, ax, az, bx, bz, nx, nz, L) ? { i: -1 } : null;
  });
  let fronts = 0;
  edges.forEach((e, k) => {
    if (!road[k]) return K.plainWall(ctx, e, H, st, near);
    fronts++;
    if (kind === 'classical') classicalFront(ctx, e, H, st, K);
    else if (kind === 'tower') towerFront(ctx, e, H, st, K, fronts);
    else mansionFront(ctx, e, H, st, K, fronts);
    (ctx.world.kolFronts ||= []).push({ e, H, G, kind, i: road[k].i });
  });
  // a turret where two fronts on different streets meet (a junction's corner)
  if (st.turret && near) {
    for (let k = 0; k < edges.length; k++) {
      const j = (k + 1) % edges.length;
      const a = road[k], c = road[j];
      if (!a || !c || a.i < 0 || c.i < 0) continue;
      const [, , bx, bz, nx, nz] = edges[k];
      const [, , , , mx, mz] = edges[j];
      if (nx * mx + nz * mz > 0.5) continue; // (not a corner: a bend in one front)
      if (Math.abs(ctx.track.deltaS(a.i * ctx.track.ds, c.i * ctx.track.ds)) < 12) continue;
      turret(ctx, bx, bz, nx + mx, nz + mz, H, st, st.twin);
      break;
    }
  }
  // the roof: flat, its parapet, the tanks (Kolkata's roofs are flat: never the hipped tiles)
  K.roof(ctx, P, sh, H, { ...st, dress: 'ruko' }, fronts > 0);
  if (kind === 'tower' && sh.area > 150) {
    // the lift room and plant on top
    const R = ctx.cb.get(sh.x, sh.z, 'plain');
    const w = Math.min(9, Math.sqrt(sh.area) * 0.35);
    R.box(sh.x, H + 1.6, sh.z, w, 3.2, w * 0.7, rnd() * Math.PI, st.wall.clone().multiplyScalar(0.85));
  }
  return true;
}

/** Frame helpers for an edge. */
function frame(e) {
  const [ax, az, bx, bz, nx, nz, L] = e;
  const tx = (bx - ax) / L, tz = (bz - az) / L;
  return {
    ry: Math.atan2(nx, nz),
    at: (u, out) => [ax + tx * u + nx * out, az + tz * u + nz * out],
    mx: (ax + bx) / 2,
    mz: (az + bz) / 2,
    tx,
    tz,
  };
}

/** The shops' boards on a front, one to every two bays, on the beam at the arcade's head. */
function boards(ctx, P, at, L, n, bw, y0, y1, out, ry, st, K, inner = 0) {
  const atlas = ctx.atlas;
  if (!atlas) return;
  for (let k = 0; k < n; k += 2) {
    const id = ctx.style.shopKey + ((st.shop + k * 5 + Math.floor(ctx.rnd() * 3)) % ctx.style.shops);
    if (!atlas.items.has(id)) continue;
    const span = bw * Math.min(2, n - k);
    if (span < 3) continue;
    K.fascia(ctx.cb, P, at, k * bw + span / 2, Math.min(span - 0.6, 7), y0, y1, out, ry, atlas.get(id), st.deep, inner);
  }
}

function mansionFront(ctx, e, H, st, K, nth) {
  const { cb, lite, rnd } = ctx;
  const [ax, az, bx, bz, nx, nz, L] = e;
  const { ry, at, mx, mz } = frame(e);
  const P = cb.get(mx, mz, 'plain');
  const G = st.G, S = st.STOREY;
  const n = Math.max(1, Math.round(L / 3.6));
  const bw = L / n;
  const upper = st.floors - 1;
  const arcade = st.arcade && L > 6;
  const AD = 2.6; // (the arcade's depth)

  // ---- the floors above: the facade's tall shuttered windows, one to a bay
  if (upper > 0) K.wallQuad(cb.get(mx, mz, st.key), ax, az, bx, bz, nx, nz, G, H, [0, 0, n / 4, upper / 3], st.wall);
  // ---- the ground storey
  if (arcade) {
    // the shopfronts back in the arcade's shade, its ceiling, the piers at the footpath, the beam
    const sx = -nx * AD, sz = -nz * AD;
    K.wallQuad(cb.get(mx, mz, 'shop'), ax + sx, az + sz, bx + sx, bz + sz, nx, nz, 0, G - 0.6, [0, 0, L / 8, (G - 0.6) / 9.6], C('#e9e3d6'));
    const [cx, cz] = at(L / 2, -AD / 2);
    P.box(cx, G - 0.55, cz, L - 0.04, 0.14, AD, ry, st.trim.clone().multiplyScalar(0.8));
    for (let k = 0; k <= n; k++) {
      const corner = k === 0 || k === n;
      // (an end one 3 cm in from the side wall's face: flush with it, the two flickered)
      const w = corner ? 0.87 : 0.7;
      const end = w / 2 + (corner ? 0.03 : 0);
      const u = Math.min(L - end, Math.max(end, k * bw));
      const [px, pz] = at(u, -0.36);
      P.box(px, (G - 1.1) / 2, pz, w, G - 1.1, 0.7, ry, st.trim);
      P.box(px, 0.25, pz, w + 0.14, 0.5, 0.84, ry, st.deep); // (its base)
      P.box(px, G - 1.2, pz, w + 0.16, 0.18, 0.86, ry, st.trim); // (its capital)
      // (the side walls of the arcade between its ends and the shops: closed at each end)
      if (corner) {
        const [ex, ez] = at(u, -AD / 2);
        P.box(ex, (G - 0.6) / 2, ez, 0.3, G - 0.6, AD, ry, st.wall);
      }
    }
    // the beam over the piers, its boards
    const [qx, qz] = at(L / 2, -0.3);
    P.box(qx, G - 0.6, qz, L - 0.03, 1.0, 0.62, ry, st.trim);
    boards(ctx, P, at, L, n, bw, G - 1.08, G - 0.14, 0.42, ry, st, K, 0);
  } else {
    // a shopfront at the footpath: glass between pilasters, its fascia over it
    K.wallQuad(cb.get(mx, mz, 'shop'), ax, az, bx, bz, nx, nz, 0, G, [0, 0, L / 8, G / 9.6], C('#ece6d8'));
    for (let k = 0; k <= n; k++) {
      const w = k === 0 || k === n ? 0.8 : 0.5;
      const [px, pz] = at(Math.min(L - w / 2, Math.max(w / 2, k * bw)), 0.12);
      P.box(px, G / 2, pz, w, G, 0.24, ry, st.trim);
    }
    boards(ctx, P, at, L, n, bw, G - 1.25, G - 0.2, 0.36, ry, st, K, 0.1);
  }

  // ---- the verandah's railing over the arcade (a lattice: rails and balusters), its floor's ledge
  {
    const [cx, cz] = at(L / 2, 0.35);
    P.box(cx, G + 0.08, cz, L - 0.04, 0.16, 0.7, ry, st.trim);
    const [rx, rz] = at(L / 2, 0.64);
    P.box(rx, G + 1.08, rz, L - 0.06, 0.1, 0.16, ry, st.trim);
    P.box(rx, G + 0.24, rz, L - 0.06, 0.08, 0.12, ry, st.trim);
    if (!lite) {
      const step = 0.3;
      for (let u = step / 2; u < L - 0.1; u += step) {
        const [px, pz] = at(u, 0.64);
        P.box(px, G + 0.66, pz, 0.06, 0.8, 0.06, ry, st.trim);
      }
      // (the lattice's crossbar half way up)
      P.box(rx, G + 0.66, rz, L - 0.06, 0.06, 0.08, ry, st.trim);
    } else {
      P.box(rx, G + 0.66, rz, L - 0.06, 0.8, 0.05, ry, st.deep);
    }
  }
  // ---- pilasters at every other bay line, bands at the floors, the cornice
  for (let k = 0; k <= n; k += 2) {
    const corner = k === 0 || k >= n - 1;
    const u = k >= n - 1 ? L : k * bw;
    const w = corner ? 0.66 : 0.42;
    const [px, pz] = at(Math.min(L - w / 2, Math.max(w / 2, u)), 0.09);
    P.box(px, (G + H) / 2 + 0.1, pz, w, H - G + 0.2, 0.18, ry, st.trim);
  }
  const band = (y, h, out, col) => {
    const [cx, cz] = at(L / 2, out / 2);
    P.box(cx, y + st.jit, cz, L - 0.03, h, out + st.jit, ry, col);
  };
  for (let f = 1; f < upper; f++) band(G + f * S - 0.1, 0.2, 0.2, st.trim);
  band(H - 0.15, 0.5, 0.62, st.trim);
  band(H - 0.5, 0.16, 0.42, st.deep);
  // ---- small balconies: every other floor from the second, every other bay, a railing round each
  if (!lite) {
    for (let f = 2; f < upper; f += 2) {
      const y = G + (f - 1) * S;
      for (let k = (f / 2) % 2; k < n; k += 2) {
        const u = (k + 0.5) * bw;
        const w = bw * 0.7;
        const [cx, cz] = at(u, 0.42);
        P.box(cx, y + 0.06, cz, w, 0.14, 0.84, ry, st.trim);
        const [fx, fz] = at(u, 0.77);
        P.box(fx, y + 1.0, fz, w, 0.08, 0.08, ry, IRON);
        for (let q = 0; q <= 6; q++) {
          const [px, pz] = at(u - w / 2 + (q / 6) * w, 0.77);
          P.box(px, y + 0.55, pz, 0.04, 0.9, 0.04, ry, IRON);
        }
      }
    }
  }
  // ---- the parapet: a balustrade of piers and balusters, its coping
  {
    const [cx, cz] = at(L / 2, 0.12);
    P.box(cx, H + 0.16, cz, L - 0.02, 0.22, 0.4, ry, st.trim);
    P.box(cx, H + 1.0, cz, L - 0.02, 0.14, 0.38, ry, st.trim);
    for (let k = 0; k <= n; k++) {
      const [px, pz] = at(Math.min(L - 0.25, Math.max(0.25, k * bw)), 0.12);
      P.box(px, H + 0.58, pz, 0.42, 0.9, 0.42, ry, st.trim);
    }
    if (!lite) {
      for (let k = 0; k < n; k++) {
        for (let j = 1; j < 7; j++) {
          const [px, pz] = at(k * bw + (j / 7) * bw, 0.12);
          P.box(px, H + 0.6, pz, 0.1, 0.66, 0.12, ry, st.trim);
        }
      }
    }
  }
  // ---- what hangs on it: AC units in the windows (a lot of them), cables along the first floor
  for (let f = 0; f < upper; f++) {
    for (let k = 0; k < n; k++) {
      if (rnd() > 0.32) continue;
      const [ux, uz] = at((k + 0.5) * bw + (rnd() < 0.5 ? -1 : 1) * bw * 0.22, 0.17);
      ctx.acs.push([ux, G + f * S + 0.55, uz, ry]);
    }
  }
  if (L > 6) {
    const strands = 2 + Math.floor(rnd() * 4);
    for (let c = 0; c < strands; c++) {
      const y = G + 1.4 + rnd() * 1.6, out = 0.9 + c * 0.06, sag = 0.3 + rnd() * 0.6;
      const span = Math.max(5, bw * 2);
      for (let u = 0.3; u < L - 0.5; u += span) {
        const u1 = Math.min(L - 0.3, u + span);
        const [x0, z0] = at(u, out), [x1, z1] = at(u1, out);
        ctx.cables.push([x0, y, z0, x1, y + (rnd() - 0.5) * 0.2, z1, sag]);
      }
    }
  }
  // (green shutters folded back by the odd window: the facade has them; a few, real, on the first floor)
  if (!lite && upper > 0) {
    for (let k = 0; k < n; k++) {
      if (rnd() > 0.3) continue;
      for (const f of [-1, 1]) {
        const [px, pz] = at((k + 0.5) * bw + f * 0.78, 0.1);
        P.box(px, G + S * 0.5, pz, 0.36, 1.9, 0.05, ry, SHUTTER);
      }
    }
  }
}

function towerFront(ctx, e, H, st, K, nth) {
  const { cb, rnd } = ctx;
  const [ax, az, bx, bz, nx, nz, L] = e;
  const { ry, at, mx, mz } = frame(e);
  const P = cb.get(mx, mz, 'plain');
  const G = st.G;
  const tile = st.key === 'glass' ? 14.4 : 12.8;
  K.wallQuad(cb.get(mx, mz, 'glass'), ax, az, bx, bz, nx, nz, 0, G, [0, 0, L / 12, 0.25], C('#d6dde0'));
  K.wallQuad(cb.get(mx, mz, st.key), ax, az, bx, bz, nx, nz, G, H, [0, 0, L / 12, (H - G) / tile], st.wall);
  // a concrete canopy over the lobby, its fascia, a board on it now and then
  const depth = 2.2;
  // (the slab ends behind its fascia: both at the same face, they flickered along its whole length)
  const [cx, cz] = at(L / 2, depth / 2 - 0.06);
  P.box(cx, G - 0.9, cz, L - 0.04, 0.24, depth - 0.12, ry, st.trim);
  const [qx, qz] = at(L / 2, depth - 0.07);
  P.box(qx, G - 1.1, qz, L - 0.02, 0.5, 0.14, ry, st.deep);
  if (L > 8 && ctx.atlas && rnd() < 0.6) {
    const id = ctx.style.shopKey + ((st.shop + nth) % ctx.style.shops);
    if (ctx.atlas.items.has(id)) K.fascia(cb, P, at, L / 2, Math.min(L * 0.5, 7), G - 0.62, G + 0.3, depth + 0.12, ry, ctx.atlas.get(id), st.deep, depth - 0.08);
  }
  // the piers at the corners, the floor slabs' edges (concrete) or the mullions (glass)
  for (const u of [0.45, L - 0.45]) {
    const [px, pz] = at(u, 0.2);
    P.box(px, H / 2, pz, 0.9, H, 0.4, ry, st.trim);
  }
  if (st.fins) {
    // deep vertical fins the whole height (Tata Centre's), a sun-breaker band at every floor
    for (let u = 1.5; u < L - 1; u += 1.5) {
      const [px, pz] = at(u, 0.35);
      P.box(px, (G + H) / 2, pz, 0.2, H - G, 0.7, ry, st.trim);
    }
    for (let y = G + 3.2; y < H - 1; y += 3.2) {
      const [px, pz] = at(L / 2, 0.3);
      P.box(px, y, pz, L - 1.8, 0.16, 0.6, ry, st.trim);
    }
  } else if (st.key === 'concrete') {
    for (let y = G + 3.2; y < H - 1; y += 3.2) {
      const [px, pz] = at(L / 2, 0.08);
      P.box(px, y, pz, L - 1.8, 0.24, 0.16, ry, st.trim);
    }
  }
  const [tx, tz] = at(L / 2, 0.1);
  P.box(tx, H + 0.5, tz, L, 1.0, 0.3, ry, st.trim);
  for (let f = 0; f < st.floors - 1; f++) {
    if (st.key === 'glass' || rnd() > 0.5) continue;
    const [ux, uz] = at(1.5 + rnd() * (L - 3), 0.2);
    ctx.acs.push([ux, G + f * 3.6 + 0.5, uz, ry]);
  }
}

/** The Asiatic Society's old building: two tall storeys, a colonnade up both, the entablature, a balustrade. */
function classicalFront(ctx, e, H, st, K) {
  const { cb } = ctx;
  const [ax, az, bx, bz, nx, nz, L] = e;
  const { ry, at, mx, mz } = frame(e);
  const P = cb.get(mx, mz, 'plain');
  K.wallQuad(cb.get(mx, mz, 'colonial'), ax, az, bx, bz, nx, nz, 0, H, [0, 0, Math.max(1, Math.round(L / 4)) / 4, H / 12], st.wall);
  const plinth = 1.0;
  const [px0, pz0] = at(L / 2, 1.2);
  P.box(px0, plinth / 2, pz0, L, plinth, 2.4, ry, st.deep.clone().lerp(st.trim, 0.4));
  const n = Math.max(2, Math.round(L / 3.4));
  const col = new THREE.CylinderGeometry(0.34, 0.4, H - plinth - 1.4, 14);
  for (let k = 0; k <= n; k++) {
    const u = 0.8 + (k / n) * (L - 1.6);
    const [cx, cz] = at(u, 1.6);
    P.addGeometry(col, new THREE.Matrix4().makeTranslation(cx, plinth + (H - plinth - 1.4) / 2, cz), st.trim);
    P.box(cx, plinth + 0.15, cz, 0.95, 0.3, 0.95, ry, st.trim);
    P.box(cx, H - 1.3, cz, 0.95, 0.2, 0.95, ry, st.trim);
  }
  col.dispose();
  // the entablature over the columns, back to the wall: its soffit covers the portico
  const [ex, ez] = at(L / 2, 1.0);
  P.box(ex, H - 0.7, ez, L, 1.2, 2.2, ry, st.trim);
  P.box(ex, H - 0.05, ez, L + 0.2, 0.18, 2.4, ry, st.deep.clone().lerp(st.trim, 0.6));
  const [bx2, bz2] = at(L / 2, 1.6);
  P.box(bx2, H + 0.1, bz2, L, 0.18, 0.5, ry, st.trim);
  P.box(bx2, H + 0.95, bz2, L, 0.14, 0.46, ry, st.trim);
  for (let u = 0.3; u < L - 0.2; u += 0.32) {
    const [qx, qz] = at(u, 1.6);
    P.box(qx, H + 0.52, qz, 0.12, 0.72, 0.14, ry, st.trim);
  }
  ctx.world.occ?.markRect?.(px0, pz0, L, 2.6, ry, 3);
}

/** A round turret on a corner: a drum the building's height, its windows, a cornice, the dome and its lantern. */
function turret(ctx, x, z, nx, nz, H, st, twin) {
  const { cb } = ctx;
  const l = Math.hypot(nx, nz) || 1;
  nx /= l;
  nz /= l;
  const R = 2.6;
  const cx = x - nx * (R * 0.5), cz = z - nz * (R * 0.5);
  const drum = new THREE.CylinderGeometry(R, R, H - st.G, 20, 1, true);
  // (the facade's windows round it: its UVs to the facade's bays and floors)
  const uv = drum.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * ((2 * Math.PI * R) / 12), uv.getY(k) * ((H - st.G) / 12));
  cb.get(cx, cz, st.key).addGeometry(drum, new THREE.Matrix4().makeTranslation(cx, (H + st.G) / 2, cz), st.wall);
  drum.dispose();
  const P = cb.get(cx, cz, 'plain');
  const ring = (y, r, h) => {
    const g = new THREE.CylinderGeometry(r, r, h, 20);
    P.addGeometry(g, new THREE.Matrix4().makeTranslation(cx, y, cz), st.trim);
    g.dispose();
  };
  ring(st.G + 0.1, R + 0.15, 0.3);
  for (let f = 1; f < st.floors - 1; f++) ring(st.G + f * st.STOREY - 0.1, R + 0.08, 0.2);
  ring(H - 0.1, R + 0.35, 0.5);
  // a drum above the roof, the dome, the lantern (Queens Mansions: twin domes, one each side of the corner)
  const domes = twin ? [[-1, 0.62], [1, 0.62]] : [[0, 1]];
  for (const [side, s] of domes) {
    const ox = cx + -nz * side * R * 0.9, oz = cz + nx * side * R * 0.9;
    const r = R * 0.62 * s + (twin ? 0.2 : 0);
    const d1 = new THREE.CylinderGeometry(r, r, 1.6, 16);
    P.addGeometry(d1, new THREE.Matrix4().makeTranslation(ox, H + 0.8, oz), st.trim);
    d1.dispose();
    const dome = new THREE.SphereGeometry(r * 1.05, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    P.addGeometry(dome, new THREE.Matrix4().makeTranslation(ox, H + 1.6, oz).multiply(new THREE.Matrix4().makeScale(1, 1.15, 1)), DOME);
    dome.dispose();
    P.box(ox, H + 1.6 + r * 1.2 + 0.3, oz, 0.4, 0.7, 0.4, 0, DOME);
    P.box(ox, H + 1.6 + r * 1.2 + 0.85, oz, 0.08, 0.5, 0.08, 0, IRON);
    // (the columns round the drum: six)
    for (let q = 0; q < 6; q++) {
      const a = (q / 6) * Math.PI * 2;
      P.box(ox + Math.cos(a) * (r + 0.08), H + 0.8, oz + Math.sin(a) * (r + 0.08), 0.18, 1.6, 0.18, 0, st.trim);
    }
  }
}
