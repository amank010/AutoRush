import { test as base, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { existsSync } from 'node:fs';

/** Whether this checkout has Indonesia's files (Bandung's track and auto: kept out of the deployed code for now). */
export const INDONESIA = existsSync(new URL('../../src/track/layouts/asiaafrika.js', import.meta.url));
/** The same for Thailand's (Yaowarat in Bangkok, and the tuk-tuk). */
export const THAILAND = existsSync(new URL('../../src/track/layouts/yaowarat.js', import.meta.url));
/** The tracks those two add, in the game's order. */
export const ABROAD = [...(INDONESIA ? ['asiaafrika'] : []), ...(THAILAND ? ['yaowarat'] : [])];

export { expect };
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    // (a shader that doesn't compile only says so on the console, and the picture just goes wrong)
    page.on('console', (m) => {
      if (/THREE\.WebGLProgram|Shader Error|INVALID_OPERATION|INVALID_VALUE|INVALID_ENUM|GL_INVALID/.test(m.text())) errors.push(m.text().slice(0, 600));
    });
    // Test races must not send analytics or advertising conversions.
    await page.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, route => route.fulfill({ status: 200, body: '' }));
    await use(page);
    expect(errors, 'unhandled browser errors').toEqual([]);
  },
});

/**
 * starter: a new player's starter races on (progress/starter.js: the first race one lap
 * and Easy, the controls card…); off by default, so a test's fresh profile races the
 * setup's own defaults.
 */
export async function boot(page, query = '', { renderContinuously = false, daily = false, starter = false } = {}) {
  // (home=1: a new player's first visit would go straight into race 1: Game, firstGo;
  // guide=off: no comic panels stopping a fresh profile's race at its first drift (guide.spec.js has them);
  // ease=off: a lost race doesn't make the next one gentler (progress/ease.js), so a test's races are alike)
  const params = new URLSearchParams('home=1&nodaily=1&starter=off&guide=off&ease=off&track=cyber&weather=clear&quality=lite&dpr=0.5');
  new URLSearchParams(query).forEach((v, k) => params.set(k, v));
  if (daily) params.delete('nodaily');
  if (starter) params.delete('starter');
  await page.goto('/?' + params);
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await page.waitForFunction(() => window.__game?.booted);
  if (!renderContinuously) await checkpointRendering(page);
}

/**
 * The rest of Gurugram, Delhi and Mumbai owned (and paid for: the balance is
 * as it was), so the results' route card offers Bengaluru, far out of reach,
 * and the upgrade pop-up has its place after a race again: while BUY & RACE
 * is on offer it stays away (Game._offerUpgrade).
 */
export const routeOutOfReach = (page) =>
  page.evaluate(() => {
    const g = window.__game;
    const p = g.profile;
    p.add(28650);
    if (![p.unlockTrack('nh48'), p.unlockTrack('mahipalpur'), p.unlockCity('delhi'), p.unlockCity('mumbai')].every(Boolean)) throw new Error('routeOutOfReach: a purchase failed');
    g._refreshWallet();
  });

/**
 * A touch screen's first race asks how to drive (arrows or tilt) before its
 * countdown runs: answered with arrows, if it is asking (ui/coach.js).
 */
export async function answerDrive(page, timeout = 5000) {
  const ask = page.locator('#coach.asking [data-v=arrows]');
  await ask.waitFor({ state: 'visible', timeout }).catch(() => {});
  if (await ask.isVisible()) await ask.click();
}

export async function checkpointRendering(page) {
  // Software WebGL is slow in some headless browsers. Simulation, audio and
  // the DOM still run normally; screenshots explicitly draw the real scene.
  // rendering.spec.js also exercises the untouched continuous renderer.
  await page.evaluate(() => {
    const g = window.__game;
    if (g._qaDraw) return;
    g._qaDraw = g.post.render.bind(g.post);
    g.post.render = () => {};
  });
}

export async function capture(page, info, name) {
  await page.evaluate(() => { const g = window.__game; g._qaDraw?.(g.scene, g.camera, 1 / 60); });
  const dir = join('qa-artifacts', 'checkpoints', info.project.name, info.title.replace(/[^a-z0-9]+/gi, '-').slice(0, 90));
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: join(dir, name + '.png') });
}

export async function expectInViewport(page, selector) {
  const bad = await page.locator(selector).evaluateAll(elements => elements.filter(e => e.checkVisibility()).flatMap(e => {
    const r = e.getBoundingClientRect();
    return r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 ? [{ id: e.id, text: e.textContent.trim(), x: r.x, y: r.y, width: r.width, height: r.height }] : [];
  }));
  expect(bad, `off-screen controls: ${selector}`).toEqual([]);
}

// phones either way up, small tablets, tablets, laptops, a big desktop
export const SCREEN_SIZES = [[320, 568], [360, 640], [390, 844], [412, 915], [568, 320], [640, 360], [844, 390], [932, 430], [768, 1024], [1024, 768], [1280, 720], [1366, 768], [1920, 1080]];
// browser windows on laptops and desktops, under their tabs and bookmarks (the results were a scroll too tall at 1728x876), and phones with the address bar up
export const WINDOW_SIZES = [[1728, 876], [1536, 730], [1470, 800], [1440, 790], [1382, 700], [1366, 650], [1152, 620], [1093, 560], [1024, 600], [960, 600], [390, 664], [375, 667], [667, 375]];
// the frames CrazyGames shows a game in (docs.crazygames.com/requirements/gameplay: desktop, then fullscreen, mobile, tablet)
export const PORTAL_SIZES = [[907, 510], [1216, 684], [1077, 606], [821, 462], [1366, 768], [1536, 864], [800, 450], [1080, 607]];

/**
 * Every control under root, as a player would have to reach it: on the screen
 * (once any scrolling panel has been scrolled to it) and not under something
 * else; and the page itself no wider than the screen. Returns what fails.
 */
export function reachable(page, root) {
  return page.evaluate((root) => {
    const out = [];
    const de = document.documentElement;
    if (de.scrollWidth > innerWidth + 1) out.push({ why: 'page wider than the screen', width: de.scrollWidth, of: innerWidth });
    for (const el of document.querySelector(root).querySelectorAll('button, a[href], input, select, [role=button], [role=tab], [role=radio]')) {
      if (!el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) continue;
      const style = getComputedStyle(el);
      if (style.pointerEvents === 'none') continue;
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const name = el.id || el.getAttribute('aria-label') || el.textContent.trim().slice(0, 28) || el.className;
      if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) {
        out.push({ name, why: 'off the screen', rect: [r.left, r.top, r.right, r.bottom].map(Math.round) });
        continue;
      }
      // a word that doesn't fit: past its button's sides, or past a box round it that clips
      // a segmented control's button sticking out of its frame (touch screens don't clip it: it shows)
      const seg = el.closest('.seg');
      if (seg && el.parentElement === seg) {
        const box = seg.getBoundingClientRect();
        if (r.right > box.right + 1 || r.left < box.left - 1) out.push({ name, why: 'past its segmented frame', rect: [r.left, r.right, box.left, box.right].map(Math.round) });
      }
      // (the text itself: badges and tap areas may stick out)
      if (el.tagName === 'BUTTON') {
        let left = r.left;
        let right = r.right;
        for (let up = el.parentElement; up; up = up.parentElement) {
          if (getComputedStyle(up).overflowX !== 'hidden' && getComputedStyle(up).overflowX !== 'clip') continue;
          const box = up.getBoundingClientRect();
          left = Math.max(left, box.left);
          right = Math.min(right, box.right);
        }
        const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = words.nextNode(); n; n = words.nextNode()) {
          if (!n.textContent.trim() || getComputedStyle(n.parentElement).position === 'absolute') continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          const t = range.getBoundingClientRect();
          if (t.width && (t.left < left - 1 || t.right > right + 1)) {
            out.push({ name, why: 'text cut off', text: [Math.round(t.left), Math.round(t.right)], room: [Math.round(left), Math.round(right)] });
            break;
          }
        }
      }
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || !(el === hit || el.contains(hit) || hit.closest('label')?.contains(el))) {
        out.push({ name, why: 'covered', by: hit ? hit.id || hit.className || hit.tagName : 'nothing' });
      }
    }
    return out;
  }, root);
}

/** Whatever under root would have to be scrolled to be seen whole (ui/fit.js): nothing, bar the chat's messages. */
export function scrollers(page, root) {
  return page.evaluate((root) => {
    const top = document.querySelector(root);
    return [top, ...top.querySelectorAll('*')].flatMap((el) => {
      if (el.id === 'chatLog' || !el.checkVisibility()) return [];
      const over = el.scrollHeight - el.clientHeight;
      return /auto|scroll/.test(getComputedStyle(el).overflowY) && over > 1 ? [{ why: 'has to be scrolled', name: el.id || el.className, over }] : [];
    });
  }, root);
}

/** Any of the race HUD's parts on top of each other. Returns the clashing pairs. */
export function hudClashes(page) {
  return page.evaluate(() => {
    const parts = ['#pauseBtn', '#hudChat', '#hudMic', '#minimap', '.race-info', '#ptsBox', '#police', '#nitroBtn', '#driftBtn', '#brakeBtn', '#gasBtn', '#steerL', '#steerR', '#fireBtn', '#rearBtn'];
    const boxes = [];
    for (const sel of parts) {
      for (const el of document.querySelectorAll(sel)) {
        if (!el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) continue;
        if (/steer/.test(sel) && !document.body.classList.contains('touch')) continue; // (invisible without a touch screen)
        const r = el.getBoundingClientRect();
        if (r.width && r.height) boxes.push({ sel, r });
      }
    }
    const out = [];
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].r;
        const b = boxes[j].r;
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 2 && h > 2) out.push({ clash: [boxes[i].sel, boxes[j].sel], w: Math.round(w), h: Math.round(h) });
      }
    }
    return out;
  });
}
