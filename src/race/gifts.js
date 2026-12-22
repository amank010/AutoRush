import * as THREE from 'three';
import { makeCanvas, canvasTexture } from '../world/textures.js';
import { stations } from './nitroSpots.js';

/**
 * Gifts (the Christmas event's Park Street, race/christmas.js; a layout with `gifts`): what lies
 * in the road there is wrapped. The colour tells the kind, what's inside is the surprise (the
 * user's pick, 21 Dec 2026):
 *
 *  - blue: nitro, the canisters (race/Pickups.js), bigger the further back, as ever;
 *  - red: a weapon (weapons/WeaponPickups.js), every red gift alike whatever is in it;
 *  - green: a repair (weapons/RepairPickups.js), a plum-cake tin inside;
 *  - gold: points, at every second station, between the blue and the red (new here: GoldGifts);
 *  - Santa's sack: once, on the player's last lap, just round the turn at Allen Park;
 *  - a fake gift: a mine (laid by anyone, Combat) in gift paper, a lamp blinking in its bow.
 *
 * Nothing about how they are taken changes: the cans, weapons and kits keep their places, their
 * reach, their respawns and the rivals' wants (AIDriver); only how they look (dress). Every
 * other track keeps them as they were. Drive through one and it opens (open: the lid flies,
 * ribbons burst, what was inside rises over the auto, under a second).
 */

const DRAW_DISTANCE = 220;
const GOLD_REACH = 1.2; // m across: the gold sits between the blue and the red, 3.2 m from each, and can't be had with either
const GOLD_RESPAWN = 7;
const BOX = 0.86; // m, the gift's side

/** The kinds' paper, ribbon and ring colours. */
export const GIFT_LOOK = {
  nitro: { paper: '#2a6fdc', ribbon: '#f2f6ff', ring: '#3aa0ff', motif: 'flakes', motifColor: 'rgba(255,255,255,0.9)' },
  weapon: { paper: '#c4122f', ribbon: '#e8b53a', ring: '#ff5a2e', motif: 'stars', motifColor: '#f2c14e' },
  gold: { paper: '#e2b23a', ribbon: '#c4122f', ring: '#ffd23f', motif: 'stripes', motifColor: '#f6d77a' },
  repair: { paper: '#1f7a3e', ribbon: '#f4f1ea', ring: '#39e07c', motif: 'dots', motifColor: '#f4f1ea' },
  fake: { paper: '#c4122f', ribbon: '#e8b53a', ring: '#ff2a6a', motif: 'stars', motifColor: '#f2c14e' },
};

/** [s, d] of each gold gift round a lap: the middle of every second station (the first's included). */
export function goldSpots(track) {
  return stations(track)
    .filter((_, k) => k % 2 === 0)
    .map((st) => [st.s, 0]);
}

// ------------------------------------------------------------------ the look

const texCache = new Map();
function paperTexture(kind) {
  if (texCache.has(kind)) return texCache.get(kind);
  const L = GIFT_LOOK[kind];
  const c = makeCanvas(128, 128);
  const x = c.getContext('2d');
  x.fillStyle = L.paper;
  x.fillRect(0, 0, 128, 128);
  x.fillStyle = L.motifColor;
  x.strokeStyle = L.motifColor;
  if (L.motif === 'flakes') {
    x.lineWidth = 3;
    for (const [cx, cy, r] of [[25, 25, 11], [90, 35, 9], [55, 75, 13], [20, 105, 8], [105, 105, 11]]) {
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI) / 3;
        x.beginPath();
        x.moveTo(cx - Math.cos(a) * r, cy - Math.sin(a) * r);
        x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        x.stroke();
      }
    }
  } else if (L.motif === 'stars') {
    for (const [cx, cy, r] of [[25, 30, 10], [90, 25, 8], [60, 75, 12], [20, 105, 7], [105, 100, 10]]) {
      x.beginPath();
      for (let i = 0; i <= 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 ? r * 0.45 : r;
        x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      }
      x.fill();
    }
  } else if (L.motif === 'stripes') {
    for (let k = -128; k < 256; k += 32) {
      x.beginPath();
      x.moveTo(k, 0);
      x.lineTo(k + 14, 0);
      x.lineTo(k + 14 + 128, 128);
      x.lineTo(k + 128, 128);
      x.fill();
    }
  } else if (L.motif === 'dots') {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      x.beginPath();
      x.arc(16 + i * 32 + (j % 2) * 16, 16 + j * 32, 5.5, 0, Math.PI * 2);
      x.fill();
    }
  }
  // (a darker edge round each face: the box reads as a box, unlit)
  x.strokeStyle = 'rgba(20,10,30,0.45)';
  x.lineWidth = 6;
  x.strokeRect(0, 0, 128, 128);
  const t = canvasTexture(c, { repeat: false });
  texCache.set(kind, t);
  return t;
}

const matCache = new Map();
const giftMats = (kind) => {
  if (!matCache.has(kind)) {
    const L = GIFT_LOOK[kind];
    matCache.set(kind, {
      paper: new THREE.MeshBasicMaterial({ map: paperTexture(kind), color: new THREE.Color(1.25, 1.25, 1.25) }),
      ribbon: new THREE.MeshBasicMaterial({ color: new THREE.Color(L.ribbon).multiplyScalar(1.2) }),
      ring: new THREE.MeshBasicMaterial({ color: new THREE.Color(L.ring).multiplyScalar(2), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
      beam: new THREE.MeshBasicMaterial({ color: new THREE.Color(L.ring).multiplyScalar(1.1), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
    });
  }
  return matCache.get(kind);
};

let GEO = null;
const geos = () =>
  (GEO ||= {
    box: new THREE.BoxGeometry(BOX, BOX * 0.84, BOX),
    lid: new THREE.BoxGeometry(BOX * 1.06, BOX * 0.18, BOX * 1.06),
    bandA: new THREE.BoxGeometry(BOX * 1.03, BOX * 0.86, BOX * 0.16),
    bandB: new THREE.BoxGeometry(BOX * 0.16, BOX * 0.86, BOX * 1.03),
    lidA: new THREE.BoxGeometry(BOX * 1.08, BOX * 0.2, BOX * 0.16),
    lidB: new THREE.BoxGeometry(BOX * 0.16, BOX * 0.2, BOX * 1.08),
    loop: new THREE.TorusGeometry(BOX * 0.15, BOX * 0.05, 6, 16),
    tail: new THREE.BoxGeometry(BOX * 0.08, BOX * 0.02, BOX * 0.26),
    ring: new THREE.RingGeometry(1.0, 1.3, 6),
    beam: new THREE.CylinderGeometry(0.55, 0.95, 4.4, 6, 1, true),
    lamp: new THREE.SphereGeometry(BOX * 0.07, 10, 8),
    sack: new THREE.SphereGeometry(0.62, 20, 14),
    neck: new THREE.CylinderGeometry(0.1, 0.22, 0.4, 14),
    tie: new THREE.TorusGeometry(0.16, 0.035, 8, 20),
  });

/**
 * A gift box: { group, lid } (the lid a group of its own, to fly off when it opens). Its
 * bottom on y = 0. lamp: a red lamp in the bow's knot (a fake gift's; Combat blinks it).
 */
export function giftBox(kind, { lamp = false } = {}) {
  const g = geos();
  const m = giftMats(kind);
  const group = new THREE.Group();
  const body = new THREE.Group();
  const h = BOX * 0.84;
  const box = new THREE.Mesh(g.box, m.paper);
  box.position.y = h / 2;
  const a = new THREE.Mesh(g.bandA, m.ribbon);
  const b = new THREE.Mesh(g.bandB, m.ribbon);
  a.position.y = b.position.y = h / 2;
  body.add(box, a, b);
  const lid = new THREE.Group();
  lid.position.y = h;
  const top = new THREE.Mesh(g.lid, m.paper);
  const la = new THREE.Mesh(g.lidA, m.ribbon);
  const lb = new THREE.Mesh(g.lidB, m.ribbon);
  lid.add(top, la, lb);
  for (const s of [-1, 1]) {
    const loop = new THREE.Mesh(g.loop, m.ribbon);
    loop.position.set(s * BOX * 0.13, BOX * 0.2, 0);
    loop.rotation.set(0, Math.PI / 2, s * 0.65);
    const tail = new THREE.Mesh(g.tail, m.ribbon);
    tail.position.set(s * BOX * 0.1, BOX * 0.1, BOX * 0.14);
    tail.rotation.y = s * 0.5;
    lid.add(loop, tail);
  }
  if (lamp) {
    const l = new THREE.Mesh(g.lamp, LAMP_MAT);
    l.position.y = BOX * 0.26;
    lid.add(l);
    group.userData.lamp = l;
  }
  group.add(body, lid);
  group.userData.lid = lid;
  group.userData.body = body;
  return group;
}
const LAMP_MAT = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2030').multiplyScalar(2.4), toneMapped: false });

/** Santa's sack: a full red sack tied with gold, a glowing star on it. Its bottom on y = 0. */
function sackMesh() {
  const g = geos();
  const group = new THREE.Group();
  const red = new THREE.MeshBasicMaterial({ color: new THREE.Color('#b3172b').multiplyScalar(1.2) });
  const gold = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e0b13c').multiplyScalar(1.3) });
  const sack = new THREE.Mesh(g.sack, red);
  sack.scale.set(1, 1.05, 0.9);
  sack.position.y = 0.62;
  const neck = new THREE.Mesh(g.neck, red);
  neck.position.y = 1.32;
  const tie = new THREE.Mesh(g.tie, gold);
  tie.rotation.x = Math.PI / 2;
  tie.position.y = 1.22;
  const shape = new THREE.Shape();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 0.09 : 0.21;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const star = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd34d').multiplyScalar(2), toneMapped: false, side: THREE.DoubleSide }));
  star.position.set(0, 0.7, 0.57);
  group.add(sack, neck, tie, star);
  return group;
}

// ------------------------------------------------------------------ gifts on a track

export class Gifts {
  /** scene: the world's; glowTexture: its soft glow. */
  constructor(scene, glowTexture) {
    this.scene = scene;
    this.glowTexture = glowTexture;
    this.group = new THREE.Group();
    this.group.name = 'gifts';
    scene.add(this.group);
    this.on = false;
    this.gold = [];
    this.sack = null;
    this.opening = [];
    this.focusS = null;
    this.track = null;
  }

  /** A track up: gifts if its layout has them (layout.gifts), the gold laid out; else none. */
  setTrack(track) {
    this.track = track;
    this.on = !!track?.layout?.gifts;
    for (const it of this.gold) this.group.remove(it.root);
    this.gold = [];
    if (this.sack) this.group.remove(this.sack.root);
    this.sack = null;
    for (const o of this.opening) this.scene.remove(o.root);
    this.opening = [];
    if (!this.on) return;
    const m = giftMats('gold');
    const g = geos();
    const fr = {};
    for (const [s, d] of goldSpots(track)) {
      const it = this._item(track, s, d, giftBox('gold'), m, g, fr);
      it.gold = true;
      this.gold.push(it);
    }
    // Santa's sack: just round the turn at Allen Park, on the player's last lap (layout.gifts.sack:
    // m round the lap, or [a mark of the layout's, m on from it])
    const sack = track.layout.gifts.sack;
    const sackS = Array.isArray(sack) ? (track.cpS[track.layout.marks?.[sack[0]]] ?? NaN) + sack[1] : sack;
    if (Number.isFinite(sackS)) {
      this.sack = this._item(track, sackS, 0, sackMesh(), m, g, fr);
      this.sack.active = false;
      this.sack.root.visible = false;
    }
  }

  _item(track, s, d, model, m, g, fr) {
    track.frameAt(s, fr);
    const root = new THREE.Group();
    root.position.set(fr.x + fr.rx * d, fr.y, fr.z + fr.rz * d);
    const spin = new THREE.Group();
    spin.position.y = 0.5;
    spin.add(model);
    let glow = null;
    if (this.glowTexture) {
      glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTexture, color: new THREE.Color('#ffd23f'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.75 }));
      glow.scale.set(2.8, 2.8, 1);
      glow.position.y = 0.4;
      spin.add(glow);
    }
    const ring = new THREE.Mesh(g.ring, m.ring);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    const beam = new THREE.Mesh(g.beam, m.beam);
    beam.position.y = 2.6;
    const show = new THREE.Group();
    show.add(spin, ring, beam);
    root.add(show);
    this.group.add(root);
    const proj = { index: 0, s: 0, d: 0, y: 0 };
    track.project(root.position.x, root.position.z, track.indexAt(s), proj, fr.y);
    return { root, show, spin, glow, ring, beam, model, s: proj.s, d: proj.d, y: fr.y, active: true, timer: 0, phase: Math.random() * 6 };
  }

  /**
   * Dress the cans, weapons and kits as gifts (on a gifts track), or take the paper off (any
   * other). Again after WeaponPickups.setOnline (it rebuilds a station's model). Idempotent.
   */
  dress(nitro, weapons, repairs) {
    const on = this.on;
    const wrap = (it, kind, keep) => {
      if (on) {
        if (!it.gift || it.gift.parent !== it.spin) {
          it.gift = giftBox(kind);
          it.gift.position.y = -0.45;
          it.gift.scale.setScalar(1.15);
          it.spin.add(it.gift);
        }
        for (const c of it.spin.children) if (c !== it.gift && !keep(c)) c.visible = false;
        if (it.ring && !it.ring.userData.mat0) {
          it.ring.userData.mat0 = it.ring.material;
          it.beam.userData.mat0 = it.beam.material;
        }
        const m = giftMats(kind);
        if (it.ring) it.ring.material = m.ring;
        if (it.beam) it.beam.material = m.beam;
        if (it.glow?.material) {
          it.glow.userData.color0 ||= it.glow.material.color.clone();
          it.glow.material = it.glow.material.clone();
          it.glow.material.color.set(GIFT_LOOK[kind].ring);
        }
      } else if (it.gift) {
        it.spin.remove(it.gift);
        it.gift = null;
        for (const c of it.spin.children) c.visible = true;
        if (it.ring?.userData.mat0) {
          it.ring.material = it.ring.userData.mat0;
          it.beam.material = it.beam.userData.mat0;
          it.ring.userData.mat0 = it.beam.userData.mat0 = null;
        }
        if (it.glow?.userData.color0) it.glow.material.color.copy(it.glow.userData.color0);
      }
    };
    for (const it of nitro?.items || []) wrap(it, 'nitro', (c) => c === it.spin.children[1]);
    for (const it of weapons?.items || []) wrap(it, 'weapon', (c) => c === it.glow);
    for (const it of repairs?.items || []) wrap(it, 'repair', (c) => c === it.glow);
  }

  /** A fake gift for Combat to lay (a mine on a gifts track): a red box, its lamp in the bow. */
  fakeMesh() {
    const g = giftBox('fake', { lamp: true });
    g.scale.setScalar(0.78);
    return g;
  }

  reset() {
    this.focusS = null;
    for (const it of this.gold) {
      it.active = true;
      it.timer = 0;
      it.root.visible = true;
      it.root.scale.setScalar(1);
    }
    if (this.sack) {
      this.sack.active = false;
      this.sack.root.visible = false;
      this.sack.taken = false;
    }
    for (const o of this.opening) this.scene.remove(o.root);
    this.opening = [];
  }

  /** Santa's sack, for the player's last lap (once a race: taken stays taken). */
  showSack() {
    const k = this.sack;
    if (!k || k.taken || k.active) return false;
    k.active = true;
    k.root.visible = true;
    k.root.scale.setScalar(0.01);
    return true;
  }

  /** As NitroPickups.hideNear: what's on the stretch being driven is drawn, nothing far off or in the lens. */
  hideNear(camera) {
    if (!this.on) return;
    const at = this.focusS;
    const list = this.sack ? [...this.gold, this.sack] : this.gold;
    for (const it of list) {
      const dx = camera.position.x - it.root.position.x;
      const dz = camera.position.z - it.root.position.z;
      it.show.visible = dx * dx + dz * dz < DRAW_DISTANCE * DRAW_DISTANCE && (at === null || Math.abs(this.track.deltaS(at, it.s)) < DRAW_DISTANCE * 1.4);
      const near = dx * dx + dz * dz < 2.4 * 2.4 && Math.abs(camera.position.y - it.y - 2.6) < 3.5;
      it.beam.visible = !near;
      if (it.glow) it.glow.visible = !near;
    }
  }

  /**
   * Spin them; anyone through a gold gift takes it (a rival's is just gone for a while), only
   * the player the sack. Returns [{ vehicle, kind: 'gold' | 'sack', pos }].
   */
  update(dt, vehicles, time, player) {
    const events = [];
    if (!this.on) return events;
    const step = (it, kind, reach, who) => {
      if (!it.active) {
        if (kind === 'sack') return;
        it.timer -= dt;
        if (it.timer <= 0) {
          it.active = true;
          it.root.visible = true;
        }
        return;
      }
      const sc = Math.min(1, it.root.scale.x + dt * 3);
      it.root.scale.setScalar(sc);
      it.spin.rotation.y += dt * 1.6;
      it.spin.position.y = 0.5 + Math.sin(time * 2.8 + it.phase) * 0.14;
      const pulse = 1 + Math.sin(time * 5 + it.phase) * 0.1;
      it.ring.scale.set(pulse, pulse, 1);
      for (const v of who) {
        if (!v || v.absent || v.crash || v.wrecked || !v.proj || Math.abs(v.pos.y - it.y) > 2.5) continue;
        if (Math.abs(this.track.deltaS(v.proj.s, it.s)) < 2 && Math.abs(v.proj.d - it.d) < reach) {
          it.active = false;
          it.timer = GOLD_RESPAWN;
          it.root.visible = false;
          it.root.scale.setScalar(0.01);
          if (kind === 'sack') it.taken = true;
          events.push({ vehicle: v, kind, item: it, pos: it.root.position.clone().add(new THREE.Vector3(0, 0.9, 0)) });
          break;
        }
      }
    };
    for (const it of this.gold) step(it, 'gold', GOLD_REACH, vehicles);
    if (this.sack) step(this.sack, 'sack', 2.2, [player]);
    return events;
  }

  /**
   * A gift opens (under a second, no slow motion): 0.0 s it lifts off the road; 0.15 s the lid
   * flies, ribbons burst; 0.7 s it's gone. What was inside is said once, by the HUD's call-out
   * (Game._giftOpened and the pickup loops), never again over the auto. pos: the gift's; kind:
   * its paper ('nitro' | 'weapon' | 'gold' | 'repair' | 'sack'); particles: the ribbons' burst
   * (a rival's gift; the player's has its own, bigger one).
   */
  open(pos, kind, particles) {
    if (!this.on) return;
    const root = new THREE.Group();
    root.position.copy(pos).add(new THREE.Vector3(0, -0.5, 0));
    const box = kind === 'sack' ? sackMesh() : giftBox(kind);
    root.add(box);
    this.scene.add(root);
    this.opening.push({ root, box, t: 0, spinV: (Math.random() - 0.5) * 9, kind });
    // the ribbons and the paper, burst
    if (particles) {
      const L = GIFT_LOOK[kind === 'sack' ? 'gold' : kind];
      particles.burst(pos, new THREE.Color(L.ribbon).multiplyScalar(2), 26);
      particles.burst(pos, new THREE.Color(L.paper).multiplyScalar(2), 22);
    }
  }

  /** The openings, each frame. */
  stepOpen(dt) {
    for (let i = this.opening.length - 1; i >= 0; i--) {
      const o = this.opening[i];
      o.t += dt;
      const t = o.t;
      const lid = o.box.userData.lid;
      // lifts off the road
      o.root.position.y += dt * (t < 0.15 ? 5 : 1.2);
      o.root.rotation.y += dt * 2;
      if (lid && t > 0.15) {
        lid.position.y += dt * 6;
        lid.rotation.x += dt * o.spinV;
        lid.rotation.z += dt * o.spinV * 0.7;
      }
      const shrink = THREE.MathUtils.clamp(1 - (t - 0.3) / 0.35, 0, 1);
      o.box.scale.setScalar(Math.max(0.01, shrink));
      if (t > 0.78) {
        this.scene.remove(o.root);
        this.opening.splice(i, 1);
      }
    }
  }
}
