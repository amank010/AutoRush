/**
 * The support page's UPI controls. Plain script, no build step, like page.js.
 *
 * On Android and iPhone/iPad the page offers amount buttons and a upi:// link,
 * which opens the player's UPI app (Google Pay, PhonePe, Paytm, BHIM…) with the
 * amount filled in. A laptop can't open a UPI app, so there the QR code leads.
 * Without this script the page still works: the QR code and the UPI ID show.
 */
(function () {
  var UPI = 'amanksingh010@okaxis';
  var NAME = 'Aman Singh';
  var NOTE = 'Auto Rush support';
  var MAX = 100000; // the usual UPI limit for one payment to a person

  var ua = navigator.userAgent;
  var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var phone = ios || /Android/.test(ua);
  if (phone) document.documentElement.classList.add('upi-phone');

  function track(name, params) {
    if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
  }

  // ---- amount and pay link
  var payBtn = document.getElementById('payBtn');
  var payAmt = document.getElementById('payAmt');
  var payHint = document.getElementById('payHint');
  var otherWrap = document.getElementById('otherWrap');
  var otherAmt = document.getElementById('otherAmt');
  var chips = document.querySelectorAll('.amounts button');
  var amount = 51;

  function link(rupees) {
    return 'upi://pay?pa=' + UPI + '&pn=' + encodeURIComponent(NAME) + '&am=' + rupees.toFixed(2) + '&cu=INR&tn=' + encodeURIComponent(NOTE);
  }

  function setAmount(rupees) {
    var ok = rupees >= 1 && rupees <= MAX;
    amount = ok ? rupees : 0;
    payBtn.classList.toggle('off', !ok);
    payBtn.setAttribute('aria-disabled', String(!ok));
    payAmt.textContent = ok ? '₹' + rupees.toLocaleString('en-IN') : '';
    payBtn.href = ok ? link(rupees) : '#';
  }

  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      chips.forEach(function (c) {
        c.setAttribute('aria-pressed', String(c === chip));
      });
      var other = chip.dataset.amt === 'other';
      otherWrap.hidden = !other;
      if (other) {
        otherAmt.focus();
        setAmount(Math.floor(Number(otherAmt.value)) || 0);
      } else {
        setAmount(Number(chip.dataset.amt));
      }
    });
  });
  chips.forEach(function (c) {
    c.setAttribute('aria-pressed', String(c.dataset.amt === '51'));
  });
  otherAmt.addEventListener('input', function () {
    setAmount(Math.floor(Number(otherAmt.value)) || 0);
  });

  payBtn.addEventListener('click', function (e) {
    if (!amount) {
      e.preventDefault();
      otherAmt.focus();
      return;
    }
    track('support_upi_open', { value: amount, currency: 'INR' });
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
