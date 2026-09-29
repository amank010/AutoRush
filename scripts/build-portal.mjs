/**
 * Build the zip that goes to CrazyGames and itch.io.
 *
 * Same Vite build as `npm run build`, then everything that only belongs on
 * autorush.autos is taken back out: the AdSense script tag and its meta tag,
 * ads.txt, the search files, and the written pages (about, terms, …). Those
 * pages are linked from the menu, which main.js already drops off our own
 * domain — but the files would still sit in the zip, and a portal reviewer
 * who greps a submission for `googlesyndication` should find nothing.
 *
 * privacy.html stays: the multiplayer lobby links to it on every platform.
 * Its site nav goes, since the pages it points at are gone.
 *
 *   node scripts/build-portal.mjs [outDir]
 */
import { execFileSync } from 'node:child_process';
import { rmSync, readFileSync, writeFileSync, existsSync, globSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2] || 'dist-portal';

execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir'], {
  stdio: 'inherit',
  env: { ...process.env, AUTORUSH_ADS: 'off' },
});

/** Files that exist only for our own site and its search/ads setup. */
const SITE_ONLY = [
  'ads.txt',
  'robots.txt',
  'sitemap.xml',
  'google1bf910da1c22e498.html', // Search Console verification
  'how-to-play.html',
  'autos.html',
  'about.html',
  'contact.html',
  'terms.html',
  'page.js', // nav highlighting and ad slots: nothing left for it to do here
];
for (const f of SITE_ONLY) rmSync(join(out, f), { force: true });

const ADSENSE_SCRIPT = /\s*<script[^>]*googlesyndication[^>]*>\s*<\/script>/g;
const ADSENSE_META = /\s*<meta name="google-adsense-account"[^>]*\/?>/g;
const AD_BLOCK = /\s*<aside class="ad"[\s\S]*?<\/aside>/g;
const SITE_NAV = /\s*<nav class="site"[\s\S]*?<\/nav>|\s*<nav aria-label="Footer">[\s\S]*?<\/nav>/g;
const AD_SLOT = /\s*<aside class="ad-slot[\s\S]*?<\/aside>/g;
const PAGE_JS = /\s*<script src="page\.js"><\/script>/g;
const GOOGLE_TAG = /\s*<!-- google-tag:start[\s\S]*?google-tag:end -->/g;

function strip(file, extra = []) {
  const path = join(out, file);
  if (!existsSync(path)) return;
  let html = readFileSync(path, 'utf8');
  for (const re of [ADSENSE_SCRIPT, ADSENSE_META, ...extra]) html = html.replace(re, '');
  writeFileSync(path, html);
}

strip('index.html', [AD_SLOT, GOOGLE_TAG]);
strip('privacy.html', [AD_BLOCK, SITE_NAV, PAGE_JS, GOOGLE_TAG]);

// Belt and braces: nothing in the shipped build may mention the ad network.
const shipped = globSync(join(out, '**/*.{html,js,css}')).map((f) => readFileSync(f, 'utf8')).join('');
if (/googlesyndication|adsbygoogle|pub-9020731041350452|googletagmanager|AW-18482582946|G-RT7XD3ME29/.test(shipped)) {
  throw new Error('ad code still in the portal build');
}

console.log(`\nPortal build in ${out}/ — no ad code, no site-only pages.`);
