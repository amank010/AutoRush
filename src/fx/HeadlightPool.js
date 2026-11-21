import * as THREE from 'three';
import { makeCanvas, canvasTexture } from '../world/textures.js';
import { surfaceAt } from '../world/corridor.js';

const ROWS = 16; // along the beam
const COLS = 9; // across it
const NEAR = 1.6; // m ahead of the auto where the beam reaches the road
const FAR = 34; // and where it has faded out

/**
 * The player's headlight on the road: a pool laid on the carriageway ahead
 * of the auto that brightens what is drawn there, like the lamp pools (see
 * the lightPool material), shaped like a dipped beam: bright near the
 * bonnet, spreading and fading down the road. The real spotlight stays
 * soft (the autos right in front would blow out under a strong one); this
 * is what makes the road ahead readable at night and in an underpass.
 */
export class HeadlightPool {
  constructor(scene, poolMaterial) {
    const n = ROWS * COLS;
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array(n * 2);
    for (let j = 0; j < ROWS; j++) {
      for (let k = 0; k < COLS; k++) {
        uv[(j * COLS + k) * 2] = k / (COLS - 1);
        uv[(j * COLS + k) * 2 + 1] = j / (ROWS - 1);
      }
    }
    const idx = [];
    for (let j = 0; j < ROWS - 1; j++) {
      for (let k = 0; k < COLS - 1; k++) {
        const a = j * COLS + k;
        const c = a + COLS;
        idx.push(a, a + 1, c + 1, a, c + 1, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', this.col);
    g.setIndex(idx);
    this.mat = poolMaterial.clone();
    this.mat.visible = true; // (the street lamps' pools are hidden by day: this one has its own switch)
    this.mat.map = beamTexture();
    this.mat.side = THREE.DoubleSide;
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.name = 'headlightPool';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.fr = {};
  }

  /** Per frame. strength: 0 off .. (night) ~4. */
  update(v, track, strength) {
    const on = strength > 0.02 && !v.crash && !v.sc;
    this.mesh.visible = on;
    if (!on) return;
    this.mat.color.setRGB(1, 0.94, 0.82).multiplyScalar(strength);
    const P = this.pos.array;
    const Cc = this.col.array;
    const h = v.renderHeading;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    const rx = -fz;
    const rz = fx;
    const base = v.renderPos;
    const fr = this.fr;
    const s0 = v.proj.s;
    // (which way the auto points along the road: the beam's s runs that way)
    const dir = Math.sign(fx * track.tx[v.proj.index] + fz * track.tz[v.proj.index]) || 1;
    for (let j = 0; j < ROWS; j++) {
      const along = NEAR + ((FAR - NEAR) * j) / (ROWS - 1);
      const half = 1.3 + along * 0.3;
      track.frameAt(s0 + along * dir, fr);
      for (let k = 0; k < COLS; k++) {
        const lat = (k / (COLS - 1) - 0.5) * 2 * half;
        const x = base.x + fx * along + rx * lat;
        const z = base.z + fz * along + rz * lat;
        // only where an auto can drive is lit: the road, the kerbs and
        // footpaths up to the walls (not a parapet, or the air off a deck)
        const d = (x - fr.x) * fr.rx + (z - fr.z) * fr.rz;
        const i = track.indexAt(s0 + along * dir);
        const wall = track.wallL ? (d < 0 ? track.wallL : track.wallR)[i] : track.halfWidth;
        const lit = Math.abs(d) < wall + 0.2 ? 1 : 0;
        const o = (j * COLS + k) * 3;
        P[o] = x;
        P[o + 1] = fr.y + surfaceAt(track, i, d) + 0.035;
        P[o + 2] = z;
        Cc[o] = Cc[o + 1] = Cc[o + 2] = lit;
      }
    }
    this.pos.needsUpdate = true;
    this.col.needsUpdate = true;
  }
}

/** The beam's footprint: u across, v away from the auto. */
function beamTexture() {
  const W = 64;
  const H = 128;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  for (let j = 0; j < H; j++) {
    const t = (j + 0.5) / H; // 0 at the bonnet .. 1 far
    // rises over the first few metres, then fades with distance
    const along = Math.min(1, t / 0.08) * Math.pow(1 - t, 1.6);
    for (let i = 0; i < W; i++) {
      const u = ((i + 0.5) / W - 0.5) * 2; // -1..1 across
      const across = Math.pow(Math.max(0, 1 - u * u), 1.5);
      const val = Math.round(255 * along * across);
      const k = (j * W + i) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = val;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(c, { repeat: false, srgb: false });
}
