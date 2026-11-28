// The real ground round a mountain track (baked by scripts/geo/build-dem.mjs
// from the open elevation tiles): two grids in the track's game metres,
// heights above the layout's DATUM. Loaded on demand with the track.

const FILES = import.meta.glob('./geo/*.dem', { query: '?url', import: 'default' });

/** A grid: { x0, z0, step, nx, nz, h: Float32Array (row by row, z then x) }. */
function parse(buf) {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'DEM1') throw new Error('not a DEM1 file');
  const grids = [];
  let off = 4;
  while (off < buf.byteLength) {
    const x0 = dv.getFloat32(off, true);
    const z0 = dv.getFloat32(off + 4, true);
    const step = dv.getFloat32(off + 8, true);
    const nx = dv.getUint16(off + 12, true);
    const nz = dv.getUint16(off + 14, true);
    const unit = dv.getFloat32(off + 16, true);
    off += 24;
    const h = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) {
      let v = 0;
      for (let i = 0; i < nx; i++) {
        v += dv.getInt16(off + (j * nx + i) * 2, true);
        h[j * nx + i] = v * unit;
      }
    }
    off += nx * nz * 2;
    grids.push({ x0, z0, step, nx, nz, h });
  }
  return { near: grids[0], far: grids[1] };
}

/** Bilinear height in a grid at (x, z), or NaN outside it. */
export function gridHeight(g, x, z) {
  const fx = (x - g.x0) / g.step;
  const fz = (z - g.z0) / g.step;
  if (fx < 0 || fz < 0 || fx > g.nx - 1 || fz > g.nz - 1) return NaN;
  const i = Math.min(g.nx - 2, Math.floor(fx));
  const j = Math.min(g.nz - 2, Math.floor(fz));
  const tx = fx - i;
  const tz = fz - j;
  const k = j * g.nx + i;
  const a = g.h[k] + (g.h[k + 1] - g.h[k]) * tx;
  const b = g.h[k + g.nx] + (g.h[k + g.nx + 1] - g.h[k + g.nx]) * tx;
  return a + (b - a) * tz;
}

/** The ground's height at (x, z) game metres: the near grid where it reaches, the far one beyond. */
export function demHeight(dem, x, z) {
  const h = gridHeight(dem.near, x, z);
  if (h === h) return h;
  const f = gridHeight(dem.far, x, z);
  return f === f ? f : 0;
}

/** The track's DEM, or null if it has none (every flat city). */
export async function loadDem(layout) {
  const load = FILES[`./geo/${layout.id}.dem`];
  if (!load || layout.road !== 'mountain') return null;
  const url = await load();
  const res = await fetch(url);
  if (!res.ok) {
    const e = new Error(`${url}: HTTP ${res.status}`);
    e.status = res.status;
    throw e;
  }
  return parse(await res.arrayBuffer());
}
