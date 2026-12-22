import { test, expect, boot } from './helpers.js';

// Play Online: one queue for everyone, up to eight people a race, on one 10 s
// clock per room that nobody joining puts back up; two rooms waiting at once
// become one; someone alone when the clock runs out gets one to three bots that
// look like people (only the operator's /admin view says which are bots); the
// room stays together, newcomers taking bots' seats. Real browsers, the real relay.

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

async function search(page, name) {
  if (!(await page.locator('#poCard').isVisible())) await page.locator('#mpBtn').click();
  await expect(page.locator('#poCard')).toBeVisible();
  await page.locator('#mpName').fill(name);
  await page.locator('#poFind').click();
  await expect(page.locator('#poWaitLabel')).toBeVisible();
}

/**
 * Everyone over the line once the referee allows it (2 laps × 15 s at least): the
 * results. The player first, then the bots this browser drives (parked all this
 * time, the player is someone who stopped racing, PUBLIC_IDLE_MS: over the line
 * after the last bot, the race would already be over).
 */
async function finishRace(page) {
  await expect.poll(() => page.evaluate(() => window.__game.race.time), { timeout: 60_000 }).toBeGreaterThan(32);
  await page.evaluate(() => {
    const g = window.__game;
    g.player.progress = Math.max(g.player.progress, g.laps * g.track.length + 1);
  });
  await page.waitForFunction(() => window.__game.player.finished);
  await page.evaluate(() => {
    const g = window.__game;
    const end = g.laps * g.track.length + 1;
    for (const v of g.vehicles) if (!v.remote && v !== g.player) v.progress = Math.max(v.progress, end - 0.5);
  });
  await expect(page.locator('#results')).toBeVisible({ timeout: 20_000 });
}

test('Play Online: alone when the clock runs out, three racers join; the next race starts by itself; quitting goes to Multiplayer', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'a real browser through the real relay');
  test.setTimeout(240_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await boot(page);
  // the card: no wait to choose, just how long it can be
  await page.locator('#mpBtn').click();
  await expect(page.locator('#poCard .po-hint')).toContainText('10 seconds');
  await expect(page.locator('#poCard .seg')).toHaveCount(0);
  await search(page, 'Solo Racer');
  // no PIN to share, no settings, nobody to press START: who is in, and a clock
  await expect(page.locator('.pin-card')).toBeHidden();
  await expect(page.locator('#roomOpts')).toBeHidden();
  await expect(page.locator('#mpStart')).toBeHidden();
  await expect(page.locator('#lobbyBackWord')).toHaveText(' Cancel');
  await expect(page.locator('#poWaitLabel')).toHaveText('WAITING FOR PLAYERS');
  await expect(page.locator('#poClock')).toHaveText(/^0:(10|0[6-9])$/);
  expect(await seats(page)).toEqual(['Solo Racer', null]);
  // strangers: quick chat, emoji and typing (through the filter), but no voice
  await expect(page.locator('#voiceCtl')).toBeHidden();
  await expect(page.locator('#chatInput')).toBeVisible();
  await page.locator('#chatInput').fill('hello racers');
  await page.locator('#chatInput').press('Enter');
  await expect(page.locator('#chatLog')).toContainText('hello racers');
  // nobody came in the 10 s: three racers sit down at the last moment, then the race
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 });
  const race = await page.evaluate(() => {
    const g = window.__game;
    return { racers: g.vehicles.length, driven: g.ai.size, tags: document.querySelectorAll('#nameTags .name-tag').length, laps: g.laps, id: g.net.id };
  });
  expect(race.racers).toBe(4); // (topped up to four)
  expect(race).toMatchObject({ driven: race.racers - 1, tags: race.racers - 1, laps: 2 });
  // nothing on the screen (or in the room the page holds) marks anyone out as a bot
  expect(await page.evaluate(() => JSON.stringify(window.__game.mp.room))).not.toMatch(/bot/i);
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
  expect(new Set(characters.map((c) => c.persona)).size).toBe(characters.length);
  for (const c of characters) {
    expect(c.has).toBe(true);
    if (c.persona === 'pro') expect(c.speed).toBeGreaterThan(c.stock);
  }
  // this browser drives them, and they race (their own laps, their own line)
  const before = await page.evaluate(() => window.__game.vehicles.filter((v) => v.netBot).map((v) => v.progress));
  await page.waitForTimeout(5000);
  const after = await page.evaluate(() => window.__game.vehicles.filter((v) => v.netBot).map((v) => v.progress));
  after.forEach((p, i) => expect(p - before[i], `bot ${i} drove on`).toBeGreaterThan(40));

  await finishRace(page);
  await expect.poll(() => page.evaluate(() => window.__game.net?.results?.final === true), { timeout: 20_000 }).toBe(true);
  // (the race over: NEXT RACE counts down the room's own clock to its next race)
  await expect(page.locator('#mpRoomBtn')).toHaveText(/^NEXT RACE\s*\d{0,2}$/);
  const rows = await page.evaluate(() => window.__game.net.results.rows.map((r) => r.status));
  expect(rows.every((r) => r === 'finished')).toBe(true);
  // back to the seats: the room stays together, and the next race starts by itself
  await page.locator('#mpRoomBtn').click();
  await expect(page.locator('#poWaitLabel')).toHaveText(/NEXT RACE|GET READY/);
  await expect(page.locator('#lobbyBackWord')).toHaveText(' Leave');
  await page.waitForFunction((id) => window.__game.net && window.__game.net.id !== id && ['countdown', 'race'].includes(window.__game.state), race.id, { timeout: 60_000 });
  expect(await page.evaluate(() => window.__game.vehicles.length)).toBe(race.racers);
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

test('Play Online: everyone races their laps; the bots over the line first never end a slow racer’s race, and one who stops racing gets TIME UP and the results, never pulled mid-lap into the next race', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'a real browser through the real relay');
  test.setTimeout(300_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await boot(page);
  await search(page, 'Slowcoach');
  await page.waitForFunction(() => ['countdown', 'race'].includes(window.__game.state), null, { timeout: 60_000 });
  const race = await page.evaluate(() => window.__game.net.id);
  // racing from the green light, but slowly: every bot over the line a lap and more ahead
  // (no police: an arrest sends the auto back to the start, which counts as racing, and
  // restarts the 30 s a stopped racer is given; the easy autopilot runs red lights)
  await page.evaluate(() => {
    const g = window.__game;
    g.police.enabled = false;
    g.debugAutopilot('easy');
  });
  await expect.poll(() => page.evaluate(() => window.__game.race.time), { timeout: 60_000 }).toBeGreaterThan(32);
  await page.evaluate(() => {
    const g = window.__game;
    for (const v of g.vehicles) if (v.netBot) v.progress = g.laps * g.track.length + 1;
  });
  await expect.poll(() => page.evaluate(() => window.__game.vehicles.every((v) => !v.netBot || v.finished))).toBe(true);
  // the minute after the first one over the line that used to end it goes by: still racing
  await page.waitForTimeout(66_000);
  const now = () => page.evaluate(() => {
    const g = window.__game;
    return { state: g.state, final: !!g.net?.results?.final, phase: g.mp.room.phase, id: g.net?.id, done: g.player.finished };
  });
  expect(await now()).toEqual({ state: 'race', final: false, phase: 'racing', id: race, done: false });
  // hands off the wheel: stopped, the race is called; TIME UP, then this race's results
  await page.evaluate(() => (window.__game.autopilot = null));
  await expect(page.locator('#results')).toBeVisible({ timeout: 50_000 });
  await expect(page.locator('#resultTitle')).toHaveText('TIME UP!');
  expect(await page.evaluate(() => window.__game.net.id)).toBe(race);
  await expect(page.locator('#resultsTable tr.me')).toContainText('DNF');
  await expect(page.locator('#rwList')).toContainText('Out of time');
  // the cool-down lap behind the results never turns it into a finish
  await page.waitForTimeout(3000);
  await expect(page.locator('#resultsTable tr.me')).toContainText('DNF');
  // and the next race starts by itself, from the results
  await page.waitForFunction((id) => window.__game.net && window.__game.net.id !== id && ['countdown', 'race'].includes(window.__game.state), race, { timeout: 30_000 });
  expect(errors).toEqual([]);
});

test('Play Online: a ramming bot takes the player down, the police come after it, and caught it is back on the start line', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'a real browser through the real relay');
  test.setTimeout(150_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await boot(page);
  await search(page, 'Rammed');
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

test('Play Online: two searchers meet in one race on the first one\u2019s clock, topped up to four, and see each other move', async ({ page, browser }, info) => {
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
    await search(page, 'Asha');
    const t0 = Date.now();
    await page.waitForTimeout(3000);
    await search(other, 'Bhola');
    // the same room, one queue for everyone, and B gets its clock as it is: no fresh 10 s, A's not put back
    const [ra, rb] = [await page.evaluate(() => window.__game.mp.room), await other.evaluate(() => window.__game.mp.room)];
    expect(ra.pin).toBe(rb.pin);
    expect(rb.deadline).toBe(ra.deadline);
    await expect(other.locator('#poClock')).toHaveText(/^0:0[0-7]$/);
    await expect.poll(async () => (await seats(page)).filter(Boolean)).toEqual(['Asha', 'Bhola']);
    await countBatches(page);
    // the race on A's clock: the two of them, and two racers more to make four (one driven by each browser)
    await Promise.all([page, other].map((p) => p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 40_000 })));
    expect(Date.now() - t0).toBeLessThan(18_000);
    const sizes = await Promise.all([page, other].map((who) => who.evaluate(() => [window.__game.vehicles.length, window.__game.ai.size])));
    expect(sizes.map(([n]) => n)).toEqual([4, 4]);
    expect(sizes[0][1] + sizes[1][1]).toBe(2);
    // B drives off; A's browser draws B where B's has it, from the packed poses
    await other.evaluate(() => window.__game.debugAutopilot('hard'));
    const bPid = await other.evaluate(() => window.__game.mp.me);
    const where = () => page.evaluate((pid) => window.__game.net.byPid.get(pid).progress, bPid);
    const own = () => other.evaluate(() => window.__game.player.progress);
    await expect.poll(own, { timeout: 30_000 }).toBeGreaterThan(80);
    const [drawn, real] = await Promise.all([where(), own()]);
    expect(Math.abs(drawn - real), `drawn ${drawn} vs ${real}`).toBeLessThan(20);
    expect(await page.evaluate(() => window.__batches)).toBeGreaterThan(20); // (lean: packed poses)
    expect(errors).toEqual([]);
  } finally {
    await otherContext.close();
  }
});

test('Play Online: between races a newcomer joins the room in a bot\u2019s seat, drives some of what is left, and takes them on when the other leaves', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two real browsers through the real relay');
  test.setTimeout(240_000);
  const otherContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 800 } });
  const other = await otherContext.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`a: ${e.message}`));
  other.on('pageerror', (e) => errors.push(`b: ${e.message}`));
  await other.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
  try {
    await boot(page);
    await boot(other);
    // A alone: a race with one to three bots
    await search(page, 'Asha');
    await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 40_000 });
    const firstBots = await page.evaluate(() => window.__game.ai.size);
    await finishRace(page);
    await page.locator('#mpRoomBtn').click();
    // B searches between the races: into A's room, in a bot's seat
    const pin = await page.evaluate(() => window.__game.mp.room.pin);
    await search(other, 'Bhola');
    expect(await other.evaluate(() => window.__game.mp.room.pin)).toBe(pin);
    await expect.poll(async () => (await seats(page)).filter(Boolean).length).toBe(firstBots + 1);
    expect((await seats(page)).filter(Boolean)).toContain('Bhola');
    await Promise.all([page, other].map((p) => p.waitForFunction((n) => window.__game.state === 'race' && window.__game.net?.id >= 2, null, { timeout: 60_000 })));
    // no new bots with two people: the ones still there race on, shared between the two browsers
    const left = firstBots - 1;
    const [a, b] = [await page.evaluate(() => window.__game.ai.size), await other.evaluate(() => window.__game.ai.size)];
    expect(a + b).toBe(left);
    expect(await page.evaluate(() => window.__game.vehicles.length)).toBe(2 + left);
    if (left && b) {
      // B leaves mid-race: A's browser takes B's bots on
      await other.evaluate(() => window.__game.mp.leave());
      await expect.poll(() => page.evaluate(() => window.__game.ai.size), { timeout: 15_000 }).toBe(left);
    }
    expect(errors).toEqual([]);
  } finally {
    await otherContext.close();
  }
});

test('Play Online: someone searching while a race is on is moved into that room when it ends, and they race the next one together', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two real browsers through the real relay');
  test.setTimeout(240_000);
  const otherContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 800 } });
  const other = await otherContext.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`a: ${e.message}`));
  other.on('pageerror', (e) => errors.push(`b: ${e.message}`));
  await other.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
  try {
    await boot(page);
    await boot(other);
    // A alone: racing one to three bots
    await search(page, 'Asha');
    await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 40_000 });
    const firstBots = await page.evaluate(() => window.__game.ai.size);
    const pin = await page.evaluate(() => window.__game.mp.room.pin);
    await expect.poll(() => page.evaluate(() => window.__game.race.time), { timeout: 60_000 }).toBeGreaterThan(32);
    // B searches while A races: a room of B's own, on B's own clock
    await search(other, 'Bhola');
    expect(await other.evaluate(() => window.__game.mp.room.pin)).not.toBe(pin);
    const bDeadline = await other.evaluate(() => window.__game.mp.room.deadline);
    // A's race ends: B is moved across into A's room (in a bot's seat), on the sooner clock
    await finishRace(page);
    await expect.poll(() => other.evaluate(() => window.__game.mp.room?.pin), { timeout: 10_000 }).toBe(pin);
    await expect.poll(async () => (await seats(other)).filter(Boolean)).toContain('Asha');
    // (B's clock had the sooner end: A's fresh 10 s doesn't put it back)
    const room = await other.evaluate(() => window.__game.mp.room);
    expect(room.deadline, 'B kept its own clock').toBeLessThanOrEqual(bDeadline + 1);
    // a reload now would take back the new seat
    const seat = await other.evaluate(() => [JSON.parse(sessionStorage.getItem('autorush.mpSeat')), window.__game.mp.me]);
    expect(seat[0]).toMatchObject({ pin, pid: seat[1] });
    // the next race: the two of them and what is left of A's bots
    await page.locator('#mpRoomBtn').click();
    await Promise.all([page, other].map((p) => p.waitForFunction(() => window.__game.state === 'race' && window.__game.net?.id >= 2, null, { timeout: 60_000 })));
    for (const who of [page, other]) expect(await who.evaluate(() => window.__game.vehicles.length)).toBe(2 + firstBots - 1);
    // what B's browser sends speaks for its new seat: A hears B's chat
    const bPid = await other.evaluate(() => window.__game.mp.me);
    await other.evaluate(() => window.__game.mp.chat({ t: 'chat', k: 'q', i: 3, c: 99 }));
    await expect.poll(() => page.evaluate((p) => window.__game.comms.chat.items.some((it) => it.pid === p), bPid), { timeout: 10_000 }).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await otherContext.close();
  }
});

/** The upgrade pop-up, if the race's points ran to one, answered Later (it holds NEXT RACE's countdown). */
async function answerUpgrade(page) {
  await page.locator('#upPop').waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
  if (await page.locator('#upPop').isVisible()) await page.locator('#upPopLater').click();
}

/** Every banner this page puts up from now on (its title and text), in window.__notes. */
const watchNotes = (page) =>
  page.evaluate(() => {
    const g = window.__game;
    window.__notes = [];
    if (g.__realNotify) return;
    g.__realNotify = g.notify.bind(g);
    g.notify = (n) => {
      window.__notes.push(`${n.title}|${n.text}`);
      g.__realNotify(n);
    };
  });

test('Play Online: over the line while someone races on, NEXT RACE counts down and goes on to the next race without waiting for them; close behind, they race the next one together; strangers’ seats have no speaker button', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two real browsers through the real relay');
  test.setTimeout(240_000);
  const otherContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 800 } });
  const other = await otherContext.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`a: ${e.message}`));
  other.on('pageerror', (e) => errors.push(`b: ${e.message}`));
  await other.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
  try {
    await boot(page);
    await boot(other);
    await search(page, 'Asha');
    await search(other, 'Bhola');
    await expect.poll(async () => (await seats(page)).filter(Boolean)).toEqual(['Asha', 'Bhola']);
    // no voice between strangers: no speaker (mute) button on anyone's seat
    await expect(page.locator('#roomPlayers .pl-mute')).toHaveCount(0);
    await expect(other.locator('#roomPlayers .pl-mute')).toHaveCount(0);
    await Promise.all([page, other].map((p) => p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 40_000 })));
    const pin = await page.evaluate(() => window.__game.mp.room.pin);
    const aPid = await page.evaluate(() => window.__game.mp.me);
    await watchNotes(other);
    // B racing on, slowly, and never stopping (no police to bust it: an arrest
    // takes the autopilot off, and a racer stopped 30 s ends the race); A over
    // the line once the referee allows it
    await other.evaluate(() => {
      const g = window.__game;
      g.police.enabled = false;
      g.debugAutopilot('easy');
      window.__keepDriving = setInterval(() => g.state === 'race' && !g.autopilot && g.debugAutopilot('easy'), 500);
    });
    await expect.poll(() => page.evaluate(() => window.__game.race.time), { timeout: 60_000 }).toBeGreaterThan(32);
    await page.evaluate(() => {
      const g = window.__game;
      g.player.progress = g.laps * g.track.length + 1;
    });
    await expect(page.locator('#results')).toBeVisible({ timeout: 20_000 });
    // NEXT RACE counts down (B still racing): A isn't kept waiting for B
    const count = () => page.evaluate(() => +(document.querySelector('#mpRoomBtn .nr-in')?.textContent || 0));
    await expect.poll(count).toBeGreaterThan(0);
    const first = await count();
    await page.waitForTimeout(1600);
    expect(await count()).toBeLessThan(first);
    // an upgrade offered (the points from this race may run to one) holds it until answered
    await page.locator('#upPop').waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
    if (await page.locator('#upPop').isVisible()) {
      const held = await count();
      await page.waitForTimeout(1500);
      expect(await count(), 'held while an upgrade is offered').toBe(held);
      await page.locator('#upPopLater').click();
    }
    expect(await other.evaluate(() => [window.__game.state, window.__game.mp.room.phase])).toEqual(['race', 'racing']);
    // run out: A on the Play Online screen, in a race of its own waiting to start
    await expect.poll(() => page.evaluate(() => window.__game.mp.room?.pin), { timeout: 15_000 }).not.toBe(pin);
    await expect(page.locator('#lobby')).toBeVisible();
    await expect(page.locator('#poWaitLabel')).toHaveText('WAITING FOR PLAYERS');
    expect(await seats(page)).toEqual(['Asha', null]);
    // B: still in that race; A off the road without a word (over the line, not gone mid-race)
    expect(await other.evaluate(() => [window.__game.state, window.__game.mp.room.pin])).toEqual(['race', pin]);
    expect(await other.evaluate((p) => { const v = window.__game.net.byPid.get(p); return [v.finished, v.gone, v.model.root.visible]; }, aPid)).toEqual([true, true, false]);
    expect((await other.evaluate(() => window.__notes)).filter((n) => /LEFT/.test(n))).toEqual([]);
    // B over the line close behind (the racers making it four still out there): A's
    // time on B's board, and B's NEXT RACE takes B into A's room, still waiting
    await other.evaluate(() => {
      const g = window.__game;
      clearInterval(window.__keepDriving);
      g.player.progress = g.laps * g.track.length + 1;
    });
    await expect(other.locator('#results')).toBeVisible({ timeout: 20_000 });
    const aRow = () => other.evaluate(() => [...document.querySelectorAll('#resultsTable tr')].find((tr) => /Asha/.test(tr.textContent))?.cells[3].textContent);
    expect(await aRow()).toMatch(/\d:\d\d/);
    await answerUpgrade(other);
    await other.locator('#mpRoomBtn').click();
    const pins = async () => [await page.evaluate(() => window.__game.mp.room?.pin), await other.evaluate(() => window.__game.mp.room?.pin)];
    await expect.poll(async () => new Set(await pins()).size, { timeout: 15_000 }).toBe(1);
    // the two of them, two racers more to make four
    await Promise.all([page, other].map((p) => p.waitForFunction(() => window.__game.state === 'race' && window.__game.vehicles.length === 4, null, { timeout: 60_000 })));
    expect(errors).toEqual([]);
  } finally {
    await otherContext.close();
  }
});

test('Play Online: a racer who closes the game mid-race is said to have left at once; what they said goes with them; a whole field gone at once is one banner, the race then the player’s', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two real browsers through the real relay');
  test.setTimeout(240_000);
  const otherContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 800 } });
  const other = await otherContext.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`a: ${e.message}`));
  other.on('pageerror', (e) => errors.push(`b: ${e.message}`));
  await other.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
  try {
    await boot(page);
    await boot(other);
    await search(page, 'Asha');
    await search(other, 'Bhola');
    await expect.poll(async () => (await seats(page)).filter(Boolean)).toEqual(['Asha', 'Bhola']);
    // B says something; A sees it
    await other.evaluate(() => window.__game.comms.send('q', 3));
    const saidByB = () => page.evaluate(() => window.__game.comms.chat.items.some((it) => it.name === 'Bhola'));
    await expect.poll(saidByB, { timeout: 10_000 }).toBe(true);
    await Promise.all([page, other].map((p) => p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 40_000 })));
    const bPid = await other.evaluate(() => window.__game.mp.me);
    await expect.poll(() => page.evaluate(() => window.__game.race.time), { timeout: 30_000 }).toBeGreaterThan(3);
    await watchNotes(page);
    // B closes the game: A hears of it at once (the page says it is leaving as it goes), in one banner
    const t0 = Date.now();
    await other.close({ runBeforeUnload: true });
    await expect.poll(() => page.evaluate(() => window.__notes.filter((n) => /LEFT/.test(n))), { timeout: 5000 }).toEqual(['RACER LEFT|Bhola left the race']);
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(await page.evaluate((p) => { const v = window.__game.net.byPid.get(p); return [v.gone, v.model.root.visible]; }, bPid)).toEqual([true, false]);
    // … and what B said went with B
    expect(await saidByB()).toBe(false);
    // A races on (with the racers making it four) and finishes: B on the board as LEFT
    await expect.poll(() => page.evaluate(() => window.__game.race.time), { timeout: 60_000 }).toBeGreaterThan(32);
    await page.evaluate(() => {
      const g = window.__game;
      g.player.progress = g.laps * g.track.length + 1;
    });
    await expect(page.locator('#results')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#resultsTable')).toContainText('LEFT');
    await answerUpgrade(page);
    // the next race, A alone: racers sit down; the whole field gone at once (as the
    // server would say it, every `left` together) is one banner, not one each
    await page.waitForFunction(() => window.__game.state === 'race' && window.__game.ai.size > 0, null, { timeout: 60_000 });
    await watchNotes(page);
    const n = await page.evaluate(() => {
      const g = window.__game;
      const pids = [...g.net.byPid.keys()].filter((p) => p !== g.mp.me);
      for (const p of pids) g.mp._message(JSON.stringify({ t: 'left', p, reason: 'left' }));
      return pids.length;
    });
    await page.waitForTimeout(1500);
    const notes = (await page.evaluate(() => window.__notes)).filter((x) => /LEFT/.test(x));
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(n > 1 ? /^EVERYONE ELSE LEFT\|The race is yours — finish your laps to win$/ : /^RACER LEFT\|.* left the race — finish your laps to win$/);
    expect(errors).toEqual([]);
  } finally {
    await otherContext.close();
  }
});

test('Play Online: nobody waits long on the grid for someone still loading: GET READY with the seconds to the lights, which go a few seconds later, and the late one starts when they get there', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two real browsers through the real relay');
  test.setTimeout(180_000);
  const otherContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 800 } });
  const other = await otherContext.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`a: ${e.message}`));
  other.on('pageerror', (e) => errors.push(`b: ${e.message}`));
  await other.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
  try {
    await boot(page);
    await boot(other);
    // B builds the city very slowly (a slow phone, the game in a background tab): 15 s late
    await other.evaluate(() => {
      const g = window.__game;
      const real = g.loadTrack.bind(g);
      g.loadTrack = async (idx) => {
        await new Promise((r) => setTimeout(r, 15_000));
        return real(idx);
      };
    });
    await search(page, 'Asha');
    await search(other, 'Bhola');
    await expect.poll(async () => (await seats(page)).filter(Boolean)).toEqual(['Asha', 'Bhola']);
    // A on the grid: GET READY and the seconds to the lights (never who for, in Play Online)
    await page.waitForFunction(() => window.__game.state === 'countdown', null, { timeout: 40_000 });
    const onGrid = Date.now();
    await expect(page.locator('#countdown.wait')).toContainText('GET READY');
    await expect(page.locator('#countdown.wait small')).toHaveText(/^Waiting for the others · [1-5]$/);
    const first = await page.locator('#countdown small').textContent();
    await page.waitForTimeout(1200);
    expect(await page.locator('#countdown small').textContent(), 'the seconds count down').not.toBe(first);
    // the lights go a few seconds after A got there, with B still on the way; 3-2-1 takes the middle
    await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 15_000 });
    expect(Date.now() - onGrid).toBeLessThan(5000 + 4000 + 2500);
    await expect(page.locator('#countdown small')).toHaveCount(0);
    expect(await other.evaluate(() => window.__game.state)).not.toBe('race');
    // B gets there: racing at once, no lights to wait for
    await other.waitForFunction(() => window.__game.state === 'race', null, { timeout: 30_000 });
    expect(await other.evaluate(() => window.__game.net.goAt < window.__game.mp.serverNow())).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await otherContext.close();
  }
});


/** Two pages in one race: A as it comes, B with `slow` (run in its page) done to it first. Both on the home. */
async function twoRacers(page, browser, slow) {
  const otherContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 800 } });
  const other = await otherContext.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`a: ${e.message}`));
  other.on('pageerror', (e) => errors.push(`b: ${e.message}`));
  await other.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
  await boot(page);
  await boot(other);
  await other.evaluate(slow);
  return { other, otherContext, errors };
}

/** B, whatever happened to it on the way, is racing on the same clock as A, with nothing left in the middle of the screen. */
async function racingTogether(page, other) {
  await other.waitForFunction(() => window.__game.state === 'race', null, { timeout: 30_000 });
  await expect(other.locator('#countdown.wait')).toHaveCount(0);
  const [a, b] = await Promise.all([page, other].map((p) => p.evaluate(() => ({ race: window.__game.net.id, goAt: window.__game.net.goAt }))));
  expect(b).toEqual(a);
  const at = await other.evaluate(() => window.__game.race.time);
  await expect.poll(() => other.evaluate(() => window.__game.race.time)).toBeGreaterThan(at + 1);
}

// (the user, 22 Dec 2026: two laptops in one online race, one raced, the other sat on GET READY,
// "Waiting for the others…", for good: the lights had gone while it was cut off)
test('Play Online: a laptop whose page freezes while it builds the city, the lights gone meanwhile, races when it gets there (never left on GET READY)', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two real browsers through the real relay');
  test.setTimeout(180_000);
  const { other, otherContext, errors } = await twoRacers(page, browser, () => {
    const g = window.__game;
    const real = g.loadTrack.bind(g);
    g.loadTrack = async (idx) => {
      await new Promise((r) => setTimeout(r, 300));
      // (nothing runs on the page, as while a slow graphics card compiles a city's shaders)
      const until = performance.now() + 13_000;
      while (performance.now() < until);
      return real(idx);
    };
  });
  try {
    await search(page, 'Asha');
    await search(other, 'Bhola');
    await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 });
    await racingTogether(page, other);
    expect(errors).toEqual([]);
  } finally {
    await otherContext.close();
  }
});

test('Friends’ room: a connection down as the lights go, or whose word of them (or of the race itself) was lost with it, comes back to the race', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two real browsers through the real relay');
  test.setTimeout(240_000);
  const { other, otherContext, errors } = await twoRacers(page, browser, () => {
    const g = window.__game;
    const { loadTrack } = g;
    // the first race: the Wi-Fi goes as the city is built, and is back only once the lights have gone
    g.loadTrack = async (idx) => {
      g.loadTrack = loadTrack;
      const open = g.mp._open;
      g.mp._open = async () => {
        throw new Error('no network');
      };
      g.mp._closed(g.mp.ws);
      await new Promise((r) => (window.__back = r));
      g.mp._open = open;
      return g.loadTrack(idx);
    };
    // the connection dead, unnoticed, as the server says `t`: the message gone with it
    window.__lose = (t) => {
      const real = g.mp._message;
      g.mp._message = (data) => {
        if (JSON.parse(data).t !== t) return real.call(g.mp, data);
        g.mp._message = real;
        window.__lost = t;
        g.mp._closed(g.mp.ws);
      };
    };
  });
  const start = async () => {
    await page.evaluate(() => window.__game.mp.start());
    await page.waitForFunction(() => window.__game.net?.goAt > 0 && ['countdown', 'race'].includes(window.__game.state), null, { timeout: 60_000 });
  };
  const backToRoom = async () => {
    await Promise.all([page, other].map((p) => p.evaluate(() => { window.__game.mp.retire(); window.__game.enterLobby(); })));
    await expect.poll(() => page.evaluate(() => window.__game.mp.room.phase)).toBe('lobby');
  };
  try {
    await page.locator('#mpBtn').click();
    await page.locator('#mpName').fill('Asha');
    await page.locator('#mpCreate').click();
    await expect(page.locator('#roomPin')).toHaveText(/^(?!0000)\d{4}$/);
    const pin = await page.locator('#roomPin').textContent();
    await other.locator('#mpBtn').click();
    await other.locator('#mpName').fill('Bhola');
    await other.locator('#mpPin').fill(pin); // (four digits: in it goes)
    await expect.poll(() => page.evaluate(() => window.__game.mp.room.players.length)).toBe(2);

    await start();
    expect(await other.evaluate(() => [window.__game.mp.ws, window.__game.net.goAt]), 'the lights gone without B').toEqual([null, 0]);
    await other.evaluate(() => window.__back());
    await racingTogether(page, other);

    for (const lost of ['go', 'prepare']) {
      await backToRoom();
      await other.evaluate((t) => window.__lose(t), lost);
      await start();
      await racingTogether(page, other);
      expect(await other.evaluate(() => window.__lost)).toBe(lost);
    }
    expect(errors).toEqual([]);
  } finally {
    await otherContext.close();
  }
});
