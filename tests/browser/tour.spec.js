import { test, expect, boot, answerDrive, INDONESIA, THAILAND } from './helpers.js';

/**
 * Rani's tour (ui/tour.js, the user's ask of 10 Dec 2026): after a new
 * player's first race, Rani says who she is, then shows each part of the
 * results and the home, a lit hole round the real button and everything else
 * dimmed and closed to clicks; where a step says "click it", the player's own
 * click on the real button goes there (Menu, Online and back), and the tour
 * goes on on the screen it leads to. Skipped, it's over for good.
 */

const g = (page, fn, arg) => page.evaluate(fn, arg);
const step = (page) => g(page, () => window.__game.tour.shown?.step.id || null);
/** The middle of what the tour has lit. */
const litAt = (page) => g(page, () => { const r = window.__game.tour.shown.el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });

/** A step up long enough for a key or tap to count (ui/tour.js DEAF: not in its first 0.3 s). */
const settled = (page) => page.waitForFunction(() => { const t = window.__game.tour; return !!t.shown && t.clock - t.shown.at > 0.35; }, null, { timeout: 15_000 });

async function waitStep(page, id) {
  await expect.poll(() => step(page), { timeout: 15_000 }).toBe(id);
  await settled(page);
}

/** Enter, one step at a time (each waited for), until step `id` is up. */
async function enterTo(page, id) {
  for (let i = 0; i < 20; i++) {
    await settled(page);
    const cur = await step(page);
    if (cur === id) break;
    await page.keyboard.press('Enter');
    await page.waitForFunction((cur) => { const s = window.__game.tour.shown?.step.id; return !!s && s !== cur; }, cur, { timeout: 8000 });
  }
  await waitStep(page, id);
}

test("after the first race: Rani's hello, the results and home lit one by one, the real buttons clicked through; skipped, it's over", async ({ page }) => {
  await boot(page, 'guide=on&talk=en');
  await page.locator('#startBtn').click();
  await answerDrive(page);
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 });
  expect(await g(page, () => window.__game.tour.active)).toBe(false); // (never before a race is done)
  await g(page, () => { const gm = window.__game; gm.player.progress = gm.track.length * gm.laps + 1; });
  await page.waitForFunction(() => window.__game.state === 'results', null, { timeout: 60_000 });

  // her hello: the big comic panel, once the coins have counted up
  const panel = page.locator('.gp');
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel.locator('.gp-tag')).toHaveText('RANI');
  await expect(panel.locator('.gp-line')).toContainText('Rani');
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  await expect(panel).toBeHidden();

  // the results' table: lit where it is, the rest dimmed
  await waitStep(page, 'table');
  const tour = page.locator('.gt');
  await expect(tour).toBeVisible();
  const [hole, table] = await g(page, () => ['.gt-hole', '#resultsTable'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
  expect(hole[0]).toBeLessThanOrEqual(table[0] + 1);
  expect(hole[1]).toBeLessThanOrEqual(table[1] + 1);
  expect(hole[2]).toBeGreaterThanOrEqual(table[2] - 1);
  expect(hole[3]).toBeGreaterThanOrEqual(table[3] - 1);
  await expect(tour.locator('.gp-tag')).toHaveText('RANI');
  await expect(tour.locator('.gt-n')).toContainText('/');

  // Enter goes on, step by step, to Menu: that one's the player's own click
  await enterTo(page, 'menu');
  const m = await litAt(page);
  await page.mouse.click(m.x, m.y);
  await page.waitForFunction(() => window.__game.state === 'menu', null, { timeout: 15_000 });

  // on the home: the coins; a click on START meanwhile never reaches it (on a step that
  // only tells, a tap anywhere goes on to the next, that's all)
  await waitStep(page, 'coinsHome');
  const start = await g(page, () => { const r = document.querySelector('#startBtn').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.click(start.x, start.y);
  await waitStep(page, 'box');
  expect(await g(page, () => window.__game.state)).toBe('menu');

  // on to Online: clicked, it opens, and the tour carries on in the lobby; back, and home again
  await enterTo(page, 'online');
  const o = await litAt(page);
  await page.mouse.click(o.x, o.y);
  await page.waitForFunction(() => window.__game.state === 'lobby', null, { timeout: 15_000 });
  await waitStep(page, 'lobbyFind');
  await page.keyboard.press('Enter');
  await waitStep(page, 'lobbyFriends');
  await page.keyboard.press('Enter');
  await waitStep(page, 'lobbyBack');
  const back = await litAt(page);
  await page.mouse.click(back.x, back.y);
  await page.waitForFunction(() => window.__game.state === 'menu', null, { timeout: 15_000 });
  await expect.poll(() => step(page), { timeout: 15_000 }).toBe('garageTap');

  // Esc: the tour off, kept off, and never offered again
  await page.waitForTimeout(350);
  await page.keyboard.press('Escape');
  await expect(tour).toBeHidden();
  expect(await g(page, () => [window.__game.tour.active, window.__game.tour.done])).toEqual([false, true]);
  expect(await g(page, () => window.__game.tour.start({ from: 'home' }))).toBe(false);
  // the home works as ever under where it was
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => ['countdown', 'race'].includes(window.__game.state), null, { timeout: 30_000 });
});

test("a player back for another visit: Rani's hello by their own name as the game loads, then the new home step by step; the day's gift waits for her", async ({ page }) => {
  // a player from before: races behind them, no tour yet; the day's gift due
  await boot(page, 'guide=on&talk=en', { daily: true });
  await g(page, () => { const gm = window.__game; gm.profile.races = 12; gm.profile.save(); });
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await page.waitForFunction(() => window.__game?.booted);
  // (signed in with Google: the name on their account, never the one they race under online)
  await g(page, () => { window.__game.accounts.session.data = { token: 'test', player: { givenName: 'Priya', name: 'Priya Sharma' } }; });
  const panel = page.locator('.gp');
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel.locator('.gp-line')).toHaveText('Hi Priya! Welcome back to Auto Rush!');
  await expect(page.locator('#daily')).toBeHidden(); // (her word first: the gift after)
  expect(await g(page, () => window.__game.tour.back)).toBe(true);
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter');
  await expect(panel.locator('.gp-line')).toContainText("I'm Rani");
  await expect(panel.locator('.gp-line')).toContainText('new look');
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter');
  await expect(panel).toBeHidden();
  // straight onto the home's steps (no results this time); signed in, the sign-in step says what
  // that keeps; the newest country in the game (Thailand, else Indonesia), the countries step says so
  await waitStep(page, 'coinsHome');
  expect(await g(page, () => ['signin', 'country', 'city'].map((id) => window.__game.tour.lineFor({ id })))).toEqual(['signedIn', THAILAND ? 'countryTh' : INDONESIA ? 'countryId' : null, null]);
  // skipped: over for good, and the gift comes now
  await page.keyboard.press('Escape');
  await expect(page.locator('.gt')).toBeHidden();
  await expect(page.locator('#daily')).toBeVisible({ timeout: 10_000 });
  expect(await g(page, () => window.__game.tour.done)).toBe(true);
});

test('a player back for another visit who isn’t signed in: hello without a name; one who raced first this visit: none until next time', async ({ page }) => {
  await boot(page, 'guide=on&talk=hi');
  await g(page, () => { const gm = window.__game; gm.profile.races = 40; gm.profile.save(); });
  await page.reload();
  await page.waitForFunction(() => window.__game?.booted);
  const panel = page.locator('.gp');
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel.locator('.gp-line')).toHaveText('Hi! Auto Rush mein phir se swagat hai!');
  // ✕: skipped (Esc and the ✕ alike)
  await page.locator('.gp-x').click();
  await expect(panel).toBeHidden();
  expect(await g(page, () => [window.__game.tour.active, window.__game.tour.done])).toEqual([false, true]);
  // ?tour=1 brings it back; a race this visit before it starts, and it waits for the next visit
  await page.goto(page.url().replace('talk=hi', 'talk=en') + '&tour=1');
  await page.waitForFunction(() => window.__game?.booted);
  await g(page, () => window.__game.startRace());
  await page.waitForFunction(() => ['countdown', 'race'].includes(window.__game.state), null, { timeout: 30_000 });
  await g(page, () => window.__game.enterMenu());
  await page.waitForTimeout(2500);
  expect(await g(page, () => [window.__game.tour.active, window.__game.tour.done])).toEqual([false, false]);
});

test("the tour's last step is START: the race starts, and the day's gift waits for the home after it, never over the race", async ({ page }) => {
  // a player back for another visit, the day's gift due: the tour first, the gift held for it
  await boot(page, 'guide=on&talk=en', { daily: true });
  await g(page, () => { const gm = window.__game; gm.profile.races = 12; gm.profile.save(); });
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await page.waitForFunction(() => window.__game?.booted);
  const panel = page.locator('.gp');
  await expect(panel).toBeVisible({ timeout: 20_000 });
  for (let i = 0; i < 2; i++) {
    await page.waitForTimeout(400);
    await page.keyboard.press('Enter');
  }
  await waitStep(page, 'coinsHome');
  // (straight on to its last step: START)
  await g(page, () => { const t = window.__game.tour; t._hide(); t.i = t.steps.findIndex((s) => s.id === 'start'); t._wait(); });
  await waitStep(page, 'start');
  await expect(page.locator('#daily')).toBeHidden();
  // the gift, watched from here: it must not come up at all on the way into the race
  await g(page, () => {
    window.__dailyUp = false;
    const d = document.getElementById('daily');
    new MutationObserver(() => { if (!d.classList.contains('hidden')) window.__dailyUp = true; }).observe(d, { attributes: true, attributeFilter: ['class'] });
  });
  await page.locator('#startBtn').click();
  await answerDrive(page);
  await page.waitForFunction(() => ['countdown', 'race'].includes(window.__game.state), null, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  expect(await g(page, () => window.__game.tour.done)).toBe(true);
  await expect(page.locator('#daily')).toBeHidden();
  expect(await g(page, () => window.__dailyUp)).toBe(false);
  // back on the home: the gift's there, unclaimed
  await g(page, () => { const gm = window.__game; gm._raceLeft('quit'); gm.enterMenu(); });
  await expect(page.locator('#daily')).toBeVisible({ timeout: 10_000 });
});
