import { isAndroid } from '../core/handheld.js';

/**
 * Asking Android visitors to join the Android app's closed test on Google
 * Play (the user's pick, 2 Dec 2026): the home screen's news card
 * (ui/news.js offer()); the only card a phone or tablet gets (the city news
 * is for computers). Only on our own site, only on an Android phone or
 * tablet, never inside the app or on a portal, and never for a visit that
 * came from the app (it has it already).
 * It comes on every load of the home screen, for the same few seconds, also
 * after JOIN or × (the user's rule, 3 Dec 2026: `always`, no limit of showings).
 * JOIN opens android.html (the three steps: join the testers' group, become
 * a tester, install) in a new tab.
 *
 * To stop asking: set `until` to a past day (or delete the offer in
 * Game._initMultiplayer); a new test later is a new id.
 */
export const ANDROID_TEST = { id: 'android-test-2026-12', until: '2027-01-31', always: true, ms: 9000 };
/** The page with the steps, as JOIN opens it (tagged for Analytics). */
export const ANDROID_PAGE = 'android.html?utm_source=autorush&utm_medium=home_card&utm_campaign=android_test';

/**
 * Offer the card on `news` (a NewsCard). mode: siteLinks.linkMode ('site' on
 * our own site). fromApp(): this visit came from the app. open(url): a new tab.
 */
export function offerAndroidTest(news, { mode, fromApp = () => false, android = () => isAndroid(), open = (url) => window.open(url, '_blank', 'noopener') }) {
  if (mode !== 'site' || !news) return false;
  news.offer(ANDROID_TEST, {
    when: () => android() && !fromApp(),
    content: {
      icons: '<i class="news-ico ni-phone"><svg><use href="#i-phone" /></svg></i>',
      kicker: 'ANDROID APP',
      title: 'JOIN THE TEST',
      text: 'Play Auto Rush as an app from Google Play, before everyone else.',
      action: 'JOIN',
      cls: 'news-android',
    },
    onAction: () => open(ANDROID_PAGE),
  });
  return true;
}
