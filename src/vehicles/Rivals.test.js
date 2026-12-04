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

/** On NH-48's long straight (1355 to 2048 m), both doing 30 m/s: a rival `gap` m in front of the player. */
function straightPair(difficulty, gap, { nitro = 0.6, seed = 3, flee, at = 1500 } = {}) {
  const p = auto(LIVERIES[0], at - gap, 3, { player: true });
  const v = auto(LIVERIES[1], at, -2);
  v.isPlayer = false;
  for (const x of [p, v]) {
    x.vx = Math.sin(x.heading) * 30;
    x.vz = Math.cos(x.heading) * 30;
  }
  v.nitro = nitro;
  // (round the race as far as round the lap: place() counts the second half of a lap as before the line)
  p.progress = p.proj.s;
  v.progress = v.proj.s;
  const ai = rival(v, difficulty, seed, { aggression: 0.6 });
  if (flee) ai.cfg = { ...ai.cfg, flee: { ...ai.cfg.flee, ...flee } };
  const pilot = new AIDriver(p, track, data, mulberry32(seed + 9), 'normal'); // (the player keeps coming)
  return { p, v, ai, pilot };
}

test('in front of the player, with it coming up behind, a rival hits the nitro to get away: quicker the harder the race', () => {
  const when = {};
  for (const diff of ['easy', 'normal', 'hard']) {
    const { p, v, ai, pilot } = straightPair(diff, 30);
    let at = null;
    let burning = false;
    race([ai, pilot], [p, v], 4, (t) => {
      if (at === null && ai.fleeing) at = t;
      if (ai.fleeing && v.nitroActive) burning = true;
    });
    assert.ok(at !== null && burning, `${diff}: on the nitro to get away`);
    assert.ok(ai.vsPlayer === 1 && ai.playerBack > 0, 'in front of the player');
    when[diff] = at;
  }
  assert.ok(when.hard < when.normal && when.normal < when.easy, `it reacts sooner on Hard (${when.hard.toFixed(2)} s) than Normal (${when.normal.toFixed(2)}) than Easy (${when.easy.toFixed(2)})`);
  assert.ok(when.hard < 0.5, 'on Hard all but at once');
});

test('and it gets away: the gap to the player grows far more than without the nitro', () => {
  const pulled = (flee) => {
    const { p, v, ai, pilot } = straightPair('normal', 25, { flee });
    race([ai, pilot], [p, v], 5);
    return v.progress - p.progress;
  };
  const off = pulled({ near: 0 }); // (never thinks to)
  const on = pulled();
  assert.ok(on > off + 25, `${on.toFixed(1)} m in front with the nitro, ${off.toFixed(1)} m without`);
});

test('with the player further back, Normal and Hard rivals hold some nitro for when it comes; Easy spends it on the straights as before', () => {
  const left = (diff) => {
    const { p, v, ai, pilot } = straightPair(diff, 300);
    race([ai, pilot], [p, v], 8);
    assert.equal(ai.fleeing, false, `${diff}: nobody after it yet`);
    return v.nitro;
  };
  assert.ok(left('easy') < 0.6, 'Easy: burnt some on the straight');
  assert.equal(left('normal'), 0.6, 'Normal: kept it');
  assert.equal(left('hard'), 0.6, 'Hard: kept it');
  // near the finish it spends what it has, player or no player
  const { p, v, ai, pilot } = straightPair('hard', 300, { nitro: 0.9 });
  ai.laps = 1;
  v.progress = track.length - 400;
  p.progress = v.progress - 300;
  race([ai, pilot], [p, v], 6);
  assert.ok(v.nitro < 0.9, `near the finish: spent (${v.nitro.toFixed(2)} left)`);
});

test('a nitro run, once begun, burns the whole tank (the user: rivals let go after a little of it)', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    // (nobody after it: it starts a run of its own on the straight, a full tank)
    const { p, v, ai, pilot } = straightPair(diff, 300, { nitro: 1 });
    let started = null;
    race([ai, pilot], [p, v], 9, (t) => {
      if (started === null && v.nitroActive) started = t;
    });
    assert.ok(started !== null, `${diff}: on the nitro on the straight`);
    assert.ok(v.nitro < 0.02, `${diff}: the tank run dry (${v.nitro.toFixed(2)} left)`);
  }
  // chased, the same: the escape uses all of it
  const { p, v, ai, pilot } = straightPair('normal', 30, { nitro: 1 });
  race([ai, pilot], [p, v], 7);
  assert.ok(v.nitro < 0.02, `chased: all of it (${v.nitro.toFixed(2)} left)`);
});

test('shot at from behind, a rival weaves left and right across its lane: more, and sooner, the harder the race', () => {
  const swing = (diff, shot) => {
    // (far enough ahead that the player plays no part in its line; no nitro to flee with)
    const { p, v, ai, pilot } = straightPair(diff, 60, { nitro: 0, flee: { near: 0 } });
    const d = [];
    race([ai, pilot], [p, v], 5, (t) => {
      if (shot) ai.underFire();
      d.push(v.proj.d);
    });
    assert.equal(v.crash, null, `${diff}: still on its wheels`);
    // (the swing: how far it strays either side of where it's heading over each second, lane changes left out)
    let most = 0;
    for (let i = 180; i < d.length - 60; i++) {
      let m = 0;
      for (let k = -60; k <= 60; k++) m += d[i + k];
      most = Math.max(most, Math.abs(d[i] - m / 121));
    }
    return { swing: most, react: ai.weaveReact };
  };
  const calm = swing('normal', false);
  const easy = swing('easy', true);
  const hard = swing('hard', true);
  const normal = swing('normal', true);
  assert.ok(normal.swing > 0.45 && normal.swing > calm.swing * 1.8, `under fire it swings ${normal.swing.toFixed(2)} m off its line, left alone ${calm.swing.toFixed(2)} m`);
  assert.ok(hard.swing > easy.swing, `wider on Hard (${hard.swing.toFixed(2)} m) than Easy (${easy.swing.toFixed(2)} m)`);
  assert.ok(hard.react <= 0.3 && easy.react >= 0.6, `Hard notices in ${hard.react.toFixed(2)} s, Easy in ${easy.react.toFixed(2)} s`);
});

test('the nitro goes on only where there is road to use it: never into a corner, nor while braking', () => {
  // chased up to the end of the straight, a full tank: it lets go of the nitro for the bend
  // (at 2140 to 2200 m) and takes it at the bend's speed
  const { p, v: w, ai: a2, pilot } = straightPair('hard', 30, { nitro: 1, at: 1900 });
  let braking = 0;
  let inBend = 0;
  race([a2, pilot], [p, w], 13, () => {
    if (w.controls.brake > 0 && w.nitroActive) braking++;
    if (w.proj.s > 2140 && w.proj.s < 2200 && w.nitroActive) inBend++;
  });
  assert.equal(braking, 0, 'never on the nitro with its foot on the brake');
  assert.equal(inBend, 0, 'none through the bend');
  assert.equal(w.crash, null, 'still on its wheels');
  assert.ok(w.proj.s > 2220, `through it (${w.proj.s.toFixed(0)} m)`);
  assert.ok(w.progress - p.progress > 60, `and away (${(w.progress - p.progress).toFixed(0)} m in front)`);
});

test('a Play Online bot is never quicker than a person could be in the same auto; a single-player rival keeps its catch-up', async () => {
  const { personaOf, tunedStats } = await import('../net/personas.js');
  const { PHYS } = await import('./Vehicle.js');
  // the fastest auto there is, fully upgraded; far behind the player it races, on its last
  // lap, the nitro held down (where a single-player rival on Hard speeds up most)
  const lv = LIVERIES.reduce((a, b) => (b.maxStats.topSpeed > a.maxStats.topSpeed ? b : a));
  const flatOut = (online) => {
    const v = auto(lv, 50, 0);
    v.isPlayer = false;
    const ai = new AIDriver(v, track, data, mulberry32(5), 'hard');
    if (online) ai.applyPersona({ ...personaOf('pro') });
    v.stats = tunedStats(lv, 1);
    Object.assign(ai, { t: 20, laps: 1 });
    const lead = auto(LIVERIES[0], 1200, 6, { player: true });
    let top = 0;
    let skill = 0;
    for (let i = 0; i < 60 * 120; i++) {
      lead.progress = v.progress + 600;
      if (i % 2 === 0) ai.update(1 / 60, [v], lead);
      v.nitro = 1;
      v.controls.nitro = true;
      v.step(1 / 120);
      top = Math.max(top, v.speed);
      skill = Math.max(skill, v.skill);
    }
    return { top, skill, grip: v.gripMul };
  };
  const person = PHYS.nitroTop * lv.maxStats.topSpeed; // (a person's skill is 1)
  const bot = flatOut(true);
  assert.ok(bot.top <= person + 0.05, `the bot tops out where a person would (${bot.top.toFixed(1)} vs ${person.toFixed(1)} m/s)`);
  assert.ok(bot.top > person - 1.5, `and gets there (${bot.top.toFixed(1)} m/s)`);
  assert.ok(bot.skill <= 1 && bot.grip <= 1, `no pace or grip beyond a person's (skill ${bot.skill.toFixed(3)}, grip ${bot.grip.toFixed(3)})`);
  const rival = flatOut(false);
  assert.ok(rival.skill > 1.1 && rival.top > person + 5, `single player is as it was: a Hard rival catches up (skill ${rival.skill.toFixed(3)}, ${rival.top.toFixed(1)} m/s)`);
});
