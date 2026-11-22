import * as THREE from 'three';
import { stations } from '../race/nitroSpots.js';

/**
 * Weapons lying in the road: a rifle, a shotgun, grenades and a rocket
 * launcher, each spinning over a glowing ring, each beside a nitro canister
 * across the road (nitroSpots.stations: the user's call, you take one or the
 * other). Drive through one to take it (anyone can: the rivals go for them too,
 * AIDriver); it comes back a while later. No repairs: an auto's ARMOUR upgrade
 * is what keeps it going (the user's rule). Laid out from the track alone, so
 * every browser in an online race has the same ones in the same places.
 */

const DRAW_DISTANCE = 200; // m: further off, not drawn
const RESPAWN = 14; // s before a taken one is back
const SHOW = {
  rifle: { mesh: 'rifle', scale: 2.1, tilt: 0.3, color: '#ff7a2e' },
  shotgun: { mesh: 'shotgun', scale: 2.1, tilt: 0.3, color: '#ff7a2e' },
  grenade: { mesh: 'grenade', scale: 7.5, tilt: 0, color: '#ff7a2e' },
  rocket: { mesh: 'launcher', scale: 1.7, tilt: 0.25, color: '#ff4a3a' },
};

/**
 * Each weapon and the canister across the road from it at its station know
 * each other (item.pair): take one and the rivals go for the other (Game._leftOver).
 * nitro, weapons: the two pickups' items.
 */
export function pairStations(nitro, weapons) {
  for (const w of weapons) {
    w.pair = null;
    for (const n of nitro) {
      if (Math.abs(n.s - w.s) < 3 && Math.sign(n.d) !== Math.sign(w.d)) {
        w.pair = n;
        n.pair = w;
        break;
      }
    }
  }
}

/** [s, d, kind] for every weapon round a track: at each station, across the road from its nitro canister. */
export function weaponSpots(track) {
  return stations(track).map((st) => [st.s, st.weapon, st.kind]);
}

export class WeaponPickups {
  /** meshes(name, opts): a weapon's model (gunModels.weaponMesh); glowTexture: the world's soft glow. */
  constructor(scene, track, meshes, glowTexture) {
    this.meshes = meshes;
    this.group = new THREE.Group();
    this.group.name = 'weaponPickups';
    scene.add(this.group);
    this.items = [];
    this.glowTexture = glowTexture;
    const ring = new THREE.RingGeometry(1.05, 1.35, 6);
    const beam = new THREE.CylinderGeometry(0.55, 0.95, 4.2, 6, 1, true);
    const mats = {};
    for (const [kind, sh] of Object.entries(SHOW)) {
      const c = new THREE.Color(sh.color);
      mats[kind] = {
        ring: new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(2), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
        beam: new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.1), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
        glow: glowTexture ? new THREE.SpriteMaterial({ map: glowTexture, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 }) : null,
      };
    }
    this.geos = { ring, beam };
    this.mats = mats;
    this.focusS = null;
    this.setTrack(track);
  }

  setTrack(track) {
    this.track = track;
    for (const it of this.items) this.group.remove(it.root);
    this.items = [];
    const fr = {};
    for (const [s, d, kind] of weaponSpots(track)) {
      const sh = SHOW[kind];
      track.frameAt(s, fr);
      const root = new THREE.Group();
      root.position.set(fr.x + fr.rx * d, fr.y, fr.z + fr.rz * d);
      const spin = new THREE.Group();
      spin.position.y = 1.25;
      const model = this.meshes(sh.mesh, { scale: sh.scale });
      model.rotation.z = sh.tilt;
      spin.add(model);
      const m = this.mats[kind];
      let glow = null;
      if (m.glow) {
        glow = new THREE.Sprite(m.glow);
        glow.scale.set(2.6, 2.6, 1);
        spin.add(glow);
      }
      const ring = new THREE.Mesh(this.geos.ring, m.ring);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.06;
      const beam = new THREE.Mesh(this.geos.beam, m.beam);
      beam.position.y = 2.1;
      const show = new THREE.Group();
      show.add(spin, ring, beam);
      root.add(show);
      this.group.add(root);
      const proj = { index: 0, s: 0, d: 0, y: 0 };
      track.project(root.position.x, root.position.z, -1, proj, fr.y);
      this.items.push({ kind, root, show, spin, glow, ring, beam, s: proj.s, d: proj.d, y: fr.y, active: true, timer: 0, phase: Math.random() * 6 });
    }
  }

  reset() {
    this.focusS = null;
    for (const it of this.items) {
      it.active = true;
      it.timer = 0;
      it.root.visible = true;
      it.root.scale.setScalar(1);
    }
  }

  /** As NitroPickups.hideNear: only what's on the stretch being driven is drawn, and nothing in the lens. */
  hideNear(camera) {
    const at = this.focusS;
    for (const it of this.items) {
      const dx = camera.position.x - it.root.position.x;
      const dz = camera.position.z - it.root.position.z;
      it.show.visible = dx * dx + dz * dz < DRAW_DISTANCE * DRAW_DISTANCE && (at === null || Math.abs(this.track.deltaS(at, it.s)) < DRAW_DISTANCE * 1.4);
      const near = dx * dx + dz * dz < 2.4 * 2.4 && Math.abs(camera.position.y - it.y - 2.1) < 3.5;
      it.beam.visible = !near;
      if (it.glow) it.glow.visible = !near;
    }
  }

  /**
   * Spin them, and hand one to anyone driving through it. Returns [{ vehicle, kind, pos }].
   * noUse(vehicle, item): true for a rival with no use for it, where it is in the race
   * (AIDriver._worth): it drives over it and leaves it.
   */
  update(dt, vehicles, time, noUse = null) {
    const events = [];
    for (const it of this.items) {
      if (!it.active) {
        it.timer -= dt;
        if (it.timer <= 0) {
          it.active = true;
          it.root.visible = true;
        }
        continue;
      }
      if (it.hot > 0) it.hot = Math.max(0, it.hot - dt); // (left by the player: the rivals go for it, Game._leftOver)
      const sc = Math.min(1, it.root.scale.x + dt * 3);
      it.root.scale.setScalar(sc);
      it.spin.rotation.y += dt * 1.8;
      it.spin.position.y = 1.25 + Math.sin(time * 2.6 + it.phase) * 0.15;
      const pulse = 1 + Math.sin(time * 5 + it.phase) * 0.1;
      it.ring.scale.set(pulse, pulse, 1);
      for (const v of vehicles) {
        if (v.absent || v.crash || v.wrecked || Math.abs(v.pos.y - it.y) > 2.5) continue;
        const ds = Math.abs(this.track.deltaS(v.proj.s, it.s));
        if (ds < 2 && Math.abs(v.proj.d - it.d) < 1.8) {
          // a rival leaves one while it already has a weapon of its own, or one it has no use for:
          // in front of the player a gun fires the wrong way, behind it a grenade does (the
          // user's rule: in front, a rival is after nitro; behind, a weapon to hit the player with)
          if (!v.isPlayer && !v.remote && v.arms && (v.arms.weapon !== 'mg' || noUse?.(v, it))) continue;
          it.active = false;
          it.timer = RESPAWN;
          it.root.visible = false;
          it.root.scale.setScalar(0.01);
          it.hot = 0;
          events.push({ vehicle: v, kind: it.kind, item: it, pos: it.root.position.clone().add(new THREE.Vector3(0, 1.25, 0)) });
          break;
        }
      }
    }
    return events;
  }
}
