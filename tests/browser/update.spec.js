import { test, expect, boot, capture } from './helpers.js';

// A new version going up while somebody plays: never a sudden drop. The
// "NEW UPDATE INCOMING" box first, then a restart into the new version, and a
// word after it (ui/update.js, core/updates.js; the race server's side is in
// server/tests/test_update.py, through a real SIGTERM).

const dialog = (page) => page.locator('#updateDialog');

test('a new version of the game: the box and its countdown, RESTART NOW, and the new version says so', async ({ page }, info) => {
  test.skip(!['chromium', 'phone'].includes(info.project.name), 'one desktop and one phone engine');
  let newer = true;
  await page.route('**/version.json*', (route) => (newer ? route.fulfill({ json: { build: 'the-next-version' } }) : route.continue()));
  await boot(page, 'updates=1');
  await expect(dialog(page)).toBeVisible();
  await expect(page.locator('#updateTitle')).toHaveText('NEW UPDATE INCOMING!');
  await expect(page.locator('#updateText')).toContainText('A new version of Auto Rush');
  const first = Number(await page.locator('#updateCount').textContent());
  expect(first).toBeGreaterThan(5);
  await expect.poll(async () => Number(await page.locator('#updateCount').textContent())).toBeLessThan(first);
  await page.evaluate(() => { window.__game.updates.left = 60; }); // (time to look at it on a slow machine)
  // in front of the home screen: Esc doesn't wave it away, and the game's keys don't start a race under it
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeVisible();
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeVisible();
  expect(await page.evaluate(() => window.__game.state)).toBe('menu');
  await capture(page, info, 'update-box');
  newer = false; // (the restart loads the new version: it is the live one now)
  await Promise.all([page.waitForEvent('load'), page.locator('#updateNow').click()]);
  await page.waitForFunction(() => window.__game?.booted, null, { timeout: 60_000 });
  await expect(page.locator('#notifyTitle')).toHaveText('UPDATED!');
  await expect(page.locator('#notifyText')).toContainText('new version');
  await expect(dialog(page)).toBeHidden();
});

test('a new version found mid-race waits for the finish: a banner now, the countdown on the results', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'flow, not layout');
  await boot(page);
  await page.evaluate(() => { window.__game.settings.laps = 1; });
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  // (a track's file of this version gone: what a new version going up does to an open game)
  await page.evaluate(() => window.dispatchEvent(new Event('autorush:stale')));
  await expect(page.locator('#notifyTitle')).toHaveText('NEW UPDATE READY');
  await expect(dialog(page)).toBeHidden();
  expect(await page.evaluate(() => window.__game.state)).toBe('race');
  await page.evaluate(() => { const g = window.__game; g.player.progress = g.track.length + 1; });
  await expect(page.locator('#results')).toBeVisible();
  await expect(dialog(page)).toBeVisible();
  expect(await dialog(page).evaluate((d) => d.matches(':modal'))).toBe(true);
  await expect(page.locator('#updateText')).toContainText('A new version');
  expect(Number(await page.locator('#updateCount').textContent())).toBeGreaterThan(5);
  await capture(page, info, 'update-after-race');
});

test('the race server being replaced: after this race, a countdown in the race banner that leaves the keys to the driver, the box at the finish, a restart out of the room', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'flow, not layout');
  await boot(page);
  await page.evaluate(() => { window.__game.settings.laps = 1; });
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  const say = (m) => page.evaluate((m) => window.__game.mp._message(JSON.stringify(m)), m);
  await say({ t: 'update', race: true, in: 290 });
  await expect(page.locator('#notifyTitle')).toHaveText('NEW UPDATE INCOMING');
  await expect(dialog(page)).toBeHidden();
  // (a room in the address: the restart forgets it, the room went with the old server)
  await page.evaluate(() => history.replaceState(null, '', location.pathname + location.search + '&room=4321'));
  // no time left for the race: the countdown in the race banner, held up; the box waits
  await say({ t: 'update', in: 12 });
  await expect(page.locator('#notifyTitle')).toHaveText('NEW UPDATE INCOMING!');
  await expect(page.locator('#notifyText')).toHaveText(/^The race server restarts in \d+s$/);
  const shown = Number((await page.locator('#notifyText').textContent()).match(/(\d+)s/)[1]);
  await expect.poll(async () => Number((await page.locator('#notifyText').textContent()).match(/(\d+)s/)[1])).toBeLessThan(shown);
  await expect(dialog(page)).toBeHidden();
  // the keys still drive, and other news waits behind it
  await page.keyboard.down('Space');
  await expect.poll(() => page.evaluate(() => window.__game.input.keys.has('nitro'))).toBe(true);
  await page.keyboard.up('Space');
  await page.evaluate(() => window.__game.notify({ icon: 'rain', title: 'MONSOON MODE', text: 'Rain on' }));
  await page.waitForTimeout(400);
  await expect(page.locator('#notifyTitle')).toHaveText('NEW UPDATE INCOMING!');
  expect(await page.evaluate(() => window.__game.state)).toBe('race');
  await capture(page, info, 'update-in-race');
  // the race over before the countdown: the box in front of the player, with the time that's left
  const reloaded = page.waitForEvent('load', { timeout: 30_000 });
  await page.evaluate(() => { const g = window.__game; g.player.progress = g.track.length + 1; });
  await expect(page.locator('#results')).toBeVisible();
  await expect(dialog(page)).toBeVisible();
  expect(await dialog(page).evaluate((d) => d.matches(':modal'))).toBe(true);
  await expect(page.locator('#updateText')).toContainText('race server');
  expect(Number(await page.locator('#updateCount').textContent())).toBeLessThan(12);
  await expect(page.locator('#notifyTitle')).not.toHaveText('NEW UPDATE INCOMING!');
  await capture(page, info, 'update-on-results');
  await reloaded;
  await page.waitForFunction(() => window.__game?.booted, null, { timeout: 60_000 });
  expect(new URL(page.url()).searchParams.get('room')).toBeNull();
  await expect(page.locator('#notifyTitle')).toHaveText('UPDATED!');
  await expect(page.locator('#notifyText')).toContainText('rooms closed');
});

test('the race server gone with no countdown seen: the box still comes first, for a moment, then the restart', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'flow, not layout');
  await boot(page);
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  const reloaded = page.waitForEvent('load', { timeout: 30_000 });
  const t0 = Date.now();
  // (what the socket closing with UPDATE_CLOSE says: Multiplayer._closed)
  await page.evaluate(() => window.__game.updates.server({ now: true }));
  await expect(dialog(page)).toBeVisible();
  await expect(page.locator('#updateTitle')).toHaveText('UPDATING…');
  await expect(page.locator('.update-count')).toBeHidden();
  await expect(page.locator('#updateNow')).toBeHidden(); // (nothing left to press)
  await capture(page, info, 'update-now');
  await reloaded;
  expect(Date.now() - t0).toBeGreaterThan(1200);
});
