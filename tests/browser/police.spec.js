import { test, expect, boot, capture, expectInViewport } from './helpers.js';

/** Start a real race through the UI; from then on the test steps the game itself. */
async function raceOn(page, query = '') {
  await boot(page, query);
  await page.evaluate(() => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    g.profile.add(2000);
  });
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'countdown');
  await page.evaluate(() => {
    const g = window.__game;
    window.__step = (secs) => {
      for (let t = 0; t < secs && g.state !== 'results'; t += 1 / 60) g.update(1 / 60);
    };
    while (g.state !== 'race') g.update(1 / 60);
    g.debugAutopilot('normal');
    window.__step(3);
  });
}

test('a chase: the siren pill, the police on the road and the minimap, then a getaway that pays', async ({ page }, info) => {
  await raceOn(page);
  await expect(page.locator('#police')).toBeHidden();
  const started = await page.evaluate(() => {
    const g = window.__game;
    g.police.redLight();
    window.__step(0.5);
    return {
      active: g.police.active, chase: document.body.classList.contains('chase'), units: g.police.units.length,
      mapped: g.police.units.every((u) => u.siren && u.model.root.visible), toast: document.getElementById('toast').textContent,
    };
  });
  expect(started).toMatchObject({ active: true, chase: true, mapped: true, toast: 'RED LIGHT JUMPED!' });
  expect(started.units).toBeGreaterThan(0);
  await expect(page.locator('#police')).toBeVisible();
  await expect(page.locator('#polWord')).toHaveText('POLICE');
  await expect(page.locator('#polState')).toHaveText('PURSUIT');
  await expectInViewport(page, '#police');
  await capture(page, info, 'pursuit');

  // out of sight: far ahead of every unit, the bar fills, and they give up
  const away = await page.evaluate(() => {
    const g = window.__game;
    const po = g.police;
    po.alert = 0;
    po.sightT = 0;
    g.player.place(g.track.wrapS(g.player.proj.s + 500), 0);
    window.__step(1.5);
    const mid = { state: document.getElementById('polState').textContent, fill: parseFloat(document.getElementById('polFill').style.width), time: document.getElementById('polTime').textContent };
    const before = g.rewards.total;
    const said = [];
    const toast = g.hud.toast.bind(g.hud);
    g.hud.toast = (text, cls) => (said.push(text), toast(text, cls));
    for (let t = 0; t < 15 && po.active; t += 0.1) {
      po.alert = 0;
      window.__step(0.1);
    }
    return { mid, active: po.active, heat: po.heat, paid: g.rewards.total - before, counts: g.rewards.counts.escape, said, pop: document.getElementById('countdown').textContent };
  });
  expect(away.mid.state).toBe('EVADING');
  expect(away.mid.fill).toBeGreaterThan(0);
  expect(away.mid.time).toMatch(/^\d\.\d$/);
  expect(away).toMatchObject({ active: false, heat: 0, counts: 1 });
  // (a call-out the size of the others, never the big word in the middle over the road)
  // (said once, with what it paid: ESCAPED! +300; no GOT AWAY! after it, Police._escaped)
  expect(away.said.filter((t) => /ESCAPED|GOT AWAY/.test(t))).toEqual([`ESCAPED! +${away.paid.toLocaleString('en-IN')}`]);
  expect(away.pop).not.toBe('ESCAPED!');
  expect(away.paid).toBeGreaterThanOrEqual(300);
  await expect(page.locator('#police')).toBeHidden();
  expect(await page.evaluate(() => document.body.classList.contains('chase'))).toBe(false);
});

test("a roadblock: its officers lob grenades at the player coming up to it and getting away past it, and nobody else is hurt", async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'the same police on every browser');
  await raceOn(page);
  const r = await page.evaluate(() => {
    const g = window.__game;
    const po = g.police;
    // a chase at the heat roadblocks go up at on Normal, and one ahead at once
    po._offence(3.2, 'RED LIGHT JUMPED!', true);
    po.roadblockT = 0;
    for (let k = 0; k < 200 && !po.roadblock; k++) window.__step(0.1);
    const rb = po.roadblock;
    if (!rb) return { roadblock: false };
    const S = rb.s;
    const thrown = { before: 0, after: 0, notForPlayer: 0 };
    const lob = g.combat._lob.bind(g.combat);
    g.combat._lob = (...args) => {
      const n = g.combat.projectiles.length;
      lob(...args);
      if (g.combat.projectiles.length === n) return;
      thrown[g.track.deltaS(S, g.player.proj.s) > 0 ? 'after' : 'before']++;
      if (g.combat.projectiles.at(-1).only !== g.player) thrown.notForPlayer++;
    };
    const hurt = { player: 0, others: 0 };
    const hit = g.combat._hit.bind(g.combat);
    g.combat._hit = (o, amount, shooter, weapon, ...rest) => {
      if (shooter?.police && weapon === 'grenade') hurt[o === g.player ? 'player' : 'others']++;
      hit(o, amount, shooter, weapon, ...rest);
    };
    let threw = 0;
    // through it and away (the test keeps the arrest off: this is about the grenades)
    for (let k = 0; k < 600 && g.state === 'race'; k++) {
      po.bust = 0;
      window.__step(0.05);
      threw = Math.max(threw, rb.units.filter((u) => u.model.gunner.throwT >= 0).length);
      if (g.track.deltaS(S, g.player.proj.s) > 70) break;
    }
    window.__step(2.5); // (the last ones come down)
    return { roadblock: true, jeeps: rb.units.length, thrown, hurt, threw, told: rb.told === true, state: g.state };
  });
  expect(r.roadblock).toBe(true);
  expect(r.thrown.before, 'as the player came up').toBeGreaterThanOrEqual(1);
  expect(r.thrown.after, 'and after it as it got away').toBeGreaterThanOrEqual(1);
  expect(r.thrown.notForPlayer).toBe(0);
  expect(r.threw, 'an officer out of his window, throwing').toBeGreaterThanOrEqual(1);
  expect(r.hurt.others, 'a grenade for the player hurts nobody else').toBe(0);
  expect(r.told, 'GRENADES! said').toBe(true);
  await capture(page, info, 'roadblock-grenades');
});

test('caught: stopped with police on you for 3 seconds ends the race, last, with a fine', async ({ page }, info) => {
  await raceOn(page);
  const out = await page.evaluate(() => {
    const g = window.__game;
    const po = g.police;
    const p = g.player;
    const before = g.profile.points;
    po.redLight();
    window.__step(0.2);
    g.autopilot = null;
    // (well clear of the pack, which would bump a stopped auto along as it came past)
    p.place(g.track.wrapS(p.proj.s + 160), p.proj.d);
    po._place('jeep', p.proj.s - 4.5, p.proj.d, 0);
    const hold = (secs) => {
      for (let t = 0; t < secs && g.state === 'race'; t += 0.1) {
        p.vx = p.vz = 0;
        window.__step(0.1);
      }
    };
    hold(1);
    const mid = { state: document.getElementById('polState').textContent, busting: document.body.classList.contains('busting') };
    hold(6);
    const caught = { state: g.state, pop: document.getElementById('countdown').textContent, over: document.getElementById('hud').classList.contains('over') };
    window.__step(4);
    const rows = [...document.querySelectorAll('#resultsTable tr:not(.head):not(.gap)')];
    return {
      mid, caught, state: g.state, fined: before - g.profile.points, fine: g.race.busted.fine,
      last: rows.at(-1)?.textContent, racers: rows.length, title: document.getElementById('resultTitle').textContent,
    };
  });
  expect(out.mid).toEqual({ state: 'BUSTED', busting: true });
  expect(out.caught).toEqual({ state: 'busted', pop: 'BUSTED!', over: true });
  expect(out.state).toBe('results');
  expect(out.fined).toBe(out.fine);
  expect(out.fine).toBeGreaterThan(0);
  expect(out.title).toBe('BUSTED!');
  expect(out.last).toContain('You');
  expect(out.last).toContain('BUSTED');
  await expect(page.locator('#results')).toBeVisible();
  await expect(page.locator('#resultSub')).toContainText('Caught by the police');
  await expect(page.locator('#rwList .fine')).toContainText('Police fine');
  await expect.poll(async () => page.locator('#rwTotal').textContent()).toContain('−');
  if (await page.locator('#upPopLater').isVisible()) await page.locator('#upPopLater').click();
  await capture(page, info, 'busted-results');
  // busted: no moving on, only this race again (the same track, the cup where it was), and it starts clean
  const before = await page.evaluate(() => ({ track: window.__game.trackIdx, race: window.__game.cup.race, again: document.getElementById('againBtn').textContent }));
  expect(before.again).toContain('RETRY RACE');
  await page.locator('#againBtn').click();
  await page.waitForFunction(() => window.__game.state === 'countdown');
  const clean = await page.evaluate(() => {
    const g = window.__game;
    return { heat: g.police.heat, units: g.police.units.length, caught: g.police.caught, over: document.getElementById('hud').classList.contains('over'), results: document.getElementById('results').classList.contains('hidden') };
  });
  expect(clean).toEqual({ heat: 0, units: 0, caught: false, over: false, results: true });
  expect(await page.evaluate(() => ({ track: window.__game.trackIdx, race: window.__game.cup.race }))).toEqual({ track: before.track, race: before.race });
  await expect(page.locator('#police')).toBeHidden();
});

test('caught in the last race of a cup: the cup is not over, the race has to be finished first', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'results logic; the layout is covered above');
  await raceOn(page);
  const out = await page.evaluate(() => {
    const g = window.__game;
    const po = g.police;
    const cup = g.cup;
    cup.race = cup.length - 1; // (this race is the last of them)
    for (const name of cup.names) cup.points.set(name, 3);
    cup.points.set('You', 30);
    const before = g.profile.points;
    const races = g.profile.cups;
    po.redLight();
    window.__step(0.2);
    g.autopilot = null;
    g.player.place(g.track.wrapS(g.player.proj.s + 160), g.player.proj.d);
    po._place('jeep', g.player.proj.s - 4.5, g.player.proj.d, 0);
    for (let t = 0; t < 8 && g.state === 'race'; t += 0.1) {
      g.player.vx = g.player.vz = 0;
      window.__step(0.1);
    }
    window.__step(4);
    return { state: g.state, cups: g.profile.cups - races, title: document.getElementById('resultTitle').textContent, sub: document.getElementById('resultSub').textContent, again: document.getElementById('againBtn').textContent, gained: g.profile.points - before, fine: g.race.busted.taken, lines: [...document.querySelectorAll('#rwList li')].map((l) => l.textContent) };
  });
  // caught in the last race: the cup isn't over until it has been finished
  expect(out).toMatchObject({ state: 'results', cups: 0, title: 'BUSTED!' });
  expect(out.again).toContain('RETRY RACE');
  expect(out.sub).toContain('finish this race');
  expect(out.lines.some((l) => l.includes('Cup bonus'))).toBe(false);
  expect(out.lines.some((l) => l.includes('Police fine'))).toBe(true);
});

test('a race with the police on still reaches the results, however it ends', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'complete scene gameplay');
  test.setTimeout(400_000);
  await boot(page);
  await page.evaluate(async () => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    g.profile.add(12000);
    g.profile.unlockCity('delhi');
    g.params.set('track', 'cp');
    g.settings.city = 'delhi';
    g.settings.laps = 1;
    await g.loadTrack(4);
    await g.enterMenu();
  });
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'countdown');
  const report = await page.evaluate(() => {
    const g = window.__game;
    g.debugAutopilot('normal');
    let frames = 0;
    let maxUnits = 0;
    let started = false;
    while (g.state !== 'results' && frames < 360 * 60) {
      g.update(1 / 60);
      frames++;
      if (g.state === 'race' && !started && g.race.time > 5) {
        started = true;
        g.police.redLight(); // (one chase at least, whatever the signals do)
      }
      maxUnits = Math.max(maxUnits, g.police.units.length);
    }
    return {
      state: g.state, maxUnits, started,
      finite: [...g.vehicles, ...g.police.pool].every((v) => Number.isFinite(v.pos.x + v.pos.y + v.pos.z + v.speed)),
    };
  });
  expect(report).toMatchObject({ state: 'results', started: true, finite: true });
  expect(report.maxUnits).toBeGreaterThan(0);
  await expect(page.locator('#results')).toBeVisible();
});

test('nothing on the road vanishes: a jeep coming up from behind and past, nor the auto in the slow-motion takedown', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'game logic');
  await raceOn(page, 'track=nh48');
  const out = await page.evaluate(() => {
    const g = window.__game;
    const p = g.player;
    const po = g.police;
    // a jeep from 25 m back, right in our wheel tracks, closing fast
    po.redLight();
    const u = po._place('jeep', p.proj.s - 25, p.proj.d, Math.max(0, p.speed) + 10);
    u.mode = 'pursue';
    po.drivers.get(u).role = 'ram';
    let frames = 0;
    let hidden = 0;
    let closest = 99;
    for (let t = 0; t < 7; t += 1 / 60) {
      g.update(1 / 60);
      frames++;
      if (u.inUse && !u.model.root.visible) hidden++;
      closest = Math.min(closest, u.pos.distanceTo(g.camera.position));
    }
    for (const x of [...po.units]) po._release(x);
    po.active = false;
    // the first takedown of the race, through its whole cut scene
    const v = g.vehicles.find((x) => x !== p);
    v.place(p.proj.s + 5, p.proj.d);
    v.vx = p.vx * 0.5;
    v.vz = p.vz * 0.5;
    g.crashes.takedown(v, p, 16);
    const cine = !!g.crashes.cine;
    let cineFrames = 0;
    let gone = 0;
    while (g.crashes.cine && cineFrames < 900) {
      g.update(1 / 60);
      cineFrames++;
      if (!v.model.root.visible) gone++;
    }
    return { frames, hidden, closest, cine, cineFrames, gone };
  });
  expect(out.closest).toBeLessThan(5);
  expect(out.hidden).toBe(0);
  expect(out.cine).toBe(true);
  expect(out.cineFrames).toBeGreaterThan(100);
  expect(out.gone).toBe(0);
});

test('looking back: B held flips the view behind the auto, let go it flips back; no button on the screen', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'a keyboard control');
  await raceOn(page);
  // (no button for it on a laptop: phones and tablets have REAR since 28 Nov, game.spec.js)
  await expect(page.locator('#rearBtn')).toBeHidden();
  const look = () => page.evaluate(() => {
    const g = window.__game;
    window.__step(0.1);
    const dx = g.camera.position.x - g.player.pos.x;
    const dz = g.camera.position.z - g.player.pos.z;
    return { back: g.chase.lookBack, front: dx * Math.sin(g.player.heading) + dz * Math.cos(g.player.heading) };
  });
  expect((await look()).front).toBeLessThan(0);
  await page.keyboard.down('b');
  const held = await look();
  expect(held.back).toBe(true);
  expect(held.front).toBeGreaterThan(0);
  await page.keyboard.up('b');
  const after = await look();
  expect(after.back).toBe(false);
  expect(after.front).toBeLessThan(0);
});

test('a two-way road: over the median to the far side and back, but never off the road', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'game logic');
  await raceOn(page, 'track=cyber&police=off');
  const out = await page.evaluate(() => {
    const g = window.__game;
    const p = g.player;
    const tr = g.track;
    g.autopilot = null;
    for (const v of g.vehicles) if (v !== p) v.absent = true;
    const run = tr.twoWay.slice().sort((a, b) => b.n - a.n)[0];
    const hw = tr.halfWidth;
    // (a stretch with no tree or lamp on the median: those are solid)
    let start = 0;
    for (let off = 80; off < run.n - 120 && !start; off += 10) {
      const s = (run.i0 + off) * tr.ds;
      let clear = true;
      for (let ds = -2; ds <= 16 && clear; ds += 3) {
        const f = tr.frameAt(s + ds, {});
        const d = hw + 2;
        if (g.world.solids.matNear(f.x + f.rx * d, f.z + f.rz * d, 2.4)) clear = false;
      }
      if (clear) start = s;
    }
    const go = (d, steer, secs) => {
      p.place(start, d);
      const f = tr.frameAt(start, {});
      p.vx = f.tx * 15;
      p.vz = f.tz * 15;
      g.input.keys.add('up');
      g.input.keys.delete('left');
      g.input.keys.delete('right');
      if (steer) g.input.keys.add(steer);
      let most = d;
      for (let t = 0; t < secs; t += 1 / 60) {
        g.update(1 / 60);
        most = steer === 'left' ? Math.min(most, p.proj.d) : Math.max(most, p.proj.d);
      }
      g.input.keys.clear();
      return most;
    };
    const crossed = go(hw - 1, 'right', 1.1);
    const crossedGround = p.ground;
    const back = (() => {
      p.place(start, hw + 6);
      const f = tr.frameAt(start, {});
      p.vx = f.tx * 15;
      p.vz = f.tz * 15;
      g.input.keys.add('up');
      g.input.keys.add('left');
      let least = hw + 6;
      for (let t = 0; t < 2.6; t += 1 / 60) {
        g.update(1 / 60);
        least = Math.min(least, p.proj.d);
      }
      g.input.keys.clear();
      return least;
    })();
    // the left edge is a wall, however hard it is driven at
    const left = go(-hw + 2, 'left', 1.6);
    return { hw, start, crossed, crossedGround, back, left, wallR: tr.wallR[tr.indexAt(start)] };
  });
  expect(out.start).toBeGreaterThan(0);
  expect(out.crossed).toBeGreaterThan(out.hw + 3);
  expect(out.back).toBeLessThan(out.hw);
  expect(out.left).toBeGreaterThanOrEqual(-out.hw - 0.2);
  expect(out.wallR).toBeGreaterThan(out.hw * 3);
});

/** A jeep behind the player and the player down to its last: the next round in wrecks it (or, failing that, this one). */
function wreckUnderFire(page) {
  return page.evaluate(() => {
    const g = window.__game;
    const p = g.player;
    const po = g.police;
    g.rawDt = g.frameTime = 1 / 60; // (the game stepped by hand: a smooth one)
    po.redLight();
    const u = po._place('jeep', p.proj.s - 20, p.proj.d, Math.max(0, p.speed) + 3);
    u.mode = 'pursue';
    window.__step(1.5);
    p.hp = 1;
    for (let n = 0; g.state === 'race' && n < 600; n++) g.update(1 / 60);
    if (g.state === 'race') g.combat._hit(p, 99, u, 'police', p.pos.clone().setY(p.pos.y + 1), u.pos.clone());
    return { state: g.state, cine: document.body.classList.contains('cine'), bars: !document.getElementById('cine').classList.contains('hidden'), k: g.crashes.timeScale, banner: document.getElementById('countdown').textContent };
  });
}

test('wrecked under police fire: one unbroken slow-motion shot of the auto going up and coming down, then WRECKED! and the results', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium' && info.project.name !== 'phone', 'game logic, and the phone for the words');
  await raceOn(page, 'weather=rain');
  const start = await wreckUnderFire(page);
  expect(start.state).toBe('wrecked');
  expect(start.cine).toBe(true);
  expect(start.bars).toBe(true);
  expect(start.k).toBeLessThan(0.05);
  expect(start.banner).not.toBe('WRECKED!'); // (the shot has its own, at the end of it)
  // the shot, frame by frame, to its WRECKED!
  const run = () => page.evaluate(() => {
    const g = window.__game;
    const p = g.player;
    const cam = g.crashes.wreckCine.s.pos; // (the camera's path, under the shake of the blast and the landing)
    const s = (window.__shot ||= { frames: 0, jump: 0, lift: 0, slowest: 1, hidden: 0, tracers: 0, drops: 1, last: cam.clone() });
    const word = document.getElementById('cineWord');
    while (g.state === 'wrecked' && s.frames < 60 * 14) {
      g.update(1 / 60);
      s.frames++;
      s.jump = Math.max(s.jump, cam.distanceTo(s.last));
      s.last.copy(cam);
      const c = p.crash;
      s.lift = Math.max(s.lift, c.pos.y - c.groundY(c.pos.x, c.pos.z));
      s.slowest = Math.min(s.slowest, g.crashes.timeScale);
      if (!p.model.root.visible) s.hidden++;
      s.tracers = Math.max(s.tracers, g.combat.fx.tracers.length);
      s.drops = Math.min(s.drops, g.world.rainFx.streakU.uLen.value / 0.75);
      if (word.classList.contains('wreck') && !s.word) {
        s.word = word.textContent;
        break; // (a look at it on this screen)
      }
    }
    return { ...s, last: null, state: g.state };
  });
  const mid = await run();
  expect(mid.word).toBe('WRECKED!');
  await page.evaluate(() => window.__game._qaDraw?.(window.__game.scene, window.__game.camera, 1 / 60));
  await page.waitForTimeout(300); // (its pop)
  await expectInViewport(page, '#cineWord');
  await capture(page, info, 'wrecked-shot');
  const out = await run();
  expect(out.lift, 'thrown up into the air').toBeGreaterThan(2.4);
  expect(out.slowest).toBeLessThan(0.05);
  expect(out.frames / 60, 'seconds of it').toBeGreaterThan(7);
  expect(out.frames / 60).toBeLessThan(11.5);
  expect(out.jump * 60, 'm/s at the fastest: never a cut').toBeLessThan(20);
  expect(out.hidden, 'the auto always in the picture').toBe(0);
  expect(out.tracers, 'rounds still flying into it').toBeGreaterThan(0);
  expect(out.drops, 'the rain as drops, not streaks').toBeLessThan(0.4);
  expect(out.state).toBe('results');
  const end = await page.evaluate(() => ({ k: window.__game.crashes.timeScale, cine: document.body.classList.contains('cine'), bars: !document.getElementById('cine').classList.contains('hidden'), rain: window.__game.world.rainFx.streakU.uLen.value }));
  expect(end).toEqual({ k: 1, cine: false, bars: false, rain: 0.75 });
  await expect(page.locator('#resultTitle')).toHaveText('WRECKED!');
  await expect(page.locator('#resultSub')).toContainText('Shot to pieces'); // (by the police, or a rival's round got there first)
});

test('a tap skips the wreck’s shot: the results at once, time back to normal, the camera still on the wreck behind them', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'game logic');
  await raceOn(page);
  expect((await wreckUnderFire(page)).cine).toBe(true);
  await page.evaluate(() => {
    for (let i = 0; i < 90; i++) window.__game.update(1 / 60);
  });
  await page.mouse.click(720, 450);
  await expect(page.locator('#results')).toBeVisible();
  const out = await page.evaluate(() => {
    const g = window.__game;
    const cam = g.crashes.wreckCine.s.pos;
    const last = cam.clone();
    let jump = 0;
    let onIt = 0;
    for (let i = 0; i < 90; i++) {
      g.update(1 / 60);
      jump = Math.max(jump, cam.distanceTo(last));
      last.copy(cam);
      onIt = Math.max(onIt, cam.distanceTo(g.player.crash.renderPos));
    }
    return { state: g.state, k: g.crashes.timeScale, cine: document.body.classList.contains('cine'), over: g.crashes.wreckCine.s?.over, jump, onIt };
  });
  expect(out.state).toBe('results');
  expect(out.k).toBe(1);
  expect(out.cine).toBe(false);
  expect(out.over).toBe(true);
  // (time back to normal: the wreck, still flying, goes on at its speed, and the camera with it, no cut)
  expect(out.jump * 60, 'm/s at the fastest').toBeLessThan(30);
  expect(out.onIt, 'still on the wreck').toBeLessThan(14);
  if (await page.locator('#upPopLater').isVisible()) await page.locator('#upPopLater').click();
  await page.locator('#againBtn').click();
  await page.waitForFunction(() => window.__game.state === 'countdown');
  expect(await page.evaluate(() => window.__game.crashes.wreckCine.s)).toBe(null);
});

/** A rival put 22 m up the road in the player's lane, at one hit from wrecked, and a round from the player's gun into it. */
function shootRivalDown(page) {
  return page.evaluate(() => {
    const g = window.__game;
    const p = g.player;
    g.rawDt = g.frameTime = 1 / 60; // (the game stepped by hand: a smooth one)
    const r = g.vehicles.find((v) => v !== p && !v.crash && !v.wrecked);
    r.place(p.proj.s + 22, p.proj.d);
    r.vx = p.vx;
    r.vz = p.vz;
    r.snapRender();
    r.hp = 1;
    const said = (window.__said ||= []);
    if (!g.hud.__spied) {
      const toast = g.hud.toast.bind(g.hud);
      g.hud.toast = (text, cls) => (said.push(text), toast(text, cls));
      g.hud.__spied = true;
    }
    // (the autopilot drives the player's auto, and never fires: this round is the player's)
    for (let k = 0; k < 50 && !g.combat.fx.tracers.some((t) => t.target === r); k++) {
      g.combat._round(p, g.combat.muzzle(p, k % 2, p.pos.clone()), r, { weapon: 'mg', damage: 50, acc: 1, range: 70 });
    }
    const cine = g.crashes.wreckCine;
    // (the round that will finish it: slow motion from the trigger, riding in behind it)
    const fired = { stage: cine.s?.stage || null, k: g.crashes.timeScale };
    for (let n = 0; n < 60 * 4 && !r.crash; n++) g.update(1 / 60);
    return { name: r.name, fired, crashed: !!r.crash, shot: cine.active, kind: cine.s?.kind, pilot: !!g.crashes.pilot, bars: !document.getElementById('cine').classList.contains('hidden') };
  });
}

test('the first rival shot to pieces: slow motion from the round that does it, the camera riding in behind it, down under the wreck, and back into the player’s view; the next one, none', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium' && info.project.name !== 'phone', 'game logic, and the phone for the words');
  await raceOn(page, 'police=off');
  const first = await shootRivalDown(page);
  expect(first.fired.stage, 'slow motion from the round that does it, the camera riding in behind it').toBe('follow');
  expect(first.fired.k).toBeLessThan(0.02);
  expect(first.crashed).toBe(true);
  expect(first).toMatchObject({ shot: true, kind: 'rival', pilot: true, bars: true });
  const run = () => page.evaluate(() => {
    const g = window.__game;
    const cine = g.crashes.wreckCine;
    const s0 = cine.s;
    const wreck = s0.v;
    const pos = [];
    const r = (window.__rs ||= { frames: 0, low: 99, nearest: 99, slowest: 1 });
    const word = document.getElementById('cineWord');
    while (cine.active && r.frames < 60 * 12) {
      g.update(1 / 60);
      r.frames++;
      const cam = g.camera.position;
      // (the camera's path under the shake of the blast and the smash)
      pos.push((cine.s ? cine.s.pos : cam).clone());
      r.slowest = Math.min(r.slowest, g.crashes.timeScale);
      const c = wreck.crash;
      if (c) r.low = Math.min(r.low, cam.y - c.groundY(cam.x, cam.z));
      if (c && cine.s && !cine.s.out) r.nearest = Math.min(r.nearest, cam.distanceTo(c.renderPos));
      if (word.classList.contains('named') && !r.word) {
        r.word = word.textContent;
        break; // (a look at it on this screen)
      }
    }
    // and on, after it: the race's own camera
    for (let i = 0; i < 20 && !cine.active; i++) {
      g.update(1 / 60);
      pos.push(g.camera.position.clone());
    }
    r.jolt = Math.max(r.jolt || 0, ...pos.slice(2).map((p, i) => p.clone().sub(pos[i + 1]).sub(pos[i + 1].clone().sub(pos[i])).length()));
    return { ...r, on: cine.active, state: g.state };
  });
  const mid = await run();
  expect(mid.word).toBe(`${first.name.toUpperCase()} WRECKED!`);
  await page.evaluate(() => window.__game._qaDraw?.(window.__game.scene, window.__game.camera, 1 / 60));
  await page.waitForTimeout(250); // (its pop)
  await expectInViewport(page, '#cineWord');
  await capture(page, info, 'rival-shot');
  const out = await run();
  expect(out.on).toBe(false);
  expect(out.slowest).toBeLessThan(0.05);
  expect(out.frames / 60, 'seconds of it').toBeGreaterThan(4);
  expect(out.frames / 60).toBeLessThan(9);
  expect(out.low, 'down on the road under it').toBeLessThan(0.5);
  expect(out.nearest, 'in close to the wreck, never into it').toBeGreaterThan(2.3);
  expect(out.nearest).toBeLessThan(7);
  expect(out.jolt, 'm a frame: one smooth move, into the player’s own view without a cut').toBeLessThan(0.25);
  const after = await page.evaluate(() => {
    const g = window.__game;
    return { state: g.state, k: g.crashes.timeScale, pilot: !!g.crashes.pilot, cine: document.body.classList.contains('cine'), bars: !document.getElementById('cine').classList.contains('hidden'), ring: g.speedRing.mesh.visible, said: window.__said.slice() };
  });
  expect(after).toMatchObject({ state: 'race', k: 1, pilot: false, cine: false, bars: false, ring: true });
  expect(after.said, 'its name was in the shot, not a toast under it').not.toContain(`${first.name.toUpperCase()} WRECKED!`);
  // the next one: just the wreck, and the toast
  const second = await shootRivalDown(page);
  expect(second.fired.stage, 'the next one: no slow motion').toBe(null);
  expect(second.crashed).toBe(true);
  expect(second.shot).toBe(false);
  expect(await page.evaluate(() => window.__said.slice())).toContain(`${second.name.toUpperCase()} WRECKED!`);
});
