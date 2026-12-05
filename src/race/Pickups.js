import * as THREE from 'three';
import { makeCanvas, canvasTexture } from '../world/textures.js';
import { spotsFor } from './nitroSpots.js';

/** Canisters further than this from the camera aren't drawn (6 draw calls each). */
const DRAW_DISTANCE = 220;
export const CAN = 0.34; // of a tank, a can (before ITEM_SCALE)
export const LEFT_NEAR = 10; // m across from the player's line: a can or weapon it drives past this close it left behind
const LEFT_ALONG = 40; // m along the road either side of one that the player counts as going by it

/**
 * A can or a weapon the player has just driven past without taking it (the user's
 * rule, 2026-12-06: "when I leave the nitro behind, the rivals should take advantage
 * and pick it quickly"): marked hot for `hot` s, as the one left at a station is
 * (Game._leftOver), for the rivals to go for (AIDriver._seekPickup). Each item keeps
 * whether the player was still short of it (it.passing). lists: the cans' and the
 * weapons' items. Returns those left behind just now, or null.
 */
export function leftBehind(track, player, lists, hot) {
  const way = track.wayAt(player.proj.s);
  let any = null;
  for (const list of lists) {
    for (const it of list) {
      if (!it.active) {
        it.passing = undefined;
        continue;
      }
      const ds = track.deltaS(player.proj.s, it.s); // (+ : still ahead of the player)
      // (only near it, along the player's way: short of it, then past it)
      const near = Math.abs(ds) < LEFT_ALONG && Math.abs(it.d - player.proj.d) < LEFT_NEAR && track.wayAt(it.s) === way;
      if (near && it.passing && ds <= 0 && !(it.hot > 0)) {
        it.hot = hot;
        (any ||= []).push(it);
      }
      it.passing = near ? ds > 0 : undefined;
    }
  }
  return any;
}

export const HAND_BACK = 150; // m behind the player a rival can be to be handed what the player left

/**
 * Who has what the player just left (leftBehind, or the other half of a station):
 * the rival nearest behind the player, still short of it, on its way round, with a
 * use for it (room in its tank for a can; only its own guns, for a weapon that
 * fires forward). drivers: [vehicle, AIDriver] pairs. Returns the driver, or null.
 */
export function whoTakes(track, player, it, drivers) {
  let best = null;
  let bestGap = Infinity;
  const way = track.wayAt(it.s);
  for (const [v, ai] of drivers) {
    if (!ai.mind || v.crash || v.wrecked || v.finished || v.absent || !v.proj) continue;
    const back = player.progress - v.progress;
    if (back <= 0 || back > HAND_BACK || back >= bestGap) continue;
    if (track.wayAt(v.proj.s) !== way || track.deltaS(v.proj.s, it.s) < 4) continue;
    // (a weapon only to one on its own guns, and never one thrown back, of no use behind the player)
    if (it.kind ? (v.arms && v.arms.weapon !== 'mg') || it.kind === 'grenade' || it.kind === 'mine' : v.nitro >= 0.95) continue;
    best = ai;
    bestGap = back;
  }
  return best;
}

function labelTexture() {
  const c = makeCanvas(256, 128);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#46e8ff');
  g.addColorStop(1, '#1b6fff');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 44, 256, 40);
  ctx.fillStyle = '#1b1233';
  ctx.font = '700 44px "Teko", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const x of [64, 192]) ctx.fillText('N₂O', x, 66);
  return canvasTexture(c, { repeat: false });
}

export class NitroPickups {
  constructor(scene, track, glowTexture) {
    this.track = track;
    this.group = new THREE.Group();
    this.group.name = 'pickups';
    scene.add(this.group);
    this.items = [];
    this.glowTexture = glowTexture;
    const tex = labelTexture();
    const bodyMat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.4, 1.4, 1.4) });
    const capMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e8f6ff').multiplyScalar(1.3) });
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#3ee0ff').multiplyScalar(2),
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true, // additive: back/front order can't matter (see Rain.js)
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#3ee0ff').multiplyScalar(1.2),
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true, // additive: back/front order can't matter (see Rain.js)
    });
    // (a beam going by close to the lens fades out: it was a hard-edged cyan wall across the picture)
    beamMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLens;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvLens = mvPosition.xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLens;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= smoothstep(4.0, 14.0, length(vLens));');
    };
    beamMat.customProgramCacheKey = () => 'canBeam';
    const glowMat = new THREE.SpriteMaterial({ map: glowTexture, color: 0x46e8ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 });
    const bodyGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.95, 20);
    const capGeo = new THREE.CylinderGeometry(0.12, 0.28, 0.22, 16);
    const valveGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.16, 8);
    const ringGeo = new THREE.RingGeometry(1.0, 1.25, 40);
    const beamGeo = new THREE.CylinderGeometry(0.6, 1.0, 5, 16, 1, true);
    this.focusS = null;
    this.mats = { bodyMat, capMat, ringMat, beamMat, glowMat };
    this.geos = { bodyGeo, capGeo, valveGeo, ringGeo, beamGeo };
    this.setTrack(track);
  }

  /** Lay the canisters out along a (new) track. */
  setTrack(track) {
    this.track = track;
    this.group.clear();
    this.items = [];
    const { bodyMat, capMat, ringMat, beamMat, glowMat } = this.mats;
    const { bodyGeo, capGeo, valveGeo, ringGeo, beamGeo } = this.geos;
    const fr = {};
    for (const [s, d] of spotsFor(track)) {
      track.frameAt(s, fr);
      const root = new THREE.Group();
      root.position.set(fr.x + fr.rx * d, fr.y, fr.z + fr.rz * d);
      const spin = new THREE.Group();
      spin.position.y = 1.2;
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.rotation.z = 0.35;
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = 0.58;
      const valve = new THREE.Mesh(valveGeo, capMat);
      valve.position.y = 0.76;
      body.add(cap, valve);
      spin.add(body);
      const glow = new THREE.Sprite(glowMat);
      glow.scale.set(3.2, 3.2, 1);
      spin.add(glow);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.06;
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 2.5;
      // `show` is for distance culling only: root (collected) and spin (cut
      // scenes) have their own visibility rules
      const show = new THREE.Group();
      show.add(spin, ring, beam);
      root.add(show);
      this.group.add(root);
      const proj = { index: 0, s: 0, d: 0, y: 0 };
      // (from its own place round the lap: a shuttle's way back runs over the same road)
      track.project(root.position.x, root.position.z, track.indexAt(s), proj, fr.y);
      this.items.push({ root, show, spin, ring, beam, s: proj.s, d: proj.d, y: fr.y, active: true, timer: 0, phase: Math.random() * 6 });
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

  /**
   * The light beam and glow hide while the camera is inside them (they would
   * tint the whole screen cyan), and far-off canisters aren't drawn at all.
   * Call once the camera has been placed for the frame, or it lags a frame
   * behind at speed.
   */
  hideNear(camera) {
    const r = this.hideRadius ?? 2.4; // wider while a cut scene's camera roams the road
    const at = this.focusS; // (how far round the lap the driver is)
    for (const it of this.items) {
      const dx = camera.position.x - it.root.position.x;
      const dz = camera.position.z - it.root.position.z;
      // only on the stretch being driven: from another leg of the lap, seen across the
      // city or the expressway, one looks like a can on a road you can't get to
      it.show.visible = dx * dx + dz * dz < DRAW_DISTANCE * DRAW_DISTANCE && (at === null || (Math.abs(this.track.deltaS(at, it.s)) < DRAW_DISTANCE * 1.4 && this.track.wayAt(it.s) === this.track.wayAt(at)));
      const near = dx * dx + dz * dz < r * r && Math.abs(camera.position.y - it.y - 2.5) < 3.5;
      it.beam.visible = !near;
      it.spin.children[1].visible = !near; // glow sprite
    }
  }

  /** Animate, and hand out nitro to anyone driving through. Returns pickups. */
  /** amountOf(v): the tank a can gives `v` (Game: by its place in the race, ITEM_SCALE); none, CAN. */
  update(dt, vehicles, time, camera = null, amountOf = null) {
    const events = [];
    if (camera) this.hideNear(camera);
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
      // pop-in animation after respawn
      const sc = Math.min(1, it.root.scale.x + dt * 3);
      it.root.scale.setScalar(sc);
      it.spin.rotation.y += dt * 2.4;
      it.spin.position.y = 1.2 + Math.sin(time * 3 + it.phase) * 0.18;
      const pulse = 1 + Math.sin(time * 5 + it.phase) * 0.12;
      it.ring.scale.set(pulse, pulse, 1);
      for (const v of vehicles) {
        if (Math.abs(v.pos.y - it.y) > 2.5) continue;
        const ds = Math.abs(this.track.deltaS(v.proj.s, it.s));
        if (ds < 1.9 && Math.abs(v.proj.d - it.d) < 1.7) {
          // (a rival with a full tank leaves it, unless it's in front of the player: then it takes it
          // all the same, so the player can't have it, AIDriver.denyCans)
          if (v.nitro >= 0.999 && !v.isPlayer && !v.denyCans) continue;
          v.nitro = Math.min(1, v.nitro + (amountOf ? amountOf(v) : CAN));
          it.active = false;
          it.timer = 7;
          it.root.visible = false;
          it.root.scale.setScalar(0.01);
          it.hot = 0;
          events.push({ vehicle: v, item: it, pos: it.root.position.clone().add(new THREE.Vector3(0, 1.2, 0)) });
          break;
        }
      }
    }
    return events;
  }
}
