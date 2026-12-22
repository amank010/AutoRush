import test from 'node:test';
import assert from 'node:assert/strict';
import { ANDROID_APP, ANDROID_APP_PC, PLAY_URL, PLAY_URL_PC, offerAndroidTest } from './androidTest.js';

/** A NewsCard stand-in: what was offered. */
const fakeNews = () => ({ offers: [], offer(news, o) { this.offers.push({ news, ...o }); } });

/** Offered on a fake card, with the device as the test sets it: the two offers, what GET IT opened, the device. */
function offered() {
  const news = fakeNews();
  const device = { android: true, computer: false, fromApp: false };
  const opened = [];
  const ok = offerAndroidTest(news, {
    mode: 'site',
    android: () => device.android,
    computer: () => device.computer,
    fromApp: () => device.fromApp,
    open: (url) => opened.push(url),
  });
  assert.equal(ok, true);
  const [phone, pc] = news.offers;
  return { news, phone, pc, opened, device };
}

test('the app cards are offered on our own site only', () => {
  for (const mode of ['itch', 'other']) {
    const news = fakeNews();
    assert.equal(offerAndroidTest(news, { mode }), false);
    assert.deepEqual(news.offers, []);
  }
  const { news } = offered();
  assert.deepEqual(news.offers.map((o) => o.news), [ANDROID_APP, ANDROID_APP_PC]);
  for (const n of [ANDROID_APP, ANDROID_APP_PC]) {
    assert.equal(n.always, true); // (every visit: no limit of showings)
    assert.equal(n.until, '2027-06-30');
  }
  assert.notEqual(ANDROID_APP.id, 'android-test-2026-12'); // (a new announcement, not the closed test's)
  assert.notEqual(ANDROID_APP_PC.id, ANDROID_APP.id);
});

test('an Android phone or tablet gets the phone card, not from the app', () => {
  const { phone, pc, opened, device } = offered();
  assert.equal(phone.when(), true);
  assert.equal(pc.when(), false);
  device.fromApp = true;
  assert.equal(phone.when(), false);
  device.fromApp = false;
  assert.equal(phone.content.kicker, 'ANDROID APP');
  assert.equal(phone.content.title, 'OUT NOW');
  assert.match(phone.content.icons, /ni-play/); // (Google Play's own mark)
  assert.match(phone.content.text, /Google Play/);
  assert.equal(phone.content.action, 'GET IT'); // (its arrow is the card's own: ui/news.js)
  phone.onAction();
  assert.deepEqual(opened, [PLAY_URL]);
});

test('a computer gets its own card, to install on a phone; an iPhone or iPad gets neither', () => {
  const { phone, pc, opened, device } = offered();
  Object.assign(device, { android: false, computer: true });
  assert.equal(phone.when(), false);
  assert.equal(pc.when(), true);
  assert.equal(pc.content.title, 'OUT NOW');
  assert.match(pc.content.text, /Android phone/);
  assert.match(pc.content.text, /Google Play/);
  assert.equal(pc.content.action, 'GET IT');
  pc.onAction();
  assert.deepEqual(opened, [PLAY_URL_PC]);
  // (an Android tablet asking for the desktop site: the phone card, not both)
  Object.assign(device, { android: true, computer: true });
  assert.deepEqual([phone.when(), pc.when()], [true, false]);
  // an iPhone or iPad: no computer, no Android
  Object.assign(device, { android: false, computer: false });
  assert.deepEqual([phone.when(), pc.when()], [false, false]);
});

test('GET IT opens the app on Google Play, tagged as the card it came from', () => {
  for (const [href, medium] of [
    [PLAY_URL, 'home_card'],
    [PLAY_URL_PC, 'home_card_pc'],
  ]) {
    const url = new URL(href);
    assert.equal(url.origin + url.pathname, 'https://play.google.com/store/apps/details');
    assert.equal(url.searchParams.get('id'), 'autos.autorush.game');
    const tag = new URLSearchParams(url.searchParams.get('referrer'));
    assert.deepEqual(Object.fromEntries(tag), { utm_source: 'autorush', utm_medium: medium, utm_campaign: 'android_app' });
  }
});
