import { test, expect, boot, capture, checkpointRendering, expectInViewport, INDONESIA, THAILAND } from './helpers.js';

// (the Indonesian auto and the Thai tuk-tuk are in the garage only where their countries' files are: helpers.js)
const AUTOS = 8 + (INDONESIA ? 1 : 0) + (THAILAND ? 1 : 0);

test('all liveries, sound controls, challenge dialog and setup options remain usable', async ({ page }, info) => {
  test.skip(!['chromium', 'webkit'].includes(info.project.name), 'UI integration across both desktop engines');
  await boot(page);
  const ids = [];
  for (let i = 0; i < AUTOS; i++) {
    ids.push(await page.evaluate(() => window.__game.fleet[window.__game.settings.livery].livery.id));
    if (info.project.name === 'chromium') await capture(page, info, `auto-${i}`);
    await page.locator('#nextAuto').click();
  }
  expect(new Set(ids).size).toBe(AUTOS);
  expect(await page.evaluate(() => window.__game.settings.livery)).toBe(0);
  await page.locator('#prevAuto').click();
  // (back round to the last one shown; its place in the list is further on, past the events' prizes)
  expect(await page.evaluate(() => window.__game.fleet[window.__game.settings.livery].livery.id)).toBe(ids[AUTOS - 1]);
  await page.locator('#nextAuto').click();
  await page.locator('#setupBtn').click();
  for (const [key, values] of Object.entries({ laps: ['1', '3', '5'], difficulty: ['easy', 'normal', 'hard'], time: ['morning', 'night', 'sunset'], weather: ['rain', 'clear'] })) {
    for (const value of values) {
      await page.locator(`[data-opt="${key}"] [data-v="${value}"]`).click();
      await expect.poll(() => page.evaluate(key => String(window.__game.settings[key]), key)).toBe(value);
    }
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('#setupBtn')).toBeFocused();
  await page.locator('#settingsBtn').click();
  for (const kind of ['Music', 'Effects']) {
    for (let i = 0; i < 12; i++) await page.getByRole('button', { name: `${kind} quieter` }).click();
    expect(await page.locator(`[data-vol="${kind === 'Music' ? 'music' : 'sfx'}"] output`).textContent()).toBe('0%');
    for (let i = 0; i < 12; i++) await page.getByRole('button', { name: `${kind} louder` }).click();
    expect(await page.locator(`[data-vol="${kind === 'Music' ? 'music' : 'sfx'}"] output`).textContent()).toBe('100%');
  }
  for (const tab of ['Keyboard', 'Controller', 'Touch']) {
    await page.getByRole('tab', { name: tab, exact: true }).click();
    await expect(page.getByRole('tab', { name: tab, exact: true })).toHaveAttribute('aria-selected', 'true');
  }
  await page.locator('#setDone').click();
  await page.keyboard.press('m');
  expect(await page.evaluate(() => window.__game.audio.muted)).toBe(true);
  await page.reload();
  await page.waitForFunction(() => window.__game?.booted);
  await checkpointRendering(page);
  expect(await page.evaluate(() => window.__game.audio.muted)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#chalChip').click();
  await expect(page.locator('#chalPop')).toBeVisible();
  await expect(page.locator('#chalPopList .chal-row')).toHaveCount(3);
  await expectInViewport(page, '#chalPopClose');
  await capture(page, info, 'challenges-phone');
  await page.locator('#chalPopClose').click();
  await expect(page.locator('#startBtn')).toBeVisible();
});

test('a country with its own auto: the home turns to it with the coins for it, to buy; short of them the player keeps theirs', async ({ page }, info) => {
  test.skip(!THAILAND || info.project.name !== 'chromium', 'one browser is enough; needs Bangkok');
  await boot(page);
  const now = () => page.evaluate(() => { const g = window.__game; return { auto: g.fleet[g.settings.livery].livery.id, city: g.settings.city, points: g.profile.points }; });
  const price = await page.evaluate(() => window.__game.fleet.find((v) => v.livery.id === 'tuktuk').livery.price);
  expect(price).toBeGreaterThan(0);
  const to = (country) => page.evaluate((c) => window.__game._pickCountry(c), country);
  // no coins: their own auto stays, START ready, and a line says how far off the tuk-tuk is
  await to('th');
  await expect.poll(now).toMatchObject({ auto: 'classic', city: 'bangkok' });
  await expect(page.locator('#startBtn')).toBeVisible();
  await expect(page.locator('#unlockBtn')).toBeHidden();
  await to('in');
  // enough: the tuk-tuk is out on the home, its price on UNLOCK
  await page.evaluate((n) => { window.__game.profile.add(n); window.__game._refreshWallet(); }, price);
  await to('th');
  await expect.poll(now).toMatchObject({ auto: 'tuktuk', city: 'bangkok' });
  await expect(page.locator('#unlockBtn')).toBeVisible();
  await expect(page.locator('#notifyTitle')).toHaveText('BANGKOK SAI FAH?', { timeout: 9000 });
  await capture(page, info, 'tuk-tuk-offered');
  // not wanted: an arrow away, and leaving Thailand brings back the auto from before
  await to('in');
  await expect.poll(now).toMatchObject({ auto: 'classic' });
  // already in Bangkok (a visit that starts there): a tap on its track offers it, once
  await to('th');
  await page.evaluate(() => { const g = window.__game; g.pickLivery(0); g.autoOffered.clear(); });
  const card = page.locator('#trackTabs button').first();
  await card.click();
  await expect.poll(now).toMatchObject({ auto: 'tuktuk' });
  await page.locator('#prevAuto').click();
  await page.evaluate(() => window.__game.pickLivery(0));
  await card.click();
  await expect.poll(now).toMatchObject({ auto: 'classic' });
  // bought: theirs, and START is back
  await to('in');
  await to('th');
  await page.locator('#unlockBtn').click();
  await expect(page.locator('#startBtn')).toBeVisible();
  expect(await page.evaluate(() => window.__game.profile.owns('tuktuk'))).toBe(true);
  expect((await now()).points).toBe(0);
});

test('both city cups finish, pay once and start a fresh cup', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'full cup transition integration');
  await boot(page);
  await page.evaluate(() => { const g = window.__game; g.params.delete('track'); g.settings.laps = 1; });
  // a cup is a race for each track owned in its city, at least three: a new
  // player's Gurugram Cup is three races of Cyber City; Delhi with every
  // track bought is five, one on each (Sansad, NDLS, Kartavya, Red Fort, CP)
  for (const [city, races, distinct] of [['gurugram', 3, 1], ['delhi', 5, 5]]) {
    if (city === 'delhi') {
      await page.locator('#menuBtn').click();
      await page.evaluate(() => { const g = window.__game; g.profile.add(12000); g._refreshWallet(); });
      await page.locator('#menu [data-opt="city"] [data-v="delhi"]').click();
      await page.locator('#cityUnlockBuy').click();
      await expect(page.locator('#loading')).toBeHidden();
      await page.evaluate(() => {
        const g = window.__game;
        g.profile.add(26400);
        for (const id of ['cp', 'kartavya', 'redfort', 'cpc']) g.profile.unlockTrack(id);
        g._showCity();
      });
    }
    await page.locator('#startBtn').click();
    const tracks = new Set();
    for (let race = 1; race <= races; race++) {
      await page.waitForFunction(() => window.__game.state === 'race');
      tracks.add(await page.evaluate(() => window.__game.track.layout.id));
      await page.evaluate(() => { const g = window.__game; g.player.progress = g.track.length + 1; });
      await expect(page.locator('#results')).toBeVisible();
      expect(await page.evaluate(() => window.__game.cup.race)).toBe(race);
      if (await page.locator('#upPopLater').isVisible()) await page.locator('#upPopLater').click();
      if (race < races) await page.locator('#againBtn').click();
    }
    expect(tracks.size).toBe(distinct);
    await expect(page.locator('#againBtn')).toHaveText(/^NEW CUP/);
    await expect(page.locator('#rwList')).toContainText(/cup/i);
    expect(await page.evaluate(() => window.__game.cup.over)).toBe(true);
    const balance = await page.evaluate(() => window.__game.profile.points);
    await page.evaluate(() => window.__game._showResults());
    expect(await page.evaluate(() => window.__game.profile.points)).toBe(balance);
    await capture(page, info, `${city}-cup-results`);
  }
  await page.locator('#againBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  expect(await page.evaluate(() => window.__game.cup.race)).toBe(0);
});

test('controller menu focus, shoulder selection, settings and driving connect end to end', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'simulated standard gamepad integration');
  await page.addInitScript(() => {
    window.__qaButtons = [];
    Object.defineProperty(navigator, 'getGamepads', { value: () => [{ connected: true, index: 0, id: 'QA Standard Controller', mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: window.__qaButtons.includes(i), value: window.__qaButtons.includes(i) ? 1 : 0 })) }] });
  });
  await boot(page);
  const press = async button => {
    await page.evaluate(button => { window.__qaButtons = [button]; }, button);
    await page.waitForFunction(button => window.__game.input.pads.held.has(button), button);
    await page.evaluate(() => { window.__qaButtons = []; });
    await page.waitForFunction(() => window.__game.input.pads.held.size === 0);
  };
  await press(0);
  await expect(page.locator('#startBtn')).toBeFocused();
  expect(await page.evaluate(() => window.__game.state)).toBe('menu');
  await press(5);
  expect(await page.evaluate(() => window.__game.settings.livery)).toBe(1);
  await press(9);
  await expect(page.locator('#settings')).toBeVisible();
  await press(1);
  await expect(page.locator('#settings')).toBeHidden();
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  await page.evaluate(() => { window.__qaButtons = [7]; });
  await expect.poll(() => page.evaluate(() => window.__game.player.speed)).toBeGreaterThan(3);
  await page.evaluate(() => { window.__qaButtons = []; });
  await press(9);
  await expect(page.locator('#pause')).toBeVisible();
});

test('sound assets decode, platform mute works and all four cameras render', async ({ page }, info) => {
  test.skip(!['chromium', 'webkit'].includes(info.project.name), 'audio and camera integration');
  await boot(page, 'quality=full&dpr=1');
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  await page.evaluate(async () => { await window.__game.audio.samplesReady; });
  // (gunfire, metal and glass come in a second batch, fetched at the green light: AudioEngine.loadMore;
  // on a slow load it lands after the first, so wait for it rather than race it)
  await page.waitForFunction(() => Object.keys(window.__game.audio.samples).length >= 8, null, { timeout: 30_000 }).catch(() => {});
  expect(await page.evaluate(() => Object.keys(window.__game.audio.samples).sort())).toEqual(['coins', 'coins-big', 'glass', 'guns', 'impacts', 'metal-hits', 'nitro-loop', 'tyre-loop']);
  await page.evaluate(() => window.__game.audio.setPlatformMuted(true));
  expect(await page.evaluate(() => window.__game.audio.silent)).toBe(true);
  await page.evaluate(() => window.__game.audio.setPlatformMuted(false));
  expect(await page.evaluate(() => window.__game.audio.silent)).toBe(false);
  // Normal (the default), High, Roof, Low, and round again
  for (const mode of [1, 2, 3, 0, 1]) {
    expect(await page.evaluate(() => window.__game.chase.mode)).toBe(mode);
    await capture(page, info, `camera-${mode}`);
    await page.keyboard.press('c');
  }
  expect(await page.evaluate(() => window.__game.settings.camera)).toBe(2); // (kept for next time)
  await page.locator('#pauseBtn').click();
  await page.locator('#resumeBtn').click();
  expect(await page.evaluate(() => window.__game.paused)).toBe(false);
});

test('blocked optional services still allow offline racing and WebGL failure is explained', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'fault injection');
  await page.route(/sdk\.crazygames|crazygames.*sdk|\/music\/|\/sfx\//, route => route.abort());
  await boot(page);
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  await page.keyboard.down('ArrowUp');
  await expect.poll(() => page.evaluate(() => window.__game.player.speed)).toBeGreaterThan(3);
  await page.keyboard.up('ArrowUp');
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
    };
  });
  await page.reload();
  await expect(page.locator('#loadText')).toContainText('Something went wrong');
  await expect(page.locator('#loading')).toBeVisible();
});

test('public pages and manifest assets load without missing local links', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'chromium', 'static production pages');
  for (const name of ['how-to-play', 'autos', 'about', 'contact', 'privacy', 'terms']) {
    const response = await page.goto(`/${name}.html`);
    expect(response.status()).toBe(200);
    await expect(page.locator('h1')).toBeVisible();
    const links = await page.locator('[href], img[src], script[src]').evaluateAll(elements => elements.map(e => e.getAttribute('href') || e.getAttribute('src')).filter(s => s && !/^(https?:|mailto:|#|data:)/.test(s)));
    for (const link of new Set(links)) expect((await request.get(new URL(link, page.url()).href)).status(), `${name}: ${link}`).toBe(200);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name).toBe(true);
  }
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  for (const icon of manifest.icons) expect((await request.get('/' + icon.src.replace(/^\//, ''))).status()).toBe(200);
});
