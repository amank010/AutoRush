import test from 'node:test';
import assert from 'node:assert/strict';
import { DOOMSDAY, doomsdayPhase, doomsdayOpen, fightOpen, clockHeard, doomsdayShown, doomsdayCountdown, doomsdayDaysLeft, doomsdayClock, doomsdayPay, eventNow, syncEventClock } from './doomsday.js';

const IST = (d, h = 0, m = 0) => Date.UTC(2026, 11, d, h, m) - 5.5 * 3600e3;
const q = (s) => new URLSearchParams(s);

test('Doomsday: on the home counting down from the deploy, open 17-22 Dec in India, gone after', () => {
  assert.equal(DOOMSDAY.opens, IST(17));
  assert.equal(DOOMSDAY.ends, IST(23));
  // the day it ships (12 Dec): shown, shut, for everyone; a test URL opens nothing
  const ship = IST(12, 15);
  assert.equal(doomsdayPhase(ship), 'soon');
  assert.ok(doomsdayShown(ship));
  assert.ok(!doomsdayOpen(ship, null, false));
  assert.ok(!doomsdayOpen(ship, q('event=doomsday'), false), 'no URL lets a player in early');
  assert.ok(!doomsdayOpen(IST(16, 23, 59), null, false));
  // the 17th, midnight in India: open by itself, to the end of the 22nd
  assert.ok(doomsdayOpen(IST(17), null, false));
  assert.ok(doomsdayOpen(IST(22, 23, 59), null, false));
  assert.equal(doomsdayDaysLeft(IST(22, 9)), 1);
  assert.equal(doomsdayDaysLeft(IST(17)), 6);
  // the 23rd: gone (a test URL only brings it back on the dev server)
  assert.equal(doomsdayPhase(IST(23)), 'over');
  assert.ok(!doomsdayShown(IST(23), q('event=doomsday'), false));
  assert.ok(!doomsdayOpen(IST(23), null, false));
  assert.ok(doomsdayShown(IST(23), q('event=doomsday'), true));
});

test('Doomsday on the dev server (localhost): the fight open whatever the date; ?event=soon shows what players see', () => {
  const ship = IST(12, 15);
  assert.ok(doomsdayOpen(ship, null, true));
  assert.ok(doomsdayOpen(ship, q('track=doom'), true));
  assert.ok(!doomsdayOpen(ship, q('event=soon'), true));
});

test('the countdown: days and hours, then hours and minutes, rounded up', () => {
  assert.equal(doomsdayCountdown(IST(12, 13, 0)), '4D 11H');
  assert.equal(doomsdayCountdown(IST(16, 12, 40)), '11H 20M');
  assert.equal(doomsdayCountdown(IST(16, 23, 40)), '20M');
  assert.equal(doomsdayCountdown(IST(16, 23, 59) + 30e3), '1M');
  assert.equal(doomsdayCountdown(IST(18)), '0M');
});

test("the event's clock: the server's Date where it answers, the device's when it can't", async () => {
  const ahead = 3 * 86400e3; // (a phone set three days forward)
  const real = Date.now();
  const fetcher = async () => ({ headers: new Map([['date', new Date(real).toUTCString()]]) });
  const skew = await syncEventClock(fetcher);
  assert.ok(Math.abs(skew) < 2000, `the server's time: ${skew} ms off`);
  // (simulate the forward phone: what the server says wins)
  const was = Date.now;
  Date.now = () => was() + ahead;
  try {
    await syncEventClock(fetcher);
    assert.ok(Math.abs(eventNow() - real) < 2000, 'the server, not the phone');
  } finally {
    Date.now = was;
  }
  await syncEventClock(async () => ({ headers: new Map() })); // (no Date: the last skew stands)
  await syncEventClock(async () => Promise.reject(new Error('offline')));
  const t0 = Date.now();
  await syncEventClock(() => new Promise(() => {}), 50); // (no answer: settles anyway)
  assert.ok(Date.now() - t0 < 1000);
  await syncEventClock(async () => ({ headers: new Map([['date', new Date(Date.now()).toUTCString()]]) }));
});

test('Doomsday pays only a win (the user, 13 Dec: no coins for a loss), and its clock is Hard\'s', () => {
  assert.equal(doomsdayPay(true, true), DOOMSDAY.pay.win);
  assert.equal(doomsdayPay(true, false), DOOMSDAY.pay.rematch);
  assert.equal(doomsdayPay(false, true), 0);
  assert.equal(doomsdayPay(false, false), 0);
  assert.equal(doomsdayClock('hard'), DOOMSDAY.clock.hard);
  assert.equal(doomsdayClock(undefined), DOOMSDAY.clock.hard);
});

test("with no Date (the Android app's own files), the API's clock; FIGHT waits for a server's clock on players' builds", async () => {
  const live = DOOMSDAY.opens + 3600e3;
  assert.equal(fightOpen(live, null, false, false), false, 'no clock heard: shut');
  assert.equal(fightOpen(live, null, false, true), true);
  assert.equal(fightOpen(DOOMSDAY.opens - 1, null, false, true), false);
  assert.equal(fightOpen(live, null, true, false), true, 'the dev server: always');
  const asked = [];
  const real = Date.now();
  const fetcher = async (url) => {
    asked.push(url);
    if (url.startsWith('version.json')) return { headers: new Map() }; // (no Date)
    return { headers: new Map(), json: async () => ({ now: real }) };
  };
  const was = Date.now;
  Date.now = () => was() + 3 * 86400e3; // (a phone set three days forward)
  try {
    await syncEventClock(fetcher, 3000, 'https://autorush.autos/api/time');
    assert.ok(Math.abs(eventNow() - real) < 2000, "the API's time, not the phone's");
  } finally {
    Date.now = was;
  }
  assert.deepEqual(asked.map((u) => u.split('?')[0]), ['version.json', 'https://autorush.autos/api/time']);
  assert.equal(clockHeard(), true);
});
