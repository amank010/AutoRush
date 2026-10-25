import { test, expect, boot, capture } from './helpers.js';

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
