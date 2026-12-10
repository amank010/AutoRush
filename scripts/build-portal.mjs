/**
 * Build the directory to zip for CrazyGames and itch.io.
 *
 * Same Vite build as `npm run build`, then everything that only belongs on
 * autorush.autos is taken back out: the AdSense script tag and its meta tag,
 * ads.txt, the search files, and the written pages (about, terms, …). Those
 * pages are linked from the menu, which main.js already drops off our own
 * domain — but the files would still sit in the zip, and a portal reviewer
 * who greps a submission for `googlesyndication` should find nothing.
 *
 * The Google tag stays, but as Google Analytics alone: the Google Ads
 * destination goes (portal players are not our ad traffic), so GA4 reports
 * portal plays next to the site's — filter by hostname to tell them apart.
 *
 * privacy.html stays: the multiplayer lobby links to it on every platform.
 * Its site nav goes, since the pages it points at are gone.
 *
 * With --itch (npm run build:itch) the menu's row of links (How to play,
 * Tracks, Support…) stays in: itch.io allows links out of a game, and
 * core/siteLinks.js points them at autorush.autos there. CrazyGames does not,
 * so the default build strips the row.
 *
 *   node scripts/build-portal.mjs [outDir] [--itch]
 */
import { execFileSync } from 'node:child_process';
import { rmSync, readFileSync, writeFileSync, existsSync, globSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';

const itch = process.argv.includes('--itch');
const out = process.argv.slice(2).find((a) => !a.startsWith('--')) || (itch ? 'dist-itch' : 'dist-portal');

const require = createRequire(import.meta.url);
const vite = join(dirname(require.resolve('vite/package.json')), 'bin/vite.js');
execFileSync(process.execPath, [vite, 'build', '--outDir', out, '--emptyOutDir'], {
  stdio: 'inherit',
  // no AdSense, and no Google sign-in (CrazyGames: "disable external logins";
  // its data module keeps progress in the player's CrazyGames account)
  env: { ...process.env, AUTORUSH_ADS: 'off', AUTORUSH_ACCOUNTS: 'off' },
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
  'tracks.html',
  'tracks', // the track guides, their screenshots and maps
  'changelog.html',
  'android.html', // joining the Android app's test on Google Play: our own site's business
  'support.html', // UPI payments to the developer: never inside a portal's copy
  'support.js',
  'upi-qr.jpg',
  'GpayQR.jpeg',
  'page.js', // nav highlighting and ad slots: nothing left for it to do here
  '_headers', // Cloudflare settings for autorush.autos
  '_redirects',
];
for (const f of SITE_ONLY) rmSync(join(out, f), { force: true, recursive: true });
// The race clip behind the loading logo (public/video, ~14 MB in four cuts): not on CrazyGames,
// which shows its own loader first and counts every byte up to the first race (20 MB on its
// mobile homepage). itch.io keeps it.
if (!itch) rmSync(join(out, 'video'), { force: true, recursive: true });

const ADSENSE_SCRIPT = /\s*<script[^>]*googlesyndication[^>]*>\s*<\/script>/g;
const ADSENSE_META = /\s*<meta name="google-adsense-account"[^>]*\/?>/g;
const AD_BLOCK = /\s*<aside class="ad"[\s\S]*?<\/aside>/g;
const SITE_NAV = /\s*<nav class="site"[\s\S]*?<\/nav>|\s*<nav aria-label="Footer">[\s\S]*?<\/nav>/g;
const MENU_SITE_LINKS = /\s*<nav\b[^>]*\bid="siteLinks"[^>]*>[\s\S]*?<\/nav>/g;
// (the update box's Support link: news.js drops it at run time where there are no links out; gone from the page too)
const NEWS_SUPPORT = /\s*<div class="news-foot">[\s\S]*?<\/div>/g;
const AD_SLOT = /\s*<aside class="ad-slot[\s\S]*?<\/aside>/g;
const PAGE_JS = /\s*<script src="page\.js"><\/script>/g;
const LOAD_VIDEO = /\s*<video id="loadVideo"[^>]*><\/video>/g;
// (and the head's block that sends for it: index.html, load-clip)
const LOAD_CLIP = /\s*<!-- load-clip:start -->[\s\S]*?<!-- load-clip:end -->/g;
const GOOGLE_TAG = /\s*<!-- google-tag:start[\s\S]*?google-tag:end -->/g;
const GA_ID = 'G-RT7XD3ME29';

/**
 * The site's Google tag cut down to Analytics: the same Consent Mode defaults
 * (copied from the original block, so the region list stays in one place),
 * no Google Ads config, and gtag.js loaded for the Analytics ID.
 */
function analyticsOnly(html) {
  const block = html.match(GOOGLE_TAG)?.[0];
  if (!block) return html;
  const consent = block.match(/gtag\('consent', 'default', \{[\s\S]*?\}\);/)?.[0];
  if (!consent) throw new Error('no consent defaults in the Google tag');
  const tag = `
    <!-- google-tag:start — Google Analytics only (portal build: no Google Ads).
         Consent Mode defaults come first, as it requires. -->
    <script>
      window.dataLayer = window.dataLayer || [];
      function gtag() {
        dataLayer.push(arguments);
      }
      ${consent}
      gtag('js', new Date());
      gtag('config', '${GA_ID}');
    </script>
    <script async src="https://www.googletagmanager.com/gtag/js?id=${GA_ID}"></script>
    <!-- google-tag:end -->`;
  return html.replace(GOOGLE_TAG, tag);
}

function strip(file, extra = []) {
  const path = join(out, file);
  if (!existsSync(path)) return;
  let html = analyticsOnly(readFileSync(path, 'utf8'));
  for (const re of [ADSENSE_SCRIPT, ADSENSE_META, ...extra]) html = html.replace(re, '');
  writeFileSync(path, html);
}

strip('index.html', itch ? [AD_SLOT] : [AD_SLOT, MENU_SITE_LINKS, NEWS_SUPPORT, LOAD_VIDEO, LOAD_CLIP]);
strip('privacy.html', [AD_BLOCK, SITE_NAV, PAGE_JS]);

// Belt and braces: nothing in the shipped build may mention an ad network,
// and Analytics must have survived.
const shipped = globSync(join(out, '**/*.{html,js,css}')).map((f) => readFileSync(f, 'utf8')).join('');
if (/googlesyndication|adsbygoogle|pub-9020731041350452|AW-18482582946/.test(shipped)) {
  throw new Error('ad code still in the portal build');
}
if (/okaxis|upi:\/\//.test(shipped)) {
  throw new Error('UPI support details still in the portal build');
}
if (/accounts\.google\.com|\/api\/auth\/google|acct-chip/.test(shipped)) {
  throw new Error('Google sign-in still in the portal build');
}
if (!readFileSync(join(out, 'index.html'), 'utf8').includes(`gtag('config', '${GA_ID}')`)) {
  throw new Error('Google Analytics missing from the portal build');
}
if (!itch && (existsSync(join(out, 'video')) || /id="loadVideo"|__loadClip/.test(readFileSync(join(out, 'index.html'), 'utf8')))) {
  throw new Error('the loading clip left in the CrazyGames build');
}
if (readFileSync(join(out, 'index.html'), 'utf8').includes('id="siteLinks"') !== itch) {
  throw new Error(itch ? 'the itch.io build lost the menu links' : 'menu links left in the CrazyGames build');
}

console.log(`\n${itch ? 'itch.io' : 'Portal'} build in ${out}/ — Google Analytics only, no ad code, no site-only pages${itch ? '; menu links point at autorush.autos' : ''}.`);
