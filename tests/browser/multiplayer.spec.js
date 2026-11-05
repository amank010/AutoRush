import { test, expect, boot, capture, reachable, hudClashes, SCREEN_SIZES } from './helpers.js';

test('two racers create, join, sync, reconnect, finish and return to their room', async ({ page, browser }, info) => {
  test.skip(!['chromium', 'webkit'].includes(info.project.name), 'two desktop browser engines exercise the real relay');
  const guestContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 800 } });
  const guest = await guestContext.newPage();
  const errors = [];
  guest.on('pageerror', e => errors.push(e.message));
  await guest.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, r => r.fulfill({ body: '' }));
  try {
    await boot(page);
    await boot(guest);
    await page.locator('#mpBtn').click();
    await page.locator('#mpName').fill('Host <b>safe</b>');
    await page.locator('#mpCreate').click();
    await expect(page.locator('#lobbyRoom')).toBeVisible();
    await expect(page.locator('#roomPin')).toHaveText(/^\d{4}$/);
    const pin = await page.locator('#roomPin').textContent();
    await expect(page.locator('#mpStart')).toBeDisabled();
    await guest.locator('#mpBtn').click();
    await guest.locator('#mpName').fill('Guest racer');
    await guest.locator('#mpPin').fill(pin);
    await expect(guest.locator('#roomCount')).toHaveText('2/8');
    await expect(page.locator('#roomCount')).toHaveText('2/8');
    await expect(guest.locator('#roomPlayers')).toContainText('Host <b>safe</b>');
    expect(await guest.locator('#roomPlayers b').count()).toBe(0);
    await page.locator('[data-mp="laps"] [data-v="1"]').click();
    await page.locator('[data-mp="time"] [data-v="night"]').click();
    await page.locator('[data-mp="weather"] [data-v="rain"]').click();
    await expect.poll(() => guest.evaluate(() => window.__game.mp.room.settings)).toMatchObject({ laps: 1, time: 'night', weather: 'rain' });
    const oldPid = await guest.evaluate(() => window.__game.mp.me);
    await guest.evaluate(() => window.__game.mp.ws.close());
    await expect.poll(() => guest.evaluate(() => window.__game.mp.status)).toBe('online');
    expect(await guest.evaluate(() => window.__game.mp.me)).toBe(oldPid);
    await expect(page.locator('#roomCount')).toHaveText('2/8');
    await capture(page, info, 'two-player-lobby');
    await page.locator('#mpStart').click();
    await Promise.all([page, guest].map(p => p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 })));
    const race = await page.evaluate(() => window.__game.net.id);
    expect(race).toBeTruthy();
    expect(race).toBe(await guest.evaluate(() => window.__game.net.id));
    // no police online: an offence does nothing
    expect(await page.evaluate(() => { const g = window.__game; g.police.redLight(); return { enabled: g.police.enabled, active: g.police.active }; })).toEqual({ enabled: false, active: false });
    await guest.keyboard.down('ArrowUp');
    await expect.poll(() => page.evaluate(() => window.__game.vehicles.find(v => v.remote)?.speed || 0)).toBeGreaterThan(3);
    await guest.keyboard.up('ArrowUp');
    await guest.keyboard.press('h');
    await capture(page, info, 'online-rain-race');
    // The referee enforces a minimum lap duration. Exercise real finish and
    // results messages after it, without waiting for an entire human lap.
    await expect.poll(() => page.evaluate(() => window.__game.race.time), { timeout: 30_000 }).toBeGreaterThan(16);
    await page.evaluate(() => { const g = window.__game; g.player.progress = g.track.length + 1; });
    await expect(page.locator('#results')).toBeVisible();
    await guest.evaluate(() => { const g = window.__game; g.player.progress = g.track.length + 1; });
    await expect(guest.locator('#results')).toBeVisible();
    await expect(page.locator('#resultsTable')).toContainText('Guest racer');
    await page.locator('#mpRoomBtn').click();
    await guest.locator('#mpRoomBtn').click();
    await expect(page.locator('#roomPin')).toHaveText(pin);
    await expect(guest.locator('#roomPin')).toHaveText(pin);
    await expect(page.locator('#mpStart')).toBeEnabled();
    await page.locator('#roomPlayers .kick').click();
    await expect(guest.locator('#startBtn')).toBeVisible();
    await expect(page.locator('#roomCount')).toHaveText('1/8');
    await page.locator('#lobbyBack').click();
    await expect(page.locator('#startBtn')).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await guestContext.close();
  }
});

test('a finish made with the connection down still counts, and a phone back after the race ended goes to the room', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'the relay and its timing, not the browser');
  test.setTimeout(240_000);
  const guestContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 800 } });
  const guest = await guestContext.newPage();
  const errors = [];
  guest.on('pageerror', e => errors.push(e.message));
  await guest.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, r => r.fulfill({ body: '' }));
  const racing = () => Promise.all([page, guest].map(p => p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 })));
  // (no finish is believed faster than a real lap could be)
  const longEnough = () => expect.poll(() => page.evaluate(() => window.__game.race.time), { timeout: 30_000 }).toBeGreaterThan(16);
  const toTheLine = (who) => who.evaluate(() => { const g = window.__game; g.player.progress = g.track.length + 1; });
  try {
    await boot(page);
    await boot(guest);
    await page.locator('#mpBtn').click();
    await page.locator('#mpName').fill('Host');
    await page.locator('#mpCreate').click();
    await expect(page.locator('#lobbyRoom')).toBeVisible();
    await expect(page.locator('#roomPin')).toHaveText(/^\d{4}$/);
    await guest.locator('#mpBtn').click();
    await guest.locator('#mpName').fill('Guest racer');
    await guest.locator('#mpPin').fill(await page.locator('#roomPin').textContent());
    await expect(page.locator('#roomCount')).toHaveText('2/8');
    await page.locator('[data-mp="laps"] [data-v="1"]').click();
    await page.locator('#mpStart').click();
    await racing();
    await longEnough();
    // the guest crosses the line in a dead spot: the host's table still gets its time
    await guest.evaluate(() => { const mp = window.__game.mp; mp.again = mp._reconnect; mp._reconnect = () => {}; mp.ws.close(); });
    await toTheLine(guest);
    await expect(guest.locator('#results')).toBeVisible();
    await guest.evaluate(() => { const mp = window.__game.mp; mp._reconnect = mp.again; mp._reconnect(); });
    await toTheLine(page);
    await expect(page.locator('#results')).toBeVisible();
    const guestRow = () => page.evaluate(() => [...document.querySelectorAll('#resultsTable tr')].find(tr => /Guest racer/.test(tr.textContent))?.cells[3].textContent);
    await expect.poll(guestRow, { timeout: 15_000 }).toMatch(/\d:\d\d/);
    // (the upgrade pop-up, if the points run to one, comes a moment after the results)
    await guest.waitForTimeout(2500);
    for (const who of [page, guest]) {
      if (await who.locator('#upPop').isVisible()) await who.locator('#upPopLater').click();
      await who.locator('#mpRoomBtn').click();
      await expect(who.locator('#lobbyRoom')).toBeVisible();
    }
    // the next race: the guest is off the net until it is over…
    await page.locator('#mpStart').click();
    await racing();
    await guest.evaluate(() => { const mp = window.__game.mp; mp.again = mp._reconnect; mp._reconnect = () => {}; mp.ws.close(); });
    await longEnough();
    await toTheLine(page);
    await expect(page.locator('#results')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.__game.mp.room.phase), { timeout: 30_000 }).toBe('lobby');
    // …and comes back to the room, told why, not to an empty road
    await guest.evaluate(() => { const mp = window.__game.mp; mp._reconnect = mp.again; mp._reconnect(); });
    await expect(guest.locator('#lobbyRoom')).toBeVisible();
    expect(await guest.evaluate(() => [window.__game.state, !!window.__game.net, window.__game.netMenu])).toEqual(['lobby', false, false]);
    await expect(guest.locator('.notify-text')).toContainText('ended while you were away');
    expect(errors).toEqual([]);
  } finally {
    await guestContext.close();
  }
});

test('invalid invitation is explained and the lobby remains usable', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'protocol failures are also covered by server integration tests');
  await boot(page);
  await page.locator('#mpBtn').click();
  await page.locator('#mpName').fill('Recovery racer');
  await page.locator('#mpPin').fill('0000');
  await expect(page.locator('#mpMsg')).toContainText(/room|PIN/i);
  await page.locator('#mpCreate').click();
  await expect(page.locator('#lobbyRoom')).toBeVisible();
  await expect(page.locator('#roomPin')).toHaveText(/^\d{4}$/);
  await page.locator('#lobbyBack').click();
  await expect(page.locator('#startBtn')).toBeVisible();
});

test('a phone joins a desktop host: every online screen fits, look-back, both sides of a two-way road and broken props stay in sync', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'one touch phone against one desktop');
  const phoneContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const phone = await phoneContext.newPage();
  const errors = [];
  phone.on('pageerror', e => errors.push(e.message));
  await phone.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, r => r.fulfill({ body: '' }));
  // a screen on this client, at each size: returns what is out of reach
  const sizes = async (who, root, list, hud = false) => {
    const problems = [];
    for (const [width, height] of list) {
      await who.setViewportSize({ width, height });
      await expect.poll(() => who.evaluate(() => window.__game.width)).toBe(width);
      await who.evaluate(() => new Promise(requestAnimationFrame));
      const bad = [...await reachable(who, root), ...(hud ? await hudClashes(who) : [])];
      if (bad.length) problems.push({ size: `${width}x${height}`, bad });
      await capture(who, info, `${root.slice(1)}-${who === phone ? 'phone' : 'host'}-${width}x${height}`);
    }
    return problems;
  };
  const DESKTOPS = [[1024, 768], [1280, 720], [1920, 1080]];
  const phoneSizes = SCREEN_SIZES.slice(0, 9);
  try {
    // (a laptop's full renderer against a phone's light one, as it happens for real: they must lay out the same street)
    await boot(page, 'quality=full');
    await boot(phone);
    await page.locator('#mpBtn').click();
    await page.locator('#mpName').fill('Desk host');
    await page.locator('#mpCreate').click();
    await expect(page.locator('#lobbyRoom')).toBeVisible(); // (the PIN field holds a placeholder until then)
    await expect(page.locator('#roomPin')).toHaveText(/^\d{4}$/);
    const pin = await page.locator('#roomPin').textContent();
    await phone.locator('#mpBtn').click();
    expect(await sizes(phone, '#lobby', phoneSizes), 'the phone: the way into a room').toEqual([]);
    await phone.setViewportSize({ width: 844, height: 390 });
    await phone.locator('#mpName').fill('Phone racer');
    await phone.locator('#mpPin').fill(pin);
    await expect(phone.locator('#roomCount')).toHaveText('2/8');
    await expect(page.locator('#roomCount')).toHaveText('2/8');
    expect(await sizes(phone, '#lobby', phoneSizes), 'the phone: the room').toEqual([]);
    expect(await sizes(page, '#lobby', [...phoneSizes, ...DESKTOPS]), 'the host: the room').toEqual([]);
    await page.setViewportSize({ width: 1280, height: 720 });
    await phone.setViewportSize({ width: 844, height: 390 });
    await page.locator('[data-mp="laps"] [data-v="1"]').click();
    await page.locator('#mpStart').click();
    await Promise.all([page, phone].map(p => p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 })));
    expect(await sizes(phone, '#hud', phoneSizes, true), 'the phone: the online race').toEqual([]);
    expect(await sizes(page, '#hud', DESKTOPS, true), 'the host: the online race').toEqual([]);
    await phone.setViewportSize({ width: 844, height: 390 });
    await page.setViewportSize({ width: 1280, height: 720 });
    // the phone's pedal moves its auto on the host's screen
    await phone.locator('#gasBtn').hover();
    await phone.mouse.down();
    await expect.poll(() => page.evaluate(() => window.__game.vehicles.find(v => v.remote)?.speed || 0)).toBeGreaterThan(3);
    await phone.mouse.up();
    // looking back online: held only
    await page.keyboard.down('b');
    await expect.poll(() => page.evaluate(() => window.__game.chase.lookBack)).toBe(true);
    await capture(page, info, 'online-look-back');
    await page.keyboard.up('b');
    await expect.poll(() => page.evaluate(() => window.__game.chase.lookBack)).toBe(false);
    expect(await page.locator('text=/back view/i').count(), 'no button for it').toBe(0);
    // the host crosses to the far side of a two-way road: the phone sees it there, on that road's surface
    const far = await page.evaluate(() => {
      const g = window.__game;
      const tr = g.track;
      const run = tr.twoWay.slice().sort((a, b) => b.n - a.n)[0];
      const s = (run.i0 + Math.floor(run.n / 2)) * tr.ds;
      const i = tr.indexAt(s);
      const d = tr.wallR[i] - tr.halfWidth;
      g.player.place(s, d);
      g.player.vx = g.player.vz = 0;
      return { s, d, wall: tr.wallR[i] };
    });
    await expect.poll(async () => {
      const [h, r] = [await page.evaluate(() => { const p = window.__game.player.pos; return { x: p.x, y: p.y, z: p.z }; }), await phone.evaluate(() => { const v = window.__game.vehicles.find(c => c.remote); return { x: v.pos.x, y: v.pos.y, z: v.pos.z, d: v.proj.d, absent: !!v.absent }; })];
      return r.absent ? 99 : Math.hypot(h.x - r.x, h.z - r.z);
    }, { timeout: 15_000 }).toBeLessThan(4);
    const seen = await phone.evaluate(() => { const v = window.__game.vehicles.find(c => c.remote); return { d: v.proj.d, y: v.pos.y, ground: v.proj.y }; });
    expect(seen.d, 'on the far carriageway').toBeGreaterThan(far.d - 4);
    expect(Math.abs(seen.y - seen.ground), 'on the road, not in the air or under it').toBeLessThan(1.2);
    // a lamp the host knocks down falls on the phone too
    const lamp = await page.evaluate(() => {
      const g = window.__game;
      const tr = g.track;
      const so = g.world.solids;
      const pj = { index: 0, s: 0, d: 0, y: 0 };
      const idx = so.breakables.findIndex((b) => {
        if (b.broken || !b.lamp) return false;
        tr.project(b.x, b.z, -1, pj);
        if (!(pj.d > tr.halfWidth && pj.d < tr.wallR[pj.index] - 1 && !tr.eased?.[pj.index] && tr.y[pj.index] < 0.2)) return false;
        // (with a clear run-up: a tree standing in front of it would stop the auto first)
        const p2 = new g.camera.position.constructor();
        for (let back = 7; back >= 2; back -= 1) {
          tr.pointAt(pj.s - back, pj.d, p2);
          if (!so.clearAt(p2.x, p2.z, p2.y, 1)) return false;
        }
        return true;
      });
      const b = so.breakables[idx];
      tr.project(b.x, b.z, -1, pj);
      g.player.place(pj.s - 7, pj.d);
      const f = tr.frameAt(pj.s - 7, {});
      g.player.heading = Math.atan2(f.tx, f.tz);
      g.player.vx = f.tx * 18;
      g.player.vz = f.tz * 18;
      return idx;
    });
    expect(lamp).toBeGreaterThanOrEqual(0);
    await expect.poll(() => page.evaluate((i) => window.__game.world.solids.breakables[i].broken, lamp), { timeout: 10_000 }).toBe(true);
    await expect.poll(() => phone.evaluate((i) => window.__game.world.solids.breakables[i].broken, lamp), { timeout: 10_000 }).toBe(true);
    // the host wrecks on something solid: it goes over on the phone too, through the real server
    await page.evaluate(() => { const p = window.__game.player; p.slam = 22; p.slamN.set(-Math.sin(p.heading), -Math.cos(p.heading)); window.__game.crashes.slam(p); });
    expect(await page.evaluate(() => !!window.__game.player.crash), 'over on its own screen').toBe(true);
    await expect.poll(() => phone.evaluate(() => !!window.__game.vehicles.find(c => c.remote).crash), { timeout: 5_000 }).toBe(true);
    await expect.poll(() => phone.evaluate(() => !window.__game.vehicles.find(c => c.remote).crash), { timeout: 15_000 }).toBe(true);
    // pause online: the race goes on behind it, the buttons still fit
    await phone.locator('#pauseBtn').click();
    await expect(phone.locator('#pause')).toBeVisible();
    expect(await sizes(phone, '#pause', phoneSizes), 'the phone: online pause').toEqual([]);
    await phone.setViewportSize({ width: 844, height: 390 });
    await phone.locator('#resumeBtn').click();
    // results, and back to the room
    await expect.poll(() => page.evaluate(() => window.__game.race.time), { timeout: 30_000 }).toBeGreaterThan(16);
    await page.evaluate(() => { const g = window.__game; g.player.progress = g.track.length + 1; });
    await phone.evaluate(() => { const g = window.__game; g.player.progress = g.track.length + 1; });
    await expect(page.locator('#results')).toBeVisible();
    await expect(phone.locator('#results')).toBeVisible();
    // (the upgrade pop-up, if the points run to one, comes a moment after the results)
    await phone.waitForTimeout(2500);
    for (const who of [page, phone]) if (await who.locator('#upPop').isVisible()) await who.locator('#upPopLater').click();
    expect(await sizes(phone, '#results', phoneSizes), 'the phone: online results').toEqual([]);
    expect(await sizes(page, '#results', DESKTOPS), 'the host: online results').toEqual([]);
    await phone.setViewportSize({ width: 844, height: 390 });
    await phone.locator('#mpRoomBtn').click();
    await expect(phone.locator('#roomPin')).toHaveText(pin);
    expect(errors).toEqual([]);
  } finally {
    await phoneContext.close();
  }
});
