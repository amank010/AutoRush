import { readFileSync } from 'node:fs';
import { test, expect, boot, capture, reachable, routeOutOfReach, answerDrive, SCREEN_SIZES, INDONESIA } from './helpers.js';
import { signIdToken } from '../../api/test/helpers/google.js';

// Google sign-in and cloud saves (src/account/, src/ui/account/, api/).
// The accounts API runs for real, in Cloudflare's local runtime with a fresh
// database (playwright.config.js: `node scripts/api.mjs --test`). Only Google
// is played by a stand-in: its button is a fake script, and its ID tokens are
// signed with the test key the API was started with.

const KEY_FILE = '.wrangler/api-test/google-test-key.json';
const FAKE_GOOGLE = `window.google = { accounts: { id: {
  initialize(config) { window.__gis = config; },
  renderButton(el, options) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'fakeGoogle';
    b.textContent = 'Continue with Google';
    b.style.cssText = 'height:40px;border-radius:20px;font:500 15px Arial;background:#202124;color:#fff;border:1px solid #5f6368;width:' + options.width + 'px';
    b.onclick = () => window.__gis.callback({ credential: window.__testCredential });
    el.replaceChildren(b);
  },
  disableAutoSelect() {}, prompt() {}, cancel() {},
} } };`;
const FACE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#3b7ddd"/><circle cx="32" cy="25" r="12" fill="#f6d2b5"/></svg>';

let accounts = 0;
/** A Google account no other test has used. */
const newAccount = (name = 'Asha Rao') => ({ sub: `e2e-${Date.now()}-${++accounts}`, email: `racer${accounts}@example.com`, name, given: name.split(' ')[0] });

/** Google's script and picture server, played by stand-ins. */
async function fakeGoogle(page) {
  await page.route('https://accounts.google.com/gsi/client', (route) => route.fulfill({ contentType: 'text/javascript', body: FAKE_GOOGLE }));
  await page.route(/lh3\.googleusercontent\.com/, (route) => route.fulfill({ contentType: 'image/svg+xml', body: FACE }));
}

/** Boot a device (page) with the stand-ins in place, and wait for the account button. */
async function start(page, query = '', options = {}) {
  await fakeGoogle(page);
  await boot(page, query, options);
  await expect(page.locator('#accountBtn')).toBeVisible();
}

/** The ID token Google would hand the game for `account` (signed with the API's test key). */
async function credentialFor(account) {
  const { privateJwk, clientId } = JSON.parse(readFileSync(KEY_FILE, 'utf8'));
  return signIdToken(privateJwk, { sub: account.sub, email: account.email, name: account.name, given_name: account.given }, { clientId });
}

/**
 * Race and cross the line: the finish and everything after it are real, the
 * driving isn't (game.spec does the same). first: a one-lap race from the
 * home screen; otherwise NEXT RACE from the results.
 */
async function finishRace(page, { first = false } = {}) {
  if (first) {
    await page.locator('#setupBtn').click();
    await page.locator('[data-opt="laps"] [data-v="1"]').click();
    await page.locator('#setupDone').click();
    await page.locator('#startBtn').click();
  } else await page.locator('#againBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  await page.evaluate(() => { const g = window.__game; g.player.progress = g.track.length + 1; });
  await expect(page.locator('#results')).toBeVisible();
}

/** The sign-in reminder's day, moved back one: as if it were tomorrow. */
const nextDay = (page) =>
  page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('autorush.signInPrompt'));
    localStorage.setItem('autorush.signInPrompt', JSON.stringify({ ...saved, day: saved.day - 1 }));
  });
const fmt = (n) => n.toLocaleString('en-IN');

/** Open the account box and sign in with `account` through the stand-in Google button. */
async function signIn(page, account) {
  await page.locator('#accountBtn').click();
  await expect(page.locator('#account')).toBeVisible();
  await page.evaluate((c) => (window.__testCredential = c), await credentialFor(account));
  await page.locator('#fakeGoogle').click();
}

/** Sign in where the account already has progress: the game restarts with it. */
async function signInAndReload(page, account) {
  await signIn(page, account);
  await page.waitForEvent('load');
  await page.waitForFunction(() => window.__game?.booted);
}

/** The account's save, straight from the API (as the signed-in device). */
const accountSave = (page) =>
  page.evaluate(async () => {
    const { token } = JSON.parse(localStorage.getItem('autorush.account'));
    const res = await fetch('/api/save', { headers: { authorization: `Bearer ${token}` } });
    return (await res.json()).save;
  });

const points = (page) => page.evaluate(() => window.__game.profile.points);
/** The Analytics events sent so far in this tab (debug builds keep a list, ui/account/index.js). */
const analytics = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('autorush.analyticsLog') || '[]'));
const addPoints = (page, n) => page.evaluate((n) => { const g = window.__game; g.profile.add(n); g._refreshWallet(); }, n);

/** Another device: a new browser context with the same test fixtures. */
async function otherDevice(browser, errors) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (route) => route.fulfill({ status: 200, body: '' }));
  return { context, page };
}

test('a player signs in: the top-right button shows their picture and name, and their progress goes to the account', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'sign-in flow');
  await start(page);
  await expect(page.locator('#accountBtn')).toHaveText('SIGN IN');
  // (it sits in the top right corner, at the end of the wallet bar)
  expect(await page.evaluate(() => { const b = document.getElementById('accountBtn'); return [b.parentElement.className, b === b.parentElement.lastElementChild]; })).toEqual(['wallet-bar', true]);
  await addPoints(page, 2500);
  // the box: what this device holds, and the sign-in bonus
  await page.locator('#accountBtn').click();
  await expect(page.locator('#acctTitle')).toHaveText('SAVE YOUR PROGRESS');
  await expect(page.locator('#acctBonus')).toHaveText('+500 COINS');
  await expect(page.locator('.acct-have')).toContainText('2,500');
  await expect(page.locator('#acctPitch')).toHaveText('Sign in once: keep them on any phone or laptop, and get 500 bonus coins.');
  await capture(page, info, 'account-sign-in-box');
  await page.keyboard.press('Escape');
  const account = newAccount('Asha Rao');
  await signIn(page, account);
  // a new account takes this device's progress as it is (no restart), and the bonus on top
  await expect(page.locator('#acctTitle')).toHaveText('YOUR ACCOUNT');
  await expect(page.locator('#acctBonus')).toBeHidden();
  await expect(page.locator('.acct-bonus-note')).toHaveText('+500 bonus coins added');
  await expect(page.locator('.acct-name')).toHaveText('Asha Rao');
  await expect(page.locator('.acct-email')).toHaveText(account.email);
  await expect(page.locator('.acct-stats')).toContainText('3,000');
  await expect(page.locator('#acctSync')).toHaveText(/Saved to your account/, { timeout: 15_000 });
  await capture(page, info, 'account-signed-in');
  await page.locator('#acctDone').click();
  await expect(page.locator('#account')).toBeHidden();
  await expect(page.locator('#accountBtn')).toHaveText('Asha');
  await expect(page.locator('#accountBtn .acct-face img')).toBeVisible();
  await expect(page.locator('#walletPts')).toHaveText('3,000');
  expect(await points(page)).toBe(3000);
  expect((await accountSave(page)).data.profile.points).toBe(3000);
  // Google Analytics hears a sign-up (and nothing about who)
  expect(await analytics(page)).toEqual([['sign_up', { method: 'Google' }]]);
  // progress earned later follows it up
  await addPoints(page, 400);
  await expect.poll(async () => (await accountSave(page)).data.profile.points, { timeout: 15_000 }).toBe(3400);
});

test('the account’s progress and last race setup come back on another device', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two devices');
  const account = newAccount('Ravi Kumar');
  await start(page);
  await addPoints(page, 3000);
  await page.evaluate(() => { const g = window.__game; g.settings.laps = 5; g.settings.difficulty = 'hard'; g._saveSettings(); });
  await signIn(page, account);
  await expect(page.locator('#acctSync')).toHaveText(/Saved to your account/);

  const errors = [];
  const laptop = await otherDevice(browser, errors);
  await start(laptop.page);
  expect(await points(laptop.page)).toBe(0);
  await signInAndReload(laptop.page, account);
  // (3,000 earned and the sign-in bonus, which the first device brought: none for this one)
  expect(await points(laptop.page)).toBe(3500);
  expect(await laptop.page.evaluate(() => ({ laps: window.__game.settings.laps, difficulty: window.__game.settings.difficulty }))).toEqual({ laps: 5, difficulty: 'hard' });
  await expect(laptop.page.locator('#walletPts')).toHaveText('3,500');
  await expect(laptop.page.locator('#accountBtn')).toHaveText('Ravi');
  await expect(laptop.page.locator('#notifyTitle')).toHaveText('PROGRESS LOADED');
  await expect(laptop.page.locator('#notifyText')).not.toContainText('bonus');
  await laptop.context.close();
  expect(errors).toEqual([]);
});

test('two devices playing at the same time: every point from both ends up in the account', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'two devices');
  const account = newAccount('Meera Iyer');
  await start(page);
  await addPoints(page, 1000);
  await signIn(page, account);
  await expect(page.locator('#acctSync')).toHaveText(/Saved to your account/);
  await page.locator('#acctDone').click();

  const errors = [];
  const laptop = await otherDevice(browser, errors);
  await start(laptop.page);
  await signInAndReload(laptop.page, account);
  expect(await points(laptop.page)).toBe(1500); // (with the sign-in bonus)

  // both win a race before either has heard from the other
  await addPoints(page, 500);
  await addPoints(laptop.page, 300);
  await expect.poll(async () => (await accountSave(page)).data.profile.points, { timeout: 20_000 }).toBe(2300);
  // the device that saved second merged the other's in: its game shows it all
  await expect.poll(async () => Math.max(await points(page), await points(laptop.page)), { timeout: 20_000 }).toBe(2300);
  // and the next save from the first catches it up too
  await addPoints(page, 1);
  await expect.poll(() => points(page), { timeout: 20_000 }).toBe(2301);
  await expect(page.locator('#walletPts')).toHaveText('2,301');
  await laptop.context.close();
  expect(errors).toEqual([]);
});

test('signing out leaves a new player on the device; signing in again brings everything back', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'sign-out flow');
  const account = newAccount('Kabir Shah');
  await start(page);
  await addPoints(page, 1200);
  await signIn(page, account);
  await expect(page.locator('#acctSignOut')).toBeVisible();
  await expect(page.locator('#acctSync')).toHaveText(/Saved to your account/);
  await page.locator('#acctSignOut').click();
  await page.waitForEvent('load');
  await page.waitForFunction(() => window.__game?.booted);
  expect(await points(page)).toBe(0);
  await expect(page.locator('#accountBtn')).toHaveText('SIGN IN');
  await expect(page.locator('#notifyTitle')).toHaveText('SIGNED OUT');
  await signInAndReload(page, account);
  expect(await points(page)).toBe(1700); // (1,200 and the bonus, once: not again on this sign-in)
  // the account was made the first time: a sign-up, then a login
  expect((await analytics(page)).map(([name]) => name)).toEqual(['sign_up', 'login']);
});

test('the admin page: a password, then the players, the sign-ups chart and the lists', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'admin page');
  const account = newAccount('Admin Check');
  await start(page);
  await addPoints(page, 777);
  await signIn(page, account);
  await expect(page.locator('#acctSync')).toHaveText(/Saved to your account/);
  const { adminToken } = JSON.parse(readFileSync(KEY_FILE, 'utf8'));
  await page.goto('/api/admin');
  await expect(page.locator('#lock')).toBeVisible();
  // a wrong password gets nowhere
  await page.locator('#token').fill('not-the-password-at-all-0000');
  await page.locator('#lock button').click();
  await expect(page.locator('#lockErr')).toHaveText(/isn’t right/);
  await expect(page.locator('#dash')).toBeHidden();
  // the right one opens it
  await page.locator('#token').fill(adminToken);
  await page.locator('#lock button').click();
  await expect(page.locator('#dash')).toBeVisible();
  expect(Number((await page.locator('#tPlayers').textContent()).replace(/\D/g, ''))).toBeGreaterThan(0);
  expect(Number((await page.locator('#tNewToday').textContent()).replace(/\D/g, ''))).toBeGreaterThan(0);
  await expect(page.locator('#latest')).toContainText(account.email);
  await expect(page.locator('#top')).toContainText(account.email);
  await expect(page.locator('#chart .bar').first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('admin-page.png'), fullPage: true });
  // a player caught editing their coins: Zero coins, asked to type RESET first (a cancel does nothing)
  const row = page.locator('#top tr', { hasText: account.email });
  page.once('dialog', (d) => d.dismiss());
  await row.getByRole('button', { name: 'Zero coins' }).click();
  await expect(row).not.toContainText('reset: coins');
  page.once('dialog', (d) => {
    expect(d.message()).toContain(account.email);
    d.accept('RESET');
  });
  await row.getByRole('button', { name: 'Zero coins' }).click();
  await expect(page.locator('#dashNote')).toContainText('set to 0');
  await expect(page.locator('#top tr', { hasText: account.email })).toContainText('reset: coins');
  // remembered on this device: straight in next time
  await page.reload();
  await expect(page.locator('#dash')).toBeVisible();
  // and it fits a phone (the lists scroll on their own, never the page)
  await page.setViewportSize({ width: 375, height: 760 });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath('admin-page-phone.png'), fullPage: true });
  // Lock forgets it
  await page.locator('#forget').click();
  await expect(page.locator('#lock')).toBeVisible();
  await page.reload();
  await expect(page.locator('#lock')).toBeVisible();
});

test('online, a signed-in player races under their first name; a name they type is kept in the account', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'online name flow');
  const account = newAccount('Aman Singh');
  await start(page);
  const guestName = await page.locator('#mpName').inputValue(); // (a guest gets a fun name)
  expect(guestName).not.toBe('Aman');
  // and has raced online with it, which saves it: a handed-out name, not one they picked
  expect(await page.evaluate(() => window.__game.lobby._playerName())).toBe(guestName);
  await signIn(page, account);
  await page.locator('#acctDone').click();
  await page.locator('#mpBtn').click();
  await expect(page.locator('#mpName')).toHaveValue('Aman');
  // typing a name keeps it at once, without joining a room
  await page.locator('#mpName').fill('Road Raja');
  await page.locator('#mpName').press('Enter');
  await expect.poll(async () => (await accountSave(page)).data.name, { timeout: 15_000 }).toBe('Road Raja');
  // signed out, this device is a new player again: not that name
  await page.locator('#lobbyBack').click();
  await page.locator('#accountBtn').click();
  await page.locator('#acctSignOut').click();
  await page.waitForEvent('load');
  await page.waitForFunction(() => window.__game?.booted);
  expect(await page.locator('#mpName').inputValue()).not.toBe('Road Raja');
  // signed in again, the name they picked is back (not the first name)
  await signInAndReload(page, account);
  await expect(page.locator('#mpName')).toHaveValue('Road Raja');
});

test('deleting the account asks twice, then removes it from the server and this device', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'delete flow');
  const account = newAccount('Zoya Khan');
  await start(page);
  await addPoints(page, 4321);
  await signIn(page, account);
  await expect(page.locator('#acctSync')).toHaveText(/Saved to your account/);
  const { token } = await page.evaluate(() => JSON.parse(localStorage.getItem('autorush.account')));
  // first ask: what would go
  await page.locator('#acctDelete').click();
  await expect(page.locator('#acctTitle')).toHaveText('DELETE ACCOUNT?');
  await expect(page.locator('.acct-loss')).toContainText('4,821 coins'); // (with the sign-in bonus)
  await capture(page, info, 'account-delete-confirm');
  await page.locator('#acctKeep').click();
  await expect(page.locator('#acctTitle')).toHaveText('YOUR ACCOUNT');
  // then for real
  await page.locator('#acctDelete').click();
  await page.locator('#acctDeleteYes').click();
  await page.waitForEvent('load');
  await page.waitForFunction(() => window.__game?.booted);
  await expect(page.locator('#notifyTitle')).toHaveText('ACCOUNT DELETED');
  expect(await points(page)).toBe(0);
  await expect(page.locator('#accountBtn')).toHaveText('SIGN IN');
  expect(await page.evaluate(async (t) => (await fetch('/api/save', { headers: { authorization: `Bearer ${t}` } })).status, token)).toBe(401);
  // the same Google account later starts again from nothing: a new account, with a new account's bonus
  await signIn(page, account);
  await expect(page.locator('.acct-bonus-note')).toHaveText('+500 bonus coins added');
  await expect(page.locator('.acct-stats')).toContainText('500');
  await expect.poll(async () => (await accountSave(page)).data.profile.points, { timeout: 15_000 }).toBe(500);
});

test('a player who isn’t signed in finishes a race: the results bring the sign-in box instead of the upgrade pop-up, once a day', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'results flow');
  test.setTimeout(180_000);
  await start(page, 'prompt=1');
  await finishRace(page, { first: true });
  // where the upgrade pop-up would have come, a moment after the points are counted in
  await page.waitForFunction(() => document.getElementById('account').open, null, { polling: 'raf', timeout: 15_000 });
  // a tap in its first moment was meant for the results, so it doesn't close it
  await page.evaluate(() => {
    document.getElementById('account').click(); // (the backdrop)
    document.getElementById('acctLater').click();
  });
  await expect(page.locator('#account')).toBeVisible();
  await expect(page.locator('#upPop')).toBeHidden();
  await expect(page.locator('#acctTitle')).toHaveText('SAVE YOUR PROGRESS');
  await expect(page.locator('#acctBonus')).toHaveText('+500 COINS');
  const won = await points(page);
  expect(won).toBeGreaterThan(0);
  await expect(page.locator('.acct-have div').first()).toHaveText(new RegExp(`^${fmt(won)}\\s*coins?$`));
  await expect(page.locator('#acctPitch')).toHaveText('Sign in once: keep them on any phone or laptop, and get 500 bonus coins.');
  await expect(page.locator('#fakeGoogle')).toBeVisible();
  expect(await analytics(page)).toEqual([['signin_prompt', { prompt_count: 1, prompt_place: 'results' }]]);
  for (const [width, height] of [[1280, 720], [844, 390], [568, 320], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    await capture(page, info, `signin-prompt-${width}x${height}`);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  // Not now: back to the results, with no upgrade pop-up for this race
  await page.locator('#acctLater').click();
  await expect(page.locator('#account')).toBeHidden();
  await page.waitForTimeout(500);
  await expect(page.locator('#upPop')).toBeHidden();
  await expect(page.locator('#results')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('autorush.signInPrompt')).shown)).toBe(1);

  // the next race the same day: the upgrade pop-up as before
  await routeOutOfReach(page); // (no BUY & RACE on the results in its place)
  await addPoints(page, 5000); // (an upgrade to offer)
  await finishRace(page);
  await expect(page.locator('#upPop')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#account')).toBeHidden();
  await page.locator('#upPopLater').click();
  // after being busted or wrecked, or online, it never comes: the upgrade pop-up does
  await nextDay(page);
  await page.evaluate(() => { const g = window.__game; g.race.busted = { fine: 0, taken: 0 }; g._offerUpgrade(); g.race.busted = null; });
  await expect(page.locator('#upPop')).toBeVisible();
  await expect(page.locator('#account')).toBeHidden();
  await page.locator('#upPopLater').click();

  // the next day it comes again, and signing in from it brings the bonus
  const before = await points(page);
  await finishRace(page);
  await expect(page.locator('#account')).toBeVisible({ timeout: 15_000 });
  const raced = await points(page);
  expect(raced).toBeGreaterThan(before);
  const account = newAccount('Neha Gupta');
  await page.evaluate((c) => (window.__testCredential = c), await credentialFor(account));
  await page.locator('#fakeGoogle').click();
  await expect(page.locator('#acctTitle')).toHaveText('YOUR ACCOUNT');
  await expect(page.locator('.acct-bonus-note')).toHaveText('+500 bonus coins added');
  expect(await points(page)).toBe(raced + 500);
  await expect(page.locator('.acct-stats')).toContainText(fmt(raced + 500));
  await expect.poll(async () => (await accountSave(page)).data.profile.points, { timeout: 15_000 }).toBe(raced + 500);
  expect(await analytics(page)).toEqual([
    ['signin_prompt', { prompt_count: 1, prompt_place: 'results' }],
    ['signin_prompt', { prompt_count: 2, prompt_place: 'results' }],
    ['sign_up', { method: 'Google' }],
  ]);
  await page.locator('#acctDone').click();
  await expect(page.locator('#results')).toBeVisible();

  // signed in, it never comes again
  await nextDay(page);
  await finishRace(page);
  await expect(page.locator('#upPop')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#account')).toBeHidden();
  // (and the "update" card no longer announces sign-in: it has its own box; the
  // only announcements offered now are the Android test's, to Android visitors: ui/androidTest.js, and
  // Indonesia, to computers: ui/countryNews.js)
  expect(await page.evaluate(() => (window.__game.news?.offers ?? []).map((o) => o.news.id))).toEqual(['android-test-2026-12', ...(INDONESIA ? ['indonesia-2026-12'] : [])]);
});

test('a new player’s very first race, the one-lap starter race: the sign-in box comes after it all the same', async ({ page }, info) => {
  test.skip(!['chromium', 'phone'].includes(info.project.name), 'results flow: one desktop, one touch screen');
  await start(page, 'prompt=1', { starter: true });
  await expect(page.locator('#setupSummary')).toHaveText(/^1 lap · Easy · /);
  await page.locator('#startBtn').click();
  await answerDrive(page); // (a touch screen: how to drive, before the lights)
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 20_000 });
  expect(await page.evaluate(() => [window.__game.laps, window.__game.race.starter, window.__game.race.first])).toEqual([1, true, true]);
  await page.evaluate(() => { const g = window.__game; g.player.progress = g.track.progressAtLap(g.laps) + 1; });
  await expect(page.locator('#results')).toBeVisible();
  await expect(page.locator('#account')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#acctTitle')).toHaveText('SAVE YOUR PROGRESS');
  await expect(page.locator('.acct-have div').first()).toHaveText(new RegExp(`^${fmt(await points(page))}\\s*coins?$`));
  await capture(page, info, 'signin-after-first-race');
  // and after the second the same day, the upgrade pop-up has its place back
  await page.waitForTimeout(800); // (AUTO_GUARD_MS)
  await page.locator('#acctLater').click();
  await routeOutOfReach(page);
  await addPoints(page, 5000);
  await page.locator('#againBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 20_000 });
  await page.evaluate(() => { const g = window.__game; g.player.progress = g.track.progressAtLap(g.laps) + 1; });
  await expect(page.locator('#upPop')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#account')).toBeHidden();
});

test('a player back for another visit who isn’t signed in: the sign-in box at the start, then the update card with Support once it’s closed', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'home screen flow');
  test.setTimeout(120_000);
  // a new player's first visit: no box, the update card as usual
  await start(page, '', { daily: true });
  await expect(page.locator('#news')).toBeVisible();
  await expect(page.locator('#account')).toBeHidden();
  // they race, and come back another time
  await page.evaluate(() => { const g = window.__game; g.profile.races = 3; g.profile.add(1200); });
  await page.evaluate(() => localStorage.removeItem('autorush.news'));
  await page.reload();
  await page.waitForFunction(() => window.__game?.booted);
  // the daily bonus first, then the box (the card waits for it)
  await expect(page.locator('#daily')).toBeVisible();
  await page.locator('#dailyClaim').click();
  await page.waitForFunction(() => document.getElementById('account').open, null, { polling: 'raf', timeout: 15_000 });
  await expect(page.locator('#news')).toBeHidden();
  await expect(page.locator('#acctTitle')).toHaveText('SAVE YOUR PROGRESS');
  await expect(page.locator('#acctBonus')).toHaveText('+500 COINS');
  await expect(page.locator('.acct-have div').first()).toHaveText(new RegExp(`^${fmt(await points(page))}\\s*coins?$`));
  expect(await analytics(page)).toEqual([['signin_prompt', { prompt_count: 1, prompt_place: 'home' }]]);
  await capture(page, info, 'signin-prompt-home');
  // closed with ×: now the update card, with its Support link
  await page.waitForTimeout(800); // (AUTO_GUARD_MS)
  await page.locator('#acctClose').click();
  await expect(page.locator('#account')).toBeHidden();
  await expect(page.locator('#news')).toBeVisible();
  await expect(page.locator('#newsTitle')).toHaveText(INDONESIA ? 'INDONESIA' : 'HDRI LIGHTING'); // (a computer's: Indonesia since 10 Dec)
  await expect(page.locator('#newsSupport')).toBeVisible();
  await capture(page, info, 'signin-prompt-home-then-card');
  // the next visit the same day: no box, the card straight away
  await page.reload();
  await page.waitForFunction(() => window.__game?.booted);
  await expect(page.locator('#news')).toBeVisible();
  await expect(page.locator('#account')).toBeHidden();
  // the next day the box comes again; signed in from it, the card follows when it's closed
  await nextDay(page);
  await page.reload();
  await page.waitForFunction(() => window.__game?.booted);
  await page.waitForFunction(() => document.getElementById('account').open, null, { polling: 'raf', timeout: 15_000 });
  const before = await points(page);
  await page.evaluate((c) => (window.__testCredential = c), await credentialFor(newAccount('Farah Ali')));
  await page.locator('#fakeGoogle').click();
  await expect(page.locator('.acct-bonus-note')).toHaveText('+500 bonus coins added');
  expect(await points(page)).toBe(before + 500);
  await page.locator('#acctDone').click();
  await expect(page.locator('#news')).toBeVisible();
  // signed in: no box on the next visit, even another day
  await nextDay(page);
  await page.reload();
  await page.waitForFunction(() => window.__game?.booted);
  await page.waitForTimeout(2500);
  await expect(page.locator('#account')).toBeHidden();
});

test('the account button and box fit and can be reached at every screen size', async ({ page }, info) => {
  test.skip(!['chromium', 'phone'].includes(info.project.name), 'mouse and touch layouts');
  test.setTimeout(240_000);
  await start(page);
  const check = async (state) => {
    for (const [width, height] of SCREEN_SIZES) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      expect(await reachable(page, '#menu'), `home, ${state}, ${width}x${height}`).toEqual([]);
      await page.locator('#accountBtn').click();
      await expect(page.locator('#account')).toBeVisible();
      if (state === 'signed out') await expect(page.locator('#fakeGoogle')).toBeVisible();
      await page.waitForTimeout(150);
      expect(await reachable(page, '#account'), `account box, ${state}, ${width}x${height}`).toEqual([]);
      if (state === 'signed out') {
        // the whole box at once, with nothing to scroll (it comes by itself on the results)
        const fits = await page.evaluate(() => { const p = document.querySelector('#account .acct-panel'); return p.scrollHeight <= p.clientHeight + 1; });
        expect(fits, `account box scrolls at ${width}x${height}`).toBe(true);
      }
      await page.keyboard.press('Escape');
      await expect(page.locator('#account')).toBeHidden();
    }
  };
  await check('signed out');
  await signIn(page, newAccount('Ishaan Verma'));
  await expect(page.locator('#acctDone')).toBeVisible();
  await page.keyboard.press('Escape');
  await check('signed in');
});

test('a player the admin reset for cheating: the next start says so first, the update card after it, and never again once closed', async ({ page }, info) => {
  test.skip(!['chromium', 'phone'].includes(info.project.name), 'home screen flow: one desktop, one touch screen');
  test.setTimeout(120_000);
  const account = newAccount('Edit Coins');
  await start(page);
  await addPoints(page, 50_000);
  await signIn(page, account);
  await expect(page.locator('#acctSync')).toHaveText(/Saved to your account/);
  await page.locator('#acctDone').click();
  // the admin page's Zero coins for this player (what its button sends)
  const { adminToken } = JSON.parse(readFileSync(KEY_FILE, 'utf8'));
  const status = await page.evaluate(async (adminToken) => {
    const { player } = JSON.parse(localStorage.getItem('autorush.account'));
    const res = await fetch('/api/admin/reset', { method: 'POST', headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ player: player.id, what: 'coins' }) });
    return res.status;
  }, adminToken);
  expect(status).toBe(200);
  // the next start: the box, over everything, the update card waiting for it
  await page.evaluate(() => localStorage.removeItem('autorush.news'));
  await start(page, '', { daily: true });
  await page.waitForFunction(() => document.getElementById('accountNotice')?.open, null, { polling: 'raf', timeout: 15_000 });
  const box = page.locator('#accountNotice');
  await expect(box.locator('#noticeTitle')).toHaveText('ACCOUNT RESET');
  await expect(box).toContainText('Your account was found cheating');
  await expect(box.locator('#noticeWhat')).toHaveText('So your coins have been reset to 0. Your autos, tracks and upgrades stay.');
  await expect(box.locator('a[href="contact.html"]')).toBeVisible();
  await expect(page.locator('#news')).toBeHidden();
  expect(await points(page)).toBe(0);
  // all of it on screen, nothing to scroll
  const fits = await box.locator('.panel').evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1; });
  expect(fits).toBe(true);
  await capture(page, info, 'reset-notice');
  // a tap on the backdrop doesn't close it; OK does (after its moment)
  await page.mouse.click(5, 5);
  await page.waitForTimeout(1000); // (NOTICE_GUARD_MS)
  await page.mouse.click(5, 5);
  await expect(box).toBeVisible();
  await box.locator('#noticeOk').click();
  await expect(box).toBeHidden();
  // then the rest of the start as usual: the daily bonus, the update card (a computer's: news.js)
  if (await page.locator('#daily').isVisible()) await page.locator('#dailyClaim').click();
  if (info.project.name === 'chromium') await expect(page.locator('#news')).toBeVisible({ timeout: 15_000 });
  // closed on the server: not on the next start, nor on another device
  await page.reload();
  await page.waitForFunction(() => window.__game?.booted);
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => !!document.getElementById('accountNotice')?.open)).toBe(false);
  expect(await page.evaluate(async () => {
    const { token } = JSON.parse(localStorage.getItem('autorush.account'));
    return (await (await fetch('/api/save', { headers: { authorization: `Bearer ${token}` } })).json()).notice ?? null;
  })).toBe(null);
});
