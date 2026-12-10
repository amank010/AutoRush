import * as THREE from 'three';
import { repairSpots } from '../race/nitroSpots.js';
import { REPAIR } from './arsenal.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Repair kits in the road (arsenal.js REPAIR, the user's call 2026-12-06): a spanner
 * pair over a green cross, spinning over a green ring, in the middle of the race road
 * halfway between two stations (nitroSpots.repairSpots). Drive through one hurt and it
 * mends REPAIR.hp of the damage (Combat.repair); an auto with nothing to mend drives
 * through and leaves it. It comes back REPAIR.respawn s after it's taken. The rivals
 * have them too, when hurt (AIDriver._seekRepair). Online too since 10 Dec 2026 (the
 * user's ask: the new race online as well): each browser has its own, mends its own
 * auto and the bots it drives, and tells the room their health (Combat._netTick); a
 * friend's auto drives through without taking one here. setOnline(true) still hides them.
 */

const DRAW_DISTANCE = 200; // m: further off, not drawn
const COLOR = '#14ff5a'; // (the one green thing in the road: saturated, so the additive ring and beam stay green in daylight)
const SCALE = 2.9;
const BEAM_Y = 4.3; // m: the middle of the beam (4.2 m tall: from just over the kit's top up)

/** The kit's green cross, on its white plate (gunModels 'repair'): arms w long, t thick, d deep (through the plate: a face each side). */
function repairCross(w = 0.22, t = 0.07, d = 0.064) {
  return mergeGeometries([new THREE.BoxGeometry(w, t, d), new THREE.BoxGeometry(t, w, d)]);
}

export class RepairPickups {
  /** meshes(name, opts): gunModels.weaponMesh; glowTexture: the world's soft glow. */
  constructor(scene, track, meshes, glowTexture) {
    this.meshes = meshes;
    this.group = new THREE.Group();
    this.group.name = 'repairPickups';
    scene.add(this.group);
    this.items = [];
    const c = new THREE.Color(COLOR);
    this.mats = {
      ring: new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(2), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
      // (under the ring, a green floor in plain blending: additive light alone goes pale on a sunlit road)
      floor: new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(0.55), transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
      beam: new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.1), transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
      // (the cross: unlit, so it's the same vivid green in any light: the kit's sign; no brighter
      // than full green, or the tone curve washes it pale)
      cross: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.92, 0.06) }),
      glow: glowTexture ? new THREE.SpriteMaterial({ map: glowTexture, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 }) : null,
    };
    // (a plus-shaped ring would be the obvious choice, but the weapons' hexagon reads as "a pickup")
    this.geos = { ring: new THREE.RingGeometry(1.05, 1.35, 6), floor: new THREE.CircleGeometry(1.05, 6), beam: new THREE.CylinderGeometry(0.55, 0.95, 4.2, 6, 1, true), cross: repairCross() };
    this.focusS = null;
    this.online = false;
    this.setTrack(track);
  }

  setTrack(track) {
    this.track = track;
    for (const it of this.items) this.group.remove(it.root);
    this.items = [];
    const fr = {};
    for (const [s, d] of repairSpots(track)) {
      track.frameAt(s, fr);
      const root = new THREE.Group();
      root.position.set(fr.x + fr.rx * d, fr.y, fr.z + fr.rz * d);
      const spin = new THREE.Group();
      spin.position.y = 1.25;
      const kit = this.meshes('repair', { scale: SCALE });
      kit.add(new THREE.Mesh(this.geos.cross, this.mats.cross)); // (in the kit's own frame: it scales with it)
      spin.add(kit);
      let glow = null;
      if (this.mats.glow) {
        glow = new THREE.Sprite(this.mats.glow);
        glow.scale.set(2.6, 2.6, 1);
        spin.add(glow);
      }
      const ring = new THREE.Mesh(this.geos.ring, this.mats.ring);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.06;
      const floor = new THREE.Mesh(this.geos.floor, this.mats.floor);
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = 0.05;
      // (the beam stands above the kit, never round it: the kit in its own colours, and the
      // beam seen from afar over the autos in front)
      const beam = new THREE.Mesh(this.geos.beam, this.mats.beam);
      beam.position.y = BEAM_Y;
      const show = new THREE.Group();
      show.add(spin, floor, ring, beam);
      root.add(show);
      this.group.add(root);
      const proj = { index: 0, s: 0, d: 0, y: 0 };
      track.project(root.position.x, root.position.z, track.indexAt(s), proj, fr.y);
      this.items.push({ repair: true, root, show, spin, glow, ring, beam, s: proj.s, d: proj.d, y: fr.y, active: true, timer: 0, phase: Math.random() * 6 });
    }
    this.group.visible = !this.online;
  }

  /** Online there are none (the room keeps everyone's health). */
  setOnline(on) {
    this.online = !!on;
    this.group.visible = !this.online;
  }

  reset() {
    this.focusS = null;
    for (const it of this.items) {
      it.active = true;
      it.timer = 0;
      it.root.visible = true;
      it.root.scale.setScalar(1);
      it.claim = null;
    }
  }

  /** As WeaponPickups.hideNear: only what's on the stretch being driven is drawn, and nothing in the lens. */
  hideNear(camera) {
    if (this.online) return;
    const at = this.focusS;
    for (const it of this.items) {
      const dx = camera.position.x - it.root.position.x;
      const dz = camera.position.z - it.root.position.z;
      it.show.visible = dx * dx + dz * dz < DRAW_DISTANCE * DRAW_DISTANCE && (at === null || (Math.abs(this.track.deltaS(at, it.s)) < DRAW_DISTANCE * 1.4 && this.track.wayAt(it.s) === this.track.wayAt(at)));
      const near = dx * dx + dz * dz < 2.4 * 2.4 && Math.abs(camera.position.y - it.y - BEAM_Y) < 3.5;
      it.beam.visible = !near;
      if (it.glow) it.glow.visible = !near;
    }
  }

  /**
   * Spin them, and mend whoever drives through one hurt: hurt(v) says whether v has
   * anything to mend. Returns [{ vehicle, item, pos }].
   */
  update(dt, vehicles, time, hurt) {
    const events = [];
    if (this.online) return events;
    for (const it of this.items) {
      if (!it.active) {
        it.timer -= dt;
        if (it.timer <= 0) {
          it.active = true;
          it.root.visible = true;
        }
        continue;
      }
      const sc = Math.min(1, it.root.scale.x + dt * 3);
      it.root.scale.setScalar(sc);
      it.spin.rotation.y += dt * 1.8;
      it.spin.position.y = 1.25 + Math.sin(time * 2.6 + it.phase) * 0.15;
      const pulse = 1 + Math.sin(time * 5 + it.phase) * 0.1;
      it.ring.scale.set(pulse, pulse, 1);
      for (const v of vehicles) {
        if (v.absent || v.crash || v.wrecked || v.remote || Math.abs(v.pos.y - it.y) > 2.5 || !hurt(v)) continue;
        if (Math.abs(this.track.deltaS(v.proj.s, it.s)) < 2 && Math.abs(v.proj.d - it.d) < REPAIR.reach) {
          it.active = false;
          it.timer = REPAIR.respawn;
          it.root.visible = false;
          it.root.scale.setScalar(0.01);
          it.claim = null;
          events.push({ vehicle: v, item: it, pos: it.root.position.clone().add(new THREE.Vector3(0, 1.25, 0)) });
          break;
        }
      }
    }
    return events;
  }
}
