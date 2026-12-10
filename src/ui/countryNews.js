import { isHandheld } from '../core/handheld.js';
import { COUNTRIES } from '../track/cities.js';

/**
 * The update card on a computer (the user's ask, 10 Dec 2026: "update the
 * notification of updates to visit Indonesia… for PC/laptop players", in place
 * of the Sky lighting tip): Indonesia is in the game, Bandung free to race, and
 * a button that takes the home there (ui/news.js offer()). Phones and tablets
 * keep theirs (the Android app's test: ui/androidTest.js); the Sky lighting tip
 * (news.js NEWS) is left for a computer already racing in Indonesia, and for a
 * build without it.
 *
 * It comes on every visit to the home, for a few seconds, also after its button
 * or × (`always`, as the cards before it). To stop it: `until` a past day.
 */
export const INDONESIA_NEWS = { id: 'indonesia-2026-12', until: '2027-01-31', always: true, ms: 7000 };

/**
 * Offer the card on `news` (a NewsCard). go(): the home to Indonesia (its
 * button). there(): the home is on Indonesia already (no card then).
 * computer(): this is one. Returns whether it was offered (not in a build
 * without Indonesia).
 */
export function offerIndonesia(news, { go, there = () => false, computer = () => !isHandheld(), countries = COUNTRIES } = {}) {
  if (!news || !countries.some((k) => k.id === 'id')) return false;
  news.offer(INDONESIA_NEWS, {
    when: () => computer() && !there(),
    content: {
      icons: '<i class="news-ico ni-id"><svg><use href="#i-globe" /></svg></i>',
      kicker: 'COUNTRY',
      title: 'INDONESIA',
      text: "Race Bandung's Asia-Afrika street, free for everyone!",
      action: 'GO TO INDONESIA',
      cls: 'news-id',
    },
    onAction: () => go?.(),
  });
  return true;
}
