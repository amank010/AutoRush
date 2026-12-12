import * as THREE from 'three';

/**
 * The Doomsday fight's last shot, in the Collision (race/Boss.js, world 3), at the throne
 * island in the middle of the ring (world/riftWorld.js), letterboxed, the HUD away, cut by
 * cut. Its two endings follow the comics' Battleworld (the user, 11 Dec: "should the dr d
 * fall on chair or not? ... if i lose then the end cinematic should be like he should land
 * on that chair?"): the throne is where his power over the broken worlds sits; he keeps it
 * by sitting on it, and when he's beaten the patchwork world falls apart.
 *
 *  - 'win' (his auto wrecked): after the slow-motion ride-in behind the killing round
 *    (WreckCine), his burning wreck comes down out of the storm; slow motion as it smashes
 *    into the dais in front of his throne; cracks run up the throne's back, its glyphs
 *    flicker crimson and die, the beam into the sky is cut, the back's upper half breaks off
 *    and falls, the fires go out; the camera cranes up and away, the other Earth backing off
 *    as the storm eases: THE IRON KING FALLS.
 *  - 'lose' (out of time: he laughs and is gone through a portal, Boss.escapeNow): the
 *    portal opens again over the throne and his auto drops out of it onto the seat; the
 *    glyphs blaze, the beam flares, the fires roar; then, wide, the other Earth rushes in
 *    until it fills the sky: THE THRONE IS HIS (the results then: THE WORLD FELL).
 *
 * Its clock is its own (real time × rate: Game slows the race by `rate` too, the impact's
 * slow motion). Single player only. Removed with the event (race/doomsday.js).
 */

export const THRONE = {
  win: { fall: 1.3, slow: [1.24, 1.62], bounce: 0.45, cut2: 1.3, cut3: 2.05, crack: [2.15, 2.9], beam: [2.7, 3.3], topple: [3.0, 3.9], fire: [3.0, 3.6], cut4: 4.05, word: 4.35, last: 6.5 },
  lose: { open: [0.15, 0.7], drop: [0.85, 1.45], slow: [1.38, 1.75], shut: [1.55, 1.95], cut2: 1.9, blaze: [2.0, 2.8], cut3: 3.75, word: 4.05, last: 6.7 },
  slowRate: 0.3,
  height: 65, // m above the dais the wreck comes from
  portalUp: 13, // m above the seat his portal opens
};

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _e = new THREE.Euler();
const CRIMSON = new THREE.Color(2.0, 0.25, 0.32);
const FIRE = new THREE.Color(2.2, 0.9, 0.3);
const GREEN = new THREE.Color(0.3, 1.8, 0.6);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};
/** 0..1 over [a, b]. */
const over = (t, [a, b]) => clamp01((t - a) / (b - a));
const $ = (id) => (typeof document === 'undefined' ? null : document.getElementById(id));

export class ThroneCine {
  constructor(game) {
    this.game = game;
    this.reset();
  }

  reset() {
    this.active = false;
    this.done = false;
    this.t = 0;
    this.v = null;
    this.rate = 1;
  }

  /** Begin (mode 'win' or 'lose'): false (and done) where there's no throne. */
  start(boss, mode = 'win') {
    const g = this.game;
    const th = g.world?.riftThrone;
    if (!th || !boss?.v) {
      this.done = true;
      return false;
    }
    this.active = true;
    this.mode = mode;
    this.boss = boss;
    this.t = 0;
    this.rate = 1;
    this.look = null;
    this.shot = -1;
    this.landed = false;
    this.said = false;
    this.toppled = false;
    this.cracked = false;
    this.th = th;
    const v = (this.v = boss.v);
    const S = th.S || 3.2;
    // the throne's own frame: F out of its face, R to its right
    this.F = new THREE.Vector3(Math.sin(th.face), 0, Math.cos(th.face));
    this.R = new THREE.Vector3(Math.cos(th.face), 0, -Math.sin(th.face));
    // where his wreck comes down ('win'): the dais in front of the throne; ('lose') the seat
    this.at = mode === 'win' ? this.P(0, 0, 8) : (th.seatAt?.clone() ?? this.P(0, 1.73 * S, 0.1 * S));
    this.from = this.P(14, THRONE.height, 26);
    // (it comes to rest on its side, turned across the dais; the user, 12 Dec: it used to snap
    // there at the end of the bounce, nearly upside down and half sunk in the stone)
    this.rest = new THREE.Quaternion().setFromEuler(_e.set(0.12, th.face + 1.9, Math.PI / 2 + 0.22, 'YXZ'));
    this.spin = new THREE.Vector3(5.5, 2.2, 3.4);
    // (how it lies as it hits: the tumble's own turn at the end of the fall, which the bounce
    // eases into the rest, so it never jumps)
    this.landQ = new THREE.Quaternion().setFromEuler(_e.set(this.spin.x * THRONE.win.fall, this.spin.y * THRONE.win.fall, this.spin.z * THRONE.win.fall, 'YXZ'));
    this.box = this._boxOf(v.model.root);
    v.scripted = true;
    v.absent = false;
    v.frozen = false;
    v.model.root.visible = mode === 'win';
    // (the player's auto left where it is, still, while the camera is away)
    const p = g.player;
    if (p) {
      // (the speed it had kept for the finish after this shot: FinishCine.start)
      p.heldSpeed = Math.abs(p.speed);
      p.frozen = true;
      p.vx = p.vz = p.speed = 0;
    }
    // (his exit portal: this shot's from now, Boss._escaping lets it be)
    if (boss.escape) boss.escape.held = true;
    th.fx.earth = 0;
    // letterboxed, the HUD away
    document?.body?.classList.add('cine');
    const bars = $('cine');
    if (bars) {
      bars.classList.remove('hidden', 'closing');
      for (const b of bars.querySelectorAll('.cine-bar')) {
        b.style.animation = 'none';
        void b.offsetWidth;
        b.style.animation = '';
      }
    }
    g.doomUI?.hudOn?.(false);
    if (mode === 'win') g.audio?.bossPortal?.();
    return true;
  }

  /** The auto's corners in its own space (its model at rest), for how high a pose has to sit to stay out of the stone. */
  _boxOf(root) {
    const pos = root.position.clone();
    const q = root.quaternion.clone();
    root.position.set(0, 0, 0);
    root.quaternion.identity();
    root.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(root);
    root.position.copy(pos);
    root.quaternion.copy(q);
    root.updateMatrixWorld(true);
    if (b.isEmpty()) b.set(new THREE.Vector3(-0.75, 0, -1.9), new THREE.Vector3(0.75, 2, 1.3));
    const out = [];
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) out.push(new THREE.Vector3(x, y, z));
    return out;
  }

  /** m to lift the auto's origin by so that, turned by q, no corner of it is below the ground. */
  _lift(q) {
    let low = Infinity;
    for (const c of this.box) low = Math.min(low, _w.copy(c).applyQuaternion(q).y);
    return Math.max(0, -low);
  }

  /** A point in the throne's frame: dx to its right, dy up from the dais, dz out of its face. */
  P(dx, dy, dz, out = new THREE.Vector3()) {
    const th = this.th;
    return out.set(th.x + this.F.x * dz + this.R.x * dx, th.y + dy, th.z + this.F.z * dz + this.R.z * dx);
  }

  /** Per frame (real time): the shot's own clock, everything in it. */
  update(dt) {
    if (!this.active) return;
    const W = this.mode === 'win' ? THRONE.win : THRONE.lose;
    // (slow motion over the impact, eased in and out)
    const sl = W.slow;
    const into = smooth((this.t - sl[0] + 0.08) / 0.08);
    const outOf = smooth((this.t - sl[1]) / 0.2);
    this.rate = 1 - (1 - THRONE.slowRate) * into * (1 - outOf);
    this.game.audio?.slowMo?.(this.rate < 0.98 ? 0.75 : 0);
    this.t += dt * this.rate;
    if (this.mode === 'win') this._win();
    else this._lose(dt * this.rate);
    // (the auto's own place kept with its model: what follows it, its fire and smoke, with it)
    const v = this.v;
    const root = v.model.root;
    v.pos.copy(root.position);
    v.renderPos?.copy(root.position);
    v.prevPos?.copy(root.position);
    if (!this.said && this.t >= W.word) {
      this.said = true;
      this._word(this.mode === 'win' ? 'THE IRON KING FALLS' : 'THE THRONE IS HIS', this.mode === 'win' ? 'doom' : 'doom lost');
    }
    if (this.t >= W.last) this._finish();
  }

  _win() {
    const g = this.game;
    const W = THRONE.win;
    const t = this.t;
    const root = this.v.model.root;
    const fx = this.th.fx;
    if (t < W.fall) {
      // out of the storm: falling, faster and faster, tumbling, on fire
      const k = t / W.fall;
      root.position.lerpVectors(this.at, this.from, 1 - k * k);
      _e.set(this.spin.x * t, this.spin.y * t, this.spin.z * t, 'YXZ');
      root.quaternion.setFromEuler(_e);
      root.position.y += this._lift(root.quaternion);
      if (Math.random() < 0.85) g.particles?.burst(_v.copy(root.position), FIRE, 4);
      if (Math.random() < 0.4) g.particles?.burst(_v.copy(root.position), CRIMSON, 2);
    } else {
      if (!this.landed) this._land();
      // a bounce off the stone, turning over onto its side as it goes up and comes down, then
      // still: the turn by the shot's clock (not per frame: in the slow motion a per-frame ease
      // was left far behind and then snapped), always lifted clear of the stone
      const u = clamp01((t - W.fall) / W.bounce);
      const turn = 1 - (1 - u) ** 3;
      root.quaternion.slerpQuaternions(this.landQ, this.rest, turn);
      const hop = u < 1 ? 2.6 * Math.sin(Math.PI * u) * (1 - 0.35 * u) : 0;
      root.position.set(this.at.x, this.at.y + this._lift(root.quaternion) + hop, this.at.z);
      if (Math.random() < 0.35) g.particles?.burst(_v.set(this.at.x, this.at.y + 1.2, this.at.z), FIRE, 2);
    }
    // the throne dying: cracks up its back, the glyphs flickering crimson and then dark
    const c = over(t, W.crack);
    fx.crack = c;
    if (c > 0 && !this.cracked) {
      this.cracked = true;
      g.audio?.throneBreak?.(0.7);
      g.chase?.addShake?.(0.4);
    }
    fx.glyph = c >= 1 ? Math.max(0, 1 - (t - W.crack[1]) / 0.25) : 1;
    // the beam cut away from the throne up, the light running off into the sky
    fx.beam = 1 - over(t, W.beam);
    // the back's upper half breaking off, falling back (falls under its own weight: k² in the piece)
    fx.topple = over(t, W.topple);
    if (fx.topple >= 1 && !this.toppled) {
      this.toppled = true;
      const at = this.P(0, 2, -12, _v);
      g.particles?.dustCloud?.(at, 40, 2.2);
      g.particles?.burst(at, CRIMSON, 30);
      g.audio?.throneBreak?.(1);
      g.audio?.explosion?.(1.4, 0.8, 0);
      g.chase?.addShake?.(0.9);
      g.haptics?.pulse?.(0.9, 0.9, 380);
    }
    fx.fire = 1 - over(t, W.fire);
    // the other Earth backing away, the storm easing (from the throne's death)
    if (t > W.beam[0]) fx.earth = -1;
  }

  _lose() {
    const g = this.game;
    const L = THRONE.lose;
    const t = this.t;
    const v = this.v;
    const root = v.model.root;
    const fx = this.th.fx;
    // his portal, open over the throne, lying flat: he drops out of it
    const portal = this.boss.portal;
    const above = _w.copy(this.at);
    above.y += THRONE.portalUp;
    if (portal) {
      const open = smooth(over(t, L.open));
      const shut = smooth(over(t, L.shut));
      const k = open * (1 - shut);
      portal.visible = k > 0.01;
      portal.position.copy(above);
      portal.rotation.set(-Math.PI / 2, 0, 0);
      portal.scale.setScalar(Math.max(0.01, 2.5 * k));
      if (portal.children[0]) portal.children[0].rotation.z += 0.07;
    }
    if (t < L.drop[0]) {
      root.visible = false;
      return;
    }
    root.visible = true;
    const d = over(t, L.drop);
    // straight down, level, facing out over his worlds; the nose down a touch, levelling as it comes
    root.position.lerpVectors(above, this.at, d * d);
    root.position.y += 0.05;
    root.quaternion.setFromEuler(_e.set(0.25 * (1 - d), this.th.face, 0, 'YXZ'));
    if (d < 1 && Math.random() < 0.6) g.particles?.burst(_v.copy(root.position), GREEN, 3);
    if (d >= 1 && !this.landed) {
      this.landed = true;
      const at = _v.copy(this.at);
      at.y += 0.6;
      g.particles?.burst(at, GREEN, 70);
      g.particles?.sparks(at, 30);
      g.particles?.dustCloud?.(at, 20, 1.4);
      g.audio?.crash?.(13, 0.9, 0);
      g.audio?.throneRise?.();
      g.chase?.addShake?.(0.7);
      g.haptics?.pulse?.(1, 0.8, 360);
    }
    // the throne his again: the glyphs ablaze, the beam flaring wide and bright, the fires roaring
    const b = smooth(over(t, L.blaze));
    fx.glyph = 1 + 1.6 * b;
    fx.beam = 1 + 1.7 * b;
    fx.fire = 1 + 0.9 * b;
    // then the other Earth: down on this one, faster and faster, until it fills the sky
    if (t >= L.cut3) {
      fx.earth = 1;
      const pp = g.post?.params;
      const w = t - L.cut3;
      if (pp && w > 0.6) {
        pp.flashColor.setRGB(1, 0.22, 0.25);
        pp.flash = Math.max(pp.flash || 0, 0.18 * (0.5 + 0.5 * Math.sin(w * 5)) * Math.min(1, (w - 0.6) * 1.5));
      }
      g.chase?.addShake?.(Math.min(0.06, 0.012 * w));
    }
  }

  _land() {
    const g = this.game;
    this.landed = true;
    const at = _v.set(this.at.x, this.at.y + 1, this.at.z);
    g.particles?.burst(at, CRIMSON, 90);
    g.particles?.burst(at, FIRE, 70);
    g.particles?.burst(at, GREEN, 30);
    g.particles?.sparks(at, 60);
    g.particles?.dustCloud?.(at, 34, 1.8);
    g.audio?.explosion?.(1.8, 1, 0);
    g.audio?.crash?.(16, 0.9, 0);
    g.chase?.addShake?.(1);
    g.haptics?.pulse?.(1, 1, 460);
    const pp = g.post?.params;
    if (pp) {
      pp.flashColor.setRGB(1, 0.55, 0.3);
      pp.flash = Math.max(pp.flash || 0, 0.55);
    }
  }

  /** The big word in the letterbox (cls: 'doom' his fall, 'doom lost' the throne his). */
  _word(text, cls) {
    const el = $('cineWord');
    if (!el) return;
    el.textContent = text;
    el.className = 'cine-word';
    void el.offsetWidth; // (restart its animation)
    el.className = `cine-word pop ${cls}`;
  }

  /**
   * The camera, while it lasts, shot by shot (cut, not swept: each its own place).
   *  win:  1 low on the steps, looking up as he comes down out of the storm;
   *        2 close and side on to the impact (slow motion);
   *        3 low behind his wreck, up at the throne as it cracks and breaks;
   *        4 craning up and away, the broken throne and the other Earth backing off.
   *  lose: 1 out in front, the portal over the seat and his drop onto it;
   *        2 low, pushing in, up at him on the throne ablaze;
   *        3 wide from the ring's edge, the other Earth rushing in over it.
   */
  camera(dt) {
    if (!this.active) return;
    const cam = this.game.camera;
    const t = this.t;
    const S = this.th.S || 3.2;
    const pos = _v;
    const look = _w;
    let fov = 50;
    let shot;
    let ease = 3;
    if (this.mode === 'win') {
      const W = THRONE.win;
      const root = this.v.model.root;
      if (t < W.cut2) {
        shot = 0;
        this.P(-16 + t * 1.5, 2.4, 25, pos);
        look.copy(root.position).lerp(this.at, 0.25);
        ease = 10;
        fov = 60;
      } else if (t < W.cut3) {
        shot = 1;
        const u = (t - W.cut2) / (W.cut3 - W.cut2);
        this.P(9.5 - u * 1.2, 1.3 + u * 0.4, 14 - u * 0.8, pos);
        look.copy(this.at);
        look.y += 1;
        ease = 14;
        fov = 42;
      } else if (t < W.cut4) {
        shot = 2;
        const u = smooth((t - W.cut3) / (W.cut4 - W.cut3));
        this.P(-4 + u * 1.2, 1.1 + u * 0.8, 19.5 - u * 3.5, pos);
        this.P(0, 4.4 * S - u * 1.2 * S, -1.3 * S, look);
        fov = 56;
      } else {
        shot = 3;
        const u = smooth((t - W.cut4) / (W.last - W.cut4));
        this._wide(pos, look, 42 + 34 * u, 7 + 22 * u, 8 + 6 * u);
        fov = 58;
      }
    } else {
      const L = THRONE.lose;
      if (t < L.cut2) {
        shot = 0;
        const u = t / L.cut2;
        this.P(-11 + u * 2, 5 + u, 36 - u * 4, pos);
        this.P(0, 1.73 * S + 5.5 - u * 2.5, 0, look);
        fov = 50;
      } else if (t < L.cut3) {
        shot = 1;
        const u = smooth((t - L.cut2) / (L.cut3 - L.cut2));
        this.P(2.8 - u * 1.4, 2.6 + u * 3.4, 25 - u * 12, pos);
        look.copy(this.at).lerp(this.P(0, 4.6 * S, -1.3 * S, _tmp), 0.3 - 0.18 * u);
        fov = 46 - 12 * u;
      } else {
        shot = 2;
        const u = smooth((t - L.cut3) / (L.last - L.cut3));
        this._wide(pos, look, 92 - 10 * u, 3.5 + 2 * u, 14 + 8 * u);
        fov = 64;
      }
    }
    // (a cut is a cut: the new place at once; within a shot, eased)
    // (its own place kept: the race's camera has moved the real one since the last frame)
    if (shot !== this.shot || !this.look) {
      this.shot = shot;
      this.pos = pos.clone();
      this.look = look.clone();
    } else {
      this.pos.lerp(pos, 1 - Math.exp(-dt * 8));
      this.look.lerp(look, 1 - Math.exp(-dt * ease));
    }
    cam.position.copy(this.pos);
    cam.lookAt(this.look);
    const want = Math.min(88, this.game.chase?.screenFov ? this.game.chase.screenFov(fov) : fov);
    if (Math.abs(cam.fov - want) > 0.01) {
      cam.fov = want;
      cam.updateProjectionMatrix();
    }
  }

  /**
   * A wide shot with the other Earth in it: from the throne's far side from the Earth, dist m
   * off and up m high, looking over the throne (lift m up it) toward the Earth.
   */
  _wide(pos, look, dist, up, lift) {
    const th = this.th;
    const earth = th.earth;
    const dir = _dir.set(this.F.x, 0.4, this.F.z);
    if (earth) dir.set(earth.position.x - th.x, earth.position.y - th.y, earth.position.z - th.z);
    dir.normalize();
    const hx = dir.x;
    const hz = dir.z;
    const hl = Math.hypot(hx, hz) || 1;
    // (a little round to one side, so the throne isn't square in front of the Earth)
    const a = Math.atan2(hx / hl, hz / hl) + 0.5;
    pos.set(th.x - Math.sin(a) * dist, th.y + up, th.z - Math.cos(a) * dist);
    look.set(th.x, th.y + lift, th.z).addScaledVector(dir, dist * 0.9);
  }

  /** Its end: the race over (Game._bossStep: the results), the letterbox away, time as it was. */
  _finish() {
    this.active = false;
    this.done = true;
    this.rate = 1;
    this.game.audio?.slowMo?.(0);
    this._bars(false);
  }

  _bars(on) {
    if (on) return;
    document?.body?.classList.remove('cine');
    const bars = $('cine');
    bars?.classList.add('hidden');
    bars?.classList.remove('closing');
    const el = $('cineWord');
    if (el) el.className = 'cine-word';
  }

  /** Put away (out of the fight): the player's auto its own again. */
  end() {
    if (this.v) this.v.scripted = false;
    const p = this.game.player;
    if (p && (this.active || this.done)) {
      p.frozen = false;
      p.heldSpeed = 0;
    }
    if (this.active) {
      this.game.audio?.slowMo?.(0);
      this._bars(false);
    }
    if (this.boss?.portal) this.boss.portal.visible = false;
    this.boss = null;
    this.reset();
  }
}

const _tmp = new THREE.Vector3();
const _dir = new THREE.Vector3();
