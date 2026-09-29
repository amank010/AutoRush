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
 * The two things worth telling Google Ads about, with the conversion label
 * for each from Google Ads › Goals › Conversions — the part after the slash
 * in the snippet it shows you (`AW-…/AbCd_1234`).
 *
 * An empty label means that conversion action does not exist yet: the event
 * is still sent as a plain event, so nothing breaks and the labels can be
 * filled in later without touching the call sites. Event names are
 * snake_case, as Google's reports expect.
 */
export const CONVERSIONS = {
  // Pressing START RACE. Frequent enough to give bidding something to learn
  // from early on — worth having as a secondary conversion.
  raceStart: { event: 'race_start', label: 'Jvw2CJb21IodEKKrl-1E' },
  // Finishing one. Far rarer, and the only event that really separates a
  // player from someone who bounced: this is the primary conversion.
  raceFinished: { event: 'race_finished', label: 'qCSYCOf2zIodEKKrl-1E' },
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
 * Report one of CONVERSIONS. Without a label it goes out as a plain event —
 * still visible in the reports, just not counted as a conversion.
 */
export function conversion(key, params) {
  if (!__ADS__ || !live()) return;
  const { event, label } = CONVERSIONS[key];
  track(event, params);
  if (label) gtag('event', 'conversion', { send_to: `${AW_ID}/${label}`, ...params });
}
