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

test('behind the player and after it, a rival burns its nitro to catch it up, all of it: sooner the harder the race (the user’s rule, 6 Dec)', () => {
  const when = {};
  for (const diff of ['easy', 'normal', 'hard']) {
    const { p, v, ai, pilot } = straightPair(diff, -100, { nitro: 0.6, at: 1400 }); // (100 m behind the player)
    let at = null;
    let hunting = false;
    race([ai, pilot], [p, v], 6, (t) => {
      if (at === null && v.nitroActive) {
        at = t;
        hunting = ai.hunting && ai.vsPlayer === -1;
      }
    });
    assert.ok(at !== null, `${diff}: on the nitro`);
    assert.ok(hunting, `${diff}: behind the player and after it when it went on`);
    // (no later than it takes to react: a long straight's own roll of the dice may put it on sooner)
    assert.ok(at <= ai.huntReact + 0.05, `${diff}: on by ${at.toFixed(2)} s, reacting in ${ai.huntReact.toFixed(2)} s`);
    assert.ok(v.nitro < 0.05, `${diff}: the whole tank (${v.nitro.toFixed(2)} left)`);
    // (how long it takes to react, over many drivers)
    let sum = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = straightPair(diff, -100, { seed, at: 1400 });
      r.ai._placeVs(r.p);
      r.ai.update(1 / 60, [r.p, r.v], r.p);
      sum += r.ai.huntReact;
    }
    when[diff] = sum / 40;
  }
  assert.ok(when.hard < when.normal && when.normal < when.easy, `it reacts sooner on Hard (${when.hard.toFixed(2)} s) than Normal (${when.normal.toFixed(2)}) than Easy (${when.easy.toFixed(2)})`);
  // too far back to bother: no hunting
  const far = straightPair('easy', -200, { at: 1600 });
  far.ai._placeVs(far.p);
  assert.equal(far.ai.hunting, false, 'Easy: 200 m back is out of its range');
});

test('after the player, a rival moves onto its line to get it in its sights: well over on Hard, a little on Easy', () => {
  const off = {};
  for (const diff of ['easy', 'normal', 'hard']) {
    const { p, v, ai, pilot } = straightPair(diff, -30, { nitro: 0, at: 1450 });
    let sum = 0;
    let n = 0;
    race([ai, pilot], [p, v], 4, (t) => {
      const gap = p.progress - v.progress;
      if (t > 1.5 && gap > 12 && gap < 50) {
        sum += Math.abs(p.proj.d - v.proj.d);
        n++;
      }
    });
    assert.ok(n > 60, `${diff}: in range a while (${n})`);
    off[diff] = sum / n;
  }
  assert.ok(off.hard < off.normal && off.normal < off.easy, `across from the player's line: Hard ${off.hard.toFixed(2)} m, Normal ${off.normal.toFixed(2)}, Easy ${off.easy.toFixed(2)}`);
  assert.ok(off.hard < 3.5, `Hard: close to it (${off.hard.toFixed(2)} m)`);
});

test('behind the player, close up a weapon is the one to take; further back, a can as much (to catch it up with)', () => {
  const { v, ai, p } = straightPair('normal', -20);
  const can = { s: 0, d: 0 };
  const rifle = { s: 0, d: 0, kind: 'rifle' };
  ai._placeVs(p);
  assert.ok(ai.hunting && ai.vsPlayer === -1);
  assert.equal(ai._worth(rifle), 2, '20 m back: the rifle');
  assert.equal(ai._worth(can), 1, 'the can only failing that');
  p.place(v.proj.s + 120, 3);
  p.progress = p.proj.s;
  ai._placeVs(p);
  assert.equal(ai._worth(can), 2, '120 m back: the can as much');
  assert.equal(ai._worth(rifle), 2);
});

test('the player coming past: a rival covers its line and swings into it once alongside: most passes on Hard, few on Easy (the user’s rule, 6 Dec)', () => {
  const swings = {};
  const blocks = {};
  for (const diff of ['easy', 'normal', 'hard']) {
    swings[diff] = 0;
    blocks[diff] = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const p = auto(LIVERIES[0], 300, 1, { player: true });
      const v = auto(LIVERIES[1], 310, -2);
      v.isPlayer = false;
      const ai = rival(v, diff, seed, { aggression: 0.8, defence: 0.8, attackCool: 99, defendCool: 99 });
      ai.player = p;
      p.speed = 28; // (coming up on it, 6 m/s quicker)
      for (let i = 0; i < 10; i++) ai._racecraft(1 / 60, v.proj.s, 22, [p, v], null, -2, Infinity);
      if (ai.defendT > 0 && ai.defendWho === p) blocks[diff]++;
      // alongside it now
      p.place(310.5, 1.2);
      let swung = false;
      for (let i = 0; i < 72; i++) {
        ai._racecraft(1 / 60, v.proj.s, 22, [p, v], null, -2, Infinity);
        if (ai.attack && ai.attack.who === p) swung = true;
      }
      if (swung) swings[diff]++;
    }
  }
  assert.ok(swings.hard >= 18, `Hard: swings into the player on most passes (${swings.hard} of 30)`);
  assert.ok(swings.easy <= 10, `Easy: on few (${swings.easy})`);
  assert.ok(swings.hard > swings.normal && swings.normal > swings.easy, `Normal between (${swings.easy} / ${swings.normal} / ${swings.hard})`);
  assert.ok(blocks.hard > blocks.easy, `and covers the line more (${blocks.easy} / ${blocks.normal} / ${blocks.hard})`);
});

test('a Play Online bot hunts its player down and guards against it as a rival does (the user’s ask, 10 Dec); a noob doesn’t', async () => {
  const { personaOf } = await import('../net/personas.js');
  const bot = (persona) => {
    const v = auto(LIVERIES[1], 300, 0);
    v.isPlayer = false;
    const ai = rival(v, 'hard', 4);
    ai.applyPersona({ ...personaOf(persona), skill: 'hard' });
    const p = auto(LIVERIES[0], 330, 0, { player: true });
    p.progress = p.proj.s;
    v.progress = v.proj.s;
    ai._placeVs(p);
    return ai;
  };
  const pro = bot('pro');
  assert.deepEqual([pro.cfg.hunt, pro.cfg.guard], [RIVAL.hard.hunt, RIVAL.hard.guard]);
  assert.equal(pro.hunting, true, 'behind its player and within range: after it');
  const noob = bot('noob');
  assert.deepEqual([noob.cfg.hunt, noob.cfg.guard], [null, null]);
  assert.equal(noob.hunting, false);
});

test('rubber banding (the user’s ask, 6 Dec): far behind a rival speeds up, grip and all, and finds a little nitro; far ahead it eases off; up close, nothing', async () => {
  const { RUBBER } = await import('./AIDriver.js');
  const at = (diff, gap, nitro = 0) => {
    const v = auto(LIVERIES[1], 300, 0);
    v.isPlayer = false;
    v.nitro = nitro;
    const ai = rival(v, diff, 3);
    const p = auto(LIVERIES[0], 300, 3, { player: true });
    p.progress = v.progress + gap;
    for (let i = 0; i < 60 * 8; i++) ai.update(1 / 60, [v], p);
    return { ai, v };
  };
  for (const diff of ['easy', 'normal', 'hard']) {
    const R = RUBBER[diff];
    const close = at(diff, R.near * 0.6);
    assert.equal(close.ai.rubber, 0, `${diff}: within ${R.near} m, a straight fight`);
    const behind = at(diff, R.far * 1.5);
    assert.ok(Math.abs(behind.ai.rubber - R.up) < 1e-9, `${diff}: far behind, the full catch-up`);
    assert.ok(behind.v.gripMul > behind.ai.cornerSkill, `${diff}: in the corners too`);
    assert.ok(behind.v.skill > behind.ai.baseSkill * (1 + R.up * 0.8), `${diff}: its pace up (${behind.v.skill.toFixed(3)})`);
    const ahead = at(diff, -R.far * 1.5);
    assert.ok(Math.abs(ahead.ai.rubber + R.down) < 1e-9, `${diff}: far in front, it eases off`);
    const half = at(diff, (R.near + R.far) / 2);
    assert.ok(half.ai.rubber > 0 && half.ai.rubber < R.up, `${diff}: in between, in between`);
  }
  assert.ok(RUBBER.hard.up > RUBBER.normal.up && RUBBER.normal.up > RUBBER.easy.up, 'catch-up hardest on Hard');
  assert.ok(RUBBER.easy.down > RUBBER.normal.down && RUBBER.normal.down > RUBBER.hard.down, 'Easy rivals wait the most');
});

test('a player who keeps losing (progress/ease.js): an eased rival is a little slower and catches up less; the player’s autopilot never eased', async () => {
  const { RUBBER } = await import('./AIDriver.js');
  const { EASE } = await import('../progress/ease.js');
  const at = (n, gap) => {
    const v = auto(LIVERIES[1], 300, 0);
    v.isPlayer = false;
    const ai = rival(v, 'normal', 3);
    const base = ai.baseSkill;
    ai.ease(n);
    const p = auto(LIVERIES[0], 300, 3, { player: true });
    p.progress = v.progress + gap;
    for (let i = 0; i < 60 * 8; i++) ai.update(1 / 60, [v], p);
    return { ai, v, base };
  };
  const plain = at(0, 0);
  const eased = at(2, 0);
  assert.equal(plain.ai.baseSkill, plain.base, 'none: as it was');
  assert.ok(Math.abs(eased.ai.baseSkill - eased.base * (1 - 2 * EASE.pace)) < 1e-9, 'two notches: its pace down');
  const R = RUBBER.normal;
  const far = at(2, R.far * 1.5);
  assert.ok(Math.abs(far.ai.rubber - R.up * (1 - 2 * EASE.catchUp)) < 1e-9, `far behind, less of a catch-up (${far.ai.rubber.toFixed(3)})`);
  const ahead = at(2, -R.far * 1.5);
  assert.ok(Math.abs(ahead.ai.rubber + R.down) < 1e-9, 'far in front, it still eases off as much');
  // (the player's own autopilot, and the cut scenes' pilot: no mind of its own, never eased)
  const p = auto(LIVERIES[0], 300, 3, { player: true });
  const pilot = new AIDriver(p, track, data, mulberry32(4), 'normal');
  const was = pilot.baseSkill;
  pilot.ease(3);
  assert.equal(pilot.baseSkill, was);
  assert.equal(pilot.eased, 0);
});

test('rivals race autos about as quick as the player’s (the user, 6 Dec: a stock Neon Tuk won every race): its edge matched, its upgrades not at all (a player’s email, 15 Dec)', async () => {
  const { rivalStats } = await import('./AIDriver.js');
  const plain = { topSpeed: 1, accel: 1, handling: 1 };
  const neon = { topSpeed: 1.04, accel: 1.04, handling: 1.02 };
  const n = rivalStats(plain, neon, neon, 'normal');
  assert.ok(Math.abs(n.topSpeed - 1.04) < 1e-9 && Math.abs(n.accel - 1.04) < 1e-9, 'Normal: the Neon Tuk’s edge, all of it');
  const e = rivalStats(plain, neon, neon, 'easy');
  assert.ok(e.topSpeed > 1 && e.topSpeed < n.topSpeed, 'Easy: half of it');
  // (fully tuned, on any difficulty: the upgrades are all the player's own)
  const upgraded = { topSpeed: 1.15, accel: 1.19, handling: 1.14 };
  for (const diff of ['easy', 'normal', 'hard']) assert.deepEqual(rivalStats(plain, neon, upgraded, diff), rivalStats(plain, neon, neon, diff), `${diff}: upgrades count in full`);
  assert.deepEqual(rivalStats(plain, plain, plain, 'hard'), plain, 'the plain auto: rivals as they were');
});

test('off nitro a rival is never quicker than the player’s own auto, catch-up, hunt and slipstream and all; on nitro it is; never the player, nor Dr. D (a player’s email, 15 Dec: a tuned Raja Red couldn’t catch a rival in the first auto)', async () => {
  const { PHYS } = await import('./Vehicle.js');
  const raja = LIVERIES.find((l) => l.id === 'raja');
  const classic = LIVERIES.find((l) => l.id === 'classic');
  // a Hard rival in a fully tuned Raja Red (21% quicker than the first auto), 200 m behind a player
  // in the first auto and tucked into a slipstream: every boost it has, all at once
  const v = auto(raja, 40, 0);
  v.isPlayer = false;
  v.stats = { ...raja.maxStats };
  const ai = rival(v, 'hard', 7);
  const p = auto(classic, 40, 3, { player: true });
  const cap = PHYS.topSpeed * classic.stats.topSpeed;
  let most = 0;
  for (let i = 0; i < 60 * 30; i++) {
    p.progress = v.progress + 200;
    v.nitro = 0;
    v.draft = 1;
    ai.update(1 / 60, [v], p);
    v.step(1 / 120);
    v.step(1 / 120);
    most = Math.max(most, v.speed);
  }
  assert.equal(v.topCap, cap, 'held to the player’s own top speed');
  assert.ok(ai.rubber > 0.15, `with the full catch-up on (${ai.rubber.toFixed(2)})`);
  assert.ok(most <= cap + 0.25, `never past it off nitro (${(most * 3.6).toFixed(0)} vs ${(cap * 3.6).toFixed(0)} km/h)`);
  assert.ok(most > cap * 0.97, `and it gets there: the cap holds it, not its own pace (${(most * 3.6).toFixed(0)} km/h)`);
  // on nitro: as quick as its nitro takes it
  let boosted = 0;
  for (let i = 0; i < 60 * 4; i++) {
    p.progress = v.progress + 200;
    v.nitro = 1;
    ai.update(1 / 60, [v], p);
    v.controls.nitro = true;
    v.step(1 / 120);
    v.step(1 / 120);
    boosted = Math.max(boosted, v.speed);
  }
  assert.ok(boosted > cap * 1.2, `on nitro, past it (${(boosted * 3.6).toFixed(0)} km/h)`);
  // the player's own auto is never held (one that raced as a rival before keeps no cap), nor the autopilot driving it
  const me = auto(raja, 300, 0, { player: true });
  me.stats = { ...raja.maxStats };
  me.topCap = 10;
  const fr = track.frameAt(300);
  me.vx = fr.tx * 30;
  me.vz = fr.tz * 30;
  me.controls.throttle = 1;
  for (let i = 0; i < 60; i++) me.step(1 / 120);
  assert.ok(me.speed > 25, `the player’s auto keeps its pace (${me.speed.toFixed(1)} m/s)`);
  const pilot = new AIDriver(me, track, data, mulberry32(2), 'hard');
  pilot.update(1 / 60, [me], me);
  assert.equal(me.topCap, 0, 'its autopilot clears any it had');
  // Dr. D: a touch quicker than the player on purpose (Boss.js), never held
  const d = auto(raja, 60, 0);
  d.isPlayer = false;
  d.boss = { clearLine: () => null }; // (Boss.js: nothing of his on the road)
  const dd = rival(d, 'hard', 3);
  dd.update(1 / 60, [d], p);
  assert.equal(d.topCap, 0, 'Dr. D isn’t held');
});

test('the slipstream (the user’s pick, 6 Dec): tucked in behind another an auto goes quicker; alongside, or too far back, nothing', async () => {
  const { computeDrafts, DRAFT } = await import('./Vehicle.js');
  const run = (lead, back, lat, secs = 6) => {
    const a = auto(LIVERIES[0], lead, 0);
    const b = auto(LIVERIES[0], lead - back, lat);
    for (const x of [a, b]) {
      x.vx = Math.sin(x.heading) * 25;
      x.vz = Math.cos(x.heading) * 25;
      x.controls.throttle = 1;
    }
    let most = 0;
    for (let i = 0; i < secs * 120; i++) {
      a.step(1 / 120);
      b.step(1 / 120);
      computeDrafts([a, b], 1 / 120);
      most = Math.max(most, b.draft);
    }
    return { a, b, most };
  };
  const tucked = run(1500, 10, 0, 1.5);
  assert.ok(tucked.most > 0.4, `10 m behind, in its wake: in the slipstream (${tucked.most.toFixed(2)})`);
  assert.ok(!(tucked.a.draft > 0), 'the one in front: nothing');
  assert.ok(run(1500, 10, 3.5, 1.5).most < 0.01, 'a lane over: nothing');
  assert.ok(run(1500, DRAFT.reach + 6, 0, 1.5).most < 0.01, 'too far back: nothing');
  // on a long straight, the one behind closes on the one in front: the slingshot
  const s = run(1450, 12, 0, 8);
  const gap = s.a.progress - s.b.progress;
  assert.ok(gap < 12, `closed up from 12 m to ${gap.toFixed(1)} m`);
});

test('with the player well back, rivals in front make mistakes now and then and pick fights: most on Easy, fewest on Hard, none with the player close', async () => {
  const { SLIPS } = await import('./AIDriver.js');
  const count = (diff, back) => {
    let n = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const v = auto(LIVERIES[1], 1500, 0);
      v.isPlayer = false;
      v.vx = Math.sin(v.heading) * 25;
      v.vz = Math.cos(v.heading) * 25;
      const ai = rival(v, diff, seed);
      ai.vsPlayer = 1;
      ai.playerBack = back;
      for (let i = 0; i < 60 * 20; i++) {
        ai._slips(1 / 60, v.proj.s, 25, [v]);
        if (ai.slip && ai.slip.t === undefined) break;
        if (ai.slip?.t > 0 && !ai._counted) {
          n++;
          ai._counted = true;
        }
        if (!ai.slip) ai._counted = false;
      }
    }
    return n;
  };
  const easy = count('easy', 200);
  const hard = count('hard', 200);
  assert.ok(easy > hard, `Easy ${easy} mistakes against Hard ${hard} (12 rivals, 20 s each)`);
  assert.ok(easy >= 5, 'Easy: a fair few');
  assert.equal(count('normal', SLIPS.normal.from * 0.5), 0, 'the player close: none');
});
