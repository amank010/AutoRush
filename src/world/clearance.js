import { CROSS, RAMP_SOLID_BELOW } from '../track/roadMesh.js';

const DECK = 1.4; // flyover deck depth (roadMesh)
const PARAPET_H = 1.05;

/**
 * Headroom map: for every 2 m cell, the vertical band taken up by whatever
 * is built overhead there (flyover decks and their solid ramps, the metro
 * viaduct, station concourses and stairs, canopies). Lamps, poles, signs
 * and trees check it before they are placed, so nothing ever pokes up
 * through a deck. A prop standing ON a structure (a lamp on a flyover
 * parapet) does not collide with it.
 */
export class Clearance {
  constructor(minX = -700, minZ = -650, maxX = 750, maxZ = 750, cell = 2) {
    this.minX = minX;
    this.minZ = minZ;
    this.cell = cell;
    this.w = Math.ceil((maxX - minX) / cell);
    this.h = Math.ceil((maxZ - minZ) / cell);
    this.bot = new Float32Array(this.w * this.h).fill(Infinity);
    this.top = new Float32Array(this.w * this.h).fill(-Infinity);
  }

  _idx(x, z) {
    const i = Math.floor((x - this.minX) / this.cell);
    const j = Math.floor((z - this.minZ) / this.cell);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return -1;
    return j * this.w + i;
  }

  _mark(x, z, bottom, top) {
    const k = this._idx(x, z);
    if (k < 0) return;
    this.bot[k] = Math.min(this.bot[k], bottom);
    this.top[k] = Math.max(this.top[k], top);
  }

  /** Structure spanning heights [bottom, top] over an oriented rectangle. */
  markRect(cx, cz, w, d, ry, bottom, top) {
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const step = this.cell * 0.5;
    for (let lz = -d / 2; lz <= d / 2 + 1e-6; lz += step) {
      for (let lx = -w / 2; lx <= w / 2 + 1e-6; lx += step) {
        this._mark(cx + lx * cos + lz * sin, cz - lx * sin + lz * cos, bottom, top);
      }
    }
  }

  /** Would something spanning [b, t] within radius r of (x, z) run into a structure? */
  blocked(x, z, b, t, r = 0) {
    const step = this.cell * 0.5;
    for (let dz = -r; dz <= r + 1e-6; dz += step) {
      for (let dx = -r; dx <= r + 1e-6; dx += step) {
        if (dx * dx + dz * dz > r * r + 1e-6) continue;
        const k = this._idx(x + dx, z + dz);
        if (k < 0 || this.bot[k] === Infinity) continue;
        // standing on top of it is fine; crossing into it is not
        if (b < this.top[k] - 0.1 && t > this.bot[k] + 0.05) return true;
      }
    }
    return false;
  }

  /** Stamp every elevated part of a track: deck + parapets, or solid ramp fill. */
  markTrack(track) {
    const half = CROSS.parapetOuter + 0.4;
    for (let i = 0; i < track.N; i++) {
      if (!track.elevated[i]) continue;
      const y = track.y[i];
      const bottom = y < RAMP_SOLID_BELOW ? -1 : y - DECK;
      this.markRect(track.x[i], track.z[i], half * 2, track.ds * 1.6, track.heading[i], bottom, y + PARAPET_H);
    }
  }
}
