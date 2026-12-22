import { test, expect, boot } from './helpers.js';

// Jingle Rush, the Christmas event (race/christmas.js, ui/christmas.js, Park Street): the
// build players get, its clock set by the server's Date (core/eventClock.js), here the answer
// to its version.json?clock= HEAD made to say the day under test.

const IST = (y, mo, d, h = 0) => Date.UTC(y, mo, d, h) - 5.5 * 3600e3;

async function serverDay(page, at) {
  await page.unroute(/version\.json\?clock=/).catch(() => {});
  await page.route(/version\.json\?clock=/, (route) => route.fulfill({ status: 200, headers: { date: new Date(at).toUTCString(), 'content-type': 'application/json' }, body: '{}' }));
}

const card = (page) => page.locator('#xmasCard');

test('the card through the dates: none on the 22nd, counting down on the 23rd, gone on 4 January', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'the event dates; the race and the sheet have their own tests');
  test.setTimeout(180_000);
  await serverDay(page, IST(2026, 11, 22, 21));
  await boot(page);
  await page.waitForTimeout(1500); // (the clock asked: the card would be up by now)
  await expect(card(page)).toBeHidden();

  await serverDay(page, IST(2026, 11, 23, 9));
  await boot(page);
  await expect(card(page)).toBeVisible();
  await expect(card(page).locator('.xc-days')).toHaveText(/^OPENS IN 15H/);
  await card(page).click();
  await expect(page.locator('#xmasSheet')).toBeVisible();
  // (the 23rd: nobody races it yet)
  await expect(page.locator('#xmasGo')).toBeDisabled();
  await expect(page.locator('#xmasGo span')).toHaveText('OPENS 24 DEC');
  // Enter on the sheet never starts the home's race behind it (the user, 22 Dec); Esc closes it
  await page.keyboard.press('Enter');
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__game.state)).toBe('menu');
  await expect(page.locator('#xmasSheet')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#xmasSheet')).toBeHidden();
  expect(await page.evaluate(() => window.__game.state)).toBe('menu');

  await serverDay(page, IST(2027, 0, 4, 0));
  await boot(page);
  await page.waitForTimeout(1500);
  await expect(card(page)).toBeHidden();
});

test('Christmas Eve: the card, the sheet, a whole Park Street race with midnight and the sack, its results, a finish counted', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'complete event race in the actual game scene');
  test.setTimeout(420_000);
  await serverDay(page, IST(2026, 11, 24, 20));
  await boot(page);
  await expect(card(page)).toBeVisible();
  await expect(card(page).locator('.xc-days')).toHaveText('11 DAYS LEFT');
  await card(page).click();
  await expect(page.locator('#xmasSheet')).toBeVisible();
  await expect(page.locator('#xmasSheet [data-id="barasingha"] .xa-have')).toHaveText('0 / 2');
  await page.evaluate(() => {
    const g = window.__game;
    g.settings.difficulty = 'normal';
    g.params.set('police', 'off'); // (the autopilot running a red could get itself arrested: see police.spec.js)
  });
  await expect(page.locator('#xmasGo')).toBeEnabled();
  // (Enter on the open sheet: its own RACE PARK STREET, not the home's race on Cyber City)
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.state === 'countdown', null, { timeout: 60_000 });
  expect(await page.evaluate(() => window.__game.track.layout.id)).toBe('parkstreet');
  const start = await page.evaluate(() => {
    const g = window.__game;
    // (the card's three autos out racing, under their own names: the user, 22 Dec)
    const prizes = g.vehicles.filter((v) => v !== g.player && v.livery.reward).map((v) => `${v.livery.id}:${v.name}`).sort();
    return { track: g.track.layout.id, laps: g.laps, music: g.audio.jukebox?.festive ?? null, snow: !!g.world.magicSnow, niceList: !!g.rewards.niceList, grid: g.vehicles.length, prizes };
  });
  expect(start).toEqual({ track: 'parkstreet', laps: 3, music: 'only', snow: false, niceList: true, grid: 8, prizes: ['barasingha:Barasingha', 'christmas-baba:Christmas Baba', 'taara:Taara'] });
  const race = await page.evaluate(() => {
    const g = window.__game;
    g.debugAutopilot('normal');
    let frames = 0;
    let midnightLap = null;
    let sackLap = null;
    while (g.state !== 'results' && frames < 420 * 60) {
      // (kept on its wheels: a rival's guns can wreck the autopilot in three laps on Normal, and
      // this is about the event's race reaching its flag, not about the fighting)
      if (g.player.hpMax) g.player.hp = g.player.hpMax;
      g.update(1 / 60);
      frames++;
      if (midnightLap == null && g.race?.midnight) midnightLap = g.player.lapsDone;
      if (sackLap == null && g.race?.sackOut) sackLap = g.player.lapsDone;
    }
    return { state: g.state, finished: g.player.finished, midnightLap, sackLap, snow: !!g.world.magicSnow, laps: g.laps };
  });
  // midnight as the leader starts the last lap (the player's own lap then: the last but one at
  // most), the sack out on the player's last lap, the snow on till the flag
  expect(race).toMatchObject({ state: 'results', finished: true, sackLap: 2, snow: true, laps: 3 });
  expect(race.midnightLap).toBeLessThanOrEqual(2);
  await expect(page.locator('#results')).toBeVisible();
  await expect(page.locator('#resultKicker')).toHaveText('JINGLE RUSH · PARK STREET');
  await expect(page.locator('#againBtn')).toContainText('Park Street');
  // no cup on an event's race
  await expect(page.locator('#resultsTable')).not.toHaveClass(/cup-on/);
  if (await page.locator('#upPopLater').isVisible()) await page.locator('#upPopLater').click();
  await page.locator('#menuBtn').click();
  await page.waitForFunction(() => window.__game.state === 'menu');
  await card(page).click();
  await expect(page.locator('#xmasSheet [data-id="barasingha"] .xa-have')).toHaveText('1 / 2');
});

test("a home left open at midnight on the 22nd: Dr. D's card goes and the Christmas card takes its place at once", async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'the event dates');
  test.setTimeout(180_000);
  // (the server's clock 25 s before 00:00 IST on the 23rd: Doomsday's last day)
  await serverDay(page, Date.UTC(2026, 11, 22, 18, 29, 35));
  await boot(page);
  await expect(page.locator('#doomCard')).toBeVisible();
  await expect(card(page)).toBeHidden();
  // one card or the other the whole way through, never neither, and the swap on the dot
  // (each card's own 15 s check would have left up to 15 s with no card)
  const swap = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const shown = (id) => !document.getElementById(id)?.classList.contains('hidden');
        let gap = 0;
        let both = 0;
        const t0 = performance.now();
        const iv = setInterval(() => {
          const d = shown('doomCard');
          const x = shown('xmasCard');
          if (!d && !x) gap++;
          if (d && x) both++;
          if (x || performance.now() - t0 > 40_000) {
            clearInterval(iv);
            resolve({ doom: d, xmas: x, gap, both });
          }
        }, 20);
      })
  );
  expect(swap).toEqual({ doom: false, xmas: true, gap: 0, both: 0 });
  await expect(card(page).locator('.xc-days')).toHaveText('OPENS IN 1D 0H');
});

test('a goal met in a race left early: opening the card gives its autos, kept in the garage', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'the prize path; the race has its own test');
  test.setTimeout(180_000);
  await serverDay(page, IST(2026, 11, 27, 12));
  await boot(page);
  // (two finishes and gifts on three days, saved where the game keeps its saves: the CrazyGames
  // SDK's data where it's up, else localStorage, core/crazygames.js)
  await page.evaluate(() => {
    const v = JSON.stringify({ finishes: 2, days: ['2026-12-24', '2026-12-25', '2026-12-26'], won: {} });
    const sdk = window.CrazyGames?.SDK;
    if (sdk?.data) sdk.data.setItem('autorush.xmasGoals', v);
    localStorage.setItem('autorush.xmasGoals', v);
  });
  await expect(card(page)).toBeVisible();
  expect(await page.evaluate(() => ['barasingha', 'taara', 'christmas-baba'].map((id) => window.__game.profile.owns(id)))).toEqual([false, false, false]);
  await card(page).click();
  await expect(page.locator('#xmasSheet')).toBeVisible();
  expect(await page.evaluate(() => ['barasingha', 'taara', 'christmas-baba'].map((id) => window.__game.profile.owns(id)))).toEqual([true, true, false]);
  // (a won auto: DRIVE in place of its count; one not won keeps its count, and no button)
  await expect(page.locator('#xmasSheet [data-id="barasingha"] .xa-drive')).toHaveText('DRIVE');
  await expect(page.locator('#xmasSheet [data-id="taara"] .xa-drive')).toHaveText('DRIVE');
  await expect(page.locator('#xmasSheet [data-id="barasingha"] .xa-have')).toBeHidden();
  await expect(page.locator('#xmasSheet [data-id="christmas-baba"] .xa-have')).toHaveText('NOT YET');
  await expect(page.locator('#xmasSheet [data-id="christmas-baba"] .xa-drive')).toBeHidden();
  await expect(card(page).locator('.xc-sub')).toHaveText('Park Street · 2/3 autos won');
  // picked on the card: the home's auto, the one the race takes (the user, 22 Dec: "choose these autos from the card itself")
  await page.locator('#xmasSheet [data-id="taara"] .xa-drive').click();
  await expect(page.locator('#xmasSheet [data-id="taara"] .xa-drive')).toHaveText(/DRIVING/);
  await expect(page.locator('#xmasSheet [data-id="barasingha"] .xa-drive')).toHaveText('DRIVE');
  expect(await page.evaluate(() => { const g = window.__game; return g.fleet[g.settings.livery]?.livery?.id; })).toBe('taara');
  // (a click on an auto not won does nothing)
  await page.locator('#xmasSheet [data-id="christmas-baba"] img').click();
  await expect(page.locator('#xmasSheet [data-id="taara"] .xa-drive')).toHaveText(/DRIVING/);
});

test('the card on an upright phone: whole, or out of sight till the first tap, never half under the auto’s row', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the upright phones’ place for it; the side menu’s is in responsive.spec.js');
  test.setTimeout(120_000);
  await serverDay(page, IST(2026, 11, 23, 9));
  await boot(page);
  await expect(card(page)).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  // where the card is, and how much of it something else is over (corners aside: they're round)
  const look = () =>
    page.evaluate(() => {
      const c = document.getElementById('xmasCard');
      if (!c.checkVisibility({ visibilityProperty: true })) return 'out of sight';
      const r = c.getBoundingClientRect();
      let over = 0;
      for (const y of [0.1, 0.5, 0.9]) for (const x of [0.1, 0.5, 0.9]) if (!document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)?.closest('#xmasCard')) over++;
      return over ? `covered at ${over} of 9 points` : 'whole';
    });
  const prompt = (on) => page.evaluate((v) => document.getElementById('soundHint').classList.toggle('hidden', !v), on);
  const seen = {};
  for (const [width, height] of [[390, 664], [393, 659], [360, 640], [412, 732], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await prompt(true);
    await page.waitForTimeout(350);
    const first = await look();
    await prompt(false);
    await page.waitForTimeout(350);
    seen[`${width}x${height}`] = [first, await look()];
  }
  // (the smallest has no room for the prompt and the card both)
  expect(seen).toEqual({ '390x664': ['whole', 'whole'], '393x659': ['whole', 'whole'], '360x640': ['whole', 'whole'], '412x732': ['whole', 'whole'], '320x568': ['out of sight', 'whole'] });
});
