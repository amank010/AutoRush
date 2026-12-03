import test from 'node:test';
import assert from 'node:assert/strict';
import { ANDROID_PAGE, ANDROID_TEST, offerAndroidTest } from './androidTest.js';

/** A NewsCard stand-in: what was offered. */
const fakeNews = () => ({ offers: [], offer(news, o) { this.offers.push({ news, ...o }); } });

test('the card is offered on our own site only, to Android visitors not from the app', () => {
  for (const mode of ['itch', 'other']) assert.equal(offerAndroidTest(fakeNews(), { mode }), false);
  const news = fakeNews();
  let android = true;
  let fromApp = false;
  const opened = [];
  assert.equal(offerAndroidTest(news, { mode: 'site', android: () => android, fromApp: () => fromApp, open: (url) => opened.push(url) }), true);
  const [o] = news.offers;
  assert.equal(o.news, ANDROID_TEST);
  assert.equal(ANDROID_TEST.always, true); // (every visit: no limit of showings)
  assert.equal(o.when(), true);
  android = false;
  assert.equal(o.when(), false);
  android = true;
  fromApp = true;
  assert.equal(o.when(), false);
  assert.equal(o.content.action, 'JOIN'); // (its arrow is the card's own: ui/news.js)
  o.onAction();
  assert.deepEqual(opened, [ANDROID_PAGE]);
  assert.match(ANDROID_PAGE, /^android\.html\?utm_source=autorush&utm_medium=home_card&utm_campaign=android_test$/);
});
