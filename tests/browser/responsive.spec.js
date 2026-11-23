import { test, expect, boot, capture, reachable, hudClashes, SCREEN_SIZES as SIZES, PORTAL_SIZES } from './helpers.js';

/** A screen at every size: every control reachable; a picture of each of the small ones. */
async function everySize(page, info, screen, root, sizes = SIZES) {
  const problems = [];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => window.__game.width)).toBe(width);
    await page.evaluate(() => new Promise(requestAnimationFrame));
    const bad = await reachable(page, root);
    if (bad.length) problems.push({ size: `${width}x${height}`, bad });
    if (width <= 844 || width === 1920) await capture(page, info, `${screen}-${width}x${height}`);
  }
  expect(problems, `${screen}: controls out of reach`).toEqual([]);
}

/** The race's HUD at every size: in reach, and its parts clear of each other. */
async function hudEverySize(page, info, screen, sizes = SIZES) {
  const problems = [];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => window.__game.width)).toBe(width);
    await page.evaluate(() => new Promise(requestAnimationFrame));
    const bad = [...await reachable(page, '#hud'), ...await hudClashes(page)];
    if (bad.length) problems.push({ size: `${width}x${height}`, bad });
    if (width <= 844 || width === 1920) await capture(page, info, `${screen}-${width}x${height}`);
  }
  expect(problems, `${screen}: HUD trouble`).toEqual([]);
}

for (const touch of [false, true]) {
  const kind = touch ? 'touch' : 'mouse';
  test.describe(`on a ${kind} screen`, () => {
    if (touch) test.use({ hasTouch: true, isMobile: true });

    test.beforeEach(({}, info) => {
      test.skip(info.project.name !== 'chromium', 'one engine walks every size; the phone and tablet projects cover the rest');
    });

    test(`${kind}: every menu fits every screen`, async ({ page }, info) => {
      await boot(page);
      await everySize(page, info, `${kind}-menu`, '#menu');
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.locator('#setupBtn').click();
      await everySize(page, info, `${kind}-setup`, '#setup');
      await page.locator('#setupDone').click();
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.locator('#upgradeBtn').click();
      await everySize(page, info, `${kind}-garage`, '#garage');
      await page.locator('#garBack').click();
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.locator('#settingsBtn').click();
      for (const name of ['Keyboard', 'Controller', 'Touch']) {
        const tab = page.getByRole('tab', { name, exact: true });
        await page.setViewportSize({ width: 1280, height: 720 });
        await tab.click();
        await everySize(page, info, `${kind}-settings-${name}`, '#settings', SIZES.slice(0, 7));
      }
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.locator('#setDone').click();
      await page.locator('#mpBtn').click();
      await everySize(page, info, `${kind}-lobby`, '#lobby');
      // the room itself: every option's words whole at every size (the time's "Night" was cut off)
      // (short desktop windows, a 125% zoom among them: the whole screen without scrolling)
      if (!touch) {
        const tall = [];
        for (const [width, height] of [[1382, 700], [1280, 720], [1152, 620], [1366, 768], [1024, 600], [1536, 864], [1440, 900], [960, 600]]) {
          await page.setViewportSize({ width, height });
          await page.evaluate(() => new Promise(requestAnimationFrame));
          const over = await page.evaluate(() => {
            const p = document.querySelector('#lobby .lobby-panel');
            return p.scrollHeight - p.clientHeight;
          });
          if (over > 1) tall.push(`${width}x${height}: ${over}px to scroll`);
        }
        expect(tall, 'the Multiplayer screen fits').toEqual([]);
      }
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.locator('#mpName').fill('Tez Tara');
      await page.locator('#mpCreate').click();
      await page.locator('#lobbyRoom').waitFor();
      await everySize(page, info, `${kind}-room`, '#lobby');
      // (short laptop and portal frames, where the chat docks beside the room's two columns)
      await everySize(page, info, `${kind}-room-portal`, '#lobby', [...PORTAL_SIZES, [1024, 600]]);
      // Play Online's seats filling (8 racers: they take longest, so it is still filling throughout)
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.locator('#lobbyBack').click();
      await page.locator('#mpBtn').click();
      await page.locator('#poSize [data-v="8"]').click();
      await page.locator('#poFind').click();
      await page.locator('#poWait').waitFor();
      await everySize(page, info, `${kind}-play-online`, '#lobby');
      await everySize(page, info, `${kind}-play-online-portal`, '#lobby', [...PORTAL_SIZES, [1024, 600]]);
      expect(await page.evaluate(() => window.__game.mp.room.phase)).toBe('lobby');
    });

    test(`${kind}: the race, pause and a chase's police pill fit every screen`, async ({ page }, info) => {
      await boot(page);
      await page.locator('#startBtn').click();
      await page.waitForFunction(() => window.__game.state === 'race');
      await hudEverySize(page, info, `${kind}-race`);
      // a chase: the police pill must find room among the rest
      await page.evaluate(() => {
        const po = window.__game.police;
        po.redLight();
      });
      await expect(page.locator('#police')).toBeVisible();
      await hudEverySize(page, info, `${kind}-chase`);
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.locator('#pauseBtn').click();
      await everySize(page, info, `${kind}-pause`, '#pause');
    });

    test(`${kind}: CrazyGames' frame sizes: the menu, a race with a chase and the results`, async ({ page }, info) => {
      await boot(page);
      await everySize(page, info, `${kind}-portal-menu`, '#menu', PORTAL_SIZES);
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.locator('#setupBtn').click();
      await page.locator('[data-opt="laps"] [data-v="1"]').click();
      await page.locator('#setupDone').click();
      await page.locator('#startBtn').click();
      await page.waitForFunction(() => window.__game.state === 'race');
      await page.evaluate(() => window.__game.police.redLight());
      await expect(page.locator('#police')).toBeVisible();
      await hudEverySize(page, info, `${kind}-portal-chase`, PORTAL_SIZES);
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.evaluate(() => { const g = window.__game; g.player.progress = g.track.length + 1; });
      await expect(page.locator('#results')).toBeVisible();
      await expect(page.locator('#upPop')).toBeVisible();
      await page.locator('#upPopLater').click();
      await everySize(page, info, `${kind}-portal-results`, '#results', PORTAL_SIZES);
    });

    test(`${kind}: the results fit every screen, finished or busted`, async ({ page }, info) => {
      await boot(page);
      await page.locator('#setupBtn').click();
      await page.locator('[data-opt="laps"] [data-v="1"]').click();
      await page.locator('#setupDone').click();
      await page.locator('#startBtn').click();
      await page.waitForFunction(() => window.__game.state === 'race');
      await page.evaluate(() => { const g = window.__game; g.player.progress = g.track.length + 1; });
      await expect(page.locator('#results')).toBeVisible();
      // (the upgrade pop-up comes a moment after the results)
      await expect(page.locator('#upPop')).toBeVisible();
      await everySize(page, info, `${kind}-upgrade-pop`, '#upPop');
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.locator('#upPopLater').click();
      await everySize(page, info, `${kind}-results`, '#results');
      // again, caught this time
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.locator('#againBtn').click();
      await page.waitForFunction(() => window.__game.state === 'race');
      await page.evaluate(() => {
        const g = window.__game;
        const po = g.police;
        po.redLight();
        po.caught = false;
        po._place('jeep', g.player.proj.s - 4.5, g.player.proj.d, 0);
        window.__holdStill = setInterval(() => { g.player.vx = g.player.vz = 0; }, 16);
      });
      await expect(page.locator('#results')).toBeVisible({ timeout: 30_000 });
      await page.evaluate(() => clearInterval(window.__holdStill));
      await expect(page.locator('#resultTitle')).toHaveText('BUSTED!');
      await page.waitForTimeout(2500); // (a pop-up, if this one brings any)
      if (await page.locator('#upPop').isVisible()) await page.locator('#upPopLater').click();
      await everySize(page, info, `${kind}-busted`, '#results');
    });
  });
}

test('touch: the small controls have a thumb-sized tap area, and a tap just outside them still lands', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'touch screens only');
  await boot(page);
  // the room a thumb has round each control: its box plus the tap area, checked by what's really there
  const short = (root) => page.evaluate((root) => {
    const out = [];
    for (const el of document.querySelector(root).querySelectorAll('button.chip, .setup-close, .vol-btn, .site-links a')) {
      if (!el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) continue;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const hits = (px, py) => {
        const at = document.elementFromPoint(px, py);
        return at === el || el.contains(at);
      };
      let up = 0;
      while (r.top - up > 1 && hits(x, r.top - up - 1) && up < 40) up++;
      let down = 0;
      while (r.bottom + down < innerHeight - 1 && hits(x, r.bottom + down + 1) && down < 40) down++;
      const tall = r.height + up + down;
      // (at the screen's edge the tap area has nowhere further to go: a thumb can't land past it)
      const atEdge = r.top - up <= 1 || r.bottom + down >= innerHeight - 1;
      // (a row of footer links has a line of text just above it: they get less than a game's controls)
      const least = el.matches('.site-links a') ? 32 : 40;
      if (tall + (atEdge ? 8 : 0) < least) out.push({ name: el.id || el.getAttribute('aria-label') || el.textContent.trim(), tall });
    }
    return out;
  }, root);
  expect(await short('#menu'), 'the home screen').toEqual([]);
  // (the panels pop in: measured part way through, everything on them is smaller)
  await page.locator('#setupBtn').click();
  await expect(page.locator('#setup')).toBeVisible();
  await page.waitForTimeout(600);
  expect(await short('#setup'), 'race setup').toEqual([]);
  await page.locator('#setupDone').click();
  await page.locator('#settingsBtn').click();
  await expect(page.locator('#settings')).toBeVisible();
  await page.waitForTimeout(600);
  expect(await short('#settings'), 'settings').toEqual([]);
});
