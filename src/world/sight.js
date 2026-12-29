/**
 * What can be seen from where. Down a street most of a city is behind the fronts along it: two
 * thirds of what a frame drew had not a single pixel on the screen. So for every ten metres of a
 * lap it is worked out ahead of time (npm run sight: world/sightBake.js, with the graphics card's
 * own occlusion queries, from every place on the road a camera follows an auto at) which of the
 * city's pieces and which stretches of the road show at all, and kept in a small file per track
 * and build (sight/<track>-<lite|high|full>.bin, 10 to 80 kB: a phone's city, a phone's with High detail,
 * a computer's). World._cullFogged leaves the rest undrawn.
 *
 * It never hides what it doesn't know. A piece is known by its name, its corners and its place; one
 * that the file hasn't got is always drawn; if anything that hides others is missing or has changed
 * (a street rebuilt since, an event's dressing), the file isn't used at all. Nor is it anywhere but
 * over the road at an auto's height: in a shortcut, on a long jump, in a free camera, all is drawn.
 */
const FILES = import.meta.glob('./sight/*.bin', { query: '?url', import: 'default' });
export const STEP = 10; // m of the lap to a cell
export const LOW = 0.5, HIGH = 6.2; // the camera's height over the road that it holds for
const NEAR = 2; // m: how far a piece may be from where the file has it
const LIKE = 0.5; // and, in a browser of other arithmetic, how far from its number of corners (and twice as far from its place)

/**
 * This browser's arithmetic in a number. Much of a street's small dressing (which curtains are drawn, which
 * wall is patched) is rolled from sines, and Safari's differ from Chrome's in their last digit: the same
 * towers, other curtains. A file says whose it was made with: with the same, a piece must be as it was
 * to the last corner; with another's, of that name and in that place.
 */
export function arithmetic() {
  let h = 0;
  for (let k = 1; k < 300; k++) for (const v of [Math.sin(k * 127.1 + k * k * 3.7), Math.cos(k * 311.7), Math.pow(k / 300, 1.7), Math.hypot(k, k / 7) / 400]) h = (h * 31 + (Math.floor(Math.abs(v) * 2 ** 52) % 268435456)) % 268435456;
  return h;
}

/**
 * The meshes it can be about: what stays put (a crowd or the trees, chosen again as you pass, are not). Nor a
 * mountainside (terrain.js): its shader draws it nearer than it is and leaves out the roads and the tunnel.
 */
const MOUNTAIN = /^ground:(near|fine|coarse|far)$/;
export const canHide = (o) => !!o.isMesh && !MOUNTAIN.test(o.name) && !o.isSkinnedMesh && !Array.isArray(o.material) && (!o.isInstancedMesh || (o.frustumCulled && o.instanceMatrix.usage === STATIC && o.name !== 'signal-lamps'));
const STATIC = 35044; // (THREE.StaticDrawUsage)
/** What a piece is told by: its corners, and its triangles' (how many there are of it, too). */
export const count = (o) => [o.geometry.attributes.position?.count || 0, (o.geometry.index?.count || 0) * 4096 + (o.isInstancedMesh ? o.count % 4096 : 0)];

/** build: 'lite', 'high' or 'full'. */
export async function loadSight(track, build) {
  const at = FILES[`./sight/${track.layout.id}-${build}.bin`];
  if (!at) return null;
  try {
    const r = await fetch(await at());
    return r.ok ? new Sight(await r.arrayBuffer()) : null;
  } catch {
    return null; // (offline, or no such file: everything is drawn)
  }
}

export class Sight {
  constructor(buf) {
    const b = new Uint8Array(buf);
    let p = 0;
    const u = () => {
      let v = 0, m = 1, c;
      do {
        c = b[p++];
        v += (c & 127) * m;
        m *= 128;
      } while (c & 128);
      return v;
    };
    const z = () => {
      const v = u();
      return v & 1 ? -(v + 1) / 2 : v / 2;
    };
    const cells = (this.cells = u());
    this.sums = u();
    const runs = () => {
      const see = new Uint8Array(cells);
      let at = 0;
      for (let n = u(); n > 0; n--) {
        at += u();
        const l = u();
        see.fill(1, at, at + l);
        at += l;
      }
      return see;
    };
    const names = Array.from({ length: u() }, () => {
      const l = u();
      const s = new TextDecoder().decode(b.subarray(p, p + l));
      p += l;
      return s;
    });
    this.pieces = Array.from({ length: u() }, () => ({ name: names[u()], v: u(), i: u(), x: z(), y: z(), z: z(), hides: u() === 1, see: runs() }));
    this.road = Array.from({ length: cells }, runs);
    this.proj = { index: 0, s: 0, d: 0, y: 0 };
    this.hint = -1;
    this.same = true; // (made with this browser's arithmetic)
    this.unlike = 0; // (pieces not just as the file has them: none, if so; tests/browser/sight.spec.js)
  }

  /** Give the city's pieces what the file says of them. False (and none given) if what hides others isn't as it was. */
  attach(statics) {
    const at = new Map(), given = [];
    for (const s of statics) {
      s.see = null;
      if (!canHide(s.o)) continue;
      const [v, i] = count(s.o), is = { s, v, i };
      if (at.has(s.o.name)) at.get(s.o.name).push(is);
      else at.set(s.o.name, [is]);
    }
    const same = (this.same = this.sums === arithmetic()), like = (a, b) => Math.abs(a - b) <= LIKE * b;
    const find = (q, fits, near = NEAR) => {
      const list = at.get(q.name) || [];
      const k = list.findIndex(({ s, v, i }) => fits(v, i) && Math.abs(s.c.x - q.x) < near && Math.abs(s.c.y - q.y) < near && Math.abs(s.c.z - q.z) < near);
      if (k >= 0) given.push([list.splice(k, 1)[0].s, q.see]);
      return k >= 0;
    };
    // (those just as they were first; what is left, by their likeness)
    const rest = this.pieces.filter((q) => !find(q, (v, i) => v === q.v && i === q.i));
    this.unlike = rest.length;
    for (const q of rest) if ((same || !find(q, (v, i) => like(v, q.v) && like(i, q.i), NEAR * 2)) && q.hides) return false;
    for (const [s, see] of given) s.see = see;
    return true;
  }

  /** Which stretch of the lap the camera is over, or -1 where the file has nothing to say (off the road, high up, in the ground). */
  cell(track, pos) {
    const pj = this.proj;
    if (Math.round((track.N * track.ds) / STEP) !== this.cells || !track.wallL) return -1;
    // (from where it was; if that isn't over the road there, as after a cut to somewhere else, from the whole lap)
    if (this.hint < 0 || !this._over(track, pos, this.hint)) {
      if (!this._over(track, pos, -1)) return (this.hint = -1);
    }
    this.hint = pj.index;
    return Math.min(this.cells - 1, Math.floor(pj.s / (track.length / this.cells)));
  }

  _over(track, pos, hint) {
    const pj = track.project(pos.x, pos.z, hint, this.proj, hint < 0 ? pos.y : null), i = pj.index, h = pos.y - track.y[i];
    if (h < LOW || h > HIGH || pj.d < -track.wallL[i] - 0.4 || pj.d > track.wallR[i] + 0.4) return false;
    return Math.hypot(pos.x - track.x[i], pos.z - track.z[i]) < Math.abs(pj.d) + track.ds * 2; // (straight across from there, not past the end of what was looked at)
  }

  /** Does the road show at s from that stretch? */
  sees(cell, s, length) {
    return cell < 0 || this.road[cell][Math.min(this.cells - 1, Math.floor((((s % length) + length) % length) / (length / this.cells)))] === 1;
  }
}
