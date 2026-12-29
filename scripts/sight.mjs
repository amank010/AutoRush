#!/usr/bin/env node
/**
 * npm run sight [track …] [--lite|--high|--full] [--url=http://localhost:5173] [--cdp=http://127.0.0.1:9222] [--out=folder]
 *
 * What can be seen from every ten metres of a lap (src/world/sight.js), worked out in Chrome with the
 * real city up, for the phone's build, the phone's with High detail and the computer's, into src/world/sight/. Run it
 * after any change to what stands along a track: until then the game finds its file out of date and
 * draws everything, as it did before there were any. About two minutes a track; the events' own tracks,
 * up for a week or two, go without.
 *
 * --url: a dev server that is up (else one is started for this); --cdp: a Chrome that is (else Playwright's);
 * --out: where to put them (else src/world/sight/, where each one written reloads a game that is open).
 */
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2), opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const only = args.filter((a) => !a.startsWith('--'));
const some = ['lite', 'high', 'full'].filter((q) => args.includes(`--${q}`)), builds = some.length ? some : ['lite', 'high', 'full'];
const dir = opt('out') ? pathToFileURL(`${opt('out').replace(/\/$/, '')}/`) : new URL('../src/world/sight/', import.meta.url);
mkdirSync(dir, { recursive: true });
const server = opt('url') ? null : await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 5299, hmr: false }, logLevel: 'error' });
await server?.listen();
const url = opt('url') || 'http://localhost:5299';
const browser = opt('cdp') ? await chromium.connectOverCDP(opt('cdp')) : await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=metal', '--enable-gpu'] });
const context = opt('cdp') ? browser.contexts()[0] : await browser.newContext();
let bad = 0;
for (const q of builds) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 640, height: 360 });
  await page.route(/googletagmanager|google-analytics|googlesyndication|doubleclick|accounts\.google/, (r) => r.abort());
  await page.goto(`${url}/?view=track&home=1&nodaily=1&starter=off&guide=off&ease=off&sight=off&time=day&weather=clear&quality=${q === 'full' ? 'full' : 'lite'}&dpr=0.5`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__game?.booted, null, { timeout: 120_000 });
  const all = await page.evaluate(async () => (await import('/src/track/layouts/index.js')).TRACKS.filter((t) => !t.event).map((t) => t.id));
  for (const id of only.length ? all.filter((t) => only.includes(t)) : all) {
    const t0 = Date.now();
    const out = await page.evaluate(async ([id, high]) => {
      const g = window.__game, { trackIndex } = await import('/src/track/layouts/index.js');
      g.world.hiDetail = high; // (Settings → High detail)
      if (g.track.layout.id !== id || g.world.builtDetail !== high) await g.loadTrack(trackIndex(id));
      const { bakeSight } = await import('/src/world/sightBake.js');
      const b = await bakeSight(g);
      let s = '';
      for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
      return btoa(s);
    }, [id, q === 'high']).catch((e) => ({ error: String(e).slice(0, 400) }));
    if (out.error) {
      bad++;
      console.log(`${id} ${q}: ${out.error}`);
      continue;
    }
    const file = new URL(`${id}-${q}.bin`, dir);
    rmSync(file, { force: true });
    writeFileSync(file, Buffer.from(out, 'base64'));
    console.log(`${id} ${q}: ${(Buffer.from(out, 'base64').length / 1024).toFixed(1)} kB in ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  await page.close();
}
if (!opt('cdp')) await browser.close();
await server?.close();
process.exit(bad ? 1 : 0);
