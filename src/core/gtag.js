/**
 * Events for the Google tag: Google Analytics (G-RT7XD3ME29) everywhere the
 * tag runs, and Google Ads conversions (AW-18482582946) on autorush.autos.
 *
 * The Ads side tells Google Ads whether the people who clicked one of our ads
 * went on to actually play, so the campaign can bid for more of them. Nothing
 * to do with AdSense (core/ads.js), which is the money coming the other way.
 *
 * The tag itself sits in the <head> of index.html and of every written page,
 * where Google's own checks can see it; this module only reports events to
 * it. scripts/build-portal.mjs cuts the tag down to Analytics alone for the
 * CrazyGames and itch builds, and __ADS__ compiles the Ads conversions away
 * there: we are not there to advertise, but we do want to see how portal
 * players race (GA4: filter by hostname to tell the platforms apart).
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

/** True once the tag in <head> has run, anywhere but a local dev server. */
function live() {
  return Array.isArray(window.dataLayer) && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname);
}

/** An ordinary event, for the Analytics (and, on our site, Google Ads) reports. */
export function track(name, params) {
  // (a debug build keeps a list, wherever it runs: the browser tests read it)
  if (import.meta.env?.VITE_DEBUG) (window.__events ||= []).push([name, params]);
  if (!live()) return;
  gtag('event', name, params);
}

/**
 * Report one of CONVERSIONS: an Analytics event everywhere, and on our own
 * site a Google Ads conversion too. Without a label it is only the plain
 * event — still in the reports, just not counted as a conversion.
 */
export function conversion(key, params) {
  if (!live()) return;
  const { event, label } = CONVERSIONS[key];
  track(event, params);
  if (__ADS__ && label && ownSite()) gtag('event', 'conversion', { send_to: `${AW_ID}/${label}`, ...params });
}
