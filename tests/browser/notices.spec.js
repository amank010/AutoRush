import { test, expect, boot, capture } from './helpers.js';

/** Overlapping pairs among the visible boxes (more than a couple of pixels each way). */
function clashes(page, sels) {
  return page.evaluate((sels) => {
    const boxes = [];
    for (const sel of sels) {
      for (const el of document.querySelectorAll(sel)) {
        if (!el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) continue;
        const r = el.getBoundingClientRect();
        if (r.width > 2 && r.height > 2) boxes.push({ sel, r });
      }
    }
    const out = [];
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].r;
        const b = boxes[j].r;
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 3 && h > 3 && boxes[i].sel !== boxes[j].sel) out.push(`${boxes[i].sel} + ${boxes[j].sel} (${Math.round(h)} px)`);
      }
    }
    return out;
  }, sels);
}

test('back to the menu straight after the start: the race\'s banners don\'t follow', async ({ page }, info) => {
  await boot(page, 'nodaily=1&weather=rain');
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'countdown' && document.getElementById('notify').classList.contains('show'));
  const title = await page.locator('#notifyTitle').textContent();
  expect(title).toMatch(/RACE|CIRCUIT|EXPRESSWAY|JUNCTION/i);
  await page.evaluate(() => window.__game.enterMenu());
  await page.waitForFunction(() => window.__game.state === 'menu');
  // (the track banner, the rain banner and the song were all queued: none of them comes)
  for (let i = 0; i < 6; i++) {
    const shown = await page.evaluate(() => {
      const el = document.getElementById('notify');
      return el.classList.contains('show') ? document.getElementById('notifyTitle').textContent : null;
    });
    expect(shown, 'no race banner over the menu').toBeNull();
    await page.waitForTimeout(500);
  }
  expect(await page.evaluate(() => window.__game.notes.length)).toBe(0);
  await capture(page, info, 'menu-after-quit');
});

test('in a race, banners, points, call-outs and the siren pill never land on each other', async ({ page }, info) => {
  await boot(page, 'nodaily=1&weather=clear');
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.debugAutopilot('normal');
    g.clearNotes();
    g.police.redLight(); // (the pill, RED LIGHT JUMPED!, the POLICE CHASE! banner)
    g.notify({ icon: 'target', cls: 'chal', title: 'CHALLENGE COMPLETE!', text: 'Collect 8 N₂O canisters — +200 at the finish, a long line that wraps', duration: 5 });
    for (const [points, label, kind] of [[50, 'OVERTAKE', 'overtake'], [120, 'DRIFT 40 M', 'drift'], [49, 'AIR 0.6 S', 'air']]) g.pointsHud.add({ points, label, kind });
    g.hud.toast('+ N₂O', 'nitro');
  });
  const parts = ['#notify', '#ptsFeed .pts-chip', '#toast', '#police', '.race-info', '#minimap', '#driftTag'];
  const seen = new Set();
  for (let i = 0; i < 25; i++) {
    for (const c of await clashes(page, parts)) seen.add(c);
    await page.waitForTimeout(120);
  }
  await capture(page, info, 'messages');
  expect([...seen], 'nothing on top of anything else').toEqual([]);
});

test('at the start the race\'s banner never covers the 3-2-1, whatever the window', async ({ browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'layout at many sizes, in one browser');
  test.setTimeout(240_000);
  // (857x907: a desktop window split in half, where the banner used to drop onto the count)
  for (const [width, height] of [[857, 907], [1440, 900], [1024, 768], [760, 900], [844, 390], [390, 844], [568, 320]]) {
    const touch = width < 600 || height < 500;
    const ctx = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width, height }, hasTouch: touch, isMobile: touch });
    const page = await ctx.newPage();
    await page.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
    try {
      await boot(page, 'nodaily=1&weather=clear&police=off');
      // (Jantar Mantar - Sansad Marg: its two-line title and long tagline, the banner in the report)
      await page.evaluate(() => {
        const g = window.__game;
        g.profile.cityPurchases.delhi = { price: 1, at: 1 };
        g.profile.cities.add('delhi');
        g.settings.city = 'delhi';
        g.params.set('track', 'sansad');
        g.startRace();
      });
      await page.waitForFunction(() => window.__game.state === 'countdown' && window.__game.track.layout.id === 'sansad' && document.getElementById('notify').classList.contains('show'), null, { timeout: 60_000 });
      // (the online banner's longer text: "— vs 1 friend")
      await page.evaluate(() => {
        document.getElementById('notifyText').textContent += ' — vs 1 friend';
        window.__game.hud.restack();
      });
      const worst = { area: 0, at: '' };
      for (let i = 0; i < 40; i++) {
        const r = await page.evaluate(() => {
          const n = document.getElementById('notify');
          const c = document.getElementById('countdown');
          if (!n.classList.contains('show') || !c.textContent || !c.classList.contains('pop')) return null;
          // (while it can be seen: it pops in from bigger, and see-through)
          if (parseFloat(getComputedStyle(c).opacity) < 0.5) return null;
          const nb = n.getBoundingClientRect();
          const fs = parseFloat(getComputedStyle(c).fontSize);
          // (the number's ink where it settles, centred on its place by translate(-50%, -50%): its box less the line's headroom)
          const at = c.offsetParent.getBoundingClientRect();
          const cx = at.left + c.offsetLeft;
          const cy = at.top + c.offsetTop;
          const ink = { l: cx - c.offsetWidth * 0.35, r: cx + c.offsetWidth * 0.35, t: cy - fs * 0.38, b: cy + fs * 0.38 };
          const w = Math.min(nb.right, ink.r) - Math.max(nb.left, ink.l);
          const h = Math.min(nb.bottom, ink.b) - Math.max(nb.top, ink.t);
          return { area: w > 0 && h > 0 ? Math.round(w * h) : 0, at: c.textContent };
        });
        if (r && r.area > worst.area) Object.assign(worst, r);
        if (await page.evaluate(() => window.__game.state === 'race')) break;
        await page.waitForTimeout(90);
      }
      await capture(page, info, `start-${width}x${height}`);
      expect(worst.area, `${width}x${height}: the banner on the "${worst.at}"`).toBe(0);
    } finally {
      await ctx.close();
    }
  }
});

test('call-outs that come together are shown one after another, quickly', async ({ page }) => {
  await boot(page, 'nodaily=1&weather=clear');
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 });
  const seq = await page.evaluate(async () => {
    const g = window.__game;
    const t = document.getElementById('toast');
    await new Promise((r) => setTimeout(r, 1000)); // (past the चलो! pop)
    // (and past the track's star goals, called out at the green light)
    for (const t1 = performance.now(); t.classList.contains('show') && performance.now() - t1 < 6000; ) await new Promise((r) => requestAnimationFrame(r));
    g.hud.toast('RED LIGHT JUMPED!', 'cop');
    g.hud.toast('HEAT 2! THEY DRIFT NOW', 'cop');
    g.hud.toast('+ N₂O', 'nitro');
    const out = [];
    const t0 = performance.now();
    while (performance.now() - t0 < 3500) {
      if (t.classList.contains('show') && out.at(-1)?.text !== t.textContent) out.push({ text: t.textContent, at: Math.round(performance.now() - t0) });
      await new Promise((r) => requestAnimationFrame(r));
    }
    return out;
  });
  expect(seq.map((e) => e.text)).toEqual(['RED LIGHT JUMPED!', 'HEAT 2! THEY DRIFT NOW', '+ N₂O']);
  expect(seq[2].at, 'all three within about two seconds').toBeLessThan(2300);
  expect(seq[1].at - seq[0].at, 'each gets its moment').toBeGreaterThan(700);
});

test('the "new update" card: a few seconds on the home screen, clear of its buttons; on every visit, × or not; none for tests', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the city news is for computers (phones: moderation.spec.js)');
  // (this is the card as written in index.html, with sign-in switched off as on a portal)
  await page.route('**/api/config', (route) => route.fulfill({ json: { signIn: false, googleClientId: null } }));
  // tests that ask for no pop-ups get none
  await boot(page, 'nodaily=1');
  await page.waitForTimeout(1500);
  await expect(page.locator('#news')).toBeHidden();
  // ?news=1: shown anyway
  await boot(page, 'nodaily=1&news=1');
  const news = page.locator('#news');
  await expect(news).toBeVisible();
  // (a computer's card on our own site since 22 Dec, the user's ask: the Android app on Google Play;
  // GET IT and the phones' card: moderation.spec.js)
  await expect(page.locator('#newsTitle')).toHaveText('OUT NOW');
  await expect(page.locator('#news .news-kicker')).toContainText('ANDROID APP');
  await expect(page.locator('#news .news-text')).toHaveText('Download it on your Android phone from Google Play: free, no ads.');
  await expect(page.locator('#news .news-act')).toHaveText('GET IT');
  await expect(page.locator('#newsSupport')).toHaveAttribute('href', 'support.html');
  await expect(page.locator('#news .support-dot')).toBeVisible();
  // it covers none of the home screen's buttons, chips or the sound hint
  // (only pairs with the card: the gear sits inside the chips' bar by design)
  expect((await clashes(page, ['#news', '#startBtn', '#mpBtn', '#setupBtn', '#settingsBtn', '.wallet-bar', '#soundHint', '#siteLinks', '#autoCard', '.home-city'])).filter((c) => c.includes('#news'))).toEqual([]);
  // it goes by itself
  await expect(news).toBeHidden({ timeout: 9000 });
  // × closes it at once; the card (an `always` one) comes again on the next visit all the same
  await page.evaluate(() => localStorage.removeItem('autorush.news'));
  await boot(page, 'news=1&nodaily=1');
  await expect(news).toBeVisible();
  await page.locator('#newsClose').click();
  await expect(news).toBeHidden();
  expect(await page.evaluate((id) => JSON.parse(localStorage.getItem('autorush.news') || '{}')[id]?.closed, 'android-play-pc-2026-12'), 'nothing kept that would stop it').toBeFalsy();
  // anything done elsewhere (a race started) takes it away too
  await page.evaluate(() => localStorage.removeItem('autorush.news'));
  await boot(page, 'news=1&nodaily=1');
  await expect(news).toBeVisible();
  await page.locator('#startBtn').click();
  await expect(news).toBeHidden();
});

test('in the rain the "new update" card comes first, and the monsoon banner only after it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the city news is for computers (phones: moderation.spec.js)');
  await boot(page, 'nodaily=1&news=1&weather=rain');
  await expect(page.locator('#news')).toBeVisible();
  // the monsoon banner waits while the card is up
  await page.waitForTimeout(1200);
  await expect(page.locator('#notify')).not.toHaveClass(/\bshow\b/);
  await page.locator('#newsClose').click();
  await expect(page.locator('#notify')).toHaveClass(/\bshow\b/);
  await expect(page.locator('#notifyTitle')).toHaveText('MONSOON SHOWER!');
  // with no card coming, the monsoon banner is there at once, as before
  await boot(page, 'nodaily=1&weather=rain');
  await expect(page.locator('#notifyTitle')).toHaveText('MONSOON SHOWER!', { timeout: 3000 });
  await expect(page.locator('#notify')).toHaveClass(/\bshow\b/);
});

test('"tap anywhere for sound" waits for the loading screen to go: the first one, and another city\'s', async ({ page }) => {
  // (the prompt itself depends on the browser's autoplay rule: asked for here by hand, whenever the game would)
  const ask = () => page.evaluate(() => document.getElementById('soundHint').classList.remove('hidden'));
  await page.goto('/?home=1&nodaily=1&starter=off&guide=off&track=cyber&weather=clear&quality=lite&dpr=0.5');
  await page.waitForSelector('#loading:not(.hidden)');
  await page.waitForSelector('#soundHint', { state: 'attached' });
  await ask();
  await expect(page.locator('#loading')).toBeVisible();
  await expect(page.locator('#soundHint')).toBeHidden();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await page.waitForFunction(() => window.__game?.booted);
  await ask();
  await expect(page.locator('#soundHint')).toBeVisible();
  // (another track being built: its loading screen, over the menu)
  await page.evaluate(() => document.getElementById('loading').classList.remove('hidden'));
  await expect(page.locator('#soundHint')).toBeHidden();
  await page.evaluate(() => document.getElementById('loading').classList.add('hidden'));
  await expect(page.locator('#soundHint')).toBeVisible();
});

test('the race\'s words and the coins\' chips stay at the sides, off the road ahead, on every screen', async ({ browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'layout at many sizes, in one browser');
  test.setTimeout(120_000);
  const ctx = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
  try {
    await boot(page, 'nodaily=1&weather=clear&police=off');
    await page.locator('#startBtn').click();
    await page.waitForFunction(() => window.__game.state === 'race' && window.__game.race.time > 1.5, null, { timeout: 60_000 });
    await page.evaluate(() => window.__game.debugAutopilot('normal'));
    for (const [width, height] of [[844, 390], [932, 430], [667, 375], [568, 320], [390, 844], [360, 640], [768, 1024], [1024, 768], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(250);
      const out = await page.evaluate(async () => {
        const g = window.__game;
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        g.clearNotes();
        g.starCard.hide(true);
        g.hud.callouts.reset();
        g.pointsHud.feed.textContent = '';
        g.hud.toast('ESCAPED! +300', 'cop escaped');
        g.pointsHud.add({ points: 300, label: 'STUNT CHAIN ×6', kind: 'chain' });
        g.pointsHud.nitro('NEAR MISS', 0.1);
        g.hud.el.driftTag.className = 'drift-tag';
        g.hud.el.driftNum.textContent = '43';
        g.hud.restack();
        await wait(420);
        g.hud.el.driftTag.className = 'drift-tag';
        g.hud.restack();
        // the road ahead: the middle of the screen's width (an eighth of it either side of the
        // middle, a fifth on a wide one), from the auto up past the horizon (at 0.43 to 0.47)
        const side = innerWidth / innerHeight < 0.8 ? 0.125 : 0.2;
        const road = { x0: innerWidth * (0.5 - side), x1: innerWidth * (0.5 + side), y0: innerHeight * 0.36, y1: innerHeight * 0.7 };
        const bad = [];
        for (const sel of ['#toast', '#driftTag', '#ptsFeed']) {
          const el = document.querySelector(sel);
          const r = el.getBoundingClientRect();
          if (!r.width || r.height < 4) bad.push(`${sel} not there`);
          else if (r.left < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight) bad.push(`${sel} off the screen`);
          else if (r.right > road.x0 && r.left < road.x1 && r.bottom > road.y0 && r.top < road.y1) bad.push(`${sel} over the road (${[r.left, r.top, r.right, r.bottom].map(Math.round)})`);
        }
        return bad;
      });
      await capture(page, info, `sides-${width}x${height}`);
      expect(out, `${width}x${height}`).toEqual([]);
    }
  } finally {
    await ctx.close();
  }
});
