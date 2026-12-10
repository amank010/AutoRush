import { test, expect, boot, capture, reachable, scrollers, hudClashes, routeOutOfReach, SCREEN_SIZES, WINDOW_SIZES, PORTAL_SIZES } from './helpers.js';

const SIZES = [...SCREEN_SIZES, ...WINDOW_SIZES];

/** A screen at every size: every control reachable without scrolling; a picture of each of the small ones. */
async function everySize(page, info, screen, root, sizes = SIZES) {
  const problems = [];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => window.__game.width)).toBe(width);
    await page.evaluate(() => new Promise(requestAnimationFrame));
    // (the scrolling first: reaching a control may scroll to it)
    const bad = [...await scrollers(page, root), ...await reachable(page, root)];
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
      await everySize(page, info, `${kind}-settings`, '#settings'); // (phones: the General page)
      for (const name of ['Keyboard', 'Controller', 'Touch']) {
        const tab = page.getByRole('tab', { name, exact: true });
        await page.setViewportSize({ width: 1280, height: 720 });
        await tab.click();
        await everySize(page, info, `${kind}-settings-${name}`, '#settings');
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
      // Play Online waiting for players: the page's clock held where it is and the
      // server's news kept out (its 10 s would run out before every size is seen)
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.locator('#lobbyBack').click();
      await page.locator('#mpBtn').click();
      await page.locator('#poFind').click();
      await expect(page.locator('#poWaitLabel')).toHaveText('WAITING FOR PLAYERS');
      await page.evaluate(() => {
        const mp = window.__game.mp;
        const at = mp.serverNow();
        mp.serverNow = () => at;
        const real = mp._message.bind(mp);
        mp._message = (data) => typeof data === 'string' && data.startsWith('{"t":"pong"') && real(data);
      });
      await everySize(page, info, `${kind}-play-online`, '#lobby');
      await everySize(page, info, `${kind}-play-online-portal`, '#lobby', [...PORTAL_SIZES, [1024, 600]]);
      await expect(page.locator('#poWaitLabel')).toHaveText('WAITING FOR PLAYERS');
      // the clock counting down, and the label changing, move nothing: not the
      // header, not the label (one line, clear of the clock), not the seats below
      // (the user's 0:09 wrapped the label, 0:01 didn't: Bangers' digits differ in width)
      const moved = [];
      for (const [width, height] of [...SIZES, ...PORTAL_SIZES, [1024, 600], [1093, 614], [1152, 720], [1229, 691], [1106, 560]]) {
        await page.setViewportSize({ width, height });
        const bad = await page.evaluate(() => {
          const g = window.__game;
          const mp = g.mp;
          const room = mp.room;
          const keep = { phase: room.phase, race: room.race, startAt: room.startAt, now: mp.serverNow, players: room.players };
          room.players = Array.from({ length: 8 }, (_, i) => keep.players[i] || { ...keep.players[0], pid: `x${i}` }); // (a full room: its words are the longest)
          const rect = (id) => document.getElementById(id).getBoundingClientRect();
          const where = (r) => [r.left, r.top, r.width, r.height].map((n) => Math.round(n)).join(',');
          const shapes = new Map();
          const out = [];
          const states = [
            ['WAITING FOR PLAYERS', { race: 0 }],
            ['NEXT RACE', { race: 3 }],
            ['GET READY', { race: 3, startAt: room.deadline }],
            ['RACE ON', { phase: 'racing' }],
          ];
          for (const [label, set] of states) {
            Object.assign(room, { phase: 'lobby', race: 0, startAt: undefined }, set);
            for (let s = 10; s >= 0; s--) {
              const end = room.startAt || room.deadline;
              mp.serverNow = () => end - s * 1000 + 1;
              g.lobby._tickClock();
              const text = document.getElementById('poWaitLabel');
              const want = s === 0 && label !== 'RACE ON' ? 'GET READY' : label; // (0:00: the race is being prepared)
              if (text.textContent !== want) out.push(`label ${text.textContent} for ${want}`);
              const l = rect('poWaitLabel');
              const c = rect('poClock');
              const shape = { head: where(rect('poWait')), label: Math.round(l.height), seats: Math.round(rect('roomPlayers').top), clock: where(c) };
              for (const [k, v] of Object.entries(shape)) {
                if (!shapes.has(k)) shapes.set(k, v);
                else if (shapes.get(k) !== v) out.push(`${k} moved at ${label} ${document.getElementById('poClock').textContent || '(no clock)'}: ${shapes.get(k)} -> ${v}`);
              }
              if (text.scrollWidth > text.clientWidth + 1) out.push(`${label} cut off (${text.scrollWidth} > ${text.clientWidth})`);
              const sub = document.getElementById('poWaitSub');
              if (sub.scrollWidth > sub.clientWidth + 1) out.push(`"${sub.textContent}" cut off`);
              if (l.left + text.scrollWidth > c.left + 1) out.push(`${label} runs into the clock`);
            }
          }
          Object.assign(room, { phase: keep.phase, race: keep.race, startAt: keep.startAt, players: keep.players });
          mp.serverNow = keep.now;
          g.lobby._tickClock();
          return [...new Set(out)].slice(0, 4);
        });
        if (bad.length) moved.push(`${width}x${height}: ${bad.join('; ')}`);
      }
      expect(moved, 'the waiting header holds still').toEqual([]);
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
      await routeOutOfReach(page); // (the upgrade pop-up after it, not BUY & RACE)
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
      await routeOutOfReach(page); // (the upgrade pop-up after it, not BUY & RACE)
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

test('the results fit with every kind of reward in them: the smaller ones in one line, the total the same', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'one engine walks every size');
  await boot(page);
  await routeOutOfReach(page); // (the upgrade pop-up after it, not BUY & RACE)
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  await page.evaluate(() => {
    const g = window.__game;
    const kinds = { overtake: 60, throttleKm: 100, lapLeader: 50, bestLap: 100, drift: 19, air: 22, escape: 450, wreck: 120, copDown: 250 };
    for (const [kind, points] of Object.entries(kinds)) for (let i = 0; i < 2; i++) g.rewards._award(kind, points, kind);
    g.race.first = true;
    g.player.progress = g.track.progressAtLap(g.laps) + 1;
  });
  await expect(page.locator('#results')).toBeVisible();
  await expect(page.locator('#upPop')).toBeVisible();
  await page.locator('#upPopLater').click();
  const read = () => page.evaluate(() => {
    const rows = [...document.querySelectorAll('#rwList li:not(.folded)')];
    const num = (el) => +el.querySelector('b').textContent.replace(/[^0-9]/g, '');
    return { rows: rows.length, sum: rows.reduce((n, li) => n + num(li), 0), other: document.querySelector('#rwList li.more:not(.folded)')?.textContent ?? null, total: +document.getElementById('rwTotal').textContent.replace(/[^0-9]/g, '') };
  });
  await page.setViewportSize({ width: 1728, height: 876 });
  await expect.poll(() => page.evaluate(() => window.__game.width)).toBe(1728);
  // (six lines at most, whatever the room: the smaller ones gathered into "Driving skills", ui/resultsFit.js)
  const desk = await read();
  expect(desk.rows).toBe(6);
  expect(desk.other).toMatch(/^Driving skills×\d+\+[\d,]+$/);
  expect(desk.sum).toBe(desk.total);
  await everySize(page, info, 'full-results', '#results', [...SIZES, ...PORTAL_SIZES]);
  for (const [width, height] of [[390, 664], [844, 390], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => window.__game.width)).toBe(width); // (the page has had its resize)
    const phone = await read();
    expect(phone.other, `${width}x${height}`).toMatch(/^Driving skills×\d+\+[\d,]+$/);
    expect(phone.sum, `${width}x${height}: the lines still add up`).toBe(phone.total);
  }
});

test('the settings on a phone: a page at a time, turned sideways and on a desktop window too', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'one engine is enough');
  await page.setViewportSize({ width: 390, height: 664 });
  await boot(page);
  await page.locator('#settingsBtn').click();
  const tab = (name) => page.getByRole('tab', { name, exact: true });
  await expect(tab('General')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.set-sound')).toBeVisible();
  await expect(page.locator('.set-tab:visible')).toHaveCount(0);
  await tab('Controller').click();
  await expect(page.locator('.set-sound')).toBeHidden();
  await expect(page.locator('#padStatus')).toBeVisible();
  await expect(tab('General')).toHaveAttribute('aria-selected', 'false');
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('.set-sound')).toBeHidden();
  await expect(page.locator('#padStatus')).toBeVisible();
  // a desktop window has it all side by side, with no General tab
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(tab('General')).toBeHidden();
  await expect(page.locator('.set-sound')).toBeVisible();
  await expect(page.locator('#padStatus')).toBeVisible();
  // from the General page to a desktop window: the controls tab it had, marked
  await page.setViewportSize({ width: 390, height: 664 });
  await tab('General').click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(tab('Controller')).toHaveAttribute('aria-selected', 'true');
});

test('a phone keyboard that shrinks the window leaves the online screen its size, to scroll to the field', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'one engine is enough');
  await page.setViewportSize({ width: 360, height: 640 });
  await boot(page);
  await page.locator('#mpBtn').click();
  await expect(page.locator('#mpPin')).toBeVisible();
  const size = () => page.evaluate(() => document.querySelector('#mpPin').getBoundingClientRect().height);
  const before = await size();
  await page.locator('#mpPin').focus();
  await page.setViewportSize({ width: 360, height: 330 });
  await page.waitForTimeout(200);
  expect(await page.locator('.lobby-panel').evaluate((el) => el.classList.contains('fitted'))).toBe(false);
  expect(await size()).toBeGreaterThanOrEqual(before - 12); // (the keyboard's own layout may trim it: never a squeeze to two thirds)
  await page.locator('#mpPin').blur();
  await page.setViewportSize({ width: 360, height: 640 });
  await expect.poll(size).toBe(before);
});
