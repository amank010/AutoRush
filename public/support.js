/**
 * The support page's UPI controls. Plain script, no build step, like page.js.
 *
 * On Android and iPhone/iPad the page offers a upi:// link, which opens the
 * player's UPI app (Google Pay, PhonePe, Paytm, BHIM…), where they type any
 * amount. A laptop can't open a UPI app, so there the QR code leads.
 * Without this script the page still works: the QR code and the UPI ID show.
 */
(function () {
  var UPI = 'amanksingh010@okaxis';

  var ua = navigator.userAgent;
  var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var phone = ios || /Android/.test(ua);
  if (phone) document.documentElement.classList.add('upi-phone');

  function track(name, params) {
    if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
  }

  // ---- the pay link (the UPI app asks for the amount)
  var payBtn = document.getElementById('payBtn');
  var payHint = document.getElementById('payHint');

  payBtn.addEventListener('click', function () {
    track('support_upi_open');
    // If no UPI app takes the link, the page simply stays in front.
    payHint.hidden = true;
    setTimeout(function () {
      if (!document.hidden) payHint.hidden = false;
    }, 2000);
  });

  // ---- copy the UPI ID
  var copyBtn = document.getElementById('copyId');
  var idText = document.getElementById('upiId');
  var resetCopy;

  function copied(ok) {
    copyBtn.textContent = ok ? 'Copied ✓' : 'Select and copy';
    copyBtn.classList.toggle('done', ok);
    clearTimeout(resetCopy);
    resetCopy = setTimeout(function () {
      copyBtn.textContent = 'Copy';
      copyBtn.classList.remove('done');
    }, 2200);
  }

  function selectId() {
    var range = document.createRange();
    range.selectNodeContents(idText);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function legacyCopy() {
    selectId();
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (err) {}
    copied(ok);
  }

  copyBtn.addEventListener('click', function () {
    track('support_copy_id');
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(UPI).then(function () {
        copied(true);
      }, legacyCopy);
    } else {
      legacyCopy();
    }
  });

  document.getElementById('saveQr').addEventListener('click', function () {
    track('support_save_qr');
  });
})();
