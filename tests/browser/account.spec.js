import { readFileSync } from 'node:fs';
import { test, expect, boot, capture, reachable, SCREEN_SIZES } from './helpers.js';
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
async function start(page, query = '') {
  await fakeGoogle(page);
  await boot(page, query);
  await expect(page.locator('#accountBtn')).toBeVisible();
}

/** Open the account box and sign in with `account` through the stand-in Google button. */
async function signIn(page, account) {
  await page.locator('#accountBtn').click();
  await expect(page.locator('#account')).toBeVisible();
  const { privateJwk, clientId } = JSON.parse(readFileSync(KEY_FILE, 'utf8'));
  const credential = await signIdToken(privateJwk, { sub: account.sub, email: account.email, name: account.name, given_name: account.given }, { clientId });
  await page.evaluate((c) => (window.__testCredential = c), credential);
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
  // (it sits in the top right corner, after the settings gear)
  expect(await page.evaluate(() => document.getElementById('settingsBtn').nextElementSibling.id)).toBe('accountBtn');
  await addPoints(page, 2500);
  const account = newAccount('Asha Rao');
  await signIn(page, account);
  // a new account takes this device's progress as it is: no restart
  await expect(page.locator('#acctTitle')).toHaveText('YOUR ACCOUNT');
  await expect(page.locator('.acct-name')).toHaveText('Asha Rao');
  await expect(page.locator('.acct-email')).toHaveText(account.email);
  await expect(page.locator('.acct-stats')).toContainText('2,500');
  await expect(page.locator('#acctSync')).toHaveText(/Saved to your account/);
  await capture(page, info, 'account-signed-in');
  await page.locator('#acctDone').click();
  await expect(page.locator('#account')).toBeHidden();
  await expect(page.locator('#accountBtn')).toHaveText('Asha');
  await expect(page.locator('#accountBtn .acct-face img')).toBeVisible();
  expect((await accountSave(page)).data.profile.points).toBe(2500);
  // progress earned later follows it up
  await addPoints(page, 400);
  await expect.poll(async () => (await accountSave(page)).data.profile.points, { timeout: 15_000 }).toBe(2900);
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
  expect(await points(laptop.page)).toBe(3000);
  expect(await laptop.page.evaluate(() => ({ laps: window.__game.settings.laps, difficulty: window.__game.settings.difficulty }))).toEqual({ laps: 5, difficulty: 'hard' });
  await expect(laptop.page.locator('#walletPts')).toHaveText('3,000');
  await expect(laptop.page.locator('#accountBtn')).toHaveText('Ravi');
  await expect(laptop.page.locator('#notifyTitle')).toHaveText('PROGRESS LOADED');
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
  expect(await points(laptop.page)).toBe(1000);

  // both win a race before either has heard from the other
  await addPoints(page, 500);
  await addPoints(laptop.page, 300);
  await expect.poll(async () => (await accountSave(page)).data.profile.points, { timeout: 20_000 }).toBe(1800);
  // the device that saved second merged the other's in: its game shows it all
  await expect.poll(async () => Math.max(await points(page), await points(laptop.page)), { timeout: 20_000 }).toBe(1800);
  // and the next save from the first catches it up too
  await addPoints(page, 1);
  await expect.poll(() => points(page), { timeout: 20_000 }).toBe(1801);
  await expect(page.locator('#walletPts')).toHaveText('1,801');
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
  expect(await points(page)).toBe(1200);
});

test('online, a signed-in player races under their first name; a name they type is kept in the account', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'online name flow');
  const account = newAccount('Aman Singh');
  await start(page);
  const guestName = await page.locator('#mpName').inputValue(); // (a guest gets a fun name)
  expect(guestName).not.toBe('Aman');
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
  await expect(page.locator('.acct-loss')).toContainText('4,321 points');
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
  // the same Google account later starts again from nothing
  await signIn(page, account);
  await expect(page.locator('.acct-stats')).toContainText('0');
  expect((await accountSave(page)).data.profile.points).toBe(0);
});

test('the update card announces sign-in to a player who isn’t signed in; its SIGN IN button opens the box', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'update card flow');
  await start(page, 'news=1');
  await expect(page.locator('#news')).toBeVisible();
  await expect(page.locator('#newsTitle')).toHaveText('SAVE YOUR PROGRESS');
  await expect(page.locator('#news .news-text')).toBeHidden(); // (just the title and the button)
  await capture(page, info, 'update-card-sign-in');
  await page.locator('#news .news-act').click();
  await expect(page.locator('#news')).toBeHidden();
  await expect(page.locator('#account')).toBeVisible();
  await expect(page.locator('#acctTitle')).toHaveText('SAVE YOUR PROGRESS');
  // a guest's progress so far goes into the account they sign in to
  await page.keyboard.press('Escape');
  await addPoints(page, 640);
  await signIn(page, newAccount('Neha Gupta'));
  await expect(page.locator('#acctSync')).toHaveText(/Saved to your account/);
  expect((await accountSave(page)).data.profile.points).toBe(640);
  // signed in, the card doesn't ask again: the game's usual announcement instead
  await page.reload();
  await page.waitForFunction(() => window.__game?.booted);
  await expect(page.locator('#news')).toBeVisible();
  await expect(page.locator('#newsTitle')).not.toHaveText('SAVE YOUR PROGRESS');
  await expect(page.locator('#news .news-act')).toHaveCount(0);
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
