/**
 * Crews (src/ui/crew/, api/src/routes/crews.js): the real game on the test API in
 * Cloudflare's local runtime. One player makes a crew and sends its link; another opens
 * it signed out, signs in, joins and races; both see it; and RACE TOGETHER puts them in
 * one room. Then every view on every screen size.
 *
 * Skipped unless the API keeps wallets (a crew counts races settled there):
 *   ECONOMY=shadow API_TEST_NOW=real npx playwright test tests/browser/crews.spec.js --project=chromium
 */
import { readFileSync } from 'node:fs';
import { test, expect, boot, capture, reachable, SCREEN_SIZES, WINDOW_SIZES } from './helpers.js';
import { signIdToken } from '../../api/test/helpers/google.js';

const on = !!process.env.ECONOMY && process.env.ECONOMY !== 'off' && process.env.API_TEST_NOW === 'real';
const KEY_FILE = '.wrangler/api-test/google-test-key.json';
const API = 'http://127.0.0.1:8788';
const FAKE_GOOGLE = `window.google = { accounts: { id: {
  initialize(config) { window.__gis = config; },
  renderButton(el) {
    const b = document.createElement('button');
    b.id = 'fakeGoogle';
    b.textContent = 'Continue with Google';
    b.onclick = () => window.__gis.callback({ credential: window.__testCredential });
    el.replaceChildren(b);
  },
  disableAutoSelect() {}, prompt() {}, cancel() {},
} } };`;

let n = 0;
async function credential(name) {
  const { privateJwk, clientId } = JSON.parse(readFileSync(KEY_FILE, 'utf8'));
  return signIdToken(privateJwk, { sub: `crew-${Date.now()}-${++n}`, email: `crew${n}@example.com`, name, given_name: name.split(' ')[0] }, { clientId });
}
/** A player through the API alone: their token. */
async function player(name) {
  const r = await fetch(`${API}/api/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ credential: await credential(name) }) });
  return r.json();
}
const call = async (token, path, body) => (await fetch(API + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) })).json();
const DETAILS = { about: 'Friday lunch races', kind: 'company', joinBy: 'open', shape: 0, c1: 4, c2: 2 };

async function device(page) {
  await page.route('https://accounts.google.com/gsi/client', (route) => route.fulfill({ contentType: 'text/javascript', body: FAKE_GOOGLE }));
  await page.route(/lh3\.googleusercontent\.com/, (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }));
  await page.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (route) => route.fulfill({ status: 200, body: '' }));
}
/** Already signed in on this device, as `who` ({ token, player }). */
const signedIn = (page, who) => page.addInitScript((w) => localStorage.getItem('autorush.account') || localStorage.setItem('autorush.account', JSON.stringify({ token: w.token, player: w.player })), who);

test('make a crew, send its link: a colleague opens it, signs in, joins, races for it, and both end up in one room', async ({ page, browser }, info) => {
  test.skip(!on, 'the API keeps no wallets in this run (see the top)');
  test.skip(info.project.name !== 'chromium', 'one browser is enough for the flow');
  test.setTimeout(300_000);

  // the leader, at their desk
  const desk = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await device(desk);
  await signedIn(desk, await player('Asha Rao'));
  await boot(desk);
  await desk.locator('#navCrew').click();
  await expect(desk.locator('#crewPop')).toContainText('FIND YOUR CREW');
  await desk.locator('[data-do="new"]').first().click();
  // (typing in the box never reaches the game: Enter would start a race)
  await desk.locator('#crewName').pressSequentially('Bright Pixel Labs');
  await expect(desk.locator('#crewTag')).toHaveValue('BPL');
  await expect(desk.locator('#crewMe')).toHaveValue('Asha');
  await desk.locator('#crewName').press('Enter');
  await expect(desk.locator('#crewPop .cw-goal')).toBeVisible();
  expect(await desk.evaluate(() => window.__game.state)).toBe('menu');
  await desk.locator('[data-do="more"]').click();
  const link = await desk.locator('#crewLink').inputValue();
  expect(link).toMatch(/\/\?crew=[A-Z2-9]{8}$/);
  await desk.locator('[data-do="back"]').click();

  // the colleague: a new player, not signed in, opens the link
  await device(page);
  await page.route('**/api/wallet/race', (route) => route.abort()); // (no ticket: the API goes by the race's own time)
  await boot(page, new URL(link).search.slice(1), { starter: true });
  await expect(page.locator('#crewPop .cw-title')).toContainText('Bright Pixel Labs', { timeout: 20_000 });
  expect(await page.evaluate(() => [window.__game.state, location.search.includes('crew=')])).toEqual(['menu', false]);
  await expect(page.locator('#crewPop')).not.toContainText('Asha'); // (outsiders see made-up names)
  await expect(page.locator('#crewPop .cw-nicks')).toContainText('made-up racing names');
  await capture(page, info, 'crew-invited');
  await page.locator('[data-do="join"]').click();
  await expect(page.locator('#account')).toBeVisible();
  await page.evaluate((c) => (window.__testCredential = c), await credential('Ravi Menon'));
  await page.locator('#fakeGoogle').click();
  await expect(page.locator('#acctTitle')).toHaveText('YOUR ACCOUNT');
  await page.locator('#acctDone').click();
  await expect(page.locator('#crewPop .cw-title')).toContainText('Bright Pixel Labs');
  await page.locator('[data-do="join"]').click();
  await page.locator('#crewMe').fill('Ravi M');
  await page.locator('[data-do="joinNow"]').click();
  await expect(page.locator('#crewPop .cw-note')).toContainText('You’re in!');
  await expect(page.locator('.cw-m')).toHaveCount(2);
  await expect(page.locator('#crewPop .cw-nicks')).toHaveCount(0);
  await expect(page.locator('.cw-m').filter({ hasText: 'Asha' })).toHaveCount(1); // (inside: the names they chose)
  await expect(page.locator('.cw-m.me')).toContainText('Ravi M');
  await capture(page, info, 'crew-joined');

  // a race: theirs, and the crew's
  await page.locator('#crewPop [data-do="close"]').first().click();
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 });
  await page.evaluate(() => { const g = window.__game; g.race.time = 100; g.player.progress = g.track.progressAtLap(g.laps) + 1; });
  await page.waitForFunction(() => window.__game.state === 'results', null, { timeout: 60_000 });
  await expect(page.locator('#notify')).toContainText('RACED FOR BRIGHT PIXEL LABS', { timeout: 20_000 });

  await desk.locator('[data-do="find"]').click();
  await desk.locator('[data-do="mine"]').click();
  const row = desk.locator('.cw-m', { hasText: 'Ravi M' });
  await expect(row.locator('[data-k="RACES"]')).toHaveText('1');
  await expect(row.locator('.cw-n')).toHaveText('1');
  await capture(desk, info, 'crew-raced');

  // RACE TOGETHER: a room, its PIN on the crew's page, and in
  await desk.locator('[data-do="together"]').click();
  await desk.waitForFunction(() => window.__game.mp?.room?.pin, null, { timeout: 20_000 });
  await page.evaluate(() => window.__game.enterMenu());
  await page.locator('#navCrew').click();
  await expect(page.locator('.cw-call')).toContainText('Asha has a room open', { timeout: 15_000 });
  await page.locator('.cw-call [data-do="enter"]').click();
  await desk.waitForFunction(() => window.__game.mp.room.players.length === 2, null, { timeout: 20_000 });
  await desk.context().close();
});

test('every crew view fits every screen, with the menu and an event’s card beside it', async ({ page }, info) => {
  test.skip(!on, 'the API keeps no wallets in this run (see the top)');
  test.skip(info.project.name !== 'chromium', 'sizes are set here');
  test.setTimeout(300_000);
  const lead = await player('Asha Rao');
  const { crew } = await call(lead.token, '/api/crew', { ...DETAILS, name: `Pixel ${Date.now() % 1e6} Technologies Ltd`, tag: 'PXTL', me: 'Asha Rao Venkataraman' });
  for (let i = 0; i < 14; i++) await call((await player(`Colleague ${i}`)).token, '/api/crew/join', { id: crew.id, me: `Colleague ${i}` });
  await call(lead.token, '/api/crew/edit', { ...DETAILS, name: crew.name, tag: 'PXTL', joinBy: 'ask' });
  await call((await player('Omkar')).token, '/api/crew/join', { id: crew.id, me: 'Omkar' });
  await device(page);
  await signedIn(page, lead);
  await boot(page);
  await page.locator('#navCrew').click();
  await expect(page.locator('.cw-m')).toHaveCount(15);
  const views = [
    ['crew', () => page.evaluate(() => (window.__game.crewUI.tab = 'board', window.__game.crewUI._go('crew')))],
    ['news', () => page.evaluate(() => window.__game.crewUI._do('tab', 'news'))],
    ['settings', () => page.evaluate(() => window.__game.crewUI._do('more'))],
    ['change', () => page.evaluate(() => window.__game.crewUI._do('change'))],
    ['find', async () => { await page.evaluate(() => window.__game.crewUI._do('find')); await expect(page.locator('.cw-row').first()).toBeVisible(); }],
  ];
  for (const [name, go] of views) {
    await page.setViewportSize({ width: 1280, height: 720 });
    await go();
    for (const [width, height] of [...SCREEN_SIZES, ...WINDOW_SIZES]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(90);
      const bad = await reachable(page, '#crewPop');
      expect(bad, `${name} at ${width}x${height}`).toEqual([]);
      const out = await page.evaluate(() => {
        const box = document.getElementById('crewPanel').getBoundingClientRect();
        const foot = document.querySelector('#crewPanel .cw-foot').getBoundingClientRect();
        return { wide: box.left < -1 || box.right > innerWidth + 1, foot: foot.bottom > innerHeight + 1 };
      });
      expect(out, `${name} at ${width}x${height}`).toEqual({ wide: false, foot: false });
    }
  }
  // the home behind it: seven in the menu, and the card under them still on the screen
  await page.evaluate(() => window.__game.crewUI.close());
  for (const [width, height] of [[640, 360], [844, 390], [932, 430], [1280, 720], [1366, 650], [320, 568], [360, 640], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(200);
    const cut = await page.evaluate(() => [...document.querySelectorAll('#homeNav > *, .doom-card, .xmas-card')].filter((el) => el.checkVisibility()).map((el) => [el.id || el.className, el.getBoundingClientRect()]).filter(([, r]) => r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.left < -1).map(([id]) => id));
    expect(cut, `the menu at ${width}x${height}`).toEqual([]);
  }
});

test("Rani's tour goes into Crew: its button, what's there, and back out, on a computer and on phones; for a member, their goal", async ({ page }, info) => {
  test.skip(!on, 'the API keeps no wallets in this run (see the top)');
  test.skip(info.project.name !== 'chromium', 'sizes are set here');
  test.setTimeout(240_000);
  const g = (fn, arg) => page.evaluate(fn, arg);
  const waitStep = (id) => page.waitForFunction((want) => { const t = window.__game.tour; return t.shown?.step.id === want && t.clock - t.shown.at > 0.35; }, id, { timeout: 15_000 });
  /** What's lit is on the screen and clear of the balloon, the balloon on the screen too. */
  const placed = () =>
    g(() => {
      const r = (el) => el.getBoundingClientRect();
      const s = r(document.querySelector('.gt-say'));
      const h = r(window.__game.tour.shown.el);
      const over = Math.max(0, Math.min(s.right, h.right) - Math.max(s.left, h.left)) * Math.max(0, Math.min(s.bottom, h.bottom) - Math.max(s.top, h.top));
      return { balloon: s.left >= -1 && s.top >= -1 && s.right <= innerWidth + 1 && s.bottom <= innerHeight + 1, lit: h.top >= -1 && h.bottom <= innerHeight + 1, over: Math.round(over) };
    });
  const fine = { balloon: true, lit: true, over: 0 };
  const walk = async (lit) => {
    for (const [width, height] of [[1280, 720], [390, 844], [360, 640], [844, 390]]) {
      await page.setViewportSize({ width, height });
      await g(() => { const t = window.__game.tour; t._hide(); window.__game.crewUI.close(); t.steps = []; t.i = -1; t._done = false; localStorage.removeItem('autorush.tour'); });
      await g(() => { const t = window.__game.tour; t.start({ from: 'home' }); t.bigUp = false; window.__game.guide.hide?.(); t.i = t.steps.findIndex((s) => s.id === 'crewTap'); t._wait(); });
      await waitStep('crewTap');
      expect(await placed(), `the Crew button at ${width}x${height}`).toEqual(fine);
      await page.locator('#navCrew').click();
      await waitStep('crewLook');
      expect(await g(() => window.__game.tour.shown.el.className)).toContain(lit);
      expect(await placed(), `the Crew page at ${width}x${height}`).toEqual(fine);
      await capture(page, info, `tour-crew-${lit}-${width}x${height}`);
      await page.keyboard.press('Enter');
      await waitStep('crewClose');
      expect(await placed(), `its CLOSE at ${width}x${height}`).toEqual(fine);
      await g(() => window.__game.tour.shown.el.click());
      await expect(page.locator('#crewPop')).toBeHidden();
      await waitStep('settingsTap');
    }
  };
  await device(page);
  await boot(page, 'talk=en');
  await expect(page.locator('#navCrew')).toBeVisible();
  await walk('cw-search'); // (signed out, as a new player is)
  const lead = await player('Asha Rao');
  await call(lead.token, '/api/crew', { ...DETAILS, name: `Tour ${Date.now() % 1e6} Club`, tag: 'TOUR', me: 'Asha' });
  await g((w) => localStorage.setItem('autorush.account', JSON.stringify({ token: w.token, player: w.player })), lead);
  await page.reload();
  await page.waitForFunction(() => window.__game?.booted);
  await expect(page.locator('#navCrew')).toBeVisible({ timeout: 20_000 });
  await walk('cw-goal');
});
