import { capture, recordGeometry, stopRecording } from '../core/GeoBuilder.js';
import { openWall, surfaceAt } from './corridor.js';
import { knock, hitShare } from '../vehicles/Vehicle.js';
import { wrapAngle } from '../track/Track.js';

/**
 * Everything an auto can run into beside the road: the city's builders
 * hand over every box and post they place near the race road (see
 * capture in GeoBuilder.js), trees are added as their trunks, and props
 * that can be knocked down (lamp posts, signs, bins, carts, bus stops…)
 * are recorded as breakables.
 *
 * Colliders are footprints on the ground with a height range: circles
 * (posts, trunks, piers) and turned boxes. Autos are two circles each, as
 * in collideVehicles. A breakable stands firm against a nudge and gives
 * way to a hit whose speed into it is over its `strength`: the auto
 * ploughs on, losing the share of that speed its `mass` says, and the
 * prop's own geometry is folded away in the city's merged meshes (the
 * Wreckage drops a copy of it that falls over).
 */

/** How each material answers a hit: bounce, scrape, and what flies off it. */
export const MATERIALS = {
  metal: { bounce: 0.2, rub: 0.25 },
  // (steel, each its own sound: see METAL_HITS in core/audio.js)
  pole: { bounce: 0.2, rub: 0.25 },
  barricade: { bounce: 0.28, rub: 0.2 },
  sheet: { bounce: 0.22, rub: 0.2 },
  frame: { bounce: 0.2, rub: 0.25 },
  concrete: { bounce: 0.12, rub: 0.35 },
  stone: { bounce: 0.12, rub: 0.35 },
  wood: { bounce: 0.18, rub: 0.3 },
  glass: { bounce: 0.15, rub: 0.2 },
  plastic: { bounce: 0.3, rub: 0.2 },
  // (a hedge on a median, Gurugram's: it pushes nobody, it goes down under whoever drives into it)
  plant: { bounce: 0, rub: 0 },
};

export const METALS = new Set(['metal', 'pole', 'barricade', 'sheet', 'frame']);

const CELL = 4; // m: the collision grid
const POLE_CELL = 8; // m: the grid of what trees keep clear of
/**
 * Into something that doesn't give way, nose first, at least this fast
 * (m/s, ~72 km/h, the speed into it): the auto goes over (Crashes.slam).
 */
export const SLAM_SPEED = 20;
export const SLAM_HEAD = 0.75; // (nose first: cos of the angle between its heading and the hit)
/**
 * m: half a solid's longer side (a round one's radius) from which it is a wall, not a thing (a face longer
 * than an auto): a building's front, a long wall's box. An auto hitting one slides
 * along it as off the road's own walls, no spin (a player's email, 15 Dec 2026);
 * posts, trunks, piers and anything smaller still knock it round.
 */
export const WALL_FACE = 2;
const KEY = (ix, iz) => (ix + 4096) * 8192 + (iz + 4096);
const REACH = 0.95; // the biggest collision circle a vehicle has (a police jeep's; an auto's is 0.74)
const BODY_Y0 = 0.15; // an auto's body, above the ground under it
const BODY_Y1 = 1.9;

export class Solids {
  /** track: the race track, already given its corridor flags (buildRoad, findJunctions). */
  constructor(track) {
    this.track = track;
    this.colliders = [];
    this.cells = new Map();
    this.breakables = [];
    this.events = [];
    this.rec = null;
    this.glows = null; // the lamps' glow sprites (setGlows)
    this.poles = new Map(); // whatever stands tall and thin, by grid cell (see pole)
    this._samples = sampleGrid(track);
  }

  // ------------------------------------------------------------- building
  /** From now until endCapture(), whatever the builders place near the road is solid. */
  beginCapture(material = 'concrete') {
    this.mat = material;
    capture.fn = (b, cx, cz, hx, hz, ry, y0, y1, round) => this._capture(cx, cz, hx, hz, ry, y0, y1, round);
  }

  endCapture() {
    capture.fn = null;
  }

  /** The material later captures are made of (until the next call). */
  material(m) {
    this.mat = m;
  }

  /**
   * Build something without its every box becoming a collider (a fruit
   * cart's heap of fruit): offer() its footprint instead.
   */
  quiet(build) {
    const fn = capture.fn;
    capture.fn = null;
    try {
      return build();
    } finally {
      capture.fn = fn;
    }
  }

  _capture(cx, cz, hx, hz, ry, y0, y1, round) {
    if (y1 > 3 && Math.max(hx, hz) < 1.7) this.pole(cx, cz, Math.max(hx, hz));
    this.offer(cx, cz, hx, hz, ry, y0, y1, round, this.mat);
  }

  /**
   * Something up where a tree's crown spreads: a lamp, a gantry's leg or
   * beam, a signal mast, a hoarding. Trees are planted after them and keep
   * clear (poleNear), so nothing stands up through a tree.
   */
  pole(x, z, r = 0.3) {
    const k = KEY(Math.floor(x / POLE_CELL), Math.floor(z / POLE_CELL));
    let list = this.poles.get(k);
    if (!list) this.poles.set(k, (list = []));
    list.push(x, z, r);
  }

  /** Does anything tall stand within r of (x, z)? */
  poleNear(x, z, r) {
    const reach = Math.ceil((r + 2) / POLE_CELL);
    const ci = Math.floor(x / POLE_CELL);
    const cj = Math.floor(z / POLE_CELL);
    for (let i = ci - reach; i <= ci + reach; i++) {
      for (let j = cj - reach; j <= cj + reach; j++) {
        const list = this.poles.get(KEY(i, j));
        if (!list) continue;
        for (let k = 0; k < list.length; k += 3) {
          const rr = r + list[k + 2];
          const dx = list[k] - x;
          const dz = list[k + 1] - z;
          if (dx * dx + dz * dz < rr * rr) return true;
        }
      }
    }
    return false;
  }

  /**
   * A footprint (as capture's) made solid if an auto could reach it; a
   * box or post recorded as part of a breakable belongs to it.
   */
  offer(cx, cz, hx, hz, ry, y0, y1, round, mat) {
    if (y1 - y0 < 0.05 || !this._nearRoad(cx, cz, hx, hz, ry, y0, y1, round)) return null;
    const shape = round ? this.circle(cx, cz, hx, y0, y1, mat) : this.box(cx, cz, hx, hz, ry, y0, y1, mat);
    if (this.rec) this.rec.shapes.push(shape);
    return shape;
  }

  /**
   * Is any of this footprint where an auto could be, at a height its body
   * could reach? Tests the centre, the corners and the edge midpoints
   * against every stretch of road near them (a flyover passes over the
   * road below it: each is checked at its own height).
   */
  _nearRoad(cx, cz, hx, hz, ry, y0, y1, round) {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const pts = round ? [[0, 0], [hx, 0], [-hx, 0], [0, hx], [0, -hx]] : [[0, 0], [hx, hz], [-hx, hz], [hx, -hz], [-hx, -hz], [hx, 0], [-hx, 0], [0, hz], [0, -hz]];
    const tr = this.track;
    for (const [lx, lz] of pts) {
      const x = cx + lx * c + lz * s;
      const z = cz - lx * s + lz * c;
      const hit = this._samples.each(x, z, (i, d) => {
        // (a little past the wall: what stands on the kerb, an auto scraping along it sounds out)
        const wall = openWall(tr, i, d < 0 ? -1 : 1) + (tr.elevated[i] || tr.sunk?.[i] ? 0.3 : 1.2);
        if (Math.abs(d) > wall) return false;
        const g = tr.y[i] + surfaceAt(tr, i, d);
        return y1 > g + 0.3 && y0 < g + BODY_Y1 + 0.3;
      });
      if (hit) return true;
      // or on a shortcut's lane, out over its verge to the house fronts or the railings
      for (const sc of tr.shortcuts || []) {
        if (!sc.covers(x, z, 1.2)) continue;
        const g = sc.groundAt(sc._pr.d);
        if (y1 > g + 0.3 && y0 < g + BODY_Y1 + 0.3) return true;
      }
    }
    return false;
  }

  /** A turned box: centre (x, z), half sizes hx (local x), hz (local z), turned ry, heights y0..y1. */
  box(x, z, hx, hz, ry, y0, y1, mat = 'concrete', br = -1) {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    // (its extent on the ground, for the grid)
    const ex = Math.abs(hx * c) + Math.abs(hz * s);
    const ez = Math.abs(hx * s) + Math.abs(hz * c);
    return this._add({ round: false, x, z, hx, hz, c, s, y0, y1, mat, br, ex, ez });
  }

  circle(x, z, r, y0, y1, mat = 'concrete', br = -1) {
    return this._add({ round: true, x, z, hx: r, hz: r, c: 1, s: 0, y0, y1, mat, br, ex: r, ez: r });
  }

  _add(col) {
    col.id = this.colliders.length;
    this.colliders.push(col);
    const m = REACH + 0.2;
    const i0 = Math.floor((col.x - col.ex - m) / CELL);
    const i1 = Math.floor((col.x + col.ex + m) / CELL);
    const j0 = Math.floor((col.z - col.ez - m) / CELL);
    const j1 = Math.floor((col.z + col.ez + m) / CELL);
    // (a huge footprint is a wall of buildings: only its corridor-side cells matter, but they're few)
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 4000) return col;
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const k = KEY(i, j);
        let list = this.cells.get(k);
        if (!list) this.cells.set(k, (list = []));
        list.push(col.id);
      }
    }
    return col;
  }

  /**
   * Record a prop that can be knocked down: everything the builders add
   * until end() is its geometry, and the boxes among it its colliders.
   * spec: { kind, mat, strength (m/s), mass (share of the hit speed it
   * costs), x, y, z (its foot), ry, colors (for the bits that fly off),
   * lamp (it lights the street: goes dark) }.
   */
  begin(spec) {
    this.rec = { ...spec, shapes: [], glows: [] };
    recordGeometry();
  }

  /** A glow sprite (by index) that belongs to the prop being recorded. */
  glow(index) {
    this.rec?.glows.push(index);
  }

  /** Finish recording a breakable (returns it, or null if nothing was built). */
  end() {
    const r = this.rec;
    this.rec = null;
    const ranges = stopRecording();
    // (out of every auto's reach, on a flyover's parapet say: just scenery)
    if (!r || !r.shapes.length) return null;
    const br = { ...r, id: this.breakables.length, ranges, broken: false };
    for (const sh of br.shapes) sh.br = br.id;
    this.breakables.push(br);
    return br;
  }

  /** The lamps' glow sprites (a THREE.Points): a broken lamp's glow goes out. */
  setGlows(points) {
    this.glows = points;
  }

  /** Faces across the footpath where the corridor narrows (buildCorridor's steps). */
  addSteps(steps) {
    const tr = this.track;
    const fr = {};
    for (const st of steps) {
      tr.frameAt(st.s, fr);
      const d = st.side * (st.d0 + st.d1) * 0.5;
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      // across the road: local x along the right vector, local z along the road
      this.box(x, z, (st.d1 - st.d0) * 0.5, 0.25, Math.atan2(-fr.rz, fr.rx), fr.y - 1, fr.y + 3, 'concrete');
    }
  }

  // --------------------------------------------------------------- racing
  /**
   * After an auto's physics step: push it out of anything solid, knock
   * down whatever it hit hard enough. v: a Vehicle; dt: its step, s.
   */
  collide(v, dt = 1 / 120) {
    const R = v.radius;
    const off = v.circleOffset;
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const yLo = v.pos.y + BODY_Y0;
    const yHi = v.pos.y + BODY_Y1;
    for (const ca of CIRCLES) {
      let cx = v.pos.x + fx * off * ca;
      let cz = v.pos.z + fz * off * ca;
      const list = this.cells.get(KEY(Math.floor(cx / CELL), Math.floor(cz / CELL)));
      if (!list) continue;
      for (let k = 0; k < list.length; k++) {
        const col = this.colliders[list[k]];
        if (col.y1 < yLo || col.y0 > yHi) continue;
        const br = col.br >= 0 ? this.breakables[col.br] : null;
        if (br?.broken) continue;
        if (!contact(col, cx, cz, R)) continue;
        const nx = _c.nx;
        const nz = _c.nz;
        const vn = v.vx * nx + v.vz * nz; // < 0: moving into it
        if (col.mat === 'plant') {
          if (!br || (-vn < br.strength && _c.pen < 0.3)) continue;
          v.vx *= 1 - br.mass;
          v.vz *= 1 - br.mass;
          this._break(br, v, Math.max(-vn, 2));
          continue;
        }
        if (br && -vn >= br.strength) {
          // it gives way: the auto ploughs through, slowed by its weight
          v.vx -= nx * vn * br.mass;
          v.vz -= nz * vn * br.mass;
          this._break(br, v, -vn);
          continue;
        }
        const M = MATERIALS[col.mat] || MATERIALS.concrete;
        v.pos.x += nx * _c.pen;
        v.pos.z += nz * _c.pen;
        cx += nx * _c.pen;
        cz += nz * _c.pen;
        if (vn < 0) {
          const hit = hitShare(-vn, Math.hypot(v.vx, v.vz));
          const j = -vn * (1 + M.bounce);
          v.vx += nx * j;
          v.vz += nz * j;
          const tx = -nz;
          const tz = nx;
          if (Math.max(col.hx, col.hz) >= WALL_FACE) {
            // a wall's face (WALL_FACE): as off the road's own walls (Vehicle.step), however hard it
            // went in, no knock; it scrapes along it, the nose turned back along it, and drives on
            // (a scrub each frame it touched ground an auto pressed along it to a stop)
            const fric = Math.min(1, (1.6 - vn * 0.35) * dt);
            v.vx *= 1 - fric;
            v.vz *= 1 - fric;
            const way = Math.sign(fx * tx + fz * tz) || 1;
            const along = Math.atan2(tx * way, tz * way);
            v.heading = wrapAngle(v.heading + wrapAngle(along - v.heading) * Math.min(1, 4 * dt));
          } else {
            // the sliding part scrubs against it
            const vt = v.vx * tx + v.vz * tz;
            const rub = Math.min(Math.abs(vt), j * M.rub) * Math.sign(vt);
            v.vx -= tx * rub;
            v.vz -= tz * rub;
            // struck where it met it (the front or back circle, on the side facing it): off its
            // middle it slews round, a hard one breaks its tyres loose so it slides (Vehicle.knock:
            // the user's call, 2026-12-06, it only ever bounced straight back); a brush only rubs
            knock(v, fx * off * ca - nx * R, fz * off * ca - nz * R, nx, nz, j, hit);
          }
          if (-vn > v.solidImpact) {
            v.solidImpact = -vn;
            v.solidMat = col.mat;
            v.solidAt.set(cx - nx * R, v.pos.y + 0.6, cz - nz * R);
          }
          // head-on into it, flat out: too much for a three-wheeler to shrug off
          if (ca > 0 && -vn >= SLAM_SPEED && -(fx * nx + fz * nz) > SLAM_HEAD && -vn > v.slam) {
            v.slam = -vn;
            v.slamN.set(nx, nz);
          }
        }
        // still pressed against it: grinding along (sparks, the scrape)
        v.solidTimer = 0.12;
        v.solidSide.set(-nx, -nz);
        v.solidMatNow = col.mat;
      }
    }
  }

  /**
   * How near vehicle `v` is to anything solid (race/NitroEarn.js: a near miss
   * with a pole, a pillar, a barrier): 0 nothing within `margin` m of its body,
   * 1 within it, 2 touching. inside: only what stands inside the drivable width
   * (a pillar, a pole on the footpath, a prop in the road), never the wall line
   * at the road's edge and the posts, parapets and merlons along it (the user,
   * 11 Dec: near misses "through the road edges", one a post along a parapet).
   */
  near(v, margin, inside = false) {
    const R = v.radius;
    const off = v.circleOffset;
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const yLo = v.pos.y + BODY_Y0;
    const yHi = v.pos.y + BODY_Y1;
    let out = 0;
    for (const ca of CIRCLES) {
      const cx = v.pos.x + fx * off * ca;
      const cz = v.pos.z + fz * off * ca;
      const ci = Math.floor(cx / CELL);
      const cj = Math.floor(cz / CELL);
      for (let i = ci - 1; i <= ci + 1; i++) {
        for (let j = cj - 1; j <= cj + 1; j++) {
          const list = this.cells.get(KEY(i, j));
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const col = this.colliders[list[k]];
            if (col.y1 < yLo || col.y0 > yHi) continue;
            if (col.br >= 0 && this.breakables[col.br].broken) continue;
            if (col.mat === 'plant' || (inside && this._atEdge(col))) continue;
            if (!contact(col, cx, cz, R + margin)) continue;
            if (_c.pen > margin) return 2;
            out = 1;
          }
        }
      }
    }
    return out;
  }

  /**
   * Does this collider stand on the road's edge or past it (its centre within
   * 0.9 m of the corridor's wall line, or off the road altogether)? Worked out
   * once per collider, from the road's nearest stretch.
   */
  _atEdge(col) {
    if (col.edge !== undefined) return col.edge;
    const tr = this.track;
    let best = Infinity;
    let edge = true;
    this._samples.each(col.x, col.z, (i, d) => {
      const a = Math.abs(d);
      if (a < best) {
        best = a;
        edge = a > openWall(tr, i, d < 0 ? -1 : 1) - 0.9;
      }
      return false;
    });
    return (col.edge = edge);
  }

  /** Would a body of radius r (m) fit at (x, z), standing on ground at height y? For a driver looking ahead. */
  clearAt(x, z, y, r) {
    const list = this.cells.get(KEY(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return true;
    for (let k = 0; k < list.length; k++) {
      const col = this.colliders[list[k]];
      if (col.y1 < y + BODY_Y0 || col.y0 > y + BODY_Y1) continue;
      if (col.mat === 'plant' || (col.br >= 0 && this.breakables[col.br].broken)) continue;
      if (contact(col, x, z, r)) return false;
    }
    return true;
  }

  /**
   * An auto this browser doesn't drive (a friend's, or a tumbling wreck)
   * knocks down what it runs into, but nothing pushes it about.
   */
  touch(v, speed) {
    if (speed < 1.5) return;
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    for (const ca of CIRCLES) {
      const cx = v.pos.x + fx * v.circleOffset * ca;
      const cz = v.pos.z + fz * v.circleOffset * ca;
      const list = this.cells.get(KEY(Math.floor(cx / CELL), Math.floor(cz / CELL)));
      if (!list) continue;
      for (let k = 0; k < list.length; k++) {
        const col = this.colliders[list[k]];
        if (col.br < 0 || col.y1 < v.pos.y + BODY_Y0 || col.y0 > v.pos.y + BODY_Y1) continue;
        const br = this.breakables[col.br];
        if (br.broken || !contact(col, cx, cz, v.radius)) continue;
        const into = -(v.vx * _c.nx + v.vz * _c.nz);
        if (into >= br.strength * 0.8 || speed >= br.strength * 1.5) this._break(br, v, Math.max(into, speed * 0.6));
      }
    }
  }

  /** What the nearest thing within r of (x, z) is made of (still standing), or null. */
  matNear(x, z, r) {
    const seen = new Set();
    let best = null;
    let bestD = Infinity;
    const reach = Math.ceil(r / CELL);
    const ci = Math.floor(x / CELL);
    const cj = Math.floor(z / CELL);
    for (let i = ci - reach; i <= ci + reach; i++) {
      for (let j = cj - reach; j <= cj + reach; j++) {
        for (const id of this.cells.get(KEY(i, j)) || []) {
          if (seen.has(id)) continue;
          seen.add(id);
          const col = this.colliders[id];
          if (col.br >= 0 && this.breakables[col.br].broken) continue;
          if (!contact(col, x, z, r)) continue;
          if (r - _c.pen < bestD) {
            bestD = r - _c.pen;
            best = col.mat;
          }
        }
      }
    }
    return best;
  }

  /** Knock a breakable down (by auto `v`, hitting it at `speed` m/s). */
  _break(br, v, speed) {
    br.broken = true;
    this._fold(br, true);
    if (br.glows.length && this.glows) {
      const col = this.glows.geometry.attributes.color;
      br.savedGlow ??= br.glows.map((g) => [col.getX(g), col.getY(g), col.getZ(g)]);
      for (const g of br.glows) col.setXYZ(g, 0, 0, 0);
      col.needsUpdate = true;
    }
    br.onBreak?.();
    this.events.push({ type: 'break', br, v, speed, vx: v.vx, vz: v.vz });
  }

  /**
   * Fold a prop's geometry away in the merged city meshes (every vertex
   * onto its first: its triangles vanish), or back out again.
   */
  _fold(br, away) {
    for (const r of br.ranges) {
      const mesh = r.b.mesh;
      if (!mesh) continue;
      const attr = mesh.geometry.attributes.position;
      const a = attr.array;
      const k0 = r.v0 * 3;
      const k1 = r.v1 * 3;
      if (away) {
        r.saved ??= a.slice(k0, k1);
        const [x, y, z] = [a[k0], a[k0 + 1], a[k0 + 2]];
        for (let k = k0; k < k1; k += 3) {
          a[k] = x;
          a[k + 1] = y;
          a[k + 2] = z;
        }
      } else if (r.saved) a.set(r.saved, k0);
      else continue;
      attr.addUpdateRange(k0, k1 - k0);
      attr.needsUpdate = true;
    }
  }

  /** Everything back up for a new race. */
  reset() {
    let glowsTouched = false;
    for (const br of this.breakables) {
      if (!br.broken) continue;
      br.broken = false;
      this._fold(br, false);
      br.onReset?.();
      if (br.savedGlow && this.glows) {
        const col = this.glows.geometry.attributes.color;
        br.glows.forEach((g, k) => col.setXYZ(g, ...br.savedGlow[k]));
        glowsTouched = true;
      }
    }
    if (glowsTouched) this.glows.geometry.attributes.color.needsUpdate = true;
    this.events.length = 0;
  }

  /**
   * Is the straight line from a to b clear of everything solid here (a
   * camera's view of an auto, say)? Knocked-down props don't count.
   */
  clearLine(ax, ay, az, bx, by, bz) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8);
    for (let k = 1; k < n; k++) {
      const f = k / n;
      const x = ax + (bx - ax) * f;
      const y = ay + (by - ay) * f;
      const z = az + (bz - az) * f;
      const list = this.cells.get(KEY(Math.floor(x / CELL), Math.floor(z / CELL)));
      if (!list) continue;
      for (const id of list) {
        const col = this.colliders[id];
        if (col.y1 < y || col.y0 > y || col.mat === 'plant' || (col.br >= 0 && this.breakables[col.br].broken)) continue;
        if (contact(col, x, z, 0.25)) return false;
      }
    }
    return true;
  }

  /** The events since the last call ('break'). */
  drain() {
    const out = this.events.slice();
    this.events.length = 0;
    return out;
  }

  /** How many breakables are down. */
  get brokenCount() {
    let n = 0;
    for (const br of this.breakables) if (br.broken) n++;
    return n;
  }
}

const CIRCLES = [-1, 1];
const _c = { nx: 0, nz: 0, pen: 0 };

/**
 * Circle (cx, cz, R) against a collider: fills _c with the normal from the
 * collider out to the circle, and how deep they overlap. False if apart.
 */
function contact(col, cx, cz, R) {
  const dx = cx - col.x;
  const dz = cz - col.z;
  if (col.round) {
    const rr = R + col.hx;
    const d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) return false;
    const d = Math.sqrt(d2);
    if (d < 1e-6) {
      _c.nx = 1;
      _c.nz = 0;
    } else {
      _c.nx = dx / d;
      _c.nz = dz / d;
    }
    _c.pen = rr - d;
    return true;
  }
  // into the box's frame: local x = (c, -s), local z = (s, c)
  const lx = dx * col.c - dz * col.s;
  const lz = dx * col.s + dz * col.c;
  if (Math.abs(lx) > col.hx + R || Math.abs(lz) > col.hz + R) return false;
  const qx = Math.max(-col.hx, Math.min(col.hx, lx));
  const qz = Math.max(-col.hz, Math.min(col.hz, lz));
  const ex = lx - qx;
  const ez = lz - qz;
  const d2 = ex * ex + ez * ez;
  let nlx;
  let nlz;
  if (d2 > 1e-12) {
    if (d2 >= R * R) return false;
    const d = Math.sqrt(d2);
    nlx = ex / d;
    nlz = ez / d;
    _c.pen = R - d;
  } else {
    // the centre is inside: out the nearest face
    const px = col.hx - Math.abs(lx);
    const pz = col.hz - Math.abs(lz);
    if (px < pz) {
      nlx = lx < 0 ? -1 : 1;
      nlz = 0;
      _c.pen = R + px;
    } else {
      nlx = 0;
      nlz = lz < 0 ? -1 : 1;
      _c.pen = R + pz;
    }
  }
  _c.nx = nlx * col.c + nlz * col.s;
  _c.nz = -nlx * col.s + nlz * col.c;
  return true;
}

/**
 * Track samples bucketed on a grid, to find every stretch of road near a
 * point (two, where one passes over the other): each(x, z, fn) calls
 * fn(i, d) for each sample i whose cross-section the point is on (d: its
 * lateral offset) until fn returns true.
 */
function sampleGrid(track) {
  const G = 10;
  const cells = new Map();
  for (let i = 0; i < track.N; i++) {
    const k = KEY(Math.floor(track.x[i] / G), Math.floor(track.z[i] / G));
    let list = cells.get(k);
    if (!list) cells.set(k, (list = []));
    list.push(i);
  }
  const ds = track.ds;
  return {
    each(x, z, fn) {
      const ci = Math.floor(x / G);
      const cj = Math.floor(z / G);
      for (let di = -2; di <= 2; di++) {
        for (let dj = -2; dj <= 2; dj++) {
          const list = cells.get(KEY(ci + di, cj + dj));
          if (!list) continue;
          for (const i of list) {
            const dx = x - track.x[i];
            const dz = z - track.z[i];
            const t = dx * track.tx[i] + dz * track.tz[i];
            if (t < -ds * 0.9 || t > ds * 0.9) continue;
            if (fn(i, dx * -track.tz[i] + dz * track.tx[i])) return true;
          }
        }
      }
      return false;
    },
  };
}
