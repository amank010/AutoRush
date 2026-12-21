/**
 * The wallets (api/README.md, "Wallets"): the real game on the test API in Cloudflare's
 * local runtime, with the API keeping the coins. A new player's daily gift, starter race,
 * BUY & RACE NH-48 and its 3 laps, an upgrade and the free box: after each, the game's
 * coins are the API's, and nothing the player sees moves when the API answers. Then the
 * save edited with the game closed (DevTools): the game opens with the API's coins.
 *
 * Skipped unless the API keeps wallets. Before switching ECONOMY on:
 *   ECONOMY=on API_TEST_NOW=real npx playwright test tests/browser/wallet.spec.js --project=chromium
 * (the real clock: a race is timed by the API's, and the player's day must be the browser's)
 */
import { test, expect, boot, answerDrive } from './helpers.js';

const g = (page, fn, arg) => page.evaluate(fn, arg);
const st = (page) => g(page, () => JSON.parse(localStorage.getItem('autorush.wallet') || 'null'));
const apiWallet = (page) =>
  g(page, async () => {
    const s = JSON.parse(localStorage.getItem('autorush.wallet') || 'null');
    const r = await fetch('/api/wallet', { headers: { authorization: 'Bearer ' + s.guest } });
    return (await r.json()).wallet;
  });
const points = (page) => g(page, () => window.__game.profile.points);

/** The outbox empty, then the game's coins = the API's; and still so 2.5 s later (nothing reverted). */
async function inStep(page, what) {
  await expect.poll(async () => (await st(page))?.outbox?.length, { timeout: 30_000, message: `${what}: outbox sent` }).toBe(0);
  const mine = await points(page);
  const theirs = (await apiWallet(page)).profile.points;
  expect(theirs, `${what}: the API's coins`).toBe(mine);
  await page.waitForTimeout(2500);
  expect(await points(page), `${what}: the game's coins held still`).toBe(mine);
  console.log(`[e2e] ${what}: ${mine} coins on both`);
  return mine;
}

async function popupsAway(page) {
  for (let i = 0; i < 25; i++) {
    for (const id of ['#acctLater', '#upPopLater']) if (await page.locator(id).isVisible()) return page.locator(id).click();
    await page.waitForTimeout(200);
  }
}

async function race(page, { laps, autopilot = true }) {
  await page.waitForFunction(() => window.__game.state === 'countdown' || window.__game.state === 'race', null, { timeout: 30_000 });
  await answerDrive(page, 2000);
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 30_000 });
  if (autopilot) await g(page, () => window.__game.debugAutopilot('hard'));
  // (long enough for the API's floor: its fastest laps; then over the line if not there yet)
  await page.waitForFunction((ms) => window.__game.state !== 'race' || window.__game.race.time * 1000 > ms, laps * 35_000 * 0.85 + 3000, { timeout: 400_000, polling: 500 });
  await g(page, () => { const game = window.__game; if (game.state === 'race') game.player.progress = game.track.progressAtLap(game.laps) + 1; });
  await page.waitForFunction(() => window.__game.state === 'results', null, { timeout: 60_000 });
}

test('ECONOMY on: a new player plays; the game and the API agree on every coin, and nothing moves', async ({ page }, info) => {
  test.skip(process.env.ECONOMY !== 'on' || process.env.API_TEST_NOW !== 'real', 'the API keeps no wallets in this run (see the top)');
  test.skip(info.project.name !== 'chromium', 'game logic');
  test.setTimeout(900_000);
  await boot(page, '', { starter: true, daily: true });
  await expect.poll(async () => (await st(page))?.guest ?? null, { timeout: 30_000, message: 'a guest wallet' }).not.toBeNull();
  expect((await st(page)).mode).toBe('on');
  await inStep(page, 'start');

  // the daily gift (the menu's claim button)
  if (await page.locator('#dailyClaim').isVisible()) {
    await page.locator('#dailyClaim').click();
    await inStep(page, 'daily gift');
  }

  // race 1: the starter race (1 lap, Easy)
  await page.locator('#startBtn').click();
  await race(page, { laps: 1 });
  const after1 = await inStep(page, 'starter race');
  const r1 = (await apiWallet(page)).profile;
  expect(r1.races).toBe(1);

  // BUY & RACE NH-48 from the results, then 3 laps
  await page.waitForTimeout(800);
  if (await page.locator('#acctLater').isVisible()) await page.locator('#acctLater').click();
  await expect(page.locator('#rrBuy')).toBeVisible({ timeout: 10_000 });
  await page.locator('#rrBuy').click();
  await race(page, { laps: 3 });
  const after2 = await inStep(page, 'NH-48 bought and raced');
  const w2 = (await apiWallet(page)).profile;
  expect(w2.trackPurchases.nh48).toBeTruthy();
  expect(w2.races).toBe(2);
  expect(after2).not.toBe(after1);

  // an upgrade (as the garage does it) and the free box
  await popupsAway(page);
  await page.locator('#menuBtn').click();
  await page.waitForFunction(() => window.__game.state === 'menu');
  const up = await g(page, () => { const gm = window.__game; const id = gm.player?.livery?.id || 'classic'; const ok = gm.profile.upgrade(id, 'topSpeed'); gm._refreshWallet(); return ok; });
  if (up) await inStep(page, 'upgrade');
  const boxLeft = await g(page, () => window.__game.profile.boxLeft());
  if (!boxLeft) {
    await g(page, () => window.__game._openBox());
    await inStep(page, 'free box');
  }

  // a fresh start of the game: the same coins come back, from the API
  const before = await points(page);
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await page.waitForFunction(() => window.__game?.booted);
  await page.waitForTimeout(3000);
  expect(await points(page)).toBe(before);
  await inStep(page, 'after a restart');

  // DevTools: the coins edited; the next op puts them back to the API's
  // (with the game closed: another page of the site, so nothing of the game's can write its copy back)
  await page.goto('/about.html');
  // (here the game keeps its saves in the SDK's local store: SDK_DATA_local, { data: { key: JSON string } })
  const edited = await g(page, () => {
    const raw = localStorage.getItem('SDK_DATA_local');
    const all = raw ? JSON.parse(raw) : null;
    const k = all?.data && Object.keys(all.data).find((x) => /autorush\.profile$/.test(x));
    if (k) {
      const p = JSON.parse(all.data[k]);
      p.points = 9_999_999;
      all.data[k] = JSON.stringify(p);
      localStorage.setItem('SDK_DATA_local', JSON.stringify(all));
      return 'sdk:' + k;
    }
    const p = JSON.parse(localStorage.getItem('autorush.profile'));
    p.points = 9_999_999;
    localStorage.setItem('autorush.profile', JSON.stringify(p));
    return 'local';
  });
  console.log('[e2e] edited in', edited);
  expect(await g(page, () => JSON.parse(JSON.parse(localStorage.getItem('SDK_DATA_local')).data['autorush.profile']).points)).toBe(9_999_999);
  await boot(page, '', { starter: true, daily: true });
  console.log('[e2e] the game read', await points(page), 'coins at boot');
  await expect.poll(() => points(page), { timeout: 20_000, message: 'the edit undone' }).toBe(before);
  console.log(`[e2e] edited 9,999,999 → back to ${before}`);
});
