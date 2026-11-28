// Bake the real ground round each mountain track into src/track/geo/<id>.dem.
//
//   node scripts/geo/build-dem.mjs [trackId]
//
// The heights come from the public Terrain Tiles on AWS (elevation-tiles-prod,
// "terrarium" PNGs: SRTM and other open elevation models; no key needed),
// fetched once into scripts/geo/cache (gitignored). Two grids in the track's
// own game metres, heights in metres above the layout's DATUM:
//
//   near  every 15 m out to NEAR m round the lap's middle (the valley sides
//         the road runs between: what the race sees close to)
//   far   every 150 m out to FAR m (the peaks on the skyline)
//
// File: 'DEM1', then per grid: x0, z0, step (float32), nx, nz (uint16),
// unit (float32, metres per count); then the counts, int16, each row delta-
// coded from its left neighbour (small numbers: they compress well).
// Elevation data: SRTM (NASA/USGS) and others, via Mapzen / AWS Terrain Tiles.
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { geoFrame, GEO_FRAMES } from '../../src/track/route.js';
import { Track } from '../../src/track/Track.js';
import { TRACKS } from '../../src/track/layouts/index.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, 'cache');
// (DEM_OUT: write somewhere else, to try a change without touching the game's own file)
const OUT = process.env.DEM_OUT || join(HERE, '../../src/track/geo');
const NEAR = 3000;
const NEAR_STEP = 15;
const FAR = 16000;
const FAR_STEP = 150;
const UNIT = 0.4;

// ---- terrarium tiles -------------------------------------------------------

/** A PNG (8-bit RGB or RGBA, not interlaced) -> { w, h, ch, px } (plain zlib: no image library). */
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let off = 8;
  let w = 0;
  let h = 0;
  let ch = 3;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('latin1', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      const depth = data[8];
      const color = data[9];
      if (depth !== 8 || data[12] !== 0 || (color !== 2 && color !== 6)) throw new Error(`unsupported PNG (depth ${depth}, colour ${color})`);
      ch = color === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  const px = new Uint8Array(h * stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[dst + x - ch] : 0;
      const b = y ? px[dst - stride + x] : 0;
      const c = x >= ch && y ? px[dst - stride + x - ch] : 0;
      const v = raw[src + x];
      px[dst + x] = (f === 0 ? v : f === 1 ? v + a : f === 2 ? v + b : f === 3 ? v + ((a + b) >> 1) : v + paeth(a, b, c)) & 255;
    }
  }
  return { w, h, ch, px };
}

const tileX = (lon, z) => ((lon + 180) / 360) * 2 ** z;
const tileY = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
};

async function tile(z, x, y) {
  const file = join(CACHE, `terrarium-${z}-${x}-${y}.png`);
  if (!existsSync(file)) {
    const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(url, { headers: { 'User-Agent': 'AutoRushTrackBuilder/1.0' } }).catch((e) => ({ ok: false, status: e.message }));
      if (res.ok) {
        writeFileSync(file, Buffer.from(await res.arrayBuffer()));
        break;
      }
      if (attempt >= 5) throw new Error(`${url}: ${res.status}`);
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
  const png = decodePng(readFileSync(file));
  const e = new Float32Array(png.w * png.h);
  for (let i = 0; i < e.length; i++) {
    const p = i * png.ch;
    e[i] = png.px[p] * 256 + png.px[p + 1] + png.px[p + 2] / 256 - 32768;
  }
  return e;
}

/** Elevation (m) at lat/lon from zoom-z tiles, bicubic (Catmull-Rom) between the samples. */
async function sampler(z, lat0, lat1, lon0, lon1) {
  const x0 = Math.floor(tileX(lon0, z));
  const x1 = Math.floor(tileX(lon1, z));
  const y0 = Math.floor(tileY(lat1, z));
  const y1 = Math.floor(tileY(lat0, z));
  const W = (x1 - x0 + 1) * 256;
  const H = (y1 - y0 + 1) * 256;
  const m = new Float32Array(W * H);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const e = await tile(z, tx, ty);
      for (let r = 0; r < 256; r++) m.set(e.subarray(r * 256, r * 256 + 256), (ty - y0) * 256 * W + r * W + (tx - x0) * 256);
    }
  }
  const at = (X, Y) => m[Math.min(H - 1, Math.max(0, Y)) * W + Math.min(W - 1, Math.max(0, X))];
  const cr = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  return (lat, lon) => {
    const X = tileX(lon, z) * 256 - x0 * 256 - 0.5;
    const Y = tileY(lat, z) * 256 - y0 * 256 - 0.5;
    const ix = Math.floor(X);
    const iy = Math.floor(Y);
    const fx = X - ix;
    const fy = Y - iy;
    const rows = [];
    for (let j = -1; j <= 2; j++) rows.push(cr(at(ix - 1, iy + j), at(ix, iy + j), at(ix + 1, iy + j), at(ix + 2, iy + j), fx));
    return cr(rows[0], rows[1], rows[2], rows[3], fy);
  };
}

// ---- per track ---------------------------------------------------------------

const KZ = 110574;
/**
 * The ground's height (m above sea level) at real metres (rx, rz) of the
 * game's map. A layout whose map is moved (layout.geo.shift: the Atal
 * Tunnel's north side, brought south by the length taken out of the tunnel)
 * reads the real ground from the side of the seam the point is on: this side
 * as it is, beyond it where it really is (shifted back); either side of the
 * seam the two are drawn up together into one ridge over the tunnel.
 */
// (smooth value noise, metres: the ridge's gullies and spurs)
const hash2 = (i, j) => {
  let h = (i * 374761393 + j * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
function vnoise(x, z) {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const fx = x - i;
  const fz = z - j;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash2(i, j);
  const b = hash2(i + 1, j);
  const c = hash2(i, j + 1);
  const d = hash2(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function realGround(sample, toLatLon, shift) {
  const at = (rx, rz) => sample(...toLatLon(rx, rz));
  if (!shift) return at;
  const { from, axis, at: seam, by } = shift;
  const W = +(process.env.DEM_SEAM_W || 640); // m either side of the seam the two sides are blended over
  return (rx, rz) => {
    const a = (rx - from[0]) * axis[0] + (rz - from[1]) * axis[1];
    const hS = a < seam + W ? at(rx, rz) : 0;
    const hN = a > seam - W ? at(rx + by[0], rz + by[1]) : 0;
    if (a <= seam - W) return hS;
    if (a >= seam + W) return hN;
    // (a smooth maximum of the two, raised into a ridge along the seam: the
    // crest the tunnel runs under. Broad, nothing at the blend's ends so no
    // step there, low enough that the faces over the portals keep the real
    // mountain's 30-45 degrees; along it and down it, gullies and spurs as a
    // mountainside has, not one smooth bump)
    const t = (a - (seam - W)) / (2 * W);
    const w = t * t * (3 - 2 * t);
    const k = 60;
    const smax = Math.max(hS, hN) + k * Math.log(Math.exp((Math.min(hS, hN) - Math.max(hS, hN)) / k) + 1);
    const blend = hS * (1 - w) + hN * w;
    const u = (a - seam) / W;
    const ridge = (1 - u * u) ** 2;
    // (the pull up to the higher side only right at the crest: anywhere else it built a wall over the portal)
    const crest = Math.exp(-((u / 0.3) ** 2));
    const c = -(rx - from[0]) * axis[1] + (rz - from[1]) * axis[0]; // (across the tunnel's line)
    const rough = (vnoise(c / 170, a / 260) - 0.5) * 60 + (vnoise(c / 60 + 11, a / 90 + 7) - 0.5) * 20;
    return blend + (smax - blend) * crest + (70 + rough) * ridge;
  };
}

function grid(ground, frame, cx, cz, half, step, datum) {
  const n = Math.floor((half * 2) / step) + 1;
  const x0 = cx - half;
  const z0 = cz - half;
  const out = new Int16Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const [rx, rz] = frame.toReal(x0 + i * step, z0 + j * step);
      const v = Math.round((ground(rx, rz) - datum) / UNIT);
      out[j * n + i] = Math.max(-32767, Math.min(32767, v));
    }
  }
  return { x0, z0, step, nx: n, nz: n, data: out };
}

function encode(grids) {
  const parts = [Buffer.from('DEM1', 'latin1')];
  for (const g of grids) {
    const head = Buffer.alloc(24);
    head.writeFloatLE(g.x0, 0);
    head.writeFloatLE(g.z0, 4);
    head.writeFloatLE(g.step, 8);
    head.writeUInt16LE(g.nx, 12);
    head.writeUInt16LE(g.nz, 14);
    head.writeFloatLE(UNIT, 16);
    head.writeUInt32LE(0, 20);
    parts.push(head);
    const body = Buffer.alloc(g.nx * g.nz * 2);
    for (let j = 0; j < g.nz; j++) {
      let prev = 0;
      for (let i = 0; i < g.nx; i++) {
        const v = g.data[j * g.nx + i];
        body.writeInt16LE(Math.max(-32767, Math.min(32767, v - prev)), (j * g.nx + i) * 2);
        prev = v;
      }
    }
    parts.push(body);
  }
  return Buffer.concat(parts);
}

const only = process.argv[2];
mkdirSync(CACHE, { recursive: true });
for (const layout of TRACKS) {
  if (layout.road !== 'mountain' || (only && layout.id !== only)) continue;
  const fr = GEO_FRAMES[layout.geo.frame];
  const frame = geoFrame(layout.geo);
  const KX = 111320 * Math.cos((fr.lat0 * Math.PI) / 180);
  const toLatLon = (rx, rz) => [fr.lat0 - rz / KZ, fr.lon0 + rx / KX];
  const track = new Track(layout);
  // the middle of the race's own road (a sprint's hidden end left out)
  let cx = 0;
  let cz = 0;
  let n = 0;
  for (let i = 0; i < track.N; i++) {
    if (track.hidden[i]) continue;
    cx += track.x[i];
    cz += track.z[i];
    n++;
  }
  cx = Math.round(cx / n / NEAR_STEP) * NEAR_STEP;
  cz = Math.round(cz / n / NEAR_STEP) * NEAR_STEP;
  // (the real ground a grid reads: its box on the map, and for a moved map the moved part's box too)
  const shift = layout.geo.shift;
  const box = (half) => {
    const pts = [];
    for (const [gx, gz] of [[cx - half, cz - half], [cx + half, cz - half], [cx - half, cz + half], [cx + half, cz + half]]) {
      const [rx, rz] = frame.toReal(gx, gz);
      pts.push(toLatLon(rx, rz));
      if (shift) pts.push(toLatLon(rx + shift.by[0], rz + shift.by[1]));
    }
    return [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))];
  };
  console.log(`${layout.id}: near ${NEAR * 2} m every ${NEAR_STEP} m, far ${FAR * 2} m every ${FAR_STEP} m, round (${cx}, ${cz})${shift ? ', its map moved beyond the tunnel' : ''}`);
  const nearSample = await sampler(13, ...box(NEAR + 200));
  const farSample = await sampler(11, ...box(FAR + 1000));
  const near = grid(realGround(nearSample, toLatLon, shift), frame, cx, cz, NEAR, NEAR_STEP, layout.datum);
  const far = grid(realGround(farSample, toLatLon, shift), frame, cx, cz, FAR, FAR_STEP, layout.datum);
  const file = join(OUT, `${layout.id}.dem`);
  const buf = encode([near, far]);
  writeFileSync(file, buf);
  console.log(`  wrote ${file} (${(buf.length / 1024).toFixed(0)} KB)`);
}
