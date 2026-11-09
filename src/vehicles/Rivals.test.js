import test from 'node:test';
import assert from 'node:assert/strict';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { Vehicle, collideVehicles } from './Vehicle.js';
import { LIVERIES } from './liveries.js';
import { mulberry32 } from '../world/textures.js';
import { AIDriver, RacingData, RIVAL, rivalHits } from './AIDriver.js';

const track = new Track(TRACKS[1]);
const data = new RacingData(track);

function auto(livery, s, d, { player = false } = {}) {
  const v = new Vehicle({ track, livery, model: {}, isPlayer: player });
  v.syncModel = () => {};
  v.place(s, d);
  return v;
}
/** A rival with a given character, past the start's grace (so it races the others). */
function rival(v, difficulty, seed, set = {}) {
  const ai = new AIDriver(v, track, data, mulberry32(seed), difficulty);
  ai.t = 20;
  Object.assign(ai, set);
  return ai;
}
/** Everyone at 120 Hz, the drivers at 60. */
function race(drivers, vehicles, secs, each = () => {}) {
  for (let i = 0; i < secs * 120; i++) {
    if (i % 2 === 0) for (const d of drivers) d.update(1 / 60, vehicles, vehicles.find((v) => v.isPlayer) || null);
    for (const v of vehicles) v.step(1 / 120);
    const hits = [];
    collideVehicles(vehicles, (a, b, imp) => hits.push({ a, b, imp }));
    rivalHits(hits, new Map(drivers.map((d) => [d.v, d])));
    each(i / 120, hits);
  }
}

test('rivals slide the sharp corners, the good drifters far more than the poor ones', () => {
  const slid = (difficulty, driftSkill) => {
    let t = 0;
    let starts = 0;
    for (const seed of [3, 11, 29]) {
      const v = auto(LIVERIES[1], 50 + seed, 0);
      v.isPlayer = false;
      const ai = rival(v, difficulty, seed, { driftSkill });
      let was = false;
      race([ai], [v], 70, () => {
        if (v.controls.drift && !was) starts++;
        was = v.controls.drift;
        if (v.driftAmt > 0.5) t += 1 / 120;
      });
    }
    return { t, starts };
  };
  const ace = slid('hard', 1);
  const poor = slid('easy', 0.15);
  assert.ok(ace.starts >= 6, `a skilled rival on Hard slides corner after corner (${ace.starts})`);
  assert.ok(ace.t > 4, `and holds them (${ace.t.toFixed(1)} s)`);
  assert.ok(poor.starts < ace.starts / 3, `a poor drifter on Easy hardly does (${poor.starts} vs ${ace.starts})`);
});

test('a skilled drifter keeps its pace through the corners; the slide costs a poor one a little', () => {
  const lap = (driftSkill, drift) => {
    const v = auto(LIVERIES[1], 10, 0);
    v.isPlayer = false;
    const ai = rival(v, 'hard', 5, { driftSkill, cfg: { ...RIVAL.hard, drift } });
    let at = null;
    const start = v.progress;
    race([ai], [v], 200, (t) => {
      if (at === null && v.progress - start >= track.length) at = t;
    });
    return at;
  };
  const grip = lap(1, 0);
  const ace = lap(1, 1);
  const poor = lap(0.15, 1);
  assert.ok(grip && ace && poor, 'all three made a lap');
  assert.ok(ace <= grip * 1.004, `sliding the corners is no slower for a skilled drifter (${ace.toFixed(2)} vs ${grip.toFixed(2)} s on grip)`);
  assert.ok(poor >= ace, `and quicker than a poor one (${poor.toFixed(2)} vs ${ace.toFixed(2)} s)`);
});

test('alongside the player, rivals lean on them towards the wall: often on Hard, hardly ever on Easy', () => {
  const pushes = (difficulty) => {
    let attacks = 0;
    let shoved = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const p = auto(LIVERIES[0], 300, 3.2, { player: true });
      const v = auto(LIVERIES[1], 300.4, 0.6);
      v.isPlayer = false;
      for (const x of [p, v]) {
        x.vx = Math.sin(x.heading) * 22;
        x.vz = Math.cos(x.heading) * 22;
      }
      // the player holds its line beside the rival
      const pilot = new AIDriver(p, track, data, mulberry32(seed + 50), 'normal');
      const ai = rival(v, difficulty, seed, { attackCool: 0, aggression: 0.8 });
      let was = false;
      let upset = false;
      race([pilot, ai], [p, v], 6, () => {
        if (ai.attack && !was) attacks++;
        was = !!ai.attack;
        if (p.upset > 0.3) upset = true;
      });
      if (upset) shoved++;
    }
    return { attacks, shoved };
  };
  const hard = pushes('hard');
  const easy = pushes('easy');
  assert.ok(hard.attacks >= 4, `Hard: side bumps (${hard.attacks} in 6 runs)`);
  assert.ok(hard.shoved >= 3, `that knock the player off balance (${hard.shoved} of 6)`);
  assert.ok(easy.attacks <= 1, `Easy: next to none (${easy.attacks})`);
});

test('bumped, a rival may come back at whoever did it (the player or another rival)', () => {
  const p = auto(LIVERIES[0], 300, 0, { player: true });
  const v = auto(LIVERIES[1], 303.2, 0);
  v.isPlayer = false;
  const ai = rival(v, 'hard', 9, { aggression: 1 });
  ai.rnd = () => 0; // (it always does, here)
  p.vx = Math.sin(p.heading) * 25;
  p.vz = Math.cos(p.heading) * 25;
  v.vx = Math.sin(v.heading) * 15;
  v.vz = Math.cos(v.heading) * 15;
  rivalHits([{ a: p, b: v, imp: 7 }], new Map([[v, ai]]));
  assert.equal(ai.grudge?.who, p, 'the player shunted it');
  assert.ok(ai.honk, 'and gets a horn for it');

  const o = auto(LIVERIES[2], 306.6, 0); // (just in front of v)
  o.isPlayer = false;
  const ai2 = rival(o, 'hard', 4, { aggression: 1 });
  ai2.rnd = () => 0;
  rivalHits([{ a: p, b: o, imp: 1 }], new Map([[o, ai2]]));
  assert.equal(ai2.grudge, null, 'a touch is just a touch');
  ai.attack = null;
  ai.grudge = null; // (v has no score with o: this one is an accident)
  rivalHits([{ a: o, b: v, imp: 5 }], new Map([[v, ai], [o, ai2]]));
  // (v is going 15, o is standing in front of it: v drove into o)
  assert.equal(ai2.grudge?.who, v, 'rivals settle scores with each other too');

  const calm = rival(auto(LIVERIES[3], 310, 0), 'easy', 2, { aggression: 0.3 });
  calm.v.isPlayer = false;
  calm.rnd = () => 0.99;
  calm.bumpedBy(p, 7);
  assert.equal(calm.grudge, null, 'on Easy it mostly lets it go');
});

test('passed, a rival goes after whoever passed it; on the final lap, and leading, it races harder', () => {
  const p = auto(LIVERIES[0], 300, 2, { player: true });
  const v = auto(LIVERIES[1], 305, -2);
  v.isPlayer = false;
  const ai = rival(v, 'hard', 7, { aggression: 1 });
  ai.rnd = () => 0;
  const look = () => ai._racecraft(1 / 60, v.proj.s, 20, [p, v], ai._foe(), v.proj.d, Infinity);
  look(); // (it sees the order)
  assert.equal(ai.boost, 1, 'just in front: nothing special yet');
  ai.leadT = 9;
  look();
  assert.equal(ai.boost > 1, true, 'leading for a while is worth guarding (boost after a long lead)');
  p.progress = v.progress + 3; // the player goes by
  look();
  assert.equal(ai.chase?.who, p, 'it goes after them');
  const chasing = ai.boost;
  assert.ok(chasing > 1);
  v.lapsDone = ai.laps - 1;
  look();
  assert.ok(ai.boost > chasing, 'and more again on the final lap');
});

test('someone coming up fast behind: a rival covers their line', () => {
  const p = auto(LIVERIES[0], 300, 3, { player: true });
  const v = auto(LIVERIES[1], 309, -2);
  v.isPlayer = false;
  const ai = rival(v, 'hard', 7, { defence: 1, defendCool: 0 });
  ai.rnd = () => 0;
  p.speed = 28;
  let d = -2;
  for (let i = 0; i < 20; i++) d = ai._racecraft(1 / 60, v.proj.s, 22, [p, v], null, -2, Infinity).d;
  assert.ok(ai.defendT > 0, 'it defends');
  assert.ok(d > 0, `towards the player's line (${d.toFixed(2)}, the player at 3)`);
});

test('the player\'s autopilot (and the cut scene\'s pilot) never drift or lean on anyone', () => {
  const p = auto(LIVERIES[0], 300, 0, { player: true });
  const ai = new AIDriver(p, track, data, mulberry32(1), 'hard');
  assert.equal(ai.mind, false);
  let drifted = false;
  race([ai], [p], 40, () => (drifted ||= p.controls.drift));
  assert.equal(drifted, false);
});
