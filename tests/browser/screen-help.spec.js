/**
 * An ad blocker hiding the Online screen (ui/screenHelp.js): EasyList's ##.has-ad did, on
 * 22 Dec 2026, and the player saw only the spinning auto. A blocker's rule is a stylesheet
 * rule (display:none), so the tests add one: the box says what to do, Back (or Esc) goes
 * home, RELOAD reloads; with nothing hidden it never comes.
 */
import { test, expect, boot } from './helpers.js';

const boxOpen = (page) => page.evaluate(() => !!document.getElementById('screenHelp')?.open);

test('an ad blocker hiding the Online screen: a box says so, Back goes home, RELOAD reloads', async ({ page }, info) => {
  await boot(page);
  // (the whole screen, as ##.has-ad hid it)
  const rule = await page.addStyleTag({ content: '#lobby { display: none !important; }' });
  await page.locator('#mpBtn').click();
  const box = page.locator('#screenHelp');
  await expect(box).toBeVisible({ timeout: 5000 });
  await expect(box.locator('#screenHelpTitle')).toHaveText('TURN OFF YOUR AD BLOCKER');
  await expect(box.locator('#screenHelpText')).toHaveText('Your ad blocker is hiding this screen.Turn it off for this site, then reload.');
  // (in the window, its buttons whole: every size the projects have)
  for (const id of ['#screenHelpTitle', '#screenHelpReload', '#screenHelpBack']) {
    const r = await page.locator(id).boundingBox();
    const vp = page.viewportSize();
    expect(r && r.x >= 0 && r.y >= 0 && r.x + r.width <= vp.width && r.y + r.height <= vp.height, `${id} in the window`).toBe(true);
  }
  await page.screenshot({ path: info.outputPath('screen-help.png') });
  await page.locator('#screenHelpBack').click();
  await expect(box).toBeHidden();
  await page.waitForFunction(() => window.__game.state === 'menu');
  await expect(page.locator('#menu')).toBeVisible();

  // only the panel hidden (a rule on its attribute, say): the same box; RELOAD reloads the game
  await rule.evaluate((el) => el.remove());
  await page.addStyleTag({ content: '#lobby .lobby-panel { display: none !important; }' });
  await page.locator('#mpBtn').click();
  await expect(box).toBeVisible({ timeout: 5000 });
  await Promise.all([page.waitForEvent('load'), page.locator('#screenHelpReload').click()]);
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await page.waitForFunction(() => window.__game?.booted);
  expect(await boxOpen(page)).toBe(false);
});

test('the room’s view hidden: the box comes with the room, Esc leaves it; nothing hidden, no box', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'one engine is enough for the room');
  await boot(page);
  await page.locator('#mpBtn').click();
  await expect(page.locator('#lobbyEntry')).toBeVisible();
  await page.waitForTimeout(2500);
  expect(await boxOpen(page), 'no box over a screen that shows').toBe(false);
  await page.addStyleTag({ content: '#lobbyRoom { display: none !important; }' });
  await page.locator('#mpCreate').click();
  await page.waitForFunction(() => window.__game.mp.inRoom, null, { timeout: 15_000 });
  await expect(page.locator('#screenHelp')).toBeVisible({ timeout: 5000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('#screenHelp')).toBeHidden();
  await page.waitForFunction(() => window.__game.state === 'menu' && !window.__game.mp.inRoom);
});
