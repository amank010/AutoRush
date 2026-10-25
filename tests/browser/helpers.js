import { test as base, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export { expect };
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    // Test races must not send analytics or advertising conversions.
    await page.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, route => route.fulfill({ status: 200, body: '' }));
    await use(page);
    expect(errors, 'unhandled browser errors').toEqual([]);
  },
});

export async function boot(page, query = '', { renderContinuously = false, daily = false } = {}) {
  const params = new URLSearchParams('nodaily=1&track=cyber&weather=clear&quality=lite&dpr=0.5');
  new URLSearchParams(query).forEach((v, k) => params.set(k, v));
  if (daily) params.delete('nodaily');
  await page.goto('/?' + params);
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await page.waitForFunction(() => window.__game?.booted);
  if (!renderContinuously) await checkpointRendering(page);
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
