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
    for (let t = 0; t < 15 && po.active; t += 0.1) {
      po.alert = 0;
      window.__step(0.1);
    }
    return { mid, active: po.active, heat: po.heat, paid: g.rewards.total - before, counts: g.rewards.counts.escape, pop: document.getElementById('countdown').textContent };
  });
  expect(away.mid.state).toBe('EVADING');
  expect(away.mid.fill).toBeGreaterThan(0);
  expect(away.mid.time).toMatch(/^\d\.\d$/);
  expect(away).toMatchObject({ active: false, heat: 0, counts: 1, pop: 'ESCAPED!' });
  expect(away.paid).toBeGreaterThanOrEqual(300);
  await expect(page.locator('#police')).toBeHidden();
  expect(await page.evaluate(() => document.body.classList.contains('chase'))).toBe(false);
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
    g.profile.add(5000);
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
  await expect(page.locator('#rearBtn')).toHaveCount(0);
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
