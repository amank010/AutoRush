import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { buildCorridor, clearMedianEnds, markOpenings, surfaceAt, SURF } from '../world/corridor.js';
import { Lanes, LanePlan } from './lanes.js';
import { AIDriver, RacingData } from './AIDriver.js';
import { farSpots, spotsFor, stations, STATION_EVERY, NITRO_GAP } from '../race/nitroSpots.js';
import { weaponSpots, WeaponPickups } from '../weapons/WeaponPickups.js';
import { leftBehind, whoTakes } from '../race/Pickups.js';
import { PICKUPS } from '../weapons/arsenal.js';

/** A track with one long stretch of two-way road, flags set by hand as in Corridor.test.js. */
function twoWayTrack(from = 300, to = 900) {
  const tr = new Track(TRACKS.find((l) => l.id === 'nh48'));
  tr.exD.fill(0);
  tr.elevated = new Uint8Array(tr.N);
  tr.sunk = new Uint8Array(tr.N);
  tr.divided = new Uint8Array(tr.N);
  tr.mouth = new Uint8Array(tr.N);
  for (let i = from; i < to; i++) tr.divided[i] = 1;
  markOpenings(tr);
  clearMedianEnds(tr);
  buildCorridor(tr);
  return tr;
}
const driver = (d, i = 400, speed = 22) => ({ speed, proj: { index: i, s: i, d } });
/** Drive v along the road, a metre at a time, until the plan sets off across (or gives up at `to`). */
function driveUntilCross(plan, v, to, look = 15) {
  const ds = plan.lanes.track.ds;
  while (v.proj.s < to && !plan.cross) {
    v.proj.s += ds;
    v.proj.index = Math.round(v.proj.s / ds);
    plan.update(ds / 25, v, v.proj.s, look); // (at 25 m/s)
  }
  return plan.cross;
}

test('lanes: as many as the road is wide, and the far carriageway along a two-way stretch', () => {
  const tr = twoWayTrack();
  const L = new Lanes(tr);
  assert.ok(L.count >= 3 && L.count <= 6, `${L.count} lanes on a ${tr.halfWidth * 2} m road`);
  // the lanes sit inside the road, in order
  for (let k = 0; k < L.count; k++) assert.ok(Math.abs(L.offset(k)) < tr.halfWidth);
  assert.ok(L.offset(0) < L.offset(L.count - 1));
  assert.equal(L.farC[100], 0, 'no other carriageway before the stretch');
  assert.ok(L.farC[500] > tr.halfWidth, 'beyond the median in the stretch');
  assert.equal(L.runOf[100], -1);
  assert.ok(L.runOf[500] >= 0);
  assert.ok(L.left(500) > 0 && L.left(500) <= (900 - 300) * tr.ds);
  assert.equal(L.isFar(500, 2), false);
  assert.equal(L.isFar(500, L.farC[500]), true);
});

test('a driver going over to the far side waits for an opening in the median, and comes out in a far lane', () => {
  const tr = twoWayTrack();
  const L = new Lanes(tr);
  const plan = new LanePlan(L, () => 0.5);
  plan.wantFar = true;
  const between = Math.round(tr.openings[0].s / tr.ds) + 40;
  const v = driver(1, between);
  plan.update(1, v, v.proj.s, 15);
  assert.equal(plan.cross, null, 'nothing but hedge here');
  const c = driveUntilCross(plan, v, 800);
  assert.ok(c, 'it set off');
  assert.ok(c.far);
  const i = tr.indexAt(c.s0 + c.len);
  assert.ok(c.d1 > L.farC[i] - L.farHW[i], 'to a lane on the far carriageway');
  assert.ok(c.len >= 30, 'not a jink');
  // every step of the way over the median is inside an opening
  for (let a = 0; a <= c.len; a += 1) {
    const u = a / c.len;
    const dk = c.d0 + (c.d1 - c.d0) * (u * u * (3 - 2 * u));
    if (dk > tr.halfWidth && dk < tr.halfWidth + 3.7) assert.ok(tr.medianCut[tr.indexAt(c.s0 + a)], `over the hedge at ${a} m`);
  }
  // on its way it steers by the plan, between where it is and where it is going
  v.proj.s += c.len * 0.4;
  v.proj.index = Math.round(v.proj.s);
  plan.update(0.1, v, v.proj.s, 8);
  assert.ok(plan.d > 1 && plan.d < c.d1);
});

test('nobody starts across with something solid on the line, and tries again once it is clear', () => {
  const tr = twoWayTrack();
  const L = new Lanes(tr);
  let free = false;
  L.scanned = true; // (only the way across is in question here, not the far side itself)
  tr.solids = { clearAt: () => free };
  const plan = new LanePlan(L, () => 0.5);
  plan.wantFar = true;
  const v = driver(1, 330);
  assert.equal(driveUntilCross(plan, v, 800), null);
  assert.ok(Math.abs(plan.d) < tr.halfWidth, 'and meanwhile keeps to its lane');
  free = true;
  plan.check = 0;
  const w = driver(1, 330);
  assert.ok(driveUntilCross(plan, w, 800));
});

test('no going over with the far side about to end: the barriers would only send it back', () => {
  const tr = twoWayTrack();
  const L = new Lanes(tr);
  const plan = new LanePlan(L, () => 0.5);
  plan.wantFar = true;
  const v = driver(1, 880);
  plan.update(1, v, v.proj.s, 15);
  assert.equal(plan.cross, null);
});

test('a driver holds a lane nobody else is in', () => {
  const tr = twoWayTrack();
  const L = new Lanes(tr);
  const plan = new LanePlan(L, () => 0.5);
  const v = driver(L.offset(1));
  plan.update(1, v, v.proj.s, 15);
  // someone right ahead in every lane but the last
  const others = [v];
  for (let k = 0; k < L.count - 1; k++) others.push({ proj: { s: v.proj.s + 10, d: L.offset(k) } });
  plan.pickLane(v, v.proj.s, others);
  assert.equal(plan.lane, L.count - 1);
});

test('medians have openings: asphalt right across, kept clear, regular, none behind the barriers at the ends', () => {
  const tr = twoWayTrack();
  assert.ok(tr.openings.length >= 2, `${tr.openings.length} openings`);
  for (const { s, n } of tr.openings) {
    const i = Math.round(s / tr.ds) + 2;
    assert.ok(n * tr.ds >= 25 && n * tr.ds <= 40, 'wide enough to use, not a missing median');
    assert.ok(i > 300 + 50 && i + n < 900 - 100, `at ${i}, clear of the road's ends`);
    // on it: flat road, kerbs gone, right across
    for (const d of [tr.halfWidth + 0.2, tr.halfWidth + 2, tr.halfWidth + 3.6]) {
      assert.equal(surfaceAt(tr, i, d), 0, `flat at d ${d}`);
      assert.equal(SURF.kind, 'road');
    }
    assert.ok(tr.medianClear[i] && tr.medianClear[i - 4] && tr.medianClear[i + n + 4], 'and nothing planted at it');
  }
  // off it: the median as it was
  const off = Math.round(tr.openings[0].s / tr.ds) - 20;
  assert.ok(surfaceAt(tr, off, tr.halfWidth + 2) > 0.2);
  assert.equal(SURF.kind, 'grass');
  // and most of the median is still planted
  let planted = 0;
  for (let i = 300; i < 900; i++) if (!tr.medianClear[i]) planted++;
  assert.ok(planted > 300);
});

test('openings keep out from under what stands on the median: a gantry, a station, the start', () => {
  const tr = new Track(TRACKS.find((l) => l.id === 'nh48'));
  tr.exD.fill(0);
  tr.elevated = new Uint8Array(tr.N);
  tr.sunk = new Uint8Array(tr.N);
  tr.mouth = new Uint8Array(tr.N);
  tr.divided = new Uint8Array(tr.N).fill(1); // (a whole lap of divided road: one long run, or none: flags set by hand)
  tr.divided[5] = 0;
  const g = tr.layout.decor.gantries[0];
  markOpenings(tr);
  assert.ok(tr.openings.length > 3);
  const at = tr.cpS[g.cp] + g.off;
  for (const { s, n } of tr.openings) {
    assert.ok(Math.abs(tr.deltaS(s + (n * tr.ds) / 2, at)) > (n * tr.ds) / 2 + 7, 'not at the gantry');
    assert.ok(Math.abs(tr.deltaS(s + (n * tr.ds) / 2, 1.5)) > (n * tr.ds) / 2 + 11, 'not at the start');
  }
});

test('the far carriageway has nitro of its own, just past each opening, in reach', () => {
  const tr = twoWayTrack();
  const L = new Lanes(tr);
  const spots = farSpots(tr);
  assert.ok(spots.length >= tr.openings.length, `${spots.length} canisters past ${tr.openings.length} openings`);
  for (const [s, d] of spots) {
    const i = tr.indexAt(s);
    assert.ok(L.isFar(i, d), `on the far side: ${d} at ${s}`);
    assert.ok(Math.abs(d - L.farC[i]) < L.farHW[i] - 1, 'in its lanes, not on the kerb');
    assert.ok(tr.wallR[i] > d + 1.5, 'and an auto can reach it');
    // an opening a little way back: the way over is right there
    const back = tr.openings.some((o) => {
      const gap = tr.deltaS(o.s + o.n * tr.ds, s);
      return gap >= 0 && gap < 60;
    });
    assert.ok(back, `an opening just before ${s}`);
  }
  // and they're as well as the race road's, not instead of them, but none close to another can
  const all = spotsFor(tr);
  assert.ok(all.some(([s, d]) => !L.isFar(tr.indexAt(s), d)), 'the race road has its own');
  for (const [s, d] of all) {
    if (!L.isFar(tr.indexAt(s), d)) continue;
    const near = all.filter(([o]) => o !== s && Math.abs(tr.deltaS(o, s)) < NITRO_GAP);
    assert.deepEqual(near, [], `a far can at ${Math.round(s)} m with another within ${NITRO_GAP} m`);
  }
});

test('what the player leaves at a station, the rivals go for at once', () => {
  const tr = twoWayTrack();
  const s = 400 * tr.ds;
  const rival = (d, nitro) => {
    const v = { proj: { index: 400, s, d }, nitro, isPlayer: false, stats: {}, speed: 25, arms: { weapon: 'mg' } };
    const ai = new AIDriver(v, tr, new RacingData(tr), () => 0.1, 'normal');
    ai.aggression = 1;
    return ai;
  };
  const station = () => {
    const can = canister(tr, 40, 3.2);
    const gun = { ...canister(tr, 40, -3.2), kind: 'rifle' };
    can.pair = gun;
    gun.pair = can;
    return { can, gun };
  };
  // a rival right on the can's line, nearly full of nitro: it never drives past a can on its
  // line (the user's rule, 6 Dec); the gun, a long way across, isn't worth its while
  const a = rival(3, 0.9);
  const st = station();
  a._seekPickup(1, s, { items: [st.can] }, { items: [st.gun] });
  assert.ok(a.goal === st.can, 'the can on its line');

  // the player takes the can: the gun is left, and it goes across the road for it
  st.can.active = false;
  st.gun.hot = 6;
  a._seekPickup(1, s, { items: [st.can] }, { items: [st.gun] });
  assert.equal(a.goal, st.gun);
  // the other way about: the player takes the gun, the can left; even a near-full tank has room for it
  const b = rival(-3, 0.9);
  const st2 = station();
  st2.gun.active = false;
  st2.can.hot = 6;
  b._seekPickup(1, s, { items: [st2.can] }, { items: [st2.gun] });
  assert.equal(b.goal, st2.can);
  // a rival already going for a can further on drops it for the one left
  const c = rival(0, 0.1);
  const st3 = station();
  const later = canister(tr, 70, 0);
  c._seekPickup(1, s, { items: [later] }, null);
  assert.equal(c.goal, later);
  st3.gun.active = false;
  st3.can.hot = 6;
  c._seekPickup(1, s, { items: [later, st3.can] }, null);
  assert.equal(c.goal, st3.can);
  assert.equal(later.claim, null, 'and lets the other go');
});

test('stations: a canister and a weapon side by side, too far apart to take both, few and far between', () => {
  for (const id of ['nh48', 'cyber', 'marine']) {
    const tr = new Track(TRACKS.find((l) => l.id === id));
    const st = stations(tr);
    assert.ok(st.length >= 3, `${id}: ${st.length} stations`);
    st.forEach((a, k) => {
      // (a can takes 1.7 m of reach either side, a weapon 1.8: more than both between them)
      assert.ok(Math.abs(a.nitro - a.weapon) > 1.7 + 1.8, `${id}: a pair ${Math.abs(a.nitro - a.weapon)} m apart`);
      assert.ok(Math.abs(a.nitro) < tr.halfWidth - 1.5 && Math.abs(a.weapon) < tr.halfWidth - 1.5, 'on the race road');
      assert.equal(a.kind, PICKUPS[k % PICKUPS.length]);
      if (k) assert.ok(tr.deltaS(st[k - 1].s, a.s) >= STATION_EVERY - 10, `${id}: ${Math.round(tr.deltaS(st[k - 1].s, a.s))} m from the last`);
    });
    assert.ok(st[0].s >= 150, 'none on the grid');
    // the weapons are the stations' (WeaponPickups), the race road's cans too (Pickups)
    assert.deepEqual(weaponSpots(tr), st.map((a) => [a.s, a.weapon, a.kind]));
    const cans = spotsFor(tr);
    for (const a of st) assert.ok(cans.some(([s, d]) => s === a.s && d === a.nitro));
  }
});

test('no nitro across a kerb and a verge: the expressway beside NH-48 has no gap to get to it by', () => {
  const tr = new Track(TRACKS.find((l) => l.id === 'nh48'));
  tr.elevated = new Uint8Array(tr.N);
  tr.sunk = new Uint8Array(tr.N);
  tr.divided = new Uint8Array(tr.N);
  tr.mouth = new Uint8Array(tr.N);
  markOpenings(tr);
  clearMedianEnds(tr);
  buildCorridor(tr);
  assert.ok(tr.twoWay.length > 0, 'an auto can still go over to it');
  assert.equal(tr.openings.length, 0);
  assert.equal(farSpots(tr).length, 0);
});

test('a road with no other carriageway has no far nitro', () => {
  const tr = twoWayTrack(0, 0);
  assert.equal(farSpots(tr).length, 0);
});

/** A rival part way along the stretch; canisters as Pickups lays them. */
function rivalAt(tr, d, nitro = 0.1) {
  const data = new RacingData(tr);
  const v = { proj: { index: 400, s: 400 * tr.ds, d }, nitro, isPlayer: false, stats: {}, speed: 25 };
  const ai = new AIDriver(v, tr, data, () => 0.1, 'normal');
  ai.aggression = 1;
  return { ai, v };
}
const canister = (tr, gap, d) => ({ s: 400 * tr.ds + gap, d, active: true });

test('low on nitro, a rival goes for a canister, over the median if that is where it is', () => {
  const tr = twoWayTrack();
  const L = new Lanes(tr);
  const { ai } = rivalAt(tr, 1);
  const farCan = canister(tr, 110, L.farC[500]);
  ai._seekPickup(1, 400 * tr.ds, { items: [farCan] });
  assert.equal(ai.goal, farCan, 'worth crossing for');
  // too close to get across to: it leaves that one
  const r2 = rivalAt(tr, 1);
  r2.ai._seekPickup(1, 400 * tr.ds, { items: [canister(tr, 30, L.farC[500])] });
  assert.equal(r2.ai.goal, null);
  // full up: no need
  const r3 = rivalAt(tr, 1, 0.95);
  r3.ai._seekPickup(1, 400 * tr.ds, { items: [canister(tr, 110, L.farC[500])] });
  assert.equal(r3.ai.goal, null);
});

test('one rival to a canister, and it lets go once the canister has been taken', () => {
  const tr = twoWayTrack();
  const a = rivalAt(tr, 1);
  const b = rivalAt(tr, 1);
  const can = canister(tr, 40, 2);
  a.ai._seekPickup(1, 400 * tr.ds, { items: [can] });
  b.ai._seekPickup(1, 400 * tr.ds, { items: [can] });
  assert.equal(a.ai.goal, can);
  assert.equal(b.ai.goal, null);
  can.active = false;
  a.ai._seekPickup(1, 400 * tr.ds, { items: [can] });
  assert.equal(a.ai.goal, null);
});

test('how sharp a rival is about the cans and the weapons in the road goes by the difficulty', () => {
  const tr = twoWayTrack();
  const L = new Lanes(tr);
  const s = 400 * tr.ds;
  const rival = (diff, weapon = 'mg', nitro = 0.1) => {
    const v = { proj: { index: 400, s, d: -3 }, nitro, isPlayer: false, stats: {}, speed: 25, arms: { weapon } };
    const ai = new AIDriver(v, tr, new RacingData(tr), () => 0.1, diff);
    ai.aggression = 1;
    return ai;
  };
  const gun = (gap, d) => ({ ...canister(tr, gap, d), kind: 'rocket' });
  // a weapon right across the road and a long way on: a hard driver goes for it, an easy one doesn't
  const across = gun(95, 3.5);
  const hard = rival('hard');
  hard._seekPickup(1, s, null, { items: [across] });
  assert.equal(hard.goal, across);
  const easy = rival('easy');
  easy._seekPickup(1, s, null, { items: [gun(95, -3)] });
  assert.equal(easy.goal, null, 'too far off for an easy driver to see');
  easy._seekPickup(1, s, null, { items: [gun(40, 3.5)] });
  assert.equal(easy.goal, null, 'too far across the road to bother');
  const handy = gun(40, -2);
  easy._seekPickup(1, s, null, { items: [handy] });
  assert.equal(easy.goal, handy, 'but one in its way, it takes');
  // got one: it lets go of the next it was going for
  hard.v.arms.weapon = 'rocket';
  hard._seekPickup(1, s, null, { items: [across] });
  assert.equal(hard.goal, null);
  hard._seekPickup(1, s, null, { items: [gun(50, -3)] });
  assert.equal(hard.goal, null, 'no use for another weapon');
  // over the median for a can: never on easy
  const e3 = rival('easy');
  e3._seekPickup(1, s, { items: [canister(tr, 110, L.farC[500])] });
  assert.equal(e3.goal, null);
});

test('at a station a rival in front of the player takes the can, one behind it the weapon, from either side of the road and on every difficulty', () => {
  const tr = twoWayTrack();
  const s = 400 * tr.ds;
  const rival = (diff, d, vs, nitro = 0.1) => {
    const v = { proj: { index: 400, s, d }, nitro, isPlayer: false, stats: {}, speed: 25, arms: { weapon: 'mg' }, progress: s };
    const ai = new AIDriver(v, tr, new RacingData(tr), () => 0.1, diff);
    ai.aggression = 1;
    ai.vsPlayer = vs;
    return ai;
  };
  const station = (kind = 'rifle', gap = 40) => {
    const can = canister(tr, gap, -3.2);
    const gun = { ...canister(tr, gap, 3.2), kind };
    can.pair = gun;
    gun.pair = can;
    return { can, gun, cans: { items: [can] }, guns: { items: [gun] } };
  };
  for (const diff of ['easy', 'normal', 'hard']) {
    for (const kind of ['rifle', 'shotgun', 'rocket']) {
      // behind the player, on the can's side of the road: across to the weapon, to hit the player with
      const a = station(kind);
      const behind = rival(diff, -3.2, -1);
      behind._seekPickup(1, s, a.cans, a.guns);
      assert.equal(behind.goal, a.gun, `${diff}: behind the player, the ${kind}`);
      // in front, on the weapon's side: across to the can, even with some nitro in the tank
      const b = station(kind);
      const ahead = rival(diff, 3.2, 1, 0.85);
      ahead._seekPickup(1, s, b.cans, b.guns);
      assert.equal(ahead.goal, b.can, `${diff}: in front of the player, the can (not the ${kind})`);
    }
  }
  // a grenade is thrown back: no use to a rival behind the player (the can, then), and the one
  // thing it's worth to a rival in front with a full tank; with room for nitro, the can still
  const g = station('grenade');
  const behind = rival('hard', 3.2, -1);
  behind._seekPickup(1, s, g.cans, g.guns);
  assert.equal(behind.goal, g.can, 'behind: the can, across from the grenade');
  const full = rival('hard', 3.2, 1, 0.97);
  const g2 = station('grenade');
  full._seekPickup(1, s, g2.cans, g2.guns);
  assert.equal(full.goal, g2.gun, 'in front, a full tank: the grenade');
  const room = rival('hard', 3.2, 1, 0.5);
  const g3 = station('grenade');
  room._seekPickup(1, s, g3.cans, g3.guns);
  assert.equal(room.goal, g3.can, 'in front with room in the tank: the can');
  // in front of the player a weapon is no use: not even the one the player left behind
  const lead = rival('hard', 3.2, 1, 0.97);
  const l = station('rocket');
  l.can.active = false;
  l.gun.hot = 6;
  lead._seekPickup(1, s, l.cans, l.guns);
  assert.equal(lead.goal, null, 'in front: it leaves the rocket the player left');
  // behind, a can only if there's no weapon to have (and it's low on nitro)
  const lone = rival('normal', -3.2, -1);
  const can = canister(tr, 30, -3);
  lone._seekPickup(1, s, { items: [can] }, { items: [] });
  assert.equal(lone.goal, can, 'behind with no weapon about: the can');
});

test('driving through a weapon takes it, wanted or not (the user rule, 28 Nov): a rival with no use for one steers round it instead', () => {
  const tr = new Track(TRACKS.find((l) => l.id === 'nh48'));
  const data = new RacingData(tr);
  const wp = new WeaponPickups(new THREE.Scene(), tr, () => new THREE.Group(), null);
  const rifle = wp.items.find((it) => it.kind === 'rifle');
  const grenade = wp.items.find((it) => it.kind === 'grenade');
  const over = (it, arms = 'mg', player = false) => ({ proj: { s: it.s, d: it.d }, pos: { y: it.y }, isPlayer: player, arms: { weapon: arms }, stats: {} });
  const takes = (v, it) => {
    const evs = wp.update(0.016, [v], 0);
    return evs.length === 1 && evs[0].vehicle === v && evs[0].item === it;
  };
  assert.equal(takes(over(rifle), rifle), true, 'a rival through the rifle has it');
  assert.equal(rifle.active, false, 'gone till it comes back');
  wp.reset();
  assert.equal(takes(over(grenade, 'rocket'), grenade), true, 'one already armed takes it too (its own swapped for it)');
  wp.reset();
  assert.equal(takes(over(rifle, 'mg', true), rifle), true, 'and the player');
  wp.reset();

  // the rivals' side of it: round what they don't want, through what they do
  const s0 = rifle.s - 30;
  const rival = (vs, arms = 'mg') => {
    const v = { proj: { s: s0, d: rifle.d }, pos: { y: rifle.y }, isPlayer: false, arms: { weapon: arms }, stats: {}, halfW: 0.7 };
    const ai = new AIDriver(v, tr, data, () => 0.1, 'normal');
    ai.vsPlayer = vs;
    return ai;
  };
  const list = { items: [rifle] };
  const c0 = 0;
  const chw = tr.halfWidth;
  const near = (ai, gap) => ai._shun(rifle.s - gap, rifle.d, list, c0, chw);
  // in front of the player a gun is no use to it: by 18 m short of it, its line is clear of it
  const front = rival(1);
  assert.ok(Math.abs(near(front, 15) - rifle.d) >= 2.5, 'in front of the player: round the rifle');
  assert.ok(Math.abs(near(front, 10) - rifle.d) >= 2.5);
  assert.ok(Math.abs(near(front, 15) - rifle.d) - 1.8 > 0.5, 'well outside where it would be taken');
  const lineAt = near(front, 15);
  assert.ok(lineAt >= c0 - chw + 1.3 - 1e-6 && lineAt <= c0 + chw - 1.3 + 1e-6, 'on its own carriageway');
  assert.equal(near(front, 60), rifle.d, 'far off: no change yet');
  // behind the player it's the one to take: straight through
  assert.equal(near(rival(-1), 10), rifle.d, 'behind the player: through it');
  // armed: round another kind, through more of its own
  assert.ok(Math.abs(near(rival(-1, 'rocket'), 10) - rifle.d) >= 2.5, 'with a rocket: round the rifle');
  assert.equal(near(rival(-1, 'rifle'), 10), rifle.d, 'with a rifle: more rounds');
  // the one it is going for: never round that
  const going = rival(1);
  going.goal = rifle;
  assert.equal(near(going, 10), rifle.d);
});

test('when the player goes by (or it goes by the player), a rival thinks again about what it was going for', () => {
  const tr = twoWayTrack();
  const s = 400 * tr.ds;
  const v = { proj: { index: 400, s, d: 0 }, nitro: 0.2, isPlayer: false, stats: {}, speed: 25, arms: { weapon: 'mg' }, progress: s };
  const ai = new AIDriver(v, tr, new RacingData(tr), () => 0.1, 'normal');
  ai.aggression = 1;
  const player = { progress: s - 20, proj: { s: s - 20 } };
  const can = canister(tr, 60, -3.2);
  const gun = { ...canister(tr, 60, 3.2), kind: 'rifle' };
  const lists = [{ items: [can] }, { items: [gun] }];
  ai._placeVs(player);
  assert.equal(ai.vsPlayer, 1, 'in front of the player');
  assert.equal(ai.playerBack, 20);
  ai._seekPickup(1, s, ...lists);
  assert.equal(ai.goal, can);
  // level with it, a metre or two either way: no change of mind
  player.progress = s + 2;
  ai._placeVs(player);
  assert.equal(ai.vsPlayer, 1, 'side by side it stays as it was');
  // the player gets by: now the rifle, to hit them with
  player.progress = s + 8;
  ai._placeVs(player);
  assert.equal(ai.vsPlayer, -1);
  ai._seekPickup(1, s, ...lists);
  assert.equal(ai.goal, gun, 'the player went by: the rifle');
  assert.equal(can.claim, null, 'and it lets the can go');
  // too late to go across for the other: it takes what it's lined up on
  const near = rivalAt(tr, 0, 0.2).ai;
  near.v.arms = { weapon: 'mg' };
  near.v.progress = s;
  const can2 = canister(tr, 15, -3.2);
  const gun2 = { ...canister(tr, 15, 3.2), kind: 'rifle' };
  near._placeVs({ progress: s - 20 });
  near.goal = can2;
  can2.claim = near;
  near._placeVs({ progress: s + 8 });
  near._seekPickup(1, s, { items: [can2] }, { items: [gun2] });
  assert.equal(near.goal, can2, '15 m off: it keeps to the can');
});

test('something across the far carriageway counts as its end; something in one lane, the driver goes round', () => {
  const tr = twoWayTrack();
  const L = new Lanes(tr);
  // a wall right across the far side at sample 600; a post in lane 0 at sample 500
  const wallAt = 600;
  const P = { x: 0, z: 0 };
  const frWall = tr.frameAt(wallAt * tr.ds);
  const fr500 = tr.frameAt(500 * tr.ds);
  const post = { x: fr500.x + fr500.rx * (L.farC[500] + L.offset(0, L.farHW[500])), z: fr500.z + fr500.rz * (L.farC[500] + L.offset(0, L.farHW[500])) };
  void P;
  tr.solids = {
    clearAt(x, z) {
      const dx = x - frWall.x, dz = z - frWall.z;
      if (Math.abs(dx * frWall.tx + dz * frWall.tz) < 2) return false;
      return Math.hypot(x - post.x, z - post.z) > 2;
    },
  };
  assert.ok(L.left(590) < 15, `${L.left(590)} m left before the wall`);
  assert.ok(L.left(300 + 50) <= (wallAt - 350) * tr.ds + 1, 'nothing counts past it');
  assert.equal(L.farLaneFree(500, 0), false);
  assert.equal(L.farLaneFree(500, 2), true);
  // on the far side, in that lane: it moves over
  const plan = new LanePlan(L, () => 0.5);
  plan.lane = 0;
  plan.wantFar = true;
  const v = driver(L.farC[490] + L.offset(0, L.farHW[490]), 490);
  plan.update(0.1, v, v.proj.s, 10 * tr.ds);
  assert.notEqual(plan.lane, 0);
});

test('with something across the far side coming up, a driver goes back over by the next opening, its turn or not', () => {
  const tr = twoWayTrack();
  const L = new Lanes(tr);
  const last = tr.openings[tr.openings.length - 1];
  const wallS = last.s + last.n * tr.ds + 60;
  const fr = tr.frameAt(wallS);
  tr.solids = { clearAt: (x, z) => Math.abs((x - fr.x) * fr.tx + (z - fr.z) * fr.tz) > 2 };
  const b = new LanePlan(L, () => 0.5);
  b.since = 0; // (it has only just come over)
  b.wantFar = true;
  const from = Math.round(last.s / tr.ds) - 70;
  const w = driver(L.farC[from] + L.offset(0, L.farHW[from]), from);
  const c = driveUntilCross(b, w, Math.round(wallS / tr.ds));
  assert.ok(c, 'it set off back');
  assert.equal(c.far, false);
});

test('a driver waits rather than cut across another auto alongside it', () => {
  const tr = twoWayTrack();
  const L = new Lanes(tr);
  const plan = new LanePlan(L, () => 0.5);
  plan.wantFar = true;
  const v = driver(1, 330);
  // someone always just ahead on the way over
  const other = { proj: { s: 0, d: 5 } };
  plan.others = [v, other];
  const ds = tr.ds;
  for (let i = 330; i < 800 && !plan.cross; i++) {
    v.proj.s = i * ds;
    v.proj.index = i;
    other.proj.s = v.proj.s + 6;
    plan.update(1, v, v.proj.s, 15);
  }
  assert.equal(plan.cross, null, 'someone is on the way');
  // and the road clear of them: it goes
  other.proj.s = 0;
  const w = driver(1, 330);
  plan.check = 0;
  assert.ok(driveUntilCross(plan, w, 800), 'and goes once the way is clear');
});

test('a police unit waits only for what it would really hit on the way over', () => {
  const tr = twoWayTrack();
  const L = new Lanes(tr);
  const drive = (ahead, speed, d = 5) => {
    const plan = new LanePlan(L, () => 0.5);
    plan.bold = true;
    plan.wantFar = true;
    const v = driver(1, 330);
    const other = { proj: { s: 0, d }, speed };
    plan.others = [v, other];
    for (let i = 330; i < 800 && !plan.cross; i++) {
      v.proj.s = i * tr.ds;
      v.proj.index = i;
      other.proj.s = v.proj.s + ahead;
      plan.update(1, v, v.proj.s, 15);
    }
    return !!plan.cross;
  };
  const fast = driver(1, 330).speed;
  assert.equal(drive(2, fast), false, 'alongside at its speed, across its path');
  assert.equal(drive(14, fast - 5, 15), false, 'one it would catch up with, over on the far side, by the time it got there');
  assert.equal(drive(14, fast - 5, 5), true, 'and the same one on this side, long passed by the time it would catch it');
  assert.equal(drive(25, fast), true, 'one far enough ahead, going just as fast, it never reaches');
});

test('a police unit goes over without waiting for the one it is after, and back sooner than a rival', () => {
  const tr = twoWayTrack();
  const L = new Lanes(tr);
  const plan = new LanePlan(L, () => 0.5);
  plan.wantFar = true;
  const v = driver(1, 330);
  const player = { proj: { s: 0, d: 5 } };
  plan.others = [v, player];
  plan.ignore = player;
  const ds = tr.ds;
  for (let i = 330; i < 800 && !plan.cross; i++) {
    v.proj.s = i * ds;
    v.proj.index = i;
    player.proj.s = v.proj.s + 6;
    plan.update(1, v, v.proj.s, 15);
  }
  assert.ok(plan.cross, 'the player is what it is coming for, not in its way');
  // (over there, just arrived, by an opening: a rival stays a while, a unit given a short dwell doesn't)
  const o = tr.openings[1];
  const i = Math.round(o.s / tr.ds) - 30;
  const stay = new LanePlan(L, () => 0.5);
  stay.since = 4;
  const w = driver(L.farC[i] + L.offset(1, L.farHW[i]), i);
  assert.equal(driveUntilCross(stay, w, i + 25), null, 'a rival stays');
  const unit = new LanePlan(L, () => 0.5);
  unit.since = 4;
  unit.dwell = 3;
  const u = driver(L.farC[i] + L.offset(1, L.farHW[i]), i);
  assert.ok(driveUntilCross(unit, u, i + 70), 'a unit comes back');
});

test('a can or a weapon the player drives past without taking it is left for the rivals, at once (the user’s rule, 6 Dec)', () => {
  const tr = new Track(TRACKS[1]);
  const can = { s: 500, d: -3, active: true };
  const gun = { s: 520, d: 3.2, active: true, kind: 'rifle' };
  const far = { s: 540, d: 14, active: true }; // (over the median: never near the player's line)
  const lists = [[can, far], [gun]];
  const player = { proj: { s: 470, d: 0 } };
  const drive = (to) => {
    const left = [];
    for (let s = player.proj.s; s <= to; s += 0.5) {
      player.proj.s = s;
      if (leftBehind(tr, player, lists, 6)) left.push(s);
    }
    return left;
  };
  assert.deepEqual(drive(499), [], 'short of them: nothing left yet');
  assert.equal(drive(505).length, 1, 'by the can');
  assert.equal(can.hot, 6, 'the can is the rivals’ to go for');
  assert.ok(!(gun.hot > 0), 'not yet the rifle');
  drive(560);
  assert.equal(gun.hot, 6, 'by the rifle too');
  assert.ok(!(far.hot > 0), 'one on the far side of the road wasn’t left: it was never in reach');
  // taken (inactive) as the player went by: nothing left
  const taken = { s: 600, d: 0, active: true };
  const p2 = { proj: { s: 580, d: 0 } };
  leftBehind(tr, p2, [[taken]], 6);
  taken.active = false;
  for (let s = 580; s < 620; s += 1) {
    p2.proj.s = s;
    leftBehind(tr, p2, [[taken]], 6);
  }
  assert.ok(!(taken.hot > 0));
});

test('what the player leaves goes to the rival nearest behind it, short of it and with a use for it (the user’s rule, 6 Dec)', () => {
  const tr = new Track(TRACKS[1]);
  const data = new RacingData(tr);
  const mk = (s, nitro = 0.3, weapon = 'mg') => {
    const v = { proj: { s, d: 0, index: tr.indexAt(s) }, progress: s, nitro, arms: { weapon }, isPlayer: false, stats: {}, halfW: 0.7 };
    return [v, new AIDriver(v, tr, data, () => 0.3, 'normal')];
  };
  const player = { proj: { s: 520, d: 0 }, progress: 520 };
  const can = { s: 505, d: -3, active: true };
  const far = mk(400); // 120 m back
  const near = mk(470); // 50 m back: the one
  const past = mk(510); // already by it
  const full = mk(490, 0.99); // nearer, but a full tank
  const pairs = [far, near, past, full];
  assert.equal(whoTakes(tr, player, can, pairs), near[1], 'the nearest behind, short of it, with room in its tank');
  assert.ok(near[1].takeLeft(can));
  assert.ok(near[1].goal === can && can.claim === near[1], 'it goes for it');
  // a rifle: only to one on its own guns; grenades nobody behind wants
  const rifle = { s: 505, d: 3, active: true, kind: 'rifle' };
  near[0].arms.weapon = 'rocket';
  assert.equal(whoTakes(tr, player, rifle, pairs), full[1], 'the armed one passed over');
  assert.equal(whoTakes(tr, player, { ...rifle, kind: 'grenade' }, pairs), null);
});

test('a rival never leaves a can on its own line, nor goes off its side of a two-way road for the other with one coming up (the user, 6 Dec)', () => {
  const tr = twoWayTrack();
  const s = 400 * tr.ds;
  const mk = (d, nitro, front) => {
    const v = { proj: { index: 400, s, d }, nitro, isPlayer: false, stats: {}, speed: 25, arms: { weapon: 'mg' }, progress: s };
    const ai = new AIDriver(v, tr, new RacingData(tr), () => 0.99, 'easy'); // (never looking out, by the dice)
    ai.lookT = 99;
    ai.looking = false;
    ai.vsPlayer = front ? 1 : -1;
    v.denyCans = front;
    return ai;
  };
  // on Easy, not looking out, a can 50 m on along its line: it goes for it
  const can = canister(tr, 50, 0.5);
  const a = mk(0, 0.5, false);
  a._seekPickup(1, s, { items: [can] }, null);
  assert.ok(a.goal === can, 'on its line: taken');
  // in front of the player with a full tank: still taken (so the player can't have it)
  const can2 = canister(tr, 50, 0.5);
  const b = mk(0, 1, true);
  b._seekPickup(1, s, { items: [can2] }, null);
  assert.ok(b.goal === can2, 'full tank, in front: taken all the same');
  // behind the player, full: it leaves it (no use to it)
  const can3 = canister(tr, 50, 0.5);
  const c = mk(0, 1, false);
  c._seekPickup(1, s, { items: [can3] }, null);
  assert.equal(c.goal, null);
  // a can coming up on this side: kept to this side
  const d = mk(0, 0.5, false);
  assert.ok(d._canAhead(s, { items: [canister(tr, 150, 0)] }, false), 'a can ahead on the race road side');
  assert.equal(d._canAhead(s, { items: [canister(tr, 400, 0)] }, false), null, 'too far on to count');
});
