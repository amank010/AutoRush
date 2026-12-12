import * as THREE from 'three';

/**
 * Lightning over the rain (World owns it; the user, 2026-12-10: bolts in the sky in the rain,
 * one in slow motion when the player wrecks an auto in a slow-motion shot, now and then one at
 * random, growing the way real lightning grows, the whole street lit by it).
 *
 * A strike is grown once, on the CPU (growBolt):
 *  - the stepped leader: the main channel zig-zags down out of the cloud towards the ground,
 *    forks sprouting off it (and off them) that wander out sideways and stop in mid-air;
 *  - every point knows when the leader gets there, the front coming down in jerks (a step at a
 *    time, its newest steps glowing brightest), so the bolt is drawn growing;
 *  - the main channel touching down is the return stroke: a wave of white-hot light running
 *    back up it, the forks lit for a moment, then a few restrikes down the same channel (the
 *    flicker) and the channel dying away.
 * Some strikes are crawlers (a branching channel running along under the cloud, never coming
 * down), some only the clouds lighting up from inside (sheet lightning: nothing drawn).
 *
 * Time: the strike's own clock runs at the game's pace (dt), never slower than MIN_RATE of
 * the wall's: in a crash's slow-motion shot a strike that takes a blink in a race grows over a
 * second, the restrikes flickering one by one.
 *
 * Drawn as ribbons a fixed number of pixels wide (a white-hot core inside a coloured halo; the
 * bloom spreads the rest) far out behind the city's skyline (sky.js: 760 and 900 m), depth
 * tested so towers stand in front of it, nothing written to depth or to the scene's alpha (the
 * wet roads' mask: PostFX). `flash` (0..~1.3) is how much light it throws: World turns it into
 * the sky's glow round the bolt, the lights on everything, the air, the rain.
 */

/** In slow motion a strike runs at the game's pace, never slower than this of the wall's. */
export const MIN_RATE = 0.25;
const MAX_NODES = 1800; // points over all a strike's channels (two vertices each)
const DIST = [1050, 1350]; // m out (behind the far skyline at 900 m: the sky shows above it)
/** The colours: the channel's white-hot core, its halo, the light it throws (by time of day). */
export const LOOKS = {
  morning: { core: [1, 1, 1], glow: [0.58, 0.66, 1], light: [0.84, 0.89, 1] },
  sunset: { core: [1, 0.96, 0.97], glow: [0.95, 0.58, 0.92], light: [0.97, 0.86, 1] },
  night: { core: [0.9, 0.94, 1], glow: [0.4, 0.5, 1], light: [0.62, 0.72, 1] },
  // (Doom City's storm, the Doomsday event's: green, whatever the hour)
  doom: { core: [0.9, 1, 0.92], glow: [0.2, 1, 0.42], light: [0.5, 1, 0.62] },
  // (the Collision's, World 3: crimson)
  rift: { core: [1, 0.92, 0.93], glow: [1, 0.16, 0.26], light: [1, 0.42, 0.48] },
};

const vert = /* glsl */ `
  attribute vec3 aPrev;
  attribute vec3 aNext;
  attribute vec4 aInfo; // when the leader gets here, how long after the stroke it lights, brightness, width
  attribute float aSide; // -1 / 1 across a fork's ribbon, -2 / 2 the main channel's
  uniform vec2 uRes;
  uniform float uPx, uWidth;
  varying float vArr, vRise, vW, vMain, vAcross, vHalf, vCore;
  void main() {
    mat4 pmv = projectionMatrix * modelViewMatrix;
    vec4 c = pmv * vec4(position, 1.0);
    vec4 p = pmv * vec4(aPrev, 1.0);
    vec4 n = pmv * vec4(aNext, 1.0);
    vArr = aInfo.x;
    vRise = aInfo.y;
    vW = aInfo.z;
    vMain = step(1.5, abs(aSide));
    vAcross = sign(aSide);
    // (screen-space: as many pixels wide however far off, mitred at the bends)
    vec2 h = uRes * 0.5;
    vec2 cs = c.xy / c.w * h;
    vec2 d1 = cs - p.xy / p.w * h;
    vec2 d2 = n.xy / n.w * h - cs;
    if (dot(d1, d1) < 1e-6) d1 = d2;
    if (dot(d2, d2) < 1e-6) d2 = d1;
    d1 = normalize(d1);
    d2 = normalize(d2);
    vec2 t = d1 + d2;
    t = dot(t, t) < 1e-4 ? d1 : normalize(t);
    vec2 nrm = vec2(-t.y, t.x);
    float miter = 1.0 / max(dot(nrm, vec2(-d1.y, d1.x)), 0.55);
    // the halo out to vHalf px, the core vCore px (never thinner than a pixel's worth)
    vHalf = (6.0 + 12.0 * aInfo.w) * uPx * uWidth;
    vCore = max(0.6, 2.0 * aInfo.w * uPx * uWidth);
    cs += nrm * vAcross * vHalf * miter;
    gl_Position = vec4(cs / h * c.w, c.z, c.w);
  }
`;

const frag = /* glsl */ `
  uniform float uGrow; // how far the leader has got (the strike's clock, held at the stroke)
  uniform float uT; // the strike's clock
  uniform float uStroke; // when the main channel touched down (far off until then)
  uniform float uLeader, uMain, uFork, uFade, uGain;
  uniform vec3 uCore, uGlow;
  varying float vArr, vRise, vW, vMain, vAcross, vHalf, vCore;
  void main() {
    if (vArr > uGrow) discard; // (not reached yet: the front stops part way along a step)
    float a = abs(vAcross) * vHalf;
    float core = exp(-a * a / (vCore * vCore) * 1.3);
    float glow = exp(-a * a / (vHalf * vHalf) * 4.5);
    // the leader: faint, its newest steps the brightest
    float lead = uLeader * (0.45 + 1.2 * exp(-(uGrow - vArr) / 0.012)) * mix(0.55, 1.0, vW);
    // the return stroke, once its wave has run up past here; the restrikes the main channel only
    float hit = step(uStroke + vRise, uT);
    float s = hit * mix(uFork, uMain, vMain) * vW;
    float k = max(lead, s) * uFade * uGain;
    gl_FragColor = vec4((uCore * core * 9.0 + uGlow * glow * 1.4) * k, 0.0);
  }
`;

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Grow a bolt (pure: rnd is the only randomness). kind 'cg' comes down from (u0, H) to the
 * ground near u = 0; 'crawler' runs along under the cloud from (u0, H). Lengths in metres
 * across the picture (u), up (v), towards the far distance (z); lead: seconds for the leader
 * to come down. Returns its points and the runs of them that make each channel:
 * { nodes: [{ u, v, z, arr, rise, w, width }], paths: [[from, to)], main: [from, to) }.
 */
export function growBolt(rnd, { kind = 'cg', H = 850, lead = 0.25, u0 = 0, forks = 1, max = MAX_NODES } = {}) {
  const nodes = [];
  const paths = [];
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 1.15;
  const step = H / 46;
  const RISE = 0.045; // s for the return stroke's light to run up the whole channel
  const STEPS = 18; // the leader's steps over the main channel

  // ---- the main channel: a tortuous walk pulled towards where it's going
  const cg = kind !== 'crawler';
  const dirX = rnd() < 0.5 ? -1 : 1;
  const end = cg ? { u: (rnd() - 0.5) * H * 0.12, v: 0 } : { u: u0 + dirX * H * (0.9 + 0.6 * rnd()), v: H * (0.82 + 0.12 * rnd()) };
  const pts = [{ u: u0, v: H, z: 0 }];
  let du = 0, dv = -1;
  if (!cg) (du = dirX), (dv = -0.1);
  for (let i = 0; i < 260; i++) {
    const q = pts[pts.length - 1];
    let tu = end.u - q.u, tv = end.v - q.v;
    const left = Math.hypot(tu, tv);
    if ((cg && q.v <= 0) || (!cg && left < step)) break;
    tu /= left;
    tv /= left;
    // (a fresh heading each step, about the way it was going, pulled round towards the end)
    const pull = cg ? 0.28 + 0.5 * smooth(0.25, 0, q.v / H) : 0.3;
    let nu = du * (1 - pull) + tu * pull, nv = dv * (1 - pull) + tv * pull;
    const ang = gauss() * 0.62;
    const c = Math.cos(ang), s = Math.sin(ang);
    [nu, nv] = [nu * c - nv * s, nu * s + nv * c];
    if (cg) nv = Math.min(nv, -0.25); // (always on its way down)
    const l = Math.hypot(nu, nv);
    du = nu / l;
    dv = nv / l;
    const len = step * (0.45 + rnd() * 1.1);
    pts.push({ u: q.u + du * len, v: Math.max(cg ? -step * 0.3 : 0, q.v + dv * len), z: q.z + (rnd() - 0.5) * len * 0.5 });
  }
  const fine = (list, rough) => {
    // (one midpoint between each pair, knocked sideways: the finer kinks)
    const out = [list[0]];
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1], b = list[i];
      const lu = b.u - a.u, lv = b.v - a.v;
      const k = (rnd() - 0.5) * rough;
      out.push({ u: (a.u + b.u) / 2 - lv * k, v: (a.v + b.v) / 2 + lu * k, z: (a.z + b.z) / 2 }, b);
    }
    return out;
  };
  const mainPts = fine(pts, 0.42);

  /** Stepped arrival times along a run of points: `speed` m/s from `t0`, in jerks. */
  const timeRun = (list, t0, speed, stepLen) => {
    const out = [];
    let along = 0;
    let stepEnd = stepLen * (0.7 + 0.6 * rnd());
    let stepT = t0;
    const dur = () => (stepLen / speed) * (0.55 + 0.9 * rnd());
    let d = dur();
    let stepFrom = 0;
    for (let i = 0; i < list.length; i++) {
      if (i) along += Math.hypot(list[i].u - list[i - 1].u, list[i].v - list[i - 1].v);
      while (along > stepEnd) {
        stepT += d;
        stepFrom = stepEnd;
        stepEnd += stepLen * (0.7 + 0.6 * rnd());
        d = dur();
      }
      // (a step lights almost at once: the first fifth of its time)
      out.push({ arr: stepT + ((along - stepFrom) / (stepEnd - stepFrom)) * d * 0.2, along });
    }
    return out;
  };
  let mainLen = 0;
  for (let i = 1; i < mainPts.length; i++) mainLen += Math.hypot(mainPts[i].u - mainPts[i - 1].u, mainPts[i].v - mainPts[i - 1].v);
  const mainT = timeRun(mainPts, 0, mainLen / lead, mainLen / STEPS);
  // (scaled so the main channel arrives exactly on `lead`)
  const last = mainT[mainT.length - 1].arr || 1;
  const from = nodes.length;
  mainPts.forEach((q, i) => {
    const arr = (mainT[i].arr / last) * lead;
    const top = smooth(H, H * 0.93, q.v); // (it comes out of the cloud: thin and dim up there)
    const rise = cg ? (Math.max(0, q.v) / H) * RISE : (mainT[i].along / mainLen) * RISE * 1.6;
    nodes.push({ u: q.u, v: q.v, z: q.z, arr, rise, w: 0.3 + 0.7 * top, width: (cg ? 1 : 0.75) * (0.35 + 0.65 * top), main: true });
  });
  paths.push([from, nodes.length]);
  const main = [from, nodes.length];

  // ---- the forks: off the main channel, more of them high up, and forks off those
  const speed = mainLen / lead;
  const fork = (at, depth, du0, dv0, length, w0) => {
    if (nodes.length > max - 250) return; // (a fork is at most 239 points)
    const list = [{ u: at.u, v: at.v, z: at.z }];
    let fu = du0, fv = dv0;
    let got = 0;
    const st = step * (0.75 - depth * 0.12);
    while (got < length && list.length < 120) {
      const q = list[list.length - 1];
      const ang = gauss() * 0.7;
      const c = Math.cos(ang), s = Math.sin(ang);
      let nu = fu * c - fv * s, nv = fu * s + fv * c;
      nv -= 0.12; // (a fork droops as it goes)
      const l = Math.hypot(nu, nv);
      fu = nu / l;
      fv = nv / l;
      const len = st * (0.5 + rnd());
      got += len;
      list.push({ u: q.u + fu * len, v: q.v + fv * len, z: q.z + (rnd() - 0.5) * len * 0.5 });
      if (cg && list[list.length - 1].v < H * 0.04) break;
    }
    if (list.length < 3) return;
    const pts2 = fine(list, 0.36);
    const tm = timeRun(pts2, at.arr, speed * (0.7 + 0.35 * rnd()), (mainLen / STEPS) * 0.7);
    const start = nodes.length;
    const total = tm[tm.length - 1].along || 1;
    pts2.forEach((q, i) => {
      const f = tm[i].along / total;
      nodes.push({ u: q.u, v: q.v, z: q.z, arr: tm[i].arr, rise: at.rise + 0.008 + f * 0.02, w: w0 * (1 - 0.65 * f), width: w0 * 0.85 * (1 - 0.6 * f), main: false });
    });
    paths.push([start, nodes.length]);
    // forks off this fork (its own points only: theirs are added after it as it goes)
    if (depth < 3) {
      const stop = nodes.length;
      for (let i = start + 2; i < stop - 3; i++) {
        if (rnd() < (depth === 1 ? 0.06 : 0.035) * forks) {
          const n = nodes[i], m = nodes[i + 1];
          let a = Math.atan2(m.v - n.v, m.u - n.u) + (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.6);
          fork(n, depth + 1, Math.cos(a), Math.sin(a), length * (0.25 + 0.4 * rnd()), w0 * 0.6);
        }
      }
    }
  };
  for (let i = from + 3; i < main[1] - 6; i++) {
    const n = nodes[i];
    const high = cg ? n.v / H : 1;
    if (cg && high > 0.94) continue; // (none up in the cloud)
    if (rnd() < (cg ? 0.04 + 0.05 * high : 0.13) * forks) {
      const m = nodes[i + 1];
      const a = Math.atan2(m.v - n.v, m.u - n.u) + (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.7);
      const len = cg ? H * (0.08 + 0.4 * rnd()) * (0.4 + 0.6 * high) : H * (0.15 + 0.35 * rnd());
      fork(n, 1, Math.cos(a), Math.sin(a), len, cg ? 0.55 : 0.6);
    }
  }
  return { nodes, paths, main };
}

/**
 * The strike's light over its time t (s): the leader's glow, the main channel's (strokes and
 * restrikes: s.strokes after the touch-down at s.lead, their s.peaks), the forks' (the first
 * stroke only), how much it lights the world (flash), and the fade at its end. Into `o`.
 */
export function envelope(s, t, o = {}) {
  const tau = t - s.lead;
  o.fade = 1 - smooth(s.end - 0.25, s.end, t);
  if (tau < 0) {
    o.leader = s.kind === 'sheet' ? 0 : 0.42 * (0.85 + 0.15 * Math.sin(t * 157));
    o.main = o.fork = 0;
    // (the cloud round the leader's top glowing as it comes down)
    o.flash = s.strength * 0.07 * smooth(0, s.lead, t) * (0.7 + 0.3 * Math.sin(t * 97));
  } else {
    let pulse = 0, lit = 0;
    for (let k = 0; k < s.strokes.length; k++) {
      const a = tau - s.strokes[k];
      if (a < 0) continue;
      pulse += s.peaks[k] * Math.exp(-a / 0.028);
      lit += s.peaks[k] * Math.exp(-a / 0.04);
    }
    // (the channel the stroke hasn't run up yet still glows as the leader left it, brightening: else
    // the frame or two of the rise has the sky lit and the bolt gone)
    o.leader = (0.42 + 0.5 * smooth(0, 0.02, tau)) * (1 - smooth(0.04, 0.07, tau));
    o.main = Math.min(1.3, pulse + 0.3 * Math.exp(-tau / (s.cine ? 0.3 : 0.16)));
    o.fork = 0.85 * Math.exp(-tau / 0.045) + 0.12 * Math.exp(-tau / 0.14);
    o.flash = s.strength * Math.min(1.3, 0.9 * lit + 0.22 * Math.exp(-tau / 0.25));
  }
  o.flash *= o.fade;
  return o;
}

/**
 * A gap of open sky in a sky mask (PostFX.skyMask: w × h cells, row 0 at the bottom, red > 127 =
 * open) for a bolt to come down in: a run of open cells down a column, `wide` columns across,
 * within the middle of the picture (|x| < 0.8). (A city street's race view shows sky only in its top
 * fifth or so: a gap that tall is enough, the bolt's lower part goes on down behind the towers.) Picked at random, the taller and the nearer the
 * middle the likelier. { x, top, bot } in NDC (top/bot: the run's edges), or null.
 */
export function pickGap(mask, w, h, rnd, { minRows = Math.ceil(h * 0.16) } = {}) {
  const open = (i, j) => mask[(j * w + i) * 4] > 127;
  for (const wide of [5, 3]) {
    const half = (wide - 1) / 2;
    const found = [];
    let sum = 0;
    for (let i = Math.max(half, Math.floor(w * 0.1)); i <= Math.min(w - 1 - half, Math.ceil(w * 0.9) - 1); i++) {
      // (the longest run down the column, every one of its `wide` columns open)
      let best = null;
      let run = 0;
      for (let j = h - 1; j >= -1; j--) {
        let ok = j >= 0;
        for (let k = -half; ok && k <= half; k++) ok = open(i + k, j);
        if (ok) run++;
        else {
          if (run > (best?.n ?? 0)) best = { n: run, top: j + run, bot: j + 1 };
          run = 0;
        }
      }
      if (!best || best.n < minRows) continue;
      const x = ((i + 0.5) / w) * 2 - 1;
      const score = best.n * best.n * (1 - 0.6 * Math.abs(x));
      found.push({ x, top: ((best.top + 1) / h) * 2 - 1, bot: (best.bot / h) * 2 - 1, score });
      sum += score;
    }
    if (!found.length) continue;
    let pick = rnd() * sum;
    for (const g of found) if ((pick -= g.score) <= 0) return g;
    return found[found.length - 1];
  }
  return null;
}

const _v = new THREE.Vector3();
const _f = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Lightning {
  constructor(scene) {
    const n = MAX_NODES * 2;
    this.geo = new THREE.BufferGeometry();
    const attr = (name, size) => {
      const a = new THREE.BufferAttribute(new Float32Array(n * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, a);
      return a;
    };
    this.aPos = attr('position', 3);
    this.aPrev = attr('aPrev', 3);
    this.aNext = attr('aNext', 3);
    this.aInfo = attr('aInfo', 4);
    this.aSide = attr('aSide', 1);
    this.index = new THREE.BufferAttribute(new Uint16Array(MAX_NODES * 6), 1);
    this.index.setUsage(THREE.DynamicDrawUsage);
    this.geo.setIndex(this.index);
    this.geo.setDrawRange(0, 0);
    this.u = {
      uRes: { value: new THREE.Vector2(1920, 1080) },
      uPx: { value: 1 },
      uWidth: { value: 1 },
      uGrow: { value: 0 },
      uT: { value: 0 },
      uStroke: { value: 1e6 },
      uLeader: { value: 0 },
      uMain: { value: 0 },
      uFork: { value: 0 },
      uFade: { value: 1 },
      uGain: { value: 1 }, // (night: less, against a dark sky it blooms out)
      uCore: { value: new THREE.Color(1, 1, 1) },
      uGlow: { value: new THREE.Color(0.58, 0.66, 1) },
    };
    this.mesh = new THREE.Mesh(
      this.geo,
      new THREE.ShaderMaterial({
        uniforms: this.u,
        vertexShader: vert,
        fragmentShader: frag,
        transparent: true,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        // (light added on; the scene's alpha, the wet roads' mask, left as it was)
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -8.5; // (after the skyline, which writes depth: it stands in front)
    this.mesh.visible = false;
    const res = this.u.uRes.value;
    this.mesh.onBeforeRender = (renderer) => {
      const rt = renderer.getRenderTarget();
      if (rt) res.set(rt.width, rt.height);
      else renderer.getDrawingBufferSize(res);
      this.u.uPx.value = Math.max(0.75, res.y / 1080);
    };
    scene?.add(this.mesh);

    this.cur = null; // the strike going on
    this.pending = null; // a slow-motion shot's, waiting for its moment (wall clock)
    this.flash = 0; // how much light it throws now (0..~1.3)
    this.flashDir = new THREE.Vector3(0, 0.5, 1).normalize(); // from the camera to where the cloud lights up
    this.light = new THREE.Color(...LOOKS.morning.light); // the colour of that light
    this.cloud = new THREE.Color(); // the cloud's glow round it (between the halo's colour and the light's)
    this.storm = 0; // how dark the storm cell it comes out of has gathered (0..1: a slow-motion shot's the darkest)
    this.onStroke = null; // (strike, pan): the return stroke (thunder: World)
    this.rnd = Math.random;
    this._env = {};
  }

  /** The time of day's colours. */
  setLook(name) {
    const L = LOOKS[name] || LOOKS.sunset;
    this.u.uGain.value = name === 'night' ? 0.55 : 1;
    this.u.uCore.value.setRGB(...L.core);
    this.u.uGlow.value.setRGB(...L.glow);
    this.light.setRGB(...L.light);
    this.cloud.copy(this.light).lerp(this.u.uGlow.value, 0.6);
  }

  /** No lightning (the rain has stopped, a new race). */
  stop() {
    this.cur = null;
    this.pending = null;
    this.flash = 0;
    this.storm = 0;
    this.mesh.visible = false;
  }

  /** A slow-motion shot's strike is waiting or going on: no other meanwhile. */
  get held() {
    return !!this.pending || !!this.cur?.cine;
  }

  /**
   * Now and then, somewhere over the city: mostly a bolt coming down where the camera can
   * see it, sometimes one running along under the cloud, or just the clouds lighting up.
   */
  random(camera, sky = null, anyway = true) {
    if (this.held) return false;
    const r = this.rnd;
    const x = r();
    const kind = x < 0.55 ? 'cg' : x < 0.7 ? 'crawler' : 'sheet';
    const strength = kind === 'sheet' ? 0.3 + 0.3 * r() : kind === 'crawler' ? 0.5 + 0.35 * r() : 0.55 + 0.45 * r();
    // (the user, 2026-12-10, again: seen in front while racing. A city street leaves only gaps of sky
    // between the towers, and a bolt straight ahead came down behind them: so mostly into a gap the
    // last frame showed open; none (a canyon, a tunnel) and the caller tries again a little later)
    if (kind !== 'sheet' && sky && r() < 0.85) {
      const gap = pickGap(sky.mask, sky.w, sky.h, r);
      if (gap) {
        this._aimed(kind, gap, sky.cam, strength);
        return true;
      }
      if (!anyway) return false;
    }
    camera.getWorldDirection(_f);
    _f.y = 0;
    if (_f.lengthSq() < 1e-6) _f.set(0, 0, 1);
    _f.normalize();
    // (the user, 2026-12-10: in front while racing, over the road ahead: eight in ten there, the
    // bolts within about 20° of straight ahead, where the street leaves the sky open; the rest anywhere)
    const yaw = r() < 0.8 ? (r() - 0.5) * (kind === 'sheet' ? 1.2 : 0.45) : r() * Math.PI * 2;
    const dir = _v.copy(_f).applyAxisAngle(UP, yaw).clone();
    this.strike({ kind, from: camera.position, dir, strength });
    return true;
  }

  /**
   * A bolt down a gap of open sky (pickGap) as `cam` saw it ({ position, matrixWorld,
   * projectionMatrixInverse } when the mask was taken): its cloud at the top of the gap, or just
   * over the frame when the gap runs off it; a crawler along the gap's upper part.
   */
  _aimed(kind, gap, cam, strength) {
    const r = this.rnd;
    const D = DIST[0] + (DIST[1] - DIST[0]) * r();
    const ray = (y, out) => out.set(gap.x, y, 0.5).unproject(cam).sub(cam.position).normalize();
    const tan = (y) => {
      const v = ray(y, _v);
      return v.y / Math.max(1e-3, Math.hypot(v.x, v.z));
    };
    const dir = ray((gap.top + gap.bot) / 2, new THREE.Vector3()).setY(0).normalize();
    const drop = 25; // (strike() puts its ground 25 m under the camera)
    const H = Math.max(
      D * 0.12,
      kind === 'crawler'
        ? (drop + D * tan(gap.bot + 0.72 * (gap.top - gap.bot))) / 0.88
        : drop + D * (tan(Math.min(gap.top, 1)) + (gap.top >= 0.97 ? 0.05 : -0.015))
    );
    this.strike({ kind, from: cam.position, dir, strength, D, H, u0: (r() - 0.5) * H * 0.1 }).aimed = true;
  }

  /**
   * A slow-motion shot's bolt (Crashes, WreckCine): `wait` s on the wall clock from now its
   * leader sets off out of the cloud `look` (a level direction: where the shot's camera will be
   * looking when it comes down) from `at` (the wreck), a little to one side of it.
   */
  cine({ at, look, wait = 0, side = 1 }) {
    this.pending = { at: at.clone(), look: look.clone().setY(0).normalize(), wait, side };
  }

  _cineNow(p) {
    const r = this.rnd;
    const dir = p.look.clone().applyAxisAngle(UP, (r() - 0.5) * 0.12);
    this.strike({ kind: 'cg', from: p.at, dir, strength: 1.2, cine: true, lean: p.side, lead: 0.3 });
    this.flashDir.subVectors(this.cur.top, p.at).normalize();
  }

  /**
   * Strike: kind 'cg' / 'crawler' / 'sheet', out along the level direction `dir` from `from`.
   * (lean: which way a cine bolt comes in from up top; lead: s the leader takes.)
   */
  strike({ kind = 'cg', from, dir, strength = 0.8, cine = false, lean = 0, lead = null, D: far = null, H: high = null, u0: off = null }) {
    const r = this.rnd;
    const D = far ?? (cine ? 1150 : DIST[0] + (DIST[1] - DIST[0]) * r());
    const d = dir.clone().setY(0).normalize();
    const right = new THREE.Vector3(-d.z, 0, d.x);
    const base = from.clone().addScaledVector(d, D);
    base.y = from.y - 25;
    // (its cloud base: a race's camera, looking a little down the road, sees the sky only up to about
    // 20° over it, the whole bolt fits under that; a slow-motion shot's, looking up at a wreck in the
    // air, far higher)
    const H = high ?? (kind === 'crawler' ? D * (0.24 + 0.08 * r()) : D * (cine ? 0.66 : 0.34 + 0.08 * r()));
    const s = {
      kind,
      cine,
      t: 0,
      lead: kind === 'sheet' ? 0 : lead ?? 0.18 + 0.12 * r(),
      strength,
      base,
      right,
      dir: d,
      dist: D,
      struck: false,
    };
    // the strokes: the first, then a few restrikes down the same channel (a cine one flickers on longer)
    const n = cine ? 3 + (r() < 0.5 ? 1 : 0) : kind === 'sheet' ? 2 + Math.floor(r() * 2) : 1 + Math.floor(r() * 3.2);
    s.strokes = [0];
    s.peaks = [1];
    for (let k = 1; k < n; k++) {
      s.strokes.push(s.strokes[k - 1] + 0.05 + r() * (cine ? 0.09 : 0.07));
      s.peaks.push(0.55 + r() * 0.4);
    }
    s.end = s.lead + s.strokes[n - 1] + (kind === 'sheet' ? 0.3 : 0.55);
    if (kind === 'sheet') {
      // (somewhere in the cloud: a wide glow, no channel)
      s.top = base.clone().addScaledVector(right, (r() - 0.5) * D * 0.5).setY(from.y + D * (0.3 + 0.2 * r()));
      this.mesh.visible = false;
      this.geo.setDrawRange(0, 0);
    } else {
      const u0 = off ?? (cine ? (lean || (r() < 0.5 ? -1 : 1)) * H * (0.12 + 0.12 * r()) : (r() - 0.5) * H * 0.4);
      const bolt = growBolt(r, { kind, H, lead: s.lead, u0, forks: cine ? 1.9 : 1 });
      this._upload(bolt, s);
      s.top = this._world(bolt.nodes[0], s, new THREE.Vector3());
    }
    this.cur = s;
    this.u.uStroke.value = 1e6;
    this.u.uWidth.value = cine ? 1.45 : 1.15;
    return s;
  }

  /** The bolt's point in the world. */
  _world(n, s, out) {
    return out.copy(s.base).addScaledVector(s.right, n.u).addScaledVector(s.dir, n.z).setY(s.base.y + n.v);
  }

  _upload({ nodes, paths }, s) {
    const P = this.aPos.array, A = this.aPrev.array, B = this.aNext.array, I = this.aInfo.array, S = this.aSide.array;
    const idx = this.index.array;
    const w = new Array(nodes.length);
    for (let i = 0; i < nodes.length; i++) w[i] = this._world(nodes[i], s, new THREE.Vector3());
    let ii = 0;
    for (const [a, b] of paths) {
      for (let i = a; i < b; i++) {
        const prev = w[i > a ? i - 1 : i], next = w[i < b - 1 ? i + 1 : i], p = w[i];
        const n = nodes[i];
        for (let k = 0; k < 2; k++) {
          const v = i * 2 + k;
          p.toArray(P, v * 3);
          prev.toArray(A, v * 3);
          next.toArray(B, v * 3);
          I[v * 4] = n.arr;
          I[v * 4 + 1] = n.rise;
          I[v * 4 + 2] = n.w;
          I[v * 4 + 3] = n.width;
          S[v] = (k ? 1 : -1) * (n.main ? 2 : 1);
        }
        if (i < b - 1) {
          const v = i * 2;
          idx[ii++] = v;
          idx[ii++] = v + 1;
          idx[ii++] = v + 2;
          idx[ii++] = v + 1;
          idx[ii++] = v + 3;
          idx[ii++] = v + 2;
        }
      }
    }
    for (const a of [this.aPos, this.aPrev, this.aNext, this.aInfo, this.aSide]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, nodes.length * 2 * a.itemSize);
      a.needsUpdate = true;
    }
    this.index.clearUpdateRanges();
    this.index.addUpdateRange(0, ii);
    this.index.needsUpdate = true;
    this.geo.setDrawRange(0, ii);
  }

  /** dt: the game's seconds; real: the wall's (a slow-motion strike runs no slower than MIN_RATE of it). */
  update(dt, real = dt, camera = null) {
    const p = this.pending;
    if (p && (p.wait -= real) <= 0) {
      this.pending = null;
      this._cineNow(p);
    }
    // the storm cell gathering over where it'll come down (from when a slow-motion shot calls one),
    // clearing as it ends
    const want = this.pending ? 1 : this.cur && this.cur.t < this.cur.end - 0.2 ? (this.cur.cine ? 1 : this.cur.kind === 'sheet' ? 0.3 : 0.6) : 0;
    this.storm += (want - this.storm) * Math.min(1, real * (want > this.storm ? 1.6 : 1.1));
    if (this.storm < 0.002) this.storm = 0;
    if (this.pending && camera) this.flashDir.copy(this.pending.look).setY(0.55).normalize();
    const s = this.cur;
    if (!s) {
      this.flash = 0;
      this.mesh.visible = false;
      return;
    }
    s.t += Math.max(dt, real * MIN_RATE);
    if (s.t >= s.end) {
      this.cur = null;
      this.flash = 0;
      this.mesh.visible = false;
      return;
    }
    const e = envelope(s, s.t, this._env);
    const u = this.u;
    u.uT.value = s.t;
    u.uGrow.value = Math.min(s.t, s.lead);
    u.uLeader.value = e.leader;
    u.uMain.value = e.main;
    u.uFork.value = e.fork;
    u.uFade.value = e.fade;
    this.flash = e.flash;
    if (camera) this.flashDir.subVectors(s.top, camera.position).normalize();
    if (!s.struck && s.t >= s.lead) {
      s.struck = true;
      u.uStroke.value = s.lead;
      let pan = 0;
      if (camera) {
        camera.getWorldDirection(_f);
        pan = _v.subVectors(s.top, camera.position).setY(0).normalize().dot(_f.set(-_f.z, 0, _f.x).normalize());
      }
      this.onStroke?.(s, pan);
    }
    // (only drawn while it's somewhere in front: a ribbon's corners behind the lens would smear)
    let show = s.kind !== 'sheet';
    if (show && camera) {
      camera.getWorldDirection(_f);
      _v.copy(s.base).addScaledVector(UP, s.dist * 0.3).sub(camera.position).normalize();
      show = _v.dot(_f) > 0.12;
    }
    this.mesh.visible = show;
  }

  /** Run `compile` (the renderer's shader warm-up skips hidden things) with the bolt drawn. */
  precompile(compile) {
    const was = this.mesh.visible;
    this.mesh.visible = true;
    const out = compile();
    this.mesh.visible = was;
    return out;
  }
}
