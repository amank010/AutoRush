import { test, expect, boot, capture, reachable, hudClashes, SCREEN_SIZES } from './helpers.js';
import { MP_MUSIC_DEFAULT } from '../../src/core/settingsData.js';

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
    await expect(page.locator('#roomPin')).toHaveText(/^(?!0000)\d{4}$/);
    const pin = await page.locator('#roomPin').textContent();
    await expect(page.locator('#mpStart')).toBeDisabled();
    await guest.locator('#mpBtn').click();
    await guest.locator('#mpName').fill('Guest racer');
    await guest.locator('#mpPin').fill(pin);
    await expect(guest.locator('#roomCount')).toHaveText('2/12');
    await expect(page.locator('#roomCount')).toHaveText('2/12');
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
    await expect(page.locator('#roomCount')).toHaveText('2/12');
    await capture(page, info, 'two-player-lobby');
    await page.locator('#mpStart').click();
    await Promise.all([page, guest].map(p => p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 })));
    const race = await page.evaluate(() => window.__game.net.id);
    expect(race).toBeTruthy();
    expect(race).toBe(await guest.evaluate(() => window.__game.net.id));
    // the police are on online (this server passes them round the room)
    expect(await page.evaluate(() => ({ online: window.__game.police.online, enabled: window.__game.police.enabled }))).toEqual({ online: true, enabled: true });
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
    // (an upgrade offer comes up over the results once the rewards have counted up: with each
    // finish now a few seconds' drift to a stop, race/FinishCine.js, the host's is up by now.
    // Put off, as a player would, then back to the room)
    const toRoom = (p) =>
      expect(async () => {
        if (await p.locator('#upPopLater').isVisible()) await p.locator('#upPopLater').click();
        await p.locator('#mpRoomBtn').click({ timeout: 2000 });
      }).toPass({ timeout: 20_000 });
    await toRoom(page);
    await toRoom(guest);
    await expect(page.locator('#roomPin')).toHaveText(pin);
    await expect(guest.locator('#roomPin')).toHaveText(pin);
    await expect(page.locator('#mpStart')).toBeEnabled();
    await page.locator('#roomPlayers .kick').click();
    await expect(guest.locator('#startBtn')).toBeVisible();
    await expect(page.locator('#roomCount')).toHaveText('1/12');
    await page.locator('#lobbyBack').click();
    await expect(page.locator('#startBtn')).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await guestContext.close();
  }
});

test('police online: a red light brings them, a friend sees them and gets a case for ramming one, and caught is back to the start', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two real browsers through the real relay');
  test.setTimeout(240_000);
  const guestContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 800 } });
  const guest = await guestContext.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`host: ${e.message}`));
  guest.on('pageerror', (e) => errors.push(`guest: ${e.message}`));
  await guest.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
  // racer `pid`'s police as this browser draws them
  const theirs = (who, pid) => who.evaluate((id) => window.__game.police.drawn.filter((u) => u.ghost?.pid === id && !u.absent).map((u) => ({ seed: u.ghost.key.split(':')[1] | 0, x: u.pos.x, z: u.pos.z, siren: u.siren })), pid);
  try {
    await boot(page);
    await boot(guest);
    await page.locator('#mpBtn').click();
    await page.locator('#mpName').fill('Host');
    await page.locator('#mpCreate').click();
    await expect(page.locator('#lobbyRoom')).toBeVisible();
    await expect(page.locator('#roomPin')).toHaveText(/^(?!0000)\d{4}$/);
    await guest.locator('#mpBtn').click();
    await guest.locator('#mpName').fill('Guest');
    await guest.locator('#mpPin').fill(await page.locator('#roomPin').textContent());
    await expect(page.locator('#roomCount')).toHaveText('2/12');
    await page.locator('#mpStart').click();
    await Promise.all([page, guest].map((p) => p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 })));
    const [host, me] = [await page.evaluate(() => window.__game.mp.me), await guest.evaluate(() => window.__game.mp.me)];
    for (const who of [page, guest]) expect(await who.evaluate(() => [window.__game.police.online, window.__game.police.enabled])).toEqual([true, true]);
    // both mid-lap, the guest a little behind; the host jumps a red light
    await page.evaluate(() => window.__game.player.place(420, -2));
    await guest.evaluate(() => window.__game.player.place(395, 2));
    await page.evaluate(() => window.__game.police.redLight());
    await expect.poll(() => page.evaluate(() => window.__game.police.units.length)).toBeGreaterThan(0);
    // the guest sees them, lights on, where the host's browser has them
    await expect.poll(async () => (await theirs(guest, host)).length, { timeout: 10_000 }).toBeGreaterThan(0);
    const [real, drawn] = await Promise.all([page.evaluate(() => window.__game.police.units.map((u) => ({ seed: u.seed, x: u.pos.x, z: u.pos.z }))), theirs(guest, host)]);
    const twin = real.find((u) => u.seed === drawn[0].seed);
    expect(Math.hypot(twin.x - drawn[0].x, twin.z - drawn[0].z), 'the same unit, in the same place').toBeLessThan(6);
    expect(drawn[0].siren).toBe(true);
    expect(await guest.evaluate(() => [window.__game.police.active, window.__game.police.units.length]), 'not after the guest').toEqual([false, 0]);
    // the guest rams one of them from behind, hard (a unit just out pulls away fast: a nudge isn't a ram), a case of their own
    await guest.evaluate((id) => {
      const g = window.__game;
      const u = g.police.drawn.find((x) => x.ghost?.pid === id && x.siren && !x.absent);
      const p = g.player;
      p.place(u.proj.s - 4.4, u.proj.d);
      const f = g.track.frameAt(u.proj.s - 4.4, {});
      p.vx = f.tx * (Math.max(0, u.speed) + 18);
      p.vz = f.tz * (Math.max(0, u.speed) + 18);
    }, host);
    await expect.poll(() => guest.evaluate(() => window.__game.police.active), { timeout: 10_000 }).toBe(true);
    await expect.poll(async () => (await theirs(page, me)).length, { timeout: 15_000 }).toBeGreaterThan(0);
    // (the guest races on meanwhile, and their police never lose them: the host's arrest mustn't touch their chase)
    await guest.evaluate(() => {
      const g = window.__game;
      g.debugAutopilot('hard');
      g.police.alert = 1e9;
    });
    // the host stops and is boxed in: caught
    await page.evaluate(() => {
      const p = window.__game.player;
      p.vx = p.vz = 0;
    });
    await page.waitForFunction(() => window.__game.state === 'busted', null, { timeout: 60_000 });
    // the guest's road is cleared of the host's police at once, and the guest is told why
    await expect.poll(async () => (await theirs(guest, host)).length, { timeout: 1500 }).toBe(0);
    expect(await guest.evaluate((id) => [...window.__game.police.ghosts.values()].filter((gh) => gh.pid === id).length, host)).toBe(0);
    await expect.poll(() => guest.evaluate(() => document.getElementById('notify').textContent), { timeout: 15_000 }).toContain('HOST BUSTED!');
    // … while the host watches the arrest, then is back on the start line, every lap to do
    expect(await page.evaluate(() => window.__game.police.units.length), 'the host still sees the arrest').toBeGreaterThan(0);
    await capture(page, info, 'online-busted');
    await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 6_000 });
    expect(await page.evaluate(() => {
      const g = window.__game;
      const p = g.player;
      return { laps: p.lapsDone, line: Math.round(g.track.deltaS(p.proj.s, 0)), units: g.police.units.length, heat: g.police.heat, active: g.police.active };
    })).toMatchObject({ laps: 0, units: 0, heat: 0, active: false });
    const line = await page.evaluate(() => window.__game.track.deltaS(window.__game.player.proj.s, 0));
    expect(line > 5 && line < 40, `on the grid, just behind the line (${line.toFixed(1)} m)`).toBe(true);
    await expect.poll(() => guest.evaluate((id) => { const g = window.__game; return g.track.deltaS(g.net.byPid.get(id).proj.s, 0); }, host), { timeout: 5_000 }).toBeLessThan(40);
    expect(await guest.evaluate(() => window.__game.police.active), 'the guest\'s own chase goes on').toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await guestContext.close();
  }
});

test('guns online: a friend sees the shots, a hit comes off the victim’s own health, and wrecked is back to the start', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two real browsers through the real relay');
  test.setTimeout(240_000);
  const guestContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 800 } });
  const guest = await guestContext.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`host: ${e.message}`));
  guest.on('pageerror', (e) => errors.push(`guest: ${e.message}`));
  await guest.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
  try {
    await boot(page, '?police=off');
    await boot(guest, '?police=off');
    await page.locator('#mpBtn').click();
    await page.locator('#mpName').fill('Host');
    await page.locator('#mpCreate').click();
    await expect(page.locator('#lobbyRoom')).toBeVisible();
    await expect(page.locator('#roomPin')).toHaveText(/^(?!0000)\d{4}$/);
    await guest.locator('#mpBtn').click();
    await guest.locator('#mpName').fill('Guest');
    await guest.locator('#mpPin').fill(await page.locator('#roomPin').textContent());
    await expect(page.locator('#roomCount')).toHaveText('2/12');
    await page.locator('#mpStart').click();
    await Promise.all([page, guest].map((p) => p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 })));
    const [host, me] = [await page.evaluate(() => window.__game.mp.me), await guest.evaluate(() => window.__game.mp.me)];
    for (const who of [page, guest]) expect(await who.evaluate(() => window.__game.mp.supports('guns'))).toBe(true);
    // the guest 30 m up the road from the host, both held still, the host's guns on them
    const park = (who, s) => who.evaluate((s) => {
      const p = window.__game.player;
      p.place(s, 0);
      p.frozen = true;
    }, s);
    await park(guest, 430);
    await park(page, 400);
    await expect.poll(() => page.evaluate((id) => window.__game.net.byPid.get(id).pos.distanceTo(window.__game.player.pos), me), { timeout: 10_000 }).toBeLessThan(34);
    await page.evaluate(() => window.__game.input.keys.add('fire'));
    // the guest sees the host's tracers, and the hits come off the guest's health in the guest's own browser
    await expect.poll(() => guest.evaluate(() => window.__game.combat.fx.tracers.length + window.__game.combat.fx.flashes.length), { timeout: 10_000 }).toBeGreaterThan(0);
    await expect.poll(() => guest.evaluate(() => window.__game.player.hp), { timeout: 10_000 }).toBeLessThan(95);
    await page.evaluate(() => window.__game.input.keys.delete('fire'));
    // … and the host sees the health the guest reports (once the rounds still in the air have landed)
    const both = () => Promise.all([guest.evaluate(() => Math.round(window.__game.player.hp)), page.evaluate((id) => Math.round(window.__game.net.byPid.get(id).hp), me)]);
    await expect.poll(async () => { const [mine, seen] = await both(); return mine === seen; }, { timeout: 5_000 }).toBe(true);
    expect(await page.evaluate(() => window.__game.player.hp), 'the host was never hit').toBe(100);
    // … on the guest's name tag, in the host's race: their health, where it can be seen (not under the tag)
    const tag = await page.evaluate((id) => {
      const g = window.__game;
      const v = g.net.byPid.get(id);
      const t = g.hud.tagEls.get(v);
      const bar = t.tag.querySelector('.tag-hp');
      const fill = bar.querySelector('i').getBoundingClientRect();
      const box = bar.getBoundingClientRect();
      const name = t.tag.getBoundingClientRect();
      // (shown, on the tag, along its foot: below the name, within its sides)
      const onTag = box.left >= name.left - 1 && box.right <= name.right + 1 && box.top > name.top + name.height / 2;
      return { hp: v.hp / v.hpMax, shown: fill.width / box.width, onTag: onTag && bar.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && box.height >= 5, floating: document.querySelectorAll('.hp-tag').length };
    }, me);
    expect(tag.onTag, 'the health bar shows on the name tag').toBe(true);
    expect(Math.abs(tag.shown - tag.hp)).toBeLessThan(0.06);
    expect(tag.hp).toBeLessThan(0.95);
    expect(tag.floating, 'no second bar hidden under the tag').toBe(0);
    // the guest shot to pieces: wrecked (the host sees it go over), then back on the start line, patched up
    await guest.evaluate((id) => {
      const g = window.__game;
      const by = g.net.byPid.get(id);
      g.combat._hit(g.player, 500, by, 'rocket', g.player.pos.clone(), by.pos);
    }, host);
    await guest.waitForFunction(() => window.__game.state === 'wrecked', null, { timeout: 5_000 });
    await expect.poll(() => page.evaluate((id) => !!window.__game.net.byPid.get(id).crash, me), { timeout: 5_000 }).toBe(true);
    await guest.waitForFunction(() => window.__game.state === 'race', null, { timeout: 8_000 });
    expect(await guest.evaluate(() => {
      const g = window.__game;
      return { hp: g.player.hp, laps: g.player.lapsDone, crash: !!g.player.crash, line: Math.round(g.track.deltaS(g.player.proj.s, 0)) < 45 };
    })).toEqual({ hp: 100, laps: 0, crash: false, line: true });
    await expect.poll(() => page.evaluate((id) => Math.round(window.__game.net.byPid.get(id).hp), me), { timeout: 5_000 }).toBe(100);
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
    await expect(page.locator('#roomPin')).toHaveText(/^(?!0000)\d{4}$/);
    await guest.locator('#mpBtn').click();
    await guest.locator('#mpName').fill('Guest racer');
    await guest.locator('#mpPin').fill(await page.locator('#roomPin').textContent());
    await expect(page.locator('#roomCount')).toHaveText('2/12');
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
  await expect(page.locator('#roomPin')).toHaveText(/^(?!0000)\d{4}$/);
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
    await expect(page.locator('#roomPin')).toHaveText(/^(?!0000)\d{4}$/);
    const pin = await page.locator('#roomPin').textContent();
    await phone.locator('#mpBtn').click();
    expect(await sizes(phone, '#lobby', phoneSizes), 'the phone: the way into a room').toEqual([]);
    await phone.setViewportSize({ width: 844, height: 390 });
    await phone.locator('#mpName').fill('Phone racer');
    await phone.locator('#mpPin').fill(pin);
    await expect(phone.locator('#roomCount')).toHaveText('2/12');
    await expect(page.locator('#roomCount')).toHaveText('2/12');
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

test('the portal switching chat off (CrazyGames disableChat) leaves no chat or voice of any kind, and nothing said shows', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'the same UI on every browser');
  const guest = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await guest.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
  await boot(page);
  await boot(guest);
  await page.locator('#mpBtn').click();
  await page.locator('#mpName').fill('Host');
  await page.locator('#mpCreate').click();
  await expect(page.locator('#roomPin')).toHaveText(/^(?!0000)\d{4}$/);
  await guest.locator('#mpBtn').click();
  await guest.locator('#mpName').fill('Guest');
  await guest.locator('#mpPin').fill(await page.evaluate(() => window.__game.mp.room.pin));
  await expect(page.locator('#roomCount')).toHaveText('2/12');
  await expect(page.locator('#chat.as-dock')).toBeVisible();
  await expect(page.locator('#voiceCtl')).toBeVisible();
  // the platform says no chat (as the SDK's settings would)
  await page.evaluate(() => window.__game._platformSettings({ muteAudio: false, disableChat: true }));
  for (const sel of ['#chat', '#chatPill', '#mpChatBtn', '#voiceCtl']) await expect(page.locator(sel), sel).toBeHidden();
  await guest.locator('#chatInput').fill('hello host');
  await guest.locator('#chatInput').press('Enter');
  await expect(guest.locator('#chatLog')).toContainText('hello host');
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__game.chat.items.some((it) => /hello host/.test(it.text)))).toBe(false);
  await expect(page.locator('#chatLog')).not.toContainText('hello host');
  // and back on, when the platform allows it again
  await page.evaluate(() => window.__game._platformSettings({ muteAudio: false, disableChat: false }));
  await expect(page.locator('#chat.as-dock')).toBeVisible();
  await expect(page.locator('#voiceCtl')).toBeVisible();
  await guest.close();
});

test('chat, quick chat with a thumb on the gas, the filter, and voice straight between the players', async ({ browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'Chrome’s fake microphone drives the voice');
  test.setTimeout(240_000);
  // (a browser per player, each with a fake microphone playing a tone)
  const opts = info.project.use.launchOptions || {};
  const launch = () => browser.browserType().launch({ ...opts, args: [...(opts.args || []), '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const [hb, pb] = await Promise.all([launch(), launch()]);
  const errors = [];
  try {
    const host = await (await hb.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 720 }, permissions: ['microphone'] })).newPage();
    const phone = await (await pb.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, permissions: ['microphone'] })).newPage();
    for (const p of [host, phone]) {
      p.on('pageerror', (e) => errors.push(e.message));
      await p.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
      await boot(p);
    }
    await host.locator('#mpBtn').click();
    await host.locator('#mpName').fill('Desk host');
    await host.locator('#mpCreate').click();
    await expect(host.locator('#roomPin')).toHaveText(/^(?!0000)\d{4}$/);
    await phone.locator('#mpBtn').click();
    await phone.locator('#mpName').fill('Phone racer');
    await phone.locator('#mpPin').fill(await host.evaluate(() => window.__game.mp.room.pin));
    await expect(phone.locator('#roomCount')).toHaveText('2/12');
    // multiplayer music is quieter (MP_MUSIC_DEFAULT: 3 bars, 30%), for voice chat; each racer has a colour of their own
    expect(await host.evaluate(() => window.__game.audio.volume.music)).toBe(MP_MUSIC_DEFAULT);
    const nameColors = await host.locator('#roomPlayers .pl-name').evaluateAll((els) => els.map((e) => e.style.color));
    expect(new Set(nameColors).size).toBe(2);
    // wide: docked beside the room; phone: a pill, and a bubble when a message comes
    await expect(host.locator('#chat.as-dock')).toBeVisible();
    await expect(phone.locator('#chat')).toBeHidden();
    await host.locator('#chatInput').fill('you b3nch0d, wait 2 min');
    await host.locator('#chatInput').press('Enter');
    await expect(phone.locator('#chatPeek')).toContainText('you *******, wait 2 min');
    // (on screen and on top: the room panel scrolls, and must not clip it)
    expect(await phone.evaluate(() => { const el = document.querySelector('#chatPeek'); const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= 0 && r.bottom <= innerHeight && el.contains(hit); })).toBe(true);
    await expect(phone.locator('#chatPillBadge')).toHaveText('1');
    await expect.poll(() => host.evaluate(() => window.__game.chat.items.at(-1))).toMatchObject({ state: 'sent', text: 'you *******, wait 2 min' });
    await phone.locator('#chatPill').tap();
    await expect(phone.locator('#chat.as-sheet')).toBeVisible();
    await phone.locator('#chatInput').fill('चलो भाई!');
    await phone.locator('#chatInput').press('Enter');
    await expect(host.locator('#chatLog')).toContainText('चलो भाई!');
    // over a dimmed screen; × closes it, and the tap doesn't fall through to the CHAT pill under it
    await expect(phone.locator('#chatScrim')).toBeVisible();
    await phone.locator('#chatClose').tap();
    await phone.waitForTimeout(500);
    await expect(phone.locator('#chat')).toBeHidden();
    await expect(phone.locator('#chatScrim')).toBeHidden();
    // a laptop window too small to dock the chat (or zoomed in): the top row stays on one line, with icons
    await host.setViewportSize({ width: 870, height: 722 });
    await expect.poll(() => host.evaluate(() => document.querySelector('.lobby-head').classList.contains('tight'))).toBe(true);
    expect(await host.evaluate(() => document.querySelector('#lobbyBack').getBoundingClientRect().height)).toBeLessThan(60);
    expect(await reachable(host, '#lobby')).toEqual([]);
    // …and the chat opens beside the room panel, not over it; a click outside closes it
    await host.locator('#chatPill').click();
    expect(await host.evaluate(() => document.querySelector('#chat').getBoundingClientRect().left >= document.querySelector('.lobby-panel').getBoundingClientRect().right - 1)).toBe(true);
    await host.mouse.click(200, 400);
    await expect(host.locator('#chat')).toBeHidden();
    await host.setViewportSize({ width: 1280, height: 720 });
    // voice: straight between the browsers, nothing through the race server while talking
    await host.locator('#voiceJoin').click();
    await phone.locator('#voiceJoin').tap();
    const connected = (p) => p.evaluate(() => { const v = window.__game.voice; return v.peers.size === 1 && [...v.peers.values()][0].state === 'connected'; });
    await expect.poll(() => connected(host), { timeout: 20_000 }).toBe(true);
    await expect.poll(() => connected(phone), { timeout: 20_000 }).toBe(true);
    const received = (p) => p.evaluate(async () => {
      const rep = await [...window.__game.voice.peers.values()][0].pc.getStats();
      let n = 0;
      rep.forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'audio') n = s.packetsReceived; });
      return n;
    });
    const before = [await received(host), await received(phone)];
    await host.waitForTimeout(2000);
    expect(await received(host)).toBeGreaterThan(before[0] + 50);
    expect(await received(phone)).toBeGreaterThan(before[1] + 50);
    // every room control, and the chat sheet, still fit the smallest phones with voice on
    for (const [width, height] of [[320, 568], [360, 640], [568, 320], [640, 360]]) {
      await phone.setViewportSize({ width, height });
      await phone.evaluate(() => new Promise(requestAnimationFrame));
      expect(await reachable(phone, '#lobby'), `the room at ${width}x${height}`).toEqual([]);
      await phone.locator('#chatPill').tap();
      expect(await reachable(phone, '#chat'), `the chat sheet at ${width}x${height}`).toEqual([]);
      await phone.locator('#chatClose').tap();
      await expect(phone.locator('#chat')).toBeHidden();
    }
    await phone.setViewportSize({ width: 390, height: 844 });
    // mute shows on the other side
    await phone.locator('#voiceMic').tap();
    await expect(host.locator('#roomPlayers .pl-voice.off')).toHaveCount(1);
    await phone.locator('#voiceMic').tap();
    await expect(host.locator('#roomPlayers .pl-voice.off')).toHaveCount(0);
    // the race: chat with the other thumb holding GAS (phones send no click for a second finger)
    await host.locator('[data-mp="laps"] [data-v="1"]').click();
    await host.locator('#mpStart').click();
    await Promise.all([host, phone].map((p) => p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 })));
    expect(await hudClashes(phone)).toEqual([]);
    const cdp = await phone.context().newCDPSession(phone);
    const centre = (sel) => phone.locator(sel).evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    const gas = await centre('#gasBtn');
    const tapWithGas = async (sel, id) => {
      const at = await centre(sel);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...gas, id: 1 }, { ...at, id }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ ...at, id }] });
    };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...gas, id: 1 }] });
    await tapWithGas('#hudChat', 2);
    await expect(phone.locator('#chat.as-pop')).toBeVisible();
    await tapWithGas('#chatQuick .chat-q:nth-child(2)', 3);
    await expect(phone.locator('#chat')).toBeVisible(); // (open, to read the replies)
    await expect(phone.locator('#chatLog')).toContainText('Nice drift!');
    expect(await phone.evaluate(() => window.__game.input.throttle)).toBe(1);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await phone.locator('#chatClose').tap();
    await expect(phone.locator('#chat')).toBeHidden();
    await expect(host.locator('#chatFeed')).toContainText('Nice drift!');
    await expect(host.locator('.name-tag .tag-say.show')).toHaveText('Nice drift!');
    // a keyboard: T to type, Enter to send, and the auto drives again
    await host.keyboard.press('t');
    await host.keyboard.type('catch me');
    expect(await host.evaluate(() => window.__game.input.throttle)).toBe(0);
    await host.keyboard.press('Enter');
    // sent: the box stays open with it in, and the keys drive the auto again
    await expect(host.locator('#chat.as-pop')).toBeVisible();
    await expect(host.locator('#chatLog')).toContainText('catch me');
    await host.keyboard.down('ArrowUp');
    await expect.poll(() => host.evaluate(() => window.__game.input.throttle)).toBe(1);
    await host.keyboard.up('ArrowUp');
    await expect(phone.locator('#chatFeed')).toContainText('catch me');
    expect(await connected(host)).toBe(true); // (voice carries on into the race)
    expect(errors).toEqual([]);
  } finally {
    await hb.close();
    await pb.close();
  }
});

test('a friends’ race is called a minute after the winner: the others hear how long they have, then TIME UP and this race’s results, never pulled mid-lap into the next one', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two real browsers through the real relay');
  test.setTimeout(240_000);
  const guestContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 800 } });
  const guest = await guestContext.newPage();
  const errors = [];
  guest.on('pageerror', (e) => errors.push(e.message));
  await guest.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
  try {
    await boot(page);
    await boot(guest);
    await page.locator('#mpBtn').click();
    await page.locator('#mpName').fill('Host');
    await page.locator('#mpCreate').click();
    await expect(page.locator('#roomPin')).toHaveText(/^(?!0000)\d{4}$/);
    const pin = await page.locator('#roomPin').textContent();
    await guest.locator('#mpBtn').click();
    await guest.locator('#mpName').fill('Guest');
    await guest.locator('#mpPin').fill(pin);
    await expect(page.locator('#roomCount')).toHaveText('2/12');
    await page.locator('[data-mp="laps"] [data-v="1"]').click();
    await page.locator('#mpStart').click();
    await Promise.all([page, guest].map((p) => p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 })));
    const race = await page.evaluate(() => window.__game.net.id);
    // what the host is told, as it happens
    await page.evaluate(() => {
      const g = window.__game;
      window.__said = [];
      const note = g.notify.bind(g);
      g.notify = (n) => (window.__said.push(n.text), note(n));
      const toast = g.hud.toast.bind(g.hud);
      g.hud.toast = (text, cls) => (window.__said.push(text), toast(text, cls));
    });
    // the guest wins: the host, still racing, hears how long they have
    await expect.poll(() => guest.evaluate(() => window.__game.race.time), { timeout: 30_000 }).toBeGreaterThan(16);
    await guest.evaluate(() => {
      const g = window.__game;
      g.player.progress = g.track.length + 1;
    });
    await expect.poll(() => page.evaluate(() => window.__said.find((t) => /takes 1st place/.test(t)))).toMatch(/^Guest takes 1st place — (59|60) s left to finish$/);
    // ten seconds before the minute is up, a word; then TIME UP and this race's results
    await expect.poll(() => page.evaluate(() => window.__said.includes('10 SECONDS LEFT!')), { timeout: 60_000 }).toBe(true);
    expect(await page.evaluate(() => window.__game.state)).toBe('race');
    await expect(page.locator('#results')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#resultTitle')).toHaveText('TIME UP!');
    expect(await page.evaluate(() => window.__game.net.id)).toBe(race);
    await expect(page.locator('#resultsTable tr.me')).toContainText('DNF');
    await expect(page.locator('#resultSub')).toHaveText('Out of time — rematch!');
    await expect(page.locator('#rwList')).toContainText('Out of time');
    expect(errors).toEqual([]);
  } finally {
    await guestContext.close();
  }
});
