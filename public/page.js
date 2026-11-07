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
