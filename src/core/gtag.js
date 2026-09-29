/**
 * The Google tag (gtag.js) for Google Ads — AW-18482582946.
 *
 * This is the *advertising* side: it tells Google Ads whether the people who
 * clicked one of our ads went on to actually play, so the campaign can bid
 * for more of them. Nothing to do with AdSense (core/ads.js), which is the
 * money coming the other way; the two tags are unrelated and coexist fine.
 *
 * The tag itself sits in the <head> of index.html and of every written page,
 * where Google's own checks can see it; this module only reports events to
 * it. scripts/build-portal.mjs cuts the tag out of the CrazyGames and itch
 * builds, and __ADS__ compiles this file away with it — those platforms
 * measure their own traffic, and we are not there to advertise.
 */

/* global __ADS__ */ // replaced with a literal at build time (vite.config.js)

import { ownSite } from './ads.js';

const AW_ID = 'AW-18482582946';

/**
 * Conversion labels from Google Ads › Goals › Conversions. Each is the part
 * after the slash in the snippet Google shows you (`AW-…/AbCd_1234`). Empty
 * means the conversion action has not been created yet: the event is still
 * sent as an ordinary event, but nothing is claimed as a conversion, so this
 * file is safe to ship before the Google Ads account is set up.
 */
export const CONVERSIONS = {
  raceFinished: '', // someone actually finished a race — the signal worth bidding on
};

function gtag() {
  (window.dataLayer = window.dataLayer || []).push(arguments);
}

/** True once the tag in index.html has run — i.e. on autorush.autos. */
function live() {
  return ownSite() && Array.isArray(window.dataLayer);
}

/** An ordinary event, for the Google Ads reports. */
export function track(name, params) {
  if (!__ADS__ || !live()) return;
  gtag('event', name, params);
}

/**
 * Report one of CONVERSIONS. Does nothing until that label is filled in, so
 * the call sites can go in now and the labels follow whenever the conversion
 * actions are created.
 */
export function conversion(key, params) {
  if (!__ADS__ || !live()) return;
  const label = CONVERSIONS[key];
  if (!label) return track(key, params); // still useful as a plain event
  gtag('event', 'conversion', { send_to: `${AW_ID}/${label}`, ...params });
}
