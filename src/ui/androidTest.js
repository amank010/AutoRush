import { isAndroid, isHandheld } from '../core/handheld.js';

/**
 * The Android app on Google Play (public from 22 Dec 2026), offered on the
 * home screen's news card (ui/news.js offer()), to Android phones and tablets
 * and to computers (the user's ask, 22 Dec 2026: "update the notification of
 * both desktop and mobile to let people download the app from playstore").
 * A computer's card says to install it on an Android phone (Google Play's web
 * page sends it to one); it took the place of Indonesia's (10 Dec, ui/countryNews.js,
 * gone). Only on our own site, never inside the app or on a portal, never for
 * a visit that came from the app (it has it already), and never on an iPhone
 * or iPad, which can't install it.
 * Until the app was out for everyone the card asked Android visitors to join
 * its closed test instead (2 Dec 2026, id 'android-test-2026-12', JOIN →
 * android.html's three steps): hence this file's name.
 * It comes on every load of the home screen, for the same few seconds, also
 * after GET IT or × (the user's rule for the test card, 3 Dec 2026: `always`,
 * no limit of showings; kept for the app).
 * GET IT opens the app's Google Play page in a new tab (on an Android phone,
 * the Play Store app), tagged with Play's own campaign referrer so Play
 * Console can count the visits that came from each card.
 *
 * To stop asking: set `until` to a past day (or delete the offer in
 * Game._initMultiplayer); a new announcement is a new id.
 */
export const ANDROID_APP = { id: 'android-play-2026-12', until: '2027-06-30', always: true, ms: 9000 };
/** The computers' card: its own id, and the few seconds a computer's card had (Indonesia's). */
export const ANDROID_APP_PC = { id: 'android-play-pc-2026-12', until: '2027-06-30', always: true, ms: 7000 };

/** The app's page on Google Play, tagged as the card it was opened from (utm_medium). */
const playUrl = (medium) =>
  `https://play.google.com/store/apps/details?id=autos.autorush.game&referrer=utm_source%3Dautorush%26utm_medium%3D${medium}%26utm_campaign%3Dandroid_app`;
/** As GET IT opens it on an Android phone or tablet. */
export const PLAY_URL = playUrl('home_card');
/** As GET IT opens it on a computer. */
export const PLAY_URL_PC = playUrl('home_card_pc');

// Google Play's own mark, in its four colours (the user, 23 Dec: "have the playstore icon instead of mobile phone icon")
const ICON =
  '<i class="news-ico ni-play"><svg viewBox="0 0 28.99 31.99" aria-hidden="true">' +
  '<path fill="#ea4335" d="M13.54 15.28.12 29.34a3.66 3.66 0 0 0 5.33 2.16l15.1-8.6Z"/>' +
  '<path fill="#fbbc04" d="m27.11 12.89-6.53-3.74-7.35 6.45 7.38 7.28 6.48-3.7a3.54 3.54 0 0 0 1.5-4.79 3.62 3.62 0 0 0-1.5-1.5z"/>' +
  '<path fill="#4285f4" d="M.12 2.66a3.57 3.57 0 0 0-.12.92v24.84a3.57 3.57 0 0 0 .12.92L14 15.64Z"/>' +
  '<path fill="#34a853" d="m13.64 16 6.94-6.85L5.5.51A3.73 3.73 0 0 0 3.63 0 3.64 3.64 0 0 0 .12 2.65Z"/></svg></i>';

/**
 * Offer the cards on `news` (a NewsCard). mode: siteLinks.linkMode ('site' on
 * our own site). fromApp(): this visit came from the app. android(): an
 * Android phone or tablet. computer(): a computer. open(url): a new tab.
 */
export function offerAndroidTest(
  news,
  { mode, fromApp = () => false, android = () => isAndroid(), computer = () => !isHandheld(), open = (url) => window.open(url, '_blank', 'noopener') },
) {
  if (mode !== 'site' || !news) return false;
  news.offer(ANDROID_APP, {
    when: () => android() && !fromApp(),
    content: {
      icons: ICON,
      kicker: 'ANDROID APP',
      title: 'OUT NOW',
      text: 'Download the app from Google Play: full screen, free, no ads.',
      action: 'GET IT',
      cls: 'news-android',
    },
    onAction: () => open(PLAY_URL),
  });
  news.offer(ANDROID_APP_PC, {
    when: () => computer() && !android() && !fromApp(),
    content: {
      icons: ICON,
      kicker: 'ANDROID APP',
      title: 'OUT NOW',
      text: 'Download it on your Android phone from Google Play: free, no ads.',
      action: 'GET IT',
      cls: 'news-android',
    },
    onAction: () => open(PLAY_URL_PC),
  });
  return true;
}
