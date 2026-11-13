import test from 'node:test';
import assert from 'node:assert/strict';
import { linkMode, itchUrl, setupSiteLinks, SEEN_KEY } from './siteLinks.js';

test('the links stay on our site, point home on itch.io, and go elsewhere', () => {
  assert.equal(linkMode(true, 'autorush.autos'), 'site');
  assert.equal(linkMode(true, 'localhost'), 'site');
  assert.equal(linkMode(false, 'html-classic.itch.zone'), 'itch');
  assert.equal(linkMode(false, 'html.itch.zone'), 'itch');
  assert.equal(linkMode(false, 'v6p9d9t4.ssl.hwcdn.net'), 'itch');
  assert.equal(linkMode(false, 'someone.itch.io'), 'itch');
  assert.equal(linkMode(false, 'autorush.game-files.crazygames.com'), 'other');
  assert.equal(linkMode(false, 'notitch.zone.example.com'), 'other');
  assert.equal(linkMode(false, 'fakeitch.io'), 'other');
});

test('itch.io links open the page on autorush.autos, tagged for Analytics', () => {
  assert.equal(
    itchUrl('support.html'),
    'https://autorush.autos/support.html?utm_source=itch.io&utm_medium=game&utm_campaign=menu_links',
  );
  assert.equal(new URL(itchUrl('how-to-play.html')).pathname, '/how-to-play.html');
});

function fakeMenu() {
  const listeners = {};
  const dot = { removed: false, remove() { this.removed = true; } };
  const link = (href, extra = {}) => ({ href, target: '', rel: '', getAttribute: () => href, ...extra });
  const support = link('support.html', { addEventListener: (type, fn) => (listeners[type] = fn) });
  const links = [link('how-to-play.html'), support, link('privacy.html')];
  const nav = {
    removed: false,
    remove() { this.removed = true; },
    querySelectorAll: () => links,
    querySelector: (sel) => (sel === '.support-dot' ? (dot.removed ? null : dot) : sel === '.support-link' ? support : null),
  };
  return { nav, links, dot, click: () => listeners.click?.() };
}

function storage(t, saved = new Map()) {
  globalThis.localStorage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) };
  t.after(() => delete globalThis.localStorage);
  return saved;
}

test('on itch.io every link opens autorush.autos in a new tab', (t) => {
  storage(t);
  const m = fakeMenu();
  setupSiteLinks(m.nav, 'itch');
  assert.equal(m.nav.removed, false);
  for (const a of m.links) {
    assert.match(a.href, /^https:\/\/autorush\.autos\/[a-z-]+\.html\?utm_source=itch\.io/);
    assert.equal(a.target, '_blank');
    assert.equal(a.rel, 'noopener');
  }
});

test('on our own site the links are left alone; on other portals the row goes', (t) => {
  storage(t);
  const site = fakeMenu();
  setupSiteLinks(site.nav, 'site');
  assert.deepEqual(site.links.map((a) => a.href), ['how-to-play.html', 'support.html', 'privacy.html']);
  const portal = fakeMenu();
  setupSiteLinks(portal.nav, 'other');
  assert.equal(portal.nav.removed, true);
});

test('the Support dot goes once the page was seen, or when the link is clicked', (t) => {
  const saved = storage(t, new Map([[SEEN_KEY, '1']]));
  const before = fakeMenu();
  setupSiteLinks(before.nav, 'site');
  assert.equal(before.dot.removed, true);

  saved.clear();
  const fresh = fakeMenu();
  setupSiteLinks(fresh.nav, 'itch');
  assert.equal(fresh.dot.removed, false);
  fresh.click();
  assert.equal(fresh.dot.removed, true);
  assert.equal(saved.get(SEEN_KEY), '1');
});
