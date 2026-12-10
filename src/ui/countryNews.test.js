import test from 'node:test';
import assert from 'node:assert/strict';
import { INDONESIA_NEWS, offerIndonesia } from './countryNews.js';
import { ANDROID_TEST, offerAndroidTest } from './androidTest.js';

/** A NewsCard stand-in: what was offered, in order (the card shows the first one due). */
const fakeNews = () => ({ offers: [], offer(news, o) { this.offers.push({ news, ...o }); } });

test("the computer's update card is Indonesia (the user's ask, 10 Dec): on computers only, not once the home is there, its button takes it there", () => {
  const news = fakeNews();
  let computer = true;
  let there = false;
  let went = 0;
  assert.equal(offerIndonesia(news, { go: () => went++, there: () => there, computer: () => computer, countries: [{ id: 'in' }, { id: 'id' }] }), true);
  const [o] = news.offers;
  assert.equal(o.news, INDONESIA_NEWS);
  assert.equal(INDONESIA_NEWS.always, true); // (every visit, for a few seconds, as the cards before it)
  assert.ok(INDONESIA_NEWS.until >= '2026-12-31');
  assert.equal(o.when(), true);
  computer = false;
  assert.equal(o.when(), false, 'a phone or tablet: not this one');
  computer = true;
  there = true;
  assert.equal(o.when(), false, 'racing in Indonesia already');
  assert.equal(o.content.title, 'INDONESIA');
  assert.match(o.content.text, /Bandung/);
  assert.equal(o.content.action, 'GO TO INDONESIA');
  o.onAction();
  assert.equal(went, 1);
  // a build without Indonesia (the Android app for now): no card for it
  assert.equal(offerIndonesia(fakeNews(), { go() {}, countries: [{ id: 'in' }] }), false);
});

test('a phone keeps its own card (the Android test), a computer gets Indonesia: never each other\'s', () => {
  for (const [android, computer, want] of [[true, false, ANDROID_TEST], [false, true, INDONESIA_NEWS], [false, false, null]]) {
    const news = fakeNews();
    offerAndroidTest(news, { mode: 'site', android: () => android, fromApp: () => false });
    offerIndonesia(news, { go() {}, computer: () => computer, countries: [{ id: 'in' }, { id: 'id' }] });
    assert.equal(news.offers.find((o) => o.when())?.news ?? null, want);
  }
});
