/**
 * Phone, tablet or computer: which of the home screen's cards a visitor gets
 * (ui/news.js: the city news on computers only; ui/androidTest.js: the app's
 * test on Android). By the device, not the window: a small window on a
 * computer is still a computer, and so is a laptop with a touch screen.
 */

/** Whether a finger is the main pointer (a tablet's "desktop site" hides everything else). */
const byFinger = () => !!globalThis.matchMedia?.('(pointer: coarse)').matches;

/** An Android phone or tablet. (A Chromebook is a computer.) */
export function isAndroid(nav = globalThis.navigator, finger = byFinger) {
  const ua = nav?.userAgent || '';
  const platform = nav?.userAgentData?.platform;
  if (platform ? /^android$/i.test(platform) : /\bAndroid\b/.test(ua)) return true;
  // Chrome on a bigger tablet asks for the desktop site by itself, and then says it is a Linux computer
  return (platform ? platform === 'Linux' : /\bX11; Linux\b/.test(ua)) && nav?.maxTouchPoints > 0 && finger();
}

/** Any phone or tablet. */
export function isHandheld(nav = globalThis.navigator, finger = byFinger) {
  const ua = nav?.userAgent || '';
  if (isAndroid(nav, finger) || nav?.userAgentData?.mobile === true) return true;
  // (an iPad says it is a Mac; no Mac has a touch screen)
  return /\b(iPhone|iPad|iPod)\b/.test(ua) || (/\bMacintosh\b/.test(ua) && nav?.maxTouchPoints > 1) || /\bMobile\b/.test(ua);
}
