import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const _one = new THREE.Vector3(1, 1, 1);
// (bright enough to bloom a little: more read as a hard-edged blob, the user said, 2026-12-04)
const RED = new THREE.Color('#ff3326').multiplyScalar(1.9);
const AMBER = new THREE.Color('#ffb21a').multiplyScalar(1.8);
const GREEN = new THREE.Color('#2dff78').multiplyScalar(1.8);
const OFF = new THREE.Color('#1a1d1a');
const CYCLE = [[GREEN, 13], [AMBER, 2.5], [RED, 6.5]]; // (colour, seconds)
export const CYCLE_T = CYCLE.reduce((a, [, t]) => a + t, 0);
/** A signal's lamp: what Signals.state() answers. */
export const LAMP = { dark: -1, green: 0, amber: 1, red: 2 };
export const GRACE_S = 500; // m: signals this close after the start are green when the pack gets there
const GLOW = [new THREE.Color('#30ff70'), new THREE.Color('#ffa000'), new THREE.Color('#ff3020')]; // by lamp: green, amber, red

/**
 * The traffic signals: two heads each (one on the pole, one hanging from
 * its mast arm over the road), three lamps per head (red, amber, green, top
 * to bottom), one instanced mesh for all the lamps and a glow sprite on each
 * lit one. Every signal runs its own cycle (both at one junction run
 * together); one knocked down goes dark (dark(k, true)). Each light is
 * { x, y, z, ry, phase, s, lead, side, arm }: s is its stop line round the
 * lap, lead how far that is past the start line (negative: just before).
 */
export class Signals {
  constructor(lights, group, glowTexture) {
    this.lights = lights;
    this.down = new Uint8Array(lights.length);
    this.lit = new Int8Array(lights.length).fill(-1);
    this.since = new Float32Array(lights.length); // s each has shown its lamp
    this.clock = 0;
    if (!lights.length) return;
    // (each lamp a round lens: lit through its middle, softer towards its rim, a darker ring at
    // its edge where the housing holds it; an unlit one is the same dark glass)
    const geo = new THREE.CircleGeometry(0.11, 28);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, map: lensTexture() }), lights.length * 6);
    this.mesh.name = 'signal-lamps';
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const big = new THREE.Vector3(1.25, 1.25, 1);
    lights.forEach((l, k) => {
      q.setFromAxisAngle(UP, l.ry);
      for (let j = 0; j < 3; j++) {
        m.compose(new THREE.Vector3(l.x, l.y + 0.3 - j * 0.3, l.z), q, _one);
        this.mesh.setMatrixAt(k * 6 + j, m);
        m.compose(new THREE.Vector3(l.arm.x, l.arm.y + (0.3 - j * 0.3) * 1.25, l.arm.z), q, big);
        this.mesh.setMatrixAt(k * 6 + 3 + j, m);
      }
      for (let j = 0; j < 6; j++) this.mesh.setColorAt(k * 6 + j, OFF);
    });
    this.mesh.matrixAutoUpdate = false;
    this.mesh.computeBoundingSphere();
    group.add(this.mesh);
    // a soft glow on each head's lit lamp: a red light reads from far off
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(lights.length * 6), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(lights.length * 6), 3));
    // (a soft round halo about a lamp's size across, fading out smoothly: it was 2.6 m and
    // read as a green square over the whole head)
    this.glow = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.1, map: haloTexture(), vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }));
    this.glow.name = 'signal-glow';
    this.glow.frustumCulled = false;
    group.add(this.glow);
    this.geometries = [geo, g];
  }

  /** A signal knocked down (or stood back up for a new race). */
  dark(k, down) {
    if (!this.mesh) return;
    this.down[k] = down ? 1 : 0;
    this.lit[k] = -2; // (repaint)
  }

  /** The lamp signal k shows now (LAMP: dark, green, amber or red). */
  state(k) {
    return this.lit[k] < 0 ? LAMP.dark : this.lit[k];
  }

  /** Seconds signal k stays green from now (0 if it isn't green). */
  greenLeft(k) {
    if (this.down[k] || !this.lights.length) return 0;
    const u = (this.clock + this.lights[k].phase) % CYCLE_T;
    return u < CYCLE[0][1] ? CYCLE[0][1] - u : 0;
  }

  /** Seconds signal k stays red from now (0 if it isn't red). */
  redLeft(k) {
    if (this.down[k] || !this.lights.length) return 0;
    const u = (this.clock + this.lights[k].phase) % CYCLE_T;
    const red = CYCLE[0][1] + CYCLE[1][1];
    return u >= red ? CYCLE_T - u : 0;
  }

  /**
   * Signal k turns amber now (and red after it), with the other one at its
   * junction: the light turning against a driver coming up to it (Police).
   */
  turnAmber(k) {
    this._from(k, CYCLE[0][1]);
  }

  /**
   * Signal k is green from now for `t` s or more (and its junction's other): a green
   * wave meeting a driver coming up to it (Police, on a street of lights). Already
   * green that long, it's left be.
   */
  greenFor(k, t) {
    if (this.greenLeft(k) >= t) return;
    this._from(k, Math.max(0, CYCLE[0][1] - Math.max(t, 0) - 1));
  }

  /** Signal k's red starts over (a full red from now), with the other one at its junction. */
  holdRed(k) {
    this._from(k, CYCLE[0][1] + CYCLE[1][1]);
  }

  /** Signal k (and its junction's other) at `u` s into its cycle, now. */
  _from(k, u) {
    const l = this.lights[k];
    if (!l || this.down[k]) return;
    const phase = (((u - this.clock) % CYCLE_T) + CYCLE_T) % CYCLE_T;
    for (const o of this.lights) if (o === l || Math.abs(o.lead - l.lead) < 30) o.phase = phase;
  }

  /**
   * The race has started: the signals' clocks start over, and the ones the
   * pack reaches in the first few seconds are green when it gets there.
   */
  restart() {
    this.clock = 0;
    this.lights.forEach((l, k) => {
      l.phase0 ??= l.phase;
      const arrive = 2 + Math.max(0, l.lead) / 26; // s: a standing start, then ~26 m/s
      l.phase = l.lead > GRACE_S || l.lead < -40 ? l.phase0 : (((5 - arrive) % CYCLE_T) + CYCLE_T) % CYCLE_T; // 5 s into green
      // (both at one junction still change together)
      const twin = this.lights.slice(0, k).find((o) => Math.abs(o.lead - l.lead) < 30);
      if (twin) l.phase = twin.phase;
    });
  }

  update(dt) {
    if (!this.mesh) return;
    this.clock += dt;
    let changed = false;
    const P = this.glow.geometry.attributes.position;
    const Cc = this.glow.geometry.attributes.color;
    for (let k = 0; k < this.lights.length; k++) {
      let lamp = -1;
      const l = this.lights[k];
      if (!this.down[k]) {
        let u = (this.clock + l.phase) % CYCLE_T;
        lamp = 0;
        while (u > CYCLE[lamp][1]) u -= CYCLE[lamp++][1];
      }
      this.since[k] += dt;
      if (lamp === this.lit[k]) continue;
      if (this.lit[k] !== -2) this.since[k] = 0; // (not a repaint: it changed)
      this.lit[k] = lamp;
      changed = true;
      // top to bottom: red (2), amber (1), green (0)
      for (let j = 0; j < 3; j++) {
        const c = lamp === 2 - j ? CYCLE[lamp][0] : OFF;
        this.mesh.setColorAt(k * 6 + j, c);
        this.mesh.setColorAt(k * 6 + 3 + j, c);
      }
      const dy = lamp < 0 ? 0 : 0.3 * (lamp - 1);
      const glow = lamp < 0 ? OFF : GLOW[lamp];
      P.setXYZ(k * 2, l.x, l.y + dy, l.z);
      P.setXYZ(k * 2 + 1, l.arm.x, l.arm.y + dy * 1.25, l.arm.z);
      for (const i of [k * 2, k * 2 + 1]) Cc.setXYZ(i, lamp < 0 ? 0 : glow.r, lamp < 0 ? 0 : glow.g, lamp < 0 ? 0 : glow.b);
    }
    if (changed) {
      this.mesh.instanceColor.needsUpdate = true;
      P.needsUpdate = true;
      Cc.needsUpdate = true;
    }
  }
}

let LENS = null;
/** A signal lamp's lens: bright through the middle, softer to the rim, a dark ring at the edge. */
function lensTexture() {
  if (LENS || typeof document === 'undefined') return LENS; // (no canvas in the unit tests)
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(S * 0.46, S * 0.44, 0, S / 2, S / 2, S / 2);
  r.addColorStop(0, '#ffffff');
  r.addColorStop(0.35, '#f2f2f2');
  r.addColorStop(0.72, '#a8a8a8');
  r.addColorStop(0.88, '#6a6a6a');
  r.addColorStop(1, '#2a2a2a');
  g.fillStyle = r;
  g.fillRect(0, 0, S, S);
  LENS = new THREE.CanvasTexture(c);
  LENS.colorSpace = THREE.SRGBColorSpace;
  return LENS;
}

let HALO = null;
/** The light round a lit lamp: a smooth falloff to nothing, no edge. */
function haloTexture() {
  if (HALO || typeof document === 'undefined') return HALO;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2) / (S / 2);
      const a = d >= 1 ? 0 : Math.exp(-d * d * 5.5) * (1 - d * d);
      const i = (y * S + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  HALO = new THREE.CanvasTexture(c);
  return HALO;
}
