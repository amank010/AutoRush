import * as THREE from 'three';
import { AUTO_HP } from './arsenal.js';

/**
 * What makes the player's blows land (the user's list of 28 Dec): the vehicle struck blinks white and
 * is squashed on its springs; a heavy blow (a shotgun close up, a rocket, a hard ram) slows the action
 * for a tenth of a second, swings a crescent of light across what it hit and crunches low; hits that
 * keep coming climb in pitch; and what they've taken off adds up in one small number by the health bar
 * (ui/hud.js).
 *
 * Only what is seen and heard: nobody loses a point of health, and nobody is pushed further, by any of
 * it. Kept in bounds: a stream of rounds blinks at most every FLASH_GAP (under three a second) and is a
 * faint glow in between; the action slows at most every STOP_GAP, and never online, where one player's
 * clock can't stop.
 */
const FLASH_HOLD = 0.045, FLASH_FADE = 0.11; // s (real): full white, then going
const FLASH_GAP = 0.4; // s between two full blinks on one vehicle
const GLOW = 0.16; // … how white it stays while more rounds land in between
const FLASH_NEAR = 2.2; // m: closer than this to the camera it isn't blinked (it would fill the screen)
const STOP = 0.12, STOP_LOW = 0.68, STOP_GAP = 0.8; // s: how long a heavy blow slows the action, and to what share of its speed
const COMBO = 1.2; // s without a hit and the count starts again
const HARD_RAM = 5; // m/s closing speed: from here a ram is a blow, not a brush
const STIFF = 900, DAMP = 26; // the squash's spring (1/s², 1/s)
const white = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
const _d = new THREE.Vector3();

export class HitFeel {
  constructor(game) {
    this.game = game;
    this.on = new Map(); // vehicle -> { t, flash, gap, glow, sq, v, mesh, body }
    this.free = [];
    this.t = 0; // (real seconds)
    this.clear();
  }

  /** The white of a hit drawn for a moment (as Debris.precompile: its shader is compiled behind the loading screen, not at the first hit). */
  precompile(scene, compile) {
    if (!this.free.length) this.free.push(new THREE.Mesh(new THREE.BoxGeometry(), white()));
    const m = this.free[0];
    m.visible = true;
    m.frustumCulled = false;
    scene.add(m);
    const out = compile();
    m.removeFromParent();
    return out;
  }

  clear() {
    for (const [o, s] of this.on) {
      this._drop(s);
      o.tally = null;
    }
    this.on.clear();
    this.combo = 0;
    this.comboT = -9;
    this.stopT = -9;
    this.sweepT = -9;
  }

  /** One more hit in a row (rounds landing within a blink of each other are one): how many so far. */
  count() {
    this.combo = this.t - this.comboT > COMBO ? 1 : this.combo + 1;
    this.comboT = this.t;
    return this.combo;
  }

  /** What a run of hits has taken off `o`: one number, adding up while they keep coming (hud.js shows it). */
  _tally(o, dmg) {
    const now = this.t;
    if (!o.tally || now - o.tally.t > COMBO) o.tally = { n: 0, t: now, seq: 0 };
    o.tally.n += dmg;
    o.tally.t = now;
    o.tally.seq++;
  }

  /** The player's round, pellet or blast landed on `o` at `at` from `from`; weapon; dmg: what it takes off. */
  hit(o, at, from, { dmg = 0, blast = false, weapon = 'mg' } = {}) {
    this._tally(o, dmg);
    const heavy = blast || ((weapon === 'shotgun' || weapon === 'pellet') && dmg > AUTO_HP * 0.04);
    this._blink(o, heavy ? 1 : 0.72);
    this._squash(o, heavy ? 1.5 : 0.35);
    if (heavy) this._blow(o, at, from, blast ? 1.5 : 1.05, 1);
  }

  /** The player and `o` ran into each other at `imp` m/s, at `at` (the bodies' own shove is the physics': Vehicle.knock). */
  ram(o, imp, at) {
    if (imp < HARD_RAM) return;
    const k = Math.min(1, (imp - HARD_RAM) / 7);
    this.count();
    this._blink(o, 0.55 + 0.45 * k);
    this._squash(o, 0.8 + 0.9 * k);
    this._squash(this.game.player, 0.4 + 0.4 * k);
    this._blow(o, at, this.game.player.pos, 0.85 + 0.55 * k, k);
  }

  /** The player's fire has wrecked it: white all over, whenever it last blinked. */
  kill(o) {
    const s = this._of(o);
    if (s) s.gap = 0;
    this._blink(o, 1);
    this._squash(o, 1.7);
  }

  /** A heavy blow: the action slowed a moment, the crescent, sparks at speed, the crunch. */
  _blow(o, at, from, size, k) {
    const g = this.game;
    if (this.t - this.stopT > STOP_GAP && k > 0.3) {
      this.stopT = this.t;
      g.hitStop?.(STOP, STOP_LOW);
    }
    if (this.t - this.sweepT < 0.12) return; // (a shotgun's pellets: one sweep between them)
    this.sweepT = this.t;
    if (at && from) {
      _d.subVectors(at, from).normalize();
      g.combat?.fx?.sweep?.(at, _d, size, !!o.police);
      g.particles?.hitSparks?.(at, _d, 10 + Math.round(8 * k), 1.3 + 0.4 * k, 1.7);
    }
    g.audio?.crunch?.(0.55 + 0.45 * k, !!o.police, this.combo);
  }

  _of(o) {
    let s = this.on.get(o);
    if (s) return s;
    const body = o.model?.detail?.casters?.[0];
    if (!body?.parent || !body.geometry) return null;
    s = { flash: 0, hold: 0, gap: 0, glow: 0, sq: 0, v: 0, body, mesh: null };
    this.on.set(o, s);
    return s;
  }

  _blink(o, k) {
    const s = this._of(o);
    if (!s) return;
    if (s.gap > 0) {
      s.glow = Math.max(s.glow, GLOW);
      return;
    }
    s.gap = FLASH_GAP;
    s.flash = k;
    s.hold = FLASH_HOLD;
  }

  _squash(o, k) {
    const s = this._of(o);
    if (s) s.v = Math.min(3.4, s.v + 2.1 * k);
  }

  _drop(s) {
    s.body.parent?.scale.set(1, 1, 1);
    if (!s.mesh) return;
    s.mesh.removeFromParent();
    this.free.push(s.mesh);
    s.mesh = null;
  }

  /** dt: the wall's seconds (what is felt keeps its own time, whatever the action does). */
  update(dt) {
    this.t += dt;
    const cam = this.game.camera?.position;
    for (const [o, s] of this.on) {
      s.gap -= dt;
      if (s.hold > 0) s.hold -= dt;
      else s.flash = Math.max(0, s.flash - (dt / FLASH_FADE) * Math.max(0.35, s.flash));
      s.glow = Math.max(0, s.glow - dt * 0.9);
      // the squash: down on its wheels and out, and back up a touch past where it was
      const n = Math.max(1, Math.ceil(dt / 0.008));
      for (let i = 0; i < n; i++) {
        s.v += (-STIFF * s.sq - DAMP * s.v) * (dt / n);
        s.sq += s.v * (dt / n);
      }
      const q = THREE.MathUtils.clamp(s.sq, -0.04, 0.085), P = s.body.parent;
      P?.scale.set(1 + q * 0.55, 1 - q, 1 + q * 0.35);
      const w = Math.max(s.flash, s.glow), p = o.renderPos || o.pos;
      const show = w > 0.01 && P && (!cam || !p || cam.distanceTo(p) > FLASH_NEAR + 1.4) && !o.absent;
      if (show && !s.mesh) {
        s.mesh = this.free.pop() || new THREE.Mesh(s.body.geometry, white());
        s.mesh.geometry = s.body.geometry;
        s.mesh.frustumCulled = false;
        s.mesh.renderOrder = 5;
        s.mesh.name = 'hit-flash';
        s.mesh.position.copy(s.body.position);
        s.mesh.quaternion.copy(s.body.quaternion);
        s.mesh.scale.copy(s.body.scale);
        P.add(s.mesh);
      }
      if (s.mesh) {
        s.mesh.visible = !!show;
        s.mesh.material.opacity = Math.min(1, w);
      }
      if (w <= 0.01 && s.gap <= 0 && Math.abs(s.sq) < 0.001 && Math.abs(s.v) < 0.02) {
        this._drop(s);
        this.on.delete(o);
      }
    }
  }
}
