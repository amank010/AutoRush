import { test, expect, boot, capture, checkpointRendering, expectInViewport } from './helpers.js';
import { CITIES } from '../../src/track/cities.js';

test('loads the real WebGL city and walks through setup, garage, and racing', async ({ page }, info) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await boot(page);
  await capture(page, info, 'home');
  await page.locator('#setupBtn').click();
  await page.locator('[data-opt="laps"] [data-v="1"]').click();
  await page.locator('[data-opt="difficulty"] [data-v="easy"]').click();
  await page.locator('#setupDone').click();
  await expect(page.locator('#setupSummary')).toContainText('1 lap');
  await page.locator('#upgradeBtn').click();
  await expect(page.locator('#garage')).toBeVisible();
  await capture(page, info, 'garage');
  await page.locator('#garBack').click();
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game?.state === 'race');
  await page.keyboard.down('ArrowUp');
  await expect.poll(() => page.evaluate(() => window.__game.player.speed)).toBeGreaterThan(3);
  await page.keyboard.up('ArrowUp');
  await capture(page, info, 'race');
  await page.locator('#pauseBtn').click();
  await expect(page.locator('#pause')).toBeVisible();
  await page.locator('#pauseSettingsBtn').click();
  await expect(page.locator('#settings')).toBeVisible();
  await page.locator('#setDone').click();
  await page.locator('#quitBtn').click();
  await expect(page.locator('#startBtn')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the loading screen names a grand prix from every city at random, a different one each reload', async ({ page }) => {
  const all = CITIES.map((c) => c.grandPrix);
  const seen = [];
  await page.goto('/?home=1&nodaily=1&track=cyber&quality=lite&dpr=0.5');
  for (let k = 0; k < 6; k++) {
    if (k) await page.reload();
    seen.push(await page.locator('#loadCity').textContent());
  }
  for (const name of seen) expect(all).toContain(name);
  for (let k = 1; k < seen.length; k++) expect(seen[k], 'never the same twice running').not.toBe(seen[k - 1]);
  // and the game, once loaded, still names the city it is in under the menu's logo
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await expect(page.locator('#menu .logo-sub')).toHaveText('GURUGRAM GRAND PRIX');
});

test('the loading screen plays the race clip behind the logo: the tall cut on an upright screen, paused while the game is up', async ({ page }) => {
  await page.goto('/?home=1&nodaily=1&track=cyber&quality=lite&dpr=0.5');
  const clip = page.locator('#loadVideo');
  const upright = await page.evaluate(() => innerHeight > innerWidth);
  const cut = upright ? 'video/intro2-tall' : 'video/intro2-wide';
  const hevc = await clip.evaluate((el) => !!el.canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"'));
  await expect(clip).toHaveAttribute('src', hevc ? `${cut}.hevc.mp4` : `${cut}.mp4`);
  // sent for from the head, ahead of the stylesheet and the game's code, then put in the loader
  expect(await page.evaluate(() => window.__loadClip?.video === document.querySelector('#loading > video#loadVideo'))).toBe(true);
  expect(await page.locator('#loadVideo').count()).toBe(1);
  expect(await clip.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
  // over plain black, not the purple gradient (it turned the clip lilac)
  const backdrop = () => page.locator('#loading').evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).backgroundImage]);
  expect(await backdrop()).toEqual(['rgb(0, 0, 0)', 'none']);
  // every copy stays about this size: they download while the game does
  // (CrazyGames allows 20 MB up to the first race on phones)
  for (const [file, cap] of [['intro2-tall.hevc.mp4', 2.5e6], ['intro2-tall.mp4', 3.6e6], ['intro2-wide.hevc.mp4', 3.5e6], ['intro2-wide.mp4', 6e6]]) {
    const res = await page.request.get(`/video/${file}`);
    expect(res.ok(), file).toBe(true);
    expect((await res.body()).length, `${file} size`).toBeLessThan(cap);
  }
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await expect.poll(() => clip.evaluate((el) => el.paused), 'paused once the game is up').toBe(true);
  // a city switch brings the loader back and the clip carries on, faded well
  // down so the logo leads (where this browser plays H.264: Playwright's own
  // Chromium has none)
  if (await clip.evaluate((el) => !!el.canPlayType('video/mp4; codecs="avc1.640028"'))) {
    await page.evaluate(() => document.getElementById('loading').classList.remove('hidden'));
    await expect.poll(() => clip.evaluate((el) => !el.paused && el.classList.contains('on'))).toBe(true);
    await expect.poll(() => clip.evaluate((el) => +getComputedStyle(el).opacity)).toBeLessThanOrEqual(0.3);
    await page.evaluate(() => document.getElementById('loading').classList.add('hidden'));
    await expect.poll(() => clip.evaluate((el) => el.paused)).toBe(true);
  }
  // an HEVC copy that won't play hands over to the H.264 one
  await page.route('**/*.hevc.mp4', (route) => route.fulfill({ status: 404, body: '' }));
  await page.reload();
  await expect(clip).toHaveAttribute('src', `${cut}.mp4`);
  // no clip for someone who asked for less motion, and the loader keeps its gradient
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('#loadCity')).not.toBeEmpty();
  await expect(clip).toHaveCount(0);
  expect((await backdrop())[1]).toContain('radial-gradient');
});

test('keyboard buttons and settings focus work without accidentally starting a race', async ({ page }) => {
  await boot(page);
  await page.locator('#nextAuto').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.__game.settings.livery)).toBe(1);
  expect(await page.evaluate(() => window.__game.state)).toBe('menu');
  await page.locator('#settingsBtn').click();
  await expect(page.getByRole('button', { name: 'Music quieter' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#setDone')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Music quieter' })).toBeFocused();
  await page.getByRole('button', { name: 'Music quieter' }).click();
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  await page.locator('#rumbleSeg [data-v="0"]').click();
  // (on a phone the sound and the camera are a page of their own: General)
  const general = page.getByRole('tab', { name: 'General', exact: true });
  if (await general.isVisible()) await general.click();
  // the view behind the auto: Normal by default, High picked here
  await expect(page.locator('#camSeg [data-v="1"]')).toHaveAttribute('aria-checked', 'true');
  await page.locator('#camSeg [data-v="2"]').click();
  await expect(page.locator('#camSeg [data-v="2"]')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#settings')).toBeHidden();
  await expect(page.locator('#settingsBtn')).toBeFocused();
  await page.reload();
  await page.waitForFunction(() => window.__game?.booted);
  await checkpointRendering(page);
  expect(await page.evaluate(() => [window.__game.settings.musicVol, window.__game.settings.rumble, window.__game.settings.camera, window.__game.chase.mode])).toEqual([7, 0, 2, 2]);
});

test('city and auto purchases, upgrades and saved ownership work through the UI', async ({ page }, info) => {
  await boot(page);
  await page.locator('#menu [data-v="delhi"]').click();
  await expect(page.locator('#cityUnlockBuy')).toBeDisabled();
  await page.locator('#cityUnlockBack').click();
  await page.evaluate(() => { const g = window.__game; g.profile.add(20400); g._refreshWallet(); });
  await page.locator('#menu [data-v="delhi"]').click();
  await page.locator('#cityUnlockBuy').click();
  await expect.poll(() => page.evaluate(() => window.__game.settings.city)).toBe('delhi');
  await expect(page.locator('#loading')).toBeHidden();
  expect(await page.evaluate(() => window.__game.profile.points)).toBe(8400);
  await page.locator('#nextAuto').click();
  await page.locator('#nextAuto').click();
  await expect(page.locator('#unlockBtn')).toBeVisible();
  await page.locator('#unlockBtn').click();
  await expect(page.locator('#startBtn')).toBeVisible();
  await page.locator('#upgradeBtn').click();
  await page.locator('.slot-tr .uc-buy').click();
  await expect(page.locator('.slot-tr .uc-lv b')).toHaveText('1');
  const balance = await page.evaluate(() => window.__game.profile.points);
  await capture(page, info, 'upgraded-pink');
  await page.reload();
  await page.waitForFunction(() => window.__game?.booted);
  await checkpointRendering(page);
  expect(await page.evaluate(() => {
    const p = window.__game.profile;
    return [p.ownsCity('delhi'), p.owns('pink'), p.level('pink', 'topSpeed'), p.points];
  })).toEqual([true, true, 1, balance]);
});

test('daily bonus pays once (not before a new player’s first race) and corrupt saved data recovers on reload', async ({ page }) => {
  // a new player goes straight to the menu, one click from a race
  await boot(page, '', { daily: true });
  await expect(page.locator('#daily')).toBeHidden();
  await expect(page.locator('#startBtn')).toBeVisible();
  // once they've raced, the bonus is there to claim
  await page.evaluate(() => window.__game.profile.recordRace(4));
  await page.reload();
  await page.waitForFunction(() => window.__game?.booted);
  await checkpointRendering(page);
  await expect(page.locator('#daily')).toBeVisible();
  await page.locator('#dailyClaim').click();
  await expect(page.locator('#daily')).toBeHidden();
  expect(await page.evaluate(() => window.__game.profile.points)).toBe(200); // (day 1 of the gift calendar)
  await page.reload();
  await page.waitForFunction(() => window.__game?.booted);
  await checkpointRendering(page);
  await expect(page.locator('#daily')).toBeHidden();
  await page.evaluate(() => {
    const store = window.__game.profile.store;
    store('profile', { points: 50, owned: {}, levels: { classic: { topSpeed: 'oops' } } });
    store('settings', { livery: -1, difficulty: 'broken', laps: -1, time: 'none' });
    store('challenges', { day: 1e100, ids: [], progress: [], paid: [] });
  });
  await boot(page, 'dpr=invalid&time=invalid');
  expect(await page.evaluate(() => [window.__game.profile.points, window.__game.settings.livery, window.__game.settings.laps])).toEqual([50, 0, 3]);
});

test('race restart, camera, nitro, rescue, finish rewards and cup continuation', async ({ page }, info) => {
  await boot(page);
  await page.locator('#setupBtn').click();
  await page.locator('[data-opt="laps"] [data-v="1"]').click();
  await page.locator('#setupDone').click();
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  // Normal (the default view) → High
  await page.keyboard.press('c');
  await page.keyboard.press('h');
  expect(await page.evaluate(() => window.__game.chase.mode)).toBe(2);
  await page.evaluate(() => { window.__game.player.nitro = 0.5; });
  await page.keyboard.down('Space');
  await expect.poll(() => page.evaluate(() => window.__game.player.nitroActive)).toBe(true);
  await page.keyboard.up('Space');
  await page.keyboard.press('r');
  expect(await page.evaluate(() => window.__game.player.air)).toBe(false);
  await page.keyboard.press('p');
  const pausedTime = await page.evaluate(() => window.__game.race.time);
  await page.locator('#pauseSettingsBtn').click();
  await page.locator('#setDone').click();
  expect(await page.evaluate(() => window.__game.race.time)).toBe(pausedTime);
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  expect(await page.evaluate(() => window.__game.profile.points)).toBe(0);
  // Finish using real progress/finish handling. Full driving laps are covered
  // by the physics simulation suite; this isolates results/economy transitions.
  await page.evaluate(() => { const g = window.__game; g.player.progress = g.track.length + 1; });
  await expect(page.locator('#results')).toBeVisible();
  expect(await page.evaluate(() => window.__game.profile.points)).toBeGreaterThan(0);
  await expect(page.locator('#againBtn')).toHaveText(/^NEXT RACE 2\/3/); // (and, under it, the track it goes to)
  await capture(page, info, 'results');
  if (await page.locator('#upPopLater').isVisible()) await page.locator('#upPopLater').click();
  await page.locator('#menuBtn').click();
  // (NH-48 is in reach now: the home picks it, and START buys and races it)
  await expect(page.locator('#startLabel')).toHaveText('BUY & RACE');
  // tapping the track they own goes back to the cup's next race
  await page.locator('#trackTabs [data-v="cyber"]').click();
  await expect(page.locator('#startLabel')).toContainText('2/3');
});

test('menus and dialogs fit narrow, landscape, tablet and desktop viewports', async ({ page }, info) => {
  test.skip(!['chromium', 'webkit'].includes(info.project.name), 'viewport matrix runs on both desktop engines');
  await boot(page);
  for (const [width, height] of [[320, 568], [390, 844], [568, 320], [844, 390], [768, 1024], [1024, 768], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => window.__game.width)).toBe(width);
    await expectInViewport(page, '#startBtn, #prevAuto, #nextAuto, #setupBtn, #mpBtn, #settingsBtn');
    await page.locator('#setupBtn').click();
    await expectInViewport(page, '#setupClose, #setupDone, #setup button[data-v]');
    await capture(page, info, `${width}x${height}-setup`);
    await page.locator('#setupDone').click();
  }
});

test('touch pedals release on cancel and focus loss; orientation keeps HUD reachable', async ({ page }, info) => {
  test.skip(!['phone', 'tablet'].includes(info.project.name), 'touch-device scenarios');
  await boot(page);
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  await expect(page.locator('#gasBtn')).toBeVisible();
  // Use a real held pointer so pointer capture is exercised too.
  await page.locator('#gasBtn').hover();
  await page.mouse.down();
  await expect.poll(() => page.evaluate(() => window.__game.input.throttle)).toBe(1);
  await page.locator('#gasBtn').dispatchEvent('pointercancel', { pointerId: 1 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.__game.input.throttle)).toBe(0);
  await page.locator('#steerL').hover();
  await page.mouse.down();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  expect(await page.evaluate(() => window.__game.input.steer)).toBe(0);
  await page.mouse.up();
  // REAR (B on a keyboard): held, the camera looks out of the back; let go, ahead again
  await page.locator('#rearBtn').hover();
  await page.mouse.down();
  await expect.poll(() => page.evaluate(() => window.__game.chase.lookBack)).toBe(true);
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__game.chase.lookBack)).toBe(false);
  await page.setViewportSize({ width: 844, height: 390 });
  await expectInViewport(page, '#pauseBtn, #gasBtn, #brakeBtn, #steerL, #steerR, #nitroBtn, #driftBtn, #fireBtn, #rearBtn');
  // the squares (ui/touch.css, 9 Dec 2026): FIRE over the arrows level with N₂O over
  // BRAKE, DRIFT beside BRAKE, and REAR beside FIRE, over ▶ (the user, 10 Dec: not up
  // in the top row beside pause, where 9 Dec had it)
  // (within a few px: a button just let go eases back from its pressed size)
  const at = await page.evaluate(() => Object.fromEntries(['#fireBtn', '#nitroBtn', '#driftBtn', '#brakeBtn', '#rearBtn', '#steerR'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [s, { b: Math.round(r.bottom), x: Math.round(r.left) }]; })));
  expect(Math.abs(at['#fireBtn'].b - at['#nitroBtn'].b), JSON.stringify(at)).toBeLessThanOrEqual(3);
  expect(Math.abs(at['#driftBtn'].b - at['#brakeBtn'].b), JSON.stringify(at)).toBeLessThanOrEqual(3);
  expect(Math.abs(at['#rearBtn'].b - at['#fireBtn'].b), JSON.stringify(at)).toBeLessThanOrEqual(3);
  expect(Math.abs(at['#rearBtn'].x - at['#steerR'].x), JSON.stringify(at)).toBeLessThanOrEqual(3);
  await capture(page, info, 'landscape-touch');
});

test('an upright phone keeps its tab bar in every section, the one it is on lit, and moves between them by it', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'an upright phone');
  await boot(page);
  await page.evaluate(() => document.getElementById('mpBtn').classList.remove('hidden')); // (Online: shown once the relay answers)
  const bar = () => page.evaluate(() => {
    const b = document.getElementById('tabBar');
    const r = b.getBoundingClientRect();
    // (each tab on top where it is: nothing over it; Crew is hidden where the server has none)
    const free = [...b.querySelectorAll('.nav-item')].filter((t) => t.checkVisibility()).every((t) => { const q = t.getBoundingClientRect(); return t.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)); });
    return { shown: b.checkVisibility(), bottom: Math.round(r.bottom), free, on: b.querySelector('.nav-item.on')?.id, state: window.__game.state };
  });
  const h = page.viewportSize().height;
  expect(await bar()).toEqual({ shown: true, bottom: h, free: true, on: 'navRace', state: 'menu' });
  for (const [tab, on, state, open] of [['navGarage', 'navGarage', 'garage', '#garage'], ['mpBtn', 'mpBtn', 'lobby', '#lobby'], ['chalChip', 'chalChip', 'menu', '#chalPop'], ['navRanks', 'navRanks', 'menu', '#ranksPop'], ['settingsBtn', 'settingsBtn', 'menu', '#settings'], ['navGarage', 'navGarage', 'garage', '#garage'], ['navRace', 'navRace', 'menu', '#menu']]) {
    await page.locator(`#${tab}`).click();
    await expect.poll(bar).toEqual({ shown: true, bottom: h, free: true, on, state });
    await expect(page.locator(open)).toBeVisible();
    // (what's open ends above the bar)
    if (open !== '#menu') expect(await page.evaluate((sel) => Math.round(document.querySelector(sel).getBoundingClientRect().bottom), open)).toBeLessThanOrEqual(await page.evaluate(() => Math.round(document.getElementById('tabBar').getBoundingClientRect().top)));
  }
  // a race: no bar
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => ['countdown', 'race'].includes(window.__game.state));
  expect((await bar()).shown).toBe(false);
});

test('the REAR button is a touch screen\'s: a keyboard has B', async ({ page }, info) => {
  test.skip(['phone', 'tablet'].includes(info.project.name), 'desktop scenario');
  await boot(page);
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  await expect(page.locator('#rearBtn')).toBeHidden();
});
