import { test, expect, boot } from './helpers.js';

// Play Online: a race with strangers searching for the same number of racers;
// the seats nobody takes in time go to bots that look like people (only the
// operator's /admin view says which are bots). Real browsers, the real relay.

/** The seat list as this page shows it: a name per taken seat, null per free one. */
const seats = (page) =>
  page.evaluate(() => [...document.querySelectorAll('#roomPlayers li')].map((li) => (li.classList.contains('seat-free') ? null : li.querySelector('.pl-name').textContent)));

/** Count the packed pose messages (`S`, the lean stream) this page is sent. */
const countBatches = (page) =>
  page.evaluate(() => {
    const mp = window.__game.mp;
    if (mp.__counting) return;
    mp.__counting = true;
    window.__batches = 0;
    const real = mp._message.bind(mp);
    mp._message = (data) => {
      if (typeof data === 'string' && data.startsWith('{"t":"S"')) window.__batches++;
      real(data);
    };
  });

async function search(page, name, size) {
  await page.locator('#mpBtn').click();
  await expect(page.locator('#poCard')).toBeVisible();
  await page.locator('#mpName').fill(name);
  await page.locator(`#poSize [data-v="${size}"]`).click();
  await page.locator('#poFind').click();
  await expect(page.locator('#poWait')).toBeVisible();
}

test('Play Online: one searcher watches the seats fill one by one, races a full grid driving the rest, then the next race starts by itself', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'a real browser through the real relay');
  test.setTimeout(240_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await boot(page);
  await search(page, 'Solo Racer', 4);
  // no PIN to share, no settings, nobody to press START: the seats and a clock
  await expect(page.locator('.pin-card')).toBeHidden();
  await expect(page.locator('#roomOpts')).toBeHidden();
  await expect(page.locator('#mpStart')).toBeHidden();
  await expect(page.locator('#lobbyBackWord')).toHaveText(' Cancel');
  await expect(page.locator('#poClock')).toHaveText(/^0:\d\d$/);
  expect(await seats(page)).toEqual(['Solo Racer', null, null, null]);
  // the others sit down over time, not all at once
  const seen = new Set();
  await expect
    .poll(
      async () => {
        const n = (await seats(page)).filter(Boolean).length;
        seen.add(n);
        return n;
      },
      { timeout: 45_000, intervals: [200] }
    )
    .toBe(4);
  expect(seen.size, `taken seats seen: ${[...seen]}`).toBeGreaterThanOrEqual(3);
  const names = (await seats(page)).filter(Boolean);
  expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(4);
  // nothing on the screen (or in the room the page holds) marks anyone out as a bot
  expect(await page.locator('#lobby').textContent()).not.toMatch(/\bbots?\b/i);
  expect(await page.evaluate(() => JSON.stringify(window.__game.mp.room))).not.toMatch(/bot/i);
  // strangers: quick chat, emoji and typing (through the filter), but no voice
  await expect(page.locator('#voiceCtl')).toBeHidden();
  await expect(page.locator('#chatInput')).toBeVisible();
  await page.locator('#chatInput').fill('hello racers');
  await page.locator('#chatInput').press('Enter');
  await expect(page.locator('#chatLog')).toContainText('hello racers');

  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 });
  const race = await page.evaluate(() => {
    const g = window.__game;
    return { racers: g.vehicles.length, driven: g.ai.size, tags: document.querySelectorAll('#nameTags .name-tag').length, laps: g.laps, id: g.net.id };
  });
  expect(race).toMatchObject({ racers: 4, driven: 3, tags: 3, laps: 3 });
  // no mic in Play Online: the chat button sits right beside pause, no gap where the mic was
  const gap = await page.evaluate(() => {
    const c = document.getElementById('hudChat').getBoundingClientRect();
    const p = document.getElementById('pauseBtn').getBoundingClientRect();
    return { mic: document.getElementById('hudMic').classList.contains('hidden'), gap: Math.round(p.left - c.right) };
  });
  expect(gap.mic).toBe(true);
  expect(gap.gap).toBeLessThan(20);
  // each with a character of its own (the server's pick), its auto tuned to match
  const characters = await page.evaluate(() => [...window.__game.ai.entries()].map(([v, d]) => ({ persona: v.persona, has: !!d.persona, speed: v.stats.topSpeed, stock: v.livery.stats.topSpeed })));
  expect(new Set(characters.map((c) => c.persona)).size).toBe(3);
  for (const c of characters) {
    expect(c.has).toBe(true);
    if (c.persona === 'pro') expect(c.speed).toBeGreaterThan(c.stock);
  }
  // this browser drives them, and they race (their own laps, their own line)
  const before = await page.evaluate(() => window.__game.vehicles.filter((v) => v.netBot).map((v) => v.progress));
  await page.waitForTimeout(5000);
  const after = await page.evaluate(() => window.__game.vehicles.filter((v) => v.netBot).map((v) => v.progress));
  after.forEach((p, i) => expect(p - before[i], `bot ${i} drove on`).toBeGreaterThan(40));

  // everybody over the line once the referee allows it (3 laps × 15 s at least)
  await expect.poll(() => page.evaluate(() => window.__game.race.time), { timeout: 60_000 }).toBeGreaterThan(47);
  await page.evaluate(() => {
    const g = window.__game;
    const end = g.laps * g.track.length + 1;
    for (const v of g.vehicles) v.progress = Math.max(v.progress, end - (v === g.player ? 0 : 0.5));
  });
  await expect(page.locator('#results')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => window.__game.net?.results?.final === true), { timeout: 20_000 }).toBe(true);
  await expect(page.locator('#mpRoomBtn')).toHaveText('NEXT RACE');
  const rows = await page.evaluate(() => window.__game.net.results.rows.map((r) => r.status));
  expect(rows).toEqual(['finished', 'finished', 'finished', 'finished']);
  // back to the seats: the room stays together, and the next race starts by itself
  await page.locator('#mpRoomBtn').click();
  await expect(page.locator('#poWaitLabel')).toHaveText(/NEXT RACE|GET READY/);
  await expect(page.locator('#lobbyBackWord')).toHaveText(' Leave');
  await page.waitForFunction((id) => window.__game.net && window.__game.net.id !== id && ['countdown', 'race'].includes(window.__game.state), race.id, { timeout: 60_000 });
  expect(await page.evaluate(() => window.__game.vehicles.length)).toBe(4);
  // done with Play Online: quitting from the race goes to the Multiplayer screen, out of the room
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 30_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('#mpRetireBtn')).toHaveText('Quit to Multiplayer');
  await page.locator('#mpRetireBtn').click();
  await expect(page.locator('#lobbyEntry')).toBeVisible();
  await expect(page.locator('#poCard')).toBeVisible();
  await expect(page.locator('#friendsCard')).toBeVisible();
  expect(await page.evaluate(() => window.__game.mp.room)).toBe(null);
  expect(errors).toEqual([]);
});

test('Play Online: a ramming bot takes the player down, the police come after it, and caught it is back on the start line', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'a real browser through the real relay');
  test.setTimeout(150_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await boot(page);
  await search(page, 'Rammed', 4);
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 70_000 });
  await expect.poll(() => page.evaluate(() => window.__game.race.time), { timeout: 20_000 }).toBeGreaterThan(7);
  // a bot lined up behind the player on a straight, coming much faster, on a run at it
  const pid = await page.evaluate(() => {
    const g = window.__game;
    const tr = g.track;
    let s = 300;
    for (let k = 0; k < 400; k++, s = (s + 23) % tr.length) if (Math.abs(tr.curv[tr.indexAt(s)]) < 0.002 && Math.abs(tr.curv[tr.indexAt(s + 40)]) < 0.002) break;
    const [bot, drv] = [...g.ai.entries()][0];
    const p = g.player;
    const go = (v, at, speed) => {
      v.place(at, 0);
      const f = tr.frameAt(at, {});
      v.vx = f.tx * speed;
      v.vz = f.tz * speed;
      v.speed = speed;
      v.snapRender?.();
    };
    go(p, s, 22);
    go(bot, s - 7.5, 34);
    drv.ramT = 3;
    drv.ramWho = p;
    return g.crashes._pidOf(bot);
  });
  await expect.poll(() => page.evaluate(() => !!window.__game.player.crash), { timeout: 4000 }).toBe(true);
  // it's in trouble for it: a case of its own, units out after it
  const chase = () => page.evaluate((id) => {
    const g = window.__game;
    const bot = g.net.byPid.get(id);
    const c = g.police.chases.get(bot);
    return c ? { active: c.active, units: c.units.length, near: Math.min(...c.units.map((u) => u.pos.distanceTo(bot.pos)), 999) } : null;
  }, pid);
  await expect.poll(async () => (await chase())?.units ?? 0, { timeout: 15_000 }).toBeGreaterThan(0);
  expect((await chase()).active).toBe(true);
  // caught: back on the start line, every lap to race again, its units gone
  const after = await page.evaluate((id) => {
    const g = window.__game;
    const bot = g.net.byPid.get(id);
    bot.lapsDone = 1;
    g.police.chases.get(bot)._caught();
    const grid = g._gridSpot(0);
    return { chase: g.police.chases.has(bot), laps: bot.lapsDone, toGrid: Math.abs(g.track.deltaS(bot.proj.s, grid.s)), busy: [...g.police.chases.values()].reduce((n, c) => n + c.units.length, 0) + g.police.pool.filter((u) => u.inUse).length - g.police.units.length };
  }, pid);
  expect(after).toMatchObject({ chase: false, laps: 0, busy: 0 });
  expect(after.toGrid).toBeLessThan(40);
  expect(errors).toEqual([]);
});

test('Play Online: two searchers meet, each drives some of the bots, sees the other’s move, and takes them over when the other leaves', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two real browsers through the real relay');
  test.setTimeout(200_000);
  const otherContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 800 } });
  const other = await otherContext.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`a: ${e.message}`));
  other.on('pageerror', (e) => errors.push(`b: ${e.message}`));
  await other.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
  try {
    await boot(page);
    await boot(other);
    await search(page, 'Asha', 4);
    await search(other, 'Bhola', 4);
    // the same room (the one with someone waiting in it)
    const [ra, rb] = [await page.evaluate(() => window.__game.mp.room.pin), await other.evaluate(() => window.__game.mp.room.pin)];
    expect(ra).toBe(rb);
    await expect.poll(async () => (await seats(page)).filter(Boolean).slice(0, 2)).toEqual(['Asha', 'Bhola']);
    await countBatches(page);
    await Promise.all([page, other].map((p) => p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 70_000 })));
    const a = await page.evaluate(() => [...window.__game.ai.keys()].map((v) => v.pid));
    const b = await other.evaluate(() => [...window.__game.ai.keys()].map((v) => v.pid));
    expect(a.length).toBe(1);
    expect(b.length).toBe(1);
    expect(a[0]).not.toBe(b[0]);
    // B's bot: off the line in B's browser (round the two parked autos of ours on the grid)…
    const where = () => page.evaluate((pid) => window.__game.net.byPid.get(pid).progress, b[0]);
    const own = () => other.evaluate((pid) => window.__game.net.byPid.get(pid).progress, b[0]);
    await expect.poll(own, { timeout: 30_000 }).toBeGreaterThan(80);
    // …and A's browser draws it from the room's poses where B's has it, moving on
    const [drawn, real] = await Promise.all([where(), own()]);
    expect(Math.abs(drawn - real), `drawn ${drawn} vs ${real}`).toBeLessThan(20);
    const p0 = await where();
    await page.waitForTimeout(3000);
    expect((await where()) - p0).toBeGreaterThan(20);
    expect(await page.evaluate((pid) => window.__game.net.byPid.get(pid).remote, b[0])).toBe(true);
    expect(await page.evaluate(() => window.__batches)).toBeGreaterThan(20); // (lean: packed poses)
    // A's bot in trouble with the police: B sees its units, as anyone's
    await page.evaluate((pid) => window.__game.police.botOffence(window.__game.net.byPid.get(pid), 'takedown'), a[0]);
    await expect
      .poll(() => other.evaluate((pid) => [...window.__game.police.ghosts.keys()].filter((k) => k.startsWith(pid + ':')).length, a[0]), { timeout: 15_000 })
      .toBeGreaterThan(0);
    // B leaves mid-race: A's browser takes B's bot on, and it races on
    await other.evaluate(() => window.__game.mp.leave());
    await expect.poll(() => page.evaluate(() => window.__game.ai.size), { timeout: 15_000 }).toBe(2);
    expect(await page.evaluate((pid) => window.__game.net.byPid.get(pid).netBot, b[0])).toBe(true);
    const q0 = await where();
    await page.waitForTimeout(3000);
    expect((await where()) - q0).toBeGreaterThan(20);
    expect(errors).toEqual([]);
  } finally {
    await otherContext.close();
  }
});
