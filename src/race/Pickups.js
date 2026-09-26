import * as THREE from 'three';
import { makeCanvas, canvasTexture } from '../world/textures.js';

// Nitro canister spots: [arc length s, lateral d]. Spread over the lap and
// mostly on straights, so boosting is a choice.
const SPOTS = [
  [70, -3.5], [70, 3.5],
  [250, 0],
  [360, 3.5],
  [560, -3.2], [600, 3.2],
  [800, 0],
  [900, -3.5], [900, 3.5],
  [1110, 0],
  [1260, -3.2], [1320, 3.2],
  [1420, 0],
  [1600, -3],
  [1760, 3],
  [1960, 0],
];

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
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#3ee0ff').multiplyScalar(1.2),
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const glowMat = new THREE.SpriteMaterial({ map: glowTexture, color: 0x46e8ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 });
    const bodyGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.95, 20);
    const capGeo = new THREE.CylinderGeometry(0.12, 0.28, 0.22, 16);
    const valveGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.16, 8);
    const ringGeo = new THREE.RingGeometry(1.0, 1.25, 40);
    const beamGeo = new THREE.CylinderGeometry(0.6, 1.0, 5, 16, 1, true);
    const fr = {};
    for (const [s, d] of SPOTS) {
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
      root.add(spin, ring, beam);
      this.group.add(root);
      const proj = { index: 0, s: 0, d: 0, y: 0 };
      track.project(root.position.x, root.position.z, -1, proj, fr.y);
      this.items.push({ root, spin, ring, beam, s: proj.s, d: proj.d, y: fr.y, active: true, timer: 0, phase: Math.random() * 6 });
    }
  }

  reset() {
    for (const it of this.items) {
      it.active = true;
      it.timer = 0;
      it.root.visible = true;
      it.root.scale.setScalar(1);
    }
  }

  /** Animate, and hand out nitro to anyone driving through. Returns pickups. */
  update(dt, vehicles, time) {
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
          if (v.nitro >= 0.999 && !v.isPlayer) continue;
          v.nitro = Math.min(1, v.nitro + 0.34);
          it.active = false;
          it.timer = 7;
          it.root.visible = false;
          it.root.scale.setScalar(0.01);
          events.push({ vehicle: v, pos: it.root.position.clone().add(new THREE.Vector3(0, 1.2, 0)) });
          break;
        }
      }
    }
    return events;
  }
}
