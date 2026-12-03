/**
 * Marks the current page in the nav, and fills any ad slot on it.
 *
 * Each slot is an <aside class="ad" data-slot="1234567890"> holding one
 * <ins class="adsbygoogle">. A slot with an empty data-slot has no ad unit in
 * AdSense yet: it is removed instead of pushed, so the page is simply
 * ad-free until the unit exists. Ads are also skipped off autorush.autos —
 * these files ship inside the CrazyGames and itch builds, where third-party
 * ads are not allowed.
 */
(function () {
  var here = location.pathname.replace(/\/index\.html$/, '/').split('/').pop() || 'index.html';
  if (/\/tracks\/[^/]+$/.test(location.pathname)) here = 'tracks.html'; // a track guide is under Tracks
  document.querySelectorAll('nav.site a').forEach(function (a) {
    var target = a.getAttribute('href').split('/').pop() || 'index.html';
    if (target === here) a.setAttribute('aria-current', 'page');
  });

  // The dot on "Support" is a one-time notice: gone once the page has been
  // opened. The game's menu reads the same key (main.js).
  try {
    if (here === 'support.html') localStorage.setItem('autorush.supportSeen', '1');
    if (localStorage.getItem('autorush.supportSeen')) document.documentElement.classList.add('support-seen');
  } catch (err) {
    // storage blocked: the dot just stays
  }

  // A visit from the Android app (its links carry utm_source=android_app):
  // no way to the Support page for the rest of the visit, as in the app
  // itself. Google Play's Payments policy doesn't let an app lead players to
  // a payment method outside its billing, even through a page it opens.
  // (The game's own page reads the same flag: src/main.js.)
  var fromApp = /[?&]utm_source=android_app(&|$)/.test(location.search);
  try {
    if (fromApp) sessionStorage.setItem('autorush.fromApp', '1');
    fromApp = fromApp || !!sessionStorage.getItem('autorush.fromApp');
  } catch (err) {
    // storage blocked: this page only
  }
  if (fromApp) document.documentElement.classList.add('from-app');

  // On an Android phone (android.html: no "On a computer?" hint there)
  if (/\bAndroid\b/.test(navigator.userAgent)) document.documentElement.classList.add('on-android');

  var ownSite = /^(www\.)?autorush\.autos$/.test(location.hostname) && window.top === window.self;

  document.querySelectorAll('aside.ad').forEach(function (slot) {
    var id = slot.dataset.slot;
    var ins = slot.querySelector('ins.adsbygoogle');
    if (!ownSite || !id || !ins) return slot.remove();
    ins.dataset.adClient = 'ca-pub-9020731041350452';
    ins.dataset.adSlot = id;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (err) {
      slot.remove();
    }
  });
})();
