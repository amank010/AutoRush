import { test, expect, boot, capture, answerDrive } from './helpers.js';

/**
 * A new player's starter route (progress/starter.js): the first race one lap
 * of Cyber City on Easy with the controls card over a longer countdown, the
 * rivals holding their fire, a first-race bonus; then BUY & RACE NH-48, three
 * laps on Easy; Normal once Mahipalpur is bought, with its banner. And what
 * the player picks themselves stays.
 */

const g = (page, fn, arg) => page.evaluate(fn, arg);
const finish = (page) => g(page, () => { const game = window.__game; game.player.progress = game.track.progressAtLap(game.laps) + 1; });
const events = (page, name) => g(page, (name) => (window.__events || []).filter(([n]) => n === name).map(([, p]) => p), name);

/** From the results back to the menu, past whatever pops up over them first. */
async function toMenu(page) {
  // (the points counted in, then an upgrade or the sign-in box, if either is due)
  for (let i = 0; i < 25; i++) {
    let shown = null;
    for (const id of ['#acctLater', '#upPopLater']) if (await page.locator(id).isVisible()) shown = id;
    if (shown) {
      await page.locator(shown).click();
      break;
    }
    await page.waitForTimeout(200);
  }
  await page.locator('#menuBtn').click();
  await page.waitForFunction(() => window.__game.state === 'menu');
  if (await page.locator('#dailyClaim').isVisible()) await page.locator('#dailyClaim').click();
}

test("a new player's first races: one lap on Easy with the controls, rivals holding fire, then Normal by itself", async ({ page }, info) => {
  test.skip(!['chromium', 'phone'].includes(info.project.name), 'one desktop, one touch screen');
  await boot(page, '', { starter: true });
  await expect(page.locator('#setupSummary')).toHaveText(/^1 lap · Easy · /);
  expect((await events(page, 'game_ready'))[0]).toMatchObject({ new_player: 1 });

  // race 1: the card over a longer countdown, for whatever the player holds
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'countdown');
  await expect(page.locator('#coach')).toBeVisible();
  const touch = info.project.name === 'phone';
  // (a touch screen is asked first how it wants to drive: arrows)
  if (touch) await answerDrive(page);
  await expect(page.locator('#coach')).toContainText(touch ? 'Steer' : 'SPACE');
  await expect(page.locator('#coach')).toContainText('Finish to bank your coins');
  expect(await g(page, () => document.body.classList.contains('coach-steer'))).toBe(touch);
  const race = await g(page, () => ({ laps: window.__game.laps, diff: window.__game.settings.difficulty, starter: window.__game.race.starter, first: window.__game.race.first, countdown: window.__game.race.countdown }));
  expect(race).toMatchObject({ laps: 1, diff: 'easy', starter: true, first: true });
  expect(race.countdown).toBeGreaterThan(4.5); // (3-2-1, and the card first)
  // the race's banners wait for the card (a phone has no room for both)
  await expect(page.locator('#notify')).not.toHaveClass(/show/);
  await capture(page, info, 'coach');
  expect(await events(page, 'first_race_start')).toHaveLength(1);
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 15_000 });
  await expect(page.locator('#coach')).toBeHidden({ timeout: 5_000 });
  await expect(page.locator('#notify')).toHaveClass(/show/);

  // the rivals hold their fire: the player held on the grid while the pack behind drives
  // up and past it (on Easy, outside a starter race, they open up within a second or so)
  const fired = await g(page, async () => {
    const game = window.__game;
    game.player.frozen = true;
    let n = 0;
    for (let i = 0; i < 150; i++) {
      await new Promise((res) => requestAnimationFrame(res));
      for (const r of game.ai.keys()) if (r.arms?.trigger) n++;
    }
    game.player.frozen = false;
    return { n, hp: game.player.hp, max: game.player.hpMax };
  });
  expect(fired.n).toBe(0);
  expect(fired.hp).toBe(fired.max);

  await finish(page);
  await page.waitForFunction(() => window.__game.state === 'results');
  await expect(page.locator('#rwMult')).toHaveText('Starter race · full coins');
  await expect(page.locator('#rwList')).toContainText('First race bonus');
  await expect(page.locator('#rwTomorrowText')).toContainText('Tomorrow:');
  // the route's next stop, NH-48, in reach after one race: BUY & RACE
  await expect(page.locator('#resRoute')).toBeVisible({ timeout: 5_000 });
  await expect(page.locator('#rrName')).toHaveText('NH-48');
  await expect(page.locator('#rrBuy')).toBeVisible();
  await capture(page, info, 'results');
  expect(await events(page, 'first_race_finish')).toHaveLength(1);

  // race 2: bought and raced in one tap, three laps, still Easy
  await page.waitForTimeout(800); // (a tap in the results' first moment is ignored)
  if (await page.locator('#acctLater').isVisible()) await page.locator('#acctLater').click();
  await page.locator('#rrBuy').click();
  await page.waitForFunction(() => window.__game.state === 'countdown');
  await expect(page.locator('#coach')).toBeHidden();
  expect(await g(page, () => [window.__game.track.layout.id, window.__game.laps, window.__game.settings.difficulty, window.__game.race.starter, window.__game.race.first, window.__game.race.countdown < 4])).toEqual(['nh48', 3, 'easy', true, false, true]);
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 15_000 });
  await finish(page);
  await page.waitForFunction(() => window.__game.state === 'results');
  await expect(page.locator('#rwList')).not.toContainText('First race bonus');

  // Mahipalpur bought: the route's done, Normal by itself, and the banner says so
  await toMenu(page);
  await g(page, () => { const game = window.__game; game.profile.add(1500); game._refreshWallet(); });
  await page.locator('#trackTabs [data-v=mahipalpur]').click();
  await expect(page.locator('#startLabel')).toHaveText('BUY & RACE');
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'countdown');
  expect(await g(page, () => [window.__game.track.layout.id, window.__game.laps, window.__game.settings.difficulty, window.__game.race.starter])).toEqual(['mahipalpur', 3, 'normal', false]);
  await expect.poll(() => g(page, () => [document.getElementById('notifyTitle').textContent, ...window.__game.notes.map((n) => n.title)]), { timeout: 10_000 }).toContain('FULL ACTION!');
});

test('what a new player picks in the race setup is theirs: the starter races leave it be', async ({ page }) => {
  test.skip(test.info().project.name !== 'chromium', 'settings logic: one engine is enough');
  await boot(page, '', { starter: true });
  await page.locator('#setupBtn').click();
  await page.locator('[data-opt="difficulty"] [data-v="hard"]').click();
  await page.locator('[data-opt="laps"] [data-v="5"]').click();
  await page.locator('#setupDone').click();
  await expect(page.locator('#setupSummary')).toHaveText(/^5 laps · Hard · /);
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'countdown');
  // still their first race (the controls card), but no starter race: Hard, as picked
  await expect(page.locator('#coach')).toBeVisible();
  expect(await g(page, () => [window.__game.laps, window.__game.race.starter, window.__game.race.first])).toEqual([5, false, true]);
  // and it survives a reload
  await page.reload();
  await page.waitForFunction(() => window.__game?.booted);
  await expect(page.locator('#setupSummary')).toHaveText(/^5 laps · Hard · /);
});

test('a quit race says why, and how far it got (where newcomers give up)', async ({ page }) => {
  test.skip(test.info().project.name !== 'chromium', 'analytics logic: one engine is enough');
  await boot(page, '', { starter: true });
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 15_000 });
  await page.keyboard.press('p');
  await page.locator('#quitBtn').click();
  await page.waitForFunction(() => window.__game.state === 'menu');
  expect(await events(page, 'race_left')).toEqual([expect.objectContaining({ reason: 'quit', lap: 1, first_race: 1, starter: 1 })]);
  // and a restart of it isn't another newcomer
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'countdown');
  expect(await events(page, 'first_race_start')).toHaveLength(1);
});
