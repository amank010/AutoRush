import { test, expect, boot, capture } from './helpers.js';

/**
 * Event autos online (src/progress/prizes.js): the whole chain, through the test API (its
 * TEST_NOW is an hour into Doomsday, scripts/api.mjs) and the real race server (the same
 * PRIZE_KEY, playwright.config.js). The user, 13 Dec 2026: whoever wins keeps Dr. D's auto,
 * nobody who hasn't won can have it, online too.
 */
const pick = (page, id) =>
  page.evaluate((id) => {
    const g = window.__game;
    g.settings.livery = g.fleet.findIndex((v) => v.livery.id === id);
    g._saveSettings();
  }, id);

test("Dr. D's auto online: a recorded win seats its winner in it for everyone; a faked one races in Dilli Classic", async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two real browsers through the real relay and the test API');
  test.setTimeout(180_000);
  const fakerContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 800 } });
  const faker = await fakerContext.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`winner: ${e.message}`));
  faker.on('pageerror', (e) => errors.push(`faker: ${e.message}`));
  await faker.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
  try {
    await boot(page);
    await boot(faker);
    // the winner: the fight won, the win sent; the API records it and answers with its pass
    const pass = await page.evaluate(async () => {
      const g = window.__game;
      g.profile.award('drd');
      return g.prizeNet.claim('drd', { ms: 121_000, diff: 'hard' });
    });
    expect(pass).toMatch(/^drd\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{43}$/);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('autorush.profile') || 'null')?.prizes?.drd?.pass ?? window.__game.profile.passFor('drd'))).toBe(pass);
    // asked again (a game that never heard back): the same win
    expect(await page.evaluate(() => window.__game.prizeNet._call('POST', '/api/prizes', { reward: 'drd', device: localStorage.getItem('autorush.device'), fight: { ms: 121_000 } }).then((d) => [d.kept, d.pass]))).toEqual([true, pass]);
    await pick(page, 'drd');
    // the faker: a save edited to own it, with a made-up pass shaped like a real one
    await faker.evaluate(() => {
      const p = window.__game.profile;
      p.owned.add('drd');
      p.prizes.drd = { at: Date.now(), pass: `drd.AbCdEfGhIjKlMnOp.${'A'.repeat(43)}` };
      p.save();
    });
    await pick(faker, 'drd');
    // a room: the winner makes it, the faker joins
    await page.locator('#mpBtn').click();
    await page.locator('#mpName').fill('Winner');
    await page.locator('#mpCreate').click();
    await expect(page.locator('#roomPin')).toHaveText(/^(?!0000)\d{4}$/);
    await expect(page.locator('#mpAuto')).toHaveText('Dr. D');
    await faker.locator('#mpBtn').click();
    await faker.locator('#mpName').fill('Faker');
    await faker.locator('#mpPin').fill(await page.locator('#roomPin').textContent());
    await expect(page.locator('#roomCount')).toHaveText('2/12');
    // the room as each of them sees it: the same for both
    const room = (who) => who.evaluate(() => window.__game.mp.room.players.map((p) => [p.name, p.livery]));
    for (const who of [page, faker]) await expect.poll(() => room(who)).toEqual([['Winner', 'drd'], ['Faker', 'classic']]);
    await capture(page, info, 'prize-lobby');
    // in the race: the winner drives his auto, and the faker sees it; the faker is in Classic for both
    await page.locator('#mpStart').click();
    await Promise.all([page, faker].map((p) => p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 })));
    const seen = (who) => who.evaluate(() => ({ me: window.__game.player.livery.id, them: window.__game.vehicles.find((v) => v.remote)?.livery.id }));
    expect(await seen(page)).toEqual({ me: 'drd', them: 'classic' });
    expect(await seen(faker)).toEqual({ me: 'classic', them: 'drd' });
    // the faker changing auto in the room later: still no
    await faker.evaluate(() => window.__game.mp.setLivery('drd'));
    await page.waitForTimeout(500);
    expect((await room(page)).find(([n]) => n === 'Faker')[1]).toBe('classic');
    // (the winner's auto as the faker's browser draws it: Dr. D's armour kit)
    expect(await faker.evaluate(() => window.__game.vehicles.find((v) => v.remote)?.livery.kit)).toBe('drd');
    await capture(faker, info, 'prize-race-faker-view');
    expect(errors).toEqual([]);
  } finally {
    await fakerContext.close();
  }
});

test('a win the API can’t take yet waits in the save: online, its winner races in Dilli Classic, then in his auto once it is recorded', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'the real relay and the test API');
  await boot(page);
  // offline at the win: nothing reaches the API
  await page.route('**/api/prizes', (r) => r.abort());
  expect(
    await page.evaluate(async () => {
      const g = window.__game;
      g.profile.award('drd');
      return g.prizeNet.claim('drd', { ms: 98_000, diff: 'hard' });
    })
  ).toBeNull();
  await pick(page, 'drd');
  expect(await page.evaluate(() => [window.__game.profile.owns('drd'), window.__game._netLivery()])).toEqual([true, 'classic']);
  // back online: opening the Online screen sends it
  await page.unroute('**/api/prizes');
  await page.locator('#mpBtn').click();
  await expect.poll(() => page.evaluate(() => window.__game.profile.passFor('drd'))).toMatch(/^drd\./);
  expect(await page.evaluate(() => window.__game._netLivery())).toBe('drd');
});
