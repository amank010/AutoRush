import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { stations, repairSpots } from '../race/nitroSpots.js';
import { RepairPickups } from './RepairPickups.js';
import { Combat } from './Combat.js';
import { REPAIR } from './arsenal.js';
import { AIDriver, RacingData } from '../vehicles/AIDriver.js';

const trackOf = (id) => new Track(TRACKS.find((l) => l.id === id));

test('repair kits: in the middle of the road halfway between two stations, one gap in every REPAIR.every, on the straight', () => {
  for (const id of ['nh48', 'cyber', 'marine', 'atal']) {
    const tr = trackOf(id);
    const st = stations(tr);
    const spots = repairSpots(tr);
    assert.ok(spots.length >= 1, `${id}: ${spots.length} kits`);
    assert.ok(spots.length <= Math.ceil(st.length / REPAIR.every), `${id}: no more than one every ${REPAIR.every} stations`);
    for (const [s, d] of spots) {
      assert.equal(d, 0, 'the middle of the race road');
      // well clear of every station's can and weapon: a choice of its own
      for (const a of st) assert.ok(Math.abs(tr.deltaS(a.s, s)) >= 40, `${id}: ${Math.round(Math.abs(tr.deltaS(a.s, s)))} m from a station`);
      for (let t = -16; t <= 16; t += 4) assert.ok(Math.abs(tr.curv[tr.indexAt(s + t)]) <= 1 / 120, `${id}: on a straight or a gentle bend`);
      assert.ok(tr.legs.some(([a, b]) => s > a && s < b), `${id}: on a leg of the race`);
    }
  }
  // a longer lap has more of them: Marine Drive's 4.5 km to Cyber City's 2.4
  assert.ok(repairSpots(trackOf('marine')).length > repairSpots(trackOf('cyber')).length);
});

test('a repair kit mends only an auto with something to mend, up to full; it comes back after REPAIR.respawn', () => {
  const tr = trackOf('cyber');
  const rp = new RepairPickups(new THREE.Scene(), tr, () => new THREE.Group(), null);
  const kit = rp.items[0];
  assert.ok(kit && kit.repair);
  const c = Object.create(Combat.prototype);
  c.game = { player: null };
  const auto = (hp) => ({ proj: { s: kit.s, d: kit.d }, pos: { y: kit.y }, arms: { weapon: 'mg' }, hp, hpMax: 100, wrecked: 0 });
  const hurt = (v) => c.hurt(v);
  // whole: drives through, the kit stays
  const whole = auto(100);
  assert.equal(rp.update(0.016, [whole], 0, hurt).length, 0);
  assert.equal(kit.active, true, 'left for someone who needs it');
  // hurt: takes it, mended by REPAIR.hp
  const hit = auto(40);
  const evs = rp.update(0.016, [whole, hit], 0, hurt);
  assert.equal(evs.length, 1);
  assert.equal(evs[0].vehicle, hit);
  assert.equal(c.repair(hit, REPAIR.hp), REPAIR.hp);
  assert.equal(hit.hp, 40 + REPAIR.hp);
  assert.equal(kit.active, false, 'gone…');
  rp.update(REPAIR.respawn - 0.1, [], 0, hurt);
  assert.equal(kit.active, false);
  rp.update(0.2, [], 0, hurt);
  assert.equal(kit.active, true, '… and back REPAIR.respawn s later');
  // never past full
  const nearly = auto(90);
  assert.equal(c.repair(nearly, REPAIR.hp), 10);
  assert.equal(nearly.hp, 100);
  // a wreck isn't mended by one (a rival's is patched up after it burns out: Combat)
  const wreck = auto(0);
  wreck.wrecked = 5;
  assert.equal(c.hurt(wreck), false);
  assert.equal(c.repair(wreck, REPAIR.hp), 0);
  // online: none (the room keeps everyone's health)
  rp.setOnline(true);
  assert.equal(rp.group.visible, false);
  assert.equal(rp.update(0.016, [auto(20)], 0, hurt).length, 0);
});

test('hurt, a rival goes for a repair kit ahead (below REPAIR.seek), the autopilot sooner (REPAIR.pilot); whole, neither', () => {
  const tr = trackOf('cyber');
  const data = new RacingData(tr);
  const rp = new RepairPickups(new THREE.Scene(), tr, () => new THREE.Group(), null);
  const kit = rp.items[0];
  const driver = (hp, isPlayer = false) => {
    const v = { proj: { s: kit.s - 60, d: 2, index: tr.indexAt(kit.s - 60) }, pos: { y: kit.y }, isPlayer, arms: { weapon: 'mg' }, hp, hpMax: 100, stats: {}, halfW: 0.7, nitro: 0.5 };
    return new AIDriver(v, tr, data, () => 0.1, 'normal');
  };
  const s = kit.s - 60;
  const healthy = driver(80);
  assert.equal(healthy._seekRepair(s, rp), false);
  assert.equal(healthy.goal, null, 'a rival with 80% left keeps racing');
  const low = driver(REPAIR.seek * 100 - 5);
  assert.equal(low._seekRepair(s, rp), true);
  assert.equal(low.goal, kit, 'below REPAIR.seek: the kit');
  assert.equal(kit.claim, low);
  // one driver to a kit
  const other = driver(10);
  assert.equal(other._seekRepair(s, rp), false, 'another one\'s already');
  // the autopilot (a player's stand-in) goes for one sooner
  kit.claim = null;
  const pilot = driver(REPAIR.pilot * 100 - 5, true);
  assert.equal(pilot._seekRepair(s, rp), true);
  assert.equal(pilot.goal, kit);
  // mended (by it, or another), it lets the kit go
  pilot.v.hp = 100;
  assert.equal(pilot._seekRepair(s, rp), false);
  assert.equal(pilot.goal, null);
  assert.equal(kit.claim, null);
  // none online (no repairs to look at)
  assert.equal(driver(5)._seekRepair(s, null), false);
});
