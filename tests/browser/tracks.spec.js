import { test, expect, boot, capture, reachable, SCREEN_SIZES } from './helpers.js';

// Tracks are bought one by one with Rush points (src/track/layouts/index.js
// TRACK_PRICES): a city's first comes with it, the next is for sale, the
// ones after it wait. The home screen's track row picks the next race's.

const row = (page) => page.locator('#trackTabs');
/** Boot with no ?track= pin, so the track row decides (as for a player). */
const bootFree = (page, query = '') => boot(page, `track=&${query}`);

test('tracks unlock one by one: a new player has one, buys the next, races the one picked, and keeps it after a reload', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'menu, purchase and race flow');
  await bootFree(page);
  await page.evaluate(() => { window.__game.settings.laps = 1; });
  // a new player: Cyber City, then NH-48 for sale, Mahipalpur waiting for it
  await expect(row(page).locator('button')).toHaveCount(3);
  await expect(row(page).locator('[data-v=cyber]')).toHaveClass(/\bon\b/);
  await expect(row(page).locator('[data-v=nh48]')).toHaveClass(/track-next/);
  await expect(row(page).locator('[data-v=nh48] .tr-price')).toHaveText('1,500');
  await expect(row(page).locator('[data-v=mahipalpur]')).toHaveClass(/track-locked/);
  await expect(row(page).locator('[data-v=mahipalpur] .tr-price')).toBeHidden();
  await expect(page.locator('#menuGoal')).toContainText('NH-48');
  // Mahipalpur's box says NH-48 comes first, and takes the player there
  await row(page).locator('[data-v=mahipalpur]').click();
  await expect(page.locator('#cityUnlock')).toBeVisible();
  await expect(page.locator('#cityUnlockNote')).toContainText('NH-48 comes first');
  await page.locator('#cityUnlockBuy').click();
  await expect(page.locator('#cityUnlockTitle')).toHaveText('UNLOCK NH-48');
  await expect(page.locator('#cityUnlockBuy')).toBeDisabled(); // (no points yet)
  await expect(page.locator('#cityUnlockNote')).toContainText('Earn 1,500 more points');
  await page.locator('#cityUnlockBack').click();
  await expect(page.locator('#cityUnlock')).toBeHidden();
  // a locked track can't be raced by tapping it and pressing START
  expect(await page.evaluate(() => window.__game.settings.track)).toBe('cyber');
  // with the points: bought, picked, and the one after it goes on sale
  await page.evaluate(() => { const g = window.__game; g.profile.add(4000); g._refreshWallet(); });
  await expect(row(page).locator('[data-v=nh48]')).toHaveClass(/track-ready/);
  await row(page).locator('[data-v=nh48]').click();
  await page.locator('#cityUnlockBuy').click();
  await expect(page.locator('#cityUnlock')).toBeHidden();
  await expect(row(page).locator('[data-v=nh48]')).toHaveClass(/\bon\b/);
  await expect(row(page).locator('[data-v=mahipalpur] .tr-price')).toHaveText('2,500');
  await expect(page.locator('#notifyTitle')).toHaveText('TRACK UNLOCKED!');
  expect(await page.evaluate(() => window.__game.profile.points)).toBe(2500);
  await capture(page, info, 'track-row-bought');
  // START races the pick; the cup then offers the one not raced yet
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  expect(await page.evaluate(() => window.__game.track.layout.id)).toBe('nh48');
  await page.evaluate(() => { const g = window.__game; g.player.progress = g.track.length + 1; });
  await expect(page.locator('#results')).toBeVisible();
  await expect(page.locator('#againBtn')).toHaveText(/^NEXT RACE 2\/3/);
  await expect(page.locator('#againBtn .again-track')).toHaveText('Cyber City');
  await capture(page, info, 'track-next-race');
  if (await page.locator('#upPopLater').isVisible()) await page.locator('#upPopLater').click();
  await page.locator('#againBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  expect(await page.evaluate(() => window.__game.track.layout.id)).toBe('cyber');
  // bought for good
  const points = await page.evaluate(() => window.__game.profile.points);
  await bootFree(page);
  expect(await page.evaluate(() => window.__game.profile.ownedTracks('gurugram'))).toEqual(['cyber', 'nh48']);
  expect(await page.evaluate(() => window.__game.profile.points)).toBe(points);
  await expect(row(page).locator('[data-v=nh48]')).not.toHaveClass(/track-locked/);
});

test('Delhi comes with Jantar Mantar only, and a player who bought it before keeps all five', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'menu and save flow');
  await bootFree(page);
  await page.evaluate(() => { const g = window.__game; g.profile.add(5000); g._refreshWallet(); });
  await page.locator('#menu [data-opt=city] [data-v=delhi]').click();
  await expect(page.locator('#cityUnlockDescription')).toContainText('Jantar Mantar comes with it');
  await page.locator('#cityUnlockBuy').click();
  await expect(page.locator('#loading')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__game.track.layout.id)).toBe('sansad');
  await expect(row(page).locator('button')).toHaveCount(5);
  await expect(row(page).locator('[data-v=sansad]')).toHaveClass(/\bon\b/);
  for (const id of ['cp', 'kartavya', 'redfort', 'cpc']) await expect(row(page).locator(`[data-v=${id}]`)).toHaveClass(/track-locked/);
  await expect(row(page).locator('[data-v=cp] .tr-price')).toHaveText('2,000');
  await capture(page, info, 'delhi-track-row');
  // a save from before tracks were sold one by one, that had bought Delhi
  await page.evaluate(() => {
    const g = window.__game;
    g.profile.store('profile', { v: 3, points: 10, cities: ['gurugram', 'delhi'], cityPurchases: { delhi: { price: 5000, at: Date.UTC(2026, 9, 20) } } });
    g.profile.store('settings', { city: 'delhi', track: 'redfort' });
  });
  await bootFree(page);
  expect(await page.evaluate(() => window.__game.profile.ownedTracks('delhi'))).toEqual(['sansad', 'cp', 'kartavya', 'redfort', 'cpc']);
  expect(await page.evaluate(() => window.__game.profile.ownedTracks('gurugram'))).toEqual(['cyber']);
  expect(await page.evaluate(() => window.__game.track.layout.id)).toBe('redfort'); // (the track picked last)
  await expect(row(page).locator('.track-locked')).toHaveCount(0);
  await expect(row(page).locator('[data-v=redfort]')).toHaveClass(/\bon\b/);
});

for (const touch of [false, true]) {
  test(`Delhi's five tracks fit every ${touch ? 'touch' : 'mouse'} screen`, async ({ browser }, info) => {
    // (one line, two on a 320 px phone; Gurugram's home is in responsive.spec's "every menu fits every screen")
    test.skip(info.project.name !== 'chromium', 'one engine walks every size');
    const context = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 720 }, hasTouch: touch, isMobile: touch });
    const page = await context.newPage();
    try {
      await bootFree(page);
      await page.evaluate(() => { const g = window.__game; g.profile.add(7000); g.profile.unlockCity('delhi'); g.profile.unlockTrack('cp'); g._refreshWallet(); });
      await page.locator('#menu [data-opt=city] [data-v=delhi]').click();
      await expect(page.locator('#loading')).toBeHidden();
      await expect(row(page).locator('button')).toHaveCount(5);
      const problems = [];
      for (const [width, height] of SCREEN_SIZES) {
        await page.setViewportSize({ width, height });
        await expect.poll(() => page.evaluate(() => window.__game.width)).toBe(width);
        await page.evaluate(() => { window.__game.clearNotes(); return new Promise(requestAnimationFrame); });
        await page.evaluate(() => new Promise(requestAnimationFrame));
        const bad = await reachable(page, '#menu');
        // and no track button squashed: about as tall as the city switch's
        // (as drawn: the home scales its whole dock down on short screens)
        const squashed = await page.evaluate(() => {
          const city = document.querySelector('.home-city .city-tabs button').getBoundingClientRect().height;
          return [...document.querySelectorAll('#trackTabs button')].filter((b) => b.getBoundingClientRect().height < city * 0.85).map((b) => b.dataset.v);
        });
        if (bad.length || squashed.length) problems.push({ size: `${width}x${height}`, bad, squashed });
        if (width === 390 || width === 844 || width === 1280) await capture(page, info, `delhi-track-row-${touch ? 'touch' : 'mouse'}-${width}x${height}`);
      }
      expect(problems).toEqual([]);
    } finally {
      await context.close();
    }
  });
}

test('a host offers only their own tracks; Random races one of them, and a friend races what the host bought', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two real browsers through the real relay');
  test.setTimeout(240_000);
  const guestContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 800 } });
  const guest = await guestContext.newPage();
  const errors = [];
  guest.on('pageerror', (e) => errors.push(e.message));
  await guest.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
  const raceOn = async () => {
    await Promise.all([page, guest].map((p) => p.waitForFunction(() => window.__game.state === 'race' || window.__game.state === 'countdown', null, { timeout: 60_000 })));
    return Promise.all([page, guest].map((p) => p.evaluate(() => window.__game.track.layout.id)));
  };
  const backToRoom = async () => {
    for (const p of [page, guest]) await p.evaluate(() => { const g = window.__game; g.mp.retire(); g.enterLobby(); });
    await expect.poll(() => page.evaluate(() => window.__game.mp.room.phase)).toBe('lobby');
    await expect(page.locator('#mpStart')).toBeVisible();
  };
  try {
    await bootFree(page);
    await bootFree(guest);
    await page.locator('#mpBtn').click();
    await page.locator('#mpName').fill('Host');
    await page.locator('#mpCreate').click();
    // (the PIN field holds a placeholder, 0000, until the room is there)
    await expect(page.locator('#lobbyRoom')).toBeVisible();
    await expect(page.locator('#roomPin')).toHaveText(/^(?!0000)\d{4}$/);
    const pin = await page.locator('#roomPin').textContent();
    await guest.locator('#mpBtn').click();
    await guest.locator('#mpName').fill('Friend');
    await guest.locator('#mpPin').fill(pin);
    await expect(page.locator('#roomCount'), await guest.locator('#mpMsg').textContent().catch(() => '')).toHaveText('2/8');
    // the host owns Cyber City only: the others carry a lock, and tapping one shows its price
    const seg = page.locator('#mpTrackSeg');
    await expect(seg.locator('[data-v=nh48]')).toHaveClass(/track-locked/);
    await expect(seg.locator('[data-v=mahipalpur]')).toHaveClass(/track-locked/);
    await expect(seg.locator('[data-v=cyber]')).not.toHaveClass(/track-locked/);
    await expect(seg.locator('[data-v=random]')).not.toHaveClass(/track-locked/);
    await seg.locator('[data-v=mahipalpur]').click();
    await expect(page.locator('#cityUnlockTitle')).toHaveText('UNLOCK MAHIPALPUR');
    await page.locator('#cityUnlockBack').click();
    expect(await page.evaluate(() => window.__game.mp.room.settings.track)).toBe('random');
    await capture(page, info, 'lobby-track-locks');
    // Random: one of the host's (Cyber City is all they have)
    await page.locator('[data-mp="laps"] [data-v="1"]').click();
    await page.locator('#mpStart').click();
    expect(await raceOn()).toEqual(['cyber', 'cyber']);
    await backToRoom();
    // the host buys NH-48 in the room: the room races it, and the friend (who doesn't own it) races it too
    await page.evaluate(() => { const g = window.__game; g.profile.add(1500); g._refreshWallet(); });
    await seg.locator('[data-v=nh48]').click();
    await page.locator('#cityUnlockBuy').click();
    await expect.poll(() => guest.evaluate(() => window.__game.mp.room.settings.track)).toBe('nh48');
    await expect(seg.locator('[data-v=nh48]')).not.toHaveClass(/track-locked/);
    expect(await guest.evaluate(() => window.__game.profile.ownsTrack('nh48'))).toBe(false);
    await page.locator('#mpStart').click();
    expect(await raceOn()).toEqual(['nh48', 'nh48']);
    // racing a host's track online never unlocks it for the friend
    expect(await guest.evaluate(() => window.__game.profile.ownsTrack('nh48'))).toBe(false);
    expect(errors).toEqual([]);
  } finally {
    await guestContext.close();
  }
});

test('Mumbai online: the room races Marine Drive, with no Random to pick from one track', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two real browsers through the real relay');
  test.setTimeout(240_000);
  const guestContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 800 } });
  const guest = await guestContext.newPage();
  const errors = [];
  guest.on('pageerror', (e) => errors.push(e.message));
  page.on('pageerror', (e) => errors.push(e.message));
  await guest.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
  try {
    await bootFree(page);
    await bootFree(guest);
    // the host has unlocked Mumbai; the friend hasn't
    await page.evaluate(() => { const g = window.__game; g.profile.add(6000); g.profile.unlockCity('mumbai'); g._refreshWallet(); });
    await page.locator('#mpBtn').click();
    await page.locator('#mpName').fill('Host');
    await page.locator('#mpCreate').click();
    await expect(page.locator('#lobbyRoom')).toBeVisible();
    await expect(page.locator('#roomPin')).toHaveText(/^(?!0000)\d{4}$/);
    const pin = await page.locator('#roomPin').textContent();
    await guest.locator('#mpBtn').click();
    await guest.locator('#mpName').fill('Friend');
    await guest.locator('#mpPin').fill(pin);
    await expect(page.locator('#roomCount')).toHaveText('2/8');
    // (this server has Mumbai: the city is offered)
    const city = page.locator('[data-mp="city"] [data-v="mumbai"]');
    await expect(city).toBeVisible();
    await city.click();
    await expect.poll(() => guest.evaluate(() => window.__game.mp.room.settings)).toMatchObject({ city: 'mumbai', track: 'marine' });
    // one track: no Random, Marine Drive picked
    const seg = page.locator('#mpTrackSeg');
    await expect(seg.locator('[data-v=random]')).toHaveCount(0);
    await expect(seg.locator('[data-v=marine]')).toHaveClass(/\bon\b/);
    await expect(guest.locator('#mpTrackSeg [data-v=random]')).toHaveCount(0);
    await page.locator('[data-mp="laps"] [data-v="1"]').click();
    await page.locator('#mpStart').click();
    await Promise.all([page, guest].map((p) => p.waitForFunction(() => window.__game.state === 'race' || window.__game.state === 'countdown', null, { timeout: 90_000 })));
    expect(await Promise.all([page, guest].map((p) => p.evaluate(() => window.__game.track.layout.id)))).toEqual(['marine', 'marine']);
    // racing it online doesn't unlock Mumbai for the friend
    expect(await guest.evaluate(() => window.__game.profile.ownsCity?.('mumbai') ?? window.__game.profile.cities.has('mumbai'))).toBe(false);
    expect(errors).toEqual([]);
  } finally {
    await guestContext.close();
  }
});
