import { test, expect, boot, answerDrive, routeOutOfReach } from './helpers.js';

/**
 * Rani and Ustaad (ui/guide.js, the user's design of 9 Dec 2026): at a new
 * player's first drift the race all but stops under a comic panel, two of
 * Rani's (Ustaad has the weapons since 10 Dec), the N₂O button lit where it is; Space or a tap goes on, the
 * last one and the race runs on at once. In the player's language. Rani's
 * note on the daily gift.
 */

const g = (page, fn, arg) => page.evaluate(fn, arg);

async function race(page, query) {
  await boot(page, `guide=on&${query}`);
  await page.locator('#startBtn').click();
  await answerDrive(page);
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 });
}

test("the first drift: Rani's two panels over the race in slow motion, the real N₂O lit; it goes straight on after", async ({ page }) => {
  await race(page, 'talk=en');
  const touch = await g(page, () => document.body.classList.contains('touch'));
  await g(page, () => { window.__game.player.nitro = 0.6; });
  expect(await g(page, () => window.__game.guide.say('drift'))).toBe(true);
  const panel = page.locator('.gp');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.gp-tag')).toHaveText('RANI');
  await expect(panel.locator('.gp-line .gl-n2o')).toBeVisible();
  await expect(panel.locator('.gp-more span')).toContainText('1 / 2');
  // the race all but stopped under it
  await expect.poll(() => g(page, () => window.__game.guide.slow), { timeout: 2000 }).toBeLessThan(0.1);
  // what's lit is the HUD's own N₂O button: the ring round it
  const [ring, btn] = await g(page, () => ['.gp-ring', '#nitroBtn'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  expect(Math.abs(ring[0] - btn[0])).toBeLessThan(4);
  expect(Math.abs(ring[1] - btn[1]) - (touch ? 0 : 9)).toBeLessThan(4); // (a computer's ring takes in the key written under it)
  // the character never stands on it
  const clear = await g(page, () => {
    const a = document.querySelector('.gp-who').getBoundingClientRect();
    const b = document.querySelector('#nitroBtn').getBoundingClientRect();
    return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
  });
  expect(clear).toBe(true);

  // on: her second, with the key or button for nitro; Space here is "go on", never nitro
  await page.waitForTimeout(400);
  if (touch) await panel.click({ position: { x: 20, y: 200 } });
  else await page.keyboard.press('Space');
  await expect(panel.locator('.gp-more span')).toContainText('2 / 2');
  await expect(panel.locator('.gp-tag')).toHaveText('RANI');
  await expect(panel.locator('.gp-line .gl-key')).toHaveText(touch ? 'N2O' : 'SPACE');
  expect(await g(page, () => window.__game.player.nitroActive)).toBe(false);

  // the last one: off, and the race at full speed again, not paused
  await page.waitForTimeout(400);
  if (touch) await panel.click({ position: { x: 20, y: 200 } });
  else await page.keyboard.press('Space');
  await expect(panel).toBeHidden();
  await expect.poll(() => g(page, () => window.__game.guide.slow), { timeout: 3000 }).toBe(1);
  expect(await g(page, () => [window.__game.state, window.__game.paused])).toEqual(['race', false]);
  expect(await g(page, () => window.__game.player.nitroActive)).toBe(false);
  // once, ever
  expect(await g(page, () => window.__game.guide.say('drift'))).toBe(false);
  expect(await g(page, () => window.__game.guide.store('guide'))).toContain('drift'); // (kept: core/storage.js)
});

test('Rani and Ustaad talk in the player\'s state\'s language, its own script; the ✕ ends a talk at once', async ({ page }) => {
  await race(page, 'where=IN-TN');
  expect(await g(page, () => window.__game._talkLang())).toBe('ta');
  await g(page, () => window.__game.guide.say('drift'));
  const line = page.locator('.gp .gp-line');
  await expect(line).toContainText('டிரிஃப்ட்');
  expect(await line.evaluate((el) => getComputedStyle(el).fontFamily)).toContain('Baloo Thambi 2');
  await page.locator('.gp .gp-x').click();
  await expect(page.locator('.gp')).toBeHidden();
  expect(await g(page, () => window.__game.guide.talking)).toBe(false);
  // Settings → Language picks one by hand
  await g(page, () => { window.__game.settings.talk = 'kn'; });
  expect(await g(page, () => window.__game._talkLang())).toBe('kn');
});

test("Rani stands with the daily gift, saying her line; she goes with it", async ({ page }) => {
  await boot(page, 'talk=en&news=0');
  await g(page, () => {
    const game = window.__game;
    game.profile.races = 3;
    game.params.delete('nodaily');
    game._maybeDaily();
  });
  await expect(page.locator('#daily')).toBeVisible();
  const note = page.locator('#daily .gn');
  await expect(note.locator('.gn-say')).toBeVisible();
  await expect(note.locator('.gn-line')).toContainText('gift');
  // her balloon is inside the screen and clear of the CLAIM button
  const [say, claim, W, H] = await g(page, () => [document.querySelector('.gn-say').getBoundingClientRect().toJSON(), document.querySelector('#dailyClaim').getBoundingClientRect().toJSON(), innerWidth, innerHeight]);
  expect(say.left).toBeGreaterThanOrEqual(0);
  expect(say.right).toBeLessThanOrEqual(W);
  expect(say.top).toBeGreaterThanOrEqual(0);
  expect(say.bottom).toBeLessThanOrEqual(H);
  expect(say.bottom <= claim.top || say.top >= claim.bottom || say.right <= claim.left || say.left >= claim.right).toBe(true);
  await page.locator('#dailyClaim').click();
  await expect(page.locator('.gn')).toHaveCount(0);
});

test('Settings → Guide: Ustaad takes every one of Rani\'s places (a race talk, her words, the daily gift), said as a man', async ({ page }) => {
  await boot(page, 'guide=on&talk=hi&news=0');
  // the switch in Settings: Rani by default, Ustaad once picked
  await g(page, () => window.__game.settingsUI.open());
  await expect(page.locator('#hostSeg button[data-v="rani"]')).toHaveAttribute('aria-checked', 'true');
  await page.locator('#hostSeg button[data-v="ustaad"]').click();
  await expect(page.locator('#hostSeg button[data-v="ustaad"]')).toHaveAttribute('aria-checked', 'true');
  expect(await g(page, () => window.__game.settings.host)).toBe('ustaad');
  await g(page, () => window.__game.settingsUI.close());
  // the daily gift's note: his picture and tag
  await g(page, () => window.__game.guide.note('daily', {}));
  const note = page.locator('.gn');
  await expect(note.locator('.gp-tag')).toHaveText('USTAAD');
  expect(await note.locator('.gn-who').getAttribute('src')).toContain('ustaad.webp');
  await g(page, () => window.__game.guide.hideNote());
  // a race talk of Rani's: Ustaad's picture and tag, on his side
  await page.locator('#startBtn').click();
  await answerDrive(page);
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 });
  await g(page, () => window.__game.guide.say('drift'));
  const panel = page.locator('.gp');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.gp-tag')).toHaveText('USTAAD');
  expect(await panel.getAttribute('data-who')).toBe('ustaad');
  expect(await panel.locator('.gp-who').getAttribute('src')).toContain('ustaad.webp');
  await page.locator('.gp .gp-x').click();
  await expect(panel).toBeHidden();
  // her hello, his words: "Main Ustaad hoon … dikhata hoon"
  await g(page, () => window.__game.guide.show({ who: 'rani', face: 'point', say: { en: "I'm Rani.", hi: 'Main Rani hoon. Chalo, Auto Rush step by step dikhati hoon.' } }));
  await expect(panel.locator('.gp-line')).toHaveText('Main Ustaad hoon. Chalo, Auto Rush step by step dikhata hoon.');
});

test("a win's results: the coins count up, Rani's word on the win, and only then the upgrade pop-up", async ({ page }) => {
  await boot(page, 'guide=on&talk=en');
  await g(page, () => { const gm = window.__game; gm.tour.store('tour', 'done'); gm.tour._done = true; });
  // coins for an upgrade, the route's next buy far off (else BUY & RACE takes the pop-up's place),
  // and no sign-in box in its place
  await routeOutOfReach(page);
  await g(page, () => { const gm = window.__game; gm.profile.add(20000); gm._refreshWallet(); gm.signInPrompt = () => false; });
  await page.locator('#startBtn').click();
  await answerDrive(page);
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 });
  await g(page, () => { const gm = window.__game; gm.player.progress = gm.track.length * gm.laps + 1; });
  await page.waitForFunction(() => window.__game.state === 'results', null, { timeout: 60_000 });
  expect(await g(page, () => window.__game.resultPos)).toBe(1);
  // Rani first, with nothing over her
  const panel = page.locator('.gp');
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel.locator('.gp-tag')).toHaveText('RANI');
  await expect(page.locator('#upPop')).toBeHidden();
  await page.waitForTimeout(800);
  await expect(page.locator('#upPop')).toBeHidden(); // (she stays until she's done)
  // then the upgrade pop-up; its UPGRADE NOW goes to the garage
  await page.locator('.gp .gp-x').click();
  await expect(panel).toBeHidden();
  await expect(page.locator('#upPop')).toBeVisible({ timeout: 5000 });
  await page.locator('#upPopGo').click();
  await page.waitForFunction(() => window.__game.state === 'garage', null, { timeout: 15_000 });
});

test.describe('on an Indian clock', () => {
  test.use({ timezoneId: 'Asia/Kolkata' });
  test('a player in the USA: English, even on a computer set to India\'s clock (?where=US-CA)', async ({ page }) => {
    await boot(page, 'where=US-CA');
    await expect.poll(() => g(page, () => window.__game.talkPlace?.country || null)).toBe('US');
    expect(await g(page, () => window.__game._talkLang())).toBe('en');
    await g(page, () => window.__game.settingsUI.open());
    await expect(page.locator('#talkName')).toHaveText('Auto · English');
  });
});

test("in Bahasa, Ustaad is Raka: his tag, the home's notes and the Settings button (an ustadz is a religious teacher in Indonesia)", async ({ page }) => {
  await boot(page, 'guide=on&talk=id&host=ustaad&news=0');
  await g(page, () => window.__game.settingsUI.open());
  await expect(page.locator('#hostSeg button[data-v="ustaad"]')).toHaveText('Raka');
  await g(page, () => window.__game.settingsUI.close());
  await g(page, () => window.__game.guide.note('daily', {}));
  await expect(page.locator('.gn .gp-tag')).toHaveText('RAKA');
  await g(page, () => window.__game.guide.hideNote());
  await g(page, () => window.__game.guide.cheer());
  await expect(page.locator('.gp .gp-tag')).toHaveText('RAKA');
  await expect(page.locator('.gp')).toHaveAttribute('aria-label', 'Raka');
  await page.locator('.gp .gp-x').click();
  // in any other language he's Ustaad
  await g(page, () => { window.__game.settings.talk = 'hi'; window.__game.settingsUI.open(); });
  await expect(page.locator('#hostSeg button[data-v="ustaad"]')).toHaveText('Ustaad');
});
