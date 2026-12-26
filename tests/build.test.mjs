import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { CITIES } from '../src/track/cities.js';
import { SONGS, XMAS_SONGS, MENU_SONG } from '../src/core/music.js';

for (const dir of ['dist', 'dist-portal']) {
  test(`${dir}: every shipped HTML/CSS local resource resolves`, () => {
    const files = readdirSync(dir, { recursive: true }).filter(f => /\.(html|css)$/.test(f));
    assert.ok(files.length > 1);
    for (const file of files) {
      const text = readFileSync(join(dir, file), 'utf8');
      const links = [...text.matchAll(/(?:src|href)=["']([^"']+)["']|url\(["']?([^\s)"']+)/g)].map(m => m[1] || m[2]);
      for (const url of links) {
        if (/^(?:[a-z]+:|\/\/|#)/i.test(url)) continue;
        const local = decodeURIComponent(url.split(/[?#]/)[0]);
        const path = local.startsWith('/') ? join(dir, local) : resolve(dir, dirname(file), local);
        assert.ok(existsSync(path), `${file} references missing ${url}`);
      }
    }
  });
  test(`${dir}: the loading screen can name every city's grand prix`, () => {
    const list = readFileSync(join(dir, 'index.html'), 'utf8').match(/\/\* city-list \*\/ (\[[^\]]*\])/);
    assert.ok(list, 'the build wrote the list in (vite.config.js loaderCities)');
    assert.deepEqual(JSON.parse(list[1]), CITIES.map((c) => c.grandPrix));
  });
  test(`${dir}: manifest works under a nested hosting path`, () => {
    const m = JSON.parse(readFileSync(join(dir, 'manifest.webmanifest')));
    const base = 'https://example.test/games/autorush/manifest.webmanifest';
    for (const path of [m.start_url, m.scope, ...m.icons.map(i => i.src)]) {
      assert.ok(new URL(path, base).pathname.startsWith('/games/autorush/'), path);
    }
    for (const icon of m.icons) assert.ok(existsSync(join(dir, icon.src)));
  });
  test(`${dir}: vehicle, all map chunks, music and sampled sounds are packaged`, () => {
    const assets = readdirSync(join(dir, 'assets'));
    assert.ok(assets.some(f => f.endsWith('.glb')));
    for (const track of ['cyber', 'nh48', 'mahipalpur', 'sansad', 'cp', 'kartavya', 'redfort', 'cpc', 'marine', 'indiranagar', 'atal', 'parkstreet', ...['asiaafrika', 'yaowarat'].filter((t) => existsSync(`src/track/layouts/${t}.js`))]) assert.ok(assets.some(f => f.startsWith(track + '-') && f.endsWith('.js')), track);
    for (const sfx of ['coins', 'coins-big', 'glass', 'impacts', 'metal-hits', 'nitro-loop', 'tyre-loop']) assert.equal(readFileSync(join(dir, 'sfx', sfx + '.wav')).subarray(0, 4).toString(), 'RIFF');
    // (the rain and the thunder: AAC in MP4, loaded when it first rains)
    for (const sfx of ['rain-loop', 'thunder']) assert.equal(readFileSync(join(dir, 'sfx', sfx + '.m4a')).subarray(4, 8).toString(), 'ftyp');
    // every song the game plays, and nothing it doesn't (the event's carols too: Jukebox.setFestive)
    assert.deepEqual(readdirSync(join(dir, 'music')).filter(f => f.endsWith('.m4a')).sort(), [...SONGS, ...XMAS_SONGS, MENU_SONG].map(s => s.file.replace('music/', '')).sort());
    assert.ok(existsSync(join(dir, 'map-data-credits.txt')));
    assert.ok(existsSync(join(dir, 'model-credits.txt')));
  });
}

test('portal strips advertising and site navigation while retaining privacy and credits', () => {
  for (const f of ['ads.txt', 'robots.txt', 'sitemap.xml', 'page.js', 'how-to-play.html', 'about.html', 'terms.html', 'tracks.html', 'tracks', 'changelog.html', 'android.html', 'support.html', 'support.js', 'upi-qr.jpg', 'GpayQR.jpeg']) assert.equal(existsSync(join('dist-portal', f)), false, f);
  const privacy = readFileSync('dist-portal/privacy.html', 'utf8');
  assert.ok(!privacy.includes('nav class="site"'));
  for (const f of readdirSync('dist-portal', { recursive: true }).filter(f => /\.(html|js|css)$/.test(f))) {
    assert.ok(!/googlesyndication|adsbygoogle|AW-18482582946/.test(readFileSync(join('dist-portal', f), 'utf8')), f);
  }
  assert.ok(readFileSync('dist-portal/index.html', 'utf8').includes("gtag('config', 'G-RT7XD3ME29')"));
});

test('Google sign-in ships on the site and never in a portal build', () => {
  const signIn = /accounts\.google\.com|\/api\/auth\/google/;
  const shipped = (dir) => readdirSync(dir, { recursive: true }).filter((f) => /\.(html|js|css)$/.test(f)).map((f) => readFileSync(join(dir, f), 'utf8')).join('');
  assert.ok(signIn.test(shipped('dist')), 'the site build offers sign-in');
  assert.ok(!signIn.test(shipped('dist-portal')), 'the portal build has no sign-in');
});
