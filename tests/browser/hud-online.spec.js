import { test, expect, boot, capture } from './helpers.js';

// The online race's HUD at every kind of screen: the siren pill, the race
// info, CHAT / MIC / pause, the minimap and points, and everything that comes
// and goes (banners, call-outs, points chips, chat lines, WRONG WAY, the big
// words in the middle) never on top of each other; and the start banner
// holding still while 3-2-1 counts down.

const FIXED = ['.race-info', '#pauseBtn', '#hudChat', '#hudMic', '#hudMusic', '#minimap', '#ptsBox', '#police', '#nitroBtn', '#driftBtn', '#brakeBtn', '#gasBtn'];
const COMING = ['#notify', '#toast', '#ptsFeed', '#chatFeed', '#driftTag', '#wrongWay'];

/** Two racers in a room: `me` measured (touch or not, sized w x h), and a friend on a laptop. */
async function room(browser, touch, [w, h]) {
  const ctx = (o) => browser.newContext({ baseURL: 'http://127.0.0.1:4175', ...o });
  const meCtx = await ctx({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch });
  const friendCtx = await ctx({ viewport: { width: 900, height: 700 } });
  const me = await meCtx.newPage();
  const friend = await friendCtx.newPage();
  const errors = [];
  for (const [p, who] of [[me, 'me'], [friend, 'friend']]) {
    p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
    await p.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.fulfill({ body: '' }));
    await boot(p);
  }
  await me.locator('#mpBtn').click();
  await me.locator('#mpName').fill('Tez Tara');
  await me.locator('#mpCreate').click();
  // (the PIN field holds a placeholder, 0000, until the room is there)
  await expect(me.locator('#lobbyRoom')).toBeVisible();
  await expect(me.locator('#roomPin')).toHaveText(/^(?!0000)\d{4}$/);
  const pin = await me.locator('#roomPin').textContent();
  await friend.locator('#mpBtn').click();
  await friend.locator('#mpName').fill('Rapid Rani');
  await friend.locator('#mpPin').fill(pin);
  await expect(me.locator('#roomCount'), await friend.locator('#mpMsg').textContent().catch(() => '')).toHaveText('2/12');
  return { me, friend, errors, close: () => Promise.all([meCtx.close(), friendCtx.close()]) };
}

/** The start banner's top, every frame of the countdown (from its first 350 ms on: its entrance). */
function recordBanner(page) {
  return page.evaluate(() => {
    const g = window.__game;
    const n = document.getElementById('notify');
    window.__rec = [];
    const tick = () => {
      if (g.state === 'countdown' || (g.state === 'race' && g.race.time < 2)) {
        window.__rec.push({ t: performance.now(), shown: n.classList.contains('show'), top: Math.round(n.getBoundingClientRect().top), text: n.textContent });
      }
      if (!(g.state === 'race' && g.race.time >= 2)) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
const jumps = (rec) => {
  const out = [];
  let since = null;
  for (let i = 1; i < rec.length; i++) {
    const r = rec[i];
    if (!r.shown) { since = null; continue; }
    if (since === null || r.text !== rec[i - 1].text) { since = r.t; continue; }
    if (r.t - since > 350 && Math.abs(r.top - rec[i - 1].top) >= 4) out.push(r.top - rec[i - 1].top);
  }
  return out;
};

/** Everything at once on `me`, then what overlaps what (and what is off the screen). */
async function clashes(me, friend) {
  await me.evaluate(() => {
    const g = window.__game;
    g.clearNotes();
    g.notify({ icon: 'road', title: 'LAL QILA CIRCUIT', text: 'Round the Red Fort walls — vs 1 friend', duration: 60 });
    g.hud.el.wrong.classList.remove('hidden');
  });
  await friend.evaluate(() => window.__game.comms.send('t', 'Nice drift! See you at the finish line'));
  await me.waitForTimeout(450);
  await me.evaluate(() => {
    const g = window.__game;
    // (straight on, not queued behind the last size's: measured once it has popped in)
    g.hud.callouts.reset();
    g.hud.toast('HEAT 3! BACKUP COMING', 'cop'); while (g.rewards.chain.n < 12) g.rewards.chain.link('overtake'); // (a long stunt chain under the coins too)
    g.pointsHud.add({ points: 50, label: 'OVERTAKE', kind: 'overtake' });
    g.pointsHud.add({ points: 10, label: 'N₂O', kind: 'nitro' });
    g.hud.restack();
  });
  // (the HUD restacks ten times a second; what has to wait for room fades out in 0.12 s)
  await me.waitForTimeout(350);
  await me.evaluate(() => window.__game.hud.restack());
  await me.waitForTimeout(250);
  // (a call-out drifts up and fades as it goes: on a busy computer it was measured on its way
  // out, over the banner. Held where it stands for most of its time)
  await me.evaluate(() => document.getElementById('toast').getAnimations().forEach((a) => { a.pause(); a.currentTime = 640; }));
  return me.evaluate(([fixed, coming]) => {
    const vis = (el) => el && el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) && el.getBoundingClientRect().width > 2;
    const boxes = [...fixed, ...coming].map((sel) => {
      const el = document.querySelector(sel);
      if (!vis(el) || ((sel === '#ptsFeed' || sel === '#chatFeed') && !el.childElementCount)) return null;
      const b = el.getBoundingClientRect();
      return { sel, x0: b.left, y0: b.top, x1: b.right, y1: b.bottom };
    }).filter(Boolean);
    const out = [];
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i];
      if (a.x0 < -1 || a.y0 < -1 || a.x1 > innerWidth + 1 || a.y1 > innerHeight + 1) out.push(`${a.sel} off the screen`);
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 2 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 2) out.push(`${a.sel} on ${b.sel}`);
      }
    }
    return out;
  }, [FIXED, COMING]);
}

/** The big words in the middle against the HUD's fixed parts. */
function popsOnHud(me) {
  return me.evaluate((fixed) => {
    const g = window.__game;
    const c = document.getElementById('countdown');
    const out = [];
    for (const [text, go, cls] of [['BUSTED!', false, 'busted'], ['WINNER!', true, '']]) {
      g.hud.countdown(text, go, cls);
      const box = g.hud._popBox(c, true);
      for (const sel of fixed) {
        const el = document.querySelector(sel);
        if (!el || !el.checkVisibility({ checkVisibilityCSS: true })) continue;
        const q = el.getBoundingClientRect();
        if (q.width > 2 && q.right > box.x0 + 2 && q.left < box.x1 - 2 && q.bottom > box.y0 + 2 && q.top < box.y0 + box.h - 2) out.push(`${text} on ${sel}`);
      }
      if (box.x0 < 0 || box.x1 > innerWidth) out.push(`${text} off the screen`);
    }
    return out;
  }, FIXED);
}

for (const [kind, touch, start, sizes] of [
  ['laptop windows', false, [1024, 600], [[857, 907], [819, 909], [680, 760], [640, 700], [600, 660], [700, 560], [800, 600], [1024, 768], [1280, 720], [1920, 1080], [2560, 1080]]],
  ['phones and tablets', true, [640, 360], [[320, 568], [360, 640], [390, 844], [568, 320], [640, 360], [667, 375], [844, 390], [932, 430], [768, 1024], [1024, 768]]],
]) {
  test(`online on ${kind}: the start banner holds still through 3-2-1, and the siren pill and every notice keep clear of each other`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'chromium', 'two real browsers through the real relay');
    test.setTimeout(240_000);
    const { me, friend, errors, close } = await room(browser, touch, start);
    try {
      await recordBanner(me);
      await me.locator('#mpStart').click();
      await me.waitForFunction(() => window.__game.state === 'race' && window.__game.race.time > 2.2, null, { timeout: 90_000 });
      expect(jumps(await me.evaluate(() => window.__rec)), `the banner at ${start.join('x')}`).toEqual([]);
      // the siren pill in its widest state, held (no arrest ends it mid-test), and a full chat feed
      await me.evaluate(() => {
        const g = window.__game;
        g.police.update = () => {};
        g.policeHud.set('bust', 2, 5, 0.6, 1.0);
      });
      for (const line of ['gg', 'Wait for me at the Red Fort!', 'Catch me if you can 😎']) await friend.evaluate((t) => window.__game.comms.send('t', t), line);
      const problems = [];
      for (const [width, height] of sizes) {
        await me.setViewportSize({ width, height });
        await expect.poll(() => me.evaluate(() => innerWidth)).toBe(width);
        const bad = [...await clashes(me, friend), ...await popsOnHud(me)];
        if (bad.length) problems.push({ size: `${width}x${height}`, bad });
        await me.evaluate(() => window.__game.hud.countdown('', false));
        if ([857, 680, 390, 640].includes(width)) await capture(me, info, `online-hud-${touch ? 'touch' : 'mouse'}-${width}x${height}`);
      }
      expect(problems).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  });
}
