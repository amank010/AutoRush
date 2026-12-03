import test from 'node:test';
import assert from 'node:assert/strict';
import { isAndroid, isHandheld } from './handheld.js';

const UA = {
  pixel: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  // Chrome's reduced user agent: "Android 10; K" whatever the phone
  reduced: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 12_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  androidTablet: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  chromebook: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
};
const finger = () => true;
const mouse = () => false;

test('Android is told apart from iPhones and computers', () => {
  assert.equal(isAndroid({ userAgent: UA.pixel }), true);
  assert.equal(isAndroid({ userAgent: UA.reduced }), true);
  assert.equal(isAndroid({ userAgent: UA.iphone }), false);
  assert.equal(isAndroid({ userAgent: UA.mac }), false);
  // (Chrome's client hints say it plainly, and win over the user agent string)
  assert.equal(isAndroid({ userAgent: UA.mac, userAgentData: { platform: 'Android' } }), true);
  assert.equal(isAndroid({ userAgent: UA.pixel, userAgentData: { platform: 'macOS' } }), false);
  assert.equal(isAndroid(undefined), false);
});

test('an Android tablet that asks for the desktop site is still one; a Linux computer isn’t', () => {
  for (const extra of [{}, { userAgentData: { platform: 'Linux', mobile: false } }]) {
    assert.equal(isAndroid({ userAgent: UA.linux, maxTouchPoints: 5, ...extra }, finger), true);
    assert.equal(isAndroid({ userAgent: UA.linux, maxTouchPoints: 0, ...extra }, mouse), false);
    assert.equal(isAndroid({ userAgent: UA.linux, maxTouchPoints: 10, ...extra }, mouse), false); // (a laptop with a touch screen)
  }
  assert.equal(isAndroid({ userAgent: UA.chromebook, maxTouchPoints: 10 }, finger), false);
});

test('phones and tablets are told apart from computers, whatever the window', () => {
  for (const ua of ['pixel', 'reduced', 'iphone', 'ipad', 'androidTablet']) assert.equal(isHandheld({ userAgent: UA[ua], maxTouchPoints: 5 }, finger), true, ua);
  assert.equal(isHandheld({ userAgent: UA.mac, maxTouchPoints: 5 }, finger), true); // (an iPad, as it says it is now)
  for (const ua of ['mac', 'windows', 'linux', 'chromebook']) assert.equal(isHandheld({ userAgent: UA[ua], maxTouchPoints: 0 }, mouse), false, ua);
  assert.equal(isHandheld({ userAgent: UA.windows, maxTouchPoints: 10 }, mouse), false); // (a touch-screen laptop)
  assert.equal(isHandheld(undefined, mouse), false);
});
