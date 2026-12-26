import { devices } from '@playwright/test';
import { test, expect, boot, reachable, THAILAND } from './helpers.js';

// (TEST_RELAY: a run whose relay isn't on the default port, e.g. when 8765 is taken)
const RELAY_ADMIN = `${process.env.TEST_RELAY || 'http://127.0.0.1:8765'}/admin/chat`;
const ADMIN_TOKEN = 'browser-tests-admin-token'; // (playwright.config.js gives the test relay this one)

/** The players' reports the test relay has had (newest first). */
async function reports(request) {
  const res = await request.get(RELAY_ADMIN, { headers: { Authorization: `Bearer ${ADMIN_TOKEN}` } });
  expect(res.status()).toBe(200);
  return (await res.json()).reports;
}

/** Say something from the chat (docked or the phone's sheet). */
async function say(page, text) {
  if (!(await page.locator('#chat').isVisible())) {
    await page.locator('#chatPill').click();
    await expect(page.locator('#chat')).toBeVisible();
  }
  await page.locator('#chatInput').fill(text);
  await page.locator('#chatInput').press('Enter');
  await expect(page.locator('#chatLog')).toContainText(text);
}

const row = (page, name) => page.locator('#roomPlayers li', { hasText: name });

test('block and report another racer: from their ⋯ or a message, hidden now and in the next room, reports reach the operator, two devices switch their chat off', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'chromium', 'three real browsers through the real relay');
  test.setTimeout(240_000);
  const errors = [];
  // (three browsers, three devices: each its own storage, so its own device id)
  const desk = { baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 720 } };
  const contexts = await Promise.all([
    browser.newContext(desk),
    browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }),
    browser.newContext(desk),
  ]);
  try {
    const [host, rude, third] = await Promise.all(contexts.map((c) => c.newPage()));
    for (const [who, p] of [['host', host], ['rude', rude], ['third', third]]) {
      p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
      await p.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
      await boot(p);
    }
    const before = (await reports(request)).length;
    await host.locator('#mpBtn').click();
    await host.locator('#mpName').fill('Desk host');
    await host.locator('#mpCreate').click();
    await expect(host.locator('#roomPin')).toHaveText(/^(?!0000)\d{4}$/);
    const pin = await host.locator('#roomPin').textContent();
    for (const [p, name] of [[rude, 'Rude racer'], [third, 'Third wheel']]) {
      await p.locator('#mpBtn').click();
      await p.locator('#mpName').fill(name);
      await p.locator('#mpPin').fill(pin);
      await expect(p.locator('#roomCount')).toHaveText(/^[23]\/12$/);
    }
    await expect(host.locator('#roomCount')).toHaveText('3/12');
    // a ⋯ on everyone else's row, none on your own
    await expect(host.locator('#roomPlayers .pl-more')).toHaveCount(2);
    await expect(row(host, 'Desk host').locator('.pl-more')).toHaveCount(0);

    // a message, tapped: the menu for whoever said it; BLOCK hides them at once
    await say(rude, 'hello from rude racer');
    await expect(host.locator('#chatLog')).toContainText('hello from rude racer');
    await host.locator('#chatLog .chat-line[data-pid]', { hasText: 'hello from rude racer' }).click();
    await expect(host.locator('#playerMenu')).toBeVisible();
    await expect(host.locator('#pmTitle')).toHaveText('Rude racer');
    await host.locator('#pmBlock').click();
    await expect(host.locator('#playerMenu')).toBeHidden();
    await expect(host.locator('#chatLog')).not.toContainText('hello from rude racer');
    await expect(row(host, 'Rude racer').locator('.pl-tag.blocked')).toHaveText('BLOCKED');
    await expect(host.locator('#roomMsg')).toContainText('Rude racer is blocked');
    await expect.poll(() => host.evaluate(() => JSON.parse(localStorage.getItem('autorush.blocks') || '[]').map((b) => b.name))).toEqual(['Rude racer']);
    // what they say now reaches everyone else, not the host; nobody is told
    await say(rude, 'second message');
    await expect(third.locator('#chatLog')).toContainText('second message');
    await expect.poll(() => host.evaluate(() => window.__game.chat.items.some((it) => it.text === 'second message'))).toBe(true);
    await expect(host.locator('#chatLog')).not.toContainText('second message');
    await expect(rude.locator('#roomPlayers')).not.toContainText('BLOCKED');

    // REPORT from the row's ⋯: why, then sent; the relay has what they said, as typed
    await row(host, 'Rude racer').locator('.pl-more').click();
    await expect(host.locator('#pmBlock')).toHaveText('UNBLOCK');
    await host.locator('#pmReport').click();
    await expect(host.locator('#pmSend')).toBeDisabled();
    await expect(host.locator('#pmAlso')).toBeHidden(); // (blocked already)
    await host.locator('.pm-reason[data-why="abuse"]').click();
    await host.locator('#pmSend').click();
    await expect(host.locator('#pmTitle')).toHaveText('REPORT SENT');
    await host.locator('#pmDone').click();
    await expect(host.locator('#playerMenu')).toBeHidden();
    let list = await reports(request);
    expect(list.length).toBe(before + 1);
    expect(list[0]).toMatchObject({ reason: 'abuse', reporter: { name: 'Desk host' }, reported: { name: 'Rude racer', bot: false, left: false }, reports: 1, action: '' });
    expect(list[0].lines.map((l) => l.x)).toEqual(['hello from rude racer', 'second message']);
    expect(JSON.stringify(list[0])).not.toContain(pin);

    // a second device reports them (from a message, blocking too by default): their typed chat goes off
    await third.locator('#chatLog .chat-line[data-pid]', { hasText: 'second message' }).click();
    await third.locator('#pmReport').click();
    await expect(third.locator('#pmAlso')).toHaveAttribute('aria-checked', 'true');
    await third.locator('.pm-reason[data-why="spam"]').click();
    await third.locator('#pmSend').click();
    await expect(third.locator('#pmTitle')).toHaveText('REPORT SENT');
    await expect(third.locator('#playerMenu .pm-msg')).toHaveText('Rude racer is blocked for you.');
    await third.locator('#pmDone').click();
    list = await reports(request);
    expect(list[0]).toMatchObject({ reason: 'spam', reporter: { name: 'Third wheel' }, reports: 2, action: 'chat off' });
    await expect(rude.locator('#chatInput')).toBeDisabled();
    await expect(rude.locator('#chatInput')).toHaveAttribute('placeholder', /Chat is off/);
    // (quick chat and emoji still go)
    await rude.locator('#chatQuick .chat-q').first().click();
    await expect.poll(() => third.evaluate(() => window.__game.chat.items.some((it) => it.kind === 'q' && it.i === 0 && !it.mine))).toBe(true);

    // the menu fits a phone every way up, the report's view too
    await host.locator('#lobbyBack').click(); // (the host leaves: someone to report on the phone's list stays)
    await rude.locator('#chatClose').click(); // (the phone's chat sheet covers the racers)
    await expect(rude.locator('#chat')).toBeHidden();
    await expect(rude.locator('#roomPlayers .pl-more')).toHaveCount(1);
    for (const [width, height] of [[320, 568], [568, 320], [640, 360], [844, 390], [390, 844]]) {
      await rude.setViewportSize({ width, height });
      await rude.evaluate(() => new Promise(requestAnimationFrame));
      await rude.locator('#roomPlayers .pl-more').click();
      await expect(rude.locator('#playerMenu')).toBeVisible();
      expect(await reachable(rude, '#playerMenu'), `the menu at ${width}x${height}`).toEqual([]);
      await rude.locator('#pmReport').click();
      expect(await reachable(rude, '#playerMenu'), `the report at ${width}x${height}`).toEqual([]);
      await rude.locator('#pmBack').click();
      await rude.locator('#pmCancel').click();
      await expect(rude.locator('#playerMenu')).toBeHidden();
    }

    // another room, another day: the block comes back by itself
    for (const p of [rude, third]) await p.locator('#lobbyBack').click();
    await host.locator('#mpBtn').click();
    await expect(host.locator('#mpBlocked')).toContainText('You’ve blocked 1 player.');
    await host.locator('#mpCreate').click();
    // (the label still shows the last room's PIN until the new room's welcome)
    await expect.poll(() => host.evaluate(() => window.__game.mp.room?.pin || null)).toMatch(/^\d{4}$/);
    const pin2 = await host.evaluate(() => window.__game.mp.room.pin);
    expect(pin2).not.toBe(pin);
    await expect(host.locator('#roomPin')).toHaveText(pin2);
    await rude.locator('#mpBtn').click();
    await rude.locator('#mpPin').fill(pin2);
    await expect(host.locator('#roomCount')).toHaveText('2/12');
    await expect(row(host, 'Rude racer').locator('.pl-tag.blocked')).toBeVisible();
    // (a new seat, a new start: the switch was for the last one)
    await expect(rude.locator('#chatInput')).toBeEnabled();
    await say(rude, 'third message');
    await expect.poll(() => host.evaluate(() => window.__game.chat.items.some((it) => it.text === 'third message'))).toBe(true);
    await expect(host.locator('#chatLog')).not.toContainText('third message');
    // UNBLOCK from the ⋯: their messages come back
    await row(host, 'Rude racer').locator('.pl-more').click();
    await host.locator('#pmBlock').click();
    await expect(host.locator('#chatLog')).toContainText('third message');
    await expect(row(host, 'Rude racer').locator('.pl-tag.blocked')).toHaveCount(0);
    await expect.poll(() => host.evaluate(() => localStorage.getItem('autorush.blocks'))).toBe(null);
    // and Unblock all, on the first screen, forgets every block
    await third.locator('#mpBtn').click();
    await expect(third.locator('#mpBlocked')).toBeVisible();
    await expect(third.locator('#mpBlocked')).toContainText('You’ve blocked 1 player.');
    await third.locator('#mpUnblockAll').click();
    await expect(third.locator('#mpBlocked')).toBeHidden();
    expect(await third.evaluate(() => localStorage.getItem('autorush.blocks'))).toBe(null);
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
});

test('Android visitors and computers are offered the app on Google Play; iPhones and iPads are not', async ({ browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'one engine is enough for a card');
  const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, userAgent: android });
  try {
    const page = await context.newPage();
    await page.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
    await boot(page, 'news=1');
    await expect(page.locator('#news')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#newsTitle')).toHaveText('OUT NOW');
    await expect(page.locator('#news .news-kicker')).toContainText('ANDROID APP');
    expect(await reachable(page, '#news')).toEqual([]);
    // GET IT: the app's page on Google Play (not fetched here), with Play's campaign tag for the home card
    await context.route(/^https:\/\/play\.google\.com\//, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Google Play</title>' }));
    const [tab] = await Promise.all([context.waitForEvent('page'), page.locator('#news .news-act').click()]);
    await tab.waitForLoadState('domcontentloaded');
    const play = new URL(tab.url());
    expect(play.origin + play.pathname).toBe('https://play.google.com/store/apps/details');
    expect(play.searchParams.get('id')).toBe('autos.autorush.game');
    expect(new URLSearchParams(play.searchParams.get('referrer')).get('utm_medium')).toBe('home_card');
    await tab.close();
    // android.html: one button to Google Play, and on the phone itself no "On a computer?"
    const pagePlay = await context.newPage();
    await pagePlay.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
    await pagePlay.goto('/android.html');
    await expect(pagePlay.locator('.get-app .step-btn')).toHaveText('Get it on Google Play');
    const pageLink = new URL(await pagePlay.locator('.get-app .step-btn').getAttribute('href'));
    expect(pageLink.searchParams.get('id')).toBe('autos.autorush.game');
    expect(new URLSearchParams(pageLink.searchParams.get('referrer')).get('utm_medium')).toBe('android_page');
    await expect(pagePlay.locator('.desk-hint')).toBeHidden();
    await pagePlay.close();
    // it comes back on every refresh, for the same 9 seconds: after GET IT, after ×, and however often
    // (also where an older card, which stopped after three times or a ×, had been closed for good)
    await page.evaluate(() => localStorage.setItem('autorush.news', JSON.stringify({ 'android-test-2026-12': { seen: 3, closed: true }, 'android-play-2026-12': { seen: 3, closed: true } })));
    for (const last of ['GET IT', '×', 'left alone']) {
      await page.goto('/?starter=off&track=cyber&weather=clear&quality=lite&dpr=0.5'); // (as a visitor opens it: not forced)
      await expect(page.locator('#news'), `after ${last}`).toBeVisible({ timeout: 60_000 });
      await expect(page.locator('#newsTitle')).toHaveText('OUT NOW');
      if (last === 'GET IT') await page.locator('#newsClose').click();
      else if (last === '×') {
        expect(await page.locator('#newsTimer').evaluate((el) => getComputedStyle(el).animationDuration)).toBe('9s');
        await expect(page.locator('#news')).toBeHidden({ timeout: 14_000 }); // (the bar ran out)
      }
    }
    // a visit from the app never gets it, nor the computers' card
    const fromApp = await context.newPage();
    await boot(fromApp, 'news=1&utm_source=android_app');
    await fromApp.waitForTimeout(2000);
    await expect(fromApp.locator('#news')).toBeHidden();
  } finally {
    await context.close();
  }
  // an iPhone or iPad can't install it, and gets no computer's card either
  for (const device of ['iPhone 13', 'iPad (gen 7)']) {
    const { defaultBrowserType, ...apple } = devices[device];
    const ios = await browser.newContext({ ...apple, baseURL: 'http://127.0.0.1:4175' });
    try {
      const page = await ios.newPage();
      await page.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
      await boot(page, 'news=1');
      await page.waitForTimeout(2000);
      await expect(page.locator('#news')).toBeHidden();
    } finally {
      await ios.close();
    }
  }
  // a computer gets its own card (since 22 Dec): install it on an Android phone, GET IT to Google Play's
  // web page (which sends it to one), tagged as the computers' card; and android.html says how
  const desk = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 1280, height: 720 } });
  try {
    const page = await desk.newPage();
    await page.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
    await boot(page, 'news=1');
    await expect(page.locator('#news')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#newsTitle')).toHaveText('OUT NOW');
    await expect(page.locator('#news .news-kicker')).toContainText('ANDROID APP');
    await expect(page.locator('#news .news-text')).toContainText('Android phone');
    expect(await reachable(page, '#news')).toEqual([]);
    await desk.route(/^https:\/\/play\.google\.com\//, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Google Play</title>' }));
    const [tab] = await Promise.all([desk.waitForEvent('page'), page.locator('#news .news-act').click()]);
    await tab.waitForLoadState('domcontentloaded');
    const play = new URL(tab.url());
    expect(play.origin + play.pathname).toBe('https://play.google.com/store/apps/details');
    expect(play.searchParams.get('id')).toBe('autos.autorush.game');
    expect(new URLSearchParams(play.searchParams.get('referrer')).get('utm_medium')).toBe('home_card_pc');
    await tab.close();
    const pagePlay = await desk.newPage();
    await pagePlay.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
    await pagePlay.goto('/android.html');
    await expect(pagePlay.locator('.desk-hint')).toBeVisible();
    await pagePlay.close();
  } finally {
    await desk.close();
  }
});

test('the Android app card fits every screen, and covers no control on any', async ({ browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'one engine is enough for a card');
  const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:4175', viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, userAgent: android });
  try {
    const page = await context.newPage();
    await page.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
    await boot(page, 'news=1');
    await expect(page.locator('#news')).toBeVisible({ timeout: 15_000 });
    // (its arrow is drawn: the title font's own › is thin and sits high)
    await expect(page.locator('#news .news-act')).toHaveText('GET IT');
    await expect(page.locator('#news .news-act svg')).toBeVisible();
    /** Show it afresh at this size: what is wrong with it there, or null if it stayed away. */
    const look = () =>
      page.evaluate(async () => {
        const { news } = window.__game;
        news.close();
        await new Promise((r) => setTimeout(r, 260));
        news.shownThisVisit = false;
        localStorage.removeItem('autorush.news');
        if (!news.maybeShow({ force: true })) return null;
        news.timer.style.animationPlayState = 'paused';
        await new Promise((r) => setTimeout(r, 450)); // (grown in)
        const out = [];
        const words = (sel) => {
          const range = document.createRange();
          range.selectNodeContents(document.querySelector(sel));
          return range;
        };
        const hit = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
        const card = news.root.getBoundingClientRect();
        if (card.left < 0 || card.top < 0 || card.right > innerWidth || card.bottom > innerHeight) out.push('off the screen');
        if (news.root.scrollHeight > news.root.clientHeight + 1 || news.root.scrollWidth > news.root.clientWidth + 1) out.push('cut off inside');
        // (the home's controls: the wallet, the side menu, the route, the auto's plate unless it has stepped aside)
        for (const el of document.querySelectorAll('#menu .wallet-bar, #homeNav, #menu .home-main, #menu .auto-card, #startBtn')) {
          if (el.checkVisibility({ checkVisibilityCSS: true }) && hit(card, el.getBoundingClientRect())) out.push(`over ${el.id || el.className}`);
        }
        if (new Set([...words('#newsTitle').getClientRects()].map((r) => Math.round(r.top))).size > 1) out.push('title on two lines');
        const x = document.getElementById('newsClose').getBoundingClientRect();
        for (const sel of ['.news-kicker', '#newsTitle', '.news-text']) if (hit(words(`#news ${sel}`).getBoundingClientRect(), x)) out.push(`${sel} under the ×`);
        if (hit(news.root.querySelector('.news-act').getBoundingClientRect(), document.getElementById('newsSupport').getBoundingClientRect())) out.push('GET IT on the Support link');
        return out;
      });
    // phones upright (the browser's bars on and off), on their side, foldables shut and open, nearly square windows, tablets
    // (320x568 since the shorter phone home of 9 Dec 2026: room above the country tabs; 740x360 since the third
    // country's tab: the wallet beside it is smaller, and there is room under it)
    const sizes = [[280, 570], [320, 568], [360, 640], [360, 740], [393, 852], [412, 915], [480, 853], [852, 393], [915, 412], [500, 600], [600, 700], [673, 841], [884, 1104], [600, 960], [800, 1280], [1024, 600], [1280, 800], ...(THAILAND ? [[740, 360]] : [])];
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      expect(await look(), `${width}×${height}`).toEqual([]);
    }
    // no room for it beside the route or above it: not shown there (a phone's
    // split screen, the smallest phones either way up, a square window)
    for (const [width, height] of [[360, 330], [412, 440], [320, 480], [360, 560], [412, 520], [480, 320], [568, 320], [640, 300], ...(THAILAND ? [] : [[740, 360]]), [720, 720]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      expect(await look(), `${width}×${height}`).toBe(null);
    }
    // the phone turned while it is up: it moves, and still covers nothing
    await page.setViewportSize({ width: 393, height: 852 });
    await page.waitForTimeout(150);
    expect(await look()).toEqual([]);
    await page.setViewportSize({ width: 852, height: 393 });
    await page.waitForTimeout(300);
    await expect(page.locator('#news')).toBeVisible();
    expect(await reachable(page, '#news')).toEqual([]);
    expect(await page.evaluate(() => document.getElementById('news').getBoundingClientRect().left > document.getElementById('startBtn').getBoundingClientRect().right)).toBe(true);
  } finally {
    await context.close();
  }
});
